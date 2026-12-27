import type { Board, Project, RelayType, SpdType } from '../types';
import { isInterlocked } from './changeover';

/** Instruments (ammeters, voltmeter, phase lamps) default on for main boards. */
export const hasInstruments = (b: Board) => b.instruments ?? !b.upstreamId;

/** What a board's incomer shows beside its breaker on the riser sheet: only what the board has. */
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
export function incomerItems(_project: Project, b: Board): IncomerItems {
  const on = hasInstruments(b), ct = b.supply?.ctRatio ?? b.protection?.ctRatio;
  return {
    amps: on, lamps: on, volts: on,
    // As the mains / generator changeover shows them.
    trips: isInterlocked(b) ? ['oc', 'sc', 'ef'] : [],
    relays: b.protection?.relays ?? [],
    ...(b.supply?.meter || ct ? { meter: [ct, 'CHECK METER'].filter(Boolean).join(' ') } : {}),
    pmu: !!b.pmu,
    spd: b.spd
  };
}
