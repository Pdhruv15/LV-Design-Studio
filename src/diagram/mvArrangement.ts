import { standbyAsBoard, standbysOn, withStandbyUnits } from '../model/standbyTx';
import { transformerNote } from '../calc/sourceLinks';
import { meshRmuNames, meshWays } from '../calc/mvMeshLevels';
import { intakeInner, intakeReach, meshGeometry, meshWarnings, MESH_CLEAR, meshPlan, meshRoom, meshWayList, MESH_FOOT, MESH_SPACING, type MeshGeom, type MeshIntakeAt, type MeshPlan, type MeshRmuAt } from './mvMeshGeom';
import { lvSupplied, type Board, type GridSource, type MvLoop, type Project, type Rmu } from '../types';
import { gridLabel, rmuRecord, rmuSource, rmuWays, txRatio } from '../calc/hvSupply';
import { mvSourcesOf } from '../calc/mvSources';
import { DM_TYPES } from '../calc/dmSubstation';
import { txName, txTag } from '../model/transformers';
import { recordedText } from '../model/existing';
import { textWidth } from './panelLabels';
import { usableAlternate } from '../calc/mvAlternate';
import { PS_FOOT, PS_SPACING, psGeometry, psHead, psRoom, psRooms, psSwitches, type PsGeom } from './mvPrimaryGeom';
import { supplyMode } from './supplyPoint';
import { MV_SWB_DY, SWB_LEFT_OFFSET, mvBusFaults, mvSourcesForGrid, mvSwitchboardGeom, mvSwitchboardSheetKey, type MvSwitchboardGeom } from './mvSwitchboardLayout';

/** The 11 kV side of the system SLD once a main board names its RMU or substation (proposal 2026-11-18, part 1):
 * one ring per grid source through its RMUs, each RMU drawn with its ring switches and tee-offs, and a dash-dot
 * frame round each substation's RMUs and transformers. Without RMU or substation names the SLD keeps its one
 * 11 kV line. The plan comes from the whole project, so a sheet that draws only some main boards still shows each
 * RMU's other tee-offs, and the ring's ends, as stubs to what is drawn elsewhere. */

/** The ring line, and how much lower every main board's supply rows (transformer, meter cabinet) sit than without it. */
export const RING_Y = 64;
export const MV_DY = 108;
/** Rows of an RMU and of the substation frame (drawing units, from the top of the SLD). */
export const MV_ROWS = { frameTop: 8, title: 24, subtitle: 38, boxTop: 72, name: 89, config: 101, ringSw: 78, bus: 116, teeSw: 120, boxBottom: 160, stub: 167, jog: 174, txTop: 78 + MV_DY } as const;
/** Switch slot height at switch scale (24 units). */
export const MV_SLOT = 24;
/** RMU way pitch, and the box margin past its outer ways; the normally open switch's N/O stands NOP_GAP from it. */
const WAY = 32, BOX_PAD = 16, NOP_GAP = 10;
/** Gaps kept between neighbouring substation frames (or RMUs outside a frame), and between RMUs in one frame. */
const GAP_OUT = 20, GAP_IN = 14;
/** Room between a frame and what it holds. */
const FRAME_PAD = 12;
/** Text sizes on the SLD: `b` 12 px bold, `m` 11 px, small notes 9 px. */
const B = 12, M = 11, S = 9;

/** A main board on an LV source (a meter cabinet, a generator, solar…): its own source, off the 11 kV side. */
export const authoritySupplied = lvSupplied;
/** A main board hanging from the 11 kV side: every main board but one on an LV source, or with its supply
 * not set (no transformer, no RMU, no supply: nothing to hang from the 11 kV line). */
export const onMvSide = (b: Board) => !b.upstreamId && !authoritySupplied(b) && supplyMode(b) !== 'unset';
/** A main board drawn after the 11 kV side with a supply point of its own: an LV supply, or one not set. */
export const offMvSide = (b: Board) => !b.upstreamId && !onMvSide(b);
const clean = (s?: string) => s?.trim() || undefined;

/** RMU records that no main board on the 11 kV side names: they feed no transformer yet (start at the 11 kV side),
 * and are drawn with their tee-offs spare. In record order, one per name. */
export function spareRmus(project: Project): Rmu[] {
  const named = new Set(project.boards.filter(onMvSide).map((b) => clean(b.rmu)));
  const seen = new Set<string>();
  return (project.rmus ?? []).filter((r) => { const n = r.name.trim(); if (!n || named.has(n) || seen.has(n)) return false; seen.add(n); return true; });
}

/** The ring arrangement is drawn once a main board on the 11 kV side names its RMU or its substation, or an RMU
 * record feeds nothing yet. */
export const mvRingOn = (project: Project) => project.boards.some((b) => onMvSide(b) && (!!clean(b.rmu) || !!clean(b.substation))) || spareRmus(project).length > 0;

/** The project has an MV side of its own to draw: the ring arrangement, or an MV switchboard over the transformers.
 * Without it the LV tab draws the source and transformers as one drawing, and there is no Entire network tab. */
export const hasMvSide = (project: Project) => mvRingOn(project)
  || (mvSourcesForGrid(project, project.gridSources?.[0]).length > 0 && project.boards.some((b) => onMvSide(b) && !!b.sourceKva));

/** There is something for the MV tab to draw: a main board on the MV side, or an RMU that feeds nothing yet. */
export const mvDrawable = (project: Project) => project.boards.some(onMvSide) || spareRmus(project).length > 0;

/** The tag over a transformer on the LV tab, naming what feeds it: "From RMU-1 · SS-1", "From SS-1", "From MV ring". */
export function mvFeedText(project: Project, b: Board): string {
  const at = [clean(b.rmu), clean(b.substation)].filter(Boolean).join(' · ');
  return `From ${at || (mvRingOn(project) ? 'MV ring' : 'MV switchboard')}`;
}

/** The LV tab's tags: transformers standing next to each other on one RMU share one, the rest have their own. `roots` left to right. */
export function mvFeedGroups<T extends { board: Board }>(project: Project, roots: T[]): { text: string; roots: T[] }[] {
  const out: { text: string; roots: T[]; rmu?: string }[] = [];
  let last: (typeof out)[number] | undefined;
  for (const r of roots) {
    if (!onMvSide(r.board)) { last = undefined; continue; }
    const text = mvFeedText(project, r.board), rmu = clean(r.board.rmu);
    if (last && rmu && last.rmu === rmu && last.text === text) last.roots.push(r);
    else out.push(last = { text, roots: [r], rmu });
  }
  return out.map(({ text, roots: rs }) => ({ text, roots: rs }));
}

/** The drawing of `drawn` (a part of `whole`) holds the ring: a board on the 11 kV side, or, where every main board
 * is drawn, RMU records that feed nothing yet (a project whose only boards are off the 11 kV side). */
export const drawsRing = (drawn: Project, whole: Project) => mvRingOn(whole)
  && (drawn.boards.some(onMvSide) || (spareRmus(whole).length > 0 && whole.boards.filter((b) => !b.upstreamId).every((b) => drawn.boards.some((d) => d.id === b.id))));

export interface RmuItem {
  kind: 'rmu';
  name: string;
  /** Configuration as recorded (upper case), e.g. "RRTT"; undefined when not entered. */
  config?: string;
  /** Tee-offs left to right: the main board each one feeds (its transformer), or undefined for a spare. */
  tees: (string | undefined)[];
  /** Ring switches: 1 (RT, the ring ends at it), 2, or more (a third and later are drawn as spare ring ways). */
  ringWays: number;
  tOff?: 'fuse' | 'vcb';
  fuseA?: number;
  substation?: string;
  /** The ring switch kept open (R1 where the ring comes in, R2 where it goes on); only on a unit with two ring switches. */
  normallyOpen?: 'R1' | 'R2';
}
/** A transformer with no RMU entered: teed straight off the ring, as before. */
export interface TapItem { kind: 'tap'; boardId: string; substation?: string }
export type RingItem = RmuItem | TapItem;
export interface Ring { source?: GridSource; loop?: MvLoop; items: RingItem[]; /** The RMUs of the MV mesh (mvMeshGeom), not a ring. */ mesh?: true }
export interface MvPlan {
  rings: Ring[];
  /** Main boards left to right: by ring, then substation, then RMU (inside a group in project order); main boards on
   * an LV supply or with no supply set last, so the 11 kV side never runs over them. */
  order: string[];
  /** Rings (indices in `rings`) drawn together: radial feeders that RMUs change over between. */
  groups?: number[][];
}

/** Where a substation stands in ring order: the place of its record (MV side → Substations keeps the
 * records in the order it lists them), or after every recorded one when it has none. */
