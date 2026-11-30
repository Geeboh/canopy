# Canopy documentation

This library documents the current Canopy repository for OMP users and maintainers. Canopy is a user-global work breakdown dashboard with one local service and one OMP extension. The package metadata identifies version 0.5.11.

## Start here

- [Overview](01-overview.md) explains supported modes and boundaries.
- [Setup](02-setup.md) gives build, install, and first-open procedures.
- [Architecture](04-architecture.md) traces the extension, service, dashboard, and persistence path.
- [Workflows](05-workflows.md) covers project import, observation, settings, lifecycle, and recovery.
- [Operations](07-operations.md) covers supervision, updates, rollback, uninstall, and retained data.
- [Security](08-security.md) covers authentication, loopback boundaries, filesystem confinement, and package binding.
- [Testing](10-testing.md) lists checks and their actual scope.
- [Packaging reference](06-reference/packaging.md) records package metadata, CLI actions, and environment paths.

## Evidence and limits

Current source review found documentation conflicts and unresolved behavior. [Unknowns](unknowns.md) keeps those facts visible. [Coverage](coverage.md) separates inventoried, reviewed, documented, and evidence-current counts. [Evidence](evidence.md) explains the source snapshot and verification labels.

Existing project documents under `docs/` remain the product and acceptance contracts. This library is a maintained reader guide; it does not replace those contracts.
