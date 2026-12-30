import { describe, expect, it } from 'vitest';
import { newProject } from '../types';
import { createLaBoards, laBoardsStep } from './laBoards';
import { updateSupply } from './planToSld';
import { assess, DEFAULT_TYPES, newAssessment, withGroups, type LaSsStage, type LoadAssessment } from '../calc/loadAssessment';
import { addPanel, lvStage, setPanel } from '../calc/laPanels';
import { createMdbFromAssessment } from '../calc/loadAssessmentMdb';
import { substationsFromProject } from '../calc/dmSubstation';
import { boardTotals } from '../calc/summary';
import { summarize } from '../calc/spacePlan';
import { rmuTeeOffs } from '../calc/hvSupply';
import type { LaGroup } from '../calc/loadGroups';
import type { Project } from '../types';
import { panelSummary } from '../calc/panelDemand';
import { designCurrentA } from '../calc/electrical';

const group = (id: string, name: string, kind: LaGroup['kind'], rows: LaGroup['types'][0]['rows']): LaGroup => ({ id, name, kind, pf: 0.9, uf: 1, df: 1, types: [{ id: `${id}t`, label: 't', qty: 1, rows }] });
/** Made-up site: 2,700 kW normal demand at 0.9, and a 90 kW fire pump on the generator only. */
const site = (ss: LaSsStage = { count: 2, names: ['North', ''] }): LoadAssessment => {
  const a = withGroups(newAssessment(DEFAULT_TYPES[0], { gfaM2: 5000, floors: 3 }));
  return {
    ...a, txStage: { duty: 4 }, ssStage: ss, supply: { ...a.supply, pf: 0.9, coincidence: 0.9, sparePct: 10, maxLoadingPct: 80, voltage: 400, sizeList: 'market', txSizes: undefined, maxTxKva: 1000 },
    groups: [
      group('v', 'Villas', 'units', [{ id: 'a', label: 'Villa', kw: 1600 }]), group('f', 'Flats', 'units', [{ id: 'b', label: 'Flat', kw: 900 }]),
      group('s', 'Services', 'services', [{ id: 'c', label: 'Lifts', kw: 100, essentialPct: 50 }, { id: 'd', label: 'Water pumps', kw: 100, essentialPct: 50 }]),
      group('x', 'Fire fighting', 'services', [{ id: 'e', label: 'Fire pump', kw: 90, df: 0, essentialPct: 100 }])
    ]
  };
};
const empty = (): Project => ({ ...newProject('Test'), boards: [], feeders: [] });
const make = (p: Project, a: LoadAssessment) => createLaBoards(p, a)!;
const mains = (p: Project) => p.boards.filter((b) => !b.upstreamId);

