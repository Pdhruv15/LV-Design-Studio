import { describe, expect, it } from 'vitest';
import { sampleProject } from '../data/sampleProject';
import type { BuildingInfo, BuildingRoom, Project } from '../types';
import { roomEquipment, roomLoad, roomsFromTable, spaceAreasFromRooms, summarizeBuilding } from './building';
import { generateBuildingDbs, plannedDbs, roomDensities } from './buildingDesign';
import { assess, DEFAULT_TYPES, equipmentFromRooms, newAssessment, withGroups } from './loadAssessment';
import { keepFigures, laLink, updateFromBuilding } from './loadAssessmentLink';
import { conceptToDesign } from './loadAssessmentProgress';
import { scheduleCircuits } from './loadSchedule';
import { areaLoad, emptyPlan, summarize } from './spacePlan';
import { boardTotals } from './summary';

// Made-up warehouse, all on one ground level:
//   Storage hall   2000 m² × 15 W/m² (DF 0.8) = 30.00 kW conn / 24.00 kW dem; eq 8 kW (DF 0.7) = 8.00 / 5.60 → 38.00 / 29.60
//   Loading dock    150 m² × 15 W/m² (DF 0.8) =  2.25 kW conn /  1.80 kW dem; eq 24 kW (DF 0.6) = 24.00 / 14.40 → 26.25 / 16.20
//   Charging area    60 m² × 20 W/m² (DF 0.8) =  1.20 kW conn /  0.96 kW dem; eq 40 kW (DF 0.8) = 40.00 / 32.00 → 41.20 / 32.96
//   Offices          80 m² × 100 W/m² (DF 0.8) = 8.00 kW conn /  6.40 kW dem; no equipment                       →  8.00 /  6.40
//   Total (1 bldg): 2290 m², area 41.45 / 33.16 kW, equipment 72.00 / 52.00 kW (div 52/72 = 0.7222), combined 113.45 / 85.16 kW.
function warehouseInfo(count?: number): BuildingInfo {
  return {
    buildings: [{
      id: 'W', name: 'Warehouse', ...(count !== undefined ? { count } : {}),
      levels: [{ id: 'W-G', name: 'Ground', kind: 'ground', heightM: 6, grossM2: 2290 }]
    }],
    rooms: [
      { id: 'R1', buildingId: 'W', levelId: 'W-G', name: 'Storage hall', type: 'store', areaM2: 2000, equipmentKw: 8, equipmentDemand: 0.7 },
      { id: 'R2', buildingId: 'W', levelId: 'W-G', name: 'Loading dock', type: 'store', areaM2: 150, equipmentKw: 24, equipmentDemand: 0.6 },
      { id: 'R3', buildingId: 'W', levelId: 'W-G', name: 'Charging area', type: 'plant', areaM2: 60, equipmentKw: 40, equipmentDemand: 0.8 },
      { id: 'R4', buildingId: 'W', levelId: 'W-G', name: 'Offices', type: 'office', areaM2: 80 }
    ]
  };
}

function warehouseProject(count?: number): Project {
  return { ...sampleProject, building: warehouseInfo(count) };
}

function withoutEquipment(info: BuildingInfo): BuildingInfo {
  return {
    ...info,
    rooms: info.rooms.map(({ equipmentKw: _k, equipmentDemand: _d, ...r }) => r)
  };
}

describe('roomEquipment validation and clamping', () => {
  const base: BuildingRoom = { id: 'R1', buildingId: 'W', levelId: 'W-G', name: 'X', type: 'store', areaM2: 100 };

  it('normalises missing, zero, negative, NaN, Infinity and out-of-range demand factors', () => {
    expect(roomEquipment(base)).toEqual({ kw: 0, demandFactor: 1 });
    expect(roomEquipment({ ...base, equipmentKw: 0, equipmentDemand: 0 })).toEqual({ kw: 0, demandFactor: 0 });
    expect(roomEquipment({ ...base, equipmentKw: -5, equipmentDemand: -0.2 })).toEqual({ kw: 0, demandFactor: 0 });
    expect(roomEquipment({ ...base, equipmentKw: NaN, equipmentDemand: NaN })).toEqual({ kw: 0, demandFactor: 1 });
    expect(roomEquipment({ ...base, equipmentKw: Infinity, equipmentDemand: Infinity })).toEqual({ kw: 0, demandFactor: 1 });
    expect(roomEquipment({ ...base, equipmentKw: 12, equipmentDemand: 1.5 })).toEqual({ kw: 12, demandFactor: 1 });
    expect(roomEquipment({ ...base, equipmentKw: 12 })).toEqual({ kw: 12, demandFactor: 1 });
    expect(roomEquipment({ ...base, equipmentKw: 12, equipmentDemand: 0.65 })).toEqual({ kw: 12, demandFactor: 0.65 });
  });
});

