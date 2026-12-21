using System.Buffers.Binary;
using System.Globalization;
using System.IO;
using System.Linq;
using System.Security.Cryptography;
using System.Text;
using System.Text.Json;

namespace Wave.Windows;






public static class WaveBackup
{
    private const int ChunkBytes = 1024 * 1024;
    private const int MaxChunks = 16384;
    private const int MaxHeader = 2 * 1024 * 1024;
    private const int Iterations = 600_000;
    private static readonly byte[] Magic = Encoding.ASCII.GetBytes("WAVEBK2\n");

    public static string Decrypt(Stream source, Stream staging, string password)
    {
        ArgumentNullException.ThrowIfNull(source);
        ArgumentNullException.ThrowIfNull(staging);
        ArgumentNullException.ThrowIfNull(password);
        if (!source.CanRead || !staging.CanWrite) throw new InvalidDataException("Invalid stream");
        var passwordBytes = Encoding.UTF8.GetBytes(password);
        if (passwordBytes.Length is 0 or > 1024) throw new InvalidDataException("Invalid password");
        byte[] key = Array.Empty<byte>();
        try
        {
            Span<byte> prefix = stackalloc byte[12];
            source.ReadExactly(prefix);
            if (!prefix[..8].SequenceEqual(Magic)) throw new InvalidDataException("Invalid backup");
            uint headerLength = BinaryPrimitives.ReadUInt32LittleEndian(prefix[8..]);
            if (headerLength == 0 || headerLength > MaxHeader) throw new InvalidDataException("Invalid backup header");
            byte[] headerBytes = new byte[checked((int)headerLength)];
            source.ReadExactly(headerBytes);
            using var json = JsonDocument.Parse(headerBytes, new JsonDocumentOptions { MaxDepth = 8 });
            var root = json.RootElement;
            var signed = root.GetProperty("signed");
            if (signed.GetProperty("version").GetInt32() != 2) throw new InvalidDataException("Unsupported backup");
            string publicHex = signed.GetProperty("publicKey").GetString()!;
            string saltHex = signed.GetProperty("salt").GetString()!;
            string nonceHex = signed.GetProperty("nonce").GetString()!;
            byte[] publicKey = ReadHex(publicHex, 65);
            byte[] salt = ReadHex(saltHex, 16);
            byte[] nonce = ReadHex(nonceHex, 8);
            byte[] signature = ReadHex(root.GetProperty("signature").GetString()!, 64);
            if (publicKey[0] != 4) throw new InvalidDataException("Invalid public key");
            long size = signed.GetProperty("size").GetInt64();
            if (size < 1 || size > (long)ChunkBytes * MaxChunks) throw new InvalidDataException("Invalid size");
            var hashesJson = signed.GetProperty("hashes");
            int chunkCount = checked((int)((size + ChunkBytes - 1) / ChunkBytes));
            if (hashesJson.ValueKind != JsonValueKind.Array || hashesJson.GetArrayLength() != chunkCount)
                throw new InvalidDataException("Invalid chunk list");
            var hashes = new string[chunkCount];
            int hashIndex = 0;
            foreach (var item in hashesJson.EnumerateArray())
            {
                string hash = item.GetString()!;
                _ = ReadHex(hash, 32);
                hashes[hashIndex++] = hash;
            }


            var properties = signed.EnumerateObject().Select(p => p.Name).ToArray();
            if (!properties.SequenceEqual(new[] { "version", "publicKey", "salt", "nonce", "size", "hashes" }))
                throw new InvalidDataException("Unsupported signed header");
            string canonical = CanonicalSigned(publicHex, saltHex, nonceHex, size, hashes);
            using var signer = ECDsa.Create(new ECParameters {
                Curve = ECCurve.NamedCurves.nistP256,
                Q = new ECPoint { X = publicKey[1..33], Y = publicKey[33..65] }
            });
            if (!signer.VerifyData(Encoding.UTF8.GetBytes(canonical), signature, HashAlgorithmName.SHA256, DSASignatureFormat.IeeeP1363FixedFieldConcatenation))
                throw new InvalidDataException("Invalid signature");
            key = Rfc2898DeriveBytes.Pbkdf2(passwordBytes, salt, Iterations, HashAlgorithmName.SHA256, 32);
            using var aes = new AesGcm(key, 16);
            long remaining = size;
            for (int index = 0; index < chunkCount; index++)
            {
                int plainLength = (int)Math.Min(ChunkBytes, remaining);
                byte[] ciphertext = new byte[plainLength + 16];
                source.ReadExactly(ciphertext);
                byte[] expected = ReadHex(hashes[index], 32);
                if (!CryptographicOperations.FixedTimeEquals(SHA256.HashData(ciphertext), expected))
                    throw new InvalidDataException("Corrupt backup");
                byte[] iv = new byte[12];
                nonce.CopyTo(iv, 0);
                BinaryPrimitives.WriteUInt32BigEndian(iv.AsSpan(8), (uint)index);
                byte[] plain = new byte[plainLength];
                try { aes.Decrypt(iv, ciphertext.AsSpan(0, plainLength), ciphertext.AsSpan(plainLength, 16), plain); }
                catch (CryptographicException ex) { throw new InvalidDataException("Incorrect password or corrupt backup", ex); }
                staging.Write(plain);
                CryptographicOperations.ZeroMemory(plain);
                remaining -= plainLength;
            }
            if (source.ReadByte() != -1) throw new InvalidDataException("Trailing backup bytes");
            return Convert.ToHexStringLower(SHA256.HashData(publicKey));
        }
        catch (Exception ex) when (ex is EndOfStreamException or JsonException or KeyNotFoundException or FormatException or InvalidOperationException or CryptographicException or OverflowException)
        {
            throw new InvalidDataException("Invalid backup", ex);
        }
        finally
        {
            CryptographicOperations.ZeroMemory(passwordBytes);
            CryptographicOperations.ZeroMemory(key);
        }
    }

