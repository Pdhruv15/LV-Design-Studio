import type { Project } from '../types';
import { sizeRiser, type BusRiser, type BusbarType } from './busbar';
import { boardOf, memoized } from './network';
import { K_THETA_MIN } from './scSketch';

/** A board fed from a busbar riser's tap-off (riser proposal A1): the busway from the source board up to the board's
 * floor is in series with the board's own incoming cable (the cable from the tap-off box). Its voltage drop is the
 * riser's own, section by section, to that tap-off; its impedance is the busway's R and X per metre over the feed
 * and the height to the tap-off. */
export interface BuswayTap {
  riser: BusRiser;
  type: BusbarType;
  floor: string;
  /** Busway length from the source board to the tap-off (feed + height), m. */
  lengthM: number;
  /** The riser's drop from the source board to this tap-off, %, from its sections (the drop above the source not included). */
  vdPct: number;
  /** Phase impedance for the maximum fault: R at 20 °C (Ω). */
  zMax: { r: number; x: number };
  /** Phase impedance for the minimum fault: R20 × 1.24, as for cables (Ω). */
  zMin: { r: number; x: number };
  /** Phase + PE loop for the earth fault loop, R at operating temperature (Ω). */
  loop: { r: number; x: number };
}

/** The busway data's R is at operating temperature; R20 = R ÷ 1.2, the flat factor the app takes between a cable's R20
 * and its operating R when no temperature is set. */
export const BUSWAY_R_OPERATING_FACTOR = 1.2;

/** The busway's protective conductor (its housing) per metre, mΩ/m: the manufacturer's figure when typed, else the
 * phase R as a typical value. */
export const buswayPeMohmPerM = (t: BusbarType): number => (t.peMohmPerM !== undefined && t.peMohmPerM > 0 ? t.peMohmPerM : t.rMohmPerM);

/** The busway tap a board is fed from, or undefined: a riser whose source is the board's supply board and with a floor
 * on this board. The riser's busway must be sized (a type in the data). */
export function buswayTapOf(project: Project, boardId: string): BuswayTap | undefined {
  if (!project.busRisers?.length) return undefined;
  const board = boardOf(project, boardId);
  if (!board?.upstreamId) return undefined;
  const riser = project.busRisers.find((r) => r.sourceBoardId === board.upstreamId && r.floors.some((f) => f.boardId === boardId));
  if (!riser) return undefined;
  return memoized(project, `busTap:${boardId}`, () => tapOf(project, riser, boardId));
}

function tapOf(project: Project, riser: BusRiser, boardId: string): BuswayTap | undefined {
  const s = memoized(project, `riserSize:${riser.id}`, () => sizeRiser(project, riser));
  const type = s.type;
  const fr = s.floors.find((x) => x.floor.boardId === boardId);
  if (!type || !fr) return undefined;
  const lengthM = riser.feedM + fr.heightM;
  const km = lengthM / 1000; // mΩ/m × m ÷ 1000 = Ω; per km: mΩ/m = Ω/km
  const rOp = type.rMohmPerM * km, x = type.xMohmPerM * km;
  const r20 = rOp / BUSWAY_R_OPERATING_FACTOR;
  return {
    riser, type, floor: fr.floor.name, lengthM, vdPct: fr.vdPct,
    zMax: { r: r20, x },
    zMin: { r: r20 * K_THETA_MIN, x },
    loop: { r: rOp + buswayPeMohmPerM(type) * km, x }
  };
}
