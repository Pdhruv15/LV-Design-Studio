import { lengthMissing } from '../calc/electrical';
import { colName } from '../calc/sheetFormula';
import type { Sheet, SheetLink } from '../model/sheets';
import type { Project } from '../types';
import { loadScheduleRows } from './loadScheduleDoc';
import { isFail, isProblem, nextProblemBoard, rowReasons } from './scheduleCheck';
import { keyOf } from './sheetApply';

/** Check sheet (Sheets, Electrical tab): the DB of a linked sheet, checked with the project's values by the rules of the Load
 * schedule page (scheduleCheck.ts), plus the data a circuit still needs. Typed values not applied yet are not in it: see sheetCompare.ts. */
export interface CheckLine {
  part: 'fail' | 'check' | 'data' | 'board';
  /** The cell to go to; none when the sheet does not show it. */
  cell?: string;
  title: string;
  notes: string[];
}
export interface SheetCheck { boardId: string; lines: CheckLine[]; /** Circuits, each counted once: a failing one before one to check, before one that only needs data. */ fails: number; checks: number; data: number; pass: number }

/** Above this the Load schedule page marks the phase imbalance. */
export const IMBALANCE_CHECK_PCT = 20;

/** The columns that show the cause of a reason, best first. */
const COLUMNS: [RegExp, string[]][] = [
  [/^Voltage drop/, ['row.voltageDrop', 'row.length']], [/^(Breaker|Breaking)/, ['row.mcb']], [/^(Cable|Wire)/, ['row.wire']], [/^No length/, ['row.length']], [/^No load/, ['row.watts']]
];

/** Undefined for a sheet that is not linked to a DB of the project. */
export function checkSheet(project: Project, sheet: Sheet): SheetCheck | undefined {
  const link = sheet.link, boardId = link?.boardId;
  if (!link || link.category !== 'db' || !boardId || !project.boards.some((b) => b.id === boardId)) return undefined;
  const { rows, imbalance } = loadScheduleRows(project, boardId);
  const out: SheetCheck = { boardId, lines: [], fails: 0, checks: 0, data: 0, pass: 0 }, parts: Record<CheckLine['part'], CheckLine[]> = { fail: [], check: [], board: [], data: [] };
  for (const r of rows) {
    const reasons = isProblem(r) ? rowReasons(project, r) : [], noLength = lengthMissing(r.f);
    const isData = (t: string) => t.startsWith('Cable data required') || (noLength && t.startsWith('Voltage drop')); // no drop without a length
    const data = [...(noLength || r.f.lengthM === 0 ? ['No length'] : []), ...(r.watts > 0 ? [] : ['No load']), ...reasons.filter((t) => t.startsWith('Cable data required'))];
    const why = reasons.filter((t) => !isData(t)), row = link.rows.indexOf(keyOf(r.f));
    const line = (part: CheckLine['part'], notes: string[]) => parts[part].push({ part, title: [row >= 0 && `Row ${link.firstRow + row}`, r.ref, r.f.room || r.f.name].filter(Boolean).join(' · '), notes, ...(row >= 0 && { cell: `${columnFor(link, notes[0])}${link.firstRow + row}` }) });
    // A problem with no reason in words is still shown.
    const problem = isProblem(r) && (why.length > 0 || !data.length);
    if (problem) line(isFail(r) ? 'fail' : 'check', why.length ? why : ['Needs a check on the Load schedule page']);
    if (data.length) line('data', data);
    if (problem) { if (isFail(r)) out.fails++; else out.checks++; } else if (data.length) out.data++; else out.pass++;
  }
  if (imbalance > IMBALANCE_CHECK_PCT) {
    const cell = Object.entries(link.cells).find(([, c]) => c.field === 'imbalance')?.[0];
    parts.board.push({ part: 'board', title: `Phase imbalance ${imbalance.toFixed(0)} %`, notes: [`Above ${IMBALANCE_CHECK_PCT} %. Balance phases is on the Load schedule tab.`], ...(cell && { cell }) });
  }
  out.lines = [...parts.fail, ...parts.check, ...parts.board, ...parts.data];
  return out;
}

function columnFor(link: SheetLink, reason: string): string {
  const letters = Object.keys(link.columns).sort((a, b) => a.length - b.length || a.localeCompare(b));
  for (const field of [...(COLUMNS.find(([re]) => re.test(reason))?.[1] ?? []), 'row.ref']) { const at = letters.find((l) => link.columns[l] === field); if (at) return at; }
  return letters[0] ?? colName(1);
}

/** The line after the active cell in the order of the list; the first one when the cell is on none. */
export function nextLine(lines: CheckLine[], active: string): CheckLine | undefined {
  const at = lines.filter((l) => l.cell);
  return at[(at.findIndex((l) => l.cell === active) + 1) % at.length];
}

/** The next sheet of the book, in tab order, linked to another DB with a problem circuit. */
export function nextProblemSheet(project: Project, sheets: Sheet[], from: Sheet): Sheet | undefined {
  const own = from.link?.boardId, linked = sheets.filter((s) => s.link?.category === 'db' && s.link.boardId);
  const start = linked.findIndex((s) => s.id === from.id), turn = [...linked.slice(start + 1), ...linked.slice(0, start + 1)];
  const order = [...new Set(turn.map((s) => s.link!.boardId!))].filter((id) => id !== own).flatMap((id) => project.boards.find((b) => b.id === id) ?? []);
  const to = nextProblemBoard(project, '', order);
  return to === undefined ? undefined : turn.find((s) => s.link!.boardId === to);
}
