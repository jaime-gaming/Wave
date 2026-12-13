using System.IO;
using System.Security.Cryptography;
using System.Text;
using System.Text.Json;
using System.Text.RegularExpressions;
namespace Wave.Windows;

public record NativePlaylist(string Id, string Name, string Description, List<string> TrackIds);
public record ListeningSession(List<string> Queue, string? CurrentId, double Position);
public record NativeMix(string Id, string Label, List<Song> Songs, List<Song>? Covers = null);
public record NativeMoodSignal(string SongId, int Seconds, double Duration, bool Completed, long At);
public record NativeMoodVector(double Energy, double Valence, double Intensity, double Intimacy);






public static class NativeMood
{
    private static readonly (string[] Tokens, NativeMoodVector Vec)[] GenreProfiles =
    [
        (["ambient", "drone", "sleep", "meditation", "soundscape"], new(0.14, 0.48, 0.12, 0.94)),
        (["lo-fi", "lofi", "chill", "downtempo", "lounge", "trip-hop"], new(0.28, 0.52, 0.22, 0.82)),
        (["classical", "piano", "instrumental", "soundtrack", "orchestral", "neoclassical"], new(0.30, 0.48, 0.25, 0.86)),
        (["jazz", "bossa", "acoustic", "folk", "unplugged", "trova"], new(0.36, 0.54, 0.28, 0.76)),
        (["ballad", "balada", "bolero", "blues", "sad", "shoegaze", "dream pop", "emo"], new(0.32, 0.24, 0.32, 0.76)),
        (["soul", "r&b", "rnb", "flamenco", "tango", "corrido"], new(0.50, 0.55, 0.45, 0.64)),
        (["synthwave", "retrowave", "darkwave", "vaporwave", "outrun"], new(0.68, 0.44, 0.62, 0.62)),
        (["indie", "alternative", "alt-rock", "post-punk", "britpop"], new(0.58, 0.48, 0.54, 0.48)),
        (["pop", "disco", "funk", "k-pop", "dance-pop", "synth-pop"], new(0.76, 0.80, 0.62, 0.24)),
        (["reggaeton", "reggaetón", "latin", "salsa", "bachata", "cumbia", "afrobeat", "reggae"], new(0.78, 0.82, 0.68, 0.22)),
        (["house", "edm", "electronic", "trance", "club", "phonk"], new(0.84, 0.66, 0.78, 0.30)),
        (["techno", "dubstep", "dnb", "drum & bass", "hardstyle", "rave", "hyperpop"], new(0.92, 0.45, 0.92, 0.35)),
        (["hip-hop", "rap", "trap", "drill", "urbano"], new(0.70, 0.48, 0.74, 0.36)),
        (["rock", "classic rock", "hard rock", "grunge"], new(0.76, 0.52, 0.78, 0.28)),
        (["metal", "punk", "hardcore", "metalcore"], new(0.94, 0.28, 0.96, 0.22)),
    ];

    private static readonly (string[] Words, double Energy, double Valence, double Intensity, double Intimacy)[] LexicalCues =
    [
        (["night", "midnight", "moon", "neon", "shadow", "dark", "noche", "medianoche", "luna", "madrugada", "oscuro"], -0.06, -0.10, 0, 0.22),
        (["sad", "tears", "alone", "lonely", "heartbreak", "rain", "goodbye", "triste", "soledad", "dolor", "lluvia", "nostalgia", "desamor"], -0.14, -0.26, -0.10, 0.20),
        (["calm", "quiet", "sleep", "dream", "soft", "ocean", "waves", "peace", "sunset", "calma", "suave", "brisa", "mar", "paz", "silencio"], -0.22, 0.08, -0.20, 0.22),
        (["dance", "party", "summer", "sunshine", "happy", "smile", "fiesta", "bailar", "verano", "feliz", "alegria", "euforia"], 0.20, 0.24, 0.12, -0.18),
        (["fire", "run", "power", "electric", "storm", "rush", "fuego", "fuerza", "tormenta", "velocidad", "energia"], 0.22, 0.0, 0.22, -0.16),
    ];

    public static NativeMoodVector AnalyzeSong(Song song)
    {
        double e = 0.50, v = 0.50, i = 0.50, n = 0.50, w = 0.4;
        var genre = (song.Genre ?? "").Trim().ToLowerInvariant();
        if (genre.Length > 0)
        {
            foreach (var (tokens, vec) in GenreProfiles)
            {
                if (tokens.Any(tok => genre.Contains(tok, StringComparison.Ordinal)))
                {
                    e += vec.Energy * 1.4; v += vec.Valence * 1.4; i += vec.Intensity * 1.4; n += vec.Intimacy * 1.4;
                    w += 1.4;
                    break;
                }
            }
        }
        var text = $"{song.Title} {song.Album}".ToLowerInvariant();
        double de = 0, dv = 0, di = 0, dn = 0;
        foreach (var cue in LexicalCues)
        {
            if (cue.Words.Any(word => text.Contains(word, StringComparison.Ordinal)))
            {
                de += cue.Energy; dv += cue.Valence; di += cue.Intensity; dn += cue.Intimacy;
            }
        }
        return new NativeMoodVector(
            Math.Clamp(e / w + Math.Clamp(de, -0.32, 0.32), 0, 1),
            Math.Clamp(v / w + Math.Clamp(dv, -0.32, 0.32), 0, 1),
            Math.Clamp(i / w + Math.Clamp(di, -0.32, 0.32), 0, 1),
            Math.Clamp(n / w + Math.Clamp(dn, -0.32, 0.32), 0, 1));
    }

