import type { Board, EarthRiserDef, Feeder, Project } from '../types';
import { boardsInSupplyOrder } from '../calc/summary';
import { cpcOf } from '../calc/cableTable';
import { runsOf } from '../calc/electrical';
import { cableTypeOf } from './cableTypes';
import { floorList, levelKey, type Floor } from './levels';
import { earthingLayout, metName, type EarthLayout } from './earthingPlan';
import { floorExtras, levelNames, levelNo } from './typicalExtras';

/** Earth riser of one building: a floor earth bar (FEB, two test links) on
 * every floor of the electrical riser, one earth cable looping bar to bar up
 * the riser, and a cable from the LV room earth bar (the MET of the main
 * board(s) feeding the building) to the bar of the LV room's floor. Each
 * panel's earth bar connects to its floor's FEB with a conductor the size of
 * its incoming CPC; a panel fed from another panel on the same floor (not the
 * main board) connects to that panel's earth bar instead (floor earthing
 * sheets). The MET reaches the LV earth pits of the earthing schematic. */

export const DEFAULT_RISER_TAPE = '1C 95 mm² G/Y PVC earth cable';
export const DEFAULT_LV_ROOM_CABLE = '1C 150 mm² G/Y PVC earth cable';
export const DEFAULT_RISER_NAME = 'EL-A';
/** Default extra cable allowance (m) added per floor earth bar in the BOQ. */
export const DEFAULT_EARTH_RISER_ALLOWANCE_M = 0.5;
/** Levels drawn on one earth riser sheet (style 'sheets'). */
export const LEVELS_PER_SHEET = 20;
/** Fewest floors in a run that style 'typical' draws as one "typical" row. */
export const TYPICAL_MIN = 3;

/** Earth riser cable allowance (m) per floor earth bar in the BOQ (default 0.5 m). */
export const earthRiserAllowanceM = (project: Pick<Project, 'earthRiserAllowanceM'>): number => {
  const v = project.earthRiserAllowanceM;
  return typeof v === 'number' && Number.isFinite(v) && v >= 0 ? v : DEFAULT_EARTH_RISER_ALLOWANCE_M;
};

export interface EarthRiserBoard {
  board: Board;
  /** The incoming feeder (from its upstream panel). */
  feeder?: Feeder;
  /** Conductor from this panel's earth bar: the incoming CPC (mm² Cu). */
  cpcMm2?: number;
  /** The incoming feeder is a fire-rated cable. */
  fireRated?: boolean;
  /** Panel whose earth bar this one connects to; absent = the floor earth bar. */
  toBoard?: string;
  /** Riser (id) whose floor earth bar it connects to, when it is not earthed through another panel. */
  riser?: string;
}
/** A floor earth bar on one floor: the riser (id) it is on and its tag (EB-EL-A-L03). */
export interface FloorBar { riser: string; tag: string }
export interface EarthRiserFloor {
  floor: Floor;
  /** Tag of the first riser's bar on this floor ('' when no riser serves it). */
  feb: string;
  /** One bar per riser serving this floor, in riser order. */
  febs: FloorBar[];
  boards: EarthRiserBoard[];
  /** In a typical group: the panels of this floor that the group's other floors do not have (`boards` is without them). */
  extra?: EarthRiserBoard[];
  /** This floor with every panel, where `extra` is set. */
  whole?: EarthRiserFloor;
}
/** A riser of the building: floors lo..hi (indexes into floors) and the floor the LV room cable lands on. */
export interface RiserLane { id: string; name: string; lo: number; hi: number; lvFloor: string }
export interface EarthRiserMain { board: Board; meb: string; pits: string[] }
export interface EarthRiserLayout {
  buildingId: string;
  buildingName: string;
  tape: string;
  lvRoomCable: string;
  riserName: string;
  style: 'sheets' | 'typical';
  /** Floor (key) whose bar the LV room cable lands on: the main board's level, else the lowest floor. */
  lvFloor?: string;
  /** Bottom to top; every floor of the building gets a FEB. */
  floors: EarthRiserFloor[];
  mains: EarthRiserMain[];
  /** Panels of the building tree without a level in this building (not drawn). */
  notOnLevel: string[];
  /** Risers of the building, in order (at least one when the building has floors). */
  risers: RiserLane[];
  /** Panels whose chosen riser does not serve their floor (earthed to the first riser that does). */
  wrongRiser: string[];
  /** Panels on a floor no riser serves (not drawn). */
  noRiser: string[];
  empty: boolean;
}

