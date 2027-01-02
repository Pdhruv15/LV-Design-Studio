import { sharedGeneratorOf } from './generatorSets';
import { incomerDeviceOf, type Board, type BoardKind, type BusTie, type Feeder, type Project } from '../types';
import { boardsInSupplyOrder } from '../calc/summary';
import { faultWithUnits, impedanceToBoard, runsOf, upstreamVoltageDropPct } from '../calc/electrical';
import { copyOfBoard } from '../calc/building';
import { sizeRiser } from '../calc/busbar';
import { downstreamSummary } from '../diagram/riserLayout';
import { cableTypeOf } from './cableTypes';
import { floorList, type Floor } from './levels';
import { typicalLevels } from './typicalBoards';
import { floorExtras, levelNames } from './typicalExtras';

/** "Boards by level" riser of one building, for tall buildings: identical floors
 * share a row, every row counts its boards by kind, and the risers (busbar or
 * cable) split over sheets with match lines when the rows do not fit one sheet.
 * Everything comes from each panel's Level and kind, the feeders and the bus
 * risers. A row collapses only when its floors really match, so "×20" is true.
 *
 * Mains are panels drawn with their busbar: a supply root, an MDB / EMDB, or a
 * panel feeding a board on another floor. Every other panel is an entry on its
 * floor, fed by a riser run of a main or from a main on the same floor. */

export type CountCol = 'mdb' | 'smdb' | 'db' | 'edb' | 'mcc' | 'ups';
export const COUNT_COLS: CountCol[] = ['mdb', 'smdb', 'db', 'edb', 'mcc', 'ups'];
export type RowCounts = Record<CountCol, number>;

const MAIN_KINDS = new Set<BoardKind>(['MC', 'LV-ACB', 'MDB', 'LV-MDB', 'EMDB', 'LV-EMDB']);
const kindOf = (b: Board): BoardKind => b.kind ?? (b.upstreamId ? 'DB' : 'MDB');
const shortKind = (k: BoardKind) => k.replace(/^LV-/, '');
export function countCol(k: BoardKind): CountCol {
  if (MAIN_KINDS.has(k)) return 'mdb';
  return k === 'SMDB' || k === 'ESMDB' ? 'smdb' : k === 'EDB' ? 'edb' : k === 'MCC' || k === 'EMCC' || k === 'FP' ? 'mcc' : k === 'UPS' ? 'ups' : 'db';
}
const zero = (): RowCounts => ({ mdb: 0, smdb: 0, db: 0, edb: 0, mcc: 0, ups: 0 });
export const countTotal = (c: RowCounts) => COUNT_COLS.reduce((s, k) => s + c[k], 0);

/** Boards of one kind (with matching breaker and cable) on a row, by reference: `ids` on the row's first floor, `lastIds` on its last when it has several floors. */
export interface KindCount { kind: string; ids: string[]; lastIds?: string[]; ratings: number[]; breaker?: string; cable?: string; branchLabel?: string;
  /** Boards that only these floors of a typical row have: "L3, L6, L9". */ on?: string }
/** One box (with what it feeds on the same floor) of a row, on a run of a main. tapOffA: it hangs on a busbar riser through a tap-off box. */
export interface RowEntry extends KindCount { board: Board; kids: KindCount[]; runId?: string; tapOff: boolean; tapOffA?: number }
/** One floor row of a cable riser's feeder schedule (E1), mirroring RiserScheduleRow for busbar risers. */
export interface DbFeederScheduleRow {
  rowIndex: number;
  floor: string;
  boardId: string;
  board: string;
  breaker: string;
  cable: string;
  lengthM?: number;
  vdPct?: number;
  iscKa?: number;
}
export interface DbFeederSchedule {
  mainId: string;
  title: string;
  rows: DbFeederScheduleRow[];
}
export interface DbRiserRow {
  index: number; label: string; sub: string; floors: Floor[]; counts: RowCounts; entries: RowEntry[];
  mainIds: string[]; page: number; /** Tap-off boxes on each of its floors. */ tapOffs: number;
  /** Boards, and tap-off boxes, that only some of its floors have: in all, not per floor. */ extra?: RowCounts; extraTapOffs?: number
}
export interface DbRiserRun {
  id: string; kind: 'bus' | 'cable'; mainId: string; heavy: boolean; name: string; type: string; breaker: string; verticalM: number;
  /** Boards fed at each row (all its floors), by row index. */
  fed: Map<number, number>; /** Mains fed at each row. */ mains: Map<number, string[]>;
  rowMin: number; rowMax: number; letter?: string; serves: string; /** Tap-off box rating, by board. */ tapOffA: Map<string, number>
}
export interface DbRiserMain {
  board: Board; row: number; runs: DbRiserRun[]; fromLocal?: string; localEntries: boolean; sourceKva?: number; standbyKva?: number; /** The board whose generator it shares. */ standbyAt?: string; hasStandby: boolean;
  changeover?: 'ATS' | 'ACB'; changeoverA?: number; incomer?: string; /** Fed from another panel through the changeover. */ mainsFrom?: string;
  /** Mains cable to the changeover of this panel, from this panel's busbar, and its breaker. */ feedsChangeover: { boardId: string; breaker: string }[]
}
export interface DbRiserLayout {
  buildingName: string; rows: DbRiserRow[]; mains: DbRiserMain[]; runs: DbRiserRun[]; pages: number[][];
  /** Feeder schedules under the drawing for cable risers (E1), one per main panel with cable runs. */
  feederSchedules: DbFeederSchedule[];
  /** In the supply chain with no level here: drawn on the lowest level. */ notOnLevel: string[];
  /** Fed from this building with no level: not counted. */ unplaced: string[]; /** Tap-offs entered with a load and no board. */ looseTapOffs: string[];
  ties: BusTie[]; empty: boolean
}

