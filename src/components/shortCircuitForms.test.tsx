// @vitest-environment jsdom
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import BoardFields from './BoardFields';
import BoardEditForm from './BoardEditForm';
import FeederForm from './FeederForm';
import HvSupplyCard from './HvSupplyCard';
import BoardPanel from './BoardPanel';
import { applyStartLevel } from '../model/startLevel';
import { newProject, type Board, type Feeder, type Project } from '../types';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let root: Root, host: HTMLDivElement;
beforeEach(() => { host = document.createElement('div'); document.body.appendChild(host); root = createRoot(host); });
afterEach(() => { act(() => root.unmount()); document.body.innerHTML = ''; });
const text = () => host.textContent ?? '';
const noop = () => undefined;

const board: Board = { id: 'MDB-1', name: 'Main', kind: 'MDB', sourceKva: 1000, sourceImpedancePct: 5, ratedCurrentA: 1600, standby: { kva: 400, parallel: true }, ipRating: 'IP42', manufacturer: 'M' };
const HIDDEN_BOARD = ['Rated current (A)', 'Existing installation', 'Busbar material', 'Busbar Icw', 'IP rating', 'Incomer device', 'Incomer CT ratio', 'Incomer relays', 'Surge protection', 'ATS rating', 'Changeover', 'Manufacturer', 'Room / place'];

describe('BoardFields', () => {
  const render = (scOnly: boolean) => act(() => root.render(<BoardFields board={board} onChange={noop} section="general" scOnly={scOnly} />));
  it('a short circuit project asks the name, type and generator only', () => {
    render(true);
    for (const t of ['Name', 'Type', 'Standby generator (kVA)', 'X″d (%)', 'X′d (%)', 'Runs in parallel with the supply']) expect(text(), t).toContain(t);
    for (const t of HIDDEN_BOARD) expect(text(), t).not.toContain(t);
    expect(text()).not.toContain('On the SLD');
  });
  it('a full project shows all of them, as before', () => {
    render(false);
    for (const t of [...HIDDEN_BOARD, 'On the SLD']) expect(text(), t).toContain(t);
  });
});

describe('BoardEditForm', () => {
  const tabs = () => [...host.querySelectorAll('[role=tab]')].map((t) => t.textContent);
  it('drops the tabs that hold only hidden fields in a short circuit project', () => {
    const sc: Project = { ...applyStartLevel(newProject('SC'), { level: 'shortCircuit' }) };
    act(() => root.render(<BoardEditForm project={sc} board={sc.boards[0]} onSave={noop} onClose={noop} />));
    expect(tabs()).toEqual(['General', 'Incomer & protection', 'Supply']);
    const full = newProject('F');
    act(() => root.render(<BoardEditForm project={full} board={full.boards[0]} onSave={noop} onClose={noop} />));
    expect(tabs()).toEqual(['General', 'Incomer & protection', 'On the SLD', 'Location & make', 'Supply']);
  });
});

