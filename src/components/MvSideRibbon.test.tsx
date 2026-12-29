// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, useState } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import MvSidePage from './MvSidePage';
import type { MvSideRibbon } from './mvRibbon';
import { newProject, type Board, type Project } from '../types';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const tx = (id: string, extra: Partial<Board> = {}): Board => ({ id, name: id, kind: 'MDB', sourceKva: 1000, sourceImpedancePct: 6, ...extra });
const base: Project = {
  ...newProject('MV'), voltageV: 400,
  boards: [tx('MDB-1', { rmu: 'RMU-1', substation: 'SS-1' }), tx('MDB-2', { rmu: 'RMU-1', substation: 'SS-1' })],
  feeders: [{ id: 'L1', boardId: 'MDB-1', name: 'Load', loadKw: 500, demandFactor: 1, powerFactor: 1, lengthM: 20, cableCsaMm2: 240, cores: 4, breakerRatingA: 1600, breakerIcuKa: 50, loadType: 'hvac' }],
  rmus: [{ name: 'RMU-1', config: 'RRTT' }, { name: 'RMU-2', config: 'RRT' }],
  mvSources: [{ id: 'MVS-1', name: 'Genset 1', kind: 'generator', kva: 2000, units: 3, nPlusOne: true, xdPct: 15 }],
  gridSources: [{ id: 'G1', name: 'Grid 1', kv: 11, faultMva: 250 }]
};

