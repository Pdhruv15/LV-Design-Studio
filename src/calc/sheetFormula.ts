import { ELECTRICAL_FUNCTIONS, type SheetFunction } from './sheetElectrical';
import { ELV_FUNCTIONS } from './sheetElv';

/** Formulas for the built-in sheets (Sheets page): a small, own evaluator for the functions an electrical
 * schedule uses — not a copy of Excel. A cell holds a number, a text or a formula starting with "=". Cells are
 * named as in Excel (A1, $B$2) and ranges as A1:B9.
 *
 * Operators: + − * / ^, unary −, %, &, and = <> < > <= >=. Functions: see SHEET_FUNCTIONS, with the electrical and
 * ELV ones from sheetElectrical.ts and sheetElv.ts. A formula with a
 * function this evaluator does not have gives #NAME? — or, when the file it came from carried a last value for
 * that cell, keeps that value and is marked `unsupported`, so nothing from the engineer's file is dropped. */

export type CellValue = number | string | boolean | null;
export type SheetError = '#DIV/0!' | '#NAME?' | '#VALUE!' | '#REF!' | '#N/A' | '#CYCLE!' | '#ERROR!';
export interface CellResult {
  value: CellValue;
  error?: SheetError;
  /** The formula uses something this evaluator does not have; `value` is the last value from the file, if any. */
  unsupported?: boolean;
}
export type SheetCells = Record<string, string | number | boolean | null | undefined>;
export interface SheetLookup { cells: SheetCells; cached?: Record<string, CellValue> }

// ---- cell names

const REF = /^\$?([A-Z]{1,3})\$?([1-9][0-9]{0,6})$/;
export const colIndex = (letters: string): number => [...letters].reduce((n, c) => n * 26 + (c.charCodeAt(0) - 64), 0);
export function colName(index: number): string {
  let s = '';
  for (let n = index; n > 0; n = Math.floor((n - 1) / 26)) s = String.fromCharCode(65 + ((n - 1) % 26)) + s;
  return s;
}
/** "B7" or "$B$7" → column 2, row 7 (both from 1); undefined when it is not a cell name. */
export function cellAt(name: string): { col: number; row: number } | undefined {
  const m = REF.exec(name.toUpperCase());
  return m ? { col: colIndex(m[1]), row: Number(m[2]) } : undefined;
}
export const cellName = (col: number, row: number) => `${colName(col)}${row}`;

// ---- reading a formula

type Node =
  | { t: 'num'; v: number } | { t: 'str'; v: string } | { t: 'bool'; v: boolean }
  | { t: 'ref'; name: string; sheet?: string } | { t: 'range'; a: string; b: string; sheet?: string }
  | { t: 'neg'; x: Node } | { t: 'pct'; x: Node }
  | { t: 'op'; op: string; l: Node; r: Node }
  | { t: 'fn'; name: string; args: Node[] };

type Tok =
  | { k: 'num'; v: number }
  | { k: 'str'; v: string }
  | { k: 'sheet'; v: string }
  | { k: 'id'; v: string; raw: string }
  | { k: 'op'; v: string };

class FormulaError extends Error {
  constructor(public code: SheetError) { super(code); }
}

function tokens(src: string): Tok[] {
  const out: Tok[] = [];
  let i = 0;
  while (i < src.length) {
    const c = src[i];
    if (c === ' ' || c === '\t' || c === '\n') { i++; continue; }
    if (c === '"') {
      let s = '';
      for (i++; ; i++) {
        if (i >= src.length) throw new FormulaError('#ERROR!');
        if (src[i] === '"') { if (src[i + 1] === '"') { s += '"'; i++; } else break; } else s += src[i];
      }
      i++;
      out.push({ k: 'str', v: s });
      continue;
    }
    if (c === "'") {
      let s = '';
      for (i++; ; i++) {
        if (i >= src.length) throw new FormulaError('#ERROR!');
        if (src[i] === "'") { if (src[i + 1] === "'") { s += "'"; i++; } else break; } else s += src[i];
      }
      i++;
      if (src[i] !== '!') throw new FormulaError('#ERROR!');
      i++;
      out.push({ k: 'sheet', v: s });
      continue;
    }
    const num = /^(\d+\.?\d*|\.\d+)([eE][+-]?\d+)?/.exec(src.slice(i));
    if (num) { out.push({ k: 'num', v: Number(num[0]) }); i += num[0].length; continue; }
    const id = /^[$A-Za-z_][$A-Za-z0-9_.]*/.exec(src.slice(i));
    if (id) { out.push({ k: 'id', v: id[0].toUpperCase(), raw: id[0] }); i += id[0].length; continue; }
    const two = src.slice(i, i + 2);
    if (two === '<>' || two === '<=' || two === '>=') { out.push({ k: 'op', v: two }); i += 2; continue; }
    if ('+-*/^&=<>(),:%!'.includes(c)) { out.push({ k: 'op', v: c }); i++; continue; }
    throw new FormulaError('#ERROR!');
  }
  return out;
}

