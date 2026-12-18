using System.Globalization;
using System.IO;
using System.Security.Cryptography;
using System.Text;
using System.Text.RegularExpressions;

namespace Wave.Windows.Sync;

/**
 * The v2 application-frame layer: framing, strict validation, pagination and the
 * chunked-transfer assembler. Mirrors src/sync/protocol.ts and WaveProtocol.kt.
 * Frames arrive already sealed by PairingSession; this layer is what turns them
 * into trusted objects. Every bound here is identical to the other platforms.
 */
public static class SyncProtocol
{
    public const int DefaultChunkBytes = 24 * 1024;
    public const long MaxLoanTrackBytes = 200L * 1024 * 1024;
    public const int MaxLibraryEntries = 50_000;
    public const int MaxFrameBytes = 96 * 1024;
    public const int LibraryPageBytes = 30 * 1024;
    public const double MaxDurationSeconds = 86_400.0;

    private static readonly Regex IdPattern = new("^[A-Za-z0-9_-]{1,72}$", RegexOptions.Compiled, TimeSpan.FromSeconds(1));
    private static readonly Regex Sha256Pattern = new("^[0-9a-f]{64}$", RegexOptions.Compiled, TimeSpan.FromSeconds(1));
    private static readonly Regex Base64Pattern = new("^[A-Za-z0-9+/]*={0,2}$", RegexOptions.Compiled, TimeSpan.FromSeconds(1));
    private static readonly Regex MimePattern = new("^(audio/[a-z0-9.+-]+|application/octet-stream)$", RegexOptions.Compiled, TimeSpan.FromSeconds(1));

    private static string? Id(object? value) => (value as string) is { } s && IdPattern.IsMatch(s) ? s : null;

    private static string? Text(object? value, int max) =>
        (value as string) is { } s && s.Length <= max ? s : null;

    private static long? Count(object? value, long max) =>
        SyncJson.AsDouble(value) is { } d && d >= 0 && d <= max && d == Math.Floor(d) ? (long)d : null;

    private static int? CountInt(object? value, long max) =>
        Count(value, max) is { } l && l <= int.MaxValue ? (int)l : null;

    private static double? Seconds(object? value) =>
        SyncJson.AsDouble(value) is { } d && d >= 0 && d <= MaxDurationSeconds ? d : null;

    public sealed record LibraryEntry(
        string TrackId,
        string Title,
        string Artist,
        string Album,
        double Duration,
        long Size);

    public sealed record TransferMeta(
        string LoanId,
        string TrackId,
        long Size,
        string Sha256,
        int ChunkSize,
        int ChunkCount,
        string? Mime);

    public sealed record LoanRequest(
        string LoanId,
        string TrackId,
        string DeviceId,
        long Size,
        bool Pinned,
        string? Title,
        string? Artist);

    private static LibraryEntry? EntryFromMap(object? raw)
    {
        if (SyncJson.AsObject(raw) is not { } map) return null;
        var trackId = Id(map.GetValueOrDefault("trackId"));
        var title = Text(map.GetValueOrDefault("title"), 200);
        var artist = Text(map.GetValueOrDefault("artist"), 200);
        var album = Text(map.GetValueOrDefault("album"), 200);
        var duration = Seconds(map.GetValueOrDefault("duration"));
        var size = Count(map.GetValueOrDefault("size"), MaxLoanTrackBytes);
        if (trackId is null || title is null || artist is null || album is null || duration is null) return null;
        if (size is null or <= 0) return null;
        return new LibraryEntry(trackId, title, artist, album, duration.Value, size.Value);
    }

    public static Dictionary<string, object?> EntryToMap(LibraryEntry entry) => new()
    {
        ["trackId"] = entry.TrackId,
        ["title"] = entry.Title[..Math.Min(entry.Title.Length, 200)],
        ["artist"] = entry.Artist[..Math.Min(entry.Artist.Length, 200)],
        ["album"] = entry.Album[..Math.Min(entry.Album.Length, 200)],
        ["duration"] = entry.Duration,
        ["size"] = entry.Size,
    };

    private static LoanRequest? RequestFromMap(object? raw)
    {
        if (SyncJson.AsObject(raw) is not { } map) return null;
        var loanId = Id(map.GetValueOrDefault("loanId"));
        var trackId = Id(map.GetValueOrDefault("trackId"));
        var deviceId = Id(map.GetValueOrDefault("deviceId"));
        var size = Count(map.GetValueOrDefault("size"), MaxLoanTrackBytes);
        if (loanId is null || trackId is null || deviceId is null || size is null or <= 0) return null;
        var pinned = map.GetValueOrDefault("pinned") switch
        {
            null => false,
            bool b => b,
            _ => (bool?)null,
        };
        if (pinned is null) return null;
        if (map.ContainsKey("title") && Text(map["title"], 200) is null) return null;
        if (map.ContainsKey("artist") && Text(map["artist"], 200) is null) return null;
        return new LoanRequest(loanId, trackId, deviceId, size.Value, pinned.Value,
            map.GetValueOrDefault("title") as string,
            map.GetValueOrDefault("artist") as string);
    }

