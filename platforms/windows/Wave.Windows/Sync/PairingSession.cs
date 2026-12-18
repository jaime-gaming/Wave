using System.Security.Cryptography;
using System.Text;
using System.Text.RegularExpressions;

namespace Wave.Windows.Sync;

/**
 * States of one v2 pairing handshake. Transport-agnostic: the caller delivers
 * incoming frames to [PairingSession.Receive] and transmits outgoing frames
 * through the send callback. Mirrors src/sync/session.ts and PairingSession.kt;
 * the cryptography comes from [WaveSync].
 */
public enum PairingState { Idle, Inviting, AwaitingConfirmation, Paired, Failed, Closed }
public enum PairingFailure { Timeout, Rejected, UnsupportedVersion, Self, Authentication, Replay, Protocol }

public sealed record SyncDeviceInfo(string DeviceId, string Name, string Platform, int ProtocolVersion);

public sealed record PairingIdentity(string DeviceId, WaveSync.SyncIdentity Key);

internal static class PairingIds
{
    public static readonly Regex IdPattern = new(@"^[A-Za-z0-9_-]{1,72}$", RegexOptions.Compiled, TimeSpan.FromSeconds(1));
    public static readonly Regex NoncePattern = new(@"^[A-Za-z0-9_-]{22}$", RegexOptions.Compiled, TimeSpan.FromSeconds(1));
    public static readonly HashSet<string> Platforms = new(StringComparer.Ordinal)
    {
        "web", "android", "ios", "windows",
    };

    public static string Base64UrlEncode(byte[] bytes) =>
        Convert.ToBase64String(bytes).Replace('+', '-').Replace('/', '_').TrimEnd('=');

    public static byte[]? Base64UrlDecode(string value)
    {
        try
        {
            var padded = value.Replace('-', '+').Replace('_', '/');
            padded += (padded.Length % 4) switch { 2 => "==", 3 => "=", _ => "" };
            return Convert.FromBase64String(padded);
        }
        catch (FormatException) { return null; }
    }

    public static byte[]? Base64Decode(string value)
    {
        try { return Convert.FromBase64String(value); }
        catch (FormatException) { return null; }
    }

    public static string Base64Encode(byte[] bytes) => Convert.ToBase64String(bytes);

    /// <summary>Base64url of the raw key: the fingerprint used to recognise a remembered device.</summary>
    public static string WaveFingerprint(byte[] publicKey) => Base64UrlEncode(publicKey);
}

public sealed class PairingSession
{
    public const int SyncProtocolVersion = 2;
    public const int MaxSealedBytes = 140_000;
    public const int MaxSequenceGap = 10_000;
    public const long PairingTtlMs = 120_000L;

    public string Role { get; }
    public PairingState State { get; private set; } = PairingState.Idle;
    public PairingFailure? Failure { get; private set; }
    public string? Sas { get; private set; }
    public SyncDeviceInfo? Peer { get; private set; }
    /// <summary>Raw 65-byte peer key after a hello was verified; cleared on failure/close.</summary>
    public byte[]? PeerPublicKey { get; private set; }

    private readonly PairingIdentity _identity;
    private readonly string _deviceName;
    private readonly string _platform;
    private readonly Action<string> _send;
    private readonly Action<PairingState, PairingFailure?> _onState;
    private readonly Action<string> _onSas;
    private readonly Func<long> _now;
    private readonly long _ttlMs;

    private readonly byte[] _nonce = RandomNumberGenerator.GetBytes(16);
    private byte[]? _sessionKey;
    private long _startedAt;
    private bool _localConfirmed;
    private bool _peerConfirmed;
    private long _sendSequence;
    private long _receiveSequence;
    private bool _wantsConfirm;

    public SyncDeviceInfo Device => new(_identity.DeviceId, DeviceName, _platform, SyncProtocolVersion);
    private string DeviceName => string.IsNullOrWhiteSpace(_deviceName) ? "Wave device" : _deviceName.Trim();

