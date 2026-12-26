import { describe, expect, it } from 'vitest';
import { loopSummaries } from './mvLoops';
import { applyMvLoopEdits, buildMvLoopSheet } from '../docs/mvLoopSheet';
import { buildMvRmuSheet } from '../docs/mvRmuSheet';
import { buildMvSectionSheet } from '../docs/mvSectionSheet';
import { primaryProject } from './mvPrimary.fixture';
import type { Feeder, Project } from '../types';

const f1 = (v?: number) => v?.toFixed(1);

describe('primary selective feeders', () => {
  it('gives the mockup currents and fault levels, Feeder B from the far end', () => {
    const [a, b] = loopSummaries(primaryProject());
    expect(a.points).toEqual(['RMU-01', 'RMU-02', 'RMU-03', 'RMU-04', 'RMU-05']);
    expect(a.rmus).toEqual(['RMU-01', 'RMU-02', 'RMU-05']);
    expect(b.points).toEqual(['RMU-04', 'RMU-03', 'RMU-02', 'RMU-01']);
    expect(a.ring!.sections.map((s) => f1(s.currentA))).toEqual(['169.5', '117.0', '33.1', '33.1', '33.1']);
    expect(a.ring!.sections.map((s) => f1(s.worstA))).toEqual(['287.6', '235.1', '151.2', '85.6', '33.1']);
    expect(b.ring!.sections.map((s) => f1(s.currentA))).toEqual(['118.1', '65.6', '0.0', '0.0']);
    expect(b.ring!.sections.map((s) => f1(s.worstA))).toEqual(['254.6', '202.1', '136.5', '52.5']);
    expect([f1(a.transferA), a.transferCase, f1(b.transferA), b.transferCase]).toEqual(['287.6', 'Feeder B out', '254.6', 'Feeder A out']);
    expect(a.ring!.faultKa.map(f1)).toEqual(['15.9', '14.6', '13.4', '12.4', '11.5']);
    expect(b.ring!.faultKa.map(f1)).toEqual(['14.6', '13.4', '12.4', '11.5']);
  });

  it('in substation order, reads Feeder B as the mockup compares it', () => {
    const b = loopSummaries(primaryProject({ reverse: false }))[1];
    expect(b.ring!.sections.map((s) => f1(s.worstA))).toEqual(['254.6', '202.1', '118.1', '52.5']);
    expect(b.ring!.faultKa.map(f1)).toEqual(['14.6', '13.4', '12.4', '11.5']);
  });

  it('shows an overload after the changeover and names the case', () => {
    const p = primaryProject();
    p.mvLoops![0].sections = [{ from: '', to: 'RMU-01', lengthM: 900, csaMm2: 120, metal: 'cu', ratedA: 270 }];
    expect(loopSummaries(p)[0].checks).toContainEqual({ status: 'bad', code: 'section-load', text: 'section 1 over rating with Feeder B out' });
  });

  it('shows an overload with no cable size or length entered', () => {
    const p = primaryProject();
    p.mvLoops = p.mvLoops!.map(({ cable: _c, lengthM: _l, sections: _s, ...l }) => ({ ...l, ratedA: 270 }));
    expect(loopSummaries(p)[0].checks).toContainEqual(expect.objectContaining({ status: 'bad', code: 'feeder-load', text: expect.stringContaining('with Feeder B out 287.6 A') }));
  });

  it('takes the worst of one feeder and one supply out (two intakes)', () => {
    const p = primaryProject({ reverse: false });
    p.gridSources = [{ id: 'G1', name: 'intake 1', kv: 11, faultKa: 20, xr: 10 }, { id: 'G2', name: 'intake 2', kv: 11, faultKa: 20, xr: 10 }];
    p.boards = [1905, 3800, 3800].map((kva, i) => ({ id: `M${i}`, name: `M${i}`, kind: 'MDB', substation: `SS-${i}`, rmu: `R${i}`, sourceKva: kva, sourceImpedancePct: 6 }));
    const loop = (id: string, sourceId: string) => ({ id, name: id, networkType: 'radial' as const, sourceId, ratedA: 400, lengthM: 1000, cable: '240 mm² Cu' });
    p.mvLoops = [loop('B', 'G2'), loop('A1', 'G1'), loop('A2', 'G1')];
    p.rmus = [{ name: 'R0', loopId: 'B' }, { name: 'R1', loopId: 'A1', altLoopId: 'B' }, { name: 'R2', loopId: 'A2', altLoopId: 'B' }];
    const b = loopSummaries(p)[0];
    expect(f1(b.feederCurrentA)).toBe('100.0');
    expect([f1(b.transferA), b.transferCase]).toEqual(['498.9', 'intake 1 out']);
    expect(b.checks).toContainEqual({ status: 'bad', code: 'section-load', text: 'section 1 over rating with intake 1 out' });
    expect(((b.transferA! / 400) * 100).toFixed(1)).toBe('124.7');
    // With all three feeders on one intake only one feeder out is a case.
    const one = loopSummaries({ ...p, mvLoops: p.mvLoops!.map((l) => ({ ...l, sourceId: 'G1' })) })[0];
    expect([f1(one.transferA), one.transferCase]).toEqual(['299.4', 'A1 out']);
  });
});

