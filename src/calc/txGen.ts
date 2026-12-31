import { riserShare } from './riserShare';
import { dutyOf, fireLoad, normalKw } from './circuitDuty';
import { generatorBoards } from '../model/generatorSets';
import type { Board, Feeder, Project } from '../types';
import { lvSupplied, settingsOf } from '../types';
import { boardsInSupplyOrder, boardTotals } from './summary';
import { DEFAULT_TRANSFORMER_XR, faultCurrentKA, gridImpedance, parallelGroup, parallelZ, transformerImpedance, transformerZ, type Impedance, supplyFor } from './electrical';
import { switchedOnBoard } from './capSwitching';
import { STANDARD_BREAKER_A, chooseGenerator, isEssential, standbyBoards, transformerBreakerA, type GeneratorChoice } from './sizing';
import { catalogueTxKva, DEWA_TX_KVA, TX_SIZE_LISTS, txSizeList, typicalImpedancePct, type TxSizeList } from './sizeLists';
import { assess, laSizeList } from './loadAssessment';
import { GENERATOR_XD_TRANSIENT_PCT, isMotor, MOTOR_START_DIP_LIMIT_PCT, motorStartDipPct, runningKva, startingKva } from './motor';
import { planPfc, subtree } from './pfc';

/** Transformer and standby generator sizing, done at board level:
 *  - a transformer per main board (the ones chosen), with duty / standby
 *    (2 × 100 %) and bus-coupler outage checks, and what the chosen size
 *    means at the MDB: full-load current, ACB, LV fault level, regulation;
 *  - the generator from whole boards (or a share of one) instead of a list
 *    of every circuit, with the largest motor starting last on top of the
 *    running load. */

export interface TxGenPlan {
  /** Main boards to size (empty = all). */
  txBoards: string[];
  /** The list the sizes come from (src/calc/sizeLists.ts). 'iec' was stored by earlier versions: the catalogue when it has sizes, else the market standard sizes. */
  sizeList: TxSizeList | 'iec';
  /** Main boards with two transformers, each carrying the whole load (duty / standby). */
  n1: string[];
  /** Take the planned PF correction (Power factor page) off the demand. */
  includePfc: boolean;
  /** On a bus-coupler outage, the healthy transformer may run up to this % of its rating. */
  emergencyLoadingPct: number;
  /** Boards on the generator, with the share of their load (100 = all of it). */
  genBoards: Record<string, number>;
  /** The settings of the load assessment and the space plan the user kept as they are: no notice until they change. */
  kept?: string;
}

export const TXGEN_DEFAULTS: TxGenPlan = { txBoards: [], sizeList: 'dewa', n1: [], includePfc: true, emergencyLoadingPct: 100, genBoards: {} };
export const txGenPlanOf = (p: Project): TxGenPlan => ({ ...TXGEN_DEFAULTS, ...p.txGen, genBoards: { ...p.txGen?.genBoards } });

export const DEWA_TRANSFORMER_KVA = DEWA_TX_KVA;
const SQRT3 = Math.sqrt(3);
const nextStd = (list: number[], v: number) => list.find((x) => x >= v - 1e-9);
/** The plan's size list, with the earlier 'iec' read as it behaved: the catalogue when it has sizes, else the market standard sizes. */
export const txGenSizeList = (plan: TxGenPlan): TxSizeList => (plan.sizeList === 'iec' ? (catalogueTxKva().length ? 'catalogue' : 'market') : plan.sizeList);
export const sizesOf = (plan: TxGenPlan) => txSizeList(txGenSizeList(plan));
/** The project's transformer sizes: the list Tx & Gen sizing uses (DEWA unless changed there), so the MV side offers what the study recommends from. */
export const projectTxSizes = (project: Project): number[] => sizesOf(txGenPlanOf(project));

export { typicalImpedancePct };

