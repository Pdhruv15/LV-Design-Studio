// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, useState } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import MvSyncView from './MvSyncView';
import { syncPanelsOf } from '../calc/mvSyncPanel';
import { patchCubicle } from '../model/mvSyncEdit';
import { newProject, type Feeder, type GridSource, type MvLoop, type MvSource, type Project } from '../types';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const feeder = (id: string, boardId: string, loadKw: number, powerFactor = 0.9): Feeder => ({
  id,
  boardId,
  name: id,
  loadKw,
  demandFactor: 1,
  powerFactor,
  lengthM: 25,
  cableCsaMm2: 240,
  cores: 4,
  breakerRatingA: 400,
  breakerIcuKa: 50
});

const DG3: MvSource = {
  id: 'DG-1',
  name: 'Gensets',
  kind: 'generator',
  kva: 2000,
  units: 3,
  nPlusOne: true,
  xdPct: 15,
  stepUp: { kva: 6000, zPct: 6, lvKv: 0.415 }
};

const base: Project = {
  ...newProject('MV Sync View'),
  voltageV: 415,
  gridSources: [{ id: 'GRID-1', name: 'MVS-1', kv: 11, faultMva: 250 } as GridSource],
  mvLoops: [
    { id: 'LOOP-A', name: 'Loop A', feedKind: 'mv-switchboard', sourceId: 'GRID-1', section: 'A' },
    { id: 'LOOP-B', name: 'Loop B', feedKind: 'mv-switchboard', sourceId: 'GRID-1', section: 'B' }
  ] as MvLoop[],
  rmus: [
    { name: 'RMU-A', config: 'RRT', sourceId: 'GRID-1', loopId: 'LOOP-A' },
    { name: 'RMU-B', config: 'RRT', sourceId: 'GRID-1', loopId: 'LOOP-B' }
  ],
  boards: [
    { id: 'MDB-A', name: 'MDB-A', kind: 'MDB', rmu: 'RMU-A', sourceKva: 2500, sourceImpedancePct: 6, sourcePrimaryKv: 11 },
    { id: 'MDB-B', name: 'MDB-B', kind: 'MDB', rmu: 'RMU-B', sourceKva: 2000, sourceImpedancePct: 6, sourcePrimaryKv: 11 }
  ],
  feeders: [feeder('F-A', 'MDB-A', 1530, 0.9), feeder('F-B', 'MDB-B', 1098, 0.9)],
  mvSources: [DG3]
};

const applyLength = (p: Project) => patchCubicle(p, syncPanelsOf(p)[0].id, 'out:B', { lengthM: 60, cableMm2: 240 });

