import { describe, expect, it } from 'vitest';
import type { Board, Project } from '../types';
import { sampleProject } from '../data/sampleProject';
import {
  allCount, boardFacts, filterBoards, filterOptions, filterValueLabel, groupByFloor, naturalCompare, screenBoardOrder, screenOrder, searchBoards
} from './scheduleBoardFilter';
import { emergencyRank, scheduleBoardOrder, scheduleGroups } from './scheduleGroups';

const levels = [
  { id: 'g', name: 'Ground floor', kind: 'ground' as const, heightM: 4 },
  { id: 'f1', name: 'First floor', kind: 'other' as const, heightM: 3.5 },
  { id: 'f2', name: 'Second floor', kind: 'other' as const, heightM: 3.5 }
];
const board = (id: string, level: string | undefined, upstreamId: string, over: Partial<Board> = {}): Board =>
  ({ id, name: `Board ${id}`, upstreamId, kind: 'DB', ...(level ? { level: { building: 'A', level } } : {}), ...over });
/** DB-10 (second floor), DB-2 (first), DB-1 (first, existing), DB-GF1 (ground, fed from SMDB-2), DB-X (no floor). */
const boards: Board[] = [
  board('DB-10', 'f2', 'SMDB-1'), board('DB-2', 'f1', 'SMDB-1'), board('DB-1', 'f1', 'SMDB-2', { existing: {} as Board['existing'] }),
  board('DB-GF1', 'g', 'SMDB-2'), board('DB-X', undefined, 'SMDB-1')
];
const project = (b: Board[], buildings = 1): Project => ({
  ...sampleProject, boards: b,
  building: { buildings: [{ id: 'A', name: 'Tower A', levels }, ...(buildings > 1 ? [{ id: 'B', name: 'Tower B', levels: [{ id: 'g', name: 'Ground', kind: 'ground' as const, heightM: 4 }] }] : [])], rooms: [] }
});
const facts = (b = boards, incomplete: string[] = [], failing: string[] = [], p = project(b)) => boardFacts(p, b, new Set(incomplete), new Set(failing));
const ids = (f: { board: Board }[]) => f.map((x) => x.board.id);

describe('number order', () => {
  it('sorts naturally: DB-2 before DB-10, DB-1 before DB-GF1', () => {
    expect(naturalCompare('DB-2', 'DB-10')).toBeLessThan(0);
    expect(ids(screenOrder(boards).map((board) => ({ board })))).toEqual(['DB-1', 'DB-2', 'DB-10', 'DB-GF1', 'DB-X']);
    const many = Array.from({ length: 83 }, (_, i) => board(`DB-${83 - i}`, 'f1', 'SMDB-1'));
    expect(screenOrder(many).map((b) => b.id).slice(0, 3)).toEqual(['DB-1', 'DB-2', 'DB-3']);
    expect(screenOrder(many)[82].id).toBe('DB-83');
  });

  it('leaves the supply order of scheduleBoardOrder alone and orders the tabs by number', () => {
    const p = { ...sampleProject, boards: [...sampleProject.boards, board('DB-0', undefined, 'SMDB-GF')] };
    const g = scheduleGroups(p);
    expect(scheduleBoardOrder(g).map((b) => b.id)).toEqual(['MDB-1', 'SMDB-GF', 'SMDB-FF', ...g.db.map((b) => b.id), 'MCC-1']);
    expect(screenBoardOrder(g).map((b) => b.id)).toEqual(['MDB-1', 'SMDB-FF', 'SMDB-GF', 'DB-0', 'DB-GF1', 'MCC-1']);
  });
});

describe('emergency tab ranking', () => {
  const kinds = (id: string, kind: Board['kind'], up: string) => board(id, undefined, up, { kind });
  const emg = [
    kinds('EDB-2', 'DB', 'ESMDB-10'), kinds('EMCC-1', 'MCC', 'EMDB-2'), kinds('ESMDB-10', 'SMDB', 'EMDB-2'), kinds('EDB-10', 'DB', 'ESMDB-2'),
    kinds('ESMDB-2', 'SMDB', 'EMDB-2'), kinds('EMDB-2', 'EMDB', 'MDB-1'), kinds('LV-EMDB-1', 'LV-EMDB' as Board['kind'], 'MDB-1')
  ];
  const p: Project = { ...sampleProject, boards: [...sampleProject.boards.filter((b) => b.id === 'MDB-1'), ...emg] };

  it('ranks EMDB, ESMDB, EDB, MCC, number order inside a rank, on the Emergency tab only', () => {
    const ids2 = (l: Board[]) => l.map((b) => b.id);
    expect(ids2(screenOrder(emg, p, 'emg'))).toEqual(['LV-EMDB-1', 'EMDB-2', 'ESMDB-2', 'ESMDB-10', 'EDB-2', 'EDB-10', 'EMCC-1']);
    expect(ids2(screenOrder(emg, p, 'db'))).toEqual(['EDB-2', 'EDB-10', 'EMCC-1', 'EMDB-2', 'ESMDB-2', 'ESMDB-10', 'LV-EMDB-1']);
    expect(ids2(screenOrder(emg))).toEqual(ids2(screenOrder(emg, p, 'db')));
    expect(emergencyRank(p, emg[5])).toBeLessThan(emergencyRank(p, emg[2]));
  });

  it('uses the ranking for the facts (row buttons, list) and the ribbon order', () => {
    expect(ids(boardFacts(p, emg, new Set(), new Set(), 'emg'))[0]).toBe('LV-EMDB-1');
    expect(ids(boardFacts(p, emg, new Set(), new Set()))[0]).toBe('EDB-2');
    const emgIds = screenBoardOrder(scheduleGroups(p), p).map((b) => b.id).filter((i) => emg.some((b) => b.id === i));
    expect(emgIds).toEqual(['LV-EMDB-1', 'EMDB-2', 'ESMDB-2', 'ESMDB-10', 'EDB-2', 'EDB-10', 'EMCC-1']);
  });
});

