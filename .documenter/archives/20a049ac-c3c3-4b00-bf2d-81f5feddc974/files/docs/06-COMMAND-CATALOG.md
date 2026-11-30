# Proposed commands and contextual dashboard actions

These `/wbs` commands are proposed Canopy functionality. They are not claims about commands already installed in OMP. Register them through the verified extension API. The browser, extension and optional MCP adapter dispatch the same typed operations.

| Proposed command | Human label and placement | Target and result |
| --- | --- | --- |
| `/wbs` | Open dashboard; project cards/header; command palette | Open current project, or the portfolio when no project is bound |
| `/wbs tree T3` | Show subtree; tree item menu/inspector | Project-qualified item ID; focused hierarchy with breadcrumbs |
| `/wbs why T3` | Explain incomplete / Explain completion; inspector/readiness | Reasons, unmet conditions and evidence; never changes task state |
| `/wbs next` | Next work; project header and empty eligible-work view | Eligible work plus reasons/unknown constraints; does not start work |
| `/wbs workers` | Workers tab and running-worker summaries | Project worker/attempt view; task focus when explicit |
| `/wbs changes` | History / What changed; project header/history | Changes since selected checkpoint/time range with a stated baseline |
| `/wbs doctor` | Run diagnostics; Administration | Global/project findings, capability and source-health evidence |
| `/wbs fix --dry-run` | Preview repairs; Administration | New proposal: scoped repair plan; separate explicit apply operation |

Do not add an unrestricted “Run terminal command” box. The command palette is a catalog of supported actions with structured parameters. Store a canonical action ID, display label, context requirements, input/output schema, capability/permission requirement, impact class, handler and UI placements for each command. Inactive actions explain what is missing.

## Target identity

A display ID such as `T3` is resolved in an explicit project/source context. The portfolio palette asks for a project before an item. A work item renamed after selection retains its stable ID. An item removed or changed before invocation returns a helpful conflict/not-found result; do not fall back to another similarly named task.

On an unobserved/empty project, project navigation, Settings, Administration and import remain usable. Item-specific operations are unavailable with “No work data yet.” No code may dereference a nonexistent selected item.

## Result shapes

Prefer typed results: navigation target; focused work data; explanation with evidence; eligible item list; worker snapshot; change summary; diagnostic findings; repair plan; operation receipt. The web may render them differently from the terminal, but the underlying reasons and target set must agree.

Actions that mutate configuration or runtime use an operation ID and expected revision/idempotency key where appropriate. A replayed UI request cannot repeat a consequential command inadvertently.

## Lifecycle operations

Installation/update/uninstall operate on the one global installation. Their primary entry point after initial installation is Administration → Updates & installation. They are not project commands.

OMP already has its own plugin-management commands, whose source types and flags differ. Use the verified behavior in `LIFECYCLE.md`. A future `canopy install`, `canopy update`, `canopy doctor`, or `canopy uninstall` convenience CLI is a proposed wrapper, not an excuse to require terminal work for ordinary dashboard actions. The starter's CLI must clearly distinguish simulation/unsupported operations from a real installer.

The dashboard can show the exact supported command for an exceptional permission/capability fallback, but must not ask users to copy a command for every update when the authorized adapter can perform it itself.
