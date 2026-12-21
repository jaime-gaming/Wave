package io.github.jaimegaming.wave

import android.content.Context
import android.net.Uri
import android.provider.OpenableColumns
import org.json.JSONArray
import org.json.JSONObject
import java.io.File
import java.io.FileInputStream
import java.io.FileOutputStream
import java.io.IOException
import java.io.InputStream
import java.io.OutputStream
import java.nio.file.Files
import java.nio.file.StandardCopyOption
import java.util.UUID

/**
 * Builds and restores the plain-text WAVEBK1 archive carried by a password-encrypted
 * WAVEBK2 backup. The archive layout (magic, little-endian manifest length, manifest
 * JSON, concatenated audio) is byte-compatible with the web app and the Windows build.
 * Settings, linked devices, folder locations and the device identity are never exported.
 */
object BackupArchive {

    // ---------- export ----------

    private data class ExportEntry(
        val id: String,
        val sourceSize: Long,
        val open: () -> InputStream?,
    )

    fun export(
        context: Context,
        destination: OutputStream,
        password: CharArray,
        progress: (Float) -> Unit,
    ): BackupExportReport {
        val library = Library(context)
        val songs = library.load()
        val playlists = library.loadPlaylists()
        val plays = library.loadPlays()
        val staging = File(context.cacheDir, "backup-export-" + UUID.randomUUID().toString().replace("-", "") + ".wbk1")
        try {
            val entries = ArrayList<ExportEntry>()
            val trackNodes = ArrayList<JSONObject>()
            var skippedMissing = 0
            var offset = 0L
            for (song in songs) {
                val resolved = audioSource(context, song)
                if (resolved == null) {
                    skippedMissing++
                    continue
                }
                val (sourceSize, mime, open) = resolved
                val id = BackupFormat.safeId(song.id).ifEmpty { "song-" + BackupFormat.sha256Hex(song.id.toByteArray()).take(24) }
                val item = JSONObject()
                    .put("id", id)
                    .put("title", song.title.ifBlank { "Untitled" })
                    .put("artist", song.artist.ifBlank { "Unknown artist" })
                    .put("album", song.album)
                    .put("fileName", song.filename.ifBlank { id + extensionFor(mime) })
                    .put("duration", if (song.duration.isFinite()) song.duration else 0.0)
                    .put("size", sourceSize)
                    .put("addedAt", if (song.addedAt > 0) song.addedAt else System.currentTimeMillis())
                    .put("favorite", song.favorite)
                if (song.lyrics.isNotBlank()) item.put("lyrics", song.lyrics)
                if (song.genre.isNotBlank()) item.put("genres", JSONArray().put(song.genre))
                if (song.checkedAt > 0) item.put("editedAt", song.checkedAt)
                song.volumeFix?.let { item.put("volumeFix", encodeVolumeFix(it)) }
                item.put("audio", JSONObject().put("offset", offset).put("size", sourceSize).put("type", mime))
                offset += sourceSize
                trackNodes.add(item)
                entries.add(ExportEntry(id, sourceSize, open))
            }
            val playlistNodes = JSONArray()
            for (playlist in playlists) {
                val id = BackupFormat.safeId(playlist.id).ifEmpty { "pl-" + UUID.randomUUID().toString().replace("-", "") }
                playlistNodes.put(
                    JSONObject()
                        .put("id", id)
                        .put("name", playlist.name)
                        .put("description", "")
                        .put("trackIds", JSONArray().apply { playlist.trackIds.forEach { put(it) } })
                        .put("createdAt", playlist.createdAt)
                        .put("updatedAt", playlist.createdAt),
                )
            }
            val playNodes = JSONArray()
            val seenPlayIds = HashSet<String>()
            for (play in plays) {
                val base = BackupFormat.sha256Hex(
                    "${play.songId}|${play.at}|${play.seconds}|${if (play.completed) 1 else 0}".toByteArray(Charsets.UTF_8),
                )
                var id = base
                var n = 0
                while (!seenPlayIds.add(id)) {
                    n++
                    id = "$base-$n"
                }
                playNodes.put(
                    JSONObject()
                        .put("id", id)
                        .put("trackId", play.songId)
                        .put("at", play.at)
                        .put("seconds", play.seconds)
                        .put("completed", play.completed),
                )
            }
            val manifest = JSONObject()
                .put("version", 1)
                .put("tracks", JSONArray().apply { trackNodes.forEach { put(it) } })
                .put("playlists", playlistNodes)
                .put("artists", JSONArray())
                .put("albumOrders", JSONArray())
                .put("plays", playNodes)
                .toString()
                .toByteArray(Charsets.UTF_8)
            if (manifest.size > BackupFormat.MAX_ARCHIVE_MANIFEST) throw IOException("Library metadata is too large")

            val totalAudio = entries.sumOf { it.sourceSize }
            var copiedAudio = 0L
            FileOutputStream(staging).buffered(4 * 1024 * 1024).use { out ->
                out.write(BackupFormat.ARCHIVE_MAGIC.toByteArray(Charsets.US_ASCII))
                out.write(leInt(manifest.size))
                out.write(manifest)
                for (entry in entries) {
                    val input = entry.open() ?: throw IOException("A song could not be read")
                    input.buffered(1024 * 1024).use { raw ->
                        val buffer = ByteArray(1024 * 1024)
                        var remaining = entry.sourceSize
                        while (remaining > 0) {
                            val read = raw.read(buffer, 0, minOf(buffer.size.toLong(), remaining).toInt())
                            if (read < 0) throw IOException("A song could not be read")
                            out.write(buffer, 0, read)
                            remaining -= read
                            copiedAudio += read
                            progress(if (totalAudio == 0L) 0.6f else 0.6f * copiedAudio / totalAudio)
                        }
                    }
                }
            }
            val fingerprint = WaveBackup.encryptArchive(staging, destination, password, context.filesDir) { p ->
                progress(0.6f + 0.4f * p)
            }
            return BackupExportReport(trackNodes.size, skippedMissing, fingerprint)
        } finally {
            runCatching { staging.delete() }
        }
    }

