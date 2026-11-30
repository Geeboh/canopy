# Setup

This guide builds and starts Canopy on the qualified Linux x64 target. It is for a repository checkout or an extracted compiled artifact. It does not install dependencies into a user's project.

## Prerequisites

- Linux x64.
- Node.js 24 or newer.
- A C compiler with Linux `openat2` headers.
- A running systemd user manager for normal supervision.
- OMP 19.2.1 or 19.3.0 for live installation.

## Build the package

From `/code/helpers/canopy-codex-package/starter`, install the locked development dependencies, then run the checks and build.

```sh
npm ci --ignore-scripts
npm run check
npm run build
npm run smoke
```

`build` compiles TypeScript and the native helper, copies dashboard assets, writes `dist/package.json`, and records content hashes in `dist/MANIFEST.json`.

## Install one global service

From the compiled package root, run the real installer:

```sh
node starter/src/cli.js install
```

The installer validates the host, registers one OMP bridge, starts the user service, and prints or opens a one-use owner link. It prefers user-systemd and automatically uses direct supervision when no user manager is available, including unprivileged containers. Use `install --direct` to force direct supervision. Re-running installation is intended to reuse the global service and repair a disabled bridge.

The v0.5.15 package is not published to npm. Use the GitHub release archive or the local development link while the npm registry remains intentionally unused.

For a local build, the verified development form is:

```sh
omp plugin link /absolute/path/to/starter/dist
```

## Open the dashboard

Use the CLI or `/wbs` from an OMP session:

```sh
node starter/src/cli.js open
```

Headless hosts receive the one-use link in stdout. The link grants owner access; the service remains loopback-only.

## Recovery

Use `canopy status` or the dashboard Doctor view when the service is unavailable. The installation record, service log, lifecycle operation file, and retained state are separate artifacts. Do not delete them as a generic repair.

## Source evidence

`starter/package.json`, `starter/package-lock.json`, `starter/scripts/build.mjs`, `starter/src/cli.ts`, `starter/src/installation.ts`, `starter/src/service-main.ts`, and `starter/README.md`.
