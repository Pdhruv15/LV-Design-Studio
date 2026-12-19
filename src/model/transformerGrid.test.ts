import { describe, expect, it } from 'vitest';
import { newProject, type Board, type Feeder, type Project } from '../types';
import { applySizeNeeded, editTxCell, flagsOf, sameRatingInSubstation, sizeAllTransformers, transformerGrid } from './transformerGrid';

const tx = (id: string, extra: Partial<Board> = {}): Board => ({ id, name: id, kind: 'MDB', sourceKva: 1000, sourceImpedancePct: 6, ...extra });
const load = (boardId: string, kw: number): Feeder => ({ id: `L-${boardId}`, boardId, name: 'Load', loadKw: kw, demandFactor: 1, powerFactor: 1, lengthM: 20, cableCsaMm2: 240, cores: 4, breakerRatingA: 1600, breakerIcuKa: 50, loadType: 'hvac' });

/** SS-1: RMU-1 → MDB-1 (heavy), MDB-2 (light). SS-2: RMU-2 → MDB-3. A genset with a step-up and an intake transformer on the grid. */
const p: Project = {
  ...newProject('TG'), voltageV: 400,
  boards: [tx('MDB-1', { rmu: 'RMU-1', substation: 'SS-1', sourceXr: 8, vectorGroup: 'Dyn5', sourceTapPct: -2.5 }), tx('MDB-2', { rmu: 'RMU-1', substation: 'SS-1', sourceKva: 1500 }), tx('MDB-3', { rmu: 'RMU-2', substation: 'SS-2' })],
  feeders: [load('MDB-1', 1100), load('MDB-2', 300), load('MDB-3', 100)],
  rmus: [{ name: 'RMU-1', config: 'RRTT', substation: 'SS-1' }, { name: 'RMU-2', config: 'RRT', substation: 'SS-2' }],
  gridSources: [{ id: 'G1', name: 'Grid 1', kv: 11, intakeTx: { role: 'hv-mv', hvKv: 33, kva: 20000, zPct: 10, units: 2 } }],
  mvSources: [{ id: 'MVS-1', name: 'Genset 1', kind: 'generator', kva: 1000, units: 2, section: 'B', stepUp: { kva: 2500, zPct: 6, lvKv: 0.4 } }]
};

