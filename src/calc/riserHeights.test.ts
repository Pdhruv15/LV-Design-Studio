import { describe, expect, it } from 'vitest';
import { sampleProject } from '../data/sampleProject';
import { addG10RiserMockup } from '../model/riserMockup';
import { levelHeights, sizeRiser, type BusRiser } from './busbar';
import type { Project } from '../types';

const g10 = () => {
  const r = addG10RiserMockup(sampleProject, 'MDB-1');
  return { ...r, riser: r.project.busRisers!.find((x) => x.id === r.riserId)! };
};
const withRiser = (p: Project, riser: BusRiser): Project => ({ ...p, busRisers: p.busRisers!.map((x) => (x.id === riser.id ? riser : x)) });

describe('riser proposal A3: each floor takes its own height', () => {
  it('G+10: ground floor 4.5 m, typical floors 3.6 m: top tap-off at 36.9 m, riser 52.9 m', () => {
    const { project, riser } = g10();
    const h = levelHeights(project, riser)!;
    expect(h.map((x) => Math.round(x * 10) / 10)).toEqual([0, 4.5, 8.1, 11.7, 15.3, 18.9, 22.5, 26.1, 29.7, 33.3, 36.9]);
    const s = sizeRiser(project, riser);
    expect(s.heightsFrom).toBe('levels');
    expect(s.floors[10].heightM).toBeCloseTo(36.9, 9);
    expect(s.lengthM).toBeCloseTo(52.9, 9);
    expect(s.sections[2].lengthM).toBeCloseTo(4.5, 9); // ground → L01: the ground floor's own height
  });

  it('"One height for all" keeps the floor-to-floor height and floors before the first tap-off', () => {
    const { project, riser } = g10();
    const one = { ...riser, floorHeights: 'one' as const };
    const s = sizeRiser(withRiser(project, one), one);
    expect(s.heightsFrom).toBe('one');
    expect(s.floors[10].heightM).toBeCloseTo(10 * riser.floorHeightM, 9);
  });

  it('takes one height for all when a floor has no level', () => {
    const { project, riser, panelIds } = g10();
    const p = { ...project, boards: project.boards.map((b) => (b.id === panelIds[3] ? { ...b, level: undefined } : b)) };
    expect(levelHeights(p, riser)).toBeUndefined();
    expect(sizeRiser(p, riser).heightsFrom).toBe('one');
    expect(sizeRiser(p, riser).notes.some((n) => n.startsWith('Floor heights'))).toBe(false); // default: no note
    const chosen = { ...riser, floorHeights: 'levels' as const };
    expect(sizeRiser(withRiser(p, chosen), chosen).notes).toContain('Floor heights: a floor has no level in Building information, so one height for all is used');
  });

  it('measures from the source board\'s level', () => {
    const { project, riser, panelIds } = g10();
    const src = project.boards.find((b) => b.id === panelIds[0])!.level!;
    const p = { ...project, boards: project.boards.map((b) => (b.id === 'MDB-1' ? { ...b, level: src } : b)) };
    expect(levelHeights(p, riser)![1]).toBeCloseTo(4.5, 9);
    // A source above the tap-offs: their heights are negative, down to the ground floor.
    const top = project.boards.find((b) => b.id === panelIds[10])!.level!;
    const q = { ...project, boards: project.boards.map((b) => (b.id === 'MDB-1' ? { ...b, level: top } : b)) };
    expect(levelHeights(q, riser)!.map((x) => Math.round(x * 10) / 10)).toEqual([-36.9, -32.4, -28.8, -25.2, -21.6, -18, -14.4, -10.8, -7.2, -3.6, 0]);
  });

  it('typed floors taken from a building use their levels, repeated floors expanded', () => {
    const { project, riser, buildingId } = g10();
    const b = project.building!.buildings.find((x) => x.id === buildingId)!;
    const [ground, typical] = b.levels;
    const typed: BusRiser = { ...riser, floors: [{ id: ground.id, name: 'G', kw: 50 }, { id: typical.id, name: 'Typical', kw: 40, count: 10 }] };
    expect(levelHeights(project, typed)!.map((x) => Math.round(x * 10) / 10)).toEqual([0, 4.5, 8.1, 11.7, 15.3, 18.9, 22.5, 26.1, 29.7, 33.3, 36.9]);
    expect(levelHeights(project, { ...typed, floors: [{ id: 'nowhere', name: 'X', kw: 10 }] })).toBeUndefined();
  });
});