export function ssRank(project: Project): (name: string) => number {
  const recs = (project.substations ?? []).map((s) => s.name.trim().toLowerCase());
  return (name) => { const i = recs.indexOf(name.trim().toLowerCase()); return i < 0 ? recs.length : i; };
}

/** The rings, their RMUs and the main boards' order, from the whole project. A substation sits on the ring of its
 * first RMU; an RMU in the substation of its first transformer (else the one its record names); a transformer with no
 * RMU on the first ring. On a ring the substations follow their records' order; RMUs and transformers in no
 * substation keep their places. */
export function mvPlan(project: Project): MvPlan {
  const mains = project.boards.filter(onMvSide);
  const sources = project.gridSources ?? [];
  const loops = project.mvLoops ?? [];
  const loopById = new Map(loops.map((l) => [l.id, l]));
  // Ring slots: each grid source's default ring (0..sources.length-1, or 0 when none), followed by named MV loops
  // in project.mvLoops order. Without loopId on any RMU this matches the single-ring-per-source indexing exactly.
  const baseRings = Math.max(1, sources.length);
  const loopSlot = new Map(loops.map((l, i) => [l.id, baseRings + i]));
  // After them, the RMUs on the links of the MV mesh.
  const onMesh = meshRmuNames(project), meshSlot = baseRings + loops.length;
  const ringOfRmu = (name: string) => {
    if (onMesh.has(name)) return meshSlot;
    const rec = rmuRecord(project, name);
    if (rec?.loopId && loopSlot.has(rec.loopId)) return loopSlot.get(rec.loopId)!;
    const s = rmuSource(project, name);
    return s ? Math.max(0, sources.indexOf(s)) : 0;
  };
  const slotMeta = (i: number): { source?: GridSource; loop?: MvLoop; mesh?: true } => {
    if (i === meshSlot && onMesh.size) return { mesh: true };
    if (i < baseRings) return { source: sources[i] };
    const loop = loops[i - baseRings];
    const source = (loop?.sourceId && sources.find((g) => g.id === loop.sourceId)) || sources[0];
    return { source, ...(loop ? { loop } : {}) };
  };
  const rmuSs = new Map<string, string | undefined>();
  for (const b of mains) { const r = clean(b.rmu); if (r && !rmuSs.has(r)) rmuSs.set(r, clean(b.substation) ?? clean(rmuRecord(project, r)?.substation)); }
  const ssRing = new Map<string, number>();
  for (const [r, ss] of rmuSs) if (ss && !ssRing.has(ss) && !onMesh.has(r)) ssRing.set(ss, ringOfRmu(r));
  interface Group { ss?: string; items: RingItem[] }
  const rings: { groups: Group[]; byKey: Map<string, Group> }[] = [];
  const rmus = new Map<string, RmuItem>();
  for (const b of mains) {
    const r = clean(b.rmu);
    const known = r ? rmus.get(r) : undefined;
    if (known) { known.tees.push(b.id); continue; }
    const ss = r ? rmuSs.get(r) : clean(b.substation);
    const ri = r ? ringOfRmu(r) : (ss !== undefined ? ssRing.get(ss) : undefined) ?? 0;
    const ring = (rings[ri] ??= { groups: [], byKey: new Map() });
    const key = ss !== undefined ? `ss:${ss}` : r ? `rmu:${r}` : `tx:${b.id}`;
    let g = ring.byKey.get(key);
    if (!g) { g = { ss, items: [] }; ring.byKey.set(key, g); ring.groups.push(g); }
    if (r) {
      const rec = rmuRecord(project, r);
      const config = rec?.config?.trim().toUpperCase() || undefined;
      const ringWays = config ? Math.max(1, rmuWays(config).ring) : 2;
      const item: RmuItem = { kind: 'rmu', name: r, config, tees: [b.id], ringWays, tOff: rec?.tOff, fuseA: rec?.fuseA, substation: ss, ...(ringWays >= 2 && rec?.normallyOpen && !usableAlternate(project, r) ? { normallyOpen: rec.normallyOpen } : {}) };
      rmus.set(r, item);
      g.items.push(item);
    } else g.items.push({ kind: 'tap', boardId: b.id, substation: ss });
  }
  // RMU records that feed nothing yet: drawn with every tee-off spare, on the ring of their loop or grid source,
  // in their substation's group there, after the RMUs that feed transformers.
  for (const rec of [...spareRmus(project)].sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true }))) {
    const name = rec.name.trim(), ss = clean(rec.substation);
    const ri = ringOfRmu(name);
    const ring = (rings[ri] ??= { groups: [], byKey: new Map() });
    const key = ss !== undefined ? `ss:${ss}` : `rmu:${name}`;
    let g = ring.byKey.get(key);
    if (!g) { g = { ss, items: [] }; ring.byKey.set(key, g); ring.groups.push(g); }
    const config = rec.config?.trim().toUpperCase() || undefined;
    const ringWays = config ? Math.max(1, rmuWays(config).ring) : 2;
    const item: RmuItem = { kind: 'rmu', name, config, tees: [], ringWays, tOff: rec.tOff, fuseA: rec.fuseA, substation: ss, ...(ringWays >= 2 && rec.normallyOpen && !usableAlternate(project, name) ? { normallyOpen: rec.normallyOpen } : {}) };
    rmus.set(name, item);
    g.items.push(item);
  }
  // Every tee-off of the configuration is drawn: the ones with no transformer are spares (2 with no configuration, on a
  // unit that feeds nothing yet).
  for (const it of rmus.values()) { const n = it.config ? rmuWays(it.config).tOff : it.tees.length ? 0 : 2; while (it.tees.length < n) it.tees.push(undefined); }
  // The substations in their records' order, in the places substations take on the ring.
  const rank = ssRank(project);
  for (const r of rings) {
    if (!r) continue;
    const slots = r.groups.flatMap((g, i) => (g.ss !== undefined ? [i] : []));
    const sorted = slots.map((i) => r.groups[i]).sort((a, b) => rank(a.ss!) - rank(b.ss!));
    slots.forEach((i, k) => { r.groups[i] = sorted[k]; });
  }
  const out: Ring[] = [];
  rings.forEach((r, i) => {
    if (!r) return;
    const meta = slotMeta(i);
    if (meta.loop && !loopById.has(meta.loop.id)) return;
    out.push({ ...meta, items: r.groups.flatMap((g) => g.items) });
  });
  const boardsOf = (it: RingItem) => (it.kind === 'tap' ? [it.boardId] : it.tees.filter((t): t is string => !!t));
  // Feeders with a changeover between them stand in one row, their substations in order. A feeder behind an MV
  // switchboard keeps its own drawing (the switchboard stands over one ring only).
  const linked: Set<number>[] = [];
  for (const r of project.rmus ?? []) {
    const a = usableAlternate(project, r.name);
    const pair = a ? [a.normal.id, a.alt.id].map((id) => out.findIndex((o) => o.loop?.id === id)) : [];
    if (pair.length !== 2 || pair.some((i) => i < 0 || mvSourcesForGrid(project, out[i].source).length > 0)) continue;
    const hit = linked.filter((s) => pair.some((i) => s.has(i)));
    const merged = new Set([...pair, ...hit.flatMap((s) => [...s])]);
    hit.forEach((s) => linked.splice(linked.indexOf(s), 1));
    linked.push(merged);
  }
  const groups = linked.map((s) => [...s].sort((a, b) => a - b)).sort((a, b) => a[0] - b[0]);
  const boardAt = new Map(project.boards.map((b, i) => [b.id, i]));
  const at = (it: RingItem) => Math.min(...boardsOf(it).map((b) => boardAt.get(b)!));
  const itemRank = (it: RingItem) => (it.substation === undefined ? (project.substations?.length ?? 0) : rank(it.substation));
  const ringOrder = out.flatMap((r, i) => {
    const g = groups.find((x) => x.includes(i));
    if (!g) return r.items;
    return g[0] === i ? g.flatMap((k) => out[k].items).sort((a, b) => itemRank(a) - itemRank(b) || at(a) - at(b)) : [];
  });
  const order = [...ringOrder.flatMap(boardsOf), ...project.boards.filter(offMvSide).map((b) => b.id)];
  return { rings: out, order, ...(groups.length ? { groups } : {}) };
}

