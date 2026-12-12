// @vitest-environment jsdom
import { act, useState } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import HvSupplyCard from './HvSupplyCard';
import { sampleProject } from '../data/sampleProject';
import { BUILT_IN_REFERENCES, applyReference, supplyNameSuggestion } from '../model/designReference';
import type { Project } from '../types';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let root: Root, host: HTMLDivElement, last: Project;
beforeEach(() => { host = document.createElement('div'); document.body.appendChild(host); root = createRoot(host); });
afterEach(() => { act(() => root.unmount()); document.body.innerHTML = ''; });

const base: Project = { ...sampleProject, designReference: undefined, gridSources: undefined };
function Harness({ initial }: { initial: Project }) {
  const [p, setP] = useState(initial);
  return <HvSupplyCard project={p} onChange={(x) => { last = x; setP(x); }} />;
}
const addButton = () => [...document.querySelectorAll('button')].find((b) => b.textContent === 'Add grid source')!;
const operatorCell = () => document.querySelector<HTMLInputElement>('tbody tr td:nth-child(2) input')!;
const options = () => [...document.querySelectorAll('datalist#grid-operators option')].map((o) => o.getAttribute('value'));

describe('HvSupplyCard: operator', () => {
  it('a new grid source has no operator, and a typed one is stored on blur', () => {
    act(() => root.render(<Harness initial={base} />));
    act(() => addButton().click());
    expect(last.gridSources![0].operator).toBeUndefined();
    expect(operatorCell().value).toBe('');
    expect(operatorCell().placeholder).toBe('—');
    act(() => {
      operatorCell().value = 'Network A';
      operatorCell().dispatchEvent(new FocusEvent('focusout', { bubbles: true }));
    });
    expect(last.gridSources![0].operator).toBe('Network A');
    act(() => addButton().click());
    expect(options()).toEqual(['Network A']);
  });

  it('shows an existing operator as it is, and suggests the design reference authority', () => {
    const named = BUILT_IN_REFERENCES.map((r) => applyReference(base, r)).find((x) => supplyNameSuggestion(x))!;
    const p: Project = { ...named, gridSources: [{ id: 'GRID-1', name: 'GRID-1', operator: 'Private network', kv: 11 }] };
    act(() => root.render(<Harness initial={p} />));
    expect(operatorCell().value).toBe('Private network');
    expect(options()).toEqual([supplyNameSuggestion(named), 'Private network']);
  });
});

describe('HvSupplyCard: minimum fault level', () => {
  const cell = (n: number) => document.querySelector<HTMLInputElement>(`tbody tr td:nth-child(${n}) input`)!;
  const blur = (el: HTMLInputElement, v: string) => act(() => { el.value = v; el.dispatchEvent(new FocusEvent('focusout', { bubbles: true })); });
  it('has Min MVA / or kA after the fault level, stored on blur; a kA clears the MVA', () => {
    act(() => root.render(<Harness initial={{ ...base, gridSources: [{ id: 'G1', name: 'G1', kv: 11, faultMva: 500 }] }} />));
    expect([...document.querySelectorAll('thead th')].slice(3, 7).map((t) => t.textContent)).toEqual(['Fault MVA', 'or kA', 'Min MVA', 'or kA']);
    blur(cell(6), '250');
    expect(last.gridSources![0].faultMvaMin).toBe(250);
    blur(cell(7), '12');
    expect(last.gridSources![0]).toMatchObject({ faultKaMin: 12 });
    expect(last.gridSources![0].faultMvaMin).toBeUndefined();
  });
});

describe('HvSupplyCard: MV loops and RMU N/O', () => {
  const pick = (el: HTMLSelectElement, v: string) => act(() => {
    Object.getOwnPropertyDescriptor(Object.getPrototypeOf(el), 'value')!.set!.call(el, v);
    el.dispatchEvent(new Event('change', { bubbles: true }));
  });

  it('adds a loop, switches its feed type to MV source, assigns an RMU to it, and sets N/O in the RMU table', () => {
    const initial: Project = {
      ...base,
      mvSources: [{ id: 'PV-1', name: 'Solar Plant', kind: 'pv', kva: 3000 }],
      boards: [{ id: 'MDB-1', name: 'MDB-1', kind: 'MDB', sourceKva: 1000, sourceImpedancePct: 6, rmu: 'RMU-1' }],
      rmus: [{ name: 'RMU-1', config: 'RRT' }]
    };
    act(() => root.render(<Harness initial={initial} />));
    const addLoopBtn = [...document.querySelectorAll('button')].find((b) => b.textContent === 'Add loop')!;
    act(() => addLoopBtn.click());
    expect(last.mvLoops).toHaveLength(1);
    const loopId = last.mvLoops![0].id;

    pick(document.querySelector<HTMLSelectElement>(`select[aria-label="${loopId} feed type"]`)!, 'mv-source');
    pick(document.querySelector<HTMLSelectElement>(`select[aria-label="${loopId} source"]`)!, 'PV-1');
    expect(last.mvLoops![0]).toMatchObject({ feedKind: 'mv-source', mvSourceId: 'PV-1' });

    pick(document.querySelector<HTMLSelectElement>('select[aria-label="RMU-1 loop"]')!, loopId);
    pick(document.querySelector<HTMLSelectElement>('select[aria-label="RMU-1 normally open"]')!, 'R2');
    expect(last.rmus?.find((r) => r.name === 'RMU-1')).toMatchObject({ loopId, normallyOpen: 'R2' });
  });
});
