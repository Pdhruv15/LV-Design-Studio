import { describe, expect, it } from 'vitest';
import type { BuildingInfo, ProjectBuilding } from '../types';
import { DEFAULT_ROOM_TYPES, summarizeBuilding } from './building';
import {
  BUILDING_TYPES,
  EXTRA_ROOM_TYPES,
  buildingTypesFromRows,
  buildingTypesOf,
  buildingTypesToRows,
  findBuildingType,
  newBuildingOfType,
  partShown,
  validateBuildingType,
  withRoomTypesFor,
  type BuildingType
} from './buildingTypes';
import { DEFAULT_TYPES } from './loadAssessment';

describe('built-in building types', () => {
  it('lists the ten built-in types in order with valid room types and load assessment ids', () => {
    expect(BUILDING_TYPES.map((t) => t.id)).toEqual([
      'villa', 'villas', 'res', 'office', 'hotel', 'mall', 'school', 'hosp', 'wh', 'other'
    ]);
    const allRoomIds = new Set([...DEFAULT_ROOM_TYPES, ...EXTRA_ROOM_TYPES].map((r) => r.id));
    const allLaIds = new Set(DEFAULT_TYPES.map((t) => t.id));
    for (const bt of BUILDING_TYPES) {
      for (const rt of bt.roomTypes) expect(allRoomIds.has(rt)).toBe(true);
      if (bt.laTypeId !== undefined) expect(allLaIds.has(bt.laTypeId)).toBe(true);
    }
    expect(findBuildingType('other')!.laTypeId).toBeUndefined();
    expect(findBuildingType('other')!.roomTypes).toEqual([]);
  });

  it('defines EXTRA_ROOM_TYPES with placeholder densities and laSpace mappings', () => {
    expect(EXTRA_ROOM_TYPES).toEqual([
      { id: 'class', label: 'Classroom', wPerM2: 60, demandFactor: 0.8, lux: 500, laSpace: 'class' },
      { id: 'ward', label: 'Ward / patient room', wPerM2: 90, demandFactor: 0.8, lux: 300, laSpace: 'ward' },
      { id: 'theatre', label: 'Operating / ICU', wPerM2: 250, demandFactor: 0.8, lux: 1000, laSpace: 'theatre' },
      { id: 'hall', label: 'Warehouse hall', wPerM2: 15, demandFactor: 0.8, lux: 200, laSpace: 'store' }
    ]);
  });

  it('matches villa and villas defaults and hotel vs office typical height', () => {
    const villa = findBuildingType('villa')!;
    const villas = findBuildingType('villas')!;
    expect(villas.parts).toEqual(villa.parts);
    expect(villas.levels).toEqual(villa.levels);
    expect(villas.roomTypes).toEqual(villa.roomTypes);
    expect(villas.laTypeId).toBe(villa.laTypeId);

    const office = findBuildingType('office')!;
    const hotel = findBuildingType('hotel')!;
    expect(office.unitsLabel).toBe('Tenants');
    expect(hotel.unitsLabel).toBeUndefined();
    expect(office.levels[2]).toMatchObject({ kind: 'typical', heightM: 3.9, count: 5 });
    expect(hotel.levels[2]).toMatchObject({ kind: 'typical', heightM: 3.6, count: 5 });
  });
});

describe('buildingTypesOf and findBuildingType', () => {
  const custom: BuildingType = {
    id: 'mosque',
    label: 'Mosque',
    parts: [],
    levels: [{ name: 'Ground', kind: 'ground', heightM: 6.0 }],
    roomTypes: ['lobby', 'toilet']
  };
  const overrideOffice: BuildingType = {
    id: 'office',
    label: 'Custom Office',
    parts: ['units', 'riser'],
    unitsLabel: 'Suites',
    levels: [{ name: 'Ground', kind: 'ground', heightM: 5.0 }],
    roomTypes: ['office']
  };

  it('replaces built-in types in place and inserts new own types before "other"', () => {
    const list = buildingTypesOf([overrideOffice, custom]);
    const ids = list.map((t) => t.id);
    expect(ids.indexOf('office')).toBe(3);
    expect(list[3].label).toBe('Custom Office');
    expect(ids[ids.length - 2]).toBe('mosque');
    expect(ids[ids.length - 1]).toBe('other');

    expect(findBuildingType('office', [overrideOffice])!.label).toBe('Custom Office');
    expect(findBuildingType('mosque', [custom])!.label).toBe('Mosque');
    expect(findBuildingType(undefined)).toBeUndefined();
    expect(findBuildingType('missing')).toBeUndefined();
  });

  it('copies arrays and objects on output so caller edits cannot mutate built-ins or input', () => {
    const list = buildingTypesOf([custom]);
    list[0].parts.push('riser');
    list[0].levels[0].heightM = 99;
    list[0].roomTypes.push('plant');
    list.find((t) => t.id === 'mosque')!.roomTypes.push('office');

    expect(BUILDING_TYPES[0].parts).toEqual([]);
    expect(BUILDING_TYPES[0].levels[0].heightM).toBe(4.0);
    expect(BUILDING_TYPES[0].roomTypes).not.toContain('plant');
    expect(custom.roomTypes).toEqual(['lobby', 'toilet']);

    const found = findBuildingType('res')!;
    found.parts.pop();
    expect(findBuildingType('res')!.parts).toEqual(['units', 'riser']);
  });
});