/** Rows per sheet are limited by height (px of the drawing), so that A3 stays readable. */
export const PAGE_ROWS_H = 560;
const MAX_CABLE_LINES = 3;
export const ROW_MIN_H = 84, ENTRY_H = 42, MAIN_H = 92, SOURCE_H = 74;

/** Under a panel: its transformer, generator and changeover. */
export const hasSourceBand = (b: Board) => !!b.sourceKva || !!b.standby;

/** Further room of a box that names its floors. */
export const ON_H = 14;
export const kidHeight = (k: KindCount) => ENTRY_H + (k.on ? ON_H : 0);
/** A box stack's height of one row entry. */
export const entryHeight = (e: RowEntry) => Math.max(ENTRY_H, e.kids.reduce((h, k) => h + kidHeight(k), 0)) + (e.on ? ON_H : 0);

const ratingsOf = (list: Board[]) => [...new Set(list.map((b) => b.ratedCurrentA).filter((a): a is number => !!a))].sort((a, b) => a - b);

/** G+2 and above (podium and typical floors count, basements and the roof do not). Villas and G+1 use the other risers. */
export function dbRiserOffered(project: Project, buildingId: string): boolean {
  const b = project.building?.buildings.find((x) => x.id === buildingId);
  if (!b) return false;
  return b.levels.reduce((n, l) => n + (l.kind === 'basement' || l.kind === 'roof' ? 0 : Math.max(1, l.count ?? 1)), 0) >= 3;
}

