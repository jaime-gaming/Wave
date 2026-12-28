using System.Diagnostics;
using System.IO;
using System.Reflection;
using System.Windows;
using System.Windows.Controls;
using System.Windows.Media;
using System.Windows.Media.Animation;
using System.Windows.Media.Imaging;
using Microsoft.Win32;
namespace Wave.Windows;

public partial class MainWindow
{
    private ProgressBar backupProgress = null!;
    private TextBlock backupStatus = null!;
    private bool backupBusy;
    private void ApplyTheme()
    {
        App.ApplyBrushes(preferences.Theme == "light");

        Background = (Brush)Application.Current.Resources["BackgroundBrush"];
        Foreground = (Brush)Application.Current.Resources["InkBrush"];


        if (Content is Panel root) root.Background = Background;
        FontSize = preferences.LargerText ? 18 : 15;
    }
    private void RenderSettings(string? section = null)
    {
        Heading.Text = Localization.T(section ?? "Settings");
        Summary.Visibility = section == null ? Visibility.Visible : Visibility.Collapsed;
        SettingsBody.Children.Clear();
        sleepStatus = null;
        fixVolumeStatus = null; fixVolumeCounts = null; fixVolumeNote = null;
        Motion.Slide(SettingsBody, Motion.Enabled(preferences.Animations), section == null ? -1 : 1);
        if (section == null) {
            linkSection = null;
            var back = new Button { Style = (Style)FindResource("TextButton"), Foreground = (Brush)Application.Current.Resources["MutedBrush"], Margin = new Thickness(2, 4, 2, 14) };
            back.Content = Iconography.With("chevron-left", Localization.T("Back"), 16, 6);
            back.Click += (_, _) => Safe(() => ShowPage(previousPage));
            SettingsBody.Children.Add(back);
            var settingsGroups = new (string Group, (string Title, string Detail, string Icon)[] Items)[]
            {
                ("App settings", new[] { ("Appearance", "Theme, larger text and motion", "sliders-horizontal"), ("Playback", "Mix and local Autoplay", "play"), ("Lyrics", "Optional automatic lyric search", "lyrics"), ("About", "Version, source and privacy", "info") }),
                ("Your music and files", new[] { ("Library", "Song information and cover editing", "library"), ("Storage", "Your original local files", "hard-drive") }),
                ("Privacy and devices", new[] { ("Privacy", "Online lyrics and documentation", "shield-check"), ("Devices", "Link devices and lend songs on request", "smartphone"), ("Backup", "Export and restore your Wave backup", "save") }),
            };
            foreach (var (groupTitle, items) in settingsGroups) {
                var group = new TextBlock { Text = Localization.T(groupTitle).ToUpperInvariant(), FontSize = 11, FontWeight = FontWeights.Bold, Opacity = 0.85, Margin = new Thickness(6, 12, 2, 8) };
                group.SetResourceReference(TextBlock.ForegroundProperty, "MutedBrush");
                SettingsBody.Children.Add(group);
                foreach (var (title, detail, icon) in items) {
                    var row = new Grid { Margin = new Thickness(0) };
                    row.ColumnDefinitions.Add(new ColumnDefinition { Width = GridLength.Auto });
                    row.ColumnDefinitions.Add(new ColumnDefinition { Width = new GridLength(1, GridUnitType.Star) });
                    row.ColumnDefinitions.Add(new ColumnDefinition { Width = GridLength.Auto });
                    var glyph = Iconography.Draw(icon, 20, 1.7, (Brush)Application.Current.Resources["AccentBrush"]);
                    glyph.VerticalAlignment = VerticalAlignment.Center;
                    glyph.Margin = new Thickness(2, 0, 16, 0);
                    row.Children.Add(glyph);
                    var words = new StackPanel { VerticalAlignment = VerticalAlignment.Center };
                    words.Children.Add(Label(Localization.T(title), 17));
                    var sub = Label(Localization.T(detail), 13);
                    sub.SetResourceReference(TextBlock.ForegroundProperty, "MutedBrush");
                    sub.Margin = new Thickness(2, 0, 2, 0);
                    words.Children.Add(sub);
                    Grid.SetColumn(words, 1);
                    row.Children.Add(words);
                    var chevron = Iconography.Draw("chevron-right", 17, 1.7, (Brush)Application.Current.Resources["MutedBrush"]);
                    Grid.SetColumn(chevron, 2);
                    row.Children.Add(chevron);
                    var button = new Button { Content = row, HorizontalContentAlignment = HorizontalAlignment.Stretch, Background = (Brush)Application.Current.Resources["TonalSoftBrush"], Padding = new Thickness(16, 10, 16, 10), Margin = new Thickness(0, 3, 0, 3), ToolTip = Localization.T(title) };
                    button.Click += (_, _) => Safe(() => RenderSettings(title));
                    SettingsBody.Children.Add(button);
                }
            }
            return;
        }
        var backToAll = new Button { Style = (Style)FindResource("TextButton"), Foreground = (Brush)Application.Current.Resources["MutedBrush"], Margin = new Thickness(2, 4, 2, 10), Tag = "settings-back" };
        backToAll.Content = Iconography.With("chevron-left", Localization.T("Back to settings"), 16, 6);
        backToAll.Click += (_, _) => { linkSection = null; Safe(() => RenderSettings()); };
        SettingsBody.Children.Add(backToAll);
        if (section == "Devices") { linkSection = "Devices"; RenderDevices(); return; }
        if (section == "Backup") { RenderBackup(); return; }
        linkSection = null;
        void Toggle(string text, bool value, Action<bool> changed) {
            bool state = value;
            bool dragging = false;
            bool moved = false;
            double startX = 0;
            double progress = state ? 1.0 : 0.0;
            const double travel = 22.0;

            var row = new Grid { Cursor = System.Windows.Input.Cursors.Hand };
            row.ColumnDefinitions.Add(new ColumnDefinition { Width = new GridLength(1, GridUnitType.Star) });
            row.ColumnDefinitions.Add(new ColumnDefinition { Width = GridLength.Auto });

            var caption = new TextBlock { Text = text, FontSize = 15, VerticalAlignment = VerticalAlignment.Center, TextWrapping = TextWrapping.Wrap };
            row.Children.Add(caption);

            var thumbShift = new TranslateTransform(state ? travel : 0, 0);
            var thumb = new Border {
                Width = 22, Height = 22, CornerRadius = new CornerRadius(11),
                HorizontalAlignment = HorizontalAlignment.Left,
                VerticalAlignment = VerticalAlignment.Center,
                RenderTransform = thumbShift,
            };
            var track = new Border {
                Width = 54, Height = 32, CornerRadius = new CornerRadius(16),
                Padding = new Thickness(5, 0, 5, 0),
                BorderThickness = new Thickness(1.5),
                Child = thumb,
                Cursor = System.Windows.Input.Cursors.Hand,
                VerticalAlignment = VerticalAlignment.Center,
                Margin = new Thickness(14, 0, 0, 0),
                ToolTip = text,
            };
            System.Windows.Automation.AutomationProperties.SetName(track, text);

            void Paint(double p, bool moveThumb = true) {
                bool on = p >= 0.5;
                track.Background = (Brush)Application.Current.Resources[on ? "AccentBrush" : "TonalBrush"];
                track.BorderBrush = (Brush)Application.Current.Resources[on ? "AccentBrush" : "MutedBrush"];
                thumb.Background = (Brush)Application.Current.Resources[on ? "OnAccentBrush" : "MutedBrush"];
                if (moveThumb) thumbShift.X = Math.Clamp(p, 0, 1) * travel;
            }
            void Commit(bool next) {
                if (next == state) { Paint(state ? 1.0 : 0.0); return; }
                state = next;
                progress = state ? 1.0 : 0.0;
                Paint(progress, moveThumb: false);
                double from = thumbShift.X;
                double to = progress * travel;
                if (Motion.Enabled(preferences.Animations)) {
                    var slide = new System.Windows.Media.Animation.DoubleAnimation(from, to, TimeSpan.FromMilliseconds(190))
                    {
                        EasingFunction = new CubicEase { EasingMode = EasingMode.EaseOut },
                    };
                    thumbShift.BeginAnimation(TranslateTransform.XProperty, slide);
                } else {
                    thumbShift.BeginAnimation(TranslateTransform.XProperty, null);
                    thumbShift.X = to;
                }
                changed(state);
                preferencesDirty = true;
                SaveSession();
            }
            Paint(progress);

            track.MouseLeftButtonDown += (_, args) => {
                thumbShift.BeginAnimation(TranslateTransform.XProperty, null);
                dragging = true;
                moved = false;
                startX = args.GetPosition(track).X;
                track.CaptureMouse();
                args.Handled = true;
            };
            track.MouseMove += (_, args) => {
                if (!dragging) return;
                double delta = args.GetPosition(track).X - startX;
                if (Math.Abs(delta) >= 3) moved = true;
                if (!moved) return;
                progress = Math.Clamp((state ? 1.0 : 0.0) + delta / travel, 0.0, 1.0);
                Paint(progress);
            };
            track.MouseLeftButtonUp += (_, args) => {
                if (!dragging) return;
                dragging = false;
                track.ReleaseMouseCapture();
                Commit(moved ? progress >= 0.5 : !state);
                moved = false;
                args.Handled = true;
            };
            row.MouseLeftButtonUp += (_, args) => {
                if (args.Handled) return;
                Commit(!state);
            };

            Grid.SetColumn(track, 1);
            row.Children.Add(track);
            SettingsBody.Children.Add(SettingsCard(row, new Thickness(16, 8, 12, 8)));
        }
        switch (section) {
            case "Appearance":
                SettingsBody.Children.Add(SettingsCaption("Theme"));
                var themes = new WrapPanel { Margin = new Thickness(2, 0, 0, 0) };
                foreach (string theme in new[] { "dark", "light" }) themes.Children.Add(ActionButton(Localization.T(theme == "dark" ? "Dark" : "Light"), () => { preferences = preferences with { Theme = theme }; preferencesDirty = true; ApplyTheme(); SaveSession(); }));
                SettingsBody.Children.Add(themes);


                SettingsBody.Children.Add(SettingsCaption("Language"));
                var languages = new WrapPanel { Margin = new Thickness(2, 0, 0, 0) };
                foreach (string option in new[] { "system", "en", "es" }) languages.Children.Add(ActionButton(option == "system" ? Localization.T("System") : option == "en" ? "English" : "Español", () => SetLanguage(option)));
                SettingsBody.Children.Add(languages);
                Toggle(Localization.T("Larger text"), preferences.LargerText, value => { preferences = preferences with { LargerText = value }; ApplyTheme(); });
                Toggle(Localization.T("Animations"), preferences.Animations, value => preferences = preferences with { Animations = value }); break;
            case "Playback":
                Toggle(Localization.T("Mix"), MixEnabled, value => { preferences = preferences with { Mix = value }; CancelFade(); PrepareNext(); });
                SettingsBody.Children.Add(SettingsNote(Localization.T("Automatically choose a short overlap for each pair. Original audio files and pitch stay unchanged.")));
                Toggle(Localization.T("Autoplay"), preferences.Autoplay, value => preferences = preferences with { Autoplay = value });
                SettingsBody.Children.Add(SettingsNote(Localization.T("Continue with another song from your local library when the queue ends.")));
                Toggle(Localization.T("Fix volume"), preferences.FixVolume, value => { preferences = preferences with { FixVolume = value }; ApplyFixGains(); if (value) ScanFixVolume(); else UpdateFixVolumeLabel(); });
                SettingsBody.Children.Add(SettingsNote(Localization.T("Gently raises quiet recordings to a balanced listening level while leaving loud tracks untouched.")));
                fixVolumeStatus = Label(""); SettingsBody.Children.Add(fixVolumeStatus);
                fixVolumeCounts = Label(""); fixVolumeCounts.SetResourceReference(TextBlock.ForegroundProperty, "MutedBrush"); fixVolumeCounts.FontSize = 13; SettingsBody.Children.Add(fixVolumeCounts);
                fixVolumeNote = Label(""); fixVolumeNote.SetResourceReference(TextBlock.ForegroundProperty, "MutedBrush"); fixVolumeNote.FontSize = 13; fixVolumeNote.Visibility = Visibility.Collapsed; SettingsBody.Children.Add(fixVolumeNote);
                SettingsBody.Children.Add(SettingsNote(Localization.T("Applies to local songs, including future imports. Turn it off to hear original levels.")));
                UpdateFixVolumeLabel();
                SettingsBody.Children.Add(SettingsCaption("Sleep timer"));
                sleepStatus = SettingsNote(""); UpdateSleepStatus(); SettingsBody.Children.Add(sleepStatus);
                var sleepButtons = new WrapPanel { Margin = new Thickness(2, 0, 0, 0) };
                foreach (int minutes in new[] { 0, 15, 30, 60 }) {
                    int choice = minutes;
                    sleepButtons.Children.Add(ActionButton(choice == 0 ? Localization.T("Off") : $"{choice} min", () => SetSleepTimer(choice)));
                }
                SettingsBody.Children.Add(sleepButtons); break;
            case "Lyrics":
                Toggle(Localization.T("Automatic lyrics"), preferences.OnlineLyrics, value => preferences = preferences with { OnlineLyrics = value });
                SettingsBody.Children.Add(SettingsNote(Localization.T("Optional LRCLIB lookup sends song metadata and connection IP, never audio. Saved lyrics work offline. Manual search remains available in song options without starting playback."))); break;
            case "Privacy":
                Toggle(Localization.T("Automatic lyrics"), preferences.OnlineLyrics, value => preferences = preferences with { OnlineLyrics = value });
                SettingsBody.Children.Add(SettingsNote(Localization.T("Shares song names to find lyrics; never audio.")));
                SettingsBody.Children.Add(SettingsNote(Localization.T("Manual searches still connect when you choose them.")));
                SettingsBody.Children.Add(ActionButton(Localization.T("Documentation"), () => Process.Start(new ProcessStartInfo("https://wave.jaime-gaming.com/docs/") { UseShellExecute = true }))); break;
            case "Library":
                Toggle(Localization.T("Enable library editing"), preferences.Editor, value => preferences = preferences with { Editor = value });
                SettingsBody.Children.Add(SettingsNote(Localization.T("Edit titles, artists, albums and covers in song options. These changes never rewrite your original audio."))); break;
            case "Storage":
                int linkedCount = tracks.Count(s => s.Linked || !repository.IsManagedCopy(s, preferences));
                int copiedCount = tracks.Count - linkedCount;
                long linkedBytes = 0, copiedBytes = 0;
                foreach (var song in tracks)
                {
                    if (string.IsNullOrWhiteSpace(song.Path) || !File.Exists(song.Path)) continue;
                    try
                    {
                        long length = new FileInfo(song.Path).Length;
                        if (song.Linked || !repository.IsManagedCopy(song, preferences)) linkedBytes += length; else copiedBytes += length;
                    }
                    catch { }
                }
                SettingsBody.Children.Add(SettingsNote(Localization.T("{linked} linked in place · {copied} copied in Wave storage.", new Dictionary<string, string> { ["linked"] = linkedCount.ToString(), ["copied"] = copiedCount.ToString() })));
                SettingsBody.Children.Add(SettingsNote(Localization.T("Wave keeps {copiedSize} inside its storage folder; {linkedSize} stays where your files live.", new Dictionary<string, string> { ["copiedSize"] = FormatBytes(copiedBytes), ["linkedSize"] = FormatBytes(linkedBytes) })));
                Toggle(Localization.T("Copy imported files to storage folder"), preferences.CopyFilesToLibrary, value => { preferences = preferences with { CopyFilesToLibrary = value }; RenderSettings("Storage"); });
                SettingsBody.Children.Add(SettingsNote(Localization.T("Off by default: Wave links files and folders where they live without duplicating them into AppData. Removing a linked song from Wave never deletes your original file.")));
                string activeStorage = repository.ResolveAudioFolder(preferences);
                SettingsBody.Children.Add(SettingsNote(Localization.T("Copy storage folder: {folder}", new Dictionary<string, string> { ["folder"] = activeStorage })));
                var storageActions = new WrapPanel { Margin = new Thickness(2, 0, 0, 0) };
                storageActions.Children.Add(ActionButton(Localization.T("Choose storage folder…"), () => {
                    var picker = new OpenFolderDialog { Title = Localization.T("Choose a storage folder for copied audio"), Multiselect = false };
                    if (picker.ShowDialog() == true) {
                        preferences = preferences with { CustomAudioFolder = picker.FolderName };
                        preferencesDirty = true; SaveSession(); RenderSettings("Storage");
                    }
                }));
                if (!string.IsNullOrWhiteSpace(preferences.CustomAudioFolder))
                    storageActions.Children.Add(ActionButton(Localization.T("Reset to default folder"), () => {
                        preferences = preferences with { CustomAudioFolder = null };
                        preferencesDirty = true; SaveSession(); RenderSettings("Storage");
                    }));
                storageActions.Children.Add(ActionButton(Localization.T("Open local library folder"), () => Process.Start(new ProcessStartInfo(repository.Folder) { UseShellExecute = true })));
                SettingsBody.Children.Add(storageActions);
                var watched = preferences.WatchedFolders ?? [];
                if (watched.Count > 0) {
                    SettingsBody.Children.Add(SettingsCaption("Remembered music folders"));
                    foreach (var folderPath in watched.ToList()) {
                        var path = new TextBlock { Text = folderPath, FontSize = 13, TextWrapping = TextWrapping.Wrap, VerticalAlignment = VerticalAlignment.Center, Margin = new Thickness(0, 0, 12, 0) };
                        path.SetResourceReference(TextBlock.ForegroundProperty, "MutedBrush");
                        var forget = ActionButton(Localization.T("Forget"), () => {
                            var updated = (preferences.WatchedFolders ?? []).Where(f => !string.Equals(f, folderPath, StringComparison.OrdinalIgnoreCase)).ToList();
                            preferences = preferences with { WatchedFolders = updated };
                            preferencesDirty = true; SaveSession(); RenderSettings("Storage");
                        });
                        var row = new Grid();
                        row.ColumnDefinitions.Add(new ColumnDefinition { Width = new GridLength(1, GridUnitType.Star) });
                        row.ColumnDefinitions.Add(new ColumnDefinition { Width = GridLength.Auto });
                        row.Children.Add(path);
                        Grid.SetColumn(forget, 1);
                        forget.Margin = new Thickness(0);
                        row.Children.Add(forget);
                        SettingsBody.Children.Add(SettingsCard(row));
                    }
                    SettingsBody.Children.Add(ActionButton(Localization.T("Rescan folders"), () => _ = RescanWatchedFolders()));
                }
                break;
            case "About":
                var assembly = System.Reflection.Assembly.GetExecutingAssembly();
                var release = assembly.GetName().Version;
                var metadata = assembly.GetCustomAttributes<System.Reflection.AssemblyMetadataAttribute>().ToDictionary(item => item.Key, item => item.Value);
                SettingsBody.Children.Add(SettingsCaption("Version"));
                SettingsBody.Children.Add(new TextBlock { Text = $"Wave {release?.Major}.{release?.Minor}.{release?.Build}", FontSize = 26, FontWeight = FontWeights.Bold, Margin = new Thickness(2, 0, 2, 2) });
                if (metadata.TryGetValue("WaveTechnicalVersion", out var platformVersion) && metadata.TryGetValue("WaveNativeVersion", out var nativeVersion))
                    SettingsBody.Children.Add(SettingsNote($"{platformVersion} · {nativeVersion}"));
                SettingsBody.Children.Add(SettingsNote(Localization.T("Your music. Your collection. No account required.")));
                SettingsBody.Children.Add(ActionButton(Localization.T("Source code"), () => Process.Start(new ProcessStartInfo("https://github.com/jaime-gaming/Wave") { UseShellExecute = true })));
                SettingsBody.Children.Add(ActionButton(Localization.T("Wave on the web · link devices"), () => Process.Start(new ProcessStartInfo("https://wave.jaime-gaming.com/Settings") { UseShellExecute = true })));
                SettingsBody.Children.Add(ActionButton(Localization.T("Wave for Android"), () => Process.Start(new ProcessStartInfo("https://github.com/jaime-gaming/Wave/releases/latest") { UseShellExecute = true })));
                SettingsBody.Children.Add(ActionButton(Localization.T("Documentation"), () => Process.Start(new ProcessStartInfo("https://wave.jaime-gaming.com/docs/") { UseShellExecute = true })));
                SettingsBody.Children.Add(SettingsNote(Localization.T("Use audio and lyrics you may lawfully access. See the repository privacy information."))); break;
        }
    }
    private void EditClick(object sender, RoutedEventArgs e) { if (Current != null) EditSong(Current); }
    private void EditSong(Song song)
    {
        var window = Dialog(Localization.T("Edit song / lyrics"), 660); var root = new DockPanel { Margin = new Thickness(22) }; var fields = new StackPanel();
        var title = new TextBox { Text = song.Title, IsReadOnly = !preferences.Editor, MaxLength = 500 };
        var artist = new TextBox { Text = song.Artist, IsReadOnly = !preferences.Editor, MaxLength = 500 };
        var album = new TextBox { Text = song.Album, IsReadOnly = !preferences.Editor, MaxLength = 500 };
        var lyrics = new TextBox { Text = song.Lyrics, AcceptsReturn = true, TextWrapping = TextWrapping.Wrap, Height = 180, MaxLength = 100000, VerticalScrollBarVisibility = ScrollBarVisibility.Auto };
        foreach (var pair in new[] { ("Title", title), ("Artist", artist), ("Album", album), ("Lyrics / LRC", lyrics) }) { fields.Children.Add(Label(Localization.T(pair.Item1))); fields.Children.Add(pair.Item2); }
        string? artwork = song.Artwork; string? selectedCover = null;
        if (preferences.Editor) fields.Children.Add(ActionButton(Localization.T("Choose cover"), () => { var picker = new OpenFileDialog { Filter = "Images|*.png;*.jpg;*.jpeg" }; if (picker.ShowDialog(window) == true) selectedCover = picker.FileName; }));
        var status = Label(""); fields.Children.Add(status);
        var preview = new TextBox { IsReadOnly = true, AcceptsReturn = true, TextWrapping = TextWrapping.Wrap, Height = 140, VerticalScrollBarVisibility = ScrollBarVisibility.Auto, Visibility = Visibility.Collapsed };
        var use = ActionButton(Localization.T("Use found lyrics"), () => { lyrics.Text = preview.Text; preview.Visibility = Visibility.Collapsed; status.Text = Localization.T("Placed in your draft. Save to keep it."); });
        use.Visibility = Visibility.Collapsed;
        var search = ActionButton(Localization.T("Search online"), () => { });
        var cancellation = new CancellationTokenSource();
        window.Closed += (_, _) => { cancellation.Cancel(); cancellation.Dispose(); };
        search.Click += async (_, _) => {
            search.IsEnabled = false; status.Text = Localization.T("Searching LRCLIB…");
            try {
                string found = await client.Find(song with { Title = title.Text, Artist = artist.Text, Album = album.Text }, cancellation.Token);
                if (cancellation.IsCancellationRequested) return;
                preview.Text = found; preview.Visibility = use.Visibility = found.Length > 0 ? Visibility.Visible : Visibility.Collapsed;
                status.Text = Localization.T(found.Length > 0 ? "Preview the result, then use and save it." : "No matching lyrics. Your draft is unchanged.");
            } catch (OperationCanceledException) { } catch (Exception error) { if (!cancellation.IsCancellationRequested) status.Text = error.Message; }
            finally { if (!cancellation.IsCancellationRequested) search.IsEnabled = true; }
        };
        fields.Children.Add(Label(Localization.T("Search sends title/artist to LRCLIB, not audio. Results are saved only when you choose Save.")));
        fields.Children.Add(search); fields.Children.Add(preview); fields.Children.Add(use);
        var actions = new WrapPanel { HorizontalAlignment = HorizontalAlignment.Right };
        actions.Children.Add(ActionButton(Localization.T("Remove from library"), () => {
            RemoveFromLibrary(song);
            window.Close();
        }));
        actions.Children.Add(ActionButton(Localization.T("Cancel"), window.Close));
        actions.Children.Add(ActionButton(Localization.T("Save"), () => {
            try {
                if (title.Text.Trim().Length == 0) { status.Text = Localization.T("Add a song title."); return; }
                if (selectedCover != null) artwork = SaveCover(selectedCover);
                var latest = tracks.Find(s => s.Id == song.Id); if (latest == null) { status.Text = Localization.T("This song is no longer in your library."); return; }
                Update(latest with { Title = title.Text.Trim(), Artist = artist.Text.Trim(), Album = album.Text.Trim(), Lyrics = lyrics.Text, Artwork = artwork, CheckedAt = 0 }); window.Close();
            } catch (Exception error) { status.Text = error.Message; }
        }));
        DockPanel.SetDock(actions, Dock.Bottom); root.Children.Add(actions);
        root.Children.Add(new ScrollViewer { Content = fields, VerticalScrollBarVisibility = ScrollBarVisibility.Auto }); window.Content = root; window.ShowDialog();
    }
    private void RenderBackup()
    {
        SettingsBody.Children.Add(SettingsCaption("Library backup"));
        SettingsBody.Children.Add(SettingsNote(Localization.T("Exports a single encrypted file with your songs, artwork, playlists and listening history. Settings, linked devices and folder locations are never part of a backup.")));
        string fingerprint = WaveBackup.DeviceFingerprint(repository.Folder);
        SettingsBody.Children.Add(SettingsCaption("Fingerprint"));
        var fingerprintBlock = new TextBox { Text = FormatFingerprint(fingerprint), IsReadOnly = true, TextWrapping = TextWrapping.Wrap, BorderThickness = new Thickness(0), Background = Brushes.Transparent, Foreground = (Brush)Application.Current.Resources["MutedBrush"], FontSize = 13, Margin = new Thickness(0, 0, 0, 10) };
        SettingsBody.Children.Add(fingerprintBlock);
        SettingsBody.Children.Add(SettingsNote(Localization.T("Wave cannot recover a forgotten backup password. Keep the password and the fingerprint somewhere safe.")));

        var actions = new WrapPanel { Margin = new Thickness(2, 0, 0, 0) };
        var exportButton = ActionButton(Localization.T("Export backup"), () => _ = ExportBackupAsync());
        var restoreButton = ActionButton(Localization.T("Restore backup"), () => _ = RestoreBackupAsync());
        actions.Children.Add(exportButton);
        actions.Children.Add(restoreButton);
        SettingsBody.Children.Add(actions);

        backupProgress = new ProgressBar { Minimum = 0, Maximum = 100, Height = 6, Value = 0, Margin = new Thickness(0, 12, 0, 6), Visibility = Visibility.Collapsed };
        SettingsBody.Children.Add(backupProgress);
        backupStatus = Label("");
        backupStatus.SetResourceReference(TextBlock.ForegroundProperty, "MutedBrush");
        backupStatus.FontSize = 13;
        SettingsBody.Children.Add(backupStatus);
    }

