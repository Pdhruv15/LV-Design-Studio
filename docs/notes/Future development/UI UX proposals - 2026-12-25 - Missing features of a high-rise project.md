# Missing features of a high-rise project: proposal (2026-12-25)

Every item here changes a screen, a drawing or a report, so nothing visible is built yet.
All figures in the mockups are made up. Answer "go as recommended", or name the items to change.

Mockups (`docs/mockups/`, `.html` and `.png`):

1. `missing-features-1-load-assessment-mockup`
2. `missing-features-2-circuits-boards-sources-mockup`
3. `missing-features-3-single-line-diagram-mockup`
4. `missing-features-4-earthing-mockup`
5. `missing-features-5-boq-schedules-mockup`

## Decisions that touch safety (please read these)

| Item | Question | Recommendation |
|---|---|---|
| 14 | Should the diversity between the floors of a busbar riser also lower the demand of its source board? | A tick on the riser, off by default. Always on could count diversity twice where the board's own factor already allows for it. |
| 18, 51 | How do fire-only loads and standby units count? | One choice on the circuit: Always, Standby unit, Only in a fire. Neither of the last two is in the normal demand. Fire-only loads count in full on the generator, and the supply is also checked for a fire (fire loads plus what keeps running). Cables and breakers are always sized for the full current. |
| 25 | Which ratings for single cores in conduit (method B1)? | You type them from your copy of the standard or the cable maker. The app ships none: tables of standards are copyrighted. |
| 47 | Which breakers may be closed together? | An interlock group on incomers and couplers, "2 of 3 closed" by default. Loading and fault level are checked for each allowed position, the worst one governs. |
| 68 | May MV and LV share one common earth? | Offer it as a third arrangement, never as the default. It prints a note that the earth potential rise from an MV fault must be checked first. |

## Load assessment (mockup 1)

These join the staged tables planned on 2026-12-22, as columns and rows, not as new pages.

| Item | Recommendation | Calculation ready |
|---|---|---|
| 2 | Take flat types and quantities from the building levels; a typed quantity wins. | |
| 3 | A chiller line: cooling, TR, units, kW/TR. | Yes |
| 4 | Duty, Standby and kW-each columns; only duty units count. | |
| 5 | A diversity table by number of flats, shipped empty for you to fill. | |
| 6 | Compare without the car park (area and load) and print the basis. | |
| 7 | A Mechanical / service floor type that keeps its number. | |
| 10 | Groups assigned to transformers, whole or in part. | |
| 11 | A "can be shed" mark, and the loading with one transformer out after shedding. | |

## Circuits, boards and sources (mockup 2)

| Item | Recommendation | Calculation ready |
|---|---|---|
| 17 | Smallest cable per kind of feeder in the project settings, blank by default. | |
| 21 | Largest demand on a single-phase supply, blank by default. | |
| 22 | A typical board used many times. Boards changed by hand are listed before a change is applied, and kept. The largest piece of work in this list. | |
| 23 | 2-pole ELCB, on single-phase boards only. | |
| 27 | An editable table of capacitor bank widths, from your panel builder. | |
| 48, 49 | Generator and transformer links as items with breaker, cable or busbar trunking, and length. A generator may feed several boards. | Yes |
| 50 | "Other cables touching this one" on the circuit form. | Yes |
| 74 | Number of chargers and kW each on the circuit form; chargers listed on the circuit are already counted one by one. | Partly |

## Drawings (mockups 3 and 4)

| Item | Recommendation | Calculation ready |
|---|---|---|
| 32 | One floor drawn, marked "typical of". | |
| 33 | Equal floors in one box on the busbar riser diagram. | |
| 34 | A long busbar continues on a second row. | |
| 35 | Couplers drawn; on a separate sheet a mark "To MDB-2 through BC-1". | |
| 38, 39 | Draw the protective conductor from each star point to its board, with its own size. | |
| 42 | A main earth bar for emergency main boards. | |
| 44 | Leave out boards in another room and say so in a note. | |
| 45 | Soil resistivity and rods on the pit group, giving the calculated resistance beside the target. Blank soil gives no result. | Yes |
| 46 | One name: MET and the board name. | |
| 52 | Keep the floors typical and list the extra boards under the group. | |
| 56 | Check the smallest text; go one paper size up when it is under 1.8 mm. | |
| 57 (rest) | Move the surge symbol off "BUSBAR", the generator earth bar names and the riser labels off lines. | |
| 66 (rest) | Lines from the fire board to both supplies; boards fed straight from a main board stand beside it. | |
| 67 | One row and one sheet for equal floors. | |
| 70 | "63 A" and "mm²" everywhere; notes in capitals, units not. | |
| 80 | The surge device drawn once in the typical floor. | |

## Bill of quantities and sheets (mockup 5)

| Item | Recommendation |
|---|---|
| 62 (rest) | One count: "Sheet 3 of 12" in the title block, no page footer on drawing sheets. |
| 64 | Print a point column only when the board uses it; words in full. |
| 77 | Changeover switches, generator breaker and cables, transformer link, from the source items (48, 49). |
| 79 | A choice when exporting: Priced (as now) or Unpriced (blank rates, short descriptions). Totals are formulas in both. |

## Suggested order

1. Earthing schematic (38, 39, 42, 46): today it reads as if the fault returned through the soil.
2. Fire-only and standby circuits (18, 51), touching cables (50), riser tick (14).
3. Sources, couplers and their BOQ lines (35, 47, 48, 49, 77).
4. Typical floors on every drawing (32, 33, 52, 67, 80), then 34.
5. Unpriced BOQ and the load schedule sheet (64, 79).
6. Load assessment columns, with its stages (2 to 7, 10, 11).
7. Typical board (22), then the rest.
