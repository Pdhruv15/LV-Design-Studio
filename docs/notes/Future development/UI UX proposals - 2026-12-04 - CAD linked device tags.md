# UI UX proposal – CAD linked device tags (2026-12-04)

Status: **Approved 2026-12-04** ("go with recommended": D1–D5 as recommended). To be built in one PR. **Built in PR 875 (v2.369).**

Batch 4 of the drafting commands proposal (9 Nov 2026), redrawn on the app of 4 Dec 2026.

Mockup: `docs/mockups/cad-device-tags-mockup.html` (image: `cad-device-tags-mockup.png`).

![Design CAD: linked device tags (batch 4)](../../mockups/cad-device-tags-mockup.png)

## What the app does today

| | Today | Batch 4 adds |
|---|---|---|
| Wiring tags | TAGS (command, ribbon button on/off, on by default) shows one **wiring tag per circuit** on screen, at the home run: `DB-GF1/L3 · 2C × 1.5 mm² · 23 m` (`wiringTag`, `src/model/cadWiring.ts`). It is drawn red when the circuit has no home run. Plan sheets print each wired circuit's tag. Save DXF writes them on `E-LV-TAGS` when wiring is exported. | Stays as it is: per circuit, for checking and for sheets. |
| Device names | A device's own name (`Light`) shows beside its symbol only when zoomed in. There is no per-device tag that prints, and no drawn text that remembers a device. | DTAG: a drawn tag per device that remembers it. |
| Device data | Each placed device knows its circuit (`DB-GF1/L3`), its type name, its room and its board (id, name, location). A point has no load of its own; the load is its circuit's (`circuitWatts`), and `pointWattsFor` holds default watts per type. | The Load tag shows the circuit's load. |
| Links | No drawn object keeps a link to the model or shows "needs update". Text frames (circle, box, hexagon), leaders and multileaders exist. | A saved link on the text, a screen-only mark, and `DTAG U`. |

Linked tables (Annotate sub-tab proposal, 8 Nov, decision 2) are not built. The drafting note's decision 3 asks whether DTAG is built with them as one model or alone first (D3 below).

## The commands

| Command (aliases) | Prompts | What it writes |
|---|---|---|
| **DTAG**, DEVTAG | `DTAG  Select devices or boards:` (the current selection if any) → `DTAG  Show [Circuit/Load/Type/Room/All] <Circuit>:` → `DTAG  Place [Beside/Leader/Frame] <Beside>:` (Leader: `DTAG  Click where the tag goes:` for each device) | One text per device on LV-ANNO that remembers its device. Circuit `DB-GF1/L3`. Load `L3 · 1.2 kW` (the circuit's load, kW to one decimal). Type `Light`. Room `Lobby`. All `DB-GF1/L3 · Light · Lobby` (one line). For boards, Circuit and All show the board id and name `DB-GF1 · Ground floor DB`; Room shows its location. Beside: right of the symbol, clear of it. Leader: a leader from the symbol to the clicked point. Frame: beside, in a box frame (TFRAME box). Ends `DTAG  6 tags written · ⌘Z to undo`. |
| **DTAG U** (type `DTAG`, then `U`; or right-click) | `DTAG  [Update/Select] <Update>:` when tags need updating | Rewrites every tag whose text no longer matches the model. A tag whose device was removed is left and named: `DTAG  4 tags updated · 1 tag's device was removed (kept, marked)`. |

## The mark

- On screen only. A tag whose text no longer matches its device shows in the warning colour (`--warn`, amber) with a small `↻` after it. A tag whose device is gone shows in `--bad` red with `✕`.
- Plan sheets, PDFs and DXF/DWG print every tag as plain black text, with no mark. Update before printing.
- When a drawing opens with tags out of date, one line shows: `DTAG  5 tags need updating — type DTAG U`.
- In the mockup panel 4, L3 was moved to L4 in the load schedule and one socket was erased: 5 out of date (4 lights and 1 removed socket). After `U`, the 4 lights read `DB-GF1/L4` in the sketch colour; the removed socket's tag stays, red.

## What links

A new saved field on the text item: the device key and what it shows. It is read back on open. A copied tag keeps its link. Explode, or editing its text by hand, breaks the link: it becomes plain text.

## Right-click

- A device's menu (`deviceMenu`, `src/components/cad/cadObjectMenus.ts`) gains `Tag… (DTAG)` as a top-level item in its own group, for lights, sockets, ELV devices and boards.
- A linked tag's menu is the text menu `Text tools` (`src/components/cad/cadDrawnObjectMenu.ts`, case `text`); it gains `Update tag` and `Select its device`.
- No ribbon change.

## What changes, what stays

- **Changes:** DTAG and DTAG U; a saved link on text; the screen-only mark; the right-click items.
- **Stays:** the TAGS overlay and the wiring tags on sheets (per circuit, for checking and for sheets); device names on screen; everything else. Plots and PDFs stay black-and-white.

## How it would be built (after approval)

One PR: pure functions in a new `src/model/cadDeviceTags.ts` with unit tests; the saved link on `SketchItem` in `src/types.ts`; the mark in `CadCanvas.tsx`; commands and prompts; menu items; a version and a What's new entry.

## Decisions

- **D1. Build DTAG as shown** (recommended), or strike Leader and Frame placement for a first cut. **Approved.**
- **D2. Load:** the circuit's load (recommended, a point has no load of its own), or the point's default watts by type. **Approved.**
- **D3. Linked tables:** build DTAG alone first, with the link and the mark made so linked tables can share them later (recommended), or wait and build both together. **Approved.**
- **D4. Ribbon:** none for now, typed and right-click (recommended), or a Tag button on the Devices panel. **Approved.**
- **D5. Tags out of date on open:** one line in the command history (recommended), or update them by themselves without asking. **Approved.**
