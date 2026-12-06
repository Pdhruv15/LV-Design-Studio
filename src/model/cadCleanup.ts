import type { SketchItem } from '../types';
import { noteFromText } from './cadMtext';
import { anchorFor, textWidth } from './cadText';

/** Design CAD → clean-up and text tools (OVERKILL, TSUM, TXT2MTXT, JUMP, SWLINK): pure functions on the drawn objects.
 * Points are in drawing units; the typed tolerance (mm) is turned into them by the caller. */
type Pt = [number, number];
type Seg = [Pt, Pt];
type Plain = Omit<SketchItem, 'id'>;

const L2 = (a: Pt, b: Pt) => Math.hypot(b[0] - a[0], b[1] - a[1]);
const noArcs = (it: SketchItem) => !it.bulges?.some((b) => b);
/** Plain lines and polylines OVERKILL works on: never trays, routes, links, leaders, construction lines or arcs. */
const plainPath = (it: SketchItem) => (it.kind === 'line' || it.kind === 'pline') && !it.tray && !it.cable && !it.swlink && !it.leader && !it.infinite && !it.hatch && it.layer !== 'E-TRAY' && it.layer !== 'E-CABLE' && noArcs(it);
const segsOf = (it: SketchItem): Seg[] => {
  const pts = it.closed && it.pts.length > 2 ? [...it.pts, it.pts[0]] : it.pts, out: Seg[] = [];
  for (let i = 0; i + 1 < pts.length; i += 1) out.push([pts[i], pts[i + 1]]);
  return out;
};

/** What lies on a segment: the stretches [from, to] (chainage from its start) that segments dominating it cover. A
 * segment dominates another that lies on it when it is longer, or as long (within tol) and earlier. */
function covered(s: Seg, order: number, all: { seg: Seg; order: number }[], tol: number): { spans: [number, number][]; equal: boolean; longer: boolean } {
  const [a, b] = s, len = L2(a, b), ux = (b[0] - a[0]) / len, uy = (b[1] - a[1]) / len;
  const spans: [number, number][] = [];
  let equal = false, longer = false;
  for (const o of all) {
    if (o.order === order) continue;
    const ol = L2(o.seg[0], o.seg[1]);
    if (ol < tol) continue;
    const dominates = ol > len + tol || (Math.abs(ol - len) <= tol && o.order < order);
    if (!dominates) continue;
    const d = (p: Pt) => Math.abs(ux * (p[1] - a[1]) - uy * (p[0] - a[0])), t = (p: Pt) => ux * (p[0] - a[0]) + uy * (p[1] - a[1]);
    if (d(o.seg[0]) > tol || d(o.seg[1]) > tol) continue;
    const t0 = Math.max(0, Math.min(t(o.seg[0]), t(o.seg[1]))), t1 = Math.min(len, Math.max(t(o.seg[0]), t(o.seg[1])));
    if (t1 - t0 <= tol) continue;
    spans.push([t0, t1]);
    if (t0 <= tol && t1 >= len - tol) { if (Math.abs(ol - len) <= tol) equal = true; else longer = true; }
  }
  return { spans, equal, longer };
}
/** [0, len] without the spans: the stretches left (slivers up to tol dropped). */
function uncovered(len: number, spans: [number, number][], tol: number): [number, number][] {
  const out: [number, number][] = [];
  let at = 0;
  for (const [t0, t1] of [...spans].sort((x, y) => x[0] - y[0])) { if (t0 - at > tol) out.push([at, t0]); at = Math.max(at, t1); }
  if (len - at > tol) out.push([at, len]);
  return out;
}

/** OVERKILL: lines lying on others are removed (the same ends within tol, or a line wholly on a longer one) and a line
 * partly on another is cut back to what is not covered. The earlier of two equal lines stays. A polyline is only
 * removed, whole, when every segment is covered; otherwise it is left as it is. `ids`: the objects worked on, or 'all'.
 * `removed`: duplicates taken away; `cut`: overlaps (a line on a longer one, or one cut back). */
