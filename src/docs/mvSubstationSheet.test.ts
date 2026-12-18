import { describe, expect, it } from 'vitest';
import { newProject, type Board, type Feeder, type Project } from '../types';
import { cellName } from './sheet';
import { applyMvSubstationEdits, buildMvSubstationSheet } from './mvSubstationSheet';

const tx = (id: string, extra: Partial<Board> = {}): Board => ({ id, name: id, kind: 'MDB', sourceKva: 1000, sourceImpedancePct: 6, ...extra });
const load = (boardId: string, kw: number): Feeder => ({ id: `F-${boardId}`, boardId, name: 'Load', loadKw: kw, demandFactor: 1, powerFactor: 1, lengthM: 20, cableCsaMm2: 240, cores: 4, breakerRatingA: 1600, breakerIcuKa: 50, loadType: 'hvac' });
/** Loop 1: SS-1 (RMU-1 RRTT: MDB-1, MDB-2) and SS-2 (RMU-2 RRT: MDB-3). Loop 2: SS-3 (RMU-3 RRT, no transformer yet). Nothing: SS-4 (RMU-4: MDB-4). */
const base: Project = {
  ...newProject('MV'), voltageV: 433,
  gridSources: [{ id: 'G1', name: 'Grid A', kv: 11 }] as Project['gridSources'],
  boards: [
    tx('MDB-1', { rmu: 'RMU-1', substation: 'SS-1' }), tx('MDB-2', { rmu: 'RMU-1', substation: 'SS-1', sourceKva: 1500 }),
    tx('MDB-3', { rmu: 'RMU-2', substation: 'SS-2' }), tx('MDB-4', { rmu: 'RMU-4', substation: 'SS-4' })
  ],
  feeders: [load('MDB-1', 500), load('MDB-2', 300), load('MDB-3', 200), load('MDB-4', 100)],
  rmus: [
    { name: 'RMU-1', config: 'RRTT', loopId: 'LOOP-1', substation: 'SS-1' }, { name: 'RMU-2', config: 'RRT', loopId: 'LOOP-1', substation: 'SS-2' },
    { name: 'RMU-3', config: 'RRT', loopId: 'LOOP-2', substation: 'SS-3' }, { name: 'RMU-4', config: 'RRT', substation: 'SS-4' }
  ],
  mvLoops: [{ id: 'LOOP-1', name: 'Loop 1', kv: 11, cable: '3C × 240 mm²', ratedA: 400 }, { id: 'LOOP-2', name: 'Loop 2' }],
  mvSources: [{ id: 'MVS-1', name: 'Genset 1', kind: 'generator', kva: 2000, units: 3, nPlusOne: true, xdPct: 15 }]
};
const noLoops: Project = { ...base, mvLoops: undefined, rmus: base.rmus!.map(({ loopId: _l, ...r }) => r) };
const types = (s: ReturnType<typeof buildMvSubstationSheet>) => s.rows.map((r) => (r.type === 'tx' ? `tx:${r.sub.name}:${r.tx?.boardId ?? '-'}` : r.type));
const at = (s: ReturnType<typeof buildMvSubstationSheet>, y: number, x: number) => s.data[y][x];
const edit = (p: Project, y: number, x: number, value: string, opts?: Parameters<typeof buildMvSubstationSheet>[1]) => {
  const s = buildMvSubstationSheet(p, opts);
  return applyMvSubstationEdits(p, s, [{ y, x, value }]);
};

