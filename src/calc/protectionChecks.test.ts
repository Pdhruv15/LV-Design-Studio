import { describe, expect, it } from 'vitest';
import { evaluateEarthing, phaseAdiabaticOf, sensitivityMarginOf } from './earthing';
import { parseProject } from '../headless/project';
import { cableImpedance, evaluateFeeder, impedanceToBoard } from './electrical';
import { phaseNeutralFault } from './phaseNeutral';
import { minFaultAtBoardKa, minImpedanceToBoard } from './minFault';
import { incomerBreakerCheck } from './incomerBreaker';
import { runCalculations } from './runs';
import { buildSection, scopeOf } from '../docs/studyReport';
import { newProject, type Feeder, type Project } from '../types';

function feeder(over: Partial<Feeder>): Feeder {
  return { id: 'F', boardId: 'MDB', name: 'F', loadKw: 5, demandFactor: 1, powerFactor: 0.9, lengthM: 20, cableCsaMm2: 10, cores: 4, breakerRatingA: 40, breakerIcuKa: 36, breakerType: 'MCCB', ...over };
}
const project = (feeders: Feeder[], more: Partial<Project> = {}): Project => ({
  name: 'T', voltageV: 400, frequencyHz: 50, ambientC: 40, vdLimitPct: 4, updatedAt: '',
  boards: [{ id: 'MDB', name: 'M', sourceKva: 1000, sourceImpedancePct: 6 }, { id: 'SUB', name: 'S', upstreamId: 'MDB' }],
  feeders, ...more
});

const report = (p: Project, key: 'earth' | 'sc') => {
  const r = runCalculations(p);
  return buildSection(key, { project: r.project, results: r.results, earthing: r.earthing, selectivity: r.selectivity }, scopeOf(p, { boards: [], downstream: true }));
};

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

describe('item 8: phase-neutral fault through the neutrals', () => {
  const inc = feeder({ id: 'INC', feedsBoardId: 'SUB', cableCsaMm2: 25, lengthM: 40, breakerRatingA: 100 });
  const fin = feeder({ id: 'L1', boardId: 'SUB', cores: 2, cableCsaMm2: 2.5, lengthM: 30, breakerRatingA: 20, breakerType: 'B' });
  const p = project([inc, fin]);
  const u0 = 400 / Math.sqrt(3);
  it('board: 3-phase source impedance + the incomer neutral, c max 1.05 and R20 / c min 0.95 and R × 1.24', () => {
    const n = cableImpedance(25, 40), z = impedanceToBoard(p, 'SUB'), zMin = minImpedanceToBoard(p, 'SUB').z;
    const r = phaseNeutralFault(p, 'SUB')!;
    expect(r.maxKa).toBeCloseTo((1.05 * u0) / Math.hypot(z.r + n.r, z.x + n.x) / 1000, 9);
    expect(r.minKa!).toBeCloseTo((0.95 * u0) / Math.hypot(zMin.r + 1.24 * n.r, zMin.x + n.x) / 1000, 9);
    expect(r.minKa!).toBeLessThan(r.maxKa);
  });
  it('circuit: adds its phase and neutral; the main board has only the source', () => {
    const board = phaseNeutralFault(p, 'SUB')!, end = phaseNeutralFault(p, 'SUB', fin)!;
    expect(end.maxKa).toBeLessThan(board.maxKa);
    expect(phaseNeutralFault(p, 'MDB')!.maxKa).toBeCloseTo(evaluateFeeder(p, inc).breakerFaultKA, 9);
  });
  it('no result through a 3-core cable or on a 3-core circuit', () => {
    const p3 = project([{ ...inc, cores: 3 }, fin]);
    expect(phaseNeutralFault(p3, 'SUB')).toBeUndefined();
    expect(phaseNeutralFault(p, 'SUB', { ...fin, cores: 3 })).toBeUndefined();
  });
});

