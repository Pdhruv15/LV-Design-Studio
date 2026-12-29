import type { Board, Feeder, Project } from '../types';
import { BUSWAY_R_OPERATING_FACTOR, sizeRiser, type BusRiser, type BusbarType } from './busbar';
import { boardOf, memoized } from './network';
import { K_THETA_MIN } from './scSketch';
import { rOperatingOhmPerKm } from './electrical';

/** A board fed from a busbar riser's tap-off (riser proposal A1): the busway from the source board up to the board's
 * floor is in series with the board's own incoming cable (the cable from the tap-off box). Its voltage drop is the
 * riser's own, section by section, to that tap-off; its impedance is the busway's R and X per metre over the feed
 * and the height to the tap-off. */
export interface BuswayTap {
  riser: BusRiser;
  type: BusbarType;
  floor: string;
  /** Busway length from the source board to the tap-off (feed + height, up or down), m. */
  lengthM: number;
  /** The riser's drop from the source board to this tap-off, %, from its sections (the drop above the source not included). */
  vdPct: number;
  /** Phase impedance for the maximum fault: R at 20 °C (Ω). */
  zMax: { r: number; x: number };
  /** Phase impedance for the minimum fault: R20 × 1.24, as for cables (Ω). */
  zMin: { r: number; x: number };
  /** Phase + PE loop for the earth fault loop, R at operating temperature: R20 × 1.2, as for cables (Ω). With no
   * integral PE the PE is the separate earth riser cable over the same length. */
  loop: { r: number; x: number };
}

/** The busway data's R is the manufacturer's at 20 °C: R20 = R ÷ this factor, 1. */
export const BUSWAY_R_DATA_TO_20C = 1;

/** The busway's protective conductor (its housing) per metre, mΩ/m: the manufacturer's figure when typed, else the
 * phase R as a typical value. */
export const buswayPeMohmPerM = (t: BusbarType): number => (t.peMohmPerM !== undefined && t.peMohmPerM > 0 ? t.peMohmPerM : t.rMohmPerM);

/** Size of the earth riser cable (mm²) from its typed text, default 95 mm² (the earth riser sheet's default). */
export function earthRiserCableMm2(project: Pick<Project, 'earthingPlan'>): number {
  const m = (project.earthingPlan?.riserTape ?? '').match(/(\d+(?:\.\d+)?)\s*mm/i);
  const n = m ? Number(m[1]) : NaN;
  return Number.isFinite(n) && n > 0 ? n : 95;
}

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

/** Phase impedance of a busway run for the maximum fault (R at 20 °C, Ω). */
export function buswayZMax(type: BusbarType, lengthM: number): { r: number; x: number } {
  const km = lengthM / 1000; // mΩ/m × m ÷ 1000 = Ω; per km: mΩ/m = Ω/km
  return { r: (type.rMohmPerM * km) / BUSWAY_R_DATA_TO_20C, x: type.xMohmPerM * km };
}

function tapOf(project: Project, riser: BusRiser, boardId: string): BuswayTap | undefined {
  const s = memoized(project, `riserSize:${riser.id}`, () => sizeRiser(project, riser));
  const type = s.type;
  const fr = s.floors.find((x) => x.floor.boardId === boardId);
  if (!type || !fr) return undefined;
  const lengthM = riser.feedM + Math.abs(fr.heightM);
  const km = lengthM / 1000;
  const zMax = buswayZMax(type, lengthM);
  return {
    riser, type, floor: fr.floor.name, lengthM, vdPct: fr.vdPct,
    zMax,
    zMin: { r: zMax.r * K_THETA_MIN, x: zMax.x },
    loop: {
      r: riser.noIntegralPe
        ? zMax.r * BUSWAY_R_OPERATING_FACTOR + rOperatingOhmPerKm(earthRiserCableMm2(project)) * km
        : (zMax.r + buswayPeMohmPerM(type) * km) * BUSWAY_R_OPERATING_FACTOR,
      x: zMax.x
    }
  };
}

/** Default length (m) above which a busbar tap-off cable warns that the busway is counted separately. */
export const DEFAULT_TAP_OFF_CABLE_WARN_M = 15;

/** Editable tap-off cable warning length for the project (m): the typed positive value, else 15 m. */
export const tapOffCableWarnM = (project: Pick<Project, 'tapOffCableWarnM'>): number => {
  const v = project.tapOffCableWarnM;
  return v !== undefined && Number.isFinite(v) && v > 0 ? v : DEFAULT_TAP_OFF_CABLE_WARN_M;
};

export interface TapOffInfo {
  riser: BusRiser;
  sourceBoardId: string;
  floor: string;
  tap?: BuswayTap;
  incomer?: Feeder;
  cableText?: string;
  warnM: number;
  longCableWarning?: string;
}

/** The busbar riser a board is fed from (a riser whose source is the board's supply board, with a floor on this board),
 * or undefined. Unlike buswayTapOf, the busway need not be sized. */
export function busRiserOfBoard(project: Project, board: Board): BusRiser | undefined {
  if (!board.upstreamId || !project.busRisers?.length) return undefined;
  return project.busRisers.find((r) => r.sourceBoardId === board.upstreamId && r.floors.some((f) => f.boardId === board.id));
}

/** Supply details for a board fed from a busbar riser's tap-off (riser proposal B2), or undefined when not on a riser. */
export function boardTapOffInfo(project: Project, board: Board): TapOffInfo | undefined {
  const riser = busRiserOfBoard(project, board);
  if (!riser || !board.upstreamId) return undefined;
  const floorEntry = riser.floors.find((f) => f.boardId === board.id)!;
  const incomer = project.feeders.find((f) => f.boardId === board.upstreamId && f.feedsBoardId === board.id);
  const runs = incomer ? Math.max(1, Math.round(incomer.parallel ?? 1)) : 1;
  const cableText = incomer ? `${runs > 1 ? `${runs}× ` : ''}${incomer.cores}C ${incomer.cableCsaMm2} mm² · ${incomer.lengthM} m` : undefined;
  const warnM = tapOffCableWarnM(project);
  const longCableWarning = incomer && incomer.lengthM > warnM
    ? `Tap-off cable ${incomer.lengthM} m (above ${warnM} m) — is this the cable from the tap-off box? The busway up to ${floorEntry.name} is counted separately.`
    : undefined;
  return {
    riser,
    sourceBoardId: board.upstreamId,
    floor: floorEntry.name,
    tap: buswayTapOf(project, board.id),
    incomer,
    cableText,
    warnM,
    longCableWarning
  };
}