describe('partShown', () => {
  const baseVilla: ProjectBuilding = {
    id: 'V1',
    name: 'Villa 1',
    typeId: 'villa',
    levels: [{ id: 'V1-L1', name: 'Ground', kind: 'ground', heightM: 4 }]
  };

  it('keeps units and riser visible and equipment hidden on older projects without typeId', () => {
    const legacy: ProjectBuilding = { id: 'B1', name: 'Old tower', levels: [{ id: 'L1', name: 'Ground', kind: 'ground', heightM: 4 }] };
    expect(partShown(legacy, 'units')).toBe(true);
    expect(partShown(legacy, 'riser')).toBe(true);
    expect(partShown(legacy, 'equipment')).toBe(false);

    const unknown: ProjectBuilding = { ...legacy, typeId: 'deleted-type' };
    expect(partShown(unknown, 'units')).toBe(true);
    expect(partShown(unknown, 'riser')).toBe(true);
    expect(partShown(unknown, 'equipment')).toBe(false);
  });

  it('follows priority: existing data > user choice > type parts', () => {
    expect(partShown(baseVilla, 'units')).toBe(false);
    expect(partShown(baseVilla, 'riser')).toBe(false);
    expect(partShown(baseVilla, 'equipment')).toBe(false);

    const withUnits: ProjectBuilding = {
      ...baseVilla,
      levels: [{ ...baseVilla.levels[0], units: [{ unitTypeId: 'U1', count: 2 }] }]
    };
    expect(partShown(withUnits, 'units')).toBe(true);
    expect(partShown({ ...withUnits, parts: { units: false } }, 'units')).toBe(true); // data is never hidden

    const withRiser: ProjectBuilding = { ...baseVilla, riser: { horizontalM: 0 } };
    expect(partShown(withRiser, 'riser')).toBe(true);
    expect(partShown({ ...baseVilla, riser: {} }, 'riser')).toBe(false);
    expect(partShown({ ...withRiser, parts: { riser: false } }, 'riser')).toBe(true);
    expect(partShown({ ...baseVilla, typeId: 'hosp', parts: { riser: false } }, 'riser')).toBe(false);

    expect(partShown({ ...baseVilla, parts: { equipment: true } }, 'equipment')).toBe(true);

    const hosp: ProjectBuilding = { ...baseVilla, typeId: 'hosp' };
    expect(partShown(hosp, 'units')).toBe(false);
    expect(partShown(hosp, 'riser')).toBe(true);
    expect(partShown(hosp, 'equipment')).toBe(true);

    const ownVilla: BuildingType = { ...findBuildingType('villa')!, parts: ['equipment'] };
    expect(partShown(baseVilla, 'equipment', [ownVilla])).toBe(true);
  });
});

describe('newBuildingOfType', () => {
  it('starts with the floors people expect of the type', () => {
    const floors = (id: string) => { const b = newBuildingOfType('B', 'B', findBuildingType(id)!); return summarizeBuilding({ buildings: [b], rooms: [] }, b).description; };
    expect(['villa', 'villas', 'res', 'office', 'mall', 'school', 'hosp', 'wh'].map(floors)).toEqual(['G + 1 + R', 'G + 1 + R', 'B + G + 10 + R', 'B + G + 5 + R', 'B + G + 1 + R', 'G + 2 + R', 'B + G + 3 + R', 'G']);
  });

  it('sets typeId, use label, sequential level ids, and count only when above 1', () => {
    const res = findBuildingType('res')!;
    const b = newBuildingOfType('T1', 'Tower 1', res);
    expect(b).toEqual({
      id: 'T1',
      name: 'Tower 1',
      typeId: 'res',
      use: 'Residential tower',
      levels: [
        { id: 'T1-L1', name: 'Basement 1', kind: 'basement', heightM: 3.5 },
        { id: 'T1-L2', name: 'Ground', kind: 'ground', heightM: 4.5 },
        { id: 'T1-L3', name: 'Typical floors', kind: 'typical', heightM: 3.6, count: 10 },
        { id: 'T1-L4', name: 'Roof', kind: 'roof', heightM: 3.0 }
      ]
    });
    expect('count' in b.levels[0]).toBe(false);

    const singleCountType: BuildingType = {
      id: 'one',
      label: 'Single',
      parts: [],
      levels: [{ name: 'Typical', kind: 'typical', heightM: 3.5, count: 1 }],
      roomTypes: []
    };
    const b2 = newBuildingOfType('S1', 'Solo', singleCountType);
    expect('count' in b2.levels[0]).toBe(false);
  });
});

