import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { buildLeakChecker } from './generate';
import { generateChange, validRows, writeChange, type ChangeRow } from './generate-change';
import { CHANGE_TEST_TEMPLATES } from './templates-change-test';
import { CHANGE_TRAIN_TEMPLATES } from './templates-change-train';
import { combinations, renderText, seeded, tokensIn } from './change-types';
import { canonicalReadingEqual, classOf, NEW_CLASSES } from './validate';
import { readCommandAll } from './reading';

const HERE = dirname(fileURLToPath(import.meta.url));
const disk = (f: string): string => {
  try {
    return readFileSync(join(HERE, f), 'utf8');
  } catch {
    return '';
  }
};
const toJsonl = (rows: readonly unknown[]): string => rows.map((r) => JSON.stringify(r)).join('\n') + (rows.length ? '\n' : '');

describe('create and change command datasets', () => {
  const bundle = process.env.WRITE === '1' ? writeChange(HERE) : generateChange(HERE);

  it('regenerates byte-identically (WRITE=1 rewrites the files)', () => {
    expect(disk('train-change.jsonl')).toBe(toJsonl(bundle.train));
    expect(disk('valid-change.jsonl')).toBe(toJsonl(bundle.valid));
    expect(disk('train-change-r9.jsonl')).toBe(toJsonl(bundle.r9));
    expect(disk('train-change-r10.jsonl')).toBe(toJsonl(bundle.r10));
    expect(disk('testset-change.jsonl')).toBe(toJsonl(bundle.test));
    expect(disk('fresh5.jsonl')).toBe(toJsonl(bundle.fresh5));
    expect(disk('train-design.jsonl')).toBe(toJsonl(bundle.designTrain));
    expect(disk('testset-design.jsonl')).toBe(toJsonl(bundle.designTest));
    expect(disk('relabel-legacy.jsonl')).toBe(toJsonl(bundle.relabel));
  });

  it('has no unfilled placeholders', () => {
    for (const r of [...bundle.designTrain, ...bundle.designTest, ...bundle.r10]) expect(r.text, r.text).not.toMatch(/[{}]/);
  });

  it('has only valid readings', () => {
    for (const rows of [bundle.train, bundle.r9, bundle.r10, bundle.valid, bundle.test, bundle.fresh5, bundle.designTrain, bundle.designTest]) expect(validRows(rows)).toEqual([]);
  });

  it('keeps the held-out sets apart from the training data', () => {
    const leaks = buildLeakChecker([...bundle.test, ...bundle.fresh5, ...bundle.designTest].map((r) => r.text));
    for (const r of [...bundle.train, ...bundle.r9, ...bundle.r10, ...bundle.valid, ...bundle.designTrain]) expect(leaks(r.text), r.text).toBe(false);
    const trainLeaks = buildLeakChecker([...bundle.train, ...bundle.valid].map((r) => r.text));
    for (const r of bundle.fresh5) expect(trainLeaks(r.text), r.text).toBe(false);
    for (const r of bundle.fresh5) {
      expect(bundle.test.some((t) => t.text === r.text), r.text).toBe(false);
    }
  });

  it('shares no template text or token pool between the training and test templates', () => {
    const trainTexts = new Set(CHANGE_TRAIN_TEMPLATES.map((t) => t.text.toLowerCase()));
    for (const t of CHANGE_TEST_TEMPLATES) expect(trainTexts.has(t.text.toLowerCase()), t.text).toBe(false);
    const pool = (ts: typeof CHANGE_TRAIN_TEMPLATES): Set<string> =>
      new Set(ts.flatMap((t) => Object.entries(t.slots).filter(([k]) => k !== 'COUNT' && k !== 'LEVEL').flatMap(([, vs]) => vs.map((v) => `${t.cls}:${v}`))));
    const trainPool = pool(CHANGE_TRAIN_TEMPLATES);
    for (const v of pool(CHANGE_TEST_TEMPLATES)) expect(trainPool.has(v), v).toBe(false);
  });

  it('labels every sentence that is not loose exactly as the app reader reads it', () => {
    for (const templates of [CHANGE_TRAIN_TEMPLATES, CHANGE_TEST_TEMPLATES]) {
      for (const t of templates) {
        if (t.loose) continue;
        for (const values of combinations(t.text, t.slots, t.take ?? 6, seeded(1))) {
          const text = renderText(t.text, values);
          const got = readCommandAll(text);
          expect(got.type, text).toBe('setup');
          expect(classOf(got), text).toBe(t.cls);
        }
      }
    }
  });

  it('uses only known tokens and covers every new class in every set', () => {
    for (const t of [...CHANGE_TRAIN_TEMPLATES, ...CHANGE_TEST_TEMPLATES]) {
      for (const n of tokensIn(t.text)) expect(Object.keys(t.slots), t.text).toContain(n);
    }
    const count = (rows: readonly ChangeRow[], cls: string): number => rows.filter((r) => classOf(r.expected) === cls).length;
    for (const cls of NEW_CLASSES) {
      expect(count(bundle.train, cls), `train ${cls}`).toBeGreaterThan(0);
      expect(count(bundle.test, cls), `test ${cls}`).toBeGreaterThan(0);
      expect(count(bundle.fresh5, cls), `fresh5 ${cls}`).toBeGreaterThan(0);
    }
  });

  it('refuses every sentence labelled as a refusal', () => {
    for (const rows of [bundle.train, bundle.r9, bundle.r10, bundle.valid, bundle.test, bundle.fresh5, bundle.designTrain, bundle.designTest]) {
      for (const r of rows) {
        if (r.expected.type !== 'refused') continue;
        expect(canonicalReadingEqual(readCommandAll(r.text), r.expected), r.text).toBe(true);
      }
    }
  });
});
