import type { Board, Feeder, Project } from '../types';
import { boardVoltageV } from './boardVoltage';
import { cpcOf } from './cableTable';
import { STANDARD_EARTH_SIZES } from './earthRiserCheck';
import { C_MAX, generatorMaxZ, runsOf, standbyXdPct, transformerZ, zMagnitude } from './electrical';
import { typicalImpedancePct } from './sizeLists';

/** The protective conductor from a source's star point to the main earthing terminal (MET) of its board. In a TN-S system
 * the whole earth fault current returns through it, not through the soil, so it is sized by the adiabatic equation
 * S = I·√t ÷ k (IEC 60364-5-54) on the source's own fault current. */

/** Fault time it is sized for, s: no breaker on the LV side clears a fault ahead of the main breaker. */
export const STAR_PE_TIME_S = 1;
/** Copper conductor not bundled with others, PVC insulated, 30 °C to 160 °C. */
export const STAR_PE_K = 143;
/** Largest single conductor used before a second one is put in parallel, mm². */
const LARGEST_MM2 = 300;

export interface ProtectiveConductor { mm2: number; runs: number }
export interface StarPointPe extends ProtectiveConductor {
  /** Earth fault current at the source's terminals, kA, and the total size it needs, mm². */
  faultKa: number;
  requiredMm2: number;
  /** The size was typed, not calculated. */
  typed?: true;
}

/** "1C 300 mm²", "2 × 1C 240 mm²". */
export const peText = (c: ProtectiveConductor): string => `${c.runs > 1 ? `${c.runs} × ` : ''}1C ${c.mm2} mm²`;

/** The smallest standard size, in parallel above 300 mm², that gives `mm2` in total. */
export function peForSize(mm2: number): ProtectiveConductor {
  const runs = Math.max(1, Math.ceil(mm2 / LARGEST_MM2 - 1e-9));
  return { runs, mm2: STANDARD_EARTH_SIZES.find((s) => s >= mm2 / runs - 1e-9) ?? LARGEST_MM2 };
}

/** `atLeastMm2`: the earth lead to the pits; the conductor that carries the fault is never smaller than it. */
export function starPointPe(project: Project, b: Board, source: 'tx' | 'gen', atLeastMm2 = 0): StarPointPe | undefined {
  const v = boardVoltageV(project, b.id);
  const kva = source === 'tx' ? b.sourceKva : b.standby?.kva;
  if (!(kva && kva > 0) || !(v > 0)) return undefined;
  const z = source === 'tx'
    ? transformerZ(kva, b.sourceImpedancePct || typicalImpedancePct(kva), v, b.sourceXr, b.sourcePkKw, 'max')
    : generatorMaxZ(kva, standbyXdPct(b), v, 10, b.standby?.raPct);
  const faultA = (C_MAX * v) / (Math.sqrt(3) * zMagnitude(z));
  if (!Number.isFinite(faultA)) return undefined;
  const requiredMm2 = (faultA * Math.sqrt(STAR_PE_TIME_S)) / STAR_PE_K;
  const typed = source === 'tx' ? project.earthingPlan?.txPeMm2 : project.earthingPlan?.genPeMm2;
  const size = typed && typed > 0 ? { mm2: typed, runs: 1, typed: true as const } : peForSize(Math.max(requiredMm2, atLeastMm2));
  return { ...size, faultKa: faultA / 1000, requiredMm2 };
}

/** The protective conductors of the cable that feeds a board. */
export const feederPe = (f: Feeder): ProtectiveConductor => ({ mm2: cpcOf(f), runs: runsOf(f) });
