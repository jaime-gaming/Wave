using System.Globalization;
using System.Numerics;
using System.Security.Cryptography;
using System.Text;

namespace Wave.Windows;

/// <summary>
/// wave-sync-v2 protocol core for Windows, byte-for-byte compatible with the
/// web (src/sync/pairing.ts), Android (PairingCrypto.kt / PairingCode.kt) and
/// iOS (WaveSync.swift) implementations. This file deliberately has no WPF
/// dependency so the contract runner can link it.
///
/// Fixed conformance vector pinned in Wave.Contracts.Tests, web and iOS.
/// Do not change the protocol silently: a failing vector means the build is
/// not wire-compatible with paired devices.
/// </summary>
public static class WaveSync
{
    public const string ProtocolInfo = "wave-sync-v2 aes-gcm";
    private const string SasInfo = "wave-sync-v2 sas";
    public const int NonceBytes = 16;
    public const int IvBytes = 12;
    public const int TagBytes = 16;
    public const int MaxFrameBytes = 96 * 1024;

    // P-256 prime field and curve coefficients (NIST FIPS 186-4, section D.1.2.3).
    private static readonly BigInteger P256Prime = new(Convert.FromHexString("FFFFFFFF00000001000000000000000000000000FFFFFFFFFFFFFFFFFFFFFFFF"), isUnsigned: true, isBigEndian: true);
    private static readonly BigInteger P256B = new(Convert.FromHexString("5AC635D8AA3A93E7B3EBBD55769886BC651D06B0CC53B0F63BCE3C3E27D2604B"), isUnsigned: true, isBigEndian: true);

    public sealed class SyncIdentity
    {
        public string DeviceId { get; }
        private readonly ECDiffieHellman _key;

        private SyncIdentity(string deviceId, ECDiffieHellman key)
        {
            DeviceId = deviceId;
            _key = key;
        }

        internal ECDiffieHellman Key => _key;

        public static SyncIdentity Create(string? deviceId = null)
        {
            var bytes = RandomNumberGenerator.GetBytes(12);
            return new SyncIdentity(deviceId ?? ToBase64Url(bytes), ECDiffieHellman.Create(ECCurve.NamedCurves.nistP256));
        }

        public static SyncIdentity ImportPrivateKey(byte[] privateKey, string deviceId)
        {
            if (privateKey is null) throw new ArgumentNullException(nameof(privateKey));
            if (privateKey.Length != 32) throw new ArgumentException("P-256 private keys are 32 bytes.", nameof(privateKey));
            if (string.IsNullOrWhiteSpace(deviceId)) throw new ArgumentException("A device identifier is required.", nameof(deviceId));
            var scalar = new BigInteger(privateKey, isUnsigned: true, isBigEndian: true);
            if (scalar.Sign <= 0 || scalar >= P256Order)
                throw new ArgumentException("The private key scalar is outside the P-256 range.", nameof(privateKey));
            var ecdh = ECDiffieHellman.Create(new ECParameters
            {
                Curve = ECCurve.NamedCurves.nistP256,
                D = privateKey.AsSpan().ToArray(),
                Q = PublicPointForScalar(scalar),
            });
            return new SyncIdentity(deviceId, ecdh);
        }
    }

    private static readonly BigInteger P256Order = new(Convert.FromHexString("FFFFFFFF00000000FFFFFFFFFFFFFFFFBCE6FAADA7179E84F3B9CAC2FC632551"), isUnsigned: true, isBigEndian: true);
    private static readonly BigInteger P256GeneratorX = new(Convert.FromHexString("6B17D1F2E12C4247F8BCE6E563A440F277037D812DEB33A0F4A13945D898C296"), isUnsigned: true, isBigEndian: true);
    private static readonly BigInteger P256GeneratorY = new(Convert.FromHexString("4FE342E2FE1A7F9B8EE7EB4A7C0F9E162BCE33576B315ECECBB6406837BF51F5"), isUnsigned: true, isBigEndian: true);

    private static BigInteger ModInverse(BigInteger value, BigInteger modulus) =>
        BigInteger.ModPow((value % modulus + modulus) % modulus, modulus - 2, modulus);

    private static (BigInteger x, BigInteger y, bool infinity) PointDouble(BigInteger x, BigInteger y)
    {
        if (y.IsZero) return (BigInteger.Zero, BigInteger.Zero, true);
        // a = -3 for P-256: s = (3x^2 - 3) / 2y (mod p)
        var s = (3 * BigInteger.ModPow(x, 2, P256Prime) - 3) * ModInverse(2 * y, P256Prime) % P256Prime;
        s = (s % P256Prime + P256Prime) % P256Prime;
        var rx = (BigInteger.ModPow(s, 2, P256Prime) - 2 * x) % P256Prime;
        rx = (rx % P256Prime + P256Prime) % P256Prime;
        var ry = (s * (x - rx) - y) % P256Prime;
        ry = (ry % P256Prime + P256Prime) % P256Prime;
        return (rx, ry, false);
    }

