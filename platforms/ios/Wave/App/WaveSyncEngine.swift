import CryptoKit
import Foundation
import SwiftUI
import WaveCore

/// Environment WaveState hands to the link controller: reads and writes the library.
struct WaveLinkEnvironment {
    var deviceName: String
    var musicDirectory: URL
    var library: () -> [Song]
    var fileURL: (Song) -> URL
    /// tempURL, sha256, title, artist, album, ext
    var importReceived: (URL, String, String?, String?, String?, String) -> Song?
    var didImport: (Song) -> Void
}

enum WaveLinkPhase: String {
    case idle, hosting, joining, confirming, connecting, paired, failed
}

struct WaveLinkUI {
    var phase: WaveLinkPhase = .idle
    var role: String?
    var linkCode = ""
    var shortCode = ""
    var replyCode = ""
    var waitingRelay = false
    var sas: String?
    var sasKnown = false
    var peerName: String?
    var peerPlatform: String?
    var remoteTracks: [WaveSyncProtocol.LibraryEntry] = []
    var remoteComplete = false
    var selected: Set<String> = []
    var receiving: String?
    var receivingPosition = "0 of 0"
    var serving = 0
    var error: String?
    var remembered: [WaveRememberedDevice] = []
}

/// The optional rendezvous service from docs/PAIRING.md: a six-digit locator
/// for the WebRTC offer and answer. It is not authentication; the SAS
/// comparison is. Rooms expire after two minutes. Fails closed and fast.
final class WaveRelayClient {
    struct Room { let code: String; let host: String }
    struct Joined { let offer: String; let guest: String }
    struct TurnGrant { let urls: [String]; let username: String; let credential: String; let ttl: Int }

    /// Ephemeral TURN credentials minted by the relay (coturn REST scheme).
    /// Nil when the deployment has no relay configured or the grant is
    /// malformed; callers fall back to STUN-only.
    func turnGrant() async -> TurnGrant? {
        guard let url = URL(string: "\(base)/turn") else { return nil }
        var request = URLRequest(url: url)
        request.httpMethod = "POST"
        request.setValue("application/json", forHTTPHeaderField: "content-type")
        request.httpBody = try? JSONSerialization.data(withJSONObject: [String: String]())
        request.timeoutInterval = 4
        do {
            let (data, response) = try await session.data(for: request)
            guard data.count <= 24_000,
                  let http = response as? HTTPURLResponse, (200...299).contains(http.statusCode),
                  let object = try JSONSerialization.jsonObject(with: data) as? [String: Any],
                  object["configured"] as? Bool == true,
                  let urls = object["urls"] as? [String], !urls.isEmpty, urls.count <= 8,
                  let username = object["username"] as? String, username.range(of: "^\\d{1,12}:wave$", options: .regularExpression) != nil,
                  let credential = object["credential"] as? String, !credential.isEmpty, credential.count <= 128,
                  let ttl = object["ttl"] as? Int, ttl >= 60, ttl <= 86400 else { return nil }
            let urlRegex = try! NSRegularExpression(pattern: "^turns?:[a-z0-9][a-z0-9.-]{0,252}[a-z0-9](:([0-9]{1,5}))?(\\?transport=(udp|tcp))?$", options: [])
            for candidate in urls {
                let range = NSRange(candidate.startIndex..., in: candidate)
                guard let match = urlRegex.firstMatch(in: candidate, options: [], range: range) else { return nil }
                if match.range(at: 2).location != NSNotFound {
                    let portText = (candidate as NSString).substring(with: match.range(at: 2))
                    guard let port = Int(portText), (1...65535).contains(port) else { return nil }
                }
            }
            return TurnGrant(urls: urls, username: username, credential: credential, ttl: ttl)
        } catch {
            return nil
        }
    }

    private let base = "https://wave.jaime-gaming.com/api/pair"
    private let session: URLSession

    init() {
        let configuration = URLSessionConfiguration.ephemeral
        configuration.timeoutIntervalForRequest = 5
        configuration.timeoutIntervalForResource = 5
        session = URLSession(configuration: configuration)
    }

