# Phase 0 foundation prerelease

This milestone is a runnable fixture foundation, not the finished Canopy product or a globally installed OMP integration.

## Included

- Existing domain, inheritance, reset, import, journal, authentication, HTTP and SSE foundation.
- Strict TypeScript check with pinned TypeScript 5.9.3 and Node type definitions 24.10.1.
- Relocatable ESM JavaScript package with dashboard, reference, fixture assets and SHA-256 manifest.
- Compiled-process smoke covering authentication, reused-link rejection, HTTP assets, reference rendering route and persisted state outside build output.
- Source-grounded OMP 19.2.1 and Pi Tasks 0.3.1 compatibility matrix.
- CI configuration for compiler, tests, build and package smoke.

## Run the compiled archive

Use Node 24. Extract the archive into a new directory and run `npm start` there. No dependency installation is needed for the compiled runtime. Open the one-use owner link printed by the service.

The default demo state directory is `$XDG_STATE_HOME/canopy/demo`, or `~/.local/state/canopy/demo`. For an isolated evaluation, set `CANOPY_DEMO_DATA_DIR` to a temporary directory and `CANOPY_DEMO_PORT=0` before starting.

## Evidence

- Original baseline `npm test`: 44 passed, zero failed.
- `npm run check && npm run build && npm run smoke`: passed after package corrections.
- Headless Chromium rendered the actual starter and completed root approval, browse, preview, import and setup completion.
- The interactive concept was inspected separately, including its simulated update receipt.

A static review caught the initial build-local state directory and missing reference asset. Both were corrected before this release. The smoke now exercises a relocated package and retained SQLite data.

## Remaining release gates

Phases 1 through 6 remain required. Live source adapters, global installer, kernel locking, production filesystem containment, complete dashboard, real signed update distribution, lifecycle recovery, uninstall, accessibility, responsive journeys and supported-OMP integration are not claimed here.

The foundation archive is an explicitly unsigned development milestone. Its hashes detect content changes but do not authenticate a publisher. It is not an eligible artifact for a production updater.
