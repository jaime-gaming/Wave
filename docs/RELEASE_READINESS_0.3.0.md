# Wave 0.3.0 - release readiness

Status (30 December 2026): **Wave 0.3.0 was released on 30 December 2026.** This document is the release record and runbook: the gates that were
run, the sign-offs that remain, and the operator sequence the publication followed. Prepared 14 December 2026. The documentation was
reviewed and updated on 30 December 2026; see [Validation](VALIDATION.md#documentation-only-refresh--28-december-2026) for what is and is not verified.

**Feature freeze (28 December 2026).** Wave 0.3.0 was frozen from 28 December 2026 until release: only error
fixes landed on the release source. No features, no redesigns, no scope changes. New ideas go to the
roadmap and ship after 0.3.0.

## Scope released

Everything under `## 0.3.0 - 30 December 2026` in [CHANGELOG](../CHANGELOG.md), together with the
dated 28 December 2026 integration and hardening entries that follow it in the same file (documentation
refresh, release-day polish, CI reliability pass, device linking with optional TURN relay and transport
reconnection, the Windows visual audit pass, and the immersive-room/Settings/animation/managed-TURN pass): import
cancellation and report (web, Windows 11), Windows 11 Settings → Devices (v2 linking) and
storage totals, web playlist migration, explicit YouTube selection, encrypted web backups,
onboarding polish (Enter to advance, fused import status, personal greeting), AutoPlay and
Daily Mix fixes, the Fix Volume (BS.1770) port to Windows/Android/iOS, native line-art icons,
and CI for superseded runs.

Version `0.3.0`; Windows assembly/file `0.3.0.0`; Android `versionCode 7`.
`npm run release:check` validates these against the tag; `npm run test:release` (47 tests)
validates the release contracts. Both pass in this workspace as of 30 December 2026.

## Repeatable technical gates (run against the exact release commit)

```sh
npm ci
npm run build:i18n
npm run format:check
npm run lint
npm test
npm run test:release
python3 -m unittest discover -s scripts -p test_package_release.py
npm run release:check -- v0.3.0
npm run build
npx playwright install --with-deps chromium
npm run test:smoke
npm run deploy:check
```

`test:smoke` is a blocking step in both Checks and Release assets. The historical browser suite
is `continue-on-error` in CI (see [VALIDATION](VALIDATION.md)). The iOS
and web macOS-26 jobs are intermittently cancelled by GitHub-hosted arm64 capacity; a cancelled
iOS job is a capacity failure, not a code failure - re-run the job. `Checks`, `Native builds` and
`iOS build from GitHub` now auto-cancel superseded runs of the same ref; tags are unique refs and
are never auto-cancelled.

## Physical-device verification - not required for 0.3.0 (maintainer decision, 28 December 2026)

0.3.0 ships on the evidence CI can produce: the web unit/component suite, the release contracts,
the Playwright smoke gate, the Android build/lint/unit tests and APK, the Windows contract runner,
Release build and WPF smoke, and the freeze record in this document. No physical-device, no
on-machine codec/audio-latency or Bluetooth run, and no human listening pass is required to
publish 0.3.0. The apps are therefore **not verified on real hardware** - that statement remains
true; it is accepted, not blocked on. If a suitable machine is at hand these remain worth doing
after release, and any real defects they surface are post-release error fixes, not 0.3.0 gates:

- Listen on real hardware: quiet/loud recordings, Mix transitions, Fix Volume targets on native apps, repeat boundaries.
- Android: import/playback, focus loss/recovery, interruptions, Bluetooth, lock-screen controls, widget, in-place update from v0.2.2 over a real install.
- Windows: install on a clean machine, launch, keyboard navigation, audio output, Defender review.
- iOS: no IPA exists. Build from source with Xcode 26 or wait; do not announce an iOS release.
- Device linking on real devices in at least one web↔native and one native↔native pair.
- Backups: create and restore one real backup on the web and one on Windows.
- Privacy/rights/licensing review for a public binary and for the rendezvous pairing service.

## Operator publication sequence (executed for the 30 December 2026 release)

1. **Merge** the approved candidate into `main` through the normal review process. The release
   workflow requires the tagged commit to be an ancestor of `origin/main`. (Branch status was
   _active_; merges require explicit approval.)
2. Confirm version/date and re-run the gates above against that exact source. Update the
   [release notes](RELEASE_NOTES_0.3.0.md) and this document's date if the date ever comes into question.
3. Update the existing **draft GitHub Release v0.3.0** (created before launch with a placeholder
   body): title `Wave 0.3.0`, body = the release notes (plus SHA-256 checksums once assets are
   attached). When explicitly approved: create the `v0.3.0` tag on the merged `main` tip and
   publish the draft; publication triggers the release workflow. Alternatively dispatch
   **Release assets** manually with tag `v0.3.0`.
4. Wait for `validate` then `native`: Android contracts/tests/lint/assemble + `apksigner verify`;
   Windows contracts + WPF smoke + single-file publish + signing + Defender scan. Assets are
   attached to the release automatically.
5. **Verify the artifacts**: Android signer certificate matches v0.2.2 (enforced automatically on
   tagged runs - the job downloads v0.2.2's `Wave.apk` and fails before attaching anything if the
   signer differs); Windows signature and SHA-256 match the job summary; sizes plausible; checksums
   recorded in the release body.
6. Deploy the website separately with Cloudflare Workers (`npm run deploy` / your usual process);
   `deploy:check` is a dry run, never a deployment. Publishing a tag does not deploy the web app.
7. Verify the public `/api/download/android` and `/api/download/windows` redirects serve the new
   assets (they query the GitHub releases API, non-draft/non-prerelease only).
8. Keep v0.2.2 marked and available for rollback; do not relabel, move the tag or edit old assets.

## Pre-publication state (recorded 28 December 2026, kept for the record)

- Before publication, the v0.3.0 GitHub release existed as a draft with no tag and no assets.
- The 0.3.0 source lives on the release branch `arena/ec41f5de-wave`. Checks on the branch run green for the web gate (release checks, format, lint, unit tests, build, deploy:check, smoke); the historical browser suite is `continue-on-error` and tracked separately.
- Native builds on the branch succeed for Android (contracts, tests, lint, signed debug APK path) and Windows (contracts, Release build, WPF smoke). The branch-only Windows build is **unsigned**: signing uses the repository signing certificate. The signing path was reworked on 28 December 2026 - the PFX is decoded tolerantly (whitespace-agnostic base64), validated in memory (load failure = wrong password or corrupt archive; missing private key, validity window and code-signing EKU each name their own error) and signed **directly with SignTool `/f`** instead of importing into the certificate store, so store quirks can no longer abort the release. When one of those checks fails the job fails with the sub-cause named. The tagged path still hard-fails by design; the branch path still downgrades to an unsigned artifact with a warning. What no CI can prove is that the configured secret is a current, valid code-signing certificate - that is confirmed only by the tagged run going green.
- Dependabot reports alerts on the default branch (1 critical, 3 high, 1 moderate as of 28 December 2026); the branch carries fixes for several of them. The maintainer must triage the rest.
- The v0.3.0 release body matches `RELEASE_NOTES_0.3.0.md`.
- Release secrets (`ANDROID_KEYSTORE_BASE64`/password, `WINDOWS_SIGNING_CERT_BASE64`/password)
  must be configured by the maintainer; the tagged Windows build hard-fails without the PFX, and
  the Android build falls back to an **ephemeral** key without the keystore, which breaks
  in-place updates. Neither is verifiable from CI logs without maintainer access.

  Preparing `WINDOWS_SIGNING_CERT_BASE64` (any machine, after exporting the code-signing
  certificate **with its private key** as `wave-codesign.pfx`):

  ```sh
  base64 -w0 wave-codesign.pfx    # single line; paste it as the secret value
  ```

  The runner checks, and names in its error if unmet: a valid PKCS#12 archive, the export
  password in `WINDOWS_SIGNING_CERT_PASSWORD`, a current certificate (validity window covering
  "now") carrying its private key, and the code-signing EKU (1.3.6.1.5.5.7.3.3). Whitespace in the
  pasted base64 is ignored. The signing and `verify /pa` output - subject and expiry included -
  appears in the job log when it runs.

  Preparing `ANDROID_KEYSTORE_BASE64` (on a machine holding the upload key v0.2.2 was signed
  with):

  ```sh
  base64 -w0 wave-release.jks    # or your .p12 - single line; paste it as the secret value
  ```

  Secrets: `ANDROID_KEYSTORE_BASE64`, `ANDROID_KEYSTORE_PASSWORD`, `ANDROID_KEY_ALIAS` (defaults
  to `wave`) and `ANDROID_KEY_PASSWORD` (defaults to the keystore password). CI strips
  whitespace before decoding, loads the keystore with the password and checks the alias before
  building - each failure names its sub-cause. On tagged runs the Android job downloads the
  published v0.2.2 `Wave.apk` and fails before attaching anything if the signer does not match.
  Branch builds print the signer fingerprint as a notice so it can be compared against v0.2.2
  ahead of time; `apksigner verify --print-certs Wave.apk` prints the same digest where the
  Android SDK build-tools are installed.

- iOS builds are produced in CI; device distribution goes through the Apple Developer Program. iOS has not been verified on real hardware.
