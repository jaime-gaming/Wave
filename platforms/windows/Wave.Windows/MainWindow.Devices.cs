using System.Windows;
using System.Windows.Controls;
using System.Windows.Media;

namespace Wave.Windows;

/**
 * The devices page: link this PC with another Wave device over WebRTC and
 * lend songs to each other on request. Mirrors the iOS LinkDevicesSection and
 * the Android linking screen. Pairing is SAS-verified; audio moves only when
 * a person asks for it and only after they pick the songs.
 */
public partial class MainWindow
{
    private Sync.WaveSyncEngine? linkEngine;
    private string? linkSection;
    private string linkEntryText = "";
    private string linkReplyText = "";
    private string linkRenderKey = "";

    private Sync.WaveSyncEngine LinkEngine => linkEngine ??= CreateLinkEngine();

    private Sync.WaveSyncEngine CreateLinkEngine()
    {
        var name = SafeMachineName();
        var engine = new Sync.WaveSyncEngine(repository, () => repository.ResolveAudioFolder(preferences), name, OnLinkedLibraryChanged);
        engine.UiChanged += () => Dispatcher.BeginInvoke(() =>
        {
            if (page == "Settings" && linkSection == "Devices") RenderDevices();
        });
        return engine;
    }

    private void OnLinkedLibraryChanged() => Dispatcher.BeginInvoke(() =>
    {
        try { tracks = repository.Load(); } catch (Exception) { /* the library recovers on next launch */ }
        SaveSession();
        if (page == "Settings" && linkSection == "Devices") RenderDevices();
        else Notify(Localization.T("A song from the other device was added to your library."));
    });

    private static string SafeMachineName()
    {
        try { return Environment.MachineName; } catch (Exception) { return "Windows PC"; }
    }

    private void UnlinkDevices()
    {
        try { linkEngine?.Unlink(); } catch (Exception) { /* the transport cleans up on its own */ }
    }

    private static string FormatBytes(long bytes)
    {
        var kb = bytes / 1024.0;
        if (kb < 1024) return $"{kb:0} KB";
        var mb = kb / 1024.0;
        if (mb < 1024) return $"{mb:0.0} MB";
        return $"{mb / 1024.0:0.00} GB";
    }

    private static string FailureText(string? key) =>
        Localization.T(key ?? "The link failed. Nothing was changed.");

    private void RenderDevices()
    {
        var ui = LinkEngine.Ui;
        var key = string.Join("|", new[]
        {
            ui.Phase.ToString(), ui.Role ?? "-",
            ui.WaitingRelay ? "relay" : "-",
            ui.ShortCode.Length > 0 ? "short" : "-",
            ui.LinkCode.Length > 0 ? "long" : "-",
            ui.ReplyCode.Length > 0 ? "reply" : "-",
            ui.Sas ?? "-", ui.RemoteTracks.Count.ToString(),
            ui.RemoteComplete ? "complete" : "loading",
            ui.Selected.Count.ToString(),
            ui.Receiving ?? "-", ui.ReceivingPosition, ui.Serving.ToString(),
            ui.Error ?? "-", ui.Remembered.Count.ToString(),
        });
        if (key == linkRenderKey && SettingsBody.Children.Count > 0) return;
        linkRenderKey = key;

        SettingsBody.Children.Clear();
        SettingsBody.Children.Add(SectionTitle(Localization.T("Devices")));
        switch (ui.Phase)
        {
            case Sync.SyncPhase.Idle:
            case Sync.SyncPhase.Failed:
                DevicesIdle(ui);
                break;
            case Sync.SyncPhase.Hosting:
            case Sync.SyncPhase.Joining:
            case Sync.SyncPhase.Connecting:
                DevicesLinking(ui);
                break;
            case Sync.SyncPhase.Confirming:
                DevicesConfirming(ui);
                break;
            case Sync.SyncPhase.Paired:
                DevicesPaired(ui);
                break;
        }
    }

