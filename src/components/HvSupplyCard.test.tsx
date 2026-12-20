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

describe('HvSupplyCard: MV sources and grid Off / Coupler open', () => {
  const tables = () => [...document.querySelectorAll('table')];
  const mvTable = () => tables().find((t) => !t.querySelector('select[aria-label$="intake transformer"]') && t !== tables()[0])!;
  const addMvSelect = () => document.querySelector<HTMLSelectElement>('select[aria-label="Add MV source"]')!;
  const pickKind = (kind: string) => act(() => {
    const sel = addMvSelect();
    const set = Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, 'value')!.set!;
    set.call(sel, kind);
    sel.dispatchEvent(new Event('change', { bubbles: true }));
  });

  it('renders the MV sources table, Add adds a row, and Off tick sets grid off with island status', () => {
    const initial: Project = { ...base, gridSources: [{ id: 'GRID-1', name: 'Source 1', kv: 11, faultMva: 250 }] };
    act(() => root.render(<Harness initial={initial} />));

    // Grid table has Off and Coupler open columns after Feeder
    const gridHeaders = [...tables()[0].querySelectorAll('thead th')].map((t) => t.textContent);
    expect(gridHeaders.slice(11, 14)).toEqual(['Feeder', 'Off', 'Coupler open']);

    // MV sources table renders with expected headers and 0 rows initially
    const mvHeaders = [...mvTable().querySelectorAll('thead th')].map((t) => t.textContent);
    expect(mvHeaders).toContain('Name');
    expect(mvHeaders).toContain('Kind');
    expect(mvHeaders).toContain('Grid-forming');
    expect(mvTable().querySelectorAll('tbody tr')).toHaveLength(0);

    // Adding a PV source adds a row with default kVA and shows generation summary
    pickKind('pv');
    expect(last.mvSources).toHaveLength(1);
    expect(last.mvSources![0]).toMatchObject({ id: 'MVS-1', name: 'PV 1', kind: 'pv', kva: 1000 });
    expect(mvTable().querySelectorAll('tbody tr')).toHaveLength(1);
    expect(host.textContent).toContain('Generation 1,000 kVA · firm (N−1) 1,000 kVA');

    // Ticking grid Off sets gridSources[0].off and reports island not formed (unticked PV alone)
    const gridChecks = [...tables()[0].querySelectorAll<HTMLInputElement>('tbody tr input[type="checkbox"]')];
    expect(gridChecks).toHaveLength(2);
    act(() => gridChecks[0].click());
    expect(last.gridSources![0].off).toBe(true);
    expect(host.textContent).toContain('Island not formed: no genset, battery or grid-forming PV/wind in service.');

    // Ticking Grid-forming on the PV row holds the island
    const mvChecks = [...mvTable().querySelectorAll<HTMLInputElement>('tbody tr input[type="checkbox"]')];
    // For PV: N+1 is '—', so checkboxes are [Grid-forming, Off]
    expect(mvChecks).toHaveLength(2);
    act(() => mvChecks[0].click());
    expect(last.mvSources![0].gridForming).toBe(true);
    expect(host.textContent).toContain('Island held by: PV 1');

    // Ticking Coupler open sets gridSources[0].couplerOpen
    act(() => gridChecks[1].click());
    expect(last.gridSources![0].couplerOpen).toBe(true);

    // Removing the MV source removes the row and drops mvSources
    const removeMvBtn = mvTable().querySelector<HTMLButtonElement>('tbody tr button')!;
    act(() => removeMvBtn.click());
    expect(last.mvSources).toBeUndefined();
    expect(mvTable().querySelectorAll('tbody tr')).toHaveLength(0);
  });
});

