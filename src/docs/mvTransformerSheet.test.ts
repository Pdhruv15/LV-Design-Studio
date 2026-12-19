import { describe, expect, it } from 'vitest';
import { newProject, type Board, type Feeder, type Project } from '../types';
import { VECTOR_GROUPS } from '../calc/transformerVoltage';
import { cellName, STYLE } from './sheet';
import { applyMvTransformerEdits, buildMvTransformerSheet } from './mvTransformerSheet';

const tx = (id: string, extra: Partial<Board> = {}): Board => ({ id, name: id, kind: 'MDB', sourceKva: 1000, sourceImpedancePct: 6, ...extra });
const load = (boardId: string, kw: number): Feeder => ({ id: `L-${boardId}`, boardId, name: 'Load', loadKw: kw, demandFactor: 1, powerFactor: 1, lengthM: 20, cableCsaMm2: 240, cores: 4, breakerRatingA: 1600, breakerIcuKa: 50, loadType: 'hvac' });
/** SS-1: RMU-1 → MDB-1 (heavy, own Dyn5 / X/R 8), MDB-2 (light, all defaults but Z). SS-2: RMU-2 → MDB-3. A genset with a step-up and an intake. */
const p: Project = {
  ...newProject('TS'), voltageV: 400,
  boards: [tx('MDB-1', { rmu: 'RMU-1', substation: 'SS-1', sourceXr: 8, vectorGroup: 'Dyn5', sourceTapPct: -2.5 }), tx('MDB-2', { rmu: 'RMU-1', substation: 'SS-1', sourceKva: 1500 }), tx('MDB-3', { rmu: 'RMU-2', substation: 'SS-2' })],
  feeders: [load('MDB-1', 1100), load('MDB-2', 300), load('MDB-3', 100)],
  rmus: [{ name: 'RMU-1', config: 'RRTT', substation: 'SS-1' }, { name: 'RMU-2', config: 'RRT', substation: 'SS-2' }],
  gridSources: [{ id: 'G1', name: 'Grid 1', kv: 11, intakeTx: { role: 'hv-mv', hvKv: 33, kva: 20000, zPct: 10, units: 2 } }],
  mvSources: [{ id: 'MVS-1', name: 'Genset 1', kind: 'generator', kva: 1000, units: 2, section: 'B', stepUp: { kva: 2500, zPct: 6, lvKv: 0.4 } }]
};
const apply = (project: Project, y: number, x: number, value: string) => applyMvTransformerEdits(project, buildMvTransformerSheet(project), [{ y, x, value }]);
const rowOf = (s: ReturnType<typeof buildMvTransformerSheet>, id: string) => s.rows.findIndex((r) => r.type === 'tx' && r.row.id === id);

