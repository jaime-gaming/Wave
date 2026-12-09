package io.github.jaimegaming.wave.sync

import java.math.BigInteger
import java.security.AlgorithmParameters
import java.security.GeneralSecurityException
import java.security.KeyFactory
import java.security.KeyPair
import java.security.KeyPairGenerator
import java.security.SecureRandom
import java.security.interfaces.ECPublicKey
import java.security.spec.ECFieldFp
import java.security.spec.ECGenParameterSpec
import java.security.spec.ECPoint
import java.security.spec.ECPublicKeySpec
import javax.crypto.Cipher
import javax.crypto.KeyAgreement
import javax.crypto.Mac
import javax.crypto.spec.GCMParameterSpec
import javax.crypto.spec.SecretKeySpec

/** Experimental v2 cryptographic primitives. Not a pairing session or a transport. */
internal object PairingCrypto {
    private const val INFO = "wave-sync-v2 aes-gcm"
    private val random = SecureRandom()
    private val params = AlgorithmParameters.getInstance("EC").apply {
        init(ECGenParameterSpec("secp256r1"))
    }.getParameterSpec(java.security.spec.ECParameterSpec::class.java)

    fun generateIdentity(): KeyPair = KeyPairGenerator.getInstance("EC").run {
        initialize(ECGenParameterSpec("secp256r1"), random)
        generateKeyPair()
    }

    private fun coordinate(value: BigInteger): ByteArray {
        val bytes = value.toByteArray()
        val unsigned = if (bytes.size == 33 && bytes[0] == 0.toByte()) bytes.copyOfRange(1, 33) else bytes
        require(unsigned.size <= 32 && value.signum() >= 0)
        return ByteArray(32 - unsigned.size) + unsigned
    }

    fun publicBytes(pair: KeyPair): ByteArray {
        val key = pair.public as ECPublicKey
        require(key.params.curve == params.curve && key.params.generator == params.generator)
        return byteArrayOf(4) + coordinate(key.w.affineX) + coordinate(key.w.affineY)
    }

    private fun peerKey(raw: ByteArray): ECPublicKey {
        require(raw.size == 65 && raw[0] == 4.toByte())
        val x = BigInteger(1, raw.copyOfRange(1, 33))
        val y = BigInteger(1, raw.copyOfRange(33, 65))
        val p = (params.curve.field as ECFieldFp).p
        require(x < p && y < p)
        require(y.modPow(BigInteger.valueOf(2), p) == x.modPow(BigInteger.valueOf(3), p)
            .add(params.curve.a.multiply(x)).add(params.curve.b).mod(p))
        return KeyFactory.getInstance("EC").generatePublic(ECPublicKeySpec(ECPoint(x, y), params)) as ECPublicKey
    }

    private fun ordered(a: ByteArray, b: ByteArray): ByteArray {
        require(a.size == b.size)
        val first = a.indices.firstOrNull { a[it] != b[it] }
        return if (first == null || (a[first].toInt() and 255) < (b[first].toInt() and 255)) a + b else b + a
    }

    fun derive(pair: KeyPair, peer: ByteArray, localNonce: ByteArray, peerNonce: ByteArray): SecretKeySpec {
        require(localNonce.size == 16 && peerNonce.size == 16)
        val local = publicBytes(pair)
        require(!local.contentEquals(peer))
        val agreement = KeyAgreement.getInstance("ECDH")
        agreement.init(pair.private)
        agreement.doPhase(peerKey(peer), true)
        val secret = agreement.generateSecret()
        try {
            val salt = ordered(local + localNonce, peer + peerNonce)
            val mac = Mac.getInstance("HmacSHA256")
            mac.init(SecretKeySpec(salt, "HmacSHA256"))
            val prk = mac.doFinal(secret)
            try {
                mac.init(SecretKeySpec(prk, "HmacSHA256"))
                return SecretKeySpec(mac.doFinal(INFO.toByteArray(Charsets.UTF_8) + byteArrayOf(1)), "AES")
            } finally { prk.fill(0) }
        } finally { secret.fill(0) }
    }

    data class Sealed(val iv: ByteArray, val data: ByteArray)

    fun seal(key: SecretKeySpec, plaintext: ByteArray, context: String): Sealed {
        val iv = ByteArray(12).also(random::nextBytes)
        val cipher = Cipher.getInstance("AES/GCM/NoPadding")
        cipher.init(Cipher.ENCRYPT_MODE, key, GCMParameterSpec(128, iv))
        cipher.updateAAD("$INFO:$context".toByteArray(Charsets.UTF_8))
        return Sealed(iv, cipher.doFinal(plaintext))
    }

    fun open(key: SecretKeySpec, frame: Sealed, context: String): ByteArray? {
        if (frame.iv.size != 12 || frame.data.size < 16) return null
        return try {
            val cipher = Cipher.getInstance("AES/GCM/NoPadding")
            cipher.init(Cipher.DECRYPT_MODE, key, GCMParameterSpec(128, frame.iv))
            cipher.updateAAD("$INFO:$context".toByteArray(Charsets.UTF_8))
            cipher.doFinal(frame.data)
        } catch (_: GeneralSecurityException) { null }
    }
}
