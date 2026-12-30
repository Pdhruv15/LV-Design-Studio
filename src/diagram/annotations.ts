import type { FeederResult, Status } from '../calc/electrical';
import { puFaultAt } from '../calc/perUnit';
import { boardSummary } from '../calc/summary';
import { boardVoltageV } from '../calc/boardVoltage';
import { scBoardFault, scNeedsSolver } from '../calc/scFromSld';
import type { StudyResults } from '../engines/types';
import type { Project } from '../types';

/** Which result values are printed on the diagram. */
export interface ResultLayers {
  current: boolean;
  voltage: boolean;
  vd: boolean;
  fault: boolean;
  pf: boolean;
  loading: boolean;
  /** Each board's level and room under its name. Off when missing (projects saved before it). */
  location?: boolean;
}

export const DEFAULT_LAYERS: ResultLayers = { current: true, voltage: true, vd: true, fault: false, pf: false, loading: false };

/** Printed drawing sheets: what an approver checks — current, voltage drop and fault level. */
export const SHEET_LAYERS: ResultLayers = { current: true, voltage: false, vd: true, fault: true, pf: false, loading: false };

export const LAYER_LABELS: [keyof ResultLayers, string][] = [
  ['current', 'Current (A)'],
  ['voltage', 'Bus voltage'],
  ['vd', 'Voltage drop'],
  ['fault', 'Fault current'],
  ['pf', 'Power factor'],
  ['loading', 'Loading %'],
  ['location', 'Level and room']
];

/** A ready-made view of the values (Load, Fault levels…) for a sheet, keeping the sheet's own Level and room tick. */
export const withView = (tags: ResultLayers, view: ResultLayers): ResultLayers => (tags.location ? { ...view, location: true } : view);
/** Whether the sheet's values are this view, not counting its Level and room tick. */
export const isView = (tags: ResultLayers, view: ResultLayers): boolean => JSON.stringify({ ...tags, location: undefined }) === JSON.stringify({ ...view, location: undefined });

export interface FeederAnnotation {
  currentA?: number;
  vdTotalPct?: number;
  vdStatus?: Status;
  faultKA?: number; // at the far end of the cable
  pf?: number;
  loadingPct?: number;
  loadingStatus?: Status;
}

export interface BoardAnnotation {
  voltageV?: number;
  voltagePct?: number;
  voltageStatus?: Status;
  faultKA?: number;
  /** Peak current ip, kA: set in a short circuit study project only. */
  ipKA?: number;
  pf?: number;
}

export interface Annotations {
  feeders: Record<string, FeederAnnotation>;
  boards: Record<string, BoardAnnotation>;
}

/** One label for several equal feeders: the least favourable value of each. */
export function worstOfFeeders(all: (FeederAnnotation | undefined)[]): FeederAnnotation | undefined {
  const as = all.filter((a): a is FeederAnnotation => !!a);
  if (as.length < 2) return as[0];
  const top = (k: 'currentA' | 'vdTotalPct' | 'faultKA' | 'loadingPct') => as.reduce((m, a) => ((a[k] ?? -Infinity) > (m[k] ?? -Infinity) ? a : m));
  const vd = top('vdTotalPct'), load = top('loadingPct');
  return { currentA: top('currentA').currentA, vdTotalPct: vd.vdTotalPct, vdStatus: vd.vdStatus, faultKA: top('faultKA').faultKA, loadingPct: load.loadingPct, loadingStatus: load.loadingStatus, pf: as.reduce((m, a) => ((a.pf ?? Infinity) < (m.pf ?? Infinity) ? a : m)).pf };
}

const vdStatus = (pct: number, limit: number): Status => (pct > limit ? 'bad' : pct > limit * 0.85 ? 'warn' : 'ok');
const loadStatus = (pct: number): Status => (pct > 100 ? 'bad' : pct > 85 ? 'warn' : 'ok');

/** Peak current of the fault at a busbar: ip = κ × √2 × Ik″ (IEC 60909-0). */
const peakKa = (project: Project, board: Project['boards'][number], ikKa: number): number => puFaultAt(project, board).kappa * Math.SQRT2 * ikKa;

/** Diagram labels from the built-in results, with any values a full
 * engine study returned (current, voltage drop, fault levels, busbar
 * voltages) taking their place. Power factor always comes from the load
 * data, since the engines don't report it per feeder. */
export function buildAnnotations(project: Project, results: FeederResult[], engine?: StudyResults): Annotations {
  const limit = project.vdLimitPct;
  const boards: Record<string, BoardAnnotation> = {};
  const solver = scNeedsSolver(project);
  for (const b of project.boards) {
    const s = boardSummary(project, b);
    const e = engine?.boards?.[b.id];
    const sc = solver ? scBoardFault(project, b.id) : undefined; // several voltage levels: the sketch solver's fault at the busbar
    const voltagePct = e?.voltagePct ?? s.voltagePct;
    boards[b.id] = {
      voltagePct,
      voltageV: (boardVoltageV(project, b.id) * voltagePct) / 100,
      voltageStatus: vdStatus(100 - voltagePct, limit),
      faultKA: e?.faultKA ?? sc?.ikMaxKa ?? s.faultKA,
      ...(project.purpose === 'shortCircuit' ? { ipKA: sc ? sc.ipKa : e?.faultKA !== undefined ? peakKa(project, b, e.faultKA) : puFaultAt(project, b).ipKa } : {}),
      pf: s.demandKva > 0 ? s.powerFactor : undefined
    };
  }

  const feeders: Record<string, FeederAnnotation> = {};
  for (const r of results) {
    const f = r.feeder;
    const e = engine?.feeders[f.id];
    const currentA = e?.ib ?? r.ib;
    const vdTotalPct = e?.vdTotalPct ?? r.vdTotalPct;
    const loadingPct = (currentA / f.breakerRatingA) * 100;
    feeders[f.id] = {
      currentA,
      vdTotalPct,
      vdStatus: vdStatus(vdTotalPct, limit),
      faultKA: e?.endFaultKA ?? r.endFaultKA,
      pf: f.feedsBoardId ? boards[f.feedsBoardId]?.pf : f.powerFactor,
      loadingPct,
      loadingStatus: loadStatus(loadingPct)
    };
  }
  return { feeders, boards };
}
