import type { GridSource, MvLink, Project, Rmu } from '../types';
import { intakeOfEnd, mvLinksOf } from '../model/mvMesh';
import { K_THETA_MIN } from './scSketch';
import { mvCableData } from './mvRing';
import { mvRatedKva, mvSourceGridId, mvSourcesOf } from './mvSources';
import { C_MV, C_MV_MIN, gridFaultMvaMin, gridImpedance, gridImpedanceMin, peakFactor, type LevelSource } from './electrical';
import { rmuRecord, rmuWays } from './hvSupply';
import { addBranch, invert, matrix, type Matrix, type Z } from './mvMeshNodal';

/** The MV mesh: what its links join, and the fault level at every RMU and intake on it. Loads and voltages are in
 * mvMesh.ts. A project with no links has no mesh and nothing here applies to it. */

export interface MeshMessage {
  level: 'error' | 'warn' | 'note';
  text: string;
}

export interface MeshNode {
  /** The link end it stands for. */
  key: string;
  /** As the messages and results name it: the RMU, or the intake's id (with its bus section). */
  name: string;
  rmu?: string;
  grid?: GridSource;
  section?: 'A' | 'B';
}

export interface MeshLink {
  /** Its row in the project's links. */
  index: number;
  link: MvLink;
  a: number;
  b: number;
  open: boolean;
  /** ohm/km, R at 20 °C; absent while the length or the size is missing. */
  r?: number;
  x?: number;
}

export interface MeshNet {
  nodes: MeshNode[];
  links: MeshLink[];
  /** Said above the tables. */
  messages: MeshMessage[];
  /** By link row: why that link is left out or cannot be worked. */
  linkErrors: Map<number, string>;
  /** Nothing is worked: a closed link has no data, or intakes of different voltages are joined. */
  held: boolean;
  /** Nodes that no link, open or closed, joins to an intake. */
  apart: Set<number>;
  /** Intakes are joined by closed links and parallel running is not confirmed. */
  unconfirmed: boolean;
}

export const intakeOn = (g: GridSource, section: 'A' | 'B' = 'A') => !g.off && !(g.couplerOpen && section === 'B');

/** The RMUs on a loop, by name, with that loop's name. */
function loopOfRmu(project: Project, name: string): string | undefined {
  const r = rmuRecord(project, name);
  const loop = project.mvLoops?.find((l) => l.id === r?.loopId || l.id === r?.altLoopId);
  return loop && (loop.name || loop.id);
}

const andList = (xs: string[]) => (xs.length < 2 ? xs.join('') : `${xs.slice(0, -1).join(', ')} and ${xs[xs.length - 1]}`);

/** The groups of nodes the given links join: the lowest node of its group, per node. */
export function joined(count: number, links: readonly MeshLink[]): number[] {
  const at = Array.from({ length: count }, (_, i) => i);
  const find = (i: number): number => (at[i] === i ? i : (at[i] = find(at[i])));
  for (const l of links) { const a = find(l.a), b = find(l.b); if (a !== b) at[Math.max(a, b)] = Math.min(a, b); }
  return at.map((_, i) => find(i));
}

