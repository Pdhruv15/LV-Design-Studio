import { describe, expect, it } from 'vitest';
import type { GridSource, MvSource, Project } from '../types';
import { primaryProject } from '../model/mvPrimary.fixture';
import { assignRmuLoop, loopSummaries, removeMvLoop, setLoopNormallyOpen, setRmuAlternate } from '../model/mvLoops';
import { rmuInitialDraft, saveRmu } from '../model/rmuEdit';
import { buildMvRmuSheet } from '../docs/mvRmuSheet';
import { mvPlan } from '../diagram/mvArrangement';
import { mainSourceImpedance, zMagnitude } from './electrical';
import { rmuBusFault, rmuChecks } from './mvChecks';
import { rmuRecord } from './hvSupply';
import { alternateOf, asNormallyFed, usableAlternate } from './mvAlternate';

const rmu = (p: Project, name: string) => rmuRecord(p, name)!;
const checks = (p: Project, name: string) => rmuChecks(p).find((r) => r.rmu === name)!.checks;
const said = (p: Project, name: string) => checks(p, name).map((c) => `${c.status}: ${c.text}`);
const status = (p: Project, name: string) => {
  const s = buildMvRmuSheet(p);
  return s.data[s.rows.findIndex((r) => r.type === 'rmu' && r.rmu.name === name)][18];
};
/** Feeder B on a second, weaker or stronger, intake. */
function twoSupplies(patch: Partial<GridSource> = {}): Project {
  const p = primaryProject();
  p.gridSources = [p.gridSources![0], { id: 'G2', name: 'Intake 2', kv: 11, faultKa: 16, xr: 10, ...patch }];
  p.mvLoops![1].sourceId = 'G2';
  return p;
}
const loopPatch = (p: Project, id: string, patch: object): Project => ({ ...p, mvLoops: p.mvLoops!.map((l) => (l.id === id ? { ...l, ...patch } : l)) });

describe('the alternate feeder, state by state', () => {
  it('says one feeder only for an RMU without one on a paired feeder', () => {
    expect(status(primaryProject(), 'RMU-05')).toBe('one feeder only');
    expect(status(primaryProject({ alternates: false }), 'RMU-05')).toBe('✓');
  });

  it('warns near the rating and names the case', () => {
    const p = loopPatch(primaryProject(), 'B', { sections: [{ from: '', to: 'RMU-04', lengthM: 1300, csaMm2: 150, metal: 'cu', ratedA: 300 }] });
    expect(loopSummaries(p)[1].checks).toContainEqual({ status: 'warn', code: 'section-load', text: 'section 1 near rating with Feeder A out' });
  });

  it('swaps when the alternate is chosen as the normal feeder', () => {
    const p = assignRmuLoop(primaryProject(), 'RMU-02', 'B');
    expect([rmu(p, 'RMU-02').loopId, rmu(p, 'RMU-02').altLoopId]).toEqual(['B', 'A']);
  });

  it('makes the alternate normal when the normal feeder is deleted, and clears a deleted alternate', () => {
    const p = removeMvLoop(primaryProject(), 'A');
    expect([rmu(p, 'RMU-02').loopId, rmu(p, 'RMU-02').altLoopId]).toEqual(['B', undefined]);
    expect([rmu(p, 'RMU-03').loopId, rmu(p, 'RMU-03').altLoopId]).toEqual(['B', undefined]);
  });

  it('ignores an alternate that is the same feeder', () => {
    const p = primaryProject();
    p.rmus![0].altLoopId = 'A';
    expect(said(p, 'RMU-01')).toContain('warn: alternate is the same feeder');
    expect(usableAlternate(p, 'RMU-01')).toBeUndefined();
  });

  it('keeps but does not count an alternate while either feeder is not radial', () => {
    const p = loopPatch(primaryProject(), 'B', { networkType: undefined });
    expect(said(p, 'RMU-01')).toContain('warn: Feeder B not radial: alternate not counted');
    expect(loopSummaries(p)[1].checks.map((c) => c.text)).toContain('Feeder B not radial: alternate not counted');
    expect(rmu(p, 'RMU-01').altLoopId).toBe('B');
  });

  it('does not count feeders at different kV or a supply that is off', () => {
    expect(said(twoSupplies({ kv: 6.6 }), 'RMU-01')).toContain('bad: feeders at different kV');
    const off = twoSupplies({ off: true });
    expect(said(off, 'RMU-01')).toContain('bad: alternate supply is off');
    expect(alternateOf(off, 'RMU-01')!.problem).toBe('supply-off');
  });

  it('warns of an alternate with no fault level', () => {
    expect(said(twoSupplies({ faultKa: undefined }), 'RMU-01')).toContain('warn: no fault level on the alternate');
  });

  it('checks the rating against the stronger supply', () => {
    expect(said(twoSupplies({ faultKa: 31.5 }), 'RMU-01').find((t) => t.includes('against'))).toMatch(/^bad: .*31\.5 kA from Intake 2$/);
    expect(said(twoSupplies(), 'RMU-01').find((t) => t.includes('against'))).toMatch(/^ok: .*20 kA from Primary substation$/);
  });

  it('clears the alternate when the RMU becomes RT', () => {
    const p = primaryProject();
    const r = saveRmu(p, 'RMU-02', { ...rmuInitialDraft(p, 'RMU-02'), config: 'RT' });
    expect(rmu(r.project, 'RMU-02').altLoopId).toBeUndefined();
  });

  it('keeps no normally open switch beside an alternate', () => {
    const p = primaryProject({ alternates: false });
    p.rmus![0].normallyOpen = 'R2';
    const set = setRmuAlternate(p, 'RMU-01', 'B').project;
    expect([rmu(set, 'RMU-01').altLoopId, rmu(set, 'RMU-01').normallyOpen]).toEqual(['B', undefined]);
    expect(setLoopNormallyOpen(set, 'A', 'RMU-01', 'R2')).toBe(set);
  });

  it('stops the feeder at an open switch, including for the RMUs that would change over to it', () => {
    const p = primaryProject({ reverse: false });
    p.rmus![4].config = 'RRT';
    p.rmus![4].normallyOpen = 'R1';
    const q = loopPatch(p, 'A', { reverse: true });
    expect(loopSummaries(q)[0].checks.find((c) => c.code === 'radial-cut')?.text).toContain('cuts');
  });

  it('reads an alternate as absent when the project is studied as normally fed', () => {
    const p = primaryProject();
    expect(asNormallyFed(p).rmus!.every((r) => !r.altLoopId)).toBe(true);
    const plain = primaryProject({ alternates: false });
    expect(asNormallyFed(plain)).toBe(plain);
  });
});

