import type { Project } from '../types';
import { SCHEDULE_NAMES, scheduleRows } from './specSchedules';
import { cleanMarks } from './specFormat';
import { captionText, fieldKeys, lineText, specFields, specView, type SpecClause, type SpecDoc, type SpecMarks, type SpecRefTarget, type SpecRevision, type SpecSnapLine, type SpecSnapSection, type SpecView } from './specDoc';
import { DEAD_REF, refIds, refTarget } from './specRefs';

/**
 * The specification's own revisions — apart from the project's, because a specification is revised on its own. A
 * revision keeps the wording as issued; what differs from the revision before is a change, shown by a highlight, a
 * revision cloud, a revision mark, or the deleted words struck through, as the engineer chooses.
 */

const hash = (v: string): string => { let h = 2166136261; for (let i = 0; i < v.length; i++) { h ^= v.charCodeAt(i); h = Math.imul(h, 16777619); } return (h >>> 0).toString(36); };
const sigOf = (c: SpecClause): string | undefined =>
  c.kind === 'table' && c.schedule ? `live:${hash(JSON.stringify([c.schedule.kind, c.schedule.sheetId ?? c.schedule.sheetName, c.schedule.boardIds]))}` : c.kind === 'table' && c.table ? hash(JSON.stringify(typeof c.table.note === 'string' && c.table.note.trim() ? [c.table.rows, c.table.header ?? true, c.table.note] : [c.table.rows, c.table.header ?? true])) : c.kind === 'image' && c.image ? `${c.image.w}x${c.image.h}:${c.image.widthPct ?? 60}:${hash(c.image.src)}` : undefined;
const fmtOf = (c: SpecClause): string | undefined => {
  const align = (c.kind === 'clause' || c.kind === 'note') && c.align === 'justify' ? 'j' : '';
  const marks = cleanMarks(c.text, c.marks);
  if (!align && !marks) return undefined;
  const m = (marks ?? []).map((x) => `${x.start}-${x.end}:${x.b ? 'b' : ''}${x.i ? 'i' : ''}${x.u ? 'u' : ''}`).join(',');
  return align && m ? `${align}|${m}` : align || m;
};
const snapLine = (c: SpecClause): SpecSnapLine => {
  const sig = sigOf(c), fmt = fmtOf(c), bullet = c.kind === 'clause' && !!c.bullet;
  return { id: c.id, kind: c.kind, text: c.text, ...(c.level ? { level: c.level } : {}), ...(sig ? { sig } : {}), ...(bullet ? { bullet: true } : {}), ...(fmt ? { fmt } : {}) };
};
/** The wording as it stands: the included sections and their lines. */
export const snapshot = (doc: SpecDoc): SpecSnapSection[] => doc.sections.filter((s) => s.included).map((s) => ({ id: s.id, title: s.title, ...(s.appendix ? { appendix: true } : {}), lines: s.clauses.map(snapLine) }));
const sameBase = (a: SpecSnapLine, b: SpecSnapLine) => a.kind === b.kind && a.text === b.text && (a.level ?? 0) === (b.level ?? 0) && a.sig === b.sig;
const same = (a: SpecSnapLine, b: SpecSnapLine) => sameBase(a, b) && !!a.bullet === !!b.bullet && a.fmt === b.fmt;

export const SPEC_MARKS: Required<Omit<SpecMarks, 'against'>> = { highlight: true, cloud: false, triangle: true, deleted: false, list: false };
export const marksOf = (doc: SpecDoc): Required<Omit<SpecMarks, 'against'>> => ({ ...SPEC_MARKS, ...Object.fromEntries(Object.entries(doc.marks ?? {}).filter(([k, v]) => k !== 'against' && typeof v === 'boolean')) });
export const withMarks = (doc: SpecDoc, patch: Partial<SpecMarks>): SpecDoc => ({ ...doc, marks: { ...doc.marks, ...patch } });

