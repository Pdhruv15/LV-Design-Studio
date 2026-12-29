import { describe, expect, it } from 'vitest';
import { sampleProject } from '../data/sampleProject';
import {
  buildingCount,
  builtUpAreaOf,
  carParkAreaOf,
  floorsOf,
  newBuilding,
  roomLoad,
  spaceAreasFromRooms,
  summarizeBuilding,
  unitRoomLoads
} from './building';
import {
  applyRiserLengths,
  floorLoads,
  generateBuildingDbs,
  plannedDbs,
  roomDensities,
  unitLoads
} from './buildingDesign';
import { buildDashboard } from './dashboard';
import { buildingFigures, DEFAULT_TYPES, newAssessment, rowsFromRooms } from './loadAssessment';
import { laLink } from './loadAssessmentLink';
import { conceptToDesign } from './loadAssessmentProgress';
import { scheduleCircuits } from './loadSchedule';
import { areaLoad, emptyPlan } from './spacePlan';
import type { BuildingInfo, Project, ProjectBuilding } from '../types';

// 12 identical villas (B + G + 1st) and 1 clubhouse (G + R).
const villa: ProjectBuilding = {
  id: 'V1',
  name: 'Villa',
  count: 12,
  buaM2: 400,
  riser: { horizontalM: 15, perDbM: 10 },
  levels: [
    { id: 'V1-B', name: 'Basement', kind: 'basement', heightM: 3, grossM2: 50 },
    { id: 'V1-G', name: 'Ground', kind: 'ground', heightM: 4, grossM2: 200 },
    { id: 'V1-1', name: 'First', kind: 'typical', heightM: 3.5, grossM2: 150, count: 1 }
  ]
};

const clubhouse: ProjectBuilding = {
  id: 'CLB',
  name: 'Clubhouse',
  buaM2: 600,
  riser: { horizontalM: 10, perDbM: 10 },
  levels: [
    { id: 'CLB-G', name: 'Ground', kind: 'ground', heightM: 4.5, grossM2: 500 },
    { id: 'CLB-R', name: 'Roof', kind: 'roof', heightM: 3, grossM2: 100 }
  ]
};

const compoundInfo: BuildingInfo = {
  buildings: [villa, clubhouse],
  rooms: [
    { id: 'RV1', buildingId: 'V1', levelId: 'V1-G', name: 'Villa ground', type: 'villa', areaM2: 180 },
    { id: 'RV2', buildingId: 'V1', levelId: 'V1-1', name: 'Villa first', type: 'villa', areaM2: 120 },
    { id: 'RV3', buildingId: 'V1', levelId: 'V1-B', name: 'Garage', type: 'parking', areaM2: 40 },
    { id: 'RC1', buildingId: 'CLB', levelId: 'CLB-G', name: 'Gym', type: 'gym', areaM2: 300 },
    { id: 'RC2', buildingId: 'CLB', levelId: 'CLB-G', name: 'Lobby', type: 'lobby', areaM2: 100 }
  ]
};

const compoundProject: Project = {
  ...sampleProject,
  info: { ...sampleProject.info, builtUpAreaM2: undefined },
  building: compoundInfo,
  loadAssessment: newAssessment(DEFAULT_TYPES[1], { gfaM2: 4800, floors: 2, parkingM2: 480 }, { types: [] })
};

describe('buildingCount normalisation', () => {
  const b = (count?: number): ProjectBuilding => ({ ...newBuilding('B'), ...(count !== undefined ? { count } : {}) });

  it('handles missing, 1, 0, negative, fractional and non-finite quantities', () => {
    expect(buildingCount(b())).toBe(1);
    expect(buildingCount(b(1))).toBe(1);
    expect(buildingCount(b(0))).toBe(1);
    expect(buildingCount(b(-4))).toBe(1);
    expect(buildingCount(b(2.6))).toBe(3);
    expect(buildingCount(b(2.4))).toBe(2);
    expect(buildingCount(b(12))).toBe(12);
    expect(buildingCount(b(Number.NaN))).toBe(1);
    expect(buildingCount(b(Number.POSITIVE_INFINITY))).toBe(1);
    expect(buildingCount(b(Number.NEGATIVE_INFINITY))).toBe(1);
  });
});

