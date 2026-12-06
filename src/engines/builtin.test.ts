import { describe, expect, it } from 'vitest';
import { builtinEngine } from './builtin';
import { evaluateProject } from '../calc/electrical';
import { sampleProject } from '../data/sampleProject';
import type { Project } from '../types';

describe('built-in engine', () => {
  it('is always available', async () => {
    expect(await builtinEngine.isAvailable()).toBe(true);
  });
  it('reports Ib, total drop and fault levels from evaluateProject for every feeder', async () => {
    const p = structuredClone(sampleProject);
    const out = await builtinEngine.run(p);
    expect(out.engineId).toBe('builtin');
    expect(out.messages).toEqual([]);
    const want = evaluateProject(p);
    expect(Object.keys(out.feeders)).toHaveLength(want.length);
    for (const r of want) expect(out.feeders[r.feeder.id]).toEqual({ ib: r.ib, vdTotalPct: r.vdTotalPct, breakerFaultKA: r.breakerFaultKA, endFaultKA: r.endFaultKA });
  });
  it('a project without feeders gives no results', async () => {
    const p: Project = { name: 'T', voltageV: 400, frequencyHz: 50, ambientC: 40, vdLimitPct: 4, updatedAt: '', boards: [{ id: 'MDB', name: 'M', sourceKva: 1000, sourceImpedancePct: 6 }], feeders: [] };
    expect((await builtinEngine.run(p)).feeders).toEqual({});
  });
});
