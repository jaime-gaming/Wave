import CryptoKit
import Foundation

/// The v2 application-frame layer: strict validation, pagination and the chunked
/// transfer assembler. Mirrors src/sync/protocol.ts and the Android port. Every
/// bound is identical to the web client. Frames arrive already sealed by the
/// pairing session; this layer turns them into trusted objects.
public enum WaveSyncProtocol {
    public static let defaultChunkBytes = 24 * 1024
    public static let maxLoanTrackBytes: UInt64 = 200 * 1024 * 1024
    public static let maxLibraryEntries = 50_000
    public static let maxFrameBytes = 96 * 1024
    public static let maxDurationSeconds = 86_400.0

    // MARK: - Models

    public struct LibraryEntry: Equatable {
        public let trackId: String
        public let title: String
        public let artist: String
        public let album: String
        public let duration: Double
        public let size: UInt64

        public init(trackId: String, title: String, artist: String, album: String, duration: Double, size: UInt64) {
            self.trackId = trackId
            self.title = title
            self.artist = artist
            self.album = album
            self.duration = duration
            self.size = size
        }
    }

    public struct LoanRequest: Equatable {
        public let loanId: String
        public let trackId: String
        public let deviceId: String
        public let size: UInt64
        public let pinned: Bool
        public let title: String?
        public let artist: String?

        public init(loanId: String, trackId: String, deviceId: String, size: UInt64, pinned: Bool = false, title: String? = nil, artist: String? = nil) {
            self.loanId = loanId
            self.trackId = trackId
            self.deviceId = deviceId
            self.size = size
            self.pinned = pinned
            self.title = title
            self.artist = artist
        }
    }

    public struct TransferMeta: Equatable {
        public let loanId: String
        public let trackId: String
        public let size: UInt64
        public let sha256: String
        public let chunkSize: Int
        public let chunkCount: Int
        public let mime: String?

        public init(loanId: String, trackId: String, size: UInt64, sha256: String, chunkSize: Int, chunkCount: Int, mime: String?) {
            self.loanId = loanId
            self.trackId = trackId
            self.size = size
            self.sha256 = sha256
            self.chunkSize = chunkSize
            self.chunkCount = chunkCount
            self.mime = mime
        }
    }

    public enum ApplicationFrame {
        case libraryIndex(entries: [LibraryEntry], complete: Bool)
        case loanOffer(requests: [LoanRequest])
        case transferStart(meta: TransferMeta)
        case transferChunk(loanId: String, index: Int, data: String)
        case transferComplete(loanId: String, sha256: String)
        case transferAbort(loanId: String, reason: String)
        case error(code: String, message: String)
        case ping(at: UInt64)
        case pong(at: UInt64)
    }

    // MARK: - Parsing

    private static let idPattern = "^[A-Za-z0-9_-]{1,72}$"
    private static let sha256Pattern = "^[0-9a-f]{64}$"
    private static let mimePattern = "^(audio/[a-z0-9.+-]+|application/octet-stream)$"
    private static let base64Pattern = "^[A-Za-z0-9+/]*={0,2}$"

    private static func matches(_ value: String, _ pattern: String) -> Bool {
        guard let range = value.range(of: pattern, options: .regularExpression) else { return false }
        return range.lowerBound == value.startIndex && range.upperBound == value.endIndex
    }

    private static func id(_ value: Any?) -> String? {
        (value as? String).flatMap { matches($0, idPattern) ? $0 : nil }
    }

    private static func text(_ value: Any?, max: Int) -> String? {
        guard let string = value as? String, string.count <= max else { return nil }
        return string
    }

    private static func number(_ value: Any?) -> Double? {
        if let number = value as? NSNumber {
            let d = number.doubleValue
            return d.isFinite ? d : nil
        }
        return nil
    }

    private static func count(_ value: Any?, max: UInt64) -> UInt64? {
        guard let d = number(value), d >= 0, d <= Double(max), d == d.rounded(.down) else { return nil }
        return UInt64(d)
    }

    private static func seconds(_ value: Any?) -> Double? {
        guard let d = number(value), d >= 0, d <= maxDurationSeconds else { return nil }
        return d
    }

