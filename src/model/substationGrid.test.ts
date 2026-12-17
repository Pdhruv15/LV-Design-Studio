import { describe, expect, it } from 'vitest';
import { newProject, type Board, type Project } from '../types';
import { createSubstation, insertTransformerBelow, pruneEmptySubstations, ratingText, statusOf, substationGrid } from './substationGrid';

const tx = (id: string, extra: Partial<Board> = {}): Board => ({ id, name: id, kind: 'MDB', sourceKva: 1000, sourceImpedancePct: 6, ...extra });
const base: Project = {
  ...newProject('Grid'), voltageV: 400,
  boards: [tx('MDB-1', { rmu: 'RMU-1', substation: 'SS-1' }), tx('MDB-2', { rmu: 'RMU-1', substation: 'SS-1' }), tx('MDB-3', { sourceKva: 1600 })],
  feeders: [{ id: 'L1', boardId: 'MDB-1', name: 'Load', loadKw: 500, demandFactor: 1, powerFactor: 1, lengthM: 20, cableCsaMm2: 240, cores: 4, breakerRatingA: 1600, breakerIcuKa: 50, loadType: 'hvac' }],
  rmus: [{ name: 'RMU-1', config: 'RRTT', substation: 'SS-1', loopId: 'L-1' }],
  mvLoops: [{ id: 'L-1', name: 'Loop 1' }]
};

describe('substation grid rows', () => {
  it('groups substation, RMU and transformer ways, with the loose ones last', () => {
    const g = substationGrid(base);
    expect(g.substations.map((s) => s.name)).toEqual(['SS-1', 'No substation']);
    const ss = g.substations[0];
    expect(ss.loopName).toBe('Loop 1');
    expect(ss.rmus[0].txs.map((t) => [t.way, t.feeds])).toEqual([['T1', 'MDB-1'], ['T2', 'MDB-2']]);
    expect(ss.rmus[0].tOffs).toBe(2);
    expect(ss.rowCount).toBe(2);
    expect(g.substations[1].named).toBe(false);
    expect(g.substations[1].rmus[0].name).toBeUndefined();
  });
  it('groups equal units in the rating text', () => {
    expect(ratingText([{ kva: 1000, units: 1 }, { kva: 1000, units: 1 }, { kva: 800, units: 1 }])).toBe('1000 × 2, 800');
    expect(ratingText([{ kva: 1600, units: 2 }])).toBe('1600 × 2');
  });
  it('words the status', () => {
    const s = substationGrid(base).substations[0].total;
    expect(statusOf(s, 80).text).toBe('✓');
    expect(statusOf({ ...s, loadingPct: 95 }, 80).text).toBe('over limit');
    expect(statusOf({ ...s, n1LoadingPct: 120 }, 80).text).toBe('N−1 over');
    expect(statusOf({ ...s, firmKva: undefined }, 80).text).toBe('single unit');
  });
});

describe('insertTransformerBelow', () => {
  it('grows the RMU, keeps the substation and takes the rating of the row above', () => {
    const r = insertTransformerBelow(base, 'MDB-1');
    expect(r.project.rmus?.find((m) => m.name === 'RMU-1')?.config).toBe('RRTTT');
    const added = r.project.boards.find((b) => b.id === r.select?.id)!;
    expect(added.rmu).toBe('RMU-1');
    expect(added.substation).toBe('SS-1');
    expect(added.sourceKva).toBe(1000);
  });
  it('puts the fourth transformer on a second RMU of the same substation and loop', () => {
    const three = insertTransformerBelow(base, 'MDB-1').project;
    const r = insertTransformerBelow(three, 'MDB-1');
    const added = r.project.boards.find((b) => b.id === r.select?.id)!;
    expect(added.rmu).toBe('RMU-1B');
    expect(added.substation).toBe('SS-1');
    expect(added.sourceKva).toBe(1000);
    const rec = r.project.rmus!.find((m) => m.name === 'RMU-1B')!;
    expect(rec.substation).toBe('SS-1');
    expect(rec.loopId).toBe('L-1');
    expect(rec.config).toBe('RRT');
  });
  it('refuses a transformer on no RMU', () => {
    expect(insertTransformerBelow(base, 'MDB-3').project).toBe(base);
  });
});

describe('substations from the grid', () => {
  it('creates a substation and refuses a duplicate', () => {
    const r = createSubstation(base, 'SS-9');
    expect(r.project.substations?.map((s) => s.name)).toContain('SS-9');
    expect(createSubstation(r.project, 'ss-9').problem).toMatch(/already/);
    expect(createSubstation(base, '  ').project).toBe(base);
  });
  it('drops only the records nothing uses', () => {
    const made = createSubstation(base, 'SS-9').project;
    const located = { ...made, substations: [...made.substations!, { id: 'x', name: 'SS-7', type: 'conventional' as const, transformers: 1, building: 'Block A' }] };
    const pruned = pruneEmptySubstations(located);
    expect(pruned.substations?.map((s) => s.name)).toEqual(expect.not.arrayContaining(['SS-9']));
    expect(pruned.substations?.map((s) => s.name)).toContain('SS-7');
    expect(pruneEmptySubstations(pruned)).toBe(pruned);
    expect(pruneEmptySubstations(base)).toBe(base);
  });
});
