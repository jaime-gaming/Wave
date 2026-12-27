# Wave architecture

**Version: 0.3.0 · Updated 28 December 2026.** This describes the current source, not a promise of feature parity or release readiness. [Platforms](PLATFORMS.md) is the capability matrix; [Validation](VALIDATION.md) records evidence.

## Product boundaries

Wave is local-first, with independent clients. The React/TypeScript web app is the most complete implementation; Kotlin/Compose Android, C#/WPF Windows, and SwiftUI iOS have their own native views, decoders and local persistence. No installation silently transfers its library to another. iOS is source-only and unsigned. Backup restore ships on Windows (adding to the existing library, never overwriting) and on the web; Android and iOS restore is on the native release track. Device linking (Settings → Devices) is built into every app — the web player, the Windows app and the Android and iOS apps all carry the same v2 pairing protocol and are wired into their settings screens. CI builds and tests all of them (the Windows job runs the contract runner, Release build and WPF smoke; Android and iOS run their unit tests and builds). Cross-app linking runs the same v2 protocol in every app. YouTube search/playback exists as a separate preview on Android and iOS; Windows does not have it. See [Platforms](PLATFORMS.md) for the exact limitations.

## Repository map

```text
.github/              workflows and GitHub community guidance
README.md             product entry point
LICENSE, PRIVACY.md   legal and privacy entry points
package*.json         web dependencies and commands
index.html, vite.config.ts, wrangler.jsonc, tsconfig.json
                       web app, build and Worker entry points
src/
  components/         React controls, screens and accessible dialogs
  hooks/              UI state, playback and persistence orchestration
  domain/             music, lyrics, library and collection rules
  data/               IndexedDB, import and backup adapters
  data/backup/        legacy archive, encryption, identity and tests
  audio/              web audio analysis and Mix playback
  sync/               WebRTC linking, pairing and transfer protocol
  services/, worker/  opt-in provider clients and bounded Worker endpoints
  styles/, styles.css Wave tokens, responsive UI and motion
  i18n/, ui/          localization and shared interaction helpers
platforms/            independent Android, Windows and iOS applications
public/               web static assets, privacy page and offline shell
scripts/              build, release and capture tooling
infrastructure: docs/ guides and historical snapshots, tests/ browser tests
```

Root-level configuration and standard discovery files remain there deliberately: npm, TypeScript, Vite, Cloudflare, GitHub and contributors expect them. GitHub's community files live in `.github/`; media, release notes and guides live in `docs/`. Generated build output, dependencies, reports and personal music are not source files.

## Data and playback

The web library is IndexedDB `wave-library` schema 5: tracks and original Blobs, playlists, artists, album ordering, listening history and remembered folders. Settings and playback preferences use localStorage. Import validates size/format, classifies per-file rejections (format, legacy, too large, empty, unreadable), computes a full-file SHA-256 identity; original audio is not rewritten. A running import can be cancelled through a ref-held flag between files; when the pipeline ends it publishes an `ImportReport` (added songs, duplicates, failures with reasons, added bytes, cancelled flag). The report dialog retry button re-feeds only the failed files, and the content-identity dedup keeps that retry from duplicating saved songs. `libraryFootprint` and the report share the same byte sums shown in Settings → Storage. UI components render state, hooks own effects and lifecycle, and domain modules provide reusable decisions. `usePlayer` coordinates the media clock, queue and browser media session; audio analysis, Mix planning and gain/EQ control live under `src/audio/`. Native clients use their own OS decoders and persistence; inspect their platform folders rather than assuming web behavior.

Motion and responsive composition are part of the interface contract. Wave's motion helpers, `prefers-reduced-motion`, the app's animation preference and native performance profiles govern decorative transitions. The player handoff retains a single visible owner of controls and artwork; animation must not affect playback ownership. Test keyboard, screen readers, small viewports, interruption and rapid reversals as well as appearance. See [Design](DESIGN.md).

## Backups and identity

`src/data/backup/legacy.ts` owns the original WAVEBK1 archive and atomic restore. `secure.ts` wraps it in WAVEBK2: password-derived AES-256-GCM encrypted chunks and a signed manifest of ciphertext hashes. A separate non-extractable ECDSA P-256 private key in IndexedDB signs the archive; its public-key SHA-256 fingerprint is shown on export and restore. Compare it through a trusted independent channel: a signature alone verifies possession of a key, not a person's identity. Reset removes the key; a new browser/profile has a different fingerprint. Passwords are never persisted by Wave and cannot be recovered.

Restore validates signatures, chunk hashes, decryption, bounds and archive structure before a review. Exact audio duplicates are detected from bytes, not declared hashes; optionally skipping them keeps the first metadata and remaps playlist, album and history references. Conflicting record IDs are remapped. Restore rechecks **all** library stores inside one IndexedDB transaction; the lower-level default refuses a nonempty library, and an explicit opt-in merge adds the copy without replacing existing records (existing artist details and album orders take priority). Legacy WAVEBK1 imports remain possible but have no cryptographic integrity, device verification or encryption. Cross-platform round trips (web ↔ native), selective restore, streaming-to-disk and independent security review remain unverified or future work. Full format, guarantees and per-platform limits: [Backup format](BACKUP_FORMAT.md).

## Optional network boundaries

No account or telemetry is required. Public metadata lookups are opt-in or explicit as described in [Privacy](../PRIVACY.md): LRCLIB and iTunes can see the song query and connection details; the Worker provides bounded public playlist and YouTube search metadata. Web YouTube uses the official embedded player; it does not extract audio. Local-only Mix cannot guarantee handovers involving YouTube. Linking uses encrypted direct WebRTC with a user-compared code and public STUN; every app requires explicit pairing, and there is no TURN relay. [Pairing](PAIRING.md) documents the protocol and threat boundaries.

The web service worker caches the interface, not the user's audio, artwork or lyrics. The production Worker serves static assets and selected metadata endpoints; deploy is separate from build and tests. Every response carries the hardening declared in `public/_headers` (and applied again by the Worker to its own responses): a Content-Security-Policy pinned to same-origin scripts plus the hashed inline JSON-LD block, YouTube-only frames, and HTTPS-only connections; `nosniff`; `no-referrer`; a camera-only Permissions-Policy; `X-Frame-Options: SAMEORIGIN`. `src/worker/headers.test.ts` keeps the two layers identical and re-checks the JSON-LD hash.

## Validation and changes

Keep the EN/ES dictionary and generated native localization tables in sync with `npm run build:i18n`. Use the commands and native toolchains in [Development](DEVELOPMENT.md). Unit tests cannot establish audible quality, mobile performance, route changes or device safety; validate native playback, backgrounds, Bluetooth, interruptions and reduced motion on real devices. Never claim a signature, CI build or simulator test independently proves ownership, compatibility or actual output.
