import type { BuildingInfo, BuildingLevel, BuildingPart, LevelKind, ProjectBuilding, RoomType } from '../types';
import { DEFAULT_ROOM_TYPES, LEVEL_KINDS, roomTypesOf } from './building';

/** Building type presets and validation: each type carries the parts shown
 * for that building, its default levels (bottom to top), the room types it
 * needs, and the matching load assessment type id. */

export interface BuildingType {
  id: string;
  label: string;
  parts: BuildingPart[];
  unitsLabel?: string;
  /** Default levels, bottom to top. */
  levels: { name: string; kind: LevelKind; heightM: number; count?: number }[];
  roomTypes: string[];
  /** Id of the matching load assessment building type. */
  laTypeId?: string;
}

const KNOWN_PARTS = new Set<string>(['units', 'riser', 'equipment']);
const KNOWN_KINDS = new Set<string>(LEVEL_KINDS.map((k) => k.value));

/** PLACEHOLDER densities of our own — not authority figures. Replace them with
 * your own in the room types library. */
export const EXTRA_ROOM_TYPES: RoomType[] = [
  { id: 'class', label: 'Classroom', wPerM2: 60, demandFactor: 0.8, lux: 500, laSpace: 'class' },
  { id: 'ward', label: 'Ward / patient room', wPerM2: 90, demandFactor: 0.8, lux: 300, laSpace: 'ward' },
  { id: 'theatre', label: 'Operating / ICU', wPerM2: 250, demandFactor: 0.8, lux: 1000, laSpace: 'theatre' },
  { id: 'hall', label: 'Warehouse hall', wPerM2: 15, demandFactor: 0.8, lux: 200, laSpace: 'store' }
];

const villaLevels = (): BuildingType['levels'] => [
  { name: 'Ground', kind: 'ground', heightM: 4.0 },
  { name: 'First floor', kind: 'other', heightM: 3.6 },
  { name: 'Roof', kind: 'roof', heightM: 3.0 }
];

const villaRooms = (): string[] => ['living', 'bedroom', 'kitchen', 'bathroom', 'store'];

export const BUILDING_TYPES: BuildingType[] = [
  { id: 'villa', label: 'Single villa', parts: [], levels: villaLevels(), roomTypes: villaRooms(), laTypeId: 'villa' },
  { id: 'villas', label: 'Group of villas', parts: [], levels: villaLevels(), roomTypes: villaRooms(), laTypeId: 'villa' },
  {
    id: 'res',
    label: 'Residential tower',
    parts: ['units', 'riser'],
    unitsLabel: 'Flats',
    levels: [
      { name: 'Basement 1', kind: 'basement', heightM: 3.5 },
      { name: 'Ground', kind: 'ground', heightM: 4.5 },
      { name: 'Typical floors', kind: 'typical', heightM: 3.6, count: 10 },
      { name: 'Roof', kind: 'roof', heightM: 3.0 }
    ],
    roomTypes: ['living', 'bedroom', 'kitchen', 'bathroom', 'lobby', 'gym', 'retail', 'parking', 'plant'],
    laTypeId: 'res'
  },
  {
    id: 'office',
    label: 'Office',
    parts: ['riser'],
    unitsLabel: 'Tenants',
    levels: [
      { name: 'Basement 1', kind: 'basement', heightM: 3.5 },
      { name: 'Ground', kind: 'ground', heightM: 4.5 },
      { name: 'Typical floors', kind: 'typical', heightM: 3.9, count: 5 },
      { name: 'Roof', kind: 'roof', heightM: 3.0 }
    ],
    roomTypes: ['office', 'lobby', 'toilet', 'retail', 'parking', 'plant'],
    laTypeId: 'office'
  },
  {
    id: 'hotel',
    label: 'Hotel',
    parts: ['riser'],
    levels: [
      { name: 'Basement 1', kind: 'basement', heightM: 3.5 },
      { name: 'Ground', kind: 'ground', heightM: 4.5 },
      { name: 'Typical floors', kind: 'typical', heightM: 3.6, count: 5 },
      { name: 'Roof', kind: 'roof', heightM: 3.0 }
    ],
    roomTypes: ['hotel', 'lobby', 'fnb', 'gym', 'toilet', 'parking', 'plant'],
    laTypeId: 'hotel'
  },
  {
    id: 'mall',
    label: 'Retail mall',
    parts: ['riser'],
    unitsLabel: 'Tenants',
    levels: [
      { name: 'Basement 1', kind: 'basement', heightM: 3.5 },
      { name: 'Ground', kind: 'ground', heightM: 5.0 },
      { name: 'First floor', kind: 'other', heightM: 5.0 },
      { name: 'Roof', kind: 'roof', heightM: 3.0 }
    ],
    roomTypes: ['retail', 'fnb', 'lobby', 'toilet', 'parking', 'plant'],
    laTypeId: 'mall'
  },
  {
    id: 'school',
    label: 'School',
    parts: [],
    levels: [
      { name: 'Ground', kind: 'ground', heightM: 4.0 },
      { name: 'Upper floors', kind: 'typical', heightM: 4.0, count: 2 },
      { name: 'Roof', kind: 'roof', heightM: 3.0 }
    ],
    roomTypes: ['class', 'office', 'lobby', 'toilet', 'gym', 'store', 'plant'],
    laTypeId: 'school'
  },
  {
    id: 'hosp',
    label: 'Hospital',
    parts: ['riser', 'equipment'],
    levels: [
      { name: 'Basement 1', kind: 'basement', heightM: 3.5 },
      { name: 'Ground', kind: 'ground', heightM: 4.5 },
      { name: 'Upper floors', kind: 'typical', heightM: 4.5, count: 3 },
      { name: 'Roof', kind: 'roof', heightM: 3.0 }
    ],
    roomTypes: ['ward', 'theatre', 'office', 'lobby', 'toilet', 'store', 'plant'],
    laTypeId: 'hosp'
  },
  {
    id: 'wh',
    label: 'Warehouse',
    parts: ['equipment'],
    levels: [{ name: 'Ground', kind: 'ground', heightM: 8.0 }],
    roomTypes: ['hall', 'office', 'toilet', 'plant'],
    laTypeId: 'wh'
  },
  {
    id: 'other',
    label: 'Other',
    parts: [],
    levels: [{ name: 'Ground', kind: 'ground', heightM: 4.0 }],
    roomTypes: []
  }
];

