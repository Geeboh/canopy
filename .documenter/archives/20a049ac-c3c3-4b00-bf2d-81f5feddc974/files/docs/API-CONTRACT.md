# Canopy API contract

Status: implementation contract. Checked against the design on 2026-11-28.

This document defines the production target and the compatibility rules for the supplied starter. It does not certify that every endpoint or protection below is implemented. The starter is a local fixture service; its executable routes and tests are the authority for its current subset. Unsupported production features must return an explicit unavailable capability, never silently simulate success. A simulated operation must be labeled in both its response and the UI.

## 1. Ownership and deployment

Install Canopy once globally for the selected operating-system user and registered OMP host. One shared service serves the portfolio and every project page. Projects are records with source bindings and optional overrides, not separate plugin installations. Importing a project must not write plugin configuration into its repository.

The production service owns normalized views, Canopy configuration, audit records, and its command queue. External task sources retain authority over their own fields. An OMP adapter owns observation and supported commands against its actual host version. An optional MCP facade delegates to this same service; it does not create another database or permission model.

All public routes are under `/api/v1`. Treat major schema changes as versioned changes. Additive fields are allowed only when old consumers can safely ignore them. Reject unknown mutation fields rather than accepting misspellings.

## 2. Identity, scope, and capabilities

Use immutable IDs for projects, hosts, base roots, nodes, runs, workers, source instances, and operations. Labels such as `T3` or `T3-S1.1` are project-scoped aliases, not global IDs. A worktree is bound to a project by verified repository identity or explicit user choice; a common remote URL alone is insufficient identity.

Every request is resolved against the authenticated actor on the server. Never trust a `projectId`, `hostId`, role, or capability supplied by the browser without server lookup and authorization. The service determines the permitted action and resolves the target source/session.

Capability responses distinguish:

| State | Meaning |
| --- | --- |
| `available` | Implemented and usable for this actor, source, and version. |
| `unsupported` | Not implemented or not supported; include a useful reason. |
| `requires_configuration` | Supported but missing a connection or setting. |
| `temporarily_unavailable` | Supported but disconnected, busy, or awaiting restart. |
| `fixture` | Fixture/demo behavior only; no host operation will happen. |

A capability may include source identity, observed OMP version, supported scopes, and whether a change applies immediately, on the next run, or after a restart. The starter currently uses `available`, `unsupported`, and `fixture`; the additional configuration/temporary states above are production extensions that must be introduced compatibly. The UI must not infer capability from an endpoint merely existing.

## 3. Portfolio and project snapshots

`GET /api/v1/snapshot` returns the portfolio and a cursor belonging to the same consistent snapshot. The starter uses a compact whole-fixture snapshot. Production should support `projectId`, bounded fields, pagination, and dedicated subtree queries without requiring the browser or agent to load every log.

The top-level contract includes `schemaVersion`, `mode`, `cursor`, `projects`, `workers`, `roots`, and `capabilities`. Production adds service identity, authorization scope, source freshness, and onboarding state. `mode` must identify fixture/demo data explicitly; connection to a live API is not proof the displayed project data is live.

Each project summary must expose its stable ID, name, source state, latest observation time, counts with their measurement status, active release/milestone when known, unresolved blockers, and breakdown gaps. Dedicated project pages resolve the same project record and source bindings.

### Unknown data

Do not encode unknown as zero. A recommended production metric envelope is:

```json
{
  "value": null,
  "status": "unknown",
  "reason": "Initial source synchronization has not completed",
  "observedAt": null,
  "sourceId": null
}
```

Measured, derived, estimated, missing, and stale values must be distinguishable. A stale value may retain its last measurement with the age and stale status. An import starts with unknown task counts, usage, and progress until a source supplies them. Fixture values are examples, not measurements of the user's repositories.

Parent rollups must not count both a parent and its descendants as separate completed work. Workload, token usage, LOC, and tool-call counts are not completion evidence. Estimates from unrelated projects must not be silently added as though their units were comparable.

## 4. Live stream and reconciliation

`GET /api/v1/events?after=<cursor>` is the browser event stream. Use one connection per active dashboard scope. A production event includes a server cursor, unique event ID, event kind, project/source identity where relevant, source revision, observed time, received time, and bounded payload. Browser SSE is independent of any optional MCP transport.

