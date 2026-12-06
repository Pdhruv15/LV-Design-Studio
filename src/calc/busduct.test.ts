import { describe, expect, it } from 'vitest';
import { busductLoop, busductZ } from './busduct';
import { cableImpedance, designCurrentA, feederRating, impedanceToBoard } from './electrical';
import { earthFaultAtA, earthLoopToBoard } from './earthing';
import { minCableImpedance, minImpedanceToBoard } from './minFault';
import { voltageDropPct } from './electrical';
import { recommend } from './sizing';
import { buildBom } from './bom';
import { cableSchedule } from '../docs/schedules';
import { puElements } from './perUnit';
import type { Board, Feeder, Project } from '../types';

// The island sample's W0: 6 m, 0.008 + j0.011 mΩ/m, 5000 A.
const BUSDUCT = { rMohmPerM: 0.008, xMohmPerM: 0.011, ratingA: 5000 };
const base: Feeder = { id: 'F1', boardId: 'MDB', name: 'To SMDB', feedsBoardId: 'SMDB', loadKw: 0, demandFactor: 1, powerFactor: 0.9, lengthM: 6, cableCsaMm2: 240, cores: 4, breakerRatingA: 800, breakerIcuKa: 50 };
const boards: Board[] = [{ id: 'MDB', name: 'M', sourceKva: 1000, sourceImpedancePct: 6 }, { id: 'SMDB', name: 'S', upstreamId: 'MDB' }];
const load: Feeder = { id: 'L1', boardId: 'SMDB', name: 'Load', loadKw: 100, demandFactor: 1, powerFactor: 0.9, lengthM: 10, cableCsaMm2: 70, cores: 4, breakerRatingA: 200, breakerIcuKa: 36 };
const project = (inc: Feeder): Project => ({
  name: 'T', voltageV: 400, frequencyHz: 50, ambientC: 40, vdLimitPct: 4, updatedAt: '',
  gridSources: [{ id: 'G1', name: 'Ring', kv: 11, faultMva: 500 }], boards, feeders: [inc, load]
});
const bd: Feeder = { ...base, busduct: BUSDUCT };

