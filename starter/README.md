# Canopy service and dashboard

The release is a standard OMP npm plugin with one global Canopy service. The package manager owns extension installation; the Canopy dashboard owns service lifecycle and retained-data policy.

## Build

Use Node 24+, Linux x64 and a C compiler with Linux `openat2` headers.

```sh
npm ci --ignore-scripts
npm run check
npm run build
```

The build emits a relocatable ESM package in `dist/`, including dashboard assets, the design reference, native helper, executable CLI and SHA-256 manifest. Runtime packages have no third-party npm dependencies.

## Fixture demonstration

```sh
npm run dev
```

Open the one-use owner link. The fixture service uses `127.0.0.1:4317` by default. Set `CANOPY_DEMO_PORT=0` for an ephemeral port and `CANOPY_DEMO_DATA_DIR` for isolated state.

Without an override, demo state lives under `$XDG_STATE_HOME/canopy/demo`, or `~/.local/state/canopy/demo`. Rebuilding does not delete it. Sample work, workers and lifecycle operations remain labeled simulations.

## One-command release bootstrap

The release archive is already compiled. Users do not need a source checkout, compiler, npm install, or build step:

```sh
curl -fsSL https://github.com/Geeboh/canopy/releases/latest/download/install.sh | sh
```

The script downloads the versioned archive, verifies its SHA-256 checksum, extracts it to a temporary directory, and runs the compiled installer.

Use the same release script for lifecycle actions:

```sh
curl -fsSL https://github.com/Geeboh/canopy/releases/latest/download/install.sh | sh -s -- update
curl -fsSL https://github.com/Geeboh/canopy/releases/latest/download/install.sh | sh -s -- uninstall
```

Update stages and health-verifies the compiled release. Uninstall disables the OMP bridge and service while retaining application data and project history.
LAN setup is automatic for a fresh normal install. Canopy selects the first private IPv4 address in sorted order, generates a persistent self-signed HTTPS certificate under the owner-only state directory, starts the native LAN dashboard, and prints a one-use owner link:

```sh
curl -fsSL https://github.com/Geeboh/canopy/releases/latest/download/install.sh | sh
```

Use `install --lan` as an explicit equivalent. Pin a private IPv4 address with `--bind-address PRIVATE_IPV4`. Existing manual certificates remain supported with `--tls-cert ABSOLUTE_CERT --tls-key ABSOLUTE_KEY`; provide both or neither. Use `canopy install --loopback` to opt out or return an existing installation to loopback HTTP.

The installer prints the certificate SHA-256 fingerprint and certificate path with the owner link. The generated certificate is self-signed, so each remote browser must explicitly trust that certificate. HTTPS encrypts traffic but does not make the certificate browser-trusted. Canopy rejects wildcard and public addresses, does not trust forwarded headers, and never starts direct LAN HTTP, mDNS, a proxy, or an SSH tunnel. If no private IPv4 address or `openssl` is available, installation fails without exposing LAN.
v0.5.15+ rechecks user-systemd readiness while registering and falls back to direct supervision when it is unavailable. Failed rollback reports the original installation error and a bounded rollback diagnostic.


## Repository build

Maintainers can build from source:

```sh
npm ci --ignore-scripts
npm run check
npm run build
```

From an extracted compiled artifact, the underlying entrypoint is:

```sh
node starter/src/cli.js install
```

The installer verifies Node, Linux x64, the native helper and OMP 19.2.1 before registration. It captures the actual profile environment, including `PI_PROFILE`, and refuses to overwrite another Canopy integration.

One service owns all projects. Import never installs packages or writes project configuration. Repeated installation reuses the service and restores a disabled bridge. `/wbs` opens the dashboard. Other WBS arguments dispatch shared read-only application handlers.

## OMP package management

The v0.5.20 package is not published to npm. Local development uses:

```sh
omp plugin link /absolute/path/to/starter/dist
```

The link is development-only. The release bootstrap above is the supported zero-build installation path. Use Administration or the release script for service lifecycle actions.

## Authentication and filesystem boundaries

The live server binds loopback HTTP by default for existing and explicit loopback installations. Fresh normal installs and explicit LAN installs bind one current private IPv4 address over HTTPS only, with the generated or configured certificate SAN and exact Host/Origin policy. It uses persistent hashed sessions, expiring single-use pairing, HttpOnly SameSite cookies and a mutation header. SSE delivery rechecks expiry and revocation.

Approved roots are global boundaries. The Linux helper uses `openat2`, pinned identity and bounded reads. It rejects escapes, special files and unsupported confinement. Listings examine at most 500 raw entries. Reads are capped at 1 MiB. The client limits concurrency to eight helpers and each operation to five seconds.

Root availability is unknown after restart until checked. Failed access marks it unavailable; successful identity-checked access restores it. Root removal retains projects and history.

## Progress and settings

Progress counts verified defined leaves once. Parents and milestones do not inflate denominator. Scope gaps, unknown observations and accepted completion remain separate. Worker activity never approves work.
The live OMP bridge reports `agent_start`, `agent_end` and validated assistant `message_end` token usage through the worker observation adapter. Canopy derives one stable worker ID and stable message receipt ID from the registered project and OMP session. Lifecycle and usage events do not infer task assignment, progress, acceptance, or cost. Usage cost and currency remain unknown with partial coverage. Session shutdown marks the worker `unknown` and clears its usage. Fixture workers remain separate.
Inheritance is the absence of an override. False, zero and equal-to-global values remain explicit overrides. Field, section and project restoration remove keys. Bulk reset captures project membership and revisions; guarded undo preserves later edits. Only the separate global configuration reset reopens setup.

## Verification

```sh
npm test
npm run smoke
npm run test:integration
npm run test:e2e
```

- `check` performs strict source and TypeScript test validation.
- `test` builds the native helper and runs domain, filesystem, authentication and HTTP tests.
- `smoke` relocates the compiled package and checks hashes, authentication, assets and retained state.
- `test:integration` uses actual OMP and user-systemd with temporary profiles and isolated unit names. No inference prompts are sent.
- `test:e2e` runs live onboarding/import in Chromium.

Build before compiled integration and browser tests. Install Chromium into Playwright's browser cache before browser testing.

## Implementation boundaries

`CanopyApp` owns shared application semantics. `server.ts` provides HTTP/SSE. `service-main.ts` provides local control and live startup. `installation.ts` manages global registration. `extension.ts` registers `/wbs`. `auth.ts` owns credentials. `rooted.ts` and `native/rooted.c` own confined reads.

`CANOPY_HOME` and `install --direct` are isolated-development controls. Production browser settings cannot select executables, shell commands, installation paths or arbitrary release URLs.

See `../docs/STARTER-STATUS.md` and `../docs/VERIFICATION.md` for measured progress and remaining gates.

