# MV side: editable tables (proposal, 2026-12-16)

Mockups: `docs/mockups/mv-side-tables-mockup.html` and `docs/mockups/mv-side-substation-rows-mockup.html` (+ `.png`). Names and figures are a made-up sample.

## Why

The MV side tab (v2.481) shows the substation schedule as a read-only table, with transformers and RMUs edited in separate cards further down and an RMU side panel. The user found this hard to edit and missed the right-click menus that the load schedule (Summary and SMDB) has.

## Proposal

The MV side page gets four sub-tabs, each one editable grid in the load schedule style:

1. **Substations**: one row per substation (loop, RMU, transformers, installed / firm N−1 kVA, connected and demand kW, PF, demand kVA, loading, N−1 loading, MV current, status), a total row, and four summary cards (load, transformers, MV supply, standby) in place of the load schedule's total summary. A left tree (grid → loop → substation → RMU / transformers) with a right-click menu: rename, add transformer / RMU, move to loop, order in ring, size transformers, duplicate, show on SLD, delete.
2. **Transformers**: one row per transformer, step-down (RMU) and step-up (generator / PV) alike: substation, RMU way, feeds, kVA from the market list (current size and the smallest size that passes N−1 are marked), ratio, direction, vector, Z %, type and cooling, tap, demand, loading, size needed. Right-click: use size needed, set kVA, same rating for substation, move, connect to RMU way, open the board's load schedule, details (F2).
3. **RMUs**: one row per RMU: substation, loop, configuration, feeds, kV, busbar A, kA · s, insulation, owner, normally open point, tee-off device and fuse / relay, checks (fault kA, ring current with one leg out, status). Right-click and F2 open the existing Edit RMU window (PR 1012). The RMU side panel goes.
4. **Grid & generators**: today's grid supply, loops, generators / sync panel and MV sources cards, unchanged.

## Decisions (recommended in brackets)

- D1 sub-tabs or one long page (sub-tabs)
- D2 left tree with right-click (yes)
- D3 step-up transformers listed on the Transformers tab (yes, also edited from their source)
- D4 new transformer fields: ratio, vector, Z %, type, cooling, tap (add now, with the defaults the fault study already uses)
- D5 RMU side panel (drop it; Edit RMU opens as a window)
- D6 summary cards under the substation table (four cards)

D3 and D4 overlap the transformer selection review running in another session; its answer may change the Transformers tab columns.

## Build steps (after approval)

1. Sub-tabs + Substations grid (editable name / loop) + summary cards.
2. Left tree and right-click menus.
3. Transformers grid with market kVA list; step-up rows.
4. New transformer fields (data model, fault study, BOQ, export).
5. RMUs grid; drop the side panel.

## Follow-up 2026-12-16: one row per transformer

Mockup: `docs/mockups/mv-side-substation-rows-mockup.html` (+ `.png`). The user chose rows over T1 / T2 / T3 columns: each transformer has its own row, and the substation, loop and RMU cells (and the substation totals) are merged over the rows they hold. Insert transformer below (right-click or ⌘↵) adds the next way with the same rating and a new main board, growing the RMU RRT → RRTT → RRTTT. An RMU takes up to 3 transformers (RRTTT, as `rmuWays` in calc/hvSupply.ts); a fourth starts a second RMU in the same substation. A Collapse toggle shows equal units as rating × qty. "Hide empty substations" is dropped: the last row is always blank for a new substation, and empty substations are removed when leaving the page (⌘Z restores). Decisions D7–D11 in the mockup.

## Follow-up 2026-12-16: plain cells and Edit dialogs

Cells read as plain text, vertically centred; hover shows a thin box; typing, double-click or F2 edits in place, and a short list opens only while a list cell is being edited. Full details are edited in Edit substation / Edit transformer / Edit RMU dialogs with input boxes of one size (D12).

## Answer 2026-12-16

D1–D12 approved as recommended. Build in small steps, one PR each, starting with the Substations tab.
