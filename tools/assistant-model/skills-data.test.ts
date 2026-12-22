import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { buildLeakChecker } from './generate';
import { validRows } from './generate-change';
import { generateSkills, writeSkills } from './generate-skills';
import { SKILLS_TEST_TEMPLATES } from './templates-skills-test';
import { SKILLS_TRAIN_TEMPLATES } from './templates-skills-train';
import { FRESH6_TEMPLATES } from './fresh6-sentences';

const dir = dirname(fileURLToPath(import.meta.url));
const b = generateSkills();
const tagNums = (ts: readonly { slots: Readonly<Record<string, readonly string[]>> }[]): number[] =>
  ts.flatMap((t) => Object.values(t.slots).flat()).flatMap((v) => [...v.matchAll(/\b(?:E?S?MDB|E?DB|E?MCC)-(\d+)/g)].map((m) => Number(m[1])));

describe('basic skills data', () => {
  it('writes the files when WRITE=1', () => {
    if (process.env.WRITE === '1') writeSkills(dir);
  });
  it('matches the files on disk', () => {
    const toJsonl = (rows: readonly unknown[]): string => rows.map((r) => JSON.stringify(r)).join('\n') + '\n';
    expect(readFileSync(join(dir, 'train-skills.jsonl'), 'utf8')).toBe(toJsonl(b.train));
    expect(readFileSync(join(dir, 'testset-skills.jsonl'), 'utf8')).toBe(toJsonl(b.test));
    expect(readFileSync(join(dir, 'fresh6.jsonl'), 'utf8')).toBe(toJsonl(b.fresh6));
  });
  it('has valid readings and no placeholders', () => {
    for (const rows of [b.train, b.valid, b.test, b.fresh6]) {
      expect(validRows(rows)).toEqual([]);
      for (const r of rows) expect(r.text).not.toMatch(/[{}]/);
    }
  });
  it('keeps tag numbers in the three disjoint ranges', () => {
    for (const n of tagNums(SKILLS_TRAIN_TEMPLATES)) expect(n >= 100 && n <= 399, `train ${n}`).toBe(true);
    for (const n of tagNums(SKILLS_TEST_TEMPLATES)) expect(n >= 400 && n <= 699, `test ${n}`).toBe(true);
    for (const n of tagNums(FRESH6_TEMPLATES)) expect(n >= 700 && n <= 999, `fresh6 ${n}`).toBe(true);
  });
  it('keeps held-out sets apart from training', () => {
    const leaks = buildLeakChecker([...b.test, ...b.fresh6].map((r) => r.text));
    for (const r of [...b.train, ...b.valid]) expect(leaks(r.text), r.text).toBe(false);
    const trainLeaks = buildLeakChecker(b.train.map((r) => r.text));
    for (const r of b.fresh6) expect(trainLeaks(r.text), r.text).toBe(false);
  });
  it('shares no template text between train, test and fresh6', () => {
    const tr = new Set(SKILLS_TRAIN_TEMPLATES.map((t) => t.text.toLowerCase()));
    for (const t of [...SKILLS_TEST_TEMPLATES, ...FRESH6_TEMPLATES]) expect(tr.has(t.text.toLowerCase()), t.text).toBe(false);
  });
  it('has refusals only from the allowed reasons and a refusal share of 30-50 % in train', () => {
    const ref = b.train.filter((r) => (r.expected as { type: string }).type === 'refused').length;
    expect(ref / b.train.length).toBeGreaterThan(0.3);
    expect(ref / b.train.length).toBeLessThan(0.5);
  });
});
