# Web backup format and safety

**Leer en español: [BACKUP_FORMAT.es.md](BACKUP_FORMAT.es.md).**

**Status (reviewed 28 December 2026):** WAVEBK2 is implemented on the web, Windows, Android and iOS. Any modern browser — including on phones and tablets — can create and restore a WAVEBK2 in the web app. Two linked web devices can move a copy directly through the encrypted device link (Settings → Devices → Send a copy of your library; limited to 200 MiB; the receiving device confirms first, then saves the `.wavebackup` to its downloads, ready for the restore review). Windows, Android and iOS carry their own full export and restore implementations with rollback on failure. WAVEBK1 remains readable as a legacy, unencrypted and unsigned archive. Neither format is a cloud service. Keep original files and test recovery before relying on an export.

Honest verification status: the web implementation is unit-tested (`backup-v2` specs; the browser suite is not the release gate). Windows passes its CI contract runner (an experimental WAVEBK2 verifier for the synthetic vector only — not an integrated backup feature), Release build and WPF smoke. Android carries unit tests (`BackupFormatTest`, `BackupRoundTripTest`) run in CI. iOS carries XCTest coverage (`WaveBackupTests`) and a simulator build in CI, but **the iPhone and iPad app has not been fully verified: there is no Mac or Apple device available to Wave's development, so on-device behaviour, interruptions, routes and Bluetooth are untested.** No cross-platform round trip (web → native, native → web, or native → native) has been verified end to end. Treat a restore on a new device as unproven until you have tested it with your own files.

## What a Wave backup guarantees

These properties hold when the restore succeeds; when verification or restoration fails part way, no partial library is left behind.

- **Confidentiality at rest.** AES-256-GCM with a key derived from your password via PBKDF2-HMAC-SHA-256 (600,000 iterations, random 16-byte salt, random 8-byte nonce per export). The header reveals only the signing public key, the archive size and the number of chunks; songs and metadata are encrypted.
- **Integrity, checked before anything is written.** The signed header pins the SHA-256 hash of every encrypted chunk and the GCM tags authenticate each chunk. Verification rejects malformed headers, invalid public keys or signatures, ciphertext hash changes, bad tags, truncation and trailing bytes before a single record is written.
- **Authenticity of the exporting device.** The ECDSA P-256/SHA-256 signature proves whoever holds the private key signed these exact encrypted chunks. It does **not** establish the person's identity: compare the full public-key SHA-256 fingerprint with one obtained separately from the original device.
- **All-or-nothing restore.** On the web, the restore commits in one IndexedDB transaction or not at all; a wrong password or altered data never writes to the library. On Windows, Android and iOS, restoring stages into temporary files, validates the entire WAVEBK1 payload (record shape, duplicate keys, contiguous audio bounds) before touching the library, copies via staged files, atomically replaces the library JSON files, and deletes temporary staging on every failure path.
- **No silent deletion.** Restoring into a non-empty web library is explicit opt-in (merge); existing artist profiles and album orders take priority. Nothing in the backup flow deletes your original audio files.
- **Nothing moves without consent.** Linked-device transfers use offer → accept; the receiver confirms before anything is saved, and the payload stays encrypted with the backup password end to end. The link never carries the password or the plaintext.
- **Consent-based fingerprint check.** Before restoring, Wave shows the signing fingerprint and expects you to compare it through a separate trusted channel. The check is yours to perform; Wave cannot compare it for you.
- **Excluded by design.** Settings, linked devices, folder handles and the backup signing key are never part of the archive.
- **Multilingual.** The backup screens and messages are available in English and Spanish on every platform (web `i18n`, Windows `Localization.cs`, Android `ui/Loc.kt`, iOS `es.lproj/Localizable.strings` generated from the same `i18n/es.json`). This guide exists in English and Spanish (`BACKUP_FORMAT.es.md`), and the user guide covers backup safety in both languages.

## What a Wave backup does not guarantee

