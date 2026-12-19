// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import { sampleProject } from '../../data/sampleProject';
import type { DrawingSet, DrawingSheet } from '../../model/drawingSet';
import type { Feeder, Project } from '../../types';
import { sheetHtml } from './sheetRender';

/** Build a copy of sampleProject whose DB-GF1 has `count` final circuits so its under-drawing schedule table has a
 * controlled height for testing auto-sizing with a two-column legend. */
function projectWithDbCircuits(count: number): Project {
  const dbFeeders = sampleProject.feeders.filter((f) => f.boardId === 'DB-GF1');
  const template = dbFeeders[0];
  const others = sampleProject.feeders.filter((f) => f.boardId !== 'DB-GF1');
  const phases = ['R', 'Y', 'B'] as const;
  const generated: Feeder[] = Array.from({ length: count }, (_, i) => ({
    ...template,
    id: `DB-GF1-C${i + 1}`,
    name: `Circuit ${i + 1}`,
    room: `Room ${i + 1}`,
    phase: phases[i % 3],
    way: Math.floor(i / 3) + 1
  }));
  return { ...sampleProject, feeders: [...others, ...generated] };
}

describe('sheet auto-size with two-column legend and under-drawing schedule', () => {
  it('keeps reserveH when legendCols is 2 instead of shrinking paper size back to A3', async () => {
    const project = projectWithDbCircuits(30);
    const s: DrawingSheet = {
      id: 'b1',
      number: 'E-DB-001',
      title: 'DB-GF1 SINGLE LINE DIAGRAM',
      kind: 'board',
      boards: ['DB-GF1'],
      size: 'auto',
      schedule: true,
      furniture: { legendCols: 2 }
    };
    const set: DrawingSet = { prefix: 'E-SLD-', sheets: [s] };
    const result = await sheetHtml(project, set, s);
    expect(result).toBeDefined();
    // 30 circuits need ~169 mm for the schedule table; on A3 (229 mm body) that leaves ~60 mm (< 406 * 0.2 = 81.2 mm),
    // so auto-size must promote to A2 (or larger) even when cols === 2.
    expect(result!.size).not.toBe('A3');
    expect(result!.fits).toBe(true);
  });

  it('promotes to A1 when a very large schedule plus two-column legend exceeds A2 height', async () => {
    const project = projectWithDbCircuits(60);
    const s: DrawingSheet = {
      id: 'b2',
      number: 'E-DB-002',
      title: 'DB-GF1 SINGLE LINE DIAGRAM',
      kind: 'board',
      boards: ['DB-GF1'],
      size: 'auto',
      schedule: true,
      furniture: { legendCols: 2 }
    };
    const set: DrawingSet = { prefix: 'E-SLD-', sheets: [s] };
    const result = await sheetHtml(project, set, s);
    expect(result).toBeDefined();
    // 60 circuits need ~301 mm for the schedule table; A2 (352 mm) leaves only ~51 mm (< 81.2 mm), so A1 is required.
    expect(result!.size).toBe('A1');
    expect(result!.fits).toBe(true);
  });
});
