# UI UX proposal – CAD paper and scale (2026-12-07)

Status: **Approved 2026-12-07** (D1–D5 as recommended). To be built in one PR. **Built in PR 909 (v2.418).**

Batch 5 of the drafting commands proposal (9 Nov 2026), redrawn on the app of 7 Dec 2026: RESCALE resizes what is drawn for a new scale, ANNOCHECK finds text that will print too small.

Mockup: `docs/mockups/cad-paper-scale-mockup.html` (image: `cad-paper-scale-mockup.png`).

![Design CAD: paper and scale (batch 5)](../../mockups/cad-paper-scale-mockup.png)

## What the app does today

| | Today |
|---|---|
| Annotation setting | One per project: `cadAnno: { textMm, scale }`, default 2.5 mm at 1:100 (`cadAnnotate.ts`: `annoOf`, `unitsPerPaperMm`, `textUnits`). It is set only in the Annotate panel ("Text height (paper mm)", "For plans at" 1:50 / 100 / 200 / 500) and by TH (`New text N mm on paper at 1:S`). |
| Size when drawn | New text, notes, dimensions (style mm × k), multileaders and revision clouds take their size from it **when drawn**. Changing the scale later does not resize what is already drawn. |
| Sizes stored on objects | Text, mtext and dimension `h`, mtext `w`, `cloud`, `ml.size / land / gap`, dimension `look` (`src/types.ts`). Room tags, north arrow, keynotes, DTAG tags and text frames are drawn at the text height of that moment. |
| Hatch spacing | **Live, not stored.** The hatch keeps its spacing in paper mm (`HatchSpec.scale`) and `placedLines` turns it into drawing units with the current annotation scale every time it is drawn (screen, plan sheets, SAVE). So a hatch already follows a new annotation scale by itself; RESCALE has nothing to change on it. |
| Heights offered | The ISO series `ISO_TEXT_MM = [1.8, 2.5, 3.5, 5, 7, 10, 14, 20]` (`cadText.ts`); TH (A1) is built. |
| Paper and scale | Layout viewports have their own scale (`planViewports.ts`, 1:20 to 1:1000); layout papers are A4 to A0 (`drawingLayouts.ts`); plan sheets have a size and a scale (`drawingSet.ts`, `planLayout.ts`). |
| Warning today | Page setup of a **plan sheet** (`PlotDialogs.tsx`, `drawnTextMm` in `planLayout.ts`) warns when the sheet has drawn texts or dimensions, "Print drawn work" is on, and the sheet's scale differs from the project's annotation scale: `⚠ Text was drawn for 1:100; this sheet is 1:200, so 2.5 mm text prints 1.3 mm.` It reads the one project setting, not each text, and says nothing about layout viewports or the 1.8 mm floor. |
| Several scales | Annotative objects with several scales (S17: CANNOSCALE, OBJECTSCALE, status-bar scale button) are not built. |
| Results | Design CAD has no results panel with zoom-to. Results go to the command history. |

## The commands

Item numbers B2 to B4 are those of the drafting proposal (Group B). The decisions further down are Decision D1 to D5.

| # | Command | Prompts | Result |
|---|---|---|---|
| B2 | **RESCALE**, ANNORESCALE | `RESCALE  From 1:<100> to 1:<200>:` (From defaults to the project's annotation scale) → `RESCALE  [All annotation/Selection] <All>:` | Resizes what is drawn about each object's own anchor so it prints the same mm at the new scale: texts and notes (height, note width), dimensions (their look: text, arrows, offsets), leaders and multileaders, room tags, keynotes, DTAG tags, text frames and revision clouds (arc length). Sets the annotation scale to 1:200. One undo step: `RESCALE  214 objects resized for 1:200 (120 texts, 40 dimensions, 12 leaders, 30 tags, 10 keynotes, 2 clouds) · ⌘Z to undo`. Hatch spacing is not counted: it follows the scale by itself (see above). Left alone and said: north arrows and symbols drawn as lines (`· 1 north arrow left: redraw it at 1:200`). Never touches walls, trays, routes, devices or the opened drawing. |
| B3 | **ANNOCHECK**, CHECKTEXT | `ANNOCHECK  Check [Each layout/Paper and scale] <Each layout>:` → (Paper and scale: `Paper [A0/A1/A2/A3/A4] <A1>:` → `Print scale 1:<100>:`) → `ANNOCHECK  Smallest text [1.8/2.5] <1.8>:` | Lists in the command history, numbered: texts that print below the minimum (`3  "DB-GF1/L3" prints 1.25 mm (layout A3 GF, 1:200)`), heights outside the ISO series, mixed heights on one layer, texts overlapping texts or devices, dimensions whose text was typed over. Then `ANNOCHECK  42 findings. [Next/Zoom to n/Pick all/Fix/Done] <Next>:`. Next zooms to the next one and picks it; Pick all picks them all (for TH or RESCALE); Fix sets the too-small texts to the smallest ISO height that prints at the minimum, one undo step. Nothing found: `ANNOCHECK  Every text prints at 1.8 mm or more.` |
| B4 | Text style per paper | — | Not in this batch (Decision D4). |

Printed size used: printed mm = height in drawing units × metres per unit × 1000 ÷ print scale. For a layout it is the viewport's scale; for Paper and scale it is the scale typed.

## Right-click and ribbon

None. Typed commands only. The Annotate panel's "For plans at" stays as it is.

## What changes, what stays

- **Changes:** the two commands above.
- **Stays:** the Annotate panel, TH, Page setup and its warning, S17 (not built), everything else. Plots and PDFs stay black-and-white.

## How it would be built (after approval)

One PR. Pure functions in `src/model/cadRescale.ts` (`rescaleItems`, `printedMm`, `annoFindings`) with unit tests, the commands and their prompts in `cadCommands.ts` and `CadPage.tsx`, a version and a What's new entry.

## Decisions

- **D1. Scale model:** build on today's one annotation scale per project now, and leave annotative objects with several scales (S17) for later (recommended); or build S17 first. **Approved.**
- **D2. ANNOCHECK results:** in the command history, numbered, with Next / Zoom to n / Pick all / Fix (recommended); or a new results panel (a UI change). **Approved.**
- **D3. Smallest text:** 1.8 mm by default, with 2.5 mm as the option for authority submissions (recommended); or 2.5 mm by default. **Approved.**
- **D4. Text style per paper (B4):** not now (recommended); or add heights per paper to the Text style dialog. **Approved.**
- **D5. Ribbon:** none; typed commands, and the Annotate panel's "For plans at" stays as it is (recommended); or a RESCALE button beside "For plans at". **Approved.**