export interface TxChecks {
  kva: number;
  impedancePct: number;
  flcA: number; // full-load current, LV side
  acbA?: number; // incomer ACB / main breaker, next standard ≥ FLC; undefined when no listed rating carries it
  faultKa: number; // LV busbar, behind the grid source's impedance (infinite MV network without one)
  regulationPct: number; // at the design demand and PF
  busbarA?: number;
  busbarOk?: boolean;
  minIcuKa?: number; // lowest breaking capacity of the MDB's breakers
  icuOk?: boolean;
}

export interface TxRow {
  board: Board;
  demandKw: number;
  demandKvar: number;
  pfcKvar: number; // planned capacitors' switched kvar taken off (installed rating may be larger)
  demandKva: number;
  pf: number;
  designKva: number;
  n1: boolean;
  /** Transformers needed when the design is above the largest standard size. */
  split: number;
  recommendedKva?: number;
  installedKva?: number;
  loadingPct?: number; // demand ÷ installed
  adequate?: boolean;
  /** For the recommended size (or the installed one when there's no recommendation). */
  checks?: TxChecks;
  /** Bus coupler: the other transformer out, this one carries both. */
  outage?: { with: string; kva: number; pctOfRecommended?: number; ok: boolean };
  /** Standby transformer: this board's transformer out, the standby carries its demand. */
  standby?: { id: string; kva: number; demandKva: number; pct: number; ok: boolean };
  /** One level down: what the demand is made of. */
  /** Fire-only loads below: the load in a fire (kVA) and its share of the rating (recommended, else installed), %. */
  fire?: { fireKw: number; kva: number; pct?: number; ok: boolean };
  breakdown: { id: string; label: string; kva: number }[];
}

/** `parallelWith`: the other transformers on the busbar through closed couplers, which add to the fault. */
export function transformerChecks(project: Project, board: Board, kva: number, demandKva: number, pf: number, impedancePct = typicalImpedancePct(kva), parallelWith: Impedance[] = []): TxChecks {
  const xr = board.sourceXr ?? DEFAULT_TRANSFORMER_XR;
  const flcA = (kva * 1000) / (SQRT3 * project.voltageV);
  const acbA = transformerBreakerA(kva, project.voltageV);
  const own = transformerImpedance(kva, impedancePct, project.voltageV, xr);
  const zt = parallelWith.length ? parallelZ([own, ...parallelWith]) : own;
  const zq = gridImpedance(supplyFor(project, board, 'max'), project.voltageV); // transformers in parallel taken on one grid source
  const faultKa = faultCurrentKA(zq ? { r: zt.r + zq.r, x: zt.x + zq.x } : zt, project.voltageV);
  const ur = impedancePct / Math.sqrt(1 + xr * xr);
  const ux = ur * xr;
  const load = demandKva / kva;
  const regulationPct = load * (ur * pf + ux * Math.sin(Math.acos(Math.min(pf, 1))));
  const icus = project.feeders.filter((f) => f.boardId === board.id && f.breakerIcuKa).map((f) => f.breakerIcuKa!);
  const minIcuKa = icus.length ? Math.min(...icus) : undefined;
  return {
    kva, impedancePct, flcA, acbA, faultKa, regulationPct,
    busbarA: board.ratedCurrentA, busbarOk: board.ratedCurrentA ? board.ratedCurrentA >= flcA - 1e-6 : undefined,
    minIcuKa, icuOk: minIcuKa !== undefined ? minIcuKa >= faultKa - 1e-6 : undefined
  };
}

/** Boards sized when the plan names none: every first board that gets a transformer; one on an LV supply has none to size. */
export const defaultTxBoards = (project: Project): Board[] => boardsInSupplyOrder(project).filter((b) => !b.upstreamId && !lvSupplied(b));

