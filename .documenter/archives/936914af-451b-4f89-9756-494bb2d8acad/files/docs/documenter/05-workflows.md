# Workflows

These workflows describe the current source-backed paths. Normal setup and lifecycle management are global operations, not project-local commands.

## Register a project

1. Open the owner dashboard.
2. Approve a host folder in Setup.
3. Browse within the approved boundary.
4. Preview the import.
5. Register the project.
6. Complete setup or skip import when the source is not ready.

The server revalidates approved roots and the import path. Registration stores project identity and source binding; it does not write project configuration.

## Observe OMP work

1. Start an OMP session in a registered project directory.
2. The extension subscribes to `pi-tasks:state`.
3. The source adapter validates task identity, hierarchy, evidence, acceptance facts, bounds, and freshness.
4. The service stores the observation and updates the project projection.
5. The dashboard renders current or stale state without turning unknown into zero.

A disconnected or stale source retains its last valid projection and reports freshness. Worker activity does not approve work.

## Use `/wbs`

| Command | Result |
| --- | --- |
| `/wbs` | Opens the dashboard at the current project or portfolio. |
| `/wbs tree <id>` | Shows a project-qualified subtree. |
| `/wbs why <id>` | Explains incomplete or complete conditions. |
| `/wbs next` | Shows eligible work and reasons. |
| `/wbs workers` | Shows worker information when available. |
| `/wbs changes` | Shows changes from a selected baseline. |
| `/wbs doctor` | Shows diagnostics. |
| `/wbs fix --dry-run` | Previews supported repair actions without applying them. |

## Update or uninstall

Use Administration for the global lifecycle. The update flow plans, stages, backs up, activates, verifies restart health, and records a receipt. A failed start returns through rollback. Uninstall preserves application state and project history by default. Purge is separate and bounded to application assets. Active observation sessions defer update application.

## Source evidence

`starter/src/commands.ts`, `starter/src/extension.ts`, `starter/src/source-runtime.ts`, `starter/src/imports.ts`, `starter/src/server.ts`, `starter/src/installation.ts`, `starter/src/lifecycle-runner.ts`, and `docs/06-COMMAND-CATALOG.md`.
