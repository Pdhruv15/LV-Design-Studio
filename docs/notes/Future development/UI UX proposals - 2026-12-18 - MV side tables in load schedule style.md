# MV side tables in the load schedule's form style (proposal, 2026-12-18)

Mockup: `docs/mockups/mv-side-ls-style-mockup.html` (+ `.png`). Today's tab, drawn from the code: `docs/mockups/mv-side-tables-today.png`. Names and figures are a made-up sample.

## Why

The user wants the MV side (substations, transformers, RMUs) to be managed in the same kind of table as the load schedule's "Connected load & MD" form: lined cells, grouped capital headings, list cells with their arrow, section rows, a total row, the project header, and the Add feeder / Spare / Space tool row. Today's MV tables are "very simple" and do not look like the earlier mockup (PR 1029).

What was found:

- The Substations tab (PR 1033) was built on a new table component (`SubstationGrid`, `.mv-grid`), not on the load schedule's grid (`ClassicGrid`, `.gx`). That table has no cell lines, small grey headings, no section rows, no visible list arrows, and no copy, paste, fill down or range select.
- The earlier mockup was drawn in a light page style with blue buttons that the app does not have. It could never be matched exactly.
- The Transformers tab still shows the old cards. Step 3, the Transformers grid in the `SubstationGrid` style, is being built in another worktree and is not yet committed. The RMUs tab is a list with the Edit RMU form beside it. Grid & generators is cards.

This mockup is drawn with the app's own stylesheet (Graphite dark tokens and the load schedule's `.gx`, `.md-*`, `.ls-*` rules). A built tab can be rendered from the code the same way as the "today" picture and compared with it. Each build PR should include that picture.

## Proposal

All four tabs use the load schedule's grid, with the MD form's frame:

- **Tab row**: Substations (5) | Transformers (14) | RMUs (5) | Grid & generators, in the load schedule's tab style, then loop chips (All loops, Loop A, Loop B) like the board chips.
- **Header**: project, owner, consultant, area, plot, location and revision, from the same Form details as the MD form; the bold line names the MV supply.
- **Tool row**: Add substation · + Transformer / + RMU / + Loop · Collapse to substations · Size all transformers.
- **Grid**: one row per transformer, with merged substation, ring order, RMU and substation-total cells. Amber loop section rows carry the feed and ring cable, each loop has a grey loop total, and there is a bold total row. The last row is blank for a new substation, and a bin at each row end removes it.
- **List cells always show their arrow** (ring order, RMU config, rating kVA, feeds). Grey cells are worked out.
- **Footer** lines in place of the four cards: installed, maximum demand, loading, MV current, standby.
- **Right-click** keeps the PR 1044 menu and adds Set rating ›, Same rating in substation, Use size needed, Move to loop ›, Copy, Paste and Fill down.
- **Transformers**: step-down / step-up / intake section rows; kVA, ratio, vector, Z %, type, cooling, tap, feeds; demand, loading, size needed, LV fault kA.
- **RMUs**: a section row per loop; config and ratings, ring in / out, N/O point, tee-offs, fuse / relay, owner; checks (fault kA against rating, ring current with one leg out against the cable).
- **Grid & generators**: two grids, MV sources (grid, generators with the sync panel total, renewables and storage) and MV loops.

The mockup lists how each cell is edited (type-in, list, worked out).

## Decisions (recommended in brackets)

- N1 grid behind the MV tables (the load schedule's ClassicGrid)
- N2 list cells show their arrow always, replacing D12's plain text (yes)
- N3 project header from Form details (yes)
- N4 loops as section rows + loop chips, no Loop column (yes)
- N5 footer lines in place of the four summary cards (yes)
- N6 Grid & generators as two grids (yes)
- N7 the Transformers grid being built in the old style (stop it, build on the load schedule grid)
- N8 Excel / PDF of these schedules in the same layout (later, own black-and-white mockup)

## Build steps (after approval, one PR each)

1. MV schedule models on the load schedule grid; Substations tab with tab row, loop chips, header, loop section rows and footer (replaces `SubstationGrid`, keeps the menus and Edit windows).
2. Transformers tab (takes over step 3).
3. RMUs tab; the RMU list and side form go.
4. Grid & generators: MV sources and MV loops grids.
5. Ribbon tools on the MV side (Add, Delete, Fill down, Edit row), as on the load schedule.

## Answer 2026-12-18

N1–N8 approved as recommended ("Go ahead with recommendationed"). The Transformers grid being built in the old table style stops (N7); step 1 (Substations tab on the load schedule grid) starts.
