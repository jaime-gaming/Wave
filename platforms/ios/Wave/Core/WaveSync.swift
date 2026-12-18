import CryptoKit
import Foundation
import Security

/// Wave device-linking protocol v2 — offline cryptographic core and session state machine.
/// Transport-agnostic: deliver incoming frames to `receive`, transmit outgoing frames via `send`.
/// Mirrors src/sync/session.ts. The v2 protocol has not had an independent security audit.
/// This type performs no network, Bluetooth or UI work; native interoperability still needs a
/// WebRTC transport and bounded import/export adapters per platform.
public enum WaveSync {
    public static let protocolVersion = 2
    public static let maxSealedBytes = 140_000
    public static let maxFrameBytes = 96 * 1024
    public static let maxSequenceGap: UInt64 = 10_000
    public static let pairingTTL: TimeInterval = 120

    static let info = "wave-sync-v2 aes-gcm"
    static let sasInfo = "wave-sync-v2 sas"

    /// Length-independent string comparison for secrets and digests: walks the
    /// whole input instead of bailing out at the first difference. Lengths of
    /// the two inputs are not secret.
    static func constantTimeEqual(_ a: String, _ b: String) -> Bool {
        guard a.utf8.count == b.utf8.count else { return false }
        var diff: UInt8 = 0
        var left = a.utf8.makeIterator()
        var right = b.utf8.makeIterator()
        while let l = left.next(), let r = right.next() {
            diff |= l ^ r
        }
        return diff == 0
    }

    static func randomBytes(_ count: Int) -> Data {
        var bytes = [UInt8](repeating: 0, count: count)
        let status = SecRandomCopyBytes(kSecRandomDefault, bytes.count, &bytes)
        precondition(status == errSecSuccess, "Secure random number generator unavailable")
        return Data(bytes)
    }

    // MARK: - Identity

    public struct Identity {
        public let deviceId: String
        public let privateKey: P256.KeyAgreement.PrivateKey

        public init(deviceId: String, privateKey: P256.KeyAgreement.PrivateKey) {
            self.deviceId = deviceId
            self.privateKey = privateKey
        }

        /// 65-byte uncompressed P-256 point — the same raw format WebCrypto exports.
        public var publicKeyBytes: Data {
            privateKey.publicKey.x963Representation
        }

        public static func generate(deviceId: String? = nil) -> Identity {
            let bytes = WaveSync.randomBytes(12)
            let standard = bytes.base64EncodedString()
            let urlSafe = standard
                .replacingOccurrences(of: "+", with: "-")
                .replacingOccurrences(of: "/", with: "_")
                .replacingOccurrences(of: "=", with: "")
            return Identity(
                deviceId: deviceId ?? urlSafe,
                privateKey: P256.KeyAgreement.PrivateKey()
            )
        }
    }

    // MARK: - Encoding helpers

    static func ordered(_ a: Data, _ b: Data) -> Data {
        let limit = min(a.count, b.count)
        for index in 0..<limit where a[index] != b[index] {
            return a[index] < b[index] ? a + b : b + a
        }
        return a + b
    }

    // MARK: - Key derivation

    public static func deriveSessionKey(
        identity: Identity,
        peerPublicKey: Data,
        localNonce: Data,
        peerNonce: Data
    ) throws -> SymmetricKey {
        guard localNonce.count == 16, peerNonce.count == 16 else {
            throw SyncError.invalidNonce
        }
        guard peerPublicKey.count == 65, peerPublicKey.first == 4 else {
            throw SyncError.invalidKey
        }
        let peer = try P256.KeyAgreement.PublicKey(x963Representation: peerPublicKey)
        let shared = try identity.privateKey.sharedSecretFromKeyAgreement(with: peer)
        let salt = ordered(identity.publicKeyBytes + localNonce, peerPublicKey + peerNonce)
        // HKDF-SHA-256 over the raw ECDH secret — identical to feeding
        // SymmetricKey(data: raw secret) into HKDF<SHA256>.deriveKey.
        return shared.hkdfDerivedSymmetricKey(
            using: SHA256.self,
            salt: salt,
            sharedInfo: Data(info.utf8),
            outputByteCount: 32
        )
    }

    /// Six-digit safety code, identical to the web and Android implementations.
    public static func safetyCode(localPublicKey: Data, peerPublicKey: Data) -> String {
        var digest = SHA256()
        digest.update(data: Data(sasInfo.utf8))
        digest.update(data: ordered(localPublicKey, peerPublicKey))
        let hash = Data(digest.finalize())
        let value = (Int(hash[0]) << 16 | Int(hash[1]) << 8 | Int(hash[2])) % 1_000_000
        return String(format: "%06d", value)
    }

    // MARK: - Sealing

