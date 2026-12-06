import { describe, expect, it } from 'vitest';
import {
  C_MAX,
  cableImpedance,
  deratedAmpacityA,
  designCurrentA,
  evaluateFeeder,
  faultCurrentKA,
  generatorMaxZ,
  generatorMinZ,
  gridFaultMva,
  gridFaultMvaMin,
  gridImpedance,
  impedanceToBoard,
  parallelZ,
  selectCable,
  selectCableRuns,
  supplyImpedance,
  transformerImpedance,
  voltageDropPct,
  zMagnitude
} from './electrical';
import { earthFaultAtA, evaluateEarthing } from './earthing';
import { minCableImpedance, minFaultKa } from './minFault';
import type { Board, Feeder, Project } from '../types';

// Regression pins for the calculation engines on realistic 400 V Cu/XLPE cases. Expected values are hand
// calculations from the reference cable table (R20, X per km) unless a comment says the value is pinned as is.

const SQ3 = Math.sqrt(3);
const feeder = (over: Partial<Feeder> = {}): Feeder => ({
  id: 'F1', boardId: 'MDB', name: 'Load', loadKw: 100, demandFactor: 1, powerFactor: 0.85, lengthM: 100,
  cableCsaMm2: 70, cores: 4, breakerRatingA: 250, breakerIcuKa: 50, ...over
});
const project = (feeders: Feeder[] = [], boards: Board[] = [{ id: 'MDB', name: 'MDB', sourceKva: 1000, sourceImpedancePct: 6 }], over: Partial<Project> = {}): Project => ({
  name: 'T', voltageV: 400, frequencyHz: 50, ambientC: 40, vdLimitPct: 4, updatedAt: '', boards, feeders, ...over
});
/** Hand Ik3 = c · Un ÷ (√3 · |Z|), kA. */
const ik3 = (r: number, x: number, c = C_MAX) => (c * 400) / (SQ3 * Math.hypot(r, x)) / 1000;
/** Hand 3-phase Vd% = √3 · I · L · (R cos φ + X sin φ) ÷ (1000 · runs · U) · 100, R at R20 × 1.2. */
const vd3 = (i: number, l: number, r20: number, x: number, pf: number, runs = 1) => (SQ3 * i * l * (r20 * 1.2 * pf + x * Math.sqrt(1 - pf * pf))) / (1000 * runs * 400) * 100;