    private fun audioSource(context: Context, song: Song): Triple<Long, String, () -> InputStream?>? {
        val mime = guessMime(File(song.filename.ifBlank { song.path }).extension.ifBlank { File(song.path).extension })
        val path = song.path
        if (path.startsWith("content://")) {
            val uri = Uri.parse(path)
            val size = context.contentResolver.query(uri, arrayOf(OpenableColumns.SIZE), null, null, null)
                ?.use { cursor -> if (cursor.moveToFirst() && !cursor.isNull(0)) cursor.getLong(0) else null }
                ?: return null
            if (size <= 0 || size > BackupFormat.MAX_AUDIO) return null
            if (!canOpen(context, uri)) return null
            return Triple(size, mime) { context.contentResolver.openInputStream(uri) }
        }
        val file = File(path)
        if (!file.isFile || file.length() <= 0 || file.length() > BackupFormat.MAX_AUDIO) return null
        return Triple(file.length(), mime) { FileInputStream(file) }
    }

    private fun canOpen(context: Context, uri: Uri): Boolean = try {
        context.contentResolver.openInputStream(uri)?.use { true } ?: false
    } catch (_: Exception) {
        false
    }

    private fun guessMime(extension: String): String = when (extension.lowercase()) {
        "mp3" -> "audio/mpeg"
        "wav" -> "audio/wav"
        "ogg", "opus" -> "audio/ogg"
        "flac" -> "audio/flac"
        "m4a", "mp4", "aac" -> "audio/mp4"
        "aiff", "aif" -> "audio/aiff"
        "webm" -> "audio/webm"
        else -> "application/octet-stream"
    }

    private fun extensionFor(mime: String): String = when (mime) {
        "audio/mpeg" -> ".mp3"
        "audio/wav" -> ".wav"
        "audio/ogg" -> ".ogg"
        "audio/flac" -> ".flac"
        "audio/mp4" -> ".m4a"
        "audio/aiff" -> ".aiff"
        "audio/webm" -> ".webm"
        else -> ".audio"
    }

    private fun leInt(value: Int): ByteArray = byteArrayOf(
        (value and 0xff).toByte(),
        ((value ushr 8) and 0xff).toByte(),
        ((value ushr 16) and 0xff).toByte(),
        ((value ushr 24) and 0xff).toByte(),
    )

    // ---------- restore: prepare ----------

    /**
     * Verifies and parses a backup without writing anything. [open] is called at most once
     * and must return a fresh stream; [size] is the byte length of the backup or -1 when unknown.
     * Call [PreparedBackup.apply] to restore.
     */
    fun prepare(
        context: Context,
        open: () -> InputStream,
        size: Long,
        password: CharArray,
        progress: (Float) -> Unit,
    ): PreparedBackup {
        val staging = File(context.cacheDir, "backup-restore-" + UUID.randomUUID().toString().replace("-", "") + ".wbk1")
        val fingerprint: String
        try {
            val stream = open()
            fingerprint = stream.use { WaveBackup.decryptArchive(it, size, staging, password, progress) }
        } catch (error: Exception) {
            runCatching { staging.delete() }
            throw error
        }
        try {
            return parse(context, staging, fingerprint)
        } catch (error: Exception) {
            runCatching { staging.delete() }
            throw error
        }
    }

