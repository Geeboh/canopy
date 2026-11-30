# CANOPY roadmap

## After the first complete release

### Savings panel

Add a dashboard panel for measured savings across the local OMP installation and selected projects.

The panel should report:

- Cost savings.
- Token savings.
- Request and latency savings where a source provides them.
- Cache hit and miss rates.
- Time range, source, units, currency and coverage for every number.
- Unknown or unavailable values without converting them to zero.

Use the Tersio dashboard as an interaction reference, not as an authority for Canopy data or accounting semantics.

Supported sources should include, but not be limited to:

- RTK.
- Headroom.
- Codegraph.
- Caveman.
- Ponytail.
- Local cache.
- Remote cache.

The panel must keep source-specific observations separate, deduplicate shared receipts, and show whether a value is measured, imported, or estimated. It must not claim monetary savings without an explicit rate and period basis. Source adapters must use the same authenticated application services as the rest of Canopy.

This item is intentionally outside the first complete release acceptance gate.

### Optional companion integrations

Use the [shared companion design](integrations/COMPANION-INTEGRATION-DESIGN.md) and [ROOTWEAVE handoff](integrations/ROOTWEAVE-HANDOFF.md) for the proposed first integration. CANOPY remains standalone; start with an isolated mock and read-only acceptance.