describe('short circuit: transformer sources (IEC 60909 Ik3 = c·Un/(√3·Z))', () => {
  it.each([
    [1000, 6, 25.26],
    [1500, 6, 37.89],
    [2000, 6, 50.52],
    [1600, 6.25, 38.8]
  ])('%i kVA, uk %f %% at 400 V: %f kA at the LV busbar', (kva, uk, ka) => {
    const z = transformerImpedance(kva, uk, 400);
    expect(zMagnitude(z)).toBeCloseTo((400 * 400 * uk) / 100 / (kva * 1000), 9);
    expect(faultCurrentKA(z, 400)).toBeCloseTo(ka, 1);
    expect(faultCurrentKA(impedanceToBoard(project([], [{ id: 'MDB', name: 'M', sourceKva: kva, sourceImpedancePct: uk }]), 'MDB'), 400)).toBeCloseTo(ka, 1);
  });
  it('a 500 MVA, X/R 10 grid in series with a 1000 kVA transformer: 24.37 kA', () => {
    const zq = gridImpedance({ id: 'G', name: 'G', kv: 11, faultMva: 500 }, 400)!;
    expect(zMagnitude(zq)).toBeCloseTo((1.1 * 400 * 400) / 500e6, 12);
    expect(zq.x / zq.r).toBeCloseTo(10, 9);
    const p = project([], undefined, { gridSources: [{ id: 'G', name: 'G', kv: 11, faultMva: 500 }] });
    expect(faultCurrentKA(impedanceToBoard(p, 'MDB'), 400)).toBeCloseTo(24.37, 2);
  });
  it('a fault at the cable end adds the cable at R20 (1000 kVA + 100 m × 70 mm²: 7.23 kA)', () => {
    const zt = transformerImpedance(1000, 6, 400), zc = cableImpedance(70, 100);
    expect(zc.r).toBeCloseTo(0.0268, 9);
    expect(zc.x).toBeCloseTo(0.008, 9);
    const r = evaluateFeeder(project([feeder()]), feeder());
    expect(r.breakerFaultKA).toBeCloseTo(25.26, 2);
    expect(r.endFaultKA).toBeCloseTo(ik3(zt.r + zc.r, zt.x + zc.x), 6);
    expect(r.endFaultKA).toBeCloseTo(7.23, 2);
  });
  it('2 × 240 mm² in parallel halve the cable impedance; zero length leaves the busbar level', () => {
    const one = cableImpedance(240, 200), two = cableImpedance(240, 200, 2);
    expect(two.r).toBeCloseTo(one.r / 2, 12);
    expect(two.x).toBeCloseTo(one.x / 2, 12);
    expect(cableImpedance(240, 0)).toEqual({ r: 0, x: 0 });
    const f = feeder({ lengthM: 0 });
    expect(evaluateFeeder(project([f]), f).endFaultKA).toBeCloseTo(25.26, 2);
  });
  it('a 200 m run of 2 × 240 mm² from 1000 kVA: 12.81 kA at the far end', () => {
    const f = feeder({ parallel: 2, cableCsaMm2: 240, loadKw: 500, breakerRatingA: 1000, lengthM: 200 });
    const zt = transformerImpedance(1000, 6, 400);
    expect(evaluateFeeder(project([f]), f).endFaultKA).toBeCloseTo(ik3(zt.r + 0.01508 / 2, zt.x + 0.014 / 2), 6);
    expect(evaluateFeeder(project([f]), f).endFaultKA).toBeCloseTo(12.81, 2);
  });
  it('a very long small cable (1000 m × 4 mm²) drops the fault to about 52 A', () => {
    const f = feeder({ lengthM: 1000, cableCsaMm2: 4, loadKw: 5, breakerRatingA: 20 });
    expect(evaluateFeeder(project([f]), f).endFaultKA).toBeCloseTo(0.0526, 4);
  });
  it('zero impedance gives an infinite level; supplyImpedance round-trips its fault level', () => {
    expect(faultCurrentKA({ r: 0, x: 0 }, 400)).toBe(Infinity);
    expect(faultCurrentKA(supplyImpedance(25, 400), 400)).toBeCloseTo(25, 9);
    expect(faultCurrentKA(supplyImpedance(50, 400, 8), 400)).toBeCloseTo(50, 9);
  });
  it('parallelZ: two equal transformers halve Z; unequal ones combine as phasors', () => {
    const z = transformerImpedance(1000, 6, 400);
    const p = parallelZ([z, z]);
    expect(p.r).toBeCloseTo(z.r / 2, 12);
    expect(p.x).toBeCloseTo(z.x / 2, 12);
    expect(faultCurrentKA(p, 400)).toBeCloseTo(50.52, 2);
    // 1000 kVA + 2000 kVA, both 6 % and X/R 5: Z = Z1·Z2/(Z1+Z2) = Z1/3.
    const q = parallelZ([z, transformerImpedance(2000, 6, 400)]);
    expect(zMagnitude(q)).toBeCloseTo(zMagnitude(z) / 3, 12);
  });
  it('grid fault level: MVA as stated, else √3·U·Ik; minimum never above the maximum', () => {
    expect(gridFaultMva({ id: 'G', name: 'G', kv: 11, faultMva: 350 })).toBe(350);
    expect(gridFaultMva({ id: 'G', name: 'G', kv: 11, faultKa: 25 })).toBeCloseTo(476.31, 2);
    expect(gridFaultMva({ id: 'G', name: 'G', kv: 11 })).toBeUndefined();
    expect(gridFaultMva({ id: 'G', name: 'G', kv: 0, faultKa: 25 })).toBeUndefined();
    expect(gridImpedance({ id: 'G', name: 'G', kv: 11 }, 400)).toBeUndefined();
    expect(gridFaultMvaMin({ id: 'G', name: 'G', kv: 11, faultMva: 300, faultMvaMin: 200 })).toBe(200);
    expect(gridFaultMvaMin({ id: 'G', name: 'G', kv: 11, faultMva: 300, faultMvaMin: 400 })).toBe(300);
    expect(gridFaultMvaMin({ id: 'G', name: 'G', kv: 11, faultMva: 300 })).toBeUndefined();
  });
});

