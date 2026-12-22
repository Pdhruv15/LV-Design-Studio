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

## Still left out
Group quantities following Building information, shared services between buildings, removing the old building-type inputs.
