import { expandInsert, attdefAsText, type CadBlockDef } from './cadBlocks';
import { mleaderNote } from './cadMleader';
import { noteCorners } from './cadMtext';
import { constructionSegment, segmentsOf, typedPoint } from './cadSketch';
import { textCorners } from './cadText';
import type { PlacedItem } from './cadDevices';
import type { CadObject, CadText } from '../engines/cad/cadEngine';
import type { SketchItem } from '../types';

/** Typed selection modes at every "Select objects" prompt:
 * - F (Fence): pick points; objects crossed by the fence polyline are selected.
 * - WP (Window Polygon): objects wholly inside the polygon.
 * - CP (Crossing Polygon): objects inside or crossing the polygon.
 * - P (Previous): the previous selection set for this drawing (filtered to pickable objects).
 * - L (Last): the last drawn object that is visible and pickable. */

type Pt = [number, number];
type Seg = [Pt, Pt];

export type SelectionMode = 'fence' | 'wp' | 'cp' | 'previous' | 'last';
export type PolySelectionKind = 'fence' | 'wp' | 'cp';
export interface ActiveSelectionMode { kind: PolySelectionKind; pts: Pt[] }
export interface SelectionSnapshot { deviceKeys: string[]; sketchIds: string[]; dwHandles: string[] }

const EPS = 1e-9;
const CHAR_W = 0.65;

const sub = (a: Pt, b: Pt): Pt => [a[0] - b[0], a[1] - b[1]];
const dot = (a: Pt, b: Pt) => a[0] * b[0] + a[1] * b[1];
const cross = (a: Pt, b: Pt) => a[0] * b[1] - a[1] * b[0];
const dist = (a: Pt, b: Pt) => Math.hypot(a[0] - b[0], a[1] - b[1]);

/** Parses a typed selection keyword (already trimmed & uppercased); null when not one. */
export function parseSelectionMode(c: string): SelectionMode | null {
  if (c === 'F' || c === 'FENCE') return 'fence';
  if (c === 'WP' || c === 'WPOLYGON') return 'wp';
  if (c === 'CP' || c === 'CPOLYGON') return 'cp';
  if (c === 'P' || c === 'PREVIOUS') return 'previous';
  if (c === 'L' || c === 'LAST') return 'last';
  return null;
}

export const selectionMinPoints = (kind: PolySelectionKind): number => (kind === 'fence' ? 2 : 3);
export const selectionLabel = (kind: PolySelectionKind): string => (kind === 'fence' ? 'FENCE' : kind === 'wp' ? 'WPOLYGON' : 'CPOLYGON');

export type SelectionStepAction =
  | { kind: 'finish'; mode: ActiveSelectionMode }
  | { kind: 'tooFew'; message: string }
  | { kind: 'update'; mode: ActiveSelectionMode; message: string }
  | { kind: 'say'; message: string };

/** Advances an active Fence / WP / CP selection mode from typed input (Enter, Undo or a coordinate). */
export function stepSelectionMode(mode: ActiveSelectionMode, raw: string, c: string, cursor: Pt | null): SelectionStepAction {
  if (!c) {
    const min = selectionMinPoints(mode.kind);
    if (mode.pts.length < min) return { kind: 'tooFew', message: `${selectionLabel(mode.kind)}  Need at least ${min} points. Select objects:` };
    return { kind: 'finish', mode };
  }
  if (c === 'U' || c === 'UNDO') {
    if (!mode.pts.length) return { kind: 'say', message: 'No point to undo.' };
    const next: ActiveSelectionMode = { ...mode, pts: mode.pts.slice(0, -1) };
    return { kind: 'update', mode: next, message: selectionPrompt(next) };
  }
  const p = typedPoint(raw, mode.pts[mode.pts.length - 1], cursor);
  if (p) {
    const next: ActiveSelectionMode = { ...mode, pts: [...mode.pts, p] };
    return { kind: 'update', mode: next, message: selectionPrompt(next) };
  }
  return { kind: 'say', message: selectionPrompt(mode) };
}

/** Command-line prompt while picking Fence, WP or CP points. */
export function selectionPrompt(mode: ActiveSelectionMode): string {
  const label = selectionLabel(mode.kind);
  if (!mode.pts.length) return mode.kind === 'fence' ? `${label}  Specify first fence point:` : `${label}  First polygon point:`;
  return mode.kind === 'fence'
    ? `${label}  Specify next fence point or [Undo] (Enter to finish):`
    : `${label}  Specify endpoint of line or [Undo] (Enter to finish):`;
}

