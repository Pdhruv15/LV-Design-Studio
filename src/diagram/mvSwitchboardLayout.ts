import { gridFaultMva } from '../calc/electrical';
import { mvSourceGridId, mvSourcesOf } from '../calc/mvSources';
import { scStudyOf } from '../calc/scFromSld';
import type { GridSource, MvSource, MvSourceKind, Project } from '../types';
import { textWidth } from './panelLabels';

/** Vertical room added above the MV ring (or 11 kV distribution line) when an MV switchboard is drawn. */
export const MV_SWB_DY = 248;

/** Horizontal margin left of the ring's left edge (L) reserved for the switchboard's left wall (`L - 60`). */
export const SWB_LEFT_OFFSET = 60;

/** Y coordinates of the MV switchboard band (drawing units from the top of the SLD, y = 0..MV_SWB_DY). */
export const SWB_ROWS = {
  /** Source symbol centre; keeps PV sun arrows (top at 29) and titles well clear of the top edge and canvas chips. */
  srcY: 48,
  nameY: 40,
  ratingY: 54,
  /** Step-up transformer symbol centre (spans 88..112 at switch scale). */
  txY: 100,
  /** Switchboard enclosure top and bottom (24 units above the shifted substation frame top at 8 + MV_SWB_DY = 256). */
  boxTop: 136,
  cbTop: 144,
  cbCy: 156,
  cbBottom: 168,
  busY: 184,
  /** Ring feeder breaker below Section A. */
  ringCbTop: 192,
  ringCbCy: 204,
  ringCbBottom: 216,
  /** Bus section title and Ik″ fault label below the busbar (clear of all breakers). */
  busLabelY: 202,
  busFaultY: 216,
  boxBottom: 232,
  titleY: 246
} as const;

const B = 12, M = 11, S = 10;
const COL_GAP = 22;
const COUPLER_W = 56;
const OFF_BADGE_REACH = 46; // x + 12 to x + 42 plus margin

export interface MvBusFault {
  ikMaxKa: number;
  ikMinKa?: number;
}

export interface MvSourceColGeom {
  source: MvSource;
  x: number;
  /** Left and right horizontal extent of the column (for non-overlapping hit testing). */
  x1: number;
  x2: number;
  section: 'A' | 'B';
  name: string;
  ratingText: string;
  stepUpLines: string[];
  off: boolean;
  /** Optional dashed frame around a multi-unit generator synchronising panel. */
  syncBox?: { x1: number; x2: number; y1: number; y2: number };
}

export interface MvBusSectionGeom {
  section: 'A' | 'B';
  x1: number;
  x2: number;
  labelX: number;
  faultText?: string;
}

export interface MvCouplerGeom {
  x: number;
  x1: number;
  x2: number;
  open: boolean;
}

export interface MvSwitchboardGeom {
  source?: GridSource;
  title: string;
  /** Outer switchboard enclosure x bounds. */
  x1: number;
  x2: number;
  /** Rightmost extent of the switchboard and all source labels above it. */
  right: number;
  grid: {
    x: number;
    off: boolean;
    labels: { text: string; b?: boolean }[];
  };
  /** Where the ring feeder leaves Section A downward. */
  ringFeedX: number;
  /** Y coordinate of the ring (or 11 kV line) the feeder drops into. */
  ringY: number;
  busA: MvBusSectionGeom;
  busB?: MvBusSectionGeom;
  coupler?: MvCouplerGeom;
  sources: MvSourceColGeom[];
}

/** MV sources belonging to one grid source (or to the implicit MV bus when no grid source is recorded). */
export function mvSourcesForGrid(project: Pick<Project, 'mvSources' | 'gridSources'>, grid?: GridSource): MvSource[] {
  const all = mvSourcesOf(project);
  if (!all.length) return [];
  return all.filter((s) => mvSourceGridId(project, s) === grid?.id);
}

/** Rating label of an MV source: "N × kVA kVA" (or "kVA kVA" for one set), with ", N+1" when nPlusOne is set. */
export function mvSourceRatingText(s: Pick<MvSource, 'kva' | 'units' | 'nPlusOne'>): string {
  const u = typeof s.units === 'number' && Number.isFinite(s.units) && s.units > 1 ? Math.round(s.units) : 1;
  const base = u > 1 ? `${u} × ${s.kva} kVA` : `${s.kva} kVA`;
  return s.nPlusOne ? `${base}, N+1` : base;
}

/** Step-up transformer label lines ("kVA · Z %" and optional "lvKv / mvKv kV") when stepUp is set. */
export function mvStepUpLines(s: Pick<MvSource, 'stepUp'>, gridKv?: number): string[] {
  if (!s.stepUp || !(s.stepUp.kva > 0)) return [];
  const z = Number.isFinite(s.stepUp.zPct) ? `${+s.stepUp.zPct.toFixed(1)} %` : '— %';
  const lines = [`${s.stepUp.kva} kVA · ${z}`];
  if (s.stepUp.lvKv > 0 && gridKv && gridKv > 0) lines.push(`${s.stepUp.lvKv} / ${gridKv} kV`);
  return lines;
}

