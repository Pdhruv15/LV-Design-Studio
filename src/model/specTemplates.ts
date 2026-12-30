import { pushLibrary } from '../database/librarySync';
import type { SpecClause, SpecDetail, SpecDoc, SpecMark, SpecParam, SpecSchedule, SpecSection, SpecSetup, SpecSlots } from './specDoc';
import { replaceRange } from './specFormat';
import { DEAD_PARAM, nextParamId, paramKeyId, usedParamIds } from './specParams';
import { DEAD_REF, refKey, refTarget, usedIds } from './specRefs';
import { SCHEDULE_NAMES, withoutProjectIds } from './specSchedules';
import { cleanTable } from './specTable';

/**
 * Your office's specification templates: wording saved once and used again in other projects — a heading with its
 * clauses (a product specification), a whole section, or a whole specification. Fields in the wording stay fields,
 * so a template fills in from whichever project it is used in. Kept like the other libraries: a working copy in
 * this computer's storage, synced through LV Database/Library.json.
 *
 * Also the specification as a file of its own (Save as / Open), to carry one to another project or computer.
 */

export const SPEC_TEMPLATES_KEY = 'lvds.specTemplates';
/** The library is kept in the computer's own storage, which is small: a template over this size (pictures) is refused. */
export const TEMPLATE_MAX_CHARS = 1_500_000;

export type SpecTemplateKind = 'clauses' | 'section' | 'spec';
export const TEMPLATE_KINDS: Record<SpecTemplateKind, string> = { clauses: 'Clauses', section: 'Section', spec: 'Whole specification' };
/** `sections`: the wording (for `clauses`, one unnamed section holding them). `details`: the engineer's own details
 * the wording uses, by name, so they can be matched or added where the template is used. `title`, `setup`: of a whole
 * specification. */
export interface SpecTemplate { id: string; name: string; kind: SpecTemplateKind; sections: SpecSection[]; details?: Pick<SpecDetail, 'id' | 'name'>[]; params?: Pick<SpecParam, 'id' | 'name' | 'unit'>[]; title?: string; setup?: SpecSetup; updatedAt: string } // updatedAt: yyyy-mm-dd

const KINDS = new Set(['heading', 'clause', 'note', 'table', 'image']);
const isSchedule = (s: SpecSchedule | undefined): boolean => !!s && typeof s === 'object' && Object.prototype.hasOwnProperty.call(SCHEDULE_NAMES, s.kind)
  && (s.sheetId === undefined || typeof s.sheetId === 'string') && (s.sheetName === undefined || typeof s.sheetName === 'string')
  && (s.boardIds === undefined || (Array.isArray(s.boardIds) && s.boardIds.every((x) => typeof x === 'string')));
const isMark = (m: unknown): boolean => {
  const x = m as SpecMark;
  return !!x && typeof x === 'object' && typeof x.start === 'number' && Number.isFinite(x.start) && x.start >= 0
    && typeof x.end === 'number' && Number.isFinite(x.end) && x.end >= x.start
    && (x.b === undefined || x.b === true) && (x.i === undefined || x.i === true) && (x.u === undefined || x.u === true);
};
const isClause = (c: unknown): c is SpecClause => {
  const x = c as SpecClause;
  return !!x && typeof x === 'object' && typeof x.id === 'string' && !!x.id && KINDS.has(x.kind) && typeof x.text === 'string'
    && (x.bullet === undefined || typeof x.bullet === 'boolean') && (x.align === undefined || x.align === 'justify')
    && (x.marks === undefined || (Array.isArray(x.marks) && x.marks.every(isMark)))
    && (x.schedule === undefined || isSchedule(x.schedule)) && (x.kind !== 'table' || !!x.schedule || (Array.isArray(x.table?.rows) && x.table.rows.every((r) => Array.isArray(r) && r.every((v) => typeof v === 'string'))))
    && (x.kind !== 'image' || (typeof x.image?.src === 'string' && x.image.w > 0 && x.image.h > 0));
};
const isSection = (s: unknown): s is SpecSection => {
  const x = s as SpecSection;
  return !!x && typeof x === 'object' && typeof x.id === 'string' && !!x.id && typeof x.title === 'string' && Array.isArray(x.clauses) && x.clauses.every(isClause);
};
const isParam = (v: unknown): v is SpecParam => {
  const x = v as SpecParam;
  return !!x && typeof x === 'object' && typeof x.id === 'string' && !!x.id && typeof x.name === 'string' && typeof x.value === 'string' && (x.unit === undefined || typeof x.unit === 'string');
};
/** Whether a value read from a file or from storage is a specification the app can use. */
export const isSpecDoc = (d: unknown): d is SpecDoc => {
  const x = d as SpecDoc;
  return !!x && typeof x === 'object' && typeof x.title === 'string' && Array.isArray(x.sections) && x.sections.length > 0 && x.sections.every(isSection)
    && (x.params === undefined || (Array.isArray(x.params) && x.params.every(isParam)));
};
const isTemplate = (t: unknown): t is SpecTemplate => {
  const x = t as SpecTemplate;
  return !!x && typeof x === 'object' && typeof x.id === 'string' && !!x.id && typeof x.name === 'string' && !!x.name && x.kind in TEMPLATE_KINDS && Array.isArray(x.sections) && x.sections.length > 0 && x.sections.every(isSection);
};

