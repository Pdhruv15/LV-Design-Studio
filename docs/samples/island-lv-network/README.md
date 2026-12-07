# Island LV network (diesel generation): sample project and hand-calculation check

An LV network fed from one diesel generator set (scenario B: two sets in parallel) through a step-up transformer TU1, an 11 kV link C1 and a distribution transformer T1. The data is anonymised demonstration data. It was entered in the app as given, the app's calculations were run, and the results were compared with the hand calculation in `sample_project.json` (tolerance ±0.5 %). No input and no expected value was changed to make a result match.

| File | What it is |
|---|---|
| `sample_project.json`, `sample_sld.svg` | The hand calculation: inputs, method, expected results and its SLD, unchanged |
| `Island LV network - scenario A.lvds` | The project as built in the app, one generator set |
| `Island LV network - scenario B.lvds` | The same with a second generator set G2 in parallel, behind TU2 |
| `comparison.md` | Every value of section 7: expected, app, diff % and result; written by the test |

## How it is built

The chain above T1 is entered as boards and feeders, as in the hand calculation: the generator set G1 on the first board, the busduct W0, the step-up transformer TU1, the 11 kV bus, the cable C1 and T1. The board study adds them up board by board. The breakers of W0, TU1, C1 and T1 are illustrative: they are not in the hand calculation. Element IDs are the names in the project.

| Sample | In the app | Entered |
|---|---|---|
| G1 | Generator supply on the first board GEN (400 V) | 3000 kVA, X″d 15 %, X′d 25 %, ra 1 %, sustained 3 × rated |
| W0 | Busduct feeder GEN → TU1-LV | R 0.008, X 0.011 mΩ/m, 6 m, 5000 A |
| TU1 | In-line step-up transformer feeder TU1-LV → HV11 (11 kV bus) | 3150 kVA, 6 %, Pk 28 kW, Dyn11, 0.4 kV primary |
| C1 | 11 kV cable feeder HV11 → T1-HV | 1C 240 mm² Cu/XLPE flat, 6 m |
| T1 | In-line transformer feeder T1-HV → LVB-01 | 1000 kVA, 6 %, Pk 11 kW at 75 °C, Dyn11, 11 kV primary |
| G2, TU2, W0B (B) | Parallel set on GEN-2, behind TU2 and its busduct from the 11 kV bus | Same data as G1, TU1 and W0 |
| LVB-01 | Board (MDB) below T1 | Busbar 1600 A. Q1 1600 A incomer |
| DB-01 | Board (DB) | – |
| MP-01 | Sub-main board (SMDB) | Panel demand factor 0.9 |
| SDB-A to SDB-D | Boards (DB) | – |
| C2, Q2 | Feeder LVB-01 → DB-01 | 4 × 1C 240 mm² Cu/XLPE trefoil, 37 m. MCCB 250 A, 36 kA, Ii 2500 A |
| C3, Q3 | Feeder DB-01 → MP-01 | 4C 150 mm², 16 m. MCCB 200 A, 25 kA |
| C4A–C4D, Q4A–Q4D | Feeders MP-01 → SDB-A to SDB-D | 4C 10 mm², 17 / 9.5 / 5.5 / 26 m. MCCB 50 / 32 / 40 / 50 A, 20 kA, Ii 10 × In |
| C5, Q5, OUT-A1 | Circuit on SDB-A, phase R | 2C 2.5 mm², 26 m. RCBO B20, 30 mA, 10 kA. 3.2 kW, pf 0.95 |
| Loads | One circuit per SDB | SDB-A 25.3 kW (with OUT-A1: 28.5 kW), pf 0.9. SDB-B 17.5 kW, pf 0.85. SDB-C 21 kW, pf 0.85. SDB-D 27.5 kW, pf 0.9 |
| F0 to F5 | Fault points | F0 the generator terminals, F0A the 11 kV bus, F1 LVB-01, F2 DB-01, F3 MP-01, F4A–F4D the SDBs, F5 the far end of C5 |

The project's demand factor for maximum demand is 1, because the sample gives no diversity other than MP-01.

### Cable data

The app keeps cable R and X in the database (Cables.xlsx), not in the project. The comparison uses the reference rows with the sample's values for:

- 150, 10 and 2.5 mm²: R20 0.124 / 1.83 / 7.41 Ω/km, X 0.08 / 0.09 / 0.1 Ω/km.
- 240 mm² Cu/XLPE single-core trefoil: R20 0.0754, X 0.08 Ω/km (C2).
- 240 mm² flat: R20 0.0754, X 0.1 Ω/km (C1).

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