/** What the links join. `couplerClosed` works it with every MV bus coupler closed (section B's links on section A). */
export function meshNet(project: Project, couplerClosed = false): MeshNet {
  const grids = project.gridSources ?? [];
  const rmuNames = new Set([...(project.rmus ?? []).map((r) => r.name.trim()), ...project.boards.flatMap((b) => (!b.upstreamId && b.rmu?.trim() ? [b.rmu.trim()] : []))]);
  const nodes: MeshNode[] = [], links: MeshLink[] = [], messages: MeshMessage[] = [], linkErrors = new Map<number, string>();
  const at = new Map<string, number>();
  const nodeOf = (end: string): number | undefined => {
    const intake = intakeOfEnd(end);
    let key = end, node: MeshNode;
    if (intake) {
      const g = grids.find((x) => x.id === intake.gridId);
      if (!g) return undefined;
      const section = g.couplerOpen && !couplerClosed ? intake.section : 'A';
      key = `grid:${g.id}:${section}`;
      node = { key, name: g.couplerOpen && !couplerClosed ? `${g.id} bus ${section}` : g.id, grid: couplerClosed ? { ...g, couplerOpen: false } : g, section };
    } else {
      if (!rmuNames.has(end)) return undefined;
      node = { key, name: end, rmu: end };
    }
    let i = at.get(key);
    if (i === undefined) at.set(key, (i = nodes.push(node) - 1));
    return i;
  };
  let held = false;
  const missing: string[] = [];
  mvLinksOf(project).forEach((link, index) => {
    const { from, to, name } = link;
    if (!from || !to) return;
    const looped = [from, to].find((e) => !intakeOfEnd(e) && loopOfRmu(project, e));
    if (looped) {
      const text = `${looped} is on ${loopOfRmu(project, looped)}: take it off the loop before linking it`;
      linkErrors.set(index, text);
      messages.push({ level: 'error', text });
      return;
    }
    if (from === to) { linkErrors.set(index, `${name}: FROM and TO are the same RMU`); return; }
    const a = nodeOf(from), b = nodeOf(to);
    if (a === undefined || b === undefined || a === b) return;
    const open = !!link.openEnd;
    const data = link.csaMm2 ? mvCableData({ csaMm2: link.csaMm2, metal: link.metal ?? 'cu' }) : undefined;
    const r = link.rOhmPerKm ?? data?.r, x = link.xOhmPerKm ?? data?.x;
    const lacks = [...(link.lengthM ? [] : [`${name}: length missing`]), ...(r && x ? [] : [`${name}: cable size missing`])];
    if (lacks.length) {
      linkErrors.set(index, lacks.join(' · '));
      if (!open) { held = true; missing.push(...lacks); }
    }
    links.push({ index, link, a, b, open, ...(lacks.length ? {} : { r, x }) });
  });
  if (missing.length) messages.push({ level: 'error', text: missing.join(' · ') });

  const closed = joined(nodes.length, links.filter((l) => !l.open)), all = joined(nodes.length, links);
  // Intakes joined by links, closed or open, must be of one voltage.
  const intakes = nodes.flatMap((n, i) => (n.grid ? [{ n, i }] : []));
  for (const group of new Set(intakes.map((e) => all[e.i]))) {
    const here = intakes.filter((e) => all[e.i] === group);
    const other = here.find((e) => e.n.grid!.kv !== here[0].n.grid!.kv);
    if (other) {
      held = true;
      messages.push({ level: 'error', text: `${here[0].n.name} ${here[0].n.grid!.kv} kV and ${other.n.name} ${other.n.grid!.kv} kV are joined by links: intakes must be the same kV` });
    }
  }
  let unconfirmed = false;
  for (const group of new Set(intakes.map((e) => closed[e.i]))) {
    const live = intakes.filter((e) => closed[e.i] === group && intakeOn(e.n.grid!, e.n.section));
    const ids = [...new Set(live.map((e) => e.n.grid!.id))];
    if (ids.length > 1 && !project.mvLinksParallel) {
      unconfirmed = true;
      messages.push({ level: 'error', text: `${andList(ids)} are joined by closed links: parallel running not confirmed, ask the network operator` });
    }
  }
  const fed = new Set(intakes.map((e) => all[e.i]));
  const apart = new Set(nodes.flatMap((_, i) => (fed.has(all[i]) ? [] : [i])));
  if (apart.size) messages.push({ level: 'error', text: `${[...apart].map((i) => nodes[i].name).join(', ')}: joined to no intake` });
  return { nodes, links, messages, linkErrors, held, apart, unconfirmed };
}

/** An intake's supply or busbar, or one link, out of service. */
export type MeshCase = { kind: 'supply' | 'bus'; node: number } | { kind: 'link'; at: number };

export const caseName = (net: MeshNet, c: MeshCase): string =>
  c.kind === 'link' ? `${net.links[c.at].link.name} out` : `${net.nodes[c.node].name} ${c.kind === 'supply' ? 'supply' : 'busbar'} out`;

/** The outages tried one at a time, supplies first: of two that give the same figure the supply is named. */
export function meshCases(net: MeshNet): MeshCase[] {
  const intakes = net.nodes.flatMap((n, i) => (n.grid ? [{ n, i }] : []));
  return [
    ...intakes.filter((e) => intakeOn(e.n.grid!, e.n.section)).map((e): MeshCase => ({ kind: 'supply', node: e.i })),
    ...intakes.map((e): MeshCase => ({ kind: 'bus', node: e.i })),
    ...net.links.flatMap((l, at): MeshCase[] => (l.open ? [] : [{ kind: 'link', at }]))
  ];
}

export interface MeshState {
  /** Nodes a live intake reaches through closed links. */
  live: number[];
  /** Position in `live`, by node; -1 when not supplied. */
  pos: number[];
  links: MeshLink[];
  sources: number[];
}