describe('FeederForm', () => {
  const cableFeeder: Feeder = { id: 'INC-1', boardId: 'MDB-1', name: 'To SMDB', feedsBoardId: 'SMDB-1', loadKw: 0, demandFactor: 1, powerFactor: 0.9, lengthM: 50, cableCsaMm2: 240, cores: 4, breakerRatingA: 400, breakerIcuKa: 36 };
  const tabs = () => [...host.querySelectorAll('[role=tab]')].map((t) => t.textContent);
  const go = (label: string) => act(() => [...host.querySelectorAll<HTMLElement>('[role=tab]')].find((t) => t.textContent === label)!.click());
  it('a short circuit project asks the cable only', () => {
    const sc = applyStartLevel(newProject('SC'), { level: 'shortCircuit' });
    act(() => root.render(<FeederForm project={sc} boardId="MDB-1" initial={cableFeeder} onSave={noop} onClose={noop} />));
    expect(tabs()).toEqual(['General & load', 'Cable']);
    for (const t of ['Load type', 'Connected load', 'Demand factor', 'Power factor', 'Existing', 'Essential load', 'design', 'ΔV']) expect(text(), t).not.toContain(t);
    go('Cable');
    for (const t of ['Cable length (m)', 'Cores', 'Cable size (mm²)', 'Runs in parallel', 'Cable type']) expect(text(), t).toContain(t);
    for (const t of ['Installation', 'Protective conductor', 'Suggest cable size']) expect(text(), t).not.toContain(t);
  });
  it('a motor keeps its kW and starter', () => {
    const sc = applyStartLevel(newProject('SC'), { level: 'shortCircuit' });
    act(() => root.render(<FeederForm project={sc} boardId="MDB-1" initial={{ ...cableFeeder, id: 'M1', feedsBoardId: undefined, loadType: 'motor', loadKw: 45 }} onSave={noop} onClose={noop} />));
    expect(text()).toContain('Connected load (kW)');
    expect(text()).toContain('Motor starter');
    expect(text()).not.toContain('Power factor');
  });
  it('a full project shows every tab and field, as before', () => {
    const full = newProject('F');
    act(() => root.render(<FeederForm project={full} boardId="MDB-1" initial={cableFeeder} onSave={noop} onClose={noop} />));
    expect(tabs()).toEqual(['General & load', 'Cable', 'Protection', 'Metering']);
    for (const t of ['Load type', 'Connected load', 'Demand factor', 'Power factor', 'Existing', 'Essential load', 'design', 'ΔV']) expect(text(), t).toContain(t);
    go('Cable');
    for (const t of ['Installation', 'Protective conductor', 'Suggest cable size']) expect(text(), t).toContain(t);
  });
});

describe('HvSupplyCard', () => {
  const headers = () => [...host.querySelectorAll('thead th')].map((t) => t.textContent);
  it('a short circuit source shows the voltage, fault level and X/R; no operator, duration, substation or feeder', () => {
    const sc = applyStartLevel(newProject('SC'), { level: 'shortCircuit' });
    act(() => root.render(<HvSupplyCard project={sc} onChange={noop} />));
    expect(headers()).toEqual(['Grid source', 'kV', 'Fault MVA', 'or kA', 'X/R', 'Ik″ kA', '']);
  });
  it('a full project keeps every column', () => {
    const full = applyStartLevel({ ...newProject('F') }, { level: 'ring' });
    act(() => root.render(<HvSupplyCard project={full} onChange={noop} />));
    expect(headers().slice(0, 10)).toEqual(['Grid source', 'Operator', 'kV', 'Fault MVA', 'or kA', 'Duration s', 'X/R', 'Ik″ kA', 'Primary substation', 'Feeder']);
  });
});

describe('BoardPanel', () => {
  const tabs = () => [...host.querySelectorAll('[role=tab]')].map((t) => t.textContent);
  it('a short circuit project has no Location tab and no Loading summary', () => {
    const sc = applyStartLevel(newProject('SC'), { level: 'shortCircuit' });
    act(() => root.render(<BoardPanel project={sc} board={sc.boards[0]} results={[]} onChange={noop} onSelectFeeder={noop} />));
    expect(tabs()).toEqual(['General', 'Supply', 'Electrical', 'Protection']);
    expect(text()).not.toContain('Loading');
    expect(text()).not.toContain('Rated current (A)');
  });
  it('a full project keeps all five tabs and the Loading summary', () => {
    const full = newProject('F');
    act(() => root.render(<BoardPanel project={full} board={full.boards[0]} results={[]} onChange={noop} onSelectFeeder={noop} />));
    expect(tabs()).toEqual(['General', 'Supply', 'Electrical', 'Protection', 'Location']);
    expect(text()).toContain('Loading');
    expect(text()).toContain('Rated current (A)');
  });
});