/** The formula as a tree (the text after "="). Throws on a formula that cannot be read. */
function parse(src: string): Node {
  const ts = tokens(src);
  let p = 0;
  const peek = (v?: string) => { const t = ts[p]; return t && t.k === 'op' && (v === undefined || t.v === v) ? t.v : undefined; };
  const take = (v: string) => { if (peek(v) === undefined) throw new FormulaError('#ERROR!'); p++; };
  const binary = (next: () => Node, ops: string[]) => () => {
    let l = next();
    for (let o = peek(); o !== undefined && ops.includes(o); o = peek()) { p++; l = { t: 'op', op: o, l, r: next() }; }
    return l;
  };
  const refOrRange = (first: Tok | undefined, sheet?: string): Node => {
    if (!first || first.k !== 'id' || !REF.test(first.v)) throw new FormulaError(sheet ? '#ERROR!' : '#NAME?');
    const a = first.v.replace(/\$/g, '');
    if (peek(':')) {
      p++;
      const b = ts[p++];
      if (!b || b.k !== 'id' || !REF.test(b.v)) throw new FormulaError('#ERROR!');
      return { t: 'range', a, b: b.v.replace(/\$/g, ''), ...(sheet ? { sheet } : {}) };
    }
    return { t: 'ref', name: a, ...(sheet ? { sheet } : {}) };
  };
  const primary = (): Node => {
    const t = ts[p++];
    if (!t) throw new FormulaError('#ERROR!');
    if (t.k === 'num') return { t: 'num', v: t.v };
    if (t.k === 'str') return { t: 'str', v: t.v };
    if (t.k === 'sheet') return refOrRange(ts[p++], t.v);
    if (t.k === 'op' && t.v === '(') { const x = compare(); take(')'); return x; }
    if (t.k === 'id') {
      if (peek('!')) { p++; return refOrRange(ts[p++], t.raw); }
      if (peek('(')) {
        p++;
        const args: Node[] = [];
        if (!peek(')')) {
          args.push(compare());
          while (peek(',')) { p++; args.push(compare()); }
        }
        take(')');
        return { t: 'fn', name: t.v, args };
      }
      if (t.v === 'TRUE' || t.v === 'FALSE') return { t: 'bool', v: t.v === 'TRUE' };
      return refOrRange(t);
    }
    throw new FormulaError('#ERROR!');
  };
  const postfix = (): Node => { let x = primary(); while (peek('%')) { p++; x = { t: 'pct', x }; } return x; };
  // As in Excel, −2^2 is 4: the sign binds tighter than the power.
  const unary = (): Node => {
    if (peek('-')) { p++; return { t: 'neg', x: unary() }; }
    if (peek('+')) { p++; return unary(); }
    return postfix();
  };
  const power = binary(unary, ['^']);
  const product = binary(power, ['*', '/']);
  const sum = binary(product, ['+', '-']);
  const concat = binary(sum, ['&']);
  const compare: () => Node = binary(concat, ['=', '<>', '<', '>', '<=', '>=']);
  const tree = compare();
  if (p < ts.length) throw new FormulaError('#ERROR!');
  return tree;
}

// ---- working it out

type Arg = CellValue | CellValue[][];
const isRange = (a: Arg): a is CellValue[][] => Array.isArray(a);
/** Excel shows 15 significant digits: 0.1 + 0.2 is 0.3. */
const tidy = (v: number) => (Number.isFinite(v) ? Number(v.toPrecision(15)) : v);

function num(v: Arg): number {
  if (isRange(v)) throw new FormulaError('#VALUE!');
  if (typeof v === 'number') return v;
  if (v === null || v === '') return 0;
  if (typeof v === 'boolean') return v ? 1 : 0;
  const n = Number(v.trim());
  if (v.trim() === '' || !Number.isFinite(n)) throw new FormulaError('#VALUE!');
  return n;
}
const text = (v: Arg): string => {
  if (isRange(v)) throw new FormulaError('#VALUE!');
  return v === null ? '' : typeof v === 'boolean' ? (v ? 'TRUE' : 'FALSE') : String(v);
};
function truth(v: Arg): boolean {
  if (isRange(v)) throw new FormulaError('#VALUE!');
  if (typeof v === 'boolean') return v;
  if (typeof v === 'string') { if (/^true$/i.test(v)) return true; if (/^false$/i.test(v)) return false; throw new FormulaError('#VALUE!'); }
  return num(v) !== 0;
}
/** Numbers of the arguments: every number in a range (texts, blanks and TRUE/FALSE there are skipped, as in Excel);
 * a value given directly must be a number. */