    private fun parse(context: Context, staging: File, fingerprint: String): PreparedBackup {
        val stagingLength = staging.length()
        staging.inputStream().buffered(1024 * 1024).use { input ->
            val magic = ByteArray(8)
            WaveBackup.readHeader(input, magic)
            if (String(magic, Charsets.US_ASCII) != BackupFormat.ARCHIVE_MAGIC) {
                throw IOException("Not a Wave backup")
            }
            val lengthBytes = ByteArray(4)
            WaveBackup.readHeader(input, lengthBytes)
            val manifestLength = (lengthBytes[0].toLong() and 0xff) or
                ((lengthBytes[1].toLong() and 0xff) shl 8) or
                ((lengthBytes[2].toLong() and 0xff) shl 16) or
                ((lengthBytes[3].toLong() and 0xff) shl 24)
            if (manifestLength <= 2 || manifestLength > BackupFormat.MAX_ARCHIVE_MANIFEST || 12 + manifestLength > stagingLength) {
                throw IOException("Corrupt backup")
            }
            val manifestBytes = ByteArray(manifestLength.toInt())
            WaveBackup.readHeader(input, manifestBytes)
            val headerSize = 12 + manifestLength

            val root = try {
                JSONObject(String(manifestBytes, Charsets.UTF_8))
            } catch (error: Exception) {
                throw IOException("Not a Wave backup", error)
            }
            if (root.optInt("version", -1) != 1) throw IOException("Unsupported backup version")
            for (name in listOf("tracks", "playlists", "artists", "albumOrders", "plays")) {
                if (root.optJSONArray(name) == null) throw IOException("Invalid backup")
            }
            if (root.getJSONArray("tracks").length() > BackupFormat.MAX_RECORDS ||
                root.getJSONArray("playlists").length() > BackupFormat.MAX_RECORDS ||
                root.getJSONArray("plays").length() > BackupFormat.MAX_RECORDS
            ) throw IOException("Invalid backup")

            val (tracks, unsupported) = parseTracks(root.getJSONArray("tracks"), stagingLength, headerSize)
            val playlists = parsePlaylists(root.getJSONArray("playlists"))
            val plays = parsePlays(root.getJSONArray("plays"))

            // Duplicate check against the current library: same normalized title/artist and similar duration.
            val library = Library(context)
            val existing = library.load()
            val existingKeys = HashMap<String, String>()
            for (song in existing) {
                val key = BackupFormat.duplicateKey(song.title, song.artist, song.duration)
                if (key.isNotEmpty()) existingKeys.putIfAbsent(key, song.id)
            }
            val duplicateIndexes = ArrayList<Int>()
            val duplicateOf = HashMap<String, String>()
            tracks.forEachIndexed { index, track ->
                val key = BackupFormat.duplicateKey(track.title, track.artist, track.duration)
                if (key.isNotEmpty()) {
                    existingKeys[key]?.let { match ->
                        duplicateIndexes.add(index)
                        duplicateOf[track.id] = match
                    }
                }
            }
            return PreparedBackup(context, staging, headerSize, fingerprint, tracks, playlists, plays,
                duplicateIndexes, duplicateOf, unsupported)
        }
    }