    private static Dictionary<string, object?> RequestToMap(LoanRequest request)
    {
        var map = new Dictionary<string, object?>
        {
            ["loanId"] = request.LoanId,
            ["trackId"] = request.TrackId,
            ["deviceId"] = request.DeviceId,
            ["size"] = request.Size,
        };
        if (request.Pinned) map["pinned"] = true;
        if (request.Title is not null) map["title"] = request.Title;
        if (request.Artist is not null) map["artist"] = request.Artist;
        return map;
    }

    private static TransferMeta? TransferMetaFromMap(IReadOnlyDictionary<string, object?> raw)
    {
        var loanId = Id(raw.GetValueOrDefault("loanId"));
        var trackId = Id(raw.GetValueOrDefault("trackId"));
        var size = Count(raw.GetValueOrDefault("size"), MaxLoanTrackBytes);
        var sha256 = Text(raw.GetValueOrDefault("sha256"), 64);
        var chunkSize = CountInt(raw.GetValueOrDefault("chunkSize"), MaxFrameBytes);
        var chunkCount = CountInt(raw.GetValueOrDefault("chunkCount"), (MaxLoanTrackBytes / 1024) + 1);
        var mime = raw.GetValueOrDefault("mime") is { } mimeValue ? Text(mimeValue, 100) : null;
        if (raw.ContainsKey("mime") && raw["mime"] is not null && (mime is null || !MimePattern.IsMatch(mime))) return null;
        if (loanId is null || trackId is null || size is null or <= 0) return null;
        if (sha256 is null || !Sha256Pattern.IsMatch(sha256)) return null;
        if (chunkSize is null or < 1) return null;
        if (chunkCount is null or < 1) return null;
        if ((size.Value + chunkSize.Value - 1) / chunkSize.Value != chunkCount.Value) return null;
        return new TransferMeta(loanId, trackId, size.Value, sha256, chunkSize.Value, chunkCount.Value, mime);
    }

    /// <summary>Validated application frames. Anything else is refused by the engine.</summary>
    public abstract record ApplicationFrame
    {
        public sealed record LibraryIndex(List<LibraryEntry> Entries, bool Complete) : ApplicationFrame;
        public sealed record LoanOffer(List<LoanRequest> Requests) : ApplicationFrame;
        public sealed record TransferStart(TransferMeta Meta) : ApplicationFrame;
        public sealed record TransferChunk(string LoanId, int Index, string Data) : ApplicationFrame;
        public sealed record TransferComplete(string LoanId, string Sha256) : ApplicationFrame;
        public sealed record TransferAbort(string LoanId, string Reason) : ApplicationFrame;
        public sealed record ProtocolError(string Code, string Message) : ApplicationFrame;
        public sealed record Ping(long At) : ApplicationFrame;
        public sealed record Pong(long At) : ApplicationFrame;
    }

