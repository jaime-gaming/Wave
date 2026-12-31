using System.Text;
using SIPSorcery.Net;

namespace Wave.Windows.Sync;

public enum LinkTransportState { Idle, Gathering, Waiting, Connecting, Open, Closed }

/**
 * WebRTC data-channel transport for v2 pairing, mirroring src/sync/transport.ts
 * and WaveRtcTransport.kt: non-trickle gathering (candidates land inside the
 * SDP), STUN plus the relay's ephemeral TURN grant when one is available, one ordered channel called `wave-sync`. All callbacks arrive
 * on SIPSorcery's threads; the engine funnels them. Close is idempotent.
 */
public sealed class RtcLinkTransport
{
    public const string StunGoogle = "stun:stun.l.google.com:19302";
    public const string StunCloudflare = "stun:stun.cloudflare.com:3478";
    public const int GatherTimeoutMs = 8_000;
    public const ulong BufferedLowBytes = 256UL * 1024;
    public const ulong BufferedHighBytes = 512UL * 1024;
    public const int BufferedLowWaitMs = 30_000;

    public LinkTransportState State { get; private set; } = LinkTransportState.Idle;
    public Action<string>? OnMessage { get; set; }
    public Action<LinkTransportState>? OnState { get; set; }

    private readonly bool _polite;
    private readonly SyncRelayClient.TurnGrant? _turn;
    private RTCPeerConnection? _pc;
    private RTCDataChannel? _channel;
    private string _phase = "new"; // new | preparing | waiting-answer | answered | complete
    private string? _acceptedAnswer;
    private readonly ManualResetEventSlim _opened = new(false);
    private volatile bool _closed;

    public RtcLinkTransport(bool polite, SyncRelayClient.TurnGrant? turn = null)
    {
        _polite = polite;
        _turn = turn;
    }

    private void SetState(LinkTransportState next)
    {
        if (State == LinkTransportState.Closed || State == next) return;
        State = next;
        OnState?.Invoke(next);
        if (next == LinkTransportState.Closed) _opened.Set();
    }

    private RTCPeerConnection CreatePeer()
    {
        var servers = new List<RTCIceServer>
        {
            new RTCIceServer { urls = StunGoogle },
            new RTCIceServer { urls = StunCloudflare },
        };
        // Ephemeral coturn credentials from the relay; lets the link survive
        // symmetric NATs and two different networks. STUN-only otherwise.
        if (_turn is { } grant)
        {
            servers.Add(new RTCIceServer { urls = string.Join(",", grant.Urls), username = grant.Username, credential = grant.Credential });
        }
        var config = new RTCConfiguration
        {
            iceServers = servers,
            X_GatherTimeoutMs = GatherTimeoutMs,
        };
        var pc = new RTCPeerConnection(config);
        pc.oniceconnectionstatechange += (state) =>
        {
            switch (state)
            {
                // No renegotiation path exists after pairing, so ICE cannot
                // restart; a permanent failure closes the session and the
                // devices pair again.
                case RTCIceConnectionState.failed:
                case RTCIceConnectionState.closed:
                    Shutdown();
                    break;
                case RTCIceConnectionState.checking:
                    SetState(LinkTransportState.Connecting);
                    break;
            }
        };
        pc.onconnectionstatechange += (state) =>
        {
            if (state == RTCPeerConnectionState.failed) Shutdown();
        };
        pc.ondatachannel += Attach;
        return pc;
    }

    private void Attach(RTCDataChannel channel)
    {
        var existing = _channel;
        if (State == LinkTransportState.Closed || (existing != null && !ReferenceEquals(existing, channel)))
        {
            try { channel.close(); } catch (Exception) { /* best effort */ }
            return;
        }
        _channel = channel;
        channel.onopen += () =>
        {
            SetState(LinkTransportState.Open);
            _opened.Set();
        };
        channel.onclose += Shutdown;
        channel.onmessage += (_, protocol, data) =>
        {
            if (protocol != DataChannelPayloadProtocols.WebRTC_String) return;
            var text = Encoding.UTF8.GetString(data);
            if (text.Length > 140_512) return;
            OnMessage?.Invoke(text);
        };
    }

    private void Shutdown()
    {
        if (_closed) return;
        _closed = true;
        SetState(LinkTransportState.Closed);
        _opened.Set();
        try { _channel?.close(); } catch (Exception) { /* best effort */ }
        try { _pc?.close(); } catch (Exception) { /* best effort */ }
        _pc = null;
    }

    public void Close() => Shutdown();

    private static RTCSessionDescriptionInit Description(string mode, string sdp) => new()
    {
        type = mode == "offer" ? RTCSdpType.offer : RTCSdpType.answer,
        sdp = sdp,
    };

    private string WireFromLocal(string mode, string sdp) =>
        SyncSignal.WireJson(mode, mode, sdp);

    public async Task<string> LocalCodeAsync()
    {
        if (State == LinkTransportState.Closed) throw new InvalidOperationException("The connection closed.");
        if (_polite) throw new InvalidOperationException("This connection has already started. Start again if needed.");
        if (_phase != "new") throw new InvalidOperationException("This connection has already started. Start again if needed.");
        _phase = "preparing";
        try
        {
            var pc = CreatePeer();
            _pc = pc;
            var channel = await pc.createDataChannel("wave-sync", new RTCDataChannelInit { ordered = true }).ConfigureAwait(false);
            Attach(channel);
            SetState(LinkTransportState.Gathering);
            // X_WaitForIceGatheringToComplete blocks until gathering completes (or the
            // 8s gather timeout), so the SDP carries the candidates: non-trickle.
            var offer = pc.createOffer(new RTCOfferOptions { X_WaitForIceGatheringToComplete = true });
            // SIPSorcery's setLocalDescription returns a non-generic Task; it throws on failure.
            await pc.setLocalDescription(offer).ConfigureAwait(false);
            var code = SyncSignal.EncodePairingSignal(WireFromLocal("offer", offer.sdp))
                ?? throw new InvalidOperationException("That signalling message is too large.");
            _phase = "waiting-answer";
            SetState(LinkTransportState.Waiting);
            return code;
        }
        catch (Exception)
        {
            Shutdown();
            throw;
        }
    }

