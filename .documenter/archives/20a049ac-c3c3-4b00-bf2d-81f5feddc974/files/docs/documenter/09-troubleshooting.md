# Troubleshooting

Use this page to diagnose current, source-backed failure states without deleting state or inventing a repair. Normal operations remain dashboard-led.

## Dashboard or service unavailable

1. Run `node starter/src/cli.js status` from the compiled package root.
2. Inspect the installation record and service log under the configured state directory.
3. For systemd supervision, inspect the user unit and user-manager status.
4. Use the one-use owner link from `open` only after the service reports readiness.

A stale socket is not proof that the service is safe to remove. Preserve state and inspect the owner lock and service identity first.

## Work observation unknown

An imported project can be registered while its source is unobserved, stale, disconnected, or unsupported. Unknown progress is not zero. Start a supported OMP session in the registered directory and inspect the source capability. A valid empty source snapshot is current with zero defined scope; no snapshot remains unobserved.

## Import or browse rejected

Possible source-backed causes include a path outside an approved root, a symlink or identity replacement, a duplicate directory identity, an expired preview, an unavailable root, a special file, or a bounded-read violation. Reapprove the root through Doctor only after its identity is checked. Do not bypass the server boundary with a browser path.

## Update rolled back or deferred

A lifecycle update defers while active observation sessions remain. A failed restart health check records rollback and restores the previous release. Inspect the lifecycle receipt, operation record, backup directory, service identity, and target version before retrying.

## Browser check scope

`npm run test:e2e` runs Chromium, Firefox, and WebKit. Real screen-reader, axe, complete keyboard traversal, and broader host qualification remain unverified.

## Source evidence

`starter/src/cli.ts`, `starter/src/installation-paths.ts`, `starter/src/service-main.ts`, `starter/src/server.ts`, `starter/src/imports.ts`, `starter/src/source-runtime.ts`, `starter/src/installation.ts`, `starter/src/lifecycle-runner.ts`, and `starter/package.json`.
