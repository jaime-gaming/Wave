# Wave Design & Architecture Overview

This document contains accumulated design notes, including historical decisions. For current product behavior and platform gaps use [Platforms](PLATFORMS.md), and for practical accessibility checks use [the manual checklist](MANUAL_CHECKS.es.md). Older statements do not certify present behavior.

**Current review: 0.3.0 · 19 December 2026.** The detailed architecture notes below include historical 0.2.2 decisions; consult [Platforms](PLATFORMS.md) and [Privacy](../PRIVACY.md) for current capabilities and data practices.

## Current design principles

- Give the listener a clear primary action, a way back, and an honest exit; do not represent example music as their library. Use Wave's type, colors, rounded surfaces and shared iconography rather than a separate visual brand.
- Fit content to the viewport: allow scrolling on short screens and enlarged text, preserve touch targets, and avoid clipping choices or disclosures. Decorative previews must never block the controls.
- Motion should explain changes and respond to preferences. Both the system reduced-motion setting and Wave's animation switch must suppress nonessential movement.
- The web first run is a linear seven-step journey with a compact progress indicator. Completed steps can be revisited, but future steps cannot be skipped through the indicator. The name is optional and kept locally. Local and optional online choices remain clearly distinguished; online lyric searches are off by default. The preview uses imported music only when available.
- Android, iOS and Windows remain independently implemented, not identical copies of the web. Keep their native accessibility and platform conventions, truthful privacy information, and the known feature differences in the platform matrix. Visual captures and automated checks do not replace physical-device, screen-reader or real-world playback testing.

## Scope and platform decision

Wave's browser application is complemented by independent Kotlin/Compose Android, SwiftUI iOS and C#/WPF Windows apps with shared iconography (`Glyphs.tsx` / `WaveIcons.kt` / `App.xaml`), shared motion principles (including the cubic Bezier Shuffle uncross-to-parallel animation and borderless live sticky section-heading handoff), complete-only Daily Mixes (7–20 songs, max 3, day-locked covers), Weekly/Monthly/Yearly Remix, and 100% local on-device Mood engines. See `PLATFORMS.md` for full cross-platform details.

The first milestone is a working vertical slice: import local music, persist it, browse and search it, then play it, organize playlists, and optionally edit local metadata. There is no cloud library or authentication. The optional public-playlist URL reader uses one bounded Cloudflare Worker endpoint; playback and matching stay local. Optional automatic lyrics uses LRCLIB directly from the browser; audio remains local.

## Layers and responsibilities

```text
React interface
    ├── App: library views, filters, dialogs, import entry points
    └── components: artwork, player controls, accessible dialogs
            │
Application hooks
    ├── useLibrary: loading, import, favorites, removal, metadata overrides
    ├── usePlaylists: loading, ordered membership, CRUD, errors
    └── usePlayer: audio lifecycle, queue dispatch, Media Session
            │
Domain                        Data / browser adapters
    ├── Track / Playlist models               ├── IndexedDB repository
    ├── search / formatting       ├── metadata importer
    ├── pure playlist mutations    ├── artwork validation / crop
    └── pure queue reducer        └── HTMLAudioElement
```

The domain layer has no React or storage dependencies. Data modules do not render interface elements. Hooks coordinate side effects and expose state to components. For this initial milestone, screen navigation and grouping live in `App.tsx`; routing and feature-specific screens can be extracted when the application grows.

## Directory layout

```text
src/
├── components/
│   ├── Artwork.tsx
│   ├── ArtworkPicker.tsx
│   ├── TrackEditor.tsx
│   ├── PlaylistDialog.tsx
│   ├── PlaylistCollection.tsx
│   ├── AnimatedListItem.tsx
│   ├── LibraryContent.tsx
│   ├── Navigation.tsx
│   ├── Modal.tsx
│   └── PlayerBar.tsx
├── data/
│   ├── artwork.ts
│   ├── import.ts
│   └── library.ts
├── domain/
│   ├── playlists.ts
│   ├── player.ts
│   └── types.ts
├── hooks/
│   ├── usePlaylists.ts
│   ├── useLibrary.ts
│   └── usePlayer.ts
├── ui/               # shared motion preferences/tokens
├── test/
├── App.tsx
├── main.tsx
└── styles.css
```

## Data flow

1. A user explicitly selects or drops files. The browser cannot silently scan the device's music folders.
2. `useLibrary` validates extensions, size, and duplicate identity.
3. The importer reads embedded metadata locally, falling back to conservative two-part spaced-dash filename inference and unknown artist/album labels. Valid embedded tags take precedence; filename artist inference must agree with an embedded title. Explicit track/disc prefixes are stripped, not genuine numeric titles.
4. Each track and its audio Blob are saved in IndexedDB before being added to interface state.
5. The interface derives visible tracks from search, view, group, and sort settings.
6. Selecting a track loads a snapshot of visible track IDs into the queue reducer.
7. `usePlayer` resolves the active ID to a track, creates temporary Blob URLs, and controls the native decoder engine.
8. Browser events update duration and position or advance the queue. Audio errors pause playback and show an actionable message.

Import is sequential to limit concurrent parsing and storage pressure. Successful files are committed individually; if storage becomes full, earlier successful imports remain available. Import progress describes processed files, not transferred bytes.

## Models and persistence

`Track` includes an ID, title, artist, album, duration in seconds, filename, size, import timestamp, favorite flag, audio Blob, and optional artwork data URL. See the [API reference](API_REFERENCE.md) for exact fields.

The `wave-library` IndexedDB database is at schema version 3. `tracks`, `playlists`, and `albumOrders` are keyed by `id`; `artists` is keyed by exact `name`. The conditional upgrade adds `playlists` when migrating version 1, leaving existing tracks and favorites intact. Version 3 conditionally adds artist profiles and album orders to version-1/2 libraries; no audio record is recreated. Connections close on blocking/version changes so later upgrades can proceed. New IDs and optional `contentHash` are full-file SHA-256 digests. Renamed/redated exact byte copies are skipped; different file tags or encodings produce different hashes. Legacy IDs remain unchanged to preserve playlists. Same-size legacy candidates are hashed lazily and their hashes saved before deduplication. Hashing reads one complete file into memory, bounded by the 200 MB import limit; very large libraries still need worker profiling.

Audio Blobs are copied into storage so tracks survive reloads without asking for file access again. Embedded artwork is limited to 2 MB and JPEG, PNG, or WebP images. User-selected artwork is limited to 5 MB and 40 million decoded pixels, then center-cropped/downsampled to a JPEG of at most 512 square pixels per side, quality 0.8, without upscaling. Temporary image URLs are revoked on success and failure. The original audio file is never modified. Favorites are stored alongside each track. Theme, editor opt-in (default off), and animation preference (default on) use localStorage; settings remain usable for the current session if localStorage is unavailable.