    private static func entry(from raw: Any?) -> LibraryEntry? {
        guard let map = raw as? [String: Any],
              let trackId = id(map["trackId"]),
              let title = text(map["title"], max: 200),
              let artist = text(map["artist"], max: 200),
              let album = text(map["album"], max: 200),
              let duration = seconds(map["duration"]),
              let size = count(map["size"], max: maxLoanTrackBytes), size > 0
        else { return nil }
        return LibraryEntry(trackId: trackId, title: title, artist: artist, album: album, duration: duration, size: size)
    }

    private static func entryDictionary(_ entry: LibraryEntry) -> [String: Any] {
        [
            "trackId": entry.trackId,
            "title": String(entry.title.prefix(200)),
            "artist": String(entry.artist.prefix(200)),
            "album": String(entry.album.prefix(200)),
            "duration": entry.duration,
            "size": Double(entry.size),
        ]
    }

    private static func request(from raw: Any?) -> LoanRequest? {
        guard let map = raw as? [String: Any],
              let loanId = id(map["loanId"]),
              let trackId = id(map["trackId"]),
              let deviceId = id(map["deviceId"]),
              let size = count(map["size"], max: maxLoanTrackBytes), size > 0
        else { return nil }
        var pinned = false
        if let rawPinned = map["pinned"] {
            guard let bool = rawPinned as? Bool else { return nil }
            pinned = bool
        }
        var title: String?
        if map.keys.contains("title") {
            guard let value = text(map["title"], max: 200) else { return nil }
            title = value
        }
        var artist: String?
        if map.keys.contains("artist") {
            guard let value = text(map["artist"], max: 200) else { return nil }
            artist = value
        }
        return LoanRequest(loanId: loanId, trackId: trackId, deviceId: deviceId, size: size, pinned: pinned, title: title, artist: artist)
    }

    private static func requestDictionary(_ request: LoanRequest) -> [String: Any] {
        var map: [String: Any] = [
            "loanId": request.loanId,
            "trackId": request.trackId,
            "deviceId": request.deviceId,
            "size": Double(request.size),
        ]
        if request.pinned { map["pinned"] = true }
        if let title = request.title { map["title"] = String(title.prefix(200)) }
        if let artist = request.artist { map["artist"] = String(artist.prefix(200)) }
        return map
    }

    private static func meta(from map: [String: Any]) -> TransferMeta? {
        guard let loanId = id(map["loanId"]),
              let trackId = id(map["trackId"]),
              let size = count(map["size"], max: maxLoanTrackBytes), size > 0,
              let sha256 = text(map["sha256"], max: 64), matches(sha256, sha256Pattern),
              let chunkSize = count(map["chunkSize"], max: UInt64(maxFrameBytes)), chunkSize >= 1,
              let chunkCount = count(map["chunkCount"], max: maxLoanTrackBytes / 1024 + 1), chunkCount >= 1
        else { return nil }
        var mime: String?
        if let rawMime = map["mime"] {
            guard let value = text(rawMime, max: 100), matches(value, mimePattern) else { return nil }
            mime = value
        }
        guard (size + chunkSize - 1) / chunkSize == chunkCount else { return nil }
        return TransferMeta(loanId: loanId, trackId: trackId, size: size, sha256: sha256, chunkSize: Int(chunkSize), chunkCount: Int(chunkCount), mime: mime)
    }

