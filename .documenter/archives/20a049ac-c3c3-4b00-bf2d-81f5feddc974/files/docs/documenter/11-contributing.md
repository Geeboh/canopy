# Contributing

This page is for maintainers changing the Canopy starter or its documentation. Preserve the global-install, local-first, and explicit-unknown boundaries.

## Before editing

- Read `AGENTS.md`, the product specification, architecture, starter status, and the relevant source and tests.
- Determine whether the change affects fixture mode, live mode, the OMP extension, the service, the browser, persistence, or lifecycle.
- Keep source observations, accepted work, worker activity, evidence, and lifecycle receipts separate.
- Do not add project-local installation or execute browser-supplied shell commands.

## Checks

From `starter/`, run the narrow check for the changed surface, then the release checks when the change crosses package or service boundaries:

```sh
npm run check
npm test
npm run build
npm run smoke
npm run test:integration
npm run test:e2e
```

`npm run test:e2e` runs all configured Playwright projects. Use temporary OMP profiles and homes in integration tests. Do not publish npm or change the user's actual OMP installation as a validation shortcut.

## Documentation changes

Use `documenter_state scan` before analysis and `publish` for maintained pages. Record current file hashes, claims, symbols, mappings, and unknown resolutions against the unchanged analysis snapshot. Preserve existing human-authored pages when ownership refuses replacement.

## Source evidence

`AGENTS.md`, `starter/package.json`, `starter/integration/global.test.mjs`, `docs/COMPATIBILITY.md`, `docs/LIFECYCLE.md`, and the OMP Documenter state under `.documenter/`.
