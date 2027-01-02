# 24 — Drawings screen: SLD sheets, riser diagrams, DB riser, drawing set & register, DXF/SVG export
[← Index](00-index.md) · [Integration map](99-integration-map.md)

## 1. What it does

The module turns the network (boards, feeders, buildings) into a numbered **drawing set** and exports it.

- **Drawing set** (`Project.drawingSet`, type `DrawingSet` in `src/model/drawingSet.ts`): a list of sheets saved in the project file. Each sheet (`DrawingSheet`) has a kind:
  - `system` — part of the SLD (the panels ticked for the sheet; a feeder to a panel drawn elsewhere becomes "To X — sheet N");
  - `board` — one DB's circuit diagram (optionally with its load schedule under it);
  - `riser` — a building riser in one of three styles: busbar trunking / cable chain (blank `riserStyle`), individual feeders (`feeders`), or boards counted by level over several sheets (`byLevel`, the "DB riser");
  - `earthing`, `earthRiser`, `earthFloor` — earthing drawings (drawn by module 09);
  - `plan` — lighting / power / ELV / containment plan sheets (drawn by module 23);
  - `legend` — the set's legend, abbreviations and general notes on one sheet.
- **Sheet creation**: automatic sets (`autoSheets` — one per MDB, overview + one per SMDB, or one per substation: an MV overview sheet (`view: 'mv'`, no panels of its own, the RMU and transformer schedules under it) then a sheet per substation, per RMU or transformer in none, and per first board on an LV source or with no supply set (LV-supplied sheets are titled "(LV source)", `partTitle`); `sheetsByCount` — at most n panels per sheet keeping branches together), or sheets added by hand.
- **Separate boards** (`src/diagram/separateBoards.ts` `arrangeSheet`, called by `drawnProject`): a system sheet draws its boards joined in one tree, or apart in rows (`boardRows`), whichever needs smaller paper or prints clearly larger; joined SLDs that print comfortably on A3 stay. `DrawingSheet.arrangement` sets it by hand; an issue stores `issuedArrangement`, and a sheet issued apart stays apart. A sheet issued before one of today's layouts draws the new one: `layoutChanged` (`drawingSet.ts`) compares the `issued…` marks with what it draws now, and `sheetChecks` and `publishState` ask for a new revision. Boards fed from elsewhere carry the flag of `src/diagram/feedFlag.ts`, which breaks a long sheet number over lines (`numberLines`). A DB whose only way is a plain load is drawn as its symbol with that way under it (`oneWayDbs`, `onlyWayOf` in `src/diagram/panelBox.ts`; sheets only); `issuedOneWay` marks sheets issued with it.
- **Equal DBs as one symbol** (`src/diagram/dbGroups.ts` `groupEqualDbs`, called by `drawnProject` and by `SystemDiagram`, not on the study tabs): linked typical DBs of one type on one panel with the same incomer are drawn as one symbol (`dbGroups`), figures still from the whole project. A failing DB, one with a fault point or on a busbar riser stays apart. `DrawingInfo.openDbs` lists the groups drawn one by one.
- **Busbar riser sheets** (`src/diagram/riserSheet.ts` `riserSheetDrawing`, laid out for a paper by `src/docs/riserSheetFit.ts` `riserSheetOn`): the system sheet of one board with busbar risers (`riserBoardOf` in `separateBoards.ts` sets `DrawnProject.riserUp`) is a string SVG with the panel at the foot and the risers going up in linked columns, A3 first, then A2 and A1. Every device is placed from `symbolLibrary.tsx` (`symSvg`, `symTurned`, `symStretch`); what the incomer shows comes from `src/model/incomerItems.ts`. Floors below the panel's own level are drawn under the panel (in the riser's first column), the trunking passing beside it with a tee where the feed joins when it also goes up; a further riser going down stands right of the panel's frame. Cable-fed boards name their floor under their id (`WayOpts.floorOf`). `issuedRiserUp` marks sheets issued with it. The System diagram page still draws the riser along the foot.
- **Busbar in rows** (`src/diagram/boardRowsSheet.ts` `boardRowsDrawing`, laid out for a paper by `src/docs/boardRowsFit.ts` `boardRowsOn`): the system sheet that draws one board in full, without risers, whose ways do not fit its paper in one row (`busRowsBoardOf` in `separateBoards.ts` sets `DrawnProject.busRows`). Rows of equal pitch are joined by a dashed link; the supply, flag and generator stand on one line over the busbar's centre. Pieces shared with the riser sheet (ways, incomer, cable text, ATS, clouds) are in `src/diagram/panelSheetParts.ts`. `issuedBusRows` marks sheets issued with it.
- **Numbering** (`renumber`): own sequences per type — `E-SLD-`, `E-RSR-` (risers), `E-ERT-` (earthing), `E-LTG-/E-PWR-/E-ELV-/E-CNT-` (plans); prefix, start, digits, suffix are set per set.
- **Revision control**: `issueSheets` records an issue (transmittal T-001 …), moves each sheet to its next revision (`nextRev`: A→B, P1→P2), stores a fingerprint (`issuedHash`, from `sheetHash`) so a later change can be flagged ("changed since it was issued").
- **Output** (`src/components/docs/sheetRender.tsx`): every sheet is drawn off-screen from the **current** design (`evaluateProject`, not the stored calculation run), framed with the title block (`buildSldSheetHtml`), then saved as one PDF, PDF per sheet, DXF per sheet (R12, `buildSheetDxfPages`), DWG (DXF converted by the CAD engine), a ZIP of everything, or sent to a printer.
- **Drawing register**: built from the actual sheets of the set (`registerRows(set, …)`), as PDF (`registerHtml`), as the first page of the set PDF, or as Excel (`buildRegisterWorkbook`), with the issue history.
- **Riser views** (`RiserView`): working views of the three riser styles with "Add to sheet".
- **Busbar riser form** (`buildRiserForm`, `RiserFormView`): the DEWA "Bus bar riser — details of connected load / max. demand" table.
- **Other drawing exports kept outside the set**: the "Export SLD drawing" dialog (`SldExportDialog`, the SLD as on screen, own title block in `Project.drawing`) and the board-wise sheets of Design ▸ Board (`boardSheetPages`, numbered `E-DB-` on the fly).

