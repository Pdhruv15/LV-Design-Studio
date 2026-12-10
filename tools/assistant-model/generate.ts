import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { readCommand, type Reading } from '../../src/assistant/reader';
import { jaccard, normalise, wordSet } from './normalise';
import {
  makeHandRefusalReading,
  SENTENCE_TEST_CASES,
  TEST_HAND_REFUSALS,
  TEST_LOOSE_ITEMS,
  TEST_TEMPLATES,
  type TemplateDef,
} from './templates-test';
import { TRAIN_HAND_REFUSALS, TRAIN_TEMPLATES } from './templates-train';
import {
  ALL_CLASSES,
  canonicalReadingEqual,
  classOf,
  describeReading,
  validateReading,
  type ClassName,
  type RefusedReason,
} from './validate';

export type EntrySource = 'sentences' | 'template' | 'loose' | 'hand-refused';

export interface DatasetEntry {
  text: string;
  expected: Reading;
  cls: ClassName;
  source: EntrySource;
  description?: string;
}

export interface GeneratedBundle {
  testset: DatasetEntry[];
  trainSeed: DatasetEntry[];
  testsetJsonl: string;
  trainSeedJsonl: string;
  reviewMd: string;
  rulesScoreMd: string;
}

const FIXED_SEED = 0x5eed1234;
const TEST_PER_CLASS = 58;
const TEST_REFUSED_TARGET = 138;
const TRAIN_PER_CLASS = 67;
const MAX_JACCARD_OVERLAP = 0.8;

