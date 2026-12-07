import type { SketchItem } from '../types';
import { ANNO } from './cadAnnotate';
import { viewportScaleN, viewportWindow, type DrawingLayout } from './drawingLayouts';
import { plainText } from './cadMtext';
import { dimLabel, MEASURED, scaleLook } from './cadSketch';
import { ISO_TEXT_MM, textCentre, textCorners, textWidth } from './cadText';

/** Design CAD → RESCALE and ANNOCHECK (batch 5 of the drafting commands): what is drawn is resized for a new annotation
 * scale so it prints the same size, and the texts that would print too small, off the ISO series, mixed, overlapping or
 * typed over are found. Pure; drawing units throughout. */

type Pt = [number, number];

/** A height in drawing units as it prints, in mm, at a print scale 1:printScale. */
export const printedMm = (h: number, metresPerUnit: number, printScale: number) => (h * metresPerUnit * 1000) / printScale;

// ---- RESCALE

export interface RescaleCounts { texts: number; dimensions: number; leaders: number; tags: number; keynotes: number; clouds: number; frames: number }
export interface RescaleResult { items: SketchItem[]; counts: RescaleCounts; left: { northArrows: number } }
export const rescaleTotal = (c: RescaleCounts) => c.texts + c.dimensions + c.leaders + c.tags + c.keynotes + c.clouds + c.frames;

const about = (q: Pt, c: Pt, f: number): Pt => [c[0] + (q[0] - c[0]) * f, c[1] + (q[1] - c[1]) * f];
const sized = (it: SketchItem, f: number): SketchItem => ({ ...it, ...(it.h !== undefined ? { h: it.h * f } : {}), ...(it.w !== undefined ? { w: it.w * f } : {}) });
const isText = (it: SketchItem) => it.kind === 'text' || it.kind === 'mtext';
const near = (a: number, b: number, tol: number) => Math.abs(a - b) <= tol;
const AREA = /^\d+(\.\d+)? m²$/;

/** The north arrows NorthArrow draws (a circle, the arrow, and N above it, all on the annotation layer): by text id, the
 * ids of its three parts. Nothing marks them in the data, so they are recognised by their shape and their sizes. */
export function northArrowsIn(items: readonly SketchItem[]): Map<string, string[]> {
  const out = new Map<string, string[]>();
  for (const t of items) {
    if (t.kind !== 'text' || t.layer !== ANNO || t.text !== 'N' || !(t.h && t.h > 0) || t.just || t.rot) continue;
    const h = t.h, r = 1.8 * h, tol = 1e-4 * h, c: Pt = [t.pts[0][0] + textWidth('N', h) / 2, t.pts[0][1] - r - 0.4 * h];
    const ring = items.find((x) => x.kind === 'circle' && x.layer === ANNO && x.r !== undefined && near(x.r, r, tol) && near(x.pts[0][0], c[0], tol) && near(x.pts[0][1], c[1], tol));
    const arrow = items.find((x) => x.kind === 'pline' && x.layer === ANNO && x.closed && x.pts.length === 4 && near(x.pts[0][0], c[0], tol) && near(x.pts[0][1], c[1] + r, tol));
    if (ring && arrow) out.set(t.id, [t.id, ring.id, arrow.id]);
  }
  return out;
}
/** The room tags RoomTag draws (the name over its area, centred on a point): the name text id → the area text, and where
 * the tag is centred. */
function roomTagsIn(items: readonly SketchItem[]): Map<string, { area: SketchItem; at: Pt }> {
  const out = new Map<string, { area: SketchItem; at: Pt }>(), taken = new Set<string>();
  const plain = (x: SketchItem) => x.kind === 'text' && x.layer === ANNO && !x.just && !x.rot && !x.kn && !x.dtag && !x.frame && !!(x.h && x.h > 0);
  for (const a of items) {
    if (!plain(a) || !AREA.test(a.text ?? '')) continue;
    const hn = a.h! / 0.8, tol = 1e-4 * hn, cx = a.pts[0][0] + textWidth(a.text!, a.h!) / 2;
    const n = items.find((x) => plain(x) && x !== a && !taken.has(x.id) && !AREA.test(x.text ?? '') && near(x.h!, hn, tol) && near(x.pts[0][1] - a.pts[0][1], 1.5 * hn, tol) && near(x.pts[0][0] + textWidth(x.text ?? '', x.h!) / 2, cx, tol));
    if (n) { taken.add(n.id); out.set(n.id, { area: a, at: [cx, n.pts[0][1] - 0.2 * hn] }); }
  }
  return out;
}

