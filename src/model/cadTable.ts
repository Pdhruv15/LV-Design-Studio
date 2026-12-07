import type { SketchItem } from '../types';
import { drawnTable } from './cadLengthTools';

/** Design CAD → Annotate → Tables → Table (TABLE, TB; v2.416): a table typed by hand. The dialog gives its rows,
 * columns and heading; it is drawn as lines and texts (as COUNT's and LENSUM's tables), so it prints and saves to DXF /
 * DWG as any line and text. The header cells say "Column 1"… and the body cells "-", ready to be edited with ED. */

type Pt = [number, number];
type Item = Omit<SketchItem, 'id'>;

export interface TableSpec { rows: number; cols: number; heading: string }

export const TABLE_DEFAULT: TableSpec = { rows: 3, cols: 3, heading: 'Table' };
export const TABLE_MAX = { rows: 100, cols: 20 } as const;
/** A cell's place-holder text, until it is edited. */
export const TABLE_BLANK = '-';

/** The dialog's rows and columns as typed: whole numbers from 1 up to TABLE_MAX, or undefined. */
export function tableCount(raw: string, max: number): number | undefined {
  const n = Number(raw.trim());
  return Number.isInteger(n) && n >= 1 && n <= max ? n : undefined;
}

/** The table's lines and texts, its top left corner at `at`, text `h` high; each column at least 10 × h wide. */
export function typedTable(spec: TableSpec, at: Pt, h: number, layer: string): Item[] {
  const head = Array.from({ length: spec.cols }, (_, i) => `Column ${i + 1}`);
  const rows = Array.from({ length: spec.rows }, () => head.map(() => TABLE_BLANK));
  return drawnTable(spec.heading.trim(), head, rows, at, h, layer, 10 * h);
}
