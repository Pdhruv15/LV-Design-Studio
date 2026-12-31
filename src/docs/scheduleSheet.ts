import { splitSheetTable, tableHeightMm, TABLE_LINE_MM, TABLE_TITLE_MM, wrappedLineCount, type SheetTable } from './sheetTable';

/** A sheet that is a schedule only (no drawing): its table from the top of the sheet, then the notes and a
 * small table on their right under it, or two tables side by side with the notes across the sheet under them. The PDF (sldSheet.ts) and the DXF (sheetDxf.ts) print the same pages. */
export interface ScheduleSheet { table: SheetTable; under?: SheetTable; beside?: SheetTable; notes: string[] }
/** What one page of it prints: a part of the table, and on the last page what stands under it: the tables and the notes in columns (their
 * widths at scale 1), and notes across the sheet. */
export interface SchedulePage { table?: SheetTable; under?: { columns: { widthMm: number; table?: SheetTable; notes?: string[] }[]; heightMm: number; notes?: string[] } }

/** Width of the small table, the gap to the notes on its left, and the gap above both (mm at scale 1). */
export const UNDER_TABLE_MM = 150, UNDER_GAP_MM = 8, UNDER_TOP_MM = 4;

/** The small table's width on a sheet of this width: half of a narrow one (A4, A3 portrait). */
export const underTableMm = (widthMm: number) => Math.min(UNDER_TABLE_MM, (widthMm - UNDER_GAP_MM) / 2);

/** Notes as printed, numbered. */
export const scheduleNotes = (notes: string[]) => notes.map((n, i) => `${i + 1}. ${n}`);

/** Height of a NOTES block in a column of this width (mm at scale 1). */
export const notesHeightMm = (notes: string[], textMm: number, widthMm: number) =>
  (TABLE_TITLE_MM + scheduleNotes(notes).reduce((n, t) => n + wrappedLineCount(t, widthMm, textMm), 0) * TABLE_LINE_MM) * (textMm / 2.5);

/** What stands under the schedule: the notes with one table on their right, or two tables with the notes under them. */
function underOf(s: ScheduleSheet, textMm: number, w: number): NonNullable<SchedulePage['under']> {
  const one = s.under ?? s.beside;
  if (!one) return { columns: [], heightMm: 0, notes: s.notes };
  if (!s.under || !s.beside) {
    const uw = underTableMm(w), nw = w - uw - UNDER_GAP_MM;
    return { columns: [{ widthMm: nw, notes: s.notes }, { widthMm: uw, table: one }], heightMm: Math.max(tableHeightMm(one, textMm, uw), notesHeightMm(s.notes, textMm, nw)) };
  }
  const sum = (t: SheetTable) => t.widths.reduce((a, b) => a + b, 0), share = sum(s.under) / (sum(s.under) + sum(s.beside));
  const lw = (w - UNDER_GAP_MM) * share, rw = w - UNDER_GAP_MM - lw;
  return { columns: [{ widthMm: lw, table: s.under }, { widthMm: rw, table: s.beside }], heightMm: Math.max(tableHeightMm(s.under, textMm, lw), tableHeightMm(s.beside, textMm, rw)), notes: s.notes };
}

/** The pages of a schedule sheet in a body of w × h mm (scale 1): the table continues over sheets, and the small table
 * with the notes stays whole, under the table's last part or on a page of its own. */
export function schedulePages(s: ScheduleSheet, textMm: number, w: number, h: number): SchedulePage[] {
  const { first, rest } = splitSheetTable(s.table, textMm, w, h, w, h);
  const parts = [...(first ? [first] : []), ...rest];
  const pages: SchedulePage[] = parts.map((table) => ({ table }));
  const under = underOf(s, textMm, w);
  const underH = UNDER_TOP_MM + under.heightMm + (under.notes ? (under.columns.length ? UNDER_TOP_MM : 0) + notesHeightMm(under.notes, textMm, w) : 0);
  const last = pages[pages.length - 1];
  if (last?.table && tableHeightMm(last.table, textMm, w) + underH <= h) last.under = under;
  else pages.push({ under });
  return pages;
}
