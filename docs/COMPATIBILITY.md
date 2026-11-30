# Canopy integration compatibility

## Observed compatibility

The host reports OMP **19.3.0**, Node **24.22.3**, and installed Pi Tasks **0.3.1**. Canopy's supported installer versions for this milestone are OMP 19.2.1 and 19.3.0; the current host is 19.3.0. The executable is `/root/.local/bin/omp`; current plugin source is npm and `pi-tasks` resolves to 0.3.1. Canopy is not installed in the user's profile.

| Integration | Verified contract | Qualification |
| --- | --- | --- |
| OMP extension | Default factory, `registerCommand`, session hooks, lifecycle hooks, message hooks and event bus surface verified against 19.2.1 source contract and 19.3.0 installed runtime | live bridge forwards Pi Tasks snapshots, agent lifecycle observations and assistant message usage to registered projects |
| OMP events | `session_start`, `session_tree`, `session_before_compact`, `session_shutdown`, `agent_start`, `agent_end`, `turn_start`, `turn_end`, `message_start`, `message_update`, `message_end`, `tool_call`, `tool_result` | `agent_start` reports `running`; `agent_end` reports `idle` or `aborted` only when payload proves an error; `message_end` reports only verified assistant `usage.input` and `usage.output` |
| Session identity | `ctx.cwd`, `ctx.sessionManager.getSessionId()`, `getBranch()` | Worker and usage receipt IDs derive from registered project and session identity; task IDs remain branch-local |
| Usage | Assistant `message_end.message.usage.input` and `.output` are per-completed-message token counts; `getUsageStatistics()` remains cumulative session usage; `getContextUsage()` measures context occupancy | Live bridge stores stable per-message token receipts with null cost/currency and partial coverage. It does not sum cumulative snapshots or equate occupancy with spending |
| Pi Tasks storage | Append-only `pi-tasks:event` custom entries in the current session branch | External observer never edits session files |
| Pi Tasks snapshots | `pi.events.on('pi-tasks:state', handler)` receives a cloned state without raw event history | Read-only observation; source remains acceptance authority |
| Pi Tasks identity | Task and step IDs are branch-local; no project ID or global revision counter | Canopy must qualify IDs and derive its own observation revision |
| Pi Tasks mutation | Registered `task_update`, `task_evidence`, `task_complete` tools enforce source gates | No public direct mutation API; Canopy does not manufacture acceptance |
| Worker controls | No Pi Tasks cross-worker orchestration contract | Runtime worker observation is read-only lifecycle data; cross-worker control remains unsupported |
| Plugin loading | `omp.extensions` and compatible `pi.extensions`; imported modules remain loaded for the session | New bridge modules require a new session unless a verified API says otherwise |
| Plugin link | `omp plugin link ABSOLUTE_DIRECTORY` is a user-profile local development link | Must be labeled controlled-link provenance, never npm or marketplace installation |
| Plugin install | Exact npm spec uses `omp plugin install PACKAGE@VERSION` | `upgrade` selects latest and is not an exact-version activation API |
| Plugin uninstall | `omp plugin uninstall PACKAGE_NAME` removes the selected integration | Must verify recorded package identity before removal |
| Local supervisor | Running user-systemd and util-linux `flock` 2.39.3 | Isolated systemd/direct installs, repeated starts, bridge repair and stable-origin restarts pass |
| SQLite backup | Node 24 `node:sqlite` exports `backup` as a function | Consistent backup and rollback tests pending |
| Browser tooling | Headless Chromium runs the actual live onboarding/import journey | One functional journey passes; full responsive/accessibility gates remain |

`starter/integration/global.test.mjs` uses temporary homes and OMP profiles. It exercises both `OMP_PROFILE` and legacy `PI_PROFILE`, disables and repairs the bridge, then verifies actual command discovery. An explicit synthetic startup credential permits RPC initialization; no inference prompt is sent. The production user profile is not modified by this test.

## Source provenance limits

Pi Tasks 0.3.1 release notes record OMP dogfood through 18.14.1. The installed task plugin successfully ran under the current OMP 19.3.0 integration profile, but upstream Pi Tasks provenance remains separate from the installed runtime.

The installed Pi Tasks build differs from the upstream tag in one inspected constant. Installed `dist/src/semantic-assessment.js` sets `MAX_OMP_CONTEXT_BYTES` to 8,388,608; upstream v0.3.1 source uses 1,048,576. The installed build is runtime authority. Do not assert byte-for-byte upstream provenance.

Task snapshots are observations, not evidence that work passed. Preserve acceptance criteria, evidence quality, failed-evidence supersession, blocked state, and source freshness independently. Pi Tasks has no project export or shared cross-session ledger. Canopy must not conflate separate `T1` records.

## Safe integration tests

Use a temporary fixture cwd, isolated OMP profile and explicit session directory. OMP profiles isolate agent/plugin state, not every external discovery source or project-local configuration. Disable automatic extension discovery and load explicit extensions for contract smoke tests. Do not run package operations against the user's actual profile or mutate tracked repositories.

## Primary references

- [OMP 19.2.1 extension guide](https://github.com/can1357/oh-my-pi/blob/v19.2.1/docs/extensions.md).
- [OMP 19.2.1 shared events](https://github.com/can1357/oh-my-pi/blob/v19.2.1/packages/coding-agent/src/extensibility/shared-events.ts).
- [OMP 19.2.1 extension types](https://github.com/can1357/oh-my-pi/blob/v19.2.1/packages/coding-agent/src/extensibility/extensions/types.ts).
- [OMP 19.2.1 plugin installer](https://github.com/can1357/oh-my-pi/blob/v19.2.1/docs/plugin-manager-installer-plumbing.md).
- [OMP 19.2.1 profiles](https://github.com/can1357/oh-my-pi/blob/v19.2.1/docs/config-usage.md).
- [Pi Tasks 0.3.1 tools](https://github.com/nczz/pi-tasks/blob/v0.3.1/src/tools.ts).
- [Pi Tasks 0.3.1 reducer](https://github.com/nczz/pi-tasks/blob/v0.3.1/src/reducer.ts).
- Installed `/root/.omp/plugins/node_modules/pi-tasks/package.json`, `dist/index.d.ts`, `dist/src/store.js`, `dist/src/tools.js`, and `dist/src/reducer.js`.