describe('12 identical villas + 1 clubhouse: hand-worked numbers', () => {
  it('keeps per-building summaries, roomLoad, carParkAreaOf and floorsOf for ONE building', () => {
    const s = summarizeBuilding(compoundInfo, villa);
    expect(s.floors).toBe(3);
    expect(s.aboveGround).toBe(2);
    expect(s.gfaM2).toBe(400);
    expect(s.buaM2).toBe(400);
    expect(s.roomsM2).toBe(340);
    // 180×70 + 120×70 + 40×10 = 12.6 + 8.4 + 0.4 = 21.4 kW; demand = 8.82 + 5.88 + 0.36 = 15.06 kW
    expect(s.connectedKw).toBeCloseTo(21.4, 6);
    expect(s.demandKw).toBeCloseTo(15.06, 6);

    const rl = roomLoad(compoundInfo, compoundInfo.rooms[0]);
    expect(rl.total).toBe(1);
    expect(rl.areaM2).toBe(180);
    expect(rl.connectedKw).toBeCloseTo(12.6, 6);
    expect(rl.demandKw).toBeCloseTo(8.82, 6);

    expect(carParkAreaOf(compoundInfo, villa)).toBe(40);
    expect(floorsOf(compoundInfo, villa).map((f) => f.tag)).toEqual(['B1', 'G', 'L01']);
  });

  it('multiplies builtUpAreaOf and spaceAreasFromRooms by building quantity', () => {
    // 12 × 400 + 1 × 600 = 5400 m²
    expect(builtUpAreaOf(compoundProject)).toBe(5400);

    const plan = spaceAreasFromRooms(compoundInfo, emptyPlan());
    const byId = (id: string) => plan.areas.find((a) => a.id === id)!;
    expect(byId('room-RV1')).toMatchObject({ name: 'Villa ground ×12', areaM2: 2160, use: 'villa' });
    expect(byId('room-RV2')).toMatchObject({ name: 'Villa first ×12', areaM2: 1440, use: 'villa' });
    expect(byId('room-RV3')).toMatchObject({ name: 'Garage ×12', areaM2: 480, use: 'parking' });
    expect(byId('room-RC1')).toMatchObject({ name: 'Gym', areaM2: 300, use: 'gym' });
    expect(byId('room-RC2')).toMatchObject({ name: 'Lobby', areaM2: 100, use: 'lobby' });
    // W/m² and demandFactor per use stay unchanged.
    expect(plan.uses!.find((u) => u.id === 'villa')).toMatchObject({ wPerM2: 70, demandFactor: 0.7 });
    expect(areaLoad(plan, byId('room-RV1')).connectedKw).toBeCloseTo(12.6 * 12, 6);
  });

  it('multiplies buildingFigures (GFA and parking, not floors), rowsFromRooms and laLink', () => {
    // Above-ground GFA: 12 × (200 + 150) + 1 × (500 + 100) = 4200 + 600 = 4800 m²
    // Parking: 12 × 40 + 0 = 480 m²; floors: max(2, 2) = 2
    expect(buildingFigures(compoundProject)).toEqual({ gfaM2: 4800, floors: 2, parkingM2: 480 });
    expect(buildingFigures(compoundProject, ['V1'])).toEqual({ gfaM2: 4200, floors: 2, parkingM2: 480 });

    const rows = rowsFromRooms(compoundProject);
    const areaOf = (id: string) => rows.find((r) => r.id === id)?.areaM2;
    // Villa above-ground rooms: (180 + 120) × 12 = 3600 m²; basement garage excluded.
    expect(areaOf('villa')).toBe(3600);
    expect(areaOf('gym')).toBe(300);
    expect(areaOf('lobby')).toBe(100);
    expect(areaOf('parking')).toBeUndefined();

    const link = laLink(compoundProject, compoundProject.loadAssessment!);
    expect(link.buildings).toEqual([
      { id: 'V1', name: 'Villa × 12', counted: true, gfaM2: 4200 },
      { id: 'CLB', name: 'Clubhouse', counted: true, gfaM2: 600 }
    ]);
    expect(link.buildingAreaM2).toBe(4000);
  });

  it('multiplies conceptToDesign rooms row, designed parts across copies and DB counts', () => {
    const before = conceptToDesign(compoundProject)!;
    const roomsRow = before.rows.find((r) => r.key === 'rooms')!;
    expect(roomsRow.connectedKw).toBeCloseTo(21.4 * 12 + 28, 6);
    expect(roomsRow.demandKw).toBeCloseTo(15.06 * 12 + 22.8, 6);
    expect(roomsRow.buildings).toEqual([
      { id: 'V1', name: 'Villa', connectedKw: expect.closeTo(256.8, 6), demandKw: expect.closeTo(180.72, 6) },
      { id: 'CLB', name: 'Clubhouse', connectedKw: expect.closeTo(28, 6), demandKw: expect.closeTo(22.8, 6) }
    ]);
    // 12 villas × 3 floors + 1 clubhouse ground DB = 37 planned DBs.
    expect(before.plannedDbs).toBe(37);
    expect(before.dbs).toBe(0);

    const g1 = generateBuildingDbs(compoundProject, 'V1', 'MDB-1').project;
    const g2 = generateBuildingDbs(g1, 'CLB', 'MDB-1').project;
    const after = conceptToDesign(g2)!;
    expect(after.plannedDbs).toBe(37);
    expect(after.dbs).toBe(37);

    const designedRow = after.rows.find((r) => r.key === 'designed')!;
    const v1Copy1 = floorLoads(g2, 'V1', 1);
    const v1Copy1Conn = v1Copy1.reduce((s, f) => s + f.connectedKw, 0);
    const v1Copy1Dem = v1Copy1.reduce((s, f) => s + f.demandKw, 0);
    const v1Part = designedRow.buildings.find((x) => x.id === 'V1')!;
    expect(v1Part.dbs).toBe(36);
    expect(v1Part.plannedDbs).toBe(36);
    expect(v1Part.connectedKw).toBeCloseTo(v1Copy1Conn * 12, 6);
    expect(v1Part.demandKw).toBeCloseTo(v1Copy1Dem * 12, 6);
  });

  it('multiplies dashboard project area, building count and per-level demand bars', () => {
    const dash = buildDashboard(compoundProject);
    expect(dash.area).toEqual({ gfaM2: 5400, floors: 3, buildings: 13, source: 'building' });
    expect(dash.density!.connected).toBeCloseTo((dash.connectedKw * 1000) / 5400, 6);
    expect(dash.density!.demand).toBeCloseTo((dash.demandKw * 1000) / 5400, 6);
    const totalBarKw = dash.perArea.bars.reduce((s, x) => s + x.kw, 0);
    expect(totalBarKw).toBeCloseTo(15.06 * 12 + 22.8, 6);
    const groundVilla = dash.perArea.bars.find((x) => x.label === 'Villa · Ground')!;
    expect(groundVilla.kw).toBeCloseTo(8.82 * 12, 6);
  });
});

