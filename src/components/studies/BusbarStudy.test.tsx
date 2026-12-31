// @vitest-environment jsdom
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import BusbarStudy from './BusbarStudy';
import VoltageDropStudy from './VoltageDropStudy';
import RiserDiagram from '../../diagram/RiserDiagram';
import { riserLayout, ROW_H } from '../../diagram/riserLayout';
import { sampleProject } from '../../data/sampleProject';
import { addG10RiserMockup } from '../../model/riserMockup';
import { VD_HEADERS } from '../../docs/voltageDropReport';
import type { Board, Feeder, Project } from '../../types';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let root: Root, host: HTMLDivElement;
beforeEach(() => { host = document.createElement('div'); document.body.appendChild(host); root = createRoot(host); });
afterEach(() => { act(() => root.unmount()); document.body.innerHTML = ''; });

describe('BusbarStudy: Boards on this riser card (D4) and tapOffCableWarnM (B2)', () => {
  it('names downstream panels behind a tap-off with floor MD and edits tapOffCableWarnM', () => {
    const r = addG10RiserMockup(sampleProject, 'MDB-1');
    const l05 = r.panelIds[5];
    const l05Board = r.project.boards.find((b) => b.id === l05)!;
    const baseFeeder = r.project.feeders[0];
    const kids: Board[] = [
      { id: 'DB-L05-1', name: 'DB 1', kind: 'DB', upstreamId: l05, level: l05Board.level },
      { id: 'DB-L05-2', name: 'DB 2', kind: 'DB', upstreamId: l05, level: l05Board.level },
      { id: 'DB-L05-3', name: 'DB 3', kind: 'DB', upstreamId: l05, level: l05Board.level },
      { id: 'MCC-L05', name: 'MCC', kind: 'MCC', upstreamId: l05, level: l05Board.level },
      { id: 'UPS-L05', name: 'UPS', kind: 'UPS', upstreamId: l05, level: l05Board.level }
    ];
    const kidFeeders: Feeder[] = kids.map((k, i) => ({ ...baseFeeder, id: `F-L05-${i}`, boardId: l05, feedsBoardId: k.id, name: k.name }));
    const p: Project = { ...r.project, boards: [...r.project.boards, ...kids], feeders: [...r.project.feeders, ...kidFeeders] };
    const onChange = vi.fn();

    act(() => root.render(<BusbarStudy project={p} onChange={onChange} />));
    expect(host.textContent).toContain('Boards on this riser');
    expect(host.textContent).toContain(`${l05} + 5 panels (DB ×3, MCC, UPS) · `);
    expect(host.textContent).toContain('Tap-off cables: 11 ≤ 15 m');

    // Editing tap-off cable warning length writes project.tapOffCableWarnM.
    const warnInput = [...host.querySelectorAll('label')].find((l) => l.textContent?.includes('Tap-off cable warn'))!.querySelector('input')!;
    act(() => {
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(warnInput, '20');
      warnInput.dispatchEvent(new Event('input', { bubbles: true }));
    });
    expect(onChange).toHaveBeenCalledTimes(1);
    expect(onChange.mock.calls[0][0].tapOffCableWarnM).toBe(20);

    // Lowering threshold below 8 m warns on long tap-off cables.
    act(() => root.render(<BusbarStudy project={{ ...p, tapOffCableWarnM: 5 }} onChange={onChange} />));
    expect(host.textContent).toContain('Tap-off cable 8 m (above 5 m)');
  });
});