    public static string Classify(NativeMoodVector vec)
    {
        if (vec.Energy < 0.36 && vec.Valence < 0.35) return "Melancholic";
        if (vec.Energy < 0.38 && vec.Intimacy >= 0.80) return "Focus";
        if (vec.Energy < 0.42) return "Chill";
        if (vec.Intimacy >= 0.62 && vec.Valence < 0.48) return "Late Night";
        if (vec.Energy >= 0.82 && vec.Valence < 0.40) return "Intense";
        if (vec.Valence >= 0.68 && vec.Energy >= 0.60) return "Upbeat";
        return "Energetic";
    }

    public static double DwellWeight(int seconds, double duration, bool completed)
    {
        double heard = Math.Max(0, seconds);
        double len = duration > 0 && double.IsFinite(duration) ? duration : 0;
        double ratio = len > 0 ? Math.Clamp(heard / len, 0, 1) : 0;
        bool credible = completed && (len > 0 ? ratio >= 0.5 : heard >= 30);
        if (credible || (len > 0 && ratio >= 0.85) || heard >= 180) return 1.35;
        if (heard >= 25 || (len > 0 && ratio >= 0.35 && heard >= 12))
        {
            double progress = len > 0 ? ratio : Math.Clamp((heard - 25) / 140, 0, 1);
            return 0.55 + progress * 0.65;
        }
        if (heard >= 12 || (len > 0 && ratio >= 0.2)) return 0.12 + Math.Clamp((heard - 12) / 13, 0, 1) * 0.28;
        if (heard >= 1.5) return -(0.42 - (heard / 12) * 0.28);
        return 0;
    }

    public static double Similarity(NativeMoodVector a, NativeMoodVector b)
    {
        double de = (a.Energy - b.Energy) * 1.25;
        double dv = (a.Valence - b.Valence) * 1.15;
        double di = (a.Intensity - b.Intensity) * 1.0;
        double dn = (a.Intimacy - b.Intimacy) * 0.95;
        return Math.Clamp(1.0 - Math.Sqrt(de * de + dv * dv + di * di + dn * dn) / 2.2, 0, 1);
    }

    public static NativeMoodVector InferSession(
        IEnumerable<Song> tracks,
        IEnumerable<NativeMoodSignal> signals,
        Song? current,
        long? nowMs = null)
    {
        long now = nowMs ?? DateTimeOffset.UtcNow.ToUnixTimeMilliseconds();
        var byId = tracks.DistinctBy(s => s.Id).ToDictionary(s => s.Id);
        var recent = signals.OrderByDescending(s => s.At).Take(14).ToList();
        var hour = DateTimeOffset.FromUnixTimeMilliseconds(now).LocalDateTime.Hour;
        var prior = hour is >= 22 or < 5
            ? new NativeMoodVector(0.38, 0.40, 0.36, 0.74)
            : hour is >= 6 and < 11
                ? new NativeMoodVector(0.56, 0.64, 0.46, 0.48)
                : new NativeMoodVector(0.54, 0.56, 0.48, 0.52);

        double e = prior.Energy * 0.28, v = prior.Valence * 0.28, i = prior.Intensity * 0.28, n = prior.Intimacy * 0.28, w = 0.28;
        var skips = new List<(NativeMoodVector Vec, double Weight)>();
        int posCount = 0;
        for (int idx = 0; idx < recent.Count; idx++)
        {
            var sig = recent[idx];
            if (!byId.TryGetValue(sig.SongId, out var song)) continue;
            double eng = DwellWeight(sig.Seconds, sig.Duration > 0 ? sig.Duration : song.Duration, sig.Completed);
            if (Math.Abs(eng) < 0.01) continue;
            double ageHours = Math.Max(0, (now - sig.At) / 3_600_000.0);
            double recency = Math.Pow(0.78, idx) * (0.25 + 0.75 * Math.Exp(-ageHours / 18.0));
            var vec = AnalyzeSong(song);
            if (eng > 0)
            {
                double weight = recency * eng;
                e += vec.Energy * weight; v += vec.Valence * weight; i += vec.Intensity * weight; n += vec.Intimacy * weight;
                w += weight; posCount++;
            }
            else skips.Add((vec, recency * Math.Abs(eng)));
        }
        if (posCount == 0 && current != null)
        {
            var cur = AnalyzeSong(current);
            e += cur.Energy * 1.5; v += cur.Valence * 1.5; i += cur.Intensity * 1.5; n += cur.Intimacy * 1.5;
            w += 1.5;
        }
        double ve = e / w, vv = v / w, vi = i / w, vn = n / w;
        foreach (var (vec, sw) in skips)
        {
            double push = Math.Min(0.28, sw * 0.28);
            ve += (ve - vec.Energy) * push;
            vv += (vv - vec.Valence) * push;
            vi += (vi - vec.Intensity) * push;
            vn += (vn - vec.Intimacy) * push;
        }
        return new NativeMoodVector(Math.Clamp(ve, 0, 1), Math.Clamp(vv, 0, 1), Math.Clamp(vi, 0, 1), Math.Clamp(vn, 0, 1));
    }





