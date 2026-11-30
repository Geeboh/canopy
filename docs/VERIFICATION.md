# Package verification

**Verified:** 30 November 2026.
**Runtime:** Node v24.22.3; Python 3.12.14 for packaging and concept-plate generation.

## Current implementation verification

- `npm test` passes 90 tests, including bounded source normalization, acceptance, source ordering/restart staleness, lifecycle attestation, durable restart health, rollback/purge, worker usage, metadata baselines and native LAN HTTPS boundaries.
- `npm run check` passes strict TypeScript compilation.
- `npm run build` compiles package, native helper and relocated dashboard assets.
- `npm run test:integration` passes standard OMP package linking, direct/systemd installation, project-scoped live Pi Tasks persistence and direct/systemd lifecycle update plus rollback in 6 tests.
- `npm run smoke` passes relocated package manifest, authentication, reference and state-retention checks.
- `npm run test:e2e` passes Chromium, Firefox and WebKit onboarding/import/reload, project tabs, owner editing, readiness review, command-palette no-item handling, 320px lifecycle status, keyboard activation and light-theme checks.

- The dashboard exposes project Overview, WBS, Inspector, Work map, Readiness, Workers, Usage and History views. Live lifecycle actions verify owner-staged Ed25519 attestations, exact restarted service identity/version/origin, durable pending and final receipts, rollback on failed startup, retained state by default, bounded application-asset purge and active-session deferral. Project footprint metadata records real baselines and policy-aware refresh deltas. Remote transport beyond the fixed private-IPv4 HTTPS profile, external signed feeds, long-term daemon health and worker/usage providers remain unqualified.
- Published stable [`v0.5.13`](https://github.com/Geeboh/canopy/releases/tag/v0.5.13) zero-build OMP archive `starter/geeboh-canopy-0.5.13.tgz` SHA-256 `8f0313ee76a1fa5cc82453412db7783502efcc16b6c9d3d60894ad598f4f9a46`; the GitHub release also contains `install.sh` and the checksum file.
- Startup recovery resumes a matching activated lifecycle operation after a service restart without terminating the recovered target service.
- Lifecycle runner dispatch uses an owner-state flock lock to avoid duplicate recovery runners during restart races.
- Stale lifecycle runners now reject newer operation ownership before writing receipts; integration covers startup recovery before update and rollback.
- The live lifecycle page reads the authorized provider and renders activation phase and redacted receipt outcome; Chromium, Firefox and WebKit cover the no-recorded-activation state.
- Cross-browser browser projects are directly configured and passing for Chromium, Firefox and WebKit; screen-reader qualification remains.
- Playwright ARIA snapshots cover Dashboard navigation names across Chromium, Firefox and WebKit; this is not a real screen-reader run.
- Reduced-motion media emulation and scroll-behavior assertions pass across Chromium, Firefox and WebKit; this remains separate from full screen-reader qualification.
- Readiness review, command-palette item guards, and live worker command output are covered by current source and focused tests.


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
