import { describe, expect, it } from 'vitest';
import { designCurrentA, evaluateFeeder, voltageDropPct } from '../calc/electrical';
import { sampleProject } from '../data/sampleProject';
import { placeDevices } from '../elv/placed';
import { elvPlacedOn } from '../components/elv/elvCadDevices';
import { placeAccessory, placeBoard, placedOn, placeLvPoint, removeLvPoint, type PointLuminaire } from './cadDevices';
import {
  boardSummaryInfo, devicesExportOut, elvDeviceInfo, lvCircuitInfo, lvPointWatts, normalizeDeg, sharedVal,
  updateAccessories, updateBoards, updateElvDevices, updateLvPoints
} from './cadDeviceProps';
import { levelWiring, wireLevel } from './cadWiring';
import { toCircuit } from './deviceEdit';
import type { Project } from '../types';

const level = { building: 'V', level: 'GF' };

/** Clean test project with a single DB (400 V 3-ph / 230.94 V 1-ph), two empty auto-sized circuits R1 (lighting) and Y1 (sockets). */
function makeProject(): Project {
  return {
    ...sampleProject,
    voltageV: 400,
    frequencyHz: 50,
    ambientC: 30,
    vdLimitPct: 4,
    lvPoints: undefined,
    cadAccessories: undefined,
    elvDevices: undefined,
    cadWiring: undefined,
    building: {
      buildings: [{ id: 'V', name: 'Villa', levels: [{ id: 'GF', name: 'Ground', kind: 'ground', heightM: 4 }] }],
      rooms: [{ id: 'R1', buildingId: 'V', levelId: 'GF', name: 'Office', type: 'office', areaM2: 36, outline: [[0, 0], [6, 0], [6, 6], [0, 6]] }]
    },
    boards: [
      { id: 'MDB-1', name: 'Main DB', kind: 'MDB', sourceKva: 500, sourceImpedancePct: 5, ratedCurrentA: 630 },
      {
        id: 'DB-1', name: 'Ground DB', kind: 'DB', upstreamId: 'MDB-1', ratedCurrentA: 100,
        pointWatts: { ltg: 100, s13: 250, s13t: 250, cfan: 80, exfan: 40, shaver: 20, wh: 1500, hd: 1800, cooker: 3000, s15: 1000, wac: 2000, sac: 2500, pump: 1500, spare1: 0, spare2: 0, fcu: 500, spur: 1000, isol: 2000 },
        planPoint: { x: 0.5, y: 0.5 }, level
      }
    ],
    feeders: [
      { id: 'MDB-1-DB-1', boardId: 'MDB-1', feedsBoardId: 'DB-1', name: 'To DB-1', loadKw: 0, demandFactor: 1, powerFactor: 0.9, lengthM: 15, cableCsaMm2: 25, cores: 4, breakerRatingA: 100, breakerIcuKa: 25 },
      { id: 'DB-1-R1', boardId: 'DB-1', name: 'Office lighting', room: 'Office lighting', phase: 'R', way: 1, points: {}, loadKw: 0, demandFactor: 1, powerFactor: 0.9, lengthM: 25, cableCsaMm2: 1.5, cores: 2, breakerRatingA: 10, breakerIcuKa: 10, breakerType: 'C' },
      { id: 'DB-1-Y1', boardId: 'DB-1', name: 'Office sockets', room: 'Office sockets', phase: 'Y', way: 1, points: {}, loadKw: 0, demandFactor: 1, powerFactor: 0.9, lengthM: 30, cableCsaMm2: 2.5, cores: 2, breakerRatingA: 16, breakerIcuKa: 10, breakerType: 'C' }
    ]
  };
}

const feederOf = (p: Project, id: string) => p.feeders.find((f) => f.id === id)!;

