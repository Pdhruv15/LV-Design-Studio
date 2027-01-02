import { polygonArea } from '../model/cadBoundary';
import { inside } from '../model/cadMeasure';

/** Emergency escape lighting on the plan, after BS 5266-1:2016 and EN 1838:2013. The engineer draws the escape route
 * (a polyline along the corridor centre line, from the far end to the exit) and marks the points of emphasis; the app
 * puts a fitting at each exit, change of direction and point of emphasis, fills the gaps up to the fitting's spacing,
 * lays out open (anti-panic) areas, places exit signs and checks their viewing distance. Spacings come from the
 * manufacturer's spacing table for the mounting height — the defaults are only typical. 2D plan geometry, metres. */

type Pt = [number, number];

/** Points of emphasis (EN 1838 §4.1): a fitting within 2 m horizontally of each. */
export type EmphasisKind = 'exit' | 'final-exit' | 'stair' | 'level-change' | 'intersection' | 'call-point' | 'fire-equipment' | 'first-aid' | 'sign';
export const EMPHASIS_LABEL: Record<EmphasisKind, string> = {
  exit: 'Exit door', 'final-exit': 'Final exit (outside)', stair: 'Stair (each flight)', 'level-change': 'Change of floor level', intersection: 'Corridor intersection',
  'call-point': 'Fire alarm call point', 'fire-equipment': 'Fire-fighting equipment', 'first-aid': 'First aid point', sign: 'Safety sign'
};
/** Within this distance of the route a point of emphasis is lit from the route; further away it gets its own fitting. */
export const EMPHASIS_REACH_M = 2;

export interface EmergencyFittingData {
  /** Largest distance between two fittings on an escape route (1 lx on the centre line) — spacing table. */
  routeSpacingM: number;
  /** Largest distance from the last fitting to the end wall of a route. */
  routeEndM: number;
  /** Open area (0.5 lx): largest distance between fittings, and from a fitting to a wall. */
  openSpacingM: number;
  openWallM: number;
  watts: number;
}
/** Typical 3 W LED self-contained fitting at 2.5–3 m: replace with the manufacturer's spacing table. */
export const TYPICAL_FITTING: EmergencyFittingData = { routeSpacingM: 12, routeEndM: 4, openSpacingM: 9, openWallM: 3.5, watts: 3 };

export type FittingWhy = 'end' | 'direction' | 'emphasis' | 'spacing' | 'open-area';
export interface EmergencyFitting { at: Pt; why: FittingWhy; note?: string }
export interface ExitSign { at: Pt; kind: 'exit' | 'direction' }

const r2 = (v: number) => Math.round(v * 100) / 100;
const dist = (a: Pt, b: Pt) => Math.hypot(b[0] - a[0], b[1] - a[1]);
const lerp = (a: Pt, b: Pt, t: number): Pt => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
const real = (p: Pt) => Number.isFinite(p[0]) && Number.isFinite(p[1]);
const round = (p: Pt): Pt => [r2(p[0]), r2(p[1])];

/** Where a point lies along a polyline: the distance along it (chainage), the nearest point and how far off it is. */
export function project(route: Pt[], p: Pt): { s: number; at: Pt; off: number } {
  let best = { s: 0, at: route[0], off: dist(route[0], p) }, s0 = 0;
  for (let i = 0; i + 1 < route.length; i++) {
    const a = route[i], b = route[i + 1], len = dist(a, b);
    const t = len ? Math.max(0, Math.min(1, ((p[0] - a[0]) * (b[0] - a[0]) + (p[1] - a[1]) * (b[1] - a[1])) / (len * len))) : 0;
    const at = lerp(a, b, t), off = dist(at, p);
    if (off < best.off - 1e-9) best = { s: s0 + t * len, at, off };
    s0 += len;
  }
  return best;
}

/** The point at a chainage along the polyline. */
export function pointAt(route: Pt[], s: number): Pt {
  let s0 = 0;
  for (let i = 0; i + 1 < route.length; i++) {
    const len = dist(route[i], route[i + 1]);
    if (s <= s0 + len + 1e-9) return lerp(route[i], route[i + 1], len ? (s - s0) / len : 0);
    s0 += len;
  }
  return route[route.length - 1];
}