describe('short circuit: generator source', () => {
  it('500 kVA, x″d 15 %, X/R 10: KG = 1.05/(1 + 0.15·0.6), Ik″ = 5.24 kA', () => {
    const kg = 1.05 / (1 + 0.15 * 0.6);
    const z = generatorMaxZ(500, 15, 400, 10);
    expect(zMagnitude(z)).toBeCloseTo(kg * 0.15 * (400 * 400) / 500e3, 12);
    expect(faultCurrentKA(z, 400)).toBeCloseTo(5.24, 2);
  });
  it('with ra typed: R = KG·ra·Zb, X = KG·x″d·Zb', () => {
    const kg = 1.05 / (1 + 0.12 * 0.6), zb = (400 * 400) / 1000e3;
    const z = generatorMaxZ(1000, 12, 400, 10, 1.5);
    expect(z.r).toBeCloseTo(kg * 0.015 * zb, 12);
    expect(z.x).toBeCloseTo(kg * 0.12 * zb, 12);
  });
  it('minimum case: X′d 25 % gives |Z| = 0.25·Zb; a sustained 3 × In gives Zb/3', () => {
    const zb = (400 * 400) / 500e3;
    expect(zMagnitude(generatorMinZ(500, 400, 10, 25))).toBeCloseTo(0.25 * zb, 12);
    expect(zMagnitude(generatorMinZ(500, 400, 10, 25, undefined, 3))).toBeCloseTo(zb / 3, 12);
    const withRa = generatorMinZ(500, 400, 10, 25, 2);
    expect(withRa).toEqual({ r: 0.02 * zb, x: 0.25 * zb });
    // 0.95 × 3 × In at the terminals for the sustained case.
    expect(minFaultKa(generatorMinZ(500, 400, 10, 25, undefined, 3), 400)).toBeCloseTo((0.95 * 3 * 500e3) / (SQ3 * 400) / 1000, 9);
  });
  it('minFaultKa: zero impedance has no result', () => {
    expect(minFaultKa({ r: 0, x: 0 }, 400)).toBeNaN();
  });
  it('minimum-case cable: R × 1.24, X unchanged', () => {
    const f = feeder({ cableCsaMm2: 95, lengthM: 50 });
    const z = minCableImpedance(project([f]), f);
    expect(z.r).toBeCloseTo(0.193 * 0.05 * 1.24, 12);
    expect(z.x).toBeCloseTo(0.075 * 0.05, 12);
  });
});

