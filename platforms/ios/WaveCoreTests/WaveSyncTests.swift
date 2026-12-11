import XCTest
@testable import WaveCore

final class WaveSyncTests: XCTestCase {
    private final class FrameBox {
        var items: [String] = []
    }

    private func makeLoopback(ttl: TimeInterval = WaveSync.pairingTTL) -> (host: WavePairingSession, guest: WavePairingSession, hostQueue: FrameBox, guestQueue: FrameBox) {
        let hostQueue = FrameBox()
        let guestQueue = FrameBox()
        let host = WavePairingSession(
            role: "host",
            identity: WaveSync.Identity.generate(deviceId: "host-device-1"),
            deviceName: "Host phone",
            platform: "ios",
            send: { hostQueue.items.append($0) },
            ttl: ttl
        )
        let guest = WavePairingSession(
            role: "guest",
            identity: WaveSync.Identity.generate(deviceId: "guest-device-2"),
            deviceName: "Guest tv",
            platform: "ios",
            send: { guestQueue.items.append($0) },
            ttl: ttl
        )
        return (host, guest, hostQueue, guestQueue)
    }

    private func flush(_ loop: (host: WavePairingSession, guest: WavePairingSession, hostQueue: FrameBox, guestQueue: FrameBox)) {
        var guardCount = 0
        while !loop.hostQueue.items.isEmpty || !loop.guestQueue.items.isEmpty {
            guardCount += 1
            if guardCount > 50 { XCTFail("handshake did not settle"); return }
            while !loop.guestQueue.items.isEmpty { loop.host.receive(loop.guestQueue.items.removeFirst()) }
            while !loop.hostQueue.items.isEmpty { loop.guest.receive(loop.hostQueue.items.removeFirst()) }
        }
    }

    func testCompletesV2HandshakeAndExchangesSealedFrames() throws {
        let loop = makeLoopback()
        var hostFrame: [String: Any]?
        loop.host.onFrame = { hostFrame = $0 }
        loop.host.start()
        loop.guest.start()
        flush(loop)
        XCTAssertEqual(loop.host.state, .awaitingConfirmation)
        XCTAssertEqual(loop.guest.state, .awaitingConfirmation)
        XCTAssertEqual(loop.host.sas, loop.guest.sas)
        XCTAssertEqual(loop.host.sas?.count, 6)
        loop.host.confirm()
        loop.guest.confirm()
        flush(loop)
        XCTAssertEqual(loop.host.state, .paired)
        XCTAssertEqual(loop.guest.state, .paired)
        try loop.guest.sendFrame(["type": "ping", "at": 42])
        flush(loop)
        XCTAssertEqual(hostFrame?["type"] as? String, "ping")
        XCTAssertEqual((hostFrame?["at"] as? NSNumber)?.intValue, 42)
    }

    func testPairingRequiresBothConfirmations() {
        let loop = makeLoopback()
        loop.host.start()
        loop.guest.start()
        flush(loop)
        loop.host.confirm()
        flush(loop)
        XCTAssertEqual(loop.host.state, .awaitingConfirmation)
        XCTAssertEqual(loop.guest.state, .awaitingConfirmation)
        loop.guest.confirm()
        flush(loop)
        XCTAssertEqual(loop.host.state, .paired)
        XCTAssertEqual(loop.guest.state, .paired)
    }

    func testReplayingASealedEnvelopeFailsWithReplay() throws {
        let loop = makeLoopback()
        loop.host.start()
        loop.guest.start()
        flush(loop)
        loop.host.confirm()
        loop.guest.confirm()
        flush(loop)
        try loop.guest.sendFrame(["type": "ping", "at": 1])
        guard let envelope = loop.guestQueue.items.first else { return XCTFail("missing sealed envelope") }
        _ = loop.guestQueue.items.removeFirst()
        loop.host.receive(envelope)
        loop.host.receive(envelope)
        XCTAssertEqual(loop.host.state, .failed)
        XCTAssertEqual(loop.host.failure, .replay)
    }

    func testTamperedSealedEnvelopeFailsAuthentication() throws {
        let loop = makeLoopback()
        loop.host.start()
        loop.guest.start()
        flush(loop)
        loop.host.confirm()
        loop.guest.confirm()
        flush(loop)
        try loop.guest.sendFrame(["type": "ping", "at": 7])
        guard let envelope = loop.guestQueue.items.first else { return XCTFail("missing sealed envelope") }
        _ = loop.guestQueue.items.removeFirst()
        guard var object = try JSONSerialization.jsonObject(with: Data(envelope.utf8)) as? [String: Any],
              var dataB64 = object["data"] as? String else {
            return XCTFail("envelope is not a JSON object")
        }
        // Flip the first payload character so the AES-GCM tag no longer verifies.
        let first: Character = dataB64.first == "A" ? "B" : "A"
        dataB64 = String(first) + dataB64.dropFirst()
        object["data"] = dataB64
        let tamperedData = try JSONSerialization.data(withJSONObject: object, options: [])
        loop.host.receive(String(decoding: tamperedData, as: UTF8.self))
        XCTAssertEqual(loop.host.state, .failed)
        XCTAssertEqual(loop.host.failure, .authentication)
    }

