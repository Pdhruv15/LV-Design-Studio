import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { guardRequest } from '../../src/assistant/guard';

const HERE = dirname(fileURLToPath(import.meta.url));
const SETS = [
  'testset.jsonl',
  'testset-change.jsonl',
  'testset-design.jsonl',
  'testset-skills.jsonl',
  'testset-load.jsonl',
  'testset-loadterms.jsonl',
];
const OUT = join(HERE, 'guard-parity.jsonl');

function build(): string {
  const lines: string[] = [];
  for (const name of SETS) {
    for (const raw of readFileSync(join(HERE, name), 'utf8').split(/\r?\n/)) {
      if (!raw.trim()) continue;
      const text = (JSON.parse(raw) as { text: string }).text;
      const guarded = guardRequest(text, undefined, true);
      lines.push(JSON.stringify({ text, refused: guarded ? guarded.type === 'refused' && guarded.reason : null }));
    }
  }
  return `${lines.join('\n')}\n`;
}

describe('guard parity with checks.py', () => {
  it('the app guard outcome for every test-set line matches guard-parity.jsonl (WRITE=1 rewrites)', () => {
    const built = build();
    if (process.env.WRITE === '1') writeFileSync(OUT, built, 'utf8');
    expect(readFileSync(OUT, 'utf8')).toBe(built);
  });
});
