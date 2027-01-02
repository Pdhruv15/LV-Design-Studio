// @vitest-environment jsdom
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import ProjectSettings from './ProjectSettings';
import { newProject } from '../types';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let root: Root;
beforeEach(() => { root = createRoot(document.body.appendChild(document.createElement('div'))); });
afterEach(() => { act(() => root.unmount()); document.body.innerHTML = ''; });

const openTab = (name: string) => act(() => { [...document.querySelectorAll<HTMLElement>('[role="tab"]')].find((b) => b.textContent === name)!.click(); });
const save = () => act(() => { [...document.querySelectorAll('button')].find((b) => b.textContent === 'Save settings')!.click(); });

describe('Project settings: six tabs', () => {
  const labels = () => [...document.querySelectorAll('.settings-body label')].map((l) => (l.querySelector('b') ?? l.firstChild)!.textContent!.trim());

  it('opens on General with the project name in focus', () => {
    act(() => root.render(<ProjectSettings project={newProject('Villa')} onSave={() => {}} onClose={() => {}} />));
    expect([...document.querySelectorAll('[role="tab"]')].map((b) => b.textContent)).toEqual(['General', 'Cables', 'Faults & motors', 'Sizing', 'Forms', 'Load schedule']);
    expect(document.querySelector('[role="tab"][aria-selected="true"]')!.textContent).toBe('General');
    expect((document.activeElement as HTMLInputElement).value).toBe('Villa');
  });

  it('keeps every setting, each on one tab', () => {
    act(() => root.render(<ProjectSettings project={newProject('Villa')} onSave={() => {}} onClose={() => {}} />));
    const all = ['General', 'Cables', 'Faults & motors', 'Sizing', 'Forms', 'Load schedule'].flatMap((name) => { openTab(name); return labels(); });
    expect(all).toEqual([
      'Project name', 'System voltage (V, phase-phase)', 'Frequency', 'Per-unit base power (MVA)', 'Auto-run calculations on every change',
      'Design ambient (°C)', 'Ground temperature (°C)', 'Soil resistivity (K·m/W)', 'Voltage drop limit (%)', 'Single-phase limit (A)', 'Conductor temperature for voltage drop', 'Cable data by type', 'Final design: require manufacturer cable data',
      'Earth fault trip margin (If ÷ Ia)', 'Motor dip limit, terminals (%)', 'Motor dip limit, busbar (%)', 'Grading margin, relays (s)', 'Grading margin, fuse / LV breaker (s)', 'Transformer inrush (× FLC)', 'Inrush time (s)', 'Include running motors in fault levels',
      'Power factor target', 'Future load growth (%)', 'Transformer max loading (%)', 'Generator max loading (%)', 'Transformer size list', "Use each panel's diversity factor for its incomer current",
      'Owner', 'Consultant', 'Consultant / contractor (footer)', 'Project number', 'Plot no.', 'Area', 'Tel', 'Fax', 'Planned completion date', 'Total built-up area (m²)', 'Demand factor for maximum demand',
      'Load schedule point columns', 'Lighting min wire (mm²)', 'Lighting ELCB (mA)', 'Power min wire (mm²)', 'Power ELCB (mA)'
    ]);
  });

  it('saves each tick box to its own setting, with edits kept across tabs', () => {
    const onSave = vi.fn();
    const project = { ...newProject('Villa'), cableDataByType: undefined, strictCableData: undefined, panelDiversityInIb: undefined, motorContribution: undefined, calc: undefined };
    act(() => root.render(<ProjectSettings project={project} onSave={onSave} onClose={() => {}} />));
    for (const name of ['General', 'Cables', 'Faults & motors', 'Sizing']) {
      openTab(name);
      document.querySelectorAll<HTMLInputElement>('.settings-tick input').forEach((box) => { if (!box.checked) act(() => box.click()); });
    }
    save();
    expect(onSave.mock.calls[0][0]).toMatchObject({ calc: { autoRun: true }, cableDataByType: true, strictCableData: true, motorContribution: true, panelDiversityInIb: true });
  });

  it('goes back to General when the project has no name', () => {
    const onSave = vi.fn();
    act(() => root.render(<ProjectSettings project={{ ...newProject('Villa'), name: '' }} onSave={onSave} onClose={() => {}} />));
    openTab('Cables');
    save();
    expect(onSave).not.toHaveBeenCalled();
    expect(document.querySelector('[role="tab"][aria-selected="true"]')!.textContent).toBe('General');
  });
});

