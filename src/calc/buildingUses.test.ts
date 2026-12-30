import { describe, expect, it } from 'vitest';
import { sampleProject } from '../data/sampleProject';
import { buildingSummaryHtml, buildingSummaryWorkbook } from '../docs/buildingSummary';
import type { BuildingInfo, BuildingLevel, ProjectBuilding } from '../types';
import { bundleFrom, mergeBundle } from '../model/buildingPreset';
import { buildingUses, buildingUseText, DEFAULT_ROOM_TYPES, summarizeBuilding } from './building';
import { levelTakesUnits, levelTypesShown, partShown, usualRoomTypes } from './buildingTypes';

/** Made up: shops on the ground, three office floors, six floors of flats. */
const office = { typeId: 'office', use: 'Office' }, mall = { typeId: 'mall', use: 'Retail mall' };
const levels: BuildingLevel[] = [
  { id: 'B1', name: 'Basement 1', kind: 'basement', heightM: 3.5, grossM2: 900 },
  { id: 'G', name: 'Ground', kind: 'ground', heightM: 5, grossM2: 850, ...mall },
  { id: 'O', name: 'Offices', kind: 'typical', heightM: 3.9, count: 3, grossM2: 800, ...office },
  { id: 'F', name: 'Flats', kind: 'typical', heightM: 3.6, count: 6, grossM2: 750 },
  { id: 'R', name: 'Roof', kind: 'roof', heightM: 3, grossM2: 150 }
];
const block = (more: Partial<ProjectBuilding> = {}): ProjectBuilding => ({ id: 'T', name: 'Block B', typeId: 'res', use: 'Residential tower', levels, ...more });
const infoOf = (b: ProjectBuilding): BuildingInfo => ({
  buildings: [b], roomTypes: DEFAULT_ROOM_TYPES.map((t) => (t.id === 'office' ? { ...t, wPerM2: 100, demandFactor: 0.8 } : t)), rooms: [
    { id: 'r1', buildingId: 'T', levelId: 'O', name: 'Open office', type: 'office', areaM2: 560 },
    { id: 'r2', buildingId: 'T', levelId: 'O', name: 'Corridor', type: 'lobby', areaM2: 90 },
    { id: 'r3', buildingId: 'T', levelId: 'O', name: 'Toilets', type: 'toilet', areaM2: 40 },
    { id: 'r4', buildingId: 'T', levelId: 'B1', name: 'Car park', type: 'parking', areaM2: 760 }
  ]
});
const text = (b: ProjectBuilding) => buildingUseText(infoOf(b), b);

describe('buildingUses', () => {
  it('gives each use its levels and the hand-worked figures', () => {
    const b = block(), uses = buildingUses(infoOf(b), b);
    expect(uses.map((u) => [u.label, u.where, u.floors, u.grossM2])).toEqual([
      ['Residential tower', '4 to 9, basement, roof', 8, 5550], ['Office', '1 to 3', 3, 2400], ['Retail mall', 'Ground', 1, 850]]);
    // One office floor: 56 + 3.6 + 1.2 = 60.8 kW connected; 44.8 + 3.24 + 0.96 = 49 kW demand; three floors.
    expect(uses[1].connectedKw).toBeCloseTo(182.4, 6);
    expect(uses[1].demandKw).toBeCloseTo(147, 6);
    const sum = summarizeBuilding(infoOf(b), b);
    for (const k of ['floors', 'demandKw', 'connectedKw', 'roomsM2'] as const) expect(uses.reduce((s, u) => s + u[k], 0)).toBeCloseTo(sum[k], 6);
    expect(uses.reduce((s, u) => s + u.grossM2, 0)).toBe(sum.gfaFromLevels);
  });
  it('changes no load, and counts a level with the type of the building as the building', () => {
    const b = block(), plain = block({ levels: levels.map(({ typeId: _t, use: _u, ...l }) => l) });
    expect(summarizeBuilding(infoOf(b), b).demandKw).toBe(summarizeBuilding(infoOf(plain), plain).demandKw);
    const same = block({ levels: levels.map((l) => (l.id === 'F' ? { ...l, typeId: 'res', use: 'Residential tower' } : l)) });
    expect(buildingUses(infoOf(same), same)).toHaveLength(3);
  });
});

describe('the Use line', () => {
  it('names every use with its levels only when a level has its own type', () => {
    expect(text(block())).toBe('Mixed: Residential tower (levels 4 to 9), Office (1 to 3), Retail mall (Ground)');
    expect(text(block({ levels: levels.map(({ typeId: _t, use: _u, ...l }) => l) }))).toBe('Residential tower');
    expect(text(block({ levels: [levels[1], { ...levels[2], count: undefined }] }))).toBe('Mixed: Office (level 1), Retail mall (Ground)');
    expect(text(block({ levels: [levels[0], levels[2], levels[4]] }))).toBe('Office'); // the basement and roof only follow the building
  });
  it('is in the building summary, PDF and Excel', () => {
    const p = { ...sampleProject, building: infoOf(block()) }, line = 'Mixed: Residential tower (levels 4 to 9), Office (1 to 3), Retail mall (Ground)';
    expect(buildingSummaryHtml(p, ['T'])).toContain(line);
    let found = false;
    buildingSummaryWorkbook(p, ['T']).worksheets[0].eachRow((r) => { if (r.getCell(1).value === 'Use') found = r.getCell(2).value === line; });
    expect(found).toBe(true);
  });
});

describe('a level type on the page', () => {
  it('shows flats and equipment when a level needs them, never the riser', () => {
    const villa = block({ typeId: 'villa', levels: [{ ...levels[1], typeId: 'res' }, { ...levels[2], typeId: 'hosp' }] });
    expect(partShown(villa, 'units')).toBe(true);
    expect(partShown(villa, 'equipment')).toBe(true);
    expect(partShown(villa, 'riser')).toBe(false);
    expect(partShown({ ...villa, parts: { equipment: false } }, 'equipment')).toBe(false); // the user's choice wins
  });
  it('offers flats on the levels whose type has them, and wherever some are placed', () => {
    const b = block();
    expect(b.levels.map((l) => levelTakesUnits(b, l))).toEqual([true, false, false, true, true]);
    expect(levelTakesUnits(b, { ...levels[2], units: [{ unitTypeId: 'U', count: 1 }] })).toBe(true);
    expect(levelTakesUnits({ ...b, parts: { units: true } }, levels[2])).toBe(true);
  });
  it('puts the usual room types of the level first, only when level types are in use', () => {
    const b = block();
    expect(usualRoomTypes(b, 'O', DEFAULT_ROOM_TYPES)).toMatchObject({ label: 'Office' });
    expect(usualRoomTypes(b, 'O', DEFAULT_ROOM_TYPES)!.types[0].id).toBe('office');
    expect(usualRoomTypes(b, 'F', DEFAULT_ROOM_TYPES)!.label).toBe('Residential tower');
    const plain = block({ levels: levels.map(({ typeId: _t, use: _u, ...l }) => l) });
    expect(levelTypesShown(plain)).toBe(false);
    expect(usualRoomTypes(plain, 'O', DEFAULT_ROOM_TYPES)).toBeUndefined();
  });
  it('goes with the building into a preset and another project', () => {
    const { info } = mergeBundle({ buildings: [], rooms: [] }, bundleFrom(infoOf(block()), ['T']));
    expect(info.buildings[0].levels.map((l) => l.typeId)).toEqual([undefined, 'mall', 'office', undefined, undefined]);
  });
});
