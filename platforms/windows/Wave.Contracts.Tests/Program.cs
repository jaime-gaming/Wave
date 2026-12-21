using System.Linq;
using Wave.Windows;
using Wave.Windows.Sync;
using System.Text.Json;
// The Windows CI job asks why this process dies mid-run without printing
// anything. Mark any unhandled exception with a unique, short prefix so the
// workflow can grep it out of the log.
AppDomain.CurrentDomain.UnhandledException += (_, args) => {
    // GitHub keeps only the first few annotations per step, so print the
    // frames as ::error:: lines as well: they name the method, file and line
    // of the crash even when everything else is crowded out.
    try {
        var ex = args.ExceptionObject as Exception;
        string text = ex?.ToString() ?? "unknown";
        string first = text.Split('\n')[0].Trim();
        Console.WriteLine("CONTRACT-CRASH: " + first);
        Console.Out.Flush();
        int shown = 0;
        foreach (var raw in text.Split('\n')) {
            string line = raw.Trim();
            if (line.StartsWith("at ", StringComparison.Ordinal) && shown < 5) {
                Console.WriteLine("::error::" + line);
                Console.Out.Flush();
                shown++;
            }
        }
    } catch { }
};
void Check(bool condition, string name) { if (!condition) throw new Exception(name); Console.WriteLine("PASS " + name); }
var sleep = new SleepTimer();
var sleepStart = new DateTimeOffset(2026, 11, 16, 12, 0, 0, TimeSpan.Zero);
sleep.Set(15, sleepStart);
Check(sleep.RemainingMinutes(sleepStart.AddMinutes(14)) == 1 && !sleep.Expired(sleepStart.AddMinutes(14)), "sleep timer uses elapsed time");
Check(sleep.Expired(sleepStart.AddMinutes(16)), "sleep timer expires after sleep or a delayed tick");
sleep.Cancel();
Check(!sleep.Expired(sleepStart.AddHours(2)), "cancelled sleep timer stays off");
var a = new Song("a", "First", "Artist", "Album", "a.wav", "a.wav");
var b = a with { Id = "b", Title = "Second" };
var placeholderAlbum = a with { Artist = "Wave Tests", Album = " WAVE-tests " };
Check(NativeCollections.AlbumIsArtist(placeholderAlbum) && placeholderAlbum.Album == " WAVE-tests "
    && !NativeCollections.AlbumIsArtist(a) && !NativeCollections.AlbumIsArtist(a with { Artist = "", Album = "" }), "artist-name album placeholders are hidden without changing songs");
Check(NativeCollections.Resolve(new[] { "b", "missing", "b", "a" }, new[] { a, b }).Select(s => s.Id).SequenceEqual(new[] { "b", "a" }), "ordered playlist snapshot excludes missing/duplicate IDs");
Check(Math.Abs(NativeCollections.MixWindow(90, 60) - 12) < .00001
    && Math.Abs(NativeCollections.MixWindow(180, 180) - 21.6) < .00001
    && Math.Abs(NativeCollections.MixWindow(400, 400) - 24) < .00001
    && NativeCollections.MixWindow(8, 90) == 0
    && NativeCollections.MixWindow(double.NaN, 90) == 0, "automatic bounded mix window");
var (handOut, handIn) = NativeCollections.HandoverGains(.25);
var (lateOut, lateIn) = NativeCollections.HandoverGains(.75);
Check(Math.Abs(handOut * handOut + handIn * handIn - 1) < 1e-9 && handIn > .6 && lateOut < .6 && lateIn > .8, "staged handover arrives early and leaves late");
Check(NativeCollections.ArtistCredits("A feat. B").SequenceEqual(new[] { "A", "B" }), "featured artist credits");
Check(NativeCollections.ArtistCredits("A (ft. B)").SequenceEqual(new[] { "A", "B" }), "parenthesized featured artist credits");
Check(NativeCollections.ArtistCredits("A; B, a").SequenceEqual(new[] { "A", "B" }), "artist credits deduplicate case insensitively");
Check(NativeCollections.ArtistCredits("Earth, Wind & Fire, B").SequenceEqual(new[] { "Earth, Wind & Fire", "B" }), "comma in a band name is protected");
Check(NativeCollections.ArtistCredits("Simon & Garfunkel").SequenceEqual(new[] { "Simon & Garfunkel" }), "ambiguous ampersands are preserved");
Check(NativeCollections.ArtistCredits("A (Live, 2020); B").SequenceEqual(new[] { "A (Live, 2020)", "B" }), "commas inside parentheses are preserved");
Check(NativeCollections.ArtistCredits("\uE000999\uE001").Single() == "\uE000999\uE001", "untrusted placeholder does not crash");
Check(NativeCollections.ArtistCredits("\uE0000\uE001; Earth, Wind & Fire").SequenceEqual(new[] { "\uE0000\uE001", "Earth, Wind & Fire" }), "placeholder does not collide with input");
var duet = a with { Id = "duet", Artist = "A, B" };
Check(NativeCollections.ArtistGroups(new[] { duet }).Count(g => g.Any(s => s.Id == "duet")) == 2, "each credited artist gets the song");
Check(NativeCollections.ArtistGroups(new[] { duet, duet with { Id = "duet-two", Artist = "a, C" } }).Single(g => g.Key.Equals("A", StringComparison.OrdinalIgnoreCase)).Count() == 2, "artist names group case insensitively");
var queue = new List<Song> { a, b };
Check(NativeCollections.Move(queue, 1, 0)[0].Id == "b" && queue[0].Id == "a", "queue movement does not mutate the active snapshot");
Check(JsonSerializer.Deserialize<Preferences>("{\"Crossfade\":0}") is { Mix: null, Crossfade: 0 }, "legacy disabled overlap remains disabled");
var folder = Path.Combine(Path.GetTempPath(), "wave-contracts-" + Guid.NewGuid());
try {
    NativeCollections.Save(folder, "session.json", new ListeningSession(new() { "b", "a" }, "a", 12.5));
    Check(NativeCollections.Load<ListeningSession>(folder, "session.json") is { CurrentId: "a", Position: 12.5 }, "listening state round trip");
    NativeCollections.Save(folder, "playlists.json", new[] { new NativePlaylist("mix", "Daily mix", "Snapshot", new() { "a", "b" }) });
    Check(NativeCollections.Load<List<NativePlaylist>>(folder, "playlists.json")![0].TrackIds.Count == 2, "playlist snapshot round trip");
} finally { if (Directory.Exists(folder)) Directory.Delete(folder, true); }

var tooSmall = Enumerable.Range(0, 6).Select(i => a with { Id = $"small-{i}", Genre = "Rock" }).ToList();
Check(NativeCollections.DailyMixes(tooSmall, new DateOnly(2026, 10, 16)).Count == 0, "daily mixes require at least seven songs");
var tagged = Enumerable.Range(0, 8).Select(i => a with { Id = i.ToString(), Genre = "Rock", Artwork = $"art-{i % 4}.png" }).ToList();
var rockMix = NativeCollections.DailyMixes(tagged, new DateOnly(2026, 10, 16)).Single();
Check(rockMix.Label == "Rock" && rockMix.Songs.Count == 8, "daily mix uses actual genre tags");
Check(rockMix.Covers != null && rockMix.Covers.Count == 3 && rockMix.Covers.Select(c => c.Artwork).Distinct().Count() == 3, "daily mix locks distinct covers for the calendar day");
Check(NativeCollections.DailyMixes(tagged.Select(s => s with { Genre = null, Artist = "---" }), new DateOnly(2026, 10, 16)).Count == 0, "unknown styles are not fabricated");