Import commits original audio before updating the UI; playback is not required. Persistent storage is requested automatically and via Settings, with unsupported/denied cases handled. The storage panel distinguishes approximate library sizes from browser-reported origin usage/quota; audio still consumes its original size and database overhead varies. Stored music is origin- and profile-specific. Browser quota, eviction, private browsing, or clearing site data can remove it. There is no backup/export feature yet. Future database changes must increment the version and explicitly migrate existing records.

### Playlists and non-destructive edits

A `Playlist` has a UUID, name, description, optional artwork, ordered unique track IDs, and creation/update timestamps. Playlist mutations read the latest record in a transaction and validate membership against stored tracks. Deleting a library track and pruning all playlist references share one read/write transaction, also pruning saved album orders. The app prunes the in-memory collection and playback queue only after successful deletion. Deleting a playlist or membership never deletes the referenced audio.

`Track.originalMetadata` captures title, artist, album, and artwork at the first edit; subsequent edits retain that snapshot. `editedAt` records the last edit. Restore reapplies the snapshot and removes both fields. Favorites and metadata updates read fresh database records atomically, preventing a stale favorite click from overwriting saved edits. The hook merges returned records while retaining the existing audio Blob reference so these updates do not restart playback.

Playlist name/membership management is always available. Song edits and custom playlist descriptions/covers require the Settings opt-in. Disabling it retains saved values; no file tags are rewritten and no export is implemented. Changes become visible only after successful writes. Failed saves leave the form and stored data available for retry.

## Playback state

`playerReducer` owns:

- Queue IDs and the current index.
- Play/pause intent.
- Repeat mode: `off`, `all`, or `one`.
- Whether the queue is shuffled.

The hook owns transient browser state: elapsed time, actual duration, buffering, and playback errors. Volume and the last audible level use localStorage; queue and position are not persisted across reloads.

At the end of a queue, repeat-off stops, repeat-all wraps, and repeat-one restarts the current track. Manual next ignores repeat-one. Previous restarts the current track if more than three seconds have elapsed, otherwise it selects the previous track. Removing the active queue entry selects the next available position or the previous last entry; removing the final entry resets playback.

Shuffle preserves the current track while randomizing the rest. The reducer retains `orderedQueue`, the original filtered/sorted snapshot. Turning shuffle off restores that order for IDs still in the queue; queue removal also prunes the saved order. Shuffle is not a listening-history feature.

The audio engine revokes old object URLs, releases both native decoders and its timer on unmount, and ignores playback promises superseded by later state changes. React Strict Mode remains enabled to expose lifecycle problems during development.

## Browser integration

Media Session metadata and actions are registered only when supported. Supported system actions include play, pause, next, previous, and absolute seek. Unsupported actions are ignored. This does not guarantee uninterrupted background playback on every mobile browser; operating-system and browser policies still apply.

`AudioInfo` optionally stores codec, sample rate, bits per sample, bitrate, and lossless metadata read during import. Legacy records remain valid without it; no schema version change is required. Source technical metadata is retained internally but no verbose source/state block is rendered in Now Playing. The audio Blob is neither re-encoded nor processed when importing or editing. Native audio decoding is used. No codec conversion, FFmpeg, Android service or Web Audio output processing is included. Visual amplitude analysis first reads a `captureStream()` of the selected native element through a disposable `MusicAnalyzer`. Its MediaStream source connects only to an analyser, never to a destination; the original element remains the sole audible output. No microphone, system-audio capture or media-element source rerouting is used. Unsupported capture falls back to a bounded OfflineAudioContext envelope. Native volume is clamped to [0, 1], defaults to 1, and remembers the pre-mute level. Seeking requires a positive finite browser duration. Waiting/playing/canplay events expose buffering; Media Session position reporting is guarded for optional support. Sequential track transitions and opt-in crossfade are supported; universal gapless playback is not promised.

## Interface and accessibility

The approved visual direction is documented in [Interface Design](DESIGN.md): Material 3-style tonal surfaces, category pills, and a compact playback bar on all screens. Now playing is a full-viewport modal with a two-column desktop layout and stacked mobile layout. Home shows collection shortcuts, recent albums/songs, playlists, artists, and local daily mixes; Search exposes collection-wide search; Library handles category browsing.

CSS custom properties define dark and light palettes. Nunito Sans is self-hosted. Nunito Sans is shipped to Android (`res/font`) and Windows (`Assets`) as the same four static weights, and each native palette is the web token list copied verbatim, so the three builds are one design rather than three that resemble each other. `useArtworkColor` samples a small local canvas to derive the player hue, with fixed tonal lightness and a neutral fallback. Artwork sampling does not modify the library or send image data to a service. System theme observes `prefers-color-scheme`. Layouts adapt the navigation rail to a mobile bottom bar. The compact player opens a full-viewport dialog at every width; app-shell padding reserves scrollable space behind fixed controls, and notifications sit above playback. Controls use semantic buttons, accessible labels, and visible focus indicators. Dialogs use native modal focus handling. Motion for React provides reusable spatial springs for position, layout, selection, press feedback, and playback-control shape; short non-spring effects control opacity. `useWaveMotion` combines the Settings preference with system reduced motion. CSS playing/favorite indicators obey both preferences. Exiting list rows and dialogs are inert and hidden from accessibility queries. Dialog cleanup closes the native modal before restoring focus; the full player explicitly supplies its initiating Home/bar button. If that button has been deleted, disabled, or made inert, focus returns to the main workspace without scrolling. Full-player collapse/queue actions sit in a sticky header.

Play/pause shortcuts avoid editable controls, buttons, and open dialogs. The search shortcut also works from focused controls and opens Search when needed. Search and library views are stateful sections rather than separate URLs in this milestone.

### Collection views and rendering

`collectAlbums` keys groups by the artist/album pair, chooses available local artwork, and records the latest import date. `collectArtists` derives alphabetical groups, album counts, and the sum of known finite durations. Neither invents remote artist data nor mutates inputs. Home memoizes grouping/recent-song derivation; collection views are memoized with stable navigation/import/favorite callbacks so elapsed-time updates do not redraw unrelated library rows.

`LibrarySurface` coordinates old/new views under AnimatePresence with a short effect exit and spatial entry. Exiting surfaces are inert and hidden from accessibility queries. Artist cards use bounded stagger/layout/press feedback. Playback glyphs animate separately from control shape; seek progress uses non-overshooting effects. Reduced motion disables spatial/decorative movement.

