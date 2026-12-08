// @vitest-environment jsdom
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { FaultPointsTable, faultRowCells } from './FaultPointsTable';
import { faultPointResults } from '../calc/faultPoints';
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
    const c = faultRowCells(rs[0]);
    expect(c[3]).toBe(rows[0].cells[3].textContent);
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
});
