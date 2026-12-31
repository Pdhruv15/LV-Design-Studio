# UI / UX — Design CAD layers, properties and electrical block data (2026-12-30)

Gap check and mockup proposal for the 2D drafting screen (Design CAD). Keeps the docked layout already approved: Layer Manager docked on the left, Properties Palette docked on the right (or left via `⇄`), foldable with `Ctrl/Cmd+1`. 2D only: no Z coordinates, no elevation/thickness, no 3D section.

Mockup: `docs/mockups/cad-layers-properties-blocks-mockup.html`.

---

## 1. Gap check — Layer Manager

Current implementation: `src/components/cad/CadLayerManager.tsx`, `src/model/cadLayerStyle.ts`, `src/model/cadLayerState.ts`, `src/components/cad/ColourPicker.tsx`, `src/model/cadLinetypes.ts`, `src/model/planViewports.ts`, `src/model/drawingLayouts.ts`, `engines/cad-reader/src/doc.rs`.

| Expected item | Status | Location (`file:line`) | Data / project field needed | Calculation effect | DWG/DXF save effect (`engines/cad-reader/src/doc.rs`) |
|---|---|---|---|---|---|
| Docked palette on left (`LM`) | Already in the app | `CadPage.tsx:8074-8096`, `CadLayerManager.tsx:224-283` | — | None | None |
| Status (Current layer) column + double-click | Already in the app | `CadLayerManager.tsx:201,270` | `CadLayerFile.current` (`cadLayerState.ts:24`) | None | None (`$CLAYER` not written yet; optional) |
| Name column + inline F2 / double-click rename | Already in the app | `CadLayerManager.tsx:160-169,202-206` | `cadLayerFile.layers`, `SketchItem.layer` | None (app layers `E-TRAY`, `E-CABLE` protected in `cadLayerState.ts:34,132`) | Written as layer name in `apply_layer` (`doc.rs:1908`) |
| On / Off toggle | Already in the app | `CadLayerManager.tsx:208` | `LayerStyle.hidden`, `CadLayerFile.archOn` | Wall-role layers hidden are excluded from optimal route planner (`22-cad-electrical.md`) | Written to `layer.flags.off` (`doc.rs:1928`) |
| Freeze / Thaw toggle (drawn + arch) | Already in the app | `CadLayerManager.tsx:209` | `LayerStyle.freeze` (`cadLayerStyle.ts:69`) | Excluded from zoom extents (`cadLayerState.ts:276`) and plan sheets | Written to `layer.flags.frozen` (`doc.rs:1929`) |
| Freeze / Lock on reference layers | Missing | `CadLayerManager.tsx:209-210` (shows `—`) | Extend `CadRef.layers` (`cadRefs.ts:32`) with `freeze?: boolean; lock?: boolean` | None | Applied on bind (`boundLayerName`) |
| Lock / Unlock toggle | Already in the app | `CadLayerManager.tsx:210` | `LayerStyle.lock` (`cadLayerStyle.ts:69`) | None | Written to `layer.flags.locked` (`doc.rs:1930`) |
| Plot / Print toggle (drawn + ref) | Already in the app | `CadLayerManager.tsx:214` | `LayerStyle.noPrint`, `CadRef.layers[].noPrint` | None | Written to `layer.is_plottable` (`doc.rs:1931`) |
| Plot / Print toggle on architect's layers | Missing | `CadLayerManager.tsx:214` (shows `—`) | Allow `LayerStyle.noPrint` for `group === 'arch'` in `applyLayerPatch` (`cadLayerState.ts:207-218`) | None | Already written by `apply_layer` (`doc.rs:1931`) once emitted by `layersOut` (`cadLayerStyle.ts:203`) |
| Colour column + Index / True colour dialog | Already in the app | `CadLayerManager.tsx:211`, `ColourPicker.tsx:22-172` | `LayerStyle.color` (`cadLayerStyle.ts:69`) | None | Written to `layer.color` (`doc.rs:1925`) |
| Linetype column (drawn layers) | Already in the app (plain dropdown) | `CadLayerManager.tsx:212`, `cadLayerStyle.ts:10-49` | `LayerStyle.lt`, `Project.cadLinetypes` | None | Written to `layer.line_type` + `ensure_linetype` (`doc.rs:1875,1926`) |
| Linetype edit dialog with dash preview & Load (`.lin`) | Missing | `.lin` load is hidden in `CadPage.tsx:8212` & CLI (`cadPropCmds.ts:69`) | Uses existing `Project.cadLinetypes` (`cadLinetypes.ts:8`) | None | Already supported via `layersOut` `ltdash` (`cadLayerStyle.ts:195-201`) |
| Linetype & Lineweight override on architect's layers | Missing | `CadLayerManager.tsx:212-213` (shows `—`) | Allow `lt`/`lw` on `arch` rows in `applyLayerPatch` (`cadLayerState.ts:209`) | None | Already supported by `apply_layer` (`doc.rs:1926-1927`) |
| Lineweight column (drawn layers) | Already in the app (plain dropdown) | `CadLayerManager.tsx:213`, `cadLayerStyle.ts:25` | `LayerStyle.lw` (`cadLayerStyle.ts:69`) | None | Written to `layer.line_weight` (`doc.rs:1927`) |
| Lineweight edit dialog with stroke-width preview | Missing | `CadLayerManager.tsx:81` | Uses existing `LayerStyle.lw` + optional `DraftSettings.showLineweights` | None | No writer change needed |
| Transparency column (0–90%) & dialog | Missing | Not in `LayerStyle` or `CadLayerManager.tsx` | Add `transparency?: number` (0–90, integer) to `LayerStyle` (`cadLayerStyle.ts:69`) and `CadRef.layers` (`cadRefs.ts:32`) | None (screen alpha in `CadCanvas.tsx`) | Add `transparency?: u8` on `ShapeOut` (`doc.rs:1825`) and write layer transparency XDATA (DXF 440-encoded) in `apply_layer` |
| Description column (editable note per layer) | Missing | Not in `LayerStyle` or `CadLayerManager.tsx` | Add `description?: string` (max 255 chars) to `LayerStyle` (`cadLayerStyle.ts:69`) | None | Add `description?: String` on `ShapeOut` and write layer description XDATA in `apply_layer` |
| Object count (`#`) column | Already in the app | `CadLayerManager.tsx:219` | Derived live from `sketch` / `view.info.layers` / `refs` | None | None |
| VP Freeze column (in a layout) | Partial (`PlanViewport` only) | `CadLayerManager.tsx:215-218`, `CadPage.tsx:8075` | Exists on `PlanViewport.frozen` (`planViewports.ts:25`). Missing on `DrawingViewport` (`drawingLayouts.ts:14`) and disabled for `arch` layers (`CadLayerManager.tsx:215`) | None | `with_additions` does not yet write project layout viewports to DWG/DXF; add when layout export is wired (write `Viewport.frozen_layers`) |
| New VP Freeze column | Missing | Not in `LayerStyle` or `CadLayerManager.tsx` | Add `newVpFreeze?: boolean` to `LayerStyle` (`cadLayerStyle.ts:69`); seed `frozen` when `addDrawingViewport` / `newLayout` creates a viewport | None | Write layer New-VP-Freeze flag/XDATA in `apply_layer` |
| Per-viewport overrides: VP Colour, VP Linetype, VP Lineweight, VP Transparency + Reset | Missing | Not in `PlanViewport` or `DrawingViewport` | Add `vpOverrides?: Record<string, Pick<LayerStyle, 'color' \| 'lt' \| 'lw' \| 'transparency'>>` to `PlanViewport` (`planViewports.ts:14`) and `DrawingViewport` (`drawingLayouts.ts:14`) | None (applied per viewport in `CadCanvas.tsx`, `CadFilePaper.tsx`, `planLayout.ts`) | Not written until layout viewports are exported; write as viewport layer-override XDATA when exported |
| Tree filters (All, In use, Drawn, Arch, Refs) & wildcard filter | Already in the app | `CadLayerManager.tsx:258-274`, `cadLayerState.ts:116-121` | UI state only | None | None |
| Custom Property filters, Group filters, Invert filter | Missing | `CadLayerManager.tsx:260-267` | Add optional `filters?: LayerFilterDef[]` on `CadLayerFile` (`cadLayerState.ts:24`) | None | None (app/UI filter; optional XRECORD later) |
| New, Delete, Set current, Isolate, Unisolate buttons | Already in the app | `CadLayerManager.tsx:227-235` | `cadLayerState.ts:124-273` | None | None |
| New Layer VP Frozen in All Viewports button | Missing | `CadLayerManager.tsx:227` | Uses `newVpFreeze: true` + appends layer name to existing viewports' `frozen` | None | Covered by `newVpFreeze` |
| Layer States Manager dialog | Partial (small popover only) | `CadLayerManager.tsx:238-256`, `cadLayerState.ts:16-17,222-254` | Extend `LayerSnap` (`cadLayerState.ts:16`) with `lt`, `lw`, `noPrint`, `transparency`, `description`, `vpFrozen` + `LayerStateSet.description` & restore property mask; add JSON/LAS import/export | None | Optional (DXF layer-state XRECORD on Layer table; not needed for v1) |
| Layer Settings dialog (locked-layer fade %, isolate mode & fade %, new-layer notice, VP override tint) | Missing | Not in `CadLayerManager.tsx` or `cadDraft.ts` | Add `layerSettings?: { lockFadePct: number; isoMode: 'off' \| 'lockFade'; isoFadePct: number; vpOverrideTint: boolean; applyFilterToRibbon: boolean }` to `DraftSettings` (`cadDraft.ts`, computer preference) | None | None |
| Mini "Layers" on/off list in Drawing sidebar | Wrong place | `CadPage.tsx:7990-8007` | Duplicates `LayerPalette` on/off for architect layers; remove once Layer Manager is the single layer UI | None | None |

