import { describe, expect, it } from 'vitest';
import {
  addFeedersToRoute,
  BEND_FACTOR,
  deleteRoute,
  emptyTrayPlan,
  ensureRoutes,
  groupingFactor,
  joinPath,
  lookupOd,
  nextRouteName,
  onRoute,
  packTiers,
  pickTray,
  removeFeederFromRoute,
  renameRoute,
  routeNames,
  sizeAll,
  sideBySide,
  sizeRoute,
  TRAY_DEFAULTS,
  TRAY_WIDTHS,
  trayGrouping,
  trayQuantities
} from './cableTray';
import {
  buriedGroupFactor,
  calcContainment,
  CONDUIT_SIZES,
  groundTempFactor,
  soilFactor,
  TRUNKING_SIZES,
  type ContainmentCable,
  type ContainmentInput,
  type ContainmentType
} from './containment';
import { evaluateFeeder } from './electrical';
import { checkLvContainment } from '../model/cadContainmentCheck';
import { applyCadTrays, pullCadTrays, type CadTrayPlan } from '../model/cadTrays';
import { trayFittings, type TrayFitting } from '../model/cadTrayFittings';
import type {
  CableOd,
  Feeder,
  Project,
  SketchItem,
  TrayCable,
  TrayMethod,
  TrayPlan,
  TrayRoute,
  TraySettings,
  TraySpacing
} from '../types';

const CASES = 500;
const MIN_CHECKED = 200;
const REL_TOL = 1e-9;
const LIMIT_TOL = 1e-6;

const SPACINGS: readonly TraySpacing[] = ['touching', 'quarter', 'half', 'one', 'two', 'mm'];
const METHODS: readonly TrayMethod[] = ['spacing', 'fill'];
const KINDS: readonly ('perforated' | 'ladder')[] = ['perforated', 'ladder'];
const SPACING_MULT: Record<Exclude<TraySpacing, 'mm'>, number> = {
  touching: 0,
  quarter: 0.25,
  half: 0.5,
  one: 1,
  two: 2
};

