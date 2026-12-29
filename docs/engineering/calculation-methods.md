# Calculation methods, assumptions and limits

How the core network calculations in `src/calc/` work, which data they use, and where they stop
being valid. The hand-calculated reference cases in `src/calc/referenceCalcs.test.ts` check the
code against these formulas. They show that the code does what this page says. They do not show
that the method meets IEC 60909 or IEC 60364.

Symbols: U = line-to-line voltage (V), U0 = U / √3, Ib = design current (A), L = length (km),
R / X = conductor resistance / reactance (Ω/km), n = parallel runs, cos φ / sin φ = load power factor.

## Cable data (`cableTable.ts`)

| Source | Meaning | Shown as |
|---|---|---|
| `reference` | Built-in approximate values: Cu/XLPE/SWA multicore, free air, 30 °C. R20 is from IEC 60228; X and ampacity are typical figures. Also covers a Cables.xlsx row that still holds these values unchanged. | Report notice; failure in strict mode |
| `user` | A Cables.xlsx row with edited values but no **Manufacturer** and **Reference document** | Report notice; failure in strict mode |
| `manufacturer` | A Cables.xlsx row that names a manufacturer and a reference document | No notice |
| `fallback` | The size is missing from Cables.xlsx, so the reference value was used | To-do warning (failure in strict mode); report notice |

- `resolveCable(csa)` returns the data and its source. `getCable(csa)` returns only the data, as it did before.
- `cableDataStatus(project)` lists the source of every phase and protective-conductor size the project uses.
- `cableDataNotice(project)` is the line printed on the design report, the study reports (PDF and Word) and the SLD sheet.
- **Project → Final design: require manufacturer cable data** (`strictCableData`) turns every size without manufacturer data into a to-do failure. This blocks the "Resolve issues" readiness stage.

The app does not check the manufacturer values themselves. "Manufacturer" means only that the row
says where its numbers came from.

## Installation method (IEC 60364-5-52)

Each circuit has a reference installation method. Blank means **E**, free air or on a tray, which is how every circuit was rated before. The methods are E, C (clipped direct), B1 / B2 (conduit or trunking on a wall), A1 / A2 (conduit in an insulated wall), D1 (ducts in the ground) and D2 (direct in the ground).

Iz = It(method) × correction factors × runs:

| Method | It from | Temperature | Soil | Grouping (own parallel runs) |
|---|---|---|---|---|
| E | cable data `Rating (A)` | air, Table B.52.14 | — | tray route factor, else one layer on a tray |
| A1–C | `Rating <method> (A)` | air, Table B.52.14 | — | bunched, Table B.52.17 item 1 (on the safe side for C) |
| D1 | `Rating D1 (A)` | ground, Table B.52.15 (ref. 20 °C) | ducts, Table B.52.16 (ref. 2.5 K·m/W) | one cable per duct |
| D2 | `Rating D2 (A)` | ground, Table B.52.15 | direct, Table B.52.16 | touching, direct in the ground |

- **Rating source:** It for methods other than E comes from the `Rating A1 … D2` columns in Cables.xlsx, with the row's own source (manufacturer / user). The built-in reference table (`REFERENCE_METHOD_RATINGS`) is empty until the IEC 60364-5-52 Annex B tables are added from a verified copy of the standard. With no rating, Iz is not a number: the circuit fails with **DATA REQUIRED**, cable selection skips the size, and the to-do list and the report's pre-export check name it. No value is substituted.
- **Ground conditions:** ground temperature and soil thermal resistivity come from Project settings. Blank means the IEC reference (20 °C, 2.5 K·m/W), which the to-do list flags whenever a circuit is buried. Values outside the tables (10–50 °C, 0.5–3 K·m/W) are failures.
- **Not modelled:** depth of laying, spacing between buried circuits other than touching, and grouping between different circuits that are not on a tray route.

## Ambient temperature derating

The factor is interpolated from the 90 °C XLPE column of IEC 60364-5-52 Table B.52.14 (reference
30 °C ambient) over the supported range **25–70 °C**. The factor is not extrapolated outside that range:

