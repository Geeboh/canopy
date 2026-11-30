# Recorded design decisions

| Decision | Reason | Consequence |
| --- | --- | --- |
| One global installation per OMP user/host | User should not repeat setup for each project | Shared service/registry; import is a record, not an install |
| Plugin containing thin extension + service + web UI | Runtime observation and human UI need different boundaries | Optional MCP calls same domain services |
| Portfolio and per-project workspaces | Cross-project overview and focused investigation are both required | One read model; per-project view state |
| Dashboard owns normal operations after install | User explicitly wants intuitive setup and lifecycle management | First-run wizard, updates, diagnostics and uninstall are first-class UI |
| Current global defaults are reset target | “Defaults” must respect the user's global configuration | Restore removes keys; factory reset remains separate |
| Bulk project reset does not reset onboarding | Project preferences do not define installation setup | Separate global-configuration recovery operation |
| Server-enforced base folders | Browser navigation alone cannot enforce filesystem boundaries | Root IDs, canonical containment, import revalidation and race-safe production access |
| Unknown remains unknown | Import and disconnected sources do not establish measurements | Null/tagged values and explicit coverage |
| Progress is count-based known leaf scope | Comparable, explainable default without fabricated estimates | Scope growth/undefined work shown separately |
| Parent acceptance separate from leaf completion | Completed children may leave a contract/gate incomplete | Explain reasons; do not overstate completion |
| Project Overview distinct from WBS | Git, owner and file footprint provide context, not work acceptance | Separate metadata sources and timestamps |
| Last push requires an actual event source | Local commit time does not establish remote push time | Unknown is a valid, expected field |
| File growth requires same-policy baseline | Exclusion changes otherwise look like activity | Policy/version/coverage stored with observations |
| SSE + HTTP initially | Browser consumes updates; commands need typed request/response | Journal/cursor semantics cover reconnects |
| SQLite single-host persistence | A small local service benefits from a simple durable store | Single controlled writer; explicit migration/backup strategy |
| Fixture-first runnable starter | User requested a code skeleton for Codex, not an unverified live installation | Real adapter/lifecycle capabilities remain explicit implementation work |
| Native browser modules in starter | Keep demo runnable without a dependency install | Full UI can evolve with a build tool/framework after evaluating need |
| Original code-native concept plates | UI labels/states and exact control relationships matter | SVG/PNG and interactive HTML are reviewable; not claimed product screenshots |

## Open implementation choices to resolve from the target environment

- Exact published package name, distribution source, signing identity and release feed.
- Supported OMP version range and native runtime/control events.
- Source adapter compatibility and available evidence granularity.
- Platform-specific service management and authenticated launch mechanism.
- Race-safe filesystem confinement primitives for supported platforms.
- Update activation/restart behavior for each plugin source type.
- Any remote-access gateway and authorization model beyond the local owner.

These are implementation gates. They do not reopen the agreed product requirements or justify asking the user to configure every project manually.
