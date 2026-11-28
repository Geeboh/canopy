# Canopy phase 5 lifecycle release

Version `0.5.0-phase.5` extends the dashboard lifecycle path.

## Included

- Owner-staged release candidates.
- Per-installation Ed25519 attestation keys and candidate verification.
- Package identity and required service-entrypoint checks.
- Reviewed update staging and activation.
- State and database backup before activation.
- Rollback receipts when activation loses a required release file.
- Retained-data uninstall.
- Separate explicit purge of the owner-bounded application asset directory.

## Limits

The provider does not implement an external signed feed, health-gated restart verification, active-session drain/defer, remote transport or full state-data purge. Those remain outside this milestone and are not advertised as complete.
