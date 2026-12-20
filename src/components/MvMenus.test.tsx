// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, useState } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import MvSidePage from './MvSidePage';
import { newProject, type Board, type Project } from '../types';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const tx = (id: string, extra: Partial<Board> = {}): Board => ({ id, name: id, kind: 'MDB', sourceKva: 1000, sourceImpedancePct: 6, ...extra });
const base: Project = {
  ...newProject('MV'), voltageV: 400,
  boards: [tx('MDB-1', { rmu: 'RMU-1', substation: 'SS-1' }), tx('MDB-2', { rmu: 'RMU-1', substation: 'SS-1' })],
  feeders: [{ id: 'L1', boardId: 'MDB-1', name: 'Load', loadKw: 500, demandFactor: 1, powerFactor: 1, lengthM: 20, cableCsaMm2: 240, cores: 4, breakerRatingA: 1600, breakerIcuKa: 50, loadType: 'hvac' }],
  rmus: [{ name: 'RMU-1', config: 'RRTT' }, { name: 'RMU-2', config: 'RRT' }],
  mvSources: [{ id: 'MVS-1', name: 'Genset 1', kind: 'generator', kva: 2000, units: 3, nPlusOne: true, xdPct: 15 }],
};

describe('MV side right-click menus and edit windows', () => {
  let host: HTMLDivElement, root: Root;
  const status = vi.fn(), changes = vi.fn(), schedule = vi.fn(), sld = vi.fn();
  let last: Project = base;
  beforeEach(() => { status.mockReset(); changes.mockReset(); schedule.mockReset(); sld.mockReset(); last = base; host = document.createElement('div'); document.body.appendChild(host); root = createRoot(host); });
  afterEach(() => { act(() => root.unmount()); document.body.innerHTML = ''; });

  function Harness({ nav = true }: { nav?: boolean }) {
    const [project, setProject] = useState(base);
    const [rmu, setRmu] = useState<string>();
    const change = (p: Project) => { last = p; changes(p); setProject(p); };
    return <MvSidePage project={project} onChange={change} onCreate={change} onStatus={status} rmu={rmu} onRmu={setRmu} onOpenSchedule={nav ? schedule : undefined} onShowOnSld={nav ? sld : undefined} />;
  }
  const draw = (nav = true) => act(() => root.render(<Harness nav={nav} />));
  const tab = (name: string) => [...host.querySelectorAll<HTMLButtonElement>('[role="tab"]')].find((t) => t.textContent!.startsWith(name))!;
  const open = (name: string, nav = true) => { draw(nav); act(() => tab(name).click()); };
  const right = (el: Element) => act(() => { el.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true, clientX: 30, clientY: 40 })); });
  const dbl = (el: Element) => act(() => { el.dispatchEvent(new MouseEvent('dblclick', { bubbles: true })); });
  const esc = () => act(() => { document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true })); });
  const type = (input: HTMLInputElement, v: string) => act(() => {
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(input, v);
    input.dispatchEvent(new Event('input', { bubbles: true }));
  });
  const menu = () => document.querySelector('[role="menu"]');
  const items = () => [...document.querySelectorAll<HTMLButtonElement>('[role="menuitem"]')];
  const item = (label: string) => items().find((b) => b.textContent!.startsWith(label))!;
  const dialog = () => document.querySelector('[role="dialog"], [role="alertdialog"]');
  const field = (label: string) => [...dialog()!.querySelectorAll('label')].find((l) => l.firstChild?.textContent === label)!.querySelector('input,select') as HTMLInputElement;
  const save = () => act(() => { dialog()!.querySelector<HTMLButtonElement>('button[type="submit"]')!.click(); });
  const gridRow = (text: string) => [...host.querySelectorAll('table.gx tbody tr')].find((r) => r.textContent!.includes(text))!;

  it('right-click on a substation row opens a menu; Edit transformer… changes the project once', () => {
    open('Substations');
    right(gridRow('MDB-2').querySelector('[data-cell$=":8"]')!);
    expect(menu()!.getAttribute('aria-label')).toMatch(/TX-2/);
    expect(items().map((b) => b.textContent)).toEqual(expect.arrayContaining(['Edit substation…', 'Edit transformer…', 'Edit RMU…', 'Open load schedule', 'Show on SLD', 'Remove transformer…']));
    act(() => item('Edit transformer…').click());
    expect(menu()).toBeNull();
    expect(dialog()!.textContent).toContain('Edit transformer: TX-2');
    type(field('Rating kVA'), '1250');
    type(field('Impedance %'), '5.5');
    save();
    expect(changes).toHaveBeenCalledTimes(1);
    expect(last.boards.find((b) => b.id === 'MDB-2')).toMatchObject({ sourceKva: 1250, sourceImpedancePct: 5.5 });
    expect(last.boards.find((b) => b.id === 'MDB-1')!.sourceKva).toBe(1000);
    expect(dialog()).toBeNull();
    expect(status).toHaveBeenCalled();
  });

  it('Esc cancels the window and a bad impedance stays on screen', () => {
    open('Substations');
    right(gridRow('MDB-1').querySelector('[data-cell$=":8"]')!);
    act(() => item('Edit transformer…').click());
    type(field('Rating kVA'), '1600');
    esc();
    expect(dialog()).toBeNull();
    expect(changes).not.toHaveBeenCalled();
    right(gridRow('MDB-1').querySelector('[data-cell$=":8"]')!);
    act(() => item('Edit transformer…').click());
    type(field('Impedance %'), '40');
    save();
    expect(dialog()!.textContent).toMatch(/Impedance: enter 0\.5 to 20 %/);
    expect(changes).not.toHaveBeenCalled();
  });

  it('Esc and a click elsewhere close the menu', () => {
    open('Substations');
    right(gridRow('MDB-1').querySelector('[data-cell$=":0"]')!);
    expect(menu()).toBeTruthy();
    esc();
    expect(menu()).toBeNull();
    right(gridRow('MDB-1').querySelector('[data-cell$=":0"]')!);
    act(() => { document.body.dispatchEvent(new MouseEvent('mousedown', { bubbles: true })); });
    expect(menu()).toBeNull();
  });

  it('leaves out Open load schedule and Show on SLD without the page callbacks, and calls them with them', () => {
    open('Substations', false);
    right(gridRow('MDB-1').querySelector('[data-cell$=":8"]')!);
    expect(items().map((b) => b.textContent)).not.toContain('Open load schedule');
    esc();
    open('Substations');
    right(gridRow('MDB-1').querySelector('[data-cell$=":8"]')!);
    act(() => item('Open load schedule').click());
    expect(schedule).toHaveBeenCalledWith('MDB-1');
    right(gridRow('MDB-1').querySelector('[data-cell$=":8"]')!);
    act(() => item('Show on SLD').click());
    expect(sld).toHaveBeenCalledWith('MDB-1');
  });

  it('double-click on the substation, RMU and transformer cells opens their windows', () => {
    open('Substations');
    const row = gridRow('MDB-1');
    dbl(row.querySelector('[data-cell$=":2"]')!);
    expect(dialog()!.textContent).toContain('Edit RMU: RMU-1');
    esc();
    dbl(row.querySelector('[data-cell$=":0"]')!);
    expect(dialog()!.textContent).toContain('Edit substation: SS-1');
    expect(dialog()!.textContent).toMatch(/TX-1 · 1,?000 kVA · MDB-1/);
    esc();
    dbl(row.querySelector('[data-cell$=":8"]')!);
    expect(dialog()!.textContent).toContain('Edit transformer: TX-1');
    esc();
    expect(changes).not.toHaveBeenCalled();
  });

  it('Remove transformer… asks first and keeps the board', () => {
    open('Substations');
    right(gridRow('MDB-2').querySelector('[data-cell$=":8"]')!);
    act(() => item('Remove transformer…').click());
    expect(dialog()!.textContent).toContain('Remove TX-2 from MDB-2?');
    expect(dialog()!.textContent).toContain('The board and its load schedule stay.');
    act(() => [...dialog()!.querySelectorAll('button')].find((b) => b.textContent === 'Cancel')!.click());
    expect(changes).not.toHaveBeenCalled();
    right(gridRow('MDB-2').querySelector('[data-cell$=":8"]')!);
    act(() => item('Remove transformer…').click());
    act(() => [...dialog()!.querySelectorAll('button')].find((b) => b.textContent === 'Remove transformer')!.click());
    expect(changes).toHaveBeenCalledTimes(1);
    const b = last.boards.find((x) => x.id === 'MDB-2')!;
    expect(b).toBeTruthy();
    expect(b.sourceKva).toBeUndefined();
    expect(b.rmu).toBeUndefined();
  });

  it('Insert transformer below adds a transformer on the same RMU', () => {
    open('Substations');
    right(gridRow('MDB-1').querySelector('[data-cell$=":8"]')!);
    act(() => item('Insert transformer below').click());
    expect(last.boards).toHaveLength(3);
    expect(changes).toHaveBeenCalledTimes(1);
  });

  it('a transformer row on the Transformers tab has a menu and opens its window on double-click', () => {
    open('Transformers');
    const cell = (y: number, x: number) => host.querySelector(`[data-cell="${y}:${x}"]`)!;
    right(cell(1, 8));
    expect(items().map((b) => b.textContent!.replace(/⌘\S+$/, '').trim())).toEqual(['Edit transformer…', 'Edit substation…', 'Edit RMU…', 'Insert transformer below', 'Same rating in substation', expect.stringMatching(/^Use size needed/), 'Copy', 'Paste', 'Fill down', 'Open load schedule', 'Show on SLD', 'Remove transformer…']);
    esc();
    dbl(cell(1, 0));
    expect(dialog()!.textContent).toContain('Edit transformer: TX-1');
  });

  it('the RMUs grid: Delete RMU… is disabled while it feeds a board, and works on an empty one', () => {
    open('RMUs');
    // The name is an input: its row is the one holding it.
    const row = (n: string) => host.querySelector(`table.gx tbody input[value="${n}"]`)!;
    right(row('RMU-1'));
    expect(items().map((b) => b.textContent!.replace(/⌘\S+$/, '').trim())).toEqual(['Edit RMU…', 'Add transformer', 'Show on SLD', 'Copy', 'Paste', 'Fill down', 'Delete RMU…']);
    expect(item('Delete RMU…').disabled).toBe(true);
    expect(item('Delete RMU…').title).toMatch(/feeds MDB-1/);
    esc();
    right(row('RMU-2'));
    expect(item('Delete RMU…').disabled).toBe(false);
    expect(items().map((b) => b.textContent)).not.toContain('Show on SLD');
    act(() => item('Delete RMU…').click());
    act(() => [...dialog()!.querySelectorAll('button')].find((b) => b.textContent === 'Delete RMU')!.click());
    expect(last.rmus!.map((r) => r.name)).toEqual(['RMU-1']);
    dbl(row('RMU-1'));
    expect(dialog()!.textContent).toContain('Edit RMU: RMU-1');
  });

  it('a generator row opens Edit generator; Save sets the kVA in one change; the menu duplicates, takes out of service and deletes', () => {
    open('Grid');
    const rowOf = () => host.querySelector('table.gx tbody input[value="Genset 1"]')!;
    const labels = () => items().map((b) => b.textContent!.replace(/⌘\S+$/, '').trim());
    right(rowOf());
    expect(labels()).toEqual(['Edit generator…', 'Duplicate', 'Out of service', 'Delete generator…', 'Copy', 'Paste', 'Fill down']);
    esc();
    dbl(rowOf());
    expect(dialog()!.textContent).toContain('Edit generator: Genset 1');
    type(field('kVA per set'), '2500');
    save();
    expect(changes).toHaveBeenCalledTimes(1);
    expect(last.mvSources![0].kva).toBe(2500);
    right(rowOf());
    act(() => item('Out of service').click());
    expect(last.mvSources![0].off).toBe(true);
    right(rowOf());
    expect(item('In service')).toBeTruthy();
    act(() => item('Duplicate').click());
    expect(last.mvSources!.map((s) => s.name)).toEqual(['Genset 1', 'Genset 1 copy']);
    right(host.querySelector('table.gx tbody input[value="Genset 1 copy"]')!);
    act(() => item('Delete generator…').click());
    expect(dialog()!.textContent).toContain('Delete Genset 1 copy?');
    act(() => [...dialog()!.querySelectorAll('button')].find((b) => b.textContent === 'Delete')!.click());
    expect(last.mvSources!.map((s) => s.name)).toEqual(['Genset 1']);
  });
});
