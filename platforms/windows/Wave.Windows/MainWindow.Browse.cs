using System.Windows;
using System.Windows.Controls;
using System.Windows.Controls.Primitives;
using System.Windows.Input;
using System.Windows.Media;
using System.Windows.Threading;
namespace Wave.Windows;

public partial class MainWindow
{
    private DispatcherTimer? searchCommitTimer;
    private static string AlbumKey(Song song) => song.Artist + "\u001f" + song.Album;
    private static TextBlock Label(string text, double size = 15) => new() { Text = text, FontSize = size, TextWrapping = TextWrapping.Wrap, Margin = new Thickness(2, 6, 2, 6) };
    private static TextBlock SettingsCaption(string text) => new()
    {
        Text = Localization.T(text).ToUpperInvariant(),
        FontSize = 11,
        FontWeight = FontWeights.Bold,
        Opacity = 0.85,
        Margin = new Thickness(6, 12, 2, 8),
        Foreground = (Brush)Application.Current.Resources["MutedBrush"],
    };
    private static TextBlock SettingsNote(string text) => new()
    {
        Text = text,
        FontSize = 13,
        TextWrapping = TextWrapping.Wrap,
        Margin = new Thickness(6, 0, 6, 10),
        Foreground = (Brush)Application.Current.Resources["MutedBrush"],
    };
    // The row container shared with the Settings root: soft tonal fill, hairline
    // border, 20 px radius. Used for toggle rows and content cards.
    private static Border SettingsCard(UIElement child, Thickness? padding = null, Thickness? margin = null) => new()
    {
        Background = (Brush)Application.Current.Resources["TonalSoftBrush"],
        BorderBrush = (Brush)Application.Current.Resources["HairlineBrush"],
        BorderThickness = new Thickness(1),
        CornerRadius = new CornerRadius(20),
        Padding = padding ?? new Thickness(14, 10, 14, 10),
        Margin = margin ?? new Thickness(0, 3, 0, 3),
        Child = child,
    };
    private static string SongCount(int count) => Localization.T(count == 1 ? "{count} song" : "{count} songs", new Dictionary<string, string> { ["count"] = count.ToString() });
    private Button ActionButton(string text, Action action)
    {
        var button = new Button { Content = text };
        button.Click += (_, _) => Safe(action); return button;
    }
    private void Refresh()
    {
        if (!initialized || page is "Now playing" or "Settings") return;
        CollectionHeader.Children.Clear();
        UpdateSummary();
        if (page == "Home") RenderHome();
        else if (page == "Remix") RenderRemix();
        else if (page == "Search") {
            searchBox = new TextBox { Text = searchQuery, Margin = new Thickness(0, 0, 0, 20), ToolTip = Localization.T("Search songs, artists and albums"), MinHeight = 48 };
            searchCommitTimer ??= new DispatcherTimer { Interval = TimeSpan.FromMilliseconds(1200) };
            searchCommitTimer.Tick -= CommitRecentSearch;
            searchCommitTimer.Tick += CommitRecentSearch;
            searchBox.TextChanged += (_, _) => {
                searchQuery = searchBox.Text;
                searchCommitTimer.Stop();
                if (!string.IsNullOrWhiteSpace(searchQuery)) searchCommitTimer.Start();
                UpdateSongs();
            };
            searchBox.KeyDown += (_, args) => { if (args.Key == Key.Enter) { searchCommitTimer.Stop(); Search.RememberSearch(repository.Folder, searchQuery); } };
            CollectionHeader.Children.Add(searchBox);
            CollectionHeader.Children.Add(Label(Localization.T("Search your music"), 22));
            RenderRecentSearches();
        } else {


            var strip = new StackPanel { Orientation = Orientation.Horizontal, Margin = new Thickness(0, 4, 0, 8) };
            var tabs = new ScrollViewer {
                Content = strip,
                HorizontalScrollBarVisibility = ScrollBarVisibility.Hidden,
                VerticalScrollBarVisibility = ScrollBarVisibility.Disabled,
                HorizontalAlignment = HorizontalAlignment.Left,
            };
            var counts = new Dictionary<string, int> {
                ["Library"] = tracks.Count,
                ["Albums"] = tracks.Where(s => !NativeCollections.AlbumIsArtist(s)).Select(AlbumKey).Distinct().Count(),
                ["Artists"] = NativeCollections.ArtistGroups(tracks).Count(),
                ["Playlists"] = playlists.Count,
                ["Favorites"] = tracks.Count(track => track.Favorite),
            };
            foreach (string view in new[] { "Library", "Albums", "Artists", "Playlists", "Favorites" })
                strip.Children.Add(Pill(view == "Library" ? "Songs" : view, page == view, () => ShowPage(view), counts[view]));
            CollectionHeader.Children.Add(tabs);
            if (collection != null) CollectionHeader.Children.Add(BackLink(page == "Daily mix" ? "Home" : page));
            if (page is "Albums" or "Artists" && collection == null) RenderGroups(page);
            else if (page == "Playlists" && collection == null) RenderPlaylists();
            else if (collection != null) RenderCollection();
        }
        UpdateSongs();
    }
    private List<Song> SelectedSongs()
    {
        if (page == "Favorites") return tracks.Where(s => s.Favorite).ToList();
        if (page == "Albums") return collection == null ? [] : tracks.Where(s => AlbumKey(s) == collection).ToList();
        if (page == "Artists") return collection == null ? [] : tracks.Where(s => NativeCollections.ArtistCredits(s.Artist).Contains(collection, StringComparer.OrdinalIgnoreCase)).ToList();
        if (page == "Playlists") return NativeCollections.Resolve(playlists.Find(p => p.Id == collection)?.TrackIds ?? [], tracks);
        if (page == "Daily mix") return DailyGroups().FirstOrDefault(g => g.Id == collection)?.Songs ?? [];
        if (page == "Remix") return ListeningNow().Recent;


        if (page == "Search") return Search.Songs(tracks, searchQuery);
        return page == "Home" ? tracks.TakeLast(6).Reverse().ToList() : tracks;
    }
    private void UpdateSongs()
    {
        var selected = SelectedSongs();
        visible = selected;
        Songs.ItemsSource = visible;
        SearchMatches();
        foreach (var stale in CollectionHeader.Children.OfType<StackPanel>().Where(panel => Equals(panel.Tag, "recent-searches")).ToList())
            CollectionHeader.Children.Remove(stale);
        RenderRecentSearches();
        Songs.Visibility = !WholePage && visible.Count > 0 ? Visibility.Visible : Visibility.Collapsed;
        var old = CollectionHeader.Children.OfType<TextBlock>().FirstOrDefault(t => Equals(t.Tag, "empty"));
        if (old != null) CollectionHeader.Children.Remove(old);
        if (visible.Count == 0 && !(page is "Albums" or "Artists" or "Playlists" && collection == null)) {
            var empty = Label(Localization.T(tracks.Count == 0 ? "Your music belongs here. Add audio files from your device to get started." : "No songs in this selection yet."), 21);
            empty.Tag = "empty"; CollectionHeader.Children.Add(empty);
        }
    }

    private void CommitRecentSearch(object? sender, EventArgs e)
    {
        searchCommitTimer?.Stop();
        Search.RememberSearch(repository.Folder, searchQuery);
    }

