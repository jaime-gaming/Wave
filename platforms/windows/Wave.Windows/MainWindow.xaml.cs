using System.IO;
using System.Linq;
using System.Runtime.InteropServices;
using System.Threading.Tasks;
using System.Windows;
using System.Windows.Controls;
using System.Windows.Input;
using System.Windows.Media;
using System.Windows.Media.Imaging;
using System.Windows.Documents;
using System.Windows.Media.Animation;
using System.Windows.Media.Effects;
using System.Windows.Threading;
using Microsoft.Win32;
namespace Wave.Windows;

public partial class MainWindow : Window
{
    private readonly Library repository;
    private readonly LyricsClient client = new();
    private List<Song> tracks = [], queue = [], visible = [];
    private List<NativePlaylist> playlists = [];
    private List<Play> plays = [];
    private readonly List<NativeMoodSignal> moodSignals = [];
    private string remixPeriod = "weekly";
    private double heard, heardMark;
    private bool hearing, listeningRecorded;
    private int listeningSaved;
    private DateTime heardFrom = DateTime.UtcNow;
    private int index = -1;
    private string page = "Home", previousPage = "Home", repeat = "off";
    private string? collection;
    private WaveDeck active = new();
    private WaveDeck? spare, outgoing;
    // Pulse-aligned mix plan for the spare, when both songs expose grids (tempo tag or steady LRC).
    // Automatic Mix uses it for a beat-aligned overlap window only - like iOS, the incoming song
    // is not seeked past its intro. Falls back to the automatic blend window otherwise.
    private NativeMixPulsePlan? pendingPulse;
    private bool ready, spareReady, playing, initialized, lookingUp, lyricsVisible = true, preferencesDirty;


    private const uint EsContinuous = 0x80000000;
    private const uint EsSystemRequired = 0x00000001;
    private const uint EsDisplayRequired = 0x00000002;
    [DllImport("kernel32.dll", SetLastError = true)]
    private static extern uint SetThreadExecutionState(uint esFlags);
    private void UpdateScreenWakeLock(bool keepAwake)
    {
        try { SetThreadExecutionState(keepAwake ? (EsContinuous | EsDisplayRequired | EsSystemRequired) : EsContinuous); }
        catch {                                 }
    }
    private double fadeLength, fadeCue, volume = .8, beforeMute = .8;
    private NativeEndingShape fadeEnding = NativeEndingShape.FadeToZero;
    private long lastVolumeFeedback;
    private bool syncingVolume;
    private DispatcherTimer? repeatAttack;
    private Preferences preferences = new(Mix: true);
    private readonly DispatcherTimer timer = new() { Interval = TimeSpan.FromMilliseconds(50) };
    private readonly SleepTimer sleepTimer = new();
    private readonly DispatcherTimer sleepTick = new() { Interval = TimeSpan.FromSeconds(1) };
    private TextBlock? sleepStatus;
    private void SetSleepTimer(int minutes)
    {
        sleepTimer.Set(minutes, DateTimeOffset.UtcNow);
        sleepTick.Stop();
        sleepTick.Tick -= SleepTimerTick;
        if (minutes > 0) { sleepTick.Tick += SleepTimerTick; sleepTick.Start(); }
        UpdateSleepStatus();
    }
    private void UpdateSleepStatus()
    {
        if (sleepStatus == null) return;
        int remaining = sleepTimer.RemainingMinutes(DateTimeOffset.UtcNow);
        sleepStatus.Text = remaining > 0
            ? Localization.T("Music will pause in about {minutes} min.", new Dictionary<string, string> { ["minutes"] = remaining.ToString() })
            : Localization.T("Sleep timer is off.");
    }
    private void SleepTimerTick(object? sender, EventArgs e)
    {
        if (sleepTimer.Expired(DateTimeOffset.UtcNow)) {
            sleepTimer.Cancel(); sleepTick.Stop(); sleepTick.Tick -= SleepTimerTick;
            if (playing) { CancelFade(); active.Pause(); playing = false; UpdatePlaybackLabels(); }
            Notify(Localization.T("The sleep timer stopped the music."));
        }
        UpdateSleepStatus();
    }

    private DateTime lastSave = DateTime.UtcNow;
    private List<(double Time, string Text)> lines = [];
    private int highlighted = -2;
    private Song? Current => index >= 0 && index < queue.Count ? queue[index] : null;
    // A profile written before the Mix setting existed has no Mix key at all.
    // Treat "never chosen" as on, like the web build (wave-mix-v2 defaults to true).
    private bool MixEnabled => preferences.Mix ?? true;
    private TextBox? searchBox;
    private string searchQuery = "";
    private string? artShown;
    private string renderedPage = "";
    private long navigationVersion;
    private bool railNarrow;
    private int layoutTier = -1;
    private NativeDeviceProfile profile = NativeDeviceProfile.Full;
    private DateTime lastInteraction = DateTime.UtcNow;
    private bool idleStageVisible;
    private string? idleArtCacheKey;
    private Brush? idleArtBrush;
    private string? idleGlowCacheKey;
    private Brush? idleGlowBrush;
    private Brush? nowGlowBrush;
    private string? nowGlowCacheKey;
    private MediaKeys? mediaKeys;
    private NativeRemixMetrics RemixLayout => NativeLayout.Remix(
        Math.Max(460, ActualWidth), Math.Max(480, ActualHeight), FontSize / 15.0, profile);

    public MainWindow() : this(null) { }
    public MainWindow(string? folder)
    {
        repository = new Library(folder);
        InitializeComponent();
        PreviewKeyDown += PlayerShortcut;
        PreviewMouseWheel += (_, _) => NoteInteraction();
        Deactivated += (_, _) => HideIdleStage();
        mediaKeys = new MediaKeys(this, MediaPlay, MediaPause, MediaToggle, MediaStop, MediaNext, MediaPrevious);
        try {
            tracks = repository.Load(); preferences = repository.LoadPreferences();
            playlists = NativeCollections.Load<List<NativePlaylist>>(repository.Folder, "playlists.json") ?? [];
            plays = Listening.Load(repository.Folder);
        } catch (Exception error) { Notify(Localization.T("Could not open local storage: {message}", new Dictionary<string, string> { ["message"] = error.Message })); }
        ApplyTheme(); Localization.Init(preferences.Language); ApplyLanguage(); volume = Math.Clamp(preferences.Volume, 0, 1); Volume.Value = NowVolume.Value = volume; UpdateSoundButtons();
        initialized = true; Loaded += (_, _) => FitRail(); Loaded += async (_, _) => await CheckForUpdate(); ShowPage("Home"); timer.Tick += Tick; timer.Start();


        var missingArtwork = tracks.Where(s => string.IsNullOrWhiteSpace(s.Artwork)).ToList();
        _ = RefreshMissingArtworkAsync(missingArtwork);
        try {
            var session = NativeCollections.Load<ListeningSession>(repository.Folder, "session.json");
            if (session != null) {
                queue = NativeCollections.Resolve(session.Queue, tracks);
                int restored = queue.FindIndex(s => s.Id == session.CurrentId);
                if (restored >= 0) StartSong(restored, false, session.Position);
            }
        } catch (Exception error) { Notify(Localization.T("Could not restore your listening session: {message}", new Dictionary<string, string> { ["message"] = error.Message })); }
        if (preferences.FixVolume) ScanFixVolume();
    }

    private async Task RefreshMissingArtworkAsync(List<Song> missingArtwork)
    {
        List<(string Id, string Art)> found;
        try
        {
            found = await Task.Run(() => missingArtwork
                .Select(s => (s.Id, Art: Library.FindFolderArtwork(s.Path)))
                .Where(x => x.Art != null)
                .Select(x => (x.Id, Art: x.Art!))
                .ToList());
        }
        catch (Exception)
        {
            return;
        }
        if (found.Count == 0) return;
        await Dispatcher.InvokeAsync(() =>
        {
            var covers = found.ToDictionary(x => x.Id, x => x.Art);
            tracks = tracks.Select(s => string.IsNullOrWhiteSpace(s.Artwork) && covers.TryGetValue(s.Id, out var art) ? s with { Artwork = art } : s).ToList();
            Refresh();
        });
    }

    private void UpdateSummary()
    {
        Summary.Visibility = Visibility.Visible;
        Summary.Text = page switch {
            "Search" => Localization.T("Songs, albums and artists on this device"),
            "Settings" => Localization.T("Playback, appearance, lyrics and storage"),
            "Remix" => Localization.T("The songs you played this week"),
            "Albums" when collection == null => NativeCollections.Count(tracks.Where(s => !NativeCollections.AlbumIsArtist(s)).Select(AlbumKey).Distinct().Count(), "album"),
            "Artists" when collection == null => NativeCollections.Count(tracks.Select(s => s.Artist).Distinct().Count(), "artist"),
            "Playlists" when collection == null => NativeCollections.Count(playlists.Count, "playlist"),
            "Favorites" => NativeCollections.Count(tracks.Count(s => s.Favorite), "favorite"),


            _ => $"{NativeCollections.Count(tracks.Count, "song")} · {NativeCollections.Count(tracks.Where(s => !NativeCollections.AlbumIsArtist(s)).Select(AlbumKey).Distinct().Count(), "album")}",
        };
    }

