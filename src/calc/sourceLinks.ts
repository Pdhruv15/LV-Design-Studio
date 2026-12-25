import type { Project } from '../types';
import { selectCableRuns } from './electrical';
import { breakerRatings } from './sizing';

/** The link between a source and its main board: a generator's breaker and cable, a transformer's LV breaker and link.
 * Sized on the rated current of the source, not on the load: the source may be loaded up to its rating. */

export interface SourceLink {
  /** Rated current of the source at the board's voltage, A. */
  ratedA: number;
  /** Breaker at the source end: the next standard rating at or above the rated current. */
  breakerA?: number;
  /** 4-core cables in parallel that carry the breaker rating within the voltage drop. */
  cable?: { csaMm2: number; runs: number };
  /** Busbar trunking rating that carries the breaker rating (for a transformer, or a large set). */
  buswayA?: number;
}

/** `kva` at `voltageV`; `lengthM` of the link; `vdPct` the voltage drop allowed on it (1 % unless given). */
export function sizeSourceLink(project: Pick<Project, 'ambientC' | 'vdTempC'>, kva: number, voltageV: number, lengthM: number, vdPct = 1, buswayRatings: number[] = []): SourceLink | undefined {
  if (!(kva > 0) || !(voltageV > 0) || !(lengthM >= 0)) return undefined;
  const ratedA = (kva * 1000) / (Math.sqrt(3) * voltageV);
  const breakerA = breakerRatings().find((a) => a >= ratedA - 1e-6);
  const cable = breakerA ? selectCableRuns(ratedA, lengthM, voltageV, 4, 0.8, project.ambientC, vdPct, breakerA, 8, undefined, project.vdTempC) ?? undefined : undefined;
  const buswayA = breakerA ? [...buswayRatings].sort((a, b) => a - b).find((a) => a >= breakerA) : undefined;
  return { ratedA, ...(breakerA ? { breakerA } : {}), ...(cable ? { cable: { csaMm2: cable.csaMm2, runs: cable.runs } } : {}), ...(buswayA ? { buswayA } : {}) };
}