const mainOf = (byId: Map<string, Board>, b: Board): Board => {
  const seen = new Set<string>();
  let x = b;
  while (x.upstreamId && byId.has(x.upstreamId) && !seen.has(x.id)) { seen.add(x.id); x = byId.get(x.upstreamId)!; }
  return x;
};

export function earthRiserLayout(project: Project, buildingId: string, L: EarthLayout = earthingLayout(project)): EarthRiserLayout {
  const building = project.building?.buildings.find((b) => b.id === buildingId);
  const floors = floorList(project.building).filter((f) => f.buildingId === buildingId);
  const ep = project.earthingPlan;
  const tape = ep?.riserTape?.trim() || DEFAULT_RISER_TAPE;
  const riserName = ep?.riserName?.trim() || DEFAULT_RISER_NAME;
  const base = { buildingId, buildingName: building?.name ?? buildingId, tape, lvRoomCable: ep?.lvRoomCable?.trim() || DEFAULT_LV_ROOM_CABLE, riserName, style: ep?.riserStyle ?? 'sheets' as const };
  const defs = risersOf(project, buildingId);
  const idx = (key: string | undefined, d: number) => { const i = key ? floors.findIndex((f) => f.key === key) : -1; return i >= 0 ? i : d; };
  const lanes0 = defs.map((d) => { const a = idx(d.from, 0), b = idx(d.to, floors.length - 1); return { id: d.id, name: d.name, lo: Math.min(a, b), hi: Math.max(a, b) }; });
  const serving = (i: number) => lanes0.filter((r) => i >= r.lo && i <= r.hi);
  const febsOf = (f: Floor, i: number): FloorBar[] => serving(i).map((r) => ({ riser: r.id, tag: febTag(r.name, f) }));
  const rowFor = (floor: Floor, i: number): EarthRiserFloor => { const febs = febsOf(floor, i); return { floor, feb: febs[0]?.tag ?? '', febs, boards: [] }; };
  const byId = new Map(project.boards.map((b) => [b.id, b]));
  const order = boardsInSupplyOrder(project);
  const floorOf = new Map<string, Floor>();
  const keyed = new Map(floors.map((f) => [f.key, f]));
  for (const b of order) {
    const f = b.level?.building === buildingId ? keyed.get(levelKey(b.level)) : undefined;
    if (f) floorOf.set(b.id, f);
  }
  const placed = order.filter((b) => floorOf.has(b.id) && b.upstreamId);
  const mainIds = [...new Set(placed.map((b) => mainOf(byId, b).id))];
  const mains: EarthRiserMain[] = mainIds.map((id) => {
    const item = L.items.find((i) => i.key === `lv:${id}`);
    return { board: byId.get(id)!, meb: metName(id), pits: item ? L.pits.filter((p) => p.itemKey === item.key).map((p) => p.id) : [] };
  });
  // Sub-boards that belong here but are not on one of its floors: a level that no longer exists,
  // or no level while fed from a panel on a floor (a main board is drawn as its MET).
  const notOnLevel = order.filter((b) => b.upstreamId && !floorOf.has(b.id)
    && (b.level?.building === buildingId || (!b.level && floorOf.has(b.upstreamId)))).map((b) => b.id);
  const lvLevel = mains.map((m) => m.board.level).find((l) => l?.building === buildingId);
  const lvFloor = (lvLevel && keyed.get(levelKey(lvLevel))?.key) ?? floors[0]?.key;
  const lvAt = idx(lvFloor, 0);
  // Each riser's LV room cable lands on the LV room's floor if it serves it, else on its lowest floor.
  const risers: RiserLane[] = floors.length ? lanes0.map((r) => ({ ...r, lvFloor: floors[lvAt >= r.lo && lvAt <= r.hi ? lvAt : r.lo].key })) : [];
  const more = { lvFloor, risers, wrongRiser: [] as string[], noRiser: [] as string[] };
  if (!floors.length || !placed.length) return { ...base, ...more, floors: floors.map(rowFor), mains, notOnLevel, empty: true };

  const rows: EarthRiserFloor[] = floors.map(rowFor);
  const rowOf = new Map(rows.map((r) => [r.floor.key, r]));
  for (const b of placed) {
    const f = floorOf.get(b.id)!;
    const parent = byId.get(b.upstreamId!);
    const feeder = project.feeders.find((x) => x.feedsBoardId === b.id && x.boardId === b.upstreamId);
    const sameFloor = parent && parent.upstreamId && floorOf.get(parent.id)?.key === f.key;
    const row = rowOf.get(f.key)!;
    if (sameFloor) { row.boards.push({ board: b, feeder, cpcMm2: feeder ? cpcOf(feeder) : undefined, fireRated: !!feeder && cableTypeOf(project, feeder).fireRated, toBoard: parent!.id }); continue; }
    if (!row.febs.length) { more.noRiser.push(b.id); continue; }
    const chosen = b.earthRiser && row.febs.find((x) => x.riser === b.earthRiser);
    if (b.earthRiser && !chosen && defs.some((d) => d.id === b.earthRiser)) more.wrongRiser.push(b.id);
    row.boards.push({ board: b, feeder, cpcMm2: feeder ? cpcOf(feeder) : undefined, fireRated: !!feeder && cableTypeOf(project, feeder).fireRated, riser: (chosen || row.febs[0]).riser });
  }
  // A panel earthed through one on no riser is not drawn either.
  for (const r of rows) {
    const here = new Set(r.boards.map((x) => x.board.id));
    let changed = true;
    while (changed) { changed = false; for (const x of r.boards) if (x.toBoard && !here.has(x.toBoard) && here.has(x.board.id)) { here.delete(x.board.id); more.noRiser.push(x.board.id); changed = true; } }
    r.boards = r.boards.filter((x) => here.has(x.board.id));
  }
  // Each panel right after the panel it is earthed through, so the conductors stay short.
  for (const r of rows) {
    const top = r.boards.filter((x) => !x.toBoard);
    const out: EarthRiserBoard[] = [];
    const add = (x: EarthRiserBoard) => { out.push(x); r.boards.filter((c) => c.toBoard === x.board.id).forEach(add); };
    top.forEach(add);
    r.boards = out;
  }
  return { ...base, ...more, floors: rows, mains, notOnLevel, empty: false };
}