    private TextBlock SectionTitle(string text)
    {
        var title = new TextBlock
        {
            Text = text,
            FontSize = 26,
            FontWeight = FontWeights.Bold,
            Margin = new Thickness(2, 0, 2, 10),
        };
        return title;
    }

    private TextBlock MutedText(string text)
    {
        var block = new TextBlock
        {
            Text = text,
            FontSize = 13,
            TextWrapping = TextWrapping.Wrap,
            Margin = new Thickness(2, 2, 2, 8),
        };
        block.SetResourceReference(TextBlock.ForegroundProperty, "MutedBrush");
        return block;
    }

    private Button DevicesAction(string text, Action action, bool accent = true)
    {
        var button = new Button
        {
            Content = text,
            HorizontalAlignment = HorizontalAlignment.Left,
            Margin = new Thickness(0, 4, 0, 4),
            Padding = new Thickness(18, 10, 18, 10),
        };
        if (accent) button.Style = (Style)FindResource("AccentButton");
        button.Click += (_, _) => Safe(action);
        return button;
    }

    private void DevicesIdle(Sync.WaveSyncEngine.SyncUi ui)
    {
        SettingsBody.Children.Add(MutedText(Localization.T("Pair this device with another Wave device to lend songs to each other on request. Pairing uses a one-time safety code you both compare; your audio travels directly between the two devices, never to the service that helps them find each other.")));
        if (ui.Error is { Length: > 0 } error)
        {
            var warning = new TextBlock
            {
                Text = FailureText(error),
                FontSize = 13,
                TextWrapping = TextWrapping.Wrap,
                Margin = new Thickness(2, 2, 2, 8),
                Foreground = new SolidColorBrush(Color.FromRgb(0xFF, 0x8A, 0x8A)),
            };
            SettingsBody.Children.Add(warning);
            LinkEngine.DismissError();
        }

        SettingsBody.Children.Add(DevicesAction(Localization.T("Show a code to link"), () => LinkEngine.StartHost()));

        SettingsBody.Children.Add(new TextBlock { Text = Localization.T("Code"), FontSize = 15, Margin = new Thickness(2, 10, 2, 4) });
        var entry = new TextBox { Text = linkEntryText, Margin = new Thickness(0, 2, 0, 2), MinHeight = 40 };
        entry.TextChanged += (_, _) => { linkEntryText = entry.Text; };
        SettingsBody.Children.Add(entry);

        var link = DevicesAction(Localization.T("Link"), () => LinkEngine.StartGuest(entry.Text), accent: true);
        SettingsBody.Children.Add(link);
        DevicesRemembered(ui);
    }

