import type { Board, Project } from '../types';
import { boardsInSupplyOrder } from '../calc/summary';
import { boardOf, feedersOn, perProject } from '../calc/network';
import { isScheduleCircuit } from '../calc/loadSchedule';
import { roleOf } from './emergency';

/** Load schedule groups in submission order: TCL summary, main LV panels,
 * busbar riser, sub-mains, DBs, the emergency system (EMDB → ESMDB → EDB and
 * emergency MCCs), MCCs, then any other panels (UPS, meter cabinets …). */
export type ScheduleGroup = 'mdb' | 'smdb' | 'db' | 'emg' | 'mcc' | 'other';
export const SCHEDULE_GROUPS: { key: ScheduleGroup; label: string }[] = [
  { key: 'mdb', label: 'MDB' },
  { key: 'smdb', label: 'SMDB' },
  { key: 'db', label: 'DB' },
  { key: 'emg', label: 'Emergency' },
  { key: 'mcc', label: 'MCC' },
  { key: 'other', label: 'Others' }
];

/** True for an explicitly emergency panel, or any panel below an EMDB. */
function inEmergency(project: Project, b: Board): boolean {
  if (b.kind === 'EDB' || b.kind === 'ESMDB' || b.kind === 'EMCC' || b.kind === 'LV-EMDB') return true;
  const seen = new Set<string>();
  for (let x: Board | undefined = b; x && !seen.has(x.id); x = x.upstreamId ? boardOf(project, x.upstreamId) : undefined) {
    seen.add(x.id);
    if (x.kind === 'EMDB' || x.kind === 'LV-EMDB') return true;
  }
  return false;
}

export function scheduleGroupOf(project: Project, b: Board): ScheduleGroup {
  if (inEmergency(project, b)) return 'emg';
  const kind = b.kind ?? (b.upstreamId ? 'DB' : 'MDB');
  if (kind === 'MCC') return 'mcc';
  if (kind === 'MDB' || kind === 'LV-MDB' || kind === 'LV-ACB' || (!b.upstreamId && kind !== 'UPS')) return 'mdb';
  if (kind === 'SMDB') return 'smdb';
  if (kind === 'DB') return 'db';
  return 'other';
}

/** Panels whose schedule still needs filling: a DB with no circuits, or a panel with no outgoing loads. */
export function incompleteSchedules(project: Project): Set<string> {
  return perProject(project, 'incompleteSchedules', () => {
    const out = new Set<string>();
    for (const b of project.boards) {
      const on = feedersOn(project, b.id);
      if (scheduleGroupOf(project, b) === 'db' || ['DB', 'EDB'].includes(b.kind ?? 'DB') ? !on.some(isScheduleCircuit) : !on.length) out.add(b.id);
    }
    return out;
  });
}

const EMG_ORDER: Record<string, number> = { 'LV-EMDB': -1, EMDB: 0, ESMDB: 1, EDB: 2, EMCC: 3, FP: 4 };

/** Supply rank of an emergency panel: EMDB, then ESMDB, then EDB, then emergency MCCs. */
export const emergencyRank = (project: Project, b: Board): number => EMG_ORDER[roleOf(project, b)] ?? 3;

/** Boards of each group, in supply order (emergency: EMDB, then ESMDB, then EDB, then emergency MCCs). */
export function scheduleGroups(project: Project): Record<ScheduleGroup, Board[]> {
  const out: Record<ScheduleGroup, Board[]> = { mdb: [], smdb: [], db: [], emg: [], mcc: [], other: [] };
  for (const b of boardsInSupplyOrder(project)) out[scheduleGroupOf(project, b)].push(b);
  const rank = (b: Board) => emergencyRank(project, b);
  out.emg = out.emg.map((b, i) => ({ b, i })).sort((x, y) => rank(x.b) - rank(y.b) || x.i - y.i).map((x) => x.b);
  return out;
}

/** Every panel in the order of the schedule's tabs and chips: the groups in submission order, each in its own order. */
export function scheduleBoardOrder(groups: Record<ScheduleGroup, Board[]>): Board[] {
  return SCHEDULE_GROUPS.flatMap(({ key }) => groups[key]);
}