## Privacy and security

There are no music uploads, analytics requests, API keys, or accounts. Dependencies and assets are bundled locally. Automatic lyrics sends only title/artist and known album/duration to LRCLIB with omitted credentials and referrer; it can be disabled in Settings. Network failures never masquerade as a confirmed missing result. Metadata is rendered as text through React, never inserted as HTML. Only supported raster artwork formats are displayed. Deployment should use HTTPS to provide Web Crypto and a secure origin.

Malformed media is treated as untrusted input: metadata failure uses a fallback and decoding failure reports an error. The 200 MB per-file import limit is a resource safeguard, not a guarantee against every expensive parser input. Very large libraries and parsing off the main thread need further profiling.

### Collection views

`collectAlbums` keys groups by the artist/album pair, chooses an available local cover, and records the latest import date. `collectArtists` derives alphabetical groups, album counts, and the sum of known finite durations. These selectors never invent remote artist data or mutate tracks. Home and artist/detail components are separate from the app shell; Home limits recent song rows to six and memoizes group derivation.

`LibrarySurface` coordinates old/new view transitions under AnimatePresence with a short effect exit and spatial entry. Exiting surfaces, rows, and dialogs are inert. Artist cards have bounded staggered entry and spring layout/press feedback. Playback symbols crossfade/move separately from control shape; progress uses non-overshooting linear effects rather than a spring. Reduced motion disables spatial/decorative movement.

## Testing and future boundaries

Unit tests exercise pure queue/playlist transitions, filtering, formatting, validation, version-1 migration, atomic pruning, original restoration, concurrent metadata/favorite writes, and persistence. Component tests cover browsing, search, and settings. Real-browser tests import generated audio, play it, reload the page, and check narrow-screen layout, editor gating, cover processing/errors, playlist ordering/persistence, playback continuity during editing, motion preferences, fullscreen bounds/opaque surfaces, artist ownership, Home navigation, pre-mute persistence, selected queue-order restoration, and byte-for-byte preservation of a 24-bit WAV fixture.

Next boundaries to extract are feature-specific screens, import workers, backup/export, and an offline application shell. Spotify/Deezer connections and Firebase remain deferred; no authentication or remote-import code is included. New abstractions should follow concrete needs, not duplicate the original Android interfaces.

## Lyrics, profiles and collection customization

`Lyrics` stores bounded raw text, parsed lines, a manual millisecond offset, and local/embedded/LRCLIB provenance. LRC timestamps (including repeated timestamps and fractional seconds) are sorted. The file-header offset is applied during parsing; the user offset is applied during playback. Millisecond SYLT tags are supported; MPEG-frame tags and unsynchronized text are not presented as synchronized. A binary search finds the active timestamp from the active HTMLAudioElement clock; duplicate timestamps highlight together. General player state samples the native clock at 50 ms while playing; lyric panels additionally read that clock per animation frame without a synthetic timer, subject to browser scheduling/precision. `lyricFillProgress` derives visual fill from the active native time, offsets, next distinct timestamp or final native duration. `lyricFillTokens` preserves Unicode text/whitespace and apportions the fill across word spans, allowing natural wrapping. CSS clips the bright/muted gradient to glyphs rather than drawing an auxiliary bar; plain text stays unsynchronized and forced-colors mode uses readable system text. Enhanced LRC retains supplied word timestamps and optional ends, including repeated line/header offsets. Ordinary LRC remains visual line interpolation, not invented word timestamps. The normal reader keeps all lyrics with internal scrolling and follows the active native timestamp. ResizeObserver fits the active verse; cinema keeps neighboring context without ellipsizing the current text. Outer Now Playing never scrolls. Parsed lines are reconstructed from bounded raw text on load, rather than stored twice. `useAutomaticLyrics` serializes delayed LRCLIB metadata lookups, defers during import, prioritizes the current song, cancels on opt-out/metadata changes, and schedules throttled tracks at the provider deadline; ordinary network failures still back off conservatively. The persisted `wave-auto-lyrics` preference defaults off and also requires the web `wave-lyrics-consent-v1` flag for automatic requests. Manual one-track lookup is independent of automatic activation. The API is bounded to 600 KB and a 15-second overall timeout; normalized title/artist must match. Known duration differences above eight seconds are rejected; synchronized text requires a known duration, a difference of at most three seconds and a valid in-recording timeline. Smaller non-synchronized matches can supply plain text. An album-specific exact miss retries without album, then structured/free-text search examines up to twenty validated candidates, ranked by album/duration/text. Requests use safelisted GET headers from the start, avoiding custom-header preflight and duplicate network retries. A provider-wide queue spaces all request starts by 500 ms and holds the slot through response parsing. Web Locks share it across same-origin tabs when supported; otherwise it remains tab-local. Identical concurrent lookups share work with independent cancellation. All queued requests recheck the persisted provider cooldown. Valid numeric/HTTP-date Retry-After values are honored with a one-second minimum rather than an artificial minute; missing/invalid headers retain a conservative 60-second fallback. In browsers the provider must expose Retry-After through Access-Control-Expose-Headers; an unexposed header is unavailable to application code and uses that same fallback. Apostrophes normalize consistently with provider identity, official music-video decorations are removed conservatively, and versioned lookup keys invalidate pre-fix misses without touching saved lyrics. Manual/embedded lyrics always win in atomic repository writes; metadata edits invalidate downloaded lyrics. Misses cache one day, instrumental statuses seven days and ordinary errors fifteen minutes; provider-throttled tracks instead become eligible at retryAt, with an automatic wake-up when enabled. General eligibility is checked on relevant library/selection changes, with explicit retry available. Cached lyrics stay usable indefinitely offline. Lyrics writes read the latest track atomically and retain in-memory audio Blob identity.

Manual artist profiles store separately processed raster artwork. `useCustomizations` loads/saves profiles and album orders; gallery, Home and artist detail share the photo map. Album order writes validate a full permutation against current owned artist/album-pair tracks in a transaction. Stale deleted/moved IDs are ignored during derivation; new tracks append by disc/track number then import date. Playlist reorder uses the same permutation check. Reorder dialogs work from complete collections rather than filtered lists; drafts save only on confirmation. Motion Reorder handles pointer drag, with buttons and Alt-arrow keyboard alternatives.

## Mix, as a mix

Mix is one switch and nothing else. There is no overlap length or style selector. Automatic handovers favor complete recordings and continuous fades over skipping intros or cutting endings to force a beat match. Neither record is sped up or slowed down. Real recordings and devices still need listening tests.

The interface shows what can be played, chosen or changed, not implementation details. Disclosures remain where a choice affects privacy, such as optional lyrics sources.

