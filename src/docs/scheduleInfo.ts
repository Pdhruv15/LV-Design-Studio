import type { Project } from '../types';
import { isSubstationSheet, sheetForBoard, type DrawingSet, type DrawingSheet } from '../model/drawingSet';
import { fillParams } from '../model/params';
import { sharedNote, sharedSchedules } from '../model/scheduleSet';
import { panelSchedule } from './panelSchedule';
import type { ScheduleSheet } from './scheduleSheet';
import type { SheetInfo } from './sldSheet';
import { substationSchedule } from './substationSchedule';

/** What a schedule sheet prints: the substation's or its board's load schedule, with the equal boards it stands for and
 * the sheet's own notes. Undefined when its board, or the last transformer, is gone. */
export function scheduleOfSheet(project: Project, set: DrawingSet, s: DrawingSheet): ScheduleSheet | undefined {
  const own = (s.notes ?? []).filter((n) => n.trim()).map((n) => fillParams(n, project));
  const t = isSubstationSheet(s) ? substationSchedule(project, set) : panelSchedule(project, s.boards[0], sheetForBoard(project, set).get(s.boards[0])?.number);
  const same = sharedSchedules(project, set).get(s.id);
  return t && { ...t, notes: [...(same ? [sharedNote(same)] : []), ...t.notes, ...own] };
}

/** A sheet's title block values with its schedule in place of a drawing. */
export const scheduleInfo = (info: SheetInfo, schedule: ScheduleSheet): SheetInfo => ({ ...info, schedule, notes: [], notesOff: true, abbreviations: [] });
