import { splitSheetTable, tableHeightMm, TABLE_LINE_MM, TABLE_TITLE_MM, wrappedLineCount, type SheetTable } from './sheetTable';

/** A sheet that is a schedule only (no drawing): its table from the top of the sheet, then a small table beside the
 * notes under it. The PDF (sldSheet.ts) and the DXF (sheetDxf.ts) print the same pages. */
export interface ScheduleSheet { table: SheetTable; under: SheetTable; notes: string[] }
/** What one page of it prints: a part of the table, and on the last page the small table and the notes. */
export interface SchedulePage { table?: SheetTable; under?: { table: SheetTable; notes: string[] } }

/** Width of the small table, the gap to the notes beside it, and the gap above both (mm at scale 1). */
export const UNDER_TABLE_MM = 150, UNDER_GAP_MM = 8, UNDER_TOP_MM = 4;

/** The small table's width on a sheet of this width: half of a narrow one (A4, A3 portrait). */
export const underTableMm = (widthMm: number) => Math.min(UNDER_TABLE_MM, (widthMm - UNDER_GAP_MM) / 2);

/** Notes as printed, numbered. */
export const scheduleNotes = (notes: string[]) => notes.map((n, i) => `${i + 1}. ${n}`);

/** Height of a NOTES block in a column of this width (mm at scale 1). */
export const notesHeightMm = (notes: string[], textMm: number, widthMm: number) =>
  (TABLE_TITLE_MM + scheduleNotes(notes).reduce((n, t) => n + wrappedLineCount(t, widthMm, textMm), 0) * TABLE_LINE_MM) * (textMm / 2.5);

/** The pages of a schedule sheet in a body of w × h mm (scale 1): the table continues over sheets, and the small table
 * with the notes stays whole, under the table's last part or on a page of its own. */
export function schedulePages(s: ScheduleSheet, textMm: number, w: number, h: number): SchedulePage[] {
  const { first, rest } = splitSheetTable(s.table, textMm, w, h, w, h);
  const parts = [...(first ? [first] : []), ...rest];
  const pages: SchedulePage[] = parts.map((table) => ({ table }));
  const uw = underTableMm(w), under = { table: s.under, notes: s.notes };
  const underH = UNDER_TOP_MM + Math.max(tableHeightMm(s.under, textMm, uw), notesHeightMm(s.notes, textMm, w - uw - UNDER_GAP_MM));
  const last = pages[pages.length - 1];
  if (last?.table && tableHeightMm(last.table, textMm, w) + underH <= h) last.under = under;
  else pages.push({ under });
  return pages;
}
