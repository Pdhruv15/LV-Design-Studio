import type { GridSource, MvLoop, Project } from '../types';
import { feederSupply, usableAlternate } from '../calc/mvAlternate';
import { gridLabel } from '../calc/hvSupply';
import { feederRoutes } from '../model/mvPrimary';
import { textWidth } from './panelLabels';
import { jumperPaths, type Point } from './jumpers';
import { MV_ROWS as Y, type MvPlan, type RingItem, type RmuGeom } from './mvArrangement';
import { fmtUpTo } from '../util/format';

/** The drawing of radial feeders that RMUs change over between (primary selective): the feeders' substations in one row,
 * one busbar with a breaker per feeder for one supply (separate sources for different supplies), each cable looping in
 * and out on an RMU switch terminal, and each feeder at its own height above the boxes. */

/** The spacing of this drawing (drawing units). */
export const PS_SPACING = {
  /** The lowest feeder line above the RMU box, and above the substation frame. */
  lineAboveBox: 36, lineAboveFrame: 18,
  /** Between feeder lines; twice this where the supply side is stepped, so a step stands this far from every line. */
  levelGap: 30,
  /** The in and out cables of one switch, and the height over which they slope in to its terminal, below the frame. */
  inOut: 24, slope: 10,
  /** Between the two switches of an RMU with an alternate: their cables stand `inOut` apart too. */
  switchGap: 48
} as const;
/** The room below the frames for their titles. */
export const PS_FOOT = 32;
/** The top of a substation frame of these feeders (the feeder lines run above it). */
export const psFrameTop = (): number => Y.boxTop - PS_SPACING.lineAboveBox + PS_SPACING.lineAboveFrame;
/** A cable comes down this far beside its terminal, then slopes in to it. */
const SIDE = PS_SPACING.inOut / 2;
/** A stub's length from its terminal, and a busbar's end past its outer breakers. */
const STUB = 40, BAR_END = 6;

export interface PsGeom {
  supplies: { x: number; y: number; textY: number; source?: GridSource; rows: string[] }[];
  bars: { x: number; y1: number; y2: number }[];
  breakers: { x: number; y: number }[];
  /** Plain connections from a supply to its breakers, and from them to where the cable starts. */
  links: { x1: number; x2: number; y: number }[];
  labels: { x: number; y: number; text: string }[];
  /** One cable section each, its jumpers already in the path; `feeder` picks the line style. */
  cables: { d: string; feeder: number; loopId: string }[];
  dots: Point[];
  stubs: { x: number; y: number; text: string; anchor: 'start' | 'end' }[];
}

/** How far each feeder line arrives above the ring line, in levels: a feeder that arrives from the far end passes over
 * the others. */
const farLevels = (loops: MvLoop[]): number[] => {
  const reversed = loops.flatMap((l, k) => (l.reverse ? [k] : []));
  return loops.map((l, k) => (l.reverse ? loops.length + reversed.indexOf(k) : k));
};

/** Where each feeder leaves its supply, in levels. At its own height when that keeps the feeders of one supply next to
 * each other; else (`split`) the breakers are set out supply by supply half a level up, so that no busbar runs through
 * another supply's feeder, and each cable steps to its own height past its label. */
function supplyLevels(project: Project, loops: MvLoop[]): { levels: number[]; split: boolean } {
  const far = farLevels(loops);
  const byHeight = loops.map((_, k) => k).sort((a, b) => far[a] - far[b]);
  const keys = loops.map((l) => feederSupply(project, l).key);
  const inOrder = byHeight.map((k) => keys[k]);
  if (inOrder.every((key, i) => inOrder.indexOf(key) === i || inOrder[i - 1] === key)) return { levels: far, split: false };
  const bySupply = [...byHeight].sort((a, b) => inOrder.indexOf(keys[a]) - inOrder.indexOf(keys[b]) || far[a] - far[b]);
  const heights = byHeight.map((k) => far[k]);
  return { levels: loops.map((_, k) => heights[bySupply.indexOf(k)] + 0.5), split: true };
}

