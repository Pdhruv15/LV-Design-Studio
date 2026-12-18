import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { normalise } from './normalise';
import { classOf, validateReading } from './validate';

const HERE = dirname(fileURLToPath(import.meta.url));
const rows = (f: string): Array<{ text: string; expected: unknown }> =>
  readFileSync(join(HERE, f), 'utf8').trimEnd().split('\n').map((l) => JSON.parse(l));

describe('fresh4 evaluation set (boards, go to, buildings)', () => {
  const fresh4 = rows('fresh4.jsonl');
  it('has valid readings in the three weak classes only', () => {
    expect(fresh4.length).toBeGreaterThanOrEqual(110);
    for (const r of fresh4) {
      const v = validateReading(r.expected);
      expect(v.ok, r.text).toBe(true);
      if (v.ok) expect(['setup.boards', 'goto', 'setup.building']).toContain(classOf(v.value));
    }
  });
  it('shares no sentence with the other sets or training data', () => {
    const seen = new Set<string>();
    for (const f of ['testset', 'fresh', 'fresh2', 'fresh3', 'train', 'valid'])
      for (const r of rows(`${f}.jsonl`)) seen.add(normalise(r.text));
    const own = new Set<string>();
    for (const r of fresh4) {
      const n = normalise(r.text);
      expect(seen.has(n), r.text).toBe(false);
      expect(own.has(n), r.text).toBe(false);
      own.add(n);
    }
  });
});
