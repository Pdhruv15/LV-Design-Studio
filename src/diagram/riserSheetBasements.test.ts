// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import { sampleProject } from '../data/sampleProject';
import type { Board, Feeder, Project } from '../types';
import { riserRows, riserSheetDrawing, riserSheetKey } from './riserSheet';
import { textWidth } from './panelLabels';
import { groupBoardWays } from '../model/boardRiserWays';
import { sheetHash, type DrawingSet, type DrawingSheet } from '../model/drawingSet';

/** A made-up building: three basements, ground (the panel), three floors above. One board per floor on its riser; SMDB-C
 * is fed by cable and stands on Basement 1. */
const LEVEL: Record<string, { level: string; index?: number }> = { B3: { level: 'b3' }, B2: { level: 'b2' }, B1: { level: 'b1' }, G: { level: 'g' }, L1: { level: 't' }, L2: { level: 't', index: 1 }, L3: { level: 't', index: 2 } };
const fd = (id: string, boardId: string, x: Partial<Feeder> = {}): Feeder => ({ ...sampleProject.feeders[0], id, boardId, feedsBoardId: undefined, name: id, loadKw: 30, parallel: 1, cores: 4, cableCsaMm2: 70, lengthM: 40, breakerRatingA: 160, ...x });
const project = (risers: string[][], cable = ['C']): Project => {
  const on = risers.flat();
  return {
    ...sampleProject, busbarData: undefined,
    boards: [{ id: 'MDB', name: 'MDB', kind: 'MDB', sourceKva: 1500, sourceImpedancePct: 6, level: { building: 'A', level: 'g' } } as Board,
      ...[...on, ...cable].map((f) => ({ id: `SMDB-${f}`, name: f, kind: 'SMDB', upstreamId: 'MDB', level: { building: 'A', ...LEVEL[f === 'C' ? 'B1' : f.replace('x', '')] } }) as Board)],
    feeders: [...[...on, ...cable].flatMap((f) => [fd(`T-${f}`, 'MDB', { feedsBoardId: `SMDB-${f}`, loadKw: 0 }), fd(`X-${f}`, `SMDB-${f}`)])],
    building: { rooms: [], loadTypes: [], buildings: [{ id: 'A', name: 'A', levels: [
      ...[3, 2, 1].map((i) => ({ id: `b${i}`, name: `Basement ${i}`, kind: 'basement', heightM: 4 })), { id: 'g', name: 'Ground floor', kind: 'ground', heightM: 5 }, { id: 't', name: 'Typical', kind: 'typical', heightM: 3.6, count: 3 }] }] },
    busRisers: risers.map((floors, i) => ({ id: `R${i}`, name: `BR-${i + 1}`, sourceBoardId: 'MDB', material: 'cu', feedM: 10, floorHeightM: 3.6, offsetFloors: 0, elementM: 3, elbows: 0, floors: floors.map((f) => ({ id: f, name: f, boardId: `SMDB-${f}` })) }))
  } as unknown as Project;
};
const draw = (p: Project, width = 800) => riserSheetDrawing(p, 'MDB', { width, height: 1100 })!;
const read = (svg: string) => new DOMParser().parseFromString(svg, 'image/svg+xml');
const texts = (svg: string) => [...read(svg).querySelectorAll('text')].map((t) => ({ s: t.textContent!, x: +t.getAttribute('x')!, y: +t.getAttribute('y')! }));
const anchor = (svg: string, key: string) => {
  const r = read(svg).querySelector(`[data-anchor="${key}"]`)!;
  return { x: +r.getAttribute('x')!, y: +r.getAttribute('y')!, w: +r.getAttribute('width')!, h: +r.getAttribute('height')! };
};
const count = (svg: string, s: string) => texts(svg).filter((t) => t.s === s).length;

