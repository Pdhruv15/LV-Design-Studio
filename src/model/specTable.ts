import type { SpecCell, SpecTable } from './specDoc';

/**
 * Rich typed-table model: cleaning untrusted input, grid layout with merges and cell styles, merging and splitting
 * cells, formatting cells, column resizing, and row/column insertion and deletion that keep all parts in step.
 */

export const TABLE_MAX_ROWS = 200, TABLE_MAX_COLS = 30;
export interface CellArea { r0: number; c0: number; r1: number; c1: number }
export interface GridCell { r: number; c: number; rs: number; cs: number; text: string; align?: 'left' | 'center' | 'right'; b?: true }

const round1 = (v: number): number => Math.round(v * 10) / 10;
const CELL_KEY = /^(0|[1-9]\d*),(0|[1-9]\d*)$/;

/** Scales positive numbers to sum to 100, rounded to 0.1 %, keeping every entry positive. */
function normWidths(raw: number[]): number[] {
  const total = raw.reduce((a, b) => a + b, 0);
  const out = raw.map((x) => Math.max(0.1, round1((x / total) * 100)));
  const diff = round1(100 - out.reduce((a, b) => a + b, 0));
  if (diff !== 0) {
    let idx = out.length - 1;
    if (out[idx] + diff < 0.1) idx = out.reduce((best, x, i) => (x > out[best] ? i : best), 0);
    out[idx] = round1(out[idx] + diff);
  }
  return out;
}

/** Builds a clean table, omitting empty optional parts and ignoring malformed values. Never throws. */
export function cleanTable(t: SpecTable): SpecTable {
  const raw = (t && typeof t === 'object' ? t : {}) as unknown as Record<string, unknown>;
  const rows: string[][] = Array.isArray(raw.rows)
    ? raw.rows.map((r) => (Array.isArray(r) ? r.map((v) => (typeof v === 'string' ? v : '')) : []))
    : [];
  const nr = rows.length, nc = rows[0]?.length ?? 0;
  const header = typeof raw.header === 'boolean' ? raw.header : undefined;
  const hasHeader = header !== false;

  let widths: number[] | undefined;
  if (nc > 0 && Array.isArray(raw.widths) && raw.widths.length === nc
    && raw.widths.every((x) => typeof x === 'number' && Number.isFinite(x) && x > 0)) {
    widths = normWidths(raw.widths as number[]);
  }

  const merges: [number, number, number, number][] = [];
  if (nr > 0 && nc > 0 && Array.isArray(raw.merges)) {
    const used = new Set<string>();
    for (const item of raw.merges) {
      if (!Array.isArray(item) || item.length !== 4) continue;
      const [r, c, rs, cs] = item as unknown[];
      if (!Number.isInteger(r) || !Number.isInteger(c) || !Number.isInteger(rs) || !Number.isInteger(cs)) continue;
      const mr = r as number, mc = c as number, mrs = rs as number, mcs = cs as number;
      if (mr < 0 || mc < 0 || mrs < 1 || mcs < 1 || (mrs === 1 && mcs === 1)) continue;
      if (mr + mrs > nr || mc + mcs > nc) continue;
      // Print repeats the header row on page breaks, so it cannot be merged with body rows.
      if (hasHeader && mr === 0 && mrs > 1) continue;
      let ok = true;
      for (let ri = mr; ri < mr + mrs && ok; ri++) {
        if (mc + mcs > rows[ri].length) { ok = false; break; }
        for (let ci = mc; ci < mc + mcs; ci++) {
          if (used.has(`${ri},${ci}`)) { ok = false; break; }
        }
      }
      if (!ok) continue;
      for (let ri = mr; ri < mr + mrs; ri++) for (let ci = mc; ci < mc + mcs; ci++) used.add(`${ri},${ci}`);
      merges.push([mr, mc, mrs, mcs]);
    }
  }

  const cells: Record<string, SpecCell> = {};
  if (nr > 0 && raw.cells && typeof raw.cells === 'object' && !Array.isArray(raw.cells)) {
    for (const [k, v] of Object.entries(raw.cells as Record<string, unknown>)) {
      if (!CELL_KEY.test(k) || !v || typeof v !== 'object' || Array.isArray(v)) continue;
      const [r, c] = k.split(',').map(Number);
      if (r < 0 || r >= nr || c < 0 || c >= rows[r].length) continue;
      const src = v as Record<string, unknown>;
      const cell: SpecCell = {};
      if (src.align === 'left' || src.align === 'center' || src.align === 'right') cell.align = src.align;
      if (src.b === true) cell.b = true;
      if (cell.align || cell.b) cells[k] = cell;
    }
  }

  const note = typeof raw.note === 'string' ? raw.note : undefined;
  return {
    rows,
    ...(header !== undefined ? { header } : {}),
    ...(widths ? { widths } : {}),
    ...(merges.length ? { merges } : {}),
    ...(Object.keys(cells).length ? { cells } : {}),
    ...(note !== undefined ? { note } : {})
  };
}

