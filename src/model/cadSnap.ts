import { OSNAP_BITS } from './cadDraft';
import { angleOnArc, arcMid, arcQuadrants, bulgeArc, cloudLobes, ellipsePoints, sweepOf } from './cadSketch';
import { expandInsert, type AttDisp, type CadBlockDef } from './cadBlocks';
import { effective, type LayerStyle } from './cadLayerStyle';
import { noteCorners } from './cadMtext';
import { mleaderParts, mleaderSegments } from './cadMleader';
import type { SketchItem } from '../types';

/** Object snaps on drawn objects (what the user drew in the app, not the opened drawing): endpoint, midpoint, centre,
 * quadrant (circles, ellipses, and arcs/bulges on their sweep), intersection (lines, polyline segments including bulge
 * arcs, rectangles, circles, arcs, construction lines/rays), insertion, node, perpendicular from the last picked point,
 * and nearest. Matches the opened drawing's engine (engines/cad-reader/src/doc.rs) in snap bits, aperture and kind
 * priority, skips hidden and frozen layers, and uses a spatial grid so large drawings only test nearby objects. */

type Pt = [number, number];

export interface SketchSnapHit { p: Pt; kind: number }
export type SketchSnapper = (x: number, y: number, r: number, mask: number, from?: Pt) => SketchSnapHit | undefined;

const B = OSNAP_BITS;
const ALL_BITS = B.endpoint | B.midpoint | B.center | B.intersection | B.insertion | B.node | B.quadrant | B.nearest | B.perpendicular;
const DISCRETE_BITS = B.endpoint | B.midpoint | B.center | B.insertion | B.node | B.quadrant;
const CURVE_BITS = B.intersection | B.nearest | B.perpendicular;
const TAU = 2 * Math.PI;
const EPS = 1e-9;
const MAX_CELL_SPAN = 64;
const MAX_NEAR = 2000;
const MAX_INT = 400;

interface SegRec { x1: number; y1: number; x2: number; y2: number; minX: number; minY: number; maxX: number; maxY: number; real: boolean }
interface ArcRec { cx: number; cy: number; r: number; a0: number; sweep: number; full: boolean; minX: number; minY: number; maxX: number; maxY: number }
interface InfRec { kind: 'xline' | 'ray'; px: number; py: number; ux: number; uy: number }

/** Priority penalty for a snap kind at aperture `r`, matching the opened drawing's engine (doc.rs):
 * endpoint and intersection win over centre/insertion/node/perpendicular, then midpoint/quadrant, then nearest. */
export function snapRank(kind: number, r: number): number {
  if (kind === B.endpoint || kind === B.intersection) return 0;
  if (kind === B.center || kind === B.insertion || kind === B.node || kind === B.perpendicular) return 0.05 * r;
  if (kind === B.nearest) return 0.3 * r;
  return 0.1 * r;
}

/** Tight bounding box of a circle or arc. */
function arcBounds(cx: number, cy: number, r: number, a0: number, sweep: number, full: boolean): [number, number, number, number] {
  if (full) return [cx - r, cy - r, cx + r, cy + r];
  const x0 = cx + r * Math.cos(a0), y0 = cy + r * Math.sin(a0);
  const a1 = a0 + sweep, x1 = cx + r * Math.cos(a1), y1 = cy + r * Math.sin(a1);
  let minX = Math.min(x0, x1), maxX = Math.max(x0, x1), minY = Math.min(y0, y1), maxY = Math.max(y0, y1);
  for (const [qx, qy] of arcQuadrants([cx, cy], r, a0, sweep)) {
    if (qx < minX) minX = qx;
    if (qx > maxX) maxX = qx;
    if (qy < minY) minY = qy;
    if (qy > maxY) maxY = qy;
  }
  return [minX, minY, maxX, maxY];
}

/** Squared distance from (x, y) to a finite segment. */
function distToSegSq(x: number, y: number, s: SegRec): number {
  const dx = s.x2 - s.x1, dy = s.y2 - s.y1, l2 = dx * dx + dy * dy;
  if (l2 < 1e-24) { const ex = x - s.x1, ey = y - s.y1; return ex * ex + ey * ey; }
  const t = Math.max(0, Math.min(1, ((x - s.x1) * dx + (y - s.y1) * dy) / l2));
  const px = s.x1 + t * dx - x, py = s.y1 + t * dy - y;
  return px * px + py * py;
}

