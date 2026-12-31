import { describe, expect, it } from 'vitest';
import { newProject, type Board, type Project } from '../types';
import { applyGenDraft, applySubstationDraft, applyTxDraft, duplicateMvSource, genDraftOf, removeTransformer, substationDraftOf, toggleMvSourceOff, txDraftOf } from './mvEdit';

const tx = (id: string, extra: Partial<Board> = {}): Board => ({ id, name: id, kind: 'MDB', sourceKva: 1000, sourceImpedancePct: 6, ...extra });
const base: Project = {
  ...newProject('MV'), voltageV: 400,
  boards: [tx('MDB-1', { rmu: 'RMU-1', substation: 'SS-1' }), tx('MDB-2', { rmu: 'RMU-1', substation: 'SS-1' }), tx('MDB-3', { rmu: 'RMU-2', substation: 'SS-2' })],
  rmus: [{ name: 'RMU-1', config: 'RRTT', substation: 'SS-1' }, { name: 'RMU-2', config: 'RRT', substation: 'SS-2' }, { name: 'RMU-3', config: 'RRT' }],
  mvLoops: [{ id: 'L1', name: 'Loop 1' }],
  mvSources: [{ id: 'MVS-1', name: 'Genset 1', kind: 'generator', kva: 2000, units: 2, xdPct: 15 }, { id: 'MVS-2', name: 'PV 1', kind: 'pv', kva: 500 }],
} as Project;
const board = (p: Project, id: string) => p.boards.find((b) => b.id === id)!;

describe('transformer window', () => {
  it('saves every field in one project', () => {
    const d = { ...txDraftOf(base, 'MDB-1')!, kva: 1250, zPct: 5.5, xr: 7, vectorGroup: 'Dyn1', primaryKv: 11, tapPct: -2.5 };
    const r = applyTxDraft(base, 'MDB-1', d);
    expect(r.problem).toBeUndefined();
    expect(board(r.project, 'MDB-1')).toMatchObject({ sourceKva: 1250, sourceImpedancePct: 5.5, sourceXr: 7, vectorGroup: 'Dyn1', sourcePrimaryKv: 11, sourceTapPct: -2.5 });
    expect(board(r.project, 'MDB-2')).toEqual(board(base, 'MDB-2'));
  });
  it('keeps the impedance when only another field changes, and clears blank optional ones', () => {
    const withXr = applyTxDraft(base, 'MDB-1', { ...txDraftOf(base, 'MDB-1')!, xr: 8 }).project;
    expect(board(withXr, 'MDB-1').sourceImpedancePct).toBe(6);
    const cleared = applyTxDraft(withXr, 'MDB-1', { ...txDraftOf(withXr, 'MDB-1')!, xr: undefined });
    expect('sourceXr' in board(cleared.project, 'MDB-1')).toBe(false);
  });
  it('refuses a number out of range and changes nothing', () => {
    for (const patch of [{ zPct: 25 }, { zPct: 0.1 }, { xr: 0 }, { tapPct: 16 }, { kva: 0 }, { primaryKv: -1 }]) {
      const r = applyTxDraft(base, 'MDB-1', { ...txDraftOf(base, 'MDB-1')!, ...patch });
      expect(r.problem, JSON.stringify(patch)).toBeTruthy();
      expect(r.project).toBe(base);
    }
  });
  it('moves to another RMU and substation, and refuses a full RMU', () => {
    const r = applyTxDraft(base, 'MDB-3', { ...txDraftOf(base, 'MDB-3')!, rmu: 'RMU-3', substation: 'SS-9' });
    expect(board(r.project, 'MDB-3')).toMatchObject({ rmu: 'RMU-3', substation: 'SS-9' });
    const full = applyTxDraft(base, 'MDB-3', { ...txDraftOf(base, 'MDB-3')!, rmu: 'RMU-1' });
    expect(board(full.project, 'MDB-3').rmu).toBe('RMU-1'); // RRTT grows to RRTTT
    const four = applyTxDraft({ ...full.project, boards: [...full.project.boards, tx('MDB-4', { rmu: 'RMU-2' })] }, 'MDB-4', { ...txDraftOf(full.project, 'MDB-3')!, rmu: 'RMU-1' });
    expect(four.problem).toMatch(/full/);
  });
  it('removes a transformer and its RMU but keeps the board', () => {
    const r = removeTransformer(base, 'MDB-1');
    expect(board(r.project, 'MDB-1')).toMatchObject({ id: 'MDB-1' });
    expect(board(r.project, 'MDB-1').sourceKva).toBeUndefined();
    expect(board(r.project, 'MDB-1').rmu).toBeUndefined();
    expect(removeTransformer(base, 'NOPE').problem).toBeTruthy();
  });
});