    private void RenderRecentSearches()
    {
        if (!string.IsNullOrWhiteSpace(searchQuery)) return;
        var recent = Search.LoadRecentSearches(repository.Folder);
        if (recent.Count == 0) return;
        foreach (var stale in CollectionHeader.Children.OfType<StackPanel>().Where(panel => Equals(panel.Tag, "recent-searches")).ToList())
            CollectionHeader.Children.Remove(stale);
        var panel = new StackPanel { Tag = "recent-searches", Margin = new Thickness(0, 0, 0, 8) };
        var header = new Grid { Margin = new Thickness(4, 4, 4, 8) };
        header.ColumnDefinitions.Add(new ColumnDefinition { Width = GridLength.Auto });
        header.ColumnDefinitions.Add(new ColumnDefinition { Width = new GridLength(1, GridUnitType.Star) });
        var title = new TextBlock { Text = Localization.T("Recent searches"), FontSize = 13, FontWeight = FontWeights.Bold, Foreground = (Brush)Application.Current.Resources["MutedBrush"] };
        header.Children.Add(title);
        var clear = new Button { Content = Localization.T("Clear"), HorizontalAlignment = HorizontalAlignment.Right, MinHeight = 32, Padding = new Thickness(12, 0, 12, 0), FontSize = 13 };
        Grid.SetColumn(clear, 1);
        clear.Click += (_, _) => { Search.ClearRecentSearches(repository.Folder); UpdateSongs(); };
        header.Children.Add(clear);
        panel.Children.Add(header);
        var wrap = new WrapPanel();
        foreach (var item in recent)
        {
            var chip = new Button { Content = item, Margin = new Thickness(0, 0, 8, 8), MinHeight = 40, Padding = new Thickness(16, 0, 16, 0) };
            chip.Click += (_, _) => { if (searchBox != null) searchBox.Text = item; Search.RememberSearch(repository.Folder, item); UpdateSongs(); };
            wrap.Children.Add(chip);
        }
        panel.Children.Add(wrap);
        CollectionHeader.Children.Add(panel);
    }

    private void SearchMatches()
    {
        if (page != "Search") return;
        foreach (var stale in CollectionHeader.Children.OfType<StackPanel>().Where(panel => Equals(panel.Tag, "search-matches")).ToList())
            CollectionHeader.Children.Remove(stale);
        if (string.IsNullOrWhiteSpace(searchQuery)) return;
        var panel = new StackPanel { Tag = "search-matches", Margin = new Thickness(0, 2, 0, 8) };
        void Group(string title, IEnumerable<(string Name, string Detail, Action Open)> found)
        {
            var rows = found.ToList();
            if (rows.Count == 0) return;
            panel.Children.Add(new TextBlock {
                Text = $"{Localization.T(title)} · {rows.Count}", FontSize = 13, FontWeight = FontWeights.Bold,
                Foreground = (Brush)Application.Current.Resources["MutedBrush"], Margin = new Thickness(4, 10, 4, 6),
            });
            foreach (var row in rows) panel.Children.Add(MatchRow(title == "Artists" ? "artist" : title == "Albums" ? "albums" : "queue", row.Name, row.Detail, row.Open));
        }
        Group("Artists", Search.Names(NativeCollections.ArtistGroups(tracks), searchQuery, group => group.Key)
            .Select(group => (group.Key, SongCount(group.Count()), (Action)(() => ShowPage("Artists", group.Key)))));
        Group("Albums", Search.Names(tracks.Where(s => !NativeCollections.AlbumIsArtist(s)).GroupBy(AlbumKey), searchQuery, group => group.First().Album, group => group.First().Artist)
            .Select(group => (group.First().Album, $"{group.First().Artist} · {SongCount(group.Count())}", (Action)(() => ShowPage("Albums", group.Key)))));
        Group("Playlists", Search.Names(playlists, searchQuery, list => list.Name, list => list.Description)
            .Select(list => (list.Name, SongCount(list.TrackIds.Count), (Action)(() => ShowPage("Playlists", list.Id)))));
        if (panel.Children.Count > 0) CollectionHeader.Children.Add(panel);
    }

    private Button MatchRow(string icon, string title, string detail, Action open)
    {
        var body = new Grid();
        body.ColumnDefinitions.Add(new ColumnDefinition { Width = GridLength.Auto });
        body.ColumnDefinitions.Add(new ColumnDefinition { Width = new GridLength(1, GridUnitType.Star) });
        body.Children.Add(Iconography.Draw(icon, 18, 1.7, (Brush)Application.Current.Resources["AccentBrush"]));
        var words = new StackPanel { VerticalAlignment = VerticalAlignment.Center, Margin = new Thickness(12, 0, 0, 0) };
        words.Children.Add(new TextBlock { Text = title, FontWeight = FontWeights.SemiBold, FontSize = 15 });
        words.Children.Add(new TextBlock { Text = detail, FontSize = 12, Foreground = (Brush)Application.Current.Resources["MutedBrush"] });
        Grid.SetColumn(words, 1); body.Children.Add(words);
        var button = new Button {
            Content = body,
            HorizontalContentAlignment = HorizontalAlignment.Stretch,
            Background = (Brush)Application.Current.Resources["TonalBrush"],
            Padding = new Thickness(12, 8, 12, 8),
            Margin = new Thickness(2),
            MinHeight = 44,
        };
        button.Click += (_, _) => Safe(open);
        return button;
    }

