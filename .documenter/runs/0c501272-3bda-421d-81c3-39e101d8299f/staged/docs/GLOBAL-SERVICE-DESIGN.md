# Global service implementation design

## Decision

Use a single Node service under the systemd user manager. Hold a kernel `flock` for the process lifetime. Keep the OMP bridge stable across service releases. Do not add a resident Canopy supervisor or a second domain state store.

The host reports a running systemd user manager, util-linux flock 2.39.3, Node 24.22.3 with the SQLite backup API, and a C compiler. These observations select the first supported target, Linux x64 with OMP 19.2.1. They are not installation test results.

## Data ownership

- `InstallationRecord` binds installation identity, version, asset and state paths, OMP executable and profile environment, stable bridge, and supervision.
- `OwnerAuth` stores only hashed, expiring pairing and session tokens outside release assets. Its cookie name survives service restarts.
- `BaseRoot` retains approved directory identity, revision and enabled state. A native Linux helper performs rooted reads with `openat2` rather than reopening unchecked paths.
- `CanopyApp` owns domain state and the SQLite snapshot/journal. HTTP and the OMP bridge dispatch the same command handlers.
- Fixture and live databases are distinct. Live mode does not initialize sample projects or expose simulation operations.

## Process and lifecycle boundaries

The installer and service each hold separate kernel locks. A private Unix control socket exposes typed status, owner pairing, command and shutdown operations. A stale socket can be removed only by the lock-owning service after an unavailable-socket probe and ownership check.

The bridge records the installation state directory instead of relying on the current shell's XDG or profile values. Installation mutations use the recorded OMP executable and environment. A service-only update must not replace the bridge silently.

Phase 5 adds a separate lifecycle systemd unit. It must not share the service unit's cgroup, because stopping the service would kill its updater. The runner holds a kernel lifecycle lock, persists stages before mutations, uses consistent SQLite backup, fsyncs pointer changes, and reconciles interrupted receipts. It never kills OMP sessions. Bridge ABI changes need explicit session deferral.

Auth revocations are not undone by database rollback. Root revisions must be rechecked on every async filesystem result. No retained handle may bypass root removal.

## Rejected design

A resident supervisor adds a permanent process, a second control protocol and duplicated release-pointer state. Standard systemd supervision plus a separate lifecycle runner supplies the required process lifetime with less application code. A service that updates itself is also rejected because its runner would die during restart.

## Verification boundaries

Use temporary `CANOPY_HOME` and OMP profile/config roots. Direct supervision tests exercise the same kernel lock without registering a unit. Isolated systemd tests use uniquely named temporary units and remove them afterward. No test targets the user's actual Canopy installation or tracked repositories.

Native filesystem, persistent session, concurrent launch, actual OMP discovery and live browser journeys are separate gates. Passing one does not imply the others passed.
