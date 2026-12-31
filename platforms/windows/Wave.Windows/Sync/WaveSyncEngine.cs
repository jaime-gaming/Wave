using System.IO;
using System.Security.Cryptography;

namespace Wave.Windows.Sync;

public enum SyncPhase { Idle, Hosting, Joining, Confirming, Connecting, Paired, Failed }

/**
 * The v2 link engine: pairs this device with another Wave device over the
 * WebRTC transport and serves/receives on-request audio loans. Mirrors
 * src/sync/link.ts and WaveSyncEngine.kt; the UI observes [Ui] and [UiChanged].
 * Everything runs on background Tasks; callers marshal to the UI thread.
 */
public sealed class WaveSyncEngine
{
    public sealed record SyncUi
    {
        public SyncPhase Phase { get; init; } = SyncPhase.Idle;
        public string? Role { get; init; }
        public string LinkCode { get; init; } = "";
        public string ShortCode { get; init; } = "";
        public string ReplyCode { get; init; } = "";
        public bool AwaitingReply { get; init; }
        public bool WaitingRelay { get; init; }
        public string? Sas { get; init; }
        public bool SasKnown { get; init; }
        public string? PeerName { get; init; }
        public string? PeerPlatform { get; init; }
        public IReadOnlyList<SyncProtocol.LibraryEntry> RemoteTracks { get; init; } = [];
        public bool RemoteComplete { get; init; }
        public IReadOnlySet<string> Selected { get; init; } = new HashSet<string>();
        public long RequestedAt { get; init; }
        public string? Receiving { get; init; }
        public string ReceivingPosition { get; init; } = "0 of 0";
        public int Serving { get; init; }
        public string? Error { get; init; }
        public IReadOnlyList<SyncRememberedDevice> Remembered { get; init; } = [];
        public IReadOnlyDictionary<string, string> RememberedFingerprints { get; init; } =
            new Dictionary<string, string>();
    }

    private volatile SyncUi _ui = new();
    public SyncUi Ui => _ui;
    public event Action? UiChanged;

    private readonly Library _repository;
    private readonly string _deviceName;
    private readonly Func<string> _receiveDirectory;
    private readonly Action _onLibraryChanged;

    private readonly SyncIdentityStore _identityStore = new();
    private readonly SyncRelayClient _relay = new();

    private readonly SemaphoreSlim _sendMutex = new(1, 1);
    private readonly SemaphoreSlim _frameMutex = new(1, 1);
    private readonly SemaphoreSlim _serveMutex = new(1, 1);

    private RtcLinkTransport? _transport;
    private PairingSession? _session;
    private CancellationTokenSource? _relayPoll;
    private CancellationTokenSource? _tickToken;
    private string? _roomCode;
    private string? _roomHost;

    private readonly List<SyncProtocol.LibraryEntry> _pendingIndex = [];
    private readonly System.Collections.Concurrent.ConcurrentDictionary<string, SyncProtocol.LoanRequest> _requested = new();
    private readonly System.Collections.Concurrent.ConcurrentDictionary<string, SyncProtocol.TransferAssembler> _assemblers = new();
    private readonly System.Collections.Concurrent.ConcurrentDictionary<string, byte> _serving = new();

    public WaveSyncEngine(Library repository, Func<string> receiveDirectory, string deviceName, Action? onLibraryChanged = null)
    {
        _repository = repository;
        _receiveDirectory = receiveDirectory;
        _deviceName = string.IsNullOrWhiteSpace(deviceName) ? "Wave on this device" : deviceName.Trim();
        if (_deviceName.Length > 64) _deviceName = _deviceName[..64];
        _onLibraryChanged = onLibraryChanged ?? (() => { });
        RefreshRemembered();
        CleanupOrphanedReceives();
    }