    private void DevicesLinking(Sync.WaveSyncEngine.SyncUi ui)
    {
        var waiting = ui.WaitingRelay
            || (ui.ShortCode.Length == 0 && ui.LinkCode.Length == 0 && ui.Role == "host" && string.IsNullOrEmpty(ui.ReplyCode));
        if (ui.Role == "host")
        {
            if (waiting)
            {
                SettingsBody.Children.Add(MutedText(Localization.T("Connecting…")));
            }
            else if (ui.ShortCode.Length > 0)
            {
                SettingsBody.Children.Add(MutedText(Localization.T("On the other device, choose Link devices and enter this code:")));
                SettingsBody.Children.Add(new TextBlock
                {
                    Text = ui.ShortCode,
                    FontFamily = new FontFamily("Consolas, Courier New, monospace"),
                    FontSize = 34,
                    FontWeight = FontWeights.Bold,
                    TextAlignment = TextAlignment.Center,
                    Margin = new Thickness(2, 10, 2, 10),
                });
                SettingsBody.Children.Add(CopyButton(ui.ShortCode));
                SettingsBody.Children.Add(MutedText(Localization.T("The code works once and expires after two minutes.")));
            }
            else
            {
                SettingsBody.Children.Add(MutedText(Localization.T("This code is long because the devices could not reach the pairing service. Paste it on the other device, or QR/copy it now and paste it back there:")));
                SettingsBody.Children.Add(ReadonlyCodeBox(ui.LinkCode, height: 150));
                SettingsBody.Children.Add(CopyButton(ui.LinkCode));
                SettingsBody.Children.Add(new TextBlock { Text = Localization.T("Then paste the reply from the other device here:"), FontSize = 15, TextWrapping = TextWrapping.Wrap, Margin = new Thickness(2, 10, 2, 4) });
                var reply = new TextBox
                {
                    Text = linkReplyText,
                    AcceptsReturn = true,
                    TextWrapping = TextWrapping.Wrap,
                    Height = 72,
                    VerticalScrollBarVisibility = ScrollBarVisibility.Auto,
                    Margin = new Thickness(0, 2, 0, 2),
                };
                reply.TextChanged += (_, _) => { linkReplyText = reply.Text; };
                SettingsBody.Children.Add(reply);
                SettingsBody.Children.Add(DevicesAction(Localization.T("Connect"), () => LinkEngine.AcceptHostReply(reply.Text)));
            }
        }
        else
        {
            if (waiting && ui.ReplyCode.Length == 0)
            {
                SettingsBody.Children.Add(MutedText(Localization.T("Contacting the other device…")));
            }
            else if (ui.ReplyCode.Length > 0)
            {
                SettingsBody.Children.Add(MutedText(Localization.T("Now paste this reply on the first device:")));
                SettingsBody.Children.Add(ReadonlyCodeBox(ui.ReplyCode, height: 150));
                SettingsBody.Children.Add(CopyButton(ui.ReplyCode));
            }
            else
            {
                SettingsBody.Children.Add(MutedText(Localization.T("Waiting for the other device…")));
            }
        }
        var cancel = new Button
        {
            Content = Localization.T("Cancel"),
            HorizontalAlignment = HorizontalAlignment.Left,
            Margin = new Thickness(0, 8, 0, 2),
            Padding = new Thickness(18, 10, 18, 10),
        };
        cancel.Click += (_, _) => Safe(LinkEngine.BackToIdle);
        SettingsBody.Children.Add(cancel);
    }

    private void DevicesConfirming(Sync.WaveSyncEngine.SyncUi ui)
    {
        SettingsBody.Children.Add(MutedText(Localization.T("Both devices show a six-digit code. If they match, the connection is private between them. If they do not match, stop and nothing was linked.")));
        var sas = ui.Sas ?? "";
        var formatted = sas.Length == 6 ? sas[..3] + " " + sas[3..] : sas;
        SettingsBody.Children.Add(new TextBlock
        {
            Text = formatted,
            FontFamily = new FontFamily("Consolas, Courier New, monospace"),
            FontSize = 40,
            FontWeight = FontWeights.Bold,
            TextAlignment = TextAlignment.Center,
            Margin = new Thickness(2, 16, 2, 16),
        });
        var peer = ui.PeerName ?? Localization.T("the other device");
        SettingsBody.Children.Add(MutedText(Localization.T("Code for {name}", new Dictionary<string, string> { ["name"] = peer })));
        SettingsBody.Children.Add(DevicesAction(Localization.T("The numbers match"), () => LinkEngine.ConfirmPair()));
        SettingsBody.Children.Add(DevicesAction(Localization.T("They don't match — cancel"), () => LinkEngine.DeclinePair(), accent: false));
    }