describe('withRoomTypesFor', () => {
  it('returns the same object when no room types are missing', () => {
    const info: BuildingInfo = { buildings: [], rooms: [] };
    expect(withRoomTypesFor(info, findBuildingType('villa')!)).toBe(info);
    expect(withRoomTypesFor(info, findBuildingType('other')!)).toBe(info);
  });

  it('adds missing room types from DEFAULT_ROOM_TYPES and EXTRA_ROOM_TYPES without changing existing ones', () => {
    const customOffice = { id: 'office', label: 'My Office', wPerM2: 123, demandFactor: 0.9 };
    const info: BuildingInfo = { buildings: [], rooms: [], roomTypes: [customOffice] };
    const next = withRoomTypesFor(info, findBuildingType('school')!);

    expect(next).not.toBe(info);
    expect(info.roomTypes).toHaveLength(1);
    expect(next.roomTypes!.find((t) => t.id === 'office')).toEqual(customOffice);
    expect(next.roomTypes!.find((t) => t.id === 'class')).toEqual(EXTRA_ROOM_TYPES[0]);
    expect(next.roomTypes!.map((t) => t.id)).toEqual(['office', 'class', 'lobby', 'toilet', 'gym', 'store', 'plant']);
    expect(withRoomTypesFor(next, findBuildingType('school')!)).toBe(next);

    // Mutating output does not affect EXTRA_ROOM_TYPES.
    next.roomTypes!.find((t) => t.id === 'class')!.wPerM2 = 999;
    expect(EXTRA_ROOM_TYPES[0].wPerM2).toBe(60);
  });

  it('skips unknown room type ids and returns the same object if nothing else is missing', () => {
    const info: BuildingInfo = { buildings: [], rooms: [] };
    const customType: BuildingType = {
      id: 'x',
      label: 'X',
      parts: [],
      levels: [{ name: 'Ground', kind: 'ground', heightM: 4 }],
      roomTypes: ['office', 'does-not-exist']
    };
    expect(withRoomTypesFor(info, customType)).toBe(info);
  });
});

describe('validateBuildingType', () => {
  const validInput = {
    label: 'Clinic / Day Centre',
    parts: ['riser', 'equipment'],
    unitsLabel: 'Clinics',
    levels: [
      { name: 'Ground', kind: 'ground', heightM: 4.2 },
      { name: 'Upper', kind: 'typical', heightM: 3.8, count: 3 }
    ],
    roomTypes: ['ward', 'office'],
    laTypeId: 'hosp'
  };

  it('generates a slug id from the label, deduplicates against taken, and preserves non-Latin letters', () => {
    const r1 = validateBuildingType(validInput);
    expect(r1.errors).toEqual([]);
    expect(r1.type?.id).toBe('clinic-day-centre');

    const r2 = validateBuildingType(validInput, ['clinic-day-centre', 'clinic-day-centre-2']);
    expect(r2.errors).toEqual([]);
    expect(r2.type?.id).toBe('clinic-day-centre-3');

    const ar = validateBuildingType({ ...validInput, label: 'برج سكني' });
    expect(ar.errors).toEqual([]);
    expect(ar.type?.id).toBe('برج-سكني');

    const arDup = validateBuildingType({ ...validInput, label: 'برج سكني' }, ['برج-سكني']);
    expect(arDup.errors).toEqual([]);
    expect(arDup.type?.id).toBe('برج-سكني-2');

    const sym = validateBuildingType({ ...validInput, label: '!!!' });
    expect(sym.errors).toEqual([]);
    expect(sym.type?.id).toBe('type');
  });

  it('reports plain English errors naming the level and rejects invalid fields', () => {
    const res = validateBuildingType({
      label: '   ',
      parts: ['riser', 'solar'],
      levels: [
        { name: 'Ground', kind: 'ground', heightM: 0, count: 2 },
        { name: 'Mezzanine', kind: 'bogus', heightM: Number.POSITIVE_INFINITY, count: 1.5 },
        { name: '', kind: 'typical', heightM: -2, count: 0 }
      ]
    });
    expect(res.type).toBeUndefined();
    expect(res.errors.some((e) => e === 'Name is required.')).toBe(true);
    expect(res.errors.some((e) => /solar/.test(e))).toBe(true);
    expect(res.errors.some((e) => e.includes('Ground') && /height/i.test(e))).toBe(true);
    expect(res.errors.some((e) => e.includes('Ground') && /typical/i.test(e))).toBe(true);
    expect(res.errors.some((e) => e.includes('Mezzanine') && /kind/i.test(e))).toBe(true);
    expect(res.errors.some((e) => e.includes('Mezzanine') && /height/i.test(e))).toBe(true);
    expect(res.errors.some((e) => e.includes('Mezzanine') && /floors/i.test(e))).toBe(true);
    expect(res.errors.some((e) => e.includes('Level 3') && /name/i.test(e))).toBe(true);

    const noLevels = validateBuildingType({ label: 'Empty', parts: [], levels: [] });
    expect(noLevels.type).toBeUndefined();
    expect(noLevels.errors.some((e) => /level/i.test(e))).toBe(true);
  });

  it('allows count 1 on non-typical levels and omits it from output', () => {
    const res = validateBuildingType({
      label: 'Simple',
      levels: [{ name: 'Ground', kind: 'ground', heightM: 4, count: 1 }]
    });
    expect(res.errors).toEqual([]);
    expect(res.type?.levels[0]).toEqual({ name: 'Ground', kind: 'ground', heightM: 4 });
  });

  it('keeps a repeated room type once', () => {
    expect(validateBuildingType({ ...validInput, roomTypes: ['ward', 'office', 'ward '] }).type?.roomTypes).toEqual(['ward', 'office']);
  });

  it('never throws on malformed input', () => {
    for (const bad of [null, undefined, 42, 'villa', [], { label: 123, parts: 'riser', levels: [null, 5] }]) {
      const res = validateBuildingType(bad);
      expect(res.type).toBeUndefined();
      expect(res.errors.length).toBeGreaterThan(0);
    }
  });
});