    /// <summary>Delete stale .wave-receive-*.tmp files left by interrupted loans (best effort, older than one day).</summary>
    private void CleanupOrphanedReceives()
    {
        try
        {
            var dir = _receiveDirectory();
            if (!Directory.Exists(dir)) return;
            var cutoff = DateTime.UtcNow.AddDays(-1);
            var seen = 0;
            foreach (var file in Directory.EnumerateFiles(dir, ".wave-receive-*.tmp", SearchOption.TopDirectoryOnly))
            {
                if (++seen > 200) break;
                try { if (File.GetLastWriteTimeUtc(file) < cutoff) File.Delete(file); } catch (Exception) { /* best effort */ }
            }
        }
        catch (Exception) { /* the folder recovers on its own */ }
    }

    private void Set(Func<SyncUi, SyncUi> update)
    {
        _ui = update(_ui);
        UiChanged?.Invoke();
    }

    public void RefreshRemembered()
    {
        var all = _identityStore.RememberedDevices();
        Set(ui => ui with
        {
            Remembered = all,
            RememberedFingerprints = all.ToDictionary(item => item.DeviceId, item => item.Fingerprint),
        });
    }

    public void Forget(string deviceId)
    {
        _identityStore.Forget(deviceId);
        RefreshRemembered();
    }

    public void StartHost()
    {
        if (_ui.Phase is not (SyncPhase.Idle or SyncPhase.Failed)) return;
        LaunchPairing(polite: false, async t =>
        {
            var code = await t.LocalCodeAsync().ConfigureAwait(false);
            Set(ui => ui with { LinkCode = code, WaitingRelay = true, Role = "host" });
            try
            {
                var room = _relay.CreateRoom(code);
                _roomCode = room.Code;
                _roomHost = room.Host;
                Set(ui => ui with { ShortCode = room.Code, WaitingRelay = false, LinkCode = code });
                PollRelay(room, t);
            }
            catch (Exception)
            {
                Set(ui => ui with { WaitingRelay = false }); // Manual fallback: the long code is shown instead.
            }
        });
    }

    public void StartGuest(string code)
    {
        if (_ui.Phase is not (SyncPhase.Idle or SyncPhase.Failed)) return;
        var trimmed = code.Trim();
        var shortCode = SyncSignal.ReadConnectionCode(trimmed);
        if (shortCode != null)
        {
            LaunchPairing(polite: true, async t =>
            {
                Set(ui => ui with { Role = "guest", WaitingRelay = true });
                try
                {
                    var joined = _relay.JoinRoom(shortCode);
                    var reply = await t.AcceptCodeAsync(joined.Offer).ConfigureAwait(false);
                    _relay.AnswerRoom(shortCode, joined.Guest, reply ?? "");
                    Set(ui => ui with { WaitingRelay = false, Phase = SyncPhase.Connecting });
                }
                catch (Exception)
                {
                    if (ReferenceEquals(_transport, t)) Fail("That code is no longer available. Ask for a new one.");
                }
            });
        }
        else
        {
            if (!trimmed.StartsWith("wave1.", StringComparison.Ordinal))
            {
                Set(ui => ui with { Error = "That does not look like a Wave code." });
                return;
            }
            LaunchPairing(polite: true, async t =>
            {
                Set(ui => ui with { Role = "guest", WaitingRelay = true });
                try
                {
                    var reply = await t.AcceptCodeAsync(trimmed).ConfigureAwait(false);
                    Set(ui => ui with { ReplyCode = reply ?? "", WaitingRelay = false, Phase = SyncPhase.Hosting });
                }
                catch (ArgumentException error)
                {
                    if (ReferenceEquals(_transport, t)) Fail(error.Message);
                }
                catch (Exception error)
                {
                    if (ReferenceEquals(_transport, t)) Fail(error.Message ?? "That code could not be read.");
                }
            });
        }
    }

    public void AcceptHostReply(string reply)
    {
        var t = _transport;
        if (t is null || _ui.Phase != SyncPhase.Hosting) return;
        _ = Task.Run(async () =>
        {
            try
            {
                await t.AcceptCodeAsync(reply.Trim()).ConfigureAwait(false);
                Set(ui => ui with
                {
                    Phase = SyncPhase.Connecting,
                    LinkCode = "",
                    ShortCode = "",
                    AwaitingReply = false,
                });
            }
            catch (Exception error)
            {
                Fail(error.Message ?? "The devices could not use this link. Start again on both devices.");
            }
        });
    }

