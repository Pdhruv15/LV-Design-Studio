import { describe, expect, it } from 'vitest';
import { evaluateEarthing, phaseAdiabaticOf } from './earthing';
import { evaluateFeeder } from './electrical';
import { runCalculations } from './runs';
import { buildSection, scopeOf } from '../docs/studyReport';
import type { Feeder, Project } from '../types';

function feeder(over: Partial<Feeder>): Feeder {
  return { id: 'F', boardId: 'MDB', name: 'F', loadKw: 5, demandFactor: 1, powerFactor: 0.9, lengthM: 20, cableCsaMm2: 10, cores: 4, breakerRatingA: 40, breakerIcuKa: 36, breakerType: 'MCCB', ...over };
}
const project = (feeders: Feeder[], more: Partial<Project> = {}): Project => ({
  name: 'T', voltageV: 400, frequencyHz: 50, ambientC: 40, vdLimitPct: 4, updatedAt: '',
  boards: [{ id: 'MDB', name: 'M', sourceKva: 1000, sourceImpedancePct: 6 }, { id: 'SUB', name: 'S', upstreamId: 'MDB' }],
  feeders, ...more
});

describe('item 12: phase conductor adiabatic check', () => {
  it('is absent with no clearing time and no let-through: today\'s result', () => {
    const f = feeder({}), p = project([f]);
    const r = evaluateEarthing(p, f);
    expect(r.phaseAdiabatic).toBeUndefined();
    expect(phaseAdiabaticOf(p, f)).toBeUndefined();
  });

  it('S min = Ik″ max at the origin × √t ÷ k with the clearing time', () => {
    const f = feeder({ breakerClearingS: 0.01, cableCsaMm2: 25 }), p = project([f]);
    const a = phaseAdiabaticOf(p, f)!, ik = evaluateFeeder(p, f).breakerFaultKA;
    expect(a.faultKa).toBeCloseTo(ik, 9);
    expect(a.minMm2).toBeCloseTo((ik * 1000 * 0.1) / 143, 9);
    expect(a.k2s2).toBe(143 * 143 * 625);
    expect(a.status).toBe('ok');
  });

  it('fails at a long clearing time, and passes on a let-through I²t below k²S²', () => {
    const slow = feeder({ breakerClearingS: 0.5 }), p = project([slow]);
    expect(phaseAdiabaticOf(p, slow)!.status).toBe('bad');
    expect(evaluateEarthing(p, slow).status).toBe('bad');
    const limited = feeder({ breakerClearingS: 0.5, breakerI2tA2s: 1e6 });
    const a = phaseAdiabaticOf(project([limited]), limited)!;
    expect(a).toMatchObject({ status: 'ok', by: 'i2t', i2t: 1e6 });
    const over = feeder({ breakerI2tA2s: 3e6 }); // 143² × 10² = 2.04e6
    expect(phaseAdiabaticOf(project([over]), over)!.status).toBe('bad');
  });

  it('the CPC check takes the clearing time instead of 0.1 s when the device trips instantaneously', () => {
    const base = feeder({ lengthM: 5 }), timed = feeder({ lengthM: 5, breakerClearingS: 0.01 });
    const a = evaluateEarthing(project([base]), base), b = evaluateEarthing(project([timed]), timed);
    expect(a.faultA).toBeGreaterThan(a.tripA);
    expect(b.adiabaticWholeMm2).toBeCloseTo(a.adiabaticWholeMm2 * Math.sqrt(0.1), 9);
  });
});

describe('protection checks in the study report', () => {
  const report = (p: Project, key: 'earth' | 'sc') => {
    const r = runCalculations(p);
    return buildSection(key, { project: r.project, results: r.results, earthing: r.earthing, selectivity: r.selectivity }, scopeOf(p, { boards: [], downstream: true }));
  };
  it('item 12: the phase conductor table only when a clearing time or let-through is typed', () => {
    expect(report(project([feeder({})]), 'earth').tables.map((t) => t.title)).not.toContain('Phase conductor adiabatic check');
    const t = report(project([feeder({ breakerClearingS: 0.01, cableCsaMm2: 25 })]), 'earth').tables.find((x) => x.title === 'Phase conductor adiabatic check')!;
    expect(t.rows).toHaveLength(1);
    expect(t.rows[0][5]).toBe(0.01);
  });
});
