import { fittingLabel, trayFittings } from './cadTrayFittings';
import { atOrigin, defOf, placedLines } from './cadHatch';
import { followBoundaries, hatchOutlinePts } from './cadHatchAssoc';
import { MASK_LAYER, textBox, textCorners, textFrameOf, textWidth } from './cadText';
import { noteCorners, noteHit, toDxfMtext } from './cadMtext';
import { mleaderNote, mleaderParts, mleaderSegments } from './cadMleader';
import { pdsizeOf, type PointStyle } from './cadPoints';
import { attdefAsText, attributePlacements, expandInsert, type CadBlockDef } from './cadBlocks';
import { pruneProjectGroups } from './cadGroups';
import { colourOut } from './cadColours';
import { clampTransparency, isBuiltinLinetype, LINETYPES } from './cadLayerStyle';
import { customLinetypeOf, type CustomLinetype } from './cadLinetypes';
import type { CadSketch, Project, SketchItem } from '../types';

type Pt = [number, number];

/** What the engineer draws in the CAD view over the architect's drawing (which stays as received): lines, polylines,
 * rectangles, circles, arcs, texts and dimensions, in drawing units, kept in the project per drawing file and written
 * into the drawing by Save DXF. Move, copy, rotate and erase work on them; they snap like the drawing. */

const same = (a: string, b: string) => a.toLowerCase() === b.toLowerCase();
export const sketchOf = (p: Project, file: string): SketchItem[] => p.cadSketch?.find((s) => same(s.file, file))?.items ?? [];

/** The project with the drawing's drawn objects replaced. */
export function withSketchItems(p: Project, file: string, items: SketchItem[]): Project {
  // Associative hatches follow the objects they were made from.
  items = followBoundaries(sketchOf(p, file), items);
  const rest = (p.cadSketch ?? []).filter((s) => !same(s.file, file));
  const all: CadSketch[] = items.length ? [...rest, { file, items }] : rest;
  const { cadSketch: _old, ...base } = p;
  const next = all.length ? { ...base, cadSketch: all } : base;
  return pruneProjectGroups(next, file, items);
}
const nextId = (p: Project) => (p.cadSketch ?? []).flatMap((s) => s.items).reduce((m, it) => Math.max(m, Number(/^S(\d+)$/.exec(it.id)?.[1] ?? 0)), 0) + 1;

export function addSketch(p: Project, file: string, item: Omit<SketchItem, 'id'>): { project: Project; id: string } {
  const id = `S${nextId(p)}`;
  return { project: withSketchItems(p, file, [...sketchOf(p, file), { ...item, id } as SketchItem]), id };
}
export function addSketchBatch(p: Project, file: string, items: Omit<SketchItem, 'id'>[]): { project: Project; ids: string[] } {
  if (!items.length) return { project: p, ids: [] };
  const start = nextId(p);
  const added = items.map((it, i) => ({ ...it, id: `S${start + i}` }) as SketchItem);
  return { project: withSketchItems(p, file, [...sketchOf(p, file), ...added]), ids: added.map((it) => it.id) };
}
export const updateSketch = (p: Project, file: string, item: SketchItem) => withSketchItems(p, file, sketchOf(p, file).map((it) => (it.id === item.id ? item : it)));
export const removeSketch = (p: Project, file: string, id: string) => withSketchItems(p, file, sketchOf(p, file).filter((it) => it.id !== id));

// ---- geometry

export const dist = (a: Pt, b: Pt) => Math.hypot(b[0] - a[0], b[1] - a[1]);
const rot = (p: Pt, c: Pt, a: number): Pt => { const s = Math.sin(a), k = Math.cos(a), x = p[0] - c[0], y = p[1] - c[1]; return [c[0] + x * k - y * s, c[1] + x * s + y * k]; };

/** The visible part of an XLINE or RAY inside an axis-aligned box. Its two stored points define the base and direction,
 * not finite ends. Undefined for an ordinary line, a nil direction, or a ray pointing away from the box. */
export function constructionSegment(it: Pick<SketchItem, 'infinite' | 'pts'>, box: [number, number, number, number]): [Pt, Pt] | undefined {
  if (!it.infinite || it.pts.length < 2) return undefined;
  const p = it.pts[0], d: Pt = [it.pts[1][0] - p[0], it.pts[1][1] - p[1]];
  if (Math.hypot(d[0], d[1]) < 1e-12) return undefined;
  let lo = it.infinite === 'ray' ? 0 : -Infinity, hi = Infinity;
  for (const k of [0, 1] as const) {
    const a = box[k], b = box[k + 2];
    if (Math.abs(d[k]) < 1e-12) { if (p[k] < a || p[k] > b) return undefined; continue; }
    let t0 = (a - p[k]) / d[k], t1 = (b - p[k]) / d[k];
    if (t0 > t1) [t0, t1] = [t1, t0];
    lo = Math.max(lo, t0); hi = Math.min(hi, t1);
    if (lo > hi) return undefined;
  }
  if (!Number.isFinite(lo) || !Number.isFinite(hi)) return undefined;
  const at = (t: number): Pt => [p[0] + d[0] * t, p[1] + d[1] * t];
  return [at(lo), at(hi)];
}

/** Perpendicular distance from a point to an XLINE or RAY (a ray clamps behind its base to that base). */
export function constructionDistance(it: Pick<SketchItem, 'infinite' | 'pts'>, q: Pt): number {
  if (!it.infinite || it.pts.length < 2) return Infinity;
  const p = it.pts[0], d: Pt = [it.pts[1][0] - p[0], it.pts[1][1] - p[1]], l2 = d[0] ** 2 + d[1] ** 2;
  if (l2 < 1e-24) return Infinity;
  let t = ((q[0] - p[0]) * d[0] + (q[1] - p[1]) * d[1]) / l2;
  if (it.infinite === 'ray') t = Math.max(0, t);
  return dist(q, [p[0] + d[0] * t, p[1] + d[1] * t]);
}

/** The item moved by (dx, dy). */
export const moved = (it: SketchItem, dx: number, dy: number): SketchItem => {
  const m = (q: Pt): Pt => [q[0] + dx, q[1] + dy];
  // A hatch's islands and pattern go with it.
  return { ...it, pts: it.pts.map(m), ...(it.holes ? { holes: it.holes.map((h) => h.map(m)) } : {}), ...(it.hatch ? { hatch: { ...it.hatch, origin: m(it.hatch.origin ?? [0, 0]) } } : {}) };
};
/** The item rotated by `a` radians about `c`. */
export function rotated(it: SketchItem, c: Pt, a: number): SketchItem {
  const pts = it.pts.map((q) => rot(q, c, a));
  if (it.hatch) {
    const deg = (((it.hatch.angle + (a * 180) / Math.PI) % 360) + 360) % 360;
    return { ...it, pts, ...(it.holes ? { holes: it.holes.map((h) => h.map((q) => rot(q, c, a))) } : {}), hatch: { ...it.hatch, angle: Math.round(deg * 1e9) / 1e9 % 360, origin: rot(it.hatch.origin ?? [0, 0], c, a) } };
  }
  if (it.kind === 'arc') return { ...it, pts, a0: (it.a0 ?? 0) + a, a1: (it.a1 ?? 0) + a };
  if (it.kind === 'text' || it.kind === 'mtext' || it.kind === 'insert' || it.kind === 'attdef') return { ...it, pts, rot: (it.rot ?? 0) + a };
  if (it.kind === 'ellipse' && it.ax) return { ...it, pts, ax: rot(it.ax, [0, 0], a) };
  const r = it.kind === 'dim' && it.rot !== undefined ? { rot: it.rot + a } : {};
  if (it.kind === 'dim' && it.dir !== undefined) return { ...it, pts, ...r, dir: it.dir + a };
  return { ...it, pts, ...r };
}

/** A rectangle from two opposite corners, as a closed polyline. */
export const rectangle = (a: Pt, b: Pt): Pt[] => [a, [b[0], a[1]], b, [a[0], b[1]]];

/** The circle through three points (centre, radius), or undefined when they are in line. */
export function circleThrough(a: Pt, b: Pt, c: Pt): { c: Pt; r: number } | undefined {
  const d = 2 * (a[0] * (b[1] - c[1]) + b[0] * (c[1] - a[1]) + c[0] * (a[1] - b[1]));
  if (Math.abs(d) < 1e-9) return undefined;
  const a2 = a[0] ** 2 + a[1] ** 2, b2 = b[0] ** 2 + b[1] ** 2, c2 = c[0] ** 2 + c[1] ** 2;
  const x = (a2 * (b[1] - c[1]) + b2 * (c[1] - a[1]) + c2 * (a[1] - b[1])) / d;
  const y = (a2 * (c[0] - b[0]) + b2 * (a[0] - c[0]) + c2 * (b[0] - a[0])) / d;
  return { c: [x, y], r: dist([x, y], a) };
}

/** An arc through start, a point on it, and end: centre in pts[0], start / end angles (anticlockwise). */
export function arcThrough(s: Pt, m: Pt, e: Pt): Omit<SketchItem, 'id' | 'layer'> | undefined {
  const c = circleThrough(s, m, e);
  if (!c) return undefined;
  const ang = (p: Pt) => Math.atan2(p[1] - c.c[1], p[0] - c.c[0]);
  let a0 = ang(s), a1 = ang(e);
  const am = ang(m);
  const norm = (x: number) => ((x % (2 * Math.PI)) + 2 * Math.PI) % (2 * Math.PI);
  // Anticlockwise from a0 to a1 must pass the middle point; else the arc runs the other way.
  if (norm(am - a0) > norm(a1 - a0)) [a0, a1] = [a1, a0];
  return { kind: 'arc', pts: [c.c], r: c.r, a0, a1 };
}

/** The circle with two points at the ends of a diameter. */
export const circle2P = (a: Pt, b: Pt): { c: Pt; r: number } => ({ c: [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2], r: dist(a, b) / 2 });
/** An arc from its start, round its centre, anticlockwise to the direction of `end` (its radius is the start's). */
export function arcStartCentreEnd(s: Pt, c: Pt, e: Pt): Omit<SketchItem, 'id' | 'layer'> | undefined {
  const r = dist(s, c);
  if (r < 1e-9 || dist(e, c) < 1e-9) return undefined;
  return { kind: 'arc', pts: [c], r, a0: Math.atan2(s[1] - c[1], s[0] - c[0]), a1: Math.atan2(e[1] - c[1], e[0] - c[0]) };
}
/** A regular polygon of `n` sides round a centre: its corners on the circle through `at` (inscribed), or the middles
 * of its sides there (circumscribed); one corner (or side middle) towards `at`. */