    private fun parseTracks(array: JSONArray, stagingLength: Long, headerSize: Long): Pair<List<TrackRecord>, Int> {
        val out = ArrayList<TrackRecord>()
        var unsupported = 0
        var offset = 0L
        val seenIds = HashSet<String>()
        for (i in 0 until array.length()) {
            if (out.size >= BackupFormat.MAX_RECORDS) {
                unsupported++
                continue
            }
            val node = array.optJSONObject(i)
            if (node == null) {
                unsupported++
                continue
            }
            val audioNode = node.optJSONObject("audio")
            var audioType: String? = null
            var audioOffset = 0L
            var audioSize = 0L
            if (audioNode != null) {
                val type = readString(audioNode, "type")
                val size = audioNode.optLong("size", -1)
                val off = audioNode.optLong("offset", -1)
                val plausible = size > 0 && size <= BackupFormat.MAX_AUDIO && off >= 0 &&
                    off == offset && off + size <= stagingLength - headerSize
                // The archive interleaves audio contiguously; a value off the cursor
                // cannot be realigned, so it is fatal. Unsupported types still consume
                // their bytes so later records stay aligned.
                if (!plausible) throw IOException("Corrupt backup")
                if (type in AUDIO_MIMES) {
                    audioType = type
                    audioOffset = off
                    audioSize = size
                }
                offset += size
            }
            val source = readString(node, "source")
            val videoId = readString(node, "videoId")
            val id = BackupFormat.safeId(readString(node, "id"))
            val title = readString(node, "title").ifBlank { "Untitled" }
            val artist = readString(node, "artist").ifBlank { "Unknown artist" }
            val album = readString(node, "album")
            val duration = readDouble(node, "duration")
            val addedAt = node.optLong("addedAt", 0).coerceAtLeast(0)
            val isYoutube = source == "youtube" && videoId.isNotBlank()
            if (id.isEmpty()) {
                unsupported++
                continue
            }
            if (audioType == null && !isYoutube) {
                unsupported++
                continue
            }
            if (!seenIds.add(id)) {
                unsupported++
                continue
            }
            val fileName = readString(node, "fileName").ifBlank { id }
            val lyrics = readString(node, "lyrics").takeIf { it.isNotBlank() && it.length <= 512 * 1024 }
            // Android's song model has no artwork slot; artwork bytes are dropped on restore.
            val genres = mutableListOf<String>()
            node.optJSONArray("genres")?.let { genresNode ->
                for (g in 0 until genresNode.length()) {
                    val genre = genresNode.optString(g).trim()
                    if (genre.isNotEmpty() && genre.length <= 64) genres.add(genre)
                }
            }
            val volumeFix = node.optJSONObject("volumeFix")?.let { parseVolumeFix(it) }
            val editedAt = node.optLong("editedAt", 0).coerceAtLeast(0)
            out.add(
                TrackRecord(
                    id = id,
                    title = title,
                    artist = artist,
                    album = album,
                    fileName = fileName,
                    duration = duration,
                    addedAt = addedAt,
                    editedAt = editedAt,
                    favorite = node.optBoolean("favorite", false),
                    lyrics = lyrics,
                    genres = genres,
                    volumeFix = volumeFix,
                    audioType = audioType,
                    audioOffset = audioOffset,
                    audioSize = audioSize,
                ),
            )
        }
        return out to unsupported
    }

    private fun parsePlaylists(array: JSONArray): List<PlaylistRecord> {
        val out = ArrayList<PlaylistRecord>()
        for (i in 0 until array.length()) {
            val node = array.optJSONObject(i) ?: continue
            val id = BackupFormat.safeId(readString(node, "id"))
            val name = readString(node, "name").ifBlank { "Playlist" }
            if (id.isEmpty()) continue
            val ids = mutableListOf<String>()
            node.optJSONArray("trackIds")?.let { trackIds ->
                for (j in 0 until trackIds.length()) {
                    val trackId = BackupFormat.safeId(trackIds.optString(j))
                    if (trackId.isNotEmpty()) ids.add(trackId)
                }
            }
            out.add(PlaylistRecord(id, name, ids, node.optLong("createdAt", 0).coerceAtLeast(0)))
        }
        return out
    }

    private fun parsePlays(array: JSONArray): List<PlayRecord> {
        val out = ArrayList<PlayRecord>()
        for (i in 0 until array.length()) {
            val node = array.optJSONObject(i) ?: continue
            val trackId = BackupFormat.safeId(readString(node, "trackId"))
            val at = node.optLong("at", 0)
            val seconds = node.optLong("seconds", 0).coerceIn(0, 24 * 3600).toInt()
            if (trackId.isEmpty() || at <= 0) continue
            out.add(PlayRecord(trackId, at, seconds, node.optBoolean("completed", false)))
        }
        return out
    }

    private fun readString(node: JSONObject, name: String): String = node.optString(name, "")

    private fun readDouble(node: JSONObject, name: String): Double {
        val value = node.optDouble(name, Double.NaN)
        return if (value.isFinite()) value else 0.0
    }

    private val AUDIO_MIMES = setOf(
        "audio/mpeg", "audio/wav", "audio/ogg", "audio/flac", "audio/mp4", "audio/aiff", "audio/webm",
        "audio/x-m4a", "audio/wave",
    )
}

/**
 * A backup that has been decrypted and parsed but not applied yet. The decrypted
 * archive lives in the cache directory until [apply] or [dispose] is called.
 */
