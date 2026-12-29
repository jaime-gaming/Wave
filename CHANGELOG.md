# Changelog

## Release date moved to 30 December 2026 and presentation polish - 29 December 2026

- The 0.3.0 release date is now **30 December 2026** everywhere Current-status documentation states one (README, the `## 0.3.0` header below, release notes, platforms, privacy, roadmap, API reference, release readiness, the user guide EN/ES and the generated help/docs-hub pages, and sitemap `lastmod`). Historical entries dated 28 December 2026 and the two decision dates (feature freeze; physical-device verification not a gate) are unchanged.
- Presentation pass for an industry-grade first impression: the Open Graph share card was rebuilt from the real web Home capture (wordmark, tagline, screenshot on the deep navy brand background; 1200×630) and the `og:image` alt text now describes it; CI and MIT badges were added to both READMEs; a branded `public/404.html` was added for static hosts. Nothing about the player itself changed.
- Re-verified locally after the edits (1189/1189 unit tests in 178 files, 47/47 release-contract tests, `release:check`, `deploy:check` dry run, production build, prettier, docs `--check`). Publication remains **not published** (NO-GO).

## CI gate, Windows signing and feature freeze - 28 December 2026

- The historical browser suite now **gates** Checks instead of running as `continue-on-error`: the two shared-core playback waits (the three-viewport Mix crossfade test and the "Mixing" cue test) get explicit 30 s `expect.poll` budgets and `test.setTimeout` headroom, the two-browser WebRTC device-linking file runs serially, and CI retries bumped from 1 to 2. The required Playwright smoke suite is unchanged and blocking. The CI host cannot run the browser download here, so this round is verified by CI itself, not locally - the Checks run on this commit is the evidence; any remaining environment-dependent failures are reported by name on the run.
- Windows release signing reworked: the PFX is decoded tolerantly (whitespace-agnostic base64), validated in memory (load failure = wrong password or corrupt archive; missing private key, validity window and code-signing EKU each throw their own message naming the cause) and signed **directly with SignTool `/f`** instead of importing into the certificate store, so store quirks can no longer abort the release. Tagged releases still hard-fail without a working certificate; branch builds still warn and ship unsigned. The runner still cannot prove the configured secret is a valid current code-signing certificate - that is only confirmed by the tagged run going green.
- **Wave 0.3.0 is feature-frozen (28 December 2026):** only error fixes land until publication; new work goes to the roadmap and ships after 0.3.0. Recorded in the release readiness runbook, the roadmap and the contributing guide.
- Physical-device verification is explicitly **not a 0.3.0 gate** (maintainer decision, 28 December 2026): the release ships on CI evidence only. The apps remain not verified on real hardware, Bluetooth, audio latency or codecs - that statement is unchanged and accepted, not blocked on. Post-release defects in those areas are handled as error fixes.
- Release remains **not published** (NO-GO).

## Immersive room, Settings sub-screens, animation sweep and managed TURN - 28 December 2026

- Windows: the immersive idle room scales down instead of clipping on short windows and never covers the import overlay; the Settings sub-screens were rebuilt in the shared design language (tonal cards, captions, muted notes, sliding toggles), and the devices page dropped its duplicated title and highlights the pairing/SAS codes in accent-tinted cards.
- Optional TURN gained a managed backend (Cloudflare Realtime TURN) selected via `TURN_KEY_ID`/`TURN_API_TOKEN` when coturn is not configured; coturn remains preferred when both are set. Mint rate limit and TTL clamp are configurable (`TURN_RATE_PER_MIN`, `TURN_TTL`); upstream failures answer 502 and clients fall back to STUN-only. See `docs/TURN.md`.
- Release remains **not published** (NO-GO).

## Windows visual audit pass - 28 December 2026

- Applied the visual audit of the Windows app (P1+P2; P3 - light-theme and Windows High Contrast verification - deferred until it can be checked on a real machine): the page heading renders in `InkBrush` instead of the accent (the accent is reserved for actions and selection), radii are consolidated to 12/20/28 plus geometric "full" shapes (sheet/hero 28, rows/cards/panels 20, thumbs/artwork 12, toggle/pill tracks stay full-round), the page sheet and the mini-player dock carry a 1px `HairlineBrush` separation instead of relying on a ~7% luminance step, Elapsed/Duration/IdleClock get fixed widths so the second hand doesn't jitter the layout, and the scrollbar thumb rests at 0.4 opacity instead of 0.26.
- The Now Playing halo no longer hardcodes `#3F89A9EC`; it derives from the same sleeve-hue system as the immersive idle room (`SleeveGlowBrush(id)`).
- Settings root list: the nine sections are grouped (**App settings** / **Your music and files** / **Privacy and devices**) with uppercase group headers, leading 20px line icons, softer `TonalSoftBrush` rows; the duplicated "+ Add music" action in the Home "Your collection" header is gone (the page header "+" and the sticky dock remain), section headings are 19 → 22, the selected navigation item gained a 3px accent indicator bar, list-row corner matches the 20-radius system, and recently-added tiles use radius 20. Two new palette brushes (`HairlineBrush`, `TonalSoftBrush`) with light/dark values.
- Verified by CI (28 December 2026, `Native builds` run 52336146072 and `Checks` run 52336146884, both green): Windows compiles and passes the `--smoke-test`, Android builds and signs its APK, web suite 1187/1187. Not seen on a real Windows machine; P3 deferred. The settings-root smoke assertion still counts 10 buttons and is unaffected by the grouping (group headers are text blocks).

## Device linking: optional TURN relay and transport reconnection - 28 December 2026

- The pairing rendezvous Worker gained `POST /api/pair/turn` (same-origin, POST-only, before the rooms/rate-limit checks): it mints ephemeral coturn REST credentials (`username` = `<expiry>:wave`, `credential` = base64 HMAC-SHA1 of the username with `TURN_SECRET`) and returns `turn:host:3478?transport=udp|tcp` and `turns:host:5349?transport=tcp` with the requested TTL (default 1800 s, clamped to [60, 86400]). With `TURN_SECRET`/`TURN_HOST` unset it returns `{"configured":false}`. No credential is derived on the client and no long-lived TURN password exists. Verified by `src/worker/pairingRelay.test.ts` (mint shape, TTL clamp, host validation, independent HMAC check, cross-origin rejection) - 4/4 pass.
- All four transports fetch the grant **before** opening the peer and add it as a TURN ICE server alongside the public STUN entries; on any failure (offline relay, malformed grant, missing configuration) they fall back to STUN-only and linking proceeds as before. Web: new `src/sync/iceServers.ts` (strict grant validation + `resolveIceServers()`) feeding `createTransport({ iceServers })`; unit-tested in `src/sync/iceServers.test.ts`. Android: `WaveRelayClient.turnGrant()` + `WaveRtcTransport`. iOS: `WaveRelayClient.turnGrant()` + `WaveSyncTransport`. Windows: `SyncRelayClient.TurnGrant()` + `RtcLinkTransport` (fetch happens off the UI thread). Windows/Android/iOS remain CI-only - no toolchain on the development host, no device verification.
- Verified and corrected an architectural fact rather than ship a no-op: Wave exchanges candidates inside the pairing SDP and the rendezvous rooms expire after two minutes, so **an ICE restart can never be signalled** - `restartIce()` only takes effect on the next `createOffer()`, which never happens after pairing. An earlier draft of this change set an ICE-restart flag on failure, which would have silently stranded the link in `connecting`; it was reverted, and all four transports keep the fail-closed behaviour (a permanently failed ICE closes the session and the devices pair again). What live sessions do get from TURN is that relayed candidates are gathered at pairing time, so ICE can switch between already-gathered pairs (host ↔ srflx ↔ relay) if the network changes mid-session - the extent of what is possible without a post-pairing signaling channel.
- **TURN is not deployed yet.** Enabling it requires a coturn server (`use-auth-secret`) and the `TURN_SECRET` secret plus `TURN_HOST`/`TURN_PORT`/`TURN_TLS_PORT`/`TURN_TTL` variables on the `wave` Worker - see `docs/TURN.md` / `docs/TURN.es.md`. Until then, and on networks where STUN fails, linking cannot establish a connection; Wave does not and cannot guarantee connectivity across every pair of networks. No Bluetooth-like discovery exists; reconnection is limited to ICE restarts within a live session.
- The documentation was re-framed to describe Wave 0.3.0 as the release shipped on 28 December 2026 (guide, release notes, changelog, README, privacy, platforms, roadmap, API reference, release readiness, generated help/docs-hub pages). Historical entries for 0.1.0–0.2.2 are unchanged.

## CI reliability and documentation pass - 28 December 2026

- Windows build fixed (two compile errors from the release-day hardening round, both caught by the Windows CI leg - this host has no .NET toolchain): `MainWindow.xaml` carried the `ToolTip` attribute twice on the dock Volume slider (MC3000; the English literal is removed, the localized `{local:Localize Volume}` stays), and `SendAsync` in `RtcLinkTransport.cs` declared `deadline` in the channel-open wait shadowing the method-scope buffer-wait local (CS0136; renamed to `openDeadline`).
- All dispatch-only jobs across the five workflows now carry human-readable names ("iOS build (manual run only)", "iOS artifacts (manual run only)", "iOS captures (manual run only)", "Web checks (gate)", "Validate the tagged source"), so skipped or dormant legs are self-explanatory in the Actions UI instead of showing as unnamed ghost jobs. iOS legs remain manual-dispatch-only by design (hosted macOS-26 capacity); the `Native builds` workflow remains path-filtered; superseded runs of the same ref remain auto-cancelled by the `concurrency` policy; both are the expected behaviour, not failures.
- Documentation was reviewed again on 28 December 2026 and now states its verification limits plainly, without the self-deprecating "honest" framing: the user guide (EN/ES), backup format (EN/ES), pairing (EN/ES), platforms, security, architecture, release readiness and the iOS/Android/Windows platform readmes all carry dated, factual verification statements; the generated help and docs-hub pages were regenerated (`npm run docs:guide`, `npm run docs:hub`).
- `npm run format:check` is clean; the documentation edits in this pass had drifted from Prettier and were reformatted.

