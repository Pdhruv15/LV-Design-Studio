# Lean PDF Report Proposal — LV Design Studio

> **Scope:** Proposal only (no source changes). Based on code review of `src/docs/*` and `src/components/docs/exportCatalogue.ts` plus real Chromium PDF renders of the committed sample project (`src/data/sampleProject.ts` — 5 boards, 37 circuits) and committed print fixtures (`tests/fixtures/printDocs.ts`). Authority-specific submission forms stay as prescribed.

---

## 1. Summary Table

| Report | Pages now (sample) | Main clutter | Proposed pages |
|---|---:|---|---:|
| Calculation report | 27 | 4-page repeated "Needs attention" dump (32 partial-selectivity rows), per-section Input/Criteria/Method/Result boilerplate, 7-page SC dump (per-unit, cable-end, L-N), embedded 4-page Cable Schedule, 2-page internal Calculation Record | 8–10 |
| Full study report (all 12 studies) | 51 | 5 pages front matter (Cover + duplicate Doc Control + internal Calc Record + split TOC), 5 mostly blank Design Basis pages with forced page breaks, 4-page duplicate Results Summary + 3 charts, 5-page triple-repeated cable appendices, empty Busbar & pointer-only Cable Schedule pages | 16–20 |
| Single study report (wrapper overhead) | 15–23 | 14–15 pages of mandatory boilerplate wrapper (Cover, Doc Control, Calc Record, TOC, 5 Design Basis pages, Results Summary, Compliance, Equipment & Refs appendices) added to every single 1–3 page study | 2–5 |
| — Load assessment (`load`) | 15 (1 body) | Wrapper overhead; repeats Criteria & Design load table from Sizing | 2 (1 in full) |
| — Transformer & generator (`sizing`) | 16 (2 body) | Wrapper overhead; repeats Criteria & Verification table duplicating Transformers table; authority name in method note | 2–3 (1–2 in full) |
| — LV distribution (`dist`) | 16 (2 body) | Wrapper overhead; duplicates Board table from `load`/`lf` and Feeder table from `cable` | 2 (1 in full) |
| — Cable & breaker sizing (`cable`) | 20 (3 body + 2 app) | Wrapper overhead; bulky 9-row feeder cards on top of full table + verification table; repeats Design Basis | 3–4 (2 in full) |
| — Load flow & voltage drop (`lf`) | 18 (2 body + 2 app) | Wrapper overhead; orphaned headings; repeats Busbar kW/kVA from `load` | 3 (1–2 in full) |
| — Short circuit (`sc`) | 23 (4 body + 5 app) | Wrapper overhead; 10-bullet textbook method; busbar Ik″ repeated 3×; 37-row breaker/end/L-N/per-unit dumps in main body | 3–4 (2 in full) |
| — Earth fault loop (`earth`) | 19 (2 body + 3 app) | Wrapper overhead; 4-decimal `Max Zs` on 1,500 Ω RCD limits; 21 final circuits in main body | 3 (1–2 in full) |
| — Protection discrimination (`disc`) | 17 (2 body) | Wrapper overhead; every final-circuit MCB repeated under one DB incomer as individual `WARNING` rows | 2–3 (1–2 in full) |
| — Power factor correction (`pfc`) | 17 (2 body) | Wrapper overhead; 13-column table with blank Existing/Below columns; Main boards table duplicates KPI cards; orphaned Notes header | 2 (1 in full) |
| — Busbar trunking risers (`busbar`) | 16 (1 empty) | Prints full page of prose + "Nothing in scope" when no risers exist; 15-column wide table | 2 (omit if none) |
| — Phase balance (`phase`) | 17 (3 body) | Wrapper overhead; orphaned heading; 21 final-circuit unbalanced rows in main body; long method essay | 2–3 (1–2 in full) |
| — Cable schedule study (`schedules`) | 18 (1 ptr + 3 app) | Blank 1-page pointer section ("Boards: 5, See Appendix A") + duplicates standalone Cable Schedule | Remove wrapper (1–2) |
| Voltage drop page PDF | 2 | Always-shown `Motor start (%)` column blank on 88% of rows; `Type` repeats `To`; 3-decimal `mV/A/m`; empty half-page "Needs attention" box | 1–2 |
| DB load distribution schedule PDF | 1 / DB | Keep authority-prescribed layout; minor cleanup for generic IEC mode (hide unused point columns, unify header/page no.) | 1 / DB |
| Cable schedule PDF | 1 | No header/footer/page no.; blank `Tray route` column; unexplained numeric `Ref`; left-aligned numbers; mixes sub-mains & final circuits | 1 |
| Equipment schedule PDF | 1 | No header/footer/page no.; blank `Manufacturer`, `Model`, `Surge protection` columns | 1 |
| Cable tray schedule PDF | 1 (fixture) | Blank `From`, `To`, `Panels` columns; redundant `Path` ("A only"); embedded BOQ repeats BOQ report | 1 (1/route + sum) |
| Project summary PDF | 1 | 4 of 10 KPI tiles empty dashes; inconsistent header/footer; `100.00 kvar` excessive decimals | 1 |
| Standalone PFC calculator PDF | 2 (fixture) | Spills to 2 pages; verbose derivation code block repeats Bank Selection table; "Other targets" table low value | 1 |
| UPS & battery sizing PDF | 1 (fixture) | Internal rows (`Calculation basis: estimate`, `Battery data issue: None`); inline formula text | 1 / UPS |
| Solar PV sizing PDF | 1 (fixture) | Verbose temperature-coefficient prose; third-party tool name in footer disclaimer; 2-decimal areas | 1 |
| Containment calculation PDF | 1 (fixture) | Clean 1-pager; minor header/number format alignment only | 1 |
| Lightning protection PDF | 2 (fixture) | Blank ESE inputs shown when Mesh selected; `Down conductors` table duplicated verbatim in `Quantities`; all-"Not set" SPD table | 1–2 |
| Specification PDF | Varies | Already user-controlled; keep lean cover/header conventions and concise DATA REQUIRED banner | Unchanged |
| Authority MD / TCL forms workbook | 6 | Authority-prescribed layout — keep as is | 6 (keep) |
| Substation area form (DM-D-013) | 1 / sub | Authority-prescribed layout — keep as is | 1 / sub (keep) |
| Drawing register PDF | 1 (fixture) | Clean 1-pager; minor title-block alignment | 1 |
| Bill of quantities / BOQ summary | 8 / 1 | 3 front-matter pages before Bill A; blank `Page` column when unpaginated; internal scope-review box on tender issue | 6–7 / 1 |
| Variation register PDF | 1+ | Clean; remove internal UI menu hint ("BOM / Cost → Revisions") | 1 + 1 / VO |
| Building summary PDF | 1 / bldg | Clean; 2 decimals on areas/kW, missing page footer | 1 / bldg |
| Submission register PDF | 2 | Forced blank page 2 when no comments exist | 1–2 |
| Issue package cover | 5 (fixture) | 3-page dump of all 36 warnings + 2-page dump of every study's Method bullets repeated verbatim on the cover | 1 |

---

## 2. Report-by-Report Audit & Lean Proposals

