import type { CadAccessory, LvPoint, PlacedItem } from '../../model/cadDevices';
import { erasedOf } from '../../model/cadErased';
import { groupsOf, restoreGroupMemberships, type CadGroup } from '../../model/cadGroups';
import { angleBetween } from '../../model/cadLayerTools';
import { sketchOf, withSketchItems } from '../../model/cadSketch';
import type { LevelRef } from '../../model/levels';
import { updateCircuit } from '../../model/schedule';
import type { ElvDevice } from '../../elv/placed';
import type { Project, SketchItem } from '../../types';

type Pt = [number, number];

/** Pure helpers for Design CAD's MEASUREGEOM (MEA) and OOPS (OO) commands: option parsing, radius/angle maths,
 * formatting, and a single-slot last-erased store. */

export const MEASUREGEOM_PROMPT = 'MEASUREGEOM  [Distance/Radius/Angle/Area] <Distance>:';
export const OOPS_EMPTY = 'OOPS  Nothing erased to bring back.';

export type MeasureGeomOption = 'distance' | 'radius' | 'angle' | 'area';

/** Parses what is typed at the MEASUREGEOM prompt: D or Enter → Distance, R → Radius, A → Angle, AR → Area. */
export function parseMeasureGeomOption(raw: string): MeasureGeomOption | undefined {
  const c = raw.trim().toUpperCase();
  if (c === '' || c === 'D' || c === 'DI' || c === 'DIST' || c === 'DISTANCE') return 'distance';
  if (c === 'R' || c === 'RAD' || c === 'RADIUS') return 'radius';
  if (c === 'A' || c === 'AN' || c === 'ANG' || c === 'ANGLE') return 'angle';
  if (c === 'AR' || c === 'AREA') return 'area';
  return undefined;
}

/** Radius and diameter in drawing units for a circle or arc, or undefined for a non-positive / non-finite radius. */
export function measureRadius(r: number): { radius: number; diameter: number } | undefined {
  if (!Number.isFinite(r) || r <= 0) return undefined;
  return { radius: r, diameter: r * 2 };
}

/** Formats MEASUREGEOM Radius output in drawing units rounded to 2 decimal places. */
export function formatRadiusMeasure(r: number): string {
  const m = measureRadius(r);
  if (!m) return 'MEASUREGEOM  No valid radius.';
  return `MEASUREGEOM  Radius = ${m.radius.toFixed(2)}, Diameter = ${m.diameter.toFixed(2)}`;
}

/** Included anticlockwise sweep angle of an arc in degrees, given its centre and anticlockwise start/end points. */
export function arcSweepDeg(c: Pt, start: Pt, end: Pt): number | undefined {
  if (Math.hypot(start[0] - c[0], start[1] - c[1]) < 1e-12 || Math.hypot(end[0] - c[0], end[1] - c[1]) < 1e-12) return undefined;
  const a0 = Math.atan2(start[1] - c[1], start[0] - c[0]);
  const a1 = Math.atan2(end[1] - c[1], end[0] - c[0]);
  const sweep = (((a1 - a0) % (2 * Math.PI)) + 2 * Math.PI) % (2 * Math.PI);
  return ((sweep < 1e-9 ? 2 * Math.PI : sweep) * 180) / Math.PI;
}

/** Angle between two line segments in degrees (acute and supplementary), or undefined when parallel / degenerate. */
export function measureLinesAngle(a: [Pt, Pt], b: [Pt, Pt]): { deg: number; other: number } | undefined {
  return angleBetween(a[0], a[1], b[0], b[1]);
}

/** Formats MEASUREGEOM Angle output for an arc (degrees, 2 decimals). */
export function formatArcAngleMeasure(deg: number): string {
  return `MEASUREGEOM  Angle = ${deg.toFixed(2)}°`;
}

/** Formats MEASUREGEOM Angle output for two lines (degrees, 2 decimals). */
export function formatLinesAngleMeasure(angle: { deg: number; other: number } | undefined): string {
  if (!angle) return 'MEASUREGEOM  The lines are parallel.';
  return `MEASUREGEOM  Angle = ${angle.deg.toFixed(2)}° (the other side ${angle.other.toFixed(2)}°)`;
}

