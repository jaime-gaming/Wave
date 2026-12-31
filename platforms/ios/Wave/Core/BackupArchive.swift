import Foundation

/**
 * Builds and restores the plain-text WAVEBK1 archive carried by a password-encrypted
 * WAVEBK2 backup. The archive layout (magic, little-endian manifest length, manifest
 * JSON, concatenated audio) is byte-compatible with the web app and the Windows and
 * Android builds. Settings, linked devices, folder locations and the backup signing
 * key are never exported. Restoring merges into the existing library; duplicates are
 * skipped on the user's choice and a failed restore rolls the index files back to
 * their previous bytes.
 */

public struct WaveLibraryStorage: Sendable {
    public var songs: [Song]
    public var playlists: [Playlist]
    public var history: [HistoryEntry]

    public init(songs: [Song], playlists: [Playlist], history: [HistoryEntry]) {
        self.songs = songs
        self.playlists = playlists
        self.history = history
    }

    public static let empty = WaveLibraryStorage(songs: [], playlists: [], history: [])
}

public struct BackupExportReport {
    public let tracks: Int
    public let skippedMissing: Int
    public let fingerprint: String

    public init(tracks: Int, skippedMissing: Int, fingerprint: String) {
        self.tracks = tracks
        self.skippedMissing = skippedMissing
        self.fingerprint = fingerprint
    }
}

public struct BackupRestoreReport {
    public let tracks: Int
    public let duplicates: Int
    public let youtubeSkipped: Int
    public let unsupported: Int

    public init(tracks: Int, duplicates: Int, youtubeSkipped: Int, unsupported: Int) {
        self.tracks = tracks
        self.duplicates = duplicates
        self.youtubeSkipped = youtubeSkipped
        self.unsupported = unsupported
    }
}

struct BackupTrackRecord {
    let id: String
    let title: String
    let artist: String
    let album: String
    let fileName: String
    let duration: Double
    let addedAt: Int64
    let favorite: Bool
    let lyrics: String?
    let genres: [String]
    let volumeFix: VolumeFix?
    let audioType: String?
    let audioOffset: Int64
    let audioSize: Int64

    var hasAudio: Bool { audioType != nil }
}

struct BackupPlaylistRecord {
    let id: String
    let name: String
    let trackIds: [String]
    let createdAt: Int64
}

struct BackupPlayRecord {
    let trackId: String
    let at: Int64
    let seconds: Int
    let completed: Bool
}

public enum BackupArchive {
    private struct ExportEntry {
        let sourceSize: Int64
        let open: URL
    }

    // MARK: - Export

