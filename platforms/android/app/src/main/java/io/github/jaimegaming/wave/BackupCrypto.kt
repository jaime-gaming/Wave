package io.github.jaimegaming.wave

import org.json.JSONObject
import java.io.File
import java.io.IOException
import java.io.InputStream
import java.io.OutputStream
import java.math.BigInteger
import java.security.AlgorithmParameters
import java.security.KeyFactory
import java.security.KeyPairGenerator
import java.security.SecureRandom
import java.security.Signature
import java.security.interfaces.ECPrivateKey
import java.security.interfaces.ECPublicKey
import java.security.spec.ECGenParameterSpec
import java.security.spec.ECParameterSpec
import java.security.spec.ECPoint
import java.security.spec.ECPrivateKeySpec
import java.security.spec.ECPublicKeySpec
import java.util.Base64
import javax.crypto.Cipher
import javax.crypto.spec.GCMParameterSpec
import javax.crypto.spec.SecretKeySpec

/**
 * Password-protected, signature-authenticated backup of the library.
 *
 * Container: WAVEBK2 (see [BackupFormat]) wrapping a WAVEBK1 archive with an
 * audio byte-for-byte stream. Settings, linked devices, folder locations and
 * the device identity are never part of the backup. Restoring merges into the
 * existing library; duplicates are skipped on the user's choice and a failed
 * restore rolls the index files back to their previous bytes.
 */

data class BackupExportReport(val tracks: Int, val skippedMissing: Int, val fingerprint: String)
data class BackupRestoreReport(val tracks: Int, val duplicates: Int, val youtubeSkipped: Int, val unsupported: Int)

internal data class TrackRecord(
    val id: String,
    val title: String,
    val artist: String,
    val album: String,
    val fileName: String,
    val duration: Double,
    val addedAt: Long,
    val editedAt: Long,
    val favorite: Boolean,
    val lyrics: String?,
    val genres: List<String>,
    val volumeFix: VolumeFix?,
    val audioType: String?,
    val audioOffset: Long,
    val audioSize: Long,
) {
    val hasAudio: Boolean get() = audioType != null
}

internal data class PlaylistRecord(val id: String, val name: String, val trackIds: List<String>, val createdAt: Long)
internal data class PlayRecord(val trackId: String, val at: Long, val seconds: Int, val completed: Boolean)

object WaveBackup {
    private const val IDENTITY_FILE = "backup-identity.json"
    private val random = SecureRandom()

    private fun ecParams(): ECParameterSpec =
        AlgorithmParameters.getInstance("EC").run {
            init(ECGenParameterSpec("secp256r1"))
            getParameterSpec(ECParameterSpec::class.java)
        }

    private fun loadOrCreateIdentity(filesDir: File): Pair<ECPrivateKey, ByteArray> {
        val path = File(filesDir, IDENTITY_FILE)
        if (path.isFile) {
            val obj = JSONObject(path.readText())
            val d = Base64.getDecoder().decode(obj.getString("privateKey"))
            val pub = Base64.getDecoder().decode(obj.getString("publicKey"))
            if (d.size != 32 || pub.size != 65 || pub[0] != 4.toByte()) throw IOException("Invalid backup identity")
            val key = KeyFactory.getInstance("EC")
                .generatePrivate(ECPrivateKeySpec(BigInteger(1, d), ecParams())) as ECPrivateKey
            return key to pub
        }
        val pair = KeyPairGenerator.getInstance("EC").run {
            initialize(ECGenParameterSpec("secp256r1"))
            generateKeyPair()
        }
        val priv = pair.private as ECPrivateKey
        val pub = pair.public as ECPublicKey
        val privBytes = BackupFormat.unsignedBig(priv.s, 32)
        val pubBytes = byteArrayOf(4) + BackupFormat.unsignedBig(pub.w.affineX, 32) + BackupFormat.unsignedBig(pub.w.affineY, 32)
        val payload = JSONObject()
            .put("privateKey", Base64.getEncoder().encodeToString(privBytes))
            .put("publicKey", Base64.getEncoder().encodeToString(pubBytes))
            .toString()
        val temp = File(filesDir, IDENTITY_FILE + ".tmp")
        temp.writeText(payload)
        if (!temp.renameTo(path)) {
            path.writeText(payload)
            temp.delete()
        }
        return priv to pubBytes
    }

