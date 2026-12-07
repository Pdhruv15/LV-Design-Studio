# Fault study gaps from the island sample — proposal (2026-11-26)

Status: for discussion. Item 1 (decision A) built in v2.344; item 2 in v2.354 (sketch) and v2.355 (board study); item 18 (decision F) in v2.356; items 3 and 4 in v2.367; item 5 in v2.368; items 8–12 (decision D) in v2.403; item 7 in v2.407 and item 6 in v2.424 (decision C); item 13 in v2.425, item 14 (data model; the screen is a proposal) in v2.426 and items 15–17 in v2.427 (decision E).

Related:
- [[UI UX proposals - 2026-11-24 - Per-unit fault study, fault points, transformers and cable types]] (step 7: voltage per board and the in-line transformer)
- [[UI UX proposals - 2026-11-26 - Short circuit sketch]]
- The sample and its comparison: `docs/samples/island-lv-network/README.md` and `comparison.md`

## What was found

An island LV network fed by a diesel generator set through a step-up transformer was entered in the app as given and compared with a hand calculation (IEC 60909-0, tolerance ±0.5 %). The results of the comparison:

- **Within tolerance:** only the cable impedances, T1's X and some peak factors.
- **Maximum fault currents:** 1 to 3 % low.
- **Minimum fault currents:** the network solver gave values up to 34 % high, on the unsafe side. Fixed in v2.344 (item 1) and v2.354 (the 1.24 on cables in the sketch, part of item 2): all within 0.6 %.
- **Not in the app:** several checks.

## Items, most important first