describe('substation window', () => {
  it('renames, sets the loop and the building together', () => {
    const r = applySubstationDraft(base, 'SS-1', { ...substationDraftOf(base, 'SS-1'), name: 'North', loopId: 'L1', building: 'Block A' });
    expect(r.problem).toBeUndefined();
    expect(board(r.project, 'MDB-1').substation).toBe('North');
    expect(r.project.rmus?.find((m) => m.name === 'RMU-1')).toMatchObject({ substation: 'North', loopId: 'L1' });
    expect(substationDraftOf(r.project, 'North')).toMatchObject({ loopId: 'L1', building: 'Block A' });
  });
  it('refuses a name another substation has, or none', () => {
    expect(applySubstationDraft(base, 'SS-1', { ...substationDraftOf(base, 'SS-1'), name: 'ss-2' }).problem).toMatch(/already/);
    expect(applySubstationDraft(base, 'SS-1', { ...substationDraftOf(base, 'SS-1'), name: ' ' }).problem).toBeTruthy();
  });
});

describe('generator window', () => {
  it('saves every field, with a step-up transformer', () => {
    const d = { ...genDraftOf(base.mvSources![0]), name: 'Genset A', kva: 2500, units: 3, nPlusOne: true, ratedPf: 0.85, xdPct: 14, xdTransientPct: 22, xr: 20, section: 'B' as const, off: true, stepUp: { kva: 2500, zPct: 6, lvKv: 0.4 } };
    const r = applyGenDraft(base, 'MVS-1', d);
    expect(r.problem).toBeUndefined();
    expect(r.project.mvSources![0]).toMatchObject({ name: 'Genset A', kva: 2500, units: 3, nPlusOne: true, ratedPf: 0.85, xdPct: 14, xdTransientPct: 22, xr: 20, section: 'B', off: true, stepUp: { kva: 2500, zPct: 6, lvKv: 0.4 } });
    const back = applyGenDraft(r.project, 'MVS-1', { ...d, ratedPf: undefined, off: false, section: 'A', stepUp: undefined, units: 1 });
    expect(back.project.mvSources![0].ratedPf).toBeUndefined();
    expect(back.project.mvSources![0].stepUp).toBeUndefined();
    expect(back.project.mvSources![0].off).toBeUndefined();
    expect(back.project.mvSources![0].units).toBeUndefined();
  });
  it('refuses bad numbers and leaves non-rotating sources without generator fields', () => {
    expect(applyGenDraft(base, 'MVS-1', { ...genDraftOf(base.mvSources![0]), kva: -5 }).problem).toBeTruthy();
    expect(applyGenDraft(base, 'MVS-1', { ...genDraftOf(base.mvSources![0]), units: 1.5 }).problem).toBeTruthy();
    expect(applyGenDraft(base, 'MVS-1', { ...genDraftOf(base.mvSources![0]), ratedPf: 0.05 }).problem).toBeTruthy();
    expect(applyGenDraft(base, 'MVS-1', { ...genDraftOf(base.mvSources![0]), ratedPf: 1.1 }).problem).toBeTruthy();
    expect(applyGenDraft(base, 'MVS-1', { ...genDraftOf(base.mvSources![0]), stepUp: { kva: 100, zPct: 0, lvKv: 0.4 } }).problem).toBeTruthy();
    const pv = applyGenDraft(base, 'MVS-2', { ...genDraftOf(base.mvSources![1]), nPlusOne: true, ratedPf: 0.9, xdPct: 9 });
    expect(pv.project.mvSources![1].nPlusOne).toBeUndefined();
    expect(pv.project.mvSources![1].ratedPf).toBeUndefined();
    expect(pv.project.mvSources![1].xdPct).toBeUndefined();
  });
  it('duplicates with a new id and toggles service', () => {
    const d = duplicateMvSource(base, 'MVS-1');
    expect(d.project.mvSources!.map((s) => [s.id, s.name])).toEqual([['MVS-1', 'Genset 1'], ['MVS-3', 'Genset 1 copy'], ['MVS-2', 'PV 1']]);
    expect(duplicateMvSource(d.project, 'MVS-1').project.mvSources![1].name).toBe('Genset 1 copy 2');
    const off = toggleMvSourceOff(base, 'MVS-1');
    expect(off.project.mvSources![0].off).toBe(true);
    expect(toggleMvSourceOff(off.project, 'MVS-1').project.mvSources![0].off).toBeUndefined();
  });
});
