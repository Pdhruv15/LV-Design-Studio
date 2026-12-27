import { floorLabel, floorList, type Floor, type LevelRef } from './levels';
import type { CadPlan, Project } from '../types';

/** The plans of a project in Design CAD: which drawing file is each level's plan. One file per level, and a file is the
 * plan of one level, so opening it shows that level (rooms and devices go to it). The file's path stays on this computer
 * (src/components/cad/cadState.ts); the project keeps only the file name. */

const same = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase();
const onLevel = (x: CadPlan, l: LevelRef) => x.building === l.building && x.level === l.level;

/** Levels a plan can be for (a typical group's first floor stands for the group). */
export const planFloors = (p: Project): Floor[] => floorList(p.building).filter((f) => !f.ref.index);

/** Every level with its plan file, if it has one. */
export function plansOf(p: Project): { floor: Floor; label: string; file?: string }[] {
  return planFloors(p).map((floor) => ({ floor, label: floorLabel(p.building, floor), file: p.cadPlans?.find((x) => onLevel(x, floor.ref))?.file }));
}

/** The plan of a level, if it has one. */
export const planOfLevel = (p: Project, level: LevelRef) => p.cadPlans?.find((x) => onLevel(x, level));

/** The level a file is the plan of. */
export function levelOfPlan(p: Project, file: string): Floor | undefined {
  const plan = p.cadPlans?.find((x) => same(x.file, file));
  return plan ? planFloors(p).find((f) => onLevel(plan, f.ref)) : undefined;
}

/** The project with `file` as the plan of `level`: it replaces that level's earlier plan, and stops being another
 * level's plan. */
export function withLevelPlan(p: Project, file: string, level: LevelRef, units?: number): Project {
  const rest = (p.cadPlans ?? []).filter((x) => !same(x.file, file) && !onLevel(x, level));
  return { ...p, cadPlans: [...rest, { building: level.building, level: level.level, file, ...(units !== undefined ? { units } : {}) }] };
}

/** The project with `file` as the plan of `level` in place of its earlier plan (the architect's next revision): what
 * was drawn over the earlier plan moves to the new one, and so do its layer settings (styles, current layer, layers
 * added, layer states). Devices are kept per level, so they stay as they are. */
export function replacePlan(p: Project, file: string, level: LevelRef, units?: number): { project: Project; replaced?: string } {
  const prev = p.cadPlans?.find((x) => onLevel(x, level)), before = prev?.file;
  let next = withLevelPlan(p, file, level, units);
  if (!before || same(before, file)) return { project: next };
  // The next revision keeps the level's base point (the architect's origin does not move between revisions).
  if (prev?.base) next = { ...next, cadPlans: next.cadPlans!.map((x) => (onLevel(x, level) ? { ...x, base: prev.base } : x)) };
  next = { ...next, ...moveKey(next.cadLayerStyle, before, file, 'cadLayerStyle'), ...moveKey(next.cadLayerFile, before, file, 'cadLayerFile') };
  const oldGroups = next.cadGroups?.find((x) => same(x.file, before));
  if (oldGroups && !next.cadGroups?.some((x) => same(x.file, file))) {
    next = { ...next, cadGroups: next.cadGroups!.map((x) => (x === oldGroups ? { ...x, file } : x)) };
  }
  const old = next.cadSketch?.find((x) => same(x.file, before));
  if (!old || next.cadSketch?.some((x) => same(x.file, file))) return { project: next, replaced: before };
  return { project: { ...next, cadSketch: next.cadSketch!.map((x) => (x === old ? { ...x, file } : x)) }, replaced: before };
}

/** A record kept per drawing file (key: the name in lower case) moved from one file to another, unless the other has one. */
function moveKey<K extends 'cadLayerStyle' | 'cadLayerFile'>(rec: Project[K], from: string, to: string, key: K): Partial<Project> {
  const all = rec as Record<string, unknown> | undefined;
  const a = from.trim().toLowerCase(), b = to.trim().toLowerCase();
  if (!all || !(a in all) || b in all) return {};
  const { [a]: moved, ...rest } = all;
  return { [key]: { ...rest, [b]: moved } } as Partial<Project>;
}

/** The project with the base point of `level`'s plan (drawing units of that plan), or without one (`undefined`). */
export function withPlanBase(p: Project, level: LevelRef, base: { x: number; y: number } | undefined): Project {
  if (!planOfLevel(p, level)) return p;
  return { ...p, cadPlans: p.cadPlans!.map((x) => {
    if (!onLevel(x, level)) return x;
    const { base: _old, ...rest } = x;
    return base ? { ...rest, base: { x: base.x, y: base.y } } : rest;
  }) };
}

/** The project without a plan for `level`. */
export function withoutLevelPlan(p: Project, level: LevelRef): Project {
  const rest = (p.cadPlans ?? []).filter((x) => !onLevel(x, level));
  const { cadPlans: _old, ...base } = p;
  return rest.length ? { ...base, cadPlans: rest } : base;
}
