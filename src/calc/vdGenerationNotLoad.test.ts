import { describe, expect, it } from 'vitest';
import { getCable } from './cableTable';
import { designCurrentA, incomerBasis, upstreamVoltageDropPct } from './electrical';
import { voltageDropFigures } from './voltageDrop';
import type { Board, Feeder, Project } from '../types';

// A PV, battery or wind circuit is not a load: the voltage drop of the cables above it is worked at full load with generation off.
// The design current of those cables keeps generation counted, as cable sizing always has.
const U = 415;
// Hand calculation: ΔU % = 100 · L (R P + X Q) ÷ U², R from the table's R20 × 1.2 (no conductor temperature set).
const pct = (csa: number, m: number, pKw: number, qKvar: number) =>
  (100 * ((getCable(csa).rOhmPerKm20C * 1.2 * m) / 1000 * pKw * 1000 + (getCable(csa).xOhmPerKm * m) / 1000 * qKvar * 1000)) / (U * U);

const feeder = (over: Partial<Feeder>): Feeder => ({ id: 'F', boardId: 'SMDB-1', name: 'F', loadKw: 0, demandFactor: 1, powerFactor: 0.85, lengthM: 20, cableCsaMm2: 35, cores: 4, breakerRatingA: 200, breakerIcuKa: 36, ...over });
const boards = (): Board[] => [{ id: 'MDB-1', name: 'Main', sourceKva: 1000, sourceImpedancePct: 6 }, { id: 'SMDB-1', name: 'Sub', upstreamId: 'MDB-1' }];
const C1 = feeder({ id: 'C1', boardId: 'MDB-1', feedsBoardId: 'SMDB-1', cableCsaMm2: 240, lengthM: 50 });
const LOAD = feeder({ id: 'L1', loadKw: 200, powerFactor: 0.85, cableCsaMm2: 120 });
const project = (feeders: Feeder[]): Project => ({ name: 'T', voltageV: U, frequencyHz: 50, ambientC: 40, vdLimitPct: 4, updatedAt: '', boards: boards(), feeders });

describe('voltage drop: generation is not a load', () => {
  for (const [kind, gen] of [
    ['PV', feeder({ id: 'G1', loadKw: 100, powerFactor: 1, generation: true, loadType: 'pv', cableCsaMm2: 70 })],
    ['battery', feeder({ id: 'G1', loadKw: 100, powerFactor: 0.95, generation: true, genKind: 'battery', cableCsaMm2: 70 })],
    ['wind', feeder({ id: 'G1', loadKw: 100, powerFactor: 0.9, generation: true, genKind: 'wind', cableCsaMm2: 70 })]
  ] as const) {
    it(`a ${kind} circuit below the incomer leaves its drop as the loads alone give it`, () => {
      const without = project([C1, LOAD]), withGen = project([C1, LOAD, gen]);
      expect(incomerBasis(C1, withGen).vd.pct).toBeCloseTo(incomerBasis(C1, without).vd.pct, 9);
      expect(upstreamVoltageDropPct(withGen, 'SMDB-1')).toBeCloseTo(upstreamVoltageDropPct(without, 'SMDB-1'), 9);
      expect(voltageDropFigures(withGen).rows.C1.vdPct).toBeCloseTo(voltageDropFigures(without).rows.C1.vdPct, 9);
      // The cable's design current still counts it.
      expect(designCurrentA(C1, withGen)).toBeGreaterThan(designCurrentA(C1, without) + 1);
    });
  }

  it('the drop matches the hand calculation of the 200 kW load at pf 0.85', () => {
    const q = 200 * Math.tan(Math.acos(0.85));
    expect(incomerBasis(C1, project([C1, LOAD, feeder({ id: 'PV', loadKw: 100, powerFactor: 1, generation: true, loadType: 'pv' })])).vd.pct).toBeCloseTo(pct(240, 50, 200, q), 6);
  });

  it('a board with only generation below it shows no drop on its incomer', () => {
    const p = project([C1, feeder({ id: 'PV', loadKw: 100, powerFactor: 1, generation: true, loadType: 'pv' })]);
    expect(incomerBasis(C1, p).vd.pct).toBeCloseTo(0, 9);
  });
});
