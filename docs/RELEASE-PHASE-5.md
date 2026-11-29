# Canopy phase 5 lifecycle release

Version `0.5.5-phase.5` extends the dashboard lifecycle path.

## Included

- Owner-staged release candidates.
- Per-installation Ed25519 attestation keys and candidate verification.
- Package identity and required service-entrypoint checks.
- Required release entrypoints pass Node syntax checks before activation.
- The activated service restarts through a detached lifecycle runner and reports exact installation, release, loopback-origin and process identity before commit.
- State, database, bridge and service-unit recovery material is retained before activation.
- Failed restart health produces a durable rollback receipt; failed recovery remains explicit.
- Active observation sessions defer update activation and return a retry-safe receipt.
- Retained-data uninstall.
- Separate explicit purge of the owner-bounded application asset directory.

## Limits

The provider does not implement an external signed feed, active-session drain, remote transport, long-term daemon health, OMP extension reload compatibility or full state-data purge. It verifies local restart readiness and exact service identity/version, defers updates while observations are active, and keeps recovery material. These remaining limits are not advertised as complete.
