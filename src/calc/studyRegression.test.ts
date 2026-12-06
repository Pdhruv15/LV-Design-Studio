import { describe, expect, it } from 'vitest';
import { genericTripTimeS, instantaneousNoTripA } from './protection';
import { instantaneousTripA } from './earthing';
import { transformerChecks } from './txGen';
import { GENERATOR_XD_TRANSIENT_PCT, motorStartDipPct, runningKva, startingKva } from './motor';
import { ambientFactor, iecDiversity } from './busbar';
import { capVoltage, harmonicShare } from './pfc';
import { operatingState, triangleFrom } from './pfcCalc';
import { parallelOperation } from './parallelTx';
import type { Board, Feeder, Project } from '../types';

// Regression pins for the study modules on realistic 400 V cases (second pass, after calcRegression.test.ts).
// Expected values are hand calculations unless a comment says the value is pinned as is.

const SQ3 = Math.sqrt(3);
const feeder = (over: Partial<Feeder> = {}): Feeder => ({
  id: 'F1', boardId: 'MDB', name: 'Load', loadKw: 100, demandFactor: 1, powerFactor: 0.85, lengthM: 50,
  cableCsaMm2: 70, cores: 4, breakerRatingA: 250, breakerIcuKa: 50, ...over
});
const project = (feeders: Feeder[] = [], boards: Board[] = [{ id: 'MDB', name: 'MDB', sourceKva: 1000, sourceImpedancePct: 6 }], over: Partial<Project> = {}): Project => ({
  name: 'T', voltageV: 400, frequencyHz: 50, ambientC: 40, vdLimitPct: 4, updatedAt: '', boards, feeders, ...over
});

describe('protection: magnetic band (IEC 60898-1 / 60947-2)', () => {
  it.each([
    ['B', 32, 96, 160],
    ['C', 32, 160, 320],
    ['D', 32, 320, 640]
  ] as const)('MCB type %s %i A: no trip below %i A, sure trip at %i A', (type, inA, noTrip, trip) => {
    const f = feeder({ breakerType: type, breakerRatingA: inA });
    expect(instantaneousNoTripA(f)).toBe(noTrip);
    expect(instantaneousTripA(f)).toBe(trip);
  });
  it('MCCB: Im setting (default 10 × In), no-trip edge at Im − 20 %', () => {
    expect(instantaneousNoTripA(feeder({ breakerType: 'MCCB', breakerRatingA: 250 }))).toBe(2000);
    expect(instantaneousTripA(feeder({ breakerType: 'MCCB', breakerRatingA: 250 }))).toBe(2500);
    expect(instantaneousNoTripA(feeder({ breakerType: 'MCCB', breakerRatingA: 400, breakerImMultiple: 5 }))).toBe(1600);
  });
  it('no type set: up to 63 A is an MCB type C, above it an MCCB', () => {
    expect(instantaneousTripA(feeder({ breakerRatingA: 63 }))).toBe(630);
    expect(instantaneousNoTripA(feeder({ breakerRatingA: 63 }))).toBe(315);
    expect(instantaneousNoTripA(feeder({ breakerRatingA: 100 }))).toBe(800);
  });
});

describe('protection: generic time-current curve t = 500 / (m² − 1)', () => {
  const c32 = feeder({ breakerType: 'C', breakerRatingA: 32 });
  it.each([
    [1.45, 500 / (1.45 ** 2 - 1)],
    [2, 500 / 3],
    [3, 62.5],
    [5, 500 / 24],
    [9.9, 500 / (9.9 ** 2 - 1)]
  ])('%f × In: hand value', (m, t) => {
    expect(genericTripTimeS(c32, m * 32)).toBeCloseTo(t, 9);
  });
  it('1.45 In trips in minutes (7.56 min), 3 In in about a minute', () => {
    expect(genericTripTimeS(c32, 1.45 * 32) / 60).toBeCloseTo(7.56, 2);
    expect(genericTripTimeS(c32, 96)).toBeCloseTo(62.5, 9);
  });
  it('no trip at or below 1.05 In; 20 ms from the magnetic threshold up', () => {
    expect(genericTripTimeS(c32, 32)).toBe(Infinity);
    expect(genericTripTimeS(c32, 1.05 * 32)).toBe(Infinity);
    expect(genericTripTimeS(c32, 0)).toBe(Infinity);
    expect(genericTripTimeS(c32, 320)).toBe(0.02);
    expect(genericTripTimeS(c32, 10_000)).toBe(0.02);
    expect(genericTripTimeS(c32, 200, 150)).toBe(0.02); // a lower magnetic setting passed in
  });
});