var artFolder = Path.Combine(Path.GetTempPath(), "wave-art-" + Guid.NewGuid());
try {
    Directory.CreateDirectory(artFolder);
    var cover = Path.Combine(artFolder, "cover.jpg");
    File.WriteAllBytes(cover, new byte[] { 0xff, 0xd8, 0xff, 0xd9 });
    Check(Library.FindFolderArtwork(Path.Combine(artFolder, "song.mp3")) == cover, "folder cover lookup preserves the original file");
} finally { if (Directory.Exists(artFolder)) Directory.Delete(artFolder, true); }


Check(Library.SafeFileUri(Path.Combine(Path.GetTempPath(), "Track #1 [100%].mp3")).AbsoluteUri.Contains("%231"), "file URIs preserve # and % safely");
var recoveryFolder = Path.Combine(Path.GetTempPath(), "wave-recover-" + Guid.NewGuid());
try {
    NativeCollections.Save(recoveryFolder, "session.json", new ListeningSession(new() { "a" }, "a", 4.0));
    NativeCollections.Save(recoveryFolder, "session.json", new ListeningSession(new() { "a", "b" }, "b", 9.5));
    File.WriteAllText(Path.Combine(recoveryFolder, "session.json"), "{corrupt-truncated");
    var recovered = NativeCollections.Load<ListeningSession>(recoveryFolder, "session.json");
    Check(recovered != null && recovered.CurrentId == "a", "corrupted storage recovers cleanly from rolling backup");
} finally { if (Directory.Exists(recoveryFolder)) Directory.Delete(recoveryFolder, true); }


var ambientSong = a with { Id = "amb", Title = "Midnight Ocean Rain", Genre = "Ambient", Artist = "Soft One" };
var technoSong = a with { Id = "tec", Title = "Turbo Rave Fire", Genre = "Techno", Artist = "Loud Two" };
var ambientVec = NativeMood.AnalyzeSong(ambientSong);
var technoVec = NativeMood.AnalyzeSong(technoSong);
Check(technoVec.Energy > ambientVec.Energy + 0.4, "local mood engine distinguishes calm and energetic music");
var moodSession = NativeMood.InferSession(
    new[] { ambientSong, technoSong },
    new[] {
        new NativeMoodSignal("amb", 190, 200, true, DateTimeOffset.UtcNow.ToUnixTimeMilliseconds() - 30_000),
        new NativeMoodSignal("tec", 4, 200, false, DateTimeOffset.UtcNow.ToUnixTimeMilliseconds() - 5_000),
    },
    ambientSong);
Check(moodSession.Energy < 0.45, "local mood engine anchors full listens and repels quick skips");

var autoplayLibrary = Enumerable.Range(0, 6).Select(i => a with { Id = $"history-{i}", Artist = $"Artist {i}" }).ToList();
var recycled = NativeMood.PickAutoplayNext(autoplayLibrary, autoplayLibrary[^1], autoplayLibrary.Select(s => s.Id), Array.Empty<NativeMoodSignal>(), new Random(7));
Check(recycled != null && new[] { "history-0", "history-1", "history-2" }.Contains(recycled.Id), "autoplay recycles the oldest songs after exhausting the library");

var retryNow = new DateTime(2026, 10, 17, 12, 0, 0, DateTimeKind.Utc);
Check(LyricsClient.RetryDeadline(retryNow, new System.Net.Http.Headers.RetryConditionHeaderValue(TimeSpan.FromSeconds(2))) == retryNow.AddSeconds(2), "short lyric Retry-After does not impose a minute");
Check(LyricsClient.RetryDeadline(retryNow, new System.Net.Http.Headers.RetryConditionHeaderValue(new DateTimeOffset(retryNow.AddSeconds(5)))) == retryNow.AddSeconds(5), "HTTP-date lyric Retry-After is honored");
var compatibleLyrics = LyricsClient.Parse("\uFEFF[Offset: 500]\r[00:02,50][00:12.50]<00:02.50>Hello <00:03>world");
Check(compatibleLyrics.Count == 2 && Math.Abs(compatibleLyrics[0].Time - 2) < .001 && Math.Abs(compatibleLyrics[1].Time - 12) < .001 && compatibleLyrics.All(line => line.Text == "Hello world"), "LRC BOM, offset, comma, repeated lines and word markers");
Check(LyricsClient.Parse("[offset:999999999999999999999999]\n[00:01]Text").Count == 0, "invalid large LRC offset fails safely");
Check(LyricsClient.RetryDeadline(retryNow, null) == retryNow.AddSeconds(60), "missing lyric Retry-After uses a conservative fallback");
Check(LyricsClient.RetryDeadline(retryNow, new System.Net.Http.Headers.RetryConditionHeaderValue(TimeSpan.Zero)) == retryNow.AddSeconds(1), "expired/zero lyric Retry-After avoids an immediate retry loop");


Check(Listening.Threshold(240) == 30 && Listening.Threshold(40) == 20 && Listening.Threshold(3) == 5, "a play needs half the song, at most thirty seconds, at least five");
Check(Listening.Counts(30, 240) && !Listening.Counts(29, 240) && !Listening.Counts(10, 40), "the play threshold matches the other builds");
var heardAt = new DateTimeOffset(2026, 10, 29, 12, 0, 0, TimeSpan.Zero).ToUnixTimeMilliseconds();
var played = new List<Play> {
    new("a", heardAt - 2000, 40, true), new("a", heardAt - 1000, 50, true),
    new("b", heardAt - 500, 60, true), new("gone", heardAt - 400, 90, false),
    new("a", heardAt - 30L * 24 * 60 * 60 * 1000, 30, false),
};
var listened = Listening.Summarise(played, new List<Song> { a, b }, heardAt);
Check(listened.TotalSeconds == 270 && listened.WeekPlays == 3 && listened.UniqueSongs == 2, "a deleted song keeps its seconds but leaves the lists");
Check(listened.TopSongs[0].Song.Id == "a" && listened.TopSongs[0].Count == 3, "the most played song leads, counting every play");
Check(listened.Recent.Take(2).Select(s => s.Id).SequenceEqual(new[] { "b", "a" }), "recent listens are newest first");
Check(Listening.Time(20) == "less than a minute" && Listening.Time(120) == "2 min" && Listening.Time(3600) == "1 h" && Listening.Time(5400) == "1 h 30 min", "listening time reads as words");
var historyFolder = Path.Combine(Path.GetTempPath(), "wave-history-" + Guid.NewGuid());
try {
    var started = Listening.Add(historyFolder, new List<Play>(), played[0]);
    Check(Listening.Add(historyFolder, started, played[1]).Count == 2 && Listening.Load(historyFolder).Count == 2, "history round trip keeps one row per listen");
    var updated = Listening.Add(historyFolder, started, played[0] with { Seconds = 90 });
    Check(updated.Count == 1 && updated[0].Seconds == 90, "checkpoints update the same listen without losing time");
    Listening.Clear(historyFolder);
    Check(Listening.Load(historyFolder).Count == 0, "clearing history forgets every listen");
} finally { if (Directory.Exists(historyFolder)) Directory.Delete(historyFolder, true); }