describe('protection checks in the study report', () => {
  it('item 8: the short circuit report lists Ik1 max and min per board and 2-core circuit', () => {
    const p = project([feeder({ id: 'INC', feedsBoardId: 'SUB', cableCsaMm2: 25, breakerRatingA: 100 }), feeder({ id: 'L1', boardId: 'SUB', cores: 2, cableCsaMm2: 2.5, breakerRatingA: 20 })]);
    const t = report(p, 'sc').tables.find((x) => x.title === 'Phase-neutral fault')!;
    expect(t.rows.map((r) => r[0])).toEqual(['MDB', 'SUB', 'L1 (far end)']);
    expect(t.rows.every((r) => r[1] !== '—' && r[2] !== '—')).toBe(true);
  });
  it('item 12: the phase conductor table only when a clearing time or let-through is typed', () => {
    expect(report(project([feeder({})]), 'earth').tables.map((t) => t.title)).not.toContain('Phase conductor adiabatic check');
    const t = report(project([feeder({ breakerClearingS: 0.01, cableCsaMm2: 25 })]), 'earth').tables.find((x) => x.title === 'Phase conductor adiabatic check')!;
    expect(t.rows).toHaveLength(1);
    expect(t.rows[0][5]).toBe(0.01);
  });
});

describe('item 11: sensitivity margin on the trip check', () => {
  // A circuit whose fault current lies between Ia and 1.2 × Ia.
  const base = feeder({ boardId: 'SUB', breakerType: 'C', breakerRatingA: 32, cableCsaMm2: 4, lengthM: 1 });
  const inc = feeder({ id: 'INC', feedsBoardId: 'SUB', cableCsaMm2: 16, breakerRatingA: 63 });
  const at = (len: number, margin?: number) => {
    const f = { ...base, lengthM: len }, p = project([inc, f], margin === undefined ? {} : { sensitivityMargin: margin });
    return evaluateEarthing(p, f);
  };
  it('blank keeps today\'s check: If ≥ Ia', () => {
    const r = at(60);
    expect(r.margin).toBeUndefined();
    expect(r.maxZsOhm).toBeCloseTo((0.95 * 400 / Math.sqrt(3)) / r.tripA, 9);
  });
  it('1.2 needs If ≥ 1.2 × Ia and lowers max Zs by 1.2', () => {
    // Find a length where Ia ≤ If < 1.2 Ia.
    let len = 1;
    while (len < 400 && !(at(len).faultA >= at(len).tripA && at(len).faultA < 1.2 * at(len).tripA)) len += 1;
    const plain = at(len), withMargin = at(len, 1.2);
    expect(plain.disconnection).toBe('ok');
    expect(withMargin.margin).toBe(1.2);
    expect(withMargin.disconnection).not.toBe('ok');
    expect(withMargin.maxZsOhm).toBeCloseTo(plain.maxZsOhm / 1.2, 9);
  });
});

describe('item 9: making capacity Icm ≥ ip', () => {
  it('blank Icm: no check, today\'s result', () => {
    const f = feeder({}), r = evaluateFeeder(project([f]), f);
    expect(r.making).toBeUndefined();
  });
  it('ip = κ √2 Ik″ at the breaker; Icm below it fails the breaker', () => {
    const f = feeder({ breakerIcmKa: 1000 }), p = project([f]), r = evaluateFeeder(p, f);
    const z = impedanceToBoard(p, 'MDB');
    expect(r.making!.ipKa).toBeCloseTo((1.02 + 0.98 * Math.exp((-3 * z.r) / z.x)) * Math.SQRT2 * r.breakerFaultKA, 9);
    expect(r.making!.status).toBe('ok');
    const low = feeder({ breakerIcmKa: r.breakerFaultKA * 1.2 }), rl = evaluateFeeder(project([low]), low);
    expect(rl.making!.status).toBe('bad');
    expect(rl.status).toBe('bad');
  });
  it('the short circuit report lists the making capacity only when an Icm is typed', () => {
    expect(report(project([feeder({})]), 'sc').tables.map((t) => t.title)).not.toContain('Breaker making capacity');
    const t = report(project([feeder({ breakerIcmKa: 105 })]), 'sc').tables.find((x) => x.title === 'Breaker making capacity')!;
    expect(t.rows[0][6]).toBe(105);
  });
});

