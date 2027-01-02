import { describe, expect, it } from 'vitest';
import { assess, DEFAULT_TYPES, newAssessment, withGroups, type LoadAssessment } from './loadAssessment';
import { diversityTwice, factorText, keepBothDiversities, projectDiversityOnly, sheetDiversityOnly } from './laDiversity';
import { addTemplate, LOAD_TEMPLATES } from './loadTemplates';
import type { LaGroup, LaGroupRow } from './loadGroups';

const row = (id: string, kw: number, more: Partial<LaGroupRow> = {}): LaGroupRow => ({ id, label: id, kw, ...more });
const group = (id: string, df: number, rows: LaGroupRow[], qty = 1): LaGroup => ({ id, name: id, kind: 'units', pf: 1, uf: 1, df, types: [{ id: `${id}t`, label: id, qty, rows }] });
const site = (groups: LaGroup[], coincidence = 0.9): LoadAssessment => {
  const a = withGroups(newAssessment(DEFAULT_TYPES[0], { gfaM2: 5000, floors: 2 }));
  return { ...a, groups, supply: { ...a.supply, coincidence, sparePct: 0 } };
};

describe('diversity used twice', () => {
  const a = site([group('Flats', 0.9, [row('Load', 100)], 10), group('Villas', 1, [row('Load', 200)])]);

  it('gives the maximum demand of each choice', () => {
    const x = diversityTwice(a)!;
    expect(x.groups).toEqual([{ id: 'Flats', ref: 'A', name: 'Flats', factors: [0.9] }]);
    expect(x.both.mdKva).toBeCloseTo((900 + 200) * 0.9, 6);
    expect(x.projectOnly).toMatchObject({ sheets: '1.00', project: '0.90' });
    expect(x.projectOnly.mdKva).toBeCloseTo(1200 * 0.9, 6);
    expect(x.sheetsOnly).toMatchObject({ sheets: '0.90', project: '1.00' });
    expect(x.sheetsOnly.mdKva).toBeCloseTo(1100, 6);
  });

  it('is silent when diversity is used once, or only on load without power, quantity or normal demand', () => {
    expect(diversityTwice(projectDiversityOnly(a))).toBeUndefined();
    expect(diversityTwice(sheetDiversityOnly(a))).toBeUndefined();
    expect(diversityTwice(site([group('g', 1, [row('Fire pump', 75, { df: 0 }), row('None', 0, { df: 0.8 })]), group('h', 0.9, [row('x', 5)], 0)]))).toBeUndefined();
    expect(diversityTwice({ ...a, groups: undefined })).toBeUndefined();
  });

  it('project factor only keeps generator load on the generator, whether its factor 0 is its own or the group\'s', () => {
    const b = site([group('g', 0.8, [row('Pump', 10), row('Fire pump', 75, { df: 0, essentialPct: 100 }), row('Fan', 5, { df: 0.5 })]), group('life', 0, [row('Smoke fan', 20, { essentialPct: 100 }), row('Lift', 8, { df: 0.7 })])]);
    const once = projectDiversityOnly(b);
    expect(assess(once).mdKva).toBeCloseTo((10 + 5 + 8) * 0.9, 6);
    expect(once.groups![0].types[0].rows[1].df).toBe(0);
    expect(once.groups![1].df).toBe(0);
    expect(diversityTwice(once)).toBeUndefined();
  });

  it('a reason keeps both until a factor changes', () => {
    const kept = keepBothDiversities(a, ' Between flats, then between groups ');
    expect(diversityTwice(kept)!.kept).toBe('Between flats, then between groups');
    expect(assess(kept).mdKva).toBeCloseTo(assess(a).mdKva, 9);
    expect(diversityTwice({ ...kept, supply: { ...kept.supply, coincidence: 0.8 } })!.kept).toBeUndefined();
    expect(diversityTwice(keepBothDiversities(a, ' '))!.kept).toBeUndefined();
    expect(projectDiversityOnly(kept)).not.toHaveProperty('diversityKept');
  });

  it('names one factor or the range of several', () => {
    expect([factorText([]), factorText([0.9]), factorText([0.7, 0.8, 0.9])]).toEqual(['1.00', '0.90', '0.70 to 0.90']);
  });

  it('no template starts with diversity of its own, so a new project does not use it twice', () => {
    for (const t of LOAD_TEMPLATES) expect(diversityTwice(site(addTemplate([], t, { to: 'new' }, 10).groups))).toBeUndefined();
  });
});
