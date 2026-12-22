import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import type { Reading } from '../../src/assistant/reader';
import {
  buildExpected,
  combinations,
  substitute,
  type DesignTemplate,
  renderText,
  seeded,
  type ChangeRefusal,
  type ChangeTemplate,
} from './change-types';
import { FRESH5_REFUSED, FRESH5_SENTENCES } from './fresh5-sentences';
import { buildLeakChecker } from './generate';
import { normalise } from './normalise';
import { readCommandAll } from './reading';
import { CHANGE_TEST_REFUSALS, CHANGE_TEST_TEMPLATES } from './templates-change-test';
import { CHANGE_TRAIN_REFUSALS, CHANGE_TRAIN_REFUSALS_MORE, CHANGE_TRAIN_REFUSALS_R10, CHANGE_TRAIN_REFUSALS_R9, CHANGE_TRAIN_TEMPLATES, CHANGE_TRAIN_TEMPLATES_R10, CHANGE_TRAIN_TEMPLATES_R9 } from './templates-change-train';
import { classOf, validateReading } from './validate';
import { DESIGN_TEST_TEMPLATES } from './templates-design-test';
import { DESIGN_TRAIN_TEMPLATES } from './templates-design-train';

/**
 * Datasets for the create and change commands (plan step 4), kept apart from the 15-class datasets so those stay
 * byte-identical:
 *   train-change.jsonl / valid-change.jsonl  from templates-change-train.ts
 *   testset-change.jsonl                     from templates-change-test.ts (disjoint templates, pools and sentences)
 *   fresh5.jsonl                             from fresh5-sentences.ts (unseen set, kept out of all fixes)
 *   relabel-legacy.jsonl                     old lines whose reading changed now that the reader knows the new commands
 * Every label of a sentence that is not loose, and every refusal, comes from the app's own reader.
 */
export interface ChangeRow {
  text: string;
  expected: Reading;
}

const LEGACY_FILES = ['train.jsonl', 'valid.jsonl', 'testset.jsonl', 'fresh.jsonl', 'fresh2.jsonl', 'fresh3.jsonl', 'fresh4.jsonl'] as const;

function fromTemplates(
  templates: readonly ChangeTemplate[],
  refusals: readonly ChangeRefusal[],
  seed: number,
): ChangeRow[] {
  const rng = seeded(seed);
  const rows: ChangeRow[] = [];
  const seen = new Set<string>();
  const add = (row: ChangeRow): void => {
    const n = normalise(row.text);
    if (seen.has(n)) return;
    seen.add(n);
    rows.push(row);
  };
  for (const t of templates) {
    for (const values of combinations(t.text, t.slots, t.take ?? 6, rng)) {
      const text = renderText(t.text, values);
      add({ text, expected: buildExpected(t.cls, values, t.spare === true) });
    }
  }
  for (const r of refusals) {
    for (const values of combinations(r.text, r.slots, r.take ?? 4, rng)) {
      const text = renderText(r.text, values);
      // A refusal template only counts where the reader really refuses; looser sentences it asks about stay out.
      const got = readCommandAll(text);
      if (got.type === 'refused') add({ text, expected: got });
    }
  }
  return rows;
}

/** The app's own refusal messages, taken from the reader so they cannot drift. */
function refusalFor(kind: 'engineering-value' | 'edit' | 'too-many' | 'not-supported'): Reading {
  const probe = {
    'engineering-value': 'select cable size for DB-45',
    edit: 'delete DB-1 and DB-2',
    'too-many': 'add 150 DBs',
    'not-supported': 'print DB-91',
  }[kind];
  const r = readCommandAll(probe);
  if (r.type !== 'refused' || r.reason !== kind) throw new Error(`probe for ${kind} is not refused as ${kind}`);
  return r;
}

export function fromDesign(templates: readonly DesignTemplate[], seed: number): ChangeRow[] {
  const rng = seeded(seed);
  const rows: ChangeRow[] = [];
  const seen = new Set<string>();
  for (const t of templates) {
    for (const values of combinations(t.text, t.slots, t.take ?? 6, rng)) {
      const text = renderText(t.text, values);
      if (/[{}]/.test(text)) continue; // a placeholder that was not a known token (for example one with a digit)
      const n = normalise(text);
      if (seen.has(n)) continue;
      seen.add(n);
      const expected = 'refuse' in t.expect ? refusalFor(t.expect.refuse) : (substitute(t.expect.raw, values) as Reading);
      rows.push({ text, expected });
    }
  }
  return rows;
}