    private void ApplyLanguage()
    {
        NavHomeText.Text = Localization.T("Home");
        NavSearchText.Text = Localization.T("Search");
        NavLibraryText.Text = Localization.T("Library");
        NavRemixText.Text = Localization.T("Remix");
        NavCollectionText.Text = Localization.T("Your collection").ToUpperInvariant();
        NavAlbumsText.Text = Localization.T("Albums");
        NavArtistsText.Text = Localization.T("Artists");
        NavPlaylistsText.Text = Localization.T("Playlists");
        NavFavoritesText.Text = Localization.T("Favorites");
        NavSettingsText.Text = Localization.T("Settings");
        if (NavigationPanel.Content is StackPanel navigation)
            foreach (var button in navigation.Children.OfType<Button>())
                if (button.Tag is string destination)
                    System.Windows.Automation.AutomationProperties.SetName(button, Localization.T(destination));
        ImportButton.ToolTip = StickyImportButton.ToolTip = Localization.T("Add music");
        HeaderSettingsButton.ToolTip = StickySettingsButton.ToolTip = Localization.T("Settings");
        ClosePlayerButton.ToolTip = Localization.T("Close the player");
        NowQueueButton.ToolTip = MiniQueueButton.ToolTip = Localization.T("Queue");
        NowPlayingText.Text = Localization.T("Now playing");
        IdleEyebrow.Text = Localization.T("Now playing");
        NowHint.Text = Localization.T("Choose a song from your library.");
        ShuffleButton.ToolTip = Localization.T("Shuffle");
        FavoriteButton.ToolTip = Localization.T("Favorite");
        PreviousButton.ToolTip = MiniPreviousButton.ToolTip = Localization.T("Previous");
        NextButton.ToolTip = MiniNextButton.ToolTip = Localization.T("Next");
        LyricsButton.ToolTip = Localization.T("Lyrics");
        EditButton.ToolTip = Localization.T("Edit song and lyrics");
        MiniOpenButton.ToolTip = Localization.T("Open the player");
        MiniProgressTrack.ToolTip = Localization.T("Seek");
        foreach (var button in new[] { ImportButton, StickyImportButton, HeaderSettingsButton, StickySettingsButton, ClosePlayerButton, NowQueueButton, MiniQueueButton, ShuffleButton, PreviousButton, MiniPreviousButton, NextButton, MiniNextButton, LyricsButton, EditButton, MiniOpenButton })
            if (button.ToolTip is string label) System.Windows.Automation.AutomationProperties.SetName(button, label);
        Volume.ToolTip = Localization.T("Volume");
        Heading.Text = collection ?? Localization.T(page);
        UpdateSummary(); UpdateRepeat(); UpdatePlaybackLabels(); UpdateSoundButtons();
        if (initialized) { if (page == "Settings") RenderSettings(); else Refresh(); }
    }

    private void SetLanguage(string choice)
    {
        preferences = preferences with { Language = choice };
        preferencesDirty = true;
        Localization.Init(choice);
        ApplyLanguage();
        SaveSession();
    }
    private DispatcherTimer? messageTimer;
    private void Notify(string text) { Message.Text = text; Message.Visibility = text.Length == 0 ? Visibility.Collapsed : Visibility.Visible; messageTimer?.Stop(); messageTimer = null; if (text.Length == 0) return; var timer = new DispatcherTimer { Interval = TimeSpan.FromSeconds(4) }; timer.Tick += (_, _) => { timer.Stop(); if (!ReferenceEquals(messageTimer, timer)) return; messageTimer = null; Message.Text = string.Empty; Message.Visibility = Visibility.Collapsed; }; messageTimer = timer; timer.Start(); }
    private void Safe(Action action) { try { action(); } catch (Exception error) { Notify(error.Message); } }
    private void ScrollTopClick(object sender, RoutedEventArgs e)
    {
        HeaderScroll.ScrollToTop();
        StickySectionDock.Visibility = Visibility.Collapsed;
    }

    private void ContentScrolled(object sender, ScrollChangedEventArgs e)
    {
        double headerClearance = Math.Max(PageHeader.ActualHeight, 84);
        if (!WholePage || e.VerticalOffset < headerClearance)
        {
            StickySectionDock.Visibility = Visibility.Collapsed;
            return;
        }
        var headings = CollectionHeader.Children
            .OfType<FrameworkElement>()
            .Where(el => Equals(el.Tag, "section-heading"))
            .ToList();
        string? activeTitle = null;
        double push = 0;
        for (int i = 0; i < headings.Count; i++)
        {
            var top = headings[i].TranslatePoint(new Point(0, 0), HeaderScroll).Y;
            var bottom = top + Math.Max(headings[i].ActualHeight, 28);

            if (bottom <= 48)
            {
                activeTitle = (headings[i] as DockPanel)?.Children.OfType<TextBlock>().FirstOrDefault()?.Text;
                if (i + 1 < headings.Count)
                {
                    var nextTop = headings[i + 1].TranslatePoint(new Point(0, 0), HeaderScroll).Y;
                    if (nextTop > 0 && nextTop < 78) push = Math.Clamp(78 - nextTop, 0, 36);
                }
            }
            else break;
        }
        if (string.IsNullOrWhiteSpace(activeTitle))
        {
            StickySectionDock.Visibility = Visibility.Collapsed;
            return;
        }
        if (StickySectionTitle.Text != activeTitle)
        {
            StickySectionTitle.Text = activeTitle;
            // The scroll handler recreates StickySectionTitle.RenderTransform every frame, so a
            // transform-based entry would animate a discarded target; fade instead (element-level).
            Motion.Fade(StickySectionTitle, Motion.Enabled(preferences.Animations), 0, 180);
        }
        StickySectionTitle.RenderTransform = new TranslateTransform(0, -push);
        StickySectionActions.Visibility = ActualWidth >= 560 ? Visibility.Visible : Visibility.Collapsed;
        StickySectionDock.Visibility = Visibility.Visible;
    }

    private void NavigateClick(object sender, RoutedEventArgs e) { if (sender is Button { Tag: string destination }) ShowPage(destination); }
    private void ShowPage(string destination, string? group = null)
    {
        // Invalidate delayed completions before changing page, even if WPF has
        // already queued an animation completion on the dispatcher.
        navigationVersion++;
        Motion.Reset(NowView);
        if (destination != "Now playing" && destination != "Settings") previousPage = destination;
        if (destination != "Settings") linkSection = null;
        page = destination; collection = group;
        bool expanded = page == "Now playing";
        ApplyRailWidth();
        NavigationPanel.Visibility = PageHeader.Visibility = expanded ? Visibility.Collapsed : Visibility.Visible;
        Heading.Text = collection ?? Localization.T(page);
        UpdateSummary();
        LibraryView.Visibility = page is "Now playing" or "Settings" ? Visibility.Collapsed : Visibility.Visible;
        StickySectionDock.Visibility = Visibility.Collapsed;
        NowView.Visibility = expanded ? Visibility.Visible : Visibility.Collapsed;
        SettingsView.Visibility = page == "Settings" ? Visibility.Visible : Visibility.Collapsed;
        if (NavigationPanel.Content is StackPanel navigation) foreach (var button in navigation.Children.OfType<Button>()) {
            bool selected = Equals(button.Tag, page == "Daily mix" ? "Home" : page);


            NavProperties.SetNavSelected(button, selected);
            if (selected) {
                button.SetResourceReference(Control.ForegroundProperty, "AccentBrush");
                button.FontWeight = FontWeights.Bold;
            } else {
                button.ClearValue(Control.ForegroundProperty);
                button.FontWeight = FontWeights.SemiBold;
            }
        }
        LayoutPage();
        if (expanded && Current == null) {

            NowTitle.Text = Localization.T("Nothing playing");
            NowArtist.Content = "";
            NowHint.Visibility = Visibility.Visible;
        }
        if (expanded) SetLyricsVisibility();
        UpdateDock();
        if (page == "Settings") RenderSettings(); else if (!expanded) Refresh();

        bool changed = page != renderedPage;
        renderedPage = page;
        if (page == "Settings") { if (changed) Motion.Rise(SettingsView, Motion.Enabled(preferences.Animations), 14, 240); }
        else if (expanded) { if (changed) Motion.Rise(NowView, Motion.Enabled(preferences.Animations)); }
        else if (changed) Motion.Rise(LibraryView, Motion.Enabled(preferences.Animations), 14, 240);

    }

    private void WindowResized(object sender, SizeChangedEventArgs e) => FitRail();
    private void FitRail()
    {
        UpdateProfile();
        double width = ActualWidth;
        if (width <= 0) return;
        int tier = width < 640 ? 0 : width < 1000 ? 1 : width < 1800 ? 2 : 3;
        bool narrow = tier <= 1;
        if (tier != layoutTier)
        {
            layoutTier = tier;
            var layout = RemixLayout;
            double fontScale = Math.Clamp(FontSize / 15.0, .85, 1.3);
            Heading.FontSize = Math.Clamp(layout.TitleSize * 1.2, 26, 48) * fontScale;
            Summary.FontSize = Math.Clamp(12 + width * .0015, 12, 16) * fontScale;
            WorkspaceGrid.Margin = tier switch
            {
                0 => new Thickness(4, 12, layout.Padding * .6, 8),
                1 => new Thickness(8, 16, layout.Padding, 10),
                2 => new Thickness(10, 22, layout.Padding, 10),
                _ => new Thickness(18, 26, layout.Padding, 14),
            };
            PageHeader.Margin = tier == 0 ? new Thickness(4, 0, 0, 12) : new Thickness(8, 0, 0, 18);
        }
        if (narrow != railNarrow)
        {
            railNarrow = narrow;
            if (NavigationPanel.Content is StackPanel rail)
            {
                rail.Margin = narrow ? new Thickness(6, 20, 6, 14) : new Thickness(16, 24, 12, 18);
                foreach (var element in rail.Children.OfType<FrameworkElement>())
                {
                    if (element is Button button && button.Content is StackPanel content)
                    {
                        foreach (var label in content.Children.OfType<TextBlock>())
                            label.Visibility = narrow ? Visibility.Collapsed : Visibility.Visible;
                        button.HorizontalContentAlignment = narrow ? HorizontalAlignment.Center : HorizontalAlignment.Left;
                    }
                    else if (element is TextBlock or Viewbox)
                    {


                        element.Visibility = narrow ? Visibility.Collapsed : Visibility.Visible;
                    }
                }
            }
        }
        ApplyRailWidth();
    }
    private void UpdateProfile()
    {
        double memoryGB = GC.GetGCMemoryInfo().TotalAvailableMemoryBytes / 1_073_741_824.0;
        double scale = PresentationSource.FromVisual(this)?.CompositionTarget?.TransformToDevice.M11 ?? 1;
        profile = NativePerformance.Profile(new DeviceSignals(
            memoryGB,
            Environment.ProcessorCount,
            !preferences.Animations,
            false,
            scale,
            ActualWidth < 700));
        if (IdleGlow != null)
            IdleGlow.Visibility = NativePerformance.AmbientMotion(profile) ? Visibility.Visible : Visibility.Collapsed;
    }