    /// Strictly parse an application frame map (already unsealed by the session).
    public static func parseApplicationFrame(_ raw: [String: Any]) -> ApplicationFrame? {
        guard let type = raw["type"] as? String else { return nil }
        switch type {
        case "library-index":
            guard let list = raw["entries"] as? [Any], list.count <= maxLibraryEntries else { return nil }
            let entries = list.map(entry(from:))
            if entries.contains(where: { $0 == nil }) { return nil }
            return .libraryIndex(entries: entries.compactMap { $0 }, complete: (raw["complete"] as? Bool) == true)
        case "loan-offer":
            guard let list = raw["requests"] as? [Any], list.count <= maxLibraryEntries else { return nil }
            let requests = list.map(request(from:))
            if requests.contains(where: { $0 == nil }) { return nil }
            return .loanOffer(requests: requests.compactMap { $0 })
        case "transfer-start":
            guard let meta = meta(from: raw) else { return nil }
            return .transferStart(meta: meta)
        case "transfer-chunk":
            guard let loanId = id(raw["loanId"]),
                  let index = count(raw["index"], max: maxLoanTrackBytes / 1024 + 1),
                  let data = text(raw["data"], max: maxFrameBytes), matches(data, base64Pattern)
            else { return nil }
            return .transferChunk(loanId: loanId, index: Int(index), data: data)
        case "transfer-complete":
            guard let loanId = id(raw["loanId"]),
                  let sha256 = text(raw["sha256"], max: 64), matches(sha256, sha256Pattern)
            else { return nil }
            return .transferComplete(loanId: loanId, sha256: sha256)
        case "transfer-abort":
            guard let loanId = id(raw["loanId"]), let reason = text(raw["reason"], max: 200) else { return nil }
            return .transferAbort(loanId: loanId, reason: reason)
        case "error":
            guard let code = text(raw["code"], max: 64), let message = text(raw["message"], max: 300) else { return nil }
            return .error(code: code, message: message)
        case "ping":
            guard let at = count(raw["at"], max: UInt64.max) else { return nil }
            return .ping(at: at)
        case "pong":
            guard let at = count(raw["at"], max: UInt64.max) else { return nil }
            return .pong(at: at)
        default:
            return nil
        }
    }

    // MARK: - Encoding

    public static func encodeFrame(_ frame: [String: Any]) throws -> String {
        var object = frame
        object["v"] = 2
        let data = try JSONSerialization.data(withJSONObject: object, options: [.sortedKeys])
        guard data.count <= maxFrameBytes else { throw WaveSync.SyncError.tooLarge }
        return String(decoding: data, as: UTF8.self)
    }

    /// Frame builders return plain dictionaries so the session can seal them directly.
    public static func libraryIndexFrame(_ entries: [LibraryEntry], complete: Bool) -> [String: Any] {
        ["type": "library-index", "entries": entries.map(entryDictionary), "complete": complete]
    }

    public static func loanOfferFrame(_ requests: [LoanRequest]) -> [String: Any] {
        ["type": "loan-offer", "requests": requests.map(requestDictionary)]
    }

    public static func transferStartFrame(_ meta: TransferMeta) -> [String: Any] {
        var frame: [String: Any] = [
            "type": "transfer-start",
            "loanId": meta.loanId,
            "trackId": meta.trackId,
            "size": Double(meta.size),
            "sha256": meta.sha256,
            "chunkSize": meta.chunkSize,
            "chunkCount": meta.chunkCount,
        ]
        if let mime = meta.mime { frame["mime"] = mime }
        return frame
    }

    public static func transferChunkFrame(loanId: String, index: Int, data: Data) -> [String: Any] {
        ["type": "transfer-chunk", "loanId": loanId, "index": index, "data": data.base64EncodedString()]
    }

    public static func transferCompleteFrame(loanId: String, sha256: String) -> [String: Any] {
        ["type": "transfer-complete", "loanId": loanId, "sha256": sha256]
    }

    public static func transferAbortFrame(loanId: String, reason: String) -> [String: Any] {
        ["type": "transfer-abort", "loanId": loanId, "reason": String(reason.prefix(200))]
    }

    public static func pongFrame(at: UInt64) -> [String: Any] {
        ["type": "pong", "at": Double(at)]
    }

    public static func encodeLibraryIndex(_ entries: [LibraryEntry], complete: Bool) throws -> String {
        try encodeFrame(libraryIndexFrame(entries, complete: complete))
    }

    public static func encodeLoanOffer(_ requests: [LoanRequest]) throws -> String {
        try encodeFrame(loanOfferFrame(requests))
    }

    public static func encodeTransferStart(_ meta: TransferMeta) throws -> String {
        try encodeFrame(transferStartFrame(meta))
    }

