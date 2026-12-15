import type { GridSource, MvSource, MvSourceKind, Project, Rmu } from '../types';

/** Edits of the MV supply (grid sources) and the RMU records. */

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
  const { gridSources: _g, rmus: _r, mvLoops: _l, mvSources: _m, ...rest } = project;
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

/** Add an MV generation or storage source with defaults for its kind (optional patch overrides defaults). */
export function addMvSource(project: Project, kind: MvSourceKind = 'generator', patch?: Partial<Omit<MvSource, 'id' | 'kind'>>): Project {
  const id = nextMvSourceId(project);
  const d = MV_SOURCE_DEFAULTS[kind];
  const usedNames = new Set((project.mvSources ?? []).map((s) => s.name));
  let n = 0, name;
  do { name = `${d.label} ${++n}`; } while (usedNames.has(name));
  const src: MvSource = clean({
    id,
    name,
    kind,
    kva: d.kva,
    ...(d.units !== undefined ? { units: d.units } : {}),
    ...(d.xdPct !== undefined ? { xdPct: d.xdPct } : {}),
    ...patch,
  });
  return { ...project, mvSources: [...(project.mvSources ?? []), src] };
}

/** Add an MV source from the SLD (menu or equipment strip): same defaults as HvSupplyCard, with generator sets
 * starting as 3 sets N+1 on a synchronising panel. Links to `gridId` when targeting a non-first grid source. */
export function addSldMvSource(project: Project, kind: MvSourceKind, gridId?: string): Project {
  const firstId = project.gridSources?.[0]?.id;
  const gridSourceId = gridId && gridId !== firstId ? gridId : undefined;
  return addMvSource(project, kind, {
    ...(kind === 'generator' ? { units: 3, nPlusOne: true } : {}),
    ...(gridSourceId ? { gridSourceId } : {}),
  });
}

/** Update a grid source (creating the default 11 kV grid source first when the project has none yet). */
export function updateOrCreateGridSource(project: Project, gridId: string | undefined, patch: Partial<GridSource>): Project {
  const existing = gridId ? (project.gridSources ?? []).find((g) => g.id === gridId) : project.gridSources?.[0];
  if (existing) return updateGridSource(project, existing.id, patch);
  const withGrid = addGridSource(project);
  const id = withGrid.gridSources![withGrid.gridSources!.length - 1].id;
  return updateGridSource(withGrid, id, patch);
}

/** Change an MV source; blank optional values are dropped. */
export function updateMvSource(project: Project, id: string, patch: Partial<MvSource>): Project {
  if (!project.mvSources?.length) return project;
  return { ...project, mvSources: project.mvSources.map((s) => (s.id === id ? clean({ ...s, ...patch, id }) : s)) };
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
