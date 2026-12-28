# Wave platforms

**Documentation reviewed 28 December 2026.** Wave 0.3.0 is the release candidate planned for 28 December 2026; it has not been released yet. The web, Windows, Android and iOS clients have independent
implementations and local libraries; they are **not yet functionally equivalent**, and installing
an app does not automatically synchronize its library with the others. The web remains the
reference for capabilities not yet implemented natively.

Device linking ships on every app on the same v2 protocol (Android and iOS carry the port in
`sync/WaveSyncEngine.kt`/`WaveSyncEngine.swift` with their Settings pages; Windows carries it under
`Wave.Windows/Sync/` with the Settings → Devices page; the web implementation is the reference).
CI runs the Windows contract runner (including linking checks), Release build and WPF smoke, and the
Android unit tests, lint and APK. The iOS CI legs are manual-dispatch-only/report-only (see
[Validation](VALIDATION.md)); iOS is not gated and not verified on real hardware.
Cross-app linking runs the same v2 protocol in every app; the matrix below reflects where each capability stands today.

| Capability                     | Web                                                                                                                                            | Windows                                                                                                                      | Android                                                      | iOS                                                                                               |
| ------------------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------ | ------------------------------------------------------------------------------------------------- |
| Local library and playlists    | Yes                                                                                                                                            | Yes                                                                                                                          | Yes                                                          | Yes, basic editing and ordered playback                                                           |
| Daily Mix                      | Full local engine                                                                                                                              | Native engine                                                                                                                | Native engine                                                | Simpler local daily selection                                                                     |
| YouTube search and playback    | Integrated                                                                                                                                     | Not yet                                                                                                                      | Explicit search and embedded player; not in library or queue | Explicit search and embedded player; not in library or queue                                      |
| Online lyrics                  | Optional lookup                                                                                                                                | Optional lookup                                                                                                              | Optional lookup                                              | Optional manual or automatic LRCLIB; local enhanced LRC words                                     |
| Online catalogue metadata      | Yes                                                                                                                                            | Not yet                                                                                                                      | Not yet                                                      | Explicit iTunes search and apply                                                                  |
| Web-compatible device linking  | Yes                                                                                                                                            | Settings → Devices                                                                                                           | Settings → Devices                                           | Settings → Devices                                                                                |
| Fix Volume                     | Yes                                                                                                                                            | Ported, CI-verified (build and smoke)                                                                                        | Ported, CI-verified (unit/lint/APK)                          | Ported with engine-based boost (CI simulator only — unverified, no Mac or Apple device available) |
| Import cancellation and report | Yes — running import can be cancelled; report lists added, duplicates, failed files and added bytes; failed files retryable without duplicates | CI-verified in this release (build and WPF smoke pass): overlay with per-file progress and cancel, import report, safe retry | Not yet                                                      | Not yet                                                                                           |
| Recent searches                | Yes                                                                                                                                            | Yes, five persisted searches with Clear                                                                                      | Yes                                                          | Yes                                                                                               |
| Storage byte totals            | Yes                                                                                                                                            | Yes (linked vs copied totals in Storage settings)                                                                            | Not shown in settings                                        | Not shown in settings                                                                             |
| Web backup import/export       | Yes, replace or add                                                                                                                            | Yes, merges into the existing library                                                                                        | Yes, merges into the existing library                        | Yes, merges into the existing library                                                             |
| Listening card share, no audio | Not yet                                                                                                                                        | Not yet                                                                                                                      | Implemented                                                  | Implemented                                                                                       |
| Local audio video clip         | Browser dependent                                                                                                                              | Not yet                                                                                                                      | Not yet                                                      | Not yet                                                                                           |
| Artwork color preference       | Yes                                                                                                                                            | Not yet                                                                                                                      | Yes                                                          | Not yet                                                                                           |

Web clip creation makes a 25-second video locally from eligible local songs (25 seconds to 10 minutes, up to 48 MiB): 20 seconds of song followed by a 5-second Wave logo ending with continued audio. Supported browsers encode without waiting for playback; other browsers may record in real time, and creation speed varies by device. Backup restore on Windows, Android and iOS merges into the existing library and can skip duplicates on your choice; cross-platform backup round trips (web to native and back) have not been verified end-to-end, so keep the original files until you have tested a restore of your own. On a computer Wave attempts a download and provides a download button; on mobile web it also offers sharing when supported. Direct sharing, formats, and WhatsApp Status availability depend on the browser and device; YouTube audio cannot be exported. Native apps do not create this video; the native listening card is a separate still image without audio.