/** A change of direction: the route turns by more than this (smaller bends are one straight run). */
const TURN_DEG = 30;
/** Bends the same way this close together are one corner: a rounded or cut corner drawn with several points. */
const CORNER_M = 2;
/** Points closer together than this are one point clicked twice. */
const SAME_POINT_M = 0.05;
/** Turn at b in degrees, positive to the left, −180 to 180. */
const turnDeg = (a: Pt, b: Pt, c: Pt) => {
  const u = Math.atan2(b[1] - a[1], b[0] - a[0]), v = Math.atan2(c[1] - b[1], c[0] - b[0]);
  return (((v - u + 3 * Math.PI) % (2 * Math.PI)) - Math.PI) * (180 / Math.PI);
};

/** Where a route changes direction: the point and its chainage. Each bend over `TURN_DEG`, and each group of smaller
 * bends the same way that together turn by more than that within `CORNER_M` (at the bend nearest the group's middle). */
function changesOfDirection(route: Pt[]): { at: Pt; s: number }[] {
  const v: { at: Pt; s: number }[] = [{ at: route[0], s: 0 }];
  let s = 0;
  for (let i = 1; i < route.length; i++) {
    s += dist(route[i - 1], route[i]);
    if (dist(v[v.length - 1].at, route[i]) > SAME_POINT_M) v.push({ at: route[i], s });
  }
  const bends = v.slice(1, -1).map((q, i) => ({ ...q, deg: turnDeg(v[i].at, q.at, v[i + 2].at) }));
  const out: { at: Pt; s: number }[] = [];
  for (let i = 0; i < bends.length;) {
    if (Math.abs(bends[i].deg) > TURN_DEG) { out.push(bends[i++]); continue; }
    let j = i + 1;
    while (j < bends.length && Math.abs(bends[j].deg) <= TURN_DEG && bends[j].deg * bends[i].deg > 0 && bends[j].s - bends[j - 1].s <= CORNER_M) j++;
    const group = bends.slice(i, j);
    const corner = group.some((x) => Math.abs(group.filter((y) => y.s >= x.s && y.s - x.s <= CORNER_M).reduce((t, y) => t + y.deg, 0)) > TURN_DEG);
    if (corner) { const mid = (group[0].s + group[group.length - 1].s) / 2; out.push(group.reduce((a, b) => (Math.abs(b.s - mid) < Math.abs(a.s - mid) ? b : a))); }
    i = j;
  }
  return out;
}

export interface EscapeRouteResult {
  invalid?: string;
  lengthM: number;
  fittings: EmergencyFitting[];
  signs: ExitSign[];
  maxGapM: number; // largest distance between fittings along the route
  warnings: string[];
}

/** Fittings along one escape route. Its first and last points are its ends (the far end and the exit); the end
 * fitting sits within `routeEndM` of the far end and within 2 m of the exit door, itself a point of emphasis. Points of emphasis within 2 m of the route are lit from it (a fitting at
 * their nearest point on the route); those further away get a fitting of their own, noted. Gaps longer than
 * `routeSpacingM` are split evenly. Exit signs go at the exit door and at each change of direction, and the distance
 * from any point of the route to a sign is checked against the sign's viewing distance. */
