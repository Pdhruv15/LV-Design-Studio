# VD suspected bugs - 2026-12-10

The voltage-drop edge-case tests (`src/calc/voltageDrop.test.ts`, `src/calc/electrical.test.ts`) found these. All four are fixed, and all 9 `it.todo` entries have been replaced with hand-calculated regression tests.

## 1. Cable sizer ignores aluminium cable data for non-incomer feeders (engineering) — Fixed

`vdEvaluator` (`src/calc/electrical.ts:151-152`) only returns a feeder-aware evaluator when `feeder.feedsBoardId` is set, returning `undefined` for all non-incomer feeders. When `selectCableRuns` (`src/calc/electrical.ts:330`) receives `vdAt = undefined`, it falls back to `vdPctFor(...)` without `family`, which uses copper `R20` and `COPPER_ALPHA` (`0.00393`) instead of aluminium `AL_R20_OHM_PER_KM` and `ALUMINIUM_ALPHA` (`0.00403`).

Example: non-incomer aluminium feeder (`project.cableDataByType = true`, `cableType: 'AL/XLPE/SWA/PVC'`), `100 A`, `100 m`, `415 V` 3-phase, `PF = 1.0`, `ambientC = 30 °C`, default operating factor `1.2`, `vdBudgetPct = 2.0 %`:

| | Today (`selectCableRuns(..., vdEvaluator, izEvaluator)`) | Expected (aluminium `AL_R20_OHM_PER_KM` × 1.2) |
|---|---|---|
| Recommended size | `50 mm²` (copper VD = `1.94 % <= 2.0 %`) | `95 mm²` (`Al 50 mm² = 3.21 %`, `Al 70 mm² = 2.22 %`, `Al 95 mm² = 1.60 %`) |
| Actual Al VD of recommendation | `3.21 %` (fails `2.0 %` budget) | `1.60 %` (passes `2.0 %` budget) |

Proposed fix: return `(csa, runs) => feederVdPctAt(feeder, project, csa, runs)` from `vdEvaluator` whenever `feeder.feedsBoardId` is set, `!isDefaultFamily(feederFamily(project, feeder))`, or `feeder.busduct` is present (or pass `family` into `vdPctFor` from `selectCableRuns`).

Fixed: `vdEvaluator` (`src/calc/electrical.ts`) now returns a `feederVdPctAt`-backed evaluator whenever `feeder.feedsBoardId` is set, `!isDefaultFamily(feederFamily(project, feeder))`, or `feeder.busduct` is present (returning `NaN` for sizes missing in `resolveCable` so copper table sizes without aluminium data are skipped rather than throwing), keeping `undefined` for default-family copper non-incomers.

## 2. `suggestCable` ignores motor starting drop limit (minor) — Fixed

`suggestCable` (`src/calc/voltageDrop.ts:142-149`) checks only `r.totalPct <= r.limitPct` and ignores `r.startPct > motorStartVdLimit()` (10 %). On the Voltage Drop study page (`VoltageDropStudy.tsx:239`), the Fix button calls `suggestCable` whenever `r.status !== 'ok'`, so for a motor failing starting drop it can suggest a cable that is still `'bad'`.

Example: `30 kW` DOL motor (`multiple = 6`), `415 V` 3-phase, `PF = 0.85`, `70 m`, `10 mm²` Cu (`vdLimitPct = 4 %`, default R factor `1.2`):

| | Today (`suggestCable`) | Expected (first size where `totalPct <= 4 %` and `startPct <= 10 %`) |
|---|---|---|
| Suggested size | `16 mm²` | `25 mm²` |
| Running VD (`totalPct`) | `1.75 %` | `1.13 %` |
| Starting VD (`startPct`) | `10.48 %` (`> 10 %`, still `'bad'`) | `6.77 %` (`<= 10 %`, `'ok'`) |

Proposed fix: require `r.totalPct <= r.limitPct && (r.startPct === undefined || r.startPct <= motorStartVdLimit())` in `suggestCable` (and optionally in `suggestCableSizes` when checking whether a motor needs upsizing).

Fixed: `suggestCable` and `suggestCableSizes` (`src/calc/voltageDrop.ts`) now also enforce `r.startPct <= motorStartVdLimit()` when `r.startPct` is present, and `suggestCable` skips cable sizes without data for the feeder's family.

