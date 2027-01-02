import { describe, expect, it } from 'vitest';
import {
  REFLECTANCES,
  estimateUf,
  gridLayout,
  lumenMethod,
  type LuxInput
} from './lighting';
import {
  gridInOutline,
  roomLighting,
  type RoomLightingInput
} from './roomLighting';
import {
  durationH,
  emergencyLayout,
  escapeRoute,
  openArea,
  signViewingM,
  type EmergencyFittingData,
  type EmphasisKind
} from './emergencyLighting';
import { placeRoomLights } from '../model/roomLights';
import { placeEmergency } from '../model/emergencyPlace';
import { luminaireSchedule } from '../model/luminaireSchedule';
import { planRoomLights } from '../model/roomScope';
import { pointMax } from '../model/circuitRoom';
import {
  placeLvPoint,
  removeLvPoint,
  type LvPoint,
  type PointLuminaire
} from '../model/cadDevices';
import type { LevelRef } from '../model/levels';
import type {
  Board,
  BuildingInfo,
  BuildingRoom,
  Feeder,
  Project
} from '../types';

type Pt = [number, number];

const CASES = 500;
const MIN_CHECKED = 200;
const OPEN_CASES = 100;
const OPEN_MIN_CHECKED = 60;
const REL_TOL = 1e-9;
const POS_TOL = 0.011;

const REFLECTANCE_ORDER = ['000', '311', '512', '533', '733', '753'] as const;
const K_KNOTS = [0.6, 0.8, 1, 1.25, 1.5, 2, 2.5, 3, 4, 5] as const;
const EMPHASIS_KINDS: readonly EmphasisKind[] = [
  'exit',
  'final-exit',
  'stair',
  'level-change',
  'intersection',
  'call-point',
  'fire-equipment',
  'first-aid',
  'sign'
];

// Seeded PRNG (mulberry32).
function makeRng(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const randRange = (rng: () => number, min: number, max: number): number => min + rng() * (max - min);
const randInt = (rng: () => number, min: number, max: number): number => min + Math.floor(rng() * (max - min + 1));
const pick = <T,>(rng: () => number, items: readonly T[]): T => items[Math.floor(rng() * items.length)];
const round2 = (v: number): number => Math.round(v * 100) / 100;

function shuffle<T>(rng: () => number, items: readonly T[]): T[] {
  const out = [...items];
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
}

function isClose(actual: number, expected: number, relTol = REL_TOL, absTol = 1e-12): boolean {
  if (!Number.isFinite(actual) || !Number.isFinite(expected)) return false;
  return Math.abs(actual - expected) <= Math.max(absTol, relTol * Math.max(Math.abs(actual), Math.abs(expected)));
}

function assertClose(actual: number, expected: number, label: string, relTol = REL_TOL, absTol = 1e-12): void {
  if (!isClose(actual, expected, relTol, absTol)) {
    expect.fail(`${label}: expected ${expected}, got ${actual} (diff ${Math.abs(actual - expected)})`);
  }
}

// Independent 2D geometry helpers.
const ptDist = (a: Pt, b: Pt): number => Math.hypot(b[0] - a[0], b[1] - a[1]);

function indepPolygonArea(poly: readonly Pt[]): number {
  let sum = 0;
  for (let i = 0; i < poly.length; i++) {
    const a = poly[i];
    const b = poly[(i + 1) % poly.length];
    sum += a[0] * b[1] - b[0] * a[1];
  }
  return Math.abs(sum) / 2;
}

function indepPerimeter(poly: readonly Pt[]): number {
  let sum = 0;
  for (let i = 0; i < poly.length; i++) {
    sum += ptDist(poly[i], poly[(i + 1) % poly.length]);
  }
  return sum;
}

function pointOnSegment(p: Pt, a: Pt, b: Pt, eps = 1e-9): boolean {
  const cross = (p[0] - a[0]) * (b[1] - a[1]) - (p[1] - a[1]) * (b[0] - a[0]);
  if (Math.abs(cross) > eps * Math.max(1, ptDist(a, b))) return false;
  return (
    p[0] >= Math.min(a[0], b[0]) - eps &&
    p[0] <= Math.max(a[0], b[0]) + eps &&
    p[1] >= Math.min(a[1], b[1]) - eps &&
    p[1] <= Math.max(a[1], b[1]) + eps
  );
}

function indepInside(p: Pt, poly: readonly Pt[], includeBoundary = false): boolean {
  if (poly.length < 3) return false;
  if (includeBoundary) {
    for (let i = 0; i < poly.length; i++) {
      if (pointOnSegment(p, poly[i], poly[(i + 1) % poly.length])) return true;
    }
  }
  let insideFlag = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const xi = poly[i][0], yi = poly[i][1];
    const xj = poly[j][0], yj = poly[j][1];
    const intersects = yi > p[1] !== yj > p[1] && p[0] < ((xj - xi) * (p[1] - yi)) / (yj - yi) + xi;
    if (intersects) insideFlag = !insideFlag;
  }
  return insideFlag;
}

function cross2(a: Pt, b: Pt, c: Pt): number {
  return (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]);
}

