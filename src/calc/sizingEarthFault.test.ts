import { describe, expect, it } from 'vitest';
import type { Feeder, Project } from '../types';
import { cpcOf } from './cableTable';
import { evaluateEarthing } from './earthing';
import { feederRating } from './electrical';
import { applyAllRecommendations, applyRecommendation, recommend } from './sizing';

const feeder = (over: Partial<Feeder>): Feeder => ({
  id: 'F', boardId: 'MDB', name: 'F', loadKw: 3, demandFactor: 1, powerFactor: 0.9, lengthM: 30,
  cableCsaMm2: 4, cores: 4, breakerRatingA: 20, breakerIcuKa: 36, breakerType: 'C', ...over
});
const project = (feeders: Feeder[]): Project => ({
  name: 'T', voltageV: 415, frequencyHz: 50, ambientC: 40, vdLimitPct: 5, updatedAt: '',
  boards: [{ id: 'MDB', name: 'M', sourceKva: 1000, sourceImpedancePct: 5 }], feeders
});
const sized = (f: Feeder, mode: 'fix' | 'optimise' = 'optimise') => {
  const p = project([f]), rec = recommend(p, f, mode);
  return { p, rec, f: applyRecommendation(f, rec) };
};

describe('automatic sizing for the earth fault', () => {
  it('raises the cable of a long circuit until the breaker disconnects in time', () => {
    const long = feeder({ loadKw: 0.5, lengthM: 260, breakerRatingA: 32, breakerType: 'D' });
    // Kept at 32 A by the 'fix' mode: the voltage drop alone would accept a cable that is too small for the fault.
    const { p, rec, f } = sized(long, 'fix');
    const before = evaluateEarthing(p, { ...long, cpcMm2: undefined });
    expect(before.disconnection).toBe('bad');
    expect(f.cableCsaMm2).toBeGreaterThan(long.cableCsaMm2);
    expect(evaluateEarthing(p, f).disconnection).not.toBe('bad');
    expect(rec.note).toMatch(/for the earth fault/);
    expect(rec.changed).toBe(true);
  });

  it('raises the earth conductor that is too small for the fault, and keeps the cable', () => {
    const near = feeder({ loadKw: 90, lengthM: 4, breakerRatingA: 200, breakerType: 'MCCB', cableCsaMm2: 95, cpcMm2: 6 });
    const { p, rec, f } = sized(near, 'fix');
    expect(evaluateEarthing(p, near).adiabatic).toBe('bad');
    expect(f.cableCsaMm2).toBe(95);
    expect(cpcOf(f)).toBeGreaterThan(6);
    expect(evaluateEarthing(p, f).adiabatic).toBe('ok');
    expect(rec.note).toMatch(/^Earth conductor \d+ mm² for the earth fault$/);
    // Sizing again changes nothing.
    expect(recommend(project([f]), f, 'fix').changed).toBe(false);
  });

  it('leaves no circuit failing the earth fault after sizing the whole project', () => {
    const p = applyAllRecommendations(project([
      feeder({ id: 'A', lengthM: 5 }), feeder({ id: 'B', lengthM: 120, breakerType: 'D' }), feeder({ id: 'C', loadKw: 60, lengthM: 6, breakerType: 'MCCB' }), feeder({ id: 'D', loadKw: 200, lengthM: 150, breakerType: 'MCCB' })
    ]), 'optimise');
    for (const f of p.feeders) expect([f.id, evaluateEarthing(p, f).status === 'bad']).toEqual([f.id, false]);
  });

  it('says so when no cable size disconnects in time', () => {
    const { rec } = sized(feeder({ loadKw: 0.5, lengthM: 9000, breakerRatingA: 32, breakerType: 'D', cableCsaMm2: 300 }), 'fix');
    expect(rec.note).toMatch(/earth leakage protection/);
  });

  it('counts the cables of other circuits that touch the cable in its grouping factor', () => {
    const f = feeder({ loadKw: 100, cableCsaMm2: 120 }), p = project([f]);
    const alone = feederRating(p, f).iz;
    expect(feederRating(p, { ...f, touchingCables: 1 }).iz / alone).toBeCloseTo(0.88, 6);
    expect(feederRating(p, { ...f, parallel: 2, touchingCables: 1 }).iz / (2 * alone)).toBeCloseTo(0.82, 6);
    expect(feederRating(p, { ...f, touchingCables: 0 }).iz).toBe(alone);
  });
});
