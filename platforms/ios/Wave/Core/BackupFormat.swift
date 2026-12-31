import Foundation
import CryptoKit

/**
 * Pure, test-covered pieces of the Wave backup container.
 *
 * WAVEBK2 wraps a WAVEBK1 archive ("WAVEBK1\n" + little-endian uint32 manifest length +
 * manifest JSON + concatenated audio) in AES-256-GCM chunks keyed by PBKDF2-HMAC-SHA256.
 * The JSON {"signed":…,"signature":…} header is authenticated with ECDSA P-256/SHA-256
 * over the exact canonical bytes produced by `canonicalSigned`. Byte layout, IVs,
 * PBKDF2 iteration count and hashing of the *ciphertext* all match the web app in
 * src/data/backup/secure.ts and the Windows (WaveBackup.cs) and Android
 * (BackupCrypto.kt) implementations. Settings, linked devices, folder locations and
 * the backup signing key are never part of an export.
 */
public enum WaveBackupFormat {
    public static let cipherMagic = "WAVEBK2\n"
    public static let archiveMagic = "WAVEBK1\n"
    public static let chunk = 1024 * 1024
    public static let maxChunks = 16384
    public static let iterations = 600_000
    public static let maxHeader = 2 * 1024 * 1024
    public static let maxArchiveManifest = 32 * 1024 * 1024
    public static let maxAudio = 200 * 1024 * 1024
    public static let maxRecords = 100_000

    public static func hex(_ data: Data) -> String {
        var out = String()
        out.reserveCapacity(data.count * 2)
        for byte in data {
            out.append(hexDigit(Int(byte >> 4)))
            out.append(hexDigit(Int(byte & 0x0f)))
        }
        return out
    }

    static func hexDigit(_ value: Int) -> String {
        switch value {
        case 0 ... 9: return String(value)
        case 10 ... 15:
            guard let scalar = UnicodeScalar(UInt32(97 + value - 10)) else { return "0" }
            return String(scalar)
        default: return "0"
        }
    }

    /** Strict lowercase hex decode; rejects anything else (as the web importer does). */
    public static func unhex(_ value: String, length: Int) throws -> Data {
        guard value.count == length * 2 else { throw WaveBackupError.invalidBackup }
        var out = Data(count: length)
        var index = value.startIndex
        for byteIndex in 0 ..< length {
            let high = try hexValue(value[index])
            let lowIndex = value.index(after: index)
            let low = try hexValue(value[lowIndex])
            out[byteIndex] = UInt8((high << 4) | low)
            index = value.index(after: lowIndex)
        }
        return out
    }

    static func hexValue(_ char: Character) throws -> Int {
        guard let scalar = char.unicodeScalars.first, char.unicodeScalars.count == 1 else {
            throw WaveBackupError.invalidBackup
        }
        switch scalar.value {
        case 48 ... 57: return Int(scalar.value - 48)   // 0-9
        case 97 ... 102: return Int(scalar.value - 97) + 10 // a-f
        default: throw WaveBackupError.invalidBackup
        }
    }

    public static func isHex(_ value: String?, length: Int) -> Bool {
        guard let value, value.count == length * 2 else { return false }
        return value.allSatisfy { ("0" ... "9").contains(String($0)) || ("a" ... "f").contains(String($0)) }
    }

    public static func sha256(_ data: Data) -> Data {
        Data(SHA256.hash(data: data))
    }

    public static func sha256Hex(_ data: Data) -> String {
        hex(sha256(data))
    }

    /**
     * Exact byte string the ECDSA signature covers. Field order is part of the format:
     * version, publicKey, salt, nonce, size, hashes. No whitespace anywhere.
     */
    public static func canonicalSigned(publicKeyHex: String, saltHex: String, nonceHex: String, size: UInt64, hashes: [String]) -> String {
        let joined = hashes.map { "\"\($0)\"" }.joined(separator: ",")
        return "{\"version\":2,\"publicKey\":\"\(publicKeyHex)\",\"salt\":\"\(saltHex)\",\"nonce\":\"\(nonceHex)\",\"size\":\(size),\"hashes\":[\(joined)]}"
    }

    public static func ivFor(nonce: Data, index: Int) -> Data {
        precondition(nonce.count == 8)
        var iv = Data(count: 12)
        iv.replaceSubrange(0 ..< 8, with: nonce)
        let value = UInt32(truncatingIfNeeded: index)
        iv[8] = UInt8((value >> 24) & 0xff)
        iv[9] = UInt8((value >> 16) & 0xff)
        iv[10] = UInt8((value >> 8) & 0xff)
        iv[11] = UInt8(value & 0xff)
        return iv
    }

    /**
     * PBKDF2-HMAC-SHA256 derived on top of CryptoKit's HMAC so the result is
     * byte-for-byte identical on every runtime.
     */
    public static func pbkdf2HmacSHA256(password: Data, salt: Data, iterations: Int, bytes: Int) -> Data {
        precondition(iterations >= 1 && bytes >= 1)
        let key = SymmetricKey(data: password)
        var derived = Data(count: bytes)
        var offset = 0
        var blockIndex: UInt32 = 1
        while offset < bytes {
            var block = Data()
            block.reserveCapacity(salt.count + 4)
            block.append(salt)
            withUnsafeBytes(of: blockIndex.bigEndian) { block.append(contentsOf: $0) }
            var u = Data(HMAC<SHA256>.authenticationCode(for: block, using: key))
            var t = u
            for _ in 1 ..< iterations {
                u = Data(HMAC<SHA256>.authenticationCode(for: u, using: key))
                for i in t.indices { t[i] = t[i] ^ u[i] }
            }
            let take = min(t.count, bytes - offset)
            derived.replaceSubrange(offset ..< offset + take, with: t.prefix(take))
            offset += take
            blockIndex += 1
        }
        return derived
    }

