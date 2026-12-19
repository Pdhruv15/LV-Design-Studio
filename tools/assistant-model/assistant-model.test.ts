import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { readCommand } from './reading';
import type { Reading } from '../../src/assistant/reader';
import { buildLeakChecker, generateAll } from './generate';
import { jaccard, normalise, wordSet } from './normalise';
import {
  ALL_CLASSES,
  canonicalReadingEqual,
  classOf,
  validateReading,
  type ClassName,
} from './validate';

const HERE = dirname(fileURLToPath(import.meta.url));

interface JsonlRow {
  text: string;
  expected: Reading;
}

function loadJsonl(filename: string): JsonlRow[] {
  const raw = readFileSync(join(HERE, filename), 'utf8').trimEnd();
  const lines = raw.split('\n');
  return lines.map((line, idx) => {
    const parsed: unknown = JSON.parse(line);
    if (typeof parsed !== 'object' || parsed === null || Array.isArray(parsed)) {
      throw new Error(`${filename}:${idx + 1} is not a JSON object`);
    }
    const obj = parsed as Record<string, unknown>;
    const keys = Object.keys(obj);
    expect(keys.sort(), `${filename}:${idx + 1} keys`).toEqual(['expected', 'text']);
    expect(typeof obj.text, `${filename}:${idx + 1} text`).toBe('string');
    const res = validateReading(obj.expected);
    if (!res.ok) {
      throw new Error(`${filename}:${idx + 1} invalid Reading: ${res.errors.join('; ')}`);
    }
    return { text: obj.text as string, expected: res.value };
  });
}

describe('validateReading strict schema checks', () => {
  it('rejects unknown keys, wrong version, and invalid enums', () => {
    expect(validateReading(null).ok).toBe(false);
    expect(validateReading({ v: 2, type: 'goto', words: [] }).ok).toBe(false);
    expect(validateReading({ v: 1, type: 'goto', words: [], extra: 1 }).ok).toBe(false);
    expect(validateReading({ v: 1, type: 'goto', words: [], view: 'unknown' }).ok).toBe(false);
    expect(
      validateReading({
        v: 1,
        type: 'setup',
        command: { kind: 'boards', groups: [{ type: 'DB', count: 0, basis: 'total' }] },
      }).ok,
    ).toBe(false);
    expect(
      validateReading({
        v: 1,
        type: 'refused',
        reason: 'not-a-reason',
        message: 'no',
      }).ok,
    ).toBe(false);
  });
});

