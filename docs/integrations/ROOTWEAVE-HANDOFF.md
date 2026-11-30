# CANOPY CODEX HANDOFF — generic companion integration system

**Independent task.** Work in CANOPY repository, NOT ROOTWEAVE. Implement a generic optional companion-app integration foundation for ROOTWEAVE and other standalone applications, minimizing maintenance and avoiding cross-repo internal imports. CANOPY must work without companions.

## Design target
- Companion publishes service ID, contract version/range, capability manifest, OpenAPI, allowed embedded UI module metadata, event stream, health, actions with scopes.
- CANOPY hosts a generic integration registry, discovery via explicit configured URLs/local registration, compatibility and health check, dynamically generated navigation, contextual actions, status widgets, event subscriptions and diagnostics.
- For complex tools (ROOTWEAVE migration planner and Storage Forge) embed companion-owned UI, with short-lived scoped access and origin/CSP/CSRF protections; for basic status/metrics use native generic CANOPY widgets derived from descriptors. No duplicated ROOTWEAVE business logic.
- Dynamic capabilities appear without CANOPY source changes **when they conform to an existing presentation/action protocol**. Entirely new UI protocols/security mechanisms require deliberate CANOPY compatibility update.
- Contract is technology-neutral, separately versioned small package with JSON Schema/OpenAPI and fixtures; no shared ORM or frontend framework requirement. Avoid premature broad ecosystem abstractions not exercised by mock companion.

## Deliverables
1. Architecture review of CANOPY current auth, navigation, settings, API and dashboard. Preserve existing behaviour and install settings. ADR for contract/versioning/UI embedding/auth.
2. `companion-contract` package or directory with schemas and golden fixtures matching ROOTWEAVE `contracts/`; avoid copying unversioned files ad hoc. CI compatibility tests and generated typed clients where useful. Choose single authoritative contract source (small independent repo recommended) and pin released versions.
3. Integration registry with admin enable/disable, configured endpoints, base restrictions and SSRF prevention (block arbitrary private/loopback endpoint use unless explicitly allowed and authorized), health and secrets handling.
4. Manifest validator, version negotiation, dynamic sidebar/feature pages, actions filtered by scopes, error isolation and graceful degraded status.
5. Event stream with IDs, reconnect/backoff, resync after missed events; no assumption the browser can reach companion directly.
6. Secure embeddable UI support via same-origin proxy or sandboxed iframe, authenticated scoped sessions, CSP `frame-ancestors`/origin restrictions, strict postMessage schema, theme negotiation, no persistent credentials in URLs.
7. Mock ROOTWEAVE service with features Projects, Migration Planner, Storage Advisor, Storage Forge, Approvals, Diagnostics; ensure changing the mock manifest adds supported new navigation without CANOPY code edit.
8. Admin doctor, integration logs, compatibility diagnostics, human documentation, upgrade/rollback and a no-companion path.
9. Contract tests in CI and negative tests for invalid schema, stale version, denied scope, malicious URL, forged events, unreachable service, expired token, hostile embedded origin, duplicate service IDs.

## Domain scope for ROOTWEAVE
Root scanning, project identities, interactive source→dest tree, rename/exclude/defer, per-project GitHub rename approval, storage targets, advisor/forge, build/cache allocations, migration journal, cleanup quarantine, active sessions, rootfs remediation, doctor/ZIP diagnostics. CANOPY **presents** these; ROOTWEAVE **owns and executes** them.

## Acceptance
- CANOPY completely works without ROOTWEAVE.
- Mock companion can add a compatible feature to the manifest with no CANOPY code change; invalid manifests cannot crash host.
- Rootweave UI module displays securely and its mutation requests are independently authorized by ROOTWEAVE.
- Safe disconnection/reconnect and idempotent event replay; version mismatch is surfaced.
- Independent CI contract tests, documentation, and feature-gated rollout.

## First prompt to current CANOPY agent
'Inspect the current CANOPY codebase and architecture. In a new scoped branch, implement M0/M1 of the generic companion integration contract described in this handoff. Do not implement ROOTWEAVE. Produce ADR, shared schema package strategy, mock companion, manifest validation, registration UI, feature navigation and tests. Preserve current running sessions and unrelated work; no direct production migration. Report contract version and proposed integration test commands for ROOTWEAVE.'
