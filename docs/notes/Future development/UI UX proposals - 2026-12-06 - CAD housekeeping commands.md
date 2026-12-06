# UI UX proposal – CAD housekeeping commands (2026-12-06)

Status: **Approved 2026-12-06** ("go with recommended": D1–D5 as recommended). To be built in two PRs. **PR 1 built (v2.391).** **PR 2 built (v2.400).**

Batch 6 of the drafting commands proposal (9 Nov 2026), redrawn on the app of 6 Dec 2026: layers, clean-up, measure, text, crossovers and switch control.

Mockup: `docs/mockups/cad-housekeeping-mockup.html` (image: `cad-housekeeping-mockup.png`).

![Design CAD: housekeeping commands (batch 6)](../../mockups/cad-housekeeping-mockup.png)

## What the app does today

| | Today |
|---|---|
| Layers | Each drawing has a current layer (`currentLayerOf`, default `LV-SKETCH`, `src/model/cadLayerState.ts`). Layers are drawn, architect's or reference. The architect's layers refuse rename and delete and take only On, Freeze, Lock and colour. LAYISO, LAYUNISO and LAYMCUR exist (`cadCommands.ts`). The Properties palette has an "Object layer" list (`CadProperties.tsx`), off for trays and cable routes ("Trays and cable routes stay on their own layers"). No command moves picked objects to the current layer, copies them to a layer, merges layers or steps through them. |
| Measure | DI prints `Distance = 4.20 m, Angle = 30.00°, ΔX = …, ΔY = …`. Quick measure gives length and area. No point readout, no angle between two lines. |
| Duplicates | Nothing finds duplicate or overlapping lines. JOIN has a tolerance (`join` in `cadEdit.ts`). Trays are on `E-TRAY` (with `tray`), routes on `E-CABLE` (with `cable.feederId`). |
| Text | No tool totals numbers in texts. Notes are `kind: 'mtext'` with paragraphs (`cadMtext.ts`); nothing joins single-line texts into one. |
| Crossovers | Crossing points exist (`crossingsOf`, `linesCross`) and BREAK cuts gaps. Nothing draws a jump arc. |
| Switches | Library switches (`switch`, `switch-2way`, `dimmer`, …; group Switches, `cadDevices.ts`) may name the circuit they serve. Nothing links a switch to the lights it controls, in the model or on the drawing. |
| Menus | The drawn-object menu (`drawnMenu`, `cadDrawnObjectMenu.ts`) has no Layer submenu. The blank-canvas menu is `blankMenu` in `cadContextMenu.ts`. |

## The commands

Item numbers D1–D6, A12, A13, C7 and C8 are those of the drafting proposal (Group D, A, C). The decisions further down are Decision D1–D5.

