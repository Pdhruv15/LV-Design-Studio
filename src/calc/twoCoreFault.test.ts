import { describe, expect, it } from 'vitest';
import { circuitNeutralZ, evaluateFeeder, upstreamNeutralZ } from './electrical';
import { scFaultPointResult } from './scFromSld';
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

describe('2-core circuits in the short circuit study with an in-line transformer', () => {
  const c = feeder({}), F1 = { id: 'F1', feederId: 'C1' };
  const study = (over: Partial<Project> = {}, fs: Feeder[] = [incomer, c]): Project => ({ ...project(fs), purpose: 'shortCircuit', motorContribution: false, faultPoints: [F1], ...over });
  const tx = { ...incomer, inlineTx: { sourceKva: 400, sourceImpedancePct: 4 } };

  it('a mark at the cable end is line-to-neutral: hand calculation', () => {
    // 1000 kVA 5 % and 400 kVA 4 %, X/R 5, at 400 V: R = 0.0015689 + 0.0031379 Ω, X = 0.0078446 + 0.0156893 Ω
    // Cables, phase + neutral: R = 2 × 0.0193 + 2 × 0.1482 = 0.335 Ω, X = 2 × 0.0075 + 2 × 0.002 = 0.019 Ω
    // Maximum: |0.339707 + j0.042534| = 0.342359 Ω → 1.05 × 230.94 / 0.342359 = 0.7083 kA
    // Minimum: R = 0.0047068 + 1.24 × 0.335 = 0.420107 Ω → |Z| = 0.422255 Ω → 0.95 × 230.94 / 0.422255 = 0.5196 kA
    const p = study({}, [tx, c]), r = faultPointResult(p, F1);
    expect(r.ikKa).toBeCloseTo(0.7083, 4);
    expect(r.ikMinKa).toBeCloseTo(0.5196, 4);
    expect(r.ikKa).toBeCloseTo(phaseNeutralFault(p, 'DB', c)!.maxKa, 6);
    expect(r.ikKa).toBeCloseTo(evaluateFeeder(p, c).endFaultKA, 6);
  });

  it('gives the board-by-board figures on a network without one, at any distance', () => {
    for (const distanceM of [0, 5, 12.5, 20]) {
      const at = { ...F1, distanceM }, p = study({ faultPoints: [at] });
      const solver = scFaultPointResult(p, at), boards = faultPointResult(p, at);
      expect(solver.ikKa, `${distanceM} m`).toBeCloseTo(boards.ikKa, 6);
      expect(solver.ikMinKa, `${distanceM} m`).toBeCloseTo(boards.ikMinKa!, 6);
      expect(solver.ipKa, `${distanceM} m`).toBeCloseTo(boards.ipKa, 6);
    }
  });

  it('leaves a three-phase circuit as it was', () => {
    const three = feeder({ cores: 4 }), p = study({}, [incomer, three]);
    expect(scFaultPointResult(p, F1).ikKa).toBeCloseTo(evaluateFeeder(p, three).endFaultKA, 6);
  });

  it('a 2-core feeder with its own transformer returns to that transformer, not above it', () => {
    const boards: Board[] = [mdb, { id: 'DB', name: 'D', upstreamId: 'MDB' }, { id: 'SUB', name: 'S', upstreamId: 'DB' }];
    const own = feeder({ id: 'C1', feedsBoardId: 'SUB', inlineTx: { sourceKva: 50, sourceImpedancePct: 4 } });
    const p = study({ boards }, [incomer, own]);
    expect(circuitNeutralZ(p, own, 'max')).toEqual({ r: 0, x: 0 });
    expect(faultPointResult(p, F1).ikKa).toBeCloseTo(phaseNeutralFault(p, 'SUB')!.maxKa, 6);
  });
});
