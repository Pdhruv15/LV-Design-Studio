import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fromDesign, type ChangeRow } from './generate-change';
import { buildLeakChecker } from './generate';
import { SKILLS_TEST_TEMPLATES } from './templates-skills-test';
import { SKILLS_TRAIN_TEMPLATES } from './templates-skills-train';
import { FRESH6_TEMPLATES } from './fresh6-sentences';

/**
 * Basic electrical skills data (plan "basic electrical skills", 2026-12-21). Same template format as the round 10
 * design wording; board tags use 3-digit numbers (train 100-399, test 400-699, fresh6 700-999), so no tag is shared
 * with any older set. Files: train-skills.jsonl, valid-skills.jsonl (every tenth train line), testset-skills.jsonl,
 * fresh6.jsonl (unseen: scored once, at the very end).
 */
export interface SkillsBundle {
  train: ChangeRow[];
  valid: ChangeRow[];
  test: ChangeRow[];
  fresh6: ChangeRow[];
}

export function generateSkills(): SkillsBundle {
  const test = fromDesign(SKILLS_TEST_TEMPLATES, 7001);
  const fresh6 = fromDesign(FRESH6_TEMPLATES, 7003);
  const leaks = buildLeakChecker([...test, ...fresh6].map((r) => r.text));
  const all = fromDesign(SKILLS_TRAIN_TEMPLATES, 7009).filter((r) => !leaks(r.text));
  const valid = all.filter((_, i) => i % 10 === 9);
  const train = all.filter((_, i) => i % 10 !== 9);
  return { train, valid, test, fresh6 };
}

const toJsonl = (rows: readonly unknown[]): string => rows.map((r) => JSON.stringify(r)).join('\n') + (rows.length ? '\n' : '');

export function writeSkills(dir: string): SkillsBundle {
  const b = generateSkills();
  writeFileSync(join(dir, 'train-skills.jsonl'), toJsonl(b.train));
  writeFileSync(join(dir, 'valid-skills.jsonl'), toJsonl(b.valid));
  writeFileSync(join(dir, 'testset-skills.jsonl'), toJsonl(b.test));
  writeFileSync(join(dir, 'fresh6.jsonl'), toJsonl(b.fresh6));
  return b;
}
