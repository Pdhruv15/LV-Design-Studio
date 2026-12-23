import type { SketchItem } from '../types';
import { itemLength } from './cadCrop';
import { dist } from './cadSketch';

/** Design CAD → Edit polyline (PE / PEDIT), Lengthen (LEN / LENGTHEN) and Reverse (REV / REVERSE) — Spec S19:
 * pure geometry functions on lines, arcs, polylines, cable trays and cable routes. Metadata (`tray`, `cable`, layer,
 * colour, linetype, lineweight) is preserved through every operation. */

type Pt = [number, number];

const EPS = 1e-9;
const norm = (a: number) => ((a % (2 * Math.PI)) + 2 * Math.PI) % (2 * Math.PI);
const sweepOf = (a0: number, a1: number) => {
  const s = norm(a1 - a0);
  return s < EPS ? 2 * Math.PI : s;
};
const arcPoint = (c: Pt, r: number, a: number): Pt => [c[0] + r * Math.cos(a), c[1] + r * Math.sin(a)];

/** Converts a finite line or arc to an equivalent polyline (an arc becomes a 2-point polyline with bulge). */
export function toPolyline(it: SketchItem): SketchItem | undefined {
  if (it.kind === 'pline') return it;
  if (it.kind === 'line' && !it.infinite && it.pts.length >= 2) {
    return { ...it, kind: 'pline', pts: it.pts.map((p) => [p[0], p[1]]) };
  }
  if (it.kind === 'arc' && it.pts.length >= 1 && it.r && it.r > 0) {
    const c = it.pts[0], r = it.r, a0 = it.a0 ?? 0, a1 = it.a1 ?? Math.PI;
    const sweep = sweepOf(a0, a1);
    if (sweep >= 2 * Math.PI - 1e-6) return undefined;
    const bulge = Math.tan(sweep / 4);
    const { r: _r, a0: _a0, a1: _a1, ...rest } = it;
    return { ...rest, kind: 'pline', pts: [arcPoint(c, r, a0), arcPoint(c, r, a1)], bulges: [bulge, 0] };
  }
  return undefined;
}

/** Reverses the vertex order of a finite line or polyline (preserving tray/cable metadata and negating bulges). */
export function reverseItem(it: SketchItem): SketchItem | undefined {
  if ((it.kind !== 'line' && it.kind !== 'pline') || it.infinite || it.pts.length < 2) return undefined;
  const pts = [...it.pts].reverse().map((p): Pt => [p[0], p[1]]);
  if (!it.bulges?.some((b) => Math.abs(b) > EPS)) {
    const { bulges: _b, ...rest } = it;
    return { ...rest, pts };
  }
  const n = it.pts.length;
  const src = Array.from({ length: n }, (_, i) => it.bulges?.[i] ?? 0);
  let nextBulges: number[];
  if (it.closed) {
    // Original segment i runs pts[i] -> pts[(i+1)%n] with bulge src[i].
    // After reversing pts (new[k] = old[n-1-k]), segment k runs old[n-1-k] -> old[n-2-k] (mod n),
    // which is the reverse of old segment (n - 2 - k + n) % n.
    nextBulges = Array.from({ length: n }, (_, k) => {
      const b = src[(n - 2 - k + n) % n];
      return Math.abs(b) > EPS ? -b : 0;
    });
  } else {
    // Open polyline: segment k (0..n-2) runs old[n-1-k] -> old[n-2-k], reverse of old segment n-2-k.
    nextBulges = Array.from({ length: n }, (_, k) => {
      if (k >= n - 1) return 0;
      const b = src[n - 2 - k];
      return Math.abs(b) > EPS ? -b : 0;
    });
  }
  return { ...it, pts, bulges: nextBulges };
}

/** Opens or closes a polyline cleanly (trays and cable routes cannot be closed). */
export function setClosed(it: SketchItem, close: boolean): SketchItem {
  if (it.kind !== 'pline' || it.pts.length < 3) return it;
  if (close && (it.tray || it.cable)) return it;
  if (close) return { ...it, closed: true };
  const { closed: _c, ...rest } = it;
  return rest;
}