describe('HvSupplyCard: intake transformer', () => {
  const pick = (label: string, value: string) => act(() => {
    const el = document.querySelector<HTMLSelectElement>(`select[aria-label="${label}"]`)!;
    el.value = value;
    el.dispatchEvent(new Event('change', { bubbles: true }));
  });
  it('adds an HV/MV transformer with typical values, changes its size and removes it', () => {
    act(() => root.render(<Harness initial={base} />));
    act(() => addButton().click());
    pick('GRID-1 intake transformer', 'hv-mv');
    const t = last.gridSources![0].intakeTx!;
    expect(t).toMatchObject({ role: 'hv-mv', hvKv: 132 });
    expect(t.kva).toBeGreaterThan(0);
    pick('GRID-1 intake kVA', '40000');
    expect(last.gridSources![0].intakeTx).toMatchObject({ kva: 40000, zPct: 10 });
    pick('GRID-1 intake transformer', 'mv-mv');
    expect(last.gridSources![0].intakeTx).toMatchObject({ role: 'mv-mv', kva: 40000 });
    pick('GRID-1 intake transformer', '');
    expect(last.gridSources![0].intakeTx).toBeUndefined();
  });
});

describe('HvSupplyCard: MV generation checks', () => {
  it('renders N−1 capacity, generation share, reverse power and island checks under MV sources', () => {
    const initial: Project = {
      ...base,
      gridSources: [{ id: 'GRID-1', name: '11 kV Grid', kv: 11, faultMva: 250, off: true }],
      rmus: [{ name: 'RMU-1', config: 'RRT', sourceId: 'GRID-1' }],
      boards: [{ id: 'MDB-1', name: 'MDB-1', kind: 'MDB', rmu: 'RMU-1', sourceKva: 2500, sourceImpedancePct: 6 }],
      feeders: [{
        id: 'F-1', boardId: 'MDB-1', name: 'Load', loadKw: 1600, demandFactor: 1, powerFactor: 0.8,
        lengthM: 25, cableCsaMm2: 240, cores: 4, breakerRatingA: 400, breakerIcuKa: 50
      }],
      mvSources: [
        { id: 'DG-1', name: 'Sync Panel', kind: 'generator', kva: 2000, units: 3, nPlusOne: true, xdPct: 15 },
        { id: 'PV-1', name: 'Solar PV', kind: 'pv', kva: 5000 }
      ]
    };
    act(() => root.render(<Harness initial={initial} />));
    expect(host.textContent).toContain('N−1 capacity');
    expect(host.textContent).toContain('Firm 4,000 kVA (largest set out) against 2,000 kVA demand');
    expect(host.textContent).toContain('Generation share');
    expect(host.textContent).toContain('250.0 %');
    expect(host.textContent).toContain('Reverse power');
    expect(host.textContent).toContain('Island generation exceeds demand by 9,000 kVA: sources must curtail');
    expect(host.textContent).toContain('Island held by Sync Panel');
  });

  it('shows kWh only with a battery, Min load % only with a genset, and Export limit / switchgear only when a grid has MV sources', () => {
    const tables = () => [...document.querySelectorAll('table')];
    const mvTable = () => tables().find((t) => [...t.querySelectorAll('thead th')].some((h) => h.textContent === 'kVA per set'))!;
    const blur = (el: HTMLInputElement, v: string) => act(() => { el.value = v; el.dispatchEvent(new FocusEvent('focusout', { bubbles: true })); });

    // No MV sources: none of the conditional columns appear
    const noMv: Project = { ...base, gridSources: [{ id: 'GRID-1', name: '11 kV Grid', kv: 11, faultMva: 250 }] };
    act(() => root.render(<Harness key="no-mv" initial={noMv} />));
    expect([...tables()[0].querySelectorAll('thead th')].map((h) => h.textContent)).not.toContain('Export limit (kVA)');
    expect([...tables()[0].querySelectorAll('thead th')].map((h) => h.textContent)).not.toContain('MV switchgear kA / s');
    expect([...mvTable().querySelectorAll('thead th')].map((h) => h.textContent)).not.toContain('kWh');
    expect([...mvTable().querySelectorAll('thead th')].map((h) => h.textContent)).not.toContain('Min load %');

    // Genset only: Min load % shown (placeholder 30), kWh hidden; Export limit & switchgear shown on grid row
    const genOnly: Project = {
      ...noMv,
      mvSources: [{ id: 'DG-1', name: 'DG 1', kind: 'generator', kva: 2000 }]
    };
    act(() => root.render(<Harness key="gen-only" initial={genOnly} />));
    expect([...tables()[0].querySelectorAll('thead th')].map((h) => h.textContent)).toContain('Export limit (kVA)');
    expect([...tables()[0].querySelectorAll('thead th')].map((h) => h.textContent)).toContain('MV switchgear kA / s');
    const genHeaders = [...mvTable().querySelectorAll('thead th')].map((h) => h.textContent);
    expect(genHeaders).toContain('Min load %');
    expect(genHeaders).not.toContain('kWh');
    const minLoadIn = document.querySelector<HTMLInputElement>('input[aria-label="DG 1 min load %"]')!;
    expect(minLoadIn.placeholder).toBe('30');
    blur(minLoadIn, '35');
    expect(last.mvSources![0].minLoadPct).toBe(35);

    const expIn = document.querySelector<HTMLInputElement>('input[aria-label="11 kV Grid export limit (kVA)"]')!;
    blur(expIn, '4000');
    expect(last.gridSources![0].exportLimitKva).toBe(4000);
    const swbKaIn = document.querySelector<HTMLInputElement>('input[aria-label="11 kV Grid MV switchgear kA"]')!;
    blur(swbKaIn, '25');
    expect(last.gridSources![0].mvSwbKa).toBe(25);

    // Battery + genset: both kWh and Min load % columns appear; kWh input only on battery row, Min load % input only on genset row
    const mixed: Project = {
      ...noMv,
      mvSources: [
        { id: 'DG-1', name: 'DG 1', kind: 'generator', kva: 2000 },
        { id: 'B-1', name: 'BESS 1', kind: 'battery', kva: 1000 }
      ]
    };
    act(() => root.render(<Harness key="mixed" initial={mixed} />));
    const mixHeaders = [...mvTable().querySelectorAll('thead th')].map((h) => h.textContent);
    expect(mixHeaders).toContain('kWh');
    expect(mixHeaders).toContain('Min load %');
    expect(document.querySelector('input[aria-label="DG 1 kWh"]')).toBeNull();
    expect(document.querySelector('input[aria-label="BESS 1 min load %"]')).toBeNull();
    const kwhIn = document.querySelector<HTMLInputElement>('input[aria-label="BESS 1 kWh"]')!;
    blur(kwhIn, '2000');
    expect(last.mvSources![1].kwh).toBe(2000);
  });
});