### 2.1 Calculation Report (`calc-report`)
- **(a) Keep:** Compact Page-1 title block, overall study pass/warning/fail summary, **failing items only** (plus grouped warning count), concise 6-row Design Basis, and the core engineering tables for Load, Transformer/Generator Sizing, Cable & Breaker Sizing (sub-mains/feeders), Voltage Drop, Short Circuit (busbars + governing breaker per board), Earth Fault Loop (sub-mains + worst per DB), Discrimination (sub-main/incomer pairs), and PFC (when applicable).
- **(b) Move to optional appendix:** Full final-circuit rows for Cable Sizing, Short Circuit (cable-end faults, L-N faults, per-unit impedance/fault tables), Earth Fault Loop (all DB final circuits), and Discrimination (DB MCB pairs); Cable Schedule (already its own Export Centre PDF).
- **(c) Remove:**
  - 3-page "Items needing attention" table duplicating the Discrimination table (and its redundant `Value: WARNING` column).
  - Per-section `Input`, `Design criteria`, and `Result` KV tables that repeat Page-1 Design Basis and the first row of the table directly beneath them.
  - Textbook `Method` bullet lists repeated in every section (replace with a 1-line basis reference under each heading).
  - Embedded 4-page Cable Schedule (`Section 9`, duplicates `cable-schedule` and `Section 3`).
  - 2-page `Calculation record` & `Assumptions` bloat: internal `Project ID not assigned`, `file format version 5`, `LV Design Studio 2.529 · built-in calculation engine (no external engine used)`, `Standard editions: not verified`, `Final-design requirement: not set`, and hardcoded authority disclaimer. Replace with a 4-line engineering basis & verification footer note.
- **(d) Proposed lean layout (A4 landscape, ~8–10 pages on sample):**
  1. **Page 1 — Cover strip, Compliance Summary & Design Basis:** Standard title block (top-right); Study Status table (`Study | Checked | Pass | Warn | Fail | Status`); Open Failures / Grouped Warnings box (max 1 line per failure, warnings grouped by board/study); compact 2-column Design Basis table (`System`, `Ambient / Ground`, `VD limit`, `Cable family`, `Sizing limits`, `Standards`).
  2. **Sections 1–8 (flow continuously, no forced blank half-pages; 1-line method note + lean result table(s) per study):** Load → Sizing → Cable & Breaker (feeders; DB finals summarised per DB) → Voltage Drop (busbars + feeders + motors) → Short Circuit (busbars + governing breaker check) → Earth Fault Loop (feeders + worst per DB) → Discrimination (sub-main pairs + DB summary) → PFC (only if banks required).
  3. **End note (compact box):** Engineering assumptions (4 concise bullets), cable data source status, and 1-line engineering check disclaimer.
  4. **Optional Appendix (toggleable, off by default):** Full final-circuit tables, per-unit/cable-end/L-N fault tables.
- **(e) Source:** `src/docs/calcReport.ts` (`buildReportHtml`, `calcReportData`, `sectionHtml`, `CALC_REPORT_STUDIES`), `src/docs/calcRecord.ts` (`buildCalcRecord`, `calcRecordHtml`), `src/docs/issuePackage.ts` (`unresolvedChecks`), `src/docs/studyReport.ts` (`buildSection`).

---

### 2.2 Study Report Wrapper & Design Report (`study-report`)
- **(a) Keep:** Cover page (combined with compact Document Control & revision history on Page 1), Contents with page numbers (only for multi-study reports > 4 pages), compact Design Basis (1 page combining System Overview, Codes/Standards, and Design Criteria — omitting unset fields cleanly), selected Study sections, 1-page Master Compliance Summary, and optional Appendices (detail tables + A3 SLDs).
- **(b) Move to optional appendix:** Full per-circuit tables (`cable`, `lf`, `sc`, `earth`, `phase`), Equipment Data sheet, Reference Documents register, A3 SLDs. Make the entire Design Basis & Compliance wrapper **optional (off by default for single-study exports)**.
- **(c) Remove:**
  - Separate Page-2 `Document control` (duplicates Cover metadata and signature table).
  - Page-3 `Calculation record` (internal file schema version, app version, software-engine text, hardcoded authority text).
  - 5 forced page breaks in Design Basis (`Executive summary`, `Project scope`, `Electrical system description`, `Codes and standards`, `Design criteria`) that produce 4 mostly empty pages full of `"Not defined"` and internal UI menu hints (`(Project → Brief)`, `(Reports → Study reports → Output)`, `(Revisions → Issue revision)`).
  - Duplicate `Results summary` section (Section 18 — 3 pages repeating Transformers, Generator, Boards, Capacitor Banks, Load Summary, Cable Summary, and 3 low-density bar charts already shown in the studies).
  - `Results summary` table tacked onto the bottom of `Contents` (splits awkwardly across pages 4–5).
  - Duplicate `Calculation basis` standards table (printed in both Section 4 and Appendix D).
  - Hardcoded authority reference in `compliance.ts` (`Cable / breaker limits (<authority> Appendix 5)` → use `Authority cable / breaker limits`).
  - Blank `Study` pages when a selected study has no items (e.g., Busbar risers with 0 risers) and pointer-only `Section 17 Cable schedule`.
- **(d) Proposed lean layout (A4 landscape, ~16–20 pages full / 2–5 pages single study):**
  - **Multi-study report:**
    1. **Page 1 — Cover & Document Control:** Logo, Title, Project/Client/Consultant/Contractor/Location, Doc No., Rev, Date, Issue Status, Scope, compact Revision History (last 4), Sign-off (Prepared / Checked / Approved).
    2. **Page 2 — Contents & Compliance Summary:** Table of contents (with page numbers) + Master Compliance table (`Check | Governing Item | Calculated | Limit / Rating | Margin | Status`) + overall status line.
    3. **Page 3 — Design Basis (1 page):** Brief system narrative (supply, transformers, distribution, standby/UPS if present), Standards list, and compact Design Criteria table (Parameter | Value | Source — no "App default" nag column).
    4. **Study Sections (continuous flow; break before major study only if < 35% page left):** Lean study sections (detailed below).
    5. **Optional Appendices (A–C only when populated):** A. Detailed Circuit Calculations (one unified table per discipline — never repeating the same cable 3 times); B. Single Line Diagrams (A3 landscape); C. Equipment & Reference Register.
  - **Single-study report:** Skip Cover/Contents/Design Basis by default → use standard Page-1 header block (same as Calculation/VD reports) + 4-row Scope/Criteria strip + Study tables + compact sign-off/disclaimer footer.
- **(e) Source:** `src/docs/studyReport.ts` (`buildStudyReportHtml`, `planReport`, `buildSection`), `src/docs/reportFrame.ts` (`coverPageHtml`, `documentControlHtml`, `tocHtml`), `src/docs/designBasis.ts` (`buildDesignBasis`, `designBasisSections`), `src/docs/compliance.ts` (`buildResults`, `resultsSections`), `src/docs/appendices.ts` (`planAppendices`, `equipmentData`), `src/docs/calcSections.ts` (`structureSection`).

---

### 2.3 Individual Study Sections (in `studyReport.ts` & `calcSections.ts`)

