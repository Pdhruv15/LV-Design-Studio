import { describe, expect, it } from 'vitest';
import { impedanceToBoard, inverterShares, type Impedance } from '../calc/electrical';
import { minImpedanceToBoard } from '../calc/minFault';
import { mvSamples } from '../model/mvSamples';
import type { Project } from '../types';
import { applyMvSupply, buildLvDemand, buildMvSupply, lvDemandPackage, mvSupplyPackage } from './mvBridge';

const AT = '2026-12-29T00:00:00Z';
const near = (a: Impedance, b: Impedance, what: string) => {
  expect(b.r, `${what} R`).toBeCloseTo(a.r, 9);
  expect(b.x, `${what} X`).toBeCloseTo(a.x, 9);
};

/** LV results worked from the package alone match those worked from the MV network. */
function sameLvResults(project: Project) {
  const pkg = mvSupplyPackage.parse(JSON.parse(JSON.stringify(buildMvSupply(project, AT))));
  const lv = applyMvSupply(project, pkg);
  for (const { id } of project.boards) {
    const z = impedanceToBoard(project, id);
    near(z, impedanceToBoard(lv, id), `${id} max`);
    near(minImpedanceToBoard(project, id).z, minImpedanceToBoard(lv, id).z, `${id} min`);
    const board = project.boards.find((b) => b.id === id)!;
    const a = inverterShares(project, board, z), b = inverterShares(lv, board, z);
    expect(b.map((s) => s.label)).toEqual(a.map((s) => s.label));
    a.forEach((s, i) => expect(b[i].ka).toBeCloseTo(s.ka, 9));
  }
  return pkg;
}

describe('MV bridge', () => {
  it.each(mvSamples().map((s) => [s.file, s.project] as const))('%s: same LV fault results from the supply package', (_file, project) => {
    sameLvResults(project);
  });

  const base = () => mvSamples()[1].project;

  it('keeps MV generation, a minimum level and a second supply', () => {
    const p = base();
    const second = { id: 'GRID-2', name: 'Second intake', kv: 11, faultKa: 12, faultKaMin: 8, xr: 8 };
    const project: Project = {
      ...p,
      gridSources: [{ ...p.gridSources![0], faultKaMin: 14 }, second],
      mvSources: [
        { id: 'G1', name: 'Genset', kind: 'generator', kva: 2000, units: 2 },
        { id: 'PV1', name: 'PV', kind: 'pv', kva: 1500 }
      ],
      mvLoops: p.mvLoops!.map((l, i) => (i ? { ...l, sourceId: 'GRID-2' } : l))
    };
    project.rmus = p.rmus!.map((r) => (r.loopId === project.mvLoops![1].id ? { ...r, sourceId: 'GRID-2' } : r));
    const pkg = sameLvResults(project);
    expect(pkg.supplies.map((s) => s.id)).toEqual(['GRID-1', 'GRID-2']);
    expect(pkg.supplies[0].inverters.map((i) => i.id)).toEqual(['PV1']);
  });

  it('keeps a primary selective changeover to another supply', () => {
    const p = mvSamples()[4].project;
    const other = p.mvLoops![1].id;
    const project: Project = {
      ...p,
      gridSources: [p.gridSources![0], { id: 'GRID-2', name: 'Second intake', kv: 11, faultKa: 25, xr: 12 }],
      mvLoops: p.mvLoops!.map((l) => (l.id === other ? { ...l, sourceId: 'GRID-2' } : l))
    };
    expect(sameLvResults(project).transformers.some((t) => t.alternateSupplyId)).toBe(true);
  });

  it('keeps an infinite supply infinite', () => {
    const p = base();
    const pkg = sameLvResults({ ...p, gridSources: [{ id: 'GRID-1', name: 'Grid', kv: 11 }] });
    expect(pkg.supplies[0].max).toBeUndefined();
  });

  it('takes the LV results from the package, not from the network', () => {
    const p = base();
    const pkg = buildMvSupply(p, AT);
    const weaker = { ...pkg, supplies: pkg.supplies.map((s) => ({ ...s, max: { mva: s.max!.mva / 4, xr: s.max!.xr } })) };
    const id = pkg.transformers[0].boardId;
    expect(impedanceToBoard(applyMvSupply(p, weaker), id).x).toBeGreaterThan(impedanceToBoard(p, id).x);
  });

  it('sends each transformer with its demand', () => {
    const pkg = lvDemandPackage.parse(buildLvDemand(base(), AT));
    expect(pkg.transformers).toHaveLength(20);
    expect(pkg.transformers[0]).toMatchObject({ tag: 'TX-1', kva: 1000 });
    expect(pkg.transformers[0].demandKw).toBeGreaterThan(0);
  });
});
