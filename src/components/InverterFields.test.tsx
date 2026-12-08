// @vitest-environment jsdom
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import FeederForm from './FeederForm';
import { FaultPointsTable } from './FaultPointsTable';
import { LOAD_PRESETS, itemKey } from '../model/sldEdit';
import { scStripItem } from '../model/shortCircuitMode';
import { sampleProject } from '../data/sampleProject';
import type { Feeder, Project } from '../types';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
let root: Root, host: HTMLDivElement;
beforeEach(() => { host = document.createElement('div'); document.body.appendChild(host); root = createRoot(host); });
afterEach(() => { act(() => root.unmount()); document.body.innerHTML = ''; });
const text = () => host.textContent ?? '';
const sc = (p: Project): Project => ({ ...p, purpose: 'shortCircuit' });
const gen = (over: Partial<Feeder> = {}): Feeder => ({ id: 'PV9', boardId: 'MDB-1', name: 'PV', loadType: 'pv', generation: true, loadKw: 50, demandFactor: 1, powerFactor: 1, lengthM: 30, cableCsaMm2: 35, cores: 4, breakerRatingA: 100, breakerIcuKa: 36, ...over });
const form = (f: Feeder, p: Project = sc(sampleProject)) => act(() => root.render(<FeederForm key={f.genKind ?? 'pv'} project={p} boardId="MDB-1" initial={f} onSave={vi.fn()} onClose={() => {}} />));

describe('generation circuit fields', () => {
  it('a PV circuit shows Kind, Inverter rating and Fault current; no battery or wind fields', () => {
    form(gen());
    for (const w of ['Kind', 'Inverter rating (kVA)', 'Fault current (× rated)']) expect(text()).toContain(w);
    for (const w of ['Surge', 'Grid-forming', 'X″d']) expect(text()).not.toContain(w);
  });
  it('a battery adds Surge, Surge time and Grid-forming; a wind turbine adds X″d', () => {
    form(gen({ genKind: 'battery' }));
    for (const w of ['Surge (× rated)', 'Surge time (s)', 'Grid-forming']) expect(text()).toContain(w);
    expect(text()).not.toContain('X″d');
    form(gen({ genKind: 'wind' }));
    expect(text()).toContain('X″d (%)');
    expect(text()).not.toContain('Grid-forming');
  });
  it('a circuit that is not generation shows none of them', () => {
    form(gen({ generation: undefined, loadType: 'general' }));
    expect(text()).not.toContain('Inverter rating');
  });
});

describe('the strip and presets', () => {
  it('the Battery preset is a generation circuit of kind battery, and PV and Battery are in the short circuit strip', () => {
    const b = LOAD_PRESETS.find((x) => x.id === 'battery')!;
    expect(b).toMatchObject({ label: 'Battery (BESS)', name: 'Battery inverter', loadType: 'pv', generation: true, genKind: 'battery' });
    expect(itemKey({ kind: 'load', preset: 'pv' })).toBe('load:pv');
    expect(scStripItem({ kind: 'load', preset: 'pv' })).toBe(true);
    expect(scStripItem({ kind: 'load', preset: 'battery' })).toBe(true);
    expect(scStripItem({ kind: 'load', preset: 'chiller' })).toBe(false);
  });
});

describe('the fault table note for an inverter-only island', () => {
  const p: Project = {
    ...sc(sampleProject), faultPoints: [{ id: 'F1', boardId: 'MDB-1' }],
    runningCases: [{ id: 'a', name: 'All', sources: ['MDB-1:supply', 'MDB-1:inv'] }, { id: 'i', name: 'Island', sources: ['MDB-1:inv'] }]
  };
  it('one line under the row when a case runs on inverters alone', () => {
    act(() => root.render(<FaultPointsTable project={p} selectedId={null} onSelect={() => {}} />));
    expect(text()).toContain('Inverter-only island: about k × Ir; protective devices may not disconnect in time. Use an electronic trip, an RCD, or a grid-forming battery with enough surge.');
  });
  it('no note when the supply always runs', () => {
    act(() => root.render(<FaultPointsTable project={{ ...p, runningCases: [p.runningCases![0]] }} selectedId={null} onSelect={() => {}} />));
    expect(text()).not.toContain('Inverter-only island');
  });
});
