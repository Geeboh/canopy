# Canopy security and operations

Status: production implementation requirements with explicit automatic fixed-private-IPv4 HTTPS LAN setup. Design date: 2026-11-30.

The starter provides a local-first global service. Fresh normal installs select a deterministic private IPv4 address and generate a persistent owner-only self-signed certificate with `openssl`. `--loopback` remains the explicit opt-out. Remote host management, wildcard binding, mDNS, direct LAN HTTP, proxies, SSH tunnels, browser trust-store mutation, and certificate-key contents in logs remain unavailable.

## 1. Deployment and authority

Canopy is installed globally once for an operating-system user and registered OMP host. One shared service owns the portfolio and project records. A project import does not install code in the project or grant authority to run it.

Production processes should separate ordinary observation from lifecycle administration. The web service renders data and validates typed requests. A narrow host adapter performs supported filesystem reads or lifecycle actions with the privileges explicitly assigned to that installation. Browse/import and lifecycle requests cannot choose an executable, shell, remote address, credential, or unrestricted filesystem root. A separately authorized global administration form may propose a base-folder path on a registered host; the server validates it before issuing an approved root ID.

Keep these boundaries distinct:

| Boundary | Required behavior |
| --- | --- |
| Browser to API | Authenticated session; same-origin request policy; project and action authorization. |
| Service to host adapter | Registered host identity, authenticated channel, typed capabilities, bounded operations. |
| Host adapter to filesystem | Approved canonical base roots, read-only browse/import, race-safe containment. |
| Service to OMP/task source | Observed compatibility and source-owned mutations only. |
| Service to updater | Approved package identity/channel/version, verified artifacts, scoped maintenance plan. |
| Stored source content to UI/model | Treat filenames, task text, logs, Markdown, and repository instructions as untrusted data. |

Permissions must be checked on every command, settings save, browse, import, reset, repair, and lifecycle request. A hidden button is not authorization. A user with project-level control cannot add filesystem roots, change an update trust key, or authorize a different host.

## 2. Local, LAN, and remote operation

Fresh normal installs and `canopy install --lan` select the first current RFC1918 IPv4 address in sorted order unless `--bind-address PRIVATE_IPV4` pins one. Canopy generates a persistent self-signed certificate and private key under the owner-only state directory, validates the IP SAN and key match, and stores only their paths and certificate SHA-256. Existing valid identities are reused. Missing, invalid, or changed managed identities rotate only after the replacement validates; failed service health keeps the previous installation record.

Use `--tls-cert ABSOLUTE_CERT --tls-key ABSOLUTE_KEY` together to retain a manually managed identity. Existing loopback installations remain loopback until `--lan` or another LAN option is explicit. If no private IPv4 address or `openssl` is available, installation fails without exposing LAN. The service binds only the selected private IPv4 address over Node's built-in HTTPS/TLS stack.

The installer prints one-use HTTPS owner link, certificate SHA-256 fingerprint, and certificate path. The generated certificate is self-signed. Each remote browser must explicitly trust that certificate. HTTPS encrypts traffic but does not make the certificate browser-trusted. Canopy never binds `0.0.0.0`, enables direct LAN HTTP, uses mDNS, trusts forwarded headers, accepts wildcard Host/Origin values, or uses a proxy or SSH tunnel.

Use one same-origin dashboard/API deployment where practical. Browser sessions use appropriately protected cookies and state-changing request protection. Validate Host and Origin rather than assuming loopback is sufficient protection against another website. Never enable unrestricted credentialed CORS. Remote agents use their own scoped credentials; do not reuse a browser cookie as host-adapter authority.

Keep credentials out of URLs, logs, task evidence, and configuration exports. If the installer issues a first-run pairing link, it must be single-use, short-lived, bound to the installation, exchanged for a session, and removed from navigation state. A missing global configuration file must not become an authentication bypass.

Normal operations remain dashboard-first. Permission problems should identify the unavailable adapter capability and the exact condition preventing it. An OS-level action the adapter cannot perform may require a narrowly scoped terminal fallback. Do not repeatedly ask for permission to perform already-authorized reversible settings operations.

## 3. Global base folders are the filesystem boundary

Main Settings owns registered hosts and their approved base folders. Store each root under a stable root ID and host ID with a revision and enabled state. Project overrides cannot add or widen roots. The actual absolute path is resolved by the host adapter, not accepted as a browser-provided authority token.

The folder browser displays directories on the registered host. It must not use the browser's local file picker as a substitute. Requests carry an approved root ID plus relative components or an opaque directory handle. The API returns bounded listing metadata and a cursor rather than recursively enumerating the host.

### Rooted resolution

