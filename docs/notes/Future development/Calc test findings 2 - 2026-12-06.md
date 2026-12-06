# Calc test findings 2 - 2026-12-06

Found while adding `src/calc/studyRegression.test.ts` (second regression pass: protection, transformer checks,
motor starting, busbar factors, PFC, parallel transformers). Engine code was not changed there; F3 was then fixed in v2.417.
Every other hand check agreed with the app within 1 %.

## F3. Capacitor voltage rating capped at 690 V (fixed in v2.417)

`capVoltage(systemV, detunedPct)` in `src/calc/pfc.ts` picks the next standard rating at or above
1.05 × U ÷ (1 − p) from 400–690 V. When the requirement is above 690 V it returns 690 V anyway:

| System | Detuning | Required | Returned |
| --- | --- | --- | --- |
| 690 V | 0 % | 724.5 V | 690 V (4.8 % short) |
| 690 V | 7 % | 779.0 V | 690 V (11.4 % short) |
| 660 V | 0 % | 693.0 V | 690 V (0.4 % short) |

It feeds the PFC study (`capVoltageV`) and the standalone PFC calculator. 400–480 V systems are not affected.

Proposal: add higher standard ratings (for example 760 V and 800 V), or flag "rating above 690 V: specify" instead of
returning a rating below the requirement. Needs a decision on the list of standard ratings.

## Resolution (v2.417)

800 V and 880 V were added to the standard ratings. Above 880 V the rating is the requirement itself, rounded up to
10 V, so it is never below 1.05 × U ÷ (1 − p). 690 V systems now get 800 V (no detuning or 7 %) and 880 V (14 %).
400–480 V systems are unchanged.