/** The id the next revision would take: A, B … after letters; 0, 1 … after numbers; P1, P2 … after a prefix. */
export function nextRevisionId(revs: SpecRevision[] = []): string {
  const last = revs[revs.length - 1]?.id.trim();
  if (!last) return 'A';
  const num = /^(.*?)(\d+)$/.exec(last);
  if (num) return `${num[1]}${String(Number(num[2]) + 1).padStart(num[2].length, '0')}`;
  if (/^[A-Y]$/.test(last)) return String.fromCharCode(last.charCodeAt(0) + 1);
  if (/^[a-y]$/.test(last)) return String.fromCharCode(last.charCodeAt(0) + 1);
  return `${last}1`;
}
/** Why a revision id is not accepted. */
export function revisionIdError(doc: SpecDoc, id: string): string | undefined {
  const t = id.trim();
  if (!t) return 'Give the revision an id (A, B … or 0, 1 …).';
  if (t.length > 8) return 'Keep the revision id to 8 characters.';
  if ((doc.revisions ?? []).some((r) => r.id.trim().toLowerCase() === t.toLowerCase())) return `Revision ${t} is already issued.`;
  return undefined;
}
const hasRefs = (doc: SpecDoc): boolean => doc.sections.some((s) => s.included && s.clauses.some((c) => refIds(c.text).length > 0));
const refValue = (refs: Map<string, SpecRefTarget> | undefined, key: string): string | undefined => {
  const rt = refTarget(key);
  if (!rt || rt.id === DEAD_REF || !refs) return undefined;
  const target = refs.get(rt.id);
  return target ? (rt.noOnly ? target.no : target.text) : undefined;
};
/** The project values (and resolved clause references) currently filling the fields used by the included sections; empty fields are left out. */
function valuesNow(doc: SpecDoc, p: Project, getRefs?: () => Map<string, SpecRefTarget> | undefined): Record<string, string> {
  const fields = new Map(specFields(p, doc).map((f) => [f.key, f.value]));
  let refs: Map<string, SpecRefTarget> | undefined;
  let refsDone = false;
  const readRefs = () => {
    if (getRefs) return getRefs();
    if (!refsDone) { refsDone = true; refs = hasRefs(doc) ? specView(doc, p).refs : undefined; }
    return refs;
  };
  const out: Record<string, string> = {};
  for (const s of doc.sections) {
    if (!s.included) continue;
    for (const c of s.clauses) {
      for (const k of fieldKeys(c.text)) {
        const v = refTarget(k) ? refValue(readRefs(), k) : fields.get(k);
        if (v !== undefined) out[k] = v;
      }
    }
  }
  return out;
}
/** A short mark of each live schedule's rows as the project stands ("rows:hash"), by its line: a revision keeps it, to
 * tell later that the project has changed them. */
function scheduleSigs(doc: SpecDoc, p: Project): Record<string, string> {
  const out: Record<string, string> = {};
  for (const s of doc.sections) if (s.included) for (const c of s.clauses) if (c.kind === 'table' && c.schedule) {
    const r = scheduleRows(p, c.schedule);
    out[c.id] = r.missing !== undefined ? '0' : `${r.rows.length - 1}:${hash(JSON.stringify(r.rows))}`;
  }
  return out;
}
/** "5 rows", from the mark of a schedule's rows. */
const rowsIn = (sig: string): string => { const n = Number(sig.split(':')[0]); return n ? `${n} row${n === 1 ? '' : 's'}` : 'DATA REQUIRED'; };
const sameValues = (a: Record<string, string>, b: Record<string, string>): boolean => {
  const ak = Object.keys(a), bk = Object.keys(b);
  return ak.length === bk.length && ak.every((k) => Object.prototype.hasOwnProperty.call(b, k) && a[k] === b[k]);
};
function changedSince(doc: SpecDoc, p?: Project, getRefs?: () => Map<string, SpecRefTarget> | undefined): boolean {
  const last = doc.revisions?.[doc.revisions.length - 1];
  if (!last || last.title !== doc.title || JSON.stringify(last.sections) !== JSON.stringify(snapshot(doc))) return true;
  if (!p) return false;
  if (last.scheduleSigs && !sameValues(last.scheduleSigs, scheduleSigs(doc, p))) return true;
  return Boolean(last.values && !sameValues(last.values, valuesNow(doc, p, getRefs)));
}
/** Whether the wording (or, when checked against a project, any used field value) differs from the last issued revision. */
export const changedSinceIssue = (doc: SpecDoc, p?: Project): boolean => changedSince(doc, p);
/** Issues the wording as it stands as a revision. */
export function issueRevision(doc: SpecDoc, rev: { id: string; description: string; by?: string }, when = new Date(), p?: Project): SpecDoc {
  const by = rev.by?.trim();
  const { against: _reset, ...marks } = doc.marks ?? {}; // a new issue is compared with the one before it again
  const entry: SpecRevision = { id: rev.id.trim(), date: when.toISOString().slice(0, 10), description: rev.description.trim(), ...(by ? { by } : {}), title: doc.title, sections: snapshot(doc) };
  const next: SpecDoc = { ...doc, ...(doc.marks ? { marks } : {}), revisions: [...(doc.revisions ?? []), entry] };
  if (p) {
    entry.values = valuesNow(next, p);
    const sigs = scheduleSigs(next, p);
    if (Object.keys(sigs).length) entry.scheduleSigs = sigs;
  }
  return next;
}
/** Takes back the last issued revision (issued by mistake); the wording stays. */
export const withdrawLast = (doc: SpecDoc): SpecDoc => ({ ...doc, revisions: (doc.revisions ?? []).slice(0, -1) });