    internal static string CanonicalSigned(string publicHex, string saltHex, string nonceHex, long size, IReadOnlyList<string> hashes) =>
        "{\"version\":2,\"publicKey\":\"" + publicHex + "\",\"salt\":\"" + saltHex +
        "\",\"nonce\":\"" + nonceHex + "\",\"size\":" + size.ToString(CultureInfo.InvariantCulture) +
        ",\"hashes\":[" + string.Join(",", hashes.Select(h => "\"" + h + "\"")) + "]}";

    internal static byte[] IvFor(byte[] nonce, int index)
    {
        byte[] iv = new byte[12];
        nonce.CopyTo(iv, 0);
        BinaryPrimitives.WriteUInt32BigEndian(iv.AsSpan(8), (uint)index);
        return iv;
    }

    /// <summary>
    /// Loads the per-device backup identity or creates one. The private key signs new exports so the
    /// fingerprint stays stable for this device; the public half is all a backup reveals.
    /// </summary>
    public static (ECDsa Key, byte[] PublicKey) LoadOrCreateIdentity(string folder)
    {
        ArgumentNullException.ThrowIfNull(folder);
        string path = Path.Combine(folder, "backup-identity.json");
        if (File.Exists(path))
        {
            using var document = JsonDocument.Parse(File.ReadAllText(path), new JsonDocumentOptions { MaxDepth = 4 });
            var root = document.RootElement;
            byte[] privateKey = Convert.FromBase64String(root.GetProperty("privateKey").GetString()!);
            byte[] publicKey = Convert.FromBase64String(root.GetProperty("publicKey").GetString()!);
            if (publicKey.Length != 65 || publicKey[0] != 4 || privateKey.Length != 32)
                throw new InvalidDataException("Invalid backup identity");
            var loaded = ECDsa.Create();
            loaded.ImportECParameters(new ECParameters
            {
                Curve = ECCurve.NamedCurves.nistP256,
                Q = new ECPoint { X = publicKey[1..33], Y = publicKey[33..65] },
                D = privateKey,
            });
            return (loaded, publicKey);
        }
        var creator = ECDsa.Create(ECCurve.NamedCurves.nistP256);
        var parameters = creator.ExportParameters(true);
        byte[] d = parameters.D!;
        byte[] createdPublic = new byte[65];
        createdPublic[0] = 4;
        parameters.Q.X.CopyTo(createdPublic, 1);
        parameters.Q.Y.CopyTo(createdPublic, 33);
        Directory.CreateDirectory(folder);
        string temporary = path + ".tmp";
        var payload = new Dictionary<string, string>
        {
            ["privateKey"] = Convert.ToBase64String(d),
            ["publicKey"] = Convert.ToBase64String(createdPublic),
        };
        File.WriteAllText(temporary, JsonSerializer.Serialize(payload));
        try
        {
            var security = new System.Security.AccessControl.FileSecurity();
            security.SetAccessRuleProtection(true, false);
            security.AddAccessRule(new System.Security.AccessControl.FileSystemAccessRule(
                Environment.UserName, System.Security.AccessControl.FileSystemRights.FullControl,
                System.Security.AccessControl.AccessControlType.Allow));
            new FileInfo(temporary).SetAccessControl(security);
        }
        catch (Exception) { /* best effort on file systems without ACLs */ }
        File.Move(temporary, path, true);
        CryptographicOperations.ZeroMemory(d);
        return (creator, createdPublic);
    }

    public static string Fingerprint(byte[] publicKey) =>
        Convert.ToHexStringLower(SHA256.HashData(publicKey));

    public static string DeviceFingerprint(string folder) =>
        Fingerprint(LoadOrCreateIdentity(folder).PublicKey);

