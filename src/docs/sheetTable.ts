import { textWidth } from '../diagram/panelLabels';

/** A vertically merged cell in a sheet table's body (`rows`), 0-based row and column index with span >= 2. */
export interface SheetTableMerge { row: number; col: number; rowSpan: number }
/** One label/value pair in a ruled info block printed above a sheet table. */
export interface SheetTableInfoCell { label: string; value: string; bold?: boolean }
/** A ruled label/value info block above a sheet table (replaces plain `lines`). */
export interface SheetTableInfo { widths: number[]; rows: SheetTableInfoCell[][] }
/** A heading over `span` columns from column `at`, whose own headings then stand under it. */
export interface SheetTableGroup { at: number; span: number; label: string }
/** A bold row printed directly under `head` (e.g. WATT / UNIT), repeated on continuation pages. */
export interface SheetTableSubhead { label: string; labelSpan: number; cells: string[] }

/** A merged cell's text as printed: the device's name on its own line, its rating below. */
export const mergedText = (v: string) => v.replace(/^((?:ELCB|RCBO)\S*) /, '$1\n');

/** A table printed on a drawing sheet under the drawing (a DB's load schedule on its board sheet): the same rows for
 * the PDF (HTML) and the DXF / DWG (lines and text), at the sheet furniture's text height. */
export interface SheetTable {
  title: string;
  /** Lines above the table (incomer, location, watt per unit). */
  lines: string[];
  /** The lines stand between the title and the info block, not under it. */
  linesFirst?: boolean;
  /** Ruled label/value block above the table (replaces `lines` on the DB load schedule). */
  info?: SheetTableInfo;
  head: string[];
  /** Headings over several columns (Breaker over Type, A, Poles, kA); not with vertical headings. */
  groups?: SheetTableGroup[];
  /** Bold row printed immediately under `head` (WATT / UNIT), repeated on continuation pages. */
  subhead?: SheetTableSubhead;
  /** 0-based column indexes whose heading is rotated vertical (read bottom to top). */
  verticalHead?: number[];
  rows: string[][];
  /** 0-based body rows printed bold. */
  boldRows?: number[];
  /** Total rows, printed bold. */
  foot: string[][];
  /** Leading columns spanned and right-aligned in every `foot` row (label stored in column 0). */
  footSpan?: number;
  /** Column widths, relative (they are scaled to the table's width). */
  widths: number[];
  /** Columns aligned left (the rest centred). */
  left: number[];
  /** Merged body cells (optional; tables without it print as flat grids). */
  merges?: SheetTableMerge[];
  /** Wrap overflowing cells onto extra lines and grow row height instead of clipping with ellipsis. */
  wrap?: boolean;
}
/** Row height and line height (mm) at 2.5 mm text; the title's height. */
export const TABLE_ROW_MM = 4.4, TABLE_LINE_MM = 3.6, TABLE_TITLE_MM = 5;
/** Vertical heading row height, extra wrapped-line pitch, and gap under the info block (mm at 2.5 mm text). */
export const TABLE_VERT_HEAD_MM = 16, TABLE_WRAP_LINE_MM = 3.2, TABLE_INFO_GAP_MM = 1.5;

/** Scale relative column widths to physical widths summing to `widthMm`. */
export function tableColWidths(widths: number[], widthMm: number): number[] {
  const total = widths.reduce((a, b) => a + b, 0);
  return total > 0 ? widths.map((w) => (w / total) * widthMm) : widths.map(() => 0);
}

/** Estimate wrapped line count for Arial text inside a box of widthMm (mm at scale 1): each word by the average letter,
 * or by its own letters where they are wider (capitals), so a table is never taller on paper than planned. */
