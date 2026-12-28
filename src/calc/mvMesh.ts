import type { Project } from '../types';
import { mvLinksOf } from '../model/mvMesh';
import { mainBoards } from '../model/transformers';
import { boardTotals } from './summary';
import { ALUMINIUM_ALPHA, COPPER_ALPHA } from './cableFamily';
import { rmuRecord } from './hvSupply';
import { rmuChecks } from './mvChecks';
import { gridFaultMva } from './electrical';
import { invert, type Z } from './mvMeshNodal';
import { caseName, IDEAL, intakeZ, joined, meshCases, meshLevels, meshMatrix, meshState, meshWays, type MeshCase, type MeshLevels, type MeshMessage, type MeshNet, type MeshState } from './mvMeshLevels';

/** The MV mesh worked: the current in every link and the voltage at every RMU, with all closed links in and with one
 * link, one intake's supply or one intake's busbar out at a time.
 *
 * Loads are constant kVA (each RMU's boards at their maximum demand, else their transformer rating at power factor 0.9),
 * cables at 90 °C, and each intake an equal voltage, U / √3 at 0°, behind the impedance of its maximum fault level. */

/** Conductor temperature of the load flow, °C, as for the cable sections of a loop. */
const LOAD_TEMP_C = 90;
const PF_RATING = 0.9;
/** An extra outage current or voltage counts from this much worse than normal (A, V). */
const WORSE_A = 0.05, WORSE_V = 0.5;
const MAX_STEPS = 100;

export type MeshSeverity = 'ok' | 'warn' | 'bad' | 'note' | 'none';
export interface MeshStatus { text: string; severity: MeshSeverity }

export interface MeshLinkResult {
  index: number;
  normalA?: number;
  /** The end the current flows to. */
  toward?: string;
  worstA?: number;
  when?: string;
  pct?: number;
  status: MeshStatus;
}

export interface MeshRmuResult {
  name: string;
  config: string;
  vNormal?: number;
  vWorst?: number;
  vWhen?: string;
  maxKa?: number;
  ratedKa?: number;
  minKa?: number;
  minWhen?: string;
  status: MeshStatus;
}

export interface MeshIntakeResult {
  gridId: string;
  /** The id, with its bus section while the coupler is open. */
  name: string;
  /** The id and the source's name. */
  label: string;
  ownKa?: number;
  maxKa?: number;
  minKa?: number;
  peakKa?: number;
  ratedKa?: number;
  vPct?: number;
  currentA?: number;
}

export interface MvMesh {
  levels: MeshLevels;
  links: MeshLinkResult[];
  rmus: MeshRmuResult[];
  intakes: MeshIntakeResult[];
  /** Said above the tables, and notes under them. */
  messages: MeshMessage[];
  unconfirmed: boolean;
}

/** The load on an RMU, kW and kvar. */
function rmuLoad(project: Project, name: string): { kw: number; kvar: number } {
  let kw = 0, kvar = 0;
  for (const b of mainBoards(project)) {
    if (b.rmu?.trim() !== name || b.supply) continue;
    const t = boardTotals(project, b.id);
    if (Math.hypot(t.demandKw, t.demandKvar) > 0) { kw += t.demandKw; kvar += t.demandKvar; }
    else if (b.sourceKva && b.sourceKva > 0) { kw += b.sourceKva * PF_RATING; kvar += b.sourceKva * Math.sqrt(1 - PF_RATING ** 2); }
  }
  return { kw, kvar };
}

/** A link's cable resistance at the load flow's temperature, against 20 °C. */
const atLoadTemp = (l: MeshNet['links'][number]) => 1 + (l.link.metal === 'al' ? ALUMINIUM_ALPHA : COPPER_ALPHA) * (LOAD_TEMP_C - 20);

interface Flow { state: MeshState; re: number[]; im: number[] }