/** Rubber line (Fence) or rubber polygon (WP / CP) preview for the canvas overlay. */
export function selectionPreview(mode: ActiveSelectionMode | null, cur: Pt | null): SketchItem[] {
  if (!mode || !mode.pts.length) return [];
  const pts = cur ? [...mode.pts, cur] : mode.pts;
  if (pts.length < 2) return [];
  if (mode.kind === 'fence') return [{ id: '_sel', layer: '', kind: 'line', pts }];
  return [{ id: '_sel', layer: '', kind: 'pline', pts, ...(pts.length >= 3 ? { closed: true } : {}) }];
}

/** Axis-aligned bounding box [x0, y0, x1, y1] of a point list; null when empty. */
export function selectionBounds(pts: readonly Pt[]): [number, number, number, number] | null {
  if (!pts.length) return null;
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (const [x, y] of pts) {
    if (x < x0) x0 = x;
    if (y < y0) y0 = y;
    if (x > x1) x1 = x;
    if (y > y1) y1 = y;
  }
  return [x0, y0, x1, y1];
}

/** Shortest distance from point `p` to segment `a -> b`. */
function distPtSeg(p: Pt, a: Pt, b: Pt): number {
  const d = sub(b, a), l2 = dot(d, d);
  if (l2 <= EPS * EPS) return dist(p, a);
  const t = Math.max(0, Math.min(1, dot(sub(p, a), d) / l2));
  return Math.hypot(p[0] - (a[0] + d[0] * t), p[1] - (a[1] + d[1] * t));
}

const onSeg = (p: Pt, a: Pt, b: Pt, tol = EPS) => distPtSeg(p, a, b) <= tol;

/** True when segments `a -> b` and `c -> d` intersect or touch (including collinear overlap). */
export function segsIntersect(a: Pt, b: Pt, c: Pt, d: Pt): boolean {
  if (Math.max(a[0], b[0]) < Math.min(c[0], d[0]) - EPS || Math.max(c[0], d[0]) < Math.min(a[0], b[0]) - EPS
    || Math.max(a[1], b[1]) < Math.min(c[1], d[1]) - EPS || Math.max(c[1], d[1]) < Math.min(a[1], b[1]) - EPS) return false;
  const ab = sub(b, a), cd = sub(d, c);
  const scale = Math.max(1, Math.hypot(ab[0], ab[1]) * Math.hypot(cd[0], cd[1]));
  const eps = EPS * scale;
  const d1 = cross(ab, sub(c, a)), d2 = cross(ab, sub(d, a));
  const d3 = cross(cd, sub(a, c)), d4 = cross(cd, sub(b, c));
  if (((d1 > eps && d2 < -eps) || (d1 < -eps && d2 > eps)) && ((d3 > eps && d4 < -eps) || (d3 < -eps && d4 > eps))) return true;
  return onSeg(c, a, b) || onSeg(d, a, b) || onSeg(a, c, d) || onSeg(b, c, d);
}

/** Edges of an open fence polyline (`pts.length >= 2`). */
function fenceEdges(pts: readonly Pt[]): Seg[] {
  const out: Seg[] = [];
  for (let i = 0; i + 1 < pts.length; i += 1) out.push([pts[i], pts[i + 1]]);
  return out;
}

/** Edges of a closed polygon (`pts.length >= 3`). */
function polyEdges(pts: readonly Pt[]): Seg[] {
  const out: Seg[] = [], n = pts.length;
  for (let i = 0; i < n; i += 1) out.push([pts[i], pts[(i + 1) % n]]);
  return out;
}

