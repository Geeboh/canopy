# Canopy installation, onboarding, updates, and removal

Status: lifecycle implementation specification verified local installer and automatic fixed-private-IPv4 LAN setup. Official OMP documentation checked on 2026-11-30.

The starter includes global OMP installation path, loopback opt-out, automatic HTTPS LAN binding, authenticated pairing, and lifecycle update receipts. Remote host management and external signed feeds remain unsupported. Read starter README commands. Demo update remains labeled simulation.

## 1. Product promise

**Install once globally; manage normal operations in the dashboard.**

Canopy installs one shared service and one OMP integration for the chosen OS user/host. The portfolio lists known projects, and each project has its own dashboard and overrides. Importing a project registers it; it does not install another plugin or write a per-project extension configuration.

The dashboard owns first-run setup, recovery from missing/reset global settings, base-folder administration, project import, settings, diagnostics, supported repairs, update checks, update application, and uninstall requests. Terminal fallback is reserved for a concrete OS permission or host capability that the installed adapter cannot provide. Do not make ordinary setup, updates, or project imports depend on editing files manually.

## 2. Verified OMP behavior and command templates

Determine the installed OMP version, active profile, plugin provenance, and capabilities before selecting an installation adapter. The user's actual CLI and package manifest take precedence over assumptions drawn from current `main` documentation.

Verified discovery checks include:

```bash
omp --version
omp plugin --help
omp plugin list
```

The current official plugin manager documents npm/git installation, local linking, uninstall, doctor, and targeted upgrade. Local paths use the link flow. npm/git/link operations are user-scoped. Canopy's product installs globally for that user; it must not introduce a project-install path. [OMP plugin manager](https://github.com/can1357/oh-my-pi/blob/main/docs/plugin-manager-installer-plumbing.md).

The following are **OMP command syntax templates**, not instructions to install an unpublished package:

| Operation | Verified OMP form | Canopy adapter requirement |
| --- | --- | --- |
| Install a published npm package | `omp plugin install PACKAGE_SPEC` | Substitute the exact verified release spec from the approved manifest. |
| Link a development package | `omp plugin link ABSOLUTE_PACKAGE_DIRECTORY` | Use a trusted package with a valid manifest; this is development, not the release updater. |
| List installations | `omp plugin list` | Resolve the active profile and actual package identity. |
| Inspect plugin diagnostics | `omp plugin doctor` | Confirm supported flags through the installed help; do not invent machine-readable options. |
| Upgrade one npm/git plugin | `omp plugin upgrade PACKAGE_NAME` | Verify installed provenance and selected target; do not equate this with a complete transactional Canopy update. |
| Uninstall a plugin | `omp plugin uninstall PACKAGE_NAME` | Remove only the resolved Canopy integration, then verify service/integration cleanup. |

