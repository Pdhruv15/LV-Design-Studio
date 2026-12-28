import { breakerRatings } from '../calc/sizing';
import type { Sheet, SheetLink } from '../model/sheets';
import type { Project } from '../types';
import { applyLinked, circuitChecks, newRowId, runTyped, typedId } from './sheetApply';
import { linkFields } from './sheetLink';
import { panelData } from './panelFields';
import { templateData } from './scheduleFields';

/** Compare with project (Sheets, Review tab): one line per value typed in a linked sheet and not applied yet, with the project's
 * value beside it and what a trial of Apply gives. A new row is one line. */
export interface CompareLine {
  /** typedId or newRowId: what Apply and Discard take. */
  id: string;
  /** The cell to go to. */
  cell: string;
  title: string;
  before: string;
  typed: string;
  /** refused: never applied. check: applied, and the circuit then needs a check. */
  kind: 'ok' | 'check' | 'refused';
  /** The reason, or what Apply also changes. */
  notes: string[];
}

/** The typed values that change a DB circuit's sizing or checks. */
const isSizing = (field: string) => ['row.mcb', 'row.wire', 'row.ecc', 'row.length', 'row.watts'].includes(field) || field.startsWith('row.points.');
/** What Apply may size again by itself after a typed load or length. */
const SIZED: [string, string][] = [['row.mcb', 'MCB, A'], ['row.wire', 'Wire, mm²'], ['row.ecc', 'Earth, mm²']];
const rowsOf = (p: Project, link: SheetLink) => (link.category === 'md' ? panelData : templateData)(p, link.boardId!).rows;
const text = (v: unknown) => (v === undefined || v === null || v === '' ? 'blank' : String(v));