/** A building's risers replaced by `defs` (earthing settings); panels on a riser that is gone go back to the default. */
export function setRisers(project: Project, buildingId: string, defs: EarthRiserDef[]): Project {
  const others = (project.earthingPlan?.risers ?? []).filter((r) => r.buildingId !== buildingId);
  const risers = [...others, ...defs.map((d) => ({ ...d, buildingId }))];
  const ids = new Set(risers.map((r) => r.id));
  return {
    ...project,
    earthingPlan: { ...project.earthingPlan, risers: risers.length ? risers : undefined },
    boards: project.boards.map((b) => (b.earthRiser && !ids.has(b.earthRiser) ? { ...b, earthRiser: undefined } : b))
  };
}
/** An id for a new riser, unique in the project. */
export function newRiserId(project: Project, also: string[] = []): string {
  const used = new Set([...(project.earthingPlan?.risers ?? []).map((r) => r.id), ...also]);
  let n = 1;
  while (used.has(`er-${n}`)) n++;
  return `er-${n}`;
}
/** Next riser name after the given ones: EL-A → EL-B → EL-C … */
export function nextRiserName(names: string[]): string {
  for (let c = 65; c < 91; c++) { const n = `EL-${String.fromCharCode(c)}`; if (!names.includes(n)) return n; }
  return `EL-${names.length + 1}`;
}