Terms used below: *store* = the project object kept in memory and saved to the `.lvds` file; *fingerprint / hash* = a short code computed from what a sheet draws, used to detect change; *SVG* = the vector picture format the diagrams are drawn in; *DXF R12* = the plain CAD exchange format written by `src/docs/dxf.ts`.

## 2. Files, components, functions and stores

| File | Kind | Key functions or components | What they do |
|---|---|---|---|
| `src/model/drawingSet.ts` | model | `DrawingSheet`, `DrawingSet`, `setOf`, `renumber` (:138), `drawable`, `addBoardSheets`, `addLegendSheet`, `addScheduleSheets`, `addEarthingSheet`, `addRiserSheet` (:203), `addDbRiserSheets` (:208), `addEarthRiserSheet`, `earthSheetGaps`, `autoSheets` (:275), `sheetsByCount` (:300), `sheetOfBoard`, `mainSheetNos`, `drawnProject`, `isMvView`, `sheetRefs`, `fromSheetLabels`, `sheetProject` (:356), `scaleOn`, `autoSize`, `nextRev`, `sheetRev`, `issueSheets` (:430), `moveSheet`, `filterSheets`, `statusColor`, `SHEET_HASH_V`, `shownValues` (:535), `sheetHash` (:551), `sheetChecks` (:571), `publishState` (:181), sheet templates (`loadSheetTemplates`, `applyTemplate`), `addSheet`, `movePanelToSheet` | The whole sheet-set data model and its rules (numbering, issue, fingerprints, checks, paper choice). |
| `src/docs/panelSchedule.ts` | report | `panelSchedule`, `panelScheduleBoards` | Load schedule of a main, sub-main, motor control or emergency board (sheet kind `schedule`, E-SCH-001 …): supply block, ways table, board maximum demand, notes |
| `src/docs/scheduleSheet.ts` | report | `ScheduleSheet`, `schedulePages` | Pages of a sheet that is a schedule only, the same for the PDF (`sldSheet.ts`) and the DXF (`sheetDxf.ts`) |
| `src/model/typicalBoards.ts` | model | `typicalSheets`, `boardsByTypical`, `equalBoards` | One sheet for equal sub-main boards: which boards are equal, and which sheet stands for a board no sheet draws |
| `src/docs/typicalSheet.ts`, `src/docs/typicalLayout.ts` | report | `typicalSheet`, `typicalPages` | The sheet of a typical board: drawing, schedule of each board, list of the boards; the same pages for the PDF and the DXF |
| `src/docs/substationSchedule.ts` | report | `substationSchedule` | Substation load schedule: transformers and main boards, each transformer out, standby generator |
| `src/model/scheduleSet.ts` | model | `missingSchedules`, `sharedSchedules` | Which boards have a load schedule in the set; equal boards share one. `addMissingSchedules` in `drawingSet.ts` adds the rest |
| `src/docs/scheduleInfo.ts` | report | `scheduleOfSheet` | What a schedule sheet prints, for the set and for the Load schedules report |
| `src/model/typicalExtras.ts` | model | `floorExtras`, `levelNames` | Boards that only some typical floors have: which floors stay in the group, and which boards are listed under it (DB riser, floor earthing) |
| `src/model/dbRiser.ts` | model | `dbRiserLayout` (:78), `dbRiserOffered` (:72), `dbRiserSummary` (:329), `dbRiserTitles` (:359), `refLines`, `rowsTotal`, `cablesAtGap` | "Boards by level" riser: floors as rows, typical floors on one row, board counts per kind, pages and sheet breaks. |
| `src/model/riserMockup.ts` | model | `addG10RiserMockup` (:22) | Adds a demo G+10 building, 11 SMDBs, 22 feeders, a busbar riser and a riser sheet to the **current** project. |
| `src/components/docs/DrawingsView.tsx` | screen | `DrawingsView`, `withEarthing`, tabs Sheets / SLD layout (schematic scope only) / Title block & numbering / Issues; prop `scope` ('schematic' = non-plan sheets only, shown and exported; 'plans', the default on Design CAD = plan sheets only, no SLD layout tab) | Reports → Drawings: create, filter, bulk-edit, reorder, issue and export the sheets. |
| `src/components/docs/sheetRender.tsx` | report | `renderSheet` (:44), `sheetHtml` (:165), `fullSheetInfo` (:236), `prepareSheets` (:355), `drawingSetPdfParts` (:369), `exportDrawingSet` (:384), `dxfFiles` / `dxfOf` (:268/273), `exportSheetsDxf`, `exportSheetsDwg`, `exportEverythingZip` (:323), `printSheets`, `renderDrawingSetPdf`, `SheetPreview` | Draws each sheet off-screen and builds every export. |
| `src/components/docs/SheetGrid.tsx`, `FurnitureFields.tsx`, `IssueDialog.tsx` | screen | `SheetGrid`, `FurnitureFields` | Thumbnails view, sheet furniture fields, issue dialog. |
| `src/components/sld/SheetWorkspace.tsx` | screen | `SheetList` (:50; props `scope`, `onOpenCad`, `onOpenSld`: 'schematic' hides plan sheets, the Plans menu and shows the plan-sheets link; 'plans' lists plan sheets only, the menu has Plans only, and the foot links to SLD → Sheets), `SheetWorkspace` (:188), `CloudChanges` (:538), `ArrowAdd`, `CloudAdd`, `PublishDialog` (:584), `sheetOutlines` | Design CAD → Sheets: the live sheet with markups, clouds, callouts, settings; Publish with readiness checks. |
| `src/components/sld/sheetUi.ts` | screen | `useSheetUi`, `SheetActions` | Shared ribbon ↔ sheet state (markup tool, zoom). |
| `src/components/drawingView.tsx` | screen | `wheelAction`, `viewKey`, `ZoomChip`, `useSpaceHeld` | Common zoom / pan controls for all drawings. |
| `src/components/RiserView.tsx` | screen | `RiserView` | Design ▸ SLD ▸ Riser: working view of the three riser styles, Add to sheet. |
| `src/components/docs/RiserFormView.tsx` | screen | `RiserFormView` | On-screen busbar riser connected-load / MD form. |
| `src/components/SldExportDialog.tsx` | screen/report | `SldExportDialog`, `currentSvg`, `run` (:39) | Exports the SLD as on screen (PDF, SVG, DXF, DWG) with the project-level title block. |
| `src/components/PaperPreview.tsx` | screen | `pageOf`, `PaperPreview` | Paper preview of report HTML (used by Documents / Study reports). |
| `src/diagram/riserLayout.ts` | calc (layout) | `riserLayout` (:58), `U`, `ROW_H` | Busbar-trunking / cable-chain riser geometry. A collapsed typical row (over 14 floors) has one symbol per group fed the same way (`groupKey`: riser or cable size, kind, rating, boards below). |
| `src/diagram/RiserDiagram.tsx` | screen/report | `RiserDiagram`, `RiserSym`, `RISER_LEGEND`, `RiserLegendSvg` | Draws `riserLayout`. |
| `src/diagram/feederRiserLayout.ts` | calc (layout) | `feederRiserLayout`, `leafSymbol` | Riser with one breaker and cable per fed board; a busway going both ways has a branch down beside the enclosure (`FRBusway.from`). |
| `src/diagram/FeederRiserDiagram.tsx` | screen/report | `FeederRiserDiagram`, `FEEDER_RISER_LEGEND` | Draws `feederRiserLayout`. |
| `src/diagram/dbRiserDrawing.ts` | report | `dbRiserDrawing` (:127), `dbRiserLegend` (:408), `dbRiserSheetNos` (:416) | Printable B&W SVG of each DB riser page. |
| `src/diagram/boardSheet.ts` | report | `boardSheetSvg` (:91) | String-SVG circuit diagram of one board (board-wise export only); a first board without a transformer draws its supply point from `diagram/supplyPoint.ts` (`supplyPoint`) with the symbol from `diagram/sourceSymbol.tsx` (`sourceSymSvg`), black only: the title built by `sheetSupplyTitle` keeps the typed name's case, all lines but the reference are printed (15 pitch, 13 for six rows). |
| `src/docs/boardSheets.ts` | report | `boardSheetPages` (:17), `boardSheetNo`, `boardSheetHtml` | Board-wise A3 sheets numbered `E-DB-` in supply order (not part of the set). |
| `src/diagram/exportSvg.ts` | report | `printableSvg`, `printPalette` (:19), `PRINT_BLACK` (:15), `svgToDxf` (:121), `parseTransform`, `lvTag` | Live SVG → print SVG (colours mapped) and SVG → DXF primitives. |
| `src/diagram/annotations.ts` | calc | `buildAnnotations` (:60), `SHEET_LAYERS`, `DEFAULT_LAYERS` | Result labels (current, VD, fault, PF, loading) printed on the diagram. |
| `src/diagram/legendLayout.ts`, `tagPlacer.ts`, `deviceText.ts`, `svgPath.ts`, `svgDash.ts`, `dragItem.ts` | report helpers | `stringLegendSvg`, `legendHeightMm`, `placeTags`, `obstaclesFromSvg`, `devicePoles`, `deviceKind`, `pathPoints`, `dashedRuns`, `setDragItem` | Legend columns at 2.5 mm text, cable tags that avoid lines, device text, SVG path / dash conversion, palette drag state. |
| `src/docs/sldSheet.ts` | report | `buildSldSheetHtml` (:177), `sheetTitleBlock` (:63), `titleBlockOf`, `SHEET_MM`, `sheetBody`, `legendColumnFits`, `zonesOn` | Frame, title block, legend column, notes, cable schedule of a printed sheet (HTML for PDF); a table under the drawing, or two side by side (`table2`). |
| `src/docs/mvSchedules.ts` | report | `rmuSchedule`, `txSchedule` | The MV overview sheet's RMU and transformer schedules (`SheetTable`s, printed side by side under its drawing); each ratio from the grid source feeding the transformer (`txRatio`). |
| `src/docs/sheetDxf.ts` | report | `sheetPages` (:67), `placeSvg` (:42), `buildSheetDxfPages` (:330), `SHEET_LAYERS` | Same sheet as paper-size R12 DXF with layers; overflow on continuation sheets. |
| `src/docs/dxf.ts`, `dxfFiles.ts`, `dxfLayout.ts` | report | `toDxf` (:136), `namedDxfFiles`, `uniqueDxfFiles`, `dxfExportNotice`, `textInBox`, `wrapDxfText` | DXF writer, file naming and text fitting. |
| `src/docs/drawingRegister.ts` | report | `registerRows` (:8), `registerHtml` (:15) | Register rows from the set; register PDF. |
| `src/docs/registerWorkbook.ts` | report | `buildRegisterWorkbook`, `buildTransmittalWorkbook` | Register and transmittal as Excel. |
| `src/docs/sldNotes.ts` | report | `ABBREVIATIONS`, `abbreviationsIn` (:52), `DEWA_GENERAL_NOTES` (:59) | Abbreviations found in the drawing; standard notes. |
| `src/docs/riserForm.ts` | report | `buildRiserForm` (:44) | DEWA busbar riser form rows and totals. |
| `src/model/integrity.ts` | store | `removeDanglingReferences` (:80) | Removes deleted panels from sheets, clouds and callouts. |
| `src/model/renamePanels.ts` | store | `renamePanels`, `BOARD_LIST_KEYS` | Renames board ids inside `sheet.boards` (not in titles). |

