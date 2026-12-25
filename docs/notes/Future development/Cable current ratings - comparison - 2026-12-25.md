# Built-in cable current ratings compared with a published table (2026-12-25)

Status: awaiting a decision. No rating was changed.

**Question.** The app's built-in current ratings (`REFERENCE_CABLE_TABLE` in `src/calc/cableTable.ts`) are marked "approximate". Are they on the safe side? They are used until the LV Database (Cables.xlsx) or the project gives its own rows. They stand for a 4-core copper XLPE armoured cable in free air at 30 °C, 90 °C conductor.

## What was compared

| Source | Read? | Used |
|---|---|---|
| BS 7671:2008 + A1:2011, Table 4E4A, method E, one three-core or four-core cable, 30 °C | Yes, as reprinted in two suppliers' datasheets, which agree on every size ([datasheet 1](https://www.tlc-direct.co.uk/Technical/DataSheets/Cable/694_X_Data.pdf), [datasheet 2](https://edwardes.co.uk/storage/products/2016/03/15/1ykr2d561vztko0q.pdf), which names only the 17th edition) | Yes |
| IEC 60364-5-52, Table B.52.12, method E | **No.** No copy could be opened | **Not verified** |
| The current edition of BS 7671 | **No** | **Not verified** |

The table's values are not repeated here (copyright): only the difference is given.

## Result

App rating against Table 4E4A, three loaded conductors:

| Sizes (mm²) | App rating is | Safe side? |
|---|---|---|
| 1.5 to 6 | 4 to 9 % higher (most at 2.5) | No |
| 10 to 35 | 3 to 6 % higher | No |
| 50 to 120 | 0 to 2 % higher | About equal |
| 150 to 300 | 3 to 4 % lower | Yes |

Against the column for two loaded conductors (single-phase, two-core), the app is 8 to 18 % lower on every size, so it is on the safe side there.

## Where it changes a breaker

The largest standard breaker with In ≤ Iz, for one cable with no grouping factor, using the app's own ambient factors:

| Ambient | Size (mm²) | App allows | Table 4E4A allows |
|---|---|---|---|
| 30 °C | 10 | 80 A | 63 A |
| 30 °C | 16 | 100 A | 80 A |
| 30 °C | 50 | 200 A | 160 A |
| 30 °C | 150 | 315 A | 400 A |
| 40 °C | 2.5 | 32 A | 25 A |
| 40 °C | 25 | 125 A | 100 A |
| 50 °C | 95 | 250 A | 200 A |
| 50 °C | 300 | 400 A | 500 A |

Other sizes give the same breaker at these three temperatures. A grouping factor moves these limits.

## Not verified

- A value of 31 A for 2.5 mm² was quoted to us as IEC Table B.52.12. It could not be checked. The app holds 36 A; Table 4E4A is about 8 % below the app's value.
- Whether the IEC and BS tables agree for these sizes. They may not: Table 4E4A is for armoured cable.

## Decision needed

1. **Keep** the ratings and the "approximate" note.
2. **Lower only the sizes that are too high** (1.5 to 120 mm²) to values from a source we may use. Existing projects on the built-in data could then show circuits that fail.
3. **Use a manufacturer's data** for the whole table, with written permission or under a licence that allows it. This gives a named source for reports.

Recommended: option 3. Until then, name a manufacturer and its document in Cables.xlsx for any project that is submitted. Whichever is chosen, someone with a licensed copy of IEC 60364-5-52 should first check Table B.52.12.