export type LineChange = 'new' | 'changed' | 'moved' | 'value';
/** A field value, or the rows of a live schedule (`rows`), that changed on an otherwise unchanged line since the baseline revision. */
export interface ValueChange { key: string; label: string; was?: string; now?: string; rows?: true }
/** A line that stood at the baseline and is gone: where it stood (after which line of which section still there). */
export interface DeletedLine { sectionId: string; sectionTitle: string; after?: string; line: SpecSnapLine }
export interface SpecChanges {
  /** The revision the marks belong to: the last issued when the wording is as issued, else the next one. */
  rev: string; issued: boolean;
  /** The revision compared with; none when there is nothing to compare with (no marks then). */
  base?: string;
  lines: Map<string, LineChange>; moved: Map<string, string>; values: Map<string, ValueChange[]>; titles: Set<string>; newSections: Set<string>;
  deleted: DeletedLine[]; removedSections: string[];
  count: number;
}

/** Longest common subsequence of ids: anything outside it moved relative to the rest of the section. */
function lcsIds(a: string[], b: string[]): Set<string> {
  const m = a.length, n = b.length;
  const dp: number[][] = Array.from({ length: m + 1 }, () => new Array<number>(n + 1).fill(0));
  for (let i = m - 1; i >= 0; i--) {
    for (let j = n - 1; j >= 0; j--) dp[i][j] = a[i] === b[j] ? dp[i + 1][j + 1] + 1 : Math.max(dp[i + 1][j], dp[i][j + 1]);
  }
  const kept = new Set<string>();
  for (let i = 0, j = 0; i < m && j < n; ) {
    if (a[i] === b[j]) { kept.add(a[i]); i++; j++; }
    else if (dp[i + 1][j] > dp[i][j + 1]) i++;
    else j++;
  }
  return kept;
}

/** What has changed. The wording is compared with the revision before the current one: while it is as issued, the
 * changes are those of that issue (B against A); once it is edited, those since the issue (the next revision against
 * B). `marks.against` compares with a chosen revision instead. */