export function wrappedLineCount(text: string, widthMm: number, textMm = 2.5, bold = false): number {
  if (widthMm <= 0) return 1;
  const charW = textMm * (bold ? 0.62 : 0.56);
  const maxW = Math.max(charW, widthMm);
  const wordW = (s: string) => Math.max(s.length * charW, textWidth(s, textMm, bold));
  let total = 0;
  for (const para of String(text ?? '').split(/\r?\n/)) {
    const words = para.trim().split(/\s+/).filter(Boolean);
    if (!words.length) { total++; continue; }
    let lines = 1, lineW = 0;
    for (const raw of words) {
      const parts = wordW(raw) > maxW ? raw.split(/(?<=[/-])/).filter(Boolean) : [raw];
      for (let j = 0; j < parts.length; j++) {
        const ww = wordW(parts[j]);
        const gap = j === 0 && lineW > 0 ? charW * 0.45 : 0;
        if (lineW > 0 && lineW + gap + ww > maxW) { lines++; lineW = ww; }
        else lineW += gap + ww;
      }
    }
    total += lines;
  }
  return Math.max(1, total);
}

/** Heights (mm at scale 1) of each row in the ruled info block above the table. */
export function tableInfoRowHeights(info: SheetTableInfo | undefined, textMm = 2.5, widthMm?: number): number[] {
  if (!info?.rows.length) return [];
  const scale = textMm / 2.5;
  if (!widthMm || widthMm <= 0) return info.rows.map(() => TABLE_ROW_MM * scale);
  const cw = tableColWidths(info.widths, widthMm);
  const pad = 1.6 * scale;
  return info.rows.map((row) => {
    let max = 1;
    row.forEach((cell, j) => {
      const lw = Math.max(textMm * 0.62, (cw[2 * j] ?? 0) - pad);
      const vw = Math.max(textMm * (cell.bold ? 0.62 : 0.56), (cw[2 * j + 1] ?? 0) - pad);
      max = Math.max(max, wrappedLineCount(cell.label, lw, textMm, true), wrappedLineCount(cell.value, vw, textMm, !!cell.bold));
    });
    return (TABLE_ROW_MM + Math.max(0, max - 1) * TABLE_WRAP_LINE_MM) * scale;
  });
}

/** Total height (mm at scale 1) of the ruled info block above the table, including its bottom gap. */
export const tableInfoMm = (t: SheetTable, textMm = 2.5, widthMm?: number) => {
  const hs = tableInfoRowHeights(t.info, textMm, widthMm);
  return hs.length ? hs.reduce((a, b) => a + b, 0) + TABLE_INFO_GAP_MM * (textMm / 2.5) : 0;
};

/** Wrapped line count of the tallest horizontal header cell at the given table width (at least 2). */
export function tableHeadLines(t: SheetTable, widthMm?: number, textMm = 2.5): number {
  if (!widthMm || widthMm <= 0 || !t.head.length) return 2;
  const total = t.widths.reduce((a, b) => a + b, 0);
  if (total <= 0) return 2;
  const vert = new Set(t.verticalHead ?? []);
  let max = 1;
  for (let i = 0; i < t.head.length; i++) {
    if (vert.has(i)) continue;
    const colW = Math.max(textMm * 0.62, widthMm * ((t.widths[i] ?? 0) / total) - 1.6);
    // A column under a group heading has that heading's line above its own.
    const lines = wrappedLineCount(t.head[i], colW, textMm, true) + (t.groups?.some((g) => i >= g.at && i < g.at + g.span) ? 1 : 0);
    if (lines > max) max = lines;
  }
  return Math.max(2, max);
}

/** Height of the table's header row (mm at scale 1): horizontal wrapped height, or at least 16 mm (at 2.5 mm text)
 * when vertical headings are present so no rotated label is cut off. */
export const tableHeadMm = (t: SheetTable, textMm = 2.5, widthMm?: number) => {
  const scale = textMm / 2.5;
  const lines = tableHeadLines(t, widthMm, textMm);
  const horiz = (2 * TABLE_ROW_MM + Math.max(0, lines - 2) * TABLE_WRAP_LINE_MM) * scale;
  if (!t.verticalHead?.length) return horiz;
  const maxLen = Math.max(0, ...t.verticalHead.map((i) => String(t.head[i] ?? '').length));
  const vert = Math.max(TABLE_VERT_HEAD_MM * scale, maxLen * textMm * 0.58 + 1.8 * scale);
  return Math.max(horiz, vert);
};