export type WayKind = 'ring' | 'tee' | 'ring-spare';
export interface WayGeom { x: number; kind: WayKind; /** A tee-off's main board. */ boardId?: string; /** A mesh RMU's cable way: a breaker, and normally open. */ breaker?: boolean; open?: boolean }
export interface RmuGeom {
  item: RmuItem;
  /** Box. */
  x1: number;
  x2: number;
  ways: WayGeom[];
  /** Where the ring enters and leaves (the same point for an RT unit). */
  inX: number;
  outX: number;
  /** Name and configuration, centred between the ring switches. */
  textX: number;
  /** Fuse rating or relay functions, right of the last tee-off. */
  note?: { x: number; lines: string[] };
  /** N/O beside the normally open ring switch, on the side away from the other ways (inside the box). */
  nop?: { x: number; anchor: 'start' | 'end'; /** Instead of N/O: the alternate feeder, named. */ text?: string };
  /** Tee-offs to a transformer drawn elsewhere. */
  stubs: { x: number; dir: -1 | 1; text: string }[];
  /** Where each drawn transformer it feeds stands (main board id → x). */
  txX: Map<string, number>;
  /** On feeders with a changeover: the height of the switch terminals the cables land on, and the interlock between
   * the two switches of an RMU with an alternate. */
  ps?: { term: number; interlock?: { x1: number; x2: number } };
  /** An RMU of the MV mesh: its cable ways are drawn from the box top, under the links of mvMeshGeom. */
  mesh?: boolean;
}
export interface TapGeom { x: number; boardId: string }
export interface FrameGeom { name: string; sub?: string; x1: number; x2: number; mesh?: boolean; /** The title written along the bottom (feeders with a changeover run across the top). */ foot?: string; /** The centre of that title. */ footX?: number }
/** One drawn stretch of a ring: from its source (or a stub from the RMU before it) to its end (or a stub to the next). */
export interface RunGeom {
  source?: GridSource;
  loop?: MvLoop;
  head: { kind: 'source'; x: number } | { kind: 'from'; x: number; text: string };
  /** None where the ring ends at an RT unit. */
  tail?: { kind: 'end' | 'to'; x: number; text: string };
  /** Ring line pieces between the head, the RMUs and taps, and the tail. */
  segs: [number, number][];
  /** Junctions on the ring line: taps, and an RT unit's ring switch where the ring runs on. */
  dots: number[];
  /** MV switchboard between the grid source and the ring, when this grid source has MV sources. */
  switchboard?: MvSwitchboardGeom;
}
export interface MvGeom {
  frameBottom: number;
  /** Vertical shift of the ring and everything below it (MV_SWB_DY when any switchboard is drawn, else 0). */
  swbDy: number;
  /** MV switchboards drawn above the ring runs. */
  switchboards: MvSwitchboardGeom[];
  runs: RunGeom[];
  rmus: RmuGeom[];
  taps: TapGeom[];
  frames: FrameGeom[];
  /** Right-hand end of everything drawn on the 11 kV side. */
  right: number;
  /** Feeders with a changeover between them, drawn together. */
  ps: PsGeom[];
  /** Names under RMUs of those feeders that are in no substation. */
  psNames: { x: number; text: string; mesh?: boolean }[];
  /** The MV mesh's links and intakes. */
  mesh?: MeshGeom;
}

export interface MvOptions {
  /** The transformer's neutral and body earth labels are drawn under it (the frame goes below them). */
  earth: boolean;
}

/** A substation frame's title: its name, then its DM-D-013 type and building from the Substation area page. */
export function substationTitle(project: Project, name: string): { name: string; sub?: string } {
  const room = project.substations?.find((s) => s.name.trim().toLowerCase() === name.toLowerCase());
  const type = room && DM_TYPES.find((t) => t.value === room.type)?.label;
  const sub = [type, room?.building?.trim()].filter(Boolean).join(' · ');
  return { name, sub: sub || undefined };
}

/** How far a transformer's text reaches right of its drop (as drawn beside it on the SLD). */
export function txLabelReach(project: Project, b: Board): number {
  const rows = [
    `${txName(project, b.id) ?? 'Transformer'}${b.existing ? ' — EXISTING' : ''}`,
    b.sourceKva ? `${b.sourceKva} kVA · ${b.sourceImpedancePct ?? '—'}% Z` : 'no source data',
    ...(b.sourceKva ? [`${b.vectorGroup ?? 'Dyn11'} · ${txRatio(project, b)}`] : []),
    ...(b.existing ? [recordedText(project, b) ?? ''] : []),
    ...(!b.existing ? [transformerNote(project, b) ?? ''] : [])
  ];
  return 24 + Math.max(...rows.map((t, i) => textWidth(t, i ? M : B, !i)));
}

const itemName = (project: Project, it: RingItem) => (it.kind === 'rmu' ? it.name : `${txName(project, it.boardId) ?? 'Transformer'} · ${it.boardId}`) + (it.substation ? ` · ${it.substation}` : '');

/** A level-0 block (a frame, or an RMU or tap outside one) or a level-1 block (an RMU or tap inside a frame), and
 * the main board whose lead moves it. Used to keep them apart (mvLeads). */
interface Block { root: string; left: number; right: number; level: 0 | 1; frame?: number; /** Stands where the block before it leaves room (an RMU feeding nothing yet), so no lead moves it. */ fixed?: boolean }

/** Vertical shift (MV_SWB_DY or 0) for the MV switchboard on this drawing. */
export function mvSwitchboardDy(drawn: Project, whole: Project, plan: MvPlan, ring: boolean): number {
  const lines = ring ? Math.max(psRoom(whole, plan), meshRoom(meshPlanOf(whole, plan))) : 0;
  if (!mvSourcesOf(whole).length) return lines;
  if (!ring) {
    return drawn.boards.some((b) => onMvSide(b) && !!b.sourceKva) && mvSourcesForGrid(whole, whole.gridSources?.[0]).length > 0 ? MV_SWB_DY : 0;
  }
  const ids = new Set(drawn.boards.filter(onMvSide).map((b) => b.id));
  const spareOnly = (it: RingItem) => it.kind === 'rmu' && it.tees.every((t) => !t);
  const allDrawn = plan.rings.every((r) => r.items.every((it) => (it.kind === 'tap' ? ids.has(it.boardId) : it.tees.every((t) => !t || ids.has(t)))));
  for (const r of plan.rings) {
    if (r.mesh || !r.items.length || !mvSourcesForGrid(whole, r.source).length) continue;
    const own = (it: RingItem) => (it.kind === 'tap' ? ids.has(it.boardId) : it.tees.some((t) => t && ids.has(t)));
    const first = r.items[0];
    const firstDrawn = own(first) || (spareOnly(first) && (allDrawn || (first.substation !== undefined && r.items.some((o) => o !== first && o.substation === first.substation && own(o)))));
    if (firstDrawn) return MV_SWB_DY + lines;
  }
  return lines;
}