- Below 25 °C, the 25 °C factor (1.03) is used. This is conservative, and the to-do list shows a warning.
- Above 70 °C, the 70 °C factor (0.58) would overstate the rating. The to-do list shows a **failure**.
- A non-numeric ambient gives a NaN factor, so every rating check fails rather than passing with 1.0.

The Quick calculator already rejects an ambient outside 25–70 °C.

Note: the table's 25 °C point is 1.03. The XLPE column of Table B.52.14 is understood to list 1.04
(to be confirmed against the standard). Using 1.03 is slightly conservative. It has not been changed.

## Resistance at operating temperature

R = R20 × k. With no conductor temperature set, k = 1.2 (≈ 70 °C). With a temperature θ set
(Project → Conductor temperature for voltage drop), k = 1 + 0.00393 × (θ − 20), the copper
temperature coefficient. Skin and proximity effects are ignored.

## Voltage drop

- **Three-phase** (3/4-core): ΔU% = √3 · Ib · L · (R cos φ + X sin φ) / n / U × 100
- **Single-phase** (2-core): ΔU% = 2 · Ib · L · (R cos φ + X sin φ) / n / U0 × 100. This counts the phase and neutral loop.
- **Incomer to a sub-board** (ENG-005): each phase conductor uses the downstream board's real and reactive power on that phase. ΔU% = L · (R · P/U0 + X · Q/U0) / n / U0 × 100, and the worst phase is used. For balanced load this equals the three-phase formula. It is a phase-conductor approximation, not an unbalanced load flow, and it ignores neutral displacement.
- **Cumulative**: the drop at a feeder's end is the sum of the percentage drops of every incomer above it plus its own drop. This is a radial, first-order sum, not a load-flow solution.

## Motor starting current against the breaker

**When a circuit runs** (Always, Standby unit, Only in a fire). A standby unit and a fire-only load are connected load but not in the normal
demand. Their own cable and breaker are sized for the full load, with no demand factor. Feeders and busbar risers above a fire-only load carry it in full,
after any board diversity. A standby unit adds to the feeders above it only when no running unit of the same type and size is on its board.
Generators carry the fire-only loads in full. The transformer is sized on the normal demand, then checked for a fire: normal demand (nothing is
taken as shed) plus the fire-only loads, against its full rating.

Starting current = full-load current (kW, power factor and board voltage, no demand factor) × the start multiple typed on the
motor, else its starter's typical value. It is compared with the largest current at which the breaker is sure not to trip at
once: 3 / 5 / 10 × In for MCB types B / C / D; for an adjustable MCCB or ACB the magnetic setting typed on the circuit, else
10 × In, less 20 % tolerance. Reaching it marks the circuit "check". The first peak of the inrush, the star-delta changeover
and the thermal trip during a long start are not checked: use the motor's and the breaker's own data.

**Voltage dip while a motor starts** (Motor starting study): from the impedances of the fault study, with the grid supply at its weakest. Where a minimum fault level is known (typed for the grid source or the LV supply, or the lowest level of one outage behind a mesh RMU) and it is the weaker, it is used: `Zq = U² / S″k min`. With no minimum the maximum level is used, `1.1 U² / S″k`, so enter the minimum for a real worst case. The generator case is unchanged.

## Short circuit — simplified IEC 60909-0, preliminary

