import { boardVoltageV } from './boardVoltage';
import { feederFamily } from './cableFamily';
import { C_MIN } from './earthing';
import { busductZ } from './busduct';
import { C_MAX, cableImpedance, impedanceToBoard, runsOf, sourceAssumed, upstreamNeutralZ, type Impedance } from './electrical';
import { minCableImpedance, minImpedanceToBoard } from './minFault';
import { boardOf, feedersOn } from './network';
import { supplyIncomerFeeder, type Feeder, type Project } from '../types';

// Phase-neutral fault (simplified loop, as hand calculations take it): the three-phase source impedance at the board plus
// the neutral conductor of every LV cable from the transformer (or supply point) to the fault, and for a circuit its own
// phase and neutral. The neutral is taken as the phase size of each cable (4-core and 2-core cables). Maximum: c max
// 1.05, cable R at 20 °C; minimum: c min 0.95, cable R at 80 °C (× 1.24) on the minimum source impedance.

export interface PhaseNeutralFault {
  maxKa: number;
  /** Undefined when the minimum source is not known (see minImpedanceToBoard). */
  minKa?: number;
}

const add = (a: Impedance, b: Impedance): Impedance => ({ r: a.r + b.r, x: a.x + b.x });

/** Whether every cable from the source down to a board has a neutral: each incomer up to the first board or an in-line
 * transformer (its star point starts the neutral again), and the supply incoming cable of an LV-supplied first board. False when
 * one on the way has none (3-core) or the path is broken. */
function hasNeutralPath(project: Project, boardId: string, seen = new Set<string>()): boolean {
  const board = boardOf(project, boardId);
  if (!board || seen.has(boardId)) return false;
  seen.add(boardId);
  if (!board.upstreamId) return supplyIncomerFeeder(board)?.cores !== 3;
  const incomer = feedersOn(project, board.upstreamId).find((f) => f.feedsBoardId === board.id);
  if (!incomer || incomer.cores === 3) return false;
  return !!incomer.inlineTx || hasNeutralPath(project, board.upstreamId, seen);
}

/** Phase-neutral fault current (kA) at a board's busbar, or at the far end of a circuit `f` on it (its phase and neutral
 * added). Undefined when the source fault level is assumed, a cable on the way has no neutral, or the circuit is 3-core. */
export function phaseNeutralFault(project: Project, boardId: string, f?: Feeder): PhaseNeutralFault | undefined {
  if (sourceAssumed(project, boardId) || (f && f.cores === 3)) return undefined;
  if (!hasNeutralPath(project, boardId)) return undefined;
  const nMax = upstreamNeutralZ(project, boardId, 'max');
  const u0 = boardVoltageV(project, boardId) / Math.sqrt(3);
  const own = (mode: 'max' | 'min'): Impedance => {
    if (!f) return { r: 0, x: 0 };
    const c = mode === 'min' ? minCableImpedance(project, f) : busductZ(f, 'max') ?? cableImpedance(f.cableCsaMm2, f.lengthM, runsOf(f), feederFamily(project, f));
    return { r: 2 * c.r, x: 2 * c.x };
  };
  const ka = (z: Impedance, c: number): number => (c * u0) / Math.hypot(z.r, z.x) / 1000;
  const maxKa = ka(add(add(impedanceToBoard(project, boardId), nMax), own('max')), C_MAX);
  const src = minImpedanceToBoard(project, boardId), nMin = upstreamNeutralZ(project, boardId, 'min');
  const minKa = !src.missing ? ka(add(add(src.z, nMin), own('min')), C_MIN) : undefined;
  return { maxKa, ...(minKa !== undefined ? { minKa } : {}) };
}