## 3. Negative length on a busduct bypasses `cableLengthM()` (minor) — Fixed

`vdRow` (`src/calc/voltageDrop.ts:89`) and `incomerBasis` (`src/calc/electrical.ts:135`) use `bd ? f.lengthM : cableLengthM(f.lengthM)`, skipping the negative-length guard for busduct feeders, whereas `vdPctFor` (`src/calc/electrical.ts:195`) always calls `cableLengthM(lengthM)`.

Example: busduct (`rMohmPerM: 0.05, xMohmPerM: 0.03, ratingA: 800`), `500 A`, `400 V` 3-phase, `PF = 0.85`, `lengthM = -20 m`:

| | Today | Expected |
|---|---|---|
| `vdRow` (`vdPct`, `status`) | `-0.29 %`, `'ok'` | `NaN`, `'bad'` |
| `voltageDropPct` (incomer busduct) | `-0.29 %` | `NaN` |
| `voltageDropPct` (non-incomer busduct) | `NaN` | `NaN` |

Proposed fix: apply `cableLengthM(f.lengthM)` to busduct feeders as well in `vdRow` and `incomerBasis`, so all three paths agree and reject negative/non-finite lengths with `NaN` and `'bad'`.

Fixed: `incomerBasis` (`src/calc/electrical.ts`) and `vdRow` (`src/calc/voltageDrop.ts`) now always apply `cableLengthM()` to busduct lengths too, returning `NaN` and status `'bad'` for negative or non-finite lengths.

## 4. Unguarded negative or out-of-range inputs (`loadKw`, `powerFactor`, `voltageV`, `ib`) (minor) — Fixed

Forms restrict these values, but imported Excel files and the headless CLI can pass them directly:

| Input | Today | Expected |
|---|---|---|
| `loadKw = -50 kW` (`50 mm²`, `50 m`, `400 V`, `PF = 0.85`) | `vdRow` / `voltageDropPct` give `-0.80 %`, `status = 'ok'` | `0 %` or `NaN` / `'bad'` |
| `powerFactor = -0.8` (`50 kW`, `240 mm²`, `100 m`, `400 V`) | `ib = -90.21 A`, `z = R(-0.8) + X(+0.6)` → bogus `+0.12 %` (vs `0.45 %` at `+0.8`), `status = 'ok'` | `NaN` / `'bad'` |
| `powerFactor = 1.5` | `ib` understated by 1/3, `mvPerAm` overstated by 1.5×, `status = 'ok'` | `NaN` / `'bad'` |
| `project.voltageV = -400 V` | `ib < 0`, `vdV < 0`, `vdV / (-400)` gives positive `vdPct`, `status = 'ok'` | `NaN` / `'bad'` |
| `selectCable(-100, ...)` / `cosPhi = -0.8` / `systemVoltageV = -415` | negative `vdPct <= vdBudgetPct` → returns `1.5 mm²` / `25 mm²` | `null` |

Proposed fix: guard `vdPctFor`, `designCurrentA`, `vdRow`, `boardVoltageV`, and `selectCableRuns` so `voltageV <= 0`, `powerFactor <= 0` or `powerFactor > 1`, and negative `loadKw`/`ib` return `NaN` (with `status: 'bad'`) in VD calculations and `null` in cable selection.

Fixed: guarded `designCurrentA`, `incomerBasis`, `vdPctFor`, `selectCableRuns` (`src/calc/electrical.ts`) and `vdRow` (`src/calc/voltageDrop.ts`) so finite negative `loadKw`/`demandFactor`/`kvar` count as `+0` (non-finite stays `NaN` / `'bad'`), `powerFactor <= 0` / `> 1` / non-finite and `voltageV <= 0` / non-finite return `NaN` and `'bad'`, and `selectCable` / `selectCableRuns` return `null` for negative or non-finite `ib`, invalid `cosPhi`, or non-positive/non-finite `systemVoltageV`.

## Decision needed

- Fix 1 (engineering — changes cable sizing recommendations for aluminium non-incomer feeders): yes or no?
- Fix 2 (minor — changes `suggestCable` on motors failing starting drop): yes or no?
- Fix 3 and 4 (minor input guards): confirm "go ahead".
