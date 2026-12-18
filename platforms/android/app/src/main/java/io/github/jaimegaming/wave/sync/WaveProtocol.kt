package io.github.jaimegaming.wave.sync

import java.security.MessageDigest
import java.util.Base64
import java.util.Locale

/**
 * The v2 application-frame layer: framing, strict validation, pagination and the
 * chunked-transfer assembler. Mirrors src/sync/protocol.ts and session.ts. Every
 * bound here is identical to the web client. Frames arrive already sealed by
 * [PairingSession]; this layer is what turns them into trusted objects.
 */

internal const val DEFAULT_CHUNK_BYTES = 24 * 1024
internal const val MAX_LOAN_TRACK_BYTES = 200L * 1024 * 1024
internal const val MAX_LIBRARY_ENTRIES = 50_000
internal const val MAX_FRAME_BYTES = 96 * 1024
internal const val LIBRARY_PAGE_BYTES = 30 * 1024
internal const val MAX_DURATION_SECONDS = 86_400.0

private val ID_PATTERN = Regex("^[A-Za-z0-9_-]{1,72}$")
private val SHA256_PATTERN = Regex("^[0-9a-f]{64}$")
private val BASE64_PATTERN = Regex("^[A-Za-z0-9+/]*={0,2}$")
private val MIME_PATTERN = Regex("^(audio/[a-z0-9.+-]+|application/octet-stream)$")
private val ID_STRICT = ID_PATTERN

private fun id(value: Any?): String? = (value as? String)?.takeIf { ID_PATTERN.matches(it) }
private fun text(value: Any?, max: Int): String? =
    (value as? String)?.take(max + 1)?.takeIf { it.length <= max }
private fun count(value: Any?, max: Long): Long? =
    (value as? Number)?.toLong()?.takeIf { it >= 0 && it <= max }
private fun countInt(value: Any?, max: Long): Int? =
    count(value, max)?.takeIf { it <= Int.MAX_VALUE }?.toInt()
private fun seconds(value: Any?): Double? =
    (value as? Number)?.toDouble()?.takeIf { it.isFinite() && it >= 0.0 && it <= MAX_DURATION_SECONDS }

internal data class WaveLibraryEntry(
    val trackId: String,
    val title: String,
    val artist: String,
    val album: String,
    val duration: Double,
    val size: Long,
)

internal data class WaveTransferMeta(
    val loanId: String,
    val trackId: String,
    val size: Long,
    val sha256: String,
    val chunkSize: Int,
    val chunkCount: Int,
    val mime: String?,
)

internal data class WaveLoanRequest(
    val loanId: String,
    val trackId: String,
    val deviceId: String,
    val size: Long,
    val pinned: Boolean,
    val title: String?,
    val artist: String?,
)

private fun entryFromMap(raw: Any?): WaveLibraryEntry? {
    val map = raw as? Map<*, *> ?: return null
    val trackId = id(map["trackId"]) ?: return null
    val title = text(map["title"], 200) ?: return null
    val artist = text(map["artist"], 200) ?: return null
    val album = text(map["album"], 200) ?: return null
    val duration = seconds(map["duration"]) ?: return null
    val size = count(map["size"], MAX_LOAN_TRACK_BYTES)?.takeIf { it > 0 } ?: return null
    return WaveLibraryEntry(trackId, title, artist, album, duration, size)
}

private fun entryToMap(entry: WaveLibraryEntry): Map<String, Any?> = linkedMapOf(
    "trackId" to entry.trackId,
    "title" to entry.title.take(200),
    "artist" to entry.artist.take(200),
    "album" to entry.album.take(200),
    "duration" to entry.duration,
    "size" to entry.size,
)

