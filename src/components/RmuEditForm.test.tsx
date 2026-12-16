// @vitest-environment jsdom
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import RmuEditForm from './RmuEditForm';
import SystemDiagram from './SystemDiagram';
import { evaluateProject } from '../calc/electrical';
import { sampleProject } from '../data/sampleProject';
import type { Board, Project, Rmu } from '../types';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let root: Root, host: HTMLDivElement;
beforeEach(() => { host = document.createElement('div'); document.body.appendChild(host); root = createRoot(host); });
afterEach(() => { act(() => root.unmount()); document.body.innerHTML = ''; });

const tx = (id: string, extra: Partial<Board> = {}): Board => ({
  id, name: id, kind: 'MDB', sourceKva: 1000, sourceImpedancePct: 6, ratedCurrentA: 1600, ...extra
});

const fieldByLabel = <T extends HTMLElement>(text: string): T | null => {
  const lbl = [...document.querySelectorAll('label')].find((l) => l.firstChild?.textContent?.trim() === text);
  return (lbl?.querySelector('input, select') as T | null) ?? null;
};

const setVal = (el: HTMLInputElement | HTMLSelectElement, value: string) => {
  const proto = el instanceof HTMLSelectElement ? HTMLSelectElement.prototype : HTMLInputElement.prototype;
  const set = Object.getOwnPropertyDescriptor(proto, 'value')?.set;
  set?.call(el, value);
  el.dispatchEvent(new Event(el instanceof HTMLSelectElement ? 'change' : 'input', { bubbles: true }));
};

describe('RmuEditForm', () => {
  const base: Project = {
    ...sampleProject,
    boards: [tx('MDB-1', { rmu: 'RMU-1', substation: 'SS-1' }), tx('MDB-2', { rmu: 'RMU-1', substation: 'SS-1' })],
    feeders: [],
    rmus: [{ name: 'RMU-1', config: 'RRTT' }],
    mvLoops: [{ id: 'LOOP-1', name: 'Loop 1' }]
  };

  it('disables configs with too few tee-offs, toggles fuseA and normallyOpen, and submits edited values', () => {
    const saved: Rmu[] = [];
    act(() => root.render(<RmuEditForm project={base} rmuName="RMU-1" onSave={(d) => { saved.push(d); return undefined; }} onClose={() => {}} />));

    const cfg = fieldByLabel<HTMLSelectElement>('Configuration')!;
    const opts = [...cfg.options];
    expect(opts.find((o) => o.value === 'RRT')?.disabled).toBe(true);
    expect(opts.find((o) => o.value === 'RRTT')?.disabled).toBe(false);
    expect(opts.find((o) => o.value === 'RRTTT')?.disabled).toBe(false);

    // Loop is shown because mvLoops is non-empty; Fuse rating only when tOff === 'fuse'.
    expect(fieldByLabel<HTMLSelectElement>('Loop')).not.toBeNull();
    expect(fieldByLabel<HTMLInputElement>('Fuse rating (A)')).toBeNull();

    act(() => {
      setVal(fieldByLabel<HTMLInputElement>('Name')!, 'RMU-MAIN');
      setVal(fieldByLabel<HTMLSelectElement>('Rated voltage (kV)')!, '12');
      setVal(fieldByLabel<HTMLInputElement>('Rated current (A)')!, '630');
      setVal(fieldByLabel<HTMLInputElement>('Short-time rating Ik (kA)')!, '21');
      setVal(fieldByLabel<HTMLSelectElement>('Short-time duration (s)')!, '3');
      setVal(fieldByLabel<HTMLSelectElement>('Insulation')!, 'eco-gas');
      setVal(fieldByLabel<HTMLSelectElement>('Tee-off protection')!, 'fuse');
      setVal(fieldByLabel<HTMLSelectElement>('Owner')!, 'consumer');
      setVal(fieldByLabel<HTMLSelectElement>('Normally open')!, 'R2');
      setVal(fieldByLabel<HTMLSelectElement>('Loop')!, 'LOOP-1');
    });
    expect(fieldByLabel<HTMLInputElement>('Fuse rating (A)')).not.toBeNull();
    act(() => setVal(fieldByLabel<HTMLInputElement>('Fuse rating (A)')!, '100'));

    act(() => document.querySelector('form')!.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true })));
    expect(saved).toEqual([{
      name: 'RMU-MAIN',
      config: 'RRTT',
      substation: 'SS-1',
      loopId: 'LOOP-1',
      normallyOpen: 'R2',
      ratedKv: 12,
      ratedA: 630,
      ikKa: 21,
      ikDurationS: 3,
      insulation: 'eco-gas',
      tOff: 'fuse',
      fuseA: 100,
      owner: 'consumer'
    }]);
  });

  it('hides Loop when no loops exist, hides Normally open on RT, and validates positive numbers', () => {
    const single: Project = {
      ...base,
      boards: [tx('MDB-1', { rmu: 'RMU-1', substation: 'SS-1' })],
      rmus: [{ name: 'RMU-1', config: 'RRT' }],
      mvLoops: undefined
    };
    const onSave = vi.fn(() => undefined);
    act(() => root.render(<RmuEditForm project={single} rmuName="RMU-1" onSave={onSave} onClose={() => {}} />));

    expect(fieldByLabel<HTMLSelectElement>('Loop')).toBeNull();
    expect(fieldByLabel<HTMLSelectElement>('Normally open')).not.toBeNull();
    act(() => setVal(fieldByLabel<HTMLSelectElement>('Configuration')!, 'RT'));
    expect(fieldByLabel<HTMLSelectElement>('Normally open')).toBeNull();

    act(() => setVal(fieldByLabel<HTMLInputElement>('Rated current (A)')!, '0'));
    act(() => document.querySelector('form')!.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true })));
    expect(onSave).not.toHaveBeenCalled();
    expect(document.querySelector('[role="alert"]')?.textContent).toMatch(/Rated current/);
  });
});

describe('SystemDiagram: double-click and F2 on an RMU symbol', () => {
  it('calls onEditRmu on double-click and F2 on g.rmu', () => {
    const p: Project = {
      ...sampleProject,
      boards: sampleProject.boards.map((b) => (b.id === 'MDB-1' ? { ...b, rmu: 'RMU-1', substation: 'SS-1' } : b)),
      rmus: [{ name: 'RMU-1', config: 'RRT' }]
    };
    const onEditRmu = vi.fn();
    act(() => root.render(
      <SystemDiagram
        project={p}
        calcProject={p}
        results={evaluateProject(p)}
        selectedFeederId={null}
        selectedBoardId={null}
        onSelectFeeder={() => {}}
        onSelectBoard={() => {}}
        onEditRmu={onEditRmu}
        hideLegend
      />
    ));
    const rmu = host.querySelector<SVGGElement>('g.rmu[data-rmu="RMU-1"]')!;
    expect(rmu).not.toBeNull();
    expect(rmu.getAttribute('tabindex')).toBe('0');

    act(() => { rmu.dispatchEvent(new MouseEvent('dblclick', { bubbles: true })); });
    expect(onEditRmu).toHaveBeenCalledWith('RMU-1');

    onEditRmu.mockClear();
    act(() => { rmu.dispatchEvent(new KeyboardEvent('keydown', { key: 'F2', bubbles: true })); });
    expect(onEditRmu).toHaveBeenCalledWith('RMU-1');
  });
});