    private static string FormatFingerprint(string fingerprint) =>
        string.Join(" ", Enumerable.Range(0, (fingerprint.Length + 7) / 8).Select(i => fingerprint.Substring(i * 8, Math.Min(8, fingerprint.Length - i * 8))));

    private void SetBackupBusy(bool busy, string status)
    {
        backupProgress.Visibility = busy ? Visibility.Visible : Visibility.Collapsed;
        backupProgress.Value = 0;
        backupStatus.Text = status;
    }

    private void SetBackupStatus(double fraction, string status)
    {
        backupProgress.Value = Math.Clamp(fraction, 0, 1) * 100;
        backupStatus.Text = status;
    }

    private string? PromptBackupPassword(bool confirm)
    {
        var window = Dialog(Localization.T("Backup password"), 280);
        var root = new StackPanel { Margin = new Thickness(24) };
        root.Children.Add(Label(Localization.T("Encrypted backups use a password and a device signature. Save the password: Wave cannot recover it.")));
        var first = new PasswordBox { MaxLength = 1024, Margin = new Thickness(0, 6, 0, 6) };
        root.Children.Add(first);
        PasswordBox? second = null;
        if (confirm)
        {
            root.Children.Add(Label(Localization.T("Repeat password")));
            second = new PasswordBox { MaxLength = 1024, Margin = new Thickness(0, 6, 0, 6) };
            root.Children.Add(second);
        }
        string? result = null;
        var buttons = new WrapPanel { HorizontalAlignment = HorizontalAlignment.Right };
        buttons.Children.Add(ActionButton(Localization.T("Cancel"), window.Close));
        buttons.Children.Add(ActionButton(Localization.T("Continue"), () => Safe(() => {
            if (first.Password.Length < 10) { Notify(Localization.T("Enter matching backup passwords of at least 10 characters.")); return; }
            if (confirm && first.Password != second!.Password) { Notify(Localization.T("Enter matching backup passwords of at least 10 characters.")); return; }
            result = first.Password;
            window.Close();
        })));
        root.Children.Add(buttons);
        window.Content = root;
        window.ShowDialog();
        return result;
    }

