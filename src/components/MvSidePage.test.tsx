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
  rmus: [{ name: 'RMU-1', config: 'RRTT' }],
  mvSources: [{ id: 'MVS-1', name: 'Genset 1', kind: 'generator', kva: 2000, units: 3, nPlusOne: true, xdPct: 15 }],
};

describe('MV side page', () => {
  let host: HTMLDivElement, root: Root;
  const status = vi.fn();
  let last: Project = base;
  beforeEach(() => { status.mockReset(); last = base; host = document.createElement('div'); document.body.appendChild(host); root = createRoot(host); });
  afterEach(() => { act(() => root.unmount()); document.body.innerHTML = ''; });

  function Harness({ withGrid = false }: { withGrid?: boolean }) {
    const [project, setProject] = useState(withGrid ? { ...base, gridSources: [{ id: 'G1', name: 'Grid 1', kv: 11, faultMva: 250 }] } : base);
    const [rmu, setRmu] = useState<string>();
    const change = (p: Project) => { last = p; setProject(p); };
    return <MvSidePage project={project} onChange={change} onCreate={change} onStatus={status} rmu={rmu} onRmu={setRmu} />;
  }
  const draw = () => act(() => root.render(<Harness />));
  const card = (title: string) => [...host.querySelectorAll('section.card, aside.card')].find((s) => s.querySelector('h4')?.textContent === title)!;

  const tab = (name: string) => [...host.querySelectorAll<HTMLButtonElement>('[role="tab"]')].find((t) => t.textContent!.startsWith(name))!;
  const open = (name: string) => { draw(); act(() => tab(name).click()); };
  const key = (el: Element, k: string, mods: KeyboardEventInit = {}) => act(() => { el.dispatchEvent(new KeyboardEvent('keydown', { key: k, bubbles: true, cancelable: true, ...mods })); });
  const type = (input: HTMLInputElement, v: string) => act(() => {
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(input, v);
    input.dispatchEvent(new Event('input', { bubbles: true }));
  });
  /** A grid cell by its row and column: the select / input of an editable one, else the td. */
  const cell = (y: number, x: number) => host.querySelector<HTMLInputElement & HTMLSelectElement>(`[data-cell="${y}:${x}"]`)!;
  const setSelect = (el: HTMLSelectElement, v: string) => act(() => {
    Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, 'value')!.set!.call(el, v);
    el.dispatchEvent(new Event('change', { bubbles: true }));
  });
  /** Types into a cell and leaves it, as a person does. */
  const edit = (y: number, x: number, v: string) => { const i = cell(y, x); act(() => i.focus()); type(i, v); act(() => i.blur()); };
  const button = (text: string) => [...host.querySelectorAll<HTMLButtonElement>('button')].find((b) => b.textContent!.trim() === text)!;
  const gridText = () => host.querySelector('table.gx')!.textContent!;

  it('a node picked in the tree focuses that substation\'s first cell, "Show all" clears it, a generator shows its tab', () => {
    const two: Project = { ...base, boards: [...base.boards, tx('MDB-3', { rmu: 'RMU-2', substation: 'SS-2' })], rmus: [...base.rmus!, { name: 'RMU-2', config: 'RRT' }] };
    function Focused() {
      const [project, setProject] = useState(two);
      const [focus, setFocus] = useState<{ id: string; n: number }>();
      return <>
        <button id="pick-tx" onClick={() => setFocus({ id: 'tx:MDB-3', n: 1 })} />
        <button id="pick-gen" onClick={() => setFocus({ id: 'gen:MVS-1', n: 2 })} />
        <MvSidePage project={project} onChange={setProject} onCreate={setProject} onStatus={status} onRmu={() => {}} focus={focus} onFocus={setFocus} />
      </>;
    }
    act(() => root.render(<Focused />));
    act(() => tab('Transformers').click());
    expect(button('Show all')).toBeUndefined();
    act(() => host.querySelector<HTMLButtonElement>('#pick-tx')!.click());
    expect(tab('Substations').getAttribute('aria-selected')).toBe('true');
    expect(document.activeElement).toBe(cell(2, 0)); // SS-2 is the third row
    act(() => button('Show all').click());
    expect(button('Show all')).toBeUndefined();
    act(() => host.querySelector<HTMLButtonElement>('#pick-gen')!.click());
    expect(tab('Grid').getAttribute('aria-selected')).toBe('true');
  });

  it('has five tabs in the load schedule\'s tab row and opens on Substations', () => {
    draw();
    const list = host.querySelector('.ls-nav [role="tablist"]')!;
    expect(list.getAttribute('aria-label')).toBe('MV side');
    expect([...list.querySelectorAll('[role="tab"]')].map((t) => t.textContent)).toEqual(['Substations (1)', 'Transformers (2)', 'RMUs (1)', 'Grid & generators', 'Sync panel (0)']);
    expect(tab('Substations').getAttribute('aria-selected')).toBe('true');
    expect(host.querySelector('table.gx')).toBeTruthy();
    act(() => tab('Transformers').click());
    expect(host.querySelector('.md-title')!.textContent).toBe('SCHEDULE OF TRANSFORMERS');
    expect(card('Add transformers')).toBeTruthy();
    act(() => tab('RMUs').click());
    expect(host.querySelector('.md-title')!.textContent).toBe('SCHEDULE OF RING MAIN UNITS');
    act(() => tab('Grid').click());
    expect(host.querySelector('.md-title')!.textContent).toBe('MV SOURCES AND LOOPS');
    expect(host.querySelectorAll('table.gx')).toHaveLength(2);
    act(() => tab('Sync').click());
    expect(host.textContent).toContain('No sync panel yet.');
    act(() => root.render(<Harness key="grid" withGrid />));
    expect(tab('Sync').textContent).toBe('Sync panel (10)');
    act(() => tab('Sync').click());
    expect(host.querySelector('.md-title')!.textContent).toBe('SCHEDULE OF MV SYNCHRONISING PANEL');
  });

  it('draws the form: header, a row per transformer under merged substation and RMU cells, totals under the grid', () => {
    draw();
    expect(host.querySelector('.md-head .md-title')!.textContent).toBe('SCHEDULE OF MV SUBSTATIONS, TRANSFORMERS & RMUs');
    const rows = [...host.querySelectorAll('table.gx tbody tr')];
    expect(rows.length).toBe(3); // two transformers and the blank row
    const merged = [...rows[0].querySelectorAll<HTMLTableCellElement>('td')].filter((c) => c.rowSpan === 2);
    expect(merged.length).toBe(11); // substation, ring order, RMU, config and the seven substation totals
    expect(rows[1].querySelectorAll('td').length).toBe(8); // the seven transformer cells and the bin
    expect(cell(0, 0).value).toBe('SS-1');
    expect(cell(0, 2).value).toBe('RMU-1');
    expect(cell(0, 3).value).toBe('RRTT');
    expect(rows[0].textContent).toContain('2,000'); // installed
    expect(rows[0].textContent).toContain('25.0 %'); // 500 of 2000 kVA
    expect(gridText()).toContain('TOTAL · 1 SUBSTATIONS');
    const foot = host.querySelector('.md-foot')!.textContent!;
    expect(foot).toContain('INSTALLED: 2,000 kVA');
    expect(foot).toContain('MAX. DEMAND: 500 kVA');
    expect(foot).toContain('LOADING: 25.0 %');
    expect(foot).toContain('STANDBY: 3 × 2,000 kVA gensets, N+1, firm 4,000 kVA');
    expect(host.querySelector('.mv-tabs, .mv-toolbar, .result-cards')).toBeNull();
  });

  it('renames a substation by typing in its cell', () => {
    draw();
    edit(0, 0, 'North');
    expect(last.boards.map((b) => b.substation)).toEqual(['North', 'North']);
    expect(status).toHaveBeenCalledWith('Renamed SS-1 to North (undo with ⌘Z)');
    expect(cell(0, 0).value).toBe('North');
  });

  it('refuses a substation name another one has', () => {
    const two = { ...base, boards: [...base.boards, tx('MDB-3', { substation: 'SS-2', rmu: 'RMU-2' })] };
    act(() => root.render(<MvSidePage project={two} onChange={(p) => { last = p; }} onCreate={() => {}} onStatus={status} onRmu={() => {}} />));
    edit(2, 0, 'ss-1');
    expect(status).toHaveBeenCalledWith('Not applied — ss-1 is already a substation');
    expect(last).toBe(base);
  });

  it('changes a rating from the size list', () => {
    draw();
    setSelect(cell(0, 6), '1500');
    expect(last.boards[0].sourceKva).toBe(1500);
    expect(status).toHaveBeenCalledWith('TX-1 is now 1,500 kVA (undo with ⌘Z)');
  });

  it('changes the RMU configuration from its list and says why a smaller one is refused', () => {
    draw();
    expect([...cell(0, 3).options].map((o) => o.value)).toEqual(['RRT', 'RRTT', 'RRTTT']);
    setSelect(cell(0, 3), 'RRTTT');
    expect(last.rmus?.[0].config).toBe('RRTTT');
    setSelect(cell(0, 3), 'RRT');
    expect(status).toHaveBeenCalledWith('Not applied — RMU-1 has 2 transformers: RRT takes 1');
  });

  it('Ctrl+Enter inserts a transformer below, growing the RMU, and a fourth goes on RMU-1B', () => {
    draw();
    act(() => cell(0, 6).focus());
    key(cell(0, 6), 'Enter', { ctrlKey: true });
    expect(last.rmus?.find((r) => r.name === 'RMU-1')?.config).toBe('RRTTT');
    expect(last.boards.length).toBe(3);
    expect(last.boards[2].sourceKva).toBe(1000);
    act(() => cell(0, 6).focus());
    key(cell(0, 6), 'Enter', { ctrlKey: true });
    expect(last.boards.length).toBe(4);
    expect(last.boards[3].rmu).toBe('RMU-1B');
    expect(last.boards[3].substation).toBe('SS-1');
  });

  it('+ Transformer inserts under the active row and says so when none is active', () => {
    draw();
    act(() => button('Transformer').click());
    expect(status).toHaveBeenCalledWith('Select a transformer row first');
    act(() => cell(1, 6).focus());
    act(() => button('Transformer').click());
    expect(last.boards.length).toBe(3);
  });

  it('the blank last row makes a substation, and leaving the tab drops it while empty', () => {
    draw();
    act(() => button('Add substation').click());
    expect(document.activeElement).toBe(cell(2, 0));
    edit(2, 0, 'SS-9');
    expect(last.substations?.map((s) => s.name)).toContain('SS-9');
    expect(gridText()).toContain('TOTAL · 2 SUBSTATIONS');
    act(() => tab('Transformers').click());
    expect(last.substations?.map((s) => s.name) ?? []).not.toContain('SS-9');
  });

  it('Size all transformers in the tool row sets every transformer to its single size needed', () => {
    draw();
    act(() => button('Size all transformers').click());
    expect(last.boards.find((b) => b.id === 'MDB-2')!.sourceKva).toBe(500);
    expect(status).toHaveBeenLastCalledWith(expect.stringMatching(/transformers? sized/));
  });

  it('collapses to one row per substation with equal units grouped', () => {
    draw();
    const box = host.querySelector<HTMLInputElement>('.ls-actions input[type="checkbox"]')!;
    act(() => box.click());
    const rows = host.querySelectorAll('table.gx tbody tr');
    expect(rows.length).toBe(1);
    expect(rows[0].textContent).toContain('1000 × 2');
    expect(host.querySelector('table.gx select')).toBeNull();
    act(() => box.click());
    expect(host.querySelectorAll('table.gx tbody tr').length).toBe(3);
  });

  it('the loop buttons show one loop\'s section, and + Loop adds a loop with its own label and total rows', () => {
    const looped: Project = { ...base, mvLoops: [{ id: 'LOOP-1', name: 'Loop 1', kv: 11, ratedA: 400 }, { id: 'LOOP-2', name: 'Loop 2' }], rmus: [{ name: 'RMU-1', config: 'RRTT', loopId: 'LOOP-1' }] };
    function Looped() {
      const [project, setProject] = useState(looped);
      const change = (p: Project) => { last = p; setProject(p); };
      return <MvSidePage project={project} onChange={change} onCreate={change} onStatus={status} onRmu={() => {}} />;
    }
    act(() => root.render(<Looped />));
    const chips = () => [...host.querySelectorAll('.ls-nav .ls-panels .chip')].map((c) => c.textContent);
    expect(chips()).toEqual(['All loops', 'Loop 1 (1)', 'Loop 2 (0)']);
    expect(gridText()).toContain('LOOP 1 — 11 kV · 400 A');
    expect(gridText()).toContain('TOTAL LOOP 1');
    expect(gridText()).toContain('LOOP 2');
    act(() => button('Loop 2 (0)').click());
    expect(button('Loop 2 (0)').className).toContain('on');
    expect(gridText()).not.toContain('LOOP 1');
    expect(host.querySelector('table.gx tbody tr td')!.textContent).toBe('LOOP 2');
    act(() => button('All loops').click());
    expect(gridText()).toContain('LOOP 1 — 11 kV');
    act(() => button('Loop').click());
    expect(last.mvLoops?.length).toBe(3);
    expect(status).toHaveBeenCalledWith('LOOP-3 added (undo with ⌘Z)');
    expect(chips()).toContain('LOOP-3 (0)');
    expect(gridText()).toContain('TOTAL LOOP-3');
  });

  it('+ RMU adds an RMU to the active row\'s substation', () => {
    draw();
    act(() => button('RMU').click());
    expect(status).toHaveBeenCalledWith('Select a substation row first');
    act(() => cell(0, 6).focus());
    act(() => button('RMU').click());
    expect(last.rmus?.length).toBe(2);
    expect(last.rmus?.[1].substation).toBe('SS-1');
  });

  it('Edit form details… shows only when the page can open the settings', () => {
    draw();
    expect(button('Edit form details…')).toBeUndefined();
    const open = vi.fn();
    act(() => root.render(<MvSidePage project={base} onChange={() => {}} onCreate={() => {}} onStatus={status} onRmu={() => {}} onSettings={open} />));
    act(() => button('Edit form details…').click());
    expect(open).toHaveBeenCalled();
  });

  it('right-click on a transformer row opens its menu, with copy, paste and fill down after Duplicate', () => {
    draw();
    act(() => { cell(0, 8).dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true, clientX: 10, clientY: 10 })); });
    const menu = host.querySelector('[role="menu"]')!;
    expect([...menu.querySelectorAll('[role="menuitem"]')].map((b) => b.textContent!.trim())).toEqual([
      'Edit substation…', 'Edit transformer…', 'Edit RMU…', 'Insert transformer below ⌘↵', 'Duplicate transformer', 'Copy ⌘C', 'Paste ⌘V', 'Fill down ⌘D', 'Remove transformer…'
    ]);
    act(() => ([...menu.querySelectorAll<HTMLButtonElement>('[role="menuitem"]')].find((b) => b.textContent!.startsWith('Insert'))!).click());
    expect(last.boards.length).toBe(3);
  });

  it('a double-click opens the Edit window of the cell\'s own part of the row', () => {
    draw();
    const dbl = (el: Element) => act(() => { el.dispatchEvent(new MouseEvent('dblclick', { bubbles: true })); });
    dbl(cell(0, 0));
    expect(document.body.textContent).toContain('Edit substation: SS-1');
    act(() => (document.activeElement as HTMLElement | null)?.blur());
    document.querySelectorAll('.modal').forEach((m) => m.remove());
  });

  it('the bin on a transformer row asks to remove it', () => {
    draw();
    act(() => host.querySelector<HTMLButtonElement>('button[aria-label="Remove transformer TX-1"]')!.click());
    expect(document.body.textContent).toContain('Remove TX-1 from MDB-1?');
  });

  it('draws the MV sources and the MV loops as two grids, with the sync panel total', () => {
    open('Grid');
    const [sources, loops] = [...host.querySelectorAll('table.gx')];
    expect(sources.textContent).toContain('SYNC PANEL · 3 SETS');
    expect(sources.textContent).toContain('6,0004,000');
    expect(loops.textContent).toContain('FED FROM');
    expect(host.querySelector('.md-foot')!.textContent).toContain('STANDBY: 6,000 kVA rated, 4,000 kVA firm');
  });

  it('keeps the source details and the substations on the Grid tab, the grid-side cards when there is a grid source, and the transformers on theirs', () => {
    open('Grid');
    expect(card('MV source details and checks')).toBeTruthy();
    expect(card('Substations')).toBeTruthy();
    expect(card('Grid supply details')).toBeUndefined();
    act(() => root.render(<Harness key="grid" withGrid />));
    act(() => tab('Grid').click());
    expect(card('Grid supply details').querySelector('tr.mv-groups')!.textContent).toContain('Maximum fault level');
    expect(card('Grid supply details').textContent).not.toContain('Add loop');
    act(() => tab('Transformers').click());
    for (const t of ['Add transformers', 'Move panels to another transformer']) expect(card(t)).toBeTruthy();
  });

  it('opens on the RMUs tab when the SLD opened an RMU', () => {
    act(() => root.render(<MvSidePage project={base} onChange={() => {}} onCreate={() => {}} onStatus={status} rmu="RMU-1" onRmu={() => {}} />));
    expect(tab('RMUs').getAttribute('aria-selected')).toBe('true');
  });

  it('edits an RMU in the RMUs tab in its window and in its cells', () => {
    open('RMUs');
    const form = () => document.querySelector('[role="dialog"]') as HTMLElement;
    act(() => { cell(0, 0).dispatchEvent(new MouseEvent('dblclick', { bubbles: true })); });
    expect(form().textContent).toContain('Edit RMU: RMU-1');
    const name = [...form().querySelectorAll('label')].find((l) => l.firstChild?.textContent?.trim() === 'Name')!.querySelector('input')!;
    type(name, 'RMU-A');
    act(() => form().querySelector<HTMLButtonElement>('button[type="submit"]')!.click());
    expect(last.rmus?.map((r) => r.name)).toEqual(['RMU-A']);
    expect(last.boards.map((b) => b.rmu)).toEqual(['RMU-A', 'RMU-A']);
    expect(status).toHaveBeenCalledWith('Updated RMU RMU-1 → RMU-A (undo with ⌘Z)');
    expect(cell(0, 0).value).toBe('RMU-A');
    // A cell: the configuration list.
    setSelect(cell(0, 2), 'RRTTT');
    expect(last.rmus?.[0].config).toBe('RRTTT');
  });

  it('the SLD opening an RMU opens its window; renaming it passes the new name on, then clears it', () => {
    const rmuCalls = vi.fn();
    function FromSld() {
      const [project, setProject] = useState(base);
      const [rmu, setRmu] = useState<string | undefined>('RMU-1');
      return <MvSidePage project={project} onChange={(p) => { last = p; setProject(p); }} onCreate={setProject} onStatus={status} rmu={rmu} onRmu={(n) => { rmuCalls(n); setRmu(n); }} />;
    }
    act(() => root.render(<FromSld />));
    const form = document.querySelector('[role="dialog"]') as HTMLElement;
    expect(form.textContent).toContain('Edit RMU: RMU-1');
    type([...form.querySelectorAll('label')].find((l) => l.firstChild?.textContent?.trim() === 'Name')!.querySelector('input')!, 'RMU-A');
    act(() => form.querySelector<HTMLButtonElement>('button[type="submit"]')!.click());
    expect(document.querySelector('[role="dialog"]')).toBeNull();
    expect(rmuCalls.mock.calls.map((c) => c[0])).toEqual(['RMU-A', undefined]);
    expect(last.rmus?.[0].name).toBe('RMU-A');
  });

  it('the loop buttons show on the RMUs tab with their RMU counts and filter its grid', () => {
    const looped: Project = { ...base, mvLoops: [{ id: 'LOOP-1', name: 'Loop 1' }, { id: 'LOOP-2', name: 'Loop 2' }], rmus: [{ name: 'RMU-1', config: 'RRTT', loopId: 'LOOP-1' }, { name: 'RMU-9', config: 'RRT', loopId: 'LOOP-2' }] };
    function Looped() {
      const [project, setProject] = useState(looped);
      return <MvSidePage project={project} onChange={setProject} onCreate={setProject} onStatus={status} onRmu={() => {}} />;
    }
    act(() => root.render(<Looped />));
    act(() => tab('RMUs').click());
    expect(button('Loop 1 (1)')).toBeTruthy();
    expect(button('Loop 2 (1)')).toBeTruthy();
    act(() => button('Loop 2 (1)').click());
    expect(cell(1, 0).value).toBe('RMU-9');
    expect(host.querySelector('table.gx tbody input[value="RMU-1"]')).toBeNull();
  });
});
