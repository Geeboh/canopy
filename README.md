# CANOPY — Codex implementation package

**A Work Breakdown Structure dashboard for Oh My Pi.**  
Prepared 28 November 2026.

This package contains the full product brief, interaction design, original concept art, an executable code foundation, and an implementation prompt for Codex. The product goal is **install once globally, then manage normal operations from the dashboard**. It is a build handoff, not a published or installed OMP plugin.

## Start here

1. Open `design/canopy-concept.html` to explore the full interactive design. Its project data, remote folders, repairs and updates are explicitly simulated.
2. Open `design/concept-screens.png` and the individual SVG/PNG plates for visual references, including the separate Project Overview plate.
3. Read `docs/01-PRODUCT-SPEC.md` and `docs/STARTER-STATUS.md` to distinguish the product target from the executable subset.
4. Run the starter locally using the commands below.
5. Give Codex `prompts/CODEX-MASTER-PROMPT.md` with this entire package available in the working repository. Keep the prompt's relative references intact.

## Run the executable starter

Requires **Node 24 or newer**; validated with Node **24.22.3**. There are no third-party runtime dependencies to install for this demo.

```sh
cd starter
npm test
npm run dev
```

Open the **one-use local owner link printed by the service**. It establishes the local session and removes the bootstrap token from the URL. Complete the dashboard setup, approve a base folder, browse/import a directory or skip importing, then explore the portfolio and settings. The included `starter/fixtures/import-example` is an appropriate harmless folder to register; paste its absolute path into the global base-folder form if you want to keep the demonstration self-contained.

The starter binds to `127.0.0.1` and defaults to port **4317**. Its state is stored under `$XDG_STATE_HOME/canopy/demo`, or `~/.local/state/canopy/demo` when unset. `CANOPY_DEMO_PORT` and `CANOPY_DEMO_DATA_DIR` are optional developer overrides. Stop it with Ctrl+C. Follow the starter README for its actual capabilities, authentication lifetime and recovery details.

This is a developer demo run command, not the finished product's user installation workflow. The final product requires one global supported OMP installation and dashboard-led setup/lifecycle management.

## What is in the package

| Location | Contents |
| --- | --- |
| `AGENTS.md` | Concise invariants and implementation instructions for coding agents |
| `docs/01-PRODUCT-SPEC.md` | Complete product requirements and delivery priorities |
| `docs/02-ARCHITECTURE.md` | Plugin/extension/service/MCP roles, ownership, persistence and live updates |
| `docs/03-DOMAIN-AND-PROGRESS.md` | Identity, hierarchy, evidence, workers, eligibility, unknowns and progress semantics |
| `docs/04-UI-AND-INTERACTION.md` | Navigation, screens, accessibility, responsive behavior and action placement |
| `docs/05-SETTINGS-AND-ADMINISTRATION.md` | Inheritance, restore/reset scope, conflicts, undo, doctor and repair |
| `docs/06-COMMAND-CATALOG.md` | All seven proposed OMP WBS commands plus repair preview and UI mappings |
| `docs/07-IMPLEMENTATION-PLAN.md` | Ordered phases from verified integration to release |
| `docs/08-ACCEPTANCE-CRITERIA.md` | Testable acceptance matrix for the full product |
| `docs/09-SOURCE-REGISTER.md` | Primary documentation and the supplied design inspirations |
| `docs/10-PROJECT-DETAILS.md` | Name, owner, state, Git, activity timestamps, counts, size and growth policies |
| `docs/API-CONTRACT.md` | Versioned service contracts and explicit starter/production distinctions |
| `docs/SECURITY-AND-OPERATIONS.md` | Authentication, filesystem boundaries, operational limits and recovery |
| `docs/LIFECYCLE.md` | Verified OMP lifecycle context; global install, update, rollback and uninstall design |
| `docs/DECISIONS.md` | Chosen architecture/product semantics and environment-dependent implementation gates |
| `docs/STARTER-STATUS.md` | Actual code capabilities and remaining production gaps |
| `docs/VERIFICATION.md` | Validation performed for this package and limits of that validation |
| `prompts/` | Master Codex prompt and focused continuation prompts |
| `design/` | Interactive reference, five original editable SVG plates, PNGs, contact sheet and design tokens |
| `starter/` | Node TypeScript service, domain modules, SQLite journal, browser client, fixtures and tests |
| `reference/Design-Inspiration.txt` | Original supplied inspiration links |
| `reference/ORIGINAL-MANIFEST.json` | Original handoff inventory, retained for provenance rather than current verification; builds produce `starter/dist/MANIFEST.json` |

## Required product experience

The portfolio summarizes every known project and leads to an independent project workspace. The workspace includes Overview, collapsible WBS, Work map, Readiness, Workers, Usage, History, Settings and Administration. Commands are available where relevant and in a shared palette.

Project Overview includes explicit ownership/lifecycle, host/path, Git context, separate commit/push/observation timestamps and file-count/size trends against a comparable baseline. Missing observations stay unknown. Size or activity is not work acceptance.

Main Settings owns global defaults and approved project base folders. Project Settings can override eligible values and restore inheritance per control, section or whole project. Administration can reset selected/all project overrides to current global defaults without losing work/history or reopening global onboarding. A separate global-configuration reset supports setup recovery.

Import uses a directory browser on the OMP host, bounded by saved global roots. The server enforces the boundary and rechecks it at registration. An imported project appears immediately with unknown source observations until data arrives.

After the one initial global install, update checks/notifications, reviewed update application, diagnostics, repairs and uninstall belong in the dashboard. Lifecycle changes preserve data by default and respect active sessions and actual host capabilities.

## What the starter demonstrates

The foundation contains real executable domain/settings/import/journal/service code and a small working client. It uses bundled work/worker fixtures and can register real local directories **read-only** inside roots explicitly approved by the local owner. Settings and registrations persist in the demo database; SSE refreshes clients after committed changes. Lifecycle operations simulate their state transitions and clearly report that no package operation happened.

The full interactive concept and the starter client serve different purposes. The concept is the broader visual/interaction target; the small client is a real transport/domain integration example. Neither is a production-connected OMP dashboard yet. Use the starter's authenticated `/reference` link to open the full concept separately if available.

## Explicit remaining implementation work

- Version-tested real OMP/task-source adapters and actual OMP command registration.
- Production global installer/service supervision and robust process locking.
- Real release distribution, authenticity/compatibility verification, updater, migrations, rollback and uninstall provider.
- Production filesystem confinement against concurrent path changes and authenticated remote-host operation.
- Full visual UI implementation, metadata scanners/provider events, advanced worker/usage/history views and supported runtime controls.
- Production release packaging, complete browser QA and isolated supported-OMP integration tests. Strict static typechecking, compiled ESM build, and compiled-service smoke are now implemented and pass locally.

Node's native TypeScript execution is not a compiler typecheck. The starter now supplies `npm run check`, `npm run build`, and `npm run smoke`; the remaining production gates stay explicit.

## Suggested first Codex instruction

> Read `AGENTS.md` and `prompts/CODEX-MASTER-PROMPT.md` in this package, inspect the current repository and installed OMP APIs, run the starter baseline, and begin implementing the full Canopy product through the documented phases. Preserve the one-global-install/dashboard-led experience and all acceptance semantics. Report actual verified progress and continue beyond planning.