export function polygonPts(c: Pt, at: Pt, n: number, inscribed = true): Pt[] {
  const r0 = dist(c, at), a0 = Math.atan2(at[1] - c[1], at[0] - c[0]);
  const r = inscribed ? r0 : r0 / Math.cos(Math.PI / n), start = inscribed ? a0 : a0 + Math.PI / n;
  return Array.from({ length: n }, (_, i) => [c[0] + r * Math.cos(start + (2 * Math.PI * i) / n), c[1] + r * Math.sin(start + (2 * Math.PI * i) / n)] as Pt);
}
/** An ellipse from its centre, the end of one axis, and a point at the distance of the other: the longer is the major
 * axis. Undefined when either is nil. */
export function ellipseOf(c: Pt, axisEnd: Pt, other: Pt): Omit<SketchItem, 'id' | 'layer'> | undefined {
  const u: Pt = [axisEnd[0] - c[0], axisEnd[1] - c[1]], a = Math.hypot(u[0], u[1]);
  if (a < 1e-9) return undefined;
  const b = Math.abs(((other[0] - c[0]) * -u[1] + (other[1] - c[1]) * u[0]) / a);
  if (b < 1e-9) return undefined;
  if (b <= a) return { kind: 'ellipse', pts: [c], ax: u, ratio: b / a };
  return { kind: 'ellipse', pts: [c], ax: [(-u[1] / a) * b, (u[0] / a) * b], ratio: a / b };
}
/** An ellipse's outline, `n` points round it (as a closed outline). */
export function ellipsePoints(it: Pick<SketchItem, 'pts' | 'ax' | 'ratio'>, n = 72): Pt[] {
  const c = it.pts[0], [ux, uy] = it.ax ?? [0, 0], k = it.ratio ?? 1, vx = -uy * k, vy = ux * k;
  return Array.from({ length: n }, (_, i) => { const t = (2 * Math.PI * i) / n; return [c[0] + ux * Math.cos(t) + vx * Math.sin(t), c[1] + uy * Math.cos(t) + vy * Math.sin(t)] as Pt; });
}
/** The bulge of a revision cloud's arcs: the tangent of a quarter of their angle (0.5: about 106°). */
export const CLOUD_BULGE = 0.5;
/** A revision cloud's arcs: each side of its outline split into pieces about `cloud` long; each piece an arc bulging out
 * of the outline (inward when `cloudRev` is true). The points in order (closed) and the bulge after each (positive: anticlockwise). */
export function cloudLobes(it: Pick<SketchItem, 'pts' | 'cloud' | 'cloudRev'>): { pts: Pt[]; bulge: number } {
  const o = it.pts, n = o.length, step = Math.max(it.cloud ?? 0, 1e-9);
  const area = o.reduce((t, q, i) => { const r = o[(i + 1) % n]; return t + q[0] * r[1] - r[0] * q[1]; }, 0);
  const pts: Pt[] = [];
  for (let i = 0; i < n; i += 1) {
    const a = o[i], b = o[(i + 1) % n], k = Math.max(1, Math.round(dist(a, b) / step));
    for (let j = 0; j < k; j += 1) pts.push([a[0] + ((b[0] - a[0]) * j) / k, a[1] + ((b[1] - a[1]) * j) / k]);
  }
  // Anticlockwise outline: out is to the right of each side, which a positive bulge bulges to.
  const out = area >= 0 ? CLOUD_BULGE : -CLOUD_BULGE;
  return { pts, bulge: it.cloudRev ? -out : out };
}
/** The arc from a to b of a bulge: centre, radius and its angles anticlockwise. */
export function bulgeArc(a: Pt, b: Pt, bulge: number): { c: Pt; r: number; a0: number; a1: number } {
  const th = 4 * Math.atan(Math.abs(bulge)), chord = dist(a, b) || 1e-9, r = chord / (2 * Math.sin(th / 2));
  const ux = (b[0] - a[0]) / chord, uy = (b[1] - a[1]) / chord, h = r * Math.cos(th / 2) * Math.sign(bulge);
  const c: Pt = [(a[0] + b[0]) / 2 - uy * h, (a[1] + b[1]) / 2 + ux * h];
  const ang = (q: Pt) => Math.atan2(q[1] - c[1], q[0] - c[0]);
  return bulge > 0 ? { c, r, a0: ang(a), a1: ang(b) } : { c, r, a0: ang(b), a1: ang(a) };
}
/** True when a polyline has arc segments (a non-zero bulge): the tools that only handle straight sides refuse it. */
export const hasArcs = (it: Pick<SketchItem, 'bulges'>) => !!it.bulges?.some((b) => Math.abs(b) > 1e-12);
/** The middle of the arc from a to b of a bulge, on the arc itself. */
export function arcMid(a: Pt, b: Pt, bulge: number): Pt {
  const q = bulgeArc(a, b, bulge), m = q.a0 + 2 * Math.atan(Math.abs(bulge));
  return [q.c[0] + q.r * Math.cos(m), q.c[1] + q.r * Math.sin(m)];
}

/** The ends a dimension line can have: the usual CAD arrowheads, drawn as lines (filled ones filled with lines) so
 * they print and save the same. */
export type DimArrow = 'closed' | 'filled' | 'open' | 'open30' | 'open90' | 'tick' | 'archTick' | 'dot' | 'dotFilled' | 'dotSmall' | 'box' | 'boxFilled' | 'none';
export type DimUnit = 'm' | 'cm' | 'mm';
/** How a dimension writes its length: unit and decimal places, a measurement scale (DIMLFAC), rounding to a step (in
 * the unit), trailing zeros dropped, a decimal comma, and text before and after. */
export interface DimFormat { unit?: DimUnit; decimals?: number; scale?: number; round?: number; trimZeros?: boolean; comma?: boolean; prefix?: string; suffix?: string }
/** A dimension drawn with a dimension style (drawing units): its arrows (a tick, a closed arrow, a dot…; the second
 * end's when it differs) and their size, the gap left at the points measured, how far the extension lines run past
 * the dimension line, how the length is written, and where the text goes. Fields left out draw as before they were
 * added: text over the line on the side away from the points, aligned with it and centred along it. */
export interface DimLook extends DimFormat {
  arrow: DimArrow; size: number; off: number; ext: number;
  arrow2?: DimArrow;
  /** Above the line (as the text reads), centred in a break of it, or below it. */
  textPos?: 'above' | 'centered' | 'below';
  /** Next to the first or the second extension line rather than centred. */
  textAlong?: 'first' | 'second';
  /** Text horizontal whatever the line's angle. */
  textFlat?: boolean;
  /** Gap between the text and the dimension line. */
  gap?: number;
  /** The dimension line past the extension lines (with ticks). */
  dle?: number;
  hideExt1?: boolean;
  hideExt2?: boolean;
}
const UNIT_PER_M: Record<DimUnit, number> = { m: 1, cm: 100, mm: 1000 };
/** A length in metres as a dimension of a style writes it. */
export function dimLength(lengthM: number, s: DimFormat): string {
  const dec = Math.max(0, Math.min(4, Math.round(s.decimals ?? 2)));
  let v = lengthM * UNIT_PER_M[s.unit ?? 'm'] * (s.scale && s.scale > 0 ? s.scale : 1);
  if (s.round && s.round > 0) v = Math.round(v / s.round) * s.round;
  let t = v.toFixed(dec);
  if (/^-0(\.0*)?$/.test(t)) t = t.slice(1);
  if (s.trimZeros && t.includes('.')) t = t.replace(/\.?0+$/, '');
  if (s.comma) t = t.replace('.', ',');
  return `${s.prefix ?? ''}${t}${s.suffix ?? ''}`;
}
/** A look at k times its size (scaled, or in metres for the sheets). */
export const scaleLook = (l: DimLook, k: number): DimLook => ({
  ...l, size: l.size * k, off: l.off * k, ext: l.ext * k, ...(l.gap !== undefined ? { gap: l.gap * k } : {}), ...(l.dle !== undefined ? { dle: l.dle * k } : {})
});
/** In a dimension's typed text, stands for its measured value ("<> mm" reads the measure, then mm, as the points move). */
export const MEASURED = '<>';
/** A dimension's text: its own when it has one (typed over, or one drawn before styles, which keeps the text it was
 * drawn with), with `<>` in it standing for the measure; else, for one of a style, its length measured now in the
 * style's unit and decimals. */
export function dimLabel(it: SketchItem, metresPerUnit: number): string {
  if (it.text && !it.text.includes(MEASURED)) return it.text;
  const measured = it.dimKind === 'angular' ? dimAngle(dimMeasure(it), it.look) : (() => {
    const len = (it.dimKind === 'ordinate' ? ordinateValue(it) : dimMeasure(it)) * metresPerUnit, pre = it.dimKind === 'radius' || it.dimKind === 'jogged' ? 'R' : it.dimKind === 'diameter' ? 'Ø' : '';
    return pre + (it.look ? dimLength(len, it.look) : len.toFixed(2));
  })();
  return it.text ? it.text.split(MEASURED).join(measured) : measured;
}
/** A text or dimension with the text typed over it (TEXTEDIT, a double-click on it): a text keeps its own when nothing
 * is typed; a dimension's typed text is its override, and blank (or `<>` alone) gives the measured value back — one of a
 * style, or a radius, diameter or angle, is measured again as drawn; one drawn before styles gets its length (metres). */
export function withText(it: SketchItem, s: string, metresPerUnit = 1): SketchItem {
  const t = s.trim();
  // A device tag (DTAG) edited by hand is plain text: its link is dropped.
  if (it.kind === 'text') { if (!t || s === it.text) return it; const { dtag: _d, ...rest } = it; return { ...rest, text: s }; }
  if (it.kind !== 'dim') return it;
  if (t && t !== MEASURED) return t === it.text ? it : { ...it, text: t };
  if (it.look || it.dimKind) { if (it.text === undefined) return it; const { text: _t, ...rest } = it; return rest; }
  return { ...it, text: (dimMeasure(it) * metresPerUnit).toFixed(2) };
}
/** An angle in degrees as a dimension writes it: the style's decimals (2 without a style), trailing zeros dropped and a
 * decimal comma as the style says, then °. */
export function dimAngle(deg: number, s?: DimFormat): string {
  const dec = Math.max(0, Math.min(4, Math.round(s?.decimals ?? 2)));
  let t = deg.toFixed(dec);
  if (s?.trimZeros && t.includes('.')) t = t.replace(/\.?0+$/, '');
  return `${s?.comma ? t.replace('.', ',') : t}°`;
}

/** What a dimension measures (drawing units): its points' distance, or for a linear one the distance along its line. */
export const dimMeasure = (it: Pick<SketchItem, 'pts' | 'dir' | 'dimKind'>): number => it.pts.length < 2 ? 0
  : it.dimKind === 'angular' ? (it.pts.length < 3 ? 0 : (angularArc(it).sweep * 180) / Math.PI)
  : it.dimKind === 'arclen' ? (it.pts.length < 3 ? 0 : dist(it.pts[0], it.pts[1]) * arcSweep(it.pts))
  : it.dimKind === 'ordinate' ? Math.abs(ordinateValue(it))
  : it.dimKind ? dist(it.pts[0], it.pts[1]) * (it.dimKind === 'diameter' ? 2 : 1)
  : it.dir === undefined ? dist(it.pts[0], it.pts[1])
    : Math.abs((it.pts[1][0] - it.pts[0][0]) * Math.cos(it.dir) + (it.pts[1][1] - it.pts[0][1]) * Math.sin(it.dir));