    private void DevicesPaired(Sync.WaveSyncEngine.SyncUi ui)
    {
        var peer = ui.PeerName ?? Localization.T("the other device");
        var header = new StackPanel { Orientation = Orientation.Horizontal, Margin = new Thickness(2, 2, 2, 2) };
        var dot = new Border { Width = 10, Height = 10, CornerRadius = new CornerRadius(5), Margin = new Thickness(0, 0, 8, 0), VerticalAlignment = VerticalAlignment.Center };
        dot.SetResourceReference(Border.BackgroundProperty, "AccentBrush");
        header.Children.Add(dot);
        header.Children.Add(new TextBlock
        {
            Text = Localization.T("Linked with {name}", new Dictionary<string, string> { ["name"] = peer }),
            FontSize = 17,
            FontWeight = FontWeights.SemiBold,
            VerticalAlignment = VerticalAlignment.Center,
        });
        SettingsBody.Children.Add(header);
        if (ui.PeerPlatform is { Length: > 0 } platform) SettingsBody.Children.Add(MutedText(platform));

        if (ui.Receiving is { Length: > 0 } receiving)
            SettingsBody.Children.Add(new TextBlock
            {
                Text = Localization.T("Receiving “{name}”… ({position})", new Dictionary<string, string> { ["name"] = receiving, ["position"] = ui.ReceivingPosition }),
                FontSize = 13,
                Margin = new Thickness(2, 2, 2, 4),
            });
        if (ui.Serving > 0)
            SettingsBody.Children.Add(new TextBlock
            {
                Text = Localization.T("Sending {count} song(s)…", new Dictionary<string, string> { ["count"] = ui.Serving.ToString() }),
                FontSize = 13,
                Margin = new Thickness(2, 2, 2, 4),
            });

        if (!ui.RemoteComplete)
        {
            SettingsBody.Children.Add(MutedText(Localization.T("Loading the song list from the other device…")));
        }
        else if (ui.RemoteTracks.Count == 0)
        {
            SettingsBody.Children.Add(MutedText(Localization.T("The other device has no shareable songs.")));
        }
        else
        {
            SettingsBody.Children.Add(new TextBlock { Text = Localization.T("Songs on the other device"), FontSize = 17, FontWeight = FontWeights.SemiBold, Margin = new Thickness(2, 10, 2, 2) });
            SettingsBody.Children.Add(MutedText(Localization.T("{count} songs on the other device", new Dictionary<string, string> { ["count"] = ui.RemoteTracks.Count.ToString() })));
            foreach (var track in ui.RemoteTracks.Take(150))
            {
                SettingsBody.Children.Add(RemoteTrackRow(track, ui.Selected.Contains(track.TrackId)));
            }
            if (ui.RemoteTracks.Count > 150)
                SettingsBody.Children.Add(MutedText(Localization.T("Showing the first {count} of {total}.", new Dictionary<string, string> { ["count"] = "150", ["total"] = ui.RemoteTracks.Count.ToString() })));
            var request = new Button
            {
                Content = Localization.T("Request {count} song(s)", new Dictionary<string, string> { ["count"] = ui.Selected.Count.ToString() }),
                Style = (Style)FindResource("AccentButton"),
                HorizontalAlignment = HorizontalAlignment.Left,
                Margin = new Thickness(0, 8, 0, 4),
                Padding = new Thickness(18, 10, 18, 10),
                IsEnabled = ui.Selected.Count > 0,
            };
            request.Click += (_, _) => Safe(LinkEngine.RequestSelected);
            SettingsBody.Children.Add(request);
        }

        DevicesRemembered(ui);
        SettingsBody.Children.Add(DevicesAction(Localization.T("Unlink"), () => { LinkEngine.Unlink(); }, accent: false));
    }

