import { boardVoltageV } from './boardVoltage';
import { busductZ } from './busduct';
import { feederFamily } from './cableFamily';
import { asNormallyFed, changeoverOfRmu } from './mvAlternate';
import { cableImpedance, impedanceToBoard, gridFaultMvaMin, mainSourceImpedance, mvNetworkImpedance, OPEN_SUPPLY_Z, parallelGroup, referredZ, runsOf, standbyMinSource, supplyFor, supplySourceLevel, zMagnitude, type Impedance } from './electrical';
import { supplyMinZ } from './minFault';
import { isMotor, MOTOR_START_DIP_LIMIT_PCT, starterInfo, starterOf } from './motor';
import { projectForCase, supplyKey } from './runningCases';
import type { Board, Feeder, GridSource, Project, StarterType } from '../types';

// Motor starting study (the SLD's Motor starting tab): the voltage dip when one motor starts, with the others running.
//
// The dip is worked from impedances, the same ones the fault study uses (`impedanceToBoard`, `cableImpedance`, `standbyMinSource`):
//   Zs   source and transformer to the busbar of the motor's board (or the generator on its transient reactance X'd, then the
//        cables below the generator's board),
//        On the grid the supply is taken at its weakest: its minimum fault level when one is known (typed, or from the MV mesh),
//   Zc   the motor's cable,
//   Zm   the motor at standstill: |Zm| = U / (sqrt(3) * Ist), at the start power factor (so the angle is used).
// The motor draws Ist through Zs + Zc + Zm, so the voltage left (against the voltage before the start) at the motor's terminals is
// |Zm| / |Zs + Zc + Zm| and at the busbar |Zc + Zm| / |Zs + Zc + Zm|; the dip is one minus that.
// Other running load is ignored in the divider (a first-order check: it lowers the voltage before the start by a little, and the
// part of its current that is motors goes on lowering it). Cables use the resistance of the fault study (20 degrees C).

/** Power factor of a motor while it starts, when none is typed. */
export const DEFAULT_START_PF = 0.3;
/** Dip allowed at a busbar while a motor starts (what the other loads on it see), % of the voltage before the start. */
export const MOTOR_START_BUSBAR_LIMIT_PCT = 10;
/** Starters from the gentlest start current up: DOL, star-delta, soft starter, drive. */
export const STARTER_ORDER: StarterType[] = ['DOL', 'SD', 'SS', 'VFD'];

const SQRT3 = Math.sqrt(3);
const pos = (v: number | undefined): v is number => v !== undefined && Number.isFinite(v) && v > 0;

export type StartOn = 'grid' | 'generator';
export const START_ON_LABEL: Record<StartOn, string> = { grid: 'Grid', generator: 'Generator only' };

export interface StartLimits { terminalPct: number; busbarPct: number }
/** The two limits of the project (Project settings), else 15 % at the terminals and 10 % at the busbar. */
export const startLimits = (p: Pick<Project, 'motorStartTerminalLimitPct' | 'motorStartBusbarLimitPct'>): StartLimits => ({
  terminalPct: pos(p.motorStartTerminalLimitPct) ? p.motorStartTerminalLimitPct : MOTOR_START_DIP_LIMIT_PCT,
  busbarPct: pos(p.motorStartBusbarLimitPct) ? p.motorStartBusbarLimitPct : MOTOR_START_BUSBAR_LIMIT_PCT
});

/** Starting current as a multiple of the rated current: typed on the motor, else its starter's. */
export const startMultipleOf = (f: Pick<Feeder, 'startMultiple' | 'starter'>): number => (pos(f.startMultiple) ? f.startMultiple : starterInfo(f.starter ?? 'DOL').multiple);
/** Power factor while starting: typed on the motor, else 0.3. */
export const startPfOf = (f: Pick<Feeder, 'startPf'>): number => (pos(f.startPf) && f.startPf <= 1 ? f.startPf : DEFAULT_START_PF);
/** Rated (running) current of a motor, A, from its kW and power factor. */
export const ratedCurrentA = (p: Project, f: Feeder): number => (f.loadKw * 1000) / (SQRT3 * boardVoltageV(p, f.boardId) * Math.max(f.powerFactor, 0.1));