const levelGap = (split: boolean): number => PS_SPACING.levelGap * (split ? 2 : 1);

/** The extra height the feeder lines of the grouped rings need above the RMUs. */
export function psRoom(project: Project, plan: MvPlan): number {
  return Math.max(0, ...(plan.groups ?? []).map((g) => {
    const loops = g.map((i) => plan.rings[i].loop!);
    const { split } = supplyLevels(project, loops);
    // The top line keeps 40 from the top of the drawing, for its label.
    return 40 - (Y.boxTop - PS_SPACING.lineAboveBox) + levelGap(split) * (Math.max(...farLevels(loops)) + (split ? 0.5 : 0));
  }));
}

export interface PsInput {
  project: Project;
  plan: MvPlan;
  /** Indices of the grouped rings in `plan.rings`. */
  group: number[];
  /** The rings' items drawn here, left to right, each with its transformer x (tap) or RMU geometry. */
  items: { it: RingItem; g?: RmuGeom; x?: number; left: number }[];
  dy: number;
  name: (it: RingItem) => string;
}

/** The supply's rows under its busbar: its name, then voltage and fault level. */
function supplyRows(name: string, g?: GridSource): string[] {
  if (!g) return [name];
  return [name, g.faultKa ? `${fmtUpTo(g.kv, 1)} kV · ${fmtUpTo(g.faultKa, 1)} kA` : gridLabel(g)];
}

/** Room the supply, its breakers and the feeders' names take left of a group's first item (for one that no board places). */
export function psHead(project: Project, plan: MvPlan, group: number[]): number {
  const loops = group.map((i) => plan.rings[i].loop!);
  const widest = Math.max(...loops.map((l, k) => {
    const s = feederSupply(project, l);
    return textWidth([l.name || l.id, ...supplyRows(s.name, plan.rings[group[k]].source)].join(' · '), 12, true);
  }));
  return widest + 12 + PS_SPACING.inOut * loops.length + 48 + 40 + 12;
}

/** Which item of a route this is: a route's items are copies of the plan's, so they are matched by what they are. */
export const psKey = (it: RingItem): string => (it.kind === 'rmu' ? `rmu:${it.name}` : `tx:${it.boardId}`);

/** A "to" or "from" stub of a group drawn in part: the feeder `k`, the drawn item it stands at (none: the lead from the
 * supply, to a first item that is not drawn), the side it goes to and its text. */
interface Stub { k: number; at?: string; side: 1 | -1; text: string }

function psStubs(loops: MvLoop[], routes: Map<string, RingItem[]>, drawn: ReadonlySet<string>, name: (it: RingItem) => string): Stub[] {
  return loops.flatMap((loop, k) => {
    const route = routes.get(loop.id) ?? [], dir = loop.reverse ? -1 : 1;
    return route.flatMap((it, i): Stub[] => {
      const here = drawn.has(psKey(it)), prev = i ? route[i - 1] : undefined;
      if (!prev) return here ? [] : [{ k, side: 1, text: `to ${name(it)}` }];
      const there = drawn.has(psKey(prev));
      if (there && !here) return [{ k, at: psKey(prev), side: dir, text: `to ${name(it)}` }];
      return here && !there ? [{ k, at: psKey(it), side: dir > 0 ? -1 : 1, text: `from ${name(prev)}` }] : [];
    });
  });
}

/** The room a stub's text takes beside its item: the line out past the box, then the text. */
const stubRoom = (s: Stub): number => textWidth(s.text, 11) + 36;

/** The room the stubs of a group drawn in part need left (`l`) and right (`r`) of each drawn item, and `head` before
 * the first one. Nothing for a group drawn in full. */
