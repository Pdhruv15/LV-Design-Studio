import { describe, expect, it } from 'vitest';
import { newProject, type Project } from '../types';
import { DEFAULT_TYPES, newAssessment, withGroups, type LoadAssessment } from '../calc/loadAssessment';
import type { LaGroup } from '../calc/loadGroups';
import { wholeShares } from '../calc/laSubstations';
import { evaluateProject } from '../calc/electrical';
import { panelSummary } from '../calc/panelDemand';
import { normalTotals } from '../calc/summary';
import { addLaPanels, followAssessment, laLinkRows, laTypeRows, linkAgain } from './laLink';
import { syncTypical } from './typicalDbs';
import { deleteBoard } from './edit';
import { updateCircuit } from './schedule';
import { duplicateBoard } from './sldMenuEdit';

type Rows = LaGroup['types'][0]['rows'];
const group = (id: string, name: string, kind: LaGroup['kind'], qty: number, rows: Rows): LaGroup => ({ id, name, kind, pf: 0.9, uf: 0.6, df: 1, types: [{ id: 't', label: name, qty, rows }] });
const villa = (k: number): Rows => [{ id: 'a', label: 'Lighting', kw: 3 * k }, { id: 'b', label: 'Air conditioning', kw: 20 * k, uf: 0.8 }, { id: 'c', label: 'Water heaters', kw: 4 * k }];
/** Made-up site: 20 villas of 27 kW, 10 of 54 kW, and services. MD: 20 × 20.2 + 10 × 40.4 + 48 = 856 kW. */
const site = (big = 10): LoadAssessment => {
  const a = withGroups(newAssessment(DEFAULT_TYPES[0], { gfaM2: 5000, floors: 2 }));
  return {
    ...a, txStage: { duty: 2 }, ssStage: { count: 1 }, supply: { ...a.supply, pf: 0.9, coincidence: 0.9, sparePct: 10, maxLoadingPct: 80, voltage: 400, sizeList: 'market', txSizes: undefined, maxTxKva: 1000 },
    groups: [group('v', 'Small villas', 'units', 20, villa(1)), group('w', 'Large villas', 'units', big, villa(2)), group('s', 'Common services', 'services', 1, [{ id: 'p', label: 'Water pumps', kw: 80, essentialPct: 50 }])]
  };
};
const empty = (): Project => ({ ...newProject('T'), boards: [], feeders: [] });
const rows = (p: Project) => laLinkRows(p, p.loadAssessment!)!;
const panels = (p: Project) => rows(p).flatMap((m) => m.panels);
const all = (as: 'load' | 'dbs', a = site()) => {
  const picks = Object.fromEntries(laLinkRows(empty(), a)!.flatMap((m) => m.panels).map((q) => [q.id, q.units.length ? as : 'load' as const]));
  return addLaPanels(empty(), a, picks)!;
};
const circuits = (p: Project, id: string) => p.feeders.filter((f) => f.boardId === id);
const mdOnSld = (p: Project) => rows(p).reduce((s, m) => s + (m.sldKw ?? 0), 0);

describe('whole units', () => {
  it('divides a quantity into whole numbers and never loses one', () => {
    expect(wholeShares(20, [1, 1, 1])).toEqual([7, 7, 6]);
    expect(wholeShares(10, [2, 1, 1])).toEqual([5, 3, 2]);
    expect(wholeShares(4, [1, 1, 1], 2)).toEqual([1, 1, 2]);
    expect(wholeShares(1, [1, 1])).toBeUndefined();
    expect(wholeShares(7.5, [1, 1])).toBeUndefined();
  });
  it('puts whole villas on every panel, all of them', () => {
    const units = laLinkRows(empty(), site())!.flatMap((m) => m.panels).flatMap((q) => q.units);
    expect(units.every((u) => Math.abs(u.units - Math.round(u.units)) < 1e-6)).toBe(true);
    expect(units.reduce((s, u) => s + u.units, 0)).toBeCloseTo(30, 6);
  });
});

