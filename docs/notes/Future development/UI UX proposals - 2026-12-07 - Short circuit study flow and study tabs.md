# Short circuit study flow, study tabs on the SLD and Quick study — proposal (2026-12-07)

Status: **Approved 2026-12-07 as recommended (D1–D9).** Study tabs on the SLD (no new canvas), Quick study on Home, drawings at the SLD's own scale, fault point mark A, per-study tool sets (3b), sources and running cases (3c). **All nine build steps built and merged 2026-12-08** (PRs 915–925; v2.430–v2.440). Voltage drop and Motor starting tabs have their own mockups: `docs/mockups/vd-study-tab-mockup.html`, `docs/mockups/ms-study-tab-mockup.html`.
Mockup: `docs/mockups/sc-study-flow-mockup.html` + `.png` (screens 1–5, with 2b, 3b, 3c).
Related: [[UI UX proposals - 2026-12-02 - Short circuit only project]] (built, v2.358; this one changes how it is entered and drawn) and [[UI UX proposals - 2026-11-24 - Per-unit fault study, fault points, transformers and cable types]].

## What was asked

- A short circuit study should work without the full project setup, on the SLD canvas the app already has. No new page or canvas.
- Beside System diagram, Board, Earthing and Riser, the SLD gets a tab for each study: Short circuit first, then Voltage drop and Motor starting. Someone who only wants that study opens it and gets only that study's tools.
- In the short circuit view, draw cables and busbars only, at the size and spacing of the real SLD.
- A better fault point mark.
- Cover every kind of source: grid, generator, wind, solar, battery.
- Check the calculation: generator and motor contributions, Ik min, and isolators on Icw.

## Today, checked in the code (main, v2.429)

| Question | Today |
|---|---|
| Short circuit purpose | `project.purpose === 'shortCircuit'` (`src/model/shortCircuitMode.ts`). `SC_VIEWS` and `SC_TABS` (`home`, `sld`, `reports`) hide pages and ribbon tabs. `SC_STRIP_KEYS` narrows the strip to transformer, in-line transformer, generator, MDB, SMDB, cable and motor. `turnIntoFull` clears the purpose. |
| How it starts | Tile 7 in step 2 of the seven-step New project dialog (`src/model/startLevel.ts`, `case 'shortCircuit'`). It does not set `motorContribution`. |
| SLD tabs | `SLD_TAB_LABEL` in `src/components/sld/SldTabs.tsx`: System diagram, Board, Earthing, Riser. |
| Drawing in SC mode | The forms hide breakers and ratings (`BoardFields.tsx`, `BoardPanel.tsx`, `FeederForm.tsx`, `BoardEditForm.tsx`). `SystemDiagram.tsx` still draws the feeder switch, poles and kA, ISO, incomer and busbar rating. |
| SLD sizes | `src/diagram/layout.ts`: `LEAF_W` 132 per way, busbar ±`BUS_HALF` (0.38 × 132 ≈ 50) past the outer ways, `LEVEL_H` 270, `BOX_DY` 94 to an end board. Busbar stroke 4 (`styles.css`). Source r 11, RMU 32 × 26, generator r 14, load or motor r 18, board symbol 44. |
| Fault point mark | `src/diagram/FaultMark.tsx`: zig-zag arrow, boxed id, Ik″ beside it. Used in `SystemDiagram.tsx` on busbars (`busX1 + 14`), cables (leans left) and end boards. |
| Ik″ max: generator and motors | Included on both paths. Board by board: `impedanceToBoard` adds `localSources` (a generator in parallel with X″d and KG; running motors at 5 × Ir, R/X 0.42) in `src/calc/electrical.ts`. Solver (several voltages): `scFromSld.ts` puts generators and motors in the `ScSketch`. Motors count only when `project.motorContribution` is on. |
| Ik min | Exists (`ikMinKa`, column "Ik min (kA)" in `FaultPointsTable.tsx`): c min 0.95, cable R × 1.24 (80 °C). **The two paths differ.** `src/calc/minFault.ts` leaves out the parallel generator and the motors. `src/calc/scSketch.ts` (mode `min`) keeps the generator on X′d. |
| What feeds a fault | Not computed. `FaultPointResult` has no breakdown by source. An MV point (`mvFaultPointResult`) ignores the LV generator and motors feeding back through the transformer. |
| Isolators | Breaking check only (`breakerIcuKa` against the board fault). There is no Icw or conditional rating per circuit; Icw exists only for busbar risers (`src/calc/busbar.ts`). |
| Source kinds | `SourceKind` (`src/types.ts`): utility, generator, pv, wind, battery, other. `supplySourceLevel` (`electrical.ts`) handles a machine on X″d (KG for a generator) and an inverter as k · Ir (default 1.2), and `generatorMinSource` handles X′d or the sustained multiple. Limit: one source per first board; PV, battery or wind in parallel with the grid is not modelled. |