/** The motors a start study looks at: running motors with a rating. */
export const startingMotors = (p: Project): Feeder[] => p.feeders.filter((f) => isMotor(f) && f.loadKw > 0);

const add = (a: Impedance, b: Impedance): Impedance => ({ r: a.r + b.r, x: a.x + b.x });
const sub = (a: Impedance, b: Impedance): Impedance => ({ r: a.r - b.r, x: a.x - b.x });
const pct = (v: number): number => Math.max(0, v) * 100;

export interface MotorStartRow {
  feeder: Feeder;
  boardId: string;
  starter: StarterType;
  multiple: number;
  pf: number;
  ratedA: number;
  startA: number;
  on: StartOn;
  /** 'Grid' or the generator, e.g. "Generator at EMDB-1". */
  source: string;
  /** Dip at the busbar of the motor's board, %: what the other loads on it see. */
  busbarDipPct: number;
  /** Dip at the motor's terminals, %: whether it can start. */
  terminalDipPct: number;
  busbarLimitPct: number;
  terminalLimitPct: number;
  ok: boolean;
}

interface Generator { board: Board; label: string; subtree: Set<string>; z: Impedance; zAtBoard: Impedance }
interface Ctx { p: Project; grid: Project; limits: StartLimits; generators: Generator[] }

/** The boards a generator at `rootId` backs up: its own and every board below it. */
function subtreeOf(p: Project, rootId: string): Set<string> {
  const out = new Set([rootId]);
  for (let grew = true; grew; ) {
    grew = false;
    for (const b of p.boards) if (b.upstreamId && out.has(b.upstreamId) && !out.has(b.id)) { out.add(b.id); grew = true; }
  }
  return out;
}

/** The network impedance of an MV supply at its weakest: at its minimum fault level where one is given and it is the weaker. */
const weakestZ = (project: Project, g: GridSource): number => {
  const at = (mode: 'max' | 'min') => { const z = mvNetworkImpedance(project, g, 1000, mode); return z ? zMagnitude(z) : 0; };
  return Math.max(at('max'), gridFaultMvaMin(g) ? at('min') : 0);
};

/** The project with each RMU that can change over on the weaker of its two supplies: there a start dips most. */
function onWeakerSupply(project: Project): Project {
  if (!project.rmus?.some((r) => r.altLoopId)) return project;
  return asNormallyFed({
    ...project,
    rmus: project.rmus.map((r) => {
      const both = changeoverOfRmu(project, r.name);
      return both ? { ...r, sourceId: (weakestZ(project, both.normal) > weakestZ(project, both.other) ? both.normal : both.other).id } : r;
    })
  });
}

function context(project: Project): Ctx {
  const p = onWeakerSupply(project);
  // The grid case: the supplies run, no generator in parallel, the motors not feeding (they are the load).
  const gridCase = projectForCase(p, { id: 'grid', name: 'Grid', sources: p.boards.filter((b) => !b.upstreamId).map((b) => supplyKey(b.id)) });
  const generators: Generator[] = [];
  for (const board of p.boards) {
    const set = standbyMinSource(p, board);
    if (!set || !gridCase.boards.some((b) => b.id === board.id)) continue;
    generators.push({ board, label: `Generator at ${board.id}`, subtree: subtreeOf(gridCase, board.id), z: set.z, zAtBoard: impedanceToBoard(gridCase, board.id) });
  }
  return { p, grid: gridCase, limits: startLimits(p), generators };
}

/** What the supply of a first board adds to its impedance at the minimum fault level, against the level the fault study's
 * maximum uses: the transformer and MV network, or a typed minimum of an LV supply. Nothing when no minimum is known or it
 * is not the weaker of the two. */
