import { boardVoltageV } from './boardVoltage';
import type { Status } from './electrical';
import { isMotor } from './motor';
import { startMultipleOf } from './motorStarting';
import { instantaneousNoTripA } from './protection';
import type { Feeder, Project } from '../types';

/** A motor's starting current against the magnetic trip of its breaker. */
export interface MotorTripCheck { startA: number; /** The largest current at which the breaker is sure not to trip at once. */ noTripA: number; status: Status }

const positive = (v: number) => Number.isFinite(v) && v > 0;

/** Whether a motor's breaker can trip while the motor starts: its starting current (full-load current × the start multiple typed on
 * the motor, else its starter's) against the LOWER edge of the breaker's magnetic band (`instantaneousNoTripA`: 3 / 5 / 10 × In for
 * MCB types B / C / D; for an adjustable MCCB or ACB the setting typed on the circuit, else 10 × In, less its 20 % tolerance).
 * Reaching it is 'warn', not 'bad': the start multiple is a typical value until the motor's own is typed, and a breaker inside its
 * band may or may not trip. The first peak of the inrush and the star-delta changeover are not included. Undefined when it does not apply. */
export function motorTripCheck(project: Project, f: Feeder): MotorTripCheck | undefined {
  if (!isMotor(f) || !positive(f.loadKw) || !positive(f.powerFactor) || !positive(f.breakerRatingA)) return undefined;
  const v = boardVoltageV(project, f.boardId);
  if (!positive(v)) return undefined;
  const u = f.cores >= 3 ? Math.sqrt(3) * v : v / Math.sqrt(3); // single phase: line to neutral
  const startA = ((f.loadKw * 1000) / (u * f.powerFactor)) * startMultipleOf(f), noTripA = instantaneousNoTripA(f);
  return { startA, noTripA, status: startA >= noTripA ? 'warn' : 'ok' };
}