/** The earth risers of a building as set in the earthing settings; one full-height riser (riserName) when none. */
export function risersOf(project: Project, buildingId: string): EarthRiserDef[] {
  const own = (project.earthingPlan?.risers ?? []).filter((r) => r.buildingId === buildingId);
  return own.length ? own : [{ id: '', buildingId, name: project.earthingPlan?.riserName?.trim() || DEFAULT_RISER_NAME }];
}

/** Level as printed on the riser: GROUND FLOOR, LEVEL-03, PODIUM LEVEL-02, BASEMENT-01, ROOF. */
export function levelLabel(f: Floor): string {
  const t = f.tag, n = (s: string) => String(Number(s)).padStart(2, '0');
  if (t === 'G') return 'GROUND FLOOR';
  if (t === 'R') return 'ROOF';
  if (/^L\d+$/.test(t)) return `LEVEL-${n(t.slice(1))}`;
  if (/^P\d+$/.test(t)) return `PODIUM LEVEL-${n(t.slice(1))}`;
  if (/^B\d+$/.test(t)) return `BASEMENT-${n(t.slice(1))}`;
  if (/^M\d+$/.test(t)) return `MEZZANINE-${n(t.slice(1))}`;
  return f.name.toUpperCase();
}
const shortTag = (f: Floor) => (f.tag === 'G' ? 'GF' : f.tag === 'R' ? 'RF' : f.tag);
/** Floor earth bar tag: EB-EL-A-GF, EB-EL-A-L03. */
export const febTag = (riser: string, f: Floor) => `EB-${riser}-${shortTag(f)}`;

/** What a floor's earthing looks like: the same for floors with the same panels (kind, CPC, connection). */
function floorSignature(r: EarthRiserFloor): string {
  const pos = new Map(r.boards.map((b, i) => [b.board.id, i]));
  return JSON.stringify([r.floor.ref.level, r.febs.map((x) => x.riser), r.boards.map((b) => [b.board.kind ?? 'DB', b.cpcMm2 ?? 0, b.toBoard ? pos.get(b.toBoard) ?? -1 : -1, b.riser ?? ''])]);
}

/** What the floor sheet prints for the whole group: the earthing, the runs and the fire rating of each feeder. */
const sheetSignature = (f: EarthRiserFloor) => JSON.stringify([(JSON.parse(floorSignature(f)) as unknown[]).slice(1), f.boards.map((b) => [b.feeder ? runsOf(b.feeder) : 1, !!b.fireRated])]);

/** The floors with the panels that only some numbered levels have set apart as `extra`, so that the rest can be one group. */
function withExtras(floors: EarthRiserFloor[]): EarthRiserFloor[] {
  const out = [...floors], byLetter = new Map<string, number[]>();
  floors.forEach((f, i) => { const l = levelNo(f.floor)?.letter; if (l) byLetter.set(l, [...(byLetter.get(l) ?? []), i]); });
  for (const at of byLetter.values()) {
    const items = at.map((i) => {
      const f = floors[i], of = new Map(f.boards.map((b) => [b.board.id, b]));
      const key = (b: EarthRiserBoard): string => JSON.stringify([b.board.kind ?? 'DB', b.cpcMm2 ?? 0, b.feeder ? runsOf(b.feeder) : 1, !!b.fireRated, b.riser ?? '', b.toBoard && of.has(b.toBoard) ? key(of.get(b.toBoard)!) : '']);
      return f.boards.map((b) => ({ id: b.board.id, key: key(b), names: levelNames(b.board.id, f.floor) }));
    });
    floorExtras(items).forEach((x, k) => {
      if (!x) return;
      const f = floors[at[k]], like = floors[at[x.like]], off = new Set(x.ids), boards = f.boards.filter((b) => !off.has(b.board.id));
      const cut: EarthRiserFloor = { ...f, boards, extra: f.boards.filter((b) => off.has(b.board.id)), whole: f };
      // Only when nothing that stays is earthed through a panel set apart, and the rest really is the common floor.
      if (!boards.some((b) => b.toBoard && off.has(b.toBoard)) && sheetSignature(cut) === sheetSignature(like)) out[at[k]] = cut;
    });
  }
  return out;
}
/** A group's floors as drawn: whole again when every floor has the same panels after all. */
function groupFloors(fs: EarthRiserFloor[]): EarthRiserFloor[] {
  const whole = fs.map((f) => f.whole ?? f);
  return new Set(whole.map(sheetSignature)).size === 1 ? whole : fs;
}
/** The panels that only some floors of a group have: one entry for those earthed the same way, with the floors they are on. */
export interface ExtraPanels { boards: EarthRiserBoard[]; floors: EarthRiserFloor[]; /** As drawn on the group's first floor: the panel or the entry (`x0`, `x1` …) it is earthed through. */ to?: string }
export function extraPanels(fs: EarthRiserFloor[]): ExtraPanels[] {
  const out: ExtraPanels[] = [], keys: string[] = [];
  for (const f of fs) {
    const at = new Map<string, string>(), used = new Set<number>();
    f.boards.forEach((b, i) => at.set(b.board.id, fs[0].boards[i]?.board.id ?? b.board.id));
    for (const b of f.extra ?? []) {
      const to = b.toBoard && (at.get(b.toBoard) ?? b.toBoard);
      const key = JSON.stringify([b.board.kind, b.board.ratedCurrentA, b.cpcMm2, b.feeder ? runsOf(b.feeder) : 1, !!b.fireRated, b.riser, to]);
      let i = keys.findIndex((k, n) => k === key && !used.has(n));
      if (i < 0) { i = keys.length; keys.push(key); out.push({ boards: [], floors: [], ...(to ? { to } : {}) }); }
      used.add(i);
      out[i].boards.push(b);
      out[i].floors.push(f);
      at.set(b.board.id, `x${i}`);
    }
  }
  return out;
}

