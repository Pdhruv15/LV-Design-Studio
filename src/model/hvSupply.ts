import type { GridIntakeTx, GridSource, MvSource, MvSourceKind, Project, Rmu } from '../types';
import { gridSourceOf } from '../calc/electrical';
import { dropGridFromLinks } from './mvMesh';
import { INTAKE_TX_KVA, typicalImpedancePct } from '../calc/sizeLists';

/** Edits of the MV supply (grid sources) and the RMU records. */

/** Shared option lists for RMU ratings (HvSupplyCard RMU table and the SLD RMU edit dialog). */
export const RMU_RATED_KVS = [12, 24, 36] as const;
export const RMU_IK_DURATIONS = [1, 3] as const;
export const RMU_NORMALLY_OPEN: readonly { value: NonNullable<Rmu['normallyOpen']>; label: string }[] = [
  { value: 'R1', label: 'R1' },
  { value: 'R2', label: 'R2' }
];
export const RMU_INSULATIONS: readonly { value: NonNullable<Rmu['insulation']>; label: string }[] = [
  { value: 'SF6', label: 'SF6' },
  { value: 'solid', label: 'Solid' },
  { value: 'air', label: 'Air' },
  { value: 'eco-gas', label: 'Eco-gas' }
];
export const RMU_TOFFS: readonly { value: NonNullable<Rmu['tOff']>; label: string }[] = [
  { value: 'fuse', label: 'Switch-fuse' },
  { value: 'vcb', label: 'Breaker + relay' }
];
export const RMU_OWNERS: readonly { value: NonNullable<Rmu['owner']>; label: string }[] = [
  { value: 'authority', label: 'Authority' },
  { value: 'consumer', label: 'Consumer' }
];

/** Next free "GRID-n" id. */
export function nextGridId(project: Project): string {
  const used = new Set((project.gridSources ?? []).map((g) => g.id));
  let n = 0, id;
  do { id = `GRID-${++n}`; } while (used.has(id));
  return id;
}

/** Add a grid source: 11 kV, fault level to be entered; no operator unless one is given. */
export function addGridSource(project: Project, operator?: string): Project {
  const id = nextGridId(project);
  return { ...project, gridSources: [...(project.gridSources ?? []), { id, name: id, ...(operator ? { operator } : {}), kv: 11 }] };
}

/** HV side voltage a new intake transformer starts at: 132 kV for HV/MV, 33 kV for MV/MV. */
export const INTAKE_HV_KV: Record<GridIntakeTx['role'], number> = { 'hv-mv': 132, 'mv-mv': 33 };

/** A new intake transformer for a grid source: the next intake rating at or above the total kVA of the transformers it
 * feeds (at least the smallest rating), the typical impedance for that size, one unit. */
export function newIntakeTx(project: Project, gridId: string, role: GridIntakeTx['role'] = 'hv-mv'): GridIntakeTx {
  const g = (project.gridSources ?? []).find((s) => s.id === gridId);
  const fed = g ? project.boards.filter((b) => !b.upstreamId && b.sourceKva && b.sourceKva > 0 && gridSourceOf(project, b)?.id === g.id).reduce((t, b) => t + b.sourceKva!, 0) : 0;
  const kva = INTAKE_TX_KVA.find((k) => k >= fed - 1e-9) ?? INTAKE_TX_KVA[INTAKE_TX_KVA.length - 1];
  return { role, hvKv: INTAKE_HV_KV[role], kva, zPct: typicalImpedancePct(kva) };
}

/** Change a grid source; blank optional values are dropped. */
export function updateGridSource(project: Project, id: string, patch: Partial<GridSource>): Project {
  return { ...project, gridSources: (project.gridSources ?? []).map((g) => (g.id === id ? clean({ ...g, ...patch, id }) : g)) };
}

/** Remove a grid source and the RMU / MV loop / MV source links to it. */
export function removeGridSource(project: Project, id: string): Project {
  const gridSources = (project.gridSources ?? []).filter((g) => g.id !== id);
  const rmus = (project.rmus ?? []).map((r) => (r.sourceId === id ? clean({ ...r, sourceId: undefined }) : r));
  const mvLoops = (project.mvLoops ?? []).map((l) => (l.sourceId === id ? clean({ ...l, sourceId: undefined }) : l));
  const mvSources = (project.mvSources ?? []).map((s) => (s.gridSourceId === id ? clean({ ...s, gridSourceId: undefined }) : s));
  const { gridSources: _g, rmus: _r, mvLoops: _l, mvSources: _m, ...rest } = dropGridFromLinks(project, id);
  return {
    ...rest,
    ...(gridSources.length ? { gridSources } : {}),
    ...(rmus.length ? { rmus } : {}),
    ...(mvLoops.length ? { mvLoops } : {}),
    ...(mvSources.length ? { mvSources } : {})
  };
}

