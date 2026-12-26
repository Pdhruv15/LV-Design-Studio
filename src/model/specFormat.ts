import type { SpecClause, SpecKind, SpecMark } from './specDoc';

/** Inline formatting (bold, italic, underline), paragraph alignment and format copying for specification clauses.
 * Mark offsets are character positions in the clause's own `text`, where project fields stand as {{key}}. */

export type MarkKey = 'b' | 'i' | 'u';
export interface TextRange { start: number; end: number }
export interface ClauseFormat { kind: 'heading' | 'clause' | 'note'; level: number; bullet?: true; align?: 'justify'; b?: true; i?: true; u?: true }

const FIELD = /\{\{\s*[a-zA-Z0-9_.-]+\s*\}\}/g;
const maxKindLevel = (kind: SpecKind): number => (kind === 'heading' ? 1 : kind === 'table' || kind === 'image' ? 0 : 2);

/** Spans [start, end) of every {{field}} token in `text`. */
function fieldSpans(text: string): [number, number][] {
  const out: [number, number][] = [];
  for (const m of text.matchAll(FIELD)) out.push([m.index!, m.index! + m[0].length]);
  return out;
}

/** Widens a range edge that falls strictly inside a {{field}} so a field is always styled whole. */
function widenSpan(start: number, end: number, fields: [number, number][]): [number, number] {
  let s = start, e = end;
  for (const [fs, fe] of fields) {
    if (s > fs && s < fe) s = fs;
    if (e > fs && e < fe) e = fe;
  }
  return [s, e];
}

const sameStyle = (a: SpecMark, b: SpecMark): boolean => !!a.b === !!b.b && !!a.i === !!b.i && !!a.u === !!b.u;

/** Clamps marks to `text`, widens any edge inside a {{field}} to the whole field, drops empty or styleless marks,
 * resolves overlaps by combining styles, joins adjacent marks with the same style, and sorts them. */
export function cleanMarks(text: string, marks: SpecMark[] | undefined): SpecMark[] | undefined {
  if (!marks?.length || !text.length) return undefined;
  const fields = fieldSpans(text);
  const items: SpecMark[] = [];
  for (const m of marks) {
    if (!m.b && !m.i && !m.u) continue;
    const rawStart = Number.isFinite(m.start) ? Math.round(m.start) : 0;
    const rawEnd = Number.isFinite(m.end) ? Math.round(m.end) : 0;
    const s0 = Math.max(0, Math.min(text.length, rawStart));
    const e0 = Math.max(0, Math.min(text.length, rawEnd));
    if (s0 >= e0) continue;
    const [start, end] = widenSpan(s0, e0, fields);
    items.push({ start, end, ...(m.b ? { b: true } : {}), ...(m.i ? { i: true } : {}), ...(m.u ? { u: true } : {}) });
  }
  if (!items.length) return undefined;
  const pts = [...new Set(items.flatMap((m) => [m.start, m.end]))].sort((a, b) => a - b);
  const out: SpecMark[] = [];
  for (let k = 0; k < pts.length - 1; k++) {
    const start = pts[k], end = pts[k + 1];
    let b = false, i = false, u = false;
    for (const m of items) {
      if (m.start <= start && m.end >= end) {
        if (m.b) b = true;
        if (m.i) i = true;
        if (m.u) u = true;
      }
    }
    if (!b && !i && !u) continue;
    const cur: SpecMark = { start, end, ...(b ? { b: true } : {}), ...(i ? { i: true } : {}), ...(u ? { u: true } : {}) };
    const prev = out[out.length - 1];
    if (prev && prev.end === cur.start && sameStyle(prev, cur)) prev.end = cur.end;
    else out.push(cur);
  }
  return out.length ? out : undefined;
}

/** Resolves an optional selection range against `text`: the clamped, field-widened selection, or the whole text when
 * missing or empty. */
function resolveRange(text: string, range?: TextRange): [number, number] | undefined {
  if (!text.length) return undefined;
  if (!range || range.start === range.end) return [0, text.length];
  const s = Math.max(0, Math.min(text.length, Math.min(range.start, range.end)));
  const e = Math.max(0, Math.min(text.length, Math.max(range.start, range.end)));
  if (s >= e) return undefined;
  return widenSpan(s, e, fieldSpans(text));
}

