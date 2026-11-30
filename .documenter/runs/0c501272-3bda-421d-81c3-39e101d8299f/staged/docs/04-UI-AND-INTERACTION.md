# UI and interaction specification

Use `design/canopy-concept.html` as the interactive reference and `design/concept-screens.png` as a visual brief. Both contain fictional observations. The starter client demonstrates service integration; it is not yet the complete visual implementation.

## Information architecture

| Route proposal | Screen | Primary actions |
| --- | --- | --- |
| `/setup` | Initial setup or configuration recovery | Connect, configure roots, import/skip, finish |
| `/` | All projects | Open project, import project, filter, Commands |
| `/projects/:projectId/:view` | Project workspace | Select/focus work, change view, eligible next work |
| `/settings` | Main Settings | Global defaults, base folders, observation/notification policy |
| `/projects/:projectId/settings` | Project Settings | Override, restore field/section/all, save/discard |
| `/administration` | Global Administration | Doctor, repair, reset selected/all projects, Updates, uninstall |
| `/projects/:projectId/administration` | Project Administration | Project doctor/repair/reset; global update link |

These routes are target design, not a claim that every starter route is implemented. Browser back/forward and deep links must preserve project identity and selected work where practical. A project ID in a link is not an authorization credential.

## Product shell

Use a restrained green-and-neutral palette, readable type, compact actions and generous grouping. The main navigation is All projects, Settings, and Administration. Within a project, use WBS, Work map, Readiness, Workers, Usage, History, Settings, Administration. Keep the active project visible when opening actions or settings.

The command palette is available from the shell. Human labels lead; proposed terminal commands are secondary hints. On the portfolio, item-specific commands require an explicit project and work item. Do not silently target the last active project's similarly named item.

Use a persistent, quiet Update available indicator that opens global Administration → Updates. Do not replace the user's current project view with a promotional modal. During an update, display connection/restart progress and recover the previous location afterward.

## Main dashboard

At normal desktop width, show a compact summary strip and a two-column project grid. A denser table can be added for large registries. Each card has:

1. Project name, host/path reference, freshness label.
2. Current focus/milestone when known.
3. Verified/defined leaf count and known-scope bar.
4. Scope-gap count, blocked work, running workers, period-specific usage.
5. Recent observation and Open dashboard action.

If there is no observation, replace quantitative fields with Not yet observed rather than a 0% bar. Disconnected cards retain their last-known observations with the relevant time. Clicking a count can open its corresponding filtered project view. The project name and Open dashboard share the same destination.

Initial empty portfolio: short explanation, Import project primary action, Configure project locations secondary action, connection status. Configured-with-no-projects and unconfigured are distinct screens.

## WBS and inspector

Use nested disclosure buttons and item selection as separate controls. Expanding a node does not change the selected item; selecting one does not unexpectedly collapse other branches. Completed work remains inspectable and can be hidden with an explicit local filter. Expand all/collapse all operate within the current focus, with counts based on the complete selected scope.

Tree rows display identifier, title, state and compact completion information. Selection opens a side inspector on wide screens; stack it below the tree on smaller screens. Show subtree, Explain incomplete/completion, relevant worker and evidence links belong in the inspector.

When an item's completion is blocked by an unbroken branch, explain that branch directly. Do not show “100% complete” merely because the currently defined leaves are verified. Container rollups may show “4 / 4 defined leaves; 1 scope gap.”

## Maps, readiness, usage, and history

- **Work map:** Stable grouping by parent; equal area per defined leaf by default. Color plus text encodes state. Unknown scope appears in a labeled separate region. Selection is synchronized with the WBS and inspector.
- **Readiness:** Exact dimension labels with Passed/Partial/Failed/Unknown/N/A. Display explanatory notes on selection, not solely on hover. Distinguish stale observations from partial readiness.
- **Dependencies:** An optional focused graph centered on the selected task or gate. Show only useful local neighborhoods by default and provide a table alternative.
- **Workers:** Task association, attempt, state, age/freshness, model, and usage when observed. Group active and ended attempts. Unsupported controls explain why they are unavailable.
- **Usage:** Share an explicit period; show missing coverage and attribution. Avoid decorative charts whose denominator is unclear. No cost number without a documented basis.
- **History:** Selected project/time range; events and change summary. Replay is bounded and opt-in. “Back to live” is always available in replay. No looping animation.