    public static Song? PickAutoplayNext(
        IEnumerable<Song> library,
        Song current,
        IEnumerable<string> recentIds,
        IEnumerable<NativeMoodSignal> signals,
        Random? rng = null)
    {
        var history = recentIds.TakeLast(32).ToList();
        var avoid = history.ToHashSet(StringComparer.Ordinal);
        var all = library.Where(s => s.Id != current.Id).ToList();
        if (all.Count == 0) return null;
        var candidates = all.Where(s => !avoid.Contains(s.Id)).ToList();
        if (candidates.Count == 0) candidates = all.OrderBy(s => history.LastIndexOf(s.Id)).Take(Math.Max(1, (all.Count + 1) / 2)).ToList();

        var session = InferSession(library, signals, current);
        var curMood = AnalyzeSong(current);
        var weighted = candidates.Select(song =>
        {
            var mood = AnalyzeSong(song);
            double sim = Similarity(mood, session) * 0.65 + Similarity(mood, curMood) * 0.35;
            bool sameGenre = !string.IsNullOrWhiteSpace(song.Genre) &&
                string.Equals(song.Genre?.Trim(), current.Genre?.Trim(), StringComparison.OrdinalIgnoreCase);
            bool sameArtist = string.Equals(song.Artist, current.Artist, StringComparison.OrdinalIgnoreCase);
            double durationFit = song.Duration > 0 && current.Duration > 0
                ? Math.Min(song.Duration, current.Duration) / Math.Max(song.Duration, current.Duration)
                : 0.5;
            double score = (0.8 + Math.Max(0, sim - 0.32) * 6.5 + (sameGenre ? 2.4 : 0) + durationFit + (song.Favorite ? 0.5 : 0))
                * (sameArtist ? 0.45 : 1.0)
                * (sim < 0.42 ? 0.35 : 1.0);
            return (Song: song, Weight: Math.Max(0.05, score));
        }).ToList();

        double total = weighted.Sum(x => x.Weight);
        double ticket = (rng ?? Random.Shared).NextDouble() * total;
        foreach (var item in weighted)
        {
            ticket -= item.Weight;
            if (ticket <= 0) return item.Song;
        }
        return weighted[0].Song;
    }
}

public static class NativeCollections
{
    // Match the web library without changing the original song metadata.
    public static bool AlbumIsArtist(Song song)
    {
        static string Key(string value) => Regex.Replace(value.Normalize(NormalizationForm.FormKC).ToLowerInvariant(), @"[^\p{L}\p{N}]+", " ").Trim();
        var name = Key(song.Album);
        return name.Length > 0 && name == Key(song.Artist);
    }

    // Keep ambiguous conjunctions intact; split explicit collaborators as on the web.
    public static List<string> ArtistCredits(string? artist)
    {
        string original = artist?.Trim() ?? "";
        if (original.Length == 0) return [original];
        var protectedNames = new List<string>();
        string text = original;
        string marker = "\uE000";
        while (original.Contains(marker)) marker += "\uE000";
        string[] names = ["crosby, stills, nash & young", "marilyn manson, the beautiful people", "crosby, stills & nash", "earth, wind & fire", "tyler, the creator"];
        foreach (string name in names)
            text = Regex.Replace(text, Regex.Escape(name), match => {
                protectedNames.Add(match.Value);
                return $"{marker}{protectedNames.Count - 1}\uE001";
            }, RegexOptions.IgnoreCase | RegexOptions.CultureInvariant);
        text = Regex.Replace(text, @"\s*[\(\[]\s*(?:feat(?:uring)?\.?|ft\.?)\s+([^\]\)]+)[\]\)]\s*", "; $1", RegexOptions.IgnoreCase | RegexOptions.CultureInvariant);
        var parts = Regex.Split(text, @"\s*(?:[,;](?![^\(\)\[\]]*[\)\]])|\b(?:feat(?:uring)?\.?|ft\.?)\s+)\s*", RegexOptions.IgnoreCase | RegexOptions.CultureInvariant)
            .Select(part => Regex.Replace(part, Regex.Escape(marker) + "(\\d+)\uE001", match => int.TryParse(match.Groups[1].Value, out var index) && index < protectedNames.Count ? protectedNames[index] : match.Value).Trim())
            .Where(part => part.Length > 0).Distinct(StringComparer.OrdinalIgnoreCase).ToList();
        return parts.Count > 0 ? parts : [original];
    }