    private void RenderHome()
    {
        CollectionHeader.Children.Add(SectionHeading(Localization.T("Your collection")));

        var shortcuts = new UniformGrid { Columns = 5, Margin = new Thickness(0, 0, 0, 4) };
        shortcuts.SizeChanged += (_, e) => {
            int columns = e.NewSize.Width < 480 ? 2 : e.NewSize.Width < 700 ? 3 : 5;
            if (shortcuts.Columns != columns) shortcuts.Columns = columns;
        };
        var collection = new[] {
            ("Library", "Songs", tracks.Count, "library"),
            ("Albums", "Albums", tracks.Where(s => !NativeCollections.AlbumIsArtist(s)).Select(AlbumKey).Distinct().Count(), "albums"),
            ("Artists", "Artists", NativeCollections.ArtistGroups(tracks).Count(), "artist"),
            ("Playlists", "Playlists", playlists.Count, "queue"),
            ("Favorites", "Favorites", tracks.Count(s => s.Favorite), "heart"),
        };
        for (int i = 0; i < collection.Length; i++) {
            var (destination, label, count, icon) = collection[i];
            shortcuts.Children.Add(Shortcut(icon, count, Localization.T(label), destination, i == 0));
        }
        CollectionHeader.Children.Add(shortcuts);
        if (tracks.Count == 0) {
            var intro = Label(Localization.T("Wave does not come with songs. Add music from this device to get started."), 15);
            intro.TextWrapping = TextWrapping.Wrap;
            intro.Foreground = (Brush)Application.Current.Resources["MutedBrush"];
            intro.Margin = new Thickness(4, 8, 4, 8);
            CollectionHeader.Children.Add(intro);
        }

        var daily = DailyGroups();
        if (importingFiles && tracks.Count >= 7 && daily.Count == 0)
        {
            CollectionHeader.Children.Add(SectionHeading(Localization.T("Daily mixes")));
            var note = Label(Localization.T("Your daily mix is on its way"), 14);
            note.Foreground = (Brush)Application.Current.Resources["AccentBrush"];
            note.FontWeight = FontWeights.SemiBold;
            var sleeve = new Border { Width = 54, Height = 54, CornerRadius = new CornerRadius(12), Background = (Brush)Application.Current.Resources["AccentBrush"], Opacity = .28, Margin = new Thickness(0, 0, 14, 0) };
            var content = new StackPanel { Orientation = Orientation.Horizontal, VerticalAlignment = VerticalAlignment.Center };
            content.Children.Add(sleeve); content.Children.Add(note);
            var skeleton = new Border { MinHeight = 76, CornerRadius = new CornerRadius(20), Margin = new Thickness(2, 4, 2, 4), Padding = new Thickness(12), Background = (Brush)Application.Current.Resources["TonalBrush"], Child = content };
            System.Windows.Automation.AutomationProperties.SetName(skeleton, Localization.T("Your daily mix is on its way"));
            if (Motion.Enabled(preferences.Animations)) {
                sleeve.Loaded += (_, _) => sleeve.BeginAnimation(UIElement.OpacityProperty,
                    new System.Windows.Media.Animation.DoubleAnimation(.2, .52, TimeSpan.FromSeconds(1.3)) {
                        AutoReverse = true, RepeatBehavior = System.Windows.Media.Animation.RepeatBehavior.Forever,
                        EasingFunction = new System.Windows.Media.Animation.SineEase { EasingMode = System.Windows.Media.Animation.EasingMode.EaseInOut } });
                sleeve.Unloaded += (_, _) => sleeve.BeginAnimation(UIElement.OpacityProperty, null);
            }
            CollectionHeader.Children.Add(skeleton);
        }
        else if (daily.Count > 0)
        {
            CollectionHeader.Children.Add(SectionHeading(Localization.T("Daily mixes")));
            for (int i = 0; i < daily.Count; i++) {
                var mix = daily[i];
                var coverArt = (mix.Covers?.FirstOrDefault(s => !string.IsNullOrWhiteSpace(s.Artwork))
                    ?? mix.Songs.FirstOrDefault(s => !string.IsNullOrWhiteSpace(s.Artwork)))?.Artwork;
                CollectionHeader.Children.Add(MixRow(
                    Localization.T("Daily mix {number}", new Dictionary<string, string> { ["number"] = (i + 1).ToString() }),
                    $"{mix.Label} · {NativeCollections.Count(mix.Songs.Count, "song")}",
                    coverArt,
                    () => ShowPage("Daily mix", mix.Id)));
            }
        }

        CollectionHeader.Children.Add(SectionHeading(Localization.T("Recently added albums")));
        var shelf = new StackPanel { Orientation = Orientation.Horizontal };
        foreach (var album in tracks.Where(s => !NativeCollections.AlbumIsArtist(s)).GroupBy(AlbumKey).Reverse().Take(6)) {
            var song = album.First(); shelf.Children.Add(Card(song.Album, song.Artist, song.Artwork, () => ShowPage("Albums", album.Key)));
        }
        CollectionHeader.Children.Add(new ScrollViewer { Content = shelf, HorizontalScrollBarVisibility = ScrollBarVisibility.Auto, VerticalScrollBarVisibility = ScrollBarVisibility.Disabled, Margin = new Thickness(0, 0, 0, 2) });

        var recent = tracks.TakeLast(6).Reverse().ToList();
        if (recent.Count > 0) {
            CollectionHeader.Children.Add(SectionHeading(Localization.T("Recently added songs")));
            foreach (var song in recent) CollectionHeader.Children.Add(SongRow(song, () => PlayCollection(recent, song.Id)));
        }
    }

    private FrameworkElement Pill(string text, bool active, Action action, int? count = null)
    {
        var words = new StackPanel { Orientation = Orientation.Horizontal, VerticalAlignment = VerticalAlignment.Center };
        words.Children.Add(new TextBlock { Text = text, FontSize = 15, FontWeight = active ? FontWeights.Bold : FontWeights.SemiBold, VerticalAlignment = VerticalAlignment.Center });
        if (count is int number) words.Children.Add(new TextBlock {
            Text = number.ToString(), FontSize = 12, FontWeight = FontWeights.Bold, Margin = new Thickness(8, 0, 0, 0),
            VerticalAlignment = VerticalAlignment.Center,
            Foreground = (Brush)Application.Current.Resources[active ? "OnAccentBrush" : "MutedBrush"],
        });

        if (active) foreach (var block in words.Children.OfType<TextBlock>()) block.Foreground = (Brush)Application.Current.Resources["OnAccentBrush"];
        var button = new Button {
            Content = words,
            Padding = new Thickness(22, 10, 22, 10),
            Margin = new Thickness(0),
            MinHeight = 48,
            Background = (Brush)Application.Current.Resources[active ? "AccentBrush" : "TonalBrush"],
            Foreground = (Brush)Application.Current.Resources[active ? "OnAccentBrush" : "InkBrush"],
        };
        button.Click += (_, _) => Safe(action);
        var marker = new Border {
            Height = 4, Width = 22, CornerRadius = new CornerRadius(2), Margin = new Thickness(0, 6, 0, 0),
            HorizontalAlignment = HorizontalAlignment.Center,
            Background = (Brush)Application.Current.Resources[active ? "AccentBrush" : "Transparent"],
            Visibility = active ? Visibility.Visible : Visibility.Hidden,
        };
        var column = new StackPanel { Margin = new Thickness(4) };
        column.Children.Add(button);
        column.Children.Add(marker);
        return column;
    }

    private Button BackLink(string destination)
    {
        var button = new Button { Style = (Style)FindResource("TextButton"), Foreground = (Brush)Application.Current.Resources["MutedBrush"], Margin = new Thickness(4, 2, 4, 10), Padding = new Thickness(2, 4, 6, 4) };
        button.Content = Iconography.With("chevron-left", Localization.T("Back"), 15, 6);
        button.Click += (_, _) => Safe(() => ShowPage(destination));
        return button;
    }

    private FrameworkElement SectionHeading(string text, UIElement? trailing = null)
    {
        var row = new DockPanel { Tag = "section-heading", Margin = new Thickness(2, 18, 2, 10) };
        if (trailing != null) { DockPanel.SetDock(trailing, Dock.Right); row.Children.Add(trailing); }
        row.Children.Add(new TextBlock { Text = text, FontSize = 22, FontWeight = FontWeights.Bold, VerticalAlignment = VerticalAlignment.Center });
        return row;
    }
    private Button TextAction(string text, string icon, Action action)
    {
        var button = new Button { Style = (Style)FindResource("TextButton"), Foreground = (Brush)Application.Current.Resources["AccentBrush"], FontWeight = FontWeights.SemiBold, FontSize = 13, VerticalAlignment = VerticalAlignment.Center, Padding = new Thickness(6, 4, 2, 4) };
        var row = new StackPanel { Orientation = Orientation.Horizontal };
        row.Children.Add(new TextBlock { Text = text, VerticalAlignment = VerticalAlignment.Center });
        var glyph = Iconography.Draw(icon, 15);
        glyph.Margin = new Thickness(5, 0, 0, 0);
        row.Children.Add(glyph);
        button.Content = row;
        button.Click += (_, _) => Safe(action);
        return button;
    }

