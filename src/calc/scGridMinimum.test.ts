import { describe, expect, it } from 'vitest';
import type { GridSource, Project } from '../types';
import { mvSamples } from '../model/mvSamples';
import { minFaultAtBoardKa } from './minFault';
import { faultWithUnits, impedanceToBoard } from './electrical';
import { scStudyOf } from './scFromSld';

const radial = mvSamples().find((s) => s.file === '01-radial.lvds')!.project;
const id = radial.boards.find((b) => !b.upstreamId && b.sourceKva)!.id;
const withGrid = (patch: Partial<GridSource>): Project => ({ ...radial, gridSources: radial.gridSources!.map((g) => ({ ...g, faultMva: undefined, faultMvaMin: undefined, faultKa: 20, faultKaMin: undefined, ...patch })) });
const solver = (p: Project) => scStudyOf(p).solution.buses.find((b) => b.id === id)!;

describe('short circuit solver: the minimum level of an ordinary grid source', () => {
  it.each<[string, Partial<GridSource>]>([
    ['typed in kA', { faultKaMin: 8 }],
    ['typed in MVA', { faultMvaMin: Math.sqrt(3) * 11 * 8 }],
    ['typed above the maximum', { faultKaMin: 30 }],
    ['typed with no maximum', { faultKa: undefined, faultKaMin: 8 }],
    ['through an intake transformer', { faultKaMin: 8, intakeTx: { kva: 20000, zPct: 10, hvKv: 33 } } as Partial<GridSource>],
    ['none typed', {}]
  ])('%s: as the board study', (_name, patch) => {
    const p = withGrid(patch);
    expect(solver(p).ikMinKa).toBeCloseTo(minFaultAtBoardKa(p, id)!, 1);
  });

  it('a minimum in kA gives the same as the same level in MVA, lower than with none, and leaves the maximum alone', () => {
    const ka = solver(withGrid({ faultKaMin: 8 })), mva = solver(withGrid({ faultMvaMin: Math.sqrt(3) * 11 * 8 })), none = solver(withGrid({}));
    expect(ka.ikMinKa).toBeCloseTo(mva.ikMinKa!, 9);
    expect(ka.ikMinKa).toBeLessThan(none.ikMinKa!);
    expect(ka.ikMaxKa).toBeCloseTo(none.ikMaxKa!, 9);
    const p = withGrid({ faultKaMin: 8 });
    expect(ka.ikMaxKa).toBeCloseTo(faultWithUnits(p, id, impedanceToBoard(p, id)).ikKa, 1);
  });
});