private fun requestFromMap(raw: Any?): WaveLoanRequest? {
    val map = raw as? Map<*, *> ?: return null
    val loanId = id(map["loanId"]) ?: return null
    val trackId = id(map["trackId"]) ?: return null
    val deviceId = id(map["deviceId"]) ?: return null
    val size = count(map["size"], MAX_LOAN_TRACK_BYTES)?.takeIf { it > 0 } ?: return null
    val pinned = when (val value = map["pinned"]) {
        null -> false
        is Boolean -> value
        else -> return null
    }
    val title = map["title"]?.let { text(it, 200) } ?: if (map.containsKey("title")) return null else null
    val artist = map["artist"]?.let { text(it, 200) } ?: if (map.containsKey("artist")) return null else null
    return WaveLoanRequest(loanId, trackId, deviceId, size, pinned, title, artist)
}

private fun requestToMap(request: WaveLoanRequest): Map<String, Any?> = linkedMapOf(
    "loanId" to request.loanId,
    "trackId" to request.trackId,
    "deviceId" to request.deviceId,
    "size" to request.size,
    "pinned" to (if (request.pinned) true else null),
    "title" to request.title,
    "artist" to request.artist,
).filterValues { it != null }

private fun transferMetaFromMap(raw: Map<*, *>): WaveTransferMeta? {
    val loanId = id(raw["loanId"]) ?: return null
    val trackId = id(raw["trackId"]) ?: return null
    val size = count(raw["size"], MAX_LOAN_TRACK_BYTES)?.takeIf { it > 0 } ?: return null
    val sha256 = text(raw["sha256"], 64)?.takeIf { SHA256_PATTERN.matches(it) } ?: return null
    val chunkSize = countInt(raw["chunkSize"], MAX_FRAME_BYTES.toLong())?.takeIf { it >= 1 } ?: return null
    val chunkCount = countInt(raw["chunkCount"], (MAX_LOAN_TRACK_BYTES / 1024L) + 1)?.takeIf { it >= 1 } ?: return null
    val mime = raw["mime"]?.let { text(it, 100)?.takeIf { value -> MIME_PATTERN.matches(value) } ?: return null }
    if ((size + chunkSize.toLong() - 1) / chunkSize.toLong() != chunkCount.toLong()) return null
    return WaveTransferMeta(loanId, trackId, size, sha256, chunkSize, chunkCount, mime)
}

/** Validated application frames. Anything else is refused by the engine. */
internal sealed interface WaveAppFrame {
    data class LibraryIndex(val entries: List<WaveLibraryEntry>, val complete: Boolean) : WaveAppFrame
    data class LoanOffer(val requests: List<WaveLoanRequest>) : WaveAppFrame
    data class TransferStart(val meta: WaveTransferMeta) : WaveAppFrame
    data class TransferChunk(val loanId: String, val index: Int, val data: String) : WaveAppFrame
    data class TransferComplete(val loanId: String, val sha256: String) : WaveAppFrame
    data class TransferAbort(val loanId: String, val reason: String) : WaveAppFrame
    data class Error(val code: String, val message: String) : WaveAppFrame
    data class Ping(val at: Long) : WaveAppFrame
    data class Pong(val at: Long) : WaveAppFrame
}

