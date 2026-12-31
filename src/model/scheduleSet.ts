import type { Project } from '../types';
import { isScheduleCircuit } from '../calc/loadSchedule';
import { feedersOn } from '../calc/network';
import { boardsInSupplyOrder } from '../calc/summary';
import { panelScheduleBoards } from '../docs/panelSchedule';
import type { DrawingSet, DrawingSheet } from './drawingSet';
import { equalBoards, typicalSheets } from './typicalBoards';

/** Which load schedules a drawing set has, and which it is short of. A board has its schedule on a sheet of its own (a
 * DB: under its circuit diagram), on the sheet of a typical board, or on the schedule sheet of a board equal to it. */

interface Coverage { shared: Map<string, string[]>; panels: string[]; dbs: string[]; boards: string[] }

function coverage(p: Project, set: DrawingSet): Coverage {
  const out: Coverage = { shared: new Map(), panels: [], dbs: [], boards: [] };
  const typical = new Set([...typicalSheets(p, set).values()].flatMap((t) => t.ids));
  const look = (ids: string[], own: (s: DrawingSheet) => boolean, leads: string[]) => {
    const sheetOf = new Map<string, string>();
    for (const s of set.sheets) if (own(s) && s.boards[0] && !sheetOf.has(s.boards[0])) sheetOf.set(s.boards[0], s.id);
    for (const group of equalBoards(p, ids.filter((id) => sheetOf.has(id) || !typical.has(id)))) {
      const lead = group.find((id) => sheetOf.has(id)), others = group.filter((id) => !sheetOf.has(id));
      if (!lead) { leads.push(group[0]); out.boards.push(...group); } else if (others.length) out.shared.set(sheetOf.get(lead)!, [lead, ...others]);
    }
  };
  // A DB without numbered final circuits has nothing for the distribution schedule: it gets the panels' form.
  const panels = new Set(panelScheduleBoards(p).map((b) => b.id)), form = new Map<string, 'panel' | 'db'>();
  for (const b of boardsInSupplyOrder(p)) {
    const ways = feedersOn(p, b.id);
    if (ways.length) form.set(b.id, panels.has(b.id) || !ways.some(isScheduleCircuit) ? 'panel' : 'db');
  }
  const of = (k: 'panel' | 'db') => [...form].filter(([, v]) => v === k).map(([id]) => id);
  look(of('panel'), (s) => s.kind === 'schedule' && !s.view, out.panels);
  look(of('db'), (s) => (s.kind === 'board' && !!s.schedule) || (s.kind === 'schedule' && !s.view), out.dbs);
  return out;
}

/** The schedule sheets that stand for boards equal to their own: the sheet's board, then the others. */
export const sharedSchedules = (p: Project, set: DrawingSet): Map<string, string[]> => coverage(p, set).shared;

export interface MissingSchedules {
  /** The project has transformers and the set no substation schedule. */
  substation: boolean;
  /** The first of each kind of equal boards without a schedule: main, sub-main and emergency boards, and DBs. */
  panels: string[];
  dbs: string[];
  /** Every board without one. */
  boards: string[];
}
export function missingSchedules(p: Project, set: DrawingSet): MissingSchedules {
  const { panels, dbs, boards } = coverage(p, set);
  return { substation: p.boards.some((b) => !b.upstreamId && b.sourceKva) && !set.sheets.some((s) => s.kind === 'schedule' && s.view === 'substation'), panels, dbs, boards };
}

/** References that count up in one place as runs: "DB-1-A to DB-9-A, DB-12-A". */
export function refRuns(ids: readonly string[]): string {
  const parts = ids.map((id) => ({ id, t: id.split(/(\d+)/) }));
  const runs = (k: number) => {
    const rest = (t: string[]) => t.map((x, i) => (i === k ? '#' : x)).join('');
    const order = [...parts].sort((a, b) => (rest(a.t) < rest(b.t) ? -1 : rest(a.t) > rest(b.t) ? 1 : Number(a.t[k]) - Number(b.t[k])));
    const out: (typeof parts)[] = [];
    for (const x of order) {
      const run = out[out.length - 1], last = run?.[run.length - 1];
      if (last && rest(last.t) === rest(x.t) && Number(x.t[k]) === Number(last.t[k]) + 1) run.push(x); else out.push([x]);
    }
    return out;
  };
  let best = parts.map((x) => [x]);
  for (let k = 1; k < Math.max(0, ...parts.map((x) => x.t.length)); k += 2) { const r = runs(k); if (r.length < best.length) best = r; }
  return best.map((r) => (r.length > 2 ? `${r[0].id} to ${r[r.length - 1].id}` : r.map((x) => x.id).join(', '))).join(', ');
}

/** The note on a schedule sheet that stands for equal boards. */
export const sharedNote = (ids: readonly string[]): string =>
  `This schedule is for ${ids.length} equal boards: ${refRuns(ids)}. They have the same circuits, breakers and cables. The level, supply, phase of single-phase circuits, incoming cable length, fault current and voltage drop shown are those of ${ids[0]}.`;
