# Wave internal API reference

**Reviewed 28 December 2026 · version 0.3.0 (release candidate, planned for 28 December 2026; not released yet).** This is a source map, not a stable public API. Interfaces can change; use the linked source and tests as the authority. The web and native apps are separate implementations, not interchangeable APIs. For user instructions see [the guide](USER_GUIDE.md); for platform differences see [the matrix](PLATFORMS.md).

## Web library

- `src/domain/types.ts` defines `Track`, `TrackMetadata`, `Playlist`, `ArtistProfile` and `AlbumOrder`. A `Track` can have an optional local `blob` or a YouTube source; it may carry artwork, lyrics, audio information, album artist and editing history. Do not assume every track has local audio.
- `src/data/library.ts` opens the `wave-library` IndexedDB database (version 5). It stores tracks, playlists, artists, album orders, plays and remembered folders. Metadata edits affect the Wave library, not original files.
- `src/data/import.ts` accepts MP3, WAV, M4A, OGG, FLAC, Opus and WebM, with a 200 MiB file limit. `readTrack` reads local tags including `albumartist`, and falls back to file or folder information when necessary.
- `src/domain/collections.ts` groups albums using album artist when present, otherwise the song artist, together with the album name. Each song retains its own artist. Existing tracks without an album artist are not automatically re-read from their files.
- `src/hooks/useLibrary.ts`, `usePlaylists.ts` and `useCustomizations.ts` coordinate persistent state and UI updates. The database operations in `src/data/` are asynchronous and may fail.

## Playback, lyrics and listening

- `src/domain/player.ts` contains the queue reducer. `src/hooks/usePlayer.ts` coordinates playback, Mix, repeat, shuffle and autoplay; `src/audio/MixAudio.ts` manages audio playback. Local playback depends on browser support for the actual file codec.
- `src/domain/lyrics.ts` parses lyrics. `src/components/LyricsPanel.tsx` follows timed lines, pauses following during manual scrolling and resumes a short time after pointer exit or touch end with a gentle overshoot when motion is enabled; the follow button remains available.
- `src/hooks/useListeningHistory.ts` records local listening events for recaps. The web Privacy setting disables mood-dependent greeting, Home recommendations, continuation and Daily Mix grouping, but does not delete listening history. Mood inference and song analysis are in `src/domain/mood.ts`; transition analysis for Mix is separate.
- `src/components/LocalFeedback.tsx` stores optional feedback and use counts locally under `wave-local-feature-feedback-v1`; the Privacy setting stops the prompt and use counting without deleting past responses. The web Privacy online-features switch stops optional service requests, YouTube playback and video embeds, remote artwork and device connections. Online controls stay disabled without changing their saved choices; re-enabling restores those choices. The switch does not control other apps, browser traffic or explicitly opened external links.

## Backups (web)

`src/data/backup/index.ts` exports `exportLibrary`, `importLibrary`, `prepareLibrary`, `encryptBackup`, `decryptBackup`, `deviceFingerprint` and `isEncryptedBackup`. `prepareLibrary` validates an archive and reports counts; `restore(skipDuplicates?, merge?)` writes in one transaction. The default requires an empty database; the web UI explicitly opts into non-destructive merge. Duplicate detection is within the copy, not against existing songs; colliding IDs are remapped and existing artist profiles and album order take priority. Settings, remembered folders and device links are not included. See [backup format](BACKUP_FORMAT.md) for authentication, limits and caveats.

WAVEBK2/WAVEBK1 is the backup format shared by the web, Windows, Android and iOS clients: all export a device-signed archive (the web adds the copy to the existing library without overwriting; Windows, Android and iOS restore into the existing library without overwriting, skipping duplicates on request). Cross-platform round trips have not been verified end to end. Backup is not cross-platform synchronization.

## Worker routes

`src/worker/index.ts` handles `/api/pair/*` (the optional device-linking rendezvous from [PAIRING](PAIRING.md): `create`/`join`/`answer`/`poll`/`cancel` on two-minute Durable Object rooms, per-IP rate limiting, signaling only — no audio or library contents; disabled when the `PAIR_ROOMS`/`PAIR_LIMITS` bindings are absent), `/api/download/:platform`, `/api/import-playlist`, `/api/youtube-meta`, `/api/youtube-playlist`, `/api/youtube-search`, `/api/deezer-search`, `/api/word-lyrics` (NetEase search through the encrypted weapi flow plus the lyric itself; Kugou stays as the client-side secondary source), `/api/artist-image` (looks up a standard Wikipedia article in the browser's language, with English as a fallback, and returns its Wikimedia-hosted thumbnail only when the page is artist-like and the title matches) and `/api/artist-photo` (a read-only proxy limited to Deezer's artist-image CDN and Wikimedia's `/wikipedia/` thumbnail paths, JPEG/PNG/WebP/GIF up to 5 MB). Request validation, provider restrictions and methods are defined in the handlers; every `/api/*` route answers with `cache-control: no-store` and `X-Content-Type-Options: nosniff`, and the static site carries the Content-Security-Policy, frame, referrer and permissions restrictions documented in [PLATFORMS](PLATFORMS.md#browser-and-cloudflare). They do not constitute a user-account or music-storage service. Deployment and provider behavior can differ from the development version; see [development](DEVELOPMENT.md) and the Worker source.

## Validation

Run `npm test`, `npm run lint`, `npm run build`, and relevant browser tests after a change. Native builds and real-device behavior require separate validation; a passing web test or unsigned iOS build does not establish either.