/** The one layout view of a typed table read by the page, PDF and Word: cells covered by a merge are omitted. */
export function tableGrid(t: SpecTable): GridCell[][] {
  const ct = cleanTable(t);
  const spans = new Map<string, [number, number]>();
  const covered = new Set<string>();
  for (const [mr, mc, mrs, mcs] of ct.merges ?? []) {
    spans.set(`${mr},${mc}`, [mrs, mcs]);
    for (let ri = mr; ri < mr + mrs; ri++) {
      for (let ci = mc; ci < mc + mcs; ci++) {
        if (ri !== mr || ci !== mc) covered.add(`${ri},${ci}`);
      }
    }
  }
  return ct.rows.map((row, r) => {
    const out: GridCell[] = [];
    for (let c = 0; c < row.length; c++) {
      const k = `${r},${c}`;
      if (covered.has(k)) continue;
      const [rs, cs] = spans.get(k) ?? [1, 1];
      const fmt = ct.cells?.[k];
      out.push({ r, c, rs, cs, text: row[c], ...(fmt?.align ? { align: fmt.align } : {}), ...(fmt?.b ? { b: true } : {}) });
    }
    return out;
  });
}

function normArea(nr: number, nc: number, area: CellArea): CellArea | undefined {
  if (nr <= 0 || nc <= 0) return undefined;
  const r0 = Math.max(0, Math.min(nr - 1, Math.min(area.r0, area.r1)));
  const r1 = Math.max(0, Math.min(nr - 1, Math.max(area.r0, area.r1)));
  const c0 = Math.max(0, Math.min(nc - 1, Math.min(area.c0, area.c1)));
  const c1 = Math.max(0, Math.min(nc - 1, Math.max(area.c0, area.c1)));
  return { r0, c0, r1, c1 };
}

const hitsMerge = (a: CellArea, [mr, mc, mrs, mcs]: [number, number, number, number]): boolean =>
  mr <= a.r1 && mr + mrs - 1 >= a.r0 && mc <= a.c1 && mc + mcs - 1 >= a.c0;

/** Grows a rectangular area until it fully contains every merge it touches. */
export function expandArea(t: SpecTable, area: CellArea): CellArea {
  const ct = cleanTable(t);
  const nr = ct.rows.length, nc = ct.rows[0]?.length ?? 0;
  const base = normArea(nr, nc, area);
  if (!base) return { r0: 0, c0: 0, r1: 0, c1: 0 };
  let { r0, c0, r1, c1 } = base;
  const merges = ct.merges ?? [];
  let changed = true;
  while (changed) {
    changed = false;
    for (const m of merges) {
      if (!hitsMerge({ r0, c0, r1, c1 }, m)) continue;
      const [mr, mc, mrs, mcs] = m;
      const nr0 = Math.min(r0, mr), nc0 = Math.min(c0, mc);
      const nr1 = Math.max(r1, mr + mrs - 1), nc1 = Math.max(c1, mc + mcs - 1);
      if (nr0 !== r0 || nc0 !== c0 || nr1 !== r1 || nc1 !== c1) {
        r0 = nr0; c0 = nc0; r1 = nr1; c1 = nc1;
        changed = true;
      }
    }
  }
  return { r0, c0, r1, c1 };
}