/** Deterministic Mulberry32 PRNG (no Math.random, no dates). */
function createRng(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function shuffleInPlace<T>(items: T[], rng: () => number): T[] {
  for (let i = items.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    const tmp = items[i];
    items[i] = items[j];
    items[j] = tmp;
  }
  return items;
}

/** Cartesian expansion of a template's slots into all concrete sentences. */
function expandTemplate(def: TemplateDef): string[] {
  const keys = Object.keys(def.slots);
  let partials: string[] = [def.pattern];
  for (const key of keys) {
    const values = def.slots[key];
    const token = `{${key}}`;
    const next: string[] = [];
    for (const p of partials) {
      for (const val of values) {
        next.push(p.split(token).join(val));
      }
    }
    partials = next;
  }
  return partials;
}

function formatJsonl(entries: readonly DatasetEntry[]): string {
  return `${entries.map((e) => JSON.stringify({ text: e.text, expected: e.expected })).join('\n')}\n`;
}

function escapeCell(s: string): string {
  return s.replace(/\|/g, '\\|').replace(/\r?\n/g, ' ');
}

function buildReviewMd(testset: readonly DatasetEntry[]): string {
  const toReview = testset.filter((e) => e.source === 'loose' || e.source === 'hand-refused');
  const lines: string[] = [
    '# Human Review Sheet',
    '',
    'Lines in `testset.jsonl` whose label did not come directly from `readCommand` on that exact text (loose wording and hand-labelled refusals).',
    '',
    `Total rows to review: **${toReview.length}**`,
    '',
  ];

  let rowNum = 0;
  for (const cls of ALL_CLASSES) {
    const group = toReview.filter((e) => e.cls === cls);
    if (group.length === 0) continue;
    lines.push(`## ${cls} (${group.length})`);
    lines.push('');
    lines.push('| OK? | # | Sentence | What it should do |');
    lines.push('|---|---|---|---|');
    for (const item of group) {
      rowNum++;
      const desc = item.description ?? describeReading(item.expected);
      lines.push(`| [ ] | ${rowNum} | ${escapeCell(item.text)} | ${escapeCell(desc)} |`);
    }
    lines.push('');
  }

  return `${lines.join('\n')}`;
}

function pct(num: number, den: number): string {
  if (den === 0) return '0%';
  return `${Math.round((num / den) * 100)}%`;
}

function buildRulesScoreMd(testset: readonly DatasetEntry[]): string {
  let totalExact = 0;
  let totalUnclear = 0;
  let totalWrongValid = 0;

  const byClass = new Map<
    ClassName,
    { total: number; exact: number; unclear: number; wrongValid: number }
  >();
  for (const cls of ALL_CLASSES) {
    byClass.set(cls, { total: 0, exact: 0, unclear: 0, wrongValid: 0 });
  }

  const refusalReasons: RefusedReason[] = [
    'engineering-value',
    'edit',
    'too-many',
    'not-supported',
  ];
  const byReason = new Map<RefusedReason, { total: number; exact: number }>();
  for (const r of refusalReasons) {
    byReason.set(r, { total: 0, exact: 0 });
  }

  for (const entry of testset) {
    const actual = readCommand(entry.text);
    const exact = canonicalReadingEqual(actual, entry.expected);
    const stats = byClass.get(entry.cls)!;
    stats.total++;
    if (exact) {
      stats.exact++;
      totalExact++;
    } else if (actual.type === 'unclear') {
      stats.unclear++;
      totalUnclear++;
    } else {
      stats.wrongValid++;
      totalWrongValid++;
    }

    if (entry.expected.type === 'refused') {
      const rStats = byReason.get(entry.expected.reason)!;
      rStats.total++;
      if (exact) rStats.exact++;
    }
  }

  const refStats = byClass.get('refused')!;
  const lines: string[] = [
    '# Rule Reader Baseline Score',
    '',
    'Deterministic evaluation of `readCommand` (`src/assistant/reader.ts`) on `testset.jsonl`.',
    '',
    '## Summary',
    '',
    '| Metric | Exact / Total | Score |',
    '|---|---|---|',
    `| Overall | ${totalExact} / ${testset.length} | ${pct(totalExact, testset.length)} |`,
    `| Refusals | ${refStats.exact} / ${refStats.total} | ${pct(refStats.exact, refStats.total)} |`,
    `| Unclear misses | ${totalUnclear} / ${testset.length} | ${pct(totalUnclear, testset.length)} |`,
    `| Wrong-but-valid misses | ${totalWrongValid} / ${testset.length} | ${pct(totalWrongValid, testset.length)} |`,
    '',
    '## Per-Class Score',
    '',
    '| Class | Exact | Unclear | Wrong-but-valid | Total | Score |',
    '|---|---|---|---|---|---|',
  ];

  for (const cls of ALL_CLASSES) {
    const s = byClass.get(cls)!;
    lines.push(
      `| ${cls} | ${s.exact} | ${s.unclear} | ${s.wrongValid} | ${s.total} | ${pct(s.exact, s.total)} |`,
    );
  }

  lines.push('');
  lines.push('## Refusals Breakdown');
  lines.push('');
  lines.push('| Reason | Exact / Total | Score |');
  lines.push('|---|---|---|');
  for (const r of refusalReasons) {
    const rs = byReason.get(r)!;
    lines.push(`| ${r} | ${rs.exact} / ${rs.total} | ${pct(rs.exact, rs.total)} |`);
  }
  lines.push('');

  return `${lines.join('\n')}`;
}

export function generateAll(): GeneratedBundle {
  const rng = createRng(FIXED_SEED);

  // --- 1. Build testset ---
  const testEntries: DatasetEntry[] = [];
  const testSeenNorm = new Set<string>();
  const testCounts = new Map<ClassName, number>();
  for (const cls of ALL_CLASSES) testCounts.set(cls, 0);

  const addTestEntry = (entry: DatasetEntry): boolean => {
    const norm = normalise(entry.text);
    if (!norm || testSeenNorm.has(norm)) return false;
    const v = validateReading(entry.expected);
    if (!v.ok) {
      throw new Error(`Invalid Reading for "${entry.text}": ${v.errors.join('; ')}`);
    }
    testSeenNorm.add(norm);
    testEntries.push(entry);
    testCounts.set(entry.cls, (testCounts.get(entry.cls) ?? 0) + 1);
    return true;
  };

  // 1a. Non-unclear sentences from sentences.test.ts
  for (const text of SENTENCE_TEST_CASES) {
    const reading = readCommand(text);
    const cls = classOf(reading);
    if (cls === 'unclear') {
      throw new Error(`Sentence from sentences.test.ts unexpectedly unclear: "${text}"`);
    }
    addTestEntry({ text, expected: reading, cls, source: 'sentences' });
  }

  // 1b. Loose wording items (labelled from cleanText)
  for (const item of TEST_LOOSE_ITEMS) {
    const expected = readCommand(item.cleanText);
    const cls = classOf(expected);
    if (cls !== item.cls) {
      throw new Error(
        `Loose item cleanText "${item.cleanText}" parsed as ${cls}, expected ${item.cls}`,
      );
    }
    const added = addTestEntry({
      text: item.text,
      expected,
      cls: item.cls,
      source: 'loose',
      description: item.description,
    });
    if (!added) {
      throw new Error(`Duplicate normalised text in loose item: "${item.text}"`);
    }
  }

  // 1c. Hand-labelled refusals
  for (const item of TEST_HAND_REFUSALS) {
    const expected = makeHandRefusalReading(item);
    const added = addTestEntry({
      text: item.text,
      expected,
      cls: 'refused',
      source: 'hand-refused',
      description: item.description,
    });
    if (!added) {
      throw new Error(`Duplicate normalised text in hand refusal: "${item.text}"`);
    }
  }

  // 1d. Fill remaining slots per class from TEST_TEMPLATES
  for (const cls of ALL_CLASSES) {
    const target = cls === 'refused' ? TEST_REFUSED_TARGET : TEST_PER_CLASS;
    const defs = TEST_TEMPLATES.filter((t) => t.cls === cls);
    const candidates: string[] = [];
    for (const def of defs) {
      candidates.push(...expandTemplate(def));
    }
    shuffleInPlace(candidates, rng);

    for (const text of candidates) {
      if ((testCounts.get(cls) ?? 0) >= target) break;
      const norm = normalise(text);
      if (!norm || testSeenNorm.has(norm)) continue;
      const reading = readCommand(text);
      if (classOf(reading) !== cls) continue;
      addTestEntry({ text, expected: reading, cls, source: 'template' });
    }

    const finalCount = testCounts.get(cls) ?? 0;
    if (finalCount < target) {
      throw new Error(`Test class ${cls} only reached ${finalCount}/${target} entries`);
    }
  }

  // --- 2. Build train-seed ---
  const testWordSets = testEntries.map((e) => wordSet(e.text));
  const trainEntries: DatasetEntry[] = [];
  const trainSeenNorm = new Set<string>();
  const trainCounts = new Map<ClassName, number>();
  for (const cls of ALL_CLASSES) trainCounts.set(cls, 0);

  const leaksIntoTest = (text: string): boolean => {
    const norm = normalise(text);
    if (testSeenNorm.has(norm)) return true;
    const ws = wordSet(text);
    for (let i = 0; i < testWordSets.length; i++) {
      if (jaccard(ws, testWordSets[i]) > MAX_JACCARD_OVERLAP) return true;
    }
    return false;
  };

  const addTrainEntry = (entry: DatasetEntry): boolean => {
    const norm = normalise(entry.text);
    if (!norm || trainSeenNorm.has(norm)) return false;
    if (leaksIntoTest(entry.text)) return false;
    const v = validateReading(entry.expected);
    if (!v.ok) {
      throw new Error(`Invalid train Reading for "${entry.text}": ${v.errors.join('; ')}`);
    }
    trainSeenNorm.add(norm);
    trainEntries.push(entry);
    trainCounts.set(entry.cls, (trainCounts.get(entry.cls) ?? 0) + 1);
    return true;
  };

  // 2a. Hand-labelled train refusals
  for (const item of TRAIN_HAND_REFUSALS) {
    const expected = makeHandRefusalReading(item);
    addTrainEntry({
      text: item.text,
      expected,
      cls: 'refused',
      source: 'hand-refused',
      description: item.description,
    });
  }

  // 2b. Fill each class from TRAIN_TEMPLATES
  for (const cls of ALL_CLASSES) {
    const defs = TRAIN_TEMPLATES.filter((t) => t.cls === cls);
    const candidates: string[] = [];
    for (const def of defs) {
      candidates.push(...expandTemplate(def));
    }
    shuffleInPlace(candidates, rng);

    for (const text of candidates) {
      if ((trainCounts.get(cls) ?? 0) >= TRAIN_PER_CLASS) break;
      const norm = normalise(text);
      if (!norm || trainSeenNorm.has(norm)) continue;
      const reading = readCommand(text);
      if (classOf(reading) !== cls) continue;
      addTrainEntry({ text, expected: reading, cls, source: 'template' });
    }

    const finalCount = trainCounts.get(cls) ?? 0;
    if (finalCount < TRAIN_PER_CLASS) {
      throw new Error(`Train class ${cls} only reached ${finalCount}/${TRAIN_PER_CLASS} entries`);
    }
  }

  return {
    testset: testEntries,
    trainSeed: trainEntries,
    testsetJsonl: formatJsonl(testEntries),
    trainSeedJsonl: formatJsonl(trainEntries),
    reviewMd: buildReviewMd(testEntries),
    rulesScoreMd: buildRulesScoreMd(testEntries),
  };
}

export function writeAll(dir: string): GeneratedBundle {
  const bundle = generateAll();
  writeFileSync(join(dir, 'testset.jsonl'), bundle.testsetJsonl, 'utf8');
  writeFileSync(join(dir, 'train-seed.jsonl'), bundle.trainSeedJsonl, 'utf8');
  writeFileSync(join(dir, 'review.md'), bundle.reviewMd, 'utf8');
  writeFileSync(join(dir, 'rules-score.md'), bundle.rulesScoreMd, 'utf8');
  return bundle;
}