    private static (BigInteger x, BigInteger y, bool infinity) PointAdd(BigInteger x1, BigInteger y1, BigInteger x2, BigInteger y2)
    {
        if (x1 == x2 && y1 == y2) return PointDouble(x1, y1);
        var s = (y2 - y1) * ModInverse(x2 - x1, P256Prime) % P256Prime;
        s = (s % P256Prime + P256Prime) % P256Prime;
        var rx = (BigInteger.ModPow(s, 2, P256Prime) - x1 - x2) % P256Prime;
        rx = (rx % P256Prime + P256Prime) % P256Prime;
        var ry = (s * (x1 - rx) - y1) % P256Prime;
        ry = (ry % P256Prime + P256Prime) % P256Prime;
        return (rx, ry, false);
    }

    private static ECPoint PublicPointForScalar(BigInteger scalar)
    {
        BigInteger rx = P256GeneratorX, ry = P256GeneratorY;
        var infinity = true;
        var bits = scalar.ToByteArray(isUnsigned: true, isBigEndian: true);
        foreach (var b in bits)
        {
            for (var bit = 7; bit >= 0; bit--)
            {
                if (!infinity)
                {
                    (rx, ry, _) = PointDouble(rx, ry);
                }
                if (((b >> bit) & 1) == 1)
                {
                    if (infinity)
                    {
                        rx = P256GeneratorX;
                        ry = P256GeneratorY;
                        infinity = false;
                    }
                    else
                    {
                        (rx, ry, _) = PointAdd(rx, ry, P256GeneratorX, P256GeneratorY);
                    }
                }
            }
        }
        return new ECPoint
        {
            X = BigIntegerToFixed(rx, 32),
            Y = BigIntegerToFixed(ry, 32),
        };
    }

    private static byte[] BigIntegerToFixed(BigInteger value, int length)
    {
        var raw = value.ToByteArray(isUnsigned: true, isBigEndian: true);
        if (raw.Length == length) return raw;
        var fixedBytes = new byte[length];
        raw.CopyTo(fixedBytes, length - raw.Length);
        return fixedBytes;
    }

    public static byte[] PublicKeyBytes(SyncIdentity identity)
    {
        if (identity is null) throw new ArgumentNullException(nameof(identity));
        var parameters = identity.Key.ExportParameters(includePrivateParameters: false);
        var result = new byte[65];
        result[0] = 0x04;
        CopyPadded(parameters.Q.X!, 1, 32, result);
        CopyPadded(parameters.Q.Y!, 33, 32, result);
        return result;
    }

    public static void ValidatePeerPublicKey(byte[] publicKey)
    {
        if (publicKey is null) throw new ArgumentNullException(nameof(publicKey));
        if (publicKey.Length != 65 || publicKey[0] != 0x04)
            throw new ArgumentException("A peer public key is a 65-byte uncompressed P-256 point starting with 0x04.", nameof(publicKey));
        var x = new BigInteger(publicKey.AsSpan(1, 32), isUnsigned: true, isBigEndian: true);
        var y = new BigInteger(publicKey.AsSpan(33, 32), isUnsigned: true, isBigEndian: true);
        if (x.Sign <= 0 || y.Sign <= 0 || x >= P256Prime || y >= P256Prime)
            throw new ArgumentException("The peer public key is outside the P-256 field.", nameof(publicKey));
        // y^2 ≡ x^3 - 3x + b (mod p); P-256 has a = -3.
        var left = BigInteger.ModPow(y, 2, P256Prime);
        var right = (BigInteger.ModPow(x, 3, P256Prime) - 3 * x + P256B) % P256Prime;
        if (right.Sign < 0) right += P256Prime;
        if (left != right)
            throw new ArgumentException("The peer public key is not on the P-256 curve.", nameof(publicKey));
    }

    private static byte[] Ordered(byte[] a, byte[] b)
    {
        for (var index = 0; index < Math.Min(a.Length, b.Length); index++)
        {
            if (a[index] != b[index]) return a[index] < b[index] ? [.. a, .. b] : [.. b, .. a];
        }
        return [.. a, .. b];
    }

    private static byte[] Concat(params byte[][] parts)
    {
        var total = 0;
        foreach (var part in parts) total += part.Length;
        var output = new byte[total];
        var offset = 0;
        foreach (var part in parts)
        {
            part.CopyTo(output, offset);
            offset += part.Length;
        }
        return output;
    }