    private Button Shortcut(string icon, int count, string label, string destination, bool first)
    {
        var body = new Grid();
        body.RowDefinitions.Add(new RowDefinition { Height = GridLength.Auto });
        body.RowDefinitions.Add(new RowDefinition { Height = GridLength.Auto });
        body.ColumnDefinitions.Add(new ColumnDefinition { Width = GridLength.Auto });
        body.ColumnDefinitions.Add(new ColumnDefinition { Width = new GridLength(1, GridUnitType.Star) });
        body.Children.Add(Iconography.Draw(icon, 18, 1.7, (Brush)Application.Current.Resources["AccentBrush"]));
        var number = new TextBlock { Text = count.ToString(), FontSize = 24, FontWeight = FontWeights.Bold, HorizontalAlignment = HorizontalAlignment.Right, VerticalAlignment = VerticalAlignment.Top, Margin = new Thickness(0) };
        Grid.SetColumn(number, 1); body.Children.Add(number);
        var name = new TextBlock { Text = label, FontSize = 13, TextWrapping = TextWrapping.Wrap, Foreground = (Brush)Application.Current.Resources["MutedBrush"], Margin = new Thickness(0, 14, 0, 0) };
        Grid.SetRow(name, 1); Grid.SetColumn(name, 0); Grid.SetColumnSpan(name, 2); body.Children.Add(name);
        var button = new Button {
            Content = body,
            Padding = new Thickness(14, 12, 14, 12),
            Margin = new Thickness(4),
            MinHeight = 92,
            HorizontalContentAlignment = HorizontalAlignment.Stretch,
            Background = (Brush)Application.Current.Resources[first ? "AccentTonalBrush" : "TonalBrush"],
        };
        System.Windows.Automation.AutomationProperties.SetName(button, $"{label}, {count}");
        button.Click += (_, _) => Safe(() => ShowPage(destination));
        return button;
    }

    private Button MixRow(string title, string genre, string? artwork, Action action)
    {
        var row = new Grid { Margin = new Thickness(4, 2, 4, 2) };
        row.ColumnDefinitions.Add(new ColumnDefinition { Width = GridLength.Auto });
        row.ColumnDefinitions.Add(new ColumnDefinition { Width = new GridLength(1, GridUnitType.Star) });
        row.ColumnDefinitions.Add(new ColumnDefinition { Width = GridLength.Auto });
        var art = new Border { Width = 48, Height = 48, CornerRadius = new CornerRadius(12), Background = ArtworkBrush(artwork) };
        if (artwork == null) art.Child = Iconography.Draw("song", 20, brush: (Brush)Application.Current.Resources["AccentBrush"]);
        row.Children.Add(art);
        var words = new StackPanel { VerticalAlignment = VerticalAlignment.Center, Margin = new Thickness(14, 0, 0, 0) };
        words.Children.Add(new TextBlock { Text = title, FontWeight = FontWeights.SemiBold, FontSize = 15 });
        words.Children.Add(new TextBlock { Text = genre, FontSize = 13, Foreground = (Brush)Application.Current.Resources["MutedBrush"] });
        Grid.SetColumn(words, 1); row.Children.Add(words);
        var arrow = Iconography.Draw("arrow-up-right", 18, 1.7, (Brush)Application.Current.Resources["MutedBrush"]);
        Grid.SetColumn(arrow, 2); row.Children.Add(arrow);
        var button = new Button {
            Content = row,
            Background = (Brush)Application.Current.Resources["TonalBrush"],
            Padding = new Thickness(10),
            Margin = new Thickness(4, 2, 4, 2),
            HorizontalContentAlignment = HorizontalAlignment.Stretch,
            ToolTip = title,
        };
        button.Click += (_, _) => Safe(action);
        return button;
    }

    private Button SongRow(Song song, Action action, int rank = 0, int plays = 0)
    {
        var row = new Grid();
        if (rank > 0) row.ColumnDefinitions.Add(new ColumnDefinition { Width = new GridLength(30) });
        row.ColumnDefinitions.Add(new ColumnDefinition { Width = GridLength.Auto });
        row.ColumnDefinitions.Add(new ColumnDefinition { Width = new GridLength(1, GridUnitType.Star) });
        row.ColumnDefinitions.Add(new ColumnDefinition { Width = GridLength.Auto });
        if (plays > 0) row.ColumnDefinitions.Add(new ColumnDefinition { Width = GridLength.Auto });
        int column = 0;
        if (rank > 0) {
            var number = new TextBlock { Text = playing && Current?.Id == song.Id ? "▂▆█▃" : rank.ToString(), FontSize = 12.5, VerticalAlignment = VerticalAlignment.Center, HorizontalAlignment = HorizontalAlignment.Right, Margin = new Thickness(0, 0, 12, 0) };
            number.SetResourceReference(TextBlock.ForegroundProperty, "MutedBrush");
            row.Children.Add(number);
            column = 1;
        }
        var art = new Border { Width = 48, Height = 48, CornerRadius = new CornerRadius(12), Background = ArtworkBrush(song.Artwork) };
        if (song.Artwork == null) art.Child = Iconography.Draw("song", 20, brush: (Brush)Application.Current.Resources["AccentBrush"]);
        Grid.SetColumn(art, column); row.Children.Add(art);
        var words = new StackPanel { VerticalAlignment = VerticalAlignment.Center, Margin = new Thickness(12, 0, 12, 0) };
        words.Children.Add(new TextBlock { ToolTip = song.Title, Text = song.Title, FontWeight = FontWeights.SemiBold, FontSize = 15, TextTrimming = TextTrimming.CharacterEllipsis });
        words.Children.Add(new TextBlock { Margin = new Thickness(0, 5, 0, 0), ToolTip = song.Artist, Text = song.Artist, FontSize = 13, Foreground = (Brush)Application.Current.Resources["MutedBrush"], TextTrimming = TextTrimming.CharacterEllipsis });
        Grid.SetColumn(words, column + 1); row.Children.Add(words);
        var album = new TextBlock { Text = song.Album, FontSize = 12.5, Foreground = (Brush)Application.Current.Resources["MutedBrush"], VerticalAlignment = VerticalAlignment.Center, MaxWidth = Math.Clamp(ActualWidth * .14, 60, 160), Margin = new Thickness(8, 0, 0, 0), ToolTip = song.Album, TextTrimming = TextTrimming.CharacterEllipsis };
        Grid.SetColumn(album, column + 2); row.Children.Add(album);
        if (plays > 0) {
            var times = new TextBlock { Text = plays + "\u00d7", FontSize = 12.5, VerticalAlignment = VerticalAlignment.Center, Margin = new Thickness(14, 0, 4, 0) };
            times.SetResourceReference(TextBlock.ForegroundProperty, "MutedBrush");
            Grid.SetColumn(times, column + 3); row.Children.Add(times);
        }
        var button = new Button {
            Content = row,
            Background = Brushes.Transparent,
            Padding = new Thickness(12, 10, 12, 10),
            Margin = new Thickness(2, 3, 2, 3),
            MinHeight = 68,
            HorizontalContentAlignment = HorizontalAlignment.Stretch,
            ToolTip = song.Title,
        };
        button.Click += (_, _) => Safe(action);
        return button;
    }