const withMarksOn = (clause: SpecClause, marks: SpecMark[] | undefined): SpecClause => {
  const { marks: _old, ...rest } = clause;
  return marks?.length ? { ...rest, marks } : rest;
};

/** Whether every character of `range` (or the whole text when missing/empty) has the mark `key`. */
export function hasMark(clause: Pick<SpecClause, 'text' | 'marks'>, key: MarkKey, range?: TextRange): boolean {
  const span = resolveRange(clause.text, range);
  if (!span) return false;
  const marks = cleanMarks(clause.text, clause.marks);
  if (!marks) return false;
  let pos = span[0];
  for (const m of marks) {
    if (!m[key] || m.end <= pos) continue;
    if (m.start > pos) return false;
    pos = Math.max(pos, Math.min(span[1], m.end));
    if (pos >= span[1]) return true;
  }
  return pos >= span[1];
}

/** Toggles `key` on `range` (or the whole text when missing/empty): off if all of it has the style, else on. */
export function toggleMark(clause: SpecClause, key: MarkKey, range?: TextRange): SpecClause {
  const span = resolveRange(clause.text, range);
  if (!span) return clause;
  const [s, e] = span;
  const cur = cleanMarks(clause.text, clause.marks) ?? [];
  if (!hasMark(clause, key, { start: s, end: e })) {
    return withMarksOn(clause, cleanMarks(clause.text, [...cur, { start: s, end: e, [key]: true }]));
  }
  const next: SpecMark[] = [];
  for (const m of cur) {
    if (m.end <= s || m.start >= e || !m[key]) { next.push(m); continue; }
    if (m.start < s) next.push({ ...m, end: s });
    const mid: SpecMark = { start: Math.max(m.start, s), end: Math.min(m.end, e), ...(m.b ? { b: true } : {}), ...(m.i ? { i: true } : {}), ...(m.u ? { u: true } : {}) };
    delete mid[key];
    if (mid.b || mid.i || mid.u) next.push(mid);
    if (m.end > e) next.push({ ...m, start: e });
  }
  return withMarksOn(clause, cleanMarks(clause.text, next));
}

/** Clears marks in `range`; without a non-empty range, clears all marks and alignment. Bullets stay. */
export function clearFormat(clause: SpecClause, range?: TextRange): SpecClause {
  if (!range || range.start === range.end) {
    const { marks: _m, align: _a, ...rest } = clause;
    return rest;
  }
  const span = resolveRange(clause.text, range);
  if (!span) return clause;
  const [s, e] = span;
  const cur = cleanMarks(clause.text, clause.marks) ?? [];
  if (!cur.length) return clause;
  const next: SpecMark[] = [];
  for (const m of cur) {
    if (m.end <= s || m.start >= e) { next.push(m); continue; }
    if (m.start < s) next.push({ ...m, end: s });
    if (m.end > e) next.push({ ...m, start: e });
  }
  return withMarksOn(clause, cleanMarks(clause.text, next));
}

/** Shifts marks for a known splice `[oldStart, oldEnd)` -> `[oldStart, newEnd)` producing `newText`. */
function shiftMarks(newText: string, marks: SpecMark[] | undefined, oldStart: number, oldEnd: number, newEnd: number): SpecMark[] | undefined {
  if (!marks?.length || !newText.length) return undefined;
  const delta = newEnd - oldEnd;
  const isInsert = oldStart === oldEnd && newEnd > oldStart;
  const next: SpecMark[] = [];
  for (const m of marks) {
    if (!m.b && !m.i && !m.u) continue;
    const style = { ...(m.b ? { b: true as const } : {}), ...(m.i ? { i: true as const } : {}), ...(m.u ? { u: true as const } : {}) };
    if (isInsert) {
      if (m.end < oldStart) next.push({ start: m.start, end: m.end, ...style });
      else if (m.start < oldStart) next.push({ start: m.start, end: m.end + delta, ...style }); // spans or ends right at insertion
      else next.push({ start: m.start + delta, end: m.end + delta, ...style });
    } else {
      if (m.end <= oldStart) next.push({ start: m.start, end: m.end, ...style });
      else if (m.start >= oldEnd) next.push({ start: m.start + delta, end: m.end + delta, ...style });
      else if (m.start <= oldStart && m.end >= oldEnd) {
        const end = m.end + delta;
        if (end > m.start) next.push({ start: m.start, end, ...style });
      } else if (m.start < oldStart && m.end > oldStart) {
        next.push({ start: m.start, end: oldStart, ...style });
      } else if (m.start < oldEnd && m.end > oldEnd) {
        next.push({ start: newEnd, end: m.end + delta, ...style });
      }
      // else: wholly inside deleted/replaced text -> dropped
    }
  }
  return cleanMarks(newText, next);
}