## Proposal

### 1. Quick study on Projects home (screen 1)

- A fifth button, **Quick study** ("One study, no project setup"), beside New project. The wizard keeps its tile 7.
- One dialog in place of the wizard:
  - **Study:** Short circuit / Voltage drop / Motor starting.
  - **Name**, **LV voltage**, **Save in**.
  - **Start the network from:** grid, transformer and main board; LV supply (Source) with its declared fault level; or copy the network of a project (sources, transformers, boards and cables only).
- **Create and draw** opens the SLD on that study's tab, with the start network placed. The Recent card carries a "Short circuit study" badge.
- No client, scope, deliverables or folder template; these can be added later in Project settings.

### 2. Study tabs on the SLD (screens 2, 3)

- The tab row becomes System diagram · Board · Earthing · Riser · **Short circuit · Voltage drop · Motor starting**. Nothing is removed.
- Every study tab is the same canvas and the same layout: a filter on what is drawn, not a new page ([[reuse-sld-canvas-not-new-page]]).
- **Short circuit tab:**
  - Draws sources, RMUs, transformers, generators, motors, busbars (name, voltage, Ik″ on the Fault level layer), cables (name, type, length, runs) and fault marks.
  - Leaves out the feeder switch, its Icu and poles, the board incomer, busbar rating, ISO, meters and load circuits.
  - Nothing is deleted from the file.
- In a full project all seven tabs show. A quick study opens on its own tab, and the other tabs stay on the row.
- SLD ribbon: a **Project** group with **Turn into full project**.
- Fault table: Ik″ max, ip, Ik min, X/R, and a new **Fed by** column (for example "TX-1 28.1 · GEN-1 6.2 · motors 1.6"; boards further down say "through C1").

### 2b. Fault point mark — option A (approved)

- A small solid bolt (12 × 18) with its tip on the fault point, and "**F2** 35.9 kA" on one line beside it, with no box.
- It leans right on a busbar and left on a cable, as today.
- It replaces `FaultMark` on every SLD, not only the Short circuit tab. Black and white in print.

### 3b. What a quick study loads (approved)

| Quick study | Equipment strip | Ribbon (after File · Clipboard · View) | Left out |
|---|---|---|---|
| Short circuit | Transformer · In-line transformer · Generator · MDB / SMDB · Cable · Motor (+ PV / battery inverter, 3c) | Fault level, Fault point · Short circuit, Report · Turn into full project | Breakers and isolators, load circuits, earthing, riser, cable sizing, BOQ |
| Voltage drop | Transformer · MDB / SMDB / DB · Cable · Load point (kW or A, pf) | ΔU layer · Voltage drop, Report · Turn into full project | Fault tools, breakers and isolators, earthing, riser |
| Motor starting | Transformer · Generator · MDB / SMDB · Cable · Motor (kW, starter, LRC) · Other load on the busbar | Starting dip layer · Motor starting, Report · Turn into full project | Fault tools, breakers and isolators, earthing, riser |

The full set of tools comes back with Turn into full project, or when a second study is added to the same project.

### 3c. Sources in each study

| Source | Asked | Short circuit | Voltage drop | Motor starting | Fault model today |
|---|---|---|---|---|---|
| MV grid | Sk″ max / min, X/R | c · U ÷ √3 Zk; Ik min on Sk″ min, c min | Fixed voltage at the TX secondary, tap | Dip through grid + TX | Built |
| LV supply | Ik″ max / min, X/R | Typed level | From the supply point | Dip through that impedance | Built |
| Diesel generator | kVA, X″d, X′d, sustained × Ir | Max X″d with KG; min X′d or sustained × Ir | From its terminals (AVR) | Dip on X′d; warn above 15–20 %; frequency dip not computed | Built |
| Wind, machine (types 1–3) | kVA, X″d (or LRC × Ir) | As a machine | Export: voltage rise | Weak alone: warn | Built (as machine) |
| Wind, full converter (type 4) | kVA, k | Current source k · Ir (IEC 60909-0:2016 converter units) | Export: voltage rise | Cannot supply LRC alone | Built (as inverter) |
| Solar PV | kWp, inverter kVA, k (1.0–1.5) | Current source k · Ir, no voltage factor | Two cases: full load + no PV (drop); light load + full PV (rise) | DOL start alone fails: VFD or soft starter | One supply only |
| Battery (BESS) | kVA, k, surge × Ir and seconds, grid-forming or following | As PV; grid-forming sets the island voltage | Charge = load, discharge = source | OK only if Istart ≤ surge for the start time | One supply only |

