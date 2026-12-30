import type { Board, BuildingInfo, BuildingLevel, BuildingRoom, LevelKind, Project, ProjectBuilding, RoomType } from '../types';
import { boardTotals } from './summary';
import { catalog } from '../database/catalog';
import type { SpaceArea, SpacePlan } from '../types';

/** Architectural information as project parameters: GFA and floors from
 * the levels (typical floors counted as many times as they repeat), room
 * loads from their type's W/m², totals per level, building and DB, and a
 * check of each DB's scheduled load against the rooms it serves. */

/** PLACEHOLDER densities — not authority figures. Replace them with your
 * own (Building → Room types); your library is kept on this computer. */
export const DEFAULT_ROOM_TYPES: RoomType[] = [
  { id: 'apartment', label: 'Apartment', wPerM2: 80, demandFactor: 0.7, lux: 150 },
  { id: 'villa', label: 'Villa', wPerM2: 70, demandFactor: 0.7, lux: 150 },
  { id: 'office', label: 'Office', wPerM2: 100, demandFactor: 0.8, lux: 500 },
  { id: 'retail', label: 'Retail / shop', wPerM2: 120, demandFactor: 0.8, lux: 500 },
  { id: 'fnb', label: 'F&B / restaurant', wPerM2: 150, demandFactor: 0.8, lux: 300 },
  { id: 'hotel', label: 'Hotel room', wPerM2: 90, demandFactor: 0.7, lux: 200 },
  { id: 'lobby', label: 'Lobby / corridor', wPerM2: 40, demandFactor: 0.9, lux: 200 },
  { id: 'toilet', label: 'Toilet / pantry', wPerM2: 30, demandFactor: 0.8, lux: 200 },
  { id: 'gym', label: 'Gym / amenity', wPerM2: 80, demandFactor: 0.8, lux: 300 },
  { id: 'parking', label: 'Car park', wPerM2: 10, demandFactor: 0.9, lux: 75 },
  { id: 'plant', label: 'Plant / electrical room', wPerM2: 20, demandFactor: 0.8, lux: 300 },
  { id: 'store', label: 'Store', wPerM2: 15, demandFactor: 0.8, lux: 150 },
  { id: 'living', label: 'Flat — living / dining', wPerM2: 150, demandFactor: 0.7, lux: 150 },
  { id: 'bedroom', label: 'Flat — bedroom', wPerM2: 140, demandFactor: 0.7, lux: 100 },
  { id: 'kitchen', label: 'Flat — kitchen', wPerM2: 350, demandFactor: 0.6, lux: 300 },
  { id: 'bathroom', label: 'Flat — bathroom', wPerM2: 300, demandFactor: 0.6, lux: 150 }
];

export const LEVEL_KINDS: { value: LevelKind; label: string; short: string }[] = [
  { value: 'basement', label: 'Basement', short: 'B' },
  { value: 'ground', label: 'Ground', short: 'G' },
  { value: 'podium', label: 'Podium', short: 'P' },
  { value: 'typical', label: 'Typical', short: '' },
  { value: 'roof', label: 'Roof', short: 'R' },
  { value: 'other', label: 'Other', short: 'M' }
];

export const emptyBuildingInfo = (): BuildingInfo => ({ buildings: [], rooms: [] });
export const buildingInfoOf = (p: Project): BuildingInfo => p.building ?? emptyBuildingInfo();
/** The project's room types, else your library (RoomTypes.xlsx), else the placeholders. */
export const roomTypesOf = (info: BuildingInfo): RoomType[] => info.roomTypes ?? (catalog().roomTypes.length ? catalog().roomTypes : DEFAULT_ROOM_TYPES);

export const newBuilding = (id: string, name = 'Building'): ProjectBuilding => ({
  id, name, levels: [
    { id: `${id}-G`, name: 'Ground', kind: 'ground', heightM: 4.5 },
    { id: `${id}-T`, name: 'Typical floors', kind: 'typical', heightM: 3.6, count: 10 },
    { id: `${id}-R`, name: 'Roof', kind: 'roof', heightM: 3 }
  ]
});