describe('warehouse hand-worked figures: roomLoad, summarizeBuilding, space plan and progress', () => {
  it('matches hand-worked room and building totals for the warehouse', () => {
    const info = warehouseInfo();
    const loads = info.rooms.map((r) => roomLoad(info, r));
    expect(loads[0]).toMatchObject({ total: 1, areaM2: 2000, equipmentKw: 8, connectedKw: 38, demandKw: 29.6 });
    expect(loads[1]).toMatchObject({ total: 1, areaM2: 150, equipmentKw: 24, connectedKw: 26.25, demandKw: 16.2 });
    expect(loads[2].equipmentKw).toBe(40);
    expect(loads[2].connectedKw).toBeCloseTo(41.2, 6);
    expect(loads[2].demandKw).toBeCloseTo(32.96, 6);
    expect(loads[3]).toMatchObject({ total: 1, areaM2: 80, equipmentKw: 0, connectedKw: 8, demandKw: 6.4 });

    const sum = summarizeBuilding(info, info.buildings[0]);
    expect(sum.roomsM2).toBe(2290);
    expect(sum.connectedKw).toBeCloseTo(113.45, 6);
    expect(sum.demandKw).toBeCloseTo(85.16, 6);
  });

  it('scales by identical-room count, typical floors and building quantity of 3', () => {
    // 2 identical rooms per floor × 4 typical floors = 8 rooms per building; 3 identical buildings = 24 rooms total.
    // Area: 100 m² × 15 W/m² = 1.5 kW (DF 0.8 → 1.2 kW) per room → 12 kW / 9.6 kW per building.
    // Equipment: 5 kW (DF 0.6 → 3 kW) per room → 40 kW / 24 kW per building → 120 kW / 72 kW for 3 buildings.
    const info: BuildingInfo = {
      buildings: [{
        id: 'B', name: 'Block', count: 3,
        levels: [{ id: 'B-T', name: 'Typical', kind: 'typical', heightM: 4, count: 4, grossM2: 500 }]
      }],
      rooms: [{ id: 'R1', buildingId: 'B', levelId: 'B-T', name: 'Bay', type: 'store', areaM2: 100, count: 2, equipmentKw: 5, equipmentDemand: 0.6 }]
    };
    const rl = roomLoad(info, info.rooms[0]);
    expect(rl.total).toBe(8);
    expect(rl.areaM2).toBe(800);
    expect(rl.equipmentKw).toBe(40);
    expect(rl.connectedKw).toBeCloseTo(52, 6);
    expect(rl.demandKw).toBeCloseTo(33.6, 6);

    const plan = spaceAreasFromRooms(info, emptyPlan());
    expect(plan.areas).toHaveLength(2);
    expect(plan.areas[0]).toMatchObject({ id: 'room-R1', name: 'Bay ×24', areaM2: 2400 });
    expect(plan.areas[1]).toMatchObject({ id: 'room-R1-eq', name: 'Bay ×24 equipment', kw: 120, demandFactor: 0.6 });
    expect(plan.areas[1].areaM2).toBeUndefined();
    const total = summarize(plan);
    expect(total.connectedKw).toBeCloseTo(156, 6); // (12 + 40) × 3
    expect(total.demandKw).toBeCloseTo(100.8, 6); // (9.6 + 24) × 3

    const p: Project = { ...sampleProject, building: info };
    expect(equipmentFromRooms(p)).toEqual([{ id: 'bi-eq-B', label: 'Equipment, Block', qty: 3, kw: 40, diversity: 0.6, onGenerator: false }]);
  });

  it('builds space plan rows right after each room and keeps existing panels', () => {
    const info = warehouseInfo(3);
    const prev = {
      ...emptyPlan(),
      areas: [
        { id: 'room-R1', building: 'Warehouse', name: 'old', use: 'store', panel: 'MDB-1' },
        { id: 'room-R1-eq', building: 'Warehouse', name: 'old eq', use: 'store', panel: 'MCC-1' },
        { id: 'room-R2', building: 'Warehouse', name: 'old2', use: 'store', panel: 'MDB-2' }
      ]
    };
    const plan = spaceAreasFromRooms(info, prev);
    expect(plan.areas.map((a) => a.id)).toEqual([
      'room-R1', 'room-R1-eq', 'room-R2', 'room-R2-eq', 'room-R3', 'room-R3-eq', 'room-R4'
    ]);
    // R1-eq keeps its own panel MCC-1; R2-eq inherits R2's panel MDB-2; R3-eq has none.
    expect(plan.areas[1]).toMatchObject({
      id: 'room-R1-eq', building: 'Warehouse', floor: 'Ground', level: { building: 'W', level: 'W-G' },
      name: 'Storage hall ×3 equipment', use: 'store', kw: 24, demandFactor: 0.7, panel: 'MCC-1'
    });
    expect(plan.areas[1].areaM2).toBeUndefined();
    expect(plan.areas[3]).toMatchObject({ id: 'room-R2-eq', name: 'Loading dock ×3 equipment', kw: 72, demandFactor: 0.6, panel: 'MDB-2' });
    expect(plan.areas[5]).toMatchObject({ id: 'room-R3-eq', name: 'Charging area ×3 equipment', kw: 120, demandFactor: 0.8, panel: undefined });

    // Area + equipment totals match 3 × warehouse (340.35 kW connected, 255.48 kW demand) without double counting.
    expect(areaLoad(plan, plan.areas[0]).connectedKw).toBeCloseTo(90, 6);
    expect(areaLoad(plan, plan.areas[1]).connectedKw).toBeCloseTo(24, 6);
    const s = summarize(plan);
    expect(s.connectedKw).toBeCloseTo(340.35, 6);
    expect(s.demandKw).toBeCloseTo(255.48, 6);
  });

  it('includes equipment once in conceptToDesign rooms row', () => {
    const a = newAssessment(DEFAULT_TYPES.find((t) => t.id === 'wh')!, { gfaM2: 2290, floors: 1, parkingM2: 0 }, { types: [] });
    const p1: Project = { ...warehouseProject(), loadAssessment: a };
    const c1 = conceptToDesign(p1)!;
    const rooms1 = c1.rows.find((r) => r.key === 'rooms')!;
    expect(rooms1.connectedKw).toBeCloseTo(113.45, 6);
    expect(rooms1.demandKw).toBeCloseTo(85.16, 6);

    const p3: Project = { ...warehouseProject(3), loadAssessment: a };
    const c3 = conceptToDesign(p3)!;
    const rooms3 = c3.rows.find((r) => r.key === 'rooms')!;
    expect(rooms3.connectedKw).toBeCloseTo(340.35, 6);
    expect(rooms3.demandKw).toBeCloseTo(255.48, 6);
  });
});