/** Where everything on the 11 kV side goes, for the main boards drawn at `x` (board id → incomer x). */
export function mvGeometry(project: Project, plan: MvPlan, x: Map<string, number>, opts: MvOptions): MvGeom & { blocks: Block[] } {
  const byId = new Map(project.boards.map((b) => [b.id, b]));
  const runs: RunGeom[] = [], rmus: RmuGeom[] = [], taps: TapGeom[] = [], frames: FrameGeom[] = [], blocks: Block[] = [], switchboards: MvSwitchboardGeom[] = [];
  let right = -Infinity;
  /** Right end of everything placed on the rings before (a ring that starts with a spare RMU stands right of it). */
  let placed = -Infinity;
  /** The last board whose lead moves something already placed (the root a spare RMU at a ring's start borrows). */
  let lastRoot: string | undefined;
  // An RMU feeding nothing yet is drawn only where every transformer is (the whole network, the MV overview).
  const spareOnly = (it: RingItem) => it.kind === 'rmu' && it.tees.every((t) => !t);
  const allDrawn = plan.rings.every((r) => r.items.every((it) => (it.kind === 'tap' ? x.has(it.boardId) : it.tees.every((t) => !t || x.has(t)))));
  const txLeft = (id: string) => x.get(id)! - (opts.earth ? 70 : 24);
  const txRight = (id: string) => x.get(id)! + txLabelReach(project, byId.get(id)!);
  const grouped = new Set((plan.groups ?? []).flat());
  const ringStretches = plan.rings.map((ring, ri) => {
    const own = (it: RingItem) => (it.kind === 'tap' ? x.has(it.boardId) : it.tees.some((t) => t && x.has(t)));
    // ... and where another item of its substation is drawn on this ring (a part showing that substation).
    const drawn = (it: RingItem) => own(it) || (spareOnly(it) && (allDrawn || (it.substation !== undefined && ring.items.some((o) => o !== it && o.substation === it.substation && own(o)))));
    // Stretches of consecutive drawn items: a gap (items drawn elsewhere) breaks the ring into stubs.
    const stretches: number[][] = [];
    if (!grouped.has(ri) && !ring.mesh) ring.items.forEach((it, i) => { if (!drawn(it)) return; const last = stretches[stretches.length - 1]; if (last && last[last.length - 1] === i - 1) last.push(i); else stretches.push([i]); });
    return { ring, stretches, drawn };
  });
  const meshRows = meshPlanOf(project, plan);
  const swbDy = (ringStretches.some(({ ring, stretches }) => stretches.some((st) => st[0] === 0) && mvSourcesForGrid(project, ring.source).length > 0) ? MV_SWB_DY : 0) + Math.max(psRoom(project, plan), meshRoom(meshRows));
  let mesh: MeshGeom | undefined;
  const ps: PsGeom[] = [], psNames: MvGeom['psNames'] = [];
  // Feeders with a changeover: their items in one row, frames titled along the bottom.
  const layGroup = (group: number[]) => {
    const rank = ssRank(project);
    const none = project.substations?.length ?? 0;
    const boardAt = new Map(project.boards.map((b, i) => [b.id, i]));
    const first = (it: RingItem) => Math.min(...(it.kind === 'tap' ? [it.boardId] : it.tees.flatMap((t) => (t ? [t] : []))).map((b) => boardAt.get(b)!));
    const order = group.flatMap((ri) => ringStretches[ri].ring.items.filter(ringStretches[ri].drawn))
      .sort((a, b) => (a.substation === undefined ? none : rank(a.substation)) - (b.substation === undefined ? none : rank(b.substation)) || first(a) - first(b));
    if (!order.length) return;
    const row: { it: RingItem; g?: RmuGeom; x?: number; left: number; right: number; txs: string[]; spare?: boolean; root?: string }[] = [];
    const reach = (p: (typeof row)[number]) => Math.max(p.right, ...p.txs.map(txRight));
    // Drawn in part: the room each item's "to" and "from" stubs need beside it.
    const name = (it: RingItem) => itemName(project, it);
    const rooms = psRooms(project, plan, group, order, name);
    const clear = (p: (typeof row)[number]) => Math.max(reach(p), p.right + rooms.of(p.it).r);
    /** A part of the row in one substation (or one item outside any): its title, and its frame with the title's place
     * clear of the transformers' lines, which run down through the foot of the frame. */
    const framed = (part: typeof row) => {
      const ss = part[0].it.substation;
      const names = part.flatMap((p) => (p.it.kind === 'rmu' ? [`${p.it.name}${p.it.config ? ` ${p.it.config}` : ''}`] : [])).join(' · ');
      const lines = part.flatMap((p) => p.txs.map((t) => x.get(t)!)).sort((a, b) => a - b);
      const low = Math.min(...part.map((p) => p.left), ...part.flatMap((p) => p.txs.map(txLeft)));
      const high = Math.max(...part.map(reach));
      const t = ss === undefined ? undefined : substationTitle(project, ss);
      const foot = t ? (names ? `${t.name} · ${names}` : t.name) : names;
      const wide = Math.max(textWidth(foot, B, true), t?.sub ? textWidth(t.sub, M) : 0);
      const x1 = t ? low - FRAME_PAD : low;
      let x2 = t ? Math.max(high, x1 + wide + 2 * 9) + FRAME_PAD : high;
      const centre = t ? (x1 + x2) / 2 : (part[0].left + part[0].right) / 2;
      const free = (at: number) => lines.every((l) => l < at - wide / 2 - 4 || l > at + wide / 2 + 4);
      // Centred, else the nearest place beside a line that is inside the frame, else past the last one.
      let footX = [centre, ...lines.flatMap((l) => [l - wide / 2 - 5, l + wide / 2 + 5])]
        .filter((at) => free(at) && at - wide / 2 >= x1 + 4 && at + wide / 2 <= x2 - 4)
        .sort((a, b) => Math.abs(a - centre) - Math.abs(b - centre))[0];
      if (footX === undefined) {
        footX = free(centre) ? centre : lines[lines.length - 1] + wide / 2 + 5;
        x2 = Math.max(x2, footX + wide / 2 + (t ? 9 : 0));
      }
      return { t, names, foot, footX, x1, x2, wide };
    };
    /** Left edge for the RMU feeding nothing yet that comes next: clear of what is before it by the usual gaps. */
    const spareLeft = (it: RingItem) => {
      const ss = it.substation, pad = ss !== undefined ? FRAME_PAD : 0, prev = row[row.length - 1], own = rooms.of(it).l;
      if (!prev) return Math.max(8, placed + GAP_OUT) + psHead(project, plan, group) + rooms.head + pad + own;
      if (ss !== undefined && prev.it.substation === ss) return clear(prev) + GAP_IN + own;
      let s0 = row.length - 1;
      while (prev.it.substation !== undefined && s0 > 0 && row[s0 - 1].it.substation === prev.it.substation) s0--;
      const before = framed(row.slice(s0));
      return Math.max(...row.slice(s0).map(clear), before.x2, before.footX + before.wide / 2) + GAP_OUT + pad + own;
    };
    for (const it of order) {
      if (it.kind === 'tap') {
        const tx = x.get(it.boardId)!;
        taps.push({ x: tx, boardId: it.boardId });
        row.push({ it, x: tx, left: tx - 8, right: tx + 8, txs: [it.boardId] });
        continue;
      }
      const spare = !it.tees.some((t) => t && x.has(t));
      let g = rmuGeom(project, it, x, undefined, undefined, usableAlternate(project, it.name) ? PS_SPACING.switchGap : 0);
      psSwitches(project, plan, group, g, MV_ROWS.boxTop + swbDy);
      if (spare) g = shifted(g, spareLeft(it) - g.x1);
      rmus.push(g);
      row.push({ it, g, left: g.x1, right: g.x2, txs: it.tees.filter((t): t is string => !!t && x.has(t)), ...(spare ? { spare } : {}) });
    }
    // RMUs feeding nothing yet ahead of the first transformer stand left of it, and move with its board: the group may
    // come after other rings along the boards.
    const lead = row.findIndex((p) => p.txs.length);
    if (lead > 0) {
      let e = lead + 1;
      while (row[lead].it.substation !== undefined && e < row.length && row[e].it.substation === row[lead].it.substation) e++;
      const first = row[lead], last = row[lead - 1];
      let s0 = lead - 1;
      while (last.it.substation !== undefined && s0 > 0 && row[s0 - 1].it.substation === last.it.substation) s0--;
      const ahead = framed(row.slice(s0, lead));
      const dx = first.it.substation !== undefined && first.it.substation === last.it.substation
        ? first.left - rooms.of(first.it).l - GAP_IN - clear(last)
        : Math.min(framed(row.slice(lead, e)).x1, first.left - rooms.of(first.it).l) - GAP_OUT - Math.max(clear(last), ahead.x2, ahead.footX + ahead.wide / 2);
      for (const p of row.slice(0, lead)) {
        const g = shifted(p.g!, dx);
        rmus[rmus.indexOf(p.g!)] = g;
        Object.assign(p, { g, left: g.x1, right: g.x2, spare: false });
      }
    }
    const build = psGeometry({ project, plan, group, items: row, dy: swbDy, name }, Math.min(...row.map((p) => p.g?.x1 ?? p.left), ...row.flatMap((p) => p.txs.map(txLeft))) - FRAME_PAD);
    ps.push(build.ps);
    // An RMU feeding nothing yet moves with the main board before it in the row (else the one after it).
    row.forEach((p, k) => {
      p.root = p.txs[0] ?? row.slice(0, k).reverse().find((q) => q.txs.length)?.txs[0] ?? row.slice(k).find((q) => q.txs.length)?.txs[0] ?? lastRoot ?? plan.order.find((id) => x.has(id)) ?? '';
    });
    const outer: { root: string; left: number; right: number }[] = [];
    for (const p of row) if (p.g) { p.left = p.g.x1; p.right = p.g.x2; }
    // An item after an RMU feeding nothing yet starts at its transformers' left edges if they stand left of its box.
    row.forEach((p, k) => { if (row[k - 1]?.spare && !p.spare) p.left = Math.min(p.left, ...p.txs.map(txLeft)); });
    for (let k = 0; k < row.length;) {
      const ss = row[k].it.substation;
      let e = k + 1;
      while (ss !== undefined && e < row.length && row[e].it.substation === ss) e++;
      const part = row.slice(k, e);
      const root = part[0].root!;
      const fixed = part[0].spare ? { fixed: true } : {};
      const { t, names, foot, footX, x1, x2, wide } = framed(part);
      // What the part's stubs need beside its items.
      const low = Math.min(...part.map((p) => p.left - rooms.of(p.it).l)), high = Math.max(...part.map((p) => p.right + rooms.of(p.it).r));
      if (!t) {
        if (names) psNames.push({ x: footX, text: names });
        outer.push({ root, left: Math.min(part[0].left, x1, footX - wide / 2, low), right: Math.max(x2, footX + wide / 2, high) });
        blocks.push({ ...outer[outer.length - 1], level: 0, ...fixed });
      } else {
        frames.push({ name: t.name, sub: t.sub, foot, footX, x1, x2 });
        const left = Math.min(part[0].spare ? x1 : Math.min(x1, part[0].left), low), outerRight = Math.max(x2, high);
        blocks.push({ root, left, right: outerRight, level: 0, ...fixed });
        part.forEach((p) => blocks.push({ root: p.root!, left: p.left - rooms.of(p.it).l, right: p.right + rooms.of(p.it).r, level: 1, frame: frames.length - 1, ...(p.spare ? { fixed: true } : {}) }));
        outer.push({ root, left, right: outerRight });
      }
      k = e;
    }
    const runRight = Math.max(build.right + 4, outer[outer.length - 1].right);
    const level0 = blocks.filter((b) => b.level === 0 && outer.some((o) => o.left === b.left && o.right === b.right));
    level0[0].left = Math.min(level0[0].left, build.headLeft);
    level0[level0.length - 1].right = Math.max(level0[level0.length - 1].right, runRight);
    right = Math.max(right, runRight);
    placed = Math.max(placed, right);
    lastRoot = [...row].reverse().find((q) => q.txs.length)?.root ?? lastRoot;
  };
  // The MV mesh: its RMUs over their transformers, the intakes in the row, the links above.
  const layMesh = (ri: number) => {
    const ring = plan.rings[ri];
    const order = ring.items.filter(ringStretches[ri].drawn) as RmuItem[];
    if (!meshRows || !order.length) return;
    const names = new Set(order.map((it) => it.name));
    const nodes = meshRows.net.nodes;
    // The intakes that stand in the row: all, or those linked to what is drawn.
    const used = meshRows.row.filter((i) => (nodes[i].rmu ? names.has(nodes[i].rmu!) : meshRows.net.links.some((l) => (l.a === i && names.has(nodes[l.b].rmu ?? '')) || (l.b === i && names.has(nodes[l.a].rmu ?? '')))));
    const placedRmus: MeshRmuAt[] = [], intakes: MeshIntakeAt[] = [];
    const parts: { left: number; right: number; txs: string[]; root?: string; spare: boolean; g?: RmuGeom }[] = [];
    // The frame (or the name under it) of the RMUs `part`: one substation, or one RMU in none.
    const warnings = meshWarnings(project);
    const meshFrame = (part: typeof parts) => {
      const item = part[0].g!.item;
      const names_ = part.map((p) => `${p.g!.item.name}${p.g!.item.config ? ` ${p.g!.item.config}` : ''}`).join(' · ');
      const t = item.substation === undefined ? undefined : substationTitle(project, item.substation);
      const foot = t ? `${t.name} · ${names_}` : part.map((p) => [p.g!.item.name, p.g!.item.config].filter(Boolean).join(' · ')).join(' · ');
      const wide = Math.max(textWidth(foot, B, true), t?.sub ? textWidth(t.sub, M) : 0, ...part.map((p) => Math.max(0, ...(warnings.get(p.g!.item.name) ?? []).map((w) => textWidth(w, M, true)))));
      const lines = part.flatMap((p) => p.txs.map((id) => x.get(id)!));
      const low = Math.min(...part.map((p) => p.g!.x1), ...part.flatMap((p) => p.txs.map(txLeft)));
      const high = Math.max(...part.map((p) => p.g!.x2), ...part.flatMap((p) => p.txs.map(txRight)));
      const x1 = low - FRAME_PAD, lead = lines.length ? Math.min(...lines) : (x1 + high) / 2;
      // Centred under the box, else right of the lead.
      let footX = (part[0].g!.x1 + part[part.length - 1].g!.x2) / 2;
      if (lines.some((l) => l > footX - wide / 2 - 4 && l < footX + wide / 2 + 4)) footX = lead + wide / 2 + 6;
      const x2 = Math.max(high, footX + wide / 2 + 6) + FRAME_PAD;
      // What it takes up: the frame, or without one the name.
      return { t, foot, footX, x1, x2, left: t ? x1 : Math.min(part[0].g!.x1, footX - wide / 2), right: t ? x2 : Math.max(part[part.length - 1].g!.x2, footX + wide / 2) };
    };
    const sameRoom = (a: RmuItem, b: RmuItem) => a.substation !== undefined && a.substation === b.substation;
    // The right edge of the frame the last RMU placed stands in.
    const frameRight = () => {
      if (!parts.length) return -Infinity;
      let s0 = parts.length - 1;
      while (s0 > 0 && sameRoom(parts[s0 - 1].g!.item, parts[parts.length - 1].g!.item)) s0--;
      return meshFrame(parts.slice(s0)).right;
    };
    let edge: number | undefined;
    used.forEach((node, at) => {
      const name = nodes[node].rmu;
      if (!name) {
        const side = at === 0 ? -1 : at === used.length - 1 ? 1 : 0;
        const reach = intakeReach(project, node);
        if (side < 0) return intakes.push({ node, x: NaN, side });
        // From the last frame's edge, not the RMU box.
        const x0 = Math.max((edge ?? Math.max(8, placed + GAP_OUT)) + MESH_SPACING.intake + (side ? 0 : reach - MESH_SPACING.supply), frameRight() + MESH_CLEAR + intakeInner(project, node, side));
        intakes.push({ node, x: x0, side });
        edge = x0 + (side ? reach : reach - MESH_SPACING.supply);
        const last = parts[parts.length - 1];
        if (last) last.right = Math.max(last.right, edge);
        return;
      }
      const it = order.find((o) => o.name === name)!;
      const spare = !it.tees.some((t) => t && x.has(t));
      const g = meshRmuGeom(project, meshRows, it, x, spare ? (edge ?? Math.max(8, placed + GAP_OUT)) + MESH_SPACING.intake : undefined);
      rmus.push(g);
      placedRmus.push({ name, ways: g.ways.filter((w) => w.kind === 'ring').map((w) => w.x) });
      edge = g.x2 + MESH_SPACING.beside;
      const left = g.x1 - MESH_SPACING.beside;
      parts.push({ left, right: edge, txs: it.tees.filter((t): t is string => !!t && x.has(t)), spare, g });
    });
    if (!parts.length) return;
    const lead = intakes.find((i) => Number.isNaN(i.x));
    if (lead) {
      let e = 1;
      while (e < parts.length && sameRoom(parts[0].g!.item, parts[e].g!.item)) e++;
      lead.x = Math.min(parts[0].g!.x1 - MESH_SPACING.intake, meshFrame(parts.slice(0, e)).left - MESH_CLEAR - intakeInner(project, lead.node, -1));
      parts[0].left = lead.x - intakeReach(project, lead.node);
    }
    parts.forEach((p, k) => { p.root = p.txs[0] ?? parts.slice(0, k).reverse().find((q) => q.txs.length)?.txs[0] ?? parts.slice(k).find((q) => q.txs.length)?.txs[0] ?? lastRoot ?? plan.order.find((id) => x.has(id)) ?? ''; });
    mesh = meshGeometry(project, meshRows, placedRmus, intakes.filter((i) => Number.isFinite(i.x)), swbDy);
    // Frames, or the names under RMUs in no substation: beside the transformer's lead, not across it.
    for (let k = 0; k < parts.length;) {
      const item = parts[k].g!.item;
      let e = k + 1;
      while (item.substation !== undefined && e < parts.length && parts[e].g!.item.substation === item.substation) e++;
      const part = parts.slice(k, e);
      const { t, foot, footX, x1 } = meshFrame(part);
      const { x2 } = meshFrame(part);
      if (t) frames.push({ name: t.name, sub: t.sub, foot, footX, x1, x2, mesh: true });
      else psNames.push({ x: footX, text: foot, mesh: true });
      const left = Math.min(part[0].left, x1), rightEnd = Math.max(part[part.length - 1].right, x2);
      const fixed = part[0].spare ? { fixed: true } : {};
      blocks.push({ root: part[0].root!, left, right: rightEnd, level: 0, ...fixed });
      if (t) part.forEach((p) => blocks.push({ root: p.root!, left: p.left, right: p.right, level: 1, frame: frames.length - 1, ...(p.spare ? { fixed: true } : {}) }));
      right = Math.max(right, rightEnd);
      k = e;
    }
    placed = Math.max(placed, right);
    lastRoot = [...parts].reverse().find((q) => q.txs.length)?.root ?? lastRoot;
  };
  // The rings and groups are laid out in the order their boards stand (`MvPlan.order`): an RMU feeding nothing yet is
  // placed after what is laid out before it.
  for (const [ri, { ring, stretches }] of ringStretches.entries()) {
    const group = plan.groups?.find((g) => g[0] === ri);
    if (group) layGroup(group);
    if (ring.mesh) layMesh(ri);
    const hasRingSwb = mvSourcesForGrid(project, ring.source).length > 0;
    for (const st of stretches) {
      const mark = blocks.length;
      // Each item: its geometry, extent and the board whose lead moves it (an RMU feeding nothing yet has none: it
      // stands right of the item before it, and takes the root of a neighbour for its place in the order).
      interface Placed { it: RingItem; root?: string; left: number; right: number; inX: number; outX: number; dot?: number; txs: string[]; spare?: boolean }
      const items: Placed[] = [];
      const reach = (p: Placed) => Math.max(p.right, ...p.txs.map(txRight));
      const frameOf = (ss: string, part: Placed[]) => {
        const t = substationTitle(project, ss);
        const txs = part.flatMap((p) => p.txs);
        const x1 = Math.min(...part.map((p) => p.left), ...txs.map(txLeft)) - FRAME_PAD;
        const x2 = Math.max(...part.map((p) => p.right), ...txs.map(txRight), x1 + Math.max(textWidth(t.name, B, true), t.sub ? textWidth(t.sub, M) : 0) + 2 * 9) + FRAME_PAD;
        return { t, x1, x2 };
      };
      /** Left edge for the RMU feeding nothing yet that comes after `items`: clear of what is before it by the usual gaps. */
      const spareLeft = (it: RmuItem, first: number) => {
        const k = items.length, prev = items[k - 1], pad = it.substation !== undefined ? FRAME_PAD : 0;
        if (!prev) return Math.max(8, placed + GAP_OUT) + pad + (first === 0 ? (hasRingSwb ? SWB_LEFT_OFFSET : 13 + Math.max(31, sourceLabelWidth(ring.source) - 3)) : 4 + textWidth(`from ${itemName(project, ring.items[first - 1])}`, M) + 20);
        if (it.substation !== undefined && prev.it.substation === it.substation) return reach(prev) + GAP_IN;
        let right = reach(prev);
        if (prev.it.substation !== undefined) {
          let s0 = k - 1;
          while (s0 > 0 && items[s0 - 1].it.substation === prev.it.substation) s0--;
          right = frameOf(prev.it.substation, items.slice(s0)).x2;
        }
        return right + GAP_OUT + pad;
      };
      for (const i of st) {
        const it = ring.items[i];
        if (it.kind === 'tap') {
          const tx = x.get(it.boardId)!;
          taps.push({ x: tx, boardId: it.boardId });
          items.push({ it, root: it.boardId, left: tx - 8, right: tx + 8, inX: tx, outX: tx, dot: tx, txs: [it.boardId] });
          continue;
        }
        const spare = !it.tees.some((t) => t && x.has(t));
        const g = rmuGeom(project, it, x, spare ? spareLeft(it, st[0]) : undefined, usableAlternate(project, it.name)?.alt.name);
        rmus.push(g);
        const txs = it.tees.filter((t): t is string => !!t && x.has(t));
        const stubRight = Math.max(-Infinity, ...g.stubs.filter((s) => s.dir > 0).map((s) => s.x + 46 + textWidth(s.text, M)));
        const stubLeft = Math.min(Infinity, ...g.stubs.filter((s) => s.dir < 0).map((s) => s.x - 46 - textWidth(s.text, M)));
        items.push({ it, root: txs[0], left: Math.min(g.x1, stubLeft), right: Math.max(g.x2, stubRight), inX: g.inX, outX: g.outX, dot: g.inX === g.outX ? g.inX : undefined, txs, ...(spare ? { spare } : {}) });
      }
      // An RMU feeding nothing yet moves with the main board before it in the ring (else the one after it).
      items.forEach((p, k) => {
        if (p.root !== undefined) return;
        const before = items.slice(0, k).reverse().find((q) => q.root !== undefined)?.root;
        p.root = before ?? lastRoot ?? items.slice(k).find((q) => q.root !== undefined)?.root ?? plan.order.find((id) => x.has(id)) ?? '';
      });
      lastRoot = [...items].reverse().find((q) => q.txs.length)?.root ?? lastRoot;
      // An item after an RMU feeding nothing yet starts at its transformers' left edges if they stand left of its box.
      const leftOf = (k: number) => (items[k - 1]?.spare && !items[k].spare && items[k].txs.length ? Math.min(items[k].left, ...items[k].txs.map(txLeft)) : items[k].left);
      // Frames: consecutive items of one substation.
      const outer: { root: string; left: number; right: number }[] = [];
      for (let k = 0; k < items.length;) {
        const ss = items[k].it.substation;
        let e = k + 1;
        while (ss !== undefined && e < items.length && items[e].it.substation === ss) e++;
        const part = items.slice(k, e);
        const root = part[0].root!;
        if (ss === undefined) {
          blocks.push({ root, left: leftOf(k), right: part[0].right, level: 0, ...(part[0].spare ? { fixed: true } : {}) });
          outer.push({ root, left: leftOf(k), right: part[0].right });
        } else {
          const { t, x1, x2 } = frameOf(ss, part);
          frames.push({ name: t.name, sub: t.sub, x1, x2 });
          blocks.push({ root, left: x1, right: x2, level: 0, ...(part[0].spare ? { fixed: true } : {}) });
          part.forEach((p, j) => blocks.push({ root: p.root!, left: leftOf(k + j), right: p.right, level: 1, frame: frames.length - 1, ...(p.spare ? { fixed: true } : {}) }));
          outer.push({ root, left: x1, right: x2 });
        }
        k = e;
      }
      // The head: the grid source (or MV switchboard when the grid source has MV sources), or a stub from the item before this stretch.
      const L = outer[0].left, R = outer[outer.length - 1].right;
      const first = st[0], last = st[st.length - 1];
      let head: RunGeom['head'], headLeft: number, start: number, swb: MvSwitchboardGeom | undefined;
      if (first === 0 && hasRingSwb) {
        swb = mvSwitchboardGeom(project, ring.source, L - 24, RING_Y + swbDy, sourceLabels(ring.source), mvBusFaults(project, ring.source));
        if (swb) {
          switchboards.push(swb);
          head = { kind: 'source', x: swb.ringFeedX };
          headLeft = swb.x1;
          start = swb.ringFeedX;
        } else {
          const sx = L - Math.max(31, sourceLabelWidth(ring.source, ring.loop, project) - 3);
          head = { kind: 'source', x: sx };
          headLeft = sx - 13;
          start = sx + 11;
        }
      } else if (first === 0) {
        const sx = L - Math.max(31, sourceLabelWidth(ring.source, ring.loop, project) - 3);
        head = { kind: 'source', x: sx };
        headLeft = sx - 13;
        start = sx + 11;
      } else {
        const text = `from ${itemName(project, ring.items[first - 1])}`;
        start = L - textWidth(text, M) - 20;
        head = { kind: 'from', x: start, text };
        headLeft = start - 4;
      }
      const atEnd = last === ring.items.length - 1;
      const lastItem = ring.items[last];
      // The ring stops at an RT unit at its end; otherwise it runs on, or to the item drawn elsewhere.
      const stops = atEnd && lastItem.kind === 'rmu' && lastItem.ringWays < 2;
      const tailText = atEnd ? (ring.loop?.networkType === 'radial' ? 'end of feeder' : 'ring continues') : `to ${itemName(project, ring.items[last + 1])}`;
      const end = stops ? R : R + Math.max(24, textWidth(tailText, M) + 10);
      const tail: RunGeom['tail'] = stops ? undefined : { kind: atEnd ? 'end' : 'to', x: end, text: tailText };
      const runRight = Math.max(end + 4, swb ? swb.right + 4 : -Infinity);
      // The head and tail widen the first and last level-0 blocks of the stretch.
      const level0 = blocks.slice(mark).filter((b) => b.level === 0);
      level0[0].left = headLeft;
      level0[level0.length - 1].right = runRight;
      const segs: [number, number][] = [];
      let from = start;
      for (const p of items) { segs.push([from, p.inX]); from = p.outX; }
      if (tail) segs.push([from, end]);
      // Junctions: taps, and an RT unit's ring switch where the ring runs on past it.
      const dots = items.filter((p, k) => p.dot !== undefined && (p.it.kind === 'tap' || k < items.length - 1 || !!tail)).map((p) => p.dot!);
      runs.push({ source: ring.source, ...(ring.loop ? { loop: ring.loop } : {}), head, tail, segs: segs.filter(([a, b]) => b - a > 0.5), dots, ...(swb ? { switchboard: swb } : {}) });
      right = Math.max(right, runRight);
      placed = Math.max(placed, right, ...items.map(reach));
    }
  }
  const foot = Math.max(ps.length ? PS_FOOT : 0, mesh ? MESH_FOOT : 0);
  return { frameBottom: MV_DY + swbDy + (opts.earth ? 156 : 138) + foot, swbDy, switchboards, runs, rmus, taps, frames, right, ps, psNames, ...(mesh ? { mesh } : {}), blocks };
}

