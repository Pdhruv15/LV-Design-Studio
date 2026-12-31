// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, useState } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import MvGridView from './MvGridView';
import { removeMvLoop } from '../model/mvLoops';
import { newProject, type Board, type Project } from '../types';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const tx = (id: string, extra: Partial<Board> = {}): Board => ({ id, name: id, kind: 'MDB', sourceKva: 1000, sourceImpedancePct: 6, ...extra });
const base: Project = {
  ...newProject('GR'), voltageV: 400,
  gridSources: [{ id: 'G1', name: 'Grid 1', kv: 11, faultMva: 250 }],
  boards: [tx('MDB-1', { rmu: 'RMU-1', substation: 'SS-1' })],
  rmus: [{ name: 'RMU-1', config: 'RRT', loopId: 'LOOP-1' }],
  mvLoops: [{ id: 'LOOP-1', name: 'Loop A', kv: 11, ratedA: 400 }],
  mvSources: [
    { id: 'MVS-1', name: 'Genset 1', kind: 'generator', kva: 2000, units: 3, nPlusOne: true, xdPct: 15 },
    { id: 'MVS-2', name: 'PV 1', kind: 'pv', kva: 1000 }
  ]
};

describe('MV side → Grid & generators grids', () => {
  let host: HTMLDivElement, root: Root;
  const status = vi.fn(), changes = vi.fn(), settings = vi.fn();
  let last: Project = base;
  beforeEach(() => {
    for (const m of [status, changes, settings]) m.mockReset();
    last = base; host = document.createElement('div'); document.body.appendChild(host); root = createRoot(host);
  });
  afterEach(() => { act(() => root.unmount()); document.body.innerHTML = ''; });

  function Harness({ project: start = base, withSettings = false }: { project?: Project; withSettings?: boolean }) {
    const [project, setProject] = useState(start);
    const change = (p: Project) => { last = p; changes(p); setProject(p); };
    return <MvGridView project={project} onChange={change} onStatus={status} onSettings={withSettings ? settings : undefined} />;
  }
  const draw = (project?: Project, withSettings = false) => act(() => root.render(<Harness project={project} withSettings={withSettings} />));
  const button = (text: string) => [...host.querySelectorAll<HTMLButtonElement>('button')].find((b) => b.textContent!.trim() === text)!;
  const wrap = (g: 0 | 1 | 2) => host.querySelectorAll('.gx-wrap')[g];
  const cell = (g: 0 | 1 | 2, y: number, x: number) => wrap(g).querySelector<HTMLInputElement & HTMLSelectElement>(`[data-cell="${y}:${x}"]`)!;
  const type = (input: HTMLInputElement, v: string) => act(() => {
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(input, v);
    input.dispatchEvent(new Event('input', { bubbles: true }));
  });
  const setSelect = (el: HTMLSelectElement, v: string) => act(() => {
    Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, 'value')!.set!.call(el, v);
    el.dispatchEvent(new Event('change', { bubbles: true }));
  });
  const edit = (g: 0 | 1 | 2, y: number, x: number, v: string) => { const i = cell(g, y, x); act(() => i.focus()); type(i, v); act(() => i.blur()); };
  const right = (el: Element) => act(() => { el.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true, clientX: 30, clientY: 40 })); });
  const dbl = (el: Element) => act(() => { el.dispatchEvent(new MouseEvent('dblclick', { bubbles: true })); });
  const items = () => [...document.querySelectorAll<HTMLButtonElement>('[role="menuitem"]')];
  const labels = () => items().map((b) => b.textContent!.replace(/⌘\S+$/, '').trim());
  const dialog = () => document.querySelector('[role="dialog"], [role="alertdialog"]');
  // Sources: 0 label, 1 Grid 1, 2 label, 3 Genset 1, 4 sync panel total, 5 label, 6 PV 1, 7 blank. Loops: 0 Loop A, 1 blank.

  it('draws the header, the tool row, the grids and the footer', () => {
    draw();
    expect(host.querySelector('.md-head .md-title')!.textContent).toBe('MV SOURCES AND LOOPS');
    expect(host.querySelector('.md-head')!.textContent).toContain('11 kV SUPPLY · SOURCE: GRID 1');
    expect(host.querySelectorAll('.gx-wrap')).toHaveLength(3); // sources, loops and the first loop's sections
    expect(cell(0, 3, 0).value).toBe('Genset 1');
    expect(cell(0, 6, 0).value).toBe('PV 1');
    expect(cell(1, 0, 0).value).toBe('Loop A');
    const foot = host.querySelector('.md-foot')!.textContent!;
    expect(foot).toContain('MV SUPPLY: 11 kV, 250 MVA');
    expect(foot).toContain('STANDBY: 6,000 kVA rated, 4,000 kVA firm');
    expect(foot).toContain('LOOPS: 1');
    expect(foot).not.toContain('Edit form details');
    expect(wrap(0).textContent).toContain('SYNC PANEL · 3 SETS');
  });

  it('shows Edit form details… only when the page gives a settings action', () => {
    draw(base, true);
    act(() => button('Edit form details…').click());
    expect(settings).toHaveBeenCalledTimes(1);
  });

  it('the tool row adds a grid source, a source of each kind and a loop, each in one change', () => {
    draw();
    act(() => button('Add source').click());
    expect(last.gridSources!.map((g) => g.id)).toEqual(['G1', 'GRID-1']);
    expect(status).toHaveBeenLastCalledWith('Added GRID-1: enter its fault level (undo with ⌘Z)');
    for (const [label, kind] of [['Genset', 'generator'], ['PV', 'pv'], ['BESS', 'battery'], ['Wind', 'wind']] as const) {
      act(() => button(label).click());
      expect(last.mvSources![last.mvSources!.length - 1].kind).toBe(kind);
    }
    act(() => button('Add loop').click());
    expect(last.mvLoops!.map((l) => l.id)).toEqual(['LOOP-1', 'LOOP-2']);
    expect(changes).toHaveBeenCalledTimes(6);
  });

  it('edits a source from its cells: sets, kind from the list, fault level, in service', () => {
    draw();
    edit(0, 3, 3, '4');
    expect(last.mvSources![0].units).toBe(4);
    setSelect(cell(0, 6, 1), 'BESS');
    expect(last.mvSources![1].kind).toBe('battery');
    edit(0, 1, 9, '300 MVA');
    expect(last.gridSources![0].faultMva).toBe(300);
    setSelect(cell(0, 3, 11), 'No');
    expect(last.mvSources![0].off).toBe(true);
    expect(changes).toHaveBeenCalledTimes(4);
  });

  it('a refused edit changes nothing and says why', () => {
    draw();
    edit(0, 3, 3, '0');
    expect(changes).not.toHaveBeenCalled();
    expect(status).toHaveBeenLastCalledWith('Not applied — Genset 1: sets must be 1 or more');
  });

  it('a name in the blank row adds a PV source; in the loop grid it adds a loop', () => {
    draw();
    edit(0, 7, 0, 'Roof PV');
    expect(last.mvSources!.map((s) => s.name)).toEqual(['Genset 1', 'PV 1', 'Roof PV']);
    edit(1, 1, 0, 'Loop B');
    expect(last.mvLoops!.map((l) => l.name)).toEqual(['Loop A', 'Loop B']);
  });

  it('edits a loop from its cells: the feed list, cable, rated A', () => {
    draw();
    setSelect(cell(1, 0, 2), 'Genset 1 (Genset)');
    expect(last.mvLoops![0]).toMatchObject({ feedKind: 'mv-source', mvSourceId: 'MVS-1' });
    edit(1, 0, 5, '3C × 300 mm²');
    expect(last.mvLoops![0].cable).toBe('3C × 300 mm²');
    edit(1, 0, 6, '630');
    expect(last.mvLoops![0].ratedA).toBe(630);
  });

  it('right-click on a source row: today\'s generator menu plus Copy, Paste, Fill down', () => {
    draw();
    right(cell(0, 3, 0));
    expect(labels()).toEqual(['Edit generator…', 'Duplicate', 'Out of service', 'Delete generator…', 'Copy', 'Paste', 'Fill down']);
    act(() => items().find((b) => b.textContent!.startsWith('Duplicate'))!.click());
    expect(last.mvSources!.map((s) => s.name)).toEqual(['Genset 1', 'Genset 1 copy', 'PV 1']);
  });

  it('right-click on the grid row removes the grid source; on a loop row removes the loop; the blank and label rows have no menu', () => {
    draw();
    right(cell(0, 7, 0));
    expect(document.querySelector('[role="menu"]')).toBeNull();
    right(wrap(0).querySelector('tbody tr:first-child td')!);
    expect(document.querySelector('[role="menu"]')).toBeNull();
    right(cell(0, 1, 0));
    expect(labels()).toEqual(['Copy', 'Paste', 'Fill down', 'Remove grid source']);
    act(() => items().find((b) => b.textContent === 'Remove grid source')!.click());
    expect(last.gridSources).toBeUndefined();
    expect(status).toHaveBeenLastCalledWith('Removed Grid 1 (undo with ⌘Z)');
    draw();
    right(cell(1, 0, 0));
    expect(labels()).toEqual(['Copy', 'Paste', 'Fill down', 'Remove loop']);
    act(() => items().find((b) => b.textContent === 'Remove loop')!.click());
    expect(last.mvLoops).toBeUndefined();
    expect(last.rmus![0].loopId).toBeUndefined();
  });

  it('double-click on a source row opens Edit generator…; saving changes the project once and edits rated power factor', () => {
    draw();
    dbl(cell(0, 3, 0));
    expect(dialog()!.textContent).toContain('Edit generator: Genset 1');
    const pfInput = [...dialog()!.querySelectorAll('label')].find((l) => l.firstChild?.textContent?.trim() === 'Rated power factor')!.querySelector('input')!;
    expect(pfInput.placeholder).toBe('0.8');
    type(pfInput, '0.85');
    act(() => [...dialog()!.querySelectorAll('button')].find((b) => b.textContent === 'Save')!.click());
    expect(dialog()).toBeNull();
    expect(last.mvSources![0].ratedPf).toBe(0.85);
    expect(changes).toHaveBeenCalledTimes(1);
    dbl(cell(0, 3, 0));
    const pfAgain = [...dialog()!.querySelectorAll('label')].find((l) => l.firstChild?.textContent?.trim() === 'Rated power factor')!.querySelector('input')!;
    type(pfAgain, '');
    act(() => [...dialog()!.querySelectorAll('button')].find((b) => b.textContent === 'Save')!.click());
    expect(last.mvSources![0].ratedPf).toBeUndefined();
  });

  it('the bin on a source row asks before deleting; on a loop and a grid row it removes in one change', () => {
    draw();
    act(() => host.querySelector<HTMLButtonElement>('button[aria-label="Delete PV 1"]')!.click());
    expect(dialog()!.textContent).toContain('Delete PV 1?');
    act(() => [...dialog()!.querySelectorAll('button')].find((b) => b.textContent === 'Delete')!.click());
    expect(last.mvSources!.map((s) => s.name)).toEqual(['Genset 1']);
    act(() => host.querySelector<HTMLButtonElement>('button[aria-label="Remove loop Loop A"]')!.click());
    expect(last.mvLoops).toBeUndefined();
    act(() => host.querySelector<HTMLButtonElement>('button[aria-label="Remove grid source Grid 1"]')!.click());
    expect(last.gridSources).toBeUndefined();
  });

  it('colours the status: a bad one red, a good one green', () => {
    const over: Project = { ...base, mvSources: base.mvSources!.map((s) => (s.id === 'MVS-1' ? { ...s, stepUp: { kva: 1000, zPct: 6, lvKv: 0.415 } } : s)) };
    draw(over);
    expect(wrap(0).querySelector('tbody tr:nth-child(4) td:nth-child(13) .bad')!.textContent).toBe('step-up overloaded');
  });

  it('shows the island note in the footer when the grid is out of service', () => {
    draw({ ...base, gridSources: [{ ...base.gridSources![0], off: true }] });
    expect(host.querySelector('.md-foot')!.textContent).toContain('Island held by: Genset 1');
  });

  it('shows the sections of the loop picked last, and takes edits there', () => {
    const two: Project = {
      ...base,
      boards: [...base.boards, tx('MDB-2', { rmu: 'RMU-2', substation: 'SS-2' })],
      rmus: [...base.rmus!, { name: 'RMU-2', config: 'RRT', loopId: 'LOOP-2' }],
      mvLoops: [...base.mvLoops!, { id: 'LOOP-2', name: 'Loop B', kv: 11, ratedA: 400, cable: '3C × 240 mm² Cu', lengthM: 1000 }]
    };
    draw(two);
    expect(host.textContent).toContain('RING SECTIONS — Loop A (open ring)');
    expect(cell(1, 0, 0).closest('td')!.classList.contains('gx-sel')).toBe(true);
    act(() => cell(1, 1, 7).focus());
    expect(host.textContent).toContain('RING SECTIONS — Loop B (open ring)');
    expect(cell(1, 1, 0).closest('td')!.classList.contains('gx-sel')).toBe(true);
    edit(2, 0, 2, '300');
    expect(last.mvLoops![1].sections).toEqual([{ from: '', to: 'RMU-2', lengthM: 300 }]);
    expect(host.textContent).toContain('RING SECTIONS — Loop B (open ring)');
    expect(cell(1, 1, 0).closest('td')!.classList.contains('gx-sel')).toBe(true);
    setSelect(cell(2, 1, 3), '185 mm² Al');
    expect(last.mvLoops![1].sections![1]).toMatchObject({ csaMm2: 185, metal: 'al' });
  });

  it('moves the selected-loop mark when the loop shown is removed', () => {
    const two: Project = {
      ...base,
      boards: [...base.boards, tx('MDB-2', { rmu: 'RMU-2', substation: 'SS-2' })],
      rmus: [...base.rmus!, { name: 'RMU-2', config: 'RRT', loopId: 'LOOP-2' }],
      mvLoops: [...base.mvLoops!, { id: 'LOOP-2', name: 'Loop B', kv: 11 }]
    };
    function Removable() {
      const [project, setProject] = useState(two);
      return <><button onClick={() => setProject(removeMvLoop(project, 'LOOP-2'))}>drop</button><MvGridView project={project} onChange={setProject} onStatus={status} /></>;
    }
    act(() => root.render(<Removable />));
    act(() => cell(1, 1, 7).focus());
    act(() => cell(1, 1, 7).blur());
    act(() => button('drop').click());
    expect(cell(1, 0, 0).closest('td')!.classList.contains('gx-sel')).toBe(true);
    expect(wrap(1).querySelector('[data-cell="1:0"]')!.closest('td')!.classList.contains('gx-sel')).toBe(false);
  });
});
