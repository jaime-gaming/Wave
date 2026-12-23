using System.Linq;
using System.Windows;
using System.Windows.Controls;
using System.Windows.Documents;
using System.Windows.Media;
using System.Windows.Media.Imaging;
using System.Windows.Shapes;
namespace Wave.Windows;

// Mosaic covers and the generated Wave sleeve for personal playlists, mirroring the web player.
public partial class MainWindow
{
    private static int WaveHue(string id)
    {
        unchecked
        {
            uint hash = 2166136261;
            foreach (char c in id) hash = (hash ^ c) * 16777619;
            return (int)((hash >>> 8) % 360);
        }
    }

    private static Color Hsl(double h, double s, double l)
    {
        h = ((h % 360) + 360) % 360;
        double c = (1 - Math.Abs(2 * l - 1)) * s, x = c * (1 - Math.Abs((h / 60) % 2 - 1)), m = l - c / 2;
        (double r, double g, double b) = h switch
        {
            < 60 => (c, x, 0d), < 120 => (x, c, 0d), < 180 => (0d, c, x),
            < 240 => (0d, x, c), < 300 => (x, 0d, c), _ => (c, 0d, x),
        };
        return Color.FromRgb((byte)Math.Round((r + m) * 255), (byte)Math.Round((g + m) * 255), (byte)Math.Round((b + m) * 255));
    }

    private static string PlaylistInitials(string name)
    {
        var kept = new string(name.Trim().Where(char.IsLetterOrDigit).Take(2).ToArray()).ToUpperInvariant();
        return kept.Length == 0 ? "W" : kept;
    }

    // One tile per song, in playlist order; at most four distinct covers, repeats only when the
    // playlist offers too few distinct images to fill the grid. Songs without artwork are skipped.
    private List<string> PlaylistTiles(List<Song> resolved)
    {
        var perSong = resolved.Select(s => s.Artwork).Where(a => !string.IsNullOrEmpty(a)).Cast<string>().Take(12).ToList();
        if (perSong.Count <= 4) return perSong;
        var distinct = perSong.Distinct(StringComparer.OrdinalIgnoreCase).ToList();
        var tiles = new List<string>(4);
        for (int i = 0; i < 4; i++) tiles.Add(distinct[i % distinct.Count]);
        return tiles;
    }

    private BitmapImage? LoadBitmap(string? path, int decode = 400)
    {
        try
        {
            if (path == null || !System.IO.File.Exists(path)) return null;
            var image = new BitmapImage();
            image.BeginInit();
            image.CacheOption = BitmapCacheOption.OnLoad;
            image.DecodePixelWidth = decode;
            image.UriSource = Library.SafeFileUri(path);
            image.EndInit();
            image.Freeze();
            return image;
        }
        catch { return null; }
    }

    private FrameworkElement Tile(string path, double width, double height)
    {
        var image = new Image { Stretch = Stretch.UniformToFill, Width = width, Height = height };
        if (LoadBitmap(path) is { } bmp) image.Source = bmp;
        return new Border { Child = image, Width = width, Height = height, ClipToBounds = true, Background = (Brush)Application.Current.Resources["TonalBrush"] };
    }

    private static string SleeveTitle(string name)
    {
        var cleaned = System.Text.RegularExpressions.Regex.Replace(name.Trim(), @"\s+", " ");
        return cleaned.Any(char.IsLetterOrDigit) ? cleaned : PlaylistInitials(name);
    }

    private static double SleeveFit(int length) => length switch
    {
        <= 8 => 0.119,
        <= 12 => 0.099,
        <= 18 => 0.083,
        <= 26 => 0.067,
        <= 36 => 0.056,
        _ => 0.048,
    };

    // Wraps the title into at most two lines at the fitted size; past that,
    // the second line ends with an ellipsis. WPF TextBlock has no MaxLines,
    // so the wrapping is done by hand (word-aware, long words hard-cut).
    private static string[] SleeveLines(string title, int perLine)
    {
        var lines = new List<string>();
        var current = string.Empty;
        foreach (var rawWord in title.Split(' ', StringSplitOptions.RemoveEmptyEntries))
        {
            var word = rawWord;
            while (word.Length > perLine)
            {
                if (current.Length > 0)
                {
                    lines.Add(current);
                    current = string.Empty;
                }
                lines.Add(word.Substring(0, perLine));
                word = word.Substring(perLine);
            }
            var candidate = current.Length == 0 ? word : current + " " + word;
            if (candidate.Length <= perLine)
            {
                current = candidate;
                continue;
            }
            if (current.Length > 0) lines.Add(current);
            current = word;
        }
        if (current.Length > 0 || lines.Count == 0) lines.Add(current);
        if (lines.Count <= 2) return lines.ToArray();
        lines = lines.Take(2).ToList();
        var limit = Math.Max(1, perLine - 1);
        if (lines[1].Length > limit) lines[1] = lines[1].Substring(0, limit).TrimEnd();
        lines[1] += "\u2026";
        return lines.ToArray();
    }