function numbers(args: Arg[]): number[] {
  const out: number[] = [];
  for (const a of args) {
    if (isRange(a)) { for (const row of a) for (const v of row) if (typeof v === 'number') out.push(v); } else out.push(num(a));
  }
  return out;
}
function compareValues(a: CellValue, b: CellValue): number {
  const rank = (v: CellValue) => (typeof v === 'number' || v === null ? 0 : typeof v === 'string' ? 1 : 2);
  if (rank(a) !== rank(b)) return rank(a) - rank(b);
  if (typeof a === 'string' && typeof b === 'string') return a.toLowerCase() < b.toLowerCase() ? -1 : a.toLowerCase() > b.toLowerCase() ? 1 : 0;
  return Number(a ?? 0) - Number(b ?? 0);
}
/** Half away from zero, at `digits` decimals; dir −1 always towards zero, +1 always away. */
function rounded(v: number, digits: number, dir: -1 | 0 | 1): number {
  const k = 10 ** Math.trunc(digits), x = tidy(Math.abs(v) * k);
  const r = dir === 0 ? Math.round(x) : dir > 0 ? Math.ceil(x - 1e-9) : Math.floor(x + 1e-9);
  return (Math.sign(v) * r) / k;
}

type Fn = (args: Arg[]) => CellValue;
const scalar = (args: Arg[], n: number, max = n) => { if (args.length < n || args.length > max) throw new FormulaError('#VALUE!'); return args; };
const FUNCTIONS: Record<string, Fn> = {
  SUM: (a) => numbers(a).reduce((s, v) => s + v, 0),
  AVERAGE: (a) => { const n = numbers(a); if (!n.length) throw new FormulaError('#DIV/0!'); return n.reduce((s, v) => s + v, 0) / n.length; },
  MIN: (a) => { const n = numbers(a); return n.length ? Math.min(...n) : 0; },
  MAX: (a) => { const n = numbers(a); return n.length ? Math.max(...n) : 0; },
  COUNT: (a) => a.reduce<number>((s, x) => s + (isRange(x) ? x.flat().filter((v) => typeof v === 'number').length : typeof x === 'number' ? 1 : 0), 0),
  COUNTA: (a) => a.reduce<number>((s, x) => s + (isRange(x) ? x.flat().filter((v) => v !== null && v !== '').length : x !== null && x !== '' ? 1 : 0), 0),
  ROUND: (a) => rounded(num(scalar(a, 2)[0]), num(a[1]), 0),
  ROUNDUP: (a) => rounded(num(scalar(a, 2)[0]), num(a[1]), 1),
  ROUNDDOWN: (a) => rounded(num(scalar(a, 2)[0]), num(a[1]), -1),
  ABS: (a) => Math.abs(num(scalar(a, 1)[0])),
  SQRT: (a) => { const v = num(scalar(a, 1)[0]); if (v < 0) throw new FormulaError('#VALUE!'); return Math.sqrt(v); },
  AND: (a) => { if (!a.length) throw new FormulaError('#VALUE!'); return a.flatMap((x) => (isRange(x) ? x.flat().filter((v) => v !== null && typeof v !== 'string') : [x])).every(truth); },
  OR: (a) => { if (!a.length) throw new FormulaError('#VALUE!'); return a.flatMap((x) => (isRange(x) ? x.flat().filter((v) => v !== null && typeof v !== 'string') : [x])).some(truth); },
  NOT: (a) => !truth(scalar(a, 1)[0]),
  VLOOKUP: (a) => {
    const [want, table, colArg, approxArg] = scalar(a, 3, 4);
    if (isRange(want) || !isRange(table)) throw new FormulaError('#VALUE!');
    const col = Math.trunc(num(colArg));
    if (col < 1) throw new FormulaError('#VALUE!');
    if (col > (table[0]?.length ?? 0)) throw new FormulaError('#REF!');
    const approx = approxArg === undefined ? true : truth(approxArg);
    let hit: CellValue[] | undefined;
    for (const row of table) {
      if (row[0] === null) continue;
      const c = compareValues(row[0], want);
      if (c === 0) { hit = row; if (!approx) break; }
      // Approximate: the last row not above the value, the first column sorted upwards.
      else if (approx && c < 0 && typeof row[0] === typeof want) hit = row;
      else if (approx && c > 0) break;
    }
    if (!hit) throw new FormulaError('#N/A');
    return hit[col - 1];
  }
};
/** A SUMIF / COUNTIF condition: a value to equal, or text starting with = <> < > <= >= ; text may use * and ?. */
function criterion(c: Arg): (v: CellValue) => boolean {
  if (isRange(c)) throw new FormulaError('#VALUE!');
  const m = typeof c === 'string' ? /^(<=|>=|<>|=|<|>)?(.*)$/.exec(c)! : undefined;
  const op = m?.[1] ?? '=', rhs = m ? m[2] : c;
  const asNum = typeof rhs === 'number' ? rhs : typeof rhs === 'string' && rhs.trim() !== '' && Number.isFinite(Number(rhs)) ? Number(rhs) : undefined;
  if (asNum !== undefined) {
    return (v) => {
      const n = typeof v === 'number' ? v : typeof v === 'string' && v.trim() !== '' && Number.isFinite(Number(v)) && (op === '=' || op === '<>') ? Number(v) : undefined;
      if (n === undefined) return op === '<>';
      return op === '=' ? n === asNum : op === '<>' ? n !== asNum : op === '<' ? n < asNum : op === '>' ? n > asNum : op === '<=' ? n <= asNum : n >= asNum;
    };
  }
  const want = text(rhs).toLowerCase();
  const like = new RegExp(`^${want.replace(/[.+^${}()|[\]\\]/g, '\\$&').replace(/\*/g, '.*').replace(/\?/g, '.')}$`);
  return (v) => {
    const t = v === null ? '' : typeof v === 'boolean' ? (v ? 'true' : 'false') : String(v).toLowerCase();
    if (op === '=') return typeof v !== 'number' && like.test(t) && (want !== '' || v === null || v === '');
    if (op === '<>') return !(typeof v !== 'number' && like.test(t));
    if (typeof v !== 'string') return false;
    return op === '<' ? t < want : op === '>' ? t > want : op === '<=' ? t <= want : t >= want;
  };
}
const table = (a: Arg): CellValue[][] => { if (!isRange(a)) throw new FormulaError('#VALUE!'); return a; };
/** A row or a column as a list. */
const line = (a: Arg): CellValue[] => { const t = table(a); if (t.length > 1 && (t[0]?.length ?? 0) > 1) throw new FormulaError('#N/A'); return t.length > 1 ? t.map((r) => r[0]) : t[0] ?? []; };
const whole = (v: Arg, least = 0): number => { const n = Math.trunc(num(v)); if (n < least) throw new FormulaError('#VALUE!'); return n; };
function lookup(want: Arg, keys: CellValue[], approx: boolean): number {
  if (isRange(want)) throw new FormulaError('#VALUE!');
  let hit = -1;
  for (let i = 0; i < keys.length; i++) {
    if (keys[i] === null) continue;
    const c = compareValues(keys[i], want);
    if (c === 0) { hit = i; if (!approx) break; } else if (approx && c < 0 && typeof keys[i] === typeof want) hit = i; else if (approx && c > 0) break;
  }
  if (hit < 0) throw new FormulaError('#N/A');
  return hit;
}
Object.assign(FUNCTIONS, {
  TRUE: (a) => { scalar(a, 0); return true; },
  FALSE: (a) => { scalar(a, 0); return false; },
  PI: (a) => { scalar(a, 0); return Math.PI; },
  INT: (a) => Math.floor(num(scalar(a, 1)[0])),
  MOD: (a) => { const n = num(scalar(a, 2)[0]), d = num(a[1]); if (d === 0) throw new FormulaError('#DIV/0!'); return tidy(n - d * Math.floor(n / d)); },
  POWER: (a) => num(scalar(a, 2)[0]) ** num(a[1]),
  CEILING: (a) => { const n = num(scalar(a, 2)[0]), k = num(a[1]); return k === 0 ? 0 : tidy(Math.ceil(tidy(n / k) - 1e-9) * k); },
  FLOOR: (a) => { const n = num(scalar(a, 2)[0]), k = num(a[1]); if (k === 0) throw new FormulaError('#DIV/0!'); return tidy(Math.floor(tidy(n / k) + 1e-9) * k); },
  SUMIF: (a) => {
    const [r, c, s] = scalar(a, 2, 3);
    const keys = table(r).flat(), vals = s === undefined ? keys : table(s).flat(), ok = criterion(c);
    return keys.reduce<number>((sum, k, i) => sum + (ok(k) && typeof vals[i] === 'number' ? (vals[i] as number) : 0), 0);
  },
  SUMIFS: (a) => {
    if (a.length < 3 || a.length % 2 === 0) throw new FormulaError('#VALUE!');
    const vals = table(a[0]).flat();
    const pairs: { keys: CellValue[]; ok: (v: CellValue) => boolean }[] = [];
    for (let i = 1; i < a.length; i += 2) {
      const keys = table(a[i]).flat();
      if (keys.length !== vals.length) throw new FormulaError('#VALUE!');
      pairs.push({ keys, ok: criterion(a[i + 1]) });
    }
    return vals.reduce<number>((sum, v, idx) => sum + (typeof v === 'number' && pairs.every((p) => p.ok(p.keys[idx])) ? v : 0), 0);
  },
  COUNTIF: (a) => { const [r, c] = scalar(a, 2); const ok = criterion(c); return table(r).flat().filter((k) => ok(k)).length; },
  COUNTIFS: (a) => {
    if (a.length < 2 || a.length % 2 !== 0) throw new FormulaError('#VALUE!');
    const pairs: { keys: CellValue[]; ok: (v: CellValue) => boolean }[] = [];
    for (let i = 0; i < a.length; i += 2) {
      const keys = table(a[i]).flat();
      if (pairs.length && keys.length !== pairs[0].keys.length) throw new FormulaError('#VALUE!');
      pairs.push({ keys, ok: criterion(a[i + 1]) });
    }
    let n = 0;
    for (let idx = 0; idx < pairs[0].keys.length; idx++) if (pairs.every((p) => p.ok(p.keys[idx]))) n++;
    return n;
  },
  AVERAGEIF: (a) => {
    const [r, c, s] = scalar(a, 2, 3);
    const keys = table(r).flat(), vals = s === undefined ? keys : table(s).flat(), ok = criterion(c);
    let sum = 0, count = 0;
    for (let i = 0; i < keys.length; i++) if (ok(keys[i]) && typeof vals[i] === 'number') { sum += vals[i] as number; count++; }
    if (!count) throw new FormulaError('#DIV/0!');
    return sum / count;
  },
  XLOOKUP: (a) => {
    const [want, keysArg, retArg, ifMissing] = scalar(a, 3, 4);
    if (isRange(want)) throw new FormulaError('#VALUE!');
    const keys = line(keysArg), ret = line(retArg);
    if (keys.length !== ret.length) throw new FormulaError('#VALUE!');
    for (let i = 0; i < keys.length; i++) if (keys[i] !== null && compareValues(keys[i], want) === 0) return ret[i];
    if (ifMissing !== undefined) { if (isRange(ifMissing)) throw new FormulaError('#VALUE!'); return ifMissing; }
    throw new FormulaError('#N/A');
  },
  SUMPRODUCT: (a) => {
    if (!a.length) throw new FormulaError('#VALUE!');
    const ts = a.map((x) => table(x).flat());
    if (ts.some((t) => t.length !== ts[0].length)) throw new FormulaError('#VALUE!');
    return ts[0].reduce<number>((sum, _, i) => sum + ts.reduce((p, t) => p * (typeof t[i] === 'number' ? (t[i] as number) : 0), 1), 0);
  },
  INDEX: (a) => {
    const [r, rowArg, colArg] = scalar(a, 2, 3);
    const t = table(r);
    let row = whole(rowArg), col = colArg === undefined ? 0 : whole(colArg);
    // One row or one column: a single number counts along it.
    if (colArg === undefined && t.length === 1) { col = row; row = 1; }
    if (row === 0 && t.length === 1) row = 1;
    if (col === 0 && (t[0]?.length ?? 0) === 1) col = 1;
    if (row < 1 || col < 1) throw new FormulaError('#VALUE!');
    if (row > t.length || col > (t[0]?.length ?? 0)) throw new FormulaError('#REF!');
    return t[row - 1][col - 1];
  },
  MATCH: (a) => {
    const [want, r, typeArg] = scalar(a, 2, 3);
    const keys = line(r), type = typeArg === undefined ? 1 : num(typeArg);
    if (type < 0) {
      // Sorted downwards: the last key not below the value.
      let hit = -1;
      for (let i = 0; i < keys.length; i++) { if (keys[i] === null) continue; if (isRange(want)) throw new FormulaError('#VALUE!'); if (compareValues(keys[i], want) >= 0) hit = i; else break; }
      if (hit < 0) throw new FormulaError('#N/A');
      return hit + 1;
    }
    return lookup(want, keys, type !== 0) + 1;
  },
  HLOOKUP: (a) => {
    const [want, r, rowArg, approxArg] = scalar(a, 3, 4);
    const t = table(r), row = whole(rowArg, 1);
    if (row > t.length) throw new FormulaError('#REF!');
    return t[row - 1][lookup(want, t[0] ?? [], approxArg === undefined ? true : truth(approxArg))];
  },
  CONCATENATE: (a) => a.map(text).join(''),
  LEN: (a) => text(scalar(a, 1)[0]).length,
  LEFT: (a) => text(scalar(a, 1, 2)[0]).slice(0, a[1] === undefined ? 1 : whole(a[1])),
  RIGHT: (a) => { const t = text(scalar(a, 1, 2)[0]), n = a[1] === undefined ? 1 : whole(a[1]); return n === 0 ? '' : t.slice(-n); },
  MID: (a) => { const t = text(scalar(a, 3)[0]), from = whole(a[1], 1); return t.slice(from - 1, from - 1 + whole(a[2])); },
  UPPER: (a) => text(scalar(a, 1)[0]).toUpperCase(),
  LOWER: (a) => text(scalar(a, 1)[0]).toLowerCase(),
  TRIM: (a) => text(scalar(a, 1)[0]).trim().replace(/ +/g, ' '),
  SUBSTITUTE: (a) => {
    const [srcArg, oldArg, newArg, instArg] = scalar(a, 3, 4);
    const src = text(srcArg), oldT = text(oldArg), newT = text(newArg);
    if (oldT === '') return src;
    if (instArg === undefined) return src.split(oldT).join(newT);
    const inst = whole(instArg, 1);
    let at = -1, n = 0;
    while (n < inst) { at = src.indexOf(oldT, at + 1); if (at < 0) return src; n++; }
    return src.slice(0, at) + newT + src.slice(at + oldT.length);
  },
  ISBLANK: (a) => { const v = scalar(a, 1)[0]; return !isRange(v) && v === null; },
  ISNUMBER: (a) => typeof scalar(a, 1)[0] === 'number',
  ISTEXT: (a) => typeof scalar(a, 1)[0] === 'string'
} satisfies Record<string, Fn>);
// The electrical and ELV functions (sheetElectrical.ts, sheetElv.ts): numbers in (texts where a function takes a word);
// NaN out is #VALUE!, nothing out (no size or rating fits) is #N/A.
const OWN_FUNCTIONS: Record<string, SheetFunction> = { ...ELECTRICAL_FUNCTIONS, ...ELV_FUNCTIONS };
for (const [name, f] of Object.entries(OWN_FUNCTIONS)) {
  FUNCTIONS[name] = (a) => {
    scalar(a, f.min, f.max);
    const out = f.words ? f.fn(a.map((x, i) => (f.words.includes(i) ? text(x) : num(x)))) : f.fn(a.map(num));
    if (out === undefined) throw new FormulaError('#N/A');
    if (!Number.isFinite(out)) throw new FormulaError('#VALUE!');
    return out;
  };
}
/** The app's own functions, which Excel does not have (a saved .xlsx gets their values: sheetXlsx.ts). */
export const APP_FUNCTIONS: string[] = Object.keys(OWN_FUNCTIONS).sort();
/** The functions a sheet formula can use (IF, IFS, IFERROR, IFNA, ISERROR, ISNA are worked out apart). */
export const SHEET_FUNCTIONS: string[] = [...Object.keys(FUNCTIONS), 'IF', 'IFS', 'IFERROR', 'IFNA', 'ISERROR', 'ISNA'].sort();

