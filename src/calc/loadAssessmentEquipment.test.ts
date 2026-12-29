import { describe, expect, it } from 'vitest';
import { sampleProject } from '../data/sampleProject';
import type { BuildingInfo, BuildingRoom, Project } from '../types';
import { assess, DEFAULT_TYPES, newAssessment, withGroups, type LoadAssessment } from './loadAssessment';
import { keepFigures, laLink, updateFromBuilding } from './loadAssessmentLink';
import { groupTotals, hiddenOverrides, resetOverrides, setFlatDemand, typeTotals, type LaGroup } from './loadGroups';
import { addTemplate, isStartingGroup, LOAD_TEMPLATES } from './loadTemplates';

/** Made up: two identical warehouses. One has 72 kW of equipment: 8 × 0.7 + 24 × 0.6 + 40 × 0.8 = 52 kW. */
const room = (id: string, name: string, equipmentKw: number, equipmentDemand: number, more: Partial<BuildingRoom> = {}): BuildingRoom =>
  ({ id, buildingId: 'W', levelId: 'G', name, type: 'plant', areaM2: 100, equipmentKw, equipmentDemand, ...more });
const rooms = [room('r1', 'Storage hall', 8, 0.7), room('r2', 'Loading dock', 24, 0.6), room('r3', 'Charging area', 40, 0.8)];
const withRooms = (list: BuildingRoom[], count = 2): Project => ({
  ...sampleProject, building: { buildings: [{ id: 'W', name: 'Warehouse 1', count, levels: [{ id: 'G', name: 'Ground', kind: 'ground', heightM: 6, grossM2: 2400 }] }], rooms: list } as BuildingInfo
});
const project = withRooms(rooms);
const start = (): LoadAssessment => {
  const a = withGroups(newAssessment(DEFAULT_TYPES[0], { gfaM2: 4800, floors: 1, parkingM2: 0 }));
  return { ...a, supply: { ...a.supply, pf: 0.85, coincidence: 1, sparePct: 0 } };
};
const take = (p: Project, a: LoadAssessment) => updateFromBuilding(p, a, { figures: false, schedule: false, equipment: true });
const eq = (a: LoadAssessment): LaGroup => a.groups!.find((g) => g.from === 'building')!;
const edit = (a: LoadAssessment, fn: (g: LaGroup) => LaGroup): LoadAssessment => ({ ...a, groups: a.groups!.map((g) => (g.from ? fn(g) : g)) });

