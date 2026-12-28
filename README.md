<p align="center"><img src="public/wave-wordmark.svg" alt="Wave" width="240" /></p>
<p align="center"><strong>Your music, played properly.</strong></p>
<p align="center">
  <a href="https://wave.jaime-gaming.com"><strong>Open Wave</strong></a> ·
  <a href="https://github.com/jaime-gaming/Wave/releases">Downloads</a> ·
  <a href="docs/README.es.md">Español</a> ·
  <a href="docs/USER_GUIDE.md">User guide</a> ·
  <a href="CHANGELOG.md">What’s new</a> ·
  <a href="docs/README.md">Documentation</a>
</p>

![Wave's web Home with a music collection and daily mixes](docs/media/home-desktop.png)

Wave is a private, local music player for the files you already have. Add your own audio, make
playlists, follow synced lyrics and rediscover your listening with Daily Mixes and Remix. Run it in
a browser, or use the native apps for Windows, Android and iOS. There is no Wave account, streaming
catalogue, ads or telemetry; local playback and listening history stay on your device.

**Release candidate:** Wave **0.3.0** describes this source and is planned for 28 December 2026.
It has not been released yet — the v0.3.0 GitHub release is a draft and there is no tag; check the
[releases](https://github.com/jaime-gaming/Wave/releases) page for the files attached when it is
published. v0.2.2 is the latest published version. **Documentation reviewed 28 December 2026** — it states
plainly what is not verified, including the iOS app (no Mac or Apple device is available to development).

## Get started

1. Open [wave.jaime-gaming.com](https://wave.jaime-gaming.com) in a modern browser.
2. Choose **Add music** and pick your audio files (or a folder).
3. Press play. You can also install the web app from a supported browser.

Your files are not uploaded for playback. Keep the originals: clearing browser data or uninstalling
an app removes Wave’s stored copies. Codec and storage support vary by browser.

Native apps, each with its **own independent library** (you have to link them first):

| Platform    | How to start                                                                                     | Good to know                                                                                                                                                                                                                   |
| ----------- | ------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| **Android** | Download the APK from [Releases](https://github.com/jaime-gaming/Wave/releases).                 | In-place updates need the same signing key; check the release notes before installing.                                                                                                                                         |
| **Windows** | Download `Wave.exe` from [Releases](https://github.com/jaime-gaming/Wave/releases). Single-file. | If Windows warns about an unknown app, keep your protections on and verify the SHA-256 published.                                                                                                                              |
| **iOS**     | Build the [SwiftUI app for iPhone and iPad](platforms/ios/README.md) from source with Xcode 26.  | Source and simulator builds only, no App Store upload. A physical device needs your own signing. **Not fully verified: there is no Mac or Apple device available to Wave's development, so nothing has run on real hardware.** |

Details and per-platform limits: [platform comparison](docs/PLATFORMS.md).

## What you can do

- **Organize your collection** — songs, albums (reorder in Album order), artists, favourites, playlists with cover art; import MP3, WAV, M4A, OGG, FLAC, Opus and WebM.
- **Search everything** — titles, artists, albums, genres, years and your saved lyrics, locally, without sending queries anywhere.
- **Listen on your terms** — queue, Mix transitions, local Daily Mixes, Remix listening recaps. Quality depends on the recordings and the device.
- **Follow the words** — import LRC or plain text; optional online lookup sends song metadata to the provider you choose (off by default).
- **Bring playlists over (web)** — paste a public Spotify, YouTube or Deezer link, a text list or an M3U/CSV export; review matches before creating. No audio is downloaded.
- **Make a clip (web)** — 20 s of a local song plus a 5 s Wave ending, exported as MP4; download it or share it where supported.
- **Link your devices** — optional v2 pairing in Settings → Devices on every app: **pair** (Emparejar) with a code and a six-digit safety check, **transfer** (Transferir) songs on request or send an encrypted library copy, and **sync** (Sincronizar) libraries — sync is web-only today; the native apps implement pairing and transfers.

## Where it runs

A yes means the feature exists in the current source; behaviour and depth can differ. Check the
release notes for what ships in each download.

| Capability                          | Web                                 | Windows | Android          | iOS                    |
| ----------------------------------- | ----------------------------------- | ------- | ---------------- | ---------------------- |
| Local library, playlists and search | Yes                                 | Yes     | Yes              | Yes                    |
| Mix, lyrics and Daily Mix           | Yes                                 | Yes     | Yes              | Yes, simpler Daily Mix |
| Remix listening recaps              | Yes                                 | Yes     | Yes              | Yes                    |
| Optional online lyrics              | Yes                                 | Yes     | Yes              | Yes, LRCLIB            |
| Optional online song details        | Smart Fill and editor               | Not yet | Not yet          | Explicit search        |
| YouTube                             | Search, links and embedded playback | Not yet | Separate preview | Separate preview       |
| Pair devices and transfer songs     | Yes                                 | Yes     | Yes              | Yes                    |
| Encrypted backup and restore        | Yes                                 | Yes     | Yes              | Yes                    |

## Screenshots

Captures of the current source with demo libraries (not physical-device or audio-quality tests).
See [how the images are captured](docs/SCREENSHOTS.md).

### Web

| Now Playing                                                                    | Remix                                                           |
| ------------------------------------------------------------------------------ | --------------------------------------------------------------- |
| ![Web Now Playing with artwork and lyrics](docs/media/now-playing-desktop.png) | ![Web Remix with listening recap](docs/media/remix-desktop.png) |

<p align="center">
  <img src="docs/media/home-mobile.png" alt="Wave web Home on a phone" width="230" />
  <img src="docs/media/remix-mobile.png" alt="Wave web Remix on a phone" width="230" />
</p>

### Windows

| Home                                                                                           | Search                                                                      |
| ---------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------- |
| ![Wave Windows Home with collection shortcuts and Daily Mix](docs/media/windows-home-dark.png) | ![Wave Windows search showing local results](docs/media/windows-search.png) |

[Windows app](platforms/windows/README.md)

### Android

<p align="center">
  <img src="docs/media/android-home.png" alt="Wave Android Home" width="230" />
  <img src="docs/media/android-library.png" alt="Wave Android library" width="230" />
  <img src="docs/media/android-remix.png" alt="Wave Android Remix" width="230" />
</p>

[Android app](platforms/android/README.md)

### iOS and iPadOS

<p align="center">
  <img src="docs/media/ios-home.png" alt="Wave iOS Home" width="230" />
  <img src="docs/media/ios-library.png" alt="Wave iOS library" width="230" />
  <img src="docs/media/ios-now-playing.png" alt="Wave iOS Now Playing with lyrics" width="230" />
</p>

[iOS app](platforms/ios/README.md)

## Why Wave?

Wave is for music you already have: play and organize it without a Wave account or subscription,
with your originals untouched. It is not a streaming catalogue or a cloud backup; some features
make optional network requests. [Why Wave](docs/WHY_WAVE.md) explains the trade-offs.

## Learn more and contribute

- [Documentation](docs/README.md) · [User guide](docs/USER_GUIDE.md) · [Platform comparison](docs/PLATFORMS.md)
- [Privacy](PRIVACY.md) · [Security](SECURITY.md) · [Backup format](docs/BACKUP_FORMAT.md) · [Backup format (ES)](docs/BACKUP_FORMAT.es.md) · [Device linking (EN)](docs/PAIRING.md) · [Enlazado de dispositivos (ES)](docs/PAIRING.es.md)
- [Contributing](.github/CONTRIBUTING.md) · [Development](docs/DEVELOPMENT.md) · [Architecture](docs/ARCHITECTURE.md) · [Validation](docs/VALIDATION.md)
- [Why Wave](docs/WHY_WAVE.md) · [What’s new](CHANGELOG.md)

Wave is distributed under the [MIT License](LICENSE); dependencies have their own
[notices](THIRD_PARTY_NOTICES.md). Your music, lyrics and artwork retain their own rights.
Wave is not affiliated with Spotify, Apple, Google or YouTube.

Made by [Jaime Gaming](https://jaime-gaming.com)