/** Every function a formula calls, upper case — to tell an engineer which of a file's formulas the sheet cannot work out. */
export function formulaFunctions(formula: string): string[] {
  try {
    const out = new Set<string>();
    const walk = (n: Node): void => {
      if (n.t === 'fn') { out.add(n.name); n.args.forEach(walk); } else if (n.t === 'op') { walk(n.l); walk(n.r); } else if (n.t === 'neg' || n.t === 'pct') walk(n.x);
    };
    walk(parse(formula.replace(/^=/, '')));
    return [...out];
  } catch { return []; }
}

const isFormula = (v: unknown): v is string => typeof v === 'string' && v.startsWith('=') && v.length > 1;
/** What a typed cell holds when it is not a formula: a number when it reads as one, else the text. */
function literal(v: string | number | boolean | null | undefined): CellValue {
  if (v === undefined || v === null || v === '') return null;
  if (typeof v !== 'string') return v;
  // As in Excel, a leading apostrophe makes the rest text ("'010" stays 010).
  if (v.startsWith("'")) return v.slice(1);
  const t = v.trim();
  if (/^(true|false)$/i.test(t)) return t.toLowerCase() === 'true';
  if (t !== '' && Number.isFinite(Number(t)) && /^[-+]?(\d+\.?\d*|\.\d+)([eE][-+]?\d+)?$/.test(t)) return Number(t);
  return v;
}