    public static func export(
        songs: [Song],
        playlists: [Playlist],
        history: [HistoryEntry],
        audioURL: (Song) -> URL?,
        password: String,
        identity: BackupIdentity,
        stagingURL: URL,
        outputURL: URL,
        progress: (Double) -> Void
    ) throws -> BackupExportReport {
        var entries: [ExportEntry] = []
        var trackNodes: [[String: Any]] = []
        var exportIdByOriginal: [String: String] = [:]
        var skippedMissing = 0
        var offset: Int64 = 0
        for song in songs {
            guard let url = audioURL(song),
                  let attributes = try? FileManager.default.attributesOfItem(atPath: url.path),
                  let size = (attributes[.size] as? NSNumber)?.int64Value,
                  size > 0, size <= Int64(WaveBackupFormat.maxAudio)
            else {
                skippedMissing += 1
                continue
            }
            let mime = guessMime(extension: url.pathExtension)
            var id = WaveBackupFormat.safeId(song.id)
            if id.isEmpty {
                id = "song-" + String(WaveBackupFormat.sha256Hex(Data(song.id.utf8)).prefix(24))
            }
            exportIdByOriginal[song.id] = id
            var item: [String: Any] = [
                "id": id,
                "title": song.title.isEmpty ? "Untitled" : song.title,
                "artist": song.artist.isEmpty ? "Unknown artist" : song.artist,
                "album": song.album,
                "fileName": song.fileName.isEmpty ? id + extensionFor(mime: mime) : song.fileName,
                "duration": song.duration.isFinite ? song.duration : 0.0,
                "size": size,
                "addedAt": Int64(song.addedAt.timeIntervalSince1970 * 1000),
                "favorite": song.isFavorite,
            ]
            if let lyrics = song.lyrics, !lyrics.isEmpty, lyrics.utf8.count <= 512 * 1024 {
                item["lyrics"] = lyrics
            }
            if let genre = song.genre, !genre.isEmpty {
                item["genres"] = [genre]
            }
            if let fix = song.volumeFix {
                item["volumeFix"] = WaveBackupFormat.volumeFixObject(fix)
            }
            item["audio"] = ["offset": offset, "size": size, "type": mime]
            offset += size
            trackNodes.append(item)
            entries.append(ExportEntry(sourceSize: size, open: url))
        }

        var playlistNodes: [[String: Any]] = []
        for playlist in playlists {
            var id = WaveBackupFormat.safeId(playlist.id)
            if id.isEmpty { id = "pl-" + String(UUID().uuidString.prefix(24)) }
            let mapped = playlist.songIDs.compactMap { exportIdByOriginal[$0] }
            playlistNodes.append([
                "id": id,
                "name": playlist.name,
                "description": "",
                "trackIds": mapped,
                "createdAt": Int64(playlist.createdAt.timeIntervalSince1970 * 1000),
                "updatedAt": Int64(playlist.createdAt.timeIntervalSince1970 * 1000),
            ])
        }

        var playNodes: [[String: Any]] = []
        var seenPlayIds = Set<String>()
        for play in history {
            guard let mappedTrack = exportIdByOriginal[play.songID] else { continue }
            let at = Int64(play.playedAt.timeIntervalSince1970 * 1000)
            if at <= 0 { continue }
            let seconds = play.seconds.map { min(max(Int($0), 0), 24 * 3600) } ?? 0
            let base = WaveBackupFormat.sha256Hex(Data("\(mappedTrack)|\(at)|\(seconds)|\(play.completed ? 1 : 0)".utf8))
            var id = base
            var n = 0
            while !seenPlayIds.insert(id).inserted {
                n += 1
                id = "\(base)-\(n)"
            }
            playNodes.append([
                "id": id,
                "trackId": mappedTrack,
                "at": at,
                "seconds": seconds,
                "completed": play.completed,
            ])
        }

        let manifestObject: [String: Any] = [
            "version": 1,
            "tracks": trackNodes,
            "playlists": playlistNodes,
            "artists": [],
            "albumOrders": [],
            "plays": playNodes,
        ]
        let manifest = try JSONSerialization.data(withJSONObject: manifestObject)
        guard manifest.count <= WaveBackupFormat.maxArchiveManifest else {
            throw WaveBackupError.backupTooLarge
        }

        let totalAudio = entries.reduce(Int64(0)) { $0 + $1.sourceSize }
        var copiedAudio: Int64 = 0
        FileManager.default.createFile(atPath: stagingURL.path, contents: nil)
        let output = try FileHandle(forWritingTo: stagingURL)
        defer { try? output.close() }
        output.write(Data(WaveBackupFormat.archiveMagic.utf8))
        withUnsafeBytes(of: UInt32(manifest.count).littleEndian) { output.write(Data($0)) }
        output.write(manifest)
        for entry in entries {
            let input = try FileHandle(forReadingFrom: entry.open)
            defer { try? input.close() }
            var remaining = entry.sourceSize
            while remaining > 0 {
                let wanted = Int(min(Int64(1024 * 1024), remaining))
                guard let piece = try input.read(upToCount: wanted), !piece.isEmpty else {
                    throw WaveBackupError.corruptBackup
                }
                output.write(piece)
                remaining -= Int64(piece.count)
                copiedAudio += Int64(piece.count)
                progress(totalAudio == 0 ? 0.6 : 0.6 * Double(copiedAudio) / Double(totalAudio))
            }
        }
        try output.close()
        let fingerprint = try WaveBackup.encryptArchive(
            archiveURL: stagingURL,
            outputURL: outputURL,
            password: password,
            identity: identity,
            progress: { progress(0.6 + 0.4 * $0) }
        )
        return BackupExportReport(tracks: trackNodes.count, skippedMissing: skippedMissing, fingerprint: fingerprint)
    }

    // MARK: - Restore: prepare