function indepSees(a: Pt, b: Pt, poly: readonly Pt[]): boolean {
  for (const t of [0.25, 0.5, 0.75]) {
    const m: Pt = [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
    if (!indepInside(m, poly, true)) return false;
  }
  for (let i = 0; i < poly.length; i++) {
    const p = poly[i];
    const q = poly[(i + 1) % poly.length];
    if (
      Math.max(p[0], q[0]) < Math.min(a[0], b[0]) - 1e-9 ||
      Math.min(p[0], q[0]) > Math.max(a[0], b[0]) + 1e-9 ||
      Math.max(p[1], q[1]) < Math.min(a[1], b[1]) - 1e-9 ||
      Math.min(p[1], q[1]) > Math.max(a[1], b[1]) + 1e-9
    ) continue;
    const c1 = cross2(a, b, p);
    const c2 = cross2(a, b, q);
    const c3 = cross2(p, q, a);
    const c4 = cross2(p, q, b);
    if (c1 * c2 < -1e-12 && c3 * c4 < -1e-12) return false;
  }
  return true;
}

function indepPolylineLength(route: readonly Pt[]): number {
  let total = 0;
  for (let i = 1; i < route.length; i++) total += ptDist(route[i - 1], route[i]);
  return total;
}

function indepPointAt(route: readonly Pt[], s: number): Pt {
  let acc = 0;
  for (let i = 0; i + 1 < route.length; i++) {
    const len = ptDist(route[i], route[i + 1]);
    if (s <= acc + len + 1e-9) {
      const t = len > 0 ? Math.max(0, Math.min(1, (s - acc) / len)) : 0;
      return [route[i][0] + (route[i + 1][0] - route[i][0]) * t, route[i][1] + (route[i + 1][1] - route[i][1]) * t];
    }
    acc += len;
  }
  return route[route.length - 1];
}

function indepProjectAllMatches(route: readonly Pt[], p: Pt, tol: number): number[] {
  const matches: number[] = [];
  let acc = 0;
  for (let i = 0; i + 1 < route.length; i++) {
    const a = route[i];
    const b = route[i + 1];
    const len = ptDist(a, b);
    if (len > 0) {
      const t = Math.max(0, Math.min(1, ((p[0] - a[0]) * (b[0] - a[0]) + (p[1] - a[1]) * (b[1] - a[1])) / (len * len)));
      const q: Pt = [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
      if (ptDist(q, p) <= tol) matches.push(acc + t * len);
    } else if (ptDist(a, p) <= tol) {
      matches.push(acc);
    }
    acc += len;
  }
  return matches.sort((x, y) => x - y);
}

function indepTurnAngleDeg(a: Pt, b: Pt, c: Pt): number {
  const u = Math.atan2(b[1] - a[1], b[0] - a[0]);
  const v = Math.atan2(c[1] - b[1], c[0] - b[0]);
  return Math.abs((((v - u + 3 * Math.PI) % (2 * Math.PI)) - Math.PI) * (180 / Math.PI));
}

// Room outline generators.
function orientOutline(pts: Pt[], rng: () => number): Pt[] {
  const out = rng() < 0.5 ? pts : [...pts].reverse();
  const shift = randInt(rng, 0, out.length - 1);
  return [...out.slice(shift), ...out.slice(0, shift)];
}

function makeRectOutline(x0: number, y0: number, w: number, h: number): Pt[] {
  return [
    [x0, y0],
    [x0 + w, y0],
    [x0 + w, y0 + h],
    [x0, y0 + h]
  ];
}

function makeRandomRect(rng: () => number, allowCorridor = true): { outline: Pt[]; x0: number; y0: number; w: number; h: number; kind: string } {
  const x0 = round2(randRange(rng, -40, 40));
  const y0 = round2(randRange(rng, -40, 40));
  let w: number;
  let h: number;
  let kind: string;
  if (allowCorridor && rng() < 0.35) {
    const narrow = round2(randRange(rng, 1.2, 2.5));
    const long = round2(randRange(rng, 10, 60));
    if (rng() < 0.5) {
      w = long;
      h = narrow;
    } else {
      w = narrow;
      h = long;
    }
    kind = 'corridor';
  } else {
    w = round2(randRange(rng, 1, 40));
    h = round2(randRange(rng, 1, 30));
    kind = 'rect';
  }
  return { outline: orientOutline(makeRectOutline(x0, y0, w, h), rng), x0, y0, w, h, kind };
}

function makeLOutline(rng: () => number): Pt[] {
  const x0 = round2(randRange(rng, -30, 30));
  const y0 = round2(randRange(rng, -30, 30));
  const w1 = round2(randRange(rng, 2, 12));
  const w2 = round2(randRange(rng, 2, 12));
  const h1 = round2(randRange(rng, 2, 12));
  const h2 = round2(randRange(rng, 2, 12));
  const pts: Pt[] = [
    [x0, y0],
    [x0 + w1 + w2, y0],
    [x0 + w1 + w2, y0 + h1],
    [x0 + w1, y0 + h1],
    [x0 + w1, y0 + h1 + h2],
    [x0, y0 + h1 + h2]
  ];
  return orientOutline(pts, rng);
}

function makeTOutline(rng: () => number): Pt[] {
  const x0 = round2(randRange(rng, -30, 30));
  const y0 = round2(randRange(rng, -30, 30));
  const left = round2(randRange(rng, 2, 8));
  const stemW = round2(randRange(rng, 2, 8));
  const right = round2(randRange(rng, 2, 8));
  const stemH = round2(randRange(rng, 2, 10));
  const barH = round2(randRange(rng, 2, 8));
  const pts: Pt[] = [
    [x0 + left, y0],
    [x0 + left + stemW, y0],
    [x0 + left + stemW, y0 + stemH],
    [x0 + left + stemW + right, y0 + stemH],
    [x0 + left + stemW + right, y0 + stemH + barH],
    [x0, y0 + stemH + barH],
    [x0, y0 + stemH],
    [x0 + left, y0 + stemH]
  ];
  return orientOutline(pts, rng);
}

function makeUOutline(rng: () => number): Pt[] {
  const x0 = round2(randRange(rng, -30, 30));
  const y0 = round2(randRange(rng, -30, 30));
  const armL = round2(randRange(rng, 2, 7));
  const gap = round2(randRange(rng, 2, 8));
  const armR = round2(randRange(rng, 2, 7));
  const baseH = round2(randRange(rng, 2, 7));
  const armH = round2(randRange(rng, 2, 10));
  const pts: Pt[] = [
    [x0, y0],
    [x0 + armL + gap + armR, y0],
    [x0 + armL + gap + armR, y0 + baseH + armH],
    [x0 + armL + gap, y0 + baseH + armH],
    [x0 + armL + gap, y0 + baseH],
    [x0 + armL, y0 + baseH],
    [x0 + armL, y0 + baseH + armH],
    [x0, y0 + baseH + armH]
  ];
  return orientOutline(pts, rng);
}

function makeConvexAngledOutline(rng: () => number): Pt[] {
  const cx = round2(randRange(rng, -30, 30));
  const cy = round2(randRange(rng, -30, 30));
  const n = randInt(rng, 4, 7);
  const rx = round2(randRange(rng, 2, 14));
  const ry = round2(randRange(rng, 2, 12));
  const start = randRange(rng, 0, Math.PI * 2);
  const pts: Pt[] = [];
  for (let i = 0; i < n; i++) {
    const angle = start + (2 * Math.PI * i) / n + randRange(rng, -0.15, 0.15);
    pts.push([round2(cx + rx * Math.cos(angle)), round2(cy + ry * Math.sin(angle))]);
  }
  return orientOutline(pts, rng);
}

function makeRandomOutline(rng: () => number): { outline: Pt[]; kind: string; rect?: { x0: number; y0: number; w: number; h: number } } {
  const r = rng();
  if (r < 0.35) {
    const rec = makeRandomRect(rng, true);
    return { outline: rec.outline, kind: rec.kind, rect: { x0: rec.x0, y0: rec.y0, w: rec.w, h: rec.h } };
  }
  if (r < 0.52) return { outline: makeLOutline(rng), kind: 'L' };
  if (r < 0.68) return { outline: makeTOutline(rng), kind: 'T' };
  if (r < 0.84) return { outline: makeUOutline(rng), kind: 'U' };
  return { outline: makeConvexAngledOutline(rng), kind: 'convex' };
}

function makeRoomLightingInput(rng: () => number, opts?: { forceTypedUf?: boolean; forceNoUf?: boolean }): RoomLightingInput {
  const ceilingM = round2(randRange(rng, 2.3, 8));
  const workPlaneM = round2(randRange(rng, 0, 1));
  const suspensionM = round2(randRange(rng, 0, Math.min(1, ceilingM - workPlaneM - 0.25)));
  const targetLux = round2(randRange(rng, 50, 1000));
  const lumens = round2(randRange(rng, 300, 20000));
  const watts = round2(randRange(rng, 5, 200));
  const mf = round2(randRange(rng, 0.5, 1));
  const reflectance = pick(rng, REFLECTANCES).key;
  const useUf = opts?.forceTypedUf ? true : opts?.forceNoUf ? false : rng() < 0.5;
  const uf = useUf ? round2(randRange(rng, 0.2, 1)) : undefined;
  return { ceilingM, workPlaneM, suspensionM, targetLux, lumens, watts, mf, reflectance, ...(uf !== undefined ? { uf } : {}) };
}

function makeLuxInput(rng: () => number, opts?: { forceTypedUf?: boolean; forceNoUf?: boolean }): LuxInput {
  const isCorridor = rng() < 0.25;
  const lengthM = isCorridor ? round2(randRange(rng, 10, 60)) : round2(randRange(rng, 1, 40));
  const widthM = isCorridor ? round2(randRange(rng, 1.2, 2.5)) : round2(randRange(rng, 1, 30));
  return { lengthM, widthM, ...makeRoomLightingInput(rng, opts) };
}

// Minimal project builders for placement and schedule rules.
function makeFeeder(id: string, boardId: string, overrides: Partial<Feeder> = {}): Feeder {
  return {
    id,
    boardId,
    name: `Circuit ${id}`,
    loadKw: 0.5,
    demandFactor: 1,
    powerFactor: 0.9,
    lengthM: 20,
    cableCsaMm2: 1.5,
    cores: 2,
    breakerRatingA: 10,
    breakerIcuKa: 6,
    ...overrides
  };
}

function makeBoard(id: string, name: string, upstreamId?: string): Board {
  return {
    id,
    name,
    ...(upstreamId ? { upstreamId } : { sourceKva: 500, sourceImpedancePct: 5 })
  };
}

function makeProject(boards: Board[], feeders: Feeder[], rooms: BuildingRoom[], levelsPerBuilding = 2): Project {
  const levels = Array.from({ length: levelsPerBuilding }, (_, idx) => ({
    id: `L${idx + 1}`,
    name: `Level ${idx + 1}`,
    kind: idx === 0 ? ('ground' as const) : ('typical' as const),
    heightM: 3.5
  }));
  const building: BuildingInfo = {
    buildings: [{ id: 'B1', name: 'Block A', levels }],
    rooms
  };
  return {
    name: 'Test Project',
    voltageV: 400,
    frequencyHz: 50,
    ambientC: 40,
    vdLimitPct: 4,
    updatedAt: '',
    boards,
    feeders,
    building
  };
}

describe('lighting rules — lumenMethod, gridLayout, estimateUf', () => {
  it('rule 1: lumenMethod matches independent hand formulas', () => {
    const rng = makeRng(1001);
    let checked = 0;
    let typedUfChecked = 0;

    for (let c = 1; c <= CASES; c++) {
      const inp = makeLuxInput(rng);
      const res = lumenMethod(inp);
      const ctx = `case=${c} inp=${JSON.stringify(inp)}`;

      expect(res.invalid, ctx).toBeUndefined();

      const areaM2 = inp.lengthM * inp.widthM;
      const hmM = inp.ceilingM - inp.suspensionM - inp.workPlaneM;
      const k = (inp.lengthM * inp.widthM) / (hmM * (inp.lengthM + inp.widthM));
      const ufExpected = inp.uf !== undefined ? inp.uf : res.uf;
      const required = (inp.targetLux * areaM2) / (inp.lumens * ufExpected * inp.mf);
      const count = res.rows * res.cols;
      const achievedLux = (count * inp.lumens * ufExpected * inp.mf) / areaM2;
      const spacingLM = inp.lengthM / res.cols;
      const spacingWM = inp.widthM / res.rows;
      const shr = Math.max(spacingLM, spacingWM) / hmM;
      const totalW = count * inp.watts;
      const wPerM2 = totalW / areaM2;
      const wPerM2Per100Lux = (wPerM2 * 100) / achievedLux;

      assertClose(res.areaM2, areaM2, `${ctx} areaM2`);
      assertClose(res.hmM, hmM, `${ctx} hmM`);
      assertClose(res.k, k, `${ctx} k`);
      expect(res.ufEstimated, ctx).toBe(inp.uf === undefined);
      if (inp.uf !== undefined) {
        assertClose(res.uf, inp.uf, `${ctx} uf`);
        typedUfChecked++;
      }
      assertClose(res.required, required, `${ctx} required`);
      expect(res.count, ctx).toBe(count);
      assertClose(res.achievedLux, achievedLux, `${ctx} achievedLux`);
      assertClose(res.spacingLM, spacingLM, `${ctx} spacingLM`);
      assertClose(res.spacingWM, spacingWM, `${ctx} spacingWM`);
      assertClose(res.shr, shr, `${ctx} shr`);
      assertClose(res.totalW, totalW, `${ctx} totalW`);
      assertClose(res.wPerM2, wPerM2, `${ctx} wPerM2`);
      assertClose(res.wPerM2Per100Lux, wPerM2Per100Lux, `${ctx} wPerM2Per100Lux`);
      checked++;
    }

    expect(checked).toBeGreaterThanOrEqual(MIN_CHECKED);
    expect(typedUfChecked).toBeGreaterThanOrEqual(150);
  });

  it('rule 2: count meets target, is not wasteful, and is symmetric under length/width swap', () => {
    const rng = makeRng(1002);
    let checked = 0;

    for (let c = 1; c <= CASES; c++) {
      const inp = makeLuxInput(rng);
      const res = lumenMethod(inp);
      const ctx = `case=${c} inp=${JSON.stringify(inp)}`;

      expect(res.invalid, ctx).toBeUndefined();
      const wholeReq = Math.max(1, Math.ceil(res.required - 1e-9));
      expect(res.count, `${ctx} count >= required`).toBeGreaterThanOrEqual(wholeReq);
      expect(res.achievedLux, `${ctx} achievedLux >= target`).toBeGreaterThanOrEqual(inp.targetLux - 1e-9);
      expect(res.count, `${ctx} count <= 1.5*ceil(req)+1`).toBeLessThanOrEqual(1.5 * wholeReq + 1 + 1e-9);

      const swapped = lumenMethod({ ...inp, lengthM: inp.widthM, widthM: inp.lengthM });
      expect(swapped.count, `${ctx} swap count`).toBe(res.count);

      const exactSwap = swapped.rows === res.cols && swapped.cols === res.rows;
      if (!exactSwap) {
        const scoreOrig = Math.abs(Math.log((inp.lengthM / res.cols) / (inp.widthM / res.rows))) + (1.5 * (res.count - wholeReq)) / wholeReq;
        const scoreSwap = Math.abs(Math.log((inp.widthM / swapped.cols) / (inp.lengthM / swapped.rows))) + (1.5 * (swapped.count - wholeReq)) / wholeReq;
        assertClose(scoreSwap, scoreOrig, `${ctx} swap layout score`, 1e-9, 1e-9);
      }
      checked++;
    }

    expect(checked).toBeGreaterThanOrEqual(MIN_CHECKED);
  });

  it('rule 3: estimateUf monotonicity, interpolation bounds, and unknown reflectance key', () => {
    const rng = makeRng(1003);
    const unknownKeys = ['999', 'unknown', '', 'dark', '123', 'abc', '888', '001'];
    let checked = 0;

    for (let c = 1; c <= CASES; c++) {
      const k1 = randRange(rng, 0.1, 8);
      const k2 = k1 + randRange(rng, 0.01, 4);
      const ref = pick(rng, REFLECTANCE_ORDER);
      const ctx = `case=${c} k1=${k1} k2=${k2} ref=${ref}`;

      // Never falls when K rises.
      const uf1 = estimateUf(k1, ref);
      const uf2 = estimateUf(k2, ref);
      expect(uf2, `${ctx} K monotonicity`).toBeGreaterThanOrEqual(uf1 - 1e-12);

      // Never falls when reflectance rises.
      for (let i = 0; i + 1 < REFLECTANCE_ORDER.length; i++) {
        const low = estimateUf(k1, REFLECTANCE_ORDER[i]);
        const high = estimateUf(k1, REFLECTANCE_ORDER[i + 1]);
        expect(high, `${ctx} reflectance ${REFLECTANCE_ORDER[i]} -> ${REFLECTANCE_ORDER[i + 1]}`).toBeGreaterThanOrEqual(low - 1e-12);
      }

      // Lies between neighbouring table values.
      const knotIdx = randInt(rng, 0, K_KNOTS.length - 2);
      const kLow = K_KNOTS[knotIdx];
      const kHigh = K_KNOTS[knotIdx + 1];
      const kMid = randRange(rng, kLow, kHigh);
      const ufLow = estimateUf(kLow, ref);
      const ufHigh = estimateUf(kHigh, ref);
      const ufMid = estimateUf(kMid, ref);
      expect(ufMid, `${ctx} >= lower knot`).toBeGreaterThanOrEqual(ufLow - 1e-12);
      expect(ufMid, `${ctx} <= upper knot`).toBeLessThanOrEqual(ufHigh + 1e-12);

      // Unknown reflectance key must not silently give a figure as good as a light room's.
      const badKey = pick(rng, unknownKeys);
      const ufBad = estimateUf(k1, badKey);
      const ufLightTop = estimateUf(k1, '753');
      const ufLightMid = estimateUf(k1, '733');
      expect(ufBad, `${ctx} unknown key ${badKey} vs 753`).toBeLessThan(ufLightTop);
      expect(ufBad, `${ctx} unknown key ${badKey} vs 733`).toBeLessThan(ufLightMid);

      checked++;
    }

    expect(checked).toBeGreaterThanOrEqual(MIN_CHECKED);
  });

  it('rule 4: direction of target, lumens, MF, UF and proportionality of achieved lux', () => {
    const rng = makeRng(1004);
    let checked = 0;

    for (let c = 1; c <= CASES; c++) {
      const inp = makeLuxInput(rng, { forceTypedUf: true });
      const base = lumenMethod(inp);
      const ctx = `case=${c} inp=${JSON.stringify(inp)}`;

      const higherTarget = lumenMethod({ ...inp, targetLux: inp.targetLux * randRange(rng, 1.05, 2) });
      const lowerLumens = lumenMethod({ ...inp, lumens: inp.lumens * randRange(rng, 0.3, 0.95) });
      const lowerMf = lumenMethod({ ...inp, mf: inp.mf * randRange(rng, 0.5, 0.95) });
      const lowerUf = lumenMethod({ ...inp, uf: inp.uf! * randRange(rng, 0.5, 0.95) });

      expect(higherTarget.required, `${ctx} higher target`).toBeGreaterThanOrEqual(base.required - 1e-9);
      expect(lowerLumens.required, `${ctx} lower lumens`).toBeGreaterThanOrEqual(base.required - 1e-9);
      expect(lowerMf.required, `${ctx} lower mf`).toBeGreaterThanOrEqual(base.required - 1e-9);
      expect(lowerUf.required, `${ctx} lower uf`).toBeGreaterThanOrEqual(base.required - 1e-9);

      // Proportional achieved lux for fixed count: scale both lumens and targetLux by same factor so required and count stay identical.
      const scale = randRange(rng, 0.4, 3);
      const scaled = lumenMethod({ ...inp, lumens: inp.lumens * scale, targetLux: inp.targetLux * scale });
      expect(scaled.count, `${ctx} fixed count`).toBe(base.count);
      assertClose(scaled.achievedLux, base.achievedLux * scale, `${ctx} proportional achievedLux`);

      checked++;
    }

    expect(checked).toBeGreaterThanOrEqual(MIN_CHECKED);
  });
});

describe('lighting rules — gridInOutline and roomLighting', () => {
  it('rule 5: roomLighting matches independent hand formulas and matches lumenMethod on rectangles', () => {
    const rng = makeRng(2005);
    let checked = 0;
    let rectChecked = 0;

    for (let c = 1; c <= CASES; c++) {
      const room = makeRandomOutline(rng);
      const inp = makeRoomLightingInput(rng);
      const res = roomLighting(room.outline, inp);
      const ctx = `case=${c} kind=${room.kind} inp=${JSON.stringify(inp)}`;

      expect(res.invalid, ctx).toBeUndefined();

      const areaM2 = indepPolygonArea(room.outline);
      const perimeterM = indepPerimeter(room.outline);
      const hmM = inp.ceilingM - inp.suspensionM - inp.workPlaneM;
      const k = (2 * areaM2) / (hmM * perimeterM);
      const ufExpected = inp.uf !== undefined ? inp.uf : res.uf;
      const required = (inp.targetLux * areaM2) / (inp.lumens * ufExpected * inp.mf);
      const achievedLux = (res.count * inp.lumens * ufExpected * inp.mf) / areaM2;
      const totalW = res.count * inp.watts;
      const wPerM2 = totalW / areaM2;

      assertClose(res.areaM2, areaM2, `${ctx} areaM2`);
      assertClose(res.perimeterM, perimeterM, `${ctx} perimeterM`);
      assertClose(res.hmM, hmM, `${ctx} hmM`);
      assertClose(res.k, k, `${ctx} k`);
      assertClose(res.required, required, `${ctx} required`);
      assertClose(res.achievedLux, achievedLux, `${ctx} achievedLux`);
      assertClose(res.totalW, totalW, `${ctx} totalW`);
      assertClose(res.wPerM2, wPerM2, `${ctx} wPerM2`);

      if (room.rect) {
        const flat = lumenMethod({ lengthM: room.rect.w, widthM: room.rect.h, ...inp });
        assertClose(res.k, flat.k, `${ctx} rect k vs lumenMethod`);
        assertClose(res.required, flat.required, `${ctx} rect required vs lumenMethod`);
        rectChecked++;
      }

      checked++;
    }

    expect(checked).toBeGreaterThanOrEqual(MIN_CHECKED);
    expect(rectChecked).toBeGreaterThanOrEqual(100);
  });

  it('rule 6: every luminaire is inside the outline, unique, and meets target or warns', () => {
    const rng = makeRng(2006);
    let checked = 0;

    for (let c = 1; c <= CASES; c++) {
      const room = makeRandomOutline(rng);
      const inp = makeRoomLightingInput(rng);
      const res = roomLighting(room.outline, inp);
      const ctx = `case=${c} kind=${room.kind} count=${res.count} req=${res.required.toFixed(2)}`;

      expect(res.invalid, ctx).toBeUndefined();
      const seen = new Set<string>();
      for (const pt of res.points) {
        expect(indepInside(pt, room.outline, false), `${ctx} point ${JSON.stringify(pt)} inside outline`).toBe(true);
        const key = `${pt[0]},${pt[1]}`;
        expect(seen.has(key), `${ctx} duplicate point ${key}`).toBe(false);
        seen.add(key);
      }

      const wholeReq = Math.max(1, Math.ceil(res.required - 1e-9));
      const warnsBelow = res.warnings.some((w) => /below.*target/i.test(w));
      if (res.count < wholeReq) {
        expect(warnsBelow, `${ctx} count ${res.count} < ${wholeReq} without below-target warning`).toBe(true);
      }
      checked++;
    }

    expect(checked).toBeGreaterThanOrEqual(MIN_CHECKED);
  });

  it('rule 7: rectangles including long corridors are not wasteful (count <= 1.5 * ceil(required) + 1)', () => {
    const rng = makeRng(2007);
    let checked = 0;
    let worstRatio = 0;
    let worstCtx = '';
    let firstFail = '';

    for (let c = 1; c <= CASES; c++) {
      const rec = makeRandomRect(rng, true);
      const inp = makeRoomLightingInput(rng);
      const res = roomLighting(rec.outline, inp);
      const wholeReq = Math.max(1, Math.ceil(res.required - 1e-9));
      const ratio = res.count / wholeReq;
      const limit = 1.5 * wholeReq + 1;
      const ctx = `case=${c} kind=${rec.kind} ${rec.w}x${rec.h}m req=${res.required.toFixed(2)} wholeReq=${wholeReq} count=${res.count} ratio=${ratio.toFixed(2)} limit=${limit.toFixed(2)}`;

      if (ratio > worstRatio) {
        worstRatio = ratio;
        worstCtx = ctx;
      }
      if (res.count > limit + 1e-9 && !firstFail) firstFail = ctx;
      checked++;
    }

    expect(checked).toBeGreaterThanOrEqual(MIN_CHECKED);
    expect(firstFail, `worst=${worstCtx}; first=${firstFail}`).toBe('');
  });

  it('rule 8: rectangle luminaires sit half a spacing from walls and spacings match neighbour distances', () => {
    const rng = makeRng(2008);
    let checked = 0;

    for (let c = 1; c <= CASES; c++) {
      const rec = makeRandomRect(rng, true);
      const inp = makeRoomLightingInput(rng);
      const res = roomLighting(rec.outline, inp);
      const ctx = `case=${c} kind=${rec.kind} ${rec.w}x${rec.h}m count=${res.count} sx=${res.spacingXM} sy=${res.spacingYM}`;

      expect(res.invalid, ctx).toBeUndefined();
      expect(res.points.length, ctx).toBeGreaterThan(0);

      const ux = [...new Set(res.points.map((p) => p[0]))].sort((a, b) => a - b);
      const uy = [...new Set(res.points.map((p) => p[1]))].sort((a, b) => a - b);

      expect(Math.abs(ux[0] - rec.x0 - res.spacingXM / 2), `${ctx} left wall margin`).toBeLessThanOrEqual(POS_TOL);
      expect(Math.abs(rec.x0 + rec.w - ux[ux.length - 1] - res.spacingXM / 2), `${ctx} right wall margin`).toBeLessThanOrEqual(POS_TOL);
      expect(Math.abs(uy[0] - rec.y0 - res.spacingYM / 2), `${ctx} bottom wall margin`).toBeLessThanOrEqual(POS_TOL);
      expect(Math.abs(rec.y0 + rec.h - uy[uy.length - 1] - res.spacingYM / 2), `${ctx} top wall margin`).toBeLessThanOrEqual(POS_TOL);

      for (let i = 0; i + 1 < ux.length; i++) {
        expect(Math.abs(ux[i + 1] - ux[i] - res.spacingXM), `${ctx} x gap ${i}`).toBeLessThanOrEqual(POS_TOL);
      }
      for (let i = 0; i + 1 < uy.length; i++) {
        expect(Math.abs(uy[i + 1] - uy[i] - res.spacingYM), `${ctx} y gap ${i}`).toBeLessThanOrEqual(POS_TOL);
      }
      checked++;
    }

    expect(checked).toBeGreaterThanOrEqual(MIN_CHECKED);
  });

  it('rule 9: translation, reversal, and cyclic vertex shift leave figures unchanged and move points with the room', () => {
    const rng = makeRng(2009);
    let checked = 0;

    for (let c = 1; c <= CASES; c++) {
      const room = makeRandomOutline(rng);
      const inp = makeRoomLightingInput(rng);
      const base = roomLighting(room.outline, inp);

      const dx = round2(randRange(rng, -80, 80));
      const dy = round2(randRange(rng, -80, 80));
      const shift = randInt(rng, 0, room.outline.length - 1);
      const rotated = [...room.outline.slice(shift), ...room.outline.slice(0, shift)];
      const transformed: Pt[] = (rng() < 0.5 ? [...rotated].reverse() : rotated).map(([x, y]) => [x + dx, y + dy]);

      const moved = roomLighting(transformed, inp);
      const ctx = `case=${c} kind=${room.kind} dx=${dx} dy=${dy}`;

      assertClose(moved.areaM2, base.areaM2, `${ctx} areaM2`);
      assertClose(moved.perimeterM, base.perimeterM, `${ctx} perimeterM`);
      assertClose(moved.hmM, base.hmM, `${ctx} hmM`);
      assertClose(moved.k, base.k, `${ctx} k`);
      assertClose(moved.uf, base.uf, `${ctx} uf`);
      assertClose(moved.required, base.required, `${ctx} required`);
      expect(moved.count, `${ctx} count`).toBe(base.count);
      assertClose(moved.spacingXM, base.spacingXM, `${ctx} spacingXM`);
      assertClose(moved.spacingYM, base.spacingYM, `${ctx} spacingYM`);
      assertClose(moved.shr, base.shr, `${ctx} shr`);
      assertClose(moved.achievedLux, base.achievedLux, `${ctx} achievedLux`);
      assertClose(moved.totalW, base.totalW, `${ctx} totalW`);
      assertClose(moved.wPerM2, base.wPerM2, `${ctx} wPerM2`);

      const sortPts = (pts: Pt[]) => [...pts].sort((a, b) => a[1] - b[1] || a[0] - b[0]);
      const basePts = sortPts(base.points);
      const movedPts = sortPts(moved.points);
      for (let i = 0; i < basePts.length; i++) {
        expect(Math.abs(movedPts[i][0] - (basePts[i][0] + dx)), `${ctx} pt[${i}].x`).toBeLessThanOrEqual(POS_TOL);
        expect(Math.abs(movedPts[i][1] - (basePts[i][1] + dy)), `${ctx} pt[${i}].y`).toBeLessThanOrEqual(POS_TOL);
      }
      checked++;
    }

    expect(checked).toBeGreaterThanOrEqual(MIN_CHECKED);
  });

  it('rule 10: warnings appear exactly when SHR, LPD, below-target, or estimated UF triggers', () => {
    const rng = makeRng(2010);
    let checked = 0;

    for (let c = 1; c <= CASES; c++) {
      const room = makeRandomOutline(rng);
      const baseInp = makeRoomLightingInput(rng);
      const shrMax = rng() < 0.7 ? round2(randRange(rng, 0.5, 2.5)) : undefined;
      const lpdMax = rng() < 0.7 ? round2(randRange(rng, 2, 20)) : undefined;
      const maxPoints = rng() < 0.2 ? randInt(rng, 1, 6) : undefined;
      const inp: RoomLightingInput = {
        ...baseInp,
        ...(shrMax !== undefined ? { shrMax } : {}),
        ...(lpdMax !== undefined ? { lpdMax } : {}),
        ...(maxPoints !== undefined ? { maxPoints } : {})
      };
      const res = roomLighting(room.outline, inp);
      const ctx = `case=${c} kind=${room.kind} shr=${res.shr.toFixed(3)} shrMax=${shrMax} wPerM2=${res.wPerM2.toFixed(3)} lpdMax=${lpdMax} lux=${res.achievedLux.toFixed(2)} target=${inp.targetLux}`;

      const hasShr = res.warnings.some((w) => /spacing-to-height/i.test(w));
      const hasLpd = res.warnings.some((w) => /W\/m².*limit/i.test(w));
      const hasBelow = res.warnings.some((w) => /below.*target/i.test(w));
      const hasUf = res.warnings.some((w) => /UF estimated/i.test(w));

      expect(hasShr, `${ctx} shr warning`).toBe(Boolean(shrMax && res.shr > shrMax + 1e-9));
      expect(hasLpd, `${ctx} lpd warning`).toBe(Boolean(lpdMax && res.wPerM2 > lpdMax + 1e-9));
      expect(hasBelow, `${ctx} below-target warning`).toBe(res.achievedLux < inp.targetLux - 1e-9);
      expect(hasUf, `${ctx} uf warning`).toBe(inp.uf === undefined);
      checked++;
    }

    expect(checked).toBeGreaterThanOrEqual(MIN_CHECKED);
  });

  it('rule 11: maxPoints caps point count, keeps required unchanged, and warns when exceeded', () => {
    const rng = makeRng(2011);
    let checked = 0;

    for (let c = 1; c <= CASES; c++) {
      const room = makeRandomOutline(rng);
      const inp = makeRoomLightingInput(rng);
      const maxPoints = randInt(rng, 0, 40);
      const full = roomLighting(room.outline, inp);
      const capped = roomLighting(room.outline, { ...inp, maxPoints });
      const ctx = `case=${c} kind=${room.kind} req=${full.required.toFixed(2)} maxPoints=${maxPoints} count=${capped.count}`;

      expect(capped.count, `${ctx} count <= maxPoints`).toBeLessThanOrEqual(maxPoints);
      expect(capped.points.length, `${ctx} points.length <= maxPoints`).toBeLessThanOrEqual(maxPoints);
      assertClose(capped.required, full.required, `${ctx} required unchanged`);

      const wanted = Math.max(1, Math.ceil(full.required - 1e-9));
      const hasLimitWarn = capped.warnings.some((w) => /limit/i.test(w) && /required/i.test(w));
      expect(hasLimitWarn, `${ctx} limit warning`).toBe(wanted > maxPoints);
      checked++;
    }

    expect(checked).toBeGreaterThanOrEqual(MIN_CHECKED);
  });

  it('rule 26: the layout keeps to the luminaire spacing where it can, never with more lights than square cells would take', () => {
    const rng = makeRng(2026);
    let closer = 0;
    for (let c = 1; c <= CASES; c++) {
      const rec = makeRandomRect(rng, true);
      const inp = makeRoomLightingInput(rng);
      const shrMax = round2(randRange(rng, 0.6, 2));
      const free = roomLighting(rec.outline, inp), kept = roomLighting(rec.outline, { ...inp, shrMax });
      const ctx = `case=${c} ${rec.w}x${rec.h} need=${free.required.toFixed(2)} free=${free.count} kept=${kept.count} shr=${free.shr.toFixed(2)}/${kept.shr.toFixed(2)} max=${shrMax}`;
      // Square cells shrunk until enough fit: the most lights the layout may use.
      const need = Math.max(1, Math.ceil(free.required - 1e-9));
      let most = 0;
      for (let s = Math.sqrt((rec.w * rec.h) / need); most < need; s *= 0.98) most = Math.max(1, Math.round(rec.w / s)) * Math.max(1, Math.round(rec.h / s));
      expect(free.count, ctx).toBeLessThanOrEqual(most);
      expect(kept.count, ctx).toBeLessThanOrEqual(most);
      expect(kept.count, ctx).toBeGreaterThanOrEqual(need);
      if (free.shr <= shrMax) expect(kept.count, ctx).toBe(free.count);
      else { expect(kept.shr, ctx).toBeLessThanOrEqual(free.shr + 1e-9); if (kept.shr <= shrMax) closer++; }
      if (need <= 500 && kept.shr > shrMax + 1e-9) {
        // No other grid of that many lights or fewer would have met it.
        for (let nx = 1; nx <= most; nx++) for (let ny = Math.ceil(need / nx); nx * ny <= most; ny++) expect(Math.max(rec.w / nx, rec.h / ny) / kept.hmM, `${ctx} ${nx}x${ny}`).toBeGreaterThanOrEqual(kept.shr - 1e-9);
      }
    }
    expect(closer).toBeGreaterThanOrEqual(20);
  });

  it('rule 26: an L-shaped room takes the closer spacing, and a limit takes a grid within it where there is one', () => {
    const l: Pt[] = [[0, 0], [13, 0], [13, 5.5], [7, 5.5], [7, 7], [0, 7]];
    const g = gridInOutline(l, 10, 2), widest = (x: { spacingXM: number; spacingYM: number }) => Math.max(x.spacingXM, x.spacingYM);
    expect(g.points).toHaveLength(10);
    expect(widest(g)).toBeCloseTo(3.25, 9); // no grid of these lights reaches 2 m; 2.6 x 3.5 m is more even but wider
    const room = makeRectOutline(0, 0, 15.5, 5);
    expect(gridInOutline(room, 9, 6).points).toHaveLength(10);
    expect(gridInOutline(room, 9, 6, 9).points).toHaveLength(9);
    // Two equal rooms joined by a slit: every grid has an even number of lights, so three cannot be laid out evenly.
    const pair: Pt[] = [[0, 0], [3, 0], [3, 1.49], [10, 1.49], [10, 0], [13, 0], [13, 3], [10, 3], [10, 1.51], [3, 1.51], [3, 3], [0, 3]];
    const inp: RoomLightingInput = { ceilingM: 3, workPlaneM: 0, suspensionM: 0, targetLux: 100, lumens: 1000, watts: 10, mf: 0.8, uf: 0.9, reflectance: '533' };
    const need = Math.ceil(roomLighting(pair, inp).required);
    expect(need).toBe(3);
    const cut = roomLighting(pair, { ...inp, maxPoints: 3 });
    expect([cut.count, cut.limited]).toEqual([3, true]);
    expect(cut.warnings.join()).toMatch(/An even layout needs 4 luminaires/);
    expect(roomLighting(pair, { ...inp, maxPoints: 4 }).limited).toBeUndefined();
  });

  it('rule 27: below the lowest room index of the UF table the estimate says it is too high; a typed UF does not', () => {
    const small = makeRectOutline(0, 0, 1.5, 2), big = makeRectOutline(0, 0, 10, 8);
    const inp: RoomLightingInput = { ceilingM: 2.8, workPlaneM: 0, suspensionM: 0, targetLux: 100, lumens: 1000, watts: 10, mf: 0.8, reflectance: '533' };
    const says = (r: { warnings: string[] }) => r.warnings.some((w) => /below 0\.6/.test(w));
    expect(says(roomLighting(small, inp))).toBe(true);
    expect(says(roomLighting(big, inp))).toBe(false);
    expect(says(roomLighting(small, { ...inp, uf: 0.3 }))).toBe(false);
  });

  it('rule 12: bad inputs to lumenMethod and roomLighting return invalid without throwing', () => {
    const rng = makeRng(2012);
    const badVals = [NaN, 0, -1, -10, Infinity, -Infinity];
    let checked = 0;

    for (let c = 1; c <= CASES; c++) {
      const baseLux = makeLuxInput(rng, { forceTypedUf: true });
      const field = pick(rng, [
        'lengthM',
        'widthM',
        'lumens',
        'mf',
        'uf',
        'targetLux',
        'ceilingM',
        'suspensionM',
        'watts',
        'mfOver',
        'ufOver'
      ] as const);

      const bad = field === 'mfOver' || field === 'ufOver' ? randRange(rng, 1.05, 5) : pick(rng, badVals);

      if (bad === 0 && (field === 'suspensionM' || field === 'watts')) continue; // 0 is a proper value

      {
        const modLux: LuxInput =
          field === 'mfOver'
            ? { ...baseLux, mf: bad }
            : field === 'ufOver'
              ? { ...baseLux, uf: bad }
              : { ...baseLux, [field]: bad };
        const res = lumenMethod(modLux);
        const ctx = `case=${c} lumenMethod field=${field} bad=${bad}`;
        expect(Boolean(res.invalid), `${ctx} expected invalid, got count=${res.count} req=${res.required}`).toBe(true);
        checked++;
      }

      if (field !== 'lengthM' && field !== 'widthM') {
        const rect = makeRectOutline(0, 0, baseLux.lengthM, baseLux.widthM);
        const modRoom: RoomLightingInput =
          field === 'mfOver'
            ? { ...baseLux, mf: bad }
            : field === 'ufOver'
              ? { ...baseLux, uf: bad }
              : { ...baseLux, [field]: bad };
        const res = roomLighting(rect, modRoom);
        const ctx = `case=${c} roomLighting field=${field} bad=${bad}`;
        expect(Boolean(res.invalid), `${ctx} expected invalid, got count=${res.count} req=${res.required}`).toBe(true);
        checked++;
      }
    }

    expect(checked).toBeGreaterThanOrEqual(MIN_CHECKED);
  });

  it('rule 12: values that need endless luminaires are refused at once', () => {
    const base: LuxInput = {
      lengthM: 10,
      widthM: 8,
      ceilingM: 3,
      workPlaneM: 0.85,
      suspensionM: 0,
      targetLux: 500,
      lumens: 3600,
      watts: 36,
      mf: 0.8,
      reflectance: '753',
      uf: 0.6
    };
    const rect = makeRectOutline(0, 0, 10, 8);
    expect(lumenMethod({ ...base, targetLux: 1e7 }).invalid).toMatch(/More than 20,000/);
    expect(roomLighting(rect, { ...base, targetLux: 1e7 }).invalid).toMatch(/More than 20,000/);
    expect(lumenMethod({ ...base, lumens: 0 }).invalid).toBeTruthy();
    expect(lumenMethod({ ...base, mf: 0 }).invalid).toBeTruthy();
    expect(lumenMethod({ ...base, uf: 0 }).invalid).toBeTruthy();
    expect(lumenMethod({ ...base, targetLux: Infinity }).invalid).toBeTruthy();
    expect(lumenMethod({ ...base, lengthM: Infinity }).invalid).toBeTruthy();
    expect(lumenMethod({ ...base, widthM: Infinity }).invalid).toBeTruthy();
    expect(roomLighting(rect, { ...base, uf: 0 }).invalid).toBeTruthy();
    expect(roomLighting(rect, { ...base, targetLux: Infinity }).invalid).toBeTruthy();
    expect(gridLayout(Infinity, 10, 8).rows).toBe(0);
    expect(gridInOutline(rect, Infinity).points).toEqual([]);
  });
});

describe('emergency lighting rules', () => {
  function makeEmergencyRoute(rng: () => number): {
    route: Pt[];
    fitting: EmergencyFittingData;
    emphasis: { at: Pt; kind: EmphasisKind }[];
    signViewM: number;
    hasRepeat: boolean;
    hasDoubleBack: boolean;
  } {
    const nPts = rng() < 0.04 ? 1 : randInt(rng, 2, 8);
    const totalTarget = randRange(rng, 1, 120);
    const segs = Math.max(1, nPts - 1);
    const segLen = totalTarget / segs;

    const pts: Pt[] = [[round2(randRange(rng, -30, 30)), round2(randRange(rng, -30, 30))]];
    let angle = randRange(rng, 0, Math.PI * 2);
    let hasRepeat = false;
    let hasDoubleBack = false;

    for (let i = 1; i < nPts; i++) {
      if (i > 1 && rng() < 0.12) {
        // Repeated point.
        pts.push([pts[pts.length - 1][0], pts[pts.length - 1][1]]);
        hasRepeat = true;
        continue;
      }
      if (i > 1 && rng() < 0.15) {
        // Double back (180 degrees).
        angle += Math.PI;
        hasDoubleBack = true;
      } else if (i > 1) {
        angle += randRange(rng, -Math.PI * 0.75, Math.PI * 0.75);
      }
      const len = Math.max(0.5, segLen * randRange(rng, 0.5, 1.5));
      const prev = pts[pts.length - 1];
      pts.push([round2(prev[0] + len * Math.cos(angle)), round2(prev[1] + len * Math.sin(angle))]);
    }

    const fitting: EmergencyFittingData = {
      routeSpacingM: round2(randRange(rng, 4, 20)),
      routeEndM: round2(randRange(rng, 1, 6)),
      openSpacingM: round2(randRange(rng, 4, 15)),
      openWallM: round2(randRange(rng, 2, 6)),
      watts: round2(randRange(rng, 2, 10))
    };

    const routeLen = indepPolylineLength(pts);
    const nEmph = randInt(rng, 0, 4);
    const emphasis: { at: Pt; kind: EmphasisKind }[] = [];
    for (let i = 0; i < nEmph; i++) {
      const s = routeLen > 0 ? randRange(rng, 0, routeLen) : 0;
      const on = indepPointAt(pts, s);
      const offDist = rng() < 0.7 ? randRange(rng, 0, 1.9) : randRange(rng, 2.2, 6);
      const offAng = randRange(rng, 0, Math.PI * 2);
      emphasis.push({
        at: [round2(on[0] + offDist * Math.cos(offAng)), round2(on[1] + offDist * Math.sin(offAng))],
        kind: pick(rng, EMPHASIS_KINDS)
      });
    }

    const signViewM = round2(randRange(rng, 10, 40));
    return { route: pts, fitting, emphasis, signViewM, hasRepeat, hasDoubleBack };
  }

  it('rule 13: escapeRoute gaps, ends, emphasis, turns, signs, viewing distance, and maxGapM', () => {
    const rng = makeRng(3013);
    let checked = 0;
    let sureRoutes = 0;

    for (let c = 1; c <= CASES; c++) {
      const tc = makeEmergencyRoute(rng);
      const res = escapeRoute(tc.route, tc.fitting, tc.emphasis, tc.signViewM);
      const len = indepPolylineLength(tc.route);
      const ctx = `case=${c} pts=${tc.route.length} len=${len.toFixed(2)} rep=${tc.hasRepeat} dbl=${tc.hasDoubleBack} spacing=${tc.fitting.routeSpacingM} end=${tc.fitting.routeEndM} view=${tc.signViewM}`;

      if (tc.route.length < 2 || len <= 0) {
        expect(Boolean(res.invalid), `${ctx} degenerate route should be invalid`).toBe(true);
        continue;
      }

      expect(res.invalid, ctx).toBeUndefined();
      assertClose(res.lengthM, len, `${ctx} lengthM`);

      // Route fittings precede own-fittings; recover monotone chainages along the route.
      const routeFittings = res.fittings.filter((f) => !(f.note && f.note.includes('own fitting')));
      expect(routeFittings.length, `${ctx} at least one route fitting`).toBeGreaterThan(0);

      const chainages: number[] = [];
      let prevS = -1e-9;
      let sure = true; // a route crossing or doubling back on itself passes some fittings more than once
      for (const f of routeFittings) {
        const matches = indepProjectAllMatches(tc.route, f.at, POS_TOL);
        if (matches.some((s) => s - matches[0] > 3 * POS_TOL)) sure = false;
        const chosen = matches.find((s) => s >= prevS - POS_TOL);
        expect(chosen, `${ctx} fitting ${JSON.stringify(f)} not on route in monotone order`).toBeDefined();
        chainages.push(chosen!);
        prevS = chosen!;
      }

      // Far end within routeEndM along the route.
      if (sure) sureRoutes++;
      expect(chainages[0], `${ctx} far end`).toBeLessThanOrEqual(tc.fitting.routeEndM + POS_TOL);

      // Every gap between neighbouring route fittings <= routeSpacingM.
      let handMaxGap = 0;
      for (let i = 1; i < chainages.length; i++) {
        const gap = chainages[i] - chainages[i - 1];
        if (sure) expect(gap, `${ctx} gap ${i}`).toBeLessThanOrEqual(tc.fitting.routeSpacingM + 2 * POS_TOL);
        if (gap > handMaxGap) handMaxGap = gap;
      }
      if (sure) expect(Math.abs(res.maxGapM - handMaxGap), `${ctx} maxGapM`).toBeLessThanOrEqual(2 * POS_TOL);

      // Exit door within 2 m of some fitting.
      const door = tc.route[tc.route.length - 1];
      const doorDist = Math.min(...res.fittings.map((f) => ptDist(f.at, door)));
      expect(doorDist, `${ctx} exit door fitting`).toBeLessThanOrEqual(2 + POS_TOL);

      // Every point of emphasis within 2 m of some fitting.
      for (let i = 0; i < tc.emphasis.length; i++) {
        const e = tc.emphasis[i];
        const d = Math.min(...res.fittings.map((f) => ptDist(f.at, e.at)));
        expect(d, `${ctx} emphasis[${i}]`).toBeLessThanOrEqual(2 + POS_TOL);
      }

      // Exit sign at the last point.
      expect(
        res.signs.some((s) => s.kind === 'exit' && ptDist(s.at, door) <= POS_TOL),
        `${ctx} exit sign at last point`
      ).toBe(true);

      // Compute true turns > 30 deg on the polyline (ignoring zero-length repeated segments).
      const cleanVerts: { pt: Pt; s: number }[] = [{ pt: tc.route[0], s: 0 }];
      let acc = 0;
      for (let i = 1; i < tc.route.length; i++) {
        const seg = ptDist(tc.route[i - 1], tc.route[i]);
        acc += seg;
        if (seg > 1e-9) cleanVerts.push({ pt: tc.route[i], s: acc });
      }
      const turnChainages: number[] = [];
      for (let i = 1; i + 1 < cleanVerts.length; i++) {
        const deg = indepTurnAngleDeg(cleanVerts[i - 1].pt, cleanVerts[i].pt, cleanVerts[i + 1].pt);
        if (deg > 30 + 1e-9) {
          turnChainages.push(cleanVerts[i].s);
          // Fitting within 0.5 m along the route of the turn.
          const nearTurn = chainages.some((s) => Math.abs(s - cleanVerts[i].s) <= 0.5 + POS_TOL);
          if (sure) expect(nearTurn, `${ctx} fitting within 0.5m of turn at s=${cleanVerts[i].s.toFixed(2)}`).toBe(true);
          // Direction sign at the turn.
          const hasDirSign = res.signs.some((s) => s.kind === 'direction' && ptDist(s.at, cleanVerts[i].pt) <= POS_TOL);
          expect(hasDirSign, `${ctx} direction sign at turn ${JSON.stringify(cleanVerts[i].pt)}`).toBe(true);
        }
      }

      // Sign viewing distance warning along the route.
      const signChainages = [len, ...turnChainages].sort((a, b) => a - b);
      let worstDist = signChainages[0];
      for (let i = 1; i < signChainages.length; i++) {
        worstDist = Math.max(worstDist, (signChainages[i] - signChainages[i - 1]) / 2);
      }
      worstDist = Math.max(worstDist, len - signChainages[signChainages.length - 1]);
      const hasSignWarn = res.warnings.some((w) => /viewing distance/i.test(w));
      if (Math.abs(worstDist - tc.signViewM) > 0.05) {
        expect(hasSignWarn, `${ctx} sign warning worst=${worstDist.toFixed(2)} vs view=${tc.signViewM}`).toBe(worstDist > tc.signViewM);
      }

      checked++;
    }

    expect(sureRoutes).toBeGreaterThanOrEqual(MIN_CHECKED);
    expect(checked).toBeGreaterThanOrEqual(MIN_CHECKED);
  });

  it('rule 14: openArea covers every floor point on a 0.5 m grid with line of sight and matches rectangle count', () => {
    const rng = makeRng(3014);
    let checked = 0;

    for (let c = 1; c <= OPEN_CASES; c++) {
      const room = makeRandomOutline(rng);
      const fitting: EmergencyFittingData = {
        routeSpacingM: 12,
        routeEndM: 4,
        openSpacingM: round2(randRange(rng, 4, 15)),
        openWallM: round2(randRange(rng, 2, 6)),
        watts: 3
      };
      const cell = Math.min(fitting.openSpacingM, 2 * fitting.openWallM);
      const res = openArea(room.outline, fitting);
      const ctx = `case=${c} kind=${room.kind} cell=${cell} openSpacing=${fitting.openSpacingM} openWall=${fitting.openWallM}`;

      if (res.invalid) continue;

      // All fittings inside the outline.
      for (const f of res.fittings) {
        expect(indepInside(f.at, room.outline, false), `${ctx} fitting ${JSON.stringify(f.at)} inside`).toBe(true);
      }

      // Rectangle count = ceil(L / cell) * ceil(W / cell).
      if (room.rect) {
        const expectedCount = Math.ceil(room.rect.w / cell - 1e-9) * Math.ceil(room.rect.h / cell - 1e-9);
        expect(res.fittings.length, `${ctx} rect count ${room.rect.w}x${room.rect.h}`).toBe(expectedCount);
      }

      // Check 0.5 m grid of our own over the bounding box.
      const xs = room.outline.map((p) => p[0]);
      const ys = room.outline.map((p) => p[1]);
      const [x0, x1, y0, y1] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)];
      const reach = cell / 2 + POS_TOL;

      for (let gx = x0 + 0.25; gx < x1; gx += 0.5) {
        for (let gy = y0 + 0.25; gy < y1; gy += 0.5) {
          const gp: Pt = [gx, gy];
          if (!indepInside(gp, room.outline, false)) continue;
          // The app checks the floor in tiles of 0.25 m or more: a shadow narrower than that behind a corner may remain.
          const lit = ([x, y]: Pt) => res.fittings.some((f) => Math.abs(f.at[0] - x) <= reach && Math.abs(f.at[1] - y) <= reach && indepSees(f.at, [x, y], room.outline));
          const covered = lit(gp) || [[-0.25, 0], [0.25, 0], [0, -0.25], [0, 0.25]].some(([ox, oy]) => indepInside([gx + ox, gy + oy], room.outline) && lit([gx + ox, gy + oy]));
          expect(covered, `${ctx} floor point [${gx.toFixed(2)}, ${gy.toFixed(2)}] not covered`).toBe(true);
        }
      }

      checked++;
    }

    expect(checked).toBeGreaterThanOrEqual(OPEN_MIN_CHECKED);
  });

  it('rule 15: larger spacing never gives more fittings in a rectangle or on a straight route', () => {
    const rng = makeRng(3015);
    let checked = 0;

    for (let c = 1; c <= OPEN_CASES; c++) {
      const w = round2(randRange(rng, 2, 35));
      const h = round2(randRange(rng, 2, 25));
      const rect = makeRectOutline(0, 0, w, h);

      const s1 = round2(randRange(rng, 4, 12));
      const s2 = round2(s1 + randRange(rng, 0.5, 8));
      const w1 = round2(randRange(rng, 2, 6));
      const w2 = round2(w1 + randRange(rng, 0.5, 4));
      const f1: EmergencyFittingData = { routeSpacingM: s1, routeEndM: w1, openSpacingM: s1, openWallM: w1, watts: 3 };
      const f2: EmergencyFittingData = { routeSpacingM: s2, routeEndM: w2, openSpacingM: s2, openWallM: w2, watts: 3 };

      const oa1 = openArea(rect, f1);
      const oa2 = openArea(rect, f2);
      const ctx = `case=${c} ${w}x${h} s=${s1}->${s2} w=${w1}->${w2}`;
      expect(oa1.invalid, ctx).toBeUndefined();
      expect(oa2.invalid, ctx).toBeUndefined();
      expect(oa2.fittings.length, `${ctx} openArea monotonicity`).toBeLessThanOrEqual(oa1.fittings.length);

      const len = round2(randRange(rng, 2, 120));
      const r1 = escapeRoute([[0, 0], [len, 0]], f1);
      const r2 = escapeRoute([[0, 0], [len, 0]], f2);
      expect(r2.fittings.length, `${ctx} straight route L=${len}`).toBeLessThanOrEqual(r1.fittings.length);

      checked++;
    }

    expect(checked).toBeGreaterThanOrEqual(OPEN_MIN_CHECKED);
  });

  it('rule 16: emergencyLayout emphasis coverage, single service, total length, route order, and reversal', () => {
    const rng = makeRng(3016);
    let checked = 0;

    for (let c = 1; c <= CASES; c++) {
      const nRoutes = randInt(rng, 0, 3);
      const nEmph = randInt(rng, 0, 8);
      const nOpen = randInt(rng, 0, 2);

      const fitting: EmergencyFittingData = {
        routeSpacingM: round2(randRange(rng, 6, 16)),
        routeEndM: round2(randRange(rng, 1.5, 4.5)),
        openSpacingM: round2(randRange(rng, 6, 12)),
        openWallM: round2(randRange(rng, 3, 5)),
        watts: 3
      };

      const routes: Pt[][] = [];
      for (let i = 0; i < nRoutes; i++) {
        const segs = randInt(rng, 1, 4);
        const pts: Pt[] = [[round2(randRange(rng, -20, 20)), round2(randRange(rng, -20, 20))]];
        let ang = randRange(rng, 0, Math.PI * 2);
        for (let k = 0; k < segs; k++) {
          ang += randRange(rng, -Math.PI / 2, Math.PI / 2);
          const l = round2(randRange(rng, 3, 20));
          const prev = pts[pts.length - 1];
          pts.push([round2(prev[0] + l * Math.cos(ang)), round2(prev[1] + l * Math.sin(ang))]);
        }
        routes.push(pts);
      }

      const emphasis: { at: Pt; kind: EmphasisKind }[] = [];
      for (let i = 0; i < nEmph; i++) {
        if (routes.length > 0 && rng() < 0.7) {
          const r = pick(rng, routes);
          const on = indepPointAt(r, randRange(rng, 0, indepPolylineLength(r)));
          const off = randRange(rng, 0, 1.8);
          const a = randRange(rng, 0, Math.PI * 2);
          emphasis.push({ at: [round2(on[0] + off * Math.cos(a)), round2(on[1] + off * Math.sin(a))], kind: pick(rng, EMPHASIS_KINDS) });
        } else {
          emphasis.push({ at: [round2(randRange(rng, -25, 25)), round2(randRange(rng, -25, 25))], kind: pick(rng, EMPHASIS_KINDS) });
        }
      }

      const open: { name: string; outline: Pt[] }[] = [];
      for (let i = 0; i < nOpen; i++) {
        const w = round2(randRange(rng, 4, 16));
        const h = round2(randRange(rng, 4, 14));
        open.push({ name: `Room ${i + 1}`, outline: makeRectOutline(round2(randRange(rng, -20, 20)), round2(randRange(rng, -20, 20)), w, h) });
      }

      const layout = emergencyLayout(routes, emphasis, open, fitting, 25);
      const ctx = `case=${c} routes=${nRoutes} emph=${nEmph} open=${nOpen}`;

      // Length = sum of route lengths.
      const expectedLen = routes.reduce((s, r) => s + indepPolylineLength(r), 0);
      assertClose(layout.lengthM, expectedLen, `${ctx} lengthM`);

      // Every point of emphasis has a fitting within 2 m.
      for (let i = 0; i < emphasis.length; i++) {
        const d = Math.min(...layout.fittings.map((f) => ptDist(f.at, emphasis[i].at)));
        expect(d, `${ctx} emphasis[${i}] covered`).toBeLessThanOrEqual(2 + POS_TOL);
      }

      // Each point of emphasis served once, not twice.
      const emphFittings = layout.fittings.filter((f) => f.why === 'emphasis');
      expect(emphFittings.length, `${ctx} emphasis count <= input emphasis`).toBeLessThanOrEqual(emphasis.length);

      // Order of routes does not change fitting count.
      if (routes.length >= 2) {
        const shuffled = shuffle(rng, routes);
        const reordered = emergencyLayout(shuffled, emphasis, open, fitting, 25);
        expect(reordered.fittings.length, `${ctx} route order invariance`).toBe(layout.fittings.length);
      }

      // Reversed route has the same length.
      if (routes.length >= 1) {
        const revRoutes = routes.map((r) => [...r].reverse());
        const reversed = emergencyLayout(revRoutes, emphasis, open, fitting, 25);
        assertClose(reversed.lengthM, layout.lengthM, `${ctx} reversed lengthM`);
      }

      checked++;
    }

    expect(checked).toBeGreaterThanOrEqual(MIN_CHECKED);
  });

  it('rule 17: bad inputs to emergency lighting do not throw and return invalid or warning rather than clean/NaN', () => {
    const rng = makeRng(3017);
    const badNums = [NaN, 0, -5, Infinity, -Infinity];
    let checked = 0;

    for (let c = 1; c <= CASES; c++) {
      const kind = pick(rng, [
        'routeSpacing',
        'routeEnd',
        'openSpacing',
        'openWall',
        'nanRoutePt',
        'nanOutlinePt',
        'emptyRoute',
        'emptyOutline',
        'signHeight'
      ] as const);

      const baseFit: EmergencyFittingData = { routeSpacingM: 12, routeEndM: 4, openSpacingM: 9, openWallM: 3.5, watts: 3 };
      const goodRoute: Pt[] = [[0, 0], [20, 0]];
      const goodOutline = makeRectOutline(0, 0, 12, 10);
      const ctx = `case=${c} kind=${kind}`;

      if (kind === 'routeSpacing') {
        const bad = pick(rng, badNums);
        const res = escapeRoute(goodRoute, { ...baseFit, routeSpacingM: bad });
        const hasNaN = res.fittings.some((f) => !Number.isFinite(f.at[0]) || !Number.isFinite(f.at[1]));
        expect(Boolean(res.invalid) || res.warnings.length > 0, `${ctx} routeSpacing=${bad} should be invalid or warn`).toBe(true);
        expect(hasNaN, `${ctx} NaN position`).toBe(false);
        checked++;
      } else if (kind === 'routeEnd') {
        const bad = pick(rng, badNums.filter((v) => v !== 0));
        const res = escapeRoute(goodRoute, { ...baseFit, routeEndM: bad });
        const hasNaN = res.fittings.some((f) => !Number.isFinite(f.at[0]) || !Number.isFinite(f.at[1]));
        expect(Boolean(res.invalid) || res.warnings.length > 0, `${ctx} routeEnd=${bad} should be invalid or warn`).toBe(true);
        expect(hasNaN, `${ctx} NaN position`).toBe(false);
        checked++;
      } else if (kind === 'openSpacing') {
        const bad = pick(rng, badNums);
        const res = openArea(goodOutline, { ...baseFit, openSpacingM: bad });
        expect(Boolean(res.invalid), `${ctx} openSpacing=${bad} should be invalid`).toBe(true);
        checked++;
      } else if (kind === 'openWall') {
        const bad = pick(rng, badNums);
        const res = openArea(goodOutline, { ...baseFit, openWallM: bad });
        expect(Boolean(res.invalid), `${ctx} openWall=${bad} should be invalid`).toBe(true);
        checked++;
      } else if (kind === 'nanRoutePt') {
        const res = escapeRoute([[0, 0], [NaN, 5], [20, 0]], baseFit);
        const hasNaN = res.fittings.some((f) => !Number.isFinite(f.at[0]) || !Number.isFinite(f.at[1]));
        expect(Boolean(res.invalid), `${ctx} NaN in route should be invalid`).toBe(true);
        expect(hasNaN, `${ctx} NaN fitting position`).toBe(false);
        checked++;
      } else if (kind === 'nanOutlinePt') {
        const res = openArea([[0, 0], [10, 0], [10, NaN], [0, 10]], baseFit);
        expect(Boolean(res.invalid), `${ctx} NaN in outline should be invalid`).toBe(true);
        checked++;
      } else if (kind === 'emptyRoute') {
        const r: Pt[] = rng() < 0.5 ? [] : [[3, 4]];
        const res = escapeRoute(r, baseFit);
        expect(Boolean(res.invalid), `${ctx} empty/single-point route should be invalid`).toBe(true);
        checked++;
      } else if (kind === 'emptyOutline') {
        const o: Pt[] = rng() < 0.5 ? [] : [[0, 0], [5, 0]];
        const res = openArea(o, baseFit);
        expect(Boolean(res.invalid), `${ctx} degenerate outline should be invalid`).toBe(true);
        checked++;
      } else {
        const h = rng() < 0.5 ? 0 : NaN;
        const view = signViewingM(h, true);
        const res = escapeRoute(goodRoute, baseFit, [], view);
        expect(Boolean(res.invalid) || res.warnings.length > 0, `${ctx} signHeight=${h} view=${view} should be invalid or warn`).toBe(true);
        checked++;
      }
    }

    expect(checked).toBeGreaterThanOrEqual(MIN_CHECKED);
  });

  it('rule 17: a route point without a real position is refused at once', () => {
    const baseFit: EmergencyFittingData = { routeSpacingM: 12, routeEndM: 4, openSpacingM: 9, openWallM: 3.5, watts: 3 };
    expect(escapeRoute([[0, 0], [Infinity, 0]], baseFit).invalid).toBeTruthy();
  });

  it('rule 24: a corner drawn as several small bends gets one fitting and one direction sign; points clicked twice change nothing', () => {
    const rng = makeRng(3024);
    const fitting: EmergencyFittingData = { routeSpacingM: 12, routeEndM: 4, openSpacingM: 9, openWallM: 3.5, watts: 3 };
    const signs = (r: Pt[]) => escapeRoute(r, fitting).signs.filter((s) => s.kind === 'direction');
    for (let c = 1; c <= CASES; c++) {
      const n = randInt(rng, 2, 8), total = randRange(rng, 35, 120) * (rng() < 0.5 ? 1 : -1);
      if (Math.abs(total) / n > 29) continue;
      // Straight, n equal bends within 1.8 m, straight.
      let ang = randRange(rng, 0, 2 * Math.PI);
      const first: Pt = [0, 0], a: Pt = [10 * Math.cos(ang), 10 * Math.sin(ang)], route: Pt[] = [first, a];
      const step = 1.8 / n;
      for (let i = 1; i <= n; i++) {
        ang += (total / n) * (Math.PI / 180);
        const len = i < n ? step : 10, p = route[route.length - 1];
        route.push([p[0] + len * Math.cos(ang), p[1] + len * Math.sin(ang)]);
      }
      const ctx = `case=${c} bends=${n} total=${total.toFixed(1)}`;
      const got = signs(route);
      expect(got, ctx).toHaveLength(1);
      expect(Math.min(...route.slice(1, -1).map((p) => ptDist(p, got[0].at))), ctx).toBeLessThanOrEqual(POS_TOL);
      expect(escapeRoute(route, fitting).fittings.some((f) => ptDist(f.at, got[0].at) <= 0.5 + POS_TOL), `${ctx} fitting`).toBe(true);
      const twice = route.flatMap((p): Pt[] => (rng() < 0.5 ? [p, [p[0] + 0.01, p[1]]] : [p]));
      expect(signs(twice), `${ctx} double clicks`).toHaveLength(1);
      const straight: Pt[] = [first, a, [a[0], a[1]], [2 * a[0], 2 * a[1]]];
      expect(signs(straight), `${ctx} straight, clicked twice`).toHaveLength(0);
    }
    expect(signs([[0, 0], [10, 0], [19.06, 4.23], [25.49, 11.89]])).toHaveLength(0); // two 25° bends 10 m apart
    expect(signs([[0, 0], [10, 0], [11, 0.47], [21, 0.47]])).toHaveLength(0); // a small jog: the two bends cancel
    expect(signs([[0, 0], [10, 0], [10, 1.5], [20, 1.5]])).toHaveLength(2); // two sharp turns stay two
    // 20° + 20° one way and then 20° + 20° back, half a metre apart: two corners.
    const back: Pt[] = [[0, 0], [10, 0]];
    for (const deg of [20, 40, 20, 0]) { const p = back[back.length - 1], len = deg ? 0.5 : 10; back.push([p[0] + len * Math.cos((deg * Math.PI) / 180), p[1] + len * Math.sin((deg * Math.PI) / 180)]); }
    expect(signs(back)).toHaveLength(2);
  });

  it('rule 25: routes that share a stretch or an exit get its fittings and signs once, and every route is still covered', () => {
    const rng = makeRng(3025);
    for (let c = 1; c <= CASES; c++) {
      const fitting: EmergencyFittingData = { routeSpacingM: round2(randRange(rng, 6, 16)), routeEndM: round2(randRange(rng, 1.5, 4.5)), openSpacingM: 9, openWallM: 3.5, watts: 3 };
      const tail: Pt[] = [[0, 0], [0, round2(randRange(rng, 5, 30))]];
      const jitter = (p: Pt): Pt => [round2(p[0] + randRange(rng, -0.2, 0.2)), round2(p[1] + randRange(rng, -0.2, 0.2))];
      const routes: Pt[][] = [[[round2(randRange(rng, -30, -5)), 0], ...tail], [[round2(randRange(rng, 5, 30)), 0], ...tail.map(jitter)]];
      const door = tail[1];
      const emphasis = [0, 1].map(() => ({ at: [round2(randRange(rng, -1.5, 1.5)), round2(randRange(rng, 0, door[1]))] as Pt, kind: 'call-point' as const }));
      const both = emergencyLayout(routes, emphasis, [], fitting, 30);
      const ctx = `case=${c} spacing=${fitting.routeSpacingM} tail=${door[1]}`;
      expect(both.signs.filter((s) => s.kind === 'exit'), `${ctx} exit signs`).toHaveLength(1);
      expect(both.signs.filter((s) => s.kind === 'direction'), `${ctx} direction signs`).toHaveLength(1);
      for (const f of both.fittings) expect(both.fittings.filter((g) => ptDist(f.at, g.at) <= POS_TOL), `${ctx} same place ${f.at}`).toHaveLength(1);
      const near = (p: Pt) => Math.min(...both.fittings.map((f) => ptDist(f.at, p)));
      for (const e of emphasis) expect(near(e.at), `${ctx} emphasis`).toBeLessThanOrEqual(2 + 2 * POS_TOL);
      for (const r of routes) {
        expect(near(r[0]), `${ctx} far end`).toBeLessThanOrEqual(fitting.routeEndM + 2 * POS_TOL);
        expect(near(r[2]), `${ctx} door`).toBeLessThanOrEqual(2 + 2 * POS_TOL);
        // No point of the route is further from a fitting than half the spacing (the longest gap, seen from its middle).
        for (let s = fitting.routeEndM; s < indepPolylineLength(r) - 2; s += 0.5) expect(near(indepPointAt(r, s)), `${ctx} s=${s}`).toBeLessThanOrEqual(fitting.routeSpacingM / 2 + 2 * POS_TOL);
      }
      const far = emergencyLayout([routes[0], routes[1].map(([x, y]): Pt => [x + 100, y])], [], [], fitting, 30);
      expect(far.signs.filter((s) => s.kind === 'exit'), `${ctx} apart`).toHaveLength(2);
    }
    const r: Pt[] = [[0, 0], [20, 0]], fit: EmergencyFittingData = { routeSpacingM: 12, routeEndM: 4, openSpacingM: 9, openWallM: 3.5, watts: 3 };
    expect(emergencyLayout([r, r], [], [], fit).fittings).toHaveLength(3);
    // A fitting of another route close by stands in only while the route still keeps its far end, spacing and points.
    const at = (routes: Pt[][], f: Partial<EmergencyFittingData>, e: { at: Pt; kind: EmphasisKind }[] = []) => emergencyLayout(routes, e, [], { ...fit, ...f }).fittings.map((x) => x.at);
    expect(at([[[0, 0], [16, 0]], [[-0.4, 0], [16, 0]]], { routeSpacingM: 10 })).toContainEqual([3.6, 0]); // 4.4 m from its far end
    expect(at([[[0, 0], [20, 0]], [[0, 0], [20.4, 0]]], { routeSpacingM: 20 })).toContainEqual([18.4, 0]); // 2.4 m from its door
    const along: Pt[] = [[0, 0], [18, 0]], across = (x: number): Pt[] => [[x, -4], [x, 4]];
    expect(at([across(10.4), along], { routeSpacingM: 6 })).toContainEqual([10, 0]); // 6.4 m after the one before
    expect(at([across(9.6), along], { routeSpacingM: 6 })).toContainEqual([10, 0]); // 6.4 m before the next
    expect(at([across(10.4), along], { routeSpacingM: 7 })).not.toContainEqual([10, 0]);
    const point = { at: [11, 1.9] as Pt, kind: 'stair' as const };
    expect(at([[[7.4, -0.2], [15.4, -0.2]], [[0, 0], [20, 0]]], { routeSpacingM: 9 }, [point])).toContainEqual([11, 0]); // the stair is 2.14 m from the other
    // An exit beside another route's corner keeps its own sign.
    expect(emergencyLayout([[[0, 0], [20, 0]], [[20, -10], [20, 0], [30, 0]]], [], [], fit).signs).toHaveLength(3);
    expect(escapeRoute(r, { ...fit, routeSpacingM: 0.001 }).invalid).toMatch(/spacing table/);
    expect(emergencyLayout([r], [{ at: [NaN, 1], kind: 'stair' }], [], fit).warnings.join()).toMatch(/1 point of emphasis has no position/);
  });

  it('rule 18: signViewingM proportionality and internal/external ratio; durationH never 1 h when sleeping', () => {
    const rng = makeRng(3018);
    let checked = 0;

    for (let c = 1; c <= CASES; c++) {
      const h = randRange(rng, 50, 500);
      const scale = randRange(rng, 0.2, 5);
      const ext = signViewingM(h, false);
      const intLit = signViewingM(h, true);
      const ctx = `case=${c} h=${h} scale=${scale}`;

      assertClose(intLit, 2 * ext, `${ctx} internal = 2 * external`);
      assertClose(signViewingM(h * scale, true), intLit * scale, `${ctx} internal proportional`);
      assertClose(signViewingM(h * scale, false), ext * scale, `${ctx} external proportional`);

      const immediate = rng() < 0.5;
      expect(durationH(true, immediate), `${ctx} sleeping immediate=${immediate}`).not.toBe(1);
      expect(durationH(true, immediate), `${ctx} sleeping gives 3 h`).toBe(3);

      checked++;
    }

    expect(checked).toBeGreaterThanOrEqual(MIN_CHECKED);
  });
});