/** Every cell's value. `cached`: last values from the file a sheet was opened from, used for a formula the
 * evaluator cannot work out (a function it does not have), which is then marked `unsupported`. `others`: other
 * sheets in the same workbook, keyed by sheet name, so cross-sheet references (`Sheet2!A1`, `'MDB-1'!B4:B12`)
 * evaluate live. */
export function evaluateSheet(
  cells: SheetCells,
  cached: Record<string, CellValue> = {},
  others?: Record<string, SheetLookup>,
  selfName?: string
): Record<string, CellResult> {
  const norm = (c: SheetCells) => {
    const m = new Map<string, string | number | boolean | null | undefined>();
    for (const [k, v] of Object.entries(c)) m.set(k.toUpperCase().replace(/\$/g, ''), v);
    return m;
  };
  const selfKey = selfName ? selfName.toLowerCase() : '';
  const books = new Map<string, { input: Map<string, string | number | boolean | null | undefined>; cached: Record<string, CellValue> }>();
  if (others) for (const [name, s] of Object.entries(others)) books.set(name.toLowerCase(), { input: norm(s.cells), cached: s.cached ?? {} });
  const selfInput = norm(cells);
  books.set(selfKey, { input: selfInput, cached });
  const done = new Map<string, CellResult>();
  const busy = new Set<string>();

  const targetKey = (sheet: string | undefined, curKey: string): string => {
    if (!sheet) return curKey;
    const k = sheet.toLowerCase();
    if (k === selfKey && selfKey !== '') return selfKey;
    if (books.has(k)) return k;
    throw new FormulaError(others ? '#REF!' : '#NAME?');
  };
  const valueOf = (sheetKey: string, name: string): CellValue => {
    const r = cell(sheetKey, name);
    if (r.error) throw new FormulaError(r.error);
    return r.value;
  };
  const range = (sheetKey: string, a: string, b: string): CellValue[][] => {
    const p = cellAt(a)!, q = cellAt(b)!;
    const [c0, c1] = [Math.min(p.col, q.col), Math.max(p.col, q.col)], [r0, r1] = [Math.min(p.row, q.row), Math.max(p.row, q.row)];
    if ((c1 - c0 + 1) * (r1 - r0 + 1) > 200000) throw new FormulaError('#REF!');
    const out: CellValue[][] = [];
    for (let r = r0; r <= r1; r++) { const row: CellValue[] = []; for (let c = c0; c <= c1; c++) row.push(valueOf(sheetKey, cellName(c, r))); out.push(row); }
    return out;
  };
  const ev = (n: Node, curKey: string): Arg => {
    switch (n.t) {
      case 'num': case 'str': case 'bool': return n.v;
      case 'ref': return valueOf(targetKey(n.sheet, curKey), n.name);
      case 'range': return range(targetKey(n.sheet, curKey), n.a, n.b);
      case 'neg': return -num(ev(n.x, curKey));
      case 'pct': return num(ev(n.x, curKey)) / 100;
      case 'fn': {
        if (n.name === 'IFERROR') {
          if (n.args.length !== 2) throw new FormulaError('#VALUE!');
          let out: Arg;
          try { out = ev(n.args[0], curKey); } catch (e) { if (!(e instanceof FormulaError) || e.code === '#CYCLE!') throw e; out = ev(n.args[1], curKey); }
          if (isRange(out)) throw new FormulaError('#VALUE!');
          return out;
        }
        if (n.name === 'IFNA') {
          if (n.args.length !== 2) throw new FormulaError('#VALUE!');
          let out: Arg;
          try { out = ev(n.args[0], curKey); } catch (e) { if (!(e instanceof FormulaError) || e.code !== '#N/A') throw e; out = ev(n.args[1], curKey); }
          if (isRange(out)) throw new FormulaError('#VALUE!');
          return out;
        }
        if (n.name === 'ISERROR' || n.name === 'ISNA') {
          if (n.args.length !== 1) throw new FormulaError('#VALUE!');
          try { ev(n.args[0], curKey); return false; } catch (e) {
            if (!(e instanceof FormulaError) || e.code === '#CYCLE!') throw e;
            return n.name === 'ISERROR' ? true : e.code === '#N/A';
          }
        }
        if (n.name === 'IF') {
          if (n.args.length < 2 || n.args.length > 3) throw new FormulaError('#VALUE!');
          const out = truth(ev(n.args[0], curKey)) ? ev(n.args[1], curKey) : n.args[2] ? ev(n.args[2], curKey) : false;
          if (isRange(out)) throw new FormulaError('#VALUE!');
          return out;
        }
        if (n.name === 'IFS') {
          if (n.args.length < 2 || n.args.length % 2 !== 0) throw new FormulaError('#VALUE!');
          for (let i = 0; i < n.args.length; i += 2) {
            if (truth(ev(n.args[i], curKey))) {
              const out = ev(n.args[i + 1], curKey);
              if (isRange(out)) throw new FormulaError('#VALUE!');
              return out;
            }
          }
          throw new FormulaError('#N/A');
        }
        const f = FUNCTIONS[n.name];
        if (!f) throw new FormulaError('#NAME?');
        return f(n.args.map((a) => ev(a, curKey)));
      }
      case 'op': {
        const l = ev(n.l, curKey), r = ev(n.r, curKey);
        if (isRange(l) || isRange(r)) throw new FormulaError('#VALUE!');
        switch (n.op) {
          case '+': return num(l) + num(r);
          case '-': return num(l) - num(r);
          case '*': return num(l) * num(r);
          case '/': { const d = num(r); if (d === 0) throw new FormulaError('#DIV/0!'); return num(l) / d; }
          case '^': return num(l) ** num(r);
          case '&': return text(l) + text(r);
          case '=': return compareValues(l, r) === 0;
          case '<>': return compareValues(l, r) !== 0;
          case '<': return compareValues(l, r) < 0;
          case '>': return compareValues(l, r) > 0;
          case '<=': return compareValues(l, r) <= 0;
          default: return compareValues(l, r) >= 0;
        }
      }
    }
  };
  function cell(sheetKey: string, name: string): CellResult {
    const id = `${sheetKey}!${name}`;
    const got = done.get(id);
    if (got) return got;
    const book = books.get(sheetKey);
    const raw = book?.input.get(name);
    let out: CellResult;
    if (!isFormula(raw)) out = { value: literal(raw) };
    else if (busy.has(id)) return { value: null, error: '#CYCLE!' };
    else {
      busy.add(id);
      try {
        if (raw.includes('#REF!')) throw new FormulaError('#REF!');
        const v = ev(parse(raw.slice(1)), sheetKey);
        if (isRange(v)) throw new FormulaError('#VALUE!');
        if (typeof v === 'number' && !Number.isFinite(v)) throw new FormulaError('#VALUE!');
        out = { value: typeof v === 'number' ? tidy(v) : v };
      } catch (e) {
        const error: SheetError = e instanceof FormulaError ? e.code : '#ERROR!';
        const unknown = error === '#NAME?' && formulaFunctions(raw).some((f) => !SHEET_FUNCTIONS.includes(f));
        // A formula the evaluator cannot read or has no function for keeps the file's last value, when there is one.
        const beyond = unknown || error === '#ERROR!' || error === '#NAME?';
        const sheetCached = book?.cached ?? {};
        out = beyond && name in sheetCached ? { value: sheetCached[name], unsupported: true } : { value: null, error, ...(unknown ? { unsupported: true } : {}) };
      }
      busy.delete(id);
    }
    done.set(id, out);
    return out;
  }
  const result: Record<string, CellResult> = {};
  for (const k of selfInput.keys()) result[k] = cell(selfKey, k);
  return result;
}