For an approved marketplace distribution, official CLI forms include `omp plugin install --scope user PLUGIN_ID`, `omp plugin uninstall --scope user PLUGIN_ID`, and `omp plugin upgrade --scope user PLUGIN_ID`, where `PLUGIN_ID` is the resolved `name@marketplace`. Marketplace install/uninstall/upgrade support documented CLI `--dry-run` forms; npm/git upgrade does not. A named marketplace upgrade can reinstall or downgrade to its catalog version, so inspect the actual target rather than assume a newer release. [OMP marketplace documentation](https://github.com/can1357/oh-my-pi/blob/main/docs/marketplace.md).

Enabled packages declare extension entries through `package.json` metadata such as `omp.extensions`. Official discovery paths and profile routing vary by installation. Do not hardcode `~/.omp` as the only data location or assume generic Pi paths are interchangeable. [OMP extension loading](https://github.com/can1357/oh-my-pi/blob/main/docs/extension-loading.md).

An OMP package-manager command is not the entire lifecycle transaction. Canopy must also manage its service registration, state, compatibility, pending sessions, and recovery receipts.

## 3. Release packaging requirements

A production release must contain:

- A valid OMP extension manifest and a tested compatibility declaration.
- The dashboard assets and service executable/build with explicit runtime/platform requirements.
- A machine-readable release manifest and authenticated integrity information.
- Versioned configuration/database schemas and forward migration logic.
- An install/update/uninstall adapter for supported hosts.
- A separate lifecycle runner or supervisor that survives the main service restarting.
- Reproducible health checks and a recovery procedure.
- Human-readable release notes, compatibility changes, and known limitations.

Keep application binaries separate from persistent state. The installation record captures package identity/provenance, host/user/profile, service registration, data/config/secret locations, version, and recovery receipt location. It must remain readable when the global settings file is missing.

The installer automatically selects the first current RFC1918 IPv4 interface in sorted order for a fresh normal install and `canopy install --lan`. `--bind-address PRIVATE_IPV4` pins selection. It generates and persists a self-signed certificate and private key under the owner-only state directory, validates the IP SAN and key match, and reuses valid managed identity material across repeated installs and restarts. Address changes or missing or invalid managed material rotate to a newly validated identity. Existing manual TLS remains supported with `--tls-cert ABSOLUTE_CERT --tls-key ABSOLUTE_KEY`, supplied together. Failed validation or service health preserves the prior installation record. If no private IPv4 or `openssl` exists, installation fails without exposing LAN.

Existing loopback installations stay loopback unless `canopy install --lan` or another LAN option is explicit. `canopy install --loopback` restores loopback HTTP without rotating owner authentication or deleting retained data. LAN uses Node's built-in HTTPS stack on the selected address only. The installer prefers user-systemd and automatically falls back to direct supervision when no running user manager exists. It never binds wildcard addresses, starts direct LAN HTTP, uses mDNS, a proxy, or an SSH tunnel. The installer prints one-use owner link, certificate SHA-256 fingerprint, and certificate path. Generated certificates are self-signed and require explicit trust in each remote browser. HTTPS encrypts traffic but does not make the certificate browser-trusted.
v0.5.16 and later releases recheck user-systemd readiness during registration and restoration. If rollback also fails, the installer reports the original error with a bounded rollback diagnostic instead of masking the primary failure.
When a newer compiled bootstrap finds a retained installation, it validates the current package identity and version, stages and attests that local release, verifies runtime syntax, updates the active release and bridge, and persists the record before starting the service. Existing application state, authentication, network configuration, and rollback data remain retained.


## 4. One-time installation experience

The release supplies a platform-appropriate bootstrap entry point.

The bootstrap performs:

1. Read-only discovery of OMP version/profile and required runtime availability.
2. Resolve the exact approved release and validate compatibility/integrity.
3. Determine user-global installation and data directories without overwriting unrelated state.
4. Back up any existing Canopy configuration/integration record.
5. Install the shared service, dashboard, and OMP integration through the appropriate supported adapter.
6. Start the service in restricted local/setup mode and verify its health.
7. Open or present the authenticated setup dashboard.
8. Persist an installation receipt with detected paths, versions, status, and recovery information.

Do not require an installation command for each project. Re-running installation is idempotent: it discovers the existing installation and opens its dashboard or proposes a defined repair/update, rather than creating duplicate services or plugin entries.

If the host cannot open a browser, show the local/LAN dashboard address and the supported pairing method. Keep the experience dashboard-led after the initial bootstrap.

## 5. First-run onboarding and recovery

Expose three server-owned states:

| State | Meaning | Dashboard behavior |
| --- | --- | --- |
| `not-configured` | No valid global configuration has been completed. | Show setup; retain any discovered existing data. |
| `ready` | Required setup is valid. | Open portfolio; surface optional missing sources separately. |
| `needs-attention` | Existing setup/data exists, but configuration or connectivity needs repair. | Open a clear recovery view with diagnostics and retained projects. |

Suggested first-run steps:

1. **Welcome and host:** identify the registered host, OMP version, integration status, and dashboard location.
2. **Source connections:** test supported adapters; explain unavailable capabilities without pretending they are connected.
3. **Base folders:** add one or more approved folders on the registered host. These are global browsing boundaries.
4. **Access preferences:** choose supported local/LAN access and required authentication through readable forms.
5. **First project:** import from an approved base folder or choose Skip.
6. **Finish:** persist configuration and open the portfolio.

Importing no project is valid. Empty portfolio and not-configured installation are different states. The first real project can be added later through the same folder browser.

### Missing or reset global configuration

Start the restricted recovery UI even if ordinary settings cannot be parsed. Use the stable installation record to locate retained state. Offer last-known-good configuration restore or reconfiguration, show which projects/history were found, and preserve them.

Never turn missing configuration into an unauthenticated server, change the service's network exposure, or reset the database. Keep authentication/secret recovery separate from ordinary preference reset; an installed trusted launcher/host adapter can issue a new restricted pairing flow when supported.

Restoring per-control, per-section, or all project inheritance is not first-run setup. It removes overrides and keeps project registration/history. Restoring ordinary global preference defaults also leaves setup complete. A separately named global setup/configuration reset disables root approvals and re-enters onboarding, with a scope preview/snapshot and retained work/history. Previously registered roots can be reapproved after canonical path and permission checks.

## 6. Dashboard Administration

Provide global Administration with project-specific drill-down:

| Section | User-facing actions |
| --- | --- |
| Health | Run Doctor, inspect findings, test connections. |
| Repairs | Preview supported fixes, apply a scoped plan, inspect receipts. |
| Settings recovery | Restore project inheritance, bulk reset project overrides, inspect/undo snapshots. |
| Updates | View current/target versions, check, read changes, preview, stage/apply, defer, inspect rollback. |
| Installation | Inspect host/profile/service status; request uninstall; export recovery information. |

Do not require users to memorize slash commands. Contextual UI buttons call the same typed operations. Proposed CLI fallbacks such as `canopy status`, `canopy doctor`, `canopy update`, or `canopy uninstall` should be documented only after their implementations exist, with exact supported options.

## 7. Update discovery and notifications

Global Main Settings provides a readable Updates form:

- Approved release channel/feed selected from supported choices.
- Check frequency and Check now.
- Notification preference and dismissed/snoozed release state.
- Current version, available version, last successful check, and last check outcome.
- Compatibility summary and whether the update affects service, extension, database, or optional adapters.

Default behavior is **notify, do not install unattended**. Automatic installation is a separate future opt-in policy with its own maintenance constraints; it is not implied by enabling checks. Offline checks show unavailable/stale feed information without treating project work as unhealthy.

The dashboard shows an update badge and an Administration Updates page. A failed check is not “up to date.” Do not promise an update exists without an authenticated applicable release record.

## 8. Trust and release selection

The updater accepts an approved channel and server-verified release ID. It does not accept an arbitrary browser URL, package expression, shell fragment, or executable path.

A release record must identify version, package identity/provenance, platform/architecture, runtime and OMP compatibility, API/schema compatibility, artifact sizes and digests, authenticated publisher/manifest identity, release notes, migration requirements, and rollback support. Verify the manifest/signature or equivalent authenticated attestation against configured trust roots; verify each artifact digest after download.

Hashes alone do not authenticate a publisher. Do not fabricate signing keys or a release feed in the starter. Trust-key/channel changes are global administration actions, not project overrides.

Restrict redirects and archive extraction to approved destinations. Reject path traversal, escaping symlinks, special files, mismatched package IDs, invalid signatures, and incompatible platforms before activation. Keep staged artifacts separate from the active installation.

## 9. Update preview and execution

The preview binds the actor, host, current installation revision/version, exact target release/digests, applicable configuration/schema revisions, migration plan, affected components, active sessions, disk requirements, and expiry. Save it under an opaque server-owned ID.

Show the user:

- Current and target versions.
- Changes and compatibility.
- Backup destination and available recovery path.
- Which components restart and whether active sessions must defer.
- Migration effect and rollback limits.
- Any blocked adapter/OS prerequisite.

Selecting **Update** executes this concrete plan. Avoid a second generic confirmation if the action and impact are already clear. Revalidate target identity, revisions, authorization, and capability immediately before dispatch.

Required lifecycle stages:

1. **Check:** resolve an applicable trusted release.
2. **Preflight:** verify compatibility, ownership, available disk, current health, active sessions, and recovery prerequisites.
3. **Snapshot:** persist consistent configuration/data backups plus the current integration/service records.
4. **Stage:** fetch and verify the exact artifact; install into a versioned staging location without altering the active installation.
5. **Prepare migration:** validate migration on a safe copy where practical and record the resulting schema/recovery plan.
6. **Defer/drain:** wait for the selected safe activation point; keep existing sessions visible.
7. **Activate:** atomically switch supported components through the adapter and restart only Canopy-owned service components as required.
8. **Migrate:** apply the prevalidated migration under a defined maintenance boundary; prevent mixed-version writers.
9. **Verify:** check service readiness, database consistency, adapter compatibility, API versions, and source reconciliation.
10. **Commit or recover:** commit the new installation if healthy; otherwise roll back under the recorded recovery policy.
11. **Receipt:** persist the outcome, actual versions/schema, affected sessions, migration/backup IDs, and remaining action.

Activation/migration order depends on the release's declared compatibility plan. The invariant is that incompatible old/new writers never access the same live state. Do not hardcode one order for every migration.

The runner must outlive the dashboard service it restarts. A browser disconnection does not cancel an accepted update unless an explicit supported cancellation stage permits it. Store status before each externally visible mutation so a restarted runner can determine whether to resume or recover.

## 10. Running OMP sessions

Use one of three honest outcomes:

- **Service-only update:** active OMP sessions continue if bridge/API compatibility is verified; reconnect and reconcile afterwards.
- **Deferred extension activation:** stage the new extension, let current sessions continue using their observed version, and activate on the next safe new session/restart.
- **Blocked maintenance:** the required transition is not safe while sessions are active; explain the reason and let the dashboard defer it.

Do not blindly terminate OMP sessions or workers. “Drain” means stop new Canopy-originated dispatch if configured and wait for relevant operations to reach a supported boundary; it does not force unrelated OMP work to finish or abandon it.

Official OMP documentation distinguishes refreshing discovered capabilities from loading/reloading extension modules. `/reload-plugins` is not a universal hot-upgrade mechanism; installed module changes may require a new session. Current loading documentation also states that source suspension does not unload/re-evaluate a module. The adapter must verify the actual host behavior and report old/new extension versions per session. [Marketplace refresh behavior](https://github.com/can1357/oh-my-pi/blob/main/docs/marketplace.md), [extension loading](https://github.com/can1357/oh-my-pi/blob/main/docs/extension-loading.md).

## 11. Rollback and interrupted updates

Do not promise rollback solely because the old binary is still present. A schema migration can make the old binary unable to read the new database.

Before execution, classify the update as compatible rollback, backup restore required, or unsupported rollback. A normal update must not proceed without its advertised recovery prerequisites. Restore backups only under a clear maintenance boundary; do not silently discard writes accepted after the backup.

If verification fails before resuming normal writes, restore the previous installation/state as defined by the release plan. If new writes have already occurred, stop and produce a concrete reconciliation/recovery plan rather than claiming an automatic lossless downgrade.

The UI exposes failed/deferred/rolled-back outcomes and downloadable receipts. The recovery runner can operate from the stable installation record even when the main dashboard cannot start. Terminal fallback is exceptional when required OS privileges are unavailable to the installed adapter.

## 12. Uninstall without losing project history

The primary path is **Administration → Installation → Uninstall Canopy**.

Preview the resolved global installation, integration, service registrations, active sessions, retained data paths, and credential revocations. Uninstall removes only Canopy-owned integration/service registrations and installed application artifacts for that installation.

Default retained data includes projects, settings snapshots, WBS history, evidence references, runs, exports, and recovery receipts. Do not delete the user's repositories, worktrees, source task files, or global OMP installation. Do not remove another project/user's shared package cache blindly.

Before stopping the service, persist the uninstall receipt and provide a final status/retained-data location. Use the lifecycle runner to complete removal after the dashboard shuts down. Reinstall detects retained state and offers to resume it.

An explicit **Purge retained Canopy data** is a separate operation with an exact path/scope preview. It is not preselected in uninstall and never includes source repositories. Revoked credentials must remain revoked even if unrelated historical snapshots are later restored.

If the installed host adapter cannot uninstall due to OS privileges, the dashboard provides the observed reason and a minimal verified fallback for that installation. It must not expose a generic privileged shell endpoint.

## 13. Demo and starter honesty

In fixture/demo mode:

- Update availability may be sample data only when labeled Simulation.
- Applying an update may demonstrate operation states but must state that no package/service is changed.
- Import previews must not claim access to real remote directories unless the actual adapter supplies it.
- Doctor must identify fixture checks separately from observed host diagnostics.
- Unimplemented lifecycle controls return unavailable capability or an explicit simulation result.
- A running local server is not a globally installed OMP plugin.

Keep the root package's implemented/planned matrix synchronized with code and tests. Do not relabel roadmap items as implemented because their UI controls exist.

## 14. Lifecycle acceptance gates

- One global installation serves multiple imported projects without project-local installation writes.
- Re-running installation does not duplicate services or extension registration.
- Fresh setup, Skip import, missing global configuration, invalid configuration, and global reset all have usable dashboard flows.
- Project override reset never restarts onboarding or loses project history.
- Update checks can be configured and generate truthful notifications; no unattended installation occurs by default.
- Wrong publisher, digest, package ID, platform, or compatibility stops before activation.
- Update preview cannot be retargeted from the browser or applied after incompatible revision changes.
- Active sessions are deferred/drained under supported behavior, never blindly killed.
- Fault injection at each durable update stage yields a recoverable receipt and consistent state.
- Database rollback behavior is verified with the actual migration; post-backup writes are never silently discarded.
- Dashboard-requested uninstall preserves work/history and leaves a receipt after the service exits.
- Explicit purge cannot escape the recorded Canopy state roots or touch source repositories.
- Fixtures cannot execute real update/uninstall operations while labeled as demos.

## Primary source notes

These official pages informed the host adapter requirements; they are not evidence of a tested Canopy integration. Recheck the installed host before implementation because upstream `main` changes.

1. [OMP CLI reference](https://github.com/can1357/oh-my-pi/blob/main/docs/cli-reference.md): version/help, plugin management, extension flags.
2. [OMP plugin manager and installer](https://github.com/can1357/oh-my-pi/blob/main/docs/plugin-manager-installer-plumbing.md): npm/git/link provenance, user scope, manifests, runtime state, manager behavior.
3. [OMP marketplace](https://github.com/can1357/oh-my-pi/blob/main/docs/marketplace.md): marketplace syntax, dry-run limits, scope and refresh behavior.
4. [OMP extension loading](https://github.com/can1357/oh-my-pi/blob/main/docs/extension-loading.md): discovery, manifests, profiles, and live source behavior.