/** Whether the area (grown to hold every merge it touches) can be merged into a single cell. */
export function canMerge(t: SpecTable, area: CellArea): boolean {
  const ct = cleanTable(t);
  const nr = ct.rows.length, nc = ct.rows[0]?.length ?? 0;
  if (!normArea(nr, nc, area)) return false;
  const g = expandArea(ct, area);
  if (g.r0 === g.r1 && g.c0 === g.c1) return false;
  if (ct.header !== false && g.r0 === 0 && g.r1 > 0) return false;
  // Already one single merge covering the exact same area: nothing would change.
  if (ct.merges?.some(([mr, mc, mrs, mcs]) => mr === g.r0 && mc === g.c0 && mr + mrs - 1 === g.r1 && mc + mcs - 1 === g.c1)) return false;
  return true;
}

/** Whether any merge touches the area. */
export function hasMergeIn(t: SpecTable, area: CellArea): boolean {
  const ct = cleanTable(t);
  const a = normArea(ct.rows.length, ct.rows[0]?.length ?? 0, area);
  return !!a && !!(ct.merges?.some((m) => hitsMerge(a, m)));
}

/** Merges the grown area into its top-left cell, joining non-empty texts with a space. Returns `t` if unchanged. */
export function mergeCells(t: SpecTable, r0: number, c0: number, r1: number, c1: number): SpecTable {
  if (!canMerge(t, { r0, c0, r1, c1 })) return t;
  const ct = cleanTable(t);
  const g = expandArea(ct, { r0, c0, r1, c1 });
  const rows = ct.rows.map((r) => [...r]);
  const parts: string[] = [];
  for (let r = g.r0; r <= g.r1; r++) {
    for (let c = g.c0; c <= g.c1; c++) {
      const v = rows[r][c].trim();
      if (v) parts.push(v);
      rows[r][c] = '';
    }
  }
  rows[g.r0][g.c0] = parts.join(' ');
  const merges: [number, number, number, number][] = [
    ...(ct.merges ?? []).filter((m) => !hitsMerge(g, m)),
    [g.r0, g.c0, g.r1 - g.r0 + 1, g.c1 - g.c0 + 1]
  ];
  let cells: Record<string, SpecCell> | undefined;
  if (ct.cells) {
    const next: Record<string, SpecCell> = {};
    for (const [k, v] of Object.entries(ct.cells)) {
      const [cr, cc] = k.split(',').map(Number);
      if (cr >= g.r0 && cr <= g.r1 && cc >= g.c0 && cc <= g.c1 && (cr !== g.r0 || cc !== g.c0)) continue;
      next[k] = { ...v };
    }
    if (Object.keys(next).length) cells = next;
  }
  const { merges: _m, cells: _c, ...rest } = ct;
  return { ...rest, rows, merges, ...(cells ? { cells } : {}) };
}

/** Drops every merge touched by the area. Returns `t` when no merge is touched. */
export function splitCells(t: SpecTable, r0: number, c0: number, r1: number, c1: number): SpecTable {
  const ct = cleanTable(t);
  const a = normArea(ct.rows.length, ct.rows[0]?.length ?? 0, { r0, c0, r1, c1 });
  if (!a || !ct.merges?.length) return t;
  const kept = ct.merges.filter((m) => !hitsMerge(a, m));
  if (kept.length === ct.merges.length) return t;
  const { merges: _m, ...rest } = ct;
  return kept.length ? { ...rest, merges: kept } : rest;
}