    private void NoteInteraction()
    {
        lastInteraction = DateTime.UtcNow;
        HideIdleStage();
    }
    private void PointerInteracted(object sender, MouseEventArgs e) => NoteInteraction();
    private void ButtonInteracted(object sender, MouseButtonEventArgs e) => NoteInteraction();

    private void HideIdleStage()
    {
        if (!idleStageVisible) return;
        idleStageVisible = false;
        if (!Motion.Enabled(preferences.Animations))
        {
            IdleStage.Visibility = Visibility.Collapsed;
            IdleStage.Opacity = 1;
            return;
        }
        // Fade the room back rather than cutting away; the normal page is
        // already visible underneath.
        var fade = new DoubleAnimation(0, TimeSpan.FromMilliseconds(240))
        {
            EasingFunction = new CubicEase { EasingMode = EasingMode.EaseInOut },
        };
        fade.Completed += (_, _) =>
        {
            IdleStage.Visibility = Visibility.Collapsed;
            IdleStage.BeginAnimation(OpacityProperty, null);
            IdleStage.Opacity = 1;
            IdleStage.SetResourceReference(Panel.BackgroundProperty, "BackgroundBrush");
        };
        IdleStage.BeginAnimation(OpacityProperty, fade);
    }

    private Rect ElementRect(FrameworkElement element)
    {
        var origin = element.TransformToVisual(this).Transform(new Point(0, 0));
        return new Rect(origin, new Size(element.ActualWidth, element.ActualHeight));
    }

    private static void FlightFrom(FrameworkElement element, Rect source, Rect destination, Duration duration)
    {
        element.RenderTransformOrigin = new Point(0, 0);
        var scale = new ScaleTransform(
            destination.Width > 0 ? source.Width / destination.Width : 1,
            destination.Height > 0 ? source.Height / destination.Height : 1);
        var translate = new TranslateTransform(
            source.Left - destination.Left,
            source.Top - destination.Top);
        element.RenderTransform = new TransformGroup { Children = { scale, translate } };
        element.Opacity = 0;
        var ease = new QuinticEase { EasingMode = EasingMode.EaseOut };
        var storyboard = new Storyboard();
        AddMorphAnimation(storyboard, scale, ScaleTransform.ScaleXProperty, 1, duration, ease);
        AddMorphAnimation(storyboard, scale, ScaleTransform.ScaleYProperty, 1, duration, ease);
        AddMorphAnimation(storyboard, translate, TranslateTransform.XProperty, 0, duration, ease);
        AddMorphAnimation(storyboard, translate, TranslateTransform.YProperty, 0, duration, ease);
        AddMorphAnimation(storyboard, element, OpacityProperty, 1, duration, ease);
        storyboard.Begin();
    }

    private static void AddMorphAnimation(Storyboard storyboard, DependencyObject target, DependencyProperty property, double to, Duration duration, IEasingFunction ease)
    {
        var animation = new DoubleAnimation(to, duration) { EasingFunction = ease };
        Storyboard.SetTarget(animation, target);
        Storyboard.SetTargetProperty(animation, new PropertyPath(property));
        storyboard.Children.Add(animation);
    }

    private static void RiseAndFade(FrameworkElement element, Duration duration, TimeSpan delay)
    {
        element.RenderTransform = new TranslateTransform(0, 16);
        element.Opacity = 0;
        var ease = new QuinticEase { EasingMode = EasingMode.EaseOut };
        var storyboard = new Storyboard();
        var translate = (TranslateTransform)element.RenderTransform;
        AddMorphAnimation(storyboard, translate, TranslateTransform.YProperty, 0, duration, ease);
        AddMorphAnimation(storyboard, element, OpacityProperty, 1, duration, ease);
        storyboard.BeginTime = delay;
        storyboard.Begin();
    }

    // Shared-element morph from the ordinary player page into the immersive
    // scene: cover, credits and the header travel; everything else rises on a
    // short stagger; the background deepens in place instead of being swapped.
    private void RunIdleMorphIn()
    {
        try
        {
            UpdateLayout();
            var duration = new Duration(TimeSpan.FromMilliseconds(480));
            var pairs = new (FrameworkElement Idle, FrameworkElement Normal)[]
            {
                (IdleArt, NowArt),
                (IdleTitle, NowTitle),
                (IdleArtist, NowArtist),
                (IdleEyebrow, NowPlayingText),
            };
            foreach (var (idle, normal) in pairs)
            {
                if (normal.ActualWidth <= 0 || normal.ActualHeight <= 0)
                    continue;
                if (idle.ActualWidth <= 0 || idle.ActualHeight <= 0)
                    continue;
                FlightFrom(idle, ElementRect(normal), ElementRect(idle), duration);
            }
            var stagger = new Duration(TimeSpan.FromMilliseconds(340));
            RiseAndFade(IdleAlbum, stagger, TimeSpan.FromMilliseconds(140));
            RiseAndFade(IdleMix, stagger, TimeSpan.FromMilliseconds(200));
            RiseAndFade(IdleClock, stagger, TimeSpan.FromMilliseconds(240));
            RiseAndFade(IdleTrack, stagger, TimeSpan.FromMilliseconds(280));
            if (IdleStage.Background is SolidColorBrush background)
            {
                var clone = background.Clone();
                clone.Opacity = 0;
                IdleStage.Background = clone;
                var fade = new DoubleAnimation(1, TimeSpan.FromMilliseconds(520))
                {
                    EasingFunction = new QuinticEase { EasingMode = EasingMode.EaseOut },
                };
                clone.BeginAnimation(SolidColorBrush.OpacityProperty, fade);
            }
        }
        catch
        {
            // If anything in the morph fails, leave the immersive stage fully
            // visible exactly as before.
            IdleStage.Opacity = 1;
            foreach (var element in new FrameworkElement[] { IdleArt, IdleTitle, IdleArtist, IdleEyebrow, IdleAlbum, IdleMix, IdleClock, IdleTrack })
            {
                element.Opacity = 1;
                element.RenderTransform = null;
            }
        }
    }


    private void UpdateIdleStage()
    {
        if (!initialized || !playing || page != "Now playing" || Current is not Song song ||
            ImportOverlay.Visibility == Visibility.Visible ||
            DateTime.UtcNow - lastInteraction < TimeSpan.FromSeconds(30))
        {
            HideIdleStage();
            return;
        }
        bool morph = !idleStageVisible;
        if (morph)
        {
            IdleStage.Opacity = 1;
            IdleStage.Visibility = Visibility.Visible;
            IdleStage.UpdateLayout();
            idleStageVisible = true;
        }
        double time = active.Position.TotalSeconds;
        double duration = Math.Max(1, Seek.Maximum);
        IdleTitle.Text = song.Title;
        IdleArtist.Text = song.Artist;
        IdleAlbum.Text = song.Album;
        IdleAlbum.Visibility = string.IsNullOrWhiteSpace(song.Album) ? Visibility.Collapsed : Visibility.Visible;
        IdleClock.Text = $"{Clock(time)} / {Clock(duration)}   −{Clock(Math.Max(0, duration - time))}";
        IdleMix.Text = MixEnabled ? Localization.T("Mix") : string.Empty;
        // Decode the sleeve once per song instead of on every tick (the tick is 50 ms);
        // otherwise the immersive room re-reads and re-decodes the image from disk 20 times a second.
        string artKey = song.Id + "|" + (song.Artwork ?? string.Empty);
        if (idleArtBrush == null || idleArtCacheKey != artKey)
        {
            idleArtBrush = ArtworkBrush(song.Artwork);
            idleArtCacheKey = artKey;
        }
        IdleArt.Background = idleArtBrush;
        double trackWidth = IdleTrack.ActualWidth > 0 ? IdleTrack.ActualWidth : Math.Max(320, ActualWidth * .5);
        IdleProgress.Width = trackWidth * Math.Clamp(time / duration, 0, 1);
        string glowKey = song.Id;
        if (idleGlowBrush == null || idleGlowCacheKey != glowKey)
        {
            idleGlowBrush = SleeveGlowBrush(song.Id);
            idleGlowCacheKey = glowKey;
        }
        IdleGlow.Fill = idleGlowBrush;
        if (morph && Motion.Enabled(preferences.Animations))
            RunIdleMorphIn();
    }

    private void ApplyRailWidth()
    {
        double width = page == "Now playing"
            ? 0
            : layoutTier switch
            {
                0 => 62,
                1 => 84,
                3 => 240,
                _ => 216,
            };
        SidebarWidth.Width = new GridLength(width);
    }

    private bool WholePage => page is "Home" or "Remix";
    private void LayoutPage()
    {
        bool whole = WholePage;
        LibraryView.RowDefinitions[0].Height = whole ? new GridLength(1, GridUnitType.Star) : GridLength.Auto;
        LibraryView.RowDefinitions[1].Height = whole ? GridLength.Auto : new GridLength(1, GridUnitType.Star);
        HeaderScroll.MaxHeight = whole ? double.PositiveInfinity : 300;
        Songs.Visibility = whole ? Visibility.Collapsed : Visibility.Visible;
        UpdateDock();
    }
    private Brush SleeveGlowBrush(string id)
    {
        var glow = Hsl(WaveHue(id), .62, .60);
        return new RadialGradientBrush(
            new GradientStopCollection
            {
                new GradientStop(Color.FromArgb(255, glow.R, glow.G, glow.B), 0),
                new GradientStop(Color.FromArgb(0, glow.R, glow.G, glow.B), 1),
            });
    }

