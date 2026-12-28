import { describe, expect, it } from 'vitest';
import type { Board, Feeder, Project } from '../types';
import { sampleProject } from '../data/sampleProject';
import { feederRiserLayout } from './feederRiserLayout';
import { riserLayout, STACK_STEP } from './riserLayout';

/** One MDB at ground level feeding three basements and typical floors, some floors by a busbar riser, the others by cable. */
const at = (level: string, index = 0) => ({ building: 'A', level, ...(index ? { index } : {}) });
const base = sampleProject.feeders[0];
const mixed = (typical: number, bus: string[], change: { board?: (b: Board) => Board; feeder?: (f: Feeder) => Feeder; more?: Board[] } = {}): Project => {
  const levels: [string, Board['level']][] = [['B3', at('b3')], ['B2', at('b2')], ['B1', at('b1')], ...Array.from({ length: typical }, (_, i): [string, Board['level']] => [`L${i + 1}`, at('t', i)])];
  const fed = [...levels.map(([n, level]): Board => ({ id: `SMDB-${n}`, name: n, kind: 'SMDB', upstreamId: 'MDB', ratedCurrentA: 250, level })), ...(change.more ?? [])].map((b) => change.board?.(b) ?? b);
  const feeders = fed.flatMap((b, i): Feeder[] => [
    { ...base, id: `F-${b.id}`, boardId: b.upstreamId!, feedsBoardId: b.id, name: b.id, loadKw: 0, breakerRatingA: 100, parallel: 1, cores: 4, cableCsaMm2: 70, lengthM: 20 + i },
    { ...base, id: `X-${b.id}`, boardId: b.id, feedsBoardId: undefined, name: 'Load', loadKw: 30 }
  ]).map((f) => change.feeder?.(f) ?? f);
  return {
    ...sampleProject, boards: [{ id: 'MDB', name: 'MDB', kind: 'MDB', sourceKva: 1500, level: at('g') }, ...fed], feeders,
    building: { rooms: [], buildings: [{ id: 'A', name: 'A', levels: [
      ...['b3', 'b2', 'b1'].map((id) => ({ id, name: id.toUpperCase(), kind: 'basement', heightM: 4 })), { id: 'g', name: 'GF', kind: 'ground', heightM: 5 }, { id: 't', name: 'Typical', kind: 'typical', heightM: 3.6, count: typical }
    ] }] },
    busRisers: bus.length ? [{ id: 'R1', name: 'Riser 1', sourceBoardId: 'MDB', material: 'cu', feedM: 10, floorHeightM: 3.6, offsetFloors: 0, elementM: 3, elbows: 2, floors: bus.map((n) => ({ id: n, name: n, boardId: `SMDB-${n}` })) }] : []
  } as unknown as Project;
};
const range = (a: number, b: number) => Array.from({ length: b - a + 1 }, (_, i) => `L${a + i}`);
const noOverlap = (nodes: { x: number; y: number }[]) => expect(new Set(nodes.map((n) => `${n.x},${n.y}`)).size).toBe(nodes.length);