    private func post(_ action: String, _ body: [String: String]) async throws -> [String: Any] {
        var request = URLRequest(url: URL(string: "\(base)/\(action)")!)
        request.httpMethod = "POST"
        request.setValue("application/json", forHTTPHeaderField: "content-type")
        request.httpBody = try JSONSerialization.data(withJSONObject: body)
        let (data, response) = try await session.data(for: request)
        // The relay only ever answers with a tiny JSON document; refuse
        // anything larger rather than process an unbounded body.
        guard data.count <= 24_000,
              let http = response as? HTTPURLResponse, (200...299).contains(http.statusCode),
              let object = try? JSONSerialization.jsonObject(with: data) as? [String: Any] else {
            throw NSError(domain: "wave-relay", code: 1, userInfo: [NSLocalizedDescriptionKey: "That code is no longer available. Ask for a new one."])
        }
        return object
    }

    func createRoom(offer: String) async throws -> Room {
        let result = try await post("create", ["offer": offer])
        guard let code = result["code"] as? String, code.range(of: "^\\d{6}$", options: .regularExpression) != nil,
              let host = result["host"] as? String, host.range(of: "^[0-9a-f]{48}$", options: .regularExpression) != nil else {
            throw NSError(domain: "wave-relay", code: 2)
        }
        return Room(code: code, host: host)
    }

    func joinRoom(code: String) async throws -> Joined {
        let result = try await post("join", ["code": code])
        guard let offer = result["offer"] as? String,
              offer.range(of: "^wave1\\.[dp]\\.[A-Za-z0-9_-]{1,24000}$", options: .regularExpression) != nil,
              let guest = result["guest"] as? String, guest.range(of: "^[0-9a-f]{48}$", options: .regularExpression) != nil else {
            throw NSError(domain: "wave-relay", code: 3)
        }
        return Joined(offer: offer, guest: guest)
    }

    func answerRoom(code: String, guest: String, answer: String) async throws {
        _ = try await post("answer", ["code": code, "guest": guest, "answer": answer])
    }

    /// nil while nobody has joined yet.
    func pollRoom(code: String, host: String) async throws -> String? {
        let result = try await post("poll", ["code": code, "host": host])
        if (result["waiting"] as? Bool) == true { return nil }
        guard let answer = result["answer"] as? String,
              answer.range(of: "^wave1\\.[dp]\\.[A-Za-z0-9_-]{1,24000}$", options: .regularExpression) != nil else {
            throw NSError(domain: "wave-relay", code: 4)
        }
        return answer
    }

    func cancelRoom(code: String, host: String) async {
        _ = try? await post("cancel", ["code": code, "host": host])
    }
}

/// Orchestrates v2 pairing and on-request transfers with a Wave peer. Mirrors
/// src/sync/link.ts: both sides exchange a paginated library index, transfers
/// only happen for explicitly requested tracks, chunks stream from disk, and a
/// received file is stored only after its size and SHA-256 verify.
@MainActor
final class WaveLinkController: ObservableObject {
    @Published private(set) var ui = WaveLinkUI()

    private let environment: WaveLinkEnvironment
    private let identityStore = WaveSyncIdentityStore()
    private let remembered = WaveRememberedDevices()
    private let relay = WaveRelayClient()

    private var transport: WaveSyncTransport?
    private var session: WavePairingSession?
    private var relayPoll: Task<Void, Never>?
    private var tickTask: Task<Void, Never>?
    private var roomCode: String?
    private var roomHost: String?

    private var pendingIndex: [WaveSyncProtocol.LibraryEntry] = []
    private var requested: [String: WaveSyncProtocol.LoanRequest] = [:]
    private var assemblers: [String: WaveTransferAssembler] = [:]
    private var serving: Set<String> = []

    init(environment: WaveLinkEnvironment) {
        self.environment = environment
        ui.remembered = remembered.all()
    }

    func forget(deviceId: String) {
        remembered.remove(deviceId: deviceId)
        ui.remembered = remembered.all()
    }

    func backToIdle() {
        teardown()
    }

    func unlink() {
        teardown()
    }

    func dismissError() {
        ui.error = nil
    }