// ---- OOPS last-erased store

export interface ErasedBoardPlacement {
  id: string;
  planPoint: { x: number; y: number };
  level?: LevelRef;
  location?: string;
}

export interface ErasedSet {
  file?: string;
  sketch: SketchItem[];
  groups?: CadGroup[];
  dwHandles: string[];
  lvPoints: LvPoint[];
  elvDevices: ElvDevice[];
  accessories: CadAccessory[];
  boards: ErasedBoardPlacement[];
}

export interface CaptureErasedInput {
  file?: string;
  sketch?: readonly SketchItem[];
  dwHandles?: readonly string[];
  devices?: readonly PlacedItem[];
}

/** Captures the objects about to be removed by one ERASE so OOPS can bring them back later. */
export function captureErased(project: Project, input: CaptureErasedInput): ErasedSet {
  const sketch = (input.sketch ?? []).map((it) => ({ ...it }));
  const erasedIds = new Set(sketch.map((it) => it.id));
  const groups = input.file && erasedIds.size
    ? groupsOf(project, input.file)
      .filter((g) => g.members.some((id) => erasedIds.has(id)))
      .map((g) => ({ name: g.name, members: [...g.members] }))
    : [];
  const dwHandles = [...new Set((input.dwHandles ?? []).map((h) => h.trim().toUpperCase()).filter(Boolean))];
  const lvPoints: LvPoint[] = [];
  const elvDevices: ElvDevice[] = [];
  const accessories: CadAccessory[] = [];
  const boards: ErasedBoardPlacement[] = [];
  for (const dev of input.devices ?? []) {
    if (dev.what === 'lv') {
      const found = (project.lvPoints ?? []).find((x) => x.id === dev.id);
      if (found) lvPoints.push({ ...found });
    } else if (dev.what === 'elv') {
      const found = (project.elvDevices ?? []).find((x) => x.id === dev.id);
      if (found) elvDevices.push({ ...found });
    } else if (dev.what === 'acc') {
      const found = (project.cadAccessories ?? []).find((x) => x.id === dev.id);
      if (found) accessories.push({ ...found });
    } else if (dev.what === 'board') {
      const found = project.boards.find((b) => b.id === dev.id);
      if (found?.planPoint) {
        boards.push({
          id: found.id,
          planPoint: { ...found.planPoint },
          ...(found.level ? { level: { ...found.level } } : {}),
          ...(found.location !== undefined ? { location: found.location } : {})
        });
      }
    }
  }
  return { ...(input.file ? { file: input.file } : {}), sketch, ...(groups.length ? { groups } : {}), dwHandles, lvPoints, elvDevices, accessories, boards };
}

/** Whether an erased set holds at least one object. */
export function hasErasedItems(set: ErasedSet): boolean {
  return set.sketch.length > 0
    || set.dwHandles.length > 0
    || set.lvPoints.length > 0
    || set.elvDevices.length > 0
    || set.accessories.length > 0
    || set.boards.length > 0;
}

const fileKey = (file: string) => file.trim().toLowerCase();

/** Removes only `handles` from `project.cadErased` for `file`, leaving any other erased handles untouched. */
export function withoutErasedHandles(project: Project, file: string, handles: readonly string[]): { project: Project; restored: number } {
  const existing = erasedOf(project, file);
  if (!existing.length || !handles.length) return { project, restored: 0 };
  const restore = new Set(handles.map((h) => h.trim().toUpperCase()).filter(Boolean));
  const kept = existing.filter((h) => !restore.has(h.toUpperCase()));
  const restored = existing.length - kept.length;
  if (!restored) return { project, restored: 0 };
  const key = fileKey(file);
  const { [key]: _old, ...rest } = project.cadErased ?? {};
  const nextMap = kept.length ? { ...rest, [key]: kept } : rest;
  return { project: { ...project, cadErased: Object.keys(nextMap).length ? nextMap : undefined }, restored };
}

const nextSketchSeq = (project: Project): number =>
  (project.cadSketch ?? []).flatMap((s) => s.items).reduce((m, it) => Math.max(m, Number(/^S(\d+)$/.exec(it.id)?.[1] ?? 0)), 0);

