import { describe, expect, it } from 'vitest';
import {
  buswayVdPct,
  cableImpedance,
  designCurrentA,
  evaluateFeeder,
  faultCurrentKA,
  feederStartVdPct,
  feederVdPctAt,
  generatorKg,
  generatorMinSource,
  impedanceToBoard,
  izEvaluator,
  levelKaText,
  localSources,
  resistanceFactor,
  rOperatingOhmPerKm,
  sourceRatingHint,
  selectCable,
  selectCableRuns,
  sourceAssumed,
  standbyMinSource,
  supplySourceLevel,
  supplyVdUsedPct,
  supplyVoltageDropPct,
  transformerImpedance,
  upstreamVoltageDropPct,
  vdEvaluator,
  voltageDropPct,
  zMagnitude
} from './electrical';
import { ALUMINIUM_ALPHA, COPPER_ALPHA } from './cableFamily';
import { suggestCable } from './voltageDrop';
import { runCalculations } from './runs';
import { sampleProject } from '../data/sampleProject';
import type { Feeder, Project } from '../types';

const SQRT3 = Math.sqrt(3);

function project(feeders: Feeder[], extraBoards: Project['boards'] = []): Project {
  return {
    name: 'Test',
    voltageV: 415,
    frequencyHz: 50,
    ambientC: 45,
    vdLimitPct: 4,
    boards: [{ id: 'MDB', name: 'Main', sourceKva: 1000, sourceImpedancePct: 5 }, ...extraBoards],
    feeders,
    updatedAt: ''
  };
}

function feeder(over: Partial<Feeder>): Feeder {
  return {
    id: 'F1', boardId: 'MDB', name: 'Feeder', loadKw: 50, demandFactor: 1, powerFactor: 0.85,
    lengthM: 50, cableCsaMm2: 50, cores: 4, breakerRatingA: 100, breakerIcuKa: 50, ...over
  };
}

// Load (kW) that draws exactly `amps` on a balanced 415 V circuit.
const kwFor = (amps: number, pf: number) => (SQRT3 * 415 * amps * pf) / 1000;

describe('design current', () => {
  it('matches P / (√3 · U · cosφ)', () => {
    const p = project([]);
    // 100 kW, pf 0.85, 415 V → 163.7 A
    expect(designCurrentA(feeder({ loadKw: 100 }), p)).toBeCloseTo(163.68, 1);
  });

  it('incomer takes the downstream board demand, ignoring its own loadKw', () => {
    const incomer = feeder({ id: 'INC', loadKw: 999, feedsBoardId: 'SMDB' });
    const load = feeder({ id: 'L', boardId: 'SMDB', loadKw: 80, demandFactor: 0.5 });
    const p = project([incomer, load], [{ id: 'SMDB', name: 'Sub', upstreamId: 'MDB' }]);
    expect(designCurrentA(incomer, p)).toBeCloseTo((40 * 1000) / (SQRT3 * 415 * 0.85), 6);
  });
});

describe('transformer and fault level', () => {
  it('1000 kVA, 5% at 415 V → |Z| = 8.61 mΩ, Ik″ = 1.05 × 27.82 ≈ 29.22 kA (c max = 1.05)', () => {
    const z = transformerImpedance(1000, 5, 415);
    expect(zMagnitude(z)).toBeCloseTo(0.00861125, 8);
    expect(z.x / z.r).toBeCloseTo(5, 9);
    expect(faultCurrentKA(z, 415)).toBeCloseTo(29.22, 2);
    expect(faultCurrentKA(z, 415, 1)).toBeCloseTo(27.82, 2); // c = 1
  });

  it('adds cable impedance to the transformer as R+jX phasors', () => {
    const incomer = feeder({ id: 'INC', feedsBoardId: 'SMDB', cableCsaMm2: 95, lengthM: 60 });
    const p = project([incomer], [{ id: 'SMDB', name: 'Sub', upstreamId: 'MDB' }]);
    const zt = transformerImpedance(1000, 5, 415);
    const zc = cableImpedance(95, 60);
    const z = impedanceToBoard(p, 'SMDB');
    expect(z.r).toBeCloseTo(zt.r + zc.r, 12);
    expect(z.x).toBeCloseTo(zt.x + zc.x, 12);
    // Phasor sum is never larger than the old scalar sum.
    expect(zMagnitude(z)).toBeLessThan(zMagnitude(zt) + zMagnitude(zc));
  });

  it('checks breaker Icu against the fault at its own busbar, not the cable end', () => {
    // 25 kA breaker on a long feeder: fault at the cable end is well below
    // 25 kA, but the busbar sees ~29.2 kA, so the breaker is underrated.
    const f = feeder({ lengthM: 150, breakerIcuKa: 25 });
    const r = evaluateFeeder(project([f]), f);
    expect(r.breakerFaultKA).toBeCloseTo(29.22, 1);
    expect(r.endFaultKA).toBeLessThan(25);
    expect(r.icuStatus).toBe('bad');
    expect(r.status).toBe('bad');
  });

  it('treats an ideal zero-impedance source as an unbounded fault level', () => {
    // Ik″ = c × U / (√3 × |Z|); as |Z| → 0, Ik″ → ∞.
    expect(faultCurrentKA({ r: 0, x: 0 }, 415)).toBe(Infinity);
  });
});

describe('single-phase end fault', () => {
  it('flows through phase + neutral (2 × cable Z)', () => {
    // 2.5 mm², 25 m, maximum fault: cable R at 20 °C = 7.41 × 0.025 = 0.18525 Ω, X = 0.0025 Ω per conductor.
    const f = feeder({ loadKw: 3, cores: 2, cableCsaMm2: 2.5, lengthM: 25, breakerRatingA: 20, breakerIcuKa: 10 });
    const zt = transformerImpedance(1000, 5, 415);
    const z = { r: zt.r + 2 * 0.18525, x: zt.x + 2 * 0.0025 };
    const expected = (1.05 * 415) / SQRT3 / zMagnitude(z) / 1000; // ≈ 0.68 kA
    expect(evaluateFeeder(project([f]), f).endFaultKA).toBeCloseTo(expected, 3);
  });
});

describe('voltage drop', () => {
  it('3-phase: √3 · I · L · (R cosφ + X sinφ)', () => {
    // 100 A at unity pf over 100 m of 50 mm²: R = 0.387 × 1.2 = 0.4644 Ω/km
    // → 8.044 V → 1.938 % of 415 V.
    const f = feeder({ loadKw: kwFor(100, 1), powerFactor: 1, lengthM: 100, cableCsaMm2: 50 });
    expect(voltageDropPct(f, project([f]))).toBeCloseTo(1.938, 3);
  });

  it('single-phase (2-core): current on U0, 2·I·Z loop drop against U0', () => {
    // 3 kW at unity pf on 239.6 V → 12.52 A; over 25 m of 2.5 mm²
    // (R = 7.41 × 1.2 = 8.892 Ω/km): 2 × 12.52 × 0.025 × 8.892 = 5.567 V
    // → 2.323 % of 239.6 V.
    const f = feeder({ loadKw: 3, powerFactor: 1, cores: 2, cableCsaMm2: 2.5, lengthM: 25 });
    const p = project([f]);
    expect(designCurrentA(f, p)).toBeCloseTo(3000 / (415 / SQRT3), 9);
    expect(voltageDropPct(f, p)).toBeCloseTo(2.323, 3);
  });

  it('adds the incomer drop to feeders on a sub-board', () => {
    const incomer = feeder({ id: 'INC', feedsBoardId: 'SMDB', cableCsaMm2: 70, lengthM: 80 });
    const final = feeder({ id: 'FIN', boardId: 'SMDB', loadKw: 60, cableCsaMm2: 25, lengthM: 40, breakerRatingA: 100 });
    const onMain = feeder({ id: 'MAIN', loadKw: 20, cableCsaMm2: 16, breakerRatingA: 63 });
    const p = project([incomer, final, onMain], [{ id: 'SMDB', name: 'Sub', upstreamId: 'MDB' }]);

    expect(upstreamVoltageDropPct(p, 'MDB')).toBe(0);
    expect(upstreamVoltageDropPct(p, 'SMDB')).toBeCloseTo(voltageDropPct(incomer, p), 12);

    const r = evaluateFeeder(p, final);
    expect(r.vdUpstreamPct).toBeGreaterThan(0);
    expect(r.vdTotalPct).toBeCloseTo(voltageDropPct(incomer, p) + voltageDropPct(final, p), 12);
    expect(evaluateFeeder(p, onMain).vdUpstreamPct).toBe(0);
  });

  it('fails a feeder whose own drop is fine but total drop exceeds the limit', () => {
    const incomer = feeder({ id: 'INC', feedsBoardId: 'SMDB', cableCsaMm2: 35, lengthM: 200, breakerRatingA: 125 });
    const final = feeder({ id: 'FIN', boardId: 'SMDB', loadKw: 55, cableCsaMm2: 35, lengthM: 90, breakerRatingA: 125 });
    const p = project([incomer, final], [{ id: 'SMDB', name: 'Sub', upstreamId: 'MDB' }]);
    const r = evaluateFeeder(p, final);
    expect(r.vdPct).toBeLessThan(p.vdLimitPct);
    expect(r.vdTotalPct).toBeGreaterThan(p.vdLimitPct);
    expect(r.vdStatus).toBe('bad');
  });
});