describe('HvSupplyCard: MV relay grading inputs and checks table', () => {
  const tables = () => [...document.querySelectorAll('table')];
  const rmuTable = () => tables().find((t) => [...t.querySelectorAll('thead th')].some((h) => h.textContent === 'RMU'))!;
  const pick = (el: HTMLSelectElement, v: string) => act(() => {
    Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, 'value')!.set!.call(el, v);
    el.dispatchEvent(new Event('change', { bubbles: true }));
  });
  const blur = (el: HTMLInputElement, v: string) => act(() => { el.value = v; el.dispatchEvent(new FocusEvent('focusout', { bubbles: true })); });

  it('shows relay columns only with a VCB RMU, fuse points only with a fuse RMU, and renders the grading checks table', () => {
    const fuseInitial: Project = {
      ...base,
      voltageV: 415,
      gridSources: [{ id: 'GRID-1', name: 'GRID-1', kv: 11, faultMva: 250 }],
      rmus: [{ name: 'RMU-1', config: 'RRT', sourceId: 'GRID-1', tOff: 'fuse', fuseA: 100 }],
      boards: [{
        id: 'MDB-1',
        name: 'MDB-1',
        kind: 'MDB',
        rmu: 'RMU-1',
        sourceKva: 1000,
        sourceImpedancePct: 5,
        ratedCurrentA: 1600,
        incomerDevice: 'ACB',
        incomerBreaker: { icuKa: 50, isdMultiple: 6, tsdS: 0.1, iiMultiple: 'off' }
      }],
      feeders: []
    };

    // With fuse RMU: fuse columns visible, relay columns absent, grading table rendered with G6
    act(() => root.render(<Harness key="fuse" initial={fuseInitial} />));
    const fuseHeaders = [...rmuTable().querySelectorAll('thead th')].map((h) => h.textContent);
    expect(fuseHeaders).toContain('Fuse A');
    expect(fuseHeaders).toContain('Fuse points (A : s)');
    expect(fuseHeaders).not.toContain('CT ratio');
    expect(fuseHeaders).not.toContain('Curve');
    expect(host.textContent).toContain('RMU-1 → MDB-1');
    expect(host.textContent).toContain('G6 Fuse rating');

    // Switch tee-off to VCB: relay columns appear, fuse columns hide, and relay edits populate grading checks
    pick(document.querySelector<HTMLSelectElement>('select[aria-label="RMU-1 tee-off"]')!, 'vcb');
    const vcbHeaders = [...rmuTable().querySelectorAll('thead th')].map((h) => h.textContent);
    expect(vcbHeaders).toContain('CT ratio');
    expect(vcbHeaders).toContain('Curve');
    expect(vcbHeaders).toContain('I> A');
    expect(vcbHeaders).toContain('TMS');
    expect(vcbHeaders).not.toContain('Fuse points (A : s)');

    pick(document.querySelector<HTMLSelectElement>('select[aria-label="RMU-1 curve"]')!, 'SI');
    blur(document.querySelector<HTMLInputElement>('input[aria-label="RMU-1 I> A"]')!, '70');
    blur(document.querySelector<HTMLInputElement>('input[aria-label="RMU-1 TMS"]')!, '0.2');
    expect(last.rmus![0].relay).toMatchObject({ curve: 'SI', pickupA: 70, tms: 0.2 });
    expect(host.textContent).toContain('RMU-1 → MDB-1');
    expect(host.textContent).toContain('G1 Transformer inrush');
    expect(host.textContent).toContain('630 A (12 × FLC): 0.62 s (> 0.1 s)');
    expect(host.textContent).toContain('G3 MV against LV breaker');

    // Incomer relay inputs are hidden without MV sources
    expect(document.querySelector('input[aria-label="GRID-1 incomer CT ratio"]')).toBeNull();
  });
});

