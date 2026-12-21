using System.Buffers.Binary;
using System.IO;
using System.Linq;
using System.Security.Cryptography;
using System.Text;
using System.Text.Json;
using System.Text.Json.Nodes;

namespace Wave.Windows;

public sealed record BackupExportReport(int Tracks, int SkippedMissing, string Fingerprint);

public sealed record RestoreResult(int Tracks, int Duplicates, int YouTubeSkipped, int UnsupportedRecords);

/// <summary>
/// Builds and reads the plain-text WAVEBK1 archive carried by a password-encrypted WAVEBK2 backup.
/// Audio travels byte-for-byte; the same archive is what the web app exports and restores. Settings,
/// linked devices, folder handles and the device identity are never part of a backup.
/// </summary>
public static class BackupArchive
{
    private const string Magic = "WAVEBK1\n";
    private const int MaxManifest = 32 * 1024 * 1024;
    private const long MaxAudio = 200L * 1024 * 1024;
    private const int MaxRecords = 100_000;
    private const string LibraryFile = "library.json";
    private const string PlaylistsFile = "playlists.json";
    private const string HistoryFile = "history.json";

    // ---------- export ----------

    public static BackupExportReport Export(
        string folder, string audioFolder, IReadOnlyList<Song> songs,
        IReadOnlyList<NativePlaylist> playlists, IReadOnlyList<Play> plays,
        string destination, string password, Action<double>? progress = null)
    {
        string archive = Path.Combine(folder, "backup-archive-" + Guid.NewGuid().ToString("N") + ".wbk1");
        try
        {
            var items = new List<(ArchiveTrack Item, string Source)>();
            int skippedMissing = 0;
            foreach (Song song in songs)
            {
                bool hasFile = !string.IsNullOrWhiteSpace(song.Path) && File.Exists(song.Path);
                if (!hasFile) { skippedMissing++; continue; }
                var info = new FileInfo(song.Path);
                if (info.Length is <= 0 or > MaxAudio) { skippedMissing++; continue; }
                long created = (long)Math.Max(0, info.CreationTimeUtc.Subtract(DateTime.UnixEpoch).TotalMilliseconds);
                var item = new ArchiveTrack
                {
                    Id = song.Id,
                    Title = string.IsNullOrWhiteSpace(song.Title) ? "Untitled" : song.Title,
                    Artist = string.IsNullOrWhiteSpace(song.Artist) ? "Unknown artist" : song.Artist,
                    Album = song.Album ?? "",
                    FileName = string.IsNullOrWhiteSpace(song.FileName) ? info.Name : song.FileName,
                    Duration = song.Duration,
                    Size = info.Length,
                    AddedAt = created > 0 ? created : DateTimeOffset.UtcNow.ToUnixTimeMilliseconds(),
                    Favorite = song.Favorite,
                    Lyrics = string.IsNullOrEmpty(song.Lyrics) ? null : song.Lyrics,
                    Artwork = ReadArtwork(song.Artwork),
                    Genre = string.IsNullOrWhiteSpace(song.Genre) ? null : song.Genre,
                    EditedAt = song.CheckedAt > 0 ? song.CheckedAt : 0,
                    VolumeFix = VolumeFixNode(song.VolumeFix),
                    AudioType = GuessMime(song.Path),
                };
                items.Add((item, song.Path!));
            }
            long offset = 0;
            foreach (var (item, _) in items)
            {
                item.AudioOffset = offset;
                item.AudioSize = (long)item.Size;
                offset += item.AudioSize;
            }
            byte[] manifestBytes = BuildManifest(items.Select(x => x.Item).ToList(), playlists, plays);
            if (manifestBytes.Length > MaxManifest) throw new InvalidDataException("Library metadata is too large");
            using (var output = File.Create(archive))
            {
                output.Write(Encoding.ASCII.GetBytes(Magic));
                Span<byte> length = stackalloc byte[4];
                BinaryPrimitives.WriteUInt32LittleEndian(length, (uint)manifestBytes.Length);
                output.Write(length);
                output.Write(manifestBytes);
                long written = 0;
                foreach (var (item, source) in items)
                {
                    using var input = File.OpenRead(source);
                    input.CopyTo(output);
                    written += item.AudioSize;
                    progress?.Invoke(offset == 0 ? 1 : Math.Clamp((double)written / offset, 0, 1));
                }
            }
            string fingerprint = WaveBackup.EncryptToFile(archive, destination, password, folder);
            return new BackupExportReport(items.Count, skippedMissing, fingerprint);
        }
        finally
        {
            if (File.Exists(archive)) File.Delete(archive);
        }
    }

