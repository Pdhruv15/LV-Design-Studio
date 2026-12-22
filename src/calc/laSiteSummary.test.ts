import { describe, expect, it } from 'vitest';
import { assess, DEFAULT_TYPES, newAssessment, withGroups, type LoadAssessment } from './loadAssessment';
import { siteSummary, siteSummaryTsv } from './laSiteSummary';
import type { LaGroup } from './loadGroups';

const groups = (): LaGroup[] => [
  { id: 'g1', name: 'Villas', kind: 'units', pf: 0.9, uf: 0.6, df: 0.85, types: [{ id: 't', label: '3-bed', qty: 4, rows: [{ id: 'a', label: 'Lighting', kw: 10 }, { id: 'b', label: 'HVAC', kw: 20, pf: 0.8, essentialPct: 50 }] }] },
  { id: 'g2', name: 'Fire pumps', kind: 'services', pf: 0.85, uf: 1, df: 0, types: [{ id: 'f', label: 'Pumps', qty: 1, rows: [{ id: 'c', label: 'Jockey + main', kw: 75, essentialPct: 100 }] }] }
];
const base = (): LoadAssessment => {
  const a = withGroups(newAssessment(DEFAULT_TYPES[0], { gfaM2: 5000, floors: 3 }));
  return { ...a, groups: groups(), supply: { ...a.supply, coincidence: 0.9, sparePct: 10, voltage: 400, genMargin: 1.25 } };
};

describe('siteSummary', () => {
  it('the site maximum demand is Σ diversified × coincidence × (1 + spare) and matches assess()', () => {
    const a = base(), r = assess(a), s = siteSummary(a, r);
    expect(s.lines).toHaveLength(2);
    expect(s.mdKva).toBeCloseTo(s.total.diversifiedKva * 0.9 * 1.1, 6);
    expect(s.mdKva).toBeCloseTo(r.mdKva, 6);
    expect(s.currentA).toBeCloseTo((s.mdKva * 1000) / (Math.sqrt(3) * 400), 6);
  });
  it('a group line carries the effective factors of its items', () => {
    const l = siteSummary(base(), assess(base())).lines[0];
    expect(l.ref).toBe('A');
    expect(l.quantity).toBe(4);
    expect(l.kw).toBeCloseTo(120, 6);
    expect(l.kva).toBeCloseTo(4 * (10 / 0.9 + 20 / 0.8), 6);
    expect(l.demandKva).toBeCloseTo(l.kva * 0.6, 6);
    expect(l.diversifiedKva).toBeCloseTo(l.demandKva * 0.85, 6);
    expect(l.uf).toBeCloseTo(0.6, 6);
    expect(l.df).toBeCloseTo(0.85, 6);
    expect(l.share).toBeGreaterThan(0);
  });
  it('generator-only load (diversity 0) is out of the normal demand but fully essential', () => {
    const a = base(), s = siteSummary(a, assess(a)), f = s.lines[1];
    expect(f.diversifiedKva).toBe(0);
    expect(f.essentialPct).toBe(1);
    expect(s.essentialKva).toBeCloseTo(s.lines[0].essentialKva + f.essentialKva, 6);
    expect(s.generatorKva).toBeCloseTo(s.essentialKva * 1.25, 6);
  });
  it('the totals row adds the groups; the shares add up to 100 %', () => {
    const s = siteSummary(base(), assess(base()));
    expect(s.total.kw).toBeCloseTo(s.lines[0].kw + s.lines[1].kw, 6);
    expect(s.lines.reduce((x, l) => x + l.share, 0)).toBeCloseTo(1, 6);
  });
  it('an empty site gives zeros, not NaN', () => {
    const a = { ...base(), groups: [{ ...groups()[0], types: [] }] }, s = siteSummary(a, assess(a));
    expect(s.total.kw).toBe(0);
    expect(Object.values(s.total).every(Number.isFinite)).toBe(true);
    expect(s.currentA).toBe(0);
  });
  it('the Excel text has a header, one line per group, the total and the site rows', () => {
    const t = siteSummaryTsv(siteSummary(base(), assess(base()))).split('\n');
    expect(t[0].split('\t')[0]).toBe('Ref');
    expect(t[1].split('\t')[1]).toBe('Villas');
    expect(t[3].split('\t')[1]).toBe('All groups');
    expect(t.some((l) => l.startsWith('Site maximum demand\t'))).toBe(true);
    expect(t[t.length - 1]).toContain('Generator required (× 1.25)');
  });
});
