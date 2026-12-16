import { describe, expect, it } from 'vitest';
import { sampleProject } from '../data/sampleProject';
import type { Board, Project } from '../types';
import { rmuRecord } from '../calc/hvSupply';
import { checkReferences } from './integrity';
import { renameRmu, rmuExists, rmuInitialDraft, saveRmu } from './rmuEdit';

const tx = (id: string, extra: Partial<Board> = {}): Board => ({
  id, name: id, kind: 'MDB', sourceKva: 1000, sourceImpedancePct: 6, ratedCurrentA: 1600, ...extra
});

const base = (boards: Board[], extra: Partial<Project> = {}): Project => ({
  ...sampleProject,
  boards,
  feeders: [],
  ties: undefined,
  rmus: undefined,
  gridSources: undefined,
  mvLoops: undefined,
  faultPoints: undefined,
  ...extra
});

describe('rmuEdit: save and rename helper', () => {
  it('creates an RMU record when none exists yet and saves ratings', () => {
    const p = base([tx('MDB-1', { rmu: 'RMU-1', substation: 'SS-1' })]);
    expect(rmuRecord(p, 'RMU-1')).toBeUndefined();
    expect(rmuExists(p, 'RMU-1')).toBe(true);
    expect(rmuInitialDraft(p, 'RMU-1')).toEqual({ name: 'RMU-1', substation: 'SS-1' });

    const r = saveRmu(p, 'RMU-1', {
      name: 'RMU-1',
      config: 'RRT',
      ratedKv: 12,
      ratedA: 630,
      ikKa: 21,
      ikDurationS: 1,
      insulation: 'SF6',
      tOff: 'fuse',
      fuseA: 100,
      owner: 'authority',
      substation: 'SS-1',
      normallyOpen: 'R2'
    });
    expect(r.problem).toBeUndefined();
    expect(r.name).toBe('RMU-1');
    expect(rmuRecord(r.project, 'RMU-1')).toEqual({
      name: 'RMU-1',
      config: 'RRT',
      ratedKv: 12,
      ratedA: 630,
      ikKa: 21,
      ikDurationS: 1,
      insulation: 'SF6',
      tOff: 'fuse',
      fuseA: 100,
      owner: 'authority',
      normallyOpen: 'R2'
    });
    expect(checkReferences(r.project)).toEqual([]);
  });

  it('renames across boards, fault points, rmus (preserving loop membership) and earthing pit keys', () => {
    const p = base(
      [tx('MDB-1', { rmu: 'RMU-1', substation: 'SS-1' }), tx('MDB-2', { rmu: 'RMU-1', substation: 'SS-1' }), tx('MDB-3', { rmu: 'RMU-2', substation: 'SS-2' })],
      {
        gridSources: [{ id: 'GRID-1', name: 'GRID-1', kv: 11 }],
        mvLoops: [{ id: 'LOOP-1', name: 'Loop 1', sourceId: 'GRID-1' }],
        rmus: [
          { name: 'RMU-1', config: 'RRTT', loopId: 'LOOP-1', sourceId: 'GRID-1', ratedA: 630 },
          { name: 'RMU-2', config: 'RRT', loopId: 'LOOP-1', sourceId: 'GRID-1' }
        ],
        faultPoints: [
          { id: 'F1', rmuName: 'RMU-1' },
          { id: 'F2', rmuName: 'RMU-2' },
          { id: 'F3', boardId: 'MDB-1' }
        ],
        earthingPlan: { pits: { 'rmu:SS-1:RMU-1': 3, 'rmu:SS-2:RMU-2': 2 }, unlinked: ['rmu:SS-1:RMU-1'] },
        earthPitIds: { 'rmu:SS-1:RMU-1': ['E1', 'E2', 'E3'] }
      }
    );

    const r = saveRmu(p, 'RMU-1', { ...rmuInitialDraft(p, 'RMU-1'), name: 'RMU-1A', ratedKv: 12 });
    expect(r.problem).toBeUndefined();
    expect(r.name).toBe('RMU-1A');
    expect(r.project.boards.map((b) => [b.id, b.rmu])).toEqual([['MDB-1', 'RMU-1A'], ['MDB-2', 'RMU-1A'], ['MDB-3', 'RMU-2']]);
    expect(r.project.faultPoints).toEqual([
      { id: 'F1', rmuName: 'RMU-1A' },
      { id: 'F2', rmuName: 'RMU-2' },
      { id: 'F3', boardId: 'MDB-1' }
    ]);
    expect(rmuRecord(r.project, 'RMU-1')).toBeUndefined();
    expect(rmuRecord(r.project, 'RMU-1A')).toMatchObject({ name: 'RMU-1A', config: 'RRTT', loopId: 'LOOP-1', sourceId: 'GRID-1', ratedKv: 12, ratedA: 630 });
    expect(r.project.earthingPlan?.pits).toEqual({ 'rmu:SS-1:RMU-1A': 3, 'rmu:SS-2:RMU-2': 2 });
    expect(r.project.earthingPlan?.unlinked).toEqual(['rmu:SS-1:RMU-1A']);
    expect(r.project.earthPitIds).toEqual({ 'rmu:SS-1:RMU-1A': ['E1', 'E2', 'E3'] });
    expect(checkReferences(r.project)).toEqual([]);
  });

  it('refuses empty or duplicate RMU names (case-insensitive)', () => {
    const p = base(
      [tx('MDB-1', { rmu: 'RMU-1' }), tx('MDB-2', { rmu: 'RMU-2' })],
      { rmus: [{ name: 'RMU-1', config: 'RRT' }, { name: 'RMU-2', config: 'RRT' }] }
    );
    expect(renameRmu(p, 'RMU-1', '   ').problem).toMatch(/Enter a name/);
    expect(renameRmu(p, 'RMU-1', 'rmu-2').problem).toMatch(/already an RMU/);
    expect(saveRmu(p, 'RMU-1', { name: 'RMU-2', config: 'RRT' })).toMatchObject({ project: p, name: 'RMU-1' });
    // Renaming to different case of its own name is allowed.
    const sameCase = renameRmu(p, 'RMU-1', 'rmu-1');
    expect(sameCase.problem).toBeUndefined();
    expect(sameCase.project.boards[0].rmu).toBe('rmu-1');
  });

  it('rejects a config with fewer tee-offs than fed transformers and clears normallyOpen on RT', () => {
    const p = base(
      [tx('MDB-1', { rmu: 'RMU-1' }), tx('MDB-2', { rmu: 'RMU-1' })],
      { rmus: [{ name: 'RMU-1', config: 'RRTT', normallyOpen: 'R2' }] }
    );
    const tooSmall = saveRmu(p, 'RMU-1', { ...rmuInitialDraft(p, 'RMU-1'), config: 'RRT' });
    expect(tooSmall.problem).toMatch(/too few tee-offs/);
    expect(tooSmall.project).toBe(p);

    const single = base([tx('MDB-1', { rmu: 'RMU-1' })], { rmus: [{ name: 'RMU-1', config: 'RRT', normallyOpen: 'R2' }] });
    const rt = saveRmu(single, 'RMU-1', { ...rmuInitialDraft(single, 'RMU-1'), config: 'RT', normallyOpen: 'R2' });
    expect(rt.problem).toBeUndefined();
    expect(rmuRecord(rt.project, 'RMU-1')).toEqual({ name: 'RMU-1', config: 'RT' });
  });

  it('clears fuseA when tee-off is vcb and validates positive numeric fields', () => {
    const p = base([tx('MDB-1', { rmu: 'RMU-1' })], { rmus: [{ name: 'RMU-1', config: 'RRT', tOff: 'fuse', fuseA: 100 }] });
    const vcb = saveRmu(p, 'RMU-1', { ...rmuInitialDraft(p, 'RMU-1'), tOff: 'vcb', fuseA: 100 });
    expect(vcb.problem).toBeUndefined();
    expect(rmuRecord(vcb.project, 'RMU-1')).toEqual({ name: 'RMU-1', config: 'RRT', tOff: 'vcb' });

    expect(saveRmu(p, 'RMU-1', { name: 'RMU-1', ratedA: 0 }).problem).toMatch(/Rated current/);
    expect(saveRmu(p, 'RMU-1', { name: 'RMU-1', ikKa: -5 }).problem).toMatch(/Short-time rating/);
    expect(saveRmu(p, 'RMU-1', { name: 'RMU-1', tOff: 'fuse', fuseA: 0 }).problem).toMatch(/Fuse rating/);
  });

  it('syncs substation changes to fed main boards and enforces one normally open switch per loop', () => {
    const p = base(
      [tx('MDB-1', { rmu: 'RMU-1', substation: 'SS-1' }), tx('MDB-2', { rmu: 'RMU-2', substation: 'SS-2' })],
      {
        gridSources: [{ id: 'GRID-1', name: 'GRID-1', kv: 11 }, { id: 'GRID-2', name: 'GRID-2', kv: 22 }],
        mvLoops: [{ id: 'LOOP-1', name: 'Loop 1', sourceId: 'GRID-2' }],
        rmus: [
          { name: 'RMU-1', config: 'RRT', loopId: 'LOOP-1', normallyOpen: 'R1' },
          { name: 'RMU-2', config: 'RRT' }
        ]
      }
    );
    const r = saveRmu(p, 'RMU-2', { ...rmuInitialDraft(p, 'RMU-2'), substation: 'SS-1', loopId: 'LOOP-1', normallyOpen: 'R2' });
    expect(r.problem).toBeUndefined();
    expect(r.project.boards.find((b) => b.id === 'MDB-2')?.substation).toBe('SS-1');
    expect(rmuRecord(r.project, 'RMU-2')).toMatchObject({ substation: 'SS-1', loopId: 'LOOP-1', sourceId: 'GRID-2', normallyOpen: 'R2' });
    // Previous N/O on the same loop is cleared.
    expect(rmuRecord(r.project, 'RMU-1')?.normallyOpen).toBeUndefined();
  });

  it('keeps a spare RMU record even when all optional fields are cleared', () => {
    const p = base([tx('MDB-1', { rmu: 'RMU-1' })], { rmus: [{ name: 'RMU-2', config: 'RRT' }] });
    const r = saveRmu(p, 'RMU-2', { name: 'RMU-2' });
    expect(r.problem).toBeUndefined();
    expect(rmuRecord(r.project, 'RMU-2')).toEqual({ name: 'RMU-2' });
  });
});