    static byte[] BuildManifest(IReadOnlyList<ArchiveTrack> items, IReadOnlyList<NativePlaylist> playlists, IReadOnlyList<Play> plays)
    {
        using var manifest = new MemoryStream();
        using (var writer = new Utf8JsonWriter(manifest))
        {
            writer.WriteStartObject();
            writer.WriteNumber("version", 1);
            writer.WritePropertyName("tracks");
            writer.WriteStartArray();
            foreach (var item in items) WriteTrack(writer, item);
            writer.WriteEndArray();
            writer.WritePropertyName("playlists");
            writer.WriteStartArray();
            foreach (var playlist in playlists)
            {
                writer.WriteStartObject();
                writer.WriteString("id", playlist.Id);
                writer.WriteString("name", playlist.Name ?? "");
                writer.WriteString("description", playlist.Description ?? "");
                writer.WritePropertyName("trackIds");
                writer.WriteStartArray();
                foreach (var id in playlist.TrackIds) writer.WriteStringValue(id);
                writer.WriteEndArray();
                writer.WriteNumber("createdAt", 0);
                writer.WriteNumber("updatedAt", DateTimeOffset.UtcNow.ToUnixTimeMilliseconds());
                writer.WriteEndObject();
            }
            writer.WriteEndArray();
            writer.WritePropertyName("artists");
            writer.WriteStartArray();
            writer.WriteEndArray();
            writer.WritePropertyName("albumOrders");
            writer.WriteStartArray();
            writer.WriteEndArray();
            writer.WritePropertyName("plays");
            writer.WriteStartArray();
            var playKeys = new HashSet<string>(StringComparer.Ordinal);
            foreach (var play in plays)
            {
                string key = Convert.ToHexStringLower(SHA256.HashData(
                    Encoding.UTF8.GetBytes(play.SongId + "|" + play.At + "|" + play.Seconds + "|" + (play.Completed ? 1 : 0))));
                int n = 0;
                string unique = key;
                while (!playKeys.Add(unique)) { n++; unique = key + "-" + n; }
                writer.WriteStartObject();
                writer.WriteString("id", unique);
                writer.WriteString("trackId", play.SongId);
                writer.WriteNumber("at", play.At);
                writer.WriteNumber("seconds", play.Seconds);
                writer.WriteBoolean("completed", play.Completed);
                writer.WriteEndObject();
            }
            writer.WriteEndArray();
            writer.WriteEndObject();
        }
        return manifest.ToArray();
    }

    static string? ReadArtwork(string? artwork)
    {
        if (string.IsNullOrWhiteSpace(artwork)) return null;
        if (artwork.StartsWith("data:image/", StringComparison.OrdinalIgnoreCase)) return artwork;
        try
        {
            if (!File.Exists(artwork)) return null;
            var info = new FileInfo(artwork);
            if (info.Length is 0 or > 5 * 1024 * 1024) return null;
            string ext = Path.GetExtension(artwork).TrimStart('.').ToLowerInvariant();
            string mime = ext switch
            {
                "jpg" or "jpeg" => "image/jpeg",
                "png" => "image/png",
                "webp" => "image/webp",
                _ => "image/jpeg",
            };
            return $"data:{mime};base64," + Convert.ToBase64String(File.ReadAllBytes(artwork));
        }
        catch (Exception) { return null; }
    }

    static string GuessMime(string path) => Path.GetExtension(path).TrimStart('.').ToLowerInvariant() switch
    {
        "mp3" => "audio/mpeg", "wav" => "audio/wav", "ogg" or "opus" => "audio/ogg",
        "flac" => "audio/flac", "m4a" or "mp4" or "aac" => "audio/mp4", "aiff" or "aif" => "audio/aiff",
        "webm" => "audio/webm", _ => "application/octet-stream",
    };

    static JsonObject? VolumeFixNode(VolumeFix? fix)
    {
        if (fix is null) return null;
        var node = new JsonObject
        {
            ["gain"] = fix.Gain, ["rmsDb"] = fix.RmsDb, ["peakDb"] = fix.PeakDb, ["lufs"] = fix.Lufs,
            ["applied"] = fix.Applied, ["limiterAssisted"] = fix.LimiterAssisted,
            ["action"] = fix.Action ?? "balanced", ["algorithmVersion"] = fix.AlgorithmVersion,
            ["measuredAt"] = fix.MeasuredAt,
        };
        if (fix.Sections is { Count: > 0 })
        {
            var sections = new JsonArray();
            foreach (var section in fix.Sections)
                sections.Add(new JsonObject { ["start"] = section.Start, ["end"] = section.End, ["gain"] = section.Gain });
            node["sections"] = sections;
        }
        return node;
    }

