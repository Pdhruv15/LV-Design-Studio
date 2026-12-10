# UI UX proposal: Sheets by workspace (2026-12-09)

**Status:** Approved 2026-12-09 as recommended (A, B, C); built in v2.448.

Mockup: [sheets-by-workspace-mockup.html](../../mockups/sheets-by-workspace-mockup.html) (PNG: [sheets-by-workspace-mockup.png](../../mockups/sheets-by-workspace-mockup.png)).

## Problem

All drawing sheets live under the Design CAD tab. The SLD tab's **Sheets** button (`src/components/Ribbon.tsx` ~lines 776 and 993, `view('drawings', 'Sheets', ...)`) opens view `drawings`, and `TAB_VIEWS` (~lines 501-515) maps `drawings` only to the `cad` ribbon tab. The app therefore jumps to Design CAD and shows the CAD ribbon. An engineer who does only the SLD and the studies (no CAD plans) is pushed into Design CAD just to make and print SLD submission sheets. Two further effects:

1. The top tab changes from SLD to Design CAD.
2. The register heading reads "Drawings — SLD sheets" (`DrawingsView.tsx` ~line 151) over a set that includes plan sheets.

Files involved: `src/components/cad/CadSheets.tsx`, the sheet list `SheetList` in `src/components/sld/SheetWorkspace.tsx` (~lines 50-185), the register `DrawingsView` in `src/components/docs/DrawingsView.tsx` (TABS ~line 35, type filter ~line 210), and the Design CAD ribbon "Sheet set" panel (`Ribbon.tsx` ~1183-1189: All sheets, Layout, Title block, Issues).

## Proposal

Same page, same one drawing set (one numbering, one register, one transmittal). **Where you open it decides what you see.**

**From the SLD tab, Sheets ("schematic sheets")**

- The top tab stays SLD.
- The SLD ribbon row shows the sheet tools: Sheet set (All sheets, SLD layout, Title block, Issues), Markup, Sheet (Fit, Zoom in/out, Legend, Side by side), Publish and Export. None of the CAD panels.
- The sheet list shows the groups SLD, Riser and Earthing only.
- The "+ New sheet" menu offers only SLD, Riser and Earthing entries.
- One muted line at the bottom of the list: "3 plan sheets — open in Design CAD → Sheets" (link style).
- Register heading "Drawings — SLD sheets"; register tabs: Sheets, SLD layout, Title block & numbering, Issues & transmittals; the type filter has no "Plans" option.

**From Design CAD, Sheets ("whole sheet set")**

- Everything, as today: groups SLD, Riser, Earthing, Plans.
- Heading "Drawings — sheet set".
- The Sheet set panel's "Layout" button is renamed "SLD layout" (also on the SLD side).

Plan sheets are made only in Design CAD (level "+" tab, LAYOUT, + New sheet, Plans). Automatic SLD sets only touch SLD sheets (already true since v2.443).

## Workflow: the SLD-only engineer

1. Build the SLD and run the studies (SLD tab).
2. SLD tab, Sheets, + New sheet, Split by panels; add the legend and board sheets.
3. Title block, markup, Issue; export the PDF set and the register.

Never opens Design CAD.

## What changes in code

- `TAB_VIEWS`: `drawings` and `drawing-register` also listed under the `sld` and `schematic` tabs, so the tab you came from is kept.
- The SLD tab row shows the sheet groups while the sheets page is open.
- `CadSheets`, `SheetList` and `DrawingsView` receive `scope: 'schematic' | 'all'`, derived from the ribbon tab.
- Scope `schematic` filters plan sheets out of the list, the New sheet menu, the register and the type filter.
- The heading follows the scope ("Drawings — SLD sheets" or "Drawings — sheet set").
- "Layout" becomes "SLD layout" in the ribbon and the register tabs.

No change to the data model, numbering, register or exports.

## Steps

1. Tab kept + SLD ribbon sheet tools (`TAB_VIEWS`, SLD row groups).
2. Scope filter in the list, the New sheet menu and the register (plus the "plan sheets in Design CAD" line).
3. Wording: headings by scope, "Layout" to "SLD layout".

Each step is one PR; tests for the tab mapping, the filtered list and menu, and the headings.

## Decisions needed

1. Approve the proposal (and the three steps).
2. Does the SLD-side list show the muted line "3 plan sheets — open in Design CAD → Sheets"? Recommended: yes.
3. Should "Export set" from the SLD side include plan sheets? Recommended: no, schematic sheets only; the whole set is exported from Design CAD.

## Follow-up 2026-12-10: Design CAD sheets = plan sheets only (user: don't mix the CAD sheet manager with SLD); built in v2.463

- The sheets scope is now `'schematic' | 'plans'` (was `'schematic' | 'all'`); any tab other than SLD / Schematic is `'plans'`.
- Design CAD → Sheets lists, counts, filters (plan types only), revision-tracks and exports (one PDF, per sheet, DXF, ZIP, register Excel / PDF) the plan sheets only; sheet numbers are unchanged.
- The New sheet menu has the Plans group only. The register has no "SLD layout" tab (a stored one shows Sheets); Title block & numbering and Issues & transmittals stay and act on the one drawing set. The ribbon's Sheet set panel hides "SLD layout" on the Design CAD tab and keeps it on SLD / Schematic.
- Heading "Drawings — plan sheets"; the foot of the list shows "N SLD sheet(s) — open in SLD → Sheets" (mirrors the plan-sheets line on the SLD side). No plan sheets: a short line points to + New sheet → Plans.
- Asking for a non-plan sheet while on Design CAD (command palette, riser or earthing "open sheet") switches the ribbon to the SLD tab.
