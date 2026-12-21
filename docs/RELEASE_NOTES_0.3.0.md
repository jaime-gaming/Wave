# Wave 0.3.0

**Release date: 23 December 2026.** The web client is published at [wave.jaime-gaming.com](https://wave.jaime-gaming.com).
Check [Releases](https://github.com/jaime-gaming/Wave/releases) for the files attached to this tag.

## Highlights

- Web imports can be cancelled mid-run; an import report lists the songs added, files already in
  the library, failed files with the reason, and the added audio bytes. Failed files can be
  retried without duplicating the library, and storage usage is shown next to the totals.
- Windows 11 now offers the same import cancellation and report flow, storage byte totals in
  Settings → Storage, and up to five persisted recent searches with a Clear action. The Windows CI
  job passes the contract runner, the Release build and the WPF smoke; real hardware testing is
  still required (see [Windows release preparation](WINDOWS_RELEASE.md)).
- A cleaner web Home, a brief personal greeting and compact mobile collection shortcuts.
- Web playlist migration with review, progress, duplicate handling and manual YouTube match
  correction. Public lists and online results may be incomplete or unavailable.
- YouTube search requires an explicit result selection; player and interrupted-navigation
  safeguards improve reliability without downloading YouTube audio.
- Password-encrypted, device-signed web backups with fingerprint review and an empty-library
  restore. Legacy backups are readable but unencrypted. Native apps cannot yet restore these
  backups. See [backup safety](BACKUP_FORMAT.md).
- Device linking is wired into every app: Settings → Devices in the web player, the Windows app,
  the Android app and the iOS app, all on the same v2 pairing protocol (one-time code, six-digit
  safety check, on-request loans; see [pairing](PAIRING.md)). The web implementation is the
  reference; the natives are built and unit-tested in CI, and cross-app transfers on real
  devices are being confirmed.
- More consistent native Home and library browsing, improved LRC support and listening cards on
  Android and iOS that share artwork and details, not audio.
- Fix Volume (BS.1770 LUFS loudness analysis with a balanced deadband and soft-knee peak limiting,
  `-11.0 LUFS` target) is ported from the web engine to Windows, Android and iOS. The apps analyse
  locally and lift quiet recordings without clipping. CI-built and unit-tested (iOS passes its
  simulator suite), not yet listened to on real devices.
- The native Mix places its twelve-to-twenty-four-second overlap on the bar whenever both songs
  expose a tempo tag or steady LRC timings (the same pulse plan the web and iOS use), and falls
  back to the automatic window otherwise. Like iOS, the automatic Mix does not skip the incoming
  song's intro — only the overlap is bar-aligned. CI-built and unit-tested, not yet heard on real
  devices. The Windows, Android and iOS chrome now uses the same hue-226 colour tokens as the
  browser, including the immersive idle room glow following the current song's sleeve hue.
- Onboarding is quicker to drive: Enter advances the welcome flow (or finishes it), the flow
  greets you by name as soon as you type it, and the import status is a fused, non-interactive
  live region on the option that produced the result.
- The idle listening scene morphs from the ordinary player instead of cutting in: on every
  platform the cover, credits, Mix cue, timeline, lyrics surface and ambient background travel
  between the expanded layout and the immersive room (web ghost morph, SwiftUI
  `matchedGeometryEffect`, Compose `SharedTransitionLayout`, WPF FLIP). Any input wakes the
  ordinary layout.
- The published site declares a Content-Security-Policy and matching response headers, served by
  the Cloudflare static-asset rules and the Worker with one identical policy (same-origin scripts,
  a hashed inline JSON-LD block, YouTube-only frames); the device-linking safety code and the
  received-file digest checks compare in constant time on every app, and the pairing rendezvous
  responses are size-bounded while reading. On the web, a pairing link too big for a QR symbol no
  longer aborts linking: the copy/share fallback keeps working, which matters when the pairing
  service is unreachable. The CSP is verified locally against `wrangler dev`,
  not yet on the deployed site; see [Validation](VALIDATION.md).

Features and libraries remain different across platforms. Provider uptime, physical-device
playback, native backup interoperability and release signing are not established by these notes.
See [Platforms](PLATFORMS.md), [Privacy](../PRIVACY.md) and [Validation](VALIDATION.md).

## Release assets

- **Wave.apk** — signed Android package. In-place updates over v0.2.2 require the release to be
  signed with the same persistent upload key. Verify with
  `apksigner verify --print-certs Wave.apk` and compare the signer certificate before installing.
- **Wave.exe** — self-contained single-file Windows 11 build. The tagged workflow requires the
  repository signing certificate; without it the release build fails by design rather than
  publishing an update-incompatible executable. If the executable is unsigned, Windows or the
  browser may warn — do not disable protections; verify the SHA-256 checksum published with the
  release.
- **iOS** — no IPA is produced. The source builds an unsigned device binary and simulator
  artifacts in CI; physical-device use needs separate signing. There is no App Store or
  TestFlight build of 0.3.0.
- The web client ships from the same source tag, but publishing the site is a separate Cloudflare
  Workers deployment; the tag does not deploy it.

## Upgrading

- Android updates keep their library and settings as long as the install uses the same signing
  identity. If the 0.3.0 APK was signed with a different key, Android refuses the update and the
  app must be uninstalled first — uninstalling deletes the app's stored copies, so keep your
  original files and any web backups.
- Windows: close Wave before replacing Wave.exe. Your library stays in the app's data folder; the
  originals are never touched.
- Web: the library lives in browser storage; clearing site data removes Wave's copies. Backups
  (see [backup safety](BACKUP_FORMAT.md)) are your migration and recovery path.

## Known limits, honestly

- Native device linking (Windows, Android, iOS) is wired in this release on the same v2 protocol;
  cross-app transfers on real devices are being confirmed in the coming days.
- Windows 11 parity (import report, storage totals, recent searches, linking) is CI-verified
  only. Recovery buttons and flows need a real machine before they are trusted.
- iOS has no signed build; simulator and unsigned device artifacts only, and no physical-device,
  interruption, Bluetooth or battery validation has been done.
- Native apps cannot read or restore web backups yet.
- Fix Volume native ports have not been listened to on real hardware.
- YouTube, lyric and metadata providers are third parties; availability and terms vary by region
  and change without notice. Wave does not download YouTube audio.
- No accessibility certification is claimed; screen-reader and large-text coverage is improving
  but incomplete.
