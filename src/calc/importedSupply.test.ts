import { describe, expect, it } from 'vitest';
import { buildMvSupply, readMvSupply } from '../exchange/mvBridge';
import { mvSamples } from '../model/mvSamples';
import { renamePanels } from '../model/renamePanels';
import type { Project } from '../types';
import { evaluateEarthing } from './earthing';
import { impedanceToBoard, inverterShares } from './electrical';
import { mvNetworkText } from './hvSupply';
import { minImpedanceToBoard } from './minFault';
import { motorStartFigures } from './motorStarting';
import { staleStudies, runCalculations } from './runs';
import { scBoardFault } from './scFromSld';

const figures = (v: unknown) => JSON.parse(JSON.stringify(v ?? null, (_k, x) => (typeof x === 'number' ? Number(x.toPrecision(9)) : x)));
const results = (p: Project) => figures(p.boards.map((b) => {
  const z = impedanceToBoard(p, b.id);
  return [b.id, z, minImpedanceToBoard(p, b.id).z, inverterShares(p, b, z).map((s) => s.ka), scBoardFault(p, b.id), motorStartFigures(p), p.feeders.filter((f) => f.boardId === b.id).map((f) => evaluateEarthing(p, f))];
}));
/** The same project with its MV side taken out, the boards keeping their RMU names. */
const bare = ({ gridSources: _g, rmus: _r, mvSources: _s, mvLoops: _l, mvLinks: _k, mvLinksParallel: _p, ...p }: Project): Project => p;
const pkgOf = (p: Project) => buildMvSupply(p, '2026-12-30T00:00:00Z');

describe('imported MV supply', () => {
  it.each(mvSamples().map((s) => [s.file, s.project] as const))('%s: a project with the file and no MV side gives the same LV results', (_file, p) => {
    expect(results({ ...bare(p), mvSupply: pkgOf(p) })).toEqual(results(p));
  });

  const base = () => mvSamples()[1].project;

  it('keeps MV generation, a minimum level and a second supply', () => {
    const p = base();
    const project: Project = {
      ...p,
      gridSources: [{ ...p.gridSources![0], faultKaMin: 14 }, { id: 'GRID-2', name: 'Second intake', kv: 11, faultKa: 12, faultKaMin: 8, xr: 8 }],
      mvSources: [{ id: 'G1', name: 'Genset', kind: 'generator', kva: 2000, units: 2 }, { id: 'PV1', name: 'PV', kind: 'pv', kva: 1500 }],
      mvLoops: p.mvLoops!.map((l, i) => (i ? { ...l, sourceId: 'GRID-2' } : l)),
      rmus: p.rmus!.map((r) => (r.loopId === p.mvLoops![1].id ? { ...r, sourceId: 'GRID-2' } : r))
    };
    expect(results({ ...bare(project), mvSupply: pkgOf(project) })).toEqual(results(project));
  });

  it('uses the file for the transformers it covers and leaves the others as they were', () => {
    const p = base();
    const full = pkgOf(p);
    const [first, second] = full.transformers;
    const weaker = { ...full, transformers: [first], supplies: full.supplies.map((s) => ({ ...s, max: { mva: s.max!.mva / 4, xr: s.max!.xr } })) };
    const used: Project = { ...p, mvSupply: weaker };
    expect(impedanceToBoard(used, first.boardId).x).toBeGreaterThan(impedanceToBoard(p, first.boardId).x);
    expect(impedanceToBoard(used, second.boardId)).toEqual(impedanceToBoard(p, second.boardId));
    expect(used.gridSources).toBe(p.gridSources);
    expect(mvNetworkText(used)).toContain('imported from MV Design Studio');
    expect(staleStudies(runCalculations(p), used)).toContain('fault');
  });

  it('follows a renamed board', () => {
    const p = base();
    const used: Project = { ...p, mvSupply: pkgOf(p) };
    const from = used.mvSupply!.transformers[0].boardId;
    expect(renamePanels(used, [{ from, to: 'MDB-NEW' }]).mvSupply!.transformers[0].boardId).toBe('MDB-NEW');
  });

  it('reads a supply file and names a wrong one', () => {
    const pkg = pkgOf(base());
    expect(readMvSupply(JSON.stringify(pkg))).toEqual(pkg);
    expect(() => readMvSupply('{')).toThrow('not a JSON');
    expect(() => readMvSupply('{"kind":"lv-demand"}')).toThrow('LV demand file');
  });
});