/** Brings back the objects held in `set` onto `project` without disturbing changes made since the ERASE. */
export function restoreErased(project: Project, set: ErasedSet): { project: Project; count: number; lvCount: number } {
  let next = project;
  let count = 0;
  let lvCount = 0;

  if (set.file && set.sketch.length) {
    const existing = sketchOf(next, set.file);
    const byId = new Map(existing.map((it) => [it.id, it]));
    let seq = nextSketchSeq(next);
    const add: SketchItem[] = [];
    const idMap = new Map<string, string>();
    for (const it of set.sketch) {
      const clash = byId.get(it.id);
      if (clash) {
        // Identical object already present (for example after Undo): do not duplicate it.
        if (JSON.stringify(clash) === JSON.stringify(it)) continue;
        // Another object created after ERASE reused the id: keep both by giving the restored object a new id.
        const fresh = `S${++seq}`;
        add.push({ ...it, id: fresh });
        idMap.set(it.id, fresh);
      } else {
        add.push({ ...it });
        idMap.set(it.id, it.id);
      }
    }
    if (add.length) {
      next = withSketchItems(next, set.file, [...existing, ...add]);
      if (set.groups?.length) next = restoreGroupMemberships(next, set.file, set.groups, idMap);
      count += add.length;
    }
  }

  if (set.file && set.dwHandles.length) {
    const r = withoutErasedHandles(next, set.file, set.dwHandles);
    if (r.restored) {
      next = r.project;
      count += r.restored;
    }
  }

  if (set.lvPoints.length) {
    const have = new Set((next.lvPoints ?? []).map((d) => d.id));
    const add = set.lvPoints.filter((d) => !have.has(d.id));
    if (add.length) {
      next = { ...next, lvPoints: [...(next.lvPoints ?? []), ...add] };
      for (const d of add) {
        const f = next.feeders.find((x) => x.id === d.feederId);
        if (f) {
          next = updateCircuit(next, d.feederId, {
            points: { ...(f.points ?? {}), [d.type]: Math.max(0, (f.points?.[d.type] ?? 0) + 1) }
          });
        }
      }
      count += add.length;
      lvCount += add.length;
    }
  }

  if (set.elvDevices.length) {
    const have = new Set((next.elvDevices ?? []).map((d) => d.id));
    const add = set.elvDevices.filter((d) => !have.has(d.id));
    if (add.length) {
      next = { ...next, elvDevices: [...(next.elvDevices ?? []), ...add] };
      count += add.length;
    }
  }

  if (set.accessories.length) {
    const have = new Set((next.cadAccessories ?? []).map((d) => d.id));
    const add = set.accessories.filter((d) => !have.has(d.id));
    if (add.length) {
      next = { ...next, cadAccessories: [...(next.cadAccessories ?? []), ...add] };
      count += add.length;
    }
  }

  if (set.boards.length) {
    const byId = new Map(set.boards.map((b) => [b.id, b]));
    let restoredBoards = 0;
    const boards = next.boards.map((b) => {
      const saved = byId.get(b.id);
      if (!saved || b.planPoint) return b;
      restoredBoards += 1;
      return {
        ...b,
        planPoint: { ...saved.planPoint },
        ...(saved.level ? { level: { ...saved.level } } : {}),
        ...(saved.location !== undefined ? { location: saved.location } : {})
      };
    });
    if (restoredBoards) {
      next = { ...next, boards };
      count += restoredBoards;
    }
  }

  return { project: next, count, lvCount };
}

/** Single-slot last-erased store: replaced by each new ERASE, consumed once by OOPS, and cleared. */
export interface LastErasedStore {
  record: (set: ErasedSet) => void;
  take: () => ErasedSet | null;
  peek: () => ErasedSet | null;
  clear: () => void;
}

export function createLastErasedStore(): LastErasedStore {
  let held: ErasedSet | null = null;
  return {
    record(set: ErasedSet) {
      if (hasErasedItems(set)) held = set;
    },
    take() {
      const out = held;
      held = null;
      return out;
    },
    peek() {
      return held;
    },
    clear() {
      held = null;
    }
  };
}