- **No independent security audit.** Neither the cryptography nor the implementations have been independently reviewed.
- **No identity.** A valid signature proves a key signed the bytes, nothing more. The fingerprint check is manual and optional in practice.
- **No cloud.** Nothing is uploaded or stored anywhere automatically. If you lose the file and the password, the backup is gone.
- **No recovery.** Wave cannot recover a forgotten password. Clearing app data changes the device identity; old signed backups remain decryptable but must be compared with the previously recorded fingerprint.
- **No memory safety margin for huge libraries.** Encryption is chunked, but export/restore create complete Blob representations and duplicate detection hashes a complete song at a time (up to the 200 MiB import limit). Large collections need significant storage/memory and can fail safely; this is not an unbounded streaming archive.
- **No selective repair.** Missing or corrupted chunks fail the whole restore; there is no partial salvage and no native interoperability shortcut. WAVEBK1 structure checks cannot prove integrity or source.
- **Not verified end to end across platforms.** Round trips between web and native apps have not been tested with real files. On iOS, nothing beyond CI (simulator, when the macOS-26 legs run at all) has been verified — and there is no Mac or Apple device available to development to change that.
- **No TURN and no guarantee of reachability** for the linked-transfer path; some networks cannot connect.

## WAVEBK2 layout

- Bytes 0–7: ASCII `WAVEBK2\n`; bytes 8–11: little-endian unsigned JSON header length. The header is at most 2 MiB.
- The UTF-8 JSON header has `signed` and `signature`. `signed` has ordered properties `version` (2), `publicKey` (hex uncompressed 65-byte P-256 point), `salt` (16-byte hex), `nonce` (8-byte hex), `size` (plaintext byte count), and `hashes` (ordered SHA-256 hex digests of encrypted chunks). `signature` is the 64-byte raw IEEE P1363 `r || s` ECDSA P-256/SHA-256 signature, hex encoded, over UTF-8 `JSON.stringify(signed)` bytes. Exact property order and compact JSON serialization are part of this version's signature contract. Unrecognized or malformed data must fail closed.
- The payload is consecutive AES-256-GCM ciphertext chunks (1 MiB plaintext each except the last, each followed by its 16-byte tag). The 96-bit IV is the random 8-byte nonce followed by the chunk index as a big-endian uint32, starting at zero. The key is PBKDF2-HMAC-SHA-256 of the UTF-8 password, random 16-byte salt, 600,000 iterations. There is no additional authenticated data; the signature binds the nonce, salt, size, order and SHA-256 hash of every ciphertext/tag. Total plaintext is limited to 16,384 MiB. Password input is limited to 1,024 UTF-8 bytes.
- Plaintext is exactly a WAVEBK1 archive. That archive starts with `WAVEBK1\n`, a little-endian uint32 manifest length (maximum 32 MiB), UTF-8 JSON manifest version 1, followed by consecutive original audio bytes described by offsets and lengths. Settings, linked devices, folder handles and the backup signing key are excluded.

A synthetic, publicly known password and test vector live in `src/data/backup/fixtures/v2.json`. Its fixed salt and nonce are test data only. The Windows contracts include an experimental WAVEBK2 verifier/decryptor for this vector, **not** an integrated backup or restore feature. It writes untrusted plaintext to a staging stream: callers must discard that stream on every failure and validate the entire WAVEBK1 payload before touching a library. The verifier currently accepts the canonical web V2 signed-header schema only.

The header reveals the signing public key, archive size and number of chunks; music and metadata are encrypted. Each export uses a fresh salt and nonce. Password strength matters: choose a long unique password and keep it separately. A signature verifies that whoever holds the private key signed these exact encrypted chunks; it does **not** establish the person's identity or independently trust a device. A compromised browser/origin or device can use its stored non-extractable key.

## Review and restore

Verification rejects malformed headers, invalid public keys/signatures, ciphertext hash changes, bad GCM tags, truncation and trailing bytes. A wrong password or altered data never writes to IndexedDB. The archive is checked for record shape, duplicate record keys and valid contiguous audio bounds. On review, byte-identical local audio and repeated YouTube references are counted using actual bytes/IDs rather than trusting metadata. The user can optionally skip them: Wave keeps the first song's metadata and remaps playlist, album-order and listening references. With that option off, it preserves all records. Similar titles or different encodings are not exact duplicates.

Restoration is all-or-nothing in one IndexedDB transaction. The web UI adds a copy to an existing library without replacing existing records. Colliding track, playlist and play IDs are remapped; playlist and history references follow restored tracks. Existing artist profiles and album orders take priority over same-key entries in the copy. Duplicate review compares songs within the copy, not against existing songs, so a merge may retain duplicate audio. The lower-level default still requires an empty library; explicit merge opts in. Close other Wave tabs; storage/quota failures abort the transaction. There is no selective repair, native interoperability or recovery of missing/corrupted chunks. WAVEBK1 structure checks cannot prove its integrity or source.