    func select(trackId: String) {
        guard trackId.count <= 72 else { return }
        if ui.selected.contains(trackId) {
            ui.selected.remove(trackId)
        } else {
            ui.selected.insert(trackId)
        }
    }

    func requestSelected() {
        guard let session, session.state == .paired else { return }
        let entries = ui.remoteTracks.filter { ui.selected.contains($0.trackId) }
        guard !entries.isEmpty else { return }
        ui.selected = []
        let deviceId = identityStore.identity().deviceId
        var requests: [WaveSyncProtocol.LoanRequest] = entries.map { entry in
            WaveSyncProtocol.LoanRequest(
                loanId: UUID().uuidString,
                trackId: entry.trackId,
                deviceId: deviceId,
                size: entry.size,
                title: entry.title,
                artist: entry.artist
            )
        }
        for request in requests { requested[request.loanId] = request }
        while !requests.isEmpty {
            let batch = Array(requests.prefix(40))
            requests = Array(requests.dropFirst(40))
            try? session.sendFrame(WaveSyncProtocol.loanOfferFrame(batch))
        }
    }

    func confirmPair() {
        session?.confirm()
    }

    func declinePair() {
        session?.reject()
        teardown()
    }

    func startHost() {
        guard ui.phase == .idle || ui.phase == .failed else { return }
        launchPairing(polite: false) { [weak self] transport in
            guard let self else { return }
            let code = try await transport.localCode()
            self.ui.linkCode = code
            self.ui.waitingRelay = true
            self.ui.role = "host"
            do {
                let room = try await self.relay.createRoom(offer: code)
                self.roomCode = room.code
                self.roomHost = room.host
                self.ui.shortCode = room.code
                self.ui.waitingRelay = false
                self.startRelayPoll(transport: transport, room: room)
            } catch {
                self.ui.waitingRelay = false // Manual fallback: the long code is shown instead.
            }
        }
    }

    func startGuest(code: String) {
        guard ui.phase == .idle || ui.phase == .failed else { return }
        let trimmed = code.trimmingCharacters(in: .whitespacesAndNewlines)
        let short = readConnectionCode(trimmed)
        if let short {
            launchPairing(polite: true) { [weak self] transport in
                guard let self else { return }
                self.ui.role = "guest"
                self.ui.waitingRelay = true
                do {
                    let joined = try await self.relay.joinRoom(code: short)
                    guard let reply = try await transport.acceptCode(joined.offer) else { return }
                    try await self.relay.answerRoom(code: short, guest: joined.guest, answer: reply)
                    self.ui.waitingRelay = false
                    self.ui.phase = .connecting
                } catch {
                    self.fail(message: "That code is no longer available. Ask for a new one.")
                }
            }
        } else {
            guard trimmed.hasPrefix("wave1.") else {
                ui.error = "That does not look like a Wave code."
                return
            }
            launchPairing(polite: true) { [weak self] transport in
                guard let self else { return }
                self.ui.role = "guest"
                self.ui.waitingRelay = true
                do {
                    let reply = try await transport.acceptCode(trimmed)
                    self.ui.replyCode = reply ?? ""
                    self.ui.waitingRelay = false
                    self.ui.phase = .hosting
                } catch {
                    self.fail(message: "That code could not be read.")
                }
            }
        }
    }

    func acceptHostReply(_ reply: String) {
        guard let transport, !ui.linkCode.isEmpty, ui.phase == .hosting || ui.phase == .connecting else { return }
        let trimmed = reply.trimmingCharacters(in: .whitespacesAndNewlines)
        Task {
            do {
                _ = try await transport.acceptCode(trimmed)
                guard self.transport === transport else { return }
                self.ui.phase = .connecting
                self.ui.linkCode = ""
                self.ui.shortCode = ""
            } catch {
                if self.transport === transport {
                    self.fail(message: "The devices could not use this link. Start again on both devices.")
                }
            }
        }
    }

    // MARK: - Internals

    private func readConnectionCode(_ value: String) -> String? {
        if value.range(of: "^\\d{6}$", options: .regularExpression) != nil { return value }
        if value.range(of: "^\\d{3}[ -]\\d{3}$", options: .regularExpression) != nil {
            return String(value.filter { $0.isNumber })
        }
        return nil
    }