    public void ConfirmPair() => _session?.Confirm();

    public void DeclinePair()
    {
        _session?.Reject();
        Teardown();
    }

    public void Select(string trackId)
    {
        if (trackId.Length > 72) return;
        Set(ui =>
        {
            var selected = new HashSet<string>(ui.Selected);
            if (!selected.Add(trackId)) selected.Remove(trackId);
            return ui with { Selected = selected };
        });
    }

    public void RequestSelected()
    {
        var session = _session;
        if (session is null || session.State != PairingState.Paired) return;
        var entries = _ui.RemoteTracks.Where(entry => _ui.Selected.Contains(entry.TrackId)).ToList();
        if (entries.Count == 0) return;
        Set(ui => ui with { Selected = new HashSet<string>() });
        _ = Task.Run(async () =>
        {
            var requests = entries.Select(entry => new SyncProtocol.LoanRequest(
                LoanId: Guid.NewGuid().ToString(),
                TrackId: entry.TrackId,
                DeviceId: _identityStore.Identity().DeviceId,
                Size: entry.Size,
                Pinned: false,
                Title: entry.Title,
                Artist: entry.Artist)).ToList();
            foreach (var request in requests) _requested[request.LoanId] = request;
            foreach (var chunk in requests.Chunk(40))
            {
                if (!await SendFrame(() => SyncProtocol.EncodeLoanOffer(chunk.ToList())).ConfigureAwait(false))
                {
                    foreach (var request in chunk) _requested.TryRemove(request.LoanId, out _);
                    Set(ui => ui with { Error = "The connection closed." });
                    return;
                }
            }
            Set(ui => ui with { RequestedAt = DateTimeOffset.UtcNow.ToUnixTimeMilliseconds() });
        });
    }

    public void Unlink() => Teardown();
    public void DismissError() => Set(ui => ui with { Error = null });
    public void BackToIdle() => Teardown();

    // ---- internals ----

    private void LaunchPairing(bool polite, Func<RtcLinkTransport, Task> work)
    {
        Teardown();
        Set(_ => new SyncUi
        {
            Phase = SyncPhase.Connecting,
            Role = polite ? "guest" : "host",
            Remembered = _identityStore.RememberedDevices(),
        });
        _ = Task.Run(async () => await LaunchPairingCore(polite, work).ConfigureAwait(false));
    }

    private async Task LaunchPairingCore(bool polite, Func<RtcLinkTransport, Task> work)
    {
        // Ask the relay for ephemeral TURN credentials before opening the peer.
        // Fails to null on any problem; STUN-only linking still works.
        var turn = _relay.MintTurnGrant();
        // The user may have cancelled while the grant was being fetched.
        if (_ui.Phase != SyncPhase.Connecting) return;
        var transport = new RtcLinkTransport(polite, turn);
        _transport = transport;
        // The session is built before any frame can arrive.
        transport.OnMessage = payload => _session?.Receive(payload);
        transport.OnState = state =>
        {
            // A dead ICE connection would otherwise leave both devices showing a
            // pairing that can never move a byte. Fail closed and tell the user.
            if (state != LinkTransportState.Closed) return;
            if (!ReferenceEquals(_transport, transport)) return;
            var session = _session;
            if (session?.State != PairingState.Paired && session?.State != PairingState.AwaitingConfirmation) return;
            session.Close();
            _session = null;
            _transport = null;
            _tickToken?.Cancel();
            _relayPoll?.Cancel();
            foreach (var assembler in _assemblers.Values) assembler.Abort();
            _assemblers.Clear();
            _requested.Clear();
            Set(ui => ui with { Phase = SyncPhase.Failed, Error = "The connection closed.", WaitingRelay = false, Sas = null });
        };
        var identity = _identityStore.Identity();
        var session = new PairingSession(
            role: polite ? "guest" : "host",
            identity: identity,
            deviceName: _deviceName,
            platform: "windows",
            send: payload =>
            {
                _ = Task.Run(async () =>
                {
                    await _sendMutex.WaitAsync().ConfigureAwait(false);
                    try { await transport.SendAsync(payload).ConfigureAwait(false); }
                    catch (Exception) { /* the OnState handler above tears the session down */ }
                    finally { _sendMutex.Release(); }
                });
            },
            onState: OnSessionState,
            onSas: OnSas);
        session.OnFrame = OnApplicationFrame;
        _session = session;
        session.Start();
        StartTicker();
        try
        {
            Set(ui => ui with { Phase = polite ? SyncPhase.Joining : SyncPhase.Hosting });
            await work(transport).ConfigureAwait(false);
        }
        catch (Exception error)
        {
            if (ReferenceEquals(_transport, transport)) Fail(error.Message ?? "The connection could not be opened.");
        }
    }

