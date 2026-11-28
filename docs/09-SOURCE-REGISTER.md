# Source register and design inspiration

Reviewed for this brief on **28 November 2026**. These are primary documentation/repositories. Their current branches and hosted pages can change; Codex must inspect the installed version before binding an adapter to an API. The product rules in this package are design decisions, not claims that the references already implement Canopy.

## OMP and runtime integration

| Source | What it grounds | Implementation implication |
| --- | --- | --- |
| [OMP extension guide](https://github.com/can1357/oh-my-pi/blob/main/docs/extensions.md) | Extension registration and runtime integration surface | Verify real exported APIs/events before writing the thin adapter |
| [OMP extension loading](https://github.com/can1357/oh-my-pi/blob/main/docs/extension-loading.md) | Discovery/manifest/loading and restart behavior | Keep global loading and session restart in lifecycle planning |
| [OMP plugin installer](https://github.com/can1357/oh-my-pi/blob/main/docs/plugin-manager-installer-plumbing.md) | Source-specific install, update and uninstall mechanics | Do not assume flags, scopes or dry-run support are universal |
| [OMP marketplace](https://github.com/can1357/oh-my-pi/blob/main/docs/marketplace.md) | Marketplace commands and supported scope/preview behavior | Use an adapter matched to the observed installation source |
| [OMP CLI reference](https://github.com/can1357/oh-my-pi/blob/main/docs/cli-reference.md) | Public command grammar | Keep proposed `/wbs` commands distinct from existing OMP CLI |
| [Pi Tasks](https://github.com/nczz/pi-tasks) | Task-source state/export and task/evidence authority | Preserve source ownership; do not invent historical events from one snapshot |
| [OMP stats](https://github.com/can1357/oh-my-pi/blob/main/packages/stats/README.md) | Usage/cost observation and estimate distinctions | Label estimated costs and missing observations |
| [Node 24 TypeScript](https://nodejs.org/docs/latest-v24.x/api/typescript.html) | Native type stripping and its limitations | Starter runs erasable TS; release still needs static type checking and a packaging strategy |
| [Node 24 SQLite](https://nodejs.org/docs/latest-v24.x/api/sqlite.html) | Built-in SQLite adapter | Verify runtime support; supplied starter tested on Node 24.22.3 |
| [SSE / EventSource](https://html.spec.whatwg.org/multipage/server-sent-events.html) | Event IDs and reconnect transport behavior | Add service-level journal/cursor retention and resnapshot rules |
| [SQLite WAL](https://www.sqlite.org/wal.html) | SQLite read/write behavior and operational constraints | Use consistent backups/migrations and one controlled writer |
| [Git log](https://git-scm.com/docs/git-log) | Commit author/committer metadata and history | Keep local commit timestamps distinct from dashboard observation and push events |
| [GitHub webhook events](https://docs.github.com/en/webhooks/webhook-events-and-payloads#push) | Provider push-event payloads | A last-recorded-push observation needs a qualified event/provider source; do not infer it from a commit |

The packaged starter's specific interfaces are Canopy contracts, not copied OMP SDK definitions. The real adapter is intentionally unsupported until verified and implemented. For install/update/uninstall command details, see `LIFECYCLE.md`.

## Inspiration translated into Canopy

| Inspiration supplied by the user | Reference | Adopted pattern | Boundary |
| --- | --- | --- | --- |
| AnyPS5 | [Repository](https://github.com/boykopovar/AnyPS5), [progress](https://boykopovar.github.io/AnyPS5/progress.html), [history](https://boykopovar.github.io/AnyPS5/history.html) | Grouped completion cells, exact counts, separate scope/progress history | Its generated progress page is not evidence of a live webhook architecture |
| CodeCharta | [Repository](https://github.com/MaibornWolff/codecharta), [code-map docs](https://codecharta.com/docs/visualization/user-controls/code-map/) | Linked selection, hierarchical focus, optional separate code-structure exploration | Code structure/LOC does not define work completion; 3D is optional |
| Codecov | [Self-hosted repository](https://github.com/codecov/self-hosted), [graphs](https://docs.codecov.com/docs/graphs) | Hierarchical coverage drilldown and explicit metric basis | Coverage is one evidence dimension; deployment examples are not a chart SDK |
| GitHub Next | [Repository visualization](https://githubnext.com/projects/repo-visualization/) | Repository shape and artifact context | Archived prototype is inspiration, not a production dependency |
| NDepend | [Treemap documentation](https://www.ndepend.com/docs/treemap-visualization-of-code-metrics) | Linked highlighting and focused hierarchy/map views | Separate size/color meanings; no opaque inferred health score |
| gh-skyline | [Repository](https://github.com/github/gh-skyline) | Optional activity retrospective and terminal-friendly summaries | Contribution history is activity, not acceptance |
| CodeScene | [Hotspot guide](https://docs.enterprise.codescene.io/latest/guides/technical/hotspots.html) | Explainable lenses for concentrated blockers/retries/evidence gaps | Only compute supported metrics; do not treat churn as progress |
| Gource | [Repository](https://github.com/acaudwell/Gource) | Controlled event replay with a stable structural view | Historical replay never re-executes commands or mutates live work |
| Can I Use | [Support matrix example](https://caniuse.com/css-grid) | Readable explicit full/partial/unknown states | Partial readiness does not satisfy a required gate |
| Kangax compatibility tables | [ECMAScript table](https://compat-table.github.io/compat-table/es6/) | Grouped dimensions and detailed subtests/notes | Runtime capability matrix is separate from task acceptance |

The supplied inspiration list is reproduced as plain text in `reference/Design-Inspiration.txt`. No screenshots, artwork or implementation code from the inspiration projects are bundled. Canopy's editable concept plates and interactive reference are original UI designs informed by these interaction patterns.