describe('CAD device properties — wattage SSOT & hand-worked circuit recalculation', () => {
  it('editing watts on one light updates Feeder.loadItems without double counting, and recalculates kW, breaker, cable and VD', () => {
    let p = makeProject();
    // Place 4 plain lights on DB-1-R1 (DB default = 100 W each → 4 × 100 = 400 W = 0.400 kW).
    p = placeLvPoint(p, level, 'ltg', 'DB-1-R1', 1, 1).project;
    p = placeLvPoint(p, level, 'ltg', 'DB-1-R1', 2, 1).project;
    p = placeLvPoint(p, level, 'ltg', 'DB-1-R1', 3, 1).project;
    p = placeLvPoint(p, level, 'ltg', 'DB-1-R1', 4, 1).project;
    const f0 = feederOf(p, 'DB-1-R1');
    expect(f0.points?.ltg).toBe(4);
    expect(f0.loadItems).toBeUndefined();
    expect(f0.loadKw).toBeCloseTo(0.4, 6);
    const vd0 = voltageDropPct(f0, p);

    // Edit P1 from 100 W to 36 W → hand-worked: 36 + 3 × 100 = 336 W = 0.336 kW (points still 4, never 5!).
    p = updateLvPoints(p, ['P1'], { watts: 36 });
    const f1 = feederOf(p, 'DB-1-R1');
    expect(f1.points?.ltg).toBe(4);
    expect(f1.loadItems).toHaveLength(2);
    expect(f1.loadItems!.reduce((s, it) => s + it.quantity, 0)).toBe(4);
    expect(f1.loadKw).toBeCloseTo(0.336, 6);

    // Raise P1 to 3200 W → hand-worked: 3200 + 300 = 3500 W = 3.500 kW.
    // Ib = 3500 / (230.94 × 0.9) ≈ 16.84 A → breaker must step up above 16 A (≥ 20 A) and cable/VD recalculate.
    p = updateLvPoints(p, ['P1'], { watts: 3200 });
    const f2 = feederOf(p, 'DB-1-R1');
    expect(f2.points?.ltg).toBe(4);
    expect(f2.loadKw).toBeCloseTo(3.5, 6);
    expect(designCurrentA(f2, p)).toBeCloseTo(3500 / ((400 / Math.sqrt(3)) * 0.9), 2);
    expect(f2.breakerRatingA).toBeGreaterThanOrEqual(20);
    expect(f2.cableCsaMm2).toBeGreaterThanOrEqual(2.5);
    expect(evaluateFeeder(p, f2).vdPct).toBeGreaterThan(vd0);
  });

  it('editing watts on one 13 A socket recalculates circuit load, breaker, cable and VD, and clearing reverts to DB default', () => {
    let p = makeProject();
    // Place 3 × 13 A sockets (DB default = 250 W each → 750 W = 0.750 kW).
    p = placeLvPoint(p, level, 's13', 'DB-1-Y1', 1, 2).project;
    p = placeLvPoint(p, level, 's13', 'DB-1-Y1', 3, 2).project;
    p = placeLvPoint(p, level, 's13', 'DB-1-Y1', 5, 2).project;
    const f0 = feederOf(p, 'DB-1-Y1');
    expect(f0.points?.s13).toBe(3);
    expect(f0.loadKw).toBeCloseTo(0.75, 6);
    const vd0 = voltageDropPct(f0, p);

    // Edit P1 to 3000 W → hand-worked: 3000 + 2 × 250 = 3500 W = 3.500 kW.
    p = updateLvPoints(p, ['P1'], { watts: 3000 });
    const f1 = feederOf(p, 'DB-1-Y1');
    expect(f1.points?.s13).toBe(3);
    expect(f1.loadKw).toBeCloseTo(3.5, 6);
    expect(f1.breakerRatingA).toBeGreaterThanOrEqual(20);
    expect(voltageDropPct(f1, p)).toBeGreaterThan(vd0);

    // Clear override → back to 3 × 250 W = 0.750 kW, loadItems cleared.
    p = updateLvPoints(p, ['P1'], { watts: null });
    const f2 = feederOf(p, 'DB-1-Y1');
    expect(f2.points?.s13).toBe(3);
    expect(f2.loadItems).toBeUndefined();
    expect(f2.loadKw).toBeCloseTo(0.75, 6);
  });

  it('catalogued luminaire watts reach Feeder.loadItems on placement, edit, move and removal without double counting', () => {
    let p = makeProject();
    const led36: PointLuminaire = { id: 'led36', label: 'LED Panel 600×600', watts: 36, lumens: 3600 };
    for (let i = 0; i < 5; i += 1) {
      p = placeLvPoint(p, level, 'ltg', 'DB-1-R1', 1 + i, 3, undefined, led36).project;
    }
    // Hand-worked: 5 × 36 W = 180 W = 0.180 kW (NOT 5 × 100 W DB default, and NOT 5 + 5 = 10!).
    const f0 = feederOf(p, 'DB-1-R1');
    expect(f0.points?.ltg).toBe(5);
    expect(f0.loadItems).toEqual([{ reference: 'led36', name: 'LED Panel 600×600', pointType: 'ltg', quantity: 5, unitWatts: 36 }]);
    expect(f0.loadKw).toBeCloseTo(0.18, 6);

    // Edit P1's luminaire wattage 36 W → 54 W → hand-worked: 54 + 4 × 36 = 198 W = 0.198 kW.
    p = updateLvPoints(p, ['P1'], { watts: 54 });
    const f1 = feederOf(p, 'DB-1-R1');
    expect(f1.points?.ltg).toBe(5);
    expect(f1.loadKw).toBeCloseTo(0.198, 6);
    expect(p.lvPoints!.find((d) => d.id === 'P1')!.luminaire!.watts).toBe(54);

    // Move P1 to DB-1-Y1 → R1 becomes 4 × 36 = 144 W (0.144 kW); Y1 gets 1 × 54 = 54 W (0.054 kW).
    const p1Item = placedOn(p, level).find((it) => it.id === 'P1')!;
    p = toCircuit(p, [p1Item], 'DB-1-Y1').project;
    expect(feederOf(p, 'DB-1-R1').points?.ltg).toBe(4);
    expect(feederOf(p, 'DB-1-R1').loadKw).toBeCloseTo(0.144, 6);
    expect(feederOf(p, 'DB-1-Y1').points?.ltg).toBe(1);
    expect(feederOf(p, 'DB-1-Y1').loadKw).toBeCloseTo(0.054, 6);

    // Remove P1 from Y1 → Y1 back to 0 kW and loadItems cleared.
    p = removeLvPoint(p, 'P1');
    expect(feederOf(p, 'DB-1-Y1').points?.ltg).toBe(0);
    expect(feederOf(p, 'DB-1-Y1').loadItems).toBeUndefined();
    expect(feederOf(p, 'DB-1-Y1').loadKw).toBe(0);
  });

  it('editing one point of an itemised circuit leaves the other points at their schedule watts', () => {
    let p = makeProject();
    p = placeLvPoint(p, level, 'ltg', 'DB-1-R1', 1, 1).project;
    p = placeLvPoint(p, level, 'ltg', 'DB-1-R1', 2, 1).project;
    // The schedule has 10 lights of 20 W on the circuit (2 of them placed) = 200 W.
    p = { ...p, feeders: p.feeders.map((f) => (f.id === 'DB-1-R1' ? { ...f, points: { ltg: 10 }, loadItems: [{ name: 'L1', pointType: 'ltg' as const, quantity: 10, unitWatts: 20 }] } : f)) };
    p = updateLvPoints(p, ['P1'], { watts: 36 }); // 9 × 20 + 36
    expect(feederOf(p, 'DB-1-R1').points?.ltg).toBe(10);
    expect(feederOf(p, 'DB-1-R1').loadKw).toBeCloseTo(0.216, 6);
    p = updateLvPoints(p, ['P1'], { watts: 36 }); // the same again: nothing changes
    expect(feederOf(p, 'DB-1-R1').loadKw).toBeCloseTo(0.216, 6);
    p = removeLvPoint(p, 'P1');
    expect(feederOf(p, 'DB-1-R1').points?.ltg).toBe(9);
    expect(feederOf(p, 'DB-1-R1').loadKw).toBeCloseTo(0.18, 6);
  });

  it('existing saved project loads do NOT change until a user edits', () => {
    // Simulate an older saved project that already has placed points (including a luminaire) and pre-saved feeder loads.
    const existing: Project = {
      ...sampleProject,
      lvPoints: [
        { id: 'P1', type: 'ltg', feederId: 'DB-GF1-Y1', buildingId: 'V', levelId: 'GF', x: 2, y: 2, luminaire: { id: 'old18', label: 'Old 18W', watts: 18, lumens: 1800 } }
      ]
    };
    const before = existing.feeders.map((f) => ({ id: f.id, loadKw: f.loadKw, loadItems: f.loadItems, breakerRatingA: f.breakerRatingA, cableCsaMm2: f.cableCsaMm2 }));
    // Reading properties (circuit info, point watts, board summary) must not mutate or alter any feeder load.
    const info = lvCircuitInfo(existing, 'DB-GF1-Y1');
    expect(info).toBeDefined();
    expect(lvPointWatts(existing, existing.lvPoints![0])).toEqual({ watts: 18, source: 'luminaire' });
    expect(boardSummaryInfo(existing, existing.boards.find((b) => b.id === 'DB-GF1')!).connectedKw).toBeGreaterThan(0);
    const after = existing.feeders.map((f) => ({ id: f.id, loadKw: f.loadKw, loadItems: f.loadItems, breakerRatingA: f.breakerRatingA, cableCsaMm2: f.cableCsaMm2 }));
    expect(after).toEqual(before);
  });
});