export function sizeTransformers(project: Project, plan: TxGenPlan = txGenPlanOf(project)): TxRow[] {
  const s = settingsOf(project);
  const sizes = sizesOf(plan);
  const mains = boardsInSupplyOrder(project).filter((b) => !b.upstreamId);
  const chosen = mains.filter((b) => plan.txBoards.includes(b.id));
  const pfc = plan.includePfc ? planPfc(project) : undefined;
  const pq = (id: string) => {
    const t = boardTotals(project, id);
    const cap = pfc?.mains.find((m) => m.boardId === id)?.switchedKvar ?? 0;
    return { p: t.demandKw, q: Math.max(0, t.demandKvar - cap), cap };
  };
  return (chosen.length ? chosen : defaultTxBoards(project)).map((b) => {
    const { p, q, cap } = pq(b.id);
    const demandKva = Math.hypot(p, q);
    const pf = demandKva > 0 ? p / demandKva : 1;
    const designKva = (demandKva * (1 + s.futureGrowthPct / 100)) / (s.transformerMaxLoadingPct / 100);
    const largest = sizes[sizes.length - 1];
    const split = designKva > largest ? Math.ceil(designKva / largest) : 1;
    const recommendedKva = split > 1 ? largest : nextStd(sizes, designKva);
    const installedKva = b.sourceKva;
    const checkKva = recommendedKva ?? installedKva;
    const tie = (project.ties ?? []).find((t) => t.a === b.id || t.b === b.id);
    const parallelWith = parallelGroup(project, b.id).slice(1).map((o) => transformerZ(o.sourceKva!, o.sourceImpedancePct!, project.voltageV, o.sourceXr, o.sourcePkKw, 'max'));
    let outage: TxRow['outage'];
    if (tie) {
      const other = tie.a === b.id ? tie.b : tie.a;
      const o = pq(other);
      const both = Math.hypot(p + o.p, q + o.q);
      const cap2 = (recommendedKva ?? installedKva ?? 0) * (plan.emergencyLoadingPct / 100);
      outage = { with: other, kva: both, pctOfRecommended: recommendedKva ? (both / recommendedKva) * 100 : undefined, ok: cap2 > 0 && both <= cap2 + 1e-6 };
    }
    const sb = project.standbyTxs?.find((x) => x.boards.includes(b.id));
    const standby: TxRow['standby'] = sb ? { id: sb.id, kva: sb.sourceKva, demandKva, pct: (demandKva / sb.sourceKva) * 100, ok: demandKva <= sb.sourceKva + 1e-6 } : undefined;
    // A fire: the fire-only loads in full on top of the normal demand (nothing is taken as shed), against the full rating.
    const f = fireLoad(project, b.id);
    const fireKva = Math.hypot(p + f.p, q + f.q), ratedKva = (recommendedKva ?? installedKva ?? 0) * (recommendedKva ? split : 1);
    const fire: TxRow['fire'] = f.p > 0 ? { fireKw: f.p, kva: fireKva, pct: ratedKva > 0 ? (fireKva / ratedKva) * 100 : undefined, ok: ratedKva > 0 && fireKva <= ratedKva + 1e-6 } : undefined;
    // Breakdown one level down: sub-boards by their incomer, and the MDB's own loads together.
    const breakdown: TxRow['breakdown'] = [];
    let ownP = 0, ownQ = 0;
    // Banks on the MDB: their switched kvar at this load (as in boardTotals), shown with its own loads.
    const capsHere = project.feeders.filter((x) => x.boardId === b.id && x.kvar && !x.feedsBoardId);
    const noCaps = capsHere.length ? boardTotals({ ...project, feeders: project.feeders.filter((x) => !capsHere.includes(x)) }, b.id) : undefined;
    const switched = noCaps ? switchedOnBoard(capsHere, noCaps.demandKw, noCaps.demandKvar, settingsOf(project).pfTarget) : new Map<string, number>();
    for (const f of project.feeders.filter((x) => x.boardId === b.id)) {
      if (f.feedsBoardId) {
        const t = boardTotals(project, f.feedsBoardId);
        breakdown.push({ id: f.feedsBoardId, label: project.boards.find((x) => x.id === f.feedsBoardId)?.name ?? f.feedsBoardId, kva: Math.hypot(t.demandKw, t.demandKvar) * riserShare(project, f) });
      } else if (!f.generation) {
        const kw = normalKw(f);
        ownP += kw;
        ownQ += f.kvar ? -(switched.get(f.id) ?? 0) : kw * Math.tan(Math.acos(Math.min(Math.max(f.powerFactor, 0.01), 1)));
      }
    }
    if (ownP || ownQ) breakdown.push({ id: b.id, label: 'Loads on the MDB itself', kva: Math.hypot(ownP, ownQ) });
    return {
      board: b, demandKw: p, demandKvar: q, pfcKvar: cap, demandKva, pf, designKva, n1: plan.n1.includes(b.id), split,
      recommendedKva, installedKva, loadingPct: installedKva ? (demandKva / installedKva) * 100 : undefined,
      // The installed source (one rating on the main board) against the design demand. The split is a
      // proposal for new transformers, never a count of installed ones.
      adequate: installedKva ? installedKva >= designKva - 1e-6 : undefined,
      checks: checkKva ? transformerChecks(project, b, checkKva, demandKva / split, pf, checkKva === installedKva && b.sourceImpedancePct ? b.sourceImpedancePct : typicalImpedancePct(checkKva), parallelWith) : undefined,
      outage, ...(standby ? { standby } : {}), fire, breakdown: breakdown.sort((x, y) => y.kva - x.kva)
    };
  });
}

