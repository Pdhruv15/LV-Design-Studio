// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, useState } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import MvTransformersView from './MvTransformersView';
import { VECTOR_GROUPS } from '../calc/transformerVoltage';
import { newProject, type Board, type Feeder, type Project } from '../types';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const tx = (id: string, extra: Partial<Board> = {}): Board => ({ id, name: id, kind: 'MDB', sourceKva: 1000, sourceImpedancePct: 6, ...extra });
const load = (boardId: string, kw: number): Feeder => ({ id: `L-${boardId}`, boardId, name: 'Load', loadKw: kw, demandFactor: 1, powerFactor: 1, lengthM: 20, cableCsaMm2: 240, cores: 4, breakerRatingA: 1600, breakerIcuKa: 50, loadType: 'hvac' });
/** SS-1: RMU-1 → MDB-1 (heavy), MDB-2 (light). SS-2: RMU-2 → MDB-3. A genset with a step-up and an intake. MDB-4 has no substation or RMU. */
const base: Project = {
  ...newProject('TV'), voltageV: 400,
  boards: [tx('MDB-1', { rmu: 'RMU-1', substation: 'SS-1' }), tx('MDB-2', { rmu: 'RMU-1', substation: 'SS-1', sourceKva: 1500 }), tx('MDB-3', { rmu: 'RMU-2', substation: 'SS-2' }), tx('MDB-4')],
  feeders: [load('MDB-1', 1100), load('MDB-2', 300), load('MDB-3', 100), load('MDB-4', 100)],
  rmus: [{ name: 'RMU-1', config: 'RRTT', substation: 'SS-1' }, { name: 'RMU-2', config: 'RRT', substation: 'SS-2' }],
  gridSources: [{ id: 'G1', name: 'Grid 1', kv: 11, intakeTx: { role: 'hv-mv', hvKv: 33, kva: 20000, zPct: 10, units: 2 } }],
  mvSources: [{ id: 'MVS-1', name: 'Genset 1', kind: 'generator', kva: 1000, units: 2, section: 'B', stepUp: { kva: 2500, zPct: 6, lvKv: 0.4 } }]
};

