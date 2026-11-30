# Product specification

**Working name:** CANOPY — an observable work breakdown for Oh My Pi.  
**Brief date:** 28 November 2026.  
**Delivery:** One globally installed OMP integration and a web dashboard shared by all tracked projects.  
**Package status:** Design and executable starter. See `STARTER-STATUS.md` for the actual implemented subset.

## 1. Product outcome

A user should install Canopy once, open the dashboard, choose where their projects live, and start tracking work without editing configuration files or installing anything inside each project. The main index answers “What is happening across my projects?” A project dashboard answers “What work is defined, what is complete, what is blocked, what are workers doing, and why?”

Canopy is an observation and supported-control layer. OMP remains the runtime authority. An attached task source such as Pi Tasks remains the authority for task contracts and evidence. Canopy stores normalized projections, project registrations, configuration, history, and action receipts. It never independently fabricates completion evidence.

## 2. Required scope

| Area | Required outcome |
| --- | --- |
| Installation | One global installation per OMP user/host; no project-local installation requirement |
| Onboarding | Guided initial setup; resume incomplete setup; recover missing/reset global configuration |
| Main index | A true portfolio dashboard with key observations and progress for every registered project |
| Project dashboard | Collapsible WBS, project summary, shared inspector, maps, readiness, workers, usage, history |
| Commands | All proposed WBS commands available contextually and through one command palette |
| Settings | Global defaults; project overrides; visible effective value and provenance |
| Restore | Per control, per section, and all inheritable settings in the current project |
| Administration | Doctor, repair previews, settings recovery, update management, uninstall |
| Reset | Explicit current/selected/all-project scope; clear overrides to current global defaults |
| Import | Browse the connected host's approved folders and register a project directory |
| Browse boundaries | One or more global base folders, enforced by the server |
| Updates | Notify in dashboard, review compatibility and impact, carry out supported updates there |
| Live data | A consistent portfolio and project view, replayable events, visible stale/offline states |

## 3. Global installation and first run

“Global” means one installation for the OMP user on the connected host. It does not imply root privileges, an unauthenticated machine-wide service, or a package in every repository. Several OMP sessions and projects attach to the same service. A later multi-host edition can register additional hosts explicitly; it is not necessary for the initial product.

The installer discovers the supported OMP installation, registers the extension/plugin once, initializes an application-owned state directory, starts or reuses the service, and opens the authenticated dashboard. A repeated install is idempotent. If Canopy is already present, the user sees Open dashboard or Repair installation rather than a second service.

### Setup journey

1. **Welcome and connection.** Explain that Canopy is globally installed. Display the actual host and OMP connection/capability state. If OMP is disconnected, allow dashboard setup to continue and show what remains unavailable.
2. **Project locations.** Add one or more approved base folders. Validate existence and access on the host. Do not default to browsing the entire filesystem. A manual absolute path is entered only in this trusted global configuration control.
3. **Import projects.** Browse inside those roots, inspect candidate metadata, choose a directory, and register it. Offer “Set up projects later.” Registration is not a claim that task data has been observed.
4. **Defaults.** Offer readable defaults for display, observation, and notifications. Advanced controls can wait until Settings.
5. **Ready.** Open the portfolio or newly imported project. List incomplete connection steps without obstructing the usable parts of the dashboard.

Store setup progress separately from project overrides. Distinguish `not-configured`, `in-progress`, `ready`, and `needs-attention` in the production model. A starter may use a smaller equivalent state set if it preserves these distinctions in behavior.

### Recovery rules

- Incomplete onboarding resumes at its next useful step.
- A missing or invalid global configuration opens recovery and retains project registrations/history wherever recoverable.
- Resetting global configuration requires an explicit operation and returns global setup to an incomplete state. The user can reconnect existing projects after reapproving roots.
- Resetting one or all projects' overrides leaves global setup complete.
- Having no projects is a valid configured state and shows “Import your first project,” not a broken setup screen.
- Having no usable base roots shows a clear Configure project locations action. It never silently expands access.

## 4. Portfolio dashboard

Every registered project remains visible until explicitly untracked. Show its display name, host/path, observation status, last observation time, focus or milestone when known, and an Open dashboard action. Do not drop projects because a session stopped or a directory disappeared.

Per-project observations:

- **Verified / defined leaf work**, with a labeled known-scope completion bar when a denominator exists.
- **Needs breakdown**, as an explicit count of unresolved scope containers or gaps.
- **Blocked work**, based on authoritative dependency/gate state.
- **Workers running**, with observation freshness.
- **Usage**, with a selected and consistent period; unknown usage remains unavailable.
- **Recent change**, using event time and an indication when data is last known.

Portfolio totals use the same normalized records as project dashboards. Show coverage such as “3 of 4 projects observed.” Sum additive values only across compatible periods and definitions. Do not average project percentages into a portfolio completion score. Avoid a single opaque “health” score.