describe('BuildingTypes.xlsx rows', () => {
  const mosque: BuildingType = {
    id: 'mosque', label: 'Mosque', parts: ['riser'], laTypeId: 'office', roomTypes: ['toilet', 'prayer-hall'],
    levels: [{ name: 'Ground', kind: 'ground', heightM: 5 }, { name: 'Upper', kind: 'typical', heightM: 4, count: 2 }],
    ownRooms: [{ id: 'prayer-hall', label: 'Prayer hall', wPerM2: 0, demandFactor: 0.8 }]
  };
  const read = (rows: Record<string, unknown>[]) => { const bad: string[] = []; return { types: buildingTypesFromRows(rows.map((r, i) => ({ _row: i + 2, ...r })), [], (_r, why) => bad.push(why)), bad }; };

  it('reads back what it wrote, a value not set staying not set', () => {
    const rows = buildingTypesToRows([mosque]);
    expect(rows.length).toBe(4);
    expect(rows[3]).toMatchObject({ name: 'Prayer hall', wPerM2: '', demandFactor: 0.8 });
    const { types, bad } = read(rows);
    expect(bad).toEqual([]);
    expect(types[0]).toMatchObject({ label: 'Mosque', parts: ['riser'], laTypeId: 'office', roomTypes: mosque.roomTypes, ownRooms: [{ id: 'prayer-hall', wPerM2: 0, demandFactor: 0.8 }] });
    expect(types[0].levels).toMatchObject(mosque.levels);
  });

  it('says what is wrong with a row and keeps the good types', () => {
    const { types, bad } = read([...buildingTypesToRows([mosque]), { type: 'Kiosk', row: 'Shelf', name: 'x' }, { type: 'Depot', row: 'Level', name: 'Ground', kind: 'Ground', heightM: 0 }]);
    expect(types.map((t) => t.label)).toEqual(['Mosque']);
    expect(bad.length).toBe(2);
    expect(bad[1]).toContain('Depot');
  });
});

describe('the equipment part', () => {
  it('stays on when a room of the building has equipment', () => {
    const b = { ...newBuildingOfType('B', 'B', findBuildingType('villa')!), parts: { equipment: false } };
    const room = { id: 'R1', buildingId: 'B', levelId: 'B-L1', name: 'Room', type: 'store', areaM2: 10 };
    expect(partShown(b, 'equipment', undefined, [room])).toBe(false);
    expect(partShown(b, 'equipment', undefined, [{ ...room, buildingId: 'C', equipmentKw: 5 }])).toBe(false);
    expect(partShown(b, 'equipment', undefined, [{ ...room, equipmentKw: 5 }])).toBe(true);
    expect(partShown(newBuildingOfType('W', 'W', findBuildingType('wh')!), 'equipment')).toBe(true);
  });
});