    public static IEnumerable<IGrouping<string, Song>> ArtistGroups(IEnumerable<Song> songs) =>
        songs.SelectMany(song => ArtistCredits(song.Artist).Select(name => (name, song)))
            .GroupBy(item => item.name, item => item.song, StringComparer.OrdinalIgnoreCase);

    public const int MinDailyMixTracks = 7;
    public const int MaxDailyMixTracks = 20;
    public const int MaxDailyMixes = 3;


    public static string Count(int value, string singular) =>
        $"{value} {(value == 1 ? singular : singular + "s")}";

    private static string DayHash(string seed) =>
        Convert.ToHexString(SHA256.HashData(Encoding.UTF8.GetBytes(seed)));

    private static uint WebHash(string value)
    {
        uint h = 2166136261;
        foreach (char unit in value)
        {
            h ^= (uint)unit;
            h = unchecked(h * 16777619);
        }
        return h;
    }

    private static List<T> WebSeededOrder<T>(IEnumerable<T> items, uint seed)
    {
        var order = items.ToList();
        uint state = seed == 0 ? 1 : seed;
        for (int i = order.Count - 1; i > 0; i--)
        {
            state = unchecked(state * 1664525 + 1013904223);
            int j = (int)(state % (uint)(i + 1));
            (order[i], order[j]) = (order[j], order[i]);
        }
        return order;
    }

    private static string MainArtistKey(string? artist)
    {
        var text = (artist ?? "").Trim();
        if (text.Length == 0) return "";
        text = System.Text.RegularExpressions.Regex.Replace(text,
            @"\s*[(\[]\s*(?:feat(?:uring)?\.?|ft\.?)\s*[^)\]]+[)\]]", "",
            System.Text.RegularExpressions.RegexOptions.IgnoreCase);
        text = System.Text.RegularExpressions.Regex.Replace(text,
            @"\s+(?:feat(?:uring)?\.?|ft\.?|featuring)\s+.+$", "",
            System.Text.RegularExpressions.RegexOptions.IgnoreCase);
        return GenreStats.CanonicalKey(text);
    }

    private static List<Song> ShapeDailyFlow(List<Song> items, string dayKey, string groupKey)
    {
        uint seed = WebHash($"{dayKey}:{groupKey}");
        double BpmOf(Song song) => song.Bpm is double bpm && double.IsFinite(bpm) && bpm > 0 ? bpm : 0;
        var byIntensity = items
            .OrderBy(BpmOf)
            .ToList();
        int mode = (int)(seed % 4);
        if (mode == 0) return byIntensity;
        if (mode == 1) return byIntensity.AsEnumerable().Reverse().ToList();
        if (mode == 2)
        {
            var left = new List<Song>();
            var right = new List<Song>();
            for (int i = 0; i < byIntensity.Count; i++)
            {
                if (i % 2 == 0) left.Add(byIntensity[i]);
                else right.Insert(0, byIntensity[i]);
            }
            return left.Concat(right).ToList();
        }
        int half = (byIntensity.Count + 1) / 2;
        var low = byIntensity.Take(half).ToList();
        var high = byIntensity.Skip(half).ToList();
        var mixedLow = WebSeededOrder(low, seed ^ 0x9e3779b9);
        var mixedHigh = WebSeededOrder(high, seed ^ 0x85ebca6b);
        var waveOut = new List<Song>(byIntensity.Count);
        for (int i = 0; i < Math.Max(mixedLow.Count, mixedHigh.Count); i++)
        {
            if (i < mixedHigh.Count) waveOut.Add(mixedHigh[i]);
            if (i < mixedLow.Count) waveOut.Add(mixedLow[i]);
        }
        return waveOut;
    }

    private static string ArtistKey(Song song)
    {
        var key = MainArtistKey(song.Artist);
        return key.Length > 0 ? key : GenreStats.CanonicalKey(song.Artist ?? "");
    }





    public static List<Song> MixCovers(IEnumerable<Song> songs, DateOnly day, string groupKey)
    {
        var dayKey = day.ToString("yyyy-MM-dd");
        var ordered = songs
            .DistinctBy(s => s.Id)
            .OrderBy(s => DayHash($"cover:{dayKey}:{groupKey}:{s.Id}"), StringComparer.Ordinal)
            .ToList();
        var picks = new List<Song>(3);
        var seenArt = new HashSet<string>(StringComparer.OrdinalIgnoreCase);
        foreach (var song in ordered)
        {
            if (string.IsNullOrWhiteSpace(song.Artwork)) continue;
            if (seenArt.Add(song.Artwork))
            {
                picks.Add(song);
                if (picks.Count >= 3) return picks;
            }
        }
        foreach (var song in ordered)
        {
            if (picks.Any(p => p.Id == song.Id)) continue;
            picks.Add(song);
            if (picks.Count >= 3) break;
        }
        return picks;
    }