| # | Item | What the app does today | Proposal | Kind |
|---|---|---|---|---|
| 1 | Generator sustained current in the minimum case | `generatorMinSource` and the sketch solver's min mode model 3 × In as a pure resistance, with c min cancelling. Result: F1 minimum 9.62 kA against 7.21 kA (+34 %) | Model the sustained current as a reactance, Z = Un / (√3 · k · In), with c min in the numerator (Ik = c · k · In at the terminals) | Engine, changes results. **Done, v2.344**: F1 7.22 kA |
| 2 | Minimum three-phase fault per board | None for a board fed from a grid source. The sketch has no factor of 1.24 on R | Add Ik min per board with c min and R × kθ (1.24 at 80 °C; the earth loop now uses a flat 1.2) | Engine + report column. **Sketch part done, v2.354; board study column v2.355** |
| 3 | Island network in the sketch solver | Bus voltages come only from a grid source, so a generator-only network has no voltage | Take the generator bus voltage from the generator (a kV field) or from a bus nominal voltage | Engine + field. **Done, v2.367**: a sketch generator takes its own voltage (kV), which gives its bus a voltage; the 1 VA reference source of the sample is gone |
| 4 | Generator KG and ra | No KG; the board study's generator X/R is fixed at 10 | Apply KG = c max / (1 + x″d sin φ) (IEC 60909-0 eq. 18) and add an X/R or ra field | Engine + field. **Done, v2.367**: KG on every generator impedance in the maximum case (cos φ 0.8) and an Ra (%) field on the generator supply and the standby set (blank keeps the X/R). Sample: F0 31.40 kA, as expected (was −3.5 %) |
| 5 | Transformer load loss Pk | R comes from X/R and is used at 75 °C for the maximum case | Add a Pk field; derive R from it and use R20 for the maximum case | **Done, v2.368**: a Pk (kW) field on a main and an in-line transformer; R20 for maximum faults, R75 for minimum faults, earth loop and load flow; blank keeps the X/R. |
| 6 | Generator behind a step-up transformer in the board study | Only as an equivalent grid source; the app adds c 1.1, giving −2.5 % at F1 | Part of step 7 of the 2026-11-24 proposal (in-line transformer), or use the network solver for the board study | Engine + SLD. **Done, v2.424**: the sample enters the real chain (G1 on a first board, W0 busduct, TU1 step-up, 11 kV bus, C1, T1) in the board study. F1 11.91 kA max (was 11.61, −2.5 %) and 7.21 kA min (was 6.95), as expected; F0A 22.40 kA referred to 400 V. Two engine fixes: the earth loop below an in-line Dyn transformer now adds 2/3 of the source above, and a board above 1 kV has no TN-S earth figure |
| 7 | Busduct in the fault path | No busduct element (W0) | Add a busduct link with R and X per metre | Element. **Done, v2.407**: a feeder can carry a busduct (R, X, PE R per metre, rating) instead of a cable; the island sample's W0 is a busduct feeder since v2.424. |
| 8 | Phase-neutral fault | Only phase-CPC earth loop, minimum | Phase-neutral loop through each cable's neutral, maximum and minimum | Engine + report. **Done, v2.403**: `phaseNeutralFault` and a "Phase-neutral fault" table (Ik1 max and min per board and 2-core circuit) in the short circuit report. Sample: F4A to F5 Ik1 max −0.9 to 0.0 % (F4C 5.50 kA against 5.55), Ik1 min −2.3 to −0.2 % (F4C 3.82 kA against 3.91, the gap of the three-phase minimum) |
| 9 | Making capacity | Icm not entered or checked | Add an Icm field and check Icm ≥ ip | Field + check. **Done, v2.403**: "Breaker Icm (kA)" on the circuit; Icm ≥ ip = κ √2 Ik″ at the breaker; a "Breaker making capacity" table only when an Icm is typed. Sample: Q2 to Q4D OK, as the hand calculation |
| 10 | ACB incomer settings | Q1 shown as non-automatic, with no Icu or trip fields | Add incomer Icu, Icm, Isd, tsd and Ii (with off) | Fields. **Done, v2.403**: incomer Icu, Icm, Isd (× Ir), tsd, Ii (× Ir) and "Ii off" on a board whose incomer device is an ACB or automatic breaker; Icu ≥ Ik″, Icm ≥ ip and the busbar Ik min ≥ margin × pick-up (Ii, else Isd); an "Incomer breakers" table when typed. Sample Q1: pick-up 4800 A, Ik min 6.95 kA against 7.21 (−3.6 %), ratio 1.45 against 1.50, all OK |
| 11 | Sensitivity margin | If ≥ trip current, with no margin | Optional margin, 1.2 by default, on the trip check | Setting. **Done, v2.403**: "Earth fault trip margin (If ÷ Ia)" in the project settings: instantaneous when If ≥ margin × Ia, max Zs ÷ margin; also on the incomer pick-up check. Blank = no margin (today's results); the sample sets 1.2, Q2 to Q5 stay OK |
| 12 | Phase conductor adiabatic check and let-through I²t | The CPC is checked at a fixed 0.1 s against the minimum current; C4C failed at 10.11 mm² against 10 mm² (9.32 mm² since v2.356, with the MV minimum level), where the hand calculation passes at 0.01 s | Check the phase conductor at the maximum current with the device clearing time, then k²S² ≥ let-through I²t from the device data | Engine + device data. **Done, v2.403**: "Clearing time (s)" and "Let-through I²t (A²s)" on the circuit; S ≥ Ik″ max × √t ÷ k, else k²S² ≥ I²t; the clearing time also replaces the 0.1 s of the CPC check; a "Phase conductor adiabatic check" table when typed. Sample: C4C S min 6.52 mm² against 6.65 (−1.9 %, the Ik″ max gap of item 6), OK as the hand calculation; C5 passes on I²t (25000 ≤ 127806 A²s); C4C CPC 2.95 mm² at 0.01 s |
| 13 | Panel diversity in the sizing current | `mdDemandFactor` sets MDL only, and the boards above do not take it | Optional: use the panel DF for the incomer Ib and carry it up the tree | Engine, changes results. **Done, v2.425**: optional project setting "Use each panel's diversity factor for its incomer current" (off by default); the board's own DF reduces its incomer Ib and the totals of the boards above; the island sample turns it on |
| 14 | Cable data per project | R and X only in Cables.xlsx (database-wide) | Save project-specific cable rows in the `.lvds` | Data model. **Data model done, v2.426; screen proposed**: `Project.cableRows` (R, X, ratings per size and family) is used before Cables.xlsx and saved in the `.lvds`; the table to edit it is in `UI UX proposals - 2026-12-07 - Project cable data.md` |
| 15 | Transformer name on the SLD | Numbered TX-1, TX-2…; `txRef` only on the summary form | Show `txRef` when typed | SLD wording (UI). **Done, v2.427**: the SLD shows the typed `txRef` in place of TX-n; blank keeps TX-n. |
| 16 | Fault marks on final DBs and circuits | F4A–F4D and F5 are not drawn: the SDBs are end symbols and final circuits are not drawn | Draw the mark next to the end symbol and at a circuit's far end | SLD (UI). **Done, v2.427**: the marks of an end-symbol board and of the final circuits inside it (F4A–F4D, F5) are drawn beside its symbol. |
| 17 | SLD labels below end symbols | The TCL / MDL labels of neighbouring final DBs run into each other ("kWTCL") | Wrap the label or shorten it below each symbol | SLD (UI). **Done, v2.427**: the TCL and MDL wrap onto two lines under each end symbol. |
| 18 | Minimum MV source fault level | The board study's Ik min takes the MV grid source at its maximum level (the LV supply already has a "Minimum Ik" field). On the island sample this gives +6 to +46 %, unsafe side | Add "Minimum fault level (MVA or kA)" to each MV source (MV supply and RMUs) and use it in Ik min | Field (UI) + engine. **Done, v2.356**: Min MVA / or kA on each grid source (the RMUs take their grid source's); used for Ik min, the earth loop and the sketch's minimum, at c min 1.0. Sample: −1.5 to −3.6 % |