#### 2.3.1 Load Assessment (`load`)
- **(a) Keep:** System totals (Connected kW, Max Demand kW / kVA, Diversity ratio, PF, Current A) and `Load at each board` table.
- **(b) Move to optional appendix:** Building concept load assessment (`loadAssessmentBasis`, when enabled).
- **(c) Remove:** Boilerplate `Input` table, `Design criteria` (already in Design Basis), `Result` KV table (duplicates MDB row), and `Design load of each main board` (duplicates `sizing` Transformers table).
- **(d) Proposed lean layout (A4 landscape, 1 page in report / 2 pages standalone):**
  - 1-line basis note (demand factors, growth %, design loading %).
  - Table `Board Load Summary`: `Board | Connected (kW) | Demand (kW) | DF | Demand (kVA) | PF | Ib (A)` (with Total / Root row bolded).
  - Pass/fail: informational (no pass/fail statuses unless a demand cap is set).
- **(e) Source:** `src/docs/calcSections.ts` (`loadSection`).

#### 2.3.2 Transformer & Standby Generator Sizing (`sizing`)
- **(a) Keep:** Transformer sizing table (1 row/main board), Parallel operation / Outage check (only when couplers exist), Existing installation checks (only when existing boards exist), MV sources/checks (only when MV generation exists), Standby Generator sizing summary (only when essential loads exist).
- **(b) Move to optional appendix:** `Standby generator — loads` itemized list (already flagged `appendix` in `calcSections.ts`).
- **(c) Remove:** Redundant `Verification — Capacity verification` table (repeats every figure from `Transformers` and `Standby generator — size` directly below them!); hardcoded authority name in Method bullet (`next <authority> standard size` → `next standard size`); per-section Criteria table; 1-row `Installed: —` orphan split.
- **(d) Proposed lean layout (A4 landscape, 1–2 pages in report / 2–3 pages standalone):**
  - 1-line criteria strip: `Growth % | Max Tx loading % | Max Gen loading % | Motor dip limit %`.
  - Table `Transformers`: `Board | Demand (kVA) | PF | Design (kVA) | Selected (kVA) | Installed (kVA) | Loading (%) | FLC (A) | Main Breaker (A) | LV Ik″ (kA) | Reg. (%) | Status`.
  - Conditional tables (only if present): `Bus Coupler / Parallel Check`, `Existing Supply Checks`, `MV Sources`.
  - Table `Standby Generator` (compact 1-row table or 6-row KV): `Essential (kW/kVA) | Running Design (kVA) | Motor Start Design (kVA, dip %) | Governing | Selected (kVA) | Installed (kVA) | Loading (%) | Status`.
  - Pass/fail: `PASS` / `WARNING` / `FAIL` / `NOT CHECKED` per transformer & generator.
- **(e) Source:** `src/docs/studyReport.ts` (`baseSection` case `'sizing'`), `src/docs/calcSections.ts` (`structureSection` case `'sizing'`).

#### 2.3.3 LV Distribution (`dist`)
- **(a) Keep:** Distribution boards schedule (rating, demand, loading, fault level) and Major feeders summary (only when `cable` study is NOT also in the report).
- **(b) Move to optional appendix:** None.
- **(c) Remove:** Duplicate `Major feeders` table when `cable` or `lf` is included in the same report; redundant `Input`/`Criteria`/`Method` boilerplate.
- **(d) Proposed lean layout (A4 landscape, 1 page in report / 2 pages standalone):**
  - Table `Distribution Boards`: `Board | Type | Fed From | Busbar (A) | Demand (A) | Loading (%) | Ik″ (kA) | Status`.
  - Table `Major Interconnecting Feeders` (omit if `cable` study present): `Circuit | From | To | Breaker | Cable | Ib (A) | Iz (A) | Status`.
  - Pass/fail: board loading (`≤ 100%` / `≤ 85%` warn) and feeder `Ib ≤ In ≤ Iz`.
- **(e) Source:** `src/docs/calcSections.ts` (`distributionSection`).

#### 2.3.4 Cable & Breaker Sizing (`cable`)
- **(a) Keep:** Compact design criteria strip (ambient, ground/soil if buried cables exist, method basis), main sub-main/feeder sizing table, per-board summary of final circuits, and fire-rated life-safety warning when present.
- **(b) Move to optional appendix:** Full DB final-circuit sizing rows (e.g., 21 rows of DB-GF1) when > 15 circuits total.
- **(c) Remove:**
  - `9.5 Selection — major feeders` card grid (4+ bulky 9-row cards repeating data already in the feeder table!).
  - `Result` box repeating `Ambient: 45 °C`.
  - Separate `Ib ≤ In ≤ Iz` status column alongside `Result` (combine into `Status` + concise `Remark` only on fail/warn, or keep one `Status` column).
  - Ground temperature / soil resistivity rows when no circuit uses buried method D1/D2.
- **(d) Proposed lean layout (A4 landscape, 2 pages in report / 3–4 pages standalone):**
  - 1-line basis strip: `Ambient °C | Cable family | Criteria: Ib ≤ In ≤ Iz, ΔV ≤ limit, Icu ≥ Ik″`.
  - Table `Sub-Main & Equipment Feeders`: `Circuit | From | To | Cable (+ CPC) | Method | Derating | Ib (A) | In (A) | Iz (A) | ΔV (%) | Status`.
  - Table `Final Circuits Summary (by DB)` (plus any failing/warning final circuits listed explicitly): `Board | Circuits | Pass | Warn | Fail | Status`.
  - Optional Appendix: full final-circuit sizing table with same columns.
- **(e) Source:** `src/docs/studyReport.ts` (`baseSection` case `'cable'`), `src/docs/calcSections.ts` (`structureSection` case `'cable'`, `cableStatus`).

#### 2.3.5 Load Flow & Voltage Drop (`lf`)
- **(a) Keep:** Busbar voltage profile table, feeder voltage drop table (sub-mains & equipment), motor starting drop table (only when motors exist).
- **(b) Move to optional appendix:** Full feeder table only on large projects (> 40 feeders); keep in main body for normal projects so the engineer sees the actual drops without flipping to an appendix.
- **(c) Remove:** Duplicate `Connected (kW)` / `Demand (kW)` / `Demand (kVA)` columns in `Busbars` when `load` study is present (or keep compact `Demand (kVA)` only); redundant `Verification — worst circuit on each board` table when the `Feeders` table is right above it; orphaned section headings (`break-after: avoid` must wrap heading + caption + thead).
- **(d) Proposed lean layout (A4 landscape, 1–2 pages in report / 3 pages standalone):**
  - 1-line basis strip: `Nominal V | VD limit (%) | Conductor temp (°C) | Motor start limit (%)`.
  - Table `Busbar Voltages & Loading`: `Board | Demand (kVA) | PF | Ib (A) | Rating (A) | Loading (%) | Voltage (V) | Drop (%) | Status`.
  - Table `Feeder Voltage Drop`: `Circuit | From | To | Cable | Length (m) | Ib (A) | PF | ΔV Cable (%) | ΔV Total (%) | Status`.
  - Table `Motor Starting Voltage Drop` (only if motors exist): `Circuit | From | Motor | Running ΔV (%) | Starting ΔV (%) | Limit (%) | Status`.
- **(e) Source:** `src/docs/studyReport.ts` (`baseSection` case `'lf'`), `src/docs/calcSections.ts` (`structureSection` case `'lf'`).