    static void WriteTrack(Utf8JsonWriter writer, ArchiveTrack item)
    {
        writer.WriteStartObject();
        writer.WriteString("id", item.Id);
        writer.WriteString("title", item.Title);
        writer.WriteString("artist", item.Artist);
        writer.WriteString("album", item.Album);
        writer.WriteString("fileName", item.FileName);
        writer.WriteNumber("duration", item.Duration);
        writer.WriteNumber("size", item.Size);
        writer.WriteNumber("addedAt", item.AddedAt);
        writer.WriteBoolean("favorite", item.Favorite);
        if (item.EditedAt > 0) writer.WriteNumber("editedAt", item.EditedAt);
        if (!string.IsNullOrEmpty(item.Lyrics)) writer.WriteString("lyrics", item.Lyrics);
        if (!string.IsNullOrEmpty(item.Artwork)) writer.WriteString("artwork", item.Artwork);
        if (!string.IsNullOrEmpty(item.Genre))
        {
            writer.WritePropertyName("genres");
            writer.WriteStartArray();
            writer.WriteStringValue(item.Genre);
            writer.WriteEndArray();
        }
        if (item.VolumeFix is not null)
        {
            writer.WritePropertyName("volumeFix");
            item.VolumeFix.WriteTo(writer);
        }
        writer.WritePropertyName("audio");
        writer.WriteStartObject();
        writer.WriteNumber("offset", item.AudioOffset);
        writer.WriteNumber("size", item.AudioSize);
        writer.WriteString("type", item.AudioType);
        writer.WriteEndObject();
        writer.WriteEndObject();
    }

    internal sealed class ArchiveTrack
    {
        public string Id = "", Title = "", Artist = "", Album = "", FileName = "";
        public double Duration, Size;
        public long AddedAt, AudioOffset, AudioSize, EditedAt;
        public bool Favorite;
        public string? Lyrics, Artwork, Genre, AudioType;
        public JsonObject? VolumeFix;
    }
    internal sealed class TrackRecord
    {
        public string Id = "", Title = "", Artist = "", Album = "", FileName = "";
        public double Duration, Size;
        public long AddedAt, EditedAt, AudioOffset, AudioSize;
        public bool Favorite;
        public string? Lyrics, Artwork, Source, VideoId, AudioType;
        public List<string>? Genres;
        public JsonObject? VolumeFix;
        public bool HasAudio => AudioType != null;
    }

    internal sealed class PlaylistRecord { public string Id = "", Name = "", Description = ""; public List<string> TrackIds = new(); }
    internal sealed class PlayRecord { public string TrackId = ""; public long At; public int Seconds; public bool Completed; }

    static readonly HashSet<string> AudioMimes = new(StringComparer.OrdinalIgnoreCase)
    { "audio/mpeg", "audio/wav", "audio/ogg", "audio/flac", "audio/mp4", "audio/aiff", "audio/webm", "audio/x-m4a", "audio/wave" };

    public sealed class PreparedRestore : IDisposable
    {
        readonly string staging;
        readonly string folder, audioDirectory;
        readonly long headerSize;
        readonly List<TrackRecord> tracks;
        readonly List<PlaylistRecord> playlists;
        readonly List<PlayRecord> plays;
        readonly List<int> duplicateIndexes;
        readonly Dictionary<string, string> duplicateOf;

        public string Fingerprint { get; }
        public int TrackCount => tracks.Count;
        public int PlaylistCount => playlists.Count;
        public int PlayCount => plays.Count;
        public int DuplicateCount => duplicateIndexes.Count;
        public int YouTubeCount => tracks.Count(t => !t.HasAudio);
        public int UnsupportedCount { get; }

        internal PreparedRestore(
            string staging, string folder, string audioDirectory, long headerSize, string fingerprint,
            List<TrackRecord> tracks, List<PlaylistRecord> playlists, List<PlayRecord> plays,
            List<int> duplicateIndexes, Dictionary<string, string> duplicateOf, int unsupported)
        {
            this.staging = staging;
            this.folder = folder;
            this.audioDirectory = audioDirectory;
            this.headerSize = headerSize;
            Fingerprint = fingerprint;
            this.tracks = tracks;
            this.playlists = playlists;
            this.plays = plays;
            this.duplicateIndexes = duplicateIndexes;
            this.duplicateOf = duplicateOf;
            UnsupportedCount = unsupported;
        }

        public bool LibraryIsEmpty() => (new Library(folder).Load()).Count == 0;

