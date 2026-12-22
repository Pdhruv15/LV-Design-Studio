import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fromDesign, type ChangeRow } from './generate-change';
import { buildLeakChecker } from './generate';
import { LOAD_TEST_TEMPLATES } from './templates-load-test';
import { LOAD_TRAIN_TEMPLATES } from './templates-load-train';
import { FRESH7_TEMPLATES } from './fresh7-sentences';

/**
 * Basic electrical load data (plan "basic electrical load", 2026-12-21). Same template format as the round 10
 * design wording; board tags use 4-digit numbers (train 1000-2999, test 3000-4999, fresh7 5000-6999), so no tag is shared
 * with any older set. Files: train-load.jsonl, valid-load.jsonl (every tenth train line), testset-load.jsonl,
 * fresh7.jsonl (unseen: scored once, at the very end).
 */
export interface LoadBundle {
  train: ChangeRow[];
  valid: ChangeRow[];
  test: ChangeRow[];
  fresh7: ChangeRow[];
}

export function generateLoad(): LoadBundle {
  const test = fromDesign(LOAD_TEST_TEMPLATES, 8001);
  const fresh7 = fromDesign(FRESH7_TEMPLATES, 8003);
  const leaks = buildLeakChecker([...test, ...fresh7].map((r) => r.text));
  const all = fromDesign(LOAD_TRAIN_TEMPLATES, 8009).filter((r) => !leaks(r.text));
  const valid = all.filter((_, i) => i % 10 === 9);
  const train = all.filter((_, i) => i % 10 !== 9);
  return { train, valid, test, fresh7 };
}

const toJsonl = (rows: readonly unknown[]): string => rows.map((r) => JSON.stringify(r)).join('\n') + (rows.length ? '\n' : '');

export function writeLoad(dir: string): LoadBundle {
  const b = generateLoad();
  writeFileSync(join(dir, 'train-load.jsonl'), toJsonl(b.train));
  writeFileSync(join(dir, 'valid-load.jsonl'), toJsonl(b.valid));
  writeFileSync(join(dir, 'testset-load.jsonl'), toJsonl(b.test));
  writeFileSync(join(dir, 'fresh7.jsonl'), toJsonl(b.fresh7));
  return b;
}