const cleanClause = (c: SpecClause): SpecClause => {
  const next: SpecClause = c.kind === 'table' && !c.schedule && c.table ? { ...c, table: cleanTable(c.table) } : { ...c };
  if (next.kind === 'table' && (next.table || next.schedule) && next.landscape === true) next.landscape = true;
  else delete next.landscape;
  return next;
};
const cleanSections = (sections: SpecSection[]): SpecSection[] => sections.map((s) => ({ ...s, clauses: s.clauses.map(cleanClause) }));

/** Your templates on this computer (synced from Library.json). */
export function loadTemplates(): SpecTemplate[] {
  try {
    const v = JSON.parse(localStorage.getItem(SPEC_TEMPLATES_KEY) ?? '[]');
    return Array.isArray(v) ? v.filter(isTemplate).map((t) => ({ ...t, sections: cleanSections(t.sections) })) : [];
  } catch { return []; }
}
/** Saves the library; false when the computer's storage did not take it (full or blocked). */
export function saveTemplates(list: SpecTemplate[]): boolean {
  try { localStorage.setItem(SPEC_TEMPLATES_KEY, JSON.stringify(list)); void pushLibrary(); return true; } catch { return false; }
}

/** Why a template name is not accepted. */
export function templateNameError(name: string): string | undefined {
  const t = name.trim();
  if (!t) return 'Give the template a name.';
  if (t.length > 80) return 'Keep the name to 80 characters.';
  return undefined;
}

