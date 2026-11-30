# Package verification

**Verified:** 30 November 2026.
**Runtime:** Node v24.22.3; Python 3.12.14 for packaging and concept-plate generation.

## Current implementation verification

- `npm test` passes 92 tests, including bounded source normalization, acceptance, source ordering/restart staleness, lifecycle attestation, durable restart health, rollback/purge, worker usage, metadata baselines, automatic managed LAN identity generation and reuse checks, supervision fallback selection, and native LAN HTTPS boundaries.
- `npm run check` passes strict TypeScript compilation.
- `npm run build` compiles package, native helper and relocated dashboard assets.
- `npm run test:integration` passes 7 tests covering standard OMP package linking, direct/systemd installation, project-scoped live Pi Tasks persistence, bare automatic LAN installation, and direct/systemd lifecycle update plus rollback.
- `npm run smoke` checks relocated package manifest, authentication, assets and retained state.
- `npm run test:e2e` covers Chromium, Firefox and WebKit onboarding/import/reload, project tabs, owner editing, readiness review, command-palette no-item handling, 320px lifecycle status, keyboard activation and light-theme checks.

- Fresh normal release installation now selects first sorted private IPv4, generates persistent self-signed HTTPS identity under owner-only state, starts native LAN dashboard, and prints owner link, certificate fingerprint and path. This HTTPS identity is encrypted but not browser-trusted; each remote browser needs explicit certificate trust.
- Published stable [`v0.5.14`](https://github.com/Geeboh/canopy/releases/tag/v0.5.14) zero-build OMP archive `starter/geeboh-canopy-0.5.14.tgz` SHA-256 `06425e7c4db2944da56f391871aeaa1ee311815753f586d8d7e9a50ee67b541a`; the GitHub release also contains `install.sh` and the checksum file.
- Published stable [`v0.5.15`](https://github.com/Geeboh/canopy/releases/tag/v0.5.15) zero-build OMP archive `starter/geeboh-canopy-0.5.15.tgz` SHA-256 `6375bc577dc5e0bcff8f2ceeb90c0fac5068a84fcff6263a80f4d4e1abbd2e89`; the release includes automatic direct-supervision fallback for hosts without user-systemd.
- Published stable [`v0.5.16`](https://github.com/Geeboh/canopy/releases/tag/v0.5.16) zero-build OMP archive `starter/geeboh-canopy-0.5.16.tgz` SHA-256 `f69c6b7538d3369ab88840fc17c870ddd5e86ea31c8f40c57e08a3f3edd04bdb`; the release preserves automatic direct-supervision fallback and bounded rollback diagnostics.
- Published stable [`v0.5.17`](https://github.com/Geeboh/canopy/releases/tag/v0.5.17) zero-build OMP archive `starter/geeboh-canopy-0.5.17.tgz` SHA-256 `86817088312571f948041bc4689a52a8449891fc9ffa0d81c0a9e59e84f85aef`; it activates the current compiled release before retained-service startup.
- Published stable [`v0.5.18`](https://github.com/Geeboh/canopy/releases/tag/v0.5.18) adds qualified runtime worker observations from OMP `agent_start` and `agent_end` events. SHA-256 `b52f7debd1923197552ac15633d4b647d945d5482e566a444967ed825986efca`.
- Published stable [`v0.5.19`](https://github.com/Geeboh/canopy/releases/tag/v0.5.19) adds OMP assistant-message token usage receipts with null billing and partial coverage when no cost basis exists. SHA-256 is recorded after packaging.
- Published stable [`v0.5.20`](https://github.com/Geeboh/canopy/releases/tag/v0.5.20) fixes release bridge packaging for the runtime worker and usage adapters. SHA-256 `3a14219879d0b53c262e58ee0c0533519190703f07c40a1c97ca5e4f8eb37db9`.
- Lifecycle runner dispatch uses an owner-state flock lock to avoid duplicate recovery runners during restart races.
- Stale lifecycle runners now reject newer operation ownership before writing receipts; integration covers startup recovery before update and rollback.
- The live lifecycle page reads the authorized provider and renders activation phase and redacted receipt outcome; Chromium, Firefox and WebKit cover the no-recorded-activation state.
- Cross-browser browser projects are directly configured and passing for Chromium, Firefox and WebKit; screen-reader qualification remains.
- Playwright ARIA snapshots cover Dashboard navigation names across Chromium, Firefox and WebKit; this is not a real screen-reader run.
- Reduced-motion media emulation and scroll-behavior assertions pass across Chromium, Firefox and WebKit; this remains separate from full screen-reader qualification.
- Readiness review, command-palette item guards, and live worker command output are covered by current source and focused tests.
- Runtime worker adapter focus: `node --test test/worker-runtime.test.ts test/source-runtime.test.ts` passes 4 tests.
- Runtime worker projection focus with application commands: `node --test test/app.test.ts test/source-runtime.test.ts test/worker-runtime.test.ts` passes 10 tests.


## Phase 1 implementation verification

- `npm run check` passes strict source/test compilation.
- `npm run build` compiles the Linux helper and ESM package.
- `node --test test/rooted.test.ts test/imports.test.ts test/auth.test.ts test/live-server.test.ts test/app.test.ts test/server.test.ts` passes 32 targeted tests.
- `npm run test:integration` passes both actual OMP/systemd and direct-install scenarios. They cover repeated launch, disabled-bridge repair, both profile selectors, stable origin and retained browser authorization.
- `npm run smoke` passes against the relocated compiled artifact.
- Playwright Fast invocation `ff880d8e-50f0-44ed-bc21-838f334fe3ef` passes one Chromium live onboarding/import/reload journey, with no skips or flaky tests.

Independent review findings were fixed with regressions for established-stream revocation, root aliases with trailing separators, availability recovery, legacy profiles and disabled bridge repair. The rendered live project page was visually inspected.

The real OMP tests use temporary profiles and synthetic startup credentials only to initialize RPC. They request command discovery, never inference. Temporary service units are uniquely named and removed afterward.

[Phase 1 hosted CI passed](https://github.com/Geeboh/canopy/actions/runs/46096154446) for code commit `7023a857eb60726811b985c6047a624cb2376b9d`. The published archive SHA-256 is `90666acd5b7dc50f17c3784b676a11c7c83b736c364dc069e69f8b5312f391c0`; GitHub's uploaded-asset digest matches the local archive.

These checks do not qualify the unimplemented task ingestion, complete dashboard, metadata scanners or production lifecycle.


## Phase 0 implementation verification

- The original `npm test` baseline passed 44 tests with no failures.
- `npm run check && npm run build && npm run smoke` passed after the compiler and build changes.
- The compiler checks service sources and tests under strict TypeScript. The build emits ESM JavaScript and packages web assets.
- The smoke relocates the compiled package, verifies its manifest hashes, starts `starter/src/main.js` with temporary state, rejects unauthenticated requests and reused pairing links, and reads authenticated dashboard assets. It checks the reference page and database retention outside build output.
- Headless Chromium 159.0.8154.6 rendered the actual starter. A browser journey approved the bundled example root, browsed a child folder, reviewed and registered it, then completed setup.
- The interactive design was inspected separately across portfolio, project views, settings, import, reset preview, onboarding, and simulated update receipt.
- `.github/workflows/ci.yml` defines compiler, tests, build and package smoke. [Phase 0 hosted CI passed](https://github.com/Geeboh/canopy/actions/runs/46087885656).

These checks do not establish live OMP integration, production lifecycle operations, complete accessibility, or mobile acceptance.

## Original package checks

## Executable starter

Final command, run from `starter/`:

```sh
npm test
```

**Result: 44 tests passed, 0 failed, 0 skipped.**

The suite covers the concrete implemented subset: progress and evidence-revision rules; exact inheritance and all restoration granularities; global/project revision conflicts; captured multi-project reset scope and guarded undo; separate global setup reset; approved-root traversal/symlink/identity/duplicate checks; SQLite rollback, persistence, retention and replay; precommit clone validation and subscriber error isolation; owner authentication and Host/Origin boundaries; actual HTTP/SSE workflows; and explicitly simulated lifecycle plans.

`node --check web/app.js` also passed. The startup command was exercised on an ephemeral loopback port with a temporary state directory and shut down. No demo database or user session credential is included in the archive.

## Interactive design reference

Authoring-time lightweight DOM checks exercised project navigation/isolation, tree/map/readiness selection, replay summaries, all command actions, empty-project paths, global/project settings, per-field/section/all inheritance, later global propagation, bounded fixture import and duplicate/root changes, reset/undo, setup/resume/recovery, simulated updates/rollback, and project Overview metadata/baseline arithmetic. Script syntax and dynamic identifiers were checked. The final source was exported successfully as `design/canopy-concept.html`.

These are local behavioral checks of the concept's code, not a real OMP connection or a graphical browser test.

## Documentation and design assets

- Markdown link targets and code fences checked.
- JSON assets parsed successfully.
- Five SVG concept plates parsed successfully as XML.
- PNG concept contact sheet and Project Overview plate visually inspected for layout and legibility.
- The original package file inventory is retained in `reference/ORIGINAL-MANIFEST.json`. Current compiled builds produce `starter/dist/MANIFEST.json`.
- ZIP member names, contents and hashes are checked against the manifest during packaging.

The SVG/PNG plates are original designed references, not screenshots of a live application.

## Not verified or implemented as production

Strict TypeScript checking and compiled-service smoke now pass as recorded above. Native type stripping remains distinct from static validation.

Headless Chromium rendering and the starter import journey now work. Complete accessibility, mobile layout, and production browser scenarios remain unverified.

Actual OMP bridge registration and global service startup now pass in isolated profiles and units. The user's live profile was not changed. Authoritative task ingestion, signed release updates, migrations/rollback, dashboard uninstall, source-owned acceptance, Git scanning and file-growth collection remain implementation gates.

The package is a tested implementation foundation and detailed Codex brief. `08-ACCEPTANCE-CRITERIA.md` describes the full product's remaining release acceptance work.