    private func startRelayPoll(transport: WaveSyncTransport, room: WaveRelayClient.Room) {
        relayPoll?.cancel()
        relayPoll = Task { [weak self, weak transport] in
            guard let self else { return }
            let deadline = Date().addingTimeInterval(110)
            while !Task.isCancelled, ui.phase == .hosting || ui.phase == .connecting {
                if Date() >= deadline {
                    self.fail(message: "The code expired. Start again to get a new one.")
                    return
                }
                try? await Task.sleep(nanoseconds: 1_500_000_000)
                guard let transport else { break }
                let answer = try? await self.relay.pollRoom(code: room.code, host: room.host)
                if let answer {
                    do {
                        _ = try await transport.acceptCode(answer)
                        if self.transport === transport { self.ui.phase = .connecting }
                    } catch {
                        if self.transport === transport {
                            self.fail(message: "The devices could not use this link. Start again on both devices.")
                        }
                    }
                    break
                }
            }
        }
    }

    private func launchPairing(polite: Bool, work: @escaping (WaveSyncTransport) async throws -> Void) {
        teardown()
        ui = WaveLinkUI(remembered: remembered.all())
        ui.phase = .connecting
        ui.role = polite ? "guest" : "host"
        // Ask the relay for ephemeral TURN credentials before opening the peer.
        // Fails to nil on any problem; STUN-only linking still works.
        Task { [weak self] in
            guard let self else { return }
            let grant = await self.relay.turnGrant()
            await MainActor.run { self.beginPairing(polite: polite, turn: grant, work: work) }
        }
    }

    @MainActor
    private func beginPairing(polite: Bool, turn: WaveRelayClient.TurnGrant?, work: @escaping (WaveSyncTransport) async throws -> Void) {
        // The user may have cancelled while the grant was being fetched.
        guard ui.phase == .connecting else { return }
        let transport = WaveSyncTransport(polite: polite, turn: turn)
        self.transport = transport
        transport.onMessage = { [weak self] payload in
            DispatchQueue.main.async { self?.session?.receive(payload) }
        }
        let identity = identityStore.identity()
        let name = environment.deviceName
        let session = WavePairingSession(
            role: polite ? "guest" : "host",
            identity: identity,
            deviceName: name,
            platform: "ios",
            send: { [weak self] payload in self?.transport?.send(payload) },
            onState: { [weak self] state, failure in self?.onSessionState(state, failure) },
            onSas: { [weak self] code in self?.onSas(code) }
        )
        session.onFrame = { [weak self] frame in DispatchQueue.main.async { self?.onApplicationFrame(frame) } }
        self.session = session
        session.start()
        tickTask = Task { [weak self] in
            while let self, let current = self.session,
                  current.state == .inviting || current.state == .awaitingConfirmation {
                try? await Task.sleep(nanoseconds: 1_000_000_000)
                current.tick()
            }
        }
        Task {
            do {
                try await work(transport)
            } catch {
                if self.transport === transport {
                    self.fail(message: error.localizedDescription)
                }
            }
        }
    }

    private func onSessionState(_ state: WavePairingState, _ failure: WavePairingFailure?) {
        switch state {
        case .paired:
            let peer = session?.peer
            let fingerprint = session?.peerPublicKey.map(waveSyncFingerprint)
            if let peer {
                remembered.save(device: WaveRememberedDevice(
                    deviceId: peer.deviceId,
                    name: peer.name,
                    platform: peer.platform,
                    fingerprint: fingerprint ?? "",
                    pairedAt: remembered.all().first { $0.deviceId == peer.deviceId }?.pairedAt ?? Date(),
                    lastSeenAt: Date()
                ))
            }
            ui.remembered = remembered.all()
            relayPoll?.cancel()
            relayPoll = nil
            ui.phase = .paired
            ui.sas = nil
            ui.sasKnown = false
            ui.shortCode = ""
            ui.linkCode = ""
            ui.replyCode = ""
            ui.waitingRelay = false
            ui.peerName = peer?.name
            ui.peerPlatform = peer?.platform
            sendLibraryIndex()
        case .failed:
            tickTask?.cancel()
            tickTask = nil
            relayPoll?.cancel()
            relayPoll = nil
            transport?.close()
            ui.phase = .failed
            ui.waitingRelay = false
            ui.error = failureMessage(failure)
        case .closed:
            tickTask?.cancel()
            tickTask = nil
        default:
            break
        }
    }