## A mix is announced

A handover with no warning reads as a glitch, so Wave says it once. Eight seconds before the blend a small grey "Mixing" appears under the song title, in the same place as the artist, and it stays for the whole handover. The word is the entire animation: a soft highlight crosses the letters and a plain grey word stays behind it. The cover above it takes a slow breath (a slight push in, a slight dim), and the block of text below the title opens so the artist line is pushed down gently rather than jumping. In the compact bar the same word takes the artist's place and hands back to it the same way. This is the only place the interface talks about what Mix is doing.

The light lives in the letters rather than beside them: a wider gradient highlight slides across a `background-clip: text` copy of the word, so each letter brightens as the highlight reaches it. A plain grey word is painted underneath, so a browser without text clipping shows a still word instead of a hole. Reduced motion stops the highlight on its first frame and keeps the word.

## Pairing, told honestly

Devices offers a temporary connection code and QR, with a separate six-digit security comparison for a new peer. A short-lived signaling service exchanges connection details; music and library contents travel directly between browsers. Manual link exchange remains as a fallback, and a remembered key can skip the comparison. The camera is opened by the button, never by the page, and closes the moment a code
is read. A song kept from the other device says so in a line that fades by itself, so the button never works in silence. The page explains what a link is (a live connection between two open windows) and what it is not (a stored login), shows the peer's library as a plain list of songs, and gives borrowed audio a visible price in megabytes that can be handed back at any time.

## YouTube songs in the interface

Adding music starts with a question — _From this device_ or _From YouTube_ — because the two kinds of song behave differently and the difference is not cosmetic: one is a file Wave holds, the other is a video YouTube streams. Both land in the same library rows, but a YouTube song shows `YouTube` as its album and its video is always visible behind Now Playing, with a provider link and an honest status line ("YouTube · press play" until the embed actually starts). The Film toggle is disabled for these songs, since the video is the source rather than a backdrop.

The stage treats the embed as the master clock, so there is no drift to correct in both directions: Wave reads the position the player reports, interpolates between updates so the seek bar moves smoothly, and sends play/pause/seek/volume commands. If autoplay policy blocks the video, the status line says so instead of pretending.

## Video clip discovery and rate nudging

Clips are discovered, not pasted. The backdrop searches once per song, shows what it is doing ("Looking for this song on YouTube…"), opens the match by itself, and only falls back to the manual link form when no provider answers or nothing matches. Search failures are shown as temporary, never as an error about the song.

Sync now distinguishes three magnitudes of drift. Below 0.15 s nothing happens. Between 0.15 s and 1.1 s the muted clip is played slightly faster or slower, which closes the gap without a visible jump; because the clip has no audible role, a temporary rate change costs nothing. At 1.1 s or more — or when the clip is not playing at all — Wave seeks, then waits out a cooldown. After a seek the rate always returns to 1.

## Saying less

Every sheet in this round lost a paragraph. Add music is three choices with a four-word line under
each — "MP3, WAV, M4A, OGG, FLAC", "Everything inside it, at any depth", "Paste a link" — because a
listener who has opened "Add music" has already decided to add music and does not need to be told
what a local file is. The playlist sheet is one line of instruction, one field and two buttons; its
footnote is a list of file types, not a policy. Song details in Settings is a switch, one sentence
about the state of the library, and the songs themselves.

The rule behind the trimming: a line stays if it changes what the listener does. "Cannot be
undone" stays. "Your files never leave the device" moves to Privacy, where somebody reading about
privacy will find it and somebody pressing Add will not have to skip it. Nothing technical remains
in the interface — no "cross-origin", no "directory handle", no "provider", no file-size limits in
the copy of a button.

## Bringing a library across

Two ways in, both of them deliberate and neither of them silent.

**A folder.** Add Music offers it beside the file picker, and the copy changes with the browser:
where a directory handle can be kept, the choice promises the folder will be remembered and read
again later; where it cannot, it says the folder will have to be chosen again and does not pretend
otherwise. Reading shows the folder's name where the button was, so a large folder never looks like
a dead click. Remembered folders are a short list of rows — name, the date it was last read, and
two text actions, _Allow and read again_ and _Forget_. The browser's own permission prompt is the
only thing that ever asks for access, and it is always behind a click.

**A playlist.** The sheet is a paste field, a _Choose a file_ button and one line saying what a file
may be, because that is the whole job. Reading it produces a preview rather than a result: the count
"12 of 18" in large type, three statuses to the right of it, then a dense list of at most sixty rows.
A matched row names the local song it became, an ambiguous one says the closest song needs a listen,
a missing one is simply dimmed and left out. The playlist name is prefilled from the file. The
confirm button states the number it will write, and the done state says what is now in the library
and that nothing was moved. Links are answered honestly and immediately — the list behind a Spotify
or YouTube link lives behind an account Wave does not have — instead of a spinner that ends nowhere.

The list rises once on arrival with the reveal fade; rows do not animate individually, because a
hundred staggered rows is a performance problem dressed as a mood.

### The same movement on Windows and Android