**Running cases:**
- Each case ticks which sources run, for example "Grid + PV + motors", "Grid only", "Generator only (island)", "Battery only (island)".
- Ik″ max comes from the strongest case and Ik min from the weakest, each with the case's name. The breaking check reads max; the disconnection check reads min.

**New in the calculation:**
- PV, battery or wind on any board, in parallel with the grid or a generator, as a current source added to the network (both paths).
- An island fed only by inverters gives about 1.2 × Ir. The disconnection check will then often fail, so the study says so and names the fix: an electronic trip, an RCD, or a grid-forming battery with enough surge.

**Out of scope:** DC-side faults of PV and batteries (IEC 61660).

### 4. Turn into full project (screen 4)

- From the ribbon or Project settings, one dialog that previews first:
  - **Kept as drawn:** sources, boards, cables and fault points.
  - **Comes back:** the hidden tabs and fields.
  - **Left as to-do:** 2 outgoing breakers, 3 board incomers, 3 busbar ratings, and the loads of 3 boards.
- **Suggest breakers from the fault level:** off by default. When ticked, each blank breaker gets the smallest Icu ≥ Ik″ and Icm ≥ ip from the database, marked "suggested" until accepted.
- **Keep a copy as the short circuit study:** off by default. Undo turns the change back while the project is open.
- **Fault-duty table:**
  - Breakers: Icu ≥ Ik″ and Icm ≥ ip.
  - Isolators: Icw 1 s, or the conditional rating with the upstream breaker, and Icm. An isolator is never checked on Icu.
  - Busbars: Icw against their own Ik″.

### 5. Full SLD after the change (screen 5)

- Missing switchgear is drawn as a dashed **?** placeholder with its duty, for example "C1: MCCB, Icu ≥ 35.9 kA, Icm ≥ 86.6 kA".
- The same items appear as ordinary to-do lines. **Choose** opens the device picker filtered to devices that meet the duty.

## Decisions

| # | Question | Decision (approved 2026-12-07) |
|---|---|---|
| D1 | Study tabs on the SLD, no new canvas | **Approved** |
| D2 | Fault point mark | **A, approved** |
| D3 | Tools of a quick study | **Study's own tools only, approved (3b)** |
| D4 | Duty of a board incomer (MDB-1 with GEN-1 in parallel) | The current that actually flows through it: the larger of the TX share for a busbar fault (28.1 kA) and the other sources' share for a fault on the TX side (7.8 kA). Show the busbar total (35.9 kA) beside it. |
| D5 | One Ik min rule for both paths | Use the weakest running case. Motors always off; a parallel generator off unless the case is generator-only, then X′d or sustained × Ir. `minFault.ts` and `scSketch.ts` then agree. |
| D6 | Fault table columns in the Short circuit tab | Keep Z (p.u.), add Fed by, and show line-earth only where the earth loop is known. |
| D7 | Motors in a short circuit study | Turn `motorContribution` on when the project is a short circuit study, so a drawn motor counts. |
| D8 | Running cases to start with | Two made automatically: "All sources" and "Weakest supply alone". The user adds more. |
| D9 | Voltage-rise limit for PV and wind export | A free figure on the Source (no authority named by default, [[neutral-source-not-one-authority]]). |

## Build steps (one branch and PR each, in this order)

1. **Short circuit tab:** the SLD tab, and the drawing filter that leaves out switchgear (`SystemDiagram.tsx`, `SldTabs.tsx`). A short circuit project opens on it. Tests: the filter draws no breaker, ISO or rating for a feeder that has them, and the project data is unchanged.
2. **Fault mark A** (`src/diagram/FaultMark.tsx`). Tests: snapshot of the mark on a busbar and on a cable.
3. **Calculation:**
   - One Ik min rule (D5).
   - `motorContribution` for short circuit projects (D7).
   - Fed by: contributions per source at each fault point.
   - The LV generator and motors feeding an MV point through the transformer.

   Tests against hand figures for the screen 3 network.
