package io.github.jaimegaming.wave

import java.math.BigInteger
import java.security.MessageDigest
import javax.crypto.Mac
import javax.crypto.spec.SecretKeySpec

/**
 * Pure, JVM-testable pieces of the Wave backup container.
 *
 * WAVEBK2 wraps a WAVEBK1 archive ("WAVEBK1\n" + little-endian uint32 manifest length +
 * manifest JSON + concatenated audio) in AES-256-GCM chunks keyed by PBKDF2-HMAC-SHA256.
 * The JSON {"signed":…,"signature":…} header is authenticated with ECDSA P-256/SHA-256
 * over the exact canonical bytes produced by [canonicalSigned]. Byte layout, IVs,
 * PBKDF2 iteration count and hashing of the *ciphertext* all match the web app in
 * src/data/backup/secure.ts and the Windows implementation in WaveBackup.cs.
 */
object BackupFormat {
    const val CIPHER_MAGIC = "WAVEBK2\n"
    const val ARCHIVE_MAGIC = "WAVEBK1\n"
    const val CHUNK = 1024 * 1024
    const val MAX_CHUNKS = 16384
    const val ITERATIONS = 600_000
    const val MAX_HEADER = 2 * 1024 * 1024
    const val MAX_ARCHIVE_MANIFEST = 32 * 1024 * 1024
    const val MAX_AUDIO = 200L * 1024 * 1024
    const val MAX_RECORDS = 100_000

    fun hex(value: ByteArray): String =
        value.joinToString("") { "%02x".format(it) }

    /** Strict lowercase hex decode; rejects anything else (as the web importer does). */
    fun unhex(value: String, length: Int): ByteArray {
        require(value.length == length * 2) { "Invalid hexadecimal field" }
        val out = ByteArray(length)
        for (i in out.indices) {
            val high = hexDigit(value[i * 2])
            val low = hexDigit(value[i * 2 + 1])
            out[i] = ((high shl 4) or low).toByte()
        }
        return out
    }

    private fun hexDigit(c: Char): Int = when (c) {
        in '0'..'9' -> c - '0'
        in 'a'..'f' -> c - 'a' + 10
        else -> throw IllegalArgumentException("Invalid hexadecimal field")
    }

    fun isHex(value: String?, length: Int): Boolean {
        if (value == null || value.length != length * 2) return false
        return value.all { it in '0'..'9' || it in 'a'..'f' }
    }

    fun sha256(data: ByteArray): ByteArray = MessageDigest.getInstance("SHA-256").digest(data)

    fun sha256Hex(data: ByteArray): String = hex(sha256(data))

    /**
     * Exact byte string the ECDSA signature covers. Field order is part of the format:
     * version, publicKey, salt, nonce, size, hashes.
     */
    fun canonicalSigned(publicKeyHex: String, saltHex: String, nonceHex: String, size: Long, hashes: List<String>): String {
        require(size >= 0)
        val joined = hashes.joinToString(",") { "\"$it\"" }
        return "{\"version\":2,\"publicKey\":\"$publicKeyHex\",\"salt\":\"$saltHex\",\"nonce\":\"$nonceHex\",\"size\":$size,\"hashes\":[$joined]}"
    }

    fun ivFor(nonce: ByteArray, index: Int): ByteArray {
        require(nonce.size == 8) { "Invalid nonce" }
        val iv = ByteArray(12)
        System.arraycopy(nonce, 0, iv, 0, 8)
        iv[8] = (index ushr 24).toByte()
        iv[9] = (index ushr 16).toByte()
        iv[10] = (index ushr 8).toByte()
        iv[11] = index.toByte()
        return iv
    }

    /**
     * PBKDF2-HMAC-SHA256 derived directly on top of javax.crypto.Mac so the result is
     * byte-for-byte identical on every runtime, independent of JCE char encoding.
     */
    fun pbkdf2HmacSha256(password: ByteArray, salt: ByteArray, iterations: Int, bytes: Int): ByteArray {
        require(iterations >= 1 && bytes >= 1) { "Invalid PBKDF2 arguments" }
        val mac = Mac.getInstance("HmacSHA256")
        mac.init(SecretKeySpec(password, "HmacSHA256"))
        val derived = ByteArray(bytes)
        val block = ByteArray(4)
        var offset = 0
        var blockIndex = 1
        while (offset < bytes) {
            block[0] = (blockIndex ushr 24).toByte()
            block[1] = (blockIndex ushr 16).toByte()
            block[2] = (blockIndex ushr 8).toByte()
            block[3] = blockIndex.toByte()
            val first = ByteArray(salt.size + 4)
            System.arraycopy(salt, 0, first, 0, salt.size)
            System.arraycopy(block, 0, first, salt.size, 4)
            var u = mac.doFinal(first)
            val t = u.copyOf()
            repeat(iterations - 1) {
                u = mac.doFinal(u)
                for (i in t.indices) t[i] = (t[i].toInt() xor u[i].toInt()).toByte()
            }
            val take = minOf(t.size, bytes - offset)
            System.arraycopy(t, 0, derived, offset, take)
            offset += take
            blockIndex++
        }
        return derived
    }

