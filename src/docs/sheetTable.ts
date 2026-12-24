/** A vertically merged cell in a sheet table's body (`rows`), 0-based row and column index with span >= 2. */
export interface SheetTableMerge { row: number; col: number; rowSpan: number }

/** A merged cell's text as printed: the device's name on its own line, its rating below. */
export const mergedText = (v: string) => v.replace(/^((?:ELCB|RCBO)\S*) /, '$1\n');

/** A table printed on a drawing sheet under the drawing (a DB's load schedule on its board sheet): the same rows for
 * the PDF (HTML) and the DXF / DWG (lines and text), at the sheet furniture's text height. */
export interface SheetTable {
  title: string;
  /** Lines above the table (incomer, location, watt per unit). */
  lines: string[];
  head: string[];
  rows: string[][];
  /** Total rows, printed bold. */
  foot: string[][];
  /** Column widths, relative (they are scaled to the table's width). */
  widths: number[];
  /** Columns aligned left (the rest centred). */
  left: number[];
  /** Merged body cells (optional; tables without it print as flat grids). */
  merges?: SheetTableMerge[];
}
/** Row height and line height (mm) at 2.5 mm text; the title's height. */
export const TABLE_ROW_MM = 4.4, TABLE_LINE_MM = 3.6, TABLE_TITLE_MM = 5;

/** Estimate wrapped line count for Arial text inside a box of widthMm (mm at scale 1). */
export function wrappedLineCount(text: string, widthMm: number, textMm = 2.5, bold = false): number {
  if (widthMm <= 0) return 1;
  const charW = textMm * (bold ? 0.62 : 0.56);
  const maxW = Math.max(charW, widthMm);
  let total = 0;
  for (const para of String(text ?? '').split(/\r?\n/)) {
    const words = para.trim().split(/\s+/).filter(Boolean);
    if (!words.length) { total++; continue; }
    let lines = 1, lineW = 0;
    for (const raw of words) {
      const parts = raw.length * charW > maxW ? raw.split(/(?<=[/-])/).filter(Boolean) : [raw];
      for (let j = 0; j < parts.length; j++) {
        const ww = parts[j].length * charW;
        const gap = j === 0 && lineW > 0 ? charW * 0.45 : 0;
        if (lineW > 0 && lineW + gap + ww > maxW) { lines++; lineW = ww; }
        else lineW += gap + ww;
      }
    }
    total += lines;
  }
  return Math.max(1, total);
}

/** Wrapped line count of the tallest header cell at the given table width (at least 2). */
export function tableHeadLines(t: SheetTable, widthMm?: number, textMm = 2.5): number {
  if (!widthMm || widthMm <= 0 || !t.head.length) return 2;
  const total = t.widths.reduce((a, b) => a + b, 0);
  if (total <= 0) return 2;
  let max = 1;
  for (let i = 0; i < t.head.length; i++) {
    const colW = Math.max(textMm * 0.62, widthMm * ((t.widths[i] ?? 0) / total) - 1.6);
    const lines = wrappedLineCount(t.head[i], colW, textMm, true);
    if (lines > max) max = lines;
  }
  return Math.max(2, max);
}

/** Height of the table's header row (mm at scale 1): 2 × TABLE_ROW_MM for 1–2 wrapped lines, plus 3.2 mm per extra line. */
export const tableHeadMm = (t: SheetTable, textMm = 2.5, widthMm?: number) => {
  const lines = tableHeadLines(t, widthMm, textMm);
  return (2 * TABLE_ROW_MM + Math.max(0, lines - 2) * 3.2) * (textMm / 2.5);
};

/** Total wrapped line count of the subtitle lines above the table at the given table width. */
export const tableSubtitleLines = (t: SheetTable, widthMm?: number, textMm = 2.5) =>
  !widthMm || widthMm <= 0 ? t.lines.length : t.lines.reduce((n, l) => n + wrappedLineCount(l, widthMm, textMm, false), 0);