/** Straightens all arc segments of a polyline (removes bulges). */
export function decurvePolyline(it: SketchItem): SketchItem {
  if (it.kind !== 'pline') return it;
  const { bulges: _b, ...rest } = it;
  return rest;
}

/** Smoothly fits circular arcs through a polyline's vertices by computing tangent-continuous bulges. */
export function fitPolyline(it: SketchItem): SketchItem {
  if (it.kind !== 'pline' || it.pts.length < 3 || it.cloud) return it;
  const pts = it.pts, n = pts.length;
  const segCount = it.closed ? n : n - 1;
  const bulges: number[] = Array(n).fill(0);
  for (let i = 0; i < segCount; i += 1) {
    const a = pts[i], b = pts[(i + 1) % n];
    const prev = i > 0 ? pts[i - 1] : it.closed ? pts[n - 1] : undefined;
    const next = i + 2 < n ? pts[i + 2] : it.closed ? pts[(i + 2) % n] : undefined;
    const dx = b[0] - a[0], dy = b[1] - a[1];
    const len = Math.hypot(dx, dy);
    if (len < EPS) continue;
    // Estimate chord deflection from neighbouring segments for a gentle smooth arc (capped at |bulge| <= 0.4).
    let turn = 0, count = 0;
    if (prev) {
      const ang1 = Math.atan2(a[1] - prev[1], a[0] - prev[0]);
      const ang2 = Math.atan2(dy, dx);
      let d = ang2 - ang1;
      while (d > Math.PI) d -= 2 * Math.PI;
      while (d < -Math.PI) d += 2 * Math.PI;
      turn += d; count += 1;
    }
    if (next) {
      const ang1 = Math.atan2(dy, dx);
      const ang2 = Math.atan2(next[1] - b[1], next[0] - b[0]);
      let d = ang2 - ang1;
      while (d > Math.PI) d -= 2 * Math.PI;
      while (d < -Math.PI) d += 2 * Math.PI;
      turn += d; count += 1;
    }
    if (count) {
      const avg = turn / count;
      const bVal = Math.tan(Math.max(-Math.PI / 3, Math.min(Math.PI / 3, avg * 0.5)) / 2);
      bulges[i] = Math.abs(bVal) > 1e-4 ? Math.round(bVal * 1e6) / 1e6 : 0;
    }
  }
  return bulges.some((b) => Math.abs(b) > EPS) ? { ...it, bulges } : decurvePolyline(it);
}

/** Sets a uniform display/plot lineweight (mm) on a polyline; 0 restores ByLayer. */
export function setPolylineWidth(it: SketchItem, widthMm: number): SketchItem {
  if (!(widthMm > 0)) {
    const { lw: _lw, ...rest } = it;
    return rest;
  }
  return { ...it, lw: widthMm };
}

