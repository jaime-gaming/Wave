# Device linking: pair, transfer, sync

**Leer en español: [PAIRING.es.md](PAIRING.es.md).**

**Reviewed 28 December 2026.** Linking ("Link devices" / "Dispositivos") ships on all four apps on the same v2 protocol: the **web client** (reference implementation, `src/sync/`), the **Windows** app (cryptographic core in `platforms/windows/Wave.Windows/WaveSync.cs` with the v2 state machine, WebRTC transport and Devices UI under `Wave.Windows/Sync/`, its contract checks — conformance plus adversarial — in `Wave.Contracts.Tests`), the **Android** app (`sync/WaveSyncEngine.kt` over `WaveRtcTransport.kt` and `WaveRelayClient.kt`, settings page in `ui/LinkDevicesSection.kt`, conformance and session tests under `app/src/test/.../sync/`) and the **iOS** app (`Wave/App/WaveSyncEngine.swift` and `WaveSyncTransport.swift` over the WebRTC package, protocol core in `Wave/Core/WaveSync.swift`, settings page in `Wave/App/Views/LinkDevicesSettings.swift`, tests in `WaveCoreTests/`). The Windows CI job runs the contract runner, the Release build and the WPF smoke and publishes the Settings → Devices screenshot. All four converge on one fixed cross-platform test vector (raw ECDH secret, SAS `349675`, HKDF-SHA-256 session key and a reference ciphertext) pinned in web (`src/sync/conformance.test.ts`), Android (`WaveConformanceTest.kt`), iOS (`WaveConformanceTests.swift`) and the Windows contract runner (`Wave.Contracts.Tests`).

Opening the web client on an Android, iOS or Windows device links browser libraries, not the installed apps' private libraries. Cross-app pairs follow the same conformance vectors on every app.

**Honest verification status (28 December 2026):** linking is built and CI-checked everywhere, but real-world pairs (web ↔ Android, web ↔ iOS, web ↔ Windows, native ↔ native) have not been exercised end to end on physical devices — connecting, re-pairing, interruption, hostile peers and failure paths are unproven outside CI. On iOS additionally, **there is no Mac or Apple device available to development, so nothing has been verified on real hardware or even on a local simulator; iOS verification is limited to whatever hosted CI reports, and its CI legs are manual-dispatch-only/report-only.** The protocol has not had an independent security audit. Bluetooth-like discovery, a TURN service and automatic reconnection are not provided.

## What linking gives you — three verbs

### 1. Emparejar (pair)

Pairing establishes a direct, encrypted peer-to-peer channel between two devices:

- Open Settings → Devices on both devices and choose Start linking. One shows a connection code (or QR, on the web); the other enters the six digits or scans it.
- Every connection derives fresh session keys for that one session. Nothing is linked until both devices compare the same six-digit SAS (short authentication string) and confirm it. New devices must be compared; previously remembered v2-confirmed keys can skip the comparison on later connections.
- The connection code is a short-lived rendezvous locator, not authentication; the SAS comparison is the authentication. Pairing expires after two minutes. If the pairing service is unavailable, both devices can exchange a manual link instead.
- v1 sessions are rejected, never silently downgraded. Previously remembered v1 keys must be compared again once.
- Works in the web client, the Windows app, the Android app and the iOS app (iOS: unverified, see above).

### 2. Transferir (transfer)

Once paired, devices move audio and files on request — always with consent, never silently, never through a Wave server:

- **Song loan.** Either side can request tracks the other advertises. The receiver checks size and SHA-256 before storing a copy; originals move in 24 KiB chunks subject to channel backpressure; transfer headers must match an outstanding request. Audio travels directly between the devices while the connection is up.
- **Library copy over the link (web ↔ web, new in 0.3.0).** Either side can offer a backup file with `backup-offer`. Nothing moves until the peer accepts (`backup-accept`) or declines (`backup-decline`). Accepted copies stream as `backup-start` / `backup-chunk` / `backup-complete`, are capped at 200 MiB, SHA-256 verified, and land in the receiver's downloads as a `.wavebackup` ready for the existing restore review. The payload stays encrypted with the backup password end to end; the link never sees the password or the plaintext. Native applications do not implement the backup frames yet.
- **What never transfers:** settings, playlists' semantics beyond the sync flow below, linked-device lists, folder handles, or anything not explicitly requested.

### 3. Sincronizar (sync)

Library sync merges two linked web libraries in both directions (new in 0.3.0):

- **Web only.** The sync frames (`library-sync`, `library-sync-chunk`, `library-sync-end`, `library-sync-result`) are implemented and validated in the web client (`decodeFrame`), the snapshot capped at 8 MiB, SHA-256 pinned and sealed like every other frame.
- **Merge semantics:** songs are keyed by content hash with an id fallback; favourites are unioned; conflicting edits keep the newer record; playlists reconcile by name. **No data is deleted, ever.** If the merge changed anything and the incoming snapshot was not itself a reply, the receiver pushes its own post-merge snapshot back once, so both sides converge to the same library in a single exchange.
- **Audio never moves in a sync.** Tracks the peer cannot play locally can be requested afterwards through the loan flow.
- **Native apps do not implement the sync frames yet.** On Windows, Android and iOS, linking and on-request transfers work, but "Sync libraries now" does not exist; to move a library involving a native app, use a WAVEBK2 backup file instead (see [BACKUP_FORMAT.md](BACKUP_FORMAT.md)).
- Sync is new, needs both devices connected at the same time, no data is lost on conflict by design — but real-world sync pairs on physical devices remain unverified (see honest verification status above).

## Version 2

