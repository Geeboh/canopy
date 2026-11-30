# Phase 1 global service prerelease

Version `0.2.0-phase.1` is a development milestone, not the final Canopy release.

## Delivered

- One Linux user-global service with kernel locking and user-systemd supervision.
- Stable OMP bridge and `/wbs` registration in the selected profile.
- Idempotent installation and repair of a disabled bridge, including legacy `PI_PROFILE` selection.
- Stable dashboard origin and persistent, hashed owner sessions across restart.
- Short-lived, single-use pairing and session revocation during existing SSE streams.
- Live mode without sample work or invented observations.
- Dashboard root approval, bounded host browsing and project import without project-local writes.
- Native `openat2` confinement, alias handling, root-revision checks, bounded reads, cancellation and backpressure.

## Verification

Strict compiler/build and relocated package smoke passed. Thirty-two targeted filesystem, authentication, application and HTTP tests passed. Both actual OMP integration cases passed under direct and systemd supervision, including repeated starts, disabled-bridge repair and restart authorization. Chromium passed the actual live onboarding/import/reload journey.

Independent review findings were fixed before publication. Only temporary homes, profiles, projects and uniquely named service units were mutated. OMP integration used command discovery, not inference prompts.

## Run

The compiled archive requires Node 24+, the supported Linux x64 host capabilities, OMP 19.2.1 and a running systemd user manager. After extraction:

```sh
node starter/src/cli.js install
```

This is the one global installation operation. Subsequent setup and import use its authenticated dashboard. Source builds and isolated test commands are documented in the repository README.

## Remaining work

Phases 2 through 6 remain required. Authoritative task/worker ingestion, complete project views, metadata scanning, full configuration/repair flows, signed updates, rollback, dashboard uninstall and final release qualification are not claimed here.

This archive is unsigned. Its SHA-256 hashes detect content changes but do not authenticate a publisher. It is not an eligible production update artifact. Dashboard lifecycle operations remain explicitly unavailable rather than simulated in live mode.
