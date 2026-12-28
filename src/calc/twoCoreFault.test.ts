import { describe, expect, it } from 'vitest';
import { evaluateFeeder, upstreamNeutralZ } from './electrical';
import { faultPointResult } from './faultPoints';
import { phaseNeutralFault } from './phaseNeutral';
import type { Board, Feeder, Project } from '../types';

const feeder = (over: Partial<Feeder>): Feeder => ({
  id: 'C1', boardId: 'DB', name: 'Lights', loadKw: 2, demandFactor: 1, powerFactor: 0.9, lengthM: 20,
  cableCsaMm2: 2.5, cores: 2, breakerRatingA: 16, breakerIcuKa: 10, ...over
});
const incomer = feeder({ id: 'INC', boardId: 'MDB', feedsBoardId: 'DB', loadKw: 0, lengthM: 100, cableCsaMm2: 95, cores: 4, breakerRatingA: 200 });
const mdb: Board = { id: 'MDB', name: 'M', sourceKva: 1000, sourceImpedancePct: 5 };
const project = (feeders: Feeder[], boards: Board[] = [mdb, { id: 'DB', name: 'D', upstreamId: 'MDB' }]): Project => ({
  name: 'T', voltageV: 400, frequencyHz: 50, ambientC: 40, vdLimitPct: 4, updatedAt: '', boards, feeders
});

// 95 mm² copper: R20 = 0.193, X = 0.075 Ω/km.
describe('neutral return above a 2-core circuit', () => {
  it('is nothing at a board on the transformer, and the incomer cable below it (halved for two runs)', () => {
    const p = project([incomer, feeder({})]);
    expect(upstreamNeutralZ(p, 'MDB', 'max')).toEqual({ r: 0, x: 0 });
    expect(upstreamNeutralZ(p, 'DB', 'max').r).toBeCloseTo(0.0193, 9);
    expect(upstreamNeutralZ(p, 'DB', 'max').x).toBeCloseTo(0.0075, 9);
    expect(upstreamNeutralZ(p, 'DB', 'min').r).toBeCloseTo(0.0193 * 1.24, 9);
    expect(upstreamNeutralZ(p, 'DB', 'min').x).toBeCloseTo(0.0075, 9);
    expect(upstreamNeutralZ(project([{ ...incomer, parallel: 2 }]), 'DB', 'max').r).toBeCloseTo(0.00965, 9);
  });

  it('stops at an in-line transformer: its secondary has its own star point', () => {
    const boards: Board[] = [mdb, { id: 'SMDB', name: 'S', upstreamId: 'MDB' }, { id: 'DB', name: 'D', upstreamId: 'SMDB' }];
    const upper = { ...incomer, id: 'INC1', feedsBoardId: 'SMDB' }, lower = { ...incomer, boardId: 'SMDB' };
    expect(upstreamNeutralZ(project([upper, lower], boards), 'DB', 'max').r).toBeCloseTo(0.0386, 9);
    const withTx = { ...lower, inlineTx: { sourceKva: 100, sourceImpedancePct: 4 } };
    expect(upstreamNeutralZ(project([upper, withTx], boards), 'DB', 'max').r).toBeCloseTo(0.0193, 9);
  });

  it('counts the incoming cable of a first board on an LV supply', () => {
    const board: Board = { id: 'DB', name: 'D', supply: { faultKa: 20, incomer: { cableCsaMm2: 95, lengthM: 100 } } };
    expect(upstreamNeutralZ(project([feeder({})], [board]), 'DB', 'max').r).toBeCloseTo(0.0193, 9);
  });

  it('ends on a supply loop instead of running for ever', () => {
    const boards: Board[] = [{ id: 'A', name: 'A', upstreamId: 'DB' }, { id: 'DB', name: 'D', upstreamId: 'A' }];
    const p = project([{ ...incomer, boardId: 'A' }, { ...incomer, id: 'INC2', boardId: 'DB', feedsBoardId: 'A' }], boards);
    expect(upstreamNeutralZ(p, 'DB', 'max').r).toBeCloseTo(0.0386, 9);
  });

  it('leaves the breaker fault and three-phase circuits as they were', () => {
    const two = feeder({}), three = feeder({ id: 'C2', cores: 4 }), p = project([incomer, two, three]);
    expect(evaluateFeeder(p, two).breakerFaultKA).toBe(evaluateFeeder(p, three).breakerFaultKA);
    // 3-phase end: R = 0.0015689 + 0.0193 + 0.1482, X = 0.0078446 + 0.0075 + 0.002 Ω → 1.05 × 230.94 / 0.16996 = 1.4267 kA
    expect(evaluateFeeder(p, three).endFaultKA).toBeCloseTo(1.4267, 2);
  });

  it('gives one figure for one fault: the cable end, the fault mark and the phase-neutral table', () => {
    const c = feeder({}), p = project([incomer, c]), ln = phaseNeutralFault(p, 'DB', c)!;
    const mark = faultPointResult(p, { id: 'F1', feederId: 'C1' });
    expect(evaluateFeeder(p, c).endFaultKA).toBeCloseTo(ln.maxKa, 9);
    expect(mark.ikKa).toBeCloseTo(ln.maxKa, 9);
    expect(mark.ikMinKa).toBeCloseTo(ln.minKa!, 9);
  });
});