The motion tokens are not a web-only idea. Windows keeps three shapes in `Motion.cs` — `Rise` for
a page arriving, `Settle` for a cover that becomes a new song, and `Fade` for content that changes
in place — each with the same short ease the site uses (`CubicEase` for the rise, a 0.12-amplitude
`BackEase` for the settle, which is the WPF translation of the web's one-overshoot spring). Both the
Animations preference and Windows' own "show animations" setting collapse them to nothing, and no
code path waits on one to finish. Android's page change adds the same rise under its cross-fade on
a non-bouncing spring, so a screen arrives from a few pixels below rather than dissolving in place.

## Motion language

Movement is split by purpose, not by size. Springs carry anything the user operates: cards, rows, sheets and artwork, so they settle with a little weight. Eased fades carry pure appearance changes: lyrics, veils, overlays and colour, so they never overshoot. The stage uses a restrained `cinematic` spring, while ordinary entrances keep text sharp without blur; lists use one parent with staggered children so a grid arrives as a group and not as noise. Every token collapses to `{ duration: 0 }` under reduced motion, and the variants drop their offsets, so the layout does not move at all.

The native builds follow the same principle with platform springs, not the web's numbers — a native control that overshoots less than a browser control still settles on the same curve families (Compose `spring`, SwiftUI spring, WPF cubic/quintic eases), and each collapses to instant under the system reduced-motion/animations switch. For colour, the native shells derive their palette from the same hue-226 HSL family the web HSL tokens use, rather than hand-picking hex values: iOS states the HSL numbers directly, Android computes them in the theme, WPF declares them per theme. Artwork-driven chrome (the immersive idle room glow, playlist sleeves) takes its hue from the same FNV-1a hash of the item id on all four surfaces, so the same song glows the same way everywhere.

## Native Mix engine

`MixAudio` owns a primary native Audio deck and lazily creates one spare when crossfade is enabled. It preloads only the next eligible queue entry. With finite durations, a decoded incoming source and remaining time within the fade window, it starts the incoming element, validates that the playing queue target is still current, promotes its identity, and applies media-clocked staged gains (`handoverGains`: a smooth phase, then complementary `cos`/`sin`) over at most the automatically selected pair window, remaining outgoing duration and half incoming duration. A 20 ms timer updates gains, with native-position/blend reporting approximately every 50–60 ms; volume and mute affect both decks. Blend state exposes the original outgoing/incoming Blobs, elapsed fraction and actual fade duration, which the sleeve uses to draw the same two moves the audio makes: the new cover opens from its centre while it arrives, and the old one settles back once both songs are already playing. No transition meters or banners are rendered. A 180 Hz lowshelf swaps the low end once, a playback-only low-pass closes the outgoing song's top, and a level match pulls the louder of the two down by at most 6 dB so the join is not heard as a drop in volume; all three are restored when the overlap ends. Cancellation/completion clears that state; under reduced motion the sleeve keeps only the plain cross-dissolve and drops the movement. Outgoing media events cannot advance or error the new current song. Preparation/play rejection retains the outgoing song and falls back to normal transitions. Generation tokens discard stale pending starts; pause/seek/source replacement cancel overlap. Removed outgoing queue/library entries cancel their tail. Repeat-one and single-entry repeat bypass crossfade. Blob bytes are not processed or re-encoded. Browser restrictions and throttled background timers can limit ramp smoothness.

## Compact chrome and Home composition

Navigation receives existing derived album/artist/playlist/favorite counts and the same `browse` callback as Home; no duplicate data loading or simulated collections are introduced. Desktop collection shortcuts preserve the established clearing of stale group/search state. The main navigation stays a single accessible landmark; collection actions are a labeled group with distinct accessible names.

Home memoizes real groups/recent tracks, uses local daily mixes and a responsive song/secondary-panel dashboard. Album shelves and mobile shortcuts scroll within their containers rather than overflowing the document. The 64 px collapsed player preserves all desktop actions and the explicit full-screen opener/focus-return behavior.

## Three-platform update

Settings contains settings only: each section card is a single word, and every row is a switch or a control. Home is the initial web page; Settings is now a full page, not a dialog. Lyrics starts open in a collapsible section each time Now Playing expands or the song changes. Redundant source/playback status text is removed. The original curved W mark replaces generic waveform bars. Online automatic lyrics is optional/off initially, while manual one-song lookup remains available. Exact/search requests validate artist/title/duration, identify the client, and honor provider cooldowns; availability cannot be guaranteed. Crossfade uses incoming media time and equal-power gains, not elapsed wall time. Duplicate cleanup merges only confirmed byte-identical records, preserving references; same-name groups are reviewed non-destructively.

Separate native Android (Kotlin/Compose) and Windows (C#/WPF) source implementations exist; earlier web-only scope statements in previous design revisions apply to the web architecture, not the entire project. They are early, uncompiled in this workspace and lack full web parity. [PLATFORMS](PLATFORMS.md) is the authoritative build/status matrix. [Privacy](../PRIVACY.md) describes data flows, rights and unresolved public-release obligations.

## Reload restoration and listening stage

`playbackSession` validates versioned localStorage session data before reducer restoration. Library hydration prunes missing IDs and reconstructs queue/order before audio loading. Restored playback is always paused; `loadedmetadata` applies the selected position, clamped to the native duration. Periodic and page lifecycle saves include the decoder clock rather than a fabricated timer. Queue reconciliation preserves play intent for surviving tracks.

The decoder reports duration with its source track ID, so late metadata cannot overwrite another song. Significant corrections update metadata and invalidate only stale online-lyric caches, never local lyrics or the stored audio bytes. Exact lookup uses cleaned/inferred title and artist; recording editions, duration and the resulting timeline constrain synchronization.

### Icons, the clip stage and the two cards

Every icon in the app is drawn in `src/components/Glyphs.tsx` with the same pen as the wordmark — one stroke weight, round caps, shapes that lean off the grid — instead of being taken
from an icon pack, because a screen of grid-perfect glyphs reads as a template. With a clip playing,
`.player-normal-view.clip-live` lays everything over the picture: the sleeve and the song's text in
the top-left corner, with the artist and the album on one line under the title; the words of the song
in the bottom-right corner; and one compact transport along the foot. Two soft gradients, one at the
head and one at the foot, carry the type over a bright frame, and the middle of the picture is left
to the video. Closed, the words keep only their toggle in their own column, so nothing jumps when
they open. It is one grid and a rule per width — narrower windows shrink the side columns, and below
860 px the record and the words drop under the picture while the transport keeps its place. An embed
of someone else's player is sound and picture only: the frame takes no clicks, no focus and no
hover, a paused clip is dimmed and softened so YouTube's own overlay cannot be read through it, and
a still — an audio upload, an art track, a cover-art video — is skipped rather than shown, because
Wave's sleeve is already on screen. Three things keep the picture honest: the palette's spectral wash is switched off at the
root (`data-clip="live"`) because it used to paint a colour gradient over someone else's footage; the
veil is a vignette around the edges rather than a blanket over the middle; and on a phone held upright
the video takes a 16:9 band of its own at the top, whole and uncropped, with the player underneath,
because cover-cropping a landscape video into a portrait screen keeps the middle third and throws away
the rest. The break
card floats low and small over a dimmed page rather than taking the screen over, and the silence
question is one sentence above the bar with two answers. Both are `role="dialog"`/`role="status"` with
no technical text, and both are animated through `useWaveMotion` so reduced motion keeps them still.

`PlayerBar` owns lyric disclosure and uses `useIdleListening` for the restored thirty-second artwork/video scene. Entering or leaving it plays a shared-element morph: the cover, eyebrow, title, artist, album, Mix cue, timeline and lyrics surface travel between the expanded layout and the idle scene (a FLIP ghost layer on the web, `matchedGeometryEffect` on iOS, `SharedTransitionLayout` on Android and a transform-based flight on Windows), the controls settle downward and the background deepens in place rather than being swapped. Focused, visible playback may enter it automatically; input wakes it, and editing/text inputs block entry. Enabled video stays in the same stage behind compact credits and cinematic lyrics. The bounded listening grid is still separate from the cinematic lyric stage, which is a reading mode inside the open player. No second audio element/clock is introduced by it.

Lyric rows use size-container typography and whole-line clamping instead of clipping half-glyphs. The missing-lyrics state removes redundant controls/hints on short screens so import/retry remain reachable. Focused text editors outside dialogs do not stop the lyrics from following, because nothing opens on its own any more.

## Global tones and playlist identity

`useAppPalette` samples the playing local artwork (or restores neutral roles on pause) and updates root tonal variables. `document.startViewTransition` snapshots the CSS change; the new root clips from a bottom-centered circle. The initial neutral state, reduced motion, unavailable API and hidden documents avoid animation. `wave-palette` stores only hue/saturation for consistent standalone privacy-page appearance.

`playlistIcon` creates escaped deterministic SVG data URIs. `usePlaylistVisual` samples up to twelve distinct member artworks locally, shares a bounded 64-entry promise cache and computes a multicolor icon in memory. Explicit artwork bypasses generation. `useArtworkColor` tones the resulting playlist surfaces independently from the global current-song palette. No database migration or audio-storage change is needed.

## Discovery refinement (web)

`SearchPage` owns a composer, local result-category state and grouped derived song/artist/album/playlist results; the same five kinds and the same grouping exist on Android, and Windows names the artists, albums and playlists it found above the songs, so a name typed on any of the three leads somewhere. The App retains query/navigation state and clears stale collection state when changing destinations. Only Search has a composer; Home, Settings and Library have no repeated search/filter field. `musicIdentity` centralizes accent/case/punctuation normalization and order-independent token matching; songs and playlist filters share it. No schema, audio-storage migration or remote search service is introduced.

Import and lyric lookup share conservative filename identity parsing. Metadata-only inference is not acoustic fingerprinting. Existing saved metadata is not silently migrated or overwritten. Lyric query cleaning preserves numeric titles and edition descriptors while removing presentation/featured-credit decorations. Each provider candidate is parsed in isolation; malformed timing falls back to valid plain text, or is skipped so the next verified candidate can be tried. A rejected album-specific exact response retries without album, with the existing request spacing, bounds and recording guards.

## Motion, energy and lookup lifecycle

`StartupAnimation` is a short initial W/line/wave/W morph, bounded by library hydration and one initial presentation. Reduced/disabled motion removes the artificial dwell. `useInteractionRipples` attaches one delegated pointer listener, creates only short-lived noninteractive spans inside eligible controls, and cancels active effects during cleanup. `useWaveMotion` subscribes to native reduced-motion changes via `useSyncExternalStore` in addition to the application preference.

`amplitudeEnvelope` reduces decoded channel samples to ten RMS-amplitude bins per second without phase cancellation. `useMusicEnergy` analyzes supported source Blobs separately with OfflineAudioContext at 22,050 Hz, caches compact envelopes in a Blob-keyed WeakMap and reads the active native clock. Sources over 24 MB or a known 20-minute duration are skipped; decoding failures are silent visual fallbacks. The extra decode is never connected to playback and never stored or uploaded. At most 25 visual updates per second smooth attack/release and update root CSS variables; pause, hidden/unfocused state, buffering, volume/mute and both motion preferences gate the effect. Visuals represent the selected source, not microphone/device output or the sum of crossfading decoders.

The lyric hook now uses request generations and abort checks so a canceled request cannot clear a newer request's loading state. Manual requests survive interrupted imports; pending work is visible immediately. Explicit retries bypass generic automatic-error backoff but not persisted provider Retry-After. Automatic reconnect retries only an eligible failed current song. Missing/inaccessible/invalid Retry-After receives a finite minimum 60-second cooldown rather than NaN. The UI exposes the remaining pause. Unknown-duration lookup starts at structured search; exact 400/422 responses fall through instead of ending the whole lookup. Featured-credit parentheses and common LRC single-second/comma/offset-whitespace/line-ending variants are accepted without relaxing recording identity or duration/timeline guards.

## Bounded player stage and measured light

`src/styles/player.css` owns the expanded stage/transport namespace, replacing obsolete competing player selectors. Record/reader/transport have explicit grid areas; the artwork size is bounded by its actual record container, including short landscape. `PlaySymbol` has a fixed icon slot during presence transitions. The seek component observes its rendered width: the full SVG path extends beyond both edges and travels by exactly one 32 px period inside a progress clip. The thumb is outside that clip, stays inside the SVG and retains a transparent native range hit target with standard keyboard behavior. Pause flattens the path; reduced motion stops translation.

`useMusicEnergy` samples live RMS every 40 ms, compresses dynamic range for quiet passages and smooths attack/release. Capture initialization has bounded retries; unavailable/suspended analysis can use the existing envelope fallback (24 MiB / 20-minute advertised-duration bound). Capture tracks, source/analyser connections and context are disposed on pause, source replacement, unmount or motion opt-out. Blur/visibility suspends visual analysis. Root variables drive a tonal modal light layer above its background paint and below interactive content; silence/mute/pause make it transparent. This is source-amplitude visualization, not device-output measurement or BPM detection.

Lyric text stays primary. Synchronized precision is available through accessible descriptions/tooltips, plain text is labeled **Text lyrics**, and LRCLIB attribution remains linked. Editing/follow/paging use compact controls. Native details reveal timing adjustments deliberately.

## Spectral listening, album verification and asynchronous ownership

`MusicAnalyzer.readBands()` measures a 2048-point spectrum alongside RMS. `spectrumBands` sums finite spectral power in 35–250 Hz, 250–2500 Hz and 2500–12000 Hz bands and bounds the visual result. These bands do not identify instruments or separate vocal stems. Independent phases advance from measured band energy, moving three soft radial light falloffs in `MusicLighting`, without SVG wave silhouettes, filters, synthetic BPM or an audio destination connection. The envelope fallback has only amplitude information and makes no spectral-separation claim. A resume grace period avoids eagerly decoding fallback audio while live capture is starting.

`WaveSeek` is shared with the compact player. Small screens expose a slim, in-bar track while preserving the 64 px bar and independent transport. Queue is a separate `QueuePanel` in a themed modal sheet; it keeps a scrolling list, marks the selected row, shows real total duration, and dispatches a current-row jump without seeking to zero.

Album comparison preserves the original request metadata but canonicalizes common bracketed deluxe/reissue suffixes for ranking. An album match outranks duration-only candidates. A conflicting performance edition is rejected; other conflicting albums cannot authorize timestamps, and their otherwise verified plain text is deferred until album-free exact and structured/free-text searches have been examined. Unknown album metadata is not invented. Cache identity v3 retries old misses without replacing local/embedded or already saved lyrics. Actual live provider availability remains outside controlled-response test coverage.

Native playback has a play-intent token distinct from crossfade generation. Old play rejections cannot stop a newer play intent; stale transition promises cannot pause a deck now owned by a newer command or clear its pending state. Restore cleanup captures its original element rather than querying a later active deck. Native output, gain policy and source bytes remain unchanged.

Palette transitions cancel obsolete reveals and generation-guard update callbacks. Named listening snapshots and tonal surface transitions cover the full player; motion opt-out disables the added transitions. Privacy reads only appearance preferences, shares the exact Wave background roles and listens for system/storage appearance changes. No legal text, permission or provider was added.

Lyric-clock rendering is limited to about 30 updates per second; unchanged neighboring rows avoid time-driven rerenders. Active-line fitting resets prior fitted sizes, uses bounded binary search and recenters once after sizing, rather than starting a smooth scroll then immediately snapping it. Offset writes resume following, support reset and recover after false/rejected saves. Cinema pauses the hidden reader's extra clock, explicitly hides the normal view and keeps source playback independent.

## Media-clocked mix and contextual interaction

`wave-mix-v2` is the single automatic Mix switch, enabled for fresh installations; legacy disabled overlap preferences remain disabled. There is no duration slider or classic/staged mode selector. `mixGains` applies a smooth staged phase to complementary sine/cosine gains: entrance, central overlap and tail release. The public Mix path always uses the staged phase. The mode is captured at overlap start so changing the setting cannot jump an existing fade's gains.

`sourceEnvelope` shares one bounded decode Promise per original Blob with visual fallback (24 MiB / 20 minutes). `amplitudeEnvelope` includes all decoded samples so a periodic tone cannot alias into apparent silence. `mixCues` considers only very low source RMS, recordings at least eight seconds long, skips at most four seconds of leading/trailing silence with safety margins, and requires at least 350 ms of savings. Missing/unsupported analysis keeps 0–duration. Estimated silence does not automatically shorten playback; explicit listener trims remain authoritative. Lyrics, seeking and session positions use the original recording clock. No output audio graph, tempo/pitch modification, beat matching or Blob rewrite is introduced.

The queue reducer validates permutations, preserves selected ID and play intent, writes the new `orderedQueue` and exits shuffle. `QueuePanel` uses a controlled Motion reorder group plus non-drag alternatives. Existing session persistence saves the result. A target guard rejects a pending handover if queue edits changed its destination.

App-level context delegation resolves `data-track-id` on song rows, Queue and player surfaces. `ContextMenu` uses a native modal dialog for top-layer placement and focus containment, viewport-clamped pointer/keyboard placement, enabled-item keyboard navigation and focus return. Selected text, edit fields, links, Shift-right-click and other editing dialogs retain native behavior. Library deletion is available only through the existing options/confirmation flow.

`useAppPalette` consumes actual blend progress, caches the displayed outgoing origin until artwork is decoded and interpolates the shortest hue arc plus saturation without per-frame snapshots or storage writes. It persists the final palette and cancels stale reveals. Reduced motion applies the target directly.

## Import verification, continuous listening and rendering budget

A reusable same-origin module worker parses embedded metadata off the UI thread; unavailable workers retain the direct parser. File-level bad tags do not disable workers for later files. Import still saves each original Blob immediately and sequentially, preserves content-hash deduplication and yields low-priority UI updates. Supported embedded front covers are preferred; bad artwork cannot discard good tags. Local checks report completeness without claiming recording identity.

Catalogue verification and external cover completion have been removed from the service, hooks, Settings and library mutation API. Legacy verification preferences/check suggestions are inert. Previously stored user data stays intact; no deletion or re-import migration is run. The local review derives completeness from current fields. LRCLIB remains an independent opt-in lyric service.

Autoplay prepares a continuation at the final recording's boundary, retaining its source/time for Mix preloading. Native ended also has an ordinary-transition fallback. The reducer replaces exhausted queue history with current plus unique next IDs, avoiding repeated-ID ambiguity; original per-track positions remain local. Context weights favor artist/album, genre, era, duration and favorites, with randomness and recent alternatives. Repeat and pause cannot trigger continuation. A library containing only the current song stops unless repeat applies.

Playback root time updates are bounded near 10 Hz, while actual gain/overlap reporting and local lyric clocks remain independent. Seek paths rebuild only on geometry/play-state changes, artwork decodes lazily/asynchronously, Search is memoized with deferred filtering, and queue ID resolution is indexed. Collections over 120 entries use plain rows rather than per-row layout animation; CSS off-screen containment reduces painting but does not virtualize the DOM. Visual RAF is canceled on blur/hidden state and resumed on focus. Phone touch targets and paged metadata review bound the new controls; short entrance staggering respects reduced motion.

## Settings hub and bounded collection labels

`SettingsPage` keeps a local selected-section state and mounts only that section's controls; expensive storage/audit work is deferred until Storage opens. Six keyboard-accessible cards replace the long options sheet. Opening a submenu focuses its heading; returning focuses the originating card. The existing app-level Back still restores the original Settings opener. Player ownership is unchanged.

Phone Library categories wrap instead of requiring horizontal discovery; counts are derived from the actual collections. Flex/grid children explicitly shrink, long prose breaks safely and two-line card/song clamps coexist with single-line compact credits. Original strings are never shortened in storage; full metadata stays in accessible labels, detail pages and Song options. With no selected song, the empty fixed player is hidden and bottom clearance adapts, retaining navigation access. Playback-stage viewport bounds remain independent.

Playlist defaults are flat local SVG labels with a consistent glyph, restrained deterministic tones and a member-color spine; no gradient, randomized decorative mark or rotation is used. Custom artwork wins. A memoized ID map replaces repeated whole-library scans while resolving member artwork.

## Local daily mixes and editor lookup

Home no longer duplicates the selected session. `dailyMixes` partitions unique local songs by their first useful genre tag, then by main artist only when no genre is available. Generic/unknown tags are excluded. It chooses up to three sufficiently populated groups, limits each to thirty songs, rotates the first track daily and seeds the rest from group/day. No guessed mood/style, audio upload or persistent generated playlist is created. The component refreshes at local midnight and on return to the tab; existing queues stay intact.

The lyric editor owns a separate abortable search and result preview. Automatic lookup defers while editing so a background request cannot silently replace a draft. Only explicit Use/Save actions change text/storage, and source attribution survives an unchanged downloaded draft. All LRCLIB callers consult the same persisted provider cooldown. Editing does not depend on a selected/playing decoder.

Import-worker jobs now time out after thirty seconds, clear settled timers, dispose idle workers and handle message transport failure. Timeout fallback retains the importer's filename/source-Blob path without repeating the same potentially stuck parse on the UI thread; later imports can create a fresh worker.

## Independent Windows structure

The Windows client keeps WPF and OS decoders, not the React bundle. `MainWindow` owns native playback/session state, `MainWindow.Browse` builds collections/search/playlists/queue views, and `MainWindow.Settings` owns the six settings destinations and editor. `Collections.cs` contains dependency-free playlist resolution, queue movement, bounded Mix windows, tag-based daily groups and atomic JSON helpers. A separate console contracts runner exercises these rules; an isolated WPF smoke entry point captures real native layouts without accessing the user's library. Optional lyrics remains the only provider flow.

Web daily mix views retain an explicit selection snapshot, resolve it against current tracks and persist saved copies through one IndexedDB transaction. The Home card is navigation, not an implicit play action. Promotional captures use an isolated demo browser context and original assets, never a real user library.

## Refinements carried into the current release

On phones, Home's collection shortcuts use a balanced three-plus-two grid; no category is hidden behind a horizontal shelf. Daily mixes open a playlist-like page with artwork, label, count/duration, explicit Play/Shuffle, Save as playlist and ordinary song rows. Reset scrolling on entry so a previously scrolled Home does not crop the new heading. Wrap actions at narrow widths and retain at least 44 px targets.

The independent Windows UI follows the same hierarchy with native controls: rail, rounded main surface, collection cards, row metadata navigation, compact dock, artwork/lyrics stage and six Settings destinations. Its platform-specific dialogs and reduced feature set are documented rather than presented as pixel-perfect web parity. Dark/light ink, caret and selected-row colors are explicit.

Provider coordination relies on the same origin and available browser capabilities. Without Web Locks, scheduling is tab-local. If storage is denied, the client retains its own spacing/cooldown in memory, but cannot promise a shared deadline across tabs. No cross-origin or other-application coordination is claimed. Existing cached lookup keys are preserved to avoid a full-library re-fetch after this change.

## The Remix page

Remix is a page, not a panel bolted onto the player. It answers one question — what was this
week — and stops there. The card at the top holds the time, the plays, the songs and the
artists, plus one line comparing it with the week before. Under it, Your Remix: the songs
played most, in the order they were played, with Play Remix and Save as playlist. Then the
artists behind the week, and finally the three weeks that came before it — a range, the time
and plays each one held, and a line to play it again. A page about the past is worth keeping
more than seven days of.

History itself keeps every play from the last five weeks before the count starts letting older
ones go, so a look back at four weeks is always complete. A week is bounded at both ends; the
week before a given one is never allowed to swallow the plays of the week after it.

The old page showed a fortnight of bars, a recent list and artist tiles. All three are gone.
A recap that takes a paragraph to explain is a dashboard, and a week of listening is something
people look at once and leave; fewer numbers, read faster, is the better page.

The counts read as words, not as clocks: "3 min", "1 h 30 min", "less than a minute". A
listening total is a quantity, and a quantity formatted as `0:03:00` reads like a track length
that has been left running. Only one action sits near the numbers — clear history — because
everything else would be a button looking for a reason.

The only colour on the page belongs to the week: the sleeve of the top song, with the runner-up
turning slowly behind it, both drawn in the song's own accent. Nothing here is a badge, a ring
or a graph for its own sake.

## Android: a phone app, not a port

The phone build was rebuilt rather than transposed. Its shape comes from what a phone does
well: five destinations across the bottom, a collection with shelves instead of one long list,
sheets that rise from the thumb's edge instead of dialogs, and a player that is a media
session first and a screen second.

The mini player sits above the navigation, never over the content and never hiding. The full
player is a page you open, with the cover, the position, the transport and the lyric; collapsing
it returns to where you were, and back closes what is open before it leaves.

Adding music is an explicit choice, made once per import: files, the device's own indexed
music, or a folder. The sheet says what each one does in a line. Nothing is scanned on launch,
nothing is downloaded, and nothing is read without one of those taps.

## One rhythm, one placeholder, one sentence per row

Three defects that had survived several rounds of polish were all the same defect: a rule
written twice, or written once per platform.

**Headings on Home.** The collection, the daily mixes, the recent albums and the shelves below
them each carried their own size — 18, 24, 22 and 20 pixels — and `.home-content > section +
section` was declared twice, at 36 and at 24, so the later copy silently won and the daily
mixes sat against the cards above them. One rule now sets the size and the gap for the whole
home column, and the page reads as one page with four sections rather than four pages stacked.

**The cover that had no cover.** A daily mix has no sleeve of its own, so it borrows the first
track that has one. Where nothing in the library has artwork, the web client drew a generated
label with initials and a spine while Android and Windows showed the quiet note that every
other cover-less song shows. The generated label is gone from the mix cards: one placeholder,
the same one, on all three. `playlistIcon` remains for playlists, which do have an identity of
their own.

**Settings that explained nothing.** The Windows window said what each Settings section was
for in a line under its name ("Theme, larger text and motion"); the web page and the phone did
not, so the same seven words meant three different things depending on the screen. All three
now carry the same one-line description, and the phone's hub lost a "Back" strip at its top
level, where back had nowhere to go.

The empty player says the same thing everywhere too: _Nothing playing_, and under it
_Choose a song from your library._ — on the web as a paragraph, on Windows as a hint that is
hidden again the moment a song starts.

## The language, decided once and never mentioned

Wave opens in the language the device is already in. There is no first-run sheet asking which
language you would like, no banner saying it noticed, no flag in a corner: a Spanish phone gets a
Spanish app, everything else gets English, and the only place the decision is written down is a
row in Settings → Appearance where it can be pinned to English or Spanish instead of following
the system.

The dictionary (`i18n/es.json`) is keyed by the English sentence itself rather than by an
invented identifier. Two things follow. A screen that has not been translated yet still reads as
correct English instead of showing `settings.appearance.title`, and a translator never has to
open the code to know which string they are changing. Placeholders are braces — `{count} songs`
— so word order can move, which Spanish needs more often than English does.

The same file is the source for the phone and the window: `scripts/build-i18n.mjs` turns it into
the lookup tables those apps compile in, so the three versions cannot drift into three different
Spanish sentences for the same button.

### Candidate Remix hierarchy

The selected highlight occupies the full natural row. Other summaries become short horizontal cards with 64 px artwork (48 px on mobile), smaller type and all labels/actions retained. This is a hierarchy change, not a reorder: sections before/after the chosen card remain before/after it. Player actions animate their glyphs, not their hit targets; generic icon presses use a restrained 0.96 scale.
