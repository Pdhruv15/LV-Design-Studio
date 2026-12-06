# Island LV network (diesel generation): sample project and hand-calculation check

An LV network fed from one diesel generator set (scenario B: two sets in parallel) through a step-up transformer TU1, an 11 kV link C1 and a distribution transformer T1. The data is anonymised demonstration data. It was entered in the app as given, the app's calculations were run, and the results were compared with the hand calculation in `sample_project.json` (tolerance ±0.5 %). No input and no expected value was changed to make a result match.

| File | What it is |
|---|---|
| `sample_project.json`, `sample_sld.svg` | The hand calculation: inputs, method, expected results and its SLD, unchanged |
| `Island LV network - scenario A.lvds` | The project as built in the app, one generator set |
| `Island LV network - scenario B.lvds` | The same with two sets in parallel at the 11 kV bus (as one grid source: see below) |
| `comparison.md` | Every value of section 7: expected, app, diff % and result; written by the test |

## How it is built

Scenario A enters the chain as it is, with the elements the app has had since v2.415 (generator supply on a first board, busduct feeder, in-line transformers, board voltages). Before v2.418 everything above T1 was one grid source with the fault level of G1 + W0 + TU1, and the app gave it c 1.1 where the hand calculation takes 1.05: F1 was 2.5 % low. Now no equivalent is typed: the source impedances come from G1, W0, TU1, C1 and T1 themselves, at c 1.05 at 400 V. Scenario B keeps the equivalent source (see below). Element IDs are the names in the project.

| Sample | In the app | Entered |
|---|---|---|
| G1 | Supply of the first board GEN (0.4 kV), a generator source | 3000 kVA, X″d 15 %, X′d 25 %, ra 1 %, sustained 3 × rated |
| W0 | Busduct feeder GEN → TU1-LV | 6 m, R20 0.008 and X 0.011 mΩ/m, 5000 A |
| TU1 | In-line transformer on feeder C1 (TU1-LV → T1-HV) | 3150 kVA, 6 %, Pk 28 kW at 75 °C, Dyn11. TU1-LV is at 0.4 kV |
| C1, 11 kV bus | Feeder C1 and the board T1-HV (11 kV) | 240 mm² Cu/XLPE single-core flat, 6 m, run at 11 kV |
| T1 | In-line transformer on a feeder T1-HV → LVB-01 of length 0 | 1000 kVA, 6 %, Pk 11 kW at 75 °C, Dyn11, 11 kV primary |
| LVB-01 | Main board (MDB), 0.4 kV | Busbar 1600 A. Q1 1600 A incomer |
| Scenario B source | Grid source "11 kV bus – G1 + W0 + TU1 equivalent", on LVB-01 with T1 as its own transformer | 11 kV, 1.6289 kA, X/R 11.56, no minimum. Two sets in parallel cannot be entered: a board takes one generator source |

The breaker fields of W0, C1 and the T1 feeder (rating, Icu, Icm) are not in the hand calculation. They hold placeholder values and take no part in any result. The T1 feeder is a cable of length 0 only because T1 has to sit on a feeder in this model.
| DB-01 | Board (DB) | – |
| MP-01 | Sub-main board (SMDB) | Panel demand factor 0.9 |
| SDB-A to SDB-D | Boards (DB) | – |
| C2, Q2 | Feeder LVB-01 → DB-01 | 4 × 1C 240 mm² Cu/XLPE trefoil, 37 m. MCCB 250 A, 36 kA, Ii 2500 A |
| C3, Q3 | Feeder DB-01 → MP-01 | 4C 150 mm², 16 m. MCCB 200 A, 25 kA |
| C4A–C4D, Q4A–Q4D | Feeders MP-01 → SDB-A to SDB-D | 4C 10 mm², 17 / 9.5 / 5.5 / 26 m. MCCB 50 / 32 / 40 / 50 A, 20 kA, Ii 10 × In |
| C5, Q5, OUT-A1 | Circuit on SDB-A, phase R | 2C 2.5 mm², 26 m. RCBO B20, 30 mA, 10 kA. 3.2 kW, pf 0.95 |
| Loads | One circuit per SDB | SDB-A 25.3 kW (with OUT-A1: 28.5 kW), pf 0.9. SDB-B 17.5 kW, pf 0.85. SDB-C 21 kW, pf 0.85. SDB-D 27.5 kW, pf 0.9 |
| F1 to F5 | Fault points | F1 LVB-01, F2 DB-01, F3 MP-01, F4A–F4D the SDBs, F5 the far end of C5 |

