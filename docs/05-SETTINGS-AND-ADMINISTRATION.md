# Settings, inheritance, recovery and administration

## Scope model

Use four concepts with explicit ownership:

1. **Factory defaults:** Product-supplied baseline used to initialize global defaults.
2. **Global defaults:** User-configured values shared across tracked projects.
3. **Project overrides:** Only the keys explicitly owned by that project.
4. **Global constraints:** Access and operational limits that projects cannot widen.

User-local display preferences may be separated from shared project policy in a multi-user edition. Do not mix a personal expanded-tree state with an execution permission.

Effective value: if the project has an own override key, use it after validation and constraints; otherwise inherit the current global default. Key presence is the test, not truthiness and not equality. `false`, `0`, and an equal-to-global value remain overrides when explicitly saved.

## Settings inventory

| Section | Examples | Ownership |
| --- | --- | --- |
| Display | Density, default project view, show completed, remembered focus | Global defaults + eligible project overrides |
| Observation | Adapter selection/preferences, bounded refresh fallback, freshness threshold | Project eligible values within global constraints |
| Notifications | Blocked/stale/change notices, project notification preference | Global defaults + eligible overrides |
| Usage | Display period, rate-card association if supplied | Defaults/eligible project overrides; provenance required |
| Project locations | Host, approved base-folder list, enabled status | Global-only access boundary |
| Connection/access | Service binding, identity, auth, allowed origins | Global-only; advanced changes capability-gated |
| Updates | Approved channel, check policy, notification preference | Global-only installation policy |
| Source identity | Canonical project binding, repository/worktree association | Project registry records, not inheritable settings |

This is the target inventory. The executable starter intentionally implements a smaller set; its exact keys are documented in `STARTER-STATUS.md`. No ordinary control may silently claim it changed an OMP-owned setting. Such changes require a supported adapter, validation and observed/pending state.

## Three restore levels

| Action | Mutation in the project draft | Result after save |
| --- | --- | --- |
| Restore control inheritance | Delete the selected override key | Control follows the current and later global value |
| Restore section inheritance | Delete every overridden key in that section | That section follows global defaults |
| Restore all inheritance | Clear the project's entire override map | All eligible controls follow global defaults |

Do not replace overrides with a copy of global values. Display a changed-effective-value preview, retain draft/Save/Discard semantics, and indicate overridden-key counts. A section with no overrides has a disabled or unnecessary restore action.

When the global value changes while an inherited field is open, update its effective-value preview or flag the draft's stale base revision. A project save must not overwrite an unrelated global edit. Use revisions to return a conflict and preserve the user's draft for review.

## Bulk reset in Administration

“Reset all project settings to defaults” means clear dashboard-owned project overrides so those projects inherit the **current global defaults**. It is available for the current project, selected projects, and all tracked projects. It does not change global defaults.

The preview captures the exact project IDs, each project's settings revision, global revision, affected keys and effective value changes. The all-project set is captured at preview time; a project imported afterward is not silently swept into the pending operation. Regenerate a stale plan when relevant revisions change.

Apply atomically when practical. If an implementation cannot do so, return explicit per-project outcomes and never claim total success on partial failure. Record before/after overrides and an operation receipt. Undo restores the saved overrides only when the affected configuration has not been edited since; otherwise produce a conflict/review flow rather than overwriting new work.

Never reset task/evidence state, runs, source IDs, registry membership, file contents or Git data. Display identity/bindings as project records outside the inheritable settings domain so this preservation is understandable.

## Distinguish the reset operations

| Operation | Global defaults/roots | Project overrides | Registry/history | Onboarding |
| --- | --- | --- | --- | --- |
| Restore a project field/section/all | Retained | Selected keys removed | Retained | Remains complete |
| Reset selected/all projects to defaults | Retained | Targeted override maps cleared | Retained | Remains complete |
| Reset global configuration | Reinitialized/requires reapproval | Preserve or explicitly review separately | Retained | Returns to setup/recovery |
| Rebuild derived indexes | Retained | Retained | Raw accepted observations retained | Unchanged |
| Uninstall, default | Retained as application data | Retained | Retained | Reinstall recovers |
| Explicit purge of Canopy data | Removed only within app-owned data | Removed | Removed only with explicit purge | Fresh setup after reinstall |

Global configuration reset is a separate, deliberately named recovery action. It must not be a side effect of “all project settings.” Removing roots leaves projects listed but inaccessible until access is reapproved.

## Doctor and repair

Doctor is read-only. Check installed/expected component versions, adapter capability matrix, source freshness, filesystem root validity, configuration consistency, database schema/index state, and failed operations. Each finding has scope, evidence, severity and a supported remedy, not just a generic red indicator.

`/wbs fix --dry-run` is a proposed Canopy command for a repair plan. Examples include reconnecting a source, retrying interrupted ingestion, rebuilding a derived projection, or checking a stale binding. A repair that changes source task data requires separate source-authorized semantics; generic “fix” must not approve gates or manufacture evidence.

Apply only the reviewed plan and target revisions. Return per-action receipts and perform a bounded recheck. Redact secrets in logs and diagnostic exports. Keep settings reset, factory reset, repairs and installation updates in separate sections with specific labels.

## Draft and asynchronous behavior

Ordinary form editing is reversible and should not require repetitive confirmation dialogs. Use Save/Discard and validation. Broad resets, installation changes and source-side consequential actions get a concrete scope/impact review.

For asynchronous source/runtime changes display requested, pending, observed or failed. Retain an operation ID and result. Do not set a control to “applied” simply because an HTTP request was accepted. Preserve failed drafts for correction where sensible.