4. **Quick study on Home** (short circuit first) and the 3b tool set.
5. **Turn into full project** dialog with the fault-duty table (D4), Suggest breakers, and the isolator Icw / conditional rating field.
6. **Full SLD placeholders and to-dos.**
7. **Sources (3c):** running cases (D8), then PV, battery and wind in parallel (calculation first, then the strip item and Source fields).
8. **Voltage drop tab and quick study:** own mockup first.
9. **Motor starting tab and quick study:** own mockup first.

## Step 8: Voltage drop tab (approved 2026-12-08)

Mockup: `docs/mockups/vd-study-tab-mockup.html` (+ `.png`).

- **Voltage drop tab:** the same SLD canvas, with no switchgear and no fault marks.
  - Each cable shows its size, length, Ib and its own ΔU %.
  - Each board shows its ΔU from the transformer's LV terminals.
  - The worst final circuit per board is a dashed stub, with its total against the limit.
  - The inspector shows the path and the room left for final circuits. The table lists the worst path first.
  - Ribbon: ΔU layer, Worst final circuit, Voltage drop, Suggest cable sizes, Report, Turn into full project.
- **Load point:** a strip item (A or kW, pf, phases, cable size, length), saved as an ordinary load circuit.
- **PV rise case:** shown when PV, a battery or wind is drawn. Light load (10 %) with full export, checked against the rise limit on the Source (D9).
- **Quick study:** the dialog's Study choice gains Voltage drop.

| # | Question | Decision (approved 2026-12-08) |
|---|---|---|
| V1 | Where ΔU starts | At the transformer's LV terminals, as the app does today |
| V2 | The limit | One limit from source to load (Project settings, 4 %). The inspector shows the room left for final circuits |
| V3 | Final circuits on the tab | The worst final circuit per board, as a dashed stub (on by default) |
| V4 | Load point | Saved as an ordinary load circuit |
| V5 | Suggest cable sizes | Marks the smallest size that meets the limit as suggested, and never overwrites a typed size |
| V6 | PV rise case | Shown only when PV, a battery or wind is drawn. Light load 10 % of full by default, editable |

## Step 9: Motor starting tab (approved 2026-12-08)

Mockup: `docs/mockups/ms-study-tab-mockup.html` (+ `.png`).

- **Motor starting tab:** the same SLD canvas, with no switchgear. It draws the sources, transformers, generators, busbars, the cables to the motors, the motors with their starters, and an Other load on each busbar.
  - When a motor starts, each busbar shows its dip (what the other loads see) and the motor shows its terminal dip (whether it can start).
  - A "Start on: Grid / Generator only" switch picks the source.
  - The table lists each motor on each source, worst first.
  - The inspector shows the starter, the start current (× Ir), the start pf, both sources' dips and the suggested starter.
  - Ribbon: Dip layer, Start on, Motor starting, Suggest starters, Report, Turn into full project.
- **Quick study:** the dialog's Study choice gains Motor starting. Other load is a strip item.

| # | Question | Decision (approved 2026-12-08) |
|---|---|---|
| M1 | How the dip is worked | From impedances: source and transformer (or the generator on X′d), the cables, and the motor's locked-rotor impedance at its start current and start pf 0.3. Gives a busbar dip and a terminal dip |
| M2 | Limits | Terminals 15 % (today's rule) and a new busbar limit for the other loads, 10 %, both in Project settings |
| M3 | Which motors start | Each motor alone, with the others running as load. A "start together" option per group comes later |
| M4 | Start on | The grid, and Generator only when a generator is drawn (from the step 7a running cases) |
| M5 | Start current per motor | Defaults to the starter's multiple (DOL 6, S/D 2, SS 3, VFD 1.2), editable per motor as × Ir. Start pf 0.3, editable |
| M6 | Suggest starters | For a motor that fails, mark the first starter in DOL → S/D → SS → VFD that passes as suggested. Never change a typed starter |
| M7 | Other load | A lumped load on a busbar (kW, pf), saved as an ordinary load circuit. A full project uses its load schedule instead |

Not in this proposal: DC-side faults; generator frequency dip; a 3D or plan view of the study.
