import { C_MAX, feedsFault, impedanceToBoard, motorsRun } from './electrical';
import { boardVoltageV } from './boardVoltage';
import { faultPointResult } from './faultPoints';
import { transformerOutage } from './scenario';
import { isMotor } from './motor';
import type { Board, Project, RunningCase } from '../types';

// Running cases of a short circuit study: each case ticks which sources run. The fault table takes Ik″ max from the
// strongest case and Ik min from the weakest, each with the name of the case that gave it.

export interface RunningSource { key: string; label: string; kind: 'supply' | 'generator' | 'motors' | 'inverters' }

export const MOTORS_KEY = 'motors';
export const supplyKey = (boardId: string): string => `${boardId}:supply`;
export const genKey = (boardId: string): string => `${boardId}:gen`;
export const invKey = (boardId: string): string => `${boardId}:inv`;
const hasInverters = (p: Project, b: Board): boolean => p.feeders.some((f) => f.boardId === b.id && feedsFault(f));
const hasSet = (b: Board): boolean => !!b.standby && b.standby.kva > 0;

/** What can run: the supply of each first board, each generator set (a standby set at a board) and the motors (when they count). */
export function runningSources(p: Project): RunningSource[] {
  const out: RunningSource[] = [];
  for (const b of p.boards) if (!b.upstreamId) out.push({ key: supplyKey(b.id), label: `Supply at ${b.id}`, kind: 'supply' });
  for (const b of p.boards) if (hasSet(b)) out.push({ key: genKey(b.id), label: `Generator at ${b.id}${b.standby!.parallel ? ', in parallel' : ''}`, kind: 'generator' });
  for (const b of p.boards) if (hasInverters(p, b)) out.push({ key: invKey(b.id), label: `PV / battery on ${b.id}`, kind: 'inverters' });
  if (motorsRun(p) && p.feeders.some(isMotor)) out.push({ key: MOTORS_KEY, label: 'Motors', kind: 'motors' });
  return out;
}

/** The first board's network fed by its generator set alone: the transformer and grid are replaced by the set as an LV supply. */
function islandOf(q: Project, boardId: string): Project {
  const b = q.boards.find((x) => x.id === boardId);
  if (!b?.standby) return q;
  const sb = b.standby;
  const { sourceKva: _kva, sourceImpedancePct: _z, sourceXr: _xr, sourcePkKw: _pk, ...rest } = b;
  const supply = {
    ...b.supply, kind: 'generator' as const, ratedKva: sb.kva, xdPct: sb.xdPct, raPct: sb.raPct, xdTransientPct: sb.xdTransientPct,
    faultKa: undefined, faultKaMin: undefined, sustainedMultiple: undefined, faultMultiple: undefined, fedBy: undefined, xr: undefined
  };
  return {
    ...q,
    boards: q.boards.map((x) => (x.id === boardId ? { ...rest, supply, standby: { ...sb, parallel: false } } : x)),
    ties: q.ties?.map((t) => { if (t.a !== boardId && t.b !== boardId) return t; const { closed: _closed, ...open } = t; return open; })
  };
}

/** A closed or open bus coupler joins this first board to another transformer-fed board (an outage closes it: the grid still feeds it). */
const hasTie = (q: Project, boardId: string): boolean => (q.ties ?? []).some((t) => (t.a === boardId || t.b === boardId) && q.boards.some((x) => x.id === (t.a === boardId ? t.b : t.a) && !x.upstreamId && !!x.sourceKva));
/** Whether a ticked inverter circuit sits on the first board or any board below it. */
function invertersRun(p: Project, rootId: string, on: Set<string>): boolean {
  const tree = new Set([rootId]);
  for (let added = true; added; ) { added = false; for (const b of p.boards) if (b.upstreamId && tree.has(b.upstreamId) && !tree.has(b.id)) { tree.add(b.id); added = true; } }
  return p.boards.some((b) => tree.has(b.id) && hasInverters(p, b) && on.has(invKey(b.id)));
}

/** The project as it runs in one case: sources not ticked are off (a standby transformer is not one of them, so it stays open). A generator not ticked is not in parallel, the motors
 * off add no fault current, a first board whose supply is not ticked is out (its bus coupler closes as in a transformer
 * outage) or, with its generator ticked, runs on the generator alone. */