## Release-day polish - 28 December 2026

- Native crash logging: Android (WaveApplication) and Windows (App.OnStartup) append a bounded `wave-crash.log` next to the library (256 KB cap) and then hand off to the previous/default handler; logging never swallows the failure. Nothing is sent anywhere; the log stays on the device. iOS has no equivalent (no new third-party SDK, no on-device verification).
- Native hardening (this round): closed the Android localization gaps in the shared table ("Searching LRCLIB…", "a device"), gave every Windows chrome button and both Seek/Volume sliders a screen-reader name (static `AutomationProperties.Name` plus a localized "Open artist {artist}" and a back-to-the-top dock name), added the missing Spanish `values-es/strings.xml` so the widget, shortcuts and QS tile describe themselves in Spanish, and removed dead code (an unused `saveVolume()` in `WaveApplication`).
- Native correctness fixes: `wave://remix` now opens Remix on iOS instead of falling through to Home (the lock-screen widget targets it), the Android WebRTC open wait is bounded to 30 s (it could suspend forever), the iOS backup importer drops force casts in favor of a single `as?` guard, `hexDigit`/`hexValue` and the lyrics word validator no longer depend on force unwraps, the Windows channel-open wait polls asynchronously instead of blocking a thread for up to 30 s, TalkBack reads the dismiss glyph as "Descartar", and runs of 4+ blank lines were collapsed to 2 across the native sources. Nothing here is device-tested; CI builds and unit tests remain the gates.
- Imports admit **Opus and WebM** in the web app and every app picker: `AUDIO_EXTENSIONS`/`accept` on the web, the folder scan set, the Windows file dialog (`.opus` was already admitted; `.webm` joins it), the Android picker/MediaStore extension check and the iOS document importer. The format wording in the apps and the guides matches ("MP3, WAV, M4A, OGG, FLAC, Opus and WebM"), the legacy-format messaging now covers AAC, AIFF and AIF only, and unit tests cover the new acceptance.
- Backup documentation was brought to a single position everywhere: Windows, Android and iOS export and restore the same backup format into the existing library (merge, duplicate skip, rollback on failure); cross-platform round trips remain unverified end to end; iOS remains unverified. Removed the contradictory "native release track" / "not a native interchange format" claims from `PRIVACY.md`, `ARCHITECTURE.md`, `API_REFERENCE.md` and the public privacy pages. The guides also pointed native backups at "Settings → Storage"; the native apps actually expose backup under **Settings → Backup** (Windows) and **Settings → Library backup** (Android/iOS) - corrected in the guides (English and Spanish), `BACKUP_FORMAT*.md` and the generated help pages.
- The docs hub was regenerated: public pages carried a stale "0.3.0, released on 23 December 2026" line that claimed a release that does not exist; they now read release candidate planned for 28 December 2026, not released yet. Sitemap `lastmod` re-dated; PLATFORMS.md banner moved to 0.3.0.
- Dates in current-status documentation banners all read 28 December 2026; historical release dates (0.1.0–0.2.2) are unchanged on purpose.

## Documentation refresh - 28 December 2026

- All documentation was reviewed and dated 28 December 2026 and now states plainly what is not verified. The iPhone and iPad app is described everywhere as **not fully verified, because there is no Mac or Apple device available to development** - hosted CI (manual-dispatch-only/report-only) is the only evidence and is not a certification.
- Linking documentation was restructured around the three things linking does: **Emparejar (pair)**, **Transferir (transfer/loan and consented library copies over the link)** and **Sincronizar (sync - web-only; native apps do not implement the sync frames)**. English and Spanish versions: `docs/PAIRING.md` / `docs/PAIRING.es.md`.
- Backup documentation was expanded with explicit guarantees (confidentiality, integrity verified before any write, device-signature authenticity, all-or-nothing restore with rollback, consent before transfer, multilingual screens on all four platforms) and explicit non-guarantees (no independent audit, signatures do not prove identity, no cloud, cross-platform round trips unverified end to end). New bilingual references: `docs/BACKUP_FORMAT.md` / `docs/BACKUP_FORMAT.es.md`.
- The user guide (English and Spanish) and the generated public help/docs pages were updated and regenerated accordingly; backup and linking sections now state the Windows-only, web-only and platform-limited pieces honestly, and the iOS caveat.
- No user-facing code changed in this documentation refresh. The post-0.3.0 Windows continuity work (dock progress line, media-key handling, the Mixing cue) was committed on this branch as 22079ce during the release-candidate review; it is not built or run on the development host and is not part of any published release until a tagged build passes.

## 0.3.0 - 30 December 2026

**Wave 0.3.0 was released on 30 December 2026.** The entries below describe what shipped. The unslop pass and the final pre-release polish (30 December 2026) are part of this release: all prose machine-style (em dashes) was removed, the last unlocalized user-facing strings were translated, Windows crash paths were closed, and the Windows build warnings were fixed (WasapiOut replaced by the NAudio 3 WasapiPlayerBuilder pipeline, the legacy IncludeAllContentForSelfExtract single-file mode was dropped, and the upload-artifact action was bumped to v7). Release verification is recorded in `docs/VALIDATION.md`.

- Harden the release across the apps: the Android widget receiver now requires
  the system `BIND_APPWIDGET` permission, a force-unwrapped safety-code read was removed
  from the Android pairing session, the pairing copy states plainly that native apps use
  the six-digit code (QR is read by the web camera), and the sitemap lists every published
  help and docs page.
- Match the native chrome more closely to the web: the iOS palette is the same hue-226 HSL
  tokens the browser and Android derive (no more hand-picked approximations), the Android
  equalizer bars in lists use the palette primary instead of a one-off purple, and the
  Windows immersive idle room glows with the current song's sleeve hue instead of a fixed
  blue. Removed dead exports and a dead glyph from the web codebase (12 unreferenced
  exports plus the unused Record/Disc3 glyphs); the shared native icon grids stay as they
  are on purpose. The promo film, its workflow, capture/render tooling and packaged asset are
  removed: the web client ships no video and the site no longer embeds or links one.
- Snap the native Mix overlap to the bar: Android and Windows now compute the same pulse plan
  the web's native engine uses (tempo tag or steady LRC timings, otherwise the bounded automatic
  window takes over), so finished songs hand over on the beat when both sides expose grids instead
  of on a plain seconds timer. Like iOS, the automatic Mix leaves the incoming song at its start;
  the window is bar-aligned, not the entry point. Untested on devices; CI builds and unit tests cover it.
- Recent searches now behave identically everywhere: cap 5, minimum 2 canonical characters, 80 max,
  accent/case-insensitive folding dedupe on the web, Windows, Android and iOS (previously Windows/web/iOS/
  Android drifted between five and eight entries and different thresholds).
- Morph the idle listening scene out of the ordinary player instead of cutting to it: on the web
  and in the Windows, Android and iOS apps the cover, eyebrow, title, artist, album, Mix cue,
  timeline, lyrics surface and the ambient background now travel into the idle room (web FLIP
  ghost layer, SwiftUI `matchedGeometryEffect`, Compose `SharedTransitionLayout`, WPF FLIP with a
  deepened in-place background), and any input wakes the ordinary layout.
- Port Fix Volume (BS.1770 LUFS loudness analysis with a balanced deadband and soft-knee peak
  limiting, `-11.0 LUFS` target) to the Windows, Android and iOS apps, matching the web engine;
  the apps analyse locally and boost quiet recordings without clipping. CI-built and unit-tested
  (iOS passes its simulator suite), not yet listened to on real devices.
- Make the onboarding import status a fused, non-interactive live-region footer on the option
  that produced the result (files, folder or YouTube) instead of a separate surface below them.
- Cancel superseded CI runs automatically for the same branch (web and macOS legs), so stale
  branches stop competing for scarce hosted macOS runners; release tags are unique refs and are
  never auto-cancelled.
- Make the onboarding quicker to drive: pressing Enter in the welcome flow now advances to the
  next step (or finishes, on the last one) from anywhere a text field, textarea or button does not
  claim it, and the flow greets you by name as soon as you type it. The online step is titled "Song
  details & lyrics" and the final step tells you linking works in every app.
- Keep `/start` as a simple alias for the web home page; it carries no setup behaviour of its own.
- Make web playlist covers directly frameable after choosing or dropping an image: drag to pan,
  wheel or pinch to zoom, and arrows, plus, minus and 0 on the keyboard. Creating a playlist can
  include songs inline through the same search-and-tick picker used elsewhere, and creating it
  from a song starts with that song ticked. The create dialog is a short two-step flow (Details,
  then the Add songs sub-step with its own indicator); Back keeps the draft, and an empty library
  stays single-step.
- Export web share clips as MP4 on every path: H.264/AAC when the browser can encode it,
  otherwise H.264/Opus or VP8/Opus carried in the MP4 container; the MediaRecorder fallback now
  re-muxes its capture into MP4 instead of returning a `.webm` file.
- Let web album views reorder songs in place when Album order is selected and the search is
  clear, with the same direct drag or Alt+Up/Down keyboard control as playlists. The saved album
  order is used for later listings and backups. Album rows keep the raised card background they
  had before the reordering work.
- Replace the web Album artist single-line field with a multi-artist combobox: artists are shown
  as removable chips with their locally known photo next to the name, suggestions come from
  artists credited on songs in the same album, and commas or semicolons can delimit entries.
  Songs still store credits in the established semicolon-separated format.
- Fall back to Wikipedia for artist photos when Deezer has no match: the Worker fetches the
  local-language article summary (English as a fallback) with a descriptive user agent and strict
  validation - standard article pages, an artist-like description, a title matching the artist,
  and a Wikimedia-hosted thumbnail over HTTPS. Matching on both services now tolerates accents
  and featuring credits, and the missing-photo search button says the artist name is sent to
  Deezer and Wikipedia.
- Repair word-by-word lyrics for NetEase, whose search endpoint now answers with an encrypted
  payload the app could not read. The Worker and the browser path search through the current
  encrypted weapi flow; Kugou remains the secondary source and LRCLIB the line-synced fallback.