/** A formula moved by rows and columns, as fill down and paste do: A1 follows, $A$1 stays, $A1 and A$1 follow one
 * way. A reference pushed off the sheet becomes #REF!. Text in quotes and sheet names are left alone. */
export function shiftFormula(formula: string, dRow: number, dCol: number): string {
  if (!isFormula(formula)) return formula;
  return formula.replace(/"(?:[^"]|"")*"|'(?:[^']|'')*'!|(\$?)([A-Za-z]{1,3})(\$?)([1-9][0-9]{0,6})(?![A-Za-z0-9_(.!])/g, (m, ac: string | undefined, col: string | undefined, ar: string, row: string, at: number) => {
    if (col === undefined) return m;
    // Part of a longer name (a function such as LOG10, or a name): not a cell.
    if (at > 0 && /[A-Za-z0-9_.]/.test(formula[at - 1])) return m;
    const c = ac ? colIndex(col.toUpperCase()) : colIndex(col.toUpperCase()) + dCol, r = ar ? Number(row) : Number(row) + dRow;
    return c < 1 || r < 1 ? '#REF!' : `${ac ?? ''}${colName(c)}${ar}${r}`;
  });
}

/** Format a sheet name for use before "!" in a formula (quoted when it has spaces/symbols or looks like a cell name). */
export function formatSheetPrefix(name: string): string {
  const simple = /^[A-Za-z_][A-Za-z0-9_.]*$/.test(name) && !REF.test(name.toUpperCase());
  return simple ? `${name}!` : `'${name.replace(/'/g, "''")}'!`;
}

/** Updates cross-sheet references in a formula when a sheet is renamed from `oldName` to `newName`. */
export function renameSheetInFormula(formula: string, oldName: string, newName: string): string {
  if (!isFormula(formula) || oldName.toLowerCase() === newName.toLowerCase()) return formula;
  const target = oldName.toLowerCase(), next = formatSheetPrefix(newName);
  return formula.replace(/"(?:[^"]|"")*"|'((?:[^']|'')*)'!|([A-Za-z_][A-Za-z0-9_.]*)!/g, (m, q: string | undefined, bare: string | undefined, at: number) => {
    if (q !== undefined) return q.replace(/''/g, "'").toLowerCase() === target ? next : m;
    if (bare !== undefined) {
      if (at > 0 && /[A-Za-z0-9_.]/.test(formula[at - 1])) return m;
      return bare.toLowerCase() === target ? next : m;
    }
    return m;
  });
}
