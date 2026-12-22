import type { Reading } from '../../src/assistant/reader';
import { parseLevel } from '../../src/assistant/terms';
import { normalise } from './normalise';
import type { NewClassName } from './validate';

/**
 * Shared types and helpers for the create / change command data (plan step 4).
 *
 * A template is a sentence with {TOKENS}. Each token has a pool of values; the generator picks combinations with a
 * fixed seed, so the files are byte-identical on every run. The expected reading is built from the token values, never
 * written by hand, so a sentence and its label cannot drift apart.
 *
 * Tokens per class (a token may carry suffixes, see `render`):
 *   setup.addCircuits    PANEL, COUNT            + `spare: true` when the sentence adds spare ways
 *   setup.copyBoard      FROM, TO
 *   setup.addBoard       NAME, UNDER
 *   setup.issueRevision  DESC
 *   setup.deleteBoard    PANEL
 *   setup.deleteCircuit  CIRCUIT
 *   setup.moveBoard      PANEL, TO
 *   setup.renameBuilding FROM, TO
 *   setup.renameLevel    BUILDING, LEVEL, TO
 * Pool values: board tags in canonical form (DB-12, SMDB-02), COUNT as digits or words (3, three), LEVEL as a level
 * code (GF, 1F, B1, RF), BUILDING as typed ("Tower A"), circuit ids as the app writes them (DB-12-C3).
 */
export type SlotPools = Readonly<Record<string, readonly string[]>>;

export interface ChangeTemplate {
  cls: NewClassName;
  text: string;
  slots: SlotPools;
  /** addCircuits only: the sentence adds spare ways, not circuits. */
  spare?: boolean;
  /** Loose wording: the app's fixed-sentence reader may not read it; the label comes from the tokens. A template
   * that is not loose must read exactly as labelled by the app's reader (checked by the tests). */
  loose?: boolean;
  /** How many sentences to draw from this template (default 6). */
  take?: number;
}

/** A sentence the Assistant must refuse (several boards at once, a rating or size, an action it does not do). */
export interface ChangeRefusal {
  text: string;
  slots: SlotPools;
  take?: number;
}

/** One fixed sentence with its tokens already filled (used by the unseen set). */
export interface ChangeSentence {
  text: string;
  cls: NewClassName;
  values: Readonly<Record<string, string>>;
  spare?: boolean;
  loose?: boolean;
}
export interface ChangeRefusedSentence {
  text: string;
}

const COUNT_WORDS: Record<string, number> = {
  one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10, eleven: 11, twelve: 12,
};
const LEVEL_WORDS: Record<string, string> = {
  GF: 'ground', '1F': 'first', '2F': 'second', '3F': 'third', '4F': 'fourth', RF: 'roof', B1: 'basement', B2: 'second basement',
};

/** Render one {TOKEN} with optional suffixes: `.sp` (DB-12 -> DB 12), `.lc` (lower case), `.w` (level code -> word). */
export function renderToken(value: string, suffixes: readonly string[]): string {
  let out = value;
  for (const s of suffixes) {
    if (s === 'sp') out = out.replace(/-/g, ' ');
    else if (s === 'lc') out = out.toLowerCase();
    else if (s === 'w') {
      const w = LEVEL_WORDS[out.toUpperCase()];
      if (!w) throw new Error(`no level word for ${out}`);
      out = w;
    } else throw new Error(`unknown token suffix .${s}`);
  }
  return out;
}

export function renderText(text: string, values: Readonly<Record<string, string>>): string {
  return text.replace(/\{([A-Z]+)((?:\.[a-z]+)*)\}/g, (_m, name: string, suf: string) => {
    const v = values[name];
    if (v === undefined) throw new Error(`token {${name}} has no value in "${text}"`);
    return renderToken(v, suf ? suf.slice(1).split('.') : []);
  });
}

export function tokensIn(text: string): string[] {
  return [...text.matchAll(/\{([A-Z]+)(?:\.[a-z]+)*\}/g)].map((m) => m[1]);
}