describe('RMUs that run on their alternate all the time, and how they load a feeder', () => {
  const intake = (id: string, off?: boolean) => ({ id, name: `Intake ${id.slice(1)}`, kv: 11, faultKa: 20, xr: 10, ...(off ? { off } : {}) });
  const network = (rows: [number, string, string?, ('R1' | 'R2')?][], feeders: [string, string][]): Project => ({
    ...primaryProject(),
    gridSources: [intake('G1'), intake('G2')],
    boards: rows.map(([kva], i) => ({ id: `M${i}`, name: `M${i}`, kind: 'MDB', substation: `SS-${i}`, rmu: `R${i}`, sourceKva: kva, sourceImpedancePct: 6 })),
    rmus: rows.map(([, loopId, altLoopId, normallyOpen], i) => ({ name: `R${i}`, config: 'RRT', loopId, ...(altLoopId ? { altLoopId } : {}), ...(normallyOpen ? { normallyOpen } : {}) })),
    mvLoops: feeders.map(([id, sourceId]) => ({ id, name: `Feeder ${id}`, networkType: 'radial', feedKind: 'grid', sourceId, cable: '3C × 240 mm² Cu', ratedA: 400, lengthM: 2000 }))
  });
  const feeder = (p: Project, name: string) => loopSummaries(p).find((s) => s.name === `Feeder ${name}`)!;
  const figures = (p: Project, name: string) => { const s = feeder(p, name); return [f1(s.feederCurrentA), f1(s.transferA), s.transferCase, f1(s.loadingPct)]; };
  const said = (p: Project, name: string) => feeder(p, name).checks.filter((c) => c.code === 'changed-over').map((c) => c.text);

  it('counts one cut off by an open switch in the alternate’s normal load and in every case', () => {
    const p = network([[500, 'A', undefined, 'R2'], [4000, 'A', 'B'], [2000, 'B'], [3500, 'C', 'B']], [['A', 'G1'], ['B', 'G1'], ['C', 'G1']]);
    expect(figures(p, 'B')).toEqual(['314.9', '498.6', 'Feeder C out', '124.7']);
    expect(figures(p, 'A')[0]).toBe('26.2');
    expect(said(p, 'B')).toEqual(["R1 on the alternate all the time: in this feeder's normal load"]);
    expect(said(p, 'A')).toEqual(['R1 runs on Feeder B, not on this feeder']);
  });

  it('counts one whose normal supply is off the same way', () => {
    const p = network([[4000, 'A', 'B'], [2000, 'B'], [3500, 'C', 'B']], [['A', 'G1'], ['B', 'G2'], ['C', 'G2']]);
    p.gridSources = [intake('G1', true), intake('G2')];
    expect(figures(p, 'B')).toEqual(['314.9', '498.6', 'Feeder C out', '124.7']);
    expect(f1(feeder(p, 'A').feederCurrentA)).toBe('0.0');
  });

  it('loads either feeder alike and never lowers one when an alternate is added', () => {
    const p = network([[4000, 'A'], [4000, 'B']], [['A', 'G1'], ['B', 'G1']]);
    p.feeders = [{ id: 'F1', name: 'x', boardId: 'M1', loadKw: 40, loadKva: 45, connectedKw: 40, powerFactor: 0.9, demandFactor: 1, cableCsaMm2: 16, lengthM: 10, breakerA: 80, phases: 3, kind: 'other' } as unknown as Feeder];
    expect([f1(feeder(p, 'A').feederCurrentA), f1(feeder(p, 'B').feederCurrentA)]).toEqual(['209.9', '2.3']);
    const q = { ...p, rmus: p.rmus!.map((r) => (r.name === 'R1' ? { ...r, altLoopId: 'A' } : r)) };
    expect(figures(q, 'A').slice(0, 3)).toEqual(['209.9', '212.0', 'Feeder B out']);
    expect(f1(feeder(q, 'B').feederCurrentA)).toBe('2.3');
  });
});

describe('primary selective on the MV sheets', () => {
  const p = primaryProject();
  it('writes the RMUs tab as the mockup', () => {
    const s = buildMvRmuSheet(p);
    const row = (name: string) => s.data[s.rows.findIndex((r) => r.type === 'rmu' && r.rmu.name === name)];
    const pick = (name: string) => [7, 8, 9, 10, 16, 17, 18].map((x) => row(name)[x]);
    expect(pick('RMU-01')).toEqual(['Primary substation (11 kV)', 'RMU-02', 'Feeder B', 'Feeder B switch', '15.9 / 11.5', '254.6 / 400 on Feeder B', '✓']);
    expect(s.rows.flatMap((r) => (r.type === 'rmu' ? [r.rmu.name] : []))).toEqual(['RMU-01', 'RMU-02', 'RMU-05', 'RMU-04', 'RMU-03']);
    expect(pick('RMU-05')).toEqual(['RMU-04', 'end of feeder', '—', '—', '11.5', 'no back-feed / 400', 'one feeder only']);
  });

  it('writes ORDER, both legs and one leg out on the loop tab, and takes a change of order', () => {
    const s = buildMvLoopSheet(p);
    expect(s.data.slice(0, 2).map((r) => [r[8], r[12], r[13], r[15]])).toEqual([['Substation order', '169.5', '287.6', '✓'], ['Reverse order', '118.1', '254.6', '✓']]);
    const back = applyMvLoopEdits(p, s, [{ y: 1, x: 8, value: 'Substation order' }]).project;
    expect(back.mvLoops![1].reverse).toBeUndefined();
    const ring = buildMvLoopSheet({ ...p, mvLoops: p.mvLoops!.map(({ networkType: _t, ...l }) => l) });
    expect([ring.data[0][8], ring.editable(0, 8)]).toEqual(['—', false]);
  });

  it('heads the feeder sections with the order and what it takes over', () => {
    expect(buildMvSectionSheet(p, 'B')!.title).toContain('(radial), reverse order · takes 2 RMUs from Feeder A');
    expect(buildMvSectionSheet(p, 'A')!.data.map((r) => r[8])).toEqual(['287.6', '235.1', '151.2', '85.6', '33.1']);
  });
});
