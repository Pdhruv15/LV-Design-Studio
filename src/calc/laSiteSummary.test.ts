import { describe, expect, it } from 'vitest';
import { assess, DEFAULT_TYPES, newAssessment, withGroups, type LoadAssessment } from './loadAssessment';
import { siteSummary } from './laSiteSummary';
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
    // Large enough in kVA and in kW: the set gives 0.8 × its kVA in kW.
    expect(s.essentialKw / 0.8).toBeGreaterThan(s.essentialKva);
    expect(s.generatorKva).toBeCloseTo((s.essentialKw / 0.8) * 1.25, 6);
  });
  it('generator-only load is not in the demanded kVA, so the site diversity is that of the normal load', () => {
    const s = siteSummary(base(), assess(base()));
    expect(s.lines[1].demandKva).toBe(0);
    expect(s.total.demandKva).toBeCloseTo(s.lines[0].demandKva, 6);
    expect(s.total.df).toBeCloseTo(0.85, 6);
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
  it('gives per-unit figures, kW and essential kW by hand-checkable numbers', () => {
    const s = siteSummary(base(), assess(base())), [v, f] = s.lines;
    // one villa: 10 + 20 kW; 4 villas
    expect(v.perUnitKw).toBeCloseTo(30, 6);
    expect(v.perUnitKva).toBeCloseTo((10 / 0.9 + 20 / 0.8) * 0.6 * 0.85, 6);
    expect(v.demandKw).toBeCloseTo(120 * 0.6 * 0.85, 6);
    expect(v.essentialKw).toBeCloseTo(4 * 20 * 0.6 * 0.85 * 0.5, 6);
    expect(f.demandKw).toBe(0);
    expect(f.essentialKw).toBeCloseTo(75, 6);
    expect(s.total.demandKw).toBeCloseTo(61.2, 6);
    expect(s.total.essentialKw).toBeCloseTo(20.4 + 75, 6);
    expect(s.essentialKw).toBe(s.total.essentialKw);
  });
  it('the spare load is the part of the maximum demand added by the spare', () => {
    const a = base(), s = siteSummary(a, assess(a));
    expect(s.spareKva).toBeCloseTo(s.total.diversifiedKva * 0.9 * 0.1, 6);
    expect(s.spareKw).toBeCloseTo(s.mdKw - s.mdKw / 1.1, 6);
    const none = { ...a, supply: { ...a.supply, sparePct: 0 } }, z = siteSummary(none, assess(none));
    expect(z.spareKva).toBe(0);
    expect(z.spareKw).toBe(0);
    // the generator takes neither spare nor coincidence
    expect(z.generatorKva).toBeCloseTo(s.generatorKva, 6);
  });
});
