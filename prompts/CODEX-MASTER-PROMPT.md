# Master implementation prompt for Codex

Use the following prompt with this package available in the working repository. Read the linked files rather than treating this prompt as a substitute for the full specification.

---

Build **CANOPY**, the globally installed Work Breakdown Structure dashboard for Oh My Pi, using the attached package as the product specification, design reference and executable starting point. Implement the application; do not stop at a plan or replace the work with screenshots.

## Read first

Read the repository's own instructions, then this package's `AGENTS.md`, `README.md`, `docs/01-PRODUCT-SPEC.md`, `docs/02-ARCHITECTURE.md`, `docs/03-DOMAIN-AND-PROGRESS.md`, `docs/04-UI-AND-INTERACTION.md`, `docs/05-SETTINGS-AND-ADMINISTRATION.md`, `docs/06-COMMAND-CATALOG.md`, `docs/10-PROJECT-DETAILS.md`, `docs/API-CONTRACT.md`, `docs/SECURITY-AND-OPERATIONS.md`, `docs/LIFECYCLE.md`, and `docs/STARTER-STATUS.md`.

Open `design/canopy-concept.html` in a browser and inspect the portfolio, project Overview/WBS, settings, inheritance restoration, Administration, import, onboarding and simulated update journeys. Use the original SVG/PNG concept plates for visual direction. Fictional measurements and local simulations must not become asserted real observations.

## Non-negotiable product behavior

- A user installs Canopy **once globally** for their OMP user/host. All projects share that installation. After install, normal setup, import, configuration, diagnosis, repair, update and uninstall are available intuitively in the dashboard. No per-project installation or hand-edited configuration is part of the normal workflow.
- First run opens guided onboarding. Missing/reset global configuration opens recovery; unfinished setup resumes. A configured empty portfolio is valid. Resetting one or all projects' overrides does not reset onboarding.
- The main dashboard lists every registered project with meaningful progress and key observations, including quiet/disconnected/unindexed projects. Each project has its own workspace. Use the same normalized records for both levels.
- Include project name, explicit owner/team, lifecycle state, host/path, Git remote/branch/commit/worktree state, last recorded push when actually available, last observation, file count/logical size and comparable growth/shrink baselines. Do not infer owner from Git author or push time from commit time. Unknown observations are not zero.
- Implement collapsible WBS, completed-work inspection, shared tree/map/readiness selection, an evidence/reason inspector, workers/attempts, usage, history and bounded replay. Preserve view/selection/expanded-state independently per project.
- Keep WBS hierarchy, dependencies, milestone gates, accepted evidence, worker attempts and source freshness distinct. Count verified defined leaves once, disclose scope gaps, and do not claim parent completion solely from child counts.
- Expose all seven proposed commands: `/wbs`, `/wbs tree`, `/wbs why`, `/wbs next`, `/wbs workers`, `/wbs changes`, `/wbs doctor`. Add the specified repair-preview action `/wbs fix --dry-run`. Human labels belong in contextual UI and a complete command palette. Resolve item identity within an explicit project. `/wbs next` does not launch work.
- Global Settings supplies defaults. Project Settings stores explicit overrides. Show effective value and provenance. Restore inheritance per control, per section and for the whole project. Removing an override makes future global changes propagate; copying the current default is wrong.
- Administration includes doctor, targeted repair preview/apply, reset project settings to current global defaults, updates and installation management. Bulk reset captures an explicit project set/revisions, previews impact, preserves project/work data and supports guarded undo. Global configuration reset is a separate operation.
- Import project uses a **host-side** folder browser. Main Settings owns one or more approved base folders. Enforce root boundaries on the server for every listing/import, including canonical path components, symlinks, repository metadata pointers, changed roots and filesystem races. Registration does not execute project scripts or install dependencies.
- Notify when an update is available and carry out supported updates from the dashboard. Review compatibility/impact; stage verified artifacts; back up consistently; migrate/activate; preserve active sessions through defer/drain rules; reconnect; health-check; report rollback truthfully. Uninstall retains app data by default and never deletes tracked repositories. Terminal fallback is exceptional when a real capability/permission limitation blocks the dashboard operation.