/** Runs of consecutive floors with the same earthing (bottom to top). */
function runs(L: EarthRiserLayout): EarthRiserFloor[][] {
  const out: EarthRiserFloor[][] = [];
  let sig = '';
  for (const f of L.floors) {
    const s = floorSignature(f);
    const alone = (k: string) => k === L.lvFloor || L.risers.some((r) => r.lvFloor === k); // LV room cables land here
    if (out.length && s === sig && !alone(f.floor.key) && !alone(out[out.length - 1][0].floor.key)) out[out.length - 1].push(f);
    else { out.push([f]); sig = s; }
  }
  return out;
}

/** One drawn row of the riser: a floor, or (style 'typical') a run of floors drawn once.
 * bars: one per riser on these floors (tag EB-EL-A-L03, or EB-EL-A-L02 TO L99 for a typical run); bar: the first. */
export interface RiserRow { floors: EarthRiserFloor[]; typical: boolean; label: string; bar: string; bars: FloorBar[] }
/** Position of a floor in the building, bottom to top: the riser cable alternates sides from floor to floor. */
export const floorIndex = (L: EarthRiserLayout, key: string) => L.floors.findIndex((f) => f.floor.key === key);

const rowOf = (_L: EarthRiserLayout, given: EarthRiserFloor[]): RiserRow => {
  const fs = groupFloors(given);
  if (fs.length === 1) return { floors: fs, typical: false, label: levelLabel(fs[0].floor), bar: fs[0].feb, bars: fs[0].febs };
  const a = fs[0].floor, b = fs[fs.length - 1].floor;
  const bars = fs[0].febs.map((x) => ({ riser: x.riser, tag: `${x.tag} TO ${shortTag(b)}` }));
  return { floors: fs, typical: true, label: `TYPICAL ${levelLabel(a)} TO ${levelLabel(b)}`, bar: bars[0]?.tag ?? '', bars };
};

/** The rows of the riser, bottom to top. Style 'typical': runs of TYPICAL_MIN or more
 * floors with the same earthing collapse to one row, keeping the first and last floor of the run. */
export function riserRows(L: EarthRiserLayout): RiserRow[] {
  if (L.style !== 'typical') return L.floors.map((f) => rowOf(L, [f]));
  return runs({ ...L, floors: withExtras(L.floors) }).flatMap((r) => (r.length >= TYPICAL_MIN + 2 ? [rowOf(L, [r[0]]), rowOf(L, r.slice(1, -1)), rowOf(L, [r[r.length - 1]])] : r.map((f) => rowOf(L, [f]))));
}

