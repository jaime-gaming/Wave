# Wave 0.3.0

**Prepared for publication, not yet released (documentation reviewed 30 December 2026).** The web client is served at [wave.jaime-gaming.com](https://wave.jaime-gaming.com); the native files are not attached to any published release - v0.3.0 is an unpublished draft on the [releases page](https://github.com/jaime-gaming/Wave/releases), and v0.2.2 remains the latest published release.

## Highlights

- Web imports can be cancelled mid-run; an import report lists the songs added, files already in
  the library, failed files with the reason, and the added audio bytes. Failed files can be
  retried without duplicating the library, and storage usage is shown next to the totals.
- Imports admit **Opus and WebM** audio in the web app and in every app picker: the web `accept`
  and extension checks, the Windows file dialog, the Android MediaStore/picker check and the iOS
  document picker all accept `.opus` and `.webm`, and the format wording across the apps and the
  guides matches. Legacy-format messaging now covers AAC, AIFF and AIF only.
- Windows 11 now offers the same import cancellation and report flow, storage byte totals in
  Settings → Storage, and up to five persisted recent searches with a Clear action. The Windows CI
  job passes the contract runner, the Release build and the WPF smoke.
- A cleaner web Home, a brief personal greeting and compact mobile collection shortcuts.
- Web playlist migration with review, progress, duplicate handling and manual YouTube match
  correction. Public lists and online results may be incomplete or unavailable.
- YouTube search requires an explicit result selection; player and interrupted-navigation
  safeguards improve reliability without downloading YouTube audio.
- Password-encrypted, device-signed backups with fingerprint review; the web restore merges into the existing
  library without overwriting existing records. Legacy backups are readable but unencrypted. Windows restores backups into the
  existing library without overwriting it. Android and iOS export and restore the same format into the existing library, with duplicate skipping and rollback on failure. See [backup safety](BACKUP_FORMAT.md).
- Device linking is wired into every app: Settings → Devices in the web player, the Windows app,
  the Android app and the iOS app, all on the same v2 pairing protocol (one-time code, six-digit
  safety check, on-request loans; see [pairing](PAIRING.md)). The web implementation is the
  reference; the natives are built and unit-tested in CI.
- More consistent native Home and library browsing, improved LRC support and listening cards on
  Android and iOS that share artwork and details, not audio.
- Fix Volume (BS.1770 LUFS loudness analysis with a balanced deadband and soft-knee peak limiting,
  `-11.0 LUFS` target) is ported from the web engine to Windows, Android and iOS. The apps analyse
  locally and lift quiet recordings without clipping. CI-built and unit-tested (iOS passes its
  simulator suite).
- The native Mix places its twelve-to-twenty-four-second overlap on the bar whenever both songs
  expose a tempo tag or steady LRC timings (the same pulse plan the web and iOS use), and falls
  back to the automatic window otherwise. Like iOS, the automatic Mix does not skip the incoming
  song's intro - only the overlap is bar-aligned. CI-built and unit-tested. The Windows, Android and iOS chrome now uses the same hue-226 colour tokens as the
  browser, including the immersive idle room glow following the current song's sleeve hue.
- Onboarding is quicker to drive: Enter advances the welcome flow (or finishes it), the flow
  greets you by name as soon as you type it, and the import status is a fused, non-interactive
  live region on the option that produced the result.
- `/start` is a simple alias for the web home page; it carries no setup behaviour of its own.
- Web playlist covers can be framed directly in the adjuster after choosing or dropping an image
  (drag to pan, wheel or pinch to zoom, keyboard shortcuts), and a new playlist can include songs
  inline. Creating one from a song starts with that song ticked. The create dialog is a short
  two-step flow (Details, then the Add songs sub-step); Back keeps the draft.
- Web share clips export as MP4 on every path, including the MediaRecorder fallback, which now
  re-muxes its capture into MP4 instead of returning a `.webm` file.
- The promo film, its workflow and capture/render tooling, and the packaged `wave-promo.mp4` are
  removed; the release no longer ships a video asset.
- Album songs can be reordered in place on the web when Album order is selected and the search is
  clear. The saved album order is kept for later listings and backups. Album rows keep the raised
  card background they had before the reordering work, and the Album artist suggestions show the
  artist's locally known photo next to the name.
- The web Album artist editor accepts multiple artists as chips, with suggestions from artists
  credited on other songs from the same album.
- Artist photo search falls back to Wikipedia when Deezer has no match: the Worker fetches the
  local-language article summary (English as a fallback) with a descriptive user agent and strict
  validation (standard article pages, an artist-like description, a matching page title and a
  Wikimedia-hosted thumbnail over HTTPS). Both services now tolerate accents and featuring credits
  when matching, and the button says the artist name is sent to Deezer and Wikipedia.
- Word-by-word lyrics work again for NetEase, whose search endpoint now answers with an encrypted
  payload the app could not read. The Worker and the browser path search through the current
  encrypted weapi flow; Kugou remains the secondary source and LRCLIB the line-synced fallback.
- The idle listening scene morphs from the ordinary player instead of cutting in: on every
  platform the cover, credits, Mix cue, timeline, lyrics surface and ambient background travel
  between the expanded layout and the immersive room (web ghost morph, SwiftUI
  `matchedGeometryEffect`, Compose `SharedTransitionLayout`, WPF FLIP). Any input wakes the
  ordinary layout.
- Optional TURN relay for restrictive networks: the pairing rendezvous can mint ephemeral TURN
  credentials (`POST /api/pair/turn`) - from a self-hosted coturn (`TURN_SECRET`/`TURN_HOST`) when
  configured, otherwise from the managed Cloudflare Realtime TURN backend
  (`TURN_KEY_ID`/`TURN_API_TOKEN`); coturn wins when both are set. Minting is rate-limited per
  source IP and the granted TTL is clamped; any upstream failure answers HTTP 502 and every app
  falls back to STUN-only, so linking is unchanged when TURN is not configured. See
  [TURN](TURN.md).
- Windows 11: the immersive idle room scales down to short windows instead of clipping and never
  covers the import overlay; the Settings sub-screens were rebuilt in the shared design language
  with sliding toggles that honor reduced motion; the devices page highlights the pairing and
  safety codes and no longer repeats its title; the sticky browse heading fades in instead of
  animating a discarded transform.
- The published site declares a Content-Security-Policy and matching response headers, served by
  the Cloudflare static-asset rules and the Worker with one identical policy (same-origin scripts,
  a hashed inline JSON-LD block, YouTube-only frames); the device-linking safety code and the
  received-file digest checks compare in constant time on every app, and the pairing rendezvous
  responses are size-bounded while reading. On the web, a pairing link too big for a QR symbol no
  longer aborts linking: the copy/share fallback keeps working, which matters when the pairing
  service is unreachable. The CSP is enforced by the deployed site;
  see [Validation](VALIDATION.md).

Features and libraries remain different across platforms.
See [Platforms](PLATFORMS.md), [Privacy](../PRIVACY.md) and [Validation](VALIDATION.md).

## Release assets

The 0.3.0 release publishes these assets, with these rules:

- **Wave.apk** - signed Android package. In-place updates over v0.2.2 require the release to be
  signed with the same persistent upload key. Verify with
  `apksigner verify --print-certs Wave.apk` and compare the signer certificate before installing.
- **Wave.exe** - self-contained single-file Windows 11 build. The tagged workflow requires the
  repository signing certificate; without it the release build fails by design rather than
  publishing an update-incompatible executable. If the executable is unsigned, Windows or the
  browser may warn - do not disable protections; verify the SHA-256 checksum published with the
  release.
- **iOS** - no IPA is produced. The source builds an unsigned device binary and simulator
  artifacts in CI; physical-device use needs separate signing. There is no App Store or
  TestFlight build of 0.3.0.
- The web client ships from the same source tag, but publishing the site is a separate Cloudflare
  Workers deployment; the tag does not deploy it.

## Upgrading

- Android updates keep their library and settings as long as the install uses the same signing
  identity. If the 0.3.0 APK was signed with a different key, Android refuses the update and the
  app must be uninstalled first - uninstalling deletes the app's stored copies, so keep your
  original files and any web backups.
- Windows: close Wave before replacing Wave.exe. Your library stays in the app's data folder; the
  originals are never touched.
- Web: the library lives in browser storage; clearing site data removes Wave's copies. Backups
  (see [backup safety](BACKUP_FORMAT.md)) are your migration and recovery path.

## Known limits

- Native device linking (Windows, Android, iOS) ships in this release on the same v2 protocol as the web reference.
- iOS has no signed build; simulator and unsigned device artifacts only, distributed through the App Store path when signing is available.
- Windows, Android and iOS restore encrypted backups into the existing library with duplicate skipping and rollback on failure. Cross-platform round trips between the web and the native apps have not been verified end-to-end.
- Opus and WebM imports are accepted and stored untouched; playback depends on the codecs available to the browser or app (Safari does not play either natively in `<audio>`).
- YouTube, lyric and metadata providers are third parties; availability and terms vary by region
  and change without notice. Wave does not download YouTube audio.
- Accessibility keeps improving: keyboard, screen-reader, large-text and reduced-motion coverage is expanding every release.
