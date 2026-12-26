import type { MvLoop, MvLoopSection } from '../types';
import { getCable } from './cableTable';
import { AL_R20_OHM_PER_KM, ALUMINIUM_ALPHA, COPPER_ALPHA } from './cableFamily';
import { addZ, C_MV, faultCurrentKA, parallelZ, resistanceFactor, zMagnitude, type Impedance } from './electrical';

/** Cable sections of an MV loop: the current in each section (normal running and with any one other section out) and
 * the fault level at each point of the loop. A closed ring is split by the cable impedances, an open ring at its
 * normally open point, a radial feeder runs one way. Loads are currents at nominal voltage with both ends on the same
 * busbar; charging current, losses and voltage drop are left out. */

export type MvRingType = 'open' | 'closed' | 'radial';
export type MvMetal = 'cu' | 'al';
export interface MvCable { csaMm2: number; metal: MvMetal }

export const MV_CABLE_SIZES = [95, 120, 150, 185, 240, 300];
/** Typical reactance (ohm/km) of three-core 11 kV XLPE cable at 50 Hz, worked out from conductor size and core spacing:
 * L = 0.05 + 0.2 ln(D / r) mH/km, D = conductor diameter + 10 mm. Check with the manufacturer. */
export const MV_CABLE_X_OHM_PER_KM: Record<number, number> = { 95: 0.098, 120: 0.095, 150: 0.092, 185: 0.09, 240: 0.087, 300: 0.084 };
/** Conductor temperature for the load split (°C); maximum fault currents use 20 °C. */
const LOAD_TEMP_C = 90;

export const mvCableText = (c: MvCable) => `${c.csaMm2} mm² ${c.metal === 'al' ? 'Al' : 'Cu'}`;

/** A cable picked from the list, e.g. "240 mm² Al"; undefined when it is not one of them. */
export function mvCableOf(text: string): MvCable | undefined {
  const m = text.trim().match(/^(\d+)\s*(?:mm²|mm2)?\s*(cu|al)$/i);
  return m && MV_CABLE_SIZES.includes(Number(m[1])) ? { csaMm2: Number(m[1]), metal: m[2].toLowerCase() as MvMetal } : undefined;
}

/** Words that may stand around the size in a loop's cable text without changing what the cable is. */
const CABLE_WORDS = /(?:\b(?:cu|copper|al|alu|aluminium|aluminum|xlpe|pvc|pe|mdpe|hdpe|lsf|lszh|lsoh|swa|awa|sta|armoured|armored|cable|conductor)\b|[\s/,;+()-])/g;

/** "3C", "3-core", "1 × 3C", "1C", "3 × 1C": one cable per phase. */
const CORE_TEXT = String.raw`(?:(?:1\s*[x×]\s*)?3\s*-?\s*c(?:ores?)?\b|(?:3\s*[x×]\s*)?1\s*-?\s*c(?:ores?)?\b)`;
const CORES = new RegExp(String.raw`(?<![\d.])${CORE_TEXT}`);
/** The size with its unit, and the cores before it when named there (also "3 ×"). */
const SIZE = new RegExp(String.raw`(?<![\d.])((?:${CORE_TEXT}|3(?=\s*[x×]))\s*[x×]?\s*)?(?<![\d.])(\d+)\s*(?:mm²|mm2|sq\.?\s?mm\b|mm\^2)`);

/** The size and metal named by a loop's free cable text. Accepted: one size on the list with its unit and one metal,
 * optionally the cores (before the size or after it), the voltage and the usual insulation and armour words.
 * Anything else (a second size, a number of cables, a screen) is unclear: neither size nor metal is ever guessed. */
export function parseLoopCable(text: string | undefined): MvCable | undefined {
  // A voltage says nothing about the conductor: "11 kV", "6.35/11 kV", "6.35/11(12) kV".
  const t = (text ?? '').toLowerCase().replace(/(?:\d+(?:\.\d+)?\s*\/\s*)?\d+(?:\.\d+)?\s*(?:\(\s*\d+(?:\.\d+)?\s*\)\s*)?kv\b/g, ' ');
  const cu = /\b(cu|copper)\b/.test(t), al = /\b(al|alu|aluminium|aluminum)\b/.test(t);
  if (cu === al) return undefined;
  const m = t.match(SIZE);
  if (!m) return undefined;
  let rest = `${t.slice(0, m.index)} ${t.slice(m.index! + m[0].length)}`;
  // The cores may follow the size instead ("240 mm² Cu 3C"), but are named once.
  if (!m[1]) rest = rest.replace(CORES, ' ');
  const csaMm2 = Number(m[2]);
  return !rest.replace(CABLE_WORDS, '') && MV_CABLE_SIZES.includes(csaMm2) ? { csaMm2, metal: al ? 'al' : 'cu' } : undefined;
}

