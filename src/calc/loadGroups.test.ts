import { describe, expect, it } from 'vitest';
import { assess, groupsFromAssessment, laTypes, newAssessment, withGroups, type LoadAssessment } from './loadAssessment';
import { assessmentFeeders } from './loadAssessmentMdb';
import { essentialState, groupCategories, groupTotals, hiddenOverrides, groupIssues, groupLetter, overrides, resetOverrides, rowFigures, setEssentialAll, summarize, typeTotals, type LaGroup } from './loadGroups';

const villa = (): LaGroup => ({
  id: 'g1', name: 'Villas', kind: 'units', pf: 0.9, uf: 0.6, df: 0.85,
  types: [{
    id: 't3', label: '3-bed', qty: 4, rows: [
      { id: 'r1', label: 'Lighting', area: 100, density: 15, uf: 0.9, essentialPct: 100 },
      { id: 'r2', label: 'Small power', area: 100, density: 35, uf: 0.15, essentialPct: 30 },
      { id: 'r3', label: 'Bedroom equipment', kw: 3.2, pf: 0.8 },
      { id: 'r4', label: 'HVAC', kw: 6, pf: 0.8, uf: 0.8 }
    ]
  }, { id: 't2', label: '2-bed', qty: 2, rows: [{ id: 'r5', label: 'Lighting', area: 80, density: 15 }] }]
});

describe('rowFigures', () => {
  it('area × density gives the kW, the group values apply unless the item overrides them', () => {
    const g = villa();
    const l = rowFigures(g.types[0].rows[0], g);
    expect(l.kw).toBeCloseTo(1.5, 6);
    expect(l.pf).toBe(0.9);
    expect(l.kva).toBeCloseTo(1.5 / 0.9, 6);
    expect(l.diversifiedKva).toBeCloseTo((1.5 / 0.9) * 0.9 * 0.85, 6);
    const h = rowFigures(g.types[0].rows[3], g);
    expect([h.pf, h.uf, h.df]).toEqual([0.8, 0.8, 0.85]);
    expect(h.demandKw).toBeCloseTo(6 * 0.8 * 0.85, 6);
  });
  it('the essential share is of the demand; diversity 0 means generator-only load counted in full', () => {
    const g = villa();
    expect(rowFigures(g.types[0].rows[1], g).essentialKw).toBeCloseTo(3.5 * 0.15 * 0.85 * 0.3, 6);
    const life = rowFigures({ id: 'x', label: 'Fire pump', kw: 75, df: 0, uf: 1, essentialPct: 100 }, g);
    expect(life.demandKw).toBe(0);
    expect(life.essentialKw).toBe(75);
  });
  it('an invalid power factor falls back to the group value', () => {
    const g = villa();
    expect(rowFigures({ id: 'x', label: 'x', kw: 9, pf: 0 }, g).kva).toBeCloseTo(10, 6);
  });
});

describe('group totals', () => {
  it('unit types add up × their quantity', () => {
    const g = villa();
    const one = typeTotals(g.types[0], g), two = typeTotals(g.types[1], g);
    const all = groupTotals(g);
    expect(all.diversifiedKva).toBeCloseTo(4 * one.diversifiedKva + 2 * two.diversifiedKva, 6);
    expect(all.connectedKw).toBeCloseTo(4 * one.connectedKw + 2 * two.connectedKw, 6);
  });
  it('summarize gives each group its share of the total', () => {
    const b: LaGroup = { id: 'g2', name: 'BOH', kind: 'units', pf: 0.85, uf: 0.7, df: 0.9, types: [{ id: 'b', label: 'BOH', qty: 1, rows: [{ id: 'k', label: 'Kitchen', kw: 120 }] }] };
    const s = summarize([villa(), b]);
    expect(s.rows.map((r) => r.letter)).toEqual(['A', 'B']);
    expect(s.rows[0].share + s.rows[1].share).toBeCloseTo(1, 9);
    expect(s.rows[1].totals.diversifiedKva).toBeCloseTo((120 / 0.85) * 0.7 * 0.9, 6);
    expect(s.rows[0].units).toBe(6);
  });
  it('letters run A…Z, AA…', () => { expect([0, 1, 25, 26, 27].map(groupLetter)).toEqual(['A', 'B', 'Z', 'AA', 'AB']); });
});

describe('overrides and essential marks', () => {
  it('counts, hides and resets overrides; marks essential for the whole group', () => {
    const g = villa();
    expect(overrides(g)).toBe(5); // r1 uf, r2 uf, r3 pf, r4 pf + uf
    expect(hiddenOverrides(g, ['pf'])).toBe(2);
    expect(hiddenOverrides(g, ['ess'])).toBe(2);
    const reset = resetOverrides(g);
    expect(overrides(reset)).toBe(0);
    expect(reset.types[0].rows[0].essentialPct).toBe(100); // essential is not a group-value override
    expect(essentialState(g)).toBe('mixed');
    expect(essentialState(setEssentialAll(g, 50))).toBe('all');
    expect(essentialState(setEssentialAll(g, 0))).toBe('none');
  });
  it('flags values outside 0–1 and empty quantities', () => {
    const g = villa(); g.types[0].qty = 0; g.types[0].rows[0].uf = 1.4; g.types[0].rows[2].pf = 1.2;
    expect(groupIssues([g]).length).toBe(3);
  });
});