    public struct SealedFrame: Equatable {
        public let iv: Data
        public let data: Data
    }

    public static func seal(
        key: SymmetricKey,
        plaintext: Data,
        context: String
    ) throws -> SealedFrame {
        let bytes = WaveSync.randomBytes(12)
        let nonce = try AES.GCM.Nonce(data: bytes)
        let aad = Data("\(info):\(context)".utf8)
        let sealed = try AES.GCM.seal(plaintext, using: key, nonce: nonce, authenticating: aad)
        // Web format: iv separate; data = ciphertext || tag.
        return SealedFrame(iv: bytes, data: sealed.ciphertext + sealed.tag)
    }

    public static func open(
        key: SymmetricKey,
        frame: SealedFrame,
        context: String
    ) -> Data? {
        guard frame.iv.count == 12, frame.data.count >= 16 else { return nil }
        guard let nonce = try? AES.GCM.Nonce(data: frame.iv) else { return nil }
        let aad = Data("\(info):\(context)".utf8)
        guard let combined = try? AES.GCM.SealedBox(nonce: nonce, ciphertext: frame.data.dropLast(16), tag: frame.data.suffix(16)) else {
            return nil
        }
        return try? AES.GCM.open(combined, using: key, authenticating: aad)
    }

    public enum SyncError: Error {
        case invalidKey
        case invalidNonce
        case malformedFrame(String)
        case notPaired
        case tooLarge
    }
}

// MARK: - Pairing session

public enum WavePairingState: String, Equatable {
    case idle, inviting, awaitingConfirmation, paired, failed, closed
}

public enum WavePairingFailure: String, Equatable {
    case timeout, rejected, unsupportedVersion, selfPeer, authentication, replay, protocolError
}

public struct WaveDeviceInfo: Equatable {
    public let deviceId: String
    public let name: String
    public let platform: String
    public let protocolVersion: Int
}

/// v2 pairing session. The caller transmits `send` payloads and delivers incoming
/// frames to `receive`. Mirrors src/sync/session.ts.
public final class WavePairingSession {
    public let role: String
    private let identity: WaveSync.Identity
    private let deviceName: String
    private let platform: String
    private let send: (String) -> Void
    private let onState: (WavePairingState, WavePairingFailure?) -> Void
    private let onSas: (String) -> Void
    private let now: () -> TimeInterval
    private let ttl: TimeInterval

    public private(set) var state: WavePairingState = .idle
    public private(set) var failure: WavePairingFailure?
    public private(set) var sas: String?
    public private(set) var peer: WaveDeviceInfo?
    /// Raw 65-byte peer key after a verified hello; cleared on failure or close. Needed to remember a device.
    public private(set) var peerPublicKey: Data?

    private let nonce: Data
    private var sessionKey: SymmetricKey?
    private var startedAt: TimeInterval = 0
    private var localConfirmed = false
    private var peerConfirmed = false
    private var sendSequence: UInt64 = 0
    private var receiveSequence: UInt64 = 0
    private var wantsConfirm = false

    /// Application frames arrive here after pairing is complete.
    public var onFrame: ([String: Any]) -> Void = { _ in }

    public init(
        role: String,
        identity: WaveSync.Identity,
        deviceName: String,
        platform: String,
        send: @escaping (String) -> Void,
        onState: @escaping (WavePairingState, WavePairingFailure?) -> Void = { _, _ in },
        onSas: @escaping (String) -> Void = { _ in },
        now: @escaping () -> TimeInterval = { Date().timeIntervalSince1970 },
        ttl: TimeInterval = WaveSync.pairingTTL
    ) {
        self.role = role
        self.identity = identity
        self.deviceName = deviceName
        self.platform = platform
        self.send = send
        self.onState = onState
        self.onSas = onSas
        self.now = now
        self.ttl = ttl
        self.nonce = WaveSync.randomBytes(16)
    }

    public var device: WaveDeviceInfo {
        let trimmed = deviceName.trimmingCharacters(in: .whitespacesAndNewlines)
        return WaveDeviceInfo(
            deviceId: identity.deviceId,
            name: trimmed.isEmpty ? "Wave device" : String(trimmed.prefix(64)),
            platform: platform,
            protocolVersion: WaveSync.protocolVersion
        )
    }

    public func start() {
        guard state == .idle else { return }
        startedAt = now()
        setState(.inviting, nil)
        var frame = deviceFrame()
        frame["publicKey"] = identity.publicKeyBytes.base64URLEncodedString()
        frame["nonce"] = nonce.base64URLEncodedString()
        frame["v"] = WaveSync.protocolVersion
        frame["type"] = "hello"
        _ = sendRaw(encode(frame))
    }