const countOf = (l: BuildingLevel) => Math.max(1, Math.round(l.count ?? 1));
/** How many identical buildings this one stands for. */
export const buildingCount = (b: ProjectBuilding): number =>
  b.count !== undefined && Number.isFinite(b.count) ? Math.max(1, Math.round(b.count)) : 1;
/** "02": how the copies of an identical building are named, in names, DB ids and generated tags. */
export const copyTag = (copy: number): string => String(copy).padStart(2, '0');
/** Which copy of its building a generated DB belongs to; 1 for every other board. */
export function copyOfBoard(b: Board): number {
  const at = b.level ? `${b.level.building}:` : '';
  const m = at && b.generated?.startsWith(at) ? /^(\d{2,}):/.exec(b.generated.slice(at.length)) : null;
  return m ? Number(m[1]) : 1;
}
/** Generated DBs of copies the building no longer has (its quantity was lowered): still in the project and its loads. */
export const surplusDbs = (p: Project, b: ProjectBuilding): string[] => p.boards.filter((x) => x.level?.building === b.id && copyOfBoard(x) > buildingCount(b)).map((x) => x.id);

export interface LevelInfo {
  level: BuildingLevel;
  count: number;
  /** Finished floor level of the first of its floors, from the ground floor (basements negative). */
  elevationM: number;
  grossM2: number; // all its floors
  roomsM2: number; // all its floors
  connectedKw: number; // all its floors
  demandKw: number; // all its floors
  perFloorDemandKw: number;
}

export interface BuildingSummary {
  building: ProjectBuilding;
  levels: LevelInfo[];
  floors: number; // every floor, typical counted
  aboveGround: number;
  basements: number;
  /** e.g. "2B + G + 2P + 20 + R". */
  description: string;
  gfaM2: number;
  gfaFromLevels: number;
  buaM2: number;
  roomsM2: number;
  heightM: number; // ground to the top of the roof level
  connectedKw: number;
  demandKw: number;
}

export interface RoomLoad {
  room: BuildingRoom;
  type?: RoomType;
  /** Room count × the level's identical floors. */
  total: number;
  areaM2: number; // all of them
  equipmentKw: number; // total connected equipment, all the identical rooms and floors
  connectedKw: number;
  demandKw: number;
}

/** Equipment load of a room (one room): 0 kW when missing, negative or non-finite;
 * demand factor 1 when missing or non-finite, else clamped to 0..1. */
export function roomEquipment(r: BuildingRoom): { kw: number; demandFactor: number } {
  const kw = r.equipmentKw !== undefined && Number.isFinite(r.equipmentKw) && r.equipmentKw > 0 ? r.equipmentKw : 0;
  const df = r.equipmentDemand;
  const demandFactor = df !== undefined && Number.isFinite(df) ? Math.min(1, Math.max(0, df)) : 1;
  return { kw, demandFactor };
}

export function roomLoad(info: BuildingInfo, r: BuildingRoom): RoomLoad {
  const type = roomTypesOf(info).find((t) => t.id === r.type);
  const level = info.buildings.find((b) => b.id === r.buildingId)?.levels.find((l) => l.id === r.levelId);
  const total = Math.max(1, Math.round(r.count ?? 1)) * (level ? countOf(level) : 1);
  const areaM2 = r.areaM2 * total;
  const areaKw = (areaM2 * (type?.wPerM2 ?? 0)) / 1000;
  const eq = roomEquipment(r);
  const equipmentKw = eq.kw * total;
  return {
    room: r, type, total, areaM2, equipmentKw,
    connectedKw: areaKw + equipmentKw,
    demandKw: areaKw * (type?.demandFactor ?? 1) + equipmentKw * eq.demandFactor
  };
}

/** A room of a flat (unit type) placed on a level, with all its copies. */
export interface UnitRoomLoad { levelId: string; type: string; areaM2: number; connectedKw: number; demandKw: number }