/** R at 20 °C and typical X (ohm/km) of a cable. */
export function mvCableData(c: MvCable): { r: number; x: number } {
  return { r: c.metal === 'al' ? AL_R20_OHM_PER_KM[c.csaMm2] : getCable(c.csaMm2).rOhmPerKm20C, x: MV_CABLE_X_OHM_PER_KM[c.csaMm2] };
}

/** A load current (A, as a phasor) at `kv` from its kW and kvar. */
export const loadCurrent = (kw: number, kvar: number, kv: number): Impedance => ({ r: kw / (Math.sqrt(3) * kv), x: -kvar / (Math.sqrt(3) * kv) });

/** The stored section for each pair of neighbouring ends, in ring order. A pair matches in its own direction first,
 * then reversed (not when the reversed pair is itself a section, as on a ring with one RMU). */
export function matchSections(stored: readonly MvLoopSection[], ends: readonly (readonly [string, string])[]): (MvLoopSection | undefined)[] {
  const has = (a: string, b: string) => ends.some(([f, t]) => f === a && t === b);
  return ends.map(([from, to]) => stored.find((s) => s.from === from && s.to === to)
    ?? (has(to, from) ? undefined : stored.find((s) => s.from === to && s.to === from)));
}

/** The pairs of neighbouring ends of a loop through `points`; '' is the supply. A radial feeder has no return. */
export function sectionEnds(points: readonly string[], type: MvRingType): [string, string][] {
  const ends = ['', ...points, ...(type === 'radial' ? [] : [''])];
  return ends.slice(1).map((to, i) => [ends[i], to]);
}

export interface MvRingInput {
  type: MvRingType;
  /** The points of the loop in order: its RMUs and the transformers with no RMU. */
  points: { name: string; load: Impedance }[];
  sections?: readonly MvLoopSection[];
  cable?: string;
  ratedA?: number;
  lengthM?: number;
  /** Open ring: the section that is open (0 = the first), when exactly one N/O is set. */
  openSection?: number;
  /** Radial: the number of points still fed. */
  fed?: number;
  /** Radial: the changeover cases (a feeder or a supply out): the load at each point in that case. */
  cases?: readonly { name: string; loads: readonly Impedance[] }[];
  /** A normally open point set on a closed ring: no currents. */
  closedNop?: boolean;
  /** The grid supply at MV (ohm) and its voltage, for the fault level at each point. */
  supply?: { z: Impedance; kv: number };
}

export interface MvRingSection {
  from: string;
  to: string;
  stored?: MvLoopSection;
  /** The section's cable, chosen or the loop's; undefined when neither is clear. */
  cable?: MvCable;
  /** Typed, or the equal share; undefined while lengths are missing. */
  lengthM?: number;
  rOhmPerKm?: number;
  xOhmPerKm?: number;
  ratedA?: number;
  currentA?: number;
  worstA?: number;
  /** Radial with a changeover: the case that set `worstA`; absent when normal running is the highest. */
  worstCase?: string;
  pct?: number;
}

export interface MvRingResult {
  /** Why something is missing. What needs neither cable nor length is still worked out: the worst current, and the
   * current of an open ring or radial feeder. */
  problem?: 'cable' | 'lengths' | 'no-length' | 'closed-nop';
  sections: MvRingSection[];
  typedM: number;
  blanks: number;
  shareM?: number;
  /** The sum of the lengths used. */
  totalM?: number;
  /** Every section typed, and their sum is not the loop's length. */
  differs: boolean;
  /** Fault level (kA) at each point from the grid, normal running. */
  faultKa: (number | undefined)[];
}

const ZERO: Impedance = { r: 0, x: 0 };
const sum = (zs: readonly Impedance[]) => zs.reduce(addZ, ZERO);
const mul = (a: Impedance, b: Impedance): Impedance => ({ r: a.r * b.r - a.x * b.x, x: a.r * b.x + a.x * b.r });
const sub = (a: Impedance, b: Impedance): Impedance => ({ r: a.r - b.r, x: a.x - b.x });
const div = (a: Impedance, b: Impedance): Impedance => { const m = b.r * b.r + b.x * b.x; return { r: (a.r * b.r + a.x * b.x) / m, x: (a.x * b.r - a.r * b.x) / m }; };