export function escapeRoute(route: Pt[], fitting: EmergencyFittingData, emphasis: { at: Pt; kind: EmphasisKind }[] = [], signViewM = 30): EscapeRouteResult {
  const lengthM = route.slice(1).reduce((t, q, i) => t + dist(route[i], q), 0);
  if (route.length < 2 || !route.every(real) || lengthM <= 0) return { invalid: 'Draw the escape route: at least two points, from the far end to the exit.', lengthM: 0, fittings: [], signs: [], maxGapM: 0, warnings: [] };
  // A spacing that would need thousands of fittings is a value still being typed, or a mistake.
  if (!(fitting.routeSpacingM > 0) || !(fitting.routeEndM >= 0) || !Number.isFinite(fitting.routeSpacingM + fitting.routeEndM) || lengthM / fitting.routeSpacingM > 5000) return { invalid: 'Give the fitting\'s route spacing from its spacing table.', lengthM, fittings: [], signs: [], maxGapM: 0, warnings: [] };
  // `serves`: the point the fitting is for, which must stay within 2 m of whichever fitting serves it.
  const stops: { s: number; why: FittingWhy; note?: string; serves?: Pt }[] = [];
  const door = route[route.length - 1], exitM = Math.min(fitting.routeEndM, EMPHASIS_REACH_M);
  // A route so short that one fitting is near enough to both ends gets only that one.
  const one = lengthM <= fitting.routeEndM + exitM, exitS = one ? Math.max(lengthM / 2, lengthM - exitM) : lengthM - exitM;
  if (!one) stops.push({ s: fitting.routeEndM, why: 'end' });
  stops.push({ s: exitS, why: 'end', note: 'exit', serves: door });
  const turns = changesOfDirection(route);
  for (const t of turns) stops.push({ s: t.s, why: 'direction' });
  const own: EmergencyFitting[] = [];
  const placed = emphasis.filter((e) => real(e.at));
  for (const e of placed) {
    const p = project(route, e.at);
    if (p.off <= EMPHASIS_REACH_M) stops.push({ s: p.s, why: 'emphasis', note: EMPHASIS_LABEL[e.kind], serves: e.at });
    else own.push({ at: round(e.at), why: 'emphasis', note: `${EMPHASIS_LABEL[e.kind]} — ${p.off.toFixed(1)} m from the route: own fitting` });
  }
  // One fitting serves points within 0.5 m of it along the route, while each is within 2 m of it; the first reason is kept.
  stops.sort((a, b) => a.s - b.s);
  const merged: typeof stops = [];
  for (const x of stops) {
    const last = merged[merged.length - 1];
    if (!last || x.s - last.s > 0.5 || (x.serves && dist(x.serves, pointAt(route, last.s)) > EMPHASIS_REACH_M + 0.011)) merged.push(x);
  }
  const all = [...merged];
  for (let i = 0; i + 1 < merged.length; i++) {
    const gap = merged[i + 1].s - merged[i].s, n = Math.ceil(gap / fitting.routeSpacingM - 1e-9);
    for (let k = 1; k < n; k++) all.push({ s: merged[i].s + (gap * k) / n, why: 'spacing' });
  }
  all.sort((a, b) => a.s - b.s);
  const maxGapM = all.slice(1).reduce((m, x, i) => Math.max(m, x.s - all[i].s), 0);
  const fittings: EmergencyFitting[] = [...all.map((x) => ({ at: round(pointAt(route, x.s)), why: x.why, ...(x.note ? { note: x.note } : {}) })), ...own];
  const signs: ExitSign[] = [{ at: round(door), kind: 'exit' }, ...turns.map((t) => ({ at: round(t.at), kind: 'direction' as const }))];
  // From any point the nearest sign: the far end to the first sign, and half of each gap between signs.
  const signS = [...turns.map((t) => t.s), lengthM];
  const worst = Math.max(signS[0], ...signS.slice(1).map((s, i) => (s - signS[i]) / 2), lengthM - signS[signS.length - 1]);
  const warnings = [
    ...(!(signViewM > 0) || !Number.isFinite(signViewM) ? ['Give the exit sign height: its viewing distance is not checked.'] : worst > signViewM + 1e-9 ? [`A point on the route is ${worst.toFixed(1)} m from the nearest exit sign, more than its ${signViewM} m viewing distance: add a direction sign or use a larger sign.`] : []),
    ...(own.length ? [`${own.length} point${own.length === 1 ? ' is' : 's are'} more than ${EMPHASIS_REACH_M} m from the route and get${own.length === 1 ? 's its' : ' their'} own fitting.`] : []),
    // A fitting further off the route does not light it, so only those on the route count.
    ...(all.length === 1 ? ['Only one fitting lights this route: if it fails the route is dark. Add a second fitting.'] : [])
  ];
  return { lengthM, fittings, signs, maxGapM, warnings };
}

/** BS 5266-1: open (anti-panic) area lighting for rooms over 60 m², or smaller ones an escape route passes through. */
export const OPEN_AREA_M2 = 60;
export const needsOpenArea = (areaM2: number, onRoute = false) => onRoute || areaM2 > OPEN_AREA_M2;