/** Height (mm at scale 1) of the bold subhead row under the headings (WATT / UNIT), or 0 when absent. */
export function tableSubheadMm(t: SheetTable, textMm = 2.5, widthMm?: number): number {
  if (!t.subhead) return 0;
  const scale = textMm / 2.5;
  if (!widthMm || widthMm <= 0) return TABLE_ROW_MM * scale;
  const cw = tableColWidths(t.widths, widthMm);
  const pad = 1.6 * scale;
  const spanW = cw.slice(0, t.subhead.labelSpan).reduce((a, b) => a + b, 0);
  let max = wrappedLineCount(t.subhead.label, Math.max(textMm * 0.62, spanW - pad), textMm, true);
  t.subhead.cells.forEach((v, k) => {
    if (!v) return;
    const w = Math.max(textMm * 0.62, (cw[t.subhead!.labelSpan + k] ?? 0) - pad);
    max = Math.max(max, wrappedLineCount(v, w, textMm, true));
  });
  return (TABLE_ROW_MM + Math.max(0, max - 1) * TABLE_WRAP_LINE_MM) * scale;
}

/** Heights (mm at scale 1) of every body row, growing when `t.wrap` is on and a cell wraps onto multiple lines. */
export function tableBodyRowHeights(t: SheetTable, textMm = 2.5, widthMm?: number): number[] {
  const scale = textMm / 2.5, base = TABLE_ROW_MM * scale;
  if (!t.wrap || !widthMm || widthMm <= 0) return t.rows.map(() => base);
  const cw = tableColWidths(t.widths, widthMm);
  const pad = 1.6 * scale;
  const merged = new Set<string>();
  const validMerges: { row: number; col: number; span: number }[] = [];
  for (const m of t.merges ?? []) {
    if (m.row < 0 || m.row >= t.rows.length || m.rowSpan < 2) continue;
    const span = Math.min(m.rowSpan, t.rows.length - m.row);
    if (span < 2) continue;
    validMerges.push({ row: m.row, col: m.col, span });
    for (let d = 0; d < span; d++) merged.add(`${m.row + d}:${m.col}`);
  }
  const hs = t.rows.map((row, r) => {
    let max = 1;
    row.forEach((v, c) => {
      if (!v || merged.has(`${r}:${c}`)) return;
      const colW = Math.max(textMm * 0.56, (cw[c] ?? 0) - pad);
      max = Math.max(max, wrappedLineCount(v, colW, textMm, false));
    });
    return (TABLE_ROW_MM + Math.max(0, max - 1) * TABLE_WRAP_LINE_MM) * scale;
  });
  // Ensure every vertically merged cell has enough combined row height for its wrapped text.
  for (const m of validMerges) {
    const v = t.rows[m.row]?.[m.col] ?? '';
    if (!v) continue;
    const colW = Math.max(textMm * 0.56, (cw[m.col] ?? 0) - pad);
    const need = (TABLE_ROW_MM + Math.max(0, wrappedLineCount(mergedText(v), colW, textMm, false) - 1) * TABLE_WRAP_LINE_MM) * scale;
    let have = 0;
    for (let d = 0; d < m.span; d++) have += hs[m.row + d];
    if (need > have) {
      const extra = (need - have) / m.span;
      for (let d = 0; d < m.span; d++) hs[m.row + d] += extra;
    }
  }
  return hs;
}

