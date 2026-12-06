# Calc test findings - 2026-12-06

Found while adding `src/calc/calcRegression.test.ts` (v2.382). Engine code was not changed; each item is an
`it.todo` in that file. Every hand check of Ik3, Vd %, Ib, Zs and If on the realistic cases agreed with the app
within 1 %.

## F1. Negative cable length is accepted

A feeder with `lengthM = -10` (100 kW, 70 mm², 1000 kVA source) gives a voltage drop of -0.23 %, an end-of-cable
fault of 28.03 kA (above the 25.26 kA busbar level) and a smaller Zs than at the busbar. Nothing rejects or flags
the value. Proposal: treat a negative length as invalid (data required) in `evaluateFeeder` / `evaluateEarthing`, or
clamp it at input. Needs a decision on where the check belongs.

## F2. Blank (NaN) cable length gives NaN results

A feeder with a NaN length gives NaN for the voltage drop, the end fault and Zs; the earthing disconnection status
stays 'warn' instead of reporting missing data. Proposal: report the circuit as "length required" in the cable,
voltage-drop and earth-loop results.