/** Carries marks through a text edit using the common prefix and suffix of `oldText` and `newText`. */
export function moveMarks(oldText: string, newText: string, marks: SpecMark[] | undefined): SpecMark[] | undefined {
  if (!marks?.length) return undefined;
  if (oldText === newText) return cleanMarks(newText, marks);
  const minLen = Math.min(oldText.length, newText.length);
  let pre = 0;
  while (pre < minLen && oldText[pre] === newText[pre]) pre++;
  let suf = 0;
  while (suf < minLen - pre && oldText[oldText.length - 1 - suf] === newText[newText.length - 1 - suf]) suf++;
  return shiftMarks(newText, marks, pre, oldText.length - suf, newText.length - suf);
}

/** Replaces `[start, end)` in `clause.text` with `text`, shifting marks for that exact splice. */
export function replaceRange(clause: SpecClause, start: number, end: number, text: string): SpecClause {
  const s = Math.max(0, Math.min(clause.text.length, start));
  const e = Math.max(s, Math.min(clause.text.length, end));
  const newText = `${clause.text.slice(0, s)}${text}${clause.text.slice(e)}`;
  if (!clause.marks?.length) return { ...clause, text: newText };
  return withMarksOn({ ...clause, text: newText }, shiftMarks(newText, clause.marks, s, e, s + text.length));
}

/** The copyable format of a clause (tables and pictures give none). */
export function formatOf(clause: SpecClause): ClauseFormat | undefined {
  if (clause.kind === 'table' || clause.kind === 'image') return undefined;
  const bullet = clause.kind === 'clause' && !!clause.bullet;
  const level = Math.min(maxKindLevel(clause.kind), Math.max(bullet ? 1 : 0, Math.round(clause.level ?? 0)));
  return {
    kind: clause.kind,
    level,
    ...(bullet ? { bullet: true as const } : {}),
    ...(clause.kind !== 'heading' && clause.align === 'justify' ? { align: 'justify' as const } : {}),
    ...(hasMark(clause, 'b') ? { b: true as const } : {}),
    ...(hasMark(clause, 'i') ? { i: true as const } : {}),
    ...(hasMark(clause, 'u') ? { u: true as const } : {})
  };
}

/** Applies a copied format to a clause, replacing its own kind, level, bullet, alignment and whole-text marks.
 * Tables and pictures are returned unchanged. */
export function withFormat(clause: SpecClause, format: ClauseFormat): SpecClause {
  if (clause.kind === 'table' || clause.kind === 'image') return clause;
  const { level: _l, bullet: _b, align: _a, marks: _m, ...rest } = clause;
  const bullet = format.kind === 'clause' && !!format.bullet;
  const level = Math.min(maxKindLevel(format.kind), Math.max(bullet ? 1 : 0, Math.round(format.level ?? 0)));
  const align = format.kind !== 'heading' && format.align === 'justify' ? 'justify' : undefined;
  const hasStyle = !!(format.b || format.i || format.u);
  const marks = hasStyle && clause.text.length
    ? [{ start: 0, end: clause.text.length, ...(format.b ? { b: true as const } : {}), ...(format.i ? { i: true as const } : {}), ...(format.u ? { u: true as const } : {}) }]
    : undefined;
  return {
    ...rest,
    kind: format.kind,
    ...(level ? { level } : {}),
    ...(bullet ? { bullet: true } : {}),
    ...(align ? { align } : {}),
    ...(marks ? { marks } : {})
  };
}