/** An arc length dimension's sweep (radians, 0 < s <= 2π): anticlockwise from its start to its end about its centre. */
const arcSweep = (pts: Pt[]): number => {
  const [c, a, b] = pts, s = Math.atan2(b[1] - c[1], b[0] - c[0]) - Math.atan2(a[1] - c[1], a[0] - c[0]);
  return ((s % (2 * Math.PI)) + 2 * Math.PI) % (2 * Math.PI) || 2 * Math.PI;
};
/** Which way an ordinate dimension measures: its leader up or down (dir π/2) reads x, across (dir 0) reads y. */
const ordinateAxis = (dir: number | undefined): 0 | 1 => (Math.abs(Math.sin(dir ?? 0)) > 0.5 ? 0 : 1);
/** An ordinate dimension's signed value: the feature's x or y from the datum (drawing units). */
const ordinateValue = (it: Pick<SketchItem, 'pts' | 'dir'>): number => {
  const k = ordinateAxis(it.dir), d = it.pts[2] ?? [0, 0];
  return it.pts[0][k] - d[k];
};

/** The lines of one arrowhead with its tip at d, pointing out along dir (at2 steps along and across the line). */
export function arrowLines(kind: DimArrow, d: Pt, dir: number, size: number, at2: (d: Pt, a: number, b: number) => Pt): [Pt, Pt][] {
  const out: [Pt, Pt][] = [];
  const circle = (r: number) => {
    const k = 12;
    for (let i = 0; i < k; i += 1) {
      const t0 = (2 * Math.PI * i) / k, t1 = (2 * Math.PI * (i + 1)) / k;
      out.push([at2(d, r * Math.cos(t0), r * Math.sin(t0)), at2(d, r * Math.cos(t1), r * Math.sin(t1))]);
    }
  };
  const vee = (half: number, fill: boolean) => {
    const a = at2(d, dir * size, half), b = at2(d, dir * size, -half);
    out.push([d, a], [b, d]);
    if (fill) { out.push([a, b]); for (let i = 1; i < 6; i += 1) out.push([d, at2(d, dir * size, half - (2 * half * i) / 6)]); }
  };
  switch (kind) {
    case 'tick': case 'archTick': {
      const t = size / (2 * Math.SQRT2);
      out.push([at2(d, -t, -t), at2(d, t, t)]);
      // The architectural tick drawn heavier: two more strokes beside it.
      if (kind === 'archTick') { const w = size * 0.05; out.push([at2(d, -t + w, -t), at2(d, t + w, t)], [at2(d, -t - w, -t), at2(d, t - w, t)]); }
      break;
    }
    case 'closed': {
      const a = at2(d, dir * size, size / 6), b = at2(d, dir * size, -size / 6);
      out.push([d, a], [a, b], [b, d]);
      break;
    }
    case 'filled': vee(size / 6, true); break;
    case 'open': vee(size / 6, false); break;
    case 'open30': vee(size * Math.tan(Math.PI / 12), false); break;
    case 'open90': vee(size, false); break;
    case 'dot': circle(size / 4); break;
    case 'dotFilled': for (const f of [1, 0.75, 0.5, 0.25]) circle((size / 4) * f); break;
    case 'dotSmall': for (const f of [1, 0.5]) circle((size / 8) * f); break;
    case 'box': case 'boxFilled': {
      const h = size / 4, c = [at2(d, -h, -h), at2(d, h, -h), at2(d, h, h), at2(d, -h, h)];
      c.forEach((q, i) => out.push([q, c[(i + 1) % 4]]));
      if (kind === 'boxFilled') for (let i = 1; i < 4; i += 1) out.push([at2(d, -h + (h * i) / 2, -h), at2(d, -h + (h * i) / 2, h)]);
      break;
    }
    case 'none': break;
  }
  return out;
}

/** A dimension's text as laid out (drawing units): for a break in the line, or to keep horizontal text clear of it. */
export interface DimTextBox { w: number; h: number }

/** A dimension's breaks and moved text (Break, Text position): gaps in its lines (which line, how far along it), the
 * text's middle when it was moved off its place, and the angle its text was turned to. */
export interface DimExtra { brk?: readonly (readonly [0 | 1 | 2, number])[]; textAt?: Pt; rot?: number }
/** A line with gaps `g` long centred where the points lie along it (points beyond its ends are left out). */
function withGaps([a, b]: [Pt, Pt], at: readonly Pt[], g: number): [Pt, Pt][] {
  const l = dist(a, b);
  if (!at.length || l < 1e-12) return [[a, b]];
  const ux = (b[0] - a[0]) / l, uy = (b[1] - a[1]) / l, on = (t: number): Pt => [a[0] + ux * t, a[1] + uy * t];
  const cuts = at.map((p) => (p[0] - a[0]) * ux + (p[1] - a[1]) * uy).filter((t) => t > -g / 2 && t < l + g / 2).sort((x, y) => x - y);
  const out: [Pt, Pt][] = [];
  let from = 0;
  for (const t of cuts) { if (t - g / 2 > from) out.push([on(from), on(t - g / 2)]); from = Math.max(from, t + g / 2); }
  if (from < l) out.push([on(from), b]);
  return out;
}
/** The lines of a dimension from p1 to p2 placed through `at`: extension lines, the dimension line, its ticks (or the
 * arrows of its look), and where its text goes (the middle of its baseline). Aligned with p1 → p2, or with a linear
 * dimension's line at angle `dir` (its extension lines square to it). With no look its sizes follow its length.
 * `parts` are its dimension line and extension lines whole (before breaks), `gap` the length of a break. */
export function dimensionLines(p1: Pt, p2: Pt, at: Pt, look?: DimLook, box?: DimTextBox, dir?: number, extra: DimExtra = {}): { lines: [Pt, Pt][]; text: Pt; angle: number; length: number; parts: DimParts; gap: number } {
  let ux: number, uy: number, len: number;
  if (dir === undefined) { len = dist(p1, p2) || 1e-9; ux = (p2[0] - p1[0]) / len; uy = (p2[1] - p1[1]) / len; } // along
  else {
    ux = Math.cos(dir); uy = Math.sin(dir);
    const s = (p2[0] - p1[0]) * ux + (p2[1] - p1[1]) * uy;
    if (s < 0) { ux = -ux; uy = -uy; }
    len = Math.abs(s) || 1e-9;
  }
  const nx = -uy, ny = ux; // across
  // How far p2 is across the line from p1 (0 when aligned); the dimension line's side is away from both points.
  const t2 = dir === undefined ? 0 : (p2[0] - p1[0]) * nx + (p2[1] - p1[1]) * ny;
  const off = (at[0] - p1[0]) * nx + (at[1] - p1[1]) * ny, side = Math.sign((off - t2 / 2) || 1);
  const d1: Pt = [p1[0] + nx * off, p1[1] + ny * off], d2: Pt = [p2[0] + nx * (off - t2), p2[1] + ny * (off - t2)];
  // Each extension line runs from its point towards the dimension line and past it.
  const s1 = Math.sign(off || 1), s2 = Math.sign((off - t2) || 1), extLen = look ? look.ext : len * 0.02;
  const gap1 = look ? s1 * Math.min(look.off, Math.abs(off)) : 0, gap2 = look ? s2 * Math.min(look.off, Math.abs(off - t2)) : 0;
  const at2 = (d: Pt, a: number, b: number): Pt => [d[0] + ux * a + nx * b, d[1] + uy * a + ny * b];
  const ends: [Pt, Pt][] = [];
  if (!look) {
    const tick = len * 0.015;
    for (const d of [d1, d2]) ends.push([at2(d, -tick, -tick), at2(d, tick, tick)]);
  } else ends.push(...arrowLines(look.arrow, d1, 1, look.size, at2), ...arrowLines(look.arrow2 ?? look.arrow, d2, -1, look.size, at2));
  let lineAngle = Math.atan2(uy, ux);
  if (lineAngle > Math.PI / 2 || lineAngle < -Math.PI / 2) lineAngle += Math.PI; // keep the text readable
  const angle = extra.rot ?? (look?.textFlat ? 0 : lineAngle);
  const size = look ? look.size : len * 0.015;
  const w = box?.w ?? 0, h = box?.h ?? 0, tgap = look?.gap ?? size * 0.25;
  // Along the line: centred, or next to an extension line (inside its arrow). Horizontal text takes up its width
  // along a horizontal line and its height (its capitals) along a vertical one.
  const half = look?.textFlat ? (Math.abs(ux) * w) / 2 + (Math.abs(uy) * h) / 2 : w / 2;
  const s = look?.textAlong === 'first' ? Math.min(len / 2, size * 1.5 + half) : look?.textAlong === 'second' ? Math.max(len / 2, len - size * 1.5 - half) : len / 2;
  const base: Pt = [d1[0] + ux * s, d1[1] + uy * s];
  const pos = look?.textPos;
  let text: Pt;
  if (extra.textAt) {
    // Moved off its place: the point is the text's middle, and its baseline half the height below it as it reads.
    text = [extra.textAt[0] + (Math.sin(angle) * h) / 2, extra.textAt[1] - (Math.cos(angle) * h) / 2];
  } else if (!pos) {
    // Over the line on the side away from the points, its nearest edge half a size off the line. The text's point is
    // the middle of its baseline, so where that side is down as the text reads, the baseline goes a text height further
    // out; horizontal text beside a steep line also clears it by half its width across the line.
    const fx = nx * side, fy = ny * side;
    const up = -Math.sin(angle) * fx + Math.cos(angle) * fy, across = Math.cos(angle) * fx + Math.sin(angle) * fy;
    const lift = size * 0.5 + Math.max(0, -up) * h + (Math.abs(across) * w) / 2;
    text = [base[0] + fx * lift, base[1] + fy * lift];
  } else {
    // The side of the line that is up as the text reads, and how far the text's middle sits from the line.
    const upx = -Math.sin(lineAngle), upy = Math.cos(lineAngle);
    const clear = pos === 'centered' ? 0 : (tgap + (look?.textFlat ? (Math.abs(upx) * w) / 2 + (Math.abs(upy) * h) / 2 : h / 2)) * (pos === 'below' ? -1 : 1);
    // The baseline sits half the height below the middle (the capitals are the height), as the text reads.
    const bx = -Math.sin(angle), by = Math.cos(angle);
    text = [base[0] + upx * clear - (bx * h) / 2, base[1] + upy * clear - (by * h) / 2];
  }
  // The dimension line: past the extension lines by dle, broken round centred text.
  const dle = look?.dle ?? 0, a0 = -dle, a1 = len + dle;
  let dimLine: [Pt, Pt][] = [];
  if (pos === 'centered' && (w > 0 || h > 0) && !extra.textAt) {
    const g = half + tgap;
    if (s - g > a0) dimLine.push([at2(d1, a0, 0), at2(d1, s - g, 0)]);
    if (s + g < a1) dimLine.push([at2(d1, s + g, 0), at2(d1, a1, 0)]);
  } else dimLine.push(dle ? [at2(d1, a0, 0), at2(d1, a1, 0)] : [d1, d2]);
  const ext: [[Pt, Pt] | undefined, [Pt, Pt] | undefined] = [
    look?.hideExt1 ? undefined : [[p1[0] + nx * gap1, p1[1] + ny * gap1], [d1[0] + nx * s1 * extLen, d1[1] + ny * s1 * extLen]],
    look?.hideExt2 ? undefined : [[p2[0] + nx * gap2, p2[1] + ny * gap2], [d2[0] + nx * s2 * extLen, d2[1] + ny * s2 * extLen]]];
  const parts: DimParts = { dim: [at2(d1, a0, 0), at2(d1, a1, 0)], ext };
  // Breaks (as ISO's 3.75 mm with 2.5 mm arrows): each a point along its line, cut out of what is drawn there.
  const gap = size * 1.5, along = (e: 0 | 1 | 2) => (extra.brk ?? []).filter((b) => b[0] === e).map(([, t]) => { const q = e ? ext[e - 1] : parts.dim; if (!q) return undefined; const l = dist(q[0], q[1]) || 1; return [q[0][0] + ((q[1][0] - q[0][0]) * t) / l, q[0][1] + ((q[1][1] - q[0][1]) * t) / l] as Pt; }).filter((x): x is Pt => !!x);
  const extLines = ext.flatMap((q, i) => (q ? withGaps(q, along((i + 1) as 1 | 2), gap) : []));
  if (extra.brk?.length) dimLine = dimLine.flatMap((q) => withGaps(q, along(0), gap));
  return { lines: [...extLines, ...dimLine, ...ends], text, angle, length: len, parts, gap };
}
/** A linear or aligned dimension's lines whole: its dimension line (past the extension lines by dle) and its extension
 * lines (undefined where hidden), each from its start. */