describe('overload protection Ib ≤ In ≤ Iz', () => {
  it('fails when the breaker is larger than the cable rating, even at light load', () => {
    // 50 mm² at 45 °C: Iz = 200 × 0.87 = 174 A < 250 A breaker.
    const f = feeder({ loadKw: 20, cableCsaMm2: 50, breakerRatingA: 250 });
    const r = evaluateFeeder(project([f]), f);
    expect(r.ampacity).toBeCloseTo(174, 6);
    expect(r.ampacityStatus).toBe('ok'); // Iz ≥ Ib on its own passes...
    expect(r.protectionStatus).toBe('bad'); // ...but the cable isn't protected
    expect(r.status).toBe('bad');
  });

  it('passes a correctly coordinated circuit', () => {
    const f = feeder({ loadKw: 50, cableCsaMm2: 50, breakerRatingA: 125, lengthM: 30 });
    const r = evaluateFeeder(project([f]), f);
    expect(r.protectionStatus).toBe('ok');
    expect(r.status).toBe('ok');
  });
});

describe('cable selection', () => {
  it('sizes for the breaker rating, not just the design current', () => {
    expect(selectCable(50, 10, 415, 4, 0.85, 45, 4)).toBe(6); // Iz 60 × 0.87 = 52.2 A ≥ 50 A
    expect(selectCable(50, 10, 415, 4, 0.85, 45, 4, 160)).toBe(50); // needs Iz ≥ 160 A → 174 A
  });

  it('picks a larger cable when less voltage-drop budget is left', () => {
    const full = selectCable(100, 120, 415, 4, 0.85, 45, 4)!;
    const tight = selectCable(100, 120, 415, 4, 0.85, 45, 1.5)!;
    expect(tight).toBeGreaterThan(full);
  });

  it('returns null when nothing fits', () => {
    expect(selectCable(500, 2000, 415, 4, 0.85, 45, 4)).toBeNull();
  });

  it('selects the first cable that satisfies both Iz and voltage drop', () => {
    // At 45 °C: Iz(35) = 168 × 0.87 = 146.16 A, but ΔV(35) = √3 × 100 × 0.1 × (0.524 × 1.2) / 415 = 2.62 %;
    // 50 mm² gives ΔV = √3 × 100 × 0.1 × (0.387 × 1.2) / 415 = 1.94 %, so it is the first size within 2 %.
    expect(selectCable(100, 100, 415, 4, 1, 45, 2, 100)).toBe(50);
  });
});

describe('voltage-drop cable suggestion', () => {
  it('returns the hand-checked first larger cable within the total limit', () => {
    const f = feeder({ loadKw: kwFor(100, 1), powerFactor: 1, lengthM: 100, cableCsaMm2: 25 });
    const p = { ...project([f]), vdLimitPct: 2 };
    const result = suggestCable(p, f)!;
    // 35 mm² gives 2.62 %; 50 mm² gives √3 × 100 A × 0.1 km × 0.4644 Ω/km / 415 V × 100 = 1.94 %.
    expect(result.csaMm2).toBe(50);
    expect(result.totalPct).toBeCloseTo(1.938, 3);
  });
});

describe('assumed source (no transformer data and no supply fault level)', () => {
  const feeder = (over: Partial<Feeder> = {}): Feeder => ({ id: 'F', boardId: 'MDB', name: 'F', loadKw: 20, demandFactor: 1, powerFactor: 0.9, lengthM: 30, cableCsaMm2: 35, cores: 4, breakerRatingA: 63, breakerIcuKa: 36, ...over });
  const assumed = (b: Project['boards'][number], fs: Feeder[] = [feeder()]): Project => ({ ...project(fs), boards: [b] });

  it('sourceAssumed: only a root with neither a transformer nor a fault level, walked from below', () => {
    expect(sourceAssumed(assumed({ id: 'MDB', name: 'M' }), 'MDB')).toBe(true);
    expect(sourceAssumed(assumed({ id: 'MDB', name: 'M', sourceKva: 1000 }), 'MDB')).toBe(true); // no impedance
    expect(sourceAssumed(assumed({ id: 'MDB', name: 'M', supply: { faultKa: 25 } }), 'MDB')).toBe(false);
    expect(sourceAssumed(assumed({ id: 'MDB', name: 'M', sourceKva: 1000, sourceImpedancePct: 5 }), 'MDB')).toBe(false);
    const below = { ...assumed({ id: 'MDB', name: 'M' }), boards: [{ id: 'MDB', name: 'M' }, { id: 'SUB', name: 'S', upstreamId: 'MDB' }] };
    expect(sourceAssumed(below, 'SUB')).toBe(true);
    expect(sourceAssumed({ ...below, boards: [{ id: 'MDB', name: 'M', supply: { faultKa: 25 } }, below.boards[1]] }, 'SUB')).toBe(false);
    expect(sourceAssumed(below, 'NOPE')).toBe(true);
    expect(sourceAssumed({ ...below, boards: [{ id: 'A', name: 'A', upstreamId: 'B' }, { id: 'B', name: 'B', upstreamId: 'A' }] }, 'A')).toBe(true);
  });
  it('icuStatus is warn (not verified) with faultAssumed, even when Icu is far below the placeholder fault', () => {
    const r = evaluateFeeder(assumed({ id: 'MDB', name: 'M' }, [feeder({ breakerIcuKa: 6 })]), feeder({ breakerIcuKa: 6 }));
    expect(r.breakerFaultKA).toBeGreaterThan(20); // placeholder 25.2 kA
    expect(r.icuStatus).toBe('warn');
    expect(r.faultAssumed).toBe(true);
    expect(r.status).not.toBe('ok');
  });
  it('a transformer or a supply fault level: same statuses as before and no faultAssumed key', () => {
    for (const b of [{ id: 'MDB', name: 'M', sourceKva: 1000, sourceImpedancePct: 5 }, { id: 'MDB', name: 'M', supply: { faultKa: 10 } }]) {
      const ok = evaluateFeeder(assumed(b), feeder());
      expect(ok.icuStatus).toBe('ok');
      expect('faultAssumed' in ok).toBe(false);
      const weak = feeder({ breakerIcuKa: 6 });
      expect(evaluateFeeder(assumed(b, [weak]), weak).icuStatus).toBe('bad');
    }
  });
  it('a supply fault level that is not above zero is no fault level: assumed, placeholder impedance', () => {
    const neg = assumed({ id: 'MDB', name: 'M', supply: { faultKa: -5 } });
    expect(sourceAssumed(neg, 'MDB')).toBe(true);
    expect(evaluateFeeder(neg, feeder()).breakerFaultKA).toBeCloseTo(evaluateFeeder(assumed({ id: 'MDB', name: 'M' }), feeder()).breakerFaultKA, 6);
  });
});

describe('the printed level', () => {
  it('two decimals below 1 kA, else one', () => {
    expect([0.167, 0.5, 0.999, 1, 2.43, 25.16].map(levelKaText)).toEqual(['0.17', '0.50', '1.00', '1.0', '2.4', '25.2']);
  });
  it('the hint tail only for a kind that takes a rating, not fed from a board outside', () => {
    const b = (supply: NonNullable<Project['boards'][number]['supply']>) => ({ id: 'M', name: 'M', supply });
    expect(sourceRatingHint(b({ kind: 'generator' }))).toBe(', or the source rating');
    expect(sourceRatingHint(b({ kind: 'battery' }))).toBe(', or the source rating');
    expect(sourceRatingHint(b({ kind: 'utility' }))).toBe('');
    expect(sourceRatingHint(b({ kind: 'generator', fedBy: 'board' }))).toBe('');
  });
});