export function mvRing(input: MvRingInput): MvRingResult {
  const { type, points, supply } = input;
  const n = points.length;
  const ends = sectionEnds(points.map((p) => p.name), type);
  const stored = matchSections(input.sections ?? [], ends);
  const loopCable = parseLoopCable(input.cable);

  const typed = stored.map((s) => s?.lengthM);
  const typedM = typed.reduce<number>((a, v) => a + (v ?? 0), 0);
  const blanks = typed.filter((v) => v === undefined).length;
  const total = input.lengthM && input.lengthM > 0 ? input.lengthM : undefined;
  let shareM: number | undefined;
  let problem: MvRingResult['problem'];
  if (blanks) {
    if (total === undefined) problem = 'lengths';
    else if (total - typedM <= 1e-9) problem = 'no-length';
    else shareM = (total - typedM) / blanks;
  }

  const sections: MvRingSection[] = ends.map(([from, to], i) => {
    const s = stored[i];
    const cable = s?.csaMm2 && s.metal ? { csaMm2: s.csaMm2, metal: s.metal } : loopCable;
    const data = cable && mvCableData(cable);
    const own = cable && loopCable && cable.csaMm2 === loopCable.csaMm2 && cable.metal === loopCable.metal;
    return {
      from, to, stored: s, cable,
      lengthM: s?.lengthM ?? shareM,
      rOhmPerKm: s?.rOhmPerKm ?? data?.r,
      xOhmPerKm: s?.xOhmPerKm ?? data?.x,
      ratedA: s?.ratedA ?? (own ? input.ratedA : undefined)
    };
  });
  const result: MvRingResult = { sections, typedM, blanks, shareM, differs: false, faultKa: points.map(() => undefined) };
  // Lengths all typed, or shared: the sum used, and whether it is the loop's.
  if (sections.every((s) => s.lengthM !== undefined)) {
    result.totalM = sections.reduce((a, s) => a + s.lengthM!, 0);
    result.differs = !blanks && total !== undefined && Math.abs(result.totalM - total) > 0.5;
  }
  if (sections.some((s) => !s.cable)) problem = 'cable';
  // A closed ring is split by impedance: it needs some cable in it.
  if (!problem && type === 'closed' && !(result.totalM! > 0)) problem = 'lengths';
  if (!problem && type === 'closed' && input.closedNop) problem = 'closed-nop';
  const alpha = (s: MvRingSection) => (s.cable!.metal === 'al' ? ALUMINIUM_ALPHA : COPPER_ALPHA);
  const z = (s: MvRingSection, tempC: number): Impedance => ({ r: (s.rOhmPerKm! * resistanceFactor(tempC, alpha(s)) * s.lengthM!) / 1000, x: (s.xOhmPerKm! * s.lengthM!) / 1000 });
  const loads = points.map((p) => p.load);
  /** The sum of the loads of the points from `a` up to (not including) `b`. */
  const between = (a: number, b: number) => sum(loads.slice(a, b));
  /** The currents (positive from the first end) of a ring open at section `open`. */
  const openAt = (open: number) => sections.map((_, j) => (j <= open ? between(j, open) : sub(ZERO, between(open, j))));

  let normal: Impedance[] | undefined;
  // The loads alone give the currents of a radial feeder, an open ring and any ring with one section out.
  if (type === 'radial') {
    const fed = input.fed ?? n;
    normal = sections.map((_, j) => between(j, fed));
  } else if (type === 'closed') {
    if (!problem) {
      const zs = sections.map((s) => z(s, LOAD_TEMP_C));
      const first = div(sum(loads.map((i, k) => mul(i, sum(zs.slice(k + 1))))), sum(zs));
      normal = sections.map((_, j) => sub(first, between(0, j)));
    }
  } else if (input.openSection !== undefined) {
    normal = openAt(input.openSection);
  }
  const outages = type === 'radial' ? undefined : sections.map((_, out) => openAt(out));
  sections.forEach((s, j) => {
    if (normal) s.currentA = zMagnitude(normal[j]);
    if (outages) s.worstA = Math.max(...outages.map((o) => zMagnitude(o[j])));
    if (type === 'radial' && input.cases?.length) {
      s.worstA = s.currentA;
      for (const c of input.cases) {
        const v = zMagnitude(sum(c.loads.slice(j, input.fed ?? n)));
        if (v > s.worstA! + 1e-9) { s.worstA = v; s.worstCase = c.name; }
      }
    }
    const basis = s.worstA ?? s.currentA;
    if (basis !== undefined && s.ratedA) s.pct = (basis / s.ratedA) * 100;
  });

  if (problem) return { ...result, problem };

  if (supply) {
    const cold = sections.map((s) => z(s, 20));
    result.faultKa = points.map((_, k) => {
      const a = sum(cold.slice(0, k + 1)), b = sum(cold.slice(k + 1));
      // Closed ring: both ways in parallel (no cable either way: the busbar itself). Open ring: up to the N/O. Radial: the one path.
      const path = type === 'closed' ? (zMagnitude(a) && zMagnitude(b) ? parallelZ([a, b]) : ZERO)
        : type === 'radial' ? (k < (input.fed ?? n) ? a : undefined)
          : input.openSection === undefined ? undefined : k < input.openSection ? a : b;
      return path && faultCurrentKA(addZ(supply.z, path), supply.kv * 1000, C_MV);
    });
  }
  return result;
}

/** The loop type as this module names it. */
export const mvRingType = (t: MvLoop['networkType']): MvRingType => (t === 'closed-ring' ? 'closed' : t === 'radial' ? 'radial' : 'open');