#### 2.3.6 Short Circuit (`sc`)
- **(a) Keep:** Busbar fault summary (`Ik″ max`, `Ik min`, `Peak ip`, `X/R`, governing breaker `Icu` & margin — ALL in one unified busbar table!), MV switchboard faults (if MV sources), Incomer/Making checks (only when entered), Marked fault points (only when placed), and any failing breakers listed explicitly.
- **(b) Move to optional appendix:** Full per-circuit `Breaker breaking capacity` table (when all circuits on a board share the same busbar fault and `Icu` passes), `Fault at the end of each cable`, `Phase-neutral fault`, `Impedance data in per unit`, and `Fault at the busbars in per unit`.
- **(c) Remove:**
  - Triple repetition of `Ik″` across `Fault levels at the busbars`, `Fault at the busbars in per unit`, and `Verification — Breaking capacity at each busbar`.
  - 10-bullet textbook `Method` essay (condense to 3 lines: IEC 60909-0 simplified basis, `c_max = 1.05` / `c_min = 0.95`, MV source & motor/gen contribution state).
  - 21 repeated identical DB-GF1 rows (`10.95 kA`, `15 kA`, `37.01 %`, `PASS`) in the main body.
- **(d) Proposed lean layout (A4 landscape, 2 pages in report / 3–4 pages standalone):**
  - 3-line basis note (c_max/c_min, MV impedance, motor/gen contribution, simplified IEC 60909-0 note).
  - Table `Busbar Fault Levels & Breaking Capacity Verification`: `Board | Fed From | Busbar (A) | Ik″ max (kA) | Ik min (kA) | Peak ip (kA) | X/R | Min Icu (kA) | Margin (kA) | Breakers (P/W/F) | Status`.
  - Conditional tables (only if applicable): `MV Switchboard Faults`, `Incomer / Making Capacity Checks`, `Marked Fault Points`, `Non-Passing Breakers` (only if any warn/fail).
  - Optional Appendix: Per-circuit breaking capacity, Cable-end faults, L-N faults, Per-unit impedance & busbar tables.
- **(e) Source:** `src/docs/studyReport.ts` (`baseSection` case `'sc'`), `src/docs/calcSections.ts` (`structureSection` case `'sc'`).

#### 2.3.7 Earth Fault Loop Impedance & Disconnection (`earth`)
- **(a) Keep:** Basis line (`TN-S`, `c_min = 0.95`, `0.4 s / 5 s`, `k`), Board-level verification summary, Sub-main & equipment circuit EFLI table, Standby generator earth-fault table (if applicable), Phase adiabatic check (if clearing time/I²t entered), and any failing/warning final circuits.
- **(b) Move to optional appendix:** Passing final-circuit EFLI rows (e.g., 21 rows of DB-GF1).
- **(c) Remove:**
  - 4-decimal formatting on huge RCD `Max Zs` values (`1,517.4690 Ω` → show `> 500 Ω (RCD)` or whole ohms when `≥ 10 Ω`; `2` decimals for `0.1–10 Ω`, `3` decimals `< 0.1 Ω`).
  - Redundant `If (A)` 1-decimal precision on kiloamp faults (`17,728.7 A` → whole amps `17,729 A`).
  - Verbose 4-paragraph Method essay (condense to 2–3 lines).
- **(d) Proposed lean layout (A4 landscape, 1–2 pages in report / 3 pages standalone):**
  - 2-line basis strip: `TN-S | c_min = 0.95 | Disconnection: 0.4 s final / 5 s dist. | Adiabatic k`.
  - Table `Board EFLI Summary`: `Board | Circuits | Worst Zs / Max Zs (%) | Pass / Warn / Fail | Status`.
  - Table `Distribution & Equipment Circuits (plus any failing/warning finals)`: `Circuit | Board | Breaker | CPC (mm²) | Zs (Ω) | Max Zs (Ω) | If (A) | Ia (A) | Req. (s) | Disc. | Min CPC (mm²) | Status`.
  - Conditional: `Standby Generator EFLI`, `Phase Adiabatic Check`.
  - Optional Appendix: Full final-circuit EFLI table.
- **(e) Source:** `src/docs/studyReport.ts` (`baseSection` case `'earth'`), `src/docs/calcSections.ts` (`structureSection` case `'earth'`).

#### 2.3.8 Protection Discrimination (`disc`)
- **(a) Keep:** Criteria line (`In_up / In_down ≥ 1.6`, magnetic threshold limit, note to verify with manufacturer tables), sub-main/incomer selectivity pairs table, and per-DB summary of final-circuit MCB pairs.
- **(b) Move to optional appendix:** Individual final-circuit MCB-to-DB-incomer rows (e.g., 21 rows of DB-GF1 that all share the same 100 A upstream MCCB and 0.8 kA limit).
- **(c) Remove:** Flooding the main report (and Page-1 attention boxes) with dozens of identical partial-selectivity `WARNING` rows for standard MCBs under an MCCB incomer — summarise per DB (`DB-GF1: 21 MCBs under 100 A MCCB, partial up to 0.8 kA`).
- **(d) Proposed lean layout (A4 landscape, 1–2 pages in report / 2–3 pages standalone):**
  - 2-line basis note (overload ratio `≥ 1.6`, instantaneous magnetic threshold, manufacturer table verification required).
  - Table `Distribution Breaker Pairs`: `Upstream (In) | Downstream (In) | In Ratio | Fault at Downstream (kA) | Selectivity Limit (kA) | Type (Total / Partial) | Status`.
  - Table `Final Board Summary`: `Board | Incomer | Outgoing MCBs | Fault (kA) | Limit (kA) | Result`.
- **(e) Source:** `src/docs/studyReport.ts` (`baseSection` case `'disc'`), `src/docs/calcSections.ts` (`structureSection` case `'disc'`).

#### 2.3.9 Power Factor Correction (`pfc`)
- **(a) Keep:** Target PF & strategy line, unified Capacitor Banks & Main Board impact table, and harmonic/detuning notes (only when non-empty).
- **(b) Move to optional appendix:** None (already compact once merged).
- **(c) Remove:**
  - Always-blank `Existing (kvar)` and `Banks below (kvar)` columns when all zero/empty.
  - Duplicate `Main boards` table repeating the same `Demand`, `PF before/after`, `Released kVA`, and `Transformer loading` already in the `Capacitor banks` table and KPI cards.
  - Orphaned `Notes` table header split across pages.
  - 6-bullet Method essay (condense to 2 lines).
- **(d) Proposed lean layout (A4 landscape, 1 page in report / 2 pages standalone):**
  - 2-line basis note (`Strategy`, `Target PF`, `Step size`, `Detuning rule`, `Breaker ≥ 1.43 × In`).
  - Table `Capacitor Bank Sizing & Impact`: `Location | Demand (kW) | Q Now (kvar) | PF Before | Req. (kvar) | Bank (kvar, steps) | Detuning / V | Breaker & Cable | PF After | Released (kVA) | Tx Loading (%) | Status` (add `Existing` / `Below` columns only when non-zero).
  - Compact Notes bullet list directly below (only if notes exist).
- **(e) Source:** `src/docs/studyReport.ts` (`pfcSection`).