const cloneBuildingType = (t: BuildingType): BuildingType => ({
  ...t,
  parts: [...t.parts],
  levels: t.levels.map((l) => ({ ...l })),
  roomTypes: [...t.roomTypes]
});

const cloneRoomType = (t: RoomType): RoomType => (t.rules ? { ...t, rules: { ...t.rules } } : { ...t });

/** Built-in building types merged with the user's own: matching ids replace in
 * place; new user types are placed just before "other". */
export function buildingTypesOf(own: BuildingType[] = []): BuildingType[] {
  const out = BUILDING_TYPES.map(cloneBuildingType);
  const added: BuildingType[] = [];
  for (const t of own) {
    const copy = cloneBuildingType(t);
    const i = out.findIndex((x) => x.id === copy.id);
    if (i >= 0) out[i] = copy;
    else {
      const j = added.findIndex((x) => x.id === copy.id);
      if (j >= 0) added[j] = copy;
      else added.push(copy);
    }
  }
  const otherIdx = out.findIndex((x) => x.id === 'other');
  if (otherIdx >= 0) out.splice(otherIdx, 0, ...added);
  else out.push(...added);
  return out;
}

export function findBuildingType(id: string | undefined, own?: BuildingType[]): BuildingType | undefined {
  if (!id) return undefined;
  return buildingTypesOf(own).find((t) => t.id === id);
}

function hasPartData(b: ProjectBuilding, part: BuildingPart): boolean {
  if (part === 'units') return b.levels.some((l) => (l.units?.length ?? 0) > 0);
  if (part === 'riser') return b.riser !== undefined && Object.values(b.riser).some((v) => v !== undefined);
  return false;
}

/** Whether a building part is shown: user override first, then existing data,
 * then the building type's parts, then the legacy defaults (units & riser on,
 * equipment off) when no known type is set. */
export function partShown(b: ProjectBuilding, part: BuildingPart, own?: BuildingType[]): boolean {
  if (b.parts?.[part] !== undefined) return b.parts[part]!;
  if (hasPartData(b, part)) return true;
  const type = findBuildingType(b.typeId, own);
  if (type) return type.parts.includes(part);
  return part === 'units' || part === 'riser';
}

export function newBuildingOfType(id: string, name: string, type: BuildingType): ProjectBuilding {
  return {
    id,
    name,
    typeId: type.id,
    use: type.label,
    levels: type.levels.map((l, i) => {
      const level: BuildingLevel = { id: `${id}-L${i + 1}`, name: l.name, kind: l.kind, heightM: l.heightM };
      if (l.count !== undefined && l.count > 1) level.count = l.count;
      return level;
    })
  };
}

/** Adds any room types needed by `type` that are missing from the project's
 * list (looked up in the project's list, then DEFAULT_ROOM_TYPES, then
 * EXTRA_ROOM_TYPES). Returns the same `info` object when nothing is missing. */
export function withRoomTypesFor(info: BuildingInfo, type: BuildingType): BuildingInfo {
  const current = roomTypesOf(info);
  const have = new Set(current.map((t) => t.id));
  const added: RoomType[] = [];
  for (const id of type.roomTypes) {
    if (have.has(id)) continue;
    const found = DEFAULT_ROOM_TYPES.find((t) => t.id === id) ?? EXTRA_ROOM_TYPES.find((t) => t.id === id);
    if (!found) continue;
    have.add(id);
    added.push(cloneRoomType(found));
  }
  if (!added.length) return info;
  return { ...info, roomTypes: [...current.map(cloneRoomType), ...added] };
}

