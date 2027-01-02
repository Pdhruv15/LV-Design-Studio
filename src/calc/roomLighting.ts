import { buildingInfoOf, roomTypesOf } from './building';
import { estimateUf, lumenProblem, tooManyLuminaires, UF_MIN_K } from './lighting';
import { catalog, type CatalogLuminaire } from '../database/catalog';
import { polygonArea } from '../model/cadBoundary';
import { inside } from '../model/cadMeasure';
import type { BuildingRoom, Project } from '../types';

/** Lighting of one room on the plan by the lumen method (CIBSE / IES average illuminance), for any room outline the
 * engineer has picked (rectangles, L-shapes, angled walls): the luminaire count, their positions on a grid inside the
 * outline, and the checks. The average only — uniformity and glare need a point-by-point study (DIALux / Relux). */

type Pt = [number, number];

/** Typical LED luminaires for a first layout (the start of Luminaires.xlsx); the manufacturer's data replaces them. */
export const LUMINAIRES: CatalogLuminaire[] = [
  { id: 'dl10', label: 'Downlight 10 W · 1000 lm', lumens: 1000, watts: 10, shrMax: 1.5 },
  { id: 'dl18', label: 'Downlight 18 W · 1800 lm', lumens: 1800, watts: 18, shrMax: 1.5 },
  { id: 'pnl36', label: 'Panel 600 × 600 36 W · 3600 lm', lumens: 3600, watts: 36, shrMax: 1.4 }
];

/** The luminaires Light room offers: Luminaires.xlsx, else the typical list. */
export const luminairesOf = (): CatalogLuminaire[] => (catalog().luminaires.length ? catalog().luminaires : LUMINAIRES);

export interface RoomLightingInput {
  ceilingM: number; workPlaneM: number; suspensionM: number;
  targetLux: number; lumens: number; watts: number; mf: number;
  /** Reflectance key from REFLECTANCES, used when uf is not given. */
  reflectance: string;
  /** Manufacturer UF; leave undefined to estimate from the reflectance table. */
  uf?: number;
  /** The luminaire's largest spacing-to-height ratio from its data sheet; spacing beyond it is flagged. */
  shrMax?: number;
  /** Lighting power density limit (W/m²), e.g. ASHRAE 90.1; flagged when exceeded. */
  lpdMax?: number;
  /** Optional preview guard. The lumen result still reports the full requirement, but never allocates more points. */
  maxPoints?: number;
}

export interface RoomLightingResult {
  invalid?: string;
  areaM2: number; perimeterM: number; hmM: number; k: number; uf: number; ufEstimated: boolean;
  required: number; count: number; points: Pt[];
  spacingXM: number; spacingYM: number; shr: number;
  achievedLux: number; totalW: number; wPerM2: number;
  /** `maxPoints` was too few for the lights needed, or for an even layout of them. */
  limited?: boolean;
  warnings: string[];
}

const perimeter = (o: Pt[]) => o.reduce((s, q, i) => s + Math.hypot(o[(i + 1) % o.length][0] - q[0], o[(i + 1) % o.length][1] - q[1]), 0);
const r2 = (v: number) => Math.round(v * 100) / 100;

/** Room index K = 2A ÷ (Hm·P), the general form of L·W ÷ (Hm·(L + W)) for any outline. */
export const roomIndexOf = (areaM2: number, perimeterM: number, hmM: number) => (2 * areaM2) / (hmM * perimeterM);

/** Closest a light may be to a wall, so that its position stays inside the room once rounded to a centimetre. */
const WALL_GAP_M = 0.0137;
/** Whether a point is inside the outline and clear of its walls. */
function clearOfWalls(at: Pt, outline: Pt[]): boolean {
  return inside(at, outline) && outline.every((a, i) => {
    const b = outline[(i + 1) % outline.length], dx = b[0] - a[0], dy = b[1] - a[1], len2 = dx * dx + dy * dy;
    const t = len2 ? Math.max(0, Math.min(1, ((at[0] - a[0]) * dx + (at[1] - a[1]) * dy) / len2)) : 0;
    return Math.hypot(at[0] - a[0] - t * dx, at[1] - a[1] - t * dy) >= WALL_GAP_M;
  });
}

interface Grid { points: Pt[]; spacingXM: number; spacingYM: number }
/** Above this many luminaires the first grid found is kept: it is then within a few per cent of the number needed. */
const SEARCH_MAX = 500;