/** The network with one outage (or none): the links left closed and the nodes still supplied. */
export function meshState(net: MeshNet, out?: MeshCase): MeshState {
  const gone = out?.kind === 'bus' ? out.node : -1;
  const links = net.links.filter((l, at) => !l.open && l.r !== undefined && !(out?.kind === 'link' && out.at === at) && l.a !== gone && l.b !== gone);
  const sources = net.nodes.flatMap((n, i) => (n.grid && intakeOn(n.grid, n.section) && !(out && out.kind !== 'link' && out.node === i) ? [i] : []));
  const group = joined(net.nodes.length, links);
  const fed = new Set(sources.map((i) => group[i]));
  const live = net.nodes.flatMap((_, i) => (i !== gone && fed.has(group[i]) ? [i] : []));
  const pos = net.nodes.map(() => -1);
  live.forEach((i, k) => { pos[i] = k; });
  return { live, pos, links: links.filter((l) => pos[l.a] >= 0 && pos[l.b] >= 0), sources };
}

/** An intake with no fault level holds its busbar at full voltage: a next to nothing impedance. */
export const IDEAL: Z = { r: 1e-7, x: 0 };

export const linkZ = (l: MeshLink, rFactor: number): Z => ({ r: (l.r! * rFactor * l.link.lengthM!) / 1000, x: (l.x! * l.link.lengthM!) / 1000 });

/** The admittance matrix of a state, each intake behind `zs`, each link's R times `rFactor(link)`. */
export function meshMatrix(state: MeshState, zs: (node: number) => Z, rFactor: (l: MeshLink) => number): Matrix {
  const m = matrix(state.live.length);
  for (const l of state.links) addBranch(m, linkZ(l, rFactor(l)), state.pos[l.a], state.pos[l.b]);
  for (const i of state.sources) if (state.pos[i] >= 0) addBranch(m, zs(i), state.pos[i]);
  return m;
}

/** The impedance of an intake at its own voltage, for the maximum or the minimum fault level; undefined with none. */
export const intakeZ = (g: GridSource, mode: 'max' | 'min'): Z | undefined => (mode === 'max' ? gridImpedance : gridImpedanceMin)(g, g.kv * 1000);

export interface MeshLevel {
  /** Highest and lowest Ik″ (kA); absent while held. */
  maxKa?: number;
  minKa?: number;
  peakKa?: number;
  /** X/R of the Thevenin impedance behind each. */
  xr?: number;
  xrMin?: number;
  /** The state that gives the lowest. */
  minWhen?: string;
}

export interface MeshLevels {
  net: MeshNet;
  /** By node name. */
  at: Map<string, MeshLevel>;
  messages: MeshMessage[];
}

/** MV generators, PV, wind and batteries running on an intake: not worked on a mesh. */
const hasMvSources = (project: Project, gridId: string) => mvSourcesOf(project).some((s) => !s.off && mvRatedKva(s) > 0 && mvSourceGridId(project, s) === gridId);

function levelsOf(project: Project, net: MeshNet): { at: Map<string, MeshLevel>; messages: MeshMessage[] } {
  const at = new Map<string, MeshLevel>(), messages: MeshMessage[] = [];
  const intakes = net.nodes.flatMap((n) => (n.grid ? [n] : []));
  for (const n of intakes) {
    const g = n.grid!;
    if (g.off) {
      const rest = [...new Set(intakes.filter((o) => !o.grid!.off).map((o) => o.name))];
      if (rest.length) messages.push({ level: 'note', text: `${n.name} is off: the mesh is worked from ${andList(rest)} only` });
    } else if (!intakeZ(g, 'max')) messages.push({ level: 'note', text: `${n.name}: fault level not entered, busbar held at 100 %` });
    else if (!gridFaultMvaMin(g)) messages.push({ level: 'note', text: `${n.name}: no minimum fault level, maximum used` });
    if (hasMvSources(project, g.id)) messages.push({ level: 'error', text: `${n.name}: MV generators, PV, wind or batteries are not calculated on a mesh, so its fault levels are not given` });
  }
  if (net.held) return { at, messages };
  // A part of the mesh is held when an intake on it has no fault level or has MV sources.
  const group = joined(net.nodes.length, net.links.filter((l) => !l.open));
  const bad = new Set(net.nodes.flatMap((n, i) => (n.grid && !n.grid.off && (!intakeZ(n.grid, 'max') || hasMvSources(project, n.grid.id)) ? [group[i]] : [])));
  const solve = (mode: 'max' | 'min', c?: MeshCase) => {
    const state = meshState(net, c);
    const inv = invert(meshMatrix(state, (i) => intakeZ(net.nodes[i].grid!, mode) ?? IDEAL, () => (mode === 'min' ? K_THETA_MIN : 1)));
    if (!inv) return;
    state.live.forEach((i, k) => {
      if (bad.has(group[i])) return;
      const r = inv.re[k * inv.n + k], x = inv.im[k * inv.n + k], z = Math.hypot(r, x), grid = state.sources.find((s) => group[s] === group[i]);
      const kv = grid === undefined ? 0 : net.nodes[grid].grid!.kv;
      const ka = ((mode === 'max' ? C_MV : C_MV_MIN) * kv) / (Math.sqrt(3) * z);
      if (!(z > 0) || !(ka > 0) || !Number.isFinite(ka)) return;
      const xr = r > 0 ? x / r : 1000;
      const name = net.nodes[i].name, was = at.get(name) ?? {};
      if (mode === 'max') at.set(name, { ...was, maxKa: ka, xr, peakKa: peakFactor(r, x) * Math.SQRT2 * ka });
      else if (was.minKa === undefined || ka < was.minKa) at.set(name, { ...was, minKa: ka, xrMin: xr, minWhen: c ? caseName(net, c) : 'normal' });
    });
  };
  solve('max');
  for (const c of [undefined, ...meshCases(net)]) solve('min', c);
  return { at, messages };
}

