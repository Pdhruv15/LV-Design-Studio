import type { Feeder, LoadType, Project } from '../types';
import { applyTransformers, mainBoards, planTransformers, withTransformer } from '../model/transformers';
import { applyRecommendation, boardDemandKva, recommend } from './sizing';
import { assess, type LoadAssessment } from './loadAssessment';
import { expectedLumps, reconcileLumps } from './loadAssessmentLumps';
import { LA_LV } from './laTags';
import { groupCategories, rowFigures, type LaGroup, type LaUnitType } from './loadGroups';

/** Load assessment → an MDB with one feeder per load category and per
 * custom load: connected kW and diversity as loadKw / demandFactor, the
 * assessment's power factor. A
 * category partly on the standby generator is split into a normal and an
 * essential feeder so the generator demand matches the assessment; fire and
 * life-safety plant gets a feeder per item (essential, demand factor 1 — the
 * generator sizing counts loadKw × demand factor). */

export interface LaFeederItem { key: string; label: string; kw: number; demandFactor: number; loadType: LoadType; essential?: boolean; /** Group sheets: the category's own power factor. */ powerFactor?: number; /** Runs on the generator only (fire and life safety): not in the assessment's normal demand. */ life?: true }

const LOAD_TYPE: Record<string, LoadType> = { ltg: 'lighting', pwr: 'sockets', hvac: 'hvac', dhw: 'general', cook: 'general', lift: 'motor', pump: 'motor', ev: 'ev', spec: 'general' };
/** The load type of a group sheet item or custom load, from the words of its name, else of its group's name. */
const TYPE_WORDS: [RegExp, LoadType][] = [
  [/light/, 'lighting'],
  [/\bfire\b.*\bpump|\bpump.*\bfire\b/, 'fire-pump'],
  [/jockey|pressuri[sz]ation|smoke|\bfans?\b|\bpumps?\b|\blifts?\b|elevator|escalator|\bmotors?\b|compressor/, 'motor'],
  [/socket/, 'sockets'], [/\bev\b|charger|charging/, 'ev'],
  [/hvac|air.?con|\ba\/?c\b|chiller|\bfcus?\b|\bahus?\b|cooling|ventilation/, 'hvac']
];
export function loadTypeOfName(label: string): LoadType {
  const of = (t: string) => /jockey/.test(t) ? 'motor' : TYPE_WORDS.find(([re]) => re.test(t))?.[1];
  const t = label.toLowerCase();
  return of(t.slice(t.lastIndexOf(': ') + 1)) ?? of(t) ?? 'general';
}

const round = (x: number) => Math.round(x * 100) / 100;

export function assessmentFeeders(a: LoadAssessment): LaFeederItem[] {
  const out: LaFeederItem[] = [];
  const units = (a.groups ?? []).filter((g) => g.kind === 'units');
  const inUnits = new Set(units.flatMap((g) => groupCategories([g]).map((c) => c.key)));
  for (const g of units) for (const t of g.types) out.push(...unitFeeders(t, g, (a.groups?.length ?? 0) > 1));
  for (const c of assess(a).categories) {
    if (inUnits.has(c.key)) continue;
    if (c.key === 'life') {
      const f = a.factors;
      out.push({ key: 'fire', label: 'Fire pump (electric)', kw: f.firePumpKw, demandFactor: 1, loadType: 'fire-pump', essential: true });
      out.push({ key: 'jockey', label: 'Jockey pump', kw: f.jockeyKw, demandFactor: 1, loadType: 'motor', essential: true });
      if (a.floors > 4) for (const n of [1, 2]) out.push({ key: `stair${n}`, label: `Stair pressurisation fan ${n}`, kw: f.stairFanKw, demandFactor: 1, loadType: 'motor', essential: true });
      continue;
    }
    const custom = c.key.startsWith('custom:');
    const key = custom ? `c-${c.key.slice(7)}` : c.key;
    const loadType = custom ? loadTypeOfName(c.label) : LOAD_TYPE[c.key] ?? 'general';
    const share = Math.min(1, Math.max(0, c.generatorShare));
    // Diversity 0 = on the generator only: one essential feeder whose demand is what the generator carries.
    if (custom && !c.diversity && share > 0) {
      out.push({ key, label: c.label, kw: round(c.connectedKw), demandFactor: share, loadType, essential: true, life: true, ...(c.powerFactor ? { powerFactor: c.powerFactor } : {}) });
      continue;
    }
    const normal = c.connectedKw * (1 - share), ess = c.connectedKw * share;
    if (normal > 1e-6) out.push({ key, label: c.label, kw: round(normal), demandFactor: c.diversity, loadType, ...(c.powerFactor ? { powerFactor: c.powerFactor } : {}) });
    if (ess > 1e-6) out.push({ key: share < 1 ? `${key}-e` : key, label: share < 1 ? `${c.label} (essential)` : c.label, kw: round(ess), demandFactor: c.diversity, loadType, essential: true, ...(c.powerFactor ? { powerFactor: c.powerFactor } : {}) });
  }
  return out.filter((x) => x.kw > 0);
}

