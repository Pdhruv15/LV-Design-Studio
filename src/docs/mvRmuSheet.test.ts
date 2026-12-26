import { describe, expect, it } from 'vitest';
import { newProject, type Board, type Feeder, type Project } from '../types';
import { cellName } from './sheet';
import { applyMvRmuEdits, buildMvRmuSheet, type MvRmuSheetOptions } from './mvRmuSheet';
import { sameRatingsForAllRmus } from '../model/rmuEdit';

const tx = (id: string, extra: Partial<Board> = {}): Board => ({ id, name: id, kind: 'MDB', sourceKva: 1000, sourceImpedancePct: 6, ...extra });
const load = (boardId: string, kw: number): Feeder => ({ id: `F-${boardId}`, boardId, name: 'Load', loadKw: kw, demandFactor: 1, powerFactor: 1, lengthM: 20, cableCsaMm2: 240, cores: 4, breakerRatingA: 1600, breakerIcuKa: 50, loadType: 'hvac' });
/** Loop 1 (400 A): RMU-1 RRTT (MDB-1, MDB-2), RMU-2 RRT (MDB-3, R2 open), RMU-5 RT. Loop 2: RMU-3 RRT, no transformer. No loop: RMU-4 (MDB-4). */
const base: Project = {
  ...newProject('MV'), voltageV: 433,
  gridSources: [{ id: 'G1', name: 'Grid A', kv: 11, faultKa: 12.4 }],
  boards: [
    tx('MDB-1', { rmu: 'RMU-1', substation: 'SS-1' }), tx('MDB-2', { rmu: 'RMU-1', substation: 'SS-1', sourceKva: 1500 }),
    tx('MDB-3', { rmu: 'RMU-2', substation: 'SS-2' }), tx('MDB-4', { rmu: 'RMU-4', substation: 'SS-4' })
  ],
  feeders: [load('MDB-1', 500), load('MDB-2', 300), load('MDB-3', 200), load('MDB-4', 100)],
  rmus: [
    { name: 'RMU-1', config: 'RRTT', loopId: 'LOOP-1', substation: 'SS-1', ratedKv: 12, ratedA: 630, ikKa: 20, ikDurationS: 3, insulation: 'SF6', tOff: 'fuse', fuseA: 100, owner: 'authority' },
    { name: 'RMU-2', config: 'RRT', loopId: 'LOOP-1', substation: 'SS-2', normallyOpen: 'R2', tOff: 'vcb' },
    { name: 'RMU-5', config: 'RT', loopId: 'LOOP-1', substation: 'SS-5' },
    { name: 'RMU-3', config: 'RRT', loopId: 'LOOP-2', substation: 'SS-3' },
    { name: 'RMU-4', config: 'RRT', substation: 'SS-4', ikKa: 10 }
  ],
  mvLoops: [{ id: 'LOOP-1', name: 'Loop 1', kv: 11, cable: '3C × 240 mm²', ratedA: 400 }, { id: 'LOOP-2', name: 'Loop 2' }]
};
const types = (s: ReturnType<typeof buildMvRmuSheet>) => s.rows.map((r) => (r.type === 'rmu' ? r.rmu.name : r.type === 'loop' ? `loop:${r.loopId ?? ''}` : 'blank'));
const edit = (p: Project, y: number, x: number, value: string, opts: MvRmuSheetOptions = {}) => applyMvRmuEdits(p, buildMvRmuSheet(p, opts), [{ y, x, value }], opts);
const rmu = (p: Project, name: string) => p.rmus!.find((r) => r.name === name)!;
// Rows: 0 label Loop 1, 1 RMU-1, 2 RMU-2, 3 RMU-5, 4 label Loop 2, 5 RMU-3, 6 label NO LOOP, 7 RMU-4, 8 blank.