describe('Equipment group on group sheets', () => {
  it('shows equipment that the assessment does not have yet, and changes nothing on its own', () => {
    const a = start(), l = laLink(project, a);
    expect(l.equipment).toEqual({ buildingKw: 144, assessmentKw: 0, differs: true, rooms: 3, buildings: 2 });
    expect(l.notice).toBe(true);
    expect(updateFromBuilding(project, a, { figures: true, schedule: true }).groups).toBe(a.groups);
  });

  it('gives the hand-worked figures: 72 kW and 61.18 kVA a building, 144 kW and 122.35 kVA for both', () => {
    const a = start(), next = take(project, a), g = eq(next);
    expect(next.groups!.slice(0, -1)).toEqual(a.groups);
    expect(g).toMatchObject({ name: 'Equipment', kind: 'units', pf: 0.85, df: 1 });
    expect(g.types).toEqual([{ id: 'bi-W', label: 'Warehouse 1', qty: 2, rows: [
      { id: 'bi-r1', label: 'Storage hall', kw: 8, uf: 0.7 }, { id: 'bi-r2', label: 'Loading dock', kw: 24, uf: 0.6 }, { id: 'bi-r3', label: 'Charging area', kw: 40, uf: 0.8 }] }]);
    expect(typeTotals(g.types[0], g).connectedKva).toBeCloseTo(84.71, 2);
    expect(typeTotals(g.types[0], g).diversifiedKva).toBeCloseTo(61.18, 2);
    expect(groupTotals(g).connectedKw).toBeCloseTo(144, 6);
    expect(groupTotals(g).diversifiedKva).toBeCloseTo(122.35, 2);
    expect(assess(next).mdKva - assess(a).mdKva).toBeCloseTo(122.35, 2);
    expect(laLink(project, next).equipment).toMatchObject({ buildingKw: 144, assessmentKw: 144, differs: false, group: 'B' });
  });

  it('counts identical rooms and floors in the item', () => {
    const g = eq(take(withRooms([room('r1', 'Workshop', 5, 0.5, { count: 3 })], 1), start()));
    expect(g.types[0].rows).toEqual([{ id: 'bi-r1', label: 'Workshop × 3', kw: 15, uf: 0.5 }]);
  });

  it('keeps the power factor, diversity, essential share and remarks at every update, never the kW or demand factor', () => {
    const mine = edit(take(project, start()), (g) => ({ ...g, pf: 0.9, df: 0.95, remarks: 'Fork lifts', types: g.types.map((t) => ({ ...t, rows: t.rows.map((r) => (r.id === 'bi-r3' ? { ...r, pf: 0.8, df: 0.6, essentialPct: 50, remarks: 'Night only' } : r)) })) }));
    const changed = withRooms([rooms[0], { ...rooms[2], name: 'Chargers', equipmentKw: 60, equipmentDemand: 0.75 }], 3);
    expect(laLink(changed, mine).equipment).toMatchObject({ buildingKw: 204, assessmentKw: 144, differs: true });
    const g = eq(take(changed, mine));
    expect(g).toMatchObject({ pf: 0.9, df: 0.95, remarks: 'Fork lifts' });
    expect(g.types).toEqual([{ id: 'bi-W', label: 'Warehouse 1', qty: 3, rows: [{ id: 'bi-r1', label: 'Storage hall', kw: 8, uf: 0.7 },
      { id: 'bi-r3', label: 'Chargers', kw: 60, uf: 0.75, pf: 0.8, df: 0.6, essentialPct: 50, remarks: 'Night only' }] }]);
  });

  it('sees equipment moved between rooms although the total is the same', () => {
    const a = take(project, start());
    const moved = withRooms([{ ...rooms[0], equipmentKw: 24, equipmentDemand: 0.6 }, { ...rooms[1], equipmentKw: 8, equipmentDemand: 0.7 }, rooms[2]]);
    expect(laLink(moved, a).equipment).toMatchObject({ buildingKw: 144, assessmentKw: 144, differs: true });
  });

  it('is removed when no room has equipment, and never leaves the assessment without a group', () => {
    const none = withRooms(rooms.map(({ equipmentKw: _k, ...r }) => r)), a = start(), taken = take(project, a);
    expect(laLink(none, taken).equipment).toMatchObject({ buildingKw: 0, assessmentKw: 144, differs: true, rooms: 0 });
    expect(take(none, taken).groups).toEqual(a.groups);
    const only = take(none, { ...taken, groups: [eq(taken)] });
    expect(only.groups).toHaveLength(1);
    expect(assess(only).connectedKw).toBe(0);
  });

  it('follows the one demand factor for all, and its own factors come back', () => {
    const flat = { ...start(), groups: setFlatDemand(start().groups!, 0.8) };
    const g = eq(take(project, flat));
    expect(groupTotals(g).demandKw).toBeCloseTo(144 * 0.8, 6);
    expect(groupTotals(setFlatDemand([g], undefined)[0]).demandKw).toBeCloseTo(104, 6);
  });

  it('stays quiet after Keep my figures until a room changes', () => {
    const kept = keepFigures(project, start());
    expect(laLink(project, kept).notice).toBe(false);
    expect(laLink(withRooms([...rooms.slice(0, 2), { ...rooms[2], equipmentKw: 41 }]), kept).notice).toBe(true);
  });

  it('does not count equipment twice when an assessment that has it moves to group sheets', () => {
    const { groups: _g, ...flat } = start();
    const had = updateFromBuilding(project, flat, { figures: false, schedule: true });
    const old: LoadAssessment = { ...had, custom: had.custom.map((c) => ({ ...c, onGenerator: true })) };
    const moved = withGroups(old);
    expect(assess(moved).mdKva).toBeCloseTo(assess(old).mdKva, 6);
    expect(assess(moved).generatorKvaRequired).toBeCloseTo(assess(old).generatorKvaRequired, 6);
    const next = take(project, moved);
    expect(assess(next).mdKva).toBeCloseTo(assess(old).mdKva, 1);
    expect(next.groups!.filter((g) => g.from === 'building')).toHaveLength(1);
    expect(eq(next).types[0].rows.map((r) => r.essentialPct)).toEqual([100, 100, 100]);
  });

  it('is not an override and not a place for templates', () => {
    const a = take(project, start()), g = eq(a);
    expect(hiddenOverrides(g, ['uf'])).toBe(0);
    expect(isStartingGroup(a.groups!)).toBe(true);
    const out = addTemplate(a.groups!, LOAD_TEMPLATES[0], { to: 'replace' });
    expect(out.groups).toHaveLength(2);
    expect(out.groups[1]).toBe(g);
    expect(resetOverrides({ ...g, from: undefined }).types[0].rows[0].uf).toBeUndefined(); // why the tab has no Reset overrides
  });
});
