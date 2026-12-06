import { boardVoltageV } from './boardVoltage';
import { feederFamily } from './cableFamily';
import { C_MAX, cableImpedance, impedanceToBoard, runsOf, type Impedance } from './electrical';
import { C_MIN } from './earthing';
import { minCableImpedance, minImpedanceToBoard } from './minFault';
import { boardOf, feedersOn } from './network';
import type { Feeder, Project } from '../types';

// Phase-neutral fault current at the far end of a circuit (IEC 60909-0, simplified loop): the three-phase source
// impedance at the circuit's board, plus the neutral conductor of every LV cable from the first LV board down to
// that board (neutral = phase size, 4-core), plus the circuit's own phase + neutral. I = c · U0 ÷ |Z|, U0 = U ÷ √3.
// Maximum: c max, source at its maximum, cables at 20 °C. Minimum: c min, source on its minimum, cable R × kθ.
// A 3-core circuit has no neutral: no figure. An upstream 3-core cable adds no neutral. A delta in-line transformer
// starts the neutral again at its secondary, so only the cables below it count.

export interface PhaseNeutralFault { maxKa: number; minKa: number; zMax: Impedance; zMin: Impedance }

const add = (a: Impedance, b: Impedance): Impedance => ({ r: a.r + b.r, x: a.x + b.x });
const mag = (z: Impedance) => Math.hypot(z.r, z.x);

/** The incomer cables from the first LV board down to a board, nearest first (stops below an in-line transformer). */
function incomersAbove(project: Project, boardId: string): Feeder[] {
  const out: Feeder[] = [], seen = new Set<string>();
  let id = boardId;
  for (;;) {
    const up = boardOf(project, id)?.upstreamId;
    if (!up || seen.has(id)) break;
    seen.add(id);
    const inc = feedersOn(project, up).find((f) => f.feedsBoardId === id);
    if (!inc) break;
    out.push(inc);
    if (inc.inlineTx) break;
    id = up;
  }
  return out;
}

export function phaseNeutralFault(project: Project, feeder: Feeder): PhaseNeutralFault | undefined {
  if (feeder.cores === 3) return undefined;
  const minPath = minImpedanceToBoard(project, feeder.boardId);
  if (minPath.missing) return undefined;
  const u0 = boardVoltageV(project, feeder.boardId) / Math.sqrt(3);
  const up = incomersAbove(project, feeder.boardId).filter((f) => f.cores !== 3);
  const sum = (zs: Impedance[]) => zs.reduce(add, { r: 0, x: 0 });
  const zMax = add(add(impedanceToBoard(project, feeder.boardId), sum(up.map((f) => cableImpedance(f.cableCsaMm2, f.lengthM, runsOf(f), feederFamily(project, f))))),
    (() => { const z = cableImpedance(feeder.cableCsaMm2, feeder.lengthM, runsOf(feeder), feederFamily(project, feeder)); return { r: 2 * z.r, x: 2 * z.x }; })());
  const own = minCableImpedance(project, feeder);
  const zMin = add(add(minPath.z, sum(up.map((f) => minCableImpedance(project, f)))), { r: 2 * own.r, x: 2 * own.x });
  if (!(mag(zMax) > 0) || !(mag(zMin) > 0)) return undefined;
  return { maxKa: (C_MAX * u0) / mag(zMax) / 1000, minKa: (C_MIN * u0) / mag(zMin) / 1000, zMax, zMin };
}

/** Phase-neutral fault of every circuit that has one, by feeder id. */
export function phaseNeutralFaultAll(project: Project): Map<string, PhaseNeutralFault> {
  const out = new Map<string, PhaseNeutralFault>();
  for (const f of project.feeders) { const r = phaseNeutralFault(project, f); if (r) out.set(f.id, r); }
  return out;
}
