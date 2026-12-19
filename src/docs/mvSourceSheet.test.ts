import { describe, expect, it } from 'vitest';
import { newProject, type Board, type Feeder, type Project } from '../types';
import { cellName, STYLE } from './sheet';
import { applyMvSourceEdits, buildMvSourceSheet } from './mvSourceSheet';

const tx = (id: string, extra: Partial<Board> = {}): Board => ({ id, name: id, kind: 'MDB', sourceKva: 1000, sourceImpedancePct: 6, ...extra });
const load = (boardId: string, kw: number): Feeder => ({ id: `F-${boardId}`, boardId, name: 'Load', loadKw: kw, demandFactor: 1, powerFactor: 1, lengthM: 20, cableCsaMm2: 240, cores: 4, breakerRatingA: 1600, breakerIcuKa: 50, loadType: 'hvac' });
/** Grid A (250 MVA, 11 kV, intake transformer); Genset 1 (3 × 2,000 kVA, N+1, step-up 6,000 kVA); PV 1; BESS 1 (off). One loop. */
const base: Project = {
  ...newProject('MV'), voltageV: 400,
  gridSources: [{ id: 'G1', name: 'Grid A', kv: 11, faultMva: 250, exportLimitKva: 5000, intakeTx: { role: 'hv-mv', hvKv: 132, kva: 20000, zPct: 10 } }],
  boards: [tx('MDB-1', { rmu: 'RMU-1', substation: 'SS-1' })],
  feeders: [load('MDB-1', 3500)],
  rmus: [{ name: 'RMU-1', config: 'RRT', loopId: 'LOOP-1' }],
  mvLoops: [{ id: 'LOOP-1', name: 'Loop A' }],
  mvSources: [
    { id: 'MVS-1', name: 'Genset 1', kind: 'generator', kva: 2000, units: 3, nPlusOne: true, xdPct: 15, stepUp: { kva: 6000, zPct: 6, lvKv: 0.415 } },
    { id: 'MVS-2', name: 'PV 1', kind: 'pv', kva: 1000 },
    { id: 'MVS-3', name: 'BESS 1', kind: 'battery', kva: 1000, off: true }
  ]
};
const edit = (p: Project, y: number, x: number, value: string) => applyMvSourceEdits(p, buildMvSourceSheet(p), [{ y, x, value }]);
const src = (p: Project, id: string) => p.mvSources!.find((s) => s.id === id)!;
// Rows: 0 label GRID SUPPLY, 1 Grid A, 2 label GENERATORS, 3 Genset 1, 4 sub-total, 5 label RENEWABLES, 6 PV 1, 7 BESS 1, 8 blank.