---

## 2. Gap check — Properties Palette (2D objects & chrome)

Current implementation: `src/components/cad/CadProperties.tsx`, `src/model/cadProps.ts`, `src/components/cad/CadQuickSelect.tsx`, `src/model/cadQuickSelect.ts`, `src/components/cad/CadPage.tsx:7745-7786,8262-8377`.

### 2.1 Palette chrome, selection tools & General section

| Expected item | Status | Location (`file:line`) | Data / project field needed | Calculation effect | DWG/DXF save effect (`engines/cad-reader/src/doc.rs`) |
|---|---|---|---|---|---|
| Docked palette (`Ctrl/Cmd+1`), fold & left/right dock | Already in the app | `CadPage.tsx:7743-7787` | — | None | None |
| Selection kind filter dropdown (`All (N)` / per kind) | Partial (`SketchItem` only) | `CadProperties.tsx:129-133`, `cadProps.ts:238-242` | Extend selection adapter to include `PlacedItem` (LV/ELV/Board/Acc) and `CadObject` (architect) | None | None |
| Quick Select button in palette header | Wrong place | `CadQuickSelect.tsx:9-47`, `CadPage.tsx:8135` (command/menu only) | Add header button opening `QuickSelectDialog`; extend `cadQuickSelect.ts` to filter devices too | None | None |
| Select Objects button & Toggle `PICKADD` (`+` / `1`) in header | Missing | Not in `CadProperties.tsx` (`pickAdd` is only in Drafting Settings) | Wire `draft.pickAdd` toggle and interactive pick-mode button | None | None |
| Duplicate "Selected" summary box (`ResultView` / `DrawnSelectionPanel`) below Properties | Wrong place | `CadPage.tsx:7780-7784,8262-8377` | Move unique actions (Route/Tray assignment, Move/Copy/Erase, Architect handle) into `PropertiesPalette` and remove the duplicate box | None | None |
| General: Layer, Colour, Linetype, Lineweight, Print | Already in the app | `CadProperties.tsx:140-200` | `SketchItem.layer/color/lt/lw` (`types.ts:843,886-888`) | None (trays/routes keep their own layers so schedules find them) | Written by `style_of` (`doc.rs:1892-1903`) |
| General: Per-object Linetype scale | Missing | Not on `SketchItem` (only drawing-wide `ltScale` in `cadLayerState.ts:69`) | Add `ltScale?: number` (> 0) to `SketchItem` (`types.ts:887`) | None | `ShapeOut.ltscale` already exists (`doc.rs:1822`); apply `it.ltScale * fileLtScale` in `shapesOut` (`cadSketch.ts:986`) and always write `common.linetype_scale` when `it.ltScale` differs from 1 |
| General: Per-object Transparency (`ByLayer` / 0–90%) | Missing | Not on `SketchItem` or `ObjectProps` | Add `transparency?: number` (0–90) to `SketchItem` (`types.ts:887`) and `ObjectProps` (`cadLayerStyle.ts:70`) | None (canvas `globalAlpha`) | Add `transparency?: u8` on `ShapeOut` and write DXF 440 transparency on `EntityCommon` in `style_of` (`doc.rs:1892`) |
| 2D-only rule (no Z, no Elevation, no 3D section) | Already in the app | `cadProps.ts:34-63` | Keep strictly 2D | None | Writer always writes `z = 0.0` (`doc.rs:1951`) |

