# Wave for iOS

[Project overview](../../README.md) · [Español](../../docs/README.es.md) · [Platform comparison](../../docs/PLATFORMS.md)

<p align="center">
  <img src="../../docs/media/ios-home.png" alt="Wave iOS Home on the simulator" width="240" />
  <img src="../../docs/media/ios-library.png" alt="Wave iOS library on the simulator" width="240" />
  <img src="../../docs/media/ios-now-playing.png" alt="Wave iOS player with lyrics on the simulator" width="240" />
</p>

A SwiftUI app for iPhone and iPad, iOS 17 and newer. It is **source-only for now**:
build it from GitHub Actions without installing Xcode locally, or open `Wave.xcodeproj` on a Mac. There is no
signing identity, no development team, no `.ipa` in the Release assets and no
App Store upload.

**Verification status (28 December 2026), honestly:** the iOS app has **not been fully verified** — not on a device, not on a local simulator, not against real audio, interruptions, route changes, Bluetooth, lock screen or CarPlay. Wave's development has **no Mac and no Apple device available to it**, so nothing has ever been run by the developer on Apple hardware; the only evidence is hosted CI on macOS-26 (when a runner is acquired), whose legs are manual-dispatch-only/report-only and never gate a release. Every iOS statement in these docs means "written in source and, at best, CI-built on a simulator" — never "verified working". Do not treat the iOS app as ready for listeners until a real-device pass happens, which requires hardware this project does not have.

## What it does

- Imports the listener's own audio files with the system document picker and
  keeps them in the app's Documents folder. Tags, embedded artwork and duration
  are read locally with AVFoundation.
- Stores the library, playlists and listening history as three atomically
  written JSON files. A single bad file never discards the other two.
- Plays a queue with Play/Pause, Previous/Next, seeking, volume, shuffle, repeat,
  favorites and local AutoPlay when the queue ends. Queue entries can be reordered
  or removed while no Mix handover is underway; the current song is protected.
- Reads synced LRC or plain-text lyrics from a file the listener chooses, and
  follows the playback clock, highlighting real enhanced-LRC word timestamps when present.
  Optional manual LRCLIB search sends the title and artist. Automatic search for the current song
  is separately enabled in Settings and off by default; it does not upload audio.
- Shares a visual card with song details, artwork and the Wave website; no audio is shared.
- Offers local Daily Mix selections with detail, play/shuffle and save-to-playlist; the
  selector is simpler than web. Offers explicit iTunes catalogue and YouTube searches, and opens pasted YouTube video links in the official embed. These videos are not yet part of the local playback queue.
- Lets listeners name playlists, add songs from a song's context menu, reorder or
  remove entries, and delete a playlist without deleting its audio. Album, artist
  and playlist playback keeps the selected collection in the queue.
- Home offers responsive collection shortcuts, recent albums and direct access to songs,
  albums, artists, playlists and favorites. Albums with the same title by different artists
  remain separate, and playing from a collection preserves its queue.
- Offers system, light and dark appearance choices. The selected appearance is saved
  locally, and the interface follows the system when that option is selected.
- Settings → Library backup exports and restores a single password-encrypted `.wavebk2`
  copy of the library (songs, playlists and listening history), byte-compatible with the web,
  Windows and Android backups. Restoring merges into the existing library, skips duplicates on
  your choice and rolls back if anything fails mid-restore. Artwork bytes are not carried by
  native exports, and artwork stored in a web backup is dropped on restore.
- Keeps the mini-player in the tab's safe area so scrollable content remains reachable.
  Full library, local search and Remix lists are no longer capped by the performance profile.
- Plays or saves the weekly, monthly or yearly Remix currently selected on screen.
- Mixes two songs with two `AVAudioEngine` decks. Automatic handovers preserve the
  start and end of the recordings and fade continuously; the local planner remains
  available for analysis. Neither file is time-stretched or rewritten. Real-device
  listening tests are still needed.
- Keeps playing with the screen off and answers Play, Pause, Next, Previous and
  seek from the lock screen, Control Center, headphones and CarPlay through
  `AVAudioSession`, `MPNowPlayingInfoCenter` and `MPRemoteCommandCenter`.
- Chooses `lite`, `balanced` or `full` automatically from memory, CPU count,
  Low Power Mode, Reduce Motion, screen scale and size. Only decorative motion
  and list/analysis budgets change; there is no new Settings control.
- Uses the same Spanish dictionary as the web, Android and Windows clients.
  `npm run build:i18n` regenerates `Wave/es.lproj/Localizable.strings`.
- Adds an adaptive Remix tab: Weekly/Monthly/Yearly recaps built from the local
  history, full-width columns, clamped type/artwork/padding and an automatic
  row budget. No centred design cap is left to create a right-side empty strip.
