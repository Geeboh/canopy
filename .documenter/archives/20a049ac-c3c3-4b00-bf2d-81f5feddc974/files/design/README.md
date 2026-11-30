# Design references

- **canopy-concept.html** — Exported interactive dashboard reference. Open it in a modern browser. It contains portfolio/project navigation, Overview, WBS/map/readiness, workers/usage/history, settings inheritance, Administration, remote-folder fixtures, onboarding and simulated updates. All measurements and host operations are illustrative.
- **concept-screens.png** — Contact sheet for the four original UI concept plates.
- **01-portfolio.svg / .png** — Portfolio structure and project summaries.
- **02-project-workspace.svg / .png** — WBS and acceptance/evidence inspector.
- **03-settings-administration.svg / .png** — Per-control inheritance and scoped recovery/update actions.
- **04-onboarding-import.svg / .png** — One global installation, dashboard setup and root-bound import.
- **05-project-overview.svg / .png** — Ownership, lifecycle, Git activity and comparable file/size measurements.
- **tokens.json** — Product palette and base layout/type guidance for implementation.
- **generate-concept-art.py** — Reproducible editable vector/raster plate generator; requires Pillow and DejaVu Sans fonts (adjust font path for another system).

The plates are designed UI references, **not browser screenshots and not evidence of a running OMP integration**. Their example values are fictional and may differ from the interactive reference. The interactive reference demonstrates behavior; the specification determines production semantics. Both light and dark appearance are covered by the product tokens. Static plates intentionally use the light appearance for review.

The interactive export uses a self-contained document/iframe with embedded application code. An optional decorative brand icon may rely on the exported runtime; core reference interactions do not need an OMP connection. The production UI must be built as part of the actual service and must not retain a simulation label while running real data, or remove that label while using fixtures.

## Visual principles

1. A calm, compact operational dashboard with one strong green action color.
2. Status is text plus restrained color; no unlabeled red/green meaning.
3. Work counts have an explicit basis, and undefined scope remains visible.
4. A shared inspector provides detail without crowding every row or tile.
5. Configuration always shows where a value comes from and what restoring changes.
6. Host, project and global installation scopes remain visible during consequential actions.
7. Unknown, stale, partial and unsupported are ordinary designed states.
8. Keep normal operations in the dashboard after initial global installation.
