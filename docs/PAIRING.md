# Device linking protocol

The **web client** implements this protocol. The unreleased Android and iOS sources also contain an experimental port (Link Devices), verified by unit tests and CI, and the Windows app now carries the full port as well (cryptographic core in `platforms/windows/Wave.Windows/WaveSync.cs` with the v2 state machine, WebRTC transport and Devices UI under `Wave.Windows/Sync/`, its contract checks — conformance plus adversarial — in `Wave.Contracts.Tests`). The Windows CI job runs the contract runner, the Release build and the WPF smoke green and publishes the Settings → Devices screenshot; that is CI verification, not interoperability. All four converge on one fixed cross-platform test vector (raw ECDH secret, SAS `349675`, HKDF-SHA-256 session key and a reference ciphertext) pinned in web (`src/sync/conformance.test.ts`), Android (`WaveConformanceTest.kt`), iOS (`WaveConformanceTests.swift`) and the Windows contract runner (`Wave.Contracts.Tests`). Opening the web client on an Android, iOS or Windows device links browser libraries, not the installed apps' private libraries. Native interoperability still requires real-device interoperability testing of the full stacks; until web ↔ Android, web ↔ iOS, web ↔ Windows and native ↔ native pairs have been tested on real hardware, none of the native linking implementations may be described as proven. Do not describe any native platform as linked.

## Version 2

Version 2 replaces the unsafe version 1 session protocol. Both peers must run the updated client; version 1 is rejected rather than silently downgraded. Previously remembered version-1 device keys must be compared again once; only version-2-confirmed keys can skip the comparison on later connections. Every connection uses fresh nonces and proves possession of the corresponding private key before reaching `paired`. If an older browser cannot connect, update/reload both clients. This protocol has not had an independent security audit.

1. The optional same-origin pairing service temporarily exchanges the WebRTC offer and answer using a random six-digit connection code or QR. If unavailable, the manual QR/link exchange remains available. The `wave1.d.`/`wave1.p.` prefix is the **signalling envelope format**, not the session protocol version. It contains JSON `{mode, description, candidates}`; the actual hello is sent over the data channel. A signal is limited to 24,000 characters and decompression is bounded. ICE gathering is limited to eight seconds; pairing expires after two minutes. STUN is used; there is no TURN relay, so some networks cannot connect.
2. Each device stores a stable P-256 ECDH identity. Over the data channel it sends a version-2 `hello` with the device id, name, platform, raw public key as base64url, and a fresh 16-byte base64url session nonce.
3. ECDH derives 256 bits. HKDF-SHA-256 uses info `wave-sync-v2 aes-gcm` and a salt formed by concatenating the two `(public key || nonce)` byte strings in lexicographical order. It produces a fresh AES-256-GCM session key. The six-digit SAS is the first 24 bits of SHA-256 of UTF-8 `wave-sync-v2 sas` followed by the two raw public keys in lexicographical order, modulo one million, zero padded. People must compare these digits when first pairing.
4. Confirmations are encrypted and authenticated, proving the sender has the session key. Other application messages are accepted only after both confirmations. The GCM additional authenticated data is UTF-8 `wave-sync-v2 aes-gcm:<sender role>:<sequence>`; roles are `host` and `guest`. Every sealed message has a random 12-byte IV and monotonically increasing integer sequence. This binds direction and sequence to the ciphertext and prevents an old session's frames from being replayed into a new one. Plain application frames and plaintext confirmations are rejected.
5. Once paired, each side can exchange a paginated library index. A request is for selected tracks only; transfer headers must match an outstanding request. Original audio bytes are sent in 24 KiB chunks, subject to channel backpressure. The receiver checks size and SHA-256 before storing a copy. There is no account, cloud music library or automatic upload. A linked peer can request tracks advertised by the other peer while the connection is active.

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

Implementation: `src/sync/transport.ts`, `signal.ts`, `pairing.ts`, `session.ts`, `protocol.ts`, `link.ts`. Frame limits and exact validation live in those files and their tests. Bluetooth-like discovery, a TURN service and automatic reconnection are not provided.

## Native work still required

Native implementations must use precisely the v2 signalling, roles, nonce, key derivation, AAD, sequence and consent rules above. They also need storage limits, supported audio types, user-visible import, cancellation and cleanup, and explicit handling of offline, backgrounded, interrupted and hostile peers. A WebView on the hosted site alone is not a native library bridge. It must never receive unrestricted native file access or an exposed arbitrary JavaScript bridge. Do not ship a platform as linked until it has been tested with actual web ↔ Android, web ↔ iOS, and native ↔ native pairs, including failure and re-pairing cases.