    /** Fingerprint of the device's backup identity: SHA-256 hex of the raw public key. */
    fun deviceFingerprint(filesDir: File): String {
        val (_, pub) = loadOrCreateIdentity(filesDir)
        return BackupFormat.sha256Hex(pub)
    }

    private fun sign(privateKey: ECPrivateKey, data: ByteArray): ByteArray {
        val signer = Signature.getInstance("SHA256withECDSA")
        signer.initSign(privateKey)
        signer.update(data)
        return BackupFormat.derToP1363(signer.sign())
    }

    private fun verify(publicKeyBytes: ByteArray, data: ByteArray, signature: ByteArray): Boolean {
        val spec = ECPublicKeySpec(
            ECPoint(
                BigInteger(1, publicKeyBytes.copyOfRange(1, 33)),
                BigInteger(1, publicKeyBytes.copyOfRange(33, 65)),
            ),
            ecParams(),
        )
        val key = KeyFactory.getInstance("EC").generatePublic(spec)
        val verifier = Signature.getInstance("SHA256withECDSA")
        verifier.initVerify(key)
        verifier.update(data)
        return verifier.verify(BackupFormat.p1363ToDer(signature))
    }

    /** Exposed for the archive parser. */
    internal fun readHeader(input: InputStream, target: ByteArray) = readFully(input, target)

    private fun leUInt32(value: Int): ByteArray = byteArrayOf(
        (value and 0xff).toByte(),
        ((value ushr 8) and 0xff).toByte(),
        ((value ushr 16) and 0xff).toByte(),
        ((value ushr 24) and 0xff).toByte(),
    )

    private fun leUInt32(bytes: ByteArray, offset: Int): Long =
        (bytes[offset].toLong() and 0xff) or
            ((bytes[offset + 1].toLong() and 0xff) shl 8) or
            ((bytes[offset + 2].toLong() and 0xff) shl 16) or
            ((bytes[offset + 3].toLong() and 0xff) shl 24)

    private fun readFully(input: InputStream, target: ByteArray) {
        var offset = 0
        while (offset < target.size) {
            val read = input.read(target, offset, target.size - offset)
            if (read < 0) throw IOException("Unexpected end of backup")
            offset += read
        }
    }

    private fun passwordBytes(password: CharArray): ByteArray {
        val bytes = String(password).toByteArray(Charsets.UTF_8)
        if (bytes.isEmpty() || bytes.size > 1024) {
            java.util.Arrays.fill(bytes, 0.toByte())
            throw IOException("Invalid password")
        }
        return bytes
    }