describe('Project settings: project number', () => {
  it('shows the number, limits it to 40 characters and saves it with the project', () => {
    const onSave = vi.fn();
    act(() => root.render(<ProjectSettings project={{ ...newProject('Villa'), info: { projectNo: 'P1', owner: 'Client' } }} onSave={onSave} onClose={() => {}} />));
    act(() => { [...document.querySelectorAll('button')].find((b) => b.textContent?.startsWith('Forms'))!.click(); });
    const input = [...document.querySelectorAll('label')].find((l) => l.textContent?.startsWith('Project number'))!.querySelector('input')!;
    expect(input.value).toBe('P1');
    expect(input.maxLength).toBe(40);
    act(() => { Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(input, 'P2611'); input.dispatchEvent(new Event('input', { bubbles: true })); });
    act(() => { [...document.querySelectorAll('button')].find((b) => /^(Save|OK|Apply)/.test(b.textContent ?? ''))!.click(); });
    expect(onSave.mock.calls[0][0].info).toMatchObject({ projectNo: 'P2611', owner: 'Client' });
  });
});

describe('Project settings: motor starting limits', () => {
  const field = (text: string) => [...document.querySelectorAll('label')].find((l) => l.textContent?.startsWith(text))!.querySelector('input')!;
  const type = (input: HTMLInputElement, v: string) => act(() => { Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(input, v); input.dispatchEvent(new Event('input', { bubbles: true })); });

  it('sits on Faults & motors, shows the defaults as placeholders and saves what is typed; blank goes back to the default', () => {
    const onSave = vi.fn();
    act(() => root.render(<ProjectSettings project={newProject('Pump house')} onSave={onSave} onClose={() => {}} />));
    openTab('Faults & motors');
    expect(field('Motor dip limit, terminals').placeholder).toBe('15');
    expect(field('Motor dip limit, busbar').placeholder).toBe('10');
    type(field('Motor dip limit, terminals'), '12');
    type(field('Motor dip limit, busbar'), '6');
    act(() => { [...document.querySelectorAll('button')].find((b) => /^(Save|OK|Apply)/.test(b.textContent ?? ''))!.click(); });
    expect(onSave.mock.calls[0][0]).toMatchObject({ motorStartTerminalLimitPct: 12, motorStartBusbarLimitPct: 6 });
    type(field('Motor dip limit, busbar'), '');
    act(() => { [...document.querySelectorAll('button')].find((b) => /^(Save|OK|Apply)/.test(b.textContent ?? ''))!.click(); });
    expect(onSave.mock.calls[1][0].motorStartBusbarLimitPct).toBeUndefined();
  });
});

describe('Project settings: transformer size list', () => {
  it('shows the project list (DEWA by default) and saves the choice as the Tx & Gen list', () => {
    const onSave = vi.fn();
    act(() => root.render(<ProjectSettings project={newProject('Tower')} onSave={onSave} onClose={() => {}} />));
    act(() => { [...document.querySelectorAll('button')].find((b) => b.textContent?.startsWith('Sizing'))!.click(); });
    const sel = [...document.querySelectorAll('label')].find((l) => l.textContent?.startsWith('Transformer size list'))!.querySelector('select')!;
    expect(sel.value).toBe('dewa');
    act(() => { sel.value = 'market'; sel.dispatchEvent(new Event('change', { bubbles: true })); });
    act(() => { [...document.querySelectorAll('button')].find((b) => /^(Save|OK|Apply)/.test(b.textContent ?? ''))!.click(); });
    expect(onSave.mock.calls[0][0].txGen).toMatchObject({ sizeList: 'market' });
  });
});