    private void UpdateDock()
    {
        bool show = Current != null && page != "Now playing";
        MiniPlayer.Visibility = show ? Visibility.Visible : Visibility.Collapsed;
        MiniHeight.Height = new GridLength(show ? 92 : 0);
    }
    private static readonly string[] AudioExtensions = [".mp3", ".wav", ".flac", ".m4a", ".aac", ".ogg", ".oga", ".opus", ".wma", ".aiff", ".aif", ".webm"];

    private void ImportClick(object sender, RoutedEventArgs e)
    {
        var menu = new ContextMenu();
        var files = new MenuItem { Header = Localization.T("Choose files…") };
        files.Click += async (_, _) => await ImportFiles();
        var folder = new MenuItem { Header = Localization.T("Choose a folder…") };
        folder.Click += async (_, _) => await ImportFolder();
        menu.Items.Add(files);
        menu.Items.Add(folder);
        menu.PlacementTarget = sender as UIElement;
        menu.IsOpen = true;
    }

    private async Task ImportFiles()
    {
        var picker = new OpenFileDialog { Multiselect = true, Filter = "Audio|*.mp3;*.wav;*.flac;*.m4a;*.aac;*.ogg;*.oga;*.opus;*.wma;*.aiff;*.aif;*.webm" };
        if (picker.ShowDialog() != true) return;
        await ImportPaths(picker.FileNames);
    }

    private async Task ImportFolder()
    {
        var picker = new OpenFolderDialog { Title = Localization.T("Choose a folder of music"), Multiselect = false };
        if (picker.ShowDialog() != true) return;
        var watched = (preferences.WatchedFolders ?? []).ToList();
        if (!watched.Any(f => string.Equals(f, picker.FolderName, StringComparison.OrdinalIgnoreCase))) {
            watched.Add(picker.FolderName);
            preferences = preferences with { WatchedFolders = watched };
            preferencesDirty = true;
            SaveSession();
        }
        await ImportFolderPath(picker.FolderName);
    }

    private async Task ImportFolderPath(string folderPath)
    {
        string[] found;
        try { found = Directory.EnumerateFiles(folderPath, "*", SearchOption.AllDirectories).ToArray(); }
        catch (Exception error) { Notify(error.Message); return; }


        var usable = found
            .Where(path => AudioExtensions.Contains(System.IO.Path.GetExtension(path).ToLowerInvariant()))
            .Where(path => { try { var length = new FileInfo(path).Length; return length > 0 && length <= 209715200; } catch { return false; } })
            .ToArray();
        if (usable.Length == 0) { Notify(Localization.T("No music files in that folder.")); return; }
        await ImportPaths(usable);
    }

    private async Task RescanWatchedFolders()
    {
        var folders = (preferences.WatchedFolders ?? []).Where(Directory.Exists).ToList();
        if (folders.Count == 0) { Notify(Localization.T("No remembered folders are available right now.")); return; }
        var usable = new List<string>();
        foreach (var folder in folders) {
            try {
                usable.AddRange(Directory.EnumerateFiles(folder, "*", SearchOption.AllDirectories)
                    .Where(path => AudioExtensions.Contains(System.IO.Path.GetExtension(path).ToLowerInvariant()))
                    .Where(path => { try { var length = new FileInfo(path).Length; return length > 0 && length <= 209715200; } catch { return false; } }));
            } catch {                                              }
        }
        if (usable.Count == 0) { Notify(Localization.T("No music files found in remembered folders.")); return; }
        await ImportPaths(usable);
    }

    private bool importingFiles;
    private CancellationTokenSource? importCts;
    private List<string>? importRetryPaths;
    private async Task ImportPaths(IEnumerable<string> paths)
    {
        if (importingFiles) return;
        importingFiles = true;
        importCts = new CancellationTokenSource();
        var list = paths.ToArray();
        var total = list.Length;
        ShowImportOverlay(total);
        try {
            var progress = new Progress<ImportItem>(item =>
            {
                if (ImportOverlayBar.Maximum != item.Total) ImportOverlayBar.Maximum = item.Total;
                ImportOverlayBar.Value = item.Done;
                ImportOverlayFile.Text = item.FileName;
                ImportOverlayCount.Text = $"{item.Done} / {item.Total}";
            });
            var report = await repository.Import(list, preferences.CopyFilesToLibrary, preferences.CustomAudioFolder, progress, importCts.Token);
            tracks = repository.Load(); Refresh();
            if (preferences.FixVolume) ScanFixVolume();
            if (report.Cancelled) Notify(Localization.T("Import stopped. Songs already added are kept."));
            ShowImportReport(report);
        } catch (Exception error) { tracks = repository.Load(); Refresh(); Notify(error.Message); }
        finally { HideImportOverlay(); importingFiles = false; importCts?.Dispose(); importCts = null; }
    }

    private void ShowImportOverlay(int total)
    {
        ImportOverlayTitle.Text = Localization.T("Importing");
        ImportOverlayFile.Text = "";
        ImportOverlayBar.Maximum = Math.Max(1, total);
        ImportOverlayBar.Value = 0;
        ImportOverlayCount.Text = $"0 / {total}";
        ImportOverlayCancel.Content = Localization.T("Cancel import");
        ImportOverlayCancel.IsEnabled = true;
        ImportOverlay.Visibility = Visibility.Visible;
    }

    private void HideImportOverlay() => ImportOverlay.Visibility = Visibility.Collapsed;

    private void ImportOverlayCancelClick(object sender, RoutedEventArgs e)
    {
        importCts?.Cancel();
        ImportOverlayCancel.IsEnabled = false;
    }

