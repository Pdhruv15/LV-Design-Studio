import { describe, expect, it } from 'vitest';
import { shortCircuitDrawing } from './shortCircuitMode';
import { sampleProject } from '../data/sampleProject';
import type { Feeder, Project } from '../types';

const base = sampleProject.feeders[0];
const mk = (over: Partial<Feeder>): Feeder => ({ ...base, feedsBoardId: undefined, loadType: undefined, ...over } as Feeder);

const project = (extra: Partial<Project> = {}): Project => ({
  ...sampleProject,
  boards: sampleProject.boards.map((b) => ({ ...b, spareWays: undefined })),
  feeders: [mk({ id: 'F-BRD', feedsBoardId: 'DB-X' }), mk({ id: 'F-LOAD', loadType: 'lighting' }), mk({ id: 'F-MARK', loadType: 'lighting' }), mk({ id: 'F-MOT', loadType: 'motor' })],
  faultPoints: [{ id: 'F1', feederId: 'F-MARK' }],
  ...extra
});
const ids = (p: Project) => p.feeders.map((f) => f.id);

describe('shortCircuitDrawing', () => {
  it('keeps board feeders and fault-marked circuits, drops plain loads and motors without contribution', () => {
    const p = project();
    expect(ids(shortCircuitDrawing(p))).toEqual(['F-BRD', 'F-MARK']);
  });
  it('keeps a motor only with motor contribution', () => {
    expect(ids(shortCircuitDrawing(project({ motorContribution: true })))).toEqual(['F-BRD', 'F-MARK', 'F-MOT']);
  });
  it('drops spare and space ways without changing the input', () => {
    const p = project();
    p.boards = p.boards.map((b, i) => (i === 0 ? { ...b, spareWays: [{ id: 'S1', kind: 'spare', ratingA: 16, phase: 'RYB' } as never] } : b));
    const before = JSON.stringify(p);
    const out = shortCircuitDrawing(p);
    expect(out.boards.every((b) => b.spareWays === undefined)).toBe(true);
    expect(JSON.stringify(p)).toBe(before);
  });
  it('returns the same object when nothing changes', () => {
    const p = project({ feeders: [mk({ id: 'F-BRD', feedsBoardId: 'DB-X' })], faultPoints: undefined });
    expect(shortCircuitDrawing(p)).toBe(p);
  });
});
