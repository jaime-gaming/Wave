# Full-library sync with Android: work in progress

This is not a shipped feature. Android and web still have independent libraries.
The existing protocol v2 implements a paired, encrypted, on-request loan; it is
not continuous sync and Android does not currently implement that protocol.
Isolated Kotlin primitives in `sync/PairingCode.kt` and `sync/PairingSignal.kt` parse connection codes and signaling and calculate the web v2 safety code. An additional `sync/PairingCrypto.kt` prototype implements P-256 key agreement, HKDF and authenticated frame encryption; it is checked against a WebCrypto-generated test vector on the JVM. A v2 pairing session state machine now also exists in `sync/PairingSession.kt`, with a unit-test suite in `app/src/test/.../sync/PairingSessionTest.kt` covering the handshake, sealed frames, replay and tamper rejection, SAS comparison, timeout and self-peer rejection. A twin implementation for iOS lives in `platforms/ios/Wave/Core/WaveSync.swift` with tests in `platforms/ios/WaveCoreTests/WaveSyncTests.swift`. Unit tests exist for these engines but they had not run in CI at the time of writing, and neither engine is connected to the UI, a transport or persistence. These primitives are not connected to the UI or transport. The safety-code calculation matches a shared test vector. The fixed wave-sync-v2 conformance vector (pinned byte-for-byte in web `src/sync/conformance.test.ts`, Android `WaveConformanceTest.kt`, iOS `WaveConformanceTests.swift` and Windows `Wave.Contracts.Tests`) additionally pins the raw ECDH secret, the HKDF-SHA-256 session key and one reference ciphertext, both derivation directions, context AAD rejection, and the on-curve peer validation. The session engines validate P-256 points, derive and compare the SAS, reject replayed or tampered frames and require explicit mutual confirmation, but none of this has been exercised against a real web peer, on a device, or (at the time of writing) in CI. The prototype in `src/sync/libraryDiff.ts` and its Kotlin counterpart in
`platforms/android/app/src/main/java/io/github/jaimegaming/wave/sync/LibraryDiff.kt`
are isolated planning primitives, not connected to the UI, transport or persistence.
They do not make the web and Android libraries interoperable. An additional isolated
`VerifiedFile.kt` primitive streams incoming bytes to a temporary file, checks size and
SHA-256, and publishes without replacing an existing file. It is not connected to the
app or protocol; it has only been checked with the standalone JVM, not on Android. It
fails closed if the destination filesystem does not support hard links and does not yet
provide resumable transfers, storage reservations or durable directory recovery.

The target is bidirectional, continuous reconciliation of the complete library,
including audio files, metadata, artwork, lyrics, playlists, favorites and
ordering. Do not silently drop fields that Android cannot yet represent.

Before enabling the feature:

- Define a versioned shared representation, stable cross-device IDs, canonical
  metadata serialization and hashes, including all web and Android fields.
- Implement authenticated pairing and the same encrypted protocol on Android,
  including version negotiation and explicit consent. Design reconnection and
  signaling; existing manual WebRTC signaling is not continuous connectivity.
- Persist acknowledged snapshots and queued changes on both platforms. Distinguish
  incomplete indexes from deletion; concurrent edits and removals need an explicit,
  recoverable conflict policy rather than last-writer-wins by wall clock.
- Transfer audio and artwork with bounded streaming, resume, storage/quota checks,
  full-file hash verification, atomic promotion, and crash recovery. Do not publish
  a library entry before its file is verified and durably stored.
- Handle Android background execution and browser suspension honestly: sync can
  resume when the platforms permit, but neither platform guarantees an always-on
  process. Online privacy controls must stop sync and retries.
- Test both directions with real Android and web peers: large libraries and files,
  edits on both sides, cancellation, reconnection, restart, offline, low storage,
  corrupted data, duplicate IDs, malicious frames, privacy-off, and restoration.
  Verify existing data survives all failures. Native builds and device tests are
  required before claiming interoperability.

Status reviewed 2026-11-19 against the development source. Native Android builds and
physical-device interoperability have not been verified in this environment.