/** The rooms of the flats placed on a building's levels: flats per floor × the level's identical floors. */
export function unitRoomLoads(info: BuildingInfo, b: ProjectBuilding): UnitRoomLoad[] {
  const types = roomTypesOf(info);
  const out: UnitRoomLoad[] = [];
  for (const l of b.levels) {
    for (const u of l.units ?? []) {
      const ut = info.unitTypes?.find((x) => x.id === u.unitTypeId);
      const n = Math.max(0, Math.round(u.count)) * countOf(l);
      if (!ut || !n) continue;
      for (const r of ut.rooms) {
        const t = types.find((x) => x.id === r.type);
        const areaM2 = r.areaM2 * n;
        const connectedKw = (areaM2 * (t?.wPerM2 ?? 0)) / 1000;
        out.push({ levelId: l.id, type: r.type, areaM2, connectedKw, demandKw: connectedKw * (t?.demandFactor ?? 1) });
      }
    }
  }
  return out;
}

/** A room type that is a car park: the Car park type, or one set to count as the
 * assessment's car park. */
export const CAR_PARK_SPACE = 'carpark';
export function isCarParkType(info: BuildingInfo, typeId: string): boolean {
  return typeId === 'parking' || roomTypesOf(info).find((t) => t.id === typeId)?.laSpace === CAR_PARK_SPACE;
}

/** Car park area of a building: its Car park rooms, every copy on every identical
 * floor; when none are entered, the gross area of its basements. */
export function carParkAreaOf(info: BuildingInfo, b: ProjectBuilding): number {
  const rooms = info.rooms.filter((r) => r.buildingId === b.id && isCarParkType(info, r.type));
  if (rooms.length) return rooms.reduce((s, r) => s + roomLoad(info, r).areaM2, 0);
  return b.levels.filter((l) => l.kind === 'basement').reduce((s, l) => s + (l.grossM2 ?? 0) * countOf(l), 0);
}

export function summarizeBuilding(info: BuildingInfo, b: ProjectBuilding): BuildingSummary {
  // Rooms entered on the levels, and the rooms of the flats placed on them.
  const loads: { levelId: string; areaM2: number; connectedKw: number; demandKw: number }[] = [
    ...info.rooms.filter((r) => r.buildingId === b.id).map((r) => ({ ...roomLoad(info, r), levelId: r.levelId })),
    ...unitRoomLoads(info, b)
  ];
  // Elevations: basements go down from the ground floor (the one listed
  // last is just below it), the other levels up, in the order listed.
  const below = b.levels.filter((l) => l.kind === 'basement');
  const above = b.levels.filter((l) => l.kind !== 'basement');
  const elev = new Map<string, number>();
  let z = 0;
  for (let i = below.length - 1; i >= 0; i--) { z -= below[i].heightM * countOf(below[i]); elev.set(below[i].id, z); }
  z = 0;
  for (const l of above) { elev.set(l.id, z); z += l.heightM * countOf(l); }
  const levels: LevelInfo[] = b.levels.map((l) => {
    const ls = loads.filter((x) => x.levelId === l.id);
    const count = countOf(l);
    const demandKw = ls.reduce((s, x) => s + x.demandKw, 0);
    return {
      level: l, count, elevationM: elev.get(l.id) ?? 0, grossM2: (l.grossM2 ?? 0) * count,
      roomsM2: ls.reduce((s, x) => s + x.areaM2, 0), connectedKw: ls.reduce((s, x) => s + x.connectedKw, 0), demandKw, perFloorDemandKw: demandKw / count
    };
  });
  const floors = levels.reduce((s, l) => s + l.count, 0);
  const basements = levels.filter((l) => l.level.kind === 'basement').reduce((s, l) => s + l.count, 0);
  const parts: string[] = [];
  for (const k of LEVEL_KINDS) {
    const n = levels.filter((l) => l.level.kind === k.value).reduce((s, l) => s + l.count, 0);
    if (!n) continue;
    parts.push(k.value === 'typical' ? String(n) : `${n > 1 ? n : ''}${k.short}`);
  }
  const gfaFromLevels = levels.reduce((s, l) => s + l.grossM2, 0);
  const gfaM2 = b.gfaM2 ?? gfaFromLevels;
  return {
    building: b, levels, floors, basements, aboveGround: floors - basements, description: parts.join(' + '),
    gfaM2, gfaFromLevels, buaM2: b.buaM2 ?? gfaM2, roomsM2: levels.reduce((s, l) => s + l.roomsM2, 0),
    heightM: z, connectedKw: levels.reduce((s, l) => s + l.connectedKw, 0), demandKw: levels.reduce((s, l) => s + l.demandKw, 0)
  };
}

