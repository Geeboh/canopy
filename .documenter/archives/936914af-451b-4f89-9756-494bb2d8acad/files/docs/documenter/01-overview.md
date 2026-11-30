# Overview

Canopy gives an OMP user one portfolio and one local service for registered projects. Importing a project creates a Canopy registration; it does not install a project-local extension. The browser, OMP extension, and optional MCP adapter dispatch the same application services.

## Runtime modes

| Mode | Entry point | What it establishes | Limit |
| --- | --- | --- | --- |
| Fixture | `starter/src/main.ts` | Local dashboard, demo state, simulated project/work/lifecycle data | It is not live OMP observation. |
| Live | `starter/src/service-main.ts` | Global service, OMP bridge, project registry, live source observation, lifecycle provider | Worker/usage providers and external feeds remain capability-limited. |

Fixture behavior is explicitly labeled in the application. The live service uses the installation record and owner-controlled Unix socket.

## Main capabilities

- Portfolio and project workspaces.
- Bounded folder approval, browse, import preview, and registration.
- WBS, Inspector, Work map, Readiness, Workers, Usage, and History views.
- Inherited global and project settings with reset and undo records.
- Doctor diagnostics and dry-run repair preview.
- Owner-staged update, rollback, retained-data uninstall, and bounded application-asset purge.
- OMP session observation through `pi-tasks:state` snapshots when the bridge and source are available.

## Qualified boundaries

The observed target is Linux x64 with Node 24.22.3 and OMP 19.3.0. The installer accepts OMP 19.2.1 and 19.3.0. The dashboard binds to loopback. External signed feeds, remote transport, authoritative worker/usage adapters, full state purge, real screen-reader qualification, and broader host support are not established by the current repository.

## Source evidence

`starter/src/main.ts`, `starter/src/service-main.ts`, `starter/src/app.ts`, `starter/src/server.ts`, `starter/src/extension.ts`, `docs/STARTER-STATUS.md`, and `docs/COMPATIBILITY.md`.

## Target contracts versus current implementation

The product contracts under `docs/` describe the intended full Canopy product. The current local-first implementation is narrower. `docs/STARTER-STATUS.md`, `docs/VERIFICATION.md`, and `docs/COMPATIBILITY.md` are the current qualification references. Treat lifecycle, remote, worker-provider, screen-reader, and host-expansion language in product contracts as target or unqualified unless the current source and verification record establish it.

## Maintainer terminology

- **Global installation** means one Canopy installation for an OMP user and host.
- **Project registry** means Canopy-owned project records, not project-local installation.
- **Source binding** connects a registered project to an authorized runtime or task source.
- **Normalized projection** is a Canopy view derived from authoritative observations.
- **Observation state** distinguishes unobserved, current, stale, disconnected, and error or unsupported conditions.
- **Known-scope progress** counts verified defined leaves; scope gaps and unknowns remain separate.
- **Fixture mode** simulates data and operations without host-side effects.
- **Live mode** uses the local OMP bridge and service boundaries.
