# Documentation findings

This page records resolved findings from the maintain pass and the facts that remain open. Resolved means the repository now has current source and test evidence for the specific question.

## Resolved

| ID | Resolution | Evidence |
| --- | --- | --- |
| U-DOC-001 | `@geeboh/canopy@0.5.13` is not published to npm. NPM publication remains intentionally disabled. | User instruction; npm registry check returned `E404 Not Found`; `starter/package.json`, `docs/documenter/02-setup.md`, `docs/documenter/06-reference/packaging.md`. |
| U-DOC-002 | All configured browser projects are now selected by `npm run test:e2e`. Chromium, Firefox, and WebKit pass. | `starter/package.json`, `starter/playwright.config.mjs`, `docs/VERIFICATION.md`; 3 browser tests passed. |
| U-DOC-003 | Readiness no longer calls an unregistered service command. It opens a bounded review from current project progress. | `starter/web/app.js`, `starter/e2e/onboarding.spec.mjs`; Chromium passed. |
| U-DOC-004 | Command-palette tree and why actions now pass a selected or first item ID. No-item projects receive a clear notice. | `starter/web/app.js`, `starter/e2e/onboarding.spec.mjs`; Chromium passed. |
| U-DOC-005 | Live command execution now passes registered project workers to the workers command. | `starter/src/app.ts`, `starter/test/app.test.ts`; focused app tests passed 6/6. |
| U-DOC-006 | No additional external feeds, remote transports, worker/usage providers, or supported hosts are currently established beyond the observed local-first target. | `README.md`, `docs/STARTER-STATUS.md`, `docs/COMPATIBILITY.md`, user clarification. |
| U-DOC-007 | Local checksum file and GitHub release asset `v0.5.13` are synchronized at SHA-256 `8f0313ee76a1fa5cc82453412db7783502efcc16b6c9d3d60894ad598f4f9a46`. | Local `sha256sum`, `gh release view v0.5.13`, `docs/VERIFICATION.md`. |

## Remaining scope

No open factual unknowns remain from this maintain pass. Repository-wide documentation coverage remains incomplete; see [Coverage](coverage.md). Real screen-reader qualification, full mobile control coverage, and broader host/provider qualification remain explicitly unsupported product capabilities, not unresolved documentation facts.

## Source evidence

`starter/web/app.js`, `starter/src/app.ts`, `starter/package.json`, `starter/e2e/onboarding.spec.mjs`, `starter/test/app.test.ts`, `docs/VERIFICATION.md`, `README.md`, `docs/STARTER-STATUS.md`, and `docs/COMPATIBILITY.md`.
