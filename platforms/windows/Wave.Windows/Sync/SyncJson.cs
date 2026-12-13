using System.Globalization;
using System.Text;

namespace Wave.Windows.Sync;

/// <summary>
/// Bounded, strict JSON codec for the flat frames used by the v2 pairing
/// session. Mirrors src/sync/session.ts (web) and SyncJson in PairingSession.kt.
/// Frame numbers arrive as doubles; callers cast via [AsLong]/[AsInt].
/// </summary>
public static class SyncJson
{
    public const int MaxInputChars = 140_512;
    public const int MaxDepth = 16;

    public static object? Parse(string input)
    {
        if (input.Length > MaxInputChars) throw new ArgumentException("JSON input exceeds the frame limit.");
        return new JsonReader(input).Parse();
    }

    private static string Escape(string value)
    {
        var builder = new StringBuilder(value.Length + 16);
        builder.Append('"');
        foreach (var ch in value)
        {
            switch (ch)
            {
                case '"': builder.Append("\\\""); break;
                case '\\': builder.Append("\\\\"); break;
                case '\b': builder.Append("\\b"); break;
                case '\f': builder.Append("\\f"); break;
                case '\n': builder.Append("\\n"); break;
                case '\r': builder.Append("\\r"); break;
                case '\t': builder.Append("\\t"); break;
                default:
                    if (ch < 0x20) builder.Append("\\u").Append(((int)ch).ToString("x4", CultureInfo.InvariantCulture));
                    else builder.Append(ch);
                    break;
            }
        }
        builder.Append('"');
        return builder.ToString();
    }

    public static string Write(object? value) => value switch
    {
        null => "null",
        string s => Escape(s),
        bool b => b ? "true" : "false",
        int i => i.ToString(CultureInfo.InvariantCulture),
        long l => l.ToString(CultureInfo.InvariantCulture),
        double d => d.ToString("R", CultureInfo.InvariantCulture),
        IReadOnlyDictionary<string, object?> map => "{" + string.Join(",", map.Select(pair => Escape(pair.Key) + ":" + Write(pair.Value))) + "}",
        IList<object?> list => "[" + string.Join(",", list.Select(Write)) + "]",
        _ => throw new ArgumentException($"Cannot encode {value.GetType()}."),
    };

    private static void Error(string message) => throw new ArgumentException(message);

    private sealed class JsonReader
    {
        private readonly string _input;
        private int _index;

        public JsonReader(string input) => _input = input;

        public object? Parse()
        {
            var result = ParseValue(0);
            SkipWs();
            if (_index != _input.Length) Error($"Trailing data at {_index}");
            return result;
        }

        private char Peek() => _index < _input.Length ? _input[_index] : '\0';

        private void SkipWs()
        {
            while (_index < _input.Length && _input[_index] is ' ' or '\t' or '\r' or '\n') _index++;
        }

        private void Expect(char match)
        {
            SkipWs();
            if (Peek() != match) Error($"Expected '{match}' at {_index}");
            _index++;
        }

        private void Literal(string word)
        {
            if (!_input.AsSpan(_index).StartsWith(word, StringComparison.Ordinal)) Error($"Invalid literal at {_index}");
            _index += word.Length;
        }

        private object? ParseValue(int depth)
        {
            if (depth > MaxDepth) Error("JSON nesting too deep");
            SkipWs();
            var peek = Peek();
            switch (peek)
            {
                case '{': return ParseObject(depth);
                case '[': return ParseArray(depth);
                case '"': return ParseString();
                case 't': Literal("true"); return true;
                case 'f': Literal("false"); return false;
                case 'n': Literal("null"); return null;
                case '-':
                case >= '0' and <= '9': return ParseNumber();
                default: Error($"Unexpected character '{peek}' at {_index}"); return null;
            }
        }