### Sharing a clip from a phone browser

![Mobile Wave showing the preview of a generated vertical clip](media/share-clip-mobile.png)

The picture shows a clip created in Wave using an example song and cover. The lights respond to the music. To make your own on mobile web, open a song's options, choose **Share a clip**, and create the video. Choose WhatsApp when sharing and then choose Status. If WhatsApp does not appear, download the clip and choose it from your gallery.

This picture shows Wave, not a published WhatsApp status. Sharing may differ between phones. Publishing to WhatsApp has not yet been checked on a phone. The Android and iOS apps currently share a picture rather than a video.

Android now offers an artwork-color preference; iOS search includes playlists. Artist collections on all three native platforms group names consistently when capitalization differs. These changes do not fill the other gaps in the table.

Native builds and features still require real-device testing. The iOS source remains unsigned. iOS Daily Mix has a detail list, play/shuffle and save-as-playlist; its algorithm remains simpler than the web engine.
See the iOS README for its exact current scope. The table below describes the earlier 0.2.2
web/Windows/Android baseline and is retained for its detailed historical comparisons.

## 0.2.2 baseline

**Release candidate 0.3.0 (planned for 28 December 2026; not released yet), documentation reviewed 28 December 2026.** Wave has three independent implementations, not WebView/Electron wrappers. The web client is the most complete; Windows 11 follows its structure with native C#/WPF controls, while Android uses Kotlin/Compose. Libraries are separate and never synchronized or silently migrated.

| Capability                          | Web                                                                               | Windows 11                                                        | Android                                                         |
| ----------------------------------- | --------------------------------------------------------------------------------- | ----------------------------------------------------------------- | --------------------------------------------------------------- |
| Home, local library, favorites      | Yes, with borderless sticky section-heading handoff                               | Yes, with borderless sticky section-heading handoff               | Yes, with borderless sticky section-heading handoff             |
| Dedicated Search                    | Ranked, five kinds, recent searches                                               | Ranked, with artists/albums/playlists found first                 | Ranked, five kinds, recent searches                             |
| Albums/artists                      | Profiles and artwork                                                              | Native group/details views                                        | Group/details views                                             |
| Daily mixes (7–20 tracks, max 3)    | Complete-only, day-locked covers, artist spacing, mood group                      | Complete-only, day-locked covers, artist spacing, mood group      | Complete-only, day-locked covers, artist spacing, mood group    |
| Remix recaps                        | Weekly, Monthly & Yearly (366-day history)                                        | Weekly, Monthly & Yearly (366-day history)                        | Weekly, Monthly & Yearly (366-day history)                      |
| Ordered playlists                   | Yes                                                                               | Create/edit/membership/order                                      | Create/edit/membership/order                                    |
| Queue editing                       | Drag/buttons/keyboard                                                             | Native queue dialog; move/remove                                  | Queue sheet; move/remove                                        |
| Restored paused position            | Yes, plus opt-in Resume on reload                                                 | Yes                                                               | Yes                                                             |
| Automatic Mix & local Mood Autoplay | Harmonic Camelot key + 3-band EQ Mix + 100% local Mood                            | Beat-aligned blend window + 100% local Mood Autoplay              | Beat-aligned blend window + 100% local Mood Autoplay            |
| Fix Volume (BS.1770 LUFS)           | Yes, local worker with soft-knee limiter                                          | Not yet                                                           | Not yet                                                         |
| Lyrics                              | Enhanced LRC, fill, optional lookup                                               | Line LRC/fill, sung line scrolled into view                       | Line LRC, word stamps, optional lookup                          |
| Settings                            | Eight menus                                                                       | Six menus (incl. Storage link/copy & watched folders)             | Six menus                                                       |
| Appearance & Motion                 | Dark/light/system, optional artwork colors, language, larger text, Bezier Shuffle | Dark/light, language, larger text, motion, Bezier Shuffle         | Dark/light/system, language, Compose Canvas Bezier Shuffle      |
| Interface language                  | Yes, Spanish and English                                                          | Yes, Spanish and English                                          | Yes, Spanish and English                                        |
| Cover editing                       | Song/playlist/artist                                                              | Song covers                                                       | Embedded artwork only                                           |
| Screen Wake Lock while playing      | Wake Lock API                                                                     | `SetThreadExecutionState`                                         | `keepScreenOn`                                                  |
| System media controls               | Media Session API                                                                 | Not yet                                                           | Media session, focus, Material 3 art widget, tile, shortcuts    |
| YouTube search, songs & video clips | Yes, with offline badges & guardrails                                             | Not yet                                                           | Not yet                                                         |
| Device linking (Settings → Devices) | Yes, by QR, link or pasted code                                                   | Yes                                                               | Yes                                                             | Yes |
| Whole-folder import                 | Yes; remembered where the browser allows                                          | Yes; linked in-place by default + watched-folder rescanning       | Yes; document tree, any depth + MediaStore (`GENRE` on API 30+) |
| Playlist migration (.m3u/.csv/text) | Yes                                                                               | Not yet                                                           | Not yet                                                         |
| Crash-proof atomic storage          | IndexedDB + quota protection                                                      | Lock-protected atomic JSON + rolling `.bak` / `.corrupt` recovery | Atomic JSON + resilient batched imports + `optString` parsing   |
| Hosted build checks                 | Passed                                                                            | Contracts + WPF layout smoke in CI                                | Unit/lint/debug build in CI                                     |