    private func onSas(_ code: String) {
        let peer = session?.peer
        let fingerprint = session?.peerPublicKey.map(waveSyncFingerprint)
        if let peer, let fingerprint, remembered.matches(deviceId: peer.deviceId, fingerprint: fingerprint) {
            session?.confirm()
            ui.sasKnown = true
            ui.peerName = peer.name
            ui.peerPlatform = peer.platform
            return
        }
        ui.phase = .confirming
        ui.sas = code
        ui.sasKnown = false
        ui.peerName = peer?.name
        ui.peerPlatform = peer?.platform
    }

    private func failureMessage(_ failure: WavePairingFailure?) -> String {
        switch failure {
        case .timeout: return "Pairing timed out. Try again."
        case .rejected: return "The other device declined."
        case .unsupportedVersion: return "Update Wave on both devices."
        case .selfPeer: return "That is this device."
        case .authentication: return "The safety code did not match. Nothing was connected."
        case .replay, .protocolError: return "The other device sent an invalid message."
        default: return "The connection failed."
        }
    }

    private func fail(message: String) {
        ui.phase = .failed
        ui.error = message
        ui.waitingRelay = false
        tickTask?.cancel()
        tickTask = nil
        relayPoll?.cancel()
        relayPoll = nil
        transport?.close()
    }

    private func teardown() {
        tickTask?.cancel()
        tickTask = nil
        relayPoll?.cancel()
        relayPoll = nil
        if let code = roomCode, let host = roomHost {
            Task { await relay.cancelRoom(code: code, host: host) }
        }
        roomCode = nil
        roomHost = nil
        session?.close()
        session = nil
        transport?.close()
        transport = nil
        pendingIndex.removeAll()
        requested.removeAll()
        for assembler in assemblers.values { assembler.abort() }
        assemblers.removeAll()
        serving.removeAll()
        ui = WaveLinkUI(remembered: remembered.all())
    }

    private func sendLibraryIndex() {
        struct SongSnapshot {
            let trackId: String
            let title: String
            let artist: String
            let album: String
            let duration: Double
            let url: URL
        }
        let songs = environment.library().map { song in
            SongSnapshot(
                trackId: song.id,
                title: String(song.title.prefix(200)),
                artist: String(song.artist.prefix(200)),
                album: String(song.album.prefix(200)),
                duration: song.duration.isFinite && song.duration >= 0 ? min(song.duration, WaveSyncProtocol.maxDurationSeconds) : 0,
                url: environment.fileURL(song)
            )
        }
        Task.detached(priority: .userInitiated) { [weak self] in
            let entries = songs.compactMap { song -> WaveSyncProtocol.LibraryEntry? in
                let url = song.url
                guard let values = try? url.resourceValues(forKeys: [.fileSizeKey, .isRegularFileKey]),
                      values.isRegularFile == true, let size = values.fileSize, size > 0,
                      UInt64(size) <= WaveSyncProtocol.maxLoanTrackBytes else { return nil }
                return WaveSyncProtocol.LibraryEntry(
                    trackId: song.trackId,
                    title: song.title,
                    artist: song.artist,
                    album: song.album,
                    duration: song.duration,
                    size: UInt64(size)
                )
            }
            let capped = Array(entries.prefix(WaveSyncProtocol.maxLibraryEntries))
            let pages = WaveSyncProtocol.paginateLibraryIndex(capped)
            await MainActor.run {
                guard let self, let session = self.session, session.state == .paired else { return }
                for (page, complete) in pages {
                    try? session.sendFrame(WaveSyncProtocol.libraryIndexFrame(page, complete: complete))
                }
            }
        }
    }

