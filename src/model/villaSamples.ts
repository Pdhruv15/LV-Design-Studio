import { newProject, type Board, type BuildingInfo, type BuildingRoom, type Feeder, type LoadType, type PointType, type Project, type SpareWay } from '../types';
import { applyStartLevel } from './startLevel';
import { fixed } from './startSamples';
import { circuitWatts } from '../calc/loadSchedule';
import { DEFAULT_TYPES, newAssessment } from '../calc/loadAssessment';
import type { LaGroup } from '../calc/loadGroups';
import type { LpsInputs } from '../calc/lightningProtection';
import { DEFAULT_ROOM_TYPES } from '../calc/building';
import { LUMINAIRES, roomLighting, roomLightingDefaults, type RoomLightingResult } from '../calc/roomLighting';
import { PLAN_H, PLAN_W, VILLA_PLANS, roomOutline, type PlanRoom } from './villaPlans';
import type { LvPoint } from './cadDevices';
import { pvToSld } from './pvFeeder';
import { villaSpec } from './villaSpec';
import { DEFAULT_INVERTER, DEFAULT_PANEL, PV_DEFAULTS, sizePv, type PvSystem } from '../calc/solar';

/** The sample projects in docs/samples, made with the app's own functions, fixed ids and dates, so the files can be compared
 * byte for byte (villaSamples.test.ts); `npm run samples` writes them again.
 *  1. A G+1 villa: load schedule, SLD, voltage drop, short circuit, cable schedule, BOQ, lightning assessment, solar PV, floor plans,
 *     lighting and specification. All read the same boards, circuits and rooms, so they cannot differ.
 *  2. A 3-bedroom villa: a load assessment by room, W/m² per category. */
export const VILLA_FILE = '01-villa.lvds';
export const ASSESSMENT_FILE = '02-villa-load-assessment.lvds';

// ---- 1. G+1 villa: load schedule and SLD ----------------------------------------------------------------------------

/** Watts per point of both DBs (the WATT / UNIT row). A lighting point is the usual design allowance, not the lamp's watts. */
const WATTS: Partial<Record<PointType, number>> = { ltg: 60, exfan: 40, s13: 250, wh: 3000, cooker: 6000, s15: 1500, pump: 750 };

/** A final circuit: its slot (phase and way), name, points and cable length (m). The lights in the rooms come from the
 * lighting calculation; `ltg` here is only the lights outdoors, which it does not cover. `watts`: a water heater of its own size. */
type Row = [slot: string, name: string, points: Partial<Record<PointType, number>>, lengthM: number, type: LoadType, heaterW?: number];

