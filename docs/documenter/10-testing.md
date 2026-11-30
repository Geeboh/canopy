# Testing

This page distinguishes repository-defined commands from results recorded in release documentation. A test source shows intended assertions; only an observed run establishes a result for its environment.

## Commands

Run from `starter/` after dependencies are present:

```sh
npm run check
npm run build
npm test
npm run smoke
npm run test:integration
npm run test:e2e
```

`check` runs strict TypeScript compilation. `build` compiles the package and native helper. `test` runs the TypeScript test files. `smoke` relocates the compiled fixture package and checks manifest hashes, authentication, assets, and retained state. `test:integration` uses temporary OMP profiles and homes for package linking, global install, lifecycle update/rollback, and live observation.

## Browser coverage

`playwright.config.mjs` defines Chromium, Firefox, and WebKit projects. The E2E source covers live-mode onboarding/import, reload persistence, WBS navigation, owner editing, lifecycle status, 320px layout, keyboard activation, light theme, ARIA navigation snapshots, and reduced-motion behavior. The package script `npm run test:e2e` runs every configured browser project: Chromium, Firefox, and WebKit.

The maintained test sources contain 51 focused cases across domain, persistence, import, auth, lifecycle, source, usage, and server boundaries. This documentation pass reviewed test source but did not rerun every case. No real screen-reader run, axe audit, complete keyboard traversal, or full mobile control matrix is established by the reviewed source.

## Recorded release results

`docs/VERIFICATION.md` records 101 unit tests, seven integration tests, build, smoke, and three-browser results for the v0.5.20 release environment. This page does not rerun those commands.

## Source evidence

`starter/package.json`, `starter/playwright.config.mjs`, `starter/e2e/onboarding.spec.mjs`, `starter/scripts/smoke.mjs`, `starter/integration/global.test.mjs`, `starter/integration/lifecycle-update.test.mjs`, `starter/integration/observation.test.mjs`, and `docs/VERIFICATION.md`.