/** The mesh's row and levels, for the RMUs as the plan orders them. */
export const meshPlanOf = (project: Project, plan: MvPlan): MeshPlan | undefined => {
  const ring = plan.rings.find((r) => r.mesh);
  return ring && meshPlan(project, ring.items.flatMap((it) => (it.kind === 'rmu' ? [it.name] : [])));
};

/** One RMU of the mesh: its cable ways above the busbar (a breaker each; a load-break switch on an R way), centred over
 * its transformer, and its tee-offs below as on a ring. */
function meshRmuGeom(project: Project, plan: MeshPlan, it: RmuItem, x: Map<string, number>, anchor?: number): RmuGeom {
  const rec = rmuRecord(project, it.name);
  const list = meshWayList(plan, it.name, meshWays(rec).cable);
  const switches = meshWays(rec).config.split('').filter((c) => c === 'R').length;
  const drawn = it.tees.flatMap((t) => (t && x.has(t) ? [x.get(t)!] : []));
  const half = Math.max(MESH_SPACING.halfBox, ((list.length - 1) * MESH_SPACING.way) / 2 + MESH_SPACING.boxPad);
  const c = drawn.length ? (Math.min(...drawn) + Math.max(...drawn)) / 2 : (anchor ?? 0) + half;
  const at = (i: number) => c + MESH_SPACING.way * (i - (list.length - 1) / 2);
  const ways: WayGeom[] = [
    ...list.map((w, i): WayGeom => ({ x: at(i), kind: 'ring', breaker: i < list.length - switches, open: w.open })),
    ...it.tees.map((t, i): WayGeom => ({ x: t && x.has(t) && it.tees.length > 1 ? x.get(t)! : c + WAY * (i - (it.tees.length - 1) / 2), kind: 'tee', boardId: t }))
  ];
  const xs = ways.map((w) => w.x);
  const x1 = Math.min(c - half, ...xs.map((v) => v - BOX_PAD)), x2 = Math.max(c + half, ...xs.map((v) => v + (ways.some((w) => w.open) ? 34 : BOX_PAD)));
  const lines = it.tOff === 'vcb' ? ['50/51', '50N/51N'] : it.fuseA ? [`${it.fuseA} A`] : [];
  const tees = ways.filter((w) => w.kind === 'tee');
  const note = lines.length && tees.length ? { x: tees[tees.length - 1].x + 7, lines } : undefined;
  const stubs = tees.flatMap((w) => (w.boardId && !x.has(w.boardId) ? [{ x: w.x, dir: 1 as const, text: `to ${txName(project, w.boardId) ?? 'Transformer'} · ${w.boardId}` }] : []));
  return { item: it, x1, x2: Math.max(x2, note ? note.x + Math.max(...note.lines.map((t) => textWidth(t, S))) + 4 : x2), ways, inX: at(0), outX: at(list.length - 1), textX: c, note, stubs, mesh: true,
    txX: new Map(it.tees.flatMap((t) => (t && x.has(t) ? [[t, x.get(t)!] as const] : []))) };
}

