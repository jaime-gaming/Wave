import Foundation
import CryptoKit
#if canImport(Security)
import Security
#endif

/**
 * The stable per-device backup identity. The signing key never leaves the
 * device: on Apple platforms it lives in the Keychain and is marked
 * this-device-only; the fingerprint is the SHA-256 hex of the uncompressed
 * public key and is what restore review compares.
 */
public protocol BackupIdentity {
    func privateKey() throws -> P256.Signing.PrivateKey
    func publicKeyBytes() throws -> Data
}

public struct BackupIdentityKey: BackupIdentity {
    public let key: P256.Signing.PrivateKey

    public init(key: P256.Signing.PrivateKey) {
        self.key = key
    }

    public func privateKey() throws -> P256.Signing.PrivateKey { key }

    public func publicKeyBytes() throws -> Data {
        Data(key.publicKey.x963Representation)
    }
}

#if canImport(Security)
/** Keychain-backed identity shared by export and fingerprint display. */
public final class KeychainBackupIdentity: BackupIdentity {
    public static let shared = KeychainBackupIdentity()

    private static let service = "io.github.jaimegaming.wave.backup-identity"
    private static let account = "device"
    private let lock = NSLock()
    private var cached: P256.Signing.PrivateKey?

    public init() {}

    public func privateKey() throws -> P256.Signing.PrivateKey {
        lock.lock()
        defer { lock.unlock() }
        if let cached { return cached }
        if let stored = try? load() {
            cached = stored
            return stored
        }
        let created = P256.Signing.PrivateKey()
        try store(created)
        cached = created
        return created
    }

    public func publicKeyBytes() throws -> Data {
        Data(try privateKey().publicKey.x963Representation)
    }

    private func load() throws -> P256.Signing.PrivateKey {
        let query: [String: Any] = [
            kSecClass as String: kSecClassGenericPassword,
            kSecAttrService as String: Self.service,
            kSecAttrAccount as String: Self.account,
            kSecReturnData as String: true,
            kSecMatchLimit as String: kSecMatchLimitOne,
        ]
        var item: CFTypeRef?
        let status = SecItemCopyMatching(query as CFDictionary, &item)
        guard status == errSecSuccess, let data = item as? Data else {
            throw WaveBackupError.invalidBackup
        }
        return try P256.Signing.PrivateKey(rawRepresentation: data)
    }

    private func store(_ key: P256.Signing.PrivateKey) throws {
        let query: [String: Any] = [
            kSecClass as String: kSecClassGenericPassword,
            kSecAttrService as String: Self.service,
            kSecAttrAccount as String: Self.account,
            kSecValueData as String: key.rawRepresentation,
            kSecAttrAccessible as String: kSecAttrAccessibleAfterFirstUnlockThisDeviceOnly,
        ]
        var status = SecItemCopyMatching(query as CFDictionary, nil)
        if status == errSecSuccess {
            let update: [String: Any] = [kSecValueData as String: key.rawRepresentation]
            status = SecItemUpdate(query as CFDictionary, update as CFDictionary)
        } else {
            status = SecItemAdd(query as CFDictionary, nil)
        }
        guard status == errSecSuccess else {
            throw WaveBackupError.invalidBackup
        }
    }
}
#endif

/**
 * WAVEBK2 container read/write. The accepted input bytes, IV layout, PBKDF2
 * parameters, ciphertext hashing and canonical signed header are byte-compatible
 * with the web, Windows and Android implementations.
 */
public enum WaveBackup {
    /** Fingerprint of the device's backup identity: SHA-256 hex of the raw public key. */
    public static func deviceFingerprint(identity: BackupIdentity) throws -> String {
        WaveBackupFormat.sha256Hex(try identity.publicKeyBytes())
    }

