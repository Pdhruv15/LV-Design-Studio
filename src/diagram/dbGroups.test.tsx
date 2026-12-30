// @vitest-environment jsdom
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, describe, expect, it, vi } from 'vitest';
import SystemDiagram from '../components/SystemDiagram';
import { evaluateProject } from '../calc/electrical';
import { DEFAULT_TYPES, newAssessment, withGroups, type LoadAssessment } from '../calc/loadAssessment';
import { drawnProject, setOf, sheetHash, type DrawingSheet } from '../model/drawingSet';
import { addLaPanels, laLinkRows } from '../model/laLink';
import { sldMenu, type SldMenuState } from '../model/sldMenu';
import { syncTypical } from '../model/typicalDbs';
import { newProject, type Feeder, type Project } from '../types';
import { dbGroupKey, drawnFeederIds, drawnFor, groupEqualDbs, shortRefs } from './dbGroups';
import type { DrawnProject } from './separateBoards';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

/** Made-up site: 10 villas of one type and 6 of another, each type on a panel of its own. */
function site(): Project {
  const g = (id: string, name: string, qty: number, k: number) => ({ id, name, kind: 'units', pf: 0.9, uf: 0.6, df: 1, types: [{ id: 't', label: name, qty, rows: [['Lighting', 3], ['Air conditioning', 14], ['Cooker', 6]].map(([label, kw], i) => ({ id: `r${i}`, label, kw: (kw as number) * k })) }] });
  const a0 = withGroups(newAssessment(DEFAULT_TYPES[0], { gfaM2: 5000, floors: 2 }));
  const a = { ...a0, txStage: { duty: 1 }, ssStage: { count: 1, standby: 'none' }, supply: { ...a0.supply, pf: 0.9, coincidence: 0.9 }, groups: [g('v', '2-bedroom villas', 10, 1), g('w', '3-bedroom villas', 6, 1.4)] } as unknown as LoadAssessment;
  const e: Project = { ...newProject('T'), boards: [], feeders: [] };
  return addLaPanels(e, a, Object.fromEntries(laLinkRows(e, a)!.flatMap((m) => m.panels).map((q) => [q.id, 'dbs' as const])))!.project;
}
const none = () => new Set<string>();
const groups = (p: Project, failing = none) => Object.values((groupEqualDbs(p, p, failing) as DrawnProject).dbGroups ?? {});
const incomer = (p: Project, id: string, patch: Partial<Feeder>): Project => ({ ...p, feeders: p.feeders.map((f) => (f.feedsBoardId === id ? { ...f, ...patch } : f)) });
let root: Root | undefined;
afterEach(() => { act(() => root?.unmount()); root = undefined; document.body.innerHTML = ''; });
const draw = (p: Project, more: Partial<Parameters<typeof SystemDiagram>[0]> = {}) => {
  const container = document.body.appendChild(document.createElement('div'));
  root = createRoot(container);
  act(() => root!.render(<SystemDiagram project={p} calcProject={p} results={evaluateProject(p)} selectedFeederId={null} selectedBoardId={null} onSelectFeeder={() => {}} onSelectBoard={() => {}} {...more} />));
  return { container };
};
const texts = (c: HTMLElement) => [...c.querySelectorAll('svg text')].map((t) => t.textContent);

describe('references in short', () => {
  it.each([
    [['DB-A-01', 'DB-A-02', 'DB-A-03'], 'DB-A-01 to 03'],
    [['DB-A-01', 'DB-A-03', 'DB-A-04', 'DB-A-05'], 'DB-A-01, 03 to 05'],
    [['DB-A-01', 'DB-A-02'], 'DB-A-01, 02'],
    [['DB-A-09', 'DB-A-10', 'DB-A-11', 'DB-B-01'], 'DB-A-09 to 11, DB-B-01'],
    [['Villa', 'DB-A-01'], 'DB-A-01, Villa'],
    [['D1', 'D3', 'D5', 'D7', 'D9'], 'D1, 3, 5 …']
  ])('%j', (ids, want) => expect(shortRefs(ids)).toBe(want));
});