    private void RemoveFromLibrary(Song song)
    {
        bool wasCurrent = Current?.Id == song.Id;
        if (wasCurrent) { CancelFade(); active.Stop(); active.Close(); playing = false; ready = false; UpdateScreenWakeLock(false); }
        repository.Remove(song.Id, preferences);
        tracks = repository.Load();
        queue.RemoveAll(s => s.Id == song.Id);
        if (index >= queue.Count) index = queue.Count - 1;
        Refresh();
        UpdatePlaybackLabels();
        Notify(Localization.T("Removed from Wave library. Your original file was kept."));
    }
    private void ArtworkPlayClick(object sender, MouseButtonEventArgs e) { if (sender is Border { Tag: Song song }) { PlayCollection(visible, song.Id); e.Handled = true; } }
    private void ToggleArtwork(object sender, MouseButtonEventArgs e) { ToggleClick(sender, e); e.Handled = true; }
    private void SongPlayClick(object sender, RoutedEventArgs e) { if (sender is Button { Tag: Song song }) PlayCollection(visible, song.Id); }
    private void SongDoubleClick(object sender, MouseButtonEventArgs e) { if (e.OriginalSource is DependencyObject source && FindParent<Button>(source) == null && Songs.SelectedItem is Song song) PlayCollection(visible, song.Id); }
    private static T? FindParent<T>(DependencyObject? node) where T : DependencyObject { while (node != null) { if (node is T found) return found; node = VisualTreeHelper.GetParent(node); } return null; }
    private Song? dragCandidate; private Point dragStart;
    // Playlists are reordered by dragging their rows, the same gesture the web
    // build uses. Albums and the library keep their stored order.
    private void SongsMouseDown(object sender, MouseButtonEventArgs e)
    {
        dragCandidate = null;
        if (page != "Playlists" || collection == null || !string.IsNullOrWhiteSpace(searchQuery)) return;
        if (e.OriginalSource is not DependencyObject source) return;
        if (FindParent<Button>(source) != null) return;
        var container = FindParent<ListBoxItem>(source);
        if (container == null) return;
        dragCandidate = Songs.ItemContainerGenerator.ItemFromContainer(container) as Song;
        dragStart = e.GetPosition(Songs);
    }
    private void SongsMouseMove(object sender, MouseEventArgs e)
    {
        if (dragCandidate == null || e.LeftButton != MouseButtonState.Pressed) return;
        var point = e.GetPosition(Songs);
        if (Math.Abs(point.X - dragStart.X) + Math.Abs(point.Y - dragStart.Y) < 9) return;
        var song = dragCandidate; dragCandidate = null;
        DragDrop.DoDragDrop(Songs, song, DragDropEffects.Move);
    }
    private void SongsDragOver(object sender, DragEventArgs e)
    {
        e.Effects = e.Data.GetDataPresent(typeof(Song)) && page == "Playlists" && collection != null ? DragDropEffects.Move : DragDropEffects.None;
        e.Handled = true;
    }
    private void SongsDrop(object sender, DragEventArgs e)
    {
        if (e.Data.GetData(typeof(Song)) is not Song moved) return;
        var playlist = playlists.Find(p => p.Id == collection);
        if (playlist == null) return;
        var ids = playlist.TrackIds.ToList();
        int from = ids.IndexOf(moved.Id);
        if (from < 0) return;
        int target = ContainerIndexFromPoint(e.GetPosition(Songs)) ?? ids.Count;
        ids.RemoveAt(from);
        if (target > from) target -= 1;
        ids.Insert(Math.Clamp(target, 0, ids.Count), moved.Id);
        SavePlaylists(playlists.Select(p => p.Id == playlist.Id ? p with { TrackIds = ids } : p).ToList());
        Refresh();
    }
    private int? ContainerIndexFromPoint(Point point)
    {
        var result = VisualTreeHelper.HitTest(Songs, point);
        DependencyObject? node = result?.VisualHit;
        while (node != null)
        {
            if (node is ListBoxItem item) return Songs.ItemContainerGenerator.IndexFromContainer(item);
            node = VisualTreeHelper.GetParent(node);
        }
        return null;
    }
    private void SongArtistClick(object sender, RoutedEventArgs e) { if (sender is Button { Tag: Song song }) ShowPage("Artists", song.Artist); }
    private void SongAlbumClick(object sender, RoutedEventArgs e) { if (sender is Button { Tag: Song song }) ShowPage("Albums", AlbumKey(song)); }
    private void SongFavoriteClick(object sender, RoutedEventArgs e) { if (sender is Button { Tag: Song song }) Safe(() => Update(song with { Favorite = !song.Favorite })); }
    private void PlayCollection(IEnumerable<Song> songs, string id) { queue = songs.ToList(); Play(queue.FindIndex(s => s.Id == id)); }
    private void Play(int position) => StartSong(position, true, 0);
    private WaveDeck Create()
    {
        var player = new WaveDeck();
        player.MediaEnded += (_, _) => { if (ReferenceEquals(active, player)) Advance(true); };
        player.MediaFailed += (_, args) => { if (!ReferenceEquals(active, player)) return; playing = false; UpdatePlaybackLabels(); Notify(Localization.T("This file cannot be decoded: {message}", new Dictionary<string, string> { ["message"] = args.Message })); };
        return player;
    }
    private void StartSong(int position, bool startPlaying, double restored)
    {
        if (position < 0 || position >= queue.Count) return;

        if (Current is { } leaving && heard >= 2)
        {
            moodSignals.Add(new NativeMoodSignal(
                leaving.Id, (int)Math.Round(heard), Math.Max(leaving.Duration, Seek.Maximum),
                ready && active.Position.TotalSeconds >= Seek.Maximum - 1.5,
                new DateTimeOffset(heardFrom).ToUnixTimeMilliseconds()));
            if (moodSignals.Count > 32) moodSignals.RemoveRange(0, moodSignals.Count - 32);
        }
        SaveListening();
        heard = 0; hearing = false; listeningRecorded = false; listeningSaved = 0;
        CancelFade(); active.Close(); spare?.Close(); spare = null; spareReady = ready = false;
        index = position; var song = queue[index];
        if (!File.Exists(song.Path)) {
            playing = false; UpdatePlaybackLabels();
            Notify(Localization.T("File not found at its original location: {file}", new Dictionary<string, string> { ["file"] = song.FileName }));
            return;
        }
        active = Create(); var selected = active;
        selected.MediaOpened += async (_, _) => {
            if (!ReferenceEquals(selected, active)) return;
            ready = true; double duration = selected.NaturalDuration.HasTimeSpan ? selected.NaturalDuration.TimeSpan.TotalSeconds : song.Duration;
            Seek.Maximum = Math.Max(1, duration); selected.Position = TimeSpan.FromSeconds(Math.Clamp(double.IsFinite(restored) ? restored : 0, 0, Math.Max(0, duration - .1)));
            selected.Volume = volume; playing = startPlaying;
            selected.Tag = song.Id; selected.ApplyFixVolume(FixVolumeGain(song), FixVolumeSections(song));
            if (startPlaying) selected.Play();
            PrepareNext(); UpdatePlaybackLabels();
            if (preferences.OnlineLyrics && song.Lyrics.Length == 0) await Lookup(song);
        };
        // The MediaOpened handler owns the transport state now; forcing
        // playing = false here silenced the Mix, the repeat restart and the
        // pause/resume path after every successful open.
        selected.Open(song.Path); UpdateCurrent(); UpdateDock();
    }
    private void PrepareNext()
    {
        if (outgoing != null) return;
        spare?.Close(); spare = null; spareReady = false; pendingPulse = null;
        if (!MixEnabled || repeat == "one" || index + 1 >= queue.Count) return;
        var nextSong = queue[index + 1];
        if (!File.Exists(nextSong.Path)) return;
        try {
            var pulse = NativePulse.Plan(queue[index], nextSong);
            pendingPulse = pulse;
            spare = Create(); var next = spare; next.Volume = 0;
            next.Tag = nextSong.Id; next.ApplyFixVolume(FixVolumeGain(nextSong), FixVolumeSections(nextSong));
            next.MediaOpened += (_, _) => {
                if (!ReferenceEquals(spare, next)) return;
                spareReady = true;
            };
            next.Open(nextSong.Path);
        } catch { spare?.Close(); spare = null; spareReady = false; }
    }
    private void CancelFade() { repeatAttack?.Stop(); repeatAttack = null; outgoing?.Close(); outgoing = null; fadeCue = 0; fadeEnding = NativeEndingShape.FadeToZero; active.Volume = volume; }
    private void Tick(object? sender, EventArgs e)
    {
        if (!ready) { HideIdleStage(); return; }
        UpdateIdleStage();
        UpdateMixCue();
        double time = active.Position.TotalSeconds;
        if (MiniPlayer.Visibility == Visibility.Visible) {
            double trackWidth = Math.Max(0, MiniPlayer.ActualWidth - 24);
            MiniProgress.Width = Seek.Maximum > 0 ? trackWidth * Math.Clamp(time / Seek.Maximum, 0, 1) : 0;
        }
        CountListening(time);
        if (!Seek.IsMouseCaptureWithin && !Seek.IsKeyboardFocusWithin) Seek.Value = time;
        Elapsed.Text = Clock(time); Duration.Text = Clock(Seek.Maximum);
        if (playing && outgoing != null) {
            double fraction = Math.Clamp((time - fadeCue) / Math.Max(.1, fadeLength), 0, 1);
            var (outgoingGain, incomingGain) = NativeEnding.Gains(fraction, fadeEnding);
            outgoing.Volume = volume * outgoingGain; active.Volume = volume * incomingGain;
            if (fraction >= NativeEnding.Cut(fadeEnding)) {
                outgoing.Close(); outgoing = null; fadeCue = 0; active.Volume = volume; PrepareNext();
            }
        } else if (playing && spareReady && spare != null && active.NaturalDuration.HasTimeSpan && spare.NaturalDuration.HasTimeSpan) {
            var pulse = pendingPulse;
            double window = pulse is not null
                ? Math.Min(pulse.Overlap, spare.NaturalDuration.TimeSpan.TotalSeconds)
                : NativeCollections.MixWindow(active.NaturalDuration.TimeSpan.TotalSeconds, spare.NaturalDuration.TimeSpan.TotalSeconds);
            double remaining = active.NaturalDuration.TimeSpan.TotalSeconds - time;
            var outgoingSong = Current is Song song ? song : null;
            var ending = outgoingSong == null ? NativeEndingShape.FadeToZero : NativeEnding.Detect(outgoingSong);
            window = Math.Min(window, spare.NaturalDuration.TimeSpan.TotalSeconds);
            if (remaining > 0 && remaining <= window) {
                fadeEnding = ending;
                fadeLength = remaining;
                fadeCue = 0;
                SaveListening(outgoingSong);
                outgoing = active; active = spare; spare = null; spareReady = false; pendingPulse = null; index++;
                heard = 0; hearing = false; listeningRecorded = false; listeningSaved = 0;
                active.Position = TimeSpan.FromSeconds(fadeCue); active.Volume = 0; active.Play(); Seek.Maximum = active.NaturalDuration.TimeSpan.TotalSeconds;
                UpdateCurrent(); time = fadeCue;
                if (preferences.OnlineLyrics && Current is { Lyrics.Length: 0 } nextSong) _ = Lookup(nextSong);
            }
        }
        int at = lines.FindLastIndex(line => line.Time <= time);
        if (at != highlighted) {
            int previous = highlighted;
            highlighted = at;


            if (previous >= 0 && previous < LyricsLines.Children.Count && LyricsLines.Children[previous] is TextBlock before)
                StyleLine(before, false);
            if (at >= 0 && at < LyricsLines.Children.Count && LyricsLines.Children[at] is TextBlock current) {
                StyleLine(current, true);
                if (page == "Now playing") current.BringIntoView();
            }
        }
        if (at >= 0 && at < LyricsLines.Children.Count && LyricsLines.Children[at] is TextBlock currentLine) {
            double end = at + 1 < lines.Count ? lines[at + 1].Time : Seek.Maximum;
            double fill = Math.Clamp((time - lines[at].Time) / Math.Max(.1, end - lines[at].Time), 0, 1);
            Color accent = ((SolidColorBrush)Application.Current.Resources["AccentBrush"]).Color;
            Color muted = ((SolidColorBrush)Application.Current.Resources["MutedBrush"]).Color;
            currentLine.Foreground = new LinearGradientBrush(new GradientStopCollection { new(accent, Math.Max(0, fill - .02)), new(muted, Math.Min(1, fill + .02)) }, 0);
        }
        if (DateTime.UtcNow - lastSave > TimeSpan.FromSeconds(5)) { SaveSession(); lastSave = DateTime.UtcNow; }
    }

    private void CountListening(double time)
    {
        if (Current is not { } song || !playing) { hearing = false; return; }
        if (!hearing) { hearing = true; if (heard == 0) heardFrom = DateTime.UtcNow; heardMark = time; return; }
        double step = time - heardMark;
        if (step is > 0 and <= 2.5) heard += step;
        heardMark = time;
        if (heard < Listening.Threshold(Seek.Maximum)) return;
        bool completed = ready && time >= Seek.Maximum - 1;
        if (!listeningRecorded || (int)heard - listeningSaved >= 10 || (completed && listeningSaved < (int)heard))
            SaveListening(song, completed);
    }
    private void SaveListening(Song? song = null, bool? completed = null)
    {
        song ??= Current;
        if (song == null || heard < Listening.Threshold(Seek.Maximum)) return;
        int seconds = (int)heard;
        bool done = completed ?? (ready && heardMark >= Seek.Maximum - 1);
        bool first = !listeningRecorded;
        listeningRecorded = true;
        listeningSaved = seconds;
        Safe(() => {
            long at = new DateTimeOffset(heardFrom).ToUnixTimeMilliseconds();
            plays = Listening.Add(repository.Folder, plays, new Play(song.Id, at, seconds, done));
            if (first) {
                moodSignals.Add(new NativeMoodSignal(song.Id, seconds, Math.Max(song.Duration, Seek.Maximum), done, at));
                if (moodSignals.Count > 32) moodSignals.RemoveRange(0, moodSignals.Count - 32);
                Update(song with { PlayCount = song.PlayCount + 1, LastPlayed = DateTimeOffset.UtcNow.ToUnixTimeMilliseconds() });
            }
            if (page == "Remix" || page == "Home") Refresh();
        });
    }
    private ListeningSummary ListeningNow() => Listening.Summarise(plays, tracks, DateTimeOffset.UtcNow.ToUnixTimeMilliseconds());