The native restore flows mirror this: decrypt to a staging file, validate the whole archive, stage every audio file and artwork file, then atomically swap library/playlists/history into place; on any failure the staged copies are removed and the previous library files remain (the previous JSON is restored from in-memory copies where the platform stores them). Temporary staging is deleted on success and on failure. Do not treat this as a verified guarantee on every error path on every device until the cross-platform round-trip suite exists.

## Per-platform implementation status

| Platform        | Export/restore | Implementation                                                                                                                                        | Verification honestly stated                                                                                                                                 |
| --------------- | -------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Web (reference) | Yes            | IndexedDB, single-transaction restore, duplicate review                                                                                               | Unit-tested (`backup-v2`, `linkBackup`); full browser suite is not a gate; round trips to native unverified                                                  |
| Windows         | Yes            | `BackupArchive.cs` staging + atomic JSON with rolling `.bak`/`.corrupt` quarantine; `WaveBackup.cs` streaming decrypt; rollback deletes staged copies | CI contracts (experimental vector verifier only), Release build, WPF smoke; not built or exercised in this workspace                                         |
| Android         | Yes            | `BackupArchive.kt` cache-dir staging, atomic JSON (`library.json`, `playlists.json`, `history.json`), resilient `optString` parse                     | Unit tests (`BackupFormatTest`, `BackupRoundTripTest`) in CI; no device pass; intermittent CI runner retries for Robolectric                                 |
| iOS             | Yes            | `WaveBackup.swift` / `BackupArchive.swift` staging + atomic JSON; `WaveBackupTests.swift`                                                             | **Not fully verified — no Mac or Apple device available; CI simulator only, macOS-26 legs are manual-dispatch-only/report-only, never run on real hardware** |

## Moving a backup between devices

- **Linked web devices:** Settings → Devices → Send a copy of your library. The sending device offers the exact file you pick; the receiving device confirms first, then the copy streams with SHA-256 verification and lands in its downloads. The backup stays encrypted with the password you chose when creating it — the link never carries the password or the plaintext. The receiving device then restores through Settings → Storage like any other copy. Both devices must run the web app on 0.3.0 or later. Native apps do not implement the backup frames over the link yet (the frames stay web-only).
- **Any other combination (native apps, different browsers, offline machines):** copy the `.wavebackup` file itself. On the destination, open the web app, go to Settings → Storage, choose Open a copy and follow the review — or use the destination app's own restore flow (Settings → Backup on Windows; Settings → Library backup on Android and iOS). Treat the destination restore as unverified until you have checked with non-critical data.
- **Libraries that are too large for the link (over 200 MiB):** move the file itself. The file path is the same review flow.

## Multilanguage support

The backup feature ships in English and Spanish on every platform:

- Web: `i18n/es.json` and the inline dictionary (`src/i18n/dictionary.ts`); the user guide's backup sections are written in both languages.
- Windows: `platforms/windows/Wave.Windows/Localization.cs` (all backup and linking strings carry Spanish translations).
- Android: `platforms/android/app/src/main/java/io/github/jaimegaming/wave/ui/Loc.kt` (Spanish map; the app follows the system language or the chosen one).
- iOS: `platforms/ios/Wave/es.lproj/Localizable.strings`, generated by `npm run build:i18n` from the same `i18n/es.json`.

## Work still needed before claiming full native support

The production export/import and safe rollback items below are now **implemented** on Windows, Android and iOS. What remains is verification and hardening, not construction:

- End-to-end round trips in both directions on each pair of platforms, with real files, wrong passwords, tampering, truncation, quota exhaustion and interrupted restores.
- Real-device passes on Android and Windows; on iOS, any pass at all — **blocked today: there is no Mac or Apple device available to development.**
- An independent security/cryptographic review of WAVEBK2 and its four implementations.
- A decision on the native backup frames over the device link (currently web-only) and on sync frames (web-only).
- Fingerprint confirmation UX on native that is as clear as the web review screen.

A shared envelope or synthetic fixture is not equivalent to full library interoperability.
