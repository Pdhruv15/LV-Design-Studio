import { boardSummary, boardsInSupplyOrder, systemSummary } from '../calc/summary';
import { cableSchedule, equipmentSchedule } from '../docs/schedules';
import { txSchedule } from '../docs/mvSchedules';
import { BOARD_KINDS, type Project } from '../types';
import { fig } from '../util/format';
import type { Sheet } from './sheets';
import { fitsTable, sheetRows, TABLE_MAX_COLS, TABLE_MAX_ROWS } from './specBlocks';
import type { SpecClause, SpecSchedule, SpecScheduleKind, SpecTable } from './specDoc';
import { transformersOf } from './specEquipment';

/** Live schedules of the specification: a table whose rows are read from the project each time it is shown or
 * exported, so it cannot fall behind the design. The rows are those of the app's own schedules; what is internal to
 * the design (make and model, the check result) is left out. One with nothing to show says DATA REQUIRED. */

export const SCHEDULE_NAMES: Record<SpecScheduleKind, string> = { boards: 'Board schedule', cables: 'Cable schedule', transformers: 'Transformer schedule', loads: 'Load summary', sheet: 'Sheet' };
/** The schedules that can show some of the boards only. */
export const picksBoards = (s: SpecSchedule): boolean => s.kind === 'boards' || s.kind === 'cables' || s.kind === 'loads';

/** What a schedule shows: its rows, the first a header; or, with nothing to show, why (`missing`). */
export type ScheduleRows = { rows: string[][]; missing?: undefined } | { missing: string; rows?: undefined };

/** Whole numbers of four digits and more as the specification's own fields print them: 1600 A as 1,600 A. */
const grouped = (v: string) => v.replace(/(?<![\d.,])\d{4,}(?![\d.])/g, (n) => Number(n).toLocaleString('en-US'));
/** The columns wanted, in order, by the schedule's own headings; `as` renames one. */
function columns(headers: string[], rows: unknown[][], want: (string | [from: string, as: string])[]): string[][] {
  const at = want.map((w) => { const [from, as] = typeof w === 'string' ? [w, w] : w; return { i: headers.indexOf(from), as }; }).filter((x) => x.i >= 0);
  return [at.map((x) => x.as), ...rows.map((r) => at.map((x) => String(r[x.i] ?? '')))];
}
/** Without the columns that hold nothing (blank or —) in every row; those named in `keep` stay. */
function withoutEmpty(rows: string[][], keep: string[] = []): string[][] {
  const show = rows[0].map((h, i) => keep.includes(h) || rows.slice(1).some((r) => r[i].trim() && r[i] !== '—'));
  return rows.map((r) => r.filter((_, i) => show[i]));
}

/** The project's sheet a schedule follows: by its id, or by its name where the id is not known (from a template). */
export const sheetOf = (p: Project, s: SpecSchedule): Sheet | undefined => {
  const all = p.sheets?.sheets ?? [], name = s.sheetName?.trim().toLowerCase();
  return all.find((x) => x.id === s.sheetId) ?? (name ? all.find((x) => x.name.trim().toLowerCase() === name) : undefined);
};