describe('filters and counts', () => {
  it('filters by floor, fed from, status, new / existing', () => {
    const f = facts(boards, ['DB-2', 'DB-1'], ['DB-10']);
    expect(ids(filterBoards(f, { floor: 'A/f1/0' }))).toEqual(['DB-1', 'DB-2']);
    expect(ids(filterBoards(f, { fedFrom: 'SMDB-2' }))).toEqual(['DB-1', 'DB-GF1']);
    expect(ids(filterBoards(f, { status: 'notFilled' }))).toEqual(['DB-1', 'DB-2']);
    expect(ids(filterBoards(f, { status: 'fails' }))).toEqual(['DB-10']);
    expect(ids(filterBoards(f, { status: 'done' }))).toEqual(['DB-GF1', 'DB-X']);
    expect(ids(filterBoards(f, { existing: 'existing' }))).toEqual(['DB-1']);
    expect(ids(filterBoards(f, { floor: 'A/f1/0', fedFrom: 'SMDB-1' }))).toEqual(['DB-2']);
  });

  it('counts each choice within the other chosen filters, with the not-filled count', () => {
    const f = facts(boards, ['DB-2', 'DB-1', 'DB-10']);
    const o = filterOptions(f, { fedFrom: 'SMDB-1' });
    // Floor counts inside "fed from SMDB-1" only.
    expect(o.floor.map((x) => [x.label, x.count, x.notFilled])).toEqual([['Ground floor', 0, 0], ['First floor', 1, 1], ['Second floor', 1, 1], ['No floor', 1, 0]]);
    // Fed from counts ignore the fed-from choice itself.
    expect(o.fedFrom.map((x) => [x.label, x.count, x.notFilled])).toEqual([['SMDB-1', 3, 2], ['SMDB-2', 2, 1]]);
    expect(allCount(f, { fedFrom: 'SMDB-1' }, 'fedFrom')).toBe(5);
    expect(filterOptions(f, { floor: 'A/f1/0' }).status.map((x) => [x.label, x.count])).toEqual([['Not filled', 2], ['Fails a check', 0], ['Done', 0]]);
  });

  it('shows Building and New / existing only when there is more than one value', () => {
    expect(filterOptions(facts(boards.map((b) => ({ ...b, existing: undefined })))).existing).toEqual([]);
    expect(filterOptions(facts()).building).toEqual([]);
    expect(filterOptions(facts()).existing.map((x) => [x.label, x.count])).toEqual([['New', 4], ['Existing', 1]]);
    const two = [...boards.slice(0, 2), { ...board('DB-B', 'g', 'SMDB-1'), level: { building: 'B', level: 'g' } }];
    const o = filterOptions(facts(two, [], [], project(two, 2)));
    expect(o.building.map((x) => [x.label, x.count])).toEqual([['Tower A', 2], ['Tower B', 1]]);
  });

  it('names a chosen filter for its tag', () => {
    const f = facts();
    expect(filterValueLabel(f, { floor: 'A/f2/0' }, 'floor')).toBe('Second floor');
    expect(filterValueLabel(f, { status: 'fails' }, 'status')).toBe('Fails a check');
    expect(filterValueLabel(f, { fedFrom: 'SMDB-2' }, 'fedFrom')).toBe('SMDB-2');
  });
});

describe('search and floor groups', () => {
  it('matches number, name or room', () => {
    const f = facts();
    expect(ids(searchBoards(f, '10'))).toEqual(['DB-10']);
    expect(ids(searchBoards(f, 'board db-gf'))).toEqual(['DB-GF1']);
    expect(ids(searchBoards(f, 'pump', (id) => id === 'DB-2' ? ['Pump room'] : []))).toEqual(['DB-2']);
    expect(ids(searchBoards(f, '  '))).toEqual(ids(f));
    expect(searchBoards(f, 'zzz')).toEqual([]);
  });

  it('groups by floor, bottom to top, no floor last, each in number order', () => {
    const g = groupByFloor(facts());
    expect(g.map((x) => [x.label, ids(x.items)])).toEqual([['Ground floor', ['DB-GF1']], ['First floor', ['DB-1', 'DB-2']], ['Second floor', ['DB-10']], ['No floor', ['DB-X']]]);
  });
});
