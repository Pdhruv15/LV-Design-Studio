import type { SpecDoc } from './specDoc';

/** Live clause references: a field token `{{ref.<id>}}` ("clause 4.2.1") or `{{ref.<id>.no}}` ("4.2.1") that
 * follows a line or section by id when the specification is renumbered. */

export const DEAD_REF = 'none';

const FIELD = /\{\{\s*([a-zA-Z0-9_.-]+)\s*\}\}/g;
const REF_KEY = /^ref\.([a-zA-Z0-9_-]+)(\.no)?$/;

/** Parses a reference field key (`ref.<id>` or `ref.<id>.no`); none for any other key. */
export function refTarget(key: string): { id: string; noOnly: boolean } | undefined {
  const m = REF_KEY.exec(key);
  return m ? { id: m[1], noOnly: Boolean(m[2]) } : undefined;
}

/** Builds a reference field key for a target id. */
export const refKey = (id: string, noOnly = false): string => (noOnly ? `ref.${id}.no` : `ref.${id}`);

/** The target ids a text refers to, in order. */
export function refIds(text: string): string[] {
  const out: string[] = [];
  for (const m of text.matchAll(FIELD)) {
    const t = refTarget(m[1]);
    if (t) out.push(t.id);
  }
  return out;
}

/** Every id already in use: all section and clause ids, plus every id referred to by a clause or an issued
 * revision's line text, so a deleted id is never given to a new clause. */
export function usedIds(doc: SpecDoc): Set<string> {
  const out = new Set<string>();
  for (const s of doc.sections) {
    out.add(s.id);
    for (const c of s.clauses) {
      out.add(c.id);
      for (const id of refIds(c.text)) if (id !== DEAD_REF) out.add(id);
    }
  }
  for (const r of doc.revisions ?? []) {
    for (const s of r.sections) {
      for (const l of s.lines) {
        for (const id of refIds(l.text)) if (id !== DEAD_REF) out.add(id);
      }
    }
  }
  return out;
}

/** References in clauses whose own id is not in `ids` that point to one of `ids`. */
export function refUses(doc: SpecDoc, ids: Set<string>): number {
  let n = 0;
  for (const s of doc.sections) {
    for (const c of s.clauses) {
      if (ids.has(c.id)) continue;
      for (const id of refIds(c.text)) if (ids.has(id)) n++;
    }
  }
  return n;
}