/** The riser split over sheets, bottom to top: LEVELS_PER_SHEET rows each (one sheet in style 'typical'). */
export function riserPages(L: EarthRiserLayout): RiserRow[][] {
  const rows = riserRows(L);
  if (L.style === 'typical' || rows.length <= LEVELS_PER_SHEET) return [rows];
  const out: RiserRow[][] = [];
  for (let i = 0; i < rows.length; i += LEVELS_PER_SHEET) out.push(rows.slice(i, i + LEVELS_PER_SHEET));
  return out;
}

/** The panels of floors with the same earthing under one name each, xx for the level number (SMDB-Lxx, DB-Lxx-1);
 * undefined when the names do not follow the level number, or the levels are of different kinds (B1 and L01). */
export function typicalNames(floors: EarthRiserFloor[]): string[] | undefined {
  if (new Set(floors.map((f) => levelNo(f.floor)?.letter)).size !== 1) return undefined;
  const out: string[] = [];
  for (let i = 0; i < floors[0].boards.length; i++) {
    const all = floors.map((f) => levelNames(f.boards[i]?.board.id ?? '', f.floor));
    const name = all[0].find((x) => all.every((o) => o.includes(x)));
    if (!name) return undefined;
    out.push(name);
  }
  return out;
}
/** Runs of consecutive floors (as grouped) in short: L1–L14, L16–L30. */
export function floorRuns(L: EarthRiserLayout, floors: EarthRiserFloor[]): EarthRiserFloor[][] {
  const out: EarthRiserFloor[][] = [];
  for (const f of floors) {
    const last = out[out.length - 1];
    if (last && floorIndex(L, last[last.length - 1].floor.key) === floorIndex(L, f.floor.key) - 1) last.push(f); else out.push([f]);
  }
  return out;
}

/** Floor earthing sheets: one per floor with panels; style 'typical': one per set of floors with the same earthing, also
 * when other floors lie between them, as long as one name with the level number stands for each panel. */
export function floorGroups(L: EarthRiserLayout): RiserRow[] {
  const withPanels = L.floors.filter((f) => f.boards.length);
  if (L.style !== 'typical') return withPanels.map((f) => rowOf(L, [f]));
  const same = sheetSignature;
  const groups: { sig: string; floors: EarthRiserFloor[] }[] = [];
  for (const r of runs({ ...L, lvFloor: undefined, risers: [], floors: withExtras(withPanels) })) {
    let part: { sig: string; floors: EarthRiserFloor[] } | undefined;
    for (const f of r) { // a run splits where the feeders differ
      const sig = same(f);
      if (part && part.sig === sig) { part.floors.push(f); continue; }
      part = groups.find((g) => g.sig === sig && typicalNames([...g.floors, ...r.filter((x) => same(x) === sig)]));
      if (part) part.floors.push(f); else groups.push(part = { sig, floors: [f] });
    }
  }
  return groups.map((g) => {
    const rs = floorRuns(L, g.floors);
    if (rs.length < 2) return rowOf(L, g.floors);
    const label = rs.map((r) => [r[0], r[r.length - 1]].slice(0, r.length).map((f) => levelLabel(f.floor)).join(' TO ')).join(', ');
    return { ...rowOf(L, g.floors), label: `TYPICAL ${label}` };
  });
}

/** Titles of a building's earth riser sheets and floor earthing sheets. */
export function earthSheetTitles(project: Project, buildingId: string): { riser: string[]; floors: string[] } {
  const L = earthRiserLayout(project, buildingId);
  const pages = riserPages(L);
  return {
    riser: pages.map((_, i) => `Earthing riser diagram — ${L.buildingName}${pages.length > 1 ? ` (${i + 1} of ${pages.length})` : ''}`),
    floors: floorGroups(L).map((g) => `Floor earthing — ${L.buildingName} — ${g.label}`)
  };
}

const round2 = (n: number) => Math.round(n * 100) / 100;