    private FrameworkElement Sleeve(string name, int hue, double size, double radius, bool showTitle)
    {
        // Mirrors the web sleeve: deep gradient, equalizer bars and the playlist's initials — no Wave mark.
        double scale = size / 140.0;
        var deep = Hsl(hue, .46, .22);
        var darker = Hsl(hue - 22, .34, .08);
        var accent = Hsl(hue + 8, .82, .78);
        var soft = Hsl(hue - 24, .55, .62);
        var ink = Hsl(hue, .26, .93);
        var root = new Border
        {
            Width = size, Height = size, CornerRadius = new CornerRadius(radius),
            Background = new LinearGradientBrush(deep, darker, new Point(0, 0), new Point(1, 1)),
            ClipToBounds = true,
        };
        var grid = new Grid();
        grid.Children.Add(new Border
        {
            Width = size * .62, Height = size * .62, CornerRadius = new CornerRadius(size * .31), HorizontalAlignment = HorizontalAlignment.Right, VerticalAlignment = VerticalAlignment.Top, Margin = new Thickness(0, -size * .16, -size * .16, 0),
            Background = new RadialGradientBrush(new GradientStopCollection { new(Color.FromArgb(128, accent.R, accent.G, accent.B), 0), new(Color.FromArgb(20, accent.R, accent.G, accent.B), .55), new(Color.FromArgb(0, accent.R, accent.G, accent.B), 1) }),
        });
        var bars = new StackPanel { Orientation = Orientation.Horizontal, VerticalAlignment = VerticalAlignment.Center, HorizontalAlignment = HorizontalAlignment.Center, Margin = new Thickness(0, 0, 0, size * .14) };
        double[] heights = { .36, .62, .92, .54, .78 };
        foreach (double fraction in heights)
        {
            bars.Children.Add(new Border
            {
                Width = 8.1 * scale, Height = size * fraction * .32,
                CornerRadius = new CornerRadius(size * .029), Margin = new Thickness(4 * scale, 0, 4 * scale, 0),
                Background = new LinearGradientBrush(accent, soft, new Point(0, 0), new Point(0, 1)),
            });
        }
        grid.Children.Add(bars);
        if (!showTitle) { root.Child = grid; return root; }
        var title = SleeveTitle(name);
        var fontSize = size * SleeveFit(title.Length);
        int perLine = Math.Max(1, (int)Math.Floor((size - 2 * 9 * scale) / (fontSize * 0.62)));
        var sleeveText = new TextBlock { FontSize = fontSize, FontWeight = FontWeights.Black, Foreground = new SolidColorBrush(ink), Margin = new Thickness(9 * scale, 0, 9 * scale, 7 * scale), VerticalAlignment = VerticalAlignment.Bottom, HorizontalAlignment = HorizontalAlignment.Left };
        var textLines = SleeveLines(title, perLine);
        for (int i = 0; i < textLines.Length; i++)
        {
            if (i > 0) sleeveText.Inlines.Add(new LineBreak());
            sleeveText.Inlines.Add(new Run(textLines[i]));
        }
        grid.Children.Add(sleeveText);
        root.Child = grid;
        return root;
    }

    internal FrameworkElement PlaylistCoverArtwork(NativePlaylist playlist, double size, double radius, bool showTitle = true)
    {
        var resolved = NativeCollections.Resolve(playlist.TrackIds, tracks);
        var tiles = PlaylistTiles(resolved);
        int hue = WaveHue(playlist.Id);
        FrameworkElement art;
        var clip = new RectangleGeometry(new Rect(0, 0, size, size), radius, radius);
        if (tiles.Count == 0)
        {
            var sleeve = (FrameworkElement)Sleeve(playlist.Name, hue, size, radius, showTitle);
            sleeve.Clip = clip;
            return sleeve;
        }
        else if (tiles.Count == 1) art = Tile(tiles[0], size, size);
        else if (tiles.Count <= 3)
        {
            var row = new Grid();
            for (int i = 0; i < tiles.Count; i++) row.ColumnDefinitions.Add(new ColumnDefinition { Width = new GridLength(1, GridUnitType.Star) });
            for (int i = 0; i < tiles.Count; i++)
            {
                var tile = Tile(tiles[i], size / tiles.Count, size);
                Grid.SetColumn(tile, i);
                row.Children.Add(tile);
            }
            art = row;
        }
        else
        {
            var grid = new Grid();
            grid.ColumnDefinitions.Add(new ColumnDefinition { Width = new GridLength(1, GridUnitType.Star) });
            grid.ColumnDefinitions.Add(new ColumnDefinition { Width = new GridLength(1, GridUnitType.Star) });
            grid.RowDefinitions.Add(new RowDefinition { Height = new GridLength(1, GridUnitType.Star) });
            grid.RowDefinitions.Add(new RowDefinition { Height = new GridLength(1, GridUnitType.Star) });
            for (int i = 0; i < 4; i++)
            {
                var tile = Tile(tiles[i], size / 2, size / 2);
                Grid.SetColumn(tile, i % 2);
                Grid.SetRow(tile, i / 2);
                grid.Children.Add(tile);
            }
            art = grid;
        }
        return new Border { Width = size, Height = size, CornerRadius = new CornerRadius(radius), Child = art, Clip = clip, ClipToBounds = true };
    }

    private Button PlaylistCard(NativePlaylist playlist, Action action)
    {
        const double size = 140;
        var body = new StackPanel { Width = size };
        body.Children.Add(PlaylistCoverArtwork(playlist, size, 18));
        body.Children.Add(new TextBlock { Text = playlist.Name, FontSize = 15, FontWeight = FontWeights.SemiBold, TextTrimming = TextTrimming.CharacterEllipsis, Margin = new Thickness(1, 9, 1, 2), ToolTip = playlist.Name });
        body.Children.Add(new TextBlock { Text = NativeCollections.Count(playlist.TrackIds.Count, "song"), FontSize = 12.5, Foreground = (Brush)Application.Current.Resources["MutedBrush"], TextTrimming = TextTrimming.CharacterEllipsis, Margin = new Thickness(1, 0, 1, 0), ToolTip = playlist.Name });
        var card = ActionButton(playlist.Name, action);
        card.Content = body; card.Padding = new Thickness(4); card.Margin = new Thickness(6, 4, 6, 8);
        card.Background = Brushes.Transparent; card.HorizontalContentAlignment = HorizontalAlignment.Left;
        return card;
    }
}
