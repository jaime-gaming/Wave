import Foundation
import WebRTC
import WaveCore

/// WebRTC data-channel transport for v2 pairing, mirroring src/sync/transport.ts:
/// non-trickle gathering (candidates land inside the SDP), STUN plus the relay's
/// ephemeral TURN grant when one is available, one ordered
/// channel called `wave-sync`. Sends are serialized through a task chain and the
/// channel honours the 256 KiB low-water mark before more bytes are queued.
final class WaveSyncTransport: NSObject {
    enum State: String {
        case idle, gathering, waiting, connecting, open, closed
    }

    private let polite: Bool
    private let turn: WaveRelayClient.TurnGrant?
    private var factory: RTCPeerConnectionFactory?
    private var peer: RTCPeerConnection?
    private var channel: RTCDataChannel?
    private var phase = "new"
    private var acceptedAnswer: String?
    private var openContinuation: CheckedContinuation<Void, Error>?
    private var gatheringContinuation: CheckedContinuation<Void, Never>?
    private var sendChain: Task<Void, Never>?

    var onMessage: ((String) -> Void)?
    var onState: ((State) -> Void)?
    private(set) var state: State = .idle {
        didSet { onState?(state) }
    }

    init(polite: Bool, turn: WaveRelayClient.TurnGrant? = nil) {
        self.polite = polite
        self.turn = turn
        super.init()
    }

    var bufferedAmount: UInt64 {
        channel?.bufferedAmount ?? 0
    }

    var isOpen: Bool {
        channel?.readyState == .open
    }

    private func setState(_ next: State) {
        guard state != .closed, state != next else { return }
        state = next
        if next == .closed {
            if let continuation = openContinuation {
                openContinuation = nil
                continuation.resume(throwing: WaveSync.SyncError.notPaired)
            }
        }
    }

    private func ensureFactory() -> RTCPeerConnectionFactory {
        if let factory { return factory }
        let created = RTCPeerConnectionFactory()
        factory = created
        return created
    }

    private func createPeer() throws -> RTCPeerConnection {
        let configuration = RTCConfiguration()
        var iceServers = [RTCIceServer(urlStrings: ["stun:stun.l.google.com:19302", "stun:stun.cloudflare.com:3478"])]
        // Ephemeral coturn credentials from the relay; lets the link survive
        // symmetric NATs and two different networks. STUN-only otherwise.
        if let turn {
            iceServers.append(RTCIceServer(urlStrings: turn.urls, username: turn.username, credential: turn.credential))
        }
        configuration.iceServers = iceServers
        let constraints = RTCMediaConstraints(mandatoryConstraints: nil, optionalConstraints: nil)
        guard let created = ensureFactory().peerConnection(with: configuration, constraints: constraints, delegate: self) else {
            throw WaveSync.SyncError.notPaired
        }
        peer = created
        return created
    }

    private func attach(_ next: RTCDataChannel) {
        if let existing = channel, state == .closed || existing !== next {
            next.close()
            return
        }
        channel = next
        next.delegate = self
        if next.readyState == .open {
            setState(.open)
            openContinuation?.resume()
            openContinuation = nil
        }
    }

    private func waitForGathering() async {
        await withCheckedContinuation { (continuation: CheckedContinuation<Void, Never>) in
            gatheringContinuation = continuation
            Task {
                try? await Task.sleep(nanoseconds: 8_000_000_000)
                finishGathering()
            }
        }
    }

    private func finishGathering() {
        guard let continuation = gatheringContinuation else { return }
        gatheringContinuation = nil
        continuation.resume()
    }

    private func wire(mode: String) throws -> String {
        guard let description = peer?.localDescription else {
            throw WaveSync.SyncError.notPaired
        }
        return try WaveSyncProtocol.wire(mode: mode, type: description.type == .answer ? "answer" : "offer", sdp: description.sdp)
    }

    // MARK: - Commands

    /// Non-trickle: creates the data channel and offer, waits for gathering, returns the encoded code.
    func localCode() async throws -> String {
        if state == .closed { throw WaveSync.SyncError.notPaired }
        guard !polite else { throw WaveSync.SyncError.notPaired }
        guard phase == "new" else { throw WaveSync.SyncError.notPaired }
        phase = "preparing"
        do {
            let created = try createPeer()
            let mediaConstraints = RTCMediaConstraints(mandatoryConstraints: nil, optionalConstraints: nil)
            let initConfig = RTCDataChannelConfiguration()
            initConfig.isOrdered = true
            guard let createdChannel = created.dataChannel(forLabel: "wave-sync", configuration: initConfig) else {
                throw WaveSync.SyncError.notPaired
            }
            attach(createdChannel)
            setState(.gathering)
            let offer = try await created.offer(for: mediaConstraints)
            try await created.setLocalDescription(offer)
            await waitForGathering()
            let code = try WaveSyncProtocol.encodeSignal(wire(mode: "offer")) ?? { throw WaveSync.SyncError.tooLarge }()
            phase = "waiting-answer"
            setState(.waiting)
            return code
        } catch {
            close()
            throw error
        }
    }