describe('roomsFromTable with and without equipment columns', () => {
  const base: BuildingInfo = {
    buildings: [{ id: 'W', name: 'Warehouse', levels: [{ id: 'W-G', name: 'Ground', kind: 'ground', heightM: 6 }] }],
    rooms: []
  };

  it('parses the two optional equipment columns and ignores invalid values', () => {
    const text = [
      'Level\tRoom\tType\tArea\tCount\tDB\tEquipment (kW)\tEquipment demand factor',
      'Ground\tStorage hall\tStore\t2000\t\t\t8\t0.7',
      'Ground\tLoading dock\tStore\t150\t2\tDB-1\t24\t0.6',
      'Ground\tBad eq\tStore\t50\t\t\tabc\t1.5',
      'Ground\tNeg factor\tStore\t50\t\t\t10\t-0.1',
      'Ground\tZero factor\tStore\t50\t\t\t10\t0',
      'Ground\tOffice\tOffice\t80'
    ].join('\n');
    const res = roomsFromTable(base, 'W', text);
    expect(res.added).toBe(6);
    const by = (name: string) => res.info.rooms.find((r) => r.name === name)!;
    expect(by('Storage hall')).toMatchObject({ equipmentKw: 8, equipmentDemand: 0.7 });
    expect(by('Loading dock')).toMatchObject({ count: 2, boardId: 'DB-1', equipmentKw: 24, equipmentDemand: 0.6 });
    expect('equipmentKw' in by('Bad eq')).toBe(false);
    expect('equipmentDemand' in by('Bad eq')).toBe(false);
    expect(by('Neg factor').equipmentKw).toBe(10);
    expect('equipmentDemand' in by('Neg factor')).toBe(false);
    expect(by('Zero factor')).toMatchObject({ equipmentKw: 10, equipmentDemand: 0 });
    expect('equipmentKw' in by('Office')).toBe(false);
    expect('equipmentDemand' in by('Office')).toBe(false);
  });
});

