import type { Board, IncomerShows, Project, RelayType, SpdType } from '../types';
import { isInterlocked } from './changeover';

/** What a board's incomer has beside its breaker, as ticked in its properties: ammeters, voltmeter and phase lamps are
 * default on for main boards, the breaker's trip functions for a mains / generator changeover, the check meter where a
 * meter or a CT ratio is given. */
export function panelItems(b: Board): Required<Omit<IncomerShows, 'show'>> {
  const s = b.incomerShows, on = b.instruments ?? !b.upstreamId;
  return {
    amps: s?.amps ?? on, volts: s?.volts ?? on, lamps: s?.lamps ?? on, trips: s?.trips ?? isInterlocked(b),
    meter: s?.meter ?? !!(b.supply?.meter || b.supply?.ctRatio || b.protection?.ctRatio)
  };
}
/** Any of the ammeters, voltmeter and phase lamps. */
export const hasInstruments = (b: Board) => { const i = panelItems(b); return i.amps || i.volts || i.lamps; };

/** What a board's incomer shows beside its breaker on the riser and rows sheets: only what the board has. */
export interface IncomerItems {
  amps: boolean;
  lamps: boolean;
  volts: boolean;
  trips: ('oc' | 'sc' | 'ef')[];
  relays: RelayType[];
  /** The meter's caption, with its CT ratio when given. */
  meter?: string;
  pmu: boolean;
  spd?: SpdType;
}
export function incomerItems(project: Project, board: Board): IncomerItems {
  const b = showsDetails(project, board) ? board : bareIncomer(board);
  const { trips, meter, ...i } = panelItems(b), ct = b.supply?.ctRatio ?? b.protection?.ctRatio;
  return {
    amps: i.amps, lamps: i.lamps, volts: i.volts,
    trips: trips ? ['oc', 'sc', 'ef'] : [],
    relays: b.protection?.relays ?? [],
    ...(meter ? { meter: [ct, 'CHECK METER'].filter(Boolean).join(' ') } : {}),
    pmu: !!b.pmu,
    spd: b.spd
  };
}

/** The "Incomer details" switch: the drawing's own (default on), then the board's. */
const showsDetails = (p: Project, b: Board) => p.drawing?.incomerDetails !== false && b.incomerShows?.show !== false;
/** A board as drawn with its incomer details off: the breaker with its rating and setting (and the interlock) stay. A
 * sub-board's surge device stands on its busbar, not its incomer, so it stays too. */
function bareIncomer(b: Board): Board {
  return {
    ...b, incomerShows: { show: false, amps: false, volts: false, lamps: false, trips: false, meter: false }, pmu: undefined,
    ...(b.upstreamId && !isInterlocked(b) ? {} : { spd: undefined }),
    ...(b.protection ? { protection: { irSetting: b.protection.irSetting, apfc: b.protection.apfc } } : {})
  };
}
/** The project as the SLD draws it, without the incomer details that are switched off. Only for drawing: the BOQ and the
 * calculations read the project itself. The same object when nothing is off. */
export const drawnIncomers = <T extends Project>(p: T): T =>
  p.boards.every((b) => showsDetails(p, b)) ? p : { ...p, boards: p.boards.map((b) => (showsDetails(p, b) ? b : bareIncomer(b))) };

/** Height of an interlocked changeover over its busbar: with every row of items, or the breakers and interlock alone. */
export const changeoverHeight = (b: Board) => (b.incomerShows?.show === false ? 110 : 200);