## Settings interaction

Each inheritable field includes label/help, an effective-value control, provenance, an “Override global default” control, and “Restore inheritance” when an override is present. A checked override means local ownership even if the value equals today's default. Inherited fields may be readable with an explicit Edit override action; do not make a checkbox label mean its opposite.

Section headers offer Restore section inheritance with the affected override count. Page-level Restore all inheritance operates on the current project only. Save/Discard controls make the draft boundary clear. Restoring updates the draft, previews the inherited effective value, and requires the same Save as other settings changes.

Global-only constraints show “Managed globally” in project context and link to Main Settings if authorized. They must not have a misleading local restore control.

## Import flow

The chooser is a remote-host directory browser. Header: host label, approved root selector and path. Body: directories, pagination when needed, permission and empty states. Footer: Select this folder or Continue, with an import preview before registration.

Breadcrumbs cannot escape the approved root. Parent is disabled at root. Directory names and project metadata are rendered as text. A symbolic link can be shown only when its resolved target is permitted; otherwise show an unavailable explanation without revealing unapproved directory contents. The server rechecks the root and directory at registration time.

Preview: name, host, canonical display path, detected sources, worktree association, duplicate state, and what will be registered. Registration immediately creates an index card with Discovering/Not yet observed. If the folder is already tracked, Open existing project replaces a duplicate import action.

## Administration

Use clear sections or subnavigation: Diagnostics, Repair, Settings recovery, Updates & installation. Each section makes its scope visible. A project-scoped page cannot make a global install change appear project-local.

Doctor findings include severity, affected source/project, evidence, last check and supported remedy. Repair begins with a plan and selected actions. Applying returns per-action results; unchanged findings are not falsely reported resolved.

Settings reset shows an explicit project selection or All tracked projects, counts of overrides, and current→inherited effective values. Capture a snapshot and offer Undo with concurrency protection. Label the action “Reset project settings to global defaults” to distinguish it from resetting global configuration or reinstalling software.

Updates shows installed/target version, channel/source, compatibility, changes, current activity impact, and Review update. The review leads to Update now or Defer until safe. Show progress states and the result with a recovery action where applicable. Uninstall explains retained application data before the deliberate final action; optional purge is separate and never includes project directories.

## Onboarding/recovery

The setup wizard belongs to the same application shell and calls the same Settings and Import services as normal operation. It is not a disconnected configuration system. Users can leave to configure a root, return, and continue; progress survives a reload.

Use four readable steps: Connection; Project locations; Projects; Ready. Expose advanced options after the basic route is usable. An OMP connection may be pending while locations and projects are configured. Required access boundaries must be valid before the browser can import. “Do this later” is available for importing projects, not for silently authorizing unrestricted filesystem access.

## Accessibility and responsive behavior

Use semantic buttons, labels, disclosures and status text. Preserve keyboard focus after view changes and validation; provide a visible focus indicator. All critical actions work without hover. Dialogs have focus management and Escape/cancel behavior. Color is never the sole indication of state.

Target a usable 320px viewport, one-column project cards on narrow screens, stacked inspector, wrapped tab navigation and readable form controls. Avoid horizontal page overflow. Wide data tables may scroll inside a labeled region when a responsive row layout would lose comparison. Default text should be comfortable at 14–16px; small secondary labels should remain readable. Touch targets should be about 44px where practical.

Respect reduced motion. Announce meaningful action results through a polite live region; do not announce every streaming log or counter tick. Restore focus to the initiating control after closing an action panel. Test both light and dark appearances with long names and paths.
