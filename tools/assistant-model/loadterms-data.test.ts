import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { buildLeakChecker } from './generate';
import { validRows } from './generate-change';
import { generateLoadTerms, writeLoadTerms } from './generate-loadterms';
import { LOADTERMS_FRESH8_TEMPLATES, LOADTERMS_TEST_TEMPLATES, LOADTERMS_TRAIN_TEMPLATES } from './templates-loadterms';
import { answerQuestion } from '../../src/assistant/answer';
import { guardRequest } from '../../src/assistant/guard';
import { runCalculations } from '../../src/calc/runs';
import { sampleProject } from '../../src/data/sampleProject';
import type { Reading } from '../../src/assistant/reader';

const dir = dirname(fileURLToPath(import.meta.url));
const b = generateLoadTerms();
const tagNums = (ts: readonly { slots: Readonly<Record<string, readonly string[]>> }[]): number[] =>
  ts.flatMap((t) => Object.values(t.slots).flat()).flatMap((v) => [...v.matchAll(/\b(?:E?S?MDB|E?DB|E?MCC)-(\d+)/g)].map((m) => Number(m[1])));

describe('load term data (TCL, MDL, DF, PF)', () => {
  it('writes the files when WRITE=1', () => {
    if (process.env.WRITE === '1') writeLoadTerms(dir);
  });
  it('matches the files on disk', () => {
    const toJsonl = (rows: readonly unknown[]): string => rows.map((r) => JSON.stringify(r)).join('\n') + '\n';
    expect(readFileSync(join(dir, 'train-loadterms.jsonl'), 'utf8')).toBe(toJsonl(b.train));
    expect(readFileSync(join(dir, 'testset-loadterms.jsonl'), 'utf8')).toBe(toJsonl(b.test));
    expect(readFileSync(join(dir, 'fresh8.jsonl'), 'utf8')).toBe(toJsonl(b.fresh8));
  });
  it('has valid readings and no placeholders', () => {
    for (const rows of [b.train, b.valid, b.test, b.fresh8]) {
      expect(validRows(rows)).toEqual([]);
      for (const r of rows) expect(r.text).not.toMatch(/[{}]/);
    }
  });
  it('keeps tag numbers in disjoint ranges', () => {
    for (const n of tagNums(LOADTERMS_TRAIN_TEMPLATES)) expect(n >= 7000 && n <= 7499, `train ${n}`).toBe(true);
    for (const n of tagNums(LOADTERMS_TEST_TEMPLATES)) expect(n >= 7500 && n <= 7999, `test ${n}`).toBe(true);
    for (const n of tagNums(LOADTERMS_FRESH8_TEMPLATES)) expect(n >= 9000 && n <= 9499, `fresh8 ${n}`).toBe(true);
  });
  it('keeps held-out sets apart from training', () => {
    const leaks = buildLeakChecker([...b.test, ...b.fresh8].map((r) => r.text));
    for (const r of [...b.train, ...b.valid]) expect(leaks(r.text), r.text).toBe(false);
  });
  it('lets the guard pass every labelled question (the model refuses the rest)', () => {
    for (const r of [...b.train, ...b.test, ...b.fresh8]) {
      const e = r.expected as Reading;
      const g = guardRequest(r.text);
      if (e.type !== 'refused') expect(g, r.text).toBeNull();
    }
  });
  it('answers every labelled question from the engine without error', () => {
    const run = runCalculations(sampleProject);
    for (const r of b.test) {
      const e = r.expected as Reading;
      if (e.type !== 'question') continue;
      const q = { ...e.question };
      if (q.panel) q.panel = sampleProject.boards[0].id;
      expect(() => answerQuestion(sampleProject, run, q), r.text).not.toThrow();
    }
  });
});