var weekNow = new DateTimeOffset(2026, 10, 29, 20, 0, 0, TimeSpan.Zero).ToUnixTimeMilliseconds();
long DaysAgo(int days) => weekNow - days * 24L * 60 * 60 * 1000;
var weekPlays = new List<Play> {
    new("a", DaysAgo(1), 200, true), new("a", DaysAgo(2), 200, true),
    new("b", DaysAgo(0), 120, true), new("b", DaysAgo(9), 300, true),
};
var week = Listening.Recap(weekPlays, new List<Song> { a, b }, weekNow);
Check(week.Seconds == 520 && week.Plays == 3 && week.Tracks == 2, "the recap counts only the last seven days");
Check(week.PreviousSeconds == 300, "the seven days before are the comparison, not the week");
Check(week.Songs.First().Id == "a" && week.TopSongs.First().Count == 2, "the week's most played song leads the Remix");
Check(Listening.WeekRange(week.Start, week.End).Contains("\u2013"), "the recap names its window in one line");
Check(week.Days.Count == 7 && week.Days.Sum(day => day.Seconds) == week.Seconds && week.Days.Sum(day => day.Plays) == week.Plays, "the week draws as seven bars that add up to its number");
Check(week.Hours.Count == 24 && week.Hours.Sum() == week.Plays, "the week has an hour for every play");
Check(Listening.Recap(weekPlays, new List<Song> { a with { Genre = "Ambient" }, b }, weekNow).Genres.First().Genre == "Ambient", "the week names its most played genre");
var collaborationWeek = Listening.Recap(weekPlays, new List<Song> { a with { Artist = "A, B" }, b with { Artist = "a" } }, weekNow);
Check(collaborationWeek.Artists == 2 && collaborationWeek.TopArtists.Single(x => x.Artist.Equals("a", StringComparison.OrdinalIgnoreCase)).Count == 3 && collaborationWeek.TopArtists.Any(x => x.Artist == "B"), "recap counts each collaborator and groups name casing");
foreach (var recap in new[] { Listening.MonthlyRecap(weekPlays, new List<Song> { a with { Artist = "A, B" }, b with { Artist = "a" } }, weekNow), Listening.YearlyRecap(weekPlays, new List<Song> { a with { Artist = "A, B" }, b with { Artist = "a" } }, weekNow) })
    Check(recap.Artists == 2 && recap.TopArtists.Any(x => x.Artist == "B"), "period recap separates collaborators");
var thinWeek = Listening.Recap(new List<Play> { new("a", DaysAgo(0), 120, true) }, new List<Song> { a, b }, weekNow);
Check(thinWeek.Songs.Select(s => s.Id).Distinct().Count() == thinWeek.Songs.Count, "a topped-up Remix never repeats a song");



Localization.Init("es");
Check(Localization.T("Play") == "Reproducir", "the Spanish table answers a known line");
Check(Localization.T("Daily mix {number}", new Dictionary<string, string> { ["number"] = "3" }) == "Mezcla diaria 3", "placeholders fill in Spanish");
Localization.Init("en");
Check(Localization.T("Play") == "Play", "the English choice keeps the original wording");
Check(Localization.T("A line nobody translated") == "A line nobody translated", "an unknown line falls back to itself");
Localization.Init("system");

var crowdedMixes = Enumerable.Range(0, 5).SelectMany(g => Enumerable.Range(0, 35).Select(i => a with { Id = $"mix-{g}-{i}", Genre = $"Style {g}" }));
var boundedMixes = NativeCollections.DailyMixes(crowdedMixes, new DateOnly(2026, 11, 6));
Check(boundedMixes.Count == 3 && boundedMixes.All(mix => mix.Songs.Count is >= 14 and <= 20), "daily mixes are capped at three lists and twenty songs");


var monthly = Listening.MonthlyRecap(weekPlays, new List<Song> { a, b }, weekNow);
var yearly = Listening.YearlyRecap(weekPlays, new List<Song> { a, b }, weekNow);
Check(monthly.Plays >= week.Plays && yearly.Plays >= monthly.Plays && yearly.Seconds == 820, "monthly and yearly Remix recaps aggregate plays cleanly");



Check(NativePerformance.Profile(new DeviceSignals(ReducedMotion: true)) == NativeDeviceProfile.Lite, "reduced motion selects the automatic lite profile");
Check(NativePerformance.Profile(new DeviceSignals(MemoryGB: 8, Cores: 8)) == NativeDeviceProfile.Full, "capable hardware keeps the full profile");
Check(NativePerformance.Profile(new DeviceSignals(MemoryGB: 2, Cores: 2, LowPowerMode: true)) == NativeDeviceProfile.Lite, "low-power modest hardware selects lite");
var phoneRemix = NativeLayout.Remix(360, 740, 1, NativeDeviceProfile.Full);
var tabletRemix = NativeLayout.Remix(820, 1180, 1, NativeDeviceProfile.Balanced);
var fourKRemix = NativeLayout.Remix(3840, 2160, 1, NativeDeviceProfile.Full);
Check(phoneRemix.Columns == 1 && tabletRemix.Columns == 2 && fourKRemix.Columns == 4, "Remix columns adapt from phones to tablets to 4K");
Check(phoneRemix.MaxContentWidth == 360 && fourKRemix.MaxContentWidth == 3840, "Remix never reserves an empty right-hand strip");
Check(fourKRemix.HeroSize > phoneRemix.HeroSize && fourKRemix.Padding >= phoneRemix.Padding, "Remix type and spacing scale with the window");

string PulseLyrics(int start) => string.Join("\n", Enumerable.Range(0, 80).Select(i => {
    int seconds = start + i * 2;
    return $"[{seconds / 60:00}:{seconds % 60:00}.00]Line {i}";
}));
var pulseA = a with { Id = "pulse-a", Duration = 240, Bpm = 120, BarOffset = .05, Lyrics = PulseLyrics(30) };
var pulseB = a with { Id = "pulse-b", Duration = 240, Bpm = 120, BarOffset = .05, Lyrics = PulseLyrics(30) };
var equalPulse = NativePulse.Plan(pulseA, pulseB);
Check(equalPulse != null && equalPulse.PulseAligned && equalPulse.Bars == 9 && Math.Abs(equalPulse.Overlap - 18) < .001, "equal-tempo instrumentals meet on both downbeats for nine bars");
var driftingPulse = NativePulse.Plan(pulseA, pulseB with { Id = "pulse-c", Bpm = 126 });
Check(driftingPulse != null && driftingPulse.Bars < equalPulse!.Bars, "different tempos keep the bar-aligned overlap short enough to avoid drift");
var octavePulse = NativePulse.Plan(pulseA with { Bpm = 174 }, pulseB with { Bpm = 89.5 });
Check(octavePulse != null && octavePulse.Overlap * Math.Abs(1 - 89.5 * 2 / 174.0) <= NativePulse.DriftBeats * 60 / 174.0 + .001, "near half-time still bounds residual drift");
var taggedBpm = NativePulse.Grid(pulseA);
var inferredBpm = NativePulse.EstimatedBpm(NativePulse.LrcStamps((pulseA with { Bpm = null, BarOffset = null }).Lyrics));
Check(taggedBpm != null && Math.Abs(taggedBpm.Bpm - 120) < .001, "optional local tempo tags describe the Mix grid");
Check(inferredBpm != null && Math.Abs(inferredBpm.Value - 120) < .001, "steady local LRC timings infer the same pulse without a tag");
Check(NativePulse.Plan(pulseA with { Bpm = null, BarOffset = null }, pulseB with { Bpm = null, BarOffset = null }) != null, "LRC-inferred pulses still align both instrumental edges");