    /**
     * Encrypts a WAVEBK1 archive file into `outputURL` as WAVEBK2. Signs with
     * the device identity so the fingerprint is stable per device. The whole
     * archive is processed in 1 MiB chunks; nothing larger is held in memory.
     */
    public static func encryptArchive(
        archiveURL: URL,
        outputURL: URL,
        password: String,
        identity: BackupIdentity,
        progress: (Double) -> Void
    ) throws -> String {
        var passwordData = try passwordBytes(password)
        defer { passwordData.withUnsafeMutableBytes { $0.initializeMemory(as: UInt8.self, repeating: 0) } }
        let attributes = try FileManager.default.attributesOfItem(atPath: archiveURL.path)
        let size = (attributes[.size] as? NSNumber)?.int64Value ?? 0
        guard size >= 1, size <= Int64(WaveBackupFormat.maxChunks) * Int64(WaveBackupFormat.chunk) else {
            throw WaveBackupError.backupTooLarge
        }
        let chunkCount = Int((size + Int64(WaveBackupFormat.chunk) - 1) / Int64(WaveBackupFormat.chunk))
        let publicKey = try identity.publicKeyBytes()
        let publicKeyHex = WaveBackupFormat.hex(publicKey)
        var random = SystemRandomNumberGenerator()
        let salt = Data((0 ..< 16).map { _ in UInt8.random(in: .min ... .max, using: &random) })
        let nonce = Data((0 ..< 8).map { _ in UInt8.random(in: .min ... .max, using: &random) })
        var keyData = WaveBackupFormat.pbkdf2HmacSHA256(password: passwordData, salt: salt, iterations: WaveBackupFormat.iterations, bytes: 32)
        defer { keyData.withUnsafeMutableBytes { $0.initializeMemory(as: UInt8.self, repeating: 0) } }
        let key = SymmetricKey(data: keyData)

        // Pass 1: encrypt every chunk only to hash the ciphertext (GCM is deterministic for a fixed nonce).
        var hashes: [String] = []
        hashes.reserveCapacity(chunkCount)
        try readChunks(of: archiveURL, size: size, chunkCount: chunkCount) { index, plain in
            let nonceForChunk = try AES.GCM.Nonce(data: WaveBackupFormat.ivFor(nonce: nonce, index: index))
            let sealed = try AES.GCM.seal(plain, using: key, nonce: nonceForChunk)
            hashes.append(WaveBackupFormat.sha256Hex(Data(sealed.ciphertext) + Data(sealed.tag)))
            progress(0.5 * Double(index + 1) / Double(chunkCount))
        }

        let signed = WaveBackupFormat.canonicalSigned(
            publicKeyHex: publicKeyHex,
            saltHex: WaveBackupFormat.hex(salt),
            nonceHex: WaveBackupFormat.hex(nonce),
            size: UInt64(size),
            hashes: hashes
        )
        let signature = try sign(data: Data(signed.utf8), identity: identity)
        let header = "{\"signed\":\(signed),\"signature\":\"\(WaveBackupFormat.hex(signature))\"}"
        let headerData = Data(header.utf8)
        guard headerData.count <= WaveBackupFormat.maxHeader else {
            throw WaveBackupError.backupTooLarge
        }

        // Pass 2: re-encrypt and write (deterministic; ciphertexts match the hashes).
        FileManager.default.createFile(atPath: outputURL.path, contents: nil)
        let output = try FileHandle(forWritingTo: outputURL)
        defer { try? output.close() }
        var prefix = Data()
        prefix.reserveCapacity(12)
        prefix.append(Data(WaveBackupFormat.cipherMagic.utf8))
        withUnsafeBytes(of: UInt32(headerData.count).littleEndian) { prefix.append(contentsOf: $0) }
        output.write(prefix)
        output.write(headerData)
        try readChunks(of: archiveURL, size: size, chunkCount: chunkCount) { index, plain in
            let nonceForChunk = try AES.GCM.Nonce(data: WaveBackupFormat.ivFor(nonce: nonce, index: index))
            let sealed = try AES.GCM.seal(plain, using: key, nonce: nonceForChunk)
            output.write(sealed.ciphertext)
            output.write(sealed.tag)
            progress(0.5 + 0.5 * Double(index + 1) / Double(chunkCount))
        }
        return WaveBackupFormat.sha256Hex(publicKey)
    }

