import XCTest
import CryptoKit
@testable import WaveCore

/// Cross-platform backup vector pinned from the web suite (src/data/backup/fixtures/v2.json),
/// plus synthetic round trips built and restored entirely inside WaveCore. If the fixture
/// decrypted by these tests stops matching, the change is not wire-compatible with the
/// web, Windows and Android implementations — do not "fix" the vector.
final class WaveBackupTests: XCTestCase {
    private let fixturePassword = "fixture-only-password"
    private let fixtureFingerprint = "a82bcb1aca80c815dd69ee261a2f57ce3d062c6cc63eb753dca92136a6dabcc4"
    private let archiveBase64 = "V0FWRUJLMQpRAAAAeyJ2ZXJzaW9uIjoxLCJ0cmFja3MiOltdLCJwbGF5bGlzdHMiOltdLCJhcnRpc3RzIjpbXSwiYWxidW1PcmRlcnMiOltdLCJwbGF5cyI6W119"
    private let fileBase64 = "V0FWRUJLMgrVAQAAeyJzaWduZWQiOnsidmVyc2lvbiI6MiwicHVibGljS2V5IjoiMDRjNjk5MDg0NjE3ZmFiNDU3YTQyZjFkMzkyY2YzMjdiNDcwNjI5OWQ4ZWZjYzcwMDc1M2YxNWUyN2EzNWQxYmEwZDYzZTNlNmJlZWJiNGY1OWNhNTRhMjViYzk4NzQ2YjI4MzNmNjg4ZTBjM2U2ZTY2ODY1NGZjZDU1YTk2NTM4ZSIsInNhbHQiOiIwMDAxMDIwMzA0MDUwNjA3MDgwOTBhMGIwYzBkMGUwZiIsIm5vbmNlIjoiMTAxMTEyMTMxNDE1MTYxNyIsInNpemUiOjkzLCJoYXNoZXMiOlsiYTcwZWVjYjdhNzg1MjA0NWQxMzdjNGY4OTMyY2FiNmUwZGE4Yzk1NzdhNzg1NDZiNTA2MTZiZTA1YjA0NDAwMCJdfSwic2lnbmF0dXJlIjoiMzZkOGE1ZGNiZWU0ZTFiM2FkZjBjYmZjYThkZTk5M2YwNjA5MzY0ZTMzZDAwMjkyZjA3ZmQzZDRlOTNiODJjZGZjZTA0NzFiYzNlZDE0N2E0MmFkNWEzNDkwODFjMzdmY2JiNzRlZmIyZThjYTkwNDg5NTUzMzRkM2U1MmU0YjYifWRnJf9mfsxHHU0rwXfr7R2n5rmZ/En9Qcf3d15cwa+QHKb35PnqqvLYRVSvw460Ou/MaXpOO0aooB1Rus/Wm+5ukwNA2NXfY5a/HxcHdeh1SQonNnHbrYJQoeub0iRxBEIoHwZX6Vk4MfMNrtk="

    private func temporaryDirectory(_ test: String) throws -> URL {
        let url = FileManager.default.temporaryDirectory
            .appendingPathComponent("wave-backup-tests-\(test)-\(UUID().uuidString)", isDirectory: true)
        try FileManager.default.createDirectory(at: url, withIntermediateDirectories: true)
        return url
    }

    private func testIdentity() throws -> BackupIdentityKey {
        BackupIdentityKey(key: try P256.Signing.PrivateKey(rawRepresentation: Data(repeating: 0x07, count: 32)))
    }

    func testPbkdf2HmacSha256MatchesThePublishedRfcVectors() {
        let one = WaveBackupFormat.pbkdf2HmacSHA256(password: Data("password".utf8), salt: Data("salt".utf8), iterations: 1, bytes: 32)
        XCTAssertEqual(WaveBackupFormat.hex(one), "120fb6cffcf8b32c43e7225256c4f837a86548c92ccc35480805987cb70be17b")
        let two = WaveBackupFormat.pbkdf2HmacSHA256(password: Data("password".utf8), salt: Data("salt".utf8), iterations: 2, bytes: 32)
        XCTAssertEqual(WaveBackupFormat.hex(two), "ae4d0c95af6b46d32d0adff928f06dd02a303f8ef3c251dfd6e2d85a95474c43")
        let many = WaveBackupFormat.pbkdf2HmacSHA256(password: Data("password".utf8), salt: Data("salt".utf8), iterations: 4096, bytes: 32)
        XCTAssertEqual(WaveBackupFormat.hex(many), "c5e478d59288c841aa530db6845c4c8d962893a001ce4e11a4963873aa98134a")
    }