/** Built-up area for the DEWA forms: typed in Project settings, else the buildings'. */
export function builtUpAreaOf(p: Project): number | undefined {
  if (p.info?.builtUpAreaM2) return p.info.builtUpAreaM2;
  const info = p.building;
  if (!info?.buildings.length) return undefined;
  const total = info.buildings.reduce((s, b) => s + summarizeBuilding(info, b).buaM2 * buildingCount(b), 0);
  return total > 0 ? Math.round(total) : undefined;
}

export interface DbCheck {
  boardId: string;
  rooms: RoomLoad[];
  areaM2: number;
  expectedKw: number; // the rooms' demand from their types
  scheduledKw: number; // the board's demand in the design
  ratio?: number; // scheduled ÷ expected
  wPerM2: number; // scheduled demand ÷ area
  status: 'ok' | 'warn';
}

/** Each DB against the rooms it serves: its designed demand vs what the
 * room types suggest (within ± tolerance is fine). */
export function dbChecks(p: Project, tolerance = 0.3): DbCheck[] {
  const info = p.building;
  if (!info) return [];
  const by = new Map<string, RoomLoad[]>();
  for (const r of info.rooms) if (r.boardId) by.set(r.boardId, [...(by.get(r.boardId) ?? []), roomLoad(info, r)]);
  return [...by.entries()].filter(([id]) => p.boards.some((b) => b.id === id)).map(([boardId, rooms]) => {
    const areaM2 = rooms.reduce((s, x) => s + x.areaM2, 0);
    const expectedKw = rooms.reduce((s, x) => s + x.demandKw, 0);
    const scheduledKw = boardTotals(p, boardId).demandKw;
    const ratio = expectedKw > 0 ? scheduledKw / expectedKw : undefined;
    return {
      boardId, rooms, areaM2, expectedKw, scheduledKw, ratio, wPerM2: areaM2 > 0 ? (scheduledKw * 1000) / areaM2 : 0,
      status: ratio === undefined || Math.abs(ratio - 1) <= tolerance ? 'ok' : 'warn'
    };
  });
}

/** A new room ID: one above the highest R-number in use, so an ID is never given to a second room (a deleted room's
 * ID stays unused; links to it from other data must not move to a new room). */
export function nextRoomId(rooms: { id: string }[]): string {
  const top = rooms.reduce((m, r) => Math.max(m, /^R(\d+)$/.test(r.id) ? Number(r.id.slice(1)) : 0), 0);
  return `R${top + 1}`;
}

/** Rooms pasted from an architect's area schedule (Excel / CSV): columns
 * Level, Room, Type, Area (m²), Count, DB, Equipment (kW), Equipment demand
 * factor (the last four optional) — a header row is skipped. Unknown
 * levels are added to the building; unknown types are matched by name, or
 * added with the placeholder density of "Store" (edit them after). */