    /// Guest: apply a host code and return the reply to carry back. Host: accept the guest's reply (returns nil).
    func acceptCode(_ code: String) async throws -> String? {
        if state == .closed { throw WaveSync.SyncError.notPaired }
        let decoded = try WaveSyncProtocol.decodeSignal(code)
        let (mode, sdp) = try WaveSyncProtocol.readWire(decoded)
        let remote = RTCSessionDescription(type: mode == "offer" ? .offer : .answer, sdp: sdp)
        switch mode {
        case "offer":
            guard polite, phase == "new" else { throw WaveSync.SyncError.notPaired }
            phase = "answering"
            setState(.connecting)
            do {
                let created = try createPeer()
                let mediaConstraints = RTCMediaConstraints(mandatoryConstraints: nil, optionalConstraints: nil)
                try await created.setRemoteDescription(remote)
                let answer = try await created.answer(for: mediaConstraints)
                try await created.setLocalDescription(answer)
                await waitForGathering()
                guard let reply = try WaveSyncProtocol.encodeSignal(wire(mode: "answer")) else {
                    throw WaveSync.SyncError.tooLarge
                }
                phase = "answered"
                setState(.waiting)
                return reply
            } catch {
                close()
                throw error
            }
        default:
            if !polite, phase == "complete", acceptedAnswer == code { return nil }
            guard !polite, phase == "waiting-answer" else { throw WaveSync.SyncError.notPaired }
            setState(.connecting)
            do {
                try await peer?.setRemoteDescription(remote)
                acceptedAnswer = code
                phase = "complete"
                return nil
            } catch {
                close()
                throw error
            }
        }
    }

    /// Queues a payload; ordering is preserved by the chain. Throws when the channel closed before this payload sent.
    func send(_ payload: String) {
        let previous = sendChain
        sendChain = Task { [weak self] in
            await previous?.value
            await self?.sendNow(payload)
        }
    }

    private func sendNow(_ payload: String) async {
        // The channel is created asynchronously (host: inside localCode;
        // guest: when the host's channel arrives). Hello may be queued first; wait briefly.
        var waited: UInt64 = 0
        while channel == nil && state != .closed && waited < 10_000_000_000 {
            try? await Task.sleep(nanoseconds: 50_000_000)
            waited += 50_000_000
        }
        guard let channel else { return }
        if channel.readyState != .open {
            do {
                try await waitForOpen()
            } catch {
                return
            }
        }
        // One extra poll keeps the chain honest under load.
        while channel.bufferedAmount > 512 * 1024 {
            guard state != .closed else { return }
            try? await Task.sleep(nanoseconds: 25_000_000)
        }
        guard state != .closed else { return }
        channel.sendData(RTCDataBuffer(data: Data(payload.utf8), isBinary: false))
    }

    private func waitForOpen() async throws {
        if channel?.readyState == .open { return }
        if state == .closed { throw WaveSync.SyncError.notPaired }
        try await withCheckedThrowingContinuation { (continuation: CheckedContinuation<Void, Error>) in
            if let existing = openContinuation {
                // Only one waiter; fail the new one instead of replacing.
                continuation.resume(throwing: WaveSync.SyncError.notPaired)
                _ = existing
                return
            }
            openContinuation = continuation
            Task { [weak self] in
                try? await Task.sleep(nanoseconds: 10_000_000_000)
                guard let self else { return }
                if let pending = self.openContinuation {
                    self.openContinuation = nil
                    pending.resume(throwing: WaveSync.SyncError.notPaired)
                }
            }
        }
    }

    func close() {
        guard state != .closed else { return }
        setState(.closed)
        channel?.close()
        channel = nil
        peer?.close()
        peer = nil
        sendChain?.cancel()
        sendChain = nil
        finishGathering()
    }
}

extension WaveSyncTransport: RTCPeerConnectionDelegate {
    func peerConnectionShouldNegotiate(_ peerConnection: RTCPeerConnection) {}
    func peerConnection(_ peerConnection: RTCPeerConnection, didChange state: RTCSignalingState) {}
    func peerConnection(_ peerConnection: RTCPeerConnection, didAdd stream: RTCMediaStream) {}
    func peerConnection(_ peerConnection: RTCPeerConnection, didRemove stream: RTCMediaStream) {}

    func peerConnection(_ peerConnection: RTCPeerConnection, didChange state: RTCIceConnectionState) {
        switch state {
        // No renegotiation path exists after pairing, so ICE cannot restart;
        // a permanent failure closes the session and the devices pair again.
        case .failed, .closed:
            close()
        case .checking:
            setState(.connecting)
        default:
            break
        }
    }

    func peerConnection(_ peerConnection: RTCPeerConnection, didChange state: RTCIceGatheringState) {
        if state == .complete {
            finishGathering()
        }
    }

    func peerConnection(_ peerConnection: RTCPeerConnection, didGenerate candidate: RTCIceCandidate) {}
    func peerConnection(_ peerConnection: RTCPeerConnection, didRemove candidates: [RTCIceCandidate]) {}
    func peerConnection(_ peerConnection: RTCPeerConnection, didAdd track: RTCRtpReceiver, streams mediaStreams: [RTCMediaStream]) {}
    func peerConnection(_ peerConnection: RTCPeerConnection, didRemove track: RTCRtpReceiver, streams mediaStreams: [RTCMediaStream]) {}

    func peerConnection(_ peerConnection: RTCPeerConnection, didOpen dataChannel: RTCDataChannel) {
        attach(dataChannel)
    }
}

extension WaveSyncTransport: RTCDataChannelDelegate {
    func dataChannelDidChangeState(_ dataChannel: RTCDataChannel) {
        switch dataChannel.readyState {
        case .open:
            setState(.open)
            openContinuation?.resume()
            openContinuation = nil
        case .closed:
            close()
        default:
            break
        }
    }

    func dataChannel(_ dataChannel: RTCDataChannel, didReceiveMessageWith buffer: RTCDataBuffer) {
        guard !buffer.isBinary else { return }
        let text = String(decoding: buffer.data, as: UTF8.self)
        guard text.utf8.count <= 140_512 else { return }
        onMessage?(text)
    }
}