    /**
     * Encrypts a WAVEBK1 archive file into [output] as WAVEBK2. Signs with the
     * device identity so the fingerprint is stable per device. Returns the fingerprint.
     */
    fun encryptArchive(
        archive: File,
        output: OutputStream,
        password: CharArray,
        filesDir: File,
        progress: (Float) -> Unit,
    ): String {
        val pass = passwordBytes(password)
        try {
            val size = archive.length()
            if (size < 1 || size > BackupFormat.MAX_CHUNKS.toLong() * BackupFormat.CHUNK) {
                throw IOException("Backup too large")
            }
            val (privateKey, publicKeyBytes) = loadOrCreateIdentity(filesDir)
            val publicKeyHex = BackupFormat.hex(publicKeyBytes)
            val salt = ByteArray(16).also(random::nextBytes)
            val nonce = ByteArray(8).also(random::nextBytes)
            val keyBytes = BackupFormat.pbkdf2HmacSha256(pass, salt, BackupFormat.ITERATIONS, 32)
            try {
                val key = SecretKeySpec(keyBytes, "AES")
                val chunkCount = ((size + BackupFormat.CHUNK - 1) / BackupFormat.CHUNK).toInt()
                // Pass 1: encrypt every chunk only to hash the ciphertext (GCM is deterministic for a fixed nonce).
                val hashes = ArrayList<String>(chunkCount)
                archive.inputStream().buffered(4 * 1024 * 1024).use { input ->
                    var remaining = size
                    for (index in 0 until chunkCount) {
                        val plainLength = minOf(BackupFormat.CHUNK.toLong(), remaining).toInt()
                        val plain = ByteArray(plainLength)
                        readFully(input, plain)
                        val cipher = Cipher.getInstance("AES/GCM/NoPadding")
                        cipher.init(Cipher.ENCRYPT_MODE, key, GCMParameterSpec(128, BackupFormat.ivFor(nonce, index)))
                        val sealed = cipher.doFinal(plain)
                        java.util.Arrays.fill(plain, 0.toByte())
                        hashes.add(BackupFormat.sha256Hex(sealed))
                        remaining -= plainLength
                        progress(0.5f * (index + 1) / chunkCount)
                    }
                }
                val signed = BackupFormat.canonicalSigned(publicKeyHex, BackupFormat.hex(salt), BackupFormat.hex(nonce), size, hashes)
                val signature = sign(privateKey, signed.toByteArray(Charsets.UTF_8))
                val header = "{\"signed\":$signed,\"signature\":\"${BackupFormat.hex(signature)}\"}"
                val headerBytes = header.toByteArray(Charsets.UTF_8)
                if (headerBytes.size > BackupFormat.MAX_HEADER) throw IOException("Backup too large")
                val prefix = ByteArray(12)
                System.arraycopy(BackupFormat.CIPHER_MAGIC.toByteArray(Charsets.US_ASCII), 0, prefix, 0, 8)
                System.arraycopy(leUInt32(headerBytes.size), 0, prefix, 8, 4)
                output.write(prefix)
                output.write(headerBytes)
                // Pass 2: re-encrypt and write (deterministic; ciphertexts match the hashes).
                archive.inputStream().buffered(4 * 1024 * 1024).use { input ->
                    var remaining = size
                    for (index in 0 until chunkCount) {
                        val plainLength = minOf(BackupFormat.CHUNK.toLong(), remaining).toInt()
                        val plain = ByteArray(plainLength)
                        readFully(input, plain)
                        val cipher = Cipher.getInstance("AES/GCM/NoPadding")
                        cipher.init(Cipher.ENCRYPT_MODE, key, GCMParameterSpec(128, BackupFormat.ivFor(nonce, index)))
                        val sealed = cipher.doFinal(plain)
                        output.write(sealed)
                        java.util.Arrays.fill(plain, 0.toByte())
                        remaining -= plainLength
                        progress(0.5f + 0.5f * (index + 1) / chunkCount)
                    }
                }
                output.flush()
                return BackupFormat.sha256Hex(publicKeyBytes)
            } finally {
                java.util.Arrays.fill(keyBytes, 0.toByte())
            }
        } finally {
            java.util.Arrays.fill(pass, 0.toByte())
        }
    }

    /** Decrypts a WAVEBK2 file into [staging]; see [decryptArchive]. */
    fun decryptArchive(
        source: File,
        staging: File,
        password: CharArray,
        progress: (Float) -> Unit,
    ): String =
        source.inputStream().buffered(4 * 1024 * 1024).use { stream ->
            decryptArchive(stream, source.length(), staging, password, progress)
        }

