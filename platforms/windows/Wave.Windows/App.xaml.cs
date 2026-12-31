using System.IO;
using System.Windows;
using System.Windows.Media;
namespace Wave.Windows;
public partial class App : Application
{

    private static readonly Dictionary<string, SolidColorBrush> palette = new();
    private static ResourceDictionary? held;

    public static void ApplyBrushes(bool light)
    {


        // The web's hue-226 HSL tokens, converted to hex (HSL -> RGB), so WPF is tone-identical to
        // the browser and the Android/iOS shells: background 25/18% 96/9%, surface 30/18% 99/12%,
        // tonal 27/20% 87/21%, ink 28/25% 15/94%, muted 18% 36/74%, primary 48/58% 35/80%.
        var colors = new Dictionary<string, string> {
            ["BackgroundBrush"] = light ? "#F2F3F7" : "#13151B",
            ["SurfaceBrush"] = light ? "#FCFCFD" : "#191C24",
            ["TonalBrush"] = light ? "#D5D9E7" : "#2B3040",
            ["InkBrush"] = light ? "#1C2131" : "#ECEEF4",
            ["MutedBrush"] = light ? "#4B536C" : "#B1B6C9",
            ["AccentBrush"] = light ? "#2E4284" : "#AEBCEA",
            ["AccentTonalBrush"] = light ? "#CDD4EA" : "#2F395B",
            ["OnAccentBrush"] = light ? "#FFFFFF" : "#1C2440",
            ["HairlineBrush"] = light ? "#1F4B536C" : "#33B1B6C9",
            ["TonalSoftBrush"] = light ? "#A8D5D9E7" : "#A82B3040",
        };
        var fresh = new ResourceDictionary();
        bool replacedFrozen = false;
        foreach (var (key, value) in colors) {
            if (!palette.TryGetValue(key, out var brush) || brush.IsFrozen) {
                brush = new SolidColorBrush();
                palette[key] = brush;
                replacedFrozen = held != null;
            }
            brush.Color = (Color)ColorConverter.ConvertFromString(value);
            fresh[key] = brush;
        }
        if (held == null) { Current.Resources.MergedDictionaries.Add(fresh); held = fresh; return; }
        if (!replacedFrozen) {
            try {
                foreach (var (key, brush) in palette) held[key] = brush;
                return;
            } catch (InvalidOperationException) {
                // Frozen brushes cannot be recoloured; fall through and rebuild the palette.
            }
        }
        Current.Resources.MergedDictionaries.Remove(held);
        Current.Resources.MergedDictionaries.Add(fresh);
        held = fresh;
    }

    protected override async void OnStartup(StartupEventArgs e)
    {
        base.OnStartup(e);
        // Best-effort crash log: keep the last failures next to the library on
        // disk, then let the default behavior run (handled stays false) so the
        // user still sees the failure instead of a silently broken app.
        DispatcherUnhandledException += (_, args) =>
        {
            try
            {
                var folder = System.IO.Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData), "Wave");
                Directory.CreateDirectory(folder);
                var log = System.IO.Path.Combine(folder, "wave-crash.log");
                if (!File.Exists(log) || new FileInfo(log).Length < 256 * 1024)
                    File.AppendAllText(log, $"[{DateTimeOffset.UtcNow:O}] {args.Exception}\n\n");
            }
            catch { /* logging must never take the process down */ }
        };

        ApplyBrushes(light: false);
        if (e.Args.Length == 2 && e.Args[0] == "--smoke-test") {
            string output = Path.GetFullPath(e.Args[1]); Directory.CreateDirectory(output);
            string folder = Path.Combine(Path.GetTempPath(), "wave-ui-smoke-" + Guid.NewGuid());
            try {
                RenderOptions.ProcessRenderMode = System.Windows.Interop.RenderMode.SoftwareOnly;
                var repository = new Library(folder);
                repository.Save(Enumerable.Range(0, 9).Select(i => new Song(i.ToString(), "Local song " + i, "Artist " + i / 3, "Album " + i / 3, "demo.wav", Path.Combine(folder, "demo.wav"), 90, Genre: new[] { "Rock", "Jazz", "Electronic" }[i / 3])).ToList());

                var history = new List<Play>();
                long now = DateTimeOffset.UtcNow.ToUnixTimeMilliseconds();
                for (int round = 0; round < 9; round++) history = Listening.Add(folder, history, new Play((round % 3).ToString(), now - round * 3_600_000L, 120 + round * 10, true));
                history = Listening.Add(folder, history, new Play("0", now - 8L * 24 * 60 * 60 * 1000, 200, true));
                var window = new MainWindow(folder); MainWindow = window; window.Show();
                await window.SmokeInterface(output);
                File.WriteAllText(Path.Combine(output, "result.txt"), "PASS: native WPF Home, Search, genre mix, playlist, settings, dark/light layouts. No playback or physical device certification.");
                window.Close(); Shutdown(0);
            } catch (Exception error) { File.WriteAllText(Path.Combine(output, "error.txt"), error.ToString()); Shutdown(1); }
            finally { if (Directory.Exists(folder)) Directory.Delete(folder, true); }
            return;
        }
        MainWindow = new MainWindow(); MainWindow.Show();
    }
}
