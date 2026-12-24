import type { Project } from '../types';
import { boardOf } from './network';
import { boardVoltageV } from './boardVoltage';

/** Whether a board is on a single-phase supply: the cable from the board above has two cores. */
export function isSinglePhaseBoard(project: Project, boardId: string): boolean {
  const b = boardOf(project, boardId);
  return !!b?.upstreamId && project.feeders.find((f) => f.feedsBoardId === b.id && f.boardId === b.upstreamId)?.cores === 2;
}

/** Nominal phase to neutral voltage as it is named: 400 → 230, 415 → 240, 380 → 220 (√3, to the nearest 10 V). */
export const nominalU0 = (lineV: number): number => Math.round(lineV / Math.sqrt(3) / 10) * 10;

/** "3-phase, 400 V" or "1-phase, 230 V": the supply of a board as its schedule names it. */
export function boardSupplyText(project: Project, boardId: string): string {
  const v = boardVoltageV(project, boardId);
  return isSinglePhaseBoard(project, boardId) ? `1-phase, ${nominalU0(v)} V` : `3-phase, ${v} V`;
}