        public RestoreResult Apply(bool skipDuplicates, bool merge, Action<double>? progress = null)
        {
            var library = new Library(folder);
            var existingSongs = library.Load();
            if (existingSongs.Count > 0 && !merge)
                throw new InvalidOperationException("Library not empty");
            var existingPlaylists = NativeCollections.Load<List<NativePlaylist>>(folder, PlaylistsFile) ?? new();
            var existingPlays = NativeCollections.Load<List<Play>>(folder, HistoryFile) ?? new();
            var usedSongIds = new HashSet<string>(existingSongs.Select(s => s.Id), StringComparer.Ordinal);
            var usedPlaylistIds = new HashSet<string>(existingPlaylists.Select(p => p.Id), StringComparer.Ordinal);
            var skip = new HashSet<int>(skipDuplicates ? duplicateIndexes : Enumerable.Empty<int>());

            var newSongs = new List<Song>();
            var idMap = new Dictionary<string, string>(StringComparer.Ordinal);
            string tempDir = Path.Combine(folder, ".restore-" + Guid.NewGuid().ToString("N"));
            Directory.CreateDirectory(tempDir);
            var tempFiles = new List<string>();
            try
            {
                int done = 0;
                for (int index = 0; index < tracks.Count; index++)
                {
                    var item = tracks[index];
                    if (!item.HasAudio) { MarkDuplicate(index, item, skip, idMap); done++; progress?.Invoke((double)done / Math.Max(1, tracks.Count)); continue; }
                    if (skip.Contains(index)) { MarkDuplicate(index, item, skip, idMap); done++; progress?.Invoke((double)done / Math.Max(1, tracks.Count)); continue; }
                    string newId = usedSongIds.Add(item.Id) ? item.Id : Guid.NewGuid().ToString();
                    string extension = ExtensionFor(item);
                    string fileName = SanitizeFile("song-" + newId[..Math.Min(8, newId.Length)] + extension);
                    string stagedPath = Path.Combine(tempDir, fileName);
                    CopyRange(staging, headerSize + item.AudioOffset, item.AudioSize, stagedPath);
                    tempFiles.Add(stagedPath);
                    string? artworkPath = WriteArtwork(tempDir, item.Artwork);
                    if (artworkPath != null) tempFiles.Add(artworkPath);
                    string? genre = item.Genres is { Count: > 0 } genres ? genres[0] : null;
                    var song = new Song(
                        newId, item.Title, item.Artist, item.Album,
                        string.IsNullOrWhiteSpace(item.FileName) ? fileName : item.FileName,
                        stagedPath,
                        item.Duration, item.Favorite, item.Lyrics ?? "",
                        item.EditedAt > 0 ? item.EditedAt : 0,
                        artworkPath,
                        string.IsNullOrWhiteSpace(genre) ? null : genre,
                        0, 0, false, null, null,
                        ParseVolumeFix(item.VolumeFix));
                    newSongs.Add(song);
                    idMap[item.Id] = newId;
                    done++;
                    progress?.Invoke((double)done / Math.Max(1, tracks.Count));
                }

                var newPlaylists = new List<NativePlaylist>();
                foreach (var playlist in playlists)
                {
                    string newId = usedPlaylistIds.Add(playlist.Id) ? playlist.Id : Guid.NewGuid().ToString();
                    var mapped = playlist.TrackIds.Where(idMap.ContainsKey).Select(id => idMap[id]);
                    if (skipDuplicates) mapped = mapped.Distinct(StringComparer.Ordinal);
                    newPlaylists.Add(new NativePlaylist(newId, playlist.Name, playlist.Description, mapped.ToList()));
                }

                var existingPlayIndexes = new HashSet<string>(
                    existingPlays.Select(p => p.SongId + "|" + p.At), StringComparer.Ordinal);
                var newPlays = plays
                    .Where(p => idMap.ContainsKey(p.TrackId))
                    .Select(p => new Play(idMap[p.TrackId], p.At, p.Seconds, p.Completed))
                    .GroupBy(p => p.SongId + "|" + p.At)
                    .Select(g => g.Aggregate((a, b) => new Play(a.SongId, a.At, Math.Max(a.Seconds, b.Seconds), a.Completed || b.Completed)))
                    .Where(p => !existingPlayIndexes.Contains(p.SongId + "|" + p.At))
                    .ToList();
                var allPlays = existingPlays
                    .Concat(newPlays)
                    .OrderByDescending(p => p.At)
                    .Take(5000)
                    .OrderBy(p => p.At)
                    .ToList();

                string libraryPath = Path.Combine(folder, LibraryFile);
                string playlistsPath = Path.Combine(folder, PlaylistsFile);
                string historyPath = Path.Combine(folder, HistoryFile);
                string? oldLibrary = File.Exists(libraryPath) ? File.ReadAllText(libraryPath) : null;
                string? oldPlaylists = File.Exists(playlistsPath) ? File.ReadAllText(playlistsPath) : null;
                string? oldHistory = File.Exists(historyPath) ? File.ReadAllText(historyPath) : null;
                var copiedFinal = new List<string>();
                int committedCount = 0;
                try
                {
                    Directory.CreateDirectory(audioDirectory);
                    var finalSongs = new List<Song>(newSongs.Count);
                    foreach (var song in newSongs)
                    {
                        string candidate = Path.Combine(audioDirectory, Path.GetFileName(song.Path));
                        if (File.Exists(candidate)) candidate = Path.Combine(audioDirectory, Guid.NewGuid().ToString("N") + Path.GetExtension(candidate));
                        File.Move(song.Path, candidate);
                        copiedFinal.Add(candidate);
                        // move the artwork alongside, if any, and point the song at it
                        string? finalArt = null;
                        if (!string.IsNullOrEmpty(song.Artwork) && File.Exists(song.Artwork))
                        {
                            finalArt = Path.Combine(audioDirectory, "artwork-" + Guid.NewGuid().ToString("N") + Path.GetExtension(song.Artwork));
                            File.Move(song.Artwork, finalArt);
                        }
                        finalSongs.Add(song with { Path = candidate, Artwork = finalArt });
                    }
                    var finalLibrary = merge ? existingSongs.Concat(finalSongs).ToList() : finalSongs;
                    var finalPlaylists = merge ? existingPlaylists.Concat(newPlaylists).ToList() : newPlaylists;
                    NativeCollections.Save(folder, LibraryFile, finalLibrary);
                    NativeCollections.Save(folder, PlaylistsFile, finalPlaylists);
                    NativeCollections.Save(folder, HistoryFile, allPlays);
                    committedCount = finalSongs.Count;
                }
                catch (Exception)
                {
                    Rollback(libraryPath, oldLibrary, playlistsPath, oldPlaylists, historyPath, oldHistory);
                    foreach (var path in copiedFinal) { try { File.Delete(path); } catch (Exception) { } }
                    throw;
                }

                foreach (var file in tempFiles) { try { File.Delete(file); } catch (Exception) { } }
                try { Directory.Delete(tempDir, true); } catch (Exception) { }
                return new RestoreResult(committedCount, skip.Count, YouTubeCount, UnsupportedCount);
            }
            catch (Exception)
            {
                foreach (var file in tempFiles) { try { File.Delete(file); } catch (Exception) { } }
                try { Directory.Delete(tempDir, true); } catch (Exception) { }
                throw;
            }

            void MarkDuplicate(int index, TrackRecord item, HashSet<int> skipSet, Dictionary<string, string> map)
            {
                if (skipSet.Contains(index) && duplicateOf.TryGetValue(item.Id, out string? existingId)) map[item.Id] = existingId;
            }
        }

