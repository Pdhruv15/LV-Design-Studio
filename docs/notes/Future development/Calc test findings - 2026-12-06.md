# Calc test findings - 2026-12-06

Found while adding `src/calc/calcRegression.test.ts` (v2.382). Engine code was not changed there; both items
were then fixed in v2.395 (`src/calc/cableLength.test.ts`), so the `it.todo` placeholders are gone.
Every hand check of Ik3, Vd %, Ib, Zs and If on the realistic cases agreed with the app
within 1 %.

## F1. Negative cable length is accepted (fixed in v2.395)

A feeder with `lengthM = -10` (100 kW, 70 mm², 1000 kVA source) gives a voltage drop of -0.23 %, an end-of-cable
fault of 28.03 kA (above the 25.26 kA busbar level) and a smaller Zs than at the busbar. Nothing rejects or flags
the value. Proposal: treat a negative length as invalid (data required) in `evaluateFeeder` / `evaluateEarthing`, or
clamp it at input. Needs a decision on where the check belongs.

## F2. Blank (NaN) cable length gives NaN results (fixed in v2.395)

A feeder with a NaN length gives NaN for the voltage drop, the end fault and Zs; the earthing disconnection status
stays 'warn' instead of reporting missing data. Proposal: report the circuit as "length required" in the cable,
voltage-drop and earth-loop results.

## Resolution (v2.395)

A negative, blank or infinite length is now treated as "length required": the voltage drop, end fault, Zs and If
are not calculated (shown as —), and the voltage drop and earth fault loop checks fail (`bad`) with the reason
"Not verified — cable length required". Chosen as a fail rather than "not verified" so a design with missing
lengths cannot pass.