class PreparedBackup internal constructor(
    private val context: Context,
    private val staging: File,
    private val headerSize: Long,
    val fingerprint: String,
    internal val tracks: List<TrackRecord>,
    internal val playlists: List<PlaylistRecord>,
    internal val plays: List<PlayRecord>,
    internal val duplicateIndexes: List<Int>,
    private val duplicateOf: Map<String, String>,
    val unsupportedCount: Int,
) {
    val trackCount: Int get() = tracks.size
    val playlistCount: Int get() = playlists.size
    val playCount: Int get() = plays.size
    val duplicateCount: Int get() = duplicateIndexes.size
    val youtubeCount: Int get() = tracks.count { !it.hasAudio }

    fun apply(
        skipDuplicates: Boolean,
        merge: Boolean,
        progress: (Float) -> Unit,
    ): BackupRestoreReport {
        val library = Library(context)
        val existing = library.load()
        if (existing.isNotEmpty() && !merge) throw IOException("Library not empty")
        val existingPlaylists = library.loadPlaylists()
        val existingPlays = library.loadPlays()
        val usedSongIds = existing.mapTo(HashSet()) { it.id }
        val usedPlaylistIds = existingPlaylists.mapTo(HashSet()) { it.id }
        val skip = if (skipDuplicates) duplicateIndexes.toHashSet() else HashSet()

        val tempDir = File(context.cacheDir, "restore-" + UUID.randomUUID().toString().replace("-", "")).apply { mkdirs() }
        val tempFiles = ArrayList<File>()
        val copiedFinal = ArrayList<File>()
        val idMap = HashMap<String, String>()
        try {
            val newSongs = ArrayList<Song>()
            var done = 0
            tracks.forEachIndexed { index, item ->
                if (!item.hasAudio) {
                    if (skip.contains(index)) duplicateOf[item.id]?.let { idMap[item.id] = it }
                    done++
                    progress(done / tracks.size.toFloat())
                    return@forEachIndexed
                }
                if (skip.contains(index)) {
                    duplicateOf[item.id]?.let { idMap[item.id] = it }
                    done++
                    progress(done / tracks.size.toFloat())
                    return@forEachIndexed
                }
                val newId = if (usedSongIds.add(item.id)) item.id else UUID.randomUUID().toString()
                val ext = extensionForMime(item.audioType)
                // newId.take(8) is not unique on its own: songs exported from
                // the same library can share the first eight characters
                // ("backupTestOne"/"backupTestTwo"), and the second copyRange
                // would overwrite the first staged file, leaving the final
                // move step with a missing source.
                val staged = File(tempDir, "song-" + index + "-" + newId.take(8) + ext)
                copyRange(staging, headerSize + item.audioOffset, item.audioSize, staged)
                tempFiles.add(staged)
                newSongs.add(
                    Song(
                        id = newId,
                        title = item.title,
                        artist = item.artist,
                        album = item.album,
                        filename = item.fileName,
                        path = staged.absolutePath,
                        duration = item.duration,
                        favorite = item.favorite,
                        lyrics = item.lyrics ?: "",
                        checkedAt = item.editedAt,
                        genre = item.genres.firstOrNull() ?: "",
                        addedAt = item.addedAt,
                        volumeFix = item.volumeFix,
                    ),
                )
                idMap[item.id] = newId
                done++
                progress(done / tracks.size.toFloat())
            }

            val newPlaylists = playlists.map { playlist ->
                val newId = if (usedPlaylistIds.add(playlist.id)) playlist.id else UUID.randomUUID().toString()
                var mapped = playlist.trackIds.mapNotNull { idMap[it] }
                if (skipDuplicates) mapped = mapped.distinct()
                Playlist(
                    id = newId,
                    name = playlist.name,
                    trackIds = mapped,
                    createdAt = playlist.createdAt.takeIf { it > 0 } ?: System.currentTimeMillis(),
                )
            }

            val existingPlayKeys = existingPlays.mapTo(HashSet()) { "${it.songId}|${it.at}" }
            val mappedPlays = plays.mapNotNull { play ->
                val mappedId = idMap[play.trackId] ?: return@mapNotNull null
                Play(mappedId, play.at, play.seconds, play.completed)
            }
            val mergedPlays = mappedPlays
                .groupBy { "${it.songId}|${it.at}" }
                .map { (_, group) ->
                    group.reduce { a, b -> Play(a.songId, a.at, maxOf(a.seconds, b.seconds), a.completed || b.completed) }
                }
                .filterNot { "${it.songId}|${it.at}" in existingPlayKeys }
            val allPlays = (existingPlays + mergedPlays).sortedBy { it.at }.takeLast(5000)

            val libraryFile = File(context.filesDir, "library.json")
            val playlistsFile = File(context.filesDir, "playlists.json")
            val historyFile = File(context.filesDir, "history.json")
            val oldLibrary = libraryFile.takeIf { it.exists() }?.readBytes()
            val oldPlaylists = playlistsFile.takeIf { it.exists() }?.readBytes()
            val oldHistory = historyFile.takeIf { it.exists() }?.readBytes()
            try {
                val audioDir = library.audioDirectory().apply { mkdirs() }
                val finalSongs = newSongs.map { song ->
                    var target = File(audioDir, File(song.path).name)
                    if (target.exists()) target = File(audioDir, "song-" + UUID.randomUUID().toString().replace("-", "") + extensionForMime(null, File(song.path).extension))
                    val stagedSource = File(song.path)
                    if (!stagedSource.renameTo(target)) {
                        // Some file systems move the file and then report the
                        // rename as failed; copy only when the source really
                        // stayed behind instead of crashing on a missing file.
                        if (stagedSource.exists()) {
                            stagedSource.copyTo(target, overwrite = false)
                            stagedSource.delete()
                        }
                    }
                    if (!target.exists()) throw IOException("The restored audio file is missing.")
                    copiedFinal.add(target)
                    song.copy(path = target.absolutePath)
                }
                library.save(if (merge) existing + finalSongs else finalSongs)
                library.savePlaylists(if (merge) existingPlaylists + newPlaylists else newPlaylists)
                library.savePlays(allPlays)
            } catch (error: Exception) {
                copiedFinal.forEach { runCatching { it.delete() } }
                if (oldLibrary != null) runCatching { writeAtomic(libraryFile, oldLibrary) }
                if (oldPlaylists != null) runCatching { writeAtomic(playlistsFile, oldPlaylists) }
                if (oldHistory != null) runCatching { writeAtomic(historyFile, oldHistory) }
                throw error
            }
            return BackupRestoreReport(
                tracks = newSongs.size,
                duplicates = skip.size,
                youtubeSkipped = youtubeCount,
                unsupported = unsupportedCount,
            )
        } finally {
            tempFiles.forEach { runCatching { it.delete() } }
            runCatching { tempDir.delete() }
        }
    }

    fun dispose() {
        runCatching { staging.delete() }
    }

    private fun extensionForMime(mime: String?, fallbackExtension: String? = null): String {
        val fromMime = when (mime) {
            "audio/mpeg" -> ".mp3"
            "audio/wav" -> ".wav"
            "audio/ogg" -> ".ogg"
            "audio/flac" -> ".flac"
            "audio/mp4", "audio/x-m4a" -> ".m4a"
            "audio/aiff" -> ".aiff"
            "audio/webm" -> ".webm"
            else -> null
        }
        if (fromMime != null) return fromMime
        val ext = fallbackExtension?.lowercase().orEmpty()
        return if (ext.matches(Regex("[a-z0-9]{1,8}"))) ".$ext" else ".audio"
    }

    private fun copyRange(source: File, offset: Long, length: Long, target: File) {
        source.inputStream().buffered(1024 * 1024).use { input ->
            var skipped = 0L
            val skipBuffer = ByteArray(64 * 1024)
            while (skipped < offset) {
                val read = input.read(skipBuffer, 0, minOf(skipBuffer.size.toLong(), offset - skipped).toInt())
                if (read < 0) throw IOException("Corrupt backup")
                skipped += read
            }
            target.outputStream().buffered(1024 * 1024).use { out ->
                var remaining = length
                val buffer = ByteArray(1024 * 1024)
                while (remaining > 0) {
                    val read = input.read(buffer, 0, minOf(buffer.size.toLong(), remaining).toInt())
                    if (read < 0) throw IOException("Corrupt backup")
                    out.write(buffer, 0, read)
                    remaining -= read
                }
            }
        }
    }

    private fun writeAtomic(target: File, bytes: ByteArray) {
        val temp = File(target.parentFile, target.name + ".tmp-" + UUID.randomUUID().toString().replace("-", ""))
        temp.writeBytes(bytes)
        runCatching { Files.move(temp.toPath(), target.toPath(), StandardCopyOption.REPLACE_EXISTING) }
            .onFailure { runCatching { target.writeBytes(bytes) } }
    }
}