| # | Command | Prompts | Result |
|---|---|---|---|
| D1 | **LAYCUR** | `LAYCUR  Select objects:` (current selection if any) | Moves them to the current layer, one undo step: `LAYCUR  6 objects moved to E-LIGHT`. Trays and routes are left: `· 2 trays and routes stay on their own layers`. Objects of the opened drawing are left (they are not drawn objects). |
| D2 | **COPYTOLAYER** | `COPYTOLAYER  Select objects:` → `COPYTOLAYER  Layer name or [Pick an object] <E-LIGHT>:` (default the current layer; P = click an object on the layer) | Copies in place to that layer: `COPYTOLAYER  6 objects copied to E-POWER`. An unknown name: `COPYTOLAYER  No layer E-POWR. [Create/Retype] <Retype>:`. Trays and routes left, as LAYCUR. |
| D3 | **LAYMRG** | `LAYMRG  Select an object on the layer to merge:` (or type `N` for a name) → `LAYMRG  Select an object on the layer to merge into:` → `LAYMRG  Merge 14 objects of E-TEMP into E-LIGHT and remove E-TEMP? [Yes/No] <No>:` | One undo step: `LAYMRG  E-TEMP merged into E-LIGHT (14 objects); E-TEMP removed`. Refused: the architect's layers (`LAYMRG  The architect's layers cannot be merged.`), E-TRAY, E-CABLE, LV-ANNO as the layer merged away, and the current layer (the message the delete refusal already uses). |
| D4 | **LAYWALK** | `LAYWALK  E-LIGHT (3 of 12) [Next/Previous/Done] <Next>:` | Shows one layer at a time (drawn and the architect's), as Isolate does; Done keeps that view, Esc puts every layer back as it was. |
| D5 | **OVERKILL** | `OVERKILL  Select objects or Enter for all drawn lines:` → `OVERKILL  Tolerance <1 mm>:` | Removes lines lying on others (same ends within the tolerance, or a shorter line wholly on a longer one), one undo step: `OVERKILL  9 duplicate lines removed, 3 overlaps cut back · ⌘Z to undo`. Never touches trays, routes, texts, blocks, hatches, dimensions or the opened drawing. |
| D6 | **ID**, **ANGLE** | `ID  Specify point:` · `ANGLE  Select the first line:` → `ANGLE  Select the second line:` | `ID  X = 12.35 m, Y = 4.80 m` (from the drawing origin, units as DI). `ANGLE  35.00° (the other side 145.00°)`; parallel lines: `ANGLE  The lines are parallel.` |
| A12 | **TSUM** | `TSUM  Select texts:` → `TSUM  [Write at a point/Done] <Done>:` | `TSUM  5 texts, 4 with a number: 1.2 kW + 800 W + 2 kW + 450 W = 4.45 kW` (W and kW added as kW; m apart; texts with no number named as skipped). Write at a point: the total as a text on LV-ANNO. |
| A13 | **TXT2MTXT** | `TXT2MTXT  Select texts:` | Joins single-line texts, top to bottom, into one note at the top text's place, its height and layer, width the widest text: `TXT2MTXT  6 texts joined into one note`. Texts at different angles: `TXT2MTXT  The texts are at different angles.` |
| C7 | **JUMP**, CROSSOVER | `JUMP  Select the line that jumps:` → `JUMP  [Arc/Gap] <Arc>:` | At every place another drawn line crosses it, a half-circle (radius half the text height) or a gap: `JUMP  3 jumps made`. Lines and polylines without arcs; trays and routes refused. |
| C8 | **SWLINK**, CONTROL | `SWLINK  Select the switch:` → `SWLINK  Select the lights it controls, then Enter:` | A dashed curved line from the switch to the nearest picked light, then light to light, on LV-ANNO: `SWLINK  Switch S1 → 4 lights`. See Decision D2. |

## Right-click

The drawn-object menu gains a `Layer ▸` submenu in the modify group, after Draw order: `To current layer (LAYCUR)`, `Copy to layer… (COPYTOLAYER)`, `Merge layer… (LAYMRG)`. Texts' tools gain `Total the numbers (TSUM)` and `Join into a note (TXT2MTXT)`; lines' tools gain `Jump crossings (JUMP)`; a switch's device menu gains `Lights it controls… (SWLINK)`. No ribbon change.

## What changes, what stays

- **Changes:** the ten commands above; the Layer submenu and the tools items.
- **Stays:** the Properties palette's Object layer list, Isolate, DI and Quick measure, BREAK and JOIN, the TAGS overlay, everything else. Plots and PDFs stay black-and-white; everything the commands draw is plain drawn geometry or text.

## How it would be built (after approval)

Pure functions in `src/model/cadLayerTools.ts` and `src/model/cadCleanup.ts` with unit tests, commands in `cadCommands.ts`, prompts and steps in `CadPage.tsx`, the menu items, and a version and a What's new entry per PR.

## Decisions

- **D1. Build batch 6 as shown** (recommended), or strike items (JUMP and LAYWALK are the least needed). **Approved.**
- **D2. Switch control (SWLINK):** a drawn annotation that remembers the switch and the lights (as DTAG remembers its device), so it follows when they move and is marked when one is erased (recommended); or a model link on the switch (`controls: [lights]`) that schedules and the BOQ could read later (bigger change); or plain drawn lines. **Approved.**
- **D3. OVERKILL tolerance:** 1 mm by default, typed per run (recommended), or kept in Options. **Approved.**
- **D4. Right-click:** the `Layer ▸` submenu and the tools items as above (recommended), or typed commands only. **Approved.**
- **D5. Order:** two PRs — 1: LAYCUR, COPYTOLAYER, LAYMRG, LAYWALK, ID, ANGLE; 2: OVERKILL, TSUM, TXT2MTXT, JUMP, SWLINK (recommended), or one PR. **Approved.**