## 3. Inputs — where its data comes from

| Data | From module (ID) | File + function |
|---|---|---|
| Boards, feeders, ties, supply order, board totals and fault level | 06-network-sld-editor | `src/calc/summary.ts:boardsInSupplyOrder, boardSummary, boardTotals`; `src/calc/electrical.ts:evaluateProject, runsOf` |
| SLD and DB diagram pictures (drawn off-screen) | 06-network-sld-editor | `src/components/SystemDiagram.tsx`, `src/components/SingleLineDiagram.tsx` (via `sheetRender.tsx:renderSheet`) |
| Buildings, levels, typical floors | 04-building-load-assessment | `src/model/levels.ts:floorList, boardsWithoutLevel` (used by `riserLayout`, `dbRiserLayout`) |
| Busbar risers and busway rating | 14-busbar | `Project.busRisers`, `src/calc/busbar.ts:sizeRiser` (used by `riserLayout`, `feederRiserLayout`, `buildRiserForm`) |
| Earthing drawings | 09-earthing | `src/diagram/earthingDrawing.ts:earthingDrawing`, `src/diagram/earthRiserDrawing.ts`, `src/model/earthRiser.ts:earthSheetTitles` |
| Plan sheets, title-block templates, pens / plot stamp, markups | 23-cad-sheets-plot-titleblock | `src/docs/planLayout.ts:planDrawing`, `src/model/titleBlock.ts:borderOf`, `src/model/plotSetup.ts:pensFor, plotOf, diagramPenCss`, `src/model/sheetMarkup.ts` |
| Load schedule table on board sheets; connected kW per phase and panel DF for the riser form | 07-load-schedule-panels | `src/docs/loadScheduleDoc.ts:scheduleTable`; `src/docs/mdSheet.ts:connectedPhaseKw, panelDf` |
| Ways, demands and board figures of a load schedule sheet | 07-load-schedule-panels | `src/model/boardRiserWays.ts:groupBoardWays`; `src/calc/panelDemand.ts:panelSummary`; `src/calc/summary.ts:boardSummary` |
| Project revision, changed items for clouds | 26-revisions-changes | `src/model/revisions.ts:currentRevision`; `src/model/sheetChanges.ts:sheetItems` |
| Cable type (fire rated), cable reference numbers | 19-cable-tray-containment | `src/model/cableTypes.ts:cableTypeOf`; `src/model/cableRefs.ts:cableRefsUsed` |
| PDF rendering, printing | 34-electron-desktop | `electron/pdfRender.cjs:htmlToPdf, htmlToPrinter` via `src/util/files.ts:savePdf, renderPdf` |
| DXF → DWG conversion | 21-cad-core | `src/engines/cad/cadEngine.ts:dxfToDwg` |

