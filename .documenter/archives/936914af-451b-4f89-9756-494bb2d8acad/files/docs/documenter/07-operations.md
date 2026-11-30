# Operations

Canopy is a user-global local service. The service and its persistent state are separate from the compiled release. Normal operations are dashboard-led after bootstrap.

## Supervision

Systemd mode requires a running systemd user manager. The generated unit uses an owner-only environment, `Restart=on-failure`, a service lock, a two-second restart delay, and `UMask=0077`. Direct mode is for isolated development and writes a service log under the selected state directory.

## State locations

| Item | Default | Isolated override |
| --- | --- | --- |
| State | `$XDG_STATE_HOME/canopy` or `~/.local/state/canopy` | `$CANOPY_HOME/state` or `CANOPY_STATE_DIR` for state |
| Application assets | `$XDG_DATA_HOME/canopy` or `~/.local/share/canopy` | `$CANOPY_HOME/app` |
| Systemd unit | `$XDG_CONFIG_HOME/systemd/user/canopy.service` or `~/.config/systemd/user/canopy.service` | `<CANOPY_HOME>/config/systemd/user/canopy-qa-<hash>.service` |
| Control socket | `<state>/control.sock` | Same pattern under isolated state |

Paths must be absolute, contain no control characters, and keep the Unix socket below the Linux path limit enforced by the implementation.

## Update transaction

The lifecycle provider accepts verified local release candidates. It records a prepared operation, backs up installation state and bridge data, activates the candidate, writes a pending-health receipt, and dispatches a detached runner. The runner verifies the restarted service identity, version, origin, and process identity. It commits on success or restores the backup and records rollback on failure. Startup recovery resumes a matching activated operation. Stale runners cannot overwrite newer operation ownership.

## Uninstall and purge

Uninstall disables the OMP bridge, stops the service, and retains application data and history. Purge removes only the owner-bounded application asset directory and retains state. The UI and receipts distinguish retained data from purged assets.

## Recovery checks

Inspect the dashboard lifecycle status, installation record, lifecycle operation record, backup directory, service log, and systemd status. Preserve these artifacts while diagnosing. A service restart is not proof of a committed update; use the recorded receipt and health checks.

## Source evidence

`starter/src/installation.ts`, `starter/src/lifecycle-runner.ts`, `starter/src/service-main.ts`, `starter/src/installation-paths.ts`, `starter/src/control-client.ts`, `docs/LIFECYCLE.md`, and `docs/SECURITY-AND-OPERATIONS.md`.