The project's demand factor for maximum demand is 1, because the sample gives no diversity other than MP-01.

### Cable data

The app keeps cable R and X in the database (Cables.xlsx), not in the project. The comparison uses the reference rows with the sample's values for:

- 150, 10 and 2.5 mm²: R20 0.124 / 1.83 / 7.41 Ω/km, X 0.08 / 0.09 / 0.1 Ω/km.
- 240 mm² Cu/XLPE single-core trefoil: R20 0.0754, X 0.08 Ω/km (C2).
- 240 mm² flat: R20 0.0754, X 0.1 Ω/km (C1, in the sketch only).

To get the same figures in the app, change those rows in Cables.xlsx. With the built-in rows, X of C2 and C3 is lower and the fault currents come out slightly higher.

## Results in short

Three-phase maximum fault current, scenario A, in kA:

| Point | Expected | Board study | Diff % | Sketch solver | Diff % |
|---|---:|---:|---:|---:|---:|
| F1 LVB-01 | 11.91 | 11.91 | 0.0 | 11.95 | 0.3 |
| F2 DB-01 | 10.21 | 10.21 | 0.0 | 10.24 | 0.3 |
| F3 MP-01 | 9.51 | 9.51 | 0.0 | 9.54 | 0.3 |
| F4A SDB-A | 5.24 | 5.24 | 0.0 | 5.25 | 0.2 |
| F4B SDB-B | 6.88 | 6.88 | 0.0 | 6.89 | 0.2 |
| F4C SDB-C | 8.00 | 8.00 | 0.0 | 8.02 | 0.3 |
| F4D SDB-D | 3.98 | 3.98 | 0.0 | 3.98 | 0.1 |

Before v2.418 the board study read −2.5, −2.1, −1.9, −0.7, −1.1, −1.5 and −0.4 %. Scenario B has no real chain in the board study, so its board-study figures are as before.

- **Board study.** This is the saved project, with the results as in the short circuit report and the fault point table.
- **Sketch solver.** This is the network solver merged in PR 830, which has no screen yet. In it the network is drawn in full: G1, TU1, C1, T1 and the cables, with W0 left out.
- **Within ±0.5 %.** Scenario A: every element impedance, the maximum Ik″, κ and ip at F0 to F4D, the minimum Ik at F0 to F4D (7.21 kA at F1) and the phase-neutral currents, the S min of the phase-conductor check, and the Q1 to Q5 duties (all moved with the maximum fault). Also the load currents of SDB-B, SDB-C, SDB-D and OUT-A1. Only the minimum R sums at F1 and F2 (−1.5 and −0.7 %) differ.
- **Device checks.** Breaking capacity and the trip check pass for Q2 to Q5 in both.
- **SDB-A.** Q4A fails Ib ≤ In: 55.07 A against 50 A, where the hand calculation gives 45.71 A, OK.
- **MP-01.** Maximum demand is 85.05 kW, OK. But the cable and breaker current is 164.23 A against 139.48 A, still within Q3 (200 A).

## Why the values differ

Each cause is marked as method, missing element, or units/input.

1. **Source equivalent and c 1.1: solved in v2.418 for scenario A.**
   - The equivalent fault level had been worked out at c 1.05, and the app's MV grid source applies cQ 1.1 inside its impedance (IEC 60909-0 eq. 3): ZQ 11.34 mΩ against 10.83 mΩ, F1 −2.5 %, F0A −4.5 %.
   - Scenario A now enters G1, W0, TU1, C1 and T1 as they are, so no equivalent source and no c 1.1 above LVB-01. F1 is 11.91 kA, F0A 0.81 kA at 11 kV, as expected. Nothing was typed to make a result match: the impedances are the sample's own.
   - Scenario B keeps the equivalent source: a board takes one generator source, so two sets in parallel cannot be entered. Its board-study maximum is still about 4.5 % low at the 11 kV bus and 1.7 % at F1 (16.2 kA expected). The sketch solver draws both sets.