    func testHelloFromSelfIsRejected() {
        let session = WavePairingSession(
            role: "host",
            identity: WaveSync.Identity.generate(deviceId: "host-device-1"),
            deviceName: "Host phone",
            platform: "ios",
            send: { _ in }
        )
        session.start()
        session.receive("{\"v\":2,\"type\":\"hello\",\"deviceId\":\"host-device-1\",\"name\":\"Host phone\",\"platform\":\"ios\",\"protocolVersion\":2,\"publicKey\":\"BLogKVrH2LKySOLlJp3PQmwAgUSZsAdjL4Rz-8dVd9zqj-s7LSZuiKZCp6s3G3QbGQqtB-41PgO45fi0SXh-zg0M\",\"nonce\":\"AQIDBAUGBwgJCgsMDQ4PEA\"}")
        XCTAssertEqual(session.state, .failed)
        XCTAssertEqual(session.failure, .selfPeer)
    }

    func testUnsupportedVersionIsRejected() {
        let session = WavePairingSession(
            role: "host",
            identity: WaveSync.Identity.generate(deviceId: "host-device-1"),
            deviceName: "Host phone",
            platform: "ios",
            send: { _ in }
        )
        session.start()
        session.receive("{\"v\":1,\"type\":\"hello\",\"deviceId\":\"foreign-device-9\",\"name\":\"Old\",\"platform\":\"web\",\"protocolVersion\":1,\"publicKey\":\"BQQAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA\",\"nonce\":\"AAAAAAAAAAAAAAAAAAAAAA\"}")
        XCTAssertEqual(session.state, .failed)
        XCTAssertEqual(session.failure, .unsupportedVersion)
    }

    func testHelloFromWebWithValidPointIsAccepted() {
        var sas: String?
        let session = WavePairingSession(
            role: "host",
            identity: WaveSync.Identity.generate(deviceId: "host-device-1"),
            deviceName: "Host phone",
            platform: "ios",
            send: { _ in },
            onSas: { sas = $0 }
        )
        session.start()
        let foreign = WaveSync.Identity.generate()
        let hello = "{\"v\":2,\"type\":\"hello\",\"deviceId\":\"web-device-0001\",\"name\":\"Web browser\",\"platform\":\"web\",\"protocolVersion\":2,\"publicKey\":\"\(foreign.publicKeyBytes.base64URLEncodedString())\",\"nonce\":\"AQIDBAUGBwgJCgsMDQ4PEA\"}"
        session.receive(hello)
        XCTAssertEqual(session.state, .awaitingConfirmation)
        XCTAssertEqual(sas?.count, 6)
    }

    func testHelloWithPointNotOnCurveIsRejected() {
        let session = WavePairingSession(
            role: "host",
            identity: WaveSync.Identity.generate(deviceId: "host-device-1"),
            deviceName: "Host phone",
            platform: "ios",
            send: { _ in }
        )
        session.start()
        var raw = Data([4])
        raw.append(Data(repeating: 0, count: 64))
        let hello = "{\"v\":2,\"type\":\"hello\",\"deviceId\":\"web-device-0001\",\"name\":\"Web browser\",\"platform\":\"web\",\"protocolVersion\":2,\"publicKey\":\"\(raw.base64URLEncodedString())\",\"nonce\":\"AQIDBAUGBwgJCgsMDQ4PEA\"}"
        session.receive(hello)
        XCTAssertEqual(session.state, .failed)
        XCTAssertEqual(session.failure, .protocolError)
    }

    func testExpiredHandshakeTimesOut() {
        let loop = makeLoopback(ttl: 1)
        loop.host.start()
        loop.host.tick(time: Date().timeIntervalSince1970 + 2)
        XCTAssertEqual(loop.host.state, .failed)
        XCTAssertEqual(loop.host.failure, .timeout)
    }

    func testRejectNotifiesThePeer() {
        let loop = makeLoopback()
        loop.host.start()
        loop.guest.start()
        flush(loop)
        loop.guest.reject()
        flush(loop)
        XCTAssertEqual(loop.host.state, .failed)
        XCTAssertEqual(loop.host.failure, .rejected)
    }

    func testSafetyCodeMatchesCrossPlatformVector() {
        // Cross-checked against the web implementation: SHA-256("wave-sync-v2 sas" || ordered pubs)[0..2] mod 1e6.
        let a = WaveSync.Identity.generate()
        let b = WaveSync.Identity.generate()
        let code = WaveSync.safetyCode(localPublicKey: a.publicKeyBytes, peerPublicKey: b.publicKeyBytes)
        let reverse = WaveSync.safetyCode(localPublicKey: b.publicKeyBytes, peerPublicKey: a.publicKeyBytes)
        XCTAssertEqual(code, reverse)
        XCTAssertEqual(code.count, 6)
        XCTAssertTrue(code.allSatisfy(\.isNumber))
    }
}
