import { describe, expect, it } from 'vitest';
import { cableTypeOf } from '../model/cableTypes';
import { drawnProject, type DrawingSet, type DrawingSheet } from '../model/drawingSet';
import { layoutSystem } from '../diagram/layout';
import type { Feeder, Project } from '../types';

/** A made-up main board with interlocked mains and generator breakers, feeding an emergency board. */
const fd = (id: string, boardId: string, x: Partial<Feeder> = {}): Feeder => ({
  id, boardId, name: id, loadKw: 20, demandFactor: 0.8, powerFactor: 0.8, lengthM: 30, cableCsaMm2: 16, cores: 4, breakerRatingA: 63, breakerIcuKa: 36, breakerType: 'MCCB', ...x
});
const project = (n: number): Project => ({
  id: 'p', name: 'T', voltageV: 400, frequencyHz: 50, ambientC: 40, vdLimitPct: 5, updatedAt: '',
  boards: [
    { id: 'MDB', name: 'Main', kind: 'MDB', sourceKva: 1500, sourceImpedancePct: 6, ratedCurrentA: 2500, standby: { kva: 1100, changeover: 'ACB' } },
    { id: 'EMDB', name: 'Emergency', kind: 'EMDB', upstreamId: 'MDB', ratedCurrentA: 250 }
  ],
  feeders: [...Array.from({ length: n }, (_, i) => fd(`M-${i}`, 'MDB')), fd('M-E', 'MDB', { feedsBoardId: 'EMDB' }), fd('E-1', 'EMDB'), fd('E-2', 'EMDB')]
}) as unknown as Project;
const drawn = (p: Project, s: Partial<DrawingSheet>) => {
  const sheet = { id: 's', number: '1', title: '', kind: 'system', boards: ['MDB', 'EMDB'], size: 'A1', ...s } as DrawingSheet;
  const set: DrawingSet = { prefix: '', sheets: [sheet, { ...sheet, id: 'e', number: '2', boards: ['EMDB'] }] };
  return drawnProject(p, set, sheet);
};

describe('interlocked generator incomer', () => {
  it.each([1, 4, 18])('stands beside the mains incomer, inside the frame, with %i more ways', (n) => {
    for (const frames of [true, false]) {
      const l = layoutSystem(project(n), 0, { frames }), m = l.boards.find((b) => b.board.id === 'MDB')!;
      expect(m.genX! - m.x).toBe(190);
      expect(m.busX2).toBeGreaterThan(m.genX!);
      if (frames) expect(m.frame!.x2).toBeGreaterThanOrEqual(m.genX! + 160);
      else expect(l.width).toBeGreaterThan(m.genX! + 160);
    }
  });
});

describe('boards drawn below the one that feeds them', () => {
  it('keep a clear band under its loads', () => {
    const p = project(8), joined = layoutSystem(drawn(p, { arrangement: 'joined' }), 0, { frames: true, whole: p }), apart = layoutSystem(drawn(p, { arrangement: 'separate' }), 0, { frames: true, whole: p });
    const drop = (l: typeof joined) => { const y = (id: string) => l.boards.find((b) => b.board.id === id)!.busY; return y('EMDB') - y('MDB'); };
    expect(drop(apart) - drop(joined)).toBeGreaterThanOrEqual(150);
  });
});

describe('way to an emergency board drawn elsewhere', () => {
  it.each([['below on the sheet', { arrangement: 'separate' as const }], ['on another sheet', { boards: ['MDB'] }]])('keeps its fire-rated cable: %s', (_, s) => {
    const p = project(3), d = drawn(p, s), way = (x: Project, id: string) => cableTypeOf(x, x.feeders.find((f) => f.id === id)!).fireRated;
    expect(d.feeders.find((f) => f.id === 'M-E')!.feedsBoardId).toBeUndefined();
    expect(way(d, 'M-E')).toBe(true);
    expect(way(d, 'M-1')).toBeFalsy();
  });
});