    public static func encodeTransferChunk(loanId: String, index: Int, data: Data) throws -> String {
        try encodeFrame(transferChunkFrame(loanId: loanId, index: index, data: data))
    }

    public static func encodeTransferComplete(loanId: String, sha256: String) throws -> String {
        try encodeFrame(transferCompleteFrame(loanId: loanId, sha256: sha256))
    }

    public static func encodeTransferAbort(loanId: String, reason: String) throws -> String {
        try encodeFrame(transferAbortFrame(loanId: loanId, reason: reason))
    }

    /// Split an index into bounded pages. Always at least one page; the last one is `complete`.
    public static func paginateLibraryIndex(_ entries: [LibraryEntry], budgetBytes: Int = maxFrameBytes - 1024) -> [(entries: [LibraryEntry], complete: Bool)] {
        precondition(entries.count <= maxLibraryEntries)
        precondition(budgetBytes >= 1024)
        var pages: [[LibraryEntry]] = []
        var page: [LibraryEntry] = []
        var used = 128
        for entry in entries {
            let size = (try? JSONSerialization.data(withJSONObject: entryDictionary(entry), options: [.sortedKeys]).count) ?? 0
            precondition(size + 1 <= budgetBytes - 128, "A library entry is too large to transfer.")
            if used + size + 1 > budgetBytes && !page.isEmpty {
                pages.append(page)
                page = []
                used = 128
            }
            page.append(entry)
            used += size + 1
        }
        if !page.isEmpty { pages.append(page) }
        if pages.isEmpty { pages.append([]) }
        return pages.enumerated().map { index, items in (items, index == pages.count - 1) }
    }

    // MARK: - Signalling envelope

    /// `wave1.d.` is deflate-compressed (zlib container, matching the web client's
    /// CompressionStream("deflate")), `wave1.p.` is raw.
    public static func encodeSignal(_ json: String) -> String? {
        let bytes = Data(json.utf8)
        guard bytes.count <= 24_000 else { return nil }
        if let compressed = try? (bytes as NSData).compressed(using: .zlib) as Data {
            let code = "wave1.d." + compressed.base64EncodedString().base64URLEncoded()
            if code.count <= 24_000 { return code }
        }
        let plain = "wave1.p." + bytes.base64EncodedString().base64URLEncoded()
        return plain.count <= 24_000 ? plain : nil
    }

    public enum SignalError: Error {
        case tooLarge, invalid, unsupported
    }

    /// Decodes a Wave signal envelope. Mirrors decodePairingSignal.
    public static func decodeSignal(_ code: String) throws -> [String: Any] {
        let value = String(code.filter { !$0.isWhitespace })
        guard value.count <= 24_000 else { throw SignalError.tooLarge }
        guard value.hasPrefix("wave1.") else { throw SignalError.invalid }
        let rest = value.dropFirst(6)
        let parts = rest.components(separatedBy: ".")
        guard parts.count == 2 else { throw SignalError.invalid }
        let kind = parts[0]
        let encoded = parts[1]
        guard !encoded.isEmpty, matches(encoded, "^[A-Za-z0-9_-]+$") else { throw SignalError.invalid }
        guard let bytes = Data(base64URLEncoded: encoded) else { throw SignalError.invalid }
        let payload: Data
        switch kind {
        case "p":
            guard bytes.count <= 24_000 else { throw SignalError.tooLarge }
            payload = bytes
        case "d":
            guard let out = try? (bytes as NSData).decompressed(using: .zlib) as Data, out.count <= 24_000 else {
                throw SignalError.invalid
            }
            payload = out
        default:
            throw SignalError.unsupported
        }
        guard let object = try? JSONSerialization.jsonObject(with: payload) as? [String: Any] else {
            throw SignalError.invalid
        }
        return object
    }

    /// Validates a decoded signal envelope. Returns (mode, sdp).
    public static func readWire(_ object: [String: Any]) throws -> (mode: String, sdp: String) {
        func invalid() -> SignalError { SignalError.invalid }
        guard let mode = object["mode"] as? String, mode == "offer" || mode == "answer" else { throw invalid() }
        guard let description = object["description"] as? [String: Any],
              (description["type"] as? String) == mode,
              let sdp = description["sdp"] as? String
        else { throw invalid() }
        if let candidates = object["candidates"] {
            guard let array = candidates as? [Any], array.count <= 256 else { throw invalid() }
        }
        return (mode, sdp)
    }