    public func confirm() {
        if state == .inviting { wantsConfirm = true; return }
        guard state == .awaitingConfirmation, let sas, !localConfirmed else { return }
        localConfirmed = true
        if sendSecure(["type": "pair-confirm", "sas": sas]) {
            maybeFinishPairing()
        }
    }

    public func reject(reason: String = "User declined the pairing") {
        guard state != .paired, state != .failed, state != .closed else { return }
        _ = sendRaw(encode(["v": WaveSync.protocolVersion, "type": "pair-reject", "reason": String(reason.prefix(200))]))
        fail(.rejected)
    }

    public func tick(time: TimeInterval? = nil) {
        guard state == .inviting || state == .awaitingConfirmation else { return }
        if (time ?? now()) - startedAt > ttl { fail(.timeout) }
    }

    public func close() {
        guard state != .closed else { return }
        sessionKey = nil
        peerPublicKey = nil
        setState(.closed, nil)
    }

    /// Send a sealed application frame. Only valid once paired.
    public func sendFrame(_ frame: [String: Any]) throws {
        guard state == .paired, sessionKey != nil else { throw WaveSync.SyncError.notPaired }
        _ = sendSecure(frame)
    }

    /// Deliver one incoming frame (plaintext or sealed envelope).
    public func receive(_ raw: String) {
        if state == .idle { start() }
        guard raw.utf8.count <= WaveSync.maxSealedBytes + 512 else { fail(.protocolError); return }
        guard let envelope = Self.parseJSONObject(raw) else { fail(.protocolError); return }
        if envelope["type"] as? String == "sealed" { receiveSealed(envelope); return }
        switch envelope["type"] as? String {
        case "hello":
            receiveHello(envelope)
        case "pair-reject":
            if state == .paired || state == .failed { return }
            fail(.rejected)
        case "error":
            if envelope["code"] as? String == "unsupported-version" { fail(.unsupportedVersion) }
        default:
            fail(.protocolError)
        }
    }

    // MARK: Private

    private func deviceFrame() -> [String: Any] {
        [
            "deviceId": device.deviceId,
            "name": device.name,
            "platform": device.platform,
            "protocolVersion": device.protocolVersion,
        ]
    }

    private func receiveHello(_ frame: [String: Any]) {
        guard state == .inviting else { fail(.protocolError); return }
        guard (frame["v"] as? NSNumber)?.intValue == WaveSync.protocolVersion else { fail(.unsupportedVersion); return }
        guard let deviceId = frame["deviceId"] as? String,
              Self.matches(deviceId, pattern: "^[A-Za-z0-9_-]{1,72}$") else { fail(.protocolError); return }
        guard let name = frame["name"] as? String, name.count <= 64 else { fail(.protocolError); return }
        guard let platform = frame["platform"] as? String,
              ["web", "android", "ios", "windows"].contains(platform) else { fail(.protocolError); return }
        guard let version = (frame["protocolVersion"] as? NSNumber)?.intValue, version >= 0, version <= 1000 else {
            fail(.protocolError); return
        }
        guard deviceId != identity.deviceId else { fail(.selfPeer); return }
        guard version == WaveSync.protocolVersion else { fail(.unsupportedVersion); return }
        guard let publicKeyString = frame["publicKey"] as? String,
              let publicKey = Data(base64URLEncoded: publicKeyString),
              publicKey.count == 65, publicKey.first == 4 else { fail(.protocolError); return }
        // Importing the point validates that it lies on the P-256 curve.
        guard let validatedKey = try? P256.KeyAgreement.PublicKey(x963Representation: publicKey) else {
            fail(.protocolError); return
        }
        _ = validatedKey
        guard let nonceString = frame["nonce"] as? String,
              Self.matches(nonceString, pattern: "^[A-Za-z0-9_-]{22}$"),
              let peerNonce = Data(base64URLEncoded: nonceString), peerNonce.count == 16 else {
            fail(.protocolError); return
        }
        guard let key = try? WaveSync.deriveSessionKey(
            identity: identity, peerPublicKey: publicKey, localNonce: nonce, peerNonce: peerNonce
        ) else { fail(.protocolError); return }
        guard state == .inviting else { return }
        sessionKey = key
        peer = WaveDeviceInfo(deviceId: deviceId, name: name.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty ? "Wave device" : name, platform: platform, protocolVersion: version)
        peerPublicKey = publicKey
        sas = WaveSync.safetyCode(localPublicKey: identity.publicKeyBytes, peerPublicKey: publicKey)
        setState(.awaitingConfirmation, nil)
        if let sas { onSas(sas) }
        if wantsConfirm { wantsConfirm = false; confirm() }
    }

