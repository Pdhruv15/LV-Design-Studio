import type { MvSupplyPackage } from '../exchange/mvBridge';
import type { GridSource, MvSource, Project } from '../types';
import { mvSourcesOf } from './mvSources';
import type { LevelSource } from './electrical';

/** The MV supply imported from MV Design Studio (`project.mvSupply`). For the transformers it covers, calculations use
 * it in place of the project's MV side, which is kept as entered; other transformers are fed as before. */

type Supply = MvSupplyPackage['supplies'][number];
export interface ImportedSupply { normal: LevelSource; other?: LevelSource }
interface Imported { byBoard: Map<string, ImportedSupply>; sources: LevelSource[]; inverters: MvSource[] }

/** Imported ids are marked, so they never meet the project's own; a mesh level keeps its `mesh:` start. */
const importedId = (id: string) => (id.startsWith('mesh:') ? `mesh:mvds:${id.slice(5)}` : `mvds:${id}`);

/** A supply of the package as the source it stands for. `c` is the MV voltage factor ratio, minimum to maximum. */
export function levelSource(s: Supply, c: number): LevelSource {
  // The short circuit solver reads a mesh supply's lowest level in kA, and needs one even where it equals the highest.
  const min = s.min ?? (s.id.startsWith('mesh:') && s.max ? { mva: s.max.mva * c, xr: s.max.xr } : undefined);
  return {
    id: s.id, name: s.name, kv: s.kv,
    ...(s.max ? { faultMva: s.max.mva, xr: s.max.xr } : {}),
    ...(min ? { faultMvaMin: min.mva, faultKaMin: min.mva / (Math.sqrt(3) * s.kv), xrMin: min.xr } : {}),
    ...(s.dead ? { off: true, dead: true } : {}),
    ...(s.noMin ? { noMin: s.noMin } : {})
  };
}

/** IEC 60909-0 Table 1, MV: c min 1.0 over c max 1.1. */
const C_RATIO = 1.0 / 1.1;
const cache = new WeakMap<MvSupplyPackage, Imported>();

function read(pkg: MvSupplyPackage): Imported {
  let hit = cache.get(pkg);
  if (hit) return hit;
  const byId = new Map(pkg.supplies.map((s) => [s.id, { ...levelSource(s, C_RATIO), id: importedId(s.id) }]));
  const byBoard = new Map<string, ImportedSupply>();
  for (const t of pkg.transformers) {
    const normal = byId.get(t.supplyId), other = t.alternateSupplyId ? byId.get(t.alternateSupplyId) : undefined;
    if (normal) byBoard.set(t.boardId, { normal, ...(other ? { other } : {}) });
  }
  const inverters = pkg.supplies.flatMap((s) => s.inverters.map((i) => ({ ...i, id: importedId(i.id), gridSourceId: importedId(s.id) })));
  hit = { byBoard, sources: [...byId.values()], inverters };
  cache.set(pkg, hit);
  return hit;
}

export const importedSupply = (project: Pick<Project, 'mvSupply'>, boardId: string): ImportedSupply | undefined =>
  project.mvSupply ? read(project.mvSupply).byBoard.get(boardId) : undefined;

/** Whether every transformer on the RMU takes its supply from the imported file. */
export function rmuImported(project: Pick<Project, 'mvSupply' | 'boards'>, rmu: string): boolean {
  if (!project.mvSupply) return false;
  const on = project.boards.filter((b) => !b.upstreamId && b.sourceKva && b.rmu?.trim() === rmu);
  return on.length > 0 && on.every((b) => importedSupply(project, b.id));
}

/** The grid sources calculations can meet: the project's own, then the imported ones. */
export const calcGridSources = (project: Pick<Project, 'gridSources' | 'mvSupply'>): GridSource[] =>
  project.mvSupply ? [...(project.gridSources ?? []), ...read(project.mvSupply).sources] : project.gridSources ?? [];

/** The MV sources calculations can meet. An own source naming no grid source stays on the project's first one. */
export const calcMvSources = (project: Pick<Project, 'mvSources' | 'gridSources' | 'mvSupply'>): MvSource[] => {
  if (!project.mvSupply) return mvSourcesOf(project);
  const own = mvSourcesOf(project).map((s) => (s.gridSourceId ? s : { ...s, gridSourceId: project.gridSources?.[0]?.id ?? 'none' }));
  return [...own, ...read(project.mvSupply).inverters];
};