    private void StyleLine(TextBlock line, bool sung) {
        line.SetResourceReference(TextBlock.ForegroundProperty, sung ? "AccentBrush" : "MutedBrush");
        line.FontWeight = sung ? FontWeights.Bold : FontWeights.Normal;
        line.Opacity = sung ? 1 : .62;
    }
    private static string Clock(double seconds) { if (!double.IsFinite(seconds) || seconds < 0) seconds = 0; return $"{(int)seconds / 60}:{(int)seconds % 60:00}"; }
    private void UpdatePlaybackLabels()
    {
        ShuffleButton.IsEnabled = RepeatButton.IsEnabled = FavoriteButton.IsEnabled = Current != null;
        Iconography.Set(NowToggle, playing ? "pause" : "play", 22);
        Iconography.Set(MiniToggle, playing ? "pause" : "play", 18);
        NowToggle.ToolTip = MiniToggle.ToolTip = Localization.T(playing ? "Pause" : "Play");
        System.Windows.Automation.AutomationProperties.SetName(NowToggle, Localization.T(playing ? "Pause" : "Play"));
        System.Windows.Automation.AutomationProperties.SetName(MiniToggle, Localization.T(playing ? "Pause" : "Play"));
        UpdateScreenWakeLock(playing && Current != null);
    }
    private void UpdateCurrent()
    {
        if (Current == null) return;
        var trackChanged = !Equals(MiniTitle.Tag, Current.Id);
        MiniTitle.Tag = Current.Id;
        MiniTitle.Text = NowTitle.Text = Current.Title; MiniArtist.Text = Current.Artist; NowArtist.Content = Current.Artist; NowHint.Visibility = Visibility.Collapsed;
        System.Windows.Automation.AutomationProperties.SetName(NowArtist, Localization.T("Open artist {artist}", new Dictionary<string, string> { ["artist"] = Current.Artist }));
        MiniTitle.ToolTip = NowTitle.ToolTip = Current.Title; MiniArtist.ToolTip = Current.Artist;
        if (trackChanged) {
            var motion = Motion.Enabled(preferences.Animations);
            Motion.Rise(MiniTitle, motion, 5, 260); Motion.Rise(MiniArtist, motion, 5, 260);
            Motion.Rise(NowTitle, motion, 7, 300); Motion.Fade(NowArtist, motion, 0.35, 300);
        }
        NowArt.Background = ArtworkBrush(Current.Artwork); ArtPlaceholder.Visibility = Current.Artwork == null ? Visibility.Visible : Visibility.Collapsed;
        MiniArt.Background = ArtworkBrush(Current.Artwork);
        if (nowGlowCacheKey != Current.Id) { nowGlowBrush = SleeveGlowBrush(Current.Id); nowGlowCacheKey = Current.Id; }
        if (NowGlow != null) NowGlow.Background = nowGlowBrush;


        if (artShown != Current.Id) { Motion.Settle(NowArt, Motion.Enabled(preferences.Animations)); artShown = Current.Id; }
        if (MiniArt.Child is TextBlock note) note.Visibility = Current.Artwork == null ? Visibility.Visible : Visibility.Collapsed;
        FavoriteButton.ToolTip = Localization.T(Current.Favorite ? "Unfavorite current track" : "Favorite current track");
        System.Windows.Automation.AutomationProperties.SetName(FavoriteButton, FavoriteButton.ToolTip.ToString());
        if (Current.Favorite) FavoriteButton.SetResourceReference(Control.ForegroundProperty, "AccentBrush");
        else FavoriteButton.ClearValue(Control.ForegroundProperty);
        UpdatePlaybackLabels(); RenderLyrics();
    }
    private ImageBrush? LoadImage(string? path) { try { if (path == null || !File.Exists(path)) return null; var image = new BitmapImage(); image.BeginInit(); image.CacheOption = BitmapCacheOption.OnLoad; image.DecodePixelWidth = 600; image.UriSource = Library.SafeFileUri(path); image.EndInit(); image.Freeze(); return new ImageBrush(image) { Stretch = Stretch.UniformToFill }; } catch { return null; } }
    private Brush ArtworkBrush(string? path) => LoadImage(path) ?? (Brush)Application.Current.Resources["TonalBrush"];
    private void PlayerShortcut(object sender, KeyEventArgs e)
    {
        NoteInteraction();
        if (e.Handled) return;
        if (page != "Now playing" || !ready || Keyboard.Modifiers != ModifierKeys.None || e.IsRepeat) return;
        if (e.OriginalSource is TextBox or System.Windows.Controls.Primitives.ButtonBase or System.Windows.Controls.Primitives.RangeBase) return;
        switch (e.Key)
        {
            case Key.Space: ToggleClick(this, new RoutedEventArgs()); break;
            case Key.Left: active.Position = TimeSpan.FromSeconds(Math.Max(0, active.Position.TotalSeconds - 5)); break;
            case Key.Right: active.Position = TimeSpan.FromSeconds(Math.Min(Seek.Maximum, active.Position.TotalSeconds + 5)); break;
            case Key.Up: Volume.Value = Math.Min(1, Volume.Value + .05); break;
            case Key.Down: Volume.Value = Math.Max(0, Volume.Value - .05); break;
            case Key.M: SoundClick(SoundButton, new RoutedEventArgs()); break;
            default: return;
        }
        e.Handled = true;
    }

