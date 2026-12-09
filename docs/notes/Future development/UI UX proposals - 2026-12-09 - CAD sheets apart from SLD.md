# UI UX proposals — 2026-12-09 — CAD sheets apart from SLD

Status: **approved 2026-12-09 (1 = B, 2 and 3 as proposed); built in v2.446; board sheets too, v2.447.**

Reported by the user: in Design CAD → Sheets, creating CAD sheets is mixed up with SLD sheets. The data-loss part (automatic SLD sets deleted plan, riser and earthing sheets) is fixed separately (fix/split-keeps-plan-sheets, v2.443). The three items below change what is on screen, so they wait for a decision.

## 1. Side by side on a plan sheet shows the SLD

Today: `CadSheets.tsx` passes one `design` (the `SystemDiagram`, with sheet outlines) to `SheetWorkspace` for every sheet. On a plan sheet with Side by side on, the one-line diagram sits next to a floor plan.

Proposed:
- **A (recommended)** — on a plan sheet, Side by side shows the level's model plan (the Design CAD canvas for that building and level), read-only, so you can see what the viewports show.
- **B** — on a plan sheet, Side by side is off and its ribbon button is greyed out with the tooltip "Only for SLD sheets".

## 2. SLD-only settings on a plan sheet

Today the settings panel of a plan sheet shows:
- **Cable text** (auto / numbers / full description): this setting does not change a plan sheet.
- **Values printed (view)** (Load, Fault levels, Voltage drop, Submission): this does not change a plan sheet either.
- **Notes on this sheet**: the hint says "Printed in the NOTES box after the project's SLD notes". Plan sheets do print these notes, but after the project notes and the plan's own notes.

Proposed: hide Cable text and Values printed when `s.kind === 'plan'` (and on riser and earthing sheets, where they also do nothing — to be checked per kind before building). Change the Notes hint on plan sheets to "Printed in the NOTES box after the project's notes."

## 3. One mixed "+ New sheet" menu

Today: the menu lists SLD, board, legend, riser, DB riser, earthing riser, floor earthing, earthing schematic, the four plan types and Split all panels, without headings. The sheet list beside it is grouped SLD / Riser / Earthing / Plans.

Proposed: the same entries under four small headings matching the list: **SLD** (panel and branch, empty, legend, board sheets, split all panels), **Riser** (riser diagram, individual feeders, DB riser), **Earthing** (earthing riser, floor earthing, schematic), **Plans** (lighting, power, ELV, containment — all levels). Entries keep their wording; only the headings are new.

## Decisions needed

1. Side by side on plan sheets: A or B?
2. Hide the SLD-only settings on plan sheets (and riser/earthing)?
3. Headings in the "+ New sheet" menu?
