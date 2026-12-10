import { describe, expect, it } from 'vitest';
import { sizeRiser, type BusRiser } from './busbar';
import { getCable } from './cableTable';
import { upstreamVoltageDropPct } from './electrical';
import { voltageDropFigures } from './voltageDrop';
import { DEFAULT_RISE_LIGHT_LOAD_PCT, riseLightLoadPct, riseLimitBoardId, riseLimitPct, signedPct, vdCases } from './voltageRise';
import { setRiseLimit } from '../model/supplyEdit';
import { anonymizeProject } from '../model/anonymize';
import { incomerDeviceOf, type Board, type Feeder, type Project } from '../types';

// A hand calculation written without the app's drop helpers: R from the table's own R20 × 1.2 (no conductor temperature set), X from the
// table, ΔU % = 100 (R P + X Q) ÷ U² with the cable's length in km.
const U = 415;
const rOhm = (csa: number, m: number) => (getCable(csa).rOhmPerKm20C * 1.2 * m) / 1000;
const xOhm = (csa: number, m: number) => (getCable(csa).xOhmPerKm * m) / 1000;
const pct = (csa: number, m: number, pKw: number, qKvar = 0) => (100 * (rOhm(csa, m) * pKw * 1000 + xOhm(csa, m) * qKvar * 1000)) / (U * U);

const feeder = (over: Partial<Feeder>): Feeder => ({ id: 'F', boardId: 'SMDB-1', name: 'F', loadKw: 0, demandFactor: 1, powerFactor: 0.85, lengthM: 20, cableCsaMm2: 35, cores: 4, breakerRatingA: 200, breakerIcuKa: 36, ...over });
const boards = (): Board[] => [{ id: 'MDB-1', name: 'Main', sourceKva: 1000, sourceImpedancePct: 6 }, { id: 'SMDB-1', name: 'Sub', upstreamId: 'MDB-1' }];
const C1 = feeder({ id: 'C1', boardId: 'MDB-1', feedsBoardId: 'SMDB-1', cableCsaMm2: 240, lengthM: 50 });
const LOAD = feeder({ id: 'L1', loadKw: 200, powerFactor: 0.85, cableCsaMm2: 120 });
const PV = feeder({ id: 'PV-1', loadKw: 100, powerFactor: 1, generation: true, loadType: 'pv', lengthM: 10, cableCsaMm2: 70 });
const project = (over: Partial<Project> = {}, feeders: Feeder[] = [C1, LOAD, PV]): Project => ({
  name: 'T', voltageV: U, frequencyHz: 50, ambientC: 40, vdLimitPct: 4, updatedAt: '', boards: boards(), feeders, ...over
});