export function dbRiserLayout(project: Project, buildingId: string): DbRiserLayout {
  const building = project.building?.buildings.find((b) => b.id === buildingId);
  const floors = floorList(project.building).filter((f) => f.buildingId === buildingId);
  const none: DbRiserLayout = { buildingName: building?.name ?? buildingId, rows: [], mains: [], runs: [], pages: [], feederSchedules: [], notOnLevel: [], unplaced: [], looseTapOffs: [], ties: [], empty: true };
  if (!floors.length) return none;
  const floorIx = new Map(floors.map((f, i) => [f.key, i]));
  const byId = new Map(project.boards.map((b) => [b.id, b]));
  const order = boardsInSupplyOrder(project);
  const levelled = new Map<string, number>();
  for (const b of order) {
    // One of the identical buildings is drawn.
    const i = b.level && b.level.building === buildingId && copyOfBoard(b) === 1 ? floorIx.get(`${b.level.building}/${b.level.level}/${b.level.index ?? 0}`) : undefined;
    if (i !== undefined) levelled.set(b.id, i);
  }
  if (!levelled.size) return none;

  // Supplies of the boards here: drawn on the lowest level when they have no level in this building.
  const place = new Map(levelled);
  const notOnLevel: string[] = [];
  for (const id of levelled.keys()) {
    const seen = new Set([id]);
    for (let x = byId.get(id)?.upstreamId; x && !seen.has(x); x = byId.get(x)?.upstreamId) {
      seen.add(x);
      if (byId.has(x) && !place.has(x)) { place.set(x, 0); notOnLevel.push(x); }
    }
  }
  const boards = order.filter((b) => place.has(b.id));
  const single = (project.building?.buildings.length ?? 0) === 1;
  const unplaced = order.filter((b) => !place.has(b.id) && (!b.level || !floorList(project.building).some((f) => f.ref.building === b.level!.building && f.ref.level === b.level!.level && (f.ref.index ?? 0) === (b.level!.index ?? 0))))
    .filter((b) => {
      if (single) return true;
      const seen = new Set([b.id]);
      for (let x = b.upstreamId; x && !seen.has(x); x = byId.get(x)?.upstreamId) { if (place.has(x)) return true; seen.add(x); }
      return false;
    }).map((b) => b.id);

  const kids = new Map<string, Board[]>();
  for (const b of boards) if (b.upstreamId && place.has(b.upstreamId)) kids.set(b.upstreamId, [...(kids.get(b.upstreamId) ?? []), b]);
  const isMain = (b: Board) => !b.upstreamId || !place.has(b.upstreamId) || MAIN_KINDS.has(kindOf(b)) || (kids.get(b.id) ?? []).some((c) => place.get(c.id) !== place.get(b.id));
  const mainSet = new Set(boards.filter(isMain).map((b) => b.id));

  const risers = project.busRisers ?? [];
  const busOf = (b: Board) => {
    const r = risers.find((x) => x.sourceBoardId === b.upstreamId && x.floors.some((f) => f.boardId === b.id));
    return r?.id;
  };
  const feederTo = (b: Board): Feeder | undefined =>
    project.feeders.find((f) => f.feedsBoardId === b.id && f.boardId === b.upstreamId)
    ?? project.feeders.find((f) => f.feedsBoardId === b.id);
  const isFr = (b: Board) => { const f = feederTo(b); return !!(f && cableTypeOf(project, f).fireRated); };
  const cableLabelOf = (f: Feeder | undefined): string => {
    if (!f) return '';
    const runs = runsOf(f);
    const fr = cableTypeOf(project, f).fireRated ? ' FR' : '';
    return `${runs > 1 ? `${runs}× ` : ''}${f.cores}C ${f.cableCsaMm2} mm²${fr}`;
  };
  const breakerLabelOf = (f: Feeder | undefined): string => (f?.breakerRatingA ? `${f.breakerRatingA} A` : '');
  const breakerWithTypeOf = (f: Feeder | undefined): string => {
    if (!f) return '';
    // The device (ACB/MCCB) when typed; else the breaker type, with B/C/D read as an MCB's trip curve.
    const t = f.breakerType;
    return [breakerLabelOf(f), f.device ?? (t === 'B' || t === 'C' || t === 'D' ? `MCB ${t}` : t ?? '')].filter(Boolean).join(' ');
  };
  const branchLabelOf = (f: Feeder | undefined): string => [breakerLabelOf(f), cableLabelOf(f)].filter(Boolean).join(' · ');
  /** Grouping key for a board's incoming feeder: breaker + cable (D1 / E2). */
  const feederMatchKey = (f: Feeder | undefined): string =>
    f ? `${f.breakerRatingA}|${f.device ?? f.breakerType ?? ''}|${runsOf(f)}|${f.cores}|${f.cableCsaMm2}|${cableTypeOf(project, f).fireRated ? 'fr' : ''}` : '';
  const sameFloor = (b: Board) => place.get(b.id) === place.get(b.upstreamId ?? '');
  /** How a board is fed: a bus riser, a cable of its main, or from the main on its floor. */
  const feedKey = (b: Board) => {
    const bus = busOf(b);
    if (bus) return `bus:${bus}`;
    return sameFloor(b) ? `local:${b.upstreamId}` : `cable:${b.upstreamId}:${isFr(b) ? 'fr' : ''}`;
  };
  const allKids = (b: Board): Board[] => (kids.get(b.id) ?? []).filter((c) => !mainSet.has(c.id)).flatMap((c) => [c, ...allKids(c)]);
  /** Boards that only some floors of a typical row have: listed apart under it. */
  const extras = new Set<string>();
  const sameFloorKids = (b: Board): Board[] => allKids(b).filter((c) => !extras.has(c.id));
  const onFloor = new Map<number, Board[]>();
  for (const b of boards) onFloor.set(place.get(b.id)!, [...(onFloor.get(place.get(b.id)!) ?? []), b]);
  const allHeads = (i: number) => (onFloor.get(i) ?? []).filter((b) => !mainSet.has(b.id) && mainSet.has(b.upstreamId ?? ''));
  const headsOf = (i: number) => allHeads(i).filter((b) => !extras.has(b.id));
  const kindCounts = (list: Board[]): KindCount[] => {
    const m = new Map<string, { kind: string; boards: Board[]; f?: Feeder }>();
    for (const b of list) {
      const k = shortKind(kindOf(b)), f = feederTo(b);
      const gk = `${k}|${feederMatchKey(f)}`;
      const cur = m.get(gk);
      if (cur) cur.boards.push(b);
      else m.set(gk, { kind: k, boards: [b], f });
    }
    return [...m.values()].map(({ kind, boards: l, f }) => ({
      kind,
      ids: l.map((b) => b.id),
      ratings: ratingsOf(l),
      ...(breakerLabelOf(f) ? { breaker: breakerLabelOf(f) } : {}),
      ...(cableLabelOf(f) ? { cable: cableLabelOf(f) } : {}),
      ...(branchLabelOf(f) ? { branchLabel: branchLabelOf(f) } : {})
    }));
  };
  const kidSig = (k: KindCount) => `${k.kind}|${k.breaker ?? ''}|${k.cable ?? ''}|${k.ids.length}`;
  const signature = (i: number) => {
    const list = (onFloor.get(i) ?? []).filter((b) => mainSet.has(b.id)).map((b) => `M:${b.id}`);
    for (const h of headsOf(i)) list.push(`${kindOf(h)}|${feedKey(h)}|${feederMatchKey(feederTo(h))}|${kindCounts(sameFloorKids(h)).map(kidSig).sort().join(',')}`);
    return list.sort().join(';');
  };

  // Rows: runs of floors of one typical group with matching boards.
  const levelKind = (f: Floor) => building?.levels.find((l) => l.id === f.ref.level)?.kind;
  // A floor that only has boards more than the other typical floors stays with them, those boards apart.
  const whole = floors.map((_, i) => signature(i)), extrasOf = new Map<number, string[]>();
  const numbered = floors.flatMap((f, i) => (levelKind(f) === 'typical' && !(onFloor.get(i) ?? []).some((b) => mainSet.has(b.id)) ? [i] : []));
  floorExtras(numbered.map((i) => allHeads(i).flatMap((h) => {
    const key = `${kindOf(h)}|${feedKey(h)}|${feederMatchKey(feederTo(h))}`, item = (b: Board, k: string) => ({ id: b.id, key: k, names: levelNames(b.id, floors[i]) });
    return [item(h, key), ...allKids(h).map((c) => item(c, `${key}>${kindOf(c)}|${feederMatchKey(feederTo(c))}`))];
  }))).forEach((x, k) => {
    if (!x) return;
    const i = numbered[k];
    for (const id of x.ids) extras.add(id);
    // Only when the rest really is the common floor, and each board's own supply is one box there.
    const heads = headsOf(i), box = (h: Board) => `${kindOf(h)}|${feedKey(h)}|${feederMatchKey(feederTo(h))}`;
    const clear = heads.every((h) => !allKids(h).some((c) => extras.has(c.id)) || (!sameFloorKids(h).some((c) => allKids(c).some((d) => extras.has(d.id))) && heads.filter((o) => box(o) === box(h)).length === 1));
    if (clear && signature(i) === whole[numbered[x.like]]) extrasOf.set(i, x.ids); else for (const id of x.ids) extras.delete(id);
  });
  const rows: DbRiserRow[] = [];
  let lastSig = '';
  floors.forEach((f, i) => {
    const sig = signature(i), last = rows[rows.length - 1], prev = last?.floors[last.floors.length - 1];
    const joins = prev && sig === lastSig && (prev.ref.level === f.ref.level || (levelKind(prev) === 'typical' && levelKind(f) === 'typical'));
    if (joins) last.floors.push(f);
    else rows.push({ index: rows.length, label: '', sub: '', floors: [f], counts: zero(), entries: [], mainIds: [], page: 0, tapOffs: 0 });
    lastSig = sig;
  });
  // Floors of a row that are the same after all (one floor, or all with the board) keep their boards together.
  for (const r of rows) {
    const at = r.floors.map((f) => floorIx.get(f.key)!);
    if (new Set(at.map((i) => whole[i])).size === 1) for (const i of at) { for (const id of extrasOf.get(i) ?? []) extras.delete(id); extrasOf.delete(i); }
  }
  const onText = (ids: string[]) => typicalLevels(project, ids).replace(/([A-Z])0+(?=\d)/g, '$1');
  const rowOfFloor = new Map<number, number>();
  rows.forEach((r) => r.floors.forEach((f) => rowOfFloor.set(floorIx.get(f.key)!, r.index)));
  const rowOf = (b: Board) => rowOfFloor.get(place.get(b.id)!) ?? 0;

  rows.forEach((r) => {
    const f = r.floors[0], last = r.floors[r.floors.length - 1], e = f.elevationM;
    r.label = r.floors.length > 1 ? `${f.tag}–${last.tag}` : f.name.includes('(') ? f.tag : f.name;
    r.sub = r.floors.length > 1 ? `typical ×${r.floors.length}` : `${e >= 0 ? (e === 0 ? '±' : '+') : '−'}${Math.abs(e).toFixed(2)}`;
    const first = floorIx.get(f.key)!;
    const here = (onFloor.get(first) ?? []).filter((b) => !extras.has(b.id));
    for (const b of here) r.counts[countCol(kindOf(b))]++;
    const more = r.floors.flatMap((x) => extrasOf.get(floorIx.get(x.key)!) ?? []).map((id) => byId.get(id)!);
    if (more.length) { r.extra = zero(); for (const b of more) r.extra[countCol(kindOf(b))]++; r.extraTapOffs = more.filter((b) => busOf(b)).length; }
    r.mainIds = (onFloor.get(first) ?? []).filter((b) => mainSet.has(b.id)).map((b) => b.id);
    r.tapOffs = here.filter((b) => busOf(b)).length;
  });

  /** The boxes for boards that only some floors of a row have: alike ones share a box. `under`: the board whose box they belong beside, if any. */
  const extraGroups = (r: DbRiserRow): { under?: Board; boards: Board[] }[] => {
    const out: { key: string; under?: Board; boards: Board[]; floors: number[] }[] = [];
    for (const f of r.floors) {
      const i = floorIx.get(f.key)!, ids = extrasOf.get(i) ?? [];
      for (const h of allHeads(i)) for (const b of extras.has(h.id) ? [h] : allKids(h).filter((c) => ids.includes(c.id))) {
        const under = b === h ? undefined : h, key = `${under ? `${kindOf(h)}|${feedKey(h)}|${feederMatchKey(feederTo(h))}>` : feedKey(b)}|${kindOf(b)}|${feederMatchKey(feederTo(b))}|${kindCounts(under ? [] : allKids(b)).map(kidSig).join()}`;
        // A box that feeds others gives one board's reference a floor, so a second one on the floor has its own box.
        const had = out.find((x) => x.key === key && (under || !allKids(b).length || !x.floors.includes(i)));
        if (had) { had.boards.push(b); had.floors.push(i); } else out.push({ key, boards: [b], floors: [i], ...(under ? { under } : {}) });
      }
    }
    return out;
  };
  // Pages, bottom first: never inside a row; a chosen break starts a new sheet at its row.
  const breaks = new Set(project.drawingSet?.riserBreaks?.[buildingId] ?? []);
  const rowHeight = (r: DbRiserRow) => {
    const stack = new Map<string, number>();
    for (const h of headsOf(floorIx.get(r.floors[0].key)!)) stack.set(h.upstreamId!, (stack.get(h.upstreamId!) ?? 0) + Math.max(1, kindCounts(sameFloorKids(h)).length) * ENTRY_H);
    for (const x of extraGroups(r)) { const m = (x.under ?? x.boards[0]).upstreamId!; stack.set(m, (stack.get(m) ?? 0) + (x.under ? 1 : Math.max(1, kindCounts(allKids(x.boards[0])).length)) * ENTRY_H + ON_H); }
    const band = r.mainIds.some((id) => hasSourceBand(byId.get(id)!)) ? SOURCE_H : 0;
    return Math.max(ROW_MIN_H, Math.max(0, ...stack.values()) + (r.mainIds.length ? MAIN_H : 0) + band + 16);
  };
  const pages: number[][] = [[]];
  let used = 0;
  rows.forEach((r, i) => {
    const h = rowHeight(r);
    const chosen = r.floors.some((f) => breaks.has(f.key));
    if (pages[pages.length - 1].length && (chosen || used + h > PAGE_ROWS_H)) { pages.push([]); used = 0; }
    pages[pages.length - 1].push(i);
    r.page = pages.length - 1;
    used += h;
  });

  // Runs: a busbar riser each. Cables of a panel have a line per row, but share one line when going to another
  // sheet or to more rows than MAX_CABLE_LINES, so a tall building stays narrow.
  // Panels with a coupler between them sit side by side.
  const ties = (project.ties ?? []).filter((t) => mainSet.has(t.a) && mainSet.has(t.b));
  const allMains = boards.filter((b) => mainSet.has(b.id));
  for (const t of ties) {
    const at = allMains.findIndex((b) => b.id === t.a), bt = allMains.findIndex((b) => b.id === t.b);
    if (rowOf(allMains[at]) === rowOf(allMains[bt]) && bt > at + 1) allMains.splice(at + 1, 0, ...allMains.splice(bt, 1));
  }
  const runs = new Map<string, DbRiserRun>();
  const topElevation = (rowIx: number) => { const fl = rows[rowIx].floors; return fl[fl.length - 1].elevationM; };
  const fedBoards = new Map<string, Board[]>();
  const cableRows = new Map<string, Set<number>>();
  for (const b of boards) {
    if (!b.upstreamId || !mainSet.has(b.upstreamId) || busOf(b) || sameFloor(b)) continue;
    const k = `${b.upstreamId}:${isFr(b)}`;
    cableRows.set(k, (cableRows.get(k) ?? new Set()).add(rowOf(b)));
  }
  const runIdOf = (b: Board) => {
    const bus = busOf(b);
    if (bus) return bus;
    const r = rowOf(b), m = rowOf(byId.get(b.upstreamId!)!);
    const shared = rows[r].page !== rows[m].page || (cableRows.get(`${b.upstreamId}:${isFr(b)}`)?.size ?? 0) > MAX_CABLE_LINES;
    return shared ? `far:${b.upstreamId}:${isFr(b)}` : `row:${b.upstreamId}:${r}:${isFr(b)}`;
  };
  for (const b of boards) {
    if (!b.upstreamId || !place.has(b.upstreamId) || !mainSet.has(b.upstreamId)) continue;
    if (!busOf(b) && sameFloor(b)) continue;
    const id = runIdOf(b), row = rowOf(b), main = byId.get(b.upstreamId)!;
    const bus = busOf(b), mr = rowOf(main);
    if (!runs.has(id)) runs.set(id, { id, kind: bus ? 'bus' : 'cable', mainId: main.id, heavy: !!bus || isFr(b), name: '', type: '', breaker: '', verticalM: 0, fed: new Map(), mains: new Map(), rowMin: mr, rowMax: mr, serves: '', tapOffA: new Map() });
    const run = runs.get(id)!;
    run.fed.set(row, (run.fed.get(row) ?? 0) + 1);
    if (mainSet.has(b.id)) run.mains.set(row, [...(run.mains.get(row) ?? []), b.id]);
    run.rowMin = Math.min(run.rowMin, row);
    run.rowMax = Math.max(run.rowMax, row);
    fedBoards.set(id, [...(fedBoards.get(id) ?? []), b]);
  }

  // Row entries, by reference. Every tap-off and every panel feeding others has its own box; other boards share one only when kind, breaker and cable match (D1/E2).
  const entriesOf = (floor: number): { key: string; entry: RowEntry }[] => {
    const out: { key: string; entry: RowEntry }[] = [];
    let n = 0;
    for (const h of headsOf(floor)) {
      const ks = kindCounts(sameFloorKids(h)), tapOff = !!busOf(h);
      const runId = !tapOff && sameFloor(h) ? undefined : runIdOf(h);
      const f = feederTo(h);
      const key = `${h.upstreamId}|${runId ?? 'local'}|${kindOf(h)}|${feederMatchKey(f)}|${ks.map(kidSig).join(',')}`;
      const had = !tapOff && !ks.length ? out.find((x) => x.key === key) : undefined;
      if (had) { had.entry.ids.push(h.id); had.entry.ratings = [...new Set([...had.entry.ratings, ...ratingsOf([h])])].sort((a, b) => a - b); continue; }
      out.push({
        key: tapOff || ks.length ? `${key}#${n++}` : key,
        entry: {
          board: h,
          kind: shortKind(kindOf(h)),
          ids: [h.id],
          ratings: ratingsOf([h]),
          ...(breakerLabelOf(f) ? { breaker: breakerLabelOf(f) } : {}),
          ...(cableLabelOf(f) ? { cable: cableLabelOf(f) } : {}),
          ...(branchLabelOf(f) ? { branchLabel: branchLabelOf(f) } : {}),
          kids: ks,
          runId,
          tapOff
        }
      });
    }
    return out;
  };
  const kidKey = (k: KindCount) => `${k.kind}|${k.breaker ?? ''}|${k.cable ?? ''}`;
  rows.forEach((r) => {
    const first = entriesOf(floorIx.get(r.floors[0].key)!);
    if (r.floors.length > 1) {
      const last = entriesOf(floorIx.get(r.floors[r.floors.length - 1].key)!);
      first.forEach((x, i) => {
        const y = last.find((l) => l.key === x.key) ?? last[i];
        if (!y) return;
        x.entry.lastIds = y.entry.ids;
        x.entry.kids.forEach((k, j) => {
          const match = y.entry.kids.find((yk) => kidKey(yk) === kidKey(k)) ?? y.entry.kids[j];
          k.lastIds = match?.ids;
        });
      });
    }
    r.entries = first.map((x) => x.entry);
    for (const { under, boards: list } of extraGroups(r)) {
      const on = onText(list.map((b) => b.id)), [count] = kindCounts(list);
      if (under) {
        const f = feederTo(under), at = r.entries.find((e) => e.kind === shortKind(kindOf(under)) && e.board.upstreamId === under.upstreamId && e.branchLabel === (branchLabelOf(f) || undefined) && feedKey(e.board) === feedKey(under));
        at?.kids.push({ ...count, on });
        continue;
      }
      const h = list[0], tapOff = !!busOf(h), ks = kindCounts(allKids(h)), last = list[list.length - 1];
      const lastKs = kindCounts(allKids(last));
      r.entries.push({ ...count, ids: ks.length ? [h.id] : count.ids, ...(ks.length && last !== h ? { lastIds: [last.id] } : {}), board: h, kids: ks.map((k, j) => (last !== h && lastKs[j] ? { ...k, lastIds: lastKs[j].ids } : k)), runId: !tapOff && sameFloor(h) ? undefined : runIdOf(h), tapOff, on });
    }
  });

  const ordered: DbRiserRun[] = [];
  const mains: DbRiserMain[] = allMains.map((board) => {
    const row = rowOf(board);
    const topPos = (r: DbRiserRun) => {
      const es = rows[r.rowMax].entries.filter((e) => e.board.upstreamId === board.id);
      const ix = es.findIndex((e) => e.runId === r.id);
      return ix >= 0 ? ix : es.length;
    };
    const botPos = (r: DbRiserRun) => {
      const es = rows[r.rowMin].entries.filter((e) => e.board.upstreamId === board.id);
      if ((r.mains.get(r.rowMin) ?? []).length) return es.length;
      let last = -1;
      es.forEach((e, ix) => { if (e.runId === r.id) last = ix; });
      return last >= 0 ? last : es.length;
    };
    // Order risers highest-floor leftmost to lowest-floor rightmost (nearest the board boxes),
    // so horizontal branches leave to the right without crossing taller risers.
    const own = [...runs.values()].filter((r) => r.mainId === board.id).sort((a, b) =>
      b.rowMax - a.rowMax
      || (a.rowMax > row ? topPos(a) - topPos(b) : 0)
      || a.rowMin - b.rowMin
      || (a.rowMin < row ? botPos(b) - botPos(a) : 0)
      || Number(b.kind === 'bus') - Number(a.kind === 'bus')
      || Number(b.heavy) - Number(a.heavy)
      || Number(b.id.startsWith('far')) - Number(a.id.startsWith('far'))
    );
    ordered.push(...own);
    const parent = board.upstreamId && place.has(board.upstreamId) ? board.upstreamId : undefined;
    const device = incomerDeviceOf(board);
    return {
      board, row, runs: own, fromLocal: parent && sameFloor(board) && !busOf(board) && !board.standby ? parent : undefined,
      localEntries: false, sourceKva: board.sourceKva, standbyKva: board.standby?.kva, hasStandby: !!board.standby, ...(sharedGeneratorOf(project, board) ? { standbyAt: sharedGeneratorOf(project, board) } : {}),
      changeover: board.standby ? board.standby.changeover ?? 'ATS' : undefined, changeoverA: board.standby?.atsRatingA ?? board.ratedCurrentA,
      incomer: device === 'MCCB-NA' ? 'MCCB (NA)' : device === 'ISOL' ? 'Isolator' : device, mainsFrom: board.standby ? parent : undefined,
      feedsChangeover: boards.filter((c) => c.upstreamId === board.id && c.standby && mainSet.has(c.id) && sameFloor(c) && !busOf(c)).map((c) => {
        const f = feederTo(c);
        return { boardId: c.id, breaker: f ? `${f.breakerRatingA} A` : '' };
      })
    };
  });

  // What each run is, in words, for the drawing and the riser table.
  const mixed = (list: string[]) => { const u = [...new Set(list)]; return u.length === 1 ? u[0] : `${u[0]} …`; };
  let cables = 0;
  for (const run of ordered) {
    const fed = fedBoards.get(run.id) ?? [];
    const main = byId.get(run.mainId)!;
    const rowsFed = [...run.fed.keys()].sort((a, b) => a - b);
    // A row it feeds on some floors only: those floors.
    const some = new Map(rowsFed.flatMap((r): [number, Board[]][] => { const here = fed.filter((b) => rowOf(b) === r); return here.every((b) => extras.has(b.id)) && here.length ? [[r, here]] : []; }));
    run.serves = rowsFed.map((r) => (some.has(r) ? onText(some.get(r)!.map((b) => b.id)) : rows[r].floors.length > 1 ? `${rows[r].label} ×${rows[r].floors.length}` : rows[r].label)).join(', ');
    const reach = Math.max(...rowsFed.map((r) => Math.abs((some.has(r) ? Math.max(...some.get(r)!.map((b) => floors[place.get(b.id)!].elevationM)) : topElevation(r)) - rows[rowOf(main)].floors[0].elevationM)));
    run.verticalM = reach;
    if (run.kind === 'bus') {
      const r = risers.find((x) => x.id === run.id)!;
      const res = (() => { try { return sizeRiser(project, r); } catch { return undefined; } })();
      run.name = r.name;
      const a = res?.type?.ratingA;
      run.type = `Busbar${a ? ` ${a} A` : ''} ${r.material === 'cu' ? 'Cu' : 'Al'}`;
      run.breaker = res?.feederBreakerA ? `${res.feederBreakerA} A` : '';
      for (const x of res?.floors ?? []) if (x.floor.boardId && x.tapOffA) run.tapOffA.set(x.floor.boardId, x.tapOffA);
    } else {
      cables++;
      const fs = fed.map(feederTo).filter((f): f is Feeder => !!f);
      run.name = `${run.heavy ? 'FR cable' : 'Cable'} C${cables}`;
      run.type = fs.length ? mixed(fs.map(cableLabelOf)) : 'Cable';
      const amps = [...new Set(fs.map((f) => f.breakerRatingA))].sort((a, b) => a - b);
      run.breaker = !amps.length ? '' : `${fed.length > 1 ? `${fed.length}× ` : ''}${amps.length === 1 ? amps[0] : `${amps[0]}–${amps[amps.length - 1]}`} A`;
    }
  }
  for (const r of rows) for (const e of r.entries) if (e.runId) e.tapOffA = runs.get(e.runId)?.tapOffA.get(e.board.id);
  const looseTapOffs = risers.filter((r) => r.sourceBoardId && place.has(r.sourceBoardId)).flatMap((r) => { const n = r.floors.filter((f) => !f.boardId).reduce((s, f) => s + Math.max(1, f.count ?? 1), 0); return n ? [`${r.name} (${n})`] : []; });
  for (const m of mains) m.localEntries = rows[m.row].entries.some((e) => e.board.upstreamId === m.board.id && !e.runId);

  // Cable riser feeder schedules (E1): one per main panel with cable risers, top floor first.
  const feederSchedules: DbFeederSchedule[] = [];
  for (const main of mains) {
    const cableRunIds = new Set(main.runs.filter((r) => r.kind === 'cable').map((r) => r.id));
    if (!cableRunIds.size) continue;
    const seen = new Set<string>();
    const scheduled: Board[] = [];
    for (const rid of cableRunIds) {
      for (const b of fedBoards.get(rid) ?? []) {
        if (!seen.has(b.id)) { seen.add(b.id); scheduled.push(b); }
      }
    }
    for (const b of boards) {
      if (b.upstreamId === main.board.id && !seen.has(b.id) && !busOf(b) && sameFloor(b) && !mainSet.has(b.id)) {
        seen.add(b.id);
        scheduled.push(b);
      }
    }
    if (!scheduled.length) continue;
    scheduled.sort((a, b) => (place.get(b.id)! - place.get(a.id)!) || (order.indexOf(a) - order.indexOf(b)));
    const schedRows: DbFeederScheduleRow[] = scheduled.map((b) => {
      const fl = floors[place.get(b.id)!];
      const f = feederTo(b);
      const vd = upstreamVoltageDropPct(project, b.id);
      const isc = faultWithUnits(project, b.id, impedanceToBoard(project, b.id)).ikKa;
      return {
        rowIndex: rowOf(b),
        floor: fl.name.includes('(') ? fl.tag : fl.name,
        boardId: b.id,
        board: downstreamSummary(project, b.id),
        breaker: breakerWithTypeOf(f),
        cable: cableLabelOf(f),
        lengthM: f && Number.isFinite(f.lengthM) ? f.lengthM : undefined,
        vdPct: Number.isFinite(vd) ? vd : undefined,
        iscKa: Number.isFinite(isc) ? isc : undefined
      };
    });
    feederSchedules.push({
      mainId: main.board.id,
      title: `FEEDER SCHEDULE — FROM ${main.board.id}`,
      rows: schedRows
    });
  }

  // Flags for the runs that cross a sheet break.
  let n = 0;
  for (const run of ordered) if (rows[run.rowMin].page !== rows[run.rowMax].page) run.letter = flagLetter(n++);

  return { buildingName: building?.name ?? buildingId, rows, mains, runs: ordered, pages, feederSchedules, notOnLevel, unplaced, looseTapOffs, ties, empty: false };
}

