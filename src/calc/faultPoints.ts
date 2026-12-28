import { busductZ } from './busduct';
import { addZ, C_MAX, C_MV, cableFaultSides, cableImpedance, faultBranches, feederStartZ, gridFaultMva, gridXr, impedanceToBoard, inIsland, inverterOnlyIsland, inverterShares, mvBusSources, mvInverterKa, mvInverterShares, mvMachineImpedance, parallelZ, runsOf, transformerZ, supplyFor, pickSupply, upstreamNeutralZ } from './electrical';
import type { FaultBranch, Impedance, LevelSource } from './electrical';
import { meshGap } from './mvMeshLevels';
import { mvSourceIsMachine } from './mvSources';
import { boardVoltageV } from './boardVoltage';
import { rmuRecord, rmuSource } from './hvSupply';
import { meshGridOf } from './mvMeshLevels';
import { txTag } from '../model/transformers';
import { feederFamily } from './cableFamily';
import { earthFaultAtA } from './earthing';
import { minCableImpedance, minFaultKa, minImpedanceToBoard } from './minFault';
import { buswayTapOf } from './busway';
import { boardOf, feedersOn } from './network';
import { changeoverOfRmu } from './mvAlternate';
import { scFaultPointResult, scNeedsSolver } from './scFromSld';
import { baseMvaOf, lvBaseAt, peakFactor, puBase, toPu, type PuValue } from './perUnit';
import type { FaultPoint, Feeder, GridSource, Project } from '../types';

// Fault points: places the engineer marks on the SLD (a busbar, or a point along a cable) to get the fault there
// as one table: per-unit path impedance, X/R, Ik″, the peak current, the minimum line-to-earth current and the
// breaking capacity of the device that must clear it.

export interface FaultPointResult {
  point: FaultPoint;
  /** Where it is, in words: "MDB-1 busbar", "F3 cable, 20 m from MDB-1". */
  place: string;
  /** Why there is no result (the board or circuit is gone, the distance is past the cable's end). */
  problem?: string;
  kv: number;
  pu: PuValue;
  xr: number;
  /** Maximum 3-phase Ik″, kA (line-to-neutral on a 2-core circuit's cable, as the cable-end fault of the study). */
  ikKa: number;
  kappa: number;
  ipKa: number;
  /** Minimum 3-phase fault current, kA (c min, cable R at 80 °C; line-to-neutral on a 2-core circuit's cable);
   * undefined when the source fault level is assumed or the supply path is broken. */
  ikMinKa?: number;
  /** Minimum line-to-earth fault current, kA; undefined when the earth loop to the place is not known. */
  earthKa?: number;
  /** Lowest breaking capacity that sees this fault, kA: the circuit's own breaker for a point on its cable, the
   * weakest breaker on the board for a busbar. Undefined when the board has no breaker. */
  icuKa?: number;
  icuOk?: boolean;
  /** What feeds the fault: each branch (the supply, a generator, the motors, the sources below) and its share of Ik″, kA.
   * Undefined for the sketch solver's results. */
  fedBy?: { label: string; ka: number }[];
  /** An island fed by inverters alone (the supply is out in this running case): the fault current is about k × I_rated and may be too small for the protective devices. */
  inverterOnly?: boolean;
}

/** The next free mark number: F1, F2… (the lowest not in use). */
export function nextFaultPointId(points: readonly FaultPoint[] | undefined): string {
  const used = new Set((points ?? []).map((p) => p.id));
  for (let i = 1; ; i++) if (!used.has(`F${i}`)) return `F${i}`;
}

const NONE = { kv: NaN, pu: { r: NaN, x: NaN, z: NaN }, xr: NaN, ikKa: NaN, kappa: NaN, ipKa: NaN };
const m = (v: number): string => String(+v.toFixed(1));

/** How far along its cable a point on a circuit sits, in metres (the far end when no distance is given). */
export const faultPointDistanceM = (point: FaultPoint, f: Pick<Feeder, 'lengthM'>): number => point.distanceM ?? f.lengthM;