describe('transformer checks', () => {
  it('1000 kVA, 6 %, 800 kVA at pf 0.9: FLC 1443.4 A, 25.26 kA, regulation 2.90 %', () => {
    const c = transformerChecks(project(), project().boards[0], 1000, 800, 0.9, 6);
    expect(c.flcA).toBeCloseTo(1e6 / (SQ3 * 400), 6);
    expect(c.flcA).toBeCloseTo(1443.38, 2);
    expect(c.acbA).toBeGreaterThanOrEqual(c.flcA);
    expect(c.faultKa).toBeCloseTo(25.26, 2);
    // Regulation ≈ load × (ur cos φ + ux sin φ), ur = uk / √(1 + X/R²), X/R 5.
    const ur = 6 / Math.sqrt(26), ux = ur * 5;
    expect(c.regulationPct).toBeCloseTo(0.8 * (ur * 0.9 + ux * Math.sqrt(1 - 0.81)), 9);
    expect(c.regulationPct).toBeCloseTo(2.9, 2);
  });
  it('2000 kVA, 6 %: FLC 2886.75 A, 50.52 kA; a second one in parallel doubles the fault', () => {
    const c = transformerChecks(project(), project().boards[0], 2000, 0, 1, 6);
    expect(c.flcA).toBeCloseTo(2886.75, 2);
    expect(c.faultKa).toBeCloseTo(50.52, 2);
    expect(c.regulationPct).toBe(0); // no load
    const own = transformerChecks(project(), project().boards[0], 1000, 0, 1, 6);
    const twin = transformerChecks(project(), project().boards[0], 1000, 0, 1, 6, [{ r: 0.0096 / Math.sqrt(26), x: (0.0096 / Math.sqrt(26)) * 5 }]);
    expect(twin.faultKa).toBeCloseTo(own.faultKa * 2, 9);
  });
  it('the busbar and breaker checks compare with FLC and the fault', () => {
    const board: Board = { id: 'MDB', name: 'MDB', sourceKva: 1000, sourceImpedancePct: 6, ratedCurrentA: 1600 };
    const p = project([feeder({ breakerIcuKa: 25 }), feeder({ id: 'F2', breakerIcuKa: 50 })], [board]);
    const c = transformerChecks(p, board, 1000, 800, 0.9, 6);
    expect(c.busbarOk).toBe(true);
    expect(c.minIcuKa).toBe(25);
    expect(c.icuOk).toBe(false); // 25 kA < 25.26 kA
    expect(transformerChecks(p, { ...board, ratedCurrentA: 1250 }, 1000, 800, 0.9, 6).busbarOk).toBe(false);
  });
});

describe('motor starting on a generator: ΔU = S_start / (S_start + S_gen / X′d)', () => {
  it('75 kW pf 0.85 DOL (6 ×) on a 500 kVA set: 20.93 %, above the 15 % limit', () => {
    const m = feeder({ loadKw: 75, loadType: 'motor' });
    expect(runningKva(m)).toBeCloseTo(75 / 0.85, 9);
    expect(startingKva(m)).toBeCloseTo((6 * 75) / 0.85, 9);
    expect(GENERATOR_XD_TRANSIENT_PCT).toBe(25);
    expect(motorStartDipPct(startingKva(m), 500)).toBeCloseTo(20.93, 2);
  });
  it('the same motor star-delta (2 ×): 8.11 %; soft starter (3 ×): 11.69 %', () => {
    expect(motorStartDipPct(startingKva(feeder({ loadKw: 75, loadType: 'motor', starter: 'SD' })), 500)).toBeCloseTo(8.11, 2);
    expect(motorStartDipPct(startingKva(feeder({ loadKw: 75, loadType: 'motor', starter: 'SS' })), 500)).toBeCloseTo(11.69, 2);
  });
  it('no starting load: no dip; running kVA guards a zero power factor', () => {
    expect(motorStartDipPct(0, 500)).toBe(0);
    expect(runningKva(feeder({ loadKw: 10, powerFactor: 0 }))).toBeCloseTo(100, 9);
  });
});

describe('busbar trunking factors', () => {
  it.each([[0, 1], [1, 1], [2, 0.9], [3, 0.9], [4, 0.8], [5, 0.8], [6, 0.7], [9, 0.7], [10, 0.6], [40, 0.6]])('IEC 61439 diversity for %i circuits: %f', (n, f) => {
    expect(iecDiversity(n)).toBe(f);
  });
  it.each([[40, 1], [45, 0.95], [50, 0.9], [30, 1.1], [20, 1.1], [80, 0.6], [100, 0.6]])('ambient %i °C: %f', (t, f) => {
    expect(ambientFactor(t)).toBeCloseTo(f, 9);
  });
});