export function psRooms(project: Project, plan: MvPlan, group: number[], drawn: RingItem[], name: (it: RingItem) => string): { of: (it: RingItem) => { l: number; r: number }; head: number } {
  const loops = group.map((i) => plan.rings[i].loop!);
  const stubs = psStubs(loops, feederRoutes(project, plan), new Set(drawn.map(psKey)), name);
  const rooms = new Map<string, { l: number; r: number }>();
  for (const s of stubs) {
    if (!s.at) continue;
    const room = rooms.get(s.at) ?? { l: 0, r: 0 };
    if (s.side > 0) room.r = Math.max(room.r, stubRoom(s)); else room.l = Math.max(room.l, stubRoom(s));
    rooms.set(s.at, room);
  }
  const widest = (xs: Stub[]) => Math.max(0, ...xs.map(stubRoom));
  const leads = stubs.filter((s) => !s.at);
  return { of: (it) => rooms.get(psKey(it)) ?? { l: 0, r: 0 }, head: leads.length ? widest(leads) + widest(stubs.filter((s) => s.at)) + STUB : 0 };
}

/** Sets on a drawn RMU of a group that its lines end on terminals above the box, and with an alternate feeder the
 * interlock and N/O beside the alternate's switch, the box widened to take it in. */
export function psSwitches(project: Project, plan: MvPlan, group: number[], g: RmuGeom, term: number): void {
  const alt = usableAlternate(project, g.item.name);
  g.ps = { term };
  const ring = g.ways.filter((x) => x.kind === 'ring').map((x) => x.x);
  if (!alt || ring.length < 2) return;
  const at = (id: string) => group.findIndex((i) => plan.rings[i].loop!.id === id);
  const w = textWidth('N/O', 12, true), r1 = ring[0], r2 = ring[ring.length - 1];
  g.ps.interlock = { x1: r1, x2: r2 };
  if (at(alt.alt.id) < at(alt.normal.id)) { g.nop = { x: r1 - 10, anchor: 'end' }; g.x1 = Math.min(g.x1, r1 - 14 - w); }
  else { g.nop = { x: r2 + 10, anchor: 'start' }; g.x2 = Math.max(g.x2, r2 + 14 + w); }
}