/** At least n points inside the outline, each in the middle of a cell of a grid over the outline's extents, so a
 * rectangle gets half a spacing to the walls; points outside an L-shape are left out.
 * A first grid is found by shrinking square cells in 2 % steps until n fit. Every other grid with n points or more,
 * but no more than that one, is then compared: first those with a spacing within `maxSpacingM` (else the closest
 * spacing), then the best balance of few extra points and even spacing, as in the quick calculator.
 * `limit`: a grid of at most this many points is taken where there is one. */
export function gridInOutline(outline: Pt[], n: number, maxSpacingM = Infinity, limit = Infinity): Grid {
  const xs = outline.map((q) => q[0]), ys = outline.map((q) => q[1]);
  const [x0, x1, y0, y1] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)];
  const w = x1 - x0, h = y1 - y0, area = Math.abs(polygonArea(outline));
  if (!(n > 0) || !Number.isFinite(n) || !(area > 0) || !Number.isFinite(area)) return { points: [], spacingXM: w, spacingYM: h };
  const gridOf = (nx: number, ny: number): Grid => {
    const points: Pt[] = [];
    for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) {
      const at: Pt = [x0 + ((i + 0.5) * w) / nx, y0 + ((j + 0.5) * h) / ny];
      if (clearOfWalls(at, outline)) points.push([r2(at[0]), r2(at[1])]);
    }
    return { points, spacingXM: w / nx, spacingYM: h / ny };
  };
  let first: Grid = { points: [], spacingXM: w, spacingYM: h };
  for (let step = 0, s = Math.sqrt(area / n); step < 400; step++, s *= 0.98) {
    first = gridOf(Math.max(1, Math.round(w / s)), Math.max(1, Math.round(h / s)));
    if (first.points.length >= n) break;
  }
  const most = first.points.length;
  let best = first;
  if (most >= n && most > 1 && n <= SEARCH_MAX) {
    const wide = (g: Omit<Grid, 'points'>) => Math.max(0, Math.max(g.spacingXM, g.spacingYM) - maxSpacingM * (1 + 1e-9));
    const uneven = (g: Omit<Grid, 'points'>) => Math.abs(Math.log(g.spacingXM / g.spacingYM));
    const score = (g: Grid) => uneven(g) + (1.5 * (g.points.length - n)) / n;
    const better = (a: Grid, b: Grid) => {
      const over = Number(a.points.length > limit) - Number(b.points.length > limit);
      if (over) return over < 0;
      const gap = wide(a) - wide(b);
      return Math.abs(gap) > 1e-9 ? gap < 0 : score(a) < score(b) - 1e-9;
    };
    // The cells of a grid with n to `most` points inside: about the same share of the extents as the room fills.
    const cells = (w * h) / area, few = Math.floor((n * cells) / 2), many = Math.ceil(most * cells * 1.5) + 1;
    // Cells up to six times longer than wide, or further where the room itself is that narrow.
    const even = Math.sqrt((n * cells * h) / w), rows = Math.ceil(6 * even) + 1;
    for (let ny = 1; ny <= rows && ny <= many; ny++) {
      for (let nx = Math.max(1, Math.floor(few / ny)); nx * ny <= many; nx++) {
        const long = w / nx / (h / ny);
        if (nx > 1 && ny > 1 && (long > 6 || long < 1 / 6)) continue;
        // Its spacing alone can already rule a grid out, before its points are worked out.
        const size = { spacingXM: w / nx, spacingYM: h / ny }, gap = wide(size) - wide(best);
        if (best.points.length <= limit && (gap > 1e-9 || (gap > -1e-9 && uneven(size) >= score(best)))) continue;
        const g = gridOf(nx, ny);
        if (g.points.length >= n && g.points.length <= most && better(g, best)) best = g;
      }
    }
  }
  return best.points.length ? best : { ...best, points: [[r2(xs.reduce((t, v) => t + v, 0) / xs.length), r2(ys.reduce((t, v) => t + v, 0) / ys.length)]] };
}