    private static List<Song> BalanceArtists(List<Song> items, int limit)
    {
        var keys = items.Select(ArtistKey).ToList();
        var distinct = new HashSet<string>(keys.Where(k => k.Length > 0), StringComparer.Ordinal);
        if (distinct.Count <= 1) return items.Take(limit).ToList();
        int softCap = distinct.Count >= 7
            ? 3
            : Math.Max(2, (int)Math.Ceiling((double)limit / distinct.Count) + 1);

        var counts = new Dictionary<string, int>(StringComparer.Ordinal);
        var primary = new List<Song>();
        var overflow = new List<Song>();
        for (int i = 0; i < items.Count; i++)
        {
            var key = keys[i];
            var seen = counts.GetValueOrDefault(key);
            if (key.Length == 0 || seen < softCap)
            {
                counts[key] = seen + 1;
                primary.Add(items[i]);
            }
            else
            {
                overflow.Add(items[i]);
            }
        }
        if (primary.Count >= limit) return primary.Take(limit).ToList();
        int needed = Math.Min(limit, items.Count) - primary.Count;
        return primary.Concat(overflow.Take(Math.Max(0, needed))).ToList();
    }


    private static List<Song> CurateMixSongs(IEnumerable<Song> pool, DateOnly day, string groupKey)
    {
        var dayKey = day.ToString("yyyy-MM-dd");
        var seed = WebHash($"{dayKey}:{groupKey}");
        var poolList = pool.DistinctBy(s => s.Id).ToList();
        var shuffled = WebSeededOrder(poolList.OrderBy(s => s.Id, StringComparer.Ordinal), seed);

        int target = Math.Min(MaxDailyMixTracks, Math.Min(poolList.Count, 14 + (int)(WebHash($"size:{dayKey}:{groupKey}") % 7)));
        var selected = BalanceArtists(shuffled, target);

        int measured = poolList.Count(s => s.Bpm is double bpm && double.IsFinite(bpm) && bpm is >= 60 and <= 200);
        if (measured >= (poolList.Count + 1) / 2)
            selected = ShapeDailyFlow(selected, dayKey, groupKey);

        var remaining = new List<Song>(selected);
        var ordered = new List<Song>(selected.Count);
        var recentArtists = new Queue<string>();
        while (remaining.Count > 0)
        {
            int bestIndex = 0;
            int bestPenalty = int.MaxValue;
            var recentList = recentArtists.ToList();
            for (int i = 0; i < remaining.Count; i++)
            {
                var key = ArtistKey(remaining[i]);
                int lastPos = recentList.LastIndexOf(key);
                int penalty = lastPos < 0 ? 0 : (lastPos + 1) * 100;
                if (ordered.Count > 0 && ArtistKey(ordered[^1]) == key) penalty += 10000;
                if (penalty < bestPenalty)
                {
                    bestPenalty = penalty;
                    bestIndex = i;
                    if (penalty == 0) break;
                }
            }
            var pick = remaining[bestIndex];
            remaining.RemoveAt(bestIndex);
            ordered.Add(pick);
            recentArtists.Enqueue(ArtistKey(pick));
            if (recentArtists.Count > 4) recentArtists.Dequeue();
        }
        return ordered;
    }

