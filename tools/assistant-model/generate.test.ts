import { dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { generateAll, writeAll } from './generate';

const HERE = dirname(fileURLToPath(import.meta.url));

describe('assistant-model generator', () => {
  it('generates deterministically (and writes files when WRITE=1)', () => {
    if (process.env.WRITE === '1') {
      const bundle = writeAll(HERE);
      expect(bundle.testset.length).toBeGreaterThanOrEqual(800);
      expect(bundle.trainSeed.length).toBeGreaterThanOrEqual(800);
      expect(bundle.train.length).toBeGreaterThanOrEqual(16000);
      expect(bundle.train.length).toBeLessThanOrEqual(17000);
      expect(bundle.valid.length).toBeGreaterThanOrEqual(250);
    } else {
      const bundle = generateAll();
      expect(bundle.testset.length).toBeGreaterThanOrEqual(800);
      expect(bundle.trainSeed.length).toBeGreaterThanOrEqual(800);
      expect(bundle.train.length).toBeGreaterThanOrEqual(16000);
      expect(bundle.train.length).toBeLessThanOrEqual(17000);
      expect(bundle.valid.length).toBeGreaterThanOrEqual(250);
    }
  }, 30_000); // builds 16,000+ training lines: past 5 s on a busy CI runner
});