2. **T1 resistance at 75 °C: done in v2.368.**
   - A Pk (kW) field on the transformer gives R from the load loss (IEC 60909-0 eq. 7). The sample's Pk 11 kW is entered as given on T1 (and Pk 28 kW on TU1 in the sketch); the X/R 5.36 that was worked out from it is no longer typed.
   - The maximum case takes R20 (1.45 mΩ, as the hand calculation); the minimum case and the load flow take R75 (1.76 mΩ).
   - Effect: T1 R now matches (1.45 mΩ). The peak factor κ at F1 is 1.71 (was 1.68).
3. **Generator KG and ra: done in v2.367.**
   - The maximum case applies KG = c max ÷ (1 + x″d sin φ) = 0.963 (cos φ 0.8) to the generator's sub-transient impedance, and a new Ra (%) field takes the armature resistance. The sample's ra 0.01 p.u. (1 %) is entered as given on G1 (and G2) in the sketch and on the generator board; the X/R of 15 is no longer typed.
   - Effect: F0 is 31.40 kA, as expected (was 30.31, −3.5 %). In the sketch, F1 is 11.92 kA against 11.91 (was −1.2 %).
4. **Busduct W0.** In the board study W0 is a busduct feeder (since v2.415 and now in scenario A). It is left out of the sketch, which has no busduct: +0.35 % at F1.
5. **Minimum three-phase fault: c min at MV in the board study, method in the sketch.**
   - Since v2.355 the board study gives a minimum three-phase current per board (c min, cables at 80 °C). Since v2.356 the grid source has a minimum fault level (scenario A took 0.382 kA at 11 kV, the hand calculation's F0A minimum). Scenario B gives no minimum.
   - Since v2.418 scenario A has no grid source: the minimum at F0 to F4D is the generator's sustained current (3 × rated, c min 0.95 on the whole chain) through the busduct, TU1, C1 and T1, with cables and busduct at 80 °C. F1 is 7.21 kA (expected 7.21), F0A 0.382 kA at 11 kV, and F1 to F4D are within 0.1 %. The R sums at F1 and F2 are 1.5 and 0.7 % low: the app does not apply 1.24 to transformer resistance (see below), which does not move the current.
   - Before v2.418 (equivalent source) F1 to F4D were 1.5 to 3.6 % low, because the app turned the minimum level into an impedance with c min 1.0 at MV (IEC 60909-0 Table 1), where the hand calculation uses 0.95. Before v2.356 the maximum level was used and the minimum was 6 to 46 % high.
   - The earth fault loops take the same minimum level and are 2 to 8 % closer to the hand calculation. C4C's protective conductor now passes (9.32 mm² needed for 10 mm²).
   - The sketch gives one. Since v2.344 it takes the generator's sustained current as a reactance, with c min applied once. Since v2.354 it takes cable resistance at 80 °C (× 1.24). F1 to F3 and all four F4 points are within tolerance (F1 7.23 kA against 7.21).
   - With ra typed, the generator's sustained impedance takes R = ra · Zb (0.53 mΩ) as the hand calculation does, in place of the X/R split (R 1.77 mΩ). F4A, F4B and F4D, which were −0.6 %, are now +0.2 to +0.3 %.
   - The app does not apply the factor of 1.24 to transformer resistance. IEC 60909-0 gives it for cables; the hand calculation applies it to every passive resistance. This makes the app up to about 0.4 % higher, partly offsetting the generator resistance.
   - Sketch, F0A, the 11 kV bus, is +5.6 %. The sketch uses c min 1.0 above 1 kV (IEC 60909-0 Table 1), where the hand calculation uses 0.95. The board study takes 0.95 at the 11 kV board.
   - Before v2.344 the sketch modelled the sustained current as a pure resistance and c min cancelled: F1 was 9.62 kA (+33.5 %), on the unsafe side.
6. **Scenario B at F0: method, on the expected side.**
   - The hand calculation keeps F0 at the value of one set (31.40 kA).
   - The sketch adds the second set's contribution through TU2 and TU1, giving 48.95 kA.
   - The expected value is kept as given. It is worth a second look in the hand calculation.
7. **Phase-neutral faults: missing.**
   - The app has no phase-neutral loop through the upstream neutrals.
   - Its nearest figures are not comparable:
     - The earth-fault loop, phase to protective conductor, at minimum. It uses a factor of 1.2 and CPC sizes from the app's default rule, because the sample gives none. Since v2.418 the delta primary of T1 (Dyn11) opens the loop in scenario A: Ze is T1 alone (22.6 mΩ), where it was the grid source and T1 (34.2 mΩ). These currents are therefore up to 25 % higher than before, which is correct for a TN-S loop that starts at T1's star point, and they remain not comparable with the hand calculation's phase-neutral loop through the upstream neutrals.
     - The line-to-neutral current at the end of C5, without the upstream neutral: 0.57 kA against 0.53.
8. **Protection.**
   - Sensitivity: the app checks the minimum fault current ≥ trip current with no 1.2 margin, using the earth-fault loop at the far end of each cable. For Q5 the trip current is 5 × IΔn (0.15 A), not the 100 A pick-up.
   - Q1 has no breaking-capacity, making-capacity or trip-setting fields. It is shown as a non-automatic incomer.
   - Icm ≥ ip is not checked for any device.
9. **Cable adiabatic check: method.**
   - The app checks the protective conductor against the minimum earth-fault current at a fixed 0.1 s.
   - The hand calculation checks the phase conductor against the maximum current at 0.01 s, then the let-through I²t.
   - Neither the phase-conductor check nor the let-through I²t is in the app.
10. **SDB-A load: units/input and method.**
    - OUT-A1 (3.2 kW) is part of SDB-A's 28.5 kW, entered as a single-phase circuit on phase R.
    - The app sizes the incomer on the most loaded phase: 55.07 A.
    - The hand calculation treats the 28.5 kW as balanced: 45.71 A. Entered as one balanced load, the app gives 45.71 A too.
11. **MP-01 diversity: method.**
    - The panel demand factor 0.9 sets the maximum demand (85.05 kW, OK).
    - The current used to size the cable and breaker is the sum of the loads (164.23 A).
    - The board above, DB-01, does not take MP-01's diversity: 94.5 kW.

## Not supported

These are listed rather than skipped:

- **Network elements:**
  - None in scenario A since v2.418. F0 (board GEN) and F0A (board T1-HV) are in the comparison but are not marks on the drawing.
- **Two generator sets in parallel at MV (scenario B):** only as a doubled source fault level in the board study. The sketch can draw them.
- **An island with generators only in the sketch:**
  - Since v2.367 a sketch generator can carry its own voltage (kV), which gives its bus a voltage when no grid source reaches it. The comparison no longer adds a 1 VA reference source. A generator without a voltage still gives "Bus GEN has no voltage: it is not connected to a source."
- **Fields the app has no place for:**
  - Q1 ACB settings (Isd 4800 A, Ii off), Icu and Icm.
  - Cable R and X saved with the project.
- **Calculations:**
  - Phase-neutral loop, maximum and minimum.
  - Icm ≥ ip.
  - 1.2 sensitivity margin.
  - Phase-conductor adiabatic check with the device clearing time.
  - Let-through I²t.
  - Panel diversity in the sizing current and in the boards above.
- **On the SLD:**
  - The transformer is numbered TX-1. The ID T1 is kept only for the transformer summary form.
  - SDB-A to SDB-D are drawn as end symbols without a busbar, and the final circuit C5 is not drawn. The marks F4A–F4D and F5 therefore have no place on the drawing, and are only in the fault point table.

What could be added is in [[UI UX proposals - 2026-11-26 - Fault study gaps from the island sample]].

## Open one

File → Open, then choose a `.lvds` file from this folder. Use Save as straight away, so the sample stays unchanged. Change the cable rows in Cables.xlsx first, as set out above, to see the figures of `comparison.md`.

## Make the files again

The project files and `comparison.md` are written by `src/model/islandSample.ts` and `src/model/islandSample.test.ts`. The test fails when the committed files no longer match. To write them again:

```bash
WRITE_ISLAND_SAMPLE=1 npx vitest run src/model/islandSample.test.ts
```