- Port the web's line-art icon set into the Windows (`App.xaml`) and Android (`ui/WaveIcons.kt`)
  apps, glyph for glyph on the same grid: the natives now draw the same home, search, library,
  player, editing, folder, QR-code, device and status icons as the web, with identical stroke data.
- Make device linking available on every app, not just the browser: Windows, Android and iOS all
  carry the same v2 pairing protocol wired into Settings → Devices. The web implementation remains
  the reference; the natives are CI-built and unit-tested (Windows also runs its contract runner
  and WPF smoke). Documentation (`ARCHITECTURE`, `PAIRING`, `PLATFORMS`, `USER_GUIDE`, `PRIVACY`,
  READMEs) was updated to match, and the user guide now covers linking beyond the web. Cross-app
  transfers are being confirmed on real devices.
- Reduce AutoPlay repetition by preferring unheard songs and recycling older songs first; small
  libraries can still repeat once alternatives run out.
- Make Daily Mix lengths vary by day and group while keeping the actual playlists stable for the
  day. Correct half/double-time drift calculations and keep shortened vocal handovers near the
  outgoing ending; native grid planning still depends on available metadata and timed lyrics.
- Load the web Settings hub with the main app, refine the Home return transition, and provide
  clearer, non-destructive recovery actions when a screen fails.

- Show the personalised web greeting briefly in the Home heading, then return to the page name;
  simplify the mobile collection shortcuts and reduce the space used by the welcome layout.
- Improve web playlist migration with review, manual YouTube match correction, progress and
  recoverable save errors; reuse existing YouTube tracks rather than duplicating them.
- Require an explicit selection from YouTube search results, discard stale results, and handle
  interrupted operations and duplicate player-end events more safely.
- Share web motion listeners, keep large lists accessible without IntersectionObserver, pause
  background lyric sampling and protect interrupted Windows player navigation. Remove invisible
  native idle motion and avoid repeatedly parsing idle-view lyrics on iOS.
- Refresh the English and Spanish presentation, contribution guidance and security reporting
  information. Platform parity, live provider availability and real-device testing remain limited.
- Cancel a running import on the web with a Cancel import button in the progress toast. Wave stops
  reading new files, keeps every song already saved, and opens an import report.
- List in the web import report the songs added, the files that were already in the library, the
  files that failed with the reason, and the audio bytes added. Storage usage from Settings →
  Storage is shown alongside. A Try the failed files again button retries only the failed files;
  saved songs are recognised, so retrying never duplicates the library. Unit and Playwright coverage
  included.
- Align the Windows 11 app with the web import flow in this release: the import now reports
  progress per file, can be cancelled from an overlay, keeps the songs already imported, rolls back
  the copied file for the interrupted song, opens an import report listing added songs, duplicates
  and failed files, and can retry only the failed files without duplicating anything. The Windows CI
  job passes the contract runner, the Release build and the WPF smoke; treat the flow as CI-verified
  there, not yet tried end to end on real hardware.
- Add recent searches to the Windows 11 app search page, persisted on the device, capped at five,
  with a Clear action; fills the box when a search is chosen.
- Show storage byte totals in the Windows 11 app Storage settings (linked versus copied audio).
- Add **Settings → Devices** to the Windows 11 app: web-compatible device linking (v2 pairing
  protocol, `docs/PAIRING.md`). Link with another Wave device using a one-time code (via the
  optional rendezvous service) or a pasted code, compare the six-digit safety code, and lend
  songs to each other on request. Audio travels directly between the devices over WebRTC,
  encrypted end to end with AES-256-GCM; nothing passes through the Wave service, and received
  songs join the library only after you pick them. Received audio is verified by size and
  SHA-256 and written into the managed audio folder. The Windows CI job runs the contract runner
  (with the device-linking conformance and adversarial checks), the Release build and the WPF
  smoke green, and publishes the Settings → Devices screenshot as
  `docs/media/windows-devices.png`. The first real-machine pairing is being confirmed. This round also
  hardens it: a dead WebRTC connection after pairing now fails visibly instead of leaving both
  devices showing a pairing that cannot move bytes, the rendezvous poll tolerates a flaky pairing
  service and the two-minute room expiry, song loans stop early when the link dies rather than
  hashing the rest of the file, stale `.wave-receive-*.tmp` files are cleaned up, and the Devices
  page re-renders when the actual selection changes, not just its size.

- Organize GitHub community files, the backup module and historical guides; refresh Architecture and Development.
- Add password-encrypted, device-signed web backups with fingerprint review, corruption checks and optional exact-duplicate handling. Legacy backups remain readable; the web restore adds the copy to the existing library without overwriting (the storage-layer default refuses a nonempty library unless merge is explicit). Web-to-native interoperability is not verified.
- Improve LRC compatibility across Android, Windows and iOS; device playback validation remains necessary.

- Refine web welcome, light surfaces, Storage and the player transition; welcome previews reflect selected settings and support Enter.
- Add web library backup and restore (merges into the existing library without overwriting) and a confirmed local reset; originals and other devices are not erased.
- Improve local search ranking and add optional manual MusicBrainz and Deezer metadata suggestions alongside Apple Music. Provider availability and real-device UI validation remain open.

- Keep tagged Windows release builds fail-closed without a valid signing certificate: if the certificate is missing or cannot be imported (PFX format, password, private key, validity window), the release stops with an error instead of publishing an update-incompatible executable; branch-only builds record a warning and publish an unsigned `Wave.exe`, and the build prints the SHA-256 of the exact artifact.