    /**
     * Verifies and decrypts a WAVEBK2 file into `stagingURL`. The ECDSA signature is
     * verified before any decryption happens. Returns the signer's fingerprint.
     * On any failure the staging file is deleted and an error is thrown.
     */
    public static func decryptArchive(
        sourceURL: URL,
        stagingURL: URL,
        password: String,
        progress: (Double) -> Void
    ) throws -> String {
        do {
            let sourceSize = try fileSize(of: sourceURL)
            guard sourceSize > 12, sourceSize <= 20 * 1024 * 1024 * 1024 else {
                throw WaveBackupError.invalidBackup
            }
            var passwordData = try passwordBytes(password)
            defer { passwordData.withUnsafeMutableBytes { $0.initializeMemory(as: UInt8.self, repeating: 0) } }

            let input = try FileHandle(forReadingFrom: sourceURL)
            defer { try? input.close() }
            let prefix = try readExactly(input, count: 12)
            guard String(decoding: prefix.prefix(8), as: UTF8.self) == WaveBackupFormat.cipherMagic else {
                throw WaveBackupError.invalidBackup
            }
            let headerLength = Int(leUInt32(prefix, offset: 8))
            guard headerLength > 0, headerLength <= WaveBackupFormat.maxHeader else {
                throw WaveBackupError.invalidBackup
            }
            let headerData = try readExactly(input, count: headerLength)
            guard let header = try? JSONSerialization.jsonObject(with: headerData) as? [String: Any],
                  let signed = header["signed"] as? [String: Any] else {
                throw WaveBackupError.invalidBackup
            }
            guard WaveBackupFormat.intValue(signed["version"]) == 2 else {
                throw WaveBackupError.unsupportedVersion
            }
            guard let size = WaveBackupFormat.int64Value(signed["size"]),
                  size >= 1, size <= Int64(WaveBackupFormat.maxChunks) * Int64(WaveBackupFormat.chunk) else {
                throw WaveBackupError.invalidBackup
            }
            guard let publicKeyHex = WaveBackupFormat.stringValue(signed["publicKey"]),
                  let saltHex = WaveBackupFormat.stringValue(signed["salt"]),
                  let nonceHex = WaveBackupFormat.stringValue(signed["nonce"]),
                  let signatureHex = WaveBackupFormat.stringValue(header["signature"]),
                  WaveBackupFormat.isHex(publicKeyHex, length: 65),
                  WaveBackupFormat.isHex(saltHex, length: 16),
                  WaveBackupFormat.isHex(nonceHex, length: 8),
                  WaveBackupFormat.isHex(signatureHex, length: 64) else {
                throw WaveBackupError.invalidBackup
            }
            let chunkCount = Int((size + Int64(WaveBackupFormat.chunk) - 1) / Int64(WaveBackupFormat.chunk))
            guard let hashesValue = signed["hashes"] as? [Any], hashesValue.count == chunkCount else {
                throw WaveBackupError.invalidBackup
            }
            var hashes: [String] = []
            hashes.reserveCapacity(chunkCount)
            for value in hashesValue {
                guard let hash = WaveBackupFormat.stringValue(value), WaveBackupFormat.isHex(hash, length: 32) else {
                    throw WaveBackupError.invalidBackup
                }
                hashes.append(hash)
            }
            let publicKey = try WaveBackupFormat.unhex(publicKeyHex, length: 65)
            guard publicKey.first == 0x04 else {
                throw WaveBackupError.invalidBackup
            }
            let canonical = WaveBackupFormat.canonicalSigned(
                publicKeyHex: publicKeyHex,
                saltHex: saltHex,
                nonceHex: nonceHex,
                size: UInt64(size),
                hashes: hashes
            )
            if !(try verify(publicKeyBytes: publicKey, data: Data(canonical.utf8), signature: try WaveBackupFormat.unhex(signatureHex, length: 64))) {
                throw WaveBackupError.invalidSignature
            }
            if sourceSize != 12 + Int64(headerLength) + size + Int64(chunkCount) * 16 {
                throw WaveBackupError.corruptBackup
            }
            let salt = try WaveBackupFormat.unhex(saltHex, length: 16)
            let nonce = try WaveBackupFormat.unhex(nonceHex, length: 8)
            var keyData = WaveBackupFormat.pbkdf2HmacSHA256(password: passwordData, salt: salt, iterations: WaveBackupFormat.iterations, bytes: 32)
            defer { keyData.withUnsafeMutableBytes { $0.initializeMemory(as: UInt8.self, repeating: 0) } }
            let key = SymmetricKey(data: keyData)

            FileManager.default.createFile(atPath: stagingURL.path, contents: nil)
            let output = try FileHandle(forWritingTo: stagingURL)
            defer { try? output.close() }
            var remaining = size
            for index in 0 ..< chunkCount {
                let plainLength = Int(min(Int64(WaveBackupFormat.chunk), remaining))
                let ciphertext = try readExactly(input, count: plainLength + 16)
                if WaveBackupFormat.sha256Hex(ciphertext) != hashes[index] {
                    throw WaveBackupError.corruptBackup
                }
                let nonceValue = try AES.GCM.Nonce(data: WaveBackupFormat.ivFor(nonce: nonce, index: index))
                let box: AES.GCM.SealedBox
                do {
                    box = try AES.GCM.SealedBox(nonce: nonceValue, ciphertext: Data(ciphertext.prefix(plainLength)), tag: Data(ciphertext.suffix(16)))
                } catch {
                    throw WaveBackupError.corruptBackup
                }
                let plain: Data
                do {
                    plain = try AES.GCM.open(box, using: key)
                } catch {
                    throw WaveBackupError.incorrectPassword
                }
                output.write(plain)
                remaining -= Int64(plainLength)
                progress(Double(size - remaining) / Double(size))
            }
            if let trailing = try input.read(upToCount: 1), !trailing.isEmpty {
                throw WaveBackupError.corruptBackup
            }
            return WaveBackupFormat.sha256Hex(publicKey)
        } catch {
            try? FileManager.default.removeItem(at: stagingURL)
            throw error
        }
    }