/** Whether the straight line between two points inside the outline stays inside it (crosses no wall). */
function sees(a: Pt, b: Pt, outline: Pt[]): boolean {
  const side = (p: Pt, q: Pt, r: Pt) => (q[0] - p[0]) * (r[1] - p[1]) - (q[1] - p[1]) * (r[0] - p[0]);
  return inside(lerp(a, b, 0.5), outline) && outline.every((p, i) => {
    const q = outline[(i + 1) % outline.length];
    if (Math.max(p[0], q[0]) < Math.min(a[0], b[0]) || Math.min(p[0], q[0]) > Math.max(a[0], b[0]) || Math.max(p[1], q[1]) < Math.min(a[1], b[1]) || Math.min(p[1], q[1]) > Math.max(a[1], b[1])) return true;
    return !(side(a, b, p) * side(a, b, q) < 0 && side(p, q, a) * side(p, q, b) < 0);
  });
}

/** An outline without inward corners: every point sees every other, so no line of sight needs checking. */
function convex(outline: Pt[]): boolean {
  const turn = outline.map((q, i) => { const b = outline[(i + 1) % outline.length], c = outline[(i + 2) % outline.length]; return (b[0] - q[0]) * (c[1] - b[1]) - (b[1] - q[1]) * (c[0] - b[0]); });
  return turn.every((v) => v >= -1e-9) || turn.every((v) => v <= 1e-9);
}

/** A small piece of the floor: its middle and half its size each way. */
interface Tile { at: Pt; hx: number; hy: number }

/** The floor in tiles no larger than `step`, cut at the corners of the outline so that they end at the walls
 * (corners closer together than a tile, as on a curved wall, share a cut). */
function floorTiles(outline: Pt[], step: number): Tile[] {
  const cuts = (axis: 0 | 1) => {
    const all = outline.map((q) => q[axis]).sort((a, b) => a - b), end = all[all.length - 1];
    const v = all.reduce<number[]>((t, x) => (!t.length || (x - t[t.length - 1] >= step && end - x >= step) ? [...t, x] : t), []).concat(end), out: { mid: number; half: number }[] = [];
    for (let i = 0; i + 1 < v.length; i++) {
      const n = Math.max(1, Math.ceil((v[i + 1] - v[i]) / step - 1e-9)), half = (v[i + 1] - v[i]) / n / 2;
      for (let k = 0; k < n; k++) out.push({ mid: v[i] + (2 * k + 1) * half, half });
    }
    return out;
  };
  const xs = cuts(0), tiles: Tile[] = [];
  for (const y of cuts(1)) for (const x of xs) if (inside([x.mid, y.mid], outline)) tiles.push({ at: [x.mid, y.mid], hx: x.half, hy: y.half });
  return tiles;
}

/** The fittings of an open area, with more added until each tile is within half a cell, both ways, of a fitting that
 * can see it. Tries filling the gaps of the grid and starting afresh from each corner, and keeps the fewest fittings. */
function coverFloor(outline: Pt[], cell: number, grid: Pt[], tiles: Tile[]): Pt[] {
  const reach = cell / 2 + 0.011, open = convex(outline); // positions are rounded to 1 cm
  const covers = (f: Pt, t: Tile) => Math.abs(f[0] - t.at[0]) + t.hx <= reach && Math.abs(f[1] - t.at[1]) + t.hy <= reach && (open || sees(f, t.at, outline));
  const fill = (start: Pt[], sx: number, sy: number): Pt[] => {
    const placed = [...start];
    let dark = tiles.filter((t) => !placed.some((f) => covers(f, t))).sort((a, b) => sx * (a.at[0] - b.at[0]) || sy * (a.at[1] - b.at[1]));
    while (dark.length) {
      const t = dark[0], near = dark.filter((q) => Math.abs(q.at[0] - t.at[0]) <= cell && Math.abs(q.at[1] - t.at[1]) <= cell);
      // Places to try: the furthest that still reach this tile, and steps back from there.
      const tries = (mid: number, half: number) => [mid, ...Array.from({ length: 9 }, (_, k) => mid + (cell / 2 - half) * (1 - k / 4))];
      let best: { at: Pt; n: number } = { at: t.at, n: near.filter((q) => covers(t.at, q)).length };
      for (const x of tries(t.at[0], t.hx)) for (const y of tries(t.at[1], t.hy)) {
        const at: Pt = [x, y];
        if (!inside(at, outline) || !covers(at, t)) continue;
        const n = near.filter((q) => covers(at, q)).length;
        if (n > best.n) best = { at, n };
      }
      placed.push(best.at);
      dark = dark.filter((q) => q !== t && !covers(best.at, q));
    }
    return placed;
  };
  const kept = fill(grid, 1, 1);
  if (kept.length === grid.length) return grid;
  const best = [[1, 1], [1, -1], [-1, 1], [-1, -1]].map(([sx, sy]) => fill([], sx, sy)).reduce((a, b) => (b.length < a.length ? b : a), kept);
  // Leave out a fitting the others make needless, and move the rest to the middle of the floor only they cover.
  const out = [...best];
  for (let i = out.length - 1; i >= 0; i--) {
    const own = tiles.filter((t) => covers(out[i], t) && !out.some((f, j) => j !== i && covers(f, t)));
    if (!own.length) { out.splice(i, 1); continue; }
    const mid = (axis: 0 | 1, h: 'hx' | 'hy') => (Math.min(...own.map((t) => t.at[axis] - t[h])) + Math.max(...own.map((t) => t.at[axis] + t[h]))) / 2;
    const at: Pt = round([mid(0, 'hx'), mid(1, 'hy')]);
    if (inside(at, outline) && own.every((t) => covers(at, t))) out[i] = at;
  }
  return out.sort((a, b) => a[1] - b[1] || a[0] - b[0]);
}