/** The group's lines, on the switch terminals `psSwitches` set. `left` is where the first item starts. */
export function psGeometry({ project, plan, group, items, dy, name }: PsInput, left: number): { ps: PsGeom; headLeft: number; right: number } {
  const loops = group.map((i) => plan.rings[i].loop!);
  const { levels, split } = supplyLevels(project, loops);
  const level = (k: number) => Y.boxTop - PS_SPACING.lineAboveBox + dy - k * levelGap(split);
  const arrives = farLevels(loops);
  const far = (k: number) => level(arrives[k]);
  const out = (k: number) => level(levels[k]); // at the supply
  const term = Y.boxTop + dy;
  const feederName = (k: number) => loops[k].name || loops[k].id;

  const supplies = loops.map((l) => feederSupply(project, l));
  const keys = [...new Set(supplies.map((s) => s.key))];
  const own = (k: number) => keys.length > 1 && supplies.filter((s) => s.key === supplies[k].key).length === 1;
  const sourceOf = (k: number) => plan.rings[group[k]].source;
  // A feeder alone on its supply says it on the label beside its line.
  const labelText = loops.map((_, k) => (own(k) ? [feederName(k), ...supplyRows(supplies[k].name, sourceOf(k))].join(' · ') : feederName(k)));
  const labelW = Math.max(...labelText.map((t) => textWidth(t, 12, true)));
  const rows = keys.map((key) => supplyRows(supplies.find((s) => s.key === key)!.name, sourceOf(supplies.findIndex((s) => s.key === key))));
  const rowsW = Math.max(0, ...rows.filter((_, i) => supplies.filter((s) => s.key === keys[i]).length > 1).flat().map((t) => textWidth(t, 11)));
  /** Between the steps of split feeders: two jumpers side by side stay apart. */
  const STEP = PS_SPACING.inOut;
  const routes = feederRoutes(project, plan);
  // A route's items are copies of the plan's: match them by what they are.
  const at = new Map(items.map((v) => [psKey(v.it), v]));
  const stubs = psStubs(loops, routes, new Set(at.keys()), name);
  const edge = (v: PsInput['items'][number]) => v.g?.x1 ?? v.x! - 8;
  const nameW = (k: number) => textWidth(labelText[k], 12, true);
  /** How far past the start a lead to a first item that is not drawn goes: past the feeder's name, or the steps. */
  const leadEnd = (k: number) => (split ? Math.max(labelW + 8 + STEP * k + STUB, labelW + 8 + STEP * (loops.length - 1) + 12) : Math.max(STUB, 4 + nameW(k) + 8));
  // The supply stands far enough left for every stub text before the drawn items.
  const start = Math.min(
    left - Math.max(labelW + 12 + (split ? STEP * loops.length : 0), 24, rowsW - 70),
    ...stubs.map((s) => {
      if (s.at) return s.side > 0 ? Infinity : edge(at.get(s.at)!) - stubRoom(s) - (split ? labelW + 8 + STEP * loops.length : 4 + nameW(s.k) + 8);
      // Left of every drawn item (lines cross at its height there), and of this feeder's own "from" where it has one.
      const own = stubs.filter((o) => o.k === s.k && o.at && o.side < 0).map((o) => edge(at.get(o.at!)!) - stubRoom(o));
      return Math.min(...items.map(edge), ...own) - leadEnd(s.k) - textWidth(s.text, 11) - 12;
    })
  );
  /** Where a feeder's cable reaches its own height, and the way there from its breaker. */
  const from = (k: number) => (split ? start + labelW + 8 + STEP * k : start);
  const lead = (k: number): Point[] => (split ? [[start, out(k)], [from(k), out(k)], [from(k), far(k)]] : [[start, far(k)]]);
  const bus = start - 48, circle = bus - 40;

  const ps: PsGeom = { supplies: [], bars: [], breakers: [], links: [], labels: [], cables: [], dots: [], stubs: [] };
  keys.forEach((key, i) => {
    const ks = loops.map((_, k) => k).filter((k) => supplies[k].key === key);
    const ys = ks.map(out);
    const y = (Math.min(...ys) + Math.max(...ys)) / 2;
    ps.supplies.push({ x: circle, y, textY: Math.max(...ys) + 20, source: sourceOf(ks[0]), rows: ks.length > 1 ? rows[i] : [] });
    ps.links.push({ x1: circle + 12, x2: bus, y });
    if (ks.length > 1) ps.bars.push({ x: bus, y1: Math.min(...ys) - BAR_END, y2: Math.max(...ys) + BAR_END });
  });
  loops.forEach((_, k) => {
    const y = out(k);
    ps.links.push({ x1: bus, x2: bus + 14, y }, { x1: bus + 38, x2: start, y });
    ps.breakers.push({ x: bus + 26, y });
    ps.labels.push({ x: bus + 52, y: y - 5, text: labelText[k] });
  });

  // The switch terminals of each drawn RMU: two feeders on an RMU with an alternate (the lower one left), else in and out.
  const terminals = (it: RingItem, k: number): [number, number] | undefined => {
    const v = at.get(psKey(it));
    if (!v) return undefined;
    if (!v.g) return [v.x!, v.x!];
    const ring = v.g.ways.filter((w) => w.kind === 'ring').map((w) => w.x);
    const alt = it.kind === 'rmu' ? usableAlternate(project, it.name) : undefined;
    if (alt && ring.length > 1) {
      const pair = [alt.normal.id, alt.alt.id].map((id) => loops.findIndex((l) => l.id === id)).sort((a, b) => a - b);
      const x = ring[pair.indexOf(k) === 0 ? 0 : ring.length - 1];
      return [x, x];
    }
    const first = ring[0], last = ring[ring.length - 1];
    return loops[k].reverse ? [last, first] : [first, last];
  };
  const lines: Point[][] = [];
  const meta: { feeder: number; loopId: string }[] = [];
  const add = (k: number, points: Point[]) => { lines.push(points); meta.push({ feeder: k, loopId: loops[k].id }); };
  /** Where a stub from the terminal at `x` ends: past the item's box, so that its text is clear of the box's cables. */
  const stubEnd = (it: RingItem, x: number, side: number) => {
    const box = at.get(psKey(it))?.g;
    return side > 0 ? Math.max(x + STUB, box ? box.x2 + 8 : -Infinity) : Math.min(x - STUB, box ? box.x1 - 8 : Infinity);
  };
  let right = -Infinity;
  loops.forEach((loop, k) => {
    const route: RingItem[] = routes.get(loop.id) ?? [];
    if (!route.length) return;
    const y = level(k), dir = loop.reverse ? -1 : 1;
    /** From a feeder line at `y` down onto a terminal, coming from the side `side`. A tap joins on the line itself. */
    const down = (x: number, side: number, atY: number, tap: boolean): Point[] => (tap ? [[x, atY], [x, Y.txTop + dy]] : [[x + side * SIDE, atY], [x + side * SIDE, term - PS_SPACING.slope], [x, term]]);
    const taps = (it: RingItem) => it.kind === 'tap';
    for (let i = 0; i < route.length; i++) {
      const q = terminals(route[i], k), p = i ? terminals(route[i - 1], k) : undefined;
      if (i === 0) {
        if (!q) {
          const end = start + leadEnd(k);
          ps.stubs.push({ x: end + 4, y: far(k) - 5, text: `to ${name(route[0])}`, anchor: 'start' });
          add(k, [...lead(k), [end, far(k)]]);
          continue;
        }
        const x = q[0];
        if (taps(route[0])) { add(k, [...lead(k), ...down(x, 0, far(k), true)]); continue; }
        // A feeder arriving from the far end passes over every RMU and comes down beyond its first one.
        add(k, [...lead(k), ...down(x, loop.reverse ? 1 : -1, far(k), false)]);
        right = Math.max(right, x + SIDE);
        continue;
      }
      if (p && q) {
        const x1 = p[1], x2 = q[0], side = x2 >= x1 ? 1 : -1;
        const out: Point[] = taps(route[i - 1]) ? [[x1, y]] : [[x1, term], [x1 + side * SIDE, term - PS_SPACING.slope], [x1 + side * SIDE, y]];
        const into: Point[] = taps(route[i]) ? [[x2, y], [x2, Y.txTop + dy]] : [[x2 - side * SIDE, y], [x2 - side * SIDE, term - PS_SPACING.slope], [x2, term]];
        add(k, [...out, ...into]);
        if (taps(route[i - 1]) && !ps.dots.some((d) => d[0] === x1 && d[1] === y)) ps.dots.push([x1, y]);
      } else if (p) {
        const x = p[1], end = stubEnd(route[i - 1], x, dir);
        add(k, taps(route[i - 1]) ? [[x, y], [end, y]] : [[x, term], [x + dir * SIDE, term - PS_SPACING.slope], [x + dir * SIDE, y], [end, y]]);
        ps.stubs.push({ x: end + dir * 4, y: y - 5, text: `to ${name(route[i])}`, anchor: dir > 0 ? 'start' : 'end' });
        right = Math.max(right, end + (dir > 0 ? 4 + textWidth(`to ${name(route[i])}`, 11) : 0));
      } else if (q) {
        const x = q[0], from = stubEnd(route[i], x, -dir);
        add(k, taps(route[i]) ? [[from, y], ...down(x, 0, y, true)] : [[from, y], ...down(x, -dir, y, false)]);
        ps.stubs.push({ x: from - dir * 4, y: y - 5, text: `from ${name(route[i - 1])}`, anchor: dir > 0 ? 'end' : 'start' });
        if (dir < 0) right = Math.max(right, from + 4 + textWidth(`from ${name(route[i - 1])}`, 11));
      }
    }
  });
  jumperPaths(lines, ps.dots).forEach((d, i) => ps.cables.push({ d, ...meta[i] }));
  return { ps, headLeft: circle - 12, right };
}