describe('values given from upstream (first board on an LV supply)', () => {
  // 415 V, Ik 12 kA with X/R 3 at the supply point, 1.6 % already used there, incoming cable 4C × 16 mm² copper, 25 m
  // (R20 1.15, X 0.085 Ω/km; operating R 1.2 × 1.15 = 1.38 Ω/km), a 24 kW load at PF 0.9 on the board (Ib 37.1 A).
  const given = { faultKa: 12, ratingA: 63, xr: 3, vdUsedPct: 1.6, incomer: { cableCsaMm2: 16, lengthM: 25 } };
  const load = (over: Partial<Feeder> = {}): Feeder => ({ id: 'F', boardId: 'MDB', name: 'F', loadKw: 24, demandFactor: 1, powerFactor: 0.9, lengthM: 20, cableCsaMm2: 10, cores: 4, breakerRatingA: 40, breakerIcuKa: 36, ...over });
  const lv = (supply: NonNullable<Project['boards'][number]['supply']>, f = load()): Project => ({ ...project([f]), boards: [{ id: 'MDB', name: 'M', supply }] });

  it('B1 fault level: supply impedance with its X/R plus the incoming cable', () => {
    // Zs = 1.05 × 415 ÷ (√3 × 12 kA) = 0.020965 Ω; X/R 3: R 0.006630, X 0.019888. Cable at 20 °C: R 1.15 × 0.025 = 0.02875, X 0.085 × 0.025 = 0.002125.
    // Sum R 0.035380, X 0.022013: |Z| = 0.041670 Ω, Ik = 1.05 × 415 ÷ (√3 × 0.041670) = 6.04 kA.
    const z = impedanceToBoard(lv(given), 'MDB');
    expect(z.r).toBeCloseTo(0.03538, 5);
    expect(z.x).toBeCloseTo(0.022013, 5);
    expect(faultCurrentKA(z, 415)).toBeCloseTo(6.04, 2);
    expect(evaluateFeeder(lv(given), load()).breakerFaultKA).toBeCloseTo(6.04, 2);
    // Only the X/R: same |Z| and R + jX split as the supply alone with X/R 3: 12 kA at the busbar.
    expect(faultCurrentKA(impedanceToBoard(lv({ faultKa: 12, xr: 3 }), 'MDB'), 415)).toBeCloseTo(12, 6);
    // No fault level given: the placeholder source (0.01 Ω reactive, still assumed) stands at the supply point and the
    // incoming cable is added to it. R 0.02875, X 0.01 + 0.002125 = 0.012125: |Z| = 0.031202 Ω,
    // Ik = 1.05 × 415 ÷ (√3 × 0.031202) = 8.06 kA at the busbar (25.16 kA without the cable).
    const assumed = lv({ incomer: { cableCsaMm2: 16, lengthM: 25 } });
    expect(sourceAssumed(assumed, 'MDB')).toBe(true);
    expect(impedanceToBoard(assumed, 'MDB').r).toBeCloseTo(0.02875, 6);
    expect(impedanceToBoard(assumed, 'MDB').x).toBeCloseTo(0.012125, 6);
    expect(evaluateFeeder(assumed, load()).breakerFaultKA).toBeCloseTo(8.06, 2);
    // Parallel runs halve the cable: R 0.014375, X 0.01 + 0.0010625.
    expect(impedanceToBoard(lv({ incomer: { cableCsaMm2: 16, lengthM: 25, parallel: 2 } }), 'MDB').r).toBeCloseTo(0.014375, 6);
  });

  it('B2 voltage drop: the drop used upstream plus the incoming cable, added to every circuit', () => {
    // Incoming cable: √3 × 37.1 A × 0.025 km × (1.38 × 0.9 + 0.085 × 0.4359) ÷ 415 V = 0.495 %; busbar 1.6 + 0.495 = 2.095 %.
    // The 10 mm² circuit, 20 m: √3 × 37.1 × 0.020 × (2.196 × 0.9 + 0.09 × 0.4359) ÷ 415 = 0.624 %; total 2.719 %.
    const p = lv(given);
    expect(upstreamVoltageDropPct(p, 'MDB')).toBeCloseTo(2.095, 3);
    const r = evaluateFeeder(p, load());
    expect(r.vdUpstreamPct).toBeCloseTo(2.095, 3);
    expect(r.vdPct).toBeCloseTo(0.624, 3);
    expect(r.vdTotalPct).toBeCloseTo(2.719, 3);
    expect(upstreamVoltageDropPct(lv({ faultKa: 12, vdUsedPct: 1.6 }), 'MDB')).toBe(1.6); // the given drop alone
    expect(upstreamVoltageDropPct(lv({ faultKa: 12, vdUsedPct: -1 }), 'MDB')).toBe(0); // never a credit
    // The sub-boards below add their own incomers to the busbar's drop (here 10 kW only is on the supply's cable).
    const sub: Project = { ...p, boards: [...p.boards, { id: 'SUB', name: 'S', upstreamId: 'MDB' }], feeders: [{ ...load({ id: 'INC', feedsBoardId: 'SUB', lengthM: 10, cableCsaMm2: 16 }) }, load({ id: 'L2', boardId: 'SUB', loadKw: 10 })] };
    expect(upstreamVoltageDropPct(sub, 'SUB')).toBeCloseTo(upstreamVoltageDropPct(sub, 'MDB') + voltageDropPct(sub.feeders[0], sub), 9);
    expect(upstreamVoltageDropPct(sub, 'MDB')).toBeGreaterThan(1.6 + 0.2); // 1.6 % used + the cable's own drop at 10 kW (about 0.21 %)
  });

  it('a project that gives none of these values, and a transformer board, are unchanged', () => {
    const plain = lv({ faultKa: 12, ratingA: 63 });
    expect(upstreamVoltageDropPct(plain, 'MDB')).toBe(0);
    // Pinned to the step A figures, not to the new code: no upstream drop, 12 kA at the busbar, and no keys the result did not have.
    const r = evaluateFeeder(plain, load());
    expect(r.vdUpstreamPct).toBe(0);
    expect(r.vdTotalPct).toBe(r.vdPct);
    expect(r.vdPct).toBeCloseTo(0.624, 3);
    expect(r.breakerFaultKA).toBeCloseTo(12, 6);
    expect(Object.keys(r).sort()).toEqual(['ampacity', 'ampacityStatus', 'breakerFaultKA', 'endFaultKA', 'feeder', 'ib', 'icuStatus', 'limits', 'loadingPct', 'protectionStatus', 'rating', 'status', 'tray', 'vdPct', 'vdStatus', 'vdTotalPct', 'vdUpstreamPct']);
    expect(evaluateFeeder({ ...plain, boards: [{ id: 'MDB', name: 'M', supply: { faultKa: 12, ratingA: 63, fedBy: undefined } }] }, load())).toEqual(r);
    expect(faultCurrentKA(impedanceToBoard(plain, 'MDB'), 415)).toBeCloseTo(12, 6); // default X/R: |Z| is the stated level
    // With a transformer, the supply block and all its given values are ignored, as before.
    const tx: Project = { ...project([load()]), boards: [{ id: 'MDB', name: 'M', sourceKva: 1000, sourceImpedancePct: 5, supply: given }] };
    expect(evaluateFeeder(tx, load())).toEqual(evaluateFeeder(project([load()]), load()));
    expect(upstreamVoltageDropPct(tx, 'MDB')).toBe(0);
  });
});

