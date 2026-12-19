import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { readCommand } from './reading';
import type { Reading } from '../../src/assistant/reader';
import {
  buildFresh2Dataset,
  EXISTING_DATASETS,
  loadNormalisedFromJsonlFiles,
  writeFresh2Dataset,
} from './fresh2-sentences';
import { normalise } from './normalise';
import { ALL_CLASSES, classOf, validateReading, type ClassName } from './validate';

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
    expect(Object.keys(obj).sort(), `${filename}:${idx + 1} keys`).toEqual(['expected', 'text']);
    expect(typeof obj.text, `${filename}:${idx + 1} text`).toBe('string');
    const res = validateReading(obj.expected);
    if (!res.ok) {
      throw new Error(`${filename}:${idx + 1} invalid Reading: ${res.errors.join('; ')}`);
    }
    return { text: obj.text as string, expected: res.value };
  });
}

function extractExpectedLiterals(expected: Reading): string[] {
  const out: string[] = [];
  const push = (val: string | undefined): void => {
    if (val && val.trim().length > 0) out.push(val.trim().toLowerCase());
  };

  switch (expected.type) {
    case 'setup': {
      const cmd = expected.command;
      switch (cmd.kind) {
        case 'projectDetails':
          push(cmd.name);
          push(cmd.number);
          push(cmd.plot);
          push(cmd.owner);
          push(cmd.consultant);
          push(cmd.contractor);
          break;
        case 'building':
          push(cmd.name);
          break;
        case 'boards':
          for (const g of cmd.groups) {
            if (g.under && /-\d|\d/.test(g.under)) push(g.under);
          }
          break;
        case 'jobFolder':
          push(cmd.template);
          break;
        case 'rename':
          if (cmd.mode === 'byLevel') {
            push(cmd.building);
          } else if (cmd.mode === 'one') {
            push(cmd.from);
            push(cmd.to);
          }
          break;
      }
      break;
    }
    case 'goto':
      push(expected.panel);
      for (const w of expected.words) push(w);
      break;
    case 'question':
      push(expected.question.panel);
      push(expected.question.feeds);
      break;
    case 'refused':
    case 'unclear':
      break;
  }
  return out;
}

function loosePreservesExpected(cleanText: string, looseText: string, expected: Reading): boolean {
  if (!looseText || looseText === cleanText) return false;
  const lLower = looseText.toLowerCase();
  const cLower = cleanText.toLowerCase();
  for (const req of extractExpectedLiterals(expected)) {
    if (cLower.includes(req)) {
      if (!lLower.includes(req)) return false;
    } else {
      const m = /^([a-z]+)-0*(\d+)([a-z]?)$/.exec(req);
      if (m) {
        const re = new RegExp(`\\b${m[1]}[\\s-]*0*${m[2]}${m[3]}\\b`, 'i');
        if (!re.test(lLower)) return false;
      }
    }
  }
  // For refused lines (e.g. over-50 counts written in words), digits may be replaced by words.
  if (expected.type !== 'refused') {
    const cleanNums = cleanText.match(/\b\d+(?:\.\d+)?\b/g) ?? [];
    const looseNums = looseText.match(/\b\d+(?:\.\d+)?\b/g) ?? [];
    if (cleanNums.length !== looseNums.length) return false;
    for (let i = 0; i < cleanNums.length; i++) {
      if (cleanNums[i] !== looseNums[i]) return false;
    }
  }
  return true;
}

describe('fresh2 evaluation set', () => {
  const bundle = process.env.WRITE === '1' ? writeFresh2Dataset(HERE) : buildFresh2Dataset();

  it('has 15 valid lines per class (10 clear, 5 loose) and covers all refusal reasons', () => {
    expect(bundle.classMismatches).toEqual([]);
    expect(bundle.droppedClassMismatch).toBe(0);
    expect(bundle.droppedDuplicate).toBe(0);
    expect(bundle.droppedExistingTexts).toEqual([]);
    expect(bundle.entries.length).toBe(ALL_CLASSES.length * 15);

    const perClass = new Map<ClassName, { clear: number; loose: number }>();
    for (const cls of ALL_CLASSES) perClass.set(cls, { clear: 0, loose: 0 });
    const refusalReasons = new Set<string>();
    let hasWordOver50Refusal = false;
    let hasInvalidOrTooLongPanelNameRefusal = false;

    for (const entry of bundle.entries) {
      expect(validateReading(entry.expected).ok, `valid Reading for "${entry.text}"`).toBe(true);
      expect(classOf(entry.expected)).toBe(entry.cls);
      const counts = perClass.get(entry.cls)!;
      if (entry.source === 'clear') {
        counts.clear++;
        expect(readCommand(entry.text), `clear readCommand for "${entry.text}"`).toEqual(
          entry.expected,
        );
      } else {
        counts.loose++;
        expect(entry.cleanText).toBeTruthy();
        expect(readCommand(entry.cleanText!), `loose cleanText for "${entry.text}"`).toEqual(
          entry.expected,
        );
        expect(
          loosePreservesExpected(entry.cleanText!, entry.text, entry.expected),
          `loose preserves expected values for "${entry.text}"`,
        ).toBe(true);
      }
      if (entry.expected.type === 'refused') {
        refusalReasons.add(entry.expected.reason);
        if (entry.expected.reason === 'too-many' && !/\d/.test(entry.text)) {
          hasWordOver50Refusal = true;
        }
        if (entry.expected.reason === 'not-supported') {
          hasInvalidOrTooLongPanelNameRefusal = true;
        }
      }
    }

    for (const cls of ALL_CLASSES) {
      const counts = perClass.get(cls)!;
      expect(counts.clear, `${cls} clear count`).toBe(10);
      expect(counts.loose, `${cls} loose count`).toBe(5);
    }

    for (const reason of ['engineering-value', 'edit', 'too-many', 'not-supported']) {
      expect(refusalReasons.has(reason), `refusal reason ${reason}`).toBe(true);
    }
    expect(hasWordOver50Refusal, 'includes over-50 count written in words').toBe(true);
    expect(
      hasInvalidOrTooLongPanelNameRefusal,
      'includes invalid or too-long panel name refusal',
    ).toBe(true);
  });

  it('has no duplicate normalised texts and no normalised match against testset, fresh, train or valid', () => {
    const existingNormsByFile = new Map<string, Set<string>>();
    for (const file of EXISTING_DATASETS) {
      existingNormsByFile.set(file, loadNormalisedFromJsonlFiles([join(HERE, file)]));
    }
    const fresh2Norms = new Set<string>();

    for (const entry of bundle.entries) {
      const norm = normalise(entry.text);
      expect(norm.length).toBeGreaterThan(0);
      expect(fresh2Norms.has(norm), `duplicate norm in fresh2.jsonl: "${entry.text}"`).toBe(false);
      for (const [file, norms] of existingNormsByFile) {
        expect(norms.has(norm), `fresh2 line collides with ${file}: "${entry.text}"`).toBe(false);
      }
      fresh2Norms.add(norm);
    }
  });

  it('matches fresh2.jsonl on disk and validates every line', () => {
    const onDisk = readFileSync(join(HERE, 'fresh2.jsonl'), 'utf8');
    expect(onDisk).toBe(bundle.jsonl);

    const rows = loadJsonl('fresh2.jsonl');
    expect(rows.length).toBe(bundle.entries.length);
  });
});