describe('power factor correction (Qc = P (tan φ1 − tan φ2))', () => {
  it('500 kW from pf 0.80 to 0.95: Q1 375 kvar, Q2 164.34 kvar, bank 210.66 kvar', () => {
    const t = triangleFrom(500, 0.8, 0.95, 0.95);
    const tan2 = Math.tan(Math.acos(0.95));
    expect(t.q1).toBeCloseTo(375, 9);
    expect(t.q2).toBeCloseTo(500 * tan2, 9);
    expect(t.bankKvar).toBeCloseTo(500 * (0.75 - tan2), 9);
    expect(t.bankKvar).toBeCloseTo(210.66, 2);
    expect(t.s1).toBeCloseTo(625, 9);
    expect(t.phi1Deg).toBeCloseTo(36.87, 2);
  });
  it('already above the target: no bank', () => {
    expect(triangleFrom(500, 0.97, 0.97, 0.95).bankKvar).toBe(0);
  });
  it('steps switched: 9 × 25 kvar reach 0.95; with only 8 steps the most that stay lagging', () => {
    expect(operatingState(500, 375, 10, 25, 0.95)).toEqual({ k: 9, reached: true });
    expect(operatingState(500, 375, 8, 25, 0.95)).toEqual({ k: 8, reached: false });
    expect(operatingState(500, 100, 8, 25, 0.95)).toEqual({ k: 0, reached: true }); // pf 0.98 already
  });
  it('never leading: 50 kvar of load with 75 kvar steps switches none', () => {
    expect(operatingState(10, 50, 4, 75, 0.95)).toEqual({ k: 0, reached: false });
    expect(operatingState(0, 0, 4, 25, 0.95)).toEqual({ k: 0, reached: true });
  });
  it.each([
    [400, 0, 440],
    [415, 0, 440],
    [400, 7, 460],
    [400, 14, 525],
    [480, 7, 550]
  ])('capacitor rating at %i V, %i %% detuning: %i V (1.05·U/(1 − p), next standard)', (u, p, v) => {
    expect(capVoltage(u, p)).toBe(v);
    expect(v).toBeGreaterThanOrEqual((1.05 * u) / (1 - p / 100));
  });
  // FINDING (docs/notes/Future development/Calc test findings 2 - 2026-12-06.md, F3): above the largest standard
  // rating the result falls back to 690 V even when 1.05·U/(1 − p) needs more (690 V system: 724.5 V; with 7 %: 779 V).
  it.todo('capVoltage flags a required rating above 690 V instead of returning 690 V');
  it('non-linear share: lighting counted at half, linear motors not at all', () => {
    const p = project([
      feeder({ id: 'L', loadKw: 20, loadType: 'lighting' }),
      feeder({ id: 'IT', loadKw: 30, loadType: 'it' }),
      feeder({ id: 'M', loadKw: 50, loadType: 'motor' }),
      feeder({ id: 'C', loadKw: 0, kvar: 50, loadType: 'capacitor' })
    ]);
    expect(harmonicShare(p, new Set(['MDB']))).toBeCloseTo((10 + 30) / 100, 9);
    expect(harmonicShare(project(), new Set(['MDB']))).toBe(0);
  });
});

describe('transformers in parallel (load share by kVA / uk)', () => {
  const boards: Board[] = [
    { id: 'MDB-1', name: 'MDB-1', sourceKva: 1000, sourceImpedancePct: 6 },
    { id: 'MDB-2', name: 'MDB-2', sourceKva: 1600, sourceImpedancePct: 6.25 }
  ];
  const p = project(
    [feeder({ id: 'A', boardId: 'MDB-1', loadKw: 400 }), feeder({ id: 'B', boardId: 'MDB-2', loadKw: 600 })],
    boards,
    { ties: [{ id: 'T1', a: 'MDB-1', b: 'MDB-2', ratingA: 2500, closed: true }] }
  );
  it('the joined demand shares 1000/6 : 1600/6.25 and the busbar fault is the sum of both (64.06 kA)', () => {
    const [g] = parallelOperation(p);
    expect(g.boards).toEqual(['MDB-1', 'MDB-2']);
    const [t1, t2] = g.transformers;
    expect(t1.shareKva + t2.shareKva).toBeCloseTo(g.demandKva, 9);
    expect(t1.shareKva / t2.shareKva).toBeCloseTo(1000 / 6 / (1600 / 6.25), 9);
    expect(t1.loadingPct).toBeCloseTo((t1.shareKva / 1000) * 100, 9);
    expect(g.faultKA).toBeCloseTo(25.26 + 38.8, 1);
  });
  it('an open coupler: no parallel group', () => {
    expect(parallelOperation({ ...p, ties: [{ ...p.ties![0], closed: false }] })).toEqual([]);
  });
});
