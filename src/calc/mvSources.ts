import type { MvSource, Project } from '../types';

const pos = (v: number | undefined): v is number => typeof v === 'number' && Number.isFinite(v) && v > 0;
const unitsOf = (s: Pick<MvSource, 'units'>): number => (pos(s.units) ? s.units : 1);

/** MV generation / storage sources on the project's MV switchboards. */
export const mvSourcesOf = (project: Pick<Project, 'mvSources'>): MvSource[] => project.mvSources ?? [];

/** Grid source id an MV source joins (its own, else the project's first grid source). */
export const mvSourceGridId = (project: Pick<Project, 'gridSources'>, s: Pick<MvSource, 'gridSourceId'>): string | undefined =>
  s.gridSourceId ?? project.gridSources?.[0]?.id;

/** True when the MV source is modelled as a rotating machine (generator, or wind/other without a faultMultiple). */
export const mvSourceIsMachine = (s: Pick<MvSource, 'kind' | 'faultMultiple'>): boolean =>
  s.kind === 'generator' || ((s.kind === 'wind' || s.kind === 'other') && !pos(s.faultMultiple));

/** Total rated power (kVA) of an MV source across all its sets (kva × units). */
export const mvRatedKva = (s: Pick<MvSource, 'kva' | 'units'>): number => (pos(s.kva) ? s.kva * unitsOf(s) : 0);

/** N−1 firm capacity (kVA) of an MV source: minus one set when `nPlusOne` is set. */
export const mvFirmKva = (s: Pick<MvSource, 'kva' | 'units' | 'nPlusOne'>): number => {
  if (!pos(s.kva)) return 0;
  const u = unitsOf(s);
  return s.kva * (s.nPlusOne ? Math.max(0, u - 1) : u);
};

/** Total rated generation (kVA) of MV sources that are not off, across the project or for one grid source. */
export function mvGenerationKva(project: Pick<Project, 'mvSources' | 'gridSources'>, gridId?: string): number {
  let sum = 0;
  for (const s of mvSourcesOf(project)) {
    if (s.off) continue;
    if (gridId !== undefined && mvSourceGridId(project, s) !== gridId) continue;
    sum += mvRatedKva(s);
  }
  return sum;
}

/** True when an MV source can hold an islanded MV bus on its own (generator, battery, or grid-forming PV/wind). */
export const mvSourceFormsIsland = (s: Pick<MvSource, 'kind' | 'gridForming'>): boolean =>
  s.kind === 'generator' || s.kind === 'battery' || ((s.kind === 'pv' || s.kind === 'wind') && !!s.gridForming);

/** Active MV sources that hold the island on a grid source's MV bus when the grid is off. */
export function mvIslandHolders(project: Pick<Project, 'mvSources' | 'gridSources'>, gridId?: string): MvSource[] {
  const g = gridId !== undefined ? (project.gridSources ?? []).find((x) => x.id === gridId) : project.gridSources?.[0];
  if (!g?.off) return [];
  return mvSourcesOf(project).filter((s) =>
    !s.off && mvRatedKva(s) > 0 && mvSourceGridId(project, s) === g.id && (!g.couplerOpen || (s.section ?? 'A') === 'A') && mvSourceFormsIsland(s)
  );
}

/** True when the grid source is off and at least one generator set, battery or grid-forming PV/wind on its MV bus is on. */
export function mvIslandFormed(project: Pick<Project, 'mvSources' | 'gridSources'>, gridId?: string): boolean {
  return mvIslandHolders(project, gridId).length > 0;
}