describe('MV RMUs sheet', () => {
  it('lays out a section per loop with its RMUs, then the RMUs on no loop, a blank row and the total', () => {
    const s = buildMvRmuSheet(base);
    expect(types(s)).toEqual(['loop:LOOP-1', 'RMU-1', 'RMU-2', 'RMU-5', 'loop:LOOP-2', 'RMU-3', 'loop:', 'RMU-4', 'blank']);
    expect(s.data[0].length).toBe(19);
    expect(s.cols.map((c) => c.title)).toHaveLength(19);
    expect(s.groups.map((g) => g.colspan)).toEqual([3, 4, 4, 4, 3]);
    expect(s.data[0][0]).toBe('LOOP 1 — 11 kV · 3C × 240 mm² · 400 A');
    expect(s.data[6][0]).toBe('NO LOOP');
    expect(s.merges.A1).toEqual([19, 1]);
    expect(s.form.title).toBe('SCHEDULE OF RING MAIN UNITS');
    expect(s.form.supplyLine).toBe('11 kV · 2 LOOPS · 5 RMUs');
  });

  it('writes an RMU row with its record, ratings and tee-offs used', () => {
    const s = buildMvRmuSheet(base);
    expect(s.data[1].slice(0, 7)).toEqual(['RMU-1', 'SS-1', 'RRTT', '12', '630', '20 kA · 3 s', 'SF6']);
    expect(s.data[1].slice(9, 15)).toEqual(['—', '—', '2 of 2', 'Switch-fuse', '100', 'Authority']);
    expect(s.data[2][12]).toBe('Breaker + relay');
    expect(s.data[2][13]).toBe('relay not set');
    expect(s.data[2][10]).toBe('R2');
  });

  it('shows the neighbours in ring order, the loop feed at both ends and a dash past a single ring way', () => {
    const s = buildMvRmuSheet(base);
    const feed = 'Grid A (11 kV)';
    expect([s.data[1][7], s.data[1][8]]).toEqual([feed, 'RMU-2']);
    expect([s.data[2][7], s.data[2][8]]).toEqual(['RMU-1', 'RMU-5']);
    expect([s.data[3][7], s.data[3][8]]).toEqual(['RMU-2', '—']); // RT: the ring ends at it
    expect([s.data[5][7], s.data[5][8]]).toEqual([feed, feed]);
  });

  it('works out the fault level against the rating and the ring current with one leg out against the cable', () => {
    const s = buildMvRmuSheet(base);
    expect(s.data[1][15]).toBe('12.4 / 20');
    expect(s.data[7][15]).toBe('12.4 / 10');
    expect(s.data[5][15]).toBe('12.4 / —');
    expect(s.data[1][17]).toMatch(/^\d+\.\d \/ 400$/);
    expect(s.data[5][17]).toBe('—'); // no transformer on Loop 2
  });

  it('says what is wrong in the status and counts the RMUs to check in the total', () => {
    const s = buildMvRmuSheet(base);
    expect(s.data[1][18]).toBe('✓');
    expect(s.data[7][18]).toBe('kA rating below the fault');
    expect(s.data[5][18]).toBe('✓');
    expect(s.totals!.slice(0, 2)).toEqual(['TOTAL', '5 RMUs']);
    expect(s.totals![11]).toBe('4 of 6');
    expect(s.totals![18]).toBe('1 to check');
    expect(s.foot).toMatchObject({ rmus: 5, loops: 2, used: 4, teeOffs: 6, toCheck: 1 });
  });

  it('flags a loop with no normally open point once, on its last RMU in ring order', () => {
    const p: Project = { ...base, rmus: base.rmus!.map((r) => (r.name === 'RMU-2' ? { ...r, normallyOpen: undefined } : r)) };
    const s = buildMvRmuSheet(p);
    expect(s.data[1][18]).toBe('✓');
    expect(s.data[3][18]).toBe('no N/O in Loop 1');
    expect(s.totals![18]).toBe('2 to check');
  });

  it('flags too many transformers on the tee-offs and a low kV', () => {
    const p: Project = { ...base, boards: [...base.boards, tx('MDB-5', { rmu: 'RMU-2' }), tx('MDB-6', { rmu: 'RMU-2' })], rmus: base.rmus!.map((r) => (r.name === 'RMU-1' ? { ...r, ratedKv: 6.6 } : r)) };
    const s = buildMvRmuSheet(p);
    expect(s.data[2][18]).toBe('too many tee-offs used');
    expect(s.data[1][18]).toBe('kV below the supply');
  });

  it('greys the worked-out cells and says which cells can be edited', () => {
    const s = buildMvRmuSheet(base);
    const ed = (y: number) => s.cols.map((_, x) => x).filter((x) => s.editable(y, x));
    expect(ed(0)).toEqual([]);
    expect(ed(1)).toEqual([0, 2, 3, 4, 5, 6, 10, 12, 13, 14]); // fed: no substation; fuse: fuse list
    expect(ed(2)).toEqual([0, 2, 3, 4, 5, 6, 10, 12, 14]); // breaker: relay text only
    expect(ed(3)).toEqual([0, 1, 2, 3, 4, 5, 6, 12, 14]); // RT: no N/O
    expect(ed(5)).toEqual([0, 1, 2, 3, 4, 5, 6, 10, 12, 14]); // feeds nothing: substation
    expect(ed(8)).toEqual([0]);
    for (const x of [1, 7, 8, 11, 15, 16, 17]) expect(s.styles[cellName(x, 1)]).toContain('#eef1f5');
    expect(s.styles[cellName(10, 3)]).toContain('#eef1f5');
    expect(s.styles[cellName(0, 0)]).toContain('font-weight:700');
  });

  it('shows a 1 s duration the app assumes as a default', () => {
    const s = buildMvRmuSheet(base);
    expect(s.data[7][5]).toBe('10 kA · 1 s');
    expect(s.styles[cellName(5, 7)]).toContain('#9aa6b8');
  });

  it('shows only one loop, or only the RMUs on no loop', () => {
    expect(types(buildMvRmuSheet(base, { loop: 'LOOP-2' }))).toEqual(['loop:LOOP-2', 'RMU-3', 'blank']);
    expect(types(buildMvRmuSheet(base, { loop: '' }))).toEqual(['loop:', 'RMU-4', 'blank']);
    expect(buildMvRmuSheet(base, { loop: 'LOOP-1' }).shape).not.toBe(buildMvRmuSheet(base).shape);
  });

  it('a project with no loops has no label rows', () => {
    const p: Project = { ...base, mvLoops: undefined, rmus: base.rmus!.map(({ loopId: _l, ...r }) => r) };
    const s = buildMvRmuSheet(p);
    expect(s.rows.some((r) => r.type === 'loop')).toBe(false);
    expect(s.rows.filter((r) => r.type === 'rmu')).toHaveLength(5);
    expect(s.form.supplyLine).toBe('11 kV · 5 RMUs');
  });

  it('lists RMUs only named on a board', () => {
    const p: Project = { ...base, boards: [...base.boards, tx('MDB-9', { rmu: 'RMU-9' })] };
    const names = buildMvRmuSheet(p).rows.flatMap((r) => (r.type === 'rmu' ? [r.rmu.name] : []));
    expect(names).toContain('RMU-9');
    expect(names).toHaveLength(6);
  });
});

