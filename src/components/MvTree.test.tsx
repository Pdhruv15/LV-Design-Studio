// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, useState } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import MvTree from './MvTree';
import { substationNames } from '../model/substations';
import { newProject, type Board, type Project } from '../types';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const tx = (id: string, extra: Partial<Board> = {}): Board => ({ id, name: id, kind: 'MDB', sourceKva: 1000, sourceImpedancePct: 6, ...extra });
/** SS-1 (RMU-1: MDB-1, MDB-2) and SS-2 (RMU-2: MDB-3) on Loop A; SS-9 empty; Loop B empty; one genset. */
const base: Project = {
  ...newProject('Tree'), voltageV: 400, feeders: [],
  gridSources: [{ id: 'G-1', name: 'Grid source', kv: 11, faultMva: 500 }],
  mvLoops: [{ id: 'LOOP-1', name: 'Loop A' }, { id: 'LOOP-2', name: 'Loop B' }],
  mvSources: [{ id: 'MVS-1', name: 'Genset 1', kind: 'generator', kva: 2000, units: 3 }],
  boards: [tx('MDB-1', { rmu: 'RMU-1', substation: 'SS-1' }), tx('MDB-2', { rmu: 'RMU-1', substation: 'SS-1' }), tx('MDB-3', { rmu: 'RMU-2', substation: 'SS-2' })],
  rmus: [{ name: 'RMU-1', config: 'RRTT', substation: 'SS-1', loopId: 'LOOP-1' }, { name: 'RMU-2', config: 'RRT', substation: 'SS-2', loopId: 'LOOP-1' }],
  substations: [{ id: 'x9', name: 'SS-9', type: 'conventional', transformers: 1 }]
};