    public static List<NativeMix> DailyMixes(IEnumerable<Song> songs, DateOnly day)
    {
        string? Tag(string? value)
        {
            var trimmed = value?.Trim();
            if (string.IsNullOrEmpty(trimmed)) return null;
            if (!System.Text.RegularExpressions.Regex.IsMatch(trimmed, @"\p{L}")) return null;
            if (GenreStats.PseudoGenre.IsMatch(trimmed)) return null;
            return trimmed;
        }

        var dayKey = day.ToString("yyyy-MM-dd");
        var unique = songs.DistinctBy(s => s.Id).OrderBy(s => s.Id, StringComparer.Ordinal).ToList();

        List<(string Key, string Label, List<Song> Songs)> Pick(List<(string Key, string Label, List<Song> Songs)> ranked)
        {
            if (ranked.Count <= MaxDailyMixes) return ranked;
            var picks = new List<(string Key, string Label, List<Song> Songs)> { ranked[0] };
            picks.AddRange(WebSeededOrder(ranked.Skip(1), WebHash($"picks:{dayKey}")).Take(MaxDailyMixes - 1));
            return picks;
        }

        List<(string Key, string Label, List<Song> Songs)> Rank(List<(string Key, string Label, List<Song> Songs)> groups) =>
            groups
                .OrderByDescending(g => g.Songs.Any(s => s.Favorite))
                .ThenByDescending(g => g.Songs.Count)
                .ThenBy(g => g.Key, StringComparer.Ordinal)
                .ToList();

        var genreGroups = unique
            .Select(s => new { Song = s, Genre = Tag(s.Genre) })
            .Where(x => x.Genre != null)
            .GroupBy(x => GenreStats.CanonicalKey(x.Genre!))
            .Where(g => g.Key.Length > 0 && g.Count() >= MinDailyMixTracks)
            .Select(g => (Key: "genre:" + g.Key, Label: g.Select(x => x.Genre!.Trim()).Distinct(StringComparer.OrdinalIgnoreCase).OrderBy(label => label, StringComparer.OrdinalIgnoreCase).First(), Songs: g.Select(x => x.Song).ToList()))
            .ToList();

        var chosen = new List<(string Key, string Label, List<Song> Songs)>();
        if (genreGroups.Count > 0)
        {
            chosen.AddRange(Pick(Rank(genreGroups)));
        }
        else
        {
            var valid = unique.Where(s => ArtistKey(s).Length > 0).ToList();
            var distinctArtists = valid.Select(ArtistKey).Distinct(StringComparer.Ordinal).Count();
            if (valid.Count >= MinDailyMixTracks && distinctArtists >= 2)
            {

                var moodBuckets = valid
                    .GroupBy(s => NativeMood.Classify(NativeMood.AnalyzeSong(s)))
                    .Where(g => g.Count() >= MinDailyMixTracks)
                    .Select(g => (Key: "mood:" + g.Key.ToLowerInvariant(), Label: g.Key, Songs: g.ToList()))
                    .ToList();
                if (moodBuckets.Count > 0)
                {
                    chosen.AddRange(Pick(Rank(moodBuckets)));
                }
                else
                {
                    var artistGroups = valid
                        .Select(s => new { Song = s, Artist = Tag(s.Artist) })
                        .Where(x => x.Artist != null)
                        .GroupBy(x => ArtistKey(x.Song))
                        .Where(g => g.Key.Length > 0 && g.Count() >= MinDailyMixTracks)
                        .Select(g => (Key: "artist:" + g.Key, Label: g.Select(x => x.Artist!.Trim()).Distinct(StringComparer.OrdinalIgnoreCase).OrderBy(label => label, StringComparer.OrdinalIgnoreCase).First(), Songs: g.Select(x => x.Song).ToList()))
                        .ToList();
                    if (artistGroups.Count > 0) chosen.AddRange(Pick(Rank(artistGroups)));
                    else chosen.Add(("daily:everything", "Daily Mix", valid));
                }
            }
            else if (valid.Count >= MinDailyMixTracks)
            {
                chosen.Add(("daily:everything", "Daily Mix", valid));
            }
        }

        return chosen
            .Take(MaxDailyMixes)
            .Select(g =>
            {
                var curated = CurateMixSongs(g.Songs, day, g.Key);
                var covers = MixCovers(g.Songs, day, g.Key);
                return new NativeMix(g.Key, g.Label, curated, covers);
            })
            .Where(m => m.Songs.Count >= MinDailyMixTracks)
            .ToList();
    }

    public static List<Song> Resolve(IEnumerable<string> ids, IEnumerable<Song> songs)
    {
        var known = songs.ToDictionary(s => s.Id);
        return ids.Distinct().Where(known.ContainsKey).Select(id => known[id]).ToList();
    }


    public const double BlendSeconds = 24;

    public const double MixFloorSeconds = 12;

    public static double MixWindow(double outgoing, double incoming) =>
        double.IsFinite(outgoing) && double.IsFinite(incoming) && outgoing > 0 && incoming > 0 && Math.Min(outgoing, incoming) >= 24
            ? Math.Min(BlendSeconds, Math.Max(Math.Min(MixFloorSeconds, Math.Min(outgoing, incoming) / 4), Math.Min(outgoing, incoming) * .12))
            : 0;

    public static (double Outgoing, double Incoming) HandoverGains(double progress)
    {
        double p = Math.Clamp(progress, 0, 1);
        double phase = p < .28 ? .5 * Smooth(p / .28) : p < .62 ? .5 + .06 * Smooth((p - .28) / .34) : .56 + .44 * Smooth((p - .62) / .38);
        double angle = phase * Math.PI / 2;
        return (Math.Cos(angle), Math.Sin(angle));
    }

    private static double Smooth(double value) { double t = Math.Clamp(value, 0, 1); return t * t * (3 - 2 * t); }

    public static List<Song> Move(List<Song> queue, int from, int to)
    {
        var copy = queue.ToList();
        if (from < 0 || to < 0 || from >= copy.Count || to >= copy.Count) return copy;
        var song = copy[from]; copy.RemoveAt(from); copy.Insert(to, song); return copy;
    }

    public static void Save<T>(string folder, string name, T value) =>
        Library.WriteJsonAtomic(Path.Combine(folder, name), value);

    public static T? Load<T>(string folder, string name) =>
        Library.ReadJsonSafe<T>(Path.Combine(folder, name));
}

public enum NativeEndingShape { FadeToZero, EchoCut }







public static class NativeEnding
{
    public static NativeEndingShape Detect(Song song)
    {
        if (!double.IsFinite(song.Duration) || song.Duration < 8) return NativeEndingShape.FadeToZero;
        var stamps = NativePulse.LrcStamps(song.Lyrics);
        if (stamps.Count == 0) return NativeEndingShape.FadeToZero;
        double bar = song.Bpm is double bpm && double.IsFinite(bpm) && bpm >= 60 && bpm <= 200 ? 240 / bpm : 2;
        double shortTail = Math.Max(4, Math.Min(8, 2 * bar));
        return song.Duration - stamps[^1] <= shortTail ? NativeEndingShape.EchoCut : NativeEndingShape.FadeToZero;
    }

