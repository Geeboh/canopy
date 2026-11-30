# OMP source contract

Canopy treats each OMP session as a separate source observation.

## Qualified host facts

OMP 19.2.1 creates an `EventBus` per `AgentSession` when no bus is supplied. The SDK passes that bus while loading and binding extensions. Extension factories are rebound for child sessions, so an extension instance and its event subscriptions are session-bound. Canopy must not use `pi.events` as a global cross-session source.

The extension receives `ctx.sessionManager.getSessionId()`, `ctx.sessionManager.getBranch()`, `ctx.sessionManager.getUsageStatistics()`, `ctx.cwd`, and `ctx.agent`. These values identify the observation session, source branch, cumulative session usage, recorded workspace and runtime agent identity. Usage snapshots are cumulative. Canopy stores deltas per session and never sums the same cumulative snapshot twice.

The Pi Tasks state event is `pi-tasks:state`, version `1`, with reasons `session_start`, `session_tree`, and `task_mutation`. Its payload contains a snapshot of task state without the event journal. Canopy accepts this event only after validating the widget, version, payload bounds, task origins, hierarchy and evidence ownership.

## Canopy binding rules

A project binding contains the registered project identity, canonical directory identity, session identity and source generation. A state event with another session or another project binding is retained as an unbound observation and cannot update project work, evidence, workers or progress.

The source adapter maps stable task origins to Canopy IDs. Display labels such as `T1` and evidence labels such as `E1` are not identities. Missing or ambiguous origins fail closed. A task status of `done`, a child count, or worker activity never becomes accepted work without the source's current acceptance fact and its provenance.

Source time and receipt time are stored separately. A valid empty source snapshot is current with zero defined scope. No snapshot is unobserved. A disconnected or stale snapshot retains the last valid projection and reports its freshness state; it does not become a new empty projection.

## Primary references

- OMP v19.2.1 SDK source: `packages/coding-agent/src/sdk.ts`, `AgentSession` event-bus creation and extension binding.
- OMP v19.2.1 extension types: `packages/coding-agent/src/extensibility/extensions/types.ts`, `ReadonlySessionManager` and `ExtensionAgentIdentity`.
- Installed Pi Tasks 0.3.1: `dist/src/state-events.d.ts`, `dist/src/state-events.js`, and `dist/src/model.d.ts`.

These references qualify the adapter boundary. They do not claim that every task source is available in every OMP mode.
