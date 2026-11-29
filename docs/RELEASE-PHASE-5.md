# Canopy phase 5 lifecycle release

Version `0.5.0-phase.5` extends the dashboard lifecycle path.

## Included

- Owner-staged release candidates.
- Per-installation Ed25519 attestation keys and candidate verification.
- Package identity and required service-entrypoint checks.
- Required release entrypoints pass Node syntax health checks before activation.
- State and database backup before activation.
- Rollback receipts when activation loses a required release file.
- Active observation sessions defer update activation and return a retry-safe receipt.
- Retained-data uninstall.
- Separate explicit purge of the owner-bounded application asset directory.

## Limits

The provider does not implement an external signed feed, full restart health verification, active-session drain, remote transport or full state-data purge. It verifies syntax before activation and defers updates while observations are active. These remaining limits are not advertised as complete.