/** Joins open lines, arcs, and polylines end-to-end onto `target` within `fuzz` drawing units. */
export function joinPolylines(
  target: SketchItem,
  candidates: readonly SketchItem[],
  fuzz = 1e-4
): { item: SketchItem; joinedIds: string[] } {
  const base = toPolyline(target);
  if (!base || base.closed || base.pts.length < 2) return { item: target, joinedIds: [] };

  let pts = base.pts.map((p): Pt => [p[0], p[1]]);
  let bulges = Array.from({ length: pts.length }, (_, i) => base.bulges?.[i] ?? 0);
  const pool = candidates
    .filter((c) => c.id !== target.id && !c.closed && !c.infinite && !c.tray && !c.cable && !c.cloud && !c.hatch)
    .map((c) => ({ id: c.id, pl: toPolyline(c) }))
    .filter((x): x is { id: string; pl: SketchItem } => !!x.pl && x.pl.pts.length >= 2);

  const used = new Set<string>();
  let progress = true;
  while (progress) {
    progress = false;
    const head = pts[0], tail = pts[pts.length - 1];
    for (const entry of pool) {
      if (used.has(entry.id)) continue;
      const ep = entry.pl.pts, eb = Array.from({ length: ep.length }, (_, i) => entry.pl.bulges?.[i] ?? 0);
      const eStart = ep[0], eEnd = ep[ep.length - 1];
      if (dist(tail, eStart) <= fuzz) {
        bulges[bulges.length - 1] = eb[0];
        pts = [...pts, ...ep.slice(1).map((p): Pt => [p[0], p[1]])];
        bulges = [...bulges, ...eb.slice(1)];
        used.add(entry.id); progress = true; break;
      }
      if (dist(tail, eEnd) <= fuzz) {
        const rev = reverseItem(entry.pl)!;
        const rp = rev.pts, rb = Array.from({ length: rp.length }, (_, i) => rev.bulges?.[i] ?? 0);
        bulges[bulges.length - 1] = rb[0];
        pts = [...pts, ...rp.slice(1).map((p): Pt => [p[0], p[1]])];
        bulges = [...bulges, ...rb.slice(1)];
        used.add(entry.id); progress = true; break;
      }
      if (dist(head, eEnd) <= fuzz) {
        pts = [...ep.slice(0, -1).map((p): Pt => [p[0], p[1]]), ...pts];
        bulges = [...eb.slice(0, -1), ...bulges];
        used.add(entry.id); progress = true; break;
      }
      if (dist(head, eStart) <= fuzz) {
        const rev = reverseItem(entry.pl)!;
        const rp = rev.pts, rb = Array.from({ length: rp.length }, (_, i) => rev.bulges?.[i] ?? 0);
        pts = [...rp.slice(0, -1).map((p): Pt => [p[0], p[1]]), ...pts];
        bulges = [...rb.slice(0, -1), ...bulges];
        used.add(entry.id); progress = true; break;
      }
    }
  }

  const closed = !base.tray && !base.cable && pts.length >= 3 && dist(pts[0], pts[pts.length - 1]) <= fuzz;
  if (closed) {
    pts = pts.slice(0, -1);
    bulges = bulges.slice(0, -1);
  }
  const hasBulge = bulges.some((b) => Math.abs(b) > EPS);
  const { bulges: _b, closed: _c, ...rest } = base;
  const item: SketchItem = {
    ...rest,
    pts,
    ...(closed ? { closed: true } : {}),
    ...(hasBulge ? { bulges } : {})
  };
  return { item, joinedIds: [...used] };
}

/** Inserts a vertex after `afterIndex` on a polyline. */
export function insertPolylineVertex(it: SketchItem, afterIndex: number, pt: Pt): SketchItem {
  if (it.kind !== 'pline' || afterIndex < 0 || afterIndex >= it.pts.length) return it;
  const pts = [...it.pts.slice(0, afterIndex + 1), [pt[0], pt[1]] as Pt, ...it.pts.slice(afterIndex + 1)];
  const bulges = it.bulges ? [...it.bulges.slice(0, afterIndex + 1), 0, ...it.bulges.slice(afterIndex + 1)] : undefined;
  return { ...it, pts, ...(bulges ? { bulges } : {}) };
}

/** Deletes the vertex at `index` on a polyline (refuses when fewer than 2 vertices would remain). */
export function deletePolylineVertex(it: SketchItem, index: number): SketchItem | undefined {
  if (it.kind !== 'pline' || it.pts.length <= 2 || index < 0 || index >= it.pts.length) return undefined;
  const pts = it.pts.filter((_, i) => i !== index);
  const bulges = it.bulges ? it.bulges.filter((_, i) => i !== index) : undefined;
  return { ...it, pts, ...(bulges?.some((b) => Math.abs(b) > EPS) ? { bulges } : { bulges: undefined }) };
}

// ---- LENGTHEN (LEN)