/** Next free "MVS-n" id. */
export function nextMvSourceId(project: Project): string {
  const used = new Set((project.mvSources ?? []).map((s) => s.id));
  let n = 0, id;
  do { id = `MVS-${++n}`; } while (used.has(id));
  return id;
}

const MV_SOURCE_DEFAULTS: Record<MvSourceKind, { label: string; kva: number; units?: number; xdPct?: number }> = {
  generator: { label: 'Genset', kva: 2000, units: 1, xdPct: 15 },
  pv: { label: 'PV', kva: 1000 },
  wind: { label: 'Wind', kva: 2000 },
  battery: { label: 'BESS', kva: 1000 },
  other: { label: 'Source', kva: 1000 },
};

/** Add an MV generation or storage source with defaults for its kind. */
export function addMvSource(project: Project, kind: MvSourceKind = 'generator'): Project {
  const id = nextMvSourceId(project);
  const d = MV_SOURCE_DEFAULTS[kind];
  const usedNames = new Set((project.mvSources ?? []).map((s) => s.name));
  let n = 0, name;
  do { name = `${d.label} ${++n}`; } while (usedNames.has(name));
  const src: MvSource = {
    id,
    name,
    kind,
    kva: d.kva,
    ...(d.units !== undefined ? { units: d.units } : {}),
    ...(d.xdPct !== undefined ? { xdPct: d.xdPct } : {}),
  };
  return { ...project, mvSources: [...(project.mvSources ?? []), src] };
}

/** Change an MV source; blank optional values are dropped. */
export function updateMvSource(project: Project, id: string, patch: Partial<MvSource>): Project {
  if (!project.mvSources?.length) return project;
  return { ...project, mvSources: project.mvSources.map((s) => (s.id === id ? clean({ ...s, ...patch, id }) : s)) };
}

/** The MV source kinds with their names on screen. */
export const MV_SOURCE_KINDS: readonly { value: MvSourceKind; label: string }[] = [
  { value: 'generator', label: 'Genset' },
  { value: 'pv', label: 'PV' },
  { value: 'wind', label: 'Wind' },
  { value: 'battery', label: 'BESS' },
  { value: 'other', label: 'Other' },
];

/** Change an MV source's kind and drop what the new kind does not use (X″d or fault multiple, N+1, minimum load, kWh, grid-forming). */
export function setMvSourceKind(project: Project, id: string, kind: MvSourceKind): Project {
  const s = (project.mvSources ?? []).find((x) => x.id === id);
  if (!s) return project;
  return updateMvSource(project, id, {
    kind,
    ...(kind === 'generator' ? { xdPct: s.xdPct ?? 15, faultMultiple: undefined, gridForming: undefined } : { nPlusOne: undefined, minLoadPct: undefined }),
    ...(kind === 'pv' || kind === 'battery' ? { xdPct: undefined } : {}),
    ...(kind !== 'battery' ? { kwh: undefined } : {}),
    ...(kind !== 'pv' && kind !== 'wind' ? { gridForming: undefined } : {}),
  });
}

/** Remove an MV source; drops the mvSources key when none remain. */
export function removeMvSource(project: Project, id: string): Project {
  const mvSources = (project.mvSources ?? []).filter((s) => s.id !== id);
  const { mvSources: _m, ...rest } = project;
  return mvSources.length ? { ...rest, mvSources } : rest;
}

/** Change an RMU's details (made on the first change); a record left with only its name is removed. */
export function updateRmu(project: Project, name: string, patch: Partial<Rmu>): Project {
  const key = name.trim();
  const list = project.rmus ?? [];
  const r = clean({ ...(list.find((x) => x.name === key) ?? { name: key }), ...patch, name: key });
  const others = list.filter((x) => x.name !== key);
  const rmus = Object.keys(r).length > 1 ? [...others, r].sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true })) : others;
  const { rmus: _r, ...rest } = project;
  return rmus.length ? { ...rest, rmus } : rest;
}

/** Drop undefined, empty-string and NaN values. */
function clean<T extends object>(o: T): T {
  return Object.fromEntries(Object.entries(o).filter(([, v]) => v !== undefined && v !== '' && !(typeof v === 'number' && Number.isNaN(v)))) as T;
}