    public static double Cut(NativeEndingShape shape) => 1;

    public static (double Outgoing, double Incoming) Gains(double progress, NativeEndingShape shape) =>
        NativeCollections.HandoverGains(Math.Clamp(progress, 0, 1));

}

public enum NativeDeviceProfile { Lite, Balanced, Full }
public sealed record DeviceSignals(
    double? MemoryGB = null,
    int? Cores = null,
    bool ReducedMotion = false,
    bool LowPowerMode = false,
    double? ScreenScale = null,
    bool SmallScreen = false);


public static class NativePerformance
{
    public static NativeDeviceProfile Profile(DeviceSignals signals)
    {
        if (signals.ReducedMotion) return NativeDeviceProfile.Lite;
        bool informative = signals.MemoryGB.HasValue || signals.Cores.HasValue || signals.LowPowerMode;
        if (!informative) return NativeDeviceProfile.Full;
        int score = 0;
        if (signals.MemoryGB is double memory)
            score += memory <= 2 ? -2 : memory <= 4 ? -1 : memory >= 6 ? 1 : 0;
        if (signals.Cores is int cores)
            score += cores <= 2 ? -2 : cores <= 4 ? -1 : cores >= 8 ? 1 : 0;
        if (signals.LowPowerMode) score -= 3;
        if ((signals.ScreenScale ?? 0) >= 3) score -= 1;
        if (signals.SmallScreen) score -= 1;
        return score <= -3 ? NativeDeviceProfile.Lite : score <= 0 ? NativeDeviceProfile.Balanced : NativeDeviceProfile.Full;
    }

    public static int RowsPerPage(NativeDeviceProfile profile) => profile switch
    {
        NativeDeviceProfile.Lite => 32,
        NativeDeviceProfile.Balanced => 60,
        _ => 80,
    };

    public static bool AmbientMotion(NativeDeviceProfile profile) => profile == NativeDeviceProfile.Full;
    public static bool HeavyEffects(NativeDeviceProfile profile) => profile != NativeDeviceProfile.Lite;
}

public sealed record NativeRemixMetrics(
    int Columns,
    double HeroSize,
    double TitleSize,
    double CoverSize,
    double Padding,
    double Gap,
    double MaxContentWidth);

public static class NativeLayout
{

    public static NativeRemixMetrics Remix(double width, double height, double fontScale, NativeDeviceProfile profile)
    {
        double safeWidth = Math.Max(280, width), safeHeight = Math.Max(320, height);
        double safeFont = Math.Clamp(fontScale, .85, 1.3);
        int columns = safeWidth < 600 ? 1 : safeWidth < 900 ? 2 : safeWidth < 1600 ? 3 : 4;
        double coverCeiling = profile == NativeDeviceProfile.Lite ? 180 : 320;
        return new(
            columns,
            Math.Clamp(32 + safeWidth * .012, 30, 58) * safeFont,
            Math.Clamp(20 + safeWidth * .004, 20, 34) * safeFont,
            Math.Clamp(Math.Min(safeWidth * .22, Math.Min(safeHeight * .3, coverCeiling)), 72, coverCeiling),
            Math.Clamp(8 + safeWidth * .008, 10, 34),
            Math.Clamp(8 + safeWidth * .006, 8, 28),
            safeWidth);
    }
}

public sealed record PulseGrid(double Bpm, double Offset)
{
    public double Bar => 4 * 60 / Bpm;
}

public sealed record NativeMixPulsePlan(
    double StartAt,
    double Cue,
    double Overlap,
    int Bars,
    bool PulseAligned = true);


public static class NativePulse
{
    public const double TargetSeconds = 20;
    public const double MinInstrumentalSeconds = 4;
    public const double DriftBeats = 1.5;
    public const double OctaveTolerance = .03;

    private static readonly System.Text.RegularExpressions.Regex Stamp =
        new(@"\[(\d{1,4}):([0-5]?\d)(?:[.,:](\d{1,3}))?\]", System.Text.RegularExpressions.RegexOptions.Compiled);

    public static List<double> LrcStamps(string? lyrics)
    {
        var times = new List<double>();
        if (string.IsNullOrEmpty(lyrics)) return times;
        foreach (System.Text.RegularExpressions.Match match in Stamp.Matches(lyrics))
        {
            double minutes = double.Parse(match.Groups[1].Value, System.Globalization.CultureInfo.InvariantCulture);
            double seconds = double.Parse(match.Groups[2].Value, System.Globalization.CultureInfo.InvariantCulture);
            double fraction = match.Groups[3].Success
                ? double.Parse("0." + match.Groups[3].Value, System.Globalization.CultureInfo.InvariantCulture)
                : 0;
            double time = minutes * 60 + seconds + fraction;
            if (double.IsFinite(time) && time >= 0) times.Add(time);
        }
        times.Sort();
        return times;
    }