var endingFade = a with { Id = "ending-fade", Duration = 200, Bpm = 120, Lyrics = "[02:50.00]Last line" };
var endingEcho = a with { Id = "ending-echo", Duration = 200, Bpm = 120, Lyrics = "[03:16.00]Last line" };
Check(NativeEnding.Detect(endingFade) == NativeEndingShape.FadeToZero && NativeEnding.Detect(endingEcho) == NativeEndingShape.EchoCut, "Mix endings vary with the detected outgoing tail");
Check(NativeEnding.Cut(NativeEndingShape.EchoCut) == 1 && NativeEnding.Cut(NativeEndingShape.FadeToZero) == 1, "both tails fade to silence");
var echoAtCut = NativeEnding.Gains(.75, NativeEndingShape.EchoCut);
Check(echoAtCut.Outgoing > 0 && NativeEnding.Gains(1, NativeEndingShape.EchoCut).Outgoing < .00001, "echo tail fades continuously");


using (var vector = JsonDocument.Parse(File.ReadAllText(Path.Combine(AppContext.BaseDirectory, "backup-v2.json")))) {
    var fixture = vector.RootElement;
    var backup = Convert.FromBase64String(fixture.GetProperty("fileBase64").GetString()!);
    var password = fixture.GetProperty("password").GetString()!;
    using var plain = new MemoryStream();
    var fingerprint = WaveBackup.Decrypt(new MemoryStream(backup), plain, password);
    Check(fingerprint == fixture.GetProperty("fingerprint").GetString() && Convert.ToBase64String(plain.ToArray()) == fixture.GetProperty("archiveBase64").GetString(), "Windows decrypts and verifies the web backup vector byte for byte");
    bool rejected = false;
    try { WaveBackup.Decrypt(new MemoryStream(backup), new MemoryStream(), "wrong password"); }
    catch (InvalidDataException) { rejected = true; }
    Check(rejected, "Windows rejects the wrong backup password");
    rejected = false;
    try { WaveBackup.Decrypt(new MemoryStream(backup[..^1]), new MemoryStream(), password); }
    catch (InvalidDataException) { rejected = true; }
    Check(rejected, "Windows rejects a truncated backup");
    rejected = false;
    try { WaveBackup.Decrypt(new MemoryStream(backup.Concat(new byte[] { 0 }).ToArray()), new MemoryStream(), password); }
    catch (InvalidDataException) { rejected = true; }
    Check(rejected, "Windows rejects trailing backup bytes");
    backup[^1] ^= 1; rejected = false;
    try { WaveBackup.Decrypt(new MemoryStream(backup), new MemoryStream(), password); }
    catch (InvalidDataException) { rejected = true; }
    Check(rejected, "Windows rejects corrupted backup bytes");
}

// WAVEBK1 export + restore round trip: bytes, metadata, playlists and history survive.
var exportFolder = Path.Combine(Path.GetTempPath(), "wave-export-" + Guid.NewGuid());
var importFolder = Path.Combine(Path.GetTempPath(), "wave-import-" + Guid.NewGuid());
try {
    Directory.CreateDirectory(exportFolder);
    var srcAudio = Path.Combine(exportFolder, "source-a.wav");
    byte[] audioBytes = Enumerable.Range(0, 4096).Select(i => (byte)(i % 251)).ToArray();
    File.WriteAllBytes(srcAudio, audioBytes);
    var artFile = Path.Combine(exportFolder, "cover.png");
    byte[] artBytes = new byte[] { 0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 1, 2, 3, 4 };
    File.WriteAllBytes(artFile, artBytes);
    var fixMeasure = new VolumeFix(1.4, -20, -1, -14, true, false, "boost", VolumeAnalysis.VolumeFixVersion, 1234, null);
    var srcSong = new Song("export-id-a", "Song A", "Artist A", "Album", "a.wav", srcAudio, 123.5, true, "lyrics a", 777, artFile, "Rock", 0, 0, false, null, null, fixMeasure);
    var exportPlaylists = new List<NativePlaylist> { new NativePlaylist("pl-a", "Backup mix", "round trip", new() { "export-id-a" }) };
    var exportPlays = new List<Play> { new Play("export-id-a", 1000, 90, true) };
    string destination = Path.Combine(exportFolder, "library.wavebk2");
    var export = BackupArchive.Export(exportFolder, exportFolder, new List<Song> { srcSong }, exportPlaylists, exportPlays, destination, "correct horse battery staple");
    Check(export.Tracks == 1 && File.Exists(destination), "Windows builds a signed encrypted backup");

    using var prepared = BackupArchive.Prepare(destination, "correct horse battery staple", importFolder, Path.Combine(importFolder, "audio"));
    Check(prepared.TrackCount == 1 && prepared.PlaylistCount == 1 && prepared.YouTubeCount == 0, "Windows verifies and parses the backup before touching the library");
    var restored = prepared.Apply(false, merge: true);
    var restoredSongs = new Library(importFolder).Load();
    Check(restored.Tracks == 1 && restoredSongs.Count == 1, "restore materializes the song");
    Check(restoredSongs[0].Path.StartsWith(Path.Combine(importFolder, "audio"), StringComparison.OrdinalIgnoreCase)
        && File.ReadAllBytes(restoredSongs[0].Path).SequenceEqual(audioBytes), "restored audio is byte for byte identical");
    Check(restoredSongs[0].Title == "Song A" && restoredSongs[0].Favorite && restoredSongs[0].Lyrics == "lyrics a" && restoredSongs[0].CheckedAt == 777, "restored metadata survives the round trip");
    Check(restoredSongs[0].VolumeFix?.Gain == 1.4 && restoredSongs[0].Genre == "Rock", "fix-volume measurement and genre round trip");
    Check(restoredSongs[0].Artwork != null && File.Exists(restoredSongs[0].Artwork) && File.ReadAllBytes(restoredSongs[0].Artwork!).SequenceEqual(artBytes), "restored artwork is written alongside the song");
    Check(NativeCollections.Load<List<NativePlaylist>>(importFolder, "playlists.json")!.Single().TrackIds.Contains(restoredSongs[0].Id), "restored playlists point at the restored song");
    Check(Listening.Load(importFolder).Single().Seconds == 90, "listening history round trips");

    using var again = BackupArchive.Prepare(destination, "correct horse battery staple", importFolder, Path.Combine(importFolder, "audio"));
    var skipped = again.Apply(skipDuplicates: true, merge: true);
    Check(skipped.Tracks == 0 && skipped.Duplicates == 1 && new Library(importFolder).Load().Count == 1, "restoring into a populated library skips songs that are already present");

    try { using var bad = BackupArchive.Prepare(destination, "wrong password", importFolder, Path.Combine(importFolder, "audio2")); Check(false, "restore accepts a wrong password"); }
    catch (InvalidDataException) { Check(true, "restore rejects a wrong password before touching the library"); }
    Check(new Library(importFolder).Load().Count == 1, "a failed restore leaves the library untouched");
} finally {
    if (Directory.Exists(exportFolder)) Directory.Delete(exportFolder, true);
    if (Directory.Exists(importFolder)) Directory.Delete(importFolder, true);
}