export interface DimParts { dim: [Pt, Pt]; ext: [[Pt, Pt] | undefined, [Pt, Pt] | undefined] }

export { textWidth };
/** A dimension item laid out, its text measured with metresPerUnit: its lines, where its text goes, the text and its
 * height. */
export function dimOf(it: SketchItem, metresPerUnit: number) {
  const look = it.look;
  const label = look || it.dimKind || it.text?.includes(MEASURED) ? dimLabel(it, metresPerUnit) : it.text ?? '';
  const h = it.h ?? (it.dimKind === 'angular' ? angularArc(it).r : it.dimKind === 'arclen' ? dist(it.pts[0], it.pts[3] ?? it.pts[1]) : it.dimKind === 'ordinate' ? dist(it.pts[0], it.pts[1]) : dimMeasure(it)) * 0.04;
  const box = { w: textWidth(label, h), h };
  const g: DimLines = it.dimKind === 'angular' ? angularDimLines(it, look, h) : it.dimKind === 'arclen' ? arcLengthDimLines(it, look, h)
    : it.dimKind === 'jogged' ? joggedDimLines(it, look) : it.dimKind === 'ordinate' ? ordinateDimLines(it, look, box)
    : it.dimKind ? radialDimLines(it, look)
    : { ...dimensionLines(it.pts[0], it.pts[1], it.pts[2], look, box, it.dir, { brk: it.brk, textAt: it.pts[3], rot: it.rot }), arcs: [] };
  // A radius, diameter or angle's text turned (Text position → Angle).
  return { ...g, ...(it.dimKind && it.rot !== undefined ? { angle: it.rot } : {}), label, h };
}

/** What a dimension draws: its lines (extension lines, the dimension line, arrowheads), its arcs (an angular one's),
 * where its text sits and the angle it reads at, and what it measures (drawing units; degrees for an angle). */
export interface DimLines { lines: [Pt, Pt][]; arcs: { c: Pt; r: number; a0: number; a1: number }[]; text: Pt; angle: number; length: number; parts?: DimParts; gap?: number }
/** A text angle that reads from the bottom or the right of the sheet. */
const readable = (a: number) => (a > Math.PI / 2 || a <= -Math.PI / 2 ? a + Math.PI : a);

/** A radius or diameter dimension (pts: the centre, a point on the arc or circle, the text's place): its line runs
 * along the radius through the text's place — a diameter's right across — with an arrowhead where it meets the arc or
 * circle (both ends for a diameter), and on out to the text when that lies outside. */
export function radialDimLines(it: SketchItem, look?: DimLook): DimLines {
  const [c, p, at] = it.pts, r = dist(c, p) || 1e-9, dia = it.dimKind === 'diameter';
  const d = dist(at, c), [ux, uy] = d > 1e-9 ? [(at[0] - c[0]) / d, (at[1] - c[1]) / d] : [(p[0] - c[0]) / r, (p[1] - c[1]) / r];
  const nx = -uy, ny = ux, size = look ? look.size : r * 0.1, outside = d > r;
  const q: Pt = [c[0] + ux * r, c[1] + uy * r], q2: Pt = [c[0] - ux * r, c[1] - uy * r];
  const at2 = (o: Pt, a: number, b: number): Pt => [o[0] + ux * a + nx * b, o[1] + uy * a + ny * b];
  const lines: [Pt, Pt][] = [[dia ? q2 : outside ? q : c, outside ? at : q]];
  // The arrowhead's tip at the arc or circle, its head along the line on the side the line comes from.
  if (look) {
    lines.push(...arrowLines(look.arrow, q, outside ? 1 : -1, size, at2));
    if (dia) lines.push(...arrowLines(look.arrow2 ?? look.arrow, q2, 1, size, at2));
  } else {
    const t = size / (2 * Math.SQRT2);
    for (const e of dia ? [q, q2] : [q]) lines.push([at2(e, -t, -t), at2(e, t, t)]);
  }
  // The text at its place, lifted off the line as it reads (flat when the style says so).
  const angle = look?.textFlat ? 0 : readable(Math.atan2(uy, ux)), lift = look?.gap ?? size * 0.25;
  return { lines, arcs: [], text: [at[0] - Math.sin(angle) * lift, at[1] + Math.cos(angle) * lift], angle, length: dia ? 2 * r : r };
}

/** An angular dimension's arc (pts: the vertex, a point on each line, the arc's place): anticlockwise from the first
 * line's direction to the second's when the arc's place lies within that sweep, else the other way round; its radius
 * is the arc place's distance from the vertex. */
export function angularArc(it: Pick<SketchItem, 'pts'>): { a0: number; sweep: number; r: number } {
  const [v, p1, p2, at] = it.pts;
  const ang = (q: Pt) => Math.atan2(q[1] - v[1], q[0] - v[0]), turn = (a: number) => ((a % (2 * Math.PI)) + 2 * Math.PI) % (2 * Math.PI);
  const a1 = ang(p1), ccw = turn(ang(p2) - a1) || 2 * Math.PI, r = dist(at ?? p1, v) || 1e-9;
  if (!at || turn(ang(at) - a1) <= ccw) return { a0: a1, sweep: ccw, r };
  return { a0: a1 + ccw, sweep: 2 * Math.PI - ccw, r };
}

/** An angular dimension: an arc about the vertex through the arc's place, from one line round to the other the way the
 * place lies, arrowheads at its ends along it, extension lines from the points out to the arc where it lies beyond
 * them, and the angle written outside the middle of the arc (text height h). */
export function angularDimLines(it: SketchItem, look?: DimLook, h = 0): DimLines {
  const [v, p1, p2] = it.pts, { a0, sweep, r } = angularArc(it);
  const size = look ? look.size : r * 0.1, ext = look ? look.ext : r * 0.05, off = look ? look.off : 0;
  const onArc = (a: number, k = r): Pt => [v[0] + k * Math.cos(a), v[1] + k * Math.sin(a)];
  const lines: [Pt, Pt][] = [];
  for (const [p, hide] of [[p1, look?.hideExt1], [p2, look?.hideExt2]] as [Pt, boolean | undefined][]) {
    const dp = dist(p, v);
    if (hide || dp < 1e-9 || r <= dp + 1e-9) continue;
    const a = Math.atan2(p[1] - v[1], p[0] - v[0]);
    lines.push([onArc(a, dp + Math.min(off, r - dp)), onArc(a, r + ext)]);
  }
  // At an end of the arc: s steps along it (anticlockwise), b out along the radius.
  const along = (a: number) => (o: Pt, s: number, b: number): Pt => [o[0] - Math.sin(a) * s + Math.cos(a) * b, o[1] + Math.cos(a) * s + Math.sin(a) * b];
  const e0 = onArc(a0), a1 = a0 + sweep, e1 = onArc(a1);
  if (look) lines.push(...arrowLines(look.arrow, e0, 1, size, along(a0)), ...arrowLines(look.arrow2 ?? look.arrow, e1, -1, size, along(a1)));
  else { const t = size / (2 * Math.SQRT2); for (const [e, a] of [[e0, a0], [e1, a1]] as [Pt, number][]) lines.push([along(a)(e, -t, -t), along(a)(e, t, t)]); }
  // The text outside the middle of the arc, along it and readable: its baseline a gap out, or a text height further
  // when it reads towards the vertex, so it never lies over the arc.
  const am = a0 + sweep / 2, angle = look?.textFlat ? 0 : readable(am - Math.PI / 2), lift = look?.gap ?? size * 0.25;
  const inward = -Math.sin(angle) * Math.cos(am) + Math.cos(angle) * Math.sin(am) < 0;
  return { lines, arcs: [{ c: v, r, a0, a1 }], text: onArc(am, r + lift + (inward ? h : 0)), angle, length: (sweep * 180) / Math.PI };
}

/** An arc length dimension (pts: the centre, the arc's start and end, where the dimension arc goes): an arc about the
 * centre through that place, anticlockwise from the start's direction to the end's, with arrowheads at its ends,
 * extension lines out from the arc where the dimension arc lies off it, and the length written outside its middle with
 * an arc sign over it (drawn as geometry; text height h). */
