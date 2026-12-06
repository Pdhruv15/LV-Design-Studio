import { describe, expect, it } from 'vitest';
import { cableImpedance, impedanceToBoard } from './electrical';
import { minImpedanceToBoard } from './minFault';
import { phaseNeutralFault, phaseNeutralFaultAll } from './phaseNeutral';
import type { Feeder, Project } from '../types';

const sub: Feeder = { id: 'C1', boardId: 'MDB', name: 'To SMDB', feedsBoardId: 'SMDB', loadKw: 0, demandFactor: 1, powerFactor: 0.9, lengthM: 50, cableCsaMm2: 240, cores: 4, breakerRatingA: 400, breakerIcuKa: 50 };
const fin: Feeder = { id: 'C2', boardId: 'SMDB', name: 'Socket', loadKw: 3, demandFactor: 1, powerFactor: 0.9, lengthM: 30, cableCsaMm2: 6, cores: 2, breakerRatingA: 32, breakerIcuKa: 10 };
const project = (feeders: Feeder[] = [sub, fin]): Project => ({
  name: 'T', voltageV: 400, frequencyHz: 50, ambientC: 40, vdLimitPct: 4, updatedAt: '',
  boards: [{ id: 'MDB', name: 'M', sourceKva: 1000, sourceImpedancePct: 6 }, { id: 'SMDB', name: 'S', upstreamId: 'MDB' }],
  feeders
});
const ka = (z: { r: number; x: number }, c: number) => (c * 400) / Math.sqrt(3) / Math.hypot(z.r, z.x) / 1000;

describe('phase-neutral fault current', () => {
  it('hand check: source at the board + neutral of the sub-main + L and N of the final circuit', () => {
    const p = project();
    const zs = impedanceToBoard(p, 'SMDB'), zn = cableImpedance(240, 50, 1), zc = cableImpedance(6, 30, 1);
    const r = phaseNeutralFault(p, fin)!;
    expect(r.zMax.r).toBeCloseTo(zs.r + zn.r + 2 * zc.r, 12);
    expect(r.zMax.x).toBeCloseTo(zs.x + zn.x + 2 * zc.x, 12);
    expect(r.maxKa).toBeCloseTo(ka({ r: zs.r + zn.r + 2 * zc.r, x: zs.x + zn.x + 2 * zc.x }, 1.05), 9);
    const zm = minImpedanceToBoard(p, 'SMDB').z;
    expect(r.minKa).toBeCloseTo(ka({ r: zm.r + zn.r * 1.24 + 2 * zc.r * 1.24, x: zm.x + zn.x + 2 * zc.x }, 0.95), 9);
  });
  it('minimum is below maximum', () => {
    const r = phaseNeutralFault(project(), fin)!;
    expect(r.minKa).toBeLessThan(r.maxKa);
    expect(r.maxKa).toBeGreaterThan(0);
  });
  it('a 3-core circuit has no neutral: no figure', () => {
    expect(phaseNeutralFault(project(), { ...fin, cores: 3 })).toBeUndefined();
    expect(phaseNeutralFaultAll(project([sub, { ...fin, cores: 3 }])).has('C2')).toBe(false);
  });
  it('a main-board circuit has no upstream neutral; parallel runs share the neutral', () => {
    const p = project();
    const zs = impedanceToBoard(p, 'MDB'), zc = cableImpedance(240, 50, 2);
    const two = { ...sub, parallel: 2 };
    const r = phaseNeutralFault(project([two, fin]), two)!;
    expect(r.zMax.r).toBeCloseTo(zs.r + 2 * zc.r, 12);
    expect(r.maxKa).toBeGreaterThan(phaseNeutralFault(p, sub)!.maxKa);
  });
  it('no result without source data', () => {
    const p = project();
    p.boards = [{ id: 'MDB', name: 'M' }, { id: 'SMDB', name: 'S', upstreamId: 'MDB' }];
    expect(phaseNeutralFault(p, fin)).toBeUndefined();
  });
});