#### 2.3.10 Busbar Trunking Risers (`busbar`)
- **(a) Keep:** Riser sizing summary table and per-riser floor tap-off schedule (only when risers exist).
- **(b) Move to optional appendix:** Floor-by-floor tap-off tables if > 3 risers or > 25 floors.
- **(c) Remove:** Entire blank section/page when `busRisers` is empty (omit section automatically with a 1-line note in Contents/Scope if selected); cramped 15-column single table (merge `W × H` and `Weight` into `Size / Weight` or split physical data cleanly).
- **(d) Proposed lean layout (A4 landscape, omit if no risers; 1–2 pages when populated):**
  - 2-line basis note (diversity rule, ambient derating, `Icw ≥ Ik″`, busway data source).
  - Table `Busbar Riser Summary`: `Riser | From | Tap-offs | Diversity | Demand (kW) | Ib (A) | Breaker (A) | Busway Rating & Mat. | Icw / Ik″ (kA) | Top ΔV (%) | Size W×H (mm) | Length (m) | Weight (kg) | Status`.
  - Table `<Riser> — Tap-Offs`: `Floor | Board | Load (kW) | Ib (A) | Tap-Off (A) | Height (m) | ΔV (%)`.
- **(e) Source:** `src/docs/studyReport.ts` (`baseSection` case `'busbar'`).

#### 2.3.11 Phase Balance (`phase`)
- **(a) Keep:** Criteria line (current unbalance threshold, IEC 61000-2-2 voltage unbalance 2%, VD limit), merged Board Phase Balance & Unbalanced Voltage table, and unassigned 1-phase circuits callout (only when any exist).
- **(b) Move to optional appendix:** `Unbalanced load flow — circuits (worst phase at the far end)` (all 21+ final circuits; keep only failing/warning rows in main body).
- **(c) Remove:**
  - Two separate board tables (`Phase balance at each board` + `Unbalanced load flow — busbars`) that duplicate `Board` and `Neutral (A)` — merge into one concise board table!
  - 7-bullet Method essay (condense to 3 lines).
  - Orphaned headings (`14.4` split from its table).
- **(d) Proposed lean layout (A4 landscape, 1–2 pages in report / 2–3 pages standalone):**
  - 3-line basis note (fundamental-frequency per-phase sweep; triplen harmonics excluded; unbalance limits).
  - Table `Board Phase Balance & Unbalanced Voltages`: `Board | Ir / Iy / Ib (A) | In (A) | I Unbal. (%) | Vr / Vy / Vb (V) | Max ΔV (%) | V Unbal. (%) | Unassigned | Status`.
  - Conditional: `Circuits Exceeding Limit / Unassigned 1-Phase Circuits` (compact list).
  - Optional Appendix: Per-circuit unbalanced voltage table.
- **(e) Source:** `src/docs/studyReport.ts` (`baseSection` case `'phase'`).

#### 2.3.12 Cable Schedule Study Section (`schedules`)
- **(a) Keep:** The actual Cable Schedule table when the user explicitly includes it in a study report.
- **(b) Move to optional appendix:** Keep as an Appendix directly — do NOT create an empty main-body section (`Section 17: Boards: 5, See Appendix A`).
- **(c) Remove:** Pointer-only main section page; duplicate printing when `cable` study appendix already lists every cable.
- **(d) Proposed lean layout:** Omit main-body placeholder; print the lean Cable Schedule (Section 2.6 below) directly in Appendix A (or as standalone PDF).
- **(e) Source:** `src/docs/studyReport.ts` (`baseSection` case `'schedules'`), `src/docs/calcSections.ts` (`structureSection` case `'schedules'`).

---

### 2.4 Voltage Drop Page PDF (`voltage-drop`)
- **(a) Keep:** Page-1 title block, compact Summary & Design Basis strip, panel-grouped feeder voltage drop tables, and Busbar Riser VD tables (when risers exist).
- **(b) Move to optional appendix:** Busbar riser segment-by-segment breakdown if multiple risers; optional `mV/A/m` and `Vd (V)` working columns if user prefers a compact submission table (though keeping `mV/A/m` in main table is standard IEC checking practice).
- **(c) Remove:**
  - `Motor start (%)` column on panel tables that have **no motors** (check per-panel, not whole-project — currently 14 of 16 rows across 3 panels carry a blank column just because MCC-1 has 2 motors!).
  - `Type` column (duplicates `To` description on almost every row, e.g., `Lighting / Lighting`, `HVAC / HVAC`).
  - `Vd (V)` column (redundant with `Vd (%)` when nominal voltage is stated in Design Basis).
  - Excessive decimals on `mV/A/m` (3 decimals → 2 decimals, or 3 only when `< 1`) and `Load (kW)` (2 decimals → 1 decimal).
  - Empty half-page "Needs attention" box when 0 failures/warnings (collapse to a single bold line: `All 16 cables pass (max total ΔV 2.57 % ≤ 4.0 %)`).
- **(d) Proposed lean layout (A4 landscape, 1–2 pages on sample):**
  1. **Page 1 Header:** Standard title block + compact 1-row Status & Basis bar (`System | Temp | Limit | Cables P/W/F | Worst ΔV (%)`). Show "Needs attention" table ONLY when ≥ 1 warning/fail.
  2. **Per-Panel Tables** (`MDB-1`, `SMDB-GF`, `SMDB-FF`, `MCC-1`): `Ref | To | Load (kW) | PF | Ib (A) | Ph | Cable | Length (m) | mV/A/m | ΔV Cable (%) | Upstream (%) | Total ΔV (%) | [Motor Start (%)] | Status` (`Motor Start (%)` and `Remarks` shown only on panels that use them).
  3. **Busbar Risers (only if present):** 1-line riser summary + `Section | Length (m) | Ib (A) | ΔV (%) | Total ΔV (%) | Status`.
- **(e) Source:** `src/docs/voltageDropReport.ts` (`buildVdReportHtml`, `vdCells`, `printedColumns`, `VD_HEADERS`).

---

### 2.5 DB Load Distribution Schedule PDF (`load-schedules`)
- **(a) Keep:** Authority-prescribed DB load schedule layout (incomer, ELCB groups, Sl., Cct No., MCB A, Wire mm², ECC mm², Room/Area, Point columns with Watt/Unit row, R/Y/B Watts, Connected Total, Maximum Demand & Phase Imbalance, incoming cable line, legend). **Authority-specific form stays as prescribed.**
- **(b) Move to optional appendix:** None (1-page schedule per DB).
- **(c) Remove (for generic IEC mode / non-authority submissions only):**
  - Unused point columns (on `DB-GF1`, 5 of 15 point columns — `13A T.S/O`, `FCU`, `SPUR O/L`, `ISOL`, `OTH` — are completely blank!).
  - Unnecessary slash template labels in header (`VILLA / BUILDING`, `MDB / SMDB / METER ENCLOSURE`) — print only the actual project/upstream type.
  - Missing standard footer (`Page 1 of 1`, Doc No., Rev, Date).
- **(d) Proposed lean layout (A4 landscape, 1 page per DB):**
  - Keep prescribed authority form intact as an option.
  - For generic IEC layout: standard compact title strip (`Project`, `DB`, `Fed From`, `Location`, `Voltage`, `Rev`, `Date`), table showing only populated point columns (or selected template), `Incomer | ELCB/RCBO | Way | Cct | MCB (A) | Wire (mm²) | CPC (mm²) | Room / Load | [Active Point Cols] | R (W) | Y (W) | B (W) | Remarks`, totals for Connected (W) and Demand (W) + Imbalance (%), incoming cable & compact legend, `Page X of Y` footer.