/** The lines, in the order of the sheet's rows and columns. `on`: whether a line is ticked — the result shown for a circuit is that of its ticked lines together. */
export function compareLines(project: Project, sheet: Sheet, on: (id: string, refused: boolean) => boolean = (_id, refused) => !refused): CompareLine[] {
  const link = sheet.link, board = project.boards.find((b) => b.id === link?.boardId);
  if (!link || !board) return [];
  const all = runTyped(project, sheet), fields = linkFields(link.category);
  const label = (f: string) => fields.find((x) => x.key === f)?.label ?? f;
  const rowAt = (key: string) => link.firstRow + link.rows.indexOf(key);
  /** Why a line is not applied: its own refusal, or that of the value or row it goes with. */
  const refusal = (row: number, cell?: string, added?: number) => {
    const ref = all.refs.find((r) => r.cell === cell) ?? all.refs.find((r) => (added !== undefined && r.row === added) || r.cell?.replace(/^[A-Z]+/, '') === String(row));
    return ref ? (ref.cell && ref.cell !== cell ? `${ref.cell}: ${ref.text}` : ref.text) : 'Cannot be applied';
  };
  type Draft = CompareLine & { key?: string; field?: string };
  const lines: Draft[] = [], before = rowsOf(project, link);
  link.rows.forEach((key, i) => {
    for (const [letters, value] of Object.entries(link.pending?.[key] ?? {}).sort(([a], [b]) => a.length - b.length || a.localeCompare(b))) {
      const field = link.columns[letters], cell = `${letters}${rowAt(key)}`, row = before[i];
      const refused = all.sheet.link?.pending?.[key]?.[letters] !== undefined;
      const ref = String(row?.[link.category === 'md' ? 'row.name' : 'row.ref'] ?? '');
      lines.push({ id: typedId(key, letters), key, field, cell, title: [cell, ref, label(field)].filter(Boolean).join(' · '), before: text(row?.[field]), typed: text(value), kind: refused ? 'refused' : 'ok', notes: refused ? [refusal(rowAt(key), cell)] : [] });
    }
  });
  (link.added ?? []).forEach((o, a) => {
    const typed = Object.entries(o).filter(([l, t]) => t.trim() !== '' && link.columns[l]);
    if (!typed.length || !link.rows.includes(`new:${a}`)) return;
    const row = rowAt(`new:${a}`), refused = !(a in all.newKeys);
    lines.push({ id: newRowId(a), cell: `${typed[0][0]}${row}`, title: `Row ${row} · ${link.category === 'md' ? 'New feeder' : 'New circuit'}`, before: 'not there', typed: typed.map(([l, t]) => `${label(link.columns[l])} ${t}`).join('; '), kind: refused ? 'refused' : 'ok', notes: refused ? [refusal(row, undefined, a)] : [] });
  });

  // What the ticked lines give together.
  const go = new Set(lines.filter((l) => l.kind !== 'refused' && on(l.id, false)).map((l) => l.id));
  const after = runTyped(project, sheet, (id) => go.has(id));
  const checks = link.category === 'md' ? undefined : circuitChecks(after.project, link.boardId!);
  const now = link.category === 'md' ? [] : rowsOf(after.project, link), ratings = breakerRatings();
  for (const l of lines) {
    if (l.kind === 'refused') continue;
    if ((l.field === 'row.mcb' || l.field === 'row.rating') && !ratings.includes(Number(l.typed.trim().replace(/\s*A$/i, '')))) { l.kind = 'check'; l.notes.push(`${l.typed} A is not in the breaker list`); }
    if (!go.has(l.id) || !checks) continue;
    const added = l.key === undefined ? after.newKeys[Number(l.id.slice(4))] : undefined, key = l.key ?? added;
    if (!key || key.startsWith('spare:') || (l.field && !isSizing(l.field))) continue;
    const ref = l.key && before[link.rows.indexOf(l.key)]?.['row.ref'], was = before.find((r) => r['row.ref'] === ref), is = now.find((r) => r['row.ref'] === ref);
    if (ref && was && is) {
      const typedToo = new Set(lines.filter((x) => x.key === l.key && go.has(x.id)).map((x) => x.field));
      const also = SIZED.filter(([f]) => !typedToo.has(f) && String(was[f]) !== String(is[f])).map(([f, n]) => `${n}: ${text(was[f])} to ${text(is[f])}`);
      if (also.length) l.notes.push(`The app also changes ${also.join('; ')}`);
    }
    const why = checks(key);
    if (why.length) { l.kind = 'check'; l.notes.push(...why); }
  }
  return lines.map(({ key: _k, field: _f, ...l }) => l);
}

/** Applies only these lines; the others stay typed in the sheet. */
export const applyLines = (project: Project, sheet: Sheet, ids: ReadonlySet<string>) => applyLinked(project, sheet, (id) => ids.has(id));

/** The sheet without these lines: a typed value goes back to the project's at the next fill, a new row goes. */
export function discardLines(sheet: Sheet, ids: ReadonlySet<string>): Sheet {
  const link = sheet.link;
  if (!link || !ids.size) return sheet;
  const pending: NonNullable<SheetLink['pending']> = {};
  for (const [key, typed] of Object.entries(link.pending ?? {})) {
    const left = Object.fromEntries(Object.entries(typed).filter(([l]) => !ids.has(typedId(key, l))));
    if (Object.keys(left).length) pending[key] = left;
  }
  const news = link.added ?? [], stay = news.map((_, a) => a).filter((a) => !ids.has(newRowId(a)));
  // A discarded row keeps its place in the block under a key of no circuit, so the next fill deletes it there.
  const rows = link.rows.map((k) => { if (!k.startsWith('new:')) return k; const a = Number(k.slice(4)), n = stay.indexOf(a); return n < 0 ? `gone:${a}` : `new:${n}`; });
  const { pending: _p, added: _a, ...base } = link;
  return { ...sheet, link: { ...base, rows, ...(Object.keys(pending).length ? { pending } : {}), ...(stay.length ? { added: stay.map((a) => news[a]) } : {}) } };
}
