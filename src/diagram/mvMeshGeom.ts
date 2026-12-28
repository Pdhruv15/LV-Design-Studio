import type { Project } from '../types';
import { mvMesh, type MvMesh } from '../calc/mvMesh';
import { meshLevels, type MeshNet } from '../calc/mvMeshLevels';
import { mvSwitchgearCheck } from '../calc/mvChecks';
import { fmtFixed as fmt, fmtUpTo } from '../util/format';
import { jumperPaths, type Point } from './jumpers';
import { textWidth } from './panelLabels';
import { MV_ROWS as Y } from './mvArrangement';

/** The drawing of the MV mesh: its RMUs in one row, an intake at each end (a third stands in the row beside the RMU it
 * links to), and every link as a horizontal run at its own level above the boxes. Jumpers are on the horizontal runs. */

export const MESH_SPACING = {
  /** The lowest run above the RMU box, so 18 above a substation frame; and between runs. */
  lineAboveBox: 36, levelGap: 30, frameAboveBox: 18,
  /** Between the cable ways of an RMU, and past the outer ones to the box's side (the box at least twice `halfBox`). */
  way: 44, boxPad: 22, halfBox: 48,
  /** Room kept beside an RMU, so a link's label fits between two. */
  beside: 40,
  /** An intake's busbar beyond the box next to it, its supply symbol beyond the busbar, and its breakers from it. */
  intake: 70, supply: 50, breaker: 20
} as const;
const S = MESH_SPACING;
/** The room below the frames for an RMU's name and its two lines of warning. */
export const MESH_FOOT = 48;
/** The top of a substation frame of mesh RMUs (the links run above it). */
export const meshFrameTop = (): number => Y.boxTop - S.frameAboveBox;
const B = 12, M = 11;
/** Half the length of a breaker symbol (half MV_SLOT). */
const SLOT = 12;

/** The mesh as the drawing needs it: its row (RMU names and intake node indices), each link's level. */
export interface MeshPlan {
  net: MeshNet;
  /** Node indices left to right. */
  row: number[];
  /** By position in `net.links`: 1 is just above the boxes. */
  levels: number[];
}

/** The row and the levels, for these RMUs in the order they are drawn. */
export function meshPlan(project: Project, rmus: string[]): MeshPlan | undefined {
  const net = meshLevels(project)?.net;
  if (!net) return undefined;
  const nodeOf = new Map(net.nodes.flatMap((n, i) => (n.rmu ? [[n.rmu, i] as const] : [])));
  const row = rmus.flatMap((r) => nodeOf.get(r) ?? []);
  const intakes = net.nodes.flatMap((n, i) => (n.grid ? [{ n, i }] : [])).sort((a, b) => a.n.name.localeCompare(b.n.name, undefined, { numeric: true }));
  intakes.forEach(({ i }, k) => {
    if (k === 0) row.unshift(i);
    else if (k === 1) row.push(i);
    else {
      const other = net.links.flatMap((l) => (l.a === i ? [l.b] : l.b === i ? [l.a] : [])).find((o) => row.includes(o));
      row.splice(other === undefined ? row.length : row.indexOf(other) + 1, 0, i);
    }
  });
  // Shortest links lowest; two runs share a level where they do not overlap (they may meet at an RMU).
  const span = net.links.map((l) => [row.indexOf(l.a), row.indexOf(l.b)].sort((a, b) => a - b) as [number, number]);
  const order = span.map((_, k) => k).filter((k) => span[k][0] >= 0).sort((a, b) => span[a][1] - span[a][0] - (span[b][1] - span[b][0]) || span[a][0] - span[b][0] || a - b);
  const levels = net.links.map(() => 1), taken: [number, number][][] = [];
  for (const k of order) {
    const [a, b] = span[k];
    let lv = 0;
    while (taken[lv]?.some(([c, d]) => a < d && c < b)) lv++;
    (taken[lv] ??= []).push([a, b]);
    levels[k] = lv + 1;
  }
  return { net, row, levels };
}

const top = (plan: MeshPlan) => Math.max(1, ...plan.levels);
/** The extra height the links need above the RMUs. */
export const meshRoom = (plan: MeshPlan | undefined): number => (plan ? S.levelGap * (top(plan) - 1) : 0);

export interface MeshWay {
  /** Position in the net's links; absent for a way with no link. */
  link?: number;
  open: boolean;
}

/** An RMU's cable ways left to right: links to the left (lowest level leftmost), links to the right (highest leftmost),
 * then ways with no link. */