describe('equal DBs as one symbol', () => {
  it('one symbol per type and panel, standing for every DB', () => {
    const p = site();
    expect(groups(p).map((g) => [g.label, g.name])).toEqual([['DB-A-01 to 10 (10 nos.)', '2-bedroom villas'], ['DB-B-01 to 06 (6 nos.)', '3-bedroom villas']]);
    const d = groupEqualDbs(p, p, none);
    expect(d.boards).toHaveLength(p.boards.length - 14);
    expect(drawnFor(d)('DB-A-07')).toBe('DB-A-01');
    for (const f of p.feeders.filter((x) => x.feedsBoardId)) expect(drawnFeederIds(d).has(f.id)).toBe(true);
    expect(groupEqualDbs(d, p, none)).toBe(d);
  });
  it('a DB changed by itself has its own symbol, and the ways keep their numbers', () => {
    const p = site(), q = syncTypical({ ...p, feeders: p.feeders.map((f) => (f.boardId === 'DB-A-02' && f.name === 'Lighting' ? { ...f, loadKw: 5 } : f)) }, p);
    expect(groups(q).map((g) => g.label)).toEqual(['DB-A-01, 03 to 10 (9 nos.)', 'DB-B-01 to 06 (6 nos.)']);
    const d = groupEqualDbs(q, q, none) as DrawnProject, way = (id: string) => d.wayNos![q.feeders.find((f) => f.feedsBoardId === id)!.id];
    expect([way('DB-A-01'), way('DB-A-02')]).toEqual(['1, 3–10', '2']);
  });
  it('another breaker or cable size is another group; another length is a range', () => {
    const p = site();
    expect(groups(incomer(p, 'DB-A-04', { lengthM: 75 }))[0]).toMatchObject({ label: 'DB-A-01 to 10 (10 nos.)', lengths: '40–75' });
    expect(groups(incomer(p, 'DB-A-04', { cableCsaMm2: 70 }))[0].label).toBe('DB-A-01 to 03, 05 to 10 (9 nos.)');
  });
  it('a DB that fails a check is not behind the symbol of those that pass', () => {
    const p = site(), circuit = p.feeders.find((f) => f.boardId === 'DB-A-05')!.id;
    expect(groups(p, () => new Set([circuit]))[0].label).toBe('DB-A-01 to 04, 06 to 10 (9 nos.)');
  });
  it('a DB with a fault point keeps its own symbol for the mark', () => {
    const p = { ...site(), faultPoints: [{ id: 'F1', boardId: 'DB-A-03' }] } as Project;
    expect(groups(p)[0].label).toBe('DB-A-01, 02, 04 to 10 (9 nos.)');
  });
  it('Show each DB opens that group only; without typical DBs nothing changes', () => {
    const p = site(), key = dbGroupKey(p.boards.find((b) => b.id === 'DB-A-01')!);
    expect(groups({ ...p, drawing: { openDbs: [key] } }).map((g) => g.label)).toEqual(['DB-B-01 to 06 (6 nos.)']);
    const plain = { ...p, boards: p.boards.map(({ typical: _t, ...b }) => b) };
    expect(groupEqualDbs(plain, plain, none)).toBe(plain);
  });
});

describe('the drawing', () => {
  it('prints the references, the quantity and the load of each, with the totals of all the DBs', () => {
    const p = incomer(site(), 'DB-A-04', { lengthM: 60 }), t = texts(draw(p).container);
    for (const s of ['DB-A-01 to 10 (10 nos.)', '2-bedroom villas', 'TCL 23.00 kW each', 'MD 13.80 kW each', '1–10', 'TCL = 230.00 kW', 'MD = 138.00 kW']) expect(t).toContain(s);
    expect(t.some((x) => /^10 × \d+A TPN/.test(x!))).toBe(true);
    expect(t.some((x) => x?.endsWith('40–60m'))).toBe(true);
    expect(t).not.toContain('DB-A-02');
  });
  it('the study tabs draw every DB', () => {
    expect(texts(draw(site(), { study: 'shortCircuit' }).container)).toContain('DB-A-02');
  });
  it('a DB behind the symbol, picked in the panel tree, marks the symbol', () => {
    expect(draw(site(), { selectedFeederId: site().feeders.find((f) => f.feedsBoardId === 'DB-A-07')!.id }).container.querySelector('g.fd.sel text.lod-name')?.textContent).toBe('DB-A-01 to 10 (10 nos.)');
  });
  it('its menu edits the typical DB and opens the group', () => {
    const p = site(), onMenu = vi.fn(), onDrawing = vi.fn();
    const s = { project: p, calcProject: p, results: [], layers: {}, outages: [] } as unknown as SldMenuState;
    const { container } = draw(p, { menuFor: (t) => sldMenu(s, t), onMenu, onDrawing });
    const open = () => act(() => { [...container.querySelectorAll('g.fd')].find((g) => g.textContent!.includes('DB-A-01 to 10'))!.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true })); });
    const pick = (label: string) => act(() => { [...container.querySelectorAll<HTMLElement>('.cad-menu button')].find((b) => b.textContent!.includes(label))!.click(); });
    open();
    pick('Edit typical DB (DB-A-01)…');
    expect(onMenu).toHaveBeenCalledWith({ kind: 'board', id: 'DB-A-01' }, 'edit', undefined);
    open();
    pick('Show each DB');
    const key = dbGroupKey(p.boards.find((b) => b.id === 'DB-A-01')!);
    expect(onDrawing).toHaveBeenCalledWith({ openDbs: [key] });
    const q = { ...p, drawing: { openDbs: [key] } };
    const rows = JSON.stringify(sldMenu({ ...s, project: q, calcProject: q }, { kind: 'board', id: 'DB-A-03' })!.items);
    expect(rows).toContain('Group equal DBs');
  });
});

describe('the printed sheet', () => {
  it('groups the same way, and opening a group changes the sheet', () => {
    const p = site(), set = setOf(p), sheet = { id: 'x', number: 'E-01', title: 'SLD', kind: 'system', size: 'auto', boards: p.boards.map((b) => b.id) } as DrawingSheet;
    expect(Object.values(drawnProject(p, set, sheet).dbGroups ?? {}).map((g) => g.label)).toEqual(['DB-A-01 to 10 (10 nos.)', 'DB-B-01 to 06 (6 nos.)']);
    const q: Project = { ...p, drawing: { openDbs: [dbGroupKey(p.boards.find((b) => b.id === 'DB-A-01')!)] } };
    expect(sheetHash(q, set, sheet)).not.toBe(sheetHash(p, set, sheet));
    expect(sheetHash({ ...p, drawing: { openDbs: ['gone|la:db:x'] } }, set, sheet)).toBe(sheetHash(p, set, sheet));
  });
});