/** A mark on an RMU or on a transformer's primary: the fault level of the MV source through the MV path (the
 * network impedance, c · U² ÷ S″kQ, split by its X/R), in per unit on the project's base power at the MV voltage. */
/** The supply a mark on an RMU is worked from: the one feeding it, or with a changeover the stronger of its two. */
function strongestRmuSource(project: Project, rmu: string): GridSource | undefined {
  const mesh = meshGridOf(project, rmu);
  if (mesh) return mesh;
  const both = changeoverOfRmu(project, rmu);
  return both ? pickSupply(project, both, 'max') : rmuSource(project, rmu);
}

function mvFaultPointResult(project: Project, point: FaultPoint): FaultPointResult {
  const board = point.txBoardId ? boardOf(project, point.txBoardId) : undefined;
  if (point.txBoardId && !board?.sourceKva) return { point, place: `${point.txBoardId} transformer primary`, problem: `${point.txBoardId} has no transformer in the project`, ...NONE };
  const rmu = point.rmuName?.trim();
  if (rmu && !rmuRecord(project, rmu) && !project.boards.some((b) => b.rmu?.trim() === rmu)) return { point, place: `${rmu} (MV)`, problem: `${rmu} is not in the project`, ...NONE };
  const place = board ? `${txTag(project, board.id) ?? 'Transformer'} primary (MV), ${board.id}` : `${rmu} busbar (MV)`;
  const g: GridSource | undefined = board ? supplyFor(project, board, 'max') : strongestRmuSource(project, rmu!);
  const s = g && !g.off ? gridFaultMva(g) : undefined;
  if (!g || (!s && !g.off)) return { point, place, problem: meshGap(g, 'max') ?? 'no MV supply fault level is entered (MV supply and RMUs)', ...NONE };
  // The mesh's own lowest level at the RMU.
  const low = g.id.startsWith('mesh:') ? (g as LevelSource).faultKaMin : undefined;
  const kv = g.kv, mva = baseMvaOf(project), mvBase = puBase(mva, kv);
  const xrGrid = gridXr(g);
  const mvBranches: { label: string; z: { r: number; x: number } }[] = [];
  if (s) {
    const zPu = (C_MV * mva) / s, r = zPu / Math.sqrt(1 + xrGrid * xrGrid);
    mvBranches.push({ label: g.name || 'Source', z: { r, x: r * xrGrid } });
  }
  const activeMv = mvBusSources(project, g);
  const invShares: { label: string; ka: number }[] = [];
  for (const ms of activeMv) {
    if (mvSourceIsMachine(ms)) {
      const zOhm = mvMachineImpedance(ms, kv, kv * 1000, 'max');
      mvBranches.push({ label: ms.name || ms.id, z: { r: zOhm.r / mvBase.zOhm, x: zOhm.x / mvBase.zOhm } });
    } else {
      const ka = mvInverterKa(ms, kv * 1000);
      if (ka > 0) invShares.push({ label: ms.name || ms.id, ka });
    }
  }
  // Generators and running motors at the LV boards fed by the transformer(s) below the point feed the MV fault through them.
  const lvBoards = board ? [board] : project.boards.filter((b) => !b.upstreamId && b.sourceKva && b.sourceImpedancePct && b.rmu?.trim() === rmu);
  const lv: { label: string; z: { r: number; x: number } }[] = [];
  for (const b of lvBoards) {
    const local = faultBranches(project, b.id).filter((x) => x.kind !== 'supply').map((x) => x.z);
    if (!local.length || !b.sourceKva || !b.sourceImpedancePct) continue;
    const tb = lvBaseAt(project, b.id), zt = transformerZ(b.sourceKva, b.sourceImpedancePct, boardVoltageV(project, b.id), b.sourceXr, b.sourcePkKw, 'max'), zl = parallelZ(local);
    lv.push({ label: `through ${txTag(project, b.id) ?? b.id}`, z: { r: (zl.r + zt.r) / tb.zOhm, x: (zl.x + zt.x) / tb.zOhm } });
  }
  const all = [...mvBranches, ...lv];
  const sumInv = invShares.reduce((a, x) => a + x.ka, 0);
  const rated = rmu ? rmuRecord(project, rmu)?.ikKa : undefined;
  if (!all.length) {
    if (sumInv > 0) return { point, place, kv, pu: NONE.pu, xr: NaN, ikKa: sumInv, kappa: NaN, ipKa: Math.SQRT2 * sumInv, ...(rated && rated > 0 ? { icuKa: rated, icuOk: rated >= sumInv - 1e-6 } : {}), fedBy: invShares };
    return { point, place, problem: 'no MV supply is running', ...NONE };
  }
  const pu = all.length > 1 ? puOf(parallelZ(all.map((b) => b.z))) : puOf(all[0].z);
  const ikV = (C_MV * mvBase.ika) / pu.z, ikKa = ikV + sumInv, kappa = peakFactor(pu.r, pu.x);
  const gridOnly = all.length === 1 && !!s && !invShares.length;
  const fedBy = gridOnly ? undefined : [...all.map((b) => ({ label: b.label, ka: (ikV * pu.z) / Math.hypot(b.z.r, b.z.x) })), ...invShares];
  return { point, place, kv, pu, xr: gridOnly ? xrGrid : (pu.r > 0 ? pu.x / pu.r : Infinity), ikKa, ...(low ? { ikMinKa: low } : {}), kappa, ipKa: kappa * Math.SQRT2 * ikV + Math.SQRT2 * sumInv, ...(rated && rated > 0 ? { icuKa: rated, icuOk: rated >= ikKa - 1e-6 } : {}), ...(fedBy ? { fedBy } : {}) };
}