describe('plannedDbs, generation, ID uniqueness and riser lengths across copies', () => {
  const singleVilla: Project = {
    ...sampleProject,
    building: {
      buildings: [{ ...villa, count: 3 }],
      rooms: compoundInfo.rooms.filter((r) => r.buildingId === 'V1')
    }
  };

  it('keeps unique IDs with one building and with several buildings (including adversarial ID prefixes)', () => {
    // Single building with count 3: copy 1 has no building-id prefix; copies 2..3 use `${b.id}-${tag}-`.
    const singleSpecs = plannedDbs(singleVilla, 'V1');
    expect(singleSpecs).toHaveLength(9);
    expect(singleSpecs.slice(0, 3).map((d) => ({ id: d.id, copy: d.copy, name: d.name, location: d.location }))).toEqual([
      { id: 'DB-B1', copy: 1, name: 'Basement common DB', location: 'Villa — Basement' },
      { id: 'DB-G', copy: 1, name: 'Ground common DB', location: 'Villa — Ground' },
      { id: 'DB-L01', copy: 1, name: 'First common DB', location: 'Villa — First' }
    ]);
    expect(singleSpecs.slice(3, 6).map((d) => ({ id: d.id, copy: d.copy, name: d.name, location: d.location }))).toEqual([
      { id: 'DB-V1-02-B1', copy: 2, name: 'Villa 02 Basement common DB', location: 'Villa 02 — Basement' },
      { id: 'DB-V1-02-G', copy: 2, name: 'Villa 02 Ground common DB', location: 'Villa 02 — Ground' },
      { id: 'DB-V1-02-L01', copy: 2, name: 'Villa 02 First common DB', location: 'Villa 02 — First' }
    ]);
    expect(new Set(singleSpecs.map((d) => d.id)).size).toBe(singleSpecs.length);

    // Multi-building: 12 villas + clubhouse.
    const multiIds = [
      ...plannedDbs(compoundProject, 'V1').map((d) => d.id),
      ...plannedDbs(compoundProject, 'CLB').map((d) => d.id)
    ];
    expect(multiIds).toContain('DB-V1-G');
    expect(multiIds).toContain('DB-V1-02-G');
    expect(multiIds).toContain('DB-V1-12-G');
    expect(multiIds).toContain('DB-CLB-G');
    expect(new Set(multiIds).size).toBe(multiIds.length);

    // Collision case: building "BLD" (count 3) alongside building "BLD-02" (count 1).
    // Copy 1 of both buildings MUST stay unchanged; copy 2 of "BLD" must not collide.
    const clashProject: Project = {
      ...sampleProject,
      building: {
        buildings: [
          { id: 'BLD', name: 'Block', count: 3, levels: [{ id: 'G1', name: 'Ground', kind: 'ground', heightM: 4 }] },
          { id: 'BLD-02', name: 'Annex', levels: [{ id: 'G2', name: 'Ground', kind: 'ground', heightM: 4 }] }
        ],
        rooms: [
          { id: 'R1', buildingId: 'BLD', levelId: 'G1', name: 'Hall', type: 'lobby', areaM2: 50 },
          { id: 'R2', buildingId: 'BLD-02', levelId: 'G2', name: 'Hall', type: 'lobby', areaM2: 50 }
        ]
      }
    };
    const bldSpecs = plannedDbs(clashProject, 'BLD');
    const annexSpecs = plannedDbs(clashProject, 'BLD-02');
    expect(bldSpecs[0].id).toBe('DB-BLD-G');
    expect(annexSpecs[0].id).toBe('DB-BLD-02-G');
    expect(bldSpecs[1].id).not.toBe('DB-BLD-02-G');
    expect(bldSpecs[2].id).toBe('DB-BLD-03-G');
    const allIds = [...bldSpecs, ...annexSpecs].map((d) => d.id);
    expect(new Set(allIds).size).toBe(allIds.length);
  });

  it('keeps copy 1 unchanged when quantity rises from 1 to 3 after generating, and does not duplicate on regenerate', () => {
    const one: Project = {
      ...singleVilla,
      building: { ...singleVilla.building!, buildings: [{ ...villa, count: 1 }] }
    };
    const gen1 = generateBuildingDbs(one, 'V1', 'MDB-1');
    const copy1BoardsBefore = gen1.dbs.map((id) => gen1.project.boards.find((b) => b.id === id)!);
    const copy1IncomersBefore = gen1.dbs.map((id) => gen1.project.feeders.find((f) => f.feedsBoardId === id)!);

    // Raise quantity from 1 to 3 and generate again.
    const raised: Project = {
      ...gen1.project,
      building: { ...gen1.project.building!, buildings: [{ ...villa, count: 3 }] }
    };
    const gen3 = generateBuildingDbs(raised, 'V1', 'MDB-1');
    expect(gen3.dbs).toHaveLength(9);
    // Copy 1 boards keep exact IDs, names, locations and generated tags.
    const copy1BoardsAfter = gen1.dbs.map((id) => gen3.project.boards.find((b) => b.id === id)!);
    expect(copy1BoardsAfter.map((b) => ({ id: b.id, name: b.name, location: b.location, generated: b.generated })))
      .toEqual(copy1BoardsBefore.map((b) => ({ id: b.id, name: b.name, location: b.location, generated: b.generated })));
    expect(gen1.dbs.map((id) => gen3.project.feeders.find((f) => f.feedsBoardId === id)!.id))
      .toEqual(copy1IncomersBefore.map((f) => f.id));

    // Generating twice must not duplicate boards, incomers or circuits.
    const again = generateBuildingDbs(gen3.project, 'V1', 'MDB-1');
    expect(again.project.boards.length).toBe(gen3.project.boards.length);
    expect(again.project.feeders.length).toBe(gen3.project.feeders.length);
    expect(again.replaced).toBeGreaterThan(0);
    for (const id of gen3.dbs) {
      expect(scheduleCircuits(again.project, id).length).toBe(scheduleCircuits(gen3.project, id).length);
    }

    // applyRiserLengths covers all copies.
    const moved: Project = {
      ...gen3.project,
      building: {
        ...gen3.project.building!,
        buildings: [{ ...villa, count: 3, riser: { horizontalM: 45, perDbM: 10 } }]
      }
    };
    const applied = applyRiserLengths(moved, 'V1');
    expect(applied.changed).toBe(9);
    expect(applied.project.feeders.find((f) => f.feedsBoardId === 'DB-G')!.lengthM).toBe(55);
    expect(applied.project.feeders.find((f) => f.feedsBoardId === 'DB-V1-02-G')!.lengthM).toBe(55);
    expect(applied.project.feeders.find((f) => f.feedsBoardId === 'DB-V1-03-L01')!.lengthM).toBe(59);
  });
});

