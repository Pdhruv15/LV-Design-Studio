import type { Project } from '../types';
import { boardSummary } from '../calc/summary';
import { withNetwork } from '../calc/network';
import { findFloor, floorList } from '../model/levels';
import type { DrawingSet, DrawingSheet } from '../model/drawingSet';
import { phasesOfWays, runsOfRefs, typicalSheets } from '../model/typicalBoards';
import { eachBoardSchedule } from './panelSchedule';
import type { SheetTable } from './sheetTable';
import type { TypicalSheet } from './typicalLayout';

/** A sheet that draws one board for all the boards equal to it: the load schedule of each board, and the list of the
 * boards with what differs from one to the next. */

export const typicalSheet = (project: Project, set: DrawingSet, s: DrawingSheet): TypicalSheet | undefined => {
  const t = typicalSheets(project, set).get(s.id);
  return t && withNetwork(project, () => sheetOf(project, t.ids));
};

function sheetOf(p: Project, ids: string[]): TypicalSheet | undefined {
  const [lead] = ids, table = eachBoardSchedule(p, lead);
  if (!table) return undefined;
  const boards = ids.map((id) => p.boards.find((b) => b.id === id)!);
  const floors = boards.map((b) => findFloor(p.building, b.level));
  const incomers = boards.map((b) => p.feeders.find((f) => f.feedsBoardId === b.id));
  const taps = boards.map((b) => {
    const riser = (p.busRisers ?? []).find((r) => r.sourceBoardId === b.upstreamId && r.floors.some((f) => f.boardId === b.id));
    return riser && { riser: riser.name, no: riser.floors.filter((f) => f.boardId).findIndex((f) => f.boardId === b.id) + 1 };
  });
  const phases = ids.map((id) => phasesOfWays(p, id));
  const sm = boards.map((b) => boardSummary(p, b));
  const col = (head: string, width: number, cells: string[]) => ({ head, width, cells });
  const differ = (v: unknown[]) => new Set(v).size > 1;
  const fed = boards.map((b, i) => taps[i]?.riser ?? b.upstreamId ?? '—');
  const n = phases[0].map((w) => w.way);
  const cols = [
    col('Board', 24, ids),
    ...(floors.some(Boolean) ? [col('Level', 14, floors.map((f) => f?.tag ?? '—'))] : []),
    ...(differ(fed) ? [col('Fed from', 28, fed)] : []),
    ...(taps.some(Boolean) ? [col('Tap-off', 15, taps.map((t) => (t ? `TO-${String(t.no).padStart(2, '0')}` : '—')))] : []),
    ...(differ(phases.map((w) => w.map((q) => q.phase).join())) ? [col(`Way${n.length > 1 ? 's' : ''} ${n.join(', ')} on phase`, 24, phases.map((w) => w.map((q) => q.phase).join(', ')))] : []),
    ...(differ(incomers.map((f) => f?.lengthM)) ? [col('Incoming cable m', 18, incomers.map((f) => (f ? String(f.lengthM) : '—')))] : []),
    col('Fault current kA', 18, sm.map((q) => (Number.isFinite(q.faultKA) ? q.faultKA.toFixed(1) : '—'))),
    col('Voltage drop', 18, sm.map((q) => `${(100 - q.voltagePct).toFixed(1)} %`))
  ];
  const list: SheetTable = {
    title: 'BOARDS ON THIS SHEET', lines: [], head: cols.map((c) => c.head), rows: ids.map((_, i) => cols.map((c) => c.cells[i])), foot: [], widths: cols.map((c) => c.width), left: [], wrap: true
  };
  // Floors between the first and the last with no such board.
  const at = new Set(floors.flatMap((f) => (f ? [f.key] : [])));
  const bld = new Set(floors.map((f) => f?.buildingId)), all = bld.size === 1 && floors[0] ? floorList(p.building).filter((f) => f.buildingId === floors[0]!.buildingId) : [];
  const from = all.findIndex((f) => at.has(f.key)), to = all.length - 1 - [...all].reverse().findIndex((f) => at.has(f.key));
  const gaps = all.slice(from, to + 1).filter((f) => !at.has(f.key)).map((f) => f.tag);
  const down = (id: string) => p.feeders.find((f) => f.boardId === id && f.feedsBoardId)?.feedsBoardId;
  const [d0, d1] = [down(lead), down(ids[1])];
  const runs = runsOfRefs(ids).map(([a, b]) => (a === b ? a : `${a} to ${b}`));
  return {
    heading: `TYPICAL BOARD — ${(runs.length > 3 ? `${lead} and ${ids.length - 1} more` : runs.length > 1 ? `${runs.slice(0, -1).join(', ')} and ${runs[runs.length - 1]}` : runs[0]).toUpperCase()} (${ids.length} BOARDS)`,
    line: `${lead} is drawn. The other ${ids.length - 1 === 1 ? 'board is' : `${ids.length - 1} boards are`} the same, except for the values in the list.`,
    table, list,
    notes: [
      ...(gaps.length && gaps.length <= 4 ? [`No board of this type on ${gaps.join(', ')}.`] : []),
      'Fault current and voltage drop in the list are at the board.',
      ...(d0 && d1 ? [`Board and circuit names change with the board: ${d0} is ${d1} on ${ids[1]}.`] : [])
    ]
  };
}
