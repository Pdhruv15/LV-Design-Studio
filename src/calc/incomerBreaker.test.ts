import { describe, expect, it } from 'vitest';
import { sampleProject } from '../data/sampleProject';
import { islandSample } from '../model/islandSample';
import { buildDashboard } from './dashboard';
import { evaluateEarthing, instantaneousTripA, sensitivityMarginOf } from './earthing';
import { evaluateFeeder, icmFromIcu } from './electrical';
import { incomerBreakerCheck, incomerBreakerChecks } from './incomerBreaker';
import type { Board, Project } from '../types';

const withBrk = (p: Project, id: string, patch: Partial<Board>): Project => ({ ...p, boards: p.boards.map((b) => (b.id === id ? { ...b, ...patch } : b)) });

describe('making capacity (IEC 60947-2 Table 2)', () => {
  it('derives Icm from Icu', () => {
    expect(icmFromIcu(4)).toBeCloseTo(5.64, 6);
    expect(icmFromIcu(6)).toBeCloseTo(9, 6);
    expect(icmFromIcu(10)).toBeCloseTo(17, 6);
    expect(icmFromIcu(20)).toBeCloseTo(40, 6);
    expect(icmFromIcu(36)).toBeCloseTo(75.6, 6);
    expect(icmFromIcu(50)).toBeCloseTo(105, 6);
    expect(icmFromIcu(65)).toBeCloseTo(143, 6);
  });
  it('checks ip = κ·√2·Ik″ against the typed or derived Icm', () => {
    const f = sampleProject.feeders[0];
    const r = evaluateFeeder(sampleProject, f);
    expect(r.icmKa).toBeCloseTo(icmFromIcu(f.breakerIcuKa), 6);
    expect(r.breakerPeakKA).toBeGreaterThan(r.breakerFaultKA * 1.02 * Math.SQRT2 - 1e-9);
    const low = evaluateFeeder(sampleProject, { ...f, breakerIcmKa: r.breakerPeakKA - 1 });
    expect(low.icmStatus).toBe('bad');
    expect(low.status).toBe('bad');
    expect(evaluateFeeder(sampleProject, { ...f, breakerIcmKa: r.breakerPeakKA + 1 }).icmStatus).toBe('ok');
  });
});

describe('incomer breaker settings', () => {
  const p = islandSample('A');
  const lvb = p.boards.find((b) => b.id === 'LVB-01')!;
  it('passes the island Q1 (Icu 50, Icm 105, Isd 3 × In, Ii off)', () => {
    const c = incomerBreakerCheck(p, lvb)!;
    expect(c.icuOk).toBe(true);
    expect(c.icmOk).toBe(true);
    expect(c.pickupBy).toBe('Isd');
    expect(c.pickupA).toBe(4800);
    expect(c.sensitivityOk).toBe(true);
    expect(c.status).toBe('ok');
  });
  it('uses Ii × In as the pick-up when Ii is on', () => {
    const c = incomerBreakerCheck(p, { ...lvb, incomerBreaker: { ...lvb.incomerBreaker, iiOff: false, iiMultiple: 10 } })!;
    expect(c.pickupBy).toBe('Ii');
    expect(c.pickupA).toBe(16000);
    expect(c.sensitivityOk).toBe(false);
    expect(c.status).toBe('bad');
  });
  it('fails Icu and Icm below the board fault and peak, and lists them on the dashboard', () => {
    const q = withBrk(p, 'LVB-01', { incomerBreaker: { ...lvb.incomerBreaker, icuKa: 5, icmKa: 8 } });
    const c = incomerBreakerChecks(q)[0];
    expect(c.icuOk).toBe(false);
    expect(c.icmOk).toBe(false);
    expect(buildDashboard(q).todo.filter((t) => t.text.includes('LVB-01: incomer')).length).toBeGreaterThanOrEqual(2);
  });
  it('is not checked unless the incomer device is an MCCB or ACB with settings', () => {
    expect(incomerBreakerCheck(p, { ...lvb, incomerDevice: 'ISOL' })).toBeUndefined();
    expect(incomerBreakerCheck(p, p.boards.find((b) => b.id === 'DB-01')!)).toBeUndefined();
  });
});

describe('trip sensitivity margin', () => {
  const p = islandSample('A');
  const f = p.feeders.find((x) => x.id === 'C2')!;
  it('defaults to 1.2 and accepts 1.0', () => {
    expect(sensitivityMarginOf(p)).toBe(1.2);
    expect(sensitivityMarginOf({ sensitivityMargin: 1 })).toBe(1);
    expect(sensitivityMarginOf({ sensitivityMargin: 0.5 })).toBe(1.2);
  });
  it('scales the magnetic trip current and max Zs, not an RCD’s 5 × IΔn', () => {
    const e = evaluateEarthing(p, f);
    expect(e.tripA).toBeCloseTo(1.2 * instantaneousTripA(f), 6);
    const one = evaluateEarthing({ ...p, sensitivityMargin: 1 }, f);
    expect(one.tripA).toBeCloseTo(instantaneousTripA(f), 6);
    expect(one.maxZsOhm).toBeCloseTo(e.maxZsOhm * 1.2, 9);
    const rcd = { ...f, rcdMa: 30 };
    expect(evaluateEarthing(p, rcd).tripA).toBeCloseTo(0.15, 9);
  });
  it('is used by the incomer sensitivity check', () => {
    const lvb = p.boards.find((b) => b.id === 'LVB-01')!;
    const a = incomerBreakerCheck(p, lvb)!, b = incomerBreakerCheck({ ...p, sensitivityMargin: 1 }, lvb)!;
    expect(b.sensitivityRatio! / a.sensitivityRatio!).toBeCloseTo(1.2, 9);
  });
});