describe('transformerGrid', () => {
  const data = transformerGrid(p);
  const row = (key: string) => data.rows.find((r) => r.key === key)!;

  it('lists the RMU transformers in Substations-grid order, then step-up, then intake', () => {
    expect(data.rows.map((r) => [r.kind, r.tag])).toEqual([['step-down', 'TX-1'], ['step-down', 'TX-2'], ['step-down', 'TX-3'], ['step-up', 'GT-1'], ['intake', 'IT-1']]);
    expect(row('tx:MDB-1')).toMatchObject({ substation: 'SS-1', where: 'RMU-1 · T1', feeds: 'MDB-1', kva: 1000, units: 1, ratio: '11 / 0.400 kV', direction: 'Step-down', vector: 'Dyn5', vectorDefault: false, xr: 8, xrDefault: false, tapPct: -2.5 });
    expect(row('tx:MDB-2').where).toBe('RMU-1 · T2');
    expect(row('tx:MDB-3')).toMatchObject({ substation: 'SS-2', where: 'RMU-2 · T1' });
  });

  it('shows defaults for vector, Z % and X/R, marked as defaults', () => {
    expect(row('tx:MDB-2')).toMatchObject({ vector: 'Dyn11', vectorDefault: true, xr: 5, xrDefault: true, zDefault: false, zPct: 6 });
    const bare = transformerGrid({ ...p, boards: p.boards.map((b) => (b.id === 'MDB-3' ? { ...b, sourceImpedancePct: undefined } : b)) });
    const r = bare.rows.find((x) => x.id === 'MDB-3')!;
    expect(r.zDefault).toBe(true);
    expect(r.zPct).toBeGreaterThan(0);
  });

  it('step-up and intake rows read their own fields', () => {
    expect(row('gt:MVS-1')).toMatchObject({ where: 'MV SWB · bus B', feeds: 'Genset 1', kva: 2500, units: 1, ratio: '0.4 / 11 kV', direction: 'Step-up', vector: 'YNd11', vectorDefault: true, zPct: 6, xr: 5, xrDefault: true, demandKva: 2000, loadingPct: 80 });
    expect(row('it:G1')).toMatchObject({ where: 'Grid 1', kva: 20000, units: 2, ratio: '33 / 11 kV', direction: 'Intake (HV/MV)', zPct: 10, xr: 20, xrDefault: true });
    expect(transformerGrid({ ...p, gridSources: [{ ...p.gridSources![0], intakeTx: { ...p.gridSources![0].intakeTx!, role: 'mv-mv' } }] }).rows.find((r) => r.kind === 'intake')!.direction).toBe('MV/MV');
  });

  it('flags over limit, oversized and N−1 over', () => {
    expect(flagsOf({ kva: 1000, loadingPct: 90, recommendedKva: 1500, split: 1 }, 80)).toEqual(['over']);
    expect(flagsOf({ kva: 1500, loadingPct: 30, recommendedKva: 500, split: 1 }, 80)).toEqual(['oversized']);
    expect(flagsOf({ kva: 1500, loadingPct: 60, recommendedKva: 1000, split: 1 }, 80)).toEqual([]);
    expect(flagsOf({ kva: 1000, loadingPct: 10 }, 80, true)).toEqual(['n1']);
    // MDB-1 carries 1100 kVA on 1000 kVA; MDB-3 is a small load on 1000 kVA; SS-1 with one unit out is over 100 %.
    expect(row('tx:MDB-1').flags).toEqual(expect.arrayContaining(['over', 'n1']));
    expect(row('tx:MDB-2').flags).toEqual(['oversized', 'n1']);
    expect(row('tx:MDB-3').flags).toEqual(['oversized']);
    expect(row('tx:MDB-3').recommendedKva).toBeLessThan(1000);
  });

  it('totals count each kind, installed kVA, demand and the flags', () => {
    const t = data.totals;
    expect(t.counts).toEqual({ 'step-down': 3, 'step-up': 1, intake: 1 });
    expect(t.installedKva).toBe(1000 + 1500 + 1000 + 2500 + 40000);
    expect(t.demandKva).toBeCloseTo(row('tx:MDB-1').demandKva! + row('tx:MDB-2').demandKva! + row('tx:MDB-3').demandKva!, 6);
    expect(t.loadingPct).toBeCloseTo((t.demandKva / 3500) * 100, 6);
    expect(t.flagged).toEqual({ over: 1, oversized: 2, n1: 2 });
  });

  it('is empty for a project with no transformers', () => {
    const e = transformerGrid({ ...newProject('E'), boards: [], feeders: [] });
    expect(e.rows).toEqual([]);
    expect(e.totals.loadingPct).toBeUndefined();
  });
});