- **(e) Source:** `src/docs/loadScheduleDoc.ts` (`buildLoadScheduleHtml`, `loadScheduleRows`, `scheduleTable`).

---

### 2.6 Cable Schedule PDF (`cable-schedule`)
- **(a) Keep:** Every installed cable grouped cleanly (sub-mains/equipment first, then optional DB final circuits or separate section), cable tag, From, To, cable type/construction, cores × size, CPC, length, tray route (when populated), Ib, In, Iz, ΔV total (%), Status.
- **(b) Move to optional appendix:** Final DB sub-circuits (2.5–4 mm² lighting/socket wiring is normally covered by the DB Load Schedule — offer as an optional Part 2 / appendix toggle).
- **(c) Remove:**
  - Always-blank `Tray route` column when no cables have tray routes assigned.
  - Cryptic numeric `Ref` column (`28`, `6`, `2`, `29`, `26`) that has no legend on the PDF! (Either add a compact Cable Type Legend keyed by short code `A, B, C` and drop the 30-character repeated `Type` text, OR keep short `Type` like `Cu/XLPE/SWA/PVC` / `FR BS 8491` and drop `Ref`).
  - Redundant `Vd cable (%)` alongside `Vd total (%)` (cable schedule needs total compliance ΔV%; individual drop belongs in Voltage Drop report).
  - Left-aligned numeric columns (must be right-aligned with `tabular-nums`).
- **(d) Proposed lean layout (A4 landscape, 1 page on sample):**
  - Standard `printDoc` running header/footer (`Project`, `Cable Schedule`, `Rev`, `Date`, `Page X of Y`) + compact Page-1 title block.
  - Table `Cable Schedule`: `Cable Tag | From | To | Type | Size | CPC (mm²) | Length (m) | [Tray Route] | Ib (A) | In (A) | Iz (A) | ΔV Total (%) | Status`.
  - Summary footer line: `Total cables | Total length (m) | Pass / Warn / Fail`.
- **(e) Source:** `src/docs/schedules.ts` (`cableSchedule`), `src/docs/sheetPdf.ts` (`scheduleHtml`).

---

### 2.7 Equipment Schedule PDF (`equipment-schedule`)
- **(a) Keep:** Tag, Description, Type, Rating, Fault Level (kA), Busbar, IP, Location, Fed From, plus Manufacturer, Model, and Surge Protection **only when populated**.
- **(b) Move to optional appendix:** None.
- **(c) Remove:** Completely blank `Surge protection` column and near-blank `Manufacturer` / `Model` columns when unpopulated; missing `printDoc` header/footer/page numbers; 2-decimal fault levels (`29.30` → `29.3`).
- **(d) Proposed lean layout (A4 landscape, 1 page on sample):**
  - Standard `printDoc` header/footer + compact title block.
  - Table `Equipment Schedule`: `Tag | Description | Type | Rating | Ik″ (kA) | Busbar | IP | Location | Fed From | [Manufacturer / Model] | [SPD]`.
- **(e) Source:** `src/docs/schedules.ts` (`equipmentSchedule`), `src/docs/sheetPdf.ts` (`scheduleHtml`).

---

### 2.8 Cable Tray Schedule PDF (`tray-schedule`)
- **(a) Keep:** Basis line (tray type, spare %, spacing/fill rule, depth), Master Route Summary table, and per-route cable list + scaled cross-section SVG + selected tray line.
- **(b) Move to optional appendix:** `Tray BOQ` table (fittings/supports/couplers belong in Commercial BOQ or an optional appendix, not every engineering tray schedule).
- **(c) Remove:**
  - Blank `From (panel)`, `To`, and `Panels` columns when unpopulated.
  - Redundant `Path` column when every cable says `<Route> only` (show only when multi-route cables exist).
  - Repeated route summary sentence duplicating the Summary table below.
  - Missing standard `printDoc` running header/footer & page numbering.
- **(d) Proposed lean layout (A4 landscape, 1 page on fixture / ~1 page per 2 routes + summary):**
  - Standard header/footer + 1-line design basis.
  - **Summary first** (so an approver sees all routes on Page 1): `Route | [From → To] | Cables | Req. (mm) | Selected W×D (mm) | Spare (%) | Grouping | Weight (kg/m) | Length (m) | Status`.
  - **Route Details:** Compact cable table (`No. | [From → To] | Cable | Qty | OD (mm) | Weight (kg/m)`) beside the scaled cross-section SVG, with 1-line sizing check (`Required → Selected, spare %, grouping, min bend radius`).
  - Optional Appendix: `Tray BOQ` (`Size | Length | Bends | Tees | Reducers | Risers | Supports | Couplers | Min Bend (mm)`).
- **(e) Source:** `src/docs/trayReport.ts` (`buildTrayReportHtml`), `src/docs/traySection.ts` (`traySectionSvg`, `lineNumbers`).

---

### 2.9 Project Summary PDF (`project-summary`)
- **(a) Keep:** 1-page A4 landscape executive dashboard: Project header, populated KPI tiles, Load by Type bar chart, Transformer Loading meters, Load per Sub-main/Level chart, and concise Open Items / To-Do list.
- **(b) Move to optional appendix:** None (strictly 1 page).
- **(c) Remove:**
  - Empty dash KPI tiles (`GENERATORS —`, `TOTAL AREA —`, `POWER DENSITY —`, `CAPACITORS —` — collapse grid to only populated tiles so the layout has zero dead boxes).
  - Excessive decimals in To-Do text (`100.00 kvar` → `100 kvar`).
  - Ad-hoc footer (`Generated by LV Design Studio from the design as it is...`) — replace with standard concise footer (`Project | Rev | Date | Page 1 of 1`).
- **(d) Proposed lean layout (A4 landscape, 1 page):**
  - Standard compact title strip (Logo, Project, Owner/Plot/Consultant, Rev, Date).
  - Dynamic 1-row KPI strip (only active metrics: Connected kW, Max Demand kW/kVA/PF, Transformers, [Generators], Panels, [Area & W/m²], [Capacitors], Cables, Study Status).
  - 2×2 grid: `Load by Type` | `Transformer Loading` / `Load by Board or Level` | `Open Actions (top 8)`.
- **(e) Source:** `src/docs/dashboardPdf.ts` (`buildDashboardHtml`), `src/calc/dashboard.ts` (`buildDashboard`).

---

### 2.10 Other Export Centre PDFs & Issue Package

#### 2.10.1 Standalone PFC Calculator (`pfc-calc`)
- **(a) Keep:** Headline recommendation, Input Data + Bank Selection (merged side-by-side or compact), Before vs After table, Power Triangle + Phasor SVG, harmonic/detuning note.
- **(b) Move to optional appendix:** `Other targets` sensitivity table (0.90 / 0.95 / 0.98 / 1.00) and step-by-step `Method` code derivation block.
- **(c) Remove:** Verbose monospace `Method` paragraph repeating Bank Selection values; internal file reference `(Rules.xlsx)` in Notes; 2-page spill.
- **(d) Proposed lean layout (A4 portrait, 1 page):** Standard header → Headline result → 2-column Input & Bank Selection table → Scaled Power Triangle & Phasor SVG → Before/After comparison table + kVA/loss savings line → Notes.
- **(e) Source:** `src/docs/pfcReport.ts` (`pfcReportHtml`).

