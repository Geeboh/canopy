# Implementation plan for Codex

This plan is ordered by dependency and risk. It is not a request to stop after planning. Implement the next coherent slice, run its meaningful checks, record actual status, and continue toward the accepted product requirements.

## Phase 0 — inspect and establish truth

Read this package and the target repository's instructions. Inspect the installed OMP version, installation source, plugin manifest/loading mechanism, extension APIs, task source formats, and service constraints. Identify which verified APIs support snapshot observation, runtime events, commands, worker controls, and lifecycle management. Record exact references and a compatibility matrix.

Run the included starter tests and demo. Read `STARTER-STATUS.md` and list incomplete production capabilities. Add a static TypeScript check and a dependency lockfile/build process if compiler or framework dependencies are introduced. Do not publish a `.ts`-only package into a runtime that cannot execute it.

**Exit:** Baseline runnable, actual APIs documented, no mock represented as live, build/runtime choice recorded.

## Phase 1 — global service, ownership and setup

Complete the single-instance service, application-owned state paths, reliable process locking, authenticated initial dashboard launch and session management. Register the OMP extension globally once. Implement the same dashboard onboarding for a fresh install, incomplete setup, and missing/reset global config. Allow configured-but-empty portfolios.

Implement global base-folder management, host-side validation and a normal dashboard import journey. Make the lifecycle provider report its real capabilities. Never install project-local packages as an import side effect.

**Exit:** One install, dashboard-only setup and first project import; repeat install reuses service; two OMP sessions do not create duplicate writers.

## Phase 2 — authoritative work and live projections

Implement source adapters with schema validation, stable IDs, provenance, freshness and source revisions. Persist observations and projection changes transactionally. Implement snapshot/cursor/SSE replay and resnapshot recovery. Reconcile source gaps without inventing history.

Complete hierarchy validation, count-based known-scope rollups, scope gaps, dependency eligibility, milestone/parent acceptance, evidence explanations and cancellation semantics. Make portfolio and project use the same projections.

**Exit:** Real source changes appear consistently in both views; no event loss across initial load/reconnect; unknown and incomplete data remain honest.

## Phase 3 — production dashboard

Build the responsive shell and portfolio from the design reference. Add project Overview, WBS, inspector, Work map, Readiness, Workers, Usage and History. Preserve per-project view state, expose command equivalents contextually, and implement the palette using the shared command registry.

Add project identity/owner/lifecycle editing. Build read-only Git and bounded footprint adapters with separate timestamps and comparable baselines. Last push remains unavailable unless a source actually provides push events.

**Exit:** Required desktop/mobile journeys work with keyboard access and light/dark appearance. Stable selection and scroll behavior survive incoming data.

## Phase 4 — configuration and recovery

Complete global defaults/project overrides with validation, effective-value provenance and revision checks. Add field/section/all restore, bulk-project reset preview, atomic application and guarded undo. Retain drafts after conflicts. Keep global configuration reset a separate onboarding recovery action.

Add doctor findings with evidence and capability-aware repair planning. Implement only safe supported remedies with receipts and rechecks. All handlers operate on explicit scopes.

**Exit:** Later global changes propagate only to inheriting controls; resets preserve project/work data; conflicting plans cannot overwrite intervening edits.

## Phase 5 — installation lifecycle

Build the release/distribution pipeline and a real authorized lifecycle provider. Verify release authenticity, allowed source and compatibility. Implement update notifications, review, staging, database/config backup, migrations, activation, restart/defer/drain behavior, health verification and rollback outcomes. Integrate dashboard progress/reconnect and operation history.

Implement dashboard uninstall with retained data by default and a separate explicit application-data purge. Test interrupted update/uninstall and same-owner permission failures. Do not advertise hot reload if the observed OMP extension mechanism requires session restart.

**Exit:** A supported release can be installed once and updated/uninstalled from the dashboard; failures leave a truthful and recoverable state.

## Phase 6 — release gates and handoff

Run the acceptance scenarios, static type checks, integration tests against supported OMP versions, and browser/accessibility checks. Validate packaged install assets and upgrade/downgrade constraints in isolated environments. Document supported OS/runtime/source combinations, retained state, backups and recovery.

Complete end-user onboarding/help and a concise maintainer runbook. Keep optional MCP disabled unless configured and backed by the same authorization/domain services. Deliver a traceable release candidate rather than a screenshot-only implementation.

## Parallel work boundaries

After contracts are stable, independent agents can own domain/tests, UI, source adapters, and lifecycle/operations. Assign disjoint files. The application-service API and shared schema are integration points, so changes there require coordination. Do not fork separate progress calculations or settings semantics into each interface.

## Definition of done

All required acceptance criteria have evidence. The dashboard includes every normal operation after installation. Demo and live modes cannot be confused. Unsupported capabilities are explained, never silently simulated in live mode. No user project files are modified merely to observe them. A build status report names remaining limitations rather than marking the entire product complete after a starter test pass.
