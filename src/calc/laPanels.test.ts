import { describe, expect, it } from 'vitest';
import { assess, DEFAULT_TYPES, newAssessment, withGroups, type LaSsStage, type LoadAssessment } from './loadAssessment';
import { addPanel, lvStage, placePart, removePanel, setMain, setPanel, setParts, suggestAgain } from './laPanels';
import type { LaGroup } from './loadGroups';

const row = (id: string, kw: number, more = {}) => ({ id, label: id, kw, ...more });
const group = (id: string, name: string, kind: LaGroup['kind'], rows: LaGroup['types'][0]['rows']): LaGroup => ({ id, name, kind, pf: 1, uf: 1, df: 1, types: [{ id: `${id}t`, label: 't', qty: 1, rows }] });
/** Made-up site at unity power factor, so kW = kVA: 3,000 kVA, of it 100 essential, and a 90 kVA fire pump on the generator only. */
export const lvSite = (ss: LaSsStage = { count: 2 }, supply: Partial<LoadAssessment['supply']> = {}): LoadAssessment => {
  const a = withGroups(newAssessment(DEFAULT_TYPES[0], { gfaM2: 5000, floors: 3 }));
  return {
    ...a, txStage: { duty: 4 }, ssStage: ss,
    supply: { ...a.supply, pf: 0.9, coincidence: 0.9, sparePct: 10, maxLoadingPct: 80, voltage: 400, sizeList: 'market', txSizes: undefined, maxTxKva: 1000, ...supply },
    groups: [
      group('v', 'Villas', 'units', [row('villa', 1800)]), group('f', 'Flats', 'units', [row('flat', 1000)]),
      group('s', 'Services', 'services', [row('lift', 100, { essentialPct: 50 }), row('pump', 100, { essentialPct: 50 })]),
      group('x', 'Fire', 'services', [row('Fire pump', 90, { df: 0, essentialPct: 100 })])
    ]
  };
};
const run = (a: LoadAssessment) => lvStage(a, assess(a))!;

describe('lvStage: the suggestion', () => {
  const x = run(lvSite());
  it('gives each duty transformer a section, and a standby in each substation', () => {
    expect(x.txKva).toBe(1000);
    expect(x.mains.map((m) => [m.id, m.tx])).toEqual([['MDB-1A', 'TX-1A'], ['MDB-1B', 'TX-1B'], ['MDB-2A', 'TX-2A'], ['MDB-2B', 'TX-2B']]);
    expect(x.subs.map((s) => s.standby?.id)).toEqual(['TX-1S', 'TX-2S']);
    expect(x.mains[0].incomer).toBe(1600); // 1,000 kVA at 400 V is 1,443 A
  });
  it('places everything, and adds up to the site maximum demand', () => {
    expect(x.openKva).toBeCloseTo(0, 6);
    expect(x.diversifiedKva).toBeCloseTo(3000, 6);
    expect(x.designKva).toBeCloseTo(3000 * 0.9 * 1.1, 6);
    expect(x.matches).toBe(true);
    expect(x.mains.reduce((s, m) => s + m.diversifiedKva, 0)).toBeCloseTo(3000, 6);
    expect(x.normalKva).toBeCloseTo(2900, 6);
    expect(x.essentialKva).toBeCloseTo(190, 6);
  });
  it('divides the large lines and keeps every section inside its transformer', () => {
    expect(x.lines.find((l) => l.name === 'Villas')!.parts.length).toBeGreaterThan(1);
    expect(x.mains.every((m) => m.loading <= 1)).toBe(true);
    expect(Math.max(...x.mains.map((m) => m.loading))).toBeCloseTo((x.mains.reduce((m, y) => Math.max(m, y.diversifiedKva), 0) * 0.99) / 800, 6);
  });
  it('sizes the essential board for the fire pump, which stays out of the normal demand', () => {
    const e = x.panels.find((p) => p.id === 'ESMDB-1')!;
    expect(e.designKva).toBeCloseTo(50 + 45, 6); // half of the site: lifts and pumps 50 %, and the fire pump
    expect(e.diversifiedKva).toBeCloseTo(50, 6);
    expect(e.designA).toBeCloseTo(95000 / (Math.sqrt(3) * 400), 6); // 137 A
    expect(e.incomer).toBe(200); // 160 A would be 86 % loaded
  });
  it('has nothing without substations, and one breaker line for a single unit', () => {
    expect(lvStage({ ...lvSite(), groups: [] }, assess({ ...lvSite(), groups: [] }))).toBeUndefined();
    expect(run(lvSite({ count: 4, standby: 'none' })).subs.every((s) => !s.standby && s.mains.length === 1)).toBe(true);
  });
});