## 4. Outputs — where its results go

| Result | Used by module (ID) | File + function |
|---|---|---|
| `Project.drawingSet` saved in the project file | 02-project-storage | `src/types.ts` (Project.drawingSet); `src/model/integrity.ts:removeDanglingReferences`; `src/model/projectMigrate.ts` |
| Sheet set PDF parts for the issue package / study reports | 25-reports-exports | `src/components/docs/StudyReportsView.tsx:219` → `drawingSetPdfParts` |
| Drawing register entry in the Export centre | 25-reports-exports | `src/components/docs/exportCatalogue.ts:154` → `registerHtml, registerRows` |
| Transmittals (issues) → submissions | 27-review-submissions-authority | `src/model/submissions.ts:submissionForIssue`, `src/docs/submissionReport.ts:buildTransmittalHtml` |
| Sheet readiness to-do items | 28-dashboard-readiness | `src/calc/dashboard.ts:216` → `sheetChecks` |
| Sheet DXF from the CLI | 31-headless-cli-mcp | `src/headless/rendererExport.ts:runJob` → `dxfFiles`; `src/headless/exportTools.ts:sheetsDxf` |
| Ribbon "Publish / Rev X…" state | 01-app-shell | `src/App.tsx:230` → `publishState` |
| Riser sheet added by the busbar study mock-up | 14-busbar | `src/components/studies/BusbarStudy.tsx:addG10Mockup` → `addG10RiserMockup` |
| Design CAD sheet list, layouts and panel drag between sheets | 23-cad-sheets-plot-titleblock | `src/components/cad/CadSheets.tsx` → `movePanelToSheet`; `SheetWorkspace` |