const puOf = (z: { r: number; x: number }): PuValue => ({ r: z.r, x: z.x, z: Math.hypot(z.r, z.x) });

export function faultPointResult(project: Project, point: FaultPoint): FaultPointResult {
  if (point.rmuName || point.txBoardId) return mvFaultPointResult(project, point);
  // A short circuit study with an in-line transformer or a board at another voltage: the sketch solver reads the whole network.
  if (scNeedsSolver(project)) return scFaultPointResult(project, point);
  const f = point.feederId ? project.feeders.find((x) => x.id === point.feederId) : undefined;
  const boardId = f ? f.boardId : point.boardId;
  const board = boardId ? boardOf(project, boardId) : undefined;
  if (point.feederId && !f) return { point, place: `circuit ${point.feederId}`, problem: `circuit ${point.feederId} is not in the project`, ...NONE };
  if (!board) return { point, place: boardId ? `${boardId} busbar` : 'not placed', problem: boardId ? `board ${boardId} is not in the project` : 'the mark is on no board or circuit', ...NONE };
  const tap = f?.feedsBoardId ? buswayTapOf(project, f.feedsBoardId) : undefined;
  let z = impedanceToBoard(project, board.id), place = `${board.id} busbar`, fraction = 0;
  let split: { near: Impedance; far: Impedance; nearZ: Impedance; farZ: Impedance; farBranches: FaultBranch[] } | undefined;
  if (f) {
    const d = faultPointDistanceM(point, f);
    place = d <= 0 ? `${f.id} cable, at ${board.id}` : d >= f.lengthM ? `${f.id} cable, far end (${m(f.lengthM)} m)` : `${f.id} cable, ${m(d)} m from ${board.id}`;
    if (d < 0 || d > f.lengthM) return { point, place: `${f.id} cable`, problem: `${m(d)} m is not on the ${m(f.lengthM)} m cable of ${f.id}`, ...NONE };
    fraction = f.lengthM > 0 ? d / f.lengthM : 0;
    const zc = busductZ(f, 'max') ?? cableImpedance(f.cableCsaMm2, f.lengthM, runsOf(f), feederFamily(project, f));
    const loop = (f.cores >= 3 ? 1 : 2) * fraction; // a 2-core circuit: the fault returns in the neutral
    // A three-phase fault: the sources beyond the circuit (a motor on it, the boards it feeds) feed in from the far end too.
    const sides = f.cores >= 3 ? cableFaultSides(project, f) : { near: z };
    const start = tap?.zMax ?? { r: 0, x: 0 }; // a circuit from a busbar riser: the busway up to its tap-off, then its cable
    const near = { r: sides.near.r + start.r + zc.r * loop, x: sides.near.x + start.x + zc.x * loop };
    if (sides.far) {
      const far = { r: sides.far.r + zc.r * (1 - fraction), x: sides.far.x + zc.x * (1 - fraction) };
      split = { near, far, nearZ: sides.near, farZ: sides.far, farBranches: sides.farBranches ?? [] };
      z = parallelZ([near, far]);
    } else z = f.cores >= 3 ? near : addZ(near, upstreamNeutralZ(project, board.id, 'max')); // line-to-neutral: back through the incomers' neutrals too
  }
  const base = lvBaseAt(project, board.id), pu = toPu(z, base);
  // The voltage sources (supply, sets, motors) as before; the PV / battery / wind converter units are current sources added on top
  // (IEC 60909-0:2016): Ik″ + Σ share, ip + √2 · Σ share (no peak factor on a current source).
  const shares = inverterShares(project, board, z), sumKa = shares.reduce((s, x) => s + x.ka, 0);
  const ikV = pu.z > 0 ? (C_MAX * base.ika) / pu.z : NaN;
  const ikKa = ikV + sumKa;
  const kappa = peakFactor(pu.r, pu.x);
  // No TN-S earth loop on a board above 1 kV (an MV bus).
  const earthA = boardVoltageV(project, board.id) > 1000 ? undefined : earthFaultAtA(project, board.id, f, fraction);
  const minPath = minImpedanceToBoard(project, board.id);
  let ikMinKa: number | undefined;
  if (inIsland(project, board)) ikMinKa = inverterShares(project, board, z).reduce((s, x) => s + x.ka, 0) || undefined; // an island: the inverters alone, k · I_rated
  else if (!minPath.missing) {
    const zc = f ? minCableImpedance(project, f) : { r: 0, x: 0 }, loop = f ? (f.cores >= 3 ? 1 : 2) * fraction : 0;
    const zn = f && f.cores < 3 ? upstreamNeutralZ(project, board.id, 'min') : { r: 0, x: 0 };
    const zMin = addZ({ r: minPath.z.r + (tap?.zMin.r ?? 0) + zc.r * loop, x: minPath.z.x + (tap?.zMin.x ?? 0) + zc.x * loop }, zn);
    const mvInv = mvInverterShares(project, board, zMin, 'min').reduce((s, x) => s + x.ka, 0);
    ikMinKa = minFaultKa(zMin, boardVoltageV(project, board.id)) + mvInv;
  } else if (minPath.missing.startsWith('the MV supply of ')) {
    ikMinKa = mvInverterShares(project, board, { r: 0, x: 0 }, 'min').reduce((s, x) => s + x.ka, 0) || undefined;
  }
  // The device that clears it: the circuit's breaker (it sees the fault at its own terminals at most), or the weakest on the board.
  // A breaker in a busbar riser's tap-off box is not at this busbar: it sees the fault at its own floor (checked with its circuit).
  const icus = (f ? [f] : feedersOn(project, board.id).filter((x) => !x.feedsBoardId || !buswayTapOf(project, x.feedsBoardId))).map((x) => x.breakerIcuKa).filter((v) => v > 0);
  const icuKa = icus.length ? Math.min(...icus) : undefined;
  const zUp = impedanceToBoard(project, board.id);
  // Each branch's share: its side's current (the fault current split between the two ends of a cable), then split at the busbar.
  const branchKa = (bs: FaultBranch[], sideKa: number, atBus: Impedance) => bs.map((x) => ({ label: x.label, ka: (sideKa * Math.hypot(atBus.r, atBus.x)) / Math.hypot(x.z.r, x.z.x) }));
  const zAbs = Math.hypot(z.r, z.x);
  const fedBy = split
    ? [...branchKa(faultBranches(project, board.id, f!.id), (ikV * zAbs) / Math.hypot(split.near.r, split.near.x), split.nearZ), ...branchKa(split.farBranches, (ikV * zAbs) / Math.hypot(split.far.r, split.far.x), split.farZ), ...shares]
    : [...branchKa(faultBranches(project, board.id), ikV, zUp), ...shares];
  const zBreaker = f ? feederStartZ(project, f) : zUp;
  const atBreakerKa = (C_MAX * base.ika) / toPu(zBreaker, base).z + inverterShares(project, board, zBreaker).reduce((s, x) => s + x.ka, 0);
  return {
    point, place, kv: base.kv, pu, xr: pu.r > 0 ? pu.x / pu.r : Infinity, ikKa, kappa, ipKa: kappa * Math.SQRT2 * ikV + Math.SQRT2 * sumKa,
    ...(ikMinKa !== undefined && Number.isFinite(ikMinKa) ? { ikMinKa } : {}),
    ...(earthA !== undefined ? { earthKa: earthA / 1000 } : {}),
    ...(icuKa !== undefined ? { icuKa, icuOk: icuKa >= atBreakerKa - 1e-6 } : {}),
    fedBy,
    ...(inverterOnlyIsland(project, board) ? { inverterOnly: true } : {})
  };
}

