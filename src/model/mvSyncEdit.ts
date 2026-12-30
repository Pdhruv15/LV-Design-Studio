import type { MvSyncCubicle, MvSyncCubicleType, MvSyncPanel, Project } from '../types';
import { mergeSuggestion, suggestCubicles, syncPanelsOf } from '../calc/mvSyncPanel';

/** Pure edit operations on MV synchronising panels. Every function returns a new Project
 * without mutating the input; an unknown panel or cubicle id returns the same Project object. */

const FIXED_TYPES: ReadonlySet<MvSyncCubicleType> = new Set(['bus-section', 'bus-riser']);

function applyPatch<T extends object>(obj: T, patch: NoInfer<Partial<T>>): T {
  const next = { ...obj } as Record<string, unknown>;
  for (const [k, v] of Object.entries(patch)) {
    if (v === undefined) delete next[k];
    else next[k] = v;
  }
  return next as T;
}

function findPanel(project: Project, panelId: string): MvSyncPanel | undefined {
  return syncPanelsOf(project).find((p) => p.id === panelId);
}

/** Save `updated` into `project.mvSyncPanels` (replacing an existing stored panel or appending a newly written one). */
function savePanel(project: Project, updated: MvSyncPanel): Project {
  const existing = project.mvSyncPanels ?? [];
  const idx = existing.findIndex((p) => p.id === updated.id);
  const mvSyncPanels = idx >= 0
    ? existing.map((p, i) => (i === idx ? updated : p))
    : [...existing, updated];
  return { ...project, mvSyncPanels };
}

function lastIndex<T>(list: readonly T[], pred: (x: T) => boolean): number {
  for (let i = list.length - 1; i >= 0; i--) if (pred(list[i])) return i;
  return -1;
}

function uniqueId(used: Set<string>, base: string): string {
  if (!used.has(base)) return base;
  for (let n = 2; ; n++) {
    const cand = `${base}:${n}`;
    if (!used.has(cand)) return cand;
  }
}

/** Materialise an unstored (or suggestion-only) panel into `project.mvSyncPanels` with its suggested cubicles. */
export function writeDown(project: Project, panelId: string): Project {
  const found = findPanel(project, panelId);
  if (!found) return project;
  const isStored = (project.mvSyncPanels ?? []).some((p) => p.id === panelId);
  if (isStored && found.cubicles) return project;
  const written: MvSyncPanel = { ...found, cubicles: found.cubicles ? found.cubicles.map((c) => ({ ...c })) : suggestCubicles(project, found) };
  return savePanel(project, written);
}

/** Patch panel-level settings; a field patched to `undefined` is deleted (reverting to the suggested value).
 * A panel still on its suggested cubicles stays so. On a written-down panel a change to one section takes out the bus section
 * and riser and puts every cubicle on section A; a change to two adds what is missing. */
export function patchSyncPanel(project: Project, panelId: string, patch: Partial<Omit<MvSyncPanel, 'id'>>): Project {
  const found = findPanel(project, panelId);
  if (!found) return project;
  const next = applyPatch(found, patch);
  if (!('sections' in patch) || patch.cubicles || !next.cubicles || (next.sections ?? 2) === (found.sections ?? 2)) return savePanel(project, next);
  const cubicles = next.sections === 1
    ? next.cubicles.filter((c) => !FIXED_TYPES.has(c.type)).map((c): MvSyncCubicle => ({ ...c, section: 'A' }))
    : mergeSuggestion(project, next);
  return savePanel(project, { ...next, cubicles });
}

/** Patch one cubicle's fields; a field patched to `undefined` is deleted (reverting to the suggested value). */
export function patchCubicle(project: Project, panelId: string, cubicleId: string, patch: Partial<Omit<MvSyncCubicle, 'id'>>): Project {
  const found = findPanel(project, panelId);
  if (!found) return project;
  const cubicles = found.cubicles ?? suggestCubicles(project, found);
  const idx = cubicles.findIndex((c) => c.id === cubicleId);
  if (idx < 0) return project;
  const nextCubicles = cubicles.map((c, i) => (i === idx ? applyPatch(c, patch) : c));
  return savePanel(project, { ...found, cubicles: nextCubicles });
}

/** Insert position for a new or moved cubicle in `section` when no `afterId` is given. */
function insertIndexFor(cubicles: readonly MvSyncCubicle[], type: MvSyncCubicleType, section: 'A' | 'B'): number {
  if (type === 'bus-section') {
    const lastA = lastIndex(cubicles, (c) => c.section === 'A' && !FIXED_TYPES.has(c.type));
    if (lastA >= 0) return lastA + 1;
    const riser = cubicles.findIndex((c) => c.type === 'bus-riser');
    if (riser >= 0) return riser;
    const firstB = cubicles.findIndex((c) => c.section === 'B');
    return firstB >= 0 ? firstB : cubicles.length;
  }
  if (type === 'bus-riser') {
    const sec = cubicles.findIndex((c) => c.type === 'bus-section');
    if (sec >= 0) return sec + 1;
    const firstB = cubicles.findIndex((c) => c.section === 'B');
    return firstB >= 0 ? firstB : cubicles.length;
  }
  if (type === 'generator') {
    const lastGen = lastIndex(cubicles, (c) => c.type === 'generator' && c.section === section);
    if (lastGen >= 0) return lastGen + 1;
    if (section === 'A') return 0;
    const riser = cubicles.findIndex((c) => c.type === 'bus-riser');
    if (riser >= 0) return riser + 1;
    const firstB = cubicles.findIndex((c) => c.section === 'B');
    return firstB >= 0 ? firstB : cubicles.length;
  }
  if (section === 'A') {
    const lastA = lastIndex(cubicles, (c) => c.section === 'A' && !FIXED_TYPES.has(c.type));
    if (lastA >= 0) return lastA + 1;
    const boundary = cubicles.findIndex((c) => c.type === 'bus-section' || c.section === 'B');
    return boundary >= 0 ? boundary : cubicles.length;
  }
  const lastB = lastIndex(cubicles, (c) => c.section === 'B');
  return lastB >= 0 ? lastB + 1 : cubicles.length;
}