export function overkill(items: readonly SketchItem[], ids: readonly string[] | 'all', tol: number, newId: () => string = () => `K${Math.random().toString(36).slice(2, 8)}`): { items: SketchItem[]; removed: number; cut: number } {
  const work = items.filter((it) => plainPath(it) && (ids === 'all' || ids.includes(it.id)));
  const all: { seg: Seg; order: number }[] = [];
  const mine = new Map<string, { seg: Seg; order: number }[]>();
  let order = 0;
  for (const it of work) {
    const list = segsOf(it).filter((s) => L2(s[0], s[1]) > tol).map((seg) => ({ seg, order: order++ }));
    mine.set(it.id, list); all.push(...list);
  }
  let removed = 0, cut = 0;
  const out: SketchItem[] = [];
  for (const it of items) {
    const list = mine.get(it.id);
    if (!list) { out.push(it); continue; }
    const cov = list.map((x) => ({ x, c: covered(x.seg, x.order, all, tol) }));
    const whole = (c: { spans: [number, number][] }, x: { seg: Seg }) => uncovered(L2(x.seg[0], x.seg[1]), c.spans, tol).length === 0;
    if (it.kind === 'pline') {
      if (cov.length && cov.every(({ x, c }) => whole(c, x))) { if (cov.every(({ c }) => c.equal)) removed += 1; else cut += 1; } else out.push(it);
      continue;
    }
    if (!cov.length) { out.push(it); continue; }
    const { x, c } = cov[0], len = L2(x.seg[0], x.seg[1]), left = uncovered(len, c.spans, tol);
    if (!c.spans.length) { out.push(it); continue; }
    if (!left.length) { if (c.equal && !c.longer) removed += 1; else cut += 1; continue; }
    const [a] = x.seg, ux = (x.seg[1][0] - a[0]) / len, uy = (x.seg[1][1] - a[1]) / len, at = (t: number): Pt => [a[0] + ux * t, a[1] + uy * t];
    left.forEach(([t0, t1], i) => out.push({ ...it, id: i ? newId() : it.id, pts: [at(t0), at(t1)] }));
    cut += 1;
  }
  return { items: out, removed, cut };
}

// ---- TSUM

export interface TextPart { value: number; unit: '' | 'W' | 'kW' | 'm' | 'mm'; text: string }
const NUM = /(-?\d+(?:[.,]\d+)?)\s*(kW|W|mm|m)?(?![A-Za-z])/i;
/** The first number of each text, with its unit when it has one (W, kW, m, mm; a comma may be the decimal point). */
export function textNumbers(texts: readonly SketchItem[]): { parts: TextPart[]; skipped: string[] } {
  const parts: TextPart[] = [], skipped: string[] = [];
  for (const it of texts) {
    const s = (it.text ?? '').trim(), m = NUM.exec(s);
    if (!m) { skipped.push(s || '(empty)'); continue; }
    const u = (m[2] ?? '').toLowerCase();
    parts.push({ value: Number(m[1].replace(',', '.')), unit: u === 'kw' ? 'kW' : u === 'w' ? 'W' : u === 'mm' ? 'mm' : u === 'm' ? 'm' : '', text: s });
  }
  return { parts, skipped };
}
const num = (v: number) => String(Number(v.toFixed(2)));
const shown = (p: TextPart) => `${num(p.value)}${p.unit ? ` ${p.unit}` : ''}`;
/** The sums: W and kW added together (as kW when any is kW or the total is 1000 W or more, else W); metres, millimetres and plain numbers each on their own. */
function sums(parts: readonly TextPart[]): { expr: string; total: string }[] {
  const out: { expr: string; total: string }[] = [], power = parts.filter((p) => p.unit === 'W' || p.unit === 'kW');
  if (power.length) {
    const w = power.reduce((t, p) => t + (p.unit === 'kW' ? p.value * 1000 : p.value), 0), kw = power.some((p) => p.unit === 'kW') || Math.abs(w) >= 1000;
    out.push({ expr: power.map(shown).join(' + '), total: kw ? `${num(w / 1000)} kW` : `${num(w)} W` });
  }
  for (const unit of ['m', 'mm', ''] as const) {
    const g = parts.filter((p) => p.unit === unit);
    if (g.length) out.push({ expr: g.map(shown).join(' + '), total: `${num(g.reduce((t, p) => t + p.value, 0))}${unit ? ` ${unit}` : ''}` });
  }
  return out;
}
/** What TSUM says: the count, each sum, and the texts with no number. */
export function tsumLine(parts: readonly TextPart[], skipped: readonly string[]): string[] {
  const n = parts.length + skipped.length, groups = sums(parts).map((g) => `${g.expr} = ${g.total}`);
  const lines = [`TSUM  ${n} text${n === 1 ? '' : 's'}, ${parts.length} with a number${groups.length ? `: ${groups.join('; ')}` : ''}`];
  if (skipped.length) lines.push(`TSUM  No number in: ${skipped.join(', ')}`);
  return lines;
}
/** The totals alone, for the text TSUM writes at a point ("4.45 kW"; several units apart by "; "). */
export const tsumTotal = (parts: readonly TextPart[]) => sums(parts).map((g) => g.total).join('; ');

