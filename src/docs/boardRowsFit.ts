import type { Project } from '../types';
import { boardRowsDrawing, type BoardRowsSheet } from '../diagram/boardRowsSheet';
import { drawnProject, sheetForBoard, type DrawingSet, type DrawingSheet, type SheetSize } from '../model/drawingSet';
import { fitPanel } from './riserSheetFit';

/** The drawing of a board sheet with its busbar in rows and the paper it was laid out for. Undefined for any other sheet. */
export function boardRowsOn(project: Project, set: DrawingSet, s: DrawingSheet, cableRefs = false): { drawing: BoardRowsSheet; size: SheetSize } | undefined {
  const id = drawnProject(project, set, s).busRows;
  if (!id) return undefined;
  const sheetOf = Object.fromEntries([...sheetForBoard(project, set)].flatMap(([board, on]) => (on.id === s.id ? [] : [[board, on.number]])));
  return fitPanel(project, set, s, id, cableRefs, (o) => boardRowsDrawing(project, id, { ...o, sheetOf })!);
}