const newId = () => `spt-${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;
const FIELD = /\{\{\s*([a-zA-Z0-9_.-]+)\s*\}\}/g;
const DETAIL = /\{\{\s*detail\.([A-Za-z0-9_-]+)\s*\}\}/g;
const DETAIL_KEY = /^detail\.([A-Za-z0-9_-]+)$/;
const detailIds = (sections: SpecSection[]): Set<string> => new Set(sections.flatMap((s) => s.clauses.flatMap((c) => [...c.text.matchAll(DETAIL)].map((m) => m[1]))));
const PARAM_IN_TEXT = /\{\{\s*param\.([A-Za-z0-9_-]+)\s*\}\}/g;
const paramIds = (sections: SpecSection[], setup?: SpecSetup): Set<string> => {
  const out = new Set<string>();
  for (const s of sections) for (const c of s.clauses) for (const m of c.text.matchAll(PARAM_IN_TEXT)) out.add(m[1]);
  for (const slot of [...(setup?.header ?? []), ...(setup?.footer ?? [])]) for (const m of slot.matchAll(PARAM_IN_TEXT)) out.add(m[1]);
  return out;
};
const rewriteTextParams = (text: string, toId: (id: string) => string): string =>
  text.replace(FIELD, (full, key: string) => { const pid = paramKeyId(key); return pid ? `{{param.${toId(pid)}}}` : full; });
const rewriteSetupParams = (setup: SpecSetup | undefined, toId: (id: string) => string): SpecSetup | undefined => {
  if (!setup || (!setup.header && !setup.footer)) return setup;
  const header = setup.header?.map((s) => rewriteTextParams(s, toId)) as SpecSlots | undefined;
  const footer = setup.footer?.map((s) => rewriteTextParams(s, toId)) as SpecSlots | undefined;
  const hChanged = !!header && header.some((s, i) => s !== setup.header![i]);
  const fChanged = !!footer && footer.some((s, i) => s !== setup.footer![i]);
  return hChanged || fChanged ? { ...setup, ...(hChanged ? { header } : {}), ...(fChanged ? { footer } : {}) } : setup;
};

function rewriteClause(c: SpecClause, inside: Set<string> | undefined, knownParams: Set<string>): SpecClause {
  const matches = [...c.text.matchAll(FIELD)];
  let cur = c;
  for (let i = matches.length - 1; i >= 0; i--) {
    const m = matches[i], key = m[1];
    const pid = paramKeyId(key);
    if (pid) {
      if (!knownParams.has(pid)) {
        const token = `{{param.${DEAD_PARAM}}}`;
        if (token !== m[0]) cur = replaceRange(cur, m.index!, m.index! + m[0].length, token);
      }
      continue;
    }
    if (!inside) continue;
    const rt = refTarget(key);
    if (!rt || inside.has(rt.id)) continue;
    const token = `{{${refKey(DEAD_REF, rt.noOnly)}}}`;
    if (token !== m[0]) cur = replaceRange(cur, m.index!, m.index! + m[0].length, token);
  }
  return cur;
}

/** A heading with everything under it, up to the next heading of its level or above; any other line alone. */
export function clauseGroup(section: SpecSection, clauseId: string): SpecClause[] {
  const i = section.clauses.findIndex((c) => c.id === clauseId);
  if (i < 0) return [];
  const first = section.clauses[i];
  if (first.kind !== 'heading') return [first];
  let j = i + 1;
  while (j < section.clauses.length && !(section.clauses[j].kind === 'heading' && (section.clauses[j].level ?? 0) <= (first.level ?? 0))) j++;
  return section.clauses.slice(i, j);
}

/** A template made from the document: the chosen clause (a heading with its clauses), the chosen section, or the whole
 * specification (its title and page setup too; the document's number, status and parties stay behind). None: there is
 * nothing to save (no such section or clause). */
export function templateOf(doc: SpecDoc, kind: SpecTemplateKind, name: string, at: { sectionId?: string; clauseId?: string } = {}, when = new Date()): SpecTemplate | undefined {
  const section = doc.sections.find((s) => s.id === at.sectionId);
  let sections: SpecSection[];
  if (kind === 'spec') sections = doc.sections;
  else if (!section) return undefined;
  else if (kind === 'section') sections = [section];
  else {
    const clauses = at.clauseId ? clauseGroup(section, at.clauseId) : [];
    if (!clauses.length) return undefined;
    sections = [{ id: 'T', title: '', included: true, clauses }];
  }
  const inside = kind === 'spec' ? undefined : new Set(kind === 'section' ? [sections[0].id, ...sections[0].clauses.map((c) => c.id)] : sections[0].clauses.map((c) => c.id));
  const knownParams = new Set((doc.params ?? []).filter((p) => p.name.trim()).map((p) => p.id));
  sections = sections.map((s) => ({ ...s, clauses: s.clauses.map((c) => rewriteClause(cleanClause(withoutProjectIds(c)), inside, knownParams)) }));
  const setup = kind === 'spec' ? rewriteSetupParams(doc.setup, (id) => (knownParams.has(id) ? id : DEAD_PARAM)) : undefined;
  const used = detailIds(sections), details = (doc.info?.details ?? []).filter((d) => used.has(d.id) && d.name.trim()).map((d) => ({ id: d.id, name: d.name.trim() }));
  const usedP = paramIds(sections, setup);
  const params = (doc.params ?? []).filter((p) => usedP.has(p.id) && p.name.trim()).map((p) => ({ id: p.id, name: p.name.trim(), ...(p.unit?.trim() ? { unit: p.unit.trim() } : {}) }));
  return {
    id: newId(), name: name.trim(), kind, sections, updatedAt: when.toISOString().slice(0, 10),
    ...(details.length ? { details } : {}), ...(params.length ? { params } : {}), ...(kind === 'spec' ? { title: doc.title, ...(setup ? { setup } : {}) } : {})
  };
}

/** The list with the template saved: one of that name and kind (case ignored) is replaced, else it is added. */
export function withTemplate(list: SpecTemplate[], t: SpecTemplate): { list: SpecTemplate[]; updated: boolean } {
  const same = list.find((x) => x.kind === t.kind && x.name.trim().toLowerCase() === t.name.trim().toLowerCase());
  return same ? { list: list.map((x) => (x === same ? { ...t, id: same.id } : x)), updated: true } : { list: [...list, t], updated: false };
}
export const removeTemplate = (list: SpecTemplate[], id: string): SpecTemplate[] => list.filter((t) => t.id !== id);
/** What a template holds, in words. */
export function templateSummary(t: SpecTemplate): string {
  const n = t.sections.reduce((k, s) => k + s.clauses.length, 0), lines = `${n} line${n === 1 ? '' : 's'}`;
  return t.kind === 'clauses' ? lines : `${t.sections.length} section${t.sections.length === 1 ? '' : 's'}, ${lines}`;
}

/** Puts a template into the document. Clauses go after the clause `clauseId` of the section `sectionId` (at its end
 * when none); a section goes after that section; a whole specification replaces the sections, title and page setup
 * (the document's number, status, parties and details stay). Every line gets an id of its own, and a detail the
 * wording uses is matched to the document's detail of that name, or added with no value (DATA REQUIRED until filled).
 * `added`: the ids of what came in, first to last. */
export function applyTemplate(doc: SpecDoc, t: SpecTemplate, at: { sectionId?: string; clauseId?: string } = {}): { doc: SpecDoc; added: string[] } {
  // details: by name
  const details = [...(doc.info?.details ?? [])], map = new Map<string, string>();
  for (const d of t.details ?? []) {
    const same = details.find((x) => x.name.trim().toLowerCase() === d.name.toLowerCase());
    if (same) { map.set(d.id, same.id); continue; }
    let i = details.length + 1;
    while (details.some((x) => x.id === `D${i}`)) i++;
    details.push({ id: `D${i}`, name: d.name, value: '' });
    map.set(d.id, `D${i}`);
  }
  // design parameters: by name; a new id is never one already in use in this document
  const params = [...(doc.params ?? [])], paramMap = new Map<string, string>();
  const usedP = (t.params?.length ?? 0) > 0 ? usedParamIds(doc) : undefined;
  for (const p of t.params ?? []) {
    const same = params.find((x) => x.name.trim().toLowerCase() === p.name.trim().toLowerCase());
    if (same) { paramMap.set(p.id, same.id); continue; }
    const id = nextParamId(usedP!);
    usedP!.add(id);
    params.push({ id, name: p.name.trim(), value: '', ...(p.unit?.trim() ? { unit: p.unit.trim() } : {}) });
    paramMap.set(p.id, id);
  }
  // ids: none already in the document (a whole specification starts afresh); make every id first so forward refs remap too
  const used = t.kind === 'spec' ? new Set<string>() : usedIds(doc);
  const fresh = (prefix: string) => { let i = used.size + 1; while (used.has(`${prefix}${i}`)) i++; used.add(`${prefix}${i}`); return `${prefix}${i}`; };
  const idMap = new Map<string, string>();
  const secIds = new Map<SpecSection, string>();
  const clIds = new Map<SpecClause, string>();
  for (const s of t.sections) {
    if (t.kind !== 'clauses') { const id = fresh('S'); secIds.set(s, id); idMap.set(s.id, id); }
    for (const c of s.clauses) { const id = fresh('C'); clIds.set(c, id); idMap.set(c.id, id); }
  }
  const mapParam = (id: string) => paramMap.get(id) ?? DEAD_PARAM;
  const clause = (c: SpecClause): SpecClause => {
    let cur: SpecClause = { ...cleanClause(c), id: clIds.get(c)! };
    const matches = [...cur.text.matchAll(FIELD)];
    for (let i = matches.length - 1; i >= 0; i--) {
      const m = matches[i], key = m[1];
      const dm = DETAIL_KEY.exec(key);
      if (dm) {
        if (map.has(dm[1])) cur = replaceRange(cur, m.index!, m.index! + m[0].length, `{{detail.${map.get(dm[1])}}}`);
        continue;
      }
      const pid = paramKeyId(key);
      if (pid) {
        const next = `{{param.${mapParam(pid)}}}`;
        if (next !== m[0]) cur = replaceRange(cur, m.index!, m.index! + m[0].length, next);
        continue;
      }
      const rt = refTarget(key);
      if (rt) cur = replaceRange(cur, m.index!, m.index! + m[0].length, `{{${refKey(idMap.get(rt.id) ?? DEAD_REF, rt.noOnly)}}}`);
    }
    return cur;
  };
  let base: SpecDoc = details.length !== (doc.info?.details ?? []).length ? { ...doc, info: { ...doc.info, details } } : doc;
  if (params.length !== (doc.params ?? []).length) base = { ...base, params };

  if (t.kind === 'spec') {
    const sections = t.sections.map((s) => ({ ...s, id: secIds.get(s)!, clauses: s.clauses.map(clause) }));
    const { setup: _old, ...rest } = base;
    const setup = rewriteSetupParams(t.setup, mapParam);
    return { doc: { ...rest, title: t.title?.trim() || doc.title, ...(setup ? { setup } : {}), sections }, added: sections.map((s) => s.id) };
  }
  const si = Math.max(0, doc.sections.findIndex((s) => s.id === at.sectionId));
  if (t.kind === 'section') {
    const sections = t.sections.map((s) => ({ ...s, id: secIds.get(s)!, clauses: s.clauses.map(clause) }));
    return { doc: { ...base, sections: [...base.sections.slice(0, si + 1), ...sections, ...base.sections.slice(si + 1)] }, added: sections.map((s) => s.id) };
  }
  const clauses = t.sections.flatMap((s) => s.clauses).map(clause);
  return {
    doc: { ...base, sections: base.sections.map((s, i) => { if (i !== si) return s; const ci = s.clauses.findIndex((c) => c.id === at.clauseId), cut = ci < 0 ? s.clauses.length : ci + 1; return { ...s, clauses: [...s.clauses.slice(0, cut), ...clauses, ...s.clauses.slice(cut)] }; }) },
    added: clauses.map((c) => c.id)
  };
}

// ---- the specification as a file of its own

export const SPEC_FILE_EXT = 'lvspec';
// A sheet's id is only good in its own project (SH1 is another sheet elsewhere): in a file a live table keeps the name.
const byName = (c: SpecClause): SpecClause => { if (!c.schedule?.sheetId) return c; const { sheetId: _id, ...schedule } = c.schedule; return { ...c, schedule }; };
/** The specification as the text of its own file. */
export const specFileText = (doc: SpecDoc): string => JSON.stringify({ format: 'lvds-specification', version: 1, spec: { ...doc, sections: doc.sections.map((s) => ({ ...s, clauses: s.clauses.map(byName) })) } }, null, 1);
/** The specification in a file's text; none when the file is not a specification saved by the app. */
export function specFromFileText(text: string): SpecDoc | undefined {
  try {
    const v = JSON.parse(text) as { format?: string; spec?: unknown };
    return v?.format === 'lvds-specification' && isSpecDoc(v.spec) ? { ...v.spec, sections: cleanSections(v.spec.sections) } : undefined;
  } catch { return undefined; }
}
