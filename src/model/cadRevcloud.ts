import type { SketchItem } from '../types';
import { areaOf } from './cadMeasure';
import { bulgeArc, dist, ellipsePoints, hasArcs } from './cadSketch';

/** Design CAD → Revision cloud (REVCLOUD): object conversion (rectangle, closed polyline, circle or ellipse)
 * and arc-direction reversal (outward / inward). */

type Pt = [number, number];

const EPS = 1e-9;
const MAX_CLOUD_SIDES = 1024;
const ELLIPSE_SAMPLES = 256;

export const REVCLOUD_PROMPT = 'REVCLOUD  Specify first corner or [Arc/Polygonal/Object] <Rectangular>:';
export const REVCLOUD_OBJECT_PROMPT = 'REVCLOUD  Select rectangle, closed polyline, circle or ellipse:';
export const REVCLOUD_REVERSE_PROMPT = 'REVCLOUD  Reverse direction [Yes/No] <No>:';

export type CloudAsk = { step: 'arc' } | { step: 'object' } | { step: 'reverse'; id: string } | null;

/** Parses the answer at the Reverse direction [Yes/No] <No>: prompt (empty Enter takes No). */
export function parseReverseChoice(c: string): 'yes' | 'no' | null {
  if (!c || c === 'N' || c === 'NO') return 'no';
  if (c === 'Y' || c === 'YES') return 'yes';
  return null;
}

/** Toggles whether a revision cloud's arcs bulge inward (`cloudRev`) or outward. */
export function reverseCloud(it: SketchItem): SketchItem {
  if (!it.cloud) return it;
  if (it.cloudRev) {
    const { cloudRev: _r, ...rest } = it;
    return rest;
  }
  return { ...it, cloudRev: true };
}

/** Whether a drawn object is one REVCLOUD [Object] can turn into a revision cloud. */
export function canConvertToCloud(it: SketchItem): boolean {
  if (it.hatch || it.cloud || it.mask || it.tray || it.cable || it.infinite) return false;
  if (it.kind === 'circle') return it.pts.length >= 1 && (it.r ?? 0) > EPS;
  if (it.kind === 'ellipse') return it.pts.length >= 1 && !!it.ax && Math.hypot(it.ax[0], it.ax[1]) > EPS && (it.ratio ?? 1) > EPS;
  if ((it.kind === 'pline' || it.kind === 'line') && it.closed) {
    return it.kind === 'pline' && hasArcs(it) ? it.pts.length >= 2 : it.pts.length >= 3;
  }
  return false;
}

/** Plain label for the source object converted to a revision cloud (for the undo message). */
export function cloudSourceLabel(it: SketchItem): string {
  if (it.kind === 'circle') return 'circle';
  if (it.kind === 'ellipse') return 'ellipse';
  if (it.kind === 'pline' && it.closed && !hasArcs(it) && it.pts.length === 4) {
    const [a, b, c, d] = it.pts;
    const abx = b[0] - a[0], aby = b[1] - a[1], bcx = c[0] - b[0], bcy = c[1] - b[1];
    const cdx = d[0] - c[0], cdy = d[1] - c[1], dax = a[0] - d[0], day = a[1] - d[1];
    const perp = (ux: number, uy: number, vx: number, vy: number) => Math.abs(ux * vx + uy * vy) <= 1e-6 * Math.hypot(ux, uy) * Math.hypot(vx, vy);
    if (perp(abx, aby, bcx, bcy) && perp(bcx, bcy, cdx, cdy) && perp(cdx, cdy, dax, day)) return 'rectangle';
  }
  return 'polyline';
}

function dedupeLoop(pts: Pt[]): Pt[] {
  const out: Pt[] = [];
  for (const p of pts) {
    if (!out.length || dist(out[out.length - 1], p) > EPS) out.push([p[0], p[1]]);
  }
  while (out.length > 1 && dist(out[0], out[out.length - 1]) <= EPS) out.pop();
  return out;
}

function resampleClosedLoop(dense: Pt[], count: number): Pt[] {
  const n = dense.length;
  const cum = [0];
  for (let i = 0; i < n; i += 1) cum.push(cum[i] + dist(dense[i], dense[(i + 1) % n]));
  const total = cum[n];
  if (total <= EPS) return [];
  const out: Pt[] = [];
  let seg = 0;
  for (let i = 0; i < count; i += 1) {
    const target = (total * i) / count;
    while (seg + 1 < n && cum[seg + 1] < target) seg += 1;
    const a = dense[seg], b = dense[(seg + 1) % n], len = cum[seg + 1] - cum[seg];
    const t = len > EPS ? (target - cum[seg]) / len : 0;
    out.push([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t]);
  }
  return out;
}