describe('voltage drop (Vd% = k·I·L·(R cos φ + X sin φ) / U)', () => {
  it('100 kW, pf 0.85, 100 m × 70 mm² 4C: Ib 169.81 A, Vd 2.32 %', () => {
    const f = feeder();
    const p = project([f]);
    expect(designCurrentA(f, p)).toBeCloseTo(100e3 / (SQ3 * 400 * 0.85), 9);
    expect(voltageDropPct(f, p)).toBeCloseTo(vd3(169.809, 100, 0.268, 0.08, 0.85), 3);
    expect(voltageDropPct(f, p)).toBeCloseTo(2.32, 2);
  });
  it.each([
    [4, 10, 7.5, 0.26],
    [16, 50, 30, 1.33],
    [50, 80, 75, 1.89],
    [120, 150, 150, 3.09],
    [240, 200, 250, 3.89]
  ])('%i mm², %i m, %i kW at pf 0.9 matches the hand value (%f %)', (csa, len, kw, pct) => {
    const [r20, x] = ({ 4: [4.61, 0.09], 16: [1.15, 0.085], 50: [0.387, 0.08], 120: [0.153, 0.075], 240: [0.0754, 0.07] } as Record<number, number[]>)[csa];
    const f = feeder({ cableCsaMm2: csa, lengthM: len, loadKw: kw, powerFactor: 0.9 });
    const got = voltageDropPct(f, project([f]));
    expect(got).toBeCloseTo(vd3((kw * 1000) / (SQ3 * 400 * 0.9), len, r20, x, 0.9), 6);
    expect(got).toBeCloseTo(pct, 2);
  });
  it('single phase uses 2·I·L against U0: 5 kW, 30 m × 4 mm² gives 3.14 %', () => {
    const f = feeder({ cores: 2, loadKw: 5, cableCsaMm2: 4, lengthM: 30, breakerRatingA: 32 });
    const p = project([f]);
    const u0 = 400 / SQ3, i = 5000 / (u0 * 0.85);
    expect(designCurrentA(f, p)).toBeCloseTo(i, 9);
    expect(voltageDropPct(f, p)).toBeCloseTo((2 * i * 30 * (4.61 * 1.2 * 0.85 + 0.09 * Math.sqrt(1 - 0.85 ** 2))) / 1000 / u0 * 100, 9);
    expect(voltageDropPct(f, p)).toBeCloseTo(3.14, 2);
  });
  it('parallel runs divide the drop: 2 × 240 mm², 200 m, 500 kW gives 4.18 %', () => {
    const f = feeder({ parallel: 2, cableCsaMm2: 240, loadKw: 500, breakerRatingA: 1000, lengthM: 200 });
    const p = project([f]);
    expect(designCurrentA(f, p)).toBeCloseTo(849.04, 2);
    expect(voltageDropPct(f, p)).toBeCloseTo(vd3(849.0445, 200, 0.0754, 0.07, 0.85, 2), 5);
    expect(voltageDropPct(f, p)).toBeCloseTo(voltageDropPct({ ...f, parallel: 1 }, p) / 2, 9);
  });
  it('very long run: 1000 m × 4 mm² at 5 kW gives 17.46 % and fails the limit', () => {
    const f = feeder({ lengthM: 1000, cableCsaMm2: 4, loadKw: 5, breakerRatingA: 20 });
    const r = evaluateFeeder(project([f]), f);
    expect(r.vdPct).toBeCloseTo(17.46, 2);
    expect(r.vdStatus).toBe('bad');
  });
  it('zero length or zero load: no drop; demand factor scales the current', () => {
    const p = project();
    expect(voltageDropPct(feeder({ lengthM: 0 }), p)).toBe(0);
    expect(voltageDropPct(feeder({ loadKw: 0 }), p)).toBe(0);
    expect(designCurrentA(feeder({ loadKw: 0 }), p)).toBe(0);
    expect(designCurrentA(feeder({ demandFactor: 0.5 }), p)).toBeCloseTo(designCurrentA(feeder(), p) / 2, 9);
  });
  it('a capacitor bank takes I = Q/(√3·U)', () => {
    expect(designCurrentA(feeder({ kvar: 100, loadKw: 0 }), project())).toBeCloseTo(100e3 / (SQ3 * 400), 9);
  });
  // FINDING (docs/notes/Future development/Calc test findings - 2026-12-06.md, F1): a negative length gives a
  // negative drop (-0.23 % for -10 m) and an end fault above the busbar level; it is neither rejected nor flagged.
  it.todo('a negative cable length is rejected or flagged instead of giving a negative drop');
  // FINDING (F2): a blank (NaN) length gives NaN for the drop, the end fault and Zs, with the status left 'warn'.
  it.todo('a blank cable length is reported as missing data instead of NaN results');
});

