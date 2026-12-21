# Wave documentation

Start with the guide that matches your goal. The web documentation hub is built from `public/docs/index.html` and must be deployed with the app; this repository index links the source documents.

- [Guía de presentación en español](README.es.md) · [English project overview](../README.md) · [Platform screenshots](../README.md#screenshots)

## User help

- [User guide](USER_GUIDE.md) · [Guía de uso en español](USER_GUIDE.es.md) — the same content as the website help pages.
- [Manual verification checklist](MANUAL_CHECKS.es.md) — practical checks before distribution, in Spanish.
- Edit `user-guide.json`, then run `npm run docs:guide`; generated guides and public pages must be committed together. CI checks for drift.

## Experience and direction

- [Why Wave](WHY_WAVE.md) — product principles and privacy.
- [Design](DESIGN.md) — interface, motion and accessibility.
- [Roadmap](ROADMAP.md) — priorities, including the shared native experience.

## Build and maintain

- [Platforms](PLATFORMS.md) — current capability matrix, platform limits and builds.
- [Screenshot capture](SCREENSHOTS.md) — demo data, reproducible captures and CI publication.
- Native guides: [Android](../platforms/android/README.md), [Windows](../platforms/windows/README.md) and [iOS](../platforms/ios/README.md).
- [Development](DEVELOPMENT.md) — setup, checks and contribution workflow.
- [GitHub metadata review](GITHUB_METADATA.md) — proposed descriptions and topics for the public repositories.
- [Security policy](../SECURITY.md) — privately report a vulnerability.
- [Architecture](ARCHITECTURE.md) and [API reference](API_REFERENCE.md) — implementation and contracts.
- [Backup format](BACKUP_FORMAT.md) — encryption, device fingerprints, limits and restore.
- [Device pairing](PAIRING.md) — protocol and privacy boundaries.
- [Android sync work](ANDROID-SYNC-WORK.md) — unfinished work and safeguards, not a shipped feature.
- [YouTube Mix investigation](YOUTUBE_MIX.md) — current limitation and research before a safe return.
- [Validation](VALIDATION.md) — dated evidence and limitations.

## Releases and history

- [Windows release](WINDOWS_RELEASE.md) — packaging and distribution.
- [Safe distribution](SAFE_DISTRIBUTION.md) — manual steps for signed, reputation-safe apps on Windows, Android and iOS.
- [Release notes 0.3.0](RELEASE_NOTES_0.3.0.md) — the 0.3.0 release (23 December 2026).
- [Release readiness 0.3.0](RELEASE_READINESS_0.3.0.md) — publication checklist and current status.
- [Changelog](../CHANGELOG.md) — release history; older release notes and readiness reports remain alongside these guides for stable links.
- [Specification 1.1](SPEC_1.1.md) — historical specification, not a claim of current parity.
