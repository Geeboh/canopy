# Acceptance criteria and verification matrix

These are release targets, not claims that the starter already passes all of them. Record test evidence and actual implementation status per row. The runnable subset's verified checks are in `STARTER-STATUS.md` and `VERIFICATION.md`.

## Installation, onboarding and lifecycle

| ID | Scenario | Required result |
| --- | --- | --- |
| I01 | Fresh global install | One service/integration; authenticated dashboard opens to guided setup |
| I02 | Install repeated or two OMP sessions start | Reuse installed service; no duplicate registry/writer |
| I03 | Import second project | No per-project package installation or config editing |
| I04 | Leave setup and return | Resume useful step, preserve valid selections |
| I05 | Finish setup without importing | Configured empty portfolio with Import action |
| I06 | Global configuration missing/reset | Guided recovery, project records/history retained, roots reapproved |
| I07 | Reset all projects' overrides | Global setup remains ready; only captured overrides clear |
| I08 | New eligible release | Dashboard notification; installed/target/compatibility/changelog visible |
| I09 | Dashboard update, supported installation | Reviewed plan executes, progress and reconnect visible, receipt recorded |
| I10 | Active sessions require restart | Explicit defer/drain/impact handling; no blind termination |
| I11 | Bad signature/incompatible release | Reject before activation; preserve running installation |
| I12 | Health/migration failure | Clear failure/rollback result; consistent supported state |
| I13 | Uninstall from dashboard | Integration/service removed; app data retained by default; repositories untouched |
| I14 | Optional purge | Separate explicit scope; only Canopy-owned data removed |

## Portfolio, identity and observations

| ID | Scenario | Required result |
| --- | --- | --- |
| P01 | Several tracked projects | Main index has every project and relevant key stats |
| P02 | Project source disconnects | Card retained with last-known values and timestamp |
| P03 | Newly imported/unobserved project | Known name/path only; work/runtime/size unknown until observed |
| P04 | Observed empty task snapshot | Distinct measured-empty state; no divide-by-zero percentage |
| P05 | Switch projects repeatedly | Selection/expansion/view state remains isolated |
| P06 | Task state changes | Project detail and portfolio update from one revision-consistent store |
| P07 | Assign owner or lifecycle state | Explicit metadata revision; Git author and runtime state unchanged |
| P08 | Last commit vs recorded push vs observation | Separate labels/times/provenance; unknown push remains unknown |
| P09 | File-count/size trend | Policy, coverage, units, baseline/period shown; no false zero baseline |
| P10 | Scan policy changes | No misleading growth/shrink comparison across policies |

## WBS, evidence and commands

| ID | Scenario | Required result |
| --- | --- | --- |
| W01 | Collapse/hide completed | Display changes; counts and source state do not |
| W02 | All defined leaves verified, undefined branch remains | Scope gap visible; no unqualified complete claim |
| W03 | Parent gate not accepted | Parent incomplete/unknown despite accepted children |
| W04 | Worker ends successfully | Task acceptance still controlled by source evidence/gates |
| W05 | Same item in tree/map/readiness | Shared stable selection and inspector |
| W06 | Milestone/dependency relationship | No accidental extra work denominator or fabricated scope gap |
| W07 | `/wbs next` | Eligible items/reasons only; no worker launched |
| W08 | All seven proposed commands | Contextual UI and palette invoke the same handlers |
| W09 | `/wbs fix --dry-run` | Scoped plan only; no source mutation |
| W10 | Commands on empty project | Helpful unavailability; no undefined selected-item error |
| W11 | Project history request | No unrelated project's events leak into the result |
| W12 | Usage aggregation | No double counting; periods/basis/unknown coverage explicit |

## Settings and reset

| ID | Scenario | Required result |
| --- | --- | --- |
| S01 | Override equals global or is false/0 | Remains explicit override until removed |
| S02 | Restore one field | Only selected key removed; later global changes propagate |
| S03 | Restore section | Only section keys removed; other overrides retained |
| S04 | Restore whole project | All eligible override keys removed; bindings/history retained |
| S05 | Global default changes | Inheriting projects follow; explicit overrides retained |
| S06 | Save with stale project/global revision | Conflict preserves user's draft; no blind overwrite |
| S07 | Bulk reset preview, then new project imported | Captured target set unchanged; new project not silently reset |
| S08 | Bulk reset after a target/default edit | Stale plan rejected/refreshed before mutation |
| S09 | Undo after reset | Prior overrides restore only if no conflicting later edits |
| S10 | Project attempts to expand a global constraint | Rejected by service; UI explains global ownership |

## Filesystem and remote import

| ID | Scenario | Required result |
| --- | --- | --- |
| F01 | No approved roots | Setup/configuration action; no entire-filesystem fallback |
| F02 | Browse approved root | Host identified; bounded directory list and breadcrumbs |
| F03 | `..`, absolute relative-path input or sibling-prefix trick | Rejected at server boundary |
| F04 | Symlink resolves outside root | No traversal or leaked listing; clear unavailable state |
| F05 | Root disabled after chooser opens | Confirmation revalidates and rejects safely |
| F06 | Duplicate normalized/canonical directory | Open existing record; no duplicate project |
| F07 | Worktree metadata outside project | Enforce explicit metadata-access policy |
| F08 | Concurrent filesystem replacement | Production adapter fails closed or confines access race-safely |
| F09 | Root removed | Registry/history retained; access marked unavailable |
| F10 | Import project containing scripts/instructions | No script execution, package installs, Git mutations or instruction following |

## Transport, safety and experience

| ID | Scenario | Required result |
| --- | --- | --- |
| T01 | Event between snapshot and subscription | Replay closes gap; no missed change |
| T02 | Duplicate event/cursor reconnect | Idempotent client projection |
| T03 | Cursor expired/service epoch changed | Explicit resnapshot path |
| T04 | SSE alive, source stale | Separate transport/source indicators |
| T05 | Unauthenticated/cross-origin mutation | Rejected; no permissive CORS exposure |
| T06 | Remote mode | Authenticated authorized transport; no unauthenticated bind-all shortcut |
| T07 | Malicious names/logs/commit subjects | Rendered as text; no executable markup |
| T08 | 320px, desktop, light/dark, keyboard | Usable controls, no page clipping, visible focus and status labels |
| T09 | Reduced motion/screen reader | No looping replay; concise meaningful announcements |
| T10 | Large project/long path/slow disk | Bounded work, loading/partial states, cancellable scans |

## Test strategy

Use pure domain tests for semantics, temporary-directory integration tests for bounded filesystem behavior, journal/service tests for replay and authorization, and isolated installer fixtures for lifecycle failures. Do not use the user's repositories as mutation fixtures. Add browser end-to-end tests for the actual onboarding/import/settings/update journeys. Native TypeScript execution and a lightweight DOM harness do not substitute for compiler checks or browser rendering tests.