    private void StartTicker()
    {
        _tickToken?.Cancel();
        _tickToken = new CancellationTokenSource();
        var token = _tickToken.Token;
        _ = Task.Run(async () =>
        {
            while (!token.IsCancellationRequested)
            {
                try { await Task.Delay(1000, token).ConfigureAwait(false); }
                catch (OperationCanceledException) { return; }
                var current = _session;
                if (current is null) return;
                if (current.State is not (PairingState.Inviting or PairingState.AwaitingConfirmation)) return;
                current.Tick();
            }
        });
    }

    private void PollRelay(SyncRelayClient.Room room, RtcLinkTransport t)
    {
        _relayPoll?.Cancel();
        _relayPoll = new CancellationTokenSource();
        var token = _relayPoll.Token;
        _ = Task.Run(async () =>
        {
            var deadline = DateTimeOffset.UtcNow.AddMinutes(2);
            var consecutiveErrors = 0;
            while (!token.IsCancellationRequested)
            {
                try { await Task.Delay(1500, token).ConfigureAwait(false); }
                catch (OperationCanceledException) { return; }
                if (_ui.Phase is not (SyncPhase.Hosting or SyncPhase.Connecting)) return;
                if (DateTimeOffset.UtcNow > deadline)
                {
                    Set(ui => ui with { Error = "The code expired before the other device answered. Show a new one." });
                    return;
                }
                string? answer;
                try { answer = _relay.PollRoom(room.Code, room.Host); consecutiveErrors = 0; }
                catch (Exception)
                {
                    consecutiveErrors += 1;
                    if (consecutiveErrors >= 5)
                    {
                        Set(ui => ui with { Error = "The pairing service stopped answering. You can paste the long code on the other device instead." });
                        return;
                    }
                    continue;
                }
                if (answer is null) continue;
                try
                {
                    await t.AcceptCodeAsync(answer).ConfigureAwait(false);
                    if (ReferenceEquals(_transport, t)) Set(ui => ui with { Phase = SyncPhase.Connecting });
                }
                catch (Exception)
                {
                    if (ReferenceEquals(_transport, t)) Fail("The devices could not use this link. Start again on both devices.");
                }
                return;
            }
        });
    }