    private func onApplicationFrame(_ frame: [String: Any]) {
        guard let parsed = WaveSyncProtocol.parseApplicationFrame(frame) else { return }
        switch parsed {
        case let .libraryIndex(entries, complete):
            if pendingIndex.count + entries.count > WaveSyncProtocol.maxLibraryEntries { return }
            pendingIndex.append(contentsOf: entries)
            if complete {
                let all = pendingIndex
                pendingIndex.removeAll()
                if all.count <= WaveSyncProtocol.maxLibraryEntries {
                    ui.remoteTracks = all
                    ui.remoteComplete = true
                }
            }
        case let .loanOffer(requests):
            Task { await serve(requests: requests) }
        case let .transferStart(meta):
            guard let request = requested[meta.loanId], request.trackId == meta.trackId, request.size == meta.size else {
                try? session?.sendFrame(WaveSyncProtocol.transferAbortFrame(loanId: meta.loanId, reason: "Unrequested transfer."))
                return
            }
            do {
                let staging = FileManager.default.temporaryDirectory.appendingPathComponent("wave-receive", isDirectory: true)
                assemblers[meta.loanId] = try WaveTransferAssembler(meta: meta, directory: staging)
                ui.receiving = request.title ?? meta.trackId
                ui.receivingPosition = "0 of \(meta.chunkCount)"
            } catch {
                requested.removeValue(forKey: meta.loanId)
                try? session?.sendFrame(WaveSyncProtocol.transferAbortFrame(loanId: meta.loanId, reason: "Not enough storage."))
            }
        case let .transferChunk(loanId, index, data):
            guard let assembler = assemblers[loanId] else { return }
            guard let bytes = Data(base64Encoded: data) else { return }
            do {
                try assembler.push(index: index, data: bytes)
                ui.receivingPosition = "\(assembler.receivedChunks) of \(assembler.meta.chunkCount)"
            } catch {
                assemblers.removeValue(forKey: loanId)?.abort()
                requested.removeValue(forKey: loanId)
                try? session?.sendFrame(WaveSyncProtocol.transferAbortFrame(loanId: loanId, reason: "Chunk rejected."))
                ui.receiving = nil
                ui.error = "A song could not be received."
            }
        case let .transferComplete(loanId, _):
            guard let assembler = assemblers.removeValue(forKey: loanId) else { return }
            let request = requested.removeValue(forKey: loanId)
            // Detached closures do not inherit the actor context; capture self explicitly.
            Task.detached(priority: .userInitiated) { [self] in
                let result = Result { try assembler.finish() }
                switch result {
                case let .success(file):
                    let meta = assembler.meta
                    let imported = await MainActor.run {
                        environment.importReceived(file, meta.sha256, request?.title, request?.artist, nil, Self.extensionForMime(meta.mime))
                    }
                    if let song = imported {
                        await MainActor.run { environment.didImport(song) }
                    }
                case .failure:
                    assembler.abort()
                    await MainActor.run { ui.error = "A song could not be received." }
                }
                await MainActor.run {
                    ui.receiving = nil
                    ui.receivingPosition = "0 of 0"
                }
            }
        case let .transferAbort(loanId, _):
            assemblers.removeValue(forKey: loanId)?.abort()
            requested.removeValue(forKey: loanId)
            ui.receiving = nil
            ui.receivingPosition = "0 of 0"
        case let .error(_, message):
            ui.error = "The other device reported: \(String(message.prefix(120)))"
        case let .ping(at):
            try? session?.sendFrame(WaveSyncProtocol.pongFrame(at: at))
        case .pong:
            break
        }
    }

    private func serve(requests: [WaveSyncProtocol.LoanRequest]) async {
        for request in requests {
            await serve(request: request)
        }
    }

