import type { Board, Project } from '../types';
import { findFloor, floorLabel } from './levels';
import { SCHEDULE_GROUPS, emergencyRank, type ScheduleGroup } from './scheduleGroups';

/** Screen-only helpers for the load schedule's panel row: number order, the Filter menu's choices and counts, and the
 * "+ n more" list. Nothing here is saved in the project; exports keep the supply order. */

export type StatusKey = 'notFilled' | 'fails' | 'done';
export type NewExisting = 'new' | 'existing';
export interface BoardFilters { floor?: string; fedFrom?: string; status?: StatusKey; building?: string; existing?: NewExisting }
export type FilterKey = keyof BoardFilters;
export const FILTER_KEYS: FilterKey[] = ['floor', 'fedFrom', 'status', 'building', 'existing'];
export const FILTER_TITLE: Record<FilterKey, string> = { floor: 'Floor', fedFrom: 'Fed from', status: 'Status', building: 'Building', existing: 'New / existing' };
export const STATUS_TEXT: Record<StatusKey, string> = { notFilled: 'Not filled', fails: 'Fails a check', done: 'Done' };
export const EXISTING_TEXT: Record<NewExisting, string> = { new: 'New', existing: 'Existing' };

/** Natural compare: DB-2 before DB-10, DB-1 before DB-GF1. */
export const naturalCompare = (a: string, b: string) => a.localeCompare(b, undefined, { numeric: true, sensitivity: 'base' }) || (a < b ? -1 : a > b ? 1 : 0);

/** Panels in number order; on the Emergency tab by emergency rank first (EMDB, ESMDB, EDB, MCCs), then number order. */
export const screenOrder = (boards: Board[], project?: Project, tab?: ScheduleGroup): Board[] => {
  const rank = project && tab === 'emg' ? (b: Board) => emergencyRank(project, b) : () => 0;
  return [...boards].sort((a, b) => rank(a) - rank(b) || naturalCompare(a.id, b.id));
};

/** Every panel in the order of the tabs, each tab in number order (the ribbon's previous / next). */
export const screenBoardOrder = (groups: Record<ScheduleGroup, Board[]>, project?: Project): Board[] => SCHEDULE_GROUPS.flatMap(({ key }) => screenOrder(groups[key], project, key));

export const NO_FLOOR = 'none';
export interface BoardFacts {
  board: Board;
  floorKey: string; floorLabel: string; floorOrder: number;
  building: string; fedFrom: string; existing: NewExisting;
  notFilled: boolean; fails: boolean;
}

/** What each filter looks at, per panel. `incomplete` and `failing` are the ids not filled yet and the ids with a failing circuit. */
export function boardFacts(project: Project, boards: Board[], incomplete: Set<string>, failing: Set<string>, tab?: ScheduleGroup): BoardFacts[] {
  return screenOrder(boards, project, tab).map((board) => {
    const fl = findFloor(project.building, board.level);
    return {
      board,
      floorKey: fl ? fl.key : NO_FLOOR, floorLabel: fl ? floorLabel(project.building, fl) : 'No floor', floorOrder: fl ? fl.order : Number.MAX_SAFE_INTEGER,
      building: fl?.buildingName ?? '',
      fedFrom: board.upstreamId ?? 'Transformer',
      existing: board.existing ? 'existing' : 'new',
      notFilled: incomplete.has(board.id), fails: failing.has(board.id)
    };
  });
}

const statusOf = (f: BoardFacts, s: StatusKey) => s === 'notFilled' ? f.notFilled : s === 'fails' ? f.fails : !f.notFilled && !f.fails;
const isValue = (f: BoardFacts, k: FilterKey, v: string): boolean => {
  switch (k) {
    case 'floor': return f.floorKey === v;
    case 'fedFrom': return f.fedFrom === v;
    case 'status': return statusOf(f, v as StatusKey);
    case 'building': return f.building === v;
    case 'existing': return f.existing === v;
  }
};
/** True when the panel passes every filter except `skip`. */
export const passes = (f: BoardFacts, filters: BoardFilters, skip?: FilterKey) => FILTER_KEYS.every((k) => k === skip || filters[k] === undefined || isValue(f, k, filters[k]!));
export const filterBoards = (facts: BoardFacts[], filters: BoardFilters): BoardFacts[] => facts.filter((f) => passes(f, filters));
export const activeFilters = (filters: BoardFilters): FilterKey[] => FILTER_KEYS.filter((k) => filters[k] !== undefined);

