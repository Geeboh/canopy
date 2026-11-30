# Domain model and progress semantics

## Stable identities and separate relationships

Use opaque stable IDs with explicit project and source identities. Display labels such as `T3`, `E2`, `M1`, and `S7` are labels only. They must not determine nesting, record type, or completion behavior.

| Entity | Key relationships and fields |
| --- | --- |
| Host | Stable host identity; adapter connection and capabilities |
| Installation | Global owner/scope; artifact/source; active version; lifecycle receipts |
| Project | Host, canonical directory identity, name, source bindings, observed state |
| WorkItem | Project, parentId, sourceId, source revision, kind, title, contract, scope state |
| Dependency | Prerequisite item → dependent item; type and source |
| MilestoneGate | Acceptance conditions referencing work/evidence; independently evaluated |
| Evidence | Criterion, provenance, source revision, time, validity and reference |
| Worker | Runtime identity, session, state, capabilities and last observation |
| Attempt | Work item + worker/session + start/end + outcome + usage |
| Observation | Source, source timestamp, receipt timestamp, schema/revision and freshness |
| Event | Durable service cursor/epoch; project/source identity; type; payload revision |
| Settings | Global defaults/constraints + project override map + revisions |
| Operation | Typed requested action, actor, targets, plan/revisions, progress and receipt |

Hierarchy, dependency and milestone edges are different relations. Validate hierarchy cycles and dangling references. Detect dependency cycles and surface them as invalid/blocked configuration rather than hanging a traversal.

## Observation is not status

Model `unobserved`, `current`, `stale`, `disconnected`, and `error/unsupported` separately from task state. A stale verified task retains its last-known status with freshness disclosure. An imported project with no task observation has unknown counts rather than a measured empty work list.

Unknown numerical data is represented as `null` or a tagged unknown value. Do not use `0` as a placeholder. A valid source snapshot containing no tasks is a different state from no snapshot. A defined denominator of zero produces no percentage, not `NaN`, `Infinity`, or 100%.

## Work and acceptance

Suggested normalized states include planned, eligible, active, blocked, awaiting evidence/review, verified, and cancelled. Preserve a source's richer state when useful. An assertion of done can be represented separately from verified acceptance if the source exposes that distinction.

An item's contract determines whether it has required evidence or gates. Do not force every leaf to produce the same evidence type. Do not accept missing/unknown evidence because an adapter did not expose it. A source with authoritative acceptance can supply that fact with provenance without Canopy fabricating an additional review.

### Parent completion

A container is complete only when its required known descendants satisfy their acceptance rules, no required scope remains undefined, and its own required gates are satisfied. A task can have all currently defined children verified and still need breakdown or a milestone decision. Count-based progress is a descriptive observation, not permission to override that result.

### Known-scope progress

The default displayed measure is:

`verified defined leaves / all defined leaves included by the selected scope`

Count each leaf once. Never count both a parent and its descendants in the same denominator. Disclose cancelled/excluded work according to a consistent source policy. Do not silently change the denominator when a user collapses a branch or hides completed rows; those are display actions.

Example: six verified leaves out of eight defined leaves is “6 / 8 defined leaves verified.” If another branch still needs breakdown, show that separately and do not label the whole project 75% complete. Adding four defined leaves changes the known denominator to twelve; history should show scope growth alongside accepted work.

An optional estimated-effort percentage may be added only when estimates have an explicit unit and coverage. It requires a separate label and cannot be mixed with unestimated leaves. Do not use tokens, LOC, elapsed time, commits, or worker activity as a completion weight by default.

## Next eligible work

Eligibility requires a defined actionable leaf, satisfied required prerequisites, a valid source state, and any runtime constraints available from the adapter. Return reasons and uncertainty. Unknown prerequisites are not silently treated as passed. Return an empty result with an explanation if nothing is eligible. The query never launches work.

## Readiness matrix

Rows are stable work items or milestone gates. Columns are independently meaningful dimensions: scope, prerequisites, evidence, acceptance/state. Each cell may be Passed, Partial, Failed, Unknown, or Not applicable, plus freshness metadata. Partial support/partial evidence is not a passed gate. Clicking a cell opens supporting evidence or the specific missing condition.

## Worker observations

A running worker may have multiple attempts over time. Track assignment history and attempt IDs; do not charge the same usage to both the worker and each repeated task projection. Distinguish queued, running, waiting, idle, ended, failed, cancelled, disconnected and unknown as the adapter allows. “Waiting” includes awaiting user/tool approval and is not automatically a blocker in the work hierarchy.

## Usage and cost

Store usage with model/provider, input/output/cache units, source, attempt/session, and time interval. Use explicit aggregation ownership to prevent double counting provider totals plus the task-attributed portions of those totals.

Unknown usage remains unavailable. A rate-card estimate records the rate source/version, currency, timestamp, unit and coverage. It is an estimate of API-equivalent cost, not the user's subscription charge. No rate card means no invented dollar amount. Compare projects only over the same interval and disclose unattributed usage.

## Historical fidelity

Store both source time and receipt time. If the source only exposes snapshots, Canopy's history begins when it observes them. Do not reconstruct a fictitious past from the current task state. An explicit source-history import can extend history with its provenance recorded.

Replay advances recorded events into a separate historical projection or selected timestamp. It does not resend commands, restart workers, apply settings or trigger repairs. Live mode and replay mode must be visually distinct.