// ---- TXT2MTXT

/** TXT2MTXT: the texts, top to bottom (ties left to right), as one note at the top text's top left, its height and
 * layer, as wide as the widest text. Undefined when they are turned differently (more than half a degree). */
export function joinTexts(texts: readonly SketchItem[]): Plain | undefined {
  if (!texts.length) return undefined;
  const rot = (it: SketchItem) => it.rot ?? 0;
  if (texts.some((t) => Math.abs(rot(t) - rot(texts[0])) > (0.5 * Math.PI) / 180)) return undefined;
  const sorted = [...texts].sort((a, b) => b.pts[0][1] - a.pts[0][1] || a.pts[0][0] - b.pts[0][0]), top = sorted[0], h = top.h ?? 1;
  return {
    kind: 'mtext', layer: top.layer, pts: [anchorFor(top, 'TL')], note: noteFromText(sorted.map((t) => t.text ?? '').join('\n')), h,
    w: Math.max(...sorted.map((t) => textWidth(t.text ?? '', t.h ?? h))), just: 'TL', ...(rot(top) ? { rot: rot(top) } : {})
  };
}

// ---- JUMP

/** Where two segments cross (strictly inside both): the point and the chainage along the first. */
function crossAt(a: Seg, b: Seg): { at: Pt; t: number } | undefined {
  const r: Pt = [a[1][0] - a[0][0], a[1][1] - a[0][1]], q: Pt = [b[1][0] - b[0][0], b[1][1] - b[0][1]], den = r[0] * q[1] - r[1] * q[0];
  if (Math.abs(den) < 1e-12 * Math.max(1, Math.hypot(...r) * Math.hypot(...q))) return undefined;
  const t = ((b[0][0] - a[0][0]) * q[1] - (b[0][1] - a[0][1]) * q[0]) / den, u = ((b[0][0] - a[0][0]) * r[1] - (b[0][1] - a[0][1]) * r[0]) / den;
  const e = 1e-9;
  if (t <= e || t >= 1 - e || u < -e || u > 1 + e) return undefined;
  return { at: [a[0][0] + r[0] * t, a[0][1] + r[1] * t], t };
}
/** JUMP: the line or polyline (no arcs, not closed) cut at each place another drawn line crosses it, with a half-circle of
 * radius r on the left of travel, or a gap of 2r. A crossing nearer than 2r to either end of the line, nearer than r to a
 * bend, or nearer than 2r to the one before is skipped (`skipped`). The pieces replace the line. */