describe('placing and luminaire schedule rules', () => {
  it('rule 19: placeRoomLights counts, idempotent replace, and isolation of other rooms/levels/circuits', () => {
    const rng = makeRng(4019);
    let checked = 0;

    for (let c = 1; c <= CASES; c++) {
      const boards = [makeBoard('DB1', 'DB-1')];
      const feeders = [makeFeeder('F1', 'DB1'), makeFeeder('F2', 'DB1')];
      const r1: BuildingRoom = { id: 'R1', buildingId: 'B1', levelId: 'L1', name: 'Office 1', type: 'office', areaM2: 40, outline: makeRectOutline(0, 0, 8, 5) };
      const r2: BuildingRoom = { id: 'R2', buildingId: 'B1', levelId: 'L1', name: 'Office 2', type: 'office', areaM2: 40, outline: makeRectOutline(20, 0, 8, 5) };
      const r3: BuildingRoom = { id: 'R3', buildingId: 'B1', levelId: 'L2', name: 'Office 3', type: 'office', areaM2: 40, outline: makeRectOutline(0, 0, 8, 5) };
      let proj = makeProject(boards, feeders, [r1, r2, r3], 2);

      const lv1: LevelRef = { building: 'B1', level: 'L1' };
      const lv2: LevelRef = { building: 'B1', level: 'L2' };
      const lum: PointLuminaire = { id: 'pnl36', label: 'Panel 36W', watts: 36, lumens: 3600 };

      // Pre-place lights in another room, on another level, and on another circuit.
      proj = placeLvPoint(proj, lv1, 'ltg', 'F1', 24, 2.5, undefined, lum).project;
      proj = placeLvPoint(proj, lv2, 'ltg', 'F1', 4, 2.5, undefined, lum).project;
      proj = placeLvPoint(proj, lv1, 'ltg', 'F2', 22, 2.5, undefined, lum).project;

      const beforeF1 = proj.feeders.find((f) => f.id === 'F1')!.points?.ltg ?? 0;
      const beforeF2 = proj.feeders.find((f) => f.id === 'F2')!.points?.ltg ?? 0;
      const nPts = randInt(rng, 1, 8);
      const pts: Pt[] = Array.from({ length: nPts }, () => [round2(randRange(rng, 0.5, 7.5)), round2(randRange(rng, 0.5, 4.5))]);

      const once = placeRoomLights(proj, lv1, 'R1', 'F1', pts, true, lum);
      const afterF1 = once.project.feeders.find((f) => f.id === 'F1')!.points?.ltg ?? 0;
      const afterF2 = once.project.feeders.find((f) => f.id === 'F2')!.points?.ltg ?? 0;
      const ctx = `case=${c} nPts=${nPts}`;

      expect(afterF1, `${ctx} F1 ltg rose by nPts`).toBe(beforeF1 + nPts);
      expect(afterF2, `${ctx} F2 ltg unchanged`).toBe(beforeF2);

      // Placing twice with replace gives the same project content (ignoring ids and lvPointSeq).
      const twice = placeRoomLights(once.project, lv1, 'R1', 'F1', pts, true, lum);
      const stripIds = (p: Project) => ({
        feeders: p.feeders,
        lvPoints: (p.lvPoints ?? [])
          .map(({ id: _id, ...rest }) => rest)
          .sort((a, b) => a.levelId.localeCompare(b.levelId) || a.feederId.localeCompare(b.feederId) || a.x - b.x || a.y - b.y)
      });
      expect(stripIds(twice.project), `${ctx} replace twice equals once`).toEqual(stripIds(once.project));

      // Other rooms, other levels, other circuits stayed.
      const ptsAfter = twice.project.lvPoints ?? [];
      expect(ptsAfter.some((d) => d.levelId === 'L1' && d.feederId === 'F1' && d.x === 24 && d.y === 2.5), `${ctx} other room kept`).toBe(true);
      expect(ptsAfter.some((d) => d.levelId === 'L2' && d.feederId === 'F1' && d.x === 4 && d.y === 2.5), `${ctx} other level kept`).toBe(true);
      expect(ptsAfter.some((d) => d.levelId === 'L1' && d.feederId === 'F2' && d.x === 22 && d.y === 2.5), `${ctx} other circuit kept`).toBe(true);

      checked++;
    }

    expect(checked).toBeGreaterThanOrEqual(MIN_CHECKED);
  });

  it('rule 20: placeRoomLights with replace must not remove emergency fittings or signs placed by placeEmergency', () => {
    const rng = makeRng(4020);
    let checked = 0;

    for (let c = 1; c <= CASES; c++) {
      const boards = [makeBoard('DB1', 'DB-1')];
      const feeders = [makeFeeder('F-LTG', 'DB1'), makeFeeder('F-EM', 'DB1')];
      const w = round2(randRange(rng, 6, 16));
      const h = round2(randRange(rng, 6, 14));
      const room: BuildingRoom = { id: 'R1', buildingId: 'B1', levelId: 'L1', name: 'Hall', type: 'office', areaM2: w * h, outline: makeRectOutline(0, 0, w, h) };
      const proj = makeProject(boards, feeders, [room], 1);
      const lv1: LevelRef = { building: 'B1', level: 'L1' };

      const layout = {
        fittings: [{ at: [round2(w / 2), round2(h / 2)] as Pt, why: 'open-area' as const }],
        signs: [
          { at: [round2(w - 0.5), round2(h / 2)] as Pt, kind: 'exit' as const },
          { at: [round2(w / 3), round2(h / 2)] as Pt, kind: 'direction' as const }
        ],
        lengthM: w,
        maxGapM: 0,
        warnings: []
      };
      const withEm = placeEmergency(proj, lv1, 'F-EM', layout).project;
      const emCountBefore = (withEm.lvPoints ?? []).filter((d) => Boolean(d.emergency)).length;
      expect(emCountBefore).toBe(3);

      const lum: PointLuminaire = { id: 'dl18', label: 'Downlight 18W', watts: 18, lumens: 1800 };
      const after = placeRoomLights(withEm, lv1, 'R1', 'F-LTG', [[round2(w / 4), round2(h / 4)]], true, lum).project;
      const emAfter = (after.lvPoints ?? []).filter((d) => Boolean(d.emergency));
      const ctx = `case=${c} room=${w}x${h}m emBefore=${emCountBefore} emAfter=${emAfter.length}`;

      expect(emAfter.length, `${ctx} emergency points removed by replace`).toBe(emCountBefore);
      expect(after.feeders.find((f) => f.id === 'F-EM')!.points?.ltg ?? 0, `${ctx} F-EM circuit count`).toBe(emCountBefore);
      checked++;
    }

    expect(checked).toBeGreaterThanOrEqual(MIN_CHECKED);
  });

  it('rule 21: circuit lighting load items equal sum of luminaire watts, and removing all restores original counts', () => {
    const rng = makeRng(4021);
    let checked = 0;

    for (let c = 1; c <= CASES; c++) {
      const boards = [makeBoard('DB1', 'DB-1')];
      const feeders = [makeFeeder('F1', 'DB1')];
      const room: BuildingRoom = { id: 'R1', buildingId: 'B1', levelId: 'L1', name: 'Office', type: 'office', areaM2: 40, outline: makeRectOutline(0, 0, 8, 5) };
      const baseProj = makeProject(boards, feeders, [room], 1);
      const lv1: LevelRef = { building: 'B1', level: 'L1' };

      const nTypes = randInt(rng, 1, 3);
      let proj = baseProj;
      const placedIds: string[] = [];
      let expectedWatts = 0;

      for (let t = 0; t < nTypes; t++) {
        const watts = round2(randRange(rng, 5, 120));
        const count = randInt(rng, 1, 5);
        const lum: PointLuminaire = { id: `lum-${t}`, label: `Lum ${t} ${watts}W`, watts, lumens: Math.round(watts * 100) };
        for (let k = 0; k < count; k++) {
          const r = placeLvPoint(proj, lv1, 'ltg', 'F1', round2(randRange(rng, 0.5, 7.5)), round2(randRange(rng, 0.5, 4.5)), undefined, lum);
          proj = r.project;
          placedIds.push(r.id);
          expectedWatts += watts;
        }
      }

      const fAfter = proj.feeders.find((f) => f.id === 'F1')!;
      const ltgLoadWatts = (fAfter.loadItems ?? [])
        .filter((it) => it.pointType === 'ltg')
        .reduce((s, it) => s + it.quantity * it.unitWatts, 0);
      const ctx = `case=${c} placed=${placedIds.length} expectedW=${expectedWatts}`;

      assertClose(ltgLoadWatts, expectedWatts, `${ctx} loadItems watts`);
      expect(fAfter.points?.ltg ?? 0, `${ctx} points.ltg`).toBe(placedIds.length);

      // Remove all placed points and verify original counts return.
      let restored = proj;
      for (const id of placedIds) restored = removeLvPoint(restored, id);
      const fRestored = restored.feeders.find((f) => f.id === 'F1')!;
      expect(fRestored.points?.ltg ?? 0, `${ctx} restored points.ltg`).toBe(0);
      expect((fRestored.loadItems ?? []).filter((it) => it.pointType === 'ltg').length, `${ctx} restored loadItems`).toBe(0);

      checked++;
    }

    expect(checked).toBeGreaterThanOrEqual(MIN_CHECKED);
  });

  it('rule 22: luminaireSchedule totals, byBoard sums, grouping per id+watts, and unique codes', () => {
    const rng = makeRng(4022);
    let checked = 0;

    for (let c = 1; c <= CASES; c++) {
      const boards = [makeBoard('DB1', 'DB-1'), makeBoard('DB2', 'DB-2', 'DB1')];
      const feeders = [
        makeFeeder('F1', 'DB1'),
        makeFeeder('F2', 'DB2'),
        makeFeeder('F-EX', 'DB1', { existing: true })
      ];
      const room: BuildingRoom = { id: 'R1', buildingId: 'B1', levelId: 'L1', name: 'Office', type: 'office', areaM2: 40, outline: makeRectOutline(0, 0, 8, 5) };
      let proj = makeProject(boards, feeders, [room], 2);

      const lumPool: PointLuminaire[] = [
        { id: 'L-A', label: 'Panel A', watts: 36, lumens: 3600 },
        { id: 'L-A', label: 'Panel A 40W', watts: 40, lumens: 4000 },
        { id: 'L-B', label: 'Downlight B', watts: 12, lumens: 1200 },
        { id: 'L-C', label: 'Linear C', watts: 28, lumens: 3000 }
      ];
      const emPool: ('fitting' | 'exit-sign' | 'direction-sign')[] = ['fitting', 'exit-sign', 'direction-sign'];

      const nPoints = randInt(rng, 2, 16);
      for (let i = 0; i < nPoints; i++) {
        const level: LevelRef = { building: 'B1', level: rng() < 0.5 ? 'L1' : 'L2' };
        const feederId = pick(rng, ['F1', 'F2', 'F-EX']);
        const mode = rng();
        if (mode < 0.5) {
          proj = placeLvPoint(proj, level, 'ltg', feederId, round2(randRange(rng, 0, 8)), round2(randRange(rng, 0, 5)), undefined, pick(rng, lumPool)).project;
        } else if (mode < 0.8) {
          proj = placeLvPoint(proj, level, 'ltg', feederId, round2(randRange(rng, 0, 8)), round2(randRange(rng, 0, 5)), pick(rng, emPool)).project;
        } else {
          // Untyped lighting point: must not appear in luminaireSchedule.
          proj = placeLvPoint(proj, level, 'ltg', feederId, round2(randRange(rng, 0, 8)), round2(randRange(rng, 0, 5))).project;
        }
      }

      // Add a dangling point pointing to a missing circuit: must not be counted.
      const dangling: LvPoint = {
        id: 'P9999',
        type: 'ltg',
        feederId: 'MISSING',
        buildingId: 'B1',
        levelId: 'L1',
        x: 1,
        y: 1,
        luminaire: lumPool[0]
      };
      proj = { ...proj, lvPoints: [...(proj.lvPoints ?? []), dangling] };

      const sched = luminaireSchedule(proj);
      const validFeederIds = new Set(feeders.filter((f) => !f.existing).map((f) => f.id));
      const expectedPts = (proj.lvPoints ?? []).filter(
        (d) => validFeederIds.has(d.feederId) && Boolean(d.luminaire || d.emergency)
      );
      const expectedGroups = new Set(
        expectedPts.map((d) => (d.emergency ? `em:${d.emergency}` : `lum:${d.luminaire!.id}:${d.luminaire!.watts}`))
      );

      const ctx = `case=${c} expectedPts=${expectedPts.length} groups=${expectedGroups.size}`;
      const sumCounts = sched.reduce((s, t) => s + t.count, 0);
      expect(sumCounts, `${ctx} sum of counts`).toBe(expectedPts.length);
      expect(sched.length, `${ctx} one type per id and wattage`).toBe(expectedGroups.size);

      const codes = new Set<string>();
      for (const row of sched) {
        const byBoardSum = Object.values(row.byBoard).reduce((s, n) => s + n, 0);
        expect(byBoardSum, `${ctx} byBoard sum for ${row.code}`).toBe(row.count);
        expect(codes.has(row.code), `${ctx} duplicate code ${row.code}`).toBe(false);
        codes.add(row.code);
      }

      checked++;
    }

    expect(checked).toBeGreaterThanOrEqual(MIN_CHECKED);
  });

  it('rule 23: planRoomLights respects circuit max, assigns or gives reason, and totals add up', () => {
    const rng = makeRng(4023);
    const maxLtg = pointMax('ltg') as number;
    let checked = 0;

    for (let c = 1; c <= CASES; c++) {
      const nCircuits = randInt(rng, 1, 4);
      const circuits: Feeder[] = Array.from({ length: nCircuits }, (_, i) => {
        const initLtg = randInt(rng, 0, maxLtg);
        return makeFeeder(`F${i + 1}`, i < 2 ? 'DB1' : 'DB2', { points: initLtg > 0 ? { ltg: initLtg } : {} });
      });
      const initialCount = new Map(circuits.map((f) => [f.id, f.points?.ltg ?? 0]));

      const nRooms = randInt(rng, 1, 8);
      const rooms: BuildingRoom[] = Array.from({ length: nRooms }, (_, i) => ({
        id: `R${i + 1}`,
        buildingId: 'B1',
        levelId: 'L1',
        name: `Room ${i + 1}`,
        type: 'office',
        areaM2: 20
      }));
      const roomPoints = new Map<string, Pt[] | undefined>();
      for (const r of rooms) {
        if (rng() < 0.1) {
          roomPoints.set(r.id, undefined);
        } else {
          const k = randInt(rng, 1, maxLtg + 3);
          roomPoints.set(r.id, Array.from({ length: k }, (_, idx) => [idx, 0]));
        }
      }

      const plan = planRoomLights(circuits, 'F1', rooms, (r) => {
        const pts = roomPoints.get(r.id);
        return pts ? { points: pts, lux: 300 } : undefined;
      });
      const ctx = `case=${c} circuits=${nCircuits} rooms=${nRooms} maxLtg=${maxLtg}`;

      // Every room is either on one circuit or left out with a reason.
      expect(plan.rows.length, `${ctx} row count`).toBe(rooms.length);
      for (const row of plan.rows) {
        expect(Boolean(row.feederId) !== Boolean(row.why), `${ctx} row ${row.room.id} xor feederId/why`).toBe(true);
      }

      // No circuit goes above maxLtg and after = initial + added.
      for (const used of plan.circuits) {
        expect(used.after, `${ctx} circuit ${used.feeder.id} <= maxLtg`).toBeLessThanOrEqual(maxLtg);
        expect(used.after, `${ctx} circuit ${used.feeder.id} after = init + added`).toBe(
          (initialCount.get(used.feeder.id) ?? 0) + used.added
        );
      }

      // Totals add up.
      const assigned = plan.rows.filter((r) => Boolean(r.feederId));
      const totalAssignedLights = assigned.reduce((s, r) => s + r.points.length, 0);
      const totalCircuitAdded = plan.circuits.reduce((s, u) => s + u.added, 0);
      expect(plan.rooms, `${ctx} plan.rooms`).toBe(assigned.length);
      expect(plan.lights, `${ctx} plan.lights`).toBe(totalAssignedLights);
      expect(totalCircuitAdded, `${ctx} circuit added sum`).toBe(totalAssignedLights);

      checked++;
    }

    // Replace: the room's own lights leave the circuit first, so their places are free; a room left out keeps them.
    const full = makeFeeder('F-FULL', 'DB1', { points: { ltg: maxLtg } });
    const room = (id: string): BuildingRoom => ({ id, buildingId: 'B1', levelId: 'L1', name: id, type: 'office', areaM2: 30 });
    const lights = (n: number) => () => ({ points: Array.from({ length: n }, (_, i): Pt => [i, 1]), lux: 500 });
    const old = (r: BuildingRoom) => (r.id === 'A' ? [1, 2, 3] : [3, 4]).map((n) => ({ id: `P${n}`, feederId: 'F-FULL' }));
    expect(planRoomLights([full], 'F-FULL', [room('A')], lights(3)).rows[0].why).toBe('no lighting circuit with room');
    expect(planRoomLights([full], 'F-FULL', [room('A')], lights(3), old).circuits).toEqual([{ feeder: full, added: 3, after: maxLtg }]);
    expect(planRoomLights([full], 'F-FULL', [room('A')], lights(4), old).rows[0].why).toBe('no lighting circuit with room');
    // P3 is in both rooms: it is taken off once, so B has one place, not two.
    const mixed = (r: BuildingRoom) => lights(r.id === 'A' ? 3 : 2)();
    expect(planRoomLights([full], 'F-FULL', [room('A'), room('B')], mixed, old).rows[1].why).toBe('no lighting circuit with room');
    expect(planRoomLights([full], 'F-FULL', [room('A'), room('B')], lights(2), old).rows.map((r) => r.why)).toEqual([undefined, undefined]);
    expect(planRoomLights([full], 'F-FULL', [room('A'), room('B')], lights(3), old).rows.map((r) => r.why)).toEqual([undefined, 'no lighting circuit with room']);

    expect(checked).toBeGreaterThanOrEqual(MIN_CHECKED);
  });
});
