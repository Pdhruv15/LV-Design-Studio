import type { Project } from '../types';
import { dashArray } from './cadDraw';

/** Design CAD → Loaded .lin linetypes: pure parser and project helpers for external .lin linetype definition files.
 * Pattern values are in paper mm (positive dash, negative gap, 0 dot), matching the built-in linetypes in
 * src/model/cadLayerStyle.ts. */

export interface CustomLinetype {
  name: string;
  description?: string;
  /** Signed dash/gap lengths in paper mm: > 0 dash, < 0 gap, 0 dot (empty = continuous). */
  pattern: number[];
}

export interface ParseLinResult {
  linetypes: CustomLinetype[];
  /** Names of linetypes skipped because their pattern contains text or shape descriptors `[...]`. */
  skippedComplex: string[];
  errors: string[];
}

export interface MergeLinetypesResult {
  linetypes: CustomLinetype[];
  added: string[];
  replaced: string[];
  keptBuiltin: string[];
}

/** Built-in linetype names and labels (normalised lowercase, without spaces) that cannot be overridden by .lin files. */
const BUILTIN_EXACT = new Set(['continuous', 'dashed', 'hidden', 'center', 'centre', 'dot', 'dashdot', 'dash dot', 'phantom']);
const RESERVED_NAMES = new Set(['bylayer', 'byblock']);

/** Maximum .lin file size read (2 MB), matching .pat hatch pattern imports. */
export const MAX_LIN_BYTES = 2_000_000;
/** Maximum loaded linetypes kept on a project. */
export const MAX_LINETYPES = 500;
/** Maximum dash/gap entries in one linetype pattern. */
export const MAX_LIN_ELEMENTS = 64;
/** Maximum length of a DXF symbol table name. */
export const MAX_LIN_NAME = 255;
const MAX_LIN_VALUE = 10_000;
const MAX_DESC_LEN = 120;