    private void OnSessionState(PairingState state, PairingFailure? failure)
    {
        switch (state)
        {
            case PairingState.Paired:
            {
                var peer = _session?.Peer;
                var fingerprint = _session?.PeerPublicKey is { } key ? PairingIds.WaveFingerprint(key) : null;
                if (peer is not null)
                {
                    _identityStore.Remember(new SyncRememberedDevice(
                        peer.DeviceId,
                        peer.Name,
                        peer.Platform,
                        fingerprint ?? "",
                        PairedAt: DateTimeOffset.UtcNow.ToUnixTimeMilliseconds(),
                        LastSeenAt: DateTimeOffset.UtcNow.ToUnixTimeMilliseconds()));
                }
                RefreshRemembered();
                _relayPoll?.Cancel();
                Set(ui => ui with
                {
                    Phase = SyncPhase.Paired,
                    Sas = null,
                    SasKnown = false,
                    ShortCode = "",
                    LinkCode = "",
                    ReplyCode = "",
                    WaitingRelay = false,
                    PeerName = peer?.Name,
                    PeerPlatform = peer?.Platform,
                });
                _ = Task.Run(SendLibraryIndexAsync);
                break;
            }
            case PairingState.Failed:
                _tickToken?.Cancel();
                _relayPoll?.Cancel();
                Set(ui => ui with { Phase = SyncPhase.Failed, Error = FailureMessage(failure), WaitingRelay = false });
                break;
            case PairingState.Closed:
                _tickToken?.Cancel();
                break;
        }
    }

    private void OnSas(string code)
    {
        var peer = _session?.Peer;
        var fingerprint = _session?.PeerPublicKey is { } key ? PairingIds.WaveFingerprint(key) : null;
        if (peer is not null && fingerprint is not null && _identityStore.Matches(peer.DeviceId, fingerprint))
        {
            _session?.Confirm();
            Set(ui => ui with { SasKnown = true, PeerName = peer.Name, PeerPlatform = peer.Platform });
            return;
        }
        Set(ui => ui with
        {
            Phase = SyncPhase.Confirming,
            Sas = code,
            SasKnown = false,
            PeerName = peer?.Name,
            PeerPlatform = peer?.Platform,
        });
    }

    private static string FailureMessage(PairingFailure? failure) => failure switch
    {
        PairingFailure.Timeout => "The code expired before the other device answered. Show a new one.",
        PairingFailure.Rejected => "The other device declined.",
        PairingFailure.UnsupportedVersion => "That device runs a different version of Wave.",
        PairingFailure.Self => "That is this device. Use the other one to scan.",
        PairingFailure.Authentication => "The two devices did not recognise each other. Start again.",
        PairingFailure.Replay or PairingFailure.Protocol => "The two devices could not agree on how to talk. Make sure both run the same Wave.",
        _ => "The link failed. Nothing was changed.",
    };

    private void Fail(string message)
    {
        Set(ui => ui with { Phase = SyncPhase.Failed, Error = message, WaitingRelay = false });
        _tickToken?.Cancel();
        _relayPoll?.Cancel();
        var dying = _transport; _transport = null;
        dying?.Close();
    }

    private void Teardown()
    {
        _tickToken?.Cancel();
        _relayPoll?.Cancel();
        var code = _roomCode; var host = _roomHost;
        if (code != null && host != null) _ = Task.Run(() => _relay.CancelRoom(code, host));
        _roomCode = null; _roomHost = null;
        _session?.Close(); _session = null;
        var dying = _transport; _transport = null;
        dying?.Close();
        _pendingIndex.Clear();
        _requested.Clear();
        foreach (var assembler in _assemblers.Values) assembler.Abort();
        _assemblers.Clear();
        _serving.Clear();
        var remembered = _identityStore.RememberedDevices();
        Set(_ => new SyncUi
        {
            Remembered = remembered,
            RememberedFingerprints = remembered.ToDictionary(item => item.DeviceId, item => item.Fingerprint),
        });
    }

    private async Task<bool> SendFrame(Func<string> frameJson)
    {
        var session = _session;
        if (session is null || session.State != PairingState.Paired) return false;
        await _sendMutex.WaitAsync().ConfigureAwait(false);
        try
        {
            session.SendFrame(frameJson());
            return true;
        }
        catch (Exception)
        {
            // The session tears itself down on protocol failures.
            return false;
        }
        finally { _sendMutex.Release(); }
    }

    private static string Clip(string? value)
    {
        var text = value ?? "";
        return text.Length > 200 ? text[..200] : text;
    }

    private static long FileLength(string path)
    {
        try { return new FileInfo(path).Length; } catch { return -1; }
    }