describe('a source with its rating typed (first board on an LV supply, no fault level)', () => {
  const load = (): Feeder => ({ id: 'F', boardId: 'MDB', name: 'F', loadKw: 24, demandFactor: 1, powerFactor: 0.9, lengthM: 20, cableCsaMm2: 10, cores: 4, breakerRatingA: 40, breakerIcuKa: 36 });
  const lv = (supply: NonNullable<Project['boards'][number]['supply']>): Project => ({ ...project([load()]), boards: [{ id: 'MDB', name: 'M', supply }] });
  const ik = (p: Project) => faultCurrentKA(impedanceToBoard(p, 'MDB'), 415);
  const level = (p: Project) => supplySourceLevel(p, p.boards[0]);
  // 415 V: 250 kVA gives I = 250 000 ÷ (√3 × 415) = 347.8 A; 100 kVA gives 139.1 A.

  it('a generator: Ik″ = 1.05 × I ÷ (KG × x″d), from 250 kVA and the default X″d 15 %', () => {
    // 1.05 × 347.8 ÷ 0.15 = 2434 A without KG. KG = 1.05 ÷ (1 + 0.15 × 0.6) = 0.96330, so Z = 0.96330 × 415² × 0.15 ÷ 250 000 = 0.099543 Ω;
    // Ik = 1.05 × 415 ÷ (√3 × 0.099543) = 2.53 kA (2434 ÷ 0.96330).
    const p = lv({ kind: 'generator', ratedKva: 250 });
    expect(ik(p)).toBeCloseTo(2.53, 2);
    expect(zMagnitude(level(p).z)).toBeCloseTo(0.099543, 6);
    expect(level(p)).toMatchObject({ basis: 'calculated', text: '250 kVA · X″d 15 %' });
    expect(level(p).ka).toBeCloseTo(2.53, 2);
    expect(evaluateFeeder(p, load()).breakerFaultKA).toBeCloseTo(2.53, 2);
    // The default X/R of a generator is 10 (KG scales R and X alike, so the ratio stays).

    expect(level(p).z.x / level(p).z.r).toBeCloseTo(10, 6);
  });
  it('a typed X″d and a typed X/R: X″d 20 % gives KG 1.05 ÷ 1.12 = 0.9375 and 1.05 × 347.8 ÷ 0.20 ÷ 0.9375 = 1.95 kA; X/R changes the split, not the level', () => {
    expect(ik(lv({ kind: 'generator', ratedKva: 250, xdPct: 20 }))).toBeCloseTo(1.95, 2);
    expect(level(lv({ kind: 'generator', ratedKva: 250, xdPct: 20 })).text).toBe('250 kVA · X″d 20 %');
    const p = lv({ kind: 'generator', ratedKva: 250, xr: 5 });
    expect(ik(p)).toBeCloseTo(2.53, 2);
    expect(level(p).z.x / level(p).z.r).toBeCloseTo(5, 6);
  });
  it('an incoming cable is added to a calculated source, so the board sees less', () => {
    // 16 mm² × 25 m at 20 °C: R 0.02875, X 0.002125 Ω. Source (X/R 10, KG 0.96330): R 0.009905, X 0.099050. Sum R 0.038655, X 0.101175:
    // |Z| = 0.10831 Ω, Ik = 1.05 × 415 ÷ (√3 × 0.10831) = 2.32 kA.
    const p = lv({ kind: 'generator', ratedKva: 250, incomer: { cableCsaMm2: 16, lengthM: 25 } });
    expect(ik(p)).toBeCloseTo(2.32, 2);
    expect(ik(p)).toBeLessThan(ik(lv({ kind: 'generator', ratedKva: 250 })));
  });
  it('wind: a generator without a fault multiple, an inverter with one', () => {
    expect(ik(lv({ kind: 'wind', ratedKva: 250 }))).toBeCloseTo(2.43, 2);
    // 100 kVA, k 1.5: 1.5 × 139.1 A = 208.7 A.
    const p = lv({ kind: 'wind', ratedKva: 100, faultMultiple: 1.5 });
    expect(ik(p)).toBeCloseTo(0.209, 3);
    expect(level(p).text).toBe('100 kVA · 1.5 × rated');
  });
  it('KG = c max ÷ (1 + x″d sin φ) with cos φ 0.8: 1.05 ÷ 1.09 on LV, 1.1 ÷ 1.09 above 1 kV', () => {
    expect(generatorKg(15, 400)).toBeCloseTo(1.05 / 1.09, 9);
    expect(generatorKg(15, 11000)).toBeCloseTo(1.1 / 1.09, 9);
  });
  it('the supply generator level is the level without KG divided by KG; wind is unchanged', () => {
    const kg = 1.05 / 1.09;
    expect(level(lv({ kind: 'generator', ratedKva: 250 })).ka * kg).toBeCloseTo(level(lv({ kind: 'wind', ratedKva: 250 })).ka, 9);
  });
  it('a typed ra: R = ra × Zb × KG, X = x″d × Zb × KG (the X/R is no longer used)', () => {
    const zb = (415 * 415) / 250000, kg = 1.05 / 1.09;
    const z = level(lv({ kind: 'generator', ratedKva: 250, raPct: 1, xr: 3 })).z;
    expect(z.r).toBeCloseTo(0.01 * zb * kg, 9);
    expect(z.x).toBeCloseTo(0.15 * zb * kg, 9);
    // wind on its X″d takes ra but no KG
    expect(level(lv({ kind: 'wind', ratedKva: 250, raPct: 1 })).z.r).toBeCloseTo(0.01 * zb, 9);
  });
  it('minimum case: no KG; ra gives R = ra × Zb with X = Zb ÷ k (sustained) or x′d × Zb', () => {
    const zb = (415 * 415) / 250000;
    const sus = generatorMinSource(project([load()]), { id: 'MDB', name: 'M', supply: { kind: 'generator', ratedKva: 250, raPct: 1, sustainedMultiple: 3 } })!.z;
    expect(sus.r).toBeCloseTo(0.01 * zb, 9);
    expect(sus.x).toBeCloseTo(zb / 3, 9);
    const tr = generatorMinSource(project([load()]), { id: 'MDB', name: 'M', supply: { kind: 'generator', ratedKva: 250, raPct: 1, xdTransientPct: 30 } })!.z;
    expect(tr.r).toBeCloseTo(0.01 * zb, 9);
    expect(tr.x).toBeCloseTo(0.3 * zb, 9);
    // without ra: the X/R split of |Z| as before
    const plain = generatorMinSource(project([load()]), { id: 'MDB', name: 'M', supply: { kind: 'generator', ratedKva: 250, xdTransientPct: 30 } })!.z;
    expect(zMagnitude(plain)).toBeCloseTo(0.3 * zb, 9);
    expect(plain.x / plain.r).toBeCloseTo(10, 9);
    const sb = standbyMinSource(project([load()]), { id: 'MDB', name: 'M', standby: { kva: 250, raPct: 1 } })!.z;
    expect(sb.r).toBeCloseTo(0.01 * zb, 9);
    expect(sb.x).toBeCloseTo(0.25 * zb, 9);
  });
  it('a standby set in parallel counts with KG (and ra when typed)', () => {
    const b = { id: 'MDB', name: 'M', standby: { kva: 250, parallel: true, raPct: 1 } };
    const zb = (415 * 415) / 250000, kg = 1.05 / 1.09;
    const src = localSources(project([load()]), b)[0];
    expect(src.z.r).toBeCloseTo(0.01 * zb * kg, 9);
    expect(src.z.x).toBeCloseTo(0.15 * zb * kg, 9);
    expect(zMagnitude(localSources(project([load()]), { ...b, standby: { kva: 250, parallel: true } })[0].z)).toBeCloseTo(0.15 * zb * kg, 9);
  });
  it('solar PV and battery: Ik = k × I_rated with no voltage factor (100 kVA, k 1.2 gives 1.2 × 139.1 = 166.9 A)', () => {
    for (const kind of ['pv', 'battery'] as const) {
      const p = lv({ kind, ratedKva: 100 });
      expect(level(p).ka).toBeCloseTo(0.1669, 4);
      expect(ik(p)).toBeCloseTo(0.1669, 4); // |Z| = 1.05 × 415 ÷ (√3 × 166.9) = 1.5075 Ω gives it back through the same formula
      expect(level(p).z.x).toBe(0);
      expect(level(p).text).toBe('100 kVA · 1.2 × rated');
    }
    expect(ik(lv({ kind: 'pv', ratedKva: 100, faultMultiple: 1.5 }))).toBeCloseTo(0.2087, 4); // 1.5 × 139.1 A
  });
  it('a typed fault level wins over the rating; utility, other and a source without a rating stay assumed', () => {
    const typed = lv({ kind: 'generator', ratedKva: 250, faultKa: 12 });
    expect(level(typed)).toMatchObject({ basis: 'given', ka: 12 });
    expect(ik(typed)).toBeCloseTo(12, 6);
    for (const supply of [{ kind: 'utility' as const, ratedKva: 250 }, { kind: 'other' as const, ratedKva: 250 }, { ratedKva: 250 }, { kind: 'generator' as const }, { kind: 'pv' as const, ratedKva: 0 }]) {
      const p = lv(supply);
      expect(level(p).basis).toBe('assumed');
      expect(sourceAssumed(p, 'MDB')).toBe(true);
      expect(impedanceToBoard(p, 'MDB')).toEqual({ r: 0, x: 0.01 });
    }
    // A board outside the project is the source: its own rating is not read.
    expect(level(lv({ kind: 'generator', ratedKva: 250, fedBy: 'board' })).basis).toBe('assumed');
  });
  it('a calculated source is not "assumed": checks run, and the result has no faultAssumed key', () => {
    const p = lv({ kind: 'generator', ratedKva: 250 });
    expect(sourceAssumed(p, 'MDB')).toBe(false);
    const r = evaluateFeeder(p, load());
    expect('faultAssumed' in r).toBe(false);
    // Icu 36 kA against 2.53 kA: ok, and a breaker of 2 kA is now a real failure.
    expect(r.icuStatus).toBe('ok');
    const weak = { ...load(), breakerIcuKa: 2 };
    expect(evaluateFeeder({ ...p, feeders: [weak] }, weak).icuStatus).toBe('bad');
  });
  it('a transformer board ignores the rating', () => {
    const tx: Project = { ...project([load()]), boards: [{ id: 'MDB', name: 'M', sourceKva: 1000, sourceImpedancePct: 5, supply: { kind: 'generator', ratedKva: 250 } }] };
    expect(evaluateFeeder(tx, load())).toEqual(evaluateFeeder(project([load()]), load()));
  });
  it('a project with none of the new values: the figures stay as before (pinned)', () => {
    // {} : the placeholder source alone, 0.01 Ω reactive: Ik = 1.05 × 415 ÷ (√3 × 0.01) = 25.16 kA.
    expect(impedanceToBoard(lv({}), 'MDB')).toEqual({ r: 0, x: 0.01 });
    expect(evaluateFeeder(lv({}), load()).breakerFaultKA).toBeCloseTo(25.16, 2);
    // A rating-less generator is the same placeholder.
    expect(evaluateFeeder(lv({ kind: 'generator' }), load()).breakerFaultKA).toBeCloseTo(25.16, 2);
    // A typed level with X/R 3 and the incoming cable: the "B1 fault level" figures, 6.04 kA at the busbar.
    const z = impedanceToBoard(lv({ faultKa: 12, xr: 3, incomer: { cableCsaMm2: 16, lengthM: 25 } }), 'MDB');
    expect(z.r).toBeCloseTo(0.03538, 5);
    expect(z.x).toBeCloseTo(0.022013, 5);
    expect(evaluateFeeder(lv({ faultKa: 12, xr: 3, incomer: { cableCsaMm2: 16, lengthM: 25 } }), load()).breakerFaultKA).toBeCloseTo(6.04, 2);
  });
  it('the sample project: key figures pinned (fault level at three boards, drop and Zs of two circuits)', () => {
    const run = runCalculations(sampleProject), res = (id: string) => run.results.find((r) => r.feeder.id === id)!, earth = (id: string) => run.earthing.find((r) => r.feeder.id === id)!;
    expect(res('INC-GF').breakerFaultKA).toBeCloseTo(29.3, 2); // MDB-1: 29.22 kA from the transformer plus 0.08 kA from the PV circuit (a current source)
    expect(res('GF-LTG').breakerFaultKA).toBeCloseTo(24.05, 2); // SMDB-GF (23.98 before the PV circuit counted)
    expect(res('FF-LTG').breakerFaultKA).toBeCloseTo(14.34, 2); // SMDB-FF (14.30 before the PV circuit counted)
    expect(res('GF-SKT').vdTotalPct).toBeCloseTo(2.33, 2);
    expect(earth('GF-SKT').zsOhm).toBeCloseTo(0.3958, 4);
    expect(res('FF-LTG').vdTotalPct).toBeCloseTo(2.57, 2);
    expect(earth('FF-LTG').zsOhm).toBeCloseTo(0.2991, 4);
  });
});