This historical table records the earlier release baseline, not present-day parity. Consult the current matrix above and the native sections below for present limitations.

## Browser and Cloudflare

The published web client is **https://wave.jaime-gaming.com**, served by **Cloudflare** as a Worker with static assets and a bounded public-metadata endpoint: `wrangler.jsonc` points the `wave` Worker at `dist` with the single-page fallback (`not_found_handling`), and the production build runs `npm run build` followed by `npx wrangler deploy`. Use Node.js 22.12+ or 24 and `npm ci && npm run dev`. Production by hand: `npm run build`. For a repository path, use `WAVE_BASE_PATH=/Wave/ npm run build` and serve it below `/Wave/`.

Cloudflare builds the repository itself: **Build command** `npm run build`, **Build output directory** `dist`, Node 22 or newer, deploy `npx wrangler deploy`. The SPA fallback is `not_found_handling: "single-page-application"` in `wrangler.jsonc`, and on the Worker it cannot be anything else: wrangler reads `_redirects` from the build output whatever the configuration says, and Cloudflare's asset validator rejects the classic `/*` → `/index.html` rule unconditionally (error 100324 — the rewrite target is normalised back to `/`, which triggers the rule again; even `html_handling: "none"` does not lift the block). `public/_redirects` is therefore gone; Worker preview deployments use the same asset and API configuration. The custom domain is set once in the Cloudflare dashboard; there is no `CNAME` file to commit, because Cloudflare owns the record.

One file in `public/` carries the hosting rules and is copied into the build:

- `_headers` — a Content-Security-Policy (`default-src 'self'`; `script-src 'self'` plus a SHA-256 hash of the one inline JSON-LD block in `index.html`; `style-src 'self' 'unsafe-inline'` for runtime style attributes; images/media/fonts scoped to self, `data:`, `blob:` and HTTPS artwork hosts; `connect-src 'self' https:`; frames pinned to `www.youtube.com`/`www.youtube-nocookie.com`; `worker-src 'self' blob:`; `object-src 'none'`; `base-uri 'none'`; `form-action 'self'`; `frame-ancestors 'self'`), `nosniff`, `no-referrer`, a camera-only `Permissions-Policy`, `SAMEORIGIN` framing, a year of immutable caching for the hashed `assets/`, and revalidation for `index.html` and `sw.js` so a new release is actually picked up. The Worker carries the same policy as a fallback (`src/worker/security.ts`, imported by `src/worker/index.ts`); `src/worker/headers.test.ts` fails if the two drift apart or if the JSON-LD hash goes stale.

The website is deployed only through Cloudflare Workers, not GitHub Pages. The repository's `docs/` directory now contains documentation and screenshots, not a second compiled app. Build output stays in ignored `dist/`.

The Worker entry is `src/worker/index.ts`. Static assets use the `ASSETS` binding and the SPA fallback. Only `/api/*` routes run the Worker first: `POST /api/import-playlist` reads bounded public Spotify/YouTube metadata after the user asks, and `/api/youtube-meta`, `/api/youtube-playlist` and `/api/youtube-search` fetch bounded public YouTube metadata with zero CORS failures — never audio or accounts. Public lists may be partial; review locally before saving. No database or credentials are required. `npm run dev` includes these endpoints for local development; `npm run build && npm run dev:worker` tests the actual Worker runtime. `npm run deploy:check` bundles it without publishing. `npx wrangler deploy` publishes and is an explicit operator action, not a release/tag side effect.