    private async Task SendLibraryIndexAsync()
    {
        List<SyncProtocol.LibraryEntry> entries;
        try
        {
            entries = _repository.Load()
                .Select(song => (song, length: FileLength(song.Path)))
                .Where(item => item.length > 0 && item.length <= SyncProtocol.MaxLoanTrackBytes)
                .Select(item => new SyncProtocol.LibraryEntry(
                    TrackId: item.song.Id,
                    Title: Clip(item.song.Title),
                    Artist: Clip(item.song.Artist),
                    Album: Clip(item.song.Album),
                    Duration: double.IsFinite(item.song.Duration) && item.song.Duration >= 0 ? item.song.Duration : 0.0,
                    Size: item.length))
                .Take(SyncProtocol.MaxLibraryEntries)
                .ToList();
        }
        catch (Exception)
        {
            return;
        }
        List<(List<SyncProtocol.LibraryEntry> Entries, bool Complete)> pages;
        try { pages = SyncProtocol.PaginateLibraryIndex(entries); }
        catch (Exception) { return; }
        foreach (var (page, complete) in pages)
        {
            await SendFrame(() => SyncProtocol.EncodeLibraryIndex(page, complete)).ConfigureAwait(false);
        }
    }

    private void OnApplicationFrame(IReadOnlyDictionary<string, object?> frame)
    {
        // Keep ordering deterministic: process frames one at a time.
        _ = Task.Run(async () =>
        {
            await _frameMutex.WaitAsync().ConfigureAwait(false);
            try { await DispatchFrame(frame).ConfigureAwait(false); }
            finally { _frameMutex.Release(); }
        });
    }

    private async Task DispatchFrame(IReadOnlyDictionary<string, object?> frame)
    {
        var parsed = SyncProtocol.ParseApplicationFrame(frame);
        switch (parsed)
        {
            case SyncProtocol.ApplicationFrame.LibraryIndex index:
            {
                if (_pendingIndex.Count + index.Entries.Count > SyncProtocol.MaxLibraryEntries) return;
                _pendingIndex.AddRange(index.Entries);
                if (index.Complete)
                {
                    var all = _pendingIndex.ToList();
                    _pendingIndex.Clear();
                    if (all.Count <= SyncProtocol.MaxLibraryEntries)
                        Set(ui => ui with { RemoteTracks = all, RemoteComplete = true });
                }
                break;
            }
            case SyncProtocol.ApplicationFrame.LoanOffer offer:
            {
                await _serveMutex.WaitAsync().ConfigureAwait(false);
                try
                {
                    foreach (var request in offer.Requests) await Serve(request).ConfigureAwait(false);
                }
                finally { _serveMutex.Release(); }
                break;
            }
            case SyncProtocol.ApplicationFrame.TransferStart start:
            {
                var meta = start.Meta;
                var request = _requested.TryGetValue(meta.LoanId, out var found) ? found : null;
                if (request is null || request.TrackId != meta.TrackId || request.Size != meta.Size)
                {
                    await SendFrame(() => SyncProtocol.EncodeTransferAbort(meta.LoanId, "Unrequested transfer.")).ConfigureAwait(false);
                    return;
                }
                try
                {
                    var directory = _receiveDirectory();
                    _assemblers[meta.LoanId] = new SyncProtocol.TransferAssembler(meta, directory);
                    Set(ui => ui with { Receiving = request.Title ?? meta.TrackId, ReceivingPosition = $"0 of {meta.ChunkCount}" });
                }
                catch (Exception)
                {
                    _requested.TryRemove(meta.LoanId, out _);
                    await SendFrame(() => SyncProtocol.EncodeTransferAbort(meta.LoanId, "Not enough storage.")).ConfigureAwait(false);
                }
                break;
            }
            case SyncProtocol.ApplicationFrame.TransferChunk chunk:
            {
                if (!_assemblers.TryGetValue(chunk.LoanId, out var assembler)) return;
                try
                {
                    var data = Convert.FromBase64String(chunk.Data);
                    assembler.Push(chunk.Index, data);
                    Set(ui => ui with { ReceivingPosition = $"{assembler.ReceivedChunks} of {assembler.Meta.ChunkCount}" });
                }
                catch (Exception)
                {
                    if (_assemblers.TryRemove(chunk.LoanId, out var dead)) dead.Abort();
                    _requested.TryRemove(chunk.LoanId, out _);
                    await SendFrame(() => SyncProtocol.EncodeTransferAbort(chunk.LoanId, "Chunk rejected.")).ConfigureAwait(false);
                    Set(ui => ui with { Receiving = null, Error = "A song could not be received." });
                }
                break;
            }
            case SyncProtocol.ApplicationFrame.TransferComplete complete:
            {
                if (!_assemblers.TryRemove(complete.LoanId, out var assembler)) return;
                _requested.TryRemove(complete.LoanId, out var request);
                try
                {
                    var file = assembler.Finish();
                    ImportReceivedAudio(file, assembler.Meta.Sha256, request?.Title, request?.Artist, null, ExtensionForMime(assembler.Meta.Mime));
                    _onLibraryChanged();
                }
                catch (Exception)
                {
                    assembler.Abort();
                    Set(ui => ui with { Error = "A song could not be received." });
                }
                finally
                {
                    Set(ui => ui with { Receiving = null, ReceivingPosition = "0 of 0" });
                }
                break;
            }
            case SyncProtocol.ApplicationFrame.TransferAbort abort:
            {
                if (_assemblers.TryRemove(abort.LoanId, out var assembler)) assembler.Abort();
                _requested.TryRemove(abort.LoanId, out _);
                Set(ui => ui with { Receiving = null, ReceivingPosition = "0 of 0" });
                break;
            }
            case SyncProtocol.ApplicationFrame.ProtocolError error:
                Set(ui => ui with { Error = $"The other device reported: {error.Message}" });
                break;
            case SyncProtocol.ApplicationFrame.Ping ping:
                await SendFrame(() => SyncProtocol.EncodeFrame(new Dictionary<string, object?>
                {
                    ["type"] = "pong",
                    ["at"] = ping.At,
                })).ConfigureAwait(false);
                break;
            case SyncProtocol.ApplicationFrame.Pong:
                break;
            default:
                break;
        }
    }