describe('CAD device properties — rotation, mounting height, boards, ELV & export', () => {
  it('supports any rotation angle and records mounting height without affecting wiring lengths', () => {
    let p = makeProject();
    p = placeLvPoint(p, level, 'ltg', 'DB-1-R1', 2, 2).project;
    p = placeLvPoint(p, level, 'ltg', 'DB-1-R1', 5, 2).project;
    p = wireLevel(p, level).project;
    const lenBefore = levelWiring(p, level)[0].routeM;

    p = updateLvPoints(p, ['P1'], { rot: 37.5, tag: 'L1-01', mountingHeightM: 2.85, scale: 1.25 });
    p = updateLvPoints(p, ['P2'], { rot: -30, mountingHeightM: 3.1 });
    expect(p.lvPoints![0]).toMatchObject({ rot: 37.5, tag: 'L1-01', mountingHeightM: 2.85, scale: 1.25 });
    expect(p.lvPoints![1].rot).toBe(330);
    expect(normalizeDeg(720)).toBe(0);
    expect(sharedVal([37.5, 330])).toBe('varies');
    // Mounting height is recorded only: wiring length must be unchanged.
    expect(levelWiring(p, level)[0].routeM).toBe(lenBefore);
  });

  it('updates board voltage, rating, kind, IP and mounting height, and reads ELV power from the ELV catalogue', () => {
    let p = makeProject();
    p = placeBoard(p, 'DB-1', level, 1, 1);
    p = updateBoards(p, ['DB-1'], level, { name: 'Office DB', kind: 'EDB', ratedCurrentA: 125, voltageV: 415, ipRating: 'IP42', mountingHeightM: 1.5 });
    const b = p.boards.find((x) => x.id === 'DB-1')!;
    expect(b).toMatchObject({ name: 'Office DB', kind: 'EDB', ratedCurrentA: 125, voltageV: 415, ipRating: 'IP42', mountingHeightM: 1.5 });

    // ELV device: power is read-only from project.elv.catalogue (or defaults).
    p = placeDevices(p, 'V', 'GF', [{ type: 'camera', x: 3, y: 3 }]).project;
    const cam = p.elvDevices![0];
    expect(elvDeviceInfo(p, cam)).toMatchObject({ systemLabel: 'CCTV', powerText: '12.95 W', supplyText: '48 V DC PoE' });
    const customCat: Project = { ...p, elv: { catalogue: { cctv: { cameraW: 18 } } } };
    expect(elvDeviceInfo(customCat, cam).powerText).toBe('18 W');

    p = updateElvDevices(p, [cam.id], { rotationDeg: 135.5, tag: 'CAM-01', circuitRef: 'SW1/P04', mountingHeightM: 2.9 });
    expect(p.elvDevices![0]).toMatchObject({ rotationDeg: 135.5, tag: 'CAM-01', circuitRef: 'SW1/P04', mountingHeightM: 2.9 });
  });

  it('updates accessories and exports all placed devices with block + TAG/CCT/WATTS/MOUNT_H/SYSTEM attributes', () => {
    let p = makeProject();
    p = placeLvPoint(p, level, 'ltg', 'DB-1-R1', 2, 2).project;
    p = updateLvPoints(p, ['P1'], { rot: 45, tag: 'L1-01', watts: 36, mountingHeightM: 2.8 });
    p = placeAccessory(p, level, 'switch', 1, 2, { feederId: 'DB-1-R1' }).project;
    p = updateAccessories(p, ['A1'], { rot: 22.5, tag: 'SW-01', mountingHeightM: 1.2 });
    p = placeDevices(p, 'V', 'GF', [{ type: 'camera', x: 4, y: 4 }]).project;
    p = updateElvDevices(p, ['E1'], { tag: 'CAM-01', circuitRef: 'SW1/P01', mountingHeightM: 3.0 });

    const all = [...placedOn(p, level), ...elvPlacedOn(p, level)];
    const out = devicesExportOut(p, all, 0.001, 180);
    const lv = out.find((d) => d.tag === 'L1-01')!;
    expect(lv).toMatchObject({ layer: 'E-LV-POINTS', block: 'LVDS-LV-LTG', cct: 'DB-1/R1', watts: '36', mount_h: '2.80', system: 'LV' });
    expect(lv.rot).toBeCloseTo(Math.PI / 4, 6);
    const acc = out.find((d) => d.tag === 'SW-01')!;
    expect(acc).toMatchObject({ layer: 'E-LV-POINTS', cct: 'DB-1/R1', mount_h: '1.20', system: 'LV' });
    expect(acc.items?.length).toBeGreaterThan(0);
    const cam = out.find((d) => d.tag === 'CAM-01')!;
    expect(cam).toMatchObject({ layer: 'E-ELV-DEVICES', block: 'LVDS-ELV-CAMERA', cct: 'SW1/P01', watts: '12.95', mount_h: '3.00', system: 'CCTV' });
  });
});
