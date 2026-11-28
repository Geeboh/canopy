# Canopy runnable starter

**A working local service and a small dashboard, running in explicitly labeled fixture mode.** The project index, project pages, settings, folder registration, SQLite journal, cursor replay and browser requests are implemented. OMP observation, MCP transport, real lifecycle installation/update/uninstall, Git scanning, and file-size collection are not implemented.

The intended product is installed **once per user/host**. Every project shares that service and extension. All subsequent normal operations happen in the dashboard. This directory is a developer starting point for that product, not a published installer or an OMP package that can already be installed globally.

## Run

Use Node **24 or newer**. No dependency installation is needed.

```sh
cd starter
npm run dev
```

Open the **one-use owner link** printed by the process. It establishes a local session and redirects to the project index. The service binds only to `127.0.0.1`; the default port is `4317`. Do not share the owner link: it grants access to local directory browsing inside folders you approve.

1. Select **Continue setup**.
2. Approve a base folder. The prefilled path points to the bundled example directory. You can enter another local absolute folder path in the dashboard.
3. Browse within that approved folder and preview/register a project, or explicitly skip import.
4. Finish setup. Open a sample project to explore its collapsible WBS. Registered real folders show **unknown observations** until a qualified adapter exists.
5. Use Settings, Doctor, Changes, or Updates & uninstall from the same dashboard.

The **Full design reference · simulated data** link opens the richer concept supplied at `../design/canopy-concept.html`. It is a separate prototype. The service serves only that exact file at `/reference`, with an opaque-origin sandbox and no network API access. The minimal service client is the implementation example; the reference is the visual and interaction specification.

Stop the service with Ctrl+C. Demo state is saved under `$XDG_STATE_HOME/canopy/demo`, or `~/.local/state/canopy/demo` when XDG_STATE_HOME is unset. It is separate from build output. A per-directory process lock prevents ordinary duplicate startup; stale locks are checked on the next start. Production still needs a proper per-user service manager.

Developer-only environment options:

```sh
CANOPY_DEMO_PORT=0 CANOPY_DEMO_DATA_DIR=/absolute/path/to/isolated-demo npm run dev
```

Port `0` requests a free local port. These options support isolated development runs; editing configuration files or using the CLI is not the intended daily product workflow.

## Verify

```sh
npm ci --ignore-scripts
npm run check
npm test
npm run build
npm run smoke
```

`npm run check` runs the strict TypeScript compiler over service sources and tests. `npm run build` emits ESM JavaScript with rewritten relative imports and copies dashboard, reference, and fixture assets into `dist/`. The generated package preserves source-relative paths and includes its own `package.json` and SHA-256 manifest. `npm start` runs the compiled service. `npm run smoke` relocates the package to a temporary directory and checks manifest hashes, authentication, packaged HTTP assets, and persisted state outside build output. TypeScript and Node type definitions are pinned development dependencies. The runtime remains dependency-free.

Tests exercise domain semantics, optimistic settings revisions, captured reset scopes, undo, import boundaries, symlink/identity changes, SQLite rollback/restart/replay, owner authentication, Host/Origin protections, dashboard HTTP flows, SSE replay, and simulated lifecycle plans. Headless Chromium rendered the actual starter and completed root approval, browsing, preview, import, and setup completion. Full production browser, responsive, and accessibility scenarios remain release gates.

## What is real, simulated, or unsupported?

| Area | Starter behavior |
| --- | --- |
| Project index → project page | Real browser navigation and HTTP snapshot; collapsible work tree |
| Task and worker observations | Bundled fixtures only; imported folders have no invented tasks |
| Progress | Pure count-based rollup of verified, defined work leaves; parent rows excluded |
| Parent acceptance / gates | Unsupported; `acceptedComplete: null` |
| Local changes | SQLite snapshot and event committed together; SSE subscribers notified after commit |
| Reconnect | Persistent journal epoch + sequence cursors; retained replay or explicit resync |
| Settings | Real global/project override maps, exact key-presence inheritance and revision checks |
| Reset/undo | Real captured-scope previews and persisted snapshots; guarded undo |
| Folder import | Read-only directory registration with canonical-path and identity checks |
| Project metadata | Typed fixture values; imported Git/file measurements remain `null` |
| Seven `/wbs` commands | Real read-only service dispatch; **not registered inside OMP** |
| `/wbs fix --dry-run` | Proposed diagnosis/repair boundary only; no repair is executed |
| Install/update/uninstall | Global-scope simulation with plan → stage → apply receipts; no packages or files changed |
| OMP / extension / MCP | Explicit unsupported boundary modules |

The fixture verification button emits a sample passing-evidence observation. No real test runner executes. Worker usage is `null`; there is no invented token, cost or utilization measurement.

### Progress meaning

`knownScopePercent` is `verifiedLeaves / definedLeaves × 100`. A leaf counts as verified only when its status is done, observation is present, evidence is passing and nonempty, and the evidence refers to the current scope revision. Optional weights are validated but do not change this count-based percentage. Weighted progress is deferred until units and coverage can be defined.