/** Closest point on a circle or arc to (x, y). */
function nearestOnArc(x: number, y: number, a: ArcRec): Pt {
  const vx = x - a.cx, vy = y - a.cy, d = Math.hypot(vx, vy);
  if (a.full) {
    if (d > 1e-12) return [a.cx + (a.r * vx) / d, a.cy + (a.r * vy) / d];
    return [a.cx + a.r, a.cy];
  }
  if (d > 1e-12) {
    const ang = Math.atan2(vy, vx);
    if (angleOnArc(ang, a.a0, a.sweep)) return [a.cx + (a.r * vx) / d, a.cy + (a.r * vy) / d];
  }
  const e0x = a.cx + a.r * Math.cos(a.a0), e0y = a.cy + a.r * Math.sin(a.a0);
  const a1 = a.a0 + a.sweep, e1x = a.cx + a.r * Math.cos(a1), e1y = a.cy + a.r * Math.sin(a1);
  return (e0x - x) ** 2 + (e0y - y) ** 2 <= (e1x - x) ** 2 + (e1y - y) ** 2 ? [e0x, e0y] : [e1x, e1y];
}

/** Closest point on a finite segment to (x, y). */
function nearestOnSeg(x: number, y: number, s: SegRec): Pt | undefined {
  const dx = s.x2 - s.x1, dy = s.y2 - s.y1, l2 = dx * dx + dy * dy;
  if (l2 < 1e-18) return undefined;
  const t = Math.max(0, Math.min(1, ((x - s.x1) * dx + (y - s.y1) * dy) / l2));
  return [s.x1 + t * dx, s.y1 + t * dy];
}

/** Closest point on an XLINE or RAY to (x, y). */
function nearestOnInf(x: number, y: number, inf: InfRec): Pt {
  let t = (x - inf.px) * inf.ux + (y - inf.py) * inf.uy;
  if (inf.kind === 'ray' && t < 0) t = 0;
  return [inf.px + t * inf.ux, inf.py + t * inf.uy];
}

/** Foot of the perpendicular from `from` onto a finite segment, if it falls on the segment. */
function perpOnSeg(from: Pt, s: SegRec): Pt | undefined {
  const dx = s.x2 - s.x1, dy = s.y2 - s.y1, l2 = dx * dx + dy * dy;
  if (l2 < 1e-18) return undefined;
  const t = ((from[0] - s.x1) * dx + (from[1] - s.y1) * dy) / l2;
  if (t < -EPS || t > 1 + EPS) return undefined;
  const tc = Math.max(0, Math.min(1, t));
  return [s.x1 + tc * dx, s.y1 + tc * dy];
}

/** Foot of the perpendicular from `from` onto an XLINE or RAY. */
function perpOnInf(from: Pt, inf: InfRec): Pt | undefined {
  const t = (from[0] - inf.px) * inf.ux + (from[1] - inf.py) * inf.uy;
  if (inf.kind === 'ray' && t < -EPS) return undefined;
  const tc = inf.kind === 'ray' ? Math.max(0, t) : t;
  return [inf.px + tc * inf.ux, inf.py + tc * inf.uy];
}

/** Feet of the perpendicular(s) from `from` onto a circle or arc (on its sweep). */
function perpOnArc(from: Pt, a: ArcRec, cx: number, cy: number): Pt[] {
  const vx = from[0] - a.cx, vy = from[1] - a.cy, d = Math.hypot(vx, vy);
  if (d <= 1e-12) {
    // From the centre itself, every radius is perpendicular to the curve: use the cursor's direction.
    const qx = cx - a.cx, qy = cy - a.cy, qd = Math.hypot(qx, qy);
    if (qd <= 1e-12) return [];
    const ang = Math.atan2(qy, qx);
    return a.full || angleOnArc(ang, a.a0, a.sweep) ? [[a.cx + (a.r * qx) / qd, a.cy + (a.r * qy) / qd]] : [];
  }
  const ux = vx / d, uy = vy / d, ang = Math.atan2(vy, vx);
  const out: Pt[] = [];
  if (a.full || angleOnArc(ang, a.a0, a.sweep)) out.push([a.cx + a.r * ux, a.cy + a.r * uy]);
  if (a.full || angleOnArc(ang + Math.PI, a.a0, a.sweep)) out.push([a.cx - a.r * ux, a.cy - a.r * uy]);
  return out;
}

