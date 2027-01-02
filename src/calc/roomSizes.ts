import type { DmRoomKey, DmSubstationRoom, Project, RoomSize } from '../types';
import { assess } from './loadAssessment';
import { lvStage } from './laPanels';
import { dmSubstationAreas, dmType, type DmResult, type DmRoom, type DmSubstationType } from './dmSubstation';

/** The rooms a project uses: the guide sizes (src/calc/dmSubstation.ts), the project's own standard table where it
 * changes them, and the size typed for one substation, which goes first. The authority form keeps the guide sizes. */

/** Where a size comes from: the guide, the project's changed standard table, or typed for this substation. */
export type SizeFrom = 'guide' | 'standard' | 'project';
export const SIZE_FROM: Record<SizeFrom, string> = { guide: 'Standard sizes', standard: 'Project standard', project: 'Project' };

export interface SizedRoom extends DmRoom {
  standard: RoomSize;
  from: SizeFrom;
  /** Shorter or narrower than the standard size. */
  small: boolean;
  /** Typed for another substation type or number of transformers. */
  stale: boolean;
}
export interface SizedRooms extends Omit<DmResult, 'rooms'> { rooms: SizedRoom[]; from: SizeFrom }

const area = (s: RoomSize) => Math.round(s.lengthM * s.widthM * 100) / 100;
const total = (rooms: DmRoom[]) => Math.round(rooms.reduce((a, r) => a + r.areaM2, 0) * 100) / 100;
const same = (a: RoomSize, b: RoomSize) => a.lengthM === b.lengthM && a.widthM === b.widthM;
/** What a typed size was made for, to ask for a check when it changes. */
const madeFor = (type: DmSubstationType, transformers: number) => `${type}|${transformers}`;

type Sizes = Pick<Project, 'roomStandards'>;

/** The standard sizes of the project for a type and number of transformers. */
export function standardRooms(p: Sizes, type: DmSubstationType, transformers: number): DmResult & { changed: DmRoomKey[] } {
  const r = dmSubstationAreas(type, transformers), own = p.roomStandards?.[type]?.[r.transformers], changed: DmRoomKey[] = [];
  const rooms = r.rooms.map((x) => {
    const s = own?.[x.key];
    if (!s || same(s, x)) return x;
    changed.push(x.key);
    return { ...x, ...s, areaM2: area(s) };
  });
  return { ...r, rooms, totalAreaM2: total(rooms), changed };
}

/** The rooms of one substation: its typed sizes, else the project's standard sizes. */
export function substationRooms(p: Sizes, s: Pick<DmSubstationRoom, 'type' | 'transformers' | 'sizes'>): SizedRooms {
  const { changed, ...r } = standardRooms(p, s.type, s.transformers);
  const rooms = r.rooms.map((x): SizedRoom => {
    const standard = { lengthM: x.lengthM, widthM: x.widthM }, typed = s.sizes?.[x.key];
    if (!typed) return { ...x, standard, from: changed.includes(x.key) ? 'standard' : 'guide', small: false, stale: false };
    const size = { lengthM: typed.lengthM, widthM: typed.widthM };
    return { ...x, ...size, areaM2: area(size), standard, from: 'project', small: size.lengthM < standard.lengthM || size.widthM < standard.widthM, stale: typed.madeFor !== madeFor(r.type, r.transformers) };
  });
  return { ...r, rooms, totalAreaM2: total(rooms), from: rooms.some((x) => x.from === 'project') ? 'project' : rooms.some((x) => x.from === 'standard') ? 'standard' : 'guide' };
}

/** One room of a substation with a typed length or width; undefined: back to the standard size. */
export function withRoomSize(p: Sizes, s: DmSubstationRoom, key: DmRoomKey, patch: Partial<RoomSize> | undefined): DmSubstationRoom {
  const { [key]: _old, ...others } = s.sizes ?? {};
  const now = substationRooms(p, s).rooms.find((x) => x.key === key), { sizes: _sizes, ...rest } = s;
  const next = patch && now && { lengthM: patch.lengthM ?? now.lengthM, widthM: patch.widthM ?? now.widthM };
  const sizes = next && !same(next, now.standard) ? { ...others, [key]: { ...next, madeFor: madeFor(s.type, s.transformers) } } : others;
  return Object.keys(sizes).length ? { ...rest, sizes } : rest;
}

/** The typed sizes of a substation, confirmed for its type and number of transformers as they are now. */
export function confirmSizes(s: DmSubstationRoom): DmSubstationRoom {
  return s.sizes ? { ...s, sizes: Object.fromEntries(Object.entries(s.sizes).map(([k, v]) => [k, { ...v, madeFor: madeFor(s.type, s.transformers) }])) } : s;
}

/** The project's standard table with one length or width changed; undefined: that row back to the guide sizes. */
export function withStandardSize(project: Project, type: DmSubstationType, transformers: number, key?: DmRoomKey, patch?: Partial<RoomSize>): Project {
  const { [transformers]: row = {}, ...rows } = project.roomStandards?.[type] ?? {};
  const next = { ...row };
  if (key && patch) {
    const now = standardRooms(project, type, transformers).rooms.find((x) => x.key === key), guide = dmSubstationAreas(type, transformers).rooms.find((x) => x.key === key);
    if (!now || !guide) return project;
    const size = { lengthM: patch.lengthM ?? now.lengthM, widthM: patch.widthM ?? now.widthM };
    if (same(size, guide)) delete next[key]; else next[key] = size;
  }
  const table = key && Object.keys(next).length ? { ...rows, [transformers]: next } : rows;
  const { [type]: _t, ...types } = project.roomStandards ?? {};
  const all = Object.keys(table).length ? { ...types, [type]: table } : types;
  const { roomStandards: _r, ...rest } = project;
  return Object.keys(all).length ? { ...rest, roomStandards: all } : rest;
}

/** What to settle with the authority about the typed sizes of a substation. */
export function roomChecks(name: string, r: SizedRooms): string[] {
  const list = (rooms: SizedRoom[]) => rooms.map((x) => x.label).join(', ');
  const small = r.rooms.filter((x) => x.small), stale = r.rooms.filter((x) => x.stale);
  return [
    ...(small.length ? [`${name}: smaller than the standard size, to be agreed with the electricity authority (${list(small)})`] : []),
    ...(stale.length ? [`${name}: room size typed for another type or number of transformers, to be checked (${list(stale)})`] : [])
  ];
}

/** Substations taken again from the project, keeping what was entered on the page for one of the same name. */
export function keepEntries(before: DmSubstationRoom[], next: DmSubstationRoom[]): DmSubstationRoom[] {
  return next.map((n) => {
    const old = before.find((x) => x.name.trim().toLowerCase() === n.name.trim().toLowerCase());
    if (!old) return n;
    return { ...old, transformers: n.transformers, kva: n.kva, building: n.building ?? old.building, type: n.transformers > dmType(old.type).maxTransformers ? 'conventional' : old.type };
  });
}

/** The substations of the load assessment with all their transformers, the standby ones too; empty before they are chosen. */
export function substationsFromAssessment(project: Pick<Project, 'loadAssessment'>): DmSubstationRoom[] {
  const a = project.loadAssessment, x = a?.groups?.length ? lvStage(a, assess(a)) : undefined;
  return (x?.subs ?? []).map((s) => ({ id: `ss-la-${s.ref.toLowerCase()}`, name: s.name || s.ref, type: 'conventional', transformers: s.units, kva: x!.txKva }));
}