describe('panels from the load assessment on the SLD', () => {
  it('adds only the panels picked, with the main panel above them', () => {
    const a = site(), first = laLinkRows(empty(), a)![0].panels[0], r = addLaPanels(empty(), a, { [first.id]: 'load' })!;
    expect(r.project.boards.map((b) => b.id)).toEqual([first.main, first.id]);
    expect(panels(r.project).filter((q) => q.stage !== 'none').map((q) => q.id)).toEqual([first.id]);
    expect(r.project.loadAssessment!.lvStage!.panels).toBeTruthy(); // the places are written down
    const again = addLaPanels(r.project, r.project.loadAssessment!, { [first.id]: 'load' })!;
    expect(again.panels).toEqual([]);
    expect(again.project.feeders).toHaveLength(r.project.feeders.length);
  });
  it('as concept the SLD carries the MD of the assessment', () => {
    const p = all('load').project;
    for (const q of panels(p)) expect(q.sldKw!, q.id).toBeCloseTo(q.assessKw, 1);
    expect(rows(p).reduce((s, m) => s + m.assessKw, 0)).toBeCloseTo(856, 0);
    expect(mdOnSld(p)).toBeCloseTo(856, 0);
  });
  it('as DBs it carries the same MD, with one DB per villa and no load twice', () => {
    const r = all('dbs'), p = r.project;
    expect(r.dbs).toHaveLength(30);
    expect(new Set([...p.boards, ...p.feeders].map((b) => b.id)).size).toBe(p.boards.length + p.feeders.length);
    for (const q of panels(p)) expect(q.sldKw!, q.id).toBeCloseTo(q.assessKw, 1);
    expect(mdOnSld(p)).toBeCloseTo(856, 0);
    const lead = laTypeRows(p, p.loadAssessment!)[0].lead!;
    expect(circuits(p, lead).map((f) => [f.name, f.loadKw]).sort()).toEqual([['Air conditioning', 20], ['Lighting', 3], ['Water heaters', 4]]);
    expect(normalTotals(p, lead).demandKw).toBeCloseTo(20.2, 2);
    expect(panelSummary(p, p.boards.find((b) => b.id === lead)!).mdlKw).toBeCloseTo(20.2, 2); // as on the drawing, not TCL × the project's 0.80
    expect(p.boards.filter((b) => b.typical === 'lead')).toHaveLength(2);
  });
  it('every breaker and cable made passes, also on a panel added later with short cables', () => {
    const a = site(), qs = laLinkRows(empty(), a)!.flatMap((m) => m.panels).filter((q) => q.units.length), sets = (lengthM: number) => Object.fromEntries(laTypeRows(empty(), a).map((t) => [t.key, { prefix: t.prefix, lengthM, circuits: true }]));
    const bad = (p: Project) => evaluateProject(p).filter((r) => r.status === 'bad').map((r) => r.feeder.id);
    let p = empty();
    for (const [i, q] of qs.entries()) { p = addLaPanels(p, p.loadAssessment ?? a, { [q.id]: 'dbs' }, sets(i ? 10 : 80))!.project; expect(bad(p), q.id).toEqual([]); }
  });
  it('equipment from the rooms stays a load on its panel, never a DB', () => {
    const a = site(), lifts: LaGroup = { ...group('bi-equipment', 'Equipment', 'units', 3, [{ id: 'l', label: 'Equipment', kw: 12, uf: 1 }]), from: 'building' };
    const r = all('dbs', { ...a, groups: [...a.groups!, lifts] }), p = r.project;
    expect(r.dbs).toHaveLength(30);
    expect(laTypeRows(p, p.loadAssessment!).map((t) => t.name)).toEqual(['Small villas', 'Large villas']);
    expect(panels(p).some((q) => q.load.includes('Equipment'))).toBe(true);
    for (const q of panels(p)) expect(q.sldKw!, q.id).toBeCloseTo(q.assessKw, 1);
    expect(mdOnSld(p)).toBeCloseTo(856 + 36, 0);
  });
  it('a concept panel can become DBs later', () => {
    const c = all('load').project, id = panels(c).find((q) => q.units.length)!.id, r = addLaPanels(c, c.loadAssessment!, { [id]: 'dbs' })!;
    expect(r.panels).toEqual([]);
    expect(r.detailed).toEqual([id]);
    expect(panels(r.project).find((q) => q.id === id)!.stage).toBe('detailed');
    expect(mdOnSld(r.project)).toBeCloseTo(856, 0);
    expect(addLaPanels(r.project, r.project.loadAssessment!, { [id]: 'dbs' })!.dbs).toEqual([]);
  });
});

describe('a copy of a panel', () => {
  it('is a board of its own: the assessment keeps the first one and never touches the copy', () => {
    const p = all('load').project, id = panels(p).find((q) => q.units.length)!.id, d = duplicateBoard(p, id), copy = d.select!.id;
    expect(d.project.boards.find((b) => b.id === copy)!.generated).toBeUndefined();
    const q = followAssessment(d.project, { ...d.project.loadAssessment!, gfaM2: 6000 });
    expect(circuits(q, copy)).toHaveLength(circuits(p, id).length);
    expect(panels(q).find((x) => x.id === id)!.board).toBe(id);
  });
});