describe('BusbarStudy: the riser diversity in its source board', () => {
  const r = addG10RiserMockup(sampleProject, 'MDB-1');
  const p: Project = { ...r.project, busRisers: r.project.busRisers!.map((x) => ({ ...x, diversity: 0.8 })) };
  const label = () => [...host.querySelectorAll('label')].find((l) => l.textContent?.includes('Count this diversity in the source board too'));
  it('is a tick, off by default, with the source board demand both ways', () => {
    const onChange = vi.fn();
    act(() => root.render(<BusbarStudy project={p} onChange={onChange} />));
    const box = label()!.querySelector('input')!;
    expect(box.checked).toBe(false);
    const [, off, on] = /Off: MDB-1 ([\d.,]+) kW · On: MDB-1 ([\d.,]+) kW/.exec(host.textContent!)!;
    expect(+on.replace(',', '')).toBeLessThan(+off.replace(',', ''));
    expect(host.textContent).toContain('MD form counts these boards at 1.0');
    act(() => box.click());
    const next = onChange.mock.calls[0][0] as Project;
    expect(next.busRisers!.map((x) => x.diversityInSource)).toEqual([true]);
    act(() => root.render(<BusbarStudy project={next} onChange={onChange} />));
    expect(host.textContent).not.toContain('MD form counts these boards at 1.0');
  });
  it('is not shown for a riser whose floors are not fed from its source board', () => {
    act(() => root.render(<BusbarStudy project={{ ...p, busRisers: p.busRisers!.map((x) => ({ ...x, sourceBoardId: undefined })) }} onChange={vi.fn()} />));
    expect(label()).toBeUndefined();
  });
});

describe('VoltageDropStudy: busway tooltip split on board rows (B2)', () => {
  it('adds no new column and splits upstream / busway / own cable in the tooltip', () => {
    const r = addG10RiserMockup(sampleProject, 'MDB-1');
    const l10 = r.panelIds[r.panelIds.length - 1];
    act(() => root.render(<VoltageDropStudy project={r.project} calcProject={r.project} onChange={() => {}} onStatus={() => {}} />));
    const table = host.querySelector('table.vd-table')!;
    expect(table.querySelectorAll('thead th')).toHaveLength(VD_HEADERS.length + 2);
    const l10Row = [...table.querySelectorAll('tbody tr')].find((tr) => tr.textContent?.includes(l10))!;
    const titled = [...l10Row.querySelectorAll('td[title]')].map((td) => td.getAttribute('title') ?? '');
    const split = titled.find((t) => t.includes('busway (G+10 Main Busbar Riser, Level 10)'));
    expect(split).toBeDefined();
    expect(split).toContain('MDB-1 (upstream)');
    expect(split).toContain('own cable');
  });
});

describe('RiserDiagram: variable row height for D3 stack', () => {
  it('draws floor divider lines at each row’s own bottom edge', () => {
    const r = addG10RiserMockup(sampleProject, 'MDB-1');
    const l05 = r.panelIds[5];
    const l05Board = r.project.boards.find((b) => b.id === l05)!;
    const baseFeeder = r.project.feeders[0];
    const kids: Board[] = [
      { id: 'DB-L05-1', name: 'DB 1', kind: 'DB', upstreamId: l05, level: l05Board.level },
      { id: 'DB-L05-2', name: 'DB 2', kind: 'DB', upstreamId: l05, level: l05Board.level },
      { id: 'MCC-L05', name: 'MCC', kind: 'MCC', upstreamId: l05, level: l05Board.level }
    ];
    const kidFeeders: Feeder[] = kids.map((k, i) => ({ ...baseFeeder, id: `F-R-${i}`, boardId: l05, feedsBoardId: k.id, name: k.name }));
    const p: Project = { ...r.project, boards: [...r.project.boards, ...kids], feeders: [...r.project.feeders, ...kidFeeders] };
    const L = riserLayout(p, r.buildingId);
    expect(L.rows[5].height).toBeGreaterThan(ROW_H);
    act(() => root.render(<RiserDiagram project={p} buildingId={r.buildingId} layout={L} />));
    const lines = [...host.querySelectorAll('line.riser-floor')].map((el) => Number(el.getAttribute('y1')));
    expect(lines).toEqual(L.rows.map((row) => row.y + row.height / 2));
  });
});