/** A unit type of a group sheet (all its villas, flats…) as one feeder, not one per load inside it: the part on the
 * generator apart, and so its fire-only loads. */
function unitFeeders(t: LaUnitType, g: LaGroup, several: boolean): LaFeederItem[] {
  const sums = { n: [0, 0, 0], e: [0, 0, 0], g: [0, 0, 0] }, q = Math.max(0, t.qty || 0);
  const put = (k: keyof typeof sums, kw: number, pf: number, demand: number) => { const x = sums[k]; x[0] += kw * q; x[1] += (kw / pf) * q; x[2] += demand * q; };
  for (const r of t.rows) {
    const f = rowFigures(r, g), share = Math.min(1, Math.max(0, (r.essentialPct ?? 0) / 100));
    if (!f.df) { put('g', f.kw * f.uf * share, f.pf, f.kw * f.uf * share); continue; }
    put('n', f.kw * (1 - share), f.pf, f.demandKw * (1 - share));
    put('e', f.kw * share, f.pf, f.demandKw * share);
  }
  const label = !t.label ? g.name : several ? `${g.name}: ${t.label}` : t.label;
  const item = (k: keyof typeof sums, extra: Partial<LaFeederItem>, name = label): LaFeederItem => {
    const [kw, kva, demand] = sums[k];
    return { key: `c-${g.id}-${t.id}${k === 'n' ? '' : `-${k}`}`, label: name, kw: round(kw), demandFactor: kw > 0 ? Math.round((demand / kw) * 10000) / 10000 : 0, loadType: 'general', ...(kva > 0 ? { powerFactor: Math.round((kw / kva) * 1000) / 1000 } : {}), ...extra };
  };
  return [item('n', {}), item('e', { essential: true }, sums.n[0] > 0 ? `${label} (essential)` : label), item('g', { essential: true, life: true })];
}

/** Board.generated of the MDBs this command makes. */
export const LA_MDB = 'la:mdb';
export { LA_LV };
/** A board the load assessment made. */
export const isLaBoard = (b: { generated?: string }): boolean => b.generated === LA_MDB || !!b.generated?.startsWith(LA_LV);

const isLife = (it: LaFeederItem) => !!it.life || it.key === 'fire' || it.key === 'jockey' || it.key.startsWith('stair');
const demandKw = (xs: LaFeederItem[]) => xs.reduce((s, x) => s + x.kw * x.demandFactor, 0);

/** The feeders over `n` boards with their demand (loadKw × demand factor)
 * balanced: groups largest first onto the least-loaded board. A category's
 * normal and essential feeders are one group, and so are all the fire &
 * life-safety feeders. Each board keeps the assessment's feeder order. */
