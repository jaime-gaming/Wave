using System.IO;
using System.Net.Http;
using System.Text;
using System.Text.RegularExpressions;

namespace Wave.Windows.Sync;

/**
 * The optional rendezvous service from docs/PAIRING.md: a six-digit locator
 * for the WebRTC offer and answer. It is not authentication; the SAS
 * comparison is. Rooms expire after two minutes. Fails closed and fast.
 * Mirrors src/sync/rendezvous.ts and WaveRelayClient.kt.
 */
public sealed class SyncRelayClient
{
    private readonly string _base;
    private readonly HttpClient _http;

    public sealed record Room(string Code, string Host);
    public sealed record Joined(string Offer, string Guest);
    public sealed record TurnGrant(IReadOnlyList<string> Urls, string Username, string Credential, long Ttl);

    private static readonly Regex TurnGrantUrlPattern = new(@"^turns?:[a-z0-9][a-z0-9.-]{0,252}[a-z0-9](:([0-9]{1,5}))?(\?transport=(udp|tcp))?$", RegexOptions.Compiled | RegexOptions.IgnoreCase, TimeSpan.FromSeconds(1));
    // coturn REST usernames look like "<expiry>:wave"; Cloudflare Realtime TURN
    // mints its own opaque printable tokens, so accept any bounded printable ASCII.
    private static readonly Regex TurnUsernamePattern = new(@"^[!-~]{1,384}$", RegexOptions.Compiled, TimeSpan.FromSeconds(1));

    /// <summary>
    /// Ephemeral TURN credentials minted by the relay (coturn REST scheme).
    /// Null when the deployment has no relay configured or the grant is
    /// malformed; callers fall back to STUN-only and linking still works.
    /// </summary>
    public TurnGrant? MintTurnGrant()
    {
        try
        {
            var parsed = Post("turn", new Dictionary<string, string>(), timeoutMs: 4000);
            if (parsed.GetValueOrDefault("configured") is not bool configured || !configured) return null;
            if (parsed.GetValueOrDefault("urls") is not System.Collections.IList rawUrls) return null;
            var urls = new List<string>();
            foreach (var item in rawUrls)
            {
                if (item is not string value) return null;
                urls.Add(value);
            }
            if (urls.Count < 1 || urls.Count > 8) return null;
            foreach (var url in urls)
            {
                var match = TurnGrantUrlPattern.Match(url);
                if (!match.Success) return null;
                var portText = match.Groups[2].Value;
                if (portText.Length > 0 && (!int.TryParse(portText, out var port) || port < 1 || port > 65535)) return null;
            }
            var username = parsed.GetValueOrDefault("username") as string;
            if (username is null || !TurnUsernamePattern.IsMatch(username)) return null;
            var credential = parsed.GetValueOrDefault("credential") as string;
            if (credential is null || credential.Length < 1 || credential.Length > 1024) return null;
            if (parsed.GetValueOrDefault("ttl") is not long ttl || ttl < 60 || ttl > 86400) return null;
            return new TurnGrant(urls, username, credential, ttl);
        }
        catch (Exception)
        {
            return null;
        }
    }

    public SyncRelayClient(string? baseUrl = null, HttpClient? http = null)
    {
        _base = baseUrl ?? "https://wave.jaime-gaming.com/api/pair";
        _http = http ?? new HttpClient { Timeout = TimeSpan.FromSeconds(5) };
    }

    private static readonly Regex CodePattern = new(@"^\d{6}$", RegexOptions.Compiled, TimeSpan.FromSeconds(1));
    private static readonly Regex HostPattern = new(@"^[0-9a-f]{48}$", RegexOptions.Compiled, TimeSpan.FromSeconds(1));
    private static readonly Regex SignalPattern = new(@"^wave1\.[dp]\.[A-Za-z0-9_-]{1,24000}$", RegexOptions.Compiled, TimeSpan.FromSeconds(1));

    private Dictionary<string, object?> Post(string action, IDictionary<string, string> body, int timeoutMs = 5000)
    {
        var bodyMap = new Dictionary<string, object?>(body.Count);
        foreach (var (key, value) in body) bodyMap[key] = value;
        var payload = SyncJson.Write(bodyMap);
        using var cts = new CancellationTokenSource(timeoutMs);
        var request = new HttpRequestMessage(HttpMethod.Post, $"{_base}/{action}")
        {
            Content = new StringContent(payload, Encoding.UTF8, "application/json"),
        };
        HttpResponseMessage response;
        try
        {
            response = _http.Send(request, cts.Token);
        }
        catch (Exception error) when (error is not OperationCanceledException || cts.IsCancellationRequested)
        {
            throw new HttpRequestException("That code is no longer available. Ask for a new one.", error);
        }
        using (response)
        {
            if (!response.IsSuccessStatusCode)
                throw new HttpRequestException("That code is no longer available. Ask for a new one.");
            // The relay only ever answers with a tiny JSON document; read at
            // most 24_001 bytes so an unbounded body is never buffered fully.
            using var stream = response.Content.ReadAsStream(cts.Token);
            using var buffer = new MemoryStream();
            var chunk = new byte[4096];
            var total = 0;
            while (true)
            {
                var read = stream.Read(chunk, 0, chunk.Length);
                if (read <= 0) break;
                total += read;
                if (total > 24_000)
                    throw new HttpRequestException("That code is no longer available. Ask for a new one.");
                buffer.Write(chunk, 0, read);
            }
            var text = Encoding.UTF8.GetString(buffer.GetBuffer(), 0, (int)buffer.Length);
            if (SyncJson.Parse(text) is not Dictionary<string, object?> parsed)
                throw new HttpRequestException("That code is no longer available. Ask for a new one.");
            return parsed;
        }
    }

    public Room CreateRoom(string offer)
    {
        var result = Post("create", new Dictionary<string, string> { ["offer"] = offer });
        var code = result.GetValueOrDefault("code") as string;
        var host = result.GetValueOrDefault("host") as string;
        if (code is null || !CodePattern.IsMatch(code)) throw new HttpRequestException("unavailable");
        if (host is null || !HostPattern.IsMatch(host)) throw new HttpRequestException("unavailable");
        return new Room(code, host);
    }

    public Joined JoinRoom(string code)
    {
        var result = Post("join", new Dictionary<string, string> { ["code"] = code });
        var offer = result.GetValueOrDefault("offer") as string;
        var guest = result.GetValueOrDefault("guest") as string;
        if (offer is null || !SignalPattern.IsMatch(offer)) throw new HttpRequestException("unavailable");
        if (guest is null || !HostPattern.IsMatch(guest)) throw new HttpRequestException("unavailable");
        return new Joined(offer, guest);
    }

    public void AnswerRoom(string code, string guest, string answer)
    {
        Post("answer", new Dictionary<string, string> { ["code"] = code, ["guest"] = guest, ["answer"] = answer });
    }

    /// <summary>null while nobody has joined yet.</summary>
    public string? PollRoom(string code, string host)
    {
        var result = Post("poll", new Dictionary<string, string> { ["code"] = code, ["host"] = host });
        if (result.GetValueOrDefault("waiting") is true) return null;
        var answer = result.GetValueOrDefault("answer") as string;
        if (answer is null || !SignalPattern.IsMatch(answer)) throw new HttpRequestException("unavailable");
        return answer;
    }

    public void CancelRoom(string code, string host)
    {
        try { Post("cancel", new Dictionary<string, string> { ["code"] = code, ["host"] = host }, timeoutMs: 3000); }
        catch (Exception) { /* the room expires on its own */ }
    }
}
