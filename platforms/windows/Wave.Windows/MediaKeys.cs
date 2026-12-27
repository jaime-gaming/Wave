using System;
using System.Windows;
using System.Windows.Interop;

namespace Wave.Windows;

// Hardware media keys (play/pause, next, previous) — the desktop counterpart of
// the web build's MediaSession handlers. WM_APPCOMMAND is the command bus the
// taskbar, the keyboard and the headset speak; anything that is not a media
// command is passed on untouched. System Media Transport Controls (OSD, live
// metadata, per-key state) need WinRT projections this app does not reference,
// so this intentionally covers the keys only.
internal sealed class MediaKeys
{
    private const int WM_APPCOMMAND = 0x0319;
    private const int AppCommandMediaNextTrack = 11;
    private const int AppCommandMediaPreviousTrack = 12;
    private const int AppCommandMediaStop = 13;
    private const int AppCommandMediaPlayPause = 14;
    private const int AppCommandMediaPlay = 46;
    private const int AppCommandMediaPause = 47;

    private readonly Window window;
    private readonly Action onPlay;
    private readonly Action onPause;
    private readonly Action onPlayPause;
    private readonly Action onStop;
    private readonly Action onNext;
    private readonly Action onPrevious;
    private readonly HwndSourceHook hook;
    private HwndSource? source;

    public MediaKeys(Window window, Action onPlay, Action onPause, Action onPlayPause, Action onStop, Action onNext, Action onPrevious)
    {
        this.window = window;
        this.onPlay = onPlay;
        this.onPause = onPause;
        this.onPlayPause = onPlayPause;
        this.onStop = onStop;
        this.onNext = onNext;
        this.onPrevious = onPrevious;
        hook = Hook;
        window.SourceInitialized += OnSourceInitialized;
    }

    private void OnSourceInitialized(object? sender, EventArgs e)
    {
        window.SourceInitialized -= OnSourceInitialized;
        source = PresentationSource.FromVisual(window) as HwndSource;
        source?.AddHook(hook);
    }

    private IntPtr Hook(IntPtr hwnd, int msg, IntPtr wParam, IntPtr lParam, ref bool handled)
    {
        if (msg != WM_APPCOMMAND) return IntPtr.Zero;
        int command = (int)(((long)lParam >> 16) & 0x0FFF);
        switch (command)
        {
            case AppCommandMediaPlay:
                onPlay();
                break;
            case AppCommandMediaPause:
                onPause();
                break;
            case AppCommandMediaPlayPause:
                onPlayPause();
                break;
            case AppCommandMediaStop:
                onStop();
                break;
            case AppCommandMediaNextTrack:
                onNext();
                break;
            case AppCommandMediaPreviousTrack:
                onPrevious();
                break;
            default:
                return IntPtr.Zero;
        }
        handled = true;
        return new IntPtr(1);
    }
}