describe('PV rise case: the two cases', () => {
  it('no PV, battery or wind drawn: no cases, and the figures are what they were', () => {
    const p = project({}, [C1, LOAD]);
    expect(vdCases(p)).toBeUndefined();
    expect(voltageDropFigures(p).boardPct['SMDB-1']).toBeCloseTo(upstreamVoltageDropPct(p, 'SMDB-1'), 9);
  });

  it('a battery or a wind circuit shows the cases too', () => {
    for (const genKind of ['battery', 'wind'] as const) expect(vdCases(project({}, [C1, LOAD, { ...PV, genKind }]))?.generation).toEqual(['PV-1']);
  });

  it('with no load, the rise at the SMDB is R·P ÷ U² of the cable, from the hand calculation', () => {
    const c = vdCases(project({ vdRiseLightLoadPct: 0 }))!;
    expect(c.rise.boardPct['SMDB-1']).toBeCloseTo(pct(240, 50, 100), 6);
    expect(c.rise.boardPct['SMDB-1']).toBeGreaterThan(0.2);
    expect(c.rise.boardPct['MDB-1']).toBeCloseTo(0, 9);
    // The PV circuit's own cable adds to the rise at its terminals, the worst point.
    expect(c.terminalPct['PV-1']).toBeCloseTo(pct(240, 50, 100) + pct(70, 10, 100), 6);
    expect(c.rise.worstPct).toBeCloseTo(c.terminalPct['PV-1'], 9);
    expect(c.rise.worstAt).toBe('PV-1');
    expect(c.boardId).toBe('SMDB-1');
  });

  it('light load at 10 % takes the load drop off the rise; 0 % gives a larger rise', () => {
    const tan = Math.tan(Math.acos(0.85));
    const light = vdCases(project())!;
    expect(riseLightLoadPct(project())).toBe(DEFAULT_RISE_LIGHT_LOAD_PCT);
    expect(light.rise.loadPct).toBe(10);
    expect(light.rise.boardPct['SMDB-1']).toBeCloseTo(pct(240, 50, 100) - pct(240, 50, 20, 20 * tan), 6);
    const none = vdCases(project({ vdRiseLightLoadPct: 0 }))!;
    expect(none.rise.boardPct['SMDB-1']).toBeGreaterThan(light.rise.boardPct['SMDB-1']);
    expect(vdCases(project({ vdRiseLightLoadPct: 50 }))!.rise.boardPct['SMDB-1']).toBeLessThan(light.rise.boardPct['SMDB-1']);
  });

  it('a power factor below 1 exports reactive power too, which raises the voltage more', () => {
    const tan = Math.tan(Math.acos(0.9));
    const c = vdCases(project({ vdRiseLightLoadPct: 0 }, [C1, LOAD, { ...PV, powerFactor: 0.9 }]))!;
    expect(c.rise.boardPct['SMDB-1']).toBeCloseTo(pct(240, 50, 100, 100 * tan), 6);
  });

  it('the Drop case is the full load with the PV off: the drop the calculation gives without it, shown negative', () => {
    const tan = Math.tan(Math.acos(0.85));
    const c = vdCases(project())!;
    expect(c.drop.boardPct['SMDB-1']).toBeCloseTo(-pct(240, 50, 200, 200 * tan), 6);
    expect(c.drop.boardPct['MDB-1']).toBeCloseTo(0, 9);
    expect(c.drop.loadPct).toBe(100);
    expect(c.dropOk).toBe(true);
    expect(c.drop.worstPct).toBeLessThanOrEqual(c.drop.boardPct['SMDB-1']);
    expect(vdCases({ ...project(), vdLimitPct: 0.1 })!.dropOk).toBe(false);
  });

  it('the rise limit: absent = no limit set; below the rise = fail; above = pass', () => {
    const base = project({ vdRiseLightLoadPct: 0 });
    expect(riseLimitPct(base)).toBeUndefined();
    expect(vdCases(base)!.riseOk).toBeUndefined();
    const worst = vdCases(base)!.rise.worstPct;
    const withLimit = (v: number): Project => ({ ...base, boards: base.boards.map((b) => (b.id === 'MDB-1' ? setRiseLimit(b, v) : b)) });
    expect(vdCases(withLimit(worst - 0.05))!.riseOk).toBe(false);
    expect(vdCases(withLimit(worst + 0.05))!.riseOk).toBe(true);
    expect(vdCases(withLimit(worst + 0.05))!.riseLimitPct).toBeCloseTo(worst + 0.05, 9);
  });

  it('the rise limit lives on a first board, not in a supply block', () => {
    const p = project();
    expect(riseLimitBoardId(p)).toBe('MDB-1');
    const set = setRiseLimit(p.boards[0], 3);
    expect(set.riseLimitPct).toBe(3);
    expect(set.supply).toBeUndefined();
    expect(setRiseLimit(set, undefined)).toEqual(p.boards[0]);
    expect(riseLimitBoardId({ ...p, boards: [{ id: 'MDB-1', name: 'Main' }, p.boards[1]] })).toBe('MDB-1');
  });

  it('a transformer board with a rise limit set still has no supply block and keeps its incomer device', () => {
    const tx = boards()[0], set = setRiseLimit(tx, 3);
    expect(set.supply).toBeUndefined();
    expect(incomerDeviceOf(set)).toBe(incomerDeviceOf(tx));
  });

  it('a blank or negative light load falls back to 10 %; 0 is kept', () => {
    expect(riseLightLoadPct(project({ vdRiseLightLoadPct: 0 }))).toBe(0);
    expect(riseLightLoadPct({ vdRiseLightLoadPct: -5 })).toBe(10);
    expect(riseLightLoadPct({})).toBe(10);
  });

  it('prints a rise with a plus and a drop with a minus sign', () => {
    expect(signedPct(0.314)).toBe('+0.31');
    expect(signedPct(-0.644)).toBe('−0.64');
  });

  it('the new fields are kept by anonymize', () => {
    const p = project({ vdRiseLightLoadPct: 25, boards: [{ ...boards()[0], riseLimitPct: 2.5 }, boards()[1]] });
    const a = anonymizeProject(p).project;
    expect(a.vdRiseLightLoadPct).toBe(25);
    expect(a.boards[0].riseLimitPct).toBe(2.5);
  });
});