describe('HvSupplyCard: Suggest settings', () => {
  const vcb: Project = {
    ...base,
    voltageV: 415,
    gridSources: [{ id: 'GRID-1', name: 'GRID-1', kv: 11, faultMva: 250 }],
    rmus: [{ name: 'RMU-1', config: 'RRT', sourceId: 'GRID-1', tOff: 'vcb', relay: { curve: 'SI', pickupA: 70, tms: 0.05 } }],
    boards: [{
      id: 'MDB-1', name: 'MDB-1', kind: 'MDB', rmu: 'RMU-1', sourceKva: 1000, sourceImpedancePct: 5, ratedCurrentA: 1600,
      incomerDevice: 'ACB', incomerBreaker: { icuKa: 50, isdMultiple: 6, tsdS: 0.1, iiMultiple: 'off' }
    }],
    feeders: []
  };
  const suggestBtn = () => [...document.querySelectorAll('button')].find((b) => b.textContent === 'Suggest settings…');
  const flush = () => act(async () => { await Promise.resolve(); });
  afterEach(() => { delete (window as { confirm?: unknown }).confirm; });

  it('shows the button only with a relay tee-off', () => {
    const fuse: Project = { ...vcb, rmus: [{ name: 'RMU-1', config: 'RRT', sourceId: 'GRID-1', tOff: 'fuse', fuseA: 100 }] };
    act(() => root.render(<Harness key="fuse" initial={fuse} />));
    expect(host.textContent).toContain('RMU-1 → MDB-1');
    expect(suggestBtn()).toBeUndefined();
    act(() => root.render(<Harness key="vcb" initial={vcb} />));
    expect(suggestBtn()).toBeDefined();
  });

  it('Cancel changes nothing; Apply writes the proposed values in one change', async () => {
    last = undefined as unknown as Project;
    let calls = 0;
    act(() => root.render(<HvSupplyCard project={vcb} onChange={(x) => { calls++; last = x; }} />));
    window.confirm = () => false;
    await act(async () => { suggestBtn()!.click(); await Promise.resolve(); });
    await flush();
    expect(calls).toBe(0);
    window.confirm = () => true;
    await act(async () => { suggestBtn()!.click(); await Promise.resolve(); });
    await flush();
    expect(calls).toBe(1);
    expect(last.rmus![0].relay!.tms).toBeGreaterThan(0.05);
    expect(last.rmus![0].relay).toMatchObject({ curve: 'SI', pickupA: 70 });
  });
});

