import XCTest
import CryptoKit
@testable import WaveCore

/// Fixed cross-platform conformance vector for wave-sync-v2.
///
/// The scalars, nonces, expected shared secret, safety code, session key and
/// ciphertext were produced once with WebCrypto and are pinned here unchanged.
/// The web suite pins them in `src/sync/conformance.test.ts`; the Android
/// suite in `WaveConformanceTest.kt`. If this test fails after a protocol
/// change, the change is not wire-compatible — do not "fix" the vector.
final class WaveConformanceTests: XCTestCase {
    private let scalarA = "51c140993a112b92ac9ea713d835be335ac0ac8fdc02bf8376a3a2b56cd175dc"
    private let scalarB = "5a245a7b653c36c547de74fc60d97eefa7e47201aa96e36d9d95d273305c7c44"
    private let pubAHex = "04d233196310fbec0353260cb313a78a5aaea3a0141b6902350a9d965824bf5b85f4b8464289f81f486baf0ebe0aff46cc446c2fa79a78fc42452d9dfbe27fb641"
    private let pubBHex = "048177a84dbb11c965f018d4246998f93c22e4a2d805dd594bb99297e2d5a0973e5ef1b39ff7eb8a4c4a4a7dd2dd5c6be158d76a5f264fd639c7d89e0405b9a014"
    private let expectedSas = "349675"
    private let context = "host:1"
    private let plaintext = "hello from wave"
    private let ivHex = "a0a1a2a3a4a5a6a7a8a9aaab"
    private let ciphertextBase64 = "ROrXp0Bq6TJ/GxTVaGDyqY6CBfyMXeYewzGxiN81Mw=="

    private func data(fromHex hex: String) -> Data {
        var result = Data()
        var index = hex.startIndex
        while index < hex.endIndex {
            let next = hex.index(index, offsetBy: 2)
            result.append(UInt8(hex[index..<next], radix: 16)!)
            index = next
        }
        return result
    }

    private func hexString(_ data: Data) -> String {
        data.map { String(format: "%02x", $0) }.joined()
    }

    private func identity(scalarHex: String, deviceId: String) throws -> WaveSync.Identity {
        let privateKey = try P256.KeyAgreement.PrivateKey(rawRepresentation: data(fromHex: scalarHex))
        return WaveSync.Identity(deviceId: deviceId, privateKey: privateKey)
    }

    func testFixedScalarsReproduceThePublishedPublicKeys() throws {
        let a = try identity(scalarHex: scalarA, deviceId: "wave-conformance-1")
        let b = try identity(scalarHex: scalarB, deviceId: "wave-conformance-2")
        XCTAssertEqual(hexString(a.publicKeyBytes), pubAHex)
        XCTAssertEqual(hexString(b.publicKeyBytes), pubBHex)
    }

    func testSafetyCodeMatchesTheWebVector() throws {
        let pubA = data(fromHex: pubAHex)
        let pubB = data(fromHex: pubBHex)
        XCTAssertEqual(WaveSync.safetyCode(localPublicKey: pubA, peerPublicKey: pubB), expectedSas)
        XCTAssertEqual(WaveSync.safetyCode(localPublicKey: pubB, peerPublicKey: pubA), expectedSas)
    }

    func testBothDirectionsOpenTheReferenceCiphertext() throws {
        let pubA = data(fromHex: pubAHex)
        let pubB = data(fromHex: pubBHex)
        let identityA = try identity(scalarHex: scalarA, deviceId: "wave-conformance-1")
        let identityB = try identity(scalarHex: scalarB, deviceId: "wave-conformance-2")
        let nonceA = Data(repeating: 0x01, count: 16)
        let nonceB = Data(repeating: 0x02, count: 16)
        let keyA = try WaveSync.deriveSessionKey(identity: identityA, peerPublicKey: pubB, localNonce: nonceA, peerNonce: nonceB)
        let keyB = try WaveSync.deriveSessionKey(identity: identityB, peerPublicKey: pubA, localNonce: nonceB, peerNonce: nonceA)
        let frame = WaveSync.SealedFrame(
            iv: data(fromHex: ivHex),
            data: Data(base64Encoded: ciphertextBase64)!
        )
        XCTAssertEqual(WaveSync.open(key: keyA, frame: frame, context: context), Data(plaintext.utf8))
        XCTAssertEqual(WaveSync.open(key: keyB, frame: frame, context: context), Data(plaintext.utf8))
        XCTAssertNil(WaveSync.open(key: keyA, frame: frame, context: "guest:1"))
    }
}