    /**
     * Verifies and decrypts a WAVEBK2 stream into [staging]. The signature is checked
     * before any decryption happens. [sourceSize] may be -1 when the length is unknown;
     * the container is then validated purely by its structure and chunk hashes.
     * Returns the signer's fingerprint.
     */
    fun decryptArchive(
        input: InputStream,
        sourceSize: Long,
        staging: File,
        password: CharArray,
        progress: (Float) -> Unit,
    ): String {
        val pass = passwordBytes(password)
        try {
            if (sourceSize >= 0 && (sourceSize <= 12 || sourceSize > 20L * 1024 * 1024 * 1024)) {
                throw IOException("Invalid backup")
            }
            run {
                val prefix = ByteArray(12)
                readFully(input, prefix)
                if (!prefix.copyOfRange(0, 8).contentEquals(BackupFormat.CIPHER_MAGIC.toByteArray(Charsets.US_ASCII))) {
                    throw IOException("Invalid backup")
                }
                val headerLength = leUInt32(prefix, 8)
                if (headerLength <= 0 || headerLength > BackupFormat.MAX_HEADER) {
                    throw IOException("Invalid backup header")
                }
                val headerBytes = ByteArray(headerLength.toInt())
                readFully(input, headerBytes)
                val signed: JSONObject
                val publicKeyHex: String
                val saltHex: String
                val nonceHex: String
                val signatureHex: String
                val size: Long
                try {
                    val header = JSONObject(String(headerBytes, Charsets.UTF_8))
                    signed = header.getJSONObject("signed")
                    if (signed.getInt("version") != 2) throw IOException("Unsupported backup")
                    size = signed.getLong("size")
                    if (size < 1 || size > BackupFormat.MAX_CHUNKS.toLong() * BackupFormat.CHUNK) {
                        throw IOException("Invalid backup size")
                    }
                    publicKeyHex = signed.getString("publicKey")
                    saltHex = signed.getString("salt")
                    nonceHex = signed.getString("nonce")
                    signatureHex = header.getString("signature")
                    if (!BackupFormat.isHex(publicKeyHex, 65) || !BackupFormat.isHex(saltHex, 16) ||
                        !BackupFormat.isHex(nonceHex, 8) || !BackupFormat.isHex(signatureHex, 64)
                    ) throw IOException("Invalid backup")
                } catch (error: IOException) {
                    throw error
                } catch (error: Exception) {
                    throw IOException("Invalid backup", error)
                }
                val chunkCount = ((size + BackupFormat.CHUNK - 1) / BackupFormat.CHUNK).toInt()
                val hashes = try {
                    val array = signed.getJSONArray("hashes")
                    if (array.length() != chunkCount) throw IOException("Invalid chunk list")
                    (0 until chunkCount).map { index ->
                        val hash = array.getString(index)
                        if (!BackupFormat.isHex(hash, 32)) throw IOException("Invalid chunk list")
                        hash
                    }
                } catch (error: IOException) {
                    throw error
                } catch (error: Exception) {
                    throw IOException("Invalid chunk list", error)
                }
                val publicKey = BackupFormat.unhex(publicKeyHex, 65)
                if (publicKey[0] != 4.toByte()) throw IOException("Invalid public key")
                val canonical = BackupFormat.canonicalSigned(publicKeyHex, saltHex, nonceHex, size, hashes)
                if (!verify(publicKey, canonical.toByteArray(Charsets.UTF_8), BackupFormat.unhex(signatureHex, 64))) {
                    throw IOException("Invalid signature")
                }
                if (sourceSize >= 0) {
                    val expectedLength = 12L + headerLength + size + chunkCount * 16L
                    if (expectedLength != sourceSize) throw IOException("Corrupt backup")
                }
                val salt = BackupFormat.unhex(saltHex, 16)
                val nonce = BackupFormat.unhex(nonceHex, 8)
                val keyBytes = BackupFormat.pbkdf2HmacSha256(pass, salt, BackupFormat.ITERATIONS, 32)
                try {
                    val key = SecretKeySpec(keyBytes, "AES")
                    var remaining = size
                    staging.outputStream().buffered(4 * 1024 * 1024).use { output ->
                        for (index in 0 until chunkCount) {
                            val plainLength = minOf(BackupFormat.CHUNK.toLong(), remaining).toInt()
                            val ciphertext = ByteArray(plainLength + 16)
                            readFully(input, ciphertext)
                            if (BackupFormat.sha256Hex(ciphertext) != hashes[index]) {
                                throw IOException("Corrupt backup")
                            }
                            val cipher = Cipher.getInstance("AES/GCM/NoPadding")
                            cipher.init(Cipher.DECRYPT_MODE, key, GCMParameterSpec(128, BackupFormat.ivFor(nonce, index)))
                            val plain = try {
                                cipher.doFinal(ciphertext)
                            } catch (error: Exception) {
                                throw IOException("Incorrect password or corrupt backup", error)
                            }
                            output.write(plain)
                            remaining -= plainLength
                            progress(if (size == 0L) 1f else (size - remaining).toFloat() / size.toFloat())
                        }
                    }
                    if (input.read() != -1) throw IOException("Trailing backup bytes")
                    return BackupFormat.sha256Hex(publicKey)
                } finally {
                    java.util.Arrays.fill(keyBytes, 0.toByte())
                }
            }
        } finally {
            java.util.Arrays.fill(pass, 0.toByte())
        }
    }
}