export function arcLengthDimLines(it: SketchItem, look?: DimLook, h = 0): DimLines {
  const [c, A, , P] = it.pts, R = dist(c, A) || 1e-9, a0 = Math.atan2(A[1] - c[1], A[0] - c[0]), sweep = arcSweep(it.pts);
  const Rd = (P ? dist(c, P) : 0) || R * 1.2;
  const size = look ? look.size : R * 0.1, ext = look ? look.ext : R * 0.05, off = look ? look.off : 0;
  const onArc = (a: number, k = Rd): Pt => [c[0] + k * Math.cos(a), c[1] + k * Math.sin(a)];
  const lines: [Pt, Pt][] = [], a1 = a0 + sweep, side = Rd >= R ? 1 : -1;
  if (Math.abs(Rd - R) >= 1e-9) {
    for (const [a, hide] of [[a0, look?.hideExt1], [a1, look?.hideExt2]] as [number, boolean | undefined][]) {
      if (!hide) lines.push([onArc(a, R + side * Math.min(off, Math.abs(Rd - R))), onArc(a, Rd + side * ext)]);
    }
  }
  const along = (a: number) => (o: Pt, s: number, b: number): Pt => [o[0] - Math.sin(a) * s + Math.cos(a) * b, o[1] + Math.cos(a) * s + Math.sin(a) * b];
  const e0 = onArc(a0), e1 = onArc(a1);
  if (look) lines.push(...arrowLines(look.arrow, e0, 1, size, along(a0)), ...arrowLines(look.arrow2 ?? look.arrow, e1, -1, size, along(a1)));
  else { const t = size / (2 * Math.SQRT2); for (const [e, a] of [[e0, a0], [e1, a1]] as [Pt, number][]) lines.push([along(a)(e, -t, -t), along(a)(e, t, t)]); }
  const am = a0 + sweep / 2, angle = look?.textFlat ? 0 : readable(am - Math.PI / 2), lift = look?.gap ?? size * 0.25;
  const inward = -Math.sin(angle) * Math.cos(am) + Math.cos(angle) * Math.sin(am) < 0;
  const text = onArc(am, Rd + lift + (inward ? h : 0));
  const arcs: DimLines['arcs'] = [{ c, r: Rd, a0, a1 }];
  // The arc sign over the text, in the text's frame (x along it, y up as it reads): centre 0.95h up, radius 0.5h.
  if (h > 0) {
    const ca = Math.cos(angle), sa = Math.sin(angle), up = 0.95 * h;
    arcs.push({ c: [text[0] - sa * up, text[1] + ca * up], r: 0.5 * h, a0: angle + Math.atan2(0.3, 0.4), a1: angle + Math.PI - Math.atan2(0.3, 0.4) });
  }
  return { lines, arcs, text, angle, length: R * sweep };
}

/** A jogged radius dimension (pts: the centre, a point on the arc or circle, the text's place, the centre override): the
 * radius line is drawn from the override point, which stands for the far centre, with a 45° jog onto the line through
 * the text's place and an arrowhead where it meets the arc; the text as a radius has it. */
export function joggedDimLines(it: SketchItem, look?: DimLook): DimLines {
  const [c, q0, at, O] = it.pts, r = dist(c, q0) || 1e-9;
  const d = at ? dist(at, c) : 0, from = d > 1e-9 ? at : q0, dd = d > 1e-9 ? d : r;
  const ux = (from[0] - c[0]) / dd, uy = (from[1] - c[1]) / dd, nx = -uy, ny = ux, size = look ? look.size : r * 0.1, outside = d > r;
  const q: Pt = [c[0] + ux * r, c[1] + uy * r];
  const at2 = (o: Pt, a: number, b: number): Pt => [o[0] + ux * a + nx * b, o[1] + uy * a + ny * b];
  const lines: [Pt, Pt][] = [];
  if (outside) lines.push([q, at]);
  const o: Pt = O ?? c, e = (o[0] - c[0]) * nx + (o[1] - c[1]) * ny;
  if (Math.abs(e) < 1e-9) lines.push([o, q]);
  else {
    const L1 = Math.max(0, ((q[0] - o[0]) * ux + (q[1] - o[1]) * uy) / 2), A1: Pt = [o[0] + ux * L1, o[1] + uy * L1];
    const k = (A1[0] - c[0]) * ux + (A1[1] - c[1]) * uy + Math.abs(e), B1: Pt = [c[0] + ux * k, c[1] + uy * k];
    lines.push([o, A1], [A1, B1], [B1, q]);
  }
  if (look) lines.push(...arrowLines(look.arrow, q, outside ? 1 : -1, size, at2));
  else { const t = size / (2 * Math.SQRT2); lines.push([at2(q, -t, -t), at2(q, t, t)]); }
  const rad = radialDimLines({ ...it, dimKind: 'radius', pts: [c, q0, at ?? q0] }, look);
  return { lines, arcs: [], text: rad.text, angle: rad.angle, length: r };
}

/** An ordinate dimension (pts: the feature point, the leader's end, the datum; dir π/2 measures x, 0 measures y): a leader
 * from the feature straight along its axis (with a jog where its end lies off the feature's line), and the value from
 * the datum written along it past its end (box: the text's width and height). */
export function ordinateDimLines(it: SketchItem, look?: DimLook, box?: { w: number; h: number }): DimLines {
  const [F, E] = it.pts, k = ordinateAxis(it.dir), j = 1 - k, sgn = (n: number) => (n > 0 ? 1 : n < 0 ? -1 : 0);
  const v: Pt = [0, 0]; v[j] = sgn(E[j] - F[j]) || 1;
  const off = look ? look.off : 0, size = look ? look.size : 100, gap = look?.gap ?? size * 0.25, d = Math.abs(E[j] - F[j]);
  const S: Pt = [F[0] + v[0] * Math.min(off, d / 3), F[1] + v[1] * Math.min(off, d / 3)];
  const lines: [Pt, Pt][] = [];
  if (Math.abs(E[k] - F[k]) < 1e-9) lines.push([S, E]);
  else {
    const Aq: Pt = [0, 0], Bq: Pt = [0, 0];
    Aq[k] = F[k]; Aq[j] = F[j] + (v[j] * d) / 3;
    Bq[k] = E[k]; Bq[j] = F[j] + (v[j] * 2 * d) / 3;
    lines.push([S, Aq], [Aq, Bq], [Bq, E]);
  }
  const angle = readable(Math.atan2(v[1], v[0])), w = box?.w ?? 0, h = box?.h ?? 0;
  const mid: Pt = [E[0] + v[0] * (gap + w / 2), E[1] + v[1] * (gap + w / 2)];
  return { lines, arcs: [], text: [mid[0] + Math.sin(angle) * h / 2, mid[1] - Math.cos(angle) * h / 2], angle, length: Math.abs(ordinateValue(it)) };
}

/** A linear dimension's line from where it is dragged: horizontal when the point is above or below the two points,
 * vertical when it is beside them (whichever it is further out of the box round them). */
export function linearDir(p1: Pt, p2: Pt, at: Pt): number {
  const out = (k: 0 | 1) => Math.abs(at[k] - (p1[k] + p2[k]) / 2) - Math.abs(p2[k] - p1[k]) / 2;
  return out(1) >= out(0) ? 0 : Math.PI / 2;
}

/** The angle of a dimension's line: a linear one's own, an aligned one's along its points. */
export const dimDir = (it: Pick<SketchItem, 'pts' | 'dir'>): number => it.dir ?? Math.atan2(it.pts[1][1] - it.pts[0][1], it.pts[1][0] - it.pts[0][0]);

/** The next dimension of a chain from `base` to the point `to`, parallel to it with the same look:
 * - continue: from its second point, its line in line with the base's;
 * - baseline: from its first point, its line `spacing` further out than the base's.
 * Undefined when `to` measures nothing along the line. */
export function nextDim(base: SketchItem, to: Pt, mode: 'continue' | 'baseline', spacing: number): Omit<SketchItem, 'id'> | undefined {
  const [p1, p2, at] = base.pts;
  const dir = dimDir(base), ux = Math.cos(dir), uy = Math.sin(dir), nx = -uy, ny = ux;
  const from = mode === 'continue' ? p2 : p1;
  if (Math.abs((to[0] - from[0]) * ux + (to[1] - from[1]) * uy) < 1e-9) return undefined;
  // Across the line from p1: the base's line, and p2. Baseline steps out on the side away from the points.
  const off = (at[0] - p1[0]) * nx + (at[1] - p1[1]) * ny, t2 = (p2[0] - p1[0]) * nx + (p2[1] - p1[1]) * ny;
  const o = mode === 'continue' ? off : off + Math.sign((off - t2 / 2) || 1) * spacing;
  const { id: _id, text: _text, brk: _b, rot: _r, ...rest } = base;
  return { ...rest, pts: [from, to, [p1[0] + nx * o, p1[1] + ny * o]], dir };
}

/** The straight pieces an item is drawn with (arcs and circles stepped every 5°). A dimension's text is measured with
 * metresPerUnit (for the break round centred text). */
export function segmentsOf(it: SketchItem, metresPerUnit = 0.001, defs: CadBlockDef[] = []): [Pt, Pt][] {
  // An insert: the segments of what its block shows.
  if (it.kind === 'insert') return expandInsert(it, defs).flatMap((x) => segmentsOf(x, metresPerUnit, defs));
  const out: [Pt, Pt][] = [];
  const poly = (pts: Pt[], closed: boolean) => { for (let i = 0; i + 1 < pts.length; i += 1) out.push([pts[i], pts[i + 1]]); if (closed && pts.length > 2) out.push([pts[pts.length - 1], pts[0]]); };
  const arc = (c: Pt, r: number, a0: number, a1: number) => {
    let s = a1 - a0;
    while (s <= 0) s += 2 * Math.PI;
    const n = Math.max(8, Math.ceil(s / (Math.PI / 36)));
    const pts = Array.from({ length: n + 1 }, (_, i) => [c[0] + r * Math.cos(a0 + (s * i) / n), c[1] + r * Math.sin(a0 + (s * i) / n)] as Pt);
    poly(pts, false);
  };
  if (it.cloud) { const { pts, bulge } = cloudLobes(it); pts.forEach((a, i) => { const q = bulgeArc(a, pts[(i + 1) % pts.length], bulge); arc(q.c, q.r, q.a0, q.a1); }); }
  // A polyline with arc segments: each arc stepped, the straight sides as they are.
  else if (it.kind === 'pline' && hasArcs(it)) {
    const n = it.pts.length, m = it.closed && n > 2 ? n : n - 1;
    for (let i = 0; i < m; i += 1) { const a = it.pts[i], b = it.pts[(i + 1) % n], k = it.bulges?.[i] ?? 0; if (Math.abs(k) > 1e-12) { const q = bulgeArc(a, b, k); arc(q.c, q.r, q.a0, q.a1); } else out.push([a, b]); }
  }
  else if (it.kind === 'line' || it.kind === 'pline') poly(it.pts, !!it.closed);
  else if (it.kind === 'ellipse') poly(ellipsePoints(it), true);
  else if (it.kind === 'circle') arc(it.pts[0], it.r ?? 0, 0, 2 * Math.PI);
  else if (it.kind === 'arc') arc(it.pts[0], it.r ?? 0, it.a0 ?? 0, it.a1 ?? 0);
  else if (it.kind === 'dim') { const d = dimOf(it, metresPerUnit); out.push(...d.lines); for (const a of d.arcs) arc(a.c, a.r, a.a0, a.a1); }
  // A multileader: its legs, landing, arrowheads and frame (its words are drawn as a note's).
  else if (it.kind === 'mleader') out.push(...mleaderSegments(it));
  else if (it.kind === 'text' && it.frame) { const f = textFrameOf(it); if (f?.circle) arc(f.circle.c, f.circle.r, 0, 2 * Math.PI); else if (f?.pts) poly(f.pts, true); }
  for (const h of it.holes ?? []) poly(h, true);
  return out;
}