- **Transformer**: |Z| = U² · uk / S. It is split into R and X by the X/R ratio (default 5).
- **Upstream MV network**: treated as infinite (zero impedance). This gives a higher maximum, so it is conservative for breaking capacity.
- **Maximum three-phase fault** (breaking capacity, selectivity, busbar ratings): Ik″ = c_max · U / (√3 · |Z|), where Z is the phasor sum of the transformer and every cable above the point. **c_max = 1.05**, which IEC 60909-0 Table 1 gives for LV systems with a +6 % tolerance (1.10 for +10 %). Cable R is taken at **20 °C**: a cold cable gives the highest current.
- **Line-to-neutral fault at the end of a 2-core circuit**: Ik1 = c_max · U0 / |Z_T + 2 · ΣZ_cable|, where ΣZ_cable is every cable from the transformer to the point (the incomers above the board and the circuit itself), at 20 °C. The factor 2 is the phase and the neutral. The neutral is taken as the same size as the phase, because the project holds no neutral size; a reduced neutral gives a lower fault. Behind an in-line transformer only the cables after it count twice. The minimum uses c_min = 0.95 and the cables at 80 °C.
- **Fault at the end of a cable that feeds a board**: the end is that board's busbar, so an in-line transformer on the cable counts whatever its voltages, and the result equals the fault level of the board (referred to the breaker's side when the voltages differ).
- **Busbar riser**: the busway from the source board to the tap-off is in series before the tap-off cable, in both the board-by-board calculation and the network solver.
- **Minimum fault for earth-fault disconnection** (earthing study): c_min = 0.95, with the phase and protective conductors at operating temperature (1.2 × R20).
- **Main board without transformer kVA / %Z**: a placeholder impedance of 0.01 Ω is used (≈ 25 kA at 415 V with c_max), and the to-do list shows a warning. A typed incoming cable is added to it, so the assumed level at the busbar is lower by the cable.
- **First board on an LV source, fault level typed**: |Z| = c_max · U / (√3 · Ik″), split by the typed X/R. A typed level always wins over the two models below.
- **First board on a generator source, rating typed, no fault level**: Z = U² · x″d / S (X″d default 15 %, X/R default 10), the formula of the standby-generator scenario, so Ik″ = c_max · I_rated / x″d. 250 kVA, 415 V, 15 %: I_rated = 347.8 A, Ik″ = 1.05 × 347.8 / 0.15 = 2.43 kA. A wind turbine with no fault current multiple typed is taken as a generator.
- **First board on an inverter source (solar PV, battery storage, wind turbine with a multiple typed), rating typed, no fault level**: Ik = k · I_rated, k default 1.2, with no voltage factor, because an inverter limits its current. It is carried as the resistive impedance |Z| = c_max · U / (√3 · k · I_rated) that gives that current at the supply point. 100 kVA, 415 V, k 1.2: I_rated = 139.1 A, Ik = 0.167 kA. Downstream of the incoming cable the model gives slightly less than k · I_rated, which is on the safe side for disconnection and immaterial for breaking capacity.
- **Where the calculated level is printed**: the supply point on the drawing, the calculation report, the design basis, the TCL summary and the incomer line of the maximum-demand form (marked "(calc.)", with its basis in the remarks); a typed level is printed unchanged and a placeholder (assumed) level is not printed on the forms.
- **Limits of these source models**: one source per first board (no sources in parallel); the minimum fault current of a generator is taken from the same X″d, although its sustained fault current is lower (type the minimum fault level to check disconnection against it); a source of kind utility or other with only a rating, and a generator or inverter source with no rating, keep the placeholder level, marked assumed and not verified. A level calculated from the two models above is marked calculated, not assumed, so the breaking-capacity and busbar checks run. With no allowed load typed, the rated current of a calculated source (S ÷ (√3 · U)) is the allowed load.
- **Earth-fault disconnection on a calculated source**: for a generator, with no minimum fault level and no Ze typed, Ze is estimated from the sub-transient reactance, which gives a higher current than the sustained one; a disconnection that would pass is then shown as not verified (warning) until the minimum fault level is typed. For any source, with a complete loop, a fault current at or below the device rating cannot trip the device: disconnection is a failure ("will not disconnect").
- **MV switchboard rating**: short-time and peak withstand against the worst fault case of its busbar: as drawn, as an island with the grid off, and section B alone. While the coupler is open with a source running on section B, the cases with it closed (grid and the sources of both sections) are checked too.
- **RMU short-time rating**: checked against the highest fault level of the RMU's MV busbar: the grid alone, or the worst running case with the generators, PV, wind and batteries on the MV side (the cases of the MV switchgear check), as equal I²t over the grid's fault duration. The MV cables to the RMU are left out, which is on the safe side. With no MV source running, the LV side's own contribution (motors, LV generators) is not counted.
- **Changeover breakers**: both incomers of an interlocked changeover face the normal supply and the standby set, so their breaking capacity is the next standard step above the larger of the two levels (the standby set at X″d 15 %, X/R 10).
- **OpenDSS export**: a calculated source is exported as a Vsource behind its fault impedance. That is right for the fault study and wrong for a load flow (a small inverter source becomes a large impedance), so the export carries a warning and a comment line for each such source.
- **Not applied**: the transformer correction factor K_T, motor contribution, and generation in parallel with another source (generation as the only source of a first board is modelled, see above). For this reason the method is described as simplified and preliminary, not a full IEC 60909 study.