describe('MV transformers sheet', () => {
  const s = buildMvTransformerSheet(p);

  it('has a label row per kind that has rows, in order, merged across the columns', () => {
    expect(s.rows.map((r) => (r.type === 'label' ? r.kind : r.row.tag))).toEqual(['step-down', 'TX-1', 'TX-2', 'TX-3', 'step-up', 'GT-1', 'intake', 'IT-1']);
    expect(s.data[0][0]).toBe('STEP-DOWN — RMU TEE-OFFS TO LV MAIN BOARDS');
    expect(s.data[4][0]).toBe('STEP-UP — GENERATORS AND PV TO THE MV SWITCHBOARD');
    expect(s.data[6][0]).toBe('INTAKE — HV/MV OR MV/MV');
    expect(s.merges[cellName(0, 0)]).toEqual([17, 1]);
    for (let x = 0; x < 17; x++) expect(s.styles[cellName(x, 0)]).toBe(STYLE.label);
    expect(s.data.every((l) => l.length === 17)).toBe(true);
    expect(s.rows[s.rows.length - 1].type).toBe('tx');
  });

  it('leaves out a section with no rows and shows one kind with the kind filter', () => {
    const none = buildMvTransformerSheet({ ...p, gridSources: [{ id: 'G1', name: 'Grid 1', kv: 11 }] });
    expect(none.rows.some((r) => r.type === 'label' && r.kind === 'intake')).toBe(false);
    const up = buildMvTransformerSheet(p, { kind: 'step-up' });
    expect(up.rows.map((r) => (r.type === 'label' ? r.kind : r.row.tag))).toEqual(['step-up', 'GT-1']);
  });

  it('fills the columns of a step-down row', () => {
    const l = s.data[rowOf(s, 'MDB-1')];
    expect(l.slice(0, 11)).toEqual(['TX-1', 'SS-1', 'RMU-1 · T1', 'Step-down', '1000', '1', '11 / 0.400 kV', 'Dyn5', '6', '8', '-2.5']);
    expect(l[11]).toBe('MDB-1');
    expect(l[13]).toMatch(/ %$/);
    expect(l[15]).toMatch(/^\d+\.\d$/);
    expect(l[16]).toContain('over limit');
    expect(s.data[rowOf(s, 'MDB-3')][16]).toBe('oversized');
    expect(s.data[rowOf(s, 'MDB-1')][14]).toMatch(/^\d+ × \d+$/);
    expect(s.data[rowOf(s, 'MDB-2')][14]).toBe('500');
  });

  it('has no fault level on step-up and intake rows', () => {
    expect(s.data[rowOf(s, 'MVS-1')][15]).toBe('—');
    expect(s.data[rowOf(s, 'G1')][15]).toBe('—');
    expect(s.data[rowOf(s, 'G1')][1]).toBe('');
  });

  it('greys the LV fault of a transformer with no Z %: it rests on the placeholder supply', () => {
    const q = { ...p, boards: p.boards.map((b) => (b.id === 'MDB-3' ? { ...b, sourceImpedancePct: undefined } : b)) };
    const t = buildMvTransformerSheet(q);
    const y1 = rowOf(t, 'MDB-1'), y3 = rowOf(t, 'MDB-3');
    expect(t.assumedFault.has(y3)).toBe(true);
    expect(t.styles?.[cellName(15, y3)]).toBe(STYLE.muted);
    expect(t.assumedFault.has(y1)).toBe(false);
    expect(t.styles?.[cellName(15, y1)]).toBe(STYLE.calc);
  });
  it('marks calculated cells and shows default values muted', () => {
    const y = rowOf(s, 'MDB-2');
    for (const x of [2, 3, 5, 6, 11, 12, 13, 14, 15, 16]) expect(s.styles[cellName(x, y)]).toBe(STYLE.calc);
    expect(s.styles[cellName(7, y)]).toBe(STYLE.muted);
    expect(s.styles[cellName(9, y)]).toBe(STYLE.muted);
    expect(s.styles[cellName(8, y)]).toBeUndefined();
    const own = rowOf(s, 'MDB-1');
    expect(s.styles[cellName(7, own)]).toBeUndefined();
    expect(s.styles[cellName(9, own)]).toBeUndefined();
  });

  it('edits kVA, vector, Z %, X/R and tap on step-down rows; kVA, Z % and X/R on the others', () => {
    const down = rowOf(s, 'MDB-2');
    for (const x of [4, 7, 8, 9, 10]) expect(s.editable(down, x)).toBe(true);
    for (const x of [0, 1, 2, 3, 5, 6, 11, 12, 13, 14, 15, 16]) expect(s.editable(down, x)).toBe(false);
    for (const id of ['MVS-1', 'G1']) {
      const y = rowOf(s, id);
      for (const x of [4, 8, 9]) expect(s.editable(y, x)).toBe(true);
      for (const x of [0, 5, 7, 10, 12, 16]) expect(s.editable(y, x)).toBe(false);
    }
    expect(s.editable(0, 4)).toBe(false);
    expect(s.cols[4].source).toContain('1000');
    expect(s.cols[7].source).toEqual(VECTOR_GROUPS);
  });

  it('applies every kind of edit', () => {
    const y = rowOf(s, 'MDB-2');
    expect(apply(p, y, 4, '800').project.boards[1].sourceKva).toBe(800);
    expect(apply(p, y, 7, 'YNd11').project.boards[1].vectorGroup).toBe('YNd11');
    expect(apply(p, y, 8, '7.5').project.boards[1].sourceImpedancePct).toBe(7.5);
    expect(apply(p, y, 9, '10').project.boards[1].sourceXr).toBe(10);
    expect(apply(p, y, 10, '2.5').project.boards[1].sourceTapPct).toBe(2.5);
    expect(apply(p, rowOf(s, 'MVS-1'), 8, '8').project.mvSources![0].stepUp!.zPct).toBe(8);
    expect(apply(p, rowOf(s, 'G1'), 4, '25000').project.gridSources![0].intakeTx!.kva).toBe(25000);
    const r = apply(p, y, 8, '7.5');
    expect(r.rejected).toEqual([]);
    expect(r.messages.length).toBe(1);
  });

  it('refuses an out-of-range value and leaves the project as it was', () => {
    const r = apply(p, rowOf(s, 'MDB-2'), 8, '45');
    expect(r.project).toBe(p);
    expect(r.rejected).toEqual([expect.stringMatching(/Impedance/)]);
    expect(apply(p, rowOf(s, 'MDB-2'), 4, 'abc').rejected.length).toBe(1);
  });

  it('skips a cell typed with the value it already has, and cells that are not editable', () => {
    const y = rowOf(s, 'MDB-1');
    expect(apply(p, y, 8, '6').messages).toEqual([]);
    expect(apply(p, y, 8, '6').project).toBe(p);
    expect(apply(p, y, 5, '3').project).toBe(p);
  });

  it('totals: counts, installed, demand, loading and the rows to check', () => {
    const t = s.totals!;
    expect(t[0]).toBe('TOTAL · 3 STEP-DOWN · 1 STEP-UP · 1 INTAKE');
    expect(t[4]).toBe('46,000');
    expect(t[12]).toBe(s.tx.totals.demandKva.toLocaleString('en-US', { maximumFractionDigits: 0 }));
    expect(t[13]).toMatch(/ %$/);
    expect(t[16]).toBe(`${s.tx.rows.filter((r) => r.flags.length).length} to check`);
    expect(buildMvTransformerSheet({ ...p, mvSources: [], gridSources: [] }).totals![0]).toBe('TOTAL · 3 STEP-DOWN');
    expect(s.form.title).toBe('SCHEDULE OF TRANSFORMERS');
    expect(s.foot).toMatchObject({ stepDown: { n: 3, kva: 3500 }, stepUp: { n: 1, kva: 2500 }, limitPct: s.tx.limitPct });
  });
});