describe('loadAssessment equipmentFromRooms and loadAssessmentLink', () => {
  const whType = DEFAULT_TYPES.find((t) => t.id === 'wh')!;

  it('creates one equipment row per counted building including basements and car park rooms', () => {
    const p = warehouseProject(3);
    expect(equipmentFromRooms(p)).toEqual([
      { id: 'bi-eq-W', label: 'Equipment, Warehouse', qty: 3, kw: 72, diversity: 0.7222, onGenerator: false }
    ]);

    // Equipment in basement car park only (no above-ground area rows).
    const bsmtOnly: Project = {
      ...sampleProject,
      building: {
        buildings: [{ id: 'B', name: 'Garage', levels: [{ id: 'B1', name: 'B1', kind: 'basement', heightM: 3.5, grossM2: 1000 }] }],
        rooms: [{ id: 'R1', buildingId: 'B', levelId: 'B1', name: 'EV bays', type: 'parking', areaM2: 1000, equipmentKw: 44, equipmentDemand: 0.5 }]
      }
    };
    expect(equipmentFromRooms(bsmtOnly)).toEqual([
      { id: 'bi-eq-B', label: 'Equipment, Garage', qty: 1, kw: 44, diversity: 0.5, onGenerator: false }
    ]);
    const a0 = newAssessment(whType, { gfaM2: 1000, floors: 1, parkingM2: 1000 }, { types: [] });
    const updated = updateFromBuilding(bsmtOnly, a0, { figures: false, schedule: true });
    expect(updated.custom).toEqual([{ id: 'bi-eq-B', label: 'Equipment, Garage', qty: 1, kw: 44, diversity: 0.5, onGenerator: false }]);
  });

  it('updates twice without duplicating, preserves other custom loads and onGenerator, handles removal and keepFigures', () => {
    const p = warehouseProject(1);
    const userA = { id: 'c1', label: 'Chiller', qty: 1, kw: 50, diversity: 0.8, onGenerator: false };
    const userB = { id: 'c2', label: 'Signage', qty: 1, kw: 5, diversity: 1, onGenerator: true };
    const a0 = { ...newAssessment(whType, { gfaM2: 2290, floors: 1, parkingM2: 0 }, { types: [] }), custom: [userA, userB] };

    // Before update: Building has 72 kW equipment, assessment has 0.
    const l0 = laLink(p, a0);
    expect(l0.equipment).toEqual({ buildingKw: 72, assessmentKw: 0, differs: true, rooms: 3, buildings: 1 });
    expect(l0.differs).toBe(true);
    expect(l0.notice).toBe(true);

    // Update once: bi-eq-W added after user custom loads; assess includes 72 kW connected / 51.9984 kW demand.
    const a1 = updateFromBuilding(p, a0, { figures: true, schedule: true });
    expect(a1.custom.map((c) => c.id)).toEqual(['c1', 'c2', 'bi-eq-W']);
    expect(a1.custom[2]).toEqual({ id: 'bi-eq-W', label: 'Equipment, Warehouse', qty: 1, kw: 72, diversity: 0.7222, onGenerator: false });
    const l1 = laLink(p, a1);
    expect(l1.equipment).toEqual({ buildingKw: 72, assessmentKw: 72, differs: false, rooms: 3, buildings: 1 });
    expect(l1.differs).toBe(false);
    expect(assess(a1).categories.find((c) => c.key === 'custom:bi-eq-W')).toMatchObject({ connectedKw: 72, diversity: 0.7222 });

    // Mark bi-eq-W onGenerator true, update again: stays true, no duplicate, user order kept.
    const withGen = { ...a1, custom: a1.custom.map((c) => (c.id === 'bi-eq-W' ? { ...c, onGenerator: true } : c)) };
    const a2 = updateFromBuilding(p, withGen, { figures: true, schedule: true });
    expect(a2.custom.map((c) => c.id)).toEqual(['c1', 'c2', 'bi-eq-W']);
    expect(a2.custom[2].onGenerator).toBe(true);

    // Keep figures hides notice even when equipment differs; changing equipment triggers notice again.
    const kept = keepFigures(p, a0);
    expect(laLink(p, kept)).toMatchObject({ differs: true, notice: false });
    const changed: Project = {
      ...p,
      building: { ...p.building!, rooms: p.building!.rooms.map((r) => (r.id === 'R1' ? { ...r, equipmentKw: 18 } : r)) }
    };
    expect(laLink(changed, kept).notice).toBe(true);

    // Removing all equipment from Building flags differs, and updating removes bi-eq-W cleanly.
    const noEq: Project = { ...p, building: withoutEquipment(p.building!) };
    expect(laLink(noEq, a2).equipment).toEqual({ buildingKw: 0, assessmentKw: 72, differs: true, rooms: 0, buildings: 0 });
    const cleaned = updateFromBuilding(noEq, a2, { figures: true, schedule: true });
    expect(cleaned.custom).toEqual([userA, userB]);
    expect('equipment' in laLink(noEq, cleaned)).toBe(false);
  });

  it('shows equipment missing from the group sheets, and never puts it in the custom loads there', () => {
    const p = warehouseProject();
    const g = withGroups(newAssessment(whType, { gfaM2: 2290, floors: 1, parkingM2: 0 }, { types: [] }));
    const link = laLink(p, g);
    expect(link.equipment).toMatchObject({ buildingKw: 72, assessmentKw: 0, differs: true });
    expect(link.differs).toBe(true);
    const updated = updateFromBuilding(p, g, { figures: true, schedule: true });
    expect(updated.custom).toEqual(g.custom);
  });
});

