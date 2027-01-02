import { describe, expect, it } from 'vitest';
import { assess, DEFAULT_TYPES, groupsFromAssessment, newAssessment, withGroups } from './loadAssessment';
import { groupTotals, newGroup, resetOverrides, rowFigures, setFlatDemand, typeTotals, type LaGroup } from './loadGroups';
import { addTemplate, findTemplates, isStartingGroup, LOAD_TEMPLATES } from './loadTemplates';

/** Worked out separately from the app, in the approved load template plan, for one unit: connected kW, connected kVA,
 * then the diversified kVA and demand kW with the individual demand factors and with 0.8 on every load. */
const PLAN: Record<string, [number, number, number, number, number, number]> = {
  'VL-01': [27.3878, 29.7527, 18.3512, 16.6887, 23.8022, 21.9102],
  'VL-02': [34.1017, 37.0049, 22.8827, 20.8316, 29.6039, 27.2814],
  'VL-03': [50.7535, 55.1727, 35.4389, 32.1497, 44.1381, 40.6028],
  'VL-04': [63.5584, 68.9632, 44.6233, 40.5267, 55.1706, 50.8467],
  'VL-05': [73.9467, 80.2001, 52.0858, 47.3092, 64.16, 59.1574],
  'VL-06': [81.3615, 88.2176, 57.466, 52.208, 70.5741, 65.0892],
  'VL-07': [87.0044, 94.2268, 61.3505, 55.7951, 75.3814, 69.6035],
  'AP-00': [11.0836, 12.0317, 6.8149, 6.1936, 8.6628, 7.9802],
  'AP-01': [14.7135, 15.9748, 9.2095, 8.3597, 11.5019, 10.5937],
  'AP-02': [19.4098, 20.9899, 11.9102, 10.8553, 15.1127, 13.9751],
  'AP-03': [29.2657, 31.4241, 17.2512, 15.8455, 22.6253, 21.0713],
  'AP-04': [34.2914, 36.9697, 20.7851, 18.9983, 26.6182, 24.6898],
  'AP-05': [37.3353, 40.2375, 22.6846, 20.7368, 28.971, 26.8814]
};
const template = (id: string) => LOAD_TEMPLATES.find((t) => t.id === id)!;
const start = () => withGroups(newAssessment(DEFAULT_TYPES.find((t) => t.id === 'villa')!, { gfaM2: 300, floors: 2, parkingM2: 0 }, { types: [] }));

describe('load templates against the approved plan', () => {
  it('has the seven villas and six apartments, each id once', () => {
    expect(LOAD_TEMPLATES.map((t) => t.id)).toEqual(Object.keys(PLAN));
  });
  it.each(LOAD_TEMPLATES.map((t) => [t.id, t] as const))('%s adds up to the plan with both factor settings', (id, t) => {
    const g = addTemplate([], t, { to: 'new' }).groups[0], p = PLAN[id].map((v, i) => (id.startsWith('AP') && i > 1 ? v / 0.9 : v)); // the plan's flats had 0.9 between units; now 1, see laDiversity.ts
    const one = typeTotals(g.types[0], g), flat = setFlatDemand([g], 0.8)[0], all = typeTotals(flat.types[0], flat);
    // The areas and densities are kept to two decimals, so a total may differ from the plan by a few watts.
    const got = [one.connectedKw, one.connectedKva, one.diversifiedKva, one.demandKw, all.diversifiedKva, all.demandKw];
    got.forEach((v, i) => expect(Math.abs(v - p[i])).toBeLessThan(0.01));
  });
  it('home air conditioning averages 60 to 80 W/m² and every item name is used once', () => {
    for (const t of LOAD_TEMPLATES) {
      const ac = t.rows.find((r) => r.type === 'AC')!;
      expect('density' in ac && ac.density >= 60 && ac.density <= 80).toBe(true);
      expect(new Set(t.rows.map((r) => r.label)).size).toBe(t.rows.length);
    }
  });
});