    public async Task<string?> AcceptCodeAsync(string code)
    {
        if (State == LinkTransportState.Closed) throw new InvalidOperationException("The connection closed.");
        var decoded = SyncSignal.DecodePairingSignal(code)
            ?? throw new ArgumentException("That code could not be read.");
        object? parsed;
        try { parsed = SyncJson.Parse(decoded); }
        catch (ArgumentException) { parsed = null; }
        var wire = SyncSignal.ReadWire(parsed)
            ?? throw new ArgumentException("Invalid connection code. Ask the other device for a new one.");
        var (mode, sdp) = wire;
        switch (mode)
        {
            case "offer":
            {
                if (!_polite) throw new InvalidOperationException("This is the first link. Use the reply from the other device instead.");
                if (_phase != "new") throw new InvalidOperationException("This connection has already started. Start again if needed.");
                _phase = "answering";
                SetState(LinkTransportState.Connecting);
                try
                {
                    var pc = CreatePeer();
                    _pc = pc;
                    var setRemote = pc.setRemoteDescription(Description("offer", sdp));
                    if (setRemote != SetDescriptionResultEnum.OK)
                        throw new InvalidOperationException("The devices could not use this link. Start again on both devices.");
                    var answer = pc.createAnswer(new RTCAnswerOptions { X_WaitForIceGatheringToComplete = true });
                    await pc.setLocalDescription(answer).ConfigureAwait(false);
                    var reply = SyncSignal.EncodePairingSignal(WireFromLocal("answer", answer.sdp))
                        ?? throw new InvalidOperationException("That signalling message is too large.");
                    _phase = "answered";
                    SetState(LinkTransportState.Waiting);
                    return reply;
                }
                catch (InvalidOperationException error) when (error.Message == "That signalling message is too large.")
                {
                    Shutdown();
                    throw;
                }
                catch (Exception)
                {
                    Shutdown();
                    throw new InvalidOperationException("The devices could not use this link. Start again on both devices.");
                }
            }
            default:
            {
                if (!_polite && _phase == "complete" && _acceptedAnswer == code) return null;
                if (_polite) throw new InvalidOperationException("Open the first device where you started, then paste this reply there.");
                if (_phase != "waiting-answer")
                    throw new InvalidOperationException("Open the first device where you started, then paste this reply there.");
                SetState(LinkTransportState.Connecting);
                try
                {
                    var setRemote = _pc?.setRemoteDescription(Description("answer", sdp))
                        ?? throw new InvalidOperationException("The devices could not use this link. Start again on both devices.");
                    if (setRemote != SetDescriptionResultEnum.OK)
                        throw new InvalidOperationException("The devices could not use this link. Start again on both devices.");
                    _acceptedAnswer = code;
                    _phase = "complete";
                    return null;
                }
                catch (Exception)
                {
                    Shutdown();
                    throw new InvalidOperationException("The devices could not use this link. Start again on both devices.");
                }
            }
        }
    }

    public async Task SendAsync(string payload)
    {
        if (State == LinkTransportState.Closed) throw new InvalidOperationException("The connection closed.");
        var open = _channel;
        if (open == null || open.readyState != RTCDataChannelState.open)
        {
            if (_closed) throw new InvalidOperationException("The connection closed.");
            // Never block a thread on the channel opening: poll with delays so the
            // SendAsync caller stays asynchronous end to end.
            var openDeadline = DateTimeOffset.UtcNow.AddSeconds(30);
            while (!_opened.IsSet && !_closed && DateTimeOffset.UtcNow < openDeadline)
                await Task.Delay(100).ConfigureAwait(false);
            if (!_opened.IsSet)
                throw new InvalidOperationException("The connection closed.");
        }
        var active = _channel ?? throw new InvalidOperationException("The connection closed.");
        if (State != LinkTransportState.Open || active.readyState != RTCDataChannelState.open)
            throw new InvalidOperationException("The connection closed.");
        var deadline = DateTimeOffset.UtcNow.ToUnixTimeMilliseconds() + BufferedLowWaitMs;
        while (active.bufferedAmount > BufferedHighBytes)
        {
            if (State == LinkTransportState.Closed) throw new InvalidOperationException("The connection closed.");
            if (DateTimeOffset.UtcNow.ToUnixTimeMilliseconds() > deadline)
                throw new InvalidOperationException("The song could not be sent in time.");
            await Task.Delay(50).ConfigureAwait(false);
        }
        if (State == LinkTransportState.Closed) throw new InvalidOperationException("The connection closed.");
        var bytes = Encoding.UTF8.GetByteCount(payload);
        if (bytes > 140_512) throw new InvalidOperationException("Frame exceeds the transport limit.");
        try
        {
            active.send(payload);
        }
        catch (ApplicationException)
        {
            throw new InvalidOperationException("Frame exceeds the transport limit.");
        }
        catch (Exception)
        {
            throw new InvalidOperationException("The connection closed.");
        }
    }
}