describe('generateBuildingDbs with room equipment', () => {
  it('adds sized 3-phase and 1-phase equipment circuits, balances them, sizes incomer, and excludes them from roomDensities', () => {
    const baseProj = { ...warehouseProject(), building: withoutEquipment(warehouseInfo()) };
    const eqProj = warehouseProject();

    const gBase = generateBuildingDbs(baseProj, 'W', 'MDB-1');
    const gEq = generateBuildingDbs(eqProj, 'W', 'MDB-1');

    const baseCircs = scheduleCircuits(gBase.project, 'DB-G');
    const eqCircs = scheduleCircuits(gEq.project, 'DB-G');
    expect(eqCircs.length).toBe(baseCircs.length + 3);

    const eqOnly = eqCircs.filter((f) => f.fromRoom?.endsWith(':eq'));
    expect(eqOnly.map((f) => f.fromRoom).sort()).toEqual(['room:R1:1:eq', 'room:R2:1:eq', 'room:R3:1:eq']);
    for (const f of eqOnly) {
      expect(f.loadType).toBeUndefined();
      expect(f.phase).toBe('RYB'); // 8, 24, 40 kW are all > 3 kW → 3-phase
      expect(f.cores).toBe(4);
      expect(f.way).toBeGreaterThan(0);
      expect(f.id).toBe(`DB-G-${f.phase}${f.way}`);
    }
    const r3Eq = eqOnly.find((f) => f.fromRoom === 'room:R3:1:eq')!;
    expect(r3Eq).toMatchObject({ name: 'Charging area equipment', loadKw: 40, demandFactor: 0.8 });
    expect(r3Eq.breakerRatingA).toBeGreaterThanOrEqual(63);
    expect(r3Eq.cableCsaMm2).toBeGreaterThanOrEqual(10);

    // boardTotals rises by exact equipment connected (72 kW) and demand (52 kW).
    const tBase = boardTotals(gBase.project, 'DB-G');
    const tEq = boardTotals(gEq.project, 'DB-G');
    expect(tEq.connectedKw - tBase.connectedKw).toBeCloseTo(72, 6);
    expect(tEq.demandKw - tBase.demandKw).toBeCloseTo(52, 6);

    // Incomer is sized up for the added equipment load.
    const incBase = gBase.project.feeders.find((f) => f.feedsBoardId === 'DB-G')!;
    const incEq = gEq.project.feeders.find((f) => f.feedsBoardId === 'DB-G')!;
    expect(incEq.breakerRatingA).toBeGreaterThan(incBase.breakerRatingA);

    // roomDensities stays about lighting, sockets and A/C only.
    expect(roomDensities(gEq.project, 'W')).toEqual(roomDensities(gBase.project, 'W'));

    // Single-phase equipment (<= 3 kW) gets a 1-phase circuit.
    const smallEq: Project = {
      ...baseProj,
      building: {
        ...baseProj.building!,
        rooms: baseProj.building!.rooms.map((r) => (r.id === 'R4' ? { ...r, equipmentKw: 2, equipmentDemand: 0.9 } : r))
      }
    };
    const gSmall = generateBuildingDbs(smallEq, 'W', 'MDB-1');
    const smallF = scheduleCircuits(gSmall.project, 'DB-G').find((f) => f.fromRoom === 'room:R4:1:eq')!;
    expect(smallF).toMatchObject({ name: 'Offices equipment', loadKw: 2, demandFactor: 0.9, cores: 2 });
    expect(['R', 'Y', 'B']).toContain(smallF.phase);
  });

  it('replaces on regenerate, keeps user circuits, updates on change, and removes when equipment is cleared', () => {
    const g1 = generateBuildingDbs(warehouseProject(), 'W', 'MDB-1');
    const userFeeder = {
      id: 'DB-G-USER1', boardId: 'DB-G', name: 'User spare circuit', loadKw: 3, demandFactor: 1, powerFactor: 0.9,
      lengthM: 15, cableCsaMm2: 2.5, cores: 2 as const, breakerRatingA: 16, breakerIcuKa: 10
    };
    const withUser: Project = { ...g1.project, feeders: [...g1.project.feeders, userFeeder] };

    // Regenerate: no duplicate equipment circuits, user circuit stays.
    const g2 = generateBuildingDbs(withUser, 'W', 'MDB-1');
    expect(scheduleCircuits(g2.project, 'DB-G').filter((f) => f.fromRoom?.endsWith(':eq'))).toHaveLength(3);
    expect(g2.project.feeders.some((f) => f.id === 'DB-G-USER1')).toBe(true);

    // Change R1 equipment from 8 kW (DF 0.7) to 15 kW (DF 0.9).
    const changed: Project = {
      ...g2.project,
      building: {
        ...g2.project.building!,
        rooms: g2.project.building!.rooms.map((r) => (r.id === 'R1' ? { ...r, equipmentKw: 15, equipmentDemand: 0.9 } : r))
      }
    };
    const g3 = generateBuildingDbs(changed, 'W', 'MDB-1');
    const r1Eq = scheduleCircuits(g3.project, 'DB-G').find((f) => f.fromRoom === 'room:R1:1:eq')!;
    expect(r1Eq).toMatchObject({ loadKw: 15, demandFactor: 0.9 });

    // Remove equipment from all rooms: equipment circuits disappear, user circuit stays.
    const cleared: Project = { ...g3.project, building: withoutEquipment(g3.project.building!) };
    const g4 = generateBuildingDbs(cleared, 'W', 'MDB-1');
    expect(scheduleCircuits(g4.project, 'DB-G').filter((f) => f.fromRoom?.endsWith(':eq'))).toHaveLength(0);
    expect(g4.project.feeders.some((f) => f.id === 'DB-G-USER1')).toBe(true);
  });
});