For browser reconnects, support `Last-Event-ID`. If both it and an initial `after` value are present, the reconnect cursor takes precedence; document and test this rule. A cursor belongs to a stream instance/generation so a restarted or restored fixture cannot silently reuse old identifiers. Do not infer causality across independent hosts from wall-clock timestamps.

Production requirements:

1. Commit the journal event and resulting view update atomically before publishing or acknowledging durable receipt.
2. Deduplicate source retries using source identity, generation, and event identity/revision.
3. Deliver a snapshot and matching cursor, then replay everything after that cursor before switching to live delivery.
4. Preserve per-source ordering or reconcile gaps; server ingestion order is a replay order, not proof of causality.
5. If a cursor is expired, unknown, or from another generation, emit `resync_required` and require a new snapshot. Never silently skip history and claim synchronization.
6. Bound slow-client buffers. Disconnect an overrun client with an explicit resynchronization requirement; do not block OMP or the service writer.
7. Send keepalives and source-health updates independently of task events. A connected browser must still show stale or disconnected sources.
8. Periodically reconcile authoritative snapshots, even when the stream appears healthy.

The target delivery model is at-least-once plus idempotent application and reconciliation. Do not promise exactly-once execution. A bounded collector spool may coalesce heartbeats and counters; losing meaningful events must produce a recorded gap and fresh reconciliation.

The UI distinguishes browser connection, source freshness, and worker observation. Worker silence is not proof of failure. Reload/reconnect preserves selected project, expanded branches, filters, and selected node where those IDs still exist.

## 5. Seven required command surfaces

`POST /api/v1/commands` dispatches a typed command:

```json
{
  "name": "why",
  "input": {
    "projectId": "project_123",
    "itemId": "node_456"
  },
  "idempotencyKey": "client-generated-request-id"
}
```

The root `/wbs` action uses the wire name `wbs`; tree/why use `input.itemId`, accepting the immutable item ID or an unambiguous project-scoped display ID. The production mapping is below. Never pass a browser command string to a shell.

| User command | Meaning in a project | Meaning at portfolio scope |
| --- | --- | --- |
| `/wbs` | Open the current project dashboard. | Open the project index. |
| `/wbs tree <id>` | Reveal/focus the requested subtree. | Require qualified identity or a project picker. |
| `/wbs why <id>` | Explain state, criteria, blockers, and evidence. | Require qualified identity or a project picker. |
| `/wbs next` | Recommend eligible next work with reasons. | Show grouped recommendations or request a project. |
| `/wbs workers` | List this project's workers and observed runs. | Group accessible workers by project. |
| `/wbs changes` | Show changes for a defined interval/cursor. | Group changes by accessible project. |
| `/wbs doctor` | Diagnose project/source health. | Diagnose service and connections with drill-down. |

These actions are read-only. `next` does not launch workers. `doctor` does not repair configuration. `why` should explain stored facts and rollup rules without requiring an LLM call; optional generated commentary must be separately identified.

Project pages already provide scope; do not ask again. At portfolio scope, never guess that an unqualified `T3` means the last project used elsewhere. Rows, inspector actions, the command palette, and extension tools use the same resolver.

Mutating commands added later require a unique operation identity, scope, actor, expected revision, supported adapter action, and durable receipt. Return `requested`, `accepted`, `running`, `succeeded`, `failed`, `rejected`, or `expired` as appropriate. HTTP acceptance is not successful execution. Idempotency keys are bound to actor, scope, action, and payload hash; reusing a key for a different payload is a conflict.

## 6. Settings model and forms

Routes:

| Route | Purpose |
| --- | --- |
| `GET /api/v1/settings/global` | Global values, schema, revision, and ownership. |
| `GET /api/v1/settings/project:<id>` | Project overrides, effective values, provenance, and revisions. |
| `PATCH /api/v1/settings/:scope` | Validate and atomically save a bounded draft. |
| `POST /api/v1/settings/reset-preview` | Resolve the exact reset scope and resulting changes. |
| `POST /api/v1/settings/reset` | Apply an unchanged, revision-bound preview. |
| `POST /api/v1/settings/undo` | Restore previous override maps through a new revision. |

Production form responses include a settings schema with type, allowed values, units, help text, section, ownership, inheritance behavior, secret status, and applicability. Schema keys are allowlisted; reject prototype-pollution keys and invalid nested paths.

### Three distinct scopes