function weakerBy(project: Project, board: Board): Impedance {
  const none = { r: 0, x: 0 };
  if (board.supplyOff) return none;
  const tx = !!board.sourceKva && !!board.sourceImpedancePct;
  const group = tx ? parallelGroup(project, board.id) : [];
  const known = tx ? (group.length ? group : [board]).some((b) => { const g = supplyFor(project, b, 'min'); return !!g && !!gridFaultMvaMin(g); }) : pos(board.supply?.faultKaMin);
  if (!known) return none;
  const max = tx ? mainSourceImpedance(project, board) : supplySourceLevel(project, board).z;
  const min = tx ? mainSourceImpedance(project, board, undefined, 'min') : supplyMinZ(project, board);
  return zMagnitude(min) > zMagnitude(max) && min.r < OPEN_SUPPLY_Z.r / 2 ? sub(min, max) : none;
}

/** The busbars a motor on board `boardId` starts on, with the source impedance at each: the grid, and the nearest generator at or
 * above it (a generator backs up its board and the boards below it; the cables below it are those of the grid network). */
function pathsFor(ctx: Ctx, boardId: string): { on: StartOn; source: string; zAt: (id: string) => Impedance; path: string[] }[] {
  const chain: string[] = [];
  const seen = new Set<string>();
  for (let b = ctx.grid.boards.find((x) => x.id === boardId); b && !seen.has(b.id); b = b.upstreamId ? ctx.grid.boards.find((x) => x.id === b!.upstreamId) : undefined) { seen.add(b.id); chain.push(b.id); }
  if (!chain.length) return [];
  const first = ctx.grid.boards.find((b) => b.id === chain[chain.length - 1])!, weaker = weakerBy(ctx.grid, first);
  const out: ReturnType<typeof pathsFor> = [{ on: 'grid', source: START_ON_LABEL.grid, zAt: (id) => add(impedanceToBoard(ctx.grid, id), referredZ(ctx.grid, weaker, first.id, id)), path: chain }];
  const gen = chain.map((id) => ctx.generators.find((g) => g.board.id === id)).find((g) => !!g);
  if (gen) out.push({ on: 'generator', source: gen.label, zAt: (id) => add(gen.z, sub(impedanceToBoard(ctx.grid, id), gen.zAtBoard)), path: chain.slice(0, chain.indexOf(gen.board.id) + 1) });
  return out;
}

interface Start { row: MotorStartRow; /** Dip at each busbar from the motor's board up to the source (the generator's board for a generator), by board id, %. */ busbarDips: Record<string, number> }

function startOne(ctx: Ctx, f: Feeder): Start[] {
  const v = boardVoltageV(ctx.p, f.boardId), starter = starterOf(f), multiple = startMultipleOf(f), pf = startPfOf(f);
  const ratedA = ratedCurrentA(ctx.p, f), startA = multiple * ratedA;
  if (!(startA > 0)) return [];
  const zmAbs = v / (SQRT3 * startA), zm: Impedance = { r: zmAbs * pf, x: zmAbs * Math.sqrt(1 - pf * pf) };
  const len = Number.isFinite(f.lengthM) && f.lengthM > 0 ? f.lengthM : 0;
  const zc = busductZ({ busduct: f.busduct, lengthM: len }, 'max') ?? cableImpedance(f.cableCsaMm2, len, runsOf(f), feederFamily(ctx.p, f));
  const tail = add(zc, zm);
  return pathsFor(ctx, f.boardId).map((s) => {
    const total = add(s.zAt(f.boardId), tail), tm = zMagnitude(total);
    const busbarDips: Record<string, number> = {};
    for (const id of s.path) busbarDips[id] = pct(1 - zMagnitude(sub(total, s.zAt(id))) / tm);
    const busbarDipPct = busbarDips[f.boardId], terminalDipPct = pct(1 - zMagnitude(zm) / tm);
    const row: MotorStartRow = {
      feeder: f, boardId: f.boardId, starter, multiple, pf, ratedA, startA, on: s.on, source: s.source, busbarDipPct, terminalDipPct,
      busbarLimitPct: ctx.limits.busbarPct, terminalLimitPct: ctx.limits.terminalPct,
      ok: busbarDipPct <= ctx.limits.busbarPct && terminalDipPct <= ctx.limits.terminalPct
    };
    return { row, busbarDips };
  });
}