    public Action<IReadOnlyDictionary<string, object?>> OnFrame { get; set; } = _ => { };

    public PairingSession(
        string role,
        PairingIdentity identity,
        string deviceName,
        string platform,
        Action<string> send,
        Action<PairingState, PairingFailure?>? onState = null,
        Action<string>? onSas = null,
        Func<long>? now = null,
        long ttlMs = PairingTtlMs)
    {
        Role = role;
        _identity = identity;
        _deviceName = (deviceName ?? string.Empty).Trim();
        if (_deviceName.Length > 64) _deviceName = _deviceName[..64];
        _platform = platform;
        _send = send;
        _onState = onState ?? ((_, _) => { });
        _onSas = onSas ?? (_ => { });
        _now = now ?? (() => DateTimeOffset.UtcNow.ToUnixTimeMilliseconds());
        _ttlMs = ttlMs;
    }

    public void Start()
    {
        if (State != PairingState.Idle) return;
        _startedAt = _now();
        SetState(PairingState.Inviting, null);
        SendRaw(SyncJson.Write(new Dictionary<string, object?>
        {
            ["v"] = SyncProtocolVersion,
            ["type"] = "hello",
            ["deviceId"] = Device.DeviceId,
            ["name"] = Device.Name,
            ["platform"] = Device.Platform,
            ["protocolVersion"] = Device.ProtocolVersion,
            ["publicKey"] = PairingIds.Base64UrlEncode(WaveSync.PublicKeyBytes(_identity.Key)),
            ["nonce"] = PairingIds.Base64UrlEncode(_nonce),
        }));
    }

    public void Confirm()
    {
        if (State == PairingState.Inviting) { _wantsConfirm = true; return; }
        if (State != PairingState.AwaitingConfirmation || Sas is null || _localConfirmed) return;
        var code = Sas;
        _localConfirmed = true;
        SendSecure(SyncJson.Write(new Dictionary<string, object?>
        {
            ["type"] = "pair-confirm",
            ["sas"] = code,
        }));
        MaybeFinishPairing();
    }

    public void Reject(string reason = "User declined the pairing")
    {
        if (State is PairingState.Paired or PairingState.Failed or PairingState.Closed) return;
        SendRaw(SyncJson.Write(new Dictionary<string, object?>
        {
            ["v"] = SyncProtocolVersion,
            ["type"] = "pair-reject",
            ["reason"] = reason.Length > 200 ? reason[..200] : reason,
        }));
        Fail(PairingFailure.Rejected);
    }

    public void Tick(long? time = null)
    {
        if (State != PairingState.Inviting && State != PairingState.AwaitingConfirmation) return;
        if ((time ?? _now()) - _startedAt > _ttlMs) Fail(PairingFailure.Timeout);
    }

    public void Close()
    {
        if (State == PairingState.Closed) return;
        ZeroKey();
        PeerPublicKey = null;
        SetState(PairingState.Closed, null);
    }

    /// <summary>Send a sealed application frame. Only valid once paired.</summary>
    public void SendFrame(string frameJson)
    {
        if (State != PairingState.Paired || _sessionKey is null)
            throw new InvalidOperationException("Devices are not paired.");
        SendSecure(frameJson);
    }

    /// <summary>Deliver one incoming frame (plaintext or sealed envelope).</summary>
    public void Receive(string raw)
    {
        if (State == PairingState.Idle) Start();
        if (raw.Length > MaxSealedBytes + 512) { Fail(PairingFailure.Protocol); return; }
        object? parsed;
        try { parsed = SyncJson.Parse(raw); }
        catch (ArgumentException) { Fail(PairingFailure.Protocol); return; }
        if (parsed is not Dictionary<string, object?> envelope) { Fail(PairingFailure.Protocol); return; }
        if (envelope.GetValueOrDefault("type") as string == "sealed") { ReceiveSealed(envelope); return; }
        switch (envelope.GetValueOrDefault("type") as string)
        {
            case "hello": ReceiveHello(envelope); break;
            case "pair-reject":
                if (State is PairingState.Paired or PairingState.Failed) return;
                Fail(PairingFailure.Rejected);
                break;
            case "error":
                if (envelope.GetValueOrDefault("code") as string == "unsupported-version") Fail(PairingFailure.UnsupportedVersion);
                break;
            default: Fail(PairingFailure.Protocol); break;
        }
    }

