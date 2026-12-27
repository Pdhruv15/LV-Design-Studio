import { fieldKeys, type SpecDoc, type SpecParam } from './specDoc';

/** Design parameters of a specification: values set once and used in clauses as {{param.<id>}}. */

export const DEAD_PARAM = 'none';

/** Project fields shown alongside the specification's own design parameters, in display order. */
export const PROJECT_PARAMS: readonly string[] = [
  'project.voltage',
  'project.frequency',
  'project.ambient',
  'project.ground',
  'project.soil',
  'project.vdLimit',
  'mv.voltage'
];

/** Common design parameter names and units (names only, never a value). */
export const PARAM_NAMES: readonly { name: string; unit: string }[] = [
  { name: 'Maximum outdoor temperature', unit: '°C' },
  { name: 'Minimum outdoor temperature', unit: '°C' },
  { name: 'Indoor design temperature', unit: '°C' },
  { name: 'Maximum relative humidity', unit: '%' },
  { name: 'Altitude above sea level', unit: 'm' },
  { name: 'Spare ways in boards', unit: '%' },
  { name: 'Spare space in cable trays', unit: '%' },
  { name: 'Maximum noise level at 1 m', unit: 'dB(A)' }
];

const PARAM_KEY = /^param\.([A-Za-z0-9_-]+)$/;
const PARAM_IN_TEXT = /\{\{\s*param\.([A-Za-z0-9_-]+)\s*\}\}/g;
const normName = (name: string) => name.trim().toLowerCase();

/** The parameter id in a field key (`param.<id>`), or none for any other key. */
export function paramKeyId(key: string): string | undefined {
  const m = PARAM_KEY.exec(key);
  return m ? m[1] : undefined;
}

const collectText = (text: string | undefined, out: Set<string>) => {
  if (!text) return;
  for (const m of text.matchAll(PARAM_IN_TEXT)) if (m[1] !== DEAD_PARAM) out.add(m[1]);
};

/** Every parameter id already in use across parameters, clauses, tables, header/footer slots and issued revisions,
 * so a removed parameter's id is never given to another parameter. */
export function usedParamIds(doc: SpecDoc): Set<string> {
  const out = new Set<string>();
  for (const p of doc.params ?? []) out.add(p.id);
  for (const s of doc.sections) {
    for (const c of s.clauses) {
      collectText(c.text, out);
      for (const row of c.table?.rows ?? []) for (const cell of row) collectText(cell, out);
    }
  }
  for (const slot of doc.setup?.header ?? []) collectText(slot, out);
  for (const slot of doc.setup?.footer ?? []) collectText(slot, out);
  for (const r of doc.revisions ?? []) {
    for (const s of r.sections) for (const l of s.lines) collectText(l.text, out);
    for (const k of Object.keys(r.values ?? {})) {
      const id = paramKeyId(k);
      if (id && id !== DEAD_PARAM) out.add(id);
    }
  }
  return out;
}

/** A short random id not in `used`: never P1, P2 …, so wording copied from another project cannot meet a different
 * parameter of the same id here (it shows DATA REQUIRED instead of a wrong value). */
export function nextParamId(used: Set<string>, random: () => number = Math.random): string {
  let id: string;
  do id = `P${Array.from({ length: 5 }, () => Math.floor(random() * 36).toString(36)).join('')}`; while (used.has(id));
  return id;
}

const setParams = (doc: SpecDoc, list: SpecParam[]): SpecDoc => {
  if (list.length) return { ...doc, params: list };
  const { params: _old, ...rest } = doc;
  return rest;
};

function defaultParamName(doc: SpecDoc): string {
  const taken = new Set((doc.params ?? []).map((x) => normName(x.name)));
  if (!taken.has('new parameter')) return 'New parameter';
  let i = 2;
  while (taken.has(`new parameter ${i}`)) i++;
  return `New parameter ${i}`;
}

/** Why a parameter name is not accepted, or none when it is fine. */
export function paramNameError(doc: SpecDoc, id: string, name: string): string | undefined {
  const clean = normName(name);
  if (!clean) return 'Give the parameter a name.';
  if ((doc.params ?? []).some((x) => x.id !== id && normName(x.name) === clean)) return 'There is already a parameter of that name.';
  return undefined;
}

/** Adds a design parameter with a free id and no value; without a name it makes "New parameter", "New parameter 2", … */
export function addParam(doc: SpecDoc, name?: string, unit?: string): SpecDoc {
  const id = nextParamId(usedParamIds(doc));
  const label = name?.trim() || defaultParamName(doc);
  const u = unit?.trim();
  const next: SpecParam = { id, name: label, value: '', ...(u ? { unit: u } : {}) };
  return setParams(doc, [...(doc.params ?? []), next]);
}

/** Updates one design parameter; an empty unit is dropped. */
export function withParam(doc: SpecDoc, id: string, patch: Partial<Omit<SpecParam, 'id'>>): SpecDoc {
  const list = (doc.params ?? []).map((x) => {
    if (x.id !== id) return x;
    const next: SpecParam = { ...x, ...patch };
    if ('unit' in patch) {
      const u = patch.unit?.trim();
      if (u) next.unit = u; else delete next.unit;
    }
    return next;
  });
  return setParams(doc, list);
}

/** Removes a design parameter; drops `params` when none remain. */
export const removeParam = (doc: SpecDoc, id: string): SpecDoc => setParams(doc, (doc.params ?? []).filter((x) => x.id !== id));

/** How many clauses use a field at least once. */
export const fieldClauses = (doc: SpecDoc, key: string): number =>
  doc.sections.reduce((n, s) => n + s.clauses.filter((c) => fieldKeys(c.text).includes(key)).length, 0);