const cache = new WeakMap<object, { deps: unknown[]; levels: MeshLevels }>();

/** The mesh's fault levels, worked once for the same links, RMUs, supplies and boards. Undefined with no links. */
export function meshLevels(project: Project): MeshLevels | undefined {
  const list = mvLinksOf(project);
  if (!list.length) return undefined;
  const deps = [project.rmus, project.gridSources, project.boards, project.mvLoops, project.mvSources, project.mvLinksParallel];
  const hit = cache.get(list);
  if (hit && hit.deps.every((d, i) => d === deps[i])) return hit.levels;
  const net = meshNet(project);
  const { at, messages } = levelsOf(project, net);
  // With a coupler open, the level with it closed where that is higher, as for the RMUs on a loop.
  if ((project.gridSources ?? []).some((g) => g.couplerOpen)) {
    const shut = meshNet(project, true);
    for (const [name, c] of levelsOf({ ...project, gridSources: project.gridSources!.map((g) => ({ ...g, couplerOpen: false })) }, shut).at) {
      const own = name, keys = [own, `${own} bus A`, `${own} bus B`].filter((k) => at.has(k));
      for (const k of keys.length ? keys : [own]) {
        const was = at.get(k) ?? {};
        if (c.maxKa !== undefined && c.maxKa > (was.maxKa ?? 0)) at.set(k, { ...was, maxKa: c.maxKa, xr: c.xr, peakKa: c.peakKa });
      }
    }
  }
  const levels: MeshLevels = { net, at, messages: [...net.messages, ...messages] };
  cache.set(list, { deps, levels });
  return levels;
}

/** The RMUs on the mesh: a link ends on each, and none is on a loop. */
export function meshRmuNames(project: Project): Set<string> {
  const levels = meshLevels(project);
  return new Set(levels?.net.nodes.flatMap((n) => (n.rmu ? [n.rmu] : [])) ?? []);
}

/** The MV supply an RMU on the mesh is worked from: the mesh's own maximum and minimum level at that RMU, as a supply
 * of its voltage. With the level held, no fault level (as a supply with none entered). Undefined for any other RMU.
 * Every study behind a mesh RMU takes its level from here. */
export function meshGridOf(project: Project, rmu: string | undefined): LevelSource | undefined {
  const name = rmu?.trim();
  if (!name) return undefined;
  const levels = meshLevels(project);
  const node = levels?.net.nodes.findIndex((n) => n.rmu === name) ?? -1;
  if (!levels || node < 0) return undefined;
  const { net } = levels;
  const group = joined(net.nodes.length, net.links);
  const kv = net.nodes.find((n, i) => n.grid && group[i] === group[node])?.grid!.kv ?? project.gridSources?.[0]?.kv ?? 11;
  const base: LevelSource = { id: `mesh:${name}`, name: `MV mesh at ${name}`, kv };
  const l = levels.at.get(name);
  return l?.maxKa ? { ...base, faultKa: l.maxKa, xr: l.xr, ...(l.minKa ? { faultKaMin: l.minKa, xrMin: l.xrMin } : {}) } : base;
}

/** The mesh RMU's record ways: its cable ways, and whether any of them is a ring load-break switch. */
export function meshWays(r: Rmu | undefined): { config: string; cable: number; switches: boolean } {
  const config = r?.config?.trim().toUpperCase() || 'RRT';
  const w = rmuWays(config);
  return { config, cable: w.ring, switches: w.ring > (w.breakers ?? 0) };
}