function slugFromLabel(label: string): string {
  const slug = label
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, '-')
    .replace(/^-+|-+$/g, '');
  return slug || 'type';
}

function uniqueId(base: string, taken: Set<string>): string {
  if (!taken.has(base)) return base;
  let n = 2;
  while (taken.has(`${base}-${n}`)) n++;
  return `${base}-${n}`;
}

/** Validates a user-defined building type without throwing on bad input. */
export function validateBuildingType(t: unknown, taken?: string[]): { type?: BuildingType; errors: string[] } {
  const errors: string[] = [];
  if (!t || typeof t !== 'object' || Array.isArray(t)) {
    return { errors: ['Building type must be an object.'] };
  }
  const rec = t as Record<string, unknown>;

  const label = typeof rec.label === 'string' ? rec.label.trim() : '';
  if (!label) errors.push('Name is required.');

  let id = '';
  if (rec.id !== undefined && rec.id !== null) {
    if (typeof rec.id !== 'string') errors.push('Id must be text.');
    else id = rec.id.trim();
  }
  if (!id) {
    const used = new Set(taken ?? []);
    id = uniqueId(slugFromLabel(label), used);
  }

  const parts: BuildingPart[] = [];
  if (rec.parts !== undefined) {
    if (!Array.isArray(rec.parts)) {
      errors.push('Parts must be a list.');
    } else {
      for (const p of rec.parts) {
        if (typeof p !== 'string' || !KNOWN_PARTS.has(p)) {
          errors.push(`Unknown part "${String(p)}".`);
        } else if (!parts.includes(p as BuildingPart)) {
          parts.push(p as BuildingPart);
        }
      }
    }
  }

  let unitsLabel: string | undefined;
  if (rec.unitsLabel !== undefined) {
    if (typeof rec.unitsLabel !== 'string') errors.push('Units label must be text.');
    else if (rec.unitsLabel.trim()) unitsLabel = rec.unitsLabel.trim();
  }

  const levels: BuildingType['levels'] = [];
  if (!Array.isArray(rec.levels) || rec.levels.length === 0) {
    errors.push('At least one level is required.');
  } else {
    for (let i = 0; i < rec.levels.length; i++) {
      const raw = rec.levels[i];
      if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
        errors.push(`Level ${i + 1}: must be an object.`);
        continue;
      }
      const l = raw as Record<string, unknown>;
      const name = typeof l.name === 'string' ? l.name.trim() : '';
      const tag = name ? `Level "${name}"` : `Level ${i + 1}`;
      if (!name) errors.push(`Level ${i + 1}: name is required.`);

      const kindValid = typeof l.kind === 'string' && KNOWN_KINDS.has(l.kind);
      if (!kindValid) errors.push(`${tag}: unknown level kind "${String(l.kind)}".`);

      const heightValid = typeof l.heightM === 'number' && Number.isFinite(l.heightM) && l.heightM > 0;
      if (!heightValid) errors.push(`${tag}: height must be a number above 0.`);

      let count: number | undefined;
      if (l.count !== undefined) {
        if (typeof l.count !== 'number' || !Number.isInteger(l.count) || l.count < 1) {
          errors.push(`${tag}: floors must be a whole number, 1 or more.`);
        } else if (l.count > 1 && l.kind !== 'typical') {
          errors.push(`${tag}: only a typical level can have more than 1 floor.`);
        } else if (l.count > 1) {
          count = l.count;
        }
      }

      if (name && kindValid && heightValid) {
        const lvl: BuildingType['levels'][number] = { name, kind: l.kind as LevelKind, heightM: l.heightM as number };
        if (count !== undefined) lvl.count = count;
        levels.push(lvl);
      }
    }
  }

  const roomTypes: string[] = [];
  if (rec.roomTypes !== undefined) {
    if (!Array.isArray(rec.roomTypes)) {
      errors.push('Room types must be a list.');
    } else {
      for (const r of rec.roomTypes) {
        if (typeof r !== 'string' || !r.trim()) {
          errors.push('Room types must be non-empty text ids.');
        } else if (!roomTypes.includes(r.trim())) {
          roomTypes.push(r.trim());
        }
      }
    }
  }

  let laTypeId: string | undefined;
  if (rec.laTypeId !== undefined) {
    if (typeof rec.laTypeId !== 'string') errors.push('Load assessment type id must be text.');
    else if (rec.laTypeId.trim()) laTypeId = rec.laTypeId.trim();
  }

  if (errors.length) return { errors };

  const built: BuildingType = { id, label, parts, levels, roomTypes };
  if (unitsLabel !== undefined) built.unitsLabel = unitsLabel;
  if (laTypeId !== undefined) built.laTypeId = laTypeId;
  return { type: built, errors: [] };
}