/** The height a table takes on the sheet (mm at scale 1), its padding and wrapped headers included. */
export const tableHeightMm = (t: SheetTable, textMm = 2.5, widthMm?: number) =>
  (TABLE_TITLE_MM + tableSubtitleLines(t, widthMm, textMm) * TABLE_LINE_MM + (t.rows.length + t.foot.length) * TABLE_ROW_MM) * (textMm / 2.5) + tableHeadMm(t, textMm, widthMm) + 4;

/** Slice body rows `[start, end)` of a sheet table, clipping any merged cell that crosses the cut, re-basing row
 * indexes, and repeating the origin text on the continuation's first row of a clipped group. */
export function sliceSheetTableRows(t: SheetTable, start: number, end: number): { rows: string[][]; merges?: SheetTableMerge[] } {
  const rows = t.rows.slice(start, end);
  if (!t.merges?.length || !rows.length) return { rows, merges: undefined };
  const merges: SheetTableMerge[] = [];
  const cloned = new Set<number>();
  for (const m of t.merges) {
    if (m.row < 0 || m.row >= t.rows.length || m.rowSpan < 2) continue;
    const mEnd = Math.min(t.rows.length, m.row + m.rowSpan);
    const clipStart = Math.max(m.row, start), clipEnd = Math.min(mEnd, end);
    if (clipStart >= clipEnd) continue;
    const rel = clipStart - start;
    if (clipStart > m.row) {
      if (!cloned.has(rel)) { rows[rel] = rows[rel].slice(); cloned.add(rel); }
      rows[rel][m.col] = t.rows[m.row]?.[m.col] ?? '';
    }
    if (clipEnd - clipStart >= 2) merges.push({ row: rel, col: m.col, rowSpan: clipEnd - clipStart });
  }
  return { rows, merges: merges.length ? merges : undefined };
}

/** Split a sheet table that exceeds page 1's height into a page-1 slice (if at least one row fits) and continuation
 * chunks, each repeating the heading row and placing totals (`foot`) on the final chunk. */
export function splitSheetTable(t: SheetTable, textMm: number, firstW: number, firstMaxH: number, contW: number, contMaxH: number): { first?: SheetTable; rest: SheetTable[] } {
  if (tableHeightMm(t, textMm, firstW) <= firstMaxH) return { first: t, rest: [] };
  const scale = textMm / 2.5, rowH = TABLE_ROW_MM * scale;
  const overhead1 = (TABLE_TITLE_MM + tableSubtitleLines(t, firstW, textMm) * TABLE_LINE_MM) * scale + tableHeadMm(t, textMm, firstW) + 4;
  let fit1 = Math.floor((firstMaxH - overhead1) / rowH);
  if (fit1 >= t.rows.length && t.rows.length > 1) fit1 = t.rows.length - 1;
  let first: SheetTable | undefined;
  let offset = 0;
  let firstOnCont = false;
  if (fit1 >= 1 && t.rows.length > 0) {
    first = { ...t, ...sliceSheetTableRows(t, 0, fit1), foot: [] };
    offset = fit1;
  } else {
    firstOnCont = true;
  }
  const rest: SheetTable[] = [];
  for (;;) {
    const remLen = t.rows.length - offset;
    const isFirstChunk = firstOnCont && rest.length === 0;
    const chunkBase: SheetTable = {
      ...t,
      ...sliceSheetTableRows(t, offset, t.rows.length),
      title: isFirstChunk ? t.title : `${t.title} (continued)`,
      lines: isFirstChunk ? t.lines : [],
      foot: t.foot
    };
    if (tableHeightMm(chunkBase, textMm, contW) <= contMaxH || remLen === 0) {
      rest.push(chunkBase);
      break;
    }
    const overheadC = (TABLE_TITLE_MM + tableSubtitleLines(chunkBase, contW, textMm) * TABLE_LINE_MM) * scale + tableHeadMm(t, textMm, contW) + 4;
    let take = Math.max(1, Math.floor((contMaxH - overheadC) / rowH));
    if (take >= remLen) {
      if (remLen > 1) take = remLen - 1;
      else { rest.push({ ...chunkBase, foot: [] }); offset = t.rows.length; continue; }
    }
    rest.push({ ...chunkBase, ...sliceSheetTableRows(t, offset, offset + take), foot: [] });
    offset += take;
  }
  return { first, rest };
}