    private func serve(request: WaveSyncProtocol.LoanRequest) async {
        guard let session, session.state == .paired else { return }
        guard !serving.contains(request.loanId) else { return }
        serving.insert(request.loanId)
        ui.serving = serving.count
        defer {
            serving.remove(request.loanId)
            ui.serving = serving.count
        }
        let transport = self.transport
        guard let song = environment.library().first(where: { $0.id == request.trackId }) else {
            try? session.sendFrame(WaveSyncProtocol.transferAbortFrame(loanId: request.loanId, reason: "Track unavailable."))
            return
        }
        let url = environment.fileURL(song)
        guard let values = try? url.resourceValues(forKeys: [.fileSizeKey, .isRegularFileKey]),
              values.isRegularFile == true, let size = values.fileSize, UInt64(size) == request.size else {
            try? session.sendFrame(WaveSyncProtocol.transferAbortFrame(loanId: request.loanId, reason: "File changed size."))
            return
        }
        let sha256 = await Task.detached(priority: .userInitiated) { () -> String in
            Self.sha256File(url)
        }.value
        guard sha256 != String(repeating: "0", count: 64) else {
            try? session.sendFrame(WaveSyncProtocol.transferAbortFrame(loanId: request.loanId, reason: "The song could not be sent."))
            return
        }
        let chunkCount = (request.size + UInt64(WaveSyncProtocol.defaultChunkBytes) - 1) / UInt64(WaveSyncProtocol.defaultChunkBytes)
        let meta = WaveSyncProtocol.TransferMeta(
            loanId: request.loanId,
            trackId: request.trackId,
            size: request.size,
            sha256: sha256,
            chunkSize: WaveSyncProtocol.defaultChunkBytes,
            chunkCount: Int(chunkCount),
            mime: Self.mimeForExtension(url.pathExtension)
        )
        try? session.sendFrame(WaveSyncProtocol.transferStartFrame(meta))
        guard let input = try? FileHandle(forReadingFrom: url) else {
            try? session.sendFrame(WaveSyncProtocol.transferAbortFrame(loanId: request.loanId, reason: "The song could not be sent."))
            return
        }
        defer { try? input.close() }
        var index = 0
        var sent: UInt64 = 0
        while sent < request.size {
            guard session.state == .paired, transport?.isOpen == true else { return }
            let remaining = request.size - sent
            let next = min(UInt64(WaveSyncProtocol.defaultChunkBytes), remaining)
            do {
                try input.seek(toOffset: sent)
                guard let data = try input.read(upToCount: Int(next)) else { break }
                if data.count == 0 { break }
                while (transport?.bufferedAmount ?? 0) > 512 * 1024 {
                    if session.state != .paired { return }
                    try? await Task.sleep(nanoseconds: 25_000_000)
                }
                try? session.sendFrame(WaveSyncProtocol.transferChunkFrame(loanId: request.loanId, index: index, data: data))
                sent += UInt64(data.count)
                index += 1
            } catch {
                try? session.sendFrame(WaveSyncProtocol.transferAbortFrame(loanId: request.loanId, reason: "The song could not be sent."))
                return
            }
        }
        try? session.sendFrame(WaveSyncProtocol.transferCompleteFrame(loanId: request.loanId, sha256: sha256))
    }

    nonisolated static func sha256File(_ url: URL) -> String {
        guard let input = try? FileHandle(forReadingFrom: url) else { return String(repeating: "0", count: 64) }
        var hasher = SHA256()
        while let chunk = try? input.read(upToCount: 64 * 1024), !chunk.isEmpty {
            hasher.update(data: chunk)
        }
        try? input.close()
        return hasher.finalize().map { String(format: "%02x", $0) }.joined()
    }

    static func extensionForMime(_ mime: String?) -> String {
        switch mime?.lowercased() {
        case "audio/mpeg": return "mp3"
        case "audio/wav", "audio/x-wav": return "wav"
        case "audio/mp4", "audio/x-m4a", "audio/m4a": return "m4a"
        case "audio/ogg": return "ogg"
        case "audio/flac": return "flac"
        case "audio/opus": return "opus"
        case "audio/aac": return "aac"
        case "audio/webm": return "webm"
        default: return "audio"
        }
    }

    static func mimeForExtension(_ extensionName: String) -> String {
        switch extensionName.lowercased() {
        case "mp3": return "audio/mpeg"
        case "wav": return "audio/wav"
        case "m4a": return "audio/mp4"
        case "ogg": return "audio/ogg"
        case "flac": return "audio/flac"
        case "opus": return "audio/opus"
        case "aac": return "audio/aac"
        case "webm": return "audio/webm"
        default: return "application/octet-stream"
        }
    }
}
