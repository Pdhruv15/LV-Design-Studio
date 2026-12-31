# 12 — Transformer & generator sizing, parallel transformers, changeover, transformer summary
[← Index](00-index.md) · [Integration map](99-integration-map.md)

## 1. What it does

- **Transformer sizing, one per main board (MDB).** It takes the demand of everything below each main board, can subtract the planned power-factor correction, adds future growth and divides by the design loading limit. It then picks the next size from the DEWA list (500 / 1000 / 1500 kVA), the market standard list (100 … 3150 kVA) or the Transformers catalogue — the same lists as Load assessment and Space plan (`src/calc/sizeLists.ts`; `txGenSizeList` reads the earlier `'iec'` choice). For that size it works out the LV full-load current (FLC), the main ACB, the LV busbar fault level from the impedance (uk %), the voltage regulation, the busbar rating check and the lowest Icu on the MDB. With a bus coupler it checks the outage case (one transformer carries both boards). "Apply to SLD" writes the size back into the network model (`src/calc/txGen.ts` `sizeTransformers`, `transformerChecks`, `applyTransformer`).
- **Standby generator sizing from whole boards.** The engineer ticks boards, or a % share of a board. EMDBs and boards with an ATS are added automatically, and so are circuits marked essential (fire pumps by default). The set must carry the running kVA and the running kW at the loading limit. It must also start the largest motor with a voltage dip of 15 % or less, using a transient reactance X′d of 25 % (`sizeGeneratorByBoards`, `chooseGenerator` in `src/calc/sizing.ts`).
- **Transformers in parallel through closed bus couplers.** Load sharing in proportion to kVA ÷ uk %, the coupler current, and checks on vector group, impedance (±10 %) and rating ratio (2 : 1) (`src/calc/parallelTx.ts` `parallelOperation`).
- **Standby transformer on a main LV panel** (`Project.standbyTxs`, `src/model/standbyTx.ts`). It has no board of its own: a normally open, interlocked breaker to each busbar section (main board) it can feed. It carries nothing in normal running and is not a source of the short circuit cases; `transformerOutage` puts it in place of the failed transformer, and the sizing checks each section's demand against its rating. `withStandbyUnits` lists it as a transformer for the MV side only (ring drawing, RMU tee-offs, schedules).
- **Transformer model helpers.** These create MDBs with transformers, number them TX-n, set RMU and substation, and move panels between transformers (`src/model/transformers.ts`).
- **Emergency changeover.** Either an ATS (4P, switched neutral, open or closed transition, AC-31B / AC-33B) or two interlocked incomers (ACB from 630 A, draw-out). The results feed the SLD symbol and the BOQ (`src/model/changeover.ts`, `src/diagram/ChangeoverSym.tsx`).
- **"Summary of the TCL at transformer level" (DEWA form).** One row per transformer, grouped by substation: main breaker and setting, fault duty, connected load per phase (TCL = total connected load), D.F (demand factor), MDL (maximum demand load), kWh meters and CT ratios (`src/docs/txSummary.ts` `buildTxSummary`, `src/components/docs/TxSummaryView.tsx`).

**Answer to "which demand source?":** transformer and generator sizing both use the **network model**, i.e. boards and feeders. Load-schedule circuits are stored as the same `project.feeders`, so DB schedules count too. The figure comes from `boardTotals` in `src/calc/summary.ts`: Σ (loadKw × demandFactor) with kW and kvar kept separate, minus the capacitor steps that are switched in. No board-level diversity is applied. The **load assessment** (module 04) runs a separate sizing of its own (`assess` in `src/calc/loadAssessment.ts:372-380`) and writes its result into the MDBs through `withTransformer` / `planTransformers`. The TCL summary uses a third figure, TCL × D.F (`panelDf`).

## 2. Files, components, functions and stores

"Store" here means the project object in memory; this module has no store of its own. Its choices are saved in `project.txGen` (`src/types.ts:660`) and `project.studySettings`.