    /** Same normalized key as the Windows and Android restores: lowercase alphanumeric plus a 3-second duration bucket. */
    public static func duplicateKey(title: String, artist: String, duration: Double) -> String {
        func key(_ value: String) -> String {
            String(value.lowercased().filter { $0.isLetter || $0.isNumber })
        }
        let t = key(title)
        if t.count < 2 { return "" }
        return "\(key(artist))|\(t)|\(Int64((duration / 3.0).rounded()))"
    }

    /** Ids may only contain letters, digits, '-', '_' and '.', and stay short enough for file names. */
    public static func safeId(_ value: String) -> String {
        if value.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty { return "" }
        var builder = String()
        builder.reserveCapacity(value.count)
        for char in value {
            if char.isLetter || char.isNumber || char == "-" || char == "_" || char == "." {
                builder.append(char)
            }
            if builder.count > 64 { return "" }
        }
        return builder
    }

    /** Tolerant decode of the web/native volumeFix object; nil when the record is unusable. */
    public static func parseVolumeFix(_ object: [String: Any]?) -> VolumeFix? {
        guard let object else { return nil }
        guard let gain = doubleValue(object["gain"]), gain.isFinite else { return nil }
        var fix = VolumeFix(
            gain: gain,
            rmsDb: doubleValue(object["rmsDb"]) ?? 0.0,
            peakDb: doubleValue(object["peakDb"]) ?? 0.0,
            lufs: doubleValue(object["lufs"]) ?? -70.0,
            applied: boolValue(object["applied"]) ?? false,
            limiterAssisted: boolValue(object["limiterAssisted"]) ?? false,
            action: stringValue(object["action"]) ?? "balanced",
            algorithmVersion: intValue(object["algorithmVersion"]) ?? 1,
            measuredAt: int64Value(object["measuredAt"]) ?? 0
        )
        if let sections = object["sections"] as? [Any] {
            let parsed = sections.compactMap { element -> VolumeFixSection? in
                guard let section = element as? [String: Any],
                      let start = doubleValue(section["start"]), start.isFinite,
                      let end = doubleValue(section["end"]), end.isFinite,
                      let gain = doubleValue(section["gain"]), gain.isFinite,
                      end > start
                else { return nil }
                return VolumeFixSection(start: start, end: end, gain: gain)
            }
            if !parsed.isEmpty { fix.sections = parsed }
        }
        return fix
    }

    public static func volumeFixObject(_ fix: VolumeFix) -> [String: Any] {
        var object: [String: Any] = [
            "gain": fix.gain,
            "rmsDb": fix.rmsDb,
            "peakDb": fix.peakDb,
            "lufs": fix.lufs,
            "applied": fix.applied,
            "limiterAssisted": fix.limiterAssisted,
            "action": fix.action,
            "algorithmVersion": fix.algorithmVersion,
            "measuredAt": fix.measuredAt,
        ]
        if let sections = fix.sections {
            object["sections"] = sections.map { ["start": $0.start, "end": $0.end, "gain": $0.gain] }
        }
        return object
    }

    // JSON value accessors shared by the archive parser.
    public static func stringValue(_ value: Any?) -> String? {
        if let string = value as? String { return string }
        if let number = value as? NSNumber { return number.stringValue }
        return nil
    }

    public static func doubleValue(_ value: Any?) -> Double? {
        if let number = value as? NSNumber { return number.doubleValue }
        if let string = value as? String, let parsed = Double(string) { return parsed }
        return nil
    }

    public static func int64Value(_ value: Any?) -> Int64? {
        if let number = value as? NSNumber { return number.int64Value }
        if let string = value as? String, let parsed = Int64(string) { return parsed }
        return nil
    }

    public static func intValue(_ value: Any?) -> Int? {
        if let number = value as? NSNumber { return number.intValue }
        if let string = value as? String, let parsed = Int(string) { return parsed }
        return nil
    }

    public static func boolValue(_ value: Any?) -> Bool? {
        if let bool = value as? Bool { return bool }
        if let number = value as? NSNumber { return number.boolValue }
        if let string = value as? String {
            switch string.lowercased() {
            case "true": return true
            case "false": return false
            default: return nil
            }
        }
        return nil
    }
}

public enum WaveBackupError: Error, LocalizedError, Equatable {
    case invalidBackup
    case unsupportedVersion
    case invalidSignature
    case corruptBackup
    case incorrectPassword
    case backupTooLarge
    case invalidPassword
    case libraryNotEmpty
    case unsupportedRecords(Int)

    public var errorDescription: String? {
        switch self {
        case .invalidBackup: return "Not a Wave backup"
        case .unsupportedVersion: return "Unsupported backup version"
        case .invalidSignature: return "Invalid signature"
        case .corruptBackup: return "Corrupt backup"
        case .incorrectPassword: return "Incorrect password or corrupt backup"
        case .backupTooLarge: return "Backup too large"
        case .invalidPassword: return "Invalid password"
        case .libraryNotEmpty: return "Library not empty"
        case let .unsupportedRecords(count): return "Unsupported records: \(count)"
        }
    }
}
