# Wave for Windows

[Project overview](../../README.md) · [Español](../../docs/README.es.md) · [Platform comparison](../../docs/PLATFORMS.md)

| Home                                                                                       | Search                                                                                |
| ------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------- |
| ![Wave for Windows showing a native music library](../../docs/media/windows-home-dark.png) | ![Wave for Windows searching a local collection](../../docs/media/windows-search.png) |

A native C# and WPF player with a local library, playlists, lyrics and listening recaps. The
screenshot comes from the WPF smoke test using a disposable demo library; it is not a physical
device or audio-quality test. The [capture guide](../../docs/SCREENSHOTS.md) explains how to
reproduce it.

## Install

See [GitHub Releases](https://github.com/jaime-gaming/Wave/releases) for available Windows assets
and their instructions. The latest public 0.2.2 release has no Windows asset; an older release
contains an unsigned ZIP. The current build is configured to produce a standalone
`Wave.exe` for a future release, but that does not mean it has been published. Windows may show a
security warning for unsigned or unfamiliar files; do not disable your security protections to install it.

## Build from source

Use Windows with the .NET 10 SDK. From the repository root:

```powershell
dotnet run --project platforms/windows/Wave.Contracts.Tests -c Release
dotnet build platforms/windows/Wave.Windows -c Release
dotnet run --project platforms/windows/Wave.Windows
```

For the single-file publish command, signing status and distribution limits, see
[Windows release preparation](../../docs/WINDOWS_RELEASE.md).

## Scope

Windows links imported files in place by default; optional copy mode and folders are described in
[Platforms](../../docs/PLATFORMS.md#windows). Its library is independent of the web and other
native apps. YouTube integration, Fix Volume and web backup restore are not available in this
app. **Settings → Devices** links this PC with another Wave device using the same v2 pairing
protocol as the web (a one-time code, a six-digit safety code you both compare, and audio loans
that travel directly between the devices when you ask); the CI job now runs its contract
checks, the Release build and the WPF smoke green, but it has not been exercised against real
peers, so treat it as CI-verified, not proven. Codecs depend on Windows;
real-device and listening tests are still needed. Keep the original audio files.

[Privacy](../../PRIVACY.md) · [Security](../../SECURITY.md) · [Development](../../docs/DEVELOPMENT.md) · [License](../../LICENSE) · [Third-party notices](THIRD_PARTY_NOTICES.md)