### 2.2 Object kinds (Geometry, Text, Hatch, Misc)

| Object kind | Status | Location (`file:line`) | Missing / Wrong-place items | Data / project field needed | Calculation effect | DWG/DXF save effect |
|---|---|---|---|---|---|---|
| **Nothing selected** | Already in the app (partial) | `CadProperties.tsx:140-179` | Missing: New-object `Linetype scale`, `Transparency`, `Annotation scale`, read-only `Drawing units` & `Format` | `ObjectProps.transparency`, `CadLayerFile.ltScale`, existing `cadAnno.scale` & `cadPlanUnits` | None | None (defaults only) |
| **Line** (plus XLine / Ray) | Already in the app (partial) | `cadProps.ts:36-37` | Missing: read-only `Delta X`, `Delta Y` | Derived from `pts[0]`, `pts[1]` | None | Already native `LINE` / `XLINE` / `RAY` (`doc.rs:1950-1959`) |
| **Polyline** (open & closed) | Already in the app (partial) | `cadProps.ts:42`, `CadProperties.tsx:203-209` | Missing: `Area` (closed — Wrong place in `ResultView` `CadPage.tsx:8328`), `Segment bulge` (editable; `SketchItem.bulges` already exists at `types.ts:893`), `Vertices` count (ro) | Uses existing `SketchItem.pts`, `closed`, `bulges` | None | Already native `LWPOLYLINE` with bulges (`doc.rs:1960-1966`) |
| **Rectangle** | Partial (shown as Closed polyline) | `cadProps.ts:17` | Missing: derived `Width`, `Height`, `Area`, `Perimeter` when 4-vertex orthogonal closed polyline | Derived (no new field) | None | Saved as closed `LWPOLYLINE` |
| **Circle** | Already in the app (partial) | `cadProps.ts:38` | Missing: editable `Diameter`, read-only `Circumference`, `Area` | Derived from `SketchItem.r` | None | Already native `CIRCLE` (`doc.rs:1967`) |
| **Arc** | Already in the app (partial) | `cadProps.ts:39` | Missing: read-only `Total angle`, `Arc length`, `Start X/Y`, `End X/Y` | Derived from `pts[0]`, `r`, `a0`, `a1` | None | Already native `ARC` (`doc.rs:1968-1972`) |
| **Ellipse** | Already in the app (partial) | `cadProps.ts:40` | Missing: editable `Radius ratio`, read-only `Area` (Wrong place in `ResultView` `CadPage.tsx:8329`), `Circumference` | Uses existing `SketchItem.ax`, `ratio` | None | Already native `ELLIPSE` (`doc.rs:1973-1981`) |
| **Text** (single-line) | Already in the app (partial) | `cadProps.ts:53` | Missing: `Position X`, `Position Y`, `Text style` (editable) | Add `textStyle?: string` to `SketchItem` (`types.ts:852`); `pts[0]` already exists | None | Write `Text.style` from `textStyle` in `entity_of` (`doc.rs:1982`) |
| **Multiline text (Note)** | Already in the app (partial) | `cadProps.ts:54` | Missing: `Position X`, `Position Y`, `Line spacing` (`lsp` already in `types.ts:857`), `Text style`, `Background mask` | Reuse `SketchItem.pts[0]`, `lsp`, `mask`, add `textStyle?: string` | None | `lsp` already written (`doc.rs:2007`); write `MText.style` + background fill mask |
| **Dimension** (all 8 forms) | Already in the app (partial) | `cadProps.ts:56-57` | Missing: editable `Dim style` (`dimStyle` exists `types.ts:914`), `Text rotation` (`rot` exists), `Arrowhead`, `Arrow size`, `Precision`, `Ext line 1/2` (from `look`) | Uses existing `SketchItem.dimStyle`, `look`, `rot` | None | Already native `DIMENSION` + `DimStyle` (`doc.rs:2125-2214`); arc-length/jogged remain geometry fallback |
| **Leader & Multileader** | Partial | `cadProps.ts:55` (mleader only) | Multileader: `Style` is read-only (`cadProps.ts:55`), missing `Landing X/Y`, `Text width`. Simple `leader: true` line has no dedicated kind or `Arrow size` | Uses existing `SketchItem.ml`, `pts`, `w`; optional `leaderSize?: number` | None | `mleader` currently explodes to lines + `MTEXT` (`cadSketch.ts:957-961`); upgrade to native `MULTILEADER` later |
| **Hatch** | Already in the app (partial) | `cadProps.ts:62-63`, `CadProperties.tsx:210` | `Pattern` is read-only (`cadProps.ts:62`); make editable dropdown of built-in + `project.cadPatterns`, add `Type` (`Solid`/`Pattern`) | Uses existing `SketchItem.hatch` | None | Already native `HATCH` with associativity (`doc.rs:2020-2041,2365-2374`) |
| **Table** (manual & project-data `dtable`) | Missing | `cadTable.ts:11-220`, `types.ts:878` | Drawn as loose lines & texts; picking one does not select or inspect the table. Needs grouped table selection + Properties (`Source`, `Scope`, `Heading`, `Position X/Y`, `Text height`, `Rows/Cols` ro, `Refresh now`) | Reuse `SketchItem.dtable` (`types.ts:878`); tag blank tables with `dtable: { id, kind: 'blank', ... }` | None (reads project data on `TABLEUPDATE`) | Remains lines + texts in DXF/DWG (or native `TABLE` later) |
| **Block insert (`insert`)** | Partial | `cadProps.ts:46`, `CadProperties.tsx:212-226` | Single-select attributes only (`one?.kind === 'insert'`); constant/preset attrs hidden; missing multi-select `varies`, `Explodable`/`Units` (Misc), live matched-circuit badge (`cadAttributes.ts:18`) | Existing `SketchItem.block/sc/rot/attrs/attrAt`, `CadBlockDef.units/explodable` | None (read-only circuit match; schedule updates only via explicit "Loads from CAD" review) | Already native `BLOCK` + `INSERT` + `ATTRIB` (`doc.rs:2219,2347-2359`) |
| **Cable tray (`tray`)** | Partial / Wrong place | `cadProps.ts:43`, `CadPage.tsx:8293-8309` | `Route` selector and `Fittings` summary live in `ResultView`, not in `PropertiesPalette` | Existing `SketchItem.tray.route` | **CALC EFFECT**: changing `widthMm` or `route` updates tray schedule & fittings on `SCHED` (`cadPlanSchedules.ts:51`) | Saved as broken polyline + label text (`cadSketch.ts:942-946`) |
| **Cable route (`cable`)** | Partial / Wrong place | `cadProps.ts:44`, `CadPage.tsx:8265-8286` | `Cable / Feeder` picker and `Cable length (m)` live in `ResultView`, not in `PropertiesPalette`. Missing: `Vertical allowance (m)`, `Tray route`, read-only `Cable size` & `VD %` | Existing `SketchItem.cable.feederId`, `Feeder.cadVerticalM`, `Feeder.lengthM`, `Feeder.trayRoute` | **CALC EFFECT**: reassigning `feederId` or editing `cadVerticalM` changes `Feeder.lengthM` on `SCHED`, which changes voltage drop & cable sizing (`cadLengths.ts:65`) | Saved as polyline on `E-CABLE` (`cadSketch.ts:972`) |
| **Revision cloud, Mask/Wipeout, Point, Attdef** | Partial | `cadProps.ts:41,45,47` | Cloud missing `Reverse` (`cloudRev`); Mask has no `Wipeout` indicator; Attdef missing `Position X/Y` & mode checkboxes (`Invisible`/`Constant`/`Preset`/`Lock`) | Existing `SketchItem.cloudRev`, `mask`, `pts[0]`, `att` | None | Already written (`doc.rs:1960,2000,2013`; mask as solid hatch on `LV-MASK`) |
| **Architect's drawing objects (`CadObject`)** | Partial / Wrong place | `CadPage.tsx:7769-7777,8358-8376` | Non-stand-in objects (complex blocks, tables, splines, wipeouts) fall back to `ResultView` instead of Properties. Stand-ins lack an "Opened drawing" source banner & original `Handle` in Misc | Existing `CadObject` (`cadEngine.ts:53-68`), `standInsFor` (`cadTakeOver.ts:116`) | None | Original object erased (`cadErased`) and replaced by taken-over `SketchItem` only if edited |
| **Viewport (in layout)** | Wrong place | `CadPage.tsx:7760-7768` (`ViewportPanel`, `DrawingViewportPanel`) | Separate form above Properties instead of using the same General / Geometry / Misc grid | Existing `PlanViewport` / `DrawingViewport` | None | Not yet written to paper space |
| **Several mixed objects** | Partial | `CadProperties.tsx:129-133,180-200` | Works for `SketchItem` only; drops placed devices (`LvPoint`, `ElvDevice`, `Board`, `CadAccessory`) into separate `SelectionPanel` (`DeviceEditPanel.tsx:18`) | Unified selection wrapper across `SketchItem` + `PlacedItem` + `CadObject` | Applies per underlying item type | Per item type |