    private UIElement RemoteTrackRow(Sync.SyncProtocol.LibraryEntry track, bool selected)
    {
        var row = new Grid { Margin = new Thickness(0, 2, 0, 2), Cursor = System.Windows.Input.Cursors.Hand };
        row.ColumnDefinitions.Add(new ColumnDefinition { Width = GridLength.Auto });
        row.ColumnDefinitions.Add(new ColumnDefinition { Width = new GridLength(1, GridUnitType.Star) });

        var dot = new Border
        {
            Width = 18,
            Height = 18,
            CornerRadius = new CornerRadius(9),
            BorderThickness = new Thickness(2),
            VerticalAlignment = VerticalAlignment.Center,
            Margin = new Thickness(2, 0, 12, 0),
        };
        if (selected)
        {
            dot.SetResourceReference(Border.BackgroundProperty, "AccentBrush");
            dot.SetResourceReference(Border.BorderBrushProperty, "AccentBrush");
        }
        else
        {
            dot.Background = Brushes.Transparent;
            dot.SetResourceReference(Border.BorderBrushProperty, "MutedBrush");
        }
        row.Children.Add(dot);

        var words = new StackPanel { VerticalAlignment = VerticalAlignment.Center };
        words.Children.Add(new TextBlock { Text = track.Title, FontSize = 15, TextTrimming = TextTrimming.CharacterEllipsis, MaxWidth = 560 });
        var details = new TextBlock
        {
            Text = $"{track.Artist} · {FormatBytes(track.Size)}",
            FontSize = 12,
            TextTrimming = TextTrimming.CharacterEllipsis,
            Margin = new Thickness(0, 1, 0, 0),
        };
        details.SetResourceReference(TextBlock.ForegroundProperty, "MutedBrush");
        words.Children.Add(details);
        Grid.SetColumn(words, 1);
        row.Children.Add(words);

        row.MouseLeftButtonUp += (_, _) => Safe(() => LinkEngine.Select(track.TrackId));
        return row;
    }

    private void DevicesRemembered(Sync.WaveSyncEngine.SyncUi ui)
    {
        if (ui.Remembered.Count == 0)
        {
            SettingsBody.Children.Add(MutedText(Localization.T("No device linked yet. Devices you link stay in this list until you remove them.")));
            return;
        }
        SettingsBody.Children.Add(new TextBlock { Text = Localization.T("Remembered devices"), FontSize = 17, FontWeight = FontWeights.SemiBold, Margin = new Thickness(2, 12, 2, 2) });
        foreach (var device in ui.Remembered)
        {
            var row = new Grid { Margin = new Thickness(0, 2, 0, 2) };
            row.ColumnDefinitions.Add(new ColumnDefinition { Width = new GridLength(1, GridUnitType.Star) });
            row.ColumnDefinitions.Add(new ColumnDefinition { Width = GridLength.Auto });
            var words = new StackPanel { VerticalAlignment = VerticalAlignment.Center };
            words.Children.Add(new TextBlock { Text = device.Name, FontSize = 15, TextTrimming = TextTrimming.CharacterEllipsis, MaxWidth = 480 });
            var sub = new TextBlock { Text = device.Platform, FontSize = 12 };
            sub.SetResourceReference(TextBlock.ForegroundProperty, "MutedBrush");
            words.Children.Add(sub);
            row.Children.Add(words);
            var forget = new Button { Content = Localization.T("Forget"), Padding = new Thickness(14, 6, 14, 6), VerticalAlignment = VerticalAlignment.Center };
            var deviceId = device.DeviceId;
            forget.Click += (_, _) => Safe(() => LinkEngine.Forget(deviceId));
            Grid.SetColumn(forget, 1);
            row.Children.Add(forget);
            SettingsBody.Children.Add(row);
        }
    }

    private Button CopyButton(string text)
    {
        var button = new Button
        {
            Content = Localization.T("Copy"),
            HorizontalAlignment = HorizontalAlignment.Left,
            Margin = new Thickness(0, 4, 0, 4),
            Padding = new Thickness(18, 10, 18, 10),
        };
        button.Click += (_, _) => Safe(() => { try { Clipboard.SetText(text); } catch (Exception) { /* the selection is still visible to copy by hand */ } });
        return button;
    }

    private static TextBox ReadonlyCodeBox(string text, double height) => new()
    {
        Text = text,
        IsReadOnly = true,
        AcceptsReturn = true,
        TextWrapping = TextWrapping.Wrap,
        FontFamily = new FontFamily("Consolas, Courier New, monospace"),
        FontSize = 11,
        Height = height,
        VerticalScrollBarVisibility = ScrollBarVisibility.Auto,
        Margin = new Thickness(0, 2, 0, 2),
    };
}