Check(NativeMood.DwellWeight(3, 240, true) < 0, "seeking to the end is not evidence of enjoying a whole song");

// wave-sync-v2 cross-platform conformance vector, pinned with byte-identical
// expectations on web (src/sync/conformance.test.ts), Android
// (WaveConformanceTest.kt) and iOS (WaveConformanceTests.swift). Do not edit
// the expected values: a mismatch means this build is not wire-compatible.
byte[] HexToBytes(string hex) => Enumerable.Range(0, hex.Length / 2).Select(i => Convert.ToByte(hex.Substring(i * 2, 2), 16)).ToArray();
var syncScalarA = HexToBytes("51c140993a112b92ac9ea713d835be335ac0ac8fdc02bf8376a3a2b56cd175dc");
var syncScalarB = HexToBytes("5a245a7b653c36c547de74fc60d97eefa7e47201aa96e36d9d95d273305c7c44");
var syncPubA = HexToBytes("04d233196310fbec0353260cb313a78a5aaea3a0141b6902350a9d965824bf5b85f4b8464289f81f486baf0ebe0aff46cc446c2fa79a78fc42452d9dfbe27fb641");
var syncPubB = HexToBytes("048177a84dbb11c965f018d4246998f93c22e4a2d805dd594bb99297e2d5a0973e5ef1b39ff7eb8a4c4a4a7dd2dd5c6be158d76a5f264fd639c7d89e0405b9a014");
var syncNonceA = Enumerable.Repeat((byte)1, 16).ToArray();
var syncNonceB = Enumerable.Repeat((byte)2, 16).ToArray();
var syncIdentityA = WaveSync.SyncIdentity.ImportPrivateKey(syncScalarA, "wave-conformance-1");
var syncIdentityB = WaveSync.SyncIdentity.ImportPrivateKey(syncScalarB, "wave-conformance-2");
Check(WaveSync.PublicKeyBytes(syncIdentityA).AsSpan().SequenceEqual(syncPubA) && WaveSync.PublicKeyBytes(syncIdentityB).AsSpan().SequenceEqual(syncPubB), "sync scalars reproduce the pinned public keys");
Check(WaveSync.SafetyCode(syncPubA, syncPubB) == "349675" && WaveSync.SafetyCode(syncPubB, syncPubA) == "349675", "safety code matches web, Android and iOS");
var syncKeyA = WaveSync.DeriveSessionKey(syncIdentityA, syncPubB, syncNonceA, syncNonceB);
var syncKeyB = WaveSync.DeriveSessionKey(syncIdentityB, syncPubA, syncNonceB, syncNonceA);
Check(Convert.ToHexString(syncKeyA).ToLowerInvariant() == "dfe0096e3384367ac748bb6a8630be8b569e42986e30fd6120cc2cf08c89d0c0" && syncKeyA.AsSpan().SequenceEqual(syncKeyB), "session key matches web, Android and iOS");
var syncFrame = new WaveSync.SealedFrame(HexToBytes("a0a1a2a3a4a5a6a7a8a9aaab"), Convert.FromBase64String("ROrXp0Bq6TJ/GxTVaGDyqY6CBfyMXeYewzGxiN81Mw=="));
Check(System.Text.Encoding.UTF8.GetString(WaveSync.Open(syncKeyA, syncFrame, "host:1")!) == "hello from wave" && System.Text.Encoding.UTF8.GetString(WaveSync.Open(syncKeyB, syncFrame, "host:1")!) == "hello from wave", "opens the reference ciphertext");
Check(WaveSync.Open(syncKeyA, syncFrame, "guest:1") is null, "rejects the reference ciphertext under the wrong context");
var offCurve = (byte[])syncPubB.Clone(); offCurve[1] ^= 0xff;
var rejectedOffCurve = false;
try { WaveSync.DeriveSessionKey(syncIdentityA, offCurve, syncNonceA, syncNonceB); } catch (ArgumentException) { rejectedOffCurve = true; }
Check(rejectedOffCurve, "rejects a peer public key that is not on P-256");
var syncRoundTrip = WaveSync.Seal(syncKeyA, "windows sync round trip"u8.ToArray(), "host:1");
Check(System.Text.Encoding.UTF8.GetString(WaveSync.Open(syncKeyB, syncRoundTrip, "host:1")!) == "windows sync round trip", "seal/open round trip between the two directions");

// ---- device linking (v2): protocol behaviours the Windows port must keep ----
var syncPersonaA = WaveSync.SyncIdentity.ImportPrivateKey(syncScalarA, "link-conformance-host");
var syncPersonaB = WaveSync.SyncIdentity.ImportPrivateKey(syncScalarB, "link-conformance-guest");

string? hostToGuest = null, guestToHost = null;
var hostStates = new List<PairingState>();
var guestStates = new List<PairingState>();
string? hostSas = null, guestSas = null;
var host = new PairingSession("host", new PairingIdentity("link-conformance-host", syncPersonaA), "Conformance host", "windows",
    payload => hostToGuest = payload, (state, _) => hostStates.Add(state), sas => hostSas = sas);
var guest = new PairingSession("guest", new PairingIdentity("link-conformance-guest", syncPersonaB), "Conformance guest", "web",
    payload => guestToHost = payload, (state, _) => guestStates.Add(state), sas => guestSas = sas);
host.Start();
guest.Start();
Check(hostToGuest is not null && guestToHost is not null, "both pairing roles send their hello");
guest.Receive(hostToGuest!);
host.Receive(guestToHost!);
Check(hostSas is not null && hostSas == guestSas && hostSas.Length == 6, "both roles compute the same six-digit code");
Check(host.State == PairingState.AwaitingConfirmation && guest.State == PairingState.AwaitingConfirmation, "both roles wait for confirmation after hello");
hostToGuest = null;
host.Confirm();
Check(hostToGuest is not null, "host sealed its confirmation");
guest.Receive(hostToGuest!);
Check(guest.State == PairingState.AwaitingConfirmation, "the guest is still waiting for its own confirm after the host's arrives");
guestToHost = null;
guest.Confirm();
Check(guestToHost is not null, "guest sealed its confirmation");
host.Receive(guestToHost!);
Check(host.State == PairingState.Paired && guest.State == PairingState.Paired, "both roles are paired after the safety code is confirmed");

Dictionary<string, object?>? guestApplicationFrame = null;
guest.OnFrame = frame => guestApplicationFrame = new Dictionary<string, object?>(frame);
hostToGuest = null;
host.SendFrame("{\"type\":\"ping\",\"at\":42}");
Check(hostToGuest is not null, "paired devices seal an application frame");
guest.Receive(hostToGuest!);
Check(guestApplicationFrame is not null && guestApplicationFrame!["type"] as string == "ping" && SyncJson.AsLong(guestApplicationFrame["at"]) == 42, "the guest opens and decodes the host's sealed frame");

// A replayed frame must fail closed.
guestToHost = null;
var beforeReplay = guest.State;
hostToGuest = null;
host.SendFrame("{\"type\":\"ping\",\"at\":43}");
guest.Receive(hostToGuest!);
guest.Receive(hostToGuest!);
Check(beforeReplay == PairingState.Paired && guest.State == PairingState.Failed && guest.Failure == PairingFailure.Replay, "replaying a sealed frame fails the session closed");

