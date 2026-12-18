// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, useState } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import TransformerGrid from './TransformerGrid';
import { newProject, type Board, type Feeder, type Project } from '../types';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const tx = (id: string, extra: Partial<Board> = {}): Board => ({ id, name: id, kind: 'MDB', sourceKva: 1000, sourceImpedancePct: 6, ...extra });
const load = (boardId: string, kw: number): Feeder => ({ id: `L-${boardId}`, boardId, name: 'Load', loadKw: kw, demandFactor: 1, powerFactor: 1, lengthM: 20, cableCsaMm2: 240, cores: 4, breakerRatingA: 1600, breakerIcuKa: 50, loadType: 'hvac' });
/** SS-1: RMU-1 → MDB-1 (1000 kVA, 1100 kVA load: over limit), MDB-2 (1500 kVA, 300 kVA load: oversized). SS-2: RMU-2 → MDB-3 (1000 kVA, 100 kVA load). */
const base: Project = {
  ...newProject('TG'), voltageV: 400,
  boards: [tx('MDB-1', { rmu: 'RMU-1', substation: 'SS-1' }), tx('MDB-2', { rmu: 'RMU-1', substation: 'SS-1', sourceKva: 1500 }), tx('MDB-3', { rmu: 'RMU-2', substation: 'SS-2' })],
  feeders: [load('MDB-1', 1100), load('MDB-2', 300), load('MDB-3', 100)],
  rmus: [{ name: 'RMU-1', config: 'RRTT', substation: 'SS-1' }, { name: 'RMU-2', config: 'RRT', substation: 'SS-2' }],
  gridSources: [{ id: 'G1', name: 'Grid 1', kv: 11, intakeTx: { role: 'hv-mv', hvKv: 33, kva: 20000, zPct: 10 } }],
  mvSources: [{ id: 'MVS-1', name: 'Genset 1', kind: 'generator', kva: 1000, stepUp: { kva: 1250, zPct: 6, lvKv: 0.4 } }]
};