describe('busbar riser diagram: busbar and cable feeders from one MDB', () => {
  const typicalNodes = (p: Project) => { const L = riserLayout(p, 'A'); return { L, nodes: L.nodes.filter((n) => n.board.level?.level === 't') }; };

  it('counts the busbar floors and the cable floors of a typical row apart', () => {
    const { L, nodes } = typicalNodes(mixed(20, range(1, 10)));
    expect(nodes.map((n) => [n.title, n.count])).toEqual([['SMDB-L1 …', 10], ['SMDB-L11 …', 10]]);
    expect(L.buses[0].taps).toHaveLength(1);
    noOverlap(L.nodes);
    // The cable group has its own line, with the lengths of all its floors.
    expect(L.links.filter((l) => l.label.includes('70 mm²')).map((l) => l.label)).toContain('4C 70 mm² · 33–42 m');
    expect(L.schedules[0].rows).toHaveLength(10);
  });

  it('draws a typical row fed by busbar only as one symbol', () => {
    const { L, nodes } = typicalNodes(mixed(20, range(1, 20)));
    expect(nodes.map((n) => n.count)).toEqual([20]);
    noOverlap(L.nodes);
  });

  it('gives a floor with another cable size or board rating its own symbol', () => {
    const cable = typicalNodes(mixed(20, [], { feeder: (f) => (f.id === 'F-SMDB-L7' ? { ...f, cableCsaMm2: 120 } : f) }));
    expect(cable.nodes.map((n) => [n.board.id, n.count])).toEqual([['SMDB-L1', 19], ['SMDB-L7', undefined]]);
    const tap = typicalNodes(mixed(20, range(1, 20), { board: (b) => (b.id === 'SMDB-L7' ? { ...b, ratedCurrentA: 400 } : b) }));
    expect(tap.nodes.map((n) => [n.board.id, n.count])).toEqual([['SMDB-L1', 19], ['SMDB-L7', undefined]]);
    // Both are tapped off the riser on one row: one above the other.
    expect(tap.nodes[1].y - tap.nodes[0].y).toBeCloseTo(STACK_STEP);
    noOverlap(tap.L.nodes);
  });

  it('moves the load box over the top level when cable-fed boards are above the busbar', () => {
    const L = riserLayout(mixed(5, ['B3', 'B2', 'B1', 'L1', 'L2']), 'A'), s = L.schedules[0], g = s.loadBoxGeom;
    expect(s.loadBox[0]).toMatch(/^Riser 1: TCL/);
    expect(g.y).toBeGreaterThanOrEqual(0);
    expect(g.y + g.h).toBeLessThan(Math.min(...L.rows.map((r) => r.y - r.height / 2)));
    // With nothing in the way it stays over the riser, without the name.
    const alone = riserLayout(mixed(5, range(1, 5)), 'A');
    expect(alone.schedules[0].loadBox[0]).toMatch(/^TCL/);
    expect(alone.schedules[0].loadBoxGeom.x).toBe(alone.buses[0].x);
  });

  it('keeps every floor apart, on its own row, up to 14 floors', () => {
    const { L, nodes } = typicalNodes(mixed(5, range(1, 3)));
    expect(nodes).toHaveLength(5);
    expect(nodes.every((n) => n.count === undefined)).toBe(true);
    noOverlap(L.nodes);
  });
});

describe('feeders to the basements', () => {
  it('a busbar that only goes down starts at its panel, with its load box clear under the lowest level', () => {
    const L = riserLayout(mixed(3, ['B3', 'B2', 'B1']), 'A');
    const y = (id: string) => L.nodes.find((n) => n.board.id === id)!.y;
    expect([L.buses[0].y2, L.buses[0].y1]).toEqual([y('MDB'), y('SMDB-B3')]);
    const s = L.schedules[0], lowest = Math.max(...L.rows.map((r) => r.y + r.height / 2));
    expect(s.loadBox[0]).toMatch(/^Riser 1: TCL/);
    expect(s.loadBoxGeom.y).toBeGreaterThan(lowest);
    expect(s.y).toBeGreaterThan(s.loadBoxGeom.y + s.loadBoxGeom.h);
  });

  it('a busbar going both ways reaches every tap-off on both riser drawings', () => {
    const p = mixed(3, ['B2', 'B1', 'L1', 'L2']);
    const [bus] = riserLayout(p, 'A').buses;
    expect(bus.taps.every((t) => t >= bus.y2 && t <= bus.y1)).toBe(true);
    const F = feederRiserLayout(p, 'A'), mdb = F.panels[0], [up, down] = [F.busways.find((b) => b.id === 'R1')!, F.busways.find((b) => b.id === 'R1-down')!];
    expect([up.taps.length, down.taps.length]).toEqual([2, 2]);
    for (const b of [up, down]) expect(b.taps.every((t) => t.y >= Math.min(b.y1, b.y2) && t.y <= Math.max(b.y1, b.y2))).toBe(true);
    // The branch down leaves the busway above the panel and passes beside its enclosure; the riser keeps one breaker.
    expect(down.from).toBe(up.x);
    expect(down.y1).toBeLessThan(mdb.y1);
    expect(down.x).toBeGreaterThan(mdb.x2);
    expect(F.feeders.filter((f) => f.x === up.x || f.x === down.x)).toHaveLength(1);
  });

  it('a cable to a basement runs from its panel down to its board on both riser drawings', () => {
    const p = mixed(3, range(1, 3)), L = riserLayout(p, 'A'), F = feederRiserLayout(p, 'A');
    for (const id of ['SMDB-B1', 'SMDB-B2', 'SMDB-B3']) {
      const n = L.nodes.find((x) => x.board.id === id)!, leaf = F.leaves.find((x) => x.board.id === id)!;
      expect(L.links.some((l) => l.label && l.points[2]?.[0] === n.x && l.points[2][1] < n.y)).toBe(true);
      expect(F.feeders.some((f) => f.x === leaf.x && f.yTo > F.panels[0].y2)).toBe(true);
    }
  });
});
