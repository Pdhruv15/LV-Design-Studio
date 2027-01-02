// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import SystemDiagram from './SystemDiagram';
import { sampleProject } from '../data/sampleProject';
import { evaluateProject } from '../calc/electrical';
import { setGenerator, shareGenerator } from '../model/generatorSets';
import type { Board, Project } from '../types';

const noop = () => {};
const board = (id: string): Board => ({ id, name: id, kind: 'EMDB', upstreamId: 'MDB-1', ratedCurrentA: 400, standby: { kva: 400, changeover: 'ATS' } });
const feed = (id: string, to: string, way: number) => ({ id, boardId: 'MDB-1', name: id, way, loadKw: 0, demandFactor: 1, powerFactor: 0.8, lengthM: 10, cableCsaMm2: 95, cores: 4 as const, breakerRatingA: 200, breakerIcuKa: 50, feedsBoardId: to });
const load = (id: string, boardId: string) => { const { feedsBoardId: _to, ...f } = feed(id, '', 1); return { ...f, boardId, loadKw: 60 }; };
const plain: Project = {
  ...sampleProject, voltageV: 400, ties: [], busRisers: [], feeders: [feed('F1', 'EMDB', 1), feed('F2', 'FDB', 2), load('E1', 'EMDB'), load('D1', 'FDB')],
  boards: [{ id: 'MDB-1', name: 'MDB-1', kind: 'MDB', sourceKva: 1500, sourceImpedancePct: 6, ratedCurrentA: 2500 }, board('EMDB'), board('FDB')]
};
const texts = (p: Project) => {
  const host = document.createElement('div');
  host.innerHTML = renderToStaticMarkup(<SystemDiagram project={p} calcProject={p} results={evaluateProject(p)} selectedFeederId={null} selectedBoardId={null} onSelectFeeder={noop} onSelectBoard={noop} onDrawing={noop} />);
  return [...host.querySelectorAll('text')].map((t) => ({ s: t.textContent ?? '', y: Number(t.getAttribute('y')) }));
};

describe('source connections on the single line diagram', () => {
  it('writes the link only when its length is given, on a line of its own under the transformer data', () => {
    expect(texts(plain).some((t) => /BUSBAR TRUNKING 2500|ACB/.test(t.s))).toBe(false);
    const p = setGenerator({ ...plain, boards: plain.boards.map((b) => (b.id === 'MDB-1' ? { ...b, sourceLink: { lengthM: 9 } } : b)) }, 'EMDB', { link: { lengthM: 25 } });
    const t = texts(p), note = t.find((x) => x.s === 'BUSBAR TRUNKING 2500 A · 9 m')!, group = t.find((x) => x.s.startsWith('Dyn11'))!;
    expect(note.y - group.y).toBeGreaterThanOrEqual(12);
    expect(t.map((x) => x.s)).toContain('630 A 4P ACB');
  });
  it('draws a shared generator once and refers the other board to it', () => {
    const s = texts(shareGenerator(plain, 'EMDB', 'FDB', true)).map((t) => t.s);
    expect(s.filter((x) => /^standby generator$/i.test(x))).toHaveLength(1);
    expect(s.some((x) => /^from generator$/i.test(x))).toBe(true);
  });
});