    func testWebFixtureDecryptsToThePinnedArchive() throws {
        let dir = try temporaryDirectory("fixture")
        defer { try? FileManager.default.removeItem(at: dir) }
        let source = dir.appendingPathComponent("fixture.wavebk2")
        try XCTUnwrap(Data(base64Encoded: fileBase64)).write(to: source)
        let staging = dir.appendingPathComponent("fixture.wbk1")
        var progressCalls = 0
        let fingerprint = try WaveBackup.decryptArchive(sourceURL: source, stagingURL: staging, password: fixturePassword) { _ in
            progressCalls += 1
        }
        XCTAssertEqual(fingerprint, fixtureFingerprint)
        XCTAssertEqual(try Data(contentsOf: staging), Data(base64Encoded: archiveBase64))
        XCTAssertGreaterThan(progressCalls, 0)
    }

    func testWebFixtureRejectsAWrongPassword() throws {
        let dir = try temporaryDirectory("wrong-password")
        defer { try? FileManager.default.removeItem(at: dir) }
        let source = dir.appendingPathComponent("fixture.wavebk2")
        try XCTUnwrap(Data(base64Encoded: fileBase64)).write(to: source)
        let staging = dir.appendingPathComponent("fixture.wbk1")
        XCTAssertThrowsError(try WaveBackup.decryptArchive(sourceURL: source, stagingURL: staging, password: "not-the-password") { _ in })
        XCTAssertFalse(FileManager.default.fileExists(atPath: staging.path))
    }

    func testWebFixtureRejectsATamperedHeader() throws {
        let dir = try temporaryDirectory("tampered")
        defer { try? FileManager.default.removeItem(at: dir) }
        var bytes = try XCTUnwrap(Data(base64Encoded: fileBase64))
        // Flip the first hex digit of the public key inside the signed header.
        let needle = Data("\"publicKey\":\"".utf8)
        var index: Int?
        outer: for offset in 0 ..< max(0, bytes.count - needle.count) {
            if bytes[offset ..< offset + needle.count] == needle {
                index = offset + needle.count
                break outer
            }
        }
        let start = try XCTUnwrap(index)
        bytes[start] = bytes[start] == UInt8(ascii: "a") ? UInt8(ascii: "b") : UInt8(ascii: "a")
        let source = dir.appendingPathComponent("tampered.wavebk2")
        try bytes.write(to: source)
        let staging = dir.appendingPathComponent("tampered.wbk1")
        XCTAssertThrowsError(try WaveBackup.decryptArchive(sourceURL: source, stagingURL: staging, password: fixturePassword) { _ in })
    }

    private func makeSong(id: String, title: String, artist: String, addedAt: Date = Date(timeIntervalSince1970: 1_700_000_000)) -> Song {
        Song(
            id: id,
            title: title,
            artist: artist,
            album: "Album",
            duration: 200,
            fileName: "\(id).wav",
            isFavorite: true,
            addedAt: addedAt
        )
    }

