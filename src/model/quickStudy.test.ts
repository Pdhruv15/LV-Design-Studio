import { describe, expect, it } from 'vitest';
import { newProject, type Feeder, type Project } from '../types';
import { applyStartLevel } from './startLevel';
import { buildQuickStudy, copyNetwork, QUICK_STUDIES, type QuickStudySpec } from './quickStudy';

const spec = (s: Partial<QuickStudySpec>): QuickStudySpec => ({ name: ' Substation B ', voltageV: 400, start: 'grid', ...s });
const feeder = (f: Partial<Feeder>): Feeder => ({ id: 'F', boardId: 'MDB-1', name: 'x', loadKw: 10, demandFactor: 1, powerFactor: 0.9, lengthM: 20, cableCsaMm2: 35, cores: 4, breakerRatingA: 63, breakerIcuKa: 10, ...f });

/** A full project: grid start, a sub-board with its cable, a load circuit, a motor, with devices and design data. */
function fullProject(): Project {
  const p = applyStartLevel(newProject('Villa'), { level: 'shortCircuit' });
  const mdb = { ...p.boards[0], incomerDevice: 'ACB' as const, incomerBreaker: { icuKa: 50 }, earthing: { pits: 2 }, location: 'Room 1', protection: { relays: [] } };
  const sm = { ...mdb, id: 'SMDB-1', name: 'SMDB 1', upstreamId: 'MDB-1', kind: 'SMDB' as const };
  return {
    ...p, purpose: undefined, boards: [mdb, sm],
    feeders: [
      feeder({ id: 'F1', name: 'To SMDB-1', feedsBoardId: 'SMDB-1', breakerType: 'MCCB', breakerClearingS: 0.1 }),
      feeder({ id: 'F2', boardId: 'SMDB-1', name: 'Lights', loadType: 'lighting' }),
      feeder({ id: 'F3', boardId: 'SMDB-1', name: 'Pump', loadType: 'motor' })
    ],
    earthingPlan: { pits: [] } as unknown as Project['earthingPlan']
  };
}

describe('quick study', () => {
  it('lists three studies, all ready', () => {
    expect(QUICK_STUDIES.map((s) => [s.label, s.ready])).toEqual([['Short circuit', true], ['Voltage drop', true], ['Motor starting', true]]);
  });

  it('a motor starting study builds the same start network with the purpose motorStarting, for every start', () => {
    const grid = buildQuickStudy(newProject('x'), spec({ study: 'motorStarting' }));
    expect(grid).toMatchObject({ purpose: 'motorStarting', name: 'Substation B', voltageV: 400 });
    expect(grid.gridSources).toHaveLength(1);
    expect(grid.boards).toHaveLength(1);
    expect(grid.boards[0].sourceKva).toBeGreaterThan(0);
    expect(grid.feeders).toEqual([]);
    expect(buildQuickStudy(newProject('x'), spec({ study: 'motorStarting', start: 'lvSupply' })).purpose).toBe('motorStarting');
    expect(buildQuickStudy(newProject('x'), spec({ study: 'motorStarting', start: 'copy' }), fullProject()).purpose).toBe('motorStarting');
  });

  it('a voltage drop study builds the same start network with the purpose voltageDrop, for every start', () => {
    const grid = buildQuickStudy(newProject('x'), spec({ study: 'voltageDrop' }));
    expect(grid).toMatchObject({ purpose: 'voltageDrop', name: 'Substation B', voltageV: 400 });
    expect(grid.gridSources).toHaveLength(1);
    expect(grid.boards).toHaveLength(1);
    expect(grid.boards[0].sourceKva).toBeGreaterThan(0);
    expect(buildQuickStudy(newProject('x'), spec({ study: 'voltageDrop', start: 'lvSupply' })).purpose).toBe('voltageDrop');
    expect(buildQuickStudy(newProject('x'), spec({ study: 'voltageDrop', start: 'copy' }), fullProject()).purpose).toBe('voltageDrop');
    expect(buildQuickStudy(newProject('x'), spec({ study: 'shortCircuit' })).purpose).toBe('shortCircuit');
  });

  it('grid start: source, RMU, transformer and main board, name and voltage as chosen, no brief or folder', () => {
    const p = buildQuickStudy(newProject('x'), spec({}));
    expect(p).toMatchObject({ purpose: 'shortCircuit', name: 'Substation B', voltageV: 400 });
    expect(p.gridSources).toHaveLength(1);
    expect(p.boards).toHaveLength(1);
    expect(p.boards[0]).toMatchObject({ id: 'MDB-1' });
    expect(p.boards[0].sourceKva).toBeGreaterThan(0);
    expect(p.boards[0].rmu).toBeTruthy();
    expect(p.brief).toBeUndefined();
    expect(p.folder).toBeUndefined();
  });

  it('LV supply start: a source with the declared fault level and no transformer', () => {
    const p = buildQuickStudy(newProject('x'), spec({ start: 'lvSupply', faultKa: 36 }));
    expect(p.purpose).toBe('shortCircuit');
    expect(p.boards).toHaveLength(1);
    expect(p.boards[0].sourceKva).toBeUndefined();
    expect(p.boards[0].supply?.faultKa).toBe(36);
    expect(p.gridSources ?? []).toHaveLength(0);
  });

  it('copy start: sources, transformers, boards and cables only', () => {
    const from = fullProject();
    const p = buildQuickStudy(newProject('x'), spec({ start: 'copy' }), from);
    expect(p).toMatchObject({ purpose: 'shortCircuit', name: 'Substation B', voltageV: 400 });
    expect(p.boards.map((b) => b.id)).toEqual(['MDB-1', 'SMDB-1']);
    expect(p.gridSources).toEqual(from.gridSources);
    expect(p.boards[0].sourceKva).toBe(from.boards[0].sourceKva);
    expect(p.feeders.map((f) => f.id)).toEqual(['F1', 'F3']); // the board cable and the motor; not the lighting circuit
    for (const b of p.boards) for (const k of ['incomerDevice', 'incomerBreaker', 'earthing', 'location', 'protection'] as const) expect(b[k]).toBeUndefined();
    for (const f of p.feeders) for (const k of ['breakerType', 'breakerClearingS'] as const) expect(f[k]).toBeUndefined();
    expect(p.earthingPlan).toBeUndefined();
    expect(p.id).not.toBe(from.id);
    expect(p.boards[0].uid).toBeTruthy();
    expect(p.boards[0].uid).not.toBe(from.boards[0].uid);
    expect(from.boards[0].incomerDevice).toBe('ACB'); // the source project is untouched
  });

  it('copy without a project is refused', () => {
    expect(() => buildQuickStudy(newProject('x'), spec({ start: 'copy' }))).toThrow(/Choose a project/);
    expect(copyNetwork(newProject('x'), fullProject()).boards).toHaveLength(2);
  });
});