/** Layer of the cable tray runs drawn in Design CAD, and the usual tray widths (mm). */
export const TRAY_LAYER = 'E-TRAY';
export const TRAY_WIDTHS = [50, 100, 150, 200, 300, 450, 600, 750, 900];
/** Height of a tray run's label (mm, in the drawing's scale). */
export const TRAY_TEXT_MM = 150;

/** What a tray run carries, written in its label ("CT 300 POWER"). */
export const TRAY_SERVICES = ['Power', 'Lighting', 'ELV', 'Data', 'Fire alarm'];

/** The label of a tray run, "CT 300 POWER" (with its route once assigned), at the middle of its middle piece, along it
 * and never upside down. */
export function trayLabel(it: SketchItem): { at: Pt; text: string; rot: number } {
  const mid = Math.max(0, Math.floor((it.pts.length - 2) / 2)), a = it.pts[mid], b = it.pts[mid + 1] ?? a;
  let rot = Math.atan2(b[1] - a[1], b[0] - a[0]);
  if (rot > Math.PI / 2) rot -= Math.PI; else if (rot <= -Math.PI / 2) rot += Math.PI;
  const t = it.tray;
  return { at: [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2], text: `CT ${t?.widthMm ?? ''}${t?.service ? ` ${t.service.toUpperCase()}` : ''}${t?.route ? ` · ${t.route}` : ''}`, rot };
}

/** A tray run as a single line (design stage, not a shop drawing): its centreline broken at the middle for the label,
 * text `h` high, and where the label starts (bottom left) so it sits centred in the gap. A middle piece too short for
 * the label is not broken. */
export function trayLine(it: SketchItem, h: number): { pieces: Pt[][]; textAt: Pt } {
  const l = trayLabel(it), pts = it.pts;
  const w = textWidth(l.text, h), c = Math.cos(l.rot), s = Math.sin(l.rot);
  const textAt: Pt = [l.at[0] - (w / 2) * c + (h / 2) * s, l.at[1] - (w / 2) * s - (h / 2) * c];
  const mid = Math.max(0, Math.floor((pts.length - 2) / 2)), a = pts[mid], b = pts[mid + 1];
  const len = b ? dist(a, b) : 0, gap = w + h;
  if (!b || len <= gap) return { pieces: [pts], textAt };
  const at = (k: number): Pt => [a[0] + ((b[0] - a[0]) * k) / len, a[1] + ((b[1] - a[1]) * k) / len];
  return { pieces: [[...pts.slice(0, mid + 1), at((len - gap) / 2)], [at((len + gap) / 2), ...pts.slice(mid + 1)]], textAt };
}

/** Length of a tray run along its centreline (drawing units). */
export const trayLength = (it: SketchItem) => it.pts.slice(1).reduce((t, p, i) => t + dist(it.pts[i], p), 0);

const TAU = 2 * Math.PI;
const normAngle = (a: number): number => {
  const t = a % TAU;
  const u = t < 0 ? t + TAU : t;
  return u > TAU - 1e-12 ? 0 : u;
};
/** Anticlockwise sweep from `a0` to `a1` in (0, 2π]. */
export function sweepOf(a0: number, a1: number): number {
  const s = normAngle(a1 - a0);
  return s === 0 ? TAU : s;
}
/** True when `theta` lies on the anticlockwise arc from `a0` spanning `sweep` radians. */
export function angleOnArc(theta: number, a0: number, sweep: number, eps = 1e-9): boolean {
  if (sweep >= TAU - eps) return true;
  const rel = normAngle(theta - a0);
  return rel <= sweep + eps || rel >= TAU - eps;
}
const CARDINALS: readonly [number, number, number][] = [[0, 1, 0], [Math.PI / 2, 0, 1], [Math.PI, -1, 0], [(3 * Math.PI) / 2, 0, -1]];
/** Quadrant points (0°, 90°, 180°, 270°) of a circle or arc that lie on its sweep. */
export function arcQuadrants(c: Pt, r: number, a0: number, sweep: number): Pt[] {
  if (!(r > 1e-12)) return [];
  const out: Pt[] = [];
  for (const [ang, ux, uy] of CARDINALS) if (angleOnArc(ang, a0, sweep)) out.push([c[0] + r * ux, c[1] + r * uy]);
  return out;
}

/** Points the cursor snaps to on drawn items: endpoint (1), midpoint (2), centre (4), insertion (16), node (32), quadrant (64). */
export function snapPoints(items: SketchItem[], defs: CadBlockDef[] = []): { x: number; y: number; kind: number }[] {
  const out: { x: number; y: number; kind: number }[] = [];
  for (const it of items) {
    if (it.infinite) {
      // A ray has one true endpoint. An XLINE has no ends; its base is exposed as a node for useful construction snaps.
      out.push({ x: it.pts[0][0], y: it.pts[0][1], kind: it.infinite === 'ray' ? 1 : 32 });
    } else if (it.kind === 'line' || it.kind === 'pline') {
      it.pts.forEach((q) => out.push({ x: q[0], y: q[1], kind: 1 }));
      const n = it.pts.length;
      // A cloud's sides are arcs: no middles of its outline.
      if (!it.cloud) for (let i = 0; i + 1 < n + (it.closed ? 1 : 0); i += 1) {
        const a = it.pts[i], b = it.pts[(i + 1) % n], k = it.kind === 'pline' ? it.bulges?.[i] ?? 0 : 0;
        // An arc segment: its middle on the arc, its centre, and any quadrants on its sweep.
        if (Math.abs(k) > 1e-12) {
          const q = bulgeArc(a, b, k), sw = 4 * Math.atan(Math.abs(k)), m = arcMid(a, b, k);
          out.push({ x: m[0], y: m[1], kind: 2 }, { x: q.c[0], y: q.c[1], kind: 4 });
          for (const p of arcQuadrants(q.c, q.r, q.a0, sw)) out.push({ x: p[0], y: p[1], kind: 64 });
        } else out.push({ x: (a[0] + b[0]) / 2, y: (a[1] + b[1]) / 2, kind: 2 });
      }
    } else if (it.kind === 'circle') {
      const c = it.pts[0], r = it.r ?? 0;
      out.push({ x: c[0], y: c[1], kind: 4 });
      for (const q of arcQuadrants(c, r, 0, TAU)) out.push({ x: q[0], y: q[1], kind: 64 });
    } else if (it.kind === 'ellipse') {
      const c = it.pts[0], [ux, uy] = it.ax ?? [0, 0], k = it.ratio ?? 1;
      out.push({ x: c[0], y: c[1], kind: 4 }, ...[[ux, uy], [-ux, -uy], [-uy * k, ux * k], [uy * k, -ux * k]].map(([dx, dy]) => ({ x: c[0] + dx, y: c[1] + dy, kind: 64 })));
    } else if (it.kind === 'arc') {
      const c = it.pts[0], r = it.r ?? 0, a0 = it.a0 ?? 0, a1 = it.a1 ?? 0, sw = sweepOf(a0, a1), am = a0 + sw / 2;
      out.push(
        { x: c[0], y: c[1], kind: 4 },
        { x: c[0] + r * Math.cos(a0), y: c[1] + r * Math.sin(a0), kind: 1 },
        { x: c[0] + r * Math.cos(a1), y: c[1] + r * Math.sin(a1), kind: 1 },
        { x: c[0] + r * Math.cos(am), y: c[1] + r * Math.sin(am), kind: 2 }
      );
      for (const q of arcQuadrants(c, r, a0, sw)) out.push({ x: q[0], y: q[1], kind: 64 });
    } else if (it.kind === 'text') out.push({ x: it.pts[0][0], y: it.pts[0][1], kind: 16 });
    else if (it.kind === 'point') out.push({ x: it.pts[0][0], y: it.pts[0][1], kind: 32 }); // node
    else if (it.kind === 'attdef') out.push({ x: it.pts[0][0], y: it.pts[0][1], kind: 16 });
    // An insert: its insertion point, and the snaps of what its block shows.
    else if (it.kind === 'insert') out.push({ x: it.pts[0][0], y: it.pts[0][1], kind: 16 }, ...snapPoints(expandInsert(it, defs), defs));
    // A note: its anchor, and the corners of its box.
    else if (it.kind === 'mtext') out.push({ x: it.pts[0][0], y: it.pts[0][1], kind: 16 }, ...noteCorners(it).map((q) => ({ x: q[0], y: q[1], kind: 1 })));
    else if (it.kind === 'dim') out.push({ x: it.pts[0][0], y: it.pts[0][1], kind: 1 }, { x: it.pts[1][0], y: it.pts[1][1], kind: 1 });
    // A multileader: its arrowheads, the start of its landing and the landing's end.
    else if (it.kind === 'mleader') { const l = mleaderParts(it).landing; out.push(...it.pts.map((q) => ({ x: q[0], y: q[1], kind: 1 })), ...(l ? [{ x: l[1][0], y: l[1][1], kind: 1 }] : [])); }
    // A hatch's islands: their corners.
    for (const h of it.holes ?? []) h.forEach((q) => out.push({ x: q[0], y: q[1], kind: 1 }));
  }
  return out;
}

/** The drawn item nearest the point within `tol` (drawing units), or undefined. Texts by their box. */
export function itemAt(items: SketchItem[], at: Pt, tol: number, defs: CadBlockDef[] = []): SketchItem | undefined {
  let best: { it: SketchItem; d: number } | undefined;
  const segDist = (p: Pt, a: Pt, b: Pt) => {
    const dx = b[0] - a[0], dy = b[1] - a[1], l2 = dx * dx + dy * dy;
    const t = l2 ? Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / l2)) : 0;
    return dist(p, [a[0] + t * dx, a[1] + t * dy]);
  };
  for (const it of items) {
    let d = Infinity;
    if (it.infinite) d = constructionDistance(it, at);
    else if (it.kind === 'text') {
      // By its box, wherever its anchor sits on it (justification).
      const { origin, w, h } = textBox(it);
      const a = -(it.rot ?? 0), x = at[0] - origin[0], y = at[1] - origin[1];
      const px = x * Math.cos(a) - y * Math.sin(a), py = x * Math.sin(a) + y * Math.cos(a);
      d = px >= -tol && px <= w + tol && py >= -tol && py <= h + tol ? 0 : Infinity;
    } else if (it.kind === 'mtext') d = noteHit(it, at, tol) ? 0 : Infinity;
    // A multileader: its words by their box, else its lines.
    else if (it.kind === 'mleader') { const n = mleaderNote(it); d = n && noteHit(n, at, tol) ? 0 : segmentsOf(it).reduce((m, [a, b]) => Math.min(m, segDist(at, a, b)), Infinity); }
    else if (it.kind === 'point') d = dist(at, it.pts[0]);
    else if (it.kind === 'insert') d = itemAt(expandInsert(it, defs), at, tol, defs) ? 0 : Infinity;
    // An attribute definition on the drawing: by the box of its tag.
    else if (it.kind === 'attdef') d = itemAt([attdefAsText(it)], at, tol) ? 0 : Infinity;
    else for (const [a, b] of segmentsOf(it)) d = Math.min(d, segDist(at, a, b));
    if (d <= tol && (!best || d < best.d)) best = { it, d };
  }
  return best?.it;
}