/** Add a new cubicle of `type` in `section`, optionally right after `afterId`. */
export function addCubicle(project: Project, panelId: string, type: MvSyncCubicleType, section: 'A' | 'B', afterId?: string): Project {
  const found = findPanel(project, panelId);
  if (!found) return project;
  const cubicles = [...(found.cubicles ?? suggestCubicles(project, found))];
  let at: number;
  if (afterId !== undefined) {
    const idx = cubicles.findIndex((c) => c.id === afterId);
    if (idx < 0) return project;
    at = idx + 1;
  } else {
    at = insertIndexFor(cubicles, type, section);
  }
  const prefix = type === 'generator' ? 'gen'
    : type === 'outgoing' ? 'out'
      : type === 'bus-vt' ? 'vt'
        : type === 'bus-section' ? 'section'
          : type === 'bus-riser' ? 'riser'
            : 'spare';
  const base = FIXED_TYPES.has(type) ? prefix : `${prefix}:${section}`;
  const id = uniqueId(new Set(cubicles.map((c) => c.id)), base);
  const added: MvSyncCubicle = { id, type, section };
  cubicles.splice(at, 0, added);
  return savePanel(project, { ...found, cubicles });
}

/** Duplicate a cubicle right after itself. A duplicated generator loses its `sourceId` and `setNo`;
 * `bus-section` and `bus-riser` cannot be duplicated. */
export function duplicateCubicle(project: Project, panelId: string, cubicleId: string): Project {
  const found = findPanel(project, panelId);
  if (!found) return project;
  const cubicles = [...(found.cubicles ?? suggestCubicles(project, found))];
  const idx = cubicles.findIndex((c) => c.id === cubicleId);
  if (idx < 0) return project;
  const orig = cubicles[idx];
  if (FIXED_TYPES.has(orig.type)) return project;
  const id = uniqueId(new Set(cubicles.map((c) => c.id)), `${orig.id}:copy`);
  const copy: MvSyncCubicle = { ...orig, id, ...(orig.relays ? { relays: [...orig.relays] } : {}) };
  if (copy.type === 'generator') {
    delete copy.sourceId;
    delete copy.setNo;
  }
  cubicles.splice(idx + 1, 0, copy);
  return savePanel(project, { ...found, cubicles });
}

/** Remove one cubicle from a panel. */
export function removeCubicle(project: Project, panelId: string, cubicleId: string): Project {
  const found = findPanel(project, panelId);
  if (!found) return project;
  const cubicles = found.cubicles ?? suggestCubicles(project, found);
  if (!cubicles.some((c) => c.id === cubicleId)) return project;
  return savePanel(project, { ...found, cubicles: cubicles.filter((c) => c.id !== cubicleId) });
}

/** Move a cubicle one slot left or right within its own bus section. */
export function moveCubicle(project: Project, panelId: string, cubicleId: string, dir: 'left' | 'right'): Project {
  const found = findPanel(project, panelId);
  if (!found) return project;
  const cubicles = [...(found.cubicles ?? suggestCubicles(project, found))];
  const idx = cubicles.findIndex((c) => c.id === cubicleId);
  if (idx < 0) return project;
  const cur = cubicles[idx];
  if (FIXED_TYPES.has(cur.type)) return project;
  const sameSection = cubicles
    .map((c, i) => ({ c, i }))
    .filter(({ c }) => c.section === cur.section && !FIXED_TYPES.has(c.type))
    .map(({ i }) => i);
  const posInSec = sameSection.indexOf(idx);
  const targetPos = dir === 'left' ? posInSec - 1 : posInSec + 1;
  if (targetPos < 0 || targetPos >= sameSection.length) return project;
  const swapIdx = sameSection[targetPos];
  [cubicles[idx], cubicles[swapIdx]] = [cubicles[swapIdx], cubicles[idx]];
  return savePanel(project, { ...found, cubicles });
}

/** Move a cubicle to the other bus section. `bus-section` and `bus-riser` cannot be moved. */
export function moveToSection(project: Project, panelId: string, cubicleId: string, section: 'A' | 'B'): Project {
  const found = findPanel(project, panelId);
  if (!found) return project;
  const cubicles = [...(found.cubicles ?? suggestCubicles(project, found))];
  const idx = cubicles.findIndex((c) => c.id === cubicleId);
  if (idx < 0) return project;
  const cur = cubicles[idx];
  if (FIXED_TYPES.has(cur.type) || cur.section === section) return project;
  cubicles.splice(idx, 1);
  const moved: MvSyncCubicle = { ...cur, section };
  const at = insertIndexFor(cubicles, moved.type, section);
  cubicles.splice(at, 0, moved);
  return savePanel(project, { ...found, cubicles });
}

/** Merge suggested missing cubicles (sets, bus VTs, bus section/riser) into the panel without removing or altering stored ones. */
export function suggestPanels(project: Project, panelId: string): Project {
  const found = findPanel(project, panelId);
  if (!found) return project;
  return savePanel(project, { ...found, cubicles: mergeSuggestion(project, found) });
}