/** Sets alignment and/or bold on the visible cells in the area, omitting defaults (body: left, header: centre). */
export function formatCells(t: SpecTable, area: CellArea, fmt: { align?: 'left' | 'center' | 'right'; b?: boolean }): SpecTable {
  const ct = cleanTable(t);
  const nr = ct.rows.length, nc = ct.rows[0]?.length ?? 0;
  if (!normArea(nr, nc, area)) return ct;
  const g = expandArea(ct, area);
  const hasHeader = ct.header !== false;
  const covered = new Set<string>();
  for (const [mr, mc, mrs, mcs] of ct.merges ?? []) {
    for (let ri = mr; ri < mr + mrs; ri++) for (let ci = mc; ci < mc + mcs; ci++) if (ri !== mr || ci !== mc) covered.add(`${ri},${ci}`);
  }
  const nextCells: Record<string, SpecCell> = {};
  for (const [k, v] of Object.entries(ct.cells ?? {})) nextCells[k] = { ...v };
  for (let r = g.r0; r <= g.r1; r++) {
    for (let c = g.c0; c <= g.c1; c++) {
      const k = `${r},${c}`;
      if (covered.has(k)) continue;
      const cur: SpecCell = { ...(nextCells[k] ?? {}) };
      const isHead = hasHeader && r === 0;
      if (fmt.align !== undefined) {
        const def = isHead ? 'center' : 'left';
        if (fmt.align === def) delete cur.align;
        else cur.align = fmt.align;
      }
      if (fmt.b !== undefined) {
        if (isHead || !fmt.b) delete cur.b;
        else cur.b = true;
      }
      if (cur.align || cur.b) nextCells[k] = cur;
      else delete nextCells[k];
    }
  }
  const { cells: _c, ...rest } = ct;
  return Object.keys(nextCells).length ? { ...rest, cells: nextCells } : rest;
}

/** Moves the boundary between column `i` and `i + 1` by `delta` percentage points (min 3 % each, sum 100, 0.1 % step). */
export function resizeCol(widths: number[], i: number, delta: number): number[] {
  if (i < 0 || i >= widths.length - 1 || !Number.isFinite(delta)) return [...widths];
  const base = normWidths(widths);
  const sumOthers = round1(base.reduce((s, w, idx) => (idx === i || idx === i + 1 ? s : s + w), 0));
  const pair = round1(100 - sumOthers);
  const min = Math.min(3, pair / 2);
  const w0 = round1(Math.min(pair - min, Math.max(min, base[i] + delta)));
  const w1 = round1(pair - w0);
  const out = [...base];
  out[i] = w0;
  out[i + 1] = w1;
  return out;
}

/** Origin key of cell `(r, c)` (its merge origin when covered, else `"r,c"`). */
function originKey(merges: [number, number, number, number][] | undefined, r: number, c: number): string {
  for (const [mr, mc, mrs, mcs] of merges ?? []) {
    if (r >= mr && r < mr + mrs && c >= mc && c < mc + mcs) return `${mr},${mc}`;
  }
  return `${r},${c}`;
}

/** Adds an empty row after row `r` (at the end when none), keeping merges and cell formats in step. */
export function addRow(t: SpecTable, r = t.rows.length - 1): SpecTable {
  const nr = t.rows.length, nc = t.rows[0]?.length ?? 0;
  if (nr >= TABLE_MAX_ROWS) return t;
  const at = Math.max(-1, Math.min(nr - 1, r)), ins = at + 1;
  const rows = t.rows.map((x) => [...x]);
  rows.splice(ins, 0, Array.from({ length: nc }, () => ''));
  if (!t.widths && !t.merges && !t.cells && t.note === undefined) return { ...t, rows };

  const ct = cleanTable(t), hasHeader = ct.header !== false;
  const merges: [number, number, number, number][] = (ct.merges ?? []).map(([mr, mc, mrs, mcs]) => {
    if (ins <= mr) return [mr + 1, mc, mrs, mcs];
    if (ins < mr + mrs) return [mr, mc, mrs + 1, mcs];
    return [mr, mc, mrs, mcs];
  });
  const coveredNew = new Set<number>();
  for (const [mr, mc, mrs, mcs] of merges) {
    if (ins > mr && ins < mr + mrs) for (let ci = mc; ci < mc + mcs; ci++) coveredNew.add(ci);
  }
  const nextCells: Record<string, SpecCell> = {};
  for (const [k, v] of Object.entries(ct.cells ?? {})) {
    const [cr, cc] = k.split(',').map(Number);
    nextCells[`${cr >= ins ? cr + 1 : cr},${cc}`] = { ...v };
  }
  // New row takes alignment (not bold) of the row it follows, or of the row below when that is the header row.
  const srcRow = hasHeader && at === 0 ? (nr > 1 ? 1 : -1) : at;
  if (srcRow >= 0 && ct.cells) {
    for (let c = 0; c < nc; c++) {
      if (coveredNew.has(c)) continue;
      const align = ct.cells[originKey(ct.merges, srcRow, c)]?.align;
      if (align && align !== 'left') nextCells[`${ins},${c}`] = { align };
    }
  }
  const { merges: _m, cells: _c, ...rest } = ct;
  return { ...rest, rows, ...(merges.length ? { merges } : {}), ...(Object.keys(nextCells).length ? { cells: nextCells } : {}) };
}

