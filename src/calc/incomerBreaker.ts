import { boardVoltageV } from './boardVoltage';
import { faultCurrentKA, impedanceToBoard, peakFactor, sourceAssumed, type Status } from './electrical';
import { sensitivityMarginOf } from './earthing';
import { minFaultAtBoardKa } from './minFault';
import type { Board, Project } from '../types';

export interface IncomerBreakerCheck {
  board: Board;
  faultKa: number; // Ik″ max at the busbar
  ipKa: number; // peak current at the busbar
  icu?: { ka: number; status: Status };
  icm?: { ka: number; status: Status };
  /** The release that clears a busbar fault: Ii when set, else Isd (Ii off or blank); its current, time and the minimum fault against it. */
  pickup?: { by: 'Ii' | 'Isd'; a: number; tsdS?: number; minKa?: number; ratio?: number; margin: number; status: Status };
  status: Status;
}

const worst = (s: Status[]): Status => (s.includes('bad') ? 'bad' : s.includes('warn') ? 'warn' : 'ok');

/** Checks of a board's incomer breaker from its typed data (Board.incomerBreaker): Icu ≥ Ik″ max and Icm ≥ ip at the busbar
 * (IEC 60947-2), and the busbar minimum fault (Ik min) ≥ the sensitivity margin × the pick-up of the release that clears it:
 * Ii × Ir, or Isd × Ir when Ii is off. Ir = the board rating × the Ir setting. Undefined when nothing is typed. Every check is
 * 'warn' when the source fault level is assumed, and the pick-up check when Ik min is not known. */
export function incomerBreakerCheck(project: Project, board: Board): IncomerBreakerCheck | undefined {
  const d = board.incomerBreaker;
  if (!d || Object.values(d).every((v) => v === undefined)) return undefined;
  const z = impedanceToBoard(project, board.id), faultKa = faultCurrentKA(z, boardVoltageV(project, board.id));
  const ipKa = peakFactor(z.r, z.x) * Math.SQRT2 * faultKa, assumed = sourceAssumed(project, board.id);
  const vs = (cap: number | undefined, duty: number) => (cap !== undefined && cap > 0 ? { ka: cap, status: (assumed ? 'warn' : cap >= duty ? 'ok' : 'bad') as Status } : undefined);
  const icu = vs(d.icuKa, faultKa), icm = vs(d.icmKa, ipKa);
  const ir = (board.ratedCurrentA ?? 0) * (board.protection?.irSetting ?? 1);
  const ii = typeof d.iiMultiple === 'number' && d.iiMultiple > 0 ? d.iiMultiple : undefined;
  const mult = ii ?? (d.isdMultiple !== undefined && d.isdMultiple > 0 ? d.isdMultiple : undefined);
  let pickup: IncomerBreakerCheck['pickup'];
  if (mult !== undefined && ir > 0) {
    const a = mult * ir, margin = sensitivityMarginOf(project), minKa = assumed ? undefined : minFaultAtBoardKa(project, board.id);
    const ratio = minKa !== undefined ? (minKa * 1000) / a : undefined;
    pickup = { by: ii ? 'Ii' : 'Isd', a, ...(!ii && d.tsdS !== undefined ? { tsdS: d.tsdS } : {}), ...(minKa !== undefined ? { minKa, ratio } : {}), margin,
      status: ratio === undefined ? 'warn' : ratio >= margin ? 'ok' : 'bad' };
  }
  return { board, faultKa, ipKa, ...(icu ? { icu } : {}), ...(icm ? { icm } : {}), ...(pickup ? { pickup } : {}), status: worst([icu?.status ?? 'ok', icm?.status ?? 'ok', pickup?.status ?? 'ok']) };
}