        public void Dispose()
        {
            try { if (File.Exists(staging)) File.Delete(staging); } catch (Exception) { }
        }
    }

    /// <summary>
    /// Decrypts and parses a backup. The decrypted archive stays in a staging file under Temp until
    /// <see cref="PreparedRestore.Apply"/> or <see cref="PreparedRestore.Dispose"/> runs.
    /// </summary>
    public static PreparedRestore Prepare(string backupPath, string password, string folder, string audioDirectory)
    {
        ArgumentNullException.ThrowIfNull(backupPath);
        if (!File.Exists(backupPath)) throw new FileNotFoundException("Backup not found", backupPath);
        if (new FileInfo(backupPath).Length is <= 8 or > 20L * 1024 * 1024 * 1024)
            throw new InvalidDataException("Backup too large");

        string staging = Path.Combine(Path.GetTempPath(), "wave-restore-" + Guid.NewGuid().ToString("N") + ".wbk1");
        string fingerprint;
        try
        {
            fingerprint = WaveBackup.DecryptToFile(backupPath, staging, password);
        }
        catch
        {
            try { File.Delete(staging); } catch (Exception) { }
            throw;
        }

        try
        {
            using var stream = File.OpenRead(staging);
            var magic = new byte[Magic.Length];
            stream.ReadExactly(magic);
            if (!Encoding.ASCII.GetString(magic).StartsWith("WAVEBK1\n", StringComparison.Ordinal))
                throw new InvalidDataException("Not a Wave backup");
            Span<byte> lengthBytes = stackalloc byte[4];
            stream.ReadExactly(lengthBytes);
            int manifestLength = BinaryPrimitives.ReadInt32LittleEndian(lengthBytes);
            if (manifestLength <= 2 || manifestLength > MaxManifest) throw new InvalidDataException("Corrupt backup");
            byte[] manifestBytes = new byte[manifestLength];
            stream.ReadExactly(manifestBytes);
            long headerSize = stream.Position;

            var tracks = new List<TrackRecord>();
            var playlists = new List<PlaylistRecord>();
            var plays = new List<PlayRecord>();
            int unsupported = 0;

            using var json = JsonDocument.Parse(manifestBytes, new JsonDocumentOptions { MaxDepth = 16 });
            var root = json.RootElement;
            if (root.GetProperty("version").GetInt32() != 1) throw new InvalidDataException("Unsupported backup version");

            if (root.TryGetProperty("tracks", out var tracksNode))
            {
                var audioEnd = 0L;
                foreach (var node in tracksNode.EnumerateArray())
                {
                    if (tracks.Count >= MaxRecords) { unsupported++; continue; }
                    var track = ParseTrack(node, out bool supported);
                    if (!supported) { unsupported++; continue; }
                    if (track.HasAudio)
                    {
                        audioEnd = Math.Max(audioEnd, track.AudioOffset + track.AudioSize);
                        if (track.AudioOffset < 0 || track.AudioSize <= 0 || track.AudioSize > MaxAudio)
                        { unsupported++; continue; }
                    }
                    tracks.Add(track);
                }
                if (audioEnd > stream.Length - headerSize) throw new InvalidDataException("Corrupt backup");
            }
            if (root.TryGetProperty("playlists", out var playlistsNode))
            {
                foreach (var node in playlistsNode.EnumerateArray())
                {
                    if (playlists.Count >= MaxRecords) { unsupported++; continue; }
                    string id = SafeId(ReadString(node, "id"));
                    string name = ReadString(node, "name");
                    if (id.Length == 0 || name.Length == 0) { unsupported++; continue; }
                    var ids = new List<string>();
                    if (node.TryGetProperty("trackIds", out var idsNode) && idsNode.ValueKind == JsonValueKind.Array)
                        foreach (var idNode in idsNode.EnumerateArray())
                        {
                            string value = SafeId(ReadStringValue(idNode));
                            if (value.Length > 0) ids.Add(value);
                        }
                    playlists.Add(new PlaylistRecord { Id = id, Name = name, Description = ReadString(node, "description"), TrackIds = ids });
                }
            }
            if (root.TryGetProperty("plays", out var playsNode))
            {
                foreach (var node in playsNode.EnumerateArray())
                {
                    if (plays.Count >= MaxRecords) { unsupported++; continue; }
                    string trackId = SafeId(ReadString(node, "trackId"));
                    long at = ReadInt64(node, "at");
                    int seconds = (int)Math.Clamp(ReadInt64(node, "seconds"), 0, 24 * 3600);
                    if (trackId.Length == 0 || at <= 0) { unsupported++; continue; }
                    plays.Add(new PlayRecord { TrackId = trackId, At = at, Seconds = seconds, Completed = ReadBool(node, "completed") });
                }
            }

            var duplicateIndexes = new List<int>();
            var duplicateOf = new Dictionary<string, string>(StringComparer.Ordinal);
            var existing = new Library(folder).Load();
            var existingKeys = new Dictionary<string, string>(StringComparer.Ordinal);
            foreach (var song in existing)
            {
                string key = DuplicateKey(song.Title, song.Artist, song.Duration);
                if (key.Length > 0) existingKeys.TryAdd(key, song.Id);
            }
            for (int index = 0; index < tracks.Count; index++)
            {
                string key = DuplicateKey(tracks[index].Title, tracks[index].Artist, tracks[index].Duration);
                if (key.Length > 0 && existingKeys.TryGetValue(key, out string? match))
                {
                    duplicateIndexes.Add(index);
                    duplicateOf[tracks[index].Id] = match;
                }
            }

            stream.Dispose();
            return new PreparedRestore(staging, folder, audioDirectory, headerSize, fingerprint,
                tracks, playlists, plays, duplicateIndexes, duplicateOf, unsupported);
        }
        catch
        {
            try { File.Delete(staging); } catch (Exception) { }
            throw;
        }
    }