// The pairing session expires when the clock advances past the TTL.
var fakeNow = 1_000L;
var expired = false;
var expiredStates = new List<PairingState>();
var timeoutPair = new PairingSession("host", new PairingIdentity("link-conformance-timeout", WaveSync.SyncIdentity.ImportPrivateKey(syncScalarB, "link-conformance-timeout")),
    "Timeout host", "windows", _ => { }, (state, _) => expiredStates.Add(state), now: () => fakeNow, ttlMs: 120_000);
timeoutPair.Start();
fakeNow += 119_999;
timeoutPair.Tick();
if (!expired) Check(timeoutPair.State == PairingState.Inviting, "an unexpired wait stays open");
fakeNow += 2;
timeoutPair.Tick();
Check(timeoutPair.State == PairingState.Failed && timeoutPair.Failure == PairingFailure.Timeout, "an expired wait fails closed");

// Remembered devices round-trip through the store (with a throwaway folder).
var rememberedFolder = Path.Combine(Path.GetTempPath(), "wave-remembered-" + Guid.NewGuid());
try {
    Directory.CreateDirectory(rememberedFolder);
    var devices = new SyncIdentityStore(rememberedFolder);
    Check(devices.RememberedDevices().Count == 0, "a fresh store remembers no devices");
    devices.Remember(new SyncRememberedDevice("remember-me", "Other device", "web", "fingerprint-1", 1000, 1000));
    Check(devices.RememberedDevices().Count == 1 && devices.Matches("remember-me", "fingerprint-1"), "a remembered device matches by id and fingerprint");
    devices.Touch("remember-me");
    Check(devices.RememberedDevices().Single().LastSeenAt >= devices.RememberedDevices().Single().PairedAt, "touch refreshes the last-seen time");
    devices.Remember(new SyncRememberedDevice("remember-me", "Renamed", "web", "fingerprint-1", 1000, 2000));
    Check(devices.RememberedDevices().Count == 1 && devices.RememberedDevices().Single().Name == "Renamed", "remembering the same id updates it instead of duplicating");
    devices.Forget("remember-me");
    Check(devices.RememberedDevices().Count == 0 && !devices.Matches("remember-me", "fingerprint-1"), "forgetting removes the device");
} finally { if (Directory.Exists(rememberedFolder)) Directory.Delete(rememberedFolder, true); }

// The identity store persists a key across opens (folder-isolated).
var identityFolder = Path.Combine(Path.GetTempPath(), "wave-identity-" + Guid.NewGuid());
try {
    Directory.CreateDirectory(identityFolder);
    var first = new SyncIdentityStore(identityFolder).Identity();
    var second = new SyncIdentityStore(identityFolder).Identity();
    Check(first.DeviceId == second.DeviceId && WaveSync.PublicKeyBytes(first.Key).AsSpan().SequenceEqual(WaveSync.PublicKeyBytes(second.Key)), "the device identity reopens from disk with the same key");
} finally { if (Directory.Exists(identityFolder)) Directory.Delete(identityFolder, true); }

// Signal envelope: compresses, round-trips and rejects damage.
var signalJson = "{\"description\":{\"type\":\"offer\",\"sdp\":\"v=0 o=- 1 1 IN IP4 0.0.0.0 s=- t=0 0 m=application 9 UDP/DTLS/SCTP 5000 c=IN IP4 0.0.0.0 a=mid:0 a=setup:actpass a=sctp-port:5000\"},\"candidates\":[],\"mode\":\"offer\"}";
var signal = SyncSignal.EncodePairingSignal(signalJson);
Check(signal is not null && SyncSignal.DecodePairingSignal(signal) == signalJson, "the signalling code round-trips through compression");
Check(SyncSignal.DecodePairingSignal("wave1.p.!!!not-base64!!!") is null, "a damaged signalling code is rejected");
var wire = SyncSignal.ReadWire(SyncJson.Parse(SyncSignal.WireJson("offer", "offer", "v=0 test")));
Check(wire is not null && wire.Value.Mode == "offer" && wire.Value.Sdp == "v=0 test", "the signalling wire format round-trips");
Check(SyncSignal.ReadConnectionCode("123-456") == "123456" && SyncSignal.ReadConnectionCode(" 123 456 ") == "123456" && SyncSignal.ReadConnectionCode("12345") is null, "six-digit rendezvous codes are validated");

// The chunked assembler accepts out-of-order chunks and verifies the digest.
var payload = System.Text.Encoding.UTF8.GetBytes(new string('w', 100));
var payloadSha = Convert.ToHexString(System.Security.Cryptography.SHA256.HashData(payload)).ToLowerInvariant();
var meta = new SyncProtocol.TransferMeta("loan-1", "track-1", payload.Length, payloadSha, 48, 3, null);
var receiveFolder = Path.Combine(Path.GetTempPath(), "wave-receive-" + Guid.NewGuid());
try {
    Directory.CreateDirectory(receiveFolder);
    var assembler = new SyncProtocol.TransferAssembler(meta, receiveFolder);
    assembler.Push(2, payload[96..]);
    assembler.Push(0, payload[..48]);
    var duplicateRejected = false;
    try { assembler.Push(0, payload[..48]); } catch (ArgumentException) { duplicateRejected = true; }
    Check(duplicateRejected, "a duplicated chunk is refused");
    assembler.Push(1, payload[48..96]);
    var assembled = assembler.Finish();
    Check(File.ReadAllBytes(assembled).Length == payload.Length, "out-of-order chunks assemble into the complete file");
    File.Delete(assembled);

    var corruptMeta = new SyncProtocol.TransferMeta("loan-2", "track-1", payload.Length, new string('0', 64), 48, 3, null);
    var corrupt = new SyncProtocol.TransferAssembler(corruptMeta, receiveFolder);
    corrupt.Push(0, payload[..48]);
    corrupt.Push(1, payload[48..96]);
    corrupt.Push(2, payload[96..]);
    var digestRejected = false;
    try { corrupt.Finish(); } catch (InvalidOperationException) { digestRejected = true; }
    Check(digestRejected, "a payload that fails its digest is rejected");
    corrupt.Abort();

    var truncated = new SyncProtocol.TransferAssembler(meta, receiveFolder);
    var truncatedRejected = false;
    try { truncated.Push(0, payload[..10]); } catch (ArgumentException) { truncatedRejected = true; }
    Check(truncatedRejected, "a chunk shorter than its negotiated size is refused");
    truncated.Abort();
} finally { if (Directory.Exists(receiveFolder)) Directory.Delete(receiveFolder, true); }

// Library index pagination keeps every entry under the frame budget.
var libraryEntries = Enumerable.Range(0, 24).Select(i => new SyncProtocol.LibraryEntry($"track-{i}", $"Title {i}", "Artist", "Album", 200 + i, 1_000_000 + i)).ToList();
var pages = SyncProtocol.PaginateLibraryIndex(libraryEntries, budgetBytes: 2048);
Check(pages.Count > 1 && pages.Sum(page => page.Entries.Count) == libraryEntries.Count && pages[^1].Complete && pages.Take(pages.Count - 1).All(page => !page.Complete), "library index pages stay under budget and mark completion only on the last page");
var firstPageJson = SyncProtocol.EncodeLibraryIndex(pages[0].Entries, pages[0].Complete);
var parsedPage = SyncProtocol.ParseApplicationFrame((Dictionary<string, object?>)SyncJson.Parse(firstPageJson)!);
Check(parsedPage is SyncProtocol.ApplicationFrame.LibraryIndex firstPage && firstPage.Entries.Count == pages[0].Entries.Count && firstPage.Complete == pages[0].Complete, "a library-index frame round-trips through the application-frame codec");