    private async Task ExportBackupAsync()
    {
        if (backupBusy) return;
        string? password = PromptBackupPassword(true);
        if (password is null) return;
        var picker = new SaveFileDialog { Title = Localization.T("Choose where to save the backup"), Filter = Localization.T("Wave backup (*.wavebk2)|*.wavebk2"), FileName = $"Wave-{DateTime.Now:yyyy-MM-dd}.wavebk2", AddExtension = true, DefaultExt = ".wavebk2" };
        if (picker.ShowDialog() != true) return;
        string destination = picker.FileName;
        backupBusy = true;
        SetBackupBusy(true, Localization.T("Saving the backup…"));
        try
        {
            var songs = tracks.ToList();
            var currentPlaylists = NativeCollections.Load<List<NativePlaylist>>(repository.Folder, "playlists.json") ?? playlists;
            var currentPlays = Listening.Load(repository.Folder);
            string folder = repository.Folder;
            string audioFolder = repository.ResolveAudioFolder(preferences);
            IProgress<double> progress = new Progress<double>(p => SetBackupStatus(p, Localization.T("Saving the backup… {percent}%", new Dictionary<string, string> { ["percent"] = ((int)(p * 100)).ToString() })));
            var report = await Task.Run(() => BackupArchive.Export(folder, audioFolder, songs, currentPlaylists, currentPlays, destination, password, progress.Report));
            SetBackupStatus(1, Localization.T("Your library backup is ready. Keep it somewhere safe."));
            Notify(Localization.T("Backup created with {tracks} songs. {skipped} songs without local files were skipped.", new Dictionary<string, string> { ["tracks"] = report.Tracks.ToString(), ["skipped"] = report.SkippedMissing.ToString() }));
        }
        catch (Exception error)
        {
            SetBackupBusy(false, "");
            Notify(Localization.T("Could not create this backup. {message}", new Dictionary<string, string> { ["message"] = error.Message }));
        }
        finally
        {
            backupBusy = false;
        }
    }

