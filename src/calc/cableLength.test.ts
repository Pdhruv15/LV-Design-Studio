import { describe, expect, it } from 'vitest';
import { cableImpedance, cableLengthM, evaluateFeeder, faultCurrentKA, impedanceToBoard, lengthMissing, selectCable, upstreamVoltageDropPct, voltageDropPct } from './electrical';
import { disconnectionLabel, evaluateEarthing, loopFigures } from './earthing';
import { minFaultAtBoardKa } from './minFault';
import { vdRow } from './voltageDrop';
import type { Board, Feeder, Project } from '../types';

// A negative or blank cable length is "length required": no drop, end fault or loop figure is worked out from it,
// and the circuit fails its checks instead of passing on a wrong figure (calc test findings F1, F2, 2026-12-06).

const feeder = (over: Partial<Feeder> = {}): Feeder => ({
  id: 'F1', boardId: 'MDB', name: 'Load', loadKw: 100, demandFactor: 1, powerFactor: 0.85, lengthM: 100,
  cableCsaMm2: 70, cores: 4, breakerRatingA: 250, breakerIcuKa: 50, ...over
});
const boards: Board[] = [{ id: 'MDB', name: 'MDB', sourceKva: 1000, sourceImpedancePct: 6 }, { id: 'SMDB', name: 'SMDB', upstreamId: 'MDB' }];
const project = (feeders: Feeder[]): Project => ({ name: 'T', voltageV: 400, frequencyHz: 50, ambientC: 40, vdLimitPct: 4, updatedAt: '', boards, feeders });
const BAD: [string, number][] = [['negative', -10], ['blank', NaN], ['infinite', Infinity]];

describe('cable length validation', () => {
  it('cableLengthM keeps zero and positive lengths and makes the rest NaN', () => {
    expect(cableLengthM(0)).toBe(0);
    expect(cableLengthM(123.4)).toBe(123.4);
    for (const [, l] of BAD) expect(cableLengthM(l)).toBeNaN();
    expect(cableLengthM(undefined as unknown as number)).toBeNaN();
    expect(lengthMissing({ lengthM: -1 })).toBe(true);
    expect(lengthMissing({ lengthM: 0 })).toBe(false);
  });
  it('a valid length is unchanged: 100 m × 70 mm² from 1000 kVA', () => {
    const f = feeder();
    const r = evaluateFeeder(project([f]), f);
    expect(r.vdPct).toBeCloseTo(2.32, 2);
    expect(r.endFaultKA).toBeCloseTo(7.23, 2);
    expect(r.lengthMissing).toBeUndefined();
    expect(evaluateEarthing(project([f]), f).lengthMissing).toBeUndefined();
  });
  it.each(BAD)('a %s length: no drop or end fault, the voltage drop fails', (_, lengthM) => {
    const f = feeder({ lengthM });
    const p = project([f]);
    expect(cableImpedance(70, lengthM).r).toBeNaN();
    expect(voltageDropPct(f, p)).toBeNaN();
    const r = evaluateFeeder(p, f);
    expect(r.vdPct).toBeNaN();
    expect(r.endFaultKA).toBeNaN();
    expect(r.breakerFaultKA).toBeCloseTo(25.26, 2); // the busbar level does not depend on this cable
    expect(r.vdStatus).toBe('bad');
    expect(r.status).toBe('bad');
    expect(r.lengthMissing).toBe(true);
    const row = vdRow(p, f);
    expect(row.vdPct).toBeNaN();
    expect(row.status).toBe('bad');
  });
  it.each(BAD)('a %s length: no Zs or If, disconnection not verified and failed', (_, lengthM) => {
    const f = feeder({ lengthM });
    const e = evaluateEarthing(project([f]), f);
    expect(e.zsOhm).toBeNaN();
    expect(e.faultA).toBeNaN();
    expect(e.lengthMissing).toBe(true);
    expect(e.disconnection).toBe('bad');
    expect(e.adiabatic).toBe('bad');
    expect(e.status).toBe('bad');
    expect(disconnectionLabel(e)).toBe('Not verified — cable length required');
    expect(loopFigures(e)).toEqual({ ze: '0.0096', zs: '—', fault: '—' });
  });
  it('a negative incomer length no longer raises the sub-board fault above the main board', () => {
    const inc = feeder({ id: 'I1', feedsBoardId: 'SMDB', lengthM: -10, cableCsaMm2: 240, breakerRatingA: 400 });
    const p = project([inc]);
    expect(faultCurrentKA(impedanceToBoard(p, 'SMDB'), 400)).toBeNaN();
    expect(minFaultAtBoardKa(p, 'SMDB')).toBeNaN();
    expect(upstreamVoltageDropPct(p, 'SMDB')).toBeNaN();
    const sub = feeder({ id: 'F2', boardId: 'SMDB' });
    const r = evaluateFeeder(project([inc, sub]), sub);
    expect(r.vdStatus).toBe('bad'); // its own cable is fine, but the drop to its board is unknown
    expect(r.lengthMissing).toBeUndefined();
  });
  it('cable selection finds no size for an invalid length (it used to pick the smallest for a negative one)', () => {
    expect(selectCable(150, -10, 400, 4, 0.85, 40, 4, 160)).toBeNull();
    expect(selectCable(150, NaN, 400, 4, 0.85, 40, 4, 160)).toBeNull();
    expect(selectCable(150, 0, 400, 4, 0.85, 40, 4, 160)).toBe(50);
  });
});