describe('HvSupplyCard: the details left under the Grid & generators grids', () => {
  const withSources: Project = {
    ...base,
    gridSources: [{ id: 'GRID-1', name: 'Source 1', kv: 11, faultMva: 250 }, { id: 'GRID-2', name: 'Source 2', kv: 11, faultMva: 200 }],
    mvSources: [
      { id: 'MVS-1', name: 'Genset 1', kind: 'generator', kva: 2000 }, { id: 'MVS-2', name: 'PV 1', kind: 'pv', kva: 1000 }, { id: 'MVS-3', name: 'BESS 1', kind: 'battery', kva: 1000 }
    ]
  };
  function Part({ part, initial }: { part: 'grid-details' | 'source-details'; initial: Project }) {
    const [p, setP] = useState(initial);
    return <HvSupplyCard project={p} part={part} onChange={(x) => { last = x; setP(x); }} />;
  }
  const change = (el: HTMLSelectElement | HTMLInputElement, v: string) => act(() => {
    const proto = el instanceof HTMLSelectElement ? HTMLSelectElement.prototype : HTMLInputElement.prototype;
    Object.getOwnPropertyDescriptor(proto, 'value')!.set!.call(el, v);
    el.dispatchEvent(new Event(el instanceof HTMLSelectElement ? 'change' : 'focusout', { bubbles: true }));
  });

  it('grid details keep the sources and intake tables but not the loops table or the add buttons', () => {
    act(() => root.render(<Part part="grid-details" initial={withSources} />));
    expect(document.querySelector('h4')!.textContent).toBe('Grid supply details');
    expect(document.querySelectorAll('table')).toHaveLength(2);
    expect(document.querySelector('tr.mv-groups')!.textContent).toContain('Maximum fault level');
    const texts = [...document.querySelectorAll('button')].map((b) => b.textContent);
    expect(texts).not.toContain('Add loop');
    expect(texts).not.toContain('Add grid source');
    expect(texts).toContain('Remove');
  });

  it('source details edit the grid link, grid-forming, kWh and minimum load, and keep the checks', () => {
    act(() => root.render(<Part part="source-details" initial={withSources} />));
    expect(document.querySelector('h4')!.textContent).toBe('MV source details and checks');
    expect(document.querySelector('select[aria-label="Add MV source"]')).toBeNull();
    change(document.querySelector<HTMLSelectElement>('select[aria-label="PV 1 grid source"]')!, 'GRID-2');
    expect(last.mvSources![1].gridSourceId).toBe('GRID-2');
    act(() => document.querySelector<HTMLInputElement>('input[aria-label="PV 1 grid-forming"]')!.click());
    expect(last.mvSources![1].gridForming).toBe(true);
    const kwh = document.querySelector<HTMLInputElement>('input[aria-label="BESS 1 kWh"]')!;
    change(kwh, '2000');
    expect(last.mvSources![2].kwh).toBe(2000);
    change(document.querySelector<HTMLInputElement>('input[aria-label="Genset 1 min load %"]')!, '40');
    expect(last.mvSources![0].minLoadPct).toBe(40);
    expect(document.body.textContent).toContain('Generation 4,000 kVA');
    expect(document.querySelectorAll('thead th')[0].textContent).not.toBe('Kind');
  });
});
