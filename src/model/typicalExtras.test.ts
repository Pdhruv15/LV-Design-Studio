import { describe, expect, it } from 'vitest';
import { earthFloorDrawing } from '../diagram/earthRiserDrawing';
import { dbRiserDrawing } from '../diagram/dbRiserDrawing';
import { riserLayout } from '../diagram/riserLayout';
import type { Board, Feeder, Project } from '../types';
import { sampleProject } from '../data/sampleProject';
import { countTotal, dbRiserLayout, rowsTotal } from './dbRiser';
import { earthRiserLayout, earthSheetTitles, extraPanels, floorGroups } from './earthRiser';
import { floorExtras, type FloorItem } from './typicalExtras';

const B = 'A', n2 = (i: number) => String(i).padStart(2, '0');
/** A made-up block: an SMDB with two DBs on each of `n` floors, and a corridor DB from the ground floor's EMDB on `some` of them. */
function block(n: number, some: number[], pantry: number[] = []): Project {
  const boards: Board[] = [], feeders: Feeder[] = [];
  const add = (id: string, kind: Board['kind'], up: string | undefined, level: Board['level'], a: number, csa = 16) => {
    boards.push({ id, name: id, kind, ratedCurrentA: a, level, ...(up ? { upstreamId: up } : { sourceKva: 1000, sourceImpedancePct: 5 }) } as Board);
    if (up) feeders.push({ id: `F-${id}`, boardId: up, feedsBoardId: id, name: id, loadKw: 0, demandFactor: 1, powerFactor: 0.9, lengthM: 20, cableCsaMm2: csa, cores: 4, breakerRatingA: a, breakerIcuKa: 36, breakerType: 'MCCB' } as Feeder);
  };
  const g = { building: B, level: 'g' };
  add('MDB-1', 'MDB', undefined, g, 1600);
  add('EMDB-1', 'EMDB', 'MDB-1', g, 250, 120);
  for (let i = 1; i <= n; i++) {
    const at = { building: B, level: 't', ...(i > 1 ? { index: i - 1 } : {}) };
    add(`SMDB-L${n2(i)}`, 'SMDB', 'MDB-1', at, 160, 70);
    // The corridor and pantry boards come before the others in the project: the floor is still told apart by reference.
    if (pantry.includes(i)) add(`DB-PAN-L${n2(i)}`, 'DB', `SMDB-L${n2(i)}`, at, 63);
    add(`DB-L${n2(i)}-1`, 'DB', `SMDB-L${n2(i)}`, at, 63);
    add(`DB-L${n2(i)}-2`, 'DB', `SMDB-L${n2(i)}`, at, 63);
    if (some.includes(i)) add(`DB-COR-L${n2(i)}`, 'DB', 'EMDB-1', at, 40, 10);
  }
  return { ...sampleProject, boards, feeders, ties: [], busRisers: [], drawingSet: undefined, earthingPlan: { riserStyle: 'typical' },
    building: { rooms: [], buildings: [{ id: B, name: 'Block A', levels: [{ id: 'g', name: 'Ground floor', kind: 'ground', heightM: 4.5 }, { id: 't', name: 'Typical', kind: 'typical', heightM: 3.5, count: n }] }] } };
}