/** Width of the grid source's labels (left-aligned 11 left of its symbol). */
function sourceLabelWidth(g?: GridSource, loop?: MvLoop, project?: Project): number {
  const rows = sourceLabels(g, loop, project);
  return Math.max(...rows.map((r) => textWidth(r.text, r.b ? B : M, r.b)));
}

/** The grid source's (or MV loop's) labels: name or operator and voltage above the ring, primary substation / cable below. */
export function sourceLabels(g?: GridSource, loop?: MvLoop, project?: Project): { text: string; b?: boolean; below?: boolean }[] {
  if (loop) {
    const kv = loop.kv && loop.kv > 0 ? loop.kv : g?.kv && g.kv > 0 ? g.kv : 11;
    const fk = loop.feedKind ?? (loop.mvSourceId ? 'mv-source' : loop.txBoardId ? 'transformer' : 'grid');
    let feed = g ? `${g.operator || g.name} · ${gridLabel(g)}` : `${kv} kV`;
    if (fk === 'mv-switchboard') feed = `${g ? g.operator || g.name : 'MV SWB'} · Bus ${loop.section ?? 'A'} · ${kv} kV`;
    else if (fk === 'mv-source') {
      const src = project?.mvSources?.find((s) => s.id === loop.mvSourceId);
      feed = src ? `${src.name} (${src.kva * (src.units ?? 1)} kVA) · ${kv} kV` : `MV source · ${kv} kV`;
    } else if (fk === 'transformer') {
      const b = project?.boards.find((x) => x.id === loop.txBoardId);
      feed = b ? `${b.id}${b.sourceKva ? ` (${b.sourceKva} kVA)` : ''} · ${kv} kV` : `Transformer · ${kv} kV`;
    }
    const spec = [loop.cable, loop.ratedA ? `${loop.ratedA} A` : undefined].filter(Boolean).join(' · ');
    return [
      { text: loop.name || loop.id, b: true },
      { text: feed },
      ...(spec ? [{ text: spec, below: true }] : [])
    ];
  }
  if (!g) return [{ text: 'MV source', b: true }, { text: '11 kV' }];
  return [
    { text: g.operator || g.name, b: true },
    { text: gridLabel(g) },
    ...(g.primarySubstation ? [{ text: g.primarySubstation, below: true }] : []),
    ...(g.feederRef ? [{ text: `feeder ${g.feederRef}`, below: true }] : [])
  ];
}