    public static double? EstimatedBpm(IReadOnlyList<double> stamps)
    {
        var times = stamps.Where(t => double.IsFinite(t) && t >= 0).OrderBy(t => t).ToList();
        if (times.Count < 8) return null;
        var gaps = new List<double>();
        for (int i = 1; i < times.Count; i++)
        {
            double gap = times[i] - times[i - 1];
            if (gap >= .25 && gap <= 8) gaps.Add(gap);
        }
        if (gaps.Count < 6) return null;
        gaps.Sort();
        double median = gaps[gaps.Count / 2];
        int steady = gaps.Count(gap => Math.Abs(gap - median) <= median * .12);
        if (steady * 5 < gaps.Count * 3) return null;
        double baseBpm = 60 / median;
        double? bpm = Enumerable.Range(0, 6)
            .Select(power => baseBpm * Math.Pow(2, power))
            .Where(candidate => candidate is >= 60 and <= 200)
            .OrderBy(candidate => Math.Abs(candidate - 120))
            .Select(candidate => (double?)candidate)
            .FirstOrDefault();
        return bpm > 0 ? bpm : null;
    }

    public static PulseGrid? Grid(Song song)
    {
        var stamps = LrcStamps(song.Lyrics);
        double? tagged = song.Bpm is double value && double.IsFinite(value) && value is >= 60 and <= 200 ? value : null;
        double bpm = tagged ?? EstimatedBpm(stamps) ?? 0;
        if (bpm <= 0) return null;
        double bar = 4 * 60 / bpm;
        double offset;
        if (tagged.HasValue && song.BarOffset is double explicitOffset && double.IsFinite(explicitOffset))
            offset = ((explicitOffset % bar) + bar) % bar;
        else if (stamps.Count > 0)
            offset = stamps[0] - Math.Floor(stamps[0] / bar) * bar;
        else offset = 0;
        return new PulseGrid(bpm, offset);
    }

    private static double? Downbeat(PulseGrid grid, double from, double to, double desired)
    {
        if (to < from) return null;
        double bar = grid.Bar;
        int first = (int)Math.Ceiling((from - grid.Offset) / bar - 1e-9);
        double? best = null;
        double distance = double.PositiveInfinity;
        for (int index = first; index <= first + 128; index++)
        {
            double time = grid.Offset + index * bar;
            if (time > to + 1e-9) break;
            double candidate = Math.Abs(time - desired);
            if (candidate < distance - 1e-9 || (candidate <= distance + 1e-9 && (best == null || time < best.Value)))
            {
                best = time;
                distance = candidate;
            }
        }
        return best;
    }

    public static NativeMixPulsePlan? Plan(Song outgoing, Song incoming)
    {
        if (outgoing.Duration <= 8 || incoming.Duration <= 8) return null;
        var gridA = Grid(outgoing);
        var gridB = Grid(incoming);
        if (gridA == null || gridB == null) return null;
        var outgoingStamps = LrcStamps(outgoing.Lyrics);
        var incomingStamps = LrcStamps(incoming.Lyrics);
        if (outgoingStamps.Count == 0 || incomingStamps.Count == 0) return null;
        double tailStart = Math.Min(outgoing.Duration, outgoingStamps[^1] + 1.5);
        double tailEnd = outgoing.Duration;
        double headEnd = Math.Min(incoming.Duration, incomingStamps[0]);
        if (tailEnd - tailStart < MinInstrumentalSeconds || headEnd < MinInstrumentalSeconds) return null;
        double barA = gridA.Bar, barB = gridB.Bar;
        double startCeiling = tailEnd - 2 * barA;
        double cueCeiling = headEnd - 2 * barB;
        if (startCeiling < tailStart || cueCeiling < 0) return null;
        double? startAt = Downbeat(gridA, tailStart, startCeiling, Math.Max(tailStart, outgoing.Duration - TargetSeconds));
        double? cue = Downbeat(gridB, 0, cueCeiling, Math.Min(6, cueCeiling));
        if (startAt == null || cue == null) return null;
        double ratio = gridA.Bpm / gridB.Bpm;
        bool octave = Math.Abs(ratio / 2 - 1) <= OctaveTolerance || Math.Abs(ratio * 2 - 1) <= OctaveTolerance;
        double effectiveBpm = octave ? (ratio > 1 ? gridB.Bpm * 2 : gridB.Bpm / 2) : gridB.Bpm;
        double drift = Math.Abs(1 - effectiveBpm / gridA.Bpm);
        double driftLimit = drift > 0 ? DriftBeats * 60 / gridA.Bpm / drift : double.PositiveInfinity;
        double available = Math.Min(TargetSeconds, Math.Min(tailEnd - startAt.Value, Math.Min(headEnd - cue.Value, driftLimit)));
        int bars = (int)Math.Floor(available / barA + 1e-9);
        if (bars < 2) return null;
        return new NativeMixPulsePlan(startAt.Value, cue.Value, bars * barA, bars);
    }
}