// Ways 1 and 2 are lighting and the rest power, so no ELCB (one per two ways) mixes them.
const GROUND: Row[] = [
  ['R1', 'Majlis and powder room lighting', { exfan: 1 }, 20, 'lighting'],
  ['Y1', 'Living room, hall and corridor lighting', {}, 18, 'lighting'],
  ['B1', 'Kitchen and laundry lighting', { exfan: 2 }, 15, 'lighting'],
  ['R2', 'Guest bedroom and bathroom lighting', { exfan: 1 }, 22, 'lighting'],
  ['Y2', "Maid's and driver's rooms lighting", { exfan: 1 }, 25, 'lighting'],
  ['B2', 'Garage, plant rooms and garden lighting', { ltg: 6 }, 35, 'lighting'],
  ['R3', 'Cooker', { cooker: 1 }, 15, 'general'],
  ['Y3', 'Kitchen sockets', { s13: 6 }, 15, 'sockets'],
  ['B3', 'Kitchen water heater', { wh: 1 }, 15, 'general', 1500],
  ['Y4', 'Laundry sockets', { s15: 2 }, 16, 'sockets'],
  ['B4', 'Majlis sockets', { s13: 6 }, 22, 'sockets'],
  ['Y5', 'Guest bathroom water heater', { wh: 1 }, 24, 'general'],
  ['B5', 'Living room sockets', { s13: 6 }, 20, 'sockets'],
  ['R6', "Maid's, driver's and garage sockets", { s13: 6 }, 28, 'sockets'],
  ['R5', 'Guest bedroom sockets', { s13: 4 }, 24, 'sockets'],
  ['B6', "Maid's bathroom water heater", { wh: 1 }, 26, 'general'],
  ['B7', 'Water pump', { pump: 1 }, 30, 'motor']
];
const FIRST: Row[] = [
  ['R1', 'Bedroom 1 and bathroom lighting', { exfan: 1 }, 18, 'lighting'],
  ['Y1', 'Bedroom 2 and bathroom lighting', { exfan: 1 }, 20, 'lighting'],
  ['B1', 'Family lounge and balcony lighting', { ltg: 3 }, 28, 'lighting'],
  ['Y2', 'Corridor and stair lighting', {}, 15, 'lighting'],
  ['R3', 'Bathroom 1 water heater', { wh: 1 }, 18, 'general'],
  ['Y3', 'Bathroom 2 water heater', { wh: 1 }, 20, 'general'],
  ['B3', 'Bedroom 1 sockets', { s13: 6 }, 18, 'sockets'],
  ['R4', 'Corridor sockets', { s13: 4 }, 15, 'sockets'],
  ['B5', 'Bedroom 2 sockets', { s13: 6 }, 20, 'sockets'],
  ['B4', 'Family lounge sockets', { s13: 6 }, 16, 'sockets']
];
const spares = (...slots: string[]): SpareWay[] => slots.map((s, i) => ({ id: `sp${i + 1}`, kind: 'spare', phase: s[0] as 'R', way: Number(s.slice(1)), ratingA: 20 }));
/** The ducted split units on the roof (names short enough for the SLD): name, electrical kW, cable length (m). All three-phase. */
const AC: [string, number, number][] = [
  ['Majlis ducted AC', 5.5, 15],
  ['Living ducted AC', 6.5, 12],
  ['Guest/staff AC', 4.5, 18],
  ['Bed 1 ducted AC', 4, 10],
  ['Bed 2 ducted AC', 4, 14]
];

/** Preliminary lightning risk: an 18 × 14 m villa, 8.6 m to the top of the parapet, among houses of the same height. The
 * factors are typical entries for a dwelling, for the engineer to verify against the applicable standard. */
const LIGHTNING: LpsInputs = {
  lengthM: PLAN_W, widthM: PLAN_H, heightM: 8.6, method: 'mesh',
  risk: {
    shape: 'rectangle', thunderDays: 10, strikeRatio: 2, locationFactor: 0.5, fireRisk: 0.01, fireProvisions: 1, specialHazard: 1, typicalLoss: 0.01,
    tolerableRisk: 1e-5, damageProbability: { none: 1, IV: 0.2, III: 0.1, II: 0.05, I: 0.02 }, sensitivity: 1.5
  }
};

/** Rooftop PV, on grid and without batteries. The upper roof is 154 m² on wall centrelines (18 × 14 m less the lower roof and
 * the balcony); half is kept for the air conditioning units, water tank, access and shading. The roof is the smaller limit:
 * the array and inverter stay well under the villa's connected load. Typical module and inverter values, to replace with the chosen products'. */
export const VILLA_PV: PvSystem = {
  ...PV_DEFAULTS, mode: 'area', targetKwp: undefined, roofAreaM2: 154, roofUsePct: 50, tariff: undefined,
  panel: { ...DEFAULT_PANEL, betaVmpPct: -0.35 }, inverter: { ...DEFAULT_INVERTER, acKw: 15, mppts: 2 }
};

const BUILDING = 'villa';
const at = (level: string) => ({ building: BUILDING, level });

/** Rooms are lit to the app's own room types, but for the villa's corridors (100 lx) and plant rooms (200 lx). */
const LUX: Record<string, number> = { lobby: 100, plant: 200 };
const VILLA_BUILDING: BuildingInfo = {
  buildings: [{ id: BUILDING, name: 'Villa', use: 'Villa', levels: [
    { id: 'G', name: 'Ground floor', kind: 'ground', heightM: 4 }, { id: '1', name: 'First floor', kind: 'typical', heightM: 3.6 }, { id: 'R', name: 'Roof', kind: 'roof', heightM: 3 }
  ] }],
  rooms: VILLA_PLANS.flatMap((plan) => plan.rooms.map((r) => ({ plan, r }))).map(({ plan, r }, i): BuildingRoom => {
    const o = roomOutline(r);
    return { id: `R${i + 1}`, buildingId: BUILDING, levelId: plan.level, name: r.name, type: r.type, areaM2: Math.round((o[2][0] - o[0][0]) * (o[2][1] - o[0][1]) * 100) / 100, outline: o };
  }),
  roomTypes: DEFAULT_ROOM_TYPES.map((t) => (LUX[t.id] ? { ...t, lux: LUX[t.id] } : t))
};