/** A, B … Z, AA, AB … */
export function flagLetter(i: number): string {
  const a = String.fromCharCode(65 + (i % 26));
  return i < 26 ? a : flagLetter(Math.floor(i / 26) - 1) + a;
}

/** Boards of a set of rows, per kind (floors counted). */
export function rowsTotal(rows: DbRiserRow[]): RowCounts {
  const t = zero();
  for (const r of rows) for (const k of COUNT_COLS) t[k] += r.counts[k] * r.floors.length + (r.extra?.[k] ?? 0);
  return t;
}

/** The building's boards in one short table, for the sheet beside its title block. Tap-off boxes are listed apart from the total of boards. */
export function dbRiserSummary(L: DbRiserLayout): { title: string; rows: [string, string][] } {
  const t = rowsTotal(L.rows);
  const labels: Record<CountCol, string> = { mdb: 'MDB / EMDB', smdb: 'SMDB', db: 'DB', edb: 'EDB', mcc: 'MCC', ups: 'UPS' };
  const taps = L.rows.reduce((s, r) => s + r.tapOffs * r.floors.length + (r.extraTapOffs ?? 0), 0);
  return {
    title: `BOARD SUMMARY — ${L.buildingName.toUpperCase()}`,
    rows: [...COUNT_COLS.filter((k) => t[k]).map((k): [string, string] => [labels[k], String(t[k])]), ['Total boards', String(countTotal(t))], ...(taps ? [['Tap-off boxes (TOB)', String(taps)] as [string, string]] : [])]
  };
}