describe('boards on some typical floors only', () => {
  const item = (id: string, key = id[0]): FloorItem => ({ id, key, names: [id.replace(/\d+$/, 'xx')] });

  it('takes the common floor from the others, and leaves a floor that differs otherwise', () => {
    const plain = [item('S1'), item('D1')];
    expect(floorExtras([plain, [item('S2'), item('D2')], [item('S3'), item('D3'), item('C3')]])).toEqual([undefined, undefined, { like: 0, ids: ['C3'] }]);
    expect(floorExtras([plain, [item('S2'), item('D2')], [item('S3', 'T'), item('D3'), item('C3')]])[2]).toBeUndefined();
    // As many floors with the board as without it: two groups, not one with exceptions.
    expect(floorExtras([plain, [item('S2'), item('D2'), item('C2')]])).toEqual([undefined, undefined]);
    // Two DBs drawn the same way: the one whose reference the other floors do not have is the further one.
    expect(floorExtras([plain, [item('S2'), item('D2')], [item('S3'), item('X3', 'D'), item('D3')]])[2]).toEqual({ like: 0, ids: ['X3'] });
    // More boards of its own than common ones.
    expect(floorExtras([[item('S1')], [item('S2')], [item('S3'), item('D3'), item('C3')]])[2]).toBeUndefined();
  });

  it('the DB riser keeps one row and lists the boards with their floors', () => {
    const p = block(9, [3, 6, 9], [5]), L = dbRiserLayout(p, B);
    expect(L.rows.map((r) => r.floors.length)).toEqual([1, 9]);
    const row = L.rows[1];
    expect(row.entries.map((e) => [e.ids, e.on])).toEqual([[['SMDB-L01'], undefined], [['DB-COR-L03', 'DB-COR-L06', 'DB-COR-L09'], 'L3, L6, L9']]);
    expect(row.entries[0].kids.map((k) => [k.ids, k.on])).toEqual([[['DB-L01-1', 'DB-L01-2'], undefined], [['DB-PAN-L05'], 'L5']]);
    expect(countTotal(rowsTotal(L.rows))).toBe(p.boards.length);
    expect(L.runs.find((r) => r.mainId === 'EMDB-1')).toMatchObject({ serves: 'L3, L6, L9', breaker: '3× 40 A' });
    const { svg } = dbRiserDrawing(p, B);
    for (const t of ['typical ×9', 'On L3, L6, L9 only', 'On L5 only', 'dashed outline']) expect(svg).toContain(t);
  });

  it('a row with the board on every floor, or on one floor of its own, is as before', () => {
    const all = dbRiserLayout(block(6, [1, 2, 3, 4, 5, 6]), B);
    expect(all.rows.map((r) => r.floors.length)).toEqual([1, 6]);
    expect(all.rows[1].entries.some((e) => e.on)).toBe(false);
    expect(dbRiserDrawing(block(6, []), B).svg).not.toContain('dashed outline');
  });

  it('floor earthing stays on one sheet, the boards after the typical ones and in the schedule', () => {
    const p = block(9, [3, 6, 9], [5]), L = earthRiserLayout(p, B), groups = floorGroups(L).filter((g) => g.typical);
    expect(earthSheetTitles(p, B).floors.filter((t) => t.includes('TYPICAL'))).toEqual(['Floor earthing — Block A — TYPICAL LEVEL-01 TO LEVEL-09']);
    expect(extraPanels(groups[0].floors).map((x) => [x.boards.map((b) => b.board.id), x.to])).toEqual([[['DB-COR-L03', 'DB-COR-L06', 'DB-COR-L09'], undefined], [['DB-PAN-L05'], 'SMDB-L01']]);
    const { svg } = earthFloorDrawing(p, B, {}, 1);
    for (const t of ['ON L3, L6, L9 ONLY', 'DB-COR-Lxx', 'L3, L6, L9 only (3 floors)', 'ON L5 ONLY', 'L5 only (1 floor)', 'SMDB-Lxx earth bar']) expect(svg).toContain(t);
    // The pantry board stands beside the SMDB it is earthed through, before the corridor board.
    expect(svg.indexOf('>DB-PAN-L05<')).toBeLessThan(svg.indexOf('>DB-COR-Lxx<'));
    // Each floor's own panels are untouched: the quantities count every one of them.
    expect(L.floors.flatMap((f) => f.boards)).toHaveLength(p.boards.length - 1);
  });

  it('a floor of its own keeps its panels in their order', () => {
    const p = block(4, [], [2]), L = earthRiserLayout({ ...p, earthingPlan: {} }, B);
    expect(floorGroups(L).every((g) => g.floors.every((f) => !f.extra))).toBe(true);
  });

  it('the busbar and cable riser names the floors of a board that is not on all of them', () => {
    const { nodes, links } = riserLayout(block(18, [3, 6, 9]), B);
    expect(nodes.find((x) => x.board.id === 'DB-COR-L03')).toMatchObject({ count: 3, sub2: 'On L3, L6, L9 only' });
    const smdb = nodes.find((x) => x.board.id === 'SMDB-L01')!, db = nodes.find((x) => x.board.id === 'DB-L01-1')!;
    expect([smdb.sub2, db.sub2]).toEqual([undefined, undefined]);
    // The cable's text is clear of the board names on both sides.
    const link = links.find((l) => l.label && !l.vertical && l.points[0][1] === smdb.y)!, half = (link.label.length * 6) / 2;
    expect(link.labelAt[0] - half).toBeGreaterThan(smdb.x + 20 + `${smdb.title} ×18`.length * 7.2);
    expect(link.labelAt[0] + half).toBeLessThan(db.x - 16);
    // Upright text longer than its line is beside the symbol (half its width is 16), not over it.
    for (const l of links.filter((x) => x.vertical && x.label)) expect(Math.min(...nodes.map((x) => Math.abs(x.x - l.labelAt[0])))).toBeGreaterThan(16);
  });
});