/** Open area: a grid of fittings over the outline's extents with cells no larger than the spacing (or twice the wall
 * distance), each fitting in the middle of its cell so no wall is further than the wall distance. In an outline that
 * is not a rectangle the points outside it are left out, and fittings are added where the floor is then not covered. */
export function openArea(outline: Pt[], fitting: EmergencyFittingData): { fittings: EmergencyFitting[]; spacingXM: number; spacingYM: number; areaM2: number; invalid?: string } {
  const areaM2 = Math.abs(polygonArea(outline));
  if (outline.length < 3 || !outline.every(real) || areaM2 <= 0) return { fittings: [], spacingXM: 0, spacingYM: 0, areaM2, invalid: 'The room has no outline on the plan: pick or trace it first.' };
  const cell = Math.min(fitting.openSpacingM, 2 * fitting.openWallM);
  if (!(cell > 0) || !Number.isFinite(fitting.openSpacingM + fitting.openWallM)) return { fittings: [], spacingXM: 0, spacingYM: 0, areaM2, invalid: 'Give the fitting\'s open-area spacing from its spacing table.' };
  const xs = outline.map((q) => q[0]), ys = outline.map((q) => q[1]);
  const [x0, x1, y0, y1] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)];
  const nx = Math.max(1, Math.ceil((x1 - x0) / cell - 1e-9)), ny = Math.max(1, Math.ceil((y1 - y0) / cell - 1e-9));
  const grid: Pt[] = [];
  for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) {
    const at: Pt = [x0 + ((i + 0.5) * (x1 - x0)) / nx, y0 + ((j + 0.5) * (y1 - y0)) / ny];
    if (inside(at, outline)) grid.push(round(at));
  }
  const step = Math.max(0.25, Math.sqrt(areaM2) / (outline.length > 24 ? 40 : 80)); // coarser for a curved outline
  // A spacing this small for the room is a value still being typed, or a mistake.
  if (step > cell / 4) return { fittings: [], spacingXM: 0, spacingYM: 0, areaM2, invalid: `The open-area spacing is too small for a room of ${Math.round(areaM2)} m²: check the spacing table values.` };
  // In a rectangle the grid covers the floor by itself: each cell is no larger than one fitting covers.
  const rectangle = Math.abs((x1 - x0) * (y1 - y0) - areaM2) <= 1e-6 * areaM2;
  const fittings = (rectangle ? grid : coverFloor(outline, cell, grid, floorTiles(outline, step))).map((at) => ({ at: round(at), why: 'open-area' as const }));
  return { fittings, spacingXM: (x1 - x0) / nx, spacingYM: (y1 - y0) / ny, areaM2 };
}

/** Viewing distance of an exit sign (EN 1838 §4.1, ISO 3864-1): d = z × h, z = 200 internally lit, 100 externally lit. */
export const signViewingM = (heightMm: number, internallyLit = true) => ((internallyLit ? 200 : 100) * heightMm) / 1000;

/** BS 5266-1 duration: 3 h where people sleep, where the building is reoccupied after an evacuation, and for most
 * premises in practice; 1 h only where evacuation is immediate and the building is not reoccupied until recharged. */
export const durationH = (sleeping: boolean, immediateEvacuation = false): 1 | 3 => (sleeping || !immediateEvacuation ? 3 : 1);