describe('adding a template', () => {
  it('replaces the starting group, then joins it as a second unit type with its quantity', () => {
    const a = start();
    expect(isStartingGroup(a.groups!)).toBe(true);
    const first = addTemplate(a.groups!, template('VL-03'), { to: 'replace' }, 4);
    expect(first.groups.map((g) => [g.name, g.df, g.types.map((t) => `${t.qty} × ${t.label}`)])).toEqual([['Villas', 1, ['4 × 3 bedrooms']]]);
    const two = addTemplate(first.groups, template('VL-04'), { to: 'group', id: first.groupId }, 2);
    expect(two.groups).toHaveLength(1);
    expect(groupTotals(two.groups[0]).demandKw).toBeCloseTo(4 * 32.15 + 2 * 40.53, 1);
    const ids = two.groups[0].types.flatMap((t) => t.rows.map((r) => r.id));
    expect(new Set(ids).size).toBe(ids.length);
  });
  it('a new group leaves the others alone and gets a name of its own; rows can be left out', () => {
    const one = addTemplate([], template('AP-02'), { to: 'new' }), two = addTemplate(one.groups, template('AP-02'), { to: 'new' }, 1, ['AP-02-6']);
    expect(two.groups[0]).toBe(one.groups[0]);
    expect(two.groups.map((g) => g.name)).toEqual(['Apartments', 'Apartments 2']);
    expect(two.groups[1].types[0].rows.map((r) => r.label)).not.toContain('Electric cooker');
  });
  it('shows how many of what an item stands for, and nothing about where a value comes from', () => {
    const rows = addTemplate([], template('VL-03'), { to: 'new' }).groups[0].types[0].rows;
    expect(rows.find((r) => r.label === 'Water heaters, bathrooms')).toMatchObject({ kw: 12, remarks: '4 × 3 kW' });
    expect(rows.flatMap((r) => (r.remarks ? [r.remarks] : [])).every((x) => /^\d+ × [\d.]+ kW$/.test(x))).toBe(true);
  });
  it('is found by words of its category and name', () => {
    expect(findTemplates('villa 3').map((t) => t.id)).toEqual(['VL-03']);
    expect(findTemplates('APARTMENT')).toHaveLength(6);
    expect(findTemplates('')).toHaveLength(13);
  });
});

describe('one demand factor for the whole assessment', () => {
  const g = (): LaGroup => addTemplate([], template('VL-03'), { to: 'new' }).groups[0];
  it('takes an item\'s own factor on top, and gives the individual factors back unchanged', () => {
    const before = g(), flat = setFlatDemand([before], 0.8)[0];
    expect(flat.types[0].rows.map((r) => rowFigures(r, flat).uf)).toEqual(Array(15).fill(0.8));
    const own = { ...flat, types: [{ ...flat.types[0], rows: flat.types[0].rows.map((r, i) => (i === 0 ? { ...r, flatUf: 0.6 } : r)) }] };
    expect(rowFigures(own.types[0].rows[0], own).uf).toBe(0.6);
    expect(setFlatDemand([own], undefined)).toEqual([before]);
    expect(setFlatDemand([resetOverrides(own)], undefined)[0].types[0].rows.map((r) => r.uf)).toEqual(before.types[0].rows.map((r) => r.uf));
  });
  it('keeps load on the generator only at its own factor, and applies to a group added later', () => {
    const fire: LaGroup = { ...g(), types: [{ id: 't', label: 'x', qty: 1, rows: [{ id: 'r', label: 'Fire pump', kw: 75, uf: 1, df: 0, essentialPct: 100 }] }] };
    const flat = setFlatDemand([fire], 0.8);
    expect(typeTotals(flat[0].types[0], flat[0])).toEqual(typeTotals(fire.types[0], fire));
    expect(newGroup(flat).flatUf).toBe(0.8);
    expect(newGroup([fire]).flatUf).toBeUndefined();
  });
  it('a new assessment opens with an individual demand factor on each item and the same result as its categories', () => {
    for (const t of DEFAULT_TYPES) {
      const a = newAssessment(t, { gfaM2: 5000, floors: 6, parkingM2: 500 }, { types: [] }), sheets = withGroups(a);
      const [group] = groupsFromAssessment(a), old = assess(a), now = assess(sheets);
      expect(group.flatUf).toBeUndefined();
      expect(group.types[0].rows.every((r) => r.df === undefined || r.df === 0)).toBe(true);
      expect(now.mdKva).toBeCloseTo(old.mdKva, 6);
      expect(now.generatorKvaRequired).toBeCloseTo(old.generatorKvaRequired, 6);
      // With one factor of 0.8 the demand is 0.8 of the connected load that is not on the generator only.
      const all = assess({ ...sheets, groups: setFlatDemand(sheets.groups!, 0.8) });
      const normal = old.categories.filter((c) => c.diversity > 0).reduce((s, c) => s + c.connectedKw, 0);
      expect(all.sumDemandKw).toBeCloseTo(normal * 0.8, 6);
    }
  });
});
