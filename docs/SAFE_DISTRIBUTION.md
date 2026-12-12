# Making Wave a “safe app” users can trust

This guide lists the **manual steps** required for Wave to show as a safe,
verified app on each platform, and what each step actually buys. Code signing
proves the file came from you and was not tampered with; it does not prove the
app is harmless. Trust is cumulative: one consistent publisher identity, a
public privacy policy, a security policy, and no avoidable warnings, across
all three platforms.

None of these steps can be done from CI without credentials: certificates,
store accounts, billing and manual review are involved. What the repository
already does for you is noted under each platform.

## Common, all platforms

1. **Publish a privacy policy at a public URL.** `PRIVACY.md` documents the
   local-first model. It must be reachable from store listings (App Store and
   Play require the URL). The web deployment on Cloudflare Pages can serve it
   (e.g. `/privacy`), or use the GitHub-hosted file — stores accept a URL to
   the repository’s rendered page.
2. **Publish `SECURITY.md`** as the vulnerability reporting contact and link
   it from the site; stores and reviewers look for a channel to report.
3. **Keep the store listings honest**: real screenshots, no claimed features
   that are not shipped, no “virus-free” badges — reviewers reject them.
4. **Consistent identity**: same publisher name, same support URL, same
   versioning (see `CHANGELOG.md` and `docs/RELEASE_NOTES_0.3.0.md`) on all
   three stores.
5. **Export compliance**: Wave uses standard AES-GCM/P-256/HKDF encryption;
   `ITSAppUsesNonExemptEncryption` is already declared `false` in the iOS
   `Info.plist`. Keep that declaration in sync with the actual cryptography.
6. A one-line truth in the docs: signing fixes **integrity and publisher
   identity**, not reputation. Reputation accrues from installs, time, and
   clean vendor verdicts.

## Windows

Current state: the portable build is distributed as an unsigned ZIP; the
README tells users not to disable security protections and warns that
unsigned apps trigger warnings. The repo contains `docs/WINDOWS_RELEASE.md`,
a `Sign-Release.ps1` with full signature + timestamp + verification logic, and
a release workflow that expects repository-bound certificate secrets.

Manual steps:

1. **Acquire a code-signing certificate** from a publicly trusted CA
   (DigiCert, Sectigo, SSL.com, GlobalSign, and similar):
   - **EV (Extended Validation)**: instant SmartScreen reputation; annual
     hardware-token or cloud-HSM (e.g. DigiCert KeyLocker / SSL.com eSigner).
   - **OV (Organization Validation)**: cheaper, but SmartScreen reputation
     must accumulate through installs over time; expect warnings initially.
   - **Individual validation** works for some CAs but reputation accrues
     slower; organization identity is strongly preferred.
2. **Create the GitHub Actions secrets** the release workflow expects: the
   base64 PFX (or cloud signer credentials), password/HSM config, and the
   timestamp server URL. The workflow signs, timestamps (RFC 3161) and
   verifies the `Wave.exe` before publishing; `Sign-Release.ps1` does the
   same locally.
3. **Timestamping is mandatory** — otherwise every signature “expires” when
   the certificate does and SmartScreen resets.
4. **Ship through GitHub Releases from `main`** after CI is green; the
   workflow refuses to release otherwise. Publish the SHA-256 of the asset in
   the release notes for manual verification.
5. **SmartScreen**: with EV, reputation is immediate; with OV, warnings
   disappear after enough clean downloads from the same publisher + cert.
   Keep the same certificate across releases — changing it resets reputation.
6. **Microsoft Defender false positives**: if Defender or another AV flags a
   release, submit the file to the Microsoft Security Intelligence portal
   (and the equivalent vendor where flagged) instead of asking users to add
   exclusions. Never instruct users to disable protection.
7. Optional, the strongest Windows path: **publish in the Microsoft Store**
   as an MSIX package. The Store signs packages with Microsoft’s certificate,
   which is trusted on every Windows machine out of the box (no SmartScreen
   friction), at the cost of Store review and identity requirements. WPF
   apps can be packaged as `msix`/`msixbundle` via the Windows Application
   Packaging Project or `dotnet publish` with MSIX targets.
8. Keep declarations honest in the installer/release notes; no privilege
   elevation is used (`asInvoker` manifest, already set) — say so.

What this does **not** do: signing will not stop a user from getting a
warning while reputation accrues with OV, and it will not help if the app
genuinely behaves like malware. Keep the binary minimal, documented and
deterministic (already the case for the single-file build).

## Android

Current state: the release build type is wired for env-gated signing
(`WAVE_ANDROID_KEYSTORE`, `WAVE_ANDROID_KEYSTORE_PASSWORD`,
`WAVE_ANDROID_KEY_ALIAS`, `WAVE_ANDROID_KEY_PASSWORD`); without them the
release APK is unsigned. No Play Store presence exists yet. Sideloaded APKs
always warn about “unknown sources” — that is the platform working as
intended; only Play Store distribution avoids it.

Manual steps:

1. **Create the Play Console developer account** ($25 one-time) and register
   Play App Signing during app creation — Google holds the app signing key,
   you hold the upload key. This protects existing installs when an upload
   key is lost (it can be reset without re-signing the app identity).
2. **Generate the upload keystore** (or reuse the one already referenced by
   CI/release) and **back it up offline** in two places. Losing an upload key
   under Play App Signing is recoverable; losing the only copy of a
   standalone keystore ends the app identity.