/** Native DIMENSION entity metadata carried on a `kind: 'dim'` pseudo-shape for the Rust DXF/DWG writer. */
export interface DimShapeOut {
  form: 'linear' | 'aligned' | 'radius' | 'diameter' | 'angular' | 'ordinate';
  dir?: number;
  textAt: Pt;
  textUser?: boolean;
  textRot?: number;
  measure: number;
  leader?: number;
  arrowSize: number;
  tick?: boolean;
  off: number;
  ext: number;
  gap: number;
  dle?: number;
  hideExt1?: boolean;
  hideExt2?: boolean;
  textPos?: 'above' | 'centered' | 'below';
  textAlong?: 'first' | 'second';
  textFlat?: boolean;
  lfac: number;
  decimals: number;
  round?: number;
  trimZeros?: boolean;
  comma?: boolean;
  post?: string;
}

/** Emits a drawn dimension as a `kind: 'dim'` pseudo-shape (carrying both semantic DIMENSION fields and its exact
 * `*D` block geometry in `items`) for forms supported natively across DXF (including R12/WBLOCK) and DWG: aligned,
 * linear, radius, diameter, angular and ordinate. Arc-length (`arclen`) and jogged radius (`jogged`) fall back to
 * loose lines, arcs and text because `ARC_DIMENSION` / `LARGE_RADIAL_DIMENSION` are class-registered entities absent
 * from R12 DXF and not auto-declared in the DWG class table by the crate. */
function dimShapeOut(it: SketchItem, metresPerUnit: number): ShapeOut[] {
  const d = dimOf(it, metresPerUnit);
  // A dimension of a style is written as measured now (in its unit and decimals) unless typed over; one drawn
  // before styles as the length in metres. Its text is centred on the middle of its baseline, as it is drawn.
  const blockText = it.look || it.dimKind || it.text?.includes(MEASURED) ? d.label : `${(d.length * metresPerUnit).toFixed(2)}`;
  const pieces: ShapeOut[] = [
    ...d.lines.map((l): ShapeOut => ({ layer: it.layer, kind: 'line', pts: l })),
    ...d.arcs.map((a): ShapeOut => ({ layer: it.layer, kind: 'arc', pts: [a.c], r: a.r, a0: a.a0, a1: a.a1 })),
    { layer: it.layer, kind: 'text', pts: [d.text], text: blockText, h: d.h, rot: d.angle, just: 'C' }
  ];
  if (it.dimKind === 'arclen' || it.dimKind === 'jogged') return pieces;
  const textAt: Pt = [d.text[0] - Math.sin(d.angle) * (d.h / 2), d.text[1] + Math.cos(d.angle) * (d.h / 2)];
  const look = it.look;
  const arrowSize = look ? look.size
    : it.dimKind === 'angular' ? angularArc(it).r * 0.1
    : it.dimKind === 'ordinate' ? 100
    : it.dimKind ? (dist(it.pts[0], it.pts[1]) || 1e-9) * 0.1
    : d.length * 0.03 * Math.SQRT2;
  const tick = !look || look.arrow === 'tick' || look.arrow === 'archTick';
  const off = look ? look.off : 0;
  const ext = look ? look.ext : it.dimKind === 'angular' ? angularArc(it).r * 0.05 : it.dimKind ? 0 : d.length * 0.02;
  const gap = look?.gap ?? arrowSize * 0.25;
  const dle = look?.dle ?? 0;
  const lfac = metresPerUnit * UNIT_PER_M[look?.unit ?? 'm'] * (look?.scale && look.scale > 0 ? look.scale : 1);
  const decimals = Math.max(0, Math.min(4, Math.round(look?.decimals ?? 2)));
  const post = look?.prefix || look?.suffix ? `${look.prefix ?? ''}<>${look.suffix ?? ''}` : '';

  let form: DimShapeOut['form'];
  let dimPts: Pt[];
  let dir: number | undefined;
  let measure: number;
  let leader = 0;
  let textUser = false;

  if (!it.dimKind) {
    if (it.pts.length < 3) return pieces;
    const [p1, p2, at] = it.pts;
    if (it.dir === undefined) {
      form = 'aligned';
      const len = dist(p1, p2) || 1e-9, ux = (p2[0] - p1[0]) / len, uy = (p2[1] - p1[1]) / len;
      const nx = -uy, ny = ux, o = (at[0] - p1[0]) * nx + (at[1] - p1[1]) * ny;
      dimPts = [p1, p2, [p2[0] + nx * o, p2[1] + ny * o]];
      measure = dist(p1, p2);
    } else {
      form = 'linear';
      dir = it.dir;
      let ux = Math.cos(it.dir), uy = Math.sin(it.dir);
      if ((p2[0] - p1[0]) * ux + (p2[1] - p1[1]) * uy < 0) { ux = -ux; uy = -uy; }
      const nx = -uy, ny = ux, t2 = (p2[0] - p1[0]) * nx + (p2[1] - p1[1]) * ny;
      const o = (at[0] - p1[0]) * nx + (at[1] - p1[1]) * ny;
      dimPts = [p1, p2, [p2[0] + nx * (o - t2), p2[1] + ny * (o - t2)]];
      measure = dimMeasure(it);
    }
    textUser = it.pts.length >= 4;
  } else if (it.dimKind === 'radius' || it.dimKind === 'diameter') {
    if (it.pts.length < 3) return pieces;
    const [c, p, at] = it.pts, r = dist(c, p), da = dist(at, c);
    const [ux, uy] = da > 1e-9 ? [(at[0] - c[0]) / da, (at[1] - c[1]) / da]
      : r > 1e-9 ? [(p[0] - c[0]) / r, (p[1] - c[1]) / r] : [1, 0];
    const q: Pt = [c[0] + ux * r, c[1] + uy * r];
    if (it.dimKind === 'radius') {
      form = 'radius';
      dimPts = [c, q];
      measure = r;
    } else {
      form = 'diameter';
      dimPts = [[c[0] - ux * r, c[1] - uy * r], q];
      measure = 2 * r;
    }
    leader = Math.max(0, da - r);
    textUser = true;
  } else if (it.dimKind === 'angular') {
    if (it.pts.length < 4) return pieces;
    form = 'angular';
    dimPts = [it.pts[0], it.pts[1], it.pts[2], it.pts[3]];
    measure = angularArc(it).sweep;
  } else {
    if (it.pts.length < 2) return pieces;
    form = 'ordinate';
    dir = it.dir ?? 0;
    dimPts = [it.pts[0], it.pts[1], it.pts[2] ?? [0, 0]];
    measure = Math.abs(ordinateValue(it));
  }

  const overrideText = it.look || it.dimKind
    ? it.text ?? (it.dimKind === 'ordinate' && ordinateValue(it) < -1e-9 ? d.label : '')
    : it.text && it.text !== blockText ? it.text : '';

  return [{
    layer: it.layer,
    kind: 'dim',
    pts: dimPts,
    name: it.dimStyle ?? 'Standard',
    ...(overrideText ? { text: overrideText } : {}),
    h: d.h,
    dim: {
      form,
      ...(dir !== undefined ? { dir } : {}),
      textAt,
      ...(textUser ? { textUser: true } : {}),
      ...(it.rot !== undefined ? { textRot: it.rot } : {}),
      measure,
      ...(leader > 0 ? { leader } : {}),
      arrowSize,
      ...(tick ? { tick: true } : {}),
      off, ext, gap,
      ...(dle > 0 ? { dle } : {}),
      ...(look?.hideExt1 ? { hideExt1: true } : {}),
      ...(look?.hideExt2 ? { hideExt2: true } : {}),
      ...(look?.textPos ? { textPos: look.textPos } : {}),
      ...(look?.textAlong ? { textAlong: look.textAlong } : {}),
      ...(look?.textFlat ? { textFlat: true } : {}),
      lfac, decimals,
      ...(look?.round && look.round > 0 ? { round: look.round } : {}),
      ...(look?.trimZeros ? { trimZeros: true } : {}),
      ...(look?.comma ? { comma: true } : {}),
      ...(post ? { post } : {})
    },
    items: pieces
  }];
}

