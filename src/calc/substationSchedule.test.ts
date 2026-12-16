import { describe, expect, it } from 'vitest';
import { newProject, type Board, type Feeder, type Project } from '../types';
import { substationSchedule } from './substationSchedule';

const tx = (id: string, extra: Partial<Board> = {}): Board => ({ id, name: id, kind: 'MDB', sourceKva: 1000, sourceImpedancePct: 6, ...extra });
const load = (boardId: string, loadKw: number): Feeder => ({ id: `${boardId}-L1`, boardId, name: 'Load', loadKw, demandFactor: 1, powerFactor: 1, lengthM: 20, cableCsaMm2: 240, cores: 4, breakerRatingA: 1600, breakerIcuKa: 50, loadType: 'power' } as Feeder);
/** SS-1: RMU-1 → MDB-1 + MDB-2 (1000 kVA each). SS-2: RMU-2 → MDB-3 (1500 kVA). MDB-4 (500 kVA) in no substation. */
const p: Project = {
  ...newProject('SS'), voltageV: 400,
  boards: [tx('MDB-1', { rmu: 'RMU-1', substation: 'SS-1' }), tx('MDB-2', { rmu: 'RMU-1', substation: 'SS-1' }), tx('MDB-3', { rmu: 'RMU-2', substation: 'SS-2', sourceKva: 1500 }), tx('MDB-4', { sourceKva: 500 })],
  feeders: [load('MDB-1', 400), load('MDB-2', 300), load('MDB-3', 1000), load('MDB-4', 450)],
  rmus: [{ name: 'RMU-1', config: 'RRTT' }, { name: 'RMU-2', config: 'RRT' }],
};
const r1 = (x: number) => Math.round(x * 10) / 10;

describe('Substation schedule', () => {
  it('lists each substation with its RMUs, transformers, installed and firm kVA', () => {
    const s = substationSchedule(p);
    expect(s.rows.map((r) => [r.name, r.named, r.rmus, r.transformers.map((t) => t.boardId), r.installedKva, r.firmKva])).toEqual([
      ['SS-1', true, ['RMU-1 · RRTT'], ['MDB-1', 'MDB-2'], 2000, 1000],
      ['SS-2', true, ['RMU-2 · RRT'], ['MDB-3'], 1500, undefined],
      ['No substation', false, [], ['MDB-4'], 500, undefined],
    ]);
  });

  it('adds the demand of the main boards and checks loading, N−1 and the MV current', () => {
    const [ss1, ss2, loose] = substationSchedule(p).rows;
    expect(r1(ss1.demandKva)).toBe(700);
    expect(r1(ss1.loadingPct!)).toBe(35);
    expect(r1(ss1.n1LoadingPct!)).toBe(70);
    expect(ss1.status).toBe('ok');
    expect(r1(ss1.mvCurrentA!)).toBe(r1(700 / (Math.sqrt(3) * 11)));
    expect(r1(ss2.loadingPct!)).toBe(66.7);
    expect(ss2.status).toBe('ok');
    // 450 of 500 kVA is above the 80 % loading limit.
    expect(r1(loose.loadingPct!)).toBe(90);
    expect(loose.status).toBe('bad');
  });

  it('warns when one transformer out overloads the other', () => {
    const q = { ...p, feeders: [load('MDB-1', 750), load('MDB-2', 750)] };
    const ss1 = substationSchedule(q).rows[0];
    expect(r1(ss1.loadingPct!)).toBe(75);
    expect(r1(ss1.n1LoadingPct!)).toBe(150);
    expect(ss1.status).toBe('warn');
  });

  it('totals the rows like the load schedule summary', () => {
    const { total, limitPct } = substationSchedule(p);
    expect([total.transformers, total.rmus, total.installedKva, r1(total.demandKva)]).toEqual([4, 2, 4000, 2150]);
    expect(r1(total.loadingPct!)).toBe(53.8);
    expect(limitPct).toBe(80);
  });

  it('counts the units of a board that needs more than the largest size', () => {
    // 1400 kW + 20 % growth at 80 % loading = 2100 kVA: two 1500 kVA units, as the RMU tee-offs count them.
    const ss2 = substationSchedule({ ...p, feeders: [load('MDB-3', 1400)] }).rows[1];
    expect(ss2.transformers[0].units).toBe(2);
    expect([ss2.installedKva, ss2.firmKva]).toEqual([3000, 1500]);
  });

  it('is empty for a project with no transformers', () => {
    const s = substationSchedule({ ...newProject('none'), boards: [], feeders: [] });
    expect(s.rows).toEqual([]);
    expect(s.total.installedKva).toBe(0);
    expect(s.total.loadingPct).toBeUndefined();
  });
});