/** The reading the app's reader makes when the sentence is read correctly. */
export function buildExpected(
  cls: NewClassName,
  values: Readonly<Record<string, string>>,
  spare = false,
): Reading {
  const need = (k: string): string => {
    const v = values[k];
    if (v === undefined || v === '') throw new Error(`missing value ${k} for ${cls}`);
    return v;
  };
  const setup = (command: Extract<Reading, { type: 'setup' }>['command']): Reading => ({ v: 1, type: 'setup', command });
  switch (cls) {
    case 'setup.addCircuits': {
      const raw = need('COUNT');
      const count = /^\d+$/.test(raw) ? Number(raw) : COUNT_WORDS[raw.toLowerCase()];
      if (!count || count < 1 || count > 24) throw new Error(`bad count ${raw}`);
      return setup({ kind: 'addCircuits', panel: need('PANEL'), count, spare });
    }
    case 'setup.copyBoard':
      return setup({ kind: 'copyBoard', from: need('FROM'), to: need('TO') });
    case 'setup.addBoard':
      return setup({ kind: 'addBoard', name: need('NAME'), under: need('UNDER') });
    case 'setup.issueRevision':
      return setup({ kind: 'issueRevision', description: need('DESC') });
    case 'setup.deleteBoard':
      return setup({ kind: 'deleteBoard', panel: need('PANEL') });
    case 'setup.deleteCircuit':
      return setup({ kind: 'deleteCircuit', circuit: need('CIRCUIT') });
    case 'setup.moveBoard':
      return setup({ kind: 'moveBoard', panel: need('PANEL'), to: need('TO') });
    case 'setup.renameBuilding':
      return setup({ kind: 'renameBuilding', from: need('FROM'), to: need('TO') });
    case 'setup.renameLevel': {
      const level = parseLevel(need('LEVEL'));
      if (!level) throw new Error(`bad level ${values.LEVEL}`);
      return setup({ kind: 'renameLevel', building: need('BUILDING'), level, to: need('TO') });
    }
    default: {
      const _exhaustive: never = cls;
      return _exhaustive;
    }
  }
}

/** Deterministic generator (mulberry32) so datasets regenerate byte-identically. */
export function seeded(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Up to `take` distinct value combinations of a template, in a seeded order. Tokens that are not in the text are
 * left out of the combinations (they would only make duplicates). Combinations with an equal value in two tokens
 * of the same sentence (copy DB-12 as DB-12) are skipped. */
export function combinations(
  text: string,
  slots: SlotPools,
  take: number,
  rng: () => number,
): Record<string, string>[] {
  const names = [...new Set(tokensIn(text))];
  for (const n of names) if (!slots[n] || slots[n].length === 0) throw new Error(`no pool for {${n}} in "${text}"`);
  let combos: Record<string, string>[] = [{}];
  for (const n of names) {
    const next: Record<string, string>[] = [];
    for (const c of combos) for (const v of slots[n]) next.push({ ...c, [n]: v });
    combos = next;
    if (combos.length > 4000) combos = shuffle(combos, rng).slice(0, 4000);
  }
  combos = combos.filter((c) => new Set(Object.values(c)).size === Object.values(c).length);
  return shuffle(combos, rng).slice(0, take);
}

export function shuffle<T>(items: readonly T[], rng: () => number): T[] {
  const a = [...items];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

export { normalise };

/** A template for wording that maps onto an EXISTING command or question (round 10, "design wording"). The label is
 * written as a Reading with {TOKEN} placeholders: a string that is exactly "{NAME}" becomes the token value, "{N:int}"
 * becomes a number, other strings are rendered like the sentence. `refuse` is shorthand for a refusal with the app's
 * own message. The Assistant never chooses a rating, cable size, breaker or load: such requests are `refuse`. */
export interface DesignTemplate {
  text: string;
  slots: SlotPools;
  expect: { raw: unknown } | { refuse: 'engineering-value' | 'edit' | 'too-many' | 'not-supported' };
  take?: number;
}

export function substitute(node: unknown, values: Readonly<Record<string, string>>): unknown {
  if (typeof node === 'string') {
    const m = /^\{([A-Z]+)(:int)?\}$/.exec(node);
    if (m) {
      const v = values[m[1]];
      if (v === undefined) throw new Error(`token {${m[1]}} has no value`);
      return m[2] ? Number(v) : v;
    }
    return renderText(node, values);
  }
  if (Array.isArray(node)) return node.map((n) => substitute(n, values));
  if (node && typeof node === 'object') {
    return Object.fromEntries(Object.entries(node).map(([k, v]) => [k, substitute(v, values)]));
  }
  return node;
}