/** One RMU's ways and box: the ring switches at both ends, its tee-offs (and any third ring switch) between them. The
 * tee-off over a single drawn transformer stands right above it; over two or more the box is centred on them. The
 * name and configuration sit between the two ring switches, which move apart when the name needs more room (the
 * tee-offs start below the text, at the RMU's busbar). */
function rmuGeom(project: Project, it: RmuItem, x: Map<string, number>, anchor?: number, alternate?: string, ringGap = 0): RmuGeom {
  // A third ring switch (RRRT) stands next to the first, so the tee-offs (and their fuse or relay note) come last.
  const inner: WayKind[] = [...Array.from({ length: Math.max(0, it.ringWays - 2) }, (): WayKind => 'ring-spare'), ...it.tees.map((): WayKind => 'tee')];
  const twoRing = it.ringWays >= 2;
  const textW = Math.max(textWidth(it.name, B, true), it.config ? textWidth(it.config, M) : 0);
  // Ring switch to the first inner way (and last inner way to the second ring switch).
  const edge = twoRing ? Math.max(WAY, (Math.max(textW + 18, ringGap) - (inner.length - 1) * WAY) / 2) : WAY;
  const offs = [0, ...inner.map((_, i) => edge + i * WAY), ...(twoRing ? [2 * edge + (inner.length - 1) * WAY] : [])];
  const kinds: WayKind[] = ['ring', ...inner, ...(twoRing ? ['ring' as WayKind] : [])];
  const drawnTees = it.tees.map((t, i) => ({ t, i })).filter((d): d is { t: string; i: number } => !!d.t && x.has(d.t));
  const xs = drawnTees.map((d) => x.get(d.t)!);
  const span = offs[offs.length - 1];
  const x0 = drawnTees.length === 1 ? xs[0] - offs[1 + Math.max(0, it.ringWays - 2) + drawnTees[0].i] : drawnTees.length ? (Math.min(...xs) + Math.max(...xs)) / 2 - span / 2 : 0;
  const spares = kinds.filter((k) => k === 'ring-spare').length;
  const ways: WayGeom[] = kinds.map((kind, i) => ({ x: x0 + offs[i], kind, boardId: kind === 'tee' ? it.tees[i - 1 - spares] : undefined }));
  const r1 = ways[0].x, r2 = twoRing ? ways[ways.length - 1].x : undefined;
  const tees = ways.filter((w) => w.kind === 'tee');
  const lastInner = tees[tees.length - 1]?.x ?? ways.filter((w) => w.kind !== 'ring').pop()?.x ?? r1;
  const lines = it.tOff === 'vcb' ? ['50/51', '50N/51N'] : it.fuseA ? [`${it.fuseA} A`] : [];
  const note = lines.length ? { x: lastInner + 7, lines } : undefined;
  // An RT unit has one ring switch: its text stands right of it.
  const textX = r2 === undefined ? r1 + 9 + textW / 2 : (r1 + r2) / 2;
  let x1 = r1 - BOX_PAD;
  let x2 = ways[ways.length - 1].x + BOX_PAD;
  if (r2 === undefined) x2 = Math.max(x2, r1 + 18 + textW);
  if (note) x2 = Math.max(x2, note.x + Math.max(...note.lines.map((t) => textWidth(t, S))) + 4);
  // The normally open ring switch: N/O outside it (clear of the R1 blade), the box widened to take it in.
  let nop: RmuGeom['nop'];
  if (it.normallyOpen && r2 !== undefined) {
    const w = textWidth('N/O', B, true);
    if (it.normallyOpen === 'R1') { nop = { x: r1 - NOP_GAP, anchor: 'end' }; x1 = Math.min(x1, r1 - NOP_GAP - w - 4); }
    else { nop = { x: r2 + NOP_GAP, anchor: 'start' }; x2 = Math.max(x2, r2 + NOP_GAP + w + 4); }
  } else if (alternate && r2 !== undefined) {
    // An alternate feeder that is not drawn into this ring is named beside the second ring switch.
    const text = `alternate: ${alternate}, N/O`;
    nop = { x: r2 + NOP_GAP, anchor: 'start', text };
    x2 = Math.max(x2, r2 + NOP_GAP + textWidth(text, B, true) + 4);
  }
  // A tee-off to a transformer drawn elsewhere: a stub away from the drawn ones.
  const firstDrawn = drawnTees[0]?.i ?? 0;
  const stubs = tees.flatMap((w, i) => (w.boardId && !x.has(w.boardId)
    ? [{ x: w.x, dir: (i < firstDrawn ? -1 : 1) as -1 | 1, text: `to ${txName(project, w.boardId) ?? 'Transformer'} · ${w.boardId}` }]
    : []));
  const g: RmuGeom = { item: it, x1, x2, ways, inX: r1, outX: r2 ?? r1, textX, note, ...(nop ? { nop } : {}), stubs, txX: new Map(drawnTees.map((d) => [d.t, x.get(d.t)!])) };
  if (anchor === undefined || drawnTees.length) return g;
  // An RMU feeding nothing yet has no transformer to stand over: its box starts at `anchor`.
  return shifted(g, anchor - g.x1);
}

