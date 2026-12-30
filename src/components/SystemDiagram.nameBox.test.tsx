// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import SystemDiagram, { sldLayout } from './SystemDiagram';
import { sampleProject } from '../data/sampleProject';
import { DEFAULT_LAYERS } from '../diagram/annotations';
import type { Board, Feeder, Project } from '../types';
import { textWidth } from '../diagram/panelLabels';

const noop = () => {};
const draw = (p: Project, location = false, whole?: Project) => {
  const host = document.createElement('div');
  host.innerHTML = renderToStaticMarkup(
    <SystemDiagram project={p} calcProject={p} wholeProject={whole} results={[]} layers={location ? { ...DEFAULT_LAYERS, location: true } : undefined}
      selectedFeederId={null} selectedBoardId={null} onSelectFeeder={noop} onSelectBoard={noop} onDrawing={noop} />
  );
  return host;
};
const LONG = 'DB-ROOF-PLANT-1';
/** MDB-1 feeds SMDB-1 (two DBs) and SMDB-2 (one DB). DB-2 has two ways, the other DBs one. */
const project = (main: Partial<Board> = {}): Project => {
  const db = (id: string, upstreamId: string, x: Partial<Board> = {}): Board => ({ id, name: id, kind: 'DB', upstreamId, ratedCurrentA: 100, location: 'Level 1', ...x });
  const way = (id: string, boardId: string, feedsBoardId?: string): Feeder => ({
    id, boardId, name: id, loadKw: feedsBoardId ? 0 : 5, demandFactor: 1, powerFactor: 0.9, lengthM: 20,
    cableCsaMm2: 10, cores: 4, breakerRatingA: 32, breakerIcuKa: 10, breakerType: 'MCCB', feedsBoardId
  });
  return {
    ...sampleProject, ties: [], earthingPlan: {}, earthPitIds: undefined,
    boards: [
      { id: 'MDB-1', name: 'MDB-1', kind: 'MDB', sourceKva: 1000, sourceImpedancePct: 6, ratedCurrentA: 1600, ...main },
      db('SMDB-1', 'MDB-1', { kind: 'SMDB' }), db('SMDB-2', 'MDB-1', { kind: 'SMDB', location: 'Level 12 electrical room north' }),
      db('DB-1', 'SMDB-1'), db('DB-2', 'SMDB-1'), db(LONG, 'SMDB-2')
    ],
    feeders: [way('C1', 'MDB-1', 'SMDB-1'), way('C2', 'MDB-1', 'SMDB-2'), way('C3', 'SMDB-1', 'DB-1'), way('C4', 'SMDB-1', 'DB-2'), way('C5', 'SMDB-2', LONG),
      way('L1', 'DB-1'), way('L2', 'DB-2'), way('L3', 'DB-2'), way('L4', LONG)]
  };
};
const num = (el: Element, a: string) => Number(el.getAttribute(a));
const box = (host: HTMLElement, p: Project, id: string) => {
  const g = host.querySelector(`g.bd[data-lv-id="board:${id}"] .panel-frame`)!, r = g.querySelector('rect.sum-box')!, f = g.querySelector('rect.frame-ln')!;
  return {
    x1: num(r, 'x'), x2: num(r, 'x') + num(r, 'width'), f1: num(f, 'x'), f2: num(f, 'x') + num(f, 'width'),
    line: sldLayout(p, true).layout.boards.find((b) => b.board.id === id)!.x,
    text: [...g.querySelectorAll('text')].map((t) => t.textContent!.trim())
  };
};

describe('SLD panel name box', () => {
  it('never covers the incoming line and stays inside the frame', () => {
    const p = project(), host = draw(p);
    for (const b of p.boards) {
      const { x1, x2, f1, f2, line } = box(host, p, b.id);
      expect(x2 < line || x1 > line, b.id).toBe(true);
      expect(x1, b.id).toBeGreaterThan(f1);
      expect(x2, b.id).toBeLessThan(f2);
    }
  });

  it('stands right of the line on a board with one way, left of it on one with more', () => {
    const p = project(), host = draw(p);
    for (const [id, right] of [['DB-1', true], [LONG, true], ['SMDB-2', true], ['DB-2', false], ['SMDB-1', false], ['MDB-1', false]] as const) {
      const { x1, line } = box(host, p, id);
      expect(x1 > line, id).toBe(right);
    }
  });

  it('is clear of the line on a main board with one way and no instruments', () => {
    const all = project({ instruments: false, earthing: { show: false } });
    const p: Project = { ...all, boards: all.boards.filter((b) => ['MDB-1', 'SMDB-2', LONG].includes(b.id)), feeders: all.feeders.filter((f) => ['C2', 'C5', 'L4'].includes(f.id)) };
    const { x1, line } = box(draw(p), p, 'MDB-1');
    expect(x1).toBeGreaterThan(line);
  });

  it('gives the aggregate MD of a main board made from the load assessment, inside its box', () => {
    const p = project({ generated: 'la:lv:MDB-1', aggregateFactor: 0.9 }), b = box(draw(p), p, 'MDB-1');
    // Four 5 kW loads at demand factor 1.
    expect(b.text.join('|')).toMatch(/TCL = 20\.00 kW\|MD = 20\.00 kW\|Aggregate MD(\|)? *= 18\.00 kW/);
    for (const t of b.text.slice(1).filter((x) => !x.startsWith('LOC'))) expect(textWidth(t, 11), t).toBeLessThanOrEqual(b.x2 - b.x1 - 12);
    expect(b.x2 < b.line || b.x1 > b.line).toBe(true);
  });

  it('shows only the name and Isc on an end board whose box stands beside the incomer, and everything where there is room', () => {
    const p = project(), host = draw(p);
    for (const id of ['DB-1', LONG]) {
      const { text } = box(host, p, id);
      expect(text).toHaveLength(2);
      expect(text[0]).toBe(id);
      expect(text[1]).toMatch(/^Isc = [\d.]+ kA$/);
    }
    for (const id of ['MDB-1', 'SMDB-1', 'SMDB-2', 'DB-2']) expect(box(host, p, id).text.join('\n')).toMatch(/TCL = [\s\S]*MD = [\s\S]*LOC :[\s\S]*Isc = /);
  });

  it('keeps the location on an end board while Level and room is shown', () => {
    const p = project(), { text } = box(draw(p, true), p, 'DB-1');
    expect(text.slice(0, 2)).toEqual(['DB-1', 'LOC : Level 1']);
    expect(text.join()).not.toMatch(/TCL|MD/);
  });

  it('keeps the full box on a sheet that leaves out the boards it feeds', () => {
    const whole = project();
    const sheet: Project = { ...whole, boards: whole.boards.filter((b) => b.kind !== 'DB'), feeders: whole.feeders.filter((f) => f.boardId === 'MDB-1' || f.boardId === 'SMDB-1').map((f) => (f.boardId === 'SMDB-1' ? { ...f, feedsBoardId: undefined } : f)) };
    expect(box(draw(sheet, false, whole), sheet, 'SMDB-1').text.join()).toMatch(/TCL = .*MD = /);
  });
});