describe('flats and rooms with their own boardId across copies', () => {
  const block: ProjectBuilding = {
    id: 'B1',
    name: 'Block A',
    count: 3,
    riser: { horizontalM: 20, perDbM: 10 },
    levels: [
      { id: 'B1-G', name: 'Ground', kind: 'ground', heightM: 4, grossM2: 300 },
      { id: 'B1-T', name: 'Typical', kind: 'typical', heightM: 3.5, grossM2: 300, count: 2, units: [{ unitTypeId: '2br', count: 2 }] }
    ]
  };
  const info: BuildingInfo = {
    buildings: [block],
    unitTypes: [
      { id: '2br', name: '2BR', rooms: [{ name: 'Living', type: 'living', areaM2: 40 }, { name: 'Kitchen', type: 'kitchen', areaM2: 10 }] }
    ],
    rooms: [
      // Ground lobby is already served by an existing user-chosen DB (SMDB-GF in sampleProject).
      { id: 'R1', buildingId: 'B1', levelId: 'B1-G', name: 'Lobby', type: 'lobby', areaM2: 80, boardId: 'SMDB-GF' },
      { id: 'R2', buildingId: 'B1', levelId: 'B1-T', name: 'Corridor', type: 'lobby', areaM2: 30 }
    ]
  };
  const project: Project = { ...sampleProject, building: info, loadAssessment: newAssessment(DEFAULT_TYPES[0], {}, { types: [] }) };

  it('handles flats in unitRoomLoads, spaceAreasFromRooms, rowsFromRooms, plannedDbs and per-copy unitLoads/roomDensities', () => {
    // unitRoomLoads stays per ONE building: 2 flats × 2 floors = 4 flats × 50 m² = 200 m².
    expect(unitRoomLoads(info, block).reduce((s, u) => s + u.areaM2, 0)).toBe(200);

    // spaceAreasFromRooms multiplies flat count and area by 3, keeping W/m² and DF per flat unchanged.
    const plan = spaceAreasFromRooms(info, emptyPlan());
    const flatArea = plan.areas.find((a) => a.id === 'unit-B1-T-2br')!;
    expect(flatArea).toMatchObject({ name: '2BR ×12', areaM2: 600, wPerM2: 190, demandFactor: 0.66 });

    // rowsFromRooms multiplies flats by 3: 4 flats × 50 m² × 3 buildings = 600 m².
    const rows = rowsFromRooms(project);
    expect(rows.find((r) => r.id === 'apt')!.areaM2).toBe(600);
    // Lobby (80) + Corridor (30 × 2) = 140 × 3 = 420 m².
    expect(rows.find((r) => r.id === 'lobby')!.areaM2).toBe(420);

    // Planned DBs for flats in copy 1 and copy 2.
    const specs = plannedDbs(project, 'B1');
    const c1Units = specs.filter((d) => d.copy === 1 && d.unit);
    const c2Units = specs.filter((d) => d.copy === 2 && d.unit);
    expect(c1Units.map((d) => d.id)).toEqual(['DB-L01-01', 'DB-L01-02', 'DB-L02-01', 'DB-L02-02']);
    expect(c2Units.map((d) => d.id)).toEqual(['DB-B1-02-L01-01', 'DB-B1-02-L01-02', 'DB-B1-02-L02-01', 'DB-B1-02-L02-02']);
    expect(c2Units[0]).toMatchObject({ name: 'Block A 02 2BR L01-01', location: 'Block A 02 — Typical (L01), unit L01-01' });

    const gen = generateBuildingDbs(project, 'B1', 'MDB-1').project;
    const u1 = unitLoads(gen, 'B1');
    const u2 = unitLoads(gen, 'B1', 2);
    expect(u1).toHaveLength(4);
    expect(u2).toHaveLength(4);
    expect(u1.every((u) => u.type === '2BR')).toBe(true);
    expect(u2.every((u) => u.type === '2BR')).toBe(true);
    expect(u1[0].db).toBe('DB-L01-01');
    expect(u2[0].db).toBe('DB-B1-02-L01-01');
    expect(u2[0].connectedKw).toBeCloseTo(u1[0].connectedKw, 6);

    const d1 = roomDensities(gen, 'B1');
    const d2 = roomDensities(gen, 'B1', 2);
    expect(d1.every((x) => !x.db.startsWith('DB-B1-02-'))).toBe(true);
    expect(d2.every((x) => x.db.startsWith('DB-B1-02-'))).toBe(true);
    // Copy 2 includes the ground lobby (left out of copy 1 because of room.boardId).
    expect(d1.some((x) => x.name === 'Lobby')).toBe(false);
    expect(d2.some((x) => x.name === 'Lobby')).toBe(true);
  });

  it('leaves a room with boardId out of copy 1, plans it in copies 2+, and does not double-count manual DB in floorLoads', () => {
    const specs = plannedDbs(project, 'B1');
    expect(specs.some((d) => d.copy === 1 && d.floor.tag === 'G')).toBe(false);
    expect(specs.find((d) => d.copy === 2 && d.floor.tag === 'G')?.id).toBe('DB-B1-02-G');
    expect(specs.find((d) => d.copy === 3 && d.floor.tag === 'G')?.id).toBe('DB-B1-03-G');

    const gen = generateBuildingDbs(project, 'B1', 'MDB-1').project;
    const fl1G = floorLoads(gen, 'B1', 1).find((f) => f.floor.tag === 'G')!;
    const fl2G = floorLoads(gen, 'B1', 2).find((f) => f.floor.tag === 'G')!;
    const fl3G = floorLoads(gen, 'B1', 3).find((f) => f.floor.tag === 'G')!;
    expect(fl1G.dbs).toEqual(['SMDB-GF']);
    expect(fl2G.dbs).toEqual(['DB-B1-02-G']);
    expect(fl3G.dbs).toEqual(['DB-B1-03-G']);

    const c = conceptToDesign(gen)!;
    // Copy 1: 2 corridors + 4 flats = 6 DBs; Copy 2 & 3: 1 ground + 2 corridors + 4 flats = 7 DBs each -> 20 total.
    expect(c.plannedDbs).toBe(20);
    expect(c.dbs).toBe(20);
    const designedPart = c.rows.find((r) => r.key === 'designed')!.buildings[0];
    const sumCopiesConn = [1, 2, 3].reduce((s, k) => s + floorLoads(gen, 'B1', k).reduce((a, f) => a + f.connectedKw, 0), 0);
    expect(designedPart.connectedKw).toBeCloseTo(sumCopiesConn, 6);
  });
});