- **Board study.** This is the saved project, with the results as in the short circuit report and the fault point table. The whole chain is entered, so F0 (31.40 kA), F0A (22.40 kA referred to 400 V) and F1 to F4D match the hand calculation, with κ and ip. Scenario B at F1 is 16.22 kA, as expected.
- **Sketch solver.** This is the network solver merged in PR 830, which has no screen yet. In it the network is drawn in full: G1, TU1, C1, T1 and the cables, with W0 left out.
- **Minimum.** F1 Ik min is 7.21 kA, as expected (it was 6.95). The sums of R at F0A, F1 and F2 are 0.8 to 1.5 % low, and the currents are within 0.1 %.
- **Device checks.** Breaking capacity, making capacity and the 1.2 margin pass for Q1 to Q5 in both, as expected.
- **SDB-A.** Q4A fails Ib ≤ In: 55.07 A against 50 A, where the hand calculation gives 45.71 A, OK.
- **MP-01.** Maximum demand is 85.05 kW, OK. The cable and breaker current is 147.81 A against 139.48 A (+6.0 %, the most loaded phase), within Q3 (200 A).

## Why the values differ

Each cause is marked as method, missing element, or units/input.

1. **Source equivalent and c 1.1: done in v2.424.**
   - The sample used to enter everything above T1 as one MV grid source, and the app applied cQ 1.1 inside its impedance (IEC 60909-0 eq. 3). That gave −2.5 % at F1 (11.61 kA).
   - The real chain is now entered: G1 on a first board, the W0 busduct, TU1, the 11 kV bus, C1 and T1. F1 is 11.91 kA, as expected, and F0A is 22.40 kA referred to 400 V (was −4.5 %).
   - The board study takes c max 1.05 at the 11 kV bus, as the hand calculation does. IEC 60909-0 Table 1 gives 1.1 at MV; see the open points in the proposal.
   - The sketch solver has no such step, because the generator is drawn.
2. **T1 resistance at 75 °C: done in v2.368.**
   - A Pk (kW) field on the transformer gives R from the load loss (IEC 60909-0 eq. 7). The sample's Pk 11 kW is entered as given on T1 (and Pk 28 kW on TU1 in the sketch); the X/R 5.36 that was worked out from it is no longer typed.
   - The maximum case takes R20 (1.45 mΩ, as the hand calculation); the minimum case and the load flow take R75 (1.76 mΩ).
   - Effect: T1 R now matches (1.45 mΩ). The peak factor κ at F1 is 1.71 (was 1.68). With the real chain ip at F1 is 28.77 kA, as expected (was −2.4 %).
3. **Generator KG and ra: done in v2.367.**
   - The maximum case applies KG = c max ÷ (1 + x″d sin φ) = 0.963 (cos φ 0.8) to the generator's sub-transient impedance, and a new Ra (%) field takes the armature resistance. The sample's ra 0.01 p.u. (1 %) is entered as given on G1 (and G2) in the sketch and on the generator board; the X/R of 15 is no longer typed.
   - Effect: F0 is 31.40 kA, as expected (was 30.31, −3.5 %). In the sketch, F1 is 11.92 kA against 11.91 (was −1.2 %).
4. **Busduct W0: in the board study since v2.407, left out of the sketch.** The board study takes it as a busduct feeder (R and X per metre). The sketch has no busduct. Effect there: +0.35 % at F1.
5. **Minimum three-phase fault: c min at MV in the board study, method in the sketch.**
   - Since v2.355 the board study gives a minimum three-phase current per board (c min, cables at 80 °C). Since v2.356 the grid source has a minimum fault level: scenario A takes 0.382 kA at 11 kV, the hand calculation's F0A minimum, as the maximum equivalent takes its F0A maximum. Scenario B gives no minimum.
   - With the real chain the board study's minimum currents are within 0.1 % at F0A, F1 and F2 to F4D (F1 7.21 kA). The sums of R are 0.2 to 1.5 % low, because the busduct and cables take R at 80 °C (× 1.24) and the hand calculation applies the factor to every resistance. Before v2.356 the maximum level was used and the minimum was 6 to 46 % high; with the grid source equivalent it was 1.5 to 3.6 % low.
   - The earth fault loops follow the same chain. C4C's protective conductor passes (9.32 mm² needed for 10 mm²).
   - The sketch gives one. Since v2.344 it takes the generator's sustained current as a reactance, with c min applied once. Since v2.354 it takes cable resistance at 80 °C (× 1.24). F1 to F3 and all four F4 points are within tolerance (F1 7.23 kA against 7.21).
   - With ra typed, the generator's sustained impedance takes R = ra · Zb (0.53 mΩ) as the hand calculation does, in place of the X/R split (R 1.77 mΩ). F4A, F4B and F4D, which were −0.6 %, are now +0.2 to +0.3 %.
   - The app does not apply the factor of 1.24 to transformer resistance. IEC 60909-0 gives it for cables; the hand calculation applies it to every passive resistance. This makes the app up to about 0.4 % higher, partly offsetting the generator resistance.
   - In the sketch, F0A, the 11 kV bus, is +5.6 %. The sketch uses c min 1.0 above 1 kV (IEC 60909-0 Table 1), where the hand calculation uses 0.95.
   - Before v2.344 the sketch modelled the sustained current as a pure resistance and c min cancelled: F1 was 9.62 kA (+33.5 %), on the unsafe side.