describe('assistant-model datasets and reports', () => {
  const testRows = loadJsonl('testset.jsonl');
  const trainRows = loadJsonl('train-seed.jsonl');
  const generated = generateAll();

  it('has valid sizes and per-class counts for testset.jsonl', () => {
    expect(testRows.length).toBeGreaterThanOrEqual(800);
    expect(testRows.length).toBeLessThanOrEqual(1000);

    const counts = new Map<ClassName, number>();
    for (const cls of ALL_CLASSES) counts.set(cls, 0);

    for (const row of testRows) {
      const cls = classOf(row.expected);
      expect(cls).not.toBe('unclear');
      counts.set(cls as ClassName, (counts.get(cls as ClassName) ?? 0) + 1);
    }

    for (const cls of ALL_CLASSES) {
      const n = counts.get(cls) ?? 0;
      expect(n, `class ${cls} min count`).toBeGreaterThanOrEqual(50);
      const max = cls === 'refused' ? 150 : 80;
      expect(n, `class ${cls} max count`).toBeLessThanOrEqual(max);
    }
  });

  it('has valid size for train-seed.jsonl', () => {
    expect(trainRows.length).toBeGreaterThanOrEqual(800);
    expect(trainRows.length).toBeLessThanOrEqual(1200);
  });

  it('keeps loose and refused shares between 10% and 20% in testset', () => {
    const total = generated.testset.length;
    const looseCount = generated.testset.filter((e) => e.source === 'loose').length;
    const refusedCount = generated.testset.filter((e) => e.cls === 'refused').length;

    const looseShare = looseCount / total;
    const refusedShare = refusedCount / total;

    expect(looseShare).toBeGreaterThanOrEqual(0.1);
    expect(looseShare).toBeLessThanOrEqual(0.2);
    expect(refusedShare).toBeGreaterThanOrEqual(0.1);
    expect(refusedShare).toBeLessThanOrEqual(0.2);
  });

  it('has no duplicate normalised text in testset or train-seed', () => {
    const testNorms = new Set<string>();
    for (const row of testRows) {
      const norm = normalise(row.text);
      expect(testNorms.has(norm), `duplicate test norm: "${row.text}"`).toBe(false);
      testNorms.add(norm);
    }

    const trainNorms = new Set<string>();
    for (const row of trainRows) {
      const norm = normalise(row.text);
      expect(trainNorms.has(norm), `duplicate train norm: "${row.text}"`).toBe(false);
      trainNorms.add(norm);
    }
  });

  it('has no train/test leak (normalised match or Jaccard > 0.8)', () => {
    const testNorms = new Set(testRows.map((r) => normalise(r.text)));
    const testSets = testRows.map((r) => wordSet(r.text));

    for (const tr of trainRows) {
      const tNorm = normalise(tr.text);
      expect(testNorms.has(tNorm), `train matches test norm: "${tr.text}"`).toBe(false);
      const tWords = wordSet(tr.text);
      for (let i = 0; i < testSets.length; i++) {
        const sim = jaccard(tWords, testSets[i]);
        if (sim > 0.8) {
          throw new Error(
            `Jaccard ${sim.toFixed(2)} > 0.8 between train "${tr.text}" and test "${testRows[i].text}"`,
          );
        }
      }
    }
  });

  it('ensures every template line expected still equals readCommand(text)', () => {
    for (const e of [...generated.testset, ...generated.trainSeed]) {
      if (e.source === 'template' || e.source === 'sentences') {
        expect(readCommand(e.text), `template mismatch for "${e.text}"`).toEqual(e.expected);
      }
    }
  });

  it('ensures review.md has 150-200 rows and covers every non-rule-labelled test line', () => {
    const reviewRaw = readFileSync(join(HERE, 'review.md'), 'utf8');
    const reviewRows = reviewRaw.split('\n').filter((l) => l.startsWith('| [ ] |'));
    expect(reviewRows.length).toBeGreaterThanOrEqual(150);
    expect(reviewRows.length).toBeLessThanOrEqual(200);

    const reviewSet = new Set(
      generated.testset
        .filter((e) => e.source === 'loose' || e.source === 'hand-refused')
        .map((e) => e.text),
    );
    expect(reviewRows.length).toBe(reviewSet.size);

    for (const row of testRows) {
      const actual = readCommand(row.text);
      if (!canonicalReadingEqual(actual, row.expected)) {
        expect(
          reviewSet.has(row.text),
          `Non-rule-labelled test line missing from review.md: "${row.text}"`,
        ).toBe(true);
      }
    }
  });

  it('regenerates byte-identical files without writing', () => {
    expect(readFileSync(join(HERE, 'testset.jsonl'), 'utf8')).toBe(generated.testsetJsonl);
    expect(readFileSync(join(HERE, 'train-seed.jsonl'), 'utf8')).toBe(generated.trainSeedJsonl);
    expect(readFileSync(join(HERE, 'train.jsonl'), 'utf8')).toBe(generated.trainJsonl);
    expect(readFileSync(join(HERE, 'valid.jsonl'), 'utf8')).toBe(generated.validJsonl);
    expect(readFileSync(join(HERE, 'review.md'), 'utf8')).toBe(generated.reviewMd);
    expect(readFileSync(join(HERE, 'rules-score.md'), 'utf8')).toBe(generated.rulesScoreMd);
  });

  it('has valid sizes, class counts, shares, and refusal coverage for train.jsonl and valid.jsonl', () => {
    const ftTrainRows = loadJsonl('train.jsonl');
    const ftValidRows = loadJsonl('valid.jsonl');

    expect(ftTrainRows.length).toBeGreaterThanOrEqual(16000);
    expect(ftTrainRows.length).toBeLessThanOrEqual(17000);
    expect(ftValidRows.length).toBeGreaterThanOrEqual(250);
    expect(ftValidRows.length).toBeLessThanOrEqual(350);

    // Every one of the 15 classes has at least 200 lines in train.jsonl
    const counts = new Map<ClassName, number>();
    for (const cls of ALL_CLASSES) counts.set(cls, 0);
    const reasonCounts = new Map<string, number>();

    for (const row of ftTrainRows) {
      const cls = classOf(row.expected);
      expect(cls).not.toBe('unclear');
      counts.set(cls as ClassName, (counts.get(cls as ClassName) ?? 0) + 1);
      if (row.expected.type === 'refused') {
        reasonCounts.set(row.expected.reason, (reasonCounts.get(row.expected.reason) ?? 0) + 1);
      }
    }

    for (const cls of ALL_CLASSES) {
      expect(counts.get(cls) ?? 0, `train class ${cls} min count`).toBeGreaterThanOrEqual(200);
    }

    // All four refusal reasons are well covered
    for (const reason of ['engineering-value', 'edit', 'too-many', 'not-supported']) {
      expect(reasonCounts.get(reason) ?? 0, `refused reason ${reason}`).toBeGreaterThanOrEqual(100);
    }

    // Shares in generated.train: ~45.6% clear, ~29.4% loose, ~25.0% refused
    const total = generated.train.length;
    const refusedCount = generated.train.filter((e) => e.cls === 'refused').length;
    const looseCount = generated.train.filter(
      (e) => e.cls !== 'refused' && e.source === 'loose',
    ).length;
    const clearCount = generated.train.filter(
      (e) => e.cls !== 'refused' && e.source === 'template',
    ).length;

    expect(clearCount / total).toBeGreaterThanOrEqual(0.42);
    expect(clearCount / total).toBeLessThanOrEqual(0.50);
    expect(looseCount / total).toBeGreaterThanOrEqual(0.25);
    expect(looseCount / total).toBeLessThanOrEqual(0.34);
    expect(refusedCount / total).toBeGreaterThanOrEqual(0.23);
    expect(refusedCount / total).toBeLessThanOrEqual(0.27);
  });

  it('has no duplicates and no train/valid leak into testset (normalised or Jaccard > 0.8)', () => {
    const ftTrainRows = loadJsonl('train.jsonl');
    const ftValidRows = loadJsonl('valid.jsonl');
    const leaks = buildLeakChecker(testRows.map((r) => r.text));

    const seen = new Set<string>();
    for (const [label, rows] of [
      ['train.jsonl', ftTrainRows],
      ['valid.jsonl', ftValidRows],
    ] as const) {
      for (const row of rows) {
        const norm = normalise(row.text);
        expect(seen.has(norm), `duplicate norm in ${label}: "${row.text}"`).toBe(false);
        seen.add(norm);
        expect(leaks(row.text), `leak into testset from ${label}: "${row.text}"`).toBe(false);
      }
    }
  });
});