#### 2.10.2 UPS & Battery Sizing (`ups`)
- **(a) Keep:** Load basis (+ custom load list if used), Selected UPS & loading, Battery selection (chemistry, autonomy, DC bus, blocks/strings, kWh, runtime, DC breaker), conditional Surge & Recharge blocks.
- **(b) Move to optional appendix:** None (already 1 page/UPS).
- **(c) Remove:** Internal diagnostic rows (`Calculation basis: estimate`, `Battery data issue: None` when no issue), inline formula text (`= load kW with growth ÷ 0.94`, `= P × t ÷ ...`), generic `"Above the largest standard size"` clutter; add standard footer & page numbers.
- **(d) Proposed lean layout (A4 portrait, 1 page per UPS):** Standard header → `Load & UPS Selection` table → `Battery Sizing & Protection` table → Conditional `Surge Check` / `Recharge` → 2-line engineering disclaimer.
- **(e) Source:** `src/docs/upsSolarReport.ts` (`buildUpsReportHtml`).

#### 2.10.3 Solar PV Sizing (`solar`)
- **(a) Keep:** Array & Inverter selection, AC/SLD connection, IEC 62548 String Voltage & MPPT checks (with clear PASS/FAIL/ESTIMATED), Energy yield & PR summary.
- **(b) Move to optional appendix:** Financial savings & CO₂ avoided rows (commercial/ESG, not electrical sizing).
- **(c) Remove:** Third-party simulation product name in the footer disclaimer (replace with `"confirm with detailed yield simulation"`), redundant inline formula explanation in `Temperature coefficients`, 2 decimals on roof areas (`235.08 m²` → `235 m²`), 1 decimal on annual kWh (`82,890.5 kWh` → `82,891 kWh`).
- **(d) Proposed lean layout (A4 portrait, 1 page):** Standard header → `Array & Inverter` table → `String Design Checks (IEC 62548)` table (`Check | Calculated | Limit | Status`) → `Estimated Yield` table → Concise note.
- **(e) Source:** `src/docs/upsSolarReport.ts` (`buildPvReportHtml`).

#### 2.10.4 Containment Calculation (`containment`)
- **(a) Keep:** Headline selected size & fill/derating, Basis table, Cables table, Scaled cross-section SVG, multi-run allocation & buried derating (when applicable), concise notes.
- **(b) Move to optional appendix:** None (already lean 1-pager).
- **(c) Remove:** Minor cleanup only — adopt standard `printDoc` header/footer/page numbers and right-align numeric columns.
- **(d) Proposed lean layout (A4 portrait, 1 page):** Keep current compact layout under unified header/footer.
- **(e) Source:** `src/docs/containmentReport.ts` (`containmentReportHtml`).

#### 2.10.5 Lightning Protection Calculation (`lightning`)
- **(a) Keep:** Selected method & class inputs, Roof layout SVG, Selected method working & result, Down conductors/earth pits/quantities (ONE table, not two!), Checks table, Risk assessment (only when entered).
- **(b) Move to optional appendix:** Comparison of the 3 unselected air-termination methods (e.g., Angle/Sphere/ESE when Mesh is selected) and Risk assessment step-by-step working.
- **(c) Remove:**
  - Unrelated `Not entered` input rows for unselected methods (e.g., 3 blank ESE rows when Mesh is selected).
  - Duplicate `Down conductors and earth pits` table whose 6 rows are repeated verbatim in `Quantities` directly below it.
  - All-`"Not set"` `Surge protection at the boards` table (replace with 1-line warning: `SPD not assigned on any board` unless ≥ 1 board has SPD set).
- **(d) Proposed lean layout (A4 portrait, 1 page without risk / 2 pages with risk):** Standard header → `Design Inputs (Selected Method)` → `Roof Layout Concept (SVG)` → `Air Termination, Down Conductors & Quantities` → `Checks` (+ SPD summary if set) → Concise 2-line disclaimer.
- **(e) Source:** `src/docs/lightningReport.ts` (`buildLightningReportHtml`, `lightningReportBlocks`, `lightningLayoutSvg`).

#### 2.10.6 Authority Submission Forms (`md-forms`, `dm-form`)
- **(a) Keep:** Entire authority-prescribed layouts as they are (`buildFormWorkbook` / `workbookHtml` for TCL/MD/Riser/DB sheets; `buildDmFormHtml` for DM-D-013 substation areas).
- **(b) Move to optional appendix:** None.
- **(c) Remove:** Nothing from prescribed form bodies; only ensure consistent `Page X of Y` footer if not prohibited by the form and remove `"Generated by LV Design Studio"` footer text on `dmForm.ts`.
- **(d) Proposed lean layout:** Unchanged (A4 landscape for `md-forms`, 6 pages on sample; A4 portrait for `dm-form`, 1 page per substation).
- **(e) Source:** `src/docs/formWorkbook.ts` (`buildFormWorkbook`), `src/docs/sheetPdf.ts` (`workbookHtml`), `src/docs/dmForm.ts` (`buildDmFormHtml`).

#### 2.10.7 Specification (`specification`)
- **(a) Keep:** User-configured cover, contents, numbered clauses, tables, images, revision marks, and compact `DATA REQUIRED` alert when placeholders are unresolved.
- **(b) Move to optional appendix:** Revision change list (already optional).
- **(c) Remove:** Nothing structural (already user-authored and lean); ensure `DATA REQUIRED` callout stays compact (1 summary box).
- **(d) Proposed lean layout:** User-configured paper/orientation; keep as is.
- **(e) Source:** `src/docs/specReport.ts` (`buildSpecHtml`, `specPdfPage`).

#### 2.10.8 Commercial & Project Management PDFs (`boq`, `boq-summary`, `variations`, `drawing-register`, `building-summary`, `submissions`)
- **BOQ & BOQ Summary (`src/docs/boqWorkbook.ts:buildBoqHtml`):**
  - *(a) Keep:* Cover, Grand Summary (with page refs), priced Bills A–J/P, Revision Summary (when revised), Pricing Basis notes.
  - *(b) Move to optional appendix:* Scope review checklist appendix (off by default on tender issue).
  - *(c) Remove:* Blank `Page` column in Grand Summary when unpaginated; internal `Scope template / BOQ data review` draft box on issued tender PDFs; collapse `General notes + Legend + Contents` so front matter is 2 pages instead of 3 (Cover → Notes/Contents/Grand Summary → Bills).
  - *(d) Proposed layout:* A4 portrait, 6–7 pages full / 1 page summary.
- **Variation Register (`src/docs/variationReport.ts:buildVariationHtml`):**
  - *(a) Keep:* Variation register table, Contract Sum reconciliation, individual VO sheets.
  - *(b) Appendix:* None.
  - *(c) Remove:* Internal UI menu hint `(BOM / Cost → Revisions)` in the footnote.
  - *(d) Proposed layout:* A4 portrait, 1 page register + 1 page/VO.
