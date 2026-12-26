// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, useState } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import MvRmusView from './MvRmusView';
import { newProject, type Board, type Project } from '../types';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const tx = (id: string, extra: Partial<Board> = {}): Board => ({ id, name: id, kind: 'MDB', sourceKva: 1000, sourceImpedancePct: 6, ...extra });
/** RMU-1 (RRTT, MDB-1 + MDB-2) and RMU-2 (RRT, feeds nothing) in SS-1, no loops. */
const base: Project = {
  ...newProject('RM'), voltageV: 400,
  gridSources: [{ id: 'G1', name: 'Grid 1', kv: 11, faultKa: 12.4 }],
  boards: [tx('MDB-1', { rmu: 'RMU-1', substation: 'SS-1' }), tx('MDB-2', { rmu: 'RMU-1', substation: 'SS-1' })],
  rmus: [{ name: 'RMU-1', config: 'RRTT', substation: 'SS-1', ratedKv: 12, ratedA: 630, ikKa: 20, ikDurationS: 3, insulation: 'SF6', tOff: 'fuse', fuseA: 100 }, { name: 'RMU-2', config: 'RRT', substation: 'SS-1' }]
};

describe('MV side → RMUs grid', () => {
  let host: HTMLDivElement, root: Root;
  const status = vi.fn(), changes = vi.fn(), sld = vi.fn(), settings = vi.fn(), onRmu = vi.fn();
  let last: Project = base;
  beforeEach(() => {
    for (const m of [status, changes, sld, settings, onRmu]) m.mockReset();
    last = base; host = document.createElement('div'); document.body.appendChild(host); root = createRoot(host);
  });
  afterEach(() => { act(() => root.unmount()); document.body.innerHTML = ''; });

  function Harness({ project: start = base, withSettings = false, rmu, loop }: { project?: Project; withSettings?: boolean; rmu?: string; loop?: string }) {
    const [project, setProject] = useState(start);
    const change = (p: Project) => { last = p; changes(p); setProject(p); };
    return <MvRmusView project={project} onChange={change} onStatus={status} onShowOnSld={sld} onSettings={withSettings ? settings : undefined} rmu={rmu} onRmu={onRmu} loop={loop} />;
  }
  const draw = (project?: Project, extra: { withSettings?: boolean; rmu?: string; loop?: string } = {}) => act(() => root.render(<Harness project={project} {...extra} />));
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
  const items = () => [...document.querySelectorAll<HTMLButtonElement>('[role="menuitem"]')];
  const item = (label: string) => items().find((b) => b.textContent!.startsWith(label))!;
  const dialog = () => document.querySelector('[role="dialog"], [role="alertdialog"]');
  // Rows: 0 RMU-1, 1 RMU-2, 2 the blank row.

  it('draws the form header, a row per RMU, the blank row, the total and the footer', () => {
    draw();
    expect(host.querySelector('.md-form .md-head .md-title')!.textContent).toBe('SCHEDULE OF RING MAIN UNITS');
    expect(host.querySelector('.md-head')!.textContent).toContain('11 kV · 2 RMUs');
    expect(cell(0, 0).value).toBe('RMU-1');
    expect(cell(1, 0).value).toBe('RMU-2');
    expect(cell(2, 0).value).toBe('');
    const t = host.querySelector('table.gx')!.textContent!;
    expect(t).toContain('TOTAL2 RMUs');
    expect(t).toContain('2 of 3');
    expect(host.querySelector('.md-foot')!.textContent).toContain("FAULT kA = the highest fault level of the MV supply, with the generators and other sources on the MV side, used for the rating check · kA AT RMU = maximum, normal running, grid supply only; MV sources, generators and motors not included");
    expect(host.querySelector('.md-foot')!.textContent).not.toContain('Edit form details');
    expect(host.textContent).not.toContain('No RMUs yet');
  });

  it('shows Edit form details… only when the page gives a settings action', () => {
    draw(base, { withSettings: true });
    act(() => button('Edit form details…').click());
    expect(settings).toHaveBeenCalledTimes(1);
  });

  it('keeps the grid with its blank row and says so with no RMUs', () => {
    draw({ ...base, boards: [], rmus: undefined });
    expect(host.textContent).toContain('No RMUs yet');
    expect(cell(0, 0).value).toBe('');
  });

  it('Add RMU adds the next RMU in one change', () => {
    draw();
    act(() => button('Add RMU').click());
    expect(changes).toHaveBeenCalledTimes(1);
    expect(last.rmus!.map((r) => r.name)).toEqual(['RMU-1', 'RMU-2', 'RMU-3']);
    expect(status).toHaveBeenLastCalledWith('Added RMU-3 (RRT, no transformer yet) (undo with ⌘Z)');
  });

  it('Same ratings for all RMUs needs a selected RMU row, then copies its ratings', () => {
    draw();
    expect(button('Same ratings for all RMUs').disabled).toBe(true);
    act(() => cell(0, 0).focus());
    expect(button('Same ratings for all RMUs').disabled).toBe(false);
    act(() => button('Same ratings for all RMUs').click());
    expect(changes).toHaveBeenCalledTimes(1);
    expect(last.rmus![1]).toMatchObject({ ratedKv: 12, ratedA: 630, ikKa: 20, ikDurationS: 3, insulation: 'SF6', tOff: 'fuse', fuseA: 100 });
    expect(status).toHaveBeenLastCalledWith('Ratings of RMU-1 copied to 1 RMU (undo with ⌘Z)');
    act(() => button('Same ratings for all RMUs').click());
    expect(changes).toHaveBeenCalledTimes(1);
    expect(status).toHaveBeenLastCalledWith('Every RMU already has the ratings of RMU-1');
  });

  it('edits ratings from the lists and the name in one change each', () => {
    draw();
    setSelect(cell(1, 3), '24');
    expect(last.rmus![1].ratedKv).toBe(24);
    setSelect(cell(1, 6), 'Eco-gas');
    expect(last.rmus![1].insulation).toBe('eco-gas');
    setSelect(cell(1, 10), 'R1');
    expect(last.rmus![1].normallyOpen).toBe('R1');
    edit(1, 0, 'RMU-B');
    expect(last.rmus!.map((r) => r.name)).toEqual(['RMU-1', 'RMU-B']);
    expect(changes).toHaveBeenCalledTimes(4);
  });

  it('a refused edit changes nothing and says why', () => {
    draw();
    setSelect(cell(0, 2), 'RRT');
    expect(changes).not.toHaveBeenCalled();
    expect(status).toHaveBeenLastCalledWith('Not applied — RRT has too few tee-offs for 2 transformers');
  });

  it('a name typed in the blank row adds an RMU', () => {
    draw();
    edit(2, 0, 'RMU-7');
    expect(last.rmus!.map((r) => r.name)).toEqual(['RMU-1', 'RMU-2', 'RMU-7']);
    expect(last.rmus![2].substation).toBe('SS-1');
  });

  it('right-click: Edit RMU…, Add transformer, Show on SLD, Copy, Paste, Fill down, Delete RMU… with its rule', () => {
    draw();
    right(cell(0, 0));
    expect(items().map((b) => b.textContent!.replace(/⌘\S+$/, '').trim())).toEqual(['Edit RMU…', 'Add transformer', 'Show on SLD', 'Copy', 'Paste', 'Fill down', 'Delete RMU…']);
    expect(item('Delete RMU…').disabled).toBe(true);
    expect(item('Delete RMU…').title).toBe('RMU-1 feeds MDB-1: it cannot be deleted');
    act(() => item('Show on SLD').click());
    expect(sld).toHaveBeenCalledWith('MDB-1');
    right(cell(1, 0));
    expect(items().map((b) => b.textContent)).not.toContain('Show on SLD');
    expect(item('Delete RMU…').disabled).toBe(false);
    act(() => item('Add transformer').click());
    expect(last.boards).toHaveLength(3);
    expect(last.boards[2].rmu).toBe('RMU-2');
  });

  it('the blank row has no menu', () => {
    draw();
    right(cell(2, 0));
    expect(document.querySelector('[role="menu"]')).toBeNull();
  });

  it('double-click opens Edit RMU…; saving changes the project once', () => {
    draw();
    dbl(cell(1, 0));
    expect(dialog()!.textContent).toContain('Edit RMU: RMU-2');
    act(() => [...dialog()!.querySelectorAll('button')].find((b) => b.textContent === 'Save changes')!.click());
    expect(dialog()).toBeNull();
  });

  it('the bin opens Delete RMU… on a free RMU and is disabled on a fed one', () => {
    draw();
    const bins = [...host.querySelectorAll<HTMLButtonElement>('button.icon-btn')];
    expect(bins).toHaveLength(2);
    expect(bins[0].disabled).toBe(true);
    act(() => bins[1].click());
    expect(dialog()!.textContent).toContain('Delete RMU-2?');
    act(() => [...dialog()!.querySelectorAll('button')].find((b) => b.textContent === 'Delete RMU')!.click());
    expect(last.rmus!.map((r) => r.name)).toEqual(['RMU-1']);
  });

  it('an RMU the SLD opened is selected and its window opens; closing it clears it', () => {
    draw(base, { rmu: 'RMU-2' });
    expect(dialog()!.textContent).toContain('Edit RMU: RMU-2');
    expect(button('Same ratings for all RMUs').disabled).toBe(false);
    act(() => [...dialog()!.querySelectorAll('button')].find((b) => b.textContent === 'Cancel')!.click());
    expect(onRmu).toHaveBeenLastCalledWith(undefined);
    expect(dialog()).toBeNull();
  });

  it('an RMU the SLD named that is not here opens nothing', () => {
    draw(base, { rmu: 'RMU-9' });
    expect(dialog()).toBeNull();
  });

  it('shows only one loop when asked to', () => {
    const looped: Project = { ...base, mvLoops: [{ id: 'LOOP-1', name: 'Loop 1' }], rmus: base.rmus!.map((r) => (r.name === 'RMU-1' ? { ...r, loopId: 'LOOP-1' } : r)) };
    draw(looped, { loop: '' });
    expect(cell(1, 0).value).toBe('RMU-2');
    expect(host.querySelector('table.gx tbody input[value="RMU-1"]')).toBeNull();
  });

  it('colours the status: a bad one red, a good one green', () => {
    draw({ ...base, rmus: base.rmus!.map((r) => (r.name === 'RMU-1' ? { ...r, ikKa: 5 } : r)) });
    const st = (y: number) => host.querySelector(`tbody tr:nth-child(${y + 1}) td:nth-child(19)`)!;
    expect(st(0).querySelector('.bad')!.textContent).toBe('kA rating below the fault');
    expect(st(1).querySelector('.ok')!.textContent).toBe('✓');
  });
});
