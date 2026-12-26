import { describe, expect, it } from 'vitest';
import { newProject, type Board, type Feeder, type Project } from '../types';
import { cellName, STYLE } from './sheet';
import { applyMvLoopEdits, buildMvLoopSheet, loopFeedChoices } from './mvLoopSheet';

const tx = (id: string, extra: Partial<Board> = {}): Board => ({ id, name: id, kind: 'MDB', sourceKva: 1000, sourceImpedancePct: 6, ...extra });
const load = (boardId: string, kw: number): Feeder => ({ id: `F-${boardId}`, boardId, name: 'Load', loadKw: kw, demandFactor: 1, powerFactor: 1, lengthM: 20, cableCsaMm2: 240, cores: 4, breakerRatingA: 1600, breakerIcuKa: 50, loadType: 'hvac' });
/** Loop A (400 A, 3C × 240): RMU-1 (MDB-1, MDB-2), RMU-2 (MDB-3) with R2 normally open. Loop B: RMU-3 (MDB-4), no N/O. Loop C: empty. Two grid sources, one MV source. */
const base: Project = {
  ...newProject('MV'), voltageV: 400,
  gridSources: [{ id: 'G1', name: 'Grid A', kv: 11, faultKa: 12.4 }, { id: 'G2', name: 'Grid B', kv: 11, faultKa: 10 }],
  boards: [
    tx('MDB-1', { rmu: 'RMU-1', substation: 'SS-1' }), tx('MDB-2', { rmu: 'RMU-1', substation: 'SS-1' }),
    tx('MDB-3', { rmu: 'RMU-2', substation: 'SS-2' }), tx('MDB-4', { rmu: 'RMU-3', substation: 'SS-3' })
  ],
  feeders: [load('MDB-1', 500), load('MDB-2', 300), load('MDB-3', 200), load('MDB-4', 600)],
  rmus: [
    { name: 'RMU-1', config: 'RRTT', loopId: 'LOOP-1', substation: 'SS-1' },
    { name: 'RMU-2', config: 'RRT', loopId: 'LOOP-1', substation: 'SS-2', normallyOpen: 'R2' },
    { name: 'RMU-3', config: 'RRT', loopId: 'LOOP-2', substation: 'SS-3' }
  ],
  mvLoops: [
    { id: 'LOOP-1', name: 'Loop A', kv: 11, cable: '3C × 240 mm²', ratedA: 400, lengthM: 1850 },
    { id: 'LOOP-2', name: 'Loop B', ratedA: 38, feedKind: 'mv-switchboard', section: 'B', sourceId: 'G2' },
    { id: 'LOOP-3', name: 'Loop C' }
  ],
  mvSources: [{ id: 'MVS-1', name: 'Genset 1', kind: 'generator', kva: 2000 }]
};
const edit = (p: Project, y: number, x: number, value: string) => applyMvLoopEdits(p, buildMvLoopSheet(p), [{ y, x, value }]);
const loop = (p: Project, id: string) => p.mvLoops!.find((l) => l.id === id)!;
// Rows: 0 Loop A, 1 Loop B, 2 Loop C, 3 blank.