/** The items (all of them, or those with these ids) resized by to / from about each one's own anchor, so what is drawn
 * prints the same size at the new scale: texts and notes (height, note width), dimensions (their look and text height),
 * multileaders (look, text, the landing and words out from the arrowheads), room tags, keynotes, DTAG tags, framed texts
 * and revision clouds (arc length). Walls, lines, trays, routes, devices, hatches (they follow the scale by themselves),
 * blocks and anything else are left; so are north arrows (only counted, `left`). The same ids, in the same order. */
export function rescaleItems(items: readonly SketchItem[], ids: readonly string[] | 'all', from: number, to: number): RescaleResult {
  const counts: RescaleCounts = { texts: 0, dimensions: 0, leaders: 0, tags: 0, keynotes: 0, clouds: 0, frames: 0 }, f = to / from;
  if (!(f > 0) || !Number.isFinite(f)) return { items: items.slice(), counts, left: { northArrows: 0 } };
  const inScope = ids === 'all' ? () => true : ((s) => (it: SketchItem) => s.has(it.id))(new Set(ids));
  const arrows = [...northArrowsIn(items).values()].filter((g) => g.every((id) => inScope(items.find((x) => x.id === id)!)));
  const arrowIds = new Set(arrows.flat()), tags = roomTagsIn(items), partOf = new Map<string, { n: SketchItem; at: Pt }>();
  for (const [nid, { area, at }] of tags) { const n = items.find((x) => x.id === nid)!; if (inScope(n) && inScope(area) && !arrowIds.has(nid) && !arrowIds.has(area.id)) { partOf.set(nid, { n, at }); partOf.set(area.id, { n, at }); } }
  const legend = items.filter((x) => x.kind === 'text' && x.kn?.legend && inScope(x));
  const lead = legend.find((x) => x.kn!.n === 0) ?? legend.reduce<SketchItem | undefined>((m, x) => (!m || x.pts[0][1] > m.pts[0][1] ? x : m), undefined);
  const out = items.map((it): SketchItem => {
    if (!inScope(it) || arrowIds.has(it.id)) return it;
    if (it.cloud !== undefined && it.cloud > 0) { counts.clouds += 1; return { ...it, cloud: it.cloud * f }; }
    if (it.kind === 'dim') {
      if (!it.look && it.h === undefined) return it;
      counts.dimensions += 1;
      return { ...it, ...(it.look ? { look: scaleLook(it.look, f) } : {}), ...(it.h !== undefined ? { h: it.h * f } : {}) };
    }
    if (it.kind === 'mleader') {
      const tips = it.pts.slice(1), c: Pt | undefined = tips.length ? [tips.reduce((t, q) => t + q[0], 0) / tips.length, tips.reduce((t, q) => t + q[1], 0) / tips.length] : undefined;
      counts.leaders += 1;
      return { ...sized(it, f), pts: c ? [about(it.pts[0], c, f), ...tips] : it.pts,
        ...(it.ml ? { ml: { ...it.ml, size: it.ml.size * f, land: it.ml.land * f, gap: it.ml.gap * f } } : {}) };
    }
    if (!isText(it) || !(it.h && it.h > 0)) return it;
    const pair = partOf.get(it.id);
    if (pair) { if (it.id === pair.n.id) counts.tags += 1; return { ...sized(it, f), pts: it.pts.map((q) => about(q, pair.at, f)) }; }
    if (it.kn && !it.kn.legend) { counts.keynotes += 1; return { ...sized(it, f), pts: it.pts.map((q) => about(q, textCentre(it), f)) }; }
    if (it.kn && lead) { counts.texts += 1; return { ...sized(it, f), pts: it.pts.map((q) => about(q, lead.pts[0], f)) }; }
    if (it.dtag) { counts.tags += 1; return sized(it, f); }
    if (it.frame) { counts.frames += 1; return { ...sized(it, f), pts: it.pts.map((q) => about(q, textCentre(it), f)) }; }
    counts.texts += 1;
    return sized(it, f);
  });
  return { items: out, counts, left: { northArrows: arrows.length } };
}

// ---- ANNOCHECK

export type FindingKind = 'small' | 'iso' | 'mixed' | 'overlap' | 'override';
export interface AnnoFinding { n: number; id: string; ids: string[]; kind: FindingKind; text: string }
/** Where things print: the print scale of an item (1:scale) and where it prints (`layout A3 GF, 1:200`), none when it is not
 * in any viewport; and the device symbols (centre and radius) that texts must stay clear of. */
export interface AnnoCtx {
  metresPerUnit: number;
  scaleOf: (it: SketchItem) => { scale: number; where: string } | undefined;
  devices?: { at: Pt; r: number }[];
}
/** Where an item prints, for the layouts of a drawing: the viewport that shows its anchor (the one at the largest scale
 * number when several do, as that prints it smallest), named `layout A3 GF, 1:200`; none when no viewport shows it.
 * `mmPerUnit`: millimetres per drawing unit. */
