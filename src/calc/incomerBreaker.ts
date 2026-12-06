import type { Board, Project } from '../types';
import { incomerDeviceOf } from '../types';
import { icmFromIcu, impedanceToBoard, peakFactor, faultCurrentKA, sourceAssumed } from './electrical';
import { boardVoltageV } from './boardVoltage';
import { minFaultAtBoardKa } from './minFault';
import { boardRatedA } from './summary';
import { sensitivityMarginOf } from './earthing';

/** An automatic incomer breaker (MCCB / ACB) against the fault levels at its own board:
 * breaking Icu ≥ Ik″ max, making Icm ≥ ip, and sensitivity: the minimum three-phase fault must reach
 * margin × pick-up (Ii × In when Ii is on, else Isd × In). Only boards with an automatic incomer and
 * settings entered are checked: the figures are the manufacturer's, so none are assumed except Icm
 * (derived from Icu, IEC 60947-2 Table 2) and the pick-up needs both In and a setting. */
export interface IncomerBreakerCheck {
  board: Board;
  icuKa?: number; icmKa?: number; faultKa: number; peakKa: number;
  icuOk?: boolean; icmOk?: boolean;
  /** Pick-up current (A) and which setting sets it. */
  pickupA?: number; pickupBy?: 'Ii' | 'Isd';
  minFaultKa?: number; margin: number;
  /** Ik min ÷ (margin × pick-up): ≥ 1 passes. */
  sensitivityRatio?: number; sensitivityOk?: boolean;
  /** The fault levels rest on the placeholder source: no pass, no fail ("not verified"). */
  assumed?: true;
  status: 'ok' | 'warn' | 'bad';
  messages: string[];
}

export function incomerBreakerCheck(project: Project, board: Board): IncomerBreakerCheck | undefined {
  const s = board.incomerBreaker;
  const dev = incomerDeviceOf(board);
  if (!s || (dev !== 'MCCB' && dev !== 'ACB')) return undefined;
  const icuKa = s.icuKa && s.icuKa > 0 ? s.icuKa : undefined;
  const icmKa = s.icmKa && s.icmKa > 0 ? s.icmKa : icuKa ? icmFromIcu(icuKa) : undefined;
  const z = impedanceToBoard(project, board.id);
  const faultKa = faultCurrentKA(z, boardVoltageV(project, board.id));
  const peakKa = peakFactor(z.r, z.x) * Math.SQRT2 * faultKa;
  const assumed = sourceAssumed(project, board.id);
  const inA = boardRatedA(board);
  const margin = sensitivityMarginOf(project);
  const iiOn = !s.iiOff && !!s.iiMultiple && s.iiMultiple > 0;
  const mult = iiOn ? s.iiMultiple : s.isdMultiple && s.isdMultiple > 0 ? s.isdMultiple : undefined;
  const pickupA = inA && mult ? mult * inA : undefined;
  const minKa = minFaultAtBoardKa(project, board.id);
  const icuOk = icuKa !== undefined ? icuKa + 1e-9 >= faultKa : undefined;
  const icmOk = icmKa !== undefined ? icmKa + 1e-9 >= peakKa : undefined;
  const sensitivityRatio = pickupA && minKa !== undefined && Number.isFinite(minKa) ? (minKa * 1000) / (margin * pickupA) : undefined;
  const sensitivityOk = sensitivityRatio !== undefined ? sensitivityRatio + 1e-9 >= 1 : undefined;
  const messages: string[] = [];
  if (!assumed) {
    if (icuOk === false) messages.push(`incomer Icu ${icuKa} kA is below the ${faultKa.toFixed(1)} kA fault level`);
    if (icmOk === false) messages.push(`incomer Icm ${icmKa!.toFixed(1)} kA is below the ${peakKa.toFixed(1)} kA peak`);
  }
  if (sensitivityOk === false) messages.push(`minimum fault ${minKa!.toFixed(2)} kA is below ${margin} × the ${iiOn ? 'Ii' : 'Isd'} pick-up of ${Math.round(pickupA!)} A`);
  const bad = messages.length > 0;
  return {
    board, ...(icuKa !== undefined && { icuKa }), ...(icmKa !== undefined && { icmKa }), faultKa, peakKa,
    ...(icuOk !== undefined && { icuOk }), ...(icmOk !== undefined && { icmOk }),
    ...(pickupA !== undefined && { pickupA, pickupBy: iiOn ? 'Ii' as const : 'Isd' as const }),
    ...(minKa !== undefined && { minFaultKa: minKa }), margin,
    ...(sensitivityRatio !== undefined && { sensitivityRatio, sensitivityOk }),
    ...(assumed && { assumed: true as const }),
    status: bad ? 'bad' : assumed && (icuKa !== undefined || icmKa !== undefined) ? 'warn' : 'ok',
    messages
  };
}

export const incomerBreakerChecks = (project: Project): IncomerBreakerCheck[] =>
  project.boards.map((b) => incomerBreakerCheck(project, b)).filter((c): c is IncomerBreakerCheck => !!c);
