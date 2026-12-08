import { cellAt } from '../calc/sheetFormula';
import { sheetValues, shown, type Sheet } from './sheets';

/**
 * Revision diff for built-in spreadsheets: compares two versions of a sheet or workbook and lists every
 * added, removed or changed cell (both raw formula/input and live evaluated display value).
 */

export interface SheetCellDiff {
  cell: string;
  kind: 'added' | 'removed' | 'changed';
  beforeRaw?: string;
  afterRaw?: string;
  beforeShown?: string;
  afterShown?: string;
}

export interface SheetDiffSummary {
  name: string;
  status: 'added' | 'removed' | 'changed' | 'unchanged';
  changes: SheetCellDiff[];
}

function sortCells(keys: string[]): string[] {
  return [...keys].sort((a, b) => {
    const pa = cellAt(a), pb = cellAt(b);
    if (!pa || !pb) return a.localeCompare(b);
    return pa.row - pb.row || pa.col - pb.col;
  });
}

/** Cell-by-cell diff between two versions of a sheet. */
export function diffSheets(before: Sheet, after: Sheet, beforeAll?: Sheet[], afterAll?: Sheet[]): SheetCellDiff[] {
  const vb = sheetValues(before, beforeAll), va = sheetValues(after, afterAll);
  const keys = sortCells([...new Set([...Object.keys(before.cells), ...Object.keys(after.cells)])]);
  const out: SheetCellDiff[] = [];
  for (const k of keys) {
    const rb = before.cells[k], ra = after.cells[k];
    const sb = rb !== undefined ? shown(vb[k], before.styles?.[k]?.fmt) : undefined;
    const sa = ra !== undefined ? shown(va[k], after.styles?.[k]?.fmt) : undefined;
    if (rb === undefined && ra !== undefined) out.push({ cell: k, kind: 'added', afterRaw: ra, afterShown: sa });
    else if (rb !== undefined && ra === undefined) out.push({ cell: k, kind: 'removed', beforeRaw: rb, beforeShown: sb });
    else if (rb !== ra || sb !== sa) out.push({ cell: k, kind: 'changed', beforeRaw: rb, afterRaw: ra, beforeShown: sb, afterShown: sa });
  }
  return out;
}

/** Workbook-level diff matching sheets by name (case-insensitive). */
export function diffBooks(before: Sheet[], after: Sheet[]): SheetDiffSummary[] {
  const bMap = new Map(before.map((s) => [s.name.toLowerCase(), s]));
  const aMap = new Map(after.map((s) => [s.name.toLowerCase(), s]));
  const out: SheetDiffSummary[] = [];

  for (const a of after) {
    const b = bMap.get(a.name.toLowerCase());
    if (!b) {
      const changes = diffSheets({ ...a, cells: {} }, a, [], after);
      out.push({ name: a.name, status: 'added', changes });
    } else {
      const changes = diffSheets(b, a, before, after);
      out.push({ name: a.name, status: changes.length ? 'changed' : 'unchanged', changes });
    }
  }
  for (const b of before) {
    if (!aMap.has(b.name.toLowerCase())) {
      const changes = diffSheets(b, { ...b, cells: {} }, before, []);
      out.push({ name: b.name, status: 'removed', changes });
    }
  }
  return out;
}
