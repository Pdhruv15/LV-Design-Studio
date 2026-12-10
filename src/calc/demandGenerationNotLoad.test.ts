import { describe, expect, it } from 'vitest';
import { boardDemandKw } from './electrical';
import { boardPhaseKw } from './loadSchedule';
import { phaseBalance } from './phaseBalance';
import { boardTotals } from './summary';
import { voltageDropFigures } from './voltageDrop';
import { feederPhaseKw } from '../model/phases';
import type { Board, Feeder, Project } from '../types';

// A PV, battery or wind circuit is not a load: the board's demand, its phase demand and its phase balance leave it out,
// as the board totals (boardTotals) and transformer sizing already do.
const feeder = (over: Partial<Feeder>): Feeder => ({ id: 'F', boardId: 'SMDB-1', name: 'F', loadKw: 0, demandFactor: 1, powerFactor: 0.85, lengthM: 20, cableCsaMm2: 35, cores: 4, breakerRatingA: 200, breakerIcuKa: 36, ...over });
const boards = (): Board[] => [{ id: 'MDB-1', name: 'Main', sourceKva: 1000, sourceImpedancePct: 6 }, { id: 'SMDB-1', name: 'Sub', upstreamId: 'MDB-1' }];
const C1 = feeder({ id: 'C1', boardId: 'MDB-1', feedsBoardId: 'SMDB-1', cableCsaMm2: 240, lengthM: 50 });
const LOADS = [feeder({ id: 'L1', loadKw: 60, demandFactor: 0.8 }), feeder({ id: 'L2', loadKw: 10, powerFactor: 0.95, cores: 2, phase: 'R', cableCsaMm2: 4, breakerRatingA: 32 })];
const project = (feeders: Feeder[]): Project => ({ name: 'T', voltageV: 400, frequencyHz: 50, ambientC: 40, vdLimitPct: 4, updatedAt: '', boards: boards(), feeders });

describe('board demand and phase balance: generation is not a load', () => {
  for (const [kind, gen] of [
    ['PV', feeder({ id: 'G1', loadKw: 50, powerFactor: 1, generation: true, loadType: 'pv', cores: 2, phase: 'Y', cableCsaMm2: 16 })],
    ['battery', feeder({ id: 'G1', loadKw: 50, powerFactor: 0.95, generation: true, genKind: 'battery' })],
    ['wind', feeder({ id: 'G1', loadKw: 50, powerFactor: 0.9, generation: true, genKind: 'wind' })]
  ] as const) {
    it(`a ${kind} circuit leaves the demand, phase demand and phase balance as the loads alone give them`, () => {
      const without = project([C1, ...LOADS]), withGen = project([C1, ...LOADS, gen]);
      for (const id of ['MDB-1', 'SMDB-1']) {
        expect(boardDemandKw(withGen, id)).toBeCloseTo(boardDemandKw(without, id), 9);
        expect(boardDemandKw(withGen, id)).toBeCloseTo(boardTotals(withGen, id).demandKw, 9);
        const a = boardPhaseKw(withGen, id), b = boardPhaseKw(without, id);
        const pa = phaseBalance(withGen, id), pb = phaseBalance(without, id);
        for (const ph of ['R', 'Y', 'B'] as const) {
          expect(a[ph]).toBeCloseTo(b[ph], 9);
          expect(pa.currentA[ph]).toBeCloseTo(pb.currentA[ph], 9);
        }
        expect(pa.neutralA).toBeCloseTo(pb.neutralA, 9);
      }
      expect(voltageDropFigures(withGen).rows.C1.loadKw).toBeCloseTo(voltageDropFigures(without).rows.C1.loadKw, 9);
      // The incomer's phase demand follows; the generation circuit's own row still shows its kW.
      expect(feederPhaseKw(withGen, C1)).toEqual(feederPhaseKw(without, C1));
      const own = feederPhaseKw(withGen, gen);
      expect(own.R + own.Y + own.B).toBeCloseTo(50, 9);
    });
  }

  it('demand matches the hand figure: 60 kW × 0.8 + 10 kW', () => {
    const p = project([C1, ...LOADS, feeder({ id: 'PV', loadKw: 100, powerFactor: 1, generation: true, loadType: 'pv' })]);
    expect(boardDemandKw(p, 'MDB-1')).toBeCloseTo(58, 9);
    expect(boardPhaseKw(p, 'SMDB-1')).toEqual({ R: 16 + 10, Y: 16, B: 16 });
  });

  it('a board with only generation has no demand', () => {
    const p = project([C1, feeder({ id: 'PV', loadKw: 100, powerFactor: 1, generation: true, loadType: 'pv' })]);
    expect(boardDemandKw(p, 'SMDB-1')).toBe(0);
    expect(boardPhaseKw(p, 'SMDB-1')).toEqual({ R: 0, Y: 0, B: 0 });
    expect(phaseBalance(p, 'SMDB-1').neutralA).toBe(0);
  });
});