    private void ReceiveHello(Dictionary<string, object?> frame)
    {
        if (State != PairingState.Inviting) { Fail(PairingFailure.Protocol); return; }
        if (SyncJson.AsLong(frame.GetValueOrDefault("v")) != SyncProtocolVersion) { Fail(PairingFailure.UnsupportedVersion); return; }
        var deviceId = frame.GetValueOrDefault("deviceId") as string;
        var name = frame.GetValueOrDefault("name") as string;
        var platformValue = frame.GetValueOrDefault("platform") as string;
        var versionNumber = SyncJson.AsLong(frame.GetValueOrDefault("protocolVersion"));
        if (deviceId is null || !PairingIds.IdPattern.IsMatch(deviceId)) { Fail(PairingFailure.Protocol); return; }
        if (name is null || name.Length > 64) { Fail(PairingFailure.Protocol); return; }
        if (platformValue is null || !PairingIds.Platforms.Contains(platformValue)) { Fail(PairingFailure.Protocol); return; }
        if (versionNumber is null || versionNumber < 0 || versionNumber > 1000) { Fail(PairingFailure.Protocol); return; }
        if (deviceId == _identity.DeviceId) { Fail(PairingFailure.Self); return; }
        if (versionNumber != SyncProtocolVersion) { Fail(PairingFailure.UnsupportedVersion); return; }
        var publicKey = PairingIds.Base64UrlDecode(frame.GetValueOrDefault("publicKey") as string ?? string.Empty);
        if (publicKey is null || publicKey.Length != 65 || publicKey[0] != 4) { Fail(PairingFailure.Protocol); return; }
        var nonceText = frame.GetValueOrDefault("nonce") as string;
        var peerNonce = nonceText is not null && PairingIds.NoncePattern.IsMatch(nonceText)
            ? PairingIds.Base64UrlDecode(nonceText)
            : null;
        if (peerNonce is null || peerNonce.Length != 16) { Fail(PairingFailure.Protocol); return; }
        byte[] key;
        try { key = WaveSync.DeriveSessionKey(_identity.Key, publicKey, _nonce, peerNonce); }
        catch (ArgumentException) { Fail(PairingFailure.Protocol); return; }
        string sas;
        try { sas = WaveSync.SafetyCode(WaveSync.PublicKeyBytes(_identity.Key), publicKey); }
        catch (ArgumentException) { Fail(PairingFailure.Authentication); return; }
        if (State != PairingState.Inviting) return;
        _sessionKey = key;
        Peer = new SyncDeviceInfo(deviceId, name.Trim().Length > 0 ? name.Trim() : "Wave device", platformValue, (int)versionNumber);
        PeerPublicKey = publicKey.ToArray();
        Sas = sas;
        SetState(PairingState.AwaitingConfirmation, null);
        _onSas(Sas!);
        if (_wantsConfirm) { _wantsConfirm = false; Confirm(); }
    }

    private void ReceiveConfirm(string code)
    {
        if (State != PairingState.AwaitingConfirmation || Sas is null) { Fail(PairingFailure.Protocol); return; }
        if (!SyncProtocol.ConstantTimeEquals(code, Sas)) { Fail(PairingFailure.Authentication); return; }
        _peerConfirmed = true;
        MaybeFinishPairing();
    }

    private void MaybeFinishPairing()
    {
        if (State != PairingState.AwaitingConfirmation || !_localConfirmed || !_peerConfirmed) return;
        SetState(PairingState.Paired, null);
    }