    static TrackRecord ParseTrack(JsonElement node, out bool supported)
    {
        supported = false;
        var track = new TrackRecord
        {
            Id = SafeId(ReadString(node, "id")),
            Title = ReadString(node, "title"),
            Artist = ReadString(node, "artist"),
            Album = ReadString(node, "album"),
            FileName = ReadString(node, "fileName"),
            Duration = ReadDouble(node, "duration"),
            Size = ReadDouble(node, "size"),
            AddedAt = ReadInt64(node, "addedAt"),
            EditedAt = ReadInt64(node, "editedAt"),
            Favorite = ReadBool(node, "favorite"),
            Lyrics = NullableString(node, "lyrics"),
            Artwork = NullableString(node, "artwork"),
            Source = NullableString(node, "source"),
            VideoId = NullableString(node, "videoId"),
        };
        if (node.TryGetProperty("genres", out var genresNode) && genresNode.ValueKind == JsonValueKind.Array)
        {
            var list = new List<string>();
            foreach (var genreNode in genresNode.EnumerateArray())
            {
                string genre = ReadStringValue(genreNode).Trim();
                if (genre.Length > 0 && genre.Length <= 64) list.Add(genre);
            }
            if (list.Count > 0) track.Genres = list;
        }
        if (node.TryGetProperty("volumeFix", out var fixNode) && fixNode.ValueKind == JsonValueKind.Object)
        {
            track.VolumeFix = JsonNode.Parse(fixNode.GetRawText()) as JsonObject;
        }
        if (!IsSafeText(track.Lyrics, 512 * 1024) || !IsSafeArtwork(track.Artwork))
        {
            track.Lyrics = null;
            track.Artwork = null;
        }
        if (node.TryGetProperty("audio", out var audioNode) && audioNode.ValueKind == JsonValueKind.Object)
        {
            string type = ReadString(audioNode, "type");
            if (AudioMimes.Contains(type))
            {
                track.AudioType = type;
                track.AudioOffset = ReadInt64(audioNode, "offset");
                track.AudioSize = ReadInt64(audioNode, "size");
                if (track.AudioSize <= 0 || track.AudioSize > MaxAudio || track.AudioOffset < 0) track.AudioType = null;
            }
        }
        if (track.Source == "youtube" && track.VideoId is not null && track.VideoId.Length > 0)
        {
            track.AudioType = null; // streaming entry; not restorable as local audio
            supported = true;
            return track;
        }
        if (track.Id.Length == 0) return track;
        if (track.Title.Length == 0) track.Title = "Untitled";
        if (track.Artist.Length == 0) track.Artist = "Unknown artist";
        track.FileName = Path.GetFileName(string.IsNullOrWhiteSpace(track.FileName) ? track.Id + ".bin" : track.FileName);
        supported = track.HasAudio;
        return track;
    }

