import type { SpecClause, SpecDoc } from './specDoc';
import { replaceRange } from './specFormat';

/** Plain-text find and replace across the specification: searches headings, clauses, notes, captions and the cells
 * and note row of typed tables (never live schedules, and never inside or across a {{field}}).
 * For a typed table `t`, `cell: [t.rows.length, 0]` stands for `t.note`. */

export interface SpecHit { sectionId: string; clauseId: string; start: number; end: number; cell?: [number, number] }
export interface FindOptions { matchCase?: boolean; wholeWord?: boolean; sectionId?: string }

const FIELD = /\{\{\s*[a-zA-Z0-9_.-]+\s*\}\}/g;
const WORD_CHAR = /[\p{L}\p{N}]/u;
/** Lower case, character for character, so places found in it are places in the text (a few letters grow in lower case). */
const fold = (s: string): string => { const l = s.toLowerCase(); return l.length === s.length ? l : [...s].map((c) => (c.toLowerCase().length === c.length ? c.toLowerCase() : c)).join(''); };
const isEdge = (ch: string | undefined): boolean => ch === undefined || !WORD_CHAR.test(ch);

/** Finds non-overlapping plain-text occurrences of `query` in `text`, skipping any {{field}} tokens. */
function findInText(text: string, query: string, matchCase: boolean, wholeWord: boolean): [number, number][] {
  if (!query || !text) return [];
  const needle = matchCase ? query : fold(query);
  const out: [number, number][] = [];
  const scan = (segStart: number, segEnd: number) => {
    if (segEnd - segStart < needle.length) return;
    const raw = text.slice(segStart, segEnd);
    const hay = matchCase ? raw : fold(raw);
    for (let pos = 0; pos <= hay.length - needle.length; ) {
      const i = hay.indexOf(needle, pos);
      if (i < 0) break;
      const start = segStart + i, end = start + needle.length;
      if (!wholeWord || (isEdge(text[start - 1]) && isEdge(text[end]))) {
        out.push([start, end]);
        pos = i + needle.length;
      } else {
        pos = i + 1;
      }
    }
  };
  let at = 0;
  for (const m of text.matchAll(FIELD)) {
    scan(at, m.index!);
    at = m.index! + m[0].length;
  }
  scan(at, text.length);
  return out;
}

/** Finds every match of plain text `query` in the order of `doc.sections` (or only `options.sectionId`). */
export function findInSpec(doc: SpecDoc, query: string, options: FindOptions = {}): SpecHit[] {
  if (!query) return [];
  const matchCase = !!options.matchCase, wholeWord = !!options.wholeWord;
  const out: SpecHit[] = [];
  for (const sec of doc.sections) {
    if (options.sectionId && sec.id !== options.sectionId) continue;
    for (const cl of sec.clauses) {
      for (const [start, end] of findInText(cl.text, query, matchCase, wholeWord)) {
        out.push({ sectionId: sec.id, clauseId: cl.id, start, end });
      }
      if (cl.kind === 'table' && !cl.schedule && cl.table) {
        for (let r = 0; r < cl.table.rows.length; r++) {
          for (let k = 0; k < cl.table.rows[r].length; k++) {
            for (const [start, end] of findInText(cl.table.rows[r][k], query, matchCase, wholeWord)) {
              out.push({ sectionId: sec.id, clauseId: cl.id, start, end, cell: [r, k] });
            }
          }
        }
        if (typeof cl.table.note === 'string') {
          for (const [start, end] of findInText(cl.table.note, query, matchCase, wholeWord)) {
            out.push({ sectionId: sec.id, clauseId: cl.id, start, end, cell: [cl.table.rows.length, 0] });
          }
        }
      }
    }
  }
  return out;
}

/** Replaces the given hits with literal `text`, from last to first in each clause/cell, keeping formatting marks on
 * their words. Returns `doc` unchanged when there are no hits. */
export function replaceHits(doc: SpecDoc, hits: SpecHit[], text: string): SpecDoc {
  if (!hits.length) return doc;
  const byClause = new Map<string, SpecHit[]>();
  for (const h of hits) {
    const k = `${h.sectionId}\0${h.clauseId}`;
    const list = byClause.get(k);
    if (list) list.push(h); else byClause.set(k, [h]);
  }
  let changed = false;
  const sections = doc.sections.map((sec) => {
    let secChanged = false;
    const clauses = sec.clauses.map((cl) => {
      const list = byClause.get(`${sec.id}\0${cl.id}`);
      if (!list?.length) return cl;
      let cur: SpecClause = cl;
      const textHits = list.filter((h) => !h.cell).sort((a, b) => b.start - a.start);
      for (const h of textHits) cur = replaceRange(cur, h.start, h.end, text);
      const cellHits = list.filter((h) => h.cell);
      if (cellHits.length && cur.table) {
        const noteRow = cur.table.rows.length;
        const noteHits = cellHits.filter((h) => h.cell![0] === noteRow && h.cell![1] === 0);
        const bodyHits = cellHits.filter((h) => !(h.cell![0] === noteRow && h.cell![1] === 0));
        let nextTable = cur.table;
        if (bodyHits.length) {
          const rows = cur.table.rows.map((row) => [...row]);
          const byCell = new Map<string, SpecHit[]>();
          for (const h of bodyHits) {
            const ck = `${h.cell![0]},${h.cell![1]}`;
            const clist = byCell.get(ck);
            if (clist) clist.push(h); else byCell.set(ck, [h]);
          }
          for (const clist of byCell.values()) {
            const [r, k] = clist[0].cell!;
            if (!rows[r] || k >= rows[r].length) continue;
            clist.sort((a, b) => b.start - a.start);
            let val = rows[r][k];
            for (const h of clist) val = `${val.slice(0, h.start)}${text}${val.slice(h.end)}`;
            rows[r][k] = val;
          }
          nextTable = { ...nextTable, rows };
        }
        if (noteHits.length && typeof cur.table.note === 'string') {
          noteHits.sort((a, b) => b.start - a.start);
          let val = cur.table.note;
          for (const h of noteHits) val = `${val.slice(0, h.start)}${text}${val.slice(h.end)}`;
          nextTable = { ...nextTable, note: val };
        }
        if (nextTable !== cur.table) cur = { ...cur, table: nextTable };
      }
      if (cur !== cl) { secChanged = true; changed = true; }
      return cur;
    });
    return secChanged ? { ...sec, clauses } : sec;
  });
  return changed ? { ...doc, sections } : doc;
}