export function specChanges(doc: SpecDoc, p?: Project): SpecChanges {
  // Compute specView at most once per call, and never when the specification holds no reference.
  let refs: Map<string, SpecRefTarget> | undefined;
  let refsDone = false;
  const getRefs = () => {
    if (!refsDone) { refsDone = true; refs = hasRefs(doc) ? specView(doc, p ?? EMPTY_PROJECT).refs : undefined; }
    return refs;
  };
  const revs = doc.revisions ?? [], issued = revs.length > 0 && !changedSince(doc, p, getRefs);
  const out: SpecChanges = { rev: issued ? revs[revs.length - 1].id : nextRevisionId(revs), issued, lines: new Map(), moved: new Map(), values: new Map(), titles: new Set(), newSections: new Set(), deleted: [], removedSections: [], count: 0 };
  const chosen = revs.find((r) => r.id === doc.marks?.against && !(issued && r === revs[revs.length - 1]));
  const base = chosen ?? (issued ? revs[revs.length - 2] : revs[revs.length - 1]);
  if (!base) return out;
  out.base = base.id;
  const now = snapshot(doc), was = new Map(base.sections.map((s) => [s.id, s]));
  const wasLines = new Map(base.sections.flatMap((s) => s.lines.map((l) => [l.id, l] as const)));
  const wasSec = new Map(base.sections.flatMap((s) => s.lines.map((l) => [l.id, s.id] as const)));
  const nowLines = new Set(now.flatMap((s) => s.lines.map((l) => l.id)));
  const fields = p && base.values ? new Map(specFields(p, doc).map((f) => [f.key, f])) : undefined;
  const sigs = p && base.scheduleSigs ? scheduleSigs(doc, p) : {};
  const kindOf = new Map(doc.sections.flatMap((s) => s.clauses.flatMap((c) => (c.schedule ? [[c.id, c.schedule.kind] as const] : []))));
  for (const s of now) {
    const old = was.get(s.id);
    if (!old) out.newSections.add(s.id); else if (old.title !== s.title || !!old.appendix !== !!s.appendix) out.titles.add(s.id);
    let kept: Set<string> | undefined;
    if (old) {
      const oldIds = new Set(old.lines.map((l) => l.id)), nowSecIds = new Set(s.lines.map((l) => l.id));
      kept = lcsIds(old.lines.map((l) => l.id).filter((id) => nowSecIds.has(id)), s.lines.map((l) => l.id).filter((id) => oldIds.has(id)));
    }
    for (const l of s.lines) {
      const o = wasLines.get(l.id);
      if (!o) { out.lines.set(l.id, 'new'); continue; }
      const fromSec = wasSec.get(l.id)!;
      const isMoved = fromSec !== s.id || !kept?.has(l.id);
      if (isMoved) out.moved.set(l.id, fromSec);
      if (!same(o, l)) { out.lines.set(l.id, 'changed'); continue; }
      const diffs: ValueChange[] = [];
      if (fields && base.values) {
        for (const key of new Set(fieldKeys(l.text))) {
          const prev = Object.prototype.hasOwnProperty.call(base.values, key) ? base.values[key] : undefined;
          if (refTarget(key)) {
            const cur = refValue(getRefs(), key);
            if (prev !== cur) diffs.push({ key, label: 'Reference', ...(prev !== undefined ? { was: prev } : {}), ...(cur !== undefined ? { now: cur } : {}) });
            continue;
          }
          const f = fields.get(key);
          const cur = f?.value;
          if (prev !== cur) diffs.push({ key, label: f?.label ?? key, ...(prev !== undefined ? { was: prev } : {}), ...(cur !== undefined ? { now: cur } : {}) });
        }
      }
      const wasRows = base.scheduleSigs?.[l.id], nowRows = sigs[l.id];
      if (wasRows && nowRows && wasRows !== nowRows) diffs.push({ key: 'schedule', label: SCHEDULE_NAMES[kindOf.get(l.id)!], was: rowsIn(wasRows), now: rowsIn(nowRows), rows: true });
      if (diffs.length) out.values.set(l.id, diffs);
      if (isMoved) out.lines.set(l.id, 'moved');
      else if (diffs.length) out.lines.set(l.id, 'value');
    }
  }
  const nowIds = new Set(now.map((s) => s.id));
  for (const s of base.sections) {
    if (!nowIds.has(s.id) && s.lines.every((l) => !nowLines.has(l.id))) { out.removedSections.push(s.title); continue; }
    let after: string | undefined;
    for (const l of s.lines) {
      if (nowLines.has(l.id)) { after = l.id; continue; }
      // It stood in this section; if the section is gone but some of its lines moved elsewhere, list it under the old title.
      out.deleted.push({ sectionId: s.id, sectionTitle: s.title, ...(after ? { after } : {}), line: l });
    }
  }
  out.count = out.lines.size + out.titles.size + out.deleted.length + out.removedSections.length + [...out.newSections].filter((id) => !now.find((s) => s.id === id)!.lines.length).length;
  return out;
}

export type ChangeKind = 'New' | 'Changed' | 'Moved' | 'Value changed' | 'Deleted' | 'Section added' | 'Section removed' | 'Title changed';
export interface ChangeRow { ref: string; what: ChangeKind; text: string; sectionId?: string }
const brief = (t: string) => { const x = t.replace(/\{\{\s*([^}\s]+)\s*\}\}/g, (_, k: string) => (refTarget(k) ? '[reference]' : k.startsWith('param.') ? '[design parameter]' : `[${k}]`)).replace(/\s+/g, ' ').trim(); return x.length > 110 ? `${x.slice(0, 107)}…` : x; };
const missingOf = (d: ValueChange) => (refTarget(d.key) ? 'REFERENCE REQUIRED' : 'DATA REQUIRED');
const valueText = (diffs: ValueChange[]): string => diffs.map((d) => (d.rows && d.was === d.now) ? `${d.label}: the data in its rows` : `${d.label}: ${d.was ?? missingOf(d)} → ${d.now ?? missingOf(d)}`).join('; ');
// Clause numbers do not depend on project values, so a bare project numbers the base when none is given.
const EMPTY_PROJECT = { boards: [], feeders: [] } as unknown as Project;
function baseRefs(doc: SpecDoc, baseId: string, p?: Project): Map<string, string> {
  const rev = doc.revisions?.find((r) => r.id === baseId);
  if (!rev) return new Map();
  const baseDoc: SpecDoc = {
    title: rev.title,
    sections: rev.sections.map((s) => ({
      id: s.id, title: s.title, included: true, ...(s.appendix ? { appendix: true } : {}),
      clauses: s.lines.map((l) => ({ id: l.id, kind: l.kind, text: l.text, ...(l.level ? { level: l.level } : {}), ...(l.bullet ? { bullet: true } : {}) }))
    }))
  };
  const out = new Map<string, string>();
  for (const b of specView(baseDoc, p ?? EMPTY_PROJECT).blocks) {
    const fallback = b.appendix ? `Appendix ${b.no}` : `section ${b.no}`;
    for (const l of b.lines) out.set(l.id, l.kind === 'table' || l.kind === 'image' ? fallback : l.ref || fallback);
  }
  return out;
}
/** The deleted lines of a section, by the line each stood after ('' for the top of the section). */
export function deletedBySection(ch: SpecChanges): Map<string, Map<string, SpecSnapLine[]>> {
  const out = new Map<string, Map<string, SpecSnapLine[]>>();
  for (const d of ch.deleted) {
    const sec = out.get(d.sectionId) ?? new Map<string, SpecSnapLine[]>();
    sec.set(d.after ?? '', [...(sec.get(d.after ?? '') ?? []), d.line]);
    out.set(d.sectionId, sec);
  }
  return out;
}
/** The change list in document order: each changed, new, moved, value-changed or deleted line by its clause number, and
 * the sections added, renamed or removed. */