/** An RMU moved along by `dx`. */
function shifted(g: RmuGeom, dx: number): RmuGeom {
  return { ...g, x1: g.x1 + dx, x2: g.x2 + dx, ways: g.ways.map((w) => ({ ...w, x: w.x + dx })), inX: g.inX + dx, outX: g.outX + dx, textX: g.textX + dx,
    note: g.note && { ...g.note, x: g.note.x + dx }, ...(g.nop ? { nop: { ...g.nop, x: g.nop.x + dx } } : {}),
    ...(g.ps?.interlock ? { ps: { ...g.ps, interlock: { x1: g.ps.interlock.x1 + dx, x2: g.ps.interlock.x2 + dx } } } : {}) };
}

/** Extra room before main boards (by id) so that frames, RMUs and the ring's labels keep apart, for the main boards
 * laid out at `roots` (left to right). Room added before a board moves it and every board after it; the leftmost
 * clash is cleared first, so no room is added that a later move makes unnecessary. */
export function mvLeads(project: Project, plan: MvPlan, roots: { id: string; x: number }[], opts: MvOptions): Map<string, number> {
  const lead = new Map<string, number>();
  const at = new Map(roots.map((r, i) => [r.id, i]));
  const xs = roots.map((r) => r.x);
  const onSide = new Set(project.boards.filter(onMvSide).map((b) => b.id));
  for (let guard = 0; guard < 400; guard++) {
    const g = mvGeometry(project, plan, new Map(roots.filter((r) => onSide.has(r.id)).map((r) => [r.id, xs[at.get(r.id)!]])), opts);
    // Boards drawn after the 11 kV side (LV sources, parts fed from elsewhere) keep clear of it too.
    const others: Block[] = roots.filter((r) => !onSide.has(r.id)).map((r) => ({ root: r.id, left: xs[at.get(r.id)!] - 20, right: xs[at.get(r.id)!] + 20, level: 0 }));
    const pos = (id: string) => at.get(id) ?? -1;
    // Blocks sharing a root (an RMU feeding nothing yet borrows one) keep the ring's order.
    const outer = [...g.blocks.filter((b) => b.level === 0), ...others].map((b, i) => ({ b, i })).sort((a, b) => pos(a.b.root) - pos(b.b.root) || a.i - b.i).map((e) => e.b);
    const clashes: { root: string; need: number }[] = [];
    let prev = 8 - GAP_OUT;
    for (const b of outer) { const d = b.fixed ? 0 : prev + GAP_OUT - b.left; if (d > 0.5 && at.has(b.root)) { clashes.push({ root: b.root, need: d }); break; } prev = Math.max(prev, b.right); }
    const inner = g.blocks.filter((b) => b.level === 1);
    for (let i = 1; i < inner.length; i++) {
      const a = inner[i - 1], b = inner[i];
      const d = a.frame === b.frame && !b.fixed ? a.right + GAP_IN - b.left : 0;
      if (d > 0.5) { clashes.push({ root: b.root, need: d }); break; }
    }
    if (!clashes.length) break;
    const c = clashes.reduce((m, k) => (at.get(k.root)! < at.get(m.root)! ? k : m));
    lead.set(c.root, (lead.get(c.root) ?? 0) + c.need);
    for (let i = at.get(c.root)!; i < xs.length; i++) xs[i] += c.need;
  }
  return lead;
}

/** What a system sheet drawing these main boards prints of the MV side, without positions: its rings' ends, its RMUs
 * with their tee-offs and stubs, its substation titles and transformer numbers. The sheet's fingerprint (drawingSet
 * sheetHash, version 4) follows it, so a change elsewhere in the project that the sheet shows flags it as changed.
 * Undefined when the ring arrangement is not drawn. */
export function mvSheetKey(whole: Project, onSheet: Board[]): unknown {
  // A standby transformer is on the sheets that draw a section it feeds.
  const project = withStandbyUnits(whole), here = new Set(onSheet.map((b) => b.id));
  const drawn = [...onSheet, ...(standbysOn(whole, here) ?? []).map(standbyAsBoard)];
  if (!mvRingOn(project)) {
    const hvGrid = project.gridSources?.[0];
    if (!mvSourcesForGrid(project, hvGrid).length || !drawn.some(onMvSide)) return undefined;
    return ['swb', mvSwitchboardSheetKey(project, hvGrid)];
  }
  const plan = mvPlan(project);
  const ids = new Set(drawn.filter(onMvSide).map((b) => b.id));
  const order = plan.order.filter((id) => ids.has(id));
  // A sheet with every main board also draws the RMUs that feed nothing yet.
  const spares = spareRmus(project).length > 0 && project.boards.filter((b) => !b.upstreamId).every((b) => drawn.some((d) => d.id === b.id));
  if (!order.length && !spares) return undefined;
  const g = mvGeometry(project, plan, new Map(order.map((id, i) => [id, i * 1000])), { earth: false });
  const swbKeys = g.runs.map((r) => (r.head.kind === 'source' ? mvSwitchboardSheetKey(project, r.source) : undefined));
  const hasSwbKey = swbKeys.some((k) => k !== undefined);
  return [
    g.runs.map((r) => [r.source?.id ?? null, r.head.kind === 'from' ? r.head.text : 'source', r.tail?.text ?? null]),
    // The normally open switch only where one is entered: sheets issued before it keep their fingerprint.
    g.rmus.map((m) => [m.item.name, m.item.config ?? null, m.item.ringWays, m.item.tOff ?? null, m.item.fuseA ?? null, m.item.tees.map((t) => t ?? null), m.stubs.map((t) => t.text), ...(m.item.normallyOpen ? [m.item.normallyOpen] : [])]),
    g.frames.map((f) => [f.name, f.sub ?? null]),
    g.taps.map((t) => t.boardId),
    order.map((id) => txTag(project, id) ?? null),
    ...(hasSwbKey ? [swbKeys] : []),
    ...(g.mesh ? [[g.mesh.links.map((l) => [l.name, l.open, l.title]), g.mesh.labels.map((l) => l.text), g.mesh.supplies.map((v) => v.rows.map((r) => r.text)), [...g.mesh.warnings]]] : []),
    ...(g.ps.length ? [g.ps.map((p) => [p.supplies.map((v) => v.rows), p.labels.map((v) => v.text), p.cables.map((c) => c.d)]), g.psNames.map((v) => v.text)] : [])
  ];
}
