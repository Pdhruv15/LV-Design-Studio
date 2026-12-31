import { splitSheetTable, tableHeightMm, TABLE_LINE_MM, TABLE_TITLE_MM, type SheetTable } from './sheetTable';
import { notesHeightMm } from './scheduleSheet';

/** A sheet that draws one board for all the boards equal to it (src/docs/typicalSheet.ts). */
export interface TypicalSheet {
  heading: string;
  line: string;
  /** The load schedule of each board, under the drawing. */
  table: SheetTable;
  /** The boards, one a row, beside the drawing. */
  list: SheetTable;
  /** Printed before the sheet's own notes. */
  notes: string[];
  /** On a set without a legend sheet. */
  abbreviations?: SheetTable;
}
export type TypicalBlock = { table: SheetTable; h: number } | { notes: string[]; h: number } | { legend: true; h: number };
/** The first page: the drawing over the schedule on the left, the list and the notes on the right; then what did not
 * fit, on further pages, in columns as wide as the right one, a table in the page's full width. mm at scale 1. */
export interface TypicalPages {
  headH: number; leftW: number; colW: number; drawH: number;
  /** mm of paper per unit of the drawing. */
  scale: number;
  table?: { table: SheetTable; h: number };
  right: TypicalBlock[];
  rest: ({ table: SheetTable; h: number } | { columns: TypicalBlock[][] })[];
}

export const TYPICAL_COL_MM = 132, TYPICAL_GAP_MM = 6;
/** Between the blocks of a column. */
export const TYPICAL_BLOCK_GAP_MM = 2;
/** The right column's width on a sheet of this width. */
export const typicalColMm = (w: number) => Math.min(TYPICAL_COL_MM, w * 0.36);

/** The same pages for the PDF (sldSheet.ts) and the DXF (sheetDxf.ts), in a body of w × h mm (scale 1). */
export function typicalPages(t: TypicalSheet, drawing: { w: number; h: number }, notes: string[], legendH: number, tm: number, w: number, h: number): TypicalPages {
  const headH = (TABLE_TITLE_MM + TABLE_LINE_MM) * (tm / 2.5) + 1, colW = typicalColMm(w), leftW = w - colW - TYPICAL_GAP_MM, avail = h - headH;
  // The schedule whole under the drawing, or on a sheet of its own when that leaves the drawing under a third of the height.
  const tableH = tableHeightMm(t.table, tm, leftW), under = avail - tableH - 2 >= avail * 0.35;
  const drawH = Math.min(avail - (under ? tableH + 2 : 0), (leftW * drawing.h) / drawing.w);
  const { first, rest } = splitSheetTable(t.list, tm, colW, avail, w, h);
  const right: TypicalBlock[] = first ? [{ table: first, h: tableHeightMm(first, tm, colW) }] : [];
  const pages: TypicalPages['rest'] = [];
  if (!under) { const s = splitSheetTable(t.table, tm, w, h, w, h); for (const table of [...(s.first ? [s.first] : []), ...s.rest]) pages.push({ table, h: tableHeightMm(table, tm, w) }); }
  for (const table of rest) pages.push({ table, h: tableHeightMm(table, tm, w) });
  // Notes, legend and abbreviations below the list while there is room, then in columns on further sheets.
  const blocks: TypicalBlock[] = [
    ...(notes.length ? [{ notes, h: notesHeightMm(notes, tm, colW) }] : []),
    ...(legendH > 0 ? [{ legend: true as const, h: legendH }] : []),
    ...(t.abbreviations ? [{ table: t.abbreviations, h: tableHeightMm(t.abbreviations, tm, colW) }] : [])
  ];
  let used = right.reduce((a, b) => a + b.h, 0), columns: TypicalBlock[][] = [], colH = 0, left = !rest.length;
  const perPage = Math.max(1, Math.floor((w + TYPICAL_GAP_MM) / (colW + TYPICAL_GAP_MM)));
  for (const b of blocks) {
    if (left && used + TYPICAL_BLOCK_GAP_MM + b.h <= avail) { right.push(b); used += TYPICAL_BLOCK_GAP_MM + b.h; continue; }
    left = false;
    const col = columns[columns.length - 1];
    if (col && colH + TYPICAL_BLOCK_GAP_MM + b.h <= h) { col.push(b); colH += TYPICAL_BLOCK_GAP_MM + b.h; continue; }
    if (columns.length === perPage) { pages.push({ columns }); columns = []; }
    columns.push([b]); colH = b.h;
  }
  if (columns.length) pages.push({ columns });
  return { headH, leftW, colW, drawH, scale: Math.min(leftW / drawing.w, drawH / drawing.h), ...(under ? { table: { table: t.table, h: tableH } } : {}), right, rest: pages };
}