        private string ParseString()
        {
            if (_input[_index] != '"') Error($"Expected string at {_index}");
            _index++;
            var builder = new StringBuilder();
            while (true)
            {
                if (_index >= _input.Length) Error("Unterminated string");
                var ch = _input[_index++];
                if (ch == '"') return builder.ToString();
                if (ch == '\\')
                {
                    if (_index >= _input.Length) Error("Unterminated escape");
                    var esc = _input[_index++];
                    switch (esc)
                    {
                        case '"': builder.Append('"'); break;
                        case '\\': builder.Append('\\'); break;
                        case '/': builder.Append('/'); break;
                        case 'b': builder.Append('\b'); break;
                        case 'f': builder.Append('\f'); break;
                        case 'n': builder.Append('\n'); break;
                        case 'r': builder.Append('\r'); break;
                        case 't': builder.Append('\t'); break;
                        case 'u':
                            if (_index + 4 > _input.Length) Error("Bad \\u escape");
                            var code = int.Parse(_input.Substring(_index, 4), NumberStyles.HexNumber, CultureInfo.InvariantCulture);
                            _index += 4;
                            if (code is >= 0xD800 and <= 0xDBFF && _index + 6 <= _input.Length && _input[_index] == '\\' && _input[_index + 1] == 'u')
                            {
                                var low = int.Parse(_input.Substring(_index + 2, 4), NumberStyles.HexNumber, CultureInfo.InvariantCulture);
                                if (low is < 0xDC00 or > 0xDFFF) Error("Lone surrogate");
                                builder.Append(char.ConvertFromUtf32(((code - 0xD800) << 10) + (low - 0xDC00) + 0x10000));
                                _index += 6;
                            }
                            else
                            {
                                if (code is >= 0xD800 and <= 0xDFFF) Error("Lone surrogate");
                                builder.Append(char.ConvertFromUtf32(code));
                            }
                            break;
                        default: Error($"Unknown escape '\\{esc}'"); break;
                    }
                }
                else
                {
                    if (ch < 0x20) Error("Unescaped control character in string");
                    builder.Append(ch);
                }
            }
        }

        private Dictionary<string, object?> ParseObject(int depth)
        {
            Expect('{');
            var map = new Dictionary<string, object?>(StringComparer.Ordinal);
            SkipWs();
            if (Peek() == '}') { _index++; return map; }
            while (true)
            {
                SkipWs();
                if (Peek() != '"') Error($"Expected object key at {_index}");
                var key = ParseString();
                Expect(':');
                map[key] = ParseValue(depth + 1);
                SkipWs();
                switch (Peek())
                {
                    case ',': _index++; continue;
                    case '}': _index++; return map;
                    default: Error($"Expected ',' or '}}' at {_index}"); break;
                }
            }
        }

        private List<object?> ParseArray(int depth)
        {
            Expect('[');
            var list = new List<object?>();
            SkipWs();
            if (Peek() == ']') { _index++; return list; }
            while (true)
            {
                list.Add(ParseValue(depth + 1));
                SkipWs();
                switch (Peek())
                {
                    case ',': _index++; continue;
                    case ']': _index++; return list;
                    default: Error($"Expected ',' or ']' at {_index}"); break;
                }
            }
        }

        private double ParseNumber()
        {
            var start = _index;
            if (Peek() == '-') _index++;
            while (_index < _input.Length && char.IsAsciiDigit(_input[_index])) _index++;
            if (Peek() == '.') { _index++; while (_index < _input.Length && char.IsAsciiDigit(_input[_index])) _index++; }
            if (Peek() is 'e' or 'E')
            {
                _index++;
                if (Peek() is '-' or '+') _index++;
                while (_index < _input.Length && char.IsAsciiDigit(_input[_index])) _index++;
            }
            var raw = _input.Substring(start, _index - start);
            if (!double.TryParse(raw, NumberStyles.Float, CultureInfo.InvariantCulture, out var value)) Error($"Invalid number at {start}");
            return value;
        }
    }

    // ---- typed frame accessors ----

    public static Dictionary<string, object?>? AsObject(object? value) =>
        value as Dictionary<string, object?>;

    public static List<object?>? AsList(object? value) => value as List<object?>;

    public static string? AsString(object? value) => value as string;

    public static double? AsDouble(object? value) => value is double d && double.IsFinite(d) ? d : null;

    public static long? AsLong(object? value) => AsDouble(value) is { } d && d == Math.Floor(d) ? (long)d : null;

    public static int? AsInt(object? value) =>
        AsDouble(value) is { } d && d == Math.Floor(d) && d is >= int.MinValue and <= int.MaxValue ? (int)d : null;
}
