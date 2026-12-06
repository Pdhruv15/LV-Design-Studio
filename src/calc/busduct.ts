import type { Feeder } from '../types';

// A busduct as a feeder's conductor: its impedance is length × R / X per metre (mΩ/m = Ω/km). Parallel runs do not
// apply. The helpers return undefined for a cable feeder, so a call site reads `busductZ(f, mode) ?? cableZ`.
// R is the manufacturer's value at 20 °C; it is taken ×1 for the maximum fault, ×1.24 (80 °C, as the cables are) for the
// minimum fault and ×1.2 for the voltage drop and the earth fault loop.

type Impedance = { r: number; x: number };
/** 'max': maximum fault; 'min': minimum fault; 'op': voltage drop and earth loop. */
export type BusductMode = 'max' | 'min' | 'op';
const R_FACTOR: Record<BusductMode, number> = { max: 1, min: 1.24, op: 1.2 };

export const isBusduct = (f: Pick<Feeder, 'busduct'>): boolean => !!f.busduct;

/** Per-km phase R and X (Ω/km, one run) of a busduct feeder. */
export function busductPerKm(f: Pick<Feeder, 'busduct'>, mode: BusductMode): Impedance | undefined {
  return f.busduct ? { r: f.busduct.rMohmPerM * R_FACTOR[mode], x: f.busduct.xMohmPerM } : undefined;
}

/** Phase impedance (Ω) of a busduct feeder over its length. */
export function busductZ(f: Pick<Feeder, 'busduct' | 'lengthM'>, mode: BusductMode): Impedance | undefined {
  const k = busductPerKm(f, mode);
  return k ? { r: (k.r * f.lengthM) / 1000, x: (k.x * f.lengthM) / 1000 } : undefined;
}

/** Earth fault loop (Ω) of a busduct feeder: phase + PE resistance (PE = the phase R when none is given) at the operating factor. */
export function busductLoop(f: Pick<Feeder, 'busduct' | 'lengthM'>): Impedance | undefined {
  const b = f.busduct;
  return b ? { r: ((b.rMohmPerM + (b.peMohmPerM ?? b.rMohmPerM)) * R_FACTOR.op * f.lengthM) / 1000, x: (b.xMohmPerM * f.lengthM) / 1000 } : undefined;
}
