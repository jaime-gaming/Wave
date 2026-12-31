using System.IO;
using System.Runtime.InteropServices;
using System.Security.Cryptography;
using System.Text.Json;

namespace Wave.Windows.Sync;

/**
 * Stable per-device identity for v2 pairing, stored under
 * %LOCALAPPDATA%\\Wave. The P-256 private key never touches disk in the clear:
 * it is sealed with DPAPI (CurrentUser scope) via crypt32.dll, so only this
 * Windows account on this machine can read it. The public half is stored next
 * to it so reopening the identity needs no point arithmetic.
 */
public sealed class SyncIdentityStore
{
    private readonly string _directory;
    private readonly string _identityFile;
    private readonly string _devicesFile;

    public SyncIdentityStore(string? folder = null)
    {
        _directory = folder ?? Path.Combine(
            Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData), "Wave");
        _identityFile = Path.Combine(_directory, "sync-identity.json");
        _devicesFile = Path.Combine(_directory, "sync-devices.json");
        Directory.CreateDirectory(_directory);
    }

    private static byte[] Protect(byte[] data) => Crypt(data, protect: true);
    private static byte[] Unprotect(byte[] data) => Crypt(data, protect: false);

    private static byte[] Crypt(byte[] data, bool protect)
    {
        int size = protect ? data.Length + 16 : data.Length + 4096;
        var input = new DATA_BLOB();
        var output = new DATA_BLOB();
        IntPtr inputPtr = Marshal.AllocHGlobal(data.Length);
        try
        {
            Marshal.Copy(data, 0, inputPtr, data.Length);
            input.cbData = data.Length;
            input.pbData = inputPtr;
            if (protect)
            {
                if (!CryptProtectData(ref input, null, IntPtr.Zero, IntPtr.Zero, IntPtr.Zero, 0, ref output))
                    throw new CryptographicException($"The device key could not be protected. (error {Marshal.GetLastWin32Error()})");
            }
            else
            {
                IntPtr description = IntPtr.Zero;
                bool ok = CryptUnprotectData(ref input, out description, IntPtr.Zero, IntPtr.Zero, IntPtr.Zero, 0, ref output);
                int error = Marshal.GetLastWin32Error();
                if (description != IntPtr.Zero) LocalFree(description);
                if (!ok)
                    throw new CryptographicException($"The device key could not be opened. (error {error})");
            }
            var result = new byte[output.cbData];
            Marshal.Copy(output.pbData, result, 0, output.cbData);
            return result;
        }
        finally
        {
            Marshal.FreeHGlobal(inputPtr);
            if (output.pbData != IntPtr.Zero) LocalFree(output.pbData);
        }
    }

    public PairingIdentity Identity()
    {
        var stored = ReadJson<IdentityRecord>(_identityFile);
        if (stored is not null)
        {
            try
            {
                // The stored public half is only a cache; the identity is rebuilt
                // from the scalar, with the point recomputed on import.
                var scalar = Unprotect(Convert.FromBase64String(stored.PrivateKey));
                return new PairingIdentity(stored.DeviceId, WaveSync.SyncIdentity.ImportPrivateKey(scalar, stored.DeviceId));
            }
            catch (Exception)
            {
                // A corrupted or unreadable identity is regenerated rather than reused.
            }
        }
        var deviceId = PairingIds.Base64UrlEncode(RandomNumberGenerator.GetBytes(12));
        var identity = WaveSync.SyncIdentity.Create(deviceId);
        var ecdh = identity.Key;
        var parameters = ecdh.ExportParameters(includePrivateParameters: true);
        var scalarBytes = parameters.D ?? throw new CryptographicException("The device key could not be created.");
        try
        {
            var record = new IdentityRecord
            {
                DeviceId = deviceId,
                PrivateKey = Convert.ToBase64String(Protect(scalarBytes)),
                PublicKey = Convert.ToBase64String(WaveSync.PublicKeyBytes(identity)),
            };
            WriteJsonAtomic(_identityFile, record);
        }
        finally
        {
            CryptographicOperations.ZeroMemory(scalarBytes);
        }
        return new PairingIdentity(deviceId, identity);
    }

    // ---- remembered devices ----

    public IReadOnlyList<SyncRememberedDevice> RememberedDevices() =>
        ReadJson<List<SyncRememberedDevice>>(_devicesFile) ?? new List<SyncRememberedDevice>();

    public void Remember(SyncRememberedDevice device)
    {
        var all = RememberedDevices().Where(item => item.DeviceId != device.DeviceId).ToList();
        all.Add(device with { PairedAt = RememberedDevices().FirstOrDefault(item => item.DeviceId == device.DeviceId)?.PairedAt ?? device.PairedAt });
        if (all.Count > 32) all = all.Skip(all.Count - 32).ToList();
        WriteJsonAtomic(_devicesFile, all);
    }

    public void Forget(string deviceId)
    {
        var all = RememberedDevices().Where(item => item.DeviceId != deviceId).ToList();
        WriteJsonAtomic(_devicesFile, all);
    }

    public bool Matches(string deviceId, string fingerprint) =>
        RememberedDevices().Any(item => item.DeviceId == deviceId && item.Fingerprint == fingerprint);

    public void Touch(string deviceId)
    {
        var all = RememberedDevices();
        var item = all.FirstOrDefault(entry => entry.DeviceId == deviceId);
        if (item is null) return;
        Remember(item with { LastSeenAt = DateTimeOffset.UtcNow.ToUnixTimeMilliseconds() });
    }

    private static T? ReadJson<T>(string path) where T : class
    {
        try
        {
            if (!File.Exists(path)) return null;
            var text = File.ReadAllText(path);
            if (text.Length > 1_000_000) return null;
            return JsonSerializer.Deserialize<T>(text);
        }
        catch (Exception)
        {
            return null;
        }
    }

    private static void WriteJsonAtomic(string path, object value)
    {
        Directory.CreateDirectory(Path.GetDirectoryName(path)!);
        var temp = path + ".tmp-" + Guid.NewGuid().ToString("N");
        File.WriteAllText(temp, JsonSerializer.Serialize(value));
        File.Move(temp, path, overwrite: true);
    }

    private sealed class IdentityRecord
    {
        public string DeviceId { get; set; } = string.Empty;
        public string PrivateKey { get; set; } = string.Empty;
        public string PublicKey { get; set; } = string.Empty;
    }

    [StructLayout(LayoutKind.Sequential, CharSet = CharSet.Unicode)]
    private struct DATA_BLOB
    {
        public int cbData;
        public IntPtr pbData;
    }

    [DllImport("crypt32.dll", SetLastError = true, CharSet = CharSet.Unicode)]
    private static extern bool CryptProtectData(ref DATA_BLOB pDataIn, string? szDataDescr, IntPtr pOptionalEntropy, IntPtr pvReserved, IntPtr pPromptStruct, uint dwFlags, ref DATA_BLOB pDataOut);

    [DllImport("crypt32.dll", SetLastError = true, CharSet = CharSet.Unicode)]
    [return: MarshalAs(UnmanagedType.Bool)]
    private static extern bool CryptUnprotectData(ref DATA_BLOB pDataIn, out IntPtr ppszDataDescr, IntPtr pOptionalEntropy, IntPtr pvReserved, IntPtr pPromptStruct, uint dwFlags, ref DATA_BLOB pDataOut);

    [DllImport("kernel32.dll", SetLastError = true)]
    private static extern IntPtr LocalFree(IntPtr hMem);
}

public sealed record SyncRememberedDevice(
    string DeviceId,
    string Name,
    string Platform,
    string Fingerprint,
    long PairedAt,
    long LastSeenAt);
