import type { Feeder, Project } from '../types';
import { feedersOn, perProject } from './network';
import { phaseSeenFrom } from './boardPhases';

/** When a circuit runs. Only 'always' is in the normal demand:
 *  - 'standby': the spare unit of a duty / standby set, which runs in place of a duty unit;
 *  - 'fire': runs only in a fire. It counts in full on the generator and in the supply's fire check.
 * The circuit's own cable and breaker always carry its full load. */
export type CircuitDuty = 'always' | 'standby' | 'fire';

/** Incomers, generation circuits and capacitor banks have no duty of their own. */
export const dutyOf = (f: Feeder): CircuitDuty =>
  f.feedsBoardId || f.generation || f.kvar ? 'always' : f.fireOnly ? 'fire' : f.standbyUnit ? 'standby' : 'always';

/** The two stored marks of a duty: what the circuit form writes. */
export const dutyPatch = (d: CircuitDuty): Pick<Feeder, 'standbyUnit' | 'fireOnly'> => ({ standbyUnit: d === 'standby' || undefined, fireOnly: d === 'fire' || undefined });

/** kW the circuit draws while it runs, for its own cable and breaker: a standby or fire-only unit at its full load. */
export const runningKw = (f: Feeder): number => (dutyOf(f) === 'always' ? f.loadKw * f.demandFactor : f.loadKw);

/** kW the circuit adds to the normal demand of its board. */
export const normalKw = (f: Feeder): number => (dutyOf(f) === 'always' ? f.loadKw * f.demandFactor : 0);

const tanPhi = (f: Feeder) => Math.tan(Math.acos(Math.min(Math.max(f.powerFactor, 0.01), 1)));

/** Whether any circuit is fire-only, or standby: read once per project, as most projects have neither. */
const hasFire = (project: Project): boolean => perProject(project, 'hasFire', () => project.feeders.some((f) => dutyOf(f) === 'fire'));
const hasStandby = (project: Project): boolean => perProject(project, 'hasStandby', () => project.feeders.some((f) => dutyOf(f) === 'standby'));

/** The fire-only circuits at and below a board. */
export function fireCircuits(project: Project, boardId: string): Feeder[] {
  const out: Feeder[] = [];
  const seen = new Set<string>();
  const visit = (id: string) => {
    if (seen.has(id)) return;
    seen.add(id);
    for (const f of feedersOn(project, id)) {
      if (f.feedsBoardId) visit(f.feedsBoardId);
      else if (dutyOf(f) === 'fire') out.push(f);
    }
  };
  if (hasFire(project)) visit(boardId);
  return out;
}

export interface FirePhase { p: number; q: number }
/** Fire-only load at and below a board, kW and kvar per phase, in full (no demand or diversity factor). */
export function firePhasePQ(project: Project, boardId: string): Record<'R' | 'Y' | 'B', FirePhase> {
  const out = { R: { p: 0, q: 0 }, Y: { p: 0, q: 0 }, B: { p: 0, q: 0 } };
  for (const f of fireCircuits(project, boardId)) {
    const q = f.loadKw * tanPhi(f);
    const on = phaseSeenFrom(project, boardId, f);
    if (on) { out[on].p += f.loadKw; out[on].q += q; continue; }
    for (const ph of ['R', 'Y', 'B'] as const) { out[ph].p += f.loadKw / 3; out[ph].q += q / 3; }
  }
  return out;
}
/** Fire-only load at and below a board, kW and kvar. */
export function fireLoad(project: Project, boardId: string): FirePhase {
  const x = firePhasePQ(project, boardId);
  return { p: x.R.p + x.Y.p + x.B.p, q: x.R.q + x.Y.q + x.B.q };
}

/** The project as it runs in a fire: the normal demand keeps running (nothing is taken as shed) and the fire-only loads run in full. */
export function fireView(project: Project): Project {
  if (project.fireMode || !hasFire(project)) return project;
  return perProject(project, 'fireView', () => ({ ...project, fireMode: true }));
}

/** The project cables and breakers above a circuit are sized on: a fire, and each standby unit with no duty unit of
 * its size on its own board counted as running, since nothing there stops when it starts. */
export function cableView(project: Project): Project {
  if (project.fireMode === 'cables' || (!hasFire(project) && !hasStandby(project))) return project;
  return perProject(project, 'cableView', () => {
    const alone = new Set(project.feeders.filter((f) => dutyOf(f) === 'standby'
      && !feedersOn(project, f.boardId).some((d) => dutyOf(d) === 'always' && !d.feedsBoardId && !d.generation && !d.kvar && d.loadType === f.loadType && normalKw(d) >= f.loadKw - 1e-9)));
    return { ...project, fireMode: 'cables' as const, feeders: alone.size ? project.feeders.map((f) => (alone.has(f) ? { ...f, standbyUnit: undefined, demandFactor: 1 } : f)) : project.feeders };
  });
}