describe('editTxCell', () => {
  const sd = { kind: 'step-down' as const, id: 'MDB-1' };
  it('edits the board of a step-down row and refuses numbers out of range', () => {
    expect(editTxCell(p, sd, 'kva', '1,500').project.boards[0].sourceKva).toBe(1500);
    expect(editTxCell(p, sd, 'zPct', '7.5').project.boards[0].sourceImpedancePct).toBe(7.5);
    expect(editTxCell(p, sd, 'xr', '10').project.boards[0].sourceXr).toBe(10);
    expect(editTxCell(p, sd, 'tapPct', '5').project.boards[0].sourceTapPct).toBe(5);
    expect(editTxCell(p, sd, 'vector', 'Yyn0').project.boards[0].vectorGroup).toBe('Yyn0');
    expect(editTxCell(p, sd, 'tapPct', '').project.boards[0].sourceTapPct).toBeUndefined();
    expect(editTxCell(p, sd, 'zPct', '25')).toMatchObject({ problem: 'Impedance must be 0.5 to 20 %', project: p });
    expect(editTxCell(p, sd, 'tapPct', '16').problem).toMatch(/Tap/);
    expect(editTxCell(p, sd, 'kva', '0').problem).toMatch(/Rating/);
    expect(editTxCell(p, sd, 'kva', 'abc').problem).toMatch(/Rating/);
    expect(editTxCell(p, sd, 'kva', '').problem).toMatch(/enter a number/);
  });
  it('edits the step-up transformer of a source', () => {
    const r = editTxCell(p, { kind: 'step-up', id: 'MVS-1' }, 'kva', '3000');
    expect(r.project.mvSources![0]).toMatchObject({ stepUp: { kva: 3000, zPct: 6, lvKv: 0.4 }, kva: 1000, units: 2 });
    expect(editTxCell(p, { kind: 'step-up', id: 'MVS-1' }, 'xr', '12').project.mvSources![0].stepUp!.xr).toBe(12);
    expect(editTxCell(p, { kind: 'step-up', id: 'MVS-1' }, 'zPct', '35').problem).toMatch(/Impedance/);
    expect(editTxCell(p, { kind: 'step-up', id: 'MVS-1' }, 'tapPct', '1').problem).toMatch(/not edited/);
  });
  it('edits the intake transformer of a grid source', () => {
    const r = editTxCell(p, { kind: 'intake', id: 'G1' }, 'kva', '25000');
    expect(r.project.gridSources![0].intakeTx).toEqual({ role: 'hv-mv', hvKv: 33, kva: 25000, zPct: 10, units: 2 });
    expect(editTxCell(p, { kind: 'intake', id: 'G1' }, 'zPct', '8').project.gridSources![0].intakeTx!.zPct).toBe(8);
    expect(editTxCell(p, { kind: 'intake', id: 'G1' }, 'xr', '15').project.gridSources![0].intakeTx!.xr).toBe(15);
    expect(editTxCell(p, { kind: 'intake', id: 'G1' }, 'zPct', '0').problem).toMatch(/Impedance/);
  });
});

describe('size needed and same rating', () => {
  it('sets the size needed on one transformer; a split (2 units needed) is refused', () => {
    expect(applySizeNeeded(p, 'MDB-2').project.boards[1].sourceKva).toBe(500);
    expect(applySizeNeeded(p, 'MDB-1').problem).toMatch(/No single size/);
    expect(applySizeNeeded(p, 'MDB-9').problem).toBeDefined();
  });
  it('gives every transformer in the substation the rating of the chosen one', () => {
    const r = sameRatingInSubstation(p, 'MDB-1');
    expect(r.project.boards.map((b) => b.sourceKva)).toEqual([1000, 1000, 1000]);
    expect(r.message).toContain('2 transformers in SS-1');
    expect(sameRatingInSubstation(r.project, 'MDB-1').project).toBe(r.project);
  });
  it('sizes every transformer that has a single size needed, and says so when none is left', () => {
    const need = transformerGrid(p).rows.filter((r) => r.kind === 'step-down' && r.recommendedKva && r.split === 1 && r.recommendedKva !== r.kva);
    expect(need.length).toBeGreaterThan(0);
    const r = sizeAllTransformers(p);
    expect(r.message).toBe(`${need.length} transformer${need.length === 1 ? '' : 's'} sized (undo with ⌘Z)`);
    for (const n of need) expect(r.project.boards.find((b) => b.id === n.id)!.sourceKva).toBe(n.recommendedKva);
    expect(r.project.boards.find((b) => b.id === 'MDB-1')!.sourceKva).toBe(1000);
    const again = sizeAllTransformers(r.project);
    expect(again.message).toBe('Every transformer is at its size needed');
    expect(again.project).toBe(r.project);
  });
});
