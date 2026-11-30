# Canopy phase 3 release

Version `0.4.0-phase.3` adds the production dashboard surface on top of the phase 2 source projection.

## Included

- Portfolio cards and table view from the shared settings value.
- Project Overview, WBS, Inspector, Work map, Readiness, Workers, Usage and History views.
- Per-project tab state and per-project inspector selection.
- Shared command palette backed by the service command registry.
- Project name, owner and lifecycle editing with journaled revisions.
- Read-only Git metadata and bounded filesystem footprint metadata.
- Light and dark dashboard themes.
- Owner-staged local release discovery, reviewed update staging/apply, state backup and retained-data uninstall receipts.

## Verified

- Strict TypeScript compilation.
- 81 Node tests.
- Direct and systemd OMP integration tests.
- Relocated package smoke test.
- Chromium onboarding/import/reload and project-tab journey.

## Explicit limits

This is not the first complete production release. Signed remote feeds, cryptographic artifact verification, health-gated rollback, active-session drain/defer controls, explicit Canopy-data purge, remote transport and production worker/usage adapters remain unqualified.