Version 2 replaces the unsafe version 1 session protocol. Both peers must run the updated client; version 1 is rejected rather than silently downgraded. Previously remembered version-1 device keys must be compared again once; only version-2-confirmed keys can skip the comparison on later connections. Every connection uses fresh nonces and proves possession of the corresponding private key before reaching `paired`. If an older browser cannot connect, update/reload both clients. This protocol has not had an independent security audit.

1. The optional same-origin pairing service temporarily exchanges the WebRTC offer and answer using a random six-digit connection code or QR. If unavailable, the manual QR/link exchange remains available. The `wave1.d.`/`wave1.p.` prefix is the **signalling envelope format**, not the session protocol version. It contains JSON `{mode, description, candidates}`; the actual hello is sent over the data channel. A signal is limited to 24,000 characters and decompression is bounded. ICE gathering is limited to eight seconds; pairing expires after two minutes. STUN is used; there is no TURN relay, so some networks cannot connect.
2. Each device stores a stable P-256 ECDH identity. Over the data channel it sends a version-2 `hello` with the device id, name, platform, raw public key as base64url, and a fresh 16-byte base64url session nonce.
3. ECDH derives 256 bits. HKDF-SHA-256 uses info `wave-sync-v2 aes-gcm` and a salt formed by concatenating the two `(public key || nonce)` byte strings in lexicographical order. It produces a fresh AES-256-GCM session key. The six-digit SAS is the first 24 bits of SHA-256 of UTF-8 `wave-sync-v2 sas` followed by the two raw public keys in lexicographical order, modulo one million, zero padded. People must compare these digits when first pairing.
4. Confirmations are encrypted and authenticated, proving the sender has the session key. Other application messages are accepted only after both confirmations. The GCM additional authenticated data is UTF-8 `wave-sync-v2 aes-gcm:<sender role>:<sequence>`; roles are `host` and `guest`. Every sealed message has a random 12-byte IV and monotonically increasing integer sequence. This binds direction and sequence to the ciphertext and prevents an old session's frames from being replayed into a new one. Plain application frames and plaintext confirmations are rejected.
5. Once paired, each side can exchange a paginated library index. A request is for selected tracks only; transfer headers must match an outstanding request. Original audio bytes are sent in 24 KiB chunks, subject to channel backpressure. The receiver checks size and SHA-256 before storing a copy. There is no account, cloud music library or automatic upload. A linked peer can request tracks advertised by the other peer while the connection is active.
6. New in 0.3.0 for the web, either side can push a library snapshot with `library-sync` / `library-sync-chunk` / `library-sync-end`. The snapshot is capped at 8 MiB, SHA-256 pinned and AES-256-GCM-sealed like every other frame. The receiver validates it, merges it into its library (songs are keyed by content hash with an id fallback; favorites union, edits take the newer record, playlists reconcile by name), and answers with `library-sync-result`. If the merge changed anything and the incoming snapshot was not itself a reply, the receiver pushes its own post-merge snapshot back once, so both sides converge to the same library in a single exchange. No data is deleted, ever. Snapshot frames carry metadata only; audio never moves in a sync. Tracks the peer cannot play locally can be requested afterwards through the existing loan flow. Native applications do not implement the sync frames yet.
7. New in 0.3.0 for the web, either side can offer a backup file with `backup-offer`. Nothing moves until the peer accepts (`backup-accept`) or declines (`backup-decline`). Accepted backups stream as `backup-start` / `backup-chunk` / `backup-complete`, are capped at 200 MiB, SHA-256 verified, and are delivered to the peer's downloads as a `.wavebackup` file ready for the existing restore review. The backup payload stays encrypted with the user's password end to end; the link never sees the password or the plaintext. Native applications do not implement the backup frames yet.

The six-digit connection code is a short-lived rendezvous locator, not authentication. The
separate SAS must be compared for new peers. A six-digit namespace is guessable: per-IP rate limits,
single-claim rooms, 192-bit host/guest tokens, and two-minute expiration limit abuse but do not
replace user verification or independent security review. The service stores signaling plaintext,
which may contain network addresses, in Cloudflare Durable Objects; no library or audio is sent to
it. Rooms are deleted on collection, cancellation or expiration; rate counters expire in one
minute. Deployments need the two bindings and migration in `wrangler.jsonc`; Vite uses an isolated
in-memory development implementation. There is no TURN service and some networks still fail.

For the manual fallback the initiating browser must remain on the original Wave page while the reply is exchanged. Opening
a reply in a new tab cannot restore the original connection; copy the reply back to the first page.
The transport checks the expected roles and state before applying a signal, ignores an exact repeated
answer and reports a recoverable error rather than exposing browser-specific exceptions. These
checks do not replace the six-digit comparison for unknown peers or guarantee network reachability.

Implementation: `src/sync/transport.ts`, `signal.ts`, `pairing.ts`, `session.ts`, `protocol.ts`, `link.ts`, `librarySync.ts`. Frame limits and exact validation live in those files and their tests. Native ports mirror these files; where behaviour diverges, the web behaviour and the conformance vector are the reference. Bluetooth-like discovery, a TURN service and automatic reconnection are not provided.

## Native work still required

Native implementations must use precisely the v2 signalling, roles, nonce, key derivation, AAD, sequence and consent rules above. They also need storage limits, supported audio types, user-visible import, cancellation and cleanup, and explicit handling of offline, backgrounded, interrupted and hostile peers. A WebView on the hosted site alone is not a native library bridge. It must never receive unrestricted native file access or an exposed arbitrary JavaScript bridge. Do not ship a platform as linked until it has been tested with actual web ↔ Android, web ↔ iOS, and native ↔ native pairs, including failure and re-pairing cases. On iOS this is blocked today: **no Mac or Apple device is available to development, so even a simulator smoke pass has not been run by the developer; only hosted CI (macOS-26, manual-dispatch-only/report-only) exercises the build.**