## Not changes

- **c at MV.** The sketch uses c max 1.1 at 11 kV, as IEC 60909-0 Table 1 gives. The hand calculation uses 1.05, so the sketch's F0A differs by +5.4 %. No change is proposed to the sketch; for the board study see the open points below.
- **Scenario B at F0.** The hand calculation keeps one set's value (31.40 kA). The board study (48.80 kA) and the network solver (48.95 kA) add the second set through TU2 and TU1, which is physically right. This is a point for the hand calculation, not for the app.

## Decisions

- **A.** Item 1: fix the minimum generator model in both the board study and the solver? Approved and built in v2.344.
- **B.** Items 2–5: build them as one "fault study inputs" step? Approved 2026-12-04: items 3–4 in v2.367 and item 5 (Pk) in v2.368.
- **C.** Item 6: board study through the network solver, or step 7 as planned? Approved 2026-12-06 as the real chain: item 7 in v2.407 (C1), item 6 in v2.424 (C2).
- **D.** Items 8–12: one "protection checks" step? Approved 2026-12-06, built in v2.403.
- **E.** Items 13–17: each on its own, when wanted.
- **F.** Item 18: add the minimum MV fault level field? Approved 2026-12-04, built in v2.356.

## Left after v2.403 (decision D)

- **Margin default.** Decided 2026-12-06: new projects start at 1.2 (v2.410); a project saved without the margin keeps none, so its results do not change.
- **Study pages.** The new checks are in the results and the study reports; the Earthing and short circuit study pages show no new columns (UI change, needs approval).
- **Let-through I²t for the CPC.** Done, v2.413: when the device trips instantaneously, the protective conductor also passes when k²S² of one conductor ≥ the typed I²t. The sample's CPCs already pass on area, so its figures do not change.
- **Incomer fields in a short circuit study project.** They sit with the incomer device, which is not shown in that project type.
- **Phase-neutral in the fault point table.** The fault point marks keep their columns; Ik1 is in its own table.

## Left after v2.424 (decision C)

- **c max at an 11 kV board.** The board study takes c max 1.05 there, so F0A matches the hand calculation (which uses 1.05). IEC 60909-0 Table 1 gives 1.1 at MV, as the grid source and the sketch take it. Needs a decision.
- **Earth fault loop study and the chain feeders.** It still lists W0, TU1, C1 and T1 with TN-S checks, though C1 runs at 11 kV. Needs a decision.
- **Earth loop below an in-line Dyn transformer.** It now adds 2/3 of the minimum impedance above the transformer, as a main board does (fix A). Projects with in-line transformers get a larger Ze, on the safe side. On the island sample Ze at LVB-01 is 33.3 mΩ (34.2 mΩ with the grid source equivalent).