    private void ImportReceivedAudio(string tempFile, string sha256, string? title, string? artist, string? album, string extension)
    {
        var audioFolder = _receiveDirectory();
        Directory.CreateDirectory(audioFolder);
        var destination = Path.Combine(audioFolder, sha256 + (string.IsNullOrEmpty(extension) ? "" : "." + extension));
        if (File.Exists(destination))
        {
            try { File.Delete(tempFile); } catch (Exception) { }
        }
        else
        {
            File.Move(tempFile, destination);
        }
        double duration = 0;
        try { duration = Metadata.Read(destination).Duration; } catch (Exception) { }
        var fileName = Path.GetFileName(destination);
        var displayTitle = string.IsNullOrWhiteSpace(title) ? Path.GetFileNameWithoutExtension(destination) : title.Trim();
        var song = new Song(
            sha256,
            displayTitle.Length > 200 ? displayTitle[..200] : displayTitle,
            string.IsNullOrWhiteSpace(artist) ? "Unknown artist" : artist.Trim(),
            string.IsNullOrWhiteSpace(album) ? "Unknown album" : album.Trim(),
            fileName,
            destination,
            duration,
            Artwork: null,
            Linked: false);
        var merged = _repository.Load();
        if (!merged.Any(existing => existing.Id == sha256))
        {
            merged.Add(song);
            _repository.Save(merged);
        }
    }

