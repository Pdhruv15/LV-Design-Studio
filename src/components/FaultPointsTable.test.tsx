// @vitest-environment jsdom
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { FaultPointsTable, faultRowCells } from './FaultPointsTable';
import { faultPointResults } from '../calc/faultPoints';
import { faultByCase } from '../calc/runningCases';
import { sampleProject } from '../data/sampleProject';
import type { Project } from '../types';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
let root: Root, host: HTMLDivElement;
beforeEach(() => { host = document.createElement('div'); document.body.appendChild(host); root = createRoot(host); });
afterEach(() => { act(() => root.unmount()); document.body.innerHTML = ''; });

const main = sampleProject.boards.find((b) => !b.upstreamId)!;
const incomer = sampleProject.feeders.find((f) => f.boardId === main.id && f.feedsBoardId)!;
const p: Project = { ...sampleProject, purpose: 'shortCircuit', faultPoints: [{ id: 'F2', feederId: incomer.id, name: 'Riser' }, { id: 'F1', boardId: main.id }, { id: 'F3', boardId: 'GONE' }] };

describe('FaultPointsTable', () => {
  it('has one row per mark in mark order, with the figures faultPoints computes', () => {
    act(() => root.render(<FaultPointsTable project={p} selectedId={null} onSelect={() => {}} />));
    const rs = faultPointResults(p);
    expect(rs.map((r) => r.point.id)).toEqual(['F1', 'F2', 'F3']);
    const rows = [...host.querySelectorAll<HTMLTableRowElement>('tbody tr')];
    expect(rows.map((tr) => tr.cells[0].textContent)).toEqual(['F1', 'F2', 'F3']);
    expect([...host.querySelectorAll('th')].map((h) => h.textContent)).toEqual(['Point', 'Place', 'kV', 'Ik″ 3-phase (kA)', 'Ik min (kA)', 'ip (kA)', 'X/R', 'Z (p.u.)', 'Line-earth, minimum (kA)', 'Fed by']);
    const c = faultRowCells(rs[0], faultByCase(p).F1);
    expect(rows[0].cells[3].textContent).toContain(c[3]);
    expect(rows[0].cells[3].textContent).not.toBe('—');
    expect(rows[1].cells[1].textContent).toMatch(/^Riser: /);
    expect(rows[2].textContent).toContain('No result');
  });
  it('a click on a row reports its mark; the selected row is marked', () => {
    const onSelect = vi.fn();
    act(() => root.render(<FaultPointsTable project={p} selectedId="F2" onSelect={onSelect} />));
    const rows = [...host.querySelectorAll('tbody tr')];
    expect(rows.map((r) => r.className)).toEqual(['', 'sel', '']);
    act(() => (rows[0] as HTMLElement).click());
    expect(onSelect).toHaveBeenCalledWith('F1');
  });
  it('says what to do when there are no marks', () => {
    act(() => root.render(<FaultPointsTable project={{ ...p, faultPoints: undefined }} selectedId={null} onSelect={() => {}} />));
    expect(host.textContent).toContain('No fault points yet');
  });
  it('a short circuit study shows the case names; a full project is unchanged', () => {
    act(() => root.render(<FaultPointsTable project={p} selectedId={null} onSelect={() => {}} />));
    const row = host.querySelector<HTMLTableRowElement>('tbody tr')!;
    expect(row.cells[3].textContent).toContain(faultByCase(p).F1.maxCase);
    expect(row.cells[4].textContent).toContain(faultByCase(p).F1.minCase ?? '—');
    const full: Project = { ...p, purpose: undefined };
    act(() => root.render(<FaultPointsTable project={full} selectedId={null} onSelect={() => {}} />));
    const fr = host.querySelector<HTMLTableRowElement>('tbody tr')!;
    expect(fr.cells[3].textContent).toBe(faultRowCells(faultPointResults(full)[0])[3]);
    expect(host.textContent).not.toContain('+ Add case');
    expect(host.textContent).not.toContain('All sources');
  });
  it('the chip row lists the cases and + Add case stores a running case', () => {
    const onChange = vi.fn();
    act(() => root.render(<FaultPointsTable project={p} selectedId={null} onSelect={() => {}} onChange={onChange} />));
    const chips = [...host.querySelectorAll<HTMLButtonElement>('[aria-label="Running cases"] button')];
    expect(chips.map((b) => b.textContent)).toEqual(['All sources', 'Weakest supply alone', '+ Add case']);
    act(() => chips[2].click());
    const name = document.querySelector<HTMLInputElement>('input:not([type])')!;
    act(() => { Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(name, 'Supply only'); name.dispatchEvent(new Event('input', { bubbles: true })); });
    act(() => document.querySelector<HTMLInputElement>('input[type="checkbox"]')!.click());
    act(() => [...document.querySelectorAll<HTMLButtonElement>('button')].find((b) => b.textContent === 'Save')!.click());
    const saved = (onChange.mock.calls[0][0] as Project).runningCases!;
    expect(saved.map((c) => c.name)).toEqual(['All sources', 'Weakest supply alone', 'Supply only']);
    expect(saved[2].sources).toHaveLength(1);
  });
});