/** Adds an empty column after column `c` (at the end when none), halving that column's width and taking its body alignment. */
export function addCol(t: SpecTable, c = (t.rows[0]?.length ?? 0) - 1): SpecTable {
  const nr = t.rows.length, nc = t.rows[0]?.length ?? 0;
  if (nc >= TABLE_MAX_COLS) return t;
  const at = Math.max(-1, Math.min(nc - 1, c)), ins = at + 1;
  const rows = t.rows.map((x) => [...x.slice(0, ins), '', ...x.slice(ins)]);
  if (!t.widths && !t.merges && !t.cells && t.note === undefined) return { ...t, rows };

  const ct = cleanTable(t), hasHeader = ct.header !== false;
  let widths: number[] | undefined;
  if (ct.widths) {
    const src = Math.max(0, at), w = ct.widths[src];
    const half = round1(w / 2), restW = round1(w - half);
    const raw = at >= 0
      ? [...ct.widths.slice(0, src), half, restW, ...ct.widths.slice(src + 1)]
      : [half, restW, ...ct.widths.slice(1)];
    widths = raw.every((x) => x >= 0.1) ? raw : normWidths(raw.map((x) => Math.max(0.1, x)));
  }
  const merges: [number, number, number, number][] = (ct.merges ?? []).map(([mr, mc, mrs, mcs]) => {
    if (ins <= mc) return [mr, mc + 1, mrs, mcs];
    if (ins < mc + mcs) return [mr, mc, mrs, mcs + 1];
    return [mr, mc, mrs, mcs];
  });
  const coveredNew = new Set<number>();
  for (const [mr, mc, mrs, mcs] of merges) {
    if (ins > mc && ins < mc + mcs) for (let ri = mr; ri < mr + mrs; ri++) coveredNew.add(ri);
  }
  const nextCells: Record<string, SpecCell> = {};
  for (const [k, v] of Object.entries(ct.cells ?? {})) {
    const [cr, cc] = k.split(',').map(Number);
    nextCells[`${cr},${cc >= ins ? cc + 1 : cc}`] = { ...v };
  }
  const srcCol = Math.max(0, at);
  if (ct.cells) {
    for (let r = 0; r < nr; r++) {
      if ((hasHeader && r === 0) || coveredNew.has(r)) continue;
      const align = ct.cells[originKey(ct.merges, r, srcCol)]?.align;
      if (align && align !== 'left') nextCells[`${r},${ins}`] = { align };
    }
  }
  const { widths: _w, merges: _m, cells: _c, ...rest } = ct;
  return {
    ...rest, rows,
    ...(widths ? { widths } : {}),
    ...(merges.length ? { merges } : {}),
    ...(Object.keys(nextCells).length ? { cells: nextCells } : {})
  };
}