describe('MV side → Transformers grid', () => {
  let host: HTMLDivElement, root: Root;
  const status = vi.fn(), changes = vi.fn(), schedule = vi.fn(), sld = vi.fn(), settings = vi.fn();
  let last: Project = base;
  beforeEach(() => {
    for (const m of [status, changes, schedule, sld, settings]) m.mockReset();
    last = base; host = document.createElement('div'); document.body.appendChild(host); root = createRoot(host);
  });
  afterEach(() => { act(() => root.unmount()); document.body.innerHTML = ''; });

  function Harness({ project: start = base, withSettings = false }: { project?: Project; withSettings?: boolean }) {
    const [project, setProject] = useState(start);
    const change = (p: Project) => { last = p; changes(p); setProject(p); };
    return <MvTransformersView project={project} onChange={change} onStatus={status} onOpenSchedule={schedule} onShowOnSld={sld} onSettings={withSettings ? settings : undefined} />;
  }
  const draw = (project?: Project, withSettings = false) => act(() => root.render(<Harness project={project} withSettings={withSettings} />));
  const button = (text: string) => [...host.querySelectorAll<HTMLButtonElement>('button')].find((b) => b.textContent!.trim() === text)!;
  const cell = (y: number, x: number) => host.querySelector<HTMLInputElement & HTMLSelectElement>(`[data-cell="${y}:${x}"]`)!;
  const type = (input: HTMLInputElement, v: string) => act(() => {
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(input, v);
    input.dispatchEvent(new Event('input', { bubbles: true }));
  });
  const setSelect = (el: HTMLSelectElement, v: string) => act(() => {
    Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, 'value')!.set!.call(el, v);
    el.dispatchEvent(new Event('change', { bubbles: true }));
  });
  const edit = (y: number, x: number, v: string) => { const i = cell(y, x); act(() => i.focus()); type(i, v); act(() => i.blur()); };
  const right = (el: Element) => act(() => { el.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true, clientX: 30, clientY: 40 })); });
  const dbl = (el: Element) => act(() => { el.dispatchEvent(new MouseEvent('dblclick', { bubbles: true })); });
  const esc = () => act(() => { document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true })); });
  const items = () => [...document.querySelectorAll<HTMLButtonElement>('[role="menuitem"]')];
  const item = (label: string) => items().find((b) => b.textContent!.startsWith(label))!;
  const labels = () => items().map((b) => b.textContent!.replace(/⌘\S+$/, '').trim());
  const dialog = () => document.querySelector('[role="dialog"], [role="alertdialog"]');
  // Rows: 0 label, 1-4 MDB-1..MDB-4, 5 label, 6 GT-1, 7 label, 8 IT-1.
  const gridText = () => host.querySelector('table.gx')!.textContent!;

  it('draws every transformer in sections under the form header, and a footer', () => {
    draw();
    expect(host.querySelector('.md-form .md-head .md-title')!.textContent).toBe('SCHEDULE OF TRANSFORMERS');
    const t = gridText();
    for (const w of ['STEP-DOWN — RMU TEE-OFFS', 'STEP-UP — GENERATORS AND PV', 'INTAKE — HV/MV', 'TX-1', 'GT-1', 'IT-1', 'TOTAL · 4 STEP-DOWN · 1 STEP-UP · 1 INTAKE']) expect(t).toContain(w);
    const foot = host.querySelector('.md-foot')!.textContent!;
    expect(foot).toContain('STEP-DOWN: 4 units · 4,500 kVA');
    expect(foot).toContain('STEP-UP: 1 · 2,500 kVA');
    expect(foot).toContain('Size needed = demand × growth ÷ loading limit (80 %)');
    expect(foot).not.toContain('Edit form details');
  });

  it('shows Edit form details… only when the page gives a settings action', () => {
    draw(base, true);
    act(() => button('Edit form details…').click());
    expect(settings).toHaveBeenCalledTimes(1);
  });

  it('filters by kind', () => {
    draw();
    act(() => button('Step-up').click());
    expect(button('Step-up').className).toBe('on');
    expect(gridText()).toContain('GT-1');
    expect(gridText()).not.toContain('TX-1');
    act(() => button('Intake').click());
    expect(gridText()).toContain('IT-1');
    expect(gridText()).not.toContain('GT-1');
    act(() => button('All').click());
    expect(gridText()).toContain('TX-1');
  });

  it('Size all transformers sets each to its single size needed in one change', () => {
    draw();
    act(() => button('Size all transformers').click());
    expect(changes).toHaveBeenCalledTimes(1);
    expect(last.boards.find((b) => b.id === 'MDB-2')!.sourceKva).toBe(500);
    expect(status.mock.calls[status.mock.calls.length - 1][0]).toMatch(/transformers? sized/);
    act(() => button('Size all transformers').click());
    expect(changes).toHaveBeenCalledTimes(1);
    expect(status.mock.calls[status.mock.calls.length - 1][0]).toBe('Every transformer is at its size needed');
  });

  it('Same rating in substation and + Transformer need a selected step-down row', () => {
    draw();
    act(() => button('Same rating in substation').click());
    act(() => button('Transformer').click());
    expect(status.mock.calls.map((c) => c[0])).toEqual(['Select a step-down transformer first', 'Select a step-down transformer first']);
    act(() => cell(1, 4).focus());
    act(() => button('Same rating in substation').click());
    expect(last.boards.slice(0, 2).map((b) => b.sourceKva)).toEqual([1000, 1000]);
    act(() => cell(1, 4).focus());
    act(() => button('Transformer').click());
    expect(last.boards).toHaveLength(5);
  });

  it('Ctrl+Enter in a cell adds a transformer below', () => {
    draw();
    act(() => cell(1, 8).focus());
    act(() => { cell(1, 8).dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', ctrlKey: true, bubbles: true, cancelable: true })); });
    expect(last.boards).toHaveLength(5);
  });

  it('a typed Z % is applied and an out-of-range one is refused', () => {
    draw();
    edit(2, 8, '7.5');
    expect(last.boards[1].sourceImpedancePct).toBe(7.5);
    changes.mockClear();
    edit(2, 8, '45');
    expect(changes).not.toHaveBeenCalled();
    expect(last.boards[1].sourceImpedancePct).toBe(7.5);
  });

  it('picks the rating and the vector group from lists', () => {
    draw();
    const vec = cell(2, 7);
    expect([...vec.querySelectorAll('option')].map((o) => o.value)).toEqual(expect.arrayContaining(VECTOR_GROUPS));
    act(() => vec.focus());
    setSelect(vec, 'YNd11');
    act(() => vec.blur());
    expect(last.boards[1].vectorGroup).toBe('YNd11');
    const kva = cell(3, 4);
    expect([...kva.querySelectorAll('option')].map((o) => o.value)).toContain('1500');
  });

  it('the bin on a step-down row opens Remove transformer; step-up and intake rows have none', () => {
    draw();
    expect(host.querySelectorAll('button[aria-label^="Remove transformer"]')).toHaveLength(4);
    act(() => host.querySelector<HTMLButtonElement>('button[aria-label="Remove transformer TX-3"]')!.click());
    expect(dialog()!.textContent).toContain('TX-3');
  });

  it('right-click menus differ by kind of row', () => {
    draw();
    right(cell(1, 8));
    expect(labels()).toEqual(['Edit transformer…', 'Edit substation…', 'Edit RMU…', 'Insert transformer below', 'Same rating in substation', 'Use size needed (1500 kVA)', 'Copy', 'Paste', 'Fill down', 'Open load schedule', 'Show on SLD', 'Remove transformer…']);
    expect(item('Use size needed').disabled).toBe(true); // MDB-1 needs two units: no single size
    esc();
    right(cell(2, 8));
    expect(item('Use size needed (500 kVA)').disabled).toBe(false);
    act(() => item('Use size needed').click());
    expect(last.boards[1].sourceKva).toBe(500);
    right(cell(2, 8));
    expect(item('Use size needed').disabled).toBe(true);
    esc();
    right(cell(4, 8));
    expect(item('Edit substation…').disabled).toBe(true);
    expect(item('Edit RMU…').disabled).toBe(true);
    esc();
    right(cell(6, 8));
    expect(labels()).toEqual(['Edit generator…', 'Copy', 'Paste', 'Fill down']);
    act(() => item('Edit generator…').click());
    expect(dialog()!.textContent).toContain('Edit generator: Genset 1');
  });

  it('an intake row has only the copy, paste and fill items', () => {
    draw();
    right(cell(8, 8));
    expect(labels()).toEqual(['Copy', 'Paste', 'Fill down']);
  });

  it('Open load schedule and Show on SLD pass the board id', () => {
    draw();
    right(cell(3, 8));
    act(() => item('Open load schedule').click());
    expect(schedule).toHaveBeenCalledWith('MDB-3');
    right(cell(3, 8));
    act(() => item('Show on SLD').click());
    expect(sld).toHaveBeenCalledWith('MDB-3');
  });

  it('double-click opens the window of the cell\'s own part of the row', () => {
    draw();
    dbl(cell(1, 3));
    expect(dialog()!.textContent).toContain('Edit transformer: TX-1');
    esc();
  });
  it('double-click on the substation and RMU cells opens their windows', () => {
    draw();
    dbl(cell(1, 1));
    expect(dialog()!.textContent).toContain('Edit substation: SS-1');
  });
  it('double-click on an RMU cell opens Edit RMU', () => {
    draw();
    dbl(cell(1, 2));
    expect(dialog()!.textContent).toContain('Edit RMU: RMU-1');
  });
  it('double-click on a step-up row opens Edit generator; an intake row has no window of its own', () => {
    draw();
    dbl(cell(6, 3));
    expect(dialog()!.textContent).toContain('Edit generator: Genset 1');
  });
  it('double-click on an intake row opens the grid\'s own row window, not a transformer one', () => {
    draw();
    dbl(cell(8, 3));
    expect(dialog()!.textContent).not.toMatch(/Edit (transformer|generator)/);
  });
});