export function spreadFeeders(items: LaFeederItem[], n: number): LaFeederItem[][] {
  const groups = new Map<string, LaFeederItem[]>();
  for (const it of items) { const g = isLife(it) ? 'life' : it.key.replace(/-e$/, ''); groups.set(g, [...(groups.get(g) ?? []), it]); }
  const boards = Array.from({ length: Math.max(1, n) }, () => [] as LaFeederItem[]);
  const load = boards.map(() => 0);
  for (const g of [...groups.values()].sort((x, y) => demandKw(y) - demandKw(x))) {
    const i = load.indexOf(Math.min(...load));
    boards[i].push(...g);
    load[i] += demandKw(g);
  }
  const order = new Map(items.map((x, i) => [x, i]));
  return boards.map((b) => b.sort((x, y) => order.get(x)! - order.get(y)!));
}

export interface LaMdbResult {
  project: Project;
  boardId: string; // the first board
  boardIds: string[]; // the boards the feeders went on
  created: boolean; // a new board was made
  createdIds: string[];
  unused: string[]; // boards made by an earlier run that the assessment no longer needs (their assessment feeders removed)
  added: number; // feeders left on the boards
  designedKw: number; // kW the lumps were reduced by for loads already designed
  replaced: number;
  loading: { boardId: string; pct: number }[]; // transformer loading, demand kVA / kVA
}

/** Adds the assessment's feeders to `boardId` (a main board). When it is
 * undefined they go on one MDB per duty transformer, each with the
 * assessment's transformer, demand balanced over them (spreadFeeders). The
 * MDBs are tagged generated: 'la:mdb': a re-run reuses them (transformer updated to
 * the assessment's), makes more when more are needed and leaves the spare
 * ones in place with their assessment feeders removed. Feeders made earlier by
 * this command (fromRoom "la:…") on those boards are replaced; your own are kept. */
export function createMdbFromAssessment(project: Project, a: LoadAssessment, boardId?: string): LaMdbResult {
  const r = assess(a);
  const voltage = a.supply.voltage || project.voltageV;
  const pf = a.supply.pf > 0 && a.supply.pf <= 1 ? a.supply.pf : 0.9;
  let p = project;
  let ids: string[], unused: string[] = [], createdIds: string[] = [];
  if (boardId && p.boards.some((b) => b.id === boardId)) ids = [boardId];
  else {
    const n = Math.max(1, r.tx?.duty ?? 1), kva = r.tx?.kva;
    const earlier = mainBoards(p).filter((b) => b.generated === LA_MDB).map((b) => b.id);
    ids = earlier.slice(0, n);
    unused = earlier.slice(n);
    p = { ...p, boards: p.boards.map((b) => (ids.includes(b.id) ? withTransformer(b, kva, voltage) : b)) };
    if (ids.length < n) {
      const plan = planTransformers(p, Array.from({ length: n - ids.length }, () => ({ kva: kva ?? 0 })), false);
      p = applyTransformers(p, { ...plan, boards: plan.boards.map((b) => ({ ...withTransformer(b, kva, voltage), name: 'Main Distribution Board', generated: LA_MDB })) });
      createdIds = plan.boards.map((b) => b.id);
      ids = [...ids, ...createdIds];
    }
  }
  const cleared = new Set([...ids, ...unused]);
  const mine = (f: Feeder) => cleared.has(f.boardId) && !!f.fromRoom?.startsWith('la:');
  const replaced = p.feeders.filter(mine).length;
  p = { ...p, feeders: p.feeders.filter((f) => !mine(f)) };
  let added = 0;
  const lump = (f: Feeder) => ids.includes(f.boardId) && !!f.fromRoom?.startsWith('la:');
  const spread = spreadFeeders(assessmentFeeders(a), ids.length);
  ids.forEach((id, bi) => {
    for (const it of spread[bi]) {
      const base = a.groups?.length ? `${id}-F` : `${id}-LA-${it.key.toUpperCase()}`, used = (x: string) => p.feeders.some((f) => f.id === x) || p.boards.some((b) => b.id === x);
      let fid = a.groups?.length ? `${base}1` : base;
      for (let n = 2; used(fid); n++) fid = a.groups?.length ? `${base}${n}` : `${base}-${n}`;
      const motor = it.loadType === 'motor' || it.loadType === 'fire-pump';
      const f: Feeder = {
        id: fid, boardId: id, name: it.label, loadKw: it.kw, demandFactor: it.demandFactor,
        powerFactor: it.powerFactor ?? pf, lengthM: 40, cableCsaMm2: 6, cores: 4, breakerRatingA: 32, breakerIcuKa: 25,
        loadType: it.loadType, essential: it.essential || undefined, localIsolator: motor || undefined,
        fromRoom: `la:${it.key}`
      };
      const tmp = { ...p, feeders: [...p.feeders, f] };
      p = { ...tmp, feeders: tmp.feeders.map((x) => (x.id === f.id ? applyRecommendation(f, recommend(tmp, f, 'optimise')) : x)) };
      added++;
    }
  });
  const lumpKw = (q: Project) => q.feeders.filter(lump).reduce((s, f) => s + f.loadKw, 0);
  const before = lumpKw(p);
  p = reconcileLumps(p, a).project;
  added = p.feeders.filter(lump).length;
  const designedKw = before - lumpKw(p);
  const loading = ids.flatMap((id) => {
    const kva = p.boards.find((b) => b.id === id)?.sourceKva;
    return kva ? [{ boardId: id, pct: (boardDemandKva(p, id) / kva) * 100 }] : [];
  });
  return { project: p, boardId: ids[0], boardIds: ids, created: createdIds.length > 0, createdIds, unused, added, designedKw, replaced, loading };
}