/** Intersection of two lines/rays/segments given origin, direction, and allowed parameter intervals. */
function lineLineMeet(
  ax: number, ay: number, adx: number, ady: number, aMin: number, aMax: number,
  bx: number, by: number, bdx: number, bdy: number, bMin: number, bMax: number
): Pt | undefined {
  const den = adx * bdy - ady * bdx;
  const scale = Math.max(1, Math.hypot(adx, ady) * Math.hypot(bdx, bdy));
  if (Math.abs(den) < 1e-12 * scale) return undefined;
  const rx = bx - ax, ry = by - ay;
  const t = (rx * bdy - ry * bdx) / den;
  const u = (rx * ady - ry * adx) / den;
  if (t < aMin - EPS || t > aMax + EPS || u < bMin - EPS || u > bMax + EPS) return undefined;
  return [ax + t * adx, ay + t * ady];
}

/** Intersections of a line/ray/segment with a circle or arc (on the arc's sweep). */
function lineArcMeet(
  ax: number, ay: number, dx: number, dy: number, tMin: number, tMax: number, a: ArcRec
): Pt[] {
  const l2 = dx * dx + dy * dy;
  if (l2 < 1e-24) return [];
  const fx = ax - a.cx, fy = ay - a.cy;
  const tMid = -(fx * dx + fy * dy) / l2;
  // Perpendicular vector from centre to line (avoids cancellation far from the origin).
  const px = fx + tMid * dx, py = fy + tMid * dy;
  const k2 = a.r * a.r - (px * px + py * py);
  const tol = EPS * a.r * a.r;
  if (k2 < -tol) return [];
  const ts = k2 <= tol ? [tMid] : (() => { const dt = Math.sqrt(k2 / l2); return [tMid - dt, tMid + dt]; })();
  const out: Pt[] = [];
  for (const t of ts) {
    if (t < tMin - EPS || t > tMax + EPS) continue;
    const qx = ax + t * dx, qy = ay + t * dy;
    if (a.full || angleOnArc(Math.atan2(qy - a.cy, qx - a.cx), a.a0, a.sweep)) out.push([qx, qy]);
  }
  return out;
}

/** Intersections of two circles or arcs (on both sweeps). */
function arcArcMeet(a: ArcRec, b: ArcRec): Pt[] {
  const dx = b.cx - a.cx, dy = b.cy - a.cy, d = Math.hypot(dx, dy);
  const scale = Math.max(1, a.r, b.r);
  if (d < 1e-12 * scale) return [];
  const tol = EPS * scale;
  if (d > a.r + b.r + tol || d < Math.abs(a.r - b.r) - tol) return [];
  const s = (d * d + a.r * a.r - b.r * b.r) / (2 * d);
  const h2 = a.r * a.r - s * s;
  const ux = dx / d, uy = dy / d, mx = a.cx + s * ux, my = a.cy + s * uy;
  const cands: Pt[] = h2 <= EPS * a.r * a.r ? [[mx, my]] : (() => { const h = Math.sqrt(h2); return [[mx - h * uy, my + h * ux], [mx + h * uy, my - h * ux]]; })();
  const out: Pt[] = [];
  for (const [qx, qy] of cands) {
    if ((a.full || angleOnArc(Math.atan2(qy - a.cy, qx - a.cx), a.a0, a.sweep)) &&
        (b.full || angleOnArc(Math.atan2(qy - b.cy, qx - b.cx), b.a0, b.sweep))) out.push([qx, qy]);
  }
  return out;
}

const aabbOverlap = (aMinX: number, aMinY: number, aMaxX: number, aMaxY: number, bMinX: number, bMinY: number, bMaxX: number, bMaxY: number) =>
  aMinX <= bMaxX + EPS && aMaxX >= bMinX - EPS && aMinY <= bMaxY + EPS && aMaxY >= bMinY - EPS;