    private func exportTestLibrary(archiveOutput: URL, password: String, identity: BackupIdentity) throws -> (tracks: Int, fingerprint: String) {
        let dir = archiveOutput.deletingLastPathComponent()
        // Two songs with real audio bytes on disk.
        var first = makeSong(id: "song-a", title: "First Song", artist: "Artist")
        first.genre = "ambient"
        var second = makeSong(id: "song-b", title: "Second Song", artist: "Artist")
        second.lyrics = "[00:01.00]hello"
        let songs = [first, second]
        let musicDir = dir.appendingPathComponent("out-music", isDirectory: true)
        try FileManager.default.createDirectory(at: musicDir, withIntermediateDirectories: true)
        for song in songs {
            let payload = Data("audio-bytes-for-\(song.id)".utf8)
            try payload.write(to: musicDir.appendingPathComponent(song.fileName))
        }
        let playlist = Playlist(id: "pl-1", name: "Mix", songIDs: ["song-a", "song-b"], createdAt: Date(timeIntervalSince1970: 1_700_000_100))
        let history = [
            HistoryEntry(songID: "song-a", playedAt: Date(timeIntervalSince1970: 1_700_000_200), completed: true, seconds: 200),
        ]
        let staging = dir.appendingPathComponent("export-staging.wbk1")
        let report = try BackupArchive.export(
            songs: songs,
            playlists: [playlist],
            history: history,
            audioURL: { song in musicDir.appendingPathComponent(song.fileName) },
            password: password,
            identity: identity,
            stagingURL: staging,
            outputURL: archiveOutput,
            progress: { _ in }
        )
        try? FileManager.default.removeItem(at: staging)
        return (report.tracks, report.fingerprint)
    }

    func testExportPrepareAndRestoreRoundTrip() throws {
        let dir = try temporaryDirectory("roundtrip")
        defer { try? FileManager.default.removeItem(at: dir) }
        let identity = try testIdentity()
        let backupURL = dir.appendingPathComponent("library.wavebk2")
        let export = try exportTestLibrary(archiveOutput: backupURL, password: "round-trip-password", identity: identity)
        XCTAssertEqual(export.tracks, 2)
        XCTAssertEqual(export.fingerprint.count, 64)

        let staging = dir.appendingPathComponent("restore-staging.wbk1")
        let prepared = try BackupArchive.prepare(sourceURL: backupURL, password: "round-trip-password", stagingURL: staging, existingSongs: []) { _ in }
        XCTAssertEqual(prepared.trackCount, 2)
        XCTAssertEqual(prepared.playlistCount, 1)
        XCTAssertEqual(prepared.playCount, 1)
        XCTAssertEqual(prepared.duplicateCount, 0)

        let musicDirectory = dir.appendingPathComponent("Music", isDirectory: true)
        let (report, storage) = try prepared.apply(
            skipDuplicates: false,
            merge: false,
            musicDirectory: musicDirectory,
            libraryURL: dir.appendingPathComponent("library.json"),
            playlistsURL: dir.appendingPathComponent("playlists.json"),
            historyURL: dir.appendingPathComponent("history.json"),
            existing: WaveLibraryStorage.empty
        ) { _ in }
        prepared.dispose()
        XCTAssertEqual(report.tracks, 2)
        XCTAssertEqual(storage.songs.count, 2)
        XCTAssertEqual(storage.playlists.count, 1)
        XCTAssertEqual(Set(storage.playlists[0].songIDs), Set(storage.songs.map(\.id)))
        XCTAssertEqual(storage.history.count, 1)
        // Audio bytes round trip exactly.
        for song in storage.songs {
            let restored = try Data(contentsOf: musicDirectory.appendingPathComponent(song.fileName))
            XCTAssertEqual(restored, Data("audio-bytes-for-\(song.id)".utf8))
        }
        // The index files decode with the same strategy LibraryPersistence uses.
        let decoder = JSONDecoder()
        decoder.dateDecodingStrategy = .iso8601
        let decoded = try decoder.decode([Song].self, from: Data(contentsOf: dir.appendingPathComponent("library.json")))
        XCTAssertEqual(decoded.count, 2)
    }