// Independent small cable OD table for tests (no standard tables copied).
const TEST_ODS: CableOd[] = [
  { cores: 1, csaMm2: 2.5, odMm: 8.2, kgPerM: 0.12 },
  { cores: 1, csaMm2: 6, odMm: 9.8, kgPerM: 0.18 },
  { cores: 1, csaMm2: 10, odMm: 11.4, kgPerM: 0.25 },
  { cores: 1, csaMm2: 16, odMm: 13.0, kgPerM: 0.36, bendMm: 110 },
  { cores: 1, csaMm2: 25, odMm: 15.2, kgPerM: 0.52 },
  { cores: 1, csaMm2: 35, odMm: 17.0, kgPerM: 0.68 },
  { cores: 1, csaMm2: 50, odMm: 19.5, kgPerM: 0.90, bendMm: 170 },
  { cores: 1, csaMm2: 70, odMm: 22.0, kgPerM: 1.25 },
  { cores: 1, csaMm2: 95, odMm: 25.2, kgPerM: 1.65 },
  { cores: 1, csaMm2: 120, odMm: 27.8, kgPerM: 2.05 },
  { cores: 1, csaMm2: 150, odMm: 30.6, kgPerM: 2.50, bendMm: 260 },
  { cores: 2, csaMm2: 2.5, odMm: 12.0, kgPerM: 0.26 },
  { cores: 2, csaMm2: 6, odMm: 14.8, kgPerM: 0.42 },
  { cores: 2, csaMm2: 16, odMm: 19.2, kgPerM: 0.78, bendMm: 165 },
  { cores: 2, csaMm2: 35, odMm: 24.5, kgPerM: 1.40 },
  { cores: 3, csaMm2: 6, odMm: 16.0, kgPerM: 0.54 },
  { cores: 3, csaMm2: 16, odMm: 21.4, kgPerM: 1.05 },
  { cores: 3, csaMm2: 35, odMm: 27.6, kgPerM: 1.92, bendMm: 230 },
  { cores: 3, csaMm2: 70, odMm: 35.8, kgPerM: 3.45 },
  { cores: 3, csaMm2: 120, odMm: 44.5, kgPerM: 5.50 },
  { cores: 3, csaMm2: 240, odMm: 59.0, kgPerM: 10.2, bendMm: 510 },
  { cores: 4, csaMm2: 2.5, odMm: 13.4, kgPerM: 0.34 },
  { cores: 4, csaMm2: 6, odMm: 17.2, kgPerM: 0.65 },
  { cores: 4, csaMm2: 10, odMm: 19.8, kgPerM: 0.92 },
  { cores: 4, csaMm2: 16, odMm: 23.0, kgPerM: 1.32, bendMm: 195 },
  { cores: 4, csaMm2: 25, odMm: 27.2, kgPerM: 1.88 },
  { cores: 4, csaMm2: 35, odMm: 30.8, kgPerM: 2.45 },
  { cores: 4, csaMm2: 50, odMm: 35.2, kgPerM: 3.30 },
  { cores: 4, csaMm2: 70, odMm: 40.6, kgPerM: 4.50, bendMm: 340 },
  { cores: 4, csaMm2: 95, odMm: 46.2, kgPerM: 6.00 },
  { cores: 4, csaMm2: 120, odMm: 51.0, kgPerM: 7.40 },
  { cores: 4, csaMm2: 150, odMm: 56.4, kgPerM: 9.10 },
  { cores: 4, csaMm2: 185, odMm: 62.2, kgPerM: 11.2, bendMm: 520 },
  { cores: 4, csaMm2: 240, odMm: 70.0, kgPerM: 14.3 },
  { cores: 4, csaMm2: 300, odMm: 78.4, kgPerM: 17.8, bendMm: 660 }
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
const round2 = (n: number): number => Math.round(n * 100) / 100;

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

function assertClose(actual: number, expected: number, label: string, relTol = REL_TOL): void {
  if (!isClose(actual, expected, relTol)) {
    throw new Error(`${label}: got ${actual}, expected ${expected}`);
  }
}

const circleArea = (d: number): number => (Math.PI * d * d) / 4;

// Independent OD lookup from TEST_ODS.
function ownLookup(ods: CableOd[], cores: number, csaMm2: number): { odMm: number; kgPerM: number; bendMm: number; found: boolean } {
  const rows = ods.filter((o) => o.cores === cores && o.odMm > 0).sort((a, b) => a.csaMm2 - b.csaMm2);
  const exact = rows.find((o) => o.csaMm2 === csaMm2);
  const row = exact ?? rows.find((o) => o.csaMm2 > csaMm2) ?? rows[rows.length - 1];
  if (!row) return { odMm: 0, kgPerM: 0, bendMm: 0, found: false };
  return {
    odMm: row.odMm,
    kgPerM: row.kgPerM,
    bendMm: row.bendMm ?? Math.round(row.odMm * BEND_FACTOR),
    found: !!exact
  };
}

// Independent tray picker: fewest tiers, smallest listed width <= maxWidthMm.
function ownPickTray(needMm: number, widths: number[], maxWidthMm: number): { widthMm: number; tiers: number } {
  const sorted = [...widths].sort((a, b) => a - b);
  const allowed = sorted.filter((w) => w <= maxWidthMm);
  const list = allowed.length ? allowed : sorted;
  if (needMm <= 0) return { widthMm: list[0] ?? 0, tiers: 1 };
  let tiers = 1;
  while (true) {
    const w = list.find((x) => x * tiers >= needMm - 1e-9);
    if (w !== undefined) return { widthMm: w, tiers };
    tiers += 1;
    if (tiers > 1000) return { widthMm: list[list.length - 1], tiers: Math.ceil(needMm / list[list.length - 1]) };
  }
}

// Width taken by a set of cables on a single tier (laid largest first).
function tierOccupiedWidth(odsDesc: number[], spacing: TraySpacing, spacingMm: number): number {
  if (!odsDesc.length) return 0;
  const sum = odsDesc.reduce((a, b) => a + b, 0);
  if (odsDesc.length === 1) return sum;
  if (spacing === 'mm') return sum + (odsDesc.length - 1) * spacingMm;
  const mult = SPACING_MULT[spacing];
  return sum + odsDesc.slice(0, -1).reduce((a, d) => a + d * mult, 0);
}

// Exact backtracking search: can all cables (sorted descending) fit whole on `tiers` tiers of `widthMm`?
function canPackTiers(odsDesc: number[], tiers: number, widthMm: number, spacing: TraySpacing, spacingMm: number): boolean {
  if (!odsDesc.length) return true;
  if (tiers <= 0 || odsDesc[0] > widthMm + 1e-9) return false;
  const bins: number[][] = Array.from({ length: tiers }, () => []);
  const dfs = (idx: number): boolean => {
    if (idx === odsDesc.length) return true;
    const d = odsDesc[idx];
    let triedEmpty = false;
    for (let t = 0; t < tiers; t++) {
      if (bins[t].length === 0) {
        if (triedEmpty) continue;
        triedEmpty = true;
      }
      bins[t].push(d);
      if (tierOccupiedWidth(bins[t], spacing, spacingMm) <= widthMm + 1e-9) {
        if (dfs(idx + 1)) return true;
      }
      bins[t].pop();
    }
    return false;
  };
  return dfs(0);
}

// Every arrangement of whole cables on `tiers` tiers, up to a limit: true / false, or undefined when the limit is hit.
function tiersCanHold(odsDesc: number[], tiers: number, widthMm: number, binWidth: (bin: number[]) => number): boolean | undefined {
  if (tiers <= 0 || odsDesc[0] > widthMm + 1e-9) return !odsDesc.length;
  const bins: number[][] = Array.from({ length: tiers }, () => []);
  let left = 60000;
  const dfs = (idx: number): boolean => {
    if (idx === odsDesc.length) return true;
    for (let t = 0; t < tiers; t++) {
      if (left-- <= 0) return false;
      if (t > 0 && bins[t].length === 0 && bins[t - 1].length === 0) break;
      bins[t].push(odsDesc[idx]);
      if (binWidth(bins[t]) <= widthMm + 1e-9 && dfs(idx + 1)) return true;
      bins[t].pop();
    }
    return false;
  };
  if (dfs(0)) return true;
  return left > 0 ? false : undefined;
}

const binWidthOf = (method: TrayMethod, spacing: TraySpacing, spacingMm: number, fillPct: number, depthMm: number) => (bin: number[]): number =>
  method === 'fill' ? bin.reduce((a, d) => a + circleArea(d), 0) / ((fillPct / 100) * depthMm) : tierOccupiedWidth(bin, spacing, spacingMm);

// The picked tray holds the whole cables, is wide enough, and no earlier choice (fewer tiers, then narrower) does both.
function expectSmallestThatHolds(got: { widthMm: number; tiers: number }, odsDesc: number[], needMm: number, widths: number[], maxWidthMm: number, binWidth: (bin: number[]) => number, tag: string): void {
  const sorted = [...widths].sort((a, b) => a - b);
  const allowed = sorted.filter((w) => w <= maxWidthMm);
  const list = allowed.length ? allowed : sorted;
  expect(list, `${tag} listed width`).toContain(got.widthMm);
  expect(got.widthMm * got.tiers, `${tag} total >= need`).toBeGreaterThanOrEqual(needMm - 1e-9 * got.tiers);
  expect(tiersCanHold(odsDesc, got.tiers, got.widthMm, binWidth), `${tag} holds the whole cables`).not.toBe(false);
  for (let t = Math.max(1, got.tiers - 2); t <= got.tiers; t++) {
    for (const w of list) {
      if (t === got.tiers && w >= got.widthMm) break;
      if (w * t < needMm - 1e-9) continue;
      // Up to 8 cables the app must find any arrangement there is; above that its search is limited.
      if (odsDesc.length <= 8) expect(tiersCanHold(odsDesc, t, w, binWidth), `${tag}: ${t} x ${w} mm would do`).not.toBe(true);
    }
  }
}

// Exact backtracking search for trunking: `n` non-empty runs of (w x h) within space factor + spare.
function canPackTrunking(odsDesc: number[], runs: number, w: number, h: number, limitPct: number, sparePct: number): boolean {
  if (runs <= 0 || runs > odsDesc.length) return false;
  if (odsDesc[0] > w + 1e-9 || odsDesc[0] > h + 1e-9) return false;
  const cap = (w * h * limitPct) / 100;
  const spare = 1 + sparePct / 100;
  const areas = new Array<number>(runs).fill(0);
  const counts = new Array<number>(runs).fill(0);
  const dfs = (idx: number, emptyLeft: number): boolean => {
    const rem = odsDesc.length - idx;
    if (rem < emptyLeft) return false;
    if (idx === odsDesc.length) return emptyLeft === 0;
    const a = circleArea(odsDesc[idx]);
    let triedEmpty = false;
    for (let r = 0; r < runs; r++) {
      const wasEmpty = counts[r] === 0;
      if (wasEmpty) {
        if (triedEmpty) continue;
        triedEmpty = true;
      }
      if ((areas[r] + a) * spare <= cap + 1e-9) {
        areas[r] += a;
        counts[r] += 1;
        if (dfs(idx + 1, emptyLeft - (wasEmpty ? 1 : 0))) return true;
        areas[r] -= a;
        counts[r] -= 1;
      }
    }
    return false;
  };
  return dfs(0, runs);
}

// Exact backtracking search for conduit: `runs` non-empty conduits of bore `id`.
function canPackConduit(odsDesc: number[], runs: number, id: number, customFillPct?: number): boolean {
  if (runs <= 0 || runs > odsDesc.length) return false;
  if (id < odsDesc[0] * 1.1 - 1e-9) return false;
  const rule = (n: number) => customFillPct ?? (n === 1 ? 53 : n === 2 ? 31 : 40);
  const boreArea = circleArea(id);
  const areas = new Array<number>(runs).fill(0);
  const counts = new Array<number>(runs).fill(0);
  const dfs = (idx: number, emptyLeft: number): boolean => {
    const rem = odsDesc.length - idx;
    if (rem < emptyLeft) return false;
    if (idx === odsDesc.length) {
      if (emptyLeft !== 0) return false;
      for (let r = 0; r < runs; r++) {
        if (areas[r] / boreArea > rule(counts[r]) / 100 + 1e-9) return false;
      }
      return true;
    }
    const a = circleArea(odsDesc[idx]);
    let triedEmpty = false;
    for (let r = 0; r < runs; r++) {
      const wasEmpty = counts[r] === 0;
      if (wasEmpty) {
        if (triedEmpty) continue;
        triedEmpty = true;
      }
      // Note: adding a 3rd cable raises the limit from 31% to 40%, so only prune against the max possible fill (53% or custom).
      const maxLim = customFillPct ?? (counts[r] === 0 ? 53 : 40);
      if ((areas[r] + a) / boreArea <= maxLim / 100 + 1e-9) {
        areas[r] += a;
        counts[r] += 1;
        if (dfs(idx + 1, emptyLeft - (wasEmpty ? 1 : 0))) return true;
        areas[r] -= a;
        counts[r] -= 1;
      }
    }
    return false;
  };
  return dfs(0, runs);
}

// Helper to build a minimal fresh Project.
function makeFeeder(id: string, patch: Partial<Feeder> = {}): Feeder {
  return {
    id,
    boardId: 'MDB',
    name: `Load ${id}`,
    loadKw: 30,
    demandFactor: 1,
    powerFactor: 0.9,
    lengthM: 30,
    cableCsaMm2: 35,
    cores: 4,
    cpcMm2: 16,
    breakerRatingA: 100,
    breakerIcuKa: 36,
    ...patch
  };
}

function makeProject(feeders: Feeder[], plan: TrayPlan, extra: Partial<Project> = {}): Project {
  return {
    name: 'RuleTest',
    voltageV: 415,
    frequencyHz: 50,
    ambientC: 40,
    vdLimitPct: 4,
    updatedAt: '',
    boards: [{ id: 'MDB', name: 'Main DB', sourceKva: 1000, sourceImpedancePct: 5 }],
    feeders,
    trays: plan,
    ...extra
  };
}

function randomSettings(rng: () => number, patch: Partial<TraySettings> = {}): TraySettings {
  const widths = shuffle(rng, TRAY_WIDTHS.filter(() => rng() > 0.25));
  const finalWidths = widths.length >= 3 ? widths : shuffle(rng, [100, 200, 300, 450, 600]);
  return {
    ...TRAY_DEFAULTS,
    method: pick(rng, METHODS),
    spacing: pick(rng, SPACINGS),
    spacingMm: round2(randRange(rng, 5, 60)),
    sparePct: round2(randRange(rng, 0, 50)),
    fillPct: round2(randRange(rng, 20, 60)),
    depthMm: pick(rng, [25, 50, 75, 100, 150]),
    widths: finalWidths,
    maxWidthMm: pick(rng, [100, 150, 200, 300, 400, 450, 600, 750, 900]),
    includeEcc: rng() < 0.3,
    kind: pick(rng, KINDS),
    applyGrouping: true,
    ...patch
  };
}

function randomManualCables(rng: () => number, minLines: number, maxLines: number): TrayCable[] {
  const n = randInt(rng, minLines, maxLines);
  const out: TrayCable[] = [];
  for (let i = 0; i < n; i++) {
    const useTyped = rng() < 0.5;
    const row = pick(rng, TEST_ODS);
    out.push({
      id: `mc${i}`,
      from: 'MDB',
      to: `L${i}`,
      cores: row.cores,
      csaMm2: row.csaMm2,
      qty: randInt(rng, 1, 6),
      ...(useTyped ? { odMm: round2(randRange(rng, 8, 90)), kgPerM: round2(randRange(rng, 0.2, 20)) } : {})
    });
  }
  return out;
}

// Expand a route's cables independently from project + plan + route.
function ownExpandRoute(project: Project, plan: TrayPlan, route: TrayRoute) {
  const ods = plan.ods ?? TEST_ODS;
  const items: { odMm: number; kgPerM: number; bendMm: number; ecc: boolean }[] = [];
  const add = (cores: number, csaMm2: number, qty: number, ecc: boolean, odOverride?: number, kgOverride?: number) => {
    const d = ownLookup(ods, cores, csaMm2);
    const od = odOverride ?? d.odMm;
    const kg = kgOverride ?? d.kgPerM;
    const bend = odOverride ? Math.max(d.bendMm, Math.round(odOverride * BEND_FACTOR)) : d.bendMm;
    for (let k = 0; k < qty; k++) items.push({ odMm: od, kgPerM: kg, bendMm: bend, ecc });
  };
  for (const f of project.feeders) {
    const on = routeNames(f.trayRoute).some((n) => n === route.name.trim().toUpperCase())
      || route.cables.some((c) => c.feederId === f.id);
    if (!on) continue;
    const ov = route.cables.find((c) => c.feederId === f.id);
    const qty = ov?.qty ?? Math.max(1, f.parallel ?? 1);
    add(f.cores, f.cableCsaMm2, qty, false, ov?.odMm, ov?.kgPerM);
    if (plan.settings.includeEcc) {
      add(1, f.cpcMm2 ?? 16, qty, true);
    }
  }
  for (const c of route.cables) {
    if (c.feederId) continue;
    add(c.cores ?? 4, c.csaMm2 ?? 0, c.qty ?? 1, false, c.odMm, c.kgPerM);
  }
  return items;
}

// ============================================================================
// Rules 1-10: Route sizing (sizeRoute, pickTray, sizeAll)
// ============================================================================

describe('Rules 1-10: route sizing', () => {
  it('Rule 1: spacing and fill occupied and required widths match independent arithmetic', () => {
    const rng = makeRng(1001);
    let checked = 0;
    for (let c = 0; c < CASES; c++) {
      const settings = randomSettings(rng);
      const nFeeders = randInt(rng, 0, 4);
      const feeders: Feeder[] = [];
      for (let i = 0; i < nFeeders; i++) {
        const row = pick(rng, TEST_ODS.filter((o) => o.cores >= 2));
        feeders.push(makeFeeder(`F${i}`, {
          cores: row.cores as 2 | 3 | 4,
          cableCsaMm2: row.csaMm2,
          cpcMm2: pick(rng, [6, 10, 16, 25, 35, 50]),
          parallel: randInt(rng, 1, 4),
          trayRoute: 'A'
        }));
      }
      const manual = randomManualCables(rng, nFeeders ? 0 : 1, Math.max(1, 15 - nFeeders));
      if (feeders.length && rng() < 0.4) {
        manual.push({
          id: 'ov0',
          feederId: feeders[0].id,
          qty: randInt(rng, 1, 4),
          odMm: round2(randRange(rng, 10, 80)),
          kgPerM: round2(randRange(rng, 0.5, 15))
        });
      }
      const route: TrayRoute = { id: 'r1', name: 'A', cables: manual };
      const plan: TrayPlan = { routes: [route], settings, ods: TEST_ODS };
      const project = makeProject(feeders, plan);
      const res = sizeRoute(project, plan, route);

      const items = ownExpandRoute(project, plan, route);
      const odsDesc = items.map((x) => x.odMm).sort((a, b) => b - a);
      const sumOd = odsDesc.reduce((a, b) => a + b, 0);
      const clearance = settings.spacing === 'mm'
        ? Math.max(0, odsDesc.length - 1) * settings.spacingMm
        : odsDesc.slice(0, -1).reduce((a, d) => a + d * SPACING_MULT[settings.spacing as Exclude<TraySpacing, 'mm'>], 0);
      const area = odsDesc.reduce((a, d) => a + circleArea(d), 0);
      const occupied = settings.method === 'fill'
        ? area / ((settings.fillPct / 100) * settings.depthMm)
        : sumOd + clearance;
      const required = occupied * (1 + settings.sparePct / 100);

      const tag = `case ${c} (method=${settings.method}, spacing=${settings.spacing}, n=${odsDesc.length})`;
      assertClose(res.sumOdMm, sumOd, `${tag} sumOdMm`);
      assertClose(res.clearanceMm, clearance, `${tag} clearanceMm`);
      assertClose(res.cableAreaMm2, area, `${tag} cableAreaMm2`);
      assertClose(res.occupiedMm, occupied, `${tag} occupiedMm`);
      assertClose(res.requiredMm, required, `${tag} requiredMm`);
      checked += 1;
    }
    expect(checked).toBeGreaterThanOrEqual(MIN_CHECKED);
  });

  it('Rule 2: pickTray and sizeRoute pick smallest listed width for fewest tiers regardless of list order', () => {
    const rng = makeRng(1002);
    let checked = 0;
    for (let c = 0; c < CASES; c++) {
      const baseWidths = TRAY_WIDTHS.filter(() => rng() > 0.2);
      const widths = baseWidths.length >= 2 ? baseWidths : [100, 300, 600];
      const shuf1 = shuffle(rng, widths);
      const shuf2 = shuffle(rng, widths);
      const maxWidthMm = pick(rng, [100, 150, 200, 300, 400, 450, 600, 750, 900]);
      const needMm = round2(randRange(rng, 10, 3500));

      const p1 = pickTray(needMm, shuf1, maxWidthMm);
      const p2 = pickTray(needMm, shuf2, maxWidthMm);
      const exp = ownPickTray(needMm, widths, maxWidthMm);
      const tag = `case ${c} (need=${needMm}, maxW=${maxWidthMm}, widths=${JSON.stringify(shuf1)})`;
      expect(p1, tag).toEqual(exp);
      expect(p2, tag).toEqual(exp);
      expect(p1.widthMm * p1.tiers, `${tag} total >= need`).toBeGreaterThanOrEqual(needMm - 1e-9);

      // Also check through sizeRoute.
      const settings = randomSettings(rng, { widths: shuf1, maxWidthMm });
      const route: TrayRoute = { id: 'r1', name: 'A', cables: randomManualCables(rng, 1, 10) };
      const plan: TrayPlan = { routes: [route], settings, ods: TEST_ODS };
      const res = sizeRoute(makeProject([], plan), plan, route);
      const binWidth = binWidthOf(settings.method, settings.spacing, settings.spacingMm, settings.fillPct, settings.depthMm);
      const odsDesc = ownExpandRoute(makeProject([], plan), plan, route).map((x) => x.odMm).sort((a, b) => b - a);
      const widest = Math.max(...widths.filter((w) => w <= maxWidthMm), Math.min(...widths) > maxWidthMm ? Math.max(...widths) : 0);
      if (odsDesc[0] > widest || binWidth([odsDesc[0]]) > widest) expect(res.status, `${tag} one cable too big for any tray`).toBe('bad');
      else {
        expectSmallestThatHolds(res, odsDesc, res.requiredMm, widths, maxWidthMm, binWidth, `${tag} sizeRoute`);
        // The arrangement given out is a real one: every cable on a tier, no tier over its width.
        expect(res.tierOf?.length, `${tag} tierOf`).toBe(odsDesc.length);
        const bins = Array.from({ length: res.tiers }, (_, t) => odsDesc.filter((_d, i) => res.tierOf![i] === t));
        expect(bins.flat().length, `${tag} all cables on a tier`).toBe(odsDesc.length);
        for (const b of bins) expect(binWidth(b), `${tag} tier width`).toBeLessThanOrEqual(res.widthMm + 1e-6);
      }
      expect(res.widthMm * res.tiers, `${tag} sizeRoute total >= req`).toBeGreaterThanOrEqual(res.requiredMm - 1e-9);
      checked += 1;
    }
    expect(checked).toBeGreaterThanOrEqual(MIN_CHECKED);
  });

  it('Rule 3: spacing method cables must pack whole onto the chosen tiers without exceeding tray width', () => {
    const rng = makeRng(1003);
    let checked = 0;
    for (let c = 0; c < CASES; c++) {
      const spacing = pick(rng, SPACINGS);
      const spacingMm = round2(randRange(rng, 0, 40));
      const maxWidthMm = pick(rng, [50, 75, 100, 150, 200, 300, 400]);
      const widths = shuffle(rng, TRAY_WIDTHS);
      const settings = randomSettings(rng, {
        method: 'spacing',
        spacing,
        spacingMm,
        widths,
        maxWidthMm,
        sparePct: round2(randRange(rng, 0, 20)),
        includeEcc: false
      });
      const totalCables = randInt(rng, 1, 8);
      const cables: TrayCable[] = [];
      let left = totalCables;
      let idx = 0;
      while (left > 0) {
        const qty = randInt(rng, 1, Math.min(3, left));
        cables.push({ id: `c${idx++}`, cores: 4, csaMm2: 35, qty, odMm: round2(randRange(rng, 15, 90)), kgPerM: 2 });
        left -= qty;
      }
      const route: TrayRoute = { id: 'r1', name: 'A', cables };
      const plan: TrayPlan = { routes: [route], settings, ods: TEST_ODS };
      const res = sizeRoute(makeProject([], plan), plan, route);

      if (res.status !== 'ok') continue;
      const odsDesc = cables.flatMap((x) => Array.from({ length: x.qty ?? 1 }, () => x.odMm!)).sort((a, b) => b - a);
      const fits = canPackTiers(odsDesc, res.tiers, res.widthMm, spacing, spacingMm);
      const singleFits = odsDesc[0] <= res.widthMm + 1e-6;
      const tag = `case ${c} (ods=${JSON.stringify(odsDesc)}, spacing=${spacing}, spacingMm=${spacingMm}, maxW=${maxWidthMm}, got=${res.widthMm}x${res.tiers}, status=${res.status})`;
      expect(singleFits, `${tag}: single cable wider than tray`).toBe(true);
      expect(fits, `${tag}: no whole-cable packing exists`).toBe(true);
      checked += 1;
    }
    expect(checked).toBeGreaterThanOrEqual(MIN_CHECKED);
  });

  it('Rule 3b: packTiers finds an arrangement exactly when one exists', () => {
    const rng = makeRng(10031);
    let checked = 0, fits = 0, hard = 0;
    for (let c = 0; c < 4 * CASES; c++) {
      const spacing = pick(rng, ['touching', 'half', 'one', 'two'] as const);
      const ods = Array.from({ length: randInt(rng, 4, 9) }, () => randInt(rng, 10, 60)).sort((a, b) => b - a);
      const tiers = randInt(rng, 2, 3);
      const binWidth = (bin: number[]) => tierOccupiedWidth(bin, spacing, 0);
      const widthMm = Math.max(ods[0], Math.round((binWidth(ods) / tiers) * randRange(rng, 0.85, 1.1)));
      const exists = tiersCanHold(ods, tiers, widthMm, binWidth);
      const got = packTiers(ods, tiers, widthMm, sideBySide((d) => d * SPACING_MULT[spacing]));
      const tag = `case ${c} (ods=${JSON.stringify(ods)}, ${tiers} x ${widthMm} mm, ${spacing})`;
      if (exists === undefined) continue;
      expect(got.sure, `${tag} sure`).toBe(true);
      expect(Boolean(got.tierOf), tag).toBe(exists);
      if (got.tierOf) {
        fits += 1;
        const bins = Array.from({ length: tiers }, (_, t) => ods.filter((_d, i) => got.tierOf![i] === t));
        expect(bins.flat().length, `${tag} every cable placed`).toBe(ods.length);
        for (const b of bins) expect(binWidth(b), `${tag} tier width`).toBeLessThanOrEqual(widthMm + 1e-9);
        // Cases the first-tier-with-room order alone does not solve.
        const plain: number[][] = Array.from({ length: tiers }, () => []);
        if (!ods.every((d) => { const b = plain.find((x) => binWidth([...x, d]) <= widthMm + 1e-9); b?.push(d); return b; })) hard += 1;
      }
      checked += 1;
    }
    expect(checked).toBeGreaterThanOrEqual(MIN_CHECKED);
    expect(fits).toBeGreaterThanOrEqual(MIN_CHECKED);
    expect(hard).toBeGreaterThanOrEqual(20);
  });

  it('Rule 4: adding a cable, enlarging a cable, more spare, or wider spacing never reduces the width needed or the tray below it', () => {
    const rng = makeRng(1004);
    let checked = 0;
    const spacingOrder: Exclude<TraySpacing, 'mm'>[] = ['touching', 'quarter', 'half', 'one', 'two'];
    for (let c = 0; c < CASES; c++) {
      const settings = randomSettings(rng, { includeEcc: false });
      const cables = randomManualCables(rng, 1, 10);
      const baseRoute: TrayRoute = { id: 'r1', name: 'A', cables };
      const basePlan: TrayPlan = { routes: [baseRoute], settings, ods: TEST_ODS };
      const baseRes = sizeRoute(makeProject([], basePlan), basePlan, baseRoute);
      const baseTotal = baseRes.widthMm * baseRes.tiers;
      // Sharing out whole cables can ask for another tier of a narrower tray (4 x 100 -> 5 x 75 mm): then the
      // tray still covers the width needed. Otherwise the tray itself never gets smaller.
      const grows = (res: typeof baseRes, tag: string) => {
        expect(res.requiredMm, `${tag} width needed`).toBeGreaterThanOrEqual(baseRes.requiredMm - 1e-9);
        const total = res.widthMm * res.tiers, byWidth = ownPickTray(res.requiredMm, settings.widths, settings.maxWidthMm);
        const plain = byWidth.widthMm === res.widthMm && byWidth.tiers === res.tiers;
        expect(total, `${tag} tray`).toBeGreaterThanOrEqual(plain ? Math.min(baseTotal, ownTotal) - 1e-9 : res.requiredMm - 1e-9);
      };
      const least = ownPickTray(baseRes.requiredMm, settings.widths, settings.maxWidthMm), ownTotal = least.widthMm * least.tiers;

      // 1) One more cable
      const extraCables: TrayCable[] = [...cables, { id: 'extra', cores: 4, csaMm2: 35, qty: 1, odMm: round2(randRange(rng, 8, 60)), kgPerM: 1 }];
      const p1: TrayPlan = { routes: [{ id: 'r1', name: 'A', cables: extraCables }], settings, ods: TEST_ODS };
      const r1 = sizeRoute(makeProject([], p1), p1, p1.routes[0]);
      grows(r1, `case ${c} +cable`);

      // 2) Bigger cable
      const bigCables = cables.map((x, idx) => {
        if (idx !== 0) return { ...x };
        const baseOd = x.odMm ?? ownLookup(TEST_ODS, x.cores ?? 4, x.csaMm2 ?? 35).odMm;
        return { ...x, odMm: round2(baseOd + randRange(rng, 2, 25)) };
      });
      const p2: TrayPlan = { routes: [{ id: 'r1', name: 'A', cables: bigCables }], settings, ods: TEST_ODS };
      const r2 = sizeRoute(makeProject([], p2), p2, p2.routes[0]);
      grows(r2, `case ${c} bigger cable`);

      // 3) More spare
      const s3 = { ...settings, sparePct: round2(settings.sparePct + randRange(rng, 1, 25)) };
      const p3: TrayPlan = { routes: [{ id: 'r1', name: 'A', cables }], settings: s3, ods: TEST_ODS };
      const r3 = sizeRoute(makeProject([], p3), p3, p3.routes[0]);
      grows(r3, `case ${c} more spare`);

      // 4) Wider spacing (for spacing method)
      if (settings.method === 'spacing') {
        const s4: TraySettings = settings.spacing === 'mm'
          ? { ...settings, spacingMm: round2(settings.spacingMm + randRange(rng, 1, 20)) }
          : { ...settings, spacing: spacingOrder[Math.min(spacingOrder.length - 1, spacingOrder.indexOf(settings.spacing) + 1)] };
        const p4: TrayPlan = { routes: [{ id: 'r1', name: 'A', cables }], settings: s4, ods: TEST_ODS };
        const r4 = sizeRoute(makeProject([], p4), p4, p4.routes[0]);
        grows(r4, `case ${c} wider spacing`);
      }
      checked += 1;
    }
    expect(checked).toBeGreaterThanOrEqual(MIN_CHECKED);
  });

  it('Rule 5: order of manual cables and feeders changes no figure; qty n equals n lines of qty 1', () => {
    const rng = makeRng(1005);
    let checked = 0;
    for (let c = 0; c < CASES; c++) {
      const settings = randomSettings(rng);
      const nFeeders = randInt(rng, 1, 5);
      const feeders: Feeder[] = Array.from({ length: nFeeders }, (_, i) => {
        const row = pick(rng, TEST_ODS.filter((o) => o.cores >= 2));
        return makeFeeder(`F${i}`, { cores: row.cores as 2 | 3 | 4, cableCsaMm2: row.csaMm2, parallel: randInt(rng, 1, 4), trayRoute: 'A' });
      });
      const manual = randomManualCables(rng, 2, 8);
      const routeA: TrayRoute = { id: 'r1', name: 'A', cables: manual };
      const planA: TrayPlan = { routes: [routeA], settings, ods: TEST_ODS };
      const resA = sizeRoute(makeProject(feeders, planA), planA, routeA);

      // Shuffled feeders and manual cables
      const shufFeeders = shuffle(rng, feeders);
      const shufManual = shuffle(rng, manual);
      const routeB: TrayRoute = { id: 'r1', name: 'A', cables: shufManual };
      const planB: TrayPlan = { routes: [routeB], settings, ods: TEST_ODS };
      const resB = sizeRoute(makeProject(shufFeeders, planB), planB, routeB);

      const tag = `case ${c}`;
      expect(resB.cableCount, `${tag} shuf count`).toBe(resA.cableCount);
      assertClose(resB.sumOdMm, resA.sumOdMm, `${tag} shuf sumOd`);
      assertClose(resB.clearanceMm, resA.clearanceMm, `${tag} shuf clearance`);
      assertClose(resB.cableAreaMm2, resA.cableAreaMm2, `${tag} shuf area`);
      assertClose(resB.occupiedMm, resA.occupiedMm, `${tag} shuf occupied`);
      assertClose(resB.requiredMm, resA.requiredMm, `${tag} shuf required`);
      expect([resB.widthMm, resB.tiers, resB.bendMm, resB.loadedPerTier, resB.arrangement, resB.groupFactor, resB.status], `${tag} shuf sizing`)
        .toEqual([resA.widthMm, resA.tiers, resA.bendMm, resA.loadedPerTier, resA.arrangement, resA.groupFactor, resA.status]);
      assertClose(resB.kgPerM, resA.kgPerM, `${tag} shuf kg`);
      assertClose(resB.sparePctActual, resA.sparePctActual, `${tag} shuf spare`);
      assertClose(resB.fillPctActual, resA.fillPctActual, `${tag} shuf fill`);

      // Split each manual cable with qty n into n lines with qty 1
      const splitManual: TrayCable[] = [];
      let k = 0;
      for (const m of manual) {
        const q = m.qty ?? 1;
        for (let j = 0; j < q; j++) splitManual.push({ ...m, id: `sp${k++}`, qty: 1 });
      }
      const routeC: TrayRoute = { id: 'r1', name: 'A', cables: splitManual };
      const planC: TrayPlan = { routes: [routeC], settings, ods: TEST_ODS };
      const resC = sizeRoute(makeProject(feeders, planC), planC, routeC);

      expect(resC.cableCount, `${tag} split count`).toBe(resA.cableCount);
      assertClose(resC.sumOdMm, resA.sumOdMm, `${tag} split sumOd`);
      assertClose(resC.clearanceMm, resA.clearanceMm, `${tag} split clearance`);
      assertClose(resC.occupiedMm, resA.occupiedMm, `${tag} split occupied`);
      assertClose(resC.requiredMm, resA.requiredMm, `${tag} split required`);
      assertClose(resC.kgPerM, resA.kgPerM, `${tag} split kg`);
      expect([resC.widthMm, resC.tiers, resC.bendMm, resC.loadedPerTier, resC.groupFactor, resC.status], `${tag} split sizing`)
        .toEqual([resA.widthMm, resA.tiers, resA.bendMm, resA.loadedPerTier, resA.groupFactor, resA.status]);
      checked += 1;
    }
    expect(checked).toBeGreaterThanOrEqual(MIN_CHECKED);
  });

  it('Rule 6: chosen width/tiers status (bad/warn/ok) and actual spare/fill % match hand calculation', () => {
    const rng = makeRng(1006);
    let checked = 0;
    for (let c = 0; c < CASES; c++) {
      const settings = randomSettings(rng, { includeEcc: false, sparePct: round2(randRange(rng, 5, 50)) });
      const cables = randomManualCables(rng, 1, 10);
      const items = ownExpandRoute(makeProject([], { routes: [], settings, ods: TEST_ODS }), { routes: [], settings, ods: TEST_ODS }, { id: 'r1', name: 'A', cables });
      const odsDesc = items.map((x) => x.odMm).sort((a, b) => b - a);
      const area = odsDesc.reduce((a, d) => a + circleArea(d), 0);
      const occupied = settings.method === 'fill'
        ? area / ((settings.fillPct / 100) * settings.depthMm)
        : tierOccupiedWidth(odsDesc, settings.spacing, settings.spacingMm);
      const required = occupied * (1 + settings.sparePct / 100);

      // Pick a chosen total across the three regimes: < occupied, [occupied, required), >= required.
      const regime = c % 3;
      const tiers = randInt(rng, 1, 3);
      const targetTotal = regime === 0
        ? occupied * randRange(rng, 0.4, 0.95)
        : regime === 1
          ? occupied + (required - occupied) * randRange(rng, 0.1, 0.9)
          : required * randRange(rng, 1.05, 1.8);
      const widthMm = Math.max(25, round2(targetTotal / tiers));
      const total = widthMm * tiers;

      const route: TrayRoute = { id: 'r1', name: 'A', cables, widthMm, tiers };
      const plan: TrayPlan = { routes: [route], settings, ods: TEST_ODS };
      const res = sizeRoute(makeProject([], plan), plan, route);

      const expSpare = occupied > 0 ? (total / occupied - 1) * 100 : 100;
      const expFill = (area / (total * settings.depthMm)) * 100;
      const tag = `case ${c} (total=${total}, occ=${occupied}, req=${required}, status=${res.status})`;
      assertClose(res.sparePctActual, expSpare, `${tag} sparePctActual`);
      assertClose(res.fillPctActual, expFill, `${tag} fillPctActual`);

      if (Math.abs(total - occupied) <= LIMIT_TOL * Math.max(1, occupied)) continue;
      if (Math.abs(total - required) <= LIMIT_TOL * Math.max(1, required)) continue;

      if (total < occupied) expect(res.status, `${tag} below occupied`).toBe('bad');
      else {
        const holds = tiersCanHold(odsDesc, tiers, widthMm, binWidthOf(settings.method, settings.spacing, settings.spacingMm, settings.fillPct, settings.depthMm));
        if (holds === undefined) continue; // too many arrangements to try
        expect(res.status, `${tag} at least occupied, whole cables hold=${holds}, tallest ${odsDesc[0]} in ${settings.depthMm}`).toBe(!holds ? 'bad' : total < required || odsDesc[0] > settings.depthMm ? 'warn' : 'ok');
      }
      checked += 1;
    }
    expect(checked).toBeGreaterThanOrEqual(MIN_CHECKED);
  });

  it('Rule 7: weight, count, and bending radius match hand sums and max', () => {
    const rng = makeRng(1007);
    let checked = 0;
    for (let c = 0; c < CASES; c++) {
      const settings = randomSettings(rng);
      const nFeeders = randInt(rng, 0, 4);
      const feeders: Feeder[] = Array.from({ length: nFeeders }, (_, i) => {
        const row = pick(rng, TEST_ODS.filter((o) => o.cores >= 2));
        return makeFeeder(`F${i}`, {
          cores: row.cores as 2 | 3 | 4,
          cableCsaMm2: row.csaMm2,
          cpcMm2: pick(rng, [6, 10, 16, 25, 35, 50]),
          parallel: randInt(rng, 1, 4),
          trayRoute: 'A'
        });
      });
      const manual = randomManualCables(rng, nFeeders ? 0 : 1, 10);
      const route: TrayRoute = { id: 'r1', name: 'A', cables: manual };
      const plan: TrayPlan = { routes: [route], settings, ods: TEST_ODS };
      const project = makeProject(feeders, plan);
      const res = sizeRoute(project, plan, route);

      const items = ownExpandRoute(project, plan, route);
      const expCount = items.length;
      const expKg = items.reduce((a, x) => a + x.kgPerM, 0);
      const expBend = items.reduce((m, x) => Math.max(m, x.bendMm), 0);
      const tag = `case ${c}`;
      expect(res.cableCount, `${tag} count`).toBe(expCount);
      assertClose(res.kgPerM, expKg, `${tag} kgPerM`);
      expect(res.bendMm, `${tag} bendMm`).toBe(expBend);
      checked += 1;
    }
    expect(checked).toBeGreaterThanOrEqual(MIN_CHECKED);
  });

  it('Rule 8: lookupOd exact and next-bigger size; oversized cable must not be ok with a next-size-up note', () => {
    const rng = makeRng(1008);
    let checked = 0;
    const coresList = [1, 2, 3, 4] as const;
    for (let c = 0; c < CASES; c++) {
      const cores = pick(rng, coresList);
      const rows = TEST_ODS.filter((o) => o.cores === cores).sort((a, b) => a.csaMm2 - b.csaMm2);
      const maxRow = rows[rows.length - 1];
      const mode = c % 3;

      if (mode === 0) {
        // Exact row
        const row = pick(rng, rows);
        const got = lookupOd(TEST_ODS, cores, row.csaMm2);
        const tag = `case ${c} exact (${cores}C x ${row.csaMm2})`;
        expect(got.found, tag).toBe(true);
        expect(got.odMm, tag).toBe(row.odMm);
        expect(got.kgPerM, tag).toBe(row.kgPerM);
        expect(got.bendMm, tag).toBe(row.bendMm ?? Math.round(row.odMm * BEND_FACTOR));
      } else if (mode === 1) {
        // Between two rows: must pick the next bigger row
        const idx = randInt(rng, 0, rows.length - 2);
        const csa = round2((rows[idx].csaMm2 + rows[idx + 1].csaMm2) / 2);
        const nextRow = rows[idx + 1];
        const got = lookupOd(TEST_ODS, cores, csa);
        const tag = `case ${c} between (${cores}C x ${csa})`;
        expect(got.found, tag).toBe(false);
        expect(got.odMm, tag).toBe(nextRow.odMm);
        expect(got.odMm, `${tag} >= smaller row`).toBeGreaterThanOrEqual(rows[idx].odMm);
      } else {
        // Above largest row: route must not be 'ok' with a note claiming the next size up was used.
        const csa = round2(maxRow.csaMm2 + randRange(rng, 10, 300));
        const settings = randomSettings(rng, { depthMm: 150, includeEcc: false });
        const route: TrayRoute = { id: 'r1', name: 'A', cables: [{ id: 'm0', cores, csaMm2: csa, qty: 1 }] };
        const plan: TrayPlan = { routes: [route], settings, ods: TEST_ODS };
        const res = sizeRoute(makeProject([], plan), plan, route);
        const got8 = lookupOd(TEST_ODS, cores, csa);
        const claimsNextUp = res.notes.some((n) => /next size up/i.test(n));
        const tag = `case ${c} above max (${cores}C x ${csa} > ${maxRow.csaMm2}, status=${res.status}, notes=${JSON.stringify(res.notes)})`;
        expect(claimsNextUp, `${tag}: claims the next size up`).toBe(false);
        expect(res.status, `${tag}: a diameter that is too small passes`).not.toBe('ok');
        expect(res.notes.some((n) => /bigger than any size/i.test(n)), `${tag}: no note`).toBe(true);
        expect(got8.tooBig, tag).toBe(true);
      }
      checked += 1;
    }
    expect(checked).toBeGreaterThanOrEqual(MIN_CHECKED);
  });

  it('Rule 9: a cable taller than the tray depth (OD > depth) is never passed without a note', () => {
    const rng = makeRng(1009);
    let checked = 0;
    for (let c = 0; c < CASES; c++) {
      const depthMm = pick(rng, [25, 50, 75]);
      const tallOd = round2(randRange(rng, depthMm + 2, 90));
      const settings = randomSettings(rng, { depthMm, includeEcc: false });
      const cables = randomManualCables(rng, 0, 4);
      cables.push({ id: 'tall', cores: 4, csaMm2: 240, qty: 1, odMm: tallOd, kgPerM: 10 });
      const route: TrayRoute = { id: 'r1', name: 'A', cables };
      const plan: TrayPlan = { routes: [route], settings, ods: TEST_ODS };
      const res = sizeRoute(makeProject([], plan), plan, route);
      const hasDepthNote = res.notes.some((n) => /taller than the \d+ mm side/i.test(n));
      const tag = `case ${c} (od=${tallOd} > depth=${depthMm}, status=${res.status}, notes=${JSON.stringify(res.notes)})`;
      expect(res.status, `${tag}: passed ok`).not.toBe('ok');
      expect(hasDepthNote, `${tag}: no depth note`).toBe(true);
      checked += 1;
    }
    expect(checked).toBeGreaterThanOrEqual(MIN_CHECKED);
  });

  it('Rule 10: sizeAll equals sizeRoute for every route including multi-route feeders, overrides, and lower-case names', () => {
    const rng = makeRng(1010);
    let checked = 0;
    const rawNames = ['a', 'b', 'c1', 'Main', 'riser2'];
    for (let c = 0; c < CASES; c++) {
      const settings = randomSettings(rng);
      const nRoutes = randInt(rng, 2, 5);
      const names = shuffle(rng, rawNames).slice(0, nRoutes);
      const nFeeders = randInt(rng, 2, 8);
      const feeders: Feeder[] = Array.from({ length: nFeeders }, (_, i) => {
        const row = pick(rng, TEST_ODS.filter((o) => o.cores >= 2));
        const pathNames = shuffle(rng, names).slice(0, randInt(rng, 1, Math.min(3, nRoutes)));
        const pathStr = pathNames.map((n) => (rng() < 0.5 ? n.toLowerCase() : n.toUpperCase())).join(pick(rng, ['-', ', ', ' > ']));
        return makeFeeder(`F${i}`, {
          cores: row.cores as 2 | 3 | 4,
          cableCsaMm2: row.csaMm2,
          cpcMm2: pick(rng, [6, 10, 16, 25, 35]),
          parallel: randInt(rng, 1, 4),
          trayRoute: pathStr
        });
      });
      const routes: TrayRoute[] = names.map((name, idx) => {
        const manual = randomManualCables(rng, 0, 4);
        if (rng() < 0.5) {
          const f = pick(rng, feeders);
          manual.push({
            id: `ov-${idx}`,
            feederId: f.id,
            qty: randInt(rng, 1, 4),
            odMm: round2(randRange(rng, 12, 70))
          });
        }
        return { id: `r${idx}`, name, cables: manual };
      });
      const plan: TrayPlan = { routes, settings, ods: TEST_ODS };
      const project = makeProject(feeders, plan);

      const all = sizeAll(project, plan);
      const each = routes.map((r) => sizeRoute(project, plan, r));
      const tag = `case ${c}`;
      expect(all.length, tag).toBe(each.length);
      for (let i = 0; i < routes.length; i++) {
        expect(all[i].cableCount, `${tag} r${i} count`).toBe(each[i].cableCount);
        assertClose(all[i].sumOdMm, each[i].sumOdMm, `${tag} r${i} sumOd`);
        assertClose(all[i].occupiedMm, each[i].occupiedMm, `${tag} r${i} occupied`);
        assertClose(all[i].requiredMm, each[i].requiredMm, `${tag} r${i} required`);
        assertClose(all[i].kgPerM, each[i].kgPerM, `${tag} r${i} kg`);
        expect([all[i].widthMm, all[i].tiers, all[i].groupFactor, all[i].status, all[i].notes], `${tag} r${i}`)
          .toEqual([each[i].widthMm, each[i].tiers, each[i].groupFactor, each[i].status, each[i].notes]);
      }
      checked += 1;
    }
    expect(checked).toBeGreaterThanOrEqual(MIN_CHECKED);
  });
});

// ============================================================================
// Rules 11-13: Grouping
// ============================================================================

describe('Rules 11-13: grouping', () => {
  it('Rule 11: groupingFactor bounds, monotonicity, and arrangement ordering', () => {
    const rng = makeRng(1011);
    let checked = 0;
    const arrangements = ['touching', 'spaced', 'bunched'] as const;
    for (let c = 0; c < CASES; c++) {
      const kind = pick(rng, KINDS);
      const arr = pick(rng, arrangements);
      const perTier = randInt(rng, 1, 20);
      const tiers = randInt(rng, 1, 6);
      const g = groupingFactor(kind, arr, perTier, tiers);
      const tag = `case ${c} (kind=${kind}, arr=${arr}, perTier=${perTier}, tiers=${tiers})`;

      expect(groupingFactor(kind, arr, 1, 1), `${tag} 1x1`).toBe(1);
      expect(g, `${tag} <= 1`).toBeLessThanOrEqual(1);
      expect(g, `${tag} > 0`).toBeGreaterThan(0);
      expect(groupingFactor(kind, arr, perTier + 1, tiers), `${tag} +perTier`).toBeLessThanOrEqual(g);
      expect(groupingFactor(kind, arr, perTier, tiers + 1), `${tag} +tiers`).toBeLessThanOrEqual(g);

      const gTouch = groupingFactor(kind, 'touching', perTier, tiers);
      const gSpaced = groupingFactor(kind, 'spaced', perTier, tiers);
      const gBunched = groupingFactor(kind, 'bunched', perTier, tiers);
      expect(gSpaced, `${tag} spaced >= touching`).toBeGreaterThanOrEqual(gTouch);
      expect(gBunched, `${tag} bunched <= touching`).toBeLessThanOrEqual(gTouch);
      checked += 1;
    }
    expect(checked).toBeGreaterThanOrEqual(MIN_CHECKED);
  });

  it('Rule 12: arrangement classification and loaded cable counting (ECC excluded, parallel included)', () => {
    const rng = makeRng(1012);
    let checked = 0;
    for (let c = 0; c < CASES; c++) {
      const method = pick(rng, METHODS);
      const spacing = pick(rng, SPACINGS);
      const includeEcc = rng() < 0.5;
      const nFeeders = randInt(rng, 1, 5);
      const feeders: Feeder[] = Array.from({ length: nFeeders }, (_, i) => {
        const row = pick(rng, TEST_ODS.filter((o) => o.cores >= 2));
        return makeFeeder(`F${i}`, {
          cores: row.cores as 2 | 3 | 4,
          cableCsaMm2: row.csaMm2,
          cpcMm2: pick(rng, [6, 10, 16, 25]),
          parallel: randInt(rng, 1, 4),
          trayRoute: 'A'
        });
      });
      const manual = randomManualCables(rng, 0, 3);
      // Choose spacingMm around the max OD to test the exact boundary.
      const dummyPlan: TrayPlan = { routes: [], settings: { ...TRAY_DEFAULTS, includeEcc }, ods: TEST_ODS };
      const items = ownExpandRoute(makeProject(feeders, dummyPlan), dummyPlan, { id: 'r1', name: 'A', cables: manual });
      const maxOd = Math.max(...items.map((x) => x.odMm));
      const spacingMm = rng() < 0.5 ? round2(maxOd * randRange(rng, 0.2, 0.95)) : round2(maxOd * randRange(rng, 1.05, 2.0));
      const settings = randomSettings(rng, { method, spacing, spacingMm, includeEcc });
      const route: TrayRoute = { id: 'r1', name: 'A', cables: manual };
      const plan: TrayPlan = { routes: [route], settings, ods: TEST_ODS };
      const res = sizeRoute(makeProject(feeders, plan), plan, route);

      const expArr = method === 'fill'
        ? 'bunched'
        : (spacing === 'mm' ? spacingMm >= maxOd : SPACING_MULT[spacing] >= 1)
          ? 'spaced'
          : 'touching';
      const totalLoaded = items.filter((x) => !x.ecc).length;
      const expLoadedPerTier = Math.ceil(totalLoaded / Math.max(1, res.tiers));
      const tag = `case ${c} (method=${method}, spacing=${spacing}, spacingMm=${spacingMm}, maxOd=${maxOd}, ecc=${includeEcc})`;
      expect(res.arrangement, `${tag} arrangement`).toBe(expArr);
      expect(res.loadedPerTier, `${tag} loadedPerTier`).toBe(expLoadedPerTier);
      checked += 1;
    }
    expect(checked).toBeGreaterThanOrEqual(MIN_CHECKED);
  });

  it('Rule 13: trayGrouping picks lowest factor and route; evaluateFeeder ampacity scales proportionally', () => {
    const rng = makeRng(1013);
    let checked = 0;
    for (let c = 0; c < CASES; c++) {
      const nRoutes = randInt(rng, 2, 4);
      const rNames = Array.from({ length: nRoutes }, (_, i) => String.fromCharCode(65 + i));
      const nFeeders = randInt(rng, 2, 5);
      const feeders: Feeder[] = Array.from({ length: nFeeders }, (_, i) => {
        const chosen = shuffle(rng, rNames).slice(0, randInt(rng, 1, nRoutes));
        return makeFeeder(`F${i}`, {
          cores: 4,
          cableCsaMm2: pick(rng, [16, 25, 35, 50, 70, 95, 120, 150, 185, 240]),
          parallel: randInt(rng, 1, 4),
          trayRoute: joinPath(chosen)
        });
      });
      const routes: TrayRoute[] = rNames.map((name, i) => ({
        id: `r${i}`,
        name,
        method: pick(rng, METHODS),
        spacing: pick(rng, SPACINGS),
        cables: randomManualCables(rng, 0, 4)
      }));
      const baseSettings = randomSettings(rng, { applyGrouping: true, includeEcc: false });

      const planOn: TrayPlan = { routes, settings: { ...baseSettings, applyGrouping: true }, ods: TEST_ODS };
      const planOff: TrayPlan = { routes, settings: { ...baseSettings, applyGrouping: false }, ods: TEST_ODS };
      const pOn = makeProject(feeders, planOn);
      const pOff = makeProject(feeders, planOff);

      expect(trayGrouping(pOff).size, `case ${c} off`).toBe(0);
      const grpOn = trayGrouping(pOn);
      const sized = routes.map((r) => sizeRoute(pOn, planOn, r));

      // Check every feeder's lowest factor and route name.
      for (const f of feeders) {
        const fRoutes = sized.filter((r) => onRoute(r.route, f));
        const minFactor = Math.min(...fRoutes.map((r) => r.groupFactor));
        const bestNames = fRoutes.filter((r) => r.groupFactor === minFactor).map((r) => r.route.name);
        const got = grpOn.get(f.id);
        const tag = `case ${c} feeder ${f.id}`;
        expect(got, `${tag} present`).toBeDefined();
        assertClose(got!.factor, minFactor, `${tag} min factor`);
        expect(bestNames, `${tag} route name`).toContain(got!.route);
      }

      // Check ampacity proportionality on the first feeder using a fresh 1-run baseline to isolate the no-tray factor.
      const f0 = feeders[0];
      const runs = Math.max(1, f0.parallel ?? 1);
      const pSingle = makeProject([{ ...f0, parallel: 1 }], { routes: [], settings: { ...baseSettings, applyGrouping: false }, ods: TEST_ODS });
      const izSingle = evaluateFeeder(pSingle, pSingle.feeders[0]).ampacity;
      const izOff = evaluateFeeder(pOff, f0).ampacity;
      const izOn = evaluateFeeder(pOn, f0).ampacity;
      const noTrayFactor = izOff / (izSingle * runs);
      const trayFactor = grpOn.get(f0.id)!.factor;
      const expectedIzOn = (izOff / noTrayFactor) * trayFactor;
      assertClose(izOn, expectedIzOn, `case ${c} ampacity scaling (runs=${runs}, trayFactor=${trayFactor})`);
      checked += 1;
    }
    expect(checked).toBeGreaterThanOrEqual(MIN_CHECKED);
  });
});

// ============================================================================
// Rule 14: Route paths
// ============================================================================

describe('Rule 14: route paths', () => {
  it('Rule 14: routeNames/joinPath, add/remove, rename, delete, ensureRoutes, nextRouteName', () => {
    const rng = makeRng(1014);
    let checked = 0;
    const pool = ['A', 'B', 'C', 'D', 'E', 'R1', 'R2', 'M1', 'X9', 'Z'];
    for (let c = 0; c < CASES; c++) {
      // 1) routeNames / joinPath round trip
      const names = shuffle(rng, pool).slice(0, randInt(rng, 1, 5));
      const joined = joinPath(names);
      expect(routeNames(joined), `case ${c} round trip`).toEqual(names);
      const sep = pick(rng, [' - ', ', ', ' > ', '/']);
      expect(routeNames(names.map((n) => n.toLowerCase()).join(sep)), `case ${c} seps`).toEqual(names);

      // Build small project
      const routes: TrayRoute[] = names.map((name, i) => ({ id: `r${i}`, name, cables: [] }));
      const feeders: Feeder[] = Array.from({ length: randInt(rng, 2, 5) }, (_, i) => {
        const sub = shuffle(rng, names).slice(0, randInt(rng, 0, Math.min(2, names.length)));
        return makeFeeder(`F${i}`, { trayRoute: sub.length ? joinPath(sub) : undefined });
      });
      const plan: TrayPlan = { routes, settings: { ...TRAY_DEFAULTS }, ods: TEST_ODS };
      const p0 = makeProject(feeders, plan);

      // 2) addFeedersToRoute then removeFeederFromRoute gives first path back
      const targetRoute = routes[0];
      const notOnTarget = feeders.find((f) => !routeNames(f.trayRoute).includes(targetRoute.name));
      if (notOnTarget) {
        const origPath = joinPath(routeNames(notOnTarget.trayRoute)) || undefined;
        const added = addFeedersToRoute(p0, targetRoute.name, [notOnTarget.id]);
        expect(added.added, `case ${c} add`).toBe(1);
        expect(addFeedersToRoute(added.project, targetRoute.name, [notOnTarget.id]).added, `case ${c} add dup`).toBe(0);
        const removed = removeFeederFromRoute(added.project, targetRoute.id, notOnTarget.id);
        const back = removed.feeders.find((f) => f.id === notOnTarget.id)!.trayRoute;
        expect(back, `case ${c} add/remove round trip`).toBe(origPath);
      }

      // 3) renameRoute preserves which cables are on which route
      const newName = `NEW${c}`;
      const beforeMembership = routes.map((r) => feeders.filter((f) => onRoute(r, f)).map((f) => f.id).sort());
      const pRenamed = renameRoute(p0, targetRoute.id, newName);
      const afterMembership = pRenamed.trays!.routes.map((r) => pRenamed.feeders.filter((f) => onRoute(r, f)).map((f) => f.id).sort());
      expect(afterMembership, `case ${c} rename membership`).toEqual(beforeMembership);

      // 4) deleteRoute leaves no path naming it and no other route changed
      const pDeleted = deleteRoute(p0, targetRoute.id);
      expect(pDeleted.trays!.routes.some((r) => r.id === targetRoute.id), `case ${c} delete route gone`).toBe(false);
      for (const f of pDeleted.feeders) {
        expect(routeNames(f.trayRoute), `case ${c} delete path clean`).not.toContain(targetRoute.name);
      }
      for (const other of routes.slice(1)) {
        const kept = pDeleted.trays!.routes.find((r) => r.id === other.id)!;
        expect(kept.name, `case ${c} other route unchanged`).toBe(other.name);
        const beforeIds = feeders.filter((f) => onRoute(other, f)).map((f) => f.id).sort();
        const afterIds = pDeleted.feeders.filter((f) => onRoute(kept, f)).map((f) => f.id).sort();
        expect(afterIds, `case ${c} other route feeders`).toEqual(beforeIds);
      }

      // 5) ensureRoutes creates each missing route once, second call creates none
      const missingName = `MISS${c}`;
      const pWithMissing = makeProject(
        [...feeders, makeFeeder('FM', { trayRoute: `${names[0]}-${missingName}-${missingName}` })],
        plan
      );
      const ens1 = ensureRoutes(pWithMissing);
      expect(ens1.created, `case ${c} ensure1`).toEqual([missingName]);
      const ens2 = ensureRoutes(ens1.project);
      expect(ens2.created, `case ${c} ensure2`).toEqual([]);

      // 6) nextRouteName is never a used name
      const next = nextRouteName(ens1.project.trays!);
      const usedSet = new Set(ens1.project.trays!.routes.map((r) => r.name.toUpperCase()));
      expect(usedSet.has(next.toUpperCase()), `case ${c} nextRouteName unused`).toBe(false);
      checked += 1;
    }
    expect(checked).toBeGreaterThanOrEqual(MIN_CHECKED);
  });
});

// ============================================================================
// Rule 15: trayQuantities
// ============================================================================

describe('Rule 15: trayQuantities', () => {
  it('Rule 15: metres, fittings, supports, couplers, covers, totals, and exact-multiple rounding', () => {
    const rng = makeRng(1015);
    let checked = 0;
    const steps = [0.1, 0.2, 0.3, 0.6, 0.7, 1.2, 1.4, 1.5, 2.4, 3.0];
    for (let c = 0; c < CASES; c++) {
      const covers = rng() < 0.5;
      const exactMultiple = c % 2 === 0;
      const supportSpacingM = exactMultiple ? pick(rng, steps) : round2(randRange(rng, 0.5, 3.0));
      const trayLenM = exactMultiple ? pick(rng, steps) : round2(randRange(rng, 1.0, 4.0));
      const settings = randomSettings(rng, { covers, supportSpacingM, lengthM: trayLenM, includeEcc: false });
      const nRoutes = randInt(rng, 1, 5);
      const routes: TrayRoute[] = [];
      const exactSupportCounts = new Map<string, number>();
      const exactCouplerCounts = new Map<string, number>();

      for (let i = 0; i < nRoutes; i++) {
        const empty = i > 0 && rng() < 0.2;
        let len: number;
        if (exactMultiple) {
          const kSup = randInt(rng, 1, 15);
          // For half of exact-multiple routes, make len an exact multiple of supportSpacingM; for others, of trayLenM.
          if (i % 2 === 0) {
            len = Number((kSup * supportSpacingM).toFixed(6));
            exactSupportCounts.set(`R${i}`, kSup);
          } else {
            len = Number((kSup * trayLenM).toFixed(6));
            exactCouplerCounts.set(`R${i}`, kSup);
          }
        } else {
          len = round2(randRange(rng, 0, 60));
        }
        routes.push({
          id: `r${i}`,
          name: `R${i}`,
          lengthM: len,
          cables: empty ? [] : randomManualCables(rng, 1, 4),
          fittings: {
            bends: randInt(rng, 0, 5),
            tees: randInt(rng, 0, 3),
            reducers: randInt(rng, 0, 2),
            risers: randInt(rng, 0, 2)
          }
        });
      }

      const plan: TrayPlan = { routes, settings, ods: TEST_ODS };
      const results = sizeAll(makeProject([], plan), plan);
      const qty = trayQuantities(results, settings);

      // Compute expected per size by hand.
      const expBySize = new Map<string, {
        lengthM: number; bends: number; tees: number; reducers: number; risers: number;
        supports: number; couplers: number; coverM: number;
      }>();
      let totalRouteM = 0;
      for (const r of results) {
        if (!r.cableCount) continue;
        const key = `${r.widthMm} × ${r.depthMm}`;
        const acc = expBySize.get(key) ?? { lengthM: 0, bends: 0, tees: 0, reducers: 0, risers: 0, supports: 0, couplers: 0, coverM: 0 };
        const len = r.route.lengthM ?? 0;
        const t = r.tiers;
        const fit = r.route.fittings ?? {};
        acc.lengthM += len * t;
        totalRouteM += len * t;
        acc.bends += (fit.bends ?? 0) * t;
        acc.tees += (fit.tees ?? 0) * t;
        acc.reducers += (fit.reducers ?? 0) * t;
        acc.risers += (fit.risers ?? 0) * t;
        if (len > 0) {
          const supDiv = exactSupportCounts.get(r.route.name) ?? Math.ceil(len / supportSpacingM - 1e-9);
          const coupDiv = exactCouplerCounts.get(r.route.name) ?? Math.ceil(len / trayLenM - 1e-9);
          acc.supports += (supDiv + 1) * t;
          acc.couplers += Math.max(0, coupDiv - 1) * t;
        }
        if (covers) acc.coverM += len * t;
        expBySize.set(key, acc);
      }

      const tag = `case ${c} (supStep=${supportSpacingM}, trayLen=${trayLenM}, lens=${JSON.stringify(routes.map((r) => r.lengthM))})`;
      expect(qty.length, `${tag} size groups`).toBe(expBySize.size);
      const totalSizeM = qty.reduce((s, q) => s + q.lengthM, 0);
      assertClose(totalSizeM, totalRouteM, `${tag} total metres`);

      for (const q of qty) {
        const exp = expBySize.get(q.size)!;
        assertClose(q.lengthM, exp.lengthM, `${tag} ${q.size} lengthM`);
        expect(q.bends, `${tag} ${q.size} bends`).toBe(exp.bends);
        expect(q.tees, `${tag} ${q.size} tees`).toBe(exp.tees);
        expect(q.reducers, `${tag} ${q.size} reducers`).toBe(exp.reducers);
        expect(q.risers, `${tag} ${q.size} risers`).toBe(exp.risers);
        expect(q.supports, `${tag} ${q.size} supports`).toBe(exp.supports);
        expect(q.couplers, `${tag} ${q.size} couplers`).toBe(exp.couplers);
        assertClose(q.coverM, exp.coverM, `${tag} ${q.size} coverM`);
      }
      checked += 1;
    }
    expect(checked).toBeGreaterThanOrEqual(MIN_CHECKED);
  });
});

// ============================================================================
// Rules 16-22: calcContainment & bad input
// ============================================================================

function randomContainmentCables(rng: () => number, minLines: number, maxLines: number, minOd: number, maxOd: number, maxQty = 6): ContainmentCable[] {
  const n = randInt(rng, minLines, maxLines);
  return Array.from({ length: n }, (_, i) => ({
    name: `C${i}`,
    cores: 4,
    csaMm2: 35,
    qty: randInt(rng, 1, maxQty),
    odMm: round2(randRange(rng, minOd, maxOd)),
    kgPerM: round2(randRange(rng, 0.2, 15))
  }));
}

function makeContainmentInput(rng: () => number, type: ContainmentType, patch: Partial<ContainmentInput> = {}): ContainmentInput {
  return {
    type,
    cables: randomContainmentCables(rng, 1, 8, 8, 70),
    layout: pick(rng, ['touching', 'spaced', 'fill'] as const),
    fillPct: round2(randRange(rng, 20, 60)),
    depthMm: pick(rng, [25, 50, 75, 100, 150]),
    sparePct: round2(randRange(rng, 0, 50)),
    maxWidthMm: pick(rng, [100, 150, 200, 300, 450, 600, 750, 900]),
    burialDepthM: round2(randRange(rng, 0.5, 1.5)),
    soilResistivity: round2(randRange(rng, 0.5, 3.0)),
    groundTempC: round2(randRange(rng, 10, 50)),
    spacing: pick(rng, ['touching', 'one-d', '250mm'] as const),
    ...patch
  };
}

describe('Rules 16-22: calcContainment and bad inputs', () => {
  it('Rule 16: tray, ladder, basket sizing, basket max 600, fill %, and fill limit when ok', () => {
    const rng = makeRng(1016);
    let checked = 0;
    const types = ['tray', 'ladder', 'basket'] as const;
    for (let c = 0; c < CASES; c++) {
      const type = pick(rng, types);
      const input = makeContainmentInput(rng, type, {
        cables: randomContainmentCables(rng, 1, 10, 8, 90, 5)
      });
      const res = calcContainment(input);
      const odsDesc = input.cables.flatMap((x) => Array.from({ length: x.qty }, () => x.odMm!)).sort((a, b) => b - a);
      const sumOd = odsDesc.reduce((a, b) => a + b, 0);
      const area = odsDesc.reduce((a, d) => a + circleArea(d), 0);
      const need = input.layout === 'fill'
        ? area / (input.depthMm * (input.fillPct / 100))
        : input.layout === 'touching'
          ? sumOd
          : sumOd + odsDesc.slice(0, -1).reduce((a, d) => a + d, 0);
      const widths = type === 'basket' ? TRAY_WIDTHS.filter((w) => w <= 600) : TRAY_WIDTHS;
      const binWidth = binWidthOf(input.layout === 'fill' ? 'fill' : 'spacing', input.layout === 'spaced' ? 'one' : 'touching', 0, input.fillPct, input.depthMm);
      const widest = Math.max(...widths.filter((w) => w <= input.maxWidthMm));
      if (odsDesc[0] > widest || binWidth([odsDesc[0]]) > widest) {
        expect(res.status, `case ${c} one cable too big for any tray`).toBe('fail');
        expect(Boolean(res.noFit), `case ${c} reason`).toBe(true);
        continue;
      }
      const expFill = (area / (res.widthMm * input.depthMm * res.runs)) * 100;
      const tag = `case ${c} (type=${type}, layout=${input.layout}, ods=${JSON.stringify(odsDesc)})`;

      if (type === 'basket') expect(res.widthMm, `${tag} basket <= 600`).toBeLessThanOrEqual(600);
      assertClose(res.fillPct, expFill, `${tag} fillPct`);
      if (input.layout === 'fill' && res.status === 'ok') {
        expect(res.fillPct, `${tag} fill <= limit`).toBeLessThanOrEqual(input.fillPct + LIMIT_TOL);
      }
      expectSmallestThatHolds({ widthMm: res.widthMm, tiers: res.runs }, odsDesc, need * (1 + input.sparePct / 100), widths, input.maxWidthMm, binWidth, `${tag} picked size`);
      expect(res.status, `${tag} status`).toBe(odsDesc[0] > input.depthMm ? 'warn' : 'ok');
      checked += 1;
    }
    expect(checked).toBeGreaterThanOrEqual(MIN_CHECKED);
  });

  it('Rule 17: trunking whole-cable allocation, space factor, size bounds, and optimality for <= 7 cables', () => {
    const rng = makeRng(1017);
    let checked = 0;
    for (let c = 0; c < CASES; c++) {
      const totalCables = randInt(rng, 1, 7);
      const cables: ContainmentCable[] = Array.from({ length: totalCables }, (_, i) => ({
        name: `C${i}`,
        cores: 4,
        csaMm2: 35,
        qty: 1,
        odMm: round2(randRange(rng, 10, 75)),
        kgPerM: 1
      }));
      const input = makeContainmentInput(rng, 'trunking', {
        cables,
        fillPct: round2(randRange(rng, 25, 55)),
        sparePct: round2(randRange(rng, 0, 35))
      });
      const res = calcContainment(input);
      if (res.status !== 'ok') continue;

      const odsDesc = cables.map((x) => x.odMm!).sort((a, b) => b - a);
      const tag = `case ${c} (ods=${JSON.stringify(odsDesc)}, fill=${input.fillPct}, spare=${input.sparePct}, got=${res.runs}x${res.widthMm}x${res.heightMm})`;

      expect(res.allocation, `${tag} allocation present`).toBeDefined();
      expect(res.allocation!.length, `${tag} runs count`).toBe(res.runs);
      const flat = res.allocation!.flat().sort((a, b) => b - a);
      expect(flat, `${tag} every cable in one run`).toEqual(odsDesc);

      const cap = (res.widthMm * res.heightMm * input.fillPct) / 100;
      const spare = 1 + input.sparePct / 100;
      for (const run of res.allocation!) {
        expect(run.length, `${tag} non-empty run`).toBeGreaterThan(0);
        for (const d of run) {
          expect(d, `${tag} d <= width`).toBeLessThanOrEqual(res.widthMm + 1e-9);
          expect(d, `${tag} d <= height`).toBeLessThanOrEqual(res.heightMm + 1e-9);
        }
        const runA = run.reduce((s, d) => s + circleArea(d), 0);
        expect(runA * spare, `${tag} run within cap`).toBeLessThanOrEqual(cap + LIMIT_TOL * Math.max(1, cap));
      }

      // Check optimality: no smaller standard size in TRUNKING_SIZES works with the same number of runs.
      const gotIdx = TRUNKING_SIZES.findIndex(([w, h]) => w === res.widthMm && h === res.heightMm);
      let nearBoundary = false;
      for (let i = 0; i < gotIdx; i++) {
        const [w, h] = TRUNKING_SIZES[i];
        if (w * h >= res.widthMm * res.heightMm) continue;
        // Skip if a cable is within LIMIT_TOL of w or h or area cap is within LIMIT_TOL.
        if (canPackTrunking(odsDesc, res.runs, w, h, input.fillPct - 1e-4, input.sparePct)) {
          throw new Error(`${tag}: smaller trunking ${w}x${h} fits in ${res.runs} runs by exact packing`);
        }
        if (canPackTrunking(odsDesc, res.runs, w, h, input.fillPct + 1e-4, input.sparePct)) {
          nearBoundary = true;
        }
      }
      if (!nearBoundary) checked += 1;
    }
    expect(checked).toBeGreaterThanOrEqual(MIN_CHECKED);
  });

  it('Rule 18: conduit whole-cable allocation, fill rule by count, 1.1x bore, and single-conduit optimality', () => {
    const rng = makeRng(1018);
    let checked = 0;
    for (let c = 0; c < CASES; c++) {
      const totalCables = randInt(rng, 1, 6);
      const cables: ContainmentCable[] = Array.from({ length: totalCables }, (_, i) => ({
        name: `C${i}`,
        cores: 4,
        csaMm2: 16,
        qty: 1,
        odMm: round2(randRange(rng, 4, 30)),
        kgPerM: 0.5
      }));
      const customFill = rng() < 0.35 ? round2(randRange(rng, 25, 55)) : undefined;
      const input = makeContainmentInput(rng, 'conduit', { cables, conduitFillPct: customFill });
      const res = calcContainment(input);
      if (res.status !== 'ok') continue;

      const odsDesc = cables.map((x) => x.odMm!).sort((a, b) => b - a);
      const rule = (n: number) => customFill ?? (n === 1 ? 53 : n === 2 ? 31 : 40);
      const tag = `case ${c} (ods=${JSON.stringify(odsDesc)}, fill=${customFill ?? 'auto'}, got=${res.runs}xID${res.widthMm})`;

      expect(res.allocation, `${tag} allocation`).toBeDefined();
      expect(res.allocation!.flat().sort((a, b) => b - a), `${tag} all cables`).toEqual(odsDesc);

      const boreArea = circleArea(res.widthMm);
      for (const run of res.allocation!) {
        expect(run.length, `${tag} non-empty`).toBeGreaterThan(0);
        const maxD = Math.max(...run);
        expect(res.widthMm, `${tag} 1.1x bore`).toBeGreaterThanOrEqual(maxD * 1.1 - 1e-9);
        const fill = (run.reduce((s, d) => s + circleArea(d), 0) / boreArea) * 100;
        expect(fill, `${tag} fill <= rule`).toBeLessThanOrEqual(rule(run.length) + LIMIT_TOL);
      }

      if (res.runs === 1) {
        const totalArea = odsDesc.reduce((s, d) => s + circleArea(d), 0);
        const lim = rule(odsDesc.length);
        for (const [, id] of CONDUIT_SIZES) {
          if (id >= res.widthMm) break;
          const boreOk = id >= odsDesc[0] * 1.1 + LIMIT_TOL;
          const fillOk = (totalArea / circleArea(id)) * 100 <= lim - LIMIT_TOL;
          expect(boreOk && fillOk, `${tag}: smaller conduit ID ${id} would fit`).toBe(false);
        }
      }
      checked += 1;
    }
    expect(checked).toBeGreaterThanOrEqual(MIN_CHECKED);
  });

  it('Rule 19: no-fit status fail with no size and a reason iff no arrangement exists', () => {
    const rng = makeRng(1019);
    let checked = 0;
    for (let c = 0; c < CASES; c++) {
      const isTrunking = c % 2 === 0;
      const totalCables = randInt(rng, 1, 6);
      // Mix normal and oversized diameters to cover both fit and no-fit.
      const maxOd = isTrunking ? (rng() < 0.4 ? 260 : 120) : (rng() < 0.4 ? 65 : 42);
      const minOd = isTrunking ? 25 : 12;
      const cables: ContainmentCable[] = Array.from({ length: totalCables }, (_, i) => ({
        name: `C${i}`,
        cores: 4,
        csaMm2: 35,
        qty: 1,
        odMm: round2(randRange(rng, minOd, maxOd)),
        kgPerM: 1
      }));
      const odsDesc = cables.map((x) => x.odMm!).sort((a, b) => b - a);

      if (isTrunking) {
        const fillPct = round2(randRange(rng, 25, 50));
        const sparePct = round2(randRange(rng, 0, 30));
        const input = makeContainmentInput(rng, 'trunking', { cables, fillPct, sparePct });
        const [maxW, maxH] = TRUNKING_SIZES[TRUNKING_SIZES.length - 1];
        const maxRuns = Math.min(6, odsDesc.length);
        const strictFit = canPackTrunking(odsDesc, maxRuns, maxW, maxH, fillPct - 1e-4, sparePct)
          || Array.from({ length: maxRuns }, (_, i) => i + 1).some((r) => canPackTrunking(odsDesc, r, maxW, maxH, fillPct - 1e-4, sparePct));
        const looseFit = Array.from({ length: maxRuns }, (_, i) => i + 1).some((r) => canPackTrunking(odsDesc, r, maxW, maxH, fillPct + 1e-4, sparePct));
        if (strictFit !== looseFit) continue;

        const res = calcContainment(input);
        const tag = `case ${c} trunking (ods=${JSON.stringify(odsDesc)}, fill=${fillPct}, spare=${sparePct}, strictFit=${strictFit})`;
        if (!strictFit) {
          expect(res.status, `${tag} fail`).toBe('fail');
          expect(res.widthMm, `${tag} width 0`).toBe(0);
          expect(res.heightMm, `${tag} height 0`).toBe(0);
          expect(res.runs, `${tag} runs 0`).toBe(0);
          expect(Boolean(res.noFit), `${tag} reason`).toBe(true);
        } else {
          expect(res.status, `${tag} fits`).not.toBe('fail');
          expect(res.widthMm, `${tag} width > 0`).toBeGreaterThan(0);
          expect(res.noFit, `${tag} no reason`).toBeUndefined();
        }
      } else {
        const customFill = rng() < 0.3 ? round2(randRange(rng, 25, 50)) : undefined;
        const input = makeContainmentInput(rng, 'conduit', { cables, conduitFillPct: customFill });
        const [, maxId] = CONDUIT_SIZES[CONDUIT_SIZES.length - 1];
        const maxRuns = Math.min(10, odsDesc.length);
        const strictFit = maxId >= odsDesc[0] * 1.1 + LIMIT_TOL
          && Array.from({ length: maxRuns }, (_, i) => i + 1).some((r) => canPackConduit(odsDesc, r, maxId - 1e-4, customFill));
        const looseFit = maxId >= odsDesc[0] * 1.1 - LIMIT_TOL
          && Array.from({ length: maxRuns }, (_, i) => i + 1).some((r) => canPackConduit(odsDesc, r, maxId + 1e-4, customFill));
        if (strictFit !== looseFit) continue;

        const res = calcContainment(input);
        const tag = `case ${c} conduit (ods=${JSON.stringify(odsDesc)}, fill=${customFill ?? 'auto'}, strictFit=${strictFit})`;
        if (!strictFit) {
          expect(res.status, `${tag} fail`).toBe('fail');
          expect(res.widthMm, `${tag} width 0`).toBe(0);
          expect(res.runs, `${tag} runs 0`).toBe(0);
          expect(Boolean(res.noFit), `${tag} reason`).toBe(true);
        } else {
          expect(res.status, `${tag} fits`).not.toBe('fail');
          expect(res.widthMm, `${tag} width > 0`).toBeGreaterThan(0);
          expect(res.noFit, `${tag} no reason`).toBeUndefined();
        }
      }
      checked += 1;
    }
    expect(checked).toBeGreaterThanOrEqual(MIN_CHECKED);
  });

  it('Rule 20: buried groundTempFactor, soilFactor, buriedGroupFactor, total product, and trench width', () => {
    const rng = makeRng(1020);
    let checked = 0;
    expect(groundTempFactor(20)).toBe(1);
    expect(soilFactor(2.5, false)).toBe(1);
    expect(soilFactor(2.5, true)).toBe(1);

    for (let c = 0; c < CASES; c++) {
      const t1 = round2(randRange(rng, 5, 48));
      const t2 = round2(t1 + randRange(rng, 0.5, 10));
      const tMid = round2((t1 + t2) / 2);
      const gt1 = groundTempFactor(t1);
      const gt2 = groundTempFactor(t2);
      const gtM = groundTempFactor(tMid);
      expect(gt2, `case ${c} temp mono`).toBeLessThanOrEqual(gt1 + 1e-12);
      expect(gtM, `case ${c} temp interp lo`).toBeGreaterThanOrEqual(Math.min(gt1, gt2) - 1e-12);
      expect(gtM, `case ${c} temp interp hi`).toBeLessThanOrEqual(Math.max(gt1, gt2) + 1e-12);

      const ducts = rng() < 0.5;
      const r1 = round2(randRange(rng, 0.3, 2.8));
      const r2 = round2(r1 + randRange(rng, 0.1, 0.8));
      const rMid = round2((r1 + r2) / 2);
      const sr1 = soilFactor(r1, ducts);
      const sr2 = soilFactor(r2, ducts);
      const srM = soilFactor(rMid, ducts);
      expect(sr2, `case ${c} soil mono`).toBeLessThanOrEqual(sr1 + 1e-12);
      expect(srM, `case ${c} soil interp lo`).toBeGreaterThanOrEqual(Math.min(sr1, sr2) - 1e-12);
      expect(srM, `case ${c} soil interp hi`).toBeLessThanOrEqual(Math.max(sr1, sr2) + 1e-12);

      const nCirc = randInt(rng, 1, 9);
      expect(buriedGroupFactor(nCirc + 1, ducts), `case ${c} group mono`).toBeLessThanOrEqual(buriedGroupFactor(nCirc, ducts));

      const input = makeContainmentInput(rng, 'trench', {
        cables: randomContainmentCables(rng, 1, 5, 10, 80, 3)
      });
      const res = calcContainment(input);
      const odsDesc = input.cables.flatMap((x) => Array.from({ length: x.qty }, () => x.odMm!)).sort((a, b) => b - a);
      const sumOd = odsDesc.reduce((a, b) => a + b, 0);
      const inner = input.spacing === 'touching'
        ? sumOd
        : input.spacing === '250mm'
          ? sumOd + 250 * (odsDesc.length - 1)
          : sumOd + odsDesc.slice(0, -1).reduce((a, d) => a + d, 0);
      const rawW = inner + 150;
      const tag = `case ${c} trench (spacing=${input.spacing}, ods=${JSON.stringify(odsDesc)})`;
      assertClose(res.soil!.total, res.soil!.temp * res.soil!.resistivity * res.soil!.group, `${tag} total`);
      // Skip rounding boundary within 1e-6 of a multiple of 50 mm.
      const rem50 = Math.abs(rawW - Math.round(rawW / 50) * 50);
      if (rem50 > LIMIT_TOL) {
        const expW = Math.max(300, Math.ceil(rawW / 50) * 50);
        expect(res.widthMm, `${tag} widthMm`).toBe(expW);
      }
      checked += 1;
    }
    expect(checked).toBeGreaterThanOrEqual(MIN_CHECKED);
  });

  it('Rule 21: duct bank counts, grid capacity, and 1.5x duct diameter check', () => {
    const rng = makeRng(1021);
    let checked = 0;
    for (let c = 0; c < CASES; c++) {
      // Include large ODs (> 134 mm) so 1.5x exceeds the largest 200 mm duct.
      const maxOd = c % 4 === 0 ? 180 : 90;
      const input = makeContainmentInput(rng, 'ducts', {
        cables: randomContainmentCables(rng, 1, 5, 10, maxOd, 3),
        groundTempC: 20,
        soilResistivity: 1.5
      });
      const res = calcContainment(input);
      const odsDesc = input.cables.flatMap((x) => Array.from({ length: x.qty }, () => x.odMm!)).sort((a, b) => b - a);
      const count = odsDesc.length;
      const expSpare = Math.max(1, Math.ceil(count * (input.sparePct / 100)));
      const expDucts = count + expSpare;
      const tag = `case ${c} (maxOd=${odsDesc[0]}, ductMm=${res.soil?.ductMm}, status=${res.status}, notes=${JSON.stringify(res.notes)})`;

      expect(res.runs, `${tag} ducts count`).toBe(expDucts);
      expect((res.soil?.rows ?? 0) * (res.soil?.cols ?? 0), `${tag} grid holds ducts`).toBeGreaterThanOrEqual(expDucts);
      if ((res.soil?.ductMm ?? 0) < odsDesc[0] * 1.5 - 1e-9) {
        expect(res.status, `${tag}: duct < 1.5 x maxOd passes`).toBe('warn');
        expect(res.notes.some((n) => /needs a duct of at least/i.test(n)), `${tag}: no note`).toBe(true);
      } else expect(res.notes.some((n) => /needs a duct of at least/i.test(n)), `${tag}: note without need`).toBe(false);
      checked += 1;
    }
    expect(checked).toBeGreaterThanOrEqual(MIN_CHECKED);
  });

  it('Rule 22: bad inputs never throw, never return ok with NaN/Infinity or undersized tray, and agree on fractional qty', () => {
    const rng = makeRng(1022);
    let checked = 0;
    const badNums = [NaN, 0, -1, -50];
    const allTypes: ContainmentType[] = ['tray', 'ladder', 'basket', 'trunking', 'conduit', 'trench', 'ducts'];

    for (let c = 0; c < CASES; c++) {
      if (c % 3 === 0) {
        // Fractional qty consistency on calcContainment and sizeRoute
        const fracQty = round2(randRange(rng, 1.1, 4.9));
        const od = round2(randRange(rng, 15, 50));
        const kg = round2(randRange(rng, 1, 8));
        const cIn = makeContainmentInput(rng, 'tray', {
          layout: 'touching',
          sparePct: 0,
          cables: [{ name: 'F', cores: 4, csaMm2: 35, qty: fracQty, odMm: od, kgPerM: kg }]
        });
        const cRes = calcContainment(cIn);
        const tagC = `case ${c} calcContainment fracQty=${fracQty} (count=${cRes.count}, sumOd=${cRes.sumOdMm}, kg=${cRes.kgPerM})`;
        assertClose(cRes.sumOdMm / od, cRes.count, `${tagC} width vs count`);
        assertClose(cRes.kgPerM / kg, cRes.count, `${tagC} weight vs count`);

        const sSettings = randomSettings(rng, { method: 'spacing', spacing: 'touching', sparePct: 0, includeEcc: false });
        const sRoute: TrayRoute = { id: 'r1', name: 'A', cables: [{ id: 'm0', cores: 4, csaMm2: 35, qty: fracQty, odMm: od, kgPerM: kg }] };
        const sPlan: TrayPlan = { routes: [sRoute], settings: sSettings, ods: TEST_ODS };
        const sRes = sizeRoute(makeProject([], sPlan), sPlan, sRoute);
        const tagS = `case ${c} sizeRoute fracQty=${fracQty} (count=${sRes.cableCount}, sumOd=${sRes.sumOdMm}, kg=${sRes.kgPerM})`;
        assertClose(sRes.sumOdMm / od, sRes.cableCount, `${tagS} width vs count`);
        assertClose(sRes.kgPerM / kg, sRes.cableCount, `${tagS} weight vs count`);
      } else if (c % 3 === 1) {
        // Bad inputs to calcContainment
        const type = pick(rng, allTypes);
        const field = randInt(rng, 0, 8);
        const bad = pick(rng, badNums);
        const input = makeContainmentInput(rng, type, {
          ...(field === 0 ? { cables: [{ name: 'B', cores: 4, csaMm2: bad, qty: 2, odMm: bad, kgPerM: 1 }] } : {}),
          ...(field === 1 ? { depthMm: bad } : {}),
          ...(field === 2 ? { fillPct: bad } : {}),
          ...(field === 3 ? { sparePct: bad } : {}),
          ...(field === 4 ? { maxWidthMm: bad } : {}),
          ...(field === 5 ? { burialDepthM: bad } : {}),
          ...(field === 6 ? { soilResistivity: bad } : {}),
          ...(field === 7 ? { groundTempC: bad } : {}),
          ...(field === 8 ? { cables: [{ name: 'B', cores: 4, csaMm2: 35, qty: bad, odMm: 20, kgPerM: 1 }] } : {})
        });
        const res = calcContainment(input);
        const tag = `case ${c} calcContainment bad (type=${type}, field=${field}, bad=${bad}, status=${res.status})`;
        if (res.status === 'ok') {
          const nums = [res.widthMm, res.heightMm, res.runs, res.fillPct, res.sumOdMm, res.areaMm2, res.kgPerM];
          if (res.sparePct !== undefined) nums.push(res.sparePct);
          if (res.soil) nums.push(res.soil.temp, res.soil.resistivity, res.soil.group, res.soil.total);
          expect(nums.every((x) => Number.isFinite(x)), `${tag}: non-finite in ${JSON.stringify(nums)}`).toBe(true);
          if ((type === 'tray' || type === 'ladder' || type === 'basket') && res.laid.length > 0 && Number.isFinite(res.laid[0])) {
            expect(res.widthMm, `${tag}: tray narrower than cable`).toBeGreaterThanOrEqual(res.laid[0] - 1e-6);
          }
        }
      } else {
        // Bad inputs to sizeRoute (including empty widths list)
        const field = randInt(rng, 0, 6);
        const bad = pick(rng, badNums);
        const settings = randomSettings(rng, {
          includeEcc: false,
          ...(field === 0 ? { depthMm: bad } : {}),
          ...(field === 1 ? { fillPct: bad, method: 'fill' } : {}),
          ...(field === 2 ? { sparePct: bad } : {}),
          ...(field === 3 ? { maxWidthMm: bad } : {}),
          ...(field === 4 ? { widths: [] } : {})
        });
        const cables: TrayCable[] = field === 5
          ? [{ id: 'b0', cores: 4, csaMm2: bad, qty: 2, odMm: bad, kgPerM: 1 }]
          : field === 6
            ? [{ id: 'b0', cores: 4, csaMm2: 35, qty: bad, odMm: 25, kgPerM: 1 }]
            : randomManualCables(rng, 1, 4);
        const route: TrayRoute = { id: 'r1', name: 'A', cables };
        const plan: TrayPlan = { routes: [route], settings, ods: TEST_ODS };
        const res = sizeRoute(makeProject([], plan), plan, route);
        const tag = `case ${c} sizeRoute bad (field=${field}, bad=${bad}, status=${res.status})`;
        if (res.status === 'ok') {
          const nums = [res.widthMm, res.tiers, res.depthMm, res.sumOdMm, res.occupiedMm, res.requiredMm, res.sparePctActual, res.fillPctActual, res.kgPerM];
          expect(nums.every((x) => Number.isFinite(x)), `${tag}: non-finite in ${JSON.stringify(nums)}`).toBe(true);
          if (res.laid.length > 0 && Number.isFinite(res.laid[0].odMm)) {
            expect(res.widthMm, `${tag}: tray narrower than cable`).toBeGreaterThanOrEqual(res.laid[0].odMm - 1e-6);
          }
        }
      }
      checked += 1;
    }
    expect(checked).toBeGreaterThanOrEqual(MIN_CHECKED);
  });
});

// ============================================================================
// Rules 23-25: Design CAD
// ============================================================================

const STATUS_RANK = { 'within-limit': 0, review: 1, overloaded: 2 } as const;

function makeTraySketch(id: string, pts: [number, number][], widthMm: number, route?: string): SketchItem {
  return { id, kind: 'pline', layer: 'E-TRAY', pts, tray: { widthMm, ...(route !== undefined ? { route } : {}) } };
}

function transformPt(p: [number, number], dx: number, dy: number, cos: number, sin: number): [number, number] {
  return [p[0] * cos - p[1] * sin + dx, p[0] * sin + p[1] * cos + dy];
}

function normalizeFittings(fittings: TrayFitting[]): string[] {
  return fittings.map((f) => `${f.kind}:${f.sizes.join(',')}:${f.angle ?? ''}`).sort();
}

describe('Rules 23-25: Design CAD', () => {
  it('Rule 23: checkLvContainment statuses, unassigned/unknown routes, issues count, and width monotonicity', () => {
    const rng = makeRng(1023);
    let checked = 0;
    for (let c = 0; c < CASES; c++) {
      const settings = randomSettings(rng, { includeEcc: false, sparePct: round2(randRange(rng, 10, 40)), fillPct: round2(randRange(rng, 25, 55)) });
      const cables = randomManualCables(rng, 1, 8);
      const routeA: TrayRoute = { id: 'rA', name: 'A', cables };
      const routeEmpty: TrayRoute = { id: 'rE', name: 'E', cables: [] };
      const plan: TrayPlan = { routes: [routeA, routeEmpty], settings, ods: TEST_ODS };
      const project = makeProject([], plan);

      // Compute route A metrics by hand.
      const items = ownExpandRoute(project, plan, routeA);
      const odsDesc = items.map((x) => x.odMm).sort((a, b) => b - a);
      const area = odsDesc.reduce((a, d) => a + circleArea(d), 0);
      const occupied = settings.method === 'fill'
        ? area / ((settings.fillPct / 100) * settings.depthMm)
        : tierOccupiedWidth(odsDesc, settings.spacing, settings.spacingMm);
      const required = occupied * (1 + settings.sparePct / 100);

      const w1 = pick(rng, [50, 75, 100, 150, 200, 300, 400, 500, 600, 750, 900]);
      const w2 = w1 + pick(rng, [50, 100, 150, 200]);
      const segs: SketchItem[] = [
        makeTraySketch('s1', [[0, 0], [5000, 0]], w1, 'A'),
        makeTraySketch('s2', [[0, 1000], [5000, 1000]], w2, 'A'),
        makeTraySketch('s3', [[0, 2000], [5000, 2000]], 300, ''),
        makeTraySketch('s4', [[0, 3000], [5000, 3000]], 300, 'UNKNOWN'),
        makeTraySketch('s5', [[0, 4000], [5000, 4000]], 300, 'E')
      ];
      const res = checkLvContainment(project, segs);
      const tag = `case ${c} (w1=${w1}, w2=${w2}, occ=${occupied}, req=${required})`;

      expect(res.segments[2].status, `${tag} unassigned`).toBe('unassigned');
      expect(res.segments[3].status, `${tag} unknown`).toBe('unassigned');
      expect(res.segments[4].status, `${tag} empty route review`).toBe('review');
      expect(res.issues, `${tag} issues count`).toBe(res.segments.filter((s) => s.status !== 'within-limit').length);

      const r1 = res.segments[0].status as keyof typeof STATUS_RANK;
      const r2 = res.segments[1].status as keyof typeof STATUS_RANK;
      expect(STATUS_RANK[r2], `${tag} wider never worse`).toBeLessThanOrEqual(STATUS_RANK[r1]);

      const checkSeg = (w: number, seg: typeof res.segments[number]) => {
        const fill = (area / (w * settings.depthMm)) * 100;
        assertClose(seg.fillPct!, fill, `${tag} fillPct`);
        if (Math.abs(w - occupied) <= LIMIT_TOL * Math.max(1, occupied)) return false;
        if (Math.abs(w - required) <= LIMIT_TOL * Math.max(1, required)) return false;
        if (Math.abs(fill - settings.fillPct) <= LIMIT_TOL * Math.max(1, settings.fillPct)) return false;
        const expStatus = w < occupied || w < odsDesc[0] || fill > settings.fillPct
          ? 'overloaded'
          : w < required || odsDesc[0] > settings.depthMm
            ? 'review'
            : 'within-limit';
        expect(seg.status, `${tag} w=${w} notes=${JSON.stringify(seg.notes)}`).toBe(expStatus);
        return true;
      };
      const ok1 = checkSeg(w1, res.segments[0]);
      const ok2 = checkSeg(w2, res.segments[1]);
      if (ok1 && ok2) checked += 1;
    }
    expect(checked).toBeGreaterThanOrEqual(MIN_CHECKED);
  });

  it('Rule 24: pullCadTrays/applyCadTrays idempotence, A-B path, square crossing ignored, mm/m equivalence, piece order/dir invariance', () => {
    const rng = makeRng(1024);
    let checked = 0;
    for (let c = 0; c < CASES; c++) {
      const lenA = round2(randRange(rng, 5, 18)); // metres
      const lenB = round2(randRange(rng, 5, 18));
      const x0 = round2(randRange(rng, 0, 20));
      const y0 = round2(randRange(rng, 0, 20));
      const off = round2(randRange(rng, -0.25, 0.25)); // within 0.5 m tolerance

      // Tray A runs +X from (x0, y0) to (x0 + lenA, y0).
      // Tray B runs +Y from (x0 + lenA, y0) to (x0 + lenA, y0 + lenB).
      // Tray C crosses tray A squarely at x = x0 + lenA * 0.5, running vertically for 10 m.
      const xMid = x0 + lenA * 0.5;
      const trayA: [number, number][] = [[x0, y0], [x0 + lenA, y0]];
      const trayB: [number, number][] = [[x0 + lenA, y0], [x0 + lenA, y0 + lenB]];
      const trayC: [number, number][] = [[xMid, y0 - 5], [xMid, y0 + 5]];

      // Cable split into 3 pieces along A then B (crossing C squarely).
      const p0: [number, number] = [x0 - 0.8, y0];
      const p1: [number, number] = [x0 + lenA * 0.4, y0 + off];
      const p2: [number, number] = [x0 + lenA, y0 + off];
      const p3: [number, number] = [x0 + lenA + off, y0 + lenB * 0.5];
      const p4: [number, number] = [x0 + lenA + off, y0 + lenB + 0.6];
      const piecesM: [number, number][][] = [[p0, p1], [p1, p2], [p2, p3, p4]];

      const scale = (pts: [number, number][], k: number): [number, number][] => pts.map(([x, y]) => [x * k, y * k]);
      const planM: CadTrayPlan = {
        units: 6, // metres
        trays: [
          { name: 'A', points: trayA, length: lenA },
          { name: 'B', points: trayB, length: lenB },
          { name: 'C', points: trayC, length: 10 }
        ],
        routes: piecesM.map((points) => ({ feederId: 'F1', points }))
      };
      const planMm: CadTrayPlan = {
        units: 4, // millimetres
        trays: [
          { name: 'A', points: scale(trayA, 1000), length: lenA * 1000 },
          { name: 'B', points: scale(trayB, 1000), length: lenB * 1000 },
          { name: 'C', points: scale(trayC, 1000), length: 10000 }
        ],
        routes: piecesM.map((points) => ({ feederId: 'F1', points: scale(points, 1000) }))
      };

      const makeCadProject = (): Project => makeProject(
        [makeFeeder('F1', { trayRoute: undefined })],
        emptyTrayPlan(),
        { boards: [{ id: 'MDB', name: 'MDB', sourceKva: 1000, sourceImpedancePct: 5, planPoint: { x: p0[0], y: p0[1] } }] }
      );

      const tag = `case ${c} (lenA=${lenA}, lenB=${lenB})`;
      const pullMm = pullCadTrays(makeCadProject(), planMm);
      const pullM = pullCadTrays(makeCadProject(), planM);

      // Cable along A then B gets A-B, and NOT C (square crossing).
      expect(pullMm.feeders.length, `${tag} 1 feeder proposal`).toBe(1);
      expect(pullMm.feeders[0].proposed, `${tag} path A-B`).toBe('A-B');
      expect(pullM.feeders[0].proposed, `${tag} m path A-B`).toBe('A-B');

      // Same lengths in mm and m.
      expect(pullMm.lengths.map((l) => [l.name, l.proposedM]), `${tag} mm vs m lengths`)
        .toEqual(pullM.lengths.map((l) => [l.name, l.proposedM]));

      // Apply then pull again proposes nothing.
      const applied = applyCadTrays(makeCadProject(), pullMm.feeders, pullMm.lengths);
      const pullAgain = pullCadTrays(applied, planMm);
      expect(pullAgain.feeders, `${tag} idempotent feeders`).toEqual([]);
      expect(pullAgain.lengths, `${tag} idempotent lengths`).toEqual([]);

      // Shuffled order and reversed directions of pieces give the same path when source board is known.
      const scrambled = shuffle(rng, piecesM).map((pts) => (rng() < 0.5 ? [...pts].reverse() : pts));
      const planScrambled: CadTrayPlan = {
        ...planMm,
        routes: scrambled.map((points) => ({ feederId: 'F1', points: scale(points, 1000) }))
      };
      const pullScrambled = pullCadTrays(makeCadProject(), planScrambled);
      expect(pullScrambled.feeders[0]?.proposed, `${tag} scrambled path`).toBe('A-B');
      checked += 1;
    }
    expect(checked).toBeGreaterThanOrEqual(MIN_CHECKED);
  });

  it('Rule 25: trayFittings rigid-motion & reversal invariance, elementary joints, and no duplicate joints', () => {
    const rng = makeRng(1025);
    let checked = 0;
    const widths = [100, 150, 200, 300, 450, 600];
    for (let c = 0; c < CASES; c++) {
      const wMain = pick(rng, widths);
      const wOther = pick(rng, widths.filter((w) => w !== wMain));
      const l1 = round2(randRange(rng, 1500, 5000));
      const l2 = round2(randRange(rng, 1500, 5000));
      const l3 = round2(randRange(rng, 1500, 5000));
      const tag = `case ${c} (wMain=${wMain}, wOther=${wOther})`;

      // Elementary checks:
      // 1) Straight run cut in two -> 0 fittings
      const straight = [
        makeTraySketch('st1', [[0, 0], [l1, 0]], wMain),
        makeTraySketch('st2', [[l1, 0], [l1 + l2, 0]], wMain)
      ];
      expect(trayFittings(straight, 1).fittings, `${tag} straight cut`).toEqual([]);

      // 2) Two runs at a right angle -> 1 bend (90 deg)
      const rightAngle = [
        makeTraySketch('ra1', [[0, 0], [l1, 0]], wMain),
        makeTraySketch('ra2', [[l1, 0], [l1, l2]], wMain)
      ];
      const raFit = trayFittings(rightAngle, 1).fittings;
      expect(raFit.length, `${tag} right angle count`).toBe(1);
      expect(raFit[0].kind, `${tag} right angle kind`).toBe('bend');
      expect(raFit[0].angle, `${tag} right angle 90`).toBe(90);

      // 3) Run ending on another's side -> 1 tee
      const bx = l1 * randRange(rng, 0.25, 0.75);
      const teeItems = [
        makeTraySketch('tm', [[0, 0], [l1, 0]], wMain),
        makeTraySketch('tb', [[bx, wMain * 0.2], [bx, l2]], wOther)
      ];
      const teeFit = trayFittings(teeItems, 1).fittings;
      expect(teeFit.length, `${tag} tee count`).toBe(1);
      expect(teeFit[0].kind, `${tag} tee kind`).toBe('tee');

      // 4) Different widths in line -> 1 reducer
      const redItems = [
        makeTraySketch('rd1', [[0, 0], [l1, 0]], wMain),
        makeTraySketch('rd2', [[l1, 0], [l1 + l2, 0]], wOther)
      ];
      const redFit = trayFittings(redItems, 1).fittings;
      expect(redFit.length, `${tag} reducer count`).toBe(1);
      expect(redFit[0].kind, `${tag} reducer kind`).toBe('reducer');

      // 5) Composite layout: invariant to translation, rotation, and reversing runs; no joint counted twice.
      const composite: SketchItem[] = [
        makeTraySketch('m1', [[0, 0], [l1, 0]], wMain, 'A'),
        makeTraySketch('m2', [[l1, 0], [l1 + l2, 0]], wOther, 'A'), // reducer at (l1, 0)
        makeTraySketch('m3', [[l1 + l2, 0], [l1 + l2, l3]], wOther, 'B'), // 90 deg bend at (l1+l2, 0)
        makeTraySketch('m4', [[bx, 0], [bx, -l2]], wOther, 'C') // tee at (bx, 0)
      ];
      const base = trayFittings(composite, 1).fittings;
      const baseNorm = normalizeFittings(base);
      expect(base.length, `${tag} composite 3 fittings`).toBe(3);

      // No joint counted twice (distinct positions).
      for (let i = 0; i < base.length; i++) {
        for (let j = i + 1; j < base.length; j++) {
          const d = Math.hypot(base[i].at[0] - base[j].at[0], base[i].at[1] - base[j].at[1]);
          expect(d, `${tag} duplicate joint`).toBeGreaterThan(1);
        }
      }

      // Translate + rotate by random angle + reverse random subset of runs.
      const dx = randRange(rng, -10000, 10000);
      const dy = randRange(rng, -10000, 10000);
      const ang = randRange(rng, 0, Math.PI * 2);
      const cos = Math.cos(ang);
      const sin = Math.sin(ang);
      const transformed = composite.map((it) => {
        const pts = it.pts.map((p) => transformPt(p, dx, dy, cos, sin));
        return { ...it, pts: rng() < 0.5 ? pts.reverse() : pts };
      });
      const transNorm = normalizeFittings(trayFittings(transformed, 1).fittings);
      expect(transNorm, `${tag} transform invariance`).toEqual(baseNorm);
      checked += 1;
    }
    expect(checked).toBeGreaterThanOrEqual(MIN_CHECKED);
  });
});