/** Robust 5th–95th percentile span of coordinates, so a stray far-away object does not collapse the spatial grid. */
function gridRange(vals: number[]): [number, number] {
  const n = vals.length;
  if (!n) return [0, 1];
  if (n <= 16) {
    let lo = Infinity, hi = -Infinity;
    for (const v of vals) { if (v < lo) lo = v; if (v > hi) hi = v; }
    return [lo, hi];
  }
  const step = Math.max(1, Math.floor(n / 1024));
  const sample: number[] = [];
  for (let i = 0; i < n; i += step) sample.push(vals[i]);
  sample.sort((a, b) => a - b);
  const lo = sample[Math.floor((sample.length - 1) * 0.05)];
  const hi = sample[Math.floor((sample.length - 1) * 0.95)];
  return hi - lo > 1e-6 ? [lo, hi] : [sample[0], sample[sample.length - 1]];
}

const cellKey = (cx: number, cy: number) => (cy + 32768) * 65536 + (cx + 32768);
const pushCell = (grid: Map<number, number[]>, k: number, i: number) => {
  const list = grid.get(k);
  if (list) list.push(i); else grid.set(k, [i]);
};

/** Builds a spatial snap index over drawn objects, skipping any on hidden or frozen layers (including children inside
 * block inserts). The returned function answers the best snap within `r` of `(x, y)` for `mask` (`OSNAP_BITS`) and
 * optional last point `from` (for perpendicular), or `undefined`. */