/** The lighting calculation (lumen method) of every room on the plans. */
export const LIGHTING: { room: BuildingRoom; circuit: string; luminaire: (typeof LUMINAIRES)[number]; targetLux: number; result: RoomLightingResult }[] = VILLA_PLANS.flatMap((p) => p.rooms).map((r: PlanRoom, i) => {
  const room = VILLA_BUILDING.rooms[i], luminaire = LUMINAIRES.find((l) => l.id === r.luminaire)!;
  const x = roomLightingDefaults({ ...newProject(''), building: VILLA_BUILDING }, room);
  return { room, circuit: r.circuit, luminaire, targetLux: x.targetLux, result: roomLighting(room.outline!, { ...x, lumens: luminaire.lumens, watts: luminaire.watts, shrMax: luminaire.shrMax }) };
});
const lights = (): LvPoint[] => LIGHTING.flatMap(({ room, circuit, luminaire: { id, label, watts, lumens }, result }) => result.points.map(([x, y]) => (
  { type: 'ltg' as const, feederId: circuit, buildingId: BUILDING, levelId: room.levelId, x, y, luminaire: { id, label, watts, lumens } }))).map((d, i) => ({ id: `P${i + 1}`, ...d }));

/** Breaker (A) and cable (mm²) of a final circuit by its type. The test runs the app's checks on every one. */
const SIZE: Partial<Record<LoadType, [breakerA: number, csaMm2: number]>> = { lighting: [10, 2.5], sockets: [20, 4], general: [20, 4], motor: [16, 4] };
const COOKER: [number, number] = [32, 10];

function finalCircuits(board: Board, rows: Row[]): Feeder[] {
  return rows.map(([slot, name, own, lengthM, loadType, heaterW]) => {
    const id = `${board.id}-${slot}`, lights = LIGHTING.filter((x) => x.circuit === id).reduce((n, x) => n + x.result.count, own.ltg ?? 0);
    const points = lights ? { ...own, ltg: lights } : own;
    const [breakerRatingA, cableCsaMm2] = points.cooker ? COOKER : SIZE[loadType]!;
    const f: Feeder = {
      id, boardId: board.id, name, room: name, points, loadKw: 0, demandFactor: 1, powerFactor: loadType === 'general' ? 1 : 0.9, lengthM,
      cableCsaMm2, cores: 2, breakerRatingA, breakerIcuKa: 10, phase: slot[0] as 'R' | 'Y' | 'B', way: Number(slot.slice(1)), loadType, circuitPurpose: loadType === 'sockets' ? 'sockets' : 'fixed',
      ...(heaterW ? { loadItems: [{ name: 'Water heater', pointType: 'wh' as const, quantity: 1, unitWatts: heaterW }] } : {})
    };
    return { ...f, loadKw: circuitWatts(f, board) / 1000 };
  });
}

const feederTo = (b: Board, name: string, cableCsaMm2: number, lengthM: number): Feeder => ({
  id: `INC-${b.id}`, boardId: 'MDB-1', name, loadKw: 0, demandFactor: 1, powerFactor: 0.9, lengthM, cableCsaMm2, cores: 4, breakerRatingA: b.ratedCurrentA!, breakerIcuKa: 25, feedsBoardId: b.id
});

