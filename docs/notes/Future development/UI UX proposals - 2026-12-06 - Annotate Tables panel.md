# UI / UX proposal — Design CAD Annotate: Tables panel (2026-12-06)

Status: **approved 2026-12-06** — the user took the recommendation on each of A–E: the panel after Tags, a dialog for Table, the symbol legend first, Update tables by hand with a "needs update" mark, and Count and Lengths on the panel. Built in the three PRs below, in order.

The approved Annotate plan (2026-11-23) is built: Text, Dimensions, Leaders, Tags, Markup and Centre lines (PRs 783, 808, 818, 825, 828, 887, 890 and 898). The 2026-11-08 proposal and mockup (`docs/mockups/cad-annotate-tab-mockup.html`) also had a **Tables** panel: Table, From project data… and Update tables. It was never approved. This note proposes it, starting from the tools the app already has.

## What exists today

| Tool | Where | What it makes |
|---|---|---|
| LEGEND, NOTES | Output → Layout viewports (layout tab only) | Paper tables on a plan sheet's layout. The legend is live: its rows follow the sheet's symbols (`src/model/sheetTables.ts`). |
| COUNT | Typed only | Counts the objects picked by kind and block name; writes the count as a drawn table, or copies it (`countRows`, `drawnTable` in `src/model/cadLengthTools.ts`). |
| LENSUM | Typed only | Adds up the lengths of trays, routes and lines by tray, route and layer, as a drawn table or copied. |
| ATTEXT | Typed only | The attributes of every block, to CSV or Excel (no drawn table). |
| KN (Keynote) | Annotate → Tags | Numbered keynotes with a keynote legend. |

A drawn table today is lines and texts on LV-ANNO, made by `drawnTable`. It does not know where its rows came from, so it cannot be updated.

## Proposal

A **Tables** panel on the Annotate sub-tab, after Tags and before Markup. Its buttons are the existing kinds (one big tool, small tools). Plain-language layout:

- **Table ▾** (big): click where the table's top left corner goes; a small dialog asks for the rows, the columns and a heading. The cells are texts, edited in place with ED or a double-click, as any text. The arrow lists the tables made from data (below).
- **From project data… (small):** a dialog to choose:
  - **Symbol legend**: the device symbols on this level, with a count each (recommended first).
  - **Board schedule**: the boards on this level, with rating and fed-from.
  - **Circuit list**: the circuits of a board on this level.
  - **Cable schedule**: the cables of this level, with size, length and route.
  - Each is drawn as a table in model space on LV-ANNO, at the current text style and the annotation scale.
- **Update tables (small):** redraws every linked table that is out of date in one undo step. A linked table that no longer matches the project shows a "needs update" mark (↻, as device tags have) until then.
- **Count (small)** and **Lengths (small):** today's COUNT and LENSUM, now on the ribbon. Same behaviour.
- LEGEND and NOTES stay where they are (paper tables on a layout).

What is drawn: lines and texts on LV-ANNO, black on plan sheets, saved to DXF and DWG as lines and text (no change to the Rust writer). A linked table also stores its source (kind, level, board) on the drawing, so Update tables can redraw it.

Width: one panel with one big and four small tools named beside their icons, about 230 px wider (estimated from `styles.css`). Annotate stays inside a 1,366 px window with labels off; with Show labels it may need its own sub-tab, as Output did.

## Suggested order (one PR each)

1. The panel with Table (typed cells), Count and Lengths.
2. Symbol legend from project data, linked, with the "needs update" mark and Update tables.
3. Board schedule, circuit list and cable schedule.

## Decisions for the user

A. Approve the **Tables** panel on Annotate, after Tags (recommended), or put it elsewhere?
B. **Table**: a dialog for rows, columns and heading (recommended), or the command line only?
C. Which **linked table** first: symbol legend (recommended), board schedule, circuit list or cable schedule? This was open question 2 of the 2026-11-08 note.
D. **Updating linked tables**: a "needs update" mark and Update tables by hand (recommended, as device tags work), or redraw them by themselves whenever the project changes?
E. Put **Count** and **Lengths** on the panel (recommended), or leave them typed only?
