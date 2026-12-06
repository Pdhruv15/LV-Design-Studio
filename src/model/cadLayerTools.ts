import type { Project, SketchItem } from '../types';
import { deleteRefusal, withoutLayer, type CadLayerFile, type LayerGroup, type LayerRef } from './cadLayerState';
import { sketchOf, withSketchItems } from './cadSketch';

/** Design CAD → layer tools (LAYCUR, COPYTOLAYER, LAYMRG, LAYWALK) and the angle between two lines (ANGLE): pure
 * functions on the drawn objects and the drawing's layer record. Trays (E-TRAY) and cable routes (E-CABLE) keep their
 * own layers: they are left where they are, and counted as kept. */

const same = (a: string, b: string) => a.toLowerCase() === b.toLowerCase();
const keeps = (it: SketchItem) => !!it.tray || !!it.cable;

/** LAYCUR: the objects (by id) moved to a layer. `moved`: those that changed layer; `already`: those on it already;
 * `kept`: trays and routes, left on their own layers. */
export function toLayer(items: readonly SketchItem[], ids: readonly string[], layer: string): { items: SketchItem[]; moved: number; already: number; kept: number } {
  let moved = 0, already = 0, kept = 0;
  const out = items.map((it) => {
    if (!ids.includes(it.id)) return it;
    if (keeps(it)) { kept += 1; return it; }
    if (it.layer === layer) { already += 1; return it; }
    moved += 1; return { ...it, layer };
  });
  return { items: out, moved, already, kept };
}

/** COPYTOLAYER: copies in place of the objects (by id) on a layer, each with the id `newId()` gives. A copy is
 * independent: an associative hatch's link and a device tag's link are not copied. */
export function copiesToLayer(items: readonly SketchItem[], ids: readonly string[], layer: string, newId: () => string): { added: SketchItem[]; kept: number } {
  const added: SketchItem[] = [];
  let kept = 0;
  for (const it of items) {
    if (!ids.includes(it.id)) continue;
    if (keeps(it)) { kept += 1; continue; }
    const { assoc: _a, dtag: _d, ...rest } = it;
    added.push({ ...rest, id: newId(), layer });
  }
  return { added, kept };
}

/** Why a drawn layer cannot be merged into another, if it cannot (the text after `LAYMRG  `). `groupOf`: where a layer
 * comes from (undefined: no such layer). */
export function mergeRefusal(file: CadLayerFile, from: string, into: string, groupOf: (name: string) => LayerGroup | undefined): string | undefined {
  const gFrom = groupOf(from), gInto = groupOf(into);
  if (!gFrom) return `No layer ${from}.`;
  if (!gInto) return `No layer ${into}.`;
  if (gFrom === 'arch' || gInto === 'arch') return 'The architect\'s layers cannot be merged.';
  if (gFrom === 'ref' || gInto === 'ref') return 'A reference\'s layers cannot be merged.';
  if (same(from, into)) return 'Pick two different layers.';
  // The app's own layers keep their names, and the current layer is not removed (the delete refusal's texts).
  return deleteRefusal({ name: from, group: 'drawn' }, 0, file.current ?? 'LV-SKETCH');
}
/** LAYMRG: every object of `from` on `into`, and `from` removed from the drawing's layer record. */
export function mergeLayers(p: Project, file: string, from: string, into: string): { project: Project; count: number } {
  let count = 0;
  const items = sketchOf(p, file).map((it) => {
    if (!same(it.layer, from) || keeps(it)) return it;
    count += 1; return { ...it, layer: into };
  });
  return { project: withoutLayer(withSketchItems(p, file, items), file, from), count };
}
/** The drawn objects on a layer (all of them, trays and routes too: they never sit on a drawn layer). */
export const objectsOn = (items: readonly SketchItem[], layer: string) => items.filter((it) => same(it.layer, layer)).length;

/** LAYWALK: the layers to step through, in the palette's order: the drawn ones, then the architect's (a name once). */
export function walkOrder(rows: readonly LayerRef[]): string[] {
  const out: string[] = [];
  for (const g of ['drawn', 'arch'] as const) for (const r of rows) if (r.group === g && !out.some((n) => same(n, r.name))) out.push(r.name);
  return out;
}
/** The index after (dir 1) or before (dir -1) `i`, wrapping round the list. */
export const walkStep = (order: readonly string[], i: number, dir: 1 | -1) => (order.length ? (i + dir + order.length) % order.length : 0);

/** ANGLE: the angle between two lines (a1→a2 and b1→b2) as the acute side and the other side (degrees). Undefined
 * when they are parallel (within 1e-6 rad) or one has no length. Which end is which does not matter. */
export function angleBetween(a1: [number, number], a2: [number, number], b1: [number, number], b2: [number, number]): { deg: number; other: number } | undefined {
  const ax = a2[0] - a1[0], ay = a2[1] - a1[1], bx = b2[0] - b1[0], by = b2[1] - b1[1];
  if (!Math.hypot(ax, ay) || !Math.hypot(bx, by)) return undefined;
  const t = Math.atan2(Math.abs(ax * by - ay * bx), ax * bx + ay * by);
  const acute = Math.min(t, Math.PI - t);
  if (acute < 1e-6) return undefined;
  const deg = (acute * 180) / Math.PI;
  return { deg, other: 180 - deg };
}

/** New ids for copied objects: S<n>, after the highest in the project (as addSketch numbers them). */
export function idMaker(p: Project): () => string {
  let n = (p.cadSketch ?? []).flatMap((s) => s.items).reduce((m, it) => Math.max(m, Number(/^S(\d+)$/.exec(it.id)?.[1] ?? 0)), 0);
  return () => `S${++n}`;
}
