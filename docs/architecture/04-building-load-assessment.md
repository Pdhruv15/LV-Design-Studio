# 04 — Building model, load assessment (incl. MDB), concept brief and concept report
[← Index](00-index.md) · [Integration map](99-integration-map.md)

## 1. What it does

This module holds the architectural data of the project and the first, concept-stage estimate of the electrical load.

- **Building information**: buildings, levels (a "typical" level can stand for many identical floors), rooms with a room type and an area, flat/tenant layouts ("unit types") placed on levels, and room types with a W/m² density and a demand factor. It also generates DBs and load schedules from the rooms, adds common-area services as feeders, checks each DB against the rooms it serves, and prints a building load summary (TCL / MDL per floor).
- **Load assessment**: before any load schedule exists, it estimates maximum demand (MD) from a building type: area schedule × W/m² for lighting, small power and cooling (each space has a location: only an indoor, cooled space carries cooling, and an outdoor space is outside the GFA total — `LaLocation`, `isCooled`, `isOutdoor`; the Cooling W/m² are a cooling load or the A/C's electrical load — `AcBasis`, `setAcBasis`, `clgInBasis`). The W/m² of the spaces come from a density standard (`laStandards`: the library on this computer, then SpaceDensities.xlsx via `catalog().spaceStandards`; `standardOf`, `againstStandard`, `resetToStandard`, `applyStandard`, `withStandardRows`, `standardsToSheet`), plus services (DHW, cooking, lifts, pumps, EV, special loads, fire and life safety), a diversity per category, a coincidence factor and spare. From the MD it picks the transformers (count × kVA, N or N+1) and a standby generator. "Create MDB + feeders" turns the result into one MDB per duty transformer with one feeder per load category.
- **Project brief** (the "concept brief"): role (consultant / contractor), authority, scope, parties and deliverables. It decides which screens count as "in scope".
- **Concept design report**: a one-page black-and-white A4 PDF built from the load assessment (or the SLD when there is none) and the substation room areas.

"Store" in this document means the project object kept in memory (`Project` in `src/types.ts`); every edit here replaces part of it (`project.building`, `project.loadAssessment`, `project.brief`) and is saved with the project file.

## 2. Files, components, functions and stores

| File | Kind | Key functions or components | What they do |
|---|---|---|---|
| `src/calc/building.ts` | calc | `DEFAULT_ROOM_TYPES`, `roomTypesOf`, `roomLoad`, `unitRoomLoads`, `carParkAreaOf`, `summarizeBuilding`, `builtUpAreaOf`, `dbChecks`, `nextRoomId`, `roomsFromTable`, `spaceAreasFromRooms`, `floorsOf`, `loadRoomTypeLibrary` | Room loads (area × W/m² × DF, flats placed on levels included), per-level and per-building totals, car park area, GFA/BUA, floor list with tags (B1, G, L01…R), DB-vs-rooms check (±30 %), paste of an architect's area schedule, rooms → space-planning areas |
| `src/calc/buildingDesign.ts` | calc | `DEFAULT_RULES`, `plannedDbs`, `generateBuildingDbs`, `applyRiserLengths`, `incomerLengthM`, `defaultServices`, `servicesFromAssessment`, `addServices`, `roomDensities`, `floorLoads`, `unitLoads` | Generates a common DB per floor and a DB per flat with lighting/socket/AC/WH/cooker circuits from room rules; incomer length from the riser; common services as feeders; W/m² and LPD checks |
| `src/calc/loadAssessmentMdb.ts` | calc | `assessmentFeeders`, `spreadFeeders`, `createMdbFromAssessment`, `mdbStep`, `LA_MDB` | Assessment → MDB(s) tagged `generated: 'la:mdb'` and feeders tagged `fromRoom: 'la:<key>'`; feeders sized with `recommend(..., 'optimise')` |
| `src/model/buildingEdit.ts` | model | `findBuilding`, `addBuilding`, `addLevel` | Add buildings/levels without the UI (used by the headless CLI) |
| `src/model/buildingPreset.ts` | model | `bundleFrom`, `mergeBundle`, `roomTypeDiff`, `presetFromBuilding`, `loadBuildingPresets`/`saveBuildingPresets`, `importBuildingPresets`, `unitTypeLibrary`, `withLibraryUnits`, `missingRoomTypes` | Building presets and copying buildings from a past project; flat-layout library |
| `src/model/levels.ts` | model | `floorList`, `findFloor`, `floorLabel`, `matchFloor`, `boardLocation`, `boardsWithoutLevel` | The single list of floors that boards, rooms and drawings link to (by id, not name) |
| `src/model/brief.ts` | model | `ProjectBrief`, `newBrief`, `deliverableCatalog`, `withScope`, `withRole`, `resetToRole`, `applyBrief`, `inScope`, `viewInScope` | Project brief: role, authority, scope, parties, deliverables; fills the project header (owner, consultant…) |
| `src/components/docs/BuildingView.tsx` | screen | `BuildingView` | Building information page: header menus (building, + Building by type, Import, Export), key figures and the numbered tabs; paste rooms, presets, generate DBs, services, summary PDF/Excel |
| `src/components/docs/BuildingLevelsTab.tsx`, `BuildingRoomsTab.tsx`, `BuildingUnitsTab.tsx`, `BuildingRoomTypesTab.tsx`, `BuildingChecksTab.tsx`, `BuildingSiteTab.tsx` | screen | `siteTotals` (site), `unsetTypes` (checks) | The tabs: the site (every building with its quantity, once there is more than one), building details and levels (shown roof first, kept bottom to top), rooms by level, flats / tenants, room types with their rules and limits, and every check. Flats and riser show only when the building needs them (`partShown`) |
| `src/components/docs/BuildingTypeDialog.tsx`, `BuildingCells.tsx` | screen | `BuildingTypeDialog`, `saveBuildingTypes`, `NumCell`, `TextCell` | + New type…, and the typed cells of the grids |
| `src/calc/buildingTypes.ts` | calc | `BUILDING_TYPES`, `buildingTypesOf`, `ownBuildingTypes`, `partShown`, `newBuildingOfType`, `withRoomTypesFor`, `validateBuildingType`, `buildingTypesToRows`, `buildingTypesFromRows` | Building types: starting levels, room types, parts shown and load assessment type; your own types in BuildingTypes.xlsx |
| `src/components/docs/BuildingDesignPanels.tsx` | screen | `LevelUnitsDialog`, `GenerateDialog`, `ServicesDialog` | Dialogs used by `BuildingView` |
| `src/components/docs/BuildingReuse.tsx` | screen | `SavePresetDialog`, `ReuseDialog`, `UnitLibraryDialog` | Save/reuse building presets, copy from a past project |
| `src/calc/loadAssessmentLink.ts` | calc | `laLink`, `updateFromBuilding`, `keepFigures`, `countBuildings` | Building information against the assessment: figures and space mix side by side, what differs, the update and the buildings counted (`LoadAssessment.from`) |
| `src/components/docs/LoadAssessmentLink.tsx` | screen | `LinkStrip`, `UpdateFromBuildingDialog`, `AssessmentLine` | The link strip on Load assessment, its update dialog, and the assessment line on Building information |
| `src/docs/loadGroupWorkbook.ts` | report | `loadGroupWorkbook` | One load group as an Excel file (export button on the group sheet → `exportGroup`) |
| `src/calc/loadAssessmentProgress.ts` | calc | `conceptToDesign` | The assessment, the rooms (`summarizeBuilding`) and the designed load (`buildDashboard` without the `la:` feeders, `floorLoads`, `plannedDbs`) side by side, per building |
| `src/components/docs/ConceptToDesign.tsx` | screen | `ConceptToDesignTable` | The Concept to design table on Load assessment and Building information |
| `src/calc/loadAssessmentLumps.ts` | calc | `lumpOfLoad`, `designedByLump`, `expectedLumps`, `reconcileLumps`, `LUMP_OF_SERVICE` | The assessment's lump feeders (`la:<key>`) against the loads designed so far (service feeders tagged `svc:<id>`, generated room circuits by their points, other loads by a clear load type): each lump is the assessment's kW less what is designed; reduced, removed at zero, never added |
| `src/calc/loadGroups.ts` | calc | `LaGroup`, `rowFigures`, `groupTotals`, `summarize`, `groupCategories`, `groupKva`, `overrides`, `resetOverrides`, `essentialState`, `groupIssues` | Load assessment on group sheets (step 1 of the supply chain: the load only). A group is a class of similar load (villas, BOH, flats, common services) with unit types × quantity; power factor, demand factor and diversity factor are group values that an item may override; each item has an essential (generator) share. `groupCategories` turns the groups into the category list the MDB, concept report and Design Basis already read |
| `src/calc/loadTemplates.ts` | calc | `LOAD_TEMPLATES`, `findTemplates`, `templateRows`, `targetGroup`, `addTemplate`, `isStartingGroup` | Load templates: ready villa and apartment unit types (one row per load type), power and demand factor by load type; added as an ordinary group, a unit type of a group, or in place of the starting group. Other building categories join the same list |
| `src/components/docs/LoadTemplatesTab.tsx` | screen | `LoadTemplatesTab` | **+ Add from template** on the group sheets: search, preview, rows to leave out, quantity, where it goes |
| `src/calc/laDiversity.ts` | calc | `diversityTwice`, `diversityUse`, `projectDiversityOnly`, `sheetDiversityOnly`, `keepBothDiversities` | Diversity on the load sheets and again between the groups (`supply.coincidence`): the maximum demand of each way out, and the reason when both are kept (`LoadAssessment.diversityKept`). |
| `src/calc/laSiteSummary.ts` | calc | `siteSummary` | Stage 1 site load summary: one line per group (effective pf, demand, diversity, essential %), total, site MD/kW/pf/current/generator rows |
| `src/calc/laTransformers.ts` | calc | `txStage` | Stage 2: options table of 1–6 duty units (smallest listed size carrying the site MD at the max loading, loading, one-unit-out, rated A, impedance, fault kA); the Use choice is `LoadAssessment.txStage.duty` |
| `src/components/docs/LoadTransformersTab.tsx` | screen | `LoadTransformersTab` | Transformers tab of the group sheets: Basis table + options table + Use column |
| `src/calc/laSubstations.ts` | calc | `ssStage`, `spreadUnits`, `sharesOf` | Stage 3: the duty units spread over 1–6 substations (standby policy, units per room, LV bus fault level against the board rating), then the share of each group (or item of a services group) per substation with MD, capacity and loading; saved in `LoadAssessment.ssStage`. Once `ssStage.count` is chosen it sets the standby units in `assess().tx.count`; `withSsStage` / `withRedundancy` (`loadAssessment.ts`) keep the redundancy setting in step |
| `src/components/docs/LoadSubstationsTab.tsx` | screen | `LoadSubstationsTab` | Substations tab of the group sheets: Basis, options and split tables |
| `src/calc/laPanels.ts` | calc | `lvStage`, `suggestPanels`, `addPanel`, `setPanel`, `removePanel`, `placePart`, `setParts`, `suggestAgain` | Stage 4: a main LV panel per substation with a busbar section per duty unit, LV panels and an essential board on the sections, and each load line of stage 3 (in 1 to 26 equal parts) placed on a panel, normal and essential apart. Without `LoadAssessment.lvStage.panels` it is the app's suggestion, worked out afresh; the first change writes it down. A panel incomer is loaded to 85 % at most |
| `src/components/docs/LoadPanelsTab.tsx` | screen | `LoadPanelsTab` | LV panels tab of the group sheets: the panels table and the load lines table, rows that open and close (a view only), **Add panels to the SLD…** (`LaPanelsDialog`), the comparison with the SLD |
| `src/model/laBoards.ts` | model | `createLaBoards`, `laBoardsStep`, `lvLoads` | The LV panels on the SLD: RMU, sections, panels, incomers, load feeders, standby transformer (`addStandby`) or couplers, generators of the essential boards, and the space plan when it has none of your own work. Boards are tagged `la:lv:<reference>` and feeders `la:p:<line>:<part>`, so doing it again updates those only |
| `src/model/laLink.ts` | model | `laLinkRows`, `addLaPanels`, `followAssessment`, `laTypeRows`, `linkAgain` | The link of each LV panel with the SLD: not there, concept (follows the assessment on every change of it) or detailed (`Board.laDetailed`, never changed by it). Assessment MD, SLD MD and transformer loading side by side; villas and flats as DBs. `addLaPanels` writes the panel places down first, so a new suggestion cannot move a load that is on the SLD |
| `src/model/typicalDbs.ts` | model | `syncTypical`, `copyTypical` | Typical DBs (`Board.typical`): called by `setProject` in `src/App.tsx`; a change of the lead DB goes to its linked DBs, a linked DB changed itself is unlinked |
| `src/components/docs/LaPanelsDialog.tsx` | screen | `LaPanelsDialog`, `LaCompareTable` | Add panels from load assessment (SLD ribbon **From assessment**, Boards menu, LV panels tab, Maximum demand tab) and the comparison table |
| `src/components/docs/LoadGroupsSheet.tsx` | screen | `LoadGroupsSheet`, `SummaryTab` | Summary tab (the site load summary and Project maximum demand table, diversity between groups and spare typed, a warning when diversity is used twice) + one sheet per group: group-values row, unit-type chips, hideable columns, overrides (right-click to reset), essential marks, sub totals |
| `src/components/docs/LoadAssessmentView.tsx` | screen | `LoadAssessmentView` (`pickType`, `createMdb`, `exportGroup`) | The load assessment page: three tabs (Building type, Load groups, Maximum demand & supply); the six result figures show on the third tab only |
| `src/components/docs/FurnitureFields.tsx` | screen | `FurnitureFields` | **Not part of this module**: drawing-sheet "furniture" (zones, legend, notes) — belongs to 23/24 |
| `src/components/BriefEditor.tsx` | screen | `NewProjectWizard`, `BriefDialog`, `PartiesStep`, `ScopeStep`, `DeliverablesStep` | Brief editing in the new-project wizard and later |
| `src/docs/buildingSummary.ts` | report | `buildingSheet`, `buildingSummaryHtml`, `buildingSummaryWorkbook` | Building load summary per building (PDF and Excel) |
| `src/docs/conceptReport.ts` | report | `conceptReport`, `conceptReportHtml`, `buildConceptReportHtml` | One-page concept design report; an assessment on group sheets prints by main panel instead (`conceptPanels.ts`) |
| `src/calc/laTags.ts` | calc | `LA_LV`, `isLaPanel` | Tag of the boards made from the LV panels. `panelDemand.ts:panelSummary` gives them their own MD, and the main boards an aggregate MD (`Board.aggregateFactor`, applied once in `network/index.ts:boardDiversity`) |
| `src/docs/conceptPanels.ts` | report | `conceptPanels`, `conceptPanelsBody`, `sheetLoad` | The landscape concept report by substation, transformer and main panel, from `lvStage`: MD (no diversity), Aggregate MD (× diversity), future load, generators in kVA and kW, rooms, and the load sheets (Appendix A) |
| `src/docs/designBasis.ts` (callee) | report | `loadAssessmentBasis`, `laBandText`, `laTxText`, `laGenText` | Turns the assessment into the Design Basis section (used by the concept report) |
| Stores | store | `Project.building` (`BuildingInfo`), `Project.loadAssessment` (`LoadAssessment`), `Project.brief` (`ProjectBrief`) — `src/types.ts:651-653`; local libraries in `localStorage`: `lvds.loadAssessmentLibrary`, `lvds.roomTypes`, `lvds.buildingPresets`, `lvds.unitTypes`, `lvds.buildingTypes` | Project data saved in the project file; libraries saved on this computer |

### Group sheets (since v2.553)

`LoadAssessment.groups` (optional) is the load when present: `assess()` then builds its categories from `groupCategories` and its kVA sums from `groupKva` (each item at its own power factor) and runs the same supply sizing as before (`supplyFigures`: coincidence, spare, transformers, generator). The area schedule, services and custom loads stay in the file but no longer drive the result; `groupsFromAssessment` / `withGroups` carry an old assessment over as one group with the same maximum demand (tested for every starting type). The page offers **Switch to group sheets** on an old assessment; new ones start on groups (from a building type on the page, or **Start load assessment** on Building information). Stages 1 (site load summary, `laSiteSummary.ts`), 2 (transformers, `laTransformers.ts`) 3 (substations, `laSubstations.ts`) and 4 (LV panels, `laPanels.ts`) are built. Not built yet: the follow of group quantities and areas on Building information, and sharing a service between buildings (`docs/notes/Future development/Load assessment group sheets - steps 2 and 3.md`).

**Demand factor, whole assessment** (v2.664): `setFlatDemand` puts one factor (0.8) on every group as `LaGroup.flatUf`; an item may still take its own (`LaGroupRow.flatUf`), load on the generator only is left out, and the individual factors (`uf`) stay in the file and apply again when it is taken off. `groupsFromAssessment` writes each category's diversity as the item's individual demand factor (before v2.664: as its diversity factor; the result is the same).

### Identical buildings (`ProjectBuilding.count`)

One entry stands for `buildingCount(b)` buildings. `summarizeBuilding`, the checks, the DB riser and the building summary describe one of them; built-up area, `buildingFigures`, `rowsFromRooms`, `spaceAreasFromRooms`, `conceptToDesign`, the dashboard and the ELV estimate and quantities count all of them. `plannedDbs` gives every copy its own DBs: the first keeps the plain IDs, the others carry `02`, `03`… (`copyTag`) in the ID and in `Board.generated` (`copyOfBoard`). `surplusDbs` lists the DBs left over when the quantity is lowered. ELV supplies of the copies end in `-C02`… and are placed on that copy's boards. Not counted: rooms exported to another program and the room table on a drawing, which list each room once (as they do for typical floors).

### A type per level (`BuildingLevel.typeId`, `use`)

Mixed use: a level may have its own building type; without one it follows the building. `levelTypesShown` shows the Type column (`ProjectBuilding.levelTypes`, or any typed level). The type never changes a load: it adds its usual room types (`withRoomTypesFor`), puts them first in the Rooms list (`usualRoomTypes`), turns on Flats and Equipment through `partShown` (not the riser) and `+ flats` through `levelTakesUnits`. `buildingUses` adds up the levels per use for the Uses grid, with the floor numbers of `floorsOf`; `buildingUseText` is the Use line of the building summary. The load assessment stays one per building.

### Equipment of a room (`BuildingRoom.equipmentKw`, `equipmentDemand`)

Connected kW of machines, chargers and similar, for each of the identical rooms, on top of area × W/m². `roomEquipment` cleans the values (factor 1 when absent) and `roomLoad` adds them, so the level, building and site totals and the DB checks include it. `spaceAreasFromRooms` gives it a row of its own (`room-<id>-eq`), `equipmentFromRooms` one custom load per building (`bi-eq-<building>`) that "Update from Building" replaces, and `generateBuildingDbs` one sized circuit per room (`fromRoom` ends in `:eq`). It is not in a room's lighting or W/m² check. The columns show when the building's Equipment part is on or a room has equipment (`partShown`).

On group sheets "Update from Building" (`updateFromBuilding` with `equipment`) keeps an **Equipment group** (`LaGroup.from = 'building'`): `equipmentTypes` gives a unit type per counted building × its quantity and one item per room. Names, quantities, kW and demand factors are replaced at each update and are read only on the group tab; the power factor, diversity factor, essential share and remarks are matched by id and kept. The group goes when no room has equipment. `laLink` compares room by room, so equipment moved between rooms also shows as "differs". `groupsFromAssessment` puts `bi-eq-` custom loads in this group, so switching to group sheets never counts them twice, and templates neither replace it nor go into it. The link strip shows on a grouped assessment only when there is equipment on either side.

## 3. Inputs — where its data comes from

| Data | From module (ID) | File + function |
|---|---|---|
| Room types library (RoomTypes.xlsx), flat layouts (UnitTypes.xlsx), building types (BuildingTypes.xlsx), Transformers and Generators catalogues (sizes) | 32-component-database | `src/database/catalog.ts:catalog()` used in `building.ts:roomTypesOf`, `buildingPreset.ts:unitTypeLibrary`, `buildingTypes.ts:ownBuildingTypes`, `src/calc/sizeLists.ts` (`txSizeList`, `generatorSizes`: the size lists shared by Load assessment, Space plan and Tx & Gen sizing) |
| Watts per point, max points per circuit, meter limits | 03-parameters-rules (Rules.xlsx via catalog) | `buildingDesign.ts:genPointWatts`, `maxPerCircuit`, `meterFor` → `rule()` |
| Rooms drawn on CAD plans (outline, area) | 22-cad-electrical | `src/model/cadRooms.ts` writes `project.building.rooms` (uses `roomTypesOf`) |
| Rooms from the inbox / exchange package | 30-exchange-inbox | `src/exchange/inbox.ts` (uses `roomTypesOf`) |
| Buildings and levels from the CLI | 31-headless-cli-mcp | `src/headless/buildingTools.ts` → `buildingEdit.ts:addBuilding`/`addLevel` |
| Board demand for DB check, building summary and "designed so far" | 06-network-sld-editor / 07-load-schedule-panels | `src/calc/summary.ts:boardTotals` in `building.ts:dbChecks`, `buildingDesign.ts:floorLoads`; `src/calc/dashboard.ts:buildDashboard` in `loadAssessmentProgress.ts:conceptToDesign` |
| Substation rooms for the concept report | 05-space-planning | `src/calc/dmSubstation.ts:substationsFromProject`, `dmSubstationAreas` in `conceptReport.ts:conceptReport` |
| Revision stamp, design stage | 26-revisions-changes / 03-parameters-rules | `model/revisions.ts:revisionStamp`, `model/designStage.ts:STAGE_INFO` in `conceptReport.ts` |
| Authority choice and templates for the brief | 27-review-submissions-authority | `BriefEditor.tsx:AuthorityPicker` |

## 4. Outputs — where its results go

| Result | Used by module (ID) | File + function |
|---|---|---|
| MDB(s) with transformer kVA and one feeder per load category | 06-network-sld-editor, 12-transformer-generator, 07-load-schedule-panels | `loadAssessmentMdb.ts:createMdbFromAssessment` (boards via `model/transformers.ts:planTransformers`/`applyTransformers`/`withTransformer`) |
| Feeder sizes on those MDBs | 11-breaker-cable-selection | `createMdbFromAssessment` → `sizing.ts:recommend(..., 'optimise')` |
| Generated DBs, circuits, incomers from rooms | 07-load-schedule-panels, 06-network-sld-editor | `buildingDesign.ts:generateBuildingDbs` |
| Common services feeders | 06-network-sld-editor | `buildingDesign.ts:addServices` |
| Floor list / level links | 24-drawings-sld-sheets, 09-earthing, 21-cad-core, 18-lighting-emergency, 07-load-schedule-panels | `levels.ts:floorList` (used in `diagram/riserLayout.ts`, `model/dbRiser.ts`, `model/earthRiser.ts`, `model/luminaireSchedule.ts`, `components/cad/CadPage.tsx`, `PanelsPage.tsx`…) |
| Space-planning areas from rooms | 05-space-planning | `building.ts:spaceAreasFromRooms` ← `SpacePlanView.tsx` |
| Building summary in busbar riser | 14-busbar | `src/calc/busbar.ts` uses `summarizeBuilding` |
| Built-up area for DEWA forms / MD sheet | 07-load-schedule-panels, 03-parameters-rules | `building.ts:builtUpAreaOf` ← `docs/mdSheet.ts`, `model/params.ts`, `ProjectSettings.tsx` |
| DB-vs-rooms check | 28-dashboard-readiness, 07-load-schedule-panels | `building.ts:dbChecks` ← `calc/dashboard.ts`, `LoadScheduleView.tsx` |
| Load assessment section in Design Basis (PDF and Word) | 25-reports-exports | `docs/designBasis.ts:loadAssessmentBasis` (when `inReport`), `docs/studyWord.ts:127` |
| Concept design report PDF | 25-reports-exports | `App.tsx:1309 onConceptReport` → `conceptReport.ts:buildConceptReportHtml` |
| Building summary PDF in export centre | 25-reports-exports | `components/docs/exportCatalogue.ts:188` → `buildingSummaryHtml` |
| Readiness checklist items | 28-dashboard-readiness | `calc/projectReadiness.ts:59-60` |
| Brief scope filtering of findings/screens | 01-app-shell, 28-dashboard-readiness | `brief.ts:inScope`, `viewInScope` |
| Change class / revision labels | 26-revisions-changes | `model/changeClass.ts:37`, `model/revisions.ts:148` |

## 5. User flow — from button click to result

**Load assessment → MDB**
1. Ribbon "Concept" tab → Load assessment (`Ribbon.tsx:515`) → `App.tsx:1623` mounts `LoadAssessmentView`.
2. User picks a building type in the list (`TypeList`: starting types, then "My types") → `pickType` (`LoadAssessmentView.tsx:52`) → `buildingFigures(project)` reads GFA above ground and car park of **every** building (floors of the tallest) → `newAssessment(type, base, lib)` copies the type's rows, services, factors and diversities into `project.loadAssessment`.
3. The link strip (`LinkStrip` in `LoadAssessmentLink.tsx`, figures from `laLink` in `src/calc/loadAssessmentLink.ts`) shows Building information beside the assessment and what differs. "Update from Building…" (`UpdateFromBuildingDialog` → `updateFromBuilding`) takes `buildingFigures` and/or replaces the area schedule with `rowsFromRooms(project, spaces)` (m² mode; rooms and flats of every building, flat rooms as one dwelling Apartment row; each room type counts as the space set on it in Building → Room types, `RoomType.laSpace`, else by id or name, else `SPACE_OF_ROOM_TYPE` — `spaceOfRoomType`; a type set to `carpark` is car park area, `isCarParkType`).
4. Every edit (rows, services, factors, diversity, supply) calls `set(...)` → `onChange` → `setProject(p, { step: true })` (one undo step). `assess(a)` re-runs on each render (`useMemo` on `a`).
5. Right column shows connected kW, MD kVA, VA/m² vs band, `tx` (count × kVA), generator, incomer A; the Concept to design table (`conceptToDesign`: assessment, rooms, designed so far) and, when the MDB feeders are older than the assessment, a notice (`mdbStep`).
6. "Create MDB + feeders" → `createMdb` (line 73) → `createMdbFromAssessment(project, a, target)`: one MDB per duty transformer (`planTransformers`), feeders from `assessmentFeeders` spread by `spreadFeeders`, each sized by `recommend(..., 'optimise')`; earlier `la:` feeders on those boards are replaced. A status line reports transformer loading.
7. "Add to Design Basis report" sets `inReport: true` → printed by `designBasis.ts:loadAssessmentBasis`.

**Building → DBs**
1. Building view (`App.tsx:1622` → `BuildingView`): add building/levels/rooms, paste rooms (`roomsFromTable`), flats per level (`LevelUnitsDialog`).
2. "Generate DBs…" → `GenerateDialog` → `generateBuildingDbs(project, buildingId, sourceBoard)` (DBs, circuits, phase balance, incomer sized).
3. "Common services…" → `ServicesDialog` → `defaultServices` → `addServices(project, board, items)`.
4. "Summary PDF / Excel" → `buildingSummaryHtml` / `buildingSummaryWorkbook`.

**Concept report**: Ribbon "Concept report" → `App.tsx:1309` → `buildConceptReportHtml(project)` → `conceptReport` (assessment via `loadAssessmentBasis`, rooms via `substationsFromProject`/`dmSubstationAreas`) → `savePdf`.

**Brief**: New project wizard (`NewProjectWizard`) or `BriefDialog` → `applyBrief(project, brief)` writes `project.brief` and header fields in `project.info`.

## 6. Linked to (working connections)

- 32-component-database: transformer and generator sizes in `assess` come from the catalogue first (`txSizesOf`, `genSizes`); room types and flat layouts from RoomTypes.xlsx / UnitTypes.xlsx.
- 06/12: `createMdbFromAssessment` makes real MDBs with `sourceKva` = the assessment's transformer and feeders with load kW, demand factor = category diversity, `essential` for generator-backed shares — so the network, transformer and generator studies see the assessment once the button is pressed. Re-running updates the same boards (`generated: 'la:mdb'`) and replaces only `la:` feeders.
- 11: each assessment feeder and each generated incomer is sized by `recommend(..., 'optimise')`.
- 07: `generateBuildingDbs` writes load schedules; `dbChecks` compares DB demand with room-type demand.
- 05: `spaceAreasFromRooms` feeds space planning; concept report reads substation room areas.
- 25: Design Basis and Word study report print the assessment (`loadAssessmentBasis`); building summary is in the export catalogue.
- 28: readiness checklist uses `p.building` and `p.loadAssessment`.
- Levels: `levels.ts` is the single level list used by boards, CAD, risers and earthing (rename shows everywhere).
- The assessment is stored in the project file (`types.ts:653`) and is part of undo (`step: true`) and revision change classes (`changeClass.ts:37`).



---

*Public summary: describes what the module does and how it connects. The engineering review of open issues is kept separately.*