## Windows

For development you need Windows and the .NET 10 SDK. To _use_ it you need neither: the intended new release deliverable is a single self-contained **`Wave.exe`**. Once published, download it and open it directly — no ZIP, no loose DLLs, no installer, no elevation.

**Verification status (28 December 2026), honestly:** no tagged 0.3.0 build exists; CI has verified the branch candidate builds (contracts, Release build, WPF smoke on Windows runners). This development host does not have the .NET SDK or Windows, so the app has not been built or run here; the post-0.3.0 Windows work committed on the release-candidate branch (dock progress line, media keys and related continuity fixes) is unbuilt and untested, and is not part of any published build. Nothing Windows-related should be called physically verified until it has run on a real Windows machine with real codecs.

```powershell
dotnet run --project platforms/windows/Wave.Contracts.Tests -c Release
dotnet build platforms/windows/Wave.Windows -c Release
dotnet run --project platforms/windows/Wave.Windows
dotnet publish platforms/windows/Wave.Windows -c Release -r win-x64 --self-contained true -o artifacts/windows
```

The native app uses WPF, Windows MediaPlayer and standard file/folder pickers. Imported files and folders link in-place by default without copying to `%LOCALAPPDATA%/Wave/audio` (resolving Issue #14); **Settings → Storage** adds an opt-in copy mode, a custom storage folder chooser, remembered watched folders with one-click rescanning, and safe removal that never deletes original user files. Library, playlists, preferences, the last session and the 366-day listening history (`history.json`) use lock-protected, atomically replaced JSON files with rolling `.bak` backups and automatic `.corrupt` quarantine on recovery. File paths are URI-escaped via `SafeFileUri`, `PrepareNext` guards against missing files, and `NativeMood` powers 100% local mood-aware AutoPlay when a queue ends. The automatic Mix places its twelve-to-twenty-four-second overlap on the bar: when both songs expose a tempo tag or steady LRC timings, `NativePulse.Plan` picks a beat-aligned overlap (otherwise the bounded automatic window is used); like iOS, automatic playback does not skip an estimated intro. The sidebar carries a **Remix** page with **Weekly, Monthly and Yearly** recaps and playable/saveable playlists. Daily Mixes require 7–20 tracks (max 3), withhold display during active imports, lock distinct covers per calendar day and group untagged libraries by mood. Home features a borderless sticky section-heading handoff (`StickySectionDock`), and the Shuffle button animates its crossed cubic Bezier ribbons into parallel lines and back.

Home has collection shortcuts, daily mixes and album cards; the listening recap lives on Remix, not on a separate shelf. Search is its own destination; title/cover play, artist/album open their collections, and compact-player information opens Now Playing. A search also names the artists, albums and playlists whose names match, above the songs, each of them a row that opens its collection — the site's grouping, reached without leaving the page. Playlists can be created, renamed, populated, ordered and deleted without deleting audio. Queue edits preserve the active recording. Restored sessions remain paused. Settings separates Appearance, Playback, Lyrics, Library, Storage and About.

CI runs a dependency-free contract runner, compiles/publishes the application and executes an isolated WPF smoke mode that exercises Home, Search, daily mixes, saved playlists, Remix, eight Settings sections (including the new Devices page) and narrow light-theme layout. It captures PNGs in `wave-windows-ui-smoke`, and a push publishes them as `docs/media/windows-*.png`; this is not a physical-device or codec/playback matrix. The fixture library is temporary and does not touch a real user library.

Metadata reading remains limited to ID3/WAV. New MP3 imports can extract bounded ID3 APIC JPEG/PNG artwork; folder images named cover, folder or front are used when embedded art is unavailable, including for older linked tracks. Other embedded formats, artist photos, album ordering, word-stamped LRC, waveform analysis and system media integration are not complete.

This release brings the Windows import in line with the web: adding files or a folder shows an overlay with per-file progress and a **Cancel import** button, the import keeps every song already saved, the interrupted file's copied bytes are rolled back, and an import report opens listing the songs added, the duplicates skipped, the files that could not be imported and why, and the audio bytes added. **Try the failed files again** retries only the files that failed, recognising songs already saved so nothing duplicates. Storage settings now show byte totals for linked versus copied audio, and the Search page keeps up to five recent searches on this device with a Clear action. This release also adds **Settings → Devices**: link with another Wave device on the same pairing protocol the web uses (a one-time code, or the optional six-digit rendezvous code), compare the six-digit safety code, and lend songs to each other on request. Audio travels directly between the devices, never through the Wave service, and received songs land in your library only after you pick them. The pairing exchange is specified in `PAIRING.md`; the CI job passes the build, the contract runner and the WPF smoke. YouTube library integration and video clips remain web-only; device linking is now built in through **Settings → Devices**, following the pairing
exchange specified in [`PAIRING.md`](PAIRING.md) so that a native client can implement the same
one instead of a second, incompatible one. OS codecs govern playback. Do not call this complete web parity.

See the release workflow and `.github/workflows/native.yml` for packaging and Defender scanning. Windows may still show a security warning. Upstream notices live in the repository (`THIRD_PARTY_NOTICES.md` and `platforms/windows/`) rather than cluttering the user's download folder beside `Wave.exe`.

## iOS

A SwiftUI app for iPhone and iPad now lives in [`platforms/ios`](../platforms/ios/README.md). It
deploys to iOS 17, compiles against the iOS 26 SDK in Xcode 26, opens with `Wave.xcodeproj` and
builds for the simulator without a signing team. It is **source-only for now**: no signing identity,
no `.ipa` in the Release assets and no App Store
upload. Safari's **Add to Home Screen** remains the installed web option.

The native client imports local audio and LRC files, reads tags and embedded artwork with
AVFoundation, and keeps the library, playlists and 366-day history in atomically written JSON.
Home, Library, Search, a queue, Now Playing, favorites, shuffle, repeat and local AutoPlay are
SwiftUI screens. Playback uses two `AVAudioEngine` decks (per-deck EQ for optional boost). Mix overlaps the end of the
outgoing recording with the beginning of the next and fades both continuously. The planner can
still analyse tempo and lyrics, but automatic playback no longer skips estimated intros or cuts an
estimated ending early. Nothing is time-stretched or rewritten. This change needs real-device audio
validation, and a file that cannot be prepared may still leave a gap. The `Native builds` workflow can publish real iOS screenshots from the SwiftUI app running on a simulator, alongside the Android and Windows captures; those images are CI simulator renders, not device verification, and it publishes no distribution build.

An `AVAudioSession` with the `audio` background mode keeps music playing with the screen off.
`MPNowPlayingInfoCenter` and `MPRemoteCommandCenter` publish artwork, title, artist, album and the
playback clock to the lock screen, Control Center, headphones and CarPlay, and accept Play, Pause,
Previous, Next and seek there. Automatic `lite`, `balanced` and `full` profiles reduce decorative
motion and list/analysis budgets on modest devices without adding a visible Settings control.
`npm run build:i18n` generates `Wave/es.lproj/Localizable.strings` from the same `i18n/es.json` as
the other clients. iOS can make explicit requests to LRCLIB and iTunes and can search YouTube through the Wave Worker. Automatic LRCLIB lookups can also be enabled separately in Settings; they are off by default. No account, analytics or audio upload is involved.

System presence follows Android's idea, with iOS frameworks: WidgetKit home/lock-screen widgets,
ActivityKit Live Activities with Dynamic Island and a `.small` CarPlay/watch family, App Intents
and `AppShortcutsProvider` for Siri, Shortcuts, Spotlight and the Action button, an iOS 18
`ControlWidget`, background audio, Now Playing, interruption and headset-route handling,
CarPlay remote commands, Handoff with `NSUserActivity`, `wave://` deep links and the system Share
sheet. `WaveSystemCenter` joins those surfaces to the same `WaveState`; the widget extension is
source-only and unsigned, with no entitlements or capability file.

**Liquid Glass is iOS-only.** `Wave/App/Views/LiquidGlass.swift` uses the real SwiftUI
`GlassEffectContainer` and `.glassEffect(.regular, in:)` behind `#available(iOS 26, *)`, keeps a
`.ultraThinMaterial` fallback for iOS 17–25, respects Reduce Transparency, groups controls so glass
never samples glass, and applies `.buttonStyle(.glass)` to grouped buttons. Web CSS, Android and
Windows are deliberately untouched. `WaveLayout` fills the whole safe width from 320 points to 4K,
`WaveRecap` builds Weekly/Monthly/Yearly Remix from local history, and `ImmersiveIdleView` morphs into place with matched-geometry artwork, credits, timeline and progress, replacing
the controls after thirty quiet seconds; all three live in the pure `WaveCore` package or the iOS
app, never in another client.

The logical core is also a dependency-free Swift package, so its LRC, search, library, Mix and
performance contracts run as XCTest on a Mac without a simulator:

```sh
swift test --package-path platforms/ios
xcodebuild -project platforms/ios/Wave.xcodeproj \
  -scheme Wave \
  -destination 'generic/platform=iOS Simulator' \
  -derivedDataPath /tmp/WaveDerivedData \
  CODE_SIGNING_ALLOWED=NO build
```

The `ios` job in `.github/workflows/ci.yml` selects Xcode 26 on `macos-26`, then runs those
commands plus `node --test scripts/ios-release.test.mjs`. It neither signs nor publishes an app.

**iOS verification is incomplete — and here is why:** Wave's development has no Mac and no Apple device available to it. Nothing has been built, run or tested on real Apple hardware, and no local simulator pass has been executed by the developer either. The only evidence is hosted CI on macOS-26 (when a runner is acquired), whose legs are currently manual-dispatch-only/report-only and never redden a run. Audio behaviour, interruptions, route changes, Bluetooth, lock-screen/CarPlay integration, performance, accessibility and the unsigned widget extension are all unverified. Do not describe anything iOS as verified until a real-device pass happens on Apple hardware — and that remains impossible for this project until a Mac or Apple device is available. iOS Daily Mix selections are local and simpler than the web mood engine.
iOS Daily Mix selections are local and simpler than the web mood engine. YouTube plays in the official
embedded player but is not yet integrated with the native library or queue. Native device linking (Settings → Devices),
video clips and waveform/beat analysis are not in this client. A real-device playback/accessibility/performance pass is still required
before any signed distribution. See the [iOS README](../platforms/ios/README.md) for the complete
build and scope notes.

## Android

**Verification status (28 December 2026), honestly:** Android is CI-verified (unit tests, lint, Compose screenshot checks and the signed APK on a hosted Ubuntu runner), not device-verified. No phone pass has been run for 0.3.0; treat playback behaviour, Mix handover, notifications and system surfaces as untested on real hardware until one happens.

Requirements: JDK 17, SDK/build tools 36, Gradle 8.13 and Android Studio supporting AGP 8.13. Minimum API 26. Open `platforms/android`, let the IDE create local SDK configuration, then:

```sh
gradle -p platforms/android testDebugUnitTest lintDebug assembleRelease
```

Output: a single signed **`Wave.apk`** verified via `apksigner verify` in CI (using the repository keystore when `ANDROID_KEYSTORE_BASE64` is configured, or a generated 4096-bit PKCS12 signing key for branch-only test builds; tagged releases require the persistent keystore). The pinned Ubuntu CI runner provides the SDK and runs unit tests, lint, Compose screenshot verification and release APK signing. Tests cover the LRC, search, mix and listening contracts.

The web client does not promote Android on Home and no longer opens an automatic download sheet. Settings → About keeps quiet **Wave for Android** and **Wave for Windows** links; `ANDROID_APP_URL` points to Releases.

The current source smooths tab indicator/tint changes, reduces button spring overshoot, reveals decoded artwork briefly, raises inactive lyric contrast and eases line focus. Lyric auto-follow pauses around a manual drag; the Now Playing slider previews position locally and performs one seek when released instead of repeated decoder seeks during the gesture. These are native-source changes, not a claim of device-verified performance or fresh Android screenshots. Compose animations follow the system animator duration scale.

Android reads embedded artwork off the main thread and can also use MediaStore album artwork when available. The phone build is native, but its visual target is the mobile website rather than a different phone design. Its inset page, four-item dock, header actions, Home shortcuts, daily mixes, Remix and player have been brought closer to the web. `ui/Theme.kt` contains the palette and type; `ui/WaveChrome.kt` and `ui/WaveIcons.kt` contain the shared shell and the same line-art icons; `ui/Screens.kt` contains the pages; and `ui/WaveState.kt` connects them to the native library and player. Pickers, notifications and media-session controls remain Android features. Search carries the site's five kind tabs — All, Songs, Artists, Albums, Playlists — the artists, albums and playlists it finds, each opening its own collection, and the phrases searched lately, kept between launches and clearable in one tap. Both natives lay themselves out for the window they are in rather than for one reference size: the phone's Now Playing is two panes from 600 dp and one column below it, and the Windows rail turns into a column of icons under a thousand pixels of width. The icons are the web's own drawings: `WaveIcons.kt` and `App.xaml` carry the full set of line glyphs `Glyphs.tsx` produces (playback, library, editing, folder, QR-code, device and status icons), so the three clients draw one hand. This is not yet a claim of pixel-identical parity or a substitute for a device pass: YouTube library/queue integration, clip playback, the web's interpolated lyric fill is still web-only; device linking is now available in Settings on both natives. Android Search can explicitly search YouTube or open a video link in an official embed, separate from the native queue; it pauses local audio and closes the embed when the app backgrounds. Android highlights explicit enhanced-LRC word timestamps and falls back to synchronized lines when only line timings are available.

Playback is `PlaybackService`, a media playback foreground service holding a `MediaSessionCompat`. That one thing is what puts the song on the lock screen, in the shade and in a car, what lets a headset pause it, and what survives the screen going off. The session also holds audio focus: a call or a navigation prompt pauses the music and, unless the listener paused it themselves, it comes back afterwards. Headphones out stops playback. Rotation and theme changes do not restart anything, because the activity declares the configuration changes it handles.

Two `MediaPlayer`s, never one: the spare is armed with the next song in silence while the current one plays, which is what makes a Mix blend possible on a phone. The handover uses the same staged, constant-power gains and the same twelve-to-twenty-four-second window as the web build, and nothing about the audio is altered — the blend is two files playing at once at changing levels. The window now snaps to the bar whenever both songs expose a tempo tag or steady LRC timings — `NativePulse.plan` (unit-tested) computes the same pulse plan the web planner uses; songs without grid data fall back to the bounded automatic window. Like iOS, the automatic Mix does not seek the incoming song past its intro; only the overlap window is bar-aligned.

The library is `Library.kt` over three atomically written JSON files (`library.json`, `playlists.json` and 366-day `history.json`) with resilient `optString` deserialization so a single malformed entry never breaks loading. Import takes three explicit routes — the document picker (batched single-save imports with safe copy fallback and rollback), `MediaStore` for music the system already indexes without copying a byte (reading `MediaStore.Audio.Media.GENRE` on Android 11+), and a `SecurityException`-safe document tree walked at any depth. `Player.kt` validates `content://` URIs via `AssetFileDescriptor`, guards `MediaPlayer` teardown races in `step()`, and triggers 100% local mood-aware AutoPlay (`pickAutoplayNext`) when a queue ends. Daily Mixes require 7–20 tracks (max 3), withhold display during active imports, lock covers per calendar day and group untagged libraries by mood; Remix supports **Weekly, Monthly and Yearly** recaps; `HomeScreen` docks the active section heading cleanly at the top while scrolling; and `WaveShuffleIcon` draws a smooth Compose `Canvas` cubic Bezier uncross-to-parallel animation.

System presence: a resizable Material 3 home-screen widget with rounded embedded album artwork and live Previous / Play-Pause / Next controls, a quick-settings tile, app shortcuts for Search, Remix and Favourites, screen wake lock (`keepScreenOn`) during playback, and a predictive-back callback that closes the open thing before it leaves. All of it is declared in `AndroidManifest.xml`; the widget, the tile and the shortcut list are invisible to a build that forgets them, so check the manifest when a system surface "disappears".

The phone screens in `docs/media/android-*.png` are rendered by `ScreenshotTest` from the real `WaveApp` on the Robolectric graphics stack, and published by the same CI job.

## Publication gates

Run checks at the latest revision, perform real target-device playback/accessibility/DPI checks, state the reduced native scope, review exact runtime notices, sign Android with the appropriate release key and verify the Windows certificate and clearly disclose its actual signing status. Keep signing credentials outside the repository. At the approved merge, tag its actual merged commit with the approved release version and create the GitHub Release. Never include signing keys or personal music. [Privacy](../PRIVACY.md) and existing rights restrictions remain applicable. No version may be described as verified on iOS until a real-device pass happens on Apple hardware — which is not possible for this project while no Mac or Apple device is available.

### Lyric-service traffic

LRCLIB is the primary online lyric provider on all clients; the web also offers opt-in NetEase and Kugou word-timing sources. Web requests use a shared 500 ms queue, same-origin Web Locks when supported, concurrent lookup sharing and safelisted headers. Native Windows serializes requests per client with bounded cancellation; Android retains its synchronized queue. Both native clients space request starts by 500 ms. Windows accepts short numeric and HTTP-date retry deadlines; Android preserves deadlines longer than one day. None of these measures removes provider-side/IP limits. Native retry-deadline contracts have been added; the latest local web validation does not certify a new native build.

## Native interaction refinement — 0.2.1

- Android: `LocalMotionChoice` persists the app animation preference and combines it with the platform animator setting. Page direction follows destination order; press, navigation, progress and lyric-following motion use that preference. `WaveActionButton` keeps feedback on the glyph with 48 dp targets. Favorite and upcoming-queue shuffle use it; shuffle no longer restarts the recording. The full player exposes reactive volume/mute, retaining the pre-mute level. A separate focus multiplier preserves volume through ducking and focus recovery. The wide record column can scroll instead of clipping its controls on short displays.
- Windows: `Motion.IconAction` animates only the glyph and uses non-accumulating, bounded keyframes; OS/app motion preferences gate it. Repeat, shuffle, favorite and volume respond locally. Dock/full-player sound controls synchronize without recursive feedback, and mute restores the previous level. Native directional page/Settings motion replaces whole-list flashes on same-page updates. Icon controls expose keyboard focus and localized sound/repeat/favorite names.
- New Android player control tests and extended Windows UI smoke checks are committed for native CI. They are not a claim of a local native build: this workspace lacks both SDKs. Clip and Fix volume processing remain web capabilities, not newly advertised native controls.

Candidate native CI (`6e57af4`) completed successfully for Android and Windows after correcting screenshot publication from detached checkouts. This verifies the automated native build/test/package steps, not manual headphone/device/signing checks. That run was for 0.2.1; check the latest 0.2.2 native CI and device results before launch.

## Native updates

Both apps make an advisory HTTPS request to GitHub's latest-release API on launch (no more than once a day after a successful check) and may remind you about a newer stable version after a successful daily check. No download or install occurs without the user. The Android package must have the same application ID and signing key to update in place; otherwise Android refuses it. The Windows executable is portable: close Wave and replace the existing executable rather than keeping duplicate copies. User data is stored separately. Published test/unsigned packages may not be suitable as upgrades; check release notes and keep a backup. Offline or failed checks do not block playback.

### Daily Mix loading and sleep timers

While a mix is being prepared, web, Android and Windows show one quiet loading card. The visual motion follows the app and system animation preferences. Windows Playback settings offer a session-only sleep timer (15, 30 or 60 minutes), alongside Android's existing timer. Both pause playback rather than altering files. Android tracks elapsed time while its app state remains alive; neither platform promises an alarm after the app is closed or the process is killed.

### Remix collaborators and Mix tails

Remix credits each recognized collaborator independently on the web, Android, Windows and iOS. The web song list links each name separately; Android and Windows link the ranked artists, and iOS offers artist links in its recap. Ambiguous band names are intentionally kept together. Listening totals are unchanged.

On the web, a planned Mix overlap now reaches the outgoing song's audible end when the incoming song has enough room; otherwise it falls back to an ordinary overlap. This is a fade, not a synthesized echo or reverb. Sound can still depend on the source and browser; the result can still depend on the source and the browser.

The Android download endpoint skips test-only packages and selects the official package from a stable release, falling back to the known public release when necessary. Native builds remain separate from public releases; these source changes are not automatically available as downloads.

### User experience and iOS additions

The web copy screen now explains what is saved, what is not, how to keep the password and security code, and that recovery requires an empty web library. It does not imply that native apps can open web copies. The web welcome screen and empty native libraries clarify that Wave does not include songs.

iOS adds local, clearable recent searches and a session-only sleep timer. The timer pauses both players and is checked when playback runs or the app returns to the foreground; iOS may suspend the app, and it cannot operate after termination. The iOS file picker now copies selected files in small batches off the main interface, shows progress, saves each batch, and reports how many were added. It does not yet provide a folder picker or a resumable import after the app is closed. The app now includes device linking in Settings (an implementation of the same v2 pairing protocol); feature parity is in progress, and the Windows CI job runs the contract runner, the Release build and the WPF smoke on every push.
