// @vitest-environment jsdom
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { MotorStartingTable, msRowCells } from './MotorStartingTable';
import { motorStartFigures } from '../calc/motorStarting';
import { sampleProject } from '../data/sampleProject';
import type { Project } from '../types';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let root: Root, host: HTMLDivElement;
beforeEach(() => { host = document.createElement('div'); document.body.appendChild(host); root = createRoot(host); });
afterEach(() => { act(() => root.unmount()); document.body.innerHTML = ''; });

const withGen: Project = { ...sampleProject, boards: sampleProject.boards.map((b) => (b.id === 'MDB-1' ? { ...b, standby: { kva: 500, parallel: false } } : b)) };
const mount = (p: Project, sel: string | null = null, onSelect = vi.fn()) => {
  const fig = motorStartFigures(p);
  act(() => root.render(<MotorStartingTable figures={fig} selectedFeederId={sel} onSelectFeeder={onSelect} />));
  return { fig, onSelect, rows: () => [...host.querySelectorAll<HTMLTableRowElement>('tbody tr')] };
};

describe('Motor starting table', () => {
  it('lists each motor on each source, the worst terminal dip first, as the figures give them', () => {
    const { fig, rows } = mount(withGen);
    expect(rows().map((tr) => [...tr.cells].map((c) => c.textContent))).toEqual(fig.rows.map(msRowCells));
    const dips = fig.rows.map((r) => r.terminalDipPct);
    expect(dips).toEqual([...dips].sort((a, b) => b - a));
    expect(fig.rows.some((r) => r.on === 'generator')).toBe(true);
    expect(rows()[0].cells[5].textContent).toBe('Generator at MDB-1');
    expect([...host.querySelectorAll('th')].map((h) => h.textContent)).toEqual(['Motor', 'Board', 'kW', 'Starter', 'Ist (A)', 'Start on', 'Busbar dip (%)', 'Terminals dip (%)', 'Limit busbar / terminals (%)', 'Result']);
  });

  it('a click on a row selects the motor; the selected motor shows its rows highlighted', () => {
    const { rows, onSelect } = mount(sampleProject, 'MCC-WP');
    expect(rows().filter((tr) => tr.className === 'sel').map((tr) => tr.cells[0].textContent)).toEqual(['MCC-WP']);
    act(() => rows()[0].click());
    expect(onSelect).toHaveBeenCalledWith(rows()[0].cells[0].textContent);
  });

  it('marks a motor that fails with a cross and shows the limits; a suggested starter says so', () => {
    const weak: Project = { ...withGen, feeders: withGen.feeders.map((f) => (f.id === 'MCC-WP' ? { ...f, starter: 'SS' as const, starterSuggested: true } : f)) };
    const { rows, fig } = mount(weak);
    const gen = rows().find((tr) => tr.cells[0].textContent === 'MCC-WP' && tr.cells[5].textContent!.startsWith('Generator'))!;
    expect(gen.cells[3].textContent).toBe('SS (suggested)');
    expect(gen.cells[8].textContent).toBe('10 / 15');
    expect(gen.cells[9].textContent).toBe(fig.rows.find((r) => r.feeder.id === 'MCC-WP' && r.on === 'generator')!.ok ? '✓' : '✕');
    expect(host.querySelectorAll('td.st.bad, td.st.ok').length).toBe(fig.rows.length);
  });

  it('says so when there are no motors', () => {
    mount({ ...sampleProject, feeders: sampleProject.feeders.filter((f) => f.loadType !== 'motor' && f.loadType !== 'fire-pump') });
    expect(host.textContent).toContain('No motors yet');
  });
});
