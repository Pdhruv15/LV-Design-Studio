import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { readCommand, readCommandAll } from './reading';

const HERE = dirname(fileURLToPath(import.meta.url));
const VENV_DIR = join(HERE, '.venv');

interface InputRow {
  text: string;
}

function readInputTexts(filename: string): string[] {
  const raw = readFileSync(join(HERE, filename), 'utf8');
  const texts: string[] = [];
  for (const line of raw.split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed) continue;
    const row = JSON.parse(trimmed) as InputRow;
    texts.push(row.text);
  }
  return texts;
}

function buildRulesLines(texts: string[], read: typeof readCommand = readCommand): string[] {
  return texts.map((text) => JSON.stringify({ text, reading: read(text) }));
}

describe('rules-first cached readings', () => {
  it('computes readCommand outputs for testset and fresh sets (writes .venv caches when WRITE=1)', () => {
    const pairs: Array<[string, string]> = [
      ['testset.jsonl', 'rules-testset.jsonl'],
      ['fresh.jsonl', 'rules-fresh.jsonl'],
      ['fresh2.jsonl', 'rules-fresh2.jsonl'],
      ['fresh3.jsonl', 'rules-fresh3.jsonl'],
      ['fresh4.jsonl', 'rules-fresh4.jsonl'],
      ['testset-change.jsonl', 'rules-testset-change.jsonl'],
      ['fresh5.jsonl', 'rules-fresh5.jsonl'],
      ['testset-design.jsonl', 'rules-testset-design.jsonl'],
      ['testset-skills.jsonl', 'rules-testset-skills.jsonl'],
      ['fresh6.jsonl', 'rules-fresh6.jsonl'],
      ['testset-load.jsonl', 'rules-testset-load.jsonl'],
      ['fresh7.jsonl', 'rules-fresh7.jsonl'],
      ['testset-loadterms.jsonl', 'rules-testset-loadterms.jsonl'],
      ['fresh8.jsonl', 'rules-fresh8.jsonl'],
    ];

    // COMBINED=1: every set is read with the app's real reader (create and change commands on), and the
    // caches are named rules-<set>-combined.jsonl for `score.py --combined`.
    const combined = process.env.COMBINED === '1';
    const shouldWrite = process.env.WRITE === '1';
    if (shouldWrite) {
      mkdirSync(VENV_DIR, { recursive: true });
    }

    for (const [srcName, outName] of pairs) {
      const texts = readInputTexts(srcName);
      expect(texts.length).toBeGreaterThan(0);
      const lines = buildRulesLines(texts, combined ? readCommandAll : srcName.startsWith('testset-change') || srcName === 'fresh5.jsonl' || srcName === 'testset-design.jsonl' || srcName === 'testset-skills.jsonl' || srcName === 'fresh6.jsonl' || srcName === 'testset-load.jsonl' || srcName === 'fresh7.jsonl' ? readCommandAll : readCommand);
      expect(lines.length).toBe(texts.length);

      if (shouldWrite) {
        const name = combined ? outName.replace(/\.jsonl$/, '-combined.jsonl') : outName;
        writeFileSync(join(VENV_DIR, name), `${lines.join('\n')}\n`, 'utf8');
      }
    }
  });
});
