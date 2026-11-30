# Architecture and ownership

## Recommended shape

Ship an installable OMP plugin containing a thin extension and the Canopy service/web assets. The globally installed integration observes OMP sessions and supported task sources. One service owns project registration, normalized projections, configuration, durable event history, browser APIs, and lifecycle coordination. An optional MCP adapter exposes the same application services for other agents.

An MCP server alone is insufficient as the observation mechanism unless the installed runtime explicitly provides all required events and source access through it. A browser extension adds no essential value to the initial design. Treat MCP as an additional interface, not a second implementation of business rules.

```mermaid
flowchart TD
  OMP["OMP sessions"] --> EXT["Global extension adapter"]
  TASK["Task and evidence sources"] --> EXT
  EXT --> SVC["Canopy application service"]
  SVC --> DB["SQLite state and event journal"]
  SVC --> WEB["Portfolio and project dashboard"]
  CMD["OMP WBS commands"] --> SVC
  MCP["Optional MCP adapter"] --> SVC
  SVC --> LIFE["Authorized lifecycle adapter"]
```

Arrows represent data/operation relationships, not necessarily independent network services. Use a single source of business semantics.

## Authority table

| Data or operation | Authority | Canopy responsibility |
| --- | --- | --- |
| Task contract, accepted evidence, source completion | Task source adapter | Read, normalize, preserve provenance, explain |
| Worker/session lifecycle and supported controls | OMP runtime | Observe and invoke permitted typed operations |
| Project identity/registration | Canopy registry | Persist IDs and bindings across sessions |
| Effective dashboard configuration | Canopy settings service | Resolve defaults, overrides, constraints, revisions |
| Current portfolio and project projections | Canopy projection service | Derive consistently from accepted observations |
| Event history captured by Canopy | Canopy journal | Persist capture time, source time, sequence and provenance |
| Installation files and activation | Supported installer/lifecycle adapter | Plan, execute, report, recover |
| Provider billing | Provider/account data, when supplied | Keep unavailable unless observed; label any rate-based estimate |

## Component boundaries

1. **Domain:** Pure progress, readiness, eligibility, setting resolution, reset plans, and permission-independent command validation.
2. **Application:** Project import, snapshot assembly, command dispatch, diagnostics, repairs, lifecycle plans, authorization decisions and audit receipts.
3. **Adapters:** OMP extension/runtime, task sources, filesystem, SQLite, release feed, installer/service supervisor and optional MCP.
4. **Transport:** HTTP JSON, SSE, CLI/OMP command entry points. Transports do not reimplement domain rules.
5. **Web:** Rendering, accessible local navigation, draft settings, focused selection and command intent. The server remains authoritative.

The supplied starter deliberately uses Node 24 native TypeScript and standard library modules to make the foundation executable without fetching a dependency tree. Its browser client is a small ES-module reference. The complete visual reference is independent of that client. Codex should expand the UI into the specified application, reuse the domain services, and add a compiler/build pipeline before publishing. A framework migration is optional, not a prerequisite to honoring the brief.

## Global service and sessions

Use an application-owned state location appropriate to the platform. Persist a service identity, installation identity, instance/epoch ID, configuration revision, schema version, project registry, journal cursor and operation receipts. Use a real process/service lock so concurrent OMP sessions do not spawn duplicate writers. A stale PID file alone is not an adequate lock.

The service lifecycle is independent of an individual agent session. Sessions attach with their own IDs and source revisions. Closing one session does not remove its project. The browser reconnects to the service and receives current state even if the originating terminal is closed.

The installer and updater must distinguish application data from installation assets. Global installation scope is per OMP user/host unless an administrator explicitly configures a different ownership model. Do not install project packages as a side effect of import.

## Live updates

Native extension events or source snapshots enter an authenticated ingestion boundary. Validate their schema, source identity and revision. Normalize and persist the observation and corresponding read-model change transactionally. Emit an application event after commit. The browser subscribes over SSE; user actions use HTTP JSON. No public webhook is needed for the initial local product.

When an adapter lacks events, use bounded, configurable snapshot reconciliation and expose the observation age. Do not poll a language model. External webhooks may be added for external systems later, with authentication, replay protection, deduplication and explicit ownership.

### Initial load and replay

Return a snapshot with a durable cursor and service epoch. Subscribe after that cursor. The server replays committed events after the cursor before live delivery so events between GET and subscription are not lost. A client ignores duplicate event IDs and refreshes from a new snapshot when retention, epoch changes, or schema compatibility prevent replay.

Project and portfolio views consume one normalized store. Either send coherent projection patches with revisions or send invalidation events that refresh a consistent snapshot; the starter may use invalidation for simplicity. Do not optimistically invent task acceptance while waiting for an authoritative response.

SSE heartbeat traffic proves the transport is alive, not that task data is fresh. Model transport state and source observation state separately. A graceful service restart should leave the last-known dashboard readable while reconnecting.

## Persistence model

SQLite is an appropriate first single-host store. Persist normalized current state and an append-only application journal. Record source payload versions/provenance sufficiently to audit a projection without retaining sensitive transcripts by default. WAL mode and a bounded retention policy can support concurrent reads with one writer; measure volume before introducing a server database.

Run schema migrations under a global lifecycle lock. The release artifact declares supported schema range, migration direction, and rollback constraints. Back up using a consistent database snapshot rather than copying a live database file without its required state. See `LIFECYCLE.md` for operational requirements.

## Version and capability negotiation

Report the OMP version, extension version, task-adapter version and capabilities independently. An adapter can be connected while worker control is unsupported. Reflect that distinction in the UI and diagnostics. Do not hide the entire dashboard because one optional source is unavailable.

The original proposed `/wbs` commands are new Canopy functionality. The integration must register them using the actual installed OMP extension API. The included adapter interfaces are contracts; they are not a claim that OMP already exports those exact interfaces.

## Security posture

Default to same-origin, loopback service access. Protect local mutating requests with origin/host checks and a proper session/bootstrap model before production. Remote use requires an authenticated transport, authorization, TLS or a managed secure tunnel, and explicit access policy. Binding to `0.0.0.0` is not a substitute for implementing remote access.

Folder access is a global capability boundary, not a navigation preference. Enforce it at the filesystem adapter. Release installation is a separate privileged capability and must never use arbitrary URLs or shell text from the browser. See `SECURITY-AND-OPERATIONS.md` for path races, authorization and lifecycle requirements.

## Failure behavior

| Failure | User-visible state | Recovery |
| --- | --- | --- |
| Source stops reporting | Last known data + stale timestamp | Reconnect/resync; retain registry |
| SSE disconnects | Reconnecting, source freshness remains independent | Resume cursor or resnapshot |
| Unknown source schema | Unsupported adapter version | Diagnose; preserve raw provenance safely |
| Approved directory disappears | Project unavailable | Reconnect/relocate binding after validation |
| Global config missing | Setup recovery | Reapprove roots/defaults; retain history |
| Conflicting settings save | Changed elsewhere | Refresh and reapply draft explicitly |
| Reset plan becomes stale | Preview expired/changed | Regenerate affected-value comparison |
| Update health check fails | Recovering/failed with receipt | Verified rollback or documented repair path |

No failure path may silently mark work complete, delete a project, or expand folder access.