export interface EmergencyLayout {
  fittings: EmergencyFitting[];
  signs: ExitSign[];
  lengthM: number; // all routes
  maxGapM: number;
  warnings: string[];
}

/** Fittings or signs of two routes this close together are one. */
const SHARED_M = 0.5;
/** Whether a fitting already placed can stand in for the k-th fitting of a route: close to it, and the route's spacing,
 * its two ends and its points of emphasis are still met from there. */
function servesAs(g: EmergencyFitting, k: number, all: EmergencyFitting[], route: Pt[], emphasis: { at: Pt }[], fitting: EmergencyFittingData): boolean {
  const f = all[k], slack = 0.011; // positions are rounded to 1 cm
  if (dist(g.at, f.at) > SHARED_M) return false;
  if (dist(g.at, f.at) <= slack) return true;
  const within = (p: Pt, m: number) => dist(g.at, p) <= m + slack;
  return (k > 0 ? within(all[k - 1].at, fitting.routeSpacingM) : within(route[0], fitting.routeEndM))
    && (k + 1 < all.length ? within(all[k + 1].at, fitting.routeSpacingM) : within(route[route.length - 1], EMPHASIS_REACH_M))
    && emphasis.every((e) => dist(f.at, e.at) > EMPHASIS_REACH_M + slack || within(e.at, EMPHASIS_REACH_M));
}

/** A level's emergency lighting: every escape route (each point of emphasis goes to the route nearest to it, or gets
 * its own fitting when no route is within 2 m), and the open areas. Where routes share a stretch or an exit, a fitting
 * or sign already there is not placed again. */
export function emergencyLayout(routes: Pt[][], emphasis: { at: Pt; kind: EmphasisKind }[], open: { name: string; outline: Pt[] }[], fitting: EmergencyFittingData, signViewM = 30): EmergencyLayout {
  const out: EmergencyLayout = { fittings: [], signs: [], lengthM: 0, maxGapM: 0, warnings: [] };
  const drawn = routes.filter((r) => r.length >= 2);
  const mine = drawn.map(() => [] as { at: Pt; kind: EmphasisKind }[]);
  let far = 0;
  const lost = emphasis.filter((e) => !real(e.at)).length;
  for (const e of emphasis.filter((x) => real(x.at))) {
    const near = drawn.map((r, i) => ({ i, off: project(r, e.at).off })).sort((a, b) => a.off - b.off)[0];
    if (near && near.off <= EMPHASIS_REACH_M) mine[near.i].push(e);
    else { out.fittings.push({ at: round(e.at), why: 'emphasis', note: `${EMPHASIS_LABEL[e.kind]} — no escape route within ${EMPHASIS_REACH_M} m: own fitting` }); far++; }
  }
  drawn.forEach((r, i) => {
    const x = escapeRoute(r, fitting, mine[i], signViewM);
    if (x.invalid) { out.warnings.push(`Route ${i + 1}: ${x.invalid}`); return; }
    const before = [...out.fittings];
    x.fittings.forEach((f, k) => { if (!before.some((g) => servesAs(g, k, x.fittings, r, mine[i], fitting))) out.fittings.push(f); });
    for (const g of x.signs) if (!out.signs.some((h) => h.kind === g.kind && dist(h.at, g.at) <= SHARED_M)) out.signs.push(g);
    out.lengthM += x.lengthM; out.maxGapM = Math.max(out.maxGapM, x.maxGapM);
    out.warnings.push(...x.warnings.map((w) => (drawn.length > 1 ? `Route ${i + 1}: ${w}` : w)));
  });
  if (lost) out.warnings.push(`${lost} point${lost === 1 ? '' : 's'} of emphasis ${lost === 1 ? 'has' : 'have'} no position on the plan: mark ${lost === 1 ? 'it' : 'them'} again.`);
  if (far) out.warnings.push(`${far} point${far === 1 ? ' has' : 's have'} no escape route within ${EMPHASIS_REACH_M} m and get${far === 1 ? 's its' : ' their'} own fitting.`);
  for (const o of open) {
    const x = openArea(o.outline, fitting);
    if (x.invalid) out.warnings.push(`${o.name}: ${x.invalid}`); else out.fittings.push(...x.fittings.map((f) => ({ ...f, note: o.name })));
  }
  return out;
}