export function sketchSnapper(
  items: readonly SketchItem[],
  defs: CadBlockDef[] = [],
  styles: Record<string, LayerStyle> = {},
  attDisp: AttDisp = 'normal'
): SketchSnapper {
  if (!items.length) return () => undefined;

  const ptsX: number[] = [], ptsY: number[] = [], ptsKind: number[] = [];
  const segs: SegRec[] = [];
  const arcs: ArcRec[] = [];
  const infs: InfRec[] = [];

  const addPt = (x: number, y: number, kind: number) => {
    if (Number.isFinite(x) && Number.isFinite(y)) { ptsX.push(x); ptsY.push(y); ptsKind.push(kind); }
  };
  const addSeg = (a: Pt, b: Pt, real: boolean) => {
    if (!Number.isFinite(a[0]) || !Number.isFinite(a[1]) || !Number.isFinite(b[0]) || !Number.isFinite(b[1])) return;
    if (Math.hypot(b[0] - a[0], b[1] - a[1]) < 1e-12) return;
    segs.push({
      x1: a[0], y1: a[1], x2: b[0], y2: b[1],
      minX: Math.min(a[0], b[0]), minY: Math.min(a[1], b[1]), maxX: Math.max(a[0], b[0]), maxY: Math.max(a[1], b[1]),
      real
    });
  };
  const addArc = (c: Pt, r: number, a0: number, sweep: number, full: boolean) => {
    if (!(r > 1e-12) || !Number.isFinite(c[0]) || !Number.isFinite(c[1]) || !Number.isFinite(r)) return;
    const [minX, minY, maxX, maxY] = arcBounds(c[0], c[1], r, a0, sweep, full);
    arcs.push({ cx: c[0], cy: c[1], r, a0, sweep, full, minX, minY, maxX, maxY });
  };

  const isHidden = (it: SketchItem) => effective(it, styles).hidden;

  const collect = (list: readonly SketchItem[]) => {
    for (const it of list) {
      if (isHidden(it) || !it.pts.length) continue;
      if (it.infinite) {
        addPt(it.pts[0][0], it.pts[0][1], it.infinite === 'ray' ? B.endpoint : B.node);
        if (it.pts.length >= 2) {
          const dx = it.pts[1][0] - it.pts[0][0], dy = it.pts[1][1] - it.pts[0][1], d = Math.hypot(dx, dy);
          if (d > 1e-12) infs.push({ kind: it.infinite, px: it.pts[0][0], py: it.pts[0][1], ux: dx / d, uy: dy / d });
        }
      } else if (it.kind === 'line' || it.kind === 'pline') {
        for (const q of it.pts) addPt(q[0], q[1], B.endpoint);
        const n = it.pts.length;
        if (it.cloud && n >= 2) {
          const { pts, bulge } = cloudLobes(it);
          for (let i = 0; i < pts.length; i += 1) {
            const a = pts[i], b = pts[(i + 1) % pts.length];
            if (Math.hypot(b[0] - a[0], b[1] - a[1]) < 1e-12) continue;
            const q = bulgeArc(a, b, bulge), sw = 4 * Math.atan(Math.abs(bulge));
            addArc(q.c, q.r, q.a0, sw, false);
          }
        } else if (n >= 2) {
          const m = it.closed && (n > 2 || (it.kind === 'pline' && Math.abs(it.bulges?.[1] ?? 0) > 1e-12)) ? n : n - 1;
          for (let i = 0; i < m; i += 1) {
            const a = it.pts[i], b = it.pts[(i + 1) % n], k = it.kind === 'pline' ? it.bulges?.[i] ?? 0 : 0;
            if (Math.hypot(b[0] - a[0], b[1] - a[1]) < 1e-12) continue;
            if (Math.abs(k) > 1e-12) {
              const q = bulgeArc(a, b, k), sw = 4 * Math.atan(Math.abs(k)), mid = arcMid(a, b, k);
              addPt(mid[0], mid[1], B.midpoint);
              addPt(q.c[0], q.c[1], B.center);
              for (const p of arcQuadrants(q.c, q.r, q.a0, sw)) addPt(p[0], p[1], B.quadrant);
              addArc(q.c, q.r, q.a0, sw, false);
            } else {
              addPt((a[0] + b[0]) / 2, (a[1] + b[1]) / 2, B.midpoint);
              addSeg(a, b, true);
            }
          }
        }
      } else if (it.kind === 'circle') {
        const c = it.pts[0], r = it.r ?? 0;
        addPt(c[0], c[1], B.center);
        for (const q of arcQuadrants(c, r, 0, TAU)) addPt(q[0], q[1], B.quadrant);
        addArc(c, r, 0, TAU, true);
      } else if (it.kind === 'arc') {
        const c = it.pts[0], r = it.r ?? 0, a0 = it.a0 ?? 0, a1 = it.a1 ?? 0, sw = sweepOf(a0, a1), am = a0 + sw / 2;
        addPt(c[0], c[1], B.center);
        addPt(c[0] + r * Math.cos(a0), c[1] + r * Math.sin(a0), B.endpoint);
        addPt(c[0] + r * Math.cos(a1), c[1] + r * Math.sin(a1), B.endpoint);
        addPt(c[0] + r * Math.cos(am), c[1] + r * Math.sin(am), B.midpoint);
        for (const q of arcQuadrants(c, r, a0, sw)) addPt(q[0], q[1], B.quadrant);
        addArc(c, r, a0, sw, sw >= TAU - EPS);
      } else if (it.kind === 'ellipse') {
        const c = it.pts[0], [ux, uy] = it.ax ?? [0, 0], k = it.ratio ?? 1;
        addPt(c[0], c[1], B.center);
        for (const [dx, dy] of [[ux, uy], [-ux, -uy], [-uy * k, ux * k], [uy * k, -ux * k]]) addPt(c[0] + dx, c[1] + dy, B.quadrant);
        const ep = ellipsePoints(it);
        for (let i = 0; i < ep.length; i += 1) addSeg(ep[i], ep[(i + 1) % ep.length], false);
      } else if (it.kind === 'text' || it.kind === 'attdef') {
        addPt(it.pts[0][0], it.pts[0][1], B.insertion);
      } else if (it.kind === 'point') {
        addPt(it.pts[0][0], it.pts[0][1], B.node);
      } else if (it.kind === 'insert') {
        addPt(it.pts[0][0], it.pts[0][1], B.insertion);
        collect(expandInsert(it, defs, 0, attDisp));
      } else if (it.kind === 'mtext') {
        addPt(it.pts[0][0], it.pts[0][1], B.insertion);
        for (const q of noteCorners(it)) addPt(q[0], q[1], B.endpoint);
      } else if (it.kind === 'dim') {
        addPt(it.pts[0][0], it.pts[0][1], B.endpoint);
        if (it.pts[1]) addPt(it.pts[1][0], it.pts[1][1], B.endpoint);
      } else if (it.kind === 'mleader') {
        for (const q of it.pts) addPt(q[0], q[1], B.endpoint);
        const l = mleaderParts(it).landing;
        if (l) addPt(l[1][0], l[1][1], B.endpoint);
        for (const [a, b] of mleaderSegments(it)) addSeg(a, b, true);
      }
      // Hatch islands: corners and sides.
      for (const h of it.holes ?? []) {
        for (const q of h) addPt(q[0], q[1], B.endpoint);
        if (h.length >= 2) for (let i = 0; i < h.length; i += 1) addSeg(h[i], h[(i + 1) % h.length], true);
      }
    }
  };
  collect(items);

  const totalFinite = ptsX.length + segs.length + arcs.length;
  if (!totalFinite && !infs.length) return () => undefined;

  // Build spatial hash grids over the finite geometry.
  const xs: number[] = [], ys: number[] = [];
  for (let i = 0; i < ptsX.length; i += 1) { xs.push(ptsX[i]); ys.push(ptsY[i]); }
  for (const s of segs) { xs.push(s.minX, s.maxX); ys.push(s.minY, s.maxY); }
  for (const a of arcs) { xs.push(a.minX, a.maxX); ys.push(a.minY, a.maxY); }
  const [gx0, gx1] = gridRange(xs), [gy0, gy1] = gridRange(ys);
  const span = Math.max(gx1 - gx0, gy1 - gy0, 1e-6);
  const bins = Math.min(256, Math.max(8, Math.ceil(Math.sqrt(Math.max(1, totalFinite)))));
  const cell = Math.max(span / bins, 1e-6);
  const cellOf = (v: number, o: number) => Math.max(-30000, Math.min(30000, Math.floor((v - o) / cell)));

  const ptGrid = new Map<number, number[]>();
  for (let i = 0; i < ptsX.length; i += 1) pushCell(ptGrid, cellKey(cellOf(ptsX[i], gx0), cellOf(ptsY[i], gy0)), i);

  const segGrid = new Map<number, number[]>(), bigSegs: number[] = [];
  for (let i = 0; i < segs.length; i += 1) {
    const s = segs[i];
    const ax = cellOf(s.minX, gx0), bx = cellOf(s.maxX, gx0), ay = cellOf(s.minY, gy0), by = cellOf(s.maxY, gy0);
    if ((bx - ax + 1) * (by - ay + 1) > MAX_CELL_SPAN) bigSegs.push(i);
    else for (let cy = ay; cy <= by; cy += 1) for (let cx = ax; cx <= bx; cx += 1) pushCell(segGrid, cellKey(cx, cy), i);
  }

  const arcGrid = new Map<number, number[]>(), bigArcs: number[] = [];
  for (let i = 0; i < arcs.length; i += 1) {
    const a = arcs[i];
    const ax = cellOf(a.minX, gx0), bx = cellOf(a.maxX, gx0), ay = cellOf(a.minY, gy0), by = cellOf(a.maxY, gy0);
    if ((bx - ax + 1) * (by - ay + 1) > MAX_CELL_SPAN) bigArcs.push(i);
    else for (let cy = ay; cy <= by; cy += 1) for (let cx = ax; cx <= bx; cx += 1) pushCell(arcGrid, cellKey(cx, cy), i);
  }

  const segSeen = new Uint32Array(segs.length);
  const arcSeen = new Uint32Array(arcs.length);
  let stamp = 0;

  return (x, y, r, mask, from) => {
    const active = mask & ALL_BITS;
    if (!active || !(r > 0) || !Number.isFinite(r) || !Number.isFinite(x) || !Number.isFinite(y)) return undefined;

    let bestX = 0, bestY = 0, bestKind = 0, bestScore = Infinity;
    const consider = (px: number, py: number, kind: number) => {
      const d = Math.hypot(px - x, py - y);
      if (d > r) return;
      const score = d + snapRank(kind, r);
      if (score < bestScore) { bestScore = score; bestX = px; bestY = py; bestKind = kind; }
    };

    const qMinX = x - r - EPS, qMaxX = x + r + EPS, qMinY = y - r - EPS, qMaxY = y + r + EPS;
    const cx0 = cellOf(qMinX, gx0), cx1 = cellOf(qMaxX, gx0), cy0 = cellOf(qMinY, gy0), cy1 = cellOf(qMaxY, gy0);
    const cellArea = (cx1 - cx0 + 1) * (cy1 - cy0 + 1);

    // 1. Discrete snap points (endpoint, midpoint, centre, quadrant, insertion, node).
    if (active & DISCRETE_BITS && ptsX.length) {
      if (cellArea > ptGrid.size) {
        for (let i = 0; i < ptsX.length; i += 1) {
          if ((ptsKind[i] & active) && Math.abs(ptsX[i] - x) <= r && Math.abs(ptsY[i] - y) <= r) consider(ptsX[i], ptsY[i], ptsKind[i]);
        }
      } else {
        for (let cy = cy0; cy <= cy1; cy += 1) {
          for (let cx = cx0; cx <= cx1; cx += 1) {
            const list = ptGrid.get(cellKey(cx, cy));
            if (!list) continue;
            for (const i of list) if (ptsKind[i] & active) consider(ptsX[i], ptsY[i], ptsKind[i]);
          }
        }
      }
    }

    // 2. Curves near the cursor (intersection, perpendicular, nearest).
    if (active & CURVE_BITS) {
      stamp += 1;
      if (stamp === 0xffffffff) { segSeen.fill(0); arcSeen.fill(0); stamp = 1; }
      const rTol = r + EPS, rTol2 = rTol * rTol;
      const nearSegs: number[] = [];
      const visitSeg = (i: number) => {
        if (nearSegs.length >= MAX_NEAR || segSeen[i] === stamp) return;
        segSeen[i] = stamp;
        const s = segs[i];
        if (!aabbOverlap(s.minX, s.minY, s.maxX, s.maxY, qMinX, qMinY, qMaxX, qMaxY)) return;
        if (distToSegSq(x, y, s) <= rTol2) nearSegs.push(i);
      };
      if (segs.length) {
        if (cellArea > segGrid.size) {
          for (let i = 0; i < segs.length; i += 1) visitSeg(i);
        } else {
          for (let cy = cy0; cy <= cy1; cy += 1) {
            for (let cx = cx0; cx <= cx1; cx += 1) {
              const list = segGrid.get(cellKey(cx, cy));
              if (list) for (const i of list) visitSeg(i);
            }
          }
          for (const i of bigSegs) visitSeg(i);
        }
      }

      const nearArcs: number[] = [];
      const visitArc = (i: number) => {
        if (nearArcs.length >= MAX_NEAR || arcSeen[i] === stamp) return;
        arcSeen[i] = stamp;
        const a = arcs[i];
        if (!aabbOverlap(a.minX, a.minY, a.maxX, a.maxY, qMinX, qMinY, qMaxX, qMaxY)) return;
        if (Math.abs(Math.hypot(x - a.cx, y - a.cy) - a.r) > rTol) return;
        const p = nearestOnArc(x, y, a);
        if ((p[0] - x) ** 2 + (p[1] - y) ** 2 <= rTol2) nearArcs.push(i);
      };
      if (arcs.length) {
        if (cellArea > arcGrid.size) {
          for (let i = 0; i < arcs.length; i += 1) visitArc(i);
        } else {
          for (let cy = cy0; cy <= cy1; cy += 1) {
            for (let cx = cx0; cx <= cx1; cx += 1) {
              const list = arcGrid.get(cellKey(cx, cy));
              if (list) for (const i of list) visitArc(i);
            }
          }
          for (const i of bigArcs) visitArc(i);
        }
      }

      const nearInfs: number[] = [];
      for (let i = 0; i < infs.length; i += 1) {
        const p = nearestOnInf(x, y, infs[i]);
        if ((p[0] - x) ** 2 + (p[1] - y) ** 2 <= rTol2) nearInfs.push(i);
      }

      if (active & B.intersection) {
        const realSegs: number[] = [];
        for (const i of nearSegs) { if (segs[i].real) { realSegs.push(i); if (realSegs.length >= MAX_INT) break; } }
        const intArcs = nearArcs.length > MAX_INT ? nearArcs.slice(0, MAX_INT) : nearArcs;

        for (let a = 0; a < realSegs.length; a += 1) {
          const s1 = segs[realSegs[a]], dx1 = s1.x2 - s1.x1, dy1 = s1.y2 - s1.y1;
          for (let b = a + 1; b < realSegs.length; b += 1) {
            const s2 = segs[realSegs[b]];
            if (!aabbOverlap(s1.minX, s1.minY, s1.maxX, s1.maxY, s2.minX, s2.minY, s2.maxX, s2.maxY)) continue;
            const p = lineLineMeet(s1.x1, s1.y1, dx1, dy1, 0, 1, s2.x1, s2.y1, s2.x2 - s2.x1, s2.y2 - s2.y1, 0, 1);
            if (p) consider(p[0], p[1], B.intersection);
          }
          for (const j of intArcs) {
            const arc = arcs[j];
            if (!aabbOverlap(s1.minX, s1.minY, s1.maxX, s1.maxY, arc.minX, arc.minY, arc.maxX, arc.maxY)) continue;
            for (const p of lineArcMeet(s1.x1, s1.y1, dx1, dy1, 0, 1, arc)) consider(p[0], p[1], B.intersection);
          }
        }
        for (let a = 0; a < intArcs.length; a += 1) {
          const a1 = arcs[intArcs[a]];
          for (let b = a + 1; b < intArcs.length; b += 1) {
            const a2 = arcs[intArcs[b]];
            if (!aabbOverlap(a1.minX, a1.minY, a1.maxX, a1.maxY, a2.minX, a2.minY, a2.maxX, a2.maxY)) continue;
            for (const p of arcArcMeet(a1, a2)) consider(p[0], p[1], B.intersection);
          }
        }
        for (let a = 0; a < nearInfs.length; a += 1) {
          const inf = infs[nearInfs[a]], tMin = inf.kind === 'ray' ? 0 : -Infinity;
          for (const j of realSegs) {
            const s = segs[j];
            const p = lineLineMeet(inf.px, inf.py, inf.ux, inf.uy, tMin, Infinity, s.x1, s.y1, s.x2 - s.x1, s.y2 - s.y1, 0, 1);
            if (p) consider(p[0], p[1], B.intersection);
          }
          for (const j of intArcs) {
            for (const p of lineArcMeet(inf.px, inf.py, inf.ux, inf.uy, tMin, Infinity, arcs[j])) consider(p[0], p[1], B.intersection);
          }
          for (let b = a + 1; b < nearInfs.length; b += 1) {
            const inf2 = infs[nearInfs[b]], uMin = inf2.kind === 'ray' ? 0 : -Infinity;
            const p = lineLineMeet(inf.px, inf.py, inf.ux, inf.uy, tMin, Infinity, inf2.px, inf2.py, inf2.ux, inf2.uy, uMin, Infinity);
            if (p) consider(p[0], p[1], B.intersection);
          }
        }
      }

      if ((active & B.perpendicular) && from && Number.isFinite(from[0]) && Number.isFinite(from[1])) {
        for (const i of nearSegs) { const p = perpOnSeg(from, segs[i]); if (p) consider(p[0], p[1], B.perpendicular); }
        for (const i of nearArcs) { for (const p of perpOnArc(from, arcs[i], x, y)) consider(p[0], p[1], B.perpendicular); }
        for (const i of nearInfs) { const p = perpOnInf(from, infs[i]); if (p) consider(p[0], p[1], B.perpendicular); }
      }

      if (active & B.nearest) {
        for (const i of nearSegs) { const p = nearestOnSeg(x, y, segs[i]); if (p) consider(p[0], p[1], B.nearest); }
        for (const i of nearArcs) { const p = nearestOnArc(x, y, arcs[i]); consider(p[0], p[1], B.nearest); }
        for (const i of nearInfs) { const p = nearestOnInf(x, y, infs[i]); consider(p[0], p[1], B.nearest); }
      }
    }

    return bestScore < Infinity ? { p: [bestX, bestY], kind: bestKind } : undefined;
  };
}