export function villaSample(): Project {
  const start = applyStartLevel(newProject('Sample 1 — G+1 villa, one project, all studies'), { level: 'source' });
  // 30 mA on every group: the lighting groups also serve the bathrooms.
  const gf: Board = { id: 'DB-GF', name: 'Ground floor DB', kind: 'DB', upstreamId: 'MDB-1', ratedCurrentA: 63, level: at('G'), location: 'Ground floor corridor', ipRating: 'IP42', pointWatts: WATTS, elcbSensitivityMa: 30, spareWays: spares('R4', 'Y6', 'R7', 'Y7') };
  const ff: Board = { ...gf, id: 'DB-FF', name: 'First floor DB', ratedCurrentA: 40, spareWays: spares('R2', 'B2', 'Y4', 'R5', 'Y5'), level: at('1'), location: 'First floor corridor' };
  const roof: Board = { id: 'SMDB-RF', name: 'Roof SMDB (air conditioning)', kind: 'SMDB', upstreamId: 'MDB-1', ratedCurrentA: 63, level: at('R'), location: 'Roof', ipRating: 'IP65', busbarMaterial: 'copper' };
  const mdb: Board = {
    id: 'MDB-1', name: 'Main distribution board', kind: 'MDB', ratedCurrentA: 125, level: at('G'), location: 'Ground floor electrical room', ipRating: 'IP42', busbarMaterial: 'copper',
    supply: { fedFrom: 'Source', device: 'MCCB', ratingA: 125, faultKa: 16, meter: '3-PH', incomer: { cableCsaMm2: 50, lengthM: 20, cores: 4 } }
  };
  const villa: Project = {
    ...start,
    building: VILLA_BUILDING,
    cadPlans: VILLA_PLANS.map((x) => ({ building: BUILDING, level: x.level, file: x.file, units: 4 })),
    lvPoints: lights(),
    boards: [mdb, roof, gf, ff],
    // Every busbar, and the far end of the longest final circuit (the lowest fault level).
    faultPoints: [...[mdb, roof, gf, ff].map((b, i) => ({ id: `F${i + 1}`, boardId: b.id })), { id: 'F5', feederId: 'DB-GF-B2', distanceM: 35 }],
    lightning: LIGHTNING,
    boq: { projectType: 'new-installation', includeSchedulePoints: true },
    feeders: [
      feederTo(roof, 'Feeder to roof SMDB', 25, 20), feederTo(gf, 'Feeder to ground floor DB', 25, 10), feederTo(ff, 'Feeder to first floor DB', 10, 15),
      ...AC.map(([name, loadKw, lengthM], i): Feeder => ({
        id: `AC-${i + 1}`, boardId: roof.id, name, loadKw, demandFactor: 1, powerFactor: 0.85, lengthM, cableCsaMm2: 4, cores: 4, breakerRatingA: loadKw > 5 ? 20 : 16, breakerIcuKa: 10,
         loadType: 'hvac', circuitPurpose: 'fixed', localIsolator: true
      })),
      ...finalCircuits(gf, GROUND), ...finalCircuits(ff, FIRST)
    ]
  };
  const pv = pvToSld(villa, VILLA_PV, sizePv(VILLA_PV, villa.voltageV), mdb.id)!;
  // The breaker of the solar study (1.25 × the inverter current) and a cable with a low voltage rise, as typed in practice.
  const done: Project = { ...pv.project, feeders: pv.project.feeders.map((f) => (f.generation ? { ...f, breakerRatingA: 32, breakerIcuKa: 25, cableCsaMm2: 10 } : f)) };
  const rooms = LIGHTING.map(({ room, luminaire, targetLux, result }) => ({ name: room.name, luxTarget: targetLux, lux: result.achievedLux, count: result.count, light: luminaire.label }));
  return fixed({ ...done, spec: villaSpec(done, rooms) }, 'sample-villa');
}

// ---- 2. 3-bedroom villa: load assessment ----------------------------------------------------------------------------