describe('LV faults with two supplies', () => {
  const z = (p: Project, i: number, mode: 'max' | 'min') => zMagnitude(mainSourceImpedance(p, p.boards[i], undefined, mode));
  const only = (p: Project, id: string): Project => ({ ...p, rmus: p.rmus!.map((r) => ({ ...r, loopId: id, altLoopId: undefined, sourceId: id === 'A' ? 'G1' : 'G2' })) });

  it('takes the maximum from the stronger supply and the minimum from the weaker, whichever is normal', () => {
    const p = twoSupplies();
    for (const i of [0, 2]) {
      expect(z(p, i, 'max')).toBe(z(only(p, 'A'), i, 'max'));
      expect(z(p, i, 'min')).toBe(z(only(p, 'B'), i, 'min'));
    }
  });

  it('is bit-identical with one supply', () => {
    for (const mode of ['max', 'min'] as const) {
      for (let i = 0; i < 5; i++) expect(z(primaryProject(), i, mode)).toBe(z(primaryProject({ alternates: false }), i, mode));
    }
  });
});

describe('RMUs on MV bus section B', () => {
  const grid = (couplerOpen: boolean): GridSource => ({ id: 'G1', name: 'Primary substation', kv: 11, faultKa: 20, xr: 10, couplerOpen });
  const gen: MvSource = { id: 'DG', name: 'Genset', kind: 'generator', kva: 4000, section: 'B', xdPct: 15 };

  it('takes the level of section B alone when it is above the grid’s, with the coupler open', () => {
    const p: Project = { ...primaryProject(), gridSources: [grid(true)], mvSources: [{ ...gen, kva: 40000 }] };
    const b = rmuBusFault(p, p.gridSources![0], 'B')!;
    expect(b.from).toBe('Genset');
    expect(b.ka).toBeGreaterThan(20);
    expect(rmuBusFault(p, p.gridSources![0])!.ka).toBeCloseTo(20, 9); // section A does not see it
  });

  it('never drops below the grid level on section B: the coupler can be closed again', () => {
    for (const mvSources of [undefined, [gen]]) {
      const p: Project = { ...primaryProject(), gridSources: [grid(true)], ...(mvSources ? { mvSources } : {}) };
      expect(rmuBusFault(p, p.gridSources![0], 'B')).toEqual({ ka: 20, from: 'Primary substation' });
    }
    const closed: Project = { ...primaryProject(), gridSources: [grid(false)], mvSources: [gen] };
    expect(rmuBusFault(closed, closed.gridSources![0], 'B')).toEqual(rmuBusFault(closed, closed.gridSources![0]));
  });
});

describe('the drawing', () => {
  it('draws paired feeders as one row in substation order, and nothing changes without an alternate', () => {
    expect(mvPlan(primaryProject()).groups).toEqual([[0, 1]]);
    expect(mvPlan(primaryProject()).order).toEqual(['MDB-01', 'MDB-02', 'MDB-03', 'MDB-04', 'MDB-05']);
    const plain = mvPlan(primaryProject({ alternates: false }));
    expect(plain.groups).toBeUndefined();
    expect(plain.order).toEqual(['MDB-01', 'MDB-02', 'MDB-05', 'MDB-03', 'MDB-04']);
  });
});