describe('MV substations sheet', () => {
  it('lays out a section per loop with a label row, its transformer rows and a loop total, then the rest', () => {
    const s = buildMvSubstationSheet(base);
    expect(types(s)).toEqual([
      'loop', 'tx:SS-1:MDB-1', 'tx:SS-1:MDB-2', 'tx:SS-2:MDB-3', 'loopTotal',
      'loop', 'tx:SS-3:-', 'loopTotal',
      'loop', 'tx:SS-4:MDB-4', 'loopTotal', 'blank'
    ]);
    expect(s.data[0].length).toBe(18);
    expect(s.cols.length).toBe(18);
    expect(s.groups.map((g) => g.colspan)).toEqual([2, 2, 4, 3, 6, 1]);
    expect(at(s, 0, 0)).toBe('LOOP 1 — 11 kV · 3C × 240 mm² · 400 A');
    expect(at(s, 5, 0)).toBe('LOOP 2');
    expect(at(s, 8, 0)).toBe('NO LOOP');
    expect(s.merges.A1).toEqual([18, 1]);
  });

  it('draws a transformer row with its rating, ratio, feed and loading, and the substation totals once', () => {
    const s = buildMvSubstationSheet(base);
    expect(s.data[1].slice(0, 11)).toEqual(['SS-1', '1', 'RMU-1', 'RRTT', 'T1', 'TX-1', '1000', '11 / 0.433', 'MDB-1', '500', '50.0 %']);
    expect(at(s, 2, 6)).toBe('1500');
    expect(at(s, 1, 11)).toBe('2,500'); // installed
    expect(at(s, 1, 17)).toBe('✓');
    expect(at(s, 3, 0)).toBe('SS-2');
    expect(at(s, 3, 1)).toBe('2');
    // the rows of the substation below the first hold nothing in the merged cells
    expect(at(s, 2, 0)).toBe('');
    expect(at(s, 2, 11)).toBe('');
  });

  it('totals each loop and the whole form', () => {
    const s = buildMvSubstationSheet(base);
    expect(at(s, 4, 0)).toBe('TOTAL LOOP 1');
    expect(at(s, 4, 9)).toBe('1,000');
    expect(at(s, 4, 11)).toBe('3,500');
    expect(at(s, 4, 13)).toBe('1,000');
    expect(at(s, 4, 14)).toBe('28.6 %');
    expect(s.merges.A5).toEqual([9, 1]);
    expect(s.totals![0]).toBe('TOTAL · 4 SUBSTATIONS');
    expect(s.totals![11]).toBe('4,500');
    expect(s.totals![13]).toBe('1,100');
    expect(s.totals![14]).toBe('24.4 %');
    expect(s.totals![17]).toMatch(/to check$/); // SS-2, SS-3 and SS-4 have a single unit or none
    expect(s.foot).toMatchObject({ installedKva: 4500, demandKva: 1100, limitPct: expect.any(Number) });
    expect(s.foot.standby).toBe('3 × 2,000 kVA gensets, N+1, firm 4,000 kVA');
  });

  it('merges the substation over its rows and the RMU over its transformers', () => {
    const s = buildMvSubstationSheet(base);
    for (const x of [0, 1, 11, 12, 13, 14, 15, 16, 17]) expect(s.merges[cellName(x, 1)]).toEqual([1, 2]);
    expect(s.merges[cellName(2, 1)]).toEqual([1, 2]);
    expect(s.merges[cellName(3, 1)]).toEqual([1, 2]);
    expect(s.merges[cellName(0, 3)]).toBeUndefined(); // one row: nothing to merge
  });

  it('greys the worked-out cells of a transformer row', () => {
    const s = buildMvSubstationSheet(base);
    expect(s.styles[cellName(9, 1)]).toContain('#eef1f5');
    expect(s.styles[cellName(6, 1)]).toBeUndefined();
    expect(s.styles[cellName(0, 0)]).toContain('font-weight:700'); // label row
  });

  it('says which cells can be edited', () => {
    const s = buildMvSubstationSheet(base);
    const ed = (y: number) => s.cols.map((_, x) => x).filter((x) => s.editable(y, x));
    expect(ed(0)).toEqual([]);
    expect(ed(1)).toEqual([0, 1, 2, 3, 6]);
    expect(ed(6)).toEqual([0, 1, 2, 3]); // SS-3: no transformer yet
    expect(ed(4)).toEqual([]);
    expect(ed(11)).toEqual([0]); // the blank row
    expect(s.editable(9, 1)).toBe(false); // on no loop: no ring order
  });

  it('shows only one loop, or only the substations on no loop', () => {
    expect(types(buildMvSubstationSheet(base, { loop: 'LOOP-2' }))).toEqual(['loop', 'tx:SS-3:-', 'loopTotal', 'blank']);
    expect(types(buildMvSubstationSheet(base, { loop: '' }))).toEqual(['loop', 'tx:SS-4:MDB-4', 'loopTotal', 'blank']);
    expect(buildMvSubstationSheet(base, { loop: 'LOOP-1' }).shape).not.toBe(buildMvSubstationSheet(base).shape);
  });

  it('collapses to a row per substation with only the name editable', () => {
    const s = buildMvSubstationSheet(base, { collapsed: true });
    expect(types(s)).toEqual(['loop', 'tx:SS-1:-', 'tx:SS-2:-', 'loopTotal', 'loop', 'tx:SS-3:-', 'loopTotal', 'loop', 'tx:SS-4:-', 'loopTotal']);
    expect(at(s, 1, 2)).toBe('RMU-1 · RRTT');
    expect(at(s, 1, 5)).toBe('TX-1, TX-2');
    expect(at(s, 1, 6)).toBe('1000, 1500');
    expect(s.cols.map((_, x) => x).filter((x) => s.editable(1, x))).toEqual([0]);
    expect(s.shape).not.toBe(buildMvSubstationSheet(base).shape);
  });

  it('a project with no loops has no label or total rows', () => {
    const s = buildMvSubstationSheet(noLoops);
    expect(types(s)).toEqual(['tx:SS-1:MDB-1', 'tx:SS-1:MDB-2', 'tx:SS-2:MDB-3', 'tx:SS-4:MDB-4', 'tx:SS-3:-', 'blank']);
    expect(s.rows.some((r) => r.type === 'loop' || r.type === 'loopTotal')).toBe(false);
    expect(s.rows.filter((r) => r.type === 'tx').length).toBe(5);
    expect(s.editable(0, 1)).toBe(false);
  });

  it('prints the form header and supply line without an authority name', () => {
    const f = buildMvSubstationSheet({ ...base, info: { owner: 'Owner', area: 'Villa' } }).form;
    expect(f).toMatchObject({ title: 'SCHEDULE OF MV SUBSTATIONS, TRANSFORMERS & RMUs', project: 'MV', owner: 'Owner', area: 'Villa', location: '', supplyLine: '11 kV SUPPLY · SOURCE: GRID A' });
    expect(buildMvSubstationSheet({ ...base, gridSources: [] }).form.supplyLine).toBe('MV SUPPLY');
    expect(buildMvSubstationSheet({ ...base, mvSources: [] }).foot.standby).toBeUndefined();
  });
});