/** Sets the recommended transformer on the main board: kVA, typical
 * impedance, and the busbar rating up to the ACB when it's lower. */
export function applyTransformer(project: Project, row: TxRow): Project {
  if (!row.recommendedKva || !row.checks) return project;
  const c = row.checks;
  return {
    ...project,
    boards: project.boards.map((b) => (b.id === row.board.id
      ? { ...b, sourceKva: row.recommendedKva, sourceImpedancePct: c.impedancePct, ...(c.acbA ? { ratedCurrentA: Math.max(b.ratedCurrentA ?? 0, c.acbA) } : {}) }
      : b))
  };
}

// ---- Generator ------------------------------------------------------------------

export interface GenPick {
  board: Board;
  pct: number;
  /** Why it's on the generator without being ticked. */
  auto?: 'standby' | 'emdb';
  /** Inside another picked board: already counted there. */
  within?: string;
  kw: number;
  kvar: number;
}

export interface GenSizing {
  picks: GenPick[];
  /** Circuits marked essential (fire pumps by default) outside the picked boards. */
  circuits: Feeder[];
  demandKw: number;
  demandKvar: number;
  demandKva: number;
  runningDesignKva: number; // running rating: max(kVA ÷ L, kW ÷ (0.8 × L))
  /** What sets the size (kVA, kW or the motor start), and no standard set fits. */
  governing: GeneratorChoice['governing'];
  noFit: boolean;
  /** Size for the largest motor start with the dip ≤ limit: X′d · S · (1 − L) ÷ L. */
  startDesignKva: number;
  recommendedKva?: number;
  recommendedKw?: number; // at 0.8 PF
  motor?: { feeder: Feeder; runningKva: number; startingKva: number; baseKva: number; peakKva: number; dipPct?: number };
  /** When the motor start sets the size: the set a soft starter (3 × running) would allow. */
  softStartKva?: number;
  installedKva?: number; // standby sets on the SLD
  installedOk?: boolean;
  flcA?: number;
  atsA?: number;
  mainBreakerA?: number;
}