export function meshWayList(plan: MeshPlan, name: string, cable: number): MeshWay[] {
  const node = plan.net.nodes.findIndex((n) => n.rmu === name), at = plan.row.indexOf(node);
  const mine = plan.net.links.flatMap((l, k) => (l.a === node || l.b === node ? [{ l, k, other: plan.row.indexOf(l.a === node ? l.b : l.a), end: l.a === node ? 'from' : 'to' }] : []));
  const left = mine.filter((m) => m.other < at).sort((a, b) => plan.levels[a.k] - plan.levels[b.k] || a.other - b.other || a.k - b.k);
  const right = mine.filter((m) => m.other >= at).sort((a, b) => plan.levels[b.k] - plan.levels[a.k] || b.other - a.other || a.k - b.k);
  const ways: MeshWay[] = [...left, ...right].map((m) => ({ link: m.k, open: m.l.link.openEnd === m.end }));
  while (ways.length < cable) ways.push({ open: false });
  return ways;
}

const supplyRows = (project: Project, mesh: MvMesh, node: number): { text: string; cls: 'b' | 'm' }[] => {
  const n = mesh.levels.net.nodes[node], g = n.grid!;
  const res = mesh.intakes.find((i) => i.name === n.name);
  const facts = [`${fmtUpTo(g.kv, 1)} kV`, res?.ownKa ? `${fmtUpTo(res.ownKa, 2)} kA` : undefined, res?.ownKa ? `X/R ${fmtUpTo(g.xr && g.xr > 0 ? g.xr : 10, 1)}` : undefined, g.off ? 'off' : undefined].filter(Boolean).join(' · ');
  return [
    { text: res?.label ?? n.name, cls: 'b' as const }, { text: facts, cls: 'm' as const },
    ...(res?.currentA !== undefined ? [{ text: `${fmt(res.currentA, 1)} A`, cls: 'm' as const }] : [])
  ];
};
const rowsWidth = (rows: { text: string; cls: 'b' | 'm' }[]) => Math.max(...rows.map((r) => textWidth(r.text, r.cls === 'b' ? B : M, r.cls === 'b')));

/** The clear room between an intake, its text included, and a substation frame. */
export const MESH_CLEAR = 24;

/** How far an intake's text and supply symbol reach from its busbar towards the RMUs, on the side it stands. */
export function intakeInner(project: Project, node: number, side: -1 | 0 | 1): number {
  const half = intakeReach(project, node) - S.supply;
  return side ? Math.max(8, half - S.supply) : half;
}

/** The lines under the name of each RMU that fails its rating check. */
export const meshWarnings = (project: Project): Map<string, string[]> => new Map(mvMesh(project)!.rmus.flatMap((r) =>
  r.status.text !== 'kA rating below the fault' || r.maxKa === undefined || r.ratedKa === undefined ? []
    : [[r.name, ['kA rating below the fault', `${fmt(r.maxKa, 2)} kA, rated ${fmtUpTo(r.ratedKa, 1)} kA`]] as const]));

/** How far an intake reaches from its busbar, outwards. */
export function intakeReach(project: Project, node: number): number {
  const mesh = mvMesh(project)!;
  const n = mesh.levels.net.nodes[node];
  const res = mesh.intakes.find((i) => i.name === n.name);
  const warn = [
    mesh.unconfirmed ? textWidth('parallel running not confirmed', M) : 0,
    res?.maxKa && res.ratedKa && res.maxKa > res.ratedKa ? Math.max(textWidth('kA rating below the fault', M, true), textWidth(`${fmt(res.maxKa, 2)} kA, rated ${fmtUpTo(res.ratedKa, 1)} kA`, M, true)) : 0
  ];
  return S.supply + Math.max(14, rowsWidth(supplyRows(project, mesh, node)) / 2, ...warn.map((w) => w / 2)) + 4;
}

export interface MeshIntakeAt { node: number; x: number; side: -1 | 0 | 1 }
export interface MeshRmuAt { name: string; /** The x of each way of `meshWayList`. */ ways: number[] }

export interface MeshGeom {
  links: { name: string; d: string; /** The jumpers of an open link, drawn solid over its dashes. */ arcs?: string; open: boolean; title: string }[];
  labels: { x: number; y: number; text: string }[];
  bars: { x: number; y1: number; y2: number; bad: boolean }[];
  supplies: { cx: number; cy: number; lead: string; rows: { x: number; y: number; text: string; cls: 'b' | 'm' | 'bad' | 'warn' }[] }[];
  breakers: Point[];
  /** From a busbar to its breakers. */
  leads: string[];
  dots: Point[];
  /** Ends drawn elsewhere. */
  stubs: { x: number; y: number; text: string; anchor: 'start' | 'end' }[];
  /** Lines under the name of an RMU that fails its rating check. */
  warnings: Map<string, string[]>;
}