describe('MV loops sheet', () => {
  it('has a row per named loop and a blank row; the unnamed default rings are not rows', () => {
    const s = buildMvLoopSheet(base);
    expect(s.rows.map((r) => (r.type === 'loop' ? r.loop.loopId : 'blank'))).toEqual(['LOOP-1', 'LOOP-2', 'LOOP-3', 'blank']);
    expect(s.cols).toHaveLength(16);
    expect(s.groups.map((g) => g.colspan)).toEqual([5, 4, 3, 2, 2]);
    expect(buildMvLoopSheet({ ...base, mvLoops: undefined }).rows.map((r) => r.type)).toEqual(['blank']);
  });

  it('writes the loop: feed, section, cable, what is on it, the ring currents and the N/O', () => {
    const s = buildMvLoopSheet(base);
    expect(s.data[0].slice(0, 11)).toEqual(['Loop A', 'Open ring', 'Grid A', '—', '11', '3C × 240 mm²', '400', '1,850', '—', '2', '2']);
    expect(s.data[0][11]).toBe('1,000');
    expect(s.data[0][12]).toMatch(/^\d+\.\d \/ \d+\.\d$/);
    expect(s.data[0][13]).toMatch(/^\d+\.\d$/);
    expect(s.data[0][14]).toBe('RMU-2 R2');
    expect(s.data[1].slice(0, 4)).toEqual(['Loop B', 'Open ring', 'Grid B · MV switchboard', 'B']);
    expect(s.data[1][12]).toBe('—');
    expect(s.data[1][14]).toBe('—');
    expect(s.data[2].slice(8, 15)).toEqual(['—', '0', '0', '—', '—', '—', '—']);
  });

  it('shows a loop kV that is not stored muted, and the section as a grey dash unless fed from the MV switchboard', () => {
    const s = buildMvLoopSheet(base);
    expect(s.data[1][4]).toBe('11');
    expect(s.styles[cellName(4, 1)]).toBe(STYLE.muted);
    expect(s.styles[cellName(4, 0)]).toBeUndefined();
    expect(s.styles[cellName(3, 0)]).toBe(STYLE.calc);
    expect(s.styles[cellName(3, 1)]).toBeUndefined();
  });

  it('says what is wrong in the status: no N/O, one leg out over the cable, a tick', () => {
    const s = buildMvLoopSheet(base);
    expect(s.data[0][15]).toBe('✓');
    expect(s.data[1][15]).toBe('one leg out near cable rating'); // 600 kW is about 31.5 A: 83 % of 38 A
    const over = buildMvLoopSheet({ ...base, mvLoops: base.mvLoops!.map((l) => (l.id === 'LOOP-2' ? { ...l, ratedA: 10 } : l)) });
    expect(over.data[1][15]).toBe('one leg out over cable');
    const noNop = buildMvLoopSheet({ ...base, rmus: base.rmus!.map((r) => ({ ...r, normallyOpen: undefined })) });
    expect(noNop.data[0][15]).toBe('no N/O');
    expect(s.data[2][15]).toBe('—');
  });

  it('lists what a loop can be fed from and reads the current feed back as its label', () => {
    expect(loopFeedChoices(base).map((c) => c.label)).toEqual(['Grid A', 'Grid B', 'Grid A · MV switchboard', 'Grid B · MV switchboard', 'Genset 1 (Genset)', 'MDB-1 (1000 kVA)', 'MDB-2 (1000 kVA)', 'MDB-3 (1000 kVA)', 'MDB-4 (1000 kVA)']);
    const fed = { ...base, mvLoops: [{ id: 'L', name: 'X', feedKind: 'mv-source' as const, mvSourceId: 'MVS-1' }, { id: 'M', name: 'Y', feedKind: 'transformer' as const }] };
    const s = buildMvLoopSheet(fed);
    expect([s.data[0][2], s.data[1][2]]).toEqual(['Genset 1 (Genset)', '—']);
  });

  it('is editable in the loop columns only: not the worked-out ones, the section off the MV switchboard, or a dash', () => {
    const s = buildMvLoopSheet(base);
    expect([0, 1, 2, 4, 5, 6, 7].every((x) => s.editable(0, x))).toBe(true);
    expect([8, 9, 10, 11, 12, 13, 14, 15].some((x) => s.editable(0, x))).toBe(false);
    expect(s.editable(0, 3)).toBe(false);
    expect(s.editable(1, 3)).toBe(true);
    expect(s.editable(3, 0)).toBe(true);
    expect(s.editable(3, 1)).toBe(false);
  });

  it('edits name, kV, cable, rated A and length through updateMvLoop', () => {
    expect(loop(edit(base, 0, 0, 'Ring 1').project, 'LOOP-1').name).toBe('Ring 1');
    expect(loop(edit(base, 0, 4, '22').project, 'LOOP-1').kv).toBe(22);
    expect(loop(edit(base, 0, 5, '3C × 300 mm²').project, 'LOOP-1').cable).toBe('3C × 300 mm²');
    expect(loop(edit(base, 0, 6, '630 A').project, 'LOOP-1').ratedA).toBe(630);
    expect(loop(edit(base, 0, 7, '2,100').project, 'LOOP-1').lengthM).toBe(2100);
    expect(loop(edit(base, 0, 6, '').project, 'LOOP-1').ratedA).toBeUndefined();
    expect(loop(edit(base, 1, 4, '11').project, 'LOOP-2').kv).toBe(11); // pins the shown default
    const bad = edit(base, 0, 6, '-4');
    expect(bad.project).toBe(base);
    expect(bad.rejected[0]).toMatch(/RATED A must be more than 0/);
  });

  it('changes the feed as the old Feed type and Source / Bus lists did', () => {
    const toGen = loop(edit(base, 0, 2, 'Genset 1 (Genset)').project, 'LOOP-1');
    expect(toGen).toMatchObject({ feedKind: 'mv-source', mvSourceId: 'MVS-1' });
    expect(toGen.sourceId).toBeUndefined();
    const toTx = loop(edit(base, 1, 2, 'MDB-3 (1000 kVA)').project, 'LOOP-2');
    expect(toTx).toMatchObject({ feedKind: 'transformer', txBoardId: 'MDB-3' });
    expect(toTx.section).toBeUndefined();
    expect(toTx.sourceId).toBeUndefined();
    const toBus = loop(edit(base, 0, 2, 'Grid B · MV switchboard').project, 'LOOP-1');
    expect(toBus).toMatchObject({ feedKind: 'mv-switchboard', sourceId: 'G2', section: 'A' });
    const toGrid = loop(edit(base, 1, 2, 'Grid A').project, 'LOOP-2');
    expect(toGrid).toMatchObject({ feedKind: 'grid' });
    expect(toGrid.sourceId).toBeUndefined();
    expect(toGrid.section).toBeUndefined();
    expect(edit(base, 0, 2, 'Nowhere').rejected[0]).toMatch(/not a source/);
    expect(edit(base, 0, 2, '—').project).toBe(base);
  });

  it('edits the section of a loop on the MV switchboard', () => {
    expect(loop(edit(base, 1, 3, 'A').project, 'LOOP-2').section).toBe('A');
    expect(edit(base, 1, 3, 'C').rejected[0]).toMatch(/section is A or B/);
  });

  it('a name typed in the blank row adds a loop', () => {
    const r = edit(base, 3, 0, 'Loop D');
    expect(r.project.mvLoops!.map((l) => l.name)).toEqual(['Loop A', 'Loop B', 'Loop C', 'Loop D']);
    expect(r.project.mvLoops![3].id).toBe('LOOP-4');
    expect(edit(base, 3, 0, '').project).toBe(base);
  });
});
