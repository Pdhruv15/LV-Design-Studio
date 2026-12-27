import type { SpecClause, SpecDoc, SpecField } from './specDoc';
import { replaceRange } from './specFormat';

/**
 * Linking wording to the project: where a clause states a value the project holds (the project name, a board's
 * rating, the earthing system …) the typed value can be turned into a field, so the clause follows the project from
 * then on. Nothing is changed without the engineer choosing it — the same figure can mean something else in a clause.
 */

export interface LinkSuggestion { key: string; label: string; value: string; count: number }

const TOKEN = /(\{\{[^}]*\}\})/;
const edge = (ch: string | undefined) => ch === undefined || !/[A-Za-z0-9]/.test(ch);
/** Where `value` stands in `text` as a whole word (not inside a longer word or number). */
function hits(text: string, value: string): number[] {
  const out: number[] = [];
  for (let i = text.indexOf(value); i >= 0; i = text.indexOf(value, i + value.length)) if (edge(text[i - 1]) && edge(text[i + value.length])) out.push(i);
  return out;
}
/** The plain parts of a clause (fields already in it are left alone), each with whether it is plain. */
const parts = (text: string): { text: string; plain: boolean }[] => text.split(TOKEN).map((t) => ({ text: t, plain: !TOKEN.test(t) }));

/** A percentage, a length or a time of the project's: too common in a clause to be taken for the project's value. */
const COMMON = /^[\d.,]+ (%|m|s)$/;
/** The fields worth offering: with a value of three characters or more that is not a bare number (nor a figure like
 * 5 % or 3 m, unless it is a detail the engineer added), the document's own (title, number, status) and the revision
 * stamp left out; one field per value, the project's before a design parameter of the same value. */
function candidates(fields: SpecField[]): { key: string; label: string; value: string }[] {
  const seen = new Set<string>();
  const isParam = (f: SpecField) => f.key.startsWith('param.');
  return [...fields.filter((f) => !isParam(f)), ...fields.filter(isParam)].filter((f) => !f.key.startsWith('doc.') && f.key !== 'project.issue').flatMap((f) => {
    const value = f.value?.trim();
    if (!value || value.length < 3 || /^[\d.,\s]+$/.test(value) || (COMMON.test(value) && !f.key.startsWith('detail.')) || seen.has(value)) return [];
    seen.add(value);
    return [{ key: f.key, label: f.label, value }];
  });
}

/** The project values found typed in the clauses, headings, notes and captions, longest value first, with how many
 * times each stands. */
export function linkSuggestions(doc: SpecDoc, fields: SpecField[]): LinkSuggestion[] {
  const texts = doc.sections.flatMap((s) => s.clauses.flatMap((c) => parts(c.text).filter((x) => x.plain).map((x) => x.text)));
  return candidates(fields).map((f) => ({ ...f, count: texts.reduce((n, t) => n + hits(t, f.value).length, 0) })).filter((f) => f.count > 0).sort((a, b) => b.value.length - a.value.length || a.label.localeCompare(b.label));
}

/** Turns the typed values of the chosen fields into fields, longest value first so a value inside a longer one is
 * not cut out of it. `replaced`: how many places changed. */
export function linkFields(doc: SpecDoc, keys: string[], fields: SpecField[]): { doc: SpecDoc; replaced: number } {
  const chosen = candidates(fields).filter((f) => keys.includes(f.key)).sort((a, b) => b.value.length - a.value.length);
  let replaced = 0;
  const link = (clause: SpecClause): SpecClause => {
    let cur = clause;
    for (const f of chosen) {
      const places: number[] = [];
      let offset = 0;
      for (const x of parts(cur.text)) {
        if (x.plain) for (const i of hits(x.text, f.value)) places.push(offset + i);
        offset += x.text.length;
      }
      replaced += places.length;
      for (let i = places.length - 1; i >= 0; i--) cur = replaceRange(cur, places[i], places[i] + f.value.length, `{{${f.key}}}`);
    }
    return cur;
  };
  const sections = doc.sections.map((s) => ({ ...s, clauses: s.clauses.map(link) }));
  return { doc: replaced ? { ...doc, sections } : doc, replaced };
}