export function changeRows(doc: SpecDoc, v: SpecView, ch?: SpecChanges, p?: Project): ChangeRow[] {
  const diff = ch ?? specChanges(doc, p);
  if (!diff.base) return [];
  const rows: ChangeRow[] = [], gone = deletedBySection(diff);
  const oldRefs = diff.moved.size ? baseRefs(doc, diff.base, p) : undefined;
  const baseRev = doc.revisions?.find((r) => r.id === diff.base);
  const wasById = new Map((baseRev?.sections ?? []).flatMap((s) => s.lines.map((l) => [l.id, l] as const)));
  const nowById = new Map(snapshot(doc).flatMap((s) => s.lines.map((l) => [l.id, l] as const)));
  const fmtOnly = (id: string) => { const o = wasById.get(id), n = nowById.get(id); return !!o && !!n && sameBase(o, n) && !same(o, n); };
  const deleted = (sectionId: string, after: string, where: string) => { for (const l of gone.get(sectionId)?.get(after) ?? []) rows.push({ ref: where, what: 'Deleted', text: brief(l.text) || (l.kind === 'table' ? 'Table' : l.kind === 'image' ? 'Picture' : ''), sectionId }); };
  const shown = new Set(v.blocks.map((b) => b.id));
  for (const b of v.blocks) {
    if (diff.newSections.has(b.id)) rows.push({ ref: b.no, what: 'Section added', text: b.title, sectionId: b.id });
    else if (diff.titles.has(b.id)) rows.push({ ref: b.no, what: 'Title changed', text: b.heading, sectionId: b.id });
    deleted(b.id, '', `${b.no}, at the top`);
    for (const l of b.lines) {
      const c = diff.newSections.has(b.id) && !diff.moved.has(l.id) ? undefined : diff.lines.get(l.id);
      if (c) {
        const ref = l.label ?? (l.ref || b.no), from = diff.moved.has(l.id) ? oldRefs?.get(l.id) : undefined;
        const vals = diff.values.get(l.id);
        if (c === 'moved') {
          const baseText = from ? `moved from ${from}` : 'moved';
          rows.push({ ref, what: 'Moved', text: vals?.length ? `${baseText}; ${valueText(vals)}` : baseText, sectionId: b.id });
        } else if (c === 'value') {
          rows.push({ ref, what: 'Value changed', text: vals?.length ? valueText(vals) : '', sectionId: b.id });
        } else {
          const t = brief(l.label ? captionText(l) : lineText(l));
          const note = c === 'changed' ? `${from ? ` (moved from ${from})` : ''}${fmtOnly(l.id) ? ' (format only)' : ''}` : '';
          rows.push({ ref, what: c === 'new' ? 'New' : 'Changed', text: `${t}${note}`, sectionId: b.id });
        }
      }
      deleted(b.id, l.id, `after ${l.label ?? (l.ref || b.no)}`);
    }
  }
  // Lines of a section that is no longer shown, but not wholly gone (some of its lines live on elsewhere).
  for (const d of diff.deleted) if (!shown.has(d.sectionId)) rows.push({ ref: d.sectionTitle, what: 'Deleted', text: brief(d.line.text) });
  for (const t of diff.removedSections) rows.push({ ref: '—', what: 'Section removed', text: t });
  return rows;
}