    private void ReceiveSealed(Dictionary<string, object?> envelope)
    {
        if (State != PairingState.AwaitingConfirmation && State != PairingState.Paired) { Fail(PairingFailure.Protocol); return; }
        var key = _sessionKey;
        if (key is null) { Fail(PairingFailure.Authentication); return; }
        if (SyncJson.AsLong(envelope.GetValueOrDefault("v")) != SyncProtocolVersion) { Fail(PairingFailure.Protocol); return; }
        var iv = envelope.GetValueOrDefault("iv") as string;
        var data = envelope.GetValueOrDefault("data") as string;
        if (iv is null || iv.Length > 64 || data is null || data.Length > MaxSealedBytes) { Fail(PairingFailure.Protocol); return; }
        var sequence = SyncJson.AsLong(envelope.GetValueOrDefault("n"));
        if (sequence is null || sequence <= _receiveSequence || sequence > _receiveSequence + MaxSequenceGap) { Fail(PairingFailure.Replay); return; }
        var peerRole = Role == "host" ? "guest" : "host";
        var ivBytes = PairingIds.Base64Decode(iv);
        var dataBytes = PairingIds.Base64Decode(data);
        if (ivBytes is null || ivBytes.Length != 12 || dataBytes is null || dataBytes.Length < 16) { Fail(PairingFailure.Protocol); return; }
        var plaintext = WaveSync.Open(key, new WaveSync.SealedFrame(ivBytes, dataBytes), $"{peerRole}:{sequence}");
        if (plaintext is null) { Fail(PairingFailure.Authentication); return; }
        object? decoded;
        try { decoded = SyncJson.Parse(Encoding.UTF8.GetString(plaintext)); }
        catch (ArgumentException) { Fail(PairingFailure.Protocol); return; }
        if (decoded is not Dictionary<string, object?> frame) { Fail(PairingFailure.Protocol); return; }
        _receiveSequence = sequence.Value;
        if (frame.GetValueOrDefault("type") as string == "pair-confirm")
        {
            var code = frame.GetValueOrDefault("sas") as string;
            if (code is null || code.Length > 16) { Fail(PairingFailure.Protocol); return; }
            ReceiveConfirm(code);
            return;
        }
        if (State != PairingState.Paired) { Fail(PairingFailure.Protocol); return; }
        OnFrame(frame);
    }

    private bool SendSecure(string plaintextJson)
    {
        var key = _sessionKey;
        if (key is null) { Fail(PairingFailure.Protocol); return false; }
        if (State is PairingState.Closed or PairingState.Failed) { Fail(PairingFailure.Protocol); return false; }
        _sendSequence += 1;
        var sequence = _sendSequence;
        var sealedFrame = WaveSync.Seal(key, Encoding.UTF8.GetBytes(plaintextJson), $"{Role}:{sequence}");
        return SendRaw(SyncJson.Write(new Dictionary<string, object?>
        {
            ["v"] = SyncProtocolVersion,
            ["type"] = "sealed",
            ["n"] = sequence,
            ["iv"] = PairingIds.Base64Encode(sealedFrame.Iv),
            ["data"] = PairingIds.Base64Encode(sealedFrame.Data),
        }));
    }

    private bool SendRaw(string payload)
    {
        try { _send(payload); return true; }
        catch (Exception) { Fail(PairingFailure.Protocol); return false; }
    }

    private void Fail(PairingFailure reason)
    {
        if (State is PairingState.Failed or PairingState.Closed) return;
        Failure = reason;
        ZeroKey();
        PeerPublicKey = null;
        SetState(PairingState.Failed, reason);
    }

    private void ZeroKey()
    {
        if (_sessionKey is not null)
        {
            CryptographicOperations.ZeroMemory(_sessionKey);
            _sessionKey = null;
        }
    }

    private void SetState(PairingState newState, PairingFailure? reason)
    {
        State = newState;
        _onState(newState, reason);
    }
}