describe('MV substations edits', () => {
  it('renames a substation, and refuses a name another has', () => {
    const r = edit(base, 1, 0, 'North');
    expect(r.project.boards.map((b) => b.substation)).toEqual(['North', 'North', 'SS-2', 'SS-4']);
    expect(r.messages).toEqual(['Renamed SS-1 to North (undo with ⌘Z)']);
    const bad = edit(base, 1, 0, 'ss-2');
    expect(bad.rejected).toEqual(['ss-2 is already a substation']);
    expect(bad.project).toBe(base);
  });

  it('moves a substation to a place in its loop', () => {
    const r = edit(base, 1, 1, '2');
    expect(buildMvSubstationSheet(r.project).data[1][0]).toBe('SS-2');
    expect(r.messages[0]).toContain('SS-1 is now 2 of 2');
    expect(edit(base, 1, 1, '1').project).toBe(base);
    expect(edit(base, 1, 1, '3').rejected[0]).toContain('1 to 2');
  });

  it('renames an RMU', () => {
    const r = edit(base, 1, 2, 'RMU-A');
    expect(r.project.rmus?.map((m) => m.name)).toContain('RMU-A');
    expect(r.project.boards.map((b) => b.rmu)).toEqual(['RMU-A', 'RMU-A', 'RMU-2', 'RMU-4']);
    expect(edit(base, 1, 2, 'RMU-2').rejected.length).toBe(1);
  });

  it('changes an RMU configuration, refusing one with fewer tee-offs than transformers', () => {
    expect(edit(base, 1, 3, 'RRTTT').project.rmus?.find((m) => m.name === 'RMU-1')?.config).toBe('RRTTT');
    const bad = edit(base, 1, 3, 'RRT');
    expect(bad.rejected).toEqual(['RMU-1 has 2 transformers: RRT takes 1']);
    expect(bad.project).toBe(base);
  });

  it('sets a rating, refusing what is not a positive number', () => {
    const r = edit(base, 1, 6, '1,250');
    expect(r.project.boards[0].sourceKva).toBe(1250);
    expect(r.messages).toEqual(['TX-1 is now 1,250 kVA (undo with ⌘Z)']);
    expect(edit(base, 1, 6, 'abc').rejected).toEqual(['Enter a rating in kVA']);
    expect(edit(base, 1, 6, '-5').rejected).toEqual(['Enter a rating in kVA']);
  });

  it('the blank row makes a substation', () => {
    const y = buildMvSubstationSheet(base).rows.length - 1;
    const r = edit(base, y, 0, 'SS-9');
    expect(r.project.substations?.map((s) => s.name)).toContain('SS-9');
    expect(r.messages).toEqual(['SS-9 added (undo with ⌘Z)']);
    expect(edit(base, y, 0, 'ss-1').rejected).toEqual(['ss-1 is already a substation']);
  });

  it('skips cells that cannot be edited, and applies a batch in order', () => {
    const s = buildMvSubstationSheet(base);
    expect(applyMvSubstationEdits(base, s, [{ y: 1, x: 9, value: '5' }, { y: 0, x: 0, value: 'x' }]).project).toBe(base);
    const r = applyMvSubstationEdits(base, s, [{ y: 1, x: 0, value: 'North' }, { y: 1, x: 3, value: 'RRTTT' }, { y: 1, x: 6, value: '800' }]);
    expect(r.rejected).toEqual([]);
    expect(r.project.boards[0].substation).toBe('North');
    expect(r.project.rmus?.find((m) => m.name === 'RMU-1')?.config).toBe('RRTTT');
    expect(r.project.boards[0].sourceKva).toBe(800);
  });
});