Useful filters are search/name, active work, blocked work, needs breakdown, disconnected, and not yet observed. Preserve user-selected filters and sort order without hiding the total registered-project count. Large portfolios can offer a table and compact cards based on the same summary records.

## 5. Project workspace

The header includes breadcrumb/back to All projects, a project selector, the host/path, source freshness, and a compact summary. Preserve selected work item, expanded branches, current view, and filters independently for each project.

| View | Purpose |
| --- | --- |
| WBS | Browse and collapse the hierarchy; retain completed work; inspect completion reasons |
| Work map | Stable grouped tiles for defined leaf work, with unresolved scope shown separately |
| Readiness | Scope, prerequisites, evidence, and acceptance status in a readable matrix |
| Workers | Active and historical attempts, task association, runtime state, last activity, usage |
| Usage | Tokens, model/provider, cache observations and known cost basis without claiming subscription bills |
| History | Timestamped task/evidence/worker/configuration events; selected time-range changes and bounded replay |
| Settings | Project overrides with effective global defaults and restore controls |
| Administration | Project-scoped diagnostics, repair plan, settings reset; link to global lifecycle management |

Selecting an item in the tree, map, matrix, or event history selects the same stable item identity and inspector. A group click focuses or expands a subtree. Do not relocate all tiles on each event. Scope growth and accepted progress are separately visible in history.

The inspector shows the contract, completion prerequisites, evidence references, related worker attempts, dependencies, and relevant commands. It can explain a task with completed children that remains incomplete because its own acceptance gate or an undefined subtree remains open.

## 6. Tasks and workers

Tasks are durable work records; workers are runtime entities; an attempt relates a worker/session to a work item over time. A worker exit does not imply task acceptance. A retry creates an attempt, not a duplicate task. A running worker with no task mapping is “Unassigned,” not silently assigned to the selected item.

Show runtime controls only when the adapter advertises them and the user is permitted to invoke them. Pause, cancel, retry, or launch require typed supported operations, clear targets, and meaningful receipts. `/wbs next` is a recommendation/query of eligible work and does not launch a worker.

## 7. Configuration and administration

Global Settings owns defaults and host/service constraints. Project Settings owns explicit overrides only for eligible fields. Every inheritable control shows its effective value and source. Restore inheritance removes a key; it does not copy a current default. Details are in `05-SETTINGS-AND-ADMINISTRATION.md`.

Administration separates four operations with different effects:

1. **Diagnose:** Read-only inspection of integration, paths, configuration, compatibility, and index health.
2. **Repair:** A reviewed, scoped plan to reconnect/resync/rebuild derived state when supported.
3. **Reset project settings:** Clear selected override maps to current global defaults while preserving project data.
4. **Manage installation:** Update or uninstall the one global installation, with progress and recovery.

## 8. Importing existing projects

Use Import project from the portfolio and onboarding. The folder chooser identifies the OMP host, approved root, relative path, and current directory. It offers breadcrumbs, directories, permission/error states, and a select-folder preview. It does not upload the user's browser-local directory.

The preview distinguishes register new project, open already-tracked project, and associate a detected worktree with an existing project. Directory identity and source bindings remain stable through display-name changes. Root removal blocks further access but retains history and shows an unavailable-source state.

Import is registration plus safe discovery. Do not execute repository scripts, run package installers, evaluate project instructions, or change Git state. Until a valid source is observed, the project shows Not yet observed / Discovering and unavailable work/usage metrics.

## 9. Lifecycle experience

The ordinary experience after installation is entirely in the dashboard. Administration → Updates shows installed version/source, supported target, compatibility, changelog, last check, and an update action. An app-wide badge links there when an update is available. Checking may be automatic under a configurable policy; applying is a deliberate user action by default.

Updating is global. The impact preview explains whether the service can restart immediately and whether extension changes require an OMP session restart. Active sessions are deferred/drained or explicitly handled; the updater does not blindly terminate them. Backups, migrations, progress, reconnection, health checks and rollback have observable outcomes.

Uninstall removes Canopy's integration and service. Preserve project registrations, history, and settings by default for reinstall. Purging application-owned data is a separate explicit choice. Never delete tracked repositories, source task files, or evidence. If installation ownership prevents a dashboard operation, explain the specific permission/capability limitation and provide the exact supported fallback; a terminal is not the normal daily workflow.

## 10. Delivery priorities

**Required first release:** Global install and setup; persistent registry; portfolio/project WBS; bounded import; live snapshot/SSE; shared commands; settings inheritance and reset; doctor; update discovery/action through a supported lifecycle adapter; clean uninstall.

**Next:** Rich worker control where supported, readiness/usage/history refinement, dependency graph, milestone gate inspector, focused filters and exports.

**Later, when data supports them:** Code structure maps, explainable risk lenses, time estimates, 3D exploration, multi-host federation, and collaborative roles. These do not displace the operational WBS or the stated first-release requirements.