/** Drawn items as the engine writes them into a DXF (drawing units). */
export interface ShapeOut { layer: string; kind: 'line' | 'xline' | 'ray' | 'pline' | 'circle' | 'arc' | 'ellipse' | 'text' | 'mtext' | 'hatch' | 'point' | 'pointstyle' | 'insbase' | 'insert' | 'blockdef' | 'attdef' | 'group' | 'layer' | 'dim'; pts: Pt[]; mode?: number; name?: string; sc?: number; units?: number; items?: ShapeOut[]; tag?: string; prompt?: string; flags?: { invisible?: boolean; constant?: boolean; verify?: boolean; preset?: boolean; lock?: boolean }; atts?: ShapeOut[]; closed?: boolean; bulges?: number[]; r?: number; a0?: number; a1?: number; axis?: Pt; ratio?: number; text?: string; h?: number; rot?: number; just?: string; w?: number; lsp?: number; loops?: Pt[][]; solid?: boolean; lines?: { angle: number; base: Pt; offset: Pt; dashes: number[] }[]; id?: string; srcs?: string[]; hangle?: number; hscale?: number; color?: string; lt?: string; ltdash?: number[]; ltscale?: number; lw?: number; transparency?: number; description?: string; on?: boolean; freeze?: boolean; lock?: boolean; plot?: boolean; dim?: DimShapeOut }
export function shapesOut(items: SketchItem[], metresPerUnit: number, defs: CadBlockDef[] = [], ltScale = 1, linetypes?: readonly CustomLinetype[]): ShapeOut[] {
  const unitsPerMm = 0.001 / metresPerUnit;
  const kLt = Number.isFinite(ltScale) && ltScale > 0 ? ltScale : 1;
  const { fittings } = trayFittings(items, unitsPerMm);
  // Tray fittings are written as their labels at the joint ("Tee 300 × 150").
  const fittingTexts = fittings.map((f): ShapeOut => ({ layer: TRAY_LAYER, kind: 'text', pts: [[f.at[0] + 120 * unitsPerMm, f.at[1] + 120 * unitsPerMm]], text: fittingLabel(f), h: 100 * unitsPerMm, rot: 0 }));
  const one = (it: SketchItem): ShapeOut[] => {
    // A leader's arrowhead as a solid triangle, the size and shape the canvas draws (3 mm on paper at 1:100).
    if (it.leader && it.pts.length > 1) {
      const { leader: _l, ...line } = it, [a, b] = it.pts, ang = Math.atan2(a[1] - b[1], a[0] - b[0]), hd = 3 * 100 * unitsPerMm;
      const tip = (t: number): Pt => [a[0] - hd * Math.cos(ang + t), a[1] - hd * Math.sin(ang + t)];
      return [...one(line), { layer: it.layer, kind: 'hatch', pts: [], loops: [[a, tip(-0.3), tip(0.3)]], solid: true }];
    }
    if (it.kind === 'dim') return dimShapeOut(it, metresPerUnit);
    if (it.tray) {
      // A single line broken at the middle for its label "CT 300 POWER" (with its route once assigned).
      const h = TRAY_TEXT_MM * unitsPerMm, { pieces, textAt } = trayLine(it, h), l = trayLabel(it);
      return [...pieces.map((q): ShapeOut => ({ layer: it.layer, kind: 'pline', pts: q })), { layer: it.layer, kind: 'text', pts: [textAt], text: l.text, h, rot: l.rot }];
    }
    if (it.hatch) {
      // A hatch with its outline (a circle as 128 sides), its islands and its pattern lines at the plan's 1:100 spacing,
      // as drawn; named for its pattern, with its angle (radians) and scale (drawing units per pattern unit).
      const solid = !!defOf(it.hatch).solid, unit = 100 * unitsPerMm;
      return [{ layer: it.layer, kind: 'hatch', pts: [], loops: [hatchOutlinePts(it), ...(it.holes ?? [])], solid, name: it.hatch.custom?.name ?? it.hatch.pattern.toUpperCase(), hangle: (it.hatch.angle * Math.PI) / 180, hscale: Math.max(0.2, it.hatch.scale) * unit,
        ...(it.assoc?.length ? { srcs: it.assoc } : {}), ...(solid ? {} : { lines: atOrigin(placedLines(it.hatch, unit), it.hatch.origin) }) }];
    }
    if (it.infinite) return [{ layer: it.layer, kind: it.infinite, pts: it.pts.slice(0, 2) }];
    if (it.kind === 'line' && it.pts.length > 2) return [{ layer: it.layer, kind: 'pline', pts: it.pts }];
    // A revision cloud as one closed polyline of arcs; an ellipse as an ellipse.
    if (it.cloud) { const c = cloudLobes(it); return [{ layer: it.layer, kind: 'pline', pts: c.pts, closed: true, bulges: c.pts.map(() => c.bulge) }]; }
    if (it.kind === 'ellipse') return it.ax ? [{ layer: it.layer, kind: 'ellipse', pts: it.pts, axis: it.ax, ratio: it.ratio ?? 1 }] : [];
    if (it.kind === 'point') return [{ layer: it.layer, kind: 'point', pts: it.pts }];
    // An insert of one of the drawing's blocks (the BLOCK records go with blockDefsOut).
    if (it.kind === 'insert') return it.block ? [{ layer: it.layer, kind: 'insert', pts: it.pts, name: it.block, sc: it.sc ?? 1, rot: it.rot ?? 0,
      // Its attributes as placed (ATTRIB entities after the INSERT), each with its value.
      atts: attributePlacements(it, defs).map(({ ad, value, at }): ShapeOut => ({ ...attdefOut(at), text: value, tag: ad.tag })) }] : [];
    // An attribute definition (ATTDEF): its tag, prompt, default and modes, drawn as text.
    if (it.kind === 'attdef') return [attdefOut(it)];
    // A note as an MTEXT: its words with their codes, the box's width and attachment.
    if (it.kind === 'mtext') return [{ layer: it.layer, kind: 'mtext', pts: it.pts, text: toDxfMtext(it.note ?? []), h: it.h, rot: it.rot, just: it.just ?? 'TL', w: it.w ?? 0, lsp: it.lsp ?? 1 }];
    // A multileader: its lines, and its words as one MTEXT.
    if (it.kind === 'mleader') {
      const n = mleaderNote(it);
      return [...mleaderSegments(it).map(([a, b]): ShapeOut => ({ layer: it.layer, kind: 'line', pts: [a, b] })),
        ...(n ? [{ layer: it.layer, kind: 'mtext' as const, pts: n.pts, text: toDxfMtext(n.note ?? []), h: n.h, rot: 0, just: n.just ?? 'ML', w: n.w ?? 0, lsp: 1 }] : [])];
    }
    // A Mask (MASK, WIPEOUT): a solid hatch on LV-MASK, as a text's mask; no outline.
    if (it.kind === 'pline' && it.mask) return [{ layer: MASK_LAYER, kind: 'hatch', pts: [], loops: [it.pts], solid: true }];
    if (it.kind === 'text') {
      // Its mask (a solid hatch on LV-MASK, written before it so it lies under), the text, then its frame.
      const f = textFrameOf(it);
      return [...(it.mask ? [{ layer: MASK_LAYER, kind: 'hatch' as const, pts: [], loops: [textCorners(it)], solid: true }] : []),
        { layer: it.layer, kind: 'text', pts: it.pts, text: it.text, h: it.h, rot: it.rot, ...(it.just ? { just: it.just } : {}) },
        ...(f?.circle ? [{ layer: it.layer, kind: 'circle' as const, pts: [f.circle.c], r: f.circle.r }] : f?.pts ? [{ layer: it.layer, kind: 'pline' as const, pts: f.pts, closed: true }] : [])];
    }
    // A polyline with arc segments: written with its bulges (one per point).
    if (it.kind === 'pline' && hasArcs(it)) return [{ layer: it.layer, kind: 'pline', pts: it.pts, closed: it.closed, bulges: it.pts.map((_, i) => it.bulges?.[i] ?? 0) }];
    return [{ layer: it.layer, kind: it.kind, pts: it.pts, closed: it.closed, r: it.r, a0: it.a0, a1: it.a1 }];
  };
  // Each shape carries its object's id (an associative hatch names the shapes it follows).
  // A line's own colour, linetype and lineweight (none: by layer). The linetype is the drawing's own name, else the app's
  // (its pattern in paper mm at the plan's 1:100, as the hatches, in drawing units, for a drawing that has none of that name).
  const styleOf = (it: SketchItem): Pick<ShapeOut, 'color' | 'lt' | 'ltdash' | 'ltscale' | 'lw' | 'transparency'> => {
    const color = colourOut(it.color);
    const custom = it.lt && !isBuiltinLinetype(it.lt) ? customLinetypeOf(linetypes, it.lt) : undefined;
    const lt = it.ltName ?? (custom ? custom.name : it.lt ? it.lt.toUpperCase() : '');
    const signedDash = custom
      ? (!it.ltName || it.ltName.toLowerCase() === custom.name.toLowerCase() ? custom.pattern : [])
      : it.ltName || !it.lt || !isBuiltinLinetype(it.lt)
        ? []
        : LINETYPES[it.lt].dash.map((d, i) => (i % 2 ? -d : d));
    const itemLt = it.ltScale !== undefined && Number.isFinite(it.ltScale) && it.ltScale > 0 ? it.ltScale : 1;
    const effLt = kLt * itemLt;
    const tr = clampTransparency(it.transparency);
    return {
      ...(color ? { color } : {}),
      ...(lt ? { lt } : {}),
      ...(signedDash.length ? { ltdash: signedDash.map((d) => d * 100 * unitsPerMm * effLt) } : {}),
      ...((lt && Math.abs(effLt - 1) > 1e-12) || Math.abs(itemLt - 1) > 1e-12 ? { ltscale: effLt } : {}),
      ...(it.lw && it.lw > 0 ? { lw: Math.round(it.lw * 100) } : {}),
      ...(tr !== undefined ? { transparency: tr } : {})
    };
  };
  return [...items.flatMap((it) => { const st = styleOf(it); return one(it).map((s): ShapeOut => ({ ...s, ...(s.layer === MASK_LAYER ? {} : st), id: it.id })); }), ...fittingTexts];
}

const attdefOut = (it: SketchItem): ShapeOut => ({ layer: it.layer, kind: 'attdef', pts: it.pts, text: it.text ?? '', h: it.h, rot: it.rot ?? 0, just: it.just ?? '', tag: it.tag ?? '', prompt: it.prompt ?? '', flags: { invisible: !!it.att?.invisible, constant: !!it.att?.constant, verify: !!it.att?.verify, preset: !!it.att?.preset, lock: !!it.att?.lock } });
/** The drawing's own blocks as BLOCK records for the DXF: each with its objects (relative to the base point). */
export const blockDefsOut = (defs: CadBlockDef[], metresPerUnit: number, ltScale = 1, linetypes?: readonly CustomLinetype[]): ShapeOut[] => defs.map((d) => ({ layer: '', kind: 'blockdef', pts: [], name: d.name, units: d.units ?? 0, text: d.description ?? '', items: shapesOut(d.items, metresPerUnit, defs, ltScale, linetypes) }));
/** The drawing's point style for the DXF header ($PDMODE, $PDSIZE), written with the shapes. */
export const pointStyleOut = (s: PointStyle): ShapeOut => ({ layer: '', kind: 'pointstyle', pts: [], mode: s.mode, r: pdsizeOf(s) });
/** The drawing's insertion base point for the DXF header ($INSBASE), written with the shapes. */
export const insBaseOut = (base: readonly [number, number]): ShapeOut => ({ layer: '', kind: 'insbase', pts: [[base[0], base[1]]] });

/** A point typed on the command line, in drawing units: "x,y" (absolute), "@dx,dy" (from the last point), "@d<angle"
 * (polar, degrees), or a plain distance along the cursor's direction from the last point (direct distance entry). */
export function typedPoint(text: string, last: Pt | undefined, cursor: Pt | null): Pt | undefined {
  const t = text.trim().replace(/\s+/g, '');
  const num = (s: string) => (/^-?\d+(\.\d+)?$/.test(s) ? Number(s) : NaN);
  let m = /^@(-?[\d.]+)<(-?[\d.]+)$/.exec(t);
  if (m && last) { const d = num(m[1]), a = (num(m[2]) * Math.PI) / 180; if (Number.isFinite(d) && Number.isFinite(a)) return [last[0] + d * Math.cos(a), last[1] + d * Math.sin(a)]; }
  m = /^(@?)(-?[\d.]+),(-?[\d.]+)$/.exec(t);
  if (m) {
    const x = num(m[2]), y = num(m[3]);
    if (!Number.isFinite(x) || !Number.isFinite(y)) return undefined;
    if (m[1]) return last ? [last[0] + x, last[1] + y] : undefined;
    return [x, y];
  }
  const d = num(t);
  if (Number.isFinite(d) && last && cursor) {
    const l = dist(last, cursor);
    if (l < 1e-9) return undefined;
    return [last[0] + ((cursor[0] - last[0]) / l) * d, last[1] + ((cursor[1] - last[1]) / l) * d];
  }
  return undefined;
}