describe('no equipment anywhere: identical to today', () => {
  it('adds no extra keys, areas, custom loads or circuits when no room has equipment', () => {
    const info = withoutEquipment(warehouseInfo());
    const p: Project = { ...sampleProject, building: info };

    // spaceAreasFromRooms: only the 4 room areas.
    const plan = spaceAreasFromRooms(info, emptyPlan());
    expect(plan.areas.map((a) => a.id)).toEqual(['room-R1', 'room-R2', 'room-R3', 'room-R4']);

    // equipmentFromRooms: empty.
    expect(equipmentFromRooms(p)).toEqual([]);

    // laLink: no equipment key at all.
    const a = newAssessment(DEFAULT_TYPES.find((t) => t.id === 'wh')!, { gfaM2: 2290, floors: 1, parkingM2: 0 }, { types: [] });
    const link = laLink(p, a);
    expect('equipment' in link).toBe(false);

    // keepFigures: signature has no trailing equipment segment.
    const kept = keepFigures(p, a);
    expect(kept.from?.kept).toBe('2290|1|0|office:80|plant:60|store:2150');

    // plannedDbs: RoomSpec has no equipmentKw / equipmentDemand keys.
    const specs = plannedDbs(p, 'W');
    for (const r of specs[0].rooms) {
      expect('equipmentKw' in r).toBe(false);
      expect('equipmentDemand' in r).toBe(false);
    }

    // generateBuildingDbs: no :eq circuits.
    const gen = generateBuildingDbs(p, 'W', 'MDB-1');
    expect(gen.project.feeders.some((f) => f.fromRoom?.endsWith(':eq'))).toBe(false);
  });
});