internal fun parseApplicationFrame(raw: Map<String, Any?>): WaveAppFrame? {
    val type = raw["type"] as? String ?: return null
    return when (type) {
        "library-index" -> {
            val list = raw["entries"] as? List<*> ?: return null
            if (list.size > MAX_LIBRARY_ENTRIES) return null
            val entries = list.map(::entryFromMap)
            if (entries.any { it == null }) return null
            @Suppress("UNCHECKED_CAST")
            WaveAppFrame.LibraryIndex(entries.filterNotNull(), raw["complete"] == true)
        }
        "loan-offer" -> {
            val list = raw["requests"] as? List<*> ?: return null
            if (list.size > MAX_LIBRARY_ENTRIES) return null
            val requests = list.map(::requestFromMap)
            if (requests.any { it == null }) return null
            @Suppress("UNCHECKED_CAST")
            WaveAppFrame.LoanOffer(requests.filterNotNull())
        }
        "transfer-start" -> {
            val meta = transferMetaFromMap(raw) ?: return null
            WaveAppFrame.TransferStart(meta)
        }
        "transfer-chunk" -> {
            val loanId = id(raw["loanId"]) ?: return null
            val index = countInt(raw["index"], (MAX_LOAN_TRACK_BYTES / 1024L) + 1) ?: return null
            val data = text(raw["data"], MAX_FRAME_BYTES)?.takeIf { BASE64_PATTERN.matches(it) } ?: return null
            WaveAppFrame.TransferChunk(loanId, index, data)
        }
        "transfer-complete" -> {
            val loanId = id(raw["loanId"]) ?: return null
            val sha256 = text(raw["sha256"], 64)?.takeIf { SHA256_PATTERN.matches(it) } ?: return null
            WaveAppFrame.TransferComplete(loanId, sha256)
        }
        "transfer-abort" -> {
            val loanId = id(raw["loanId"]) ?: return null
            val reason = text(raw["reason"], 200) ?: return null
            WaveAppFrame.TransferAbort(loanId, reason)
        }
        "error" -> {
            val code = text(raw["code"], 64) ?: return null
            val message = text(raw["message"], 300) ?: return null
            WaveAppFrame.Error(code, message)
        }
        "ping", "pong" -> {
            val at = count(raw["at"], Long.MAX_VALUE) ?: return null
            if (type == "ping") WaveAppFrame.Ping(at) else WaveAppFrame.Pong(at)
        }
        else -> null
    }
}

/** Serialise a frame, enforcing the shared transport limit. */
internal fun encodeFrame(frame: Map<String, Any?>): String {
    val raw = SyncJson.write(linkedMapOf("v" to 2) + frame)
    if (raw.toByteArray(Charsets.UTF_8).size > MAX_FRAME_BYTES)
        throw IllegalStateException("Frame exceeds the transport limit.")
    return raw
}

internal fun encodeLibraryIndex(entries: List<WaveLibraryEntry>, complete: Boolean): String =
    encodeFrame(linkedMapOf(
        "type" to "library-index",
        "entries" to entries.map(::entryToMap),
        "complete" to complete,
    ))

internal fun encodeLoanOffer(requests: List<WaveLoanRequest>): String =
    encodeFrame(linkedMapOf(
        "type" to "loan-offer",
        "requests" to requests.map(::requestToMap),
    ))

internal fun encodeTransferStart(
    meta: WaveTransferMeta,
): String = encodeFrame(linkedMapOf(
    "type" to "transfer-start",
    "loanId" to meta.loanId,
    "trackId" to meta.trackId,
    "size" to meta.size,
    "sha256" to meta.sha256,
    "chunkSize" to meta.chunkSize,
    "chunkCount" to meta.chunkCount,
    "mime" to meta.mime,
).filterValues { it != null })

internal fun encodeTransferChunk(loanId: String, index: Int, data: ByteArray): String =
    encodeFrame(linkedMapOf(
        "type" to "transfer-chunk",
        "loanId" to loanId,
        "index" to index,
        "data" to Base64.getEncoder().encodeToString(data),
    ))

internal fun encodeTransferComplete(loanId: String, sha256: String): String =
    encodeFrame(linkedMapOf("type" to "transfer-complete", "loanId" to loanId, "sha256" to sha256))

internal fun encodeTransferAbort(loanId: String, reason: String): String =
    encodeFrame(linkedMapOf("type" to "transfer-abort", "loanId" to loanId, "reason" to reason.take(200)))

/** Split an index into bounded pages. Always at least one page; the last one is `complete`. */
internal fun paginateLibraryIndex(
    entries: List<WaveLibraryEntry>,
    budgetBytes: Int = MAX_FRAME_BYTES - 1024,
): List<Pair<List<WaveLibraryEntry>, Boolean>> {
    require(entries.size <= MAX_LIBRARY_ENTRIES) { "An index cannot exceed $MAX_LIBRARY_ENTRIES songs." }
    require(budgetBytes >= 1024) { "Invalid page budget." }
    val pages = mutableListOf<List<WaveLibraryEntry>>()
    var page = mutableListOf<WaveLibraryEntry>()
    var used = 128
    for (entry in entries) {
        val size = SyncJson.write(entryToMap(entry)).toByteArray(Charsets.UTF_8).size + 1
        if (size > budgetBytes - 128)
            throw IllegalStateException("A library entry is too large to transfer.")
        if (used + size > budgetBytes && page.isNotEmpty()) {
            pages.add(page)
            page = mutableListOf()
            used = 128
        }
        page.add(entry)
        used += size
    }
    if (page.isNotEmpty()) pages.add(page)
    if (pages.isEmpty()) pages.add(emptyList())
    return pages.mapIndexed { index, items -> items to (index == pages.lastIndex) }
}