    private Button Card(string title, string subtitle, string? artwork, Action action)
    {
        var body = new StackPanel { Width = 140 };


        var art = new Border {
            Width = 140, Height = 140, CornerRadius = new CornerRadius(20),
            Background = ArtworkBrush(artwork),
            BorderThickness = new Thickness(1),
            BorderBrush = (Brush)Application.Current.Resources["TonalBrush"],
        };
        if (artwork == null) art.Child = Iconography.Draw("song", 40, brush: (Brush)Application.Current.Resources["AccentBrush"]);
        body.Children.Add(art);
        body.Children.Add(new TextBlock { Text = title, FontSize = 15, FontWeight = FontWeights.SemiBold, TextTrimming = TextTrimming.CharacterEllipsis, Margin = new Thickness(1, 9, 1, 2), ToolTip = title });
        body.Children.Add(new TextBlock { Text = subtitle, FontSize = 12.5, Foreground = (Brush)Application.Current.Resources["MutedBrush"], TextTrimming = TextTrimming.CharacterEllipsis, Margin = new Thickness(1, 0, 1, 0), ToolTip = subtitle });
        var card = ActionButton(title, action); card.Content = body; card.Padding = new Thickness(4); card.Margin = new Thickness(6, 4, 6, 8);
        card.Background = Brushes.Transparent; card.HorizontalContentAlignment = HorizontalAlignment.Left; return card;
    }
    private void RenderGroups(string kind)
    {
        var cards = new WrapPanel();
        var groups = kind == "Albums" ? tracks.Where(s => !NativeCollections.AlbumIsArtist(s)).GroupBy(AlbumKey) : NativeCollections.ArtistGroups(tracks);
        foreach (var group in groups) {
            var first = group.First(); string key = group.Key;
            cards.Children.Add(Card(kind == "Albums" ? first.Album : key, NativeCollections.Count(group.Count(), "song"), first.Artwork, () => ShowPage(kind, key)));
        }
        CollectionHeader.Children.Add(cards);
    }
    private void RenderPlaylists()
    {
        CollectionHeader.Children.Add(ActionButton("+ " + Localization.T("Create playlist"), () => EditPlaylist(null)));
        var cards = new WrapPanel();
        foreach (var playlist in playlists) cards.Children.Add(PlaylistCard(playlist, () => ShowPage("Playlists", playlist.Id)));
        CollectionHeader.Children.Add(cards);
    }
    private void RenderCollection()
    {
        var songs = SelectedSongs(); var playlist = playlists.Find(p => p.Id == collection);
        string title = page == "Albums" ? songs.FirstOrDefault()?.Album ?? "Album" : playlist?.Name ?? collection ?? page;
        if (page == "Daily mix") title = DailyGroups().Find(g => g.Id == collection)?.Label ?? "Daily mix";
        Heading.Text = title;

        if (playlist != null)
        {
            var heroPanel = new StackPanel { HorizontalAlignment = HorizontalAlignment.Left, Margin = new Thickness(2, 4, 0, 14) };
            heroPanel.Children.Add(PlaylistCoverArtwork(playlist, 200, 24, showTitle: false));
            CollectionHeader.Children.Add(heroPanel);
            Motion.Settle(heroPanel, Motion.Enabled(preferences.Animations), .93, 260);
        }

        var counts = Label($"{NativeCollections.Count(songs.Count, "song")} · {Clock(songs.Sum(s => s.Duration))}", 14);
        counts.SetResourceReference(TextBlock.ForegroundProperty, "MutedBrush");
        CollectionHeader.Children.Add(counts);
        if (!string.IsNullOrWhiteSpace(playlist?.Description)) CollectionHeader.Children.Add(Label(playlist.Description));
        var actions = new WrapPanel { Margin = new Thickness(0, 2, 0, 10) };
        var play = new Button { Style = (Style)FindResource("AccentButton"), Padding = new Thickness(18, 9, 22, 9), ToolTip = Localization.T("Play") };
        play.Content = Iconography.With("play", Localization.T("Play"), 16, 8);
        if (playlist != null) { play.MinWidth = 150; play.MinHeight = 48; }
        play.Click += (_, _) => Safe(() => { if (songs.Count > 0) PlayCollection(songs, songs[0].Id); });
        actions.Children.Add(play);
        var shuffle = new Button { Padding = new Thickness(16, 9, 20, 9), ToolTip = Localization.T("Shuffle") };
        if (playlist != null) { shuffle.Content = Iconography.Draw("shuffle", 20); shuffle.MinWidth = 48; shuffle.MinHeight = 48; System.Windows.Automation.AutomationProperties.SetName(shuffle, Localization.T("Shuffle")); }
        else shuffle.Content = Iconography.With("shuffle", Localization.T("Shuffle"), 16, 8);
        shuffle.Click += (_, _) => Safe(() => { var shuffled = songs.OrderBy(_ => Random.Shared.Next()).ToList(); if (shuffled.Count > 0) PlayCollection(shuffled, shuffled[0].Id); });
        actions.Children.Add(shuffle);
        if (page == "Daily mix") actions.Children.Add(ActionButton(Localization.T("Save as playlist"), () => { var day = DateTime.Now.ToString("dd/MM/yyyy", System.Globalization.CultureInfo.InvariantCulture); string MixName(int n) { if (n == 1) return $"{day}'s Daily Mix"; var suffix = n % 100 is >= 11 and <= 13 ? "th" : (n % 10) switch { 1 => "st", 2 => "nd", 3 => "rd", _ => "th" }; return $"{day}'s {n}{suffix} Daily Mix"; } var names = playlists.Select(p => p.Name).ToHashSet(StringComparer.OrdinalIgnoreCase); var index = 1; while (names.Contains(MixName(index))) index++; var saved = new NativePlaylist(Guid.NewGuid().ToString(), MixName(index), "Saved from your local daily selection.", songs.Select(s => s.Id).ToList()); SavePlaylists(playlists.Append(saved).ToList()); ShowPage("Playlists", saved.Id); }));
        if (playlist != null) {
            actions.Children.Add(ActionButton(Localization.T("Add songs"), () => PickPlaylistSongs(playlist)));
            actions.Children.Add(ActionButton(Localization.T("Edit playlist"), () => EditPlaylist(playlist)));

            actions.Children.Add(ActionButton(Localization.T("Delete playlist"), () => { if (MessageBox.Show(this, Localization.T("Delete this playlist? Your songs will remain in your library."), "Wave", MessageBoxButton.YesNo) == MessageBoxResult.Yes) Safe(() => { SavePlaylists(playlists.Where(p => p.Id != playlist.Id).ToList()); ShowPage("Playlists"); }); }));
        }
        CollectionHeader.Children.Add(actions);
    }