Unexpanded or undefined work contributes a visible scope gap. Unobserved items suppress an overall percentage. Milestones are tracked separately and excluded from the work denominator. Cancelled branches are excluded, including descendants of a cancelled ancestor outside a selected subtree. `allKnownLeavesVerified` describes only the known denominator; it is never an accepted-completion claim. An entirely unobserved project has `progress: null`, not a set of zero task counts.

The command `why` includes descendant incomplete work and scope gaps. `next` recommends observed eligible leaves only and never dispatches workers. Project-scoped `changes` excludes other projects and global events; the portfolio Changes view includes the bounded global journal.

### Settings and the two different reset operations

The effective value is a present project override, otherwise a present global override, otherwise the built-in default. Explicit `false` and `0` are values. Restoring a field deletes its override; it does not copy today's effective value into the project.

- **Restore field / section / all preferences in one scope:** removes only selected override keys. It never restarts onboarding, including when the selected preference scope is global.
- **Reset ALL project overrides:** captures the current project scopes, their revisions, and their override maps. New projects added later are excluded. Global preferences, setup and folder approvals stay intact.
- **Reset global configuration:** a distinct operation with a separate preview and undo. It restores global preferences, suspends root approvals and reopens setup. Project records, project overrides and history are preserved. Existing folder paths must be reapproved before browsing them again.

Reset previews capture inherited global settings as well as target scopes. A changed project or global revision rejects the reset atomically. Undo restores override ownership and refuses to overwrite subsequent edits. It does not freeze later inherited defaults.

The minimal client exposes all preference values and provenance. It does not yet apply every visual preference to its own layout; the richer design reference specifies the intended visual behaviors. Production should also add explicit selection of subsets of projects, diff presentation, undo expiry policy and bounded preview/receipt retention.

### Project metadata

`ProjectMetadata` distinguishes user-configured administrative ownership/lifecycle from observed activity. Sample metadata is labeled fixture. A newly registered real folder defaults to an unassigned owner and an administrative active record; its `lastUpdateAt` is the registry metadata timestamp, not a Git, filesystem or agent activity timestamp.

Git branch/head/commit date, credential-scrubbed remote, ahead/behind and their observation time have an explicit nullable contract. **Last push is never derived from last commit**. File counts and logical bytes include baseline, deltas, inclusion policy and coverage. Imported folders have `git: null` and `fileMetrics: null`. There is no Git command runner or recursive scanner in this starter.

## Source map

| File | Responsibility |
| --- | --- |
| `src/contracts.ts` | Proposed Canopy domain types and explicit unknown values |
| `src/progress.ts` | Hierarchy validation, known-leaf rollup and ready-work recommendation |
| `src/settings.ts` | Key-presence inheritance, revisions, reset previews and undo |
| `src/imports.ts` | Host-bound base roots, read-only browsing and directory registration |
| `src/journal.ts` | Atomic SQLite snapshot/event commit, cursor replay, publication isolation |
| `src/app.ts` | Application state, setup/configuration recovery and fixture coordination |
| `src/commands.ts` | Seven proposed command contracts plus the separate fix dry-run |
| `src/lifecycle.ts` | Global lifecycle **simulation** and reviewable receipts |
| `src/server.ts` | Local-owner HTTP API, snapshot/SSE and exact static routes |
| `src/main.ts` | Isolated demo startup, process lock and loopback listener |
| `src/adapters/` | Fixture implementation; explicit unsupported OMP and MCP boundaries |
| `web/` | Dependency-free ES-module dashboard using the real local API |
| `test/` | Native Node domain, persistence, security and HTTP tests |

## Deliberate production gaps

Do not distribute this as a remotely reachable service. The current authentication is a process-local owner session, not a multiuser authorization system. Host/Origin checks, an HttpOnly SameSite cookie, bounded JSON bodies, a required custom mutation header and no permissive CORS constrain the local demo. They do not replace production authentication, TLS, RBAC or authenticated extension ingestion.

Directory checks resolve symlinks, verify canonical containment, compare device/inode identity and revalidate roots at use time. They reject the tested traversal and alias cases. **They are not a complete race-resistant filesystem sandbox against a malicious process concurrently swapping ancestor paths.** Production needs platform-appropriate descriptor-root/no-follow handling and race tests before expanding access. The current duplicate identity is physical directory identity, not Git common-directory/worktree identity.

The journal keeps the latest 1,000 events. Settings/configuration reset snapshots and undo receipts persist, but import previews and in-progress lifecycle plans are process-local. There is no automatic source recovery, schema migration engine, event ingestion deduplication, real update feed, signature verification, package rollback, autostart registration, OS folder picker, source freshness monitor, evidence/artifact viewer, worker control, remote host support, or recursive filesystem/Git measurement.

The wider package documents the intended architecture and acceptance criteria. Implement live adapters only after inspecting the exact installed OMP/pi-tasks versions and negotiating their available capabilities. The extension/MCP files deliberately do not invent host API registrations.