/** Deletes row `r` (the last one stays), shrinking merges and moving text when a merge's first row goes. */
export function deleteRow(t: SpecTable, r: number): SpecTable {
  const nr = t.rows.length;
  if (nr <= 1 || r < 0 || r >= nr) return t;
  if (!t.widths && !t.merges && !t.cells && t.note === undefined) return { ...t, rows: t.rows.filter((_, i) => i !== r) };

  const ct = cleanTable(t);
  const rows = ct.rows.map((x) => [...x]);
  const cellsCopy: Record<string, SpecCell> = {};
  for (const [k, v] of Object.entries(ct.cells ?? {})) cellsCopy[k] = { ...v };
  const merges: [number, number, number, number][] = [];
  for (const [mr, mc, mrs, mcs] of ct.merges ?? []) {
    if (r < mr) merges.push([mr - 1, mc, mrs, mcs]);
    else if (r >= mr && r < mr + mrs) {
      if (r === mr && mrs > 1) {
        rows[mr + 1][mc] = rows[mr][mc];
        if (cellsCopy[`${mr},${mc}`]) cellsCopy[`${mr + 1},${mc}`] = cellsCopy[`${mr},${mc}`];
      }
      if (mrs - 1 > 1 || mcs > 1) merges.push([mr, mc, mrs - 1, mcs]);
    } else merges.push([mr, mc, mrs, mcs]);
  }
  rows.splice(r, 1);
  const nextCells: Record<string, SpecCell> = {};
  for (const [k, v] of Object.entries(cellsCopy)) {
    const [cr, cc] = k.split(',').map(Number);
    if (cr === r) continue;
    nextCells[`${cr > r ? cr - 1 : cr},${cc}`] = v;
  }
  const { merges: _m, cells: _c, ...rest } = ct;
  return cleanTable({
    ...rest, rows,
    ...(merges.length ? { merges } : {}),
    ...(Object.keys(nextCells).length ? { cells: nextCells } : {})
  });
}

/** Deletes column `c` (the last one stays), shrinking merges, moving text and sharing freed width in proportion. */
export function deleteCol(t: SpecTable, c: number): SpecTable {
  const nc = t.rows[0]?.length ?? 0;
  if (nc <= 1 || c < 0 || c >= nc) return t;
  if (!t.widths && !t.merges && !t.cells && t.note === undefined) return { ...t, rows: t.rows.map((x) => x.filter((_, j) => j !== c)) };

  const ct = cleanTable(t);
  const rows = ct.rows.map((x) => [...x]);
  const cellsCopy: Record<string, SpecCell> = {};
  for (const [k, v] of Object.entries(ct.cells ?? {})) cellsCopy[k] = { ...v };
  const merges: [number, number, number, number][] = [];
  for (const [mr, mc, mrs, mcs] of ct.merges ?? []) {
    if (c < mc) merges.push([mr, mc - 1, mrs, mcs]);
    else if (c >= mc && c < mc + mcs) {
      if (c === mc && mcs > 1) {
        rows[mr][mc + 1] = rows[mr][mc];
        if (cellsCopy[`${mr},${mc}`]) cellsCopy[`${mr},${mc + 1}`] = cellsCopy[`${mr},${mc}`];
      }
      if (mrs > 1 || mcs - 1 > 1) merges.push([mr, mc, mrs, mcs - 1]);
    } else merges.push([mr, mc, mrs, mcs]);
  }
  const nextRows = rows.map((x) => x.filter((_, j) => j !== c));
  const nextCells: Record<string, SpecCell> = {};
  for (const [k, v] of Object.entries(cellsCopy)) {
    const [cr, cc] = k.split(',').map(Number);
    if (cc === c) continue;
    nextCells[`${cr},${cc > c ? cc - 1 : cc}`] = v;
  }
  const widths = ct.widths ? normWidths(ct.widths.filter((_, j) => j !== c)) : undefined;
  const { widths: _w, merges: _m, cells: _c, ...rest } = ct;
  return cleanTable({
    ...rest, rows: nextRows,
    ...(widths ? { widths } : {}),
    ...(merges.length ? { merges } : {}),
    ...(Object.keys(nextCells).length ? { cells: nextCells } : {})
  });
}