    /**
     * Verifies and parses a backup without writing anything to the library. The
     * decrypted archive lives at `stagingURL` until `PreparedBackup.apply` or
     * `PreparedBackup.dispose` is called.
     */
    public static func prepare(
        sourceURL: URL,
        password: String,
        stagingURL: URL,
        existingSongs: [Song],
        progress: (Double) -> Void
    ) throws -> PreparedBackup {
        let fingerprint = try WaveBackup.decryptArchive(sourceURL: sourceURL, stagingURL: stagingURL, password: password, progress: progress)

        let stagingLength = (try FileManager.default.attributesOfItem(atPath: stagingURL.path)[.size] as? NSNumber)?.int64Value ?? 0
        let input = try FileHandle(forReadingFrom: stagingURL)
        defer { try? input.close() }
        let magic = try WaveBackup.readExactly(input, count: 8)
        guard String(decoding: magic, as: UTF8.self) == WaveBackupFormat.archiveMagic else {
            throw WaveBackupError.invalidBackup
        }
        let lengthBytes = try WaveBackup.readExactly(input, count: 4)
        let manifestLength = Int64(WaveBackup.leUInt32(lengthBytes, offset: 0))
        guard manifestLength > 0, manifestLength <= Int64(WaveBackupFormat.maxArchiveManifest), 12 + manifestLength <= stagingLength else {
            throw WaveBackupError.corruptBackup
        }
        let manifestData = try WaveBackup.readExactly(input, count: Int(manifestLength))
        let headerSize: Int64 = 12 + manifestLength
        guard let root = try? JSONSerialization.jsonObject(with: manifestData) as? [String: Any] else {
            throw WaveBackupError.invalidBackup
        }
        guard WaveBackupFormat.intValue(root["version"]) == 1 else {
            throw WaveBackupError.unsupportedVersion
        }
        for name in ["artists", "albumOrders"] {
            guard root[name] is [Any] else { throw WaveBackupError.invalidBackup }
        }
        guard let tracksArray = root["tracks"] as? [Any],
              let playlistArray = root["playlists"] as? [Any],
              let playsArray = root["plays"] as? [Any] else {
            throw WaveBackupError.invalidBackup
        }
        guard tracksArray.count <= WaveBackupFormat.maxRecords,
              playlistArray.count <= WaveBackupFormat.maxRecords,
              playsArray.count <= WaveBackupFormat.maxRecords else {
            throw WaveBackupError.invalidBackup
        }

        let (tracks, unsupported) = try parseTracks(tracksArray, stagingLength: stagingLength, headerSize: headerSize)
        let playlists = parsePlaylists(playlistArray)
        let plays = parsePlays(playsArray)

        // Duplicate check against the current library: same normalized title/artist and similar duration.
        var existingKeys: [String: String] = [:]
        for song in existingSongs {
            let key = WaveBackupFormat.duplicateKey(title: song.title, artist: song.artist, duration: song.duration)
            if !key.isEmpty, existingKeys[key] == nil {
                existingKeys[key] = song.id
            }
        }
        var duplicateIndexes: [Int] = []
        var duplicateOf: [String: String] = [:]
        for (index, track) in tracks.enumerated() {
            let key = WaveBackupFormat.duplicateKey(title: track.title, artist: track.artist, duration: track.duration)
            if !key.isEmpty, let match = existingKeys[key] {
                duplicateIndexes.append(index)
                duplicateOf[track.id] = match
            }
        }
        return PreparedBackup(
            stagingURL: stagingURL,
            headerSize: headerSize,
            fingerprint: fingerprint,
            tracks: tracks,
            playlists: playlists,
            plays: plays,
            duplicateIndexes: duplicateIndexes,
            duplicateOf: duplicateOf,
            unsupportedCount: unsupported
        )
    }

