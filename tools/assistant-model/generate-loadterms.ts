import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fromDesign, type ChangeRow } from './generate-change';
import { buildLeakChecker } from './generate';
import {
  LOADTERMS_FRESH8_TEMPLATES,
  LOADTERMS_TEST_TEMPLATES,
  LOADTERMS_TRAIN_TEMPLATES,
} from './templates-loadterms';

/** Load-term wording (TCL, MDL, DF, PF). Files: train-loadterms.jsonl, valid-loadterms.jsonl (every tenth train
 * line), testset-loadterms.jsonl, fresh8.jsonl (unseen: scored once, at the very end). Tags: 7000-7499 / 7500-7999 /
 * 9000-9499. */
export interface LoadTermsBundle {
  train: ChangeRow[];
  valid: ChangeRow[];
  test: ChangeRow[];
  fresh8: ChangeRow[];
}

export function generateLoadTerms(): LoadTermsBundle {
  const test = fromDesign(LOADTERMS_TEST_TEMPLATES, 8101);
  const fresh8 = fromDesign(LOADTERMS_FRESH8_TEMPLATES, 8103);
  const leaks = buildLeakChecker([...test, ...fresh8].map((r) => r.text));
  const all = fromDesign(LOADTERMS_TRAIN_TEMPLATES, 8109).filter((r) => !leaks(r.text));
  const valid = all.filter((_, i) => i % 10 === 9);
  const train = all.filter((_, i) => i % 10 !== 9);
  return { train, valid, test, fresh8 };
}

const toJsonl = (rows: readonly unknown[]): string => rows.map((r) => JSON.stringify(r)).join('\n') + (rows.length ? '\n' : '');

export function writeLoadTerms(dir: string): LoadTermsBundle {
  const b = generateLoadTerms();
  writeFileSync(join(dir, 'train-loadterms.jsonl'), toJsonl(b.train));
  writeFileSync(join(dir, 'valid-loadterms.jsonl'), toJsonl(b.valid));
  writeFileSync(join(dir, 'testset-loadterms.jsonl'), toJsonl(b.test));
  writeFileSync(join(dir, 'fresh8.jsonl'), toJsonl(b.fresh8));
  return b;
}
