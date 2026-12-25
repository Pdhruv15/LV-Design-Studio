import { describe, expect, it } from 'vitest';
import { boardDemandKw, designCurrentA } from './electrical';
import { boardTotals } from './summary';
import { boardPhasePQ } from './loadSchedule';
import { panelSummary } from './panelDemand';
import { newRiser, sizeRiser } from './busbar';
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

describe('panel diversity: one demand on the form, the riser and the network', () => {
  it('the MD form of every board is its network demand', () => {
    const p = make(true);
    for (const b of p.boards) expect(panelSummary(p, b).mdlKw).toBeCloseTo(boardDemandKw(p, b.id), 0);
    // Not connected load x the main board's own factor (170 x 0.9 = 153 kW).
    expect(panelSummary(p, p.boards[0]).mdlKw).toBeCloseTo(90, 0);
  });
  it('option off: the form stays TCL x the typed factor', () => {
    const p = make(undefined);
    expect(panelSummary(p, p.boards[0])).toMatchObject({ tclKw: 170, df: 0.9 });
  });
  it('a busbar riser takes a floor at its board’s calculated demand', () => {
    const p = make(true);
    const r = sizeRiser(p, { ...newRiser('R1', 'MDB'), diversity: 0.9, floors: [{ id: 'L1', name: 'L1', boardId: 'SMDB' }] });
    expect(r.connectedKw).toBeCloseTo(80, 0);
    expect(r.notes).toContain("Diversity 0.9 (typed) on top of the boards' own calculated demand");
    // A typical floor with two factored boards below its own: both factors count.
    const three: Project = { ...p, boards: [...p.boards, { id: 'FLAT', name: 'Flat', upstreamId: 'SMDB', mdDemandFactor: 0.5 }],
      feeders: [...p.feeders, feeder({ id: 'INF', boardId: 'SMDB', feedsBoardId: 'FLAT' }), feeder({ id: 'D', boardId: 'FLAT', loadKw: 40 })] };
    expect(sizeRiser(three, { ...newRiser('R1', 'MDB'), floors: [{ id: 'L1', name: 'L1', boardId: 'SMDB' }] }).connectedKw).toBeCloseTo((100 + 20) * 0.8, 0);
  });
  it('the board’s factor reduces its loads, not its capacitor bank', () => {
    const p: Project = { ...make(true), boards: [{ id: 'MDB', name: 'Main', sourceKva: 1000, mdDemandFactor: 0.5 }],
      feeders: [feeder({ id: 'A', loadKw: 600, powerFactor: 0.8 }), feeder({ id: 'PFC', loadKw: 0, kvar: 100, cores: 3 })] };
    // 300 kW, 225 kvar less the whole 100 kvar.
    expect(boardTotals(p, 'MDB')).toMatchObject({ demandKw: 300 });
    expect(boardTotals(p, 'MDB').demandKvar).toBeCloseTo(125, 6);
    const ph = boardPhasePQ(p, 'MDB');
    expect(ph.R.q + ph.Y.q + ph.B.q).toBeCloseTo(125, 6);
  });
});
