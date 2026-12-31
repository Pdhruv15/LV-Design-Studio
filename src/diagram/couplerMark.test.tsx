// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import SystemDiagram from '../components/SystemDiagram';
import { CouplerPositionsTable } from '../components/studies/CouplerPositionsTable';
import { newRiser } from '../calc/busbar';
import { sampleProject } from '../data/sampleProject';
import { drawnProject, SHEET_HASH_V, sheetHash, tiesOffSheet, type DrawingSet, type DrawingSheet } from '../model/drawingSet';
import { updateTie } from '../model/sldEdit';
import type { Board, Feeder, Project } from '../types';
import { riserSheetDrawing } from './riserSheet';

const noop = () => {};
const sheet = (id: string, number: string, boards: string[]) => ({ id, number, title: id, kind: 'system', boards, size: 'auto' }) as DrawingSheet;
const way = (id: string, boardId: string, more: Partial<Feeder> = {}) => ({ id, boardId, name: id, loadKw: 50, demandFactor: 1, powerFactor: 0.8, lengthM: 20, cableCsaMm2: 95, cores: 4, breakerRatingA: 200, breakerIcuKa: 50, breakerType: 'MCCB', ...more }) as Feeder;
const p: Project = {
  ...sampleProject, busRisers: [], building: undefined, ties: [{ id: 'BC-1', a: 'M1', b: 'M2', ratingA: 1600 }],
  boards: ['M1', 'M2'].map((id) => ({ id, name: id, kind: 'MDB', sourceKva: 1000, sourceImpedancePct: 5, ratedCurrentA: 1600, incomerDevice: 'ACB' }) as Board),
  feeders: [way('A', 'M1'), way('B', 'M2')]
};
const set: DrawingSet = { prefix: 'S-', sheets: [sheet('one', 'S-1', ['M1']), sheet('two', 'S-2', ['M2']), sheet('both', 'S-3', ['M1', 'M2'])] };
const drawn = (s: DrawingSheet, q = p) => {
  const h = document.createElement('div');
  h.innerHTML = renderToStaticMarkup(<SystemDiagram project={drawnProject(q, set, s)} calcProject={q} wholeProject={q} results={[]} selectedFeederId={null} selectedBoardId={null} onSelectFeeder={noop} onSelectBoard={noop} />);
  return h;
};
const marks = (h: Element) => [...h.querySelectorAll('.tie-stub')].map((g) => [...g.querySelectorAll('text')].map((t) => t.textContent));

describe('a bus coupler to a main board on another sheet', () => {
  it('each sheet names the other board, the coupler, the interlock and the other sheet', () => {
    expect(marks(drawn(set.sheets[0]))).toEqual([['TO M2 THROUGH BC-1', '1600 A 4P, N/O', 'INTERLOCK A: 2 OF 3 CLOSED', 'SHEET S-2']]);
    expect(marks(drawn(set.sheets[1]))).toEqual([['TO M1 THROUGH BC-1', '1600 A 4P, N/O', 'INTERLOCK A: 2 OF 3 CLOSED', 'SHEET S-1']]);
  });

  it('a sheet with both boards draws the coupler itself; no couplers, no mark', () => {
    const both = drawn(set.sheets[2]);
    expect(marks(both)).toEqual([]);
    expect(both.querySelector('g.tie[data-tie="BC-1"]')).not.toBeNull();
    expect(tiesOffSheet({ ...p, ties: [] }, set, set.sheets[0])).toEqual({});
  });

  it('a busbar riser sheet has it as the last way of the busbar', () => {
    const q: Project = { ...p, boards: [...p.boards, { id: 'S1', name: 'S1', kind: 'SMDB', upstreamId: 'M1', ratedCurrentA: 100 } as Board], feeders: [...p.feeders, way('M1-S1', 'M1', { feedsBoardId: 'S1', loadKw: 0 }), way('S1-1', 'S1')],
      busRisers: [{ ...newRiser('BR', 'M1'), floors: [{ id: 'F1', name: 'Level 1', boardId: 'S1' }] }] };
    const svg = riserSheetDrawing(q, 'M1', { width: 1200, height: 800, tiesTo: { M2: 'S-2' } })!.svg;
    for (const t of ['data-tie="BC-1"', 'TO M2 THROUGH BC-1', 'INTERLOCK A: 2 OF 3 CLOSED', 'SHEET S-2', '1600 A 4P ACB']) expect(svg).toContain(t);
    expect(riserSheetDrawing({ ...q, ties: [] }, 'M1', { width: 1200, height: 800 })!.svg).not.toContain('THROUGH');
  });

  it('a sheet issued now is flagged when its coupler changes; one issued before is not', () => {
    const three = updateTie(p, 'BC-1', { poles: 3 });
    const now = { ...set.sheets[0], issuedHash: 'x', issuedHashV: SHEET_HASH_V }, before = { ...now, issuedHashV: 6 };
    expect(sheetHash(three, set, now)).not.toBe(sheetHash(p, set, now));
    expect(sheetHash(three, set, before)).toBe(sheetHash(p, set, before));
  });
});

describe('allowed positions on the Transformer & generator page', () => {
  const page = (q: Project) => renderToStaticMarkup(<CouplerPositionsTable project={q} />);
  it('lists each position with its interlock, or that there is none', () => {
    const html = page(p);
    for (const t of ['Interlock A: 2 of 3 closed', 'Normal', 'TX-1 out, BC-1 closed', 'TX-2 out, BC-1 closed']) expect(html).toContain(t);
    expect(page(updateTie(p, 'BC-1', { interlock: false }))).toContain('All transformers in, BC-1 closed');
    expect(page({ ...p, ties: [] })).toBe('');
  });
});