    public static ApplicationFrame? ParseApplicationFrame(IReadOnlyDictionary<string, object?> raw)
    {
        if (raw.GetValueOrDefault("type") is not string type) return null;
        switch (type)
        {
            case "library-index":
            {
                if (SyncJson.AsList(raw.GetValueOrDefault("entries")) is not { } list) return null;
                if (list.Count > MaxLibraryEntries) return null;
                var entries = new List<LibraryEntry>(list.Count);
                foreach (var item in list)
                {
                    var entry = EntryFromMap(item);
                    if (entry is null) return null;
                    entries.Add(entry);
                }
                return new ApplicationFrame.LibraryIndex(entries, raw.GetValueOrDefault("complete") is true);
            }
            case "loan-offer":
            {
                if (SyncJson.AsList(raw.GetValueOrDefault("requests")) is not { } list) return null;
                if (list.Count > MaxLibraryEntries) return null;
                var requests = new List<LoanRequest>(list.Count);
                foreach (var item in list)
                {
                    var request = RequestFromMap(item);
                    if (request is null) return null;
                    requests.Add(request);
                }
                return new ApplicationFrame.LoanOffer(requests);
            }
            case "transfer-start":
            {
                var meta = TransferMetaFromMap(raw);
                return meta is null ? null : new ApplicationFrame.TransferStart(meta);
            }
            case "transfer-chunk":
            {
                var loanId = Id(raw.GetValueOrDefault("loanId"));
                var index = CountInt(raw.GetValueOrDefault("index"), (MaxLoanTrackBytes / 1024) + 1);
                var data = Text(raw.GetValueOrDefault("data"), MaxFrameBytes);
                if (loanId is null || index is null || data is null || !Base64Pattern.IsMatch(data)) return null;
                return new ApplicationFrame.TransferChunk(loanId, index.Value, data);
            }
            case "transfer-complete":
            {
                var loanId = Id(raw.GetValueOrDefault("loanId"));
                var sha256 = Text(raw.GetValueOrDefault("sha256"), 64);
                if (loanId is null || sha256 is null || !Sha256Pattern.IsMatch(sha256)) return null;
                return new ApplicationFrame.TransferComplete(loanId, sha256);
            }
            case "transfer-abort":
            {
                var loanId = Id(raw.GetValueOrDefault("loanId"));
                var reason = Text(raw.GetValueOrDefault("reason"), 200);
                return loanId is null || reason is null ? null : new ApplicationFrame.TransferAbort(loanId, reason);
            }
            case "error":
            {
                var code = Text(raw.GetValueOrDefault("code"), 64);
                var message = Text(raw.GetValueOrDefault("message"), 300);
                return code is null || message is null ? null : new ApplicationFrame.ProtocolError(code, message);
            }
            case "ping":
            case "pong":
            {
                var at = Count(raw.GetValueOrDefault("at"), long.MaxValue);
                if (at is null) return null;
                return type == "ping" ? new ApplicationFrame.Ping(at.Value) : new ApplicationFrame.Pong(at.Value);
            }
            default:
                return null;
        }
    }

    /// <summary>Serialise a frame, enforcing the shared transport limit.</summary>
    public static string EncodeFrame(IDictionary<string, object?> frame)
    {
        var body = new Dictionary<string, object?> { ["v"] = 2 };
        foreach (var pair in frame) body[pair.Key] = pair.Value;
        var raw = SyncJson.Write(body);
        if (Encoding.UTF8.GetByteCount(raw) > MaxFrameBytes)
            throw new InvalidOperationException("Frame exceeds the transport limit.");
        return raw;
    }

    public static string EncodeLibraryIndex(IEnumerable<LibraryEntry> entries, bool complete) =>
        EncodeFrame(new Dictionary<string, object?>
        {
            ["type"] = "library-index",
            ["entries"] = entries.Select(entry => (object?)EntryToMap(entry)).ToList(),
            ["complete"] = complete,
        });

    public static string EncodeLoanOffer(IEnumerable<LoanRequest> requests) =>
        EncodeFrame(new Dictionary<string, object?>
        {
            ["type"] = "loan-offer",
            ["requests"] = requests.Select(request => (object?)RequestToMap(request)).ToList(),
        });

    public static string EncodeTransferStart(TransferMeta meta)
    {
        var frame = new Dictionary<string, object?>
        {
            ["type"] = "transfer-start",
            ["loanId"] = meta.LoanId,
            ["trackId"] = meta.TrackId,
            ["size"] = meta.Size,
            ["sha256"] = meta.Sha256,
            ["chunkSize"] = meta.ChunkSize,
            ["chunkCount"] = meta.ChunkCount,
        };
        if (meta.Mime is not null) frame["mime"] = meta.Mime;
        return EncodeFrame(frame);
    }

    public static string EncodeTransferChunk(string loanId, int index, byte[] data) =>
        EncodeFrame(new Dictionary<string, object?>
        {
            ["type"] = "transfer-chunk",
            ["loanId"] = loanId,
            ["index"] = index,
            ["data"] = Convert.ToBase64String(data),
        });

    public static string EncodeTransferComplete(string loanId, string sha256) =>
        EncodeFrame(new Dictionary<string, object?>
        {
            ["type"] = "transfer-complete",
            ["loanId"] = loanId,
            ["sha256"] = sha256,
        });

    public static string EncodeTransferAbort(string loanId, string reason) =>
        EncodeFrame(new Dictionary<string, object?>
        {
            ["type"] = "transfer-abort",
            ["loanId"] = loanId,
            ["reason"] = reason[..Math.Min(reason.Length, 200)],
        });