/** Heights (mm at scale 1) of every footer row, growing when `t.wrap` is on and a cell wraps onto multiple lines. */
export function tableFootRowHeights(t: SheetTable, textMm = 2.5, widthMm?: number): number[] {
  const scale = textMm / 2.5, base = TABLE_ROW_MM * scale;
  if (!t.wrap || !widthMm || widthMm <= 0) return t.foot.map(() => base);
  const cw = tableColWidths(t.widths, widthMm);
  const pad = 1.6 * scale;
  const span = t.footSpan && t.footSpan > 1 ? Math.min(t.footSpan, t.head.length) : 0;
  const spanW = span ? cw.slice(0, span).reduce((a, b) => a + b, 0) : 0;
  return t.foot.map((row) => {
    let max = 1;
    if (span) {
      const label = row.slice(0, span).find((s) => s.trim()) ?? '';
      if (label) max = Math.max(max, wrappedLineCount(label, Math.max(textMm * 0.62, spanW - pad), textMm, true));
    }
    for (let c = span; c < row.length; c++) {
      if (!row[c]) continue;
      max = Math.max(max, wrappedLineCount(row[c], Math.max(textMm * 0.62, (cw[c] ?? 0) - pad), textMm, true));
    }
    return (TABLE_ROW_MM + Math.max(0, max - 1) * TABLE_WRAP_LINE_MM) * scale;
  });
}

/** Total wrapped line count of the subtitle lines above the table at the given table width. */
export const tableSubtitleLines = (t: SheetTable, widthMm?: number, textMm = 2.5) =>
  !widthMm || widthMm <= 0 ? t.lines.length : t.lines.reduce((n, l) => n + wrappedLineCount(l, widthMm, textMm, false), 0);

/** The height a table takes on the sheet (mm at scale 1), its info block, headings, unit row, wrapped rows and padding included. */
export const tableHeightMm = (t: SheetTable, textMm = 2.5, widthMm?: number) => {
  const scale = textMm / 2.5;
  const bodyH = tableBodyRowHeights(t, textMm, widthMm).reduce((a, b) => a + b, 0);
  const footH = tableFootRowHeights(t, textMm, widthMm).reduce((a, b) => a + b, 0);
  return (TABLE_TITLE_MM + tableSubtitleLines(t, widthMm, textMm) * TABLE_LINE_MM) * scale
    + tableInfoMm(t, textMm, widthMm)
    + tableHeadMm(t, textMm, widthMm)
    + tableSubheadMm(t, textMm, widthMm)
    + bodyH + footH + 4;
};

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

/** Count how many leading body rows fit inside `availH` given per-row heights. */
function fitRowCount(heights: number[], availH: number): number {
  let used = 0, count = 0;
  for (const h of heights) {
    if (used + h > availH + 1e-6) break;
    used += h; count++;
  }
  return count;
}

/** Split a sheet table that exceeds page 1's height into a page-1 slice (if at least one row fits) and continuation
 * chunks, each repeating the heading row (and WATT / UNIT row) and placing totals (`foot`) on the final chunk. */
export function splitSheetTable(t: SheetTable, textMm: number, firstW: number, firstMaxH: number, contW: number, contMaxH: number, contSuffix = ' (continued)'): { first?: SheetTable; rest: SheetTable[] } {
  if (tableHeightMm(t, textMm, firstW) <= firstMaxH) return { first: t, rest: [] };
  const overhead1 = tableHeightMm({ ...t, rows: [], foot: [], merges: undefined }, textMm, firstW);
  let fit1 = fitRowCount(tableBodyRowHeights(t, textMm, firstW), firstMaxH - overhead1);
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
      title: isFirstChunk ? t.title : `${t.title}${contSuffix}`,
      lines: isFirstChunk ? t.lines : [],
      info: isFirstChunk ? t.info : undefined,
      foot: t.foot
    };
    if (tableHeightMm(chunkBase, textMm, contW) <= contMaxH || remLen === 0) {
      rest.push(chunkBase);
      break;
    }
    const overheadC = tableHeightMm({ ...chunkBase, rows: [], foot: [], merges: undefined }, textMm, contW);
    let take = Math.max(1, fitRowCount(tableBodyRowHeights(chunkBase, textMm, contW), contMaxH - overheadC));
    if (take >= remLen) {
      if (remLen > 1) take = remLen - 1;
      else { rest.push({ ...chunkBase, foot: [] }); offset = t.rows.length; continue; }
    }
    rest.push({ ...chunkBase, ...sliceSheetTableRows(t, offset, offset + take), foot: [] });
    offset += take;
  }
  return { first, rest };
}
