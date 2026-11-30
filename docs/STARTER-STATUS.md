# Implementation status

This matrix describes development source, not a completed production release.

| Phase | Implemented and verified | Remaining |
| --- | --- | --- |
| 0 | Original 44-test baseline; API matrix; strict TypeScript; compiled ESM; relocatable smoke; published foundation; hosted CI passed | None for the foundation milestone |
| 1 | Global Linux installer; stable OMP bridge; systemd/direct launch; kernel lock; persistent auth; stable origin; confined reads; live empty portfolio/import; published prerelease | None for this milestone; later phases remain required |
| 2 | OMP 19.2.1 session-scoped Pi Tasks bridge; bounded source normalization; stable origins; evidence/acceptance projection; freshness and restart staleness; source disconnect; serialized writes; snapshot/SSE replay; project-scoped runtime worker lifecycle observations with stable session IDs and unknown shutdown state; validated `message_end` token receipts with stable runtime worker identity, null billing and partial coverage; focused tests and live integration | Provider billing, complete usage history and full evidence reconciliation remain capability-bound |
| 3 | Responsive portfolio/project shell; Overview, WBS, Inspector, Work map, Readiness, Workers, Usage and History views; per-project tab and item selection; command palette; owner/lifecycle editing; Git and bounded footprint metadata with baselines and refresh; light theme path; Chromium, Firefox and WebKit desktop and 320px lifecycle accessibility journey | Screen-reader and richer visual-map qualification remain |
| 4 | Inheritance, field/section/all restore, captured bulk reset/undo, separate global reset, revision conflicts, Doctor root reapproval and dry-run repairs | Other safe live repairs, retained conflict drafts and broader diagnostics need qualification |
| 5 | Live owner-staged local release discovery with Ed25519 attestation, runtime syntax checks, durable restart health verification through a detached lifecycle runner, startup recovery for interrupted activations, stale-runner ownership guards, reviewed update staging/apply with state and bridge backups, rollback receipts, retained-data uninstall, explicit bounded asset purge and active-session deferral; fixture simulations remain distinct | External signed feeds, active-session drain, long-term daemon health, remote transport, production repair execution and full state-data purge |
| 6 | Stable local-first release with standard OMP package metadata, strict compiler, focused tests, build, direct/systemd OMP integration, lifecycle update/rollback integration, smoke and Chromium/Firefox/WebKit browser accessibility journey; runtime worker and partial message-usage adapters | External feeds, remote transport, provider billing, long-term health, full purge, screen-reader qualification and supported-host expansion remain optional or unqualified |

## Phase 1 evidence

- Strict TypeScript and native/ESM builds pass.
- 32 targeted filesystem, import, authentication, application and HTTP tests pass.
- Direct and systemd installations pass repeated launch, disabled-bridge repair, actual OMP discovery, stable-origin restart and persistent-session checks.
- Chromium passes live root approval, browsing, preview/register, reload persistence and unobserved project display.
- Independent review prompted fixes for SSE revocation, absolute root aliases, recovered-root availability, legacy profile capture, disabled bridge repair and live setup guidance.

These are separate gates. One browser journey does not establish all responsive or accessibility requirements. Command discovery does not establish authoritative task ingestion.

## Current limits

The qualified target includes the observed Linux x64 host, Node 24.22.3 and OMP 19.3.0; the installer accepts the verified 19.2.1 and 19.3.0 surfaces. Normal supervision prefers a running systemd user manager and automatically falls back to direct supervision when unavailable, including unprivileged containers. Other combinations are unqualified. The installer probes the bundled helper before changing OMP registration.

Task worker lifecycle and per-message token observations now use the qualified live OMP bridge. Each worker row and usage receipt is derived from a registered project and session identity. Lifecycle and usage data never infer task assignment, progress, acceptance, or cost. Usage accepts only numeric assistant message `usage.input` and `usage.output`; absent or malformed fields produce no receipt. Cost and currency remain null, and coverage remains partial. Git and bounded footprint metadata are read-only snapshots with no push-event inference. External signed feeds, active-session drain, long-term daemon health, OMP extension reload compatibility, remote transport and production repair execution remain unqualified. Explicit purge currently removes only owner-bounded application assets and retains state by design. Lifecycle updates defer while active observation sessions remain. Fixture mode uses a separate database and cannot silently supply live observations.

Verification installed only temporary homes, profiles, projects and uniquely named units. The user's actual OMP installation and repositories were not mutation fixtures.