3. **Build the release** with the four env vars set, then verify before
   upload: `apksigner verify --print-certs app-release.apk` (or `jarsigner
   -verify`). Confirm `versionCode` monotonicity and `targetSdkVersion 36`
   (already set).
4. **Store listing**: title, descriptions, category (Music & Audio), icon,
   feature graphic, screenshots, support email, privacy policy URL.
5. **Data safety form**: truthfully declare what leaves the device. Wave is
   local-first; the only network paths are the transient signaling used by
   device linking (STUN/Cloudflare Durable Objects, deleted within minutes,
   no audio) and any optional store services used. Declare nothing you do not
   ship — reviewers and the Play Protect heuristics flag mismatches.
6. **Content rating questionnaire**: local music player, no user-generated
   content exchanged publicly — rate accordingly.
7. **Declarations for sensitive permissions**: Wave does not need location,
   contacts, SMS or accessibility services; if the manifest lists `INTERNET`,
   that is for signaling and library sync only. An app requesting no
   dangerous permissions is dramatically less “scary” to Play Protect.
8. **App integrity**: Play App Signing provides integrity verification for
   installed copies automatically. Optionally integrate **Play Integrity
   API** to detect tampered installs for the pairing handshake; this is a
   code change, not a store toggle, and is optional for a local player.
9. **Release tracks**: internal testing → closed testing (required to build
   trust and satisfy new-account testing requirements) → production. New
   personal developer accounts must complete testing with real testers before
   production access.
10. **After publishing**, Play Protect shows “verified by Google Play” for
    installs from Play. Sideloaded APKs from GitHub Releases will always
    warn; publish the APK there for transparency, but position Play as the
    recommended install path.
11. Keep the application ID `io.github.jaimegaming.wave` unchanged; changing
    it forks the app identity.

## iOS

Current state: iOS builds unsigned, for CI verification and TestFlight-style
distribution; Distribution via App Store review does not exist yet. There is
**no App Store-signed IPA** today. The repo now includes
`platforms/ios/Wave/PrivacyInfo.xcprivacy` (required-reason API declarations
for UserDefaults, System Boot Time and file timestamps) — without it, App
Store Connect rejects uploads that link those APIs.

Manual steps:

1. **Enroll in the Apple Developer Program** ($99/year). There is no free
   path to “safe app” on iOS; sideloaded/AltStore installs always carry
   developer-mode and certificate prompts.
2. **Create the App ID** (`io.github.jaimegaming.wave` or the final chosen
   bundle id) in the developer portal; enable only the capabilities actually
   used (no push/App Groups unless a build needs them).
3. **Distribution certificate + provisioning profile**: create an iOS
   Distribution certificate and an App Store provisioning profile, or rely on
   Xcode’s automatic signing with the team selected.
4. **App Store Connect record**: app name, subtitle, category (Music),
   description, keywords, age rating, support URL, marketing URL, privacy
   policy URL (required).
5. **App Privacy “nutrition labels”**: declare data collection. Wave is
   local-first; audio does not leave the device; pairing transmits only
   user-selected file bytes after explicit consent over an encrypted channel,
   with transient signaling on Cloudflare. If you consider signaling
   ephemeral in-memory relay data, you may declare no data collected — but
   review Apple’s definition (“collected” includes data transmitted off
   device where you or a third party can access it); when in doubt, declare
   the transient category honestly rather than risk a rejection or removal.
6. **Privacy manifest sanity**: keep `PrivacyInfo.xcprivacy` accurate. If you
   add APIs from another Required Reason category (e.g. disk space, active
   keyboards, file creation dates via new code paths), extend the manifest
   or the upload is rejected with ITMS-91053.
7. **Build the archive on macOS** (`xcodegen`/`xcodebuild archive` or the
   Xcode Organizer), validate, and upload; then submit for **App Review**.
   Review is the “safe app” gate on iOS — a signed, reviewed app installs
   without any user-facing warning.
8. **TestFlight first**: distribute to testers to verify pairing, playback
   and entitlements on real devices; fix crashes before submitting.
9. **Encryption export**: `ITSAppUsesNonExemptEncryption` is declared `false`;
   Wave uses only exempt standard encryption (AES-GCM via CryptoKit). Keep it
   if the cryptography does not change.
10. Notarization is **not** part of iOS (it is for macOS). If Wave ever ships
    a macOS build outside the Mac App Store, sign it with Developer ID and
    submit for notarization — otherwise Gatekeeper blocks it.

## What “safe” means, per platform, in one line each

- **Windows**: Authenticode-signed (+ timestamp), SmartScreen reputation or
  Microsoft Store signing, no admin, honest metadata.
- **Android**: Play-distributed with Play App Signing, accurate data safety,
  no dangerous permissions, Play Protect verdict.
- **iOS**: Developer-signed, App Store reviewed, accurate privacy manifest
  and nutrition labels.

## Verification checklist after each release

- Windows: `signtool verify /pa Wave.exe` clean; Defender scan clean; a clean
  VM download shows publisher name, not “Unknown Publisher”.
- Android: `apksigner verify --print-certs`; Play Console shows “App signing
  by Google Play”; install from Play shows no unknown-sources warning.
- iOS: App Store listing live, privacy details match the manifest, TestFlight
  build clean, no App Review rejections pending.
- All: privacy policy URL resolves publicly; SECURITY.md contact works;
  CHANGELOG matches the shipped version.
