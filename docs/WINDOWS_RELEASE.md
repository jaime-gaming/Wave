# Windows release preparation · 0.3.0

Updated **23 December 2026**. This document describes the release pipeline for a single-file build; it is not proof that a new build has been published. Wave 0.3.0 is the current release: its tagged build produces a standalone `Wave.exe`. Whether the 0.3.0 asset is signed depends on the repository certificate being configured (the tagged workflow refuses to publish an update-incompatible executable without it); until then, the known public state is an older unsigned ZIP from v0.2.1 and an Android APK from v0.2.2.

## What the 0.3.0 release carries

**Status note — 23 December 2026 (0.3.0):** the release adds import cancellation and an import report, storage byte totals in **Settings → Storage**, persisted recent searches for the Windows app, **Settings → Devices** — web-compatible device linking (v2) with the one-time code, the six-digit safety code and on-request song loans over a direct WebRTC data channel, backed by `Wave.Windows/Sync/` and SIPSorcery — and **Settings → Backup**, which creates and restores password-encrypted, device-signed `.wavebk2` backups of the local library (audio, artwork, lyrics, genres, playlists and listening history) with fingerprint review, duplicate detection and an existing-library restore that never overwrites. The CI job passes the contract runner (including the device-linking conformance and adversarial checks and the backup export/restore round trip), the Release build and the WPF smoke, and it publishes the Settings → Devices screenshot as `docs/media/windows-devices.png`.

- Links imported files and folders in-place by default without duplicating audio into `%LOCALAPPDATA%\Wave\audio` (Issue #14), with opt-in copy mode, custom storage folders and watched-folder rescanning in **Settings → Storage**.
- Uses lock-protected atomic JSON writes with rolling `.bak` backups and automatic `.corrupt` quarantine recovery, URI-safe `SafeFileUri` path encoding, missing-file `PrepareNext` guards, persisted complete-only Daily Mixes (`7–20`, max 3, day-locked covers + skeleton loader while building), Weekly/Monthly/Yearly Remix, strict non-duplicating `StickySectionDock`, draggable pill switches in Settings, click-only Shuffle/Repeat arrow animations, compressed expanded-player collapse and 100% local `NativeMood` AutoPlay.

## What the build does

- Builds a self-contained single-file .NET 10 / WPF executable (`Wave.exe`) with `<PublishSingleFile>true</PublishSingleFile>`, `<IncludeNativeLibrariesForSelfExtract>true</IncludeNativeLibrariesForSelfExtract>`, `<IncludeAllContentForSelfExtract>true</IncludeAllContentForSelfExtract>`, `<EnableCompressionInSingleFile>true</EnableCompressionInSingleFile>`, `<DebugType>none</DebugType>`, and `<DebugSymbols>false</DebugSymbols>` in Release. Listeners double-click one file — no installer, no ZIP extraction, no .NET runtime install, and no extra files beside it.
- Uses the existing `asInvoker` manifest: no administrator permission request, service installation, antivirus exclusions or protection changes.
- Sets version, product, publisher and description metadata; enables deterministic compilation.
- Runs contracts, WPF UI smoke, single-file publish and a Defender scan when active Defender is present on the runner. The SHA-256 hash and scan summary are recorded in the GitHub Actions job summary for maintainers rather than cluttering the user-facing release assets.

## Windows signing and publication

For a tagged release, the workflow requires the repository signing certificate and password. It imports the PFX on the runner, signs and timestamps the executable with the Windows SDK SignTool, verifies its signature and trust chain, then removes the temporary certificate and PFX. A branch-only build without a certificate remains unsigned; it is not published as a release. Android signing remains separate.

A signature does not guarantee SmartScreen reputation or eliminate security warnings. Do not disable security protections to use Wave. Updating this workflow alone does not publish or replace an existing release: the release workflow builds the tagged source and requires it to be on `main`.

## Release Assets troubleshooting

Earlier release runs exposed a Robolectric runtime fetch failure on Android and an undiagnosable signing-step failure on Windows; the source now configures Robolectric's Maven Central endpoint, and the signing step reports distinct import, signing, timestamp and verification failures. The release gate re-runs both native jobs on the tagged source before publishing.

Merge the reviewed changes, create a new version tag and release from the merged commit, and inspect both jobs and the assets. Rerunning an older tag builds the older tagged source. Android updates require the original persistent signing key. iOS does not currently produce a signed IPA.