describe('lvStage: changes', () => {
  const a = lvSite(), x = run(a);
  it('removing a panel leaves its load to place, and the suggestion can come back', () => {
    const p = x.panels.find((q) => q.kind === 'lv')!, b = removePanel(a, x, p.id), y = run(b);
    expect(y.suggested).toBe(false);
    expect(y.openKva).toBeCloseTo(p.designKva, 6);
    expect(y.subs[0].note).toContain('not placed');
    expect(y.subs[0].state).toBe('warn');
    expect(run(suggestAgain(b)).openKva).toBeCloseTo(0, 6);
  });
  it('a new panel goes where load is open, and takes a part', () => {
    const last = x.panels.filter((q) => q.kind === 'lv' && q.ss === 1).pop()!, b = removePanel(a, x, last.id);
    const n = addPanel(b, run(b)), y = run(n.a), part = y.lines.flatMap((l) => l.parts).find((q) => q.openKva > 0)!;
    expect(y.panels.find((q) => q.id === n.id)!.ss).toBe(1);
    const z = run(placePart(n.a, y, part, 'normal', n.id));
    expect(z.panels.find((q) => q.id === n.id)!.designKva).toBeCloseTo(part.normalKva, 6);
  });
  it('a typed incomer that is too small turns the closed rows above it red', () => {
    const p = x.panels.find((q) => q.id === 'LVP-1.1')!, y = run(setPanel(a, x, p.id, { incomerA: 100 }));
    const q = y.panels.find((z) => z.id === p.id)!;
    expect([q.override, q.state]).toEqual([true, 'bad']);
    expect(y.subs[0].mains[q.section]).toMatchObject({ state: 'bad', note: 'LVP-1.1 over its incomer' });
    expect(y.subs[0].state).toBe('bad');
    expect(run(setPanel(a, y, p.id, { incomerA: undefined })).panels.find((z) => z.id === p.id)!.override).toBe(false);
  });
  it('another substation or type gives a new reference, and its lines are open again', () => {
    const p = x.panels.find((q) => q.id === 'LVP-1.1')!, b = setPanel(a, x, p.id, { main: 'MDB-2B' }), y = run(b);
    expect(y.panels.some((q) => q.id === 'LVP-1.1')).toBe(false);
    expect(y.panels.filter((q) => q.main === 'MDB-2B').some((q) => q.name === p.name && q.lines === 0)).toBe(true);
    expect(y.subs[0].openKva).toBeCloseTo(p.designKva, 6);
    // The other section of the same substation keeps both.
    const other = x.mains.find((m) => m.ss === 0 && m.id !== p.main)!.id;
    expect(run(setPanel(a, x, p.id, { main: other })).openKva).toBeCloseTo(0, 6);
  });
  it('dividing a line keeps its load, on the panel it had', () => {
    const l = x.lines.find((y) => y.name === 'Services')!, y = run(setParts(a, x, l.id, 2));
    const parts = y.lines.find((z) => z.id === l.id)!.parts;
    expect(parts.map((q) => q.ref)).toEqual([`${l.no}a`, `${l.no}b`]);
    expect(parts.reduce((s, q) => s + q.diversifiedKva, 0)).toBeCloseTo(l.diversifiedKva, 6);
    expect(y.openKva).toBeCloseTo(0, 6);
  });
  it('a name on a main board alone keeps the suggestion live', () => {
    expect(run(setMain(a, 'MDB-1A', { name: 'North' }))).toMatchObject({ suggested: true });
    expect(run(setMain(setMain(a, 'MDB-1A', { name: 'North' }), 'MDB-1A', { name: '' })).mains[0].name).toBe('Main LV panel, section A');
  });
  it('fewer substations leave out the panels that have no place, and bring them back', () => {
    const b = setPanel(a, x, 'LVP-2.1', { name: 'Mine' }), one = { ...b, ssStage: { count: 1 } };
    expect(run(one).panels.every((p) => p.ss === 0)).toBe(true);
    expect(run(one).subs[0].state).toBe('bad'); // the whole site on the panels of the first substation
    expect(run({ ...one, ssStage: { count: 2 } }).panels.find((p) => p.id === 'LVP-2.1')!.name).toBe('Mine');
  });
});