describe('MV side → Transformers grid', () => {
  let host: HTMLDivElement, root: Root;
  const status = vi.fn(), schedule = vi.fn();
  let last: Project = base;
  beforeEach(() => { status.mockReset(); schedule.mockReset(); last = base; host = document.createElement('div'); document.body.appendChild(host); root = createRoot(host); });
  afterEach(() => { act(() => root.unmount()); document.body.innerHTML = ''; });

  function Harness() {
    const [project, setProject] = useState(base);
    return <TransformerGrid project={project} onChange={(p) => { last = p; setProject(p); }} onStatus={status} onOpenSchedule={schedule} />;
  }
  const draw = () => act(() => root.render(<Harness />));
  const rows = () => [...host.querySelectorAll('table[aria-label="Transformers"] tbody tr')] as HTMLElement[];
  const row = (tag: string) => rows().find((r) => r.querySelector('td')!.textContent === tag)!;
  const cell = (label: string) => host.querySelector(`[data-editable][aria-label="${label}"]`)!;
  const key = (el: Element, k: string) => act(() => { el.dispatchEvent(new KeyboardEvent('keydown', { key: k, bubbles: true, cancelable: true })); });
  const type = (input: HTMLInputElement, v: string) => act(() => {
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(input, v);
    input.dispatchEvent(new Event('input', { bubbles: true }));
  });
  const edit = (label: string, v: string) => { key(cell(label), 'F2'); type(cell(label).querySelector('input')!, v); key(cell(label).querySelector('input')!, 'Enter'); };
  const button = (text: string) => [...host.querySelectorAll('button')].find((b) => b.textContent === text)!;
  const right = (el: Element) => act(() => { el.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true, clientX: 30, clientY: 40 })); });
  const dbl = (el: Element) => act(() => { el.dispatchEvent(new MouseEvent('dblclick', { bubbles: true })); });
  const dialog = () => document.querySelector('[role="dialog"], [role="alertdialog"]');

  it('draws every transformer with two header rows, and the list shows only while editing', () => {
    draw();
    expect(rows().map((r) => r.querySelector('td')!.textContent)).toEqual(['TX-1', 'TX-2', 'TX-3', 'GT-1', 'IT-1']);
    expect(host.querySelectorAll('table[aria-label="Transformers"] thead tr')).toHaveLength(2);
    expect(row('TX-1').textContent).toContain('RMU-1 · T1');
    expect(row('GT-1').textContent).toContain('MV SWB · bus A');
    expect(row('IT-1').textContent).toContain('Intake (HV/MV)');
    expect(host.querySelector('tfoot')!.textContent).toContain('Total · 3 RMU · 1 step-up · 1 intake');
    expect(host.textContent).toContain('Sizes: DEWA (Project settings)');
    expect(host.querySelector('[role="listbox"]')).toBeNull();
  });

  it('changes a rating through the popup list, which marks the current size and the size needed', () => {
    draw();
    key(cell('Rating kVA, TX-2'), 'F2');
    const labels = [...host.querySelectorAll('[role="listbox"] li')].map((li) => li.textContent);
    expect(labels).toContain('1,500 · now');
    expect(labels.some((l) => l!.endsWith(' · needed'))).toBe(true);
    act(() => ([...host.querySelectorAll<HTMLElement>('[role="listbox"] li')].find((li) => li.textContent!.endsWith(' · needed')))!.click());
    expect(last.boards[1].sourceKva).toBeLessThan(1500);
    expect(host.querySelector('[role="listbox"]')).toBeNull();
  });

  it('keeps a typed rating that is not on the list', () => {
    draw();
    edit('Rating kVA, TX-3', '1250');
    expect(last.boards[2].sourceKva).toBe(1250);
  });

  it('edits Z %, X/R, tap and vector group of an RMU transformer', () => {
    draw();
    edit('Impedance %, TX-1', '7');
    expect(last.boards[0].sourceImpedancePct).toBe(7);
    edit('X/R, TX-1', '9');
    expect(last.boards[0].sourceXr).toBe(9);
    edit('Tap %, TX-1', '-2.5');
    expect(last.boards[0].sourceTapPct).toBe(-2.5);
    key(cell('Vector group, TX-1'), 'F2');
    act(() => ([...host.querySelectorAll<HTMLElement>('[role="listbox"] li')].find((li) => li.textContent === 'Yyn0'))!.click());
    expect(last.boards[0].vectorGroup).toBe('Yyn0');
  });

  it('refuses an impedance out of range and says why', () => {
    draw();
    edit('Impedance %, TX-1', '40');
    expect(status).toHaveBeenCalledWith('Impedance must be 0.5 to 20 %');
    expect(last).toBe(base);
  });

  it('edits the step-up and intake transformers', () => {
    draw();
    edit('Rating kVA, GT-1', '1600');
    expect(last.mvSources![0].stepUp).toMatchObject({ kva: 1600, zPct: 6 });
    edit('Rating kVA, IT-1', '25000');
    expect(last.gridSources![0].intakeTx!.kva).toBe(25000);
    edit('Impedance %, IT-1', '9');
    expect(last.gridSources![0].intakeTx!.zPct).toBe(9);
    expect(cell('Tap %, GT-1')).toBeNull();
  });

  it('moves a transformer to another substation through the popup list', () => {
    draw();
    key(cell('Substation, TX-3'), 'F2');
    act(() => ([...host.querySelectorAll<HTMLElement>('[role="listbox"] li')].find((li) => li.textContent === 'SS-1'))!.click());
    expect(last.boards[2].substation).toBe('SS-1');
  });

  it('Use size needed (selected) sets the selected row; Same rating for substation copies its rating', () => {
    draw();
    expect((button('Use size needed (selected)') as HTMLButtonElement).disabled).toBe(true);
    act(() => row('TX-2').click());
    expect(row('TX-2').getAttribute('aria-selected')).toBe('true');
    act(() => button('Use size needed (selected)').click());
    expect(last.boards[1].sourceKva).toBe(500);
    act(() => row('TX-1').click());
    act(() => button('Same rating for substation').click());
    expect(last.boards.slice(0, 2).map((b) => b.sourceKva)).toEqual([1000, 1000]);
    expect(last.boards[2].sourceKva).toBe(1000);
  });

  it('filters to Over limit, Oversized, N−1 over and by substation', () => {
    draw();
    act(() => button('Over limit').click());
    expect(rows().map((r) => r.querySelector('td')!.textContent)).toEqual(['TX-1']);
    act(() => button('Oversized').click());
    expect(rows().map((r) => r.querySelector('td')!.textContent)).toEqual(['TX-2', 'TX-3']);
    act(() => button('N−1 over').click());
    expect(rows().map((r) => r.querySelector('td')!.textContent)).toEqual(['TX-1', 'TX-2']);
    act(() => button('All').click());
    key(cell('Substation filter'), 'F2');
    act(() => ([...host.querySelectorAll<HTMLElement>('[role="listbox"] li')].find((li) => li.textContent === 'SS-2'))!.click());
    expect(rows().map((r) => r.querySelector('td')!.textContent)).toEqual(['TX-3']);
  });

  it('right-click on an RMU row shows the transformer menu; a step-up row the generator menu; an intake row none', () => {
    draw();
    right(row('TX-1'));
    const labels = () => [...document.querySelectorAll('[role="menuitem"]')].map((b) => b.textContent);
    expect(labels()).toContain('Edit transformer…');
    expect(labels()).toContain('Same rating for all in SS-1');
    act(() => (document.querySelectorAll('[role="menuitem"]')[0] as HTMLElement).click());
    expect(dialog()!.textContent).toContain('Edit transformer: TX-1');
    act(() => { document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true })); });
    right(row('GT-1'));
    expect(labels()).toContain('Edit generator…');
    const intake = new MouseEvent('contextmenu', { bubbles: true, cancelable: true });
    act(() => { row('IT-1').dispatchEvent(intake); });
    expect(intake.defaultPrevented).toBe(false);
  });

  it('double-click on a step-up row opens Edit generator', () => {
    draw();
    dbl(row('GT-1').querySelector('td')!);
    expect(dialog()!.textContent).toContain('Genset 1');
    expect(dialog()!.getAttribute('aria-label') ?? dialog()!.textContent).toMatch(/generator/i);
  });
});