describe('MV side page: ribbon row tools', () => {
  let host: HTMLDivElement, root: Root;
  const status = vi.fn();
  let last: Project = base;
  let tools: MvSideRibbon | undefined;
  let published: (MvSideRibbon | undefined)[] = [];
  beforeEach(() => { status.mockReset(); last = base; tools = undefined; published = []; host = document.createElement('div'); document.body.appendChild(host); root = createRoot(host); });
  afterEach(() => { act(() => root.unmount()); document.body.innerHTML = ''; });

  function Harness() {
    const [project, setProject] = useState(base);
    const change = (p: Project) => { last = p; setProject(p); };
    return <MvSidePage project={project} onChange={change} onCreate={change} onStatus={status} onRmu={() => {}} onRibbon={(t) => { tools = t; published.push(t); }} />;
  }
  const tab = (name: string) => [...host.querySelectorAll<HTMLButtonElement>('[role="tab"]')].find((t) => t.textContent!.startsWith(name))!;
  const open = (name: string) => { act(() => root.render(<Harness />)); act(() => tab(name).click()); };
  /** Clicks into the first cell of the grid row that starts with this text (an input's value or a cell's text). */
  const pickRow = (text: string) => {
    const c = [...host.querySelectorAll<HTMLElement & { value?: string }>('[data-cell]')].find((x) => /:0$/.test(x.dataset.cell!) && (x.value ?? x.textContent ?? '').startsWith(text))!;
    act(() => { if (c.tagName === 'INPUT') c.focus(); else c.dispatchEvent(new MouseEvent('mousedown', { bubbles: true })); });
  };
  const dialog = () => document.querySelector('[role="dialog"], [role="alertdialog"]');
  const call = (f: () => void) => act(f);

  it('publishes the tab, and nothing once the page is gone', () => {
    open('Substations');
    expect(tools?.tab).toBe('subs');
    expect(tools?.add.label).toBe('Add substation');
    expect(tools?.add.menu?.map((m) => m.label)).toEqual(['Substation', 'Transformer', 'RMU', 'Loop']);
    act(() => tab('Transformers').click());
    expect(tools?.tab).toBe('tx');
    expect(tools?.add.label).toBe('Add transformer');
    act(() => tab('RMUs').click());
    expect(tools?.tab).toBe('rmus');
    expect(tools?.add.label).toBe('Add RMU');
    act(() => tab('Grid & generators').click());
    expect(tools?.tab).toBe('grid');
    expect(tools?.add.menu?.map((m) => m.label)).toEqual(['Grid source', 'Genset', 'PV', 'BESS', 'Wind', 'Loop', 'MV link']);
    act(() => root.unmount());
    expect(tools).toBeUndefined();
    root = createRoot(host);
  });

  it('RMUs: the active row is named; Edit opens Edit RMU, Delete asks, a fed RMU is blocked, Add adds', () => {
    open('RMUs');
    expect(tools?.row).toBeUndefined();
    pickRow('RMU-2'); // feeds nothing
    expect(tools?.row).toBe('RMU-2');
    expect(tools?.rowBlock).toBeUndefined();
    call(() => tools!.onEditRow());
    expect(dialog()!.textContent).toContain('Edit RMU: RMU-2');
    act(() => [...dialog()!.querySelectorAll('button')].find((b) => b.textContent === 'Cancel')?.click());
    call(() => tools!.onDeleteRow());
    expect(dialog()!.textContent).toContain('Delete RMU-2?');
    act(() => [...dialog()!.querySelectorAll('button')].find((b) => b.textContent === 'Cancel')?.click());
    const before = last.rmus!.length;
    call(() => tools!.onAdd());
    expect(last.rmus!.length).toBe(before + 1);
  });

  it('Transformers: Edit opens Edit transformer, Delete asks to remove, Add inserts below the row', () => {
    open('Transformers');
    pickRow('TX-1');
    expect(tools?.row).toBe('TX-1 · MDB-1');
    call(() => tools!.onEditRow());
    expect(dialog()!.textContent).toContain('Edit transformer');
    act(() => [...dialog()!.querySelectorAll('button')].find((b) => b.textContent === 'Cancel')?.click());
    call(() => tools!.onDeleteRow());
    expect(dialog()!.textContent).toContain('Remove');
    act(() => [...dialog()!.querySelectorAll('button')].find((b) => b.textContent === 'Cancel')?.click());
    const before = last.boards.length;
    call(() => tools!.onAdd());
    expect(last.boards.length).toBe(before + 1);
  });

  it('Substations: Edit opens Edit substation, Delete asks to remove the transformer, the list adds a loop', () => {
    open('Substations');
    pickRow('SS-1');
    expect(tools?.row).toMatch(/MDB-1/);
    call(() => tools!.onEditRow());
    expect(dialog()!.textContent).toContain('Edit substation: SS-1');
    act(() => [...dialog()!.querySelectorAll('button')].find((b) => b.textContent === 'Cancel')?.click());
    call(() => tools!.onDeleteRow());
    expect(dialog()!.textContent).toContain('Remove');
    act(() => [...dialog()!.querySelectorAll('button')].find((b) => b.textContent === 'Cancel')?.click());
    call(() => tools!.onAdd('loop'));
    expect(last.mvLoops?.length).toBe(1);
    status.mockClear();
    call(() => tools!.onAdd('transformer')); // the same as the Transformer chip: it says what it did
    expect(status).toHaveBeenCalledTimes(1);
  });

  it('Grid & generators: a generator row edits and deletes; grid source and loop rows delete but edit in their cells', () => {
    open('Grid & generators');
    expect(tools?.row).toBeUndefined();
    pickRow('Grid');
    expect(tools?.row).toBe('Grid 1');
    expect(tools?.editBlock).toBe('Edit this row in its cells');
    pickRow('Genset');
    expect(tools?.row).toBe('Genset 1');
    expect(tools?.editBlock).toBeUndefined();
    call(() => tools!.onEditRow());
    expect(dialog()!.textContent).toContain('Edit generator: Genset 1');
    act(() => [...dialog()!.querySelectorAll('button')].find((b) => b.textContent === 'Cancel')?.click());
    call(() => tools!.onDeleteRow());
    expect(dialog()!.textContent).toContain('Delete Genset 1?');
    act(() => [...dialog()!.querySelectorAll('button')].find((b) => b.textContent === 'Cancel')?.click());
    pickRow('Grid');
    call(() => tools!.onDeleteRow());
    expect(last.gridSources ?? []).toHaveLength(0);
    call(() => tools!.onAdd('pv'));
    expect(last.mvSources!.some((s) => s.kind === 'pv')).toBe(true);
    call(() => tools!.onAdd('loop'));
    expect(last.mvLoops?.length).toBe(1);
  });
});