    private async Task RestoreBackupAsync()
    {
        if (backupBusy) return;
        var picker = new OpenFileDialog { Title = Localization.T("Choose a backup file"), Filter = Localization.T("Wave backup (*.wavebk2)|*.wavebk2|All files (*.*)|*.*") };
        if (picker.ShowDialog() != true) return;
        string? password = PromptBackupPassword(false);
        if (password is null) return;
        backupBusy = true;
        SetBackupBusy(true, Localization.T("Unlocking and verifying the backup…"));
        BackupArchive.PreparedRestore? prepared = null;
        try
        {
            string folder = repository.Folder;
            string audioFolder = repository.ResolveAudioFolder(preferences);
            prepared = await Task.Run(() => BackupArchive.Prepare(picker.FileName, password, folder, audioFolder));
        }
        catch (InvalidDataException)
        {
            backupBusy = false;
            SetBackupBusy(false, "");
            Notify(Localization.T("Wrong password or damaged backup. Nothing was restored."));
            return;
        }
        catch (Exception error)
        {
            backupBusy = false;
            SetBackupBusy(false, "");
            Notify(Localization.T("The backup is invalid or contains conflicting records. Nothing was restored."));
            _ = error;
            return;
        }

        bool? restore = ReviewRestore(prepared);
        if (restore is null)
        {
            prepared.Dispose();
            backupBusy = false;
            SetBackupBusy(false, "");
            return;
        }
        bool skipDuplicates = restore.Value;
        try
        {
            IProgress<double> progress = new Progress<double>(p => SetBackupStatus(p, Localization.T("Restoring… {percent}%", new Dictionary<string, string> { ["percent"] = ((int)(p * 100)).ToString() })));
            var result = await Task.Run(() => prepared.Apply(skipDuplicates, merge: true, progress.Report));
            tracks = repository.Load();
            playlists = NativeCollections.Load<List<NativePlaylist>>(repository.Folder, "playlists.json") ?? [];
            Refresh();
            SetBackupStatus(1, Localization.T("Restore complete. {tracks} songs added.", new Dictionary<string, string> { ["tracks"] = result.Tracks.ToString() }));
            Notify(Localization.T("Restore complete: {tracks} songs added, {duplicates} duplicates skipped, {youtube} streaming entries skipped.", new Dictionary<string, string> { ["tracks"] = result.Tracks.ToString(), ["duplicates"] = result.Duplicates.ToString(), ["youtube"] = result.YouTubeSkipped.ToString() }));
        }
        catch (Exception error)
        {
            SetBackupBusy(false, "");
            Notify(Localization.T("Could not restore this backup. {message}", new Dictionary<string, string> { ["message"] = error.Message }));
        }
        finally
        {
            prepared.Dispose();
            backupBusy = false;
        }
    }

