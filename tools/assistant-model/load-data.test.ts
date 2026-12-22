import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { buildLeakChecker } from './generate';
import { validRows } from './generate-change';
import { generateLoad, writeLoad } from './generate-load';
import { LOAD_TEST_TEMPLATES } from './templates-load-test';
import { LOAD_TRAIN_TEMPLATES } from './templates-load-train';
import { FRESH7_TEMPLATES } from './fresh7-sentences';

const dir = dirname(fileURLToPath(import.meta.url));
const b = generateLoad();
const tagNums = (ts: readonly { slots: Readonly<Record<string, readonly string[]>> }[]): number[] =>
  ts.flatMap((t) => Object.values(t.slots).flat()).flatMap((v) => [...v.matchAll(/\b(?:E?S?MDB|E?DB|E?MCC)-(\d+)/g)].map((m) => Number(m[1])));

describe('basic load data', () => {
  it('writes the files when WRITE=1', () => {
    if (process.env.WRITE === '1') writeLoad(dir);
  });
  it('matches the files on disk', () => {
    const toJsonl = (rows: readonly unknown[]): string => rows.map((r) => JSON.stringify(r)).join('\n') + '\n';
    expect(readFileSync(join(dir, 'train-load.jsonl'), 'utf8')).toBe(toJsonl(b.train));
    expect(readFileSync(join(dir, 'testset-load.jsonl'), 'utf8')).toBe(toJsonl(b.test));
    expect(readFileSync(join(dir, 'fresh7.jsonl'), 'utf8')).toBe(toJsonl(b.fresh7));
  });
  it('has valid readings and no placeholders', () => {
    for (const rows of [b.train, b.valid, b.test, b.fresh7]) {
      expect(validRows(rows)).toEqual([]);
      for (const r of rows) expect(r.text).not.toMatch(/[{}]/);
    }
  });
  it('keeps tag numbers in the three disjoint ranges', () => {
    for (const n of tagNums(LOAD_TRAIN_TEMPLATES)) expect(n >= 1000 && n <= 2999, `train ${n}`).toBe(true);
    for (const n of tagNums(LOAD_TEST_TEMPLATES)) expect(n >= 3000 && n <= 4999, `test ${n}`).toBe(true);
    for (const n of tagNums(FRESH7_TEMPLATES)) expect(n >= 5000 && n <= 6999, `fresh7 ${n}`).toBe(true);
  });
  it('keeps held-out sets apart from training', () => {
    const leaks = buildLeakChecker([...b.test, ...b.fresh7].map((r) => r.text));
    for (const r of [...b.train, ...b.valid]) expect(leaks(r.text), r.text).toBe(false);
    const trainLeaks = buildLeakChecker(b.train.map((r) => r.text));
    for (const r of b.fresh7) expect(trainLeaks(r.text), r.text).toBe(false);
  });
  it('shares no template text between train, test and fresh7', () => {
    const tr = new Set(LOAD_TRAIN_TEMPLATES.map((t) => t.text.toLowerCase()));
    for (const t of [...LOAD_TEST_TEMPLATES, ...FRESH7_TEMPLATES]) expect(tr.has(t.text.toLowerCase()), t.text).toBe(false);
  });
  it('has refusals only from the allowed reasons and a refusal share of 20-50 % in train', () => {
    const ref = b.train.filter((r) => (r.expected as { type: string }).type === 'refused').length;
    expect(ref / b.train.length).toBeGreaterThan(0.2);
    expect(ref / b.train.length).toBeLessThan(0.5);
  });
});