describe('PV rise case: busbar risers and in-line transformers on the path', () => {
  it('an in-line transformer takes (P·uR + Q·uX) ÷ Sn of the export off its regulation', () => {
    const inc = { ...C1, inlineTx: { sourceKva: 500, sourceImpedancePct: 6, sourceXr: 4 } };
    const c = vdCases(project({ vdRiseLightLoadPct: 0 }, [inc, PV]))!;
    const uR = 6 / Math.sqrt(1 + 4 * 4);
    expect(c.rise.boardPct['SMDB-1']).toBeCloseTo(pct(240, 50, 100) + (100 * uR) / 500, 6);
    // Without the transformer, only the cable.
    expect(vdCases(project({ vdRiseLightLoadPct: 0 }, [C1, PV]))!.rise.boardPct['SMDB-1']).toBeCloseTo(pct(240, 50, 100), 6);
  });

  it('a busbar riser: each section carries the export of every board tapped at or above it', () => {
    const bs: Board[] = [{ id: 'MDB-1', name: 'Main', sourceKva: 1000, sourceImpedancePct: 6 }, { id: 'DB-1', name: 'L1', upstreamId: 'MDB-1' }, { id: 'DB-2', name: 'L2', upstreamId: 'MDB-1' }];
    const tap = (id: string) => feeder({ id: `T-${id}`, boardId: 'MDB-1', feedsBoardId: id, cableCsaMm2: 35, lengthM: 5 });
    const pv = feeder({ id: 'PV-2', boardId: 'DB-2', loadKw: 50, powerFactor: 1, generation: true, loadType: 'pv', lengthM: 10, cableCsaMm2: 16 });
    const riser: BusRiser = { id: 'R1', name: 'R1', sourceBoardId: 'MDB-1', material: 'cu', feedM: 10, floorHeightM: 3, offsetFloors: 0, floorHeights: 'one', elementM: 3, elbows: 0,
      floors: [{ id: 'F1', name: 'L1', boardId: 'DB-1', kw: 0, pf: 0.9 }, { id: 'F2', name: 'L2', boardId: 'DB-2', kw: 0, pf: 0.9 }] };
    const p = project({ vdRiseLightLoadPct: 0, boards: bs, busRisers: [riser] }, [tap('DB-1'), tap('DB-2'), pv]);
    const type = sizeRiser(p, riser).type!;
    const bus = (m: number, kw: number) => (100 * 1000 * m * ((type.rMohmPerM * 1.2) / 1000) * kw) / (U * U);
    const c = vdCases(p)!;
    // DB-2: the feed (10 m) and the rise to L2 (0 m to L1, 3 m on) carry its 50 kW; then its own tap-off cable.
    expect(c.rise.boardPct['DB-2']).toBeCloseTo(bus(13, 50) + pct(35, 5, 50), 6);
    // DB-1, below the PV floor: only the feed carries the export; its own cable carries none.
    expect(c.rise.boardPct['DB-1']).toBeCloseTo(bus(10, 50), 6);
    // Without the riser, only the tap-off cable.
    expect(vdCases({ ...p, busRisers: [] })!.rise.boardPct['DB-2']).toBeCloseTo(pct(35, 5, 50), 6);
  });
});