describe('MV RMUs edits', () => {
  it('renames an RMU through the Edit RMU save, and refuses a name another has', () => {
    const r = edit(base, 1, 0, 'RMU-A');
    expect(r.project.boards.map((b) => b.rmu)).toEqual(['RMU-A', 'RMU-A', 'RMU-2', 'RMU-4']);
    expect(r.messages).toEqual(['Renamed RMU-1 to RMU-A (undo with ⌘Z)']);
    const bad = edit(base, 1, 0, 'rmu-2');
    expect(bad.rejected).toEqual(['rmu-2 is already an RMU']);
    expect(bad.project).toBe(base);
  });

  it('sets the ratings from their lists', () => {
    let p = edit(base, 5, 3, '24').project;
    p = edit(p, 5, 4, '800').project;
    p = edit(p, 5, 5, '25 kA · 3 s').project;
    p = edit(p, 5, 6, 'Eco-gas').project;
    p = edit(p, 5, 12, 'Switch-fuse').project;
    p = edit(p, 5, 14, 'Consumer').project;
    expect(rmu(p, 'RMU-3')).toMatchObject({ ratedKv: 24, ratedA: 800, ikKa: 25, ikDurationS: 3, insulation: 'eco-gas', tOff: 'fuse', owner: 'consumer' });
    expect(edit(p, 5, 3, '').project.rmus!.find((r) => r.name === 'RMU-3')!.ratedKv).toBeUndefined();
  });

  it('sets the fuse and drops it when the device changes to a breaker', () => {
    const p = edit(base, 1, 13, '63').project;
    expect(rmu(p, 'RMU-1').fuseA).toBe(63);
    const q = edit(p, 1, 12, 'Breaker + relay').project;
    expect(rmu(q, 'RMU-1')).toMatchObject({ tOff: 'vcb' });
    expect(rmu(q, 'RMU-1').fuseA).toBeUndefined();
  });

  it('sets the substation of an RMU that feeds no transformer', () => {
    expect(rmu(edit(base, 5, 1, 'SS-1').project, 'RMU-3').substation).toBe('SS-1');
  });

  it('changes the configuration, and refuses one with too few tee-offs', () => {
    expect(rmu(edit(base, 5, 2, 'RRTTT').project, 'RMU-3').config).toBe('RRTTT');
    const r = edit(base, 1, 2, 'RRT');
    expect(r.rejected).toEqual(['RRT has too few tee-offs for 2 transformers']);
    expect(edit(base, 1, 2, 'XYZ').rejected).toEqual(['RMU-1: XYZ is not an RMU configuration']);
  });

  it('sets the normally open point and clears the other one on the loop', () => {
    const p = edit(base, 1, 10, 'R1').project;
    expect(rmu(p, 'RMU-1').normallyOpen).toBe('R1');
    expect(rmu(p, 'RMU-2').normallyOpen).toBeUndefined();
    expect(rmu(edit(base, 2, 10, '—').project, 'RMU-2').normallyOpen).toBeUndefined();
    expect(edit(base, 1, 10, 'R3').rejected).toEqual(['RMU-1: Normally open is R1, R2 or —']);
  });

  it('does not edit the N/O of an RMU with one ring way', () => {
    expect(edit(base, 3, 10, 'R1').project).toBe(base);
  });

  it('refuses a rating that makes no sense, with the reason', () => {
    expect(edit(base, 1, 3, '11').rejected).toEqual(['RMU-1: Rated voltage is 12, 24, 36 kV']);
    expect(edit(base, 1, 4, '-5').rejected).toEqual(['RMU-1: Busbar current must be more than 0']);
    expect(edit(base, 1, 5, '20 kA · 2 s').rejected).toEqual(['RMU-1: Short-time duration is 1 s or 3 s']);
    expect(edit(base, 1, 5, 'much').rejected).toEqual(['RMU-1: Enter the short-time rating as 20 kA · 1 s']);
    expect(edit(base, 1, 6, 'oil').rejected).toEqual(['RMU-1: oil is not an insulation type']);
    expect(edit(base, 1, 13, '0').rejected).toEqual(['RMU-1: Fuse rating must be more than 0']);
  });

  it('takes a short-time rating typed as a bare number or with a dot', () => {
    const p = edit(base, 5, 5, '31.5').project;
    expect(rmu(p, 'RMU-3')).toMatchObject({ ikKa: 31.5 });
    expect(rmu(edit(p, 5, 5, '31.5 kA · 3 s').project, 'RMU-3').ikDurationS).toBe(3);
  });

  it('pins the assumed 1 s duration when the same text is picked', () => {
    const r = edit(base, 7, 5, '10 kA · 1 s');
    expect(rmu(r.project, 'RMU-4').ikDurationS).toBe(1);
  });

  it('skips a value equal to the one shown', () => {
    expect(edit(base, 1, 3, '12').project).toBe(base);
  });

  it('adds an RMU from the blank row in the first substation, and on the loop being shown', () => {
    const r = edit(base, 8, 0, 'RMU-10');
    expect(rmu(r.project, 'RMU-10')).toMatchObject({ config: 'RRT' });
    expect(rmu(r.project, 'RMU-10').substation).toBeDefined();
    expect(r.messages).toEqual(['Added RMU-10 (RRT, no transformer yet) (undo with ⌘Z)']);
    const onLoop = edit(base, 2, 0, 'RMU-11', { loop: 'LOOP-2' });
    expect(rmu(onLoop.project, 'RMU-11').loopId).toBe('LOOP-2');
    const taken = edit(base, 8, 0, 'rmu-1');
    expect(taken.rejected).toEqual(['rmu-1 is already an RMU']);
  });

  it('applies several edits of one batch to a row renamed in it', () => {
    const s = buildMvRmuSheet(base);
    const r = applyMvRmuEdits(base, s, [{ y: 5, x: 0, value: 'RMU-C' }, { y: 5, x: 3, value: '36' }]);
    expect(rmu(r.project, 'RMU-C')).toMatchObject({ ratedKv: 36 });
  });
});

describe('Same ratings for all RMUs', () => {
  it('copies the ratings of one RMU to the others, one change', () => {
    const r = sameRatingsForAllRmus(base, 'RMU-1');
    expect(r.message).toBe('Ratings of RMU-1 copied to 4 RMUs (undo with ⌘Z)');
    for (const n of ['RMU-2', 'RMU-3', 'RMU-4', 'RMU-5']) expect(rmu(r.project, n)).toMatchObject({ ratedKv: 12, ratedA: 630, ikKa: 20, ikDurationS: 3, insulation: 'SF6', tOff: 'fuse', fuseA: 100 });
    expect(rmu(r.project, 'RMU-2').normallyOpen).toBe('R2');
    expect(rmu(r.project, 'RMU-2').config).toBe('RRT');
  });

  it('says so when nothing changes, and when the RMU has no record', () => {
    const once = sameRatingsForAllRmus(base, 'RMU-1').project;
    expect(sameRatingsForAllRmus(once, 'RMU-1')).toMatchObject({ project: once, message: 'Every RMU already has the ratings of RMU-1' });
    expect(sameRatingsForAllRmus(base, 'NOPE').problem).toBe('NOPE has no ratings to copy');
  });
});