    /// Builds the signal envelope both directions share with the web client.
    public static func wire(mode: String, type: String, sdp: String) throws -> String {
        let object: [String: Any] = [
            "description": ["type": type, "sdp": sdp],
            "candidates": [],
            "mode": mode,
        ]
        let data = try JSONSerialization.data(withJSONObject: object, options: [.sortedKeys])
        return String(decoding: data, as: UTF8.self)
    }

    public static func sha256Hex(_ bytes: Data) -> String {
        SHA256.hash(data: bytes).map { String(format: "%02x", $0) }.joined()
    }
}


/// Out-of-order chunk assembler. Chunks land in a temporary file next to the
/// destination (never in memory); duplicates and out-of-range indices are
/// refused; completion is verified by size and SHA-256 before the caller may
/// promote the file into the library.
public final class WaveTransferAssembler {
    public enum AssemblyError: Error, Equatable {
        case outOfRange, duplicate, wrongSize, incomplete, corrupted
    }

    public let meta: WaveSyncProtocol.TransferMeta
    public let tempURL: URL
    private var handle: FileHandle?
    private var received: [Bool]
    public private(set) var receivedChunks = 0

    public var progress: Double {
        meta.chunkCount == 0 ? 1 : Double(receivedChunks) / Double(meta.chunkCount)
    }

    public init(meta: WaveSyncProtocol.TransferMeta, directory: URL) throws {
        guard meta.size <= WaveSyncProtocol.maxLoanTrackBytes else { throw AssemblyError.outOfRange }
        try FileManager.default.createDirectory(at: directory, withIntermediateDirectories: true)
        let url = directory.appendingPathComponent(".wave-receive-\(UUID().uuidString).tmp")
        FileManager.default.createFile(atPath: url.path, contents: nil)
        let handle = try FileHandle(forWritingTo: url)
        try handle.truncate(atOffset: meta.size)
        self.tempURL = url
        self.handle = handle
        self.received = Array(repeating: false, count: meta.chunkCount)
        self.meta = meta
    }

    public func push(index: Int, data: Data) throws {
        guard index >= 0, index < meta.chunkCount else { throw AssemblyError.outOfRange }
        guard !received[index] else { throw AssemblyError.duplicate }
        let offset = UInt64(index) * UInt64(meta.chunkSize)
        let expected = Int(min(UInt64(meta.chunkSize), meta.size - offset))
        guard data.count == expected else { throw AssemblyError.wrongSize }
        guard let handle else { throw AssemblyError.incomplete }
        try handle.seek(toOffset: offset)
        try handle.write(contentsOf: data)
        received[index] = true
        receivedChunks += 1
    }

    /// Verifies size and SHA-256 of the assembled file and hands it to the caller.
    public func finish() throws -> URL {
        guard receivedChunks == meta.chunkCount else { throw AssemblyError.incomplete }
        guard let handle else { throw AssemblyError.incomplete }
        try handle.synchronize()
        try handle.close()
        self.handle = nil
        // Streaming digest of the temp file.
        let read = try FileHandle(forReadingFrom: tempURL)
        var hasher = SHA256()
        while let chunk = try read.read(upToCount: 64 * 1024), !chunk.isEmpty {
            hasher.update(data: chunk)
        }
        try read.close()
        let actual = hasher.finalize().map { String(format: "%02x", $0) }.joined()
        guard WaveSync.constantTimeEqual(actual, meta.sha256) else { throw AssemblyError.corrupted }
        return tempURL
    }

    public func abort() {
        try? handle?.close()
        handle = nil
        try? FileManager.default.removeItem(at: tempURL)
    }
}

private extension String {
    func base64URLEncoded() -> String {
        replacingOccurrences(of: "+", with: "-")
            .replacingOccurrences(of: "/", with: "_")
            .replacingOccurrences(of: "=", with: "")
    }
}