/** Every fault point of the project, in mark order (F1, F2, F10 after F9). */
export function faultPointResults(project: Project): FaultPointResult[] {
  const num = (id: string) => Number(id.replace(/\D/g, '')) || 0;
  return [...(project.faultPoints ?? [])].sort((a, b) => num(a.id) - num(b.id) || a.id.localeCompare(b.id)).map((p) => faultPointResult(project, p));
}

/** Adds a fault point on a board's busbar, on a circuit's cable, on an RMU or on a transformer's primary; the mark takes the next free number. */
export function addFaultPoint(project: Project, at: { boardId: string } | { feederId: string; distanceM?: number } | { rmuName: string } | { txBoardId: string }): Project {
  const kept = pruneFaultPoints(project).faultPoints ?? []; // marks left behind by a deleted board or circuit go first
  const point: FaultPoint = { id: nextFaultPointId(kept), ...at };
  return { ...project, faultPoints: [...kept, point] };
}
export const removeFaultPoint = (project: Project, id: string): Project => {
  const left = (project.faultPoints ?? []).filter((p) => p.id !== id);
  return { ...project, faultPoints: left.length ? left : undefined };
};
export const updateFaultPoint = (project: Project, id: string, patch: Partial<Omit<FaultPoint, 'id'>>): Project =>
  ({ ...project, faultPoints: (project.faultPoints ?? []).map((p) => (p.id === id ? { ...p, ...patch } : p)) });
/** Marks whose board or circuit is gone are dropped (after a delete). */
export function pruneFaultPoints(project: Project): Project {
  const boards = new Set(project.boards.map((b) => b.id)), feeders = new Set(project.feeders.map((f) => f.id));
  const rmus = new Set([...(project.rmus ?? []).map((r) => r.name.trim()), ...project.boards.map((b) => b.rmu?.trim() ?? '')]);
  const kept = (project.faultPoints ?? []).filter((p) => (p.rmuName ? rmus.has(p.rmuName.trim()) : p.txBoardId ? boards.has(p.txBoardId) : p.feederId ? feeders.has(p.feederId) : !!p.boardId && boards.has(p.boardId)));
  return kept.length === (project.faultPoints ?? []).length ? project : { ...project, faultPoints: kept.length ? kept : undefined };
}