/** The load flow of one state: V = Z (I of the intakes − conj(S / V)) repeated until it settles. */
function flow(net: MeshNet, state: MeshState, loads: { kw: number; kvar: number }[], kv: number[], zs: (i: number) => Z): Flow | undefined {
  const inv = invert(meshMatrix(state, zs, atLoadTemp));
  if (!inv) return undefined;
  const n = state.live.length;
  const e = state.live.map((i) => (kv[i] * 1000) / Math.sqrt(3));
  const srcRe = new Array<number>(n).fill(0), srcIm = new Array<number>(n).fill(0);
  for (const i of state.sources) {
    const k = state.pos[i];
    if (k < 0) continue;
    const z = zs(i), d = z.r * z.r + z.x * z.x;
    srcRe[k] += (e[k] * z.r) / d; srcIm[k] -= (e[k] * z.x) / d;
  }
  let re = [...e], im = new Array<number>(n).fill(0);
  let moved = Infinity;
  for (let step = 0; step < MAX_STEPS; step++) {
    const jr = [...srcRe], ji = [...srcIm];
    state.live.forEach((node, k) => {
      const s = loads[node], v2 = re[k] * re[k] + im[k] * im[k];
      if (!s.kw && !s.kvar) return;
      // conj(S / V) = (P V + j (P Vi − Q Vr)) / |V|², per phase.
      const p = (s.kw * 1000) / 3, q = (s.kvar * 1000) / 3;
      jr[k] -= (p * re[k] + q * im[k]) / v2;
      ji[k] -= (p * im[k] - q * re[k]) / v2;
    });
    const nr = new Array<number>(n).fill(0), ni = new Array<number>(n).fill(0);
    for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) {
      const a = inv.re[i * n + j], b = inv.im[i * n + j];
      nr[i] += a * jr[j] - b * ji[j]; ni[i] += a * ji[j] + b * jr[j];
    }
    moved = 0;
    for (let k = 0; k < n; k++) {
      moved = Math.max(moved, Math.hypot(nr[k] - re[k], ni[k] - im[k]) / e[k]);
      // Below half voltage there is no working solution.
      if (!(Math.hypot(nr[k], ni[k]) > e[k] / 2)) return undefined;
    }
    re = nr; im = ni;
    // Tight, as a link of a few metres turns a small voltage error into amperes.
    if (moved < 1e-12) return { state, re, im };
  }
  // Rounding can keep a very short link from the tight figure: settled all the same.
  return moved < 1e-9 ? { state, re, im } : undefined;
}

/** The current of a link in a flow, A, from its FROM end to its TO end. Zero when not in. */
function linkCurrent(f: Flow, l: MeshNet['links'][number]): { a: number; re: number; im: number } {
  if (!f.state.links.includes(l)) return { a: 0, re: 0, im: 0 };
  const i = f.state.pos[l.a], j = f.state.pos[l.b];
  const dr = f.re[i] - f.re[j], di = f.im[i] - f.im[j];
  const r = (l.r! * atLoadTemp(l) * l.link.lengthM!) / 1000, x = (l.x! * l.link.lengthM!) / 1000, d = r * r + x * x;
  const re = (dr * r + di * x) / d, im = (di * r - dr * x) / d;
  return { a: Math.hypot(re, im), re, im };
}