describe('the assessment on group sheets', () => {
  const types = laTypes();
  it('every starting type opens on group sheets with the same maximum demand, transformers and generator', () => {
    for (const t of types) {
      const a = newAssessment(t, { gfaM2: 12000, floors: 8, parkingM2: 3000 });
      const old = assess(a), now = assess(withGroups(a));
      expect(now.mdKw).toBeCloseTo(old.mdKw, 6);
      expect(now.mdKva).toBeCloseTo(old.mdKva, 6);
      expect(now.connectedKw).toBeCloseTo(old.connectedKw, 6);
      expect(now.generatorKw).toBeCloseTo(old.generatorKw, 6);
      expect(now.generatorKvaRequired).toBeCloseTo(old.generatorKvaRequired, 6);
      expect(now.tx).toEqual(old.tx);
      expect(now.generatorKva).toBe(old.generatorKva);
    }
  });
  it('is the load once groups are set: the area schedule no longer changes the result', () => {
    const a = withGroups(newAssessment(types[0], { gfaM2: 10000, floors: 6 }));
    const before = assess(a).mdKva;
    const b: LoadAssessment = { ...a, rows: a.rows.map((r) => ({ ...r, ltg: r.ltg * 3 })) };
    expect(assess(b).mdKva).toBe(before);
  });
  it('uses each item\'s own power factor, the project coincidence and the spare', () => {
    const g = villa();
    const base = withGroups(newAssessment(types[0], { gfaM2: 5000, floors: 2 }));
    const a: LoadAssessment = { ...base, groups: [g], supply: { ...base.supply, coincidence: 0.9, sparePct: 10 } };
    const t = groupTotals(g);
    const r = assess(a);
    expect(r.mdKva).toBeCloseTo(t.diversifiedKva * 0.9 * 1.1, 6);
    expect(r.mdKw).toBeCloseTo(t.demandKw * 0.9 * 1.1, 6);
    expect(r.generatorKvaRequired).toBeCloseTo(Math.max(t.essentialKva, t.essentialKw / 0.8) * base.supply.genMargin, 6);
    expect(r.categories.reduce((x, c) => x + c.demandKw, 0)).toBeCloseTo(t.demandKw, 6);
  });
  it('the categories join the unit types by item name and carry the essential share', () => {
    const cats = groupCategories([villa()]);
    const light = cats.find((c) => c.label === 'Lighting')!;
    expect(light.connectedKw).toBeCloseTo(4 * 1.5 + 2 * 1.2, 6);
    expect(cats.every((c) => c.key.startsWith('custom:'))).toBe(true);
  });
  it('Create MDB + feeders reads the groups: feeders carry the connected kW and the demand factor', () => {
    const a = withGroups(newAssessment(types[0], { gfaM2: 10000, floors: 6 }));
    const feeders = assessmentFeeders(a);
    expect(feeders.length).toBeGreaterThan(1);
    // Fire and life safety runs on the generator only: its feeders are not in the normal demand.
    const demand = feeders.filter((f) => !f.life).reduce((x, f) => x + f.kw * f.demandFactor, 0);
    expect(demand).toBeCloseTo(assess(a).sumDemandKw, 1);
  });
  it('groupsFromAssessment keeps the assessment\'s power factor as the group value', () => {
    const a = newAssessment(types[0], { gfaM2: 8000, floors: 4 });
    expect(groupsFromAssessment(a)[0].pf).toBe(a.supply.pf);
  });
});

describe('group sheets in the design basis and the MDB', () => {
  const grouped = (): LoadAssessment => {
    const base = withGroups(newAssessment(laTypes()[0], { gfaM2: 9000, floors: 6 }));
    const g = villa();
    g.types[0].rows[0].essentialPct = 100;
    return { ...base, groups: [g, { id: 'g2', name: 'Services', kind: 'services', pf: 0.85, uf: 1, df: 1, types: [{ id: 'ts', label: 'Services', qty: 1, rows: [{ id: 'f', label: 'Fire pump', kw: 75, pf: 0.8, essentialPct: 100 }] }] }] };
  };
  it('the Design Basis section lists the groups instead of the area schedule and services', async () => {
    const { loadAssessmentBasis } = await import('../docs/designBasis');
    const a = grouped();
    const b = loadAssessmentBasis(a);
    expect(b.rows).toEqual([]);
    expect(b.services).toEqual([]);
    expect(b.groups?.map((x) => x.name)).toEqual(['Villas', 'Services']);
    const r = assess(a);
    expect(b.pf).toBeCloseTo(r.mdKw / r.mdKva, 9);
    expect(b.mdKva).toBeCloseTo(r.mdKva, 9);
    expect(b.categories.every((c) => !c.label.includes('(custom)'))).toBe(true);
  });
  it('Create MDB + feeders gives a feeder per unit type, with the power factor and demand factor of its loads', async () => {
    const { createMdbFromAssessment } = await import('./loadAssessmentMdb');
    const { sampleProject } = await import('../data/sampleProject');
    const a = grouped();
    const res = createMdbFromAssessment({ ...sampleProject, loadAssessment: a }, a);
    const fire = res.project.feeders.find((f) => f.fromRoom?.startsWith('la:') && f.name.includes('Fire pump'));
    expect(fire?.powerFactor).toBeCloseTo(0.8, 6);
    // By hand, one 3-bed: normal 2.45 + 3.2 + 6 = 11.65 kW, 14.22 kVA, demand 6.02 kW; essential 1.5 + 1.05 = 2.55 kW, demand 1.28 kW.
    const beds = res.project.feeders.filter((f) => f.name.includes('3-bed')).map((f) => [f.loadKw, f.powerFactor, +f.demandFactor.toFixed(2), !!f.essential]);
    expect(beds).toEqual([[46.6, 0.819, 0.52, false], [10.2, 0.9, 0.5, true]]);
    expect(res.added).toBe(4); // 3-bed, 3-bed (essential), 2-bed and the fire pump
  });
});
