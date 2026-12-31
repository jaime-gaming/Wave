package io.github.jaimegaming.wave

import org.junit.Assert.assertArrayEquals
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Assert.assertThrows
import org.junit.Test

class BackupFormatTest {

    @Test
    fun pbkdf2MatchesPublishedVectors() {
        // Vectors computed independently with Python's hashlib.pbkdf2_hmac (what the web app does via WebCrypto).
        assertEquals(
            "120fb6cffcf8b32c43e7225256c4f837a86548c92ccc35480805987cb70be17b",
            BackupFormat.hex(BackupFormat.pbkdf2HmacSha256("password".toByteArray(), "salt".toByteArray(), 1, 32)),
        )
        assertEquals(
            "ae4d0c95af6b46d32d0adff928f06dd02a303f8ef3c251dfd6e2d85a95474c43",
            BackupFormat.hex(BackupFormat.pbkdf2HmacSha256("password".toByteArray(), "salt".toByteArray(), 2, 32)),
        )
        assertEquals(
            "07e6997180cf7f12904f04100d405d34888fdf62af6d506a0ecc23b196fe99d8",
            BackupFormat.hex(BackupFormat.pbkdf2HmacSha256("password".toByteArray(), "salt".toByteArray(), 100, 32)),
        )
        // Non-ASCII passwords derive from the UTF-8 bytes, like WebCrypto and .NET.
        assertEquals(
            "f77b3cf0f4b8b35bf0e91b786dcd6afdbde26f2493a5592d99bc5502d2ed9efe",
            BackupFormat.hex(BackupFormat.pbkdf2HmacSha256(
                "pässwörd".toByteArray(Charsets.UTF_8),
                byteArrayOf(0, 1, 2, 3) + "saltsalt".toByteArray(),
                2,
                32,
            )),
        )
    }

    @Test
    fun canonicalSignedHashesCoverEveryByte() {
        val hashes = listOf("a".repeat(64), "b".repeat(64))
        assertEquals(
            "{\"version\":2,\"publicKey\":\"04aa\",\"salt\":\"bb\",\"nonce\":\"cc\",\"size\":1048576,\"hashes\":[\"${"a".repeat(64)}\",\"${"b".repeat(64)}\"]}",
            BackupFormat.canonicalSigned("04aa", "bb", "cc", 1048576, hashes),
        )
    }

    @Test
    fun ivForAppendsBigEndianChunkIndex() {
        val nonce = byteArrayOf(1, 2, 3, 4, 5, 6, 7, 8)
        assertArrayEquals(byteArrayOf(1, 2, 3, 4, 5, 6, 7, 8, 0, 0, 0, 0), BackupFormat.ivFor(nonce, 0))
        assertArrayEquals(byteArrayOf(1, 2, 3, 4, 5, 6, 7, 8, 0, 0, 1, 0), BackupFormat.ivFor(nonce, 256))
        assertArrayEquals(byteArrayOf(1, 2, 3, 4, 5, 6, 7, 8, -1, -1, -1, -1), BackupFormat.ivFor(nonce, -1))
    }

    @Test
    fun hexUnhexRoundTripAndStrictness() {
        val bytes = byteArrayOf(0, 1, 127, -1, -128, 16)
        val encoded = BackupFormat.hex(bytes)
        assertEquals("00017fff8010", encoded)
        assertEquals(12, encoded.length)
        assertArrayEquals(bytes, BackupFormat.unhex(encoded, bytes.size))
        assertThrows(IllegalArgumentException::class.java) { BackupFormat.unhex(encoded.uppercase(), bytes.size) }
        assertThrows(IllegalArgumentException::class.java) { BackupFormat.unhex("zz", 1) }
        assertThrows(IllegalArgumentException::class.java) { BackupFormat.unhex("abcd", 3) }
        assertTrue(BackupFormat.isHex("00ff", 2))
        assertFalse(BackupFormat.isHex("00FF", 2))
        // isHex checks byte length and lowercase-hex-only; "0f" is exactly one byte.
        assertTrue(BackupFormat.isHex("0f", 1))
    }

    @Test
    fun derToP1363MatchesWebCryptoLayout() {
        // Real P-256 ECDSA signature (SHA-256) measured against WebCrypto's raw r||s output.
        val der = BackupFormat.unhex(
            "304402204ee1e8517fe914a0820c4516bea4ad24138f11e64818541445ac9f7a5becd80d" +
                "022014e8e03b8d105a57186d21cf3f57eb445ac26325a4f7daed62b8f950a653f93d",
            70,
        )
        val p1363 = BackupFormat.derToP1363(der)
        assertEquals(
            "4ee1e8517fe914a0820c4516bea4ad24138f11e64818541445ac9f7a5becd80d" +
                "14e8e03b8d105a57186d21cf3f57eb445ac26325a4f7daed62b8f950a653f93d",
            BackupFormat.hex(p1363),
        )
    }

    @Test
    fun p1363ToDerPadsHighBitIntegers() {
        // r and s both have the high bit set; DER requires a 0x00 prefix before them.
        val p1363 = BackupFormat.unhex("ff".repeat(32) + "80".repeat(32), 64)
        val der = BackupFormat.p1363ToDer(p1363)
        assertEquals(0x30.toByte(), der[0])
        assertEquals(0x02.toByte(), der[2])
        // Round-trip must restore the original scalars exactly.
        assertArrayEquals(p1363, BackupFormat.derToP1363(der))
    }

    @Test
    fun p1363RoundTripWithMixedScalars() {
        val p1363 = BackupFormat.unhex(
            "7f" + "f".repeat(62) +
                "8000000000000000000000000000000000000000000000000000000000000001",
            64,
        )
        assertArrayEquals(p1363, BackupFormat.derToP1363(BackupFormat.p1363ToDer(p1363)))
    }

    @Test
    fun duplicateKeyNormalizesAndIgnoresShortTitles() {
        assertEquals(
            BackupFormat.duplicateKey("Song  Name!", "Artist", 200.0),
            BackupFormat.duplicateKey("song name", "artist", 200.0),
        )
        assertEquals("", BackupFormat.duplicateKey("a", "artist", 200.0))
        assertEquals("", BackupFormat.duplicateKey("", "artist", 200.0))
    }

    @Test
    fun safeIdKeepsAllowedCharactersOnly() {
        assertEquals("abc-DEF_123.mp3", BackupFormat.safeId("abc-DEF_123.mp3"))
        assertEquals("ab", BackupFormat.safeId("a/b"))
        assertEquals("", BackupFormat.safeId("   "))
        assertEquals("", BackupFormat.safeId("a".repeat(65)))
    }
}
