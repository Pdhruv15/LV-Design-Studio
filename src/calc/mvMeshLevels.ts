import type { GridSource, MvLink, Project, Rmu } from '../types';
import { intakeOfEnd, mvLinksOf, mvLinksOver, MAX_LINKS } from '../model/mvMesh';
import { K_THETA_MIN } from './scSketch';
import { mvCableData } from './mvRing';
import { mvRatedKva, mvSourceGridId, mvSourcesOf } from './mvSources';
import { rmuImported } from './importedSupply';
import { C_MV, C_MV_MIN, gridFaultMvaMin, gridImpedance, gridImpedanceMin, parallelGroup, peakFactor, type LevelSource } from './electrical';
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
  /** Why it is held. */
  why: string[];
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
  const missing: string[] = [], why: string[] = [];
  const said = new Set<string>();
  if (mvLinksOver(project)) messages.push({ level: 'error', text: `Only the first ${MAX_LINKS} links of the file are read` });
  mvLinksOf(project).forEach((link, index) => {
    const { from, to, name } = link;
    if (!from || !to) {
      linkErrors.set(index, `${name}: pick ${!from && !to ? 'FROM and TO' : !from ? 'FROM' : 'TO'}`);
      return;
    }
    const looped = [from, to].find((e) => !intakeOfEnd(e) && loopOfRmu(project, e));
    if (looped) {
      const text = `${looped} is on ${loopOfRmu(project, looped)}: take it off the loop before linking it`;
      linkErrors.set(index, text);
      if (!said.has(text)) messages.push({ level: 'error', text });
      said.add(text);
      return;
    }
    const sameIntake = `${name}: FROM and TO are the same intake`;
    if (from === to) { linkErrors.set(index, intakeOfEnd(from) ? sameIntake : `${name}: FROM and TO are the same RMU`); return; }
    const a = nodeOf(from), b = nodeOf(to);
    if (a === undefined || b === undefined) return;
    if (a === b) { linkErrors.set(index, sameIntake); return; }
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
  if (missing.length) { messages.push({ level: 'error', text: missing.join(' · ') }); why.push(missing.join(' · ')); }

  const closed = joined(nodes.length, links.filter((l) => !l.open)), all = joined(nodes.length, links);
  // Intakes joined by links, closed or open, must be of one voltage.
  const intakes = nodes.flatMap((n, i) => (n.grid ? [{ n, i }] : []));
  for (const group of new Set(intakes.map((e) => all[e.i]))) {
    const here = intakes.filter((e) => all[e.i] === group);
    const other = here.find((e) => e.n.grid!.kv !== here[0].n.grid!.kv);
    if (other) {
      held = true;
      const text = `${here[0].n.name} ${here[0].n.grid!.kv} kV and ${other.n.name} ${other.n.grid!.kv} kV are joined by links: intakes must be the same kV`;
      messages.push({ level: 'error', text });
      why.push(text);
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
  return { nodes, links, messages, linkErrors, held, why, apart, unconfirmed };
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

/** The network with one outage (or none): the links left closed and the nodes still supplied. `use` leaves intakes out
 * as sources (their busbars stay). */
export function meshState(net: MeshNet, out?: MeshCase, use: (node: number) => boolean = () => true): MeshState {
  const gone = out?.kind === 'bus' ? out.node : -1;
  const links = net.links.filter((l, at) => !l.open && l.r !== undefined && !(out?.kind === 'link' && out.at === at) && l.a !== gone && l.b !== gone);
  const sources = net.nodes.flatMap((n, i) => (n.grid && intakeOn(n.grid, n.section) && use(i) && !(out && out.kind !== 'link' && out.node === i) ? [i] : []));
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
  /** Highest and lowest Ik″ (kA). */
  maxKa?: number;
  minKa?: number;
  peakKa?: number;
  /** X/R of the Thevenin impedance behind each. */
  xr?: number;
  xrMin?: number;
  /** The state that gives the lowest. */
  minWhen?: string;
  /** Why there is no highest or no lowest level. */
  noMax?: string;
  noMin?: string;
  /** No running intake is joined to it. */
  dead?: boolean;
}

export interface MeshLevels {
  net: MeshNet;
  /** By node key (an RMU's name; `grid:<id>:A` for an intake). */
  at: Map<string, MeshLevel>;
  /** By position in `net.nodes`, the nodal impedance matrix of each state the minimum was worked in. */
  minStates: { state: MeshState; z: Matrix }[];
  messages: MeshMessage[];
}

/** MV generators, PV, wind and batteries running on an intake: not worked on a mesh. */
const hasMvSources = (project: Project, gridId: string) => mvSourcesOf(project).some((s) => !s.off && mvRatedKva(s) > 0 && mvSourceGridId(project, s) === gridId);

function levelsOf(project: Project, net: MeshNet): Omit<MeshLevels, 'net'> {
  const at = new Map<string, MeshLevel>(), messages: MeshMessage[] = [], minStates: MeshLevels['minStates'] = [];
  const set = (i: number, patch: MeshLevel) => at.set(net.nodes[i].key, { ...at.get(net.nodes[i].key), ...patch });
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
  // Joined by closed links, with their data or not: a part with no running intake or MV source has no supply.
  const group = joined(net.nodes.length, net.links.filter((l) => !l.open));
  const alive = new Set(net.nodes.flatMap((n, i) => (n.grid && (intakeOn(n.grid, n.section) || hasMvSources(project, n.grid.id)) ? [group[i]] : [])));
  net.nodes.forEach((_, i) => { if (!alive.has(group[i])) set(i, { dead: true }); });
  if (net.held) {
    const why = net.why.join(' · ');
    net.nodes.forEach((_, i) => { if (alive.has(group[i])) set(i, { noMax: why, noMin: why }); });
    return { at, messages, minStates };
  }
  // No maximum where a running intake on the part has no fault level, or an intake has MV sources.
  const noMax = new Map<number, string[]>();
  net.nodes.forEach((n, i) => {
    if (!n.grid) return;
    const why = [
      ...(intakeOn(n.grid, n.section) && !intakeZ(n.grid, 'max') ? [`${n.name}: fault level not entered`] : []),
      ...(hasMvSources(project, n.grid.id) ? [`${n.name}: MV generators, PV, wind or batteries are not calculated on a mesh`] : [])
    ];
    if (why.length) noMax.set(group[i], [...(noMax.get(group[i]) ?? []), ...why]);
  });
  const solve = (mode: 'max' | 'min', c?: MeshCase) => {
    // The minimum is that of the grids with a level: an intake without one is left out, as are MV sources.
    const state = meshState(net, c, (i) => mode === 'max' || !!intakeZ(net.nodes[i].grid!, 'min'));
    const inv = invert(meshMatrix(state, (i) => intakeZ(net.nodes[i].grid!, mode) ?? IDEAL, () => (mode === 'min' ? K_THETA_MIN : 1)));
    if (!inv) return;
    if (mode === 'min') minStates.push({ state, z: inv });
    state.live.forEach((i, k) => {
      if (mode === 'max' && noMax.has(group[i])) return;
      const r = inv.re[k * inv.n + k], x = inv.im[k * inv.n + k], z = Math.hypot(r, x), grid = state.sources.find((s) => group[s] === group[i]);
      const kv = grid === undefined ? 0 : net.nodes[grid].grid!.kv;
      const ka = ((mode === 'max' ? C_MV : C_MV_MIN) * kv) / (Math.sqrt(3) * z);
      if (!(z > 0) || !(ka > 0) || !Number.isFinite(ka)) return;
      const xr = r > 0 ? x / r : 1000;
      const was = at.get(net.nodes[i].key);
      if (mode === 'max') set(i, { maxKa: ka, xr, peakKa: peakFactor(r, x) * Math.SQRT2 * ka });
      else if (was?.minKa === undefined || ka < was.minKa) set(i, { minKa: ka, xrMin: xr, minWhen: c ? caseName(net, c) : 'normal' });
    });
  };
  solve('max');
  for (const c of [undefined, ...meshCases(net)]) solve('min', c);
  net.nodes.forEach((n, i) => {
    if (!alive.has(group[i])) return;
    const why = noMax.get(group[i]);
    if (why) set(i, { noMax: why.join(' · ') });
    if (at.get(n.key)?.minKa === undefined) set(i, { noMin: why ? why.join(' · ') : 'no intake with a fault level' });
  });
  return { at, messages, minStates };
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
  const { at, messages, minStates } = levelsOf(project, net);
  // With a coupler open, the level with it closed where that is higher, as for the RMUs on a loop.
  if ((project.gridSources ?? []).some((g) => g.couplerOpen)) {
    const shut = levelsOf({ ...project, gridSources: project.gridSources!.map((g) => ({ ...g, couplerOpen: false })) }, meshNet(project, true)).at;
    for (const n of net.nodes) {
      const was = at.get(n.key) ?? {}, c = shut.get(n.grid ? `grid:${n.grid.id}:A` : n.key);
      if (!c) continue;
      if (c.noMax) { const { maxKa: _m, xr: _x, peakKa: _p, ...rest } = was; at.set(n.key, { ...rest, noMax: c.noMax }); }
      else if (c.maxKa !== undefined && !was.noMax && c.maxKa > (was.maxKa ?? 0)) at.set(n.key, { ...was, maxKa: c.maxKa, xr: c.xr, peakKa: c.peakKa });
    }
  }
  const levels: MeshLevels = { net, at, minStates, messages: [...net.messages, ...messages] };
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
  if (!name || rmuImported(project, name)) return undefined;
  const levels = meshLevels(project);
  const node = levels?.net.nodes.findIndex((n) => n.rmu === name) ?? -1;
  if (!levels || node < 0) return undefined;
  const { net } = levels;
  const group = joined(net.nodes.length, net.links);
  const kv = net.nodes.find((n, i) => n.grid && group[i] === group[node])?.grid!.kv ?? project.gridSources?.[0]?.kv ?? 11;
  const base: LevelSource = { id: `mesh:${name}`, name: `MV mesh at ${name}`, kv };
  const l = levels.at.get(name) ?? {};
  if (l.dead) return { ...base, off: true, dead: true };
  return {
    ...base,
    ...(l.maxKa ? { faultKa: l.maxKa, xr: l.xr } : { noMax: l.noMax ?? 'not given' }),
    ...(l.minKa ? { faultKaMin: l.minKa, xrMin: l.xrMin } : { noMin: l.noMin ?? 'not given' })
  };
}

/** The intake a mesh RMU's voltage is read from: its own `sourceId` when that intake is joined to it, else the first
 * that is. Undefined for any other RMU. */
export function meshIntakeOf(project: Project, rmu: string | undefined): GridSource | undefined {
  const name = rmu?.trim();
  if (!name || !mvLinksOf(project).length) return undefined;
  const net = meshLevels(project)!.net;
  const node = net.nodes.findIndex((n) => n.rmu === name);
  if (node < 0) return undefined;
  const group = joined(net.nodes.length, net.links);
  const ids = net.nodes.flatMap((n, i) => (n.grid && group[i] === group[node] ? [n.grid.id] : []));
  const own = rmuRecord(project, name)?.sourceId;
  const id = own && ids.includes(own) ? own : ids[0];
  return (project.gridSources ?? []).find((g) => g.id === id);
}

/** Why an intake's switchboard has no mesh level. */
export function meshIntakeGap(project: Project, gridId: string): string | undefined {
  const levels = meshLevels(project);
  const l = levels?.at.get(`grid:${gridId}:A`);
  return l?.dead ? 'no MV supply is running' : l?.noMax;
}

/** Why a level behind a mesh supply is missing, as the studies say it; undefined when it is not one or has it. */
export function meshGap(g: GridSource | undefined, mode: 'max' | 'min'): string | undefined {
  const l = g as LevelSource | undefined;
  if (!l?.id.startsWith('mesh:')) return undefined;
  const at = l.id.slice(5);
  if (l.dead) return `no MV supply is running at ${at}`;
  const why = mode === 'min' ? l.noMin : l.noMax;
  return why && `no ${mode === 'min' ? 'minimum' : 'maximum'} MV fault level at ${at} (${why})`;
}

/** The lowest fault level of transformers coupled on their LV side and fed from several mesh RMUs: the impedance behind
 * them together, ohm at `voltageV`, from the mesh's own impedance matrix between those RMUs, in the worst state. */
export function meshGroupMinZ(project: Project, boards: { rmu?: string; z: Z }[], voltageV: number): Z | undefined {
  const levels = meshLevels(project);
  if (!levels) return undefined;
  const { net, minStates } = levels;
  const group = joined(net.nodes.length, net.links.filter((l) => !l.open));
  // Each RMU is referred from the voltage of the mesh it stands on; two meshes of different kV have no off-diagonal terms.
  const on = boards.flatMap((b) => {
    const node = net.nodes.findIndex((n) => n.rmu === b.rmu?.trim());
    const kv = net.nodes.find((n, i) => n.grid && group[i] === group[node])?.grid!.kv;
    return node < 0 || !kv ? [] : [{ node, z: b.z, k: (voltageV / (kv * 1000)) ** 2 }];
  });
  let worst: Z | undefined;
  for (const { state, z } of minStates) {
    const here = on.filter((b) => state.pos[b.node] >= 0);
    if (!here.length) continue;
    const m = matrix(here.length);
    here.forEach((a, i) => here.forEach((b, j) => {
      const at = state.pos[a.node] * z.n + state.pos[b.node];
      m.re[i * m.n + j] = z.re[at] * a.k + (i === j ? a.z.r : 0);
      m.im[i * m.n + j] = z.im[at] * a.k + (i === j ? a.z.x : 0);
    }));
    const y = invert(m);
    if (!y) continue;
    let gr = 0, gi = 0;
    for (let i = 0; i < y.n * y.n; i++) { gr += y.re[i]; gi += y.im[i]; }
    const d = gr * gr + gi * gi;
    if (!(d > 0)) continue;
    const total = { r: gr / d, x: -gi / d };
    if (!worst || Math.hypot(total.r, total.x) > Math.hypot(worst.r, worst.x)) worst = total;
  }
  return worst;
}

/** Whether one outage takes every one of these RMUs off supply: transformers coupled with one on an ordinary supply
 * then leave that one alone on the busbar. */
export function meshCutsAll(project: Project, rmus: string[]): boolean {
  const net = meshLevels(project)?.net;
  if (!net) return false;
  const nodes = rmus.map((r) => net.nodes.findIndex((n) => n.rmu === r.trim())).filter((i) => i >= 0);
  return nodes.length > 0 && meshCases(net).some((c) => { const state = meshState(net, c); return nodes.every((i) => state.pos[i] < 0); });
}

/** The voltages of the meshes, kV: those of the intakes links end on, lowest first. */
export function meshKvs(project: Project): number[] {
  const net = meshLevels(project)?.net;
  const linked = new Set(net?.links.flatMap((l) => [l.a, l.b]));
  const kvs = [...new Set(net?.nodes.flatMap((n, i) => (n.grid && linked.has(i) ? [n.grid.kv] : [])))].sort((a, b) => a - b);
  return kvs.length ? kvs : [net?.nodes.find((n) => n.grid)?.grid!.kv ?? 11];
}

/** What the short circuit report says of transformers coupled on their LV side with one on the mesh. */
export function meshCoupledNote(project: Project): string | undefined {
  const mesh = meshRmuNames(project);
  const coupled = mesh.size && project.boards.some((b) => mesh.has(b.rmu?.trim() ?? '') && parallelGroup(project, b.id).length > 1);
  return coupled ? 'Transformers coupled on their LV side with one behind the MV mesh: the minimum includes the state where an outage leaves one transformer alone on the busbar, which is stricter than for loops and alternate feeders; the maximum is on the safe side.' : undefined;
}

/** One line for the LV results and the short circuit report when a level behind the mesh is missing. */
export function meshLevelNote(project: Project): string | undefined {
  const levels = meshLevels(project);
  if (!levels) return undefined;
  const rmus = levels.net.nodes.flatMap((n) => (n.rmu ? [{ name: n.name, ...levels.at.get(n.key) }] : []));
  const reasons = (xs: (string | undefined)[]) => [...new Set(xs.filter(Boolean))].join(' · ');
  const names = (xs: { name: string }[]) => xs.map((x) => x.name).sort().join(', ');
  const dead = rmus.filter((r) => r.dead), noMax = rmus.filter((r) => r.noMax), noMin = rmus.filter((r) => r.noMin);
  const parts = [
    ...(dead.length ? [`${names(dead)}: no MV supply is running`] : []),
    ...(noMax.length ? [`maximum not given at ${names(noMax)}, MV network taken as infinite there (${reasons(noMax.map((r) => r.noMax))})`] : []),
    ...(noMin.length ? [`no minimum at ${names(noMin)}, so checks that need it are not checked (${reasons(noMin.map((r) => r.noMin))})`] : []),
    ...(noMax.length > noMin.length && !noMin.length ? ['minimum from the grid fault levels that are entered'] : [])
  ];
  return parts.length ? `MV mesh: ${parts.join('; ')}` : undefined;
}

/** The mesh RMU's record ways: its cable ways, and whether any of them is a ring load-break switch. */
export function meshWays(r: Rmu | undefined): { config: string; cable: number; switches: boolean } {
  const config = r?.config?.trim().toUpperCase() || 'RRT';
  const w = rmuWays(config);
  return { config, cable: w.ring, switches: w.ring > (w.breakers ?? 0) };
}