export function projectForCase(p: Project, c: RunningCase): Project {
  const on = new Set(c.sources);
  let q: Project = p;
  if (!on.has(MOTORS_KEY) && motorsRun(p)) q = { ...q, motorContribution: false };
  if (q.boards.some((b) => b.standby?.parallel && !on.has(genKey(b.id)))) {
    q = { ...q, boards: q.boards.map((b) => (b.standby?.parallel && !on.has(genKey(b.id)) ? { ...b, standby: { ...b.standby, parallel: false } } : b)) };
  }
  const off = p.boards.filter((b) => hasInverters(p, b) && !on.has(invKey(b.id))).map((b) => b.id);
  if (off.length) q = { ...q, invertersOff: off };
  for (const b of p.boards) {
    if (b.upstreamId || on.has(supplyKey(b.id))) continue;
    if (hasSet(b) && on.has(genKey(b.id))) q = islandOf(q, b.id);
    else if (!hasTie(q, b.id) && invertersRun(p, b.id, on)) q = { ...q, boards: q.boards.map((x) => (x.id === b.id ? { ...x, supplyOff: true } : x)) };
    else q = transformerOutage(q, b.id, false).project;
  }
  return q;
}

/** The two cases of a study with none of its own: everything running, and the weakest supply on its own (motors and sets off). */
export function autoCases(p: Project): RunningCase[] {
  const sources = runningSources(p);
  const all: RunningCase = { id: 'all', name: 'All sources', sources: sources.map((s) => s.key) };
  let weakest: { key: string; ka: number } | undefined;
  for (const s of sources.filter((x) => x.kind === 'supply')) {
    const boardId = s.key.slice(0, -':supply'.length);
    const q = projectForCase(p, { id: 'w', name: 'w', sources: [s.key] });
    if (!q.boards.some((b) => b.id === boardId)) continue;
    const z = impedanceToBoard(q, boardId), zz = Math.hypot(z.r, z.x);
    const ka = zz > 0 ? (C_MAX * boardVoltageV(q, boardId)) / Math.sqrt(3) / zz / 1000 : Infinity;
    if (!weakest || ka < weakest.ka - 1e-9) weakest = { key: s.key, ka };
  }
  if (!weakest || (all.sources.length === 1 && all.sources[0] === weakest.key)) return [all];
  return [all, { id: 'weakest', name: 'Weakest supply alone', sources: [weakest.key] }];
}

/** The project's own cases, else the two automatic ones. */
export const casesOf = (p: Project): RunningCase[] => (p.runningCases?.length ? p.runningCases : autoCases(p));

export interface CaseFigures {
  /** Strongest case: the largest Ik″, kA, and the case that gave it. */
  ikMaxKa: number; maxCase: string;
  /** Weakest case: the smallest minimum Ik, kA (undefined when no case has one), and the case that gave it. */
  ikMinKa?: number; minCase?: string;
  /** Lowest breaking capacity of the point against the strongest case; false when any case is above it. */
  icuOk?: boolean;
  /** The name of a case in which the point is in an island fed by inverters alone (about k × I_rated, protective devices may not disconnect in time). */
  inverterOnlyCase?: string;
}

/** Ik″ max and Ik min of each fault point over the running cases, by point id. A point with no result in any case is absent. */
export function faultByCase(p: Project): Record<string, CaseFigures> {
  const runs = casesOf(p).map((c) => ({ c, q: projectForCase(p, c) }));
  const out: Record<string, CaseFigures> = {};
  for (const point of p.faultPoints ?? []) {
    let fig: CaseFigures | undefined;
    for (const { c, q } of runs) {
      const r = faultPointResult(q, point);
      if (r.problem || !Number.isFinite(r.ikKa)) continue;
      fig ??= { ikMaxKa: r.ikKa, maxCase: c.name, icuOk: r.icuOk };
      if (r.ikKa > fig.ikMaxKa) { fig.ikMaxKa = r.ikKa; fig.maxCase = c.name; }
      if (r.inverterOnly && !fig.inverterOnlyCase) fig.inverterOnlyCase = c.name;
      if (r.icuOk === false || fig.icuOk === undefined) fig.icuOk = r.icuOk === false ? false : fig.icuOk ?? r.icuOk;
      const min = r.ikMinKa;
      if (min !== undefined && Number.isFinite(min)) {
        const fewer = fig.ikMinKa !== undefined && Math.abs(min - fig.ikMinKa) <= 1e-9 && c.sources.length < (runs.find((x) => x.c.name === fig!.minCase)?.c.sources.length ?? Infinity);
        if (fig.ikMinKa === undefined || min < fig.ikMinKa - 1e-9 || fewer) { fig.ikMinKa = min; fig.minCase = c.name; }
      }
    }
    if (fig) out[point.id] = fig;
  }
  return out;
}
