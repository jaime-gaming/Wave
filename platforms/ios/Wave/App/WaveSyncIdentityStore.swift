import CryptoKit
import Foundation
import Security
import WaveCore

/// Stable per-device identity for v2 pairing. The P-256 private key lives in the
/// Keychain (never leaves the device); the 18-byte device id lives in
/// UserDefaults. Everything pairing-related can be forgotten without touching
/// the library.
final class WaveSyncIdentityStore {
    private let keyAccount = "wave-sync-identity-private-key"
    private let service = "com.jaimegaming.wave.sync"
    private let deviceIdKey = "wave-sync-device-id"

    private func savedKey() -> P256.KeyAgreement.PrivateKey? {
        var query = [kSecClass as String: kSecClassGenericPassword,
                     kSecAttrService as String: service,
                     kSecAttrAccount as String: keyAccount,
                     kSecReturnData as String: true] as [String: Any]
        var item: CFTypeRef?
        let status = SecItemCopyMatching(query as CFDictionary, &item)
        guard status == errSecSuccess, let data = item as? Data else { return nil }
        return try? P256.KeyAgreement.PrivateKey(rawRepresentation: data)
    }

    private func saveKey(_ key: P256.KeyAgreement.PrivateKey) {
        let data = key.rawRepresentation
        let base: [String: Any] = [kSecClass as String: kSecClassGenericPassword,
                                   kSecAttrService as String: service,
                                   kSecAttrAccount as String: keyAccount]
        SecItemDelete(base as CFDictionary)
        let attributes: [String: Any] = base.merging([
            kSecValueData as String: data,
            kSecAttrAccessible as String: kSecAttrAccessibleAfterFirstUnlockThisDeviceOnly,
        ]) { _, new in new }
        SecItemAdd(attributes as CFDictionary, nil)
    }

    private func deviceId() -> String {
        if let stored = UserDefaults.standard.string(forKey: deviceIdKey) { return stored }
        var bytes = [UInt8](repeating: 0, count: 13)
        _ = SecRandomCopyBytes(kSecRandomDefault, bytes.count, &bytes)
        let value = Data(bytes).base64EncodedString()
            .replacingOccurrences(of: "+", with: "-")
            .replacingOccurrences(of: "/", with: "_")
            .replacingOccurrences(of: "=", with: "")
        UserDefaults.standard.set(value, forKey: deviceIdKey)
        return value
    }

    /// The stable identity, created on first use.
    func identity() -> WaveSync.Identity {
        let id = deviceId()
        if let key = savedKey() { return WaveSync.Identity(deviceId: id, privateKey: key) }
        let key = P256.KeyAgreement.PrivateKey()
        saveKey(key)
        return WaveSync.Identity(deviceId: id, privateKey: key)
    }
}

/// A device whose v2 pairing was confirmed once. Only a key fingerprint is stored.
struct WaveRememberedDevice: Codable, Equatable, Identifiable {
    let deviceId: String
    var name: String
    var platform: String
    let fingerprint: String
    var pairedAt: Date
    var lastSeenAt: Date

    var id: String { deviceId }
}

/// Remembers previously confirmed peers so later pairings can skip re-comparing the SAS.
final class WaveRememberedDevices {
    private let key = "wave-sync-remembered"

    func all() -> [WaveRememberedDevice] {
        guard let data = UserDefaults.standard.data(forKey: key) else { return [] }
        return (try? JSONDecoder().decode([WaveRememberedDevice].self, from: data)) ?? []
    }

    private func write(_ devices: [WaveRememberedDevice]) {
        let trimmed = Array(devices.suffix(32))
        if let data = try? JSONEncoder().encode(trimmed) {
            UserDefaults.standard.set(data, forKey: key)
        }
    }

    func save(device: WaveRememberedDevice) {
        var devices = all().filter { $0.deviceId != device.deviceId }
        devices.append(device)
        write(devices)
    }

    func remove(deviceId: String) {
        write(all().filter { $0.deviceId != deviceId })
    }

    /// True when this peer was confirmed before with exactly this key.
    func matches(deviceId: String, fingerprint: String) -> Bool {
        all().contains { $0.deviceId == deviceId && $0.fingerprint == fingerprint }
    }

    func touch(deviceId: String) {
        var devices = all()
        guard let index = devices.firstIndex(where: { $0.deviceId == deviceId }) else { return }
        devices[index].lastSeenAt = Date()
        write(devices)
    }
}

/// Base64url of the raw public key: the fingerprint used to recognise a remembered device.
func waveSyncFingerprint(_ publicKey: Data) -> String {
    publicKey.base64EncodedString()
        .replacingOccurrences(of: "+", with: "-")
        .replacingOccurrences(of: "/", with: "_")
        .replacingOccurrences(of: "=", with: "")
}