    private static func parseTracks(_ array: [Any], stagingLength: Int64, headerSize: Int64) throws -> ([BackupTrackRecord], Int) {
        var out: [BackupTrackRecord] = []
        var unsupported = 0
        var offset: Int64 = 0
        var seenIds = Set<String>()
        for element in array {
            if out.count >= WaveBackupFormat.maxRecords {
                unsupported += 1
                continue
            }
            guard let node = element as? [String: Any] else {
                unsupported += 1
                continue
            }
            var audioType: String?
            var audioOffset: Int64 = 0
            var audioSize: Int64 = 0
            if let audioNode = node["audio"] as? [String: Any] {
                let type = WaveBackupFormat.stringValue(audioNode["type"]) ?? ""
                let size = WaveBackupFormat.int64Value(audioNode["size"]) ?? -1
                let off = WaveBackupFormat.int64Value(audioNode["offset"]) ?? -1
                let plausible = size > 0 && size <= Int64(WaveBackupFormat.maxAudio) && off >= 0 &&
                    off == offset && off + size <= stagingLength - headerSize
                // The archive interleaves audio contiguously; a value off the cursor
                // cannot be realigned, so it is fatal. Unsupported types still consume
                // their bytes so later records stay aligned.
                guard plausible else { throw WaveBackupError.corruptBackup }
                if Self.audioMimes.contains(type) {
                    audioType = type
                    audioOffset = off
                    audioSize = size
                }
                offset += size
            }
            let source = WaveBackupFormat.stringValue(node["source"]) ?? ""
            let videoId = WaveBackupFormat.stringValue(node["videoId"]) ?? ""
            let id = WaveBackupFormat.safeId(WaveBackupFormat.stringValue(node["id"]) ?? "")
            let title = {
                let value = WaveBackupFormat.stringValue(node["title"]) ?? ""
                return value.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty ? "Untitled" : value
            }()
            let artist = {
                let value = WaveBackupFormat.stringValue(node["artist"]) ?? ""
                return value.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty ? "Unknown artist" : value
            }()
            let album = WaveBackupFormat.stringValue(node["album"]) ?? ""
            let duration = WaveBackupFormat.doubleValue(node["duration"])?.isFinite == true ? WaveBackupFormat.doubleValue(node["duration"])! : 0.0
            let addedAt = max(WaveBackupFormat.int64Value(node["addedAt"]) ?? 0, 0)
            let isYoutube = source == "youtube" && !videoId.isEmpty
            if id.isEmpty {
                unsupported += 1
                continue
            }
            if audioType == nil && !isYoutube {
                unsupported += 1
                continue
            }
            if !seenIds.insert(id).inserted {
                unsupported += 1
                continue
            }
            let fileName = (WaveBackupFormat.stringValue(node["fileName"]) ?? "").isEmpty ? id : WaveBackupFormat.stringValue(node["fileName"])!
            let lyricsRaw = WaveBackupFormat.stringValue(node["lyrics"])
            let lyrics: String?
            if let lyricsRaw, !lyricsRaw.isEmpty, lyricsRaw.utf8.count <= 512 * 1024 {
                lyrics = lyricsRaw
            } else {
                // Web backups carry a Lyrics object; pick its raw text when present.
                if let object = node["lyrics"] as? [String: Any],
                   let raw = WaveBackupFormat.stringValue(object["raw"]),
                   !raw.isEmpty, raw.utf8.count <= 512 * 1024 {
                    lyrics = raw
                } else {
                    lyrics = nil
                }
            }
            var genres: [String] = []
            if let genresNode = node["genres"] as? [Any] {
                for value in genresNode {
                    if let genre = WaveBackupFormat.stringValue(value) {
                        let trimmed = genre.trimmingCharacters(in: .whitespacesAndNewlines)
                        if !trimmed.isEmpty && trimmed.count <= 64 { genres.append(trimmed) }
                    }
                }
            }
            let volumeFix = (node["volumeFix"] as? [String: Any]).flatMap { WaveBackupFormat.parseVolumeFix($0) }
            out.append(BackupTrackRecord(
                id: id,
                title: title,
                artist: artist,
                album: album,
                fileName: fileName,
                duration: duration,
                addedAt: addedAt,
                favorite: WaveBackupFormat.boolValue(node["favorite"]) ?? false,
                lyrics: lyrics,
                genres: genres,
                volumeFix: volumeFix,
                audioType: audioType,
                audioOffset: audioOffset,
                audioSize: audioSize
            ))
        }
        // All audio bytes must be accounted for: no trailing or missing payloads.
        if headerSize + offset != stagingLength {
            throw WaveBackupError.corruptBackup
        }
        return (out, unsupported)
    }