| File | Kind | Key functions or components | What they do |
|---|---|---|---|
| `src/calc/transformerVoltage.ts` | calc | `MV_VOLTAGES_KV`, `LV_VOLTAGES_V`, `TAP_STEPS_PCT`, `VECTOR_GROUPS`, `transformerPrimaryKv`, `tapBoostPct`, `transformerKind` | Transformer primary voltage (own, else grid source, else 11 kV), tap boost on the secondary (counted in the upstream voltage drop at the main board) and the pick-list values |
| `src/calc/txGen.ts` | calc | `TxGenPlan`, `TXGEN_DEFAULTS`, `txGenPlanOf`, `DEWA_TRANSFORMER_KVA`, `sizesOf`, `typicalImpedancePct`, `transformerChecks`, `sizeTransformers`, `applyTransformer`, `sizeGeneratorByBoards` | Main sizing engine for transformers per MDB and the generator from boards |
| `src/calc/sizing.ts` | calc | `STANDARD_TRANSFORMER_KVA`, `STANDARD_GENERATOR_KVA`, `chooseGenerator`, `generatorRatedKw`, `generatorForBoard`, `generatorChoiceForBoard`, `isEssential`, `standbyBoards`, `essentialFeeders`, legacy `sizeTransformer`, `sizeGenerator` | Standard size lists, generator selection rule (kVA, kW, motor start), and older whole-project sizing (used only by tests) |
| `src/model/interlocks.ts` | model | `interlockGroups`, `interlockOfTie`, `couplerLines`, `mainIncomerPoles` | Interlock of incomers and bus couplers, their poles, and the coupler mark on separate sheets |
| `src/calc/couplerPositions.ts` | calc | `couplerPositions` | Loading, coupler current and fault level in each position the interlock allows |
| `src/calc/parallelTx.ts` | calc | `parallelOperation` | Load sharing, coupler current and parallel-operation conditions (IEC 60076-8) |
| `src/model/standbyTx.ts` | model | `addStandby`, `standbySections`, `standbyFor`, `withStandbyUnits` | Standby transformer: where it can go, its default size and breakers, and its place on the MV side |
| `src/calc/motor.ts` | calc | `STARTERS`, `runningKva`, `startingKva`, `GENERATOR_XD_TRANSIENT_PCT` (25), `MOTOR_START_DIP_LIMIT_PCT` (15), `motorStartDipPct` | Motor starting kVA by starter type and the dip on a generator |
| `src/calc/electrical.ts` | calc (shared, module 06) | `transformerImpedance`, `parallelGroup`, `parallelZ`, `impedanceToBoard`, `faultCurrentKA`, `DEFAULT_TRANSFORMER_XR` (5), `C_MAX` (1.05) | Transformer impedance referred to LV, parallel source impedance, Ik″ |
| `src/calc/scenario.ts` | calc (shared) | `GENERATOR_XD_SUBTRANSIENT_PCT` (15, defined in `electrical.ts`, re-exported), `generatorScenario` | Network on generator supply, using standby kVA and X″d 15 % (X/R 10, `GENERATOR_XR`). The same formula gives the fault level of a first board whose source is a generator with its rating typed (`supplySourceLevel`) |
| `src/components/studies/SizingStudy.tsx` | screen | `TransformerGeneratorStudy` (`apply`, `applyGen`, `exportSheet`) | Studies → Transformer and generator sizing page; PDF / Excel sheet. It starts with the settings of the load assessment and the space plan beside its own (`txGenLink`, `keepTxGenSettings` in `src/calc/txGen.ts`), shows the Transformers and Generator concept-to-design tables (`SupplyConceptTable` with a study row, `GeneratorConceptTable`; `supplyProgress`, `generatorProgress` in `src/calc/supplyProgress.ts`), an "In the plan" column, and a button that opens Panels with the emergency boards on and the generator filled in (`suggestedGeneratorKva`) |
| `src/components/MvSidePage.tsx` | screen | `MvSidePage`, `MvSummary` | MV side tab (ribbon tab `mv`, view `mv-side`, next to the SLD) in four sub-tabs: Substations (`SubstationGrid` + summary cards), Transformers (`TransformersTab`), RMUs (`MvRmusView` on `docs/mvRmuSheet.ts`: one ClassicGrid table, a section per loop in ring order; cell edits go through `model/rmuEdit.ts` `saveRmu`; the SLD opening an RMU selects its row and opens Edit RMU) and Grid & generators (`MvGridView`: two ClassicGrid tables, the MV sources on `docs/mvSourceSheet.ts` and the MV loops on `docs/mvLoopSheet.ts`, edits through `model/hvSupply.ts` and `model/mvLoops.ts`; under them `HvSupplyCard part="grid-details"`/`"source-details"` for the fields the cells do not reach, and `SubstationsCard`) |
| `src/components/mvRibbon.ts` | model | `MvRibbonTools`, `MvSideRibbon`, `useMvRibbon` | The MV side ribbon tab's row tools (Add, Fill down, Edit, Delete, Copy, Paste): each view publishes its active row, add label and handlers by value through `MvSidePage` `onRibbon` → `RibbonActions['mvSide']`; greyed off the page |
| `src/components/MvMenu.tsx` | component | `MvMenu` | Right-click menu of the MV side tables (`.tree-menu` look, Esc / outside click closes, arrows + Enter) |
| `src/components/MvEditDialogs.tsx` | component | `EditSubstationDialog`, `EditTransformerDialog`, `EditGeneratorDialog`, `MvConfirm`, `mvSourceMenu`, `useMvDialogs` | The MV side edit windows (Save = one undo step, Ctrl/⌘+Enter, Esc cancels), the confirm window and the hook the four tabs use to open them; Edit RMU is `RmuEditForm` |
| `src/model/mvEdit.ts` | model | `applyTxDraft`, `applySubstationDraft`, `applyGenDraft`, `removeTransformer`, `duplicateMvSource`, `toggleMvSourceOff` | Draft → project steps of those windows and their number rules (`TX_RULES`, `GEN_RULES`); tests `mvEdit.test.ts`, `MvMenus.test.tsx` |
| `src/components/MvTree.tsx` | screen | `MvTree` | the MV side page's left tree (App's left slot when `view === 'mv-side'`, instead of `PanelTree`; the same fixed 175 px): grid source → loop → substation → RMU → transformer, generators last; open state in `mvTreeOpen`, search, click `onPick` (App `mvFocus` → `MvSidePage` `focus`), double-click / F2 edit windows (`useMvDialogs`), right-click menus (`MvMenu`), header buttons on the selected substation (+ add on its loop, edit, ▲ ▼, delete), drag a substation onto a loop or substation, Alt+↑↓ ring order |
| `src/model/mvLoops.ts`, `src/model/mvRadial.ts`, `src/docs/mvLoopSheet.ts` | model | `loopSummaries`, `radialOpening`, `buildMvLoopSheet`, `applyMvLoopEdits` | MV loops and their **TYPE** (`MvLoop.networkType`: absent = open ring, `radial`, `closed-ring`): checks and currents per type; a radial N/O that cuts off RMUs is an error, shown on the loop, RMUs and Substations tables (tests: `mvLoops.test.ts`, `mvLoopSheet.test.ts`, `mvNetworkType.test.ts`) |
| `src/calc/mvAlternate.ts`, `src/model/mvPrimary.ts`, `src/diagram/mvPrimaryGeom.ts`, `src/diagram/jumpers.ts` | model, calc, diagram | `usableAlternate`, `changeoverSources`, `asNormallyFed`, `feederRoutes`, `psGeometry`, `jumperPaths` | Primary selective: `Rmu.altLoopId` (alternate radial feeder) and `MvLoop.reverse` (cable order). Changeover loads in `loopSummaries`, LV fault levels from either supply, RMUs checked against MV bus section A or B (`rmuBusFault`), and the drawing of the paired feeders with jumpers (tests: `mvPrimary.test.ts`, `mvAlternate.test.ts`, `mvPrimaryGeom.test.ts`, `jumpers.test.ts`) |
| `src/calc/mvRing.ts`, `src/docs/mvSectionSheet.ts` | calc, model | `mvRing`, `parseLoopCable`, `sectionEnds`, `matchSections`, `updateMvSection`, `buildMvSectionSheet`, `applyMvSectionEdits` | Cable sections of a loop (`MvLoop.sections`, found by their two ends: RMU name, `tx:<board>`, '' = supply): current per section, worst with one section out, fault level at each RMU (`kA AT RMU`, grid only); their ratings take the place of the loop's overload check. `renameRmu` and `renamePanels` rewrite the ends; stale pairs are dropped at the next section edit |
| `src/calc/mvMeshLevels.ts`, `src/calc/mvMesh.ts`, `src/calc/mvMeshNodal.ts`, `src/model/mvMesh.ts`, `src/docs/mvMeshSheet.ts`, `src/docs/mvMeshReport.ts`, `src/diagram/mvMeshGeom.ts` | calc, model, docs, diagram | `meshLevels`, `meshGridOf`, `meshRmuNames`, `mvMesh`, `mvLinksOf`, `buildMvLinkSheet`, `applyMvLinkEdits`, `mvMeshReport`, `meshPlan`, `meshGeometry` | MV mesh: `Project.mvLinks` and `mvLinksParallel`, V breaker ways. `meshGridOf` is the one supply level behind a mesh RMU (`supplyFor`, fault points, grading, RMU and switchboard checks). The RMUs of the mesh are a separate slot of `mvPlan` (`Ring.mesh`), listed apart from the loops (tests: `mvMesh.test.ts`, `mvMeshGeom.test.ts`) |
| `src/model/mvTree.ts` | model | `mvTree`, `visibleNodes`, `filterTree`, `focusSubstation`, `loopOfSubstation` | the tree's nodes (ids `grid:`, `loop:`, `ss:`, `rmu:`, `tx:`, `gen:`) from `substationGrid` (tests: `mvTree.test.ts`, `MvTree.test.tsx`); `substations.ts` adds `moveSubstationTo`, `deleteSubstation`, `substationIsEmpty` |
| `src/components/SubstationGrid.tsx` | screen | `SubstationGrid`, `Ed` | Substations grid: a row per transformer under merged substation, loop and RMU cells with the substation totals; in-place cells (`Ed`, F2 / Enter / typing; double-click opens the row part's window), right-click row menu, Ctrl+Enter insert, blank row, collapse, empty substations pruned on leaving |
| `src/model/substationGrid.ts` | model | `substationGrid`, `insertTransformerBelow`, `createSubstation`, `pruneEmptySubstations`, `ratingText`, `statusOf` | rows and edits of the Substations grid (tests: `substationGrid.test.ts`) |
| `src/calc/substationSchedule.ts` | calc | `substationSchedule` | One row per substation (ring order, from `substationRows`): RMUs, transformers (units from `txUnits`), installed and firm (N−1) kVA, demand from `sizeTransformers`, loading, N−1 loading and MV current; main boards with no substation as a last row; a total row |
| `src/components/TransformersTab.tsx` | screen | `TransformersTab` | MV side → Transformers: the Transformers: concept to design table (`SupplyConceptTable`, `src/calc/supplyProgress.ts`) at the top; add DEWA transformers + MDBs, one card per transformer (kVA, substation, RMU, demand, loading, size needed, Use … kVA) (its RMU column lists each RMU's free tee-offs, `model/substations.ts` `rmuChoices`), move panels |
| `src/components/SubstationsCard.tsx` | screen | `SubstationsCard` | MV side → Substations: one row per substation in ring order (type, location, RMUs, transformers, owner, checks), ▲ ▼, + Substation, + RMU |
| `src/model/transformers.ts` | model | `mainBoards`, `txTag`, `mainOf`, `supplyChain`, `withTransformer`, `planTransformers`, `applyTransformers`, `setTransformer`, `setRmu`, `setSubstation`, `nextRmus`, `moveUnder` | Edits to the project for transformers / MDBs / RMUs / bus ties |
| `src/model/changeover.ts` | model | `ACB_FROM_A`, `isInterlocked`, `incomersOf`, `boardRatingA`, `generatorFlcA`, `changeoverBreakers`, `atsOf`, `atsLines`, `breakerLines` | Changeover device data for SLD labels and BOQ |
| `src/diagram/ChangeoverSym.tsx` | screen (SLD drawing) | `CO_ROWS`, `CO_GEN_REACH`, `ChangeoverIncomers` | Draws the mains + generator incomers with instruments, PMU and SPD |
| `src/docs/txSummary.ts` | report | `CT_PRIMARIES`, `ctFor`, `breakerSetting`, `buildTxSummary`, `addTransformerRow`, `nextSubstationName`, `rowCtText`, `acbText` | Builds the DEWA TCL summary form |
| `src/components/docs/TxSummaryView.tsx` | screen / report | `TxSummaryView` | Editable TCL summary form (inside the load schedule view) |
| `src/components/docs/TxRowEditDialog.tsx` | screen | `TxRowEditDialog` | Double-click dialog for one transformer row |

## 3. Inputs — where its data comes from

| Data | From module (ID) | File + function |
|---|---|---|
| Boards, hierarchy, `sourceKva`, `sourceImpedancePct`, `sourceXr`, `vectorGroup`, `ratedCurrentA`, `standby`, bus ties | 06-network-sld-editor | `src/types.ts` Board / BusTie; `src/calc/summary.ts` `boardsInSupplyOrder` |
| Feeder / circuit demand (kW, PF, demand factor, essential, starter) | 06-network-sld-editor, 07-load-schedule-panels | `src/calc/summary.ts` `boardTotals` (load-schedule circuits are `project.feeders`) |
| Future growth, transformer / generator max loading, PF target | 03-parameters-rules | `src/types.ts` `StudySettings`, `settingsOf` (defaults 20 %, 80 %, 80 %) |
| Planned PF correction kvar per main board | 13-power-factor-correction | `src/calc/pfc.ts` `planPfc` → `mains[].plannedKvar` (used in `sizeTransformers`) |
| Switched capacitor steps on a board | 13-power-factor-correction | `src/calc/capSwitching.ts` `switchedOnBoard` (via `boardTotals`) |
| Transformer Z % and generator kW from the component catalogue | 32-component-database | `src/database/catalog.ts` `transformerFor`, `generatorFor` |
| Breaker ratings / Icu steps from the database | 32-component-database | `src/calc/sizing.ts` `breakerRatings`, `icuSteps` (used in `changeover.ts`) |
| Load-assessment transformer count and size | 04-building-load-assessment | `src/calc/loadAssessmentMdb.ts` `createMdbFromAssessment` → `withTransformer`, `planTransformers` |
| Existing-installation checks shown on the page | 33-quick-calcs-existing | `src/components/studies/ExistingChecks.tsx` `ExistingChecksCard` |
| Project info for the TCL form header | 02-project-storage / 03-parameters-rules | `src/docs/txSummary.ts` `buildTxSummary` (`project.info`) |
| Per-phase connected kW, panel D.F | 07-load-schedule-panels | `src/docs/mdSheet.ts` `connectedPhaseKw`, `panelDf` |

## 4. Outputs — where its results go

| Result | Used by module (ID) | File + function |
|---|---|---|
| `sourceKva`, `sourceImpedancePct`, busbar `ratedCurrentA` written to MDB | 06-network-sld-editor (fault levels), 10, 11, 14 | `src/calc/txGen.ts` `applyTransformer`; `src/model/transformers.ts` `withTransformer`, `setTransformer` → `src/calc/electrical.ts` `impedanceToBoard` |
| `standby.kva` written to the generator board | 06-network-sld-editor, 16-load-flow-engines (generator scenario) | `SizingStudy.tsx` `applyGen` → `src/calc/scenario.ts` `generatorScenario` |
| Transformer / generator rows in the study report (incl. parallel operation) | 25-reports-exports | `src/docs/studyReport.ts` (`key === 'sizing'`, ~line 375) |
| Capacity verification and load section in the calculation report | 25-reports-exports | `src/docs/calcSections.ts` `case 'sizing'`, `loadSection` |
| Design basis and compliance statements | 25-reports-exports | `src/docs/designBasis.ts:100`, `src/docs/compliance.ts:35` |
| Dashboard to-do items (Icu below LV fault; generator) | 28-dashboard-readiness | `src/calc/dashboard.ts:85`, `:178` |
| Transformer units per board for the earthing plan | 09-earthing | `src/model/earthingPlan.ts` `txUnits` |
| Changeover breakers / ATS lines on the SLD | 06-network-sld-editor, 24-drawings-sld-sheets | `src/components/SystemDiagram.tsx`, `src/diagram/panelLabels.ts`, `src/diagram/layout.ts` |
| Changeover breakers / ATS in the bill of materials | 20-equipment-boq-pricing | `src/calc/bom.ts:151` |
| TCL summary sheet in the Excel submission pack | 25-reports-exports | `src/docs/formWorkbook.ts:183` `buildTxSummary` |
| Generator auto-size when a generator is dropped on the SLD | 06-network-sld-editor | `src/model/sldEdit.ts:312` `generatorForBoard` |

## 5. User flow — from button click to result

**Transformer and generator sizing page (Studies → Sizing, `view === 'sizing'` in `src/App.tsx:1586`)**
1. `TransformerGeneratorStudy` reads the plan with `txGenPlanOf(project)` and runs `sizeTransformers` and `sizeGeneratorByBoards` in `useMemo`.
2. Settings inputs (Future growth, Max loading) call `setS`, which writes `project.studySettings`. Size list, "After PF correction", outage loading and board ticks call `setPlan`, which writes `project.txGen`.
3. `sizeTransformers`: for each main board, `boardTotals` gives P and Q. Planned PFC from `planPfc` is subtracted. Design kVA = S × (1 + g) ÷ L, then the next standard size is chosen, or a split when the design kVA is above the largest size. Then `transformerChecks` runs and gives FLC, ACB, Ik″ (from `transformerImpedance` and `parallelZ`), regulation, busbar and Icu. Finally the outage case is checked over the first bus tie.
4. "Apply to SLD" → `apply` → `applyTransformer`, which writes kVA, Z % and busbar. The status line asks the user to re-run the calculations (F5).
5. Generator: board ticks or % shares → `setGenBoard`. `sizeGeneratorByBoards` adds up the picked boards, adds the essential circuits outside them, finds the largest motor start and calls `chooseGenerator`.
6. "Set N kVA on <board>" (only when exactly one board has a standby set) → `applyGen`, which writes `board.standby = { kva }`.
7. "PDF sheet" / "Excel" → `exportSheet` → `buildSection('sizing')`, then `buildStudyReportHtml` / `buildStudyWorkbook`.

**Panels → Transformers tab (`src/components/PanelsPage.tsx:42`)**
1. Number of transformers and DEWA sizes, substation, RMU option and ties → `planTransformers`. "Create" → `applyTransformers`.
2. The kVA drop-down in the loading table → `setTransformer` → `withTransformer`.
3. "Move" → `moveUnder`, which re-parents the panels and flags their incomer lengths to check.

**TCL summary form (in `LoadScheduleView`)**
1. `buildTxSummary` builds the rows. Typing in a cell writes to `board.supply.*`, `summaryLoad`, `summaryMeters` or `mdDemandFactor`. Double-clicking a row opens `TxRowEditDialog`, whose `onSave` sends a patch.
2. "+ Transformer" → `addTransformerRow`; "+ Substation" → `nextSubstationName`.

**Incomers and couplers (`CouplerPositionsTable`)**
1. `interlockGroups` groups the main boards joined by normally open couplers. As many breakers may be closed as there are transformers: 2 of 3 for two transformers and a coupler. A coupler set to None (`BusTie.interlock: false`) or normally closed is not in a group.
2. `couplerPositions` works out normal running and each transformer out, with every coupler or standby transformer that can take its load. A coupler without an interlock is also checked closed with all transformers in. The highest loading and fault level govern.
3. The coupler dialog on the SLD sets poles and interlock (`updateTie`). The drawings, schedules and BOQ read them from `src/model/interlocks.ts`.

**Sources and their connections (`SourcesTable`)**
1. `sourceItems` (`src/calc/sourceLinks.ts`) lists each generator and transformer with its rated current, breaker, link (busbar trunking, cable or fire-rated cable), size and length. A size is calculated until one is typed or picked.
2. A length writes `Board.standby.link` or `Board.sourceLink`. Only then is the connection drawn (`generatorNotes`, `transformerNote`) and measured in the BOQ.
3. The "Feeds" ticks call `shareGenerator` (`src/model/generatorSets.ts`): the other boards keep a copy of the set with `sharedWith` naming the board that has it. Everything that counts generators skips those copies.
4. The connection is not part of the fault level or voltage drop of the boards.

## 6. Linked to (working connections)

- **06-network-sld-editor.** Sizes are written into the board fields that `impedanceToBoard` reads. Fault levels and Icu checks on every feeder follow after a recalculation.
- **03-parameters-rules.** The growth and loading limits come from `settingsOf`.
- **13-power-factor-correction.** Planned kvar are optionally taken off the transformer demand (`plan.includePfc`).
- **04-building-load-assessment.** The assessment creates or updates the MDB transformers through `withTransformer` / `planTransformers`.
- **25-reports-exports.** Study report, calculation report, design basis, compliance and the TCL summary in Excel.
- **28-dashboard-readiness.** Icu to-do items and the generator summary.
- **09-earthing.** `txUnits` uses the `n1` and `split` results.
- **20-equipment-boq-pricing.** `changeoverBreakers` and `atsOf` feed the BOM.
- **16-load-flow-engines / 06.** The generator kVA written by `applyGen` drives `generatorScenario`.
- **32-component-database.** Catalogue transformer Z % (`typicalImpedancePct`) and generator kW (`generatorRatedKw`).



---

*Public summary: describes what the module does and how it connects. The engineering review of open issues is kept separately.*