function workMesh(project: Project, levels: MeshLevels): MvMesh {
  const { net } = levels;
  const messages = [...levels.messages];
  const stored = mvLinksOf(project);
  const loads = net.nodes.map((n) => (n.rmu ? rmuLoad(project, n.rmu) : { kw: 0, kvar: 0 }));
  // Each node's voltage: that of an intake its links reach.
  const group = joined(net.nodes.length, net.links);
  const kv = net.nodes.map((_, i) => net.nodes.find((n, j) => n.grid && group[j] === group[i])?.grid!.kv ?? 11);
  const zs = (i: number): Z => (gridFaultMva(net.nodes[i].grid!) ? intakeZ(net.nodes[i].grid!, 'max') : undefined) ?? IDEAL;
  let normal: Flow | undefined;
  const runs: { c: MeshCase; f: Flow }[] = [];
  if (!net.held) {
    normal = flow(net, meshState(net), loads, kv, zs);
    const failed: string[] = [];
    for (const c of normal ? meshCases(net) : []) {
      const f = flow(net, meshState(net, c), loads, kv, zs);
      if (f) runs.push({ c, f });
      else failed.push(caseName(net, c));
    }
    if (!normal) messages.push({ level: 'error', text: 'Load flow does not converge: check the loads and the cable data' });
    else if (failed.length) messages.push({ level: 'error', text: `Load flow does not converge with ${failed.join(', ')}: ${failed.length > 1 ? 'those outages are' : 'that outage is'} left out of the worst figures` });
  }

  // Why the load flow gives nothing at a node.
  const noFlow = (node: number) => (net.held ? net.why.join(' · ') : levels.at.get(net.nodes[node].key)?.dead ? 'no MV supply' : 'load flow not worked');
  const checks = new Map(rmuChecks(project).map((c) => [c.rmu, c]));
  const links = new Map<number, number[]>();
  net.links.forEach((l, k) => { for (const n of [l.a, l.b]) { links.set(n, [...(links.get(n) ?? []), k]); } });
  const ways = new Map(net.nodes.flatMap((n) => (n.rmu ? [[n.rmu, meshWays(rmuRecord(project, n.rmu))] as const] : [])));

  const linkResults: MeshLinkResult[] = stored.map((link, index) => {
    const error = net.linkErrors.get(index);
    const l = net.links.find((x) => x.index === index);
    const out: MeshLinkResult = { index, status: { text: '—', severity: 'none' } };
    if (error) return { ...out, status: { text: error, severity: 'bad' } };
    if (!l) return out;
    const ringEnd = [l.a, l.b].map((n) => net.nodes[n].rmu).find((r) => r && ways.get(r)!.switches);
    const wrong = ringEnd ? `${link.name}: breakers and protection needed at both ends: ${ringEnd} has ring switches (R)`
      : link.ends === 'switches' && !l.open ? `${link.name}: load-break switches cannot clear a fault in a mesh` : undefined;
    let worst: MeshStatus | undefined;
    if (normal && !l.open && normal.state.links.includes(l)) {
      const now = linkCurrent(normal, l);
      let worstA = now.a, when = 'normal';
      for (const { c, f } of runs) { const a = linkCurrent(f, l).a; if (a > worstA + WORSE_A) { worstA = a; when = caseName(net, c); } }
      Object.assign(out, { normalA: now.a, toward: net.nodes[now.re >= 0 ? l.b : l.a].name, worstA, when });
      const with_ = when === 'normal' ? '' : ` with ${when}`;
      if (!link.ratedA) worst = { text: 'rating missing', severity: 'warn' };
      else {
        const pct = (worstA / link.ratedA) * 100;
        out.pct = pct;
        if (pct > 100) worst = { text: `over rating${with_} (${pct.toFixed(1)} %)`, severity: 'bad' };
        else if (pct > 80) worst = { text: `near rating${with_} (${pct.toFixed(1)} %)`, severity: 'warn' };
        else worst = { text: '✓', severity: 'ok' };
      }
    } else if (!link.ratedA && !l.open) worst = { text: 'rating missing', severity: 'warn' };
    if (wrong) out.status = { text: wrong, severity: 'bad' };
    else if (l.open) out.status = { text: 'N/O', severity: 'note' };
    else if (worst) out.status = worst;
    else out.status = { text: `— ${noFlow(l.a)}`, severity: 'none' };
    return out;
  });

  const rmuResults: MeshRmuResult[] = net.nodes.flatMap((node, i): MeshRmuResult[] => {
    if (!node.rmu) return [];
    const name = node.rmu, w = ways.get(name)!, level = levels.at.get(name);
    const rated = rmuRecord(project, name)?.ikKa;
    const out: MeshRmuResult = { name, config: w.config, ...(rated ? { ratedKa: rated } : {}), ...(level?.maxKa ? { maxKa: level.maxKa, minKa: level.minKa, minWhen: level.minWhen } : {}), status: { text: '✓', severity: 'ok' } };
    const supplied = meshState(net).pos[i] >= 0;
    if (normal && supplied) {
      const volts = (f: Flow) => { const k = f.state.pos[i]; return k < 0 ? undefined : Math.hypot(f.re[k], f.im[k]); };
      const e = (kv[i] * 1000) / Math.sqrt(3), now = volts(normal)!;
      let low = now, when = 'normal';
      for (const { c, f } of runs) { const v = volts(f); if (v !== undefined && v < low - WORSE_V) { low = v; when = caseName(net, c); } }
      Object.assign(out, { vNormal: (now / e) * 100, vWorst: (low / e) * 100, vWhen: when });
    }
    const mine = links.get(i) ?? [];
    const own = checks.get(name)?.checks ?? [];
    const failed = own.find((c) => c.status === 'bad');
    const warned = own.find((c) => c.status === 'warn');
    const said = (label: string, text: string) => (label === 'Short-time rating' ? 'kA rating below the fault' : label === 'Rated voltage' ? 'kV below the supply' : label === 'Tee-off ways' ? 'too many tee-offs used' : text);
    if (net.apart.has(i)) out.status = { text: '—', severity: 'none' };
    else if (!supplied && !net.held) out.status = { text: `${name} has no supply: cut off from every intake`, severity: 'bad' };
    else if (mine.length > w.cable) out.status = { text: `${name}: ${mine.length} cable links on ${w.cable} breaker ways (${w.config})`, severity: 'bad' };
    else if (failed) out.status = { text: said(failed.label, failed.text), severity: 'bad' };
    else if (mine.length === 1) out.status = { text: `${name}: one link only (${net.links[mine[0]].link.name}): cut off when it is out`, severity: 'warn' };
    else if (warned) out.status = { text: said(warned.label, warned.text), severity: 'warn' };
    else if (!supplied || net.held || out.vNormal === undefined) out.status = { text: `— ${noFlow(i)}`, severity: 'none' };
    else if (level?.maxKa === undefined) out.status = { text: `— fault level not given: ${level?.noMax ?? ''}`, severity: 'none' };
    return [out];
  });
  rmuResults.sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true }));

  const state = meshState(net);
  const intakeResults: MeshIntakeResult[] = net.nodes.flatMap((node, i): MeshIntakeResult[] => {
    if (!node.grid) return [];
    const g = node.grid, level = levels.at.get(node.key), s = gridFaultMva(g);
    let currentA: number | undefined, vPct: number | undefined;
    const k = normal?.state.pos[i] ?? -1;
    if (normal && k >= 0) {
      const e = (g.kv * 1000) / Math.sqrt(3);
      vPct = (Math.hypot(normal.re[k], normal.im[k]) / e) * 100;
      if (state.sources.includes(i)) {
        // What leaves through this intake's links.
        let re = 0, im = 0;
        for (const l of normal.state.links) {
          if (l.a !== i && l.b !== i) continue;
          const c = linkCurrent(normal, l), sign = l.a === i ? 1 : -1;
          re += sign * c.re; im += sign * c.im;
        }
        currentA = Math.hypot(re, im);
      }
    }
    return [{
      gridId: g.id, name: node.name, label: `${node.name}${g.name && g.name !== node.name ? ` ${g.name}` : ''}`,
      ...(s && !g.off && node.section !== 'B' ? { ownKa: s / (Math.sqrt(3) * g.kv) } : {}),
      ...(level?.maxKa ? { maxKa: level.maxKa, minKa: level.minKa, peakKa: level.peakKa } : {}),
      ...(g.mvSwbKa && g.mvSwbKa > 0 ? { ratedKa: g.mvSwbKa } : {}), vPct, currentA
    }];
  });
  intakeResults.sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true }));
  return { levels, links: linkResults, rmus: rmuResults, intakes: intakeResults, messages, unconfirmed: net.unconfirmed };
}

const cache = new WeakMap<Project, MvMesh>();

/** The mesh of a project, worked once per project value. Undefined with no links. */
export function mvMesh(project: Project): MvMesh | undefined {
  const levels = meshLevels(project);
  if (!levels) return undefined;
  let out = cache.get(project);
  if (!out) cache.set(project, (out = workMesh(project, levels)));
  return out;
}