## Implementation approach

1. Inspect installed OMP and task-source versions and verify current primary documentation/source. Use the existing installer/extension mechanism correctly for its source type. Do not invent APIs, event names, manifest entries, CLI flags or universal hot reload.
2. Run and understand `starter/`. Reuse its domain rules and contracts where correct. It is a dependency-free Node 24 TypeScript service with a small browser client and fixture providers, not the finished plugin. Preserve the runnable baseline while replacing explicit stubs with real verified adapters.
3. Keep application/domain logic shared across HTTP, OMP commands and optional MCP. Implement a thin global extension, one persistent service, SQLite projections/journal and SSE with a coherent initial snapshot/cursor. A browser extension is not required. MCP is optional and must not duplicate permissions or business rules.
4. Complete the web UI using the design and interaction specification. A frontend framework is optional; choose it for concrete maintainability needs. If adding dependencies, pin/lock versions, add proper builds and document the decision. Do not throw away working domain code just to change frameworks.
5. Add real type checking. Native TypeScript execution strips types and does not check them. Production packaging must produce artifacts compatible with the installed runtime; do not assume `.ts` packages run from `node_modules` without compilation.
6. Implement persistence, authorization and operational boundaries before enabling live mutations. Default to local authenticated access. Do not enable remote access by simply binding to all interfaces. Keep filesystem browsing read-only and bounded. Never concatenate shell command text from browser inputs.
7. Use capability negotiation. An absent adapter returns unsupported; it must not report fixture success in live mode. Distinguish requested/pending/observed/failed operations and retain receipts.
8. Use `docs/07-IMPLEMENTATION-PLAN.md` as dependency ordering. Work through coherent vertical slices and continue until the requested implementation is complete within the available environment. Parallelize independent components with clear file ownership where useful.

## Verification

Use `docs/08-ACCEPTANCE-CRITERIA.md` as the release checklist. Keep domain tests for unknown/count/acceptance semantics; settings tests for false/zero/equal overrides, all restore granularities, global propagation, stale revisions, captured scope and undo; filesystem tests for traversal, symlinks, root changes and races; replay tests for snapshot/subscription gaps, duplicates and expired cursors; and lifecycle tests for compatibility, active sessions, interruption, health failure, rollback and uninstall retention.

Add real browser end-to-end tests for onboarding → base folders → import → project dashboard; cross-project navigation; settings draft/restore/save; Administration reset; update notification/application/reconnect; and empty/stale/error states. Check narrow desktop/mobile sizes, keyboard navigation, long names/paths, light/dark appearance and reduced motion. Do not describe a lightweight DOM harness as a browser rendering test.

Use temporary fixtures and isolated install targets. Do not mutate the user's actual repositories or install/upgrade live software merely to pass tests. Implement and prepare concrete reviewable operations first; publishing or changing an external live environment follows the user's existing authorization and the host's permissions.

## Deliverables

- Working implementation with the global plugin/extension, service and dashboard.
- Source adapters and explicit supported-version/capability matrix.
- One-time installation, dashboard onboarding and lifecycle workflows.
- All required views, commands, settings scopes, reset/import behavior and project details.
- Meaningful tests, static check/build and browser verification results.
- Packaging/release instructions, recovery runbook and documented remaining limitations.
- An updated status matrix separating implemented and verified behavior from incomplete work.

Use concise progress updates. Resolve ordinary implementation choices from the specification and evidence. Ask for clarification only when a missing fact materially blocks the work and cannot be discovered safely. Do not silently narrow the scope, fabricate observed data, claim an unimplemented integration works, or finish with only a proposal.

---