    private func receiveConfirm(_ code: String) {
        guard state == .awaitingConfirmation, let expected = sas else { fail(.protocolError); return }
        guard WaveSync.constantTimeEqual(code, expected) else { fail(.authentication); return }
        peerConfirmed = true
        maybeFinishPairing()
    }

    private func maybeFinishPairing() {
        guard state == .awaitingConfirmation, localConfirmed, peerConfirmed else { return }
        setState(.paired, nil)
    }

    private func receiveSealed(_ envelope: [String: Any]) {
        guard state == .awaitingConfirmation || state == .paired else { fail(.protocolError); return }
        guard let key = sessionKey else { fail(.authentication); return }
        guard (envelope["v"] as? NSNumber)?.intValue == WaveSync.protocolVersion else { fail(.protocolError); return }
        guard let ivString = envelope["iv"] as? String, ivString.count <= 64,
              let dataString = envelope["data"] as? String, dataString.utf8.count <= WaveSync.maxSealedBytes else {
            fail(.protocolError); return
        }
        guard let sequence = (envelope["n"] as? NSNumber)?.uint64Value else { fail(.protocolError); return }
        guard sequence > receiveSequence, sequence <= receiveSequence + WaveSync.maxSequenceGap else {
            fail(.replay); return
        }
        guard let iv = Data(base64Encoded: ivString), iv.count == 12,
              let data = Data(base64Encoded: dataString), data.count >= 16 else { fail(.protocolError); return }
        let peerRole = role == "host" ? "guest" : "host"
        guard let plaintext = WaveSync.open(key: key, frame: .init(iv: iv, data: data), context: "\(peerRole):\(sequence)") else {
            fail(.authentication); return
        }
        guard let frame = Self.parseJSONObject(String(decoding: plaintext, as: UTF8.self)) else {
            fail(.protocolError); return
        }
        receiveSequence = sequence
        if frame["type"] as? String == "pair-confirm" {
            guard let code = frame["sas"] as? String, code.count <= 16 else { fail(.protocolError); return }
            receiveConfirm(code)
            return
        }
        guard state == .paired else { fail(.protocolError); return }
        onFrame(frame)
    }

    private func sendSecure(_ frame: [String: Any]) -> Bool {
        guard let key = sessionKey else { fail(.protocolError); return false }
        guard state != .closed, state != .failed else { fail(.protocolError); return false }
        sendSequence += 1
        let sequence = sendSequence
        guard let plaintext = try? JSONSerialization.data(withJSONObject: frame, options: []) else {
            fail(.protocolError); return false
        }
        guard let sealed = try? WaveSync.seal(key: key, plaintext: plaintext, context: "\(role):\(sequence)") else {
            fail(.protocolError); return false
        }
        return sendRaw(encode([
            "v": WaveSync.protocolVersion,
            "type": "sealed",
            "n": sequence,
            "iv": sealed.iv.base64EncodedString(),
            "data": sealed.data.base64EncodedString(),
        ]))
    }

    private func sendRaw(_ payload: String) -> Bool {
        send(payload)
        return true
    }

    private func fail(_ reason: WavePairingFailure) {
        guard state != .failed, state != .closed else { return }
        failure = reason
        sessionKey = nil
        peerPublicKey = nil
        setState(.failed, reason)
    }

    private func setState(_ newState: WavePairingState, _ reason: WavePairingFailure?) {
        state = newState
        onState(newState, reason)
    }

    private func encode(_ frame: [String: Any]) -> String {
        guard let data = try? JSONSerialization.data(withJSONObject: frame, options: [.sortedKeys]) else {
            return "{}"
        }
        return String(decoding: data, as: UTF8.self)
    }

    static func parseJSONObject(_ raw: String) -> [String: Any]? {
        guard let data = raw.data(using: .utf8), data.count <= WaveSync.maxSealedBytes + 512 else { return nil }
        guard let object = try? JSONSerialization.jsonObject(with: data) else { return nil }
        return object as? [String: Any]
    }

    static func matches(_ value: String, pattern: String) -> Bool {
        guard let range = value.range(of: pattern, options: .regularExpression) else { return false }
        return range.lowerBound == value.startIndex && range.upperBound == value.endIndex
    }
}

extension Data {
    func base64URLEncodedString() -> String {
        base64EncodedString()
            .replacingOccurrences(of: "+", with: "-")
            .replacingOccurrences(of: "/", with: "_")
            .replacingOccurrences(of: "=", with: "")
    }

    init?(base64URLEncoded value: String) {
        var base64 = value
            .replacingOccurrences(of: "-", with: "+")
            .replacingOccurrences(of: "_", with: "/")
        while base64.count % 4 != 0 { base64.append("=") }
        guard let data = Data(base64Encoded: base64) else { return nil }
        self = data
    }
}
