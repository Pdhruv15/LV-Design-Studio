# MV RMU Loop Management & Source Segregation — Proposal & Phase-Wise Plan (2026-12-13)

Status: **Approved 2026-12-13 (L1–L5 as recommended); Phases 1–4 implemented on `transformer_rmu_substation_sync`**.

Mockup (black-and-white IEC style): `docs/mockups/mv-rmu-loop-management-mockup.html`

---

## 1. Problem Statement

Today, `mvPlan` groups RMUs into rings **strictly by `GridSource`**. All RMUs on one utility grid source (or MV switchboard) collapse into a single loop:
- You cannot split substations into **Loop 1** (e.g. SS-1, SS-2) and **Loop 2** (e.g. SS-3, SS-4) under the same utility or MV switchboard.
- You cannot segregate loops by **feed source type** — for example, Loop 1 fed from the utility grid, Loop 2 fed from a Solar PV + BESS step-up plant, and Loop 3 fed from a generator synchronising panel or dedicated interconnecting transformer.
- Normally open (N/O) points can only be toggled via SLD right-click; there is no N/O selector in the RMU table and no per-loop N−1 ring loading check.

---

## 2. Where Loop References Live & How They Stay in Sync

| Layer | Reference | Kept in sync by |
|---|---|---|
| **Project data** | `project.mvLoops?: MvLoop[]` (`id`, `name`, `feedKind`, `sourceId`, `mvSourceId`, `txBoardId`, `section`, `kv`, `ratedA`, `cable`, `lengthM`) and `Rmu.loopId?: string` | `src/model/mvLoops.ts`, `src/model/hvSupply.ts`, `src/model/integrity.ts` |
| **Revision diff** | `mvLoops` tracked as Engineering (`E`) in `DATA_SETS` and `PROJECT_CLASS` | `src/model/revisions.ts`, `src/model/changeClass.ts` |
| **Ring layout** | `mvPlan(project).rings` emits one `Ring` per named loop (carrying `ring.loop`), preserving default grid-source rings when `loopId` is unset | `src/diagram/mvArrangement.ts` |
| **Substations** | `substationRows(project)` inherits each substation's `ring` index from `mvPlan`, so ▲/▼ reordering and N/O checks automatically stay scoped per loop | `src/model/substations.ts` |

---

## 3. Phase-Wise Implementation Plan

### Phase 1 — Data Model, Loop Engine & Integrity (Done — no UI change)
- **Model (`src/types.ts`):** `MvLoop`, `MvLoopFeedKind` (`'grid' | 'mv-switchboard' | 'mv-source' | 'transformer'`), `Rmu.loopId`, `Project.mvLoops`.
- **Operations (`src/model/mvLoops.ts`):**
  - `addMvLoop`, `updateMvLoop`, `removeMvLoop` (clears `Rmu.loopId` on removal).
  - `assignRmuLoop` and `assignSubstationLoop` (moves every RMU in a substation to the chosen loop in one action).
  - `setLoopNormallyOpen` (enforces a single N/O point per loop by clearing any prior N/O on the same loop; blocks single-ring-way `RT` units).
  - `loopSummaries` (per-loop substations, RMUs, transformers, installed kVA, demand kVA, N−1 full-loop current $I = S / (\sqrt{3} \cdot U_{kV})$, % loading vs `ratedA`, and N/O / missing-source checks).
- **Ring planner (`src/diagram/mvArrangement.ts`):** `mvPlan` creates distinct `Ring`s per `MvLoop`, 100% backward-compatible when `mvLoops` is absent.
- **Integrity (`src/model/integrity.ts`, `src/model/hvSupply.ts`):** checks dangling `loopId`, `sourceId`, `mvSourceId`, `txBoardId`, and cleans up links when a grid source is deleted.

### Phase 2 — Management UI in `Panels → Transformers` (Awaiting UI approval)
- **MV Loops table** inside `HvSupplyCard.tsx`: add/edit/remove loops, choose **Feed type** (`Utility grid`, `MV switchboard`, `MV source (Solar/DG/BESS)`, `Transformer`), pick the specific source/bus section, enter cable & rated A, and view live N−1 loading % and N/O checks.
- **RMU table** in `HvSupplyCard.tsx`: add **Loop** dropdown and **N/O** dropdown (`None`, `R1`, `R2`) directly in the table.
- **Substations card** (`SubstationsCard.tsx`): add **Loop** column so an engineer can assign an entire substation (and all its RMUs) to Loop 1 / Loop 2 in one click, while ▲/▼ reorders substations within their loop.

### Phase 3 — System SLD Drawing, Right-Click & Filtering (Awaiting UI approval)
- **SLD loop headers & source symbols** (`MvRing.tsx`, `mvArrangement.ts`): draw each loop's name (`LOOP-1 · Utility`, `LOOP-2 · Solar PV`), rated cable/current note, and matching feed source symbol (Grid sine, Solar PV, Generator sync, BESS, or Transformer) at the top of that ring.
- **SLD right-click menus** (`sldMenu.ts`, `sldMenuRun.ts`): add **Loop ▸** submenu on RMUs and substation frames, and keep **Normally open ▸** synced via `setLoopNormallyOpen`.
- **View → Show filter** (`mvShow.ts`): add loop entries (`Show LOOP-1 only`, `Show LOOP-2 only`) alongside Substation / RMU / Transformer filters.

### Phase 4 — Source-Segregated Calculations, Reports & BOQ (After Phase 2–3)
- **Fault & impedance routing (`src/calc/electrical.ts`, `src/calc/scFromSld.ts`):** for loops fed by a dedicated `mvSourceId` (e.g. Solar PV or Generator Sync) or `txBoardId`, route the loop's RMUs and downstream transformers to that source's impedance instead of the default utility grid.
- **Open-loop half-ring loading & MV cable VD:** split each loop at its `normallyOpen` switch into Leg 1 (left of N/O) and Leg 2 (right of N/O) to report normal-mode current per leg vs N−1 full-loop current, plus MV ring cable voltage drop.
- **Reports & BOQ:** add an **MV Loop & N/O Schedule** table to the Calculation / Study reports (black-and-white) and include MV loop cable lengths in the BOQ when entered.

---

## 4. Decisions Needed Before Phase 2

- **L1 — Loop assignment granularity:** Assign at **Substation** level (moving all RMUs in that substation together, with per-RMU override in the RMU table) — **Recommended**, or per-RMU only.
- **L2 — Single N/O enforcement:** Automatically clear the previous N/O on the same loop when setting a new N/O — **Recommended**, or allow multiple N/O points with a warning only (as today).
- **L3 — Where the MV Loops table lives:** Inside **Panels → Transformers → MV supply and RMUs** (alongside Grid Sources, MV Sources, and RMUs) — **Recommended**, or a dedicated tab.
- **L4 — Dedicated Solar/DG loop fault modelling (Phase 4):** Should a loop fed by `feedKind: 'mv-source'` calculate downstream transformer fault levels strictly from that MV source (islanded from the utility grid unless linked via MV switchboard Bus A/B)? — **Recommended: Yes**.
- **L5 — SLD loop framing:** Draw a light dash-dot header/label per loop above its substations (as in Panel A of the mockup) — **Recommended**, or label only at the ring feed point.