// ---- device linking (v2): adversarial inputs the port must reject ----

// The hello must carry a supported version, whatever else it claims.
var staleHello = new PairingSession("host", new PairingIdentity("adv-stale-host", WaveSync.SyncIdentity.Create("adv-stale-host")), "Stale host", "windows", _ => { }, (state, _) => { });
staleHello.Receive("{\"v\":3,\"type\":\"hello\",\"deviceId\":\"adv-stale-guest\",\"name\":\"Old peer\",\"platform\":\"web\",\"protocolVersion\":3,\"publicKey\":\"BPp\",\"nonce\":\"\"}");
Check(staleHello.State == PairingState.Failed && staleHello.Failure == PairingFailure.UnsupportedVersion, "a stale protocol version is rejected at the hello");

// A device cannot pair with itself.
var selfHello = new PairingSession("host", new PairingIdentity("adv-self", WaveSync.SyncIdentity.Create("adv-self")), "Self host", "windows", _ => { }, (state, _) => { });
string? peerHello = null;
var selfPeer = new PairingSession("guest", new PairingIdentity("adv-self", WaveSync.SyncIdentity.Create("adv-self")), "Peer claiming my id", "web", payload => peerHello = payload);
selfPeer.Start();
selfHello.Receive(peerHello!);
Check(selfHello.State == PairingState.Failed && selfHello.Failure == PairingFailure.Self, "a hello claiming this device's id is refused");

// Garbage device ids at the hello fail closed.
var badIdHost = new PairingSession("host", new PairingIdentity("adv-badid-host", WaveSync.SyncIdentity.Create("adv-badid-host")), "Bad id host", "windows", _ => { }, (state, _) => { });
badIdHost.Receive(peerHello!.Replace("adv-self", "bad id with spaces"));
Check(badIdHost.State == PairingState.Failed && badIdHost.Failure == PairingFailure.Protocol, "an out-of-shape device id fails the hello");

// A tampered sealed frame is refused by the GCM tag.
string? tamperToGuest = null, tamperToHost = null;
var tamperHost2 = new PairingSession("host", new PairingIdentity("adv-tamper-host", WaveSync.SyncIdentity.Create("adv-tamper-host")), "Tamper host", "windows", payload => tamperToGuest = payload);
var tamperGuest2 = new PairingSession("guest", new PairingIdentity("adv-tamper-guest", WaveSync.SyncIdentity.Create("adv-tamper-guest")), "Tamper guest", "web", payload => tamperToHost = payload);
tamperHost2.Start();
tamperGuest2.Start();
tamperGuest2.Receive(tamperToGuest!);
tamperHost2.Receive(tamperToHost!);
tamperToGuest = null;
tamperHost2.Confirm();
tamperGuest2.Receive(tamperToGuest!);
tamperToHost = null;
tamperGuest2.Confirm();
tamperHost2.Receive(tamperToHost!);
tamperToGuest = null;
tamperHost2.SendFrame("{\"type\":\"ping\",\"at\":7}");
var sealedFrame = tamperToGuest!;
var dataMarker = sealedFrame.IndexOf("\"data\":\"", StringComparison.Ordinal);
var flipAt = dataMarker + 10 + 7;
var tampered = sealedFrame[..flipAt] + (sealedFrame[flipAt] == 'A' ? 'B' : 'A') + sealedFrame[(flipAt + 1)..];
tamperGuest2.Receive(tampered);
Check(tamperGuest2.State == PairingState.Failed && tamperGuest2.Failure == PairingFailure.Authentication, "a tampered sealed frame fails authentication");

// Signalling envelopes: oversize and high-expansion payloads are refused.
Check(SyncSignal.DecodePairingSignal("wave1.p." + new string('A', 24_001)) is null, "an oversized signalling code is rejected");
byte[] bomb;
using (var ms = new System.IO.MemoryStream())
{
    using (var zlib = new System.IO.Compression.ZLibStream(ms, System.IO.Compression.CompressionLevel.Fastest, leaveOpen: true))
    {
        zlib.Write(new byte[262_144], 0, 262_144);
    }
    bomb = ms.ToArray();
}
var bombCode = "wave1.d." + Convert.ToBase64String(bomb).Replace('+', '-').Replace('/', '_').TrimEnd('=');
Check(SyncSignal.DecodePairingSignal(bombCode) is null, "a high-expansion signalling payload is rejected");

// Application frames with the wrong shape are refused.
Check(SyncProtocol.ParseApplicationFrame(new Dictionary<string, object?> { ["type"] = "loan-offer", ["requests"] = new List<object?> { new Dictionary<string, object?> { ["loanId"] = "loan-x", ["trackId"] = "track-x", ["deviceId"] = "device-x", ["size"] = 5.0, ["pinned"] = "yes" } } }) is null, "a loan-offer with a non-boolean pinned flag is refused");
Check(SyncProtocol.ParseApplicationFrame(new Dictionary<string, object?> { ["type"] = "mystery" }) is null, "an unknown application frame type is refused");
Check(SyncProtocol.ParseApplicationFrame(new Dictionary<string, object?> { ["type"] = "transfer-chunk", ["loanId"] = "loan-9", ["index"] = 0, ["data"] = "###not-base64###" }) is null, "a chunk with invalid base64 is refused");
Check(SyncProtocol.ParseApplicationFrame(new Dictionary<string, object?> { ["type"] = "transfer-start", ["loanId"] = "loan-9", ["trackId"] = "track-9", ["size"] = 48.0, ["sha256"] = new string('a', 64), ["chunkSize"] = 48, ["chunkCount"] = 1, ["mime"] = "text/html" }) is null, "a transfer-start with a non-audio mime type is refused");

// The pagination helper deals with an empty library and refuses silly budgets.
var emptyPages = SyncProtocol.PaginateLibraryIndex(new List<SyncProtocol.LibraryEntry>());
Check(emptyPages.Count == 1 && emptyPages[0].Complete && emptyPages[0].Entries.Count == 0, "an empty library ships one complete empty page");
var budgetRejected = false;
try { SyncProtocol.PaginateLibraryIndex(libraryEntries, 512); } catch (ArgumentException) { budgetRejected = true; }
Check(budgetRejected, "an unusable page budget is refused");

// Fix volume analysis mirrors the web reference (src/audio/volumeAnalysis.ts).
static float[] Tone(double level, int frames = 22050)
{
    var arr = new float[frames];
    for (int i = 0; i < frames; i++) arr[i] = (float)(level * Math.Sin(i * 0.1));
    return arr;
}
var fixQuiet = VolumeAnalysis.Analyze(new[] { Tone(0.05) }, 22050);
Check(fixQuiet.AlgorithmVersion == VolumeAnalysis.VolumeFixVersion && fixQuiet.Applied && fixQuiet.Action == "boost"
    && fixQuiet.Gain > 1.5 && fixQuiet.Gain <= VolumeAnalysis.MaxBoostLinear && 0.05 * fixQuiet.Gain < 0.95
    && fixQuiet.Lufs < VolumeAnalysis.BalancedMinLufs,
    "fix volume raises a quiet recording cleanly while preserving headroom");
