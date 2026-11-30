# Project identity, Git, activity and size observations

The project dashboard includes an **Overview** view in addition to the WBS. A compact subset appears on portfolio cards. This fulfills the requirement for name, owner, Git information, project state, last push/commit/update, file count, size, and growth/shrink details without conflating unrelated observations.

## Field inventory and provenance

| Group | Field | Meaning/source | Unknown behavior |
| --- | --- | --- | --- |
| Identity | Display name | User-editable, defaults to chosen directory name | A name is still available immediately after import |
| Identity | Description and tags | User-entered or safely observed metadata with attribution | Empty is acceptable; do not generate factual claims |
| Ownership | Owner/team | Explicit user-assigned ownership | Unassigned; never infer from latest Git author |
| Location | Host, directory, source/worktree identity | Registration + validated filesystem binding | Unavailable location retains last-known binding |
| Lifecycle | Active, paused, archived | User/project lifecycle metadata | Unspecified; independent of connection state |
| Observation | Current, stale, disconnected, unobserved, error | Adapter health and last successful snapshot | Not yet observed |
| Git | Repository/provider URL | Configured/detected remote, credentials redacted | Not detected / Unknown |
| Git | Branch or detached HEAD | Safe Git metadata observation | Unknown |
| Git | HEAD short hash, subject, author and time | Last local commit observation | No commits or Unknown, as actually observed |
| Git | Dirty state and changed/untracked counts | Measured worktree/index state under a stated policy | Unknown; not assumed clean |
| Git | Upstream branch, ahead/behind | Last observed tracking refs | Unknown or stale; show as-of time |
| Activity | Last commit | Commit metadata time, with committer/author distinction when needed | Unknown |
| Activity | Last recorded push | Verified provider/adapter push event | Unknown; never derived from last commit |
| Activity | Last observed filesystem change | Watcher/scan observation, coverage disclosed | Not observed |
| Activity | Last dashboard observation | Last successful ingestion of the relevant source | Never / timestamp |
| Scope | Included file/directory count | Bounded metadata scan under a named policy | Unknown or Partial |
| Size | Logical bytes of included files | Sum of included regular-file sizes | Unknown or Partial |
| Change | Delta files, bytes and percentage | Current vs comparable prior observation | Baseline pending |
| Work | Verified/defined leaves, scope gaps, blockers | Task-source projection | Unknown until task observation |
| Runtime | Running workers, usage period | Runtime observation | Unknown until runtime observation |

Git and file metrics can be independently available even when task data is unobserved. Store separate observation records for each source rather than a single project-wide timestamp that implies all metrics are equally fresh.

## Main-card selection

Keep the portfolio readable. Default card content includes name, explicit lifecycle state, owner, Git branch when known, last observation, known-scope work progress, scope gaps/blockers/workers, and one compact file-count/size line. A small signed size delta can be shown when there is a comparable baseline. Detailed commit subjects, tracking refs and the complete activity chronology belong in Overview.

Offer sensible sorting by name, last activity/observation, blocked work, size, or measured growth, with unknown values explicitly grouped. “Last activity” must name its source or explain the aggregation. A commit timestamp must not become a generic “last update” without a label.

## Project Overview layout

1. **Identity:** Name, description, owner/team, tags, lifecycle state, host/path, source bindings.
2. **Git:** Remote/provider, branch, HEAD, local changes, upstream status, last observed commit, last recorded push and provenance.
3. **Repository footprint:** Included file count and logical size, scope/policy, observation time, baseline, signed change, and a compact historical trend when sufficient comparable observations exist.
4. **Work and runtime:** Links to WBS, blockers, workers, usage, source health and latest events.

Editing name/owner/tags/state uses registry metadata revisions. It does not modify repository configuration, rewrite Git author data, or change task acceptance. Owner/team pickers can later integrate with an identity system; the initial product can support explicit display metadata.

## Git adapter rules

- Inspect supported local metadata using a constrained library or fixed read-only Git operations with structured arguments. Do not enable repository-defined hooks, aliases, pagers or external diff helpers.
- Do not fetch/pull/push merely to display a dashboard. A separately authorized refresh can update remote state when supported and must identify network effects.
- Ahead/behind is relative to the observed upstream refs, not a guaranteed live server state. Include the observation/fetch basis.
- A push can occur from a different machine; local reflogs/commit dates cannot establish the last upstream push. Show a verified event or Unknown.
- Redact credentials embedded in remote URLs and avoid exposing private URLs to unauthorized viewers. Render subjects/authors as text.
- A Git worktree can point at metadata outside the chosen directory. Validate those paths against an explicit metadata-access policy. Do not use a `.git` pointer to bypass approved filesystem boundaries.

## File-count and size policy

The default footprint metric is **included project files and logical bytes**, not allocated disk blocks and not compressed Git object storage. Use a named, versioned inclusion policy. A reasonable initial policy excludes `.git`, dependency caches, generated build output and application-owned data, and does not follow directory symlinks outside allowed roots. Let users inspect the effective exclusions. Add separate tracked-files or Git-storage metrics only with distinct labels.

Before claiming a complete count, the scanner must finish its bounded scan. Expose partial/truncated/permission-denied coverage, file limit, duration and observation time. Scanning runs asynchronously, is cancellable, and does not block live task events. Metadata-only observation should not read every file's content or run tools in the repository.

Permission errors, moved files and races require bounded retries. Real path checks alone are insufficient for hostile concurrent filesystem mutation; use the confinement requirements in `SECURITY-AND-OPERATIONS.md` for remote production operation.

## Growth and shrink

Record current value, baseline value/time, inclusion-policy identity, coverage, and source. Compare only compatible complete observations by default. If exclusions change, establish a new baseline or flag the discontinuity; do not report the change as project growth.

`deltaFiles = currentFiles - baselineFiles` and `deltaBytes = currentBytes - baselineBytes`. A percentage delta exists only for a positive comparable baseline; do not divide by zero. Show signed changes such as “−34 files / −2.1 MB over 7 days.” Use a consistent unit convention and state it. Growth is a size observation, not automatically progress, quality or risk.

Optional future summaries include file-type distribution, source-language mix, license metadata and CI status. Each needs a real source and provenance. Avoid adding a composite score or personality-like worker ranking.

## Acceptance examples

- A newly imported path displays its known name/host/path, Owner unassigned, and unknown source-derived metrics.
- A project has Git data but no task source: its Git panel is populated; work progress remains Not yet observed.
- A local commit is newer than the last provider push event: show both independently.
- A repository scan excludes a newly configured build folder: show Policy changed / new baseline rather than a misleading shrink percentage.
- An inaccessible project keeps its history and last-known metadata with the last observation time.
