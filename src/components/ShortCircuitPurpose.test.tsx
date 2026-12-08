// @vitest-environment jsdom
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import BoardFields from './BoardFields';
import SupplyFields from './SupplyFields';
import FeederForm from './FeederForm';
import { sampleProject } from '../data/sampleProject';
import { newProject, type Board, type Project } from '../types';
import { applyStartLevel } from '../model/startLevel';
import { buildDashboard } from '../calc/dashboard';
import { runCalculations } from '../calc/runs';
import { boardSummary } from '../calc/summary';
import { PROJECT_CLASS } from '../model/changeClass';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let root: Root, host: HTMLDivElement;
beforeEach(() => { host = document.createElement('div'); document.body.appendChild(host); root = createRoot(host); });
afterEach(() => { act(() => root.unmount()); document.body.innerHTML = ''; });
const sc = (p: Project): Project => ({ ...p, purpose: 'shortCircuit', motorContribution: false });
const text = () => host.textContent ?? '';
const noop = () => {};

describe('Short circuit study purpose', () => {
  it('the start sets the purpose, a source, an RMU and one transformer board; other starts leave it unset', () => {
    const p = applyStartLevel(newProject('X'), { level: 'shortCircuit' });
    expect(p.purpose).toBe('shortCircuit');
    expect(p.gridSources).toHaveLength(1);
    expect(p.rmus).toHaveLength(1);
    expect(p.boards).toHaveLength(1);
    expect(p.feeders).toEqual([]);
    expect(applyStartLevel(newProject('X'), { level: 'ring' }).purpose).toBeUndefined();
    expect('purpose' in newProject('X')).toBe(false);
    expect(PROJECT_CLASS.purpose).toBe('admin');
  });

  it('the same project gives the same fault level in both purposes', () => {
    const full = sampleProject, short = sc(sampleProject);
    for (const b of full.boards) expect(boardSummary(short, b).faultKA).toBe(boardSummary(full, b).faultKA);
    const a = runCalculations(full), c = runCalculations(short);
    expect(c.results.map((r) => r.breakerFaultKA)).toEqual(a.results.map((r) => r.breakerFaultKA));
  });

  it('the to-do list keeps no lines for ratings, devices, loads or circuits', () => {
    const bad: Project = { ...sampleProject, info: {}, feeders: sampleProject.feeders.map((f) => (f.loadType === 'fire-pump' ? { ...f, cableType: 'XLPE/PVC/SWA' } : f)) };
    const full = buildDashboard(bad, runCalculations(bad)).todo;
    expect(full.some((x) => /fire-rated/.test(x.text))).toBe(true);
    expect(full.some((x) => /Submission forms/.test(x.text))).toBe(true);
    const short = buildDashboard(sc(bad), runCalculations(sc(bad))).todo;
    expect(short.some((x) => /fire-rated|Submission forms|circuit|Icu|busbar Icw|PF |Standby generator|loaded/.test(x.text))).toBe(false);
    expect(short.length).toBeLessThan(full.length);
  });

  it('the board form hides rating, devices, relays, enclosure and busbar fields', () => {
    const board = { id: 'MDB-1', name: 'MDB-1', standby: { kva: 800, parallel: true } } as Board;
    const show = (shortCircuit: boolean) => act(() => root.render(<BoardFields board={board} section="general" groups={['board', 'incomer', 'sld', 'location']} shortCircuit={shortCircuit} onChange={noop} />));
    show(false);
    for (const w of ['Rated current', 'Existing installation', 'Busbar Icw', 'IP rating', 'Incomer device', 'Incomer relays', 'Surge protection', 'ATS rating', 'Manufacturer']) expect(text()).toContain(w);
    show(true);
    for (const w of ['Rated current', 'Existing installation', 'Busbar', 'IP rating', 'Incomer device', 'Incomer relays', 'Incomer CT', 'Surge protection', 'ATS', 'Changeover', 'Diversity']) expect(text()).not.toContain(w);
    for (const w of ['Name', 'Type', 'Standby generator', 'X″d', 'X′d', 'Runs in parallel']) expect(text()).toContain(w);
  });

  it('the source form hides the device, allowed load, drop and earth loop rows but keeps the fault data and cable', () => {
    const board = { id: 'MDB-1', name: 'MDB-1', supply: { fedBy: 'source' } } as Board;
    const p = { ...newProject('X'), boards: [board] };
    act(() => root.render(<SupplyFields project={p} board={board} shortCircuit onChange={noop} />));
    for (const w of ['Upstream device', 'Allowed load', 'Drop already used', 'Earth loop', 'Protective conductor', 'Installation', 'Meter']) expect(text()).not.toContain(w);
    for (const w of ['Fault level Ik″', 'X/R', 'Minimum Ik', 'Incoming cable', 'Length (m)']) expect(text()).toContain(w);
    act(() => root.render(<SupplyFields project={p} board={board} onChange={noop} />));
    for (const w of ['Upstream device', 'Allowed load', 'Drop already used', 'Earth loop', 'Protective conductor', 'Installation']) expect(text()).toContain(w);
  });

  it('the feeder form shows only the cable (and a motor kW and starter), with no breaker, load or protection tabs', () => {
    const tabs = () => [...host.querySelectorAll('[role=tab]')].map((t) => t.textContent);
    act(() => root.render(<FeederForm project={sampleProject} boardId="MDB-1" onSave={vi.fn()} onClose={noop} />));
    expect(tabs()).toEqual(['General & load', 'Cable', 'Protection', 'Metering']);
    expect(text()).toContain('Demand factor');
    act(() => root.render(<FeederForm project={sc(sampleProject)} boardId="MDB-1" onSave={vi.fn()} onClose={noop} />));
    expect(tabs()).toEqual(['General & load', 'Cable']);
    for (const w of ['Demand factor', 'Power factor', 'Connected load', 'Generation source', 'Essential load', 'design', 'ΔV']) expect(text()).not.toContain(w);
    act(() => (host.querySelectorAll('[role=tab]')[1] as HTMLElement).click());
    for (const w of ['Cable length', 'Cores', 'Cable size', 'Runs in parallel', 'Cable type']) expect(text()).toContain(w);
    for (const w of ['Installation', 'Protective conductor', 'Suggest cable size']) expect(text()).not.toContain(w);
    act(() => root.render(<FeederForm key="motor" project={sc(sampleProject)} boardId="MDB-1" preset={{ loadType: 'motor' }} onSave={vi.fn()} onClose={noop} />));
    expect(text()).toContain('Connected load (kW)');
    expect(text()).toContain('Motor starter');
  });
});