export type LengthenMode = 'delta' | 'percent' | 'total';
export type LengthenEnd = 'start' | 'end';

/** Whether `it` can be lengthened (finite line, open polyline, or arc). */
export function canLengthen(it: SketchItem): boolean {
  if (it.kind === 'line') return !it.infinite && it.pts.length >= 2;
  if (it.kind === 'pline') return !it.closed && !it.cloud && !it.hatch && it.pts.length >= 2;
  if (it.kind === 'arc') return !!it.r && it.r > 0 && it.pts.length >= 1;
  return false;
}

/** Current length in drawing units for a line, open polyline or arc. */
export function lengthenLength(it: SketchItem): number | undefined {
  if (!canLengthen(it)) return undefined;
  return itemLength(it);
}

/** Which end of a line, open polyline or arc is nearer to `at`. */
export function nearEndOf(it: SketchItem, at: Pt): LengthenEnd {
  if (it.kind === 'arc' && it.pts.length >= 1 && it.r) {
    const c = it.pts[0];
    const p0 = arcPoint(c, it.r, it.a0 ?? 0);
    const p1 = arcPoint(c, it.r, it.a1 ?? Math.PI);
    return dist(at, p0) <= dist(at, p1) ? 'start' : 'end';
  }
  const p0 = it.pts[0], p1 = it.pts[it.pts.length - 1];
  return dist(at, p0) <= dist(at, p1) ? 'start' : 'end';
}

/** Changes the length of a line, open polyline (first or last segment) or arc from `end`.
 * Returns `undefined` when the new length would be <= 0 (or >= full circle for an arc). */
export function lengthenItem(
  it: SketchItem,
  end: LengthenEnd,
  mode: LengthenMode,
  value: number
): SketchItem | undefined {
  if (!canLengthen(it) || !Number.isFinite(value)) return undefined;
  const cur = lengthenLength(it);
  if (cur === undefined || cur <= EPS) return undefined;

  let delta: number;
  if (mode === 'delta') {
    delta = value;
  } else if (mode === 'percent') {
    if (value <= 0) return undefined;
    delta = cur * (value / 100 - 1);
  } else {
    if (value <= 0) return undefined;
    delta = value - cur;
  }
  if (cur + delta <= EPS) return undefined;

  if (it.kind === 'arc' && it.r && it.r > 0) {
    const a0 = it.a0 ?? 0, a1 = it.a1 ?? Math.PI;
    const sweep = sweepOf(a0, a1);
    const dAng = delta / it.r;
    const newSweep = sweep + dAng;
    if (newSweep <= 1e-6 || newSweep >= 2 * Math.PI - 1e-6) return undefined;
    return end === 'start'
      ? { ...it, a0: a0 - dAng }
      : { ...it, a1: a1 + dAng };
  }

  // Line or open polyline: move the first or last vertex along its adjacent straight segment.
  const pts = it.pts.map((p): Pt => [p[0], p[1]]);
  if (end === 'start') {
    if (it.bulges?.[0] && Math.abs(it.bulges[0]) > EPS) return undefined;
    const a = pts[0], b = pts[1];
    const segLen = dist(a, b);
    if (segLen + delta <= EPS) return undefined;
    const ux = (a[0] - b[0]) / segLen, uy = (a[1] - b[1]) / segLen;
    pts[0] = [a[0] + ux * delta, a[1] + uy * delta];
  } else {
    const lastIdx = pts.length - 1;
    if (it.bulges?.[lastIdx - 1] && Math.abs(it.bulges[lastIdx - 1]) > EPS) return undefined;
    const a = pts[lastIdx - 1], b = pts[lastIdx];
    const segLen = dist(a, b);
    if (segLen + delta <= EPS) return undefined;
    const ux = (b[0] - a[0]) / segLen, uy = (b[1] - a[1]) / segLen;
    pts[lastIdx] = [b[0] + ux * delta, b[1] + uy * delta];
  }
  return { ...it, pts };
}