    /// <summary>
    /// Encrypts a WAVEBK1 archive file into a WAVEBK2 file, signing with the device identity.
    /// Returns the signing key's fingerprint. The archive is read twice; the output is written once.
    /// </summary>
    public static string EncryptToFile(string archivePath, string outputPath, string password, string identityFolder)
    {
        ArgumentNullException.ThrowIfNull(archivePath);
        ArgumentNullException.ThrowIfNull(outputPath);
        ArgumentNullException.ThrowIfNull(password);
        var passwordBytes = Encoding.UTF8.GetBytes(password);
        if (passwordBytes.Length is 0 or > 1024) throw new InvalidDataException("Invalid password");
        long size = new FileInfo(archivePath).Length;
        if (size < 1 || size > (long)ChunkBytes * MaxChunks) throw new InvalidDataException("Backup too large");
        var (ecdsa, publicKey) = LoadOrCreateIdentity(identityFolder);
        byte[] key = Array.Empty<byte>();
        try
        {
            Span<byte> salt = stackalloc byte[16];
            RandomNumberGenerator.Fill(salt);
            Span<byte> nonce = stackalloc byte[8];
            RandomNumberGenerator.Fill(nonce);
            key = Rfc2898DeriveBytes.Pbkdf2(passwordBytes, salt.ToArray(), Iterations, HashAlgorithmName.SHA256, 32);
            int chunkCount = checked((int)((size + ChunkBytes - 1) / ChunkBytes));
            var hashes = new string[chunkCount];
            using (var hashing = File.OpenRead(archivePath))
            {
                using var aes = new AesGcm(key, 16);
                for (int index = 0; index < chunkCount; index++)
                {
                    int plainLength = (int)Math.Min(ChunkBytes, size - (long)index * ChunkBytes);
                    byte[] plain = new byte[plainLength];
                    hashing.ReadExactly(plain);
                    byte[] sealedChunk = new byte[plainLength + 16];
                    try { aes.Encrypt(IvFor(nonce.ToArray(), index), plain, sealedChunk.AsSpan(0, plainLength), sealedChunk.AsSpan(plainLength, 16)); }
                    finally { CryptographicOperations.ZeroMemory(plain); }
                    hashes[index] = Convert.ToHexStringLower(SHA256.HashData(sealedChunk));
                    CryptographicOperations.ZeroMemory(sealedChunk);
                }
            }
            string signed = CanonicalSigned(
                Convert.ToHexStringLower(publicKey), Convert.ToHexStringLower(salt.ToArray()),
                Convert.ToHexStringLower(nonce.ToArray()), size, hashes);
            byte[] signature = ecdsa.SignData(Encoding.UTF8.GetBytes(signed), HashAlgorithmName.SHA256, DSASignatureFormat.IeeeP1363FixedFieldConcatenation);
            string header = "{\"signed\":" + signed + ",\"signature\":\"" + Convert.ToHexStringLower(signature) + "\"}";
            byte[] headerBytes = Encoding.UTF8.GetBytes(header);
            if (headerBytes.Length > MaxHeader) throw new InvalidDataException("Backup too large");
            using (var output = File.Create(outputPath))
            {
                output.Write(Magic);
                Span<byte> length = stackalloc byte[4];
                BinaryPrimitives.WriteUInt32LittleEndian(length, (uint)headerBytes.Length);
                output.Write(length);
                output.Write(headerBytes);
                using var archive = File.OpenRead(archivePath);
                using var aes = new AesGcm(key, 16);
                for (int index = 0; index < chunkCount; index++)
                {
                    int plainLength = (int)Math.Min(ChunkBytes, size - (long)index * ChunkBytes);
                    byte[] plain = new byte[plainLength];
                    archive.ReadExactly(plain);
                    byte[] cipher = new byte[plainLength];
                    byte[] tag = new byte[16];
                    aes.Encrypt(IvFor(nonce.ToArray(), index), plain, cipher, tag);
                    output.Write(cipher);
                    output.Write(tag);
                    CryptographicOperations.ZeroMemory(plain);
                    CryptographicOperations.ZeroMemory(cipher);
                }
            }
            return Fingerprint(publicKey);
        }
        finally
        {
            CryptographicOperations.ZeroMemory(passwordBytes);
            CryptographicOperations.ZeroMemory(key);
            ecdsa.Dispose();
        }
    }

    private static byte[] ReadHex(string value, int bytes)
    {
        if (value == null || value.Length != bytes * 2 || value.Any(c => !((c >= '0' && c <= '9') || (c >= 'a' && c <= 'f'))))
            throw new InvalidDataException("Invalid hexadecimal field");
        return Convert.FromHexString(value);
    }

    /// <summary>Decrypts a WAVEBK2 file into a staging file, verifying every signature and chunk hash.</summary>
    public static string DecryptToFile(string backupPath, string stagingPath, string password)
    {
        ArgumentNullException.ThrowIfNull(backupPath);
        ArgumentNullException.ThrowIfNull(stagingPath);
        using var source = File.OpenRead(backupPath);
        try
        {
            using var staging = File.Create(stagingPath);
            return Decrypt(source, staging, password);
        }
        catch
        {
            try { File.Delete(stagingPath); } catch (Exception) { }
            throw;
        }
    }
}