### MV loop cable sections (`mvRing.ts`)

For named MV loops with sections (MV side → Grid & generators → RING SECTIONS):

- **Loads**: each point of the loop (an RMU, or a transformer with no RMU) draws its demand (transformer rating when the loop has no demand) as a current at nominal voltage, `I = (P − jQ) / (√3 U)`. Both ends of a ring are on the same busbar.
- **Closed ring**: the current leaving the first end is `Σ Iₖ × (Z from point k to the far end) / Z of the ring`; each section follows by taking off the loads passed. R is at 90 °C.
- **Open ring** splits at the normally open point; a **radial** feeder runs one way.
- **Worst case**: each section is taken out in turn, leaving two radial legs; the highest current per section is compared with its rating (over 80 % near, over 100 % over). It needs no cable or length, so it is checked even when those are missing. The loop's one-leg-out check is replaced only when every section was compared with a rating; with sections stored, it covers the highest current among those not compared.
- **Fault level at a point**: `c U / (√3 |Zs + Zc|)`, c = 1.1, `Zs` the grid's impedance, `Zc` the cable to the point with R at 20 °C: both ways in parallel (closed ring), the path up to the N/O (open ring) or the single path (radial). Grid supply only; MV sources, generators and motors are left out. The RMU rating check does not use it.

**Primary selective** (an RMU with an alternate radial feeder): normal loads are on the normal feeders. An RMU whose normal feeder cannot supply it (an open switch before it, or its supply lost) while the alternate can runs on the alternate all the time: it is counted in that feeder's normal load and in every case. A supply is **lost** only when it is off with nothing on its MV bus to hold an island; off but held by its own generators (or batteries, or grid-forming PV or wind) it is live, and as the RMU may then run on either feeder, both count its load. This holds for an alternate supply too, which is then usable; its load is not counted twice while the normal supply is on. The worst current of a feeder is the higher of each case "one other feeder out" and "one other supply out" (a supply is a grid source, or its bus section while the coupler is open), with the RMUs of the lost feeders on their alternates; one loss at a time. On feeders that share RMUs each transformer counts its board's demand, else its rating, so an RMU loads either feeder alike.

**Which of the two supplies.** The maximum takes the supply giving the higher fault current on the whole MV network: grid, rotating MV sources, and PV and battery inverters (as current sources). The minimum takes the lower, with inverters only where their grid is off. Motor starting takes the supply with the higher network impedance. LV boards, the short circuit study of the system diagram, and RMU and transformer fault points use the same choice. Transformers joined by closed LV couplers are chosen **together**: every arrangement of them on their supplies is tried, for the maximum and for the minimum separately, so two of them can stand on different supplies. With more than 256 arrangements on one busbar they are not all tried. The number is the product, over the groups of alike transformers on the same two supplies, of (number in the group + 1): nine transformers of eight types pass it, ten alike do not. Then the board's source impedance is a **bound** that is on the safe side of every one of them (maximum: each supply carries every transformer that can be on it, so the current is never under the true one and can be well over it; minimum: all of them on the weakest supply with no inverter current, never over the true one). The short circuit study then searches instead (all of one supply's moved, even splits between the supplies, then one transformer at a time while the figure gets worse) and keeps the highest maximum and the lowest minimum it finds; this is not a bound, and the fault table and the report say "Too many supply arrangements: maximum may be low". With no alternate nothing changes.