    private void ToggleClick(object sender, RoutedEventArgs e) { if (!ready) return; CancelFade(); if (playing) { SaveListening(); hearing = false; active.Pause(); } else { if (active.Position.TotalSeconds >= Seek.Maximum - .1) active.Position = TimeSpan.Zero; active.Play(); PrepareNext(); } playing = !playing; UpdatePlaybackLabels(); }
    // Media keys must be idempotent, not toggles: PLAY while playing stays playing.
    private void MediaPlay() { NoteInteraction(); if (!playing) ToggleClick(this, new RoutedEventArgs()); }
    private void MediaPause() { NoteInteraction(); if (playing) ToggleClick(this, new RoutedEventArgs()); }
    private void MediaToggle() { NoteInteraction(); ToggleClick(this, new RoutedEventArgs()); }
    private void MediaStop() { NoteInteraction(); MediaPause(); }
    private void MediaNext() { NoteInteraction(); NextClick(this, new RoutedEventArgs()); }
    private void MediaPrevious() { NoteInteraction(); PreviousClick(this, new RoutedEventArgs()); }
    // The compact bar in the browser names the hand-off while the Mix fades; same cue here.
    private bool mixCueShowing;
    private void UpdateMixCue()
    {
        bool cue = outgoing != null;
        if (cue == mixCueShowing) return;
        mixCueShowing = cue;
        if (cue) {
            MiniArtist.Text = Localization.T("Mixing");
            MiniArtist.SetResourceReference(TextBlock.ForegroundProperty, "AccentBrush");
            NowHint.Text = Localization.T("Mixing");
            NowHint.Visibility = Visibility.Visible;
            return;
        }
        if (Current is Song current) {
            MiniArtist.Text = current.Artist;
            MiniArtist.SetResourceReference(TextBlock.ForegroundProperty, "MutedBrush");
            NowHint.Text = Localization.T("Choose a song from your library.");
            NowHint.Visibility = Visibility.Collapsed;
        }
    }
    private void Advance(bool ended = false)
    {
        if (ended && (repeat == "one" || (repeat == "all" && queue.Count == 1))) {
            SaveListening();
            heard = 0; hearing = false; listeningRecorded = false; listeningSaved = 0;
            CancelFade();
            var deck = active;
            deck.Position = TimeSpan.Zero;
            deck.Volume = 0;
            deck.Play();
            var started = System.Diagnostics.Stopwatch.StartNew();
            var attack = new DispatcherTimer { Interval = TimeSpan.FromMilliseconds(16) };
            repeatAttack = attack;
            attack.Tick += (_, _) => {
                if (active != deck || !playing) { attack.Stop(); return; }
                var progress = Math.Clamp(started.Elapsed.TotalSeconds / .22, 0, 1);
                deck.Volume = volume * progress;
                if (progress >= 1) { attack.Stop(); repeatAttack = null; }
            };
            attack.Start();
            return;
        }
        if (index + 1 < queue.Count) Play(index + 1);
        else if (repeat == "all" && queue.Count > 0) Play(0);
        else if (preferences.Autoplay && Current != null && tracks.Any(s => s.Id != Current.Id)) {
            var recentSignals = plays.TakeLast(32)
                .Select(p => new NativeMoodSignal(p.SongId, p.Seconds, tracks.Find(t => t.Id == p.SongId)?.Duration ?? 0, p.Completed, p.At))
                .Concat(moodSignals)
                .ToList();
            var next = NativeMood.PickAutoplayNext(tracks, Current, queue.Select(s => s.Id), recentSignals);
            if (next != null) {
                queue.RemoveAll(s => s.Id == next.Id);
                queue.Add(next);
                Play(queue.Count - 1);
            }
        } else { active.Pause(); playing = false; CancelFade(); UpdatePlaybackLabels(); }
    }
    private void NextClick(object sender, RoutedEventArgs e) => Advance();
    private void PreviousClick(object sender, RoutedEventArgs e) { if (!ready) return; CancelFade(); if (active.Position.TotalSeconds > 3 || index == 0) active.Position = TimeSpan.Zero; else if (index > 0) Play(index - 1); }
    private void SeekReleased(object sender, MouseButtonEventArgs e) => SeekToSlider();
    private void SeekKey(object sender, KeyEventArgs e) => SeekToSlider();
    // WPF track clicks page by LargeChange (1), never to the point clicked, and the volume
    // bars span 0..1, so one click jumped the whole range. Set the value from the click
    // point instead; thumb drags still flow through untouched.
    // The compact bar in the browser seeks to the point tapped; the dock line does the same.
    private void MiniProgressSeek(object sender, MouseButtonEventArgs e)
    {
        if (!ready) return;
        double width = MiniProgressTrack.ActualWidth;
        if (width <= 0 || Seek.Maximum <= 0) return;
        double fraction = Math.Clamp(e.GetPosition(MiniProgressTrack).X / width, 0, 1);
        CancelFade();
        active.Position = TimeSpan.FromSeconds(fraction * Seek.Maximum);
    }
    private void SliderTrackClick(object sender, MouseButtonEventArgs e)
    {
        if (sender is not Slider slider || slider.ActualWidth <= 0 || slider.ActualHeight <= 0) return;
        DependencyObject? node = e.OriginalSource as DependencyObject;
        while (node != null && !ReferenceEquals(node, slider))
        {
            if (node is System.Windows.Controls.Primitives.Thumb) return;
            if (node is System.Windows.Controls.Primitives.RepeatButton) break;
            node = VisualTreeHelper.GetParent(node);
        }
        if (node == null) return;
        double fraction = Math.Clamp(e.GetPosition(slider).X / slider.ActualWidth, 0, 1);
        slider.Value = slider.Minimum + fraction * (slider.Maximum - slider.Minimum);
        e.Handled = true;
    }
    private void SeekToSlider() { if (!ready) return; CancelFade(); active.Position = TimeSpan.FromSeconds(Seek.Value); }
    private void UpdateSoundButtons()
    {
        foreach (var button in new[] { SoundButton, NowSoundButton }) {
            Iconography.Set(button, volume > 0 ? "volume" : "mute", 20);
            button.ToolTip = Localization.T(volume > 0 ? "Mute" : "Unmute");
            System.Windows.Automation.AutomationProperties.SetName(button, button.ToolTip.ToString());
        }
        Volume.ToolTip = NowVolume.ToolTip = Localization.T("Volume");
        System.Windows.Automation.AutomationProperties.SetName(Volume, Localization.T("Volume"));
        System.Windows.Automation.AutomationProperties.SetName(NowVolume, Localization.T("Volume"));
    }
    private void SoundClick(object sender, RoutedEventArgs e)
    {
        if (volume > 0) { beforeMute = volume; Volume.Value = 0; }
        else Volume.Value = Math.Clamp(beforeMute, .01, 1);
        if (sender is Button button) Motion.IconAction(button, Motion.Enabled(preferences.Animations), "volume");
    }
    private void VolumeChanged(object sender, RoutedPropertyChangedEventArgs<double> e)
    {
        if (!initialized || syncingVolume || !double.IsFinite(e.NewValue)) return;
        bool changedMute = (volume == 0) != (e.NewValue == 0);
        if (volume > 0 && e.NewValue == 0) beforeMute = volume;
        volume = Math.Clamp(e.NewValue, 0, 1);
        syncingVolume = true;
        try {
            if (Volume.Value != volume) Volume.Value = volume;
            if (NowVolume.Value != volume) NowVolume.Value = volume;
        } finally { syncingVolume = false; }
        preferences = preferences with { Volume = volume }; preferencesDirty = true;
        if (outgoing == null) active.Volume = volume;
        if (changedMute) UpdateSoundButtons();
        if (Environment.TickCount64 - lastVolumeFeedback > 120) {
            lastVolumeFeedback = Environment.TickCount64;
            Motion.IconAction(SoundButton, Motion.Enabled(preferences.Animations), "volume");
            Motion.IconAction(NowSoundButton, Motion.Enabled(preferences.Animations), "volume");
        }
    }
    private void FavoriteClick(object sender, RoutedEventArgs e) { if (Current != null) Safe(() => Update(Current with { Favorite = !Current.Favorite })); Motion.IconAction(FavoriteButton, Motion.Enabled(preferences.Animations), "favorite"); }
    private void ShuffleClick(object sender, RoutedEventArgs e) { if (Current == null) return; var id = Current.Id; queue = new[] { Current }.Concat(queue.Where(s => s.Id != id).OrderBy(_ => Random.Shared.Next())).ToList(); index = 0; CancelFade(); PrepareNext(); Motion.IconAction(ShuffleButton, Motion.Enabled(preferences.Animations), "shuffle"); Notify(Localization.T("Upcoming songs shuffled.")); }
    private void RepeatClick(object sender, RoutedEventArgs e) { repeat = repeat == "off" ? "all" : repeat == "all" ? "one" : "off"; UpdateRepeat(); Motion.IconAction(RepeatButton, Motion.Enabled(preferences.Animations), "repeat"); PrepareNext(); }

    private void UpdateRepeat()
    {
        RepeatButton.ToolTip = Localization.T("Repeat: " + repeat);
        System.Windows.Automation.AutomationProperties.SetName(RepeatButton, RepeatButton.ToolTip.ToString());
        var icon = Iconography.Draw("repeat", 20);
        if (repeat == "one") {
            var stack = new Grid();
            stack.Children.Add(icon);
            stack.Children.Add(new TextBlock { Text = "1", FontSize = 9, FontWeight = FontWeights.Bold, HorizontalAlignment = HorizontalAlignment.Center, VerticalAlignment = VerticalAlignment.Center, Foreground = (Brush)Application.Current.Resources["InkBrush"] });
            RepeatButton.Content = stack;
        } else RepeatButton.Content = icon;
        if (repeat == "off") RepeatButton.ClearValue(Control.ForegroundProperty);
        else RepeatButton.SetResourceReference(Control.ForegroundProperty, "AccentBrush");
    }
    private void NowClick(object sender, RoutedEventArgs e) { if (Current != null) ShowPage("Now playing"); }
    private void CollapseClick(object sender, RoutedEventArgs e) => CollapsePlayer(Motion.Enabled(preferences.Animations));
    private void CollapsePlayer(bool enabled)
    {
        var version = ++navigationVersion;
        var destination = previousPage;
        Motion.CollapseToMini(NowView, enabled, () => {
            if (navigationVersion == version && page == "Now playing") ShowPage(destination);
        });
    }
    private void NowArtistClick(object sender, RoutedEventArgs e) { if (Current != null) ShowPage("Artists", Current.Artist); }
    private void LyricsToggleClick(object sender, RoutedEventArgs e) { lyricsVisible = !lyricsVisible; SetLyricsVisibility(); }
    private void SetLyricsVisibility() { bool show = lyricsVisible && Current?.Lyrics.Length > 0; LyricsScroll.Visibility = show ? Visibility.Visible : Visibility.Collapsed; LyricsWidth.Width = new GridLength(show ? 1 : 0, GridUnitType.Star); if (show) LyricsButton.SetResourceReference(Control.ForegroundProperty, "AccentBrush"); else LyricsButton.ClearValue(Control.ForegroundProperty); }
    private void ArtHostChanged(object sender, SizeChangedEventArgs e) { double side = Math.Max(64, Math.Min(e.NewSize.Width, e.NewSize.Height - 100)); NowArt.Width = NowArt.Height = side; }
    private void Update(Song song)
    {
        var updated = tracks.Select(item => item.Id == song.Id ? song : item).ToList(); repository.Save(updated); tracks = updated;
        queue = queue.Select(item => item.Id == song.Id ? song : item).ToList();
        ApplyFixGains();
        Refresh(); if (Current?.Id == song.Id) UpdateCurrent();
    }

    private readonly HashSet<string> fixVolumeFailures = new();
    private int fixVolumeScanActive;
    private TextBlock? fixVolumeStatus, fixVolumeCounts, fixVolumeNote;

    private double FixVolumeGain(Song? song)
    {
        if (!preferences.FixVolume || song?.VolumeFix is not { } fix) return 1;
        return Math.Clamp(fix.Gain, 0.01, 8);
    }

    private IReadOnlyList<VolumeFixSection>? FixVolumeSections(Song? song)
    {
        if (!preferences.FixVolume || song?.VolumeFix is not { } fix) return null;
        return fix.Sections;
    }


    // Re-applies the fix-volume gain on the decks that are loaded right now.
    private void ApplyFixGains()
    {
        foreach (var deck in new[] { active, spare, outgoing })
        {
            if (deck == null) continue;
            var tagged = tracks.Find(t => t.Id == deck.Tag as string);
            deck.ApplyFixVolume(FixVolumeGain(tagged), FixVolumeSections(tagged));
        }
    }

    private void UpdateFixVolumeLabel()
    {
        if (fixVolumeStatus == null) return;
        var local = tracks.Where(VolumeFixer.Eligible).ToList();
        int ready = local.Count(t => t.VolumeFix != null);
        int adjusted = local.Count(t => t.VolumeFix is { Applied: true });
        int untouched = ready - adjusted;
        int skipped = local.Count(t => t.VolumeFix == null && fixVolumeFailures.Contains(t.Id));
        bool working = fixVolumeScanActive == 1;
        fixVolumeStatus.Text = working
            ? Localization.T("Balancing your library…")
            : local.Count == 0
                ? Localization.T("Add local music to balance its volume.")
                : Localization.T("Library volume ready");
        if (fixVolumeCounts != null)
        {
            fixVolumeCounts.Text = ready > 0
                ? Localization.T("{adjusted} adjusted · {untouched} already balanced", new Dictionary<string, string> { ["adjusted"] = adjusted.ToString(), ["untouched"] = untouched.ToString() })
                : $"{ready} / {local.Count}";
            fixVolumeCounts.Visibility = ready > 0 ? Visibility.Visible : Visibility.Collapsed;
        }
        if (fixVolumeNote != null)
        {
            fixVolumeNote.Text = Localization.T("Some recordings could not be measured and keep their original level.");
            fixVolumeNote.Visibility = skipped > 0 ? Visibility.Visible : Visibility.Collapsed;
        }
    }