    func testRestoreSkipsDuplicatesAgainstTheExistingLibrary() throws {
        let dir = try temporaryDirectory("duplicates")
        defer { try? FileManager.default.removeItem(at: dir) }
        let identity = try testIdentity()
        let backupURL = dir.appendingPathComponent("library.wavebk2")
        _ = try exportTestLibrary(archiveOutput: backupURL, password: "round-trip-password", identity: identity)

        // Existing library already holds the first song by normalized title/artist/duration.
        let existing = makeSong(id: "existing-1", title: "First Song", artist: "Artist", addedAt: Date())
        let staging = dir.appendingPathComponent("restore-staging.wbk1")
        let prepared = try BackupArchive.prepare(sourceURL: backupURL, password: "round-trip-password", stagingURL: staging, existingSongs: [existing]) { _ in }
        XCTAssertEqual(prepared.duplicateCount, 1)

        let musicDirectory = dir.appendingPathComponent("Music", isDirectory: true)
        let existingStorage = WaveLibraryStorage(songs: [existing], playlists: [], history: [])
        let (report, storage) = try prepared.apply(
            skipDuplicates: true,
            merge: true,
            musicDirectory: musicDirectory,
            libraryURL: dir.appendingPathComponent("library.json"),
            playlistsURL: dir.appendingPathComponent("playlists.json"),
            historyURL: dir.appendingPathComponent("history.json"),
            existing: existingStorage
        ) { _ in }
        prepared.dispose()
        XCTAssertEqual(report.tracks, 1)
        XCTAssertEqual(report.duplicates, 1)
        XCTAssertEqual(storage.songs.count, 2)
        // Playlist references to the skipped duplicate follow the existing song id.
        XCTAssertEqual(storage.playlists.count, 1)
        XCTAssertTrue(storage.playlists[0].songIDs.contains("existing-1"))
    }

    func testRestoreIntoNonEmptyLibraryRequiresMerge() throws {
        let dir = try temporaryDirectory("require-merge")
        defer { try? FileManager.default.removeItem(at: dir) }
        let identity = try testIdentity()
        let backupURL = dir.appendingPathComponent("library.wavebk2")
        _ = try exportTestLibrary(archiveOutput: backupURL, password: "round-trip-password", identity: identity)

        let existing = makeSong(id: "existing-1", title: "Something Else", artist: "Artist")
        let staging = dir.appendingPathComponent("restore-staging.wbk1")
        let prepared = try BackupArchive.prepare(sourceURL: backupURL, password: "round-trip-password", stagingURL: staging, existingSongs: [existing]) { _ in }
        XCTAssertThrowsError(try prepared.apply(
            skipDuplicates: false,
            merge: false,
            musicDirectory: dir.appendingPathComponent("Music", isDirectory: true),
            libraryURL: dir.appendingPathComponent("library.json"),
            playlistsURL: dir.appendingPathComponent("playlists.json"),
            historyURL: dir.appendingPathComponent("history.json"),
            existing: WaveLibraryStorage(songs: [existing], playlists: [], history: [])
        ) { _ in }) { error in
            XCTAssertEqual(error as? WaveBackupError, .libraryNotEmpty)
        }
        prepared.dispose()
    }

    func testDuplicateKeyNormalization() {
        XCTAssertEqual(WaveBackupFormat.duplicateKey(title: "Song!", artist: "The ARTIST", duration: 200),
                       WaveBackupFormat.duplicateKey(title: "song", artist: "the artist", duration: 201.9))
        XCTAssertNotEqual(WaveBackupFormat.duplicateKey(title: "Song", artist: "A", duration: 200),
                          WaveBackupFormat.duplicateKey(title: "Song", artist: "B", duration: 200))
        XCTAssertEqual(WaveBackupFormat.duplicateKey(title: "x", artist: "a", duration: 200), "")
    }

    func testSafeId() {
        XCTAssertEqual(WaveBackupFormat.safeId("song-abc_123.wav"), "song-abc_123.wav")
        XCTAssertEqual(WaveBackupFormat.safeId(""), "")
        XCTAssertEqual(WaveBackupFormat.safeId(String(repeating: "a", count: 65)), "")
        XCTAssertEqual(WaveBackupFormat.safeId("../etc/passwd"), "..etcpasswd")
    }

    func testCanonicalSignedMatchesTheWebLayout() {
        XCTAssertEqual(
            WaveBackupFormat.canonicalSigned(publicKeyHex: "aa", saltHex: "bb", nonceHex: "cc", size: 93, hashes: ["dd", "ee"]),
            "{\"version\":2,\"publicKey\":\"aa\",\"salt\":\"bb\",\"nonce\":\"cc\",\"size\":93,\"hashes\":[\"dd\",\"ee\"]}"
        )
    }
}
