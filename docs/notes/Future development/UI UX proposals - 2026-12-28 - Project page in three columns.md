# Project page in three columns

Status: approved and built 2026-12-28 (v2.715).
Second version: the user asked for a close match to the start screen (`Launchpad`).

Mockup: `docs/mockups/project-page-three-columns-mockup.html` (+ `.png`).

| Column | Content |
|---|---|
| Left, 330 px, full height | Design stage list, checklist under the selected stage, Issue / Back at the foot |
| Middle, centred, 720 px | Project name, next step (the whole card is the button, like Continue), headline figures, To do, then buttons for Scope and deliverables, Project folder, More figures |
| Right, 310 px | Status (saved, calculated, Edit details, 1-page PDF summary), Load by type, Transformer loading, then Modifications and Submissions when the project has them |

- The middle is 720 px, not the start screen's 560 px, so To do lines fit.
- Scope and deliverables, Project folder and More figures open below their buttons.
- When the middle is taller than the window it starts at the top and the page scrolls.
- Under 1150 px the right cards move to a row below; under 760 px one column. Same limits as the start screen.
- A project with no loads: the three "Start from" cards take the place of the figures.
- The content of the 1-page PDF summary does not change.

Files changed: `src/components/docs/ProjectDashboard.tsx`, `src/styles.css`, `ProjectDashboard.test.tsx`.