- Shows an immersive listening room after thirty seconds of quiet playback,
  with artwork, credits, the active sung line, Mix and a progress line. Entering
  or leaving the room plays a matched-geometry morph (cover, credits, active
  lyric line, timeline and progress travel between the ordinary layout and the
  idle scene); the automatic lite profile keeps it still.

## System presence

WidgetKit home/lock-screen widgets, ActivityKit Live Activities with Dynamic
Island and a `.small` CarPlay/watch family, `AppIntents` with Siri, Shortcuts,
Spotlight and the Action button, an iOS 18 Control Center `ControlWidget`,
background audio, Now Playing, audio interruptions/audio focus, headset route
changes, CarPlay remote commands, Handoff with `NSUserActivity`, `wave://` deep
links and the system Share sheet. `WaveSystemCenter` connects them to the same
`WaveState`; the widget extension is source-only and unsigned, with no
entitlements or capability file. Manual lyrics searches contact LRCLIB after a confirmation,
while automatic lyrics searches are controlled by the separate Settings switch. Explicit catalogue
searches contact iTunes; YouTube searches contact Wave and YouTube. Audio is never uploaded.
There is no account or analytics.

## Liquid Glass, iOS only

`Wave/App/Views/LiquidGlass.swift` uses the real SwiftUI `GlassEffectContainer`
and `.glassEffect(.regular, in:)` behind `#available(iOS 26, *)`. iOS 17–25 get
a `.ultraThinMaterial` fallback; Reduce Transparency gets an opaque Wave
surface. Related controls share one container and `.buttonStyle(.glass)` so
glass never samples glass. Web CSS, Android and Windows do not use Liquid Glass.

## Requirements

Xcode 26 or newer on macOS 26 (or another macOS host with the iOS 26 SDK). The
app and widget-extension targets have `CODE_SIGNING_ALLOWED = NO`, so a
simulator build needs no team or certificate. A real device needs signing
configured separately; that is deliberately not part of this change.

## Build from GitHub without a Mac

In GitHub, open **Actions → iOS build from GitHub → Run workflow** and choose the branch.
After the run succeeds, download **Wave-iOS-unsigned** from its artifacts. It contains
one build for an iOS simulator and an unsigned iPhone/iPad build. GitHub runs Apple's
build tools on its own macOS runner; nothing needs to be installed on your computer.
The download expires after 14 days. These files are not a public release and the
unsigned device build cannot be installed on an iPhone or sent to the App Store.

To distribute the app, a verified Apple Developer account, valid signing certificates
and matching provisioning profiles for the app and widget are still required. The
project is not yet configured or validated for signed distribution. Do not put signing
credentials in the repository or chat. Real-device testing and App Store review remain
necessary; a successful GitHub build does not replace them.

## Build and test

The dependency-free logical core is also a Swift package, so the library,
search, LRC, Mix and performance contracts can be tested without a simulator:

```sh
swift test --package-path platforms/ios
xcodebuild -project platforms/ios/Wave.xcodeproj \
  -scheme Wave \
  -destination 'generic/platform=iOS Simulator' \
  -derivedDataPath /tmp/WaveDerivedData \
  CODE_SIGNING_ALLOWED=NO build
# Select an installed simulator, for example:
xcodebuild -project platforms/ios/Wave.xcodeproj -scheme Wave \
  -destination 'platform=iOS Simulator,name=<installed iPhone>' CODE_SIGNING_ALLOWED=NO test
node --test scripts/ios-release.test.mjs
```

The `ios` job in `.github/workflows/ci.yml` selects Xcode 26 on `macos-26` and
runs these commands including generated-silence playback smoke tests on a simulator.
Physical audio, interruptions, route changes and Bluetooth still require real-device tests.
It does not archive, sign, notarize or publish an app.

## Native screenshots

The [capture guide](../../docs/SCREENSHOTS.md) describes the other platforms and publication limits.
The `ios-captures` job in `.github/workflows/native.yml` installs the unsigned app on an iPhone
simulator with `WAVE_CAPTURE_PAGE` set to each page to seed an in-memory demo library.
The capture fixture is simulator-only and is never persisted. It then uses `xcrun simctl io` to photograph the real SwiftUI screens and publishes
`docs/media/ios-*.png` on branch pushes in dark mode. It retries obviously blank white launch screens and fails rather than publishing them; a nonblank screenshot still needs visual review. These are layout captures, not a signed distribution.

## Scope

This is a native iOS client, not a claim of pixel-identical parity with the web,
Android or Windows builds. Daily Mixes are simple local daily selections, not the web mood engine.
The online YouTube search opens the official embedded video player; it does not yet add YouTube
tracks to the library or queue. Settings carries **Link devices**, an implementation of the same
v2 pairing protocol as the web app: it is wired into the UI and builds in CI. Video clips and waveform/beat analysis
are not in this target yet. Catalogue searches are explicit; LRCLIB searches are manual or separately enabled in Settings.