    private void RenderRemix()
    {
        long now = DateTimeOffset.UtcNow.ToUnixTimeMilliseconds();
        var layout = RemixLayout;
        var periodStrip = new WrapPanel { Orientation = Orientation.Horizontal, Margin = new Thickness(0, 2, 0, layout.Gap * .6) };
        foreach (var (id, label) in new[] { ("weekly", "Weekly"), ("monthly", "Monthly"), ("yearly", "Yearly") })
        {
            periodStrip.Children.Add(Pill(Localization.T(label), remixPeriod == id, () => { remixPeriod = id; Refresh(); }));
        }
        CollectionHeader.Children.Add(periodStrip);

        var recap = remixPeriod switch
        {
            "monthly" => Listening.MonthlyRecap(plays, tracks, now),
            "yearly" => Listening.YearlyRecap(plays, tracks, now),
            _ => Listening.Recap(plays, tracks, now),
        };
        var rangeLabel = remixPeriod switch
        {
            "monthly" => Listening.MonthRange(recap.Start),
            "yearly" => Listening.YearRange(recap.Start),
            _ => Listening.WeekRange(recap.Start, recap.End),
        };
        var head = new Grid { Margin = new Thickness(2, 4, 2, layout.Gap * .6), HorizontalAlignment = HorizontalAlignment.Stretch };
        head.ColumnDefinitions.Add(new ColumnDefinition { Width = new GridLength(1, GridUnitType.Star) });
        head.ColumnDefinitions.Add(new ColumnDefinition { Width = GridLength.Auto });
        head.Children.Add(Label(rangeLabel, 13));
        var clear = ActionButton(Localization.T("Clear history"), () => {
            if (MessageBox.Show(this, Localization.T("Clear the listening history? The songs stay in your library."), "Wave", MessageBoxButton.YesNo) != MessageBoxResult.Yes) return;
            Listening.Clear(repository.Folder);
            heard = 0; hearing = false; listeningRecorded = false; listeningSaved = 0;
            plays = [];
            moodSignals.Clear();
            Refresh();
        });
        clear.Style = (Style)FindResource("TextButton");
        clear.Foreground = (Brush)Application.Current.Resources["MutedBrush"];
        clear.HorizontalAlignment = HorizontalAlignment.Right;
        clear.VerticalAlignment = VerticalAlignment.Center;
        Grid.SetColumn(clear, 1);
        head.Children.Add(clear);
        CollectionHeader.Children.Add(head);

        if (plays.Count == 0) {
            var noneKey = remixPeriod switch
            {
                "monthly" => "No month to look back on yet. Play a song and this page fills in: your month in one number, and a list of what you actually played.",
                "yearly" => "No year to look back on yet. Play a song and this page fills in: your year in one number, and a list of what you actually played.",
                _ => "No week to look back on yet. Play a song and this page fills in: your week in one number, and a list of what you actually played.",
            };
            CollectionHeader.Children.Add(Label(Localization.T(noneKey), 19));
            return;
        }


        var lede = new Grid { Margin = new Thickness(2, 2, 2, layout.Gap * .4), HorizontalAlignment = HorizontalAlignment.Stretch };
        lede.ColumnDefinitions.Add(new ColumnDefinition { Width = new GridLength(1, GridUnitType.Star) });
        lede.ColumnDefinitions.Add(new ColumnDefinition { Width = GridLength.Auto });
        var copy = new StackPanel { VerticalAlignment = VerticalAlignment.Bottom };
        var figure = Label(Localization.T(Listening.Time(recap.Seconds)), layout.HeroSize);
        figure.Foreground = (Brush)Application.Current.Resources["AccentBrush"];
        figure.Margin = new Thickness(2, 0, 2, 2);
        copy.Children.Add(figure);
        copy.Children.Add(Label($"{NativeCollections.Count(recap.Plays, "play")} \u00b7 {NativeCollections.Count(recap.Tracks, "song")} \u00b7 {NativeCollections.Count(recap.Artists, "artist")}", 13));
        if (recap.PreviousSeconds > 0) {
            int delta = recap.Seconds - recap.PreviousSeconds;
            var compareKey = remixPeriod switch
            {
                "monthly" => "{time} vs last month",
                "yearly" => "{time} vs last year",
                _ => "{time} vs last week",
            };
            var compare = Label(Localization.T(compareKey, new Dictionary<string, string> { ["time"] = $"{(delta >= 0 ? "+" : "\u2212")}{Localization.T(Listening.Time(Math.Abs(delta)))}" }), 12);
            if (delta >= 0) compare.Foreground = (Brush)Application.Current.Resources["AccentBrush"];
            copy.Children.Add(compare);
        }
        lede.Children.Add(copy);
        var top = recap.TopSongs.FirstOrDefault();
        var sleeve = new StackPanel { VerticalAlignment = VerticalAlignment.Bottom, Margin = new Thickness(20, 0, 2, 2) };
        var cover = new Border { Width = layout.CoverSize, Height = layout.CoverSize, CornerRadius = new CornerRadius(Math.Max(12, layout.CoverSize * .16)), Background = ArtworkBrush(top.Song?.Artwork) };
        if (top.Song?.Artwork == null) cover.Child = Iconography.Draw("song", 40, brush: (Brush)Application.Current.Resources["AccentBrush"]);
        sleeve.Children.Add(cover);
        var caption = Label(Localization.T("Most played").ToUpperInvariant(), 11);
        caption.SetResourceReference(TextBlock.ForegroundProperty, "MutedBrush");
        caption.HorizontalAlignment = HorizontalAlignment.Right;
        caption.Margin = new Thickness(2, 7, 2, 0);
        sleeve.Children.Add(caption);
        Grid.SetColumn(sleeve, 1);
        lede.Children.Add(sleeve);
        CollectionHeader.Children.Add(lede);

        if (recap.Days.Count > 0) CollectionHeader.Children.Add(WeekChart(recap.Days));


        var note = new WrapPanel { Margin = new Thickness(2, 2, 2, layout.Gap), HorizontalAlignment = HorizontalAlignment.Stretch };
        void Fact(string text) {
            var block = Label(text, 13);
            block.SetResourceReference(TextBlock.ForegroundProperty, "MutedBrush");
            note.Children.Add(block);
        }
        if (recap.Genres.Count > 0) Fact($"{Localization.T("Mostly {genre}", new Dictionary<string, string> { ["genre"] = recap.Genres[0].Genre.ToLowerInvariant() })}  \u00b7");
        if (recap.Hours.Any(hour => hour > 0)) Fact($"{Localization.T("Usually around {hour}:00", new Dictionary<string, string> { ["hour"] = recap.Hours.IndexOf(recap.Hours.Max()).ToString("00") })}  \u00b7");
        if (recap.TopArtists.Count > 0) {
            var artist = ActionButton(Localization.T("{artist} most of all", new Dictionary<string, string> { ["artist"] = recap.TopArtists[0].Artist }), () => ShowPage("Artists", recap.TopArtists[0].Artist));
            artist.Style = (Style)FindResource("TextButton");
            note.Children.Add(artist);
        }
        CollectionHeader.Children.Add(note);

        if (recap.Songs.Count > 0) {
            var mixHead = new Grid { Margin = new Thickness(2, layout.Gap * .6, 2, layout.Gap * .3), HorizontalAlignment = HorizontalAlignment.Stretch };
            mixHead.ColumnDefinitions.Add(new ColumnDefinition { Width = new GridLength(1, GridUnitType.Star) });
            mixHead.ColumnDefinitions.Add(new ColumnDefinition { Width = GridLength.Auto });
            var words = new StackPanel();
            words.Children.Add(Label(Localization.T("Your Remix"), layout.TitleSize));
            var sub = Label($"{NativeCollections.Count(recap.Songs.Count, "song")} {Localization.T(remixPeriod == "monthly" ? "you played this month." : remixPeriod == "yearly" ? "you played this year." : "you played this week.")}", 13);
            sub.SetResourceReference(TextBlock.ForegroundProperty, "MutedBrush");
            words.Children.Add(sub);
            mixHead.Children.Add(words);
            var actions = new WrapPanel { HorizontalAlignment = HorizontalAlignment.Right, VerticalAlignment = VerticalAlignment.Bottom };
            var play = new Button { Style = (Style)FindResource("AccentButton"), Padding = new Thickness(18, 9, 22, 9), ToolTip = Localization.T("Play Remix") };
            play.Content = Iconography.With("play", Localization.T("Play Remix"), 16, 8);
            play.Click += (_, _) => Safe(() => PlayCollection(recap.Songs, recap.Songs[0].Id));
            actions.Children.Add(play);
            actions.Children.Add(ActionButton(Localization.T("Save as playlist"), () => {
                var saved = new NativePlaylist(Guid.NewGuid().ToString(),
                    $"Remix \u00b7 {DateTimeOffset.FromUnixTimeMilliseconds(recap.End).LocalDateTime:d MMM}",
                    "Saved from Remix, the songs you played most this week.", recap.Songs.Select(s => s.Id).ToList());
                SavePlaylists(playlists.Append(saved).ToList());
                ShowPage("Playlists", saved.Id);
            }));
            Grid.SetColumn(actions, 1);
            mixHead.Children.Add(actions);
            CollectionHeader.Children.Add(mixHead);
            int rank = 0;
            foreach (var song in recap.Songs) {
                rank++;
                var count = recap.TopSongs.FirstOrDefault(entry => entry.Song.Id == song.Id).Count;
                CollectionHeader.Children.Add(SongRow(song, () => PlayCollection(recap.Songs, song.Id), rank, count));
            }
        }

        if (recap.TopArtists.Count > 0) {

            var people = new WrapPanel { Margin = new Thickness(2, 14, 2, 8) };
            foreach (var (artist, count) in recap.TopArtists.Take(6)) {
                var chip = new Button {
                    Padding = new Thickness(14, 8, 14, 8),
                    Margin = new Thickness(0, 0, 6, 6),
                    MinHeight = 36,
                    Background = (Brush)Application.Current.Resources["TonalBrush"],
                    ToolTip = artist,
                };
                var label = new StackPanel { Orientation = Orientation.Horizontal };
                label.Children.Add(new TextBlock { Text = artist, FontWeight = FontWeights.SemiBold, FontSize = 13.5 });
                label.Children.Add(new TextBlock { Text = NativeCollections.Count(count, "play"), FontSize = 12, Margin = new Thickness(8, 0, 0, 0), Foreground = (Brush)Application.Current.Resources["MutedBrush"] });
                label.Children.Add(new TextBlock { Text = " ↗", FontSize = 12 });
                chip.Content = label;
                chip.Click += (_, _) => Safe(() => ShowPage("Artists", artist));
                people.Children.Add(chip);
            }
            CollectionHeader.Children.Add(people);
        }


        var earlier = Listening.Recaps(plays, tracks, DateTimeOffset.UtcNow.ToUnixTimeMilliseconds()).Skip(1).ToList();
        if (earlier.Count > 0) {
            var past = new StackPanel { Margin = new Thickness(2, 16, 2, 4) };
            past.Children.Add(Label(Localization.T("The weeks before"), 21));
            foreach (var week in earlier) {
                var row = new Grid { Margin = new Thickness(0, 0, 0, 2) };
                row.ColumnDefinitions.Add(new ColumnDefinition { Width = new GridLength(1, GridUnitType.Star) });
                row.ColumnDefinitions.Add(new ColumnDefinition { Width = GridLength.Auto });
                var pastCopy = new StackPanel();
                pastCopy.Children.Add(Label(Listening.WeekRange(week.Start, week.End), 13));
                var playsLabel = Label($"{Localization.T(Listening.Time(week.Seconds))}  \u00b7  {NativeCollections.Count(week.Plays, "play")}", 12.5);
                playsLabel.SetResourceReference(TextBlock.ForegroundProperty, "MutedBrush");
                pastCopy.Children.Add(playsLabel);
                row.Children.Add(pastCopy);
                if (week.Songs.Count > 0) {
                    var again = ActionButton(Localization.T("Play that week"), () => PlayCollection(week.Songs, week.Songs[0].Id));
                    again.Style = (Style)FindResource("TextButton");
                    again.Foreground = (Brush)Application.Current.Resources["MutedBrush"];
                    again.HorizontalAlignment = HorizontalAlignment.Right;
                    again.VerticalAlignment = VerticalAlignment.Center;
                    Grid.SetColumn(again, 1);
                    row.Children.Add(again);
                }
                past.Children.Add(row);
            }
            CollectionHeader.Children.Add(past);
        }

        var all = Listening.Summarise(plays, tracks, DateTimeOffset.UtcNow.ToUnixTimeMilliseconds());
        var foot = Label($"{Localization.T(Listening.Time(all.TotalSeconds))} {Localization.T("listened all time")} \u00b7 {NativeCollections.Count(all.WeekPlays, "play")} {Localization.T("this week")} \u00b7 {Localization.T("counted on this device, never uploaded.")}", 12.5);
        foot.SetResourceReference(TextBlock.ForegroundProperty, "MutedBrush");
        foot.Margin = new Thickness(2, 8, 2, 4);
        CollectionHeader.Children.Add(foot);
    }