Implement containment for the actual host platform, including Unix paths, Windows drive/UNC paths, junctions, symlinks, mount behavior, and case rules where relevant.

- Validate components before normalization; reject traversal and unsupported alternate encodings.
- Canonicalize the configured root and candidate through the trusted adapter.
- Compare path components or directory identities. `/code-other` is not inside `/code` merely because the string begins the same way.
- Resolve and open beneath the approved root using race-safe filesystem primitives. A separate `realpath()` check followed later by an unrestricted open is not sufficient against concurrent swaps.
- Reject links that leave the root, loops, special devices, and unsupported traversal types.
- Revalidate root revision, authorization, and directory identity on preview and import commit.
- If the available adapter cannot enforce the required boundary, report the operation unavailable. Do not claim a fixture's simplified resolver is a production sandbox.

Import only reads supported metadata. It never executes repository scripts, install hooks, project instructions, shell profiles, package managers, or Git helpers. A worktree `.git` pointer outside approved roots must not expand access. If repository identity cannot be verified within authorized metadata, preserve that uncertainty and allow a plain-folder import where supported.

Detect duplicate canonical directories per host. Worktree attachment requires verified identity or an explicit informed association. A duplicate response should link to the existing project. Root removal revokes access through the root and marks dependent projects unavailable; it does not delete records, history, or files.

## 4. Settings safety and recovery

Settings schemas distinguish dashboard-owned values, OMP-owned values, personal display preferences, and global-only enforcement. Reject unknown keys and prototype-pollution paths. Validate complete resulting configurations rather than applying a sequence of partially valid fields.

An inherited project value is represented by absence of an override. Restoring a control, section, project, or all projects removes the applicable keys. Never copy the global values into projects. Restoring ordinary global preference defaults also leaves setup complete. A full global setup/configuration reset is a distinct action that disables prior root approvals and reopens setup while preserving records/history.

Use revision-checked draft saves and server-owned reset previews. Bind bulk previews to explicit project IDs, global revision, project revisions, actor, expiry, and payload. A new project or changed default invalidates the relevant preview. Capture configuration snapshots before applying; undo restores prior override maps through new revisions and detects concurrent edits.

Keep project registration, tasks, evidence, source bindings, runs, and history outside resettable preference sections. An entire-project override reset must not restart onboarding or unlink the project. Secret values are write-only in the UI; audit logs contain changed-key metadata, not secret contents.

Global configuration recovery starts from a stable installation record that identifies the data location independently of the broken configuration. Offer restore or reconfiguration while preserving retained data. Maintain last-known-safe access constraints. If no trusted configuration exists, start restricted setup/recovery rather than an unrestricted dashboard.

## 5. Data ingestion and honest observation

Validate source envelopes, event types, schema versions, identifiers, payload size, and source revisions. Never allow a source event to change global security settings or grant permissions. Sources may assert task states; acceptance policy determines whether those assertions are sufficient for verified completion.

Render imported text and filenames as text. Sanitize supported Markdown and artifact previews. Do not execute HTML/SVG scripts, template code, or instructions embedded in tool results. Allow artifact reads only through approved project roots and supported safe preview handlers.

Do not collect complete prompts, credentials, environment dumps, or full transcripts by default. Store compact facts and artifact references. Tool-output capture is bounded and redacted, with explicit source/retention settings. Redaction is defense in depth, not a reason to collect every secret-bearing input.

Track source freshness separately from browser connectivity. Session disconnection changes observed state to stale or unknown, not automatically failed. Lease expiry is not proof the old worker stopped. Never launch a replacement worker solely because a heartbeat disappeared.

Agent-facing queries return bounded scoped results. Portfolio refreshes, charts, counters, and ordinary diagnostics must not invoke an LLM. Full event history and WBS state remain outside the model context unless deliberately queried.

## 6. Persistence, replay, and resource bounds

The production design uses a service-owned durable store for current views, event history, configuration revisions, receipts, and source cursors. Keep event application and projection updates transactional. Acknowledge durable receipt after commit. Reconcile snapshots to recover from dropped or unsupported events.

