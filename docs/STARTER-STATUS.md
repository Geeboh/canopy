# Runnable starter status

The `starter/` directory contains a **dependency-free Node 24 fixture service and a minimal connected web client**. It is a concrete implementation scaffold for the design, not a finished OMP integration or published global installer.

## Implemented

- Portfolio index and dedicated project pages; collapsible WBS; project metadata display.
- Explicit fixture/unobserved states. Real imported directories expose nullable work/Git/file observations rather than invented zeros.
- Count-based verified-defined-leaf progress, hierarchy validation, scope-gap visibility, cancelled-branch exclusion and milestone separation. Parent/gate acceptance remains unknown.
- Global and project preferences with key-presence inheritance; explicit false/zero; optimistic revisions including inherited global revisions for project writes.
- Field, section and whole-scope restoration; explicit captured bulk-project scopes; configuration snapshots/hashes; revision-bound reset and undo.
- A **separate global configuration reset** that suspends root approval and restarts setup while preserving projects, their overrides and history. Ordinary preference restoration never restarts setup.
- Global onboarding: approve base folders, import or skip, complete. Disabled final root produces needs-attention. Folder reapproval revalidates physical identity.
- Read-only host-bound root registration, relative browse, preview/import, duplicate directory detection, traversal and symlink escape rejection, and identity/root-revision revalidation.
- SQLite transactions storing snapshots and events together, stable restart cursors, 1,000-event retention, ordered replay and explicit resync. Faulty subscribers cannot make a committed transaction appear to fail.
- Authenticated loopback HTTP API and browser EventSource client; mutation serialization; rollback to persisted state on commit failure.
- Seven proposed read-only `/wbs` commands through the service plus a distinct proposed fix dry-run. No commands are installed inside OMP.
- Globally scoped lifecycle simulation with a bundled update marker, reviewable plan, staged state and apply receipt. No package or OS operation executes.
- Explicit unsupported OMP extension and MCP adapter boundaries, plus fixture adapter.
- One-use local owner bootstrap, HttpOnly SameSite cookie, exact local Host/Origin checks, custom mutation header, bounded JSON requests, no permissive CORS and exact static-file allowlist.

## Verification

The native Node test suite covers progress, settings, import/security boundaries, journal restart/rollback/replay, application reset semantics, lifecycle simulation, owner authentication and real HTTP/SSE flows. Run `npm test` from `starter/`. `node --check web/app.js` validates browser module syntax. The developer startup command was also run successfully on an ephemeral loopback port.

`npm run check` now runs strict TypeScript validation over service sources and tests. TypeScript 5.9.3 and Node type definitions 24.10.1 are pinned in the lockfile. `npm run build` emits runnable ESM JavaScript and copies dashboard assets. `npm run smoke` checks the compiled process, one-use owner authentication, packaged assets, and fixture snapshot. All three commands passed during phase 0.

Headless Chromium 159.0.8154.6 rendered the actual starter and completed approval of an isolated example root, folder browsing, import preview, registration, and setup completion. The interactive design was inspected separately. Responsive, accessibility, multi-tab, and full production journeys remain release gates. The headed OMP browser could not start without an X display; isolated headless Playwright worked.

## Explicit handoff work

| Area | Remaining work |
| --- | --- |
| Global distribution | Actual signed/published package; one-time installer; per-user data location; OS service manager; automatic dashboard open; supported uninstall/rollback |
| OMP/pi-tasks | Inspect installed versions, prove extension/event contracts, snapshot reconciliation, source revisions, authenticated ingestion, capability negotiation |
| MCP | Implement negotiated transport, schemas, resources, authentication and independent tool authorization |
| Live workers | Observed worker identity, task assignment, heartbeat/liveness, usage coverage and distinct idle/parked/aborted states |
| Completion | Parent acceptance and milestone/gate rules, invalidation, evidence inspection and authoritative verification adapters |
| Metadata | Dashboard editing of name/owner/administrative state; Git read adapter; credential scrubbing; push provider events; bounded file metrics and comparable baselines |
| Filesystem hardening | Descriptor-root/no-follow strategy, malicious concurrent path-swap testing, worktree identity policy, native folder chooser |
| Persistence | Schema migrations, bounded previews/undo storage, durable in-progress lifecycle/import plans, backup/restore policy, receipt expiry |
| Client | Apply every stored visual preference; richer project selection/diffs, graphs, comparison/capability matrix, browser accessibility/performance verification |
| Operations | Root health/freshness monitor, authenticated remote hosts if ever needed, production RBAC/TLS/audit policy, signed update feed and atomic lifecycle operations |
| Toolchain | Compiler/build/compiled-service smoke are implemented and passed locally; CI is configured but not yet run; production package/version and platform qualification remain |

No background scans, source repairs, Git subprocesses, raw shell execution, package downloads, telemetry scraping or per-project installations are hidden behind the demo actions.

## Filesystem and metadata limits

The read-only import implementation checks canonical containment and physical identities before use and again at important boundaries. Its tests prove those specific checks; they do **not** establish a complete race-resistant sandbox. The API is restricted to an authenticated owner on loopback for that reason and for its limited demo authentication model.

Imported `lastUpdateAt` means a registry metadata update. Administrative active/paused/archived state is separate from live work. A Git commit timestamp is never presented as last push. Unknown file/Git observations remain `null`; sample metrics include a fixture policy and baseline.

## Run the handoff

With Node 24+, run `npm run dev` inside `starter/`, then open its one-use local owner link. Complete setup and subsequent demo administration in the dashboard. No `npm install` is required, and no changes to the user's OMP installation occur.

The target product remains **one global installation per user/host, dashboard-first thereafter**. The developer command is not the intended daily end-user workflow. No published Canopy package name or working global installer is implied by this source package.