/** True when point `p` lies inside or on the boundary of polygon `poly`. */
export function pointInPolygon(p: Pt, poly: readonly Pt[]): boolean {
  const n = poly.length;
  if (n < 3) return false;
  for (let i = 0; i < n; i += 1) if (onSeg(p, poly[i], poly[(i + 1) % n])) return true;
  let inside = false;
  for (let i = 0, j = n - 1; i < n; j = i++) {
    const [xi, yi] = poly[i], [xj, yj] = poly[j];
    if ((yi > p[1]) !== (yj > p[1]) && p[0] < ((xj - xi) * (p[1] - yi)) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
}

/** True when segment `a -> b` lies wholly inside (or on the boundary of) polygon `poly` (works for concave polygons). */
export function segInsidePolygon(a: Pt, b: Pt, poly: readonly Pt[]): boolean {
  if (poly.length < 3) return false;
  if (!pointInPolygon(a, poly) || !pointInPolygon(b, poly)) return false;
  const r = sub(b, a), r2 = dot(r, r);
  if (r2 <= EPS * EPS) return true;
  const ts: number[] = [0, 1];
  const n = poly.length;
  for (let i = 0; i < n; i += 1) {
    const c = poly[i], d = poly[(i + 1) % n], s = sub(d, c), den = cross(r, s);
    if (Math.abs(den) > EPS * Math.max(1, Math.sqrt(r2) * Math.hypot(s[0], s[1]))) {
      const t = cross(sub(c, a), s) / den, u = cross(sub(c, a), r) / den;
      if (t > EPS && t < 1 - EPS && u >= -EPS && u <= 1 + EPS) ts.push(t);
    } else {
      for (const q of [c, d]) {
        if (onSeg(q, a, b)) {
          const t = dot(sub(q, a), r) / r2;
          if (t > EPS && t < 1 - EPS) ts.push(t);
        }
      }
    }
  }
  ts.sort((x, y) => x - y);
  for (let i = 0; i + 1 < ts.length; i += 1) {
    if (ts[i + 1] - ts[i] <= EPS) continue;
    const tm = (ts[i] + ts[i + 1]) / 2;
    if (!pointInPolygon([a[0] + r[0] * tm, a[1] + r[1] * tm], poly)) return false;
  }
  return true;
}

/** True when segment `a -> b` is inside or crosses polygon `poly`. */
export function segCrossesOrInsidePolygon(a: Pt, b: Pt, poly: readonly Pt[]): boolean {
  if (poly.length < 3) return false;
  if (pointInPolygon(a, poly) || pointInPolygon(b, poly)) return true;
  const n = poly.length;
  for (let i = 0; i < n; i += 1) if (segsIntersect(a, b, poly[i], poly[(i + 1) % n])) return true;
  return false;
}

/** True when segment `a -> b` crosses (or touches) the open fence polyline `fence`. */
export function segCrossesFence(a: Pt, b: Pt, fence: readonly Pt[]): boolean {
  for (let i = 0; i + 1 < fence.length; i += 1) if (segsIntersect(a, b, fence[i], fence[i + 1])) return true;
  return false;
}

function quadMatches(corners: readonly Pt[], pts: readonly Pt[], kind: PolySelectionKind): boolean {
  if (corners.length < 3) return corners.length ? pointMatches(corners[0], pts, kind) : false;
  const edges = polyEdges(corners);
  if (kind === 'wp') return edges.every(([a, b]) => segInsidePolygon(a, b, pts));
  if (kind === 'cp') return edges.some(([a, b]) => segCrossesOrInsidePolygon(a, b, pts)) || pts.some((p) => pointInPolygon(p, corners));
  return edges.some(([a, b]) => segCrossesFence(a, b, pts)) || pts.some((p) => pointInPolygon(p, corners));
}

function pointMatches(p: Pt, pts: readonly Pt[], kind: PolySelectionKind): boolean {
  if (kind === 'fence') return fenceEdges(pts).some(([a, b]) => onSeg(p, a, b));
  return pointInPolygon(p, pts);
}

function circleMatches(c: Pt, r: number, pts: readonly Pt[], kind: PolySelectionKind): boolean {
  if (!(r > EPS)) return pointMatches(c, pts, kind);
  if (kind === 'fence') {
    return fenceEdges(pts).some(([a, b]) => distPtSeg(c, a, b) <= r + EPS && Math.max(dist(c, a), dist(c, b)) >= r - EPS);
  }
  const edges = polyEdges(pts);
  if (kind === 'wp') return pointInPolygon(c, pts) && edges.every(([a, b]) => distPtSeg(c, a, b) >= r - EPS);
  return pointInPolygon(c, pts) || edges.some(([a, b]) => distPtSeg(c, a, b) <= r + EPS);
}

function segsMatch(segs: readonly Seg[], pts: readonly Pt[], kind: PolySelectionKind): boolean {
  if (!segs.length) return false;
  if (kind === 'wp') return segs.every(([a, b]) => segInsidePolygon(a, b, pts));
  if (kind === 'cp') return segs.some(([a, b]) => segCrossesOrInsidePolygon(a, b, pts));
  return segs.some(([a, b]) => segCrossesFence(a, b, pts));
}

function itemMatches(it: SketchItem, pts: readonly Pt[], kind: PolySelectionKind, defs: CadBlockDef[], clipBox: [number, number, number, number]): boolean {
  if (it.infinite) {
    if (kind === 'wp') return false;
    const clipped = constructionSegment(it, clipBox);
    if (!clipped) return false;
    return kind === 'fence' ? segCrossesFence(clipped[0], clipped[1], pts) : segCrossesOrInsidePolygon(clipped[0], clipped[1], pts);
  }
  if (it.kind === 'insert') {
    const kids = expandInsert(it, defs);
    if (!kids.length) return it.pts.length ? pointMatches(it.pts[0], pts, kind) : false;
    return kind === 'wp'
      ? kids.every((k) => itemMatches(k, pts, kind, defs, clipBox))
      : kids.some((k) => itemMatches(k, pts, kind, defs, clipBox));
  }
  if (it.kind === 'point') return it.pts.length ? pointMatches(it.pts[0], pts, kind) : false;
  if (it.kind === 'circle' && !it.holes?.length) return it.pts.length ? circleMatches(it.pts[0], it.r ?? 0, pts, kind) : false;
  if (it.kind === 'mtext') return quadMatches(noteCorners(it), pts, kind);
  if (it.kind === 'attdef') return quadMatches(textCorners(attdefAsText(it)), pts, kind);
  if (it.kind === 'text') {
    const boxOk = quadMatches(textCorners(it), pts, kind);
    const frameSegs = it.frame ? segmentsOf(it, 0.001, defs) : [];
    if (!frameSegs.length) return boxOk;
    const frameOk = segsMatch(frameSegs, pts, kind);
    return kind === 'wp' ? boxOk && frameOk : boxOk || frameOk;
  }
  if (it.kind === 'mleader') {
    const segs = segmentsOf(it, 0.001, defs), note = mleaderNote(it);
    const segOk = segs.length ? segsMatch(segs, pts, kind) : false;
    if (!note) return segOk;
    const noteOk = quadMatches(noteCorners(note), pts, kind);
    if (!segs.length) return noteOk;
    return kind === 'wp' ? segOk && noteOk : segOk || noteOk;
  }
  const segs = segmentsOf(it, 0.001, defs);
  if (segs.length) return segsMatch(segs, pts, kind);
  if (!it.pts.length) return false;
  return kind === 'wp' ? it.pts.every((q) => pointInPolygon(q, pts)) : it.pts.some((q) => pointMatches(q, pts, kind));
}

/** Drawn items matched by Fence (F), Window Polygon (WP), or Crossing Polygon (CP). Pass `pickable` so locked, frozen and hidden items are excluded. */
export function sketchBySelection(items: readonly SketchItem[], pts: readonly Pt[], kind: PolySelectionKind, defs: CadBlockDef[] = []): SketchItem[] {
  if (pts.length < selectionMinPoints(kind)) return [];
  const b = selectionBounds(pts);
  if (!b) return [];
  const pad = Math.max(b[2] - b[0], b[3] - b[1], 1) * 2;
  const clipBox: [number, number, number, number] = [b[0] - pad, b[1] - pad, b[2] + pad, b[3] + pad];
  return items.filter((it) => itemMatches(it, pts, kind, defs, clipBox));
}

/** Placed devices (stored in metres) matched by Fence, WP or CP (vertices in drawing units). */
export function devicesBySelection(items: readonly PlacedItem[], pts: readonly Pt[], kind: PolySelectionKind, metresPerUnit: number, rUnits: number): PlacedItem[] {
  if (pts.length < selectionMinPoints(kind) || !(metresPerUnit > 0)) return [];
  const edges = kind === 'fence' ? fenceEdges(pts) : polyEdges(pts);
  return items.filter((d) => {
    const c: Pt = [d.x / metresPerUnit, d.y / metresPerUnit];
    if (kind === 'fence') return edges.some(([a, b]) => distPtSeg(c, a, b) <= rUnits + EPS);
    if (kind === 'wp') return pointInPolygon(c, pts) && edges.every(([a, b]) => distPtSeg(c, a, b) >= rUnits - EPS);
    return pointInPolygon(c, pts) || edges.some(([a, b]) => distPtSeg(c, a, b) <= rUnits + EPS);
  });
}

function cadTextQuad(t: CadText): Pt[] {
  const w = t.w && t.w > 0 ? t.w : CHAR_W * t.h * [...t.s].length;
  const l = t.align === 1 ? -w / 2 : t.align === 2 ? -w : 0;
  const sn = Math.sin(t.rot), cs = Math.cos(t.rot);
  return ([[l, 0], [l + w, 0], [l + w, t.h], [l, t.h]] as Pt[]).map(([u, v]) => [t.x + u * cs - v * sn, t.y + u * sn + v * cs]);
}

/** Filters candidate opened-drawing objects (from `view.pickWindow` over the selection bounding box) against the exact Fence / WP / CP geometry. */
export function drawingObjectsBySelection(
  objs: readonly CadObject[],
  segs: Float32Array,
  origin: Pt,
  texts: readonly CadText[],
  pts: readonly Pt[],
  kind: PolySelectionKind
): CadObject[] {
  if (!objs.length || pts.length < selectionMinPoints(kind)) return [];
  const textsByObj = new Map<number, CadText[]>();
  for (const t of texts) {
    if (t.inv || !(t.h > 0) || t.o === undefined) continue;
    const list = textsByObj.get(t.o);
    if (list) list.push(t); else textsByObj.set(t.o, [t]);
  }
  const [ox, oy] = origin;
  return objs.filter((o) => {
    const nSegs = Math.max(0, o.seg_end - o.seg_start);
    const oTexts = textsByObj.get(o.id) ?? [];
    if (!nSegs && !oTexts.length) return false;
    if (kind === 'wp') {
      for (let i = o.seg_start; i < o.seg_end; i += 1) {
        const a: Pt = [segs[i * 4] + ox, segs[i * 4 + 1] + oy], b: Pt = [segs[i * 4 + 2] + ox, segs[i * 4 + 3] + oy];
        if (!segInsidePolygon(a, b, pts)) return false;
      }
      return oTexts.every((t) => quadMatches(cadTextQuad(t), pts, 'wp'));
    }
    for (let i = o.seg_start; i < o.seg_end; i += 1) {
      const a: Pt = [segs[i * 4] + ox, segs[i * 4 + 1] + oy], b: Pt = [segs[i * 4 + 2] + ox, segs[i * 4 + 3] + oy];
      if (kind === 'fence' ? segCrossesFence(a, b, pts) : segCrossesOrInsidePolygon(a, b, pts)) return true;
    }
    return oTexts.some((t) => quadMatches(cadTextQuad(t), pts, kind));
  });
}

/** Last (L): the last drawn object that is visible and pickable. */
export function lastPickableSketch(pickable: readonly SketchItem[]): SketchItem | null {
  return pickable.length ? pickable[pickable.length - 1] : null;
}

/** Tracks the previous non-empty selection set per drawing file without clobbering it while building a new selection at a prompt. */
export function prevSelectionTracker() {
  const prev = new Map<string, SelectionSnapshot>();
  const pending = new Map<string, SelectionSnapshot>();
  let wasPrompt = false;
  let lastFile = '';
  const nonEmpty = (s: SelectionSnapshot) => s.deviceKeys.length + s.sketchIds.length + s.dwHandles.length > 0;
  const copy = (s: SelectionSnapshot): SelectionSnapshot => ({
    deviceKeys: [...s.deviceKeys],
    sketchIds: [...s.sketchIds],
    dwHandles: [...s.dwHandles]
  });
  return {
    sync(file: string, atPrompt: boolean, cur: SelectionSnapshot) {
      if (file !== lastFile) {
        if (wasPrompt && lastFile) {
          const p = pending.get(lastFile);
          if (p) { prev.set(lastFile, p); pending.delete(lastFile); }
        }
        wasPrompt = false;
        lastFile = file;
      }
      if (atPrompt) {
        if (nonEmpty(cur)) pending.set(file, copy(cur));
      } else {
        if (wasPrompt) {
          const p = pending.get(file);
          if (p) { prev.set(file, p); pending.delete(file); }
        }
        if (nonEmpty(cur)) prev.set(file, copy(cur));
      }
      wasPrompt = atPrompt;
    },
    get(file: string): SelectionSnapshot | undefined {
      return prev.get(file);
    }
  };
}

/** Resolves a previous selection snapshot against currently visible and pickable objects only. */
export function resolvePreviousSelection(
  snap: SelectionSnapshot,
  shownDevices: readonly PlacedItem[],
  pickableSketch: readonly SketchItem[],
  dwLookup: ReadonlyMap<string, { file: string; o: CadObject }>,
  file: string,
  erasedOrHiddenHandles: ReadonlySet<string>,
  pickOn: Uint8Array
): { devices: PlacedItem[]; sketch: SketchItem[]; dw: CadObject[] } {
  const devSet = new Set(snap.deviceKeys);
  const skSet = new Set(snap.sketchIds);
  const devices = shownDevices.filter((d) => devSet.has(d.key));
  const sketch = pickableSketch.filter((it) => skSet.has(it.id));
  const dw: CadObject[] = [];
  for (const h of snap.dwHandles) {
    if (erasedOrHiddenHandles.has(h)) continue;
    const rec = dwLookup.get(`dw:${h}`);
    if (!rec || rec.file !== file) continue;
    if (pickOn.length > rec.o.layer && !pickOn[rec.o.layer]) continue;
    dw.push(rec.o);
  }
  return { devices, sketch, dw };
}