/**
 * Length-independent string comparison for secrets and digests: walks the
 * whole input instead of bailing out at the first difference. Lengths of
 * the two inputs are not secret.
 */
internal fun constantTimeEquals(a: String, b: String): Boolean {
    if (a.length != b.length) return false
    var diff = 0
    for (i in a.indices) diff = diff or (a[i].code xor b[i].code)
    return diff == 0
}

internal fun sha256Hex(bytes: ByteArray): String =
    MessageDigest.getInstance("SHA-256").digest(bytes)
        .joinToString("") { String.format(Locale.ROOT, "%02x", it.toInt() and 0xff) }

/**
 * Out-of-order chunk assembler. Chunks land in a temporary file next to the
 * destination (never in memory); duplicates and out-of-range indices are
 * refused; completion is verified by size and SHA-256 before the caller may
 * promote the file into the library.
 */
internal class WaveTransferAssembler(
    val meta: WaveTransferMeta,
    private val directory: java.io.File,
) {
    private val temporary: java.io.File
    private val channel: java.nio.channels.FileChannel
    private val received = ByteArray(meta.chunkCount)
    var receivedChunks: Int = 0; private set

    val progress: Double get() = if (meta.chunkCount == 0) 1.0 else receivedChunks.toDouble() / meta.chunkCount

    init {
        require(directory.isDirectory) { "Receive directory does not exist." }
        require(meta.size <= MAX_LOAN_TRACK_BYTES) { "The song is too large." }
        temporary = java.io.File.createTempFile(".wave-receive-", ".tmp", directory)
        channel = java.io.RandomAccessFile(temporary, "rw").channel
        channel.truncate(meta.size)
    }

    val tempFile: java.io.File get() = temporary

    @Synchronized
    fun push(index: Int, data: ByteArray) {
        require(index in 0 until meta.chunkCount) { "Chunk index out of range." }
        require(received[index] == 0.toByte()) { "Chunk already received." }
        val offset = index.toLong() * meta.chunkSize.toLong()
        val expected = minOf(meta.chunkSize.toLong(), meta.size - offset).toInt()
        require(data.size == expected) { "Unexpected chunk length." }
        var written = 0
        while (written < data.size) {
            written += channel.write(java.nio.ByteBuffer.wrap(data, written, data.size - written), offset + written)
        }
        received[index] = 1
        receivedChunks += 1
    }

    /** Verifies size and SHA-256 of the assembled file and hands it to the caller. */
    @Synchronized
    fun finish(): java.io.File {
        check(receivedChunks == meta.chunkCount) { "Transfer is incomplete." }
        channel.force(true)
        channel.close()
        val digest = java.security.MessageDigest.getInstance("SHA-256")
        java.io.FileInputStream(temporary).use { input ->
            val buffer = ByteArray(64 * 1024)
            while (true) {
                val count = input.read(buffer)
                if (count < 0) break
                digest.update(buffer, 0, count)
            }
        }
        val actual = digest.digest().joinToString("") { String.format(Locale.ROOT, "%02x", it.toInt() and 0xff) }
        check(constantTimeEquals(actual, meta.sha256)) { "Received audio is corrupted." }
        return temporary
    }

    fun abort() {
        runCatching { channel.close() }
        temporary.delete()
    }
}

/** Reading arbitrary audio bytes, bounded by the v2 limit. */
internal fun maximumLoanBytes(): Long = MAX_LOAN_TRACK_BYTES
