# Architecture

Canopy separates OMP session observation, a local service, browser presentation, and durable state. The separation keeps projects registered in one user-global store and keeps browser input away from shell execution.

```mermaid
flowchart LR
  OMP[OMP session] --> EXT[Canopy extension]
  EXT --> SOCK[Owner-only Unix socket]
  SOCK --> SVC[Canopy service]
  BROWSER[Loopback browser] --> HTTP[Authenticated HTTP and SSE]
  HTTP --> SVC
  SVC --> APP[CanopyApp domain services]
  APP --> JOURNAL[SQLite journal]
  APP --> ROOTS[Approved-root and import services]
  APP --> SOURCE[Source adapters and projections]
  SVC --> LIFE[Lifecycle provider and runner]
```

## Extension boundary

`starter/src/extension.ts` registers `/wbs`, subscribes to `session_start` and `session_shutdown`, and forwards `pi-tasks:state` snapshots with the current session and working directory. A generated bridge has `binding.json`; a standard package without that file resolves the normal global installation paths. A missing binding file is the only fallback condition. Invalid bindings and missing bound installations propagate errors.

## Service boundary

`starter/src/service-main.ts` starts the owner authentication, journal, live application, lifecycle provider, HTTP server, and control server. `starter/src/control-client.ts` uses the owner-only Unix socket. Systemd mode and direct mode share a service lock and preserve a stable loopback origin across restart.

## Domain and persistence

`CanopyApp` owns registered projects, settings, imports, source projections, commands, usage, and lifecycle state. `EventJournal` writes snapshots and replayable events to SQLite and publishes committed events to SSE subscribers. Authentication state is stored separately from the application journal.

## Browser boundary

`starter/src/server.ts` authenticates requests, checks loopback Host and Origin rules, routes API and SSE requests, and serves static assets. `starter/web/app.js` renders the portfolio and project views. Browser mutations use typed API routes and a dashboard client header.

## Source evidence

`starter/src/extension.ts`, `starter/src/service-main.ts`, `starter/src/control-client.ts`, `starter/src/server.ts`, `starter/src/app.ts`, `starter/src/journal.ts`, `starter/src/source-runtime.ts`, and `starter/src/adapters/pi-tasks.ts`.
