# Load assessment stages after the group sheets — plan and decisions (2026-12-22)

Replaces the earlier steps 2 and 3 in `Load assessment group sheets - steps 2 and 3.md`.
Mockup: `docs/mockups/load-assessment-stages-mockup.html` (+ `.png`); all figures in it are made up.

## Order (each stage one PR, built in this order)
1. Site load summary (whole site, ends in the site maximum demand kVA)
2. Transformer selection from the total kVA (options table, the engineer picks the row)
3. Number of substations (options table, then the split of each group between substations)
4. LV panels (substation → transformers → MDB → LV panels / essential board; load lines placed on panels)

Every stage is a full table like the group sheets and the Load Schedule (Excel keys, copy/paste, drop-downs,
double-click opens a tabbed dialog); settings are rows of a Basis table, not separate fields.

## Decisions ("go as recommended", 2026-12-22)
- Q1 Standby: one standby transformer per substation (drop-down in the stage 3 Basis: per substation / for the site / none).
- Q2 Excel: export a workbook with live formulas (one sheet per stage + Basis + groups); Import reads only the boxed (typed) cells.
- Q3 Excel colour: black and white, typed cells boxed, no fill.
- Q4 Defaults in the Basis tables: 3 transformers per room, 65 kA LV board rating (placeholders, editable).
- Q5 Lines are per group and substation; a services group can be split by item with a tick.

## Stage 4 as approved ("build it as drawn", 2026-12-28)
Mockups: `docs/mockups/load-assessment-lv-panels-mockup.png` and `load-assessment-lv-panels-result-mockup.png`; all figures are made up.
- One main LV panel per substation, with a busbar section (a main board in the app) per duty transformer.
- The standby transformer has no board of its own: a normally open, interlocked breaker to each section.
- The normal and the essential part of a line have their own panels; a line can be divided into equal parts.
- Substations, main boards and load lines open and close; a closed row keeps its totals and warnings.
- "Create boards on the SLD" again updates only the boards it made; your own feeders stay.
- Next: double-click window per row, and Export to Excel as one workbook with live formulas (Q2).

## Still left out
Group quantities following Building information, shared services between buildings, removing the old building-type inputs.