export function layoutScaleOf(layouts: readonly DrawingLayout[], mmPerUnit: number): AnnoCtx['scaleOf'] {
  const vps = layouts.flatMap((l) => l.viewports.flatMap((v) => { const n = viewportScaleN(v, mmPerUnit); return n > 0 ? [{ n, name: l.name, win: viewportWindow(v) }] : []; }));
  return (it) => {
    const a: Pt = it.kind === 'dim' && it.pts.length > 1 ? [(it.pts[0][0] + it.pts[1][0]) / 2, (it.pts[0][1] + it.pts[1][1]) / 2] : it.pts[0];
    const hit = vps.filter(({ win }) => a[0] >= win[0] && a[0] <= win[2] && a[1] >= win[1] && a[1] <= win[3]);
    if (!hit.length) return undefined;
    const w = hit.reduce((m, x) => (x.n > m.n ? x : m));
    return { scale: w.n, where: `layout ${w.name}, 1:${w.n}` };
  };
}
/** Everything prints on one paper at one scale (the Paper and scale check). */
export const paperScaleOf = (paper: string, scale: number): AnnoCtx['scaleOf'] => () => ({ scale, where: `paper ${paper}, 1:${scale}` });
const mmText = (x: number) => `${+x.toFixed(2)} mm`;
const quoted = (s: string) => `"${s.length > 24 ? `${s.slice(0, 23)}…` : s}"`;
const labelOf = (it: SketchItem, mpu: number) => (it.kind === 'dim' ? `Dimension ${quoted(dimLabel(it, mpu))}` : quoted(plainText(it).replace(/\s+/g, ' ').trim()));
const measured = (it: SketchItem) => it.kind === 'text' || it.kind === 'mtext' || (it.kind === 'dim' && it.h !== undefined);
const sizedOf = (it: SketchItem) => it.h !== undefined && it.h > 0;

/** Whether two convex polygons overlap by more than `eps` (separating axes). */
function overlap(a: Pt[], b: Pt[], eps: number): boolean {
  for (const poly of [a, b]) {
    for (let i = 0; i < poly.length; i += 1) {
      const p = poly[i], q = poly[(i + 1) % poly.length], nx = q[1] - p[1], ny = p[0] - q[0], len = Math.hypot(nx, ny) || 1;
      const proj = (s: Pt[]) => { const v = s.map((r) => (r[0] * nx + r[1] * ny) / len); return [Math.min(...v), Math.max(...v)]; };
      const [a0, a1] = proj(a), [b0, b1] = proj(b);
      if (a1 - b0 <= eps || b1 - a0 <= eps) return false;
    }
  }
  return true;
}
/** The distance from a point to a polygon (0 inside it). */
function distToPoly(c: Pt, poly: Pt[]): number {
  let inside = false, best = Infinity;
  for (let i = 0; i < poly.length; i += 1) {
    const a = poly[i], b = poly[(i + 1) % poly.length], dx = b[0] - a[0], dy = b[1] - a[1], l2 = dx * dx + dy * dy;
    const t = l2 ? Math.max(0, Math.min(1, ((c[0] - a[0]) * dx + (c[1] - a[1]) * dy) / l2)) : 0;
    best = Math.min(best, Math.hypot(c[0] - a[0] - t * dx, c[1] - a[1] - t * dy));
    if ((a[1] > c[1]) !== (b[1] > c[1]) && c[0] < ((b[0] - a[0]) * (c[1] - a[1])) / (b[1] - a[1]) + a[0]) inside = !inside;
  }
  return inside ? 0 : best;
}

/** What is wrong with the texts and dimensions, numbered from 1 in this order: texts printing below `minMm`, heights
 * outside the ISO series, mixed heights on a layer (one finding per layer), texts over other texts or device symbols, and
 * dimensions whose text was typed over. Within each, in the order drawn. */