    static string DuplicateKey(string title, string artist, double duration)
    {
        static string Key(string value) => new(value.ToLowerInvariant().Where(char.IsLetterOrDigit).ToArray());
        string t = Key(title ?? ""), a = Key(artist ?? "");
        if (t.Length < 2) return "";
        return a + "|" + t + "|" + (int)Math.Round(duration / 3);
    }

    static string SafeId(string value)
    {
        if (string.IsNullOrWhiteSpace(value)) return "";
        var builder = new System.Text.StringBuilder(value.Length);
        foreach (char c in value)
        {
            if (char.IsLetterOrDigit(c) || c is '-' or '_' or '.') builder.Append(c);
            if (builder.Length > 64) return "";
        }
        return builder.ToString();
    }

    static bool IsSafeText(string? value, int max) => value is null || value.Length <= max;

    static bool IsSafeArtwork(string? value)
    {
        if (value is null) return true;
        if (value.Length > 7 * 1024 * 1024) return false;
        return value.StartsWith("data:image/", StringComparison.OrdinalIgnoreCase);
    }

    static string ReadString(JsonElement node, string name) =>
        node.TryGetProperty(name, out var value) && value.ValueKind == JsonValueKind.String ? value.GetString() ?? "" : "";

    static string ReadStringValue(JsonElement node) => node.ValueKind == JsonValueKind.String ? node.GetString() ?? "" : "";

    static string? NullableString(JsonElement node, string name)
    {
        string value = ReadString(node, name);
        return value.Length == 0 ? null : value;
    }

    static long ReadInt64(JsonElement node, string name) =>
        node.TryGetProperty(name, out var value) && value.ValueKind == JsonValueKind.Number && value.TryGetInt64(out long l) ? l : 0;

    static double ReadDouble(JsonElement node, string name) =>
        node.TryGetProperty(name, out var value) && value.ValueKind == JsonValueKind.Number && value.TryGetDouble(out double d) && double.IsFinite(d) ? d : 0;

    static bool ReadBool(JsonElement node, string name) =>
        node.TryGetProperty(name, out var value) && value.ValueKind == JsonValueKind.True;

    static string ExtensionFor(TrackRecord item)
    {
        string ext = Path.GetExtension(item.FileName ?? "").TrimStart('.').ToLowerInvariant();
        if (ext.Length is > 0 and <= 8 && ext.All(char.IsLetterOrDigit)) return "." + ext;
        return item.AudioType switch
        {
            "audio/mpeg" => ".mp3", "audio/wav" => ".wav", "audio/ogg" => ".ogg",
            "audio/flac" => ".flac", "audio/mp4" or "audio/x-m4a" => ".m4a",
            "audio/aiff" => ".aiff", "audio/webm" => ".webm", _ => ".audio",
        };
    }