/** Where the links, intakes and labels go, for the RMUs placed at `rmus` and the intakes at `intakes`. `dy` is how far
 * the RMU boxes stand below their place with no lines above. */
export function meshGeometry(project: Project, plan: MeshPlan, rmus: MeshRmuAt[], intakes: MeshIntakeAt[], dy: number): MeshGeom {
  const mesh = mvMesh(project)!;
  const { net } = plan;
  const boxTop = Y.boxTop + dy;
  const levelY = (lv: number) => boxTop - S.lineAboveBox - S.levelGap * (lv - 1);
  const wayX = new Map<string, number>(), drawn = new Set<number>();
  for (const r of rmus) {
    const node = net.nodes.findIndex((n) => n.rmu === r.name);
    drawn.add(node);
    meshWayList(plan, r.name, 0).forEach((w, i) => { if (w.link !== undefined) wayX.set(`${w.link}:${node}`, r.ways[i]); });
  }
  const barX = new Map(intakes.map((i) => [i.node, i]));
  const geom: MeshGeom = { links: [], labels: [], bars: [], supplies: [], breakers: [], leads: [], dots: [], stubs: [], warnings: new Map() };
  const xOf = (k: number, node: number) => barX.get(node)?.x ?? wayX.get(`${k}:${node}`);
  const lines: { k: number; points: Point[]; y: number; x1: number; x2: number }[] = [];
  net.links.forEach((l, k) => {
    const xa = xOf(k, l.a), xb = xOf(k, l.b), y = levelY(plan.levels[k]);
    if (xa === undefined && xb === undefined) return;
    if (xa === undefined || xb === undefined) {
      const x = (xa ?? xb)!, other = net.nodes[xa === undefined ? l.a : l.b].name, node = xa === undefined ? l.b : l.a;
      const dir = plan.row.indexOf(xa === undefined ? l.a : l.b) < plan.row.indexOf(node) ? -1 : 1;
      lines.push({ k, y, x1: Math.min(x, x + dir * 24), x2: Math.max(x, x + dir * 24), points: barX.has(node) ? [[x, y], [x + dir * 24, y]] : [[x, boxTop], [x, y], [x + dir * 24, y]] });
      geom.stubs.push({ x: x + dir * 28, y: y + 4, text: `${l.link.name} to ${other}`, anchor: dir > 0 ? 'start' : 'end' });
      return;
    }
    // At an intake the run stops at its breaker; a short lead joins the breaker to the busbar (below).
    const end = (x: number, far: number, intake: boolean) => (intake ? x + (far > x ? 1 : -1) * (S.breaker + SLOT) : x);
    const points: Point[] = [
      ...(barX.has(l.a) ? [] : [[xa, boxTop] as Point]), [end(xa, xb, barX.has(l.a)), y], [end(xb, xa, barX.has(l.b)), y], ...(barX.has(l.b) ? [] : [[xb, boxTop] as Point])
    ];
    lines.push({ k, y, x1: Math.min(xa, xb), x2: Math.max(xa, xb), points });
  });

  // Intakes: the busbar, a breaker on each feeder, the supply and what it is.
  const failing: number[] = [];
  for (const at of intakes) {
    const on = net.links.flatMap((l, k) => (l.a === at.node || l.b === at.node ? [{ k, l }] : []));
    const levels = on.map((e) => plan.levels[e.k]);
    const top = levelY(Math.max(1, ...levels)) - 14, bottom = levelY(Math.min(...(levels.length ? levels : [1]))) + 14;
    const node = net.nodes[at.node];
    const g = node.grid!;
    const check = mesh.intakes.find((i) => i.name === node.name)?.maxKa ? mvSwitchgearCheck(project, g) : undefined;
    const bad = check?.status === 'bad';
    if (bad) failing.push(at.node);
    geom.bars.push({ x: at.x, y1: top, y2: bottom, bad });
    const middle = (levelY(Math.max(1, ...levels)) + levelY(Math.min(...(levels.length ? levels : [1])))) / 2;
    const cx = at.side ? at.x + at.side * S.supply : at.x, cy = at.side ? middle : bottom + 24;
    const lead = at.side ? `M${cx - at.side * 12} ${cy}H${at.x}` : `M${cx} ${cy - 12}V${bottom}`;
    let y = (at.side ? bottom : cy) + 22;
    const rows: MeshGeom['supplies'][number]['rows'] = [];
    for (const r of supplyRows(project, mesh, at.node)) { rows.push({ x: cx, y, ...r }); y += 15; }
    if (mesh.unconfirmed) { rows.push({ x: cx, y, text: 'parallel running not confirmed', cls: 'warn' }); y += 15; }
    if (bad) {
      const res = mesh.intakes.find((i) => i.name === node.name)!;
      for (const text of ['kA rating below the fault', `${fmt(res.maxKa!, 2)} kA, rated ${fmtUpTo(check!.ratedKa, 1)} kA`]) { rows.push({ x: cx, y: y + 16, text, cls: 'bad' }); y += 14; }
    }
    geom.supplies.push({ cx, cy, lead, rows });
    for (const { k, l } of on) {
      const line = lines.find((x) => x.k === k);
      if (!line) continue;
      const other = l.a === at.node ? l.b : l.a;
      const far = xOf(k, other) ?? (plan.row.indexOf(other) < plan.row.indexOf(at.node) ? at.x - 1 : at.x + 1);
      const out = far > at.x ? 1 : -1;
      geom.breakers.push([at.x + out * S.breaker, line.y]);
      geom.leads.push(`M${at.x} ${line.y}H${at.x + out * (S.breaker - SLOT)}`);
      geom.dots.push([at.x, line.y]);
    }
  }

  const paths = jumperPaths([...lines.map((l) => l.points), ...geom.bars.map((b): Point[] => [[b.x, b.y1], [b.x, b.y2]])]);
  const amps = new Map(mesh.links.map((l) => [l.index, l]));
  lines.forEach((line, i) => {
    const l = net.links[line.k], res = amps.get(l.index);
    const name = l.link.name, open = l.open;
    const d = paths[i];
    let arcs: string | undefined;
    if (open) {
      // Each jumper again as a solid stroke.
      let last = '';
      arcs = [...d.matchAll(/([MLA])([^MLA]+)/g)].flatMap(([, cmd, args]) => {
        const p = args.trim().split(/\s+/);
        const from = last;
        last = `${p[p.length - 2]} ${p[p.length - 1]}`;
        return cmd === 'A' ? [`M${from} A${args.trim()}`] : [];
      }).join(' ') || undefined;
    }
    geom.links.push({ name, d, ...(arcs ? { arcs } : {}), open, title: `${name}: ${net.nodes[l.a].name} – ${net.nodes[l.b].name}${l.link.lengthM ? `, ${fmtUpTo(l.link.lengthM, 1)} m` : ''}${l.link.csaMm2 ? `, ${l.link.csaMm2} mm² ${l.link.metal === 'al' ? 'Al' : 'Cu'}` : ''}` });
    if (geom.stubs.some((s) => s.text.startsWith(`${name} to `))) return;
    const xa = xOf(line.k, l.a)!, xb = xOf(line.k, l.b)!;
    let text = open ? `${name} · N/O` : name;
    if (!open && res?.normalA !== undefined) {
      const toward = res.toward === net.nodes[l.a].name ? xa : xb;
      text = toward === line.x2 ? `${name} · ${fmt(res.normalA, 1)} A ▶` : `◀ ${name} · ${fmt(res.normalA, 1)} A`;
    }
    // The widest stretch of the run with nothing standing in the label's height above it.
    const lo = line.x1 + (barX.has(l.a) && xa === line.x1 || barX.has(l.b) && xb === line.x1 ? S.breaker + 14 : 0);
    const hi = line.x2 - (barX.has(l.a) && xa === line.x2 || barX.has(l.b) && xb === line.x2 ? S.breaker + 14 : 0);
    const up = [
      // The drops of the runs above pass down through it.
      ...lines.flatMap((o) => (o.k === line.k || o.y >= line.y - 4 ? [] : [o.points[0], o.points[o.points.length - 1]].flatMap(([x, y]) => (y > line.y - 15 ? [x] : [])))),
      ...geom.bars.flatMap((b) => (b.y1 < line.y - 4 && b.y2 > line.y - 18 ? [b.x] : []))
    ];
    const cuts = [lo, ...up.filter((x) => x > lo && x < hi), hi].sort((a, b) => a - b);
    const widest = cuts.slice(1).map((c, j) => [cuts[j], c]).sort((a, b) => b[1] - b[0] - (a[1] - a[0]))[0];
    geom.labels.push({ x: (widest[0] + widest[1]) / 2, y: line.y - 6, text });
  });

  geom.warnings = meshWarnings(project);
  return geom;
}