/** N = E·A ÷ (Φ·UF·MF), rounded up and laid out inside the outline (metres on the level's plan). */
export function roomLighting(outline: Pt[], x: RoomLightingInput): RoomLightingResult {
  const areaM2 = Math.abs(polygonArea(outline));
  const perimeterM = outline.length >= 3 ? perimeter(outline) : 0;
  const hmM = x.ceilingM - x.suspensionM - x.workPlaneM;
  const empty: RoomLightingResult = { areaM2, perimeterM, hmM, k: NaN, uf: NaN, ufEstimated: false, required: NaN, count: 0, points: [], spacingXM: NaN, spacingYM: NaN, shr: NaN, achievedLux: NaN, totalW: 0, wPerM2: 0, warnings: [] };
  if (outline.length < 3 || !(areaM2 > 0) || !Number.isFinite(areaM2)) return { ...empty, invalid: 'The room has no outline on the plan: pick or trace it first.' };
  const problem = lumenProblem(x);
  if (problem) return { ...empty, invalid: problem };
  const k = roomIndexOf(areaM2, perimeterM, hmM);
  const ufEstimated = x.uf === undefined;
  const uf = x.uf ?? estimateUf(k, x.reflectance);
  const required = (x.targetLux * areaM2) / (x.lumens * uf * x.mf);
  const many = tooManyLuminaires(required);
  if (many) return { ...empty, invalid: many };
  const wanted = Math.max(1, Math.ceil(required - 1e-9));
  const pointLimit = x.maxPoints === undefined ? wanted : Math.max(0, Math.floor(x.maxPoints));
  const short = wanted > pointLimit, capped = x.maxPoints === undefined ? Infinity : pointLimit;
  const grid = gridInOutline(outline, short ? pointLimit : wanted, x.shrMax ? x.shrMax * hmM : undefined, capped);
  const limited = short || grid.points.length > capped;
  const points = limited ? grid.points.slice(0, pointLimit) : grid.points;
  const { spacingXM, spacingYM } = grid;
  const count = points.length;
  const achievedLux = (count * x.lumens * uf * x.mf) / areaM2;
  const totalW = count * x.watts;
  const wPerM2 = totalW / areaM2;
  const shr = Math.max(spacingXM, spacingYM) / hmM;
  const warnings = [
    ...(short ? [`${wanted} luminaires are required, above the ${pointLimit} point preview limit; divide the room or complete the layout manually.`] : limited ? [`An even layout needs ${grid.points.length} luminaires, above the ${pointLimit} point preview maximum; divide the room or complete the layout manually.`] : []),
    ...(achievedLux < x.targetLux - 1e-9 ? [`${Math.round(achievedLux)} lx is below the ${x.targetLux} lx target: the outline leaves too few grid points; add luminaires by hand.`] : []),
    ...(x.shrMax && shr > x.shrMax + 1e-9 ? [`Spacing-to-height ratio ${shr.toFixed(2)} is above the luminaire's ${x.shrMax}: uniformity may be poor; use more, smaller luminaires.`] : []),
    ...(x.lpdMax && wPerM2 > x.lpdMax + 1e-9 ? [`${wPerM2.toFixed(1)} W/m² is above the ${x.lpdMax} W/m² limit of the room type.`] : []),
    ...(ufEstimated ? [`UF estimated for a typical direct LED luminaire; use the manufacturer's UF table for submission.${k < UF_MIN_K - 1e-9 ? ` Room index ${k.toFixed(2)} is below ${UF_MIN_K}, the lowest the estimate covers: the real UF, and so the lux, will be lower.` : ''}`] : [])
  ];
  return { areaM2, perimeterM, hmM, k, uf, ufEstimated, required, count, points, spacingXM, spacingYM, shr, achievedLux, totalW, wPerM2, ...(limited ? { limited } : {}), warnings };
}

/** Starting values for a room, for the engineer to change: target lux and LPD limit from its room type, ceiling
 * 0.6 m below the floor-to-floor height (2.4–3.5 m), 0.85 m working plane (0 for circulation, stores and car parks). */
export function roomLightingDefaults(p: Project, room: BuildingRoom): Pick<RoomLightingInput, 'ceilingM' | 'workPlaneM' | 'suspensionM' | 'targetLux' | 'mf' | 'reflectance' | 'lpdMax'> {
  const info = buildingInfoOf(p);
  const type = roomTypesOf(info).find((t) => t.id === room.type);
  const level = info.buildings.find((b) => b.id === room.buildingId)?.levels.find((l) => l.id === room.levelId);
  const ceilingM = level ? Math.min(3.5, Math.max(2.4, r2(level.heightM - 0.6))) : 2.8;
  const floorTask = /^(lobby|parking|store|plant)$/.test(room.type);
  return { ceilingM, workPlaneM: floorTask ? 0 : 0.85, suspensionM: 0, targetLux: type?.lux ?? 300, mf: 0.8, reflectance: '533', ...(type?.lpdMax ? { lpdMax: type.lpdMax } : {}) };
}