    private static func parsePlaylists(_ array: [Any]) -> [BackupPlaylistRecord] {
        var out: [BackupPlaylistRecord] = []
        for element in array {
            guard let node = element as? [String: Any] else { continue }
            let id = WaveBackupFormat.safeId(WaveBackupFormat.stringValue(node["id"]) ?? "")
            if id.isEmpty { continue }
            let nameRaw = WaveBackupFormat.stringValue(node["name"]) ?? ""
            let name = nameRaw.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty ? "Playlist" : nameRaw
            var ids: [String] = []
            if let trackIds = node["trackIds"] as? [Any] {
                for value in trackIds {
                    let safe = WaveBackupFormat.safeId(WaveBackupFormat.stringValue(value) ?? "")
                    if !safe.isEmpty { ids.append(safe) }
                }
            }
            out.append(BackupPlaylistRecord(
                id: id,
                name: name,
                trackIds: ids,
                createdAt: max(WaveBackupFormat.int64Value(node["createdAt"]) ?? 0, 0)
            ))
        }
        return out
    }

    private static func parsePlays(_ array: [Any]) -> [BackupPlayRecord] {
        var out: [BackupPlayRecord] = []
        for element in array {
            guard let node = element as? [String: Any] else { continue }
            let trackId = WaveBackupFormat.safeId(WaveBackupFormat.stringValue(node["trackId"]) ?? "")
            let at = WaveBackupFormat.int64Value(node["at"]) ?? 0
            let seconds = min(max(WaveBackupFormat.intValue(node["seconds"]) ?? 0, 0), 24 * 3600)
            if trackId.isEmpty || at <= 0 { continue }
            out.append(BackupPlayRecord(
                trackId: trackId,
                at: at,
                seconds: seconds,
                completed: WaveBackupFormat.boolValue(node["completed"]) ?? false
            ))
        }
        return out
    }

    static func guessMime(extension ext: String) -> String {
        switch ext.lowercased() {
        case "mp3": return "audio/mpeg"
        case "wav": return "audio/wav"
        case "ogg", "opus": return "audio/ogg"
        case "flac": return "audio/flac"
        case "m4a", "mp4", "aac": return "audio/mp4"
        case "aiff", "aif": return "audio/aiff"
        case "webm": return "audio/webm"
        default: return "application/octet-stream"
        }
    }

    static func extensionFor(mime: String?) -> String {
        switch mime {
        case "audio/mpeg": return ".mp3"
        case "audio/wav": return ".wav"
        case "audio/ogg": return ".ogg"
        case "audio/flac": return ".flac"
        case "audio/mp4", "audio/x-m4a": return ".m4a"
        case "audio/aiff": return ".aiff"
        case "audio/webm": return ".webm"
        default: return ".audio"
        }
    }

    private static let audioMimes: Set<String> = [
        "audio/mpeg", "audio/wav", "audio/ogg", "audio/flac", "audio/mp4", "audio/aiff", "audio/webm",
        "audio/x-m4a", "audio/wave",
    ]
}

/**
 * A backup that has been decrypted and parsed but not applied yet. The decrypted
 * archive lives at `stagingURL` until `apply` or `dispose` is called.
 */
public final class PreparedBackup: Identifiable {
    public let id = UUID()
    public let stagingURL: URL
    let headerSize: Int64
    public let fingerprint: String
    let tracks: [BackupTrackRecord]
    let playlists: [BackupPlaylistRecord]
    let plays: [BackupPlayRecord]
    let duplicateIndexes: [Int]
    let duplicateOf: [String: String]
    public let unsupportedCount: Int

    init(
        stagingURL: URL,
        headerSize: Int64,
        fingerprint: String,
        tracks: [BackupTrackRecord],
        playlists: [BackupPlaylistRecord],
        plays: [BackupPlayRecord],
        duplicateIndexes: [Int],
        duplicateOf: [String: String],
        unsupportedCount: Int
    ) {
        self.stagingURL = stagingURL
        self.headerSize = headerSize
        self.fingerprint = fingerprint
        self.tracks = tracks
        self.playlists = playlists
        self.plays = plays
        self.duplicateIndexes = duplicateIndexes
        self.duplicateOf = duplicateOf
        self.unsupportedCount = unsupportedCount
    }

    public var trackCount: Int { tracks.count }
    public var playlistCount: Int { playlists.count }
    public var playCount: Int { plays.count }
    public var duplicateCount: Int { duplicateIndexes.count }
    public var youtubeCount: Int { tracks.filter { !$0.hasAudio }.count }