- **Drawing Register (`src/docs/drawingRegister.ts:registerHtml`):**
  - *(a) Keep:* Project info strip, Drawings table (`# | Drawing No. | Title | Size | Rev | Date | Status`), Issue History.
  - *(b) Appendix:* None. *(c) Remove:* Nothing (already lean 1-pager; unify title block). *(d) Proposed layout:* A4 portrait, 1 page.
- **Building Summary (`src/docs/buildingSummary.ts:buildingSummaryHtml`):**
  - *(a) Keep:* Building header strip, Load per Floor table, Units/Meters table (if residential/tenant), TCL/DF/MDL totals.
  - *(b) Appendix:* None. *(c) Remove:* Excessive 2-decimal areas (`1,250.00 m²` → `1,250 m²`); add standard `printDoc` footer/page numbers. *(d) Proposed layout:* A4 portrait, 1 page per building.
- **Submission Register (`src/docs/submissionReport.ts:buildSubmissionRegisterHtml`, `buildTransmittalHtml`):**
  - *(a) Keep:* KPI count strip, Submission Register table, Comments & Actions log (only when comments exist).
  - *(b) Appendix:* Closed/historical comments.
  - *(c) Remove:* Forced blank Page 2 (`Comments and actions: No comments recorded.`) when there are 0 comments.
  - *(d) Proposed layout:* A4 landscape, 1 page when no comments / 2 pages with comments.

#### 2.10.9 Issue Package Cover (`src/docs/issuePackage.ts:packageCoverHtml`)
- **(a) Keep:** Package identification (Project, Client, Doc No., Rev, Prepared/Checked), Snapshot ID & timestamp, Package Contents with page ranges, and a 1-row-per-study Open Issues tally (plus explicit Failures only).
- **(b) Move to optional appendix:** Full list of warnings (already inside the included study report).
- **(c) Remove:**
  - 3-page dump of all 36 `Unresolved checks` (32 identical partial-selectivity rows) on the cover sheet.
  - 2-page dump of `Assumptions and calculation basis` (verbatim copy of every study's Method bullets, which are ALREADY inside the package).
  - App version string in the snapshot box (keep snapshot hash + date/time only).
- **(d) Proposed lean layout (A4 portrait, 1 page):** Logo & Title → Project & Snapshot KV table → Package Contents table (`# | Document | Pages`) → Concise Open Items Summary (`Study | Fails | Warnings`) + list of Fails only (if any) → 1-line snapshot integrity note.
- **(e) Source:** `src/docs/issuePackage.ts` (`packageCoverHtml`, `packageStamp`, `unresolvedChecks`, `assumptions`).

---

## 3. Common Rules for All Reports

1. **One Unified Title Block & Running Frame (Black & White):**
   - **Standard reports** (Calculation, Single Study, VD, Schedules, Standalone Calcs, Registers): use one shared `printDoc` shell — running header (`Company / Logo` left, `Project · Document Title` right), running footer (`Doc No. · Rev · Date` left, `Page X of Y` right), and a compact top-right Page-1 document block (`Doc no. | Rev | Date | Prepared | Checked | Approved`).
   - **Multi-study formal reports & BOQ:** Page-1 Cover merges Identification + compact Revision History + Sign-off (no separate Page-2 Document Control).
   - **Never print tool/internal clutter:** Remove `Project ID`, `file format version`, `LV Design Studio X.Y.Z · built-in calculation engine`, UI navigation hints (`(Project → Brief)`, `(Reports → Study reports → Output)`), `(Rules.xlsx)`, third-party tool names, and hardcoded authority names in generic reports (say `"authority"` or `"Source"`).
   - **Hide empty structures:** Never print all-blank columns (`Tray route`, `Motor start (%)`, `SPD`, `Manufacturer`, `Existing kvar`), empty KPI tiles, unselected-method input rows, or blank sections (`Nothing in scope`, `No comments recorded`).

2. **Consistent Number Formats (IEC Practice, Right-Aligned `tabular-nums`):**
   - **Fault current (`kA`):** 1 decimal (`29.3 kA`, `10.9 kA`; 2 decimals only if `< 1.0 kA`).
   - **Current (`A`):** Whole amps for `≥ 100 A` (`350 A`, `17,729 A`); 1 decimal for `< 100 A` (`43.7 A`, `4.6 A`).
   - **Power (`kW`, `kVA`, `kvar`):** Whole numbers for `≥ 100` (`529 kW`, `466 kW`); 1 decimal for `< 100` (`38.0 kW`, `16.8 kW`). Ratings (`1000 kVA`, `100 kvar`) always whole integers without commas.
   - **Voltage (`V`):** Whole volts (`415 V`, `413 V`, `234 V`); neutral shift 1 decimal (`0.1 V`).
   - **Voltage drop (`%`):** 2 decimals (`0.43 %`, `2.57 %`).
   - **Loading / Spare / Imbalance (`%`):** Whole percent (`49 %`, `55 %`, `67 %`) or 1 decimal max.
   - **Power factor / Diversity / Derating:** 2 decimals (`0.88`, `0.87`); 3 decimals only when verifying a tight PF target (`0.952`).
   - **Loop impedance `Zs` (`Ω`):** 3 decimals if `< 1 Ω` (`0.396 Ω`), 2 decimals if `1–10 Ω`, whole ohms if `> 10 Ω` (or `> 500 Ω (RCD)` for RCD-protected circuits — never `1,517.4690 Ω`).
   - **Cable lengths (`m`) & Areas (`m²`):** Whole metres / whole m² (`35 m`, `235 m²`; 1 decimal only for riser floor heights).
   - **Cable `mV/A/m`:** 2 decimals (`1.51`, `8.23`; 3 decimals only when `< 1.0`, e.g. `0.144`).

3. **Units in Headers Only:**
   - Put units once in column headers (`Ib (A)`, `Length (m)`, `Ik″ (kA)`, `ΔV Total (%)`, `CPC (mm²)`) — never repeat `kA`, `A`, `m`, `%` inside every table cell (except combined text cells like `100 A MCCB` or `4C × 95 mm²`).

4. **Pass / Fail Wording (Black & White):**
   - Standardise on five clear tokens: `PASS` (plain), `WARNING` (bold), `FAIL` (bold, boxed border), `NOT CHECKED` (italic), `DATA REQUIRED` (italic).
   - Never print a separate `Value: WARNING` column next to `Status: WARNING`.
   - Group repetitive benign warnings (such as DB final-circuit partial selectivity) by board in summaries; always list every `FAIL` individually on Page 1.

5. **Pagination, Table Headers & Break Hygiene:**
   - Every PDF carries `Page X of Y` in the bottom-right footer (except single-page authority forms where prescribed otherwise).
   - Every multi-row table uses `<thead> { display: table-header-group; }` and `tr { break-inside: avoid; }`.
   - Headings + table captions must stay attached to at least the table header (`h2, h3, caption { break-after: avoid; }`, and wrap heading + caption + table start so no orphaned `Table N` caption ever sits alone at the bottom of a page).
   - Avoid forced `break-before: page` between short sections (use natural flow with clear `1.2pt` rules and generous top margin; force page breaks only for Cover, Appendices, and A3 SLD sheets).
