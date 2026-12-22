# Load assessment group sheets — steps 2 and 3 (waiting for the user's input)

> Superseded on 2026-12-22 by `Load assessment stages - plan and decisions.md` (new order, Excel-like tables).

Step 1 (calculate the load on group sheets) is built in v2.553. The mockup that was approved is
`docs/mockups/load-assessment-sheet-tables-mockup.html` (the `.png` beside it); its sample figures are made up.

## Step 2 — Split the load to substations and transformers (not built)
- A "Split" tab: each group, or each item of a services group, gets a share per substation (most rows 100 % to one).
- Per substation: coincidence (default from the supply settings), maximum demand, transformers by the existing rules
  (loading limit, N+1), essential kVA for the standby generator.

## Step 3 — Assign to MDB and LV panels (not built)
- A "Panels" tab: each step-2 item gets an MDB and an LV panel from menus listing the project's boards; unassigned items
  are listed until placed; the supply tree (substation → transformer → MDB → LV panel) adds itself up.
- Create MDB + feeders then builds each MDB with its LV panels as feeders.

## Also left out of step 1
- Group quantity, unit mix and areas following Building information (the link strip is hidden on group sheets).
- A shared service split between buildings (chillers, pumps, lifts) with a stated basis.
- A dedicated Excel export of the group sheets; the Design Basis and concept report list the groups.
- Removing the old building-type inputs once nobody needs the "Switch" path.

Decisions given by the user: a group is a class of similar load (not a floor); the sheets replace the old card page;
Demand factor is a single column.