/** Bus section fault current text ("Ik″ max / min kA", or "Ik″ max kA" when min is absent). */
export function formatBusFault(f?: MvBusFault): string | undefined {
  if (!f || !Number.isFinite(f.ikMaxKa)) return undefined;
  return f.ikMinKa !== undefined && Number.isFinite(f.ikMinKa)
    ? `Ik″ ${f.ikMaxKa.toFixed(1)} / ${f.ikMinKa.toFixed(1)} kA`
    : `Ik″ ${f.ikMaxKa.toFixed(1)} kA`;
}

/** MV bus Ik″ max / min (kA) for sections A and B of a grid source, from the short-circuit sketch solver.
 * Returns undefined for a bus fed by an infinite grid (no faultMva / faultKa entered) or with no active sources. */
export function mvBusFaults(project: Project, grid?: GridSource): { a?: MvBusFault; b?: MvBusFault } {
  if (!grid || !mvSourcesForGrid(project, grid).length) return {};
  const study = scStudyOf(project);
  const finiteKa = (v: number | undefined): number | undefined =>
    typeof v === 'number' && Number.isFinite(v) && v > 0 && v < 1e5 ? v : undefined;
  const toFault = (id: string, infinite: boolean): MvBusFault | undefined => {
    if (infinite) return undefined;
    const bus = study.solution.buses.find((b) => b.id === id);
    const ikMaxKa = finiteKa(bus?.ikMaxKa);
    if (ikMaxKa === undefined) return undefined;
    const ikMinKa = finiteKa(bus?.ikMinKa);
    return ikMinKa !== undefined ? { ikMaxKa, ikMinKa } : { ikMaxKa };
  };
  const gridInfinite = !grid.off && gridFaultMva(grid) === undefined;
  const gridIncluded = !!grid.off || study.sketch.sources.some((s) => s.id === grid.id);
  const a = gridIncluded ? toFault(`MV:${grid.id}`, gridInfinite) : undefined;
  const b = grid.couplerOpen ? toFault(`MV:${grid.id}:B`, false) : a;
  return { a, b };
}

/** Left overhang of a source symbol from its column x (wind turbine blades and PV sun arrows extend left). */
function leftOverhang(kind: MvSourceKind, syncBox: boolean): number {
  if (kind === 'wind') return 32;
  if (kind === 'pv') return 28;
  if (kind === 'battery') return 22;
  return syncBox ? 18 : 14;
}

/** Layout geometry of one MV switchboard above its ring, anchored so the ring feeder drops at `anchorX`.
 * Returns undefined when the grid source has no MV sources. */