export function sizeGeneratorByBoards(project: Project, plan: TxGenPlan = txGenPlanOf(project)): GenSizing {
  const s = settingsOf(project);
  const order = boardsInSupplyOrder(project);
  const standby = new Set(project.boards.filter((b) => b.standby).map((b) => b.id));
  const picked = new Map<string, { pct: number; auto?: GenPick['auto'] }>();
  for (const b of order) {
    if (plan.genBoards[b.id] !== undefined) picked.set(b.id, { pct: plan.genBoards[b.id] });
    else if (standby.has(b.id)) picked.set(b.id, { pct: 100, auto: 'standby' });
    else if (b.kind === 'EMDB' || b.kind === 'LV-EMDB') picked.set(b.id, { pct: 100, auto: 'emdb' });
  }
  const inTree = new Map<string, string>(); // board → the picked board above it
  for (const [id, v] of picked) if (v.pct > 0) for (const x of subtree(project, id)) if (x !== id && !inTree.has(x)) inTree.set(x, id);
  const picks: GenPick[] = [];
  for (const b of order) {
    const v = picked.get(b.id);
    if (!v) continue;
    const t = boardTotals(project, b.id);
    const fire = v.pct > 0 ? fireLoad(project, b.id) : { p: 0, q: 0 }; // fire-only loads in full, whatever the share
    picks.push({ board: b, pct: v.pct, auto: v.auto, within: inTree.get(b.id), kw: (t.demandKw * v.pct) / 100 + fire.p, kvar: (Math.max(0, t.demandKvar) * v.pct) / 100 + fire.q });
  }
  const counted = picks.filter((x) => !x.within && x.pct > 0);
  const covered = new Set(counted.flatMap((x) => [...subtree(project, x.board.id)]));
  const backed = standbyBoards(project);
  const circuits = project.feeders.filter((f) => !f.feedsBoardId && !f.generation && !f.kvar && isEssential(f) && !covered.has(f.boardId) && !backed.has(f.boardId));
  let p = counted.reduce((a, x) => a + x.kw, 0);
  let q = counted.reduce((a, x) => a + x.kvar, 0);
  for (const f of circuits) {
    const kw = dutyOf(f) === 'fire' ? f.loadKw : normalKw(f);
    p += kw;
    q += kw * Math.tan(Math.acos(Math.min(Math.max(f.powerFactor, 0.01), 1)));
  }
  const demandKva = Math.hypot(p, q);
  const loading = s.generatorMaxLoadingPct / 100;
  // Running rating: kVA ÷ L and kW ÷ (0.8 × L), whichever is larger.
  const runningDesignKva = chooseGenerator(p, demandKva, loading).runningKva;
  // Largest motor, started last with everything else running.
  const motors = [...project.feeders.filter((f) => isMotor(f) && covered.has(f.boardId)), ...circuits.filter(isMotor)]
    .map((f) => ({ feeder: f, runningKva: runningKva(f), startingKva: startingKva(f) }))
    .sort((a, b) => b.startingKva - a.startingKva);
  const m = motors[0];
  const L = MOTOR_START_DIP_LIMIT_PCT / 100;
  const startDesignKva = m ? (GENERATOR_XD_TRANSIENT_PCT / 100) * m.startingKva * (1 - L) / L : 0;
  const any = counted.length > 0 || circuits.length > 0;
  // One set meeting the running kVA, the running kW and the motor start (the start rating is not divided by L again).
  const choice = chooseGenerator(p, demandKva, loading, startDesignKva);
  const recommendedKva = any ? choice.kva : undefined;
  const baseKva = m ? Math.max(0, demandKva - m.runningKva) : 0;
  const installed = generatorBoards(project).reduce((a, b) => a + b.standby!.kva, 0) || undefined;
  const flcA = recommendedKva ? (recommendedKva * 1000) / (SQRT3 * project.voltageV) : undefined;
  return {
    picks, circuits, demandKw: p, demandKvar: q, demandKva, runningDesignKva, startDesignKva,
    recommendedKva, recommendedKw: recommendedKva ? choice.kw : undefined,
    governing: choice.governing, noFit: any && choice.noFit,
    motor: m ? { ...m, baseKva, peakKva: baseKva + m.startingKva, dipPct: recommendedKva ? motorStartDipPct(m.startingKva, recommendedKva) : undefined } : undefined,
    installedKva: installed,
    // Installed sets against the same rule: running kVA and kW within the loading limit and the motor start.
    installedOk: installed === undefined ? undefined : installed * loading >= demandKva - 1e-9 && installed * 0.8 * loading >= p - 1e-9 && installed >= startDesignKva - 1e-9,
    softStartKva: m && startDesignKva > runningDesignKva && m.startingKva > m.runningKva * 3
      // A soft starter lowers the start rating, never below the running kVA and kW floor.
      ? chooseGenerator(p, demandKva, loading, (GENERATOR_XD_TRANSIENT_PCT / 100) * m.runningKva * 3 * (1 - L) / L).kva
      : undefined,
    flcA,
    atsA: flcA ? nextStd(STANDARD_BREAKER_A, flcA) : undefined,
    mainBreakerA: flcA ? nextStd(STANDARD_BREAKER_A, flcA) : undefined
  };
}

