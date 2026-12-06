import { describe, expect, it } from 'vitest';
import { phaseAdiabatic } from './phaseAdiabatic';
import type { Feeder, Project } from '../types';

// 1000 kVA, 5 %: about 28 kA at the board, so every breaker below sees a fault far above its instantaneous trip.
const feeder = (over: Partial<Feeder>): Feeder => ({
  id: 'F', boardId: 'MDB', name: 'F', loadKw: 5, demandFactor: 1, powerFactor: 0.9, lengthM: 20,
  cableCsaMm2: 16, cores: 4, breakerRatingA: 63, breakerIcuKa: 36, breakerType: 'MCCB', ...over
});
const project = (f: Feeder, sourceKva = 1000): Project => ({
  name: 'T', voltageV: 415, frequencyHz: 50, ambientC: 45, vdLimitPct: 4, updatedAt: '',
  boards: [{ id: 'MDB', name: 'M', sourceKva, sourceImpedancePct: 5 }], feeders: [f]
});
const run = (f: Feeder, kva?: number) => { const p = project(f, kva); return phaseAdiabatic(p, f); };

describe('phase conductor adiabatic check', () => {
  it('passes on conductor size', () => {
    const r = run(feeder({ cableCsaMm2: 35 }));
    expect(r.k).toBe(143);
    expect(r.tS).toBe(0.01);
    expect(r.sMinMm2).toBeCloseTo((r.faultKa * 1000 * 0.1) / 143, 6);
    expect(r.status).toBe('ok');
    expect(r.k2s2A2s).toBe(143 * 143 * 35 * 35);
  });

  it('passes on the let-through when the conductor is too small', () => {
    const f = feeder({ cableCsaMm2: 2.5, breakerLetThroughA2s: 100000 });
    const r = run(f);
    expect(r.sMinMm2).toBeGreaterThan(2.5);
    expect(r.letThroughA2s).toBe(100000);
    expect(r.status).toBe('ok');
  });

  it('fails when the let-through is too high', () => {
    const r = run(feeder({ cableCsaMm2: 2.5, breakerLetThroughA2s: 500000 }));
    expect(r.status).toBe('bad');
  });

  it('warns without let-through data', () => {
    const r = run(feeder({ cableCsaMm2: 2.5 }));
    expect(r.status).toBe('warn');
    expect(r.note).toContain('let-through');
  });

  it('warns when the fault is below the instantaneous trip', () => {
    const r = run(feeder({ cableCsaMm2: 2.5, breakerRatingA: 630, breakerImMultiple: 60 }), 1000);
    expect(r.faultKa * 1000).toBeLessThan(630 * 60);
    expect(r.tS).toBeNull();
    expect(Number.isNaN(r.sMinMm2)).toBe(true);
    expect(r.status).toBe('warn');
  });

  it('divides the fault between parallel runs', () => {
    const single = run(feeder({ cableCsaMm2: 16 }));
    const two = run(feeder({ cableCsaMm2: 16, parallel: 2 }));
    expect(two.sMinMm2).toBeCloseTo(single.sMinMm2 / 2, 1);
    expect(two.note).toContain('2 parallel runs');
    // let-through is shared by the runs too: 4 x the per-run limit on k2S2
    const f = feeder({ cableCsaMm2: 2.5, parallel: 2, breakerLetThroughA2s: 4 * 143 * 143 * 2.5 * 2.5 });
    expect(run(f).status).toBe('ok');
    expect(run({ ...f, breakerLetThroughA2s: 4.1 * 143 * 143 * 2.5 * 2.5 }).status).toBe('bad');
  });
});