6. **Scenario B at F0: method, on the expected side.**
   - The hand calculation keeps F0 at the value of one set (31.40 kA).
   - The board study and the sketch add the second set's contribution through TU2 and TU1, giving 48.80 and 48.95 kA.
   - The expected value is kept as given. It is worth a second look in the hand calculation.
7. **Phase-neutral faults: done in v2.403.**
   - The phase-neutral currents (Ik1) match the hand calculation. They are in the short circuit report, and the nearest earth loop figures are not comparable:
     - The earth-fault loop, phase to protective conductor, at minimum. It uses a factor of 1.2, Ze from the maximum source level, and CPC sizes from the app's default rule, because the sample gives none.
     - The line-to-neutral current at the end of C5, without the upstream neutral: 0.57 kA against 0.53.
8. **Protection: done in v2.403, one method difference left.**
   - Q1 (ACB) is checked on the incomer fields: Icu, Icm, pick-up (Isd 3 × Ir, Ii off) and the 1.2 margin. All match: Ik min 7.21 kA, ratio 1.50.
   - Icm ≥ ip is checked for Q2 to Q4D and matches.
   - The earth-fault trip check at the far end of each cable is still a different quantity: phase to protective conductor, and for Q5 the trip current is 5 × IΔn (0.15 A), not the 100 A pick-up. Those rows read "not comparable".
9. **Cable adiabatic check: done in v2.403.**
   - The phase conductor is checked against the maximum current at the typed clearing time (0.01 s), then the let-through I²t. S min matches the hand calculation (C4C 6.65 mm²).
   - The protective conductor is checked against the minimum earth-fault current, as before.
10. **SDB-A load: units/input and method.**
    - OUT-A1 (3.2 kW) is part of SDB-A's 28.5 kW, entered as a single-phase circuit on phase R.
    - The app sizes the incomer on the most loaded phase: 55.07 A.
    - The hand calculation treats the 28.5 kW as balanced: 45.71 A. Entered as one balanced load, the app gives 45.71 A too.
11. **MP-01 diversity: method.**
    - The panel demand factor 0.9 sets the maximum demand (85.05 kW, OK).
    - The project option "Use each panel's diversity factor for its incomer current" is on in this sample, as the hand calculation sizes C3 on the loads x 0.9: 147.81 A (164.23 A with the option off). The rest of the gap is the phase imbalance of OUT-A1.
    - The board above, DB-01, does not take MP-01's diversity: 94.5 kW.

## Not supported

These are listed rather than skipped:

- **Network elements (supported since v2.424 in the board study):** a generator set on the first board, the busduct W0, the step-up transformer TU1, the 11 kV cable C1, the 11 kV bus fault point F0A, and a second set in parallel behind TU2.
- **Not yet:**
  - The earth fault loop study lists the chain feeders W0, TU1, C1 and T1 with TN-S checks, though C1 runs at 11 kV.
  - The board study takes c max 1.05 at the 11 kV bus, where IEC 60909-0 Table 1 gives 1.1 at MV.
- **An island with generators only in the sketch:**
  - Since v2.367 a sketch generator can carry its own voltage (kV), which gives its bus a voltage when no grid source reaches it. The comparison no longer adds a 1 VA reference source. A generator without a voltage still gives "Bus GEN has no voltage: it is not connected to a source."
- **Fields the app has no place for:**
  - Cable R and X saved with the project.
- **Calculations:**
<<<<<<< HEAD
  - Phase-neutral loop, maximum and minimum.
  - Icm ≥ ip.
  - 1.2 sensitivity margin.
  - Phase-conductor adiabatic check with the device clearing time.
  - Let-through I²t.
  - Panel diversity in the maximum demand (MDL) of the board above MP-01.
=======
  - Panel diversity in the sizing current and in the boards above.
>>>>>>> origin/main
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