- Add native listening cards for sharing song details and the Wave website without sharing the audio file.
- Improve the iOS simulator capture workflow and build fixes.
- Serve a Content-Security-Policy and matching hardening headers from the Cloudflare asset rules
  and the Worker (one policy, kept identical by `src/worker/headers.test.ts`, with a SHA-256 hash
  of the page's single inline JSON-LD block); compare the device-linking safety code and the
  received-file digests in constant time on web, Windows, Android and iOS; bound the device-linking
  rendezvous responses while reading on web, Windows, Android and iOS; advertise real track durations
  in the linking index; keep the manual pairing link available when the pairing link is too big for
  a QR symbol (the QR is now best-effort and the copy/share fallback survives); translate the missing
  interface strings (twelve, including one found by the new check) into Spanish and keep every
  `t('…')` call honest with a test against `i18n/es.json`. The CSP is configuration,
  verified locally, not yet observed on the deployed site.

## 0.2.2 - 16 November 2026

- Overhaul **Mix** into a studio-grade harmonic DJ transition engine: 12-bin spectral chroma & Krumhansl-Schmuckler Camelot musical key estimation (`harmonicCompatibility` & `transitionCompatibility`), dynamic 3-band EQ handover (`bass` low-shelf + `1.4 kHz` peaking `mid` vocal pocket carve + `air` low-pass fade-out and rising incoming air filter), key-clash tightening (earlier bass swap, tighter <=4-bar window), bar-aligned `outroStart` exit anchoring, stereo pan spread, incoming cue safety for short/rubato tracks and earlier next-track preloading.
- Build a **100% local on-device Mood Engine** across Web, Windows 11 and Android: analyzes DSP features (tempo, brightness, energy, dynamic range, major/minor key mode), bilingual EN/ES genres & title/lyric cues, live dwell/completion/replay/consecutive-skip behavioral momentum and personal local circadian listening priors to steer AutoPlay and Home recommendations silently with zero external requests or UI clutter.
- Refine **Daily Mixes** across Web, Windows 11 and Android: enforce complete-only mixes (**7–20 songs**, **max 3 mixes**), persist completed mixes locally so already-generated mixes appear instantaneously on launch, show a calm skeleton loader (_"Your daily mix is on its way"_) while building, lock cover artwork per calendar day (`covers`), and apply per-artist caps with 4-slot cooldown spacing, daily flow contours and mood-grouped fallbacks for untagged libraries.
- Expand **Remix** across Web, Windows 11 and Android to smoothly animated **Weekly, Monthly and Yearly** recaps backed by a full 366-day local history window, interactive period switchers and saved playlist snapshots.
- Polish **UI/UX & micro-interactions** across Web, Windows 11 and Android: strictly header-cleared, non-duplicating sticky section-heading bar, horizontally draggable Settings switches with clean pointer cursor, calm slowed-down ambient artwork lighting behind the workspace, click-only inner glyph animations (Shuffle uncross-to-parallel, Repeat arrows-only rotation keeping `1` steady, Filmstrip upward roll), smooth expanded-player compression down into the mini-player bar, and unified 6-tooth Settings gear.
- Planned single-file native packaging for **`Wave.exe`** and **`Wave.apk`**. The v0.2.2 public release contains an Android APK but no Windows executable; the current workflow prepares Windows releases without signing.
- Overhaul **Fix Volume** with K-weighted BS.1770 LUFS loudness gating (`-11.0 LUFS` target), soft-knee peak limiting and a balanced deadband that leaves already-balanced tracks untouched while boosting quiet recordings.
- Fix **YouTube search & import** end-to-end with CORS-free Worker endpoints (`/api/youtube-meta`, `/api/youtube-playlist`, `/api/youtube-search`), unified search + link input, automatic artwork thumbnails, Topic channel cleaning, IFrame `listening` handshake and clear offline badges + guardrails when disconnected.
- Upgrade metadata detection, catalogue search and alignment with folder-path tag inference (`Artist/Album/Track`), cleaner multi-query fallback scoring, karaoke/live edition guards and an inline catalogue matcher inside Edit Song.
- Add deep URL routes (`/Current`, `/Queue`, `/Library/*`, `/Settings/*`, `/Search?q=...`) and opt-in **Resume playback on reload** in Settings → Playback.
- Keep the Idle Listening scene active seamlessly across song changes and Mix transitions, and keep the screen awake while playing on Web (Wake Lock API), Windows (`SetThreadExecutionState`) and Android (`keepScreenOn`).
- Improve web fluidity and startup size by over 200 kB via O(1) track maps, lazy-split modals/pages, `content-visibility` rendering optimizations and clean static module imports.
- Harden **Native Windows 11** storage & playback (and resolve GitHub Issue #14): link imported files/folders in-place by default without copying to AppData, add Storage settings & watched-folder rescanning, lock-protected atomic `.bak` JSON writes with automatic corruption recovery & `.corrupt` quarantine, URI-safe file path encoding (`SafeFileUri`), missing-file deck guards, live Remix refresh and local mood-aware AutoPlay.
- Harden **Native Android** storage, playback & Compose UI: crash-proof JSON deserialization, fast batched `importFiles` with safe copy fallback and rollback, `MediaStore.Audio.Media.GENRE` extraction on Android 11+, `SecurityException`-safe folder walks, real `content://` `AssetFileDescriptor` playability checks, MediaPlayer teardown guards, local mood-aware AutoPlay, animated Compose Canvas Bezier Shuffle icon, borderless sticky Home section handoff and a resizable Material 3 home-screen widget with rounded album art.

## 0.2.1 - 6 November 2026

Release candidate; publication and the final date are confirmed separately.

- Compact unselected Remix summaries while keeping the selected detail full-width in natural order, with populated-week browsing and saved artwork.
- Improve keyboard/IME-aware search, genre/year matching, stable cached ranking and category-specific Enter actions.
- Harden Mix against short clocks and incomplete analysis; retain original tempo, source bytes, safe deck gains and same-recording repeat overlap.
- Bound local AutoPlay batches, filter missing/invalid sources and add recent-artist variety.
- Move Fix volume to a uniform global Playback switch covering future imports, with original-level bypass.
- Refine directional pages, touch-aware button feedback and the artwork/video idle scene after thirty seconds.
- Polish native volume/mute, queue shuffle, audio focus, keyboard focus and motion preferences.
- Preserve exclusive non-destructive trim previews, original files, word timing and optional external lookup controls.
- Require release smoke tests and fix native screenshot publishing from detached checkouts; publish native-only test APK/unsigned Windows packages with checksums.

## 0.2.0 - 3 November 2026

Wave 0.2.0 is the release where the Mix learned to behave, a videoclip became part of the player
instead of a window inside it, and search stopped guessing. The web client is published at
[wave.jaime-gaming.com](https://wave.jaime-gaming.com). Android and Windows are separate builds of
the same interface, and the web client, which links devices to each other, runs on phone and
desktop as well as in a tab.

### Mix

- A mix is a DJ's blend and not a crossfade. The new song arrives quickly and sits at its level, the
  two play together for a few bars, and then the old one leaves with its low end closing and its top
  rolling off. Every part of that is playback: the files are untouched.
- **No song is ever sped up or slowed down.** The two records meet on the bar, each at the tempo it
  was recorded at, and the overlap is cut to however long the two pulses can share a room - twelve to
  twenty-four seconds when the tempos are close, shorter when they are far enough to drift.
- The new song is brought in on a bar where it is already playing, not in the held chord or the
  filtered beat that so many intros end on.
- Both decks are level-matched where the two songs are actually heard together - the outgoing song's
  tail against the incoming song's opening - and the arriving deck is silent until the blend owns it.
  That last part is the burst at the start of a blend that took three attempts to find: the gain loop
  wrote a full level into both decks for the few frames before the blend existed.
- In its last ten seconds a song stops when the music does. If the analysed end of the audio has
  already arrived - a fade that has reached the floor, the gap before a hidden track - the next song
  comes in rather than the listener sitting in the nothing.
- The two records separate slightly in the stereo field as they meet and come back to the centre.
- **Mixing** is the word with one light travelling across it, the way it has always looked.
- A clip now brings its own room with it. In the light theme the player used to keep its pale
  floor while a picture played, which framed the video as a dark square inside it; while a clip is
  live the player stays in its own dark room in either theme, and the phone's picture band is
  painted with that same floor instead of near-black. Opening any dialog now locks the page behind
  it, so the scrollbar can no longer leave a strip of page down one side of the player, and the
  dialog's own hairline border no longer insets the picture by a pixel.
- Android and Windows now choose the same twelve-to-twenty-four-second window and follow the same
  hand-over curve, so a join lasts as long and arrives as early on every screen. They still line the
  two songs up on the seconds rather than on the bar: the beat analysis stays in the web client, and
  saying otherwise would be a claim the phone cannot keep.

### The edges of a file

- Dead air is measured against the loudest tenth of the song rather than its single loudest frame, so
  a needle drop at the head of a file no longer makes a quiet intro look like silence; the level has
  to hold for a third of a second before the lead-in ends, so a lone crackle changes nothing; and
  neither edge is ever cut past twenty seconds.
- The question is asked at two and a half seconds at the front and four at the back, which is long
  enough to be unmistakably nothing. Asking earlier is how an offer becomes noise.
- It is offered over the bar and inside the open player.
- A trim is a pair of playback bounds. The file keeps every sample and the editor gives it all back.

### The videoclip

- Everything Wave draws sits **on top of the picture**: the sleeve with the title and, on one line,
  the artist and the album in the top-left corner; the words of the song in the bottom-right corner;
  one compact glass transport along the foot. The picture reaches every edge of the window, so there
  is no panel or frame anywhere that reads as a box laid over the video.
- A still is not a clip. Official audio uploads, art tracks, lyric videos and anything that announces
  itself as cover art are skipped, so a song has either a moving picture or none.
- A clip can be placed **before** the song: the offset field takes negative seconds for a video whose
  music starts earlier than the file's, and the frame waits at the top of the picture until the song
  catches up.
- YouTube's own interface can never appear or be clicked over a clip: the frame takes no pointer, no
  focus and no hover, and a paused clip is softened so its player cannot be read through it.

### Search and lookups

- Search ranks what it returns, on the website, the phone and the Windows window alike: exact title,
  title that starts with what you typed, a word inside the title, the same letters buried in a word,
  then the artist, the album and the file name. `city mid` finds _Midnight City_.
- **One letter in the wrong place still finds the song.** `nightclal` finds _Nightcall_ and `midnigth`
  finds _Midnight City_, for words of six letters or more, and a near miss always sorts under anything
  that was spelled correctly. Noise still finds nothing.
- Artists, albums and playlists are ranked the same way instead of appearing in library order.
- Lyrics are found for a title a service spells with an edition word the file left out - _Signal
  (Radio Edit)_ for _Signal_ - while a live take or an acoustic version stays a different recording.
- Looking a song up online also finds where it sits on its album, so an album saved from files with no
  track numbers plays in the right order.

### Library, tags and the remix

- Bringing a library over is in **Settings → Library** as well as behind the playlists shelf, and it is
  named for what it does.
- Import reads MP3, WAV, M4A, OGG and FLAC, folder import asks for the folder and never stops on one
  bad file, and none of it needs an account or a network.
- Remix keeps four weeks: the last seven days are the page and the weeks before it are listed under it
  with their own hours. History keeps five weeks of plays on all three clients.
- Autoplay remembers the last twenty-four songs, steps back from an artist it has just played, and
  after a track with a next track it plays that next track in order.
- An artist tag that names two acts gives each act a profile, names that genuinely contain a comma
  stay whole, and online metadata never overwrites anything the listener typed.

### The app

- The icons are drawn in one file against one grid with one stroke weight, and Android and Windows
  carry the same path data rather than drawings made to look similar.
- The home page's phone card, the daily mixes and the section headings share one spacing rhythm
  instead of sitting against each other, and one heading size for the whole column: the page
  carried four of them, and a rule written twice had quietly shrunk the gap above the mixes.
- A daily mix with no artwork to borrow shows the same quiet placeholder on every platform.
- Each Settings row says in a line what it holds, on the web, on the phone and in the window, and
  the empty player says what to do next instead of only that nothing is playing.
- Two devices link by QR code or by a pasted code, and either of them can be a phone, a desktop or
  a tab: the pairing lives in the web client, which is the same client on all three, and the
  exchange is written down in `docs/PAIRING.md`. The installed Android and Windows builds cannot
  pair on their own yet, and `PLATFORMS.md` says so instead of implying otherwise.
- The three clients speak Spanish and English from one dictionary. The site follows the browser,
  the phone follows the device and the window follows Windows, and each keeps the row in
  Settings → Appearance that pins one language instead; the pin is remembered (`wave-language` in
  the browser and in SharedPreferences, `Language` in the Windows preferences file).
  `i18n/es.json` is the single source: `npm run build:i18n` writes the phone's `Loc.kt` and the
  window's `Localization.cs` from it, and the release check refuses tables that lag behind.
- The release packager takes the product film the `Promo film` workflow commits
  (`docs/media/wave-promo.mp4`) and versions the asset it ships, so packaging no longer depends
  on a filename no workflow writes.
- The error screen is for a person: a stopped waveform, one sentence and the two honest ways out.
- After an hour and a half of actual playing the music stops and Wave asks whether to take a break.
- The product film for this version is rendered by the `Promo film` workflow from the app itself:
  the join between two songs, the search that forgives a wrong letter and the offer to skip dead air
  are recorded while they happen, not described afterwards.
- `wave.jaime-gaming.com` is served by Cloudflare Pages; `public/_redirects` and `public/_headers`
  travel with the build, and the Playwright mirror under `docs/` is only a mirror.

### Verification

- 668 unit and component tests in 102 files, the release-metadata check (which now also refuses a
  changelog without a dated section for the version being released, and language tables that lag
  behind the dictionary), lint, formatting and the Pages build are green. The browser suite runs on every push and gains its first measurement of the clip
  view's layout, added because a stylesheet cascade is not something a person can review; nine of its
  older tests remain flaky on a loaded runner and are tracked separately.

## 0.1.1 - 2 November 2026

### The mix, the sleeve, and the two native builds

- A blend now reads as two records trading places: the incoming sleeve settles in from slightly
  large, slightly low and a degree off upright, the outgoing one lifts away as it loses colour,
  and exactly halfway through the overlap - where both songs are at the same level - the sleeve
  gathers a little warmth. One progress number drives all of it, so the picture cannot drift from
  the sound.
- Android's Now Playing puts the sleeve in the middle at the size of a record, with the title,
  artist and album under it, instead of a thumbnail beside a line of text. Its mini-player line
  follows the song smoothly instead of stepping with the clock.
- Windows is quieter and softer: navigation rows fade in and slide a hair under the pointer
  instead of switching colour on the spot, the scrollbar is thinner and lighter, and covers keep
  a hairline edge on both themes.
- Android wears the site's clothes. Library categories are one scrolling row of rounded pills -
  the chosen one filled with the accent and underlined by a short bar - the search boxes are the
  site's filled pill with the magnifier inside it, and song rows lost their border for the wider
  corners the site uses. The fields in the edit and playlist dialogs are filled the same way
  rather than outlined. Tapping a row or a button now presses it in slightly under the finger.
  The bottom bar's selected place is the site's pill too: a soft tinted block behind the icon,
  both of them in the accent.

- Search stops being a list of songs and becomes a search. On Android it carries the site's five
  kind tabs - All, Songs, Artists, Albums, Playlists - groups the answer by what matched, and opens
  an artist, an album, an album's artist or a playlist straight from the results; the phrases
  searched lately wait under the box until they are cleared. On Windows a search now names the
  artists, albums and playlists it found above the songs, each row opening its collection, instead
  of leaving an album's name a dead end.

- The camera in Settings → Devices is opened once. Passing the answer callback into the reader's
  effect meant any re-render of the page behind it - a progress row, a copied badge - tore the
  stream down and asked for it again, which reads as a camera that blinks and never settles.
- A song kept from a linked device now says so. "Add to library" either worked in silence or, when
  the copy was gone, did nothing at all; it answers in a line that fades by itself, names the file
  with the extension it actually has (`.mp3`, not `.mpeg`), and says plainly when a pairing link
  carried nothing.
- The Devices page's main buttons are the app's accent buttons. "Link a device", "Send", "Scan a
  code" and "Confirm" were calling a class that was never defined, so they fell back to the
  browser's grey default - on the one page the site had been least looked at.
- The YouTube-link form in Add Music uses the app's own link field and error line instead of two
  class names that were never styled, so a wrong address is red and the field matches the clip form.
- A screen that throws now says so instead of leaving a blank page: the message, the promise that
  the library is untouched, and two ways on - reload, or try the screen again.
- The browser test report is published again. `continue-on-error` makes a step's conclusion a
  success, so the "report the failures" step and its artifact keyed on `if: failure()` never ran;
  they now key on the step's outcome, so a red browser suite lists its failing titles in the run.
  The suite's stale Settings expectations were re-baselined to the seven sections that exist.
- Windows' library tabs are the site's pills: rounded, with their count, filled with the accent
  when chosen and marked by a short bar under the selected one. The version number left the rail -
  it was clipped at small window heights and Settings → About already says it.

### The scene that opens itself, and a Windows download that just runs

- The player no longer takes the screen over. After thirty seconds of listening without a click it
  used to open an immersive stage that hid the rest of the interface; that behaviour, its hook and
  its styles are gone. Now Playing opens when it is asked to, closes when it is asked to, and an
  idle room stays exactly as you left it. Closing it folds back down towards the player bar it came
  from rather than shrinking into the middle of the screen.
- The Windows ZIP is self-contained. There is no .NET runtime to install before it runs, and no
  command to type: unzip and open `Wave.Windows.exe`.
- The screenshots the workflows commit now carry `[skip ci]`, so refreshing them no longer starts
  another run that refreshes them again - that loop is where most of the **Refresh the web
  screenshots** commits came from.
- A YouTube jump no longer trusts the reports the embed sends for a moment afterwards: for under a
  second after a seek, a position nowhere near where we asked is the old one, not the new one, and
  ignoring it keeps the bar, the lyrics and the clip from drifting apart.
- A clip no longer has to be watched through a square of album art: while the picture is on
  screen the sleeve steps back to a small reference in the corner, and it comes back the moment
  the clip is paused or hidden. Nothing in the layout moves otherwise.
- The player's lighting is drawn once instead of on every clock tick, which is one less thing
  rebuilding itself ten times a second on a phone.
- The README opens on the whole wordmark and closes with the mark alone, and both the README and
  [Platforms](docs/PLATFORMS.md) say plainly that the iOS build is next, with the native builds'
  remaining gap - YouTube songs and clips - written down in the [roadmap](docs/ROADMAP.md).

### Home, Remix and the phone

- Home follows the desktop composition shown in the reference again, and no longer has a
  **Jump back in** shelf. Collection, daily mixes and recently added music remain.
- Remix is one page read top to bottom instead of a stack of statistic cards: the week in
  one figure with the sleeve of the song that earned it, seven day bars that name their
  busiest day, a line of type for the genre, the hour and the artist, then the playable
  Remix list with numbered, counted rows, artist chips and the all-time footnote. The
  hourly chart and the separate genre and artist sections are gone; both facts survive in
  that one line. Saving the week as a playlist is still an explicit button.
- The wordmark keeps the original wave-shaped W and redraws the rest of the letters with
  the same rounded stroke. The compact mark is the very same W.
- Android's native shell now follows the mobile site's inset page, four-item dock, header
  actions, the phone site's collection rows, daily-mix rows, the same Remix page
  (figure with its sleeve, day bars, the facts line, the numbered list, artist chips) and
  the same player layout. Android playback,
  the system picker and media-session controls remain native; complete feature and visual
  parity still need device testing. Settings now has a section index and a persistent theme choice.
- Android asks before removing a song, and deletes a copied file only inside Wave's own audio
  directory and only when no other library entry still points to it. External originals are left alone.
- Android reads embedded artwork from both imported files and MediaStore URIs. Enhanced LRC word
  timestamps are highlighted against the playback clock; ordinary LRC remains line-synchronized.
- Remix counts a short web listen from its first sampled second rather than losing that second.
  Android's counter records at most one play per playback, including an automatic Mix handover,
  and ignores paused time and seek jumps.

### Remix, and the history behind it

- A play is written once a song has really been heard: half of it, or thirty seconds of
  a long one, and never less than five. The player samples its own clock, so pausing,
  seeking and a stall do not inflate the number, and a song skipped away leaves nothing.
- Web keeps the history in its own IndexedDB store as a version-4 upgrade over an existing
  library, with no row touched, pruned to the newest two thousand plays. Android and
  Windows keep the same list in `history.json` next to the library.
- **Remix** replaces the old Listening page. It shows one week: the time, the plays, the
  songs and the artists, how that compares with the week before, and **Your Remix** - the
  songs you played most, in order. Play Remix starts the list; Save as playlist keeps it as an
  ordinary playlist. The recent list and the artist tiles stay gone on purpose: a week is
  glanced at, not studied. Clearing the history is the only action near the numbers.
- Remix answers the week properly now, on all three platforms: the figure, three facts (top
  artist, busiest day, most played genre), seven bars for the seven days, a strip for the hour
  of the day you listen, then the list. The bars, the hour strip and the list rows settle into
  place once instead of appearing, and the counts are the same plays counted four ways.
- Home gains **Jump back in** on all three platforms: the songs that were actually played,
  newest first, rather than whatever was imported last.
- A deleted song keeps its seconds in the total - the time was still spent - but leaves
  every list.

### The phone, and Windows

- The web layout below 700 px is now designed as a phone rather than as a narrow desktop. The page
  is a card that floats over the backdrop instead of bleeding to the screen edges, the collection
  numbers are five short rows instead of five nearly empty boxes, the page title stops shouting, and
  sections sit closer together. The bottom bar gets a scrim, so a list scrolling behind it fades into
  the bar instead of being sliced by it, and the lyrics keep their air above and below the scroll
  rather than inside it. What a tablet at 820 px shows is unchanged: it was already a narrow desktop.
- Windows is redrawn against the browser instead of against WPF's defaults. The rail is a list of
  places with drawn icons and one filled, accented item; the page title carries the accent colour
  with its numbers beneath and the two utilities as circles on the same line; the surface holds one
  scrollbar instead of two side by side; Home reads as one page (the collection numbers, then the
  mixes as rows, then what came in last) rather than a shelf sitting on top of a list; Remix is the
  same page as the browser's, down to the numbered rows and the sleeve beside the figure; and Settings
  is a list of named sections with a chevron rather than a wall of grey buttons.
- Every Windows icon is a drawing on the browser's 24-unit grid, kept in one dictionary. Nothing there
  depends on the platform icon font being installed, and a missing glyph cannot turn into an empty box.
- Scrollbars are a thin rounded hint rather than a gutter with arrows, sliders are a thin groove with
  a round grip, and the transport is shapes with tooltips instead of the words "Play", "Shuffle" and
  "Repeat: off".
- A light theme used to leave a dark band behind the rail: the window's own background had been read
  from the old palette and never re-read after the dictionary was rebuilt. The window now takes its
  colour from the palette directly when the theme changes.

### The look, tightened

- The sidebar wordmark is the Wave mark drawn as a word - one SVG path per letter, the same
  stroke as the old symbol - so the whole name uses Wave's own letterforms instead of a symbol
  next to type. It takes the current theme's accent and follows the song's colour with
  everything else.
- Page chrome no longer repeats "Wave" above every screen: the name lives in the sidebar.
- The wordmark itself was redrawn: the letters are now spaced and shaped as one word - a round
  `a` that meets its stem, a `v` that comes to a point, an `e` whose bar and bowl leave the stroke
  open on the right - instead of four glyphs standing near each other. A wide rail shows the word;
  a narrow one shows the W alone, the same curves at a size that still reads.
- The **Add music** and **Settings** buttons are back in the top-right corner of the page, level
  with the title rather than in a bar above it, so the header is one line instead of two.
- Every **Add music** button opens the same chooser, offering **Import local files** and **Add
  from YouTube**. Local files stay the default; nothing in the app picks a source for you.
- The song left playing while the app is idle keeps a real player bar - sleeve, title, transport
  and seek - instead of a faded caption. The bar never goes away on its own.
- Motion is springier and just as quiet: buttons press, rows lift, notices arrive with one small
  overshoot. It is all off under `prefers-reduced-motion`.
- Closing the big player now shows it closing: it shrinks and settles back towards the bar at the
  bottom of the screen instead of disappearing between one frame and the next. It arrives the same
  way, growing out of that bar. A dialog that is leaving no longer takes clicks meant for the page
  behind it, and a YouTube song does not mount its second, silent player until the collapse has
  finished.
- Videoclips must come from the artist's own channel. A re-upload with the right title is no
  longer eligible, so the clip behind a song is never a stranger's video.
- No build label anywhere in the UI or the public pages; the privacy page states the version it
  applies to and nothing about how it was built.

### Android and Windows

- Both native builds now set type in **Nunito Sans**, the same typeface the web loads, shipped
  as four static instances under the SIL Open Font License. The Windows sidebar draws the same
  redrawn wordmark with the same path data, so the logo is not a font there either.
- Both palettes are the web tokens verbatim: `#10141f` page, `#1d2230` card, `#b0c7ff` accent in
  the dark theme, and the light values beside them. A phone screenshot and a browser screenshot
  of the same screen are the same design, not two designs that agree in spirit.
- Remix on Android and Windows gains the same day bars and hour strip as the web page, drawn with
  the platform's own layout rather than an image.

### Documentation

- The README is rewritten for someone deciding whether to install Wave: what it plays, how to
  start it, and what it looks like, before any of the engineering.
- **Why Wave**, a new page, compares it honestly with Spotify, Apple Music and YouTube Music -
  including the four things those services do better.
- Screenshots of all three platforms. The web ones come from `npm run capture:docs`; the Windows
  and Android ones are drawn by the builds themselves and committed by the CI job that ran them,
  so they cannot drift from the code.

### Android

- The phone app was rebuilt around what Android already does well. Playback is a media
  playback foreground service with a media session, so the song appears on the lock screen,
  in the shade, on a watch and in a car, a headset pauses it, and a call takes the audio
  focus away and gives it back. Rotation no longer restarts playback.
- Two players instead of one: the next song is armed in silence while the current one
  plays, which is what makes the Mix blend possible on a phone.
- Five destinations - Home, Search, Library, Remix, Settings - with the mini player
  above the navigation and never hiding.
- The library screen is one collection with shelves for songs, albums, artists, playlists
  and favourites, and the same search across all of them. An album or a playlist opens on
  its own page with Play and Shuffle.
- Adding music asks where from: files from anywhere the phone can read, the music the
  system already indexes (no copy is made), or a whole folder at any depth. Files are
  hashed as they stream, so the same file cannot arrive twice, and the bytes are copied
  untouched.
- The home-screen widget shows what is playing with one button; a quick-settings tile
  plays or pauses; long-pressing the icon offers Search, Remix and Favourites. Every one of
  them, and the playback service itself, is declared in the manifest - which had lost the lot
  and has been put back.

### Mix

- Mix replaces the old crossfade. Both songs are analysed off the main thread (tempo, beat grid
  and phase, phrases, silence at the ends, drops, vocal regions), and the handover is planned
  around the result.
- The overlap is 16 to 24 seconds, a whole number of phrases at the song's tempo, and it starts
  on a bar line instead of wherever the previous song happened to end.
- The new song arrives early and holds at level while the outgoing one leaves in the second
  half. The low end changes hands once, and the outgoing song loses its top through a low-pass
  as it goes.
- The new song is cued on its first full bar, not on its first second, so a beatless intro no
  longer fades in under the previous song.
- Tempo is matched within 8 % with pitch preserved, and the two songs are level matched for the
  length of the overlap. The louder one is turned down; the quieter one is never boosted.
- Everything happens on the playback graph. Files, sample rate, bit depth and bitrate are
  untouched, and the filter and the stretch are reverted when the overlap ends.
- A blend that playback reaches late moves forward by whole bars, and is abandoned rather than
  started crooked if too little of it is left.
- A song with no analysis (a YouTube song) still gets a timed handover instead of a bare fade.
- Real DJ material no longer breaks it. Tempo is folded into the range where two records are
  actually the same speed, so 174 BPM against 87 BPM reads as the same tempo at double time
  instead of a 100 % stretch; a genuine gap is left alone and a short note says so.
- A song that drifts instead of holding a grid - a live drummer, a rubato piano intro - is no
  longer forced onto a beat. Below half the expected steadiness the handover becomes a long
  equal-power blend, twelve seconds wide, and the grid only decides where to begin.
- Long intros are entered, not skipped. When the first body of the incoming song starts well
  after its beat grid does, the cue moves to that first kick rather than to the top of the file.

### The announcement

- Eight seconds before a blend a small grey **Mixing** appears under the song title and stays for
  the whole handover. The cue is measured from the start of the blend, so it cannot appear after
  the songs have already met.
- The word is the whole animation: a soft highlight travels across the letters and a plain grey
  word stays behind it. Reduced motion keeps the word and drops the sweep.
- The text block around the cue opens and closes with it, so nothing jumps when a blend is
  announced. The same cue replaces the artist name in the compact bar for the length of the
  handover.

### Video clips

- Clips are discovered automatically through public YouTube front-ends. Twelve hosts are asked
  with a short hedge, the first convincing match ends the search, a dead host is skipped for ten
  minutes, and a search that finds nothing is retried a day later.
- Discovery looks for a music video. Auto-generated art tracks and lyric videos are rejected
  outright, uploads that call themselves a video are ranked first, and "official audio" steps
  back. When the plain search only returns songs, one more request asks for the video by name.
- The clip fills the screen in any aspect ratio and none of YouTube's interface shows on it: no
  title bar, no channel badge, no logo, no pause overlay. A paused song softens to a blurred
  still.
- The clip is placed where the music starts rather than where the upload begins, and follows the
  song's length: a shorter clip starts again instead of freezing on its last frame.
- The embedded player never reported anything until the page sent it a `listening` message, so
  the correction loop was comparing against a picture it had never seen. It now handshakes,
  retries, and corrects small drift by easing the playback rate instead of jumping the picture.
- A remembered clip that no longer passes the rules is searched again instead of replayed.
- The song's options show the chosen clip with its runners-up, a start offset, and a way to
  remove it.

### YouTube songs

- Add music asks where the song comes from. From this device imports files; from YouTube stores
  the link and plays the song in YouTube's own player, with no download, proxy or extraction.
- When the same song is also imported as a file, the file wins: it works offline and can be
  mixed. The YouTube entry stays in the library so the song is not lost.
- A YouTube song keeps playing at the same position while Now Playing is closed.

### Library, search and daily mixes

- Daily mixes group the library by genre tag, ordered by the tempo and energy Wave already
  measures, with no artist twice in a row. Play, shuffle, or save the selection as an ordinary
  playlist.
- Search ranks results: exact title, title prefix, a word in the title, artist, album. Enter
  plays the best match, Escape clears, and recent searches stay as chips.
- FLAC can be imported alongside MP3, WAV, M4A and OGG. Files are stored and played as they are.
- Offline controls read **Offline** and grey out instead of failing after a click.

### Lyrics

- Word-by-word highlighting is built in, with line-level timing as the fallback and a labelled
  estimate when a lyric carries no timings.
- The lyrics are not boxed. They are larger than in 0.1.0 in every view, and they keep following
  the sung line in the stage, the cinema view and on a phone.
- Optional word-level sources (NetEase, Kugou) are off by default. LRCLIB remains the default
  provider, and saved lyrics work offline.

### Devices

- Settings → Devices links two devices with a QR code, read by the app's own camera reader, or
  with a link. Nothing is typed or copied by hand.
- A device that has been linked before is recognised and re-confirmed without the six digits.
- The other device's library can be browsed and a song borrowed. The receiver verifies the
  SHA-256 before storing it, and nothing already saved is deleted to make room.
- No account and no server are involved.

### Interface

- The Wave mark and the browser tab take their colour from the cover of the song that is
  playing, with a half-second fade between songs. During a blend the two palettes are
  interpolated instead of dropping to the default blue.
- Settings is six sections instead of one long sheet, and each section mounts only when opened.
- Light and dark themes, larger text, reduced motion, and touch targets sized for a phone.
- The player bar stays where it is while a song plays; the long-idle cinema view still opens on
  its own and leaves on the first movement or key press.
- The web app installs to a home screen and opens offline.

### Android and Windows

- The Android app was redesigned: new navigation, a listening screen, the same six settings
  sections and Mix parity for the local path, on a smaller feature set than the web.
- Android phones that open the web client are offered the native app once, and never asked
  again. Settings → About can open the same sheet on purpose.
- The Windows app is a native C#/WPF shell with the web's layout. It remains an unsigned test
  build.

### Details that fill themselves in

- A song that only knows its filename is no longer stuck that way. Wave looks up the artist, album,
  year, genre and cover for songs with gaps - quiet, one at a time, never for a song that is already
  complete and never over something typed by hand. The switch lives in Settings → Library, is on
  unless turned off, and stops entirely without a connection.
- The lookup only ever fills a hole: an artist the file already carries is not "corrected" by
  whichever release ranked first, and the running time stays the decoder's.
- Song details in Settings now says how much of the library is missing something, what has been
  completed, and offers a lookup on the spot instead of the old line about doing none of it.
- The folder button works inside an embedded window. Chrome refuses the directory picker in a
  cross-origin frame, and Wave treated the refusal the same way as the listener closing the
  chooser, so the click did nothing at all. A refusal now falls through to the browser's folder
  input, the import is no longer held up by remembering the folder, and Windows gained the folder
  choice it never had - files or a whole folder, from the same button.
- A folder no longer stops at its first bad file. One truncated download, one tag this browser
  cannot read or one zero-byte placeholder used to end the whole import; each file is now its own
  attempt and the message counts the ones that could not be read. Running out of storage still
  stops cleanly, because that is the one failure that cannot be skipped past.
- Finding a video clip got the VEVO case right. A channel that glues the act's name together
  ("NilsFrahmVEVO") is recognised as the artist's own, which is where most official videos live,
  and an official upload titled "Artist - Song" is no longer punished for naming the artist.
- Clip and lyric searches both ignore edition words - "(Remastered 2011)", "[Deluxe Edition]",
  "- Radio Edit" - while keeping a featured artist, so the searches ask for the song rather than
  for one pressing of it.
- Fewer words before the music: the Add music and playlist sheets lost their explanatory
  paragraphs and their per-option subtitles, keeping one short line each.

### Movement on Windows and Android

- Windows pages rise into place instead of swapping: the incoming page fades in while it lifts a
  few pixels, and the outgoing one only fades. A change on the page you are already looking at
  keeps the gentler fade, so a favourite toggled does not replay the entrance.
- A new song's cover in Now Playing settles from just under its size with a small overshoot -
  weight, not a bounce - and the same song's metadata edits do not replay it.
- Windows' own "show animations" system setting and the in-app Animations switch both turn all of
  it off, including the new movement; when either is off nothing animates and no page waits for an
  animation to finish.
- Android pages rise on a spring under their cross-fade, matching the site, instead of a flat
  dissolve between screens.

### Folders, playlists, and the place Wave lives

- A whole folder can be handed to Wave. It is read at any depth, the browser is asked once for
  permission, and the folder is remembered so the same records can be read again another day
  with one click. Firefox and Safari cannot remember a folder, so the choice says so instead of
  promising something it cannot keep.
- A playlist from another app can be brought over without an account. Paste the list, or choose
  the `.m3u` or `.csv` that app exported; Wave answers how many songs are already here, which
  ones need a listen and which ones it does not have, and only the confirmed matches become a
  playlist. Songs already in the library are reused, in the order the list had them, and nothing
  is removed.
- The web client is served from `wave.jaime-gaming.com`. Relative asset paths mean the same
  build still works from a subpath, so the repository Pages copy and the domain are one site.
- The release is dated 2 November 2026.

## 0.1.0 - 17 October 2026

- Keep both Mix covers full-size in expanded Now Playing, including narrow phones with lyrics collapsed, without changing compact-player artwork or the audio path.
- Check web/Android/Windows version identity and release notes before publication; pin web/Pages runners to Ubuntu 24.04 and use current checkout/Node action runtimes.
- Reduce lyric-service request bursts with a shared queue, cross-tab coordination and concurrent lookup deduplication; avoid custom-header preflight, honor short/date Retry-After deadlines and resume automatic eligibility without a fifteen-minute penalty.
- Align native request spacing; Windows honors HTTP-date/short Retry-After responses rather than imposing a minute, and Android no longer truncates longer provider deadlines.
- Expand the product film to 60 seconds with real UI, motion presentation and a soft acoustic-piano score.

- Make daily mixes browsable playlist views with explicit playback and atomic saved snapshots.
- Show every mobile collection shortcut in a balanced grid; reset detail-page scroll and reinforce narrow action layouts.
- Rebuild the independent Windows interface around web-like navigation, collections, playlists, a persistent editable queue, paused position restoration, six Settings sections and expanded Now Playing.
- Add native contracts and isolated WPF UI smoke captures, conventional package metadata, hashes, conditional Defender scan and opt-in trusted signing.
- Replace the technical-first README with a visual getting-started guide and an original captioned 1080p MP4 demo.

- Search LRCLIB from Edit lyrics without selecting/playing the song. Preview matched text, explicitly use/save it, retain drafts on failure/cancel and preserve provider attribution for unchanged results.
- Share provider cooldowns across callers, reject pre-aborted requests and cancel oversized advertised response bodies.
- Replace Home's duplicated current-session row with up to three deterministic local daily mixes after Your collection. Use real genre tags and explicit artist fallback; show fewer groups when metadata/library size is insufficient.
- Add Appearance Larger text, mobile sixteen-pixel form text, reinforced touch/focus targets and compact narrow-screen controls.
- Bound metadata-worker jobs, clear settled timers, handle message errors and allow recovery after a silent worker timeout.
- Keep lyric-editor dismissal/save actions visible while its body scrolls, including larger text at 320×360. Prevent padding clicks and selection drags from dismissing native dialogs.
- Reject punctuation-only artist labels when generating Daily mixes.
- Repair native build checks: import Windows I/O types and use the Android SDK provided by the pinned Ubuntu runner. Improve native diagnostics, Windows dark edit-field contrast, rounded controls, long-label containment and wrapping playback actions.
- Native feature parity and physical-device certification are not claimed.

### Pre-release implementation - focused settings and mobile library (web)

- Remove catalogue lookup, verification consent UI and online cover completion; keep local checks, original audio, prior saved data and independent lyric search. Update the metadata privacy section with approval.
- Replace the long Settings sheet with six focused menus, contextual Back and keyboard focus return.
- Rework phone Library headers, wrapping category counts, Play/Shuffle/sort layout and song rows; hide the empty player and preserve bottom-dock clearance.
- Contain long/unbroken text with shrinkable grid/flex children, safe wrapping, two-line song/card labels and compact-credit ellipsis, without changing stored strings.
- Replace ornamental playlist defaults with flat list/note labels, restrained tones, member-color spines and contrast-aware glyph ink. Resolve member artwork through a memoized ID map; retain custom covers.

### Pre-release implementation - verified imports and automatic listening (web)

- Inspect and normalize local metadata during import, validate embedded front covers, retain year/genre and report missing fields. Parse tags in a reusable same-origin worker, preserving immediate original-byte storage and duplicate rules.
- Replace manual overlap duration and mode controls with one **Mix** switch that chooses a bounded per-pair window automatically. Retain native decoders, staged gains, safe cue fallback and original pitch/tempo/bytes.
- Continue exhausted queues with local contextual weighted variety, avoid recent/current recordings when possible, preserve repeat/pause priority and offer an Autoplay switch.
- Improve collaboration and decorated-title lyric matching, search full credits, invalidate prior misses and shorten negative-cache expiry while retaining edition/duration/album checks.
- Bound root playback rerenders, memoize seek geometry/Search/artwork, defer search filtering, cancel hidden/unfocused visual RAF, avoid heavy row layout animation for large collections and add rendering containment.
- Add restrained row entrance staggering, tonal hover feedback, paged metadata review and larger phone queue/context targets. Native projects remain unchanged.

### Pre-release implementation - illumination, queue control and mixing (web)

- Replace background wave silhouettes with three soft radial light fields, preserving spectral response and motion/pause/mute safeguards. The curved seek remains a progress control, not background decoration.
- Reorder the active queue using drag handles, arrows or Alt-arrow keys; retain native playback position/identity, save the order and reset its shuffle baseline.
- Add optional staged equal-power mixing and conservative silence cues with a classic crossfade fallback; never change original files, tempo or pitch. Share bounded envelope analysis with visual fallback and avoid subsampling aliasing in cue detection.
- Add keyboard-accessible contextual right-click menus for songs and general playback, clamped to viewport edges even during entrance and resize, with focus return and native editing/selection escape hatches.
- Hide the entire underlying interface during absence, including bottom navigation, compact player and normal-stage descendants.
- Blend artwork palette colors along the actual audio overlap with a restrained stage light animation; honor motion opt-out, avoid stale updates and persist the final palette without a second reveal.
- Retain existing storage and legal notices; native projects are unchanged.

### Pre-release implementation - matte spectral listening and queue refinement (web)

- Replace bright tonal lights with three matte, independently moving frequency-driven fields; do not claim voice/instrument stem isolation or alter audio output.
- Share the curved seek across compact/full playback, including narrow phone bars, and smooth supported path-state changes.
- Redesign Queue as a tonal desktop side sheet/mobile bottom sheet, retaining independent scrolling, focus return and non-restarting current-track selection.
- Improve cinematic cover/lyric composition and entrance; hide the underlying normal view visually, not just through inert/ARIA state.
- Verify album/reissue identity, search beyond conflicting exact albums before plain fallback, and reject conflicting performance editions. Preserve duration/artist/title/timeline checks, consent and cooldowns.
- Guard stale native play rejections and crossfade resolutions from affecting newer commands; remove restoration listeners from their actual originating deck.
- Cancel stale palette callbacks, transition top-layer listening surfaces, respect animation opt-out, and follow Wave appearance changes on Privacy & Rights without editing its legal text.
- Fit/recenter active lyrics in one layout pass with bounded search, reduce unnecessary lyric-row redraws, reset timing and recover controls after save failure.

### Pre-release implementation - bounded player stage and measured light (web)

- Replace fixed-width seek art with a full-width responsive Material-style wavy track, separated bounded thumb, continuous travel and native keyboard seeking.
- Isolate the record/reader/transport layout, remove obsolete competing player rules and bound cover/icon geometry across narrow, short, landscape and wide viewports.
- Tuck lyric timing into a deliberate adjustment popover; retain linked attribution, plain-text distinction, follow, paging, editing and retry without technical status captions.
- Read source amplitude through a disposable native-element capture/analyser where supported, with bounded offline fallback, visible tonal light and no rerouting of audible playback or changes to audio storage.
- Retry browser network failures with a safelisted GET to LRCLIB, normalize apostrophe/music-video identities and underscore-delimited filenames, and invalidate pre-fix cached misses without replacing saved lyrics.
- Preserve consent, local/embedded precedence, recording/duration checks and provider cooldowns. Live LRCLIB access remains unverified from this restricted workspace.

### Pre-release implementation - expressive playback and lyric recovery (web)

- Open Now Playing from all compact song information, including the artist; retain independent bar controls and expanded-only metadata navigation.
- Group enlarged-player cover/credits into a centered responsive record surface beside a rounded tonal lyric reader and separate transport. Make the large cover a playback action; animate record positioning and preserve short-screen control fit.
- Restore the base Wave palette when paused and reapply artwork tones on resume. Add bounded offline source-amplitude background motion, without modifying stored audio or the native playback graph.
- Remove the repeated Library filter; keep search exclusively on Search.
- Animate the original W through a line/volume-wave/W loading cycle. Add clipped press ripples, tonal state layers and shape changes; respond immediately to system reduced-motion changes.
- Fix stale/canceled lyric loading state, manual lookup interrupted by import, silent retry delays and inaccessible/missing Retry-After producing a non-finite cooldown. Persist provider cooldown behavior across reload and expose its countdown.
- Fall back from rejected exact lyric requests to structured search, search directly without known duration, improve featured-credit handling and accept additional common LRC formatting variants.
- Leave native source projects, audio storage and legal/consent documents unchanged. No native binaries or feature-parity claim.

### Pre-release implementation - discovery and album-first playback (web)

- Add a centered local Wave mark and repository documentation links to the README.
- Give Search its own composer, category chips, browse shortcuts and grouped songs/artists/albums/playlists. Remove search from Home and relocate desktop collection filters below the library header.
- Match accent-insensitive words in any order, including Unicode artist names; keep collection filtering scoped and preserve queue/reorder behavior.
- Put credits beneath artwork, enlarge covers on tall phones and reclaim the lyric column when collapsed. Add artwork spring entry, lyric disclosure fade, playback-state shape changes and search interactions, respecting reduced/disabled motion.
- Infer conservative filename artist/title identities on import without overriding valid tags or altering stored audio; retain genuine numeric titles and recording editions in lyric matching.
- Skip malformed lyric candidates, retain safe plain text and retry rejected album-specific exact results without album before search.
- Replace stacked-initial playlist covers with deterministic musical symbols, member-color gradients and a name signature; custom covers still win.
- These changes are web-only; native builds and feature parity remain pending.

### Pre-release implementation - visual listening redesign (web)

- Recompose Now Playing into artwork/metadata, a full lyric reader and a separate interactive bottom transport; keep the outer viewport fixed.
- Show complete active lyric text with soft-focus neighboring verses; improve short and narrow layouts.
- Restrict 30-second cinema to the visible/focused browser tab; center cover and metadata without a lyric panel when no lyrics exist.
- Tone the entire UI from artwork and reveal supported palette changes with a bottom-centered circle, respecting reduced motion. Refine Light surfaces and text roles.
- Generate deterministic playlist icons and mix local member-cover colors; preserve uploaded covers and original audio storage.
- Restyle and expand Privacy & Rights with owner-approved local session/appearance explanations, without new restrictions or consent/license changes.

### Pre-release implementation - listening stage and session restoration (web)

- Bound Now Playing to the viewport, including narrow phones and landscape; keep essential controls reachable without outer scrolling.
- Persist selected song, queue/order, repeat/shuffle and playback positions, restoring paused after library hydration.
- Add enhanced-LRC word timestamps, native-clock lyric sampling, cleaned exact queries, decoder-duration reconciliation and invalid-timeline fallback.
- Separate song play actions from artist/album navigation in rows, Home and the player.
- Add a control-free immersive artwork/title/lyric stage after 30 seconds of listening inactivity, with immediate activity wake and editor/hidden-tab protection.
- Remove the standalone legal-analysis document and dangling links as requested. Leave existing privacy/license/lookup-consent behavior in place; new legally motivated changes require owner approval.
- Leave audio storage, conversion and deduplication behavior unchanged. Native feature parity remains pending.

### Pre-release implementation - three-platform update

- Open Home initially; replace Settings modal with a responsive page and focus-restoring Back action.
- Replace generic waveform branding with an original curved W vector mark.
- Open a collapsible Lyrics section initially on Now Playing expansion/song change; keep artwork visible and remove redundant source/state blocks.
- Drive equal-power crossfade gains from incoming media time; retain cancellation, volume/mute and native-byte playback.
- Broaden verified LRCLIB exact/search matching with client identification, sequential spacing, filename inference and Retry-After cooldowns. Automatic lookup is off initially; manual lookup remains available.
- Add explicit byte-verified duplicate cleanup preserving favorites/local lyrics/playlist and album-order references; never remove recordings by name alone.
- Add repository-path GitHub Pages workflow and independent Kotlin/Compose Android and C#/WPF Windows source projects plus native CI. Native builds/runtime and feature parity remain unverified/incomplete; no release packages are claimed.
- Add platform build/status matrix, privacy notice and native dependency-notice inventories.

All notable changes to Wave are documented here. The format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/), and releases follow [Semantic Versioning](https://semver.org/).

## [Unreleased]

### Added

- React, TypeScript, and Vite application foundation with strict type checking.
- Local audio import through a file picker and drag and drop, with duplicate detection, progress, and error reporting.
- Embedded metadata and artwork reading with filename fallbacks.
- IndexedDB persistence for imported music and favorites.
- Songs, albums, artists, and favorites views with search and sorting.
- HTML audio playback, seeking, volume, previous/next controls, shuffle, and repeat modes.
- Queue inspection and entry removal.
- Persistent ordered playlists with creation, renaming, confirmation-based deletion, song selection, add-from-options, and move-up/down ordering.
- Settings-gated song title/artist/album overrides, local cover replacement, and restoration of original imported information without rewriting files.
- Custom playlist descriptions/artwork, JPEG/PNG/WebP validation, and compact JPEG processing.
- Shared spatial/effects motion tokens, spring selection/layout/dialog transitions, animated playback shape/artwork/indicators, and a persistent Animations switch respecting system reduced motion.
- Version-1 to version-2 database migration and atomic pruning of deleted tracks from playlists.
- Regression coverage for playlist persistence/order, original restoration, simultaneous favorite/metadata writes, editor gating, cover errors, motion preferences, and playback continuity.
- Optional Media Session controls for supporting browsers.
- Responsive layouts, dark/light/system themes, keyboard controls, and reduced-motion support.
- Unit, component, and browser integration tests, plus a continuous integration workflow.

- Local/embedded LRC and plain-text lyrics with active decoder-clock synchronization, seekable lines, timing offsets, follow/scroll control, import/paste/remove editing and a friendly missing-lyrics state.
- Manual artist profile photos shared by gallery, profile and Home, independent of album artwork.
- Append unique songs to active/empty queues via song options or a multi-song queue picker without replacing playback.
- Configurable persisted 0–12-second crossfade using two native decoders and complementary gains, with pause/seek/skip/removal cancellation and normal-transition fallback.
- Drag/button/Alt-arrow song ordering in playlists and albums; saved complete permutations and embedded disc/track-number defaults.
- Non-destructive database v3 migration adding artist profiles and album orders to v1/v2 libraries.

### Changed

- Remove crossfade transition banners and progress meters; retain only audio fading, cover opacity and source-information changes.
- Fill synchronized lyric text in reading order using line timing instead of separate elapsed bars; support wrapping, seek/pause and final native duration without claiming exact word timestamps.
- Redesign Home with compact counts/session access, album shelves and a responsive recent-song/playlist/artist dashboard.
- Add a labeled desktop sidebar with real collection shortcuts/counts, while retaining tablet rail and mobile bottom navigation.
- Reduce collapsed playback to a 64 px bar with small artwork; keep the full-screen player an explicit user action and adjust fixed-control scroll clearance.

- Download verified LRCLIB lyrics automatically using metadata only, with persistent opt-out, cached results/failures, cancellation, source attribution and manual/embedded precedence.
- Animate focused lyric lines and follow scrolling, distinguish loading/instrumental/connection errors, and add quick ±100 ms offset controls.
- Smooth crossfade endpoints with complementary smoothstep gains, tighter gain updates and real opacity-only artwork fades without transition banners/meters.
- Add expressive navigation/card/row/mini-player movement while retaining both reduced-motion preferences.
- Deduplicate full audio bytes with SHA-256 across renamed/redated imports, preserving legacy IDs and playlist references.
- Save files immediately without playback, request persistent storage and show library/origin storage estimates with eviction/backup caveats.
- Process new embedded/custom covers to at most 512-square JPEGs at quality 0.8 without upscaling, and store raw lyrics once with parsed-line rehydration.

- Replace the desktop side player with compact playback and an opaque full-viewport Now playing view on every screen size, including two-column desktop/stacked mobile layouts.
- Expand Home with real collection shortcuts/counts, recent imports, playlists, artists, and current-session access.
- Introduce dedicated artist profiles with local initials/album covers, ownership-correct albums, counts, known duration, and direct Play/Shuffle.
- Add staged view exits/entries, capped artist-card stagger/layout, album lift/press feedback, playback-symbol transitions, and non-overshooting seek effects.
- Store optional source audio metadata and report codec/sample rate/bit depth without re-encoding or adding effects; default native level is 100%.
- Persist volume and pre-mute level, including muted-session reloads; expose buffering and guarded Media Session position updates.

- Replace the promotional layout with the approved PixelPlayer / Material 3 visual direction: tonal library header, category pills, rounded song rows, desktop now-playing panel, and mobile bottom navigation.
- Add Home and Search destinations, a full-screen mobile player, locally artwork-derived player colors, and self-hosted typography.
- Remove decorative record illustrations, gradients, and promotional interface copy.

- Set the first implementation target to the web, replacing the initial Android/Kotlin proposal.
- Translate all project documentation into English and update technical instructions to match the implementation.
- Separate working features from future plans in the README and roadmap.
- Remove the placeholder `1.0.0` release entry: no stable version has been released.

### Fixed

- Keep same-named albums from different artists separate and restore the original selected queue order after shuffle.
- Position notifications above compact playback rather than intercepting its controls.
- Keep current-session cover dimensions square and full-player surfaces opaque at all widths.
- Ignore non-finite seek/volume inputs and invalid saved levels.
- Preserve the active audio Blob when applying favorite/metadata changes so playback does not restart.
- Restore focus to the compact-player opener after its animated full-player dialog closes.
- Make animated exiting rows and dialogs inert and hidden from accessibility queries.
- Reserve scrollable space below mobile/tablet content so fixed playback/navigation cannot trap the last playlist card.
- Keep the selected category in view when the pill strip scrolls or the viewport changes.
- Abort and settle failed multi-step transactions so validation/storage failures roll back track deletion and playlist pruning together.

## Versioning

- **Major:** incompatible changes.
- **Minor:** new backwards-compatible features.
- **Patch:** backwards-compatible fixes.

During the initial `0.x` development period, APIs and storage formats may change. Storage changes still require an explicit migration plan; users' libraries must not be silently discarded.

Use Added, Changed, Deprecated, Removed, Fixed, and Security sections as needed. Record dependency changes when they affect behavior or support requirements. Do not record planned work as released functionality.

See the [commit history](https://github.com/jaime-gaming/Wave/commits/main) for the complete history.
