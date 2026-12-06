import { feederFamily, kCpcOf } from './cableFamily';
import { instantaneousTripA } from './earthing';
import { evaluateFeeder, runsOf, type FeederResult, type Status } from './electrical';
import type { Feeder, Project } from '../types';
import { fmtFixed } from '../util/format';

/** Clearing time taken when the maximum fault reaches the instantaneous trip: the device opens within the first half-cycle. */
export const PHASE_CLEARING_S = 0.01;

export interface PhaseAdiabatic {
  faultKa: number; // Ik″ max at the cable origin (the breaker's terminals)
  /** Clearing time used; null when the fault is below the instantaneous trip (no clearing time is known). */
  tS: number | null;
  k: number; // IEC 60364-4-43 Table 43A, by conductor metal and insulation
  /** S ≥ I·√t ÷ k per run; NaN when no clearing time is known. */
  sMinMm2: number;
  /** k²S² of one run, A²s. */
  k2s2A2s: number;
  letThroughA2s?: number; // the device's let-through I²t, when entered
  status: Status;
  note: string;
}

/**
 * Phase conductor adiabatic check at the maximum fault (IEC 60364-4-43, 434.5.2): k²S² ≥ I²t. The current is Ik″ max at the
 * cable origin, shared equally by the parallel runs (identical runs assumed, as for the CPC). Where the fault reaches the
 * instantaneous trip, t = 0.01 s; a smaller conductor passes only on the device's let-through I²t. Kept out of
 * evaluateFeeder because it needs the earthing module's trip current, which already imports electrical.
 */
export function phaseAdiabatic(project: Project, feeder: Feeder, evaluated: FeederResult = evaluateFeeder(project, feeder)): PhaseAdiabatic {
  const runs = runsOf(feeder);
  const k = kCpcOf(feederFamily(project, feeder));
  const s = feeder.cableCsaMm2;
  const faultA = evaluated.breakerFaultKA * 1000;
  const runA = faultA / runs;
  const k2s2A2s = k * k * s * s;
  const letThroughA2s = feeder.breakerLetThroughA2s && feeder.breakerLetThroughA2s > 0 ? feeder.breakerLetThroughA2s : undefined;
  const base = { faultKa: evaluated.breakerFaultKA, k, k2s2A2s, ...(letThroughA2s !== undefined && { letThroughA2s }) };
  const each = runs > 1 ? `${runs} parallel runs, ${fmtFixed(runA, 0)} A each (identical runs assumed). ` : '';
  if (!(faultA > 0)) return { ...base, tS: null, sMinMm2: NaN, status: 'warn', note: 'No fault current at the cable origin.' };
  if (evaluated.faultAssumed) return { ...base, tS: null, sMinMm2: NaN, status: 'warn', note: 'The source fault level is assumed: the maximum fault is not known.' };
  if (faultA < instantaneousTripA(feeder)) {
    return { ...base, tS: null, sMinMm2: NaN, status: 'warn', note: `${each}The fault ${fmtFixed(faultA, 0)} A is below the instantaneous trip ${fmtFixed(instantaneousTripA(feeder), 0)} A: the clearing time is not known, check the time-current curve.` };
  }
  const sMinMm2 = (runA * Math.sqrt(PHASE_CLEARING_S)) / k;
  if (s >= sMinMm2) return { ...base, tS: PHASE_CLEARING_S, sMinMm2, status: 'ok', note: `${each}S ${s} mm² ≥ ${fmtFixed(sMinMm2, 2)} mm² at ${PHASE_CLEARING_S} s.` };
  if (letThroughA2s === undefined) {
    return { ...base, tS: PHASE_CLEARING_S, sMinMm2, status: 'warn', note: `${each}S ${s} mm² < ${fmtFixed(sMinMm2, 2)} mm² at ${PHASE_CLEARING_S} s: needs the device let-through I²t.` };
  }
  const perRunA2s = letThroughA2s / (runs * runs);
  const ok = k2s2A2s >= perRunA2s;
  return { ...base, tS: PHASE_CLEARING_S, sMinMm2, status: ok ? 'ok' : 'bad', note: `${each}S ${s} mm² < ${fmtFixed(sMinMm2, 2)} mm²; k²S² ${fmtFixed(k2s2A2s, 0)} A²s ${ok ? '≥' : '<'} let-through ${fmtFixed(perRunA2s, 0)} A²s.` };
}