    private UIElement WeekChart(List<DaySlice> days)
    {
        int peak = Math.Max(1, days.Max(day => day.Seconds));
        var bars = new UniformGrid { Columns = days.Count, Height = 96, Margin = new Thickness(4, 8, 4, 0) };
        var labels = new UniformGrid { Columns = days.Count, Margin = new Thickness(4, 6, 4, 6) };
        var accent = (Brush)Application.Current.Resources["AccentBrush"];
        var quiet = (Brush)Application.Current.Resources["TonalBrush"];
        foreach (var day in days)
        {
            double share = day.Seconds == 0 ? 0.05 : Math.Max(0.09, day.Seconds / (double)peak);
            bars.Children.Add(new Border
            {
                Width = 30,
                Height = 96 * share,
                CornerRadius = new CornerRadius(9, 9, 0, 0),


                Background = day.Equals(days[^1]) ? accent : quiet,
                HorizontalAlignment = HorizontalAlignment.Center,
                VerticalAlignment = VerticalAlignment.Bottom,
            });
            labels.Children.Add(new TextBlock
            {
                Text = DateTimeOffset.FromUnixTimeMilliseconds(day.At).LocalDateTime.ToString("ddd", System.Globalization.CultureInfo.CurrentCulture).Substring(0, 1),
                FontSize = 11,
                Foreground = (Brush)Application.Current.Resources["MutedBrush"],
                HorizontalAlignment = HorizontalAlignment.Center,
            });
        }


        var busiest = days.OrderByDescending(day => day.Seconds).First();
        var caption = Label(busiest.Seconds > 0
            ? Localization.T("Most on {day}, {time}", new Dictionary<string, string> { ["day"] = DateTimeOffset.FromUnixTimeMilliseconds(busiest.At).LocalDateTime.ToString("dddd", System.Globalization.CultureInfo.CurrentCulture), ["time"] = Localization.T(Listening.Time(busiest.Seconds)) })
            : Localization.T("Quiet week"), 12.5);
        caption.SetResourceReference(TextBlock.ForegroundProperty, "MutedBrush");
        caption.Margin = new Thickness(4, 2, 4, 0);
        return new StackPanel { Margin = new Thickness(0, 6, 0, 0), Children = { bars, labels, caption } };
    }

    private sealed record SavedDailyMix(string Id, string Label, List<string> SongIds, List<string> CoverIds);
    private sealed record DailyMixStore(string Day, string Signature, List<SavedDailyMix> Mixes);