    static string SanitizeFile(string name)
    {
        var invalid = Path.GetInvalidFileNameChars();
        return new string(name.Select(c => invalid.Contains(c) ? '_' : c).ToArray());
    }

    static void CopyRange(string source, long offset, long length, string destination)
    {
        using var input = new FileStream(source, FileMode.Open, FileAccess.Read, FileShare.Read);
        input.Seek(offset, SeekOrigin.Begin);
        using var output = File.Create(destination);
        var buffer = new byte[1024 * 1024];
        long remaining = length;
        while (remaining > 0)
        {
            int read = input.Read(buffer, 0, (int)Math.Min(buffer.Length, remaining));
            if (read <= 0) throw new InvalidDataException("Corrupt backup");
            output.Write(buffer, 0, read);
            remaining -= read;
        }
    }

    static string? WriteArtwork(string tempDir, string? dataUri)
    {
        if (string.IsNullOrEmpty(dataUri)) return null;
        const string prefix = "base64,";
        int at = dataUri.IndexOf(prefix, StringComparison.Ordinal);
        if (at < 0) return null;
        string meta = dataUri[..at];
        if (!meta.StartsWith("data:image/", StringComparison.OrdinalIgnoreCase)) return null;
        string ext = meta.EndsWith("jpeg", StringComparison.OrdinalIgnoreCase) || meta.EndsWith("jpg", StringComparison.OrdinalIgnoreCase) ? ".jpg"
            : meta.EndsWith("png", StringComparison.OrdinalIgnoreCase) ? ".png"
            : meta.EndsWith("webp", StringComparison.OrdinalIgnoreCase) ? ".webp" : ".jpg";
        byte[] bytes;
        try { bytes = Convert.FromBase64String(dataUri[(at + prefix.Length)..]); }
        catch (FormatException) { return null; }
        if (bytes.Length is 0 or > 7 * 1024 * 1024) return null;
        string path = Path.Combine(tempDir, "artwork-" + Guid.NewGuid().ToString("N") + ext);
        File.WriteAllBytes(path, bytes);
        return path;
    }

    static void WriteAtomic(string path, string contents)
    {
        string temp = path + ".tmp-" + Guid.NewGuid().ToString("N");
        File.WriteAllText(temp, contents);
        File.Move(temp, path, true);
    }

    static void Rollback(string libraryPath, string? oldLibrary, string playlistsPath, string? oldPlaylists, string historyPath, string? oldHistory)
    {
        if (oldLibrary is not null) try { WriteAtomic(libraryPath, oldLibrary); } catch (Exception) { }
        if (oldPlaylists is not null) try { WriteAtomic(playlistsPath, oldPlaylists); } catch (Exception) { }
        if (oldHistory is not null) try { WriteAtomic(historyPath, oldHistory); } catch (Exception) { }
    }

    static VolumeFix? ParseVolumeFix(JsonObject? node)
    {
        if (node is null) return null;
        double Get(string name, double fallback) =>
            node.TryGetPropertyValue(name, out var value) && value is JsonValue v && v.TryGetValue<double>(out double d) && double.IsFinite(d) ? d : fallback;
        bool GetBool(string name) =>
            node.TryGetPropertyValue(name, out var value) && value is JsonValue v && v.TryGetValue<bool>(out bool b) && b;
        IReadOnlyList<VolumeFixSection>? sections = null;
        if (node.TryGetPropertyValue("sections", out var sectionsNode) && sectionsNode is JsonArray array)
        {
            var list = new List<VolumeFixSection>();
            foreach (var item in array)
            {
                if (item is not JsonObject section) continue;
                double GetSectionValue(string name) =>
                    section.TryGetPropertyValue(name, out var value) && value is JsonValue v && v.TryGetValue<double>(out double d) ? d : double.NaN;
                double start = GetSectionValue("start"), end = GetSectionValue("end"), gain = GetSectionValue("gain");
                if (double.IsFinite(start) && double.IsFinite(end) && double.IsFinite(gain) && end > start)
                    list.Add(new VolumeFixSection(start, end, gain));
            }
            if (list.Count > 0) sections = list;
        }
        string action = node.TryGetPropertyValue("action", out var actionValue) && actionValue is JsonValue actionJson && actionJson.TryGetValue<string>(out string? a) ? a ?? "balanced" : "balanced";
        int algorithmVersion = (int)Get("algorithmVersion", VolumeAnalysis.VolumeFixVersion);
        return new VolumeFix(
            Get("gain", 1), Get("rmsDb", -70), Get("peakDb", 0), Get("lufs", -70),
            GetBool("applied"), GetBool("limiterAssisted"), action, algorithmVersion,
            (long)Get("measuredAt", 0), sections);
    }
}