    // Balances unmeasured local recordings one at a time in the background.
    private async void ScanFixVolume()
    {
        if (Interlocked.Exchange(ref fixVolumeScanActive, 1) == 1) return;
        try
        {
            while (preferences.FixVolume)
            {
                Song? pending = null;
                foreach (var track in tracks)
                {
                    // Re-measure fixes stored by older analysis versions so the library
                    // converges on the current per-section algorithm.
                    bool staleFix = track.VolumeFix != null && track.VolumeFix.AlgorithmVersion < VolumeAnalysis.VolumeFixVersion;
                    if ((track.VolumeFix == null || staleFix) && !fixVolumeFailures.Contains(track.Id) && VolumeFixer.Eligible(track)) { pending = track; break; }
                }
                if (pending == null) break;
                var fix = await Task.Run(() => VolumeFixer.AnalyzeFile(pending.Path));
                if (fix == null) { fixVolumeFailures.Add(pending.Id); UpdateFixVolumeLabel(); continue; }
                var latest = tracks.Find(t => t.Id == pending.Id);
                if (latest != null && (latest.VolumeFix == null || latest.VolumeFix.AlgorithmVersion < VolumeAnalysis.VolumeFixVersion)) Update(latest with { VolumeFix = fix });
                UpdateFixVolumeLabel();
            }
        }
        catch (Exception error) { Notify(error.Message); }
        finally { Interlocked.Exchange(ref fixVolumeScanActive, 0); UpdateFixVolumeLabel(); }
    }

    private async void AnalyzeFixVolume(Song song)
    {
        try
        {
            var target = tracks.Find(t => t.Id == song.Id) ?? song;
            var fix = await Task.Run(() => VolumeFixer.AnalyzeFile(target.Path));
            if (fix == null) { Notify(Localization.T("Volume could not be adjusted.")); return; }
            fixVolumeFailures.Remove(target.Id);
            Update(target with { VolumeFix = fix });
            Notify(Localization.T("Volume adjusted"));
        }
        catch (Exception error) { Notify(error.Message); }
    }
    private async Task Lookup(Song song)
    {
        if (lookingUp) return; lookingUp = true;
        try { string text = await client.Find(song); var latest = tracks.Find(s => s.Id == song.Id);
            if (latest != null && latest.Title == song.Title && latest.Artist == song.Artist && latest.Lyrics.Length == 0) Update(latest with { Lyrics = text, CheckedAt = DateTimeOffset.UtcNow.ToUnixTimeMilliseconds() });
            Notify(Localization.T(text.Length == 0 ? "No matching lyrics." : "Lyrics saved for offline listening."));
        } catch (Exception error) { Notify(error.Message); } finally { lookingUp = false; }
    }
    private void RenderLyrics()
    {
        LyricsLines.Children.Clear(); lines = LyricsClient.Parse(Current?.Lyrics ?? ""); highlighted = -2; SetLyricsVisibility();
        if (lines.Count == 0) { if (!string.IsNullOrWhiteSpace(Current?.Lyrics)) LyricsLines.Children.Add(Label(Current.Lyrics, 24)); return; }
        foreach (var line in lines) {
            var text = Label(line.Text, 26); text.Margin = new Thickness(0, 14, 0, 14); text.Cursor = Cursors.Hand; text.Opacity = .62;
            text.MouseLeftButtonUp += (_, _) => { if (ready) { CancelFade(); active.Position = TimeSpan.FromSeconds(line.Time); } };
            LyricsLines.Children.Add(text);
        }
    }
    private void SaveSession() => Safe(() => {
        if (Current != null && ready) NativeCollections.Save(repository.Folder, "session.json", new ListeningSession(queue.Select(s => s.Id).ToList(), Current.Id, active.Position.TotalSeconds));
        if (preferencesDirty) { repository.SavePreferences(preferences); preferencesDirty = false; }
    });
    private void WindowKey(object sender, KeyEventArgs e) { NoteInteraction(); if (e.OriginalSource is TextBox or System.Windows.Controls.Primitives.ButtonBase or System.Windows.Controls.Primitives.RangeBase) return; if (e.Key == Key.Space && Keyboard.Modifiers == ModifierKeys.None) { ToggleClick(this, e); e.Handled = true; } else if (e.Key == Key.F && Keyboard.Modifiers == ModifierKeys.Control) { ShowPage("Search"); searchBox?.Focus(); e.Handled = true; } }
    private void ShowImportReport(ImportReport report)
    {
        var window = Dialog(Localization.T(report.Cancelled ? "Import stopped" : "Import finished"), height: 560);
        var panel = new StackPanel { Margin = new Thickness(22) };
        var scroll = new ScrollViewer { Content = panel, VerticalScrollBarVisibility = ScrollBarVisibility.Auto };
        window.Content = scroll;

        string headline = report.Cancelled
            ? Localization.T("You stopped the import. The songs already added are kept.")
            : report.Added.Count > 0
                ? Localization.T("These songs are in your library now.")
                : Localization.T("Nothing was imported.");
        panel.Children.Add(Label(headline, 16));

        var statsLabel = Label(
            $"{Localization.T("Songs added")}: {report.Added.Count}   •   " +
            $"{Localization.T("Already in your library")}: {report.Duplicates}   •   " +
            $"{Localization.T("Not imported")}: {report.Failed.Count}",
            15);
        statsLabel.Margin = new Thickness(0, 12, 0, 0);
        panel.Children.Add(statsLabel);

        var sizeLabel = Label($"{Localization.T("Added audio")}: {FormatBytes(report.AddedBytes)}", 13);
        sizeLabel.Margin = new Thickness(0, 6, 0, 0);
        sizeLabel.Opacity = 0.75;
        panel.Children.Add(sizeLabel);

        long audioFootprint = 0;
        foreach (var song in tracks)
        {
            if (string.IsNullOrWhiteSpace(song.Path) || !File.Exists(song.Path)) continue;
            try { audioFootprint += new FileInfo(song.Path).Length; } catch { }
        }
        var libraryLabel = Label($"{Localization.T("Your library audio: {size}", new Dictionary<string, string> { ["size"] = FormatBytes(audioFootprint) })}", 13);
        libraryLabel.Margin = new Thickness(0, 4, 0, 0);
        libraryLabel.Opacity = 0.75;
        panel.Children.Add(libraryLabel);

        if (report.Added.Count > 0)
        {
            var heading = Label(Localization.T("Songs added"), 13);
            heading.FontWeight = FontWeights.SemiBold;
            heading.Margin = new Thickness(0, 18, 0, 6);
            panel.Children.Add(heading);
            foreach (var song in report.Added)
            {
                var line = Label($"{song.Title} - {song.Artist}", 13);
                line.TextTrimming = TextTrimming.CharacterEllipsis;
                panel.Children.Add(line);
            }
        }

        if (report.Failed.Count > 0)
        {
            var heading = Label(Localization.T("Not imported"), 13);
            heading.FontWeight = FontWeights.SemiBold;
            heading.Margin = new Thickness(0, 18, 0, 6);
            panel.Children.Add(heading);
            foreach (var failure in report.Failed)
            {
                string reason = failure.Reason switch
                {
                    "too-large" => Localization.T("Files larger than 200 MB cannot be imported"),
                    "empty" => Localization.T("The file is empty"),
                    "legacy" => Localization.T("In a format Wave no longer imports"),
                    _ => Localization.T("The file could not be read"),
                };
                var line = new TextBlock { FontSize = 13, TextWrapping = TextWrapping.Wrap, Margin = new Thickness(0, 2, 0, 2) };
                line.Inlines.Add(new Bold(new Run(failure.FileName)));
                line.Inlines.Add(new Run($" - {reason}"));
                panel.Children.Add(line);
            }
        }

        var actions = new StackPanel { Orientation = Orientation.Horizontal, HorizontalAlignment = HorizontalAlignment.Right, Margin = new Thickness(0, 18, 0, 0) };
        importRetryPaths = report.RetryablePaths;
        if (importRetryPaths.Count > 0)
        {
            var retry = new Button { Content = Localization.T("Try the failed files again"), Margin = new Thickness(0, 0, 10, 0), MinHeight = 40, Padding = new Thickness(14, 0, 14, 0) };
            retry.Click += (_, _) => { window.Close(); if (importRetryPaths is { Count: > 0 } paths) _ = ImportPaths(paths); };
            actions.Children.Add(retry);
        }
        var close = new Button { Content = Localization.T("Done"), MinWidth = 120, MinHeight = 40, Padding = new Thickness(14, 0, 14, 0), IsDefault = true };
        close.Click += (_, _) => window.Close();
        actions.Children.Add(close);
        panel.Children.Add(actions);
        window.ShowDialog();
    }

    private static string FormatBytes(long bytes)
    {
        if (bytes <= 0) return "0 MB";
        string[] units = ["B", "KB", "MB", "GB", "TB"];
        double size = bytes;
        int unit = 0;
        while (size >= 1024 && unit < units.Length - 1) { size /= 1024; unit++; }
        return unit <= 1 ? $"{size:0} {units[unit]}" : $"{size:0.0} {units[unit]}";
    }

    private void ClosingWindow(object? sender, System.ComponentModel.CancelEventArgs e) { UpdateScreenWakeLock(false); SaveSession(); UnlinkDevices(); timer.Stop(); sleepTick.Stop(); active.Close(); spare?.Close(); outgoing?.Close(); WaveDeck.DisposeEngine(); client.Dispose(); }
}