    private List<NativeMix> DailyGroups()
    {
        var today = DateOnly.FromDateTime(DateTime.Today);
        string dayKey = today.ToString("yyyy-MM-dd");
        string signature = $"v3:{tracks.Count}:{string.Join(",", tracks.Select(s => s.Id).OrderBy(id => id, StringComparer.Ordinal).Take(48))}";
        var byId = tracks.ToDictionary(s => s.Id, StringComparer.Ordinal);
        try
        {
            var saved = NativeCollections.Load<DailyMixStore>(repository.Folder, "daily-mixes.json");
            if (saved != null && saved.Day == dayKey && saved.Signature == signature && saved.Mixes.Count > 0)
            {
                var hydrated = saved.Mixes
                    .Select(entry => new NativeMix(
                        entry.Id,
                        entry.Label,
                        entry.SongIds.Where(byId.ContainsKey).Select(id => byId[id]).ToList(),
                        entry.CoverIds.Where(byId.ContainsKey).Select(id => byId[id]).ToList()))
                    .Where(mix => mix.Songs.Count >= 7)
                    .Take(3)
                    .ToList();
                if (hydrated.Count > 0) return hydrated;
            }
        }
        catch {                                                    }
        if (importingFiles) return [];
        var built = NativeCollections.DailyMixes(tracks, today);
        if (built.Count > 0)
        {
            try
            {
                var store = new DailyMixStore(
                    dayKey,
                    signature,
                    built.Select(mix => new SavedDailyMix(
                        mix.Id,
                        mix.Label,
                        mix.Songs.Select(s => s.Id).ToList(),
                        (mix.Covers ?? mix.Songs.Take(3).ToList()).Select(s => s.Id).ToList())).ToList());
                NativeCollections.Save(repository.Folder, "daily-mixes.json", store);
            }
            catch {                                                }
        }
        return built;
    }
    private void SavePlaylists(List<NativePlaylist> updated) { NativeCollections.Save(repository.Folder, "playlists.json", updated); playlists = updated; }
    private Window Dialog(string title, double height = 540) => new() { Owner = this, Title = title, Width = 520, Height = height, MinWidth = 400, MinHeight = 320, WindowStartupLocation = WindowStartupLocation.CenterOwner, Background = (Brush)Application.Current.Resources["SurfaceBrush"], Foreground = (Brush)Application.Current.Resources["InkBrush"], FontFamily = FontFamily, FontSize = FontSize };
    private void EditPlaylist(NativePlaylist? playlist)
    {
        var window = Dialog(Localization.T(playlist == null ? "Create playlist" : "Edit playlist"), 380); var body = new StackPanel { Margin = new Thickness(24) };
        var name = new TextBox { Text = playlist?.Name ?? "", MaxLength = 100 }; var description = new TextBox { Text = playlist?.Description ?? "", MaxLength = 1000, AcceptsReturn = true, Height = 90 };
        body.Children.Add(Label(Localization.T("Name"))); body.Children.Add(name); body.Children.Add(Label(Localization.T("Description"))); body.Children.Add(description);
        body.Children.Add(ActionButton(Localization.T("Save playlist"), () => Safe(() => { if (name.Text.Trim().Length == 0) return; var saved = new NativePlaylist(playlist?.Id ?? Guid.NewGuid().ToString(), name.Text.Trim(), description.Text.Trim(), playlist?.TrackIds ?? []); SavePlaylists(playlist == null ? playlists.Append(saved).ToList() : playlists.Select(p => p.Id == saved.Id ? saved : p).ToList()); window.Close(); ShowPage("Playlists", saved.Id); })));
        window.Content = body; window.ShowDialog();
    }
    private void PickPlaylistSongs(NativePlaylist playlist)
    {
        var window = Dialog(Localization.T("Add songs")); var root = new DockPanel { Margin = new Thickness(20) }; var list = new ListBox { SelectionMode = SelectionMode.Multiple, ItemsSource = tracks, DisplayMemberPath = "Title" };
        var save = ActionButton(Localization.T("Add selected songs"), () => Safe(() => { var updated = playlist with { TrackIds = playlist.TrackIds.Concat(list.SelectedItems.Cast<Song>().Select(s => s.Id)).Distinct().ToList() }; SavePlaylists(playlists.Select(p => p.Id == updated.Id ? updated : p).ToList()); window.Close(); Refresh(); }));
        DockPanel.SetDock(save, Dock.Bottom); root.Children.Add(save); root.Children.Add(list); window.Content = root; window.ShowDialog();
    }
    private void Enqueue(Song song, bool next)
    {
        if (Current == null) { PlayCollection(new[] { song }, song.Id); return; }
        string current = Current.Id;
        if (song.Id == current) { Notify(Localization.T("This song is already playing.")); return; }
        queue.RemoveAll(s => s.Id == song.Id); index = queue.FindIndex(s => s.Id == current);
        if (next) queue.Insert(index + 1, song); else queue.Add(song);
        PrepareNext(); SaveSession(); Notify(Localization.T(next ? "Added next in queue." : "Added to queue."));
    }
    private void SongOptionsClick(object sender, RoutedEventArgs e)
    {
        if (sender is not Button { Tag: Song song } button) return;
        var menu = new ContextMenu();
        void Item(string text, Action action) { var item = new MenuItem { Header = text }; item.Click += (_, _) => Safe(action); menu.Items.Add(item); }
        Item(Localization.T("Play next"), () => Enqueue(song, true));
        Item(Localization.T("Add to queue"), () => Enqueue(song, false));
        Item(Localization.T(song.Favorite ? "Remove favorite" : "Add favorite"), () => Update(song with { Favorite = !song.Favorite }));
        Item(Localization.T("Edit song / lyrics"), () => EditSong(song));
        if (preferences.FixVolume) Item(Localization.T(song.VolumeFix != null ? "Reanalyze this song" : "Balance this song"), () => AnalyzeFixVolume(song));
        foreach (var playlist in playlists) Item(Localization.T("Add to {name}", new Dictionary<string, string> { ["name"] = playlist.Name }), () => { var updated = playlist with { TrackIds = playlist.TrackIds.Append(song.Id).Distinct().ToList() }; SavePlaylists(playlists.Select(p => p.Id == updated.Id ? updated : p).ToList()); Refresh(); });
        if (page == "Playlists" && playlists.Find(p => p.Id == collection) is { } selected) {
            Item(Localization.T("Remove from playlist"), () => { SavePlaylists(playlists.Select(p => p.Id == selected.Id ? p with { TrackIds = p.TrackIds.Where(id => id != song.Id).ToList() } : p).ToList()); Refresh(); });
            void Move(int direction) { var ids = selected.TrackIds.ToList(); int from = ids.IndexOf(song.Id), to = from + direction; if (from < 0 || to < 0 || to >= ids.Count) return; (ids[from], ids[to]) = (ids[to], ids[from]); SavePlaylists(playlists.Select(p => p.Id == selected.Id ? p with { TrackIds = ids } : p).ToList()); Refresh(); }
            Item(Localization.T("Move up in playlist"), () => Move(-1)); Item(Localization.T("Move down in playlist"), () => Move(1));
        }
        menu.PlacementTarget = button; menu.IsOpen = true;
    }
    private void QueueClick(object sender, RoutedEventArgs e)
    {
        var window = Dialog(Localization.T("Playback queue")); var root = new DockPanel { Margin = new Thickness(20) }; var list = new ListBox { DisplayMemberPath = "Title" };
        void Reload(int selected) { list.ItemsSource = queue.ToList(); list.SelectedIndex = Math.Clamp(selected, -1, queue.Count - 1); }
        void Move(int direction) { int from = list.SelectedIndex; var id = Current?.Id; queue = NativeCollections.Move(queue, from, from + direction); index = queue.FindIndex(s => s.Id == id); CancelFade(); PrepareNext(); Reload(from + direction); SaveSession(); }
        var actions = new WrapPanel(); actions.Children.Add(ActionButton(Localization.T("Move up"), () => Move(-1))); actions.Children.Add(ActionButton(Localization.T("Move down"), () => Move(1)));
        actions.Children.Add(ActionButton(Localization.T("Remove"), () => { int selected = list.SelectedIndex; if (selected < 0) return; if (selected == index) { Notify(Localization.T("Select another song before removing the current one.")); return; } queue.RemoveAt(selected); if (selected < index) index--; PrepareNext(); Reload(Math.Min(selected, queue.Count - 1)); SaveSession(); }));
        actions.Children.Add(ActionButton(Localization.T("Play selected"), () => { if (list.SelectedIndex >= 0) Play(list.SelectedIndex); }));
        DockPanel.SetDock(actions, Dock.Bottom); root.Children.Add(actions); root.Children.Add(list); Reload(index); window.Content = root; window.ShowDialog();
    }
}