export interface FilterOption { value: string; label: string; count: number; notFilled: number }
/** The choices of each filter with their panel and not-filled counts, counted within the other chosen filters.
 * Building and New / existing are empty unless the panels have more than one value. */
export function filterOptions(facts: BoardFacts[], filters: BoardFilters = {}): Record<FilterKey, FilterOption[]> {
  const count = (k: FilterKey, value: string, label: string): FilterOption => {
    const inside = facts.filter((f) => passes(f, filters, k) && isValue(f, k, value));
    return { value, label, count: inside.length, notFilled: inside.filter((f) => f.notFilled).length };
  };
  const distinct = <T,>(pick: (f: BoardFacts) => T) => [...new Set(facts.map(pick))];
  const floors = [...new Map(facts.map((f) => [f.floorKey, f] as const)).values()].sort((a, b) => a.floorOrder - b.floorOrder);
  const buildings = distinct((f) => f.building).sort(naturalCompare);
  const kinds = distinct((f) => f.existing);
  return {
    floor: floors.map((f) => count('floor', f.floorKey, f.floorLabel)),
    fedFrom: distinct((f) => f.fedFrom).sort(naturalCompare).map((v) => count('fedFrom', v, v)),
    status: (['notFilled', 'fails', 'done'] as StatusKey[]).map((s) => count('status', s, STATUS_TEXT[s])),
    building: buildings.filter(Boolean).length > 1 ? buildings.map((v) => count('building', v, v || 'No building')) : [],
    existing: kinds.length > 1 ? (['new', 'existing'] as NewExisting[]).map((v) => count('existing', v, EXISTING_TEXT[v])) : []
  };
}
/** Panels with every filter but `k` applied (the "All" row of a column). */
export const allCount = (facts: BoardFacts[], filters: BoardFilters, k: FilterKey) => facts.filter((f) => passes(f, filters, k)).length;

/** The text of a chosen filter, for its tag. */
export function filterValueLabel(facts: BoardFacts[], filters: BoardFilters, k: FilterKey): string {
  const v = filters[k];
  if (v === undefined) return '';
  if (k === 'status') return STATUS_TEXT[v as StatusKey];
  if (k === 'existing') return EXISTING_TEXT[v as NewExisting];
  if (k === 'floor') return facts.find((f) => f.floorKey === v)?.floorLabel ?? 'No floor';
  return v || 'No building';
}

/** Panels whose number, name or room matches (case-insensitive, every word); `rooms` gives a panel's room names. */
export function searchBoards(facts: BoardFacts[], query: string, rooms: (id: string) => string[] = () => []): BoardFacts[] {
  const words = query.toLowerCase().split(/\s+/).filter(Boolean);
  if (!words.length) return facts;
  return facts.filter((f) => {
    const hay = [f.board.id, f.board.name, f.board.location ?? '', ...rooms(f.board.id)].join(' ').toLowerCase();
    return words.every((w) => hay.includes(w));
  });
}

export interface FloorGroup { key: string; label: string; items: BoardFacts[] }
/** Panels grouped by floor, bottom to top, panels without a floor last; each group in number order. */
export function groupByFloor(facts: BoardFacts[]): FloorGroup[] {
  const m = new Map<string, FloorGroup & { order: number }>();
  for (const f of facts) {
    const g = m.get(f.floorKey) ?? { key: f.floorKey, label: f.floorLabel, items: [], order: f.floorOrder };
    g.items.push(f);
    m.set(f.floorKey, g);
  }
  return [...m.values()].sort((a, b) => a.order - b.order).map(({ key, label, items }) => ({ key, label, items }));
}