If SQLite WAL is used, keep the database local to the service host and use the API for LAN clients. SQLite documents same-host storage requirements for WAL and a single concurrent writer. Do not place the active database on SMB/NFS or have remote collectors open it directly. [Source: SQLite WAL](https://www.sqlite.org/wal.html).

Configure limits for request bytes, parser depth, event bytes, per-source queues, browser backlog, subtree result size, directory entries, artifact reads, and retention. Queue saturation must expose a gap/resync condition rather than silently discard meaningful state. Coalesce expendable heartbeats before dropping semantic events.

Keep separate retention classes for current state, source event history, verbose logs, configuration snapshots, and lifecycle recovery receipts. Do not delete a rollback prerequisite while an update is pending or within its retention promise. Use a consistent database backup/export method; copying only an active database file is not the defined backup contract.

Record product performance goals as targets until measured. A bounded fixture test is not a large-project benchmark. Observe event lag, queue depth, reconciliation duration, database size, adapter error rates, and browser rendering cost without adding noisy model context.

## 7. Diagnostics and supported repairs

Doctor is read-only. It checks configuration structure, source availability, freshness, compatibility, roots, index consistency, and observed lifecycle status. Findings contain a stable ID, evidence, timestamp, scope, and supported remediation. An unavailable check is not a passed check.

Repairs are typed plans bound to observations and revisions. Safe classes include reconnecting a configured source, rebuilding derived views, reconciliation, and restoring a validated configuration snapshot. Repair must not silently weaken authentication, add roots, erase evidence, accept tasks, or execute arbitrary commands found in diagnostic output.

Show per-action progress and receipts. A repair that partially succeeds must expose what remains. Idempotency prevents repeated browser clicks from duplicating external operations. An unsupported repair gives an actionable explanation without pretending it ran.

## 8. Updates and uninstall

See [LIFECYCLE.md](LIFECYCLE.md) for the complete operation contract. Required boundaries:

- Update checks use an approved feed/channel configured globally, with bounded time/size and redirect policy.
- The browser selects a server-verified release ID, never an arbitrary URL or shell command.
- Verify a signed manifest or equivalent authenticated release attestation against a configured trust root, plus artifact digests. A digest alone establishes content identity, not publisher identity.
- Bind previews to exact version, platform, package identity, artifact digest, compatibility, database migration plan, and current installation revision.
- Reject archive traversal, escaping links, special files, and extraction outside the staging directory.
- Stage outside the active installation. A dedicated lifecycle runner survives the dashboard restart and records outcomes.
- Defer or drain active sessions; do not kill OMP sessions merely to update a dashboard plugin.
- Back up configuration and state, verify new health, and retain a defined rollback path before commit.
- Uninstall removes Canopy integration/service registrations and revokes its credentials while preserving data by default. Purge is explicit, separate, scope-bound, and never targets project repositories.

Fixture update buttons must say Simulation and have no path to an actual installer. Do not expose a partially implemented remote updater as a working administrative feature.

## 9. Audit and operational receipts

Record actor, action, scope, source/target IDs, previous/new revisions, selected release, timestamps, operation ID, and outcome. Record changed field names and secret references, not secret values. Bound log retention and redact diagnostic exports.

Keep source observations separate from user actions. An agent report is not a user approval. Persist operation status before dispatch so reconnecting clients can recover the result. Distinguish requested, accepted, running, complete, failed, deferred, and partially applied outcomes.

During service maintenance, the browser preserves the last known view and marks it stale. OMP continues independently wherever possible. After restart, verify adapter reconnection and state reconciliation before displaying Live.

## 10. Required security/operations checks

These checks address concrete product boundaries, not a generic checklist:

1. Unauthorized/cross-project calls cannot read or mutate another project's data.
2. Cross-origin requests cannot control a local installation.
3. Missing global configuration does not remove authentication or erase history.
4. Paths containing traversal, encoded separators, symlink/junction escape, loop, and path-swap attempts cannot leave approved roots.
5. `.git` indirection and project scripts cannot escape the read-only import contract.
6. Per-project settings cannot broaden roots, host access, update feeds, or trust keys.
7. Reset/undo conflicts preserve later changes; bulk reset has exact resolved membership.
8. Duplicate/reordered events and expired cursors converge through resync without false completion.
9. A disconnected worker is never silently replaced or reported as definitely stopped.
10. Update tampering, untrusted publisher, wrong platform, incompatible schema, and archive traversal stop before activation.
11. A crash at each update phase leaves either a healthy current version or a recoverable receipt and snapshot.
12. Uninstall leaves project work and retained Canopy history intact unless a distinct purge was explicitly requested.

## References

- [OMP extension loading](https://github.com/can1357/oh-my-pi/blob/main/docs/extension-loading.md): capabilities run in the host process; extension discovery is not a general security sandbox.
- [OMP plugin manager](https://github.com/can1357/oh-my-pi/blob/main/docs/plugin-manager-installer-plumbing.md): installation and runtime state have source-specific behavior; use a verified adapter rather than private-file assumptions.
- [MCP Streamable HTTP security](https://modelcontextprotocol.io/specification/2026-07-28/basic/transports/streamable-http): optional MCP HTTP exposure has its own Origin, binding, and authentication requirements.
