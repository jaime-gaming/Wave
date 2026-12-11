package io.github.jaimegaming.wave.sync

import android.content.Context
import android.security.keystore.KeyGenParameterSpec
import android.security.keystore.KeyProperties
import java.security.KeyFactory
import java.security.KeyStore
import java.security.KeyPair
import java.security.SecureRandom
import java.security.spec.ECGenParameterSpec
import java.security.spec.PKCS8EncodedKeySpec
import java.security.spec.X509EncodedKeySpec
import java.util.Base64
import javax.crypto.Cipher
import javax.crypto.KeyGenerator
import javax.crypto.SecretKey
import javax.crypto.spec.GCMParameterSpec

/**
 * Stable per-device identity for v2 pairing: a random device id and a P-256
 * ECDH key pair. The private key is stored only as ciphertext, wrapped by a
 * non-exportable key in the Android keystore; the preferences file never holds
 * key material it can use on its own. The public half is stored next to it so
 * reopening the identity needs no point arithmetic.
 */
internal class WaveIdentityStore(private val context: Context) {
    private val prefs
        get() = context.getSharedPreferences("wave-sync-identity", Context.MODE_PRIVATE)

    private fun wrapper(): SecretKey {
        val store = KeyStore.getInstance("AndroidKeyStore").apply { load(null) }
        (store.getKey(WRAP_ALIAS, null) as? SecretKey)?.let { return it }
        val generator = KeyGenerator.getInstance(KeyProperties.KEY_ALGORITHM_AES, "AndroidKeyStore")
        generator.init(
            KeyGenParameterSpec.Builder(WRAP_ALIAS, KeyProperties.PURPOSE_ENCRYPT or KeyProperties.PURPOSE_DECRYPT)
                .setBlockModes(KeyProperties.BLOCK_MODE_GCM)
                .setEncryptionPaddings(KeyProperties.ENCRYPTION_PADDING_NONE)
                .setKeySize(256)
                .build(),
        )
        return generator.generateKey()
    }

    private fun loadPair(): KeyPair? {
        val wrappedPrivate = prefs.getString("privateKey", null) ?: return null
        val publicEncoded = prefs.getString("publicKey", null) ?: return null
        return try {
            val wrapped = Base64.getDecoder().decode(wrappedPrivate)
            require(wrapped.size > 29)
            val cipher = Cipher.getInstance("AES/GCM/NoPadding")
            cipher.init(Cipher.DECRYPT_MODE, wrapper(), GCMParameterSpec(128, wrapped.copyOfRange(0, 12)))
            val pkcs8 = cipher.doFinal(wrapped.copyOfRange(12, wrapped.size))
            val factory = KeyFactory.getInstance("EC")
            KeyPair(
                factory.generatePublic(X509EncodedKeySpec(Base64.getDecoder().decode(publicEncoded))),
                factory.generatePrivate(PKCS8EncodedKeySpec(pkcs8)),
            )
        } catch (_: Exception) { null }
    }

    private fun savePair(pair: KeyPair) {
        val cipher = Cipher.getInstance("AES/GCM/NoPadding")
        cipher.init(Cipher.ENCRYPT_MODE, wrapper())
        val wrapped = cipher.iv + cipher.doFinal(pair.private.encoded)
        prefs.edit()
            .putString("privateKey", Base64.getEncoder().encodeToString(wrapped))
            .putString("publicKey", Base64.getEncoder().encodeToString(pair.public.encoded))
            .apply()
    }

    /** The stable identity, created on first use. */
    fun identity(): PairingIdentity {
        var pair = loadPair()
        if (pair == null) {
            pair = PairingCrypto.generateIdentity()
            savePair(pair)
        }
        var deviceId = prefs.getString("deviceId", null)
        if (deviceId == null) {
            val random = SecureRandom().generateSeed(18)
            deviceId = Base64.getUrlEncoder().withoutPadding().encodeToString(random)
            prefs.edit().putString("deviceId", deviceId).apply()
        }
        return PairingIdentity(deviceId, pair)
    }

    companion object {
        private const val WRAP_ALIAS = "wave-sync-wrap"
    }
}