    // MARK: - Primitives

    public static func sign(data: Data, identity: BackupIdentity) throws -> Data {
        let key = try identity.privateKey()
        let signature = try key.signature(for: data)
        return signature.rawRepresentation
    }

    public static func verify(publicKeyBytes: Data, data: Data, signature: Data) throws -> Bool {
        let key = try P256.Signing.PublicKey(x963Representation: publicKeyBytes)
        let value = try P256.Signing.ECDSASignature(rawRepresentation: signature)
        return key.isValidSignature(value, for: data)
    }

    static func passwordBytes(_ password: String) throws -> Data {
        let bytes = Data(password.utf8)
        guard !bytes.isEmpty, bytes.count <= 1024 else {
            throw WaveBackupError.invalidPassword
        }
        return bytes
    }

    static func fileSize(of url: URL) throws -> Int64 {
        let attributes = try FileManager.default.attributesOfItem(atPath: url.path)
        return (attributes[.size] as? NSNumber)?.int64Value ?? -1
    }

    static func leUInt32(_ data: Data, offset: Int) -> UInt32 {
        UInt32(data[offset]) |
            (UInt32(data[offset + 1]) << 8) |
            (UInt32(data[offset + 2]) << 16) |
            (UInt32(data[offset + 3]) << 24)
    }

    static func readExactly(_ handle: FileHandle, count: Int) throws -> Data {
        var data = Data()
        data.reserveCapacity(count)
        while data.count < count {
            guard let piece = try handle.read(upToCount: count - data.count), !piece.isEmpty else {
                throw WaveBackupError.invalidBackup
            }
            data.append(piece)
        }
        return data
    }

    static func readChunks(
        of archiveURL: URL,
        size: Int64,
        chunkCount: Int,
        body: (Int, Data) throws -> Void
    ) throws {
        let input = try FileHandle(forReadingFrom: archiveURL)
        defer { try? input.close() }
        var remaining = size
        for index in 0 ..< chunkCount {
            let plainLength = Int(min(Int64(WaveBackupFormat.chunk), remaining))
            let plain = try readExactly(input, count: plainLength)
            try body(index, plain)
            remaining -= Int64(plainLength)
        }
    }
}