describe('MV sources sheet', () => {
  it('lays out the three sections, the sync panel total and a blank row', () => {
    const s = buildMvSourceSheet(base);
    expect(s.rows.map((r) => r.type === 'label' ? `label:${r.section}` : r.type)).toEqual(['label:grid', 'grid', 'label:gen', 'src', 'subtotal', 'label:ren', 'src', 'src', 'blank']);
    expect(s.cols).toHaveLength(13);
    expect(s.groups.map((g) => g.colspan)).toEqual([3, 5, 4, 1]);
    expect(s.data[0][0]).toBe('GRID SUPPLY');
    expect(s.merges.A1).toEqual([13, 1]);
    expect(s.form.title).toBe('MV SOURCES AND LOOPS');
  });

  it('keeps the three labels with no sources at all', () => {
    const s = buildMvSourceSheet({ ...base, gridSources: undefined, mvSources: undefined });
    expect(s.rows.map((r) => r.type)).toEqual(['label', 'label', 'label', 'blank']);
  });

  it('writes the grid row: fault level, intake transformer, in service', () => {
    const s = buildMvSourceSheet(base);
    expect(s.data[1]).toEqual(['Grid A', 'Grid', '—', '—', '—', '—', '—', '—', '11', '250 MVA', '20,000 kVA · 10 %', 'Yes', '✓']);
    expect(buildMvSourceSheet({ ...base, gridSources: [{ ...base.gridSources![0], faultMva: undefined, faultKa: 12.4, off: true }] }).data[1].slice(9, 12)).toEqual(['12.4 kA', '20,000 kVA · 10 %', 'No']);
  });

  it('writes a generator row with rated and firm kVA, and the sub-total of the sets in service', () => {
    const s = buildMvSourceSheet(base);
    expect(s.data[3].slice(0, 12)).toEqual(['Genset 1', 'Genset', 'A', '3', '2,000', 'Yes', '6,000', '4,000', '0.415', '15 %', '6,000 kVA · 6 %', 'Yes']);
    expect(s.data[4][0]).toBe('SYNC PANEL · 3 SETS');
    expect(s.data[4].slice(6, 8)).toEqual(['6,000', '4,000']);
    expect(s.merges.A5).toEqual([6, 1]);
    expect(s.foot).toMatchObject({ ratedKva: 6000, firmKva: 4000, sets: 3, supply: '11 kV, 250 MVA' });
  });

  it('writes renewable rows: N+1 and step-up as dashes, the default fault multiple muted, out of service as No', () => {
    const s = buildMvSourceSheet(base);
    expect(s.data[6].slice(0, 12)).toEqual(['PV 1', 'PV', 'A', '1', '1,000', '—', '1,000', '1,000', '—', '1.1 × In', '—', 'Yes']);
    expect(s.styles[cellName(9, 6)]).toBe(STYLE.muted);
    expect(s.data[7][11]).toBe('No');
    expect(s.data[7][9]).toBe('1.5 × In');
    expect(s.foot.sets).toBe(3);
  });

  it('is editable where a cell edits and not on the labels, the sub-total, the worked-out cells or a source without a step-up', () => {
    const s = buildMvSourceSheet(base);
    expect([0, 2, 4, 5].some((y) => s.editable(y, 0))).toBe(false);
    expect([0, 8, 9, 11].every((x) => s.editable(1, x))).toBe(true);
    expect([1, 2, 3, 4, 5, 6, 7, 10].some((x) => s.editable(1, x))).toBe(false);
    expect([0, 1, 2, 3, 4, 5, 8, 9, 11].every((x) => s.editable(3, x))).toBe(true);
    expect([6, 7, 10, 12].some((x) => s.editable(3, x))).toBe(false);
    expect(s.editable(6, 5)).toBe(false);
    expect(s.editable(6, 8)).toBe(false);
    expect(s.editable(8, 0)).toBe(true);
    expect(s.editable(8, 1)).toBe(false);
  });

  it('says what is wrong in the status: a step-up over its rating, a short N−1 capacity', () => {
    const over = { ...base, mvSources: base.mvSources!.map((x) => (x.id === 'MVS-1' ? { ...x, stepUp: { kva: 2000, zPct: 6, lvKv: 0.415 } } : x)) };
    expect(buildMvSourceSheet(over).data[3][12]).toBe('step-up overloaded');
    expect(buildMvSourceSheet(base).data[3][12]).toBe('✓');
    expect(buildMvSourceSheet(base).data[7][12]).toBe('—'); // out of service
  });

  it('a short firm capacity on an island shows on the grid row', () => {
    const island = { ...base, gridSources: [{ ...base.gridSources![0], off: true }], feeders: [load('MDB-1', 9000)], boards: [tx('MDB-1', { rmu: 'RMU-1', substation: 'SS-1', sourceKva: 10000 })] };
    expect(buildMvSourceSheet(island).data[1][12]).toBe('N−1 capacity short');
    expect(buildMvSourceSheet(island).foot.island).toContain('Island held by');
  });

  it('edits the grid row: name, kV, MVA or kA, in service', () => {
    expect(edit(base, 1, 0, 'Utility').project.gridSources![0].name).toBe('Utility');
    expect(edit(base, 1, 8, '22').project.gridSources![0].kv).toBe(22);
    expect(edit(base, 1, 9, '300 MVA').project.gridSources![0]).toMatchObject({ faultMva: 300 });
    const ka = edit(base, 1, 9, '12.4 kA').project.gridSources![0];
    expect(ka.faultKa).toBe(12.4);
    expect(ka.faultMva).toBeUndefined();
    expect(edit(base, 1, 11, 'No').project.gridSources![0].off).toBe(true);
    const r = edit(base, 1, 9, 'lots');
    expect(r.project).toBe(base);
    expect(r.rejected[0]).toMatch(/fault level/);
    expect(edit(base, 1, 8, '0').rejected[0]).toMatch(/more than 0/);
  });

  it('edits a source row through the model: name, sets, rating, section, N+1, X″d, in service', () => {
    expect(src(edit(base, 3, 0, 'DG-1').project, 'MVS-1').name).toBe('DG-1');
    expect(src(edit(base, 3, 3, '4').project, 'MVS-1').units).toBe(4);
    expect(src(edit(base, 3, 4, '2,500').project, 'MVS-1').kva).toBe(2500);
    expect(src(edit(base, 3, 2, 'B').project, 'MVS-1').section).toBe('B');
    expect(src(edit(base, 3, 5, 'No').project, 'MVS-1').nPlusOne).toBeUndefined();
    expect(src(edit(base, 3, 9, '18 %').project, 'MVS-1').xdPct).toBe(18);
    expect(src(edit(base, 3, 11, 'No').project, 'MVS-1').off).toBe(true);
    expect(src(edit(base, 3, 8, '0.69').project, 'MVS-1').stepUp).toEqual({ kva: 6000, zPct: 6, lvKv: 0.69 });
    expect(src(edit(base, 7, 11, 'Yes').project, 'MVS-3').off).toBeUndefined();
  });

  it('refuses units below 1, a zero rating and a percentage on an inverter source', () => {
    expect(edit(base, 3, 3, '0').rejected[0]).toMatch(/sets must be 1 or more/);
    expect(edit(base, 3, 4, '0').rejected[0]).toMatch(/rating must be more than 0/);
    expect(edit(base, 6, 9, '10 %').rejected[0]).toMatch(/fault multiple/);
    expect(edit(base, 3, 1, 'Boiler').rejected[0]).toMatch(/not a source kind/);
  });

  it('pins a default fault multiple when it is typed, and takes a multiple on PV', () => {
    expect(src(edit(base, 6, 9, '1.1 × In').project, 'MVS-2').faultMultiple).toBe(1.1);
    expect(src(edit(base, 6, 9, '1.3').project, 'MVS-2').faultMultiple).toBe(1.3);
    expect(edit(base, 3, 9, '15 %').project).toBe(base); // 15 % is stored: same as shown
  });

  it('changing the kind clears what the new kind does not use, as the old table did', () => {
    const r = src(edit(base, 3, 1, 'PV').project, 'MVS-1');
    expect(r.kind).toBe('pv');
    expect(r.nPlusOne).toBeUndefined();
    expect(r.xdPct).toBeUndefined();
    const g = src(edit(base, 6, 1, 'Genset').project, 'MVS-2');
    expect(g).toMatchObject({ kind: 'generator', xdPct: 15 });
  });

  it('a name typed in the blank row adds a PV source with that name', () => {
    const r = edit(base, 8, 0, 'Roof PV');
    expect(r.project.mvSources!.map((s) => s.name)).toEqual(['Genset 1', 'PV 1', 'BESS 1', 'Roof PV']);
    expect(r.project.mvSources![3].kind).toBe('pv');
    expect(edit(base, 8, 0, '  ').project).toBe(base);
  });

  it('a batch of pasted edits applies them all', () => {
    const r = applyMvSourceEdits(base, buildMvSourceSheet(base), [{ y: 6, x: 4, value: '1500' }, { y: 6, x: 3, value: '2' }]);
    expect(src(r.project, 'MVS-2')).toMatchObject({ kva: 1500, units: 2 });
    expect(r.messages).toHaveLength(2);
  });
});
