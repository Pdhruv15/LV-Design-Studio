import { describe, expect, it } from 'vitest';
import { sampleProject } from '../data/sampleProject';
import { addMvSource, nextMvSourceId, removeMvSource, updateMvSource } from './hvSupply';
import type { Project } from '../types';

const base: Project = { ...sampleProject, mvSources: undefined };

describe('hvSupply: MV sources model edits', () => {
  it('nextMvSourceId returns the next free MVS-n id', () => {
    expect(nextMvSourceId(base)).toBe('MVS-1');
    const p1 = addMvSource(base, 'generator');
    expect(p1.mvSources![0].id).toBe('MVS-1');
    expect(nextMvSourceId(p1)).toBe('MVS-2');
    const p2 = addMvSource(p1, 'pv');
    const pGap = removeMvSource(p2, 'MVS-1');
    expect(nextMvSourceId(pGap)).toBe('MVS-1');
  });

  it('addMvSource sets defaults and sequential names per kind', () => {
    let p = addMvSource(base, 'generator');
    p = addMvSource(p, 'pv');
    p = addMvSource(p, 'wind');
    p = addMvSource(p, 'battery');
    p = addMvSource(p, 'other');
    p = addMvSource(p, 'generator');

    expect(p.mvSources).toEqual([
      { id: 'MVS-1', name: 'Genset 1', kind: 'generator', kva: 2000, units: 1, xdPct: 15 },
      { id: 'MVS-2', name: 'PV 1', kind: 'pv', kva: 1000 },
      { id: 'MVS-3', name: 'Wind 1', kind: 'wind', kva: 2000 },
      { id: 'MVS-4', name: 'BESS 1', kind: 'battery', kva: 1000 },
      { id: 'MVS-5', name: 'Source 1', kind: 'other', kva: 1000 },
      { id: 'MVS-6', name: 'Genset 2', kind: 'generator', kva: 2000, units: 1, xdPct: 15 },
    ]);
  });

  it('updateMvSource patches fields and cleans undefined / empty / NaN values', () => {
    const p0 = addMvSource(base, 'pv');
    const p1 = updateMvSource(p0, 'MVS-1', {
      name: 'Solar Plant',
      kva: 5000,
      section: 'B',
      gridForming: true,
      faultMultiple: 1.2,
      stepUp: { kva: 5500, zPct: 6, lvKv: 0.69 },
    });
    expect(p1.mvSources![0]).toEqual({
      id: 'MVS-1',
      name: 'Solar Plant',
      kind: 'pv',
      kva: 5000,
      section: 'B',
      gridForming: true,
      faultMultiple: 1.2,
      stepUp: { kva: 5500, zPct: 6, lvKv: 0.69 },
    });

    const p2 = updateMvSource(p1, 'MVS-1', {
      gridForming: undefined,
      faultMultiple: Number.NaN,
      stepUp: undefined,
      gridSourceId: '',
    });
    expect(p2.mvSources![0]).toEqual({
      id: 'MVS-1',
      name: 'Solar Plant',
      kind: 'pv',
      kva: 5000,
      section: 'B',
    });
    expect('gridForming' in p2.mvSources![0]).toBe(false);
    expect('faultMultiple' in p2.mvSources![0]).toBe(false);
    expect('stepUp' in p2.mvSources![0]).toBe(false);
    expect('gridSourceId' in p2.mvSources![0]).toBe(false);
  });

  it('removeMvSource removes a row and drops mvSources when empty', () => {
    const p = addMvSource(addMvSource(base, 'generator'), 'pv');
    const oneLeft = removeMvSource(p, 'MVS-1');
    expect(oneLeft.mvSources).toHaveLength(1);
    expect(oneLeft.mvSources![0].id).toBe('MVS-2');

    const empty = removeMvSource(oneLeft, 'MVS-2');
    expect(empty.mvSources).toBeUndefined();
    expect('mvSources' in empty).toBe(false);
  });
});