describe('a change of the load assessment', () => {
  it('goes to the concept panels', () => {
    const p = all('load').project, q = followAssessment(p, { ...site(14), lvStage: p.loadAssessment!.lvStage });
    expect(mdOnSld(q)).toBeCloseTo(856 + 4 * 40.4, 0);
    for (const x of panels(q)) expect(x.sldKw!, x.id).toBeCloseTo(x.assessKw, 1);
  });
  it('never changes a panel in detailed design: only the difference is shown', () => {
    const p = all('dbs').project, q = followAssessment(p, { ...site(14), lvStage: p.loadAssessment!.lvStage });
    const db = (x: Project) => { const ids = new Set(x.boards.filter((b) => b.laDetailed || b.typical).map((b) => b.id)); return [x.boards.filter((b) => ids.has(b.id)), x.feeders.filter((f) => ids.has(f.boardId) || ids.has(f.feedsBoardId ?? ''))]; };
    expect(db(q)).toEqual(db(p));
    expect(panels(q).reduce((s, x) => s + x.assessKw - x.sldKw!, 0)).toBeCloseTo(4 * 40.4, 0);
  });
  it('leaves a panel deleted on the SLD off it, and shows one the assessment no longer has', () => {
    const p = all('dbs').project, id = panels(p).find((q) => q.units.length)!.id, cut = deleteBoard(p, id), q = followAssessment(cut, { ...cut.loadAssessment!, gfaM2: 6000 });
    expect(panels(q).find((x) => x.id === id)!.stage).toBe('none');
    const st = p.loadAssessment!.lvStage!, less = followAssessment(p, { ...p.loadAssessment!, lvStage: { ...st, panels: st.panels!.filter((x) => x.id !== id) } });
    expect(panels(less).find((x) => x.id === id)).toMatchObject({ stage: 'gone', assessKw: 0 });
  });
});

describe('typical DBs', () => {
  const p = all('dbs').project, t = laTypeRows(p, p.loadAssessment!)[0], lead = t.lead!, other = p.boards.find((b) => b.typical === 'linked' && b.generated === t.key)!.id;
  const edit = (x: Project, id: string, watts: number) => { const f = circuits(x, id).find((y) => y.name === 'Lighting')!; return syncTypical(updateCircuit(x, f.id, { loadItems: [{ ...f.loadItems![0], unitWatts: watts }] }), x); };
  const light = (x: Project, id: string) => circuits(x, id).find((f) => f.name === 'Lighting')!.loadKw;
  it('a change of the typical DB goes to all its DBs, not to the other type', () => {
    const q = edit(p, lead, 3500);
    expect(q.boards.filter((b) => b.generated === t.key).map((b) => light(q, b.id))).toEqual(Array(20).fill(3.5));
    expect(q.boards.filter((b) => b.generated !== t.key && b.typical).every((b) => light(q, b.id) === 6)).toBe(true);
    expect(new Set(q.feeders.map((f) => f.id)).size).toBe(q.feeders.length);
  });
  it('a DB changed itself stands on its own, and can be linked again', () => {
    const q = edit(p, other, 1000);
    expect(q.boards.find((b) => b.id === other)!.typical).toBeUndefined();
    const r = edit(q, lead, 3500);
    expect([light(r, other), light(r, lead)]).toEqual([1, 3.5]);
    expect(laTypeRows(r, r.loadAssessment!)[0].own).toEqual([other]);
    const back = linkAgain(r, other);
    expect([light(back, other), back.boards.find((b) => b.id === other)!.typical]).toEqual([3.5, 'linked']);
  });
  it('its cable length is its own', () => {
    const q = syncTypical({ ...p, feeders: p.feeders.map((f) => (f.feedsBoardId === other ? { ...f, lengthM: 75 } : f)) }, p);
    expect(q.boards.find((b) => b.id === other)!.typical).toBe('linked');
    expect(edit(q, lead, 3500).feeders.find((f) => f.feedsBoardId === other)!.lengthM).toBe(75);
  });
  it('the next DB is the typical one when it is deleted; a copy never makes a second one', () => {
    const q = syncTypical(deleteBoard(p, lead), p);
    expect(q.boards.filter((b) => b.generated === t.key && b.typical === 'lead')).toHaveLength(1);
    const d = syncTypical(duplicateBoard(p, lead).project, p);
    expect(d.boards.filter((b) => b.generated === t.key && b.typical === 'lead').map((b) => b.id)).toEqual([lead]);
  });
  it('leaves a project without them untouched', () => { const e = all('load').project, n = { ...e, name: 'x', boards: [...e.boards] }; expect(syncTypical(n, e)).toBe(n); });
});
