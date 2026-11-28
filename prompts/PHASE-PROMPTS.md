# Focused continuation prompts

The master prompt and specification remain authoritative. Use these only to resume an existing implementation at a known phase; do not use them to discard previously completed work.

## Foundation and verified integration

Continue Canopy from its current repository state. Read the specification, starter status and current implementation before editing. Complete the one-global-install service and adapter foundation: supported OMP/task-source discovery, persistent registry, authenticated launch, singleton lifecycle, snapshot/SSE journal and dashboard onboarding. Reuse the shared domain contracts. Record observed API versions/capabilities. Keep fixture mode explicit. Add static type checks and meaningful source/replay tests. Do not stop after a plan.

## Dashboard and project overview

Continue the existing Canopy implementation. Build the portfolio and project workspaces to match `design/canopy-concept.html` and `docs/04-UI-AND-INTERACTION.md`. Include Overview with owner/state/Git/file measurements and separate timestamps, WBS/inspector, work map/readiness, workers/usage/history, shared command registry and per-project view state. Connect to the real application API. Keep unknown/stale states honest. Validate desktop/mobile, keyboard, theme and long-content behavior in a real browser.

## Settings, import and recovery

Continue Canopy's settings and administration work. Complete key-presence inheritance, field/section/project restores, global propagation, revision conflicts, explicit bulk-project reset with preview/undo and separate global-configuration recovery. Complete host/root-bound import with revalidation, duplicate/worktree identity and unknown initial metrics. Keep all normal operations in the dashboard and preserve project records/history. Test path boundaries and concurrency using temporary fixtures.

## Update, uninstall and release

Continue Canopy's global lifecycle implementation using verified OMP installer capabilities. Complete update checks/notifications, compatibility review, signed staged artifacts, consistent backup/migrations, activation and active-session defer/drain semantics, health verification and recovery. Implement dashboard uninstall preserving app state by default and a separate purge. Finish the release acceptance matrix, packaging, runbook and browser/integration evidence. Never substitute simulated receipts for a real live capability.

## Review before release

Review the existing implementation against every acceptance criterion in `docs/08-ACCEPTANCE-CRITERIA.md`. Prioritize concrete risks: unknown converted to zero; child completion overstated as parent acceptance; configuration resets conflated; project context lost; filesystem traversal/races; unauthenticated remote access; updater ownership and rollback; incomplete source compatibility. Fix verified defects, rerun targeted checks, and report exact remaining gates. Do not broaden the product with unrelated features.