var fixBalanced = VolumeAnalysis.Analyze(new[] { Tone(0.42) }, 22050);
Check(fixBalanced.Lufs >= VolumeAnalysis.BalancedMinLufs && fixBalanced.Lufs <= VolumeAnalysis.BalancedMaxLufs
    && !fixBalanced.Applied && fixBalanced.Action == "balanced" && fixBalanced.Gain == 1,
    "fix volume leaves well-leveled recordings completely untouched");
var clicky = Tone(0.05);
clicky[50] = 0.98f;
var fixClick = VolumeAnalysis.Analyze(new[] { clicky }, 22050);
Check(fixClick.Applied && fixClick.Action == "boost" && fixClick.Gain > 1 && fixClick.LimiterAssisted
    && 0.05 * fixClick.Gain < 0.85,
    "fix volume lifts a quiet track with a lone transient using limiter-assisted headroom");
var quietForPad = Tone(0.08);
var padded = new float[quietForPad.Length * 3];
Array.Copy(quietForPad, 0, padded, quietForPad.Length, quietForPad.Length);
var paddedGain = VolumeAnalysis.Analyze(new[] { padded }, 22050).Gain;
var originalGain = VolumeAnalysis.Analyze(new[] { quietForPad }, 22050).Gain;
Check(Math.Abs(paddedGain - originalGain) < 0.05, "fix volume does not count dead air as a quiet recording");
var fixHot = VolumeAnalysis.Analyze(new[] { Tone(0.92) }, 22050);
Check(fixHot.Applied && fixHot.Action == "trim" && fixHot.Gain < 1 && fixHot.Gain >= VolumeAnalysis.MinAttenuationLinear,
    "fix volume only gently trims extremely hot recordings");
var fixMixed = VolumeAnalysis.Analyze(new[] { Tone(0.05), Tone(0.95) }, 22050);
Check(fixMixed.Gain <= 1, "fix volume measures all channels safely");
var cubicPeak = Tone(0.04);
Array.Copy(new[] { -0.8f, 0.9f, 0.7f, -0.9f }, 0, cubicPeak, 100, 4);
var fixCubic = VolumeAnalysis.Analyze(new[] { cubicPeak }, 22050);
Check(fixCubic.PeakDb > 20 * Math.Log10(0.9), "fix volume checks between samples when estimating peak headroom");
static bool ThrowsFor(Action action) { try { action(); return false; } catch { return true; } }
Check(ThrowsFor(() => VolumeAnalysis.Analyze(new[] { new float[100] }, 22050)), "fix volume refuses silence");
Check(ThrowsFor(() => VolumeAnalysis.Analyze(new[] { new[] { float.NaN } }, 22050)), "fix volume refuses invalid samples");
Check(ThrowsFor(() => VolumeAnalysis.Analyze(new[] { Tone(0.1) }, 0)), "fix volume refuses invalid sample rates");
var fixJson = JsonSerializer.Serialize(new[] { a with { VolumeFix = fixQuiet } });
var fixBack = JsonSerializer.Deserialize<List<Song>>(fixJson)![0];
Check(fixBack.VolumeFix?.Action == "boost" && fixBack.VolumeFix?.Gain == fixQuiet.Gain && fixBack.VolumeFix?.AlgorithmVersion == VolumeAnalysis.VolumeFixVersion,
    "fix volume persists on the track");

// Per-section lift: quiet parts of a song are boosted individually.
var sectionMix = new float[44100 * 2];
var loudTone = Tone(0.42, 44100);
var quietTone = Tone(0.02, 44100);
Array.Copy(loudTone, 0, sectionMix, 0, 44100);
Array.Copy(quietTone, 0, sectionMix, 44100, 44100);
var fixSections = VolumeAnalysis.Analyze(new[] { sectionMix }, 44100);
Check(fixSections.Sections is { Count: > 0 }, "a song with a quiet part yields per-section gains");
var boostedSections = fixSections.Sections!.Where(section => section.Gain > 1.2).ToList();
Check(boostedSections.Count > 0 && boostedSections.All(section => section.Start >= 0.6),
    "every per-section boost lands in the quiet half of the song");
Check(fixSections.Sections!.Zip(fixSections.Sections!.Skip(1)).All(pair => Math.Abs(pair.First.End - pair.Second.Start) < 1e-9),
    "per-section gains tile the song without gaps or overlaps");
Check(VolumeAnalysis.SectionGainAt(fixSections.Sections!, 0.2) == 1.0, "the loud opening stays at unity");
Check(VolumeAnalysis.SectionGainAt(fixSections.Sections!, 1.5) > 1.0, "the quiet part is lifted");
var uniform = VolumeAnalysis.Analyze(new[] { Tone(0.42, 44100) }, 44100);
Check(uniform.Sections == null || uniform.Sections.Count == 0, "a uniform recording carries no sections");
var sectionJson = JsonSerializer.Serialize(new[] { a with { VolumeFix = fixSections } });
var sectionBack = JsonSerializer.Deserialize<List<Song>>(sectionJson)![0];
Check(sectionBack.VolumeFix?.Sections?.Count == fixSections.Sections?.Count, "per-section gains persist on the track");

// Fix volume limiter math and behaviour.
Check(AudioMath.CompressorGainDb(-20, 0, 0, 12) == 0 && AudioMath.CompressorGainDb(0, 0, 0, 12) == 0, "compressor leaves signals below the threshold untouched");
Check(Math.Abs(AudioMath.CompressorGainDb(12, 0, 0, 12) - (-11)) < 1e-9, "compressor applies the ratio above a hard knee");
Check(AudioMath.CompressorGainDb(-4.5, -1.5, 6, 12) == 0, "compressor soft knee starts before the threshold");
Check(Math.Abs(AudioMath.CompressorGainDb(-1.5, -1.5, 6, 12) - (-0.6875)) < 1e-9, "compressor soft knee interpolates at the threshold");
Check(Math.Abs(AudioMath.CompressorGainDb(3, -1.5, 6, 12) - (-4.125)) < 1e-9, "compressor leaves the knee region with a smooth shoulder");
var loud = new float[48000 * 2];
for (int i = 0; i < loud.Length; i++) loud[i] = 1.0f;
var limiter = new SoftLimiter(48000, 0.003, 0.25) { ThresholdDb = -0.3, KneeDb = 0 };
limiter.Process(loud, 2);
var limitedTail = loud.Skip(Math.Max(0, loud.Length - 480)).Max();
Check(limitedTail < 1.0f && limitedTail > 0.9f, "the safety limiter catches full-scale peaks without crushing them");
Check(loud.Max() <= 1.0f, "the safety limiter never pushes a peak past full scale");
var quietBuffer = new float[48000];
for (int i = 0; i < quietBuffer.Length; i++) quietBuffer[i] = 0.5f;
var quietLimiter = new SoftLimiter(48000, 0.003, 0.25) { ThresholdDb = -0.3, KneeDb = 0 };
quietLimiter.Process(quietBuffer, 2);
Check(quietBuffer.Max() > 0.499f, "the safety limiter leaves balanced material untouched");
var legacySong = JsonSerializer.Deserialize<Song>("{\"Id\":\"x\",\"Title\":\"T\",\"Artist\":\"A\",\"Album\":\"B\",\"FileName\":\"f.mp3\",\"Path\":\"p\"}");
Check(legacySong?.VolumeFix == null, "a fix-volume measurement is optional in existing libraries");

Console.WriteLine("All Windows device-linking checks passed.");
