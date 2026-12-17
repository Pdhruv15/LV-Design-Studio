import { describe, expect, it } from 'vitest';
import type { Board } from '../types';
import { sampleProject } from '../data/sampleProject';
import { applyTransformers, mainBoards, mainOf, moveUnder, newTxKva, nextRmus, planTransformers, setTransformer, supplyChain, txSizeOptions, txTag, txTags } from './transformers';

describe('transformers', () => {
  it('creates one MDB per DEWA transformer, numbered after the existing ones, with ties between pairs', () => {
    const plan = planTransformers(sampleProject, [{ kva: 1500 }, { kva: 1500 }, { kva: 1000 }], true);
    expect(plan.problems).toEqual([]);
    expect(plan.boards.map((b) => [b.kind, b.sourceKva])).toEqual([['MDB', 1500], ['MDB', 1500], ['MDB', 1000]]);
    expect(plan.boards[0].ratedCurrentA).toBeGreaterThanOrEqual(2087); // 1500 kVA at 415 V ≈ 2,086.8 A
    expect(plan.ties).toHaveLength(1);
    const next = applyTransformers(sampleProject, plan);
    expect(mainBoards(next).length).toBe(mainBoards(sampleProject).length + 3);
    expect(new Set(next.boards.map((b) => b.id)).size).toBe(next.boards.length);
  });

  it('moves a sub-board with everything below it to another transformer; supply chain follows', () => {
    const next = applyTransformers(sampleProject, planTransformers(sampleProject, [{ kva: 1000 }], false));
    const newMain = next.boards[next.boards.length - 1];
    const sub = next.boards.find((b) => b.upstreamId && !next.boards.find((x) => x.id === b.upstreamId)!.upstreamId)!;
    const db = next.boards.find((b) => b.upstreamId === sub.id);
    const moved = moveUnder(next, [sub.id], newMain.id);
    expect(mainOf(moved, sub.id)!.id).toBe(newMain.id);
    if (db) {
      expect(mainOf(moved, db.id)!.id).toBe(newMain.id);
      const chain = supplyChain(moved, db.id);
      expect(chain[0]).toBe(`${txTag(moved, newMain.id)} (1000 kVA)`);
      expect(chain.slice(1)).toEqual([newMain.id, sub.id, db.id]);
    }
    expect(moved.feeders.find((f) => f.feedsBoardId === sub.id)?.boardId ?? newMain.id).toBe(newMain.id);
    // A board can't be moved under itself or its own children
    expect(moveUnder(moved, [newMain.id], sub.id)).toBe(moved);
  });

  it('names the supply of a first board without a transformer from the supply model', () => {
    const board = { id: 'MDB-A', name: 'MDB-A', kind: 'MDB' as const };
    const of = (b: Board) => supplyChain({ ...sampleProject, boards: [b] }, 'MDB-A')[0];
    expect(of({ ...board, supply: { fedFrom: 'Grid' } })).toBe('Grid supply');
    expect(of({ ...board, supply: {} })).toBe('Source');
    expect(of(board)).toBe('Supply not set');
  });

  it('setting or clearing a transformer on a main board', () => {
    const id = mainBoards(sampleProject)[0].id;
    const a = setTransformer(sampleProject, id, 1500);
    expect(a.boards.find((b) => b.id === id)!.sourceKva).toBe(1500);
    const b = setTransformer(a, id, undefined);
    expect(b.boards.find((x) => x.id === id)!.sourceKva).toBeUndefined();
    expect(txTag(b, id)).toBeUndefined();
  });

  it('numbers every transformer at once as txTag does', () => {
    const p = { ...sampleProject, boards: [...sampleProject.boards, { id: 'MDB-X', name: 'MDB-X', kind: 'MDB' as const }, { id: 'MDB-Y', name: 'MDB-Y', kind: 'MDB' as const, sourceKva: 1500 }] };
    const all = txTags(p);
    expect([...all.values()]).toEqual(mainBoards(p).filter((b) => b.sourceKva).map((b, i) => `TX-${i + 1}`));
    for (const b of mainBoards(p)) expect(all.get(b.id)).toBe(txTag(p, b.id));
    expect(all.has('MDB-X')).toBe(false);
  });

  it('gives a new RMU a name clear of the RMU records that feed no transformer yet', () => {
    const p = { ...sampleProject, boards: sampleProject.boards.map((b) => (b.id === 'MDB-1' ? { ...b, rmu: 'RMU-1' } : b)), rmus: [{ name: 'RMU-2', substation: 'SS-1' }] };
    expect(nextRmus(p, 2)).toEqual(['RMU-3', 'RMU-4']);
  });

  it('creates matching Rmu records (RRT / RRTT) with substation when planning and applying transformers', () => {
    const plan = planTransformers(sampleProject, [{ kva: 1500 }, { kva: 1500 }, { kva: 1000 }], false, 2, 'SS-01');
    expect(plan.rmus).toEqual([
      { name: 'RMU-1', config: 'RRTT', substation: 'SS-01' },
      { name: 'RMU-2', config: 'RRT', substation: 'SS-01' }
    ]);
    const next = applyTransformers(sampleProject, plan);
    expect(next.rmus).toEqual(plan.rmus);
    // Preserves existing RMU records and sorts naturally
    const plan2 = planTransformers(next, [{ kva: 1000 }], false, 1, 'SS-02');
    const next2 = applyTransformers(next, plan2);
    expect(next2.rmus).toEqual([
      { name: 'RMU-1', config: 'RRTT', substation: 'SS-01' },
      { name: 'RMU-2', config: 'RRT', substation: 'SS-01' },
      { name: 'RMU-3', config: 'RRT', substation: 'SS-02' }
    ]);
  });
});

describe('transformer size choices on the MV side', () => {
  it("follow Tx & Gen sizing's size list, keeping a rating that is not in it", () => {
    const p = { ...sampleProject };
    expect(txSizeOptions(p)).toEqual([500, 1000, 1500]); // DEWA, the study's default
    expect(txSizeOptions(p, 750)).toEqual([500, 750, 1000, 1500]);
    expect(newTxKva(p)).toBe(1500);
    const market = { ...p, txGen: { sizeList: 'market' as const } };
    expect(txSizeOptions(market)).toContain(800);
    expect(txSizeOptions(market)[txSizeOptions(market).length - 1]).toBe(3150);
    expect(newTxKva(market)).toBe(1500);
  });
});