---

## 3. Gap check — Electrical & ELV devices, fixtures & blocks with attributes

Current implementation: `src/model/cadDevices.ts`, `src/model/deviceEdit.ts`, `src/components/cad/DeviceEditPanel.tsx`, `src/components/cad/CadProperties.tsx:178,212-226`, `src/components/cad/CadPage.tsx:7780-7784,8335-8346`, `src/elv/placed.ts`, `src/elv/devices.ts`, `src/calc/loadSchedule.ts`.

**Core gap:** Today, selecting an electrical/ELV device or distribution board does **not** open it in `PropertiesPalette` at all. Single devices show a 4-line read-only `ResultView` (`CadPage.tsx:8335-8346`), and multi-selected devices show `SelectionPanel` (`DeviceEditPanel.tsx:18-62`) with only Replace + Circuit + Align.

| Expected item | Status | Location (`file:line`) | Single source of truth (SSOT) & project field | Calculation effect (flagged) | DWG/DXF save effect (`engines/cad-reader/src/doc.rs`) |
|---|---|---|---|---|---|
| **Show placed devices in Properties Palette** (single & multi-select with `varies`) | Missing / Wrong place | `CadProperties.tsx:178`, `DeviceEditPanel.tsx:18-62`, `CadPage.tsx:7780-7784` | Reads `project.lvPoints`, `project.boards`, `project.cadAccessories`, `project.elvDevices` directly (no duplicate copy) | See per-field rows below | See Device export row below |
| **Lighting fixture & Socket: Position X, Y (m)** | Wrong place (read-only in `ResultView`) | `CadPage.tsx:8342`, `cadDevices.ts:23-24,101` | `LvPoint.x`, `LvPoint.y` (`cadDevices.ts:23-24`) | **CALC EFFECT**: updates derived `Room`, wiring arc lengths (`cadWiring.ts`), and `Feeder.lengthM` after `SCHED` | Moves exported symbol position |
| **Lighting fixture & Socket: Rotation (°) & Scale** | Partial (`rot` only in Add Device sidebar, 90° steps; no `scale`) | `CadPage.tsx:7960-7967`, `cadDevices.ts:29,34` | `LvPoint.rot` (allow any degree or 90° snap); add optional `scale?: number` on `LvPoint` | None | Exported `INSERT` rotation & scale |
| **Lighting fixture & Socket: Device type & Variant** | Wrong place (`SelectionPanel` / toolbar only) | `DeviceEditPanel.tsx:44-48`, `deviceEdit.ts:117-134` | `LvPoint.type`, `LvPoint.variant`, `LvPoint.emergency` | **CALC EFFECT**: calls `replaceDevices` → `recount` → `updateCircuit` → `refresh` (updates `Feeder.points`, `loadKw`, auto-sized MCB & cable) | Changes exported block symbol |
| **Lighting fixture & Socket: Circuit assignment** | Wrong place (`SelectionPanel` / toolbar only) | `DeviceEditPanel.tsx:50-55`, `deviceEdit.ts:137-148` | `LvPoint.feederId` (`cadDevices.ts:20`) | **CALC EFFECT**: calls `toCircuit` → recounts old & new circuits → `refresh` (updates `loadKw`, MCB, cable; shows Rules-sheet max-points warning) | Updates `CCT` attribute on exported block |
| **Lighting fixture & Socket: Wattage / Load (W)** | Missing | `LvPoint.luminaire.watts` (`cadDevices.ts:39`), `Board.pointWatts` (`types.ts:785`), `Feeder.loadItems` (`types.ts:239`) | **SSOT RISK**: Currently `luminaire.watts` is NOT synced into `Feeder.loadItems`! Single source of truth must be: `Feeder.loadItems` + `Board.pointWatts` for circuit load; editing a fixture's watts updates `LvPoint.luminaire.watts` (or optional `LvPoint.wattsOverride`) AND re-syncs that point type's `Feeder.loadItems` via `updateCircuit` | **CALC EFFECT**: changes `Feeder.loadKw`, board TCL/MD, auto-sized MCB & cable, voltage drop, luminaire schedule (`luminaireSchedule.ts`), and BOQ group J | Updates `WATTS` attribute on exported block |
| **Lighting fixture & Socket: Voltage (V), Phase, Rating (A), Cable** | Missing | Not shown in CAD | **SSOT: `Board` / `Project` (`voltageV`) & `Feeder` (`phase`, `breakerRatingA`, `breakerType`, `rcdMa`, `cableCsaMm2`)**. Never store copies on `LvPoint`! Show **read-only** on device + "Edit circuit" link | Read-only (no unintended whole-circuit edits when picking 1 point) | Written as read-only attributes (`PHASE`, `RATING`) on export if desired |
| **Lighting fixture & Socket: Tag & Mounting height (m)** | Missing | Not on `LvPoint` or `CadAccessory` | Add optional `tag?: string`, `mountingHeightM?: number` to `LvPoint` (`cadDevices.ts:17`) and `CadAccessory` (`cadDevices.ts:43`) | None by default (flag Decision #3 on whether `mountingHeightM` affects wiring `dropM`) | Written as `TAG` and `MOUNT_H` `ATTRIB`s on exported block |
| **Accessory (Switch, Dimmer, Box): Type, Controlled circuit, Tag, Height, Rotation** | Missing | `cadDevices.ts:43-51` | `CadAccessory.type`, `feederId`, `rot`, new `tag`, `mountingHeightM` | None (no load; updates `SWLINK` & BOQ counts) | Exported as `INSERT` + `ATTRIB` |
| **Distribution board (`Board`): Position, Name, Kind, Rating, Voltage, IP, Incomer, Mounting height, Calculated TCL/MD** | Missing / Wrong place (only Name/Room/Pos read-only in `ResultView`) | `CadPage.tsx:8335-8346`, `types.ts:660-802` | **SSOT: `Board` in `project.boards`** (`name`, `kind`, `ratedCurrentA`, `voltageV`, `ipRating`, `incomerDevice`, `planPoint`, `location`, `manufacturer`, `model`; add optional `mountingHeightM?: number`). TCL/MD/phase balance computed live via `connectedPhaseKw` (read-only) | **CALC EFFECT**: editing `Board.voltageV` or `ratedCurrentA` affects board loading, fault levels, and voltage drop; moving `planPoint` updates `Board.location` and wiring home-run lengths | Exported as board `INSERT` + `ATTRIB` (`BOARD_ID`, `NAME`, `RATING`, `TCL_KW`, `MD_KW`) |
| **ELV device (`ElvDevice`): Position, Rotation, Type, System, Tag, Loop/Zone/Port ref, Mounting height, Catalogue load (W / mA)** | Missing / Wrong place | `elv/placed.ts:12-20`, `elv/devices.ts:50-118`, `CadPage.tsx:8335-8346` | **SSOT: `ElvDevice` in `project.elvDevices`** (`type`, `x`, `y`, `rotationDeg`, `roomId`) + add optional `tag?: string`, `circuitRef?: string`, `mountingHeightM?: number`. Electrical load (`watts`, `quiescentMa`, `alarmMa`) stays read-only from `project.elv.catalogue` (`elv/estimate.ts:95`) | **CALC EFFECT**: changing `ElvDevice.type` (within same system via `elvAlike`) or moving across rooms recalculates ELV loop/PoE/PA sizing in `elv/estimate.ts` | Exported as ELV `INSERT` + `ATTRIB` (`TAG`, `SYSTEM`, `REF`, `MOUNT_H`) |
| **Block with attributes (`SketchItem` `insert`): multi-select attributes (`varies`) & constant/preset display** | Partial (single insert only) | `CadProperties.tsx:212-226`, `cadBlocks.ts:44-50` | Existing `SketchItem.attrs`, `attrAt`; aggregate shared tags across all selected inserts (`varies` when values differ) | None (unless user runs "Loads from CAD") | Already written as `INSERT` + `ATTRIB` (`doc.rs:2347-2359`) |
| **DWG/DXF export of placed devices as attributed blocks** | Missing | `engines/cad-reader/src/doc.rs:1750,2378-2394` (`DeviceOut`) | Currently writes every LV/ELV/Board device as a plain `Circle` + 2 loose `Text` entities | None | Replace/extend `DeviceOut` with `BLOCK` definitions + `INSERT` + `ATTRIB` (`TAG`, `CCT`, `WATTS`, `MOUNT_H`, `SYSTEM`) |

---

## 4. Build steps (small PRs, in order)

1. **PR 1 — Layer model & Rust writer extensions (`transparency`, `description`, `newVpFreeze`)**
   - Add `transparency` (0–90), `description`, and `newVpFreeze` to `LayerStyle` (`cadLayerStyle.ts`), `CadRef.layers` (`cadRefs.ts`), and `layersOut`.
   - Allow `noPrint`, `lt`, `lw`, `transparency`, `description` overrides on architect layers in `applyLayerPatch`.
   - Render layer transparency (`globalAlpha`) in `CadCanvas.tsx`.
   - Extend `ShapeOut` and `apply_layer` in `engines/cad-reader/src/doc.rs` to round-trip layer transparency and description in DXF/DWG.
   - Unit tests for model + Rust round-trip.

2. **PR 2 — Layer Manager full columns, filters & edit dialogs**
   - Add Transparency, Description, and New VP Freeze columns to `CadLayerManager.tsx`, plus Invert filter and custom property/group filters (`CadLayerFile.filters`).
   - Add compact `CadDialog`-based dialogs (`CadLayerDialogs.tsx`): Select Linetype (with SVG dash preview & `Load (.lin)…`), Lineweight (with SVG thickness bars), Transparency (0–90% slider & presets), Layer States Manager (full property-mask restore + JSON import/export), and Layer Settings (locked-layer fade %, isolate mode, VP tint).
   - Remove the duplicate mini "Layers" toggle list from the Drawing sidebar (`CadPage.tsx:7990-8007`).

3. **PR 3 — Layout / Viewport per-viewport layer overrides**
   - Add `frozen` and `vpOverrides` (`color`, `lt`, `lw`, `transparency`) to `DrawingViewport` (`drawingLayouts.ts`) and `vpOverrides` to `PlanViewport` (`planViewports.ts`).
   - Render VP Freeze and VP overrides in `CadCanvas.tsx`, `CadFilePaper.tsx`, and `planLayout.ts`.
   - Show VP Freeze, New VP Freeze, VP Colour, VP Linetype, VP Lineweight, and VP Transparency columns with tinted override badges and a "Reset VP overrides" action in `CadLayerManager.tsx` whenever a layout viewport is active.

4. **PR 4 — Properties Palette chrome & complete 2D object geometry/general/misc**
   - Add Quick Select, Select Objects, and `PICKADD` toggle buttons beside the selection kind dropdown in `CadProperties.tsx`.
   - Add per-object `transparency` and `ltScale` to `SketchItem`, `ObjectProps`, `CadCanvas.tsx`, `shapesOut`, and `doc.rs` (`style_of`).
   - Complete 2D Geometry, Text, Hatch, Table, and Misc rows across all object kinds (`cadProps.ts`): Line ΔX/ΔY; Polyline Area + Vertex bulge + Vertices; Rectangle W/H; Circle Diameter/Circumference/Area; Arc Total angle/Length/Endpoints; Ellipse Ratio/Area/Circumference; Text & MText Position X/Y + Text style + MText `lsp`; Dimension style/rotation/arrows; Leader kind; Editable Hatch pattern; Grouped Table (`dtable`) selection & Refresh; Architect object read-only/take-over banner + Handle; Tray `Route`/`Fittings` and Cable `Feeder`/`Length`/`VerticalM` moved into Properties.
   - Remove the duplicate `ResultView` box for selected objects (`CadPage.tsx:7780-7784`).

5. **PR 5 — Multi-select block attributes & electrical attribute readout**
   - Generalise the `Attributes` section in `CadProperties.tsx` to work across any number of selected `insert`s, showing `varies` when values differ and updating all selected inserts in one undo step.
   - Show Constant attributes (read-only) and Preset attributes, plus a read-only "Linked circuit" readout when `CIRCUIT`/`CCT`/`CKT` matches a project feeder (`cadAttributes.ts`).

6. **PR 6 — Electrical & ELV devices and distribution boards in the unified Properties Palette**
   - Add optional `tag` and `mountingHeightM` to `LvPoint`, `CadAccessory`, `Board`, and `ElvDevice`, and optional `scale` to `LvPoint`.
   - Unify selection in `PropertiesPalette` across drawn objects, placed devices (`LvPoint`, `CadAccessory`, `Board`, `ElvDevice`), and architect objects, with one shared kind filter dropdown and `varies` multi-edit.
   - Wire `Circuit`, `Type`/`Variant`, `Position`, `Rotation`, `Tag`, `Mounting height`, Board fields (`name`, `kind`, `ratedCurrentA`, `voltageV`, `ipRating`, `incomerDevice`), and ELV fields (`type`, `rotationDeg`, `tag`, `circuitRef`, `mountingHeightM`). Keep circuit-level fields (`Voltage`, `Phase`, `Breaker`) read-only on individual points with an "Edit circuit" shortcut.
   - Retire the separate `SelectionPanel` (`DeviceEditPanel.tsx`) and device `ResultView`, keeping Align/Space actions as a compact bar inside Properties when 2+ devices are selected.

7. **PR 7 — Fixture wattage SSOT sync & DWG/DXF attributed-block export for devices**
   - Sync fixture wattage edits from Properties (`LvPoint.luminaire.watts` or per-point override) directly into `Feeder.loadItems` via `updateCircuit`, so circuit kW, auto-sized MCB/cable, voltage drop, luminaire schedule, and BOQ stay in lockstep.
   - Upgrade `DeviceOut` in `engines/cad-reader/src/doc.rs` and `CadPage.tsx` (`writeCopy`) to write placed LV, Board, Accessory, and ELV devices as `BLOCK` + `INSERT` + `ATTRIB` (`TAG`, `CCT`, `WATTS`, `MOUNT_H`, `SYSTEM`).

---

## 5. Decisions for the user

1. **Editing wattage on a single light or socket (SSOT):** When the user changes Watts on one placed LV point in Properties, should the app automatically itemize that point type in `Feeder.loadItems` and re-size the circuit (`updateCircuit`), or keep plain points read-only from `Board.pointWatts` and only allow Watt edits on catalogued luminaires?
   - **Recommendation:** Allow Watt edits on luminaires and add an explicit "Override watts" edit for plain points that syncs into `Feeder.loadItems` via `updateCircuit`, with a one-line status notice showing the circuit's new kW and breaker.

2. **Circuit-level fields (Voltage, Phase, Breaker rating) on a placed point:** Should Voltage, Phase, and Rating be read-only on an individual light or socket (with an "Edit circuit" link), or editable there (which changes the entire circuit and every other point on it)?
   - **Recommendation:** Keep them **read-only** on the device with a one-click "Edit circuit" button, so editing one socket never silently alters other rooms on the same circuit.

3. **Mounting height effect on wiring length:** Should `mountingHeightM` on a placed device stay schedule/attribute metadata only, or also override the default drop length (`CadLengthSettings.dropM`, 1.5 m) in `cadWiring.ts`?
   - **Recommendation:** Metadata only in PR 6 so existing calculated cable lengths do not change; add an opt-in "Use mounting heights for drops" setting later once ceiling height per room is modelled.

4. **Free rotation vs 90° steps for LV points and accessories:** Keep LV points and accessories snapped to 0° / 90° / 180° / 270° (`rightAngle`), or allow any angle in degrees (like ELV cameras/speakers and blocks)?
   - **Recommendation:** Allow any angle in degrees (with 0/90/180/270° quick presets) so angled walls are handled cleanly.

5. **ELV device electrical loads (W / mA):** Keep PoE watts and fire-alarm quiescent/alarm mA read-only from the ELV catalogue (preserving module 29 as the single source of truth), or allow per-device overrides?
   - **Recommendation:** Read-only from the ELV catalogue, with a link to ELV catalogue settings.

6. **Layer and object transparency on printed PDF sheets:** Apply transparency on screen and in saved DWG/DXF only (keeping printed sheets crisp black-and-white), or also screen-grey transparent layers on PDF output?
   - **Recommendation:** Screen and DWG/DXF only for now; keep printed sheets crisp black-and-white until an explicit "Plot transparency" option is approved in Plot Setup.

7. **Overrides on architect's and reference layers:** Allow Plot, Linetype, Lineweight, Transparency, and per-viewport overrides on the architect's and reference layers (saved in the project only; source files untouched), or keep them limited to On / Freeze / Lock / Colour?
   - **Recommendation:** Allow Plot, Transparency, and per-viewport Colour/Freeze/Transparency overrides on architect and reference layers, as engineers routinely screen back underlays per layout viewport.

8. **Exporting placed devices as attributed blocks in DWG/DXF:** Replace the current loose `Circle + Text` device export (`doc.rs:2378-2394`) with `BLOCK` + `INSERT` + `ATTRIB` entities carrying `TAG`, `CCT`, `WATTS`, `MOUNT_H`, and `SYSTEM`?
   - **Recommendation:** Yes — makes saved DWG/DXF files directly usable for schedules and coordination.

9. **Retiring duplicate sidebar panels:** Remove the old mini "Layers" toggle list (`CadPage.tsx:7990-8007`), `SelectionPanel` (`DeviceEditPanel.tsx`), and the duplicate read-only "Selected" box (`CadPage.tsx:7780-7784`) once merged into the Layer Manager and Properties Palette?
   - **Recommendation:** Yes — removes duplicate UI and gives both docked palettes full vertical height.

---

## 6. User's response (2026-12-30)

Mockup accepted, with these additions:

- Layer palette: must not take over the drawing area. Docked with adjustable width, and detachable into its own window; size and place remembered.
- Properties palette: detachable the same way.
- Edit dialogs (colour, linetype, lineweight, transparency, layer states, settings): asked whether they need to detach. Recommended: no; movable pop-ups that open over whichever window the layer palette is in. Confirmed: movable pop-ups, not detachable.
- Build: split across three parallel builders after one shared first step, using economical model settings.
