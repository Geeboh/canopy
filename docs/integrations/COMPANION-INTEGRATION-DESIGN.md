# Shared companion integration design

**Status:** proposal for CANOPY. ROOTWEAVE is the first intended companion provider, not a required dependency. The [ROOTWEAVE handoff](ROOTWEAVE-HANDOFF.md) is the implementation brief; neither document claims that a companion runtime or released protocol exists.

## Who owns what

| Owner | Responsibility |
| --- | --- |
| CANOPY | Owner-managed companion registry, connection health and compatibility, generic navigation/widgets, read models, and diagnostics. Keep the existing OMP project model, install, and authorization boundaries. |
| Companion | Its own projects or domain data, feature implementation, operation validation, approvals, audit, execution and rollback. ROOTWEAVE alone owns storage, migration and host operations. |
| Shared contract | Wire schemas, permission vocabulary, compatibility fixtures and a conformance runner. No domain logic or shared internal imports. |

CANOPY discovers only explicitly registered providers. A compatible new capability can appear without a CANOPY source change if it uses an already supported presentation and action type. New presentation types, permissions or trust mechanisms require review on both sides.

## Contract and release

1. Propose the smallest shared contract that works for ROOTWEAVE and a second **fictional** provider. Advertise stable provider and capability IDs, protocol version/range, health, typed routes and inputs, required scopes, UI descriptor type, and event schema versions. Existing CANOPY source adapters stay independent.
2. Validate provider-supplied descriptors with strict size and version bounds. Key instances and event cursors by registered provider and installation. Treat unknown optional capabilities as unsupported; reject manifests with incompatible required fields. Never execute a descriptor, embed arbitrary markup, or let it grant authorization.
3. Choose one authoritative, versioned schema and fixture source in an ADR. Until then, use draft fixtures for testing, not a stable public API. [ROOTWEAVE draft contracts](https://github.com/Geeboh/rootweave/tree/7f8563083c72cd31aeee0e5a2f17c2298f20bb83/contracts) and its [shared contract strategy](https://github.com/Geeboh/rootweave/blob/7f8563083c72cd31aeee0e5a2f17c2298f20bb83/handoffs/SHARED-CONTRACT-STRATEGY.md) are inputs. Pin immutable releases and require producer and consumer conformance against the same fixtures. Do not fetch mutable branches at build time.
4. Use bounded health/capability caches with visible last-verified time. For provider events, accept ordered replay where supported; deduplicate by provider and event ID. On a gap, reacquire an authenticated authoritative snapshot before clearing the stale state. Do not count provider health or job activity as accepted CANOPY work evidence.

### Resolve before declaring v1

The current manifest schema does not accept `min_consumer_version` or advertise a snapshot path. The current event envelope does not accept `stream_id`. Its companion manifest also rejects unfamiliar presentation values before CANOPY can ignore a single optional feature. Resolve these in the shared ADR and test both sides with the same fixtures. Include three reconnect cases: replay on the same stream, sequence reset after provider restart, and replay-window loss requiring a snapshot. The example's `1.0.0` is illustrative.

## Rollout and verification

- **M0: Read-only.** Add a mock provider, owner registration, schema validation, health, a generic native status view and redacted diagnostics. Preserve the existing local/LAN policy; enforce registered origins server-side, with no arbitrary request destinations or implicit network discovery. Keep CANOPY fully usable when the provider is absent, disabled, stale or incompatible.
- **M1: Scoped actions.** Add typed non-destructive actions with explicit scopes, bounded input and audited outcomes. Provider operations remain provider-authorized. Do not share session cookies or credentials. Defer companion-owned embedded views until origin isolation, CSP, CSRF controls and short-lived scoped authorization are tested; provider UI can remain standalone meanwhile.
- **Later: ROOTWEAVE workflow.** Link to review, approval and execution in ROOTWEAVE. Any future CANOPY action that requests a mutation must preserve ROOTWEAVE's exact plan/revision, user authorization and audit trail. CANOPY cannot bypass a provider rejection or a separate host approval.

Acceptance: run without any companion; register and remove a mock; add a second compatible feature without editing CANOPY; isolate malformed or incompatible descriptors; report disconnection and stale data honestly; reject requests outside the registered origin or authorization; reconcile after a replay gap; and verify that no action is routed to another provider or project. Run existing CANOPY install, authorization, task evidence and event-replay regression gates separately. No live host migration is an acceptance step for this handoff.

See [CANOPY architecture](../02-ARCHITECTURE.md), [security and operations](../SECURITY-AND-OPERATIONS.md), and the [roadmap](../ROADMAP.md).