export function roomsFromTable(info: BuildingInfo, buildingId: string, text: string): { info: BuildingInfo; added: number; newTypes: string[]; newLevels: string[] } {
  const rows = text.split(/\r?\n/).map((l) => l.split(/\t|;|,(?=(?:[^"]*"[^"]*")*[^"]*$)/).map((c) => c.trim().replace(/^"|"$/g, ''))).filter((r) => r.some(Boolean));
  const b = info.buildings.find((x) => x.id === buildingId);
  if (!b) return { info, added: 0, newTypes: [], newLevels: [] };
  const levels = [...b.levels];
  const types = [...roomTypesOf(info)];
  const newTypes: string[] = [];
  const newLevels: string[] = [];
  const rooms: BuildingRoom[] = [];
  const norm = (s: string) => s.toLowerCase().replace(/[^a-z0-9]/g, '');
  for (const r of rows) {
    const [levelName, name, typeName, area, count, db, eqKwCol, eqDfCol] = r;
    const areaM2 = Number(String(area ?? '').replace(/[^0-9.]/g, ''));
    if (!name || !(areaM2 > 0)) continue; // header or blank
    let level = levels.find((l) => norm(l.name) === norm(levelName ?? '') || norm(l.id) === norm(levelName ?? ''));
    if (!level) {
      level = { id: `${b.id}-L${levels.length + 1}`, name: levelName || 'Level', kind: /^b/i.test(levelName ?? '') ? 'basement' : /roof/i.test(levelName ?? '') ? 'roof' : /^g/i.test(levelName ?? '') ? 'ground' : 'other', heightM: 3.6 };
      // Basements at the bottom, a roof on top, anything else below the roof.
      const roofAt = levels.findIndex((l) => l.kind === 'roof');
      if (level.kind === 'basement') levels.splice(levels.filter((l) => l.kind === 'basement').length, 0, level);
      else if (level.kind === 'roof' || roofAt < 0) levels.push(level);
      else levels.splice(roofAt, 0, level);
      newLevels.push(level.name);
    }
    let type = types.find((t) => norm(t.label) === norm(typeName ?? '') || norm(t.id) === norm(typeName ?? '') || (typeName && norm(t.label).startsWith(norm(typeName))));
    if (!type && typeName) {
      type = { id: norm(typeName) || `type${types.length + 1}`, label: typeName, wPerM2: 15, demandFactor: 0.8 };
      types.push(type);
      newTypes.push(typeName);
    }
    const eqKw = eqKwCol !== undefined && eqKwCol !== '' ? Number(eqKwCol) : NaN;
    const eqDf = eqDfCol !== undefined && eqDfCol !== '' ? Number(eqDfCol) : NaN;
    rooms.push({
      id: nextRoomId([...info.rooms, ...rooms]), buildingId: b.id, levelId: level.id, name, type: type?.id ?? 'store', areaM2,
      count: Number(count) > 1 ? Math.round(Number(count)) : undefined, boardId: db || undefined,
      ...(Number.isFinite(eqKw) && eqKw > 0 ? { equipmentKw: eqKw, ...(Number.isFinite(eqDf) && eqDf >= 0 && eqDf <= 1 ? { equipmentDemand: eqDf } : {}) } : {})
    });
  }
  return {
    info: { ...info, buildings: info.buildings.map((x) => (x.id === b.id ? { ...x, levels } : x)), rooms: [...info.rooms, ...rooms], roomTypes: newTypes.length || info.roomTypes ? types : undefined },
    added: rooms.length, newTypes, newLevels
  };
}

// ---- Room type library on this computer ---------------------------------------

const KEY = 'lvds.roomTypes';
export function loadRoomTypeLibrary(): RoomType[] | null {
  try { const v = JSON.parse(localStorage.getItem(KEY) ?? 'null'); return Array.isArray(v) ? v : null; } catch { return null; }
}
export function saveRoomTypeLibrary(t: RoomType[]): boolean {
  try { localStorage.setItem(KEY, JSON.stringify(t)); return true; } catch { return false; }
}

/** Space planning areas from the rooms: one area per room (all its copies) and one per
 * flat layout placed on a level (all its flats, with the W/m² and demand factor of its
 * rooms together), the room types as the use types. Panels already given to an area are kept. */
export function spaceAreasFromRooms(info: BuildingInfo, plan: SpacePlan): SpacePlan {
  const keep = new Map(plan.areas.map((a) => [a.id, a.panel]));
  const types = roomTypesOf(info);
  const flats: SpaceArea[] = info.buildings.flatMap((b) => {
    const qty = buildingCount(b);
    return b.levels.flatMap((l) => (l.units ?? []).flatMap((u): SpaceArea[] => {
      const ut = info.unitTypes?.find((x) => x.id === u.unitTypeId);
      const n = Math.max(0, Math.round(u.count)) * countOf(l) * qty;
      const each = ut?.rooms.reduce((s, r) => s + r.areaM2, 0) ?? 0;
      if (!ut || !n || !(each > 0)) return [];
      // One flat's connected and demand load from its rooms' types.
      const kw = ut.rooms.reduce((s, r) => s + (r.areaM2 * (types.find((t) => t.id === r.type)?.wPerM2 ?? 0)) / 1000, 0);
      const demand = ut.rooms.reduce((s, r) => { const t = types.find((x) => x.id === r.type); return s + ((r.areaM2 * (t?.wPerM2 ?? 0)) / 1000) * (t?.demandFactor ?? 1); }, 0);
      const id = `unit-${l.id}-${ut.id}`;
      return [{
        id, building: b.name, floor: `${l.name}${countOf(l) > 1 ? ` (×${countOf(l)})` : ''}`, level: { building: b.id, level: l.id },
        name: `${ut.name} ×${n}`, use: types.some((t) => t.id === 'apartment') ? 'apartment' : ut.rooms[0].type, areaM2: Math.round(each * n * 10) / 10,
        wPerM2: Math.round(((kw * 1000) / each) * 10) / 10, demandFactor: kw > 0 ? Math.round((demand / kw) * 100) / 100 : 1, panel: keep.get(id)
      }];
    }));
  });
  const rooms: SpaceArea[] = info.rooms.flatMap((r): SpaceArea[] => {
    const b = info.buildings.find((x) => x.id === r.buildingId);
    const l = b?.levels.find((x) => x.id === r.levelId);
    const qty = b ? buildingCount(b) : 1;
    const load = roomLoad(info, r);
    const total = load.total * qty;
    const id = `room-${r.id}`;
    const floor = l ? `${l.name}${countOf(l) > 1 ? ` (×${countOf(l)})` : ''}` : undefined;
    const level = b && l ? { level: { building: b.id, level: l.id } } : {};
    const name = `${r.name}${total > 1 ? ` ×${total}` : ''}`;
    const panel = keep.get(id);
    const area: SpaceArea = {
      id, building: b?.name ?? '', floor, ...level,
      name, use: r.type, areaM2: Math.round(load.areaM2 * qty * 10) / 10, panel
    };
    if (!(load.equipmentKw > 0)) return [area];
    const eqId = `${id}-eq`;
    const eq = roomEquipment(r);
    return [area, {
      id: eqId, building: b?.name ?? '', floor, ...level,
      name: `${name} equipment`, use: r.type, kw: load.equipmentKw * qty, demandFactor: eq.demandFactor, panel: keep.get(eqId) ?? panel
    }];
  });
  return { ...plan, areas: [...rooms, ...flats], uses: types.map(({ id, label, wPerM2, demandFactor }) => ({ id, label, wPerM2, demandFactor })) };
}

/** Every floor of the building, bottom to top, with a short tag (B2, B1, G, L1… R). */
export interface FloorInstance { level: BuildingLevel; index: number; tag: string; name: string; elevationM: number }
export function floorsOf(info: BuildingInfo, b: ProjectBuilding): FloorInstance[] {
  const sum = summarizeBuilding(info, b);
  const out: FloorInstance[] = [];
  const basements = sum.levels.filter((l) => l.level.kind === 'basement').reduce((s, l) => s + l.count, 0);
  let bIdx = basements, upper = 0, podium = 0, mezz = 0;
  for (const li of sum.levels) {
    for (let k = 0; k < li.count; k++) {
      const l = li.level;
      let tag: string;
      if (l.kind === 'basement') tag = `B${bIdx--}`;
      else if (l.kind === 'ground') tag = 'G';
      else if (l.kind === 'roof') tag = 'R';
      else if (l.kind === 'podium') tag = `P${++podium}`;
      else if (l.kind === 'other') tag = `M${++mezz}`;
      else tag = `L${String(++upper).padStart(2, '0')}`;
      out.push({ level: l, index: k, tag, name: li.count > 1 ? `${l.name} (${tag})` : l.name, elevationM: li.elevationM + k * l.heightM });
    }
  }
  return out;
}

/** The levels of one use of a mixed-use building, with their figures. */
export interface BuildingUse {
  typeId?: string; // absent: the building's own type
  label: string; // empty: the building has no type yet
  levels: BuildingLevel[];
  floors: number;
  grossM2: number;
  roomsM2: number;
  connectedKw: number;
  demandKw: number;
  /** "4 to 9, basement, roof". */
  where: string;
}

/** "1 to 3, 5" from floor numbers bottom to top. */
function runs(ns: number[]): string {
  const out: string[] = [];
  for (let i = 0; i < ns.length; i++) {
    const from = ns[i];
    while (ns[i + 1] === ns[i] + 1) i++;
    out.push(from === ns[i] ? String(from) : `${from} to ${ns[i]}`);
  }
  return out.join(', ');
}

/** Where some levels are, in words, with the floor numbers of `floorsOf`. */
function floorWords(floors: FloorInstance[], levels: BuildingLevel[]): string {
  const at = floors.filter((f) => levels.some((l) => l.id === f.level.id));
  const parts: string[] = [];
  const typical = runs(at.filter((f) => f.level.kind === 'typical').map((f) => Number(f.tag.slice(1))));
  if (typical) parts.push(typical);
  const podium = at.filter((f) => f.level.kind === 'podium').map((f) => Number(f.tag.slice(1)));
  if (podium.length) parts.push(`podium ${runs(podium)}`);
  for (const kind of ['ground', 'basement', 'roof'] as const) if (at.some((f) => f.level.kind === kind)) parts.push(kind);
  parts.push(...levels.filter((l) => l.kind === 'other').map((l) => l.name));
  const words = parts.join(', ');
  return words.charAt(0).toUpperCase() + words.slice(1);
}

/** The uses of a building: its own type first, then the types set on single levels, from the top down. */
export function buildingUses(info: BuildingInfo, b: ProjectBuilding, sum = summarizeBuilding(info, b)): BuildingUse[] {
  const floors = floorsOf(info, b), by = new Map<string, LevelInfo[]>();
  const own = (l: BuildingLevel) => (l.typeId && l.typeId !== b.typeId ? l.typeId : '');
  for (const li of [...sum.levels].reverse()) by.set(own(li.level), [...(by.get(own(li.level)) ?? []), li]);
  const add = (ls: LevelInfo[], k: 'count' | 'grossM2' | 'roomsM2' | 'connectedKw' | 'demandKw') => ls.reduce((s, x) => s + x[k], 0);
  return [...by].sort(([a], [c]) => Number(a !== '') - Number(c !== '')).map(([id, ls]) => ({
    ...(id ? { typeId: id } : {}), label: id ? ls[0].level.use ?? id : b.use ?? '', levels: ls.map((x) => x.level),
    floors: add(ls, 'count'), grossM2: add(ls, 'grossM2'), roomsM2: add(ls, 'roomsM2'), connectedKw: add(ls, 'connectedKw'), demandKw: add(ls, 'demandKw'),
    where: floorWords(floors, ls.map((x) => x.level))
  }));
}

/** The Use line of the documents: the building's type, or every use with its levels when a level has its own type.
 * A basement or roof that only follows the building is left out. */
export function buildingUseText(info: BuildingInfo, b: ProjectBuilding): string {
  if (!b.levels.some((l) => l.typeId)) return b.use ?? '';
  const floors = floorsOf(info, b);
  const uses = buildingUses(info, b).map((u) => ({ label: u.label, where: u.typeId ? u.where : floorWords(floors, u.levels.filter((l) => l.kind !== 'basement' && l.kind !== 'roof')) })).filter((u) => u.label && u.where);
  if (uses.length < 2) return uses[0]?.label ?? b.use ?? '';
  const first = uses.findIndex((u) => /^\d/.test(u.where));
  return `Mixed: ${uses.map((u, i) => `${u.label} (${i === first ? (/^\d+$/.test(u.where) ? 'level ' : 'levels ') : ''}${u.where})`).join(', ')}`;
}