- Global dashboard settings contain shared defaults and global-only boundaries such as host registrations, allowed base roots, authenticated access, update channels, and trust configuration.
- Project override maps contain only permitted project-level changes. Absence means inheritance. An explicit value equal to today's global value remains an override.
- Viewer preferences contain personal display choices such as theme, density, columns, expansion, and saved views. They cannot override execution policy or global access limits.

For an inheritable field, calculate the effective value from the applicable global default plus an explicit project override if present. Show `inherited`, `project override`, or `enforced globally`, including the origin revision. The schema defines object/array replacement semantics; do not silently merge arrays. `null` is a value only for fields whose schema permits it, never a universal delete marker.

OMP-owned settings require a verified adapter. A stored desired model/concurrency setting is not proof that OMP applied it. Report desired and observed values, result receipts, and restart/next-session requirements. Do not directly patch OMP's private lockfiles from the dashboard.

### Draft and save

Editing forms and choosing restoration actions modifies a draft. One Save submits the intended set/remove operations with `expectedRevision` and the observed global revision. The production request representation is a typed allowlisted field mutation list; the starter may expose a simpler object patch. Validate the complete resulting configuration before committing any field.

If either relevant revision changed, return `409 configuration_conflict` with the new revisions and changed-field context. Preserve the local draft and let the UI rebase or discard it. Do not silently change effective values behind the preview. Masked secret placeholders must not be stored as secrets; unchanged secret fields are omitted, and secret clear/replace are separate typed operations.

## 7. Restore inheritance and bulk reset

Required scopes:

- One control: remove that override key.
- One section: remove permitted override keys in that section.
- Entire project: remove its permitted override map.
- All tracked projects: remove permitted override maps for a resolved, explicit project set.

Reset means **inherit current global defaults**, not copy their current values into each project. Global factory reset is a separately named operation with a separate preview. Restoring a project never restarts first-run onboarding.

A reset preview is server-owned and contains:

- Opaque `previewId`, creator identity, creation and expiry times.
- Operation kind and explicit project IDs captured at preview time.
- The applicable global revision and each project's configuration revision.
- Exact removable keys, previous override maps, resulting effective values, and impacted scopes.
- A canonical payload hash and any required adapter effects.

The preview changes no configuration. Applying it requires its ID and idempotency key; the client cannot replace its stored scope or payload. Reauthorize the actor, reject expired/mismatched revisions, and apply the resolved set in a transaction. A newly imported project is not silently added to an old all-projects preview. If project membership changed, request a refreshed preview rather than claim all current projects were reset.

Create a durable snapshot before applying. The receipt names every affected project, prior/current revisions, removed keys, actor, and snapshot ID. Do not include secret values in UI receipts or logs. Keep task history, evidence, sources, project registration, runs, and artifacts unchanged.

Undo restores previous override maps including absent keys, as a new configuration revision. It does not rewind global defaults, work history, or external runtime effects. Reject intervening conflicting edits or present a field-level conflict plan. A production implementation must not announce a cross-host rollback as complete unless each supported external effect is verified; restoring Canopy configuration alone is a narrower outcome.

## 8. Onboarding and configuration recovery

The production snapshot exposes `not-configured`, `ready`, or `needs-attention`, with reasons and permitted recovery actions. A configuration failure must not prevent the recovery UI from starting in its restricted, authenticated mode.

First-run setup proceeds through host/adapter status, approved base folders, a connection test, and optional first-project import or Skip. Once global setup is saved, normal operations occur in the dashboard. No project installation is necessary.

Missing or invalid global configuration does not mean an empty project database. Discover retained data through the stable installation record and offer restore/reconfigure without deleting it. Preserve last-known-safe network binding and authorization; missing configuration must never expose an unauthenticated LAN server. Ordinary preference restores, including global preference defaults and all-project override removal, do not change onboarding state. Only a separately named global setup/configuration reset returns to setup while retaining projects and history.

The starter's setup contract uses `POST /api/v1/setup/roots` for an authenticated installation owner to propose an absolute base-folder path on the local service host. The server validates and registers it; this is global root administration, not a browse/import path-escape mechanism. `POST /api/v1/setup/complete` completes setup, with optional first-import skipping. The separate recovery routes are `POST /api/v1/setup/reset-preview`, `/setup/reset`, and `/setup/undo`, plus `/setup/roots/:id/approve` to reapprove a retained root after validation. Setup reset disables root approvals and preserves projects/history. Bind these previews and undo operations to configuration/root revisions just like settings resets.