export interface LaMdbStep {
  boards: string[];
  inStep: boolean;
  feedersDemandKw: number; // what the feeders add up to
  assessmentDemandKw: number; // the assessment's sum of demands
  expectedDemandKw: number; // what the feeders should add up to: the assessment's less the loads already designed
}

/** The boards that hold the assessment's feeders, and whether those feeders still equal what the assessment gives now. Undefined when there are none. */
export function mdbStep(project: Project, a: LoadAssessment): LaMdbStep | undefined {
  const la = project.feeders.filter((f) => f.fromRoom?.startsWith('la:'));
  if (!la.length) return undefined;
  const ids = new Set(la.map((f) => f.boardId));
  const boards = project.boards.filter((b) => ids.has(b.id));
  const items = expectedLumps(project, a);
  const byKey = new Map(items.map((it) => [it.key, it]));
  const keys = new Set(la.map((f) => f.fromRoom!.slice(3)));
  let inStep = la.every((f) => { const it = byKey.get(f.fromRoom!.slice(3)); return !!it && Math.abs(f.loadKw - it.kw) < 0.01 && Math.abs(f.demandFactor - it.demandFactor) < 1e-6; })
    && items.every((it) => keys.has(it.key));
  const r = assess(a);
  const mdbs = boards.filter((b) => b.generated === LA_MDB);
  if (inStep && r.tx && mdbs.length) inStep = mdbs.length === r.tx.duty && mdbs.every((b) => b.sourceKva === r.tx!.kva);
  const life = new Set(assessmentFeeders(a).filter(isLife).map((it) => it.key));
  const feedersDemandKw = la.filter((f) => { const k = f.fromRoom!.slice(3); return !(life.has(k) || k === 'fire' || k === 'jockey' || k.startsWith('stair')); }).reduce((s, f) => s + f.loadKw * f.demandFactor, 0);
  const expectedDemandKw = items.filter((it) => !isLife(it)).reduce((s, it) => s + it.kw * it.demandFactor, 0);
  return { boards: boards.map((b) => b.id), inStep, feedersDemandKw, assessmentDemandKw: r.sumDemandKw, expectedDemandKw };
}
