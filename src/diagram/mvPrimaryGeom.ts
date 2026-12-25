import type { GridSource, Project } from '../types';
import { feederSupply, usableAlternate } from '../calc/mvAlternate';
import { gridLabel } from '../calc/hvSupply';
import { feederRoutes } from '../model/mvPrimary';
import { textWidth } from './panelLabels';
import { jumperPaths, type Point } from './jumpers';
import { MV_ROWS as Y, RING_Y, type MvPlan, type RingItem, type RmuGeom } from './mvArrangement';
import { fmtUpTo } from '../util/format';

/** The drawing of radial feeders that RMUs change over between (primary selective): the feeders' substations in one row,
 * one busbar with a breaker per feeder for one supply (separate sources for different supplies), each cable looping in
 * and out on an RMU switch terminal, and each feeder at its own height above the boxes. */

/** Height between two feeder lines, and the room below the frames for their titles. */
const LEVEL = 26;
export const PS_FOOT = 32;
/** A cable comes down this far beside its terminal, then on to it. */
const SIDE = 6, STUB = 40;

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

/** The extra height the feeder lines of the grouped rings need above the RMUs. */
export function psRoom(project: Project, plan: MvPlan): number {
  return Math.max(0, ...(plan.groups ?? []).map((g) => {
    const loops = g.map((i) => plan.rings[i].loop);
    return LEVEL * (loops.length - 1 + loops.filter((l) => l?.reverse).length) - 24;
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

/** The group's lines, and each drawn RMU's switch terminals (set on its geometry: N/O beside the alternate's switch).
 * `left` is where the first item starts. */
export function psGeometry({ project, plan, group, items, dy, name }: PsInput, left: number): { ps: PsGeom; headLeft: number; right: number } {
  const loops = group.map((i) => plan.rings[i].loop!);
  const level = (k: number) => RING_Y + dy - k * LEVEL;
  const reversed = loops.map((l, k) => ({ l, k })).filter((v) => v.l.reverse);
  const far = (k: number) => (loops[k].reverse ? level(loops.length + reversed.findIndex((v) => v.k === k)) : level(k));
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
  const start = left - Math.max(labelW + 12, 24, rowsW - 70);
  const bus = start - 48, circle = bus - 40;

  const ps: PsGeom = { supplies: [], bars: [], breakers: [], links: [], labels: [], cables: [], dots: [], stubs: [] };
  keys.forEach((key, i) => {
    const ks = loops.map((_, k) => k).filter((k) => supplies[k].key === key);
    const ys = ks.map(far);
    const y = (Math.min(...ys) + Math.max(...ys)) / 2;
    ps.supplies.push({ x: circle, y, textY: Math.max(...ys) + 20, source: sourceOf(ks[0]), rows: ks.length > 1 ? rows[i] : [] });
    ps.links.push({ x1: circle + 12, x2: bus, y });
    if (ks.length > 1) ps.bars.push({ x: bus, y1: Math.min(...ys) - SIDE, y2: Math.max(...ys) + SIDE });
  });
  loops.forEach((_, k) => {
    const y = far(k);
    ps.links.push({ x1: bus, x2: bus + 14, y }, { x1: bus + 38, x2: start, y });
    ps.breakers.push({ x: bus + 26, y });
    ps.labels.push({ x: bus + 52, y: y - 5, text: labelText[k] });
  });

  // The switch terminals of each drawn RMU: two feeders on an RMU with an alternate (the lower one left), else in and out.
  // A route's items are copies of the plan's: match them by what they are.
  const keyOf = (it: RingItem) => (it.kind === 'rmu' ? `rmu:${it.name}` : `tx:${it.boardId}`);
  const at = new Map(items.map((v) => [keyOf(v.it), v]));
  const terminals = (it: RingItem, k: number): [number, number] | undefined => {
    const v = at.get(keyOf(it));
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
  for (const { it, g } of items) {
    if (!g) continue;
    const alt = it.kind === 'rmu' ? usableAlternate(project, it.name) : undefined;
    g.ps = { term };
    const ring = g.ways.filter((x) => x.kind === 'ring').map((x) => x.x);
    if (!alt || ring.length < 2) continue;
    const altK = loops.findIndex((l) => l.id === alt.alt.id), normalK = loops.findIndex((l) => l.id === alt.normal.id);
    const w = textWidth('N/O', 12, true), r1 = ring[0], r2 = ring[ring.length - 1];
    g.ps.interlock = { x1: r1, x2: r2 };
    if (altK < normalK) { g.nop = { x: r1 - 10, anchor: 'end' }; g.x1 = Math.min(g.x1, r1 - 14 - w); }
    else { g.nop = { x: r2 + 10, anchor: 'start' }; g.x2 = Math.max(g.x2, r2 + 14 + w); }
  }

  const lines: Point[][] = [];
  const meta: { feeder: number; loopId: string }[] = [];
  const add = (k: number, points: Point[]) => { lines.push(points); meta.push({ feeder: k, loopId: loops[k].id }); };
  const routes = feederRoutes(project, plan);
  let right = -Infinity;
  loops.forEach((loop, k) => {
    const route: RingItem[] = routes.get(loop.id) ?? [];
    if (!route.length) return;
    const y = level(k), dir = loop.reverse ? -1 : 1;
    /** From a feeder line at `y` down onto a terminal, coming from the side `side`. A tap joins on the line itself. */
    const down = (x: number, side: number, atY: number, tap: boolean): Point[] => (tap ? [[x, atY], [x, Y.txTop + dy]] : [[x + side * SIDE, atY], [x + side * SIDE, term - SIDE], [x, term]]);
    const taps = (it: RingItem) => it.kind === 'tap';
    for (let i = 0; i < route.length; i++) {
      const q = terminals(route[i], k), p = i ? terminals(route[i - 1], k) : undefined;
      if (i === 0) {
        if (!q) { ps.stubs.push({ x: start + STUB + 4, y: far(k) - 5, text: `to ${name(route[0])}`, anchor: 'start' }); add(k, [[start, far(k)], [start + STUB, far(k)]]); continue; }
        const x = q[0];
        if (taps(route[0])) { add(k, [[start, far(k)], ...down(x, 0, far(k), true)]); continue; }
        // A feeder arriving from the far end passes over every RMU and comes down beyond its first one.
        add(k, [[start, far(k)], ...down(x, loop.reverse ? 1.7 : -1, far(k), false)]);
        right = Math.max(right, x + 1.7 * SIDE);
        continue;
      }
      if (p && q) {
        const x1 = p[1], x2 = q[0], side = x2 >= x1 ? 1 : -1;
        const out: Point[] = taps(route[i - 1]) ? [[x1, y]] : [[x1, term], [x1 + side * SIDE, term - SIDE], [x1 + side * SIDE, y]];
        const into: Point[] = taps(route[i]) ? [[x2, y], [x2, Y.txTop + dy]] : [[x2 - side * SIDE, y], [x2 - side * SIDE, term - SIDE], [x2, term]];
        add(k, [...out, ...into]);
        if (taps(route[i - 1]) && !ps.dots.some((d) => d[0] === x1 && d[1] === y)) ps.dots.push([x1, y]);
      } else if (p) {
        const x = p[1], end = x + dir * STUB;
        add(k, taps(route[i - 1]) ? [[x, y], [end, y]] : [[x, term], [x + dir * SIDE, term - SIDE], [x + dir * SIDE, y], [end, y]]);
        ps.stubs.push({ x: end + dir * 4, y: y - 5, text: `to ${name(route[i])}`, anchor: dir > 0 ? 'start' : 'end' });
        right = Math.max(right, end + (dir > 0 ? textWidth(`to ${name(route[i])}`, 11) : 0));
      } else if (q) {
        const x = q[0], from = x - dir * STUB;
        add(k, taps(route[i]) ? [[from, y], ...down(x, 0, y, true)] : [[from, y], ...down(x, -dir, y, false)]);
        ps.stubs.push({ x: from - dir * 4, y: y - 5, text: `from ${name(route[i - 1])}`, anchor: dir > 0 ? 'end' : 'start' });
      }
    }
  });
  jumperPaths(lines, ps.dots).forEach((d, i) => ps.cables.push({ d, ...meta[i] }));
  return { ps, headLeft: circle - 12, right };
}
