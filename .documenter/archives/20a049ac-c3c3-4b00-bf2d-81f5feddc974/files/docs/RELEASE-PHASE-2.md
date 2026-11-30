# Canopy phase 2 release

Version `0.3.0-phase.2` adds authoritative Pi Tasks observation for registered projects.

## Verified

- `npm test` passes 79 tests.
- `npm run check` passes strict TypeScript compilation.
- `npm run build` passes and relocates the compiled package.
- `npm run test:integration` passes direct install, systemd install and live observation restart persistence.
- `npm run smoke` passes manifest, relocated asset, authentication, reference and state-retention checks.
- `npm run test:e2e` passes the Chromium onboarding/import/reload journey.

The live observation path uses the installed OMP 19.2.1 session-scoped `pi-tasks:state` event. It rejects unregistered workspaces, preserves source timestamps and revisions, keeps task identity separate from display labels, and persists normalized projections through the global service journal.

Acceptance remains separate from activity. A source `done` status, worker activity, child counts and percentages do not create accepted work. Current source gates, evidence provenance, hierarchy, dependency validity and scope gaps control acceptance.

This is an unsigned development milestone. Phase 3 dashboard completeness, phase 4 settings and recovery, phase 5 lifecycle distribution and phase 6 release gates remain open.