describe('no quantity (undefined) vs quantity 1: identical to today', () => {
  it('produces identical results, IDs and objects when count is absent or 1', () => {
    const { count: _drop, ...villaNoCount } = villa;
    const villaOne: ProjectBuilding = { ...villaNoCount, count: 1 };

    const makeProject = (b: ProjectBuilding): Project => ({
      ...sampleProject,
      info: { ...sampleProject.info, builtUpAreaM2: undefined },
      building: {
        buildings: [b],
        rooms: compoundInfo.rooms.filter((r) => r.buildingId === 'V1')
      },
      loadAssessment: newAssessment(DEFAULT_TYPES[1], {}, { types: [] })
    });

    const pAbsent = makeProject(villaNoCount);
    const pOne = makeProject(villaOne);

    expect(summarizeBuilding(pOne.building!, villaOne)).toEqual({
      ...summarizeBuilding(pAbsent.building!, villaNoCount),
      building: villaOne
    });
    expect(builtUpAreaOf(pOne)).toBe(builtUpAreaOf(pAbsent));
    expect(spaceAreasFromRooms(pOne.building!, emptyPlan())).toEqual(spaceAreasFromRooms(pAbsent.building!, emptyPlan()));
    expect(plannedDbs(pOne, 'V1')).toEqual(plannedDbs(pAbsent, 'V1'));
    expect(buildingFigures(pOne)).toEqual(buildingFigures(pAbsent));
    expect(rowsFromRooms(pOne)).toEqual(rowsFromRooms(pAbsent));
    expect(laLink(pOne, pOne.loadAssessment!)).toEqual(laLink(pAbsent, pAbsent.loadAssessment!));
    expect(buildDashboard(pOne)).toEqual(buildDashboard(pAbsent));

    const gAbsent = generateBuildingDbs(pAbsent, 'V1', 'MDB-1');
    const gOne = generateBuildingDbs(pOne, 'V1', 'MDB-1');
    expect(gOne.dbs).toEqual(gAbsent.dbs);
    expect(gOne.circuits).toBe(gAbsent.circuits);
    expect(gOne.project.boards).toEqual(gAbsent.project.boards);
    expect(gOne.project.feeders).toEqual(gAbsent.project.feeders);
    expect(roomDensities(gOne.project, 'V1')).toEqual(roomDensities(gAbsent.project, 'V1'));
    expect(floorLoads(gOne.project, 'V1')).toEqual(floorLoads(gAbsent.project, 'V1'));
    expect(unitLoads(gOne.project, 'V1')).toEqual(unitLoads(gAbsent.project, 'V1'));
    expect(conceptToDesign(gOne.project)).toEqual(conceptToDesign(gAbsent.project));
  });
});
