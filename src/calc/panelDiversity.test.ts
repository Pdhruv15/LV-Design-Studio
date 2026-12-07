import { describe, expect, it } from 'vitest';
import { boardDemandKw, designCurrentA } from './electrical';
import { boardTotals } from './summary';
import { boardPhasePQ } from './loadSchedule';
import type { Feeder, Project } from '../types';

const SQRT3 = Math.sqrt(3);
const feeder = (over: Partial<Feeder>): Feeder => ({
  id: 'F', boardId: 'MDB', name: 'F', loadKw: 10, demandFactor: 1, powerFactor: 1,
  lengthM: 30, cableCsaMm2: 95, cores: 4, breakerRatingA: 250, breakerIcuKa: 50, ...over
});

// MDB (DF 0.9) -> SMDB (DF 0.8) -> loads 100 kW x 0.5 (=50) and 50 kW x 1 (=50); MDB also has 20 kW direct.
const make = (on: boolean | undefined, smdbDf: number | null = 0.8, mdbDf: number | null = 0.9): Project => ({
  name: 'T', voltageV: 400, frequencyHz: 50, ambientC: 45, vdLimitPct: 4, updatedAt: '', panelDiversityInIb: on,
  boards: [
    { id: 'MDB', name: 'Main', sourceKva: 1000, sourceImpedancePct: 5, mdDemandFactor: mdbDf ?? undefined },
    { id: 'SMDB', name: 'Sub', upstreamId: 'MDB', mdDemandFactor: smdbDf ?? undefined }
  ],
  feeders: [
    feeder({ id: 'INC', boardId: 'MDB', feedsBoardId: 'SMDB' }),
    feeder({ id: 'A', boardId: 'SMDB', loadKw: 100, demandFactor: 0.5 }),
    feeder({ id: 'B', boardId: 'SMDB', loadKw: 50 }),
    feeder({ id: 'C', boardId: 'MDB', loadKw: 20 })
  ]
});
const ib = (kw: number) => (kw * 1000) / (SQRT3 * 400);

describe('panel diversity in the incomer current', () => {
  it('off (unset or false): board DF is ignored', () => {
    for (const on of [undefined, false]) {
      const p = make(on);
      expect(boardDemandKw(p, 'SMDB')).toBeCloseTo(100, 9);
      expect(boardDemandKw(p, 'MDB')).toBeCloseTo(120, 9);
      expect(boardTotals(p, 'MDB').demandKw).toBeCloseTo(120, 9);
      expect(designCurrentA(p.feeders[0], p)).toBeCloseTo(ib(100), 6);
    }
  });
  it('on: the incomer carries demand x the board DF, and boards above add the reduced figure', () => {
    const p = make(true);
    expect(boardDemandKw(p, 'SMDB')).toBeCloseTo(80, 9);
    expect(designCurrentA(p.feeders[0], p)).toBeCloseTo(ib(80), 6);
    expect(boardTotals(p, 'SMDB').demandKw).toBeCloseTo(80, 9);
    expect(boardTotals(p, 'SMDB').connectedKw).toBe(150);
    // nested: (80 from SMDB + 20 direct) x 0.9
    expect(boardDemandKw(p, 'MDB')).toBeCloseTo(90, 9);
    expect(boardTotals(p, 'MDB').demandKw).toBeCloseTo(90, 9);
    const ph = boardPhasePQ(p, 'MDB');
    expect(ph.R.p + ph.Y.p + ph.B.p).toBeCloseTo(90, 9);
  });
  it('DF 1 or no DF typed on the board: unchanged', () => {
    expect(boardDemandKw(make(true, 1, 1), 'MDB')).toBeCloseTo(120, 9);
    const p = make(true, null, null);
    expect(boardDemandKw(p, 'MDB')).toBeCloseTo(120, 9);
    expect(designCurrentA(p.feeders[0], p)).toBeCloseTo(ib(100), 6);
  });
});