describe('MV tree', () => {
  let host: HTMLDivElement, root: Root;
  const status = vi.fn(), picked = vi.fn(), schedule = vi.fn(), sld = vi.fn();
  let last: Project = base;
  beforeEach(() => { localStorage.clear(); [status, picked, schedule, sld].forEach((f) => f.mockReset()); last = base; host = document.createElement('div'); document.body.appendChild(host); root = createRoot(host); });
  afterEach(() => { act(() => root.unmount()); document.body.innerHTML = ''; });

  let start = base;
  beforeEach(() => { start = base; });
  function Harness() {
    const [project, setProject] = useState(start);
    return <MvTree project={project} onChange={(p) => { last = p; setProject(p); }} onStatus={status} onPick={picked} onOpenSchedule={schedule} onShowOnSld={sld} />;
  }
  const draw = () => act(() => root.render(<Harness />));
  const node = (id: string) => host.querySelector<HTMLElement>(`[data-node="${id}"]`)!;
  const ids = () => [...host.querySelectorAll<HTMLElement>('[data-node]')].map((n) => n.dataset.node);
  const click = (el: Element) => act(() => { (el as HTMLElement).click(); });
  const right = (el: Element) => act(() => { el.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true, clientX: 20, clientY: 30 })); });
  const dbl = (el: Element) => act(() => { el.dispatchEvent(new MouseEvent('dblclick', { bubbles: true })); });
  const evt = (el: Element, type: string) => act(() => { el.dispatchEvent(new Event(type, { bubbles: true, cancelable: true })); });
  const key = (key: string, extra: KeyboardEventInit = {}) => act(() => { host.querySelector('[role="tree"]')!.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true, ...extra })); });
  const type = (input: HTMLInputElement, v: string) => act(() => {
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(input, v);
    input.dispatchEvent(new Event('input', { bubbles: true }));
  });
  const items = () => [...document.querySelectorAll<HTMLButtonElement>('[role="menuitem"]')];
  const item = (label: string) => items().find((b) => b.textContent!.startsWith(label))!;

  it('says feeder, not ring, for a radial loop', () => {
    start = { ...base, mvLoops: [{ id: 'LOOP-1', name: 'Loop A', networkType: 'radial' }, base.mvLoops![1]] };
    draw();
    expect(node('loop:LOOP-1').textContent).toContain('feeder');
    expect(node('loop:LOOP-2').textContent).toContain('ring');
    click(node('ss:SS-1'));
    right(node('ss:SS-1'));
    expect(item('Move up in feeder')).toBeDefined();
    expect(item('Move down in feeder')).toBeDefined();
    expect(host.querySelector('[role="tree"]')!.getAttribute('aria-label')).toContain('in the feeder');
    // Dropping a substation before the one it is already before is refused in the same words.
    evt(node('ss:SS-1'), 'dragstart');
    evt(node('ss:SS-2'), 'dragover');
    expect(node('ss:SS-2').title).toBe('It is there already, or not on the same feeder');
  });

  it('draws the grid, loops, substations and generators; RMUs start closed under a substation', () => {
    draw();
    expect(host.querySelector('aside')!.getAttribute('aria-label')).toBe('MV tree');
    expect(ids()).toEqual(['grid:G-1', 'loop:LOOP-1', 'ss:SS-1', 'ss:SS-2', 'loop:LOOP-2', 'loop:none', 'ss:SS-9', 'gens', 'gen:MVS-1']);
    click(node('ss:SS-1').querySelector('.tree-tw')!);
    expect(ids()).toContain('rmu:RMU-1');
    click(node('rmu:RMU-1').querySelector('.tree-tw')!);
    expect(ids()).toEqual(expect.arrayContaining(['tx:MDB-1', 'tx:MDB-2']));
    expect(JSON.parse(localStorage.getItem('mvTreeOpen')!)).toMatchObject({ 'ss:SS-1': true, 'rmu:RMU-1': true });
  });

  it('the search box keeps the matching names and the nodes above them', () => {
    draw();
    type(host.querySelector<HTMLInputElement>('input[type="search"]')!, 'mdb-3');
    expect(ids()).toEqual(['grid:G-1', 'loop:LOOP-1', 'ss:SS-2', 'rmu:RMU-2', 'tx:MDB-3']);
    type(host.querySelector<HTMLInputElement>('input[type="search"]')!, 'zzz');
    expect(ids()).toEqual([]);
    expect(host.textContent).toContain('Nothing matches');
  });

  it('a click selects the node and tells the page; a double-click opens the edit window', () => {
    draw();
    click(node('ss:SS-2'));
    expect(picked).toHaveBeenCalledWith('ss:SS-2');
    expect(node('ss:SS-2').className).toContain('on');
    dbl(node('ss:SS-2'));
    expect(document.querySelector('[role="dialog"]')!.textContent).toContain('Edit substation: SS-2');
  });

  it('right-click on a substation: Move down in ring reorders it', () => {
    draw();
    right(node('ss:SS-1'));
    expect(document.querySelector('[role="menu"]')!.getAttribute('aria-label')).toBe('SS-1');
    expect(items().map((b) => b.textContent)).toEqual(expect.arrayContaining(['Edit substation… F2', 'Add transformer', 'Add RMU', 'Move to Loop B', 'Move up in ring ⌥↑', 'Move down in ring ⌥↓', 'Delete substation…']));
    expect(item('Move up in ring').disabled).toBe(true);
    act(() => item('Move down in ring').click());
    expect(substationNames(last).slice(0, 2)).toEqual(['SS-2', 'SS-1']);
    expect(ids().indexOf('ss:SS-2')).toBeLessThan(ids().indexOf('ss:SS-1'));
  });

  it('Delete substation is disabled while it holds anything and works on an empty one', () => {
    draw();
    right(node('ss:SS-1'));
    expect(item('Delete substation…').disabled).toBe(true);
    expect(item('Delete substation…').title).toContain('cannot be deleted');
    act(() => document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true })));
    right(node('ss:SS-9'));
    expect(item('Delete substation…').disabled).toBe(false);
    act(() => item('Delete substation…').click());
    const ok = [...document.querySelectorAll<HTMLButtonElement>('[role="alertdialog"] button')].find((b) => b.textContent === 'Delete substation')!;
    act(() => ok.click());
    expect(last.substations ?? []).toEqual([]);
    expect(ids()).not.toContain('ss:SS-9');
  });

  it('Move to Loop B and Add transformer on a substation, Add substation on a loop', () => {
    draw();
    right(node('ss:SS-2'));
    act(() => item('Move to Loop B').click());
    expect(last.rmus!.find((r) => r.name === 'RMU-2')!.loopId).toBe('LOOP-2');
    right(node('ss:SS-1'));
    act(() => item('Add transformer').click());
    expect(last.boards.length).toBe(4);
    right(node('loop:LOOP-2'));
    expect(items().map((b) => b.textContent)).toEqual(['Add substation', 'Rename loop…']);
    act(() => item('Add substation').click());
    const added = substationNames(last).find((n) => !['SS-1', 'SS-2', 'SS-9'].includes(n))!;
    expect(last.rmus!.find((r) => r.substation === added)!.loopId).toBe('LOOP-2');
  });

  it('Rename loop… saves the new name', () => {
    draw();
    right(node('loop:LOOP-1'));
    act(() => item('Rename loop…').click());
    type(document.querySelector<HTMLInputElement>('[role="dialog"] input')!, 'Loop North');
    act(() => document.querySelector<HTMLButtonElement>('[role="dialog"] button[type="submit"]')!.click());
    expect(last.mvLoops!.find((l) => l.id === 'LOOP-1')!.name).toBe('Loop North');
    expect(node('loop:LOOP-1').textContent).toContain('Loop North');
  });

  it('transformer, RMU and generator menus carry the grid\'s items', () => {
    draw();
    click(node('ss:SS-1').querySelector('.tree-tw')!);
    click(node('rmu:RMU-1').querySelector('.tree-tw')!);
    right(node('tx:MDB-1'));
    expect(items().map((b) => b.textContent)).toEqual(['Edit transformer…', 'Insert transformer below', 'Open load schedule', 'Show on SLD', 'Remove transformer…']);
    act(() => item('Open load schedule').click());
    expect(schedule).toHaveBeenCalledWith('MDB-1');
    right(node('rmu:RMU-1'));
    expect(item('Delete RMU…').disabled).toBe(true);
    act(() => document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true })));
    right(node('gen:MVS-1'));
    expect(items().map((b) => b.textContent)).toContain('Edit generator…');
  });

  it('dragging a substation onto a loop moves its RMUs there; onto the same loop is refused', () => {
    draw();
    evt(node('ss:SS-2'), 'dragstart');
    evt(node('loop:LOOP-2'), 'dragover');
    expect(node('loop:LOOP-2').className).toContain('drop-ok');
    evt(node('loop:LOOP-2'), 'drop');
    expect(last.rmus!.find((r) => r.name === 'RMU-2')!.loopId).toBe('LOOP-2');
    expect(last.rmus!.find((r) => r.name === 'RMU-1')!.loopId).toBe('LOOP-1');
    evt(node('ss:SS-1'), 'dragstart');
    evt(node('loop:LOOP-1'), 'dragover');
    expect(node('loop:LOOP-1').className).toContain('drop-no');
  });

  it('dragging a substation onto another one on the same loop puts it before that one', () => {
    draw();
    evt(node('ss:SS-2'), 'dragstart');
    evt(node('ss:SS-1'), 'dragover');
    evt(node('ss:SS-1'), 'drop');
    expect(substationNames(last).slice(0, 2)).toEqual(['SS-2', 'SS-1']);
    expect(status).toHaveBeenCalledWith('SS-2 is now before SS-1 (undo with ⌘Z)');
  });

  it('the keyboard moves the selection, opens and closes nodes, and Alt+↓ moves a substation in the ring', () => {
    draw();
    key('ArrowDown'); key('ArrowDown'); key('ArrowDown');
    expect(node('ss:SS-1').className).toContain('on');
    key('ArrowRight');
    expect(ids()).toContain('rmu:RMU-1');
    key('ArrowLeft');
    expect(ids()).not.toContain('rmu:RMU-1');
    key('ArrowDown', { altKey: true });
    expect(substationNames(last).slice(0, 2)).toEqual(['SS-2', 'SS-1']);
    key('Enter');
    expect(picked).toHaveBeenCalledWith('ss:SS-1');
    key('F2');
    expect(document.querySelector('[role="dialog"]')!.textContent).toContain('Edit substation: SS-1');
  });

  const headBtn = (title: string) => [...host.querySelectorAll<HTMLButtonElement>('.tree-head button')].find((b) => (b.title.startsWith(title) || b.getAttribute('aria-label')?.startsWith(title)))!;

  it('the header + adds a substation (with its first RMU) on the selected loop; with nothing selected, on the first loop', () => {
    draw();
    click(headBtn('Add a substation'));
    expect(substationNames(last)).toContain('SS-10');
    expect(last.rmus!.find((r) => r.substation === 'SS-10')?.loopId).toBe('LOOP-1');
    click(node('loop:LOOP-2'));
    click(headBtn('Add a substation'));
    const added = substationNames(last).find((n) => !['SS-1', 'SS-2', 'SS-9', 'SS-10'].includes(n))!;
    expect(last.rmus!.find((r) => r.substation === added)?.loopId).toBe('LOOP-2');
  });

  it('the right-click menu edit, move and delete items act on the substation', () => {
    draw();
    right(node('ss:SS-1'));
    expect(item('Delete substation…').disabled).toBe(true); // holds RMUs
    expect(item('Move up in ring').disabled).toBe(true);
    click(item('Move down in ring'));
    expect(substationNames(last).slice(0, 2)).toEqual(['SS-2', 'SS-1']);
    right(node('ss:SS-1'));
    click(item('Edit substation…'));
    expect(document.querySelector('[role="dialog"]')!.textContent).toContain('Edit substation: SS-1');
  });

  it('the right-click menu delete item opens the confirm window for an empty substation', () => {
    draw();
    right(node('ss:SS-9'));
    expect(item('Delete substation…').disabled).toBe(false);
    click(item('Delete substation…'));
    const ok = [...document.querySelectorAll<HTMLButtonElement>('[role="alertdialog"] button')].find((b) => b.textContent === 'Delete substation')!;
    act(() => ok.click());
    expect(substationNames(last)).not.toContain('SS-9');
  });

  it('has two header buttons only, fixed 175px width even with stored mvTree.width, and no resize handle', () => {
    localStorage.setItem('mvTree.width', '400');
    draw();
    expect(host.querySelector<HTMLElement>('aside.tree')!.style.width).toBe('175px');
    expect(host.querySelector('.tree-resize')).toBeNull();
    const headBtns = [...host.querySelectorAll<HTMLButtonElement>('.tree-head button')];
    expect(headBtns.map((b) => b.title)).toEqual(['Add a substation on Loop A', 'Collapse all']);
    const search = host.querySelector<HTMLInputElement>('input[type="search"]')!;
    expect(search.placeholder).toBe('Find…');
    expect(search.title).toBe('Find a substation, RMU or transformer');
  });

  it('toggles Collapse all and Expand all both ways', () => {
    draw();
    const toggle = () => host.querySelectorAll<HTMLButtonElement>('.tree-head button')[1];
    expect(toggle().title).toBe('Collapse all');
    click(toggle());
    expect(toggle().title).toBe('Expand all');
    expect(ids()).toEqual(['grid:G-1', 'gens']);
    click(toggle());
    expect(toggle().title).toBe('Collapse all');
    expect(ids()).toEqual(expect.arrayContaining(['rmu:RMU-1', 'tx:MDB-1', 'tx:MDB-3', 'gen:MVS-1']));
  });

  it('gives every row a title with its full label and detail, and keeps the substation drag hint', () => {
    draw();
    click(host.querySelectorAll<HTMLButtonElement>('.tree-head button')[1]); // Collapse all
    click(host.querySelectorAll<HTMLButtonElement>('.tree-head button')[1]); // Expand all
    expect(node('loop:LOOP-1').title).toContain('Loop A');
    expect(node('loop:LOOP-1').title).toContain('ring');
    expect(node('ss:SS-1').title).toContain('SS-1');
    expect(node('ss:SS-1').title).toContain('Drag onto a loop');
    expect(node('rmu:RMU-1').title).toBe('RMU-1 — RRTT');
    expect(node('tx:MDB-1').title).toBe('TX-1 — 1,000 kVA → MDB-1');
    expect(node('gen:MVS-1').title).toContain('Genset 1');
  });

  it('shows a dot only on a substation that needs attention, after its name, with the reason in the title', () => {
    // SS-1 has two transformers with no load: it passes. SS-2 has one transformer; SS-9 has none.
    draw();
    expect(node('ss:SS-1').querySelector('.tree-dot')).toBeNull();
    expect(node('ss:SS-1').title).toContain('Within the loading limit and N−1');
    const dot = node('ss:SS-2').querySelector('.tree-dot')!;
    expect(dot.classList.contains('warn')).toBe(true);
    expect(node('ss:SS-2').querySelector('.tree-id')!.nextElementSibling).toBe(dot);
    expect(node('ss:SS-2').title).toContain('One unit: no N−1 cover');
    expect(host.querySelector('.tree-dot.ok')).toBeNull();
  });
});
