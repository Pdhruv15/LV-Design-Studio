// @vitest-environment jsdom
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { VoltageDropTable, vdRowCells } from './VoltageDropTable';
import { sampleProject } from '../data/sampleProject';
import { boardVdPanel, vdTableRows, voltageDropFigures } from '../calc/voltageDrop';
import { txt } from '../util/format';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let root: Root, host: HTMLDivElement;
beforeEach(() => { host = document.createElement('div'); document.body.append(host); root = createRoot(host); });
afterEach(() => { act(() => root.unmount()); host.remove(); });

const p = sampleProject, fig = voltageDropFigures(p);
const show = (over: Partial<Parameters<typeof VoltageDropTable>[0]> = {}) =>
  act(() => root.render(<VoltageDropTable project={p} figures={fig} selectedFeederId={null} selectedBoardId={null} onSelectFeeder={() => {}} {...over} />));
const rows = () => [...host.querySelectorAll<HTMLTableRowElement>('tbody tr')];

describe('Voltage drop table', () => {
  it('lists every cable of the tab, worst path first, with the figures of the calculation and a tick or a cross', () => {
    show();
    const expected = vdTableRows(fig);
    expect(rows().map((tr) => [...tr.cells].map((c) => c.textContent))).toEqual(expected.map(vdRowCells));
    const totals = expected.map((r) => r.totalPct);
    expect(totals).toEqual([...totals].sort((a, b) => b - a));
    for (const r of expected) expect(vdRowCells(r)[7]).toBe(r.status === 'bad' ? '✕' : '✓');
    expect([...host.querySelectorAll('th')].map((h) => h.textContent)).toEqual(['Cable', 'From → to', 'Ib (A)', 'Size', 'Length (m)', 'Own (%)', 'Total (%)', 'Limit']);
  });

  it('a click on a row selects that cable on the drawing, and the selected row is marked', () => {
    const onSelectFeeder = vi.fn();
    show({ onSelectFeeder });
    act(() => rows()[1].click());
    expect(onSelectFeeder).toHaveBeenCalledWith(vdTableRows(fig)[1].feeder.id);
    show({ selectedFeederId: vdTableRows(fig)[1].feeder.id });
    expect(rows()[1].className).toBe('sel');
  });

  it('a selected board gets its path, drop at the busbar, worst final circuit and the room left under the limit', () => {
    show({ selectedBoardId: 'DB-GF1' });
    const panel = boardVdPanel(p, fig, 'DB-GF1')!;
    const t = host.querySelector('.pn')!.textContent!;
    expect(t).toContain('DB-GF1: voltage drop from the transformer');
    for (const r of panel.path) expect(t).toContain(`${r.feeder.id} ${r.from.id} → ${r.toName}${txt.pct(r.vdPct)} %`);
    expect(t).toContain(`At DB-GF1 busbar${txt.pct(panel.atBusbarPct)} %`);
    expect(t).toContain(`Worst final circuit${panel.worst!.feeder.id}: ${txt.pct(panel.worst!.vdPct)} % → total ${txt.pct(panel.worst!.totalPct)} %`);
    expect(t).toContain(`Room left at DB-GF1${txt.pct(p.vdLimitPct - panel.atBusbarPct)} % for final circuits (limit ${p.vdLimitPct} %)`);
    show({ selectedBoardId: null });
    expect(host.querySelector('.pn')).toBeNull();
  });
});
