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

  function Harness() {
    const [project, setProject] = useState(base);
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
  const cell = (label: string) => host.querySelector(`[data-editable][aria-label="${label}"]`)!;
  // Double-click opens the row's edit window; F2 starts editing in place.
  const begin = (label: string) => key(cell(label), 'F2');
  const edit = (label: string, v: string) => { begin(label); const i = cell(label).querySelector('input')!; type(i, v); key(i, 'Enter'); };

  it('a node picked in the tree marks that substation\'s rows, "Show all" clears it, a generator shows its tab', () => {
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
    act(() => host.querySelector<HTMLButtonElement>('#pick-tx')!.click());
    expect(tab('Substations').getAttribute('aria-selected')).toBe('true');
    const marked = () => [...host.querySelectorAll('table[aria-label="Substations"] tbody tr.focus')];
    expect(marked().length).toBe(1);
    expect(marked()[0].textContent).toContain('MDB-3');
    expect(marked().some((r) => r.textContent!.includes('MDB-1'))).toBe(false);
    const all = [...host.querySelectorAll<HTMLButtonElement>('.mv-toolbar button')].find((b) => b.textContent === 'Show all')!;
    act(() => all.click());
    expect(marked().length).toBe(0);
    expect([...host.querySelectorAll('.mv-toolbar button')].some((b) => b.textContent === 'Show all')).toBe(false);
    act(() => host.querySelector<HTMLButtonElement>('#pick-gen')!.click());
    expect(tab('Grid').getAttribute('aria-selected')).toBe('true');
  });

  it('has four tabs and opens on Substations', () => {
    draw();
    const list = host.querySelector('[role="tablist"]')!;
    expect(list.getAttribute('aria-label')).toBe('MV side');
    expect([...list.querySelectorAll('[role="tab"]')].map((t) => t.textContent)).toEqual(['Substations (1)', 'Transformers (2)', 'RMUs (1)', 'Grid & generators']);
    expect(tab('Substations').getAttribute('aria-selected')).toBe('true');
    expect(host.querySelector('table[aria-label="Substations"]')).toBeTruthy();
    act(() => tab('Transformers').click());
    expect(host.querySelector('table[aria-label="Substations"]')).toBeNull();
    expect(card('Transformers')).toBeTruthy();
    act(() => tab('RMUs').click());
    expect(card('RMUs')).toBeTruthy();
    act(() => tab('Grid').click());
    expect(card('Grid supply')).toBeTruthy();
  });

  it('lists a row per transformer with merged substation, loop and RMU cells, vertically centred', () => {
    draw();
    const rows = [...host.querySelectorAll('table[aria-label="Substations"] tbody tr')];
    expect(rows[0].querySelectorAll('td.mv-merge').length).toBeGreaterThan(8);
    const merged = [...rows[0].querySelectorAll<HTMLTableCellElement>('td.mv-merge')];
    expect(merged.every((c) => c.rowSpan === 2)).toBe(true);
    expect(rows[1].querySelectorAll('td.mv-merge').length).toBe(0);
    expect(rows[0].textContent).toContain('SS-1');
    expect(rows[0].textContent).toContain('RMU-1');
    expect(rows[0].textContent).toContain('2 of 2 ways · full');
    expect(rows[0].textContent).toContain('2,000'); // installed
    expect(rows[0].textContent).toContain('25.0 %'); // 500 of 2000 kVA
    const foot = host.querySelector('table[aria-label="Substations"] tfoot')!.textContent!;
    expect(foot).toContain('Total · 1 substations');
  });

  it('renames a substation by typing and Enter', () => {
    open('Substations');
    edit('Substation, SS-1', 'North');
    expect(last.boards.map((b) => b.substation)).toEqual(['North', 'North']);
    expect(cell('Substation, North')).toBeTruthy();
  });

  it('refuses a substation name another one has', () => {
    const two = { ...base, boards: [...base.boards, tx('MDB-3', { substation: 'SS-2', rmu: 'RMU-2' })] };
    act(() => root.render(<MvSidePage project={two} onChange={(p) => { last = p; }} onCreate={() => {}} onStatus={status} onRmu={() => {}} />));
    edit('Substation, SS-2', 'ss-1');
    expect(status).toHaveBeenCalledWith('ss-1 is already a substation');
    expect(last).toBe(base);
  });

  it('changes a rating through the popup list, which shows only while editing', () => {
    draw();
    expect(host.querySelector('[role="listbox"]')).toBeNull();
    begin('Rating kVA, TX-1');
    const opt = [...host.querySelectorAll('[role="listbox"] li')].find((li) => li.textContent === '1,500')!;
    act(() => (opt as HTMLElement).click());
    expect(last.boards[0].sourceKva).toBe(1500);
    expect(host.querySelector('[role="listbox"]')).toBeNull();
  });

  it('keeps a typed rating that is not in the list, and Esc cancels', () => {
    draw();
    edit('Rating kVA, TX-2', '1250');
    expect(last.boards[1].sourceKva).toBe(1250);
    begin('Rating kVA, TX-1');
    key(cell('Rating kVA, TX-1').querySelector('input')!, 'Escape');
    expect(host.querySelector('input.mv-ed-in')).toBeNull();
    expect(last.boards[0].sourceKva).toBe(1000);
  });

  it('changes the RMU configuration from its list, greying sizes below the ways in use', () => {
    draw();
    begin('RMU configuration, RMU-1');
    const items = [...host.querySelectorAll('[role="listbox"] li')];
    expect(items.map((li) => [li.textContent, li.getAttribute('aria-disabled')])).toEqual([['RRT', 'true'], ['RRTT', null], ['RRTTT', null]]);
    act(() => (items[2] as HTMLElement).click());
    expect(last.rmus?.[0].config).toBe('RRTTT');
  });

  it('Ctrl+Enter inserts a transformer below, growing the RMU, and a fourth goes on RMU-1B', () => {
    draw();
    const row = () => host.querySelector('tbody tr.on')!;
    act(() => (host.querySelectorAll('tbody tr')[0] as HTMLElement).click());
    key(row(), 'Enter', { ctrlKey: true });
    expect(last.rmus?.find((r) => r.name === 'RMU-1')?.config).toBe('RRTTT');
    expect(last.boards.length).toBe(3);
    expect(last.boards[2].sourceKva).toBe(1000);
    key(row(), 'Enter', { ctrlKey: true });
    expect(last.boards.length).toBe(4);
    expect(last.boards[3].rmu).toBe('RMU-1B');
    expect(last.boards[3].substation).toBe('SS-1');
  });

  it('the toolbar button inserts under the selected row and says so when none is selected', () => {
    draw();
    const btn = () => [...host.querySelectorAll('button')].find((b) => b.textContent === 'Transformer to selected')!;
    act(() => btn().click());
    expect(status).toHaveBeenCalledWith('Select a transformer row first');
    act(() => (host.querySelectorAll('tbody tr')[1] as HTMLElement).click());
    act(() => btn().click());
    expect(last.boards.length).toBe(3);
  });

  it('the blank last row makes a substation, and leaving the tab drops it while empty', () => {
    draw();
    edit('New substation', 'SS-9');
    expect(last.substations?.map((s) => s.name)).toContain('SS-9');
    expect(cell('Substation, SS-9')).toBeTruthy();
    act(() => tab('Transformers').click());
    expect(last.substations?.map((s) => s.name) ?? []).not.toContain('SS-9');
  });

  it('collapses to one row per substation with equal units grouped', () => {
    draw();
    act(() => [...host.querySelectorAll('button')].find((b) => b.textContent === 'Collapse to substations')!.click());
    const rows = host.querySelectorAll('table[aria-label="Substations"] tbody tr');
    expect(rows.length).toBe(1);
    expect(rows[0].textContent).toContain('1000 × 2');
    expect(host.querySelector('[data-editable]')).toBeNull();
    expect([...host.querySelectorAll('button')].some((b) => b.textContent === 'Expand')).toBe(true);
  });

  it('draws a card per generator and the sync panel', () => {
    open('Grid');
    const gens = card('Generators and sync panel');
    expect(gens.querySelector('[aria-label="Genset 1"]')!.textContent).toContain('3 × 2,000 kVA (N+1)');
    expect(gens.querySelector('[aria-label="Sync panel"]')!.textContent).toContain('Firm (N−1)4,000 kVA');
  });

  it('keeps the grid supply and MV sources on the Grid tab and the transformers on theirs', () => {
    open('Grid');
    for (const t of ['Grid supply', 'MV sources']) expect(card(t)).toBeTruthy();
    expect(card('Grid supply').querySelector('tr.mv-groups')!.textContent).toContain('Maximum fault level');
    act(() => tab('Transformers').click());
    for (const t of ['Transformers', 'Add transformers']) expect(card(t)).toBeTruthy();
  });

  it('opens on the RMUs tab when the SLD opened an RMU', () => {
    act(() => root.render(<MvSidePage project={base} onChange={() => {}} onCreate={() => {}} onStatus={status} rmu="RMU-1" onRmu={() => {}} />));
    expect(tab('RMUs').getAttribute('aria-selected')).toBe('true');
  });

  it('edits an RMU in the RMUs tab with the Edit RMU form', () => {
    open('RMUs');
    const panel = card('RMUs');
    act(() => (panel.querySelector('button.link') as HTMLButtonElement).click());
    const form = panel.querySelector('form.mv-rmu-form') as HTMLFormElement;
    expect(form).toBeTruthy();
    const name = [...form.querySelectorAll('label')].find((l) => l.firstChild?.textContent?.trim() === 'Name')!.querySelector('input')!;
    act(() => {
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(name, 'RMU-A');
      name.dispatchEvent(new Event('input', { bubbles: true }));
    });
    act(() => form.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true })));
    expect(last.rmus?.map((r) => r.name)).toEqual(['RMU-A']);
    expect(last.boards.map((b) => b.rmu)).toEqual(['RMU-A', 'RMU-A']);
    expect(status).toHaveBeenCalledWith('Updated RMU RMU-1 → RMU-A (undo with ⌘Z)');
    // The renamed RMU stays open in the tab.
    expect(card('RMUs').querySelector('li.on')!.textContent).toContain('RMU-A');
  });
});