    private bool? ReviewRestore(BackupArchive.PreparedRestore prepared)
    {
        var window = Dialog(Localization.T("Review backup"), 430);
        var root = new StackPanel { Margin = new Thickness(24) };
        root.Children.Add(Label(Localization.T("This backup contains {tracks} songs and {playlists} playlists.", new Dictionary<string, string> { ["tracks"] = prepared.TrackCount.ToString(), ["playlists"] = prepared.PlaylistCount.ToString() }), 17));
        root.Children.Add(Label(Localization.T("Fingerprint: {fingerprint}", new Dictionary<string, string> { ["fingerprint"] = FormatFingerprint(prepared.Fingerprint) })));
        if (prepared.DuplicateCount > 0)
            root.Children.Add(Label(Localization.T("{duplicates} of these songs are already in your library.", new Dictionary<string, string> { ["duplicates"] = prepared.DuplicateCount.ToString() })));
        if (prepared.YouTubeCount > 0)
            root.Children.Add(Label(Localization.T("{youtube} streaming entries cannot be restored as files and will be skipped.", new Dictionary<string, string> { ["youtube"] = prepared.YouTubeCount.ToString() })));
        if (prepared.UnsupportedCount > 0)
            root.Children.Add(Label(Localization.T("{unsupported} records are not supported by this version of Wave and will be skipped.", new Dictionary<string, string> { ["unsupported"] = prepared.UnsupportedCount.ToString() })));
        root.Children.Add(Label(Localization.T("Your existing library will not be overwritten. Restored songs are added to it.")));

        bool? result = null;
        var buttons = new WrapPanel();
        if (prepared.DuplicateCount > 0)
            buttons.Children.Add(ActionButton(Localization.T("Restore, skipping duplicates"), () => { result = true; window.Close(); }));
        buttons.Children.Add(ActionButton(prepared.DuplicateCount > 0 ? Localization.T("Restore everything") : Localization.T("Restore"), () => { result = prepared.DuplicateCount > 0 ? false : true; window.Close(); }));
        buttons.Children.Add(ActionButton(Localization.T("Cancel"), () => { result = null; window.Close(); }));
        root.Children.Add(buttons);
        window.Content = root;
        window.ShowDialog();
        return result;
    }

    private string SaveCover(string path)
    {
        if (new FileInfo(path).Length > 10 * 1024 * 1024) throw new IOException(Localization.T("Choose a cover smaller than 10 MB."));
        var image = new BitmapImage(); image.BeginInit(); image.CacheOption = BitmapCacheOption.OnLoad; image.DecodePixelWidth = 600; image.UriSource = new Uri(path); image.EndInit();
        if ((long)image.PixelWidth * image.PixelHeight > 4_000_000) throw new IOException(Localization.T("Choose a smaller cover."));
        string folder = Path.Combine(repository.Folder, "covers"); Directory.CreateDirectory(folder); string saved = Path.Combine(folder, Guid.NewGuid() + ".jpg");
        var encoder = new JpegBitmapEncoder { QualityLevel = 88 }; encoder.Frames.Add(BitmapFrame.Create(image)); using var stream = File.Create(saved); encoder.Save(stream); return saved;
    }
}