// Hand-calculated regression & edge-case tests for the VD engine in src/calc/electrical.ts:
// vdPctFor (via voltageDropPct / feederVdPctAt / selectCable / selectCableRuns), rOperatingOhmPerKm,
// resistanceFactor, vdEvaluator, upstream/supply drop helpers (lines 150-245), and VD budget checks (line 330).
// Cable data cited from source:
// - Copper multicore XLPE/SWA: REFERENCE_CABLE_TABLE in src/calc/cableTable.ts:62-79
// - Aluminium multicore XLPE: AL_R20_OHM_PER_KM in src/calc/cableFamily.ts:50-52 (X from REFERENCE_CABLE_TABLE)
// - Base voltage used by vdPctFor: 3-phase (cores >= 3) uses k = sqrt(3) against line-to-line U;
//   1-phase (cores === 2) uses k = 2 against line-to-neutral U0 = U / sqrt(3).
describe('voltage drop engine edge cases and hand-calculated regression', () => {
  const U = 400; // U0 = 400 / sqrt(3) = 230.9401 V
  const kw3 = (amps: number, pf: number, v = U) => (SQRT3 * v * amps * pf) / 1000;
  const kw1 = (amps: number, pf: number, v = U) => ((v / SQRT3) * amps * pf) / 1000;

  const mkProj = (feeders: Feeder[], boards: Project['boards'] = [{ id: 'MDB', name: 'Main', sourceKva: 1000, sourceImpedancePct: 5 }], over: Partial<Project> = {}): Project => ({
    name: 'VD Electrical', voltageV: U, frequencyHz: 50, ambientC: 30, vdLimitPct: 4, updatedAt: '',
    boards, feeders, ...over
  });

  it('rOperatingOhmPerKm, resistanceFactor and voltageDropPct: 20 °C / 70 °C / 90 °C / unset (1.2) for Cu and Al', () => {
    // Copper 50 mm² (R20 = 0.387, cableTable.ts:71, alpha = 0.00393):
    //   20 °C: factor 1.0000 -> R = 0.387 -> VD(100 A, 100 m, 400 V, PF 1) = 1.68 %
    //   70 °C: factor 1.1965 -> R = 0.463 -> 2.01 %; unset: factor 1.2000 -> R = 0.464 -> 2.01 %
    //   90 °C: factor 1.2751 -> R = 0.493 -> 2.14 %
    // Aluminium 50 mm² (AL_R20 = 0.641, cableFamily.ts:51, alpha = 0.00403):
    //   20 °C: factor 1.0000 -> R = 0.641 -> 2.78 %; 70 °C: factor 1.2015 -> R = 0.770 -> 3.33 %
    //   unset: factor 1.2000 -> R = 0.769 -> 3.33 %; 90 °C: factor 1.2821 -> R = 0.822 -> 3.56 %
    const alFam = { conductor: 'al' as const, insulation: 'xlpe' as const, form: 'multi' as const };
    const fCu = feeder({ cableCsaMm2: 50, loadKw: kw3(100, 1), powerFactor: 1, lengthM: 100 });
    const fAl = feeder({ cableCsaMm2: 50, loadKw: kw3(100, 1), powerFactor: 1, lengthM: 100, cableType: 'AL/XLPE/SWA/PVC' });

    for (const [t, cuF, alF, cuVd, alVd] of [
      [20, 1.0, 1.0, 1.68, 2.78],
      [70, 1.1965, 1.2015, 2.01, 3.33],
      [undefined, 1.2, 1.2, 2.01, 3.33],
      [90, 1.2751, 1.2821, 2.14, 3.56]
    ] as const) {
      expect(resistanceFactor(t, COPPER_ALPHA)).toBeCloseTo(cuF, 2);
      expect(resistanceFactor(t, ALUMINIUM_ALPHA)).toBeCloseTo(alF, 2);
      expect(rOperatingOhmPerKm(50, t)).toBeCloseTo(0.387 * cuF, 2);
      expect(rOperatingOhmPerKm(50, t, alFam)).toBeCloseTo(0.641 * alF, 2);
      expect(voltageDropPct(fCu, mkProj([fCu], undefined, { vdTempC: t }))).toBeCloseTo(cuVd, 2);
      expect(voltageDropPct(fAl, mkProj([fAl], undefined, { vdTempC: t, cableDataByType: true }))).toBeCloseTo(alVd, 2);
    }
  });

  it('voltageDropPct: length 0, current 0, PF 1 vs 0.5, small (1.5, 2.5 mm²) and large (240, 300 mm²) conductors', () => {
    const fLen0 = feeder({ lengthM: 0, loadKw: 20 });
    const fCur0 = feeder({ lengthM: 50, loadKw: 0 });
    expect(voltageDropPct(fLen0, mkProj([fLen0], undefined, { vdTempC: 20 }))).toBeCloseTo(0, 2);
    expect(voltageDropPct(fCur0, mkProj([fCur0], undefined, { vdTempC: 20 }))).toBeCloseTo(0, 2);

    // 1-phase (cores: 2, U0 = 230.94 V, k = 2):
    //   1.5 mm² (R20 = 12.1), 20 °C, 10 A, 20 m, PF 1 -> 2 * 10 * 0.02 * 12.1 / 230.94 * 100 = 2.10 %.
    //   2.5 mm² (R20 = 7.41, X = 0.1), 70 °C (R70 = 8.866), 3 kW (15.28 A), 30 m, PF 0.85 -> 3.01 %.
    const f15 = feeder({ cores: 2, cableCsaMm2: 1.5, loadKw: kw1(10, 1), powerFactor: 1, lengthM: 20 });
    const f25 = feeder({ cores: 2, cableCsaMm2: 2.5, loadKw: 3, powerFactor: 0.85, lengthM: 30 });
    expect(voltageDropPct(f15, mkProj([f15], undefined, { vdTempC: 20 }))).toBeCloseTo(2.1, 2);
    expect(voltageDropPct(f25, mkProj([f25], undefined, { vdTempC: 70 }))).toBeCloseTo(3.01, 2);

    // Large 3-phase conductors at 20 °C, 100 m, U = 400 V (X dominates at PF 0.5, sin = 0.8660):
    //   240 mm² (R20 = 0.0754, X = 0.07), 300 A: PF 1 -> 0.98 %, PF 0.5 -> 1.28 %.
    //   300 mm² (R20 = 0.0601, X = 0.07), 400 A: PF 1 -> 1.04 %, PF 0.5 -> 1.57 %.
    const f240_1 = feeder({ cableCsaMm2: 240, loadKw: kw3(300, 1), powerFactor: 1, lengthM: 100 });
    const f240_05 = feeder({ cableCsaMm2: 240, loadKw: kw3(300, 0.5), powerFactor: 0.5, lengthM: 100 });
    const f300_1 = feeder({ cableCsaMm2: 300, loadKw: kw3(400, 1), powerFactor: 1, lengthM: 100 });
    const f300_05 = feeder({ cableCsaMm2: 300, loadKw: kw3(400, 0.5), powerFactor: 0.5, lengthM: 100 });
    const p20 = mkProj([f240_1, f240_05, f300_1, f300_05], undefined, { vdTempC: 20 });
    expect(voltageDropPct(f240_1, p20)).toBeCloseTo(0.98, 2);
    expect(voltageDropPct(f240_05, p20)).toBeCloseTo(1.28, 2);
    expect(voltageDropPct(f300_1, p20)).toBeCloseTo(1.04, 2);
    expect(voltageDropPct(f300_05, p20)).toBeCloseTo(1.57, 2);
  });

  it('voltageDropPct and feederVdPctAt: parallel runs (2, 3) and busduct segment', () => {
    // 240 mm² Cu (R20 = 0.0754, X = 0.07), 70 °C (R70 = 0.09022), 600 A, PF 0.85, 80 m, 400 V:
    //   1 run = 2.36 %, 2 runs = 1.18 %, 3 runs = 0.79 %.
    const f = feeder({ cableCsaMm2: 240, loadKw: kw3(600, 0.85), powerFactor: 0.85, lengthM: 80 });
    const p = mkProj([f], undefined, { vdTempC: 70 });
    expect(feederVdPctAt(f, p, 240, 1)).toBeCloseTo(2.36, 2);
    expect(feederVdPctAt(f, p, 240, 2)).toBeCloseTo(1.18, 2);
    expect(feederVdPctAt(f, p, 240, 3)).toBeCloseTo(0.79, 2);
    expect(voltageDropPct({ ...f, parallel: 3 }, p)).toBeCloseTo(0.79, 2);

    // Busduct (r = 0.05 * 1.2 = 0.06, x = 0.03), 500 A, PF 0.85, 60 m, 400 V, parallel: 3 ignored -> 0.87 %.
    const bd = feeder({
      loadKw: kw3(500, 0.85), powerFactor: 0.85, lengthM: 60, parallel: 3,
      busduct: { rMohmPerM: 0.05, xMohmPerM: 0.03, ratingA: 800 }
    });
    expect(voltageDropPct(bd, mkProj([bd], undefined, { vdTempC: 90 }))).toBeCloseTo(0.87, 2);
    // Non-incomer busduct with negative length passes through vdPctFor -> cableLengthM -> NaN.
    expect(Number.isNaN(voltageDropPct({ ...bd, lengthM: -20 }, mkProj([bd])))).toBe(true);
  });

  it('upstream/supply drop helpers: 3-level chain, tap credit/debit, LV supply guards, missing/circular boards, missing cable', () => {
    // 3-level chain MDB -> SMDB -> DB -> final at 400 V, 20 °C, 20 A/phase PF 1.0:
    //   INC-SMDB (35 mm², 80 m) = 0.36 %, INC-DB (16 mm², 50 m) = 0.50 %, DB-B1 (2.5 mm², 25 m, 1-ph) = 3.21 %.
    //   Upstream: MDB 0 %, SMDB 0.36 %, DB 0.86 %; final total = 4.07 % -> bad.
    const boards: Project['boards'] = [
      { id: 'MDB', name: 'Main', sourceKva: 1000, sourceImpedancePct: 5 },
      { id: 'SMDB', name: 'Sub', upstreamId: 'MDB' },
      { id: 'DB', name: 'Final', upstreamId: 'SMDB' }
    ];
    const inc1 = feeder({ id: 'INC-SMDB', boardId: 'MDB', feedsBoardId: 'SMDB', loadKw: 0, cableCsaMm2: 35, lengthM: 80, powerFactor: 1 });
    const inc2 = feeder({ id: 'INC-DB', boardId: 'SMDB', feedsBoardId: 'DB', loadKw: 0, cableCsaMm2: 16, lengthM: 50, powerFactor: 1 });
    const finR = feeder({ id: 'DB-R1', boardId: 'DB', phase: 'R', way: 1, cores: 2, cableCsaMm2: 4, lengthM: 30, loadKw: kw1(20, 1), powerFactor: 1 });
    const finY = feeder({ id: 'DB-Y1', boardId: 'DB', phase: 'Y', way: 1, cores: 2, cableCsaMm2: 4, lengthM: 15, loadKw: kw1(20, 1), powerFactor: 1 });
    const finB = feeder({ id: 'DB-B1', boardId: 'DB', phase: 'B', way: 1, cores: 2, cableCsaMm2: 2.5, lengthM: 25, loadKw: kw1(20, 1), powerFactor: 1 });
    const p3 = mkProj([inc1, inc2, finR, finY, finB], boards, { vdTempC: 20 });

    expect(upstreamVoltageDropPct(p3, 'MDB')).toBeCloseTo(0, 2);
    expect(upstreamVoltageDropPct(p3, 'SMDB')).toBeCloseTo(0.36, 2);
    expect(upstreamVoltageDropPct(p3, 'DB')).toBeCloseTo(0.86, 2);
    expect(buswayVdPct(p3, 'DB')).toBe(0);
    expect(feederStartVdPct(p3, finB)).toBeCloseTo(0.86, 2);
    const evFin = evaluateFeeder(p3, finB);
    expect(evFin.vdTotalPct).toBeCloseTo(4.07, 2);
    expect(evFin.vdStatus).toBe('bad');

    // Transformer tap credit / debit: -(1 / (1 + tap/100) - 1) * 100.
    //   tap -2.5 % -> -2.56 % at MDB, -2.56 + 0.36 = -2.20 % at SMDB; tap +2.5 % -> +2.44 % at MDB.
    const pTapMinus = mkProj([inc1, inc2, finR, finY, finB], [{ ...boards[0], sourceTapPct: -2.5 }, boards[1], boards[2]], { vdTempC: 20 });
    const pTapPlus = mkProj([inc1, inc2, finR, finY, finB], [{ ...boards[0], sourceTapPct: 2.5 }, boards[1], boards[2]], { vdTempC: 20 });
    expect(upstreamVoltageDropPct(pTapMinus, 'MDB')).toBeCloseTo(-2.56, 2);
    expect(upstreamVoltageDropPct(pTapMinus, 'SMDB')).toBeCloseTo(-2.2, 2);
    expect(upstreamVoltageDropPct(pTapPlus, 'MDB')).toBeCloseTo(2.44, 2);

    // supplyVdUsedPct guards non-positive and NaN values.
    expect(supplyVdUsedPct({ id: 'M', name: 'M', supply: { vdUsedPct: 1.5 } })).toBeCloseTo(1.5, 2);
    expect(supplyVdUsedPct({ id: 'M', name: 'M', supply: { vdUsedPct: 0 } })).toBe(0);
    expect(supplyVdUsedPct({ id: 'M', name: 'M', supply: { vdUsedPct: -2 } })).toBe(0);
    expect(supplyVdUsedPct({ id: 'M', name: 'M', supply: { vdUsedPct: NaN } })).toBe(0);
    expect(supplyVdUsedPct({ id: 'M', name: 'M' })).toBe(0);

    // supplyVoltageDropPct with vdUsedPct alone vs with incoming cable (415 V, 24 kW, PF 0.9, 16 mm², 25 m -> 0.50 %).
    const fLv = feeder({ loadKw: 24, powerFactor: 0.9, cableCsaMm2: 10, lengthM: 20 });
    const bAlone = { id: 'MDB', name: 'M', supply: { faultKa: 12, vdUsedPct: 1.6 } };
    const bCable = { id: 'MDB', name: 'M', supply: { faultKa: 12, vdUsedPct: 1.6, incomer: { cableCsaMm2: 16, lengthM: 25 } } };
    expect(supplyVoltageDropPct(mkProj([fLv], [bAlone], { voltageV: 415 }), bAlone)).toBeCloseTo(1.6, 2);
    expect(supplyVoltageDropPct(mkProj([fLv], [bCable], { voltageV: 415 }), bCable)).toBeCloseTo(2.1, 2);

    // Missing board -> 0; circular boards -> finite without stack overflow; missing cable -> throws.
    expect(upstreamVoltageDropPct(p3, 'NOPE')).toBe(0);
    expect(feederStartVdPct(p3, feeder({ boardId: 'NOPE' }))).toBe(0);
    const loopBoards: Project['boards'] = [{ id: 'A', name: 'A', upstreamId: 'B' }, { id: 'B', name: 'B', upstreamId: 'A' }];
    const loopP = mkProj([feeder({ id: 'AB', boardId: 'A', feedsBoardId: 'B', loadKw: 0 }), feeder({ id: 'BA', boardId: 'B', feedsBoardId: 'A', loadKw: 0 })], loopBoards);
    expect(Number.isFinite(upstreamVoltageDropPct(loopP, 'A'))).toBe(true);
    expect(() => voltageDropPct(feeder({ cableCsaMm2: 999 }), mkProj([]))).toThrow('No cable data for 999 mm²');
  });

  it('evaluateFeeder: VD status boundaries clearly on each side of warn (85 %) and limit (100 %), plus invalid lengths', () => {
    // 10 mm² Cu (R20 = 1.83), 20 °C, 50 A, PF 1.0, 400 V, vdLimitPct = 4 % (warn > 3.40 %, bad > 4.00 %):
    //   85 m -> 3.37 % (ok), 86 m -> 3.41 % (warn), 100 m -> 3.96 % (warn), 102 m -> 4.04 % (bad).
    const evalLen = (lengthM: number) => {
      const f = feeder({ cableCsaMm2: 10, loadKw: kw3(50, 1), powerFactor: 1, lengthM, breakerRatingA: 63 });
      return evaluateFeeder(mkProj([f], undefined, { vdTempC: 20, vdLimitPct: 4 }), f);
    };
    expect(evalLen(85).vdTotalPct).toBeCloseTo(3.37, 2);
    expect(evalLen(85).vdStatus).toBe('ok');
    expect(evalLen(86).vdTotalPct).toBeCloseTo(3.41, 2);
    expect(evalLen(86).vdStatus).toBe('warn');
    expect(evalLen(100).vdTotalPct).toBeCloseTo(3.96, 2);
    expect(evalLen(100).vdStatus).toBe('warn');
    expect(evalLen(102).vdTotalPct).toBeCloseTo(4.04, 2);
    expect(evalLen(102).vdStatus).toBe('bad');

    for (const badLen of [-5, NaN]) {
      const r = evalLen(badLen);
      expect(Number.isNaN(r.vdPct)).toBe(true);
      expect(r.vdStatus).toBe('bad');
      expect(r.lengthMissing).toBe(true);
    }
  });

  it('selectCable / selectCableRuns: VD budget boundary, temp 20 vs 90 °C, low PF parallel step-up (2 & 3 runs), vdAt, and 0/negative/NaN budgets', () => {
    // Budget clearly above vs below 50 mm² drop (100 A, 100 m, 400 V, PF 1.0, 30 °C ambient, flat 1.2):
    //   50 mm² = 2.01 %, 70 mm² = 1.39 %. Budget 2.05 % -> 50 mm²; budget 1.98 % -> 70 mm².
    expect(selectCable(100, 100, 400, 4, 1, 30, 2.05, 100)).toBe(50);
    expect(selectCable(100, 100, 400, 4, 1, 30, 1.98, 100)).toBe(70);

    // Conductor temperature changes VD budget fit (100 A, 100 m, 400 V, PF 1.0, budget 1.8 %):
    //   20 °C: 50 mm² = 1.68 % <= 1.8 % -> 50 mm².
    //   90 °C: 50 mm² = 2.14 % > 1.8 %, 70 mm² = 1.48 % <= 1.8 % -> 70 mm².
    expect(selectCable(100, 100, 400, 4, 1, 30, 1.8, 100, 20)).toBe(50);
    expect(selectCable(100, 100, 400, 4, 1, 30, 1.8, 100, 90)).toBe(70);

    // Parallel step-up at low PF 0.5 (400 A, 200 m, 400 V, 30 °C ambient, flat 1.2):
    //   1 run 300 mm² = 3.35 % (vs 2.50 % at PF 1.0).
    //   Budget 2.0 % -> 2 runs: 185 mm² = 2.08 % (fail), 240 mm² = 1.83 % (Iz 528*2*0.88 = 929 A) -> 2 x 240 mm².
    //   Budget 1.5 % -> 2x300 = 1.67 % (fail); 3 runs: 150 mm² = 1.61 % (fail), 185 mm² = 1.39 % (Iz 448*3*0.82 = 1102 A) -> 3 x 185 mm².
    expect(selectCableRuns(400, 200, 400, 4, 0.5, 30, 2.0, 400)).toEqual({ csaMm2: 240, runs: 2 });
    expect(selectCableRuns(400, 200, 400, 4, 0.5, 30, 1.5, 400)).toEqual({ csaMm2: 185, runs: 3 });

    // Parallel runs never use sizes < 50 mm² (100 A, 900 m, 400 V, PF 1, budget 1.5 %: 1x300 = 2.81 %, 2x300 = 1.41 %).
    const par = selectCableRuns(100, 900, 400, 4, 1, 30, 1.5, 100)!;
    expect(par).toEqual({ csaMm2: 300, runs: 2 });
    expect(par.csaMm2).toBeGreaterThanOrEqual(50);

    // Custom vdAt (vdEvaluator for an incomer): feeder's stored PF 0.5 at 20 °C gives 25 mm² = 1.89 %, 35 mm² = 1.43 % <= 1.5 % -> 35 mm²,
    // but downstream load is 100 A at PF 1.0 so vdEvaluator sees 50 mm² = 1.68 % > 1.5 % -> picks 70 mm² (1.16 %).
    const boards: Project['boards'] = [{ id: 'MDB', name: 'M', sourceKva: 1000, sourceImpedancePct: 5 }, { id: 'SUB', name: 'S', upstreamId: 'MDB' }];
    const inc = feeder({ id: 'INC', boardId: 'MDB', feedsBoardId: 'SUB', loadKw: 0, powerFactor: 0.5, lengthM: 100, cableCsaMm2: 50 });
    const load = feeder({ id: 'L', boardId: 'SUB', loadKw: kw3(100, 1), powerFactor: 1, lengthM: 10, cableCsaMm2: 50 });
    const pInc = mkProj([inc, load], boards, { vdTempC: 20 });
    expect(selectCableRuns(100, 100, 400, 4, 0.5, 30, 1.5, 100, 4, undefined, 20)).toEqual({ csaMm2: 35, runs: 1 });
    expect(selectCableRuns(100, 100, 400, 4, 0.5, 30, 1.5, 100, 4, undefined, 20, vdEvaluator(inc, pInc))).toEqual({ csaMm2: 70, runs: 1 });

    // Zero, negative, and NaN budgets / inputs.
    expect(selectCable(0, 50, 400, 4, 0.85, 30, 0)).toBe(1.5);
    expect(selectCable(10, 0, 400, 4, 0.85, 30, 0)).toBe(1.5);
    expect(selectCable(10, 10, 400, 4, 0.85, 30, 0)).toBeNull();
    expect(selectCable(10, 10, 400, 4, 0.85, 30, -1)).toBeNull();
    expect(selectCable(10, 10, 400, 4, 0.85, 30, NaN)).toBeNull();
    expect(selectCable(100, -10, 400, 4, 0.85, 30, 4)).toBeNull();
    expect(selectCable(100, NaN, 400, 4, 0.85, 30, 4)).toBeNull();
    expect(selectCable(NaN, 50, 400, 4, 0.85, 30, 4)).toBeNull();
    expect(selectCable(100, 50, 400, 4, NaN, 30, 4)).toBeNull();
    expect(selectCable(100, 50, 0, 4, 0.85, 30, 4)).toBeNull();
    expect(selectCable(100, 50, NaN, 4, 0.85, 30, 4)).toBeNull();
  });

  // Fixed regressions from docs/notes/Future development/VD suspected bugs - 2026-12-10.md
  it('vdEvaluator + selectCableRuns uses aluminium cable data for non-incomer feeders and skips sizes without Al data', () => {
    // AL/XLPE/SWA/PVC (cableDataByType: true), 100 A, 100 m, 415 V 3-ph, PF = 1.0, ambient 30 °C, default 1.2x, budget 2.0 %:
    //   Al 50 mm² (R20 0.641) = 3.21 %, Al 70 mm² (0.443) = 2.22 %, Al 95 mm² (0.320, Iz 227 A) = 1.60 % <= 2.0 % -> 95 mm².
    const fAl = feeder({ loadKw: kw3(100, 1, 415), powerFactor: 1, lengthM: 100, cableCsaMm2: 50, cableType: 'AL/XLPE/SWA/PVC' });
    const pAl = mkProj([fAl], undefined, { voltageV: 415, ambientC: 30, cableDataByType: true });
    expect(vdEvaluator(fAl, pAl)).toBeDefined();
    expect(vdEvaluator(feeder({ cableCsaMm2: 50 }), pAl)).toBeUndefined(); // default copper non-incomer keeps old path
    const sel = selectCableRuns(100, 100, 415, 4, 1, 30, 2.0, 100, 4, undefined, undefined, vdEvaluator(fAl, pAl), izEvaluator(fAl, pAl));
    expect(sel).toEqual({ csaMm2: 95, runs: 1 });
    expect(voltageDropPct({ ...fAl, cableCsaMm2: 50 }, pAl)).toBeCloseTo(3.21, 2);
    expect(voltageDropPct({ ...fAl, cableCsaMm2: 70 }, pAl)).toBeCloseTo(2.22, 2);
    expect(voltageDropPct({ ...fAl, cableCsaMm2: 95 }, pAl)).toBeCloseTo(1.6, 2);

    // Small Al load (10 A): copper sizes 1.5–10 mm² have no Al data and are skipped without throwing (with or without izEvaluator).
    const fSmall = feeder({ loadKw: kw3(10, 1, 415), powerFactor: 1, lengthM: 20, cableCsaMm2: 16, cableType: 'AL/XLPE/SWA/PVC' });
    const pSmall = mkProj([fSmall], undefined, { voltageV: 415, ambientC: 30, cableDataByType: true });
    expect(selectCableRuns(10, 20, 415, 4, 1, 30, 4, 16, 4, undefined, undefined, vdEvaluator(fSmall, pSmall), izEvaluator(fSmall, pSmall))).toEqual({ csaMm2: 16, runs: 1 });
    expect(selectCableRuns(10, 20, 415, 4, 1, 30, 4, 16, 4, undefined, undefined, vdEvaluator(fSmall, pSmall))).toEqual({ csaMm2: 16, runs: 1 });
  });

  it('voltageDropPct returns NaN for incomer busduct with negative or non-finite lengthM', () => {
    const boards: Project['boards'] = [
      { id: 'MDB', name: 'Main', sourceKva: 1000, sourceImpedancePct: 5 },
      { id: 'SUB', name: 'Sub', upstreamId: 'MDB' }
    ];
    for (const badLen of [-20, NaN]) {
      const inc = feeder({
        id: 'INC', boardId: 'MDB', feedsBoardId: 'SUB', loadKw: 0, lengthM: badLen,
        busduct: { rMohmPerM: 0.05, xMohmPerM: 0.03, ratingA: 800 }
      });
      const sub = feeder({ id: 'L', boardId: 'SUB', loadKw: kw3(500, 0.85), powerFactor: 0.85, cableCsaMm2: 240, lengthM: 10 });
      const p = mkProj([inc, sub], boards);
      expect(Number.isNaN(voltageDropPct(inc, p))).toBe(true);
      expect(evaluateFeeder(p, inc).vdStatus).toBe('bad');
    }
  });

  it('voltageDropPct and designCurrentA handle negative loadKw (0), invalid powerFactor (NaN), and negative voltageV (NaN)', () => {
    // Negative loadKw -> 0 current, 0 % drop, ok.
    const fNeg = feeder({ loadKw: -50, cableCsaMm2: 50, lengthM: 50, powerFactor: 0.85 });
    const pNeg = mkProj([fNeg]);
    expect(Object.is(designCurrentA(fNeg, pNeg), 0)).toBe(true);
    expect(Object.is(voltageDropPct(fNeg, pNeg), 0)).toBe(true);
    expect(evaluateFeeder(pNeg, fNeg).vdStatus).toBe('ok');

    // Invalid powerFactor (-0.8, 1.5) -> NaN and vdStatus 'bad'.
    for (const pf of [-0.8, 1.5]) {
      const fPf = feeder({ loadKw: 50, cableCsaMm2: 240, lengthM: 100, powerFactor: pf });
      const pPf = mkProj([fPf]);
      expect(Number.isNaN(designCurrentA(fPf, pPf))).toBe(true);
      expect(Number.isNaN(voltageDropPct(fPf, pPf))).toBe(true);
      expect(evaluateFeeder(pPf, fPf).vdStatus).toBe('bad');
    }

    // Negative project.voltageV (-400 V) -> NaN and vdStatus 'bad'.
    const fV = feeder({ loadKw: 50, cableCsaMm2: 50, lengthM: 50, powerFactor: 0.85 });
    const pV = mkProj([fV], undefined, { voltageV: -400 });
    expect(Number.isNaN(designCurrentA(fV, pV))).toBe(true);
    expect(Number.isNaN(voltageDropPct(fV, pV))).toBe(true);
    expect(evaluateFeeder(pV, fV).vdStatus).toBe('bad');
  });

  it('selectCable and selectCableRuns return null for negative/invalid ib, cosPhi, or systemVoltageV', () => {
    expect(selectCable(-100, 50, 415, 4, 0.85, 30, 4)).toBeNull();
    expect(selectCable(Infinity, 50, 415, 4, 0.85, 30, 4)).toBeNull();
    expect(selectCable(100, 50, 415, 4, -0.8, 30, 4)).toBeNull();
    expect(selectCable(100, 50, 415, 4, 0, 30, 4)).toBeNull();
    expect(selectCable(100, 50, 415, 4, 1.5, 30, 4)).toBeNull();
    expect(selectCable(100, 50, 415, 4, Infinity, 30, 4)).toBeNull();
    expect(selectCable(100, 50, -415, 4, 0.85, 30, 4)).toBeNull();
    expect(selectCable(100, 50, Infinity, 4, 0.85, 30, 4)).toBeNull();

    expect(selectCableRuns(-100, 50, 415, 4, 0.85, 30, 4)).toBeNull();
    expect(selectCableRuns(100, 50, 415, 4, -0.8, 30, 4)).toBeNull();
    expect(selectCableRuns(100, 50, -415, 4, 0.85, 30, 4)).toBeNull();
    // An own evaluator (an incomer's downstream basis) does not use the passed cos φ / U: an unset stored PF still sizes.
    // 100 A breaker: 16 mm² (Iz 105 A at 30 °C) is the first size, and the evaluator's 1 % is within 4 %.
    expect(selectCableRuns(100, 50, 415, 4, 0, 30, 4, 100, 4, undefined, undefined, () => 1)).toEqual({ csaMm2: 16, runs: 1 });
  });
});
