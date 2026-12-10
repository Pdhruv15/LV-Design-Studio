# PFC suspected bugs - 2026-12-09

The PFC edge-case tests (src/calc/pfc.test.ts, pfcCalc.test.ts, capSwitching.test.ts) found these. Each one is an `it.todo` in those files. A fix changes results the user can see, so each waits for a decision. Section 1 is fixed (v2.452); 2 and 3 are not.

## 1. The design study over-corrects when one step is bigger than the demand (engineering) — Fixed

`planPfc`, central or group bank. Example: a board with 10 kW at PF 0.80 (7.50 kvar), target 0.95, 25 kvar steps.

| | Today | Expected (an automatic bank never switches a step that makes the board leading) |
|---|---|---|
| kvar after | -17.50 (leading) | 7.50 |
| PF after | 0.50 leading | 0.80 |
| kVA after | 20.16 | 12.50 |
| Released kVA | -7.66 | 0 |

Fixed: `planPfc` now computes board `switchedKvar` via `switchedKvar()` from `capSwitching.ts` (and `switchedKvar = bank` for fixed individual capacitors), uses switched kvar for row/main after-values and upper-board `downstreamKvar`, keeps installed ratings on `bankKvar`/`plannedKvar`/`totalKvar`, and adds a warning note with `suggestStep()` when `switchedKvar < bankKvar`.
Follow-up (not fixed): txGen.ts subtracts mains.plannedKvar (installed) from the transformer kvar; it clamps at 0 so it cannot go leading, but on small boards it is optimistic. Decision needed.

## 2. Input guards (minor)

Negative or non-numeric (NaN) inputs flow straight through:

- `switchedKvar`: a negative bank gives -100 kvar, and NaN steps give NaN.
- `calcPfc`: a negative kW gives PF -0.80. Negative kWh on a bill gives 125 kvar. A negative PF is clamped to 0.05 lagging, giving 1975 kvar.
- `planPfc`: a negative kW gives PF -0.80, and a NaN load gives a NaN bank.
- `capVoltage(400, -7)`: gives 400 V, below 1.05 x U.

Forms normally stop such values, but imported Excel data and the headless CLI do not. Proposed fix: treat a negative or NaN kW or kvar as 0, a PF outside 0..1 as "not given", and a negative detuning as 0.

## 3. Bank shows -0 instead of 0 (cosmetic)

`planPfc` gives `bankKvar = -0` when no bank is needed. It prints as 0, but it is not equal to 0 in strict tests.

## Decision needed

- Fix 1 (changes study results on small boards): yes or no?
- Fix 2 and 3: they need no decision beyond "go ahead".