describe('cable selection', () => {
  it('derated ampacity: method E table × ambient × runs × grouping', () => {
    expect(deratedAmpacityA(70, 40)).toBeCloseTo(230.23, 2);
    expect(deratedAmpacityA(240, 30, 2)).toBeCloseTo(929.28, 2);
    expect(deratedAmpacityA(240, 30, 2, 0.7)).toBeCloseTo(528 * 2 * 0.7, 2);
  });
  it('150 A behind a 160 A breaker, 100 m, 4 % budget: 50 mm²', () => {
    expect(selectCable(150, 100, 400, 4, 0.85, 40, 4, 160)).toBe(50);
  });
  it('a tight 1 % budget pushes the size up', () => {
    const size = selectCable(150, 100, 400, 4, 0.85, 40, 1, 160)!;
    expect(size).toBeGreaterThan(50);
    const f = feeder({ cableCsaMm2: size, loadKw: (150 * SQ3 * 400 * 0.85) / 1000 });
    expect(voltageDropPct(f, project([f]))).toBeLessThanOrEqual(1);
  });
  it('800 A at 100 m needs 2 × 240 mm²; 5000 A finds nothing in one run', () => {
    expect(selectCableRuns(800, 100, 400, 4, 0.85, 40, 4, 800)).toEqual({ csaMm2: 240, runs: 2 });
    expect(selectCable(5000, 100, 400, 4, 0.85, 40, 4)).toBeNull();
  });
  it('zero load and zero length pick the smallest size', () => {
    expect(selectCable(0, 0, 400, 4, 0.85, 40, 4)).toBe(1.5);
  });
});

describe('earth fault loop (TN-S, If = 0.95·U0/Zs)', () => {
  it('1000 kVA, 100 m × 70 mm² with a 35 mm² CPC: Zs 0.0985 Ω, If 2.23 kA', () => {
    const f = feeder();
    const p = project([f]);
    const zt = transformerImpedance(1000, 6, 400);
    const loopR = (0.268 + 0.524) * 1.2 * 0.1, loopX = 0.008;
    const zs = Math.hypot(zt.r + loopR, zt.x + loopX);
    const e = evaluateEarthing(p, f);
    expect(e.cpcMm2).toBe(35);
    expect(e.zeOhm).toBeCloseTo(0.0096, 9);
    expect(e.zsOhm).toBeCloseTo(zs, 9);
    expect(e.faultA).toBeCloseTo((0.95 * 400) / SQ3 / zs, 6);
    expect(e.faultA).toBeCloseTo(2227.9, 1);
    expect(earthFaultAtA(p, 'MDB', f)).toBeCloseTo(e.faultA, 6);
  });
  it('half way along the circuit the fault is larger; at the busbar it is 0.95·U0/Ze', () => {
    const f = feeder();
    const p = project([f]);
    expect(earthFaultAtA(p, 'MDB', f, 0.5)!).toBeGreaterThan(earthFaultAtA(p, 'MDB', f)!);
    expect(earthFaultAtA(p, 'MDB')).toBeCloseTo((0.95 * 400) / SQ3 / 0.0096, 6);
  });
  it('2 × 240 mm², 200 m: each run carries its own CPC (120 mm²)', () => {
    const f = feeder({ parallel: 2, cableCsaMm2: 240, loadKw: 500, breakerRatingA: 1000, lengthM: 200 });
    const zt = transformerImpedance(1000, 6, 400);
    const zs = Math.hypot(zt.r + ((0.0754 + 0.153) * 1.2 * 0.2) / 2, zt.x + (0.07 * 0.2) / 2);
    const e = evaluateEarthing(project([f]), f);
    expect(e.cpcMm2).toBe(120);
    expect(e.zsOhm).toBeCloseTo(zs, 9);
    expect(e.faultA).toBeCloseTo(6534.2, 1);
  });
  it('a 1000 m × 4 mm² circuit cannot disconnect in time', () => {
    const f = feeder({ lengthM: 1000, cableCsaMm2: 4, loadKw: 5, breakerRatingA: 20 });
    const e = evaluateEarthing(project([f]), f);
    expect(e.zsOhm).toBeCloseTo(11.07, 2);
    expect(e.disconnection).toBe('bad');
  });
  it('zero length: Zs = Ze', () => {
    const f = feeder({ lengthM: 0 });
    const e = evaluateEarthing(project([f]), f);
    expect(e.zsOhm).toBeCloseTo(e.zeOhm, 12);
    expect(e.disconnection).toBe('ok');
  });
  it('a board that is not in the project has no loop', () => {
    expect(earthFaultAtA(project(), 'NOPE')).toBeUndefined();
  });
});