    // ---------- ECDSA P-256 signature transcoding (DER <-> IEEE P1363) ----------

    fun derToP1363(der: ByteArray): ByteArray {
        var offset = 0
        fun byte(): Int {
            if (offset >= der.size) throw IllegalArgumentException("Invalid signature")
            return der[offset++].toInt() and 0xff
        }
        fun length(): Int {
            var len = byte()
            if (len and 0x80 != 0) {
                val count = len and 0x7f
                if (count == 0 || count > 3) throw IllegalArgumentException("Invalid signature")
                len = 0
                repeat(count) { len = (len shl 8) or byte() }
            }
            return len
        }
        if (byte() != 0x30) throw IllegalArgumentException("Invalid signature")
        length()
        if (byte() != 0x02) throw IllegalArgumentException("Invalid signature")
        val rLen = length()
        if (offset + rLen > der.size) throw IllegalArgumentException("Invalid signature")
        val r = der.copyOfRange(offset, offset + rLen); offset += rLen
        if (byte() != 0x02) throw IllegalArgumentException("Invalid signature")
        val sLen = length()
        if (offset + sLen > der.size) throw IllegalArgumentException("Invalid signature")
        val s = der.copyOfRange(offset, offset + sLen); offset += sLen
        return fixed32(r) + fixed32(s)
    }

    fun p1363ToDer(signature: ByteArray): ByteArray {
        require(signature.size == 64) { "Invalid signature" }
        fun encodeInt(value: ByteArray): ByteArray {
            var start = 0
            while (start < value.size - 1 && value[start] == 0.toByte()) start++
            var body = value.copyOfRange(start, value.size)
            if (body[0].toInt() and 0x80 != 0) body = byteArrayOf(0) + body
            return byteArrayOf(0x02, body.size.toByte()) + body
        }
        val r = encodeInt(signature.copyOfRange(0, 32))
        val s = encodeInt(signature.copyOfRange(32, 64))
        val sequence = r + s
        require(sequence.size < 0x80) { "Invalid signature" }
        return byteArrayOf(0x30, sequence.size.toByte()) + sequence
    }

    private fun fixed32(value: ByteArray): ByteArray {
        var start = 0
        while (start < value.size && value[start] == 0.toByte()) start++
        val stripped = value.copyOfRange(start, value.size)
        if (stripped.size > 32) throw IllegalArgumentException("Invalid signature")
        return ByteArray(32 - stripped.size) + stripped
    }

    /** BigInteger to exactly [size] bytes (two's complement stripped or zero-padded). */
    fun unsignedBig(value: BigInteger, size: Int): ByteArray {
        val raw = value.toByteArray()
        val stripped = if (raw.size > 1 && raw[0] == 0.toByte()) raw.copyOfRange(1, raw.size) else raw
        if (stripped.size > size) throw IllegalArgumentException("Integer too large")
        return ByteArray(size - stripped.size) + stripped
    }

    // ---------- duplicate detection (same normalized key as the Windows restore) ----------

    fun duplicateKey(title: String, artist: String, duration: Double): String {
        fun key(value: String): String = value.lowercase().filter { it.isLetterOrDigit() }
        val t = key(title)
        val a = key(artist)
        if (t.length < 2) return ""
        return a + "|" + t + "|" + Math.round(duration / 3.0)
    }

    /** Ids may only contain letters, digits, '-', '_' and '.', and stay short enough for file names. */
    fun safeId(value: String): String {
        if (value.isBlank()) return ""
        val builder = StringBuilder(value.length)
        for (c in value) {
            if (c.isLetterOrDigit() || c == '-' || c == '_' || c == '.') builder.append(c)
            if (builder.length > 64) return ""
        }
        return builder.toString()
    }
}