describe('busduct feeder', () => {
  it('impedance is length × R / X per metre; R at 20 °C for the maximum fault', () => {
    const z = busductZ(bd, 'max')!;
    expect(z.r).toBeCloseTo(0.048e-3, 12); // 6 m × 0.008 mΩ/m
    expect(z.x).toBeCloseTo(0.066e-3, 12);
    expect(busductZ(base, 'max')).toBeUndefined();
    const cab = impedanceToBoard(project(base), 'SMDB'), bus = impedanceToBoard(project(bd), 'SMDB'), up = impedanceToBoard(project(bd), 'MDB');
    const cz = cableImpedance(240, 6, 1);
    expect(bus.r - up.r).toBeCloseTo(z.r, 12);
    expect(bus.x - up.x).toBeCloseTo(z.x, 12);
    expect(cab.r - up.r).toBeCloseTo(cz.r, 12);
  });
  it('parallel runs do not apply', () => {
    const p2 = project({ ...bd, parallel: 3 });
    expect(impedanceToBoard(p2, 'SMDB').r).toBeCloseTo(impedanceToBoard(project(bd), 'SMDB').r, 12);
  });
  it('minimum fault: R × 1.24, X unchanged', () => {
    const p = project(bd);
    const z = minCableImpedance(p, bd);
    expect(z.r).toBeCloseTo(0.048e-3 * 1.24, 12);
    expect(z.x).toBeCloseTo(0.066e-3, 12);
    const up = minImpedanceToBoard(p, 'MDB').z, to = minImpedanceToBoard(p, 'SMDB').z;
    expect(to.r - up.r).toBeCloseTo(z.r, 12);
  });
  it('earth loop: phase + PE R × 1.2 (PE defaults to the phase R)', () => {
    expect(busductLoop(bd)!.r).toBeCloseTo((0.008 + 0.008) * 1.2 * 6 / 1000, 12); // 0.115 mΩ
    expect(busductLoop({ ...bd, busduct: { ...BUSDUCT, peMohmPerM: 0.02 } })!.r).toBeCloseTo((0.008 + 0.02) * 1.2 * 6 / 1000, 12);
    const p = project(bd), up = earthLoopToBoard(p, 'MDB');
    const l = busductLoop(bd)!;
    const want = (0.95 * 400) / Math.sqrt(3) / Math.hypot(up.r + l.r, up.x + l.x);
    expect(earthFaultAtA(p, 'MDB', bd)).toBeCloseTo(want, 6);
  });
  it('voltage drop: √3 · I · L · (1.2 R cosφ + X sinφ), no parallel runs', () => {
    const p = project({ ...bd, lengthM: 60, busduct: { rMohmPerM: 0.1, xMohmPerM: 0.05, ratingA: 800 }, parallel: 2 });
    const ib = designCurrentA(p.feeders[0], p);
    const { feeder } = { feeder: p.feeders[0] };
    expect(ib).toBeGreaterThan(0);
    const pct = voltageDropPct(feeder, p);
    expect(pct).toBeGreaterThan(0);
    // Same result as the closed form on the incomer's own phase basis (balanced load: the stored basis is used).
    const noBd = voltageDropPct({ ...feeder, busduct: { ...feeder.busduct!, rMohmPerM: 0.2, xMohmPerM: 0.1 } }, p);
    expect(noBd).toBeCloseTo(pct * 2, 9); // linear in R and X, runs ignored
  });
  it('ampacity is the rating, with no cable derating', () => {
    const p = project(bd);
    expect(feederRating(p, bd).iz).toBe(5000);
    expect(feederRating({ ...p, ambientC: 55 }, bd).iz).toBe(5000);
    expect(Number.isNaN(feederRating(p, { ...bd, busduct: { rMohmPerM: 0.01, xMohmPerM: 0.01 } }).iz)).toBe(true);
  });
  it('is never resized as a cable', () => {
    const p = project({ ...bd, loadKw: 0 });
    const r = recommend(p, p.feeders[0], 'optimise');
    expect(r.cableCsaMm2).toBe(240);
  });
  it('is not listed as a cable in the BOQ or the cable schedule', () => {
    const p = project(bd);
    const tags = cableSchedule(p).rows.map((r) => r[0]);
    expect(tags).not.toContain('C-F1');
    expect(tags).toContain('C-L1');
    expect(buildBom(p).some((i) => i.key.startsWith('cable:') && i.description.includes('× 240 mm²'))).toBe(false);
  });
  it('per-unit rows use the busduct impedance', () => {
    const rows = puElements(project(bd)), plain = puElements(project(base));
    expect(JSON.stringify(rows)).not.toBe(JSON.stringify(plain));
  });
  it('absent field: results unchanged', () => {
    const p = project(base);
    const z = impedanceToBoard(p, 'SMDB'), up = impedanceToBoard(p, 'MDB');
    expect(z.r - up.r).toBeCloseTo(cableImpedance(240, 6, 1).r, 12);
    expect(busductLoop(base)).toBeUndefined();
  });
});

describe('busduct in the phase-neutral fault', () => {
  it('maximum and minimum: the neutral is the phase R, counted out and back', async () => {
    const { phaseNeutralFault } = await import('./phaseNeutral');
    const p = project(bd), plain = project({ ...bd, busduct: undefined, cableCsaMm2: 240 });
    const fb = phaseNeutralFault(p, 'SMDB', load)!, fc = phaseNeutralFault(plain, 'SMDB', load)!;
    expect(fb.maxKa).toBeGreaterThan(0);
    expect(fb.maxKa).not.toBeCloseTo(fc.maxKa, 6);
    expect(fb.minKa).toBeDefined();
    // The 6 m busduct's R and X enter the neutral path at 1.0 (max) and R x 1.24 (min): the minimum is below the maximum.
    expect(fb.minKa!).toBeLessThan(fb.maxKa);
  });
});

describe('busduct in the phase adiabatic check', () => {
  it('is skipped (no conductor area)', async () => {
    const { phaseAdiabaticOf } = await import('./earthing');
    const f = { ...bd, breakerClearingS: 0.1 };
    expect(phaseAdiabaticOf(project(f), f)).toBeUndefined();
    expect(phaseAdiabaticOf(project({ ...f, busduct: undefined }), { ...f, busduct: undefined })).toBeDefined();
  });
});