    private async Task Serve(SyncProtocol.LoanRequest request)
    {
        var session = _session;
        if (session is null || session.State != PairingState.Paired) return;
        if (!_serving.TryAdd(request.LoanId, 1)) return;
        Set(ui => ui with { Serving = _serving.Count });
        try
        {
            var song = _repository.Load().FirstOrDefault(s => s.Id == request.TrackId);
            var path = song?.Path;
            var file = path is not null && File.Exists(path) ? new FileInfo(path) : null;
            if (song is null || file is null)
            {
                await SendFrame(() => SyncProtocol.EncodeTransferAbort(request.LoanId, "Track unavailable.")).ConfigureAwait(false);
                return;
            }
            if (file.Length != request.Size)
            {
                await SendFrame(() => SyncProtocol.EncodeTransferAbort(request.LoanId, "File changed size.")).ConfigureAwait(false);
                return;
            }
            string sha256;
            await using (var stream = File.OpenRead(file.FullName))
            {
                sha256 = Convert.ToHexString(await SHA256.HashDataAsync(stream).ConfigureAwait(false)).ToLowerInvariant();
            }
            var chunkCount = (int)((file.Length + SyncProtocol.DefaultChunkBytes - 1) / SyncProtocol.DefaultChunkBytes);
            var mime = MimeForExtension(file.Extension);
            if (!await SendFrame(() => SyncProtocol.EncodeTransferStart(new SyncProtocol.TransferMeta(
                request.LoanId, request.TrackId, file.Length, sha256,
                SyncProtocol.DefaultChunkBytes, chunkCount, mime))).ConfigureAwait(false))
                throw new InvalidOperationException("The connection closed.");
            await using (var handle = new FileStream(file.FullName, FileMode.Open, FileAccess.Read, FileShare.Read, SyncProtocol.DefaultChunkBytes, FileOptions.SequentialScan))
            {
                var buffer = new byte[SyncProtocol.DefaultChunkBytes];
                var index = 0;
                long position = 0;
                while (position < file.Length)
                {
                    handle.Seek(position, SeekOrigin.Begin);
                    var filled = 0;
                    while (filled < buffer.Length)
                    {
                        var read = await handle.ReadAsync(buffer.AsMemory(filled, buffer.Length - filled)).ConfigureAwait(false);
                        if (read <= 0) break;
                        filled += read;
                    }
                    var chunk = filled == buffer.Length ? buffer : buffer[..filled];
                    if (!await SendFrame(() => SyncProtocol.EncodeTransferChunk(request.LoanId, index, chunk)).ConfigureAwait(false))
                        throw new InvalidOperationException("The connection closed.");
                    index += 1;
                    position += filled;
                }
            }
            if (!await SendFrame(() => SyncProtocol.EncodeTransferComplete(request.LoanId, sha256)).ConfigureAwait(false))
                throw new InvalidOperationException("The connection closed.");
        }
        catch (Exception)
        {
            Set(ui => ui with { Error = "The song could not be sent." });
            await SendFrame(() => SyncProtocol.EncodeTransferAbort(request.LoanId, "The song could not be sent.")).ConfigureAwait(false);
        }
        finally
        {
            _serving.TryRemove(request.LoanId, out _);
            Set(ui => ui with { Serving = _serving.Count });
        }
    }

    private static string ExtensionForMime(string? mime) => mime?.ToLowerInvariant() switch
    {
        "audio/mpeg" => "mp3",
        "audio/wav" or "audio/x-wav" => "wav",
        "audio/mp4" or "audio/x-m4a" or "audio/m4a" => "m4a",
        "audio/ogg" => "ogg",
        "audio/flac" => "flac",
        "audio/opus" => "opus",
        "audio/aac" => "aac",
        "audio/webm" => "webm",
        _ => "audio",
    };

    private static string MimeForExtension(string extension) => extension.ToLowerInvariant() switch
    {
        ".mp3" => "audio/mpeg",
        ".wav" => "audio/wav",
        ".m4a" => "audio/mp4",
        ".ogg" => "audio/ogg",
        ".flac" => "audio/flac",
        ".opus" => "audio/opus",
        ".aac" => "audio/aac",
        ".webm" => "audio/webm",
        _ => "application/octet-stream",
    };
}