export function annoFindings(items: readonly SketchItem[], ctx: AnnoCtx, minMm: number): AnnoFinding[] {
  const mpu = ctx.metresPerUnit, found: Omit<AnnoFinding, 'n'>[] = [];
  const printed = items.filter((it) => measured(it) && sizedOf(it)).flatMap((it) => { const s = ctx.scaleOf(it); return s ? [{ it, mm: printedMm(it.h!, mpu, s.scale), where: s.where }] : []; });
  for (const { it, mm, where } of printed) if (mm < minMm - 1e-6) found.push({ id: it.id, ids: [it.id], kind: 'small', text: `${labelOf(it, mpu)} prints ${mmText(mm)} (${where})` });
  for (const { it, mm, where } of printed) if (mm >= minMm - 1e-6 && !ISO_TEXT_MM.some((h) => Math.abs(h - mm) < 0.02)) found.push({ id: it.id, ids: [it.id], kind: 'iso', text: `${labelOf(it, mpu)} prints ${mmText(mm)}, not an ISO height (${where})` });
  const layers = new Map<string, { sizes: Set<number>; ids: string[] }>();
  for (const { it, mm } of printed) if (it.kind !== 'dim') { const g = layers.get(it.layer) ?? { sizes: new Set<number>(), ids: [] }; g.sizes.add(+mm.toFixed(2)); g.ids.push(it.id); layers.set(it.layer, g); }
  for (const [layer, g] of layers) if (g.sizes.size > 1) found.push({ id: g.ids[0], ids: g.ids, kind: 'mixed', text: `Layer ${layer} has ${g.sizes.size} text heights: ${[...g.sizes].sort((a, b) => a - b).join(', ')} mm` });
  // Texts over texts (sorted along x, so only neighbours are compared) and over device symbols.
  const boxes = items.filter((it) => it.kind === 'text' && sizedOf(it)).map((it) => { const poly = textCorners(it), xs = poly.map((q) => q[0]), ys = poly.map((q) => q[1]); return { it, poly, x0: Math.min(...xs), x1: Math.max(...xs), y0: Math.min(...ys), y1: Math.max(...ys) }; }).sort((a, b) => a.x0 - b.x0);
  const hit = new Set<string>();
  for (let i = 0; i < boxes.length; i += 1) {
    const a = boxes[i], eps = 1e-4 * a.it.h!;
    for (let j = i + 1; j < boxes.length && boxes[j].x0 < a.x1; j += 1) {
      const b = boxes[j];
      if (b.y0 < a.y1 && a.y0 < b.y1 && overlap(a.poly, b.poly, eps)) found.push({ id: a.it.id, ids: [a.it.id, b.it.id], kind: 'overlap', text: `${labelOf(a.it, mpu)} overlaps ${labelOf(b.it, mpu)}` });
    }
    const d = ctx.devices?.find((v) => v.at[0] + v.r > a.x0 && v.at[0] - v.r < a.x1 && v.at[1] + v.r > a.y0 && v.at[1] - v.r < a.y1 && distToPoly(v.at, a.poly) < v.r - eps);
    if (d && !hit.has(a.it.id)) { hit.add(a.it.id); found.push({ id: a.it.id, ids: [a.it.id], kind: 'overlap', text: `${labelOf(a.it, mpu)} overlaps a device symbol` }); }
  }
  // Boxes were sorted by x: restore the order drawn within the overlaps.
  const order = new Map(items.map((it, i) => [it.id, i] as const));
  const lap = found.filter((x) => x.kind === 'overlap').sort((a, b) => (order.get(a.id) ?? 0) - (order.get(b.id) ?? 0));
  const rest = found.filter((x) => x.kind !== 'overlap');
  for (const it of items) {
    if (it.kind !== 'dim' || it.text === undefined || it.text.includes(MEASURED) || !(it.look || it.dimKind)) continue;
    const { text: _t, ...bare } = it;
    rest.push({ id: it.id, ids: [it.id], kind: 'override', text: `Dimension text typed over: ${quoted(it.text)} (measures ${quoted(dimLabel(bare, mpu))})` });
  }
  const kinds: FindingKind[] = ['small', 'iso', 'mixed', 'overlap', 'override'];
  const all = [...rest, ...lap];
  return kinds.flatMap((k) => all.filter((x) => x.kind === k)).map((x, i) => ({ ...x, n: i + 1 }));
}

/** The smallest ISO height (mm) that prints at `minMm` or more. */
export const isoAtLeast = (minMm: number) => ISO_TEXT_MM.find((h) => h >= minMm - 1e-9) ?? ISO_TEXT_MM[ISO_TEXT_MM.length - 1];
/** The texts and dimensions of the 'small' findings set to the smallest ISO height that prints at `minMm` at their own
 * print scale (a note's width grows with it). The same ids; `fixed` is how many changed. */
export function fixHeights(items: readonly SketchItem[], findings: readonly AnnoFinding[], ctx: AnnoCtx, minMm: number): { items: SketchItem[]; fixed: number } {
  const small = new Set(findings.filter((x) => x.kind === 'small').map((x) => x.id)), mm = isoAtLeast(minMm);
  let fixed = 0;
  const out = items.map((it): SketchItem => {
    const s = small.has(it.id) ? ctx.scaleOf(it) : undefined;
    if (!s || !sizedOf(it)) return it;
    const h = (mm * s.scale) / 1000 / ctx.metresPerUnit;
    fixed += 1;
    return { ...it, h, ...(it.w !== undefined ? { w: (it.w * h) / it.h! } : {}) };
  });
  return { items: out, fixed };
}
