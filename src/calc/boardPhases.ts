import type { Feeder, Project } from '../types';
import { boardOf, feedersOn, memoized } from './network';
import { boardVoltageV } from './boardVoltage';

/** Whether a board is on a single-phase supply: the cable from the board above has two cores. */
export function isSinglePhaseBoard(project: Project, boardId: string): boolean {
  const b = boardOf(project, boardId);
  return !!b?.upstreamId && project.feeders.find((f) => f.feedsBoardId === b.id && f.boardId === b.upstreamId)?.cores === 2;
}

type Ph = 'R' | 'Y' | 'B';
const labelOf = (f: Feeder): Ph | undefined => (f.cores === 2 && f.phase && f.phase !== 'RYB' ? f.phase : undefined);
const incomerOf = (project: Project, boardId: string): Feeder | undefined => {
  const up = boardOf(project, boardId)?.upstreamId;
  return up ? feedersOn(project, up).find((f) => f.feedsBoardId === boardId) : undefined;
};

/** The one phase a single-phase (2-core) incomer is on: that of the single-phase board it leaves, else its own, else the phase
 * all the labelled circuits below it agree on; undefined when nothing tells. The ways of a single-phase board are numbered
 * R1, Y1, B1 … like any other, so their labels alone do not spread its load. */
export function supplyPhaseOf(project: Project, incomer: Feeder): Ph | undefined {
  return memoized(project, `supplyPhase:${incomer.id}`, () => {
    let top = incomer;
    const seen = new Set<string>();
    for (let up = incomerOf(project, top.boardId); up?.cores === 2 && !seen.has(up.id); up = incomerOf(project, top.boardId)) { seen.add(up.id); top = up; }
    if (labelOf(top)) return labelOf(top);
    const labels = new Set<Ph>(), boards = new Set<string>();
    const visit = (id: string) => {
      if (boards.has(id)) return;
      boards.add(id);
      for (const f of feedersOn(project, id)) {
        const label = labelOf(f);
        if (label) labels.add(label);
        if (f.feedsBoardId) visit(f.feedsBoardId);
      }
    };
    visit(top.feedsBoardId!);
    return labels.size === 1 ? [...labels][0] : undefined;
  });
}

/** The phase a single-phase circuit loads as seen from a board above it: that of the first single-phase incomer on the way
 * down, else its own label; undefined (three phases, or not known) is spread evenly. */
export function phaseSeenFrom(project: Project, boardId: string, circuit: Feeder): Ph | undefined {
  let top: Feeder | undefined;
  const seen = new Set<string>();
  for (let at = circuit.boardId; at !== boardId && !seen.has(at);) {
    seen.add(at);
    const inc = incomerOf(project, at);
    if (!inc) break;
    if (inc.cores === 2) top = inc;
    at = inc.boardId;
  }
  return top ? supplyPhaseOf(project, top) : labelOf(circuit);
}

/** Nominal phase to neutral voltage as it is named: 400 → 230, 415 → 240, 380 → 220 (√3, to the nearest 10 V). */
export const nominalU0 = (lineV: number): number => Math.round(lineV / Math.sqrt(3) / 10) * 10;

/** "3-phase, 400 V" or "1-phase, 230 V": the supply of a board as its schedule names it. */
export function boardSupplyText(project: Project, boardId: string): string {
  const v = boardVoltageV(project, boardId);
  return isSinglePhaseBoard(project, boardId) ? `1-phase, ${nominalU0(v)} V` : `3-phase, ${v} V`;
}

/** The voltage a board's loads work on: line voltage, or phase to neutral on a single-phase supply. */
export const boardWorkingV = (project: Project, boardId: string): number => boardVoltageV(project, boardId) / (isSinglePhaseBoard(project, boardId) ? Math.sqrt(3) : 1);

/** Current (A) of a load in kVA on a board: S ÷ (√3 · U), or S ÷ U0 on a single-phase supply. */
export const boardCurrentA = (project: Project, boardId: string, kva: number): number =>
  (kva * 1000) / (boardWorkingV(project, boardId) * (isSinglePhaseBoard(project, boardId) ? 1 : Math.sqrt(3)));
