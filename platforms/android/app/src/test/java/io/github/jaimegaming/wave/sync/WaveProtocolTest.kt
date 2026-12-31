package io.github.jaimegaming.wave.sync

import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertThrows
import org.junit.Assert.assertTrue
import org.junit.Test
import java.util.Base64

class WaveProtocolTest {
    private fun entry(trackId: String, size: Long = 1024) =
        WaveLibraryEntry(trackId, "Song $trackId", "Artist", "Album", 123.4, size)

    @Test
    fun `library index round trips through encode and parse`() {
        val frame = encodeLibraryIndex(listOf(entry("t1"), entry("t2")), complete = true)
        val parsed = SyncJson.parse(frame)
        @Suppress("UNCHECKED_CAST")
        val mapped = parsed as Map<String, Any?>
        val result = parseApplicationFrame(mapped)
        assertTrue(result is WaveAppFrame.LibraryIndex)
        val index = result as WaveAppFrame.LibraryIndex
        assertTrue(index.complete)
        assertEquals(listOf("t1", "t2"), index.entries.map { it.trackId })
        assertEquals(123.4, index.entries[0].duration, 0.0)
    }

    @Test
    fun `frames with unknown types are refused`() {
        assertNull(parseApplicationFrame(mapOf("v" to 2.0, "type" to "delete-everything")))
        assertNull(parseApplicationFrame(mapOf("v" to 2.0)))
        assertNull(parseApplicationFrame(emptyMap()))
    }

    @Test
    fun `loan offer requires well formed ids and sizes`() {
        val good = mapOf(
            "v" to 2.0,
            "type" to "loan-offer",
            "requests" to listOf(
                mapOf("loanId" to "loan1", "trackId" to "t1", "deviceId" to "d1", "size" to 2048.0),
            ),
        )
        val parsed = parseApplicationFrame(good)
        assertTrue(parsed is WaveAppFrame.LoanOffer)

        val bad = good.toMutableMap().apply {
            put("requests", listOf(mapOf("loanId" to "x!", "trackId" to "t1", "deviceId" to "d1", "size" to 2048.0)))
        }
        assertNull(parseApplicationFrame(bad))

        val huge = good.toMutableMap().apply {
            put("requests", listOf(mapOf("loanId" to "loan1", "trackId" to "t1", "deviceId" to "d1", "size" to 300_000_000.0)))
        }
        assertNull(parseApplicationFrame(huge))
    }

    @Test
    fun `transfer start must be internally consistent`() {
        val meta = mapOf(
            "v" to 2.0,
            "type" to "transfer-start",
            "loanId" to "loan1",
            "trackId" to "t1",
            "size" to 100000.0,
            "sha256" to "a".repeat(64),
            "chunkSize" to 32768.0,
            "chunkCount" to 4.0,
        )
        val parsed = parseApplicationFrame(meta)
        assertTrue(parsed is WaveAppFrame.TransferStart)

        val inconsistent = meta.toMutableMap().apply { put("chunkCount", 3.0) }
        assertNull(parseApplicationFrame(inconsistent))

        val badHash = meta.toMutableMap().apply { put("sha256", "zz") }
        assertNull(parseApplicationFrame(badHash))
    }

    @Test
    fun `paginate splits into bounded pages and marks the last complete`() {
        // A 4 KiB page budget forces the split; the default 96 KiB budget would fit
        // these small entries in a single page.
        val many = (1..120).map { entry("t$it", 150L * 1024 * 1024) }
        val pages = paginateLibraryIndex(many, budgetBytes = 4 * 1024)
        assertTrue(pages.size > 1)
        pages.forEachIndexed { index, (items, complete) ->
            assertEquals(index == pages.lastIndex, complete)
            val encoded = encodeLibraryIndex(items, complete)
            assertTrue(encoded.toByteArray(Charsets.UTF_8).size <= MAX_FRAME_BYTES)
        }
    }

    @Test
    fun `assembler verifies size and sha256 before finishing`() {
        val directory = java.nio.file.Files.createTempDirectory("wave-test").toFile().apply { deleteOnExit() }
        val bytes = ByteArray(DEFAULT_CHUNK_BYTES * 2 + 100) { (it * 31 % 251).toByte() }
        val meta = WaveTransferMeta(
            loanId = "loan1",
            trackId = "t1",
            size = bytes.size.toLong(),
            sha256 = sha256Hex(bytes),
            chunkSize = DEFAULT_CHUNK_BYTES,
            chunkCount = 3,
            mime = "audio/mpeg",
        )
        val assembler = WaveTransferAssembler(meta, directory)
        // Feed out of order.
        val chunk = { index: Int ->
            val offset = index * DEFAULT_CHUNK_BYTES
            val end = minOf(offset + DEFAULT_CHUNK_BYTES, bytes.size)
            bytes.copyOfRange(offset, end)
        }
        assembler.push(1, chunk(1))
        assembler.push(0, chunk(0))
        assembler.push(2, chunk(2))
        val result = assembler.finish()
        assertEquals(bytes.size.toLong(), result.length())
        assertEquals(sha256Hex(bytes), sha256Hex(result.readBytes()))
    }

    @Test
    fun `assembler rejects duplicate chunks and finishes only when complete`() {
        val directory = java.nio.file.Files.createTempDirectory("wave-test").toFile().apply { deleteOnExit() }
        val bytes = ByteArray(DEFAULT_CHUNK_BYTES + 10) { 7 }
        val meta = WaveTransferMeta(
            loanId = "loan1",
            trackId = "t1",
            size = bytes.size.toLong(),
            sha256 = sha256Hex(bytes),
            chunkSize = DEFAULT_CHUNK_BYTES,
            chunkCount = 2,
            mime = null,
        )
        val assembler = WaveTransferAssembler(meta, directory)
        assembler.push(0, bytes.copyOfRange(0, DEFAULT_CHUNK_BYTES))
        assertThrows(IllegalArgumentException::class.java) { assembler.push(0, bytes.copyOfRange(0, DEFAULT_CHUNK_BYTES)) }
        assertThrows(IllegalStateException::class.java) { assembler.finish() }
        assembler.abort()
    }

    @Test
    fun `transfer abort and complete frames parse strictly`() {
        assertTrue(parseApplicationFrame(mapOf("v" to 2.0, "type" to "transfer-abort", "loanId" to "l", "reason" to "nope")) is WaveAppFrame.TransferAbort)
        assertNull(parseApplicationFrame(mapOf("v" to 2.0, "type" to "transfer-abort", "loanId" to "l!", "reason" to "nope")))
        assertTrue(parseApplicationFrame(mapOf("v" to 2.0, "type" to "transfer-complete", "loanId" to "l", "sha256" to "b".repeat(64))) is WaveAppFrame.TransferComplete)
        assertNull(parseApplicationFrame(mapOf("v" to 2.0, "type" to "transfer-complete", "loanId" to "l", "sha256" to "nope")))
    }

    @Test
    fun `wire round trip preserves mode and sdp`() {
        val json = wireJson("offer", "offer", "v=0\r\no=- 1 1 IN IP4 0.0.0.0\r\n")
        val decoded = decodePairingSignal(encodePairingSignal(json)!!)
        assertTrue(decoded is String)
        val (mode, sdp) = readWire(SyncJson.parse(decoded as String))
        assertEquals("offer", mode)
        assertEquals("v=0\r\no=- 1 1 IN IP4 0.0.0.0\r\n", sdp)
        assertNull(runCatching { readWire(mapOf("mode" to "answer", "description" to mapOf("type" to "offer", "sdp" to "x"), "candidates" to emptyList<Any>())) }.getOrNull())
    }

}