/** Extracts the closed polygon outline from a rectangle, closed polyline, circle or ellipse, spaced cleanly
 * for revision-cloud arcs of approximate length `arc`. */
export function cloudOutlineFromObject(it: SketchItem, arc: number): Pt[] | undefined {
  if (!canConvertToCloud(it)) return undefined;
  const step = Math.max(arc, EPS);

  if (it.kind === 'circle') {
    const c = it.pts[0], r = it.r!;
    const n = Math.max(3, Math.min(MAX_CLOUD_SIDES, Math.round((2 * Math.PI * r) / step)));
    return Array.from({ length: n }, (_, i): Pt => [c[0] + r * Math.cos((2 * Math.PI * i) / n), c[1] + r * Math.sin((2 * Math.PI * i) / n)]);
  }

  if (it.kind === 'ellipse') {
    const dense = ellipsePoints(it, ELLIPSE_SAMPLES);
    let perim = 0;
    for (let i = 0; i < dense.length; i += 1) perim += dist(dense[i], dense[(i + 1) % dense.length]);
    if (perim <= EPS) return undefined;
    const n = Math.max(3, Math.min(MAX_CLOUD_SIDES, Math.round(perim / step)));
    const pts = resampleClosedLoop(dense, n);
    return pts.length >= 3 && areaOf(pts).area > EPS ? pts : undefined;
  }

  if (it.kind === 'pline' && hasArcs(it)) {
    const src = it.pts, n = src.length, minM = n < 3 ? 2 : 1;
    const pts: Pt[] = [];
    for (let i = 0; i < n; i += 1) {
      const a = src[i], b = src[(i + 1) % n], k = it.bulges?.[i] ?? 0;
      if (dist(a, b) <= EPS) continue;
      if (Math.abs(k) <= 1e-12) {
        pts.push([a[0], a[1]]);
      } else {
        const q = bulgeArc(a, b, k), sweep = 4 * Math.atan(Math.abs(k)), arcLen = q.r * sweep;
        const m = Math.max(minM, Math.min(MAX_CLOUD_SIDES, Math.round(arcLen / step)));
        const start = Math.atan2(a[1] - q.c[1], a[0] - q.c[0]);
        const dir = k > 0 ? 1 : -1;
        for (let j = 0; j < m; j += 1) {
          const ang = start + dir * ((sweep * j) / m);
          pts.push([q.c[0] + q.r * Math.cos(ang), q.c[1] + q.r * Math.sin(ang)]);
        }
      }
    }
    const clean = dedupeLoop(pts);
    return clean.length >= 3 && areaOf(clean).area > EPS ? clean : undefined;
  }

  const clean = dedupeLoop(it.pts);
  return clean.length >= 3 && areaOf(clean).area > EPS ? clean : undefined;
}

export type CloudConvertResult = { ok: true; item: SketchItem } | { ok: false; reason: string };

/** Converts a drawn rectangle, closed polyline, circle or ellipse into a replacement revision cloud keeping its id,
 * layer and visual overrides. */
export function convertObjectToCloud(it: SketchItem, arc: number): CloudConvertResult {
  if (it.cloud) return { ok: false, reason: 'REVCLOUD  That is already a revision cloud. Select another object:' };
  if (!canConvertToCloud(it)) return { ok: false, reason: 'REVCLOUD  Pick a rectangle, closed polyline, circle or ellipse:' };
  const outline = cloudOutlineFromObject(it, arc);
  if (!outline) return { ok: false, reason: 'REVCLOUD  The outline has no area; select another object:' };
  return {
    ok: true,
    item: {
      id: it.id,
      kind: 'pline',
      layer: it.layer,
      pts: outline,
      closed: true,
      cloud: arc,
      ...(it.color !== undefined ? { color: it.color } : {}),
      ...(it.lt !== undefined ? { lt: it.lt } : {}),
      ...(it.ltName !== undefined ? { ltName: it.ltName } : {}),
      ...(it.lw !== undefined ? { lw: it.lw } : {})
    }
  };
}