/** A floor's references in a box: a short list, or first … last; a typical row also gives its last floor. */
export function refLines(k: Pick<KindCount, 'ids' | 'lastIds'>): string[] {
  const { ids, lastIds } = k;
  if (lastIds?.length) {
    if (ids.length === 1) return [`${ids[0]} … ${afterPrefix(ids[0], lastIds[0])}`];
    return [`${ids[0]} … ${ids[ids.length - 1]}`, `to ${lastIds[0]} … ${lastIds[lastIds.length - 1]}`];
  }
  if (ids.length > 4) return [`${ids[0]} … ${ids[ids.length - 1]}`];
  const short = ids.map((id, i) => (i % 2 ? afterPrefix(ids[i - 1], id) : id));
  return short.reduce<string[]>((out, s, i) => { if (i % 2) out[out.length - 1] += `, ${s}`; else out.push(s); return out; }, []);
}
/** "DB-L01-A2" after "DB-L01-A1" is "A2": what follows their shared prefix, up to its last separator. */
function afterPrefix(a: string, b: string): string {
  let n = 0;
  while (n < a.length && n < b.length && a[n] === b[n]) n++;
  const cut = Math.max(a.lastIndexOf('-', n - 1), a.lastIndexOf('/', n - 1), a.lastIndexOf('.', n - 1));
  return cut >= 0 ? b.slice(cut + 1) : b;
}

/** Sheet titles of a building's riser (one per page). */
export function dbRiserTitles(project: Project, buildingId: string): string[] {
  const L = dbRiserLayout(project, buildingId);
  const n = Math.max(1, L.pages.length);
  return Array.from({ length: n }, (_, i) => `DB riser diagram — ${L.buildingName}${n > 1 ? ` (${i + 1} of ${n})` : ''}`);
}

/** Cables beyond the gap above row g (or below it, under the main): the number on the line's slash. */
export function cablesAtGap(run: DbRiserRun, g: number, mainRow: number): number {
  let n = 0;
  for (const [r, c] of run.fed) if (g >= mainRow ? r > g : r <= g) n += c;
  return n;
}