/** Characters a DXF table name cannot hold (< > / \ " : ; ? * | = ` ,) plus ASCII control characters. */
// eslint-disable-next-line no-control-regex
export const BAD_LIN_NAME = /[<>/\\":;?*|=`,\x00-\x1f\x7f]/;

/** Paper-mm width used to render a 0-length dot on canvas and SVG (matches built-in Dot [0.5, 2]). */
export const LIN_DOT_MM = 0.5;

const same = (a: string, b: string) => a.toLowerCase() === b.toLowerCase();

/** Whether a linetype name equals one of the app's built-in linetypes (exact match, case ignored). */
export function isBuiltinLinetypeName(name: string): boolean {
  const t = name.trim().toLowerCase().replace(/\s+/g, ' ');
  return BUILTIN_EXACT.has(t) || BUILTIN_EXACT.has(t.replace(/\s+/g, ''));
}

/** Whether a linetype name is a valid DXF table name (non-empty, <= 255 chars, no disallowed characters, not reserved). */
export function validLinetypeName(name: string): boolean {
  return name.length > 0 && name.length <= MAX_LIN_NAME && !BAD_LIN_NAME.test(name) && !RESERVED_NAMES.has(name.toLowerCase());
}

/** Runtime validation of a CustomLinetype object (used for clipboard payloads and defensive checks). */
export function validCustomLinetype(v: unknown): v is CustomLinetype {
  if (!v || typeof v !== 'object' || Array.isArray(v)) return false;
  const o = v as Record<string, unknown>;
  if (typeof o.name !== 'string' || !validLinetypeName(o.name.trim()) || o.name !== o.name.trim()) return false;
  if (o.description !== undefined && (typeof o.description !== 'string' || o.description.length > MAX_DESC_LEN)) return false;
  if (!Array.isArray(o.pattern) || o.pattern.length > MAX_LIN_ELEMENTS) return false;
  if (!o.pattern.every((x) => typeof x === 'number' && Number.isFinite(x) && Math.abs(x) <= MAX_LIN_VALUE)) return false;
  if (o.pattern.length > 0 && o.pattern[0] < 0) return false;
  if (o.pattern.length > 0 && o.pattern.every((x) => x === 0)) return false;
  return true;
}

/** Strip a trailing `;` comment that lies outside `[...]` brackets, and report whether `[...]` appears before it. */
function inspectDefLine(line: string): { text: string; hasComplex: boolean } {
  let depth = 0, hasComplex = false;
  for (let i = 0; i < line.length; i += 1) {
    const ch = line[i];
    if (ch === '[') { depth += 1; hasComplex = true; }
    else if (ch === ']' && depth > 0) depth -= 1;
    else if (ch === ';' && depth === 0) return { text: line.slice(0, i).trim(), hasComplex };
  }
  return { text: line.trim(), hasComplex };
}

/** Parses `.lin` text into simple dash/gap/dot linetypes (values taken as paper mm).
 *
 *     ; comment
 *     *NAME,description
 *     A,dash,-gap,0,-gap,...
 *
 * Linetypes containing text or shape descriptors `[...]` are skipped and reported by name in `skippedComplex`.
 * Malformed lines, invalid/overlong names, or files larger than 2 MB are reported in `errors` and never throw. */
export function parseLin(text: string): ParseLinResult {
  const linetypes: CustomLinetype[] = [], skippedComplex: string[] = [], errors: string[] = [];
  if (typeof text !== 'string') return { linetypes, skippedComplex, errors: ['Linetype file could not be read.'] };
  if (text.length > MAX_LIN_BYTES) return { linetypes, skippedComplex, errors: ['The file is larger than 2 MB: not a linetype file.'] };

  const seen = new Set<string>();
  let pending: { name: string; description?: string; at: number; bad: boolean } | undefined;
  const flushPending = () => {
    if (pending && !pending.bad) errors.push(`Line ${pending.at}: "${pending.name}" has no pattern line.`);
    pending = undefined;
  };

  const lines = text.replace(/^\uFEFF/, '').split(/\r?\n/);
  for (let i = 0; i < lines.length; i += 1) {
    const raw = lines[i], at = i + 1;
    const trimmed = raw.trim();
    if (!trimmed || trimmed.startsWith(';')) continue;

    if (trimmed.startsWith('*')) {
      flushPending();
      const comma = trimmed.indexOf(',');
      const name = (comma < 0 ? trimmed.slice(1) : trimmed.slice(1, comma)).trim();
      const desc = comma < 0 ? '' : trimmed.slice(comma + 1).trim();
      let bad = false;
      if (!name) {
        errors.push(`Line ${at}: missing linetype name.`);
        bad = true;
      } else if (name.length > MAX_LIN_NAME) {
        errors.push(`Line ${at}: "${name.slice(0, 40)}…" is longer than ${MAX_LIN_NAME} characters.`);
        bad = true;
      } else if (BAD_LIN_NAME.test(name)) {
        errors.push(`Line ${at}: "${name.slice(0, 40)}" contains characters a DXF linetype name cannot hold.`);
        bad = true;
      } else if (RESERVED_NAMES.has(name.toLowerCase())) {
        errors.push(`Line ${at}: "${name}" is a reserved linetype name.`);
        bad = true;
      } else if (seen.has(name.toLowerCase())) {
        errors.push(`Line ${at}: "${name}" is defined more than once: the first is kept.`);
        bad = true;
      }
      pending = { name, ...(desc ? { description: desc.slice(0, MAX_DESC_LEN) } : {}), at, bad };
      continue;
    }

    if (!pending) {
      errors.push(`Line ${at}: pattern line before any *NAME header.`);
      continue;
    }
    const cur = pending;
    pending = undefined;
    if (cur.bad) continue;

    const { text: defText, hasComplex } = inspectDefLine(trimmed);
    if (hasComplex) {
      seen.add(cur.name.toLowerCase());
      skippedComplex.push(cur.name);
      continue;
    }
    if (!defText) {
      errors.push(`Line ${at} (${cur.name}): empty pattern line.`);
      continue;
    }

    const parts = defText.split(',').map((s) => s.trim());
    if (parts[0].toUpperCase() !== 'A') {
      errors.push(`Line ${at} (${cur.name}): pattern must start with A.`);
      continue;
    }
    const rawNums = parts.slice(1);
    if (rawNums.length > MAX_LIN_ELEMENTS) {
      errors.push(`Line ${at} (${cur.name}): more than ${MAX_LIN_ELEMENTS} dashes or gaps.`);
      continue;
    }
    const nums: number[] = [];
    let numBad = false;
    for (const token of rawNums) {
      if (!token) { numBad = true; break; }
      const v = Number(token);
      if (!Number.isFinite(v) || Math.abs(v) > MAX_LIN_VALUE) { numBad = true; break; }
      nums.push(v);
    }
    if (numBad) {
      errors.push(`Line ${at} (${cur.name}): invalid dash or gap value.`);
      continue;
    }
    if (nums.length > 0 && nums[0] < 0) {
      errors.push(`Line ${at} (${cur.name}): pattern must start with a dash or dot (>= 0).`);
      continue;
    }
    if (nums.length > 0 && nums.every((v) => v === 0)) {
      errors.push(`Line ${at} (${cur.name}): pattern has zero length.`);
      continue;
    }

    seen.add(cur.name.toLowerCase());
    linetypes.push({ name: cur.name, ...(cur.description ? { description: cur.description } : {}), pattern: nums });
  }
  flushPending();
  return { linetypes, skippedComplex, errors };
}

/** Finds a loaded linetype by name (case-insensitive). */
export function customLinetypeOf(loaded: readonly CustomLinetype[] | undefined, name: string | undefined): CustomLinetype | undefined {
  if (!name || !loaded?.length) return undefined;
  return loaded.find((lt) => same(lt.name, name));
}

/** Merges newly parsed linetypes into the project's existing loaded linetypes.
 * A name equal to a built-in keeps the built-in; reloading an existing loaded name replaces its pattern in place. */
export function mergeLinetypes(existing: readonly CustomLinetype[] | undefined, incoming: readonly CustomLinetype[]): MergeLinetypesResult {
  const out = [...(existing ?? [])];
  const added: string[] = [], replaced: string[] = [], keptBuiltin: string[] = [];
  for (const lt of incoming) {
    if (isBuiltinLinetypeName(lt.name)) {
      keptBuiltin.push(lt.name);
      continue;
    }
    const idx = out.findIndex((x) => same(x.name, lt.name));
    if (idx >= 0) {
      out[idx] = lt;
      replaced.push(lt.name);
    } else if (out.length < MAX_LINETYPES) {
      out.push(lt);
      added.push(lt.name);
    }
  }
  return { linetypes: out, added, replaced, keptBuiltin };
}

/** Loaded linetypes stored on the project (empty when none are loaded). */
export const linetypesOf = (p: Project): CustomLinetype[] => p.cadLinetypes ?? [];

/** Returns `p` with its loaded linetypes replaced (drops `cadLinetypes` when empty). */
export function withLinetypes(p: Project, list: readonly CustomLinetype[]): Project {
  const { cadLinetypes: _old, ...rest } = p;
  return list.length ? { ...rest, cadLinetypes: [...list] } : rest;
}

/** Converts a signed `.lin` pattern (dash > 0, gap < 0, dot 0, in paper mm) to an unsigned alternating canvas/SVG
 * dash array of even length (empty for continuous). */
export function linPatternToDash(pattern: readonly number[], dot = LIN_DOT_MM): number[] {
  const dash = dashArray([...pattern], dot);
  if (!dash.length) return [];
  // Odd-length dash arrays get doubled by Canvas2D and SVG, flipping dashes and gaps on alternate repeats.
  return dash.length % 2 === 1 ? [...dash, 0] : dash;
}