export interface MotorStartFigures {
  limits: StartLimits;
  /** A generator is drawn: the Generator only case exists. */
  hasGenerator: boolean;
  /** Every motor on every source it can start on, the worst terminal dip first. */
  rows: MotorStartRow[];
  /** The rows of each motor, by circuit id (the grid first). */
  byFeeder: Record<string, MotorStartRow[]>;
  /** The largest dip at each busbar while a motor starts, by source and board id, with the motor that causes it. */
  busbar: Record<StartOn, Record<string, { dipPct: number; motorId: string }>>;
}

export function motorStartFigures(p: Project): MotorStartFigures {
  const ctx = context(p);
  const rows: MotorStartRow[] = [], byFeeder: Record<string, MotorStartRow[]> = {};
  const busbar: MotorStartFigures['busbar'] = { grid: {}, generator: {} };
  for (const f of startingMotors(p)) {
    const starts = startOne(ctx, f);
    byFeeder[f.id] = starts.map((s) => s.row);
    for (const s of starts) {
      rows.push(s.row);
      for (const [id, dipPct] of Object.entries(s.busbarDips)) {
        const at = busbar[s.row.on][id];
        if (!at || dipPct > at.dipPct) busbar[s.row.on][id] = { dipPct, motorId: f.id };
      }
    }
  }
  rows.sort((a, b) => b.terminalDipPct - a.terminalDipPct);
  return { limits: ctx.limits, hasGenerator: ctx.generators.length > 0, rows, byFeeder, busbar };
}

/** Whether a motor can start: within both limits on every source it can start on. */
export const startsOk = (rows: MotorStartRow[] | undefined): boolean => !rows || rows.every((r) => r.ok);

/** The first starter (direct on line, star-delta, soft starter, drive) with which the motor starts on every source, and the worst
 * terminal dip it gives; undefined when none does. A start current typed on the motor is not changed by the starter. */
export function firstPassingStarter(p: Project, f: Feeder): { starter: StarterType; terminalDipPct: number } | undefined {
  const ctx = context(p);
  for (const starter of STARTER_ORDER) {
    const rows = startOne(ctx, { ...f, starter }).map((s) => s.row);
    if (rows.length && startsOk(rows)) return { starter, terminalDipPct: Math.max(...rows.map((r) => r.terminalDipPct)) };
  }
  return undefined;
}

export interface StarterSuggestion { id: string; from: StarterType; to: StarterType; terminalDipPct: number }
export interface StarterSuggestions {
  project: Project;
  changed: StarterSuggestion[];
  /** Failing motors with a starter (or a start current) typed by hand: left as typed. */
  typed: string[];
  /** Failing motors that no starter, even a drive, brings within the limits. */
  none: string[];
}

/** Suggest starters: each failing motor without a typed starter gets the first starter that passes on every source, marked
 * `starterSuggested` until it is accepted by editing it. A starter typed by hand (set, and not itself a suggestion) is never changed. */
export function suggestStarters(p: Project): StarterSuggestions {
  const ctx = context(p);
  const out: StarterSuggestions = { project: p, changed: [], typed: [], none: [] };
  const set = new Map<string, StarterSuggestion>();
  for (const f of startingMotors(p)) {
    if (startsOk(startOne(ctx, f).map((s) => s.row))) continue;
    if ((f.starter && !f.starterSuggested) || pos(f.startMultiple)) { out.typed.push(f.id); continue; }
    const pick = STARTER_ORDER.map((starter) => ({ starter, rows: startOne(ctx, { ...f, starter }).map((s) => s.row) })).find((c) => c.rows.length && startsOk(c.rows));
    if (!pick) { out.none.push(f.id); continue; }
    set.set(f.id, { id: f.id, from: starterOf(f), to: pick.starter, terminalDipPct: Math.max(...pick.rows.map((r) => r.terminalDipPct)) });
  }
  out.changed = [...set.values()];
  if (out.changed.length) out.project = { ...p, feeders: p.feeders.map((f) => (set.has(f.id) ? { ...f, starter: set.get(f.id)!.to, starterSuggested: true } : f)) };
  return out;
}