    public func dispose() {
        try? FileManager.default.removeItem(at: stagingURL)
    }

    /**
     * Restores the backup into the library, merging by default. Throws
     * `WaveBackupError.libraryNotEmpty` when the library is not empty and
     * `merge` is false. On any failure the index files and the audio
     * directory are rolled back to their previous state.
     */
    public func apply(
        skipDuplicates: Bool,
        merge: Bool,
        musicDirectory: URL,
        libraryURL: URL,
        playlistsURL: URL,
        historyURL: URL,
        existing: WaveLibraryStorage,
        progress: (Double) -> Void
    ) throws -> (BackupRestoreReport, WaveLibraryStorage) {
        if !existing.songs.isEmpty && !merge {
            throw WaveBackupError.libraryNotEmpty
        }
        var usedSongIds = Set(existing.songs.map(\.id))
        var usedPlaylistIds = Set(existing.playlists.map(\.id))
        let skip = Set(skipDuplicates ? duplicateIndexes : [])

        let tempDir = FileManager.default.temporaryDirectory
            .appendingPathComponent("restore-\(UUID().uuidString)", isDirectory: true)
        try FileManager.default.createDirectory(at: tempDir, withIntermediateDirectories: true)
        defer { try? FileManager.default.removeItem(at: tempDir) }

        var idMap: [String: String] = [:]
        var newSongs: [Song] = []
        var stagedFiles: [String: URL] = [:]
        var done = 0
        for (index, item) in tracks.enumerated() {
            if skip.contains(index) {
                if let mapped = duplicateOf[item.id] { idMap[item.id] = mapped }
                done += 1
                progress(Double(done) / Double(max(tracks.count, 1)))
                continue
            }
            guard item.hasAudio else {
                done += 1
                progress(Double(done) / Double(max(tracks.count, 1)))
                continue
            }
            let newId = usedSongIds.insert(item.id).inserted ? item.id : UUID().uuidString
            let ext = BackupArchive.extensionFor(mime: item.audioType)
            let staged = tempDir.appendingPathComponent("song-\(newId)\(ext)")
            try BackupArchive.copyRange(
                from: stagingURL,
                offset: headerSize + item.audioOffset,
                length: item.audioSize,
                to: staged
            )
            stagedFiles[newId] = staged
            let addedAt = item.addedAt > 0
                ? Date(timeIntervalSince1970: TimeInterval(item.addedAt) / 1000)
                : Date()
            let song = Song(
                id: newId,
                title: item.title,
                artist: item.artist,
                album: item.album,
                duration: item.duration.isFinite && item.duration >= 0 ? item.duration : 0,
                fileName: staged.lastPathComponent,
                lyrics: item.lyrics,
                isFavorite: item.favorite,
                genre: item.genres.first,
                addedAt: addedAt,
                volumeFix: item.volumeFix
            )
            newSongs.append(song)
            idMap[item.id] = newId
            done += 1
            progress(Double(done) / Double(max(tracks.count, 1)))
        }

        let newPlaylists: [Playlist] = playlists.map { playlist in
            let newId = usedPlaylistIds.insert(playlist.id).inserted ? playlist.id : UUID().uuidString
            var mapped = playlist.trackIds.compactMap { idMap[$0] }
            if skipDuplicates {
                var seen = Set<String>()
                mapped = mapped.filter { seen.insert($0).inserted }
            }
            let created = playlist.createdAt > 0
                ? Date(timeIntervalSince1970: TimeInterval(playlist.createdAt) / 1000)
                : Date()
            return Playlist(id: newId, name: playlist.name, songIDs: mapped, createdAt: created)
        }

        let existingPlayKeys = Set(existing.history.map { "\($0.songID)|\(Int64($0.playedAt.timeIntervalSince1970 * 1000))" })
        var mergedPlays: [HistoryEntry] = []
        var byKey: [String: HistoryEntry] = [:]
        for play in plays {
            guard let mappedId = idMap[play.trackId] else { continue }
            let key = "\(mappedId)|\(play.at)"
            let candidate = HistoryEntry(
                songID: mappedId,
                playedAt: Date(timeIntervalSince1970: TimeInterval(play.at) / 1000),
                completed: play.completed,
                seconds: TimeInterval(play.seconds)
            )
            if let current = byKey[key] {
                let seconds = max(current.seconds ?? 0, candidate.seconds ?? 0)
                byKey[key] = HistoryEntry(
                    songID: current.songID,
                    playedAt: current.playedAt,
                    completed: current.completed || candidate.completed,
                    seconds: seconds
                )
            } else {
                byKey[key] = candidate
            }
        }
        for (key, entry) in byKey where !existingPlayKeys.contains(key) {
            mergedPlays.append(entry)
        }
        let allPlays = (existing.history + mergedPlays)
            .sorted { $0.playedAt < $1.playedAt }
            .suffix(5000)

        let oldLibrary = try? Data(contentsOf: libraryURL)
        let oldPlaylists = try? Data(contentsOf: playlistsURL)
        let oldHistory = try? Data(contentsOf: historyURL)
        var copiedFinals: [URL] = []
        do {
            try FileManager.default.createDirectory(at: musicDirectory, withIntermediateDirectories: true)
            var finalSongs: [Song] = []
            for song in newSongs {
                var target = musicDirectory.appendingPathComponent(song.fileName)
                if FileManager.default.fileExists(atPath: target.path) {
                    target = musicDirectory.appendingPathComponent(
                        "song-\(UUID().uuidString)\((song.fileName as NSString).pathExtension.isEmpty ? "" : "." + (song.fileName as NSString).pathExtension)"
                    )
                }
                let staged = stagedFiles[song.id]!
                try FileManager.default.moveItem(at: staged, to: target)
                copiedFinals.append(target)
                var final = song
                final.fileName = target.lastPathComponent
                finalSongs.append(final)
            }
            let finalSongsList = merge ? existing.songs + finalSongs : finalSongs
            let finalPlaylists = merge ? existing.playlists + newPlaylists : newPlaylists
            try Self.writeJSON(finalSongsList, to: libraryURL)
            try Self.writeJSON(finalPlaylists, to: playlistsURL)
            try Self.writeJSON(Array(allPlays), to: historyURL)
            return (
                BackupRestoreReport(
                    tracks: finalSongs.count,
                    duplicates: skip.count,
                    youtubeSkipped: tracks.filter { !$0.hasAudio }.count,
                    unsupported: unsupportedCount
                ),
                WaveLibraryStorage(
                    songs: finalSongsList,
                    playlists: finalPlaylists,
                    history: Array(allPlays)
                )
            )
        } catch {
            for copied in copiedFinals { try? FileManager.default.removeItem(at: copied) }
            if let oldLibrary { try? oldLibrary.write(to: libraryURL, options: .atomic) }
            if let oldPlaylists { try? oldPlaylists.write(to: playlistsURL, options: .atomic) }
            if let oldHistory { try? oldHistory.write(to: historyURL, options: .atomic) }
            throw error
        }
    }

