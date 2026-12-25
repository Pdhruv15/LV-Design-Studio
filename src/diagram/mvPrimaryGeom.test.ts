import { describe, expect, it } from 'vitest';
import type { Project } from '../types';
import { primaryProject } from '../model/mvPrimary.fixture';
import { mvGeometry, mvPlan } from './mvArrangement';

const draw = (p: Project, ids = p.boards.map((b) => b.id)) => {
  const plan = mvPlan(p);
  return mvGeometry(p, plan, new Map(plan.order.filter((id) => ids.includes(id)).map((id, i) => [id, 400 + i * 250])), { earth: false });
};
const arcs = (d: string) => (d.match(/A/g) ?? []).length;

describe('feeders with a changeover, drawn', () => {
  it('has one busbar with a breaker per feeder, two switches and an interlock, and N/O at the alternate', () => {
    const g = draw(primaryProject());
    const [ps] = g.ps;
    expect([ps.supplies.length, ps.bars.length, ps.breakers.length]).toEqual([1, 1, 2]);
    expect(ps.labels.map((l) => l.text)).toEqual(['Feeder A', 'Feeder B']);
    expect(g.runs).toEqual([]);
    expect(g.rmus.filter((m) => m.ps?.interlock).map((m) => m.item.name)).toEqual(['RMU-01', 'RMU-02', 'RMU-03', 'RMU-04']);
    // N/O: right of the box where Feeder B is the alternate, left where Feeder A is.
    expect(g.rmus.map((m) => m.nop?.anchor)).toEqual(['start', 'start', 'end', 'end', undefined]);
    expect(g.frames.map((f) => f.foot)).toEqual(['SS-01 · RMU-01 RRT', 'SS-02 · RMU-02 RRT', 'SS-03 · RMU-03 RRT', 'SS-04 · RMU-04 RRT', 'SS-05 · RMU-05 RT']);
    expect(ps.cables.reduce((n, c) => n + arcs(c.d), 0)).toBeGreaterThan(0);
  });

  it('gives different supplies their own source', () => {
    const p = primaryProject();
    p.gridSources = [p.gridSources![0], { id: 'G2', name: 'Intake 2', kv: 11, faultKa: 16 }];
    p.mvLoops![1].sourceId = 'G2';
    const [ps] = draw(p).ps;
    expect([ps.supplies.length, ps.bars.length]).toEqual([2, 0]);
    expect(ps.labels[1].text).toBe('Feeder B · Intake 2 · 11 kV · 16 kA');
  });

  it('shows stubs to what is drawn elsewhere', () => {
    const [ps] = draw(primaryProject(), ['MDB-01']).ps;
    expect(ps.stubs.map((s) => s.text)).toContain('to RMU-02 · SS-02');
  });

  it('leaves a network without an alternate as it was', () => {
    const g = draw(primaryProject({ alternates: false }));
    expect(g.ps).toEqual([]);
    expect(g.runs).toHaveLength(2);
    expect(g.rmus.every((m) => !m.ps)).toBe(true);
  });
});