function fromSentences(): ChangeRow[] {
  const rows: ChangeRow[] = [];
  const seen = new Set<string>();
  for (const s of FRESH5_SENTENCES) {
    const n = normalise(s.text);
    if (seen.has(n)) continue;
    seen.add(n);
    rows.push({ text: s.text, expected: buildExpected(s.cls, s.values, s.spare === true) });
  }
  for (const s of FRESH5_REFUSED) {
    const n = normalise(s.text);
    if (seen.has(n)) continue;
    seen.add(n);
    rows.push({ text: s.text, expected: readCommandAll(s.text) });
  }
  return rows;
}

function readJsonl(dir: string, file: string): ChangeRow[] {
  return readFileSync(join(dir, file), 'utf8').trimEnd().split('\n').filter(Boolean).map((l) => JSON.parse(l) as ChangeRow);
}

export interface ChangeBundle {
  train: ChangeRow[];
  r9: ChangeRow[];
  r10: ChangeRow[];
  valid: ChangeRow[];
  test: ChangeRow[];
  fresh5: ChangeRow[];
  designTrain: ChangeRow[];
  designTest: ChangeRow[];
  relabel: Array<{ file: string; text: string; was: string; expected: Reading }>;
}

export function generateChange(dir: string): ChangeBundle {
  const test = fromTemplates(CHANGE_TEST_TEMPLATES, CHANGE_TEST_REFUSALS, 5001);
  const fresh5 = fromSentences();
  const designTest = fromDesign(DESIGN_TEST_TEMPLATES, 6001);
  const heldOut = [...test, ...fresh5, ...designTest].map((r) => r.text);
  const leaks = buildLeakChecker(heldOut);
  const all = fromTemplates(CHANGE_TRAIN_TEMPLATES, [...CHANGE_TRAIN_REFUSALS, ...CHANGE_TRAIN_REFUSALS_MORE], 4001).filter((r) => !leaks(r.text));
  // Every tenth training line is held out for validation (the mlx trainer reports loss on it).
  const train = all.filter((_r, i) => i % 10 !== 9);
  const valid = all.filter((_r, i) => i % 10 === 9);

  const relabel: ChangeBundle['relabel'] = [];
  for (const file of LEGACY_FILES) {
    for (const row of readJsonl(dir, file)) {
      const now = readCommandAll(row.text);
      const wasCls = classOf(row.expected);
      const nowCls = classOf(now);
      if (wasCls !== nowCls && now.type === 'setup') relabel.push({ file, text: row.text, was: wasCls, expected: now });
    }
  }
  const r9 = fromTemplates(CHANGE_TRAIN_TEMPLATES_R9, CHANGE_TRAIN_REFUSALS_R9, 4009).filter((r) => !leaks(r.text));
  const r10 = fromTemplates(CHANGE_TRAIN_TEMPLATES_R10, CHANGE_TRAIN_REFUSALS_R10, 4010).filter((r) => !leaks(r.text));
  const designTrain = fromDesign(DESIGN_TRAIN_TEMPLATES, 6009).filter((r) => !leaks(r.text));
  return { train, r9, r10, valid, test, fresh5, designTrain, designTest, relabel };
}

const toJsonl = (rows: readonly unknown[]): string => rows.map((r) => JSON.stringify(r)).join('\n') + (rows.length ? '\n' : '');

export function writeChange(dir: string): ChangeBundle {
  const b = generateChange(dir);
  writeFileSync(join(dir, 'train-change.jsonl'), toJsonl(b.train));
  writeFileSync(join(dir, 'valid-change.jsonl'), toJsonl(b.valid));
  writeFileSync(join(dir, 'train-change-r9.jsonl'), toJsonl(b.r9));
  writeFileSync(join(dir, 'train-change-r10.jsonl'), toJsonl(b.r10));
  writeFileSync(join(dir, 'testset-change.jsonl'), toJsonl(b.test));
  writeFileSync(join(dir, 'fresh5.jsonl'), toJsonl(b.fresh5));
  writeFileSync(join(dir, 'train-design.jsonl'), toJsonl(b.designTrain));
  writeFileSync(join(dir, 'testset-design.jsonl'), toJsonl(b.designTest));
  writeFileSync(join(dir, 'relabel-legacy.jsonl'), toJsonl(b.relabel));
  return b;
}

export function validRows(rows: readonly ChangeRow[]): string[] {
  const bad: string[] = [];
  for (const r of rows) {
    const v = validateReading(r.expected);
    if (!v.ok) bad.push(`${r.text}: ${JSON.stringify(v)}`);
  }
  return bad;
}
