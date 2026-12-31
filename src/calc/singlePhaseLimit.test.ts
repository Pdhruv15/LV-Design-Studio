import { describe, expect, it } from 'vitest';
import type { Feeder, Project } from '../types';
import { buildDashboard } from './dashboard';
import { singlePhaseLimitA, singlePhaseWarning } from './singlePhaseLimit';

const feeder = (id: string, boardId: string, more: Partial<Feeder>): Feeder => ({
  id, boardId, name: id, loadKw: 0, demandFactor: 1, powerFactor: 0.9, lengthM: 10, cableCsaMm2: 16, cores: 2, breakerRatingA: 63, breakerIcuKa: 36, ...more
});
/** MDB -> DB on `cores`, with one load of `kw`. */
const net = (kw: number, cores: 2 | 4 = 2, more: Partial<Project> = {}): Project => ({
  name: 'T', voltageV: 400, frequencyHz: 50, ambientC: 40, vdLimitPct: 4, updatedAt: '',
  boards: [{ id: 'MDB', name: 'MDB', sourceKva: 1000, sourceImpedancePct: 5 }, { id: 'DB', name: 'DB', upstreamId: 'MDB' }],
  feeders: [feeder('INC', 'MDB', { feedsBoardId: 'DB', cores }), feeder('C', 'DB', { loadKw: kw, cores })], ...more
});
const warning = (p: Project) => singlePhaseWarning(p, p.boards[1]);
const todo = (p: Project) => buildDashboard(p).todo.filter((t) => t.text.includes('single-phase supply'));

describe('single-phase supply limit', () => {
  it('warns above 40 A, not at or below it', () => {
    const at40 = (40 * 0.9 * 400) / Math.sqrt(3) / 1000; // 8.31 kW
    expect(warning(net(10))).toContain('above 40 A');
    expect(warning(net(at40 + 0.01))).toBeDefined();
    expect(warning(net(at40))).toBeUndefined();
    expect(warning(net(5))).toBeUndefined();
  });
  it('leaves three-phase boards and first boards alone', () => {
    expect(warning(net(50, 4))).toBeUndefined();
    const p = net(10);
    expect(singlePhaseWarning(p, p.boards[0])).toBeUndefined();
  });
  it('uses the limit set in the project; a blank or impossible one is 40 A', () => {
    expect(warning(net(10, 2, { singlePhaseLimitA: 60 }))).toBeUndefined();
    expect(warning(net(5, 2, { singlePhaseLimitA: 20 }))).toContain('above 20 A');
    for (const v of [undefined, 0, -5, NaN]) expect(singlePhaseLimitA({ singlePhaseLimitA: v })).toBe(40);
  });
  it('is a check in the To do list, opening the board', () => {
    expect(todo(net(10))).toEqual([expect.objectContaining({ status: 'warn', go: { view: 'design', boardId: 'DB' } })]);
    expect(todo(net(10))[0].text).toMatch(/^DB: 48(\.\d)? A on a single-phase supply, above 40 A/);
    expect(todo(net(5))).toEqual([]);
  });
});