    /// <summary>Split an index into bounded pages. Always at least one page; the last one is complete.</summary>
    public static List<(List<LibraryEntry> Entries, bool Complete)> PaginateLibraryIndex(
        IReadOnlyList<LibraryEntry> entries,
        int budgetBytes = MaxFrameBytes - 1024)
    {
        if (entries.Count > MaxLibraryEntries) throw new ArgumentException($"An index cannot exceed {MaxLibraryEntries} songs.", nameof(entries));
        if (budgetBytes < 1024) throw new ArgumentException("Invalid page budget.", nameof(budgetBytes));
        var pages = new List<List<LibraryEntry>>();
        var page = new List<LibraryEntry>();
        var used = 128;
        foreach (var entry in entries)
        {
            var size = Encoding.UTF8.GetByteCount(SyncJson.Write(EntryToMap(entry))) + 1;
            if (size > budgetBytes - 128) throw new InvalidOperationException("A library entry is too large to transfer.");
            if (used + size > budgetBytes && page.Count > 0)
            {
                pages.Add(page);
                page = new List<LibraryEntry>();
                used = 128;
            }
            page.Add(entry);
            used += size;
        }
        if (page.Count > 0) pages.Add(page);
        if (pages.Count == 0) pages.Add(new List<LibraryEntry>());
        var result = new List<(List<LibraryEntry>, bool)>(pages.Count);
        for (var index = 0; index < pages.Count; index++) result.Add((pages[index], index == pages.Count - 1));
        return result;
    }

    public static string Sha256Hex(byte[] bytes) =>
        Convert.ToHexString(SHA256.HashData(bytes)).ToLowerInvariant();

    /// <summary>
    /// Length-independent comparison for secrets and digests: walks the whole
    /// input instead of bailing out at the first difference. Lengths of the
    /// two inputs are not secret.
    /// </summary>
    internal static bool ConstantTimeEquals(string a, string b)
    {
        if (a.Length != b.Length) return false;
        var diff = 0;
        for (var index = 0; index < a.Length; index++) diff |= a[index] ^ b[index];
        return diff == 0;
    }

    /// <summary>
    /// Out-of-order chunk assembler. Chunks land in a temporary file next to the
    /// destination (never in memory); duplicates and out-of-range indices are
    /// refused; completion is verified by size and SHA-256 before the file is
    /// handed over.
    /// </summary>
    public sealed class TransferAssembler
    {
        private readonly TransferMeta _meta;
        private readonly string _temporary;
        private readonly FileStream _stream;
        private readonly byte[] _received;

        public TransferMeta Meta => _meta;
        public int ReceivedChunks { get; private set; }
        public double Progress => _meta.ChunkCount == 0 ? 1.0 : (double)ReceivedChunks / _meta.ChunkCount;
        public string TempFile => _temporary;

        public TransferAssembler(TransferMeta meta, string directory)
        {
            if (!Directory.Exists(directory)) throw new ArgumentException("Receive directory does not exist.", nameof(directory));
            if (meta.Size > MaxLoanTrackBytes) throw new ArgumentException("The song is too large.", nameof(meta));
            _meta = meta;
            _temporary = Path.Combine(directory, ".wave-receive-" + Guid.NewGuid().ToString("N") + ".tmp");
            _stream = new FileStream(_temporary, FileMode.CreateNew, FileAccess.Write, FileShare.None, 64 * 1024);
            _stream.SetLength(meta.Size);
            _received = new byte[meta.ChunkCount];
        }

        public void Push(int index, byte[] data)
        {
            if (index < 0 || index >= _meta.ChunkCount) throw new ArgumentException("Chunk index out of range.", nameof(index));
            if (_received[index] != 0) throw new ArgumentException("Chunk already received.", nameof(index));
            var offset = (long)index * _meta.ChunkSize;
            var expected = (int)Math.Min(_meta.ChunkSize, _meta.Size - offset);
            if (data.Length != expected) throw new ArgumentException("Unexpected chunk length.", nameof(data));
            _stream.Position = offset;
            _stream.Write(data, 0, data.Length);
            _received[index] = 1;
            ReceivedChunks += 1;
        }

        /// <summary>Verifies size and SHA-256 of the assembled file and hands it over.</summary>
        public string Finish()
        {
            if (ReceivedChunks != _meta.ChunkCount) throw new InvalidOperationException("Transfer is incomplete.");
            _stream.Flush(flushToDisk: true);
            _stream.Dispose();
            using var hash = SHA256.Create();
            using var input = File.OpenRead(_temporary);
            var buffer = new byte[64 * 1024];
            int read;
            while ((read = input.Read(buffer, 0, buffer.Length)) > 0) hash.TransformBlock(buffer, 0, read, null, 0);
            hash.TransformFinalBlock(Array.Empty<byte>(), 0, 0);
            var actual = Convert.ToHexString(hash.Hash ?? throw new InvalidOperationException("Hash failed.")).ToLowerInvariant();
            if (!ConstantTimeEquals(actual, _meta.Sha256)) throw new InvalidOperationException("Received audio is corrupted.");
            return _temporary;
        }

        public void Abort()
        {
            try { _stream.Dispose(); } catch { /* best effort */ }
            try { if (File.Exists(_temporary)) File.Delete(_temporary); } catch { /* best effort */ }
        }
    }
}