describe('createLaBoards', () => {
  const a = site(), r = make(empty(), a), p = r.project;
  it('makes a section per transformer, with its substation, RMU and standby', () => {
    expect(mains(p).map((b) => [b.id, b.txRef, b.substation, b.sourceKva, b.ratedCurrentA])).toEqual([
      ['MDB-1A', 'TX-1A', 'SS-1 North', 1000, 1600], ['MDB-1B', 'TX-1B', 'SS-1 North', 1000, 1600], ['MDB-2A', 'TX-2A', 'SS-2', 1000, 1600], ['MDB-2B', 'TX-2B', 'SS-2', 1000, 1600]]);
    expect(p.rmus!.map((x) => [x.config, x.substation])).toEqual([['RRTTT', 'SS-1 North'], ['RRTTT', 'SS-2']]);
    expect(p.standbyTxs!.map((s) => [s.id, s.boards, s.substation, s.ratingA])).toEqual([['TX-1S', ['MDB-1A', 'MDB-1B'], 'SS-1 North', 1600], ['TX-2S', ['MDB-2A', 'MDB-2B'], 'SS-2', 1600]]);
    expect(p.ties ?? []).toEqual([]);
  });
  it('carries the whole load once: 2,700 kW, the fire pump apart', () => {
    expect(mains(p).reduce((s, b) => s + boardTotals(p, b.id).demandKw, 0)).toBeCloseTo(2700 * 0.9, 0); // aggregate MD
    expect(mains(p).reduce((s, b) => s + panelSummary(p, b).mdlKw, 0)).toBeCloseTo(2700, 0);
    const fire = p.feeders.filter((f) => f.fireOnly);
    expect(fire.reduce((s, f) => s + f.loadKw, 0)).toBeCloseTo(90, 1);
    expect(fire.every((f) => f.loadType === 'fire-pump' && p.boards.find((b) => b.id === f.boardId)!.kind === 'ESMDB')).toBe(true);
    expect(new Set(p.feeders.map((f) => f.id)).size).toBe(p.feeders.length);
  });
  it('gives every panel the incomer of the table, with a cable for it, and the essential board its generator', () => {
    const x = lvStage(a, assess(a))!;
    for (const q of x.panels) {
      const f = p.feeders.find((y) => y.feedsBoardId === q.id)!;
      expect([q.id, f.boardId, f.breakerRatingA]).toEqual([q.id, q.main, q.incomer]);
      expect(f.cableCsaMm2 * (f.parallel ?? 1)).toBeGreaterThan(6);
    }
    for (const b of p.boards.filter((y) => y.kind === 'ESMDB')) expect(b.standby).toMatchObject({ changeover: 'ATS' });
    expect(p.boards.filter((y) => y.kind === 'ESMDB')).toHaveLength(2);
  });
  it('is in step until the assessment changes', () => {
    expect(laBoardsStep(p, a)).toMatchObject({ inStep: true, boards: ['MDB-1A', 'MDB-1B', 'MDB-2A', 'MDB-2B'] });
    expect(laBoardsStep(p, a)!.boardsKw).toBeCloseTo(2700, 0);
    const more = { ...a, groups: a.groups!.map((g) => (g.id === 'f' ? group('f', 'Flats', 'units', [{ id: 'b', label: 'Flat', kw: 950 }]) : g)) };
    expect(laBoardsStep(p, more)!.inStep).toBe(false);
    expect(laBoardsStep(make(p, more).project, more)!.inStep).toBe(true);
    expect(laBoardsStep(empty(), a)).toBeUndefined();
  });
  it('again: the same boards, with your own feeders, cable lengths and generator kept', () => {
    const load = p.feeders.find((f) => f.fromRoom?.startsWith('la:p:'))!, own = { ...load, id: 'MY-1', name: 'Mine', fromRoom: undefined, loadKw: 5 };
    const edited: Project = {
      ...p, feeders: [...p.feeders.map((f) => (f.id === load.id || f.feedsBoardId === 'LVP-1.1' ? { ...f, lengthM: 77 } : f)), own],
      boards: p.boards.map((b) => (b.id === 'ESMDB-1' ? { ...b, standby: { ...b.standby!, kva: 2000 } } : b))
    };
    const s = make(edited, a), q = s.project;
    expect([s.created, s.removed, s.left]).toEqual([[], [], []]);
    expect(q.boards.map((b) => b.id)).toEqual(p.boards.map((b) => b.id));
    expect(q.feeders).toHaveLength(p.feeders.length + 1);
    expect(q.feeders.find((f) => f.id === 'MY-1')).toEqual(own);
    expect(q.feeders.find((f) => f.id === load.id)!.lengthM).toBe(77);
    expect(q.feeders.find((f) => f.feedsBoardId === 'LVP-1.1')!.lengthM).toBe(77);
    expect(q.boards.find((b) => b.id === 'ESMDB-1')!.standby!.kva).toBe(2000);
    expect(q.standbyTxs).toEqual(p.standbyTxs);
    expect(q.rmus).toEqual(p.rmus);
  });
  it('fewer substations take the spare boards away, except one that carries something of yours', () => {
    const one = { ...a, txStage: { duty: 4 }, ssStage: { count: 1, maxPerRoom: 6 } };
    const s = make(p, one);
    expect(mains(s.project).map((b) => b.id).sort()).toEqual(['MDB-1A', 'MDB-1B', 'MDB-1C', 'MDB-1D']);
    expect(s.project.standbyTxs!.map((t) => t.boards.length)).toEqual([4]);
    expect(s.project.rmus).toHaveLength(1);
    expect(rmuTeeOffs(s.project, s.project.rmus![0].name)).toBe(5);
    const mine = { ...p, feeders: [...p.feeders, { ...p.feeders.find((f) => f.fromRoom)!, id: 'MY-1', fromRoom: undefined, boardId: 'MDB-2B' }] };
    const t = make(mine, one);
    expect(t.left).toEqual(['MDB-2B']);
    expect(t.project.feeders.some((f) => f.id === 'MY-1')).toBe(true);
  });
  it('with no standby the sections get a normally open coupler, and the standby takes its place', () => {
    const none = { ...a, ssStage: { count: 2, standby: 'none' as const } }, q = make(empty(), none).project;
    expect(q.ties!.map((t) => [t.a, t.b, !!t.closed])).toEqual([['MDB-1A', 'MDB-1B', false], ['MDB-2A', 'MDB-2B', false]]);
    const back = make(q, a).project;
    expect(back.ties).toEqual([]);
    expect(back.standbyTxs).toHaveLength(2);
    const again = make(back, none).project;
    expect(again.standbyTxs).toBeUndefined();
    expect(again.ties).toHaveLength(2);
  });
  it('takes over the main boards of “Create MDB + feeders”, so the load is not there twice', () => {
    const old = createMdbFromAssessment(empty(), a), s = make(old.project, a);
    expect(mains(s.project).map((b) => b.id)).toEqual(old.boardIds);
    expect(mains(s.project).reduce((t, b) => t + boardTotals(s.project, b.id).demandKw, 0)).toBeCloseTo(2700 * 0.9, 0);
  });
  it('leaves boards of your own with the same reference alone, and says what is not placed', () => {
    const p0: Project = { ...empty(), boards: [{ id: 'MDB-1A', name: 'Mine', kind: 'MDB' }] };
    const x = lvStage(a, assess(a))!, open = setPanel(a, x, 'LVP-1.1', { main: 'MDB-2A' });
    const s = make(p0, open);
    expect(s.project.boards[0]).toEqual(p0.boards[0]);
    expect(s.created).toContain('MDB-1A-2');
    expect(s.openKva).toBeGreaterThan(100);
    const n = addPanel(a, x);
    expect(make(empty(), n.a).project.feeders.find((f) => f.feedsBoardId === n.id)!.breakerRatingA).toBe(100);
  });
  it('fills an empty space plan with the substations, and never one of your own', () => {
    const plan = p.spacePlan!;
    expect(r.spacePlan).toBe('filled');
    expect(plan.transformers.map((t) => [t.id, t.substation, !!t.standby])).toEqual([['TX-1A', 'SS-1 North', false], ['TX-1B', 'SS-1 North', false], ['TX-1S', 'SS-1 North', true], ['TX-2A', 'SS-2', false], ['TX-2B', 'SS-2', false], ['TX-2S', 'SS-2', true]]);
    const sum = summarize(plan);
    expect(sum.unassignedAreas).toEqual([]);
    expect(sum.unfedPanels).toEqual([]);
    expect(sum.demandKw).toBeCloseTo(2700, 0);
    expect(sum.demandKva).toBeCloseTo(3000 * 0.9 * 1.1, 0);
    expect(substationsFromProject(p).rooms.map((s) => [s.name, s.transformers])).toEqual([['SS-1 North', 3], ['SS-2', 3]]);
    const mine = { ...empty(), spacePlan: { ...plan, transformers: [{ id: 'TX-9', kva: 1500 }] } }, s = make(mine, a);
    expect(s.spacePlan).toBe('own');
    expect(s.project.spacePlan).toBe(mine.spacePlan);
  });
  it('a supply made from another space plan takes these boards and their standby away', () => {
    const plan = { ...p.spacePlan!, transformers: [{ id: 'T9', kva: 1500 }], panels: [], areas: [] };
    const s = updateSupply(p, plan);
    expect(s.project.boards.map((b) => b.id)).toEqual(['T9']);
    expect(s.project.standbyTxs).toEqual([]);
  });
  it('shows TCL, MD and aggregate MD: the demand factor of the loads, then the diversity once', () => {
    // One main board: 2 villas × 100 kW at 0.6 and 50 kW of pumps at 0.8; diversity 0.9.
    const b: LoadAssessment = { ...a, txStage: undefined, ssStage: undefined, supply: { ...a.supply, coincidence: 0.9 }, groups: [
      { ...group('v', 'Villas', 'units', [{ id: 'a', label: 'Load', kw: 100 }]), uf: 0.6, types: [{ id: 'v2', label: '2-bed', qty: 2, rows: [{ id: 'a', label: 'Load', kw: 100 }] }] },
      { ...group('s', 'Services', 'services', [{ id: 'c', label: 'Water pumps', kw: 50 }]), uf: 0.8 }] };
    const q = make(empty(), b).project, m = mains(q)[0];
    expect(mains(q)).toHaveLength(1);
    const sm = panelSummary(q, m);
    expect([sm.tclKw, sm.mdlKw, sm.aggregateKw!].map((v) => +v.toFixed(2))).toEqual([250, 160, 144]);
    expect(m.mdDemandFactor).toBeUndefined();
    expect(boardTotals(q, m.id).demandKw).toBeCloseTo(144, 2); // what the transformer and main breaker are checked with
    // The LV panels: their own MD, not the project's 0.80, and no diversity.
    const lv = q.boards.filter((x) => x.upstreamId).map((x) => panelSummary(q, x));
    expect(lv.reduce((s, x) => s + x.mdlKw, 0)).toBeCloseTo(160, 2);
    expect(lv.every((x) => x.aggregateKw === undefined)).toBe(true);
    const villas = q.feeders.find((f) => f.loadKw === 200)!;
    expect(designCurrentA(q.feeders.find((f) => f.feedsBoardId === villas.boardId)!, q)).toBeCloseTo(120000 / (Math.sqrt(3) * q.voltageV * 0.9), 1);
    // Another diversity is out of step until the boards are updated; a demand factor of your own is kept.
    const c = { ...b, supply: { ...b.supply, coincidence: 0.8 } };
    expect([laBoardsStep(q, b)!.inStep, laBoardsStep(q, c)!.inStep]).toEqual([true, false]);
    const own = { ...q, boards: q.boards.map((x) => (x.id === m.id ? { ...x, mdDemandFactor: 0.5 } : x)) };
    expect(make(own, c).project.boards.find((x) => x.id === m.id)).toMatchObject({ mdDemandFactor: 0.5, aggregateFactor: 0.8 });
  });
  it('nothing without a load', () => { expect(createLaBoards(empty(), { ...a, groups: [] })).toBeUndefined(); });
});