    private static func writeJSON<T: Encodable>(_ value: T, to url: URL) throws {
        let encoder = JSONEncoder()
        encoder.outputFormatting = [.prettyPrinted, .sortedKeys]
        encoder.dateEncodingStrategy = .iso8601
        let data = try encoder.encode(value)
        try data.write(to: url, options: .atomic)
    }
}

extension BackupArchive {
    static func copyRange(from source: URL, offset: Int64, length: Int64, to target: URL) throws {
        let input = try FileHandle(forReadingFrom: source)
        defer { try? input.close() }
        var skipped: Int64 = 0
        while skipped < offset {
            let wanted = Int(min(Int64(64 * 1024), offset - skipped))
            let piece = try input.read(upToCount: wanted)
            guard let piece, !piece.isEmpty else { throw WaveBackupError.corruptBackup }
            skipped += Int64(piece.count)
        }
        FileManager.default.createFile(atPath: target.path, contents: nil)
        let output = try FileHandle(forWritingTo: target)
        defer { try? output.close() }
        var remaining = length
        while remaining > 0 {
            let wanted = Int(min(Int64(1024 * 1024), remaining))
            let piece = try input.read(upToCount: wanted)
            guard let piece, !piece.isEmpty else { throw WaveBackupError.corruptBackup }
            output.write(piece)
            remaining -= Int64(piece.count)
        }
    }
}