## 9. Host folder browsing and import

The picker browses a registered OMP host, not the browser user's local filesystem. The supplied fixture must not claim to browse a real remote host.

Routes for the production adapter:

| Route | Purpose |
| --- | --- |
| `GET /api/v1/imports/roots` | Return authorized host/base-root choices. |
| `GET /api/v1/imports/browse` | List bounded directory metadata within a root. |
| `POST /api/v1/imports/preview` | Inspect a selected directory and detect duplicates/worktrees. |
| `POST /api/v1/imports/register` | Register the unchanged, authorized preview selection. |

`rootId` is an acceptable wire alias for `baseRootId` only when it resolves to an immutable host binding. The service must resolve the registered host server-side. A production browse request supplies `hostId`, `baseRootId`, a relative path or opaque handle, and pagination; it never supplies an arbitrary remote address, SSH command, or unrestricted absolute filesystem path. The separately authorized global root-administration form may propose an absolute candidate path for a registered host; only successful server validation creates an approved root ID.

On every browse, preview, and register:

1. Authenticate the actor and authorize access to the registered host and active base root.
2. Validate relative path components and reject traversal, absolute-path substitution, drive/UNC escape, control characters, and unsupported encodings.
3. Resolve against the host's approved canonical root. Check path-component containment rather than string-prefix similarity.
4. Enforce race-safe rooted resolution. A realpath check followed by an unrestricted open is insufficient protection against a path swap.
5. Reject symlinks/junctions/magic links that escape the root. An adapter unable to prove containment must reject traversal or report that browsing is unavailable.
6. Read only bounded directory and supported repository metadata. Do not execute scripts, hooks, package managers, repository instructions, or untrusted Git helpers.
7. Detect canonical duplicates. Verify worktree relationships only with metadata the adapter is authorized to read; an escaping `.git` pointer does not grant extra access.
8. Return safe names, kind, child-presence hints, and unavailable reasons; do not disclose unauthorized paths or directory contents.

Preview output includes host/root revision, canonical directory identity or secure handle, display path, proposed project name, supported sources, existing-project matches, verified worktree matches, and expiry. Register accepts the preview ID and user-selected supported disposition, rechecks identity/authorization, and creates one project or attaches one worktree idempotently.

Importing is registration, not execution. A new project is `discovering`/`unobserved`; no tasks, costs, or progress are invented. Removing a base root disables access through it and marks affected projects inaccessible. It does not delete their records or history. Adding/removing roots is a global-only administration operation.

## 10. Doctor, repairs, and lifecycle operations

`doctor` returns structured findings: stable finding ID, severity, scope, observed condition, evidence references, measurement time, and supported remediation capabilities. It is read-only and bounded. Distinguish unavailable observations from failures.

Proposed repair endpoints are `POST /api/v1/repairs/preview`, `POST /api/v1/repairs/apply`, and `GET /api/v1/operations/:id`. `/wbs fix --dry-run` is a proposed additional command, not an existing OMP builtin or one of the seven required commands.

A repair preview binds exact typed actions, actor, host/source revisions, expiry, expected effects, and reversibility. Apply rechecks them, records each outcome, and returns a receipt. Prefer reconciliation, rebuilding derived indexes, retrying a connection, and restoring a validated configuration snapshot. Do not erase evidence, mark work complete, disable policy, or broaden filesystem roots as a generic repair.

Updates and uninstall use the same durable operation framework through a dedicated lifecycle adapter. Proposed routes include `/api/v1/lifecycle/status`, `/updates/check`, `/updates/preview`, `/updates/apply`, `/updates/rollback`, `/uninstall/preview`, and `/uninstall/apply` under that prefix. These are roadmap contracts unless explicitly implemented. See [LIFECYCLE.md](LIFECYCLE.md) for target version binding, approved feeds, migration/rollback, session draining, and retained-data semantics.

Normal management is dashboard-first. Capability failures provide the exact reason and an appropriate fallback; the browser must never submit arbitrary installation URLs, shell commands, or privilege arguments.

## 11. Errors and operational receipts

Use machine-readable error codes and useful human messages. Include request ID and field errors where appropriate; exclude secrets and unauthorized filesystem details. Recommended mappings:

| HTTP | Examples |
| --- | --- |
| 400 | Malformed input, unknown field, invalid scope. |
| 401/403 | Authentication required or operation forbidden. |
| 404 | Unknown authorized project/node/preview. |
| 409 | Revision conflict, duplicate mismatch, reused idempotency key. |
| 410 | Expired preview or replay cursor requiring resync. |
| 413 | Payload exceeds the documented bound. |
| 422 | Supported schema but invalid resulting configuration. |
| 429 | Rate/concurrency limit; include retry guidance. |
| 501 | Declared operation exists as a contract but its source/lifecycle adapter is not implemented. |
| 503 | Source/adapter unavailable or maintenance deferral. |

Long operations are stored before dispatch and expose a resumable operation record. UI disconnects do not erase outcome knowledge. A receipt names planned, attempted, completed, failed, and pending actions separately. Display partial outcomes honestly.

## 12. Contract acceptance cases

- Snapshot plus stream converges under concurrent updates, reconnect, duplicate delivery, and cursor expiry.
- Restart with the same durable journal resumes valid cursors; a replaced/reset journal cannot reuse old cursor identities and must require resync.
- A worker whose source disconnects becomes stale/unknown without automatic duplicate execution.
- Two projects with the same display task IDs cannot cross-target commands.
- Missing measurements render unknown rather than zero or successful completion.
- Per-control, section, project, and bulk reset remove keys and preserve history.
- An all-projects preview cannot silently include projects added later.
- Global changes invalidate stale reset previews; undo detects intervening edits.
- Missing global configuration offers authenticated recovery without losing project data.
- Project reset never reopens first-run setup.
- Root removal, traversal, symlink/junction escape, path-swap races, and external Git metadata pointers cannot expand browsing access.
- Duplicate imports converge on one identity; verified worktrees attach without per-project plugin installation.
- Doctor is read-only; unsupported repair/update operations never return simulated success without an explicit simulation label.
- Update/uninstall receipts survive the dashboard service restarting or stopping.

## 13. Starter subset and production gaps

The supplied source foundation implements the following domain behavior; use its README, tests, and actual server routes for invocation details. This table is deliberately narrower than the production contract above.

| Area | Starter foundation | Production gap |
| --- | --- | --- |
| Work/worker data | Bundled projects/workers plus registered unobserved directories. | Real OMP/pi-tasks observations, source authority, run correlation, and live usage attribution. |
| Required commands | `wbs`, `tree`, `why`, `next`, `workers`, `changes`, `doctor` through the typed application command service. | Registration and qualification inside an actual OMP installation. |
| Repair | `fix` accepts a dry-run request and explains missing adapters. | Executable supported repair plans and verified effects. |
| Settings | Allowlisted dotted keys, explicit override maps, effective values/provenance, revisions, reset previews, and undo. | Full production schemas, personal preference storage, external OMP settings adapters, and broader authorization. |
| Reset | Explicit captured scopes; removal of keys; revision checks; previous override snapshots. | Production audit/actor policy and qualified cross-process/cross-host maintenance. |
| Events | SQLite-backed journal/snapshot persistence and replay cursors in the starter domain. | Qualified source ingestion, bounded backpressure at scale, and production reconciliation. |
| Import | Local service-host root registration and read-only directory registration with canonical containment and identity rechecks. | Real remote-host connectors, verified repository/worktree inspection, and race-safe filesystem confinement. |
| Setup | Local owner setup/recovery routes and retained project records. | Full supported-platform global installer, remote pairing, and qualified missing-configuration recovery. |
| Lifecycle | Fixture status/plan/stage/apply simulation. | Release feed, signatures, real package changes, service management, migrations, durable updater recovery, and uninstall. |

The starter's local path checks are not a proof of resistance to a malicious concurrent filesystem mutation. Its repair/lifecycle responses are not evidence that repairs or updates happened on the host. A local fixture HTTP service is not an installed OMP extension. Preserve these distinctions in the UI and implementation report.

## References

- [WHATWG Server-Sent Events](https://html.spec.whatwg.org/multipage/server-sent-events.html): browser stream framing, reconnect, and last-event IDs. Durable replay above is Canopy's application contract.
- [MCP Streamable HTTP, 2026-07-28](https://modelcontextprotocol.io/specification/2026-07-28/basic/transports/streamable-http): optional MCP transport has its own versioned behavior; do not treat its SSE semantics as the browser API contract.