export function mvSwitchboardGeom(
  project: Project,
  grid: GridSource | undefined,
  anchorX: number,
  ringY: number,
  gridLabels: { text: string; b?: boolean }[],
  faults?: { a?: MvBusFault; b?: MvBusFault }
): MvSwitchboardGeom | undefined {
  const all = mvSourcesForGrid(project, grid);
  if (!all.length) return undefined;

  const secA = all.filter((s) => s.section !== 'B');
  const secB = all.filter((s) => s.section === 'B');
  const kv = grid?.kv;
  const gridOff = !!grid?.off;

  const ringFeedX = anchorX;
  const gridX = ringFeedX;
  const x1 = ringFeedX - 36;
  const busAX1 = x1 + 18;

  const gridLabelW = Math.max(0, ...gridLabels.map((r) => textWidth(r.text, r.b ? B : M, r.b)));
  const gridRightReach = Math.max(18 + gridLabelW, gridOff ? OFF_BADGE_REACH : 24);

  const measureSource = (s: MvSource) => {
    const name = s.name.trim() || s.id;
    const ratingText = mvSourceRatingText(s);
    const stepUpLines = mvStepUpLines(s, kv);
    const multiGen = s.kind === 'generator' && typeof s.units === 'number' && s.units > 1;
    const topW = Math.max(textWidth(name, B, true), textWidth(ratingText, M));
    const stepW = stepUpLines.length ? Math.max(...stepUpLines.map((t) => textWidth(t, S))) : 0;
    const rightReach = Math.max(18 + topW + (multiGen ? 8 : 0), stepW ? 16 + stepW : 0, s.off ? OFF_BADGE_REACH : 24);
    return { source: s, name, ratingText, stepUpLines, multiGen, topW, left: leftOverhang(s.kind, multiGen), rightReach };
  };

  const sources: MvSourceColGeom[] = [];
  let prevX = gridX;
  let prevRight = gridRightReach;
  let lastSecAX = gridX;
  let lastSecAOff = gridOff;

  for (const s of secA) {
    const m = measureSource(s);
    const x = prevX + prevRight + COL_GAP + m.left;
    sources.push({
      source: s, x, x1: x - m.left, x2: x + m.rightReach, section: 'A', name: m.name, ratingText: m.ratingText, stepUpLines: m.stepUpLines, off: !!s.off,
      ...(m.multiGen ? { syncBox: { x1: x - 16, x2: x + 18 + m.topW + 8, y1: 24, y2: 68 } } : {})
    });
    prevX = x;
    prevRight = m.rightReach;
    lastSecAX = x;
    lastSecAOff = !!s.off;
  }

  const faultTextA = formatBusFault(faults?.a);
  const busALabelX = ringFeedX + 24;
  const busALabelW = Math.max(textWidth('BUS A', 10.5, true), faultTextA ? textWidth(faultTextA, S) : 0);
  const minBusAX2 = Math.max(lastSecAX + (lastSecAOff ? OFF_BADGE_REACH : 24), busALabelX + busALabelW + 14);

  let busAX2 = minBusAX2;
  let busB: MvBusSectionGeom | undefined;
  let coupler: MvCouplerGeom | undefined;
  let maxLabelRight = prevX + prevRight;

  if (secB.length) {
    const measuredB = secB.map(measureSource);
    const firstB = measuredB[0];
    const firstBX = Math.max(minBusAX2 + COUPLER_W + 24, prevX + prevRight + COL_GAP + firstB.left);
    const busBX1 = firstBX - 24;
    busAX2 = busBX1 - COUPLER_W;
    coupler = { x: (busAX2 + busBX1) / 2, x1: busAX2, x2: busBX1, open: !!grid?.couplerOpen };

    let bx = firstBX;
    let bPrevRight = firstB.rightReach;
    let lastBX = firstBX;
    let lastBOff = !!firstB.source.off;
    measuredB.forEach((m, i) => {
      if (i > 0) bx = bx + bPrevRight + COL_GAP + m.left;
      sources.push({
        source: m.source, x: bx, x1: bx - m.left, x2: bx + m.rightReach, section: 'B', name: m.name, ratingText: m.ratingText, stepUpLines: m.stepUpLines, off: !!m.source.off,
        ...(m.multiGen ? { syncBox: { x1: bx - 16, x2: bx + 18 + m.topW + 8, y1: 24, y2: 68 } } : {})
      });
      bPrevRight = m.rightReach;
      lastBX = bx;
      lastBOff = !!m.source.off;
    });

    const faultTextB = formatBusFault(faults?.b);
    const busBLabelX = busBX1 + 10;
    const busBLabelW = Math.max(textWidth('BUS B', 10.5, true), faultTextB ? textWidth(faultTextB, S) : 0);
    const busBX2 = Math.max(lastBX + (lastBOff ? OFF_BADGE_REACH : 24), busBLabelX + busBLabelW + 14);
    busB = { section: 'B', x1: busBX1, x2: busBX2, labelX: busBLabelX, ...(faultTextB ? { faultText: faultTextB } : {}) };
    maxLabelRight = Math.max(maxLabelRight, lastBX + bPrevRight);
  }

  const busA: MvBusSectionGeom = { section: 'A', x1: busAX1, x2: busAX2, labelX: busALabelX, ...(faultTextA ? { faultText: faultTextA } : {}) };
  const title = `MV Switchboard${kv ? ` · ${kv} kV` : ''}`;
  const titleRight = ringFeedX + 10 + textWidth(title, S) + 8;
  const x2 = (busB ? busB.x2 : busA.x2) + 18;
  const right = Math.max(x2, maxLabelRight + 8, titleRight);

  return {
    source: grid,
    title,
    x1,
    x2,
    right,
    grid: { x: gridX, off: gridOff, labels: gridLabels },
    ringFeedX,
    ringY,
    busA,
    ...(busB ? { busB } : {}),
    ...(coupler ? { coupler } : {}),
    sources
  };
}

/** Sheet fingerprint key for a grid source's MV switchboard and off/coupler state.
 * Undefined when the grid source has no MV sources and neither off nor couplerOpen is set. */
export function mvSwitchboardSheetKey(project: Pick<Project, 'mvSources' | 'gridSources'>, grid?: GridSource): unknown {
  const srcs = mvSourcesForGrid(project, grid);
  if (!srcs.length && !grid?.off && !grid?.couplerOpen) return undefined;
  return [
    grid?.id ?? null,
    !!grid?.off,
    !!grid?.couplerOpen,
    srcs.map((s) => [
      s.id, s.name, s.kind, s.section ?? 'A', s.kva, s.units ?? 1, !!s.nPlusOne,
      s.stepUp ? [s.stepUp.kva, s.stepUp.zPct, s.stepUp.lvKv] : null,
      !!s.off
    ])
  ];
}
