using System.IO;
using System.IO.Compression;
using System.Text;

namespace Wave.Windows.Sync;

/**
 * The signalling envelope codec. `wave1.d.` is deflate-compressed (zlib wrapper,
 * matching the web client's CompressionStream and Java's Deflater), `wave1.p.`
 * is raw. Mirrors src/sync/signal.ts and WaveSignal.kt / PairingSignal.kt.
 * Decoding is bounded; this does not establish or trust a connection.
 */
public static class SyncSignal
{
    public const int MaxSignalChars = 24_000;

    public static string? EncodePairingSignal(string json)
    {
        var bytes = Encoding.UTF8.GetBytes(json);
        if (bytes.Length > MaxSignalChars) return null;
        try
        {
            using var output = new MemoryStream();
            using (var zlib = new ZLibStream(output, CompressionLevel.Fastest, leaveOpen: true))
            {
                zlib.Write(bytes, 0, bytes.Length);
            }
            var compressed = "wave1.d." + Base64Url(output.ToArray());
            if (compressed.Length <= MaxSignalChars) return compressed;
            var plain = "wave1.p." + Base64Url(bytes);
            return plain.Length <= MaxSignalChars ? plain : null;
        }
        catch (Exception)
        {
            var plain = "wave1.p." + Base64Url(bytes);
            return plain.Length <= MaxSignalChars ? plain : null;
        }
    }

    public static string? DecodePairingSignal(string input)
    {
        var value = new StringBuilder(input.Length);
        foreach (var ch in input)
        {
            if (!char.IsWhiteSpace(ch)) value.Append(ch);
        }
        if (value.Length > MaxSignalChars) return null;
        var match = System.Text.RegularExpressions.Regex.Match(
            value.ToString(),
            @"^wave1\.([dp])\.([A-Za-z0-9_-]+)$",
            System.Text.RegularExpressions.RegexOptions.CultureInvariant,
            TimeSpan.FromSeconds(1));
        if (!match.Success) return null;
        byte[] bytes;
        try { bytes = Convert.FromBase64String(FromBase64Url(match.Groups[2].Value)); }
        catch (FormatException) { return null; }
        var alphabet = match.Groups[1].Value;
        byte[] payload;
        if (alphabet == "p")
        {
            payload = bytes;
        }
        else
        {
            try
            {
                using var inputStream = new MemoryStream(bytes);
                using var zlib = new ZLibStream(inputStream, CompressionMode.Decompress);
                using var output = new MemoryStream();
                var buffer = new byte[4096];
                int read;
                while ((read = zlib.Read(buffer, 0, buffer.Length)) > 0)
                {
                    output.Write(buffer, 0, read);
                    if (output.Length > MaxSignalChars) return null;
                }
                payload = output.ToArray();
            }
            catch (InvalidDataException) { return null; }
        }
        if (payload.Length > MaxSignalChars) return null;
        try
        {
            return new UTF8Encoding(encoderShouldEmitUTF8Identifier: false, throwOnInvalidBytes: true).GetString(payload);
        }
        catch (DecoderFallbackException) { return null; }
    }

    /// <summary>Encodes the signal envelope both directions share with the other platforms.</summary>
    public static string WireJson(string mode, string type, string sdp) =>
        SyncJson.Write(new Dictionary<string, object?>
        {
            ["description"] = new Dictionary<string, object?> { ["type"] = type, ["sdp"] = sdp },
            ["candidates"] = new List<object?>(),
            ["mode"] = mode,
        });

    /// <summary>Validates a decoded signal envelope. Returns (mode, sdp) or null when malformed.</summary>
    public static (string Mode, string Sdp)? ReadWire(object? decoded)
    {
        if (SyncJson.AsObject(decoded) is not { } wire) return null;
        if (wire.GetValueOrDefault("mode") is not string mode || (mode != "offer" && mode != "answer")) return null;
        if (SyncJson.AsObject(wire.GetValueOrDefault("description")) is not { } description) return null;
        if (description.GetValueOrDefault("type") as string != mode) return null;
        if (description.GetValueOrDefault("sdp") is not string sdp) return null;
        if (SyncJson.AsList(wire.GetValueOrDefault("candidates")) is not { } candidates || candidates.Count > 256) return null;
        return (mode, sdp);
    }

    /// <summary>Validates the rendezvous code shape (six digits, optionally "123 456" or "123-456").</summary>
    public static string? ReadConnectionCode(string input)
    {
        var value = input.Trim();
        if (System.Text.RegularExpressions.Regex.IsMatch(value, @"^[0-9]{6}$", System.Text.RegularExpressions.RegexOptions.CultureInvariant, TimeSpan.FromSeconds(1)))
            return value;
        var match = System.Text.RegularExpressions.Regex.Match(value, @"^([0-9]{3})[ -]([0-9]{3})$", System.Text.RegularExpressions.RegexOptions.CultureInvariant, TimeSpan.FromSeconds(1));
        return match.Success ? match.Groups[1].Value + match.Groups[2].Value : null;
    }

    private static string Base64Url(byte[] bytes) =>
        Convert.ToBase64String(bytes).Replace('+', '-').Replace('/', '_').TrimEnd('=');

    private static string FromBase64Url(string value)
    {
        var padded = value.Replace('-', '+').Replace('_', '/');
        switch (padded.Length % 4)
        {
            case 2: padded += "=="; break;
            case 3: padded += "="; break;
        }
        return padded;
    }
}