export interface TxGenLinkRow { key: 'growth' | 'loading' | 'sizes' | 'generator'; assessment: string; plan: string; study: string; differs: boolean }
export interface TxGenLink { rows: TxGenLinkRow[]; differs: boolean; notice: boolean }

const listLabel = (k: TxSizeList) => TX_SIZE_LISTS.find((l) => l.value === k)?.label ?? k;

/** The growth, loading, size list and generator margin of the load assessment and the space plan beside this study's. Undefined when the project has neither. */
export function txGenLink(project: Project): TxGenLink | undefined {
  const a = project.loadAssessment;
  const sp = project.spacePlan?.areas.length ? project.spacePlan : undefined;
  if (!a && !sp) return undefined;
  const s = settingsOf(project);
  const plan = txGenPlanOf(project);
  const none = '—';
  const apart = (r: { assessment: string; plan: string; study: string }) => new Set([r.assessment, r.plan, r.study].filter((x) => x !== none)).size > 1;
  const mk = (key: TxGenLinkRow['key'], assessment: string, planText: string, study: string): TxGenLinkRow => {
    const row = { key, assessment, plan: planText, study };
    return { ...row, differs: apart(row) };
  };
  const rows: TxGenLinkRow[] = [
    mk('growth', a ? `${a.supply.sparePct} %` : none, sp ? `${sp.settings.growthPct} %` : none, `${s.futureGrowthPct} %`),
    mk('loading', a ? `${a.supply.maxLoadingPct} %` : none, sp ? `${sp.settings.maxLoadingPct} %` : none, `${s.transformerMaxLoadingPct} %`),
    mk('sizes', a ? (a.supply.txSizes?.length ? 'a typed list' : listLabel(laSizeList(a.supply))) : none, sp ? listLabel(sp.settings.sizeList ?? 'dewa') : none, listLabel(txGenSizeList(plan))),
    { key: 'generator', assessment: a ? `× ${a.supply.genMargin}` : none, plan: none, study: `${s.generatorMaxLoadingPct} % loading`, differs: !!a && Math.abs(a.supply.genMargin - 100 / s.generatorMaxLoadingPct) > 0.01 }
  ];
  const differs = rows.some((r) => r.differs);
  const signature = rows.map((r) => `${r.assessment}|${r.plan}|${r.study}`).join(';');
  return { rows, differs, notice: differs && plan.kept !== signature };
}

/** Keeps the study's own settings against the load assessment and the space plan as they are now: the notice returns when one changes. */
export function keepTxGenSettings(project: Project): Project {
  const link = txGenLink(project);
  if (!link) return project;
  return { ...project, txGen: { ...project.txGen, kept: link.rows.map((r) => `${r.assessment}|${r.plan}|${r.study}`).join(';') } };
}

/** The generator to start the emergency boards with: this study's recommended set, else the load assessment's. */
export function suggestedGeneratorKva(project: Project): number | undefined {
  try {
    const g = sizeGeneratorByBoards(project);
    if (g.demandKva > 0 && g.recommendedKva) return g.recommendedKva;
  } catch { /* an incomplete project has no study figures yet */ }
  return project.loadAssessment ? assess(project.loadAssessment).generatorKva : undefined;
}