describe('riser sheet with floors below the panel', () => {
  it('draws the floors above over the panel and the basements under it, with a tee and two end caps', () => {
    const r = draw(project([['B2', 'B1', 'L1', 'L2']])), frame = anchor(r.svg, 'MDB'), at = (f: string) => anchor(r.svg, `SMDB-${f}`);
    expect(at('L2').y).toBeLessThan(at('L1').y);
    expect(at('L1').y).toBeLessThan(frame.y);
    expect(at('B1').y).toBeGreaterThan(anchor(r.svg, 'SMDB-C').y + anchor(r.svg, 'SMDB-C').h);
    expect(at('B2').y).toBeGreaterThan(at('B1').y);
    expect(count(r.svg, 'TEE')).toBe(1);
    expect(count(r.svg, 'END CAP')).toBe(2);
    const ground = texts(r.svg).find((t) => t.s === 'Ground floor' && t.x === 3)!;
    expect(ground.y).toBeGreaterThan(frame.y + frame.h);
    expect(ground.y).toBeLessThan(at('B1').y);
    // The trunking passes left of the panel, which holds its ways.
    expect(anchor(r.svg, 'f:T-B1').x + 10).toBeLessThan(frame.x);
    expect(anchor(r.svg, 'f:T-C').x).toBeGreaterThan(frame.x);
    expect(anchor(r.svg, 'riser:R0').x).toBeGreaterThan(frame.x);
    expect(at('B2').y + at('B2').h).toBeLessThan(r.h);
    expect(r.svg).not.toMatch(/NaN|undefined/);
  });

  it('turns straight down when every floor is below, with no tee and one end cap', () => {
    const r = draw(project([['B3', 'B2', 'B1']])), frame = anchor(r.svg, 'MDB');
    expect(count(r.svg, 'TEE')).toBe(0);
    expect(count(r.svg, 'END CAP')).toBe(1);
    for (const f of ['B1', 'B2', 'B3']) expect(anchor(r.svg, `SMDB-${f}`).y).toBeGreaterThan(frame.y + frame.h);
    expect(texts(r.svg).find((t) => t.s === 'END CAP')!.y).toBeGreaterThan(anchor(r.svg, 'f:T-B3').y);
  });

  it('keeps a riser only going up over the panel, and the fingerprint follows a floor moving below', () => {
    const up = project([['L1', 'L2']], []), r = draw(up), frame = anchor(r.svg, 'MDB');
    expect([frame.x, frame.w, count(r.svg, 'TEE'), count(r.svg, 'END CAP')]).toEqual([0, r.w, 0, 1]);
    expect(anchor(r.svg, 'SMDB-L1').y).toBeLessThan(frame.y);
    const moved = { ...up, boards: up.boards.map((b) => (b.id === 'SMDB-L1' ? { ...b, level: { building: 'A', level: 'b1' } } : b)) };
    expect(riserRows(moved, moved.boards[0], groupBoardWays(moved, 'MDB').risers[0]).map((x) => !!x.below)).toEqual([true, false, false]);
    expect(JSON.stringify(riserSheetKey(moved, 'MDB'))).not.toBe(JSON.stringify(riserSheetKey(up, 'MDB')));
  });

  it('keeps a second riser going down right of the panel', () => {
    const r = draw(project([['B1', 'L1'], ['B2', 'L2']]), 1600), frame = anchor(r.svg, 'MDB');
    expect(anchor(r.svg, 'f:T-B1').x).toBeLessThan(frame.x);
    expect(anchor(r.svg, 'f:T-B2').x).toBeGreaterThan(frame.x + frame.w);
    expect(anchor(r.svg, 'riser:R1').x + 20).toBeLessThan(frame.x + frame.w);
    expect(anchor(r.svg, 'f:T-C').x + 20).toBeLessThan(frame.x + frame.w);
    expect(count(r.svg, 'TEE')).toBe(2);
    expect(count(r.svg, 'END CAP')).toBe(4);
  });

  it('names the floor under a cable-fed board, and keeps the last way\'s text inside the frame', () => {
    const r = draw(project([['L1']], ['C', 'B2x', 'B3x'])), frame = anchor(r.svg, 'MDB'), all = texts(r.svg);
    const id = all.find((t) => t.s === 'SMDB-C')!;
    expect(all.find((t) => t.x === id.x && Math.abs(t.y - id.y - 12) < 0.1)!.s).toBe('Basement 1');
    for (const t of all.filter((x) => x.s.includes('mm²') && x.y > frame.y)) expect(t.x + textWidth(t.s, 9)).toBeLessThan(frame.x + frame.w);
  });

  it('marks the sheet changed when a cable-fed board moves to another floor, but not one issued before floors were named', () => {
    const p = project([['L1']]), sheet: DrawingSheet = { id: 's', number: 'E-SLD-001', title: 'MDB', kind: 'system', boards: ['MDB'], size: 'auto' };
    // SMDB-C is drawn in full on a sheet of its own, so its level is not among this sheet's boards.
    const set: DrawingSet = { prefix: 'E-SLD-', register: true, sheets: [sheet, { ...sheet, id: 'c', number: 'E-SLD-002', boards: ['SMDB-C'] }] };
    const moved = { ...p, boards: p.boards.map((b) => (b.id === 'SMDB-C' ? { ...b, level: { building: 'A', level: 'b2' } } : b)) };
    expect(sheetHash(moved, set, sheet)).not.toBe(sheetHash(p, set, sheet));
    const v5 = { ...sheet, issuedHash: 'x', issuedHashV: 5 };
    expect(sheetHash(moved, set, v5)).toBe(sheetHash(p, set, v5));
  });
});
