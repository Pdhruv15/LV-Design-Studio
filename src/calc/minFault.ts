import { C_MAX, C_MIN, OPEN_SUPPLY_Z, cableImpedance, generatorMinSource, inlineTxImpedance, mainSourceImpedance, mvInverterShares, parallelGroup, referredZ, runsOf, supplyImpedance, supplySourceLevel, type Impedance } from './electrical';
import { busductZ } from './busduct';
import { boardVoltageV } from './boardVoltage';
import { buswayTapOf } from './busway';
import { feederFamily } from './cableFamily';
import { boardOf, feedersOn, memoized } from './network';
import { K_THETA_MIN } from './scSketch';
import { supplyIncomerFeeder, supplyXr, type Board, type Feeder, type Project } from '../types';

// Minimum three-phase fault current at a board's busbar in the board-by-board study (IEC 60909-0): c min = 0.95,
// cable R at 80 °C (R20 × 1.24, as the network solver takes it), a generator source on its sustained current or
// X′d (generatorMinSource), an LV supply on its typed minimum fault level, and no running motors, sets or inverters in
// parallel with the supply (they may be off; with the supply out, the inverters alone run, at k · I_rated: faultPoints.ts). An MV grid source on its minimum fault level when given (c min 1.0),
// else on its maximum; the transformers as in the maximum case.
import { meshGap, meshGridOf } from './mvMeshLevels';

/** A cable's phase impedance in the minimum case: R20 × 1.24, X unchanged. */
export function minCableImpedance(project: Project, f: Feeder, family = feederFamily(project, f)): Impedance {
  const bz = busductZ(f, 'min');
  if (bz) return bz;
  const z = cableImpedance(f.cableCsaMm2, f.lengthM, runsOf(f), family);
  return { r: z.r * K_THETA_MIN, x: z.x };
}

const add = (a: Impedance, b: Impedance): Impedance => ({ r: a.r + b.r, x: a.x + b.x });

/** The phase impedance from the source to a board's busbar for the minimum fault. `missing` says why there is no
 * result: the source fault level is assumed (no transformer data, no supply fault level or rating), the supply
 * path is broken, or it loops. */
export function minImpedanceToBoard(project: Project, boardId: string, seen = new Set<string>()): { z: Impedance; missing?: string } {
  const board = boardOf(project, boardId);
  if (!board) return { z: { r: 0, x: 0 }, missing: `board ${boardId} not found` };
  if (seen.has(boardId)) return { z: { r: 0, x: 0 }, missing: `the supply path loops back to ${boardId}` };
  seen.add(boardId);
  return memoized(project, `zMin:${boardId}`, () => pathOf(project, board, seen));
}

/** The impedance of an LV supply source (a first board without a transformer) in the minimum case, ohms at the board's voltage: a typed
 * minimum level (the impedance that gives exactly that current at the supply point at c min), else the generator's X′d or sustained
 * current, else the level's own impedance. */
export function supplyMinZ(project: Project, board: Board): Impedance {
  const kaMin = board.supply?.faultKaMin, typedMin = kaMin !== undefined && kaMin > 0 ? supplyImpedance(kaMin, boardVoltageV(project, board.id), supplyXr(board)) : undefined;
  return typedMin ? { r: (typedMin.r * C_MIN) / C_MAX, x: (typedMin.x * C_MIN) / C_MAX } : generatorMinSource(project, board)?.z ?? supplySourceLevel(project, board).z;
}

function pathOf(project: Project, board: Board, seen: Set<string>): { z: Impedance; missing?: string } {
  if (!board.upstreamId) {
    if (board.supplyOff) return { z: { r: 0, x: 0 }, missing: `the supply of ${board.id} is not running` }; // an island: the inverters give k · I_rated (faultPoints.ts)
    if (board.sourceKva && board.sourceImpedancePct) {
      // Behind a mesh with no minimum on any of its coupled transformers: say why.
      const group = parallelGroup(project, board.id);
      const gaps = (group.length ? group : [board]).map((b) => meshGap(meshGridOf(project, b.rmu), 'min'));
      if (gaps.every(Boolean)) return { z: { r: 0, x: 0 }, missing: gaps[0] };
      const z = mainSourceImpedance(project, board, undefined, 'min');
      return z.r >= OPEN_SUPPLY_Z.r / 2 ? { z: { r: 0, x: 0 }, missing: `the MV supply of ${board.id} is not running` } : { z };
    }
    const level = supplySourceLevel(project, board);
    if (level.basis === 'assumed') return { z: { r: 0, x: 0 }, missing: `no source data at ${board.id}` };
    const zs = supplyMinZ(project, board);
    const cable = supplyIncomerFeeder(board);
    return { z: cable ? add(zs, minCableImpedance(project, cable, undefined)) : zs };
  }
  const up = minImpedanceToBoard(project, board.upstreamId, seen);
  if (up.missing) return up;
  const incomer = feedersOn(project, board.upstreamId).find((f) => f.feedsBoardId === board.id);
  if (!incomer) return { z: up.z, missing: `no incomer feeder from ${board.upstreamId} to ${board.id}` };
  const tx = inlineTxImpedance(project, incomer, board.id, 'min'); // an in-line transformer: referred upstream + its impedance + the cable, all at this board's voltage
  const upZ = referredZ(project, up.z, board.upstreamId, board.id);
  const tap = buswayTapOf(project, board.id); // a board on a busbar riser: the busway up to its tap-off, then its cable
  const cable = minCableImpedance(project, incomer);
  return { z: add(tx ? add(upZ, tx) : upZ, tap ? add(cable, tap.zMin) : cable) };
}

/** Minimum three-phase fault current (kA) for a phase impedance: c min · U ÷ (√3 · |Z|). */
export const minFaultKa = (z: Impedance, voltageV: number): number => {
  const zz = Math.hypot(z.r, z.x);
  return zz > 0 ? (C_MIN * voltageV) / Math.sqrt(3) / zz / 1000 : NaN;
};

/** Minimum three-phase fault current (kA) at a board's busbar; undefined when there is no result (see minImpedanceToBoard). */
export function minFaultAtBoardKa(project: Project, boardId: string): number | undefined {
  const p = minImpedanceToBoard(project, boardId), board = boardOf(project, boardId);
  if (p.missing) {
    if (!board || !p.missing.startsWith('the MV supply of ')) return undefined;
    const inv = mvInverterShares(project, board, { r: 0, x: 0 }, 'min').reduce((s, x) => s + x.ka, 0);
    return inv > 0 ? inv : undefined;
  }
  const inv = board ? mvInverterShares(project, board, p.z, 'min').reduce((s, x) => s + x.ka, 0) : 0;
  return minFaultKa(p.z, boardVoltageV(project, boardId)) + inv;
}