describe('item 10: incomer breaker settings', () => {
  const withInc = (inc: NonNullable<Project['boards'][number]['incomerBreaker']>, more: Partial<Project> = {}) => {
    const p = project([feeder({})], more);
    return { ...p, boards: [{ ...p.boards[0], ratedCurrentA: 1600, incomerDevice: 'ACB' as const, incomerBreaker: inc }, p.boards[1]] };
  };
  it('blank: no check', () => {
    const p = project([feeder({})]);
    expect(incomerBreakerCheck(p, p.boards[0])).toBeUndefined();
    expect(report(p, 'sc').tables.map((t) => t.title)).not.toContain('Incomer breakers');
  });
  it('Icu ≥ Ik″ max, Icm ≥ ip at the busbar; Isd × Ir is the pick-up when Ii is off', () => {
    const p = withInc({ icuKa: 50, icmKa: 105, isdMultiple: 3, tsdS: 0.3, iiMultiple: 'off' }, { sensitivityMargin: 1.2 }), b = p.boards[0];
    const c = incomerBreakerCheck(p, b)!;
    expect(c.icu!.status).toBe('ok');
    expect(c.icm!.status).toBe('ok');
    expect(c.pickup).toMatchObject({ by: 'Isd', a: 4800, tsdS: 0.3, margin: 1.2 });
    expect(c.pickup!.ratio).toBeCloseTo((minFaultAtBoardKa(p, b.id)! * 1000) / 4800, 9);
    expect(c.pickup!.status).toBe(c.pickup!.ratio! >= 1.2 ? 'ok' : 'bad');
    const t = report(p, 'sc').tables.find((x) => x.title === 'Incomer breakers')!;
    expect(t.rows[0].slice(0, 1)).toEqual(['MDB']);
    expect(t.rows[0][5]).toBe('Isd, tsd 0.3 s, Ii off');
  });
  it('Ii when set is the pick-up; low Icu, Icm or a high pick-up fail', () => {
    const p = withInc({ icuKa: 10, icmKa: 15, isdMultiple: 3, iiMultiple: 20 }), c = incomerBreakerCheck(p, p.boards[0])!;
    expect(c.pickup).toMatchObject({ by: 'Ii', a: 32000 });
    expect(c.icu!.status).toBe('bad');
    expect(c.icm!.status).toBe('bad');
    expect(c.pickup!.status).toBe('bad');
    expect(c.status).toBe('bad');
  });
});

describe('let-through I²t on the protective conductor', () => {
  // A small CPC that fails S ≥ I·√t ÷ k at 0.1 s but whose k²S² is above the device let-through.
  const base = feeder({ lengthM: 2, cableCsaMm2: 4, breakerRatingA: 20, breakerType: 'B' });
  const r0 = evaluateEarthing(project([base]), base);
  it('the case: trips instantaneously, the CPC fails the area check', () => {
    expect(r0.faultA).toBeGreaterThan(r0.tripA);
    expect(r0.adiabatic).not.toBe('ok');
    expect(r0.adiabaticByI2t).toBeUndefined();
  });
  it('passes when k²S² ≥ the typed I²t, and not when the I²t is above k²S²', () => {
    const k2s2 = 143 * 143 * r0.cpcMm2 ** 2;
    const ok = feeder({ ...base, breakerI2tA2s: k2s2 * 0.5 }), r = evaluateEarthing(project([ok]), ok);
    expect(r).toMatchObject({ adiabatic: 'ok', adiabaticByI2t: true });
    const over = feeder({ ...base, breakerI2tA2s: k2s2 * 2 }), ro = evaluateEarthing(project([over]), over);
    expect(ro.adiabatic).toBe(r0.adiabatic);
    expect(ro.adiabaticByI2t).toBeUndefined();
  });
  it('not used when the device does not trip instantaneously', () => {
    const slow = feeder({ ...base, lengthM: 400, breakerI2tA2s: 1 }), r = evaluateEarthing(project([slow]), slow);
    expect(r.faultA).toBeLessThan(r.tripA);
    expect(r.adiabaticByI2t).toBeUndefined();
  });
});

describe('item 11: the margin of new projects', () => {
  it('a new project starts at 1.2; a project saved without it opens with no margin', () => {
    expect(newProject('x').sensitivityMargin).toBe(1.2);
    const { sensitivityMargin: _m, ...old } = newProject('old');
    const opened = parseProject(JSON.stringify(old), 'old.lvds');
    expect(opened.sensitivityMargin).toBeUndefined();
    expect(sensitivityMarginOf(opened)).toBe(1);
  });
});