function build(p: Project, s: SpecSchedule): ScheduleRows {
  if (s.kind === 'sheet') {
    const sheet = sheetOf(p, s);
    if (!sheet) return { missing: `the sheet “${s.sheetName ?? s.sheetId ?? ''}” is no longer in the project` };
    const rows = sheetRows(sheet);
    return rows ? { rows } : { missing: `the sheet “${sheet.name}” is empty` };
  }
  if (!p.boards.length) return { missing: 'the project has no boards' };
  const chosen = picksBoards(s) && s.boardIds ? new Set(s.boardIds) : undefined;
  const has = (id: string) => !chosen || chosen.has(id);
  if (chosen && !p.boards.some((b) => has(b.id))) return { missing: 'none of the chosen boards is in the project' };

  if (s.kind === 'boards') {
    const { headers, rows } = equipmentSchedule(p), type = headers.indexOf('Type');
    // The equipment schedule lists the transformers among the boards; they have a schedule of their own.
    const kinds = new Set<string>(['', ...BOARD_KINDS.map((k) => k.label)]);
    const boards = rows.filter((r) => kinds.has(String(r[type])) && has(String(r[0])));
    const out = columns(headers, boards, [['Tag', 'Board'], 'Description', 'Rating', 'Fault level (kA)', 'Busbar', 'IP', 'Location', 'Fed from', 'Surge protection']);
    return { rows: withoutEmpty(out.map((r, i) => (i ? r.map((v, k) => (out[0][k] === 'Rating' ? grouped(v) : v)) : r)), ['Board', 'Description', 'Rating', 'IP']) };
  }
  if (s.kind === 'cables') {
    const { headers, rows } = cableSchedule(p), from = headers.indexOf('From');
    const out = rows.filter((r) => has(String(r[from])));
    if (!out.length) return { missing: chosen ? 'the chosen boards have no cables' : 'the project has no cables' };
    const ref = headers.indexOf('Ref');
    // On the drawings a * after the reference marks a fire-rated cable, with a note under the schedule; here it is said.
    return { rows: withoutEmpty(columns(headers, out.map((r) => r.map((v, i) => (i === ref ? String(v).replace(/ \*$/, ' (fire rated)') : v))), headers.filter((h) => h !== 'Status'))) };
  }
  if (s.kind === 'transformers') {
    const all = transformersOf(p), on = txSchedule(p);
    const units = new Map(all.map((x) => [x.boardId, x.units]));
    const kva = (n: number, v: number) => `${n > 1 ? `${n} × ` : ''}${v.toLocaleString('en-US')}`;
    const main = (on?.rows ?? []).map((r) => { const [tag, rating, z, group, ratio, ss, way, board] = r; return [tag, kva(units.get(board) ?? 1, Number(rating)), z, group, ratio, ss, way, board]; })
      .sort((x, y) => x[0].localeCompare(y[0], 'en', { numeric: true })); // the drawing lists them by ring; here by tag
    const inLine = all.filter((x) => x.inLine).map((x) => ['—', kva(1, x.tx.sourceKva!), String(x.tx.sourceImpedancePct ?? '—'), x.tx.vectorGroup ?? 'Dyn11', x.ratio ?? '—', '—', 'in line', x.boardId ?? '—']);
    if (!main.length && !inLine.length) return { missing: 'the project has no transformers' };
    return { rows: withoutEmpty([['Transformer', 'Rating (kVA)', 'Impedance (%)', 'Vector group', 'Ratio', 'Substation', 'RMU / way', 'Board supplied'], ...main, ...inLine], ['Transformer', 'Rating (kVA)', 'Impedance (%)']) };
  }
  const boards = boardsInSupplyOrder(p).filter((b) => has(b.id));
  const rows = [['Board', 'Description', 'Connected load (kW)', 'Maximum demand (kW)', 'Power factor', 'Maximum demand (kVA)', 'Current (A)'],
    ...boards.map((b) => { const t = boardSummary(p, b); return [b.id, b.name, fig.power(t.connectedKw), fig.power(t.demandKw), fig.ratio(t.powerFactor), fig.power(t.demandKva), fig.current(t.currentA)].map(String); })];
  // A board's load includes the boards under it, so the rows do not add up: the total is of the main boards.
  if (!chosen && p.boards.filter((b) => !b.upstreamId).length > 1) {
    const t = systemSummary(p);
    rows.push(['Total', 'Main boards together', fig.power(t.connectedKw), fig.power(t.demandKw), fig.ratio(t.powerFactor), fig.power(t.demandKva), ''].map(String));
  }
  return { rows };
}

// Typing in the specification makes a new project each time while the design stays as it is: the rows worked out for
// a design are kept until something other than the specification changes.
let kept: { design: Record<string, unknown>; rows: Map<string, ScheduleRows> } | undefined;
const NOT_DESIGN = new Set(['spec', 'updatedAt']);
function keptFor(p: Project): Map<string, ScheduleRows> {
  const design = Object.fromEntries(Object.entries(p).filter(([k]) => !NOT_DESIGN.has(k)));
  const keys = Object.keys(design);
  if (!kept || keys.length !== Object.keys(kept.design).length || keys.some((k) => !Object.is(design[k], kept!.design[k]))) kept = { design, rows: new Map() };
  return kept.rows;
}
/** The rows of a live schedule as the project stands. */
export function scheduleRows(p: Project, s: SpecSchedule): ScheduleRows {
  const by = keptFor(p), key = JSON.stringify([s.kind, s.sheetId, s.sheetName, s.boardIds]);
  let r = by.get(key);
  if (!r) by.set(key, r = build(p, s));
  return r;
}

/** Its rows as a typed table, no longer following the project; or why it cannot be one. */
export function typedTable(p: Project, s: SpecSchedule): { table: SpecTable } | { error: string } {
  const r = scheduleRows(p, s);
  if (r.missing !== undefined) return { error: `there is no data in it: ${r.missing}` };
  if (!fitsTable(r.rows)) return { error: `it has ${r.rows.length} rows and ${r.rows[0].length} columns, and a typed table takes up to ${TABLE_MAX_ROWS} rows and ${TABLE_MAX_COLS} columns` };
  return { table: { rows: r.rows.map((x) => [...x]), header: true } };
}

/** A schedule without what belongs to one project (its boards and the sheet's id), for a template. */
export function withoutProjectIds(c: SpecClause): SpecClause {
  if (!c.schedule) return c;
  const { boardIds: _b, sheetId: _s, ...schedule } = c.schedule;
  return { ...c, schedule };
}
