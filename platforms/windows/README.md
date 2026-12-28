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
and their instructions. Wave 0.3.0 is the release candidate planned for 28 December 2026; no tagged build exists yet; the branch build
produces a standalone `Wave.exe`. Whether that asset is signed depends on the repository
certificate being configured — the tagged workflow refuses to publish an update-incompatible
executable without it. Older releases contain an unsigned ZIP or no Windows asset at all. Windows
may show a security warning for unsigned or unfamiliar files; do not disable your security
protections to install it, and verify the SHA-256 checksum in the release notes.

**Verification status (28 December 2026), honestly:** no tagged 0.3.0 build exists, so there is no release artifact to verify; CI has verified the branch candidate builds (contracts, Release build, WPF smoke on Windows runners). This development host does not have the .NET SDK or Windows, so the app has not been built or run here, and there is no physical-device validation of install, playback, codecs, display scaling or media keys for any Windows build yet. The post-0.3.0 Windows work committed on the branch (dock progress line, media-key handling, the Mixing cue, WM_APPCOMMAND handling) is likewise unbuilt and untested on real hardware; see `CHANGELOG.md` and `VALIDATION.md`.

## Build from source

Use Windows with the .NET 10 SDK. From the repository root:

```powershell
dotnet run --project platforms/windows/Wave.Contracts.Tests -c Release
dotnet build platforms/windows/Wave.Windows -c Release
dotnet run --project platforms/windows/Wave.Windows
```

For the single-file publish command, signing status and distribution limits, see
the release workflow under `.github/workflows/native.yml`.

## Scope

Windows links imported files in place by default; optional copy mode and folders are described in
[Platforms](../../docs/PLATFORMS.md#windows). Its library is independent of the web and other
native apps. YouTube integration is not available in this
app. **Settings → Devices** links this PC with another Wave device using the same v2 pairing
protocol as the web (a one-time code, a six-digit safety code you both compare, and audio loans
that travel directly between the devices when you ask); the CI job runs its contract
checks, the Release build and the WPF smoke. **Settings → Backup** creates and restores
password-encrypted, device-signed `.wavebk2` backups (audio, artwork, lyrics, playlists and
listening history) with duplicate detection; restore adds to the existing library and never
overwrites it. Codecs depend on Windows;
keep the original audio files.

[Privacy](../../PRIVACY.md) · [Security](../../SECURITY.md) · [Development](../../docs/DEVELOPMENT.md) · [License](../../LICENSE) · [Third-party notices](THIRD_PARTY_NOTICES.md)