/** Vertical height (m) between a riser lane's lowest and highest floor earth bar, from level elevations. */
export function riserLaneVerticalM(L: EarthRiserLayout, lane: RiserLane): number {
  if (!L.floors.length || lane.hi <= lane.lo) return 0;
  const lo = L.floors[Math.max(0, lane.lo)]?.floor.elevationM ?? 0;
  const hi = L.floors[Math.min(L.floors.length - 1, lane.hi)]?.floor.elevationM ?? 0;
  return round2(Math.max(0, hi - lo));
}

export interface PanelConductorGroup { mm2: number; count: number; fireRated?: true }

/** Group protective conductor sizes (mm², descending) across the given earth-riser boards: each parallel run of a feeder has its own. */
export function groupPanelConductors(boards: readonly EarthRiserBoard[]): PanelConductorGroup[] {
  const counts = new Map<number, number>();
  for (const b of boards) {
    if (b.cpcMm2 === undefined || !(b.cpcMm2 > 0)) continue;
    counts.set(b.cpcMm2, (counts.get(b.cpcMm2) ?? 0) + (b.feeder ? runsOf(b.feeder) : 1));
  }
  return [...counts.entries()]
    .sort((a, b) => b[0] - a[0])
    .map(([mm2, count]) => ({ mm2, count }));
}

/** Format grouped panel protective conductors: e.g. "1 × 70 mm², 2 × 35 mm²" (or "—" when none). */
export function formatPanelConductors(boards: readonly EarthRiserBoard[]): string {
  const groups = groupPanelConductors(boards);
  return groups.length ? groups.map((g) => `${g.count} × ${g.mm2} mm²`).join(', ') : '—';
}

export interface EarthRiserQuantities {
  /** Total floor earth bars across every riser of the building. */
  bars: number;
  /** Floor earth bars on risers spanning at least two levels (which have a bar-to-bar riser cable). */
  riserBars: number;
  /** Total vertical length (m) of bar-to-bar riser cables from level elevations. */
  verticalM: number;
  /** Allowance per floor earth bar (m) used for the riser cable length. */
  allowanceM: number;
  /** Total earth riser cable length (m) = verticalM + riserBars × allowanceM (before BOQ whole-metre rounding). */
  riserCableM: number;
  /** Number of LV room-to-riser earth cables (one per riser lane). */
  lvRoomRuns: number;
  /** Conductors from panel earth bars to the floor earth bars, by CPC size (mm², descending), fire-rated ones apart. Not for
   * existing boards, nor a board earthed to its panel on the same floor: that is its feeder's own earth conductor. */
  panelConductors: PanelConductorGroup[];
}

/** BOQ quantities of a building's earth riser(s). Returns all zeros when the layout is empty. */
export function earthRiserQuantities(project: Pick<Project, 'earthRiserAllowanceM'>, L: EarthRiserLayout): EarthRiserQuantities {
  const allowanceM = earthRiserAllowanceM(project);
  if (L.empty || !L.floors.length || !L.risers.length) {
    return { bars: 0, riserBars: 0, verticalM: 0, allowanceM, riserCableM: 0, lvRoomRuns: 0, panelConductors: [] };
  }
  let bars = 0, riserBars = 0, verticalM = 0;
  for (const lane of L.risers) {
    const lo = Math.max(0, lane.lo);
    const hi = Math.min(L.floors.length - 1, lane.hi);
    if (hi < lo) continue;
    const n = hi - lo + 1;
    bars += n;
    if (hi > lo) {
      riserBars += n;
      verticalM += riserLaneVerticalM(L, lane);
    }
  }
  verticalM = round2(verticalM);
  const riserCableM = riserBars > 0 ? round2(verticalM + riserBars * allowanceM) : 0;
  const newBoards = L.floors.flatMap((f) => f.boards).filter((b) => !b.board.existing && !b.toBoard);
  return {
    bars,
    riserBars,
    verticalM,
    allowanceM,
    riserCableM,
    lvRoomRuns: L.risers.length,
    panelConductors: [
      ...groupPanelConductors(newBoards.filter((b) => !b.fireRated)),
      ...groupPanelConductors(newBoards.filter((b) => b.fireRated)).map((g) => ({ ...g, fireRated: true as const }))
    ]
  };
}