export function jumpLine(item: SketchItem, others: readonly SketchItem[], r: number, mode: 'arc' | 'gap'): { items: Plain[]; jumps: number; skipped: number } | undefined {
  if ((item.kind !== 'line' && item.kind !== 'pline') || item.closed || item.tray || item.cable || item.infinite || !noArcs(item)) return undefined;
  const crossers: Seg[] = others.filter((o) => o.id !== item.id && (o.kind === 'line' || o.kind === 'pline') && !o.infinite && noArcs(o)).flatMap(segsOf);
  const path = segsOf(item), total = path.reduce((t, s) => t + L2(s[0], s[1]), 0);
  const { id: _id, pts: _p, closed: _c, bulges: _b, ...base } = item;
  const pieces: Plain[] = [];
  let cur: Pt[] = [item.pts[0]], jumps = 0, skipped = 0, run = 0, last = -Infinity;
  const flush = () => { if (cur.length >= 2 && L2(cur[0], cur[cur.length - 1]) > 0) pieces.push({ ...base, kind: item.kind === 'line' && cur.length === 2 ? 'line' : 'pline', pts: cur }); };
  for (const s of path) {
    const len = L2(s[0], s[1]), ux = (s[1][0] - s[0][0]) / len, uy = (s[1][1] - s[0][1]) / len;
    const hits = crossers.flatMap((c) => { const x = crossAt(s, c); return x ? [{ at: x.at, d: x.t * len }] : []; }).sort((p, q) => p.d - q.d);
    for (const h of hits) {
      const along = run + h.d;
      if (along < 2 * r || total - along < 2 * r || h.d < r || len - h.d < r || along - last < 2 * r) { skipped += 1; continue; }
      last = along; jumps += 1;
      cur.push([h.at[0] - ux * r, h.at[1] - uy * r]); flush();
      if (mode === 'arc') { const th = Math.atan2(uy, ux); pieces.push({ ...base, kind: 'arc', pts: [h.at], r, a0: th, a1: th + Math.PI }); }
      cur = [[h.at[0] + ux * r, h.at[1] + uy * r]];
    }
    cur.push(s[1]); run += len;
  }
  flush();
  return jumps ? { items: pieces, jumps, skipped } : { items: [], jumps: 0, skipped };
}

// ---- SWLINK

export interface SwDevice { key: string; at: Pt }
/** The dashed curved path from a switch to its lights: to the nearest first, then on to the nearest not yet visited. The
 * lights come back in that order. */
export function swlinkItems(sw: SwDevice, lights: readonly SwDevice[], h: number): { item: Plain; order: SwDevice[] } {
  const left = [...lights], order: SwDevice[] = [];
  let from = sw.at;
  while (left.length) {
    let best = 0;
    for (let i = 1; i < left.length; i += 1) if (L2(from, left[i].at) < L2(from, left[best].at)) best = i;
    const [next] = left.splice(best, 1);
    order.push(next); from = next.at;
  }
  const pts: Pt[] = [sw.at];
  let a = sw.at;
  for (const l of order) {
    const d = L2(a, l.at);
    if (d > 0) {
      const bow = Math.max(0.2 * d, h), mid: Pt = [(a[0] + l.at[0]) / 2, (a[1] + l.at[1]) / 2], c: Pt = [mid[0] - ((l.at[1] - a[1]) / d) * bow, mid[1] + ((l.at[0] - a[0]) / d) * bow];
      for (let i = 1; i <= 10; i += 1) { const t = i / 10, k = 1 - t; pts.push([k * k * a[0] + 2 * k * t * c[0] + t * t * l.at[0], k * k * a[1] + 2 * k * t * c[1] + t * t * l.at[1]]); }
    }
    a = l.at;
  }
  return { item: { kind: 'pline', layer: 'LV-ANNO', pts, lt: 'dashed', swlink: { sw: sw.key, lights: order.map((l) => l.key) } }, order };
}
/** The links followed to where their devices are now: the path drawn again for each whose switch or lights moved, and the
 * links whose switch or a light is gone (left as drawn). `at`: a device's place by key. */
export function followLinks(items: readonly SketchItem[], at: (key: string) => Pt | undefined, h: number): { items: SketchItem[]; moved: number; gone: Set<string> } {
  let moved = 0;
  const gone = new Set<string>();
  const out = items.map((it) => {
    if (!it.swlink) return it;
    const s = at(it.swlink.sw), ls = it.swlink.lights.map((k) => ({ key: k, p: at(k) }));
    if (!s || ls.some((l) => !l.p)) { gone.add(it.id); return it; }
    const next = swlinkItems({ key: it.swlink.sw, at: s }, ls.map((l) => ({ key: l.key, at: l.p! })), h).item;
    if (next.pts.length === it.pts.length && next.pts.every((p, i) => Math.abs(p[0] - it.pts[i][0]) < 1e-6 && Math.abs(p[1] - it.pts[i][1]) < 1e-6)) return it;
    moved += 1;
    return { ...it, pts: next.pts, swlink: next.swlink };
  });
  return { items: out, moved, gone };
}