## 5. User flow — from button click to result

1. Reports → Drawings opens `DrawingsView`; `setOf(project)` gives the set (empty: prefix `E-SLD-`, register on).
2. With no sheets, the screen previews three automatic sets (`sheetsByCount`, `autoSheets('perMdb')`, `autoSheets('perSmdb')`, plus `withEarthing`). "Create sheets" calls `replaceSet` → `onChange({...project, drawingSet})`.
3. Risers are added from Design ▸ SLD ▸ Riser (`RiserView.addSheet` → `addRiserSheet` / `addDbRiserSheets`) or the Drawings "Add riser" select; earthing sheets from the earthing screen (`App.openEarthSheet` → `earthSheetFor`).
4. Editing a sheet (title, size, status, values printed, notes, clouds, callouts, markups) happens in `DrawingsView` side panel or Design CAD → Sheets (`SheetWorkspace`). The live page is redrawn when `key` (`sheetHash` + a few fields, SheetWorkspace.tsx:249) changes, debounced 350 ms, via `sheetHtml`.
5. Preview: `preview1` → `sheetHtml` → `renderSheet` (draws `SystemDiagram` / `SingleLineDiagram` / riser / earthing / plan off-screen) → `printableSvg` → `buildSldSheetHtml`.
6. Issue: Issues tab or Publish → `issueSheets(set, ids, …, sheetHash, sheetItems)` stores rev, date, status, history, `issuedHash`, `issuedItems` and a transmittal.
7. Export: "Export set (one PDF)" → `exportDrawingSet` → `renderDrawingSetPdf` → `drawingSetPdfParts` (register first when on) → `mergePdfs`. "DXF per sheet" → `exportSheetsDxf` → `prepareSheets` → `dxfOf` → `buildSheetDxfPages` → `svgToDxf` + `toDxf`. "Everything as ZIP" → `exportEverythingZip`. Register → `registerHtml` / `buildRegisterWorkbook`.
8. Before publishing, `PublishDialog` lists `sheetChecks` (also shown on the dashboard).

## 6. Linked to (working connections)

- **02-project-storage**: deleted panels are removed from sheets, clouds and callouts (`integrity.ts:removeDanglingReferences`); renamed panels are renamed in `sheet.boards` (`renamePanels.ts`, `BOARD_LIST_KEYS = ['boards']`).
- **14-busbar**: busbar risers drawn with their sized rating (`riserLayout` → `sizeRiser`); `p.busRisers` is part of the riser sheet fingerprint.
- **09-earthing**: earthing and earth riser sheets, with a count check (`earthSheetGaps`).
- **26-revisions-changes**: revision letters, history, "Cloud the changes" from `issuedItems` (`CloudChanges`).
- **27-review-submissions-authority**: each issue becomes a transmittal (`submissionForIssue`).
- **28-dashboard-readiness**: `sheetChecks` feed the to-do list.
- **31-headless-cli-mcp**: `export_dxf drawing=sld` uses the same `dxfFiles` path in a hidden renderer.
- **23-cad-sheets-plot-titleblock**: title-block templates, pens, plot stamp (PDF), plan sheets and markups share the same sheet objects.



---

*Public summary: describes what the module does and how it connects. The engineering review of open issues is kept separately.*