MV bus studies use the normal arrangement, and count the generators of a supply that only an alternate feeder uses. While the MV switchboard coupler is open, the RMUs on either section are checked against the higher of the level with the coupler closed (grid and the sources of both sections) and that of their own section as drawn. The generator N−1 firm capacity does not include load that changes over to another feeder or supply.
- **Cable data**: copper R from the cable table, aluminium R from `cableFamily.ts`; X is a typical value for three-core 11 kV XLPE worked out as `L = 0.05 + 0.2 ln(D / r)` mH/km from conductor size and core spacing (95: 0.098, 120: 0.095, 150: 0.092, 185: 0.090, 240: 0.087, 300: 0.084 Ω/km).
- **Lengths**: typed, else an equal share of what is left of the loop's length. Typed sections win over the loop's length.
- **Left out**: charging current, losses, voltage drop, cable heating, more than one outage, minimum and earth faults, and the MV cables in LV fault levels.

### MV mesh (`mvMeshLevels.ts`, `mvMesh.ts`)

Cable links between RMUs with breaker ways (V), fed from one or more intakes (grid sources): MV side → Grid & generators → MV LINKS.

- **Network**: each RMU is a node, each closed link a series impedance (R and X per km × length, both typed or taken from the cable size), each intake an equal voltage `U / √3` behind the impedance of its maximum fault level (an intake with no fault level holds its busbar). Solved by a complex nodal matrix (`mvMeshNodal.ts`).
- **Loads**: each RMU's boards at their maximum demand (else the transformer rating at power factor 0.9) as constant kVA, repeated until the voltages settle; cables at 90 °C. If they do not settle, or a voltage falls below half, the message "Load flow does not converge" is shown and no currents or voltages are given.
- **Outages**: one at a time: each link, each intake's supply (its busbar stays joined to its links), each intake's busbar (its links dead). The worse case is named.
- **Fault levels**: maximum with c = 1.1, cable R at 20 °C and the intakes' maximum levels, all links in; minimum with c = 1.0, R × 1.24, the intakes' minimum levels, the lowest of the outages. With the MV bus coupler open the coupler-closed level is also worked and the higher maximum is taken. LV studies behind a mesh RMU, its rating check and the intake switchboard check use these.
- **Left out**: earth faults, protection grading and discrimination, charging current, a difference of voltage or angle between intakes, MV generators, PV, wind and batteries (their fault levels are then not given, and LV studies behind that mesh take an infinite MV network), more than one outage, restoring by switching, busbar protection at the RMUs. Transformers on different RMUs joined by a closed LV coupler are taken as separate paths.

### Change in v1.37

Up to v1.36 the maximum used c = 1 and cable R at 1.2 × R20, which gave results below an IEC 60909 maximum. Now:

| Case (1000 kVA, 5 %, 415 V) | Before (c = 1, 1.2 × R20) | Now (c_max = 1.05, R20) | Increase |
|---|---|---|---|
| LV busbar | 27.82 kA | 29.22 kA | +5 % |
| End of 50 m, 4C 50 mm² | 8.61 kA | 10.29 kA | +20 % |

Breakers whose breaking capacity Icu sat just above the old value can now fail the check. For example, the sample project's DB-GF1 busbar rose from 9.00 kA to 10.66 kA, so its 10 kA MCBs were changed to 15 kA. The pandapower comparison applies c = 1.10 and K_T, so it can come out slightly higher again.

## Lighting — lux (Quick calculators)

Lumen method for the average maintained illuminance of a rectangular room
(`src/calc/lighting.ts`): room index K = L·W ÷ (Hm·(L + W)), with Hm = ceiling −
suspension − working plane; luminaires N = E·A ÷ (Φ·UF·MF), rounded up and laid
out as the rows × columns grid with the most even spacing (a few extra fittings
are accepted rather than a single long row). Target values follow EN 12464-1:2021.
The estimated UF is an indicative table for a direct LED luminaire against
ceiling / wall / floor reflectances; enter the manufacturer's UF where it is
known. A spacing above 1.5 × Hm is flagged. This is a first-pass count only:
uniformity, glare (UGR), emergency lighting and point illuminance need a
DIALux / Relux study.