/** A space: m² and connected W/m² (air conditioning is electrical, not cooling, W/m²). */
interface Space { name: string; m2: number; ltg: number; pwr: number; ac?: number; kitchen?: number; heaterKw?: number; outdoor?: true; note?: string }
export const VILLA_SPACES: Space[] = [
  { name: 'Bedroom 1 (king size)', m2: 30, ltg: 8, pwr: 20, ac: 60 },
  { name: 'Bathroom 1', m2: 8, ltg: 10, pwr: 25, heaterKw: 3 },
  { name: 'Bedroom 2 (king size)', m2: 28, ltg: 8, pwr: 20, ac: 60 },
  { name: 'Bathroom 2', m2: 7, ltg: 10, pwr: 25, heaterKw: 3 },
  { name: 'Guest bedroom', m2: 16, ltg: 8, pwr: 20, ac: 60 },
  { name: 'Guest bathroom', m2: 5, ltg: 10, pwr: 25, heaterKw: 3 },
  { name: 'Living room', m2: 36, ltg: 10, pwr: 25, ac: 70 },
  { name: 'Kitchen', m2: 18, ltg: 12, pwr: 50, ac: 80, kitchen: 500 },
  { name: 'Majlis', m2: 32, ltg: 12, pwr: 20, ac: 80 },
  { name: 'Powder room', m2: 4, ltg: 10, pwr: 15 },
  { name: 'Laundry', m2: 8, ltg: 8, pwr: 300, note: 'Washing machine and dryer' },
  { name: "Maid's room", m2: 10, ltg: 8, pwr: 20, ac: 60 },
  { name: "Maid's bathroom", m2: 4, ltg: 10, pwr: 25, heaterKw: 3 },
  { name: "Driver's room", m2: 12, ltg: 8, pwr: 20, ac: 60 },
  { name: 'Garage', m2: 36, ltg: 5, pwr: 10 },
  { name: 'Pump room', m2: 6, ltg: 5, pwr: 250, note: 'Transfer and booster pumps' },
  { name: 'Garden lighting', m2: 200, ltg: 2, pwr: 0, outdoor: true }
];
const DIVERSITY = 0.8;

const category = (id: string, name: string, pf: number, of: (s: Space) => number | undefined): LaGroup => ({
  id, name, kind: 'services', pf, uf: 1, df: DIVERSITY,
  types: [{ id: `${id}-t`, label: name, qty: 1, rows: VILLA_SPACES.filter((s) => of(s)).map((s, i) => ({ id: `${id}-r${i + 1}`, label: s.name, area: s.m2, density: of(s), ...(id === 'pwr' && s.note ? { remarks: s.note } : {}) })) }]
});

export function assessmentSample(): Project {
  const start = applyStartLevel(newProject('Sample 2 — 3-bedroom villa, load assessment'), { level: 'source' });
  const villa = DEFAULT_TYPES.find((t) => t.id === 'villa')!;
  const a = newAssessment(villa, { gfaM2: VILLA_SPACES.filter((s) => !s.outdoor).reduce((sum, s) => sum + s.m2, 0), floors: 2, parkingM2: 0 }, { types: [] });
  return fixed({
    ...start,
    boards: start.boards.map((b): Board => ({ ...b, ratedCurrentA: 100, supply: { fedFrom: 'Source', device: 'MCCB', ratingA: 100, faultKa: 16 } })),
    loadAssessment: {
      ...a, typeLabel: 'Villa, 3 bedrooms', essentialPct: 0, areaMode: 'm2', acBasis: 'electrical',
      rows: VILLA_SPACES.map((s, i) => ({ id: `s${i + 1}`, label: s.name, areaM2: s.m2, ltg: s.ltg, pwr: s.pwr, clg: s.ac ?? 0, ...(s.outdoor ? { location: 'oo' as const } : s.ac ? {} : { location: 'nc' as const }) })),
      services: { ...a.services, cool: 'split', dhw: 'none', cook: 'none', evPct: 0, pool: false },
      // The 0.8 is on every category; the site coincidence is 1, so it is not applied twice.
      supply: { ...a.supply, coincidence: 1, voltage: start.voltageV },
      groups: [
        category('ltg', 'Lighting', 0.95, (s) => s.ltg),
        category('pwr', 'Small power', 0.9, (s) => s.pwr),
        { id: 'wh', name: 'Water heaters', kind: 'services', pf: 1, uf: 1, df: DIVERSITY, types: [{ id: 'wh-t', label: 'Water heaters', qty: 1, rows: VILLA_SPACES.filter((s) => s.heaterKw).map((s, i) => ({ id: `wh-r${i + 1}`, label: `${s.name} water heater, ${s.heaterKw} kW`, kw: s.heaterKw })) }] },
        category('ac', 'HVAC (ducted split AC)', 0.85, (s) => s.ac),
        category('kit', 'Kitchen equipment', 0.95, (s) => s.kitchen),
        { id: 'ev', name: 'EV charger', kind: 'services', pf: 0.98, uf: 1, df: DIVERSITY, types: [{ id: 'ev-t', label: 'EV charger', qty: 1, rows: [{ id: 'ev-r1', label: 'EV charger, 7 kW', kw: 7 }] }] }
      ]
    }
  }, 'sample-assessment');
}