describe('MV side → Sync panel view', () => {
  let host: HTMLDivElement, root: Root;
  const status = vi.fn(), changes = vi.fn(), settings = vi.fn();
  let last: Project = base;

  beforeEach(() => {
    for (const m of [status, changes, settings]) m.mockReset();
    last = base;
    host = document.createElement('div');
    document.body.appendChild(host);
    root = createRoot(host);
  });
  afterEach(() => { act(() => root.unmount()); document.body.innerHTML = ''; });

  function Harness({ project: start = base, withSettings = false }: { project?: Project; withSettings?: boolean }) {
    const [project, setProject] = useState(start);
    const change = (p: Project) => { last = p; changes(p); setProject(p); };
    return <MvSyncView project={project} onChange={change} onStatus={status} onSettings={withSettings ? settings : undefined} />;
  }
  const draw = (project?: Project, withSettings = false) => act(() => root.render(<Harness project={project} withSettings={withSettings} />));
  const button = (text: string) => [...host.querySelectorAll<HTMLButtonElement>('button')].find((b) => b.textContent!.trim() === text)!;
  const wrap = (g: number) => host.querySelectorAll('.gx-wrap')[g];
  const cell = (g: number, y: number, x: number) => wrap(g).querySelector<HTMLInputElement & HTMLSelectElement>(`[data-cell="${y}:${x}"]`)!;
  const type = (input: HTMLInputElement, v: string) => act(() => {
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(input, v);
    input.dispatchEvent(new Event('input', { bubbles: true }));
  });
  const setSelect = (el: HTMLSelectElement, v: string) => act(() => {
    Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, 'value')!.set!.call(el, v);
    el.dispatchEvent(new Event('change', { bubbles: true }));
  });
  const edit = (g: number, y: number, x: number, v: string) => { const i = cell(g, y, x); act(() => i.focus()); type(i, v); act(() => i.blur()); };
  const right = (el: Element) => act(() => { el.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true, clientX: 30, clientY: 40 })); });
  const dbl = (el: Element) => act(() => { el.dispatchEvent(new MouseEvent('dblclick', { bubbles: true })); });
  const items = () => [...document.querySelectorAll<HTMLButtonElement>('[role="menuitem"]')];
  const item = (label: string) => items().find((b) => b.textContent!.startsWith(label))!;
  const labels = () => items().map((b) => b.textContent!.replace(/⌘\S+$/, '').trim());
  const dialog = () => document.querySelector<HTMLElement>('[role="dialog"]');

  it('shows the empty state when no grid source has two or more generator sets', () => {
    draw({ ...base, mvSources: [{ ...DG3, units: 1 }] });
    expect(host.textContent).toContain('No sync panel yet. It appears when a grid source has two or more generator sets: add them in Grid & generators.');
    expect(host.querySelector('table.gx')).toBeNull();
  });

  it('draws the header, section chips, settings bar, main schedule, footer and three lower grids', () => {
    draw(base, true);
    expect(host.querySelector('.md-head .md-title')!.textContent).toBe('SCHEDULE OF MV SYNCHRONISING PANEL');
    expect(button('Whole panel').className).toContain('on');
    expect(button('Section A (4)')).toBeTruthy();
    expect(button('Section B (4)')).toBeTruthy();
    expect(host.querySelectorAll('.gx-wrap')).toHaveLength(4);
    expect(host.textContent).toContain('Load sharing and starting');
    expect(host.textContent).toContain('Bus sections');
    expect(host.textContent).toContain('Settings');

    const foot = host.querySelector('.md-foot')!.textContent!;
    expect(foot).toContain('INSTALLED: 6,000 kVA / 4,800 kW');
    expect(foot).toContain('FIRM (ONE SET OUT): 4,000 kVA / 3,200 kW');
    expect(foot).toContain('DEMAND: 2,920 kVA / 2,628 kW');
    expect(foot).toContain('LOADING, TWO SETS: 82.1 % of kW');
    expect(foot).toMatch(/BUS FAULT: 14\.\d kA of 16 kA/);
    act(() => button('Edit form details…').click());
    expect(settings).toHaveBeenCalledTimes(1);
  });

  it('writes down a suggested panel on the first edit and supports the settings bar and settings grid', () => {
    draw();
    expect(last.mvSyncPanels).toBeUndefined();
    const busbar = host.querySelector<HTMLSelectElement>('select[aria-label="Busbar"]')!;
    expect(busbar.options[0].textContent).toContain('(suggested)');
    setSelect(busbar, '1250');
    expect(last.mvSyncPanels![0].busbarA).toBe(1250);
    expect(busbar.options[0].textContent).toBe('Suggested');
    setSelect(busbar, '');
    expect(last.mvSyncPanels![0].busbarA).toBeUndefined();

    // Switching Bus sections to 1 hides Bus section breaker and the Bus sections grid.
    setSelect(host.querySelector<HTMLSelectElement>('select[aria-label="Bus sections"]')!, '1');
    expect(host.querySelector('select[aria-label="Bus section breaker"]')).toBeNull();
    expect(host.querySelectorAll('.gx-wrap')).toHaveLength(3);

    // Settings grid edit works.
    edit(2, 5, 1, 'Resistor 300 A 10 s');
    expect(last.mvSyncPanels![0].neutralEarthing).toBe('Resistor 300 A 10 s');
  });

  it('adds panels from the action bar, deletes from the row bin, and leaves bus section and riser without a bin', () => {
    draw();
    // 10 cubicles total, 2 are fixed (bus section + riser) -> 8 delete buttons.
    expect(host.querySelectorAll('button[aria-label^="Delete "]')).toHaveLength(8);
    act(() => button('Spare').click());
    expect(changes).toHaveBeenCalledTimes(1);
    expect(last.mvSyncPanels![0].cubicles).toHaveLength(11);
    expect(status).toHaveBeenLastCalledWith('Added spare panel (undo with ⌘Z)');

    // Delete P10 Spare via row action.
    act(() => host.querySelector<HTMLButtonElement>('button[aria-label="Delete P10 Spare"]')!.click());
    expect(last.mvSyncPanels![0].cubicles).toHaveLength(10);
    expect(changes).toHaveBeenCalledTimes(2);
  });

  it('right-click menu duplicates, moves left/right, moves between sections and deletes, disabling blocked actions', () => {
    draw();
    // Row 1 is P1 (first in section A): Move left disabled.
    right(cell(0, 1, 1));
    expect(labels()).toEqual(['Edit panel…', 'Insert panel below', 'Duplicate', 'Move left', 'Move right', 'Move to section B', 'Copy', 'Paste', 'Fill down', 'Show on diagram', 'Remove panel']);
    expect(item('Move left').disabled).toBe(true);
    expect(item('Move left').title).toContain('first');
    expect(item('Move right').disabled).toBe(false);

    // Move right swaps P1 and P2.
    act(() => item('Move right').click());
    expect(last.mvSyncPanels![0].cubicles!.slice(0, 2).map((c) => c.id)).toEqual(['gen:DG-1#2', 'gen:DG-1#1']);

    // Duplicate P2 (now row 1).
    right(cell(0, 1, 1));
    act(() => item('Duplicate').click());
    expect(last.mvSyncPanels![0].cubicles).toHaveLength(11);

    // Move to section B.
    right(cell(0, 1, 1));
    act(() => item('Move to section B').click());
    expect(last.mvSyncPanels![0].cubicles!.find((c) => c.id === 'gen:DG-1#2')!.section).toBe('B');

    // Bus section row has Duplicate, Move and Remove disabled with reasons.
    const busSecY = [...wrap(0).querySelectorAll('tbody tr')].findIndex((tr) => tr.textContent!.includes('Section A to section B'));
    expect(busSecY).toBeGreaterThan(0);
    right(cell(0, busSecY, 1));
    expect(item('Duplicate').disabled).toBe(true);
    expect(item('Remove panel').disabled).toBe(true);
    expect(item('Remove panel').title).toContain('Bus sections');
  });

  it('double-click opens the edit window: saving without changes does nothing; saving edits applies in one onChange', () => {
    draw();
    // Row 12 is P9 (Feeder 2 to MV switchboard).
    dbl(cell(0, 12, 1));
    expect(dialog()!.querySelector('h3')!.textContent).toBe('Edit panel P9: Feeder 2 to MV switchboard');
    // Save unchanged: does nothing (does not even write down the suggested panel).
    act(() => [...dialog()!.querySelectorAll('button')].find((b) => b.textContent === 'Save')!.click());
    expect(dialog()).toBeNull();
    expect(changes).not.toHaveBeenCalled();
    expect(last.mvSyncPanels).toBeUndefined();

    // Open again, change multiple fields and save once.
    dbl(cell(0, 12, 1));
    const dlg = dialog()!;
    const field = (label: string) => [...dlg.querySelectorAll('label')].find((l) => l.firstChild?.textContent?.trim() === label)!;
    type(field('Name').querySelector('input')!, 'Main feeder B');
    setSelect(field('Breaker A').querySelector('select')!, '1250');
    type(field('Length m').querySelector('input')!, '65');
    type(field('Cable current rating A').querySelector('input')!, '320');
    act(() => [...dlg.querySelectorAll('button')].find((b) => b.textContent === 'Save')!.click());
    expect(dialog()).toBeNull();
    expect(changes).toHaveBeenCalledTimes(1);
    expect(last.mvSyncPanels![0].cubicles!.find((c) => c.id === 'out:B')).toMatchObject({
      name: 'Main feeder B',
      breakerA: 1250,
      lengthM: 65,
      cableRatedA: 320
    });
  });

  it('Insert panel below adds a spare after the row, in its section', () => {
    draw();
    right(cell(0, 1, 1));
    act(() => item('Insert panel below').click());
    const c = last.mvSyncPanels![0].cubicles!;
    expect(c[0].id).toBe('gen:DG-1#1');
    expect(c[1]).toMatchObject({ type: 'spare', section: 'A' });
    expect(changes).toHaveBeenCalledTimes(1);
  });

  it('the edit window ticks relay functions, and goes back to the suggestion', () => {
    draw();
    const save = () => act(() => [...dialog()!.querySelectorAll('button')].find((b) => b.textContent === 'Save')!.click());
    const tick = (code: string) => [...dialog()!.querySelectorAll('[aria-label="Relay functions"] label')].find((l) => l.querySelector('b')!.textContent === code)!.querySelector('input')!;
    const relays = () => last.mvSyncPanels![0].cubicles!.find((c) => c.id === 'out:B')!.relays;
    dbl(cell(0, 12, 1));
    expect(tick('25').checked).toBe(true);
    expect(tick('32R').checked).toBe(false);
    act(() => tick('32R').click());
    save();
    expect(relays()).toEqual(['25', '32R', '50/51', '50N/51N']);
    dbl(cell(0, 12, 1));
    act(() => [...dialog()!.querySelectorAll('button')].find((b) => b.textContent === 'Suggested')!.click());
    save();
    expect(relays()).toBeUndefined();
  });

  it('a new type in the edit window takes out the fields it does not have', () => {
    const at = applyLength(base);
    draw(at);
    dbl(cell(0, 12, 1));
    const field = (label: string) => [...dialog()!.querySelectorAll('label')].find((l) => l.firstChild?.textContent?.trim() === label);
    setSelect(field('Type')!.querySelector('select')!, 'spare');
    expect(field('Cable size')).toBeUndefined();
    act(() => [...dialog()!.querySelectorAll('button')].find((b) => b.textContent === 'Save')!.click());
    const c = last.mvSyncPanels![0].cubicles!.find((x) => x.id === 'out:B')!;
    expect(c.type).toBe('spare');
    expect([c.toSection, c.lengthM, c.cableMm2]).toEqual([undefined, undefined, undefined]);
  });

  it('draws the single line under the tables, and Show on diagram frames the row on it', () => {
    draw();
    const svg = host.querySelector('svg[aria-label="Single line of MV-SYNC-1"]')!;
    // Every row but the bus riser, which has no device to draw.
    expect(svg.querySelectorAll('[data-cubicle]')).toHaveLength(9);
    expect(svg.textContent).not.toContain('Bus riser');
    expect(svg.querySelector('[data-shown]')).toBeNull();
    // The library's breaker symbol: 3 incomers, 2 feeders, spare and bus section, and one in the key.
    expect(svg.querySelectorAll('[data-sym="cb"]')).toHaveLength(8);
    expect(svg.querySelectorAll('[data-cubicle="section"] [data-sym="cb"]')).toHaveLength(1);
    right(cell(0, 12, 1));
    act(() => item('Show on diagram').click());
    expect(svg.querySelectorAll('[data-shown]')).toHaveLength(1);
    expect(svg.querySelector('[data-cubicle="out:B"] [data-shown]')).not.toBeNull();
    expect(changes).not.toHaveBeenCalled();
    const riserY = [...wrap(0).querySelectorAll('tbody tr')].findIndex((tr) => tr.textContent!.includes('Section B busbar'));
    right(cell(0, riserY, 1));
    expect(item('Show on diagram').disabled).toBe(true);
  });
});