    private static ECDiffieHellman ImportPeerPublicKey(byte[] publicKey)
    {
        ValidatePeerPublicKey(publicKey);
        var parameters = new ECParameters
        {
            Curve = ECCurve.NamedCurves.nistP256,
            Q = new ECPoint
            {
                X = publicKey.AsSpan(1, 32).ToArray(),
                Y = publicKey.AsSpan(33, 32).ToArray(),
            },
        };
        return ECDiffieHellman.Create(parameters);
    }

    private static void CopyPadded(byte[] source, int offset, int length, byte[] destination)
    {
        var start = source.Length >= length ? source.Length - length : 0;
        var copy = source.Length >= length ? length : source.Length;
        Array.Copy(source, start, destination, offset + (length - copy), copy);
    }

    public static byte[] DeriveSessionKey(SyncIdentity identity, byte[] peerPublicKey, byte[] localNonce, byte[] peerNonce)
    {
        if (identity is null) throw new ArgumentNullException(nameof(identity));
        ValidatePeerPublicKey(peerPublicKey);
        if (localNonce is null) throw new ArgumentNullException(nameof(localNonce));
        if (peerNonce is null) throw new ArgumentNullException(nameof(peerNonce));
        if (localNonce.Length != NonceBytes || peerNonce.Length != NonceBytes)
            throw new ArgumentException("Session nonces must be exactly 16 bytes.", nameof(localNonce));
        var localPublic = PublicKeyBytes(identity);
        if (localPublic.AsSpan().SequenceEqual(peerPublicKey))
            throw new ArgumentException("The peer public key must differ from the local key.", nameof(peerPublicKey));
        using var peer = ImportPeerPublicKey(peerPublicKey);
        var shared = identity.Key.DeriveRawSecretAgreement(peer.PublicKey);
        try
        {
            var salt = Ordered(Concat(localPublic, localNonce), Concat(peerPublicKey, peerNonce));
            return HKDF.DeriveKey(HashAlgorithmName.SHA256, shared, 32, salt, Encoding.UTF8.GetBytes(ProtocolInfo));
        }
        finally
        {
            CryptographicOperations.ZeroMemory(shared);
        }
    }

    public static string SafetyCode(byte[] localPublicKey, byte[] peerPublicKey)
    {
        ValidatePeerPublicKey(localPublicKey);
        ValidatePeerPublicKey(peerPublicKey);
        if (localPublicKey.AsSpan().SequenceEqual(peerPublicKey))
            throw new ArgumentException("Safety codes require two distinct public keys.", nameof(peerPublicKey));
        var digest = SHA256.HashData(Concat(Encoding.UTF8.GetBytes(SasInfo), Ordered(localPublicKey, peerPublicKey)));
        var value = ((digest[0] << 16) | (digest[1] << 8) | digest[2]) % 1_000_000;
        return value.ToString("D6", CultureInfo.InvariantCulture);
    }

    public readonly struct SealedFrame
    {
        public byte[] Iv { get; }
        public byte[] Data { get; }

        public SealedFrame(byte[] iv, byte[] data)
        {
            Iv = iv;
            Data = data;
        }
    }

    public static SealedFrame Seal(byte[] key, byte[] plaintext, string context)
    {
        if (key is null) throw new ArgumentNullException(nameof(key));
        if (key.Length != 32) throw new ArgumentException("The AES-256 session key must be 32 bytes.", nameof(key));
        if (plaintext is null) throw new ArgumentNullException(nameof(plaintext));
        var iv = RandomNumberGenerator.GetBytes(IvBytes);
        var ciphertext = new byte[plaintext.Length];
        var tag = new byte[TagBytes];
        using (var aes = new AesGcm(key, TagBytes))
        {
            aes.Encrypt(iv, plaintext, ciphertext, tag, AssociatedData(context));
        }
        return new SealedFrame(iv, Concat(ciphertext, tag));
    }

    public static byte[]? Open(byte[] key, SealedFrame frame, string context)
    {
        if (key is null) throw new ArgumentNullException(nameof(key));
        if (key.Length != 32) throw new ArgumentException("The AES-256 session key must be 32 bytes.", nameof(key));
        if (frame.Iv is null || frame.Data is null) return null;
        if (frame.Iv.Length != IvBytes || frame.Data.Length < TagBytes) return null;
        var ciphertext = frame.Data[..^TagBytes];
        var tag = frame.Data[^TagBytes..];
        var plaintext = new byte[ciphertext.Length];
        try
        {
            using var aes = new AesGcm(key, TagBytes);
            aes.Decrypt(frame.Iv, ciphertext, tag, plaintext, AssociatedData(context));
            return plaintext;
        }
        catch (CryptographicException)
        {
            return null;
        }
    }

    private static byte[] AssociatedData(string context) =>
        Encoding.UTF8.GetBytes($"{ProtocolInfo}:{context}");

    private static string ToBase64Url(byte[] bytes) =>
        Convert.ToBase64String(bytes).Replace('+', '-').Replace('/', '_').TrimEnd('=');
}
