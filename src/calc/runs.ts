import { withNetwork } from './network';
import { evaluateProject, type FeederResult } from './electrical';
import { evaluateEarthingAll, type EarthingResult } from './earthing';
import { evaluateSelectivity, evaluateSupplySelectivity, type SelectivityResult, type SupplySelectivityResult } from './protection';
import { supplyIncomers, type SupplyIncomerResult } from './supplyIncomer';
import type { Board, Feeder, Project } from '../types';

/** Network studies run on demand ("Run calculations", F5) rather than on
 * every keystroke. A run keeps the project it was computed from and a
 * fingerprint of each study's inputs, so the app knows exactly which
 * results a later edit made out of date — editing a room name or a remark
 * makes nothing out of date; a load changes voltage drop and the checks
 * but not fault levels; a breaker changes protection but not voltage drop.
 * Live sums (load schedule totals, MD forms, space planning) stay live. */

export type StudyKey = 'vd' | 'fault' | 'checks' | 'earthing' | 'protection' | 'sizing';

export const STUDY_LABEL: Record<StudyKey, string> = {
  vd: 'Voltage drop',
  fault: 'Short circuit',
  checks: 'Cable & breaker checks',
  earthing: 'Earth fault loop',
  protection: 'Discrimination',
  sizing: 'Transformer & generator'
};

export const STUDY_KEYS = Object.keys(STUDY_LABEL) as StudyKey[];

type FeederField = keyof Feeder;
type BoardField = keyof Board;

// Network shape: which board feeds which, and the sources.
const TOPOLOGY_F: FeederField[] = ['id', 'boardId', 'feedsBoardId'];
// The supply (its fault level) and an existing board's recorded / kept load also set the results.
const TOPOLOGY_B: BoardField[] = ['id', 'upstreamId', 'sourceKva', 'sourceImpedancePct', 'sourceXr', 'sourcePkKw', 'supply', 'existing', 'aggregateFactor'];
const LOAD_F: FeederField[] = ['loadKw', 'demandFactor', 'standbyUnit', 'fireOnly', 'powerFactor', 'phase', 'cores', 'kvar', 'generation'];
const CABLE_F: FeederField[] = ['lengthM', 'cableCsaMm2', 'parallel', 'cores'];
const BREAKER_F: FeederField[] = ['breakerRatingA', 'breakerType', 'breakerImMultiple', 'breakerIcuKa'];

const INPUTS: Record<StudyKey, { feeders: FeederField[]; boards: BoardField[]; project: (keyof Project)[] }> = {
  // Riser sizing reads the boards' MD-form demand factor (mdDemandFactor). The project's own DF (info) is left out: it sits with names and addresses.
  vd: { feeders: [...TOPOLOGY_F, ...LOAD_F, ...CABLE_F], boards: [...TOPOLOGY_B, 'mdDemandFactor'], project: ['voltageV', 'vdLimitPct', 'vdTempC', 'busRisers', 'busbarData', 'panelDiversityInIb'] },
  fault: { feeders: [...TOPOLOGY_F, ...CABLE_F, 'breakerIcuKa'], boards: TOPOLOGY_B, project: ['voltageV', 'busRisers', 'busbarData'] },
  checks: { feeders: [...TOPOLOGY_F, ...LOAD_F, ...CABLE_F, ...BREAKER_F, 'cableType', 'installMethod', 'touchingCables', 'cpcMm2', 'loadType', 'starter', 'startMultiple'], boards: [...TOPOLOGY_B, 'ratedCurrentA', 'mdDemandFactor'], project: ['voltageV', 'vdLimitPct', 'vdTempC', 'ambientC', 'panelDiversityInIb'] },
  earthing: { feeders: [...TOPOLOGY_F, ...CABLE_F, ...BREAKER_F, 'cpcMm2', 'rcdMa', 'rcbo', 'noRcd', 'phase', 'way', 'points'], boards: [...TOPOLOGY_B, 'elcbGroupSize', 'elcbKeepApart', 'elcbs', 'elcbSensitivityMa'], project: ['voltageV', 'vdTempC', 'studySettings'] },
  protection: { feeders: [...TOPOLOGY_F, ...CABLE_F, ...BREAKER_F], boards: TOPOLOGY_B, project: ['voltageV'] },
  // Sizing also covers the transformer / generator plan, power factor correction and busbar risers.
  sizing: { feeders: [...TOPOLOGY_F, ...LOAD_F, 'essential', 'starter', 'loadType'], boards: [...TOPOLOGY_B, 'standby', 'kind', 'ratedCurrentA', 'mdDemandFactor'], project: ['voltageV', 'studySettings', 'txGen', 'pfc', 'busRisers', 'busbarData', 'panelDiversityInIb'] }
};

const pick = <T extends object>(o: T, keys: (keyof T)[]) => keys.map((k) => o[k] ?? null);

/** A study's inputs as a comparable string. */
export function fingerprint(project: Project, key: StudyKey): string {
  const i = INPUTS[key];
  return JSON.stringify([
    pick(project, i.project),
    project.boards.map((b) => pick(b, i.boards)),
    project.feeders.map((f) => pick(f, i.feeders)),
    // Closed couplers join busbars, so they also set the fault levels.
    key === 'sizing' || key === 'checks' || key === 'fault' || key === 'protection' ? project.ties ?? null : null,
    // Standby transformers are open in normal running: only the transformer sizing reads them. Added only when given, so older results stay current.
    ...(key === 'sizing' && project.standbyTxs?.length ? [project.standbyTxs] : []),
    // Cable trays set the grouping factor of the cables on them.
    key === 'checks' ? [project.trays ?? null, project.feeders.map((f) => f.trayRoute ?? null)] : null,
    ...countedRisers(project, key),
    ...mvInputs(project, key)
  ]);
}

/** Busbar risers whose diversity counts at their source board set the demand above them. Added only when ticked, so older results stay current. */
function countedRisers(project: Project, key: StudyKey): unknown[] {
  const on = key === 'checks' ? (project.busRisers ?? []).filter((r) => r.diversityInSource) : [];
  return on.length ? [on] : [];
}

/** The MV side behind the LV boards: the grid fault level and the MV sources (gensets, PV, BESS, wind) set every
 * fault level behind them. Added only when given, so older results stay current. */
function mvInputs(project: Project, key: StudyKey): unknown[] {
  if (key === 'vd') return [];
  return [
    ...(project.gridSources?.length ? [[project.gridSources, project.rmus ?? null, project.boards.map((b) => b.rmu ?? null)]] : []),
    ...(project.mvSources?.length ? [project.mvSources] : []),
    ...(project.mvLinks?.length ? [project.mvLinks] : []),
    ...(project.mvLinksParallel ? [{ mvLinksParallel: true }] : [])
  ];
}

export interface CalcRun {
  /** The project exactly as it was calculated. */
  project: Project;
  results: FeederResult[];
  earthing: EarthingResult[];
  selectivity: SelectivityResult[];
  /** The incoming cable of each first board on an LV supply that has one, and its upstream device against its outgoing
   * breakers: absent when there are none. */
  supplyIncomers?: SupplyIncomerResult[];
  supplySelectivity?: SupplySelectivityResult[];
  at: number;
  ms: number;
}

/** Auto-run: how long to wait for a pause in editing before running again. A run that was quick (most projects)
 * runs at once, as before; after a slow one (a very large network) a burst of edits — typing a value — is one run. */
export const AUTO_RUN_SLOW_MS = 50, AUTO_RUN_PAUSE_MS = 150;
export const autoRunDelayMs = (lastRunMs: number | undefined): number => (lastRunMs !== undefined && lastRunMs > AUTO_RUN_SLOW_MS ? AUTO_RUN_PAUSE_MS : 0);

export function runCalculations(project: Project, now = Date.now()): CalcRun {
  const t0 = performance.now();
  // One network index for the whole run: every study reuses the same walks of the board tree.
  const { results, earthing, selectivity, incomers, supplySel } = withNetwork(project, () => ({
    results: evaluateProject(project), earthing: evaluateEarthingAll(project), selectivity: evaluateSelectivity(project),
    incomers: supplyIncomers(project), supplySel: evaluateSupplySelectivity(project)
  }));
  return { project, results, earthing, selectivity, ...(incomers.length && { supplyIncomers: incomers }), ...(supplySel.length && { supplySelectivity: supplySel }), at: now, ms: performance.now() - t0 };
}

const sameList = <T extends object>(a: T[], b: T[], keys: (keyof T)[]) =>
  a === b || (a.length === b.length && a.every((x, n) => x === b[n] || JSON.stringify(pick(x, keys)) === JSON.stringify(pick(b[n], keys))));
const sameJson = (a: unknown, b: unknown) => a === b || JSON.stringify(a ?? null) === JSON.stringify(b ?? null);

/** Whether two projects have the same inputs to a study: the same answer as comparing fingerprints, comparing only what was replaced. */
function sameInputs(a: Project, b: Project, key: StudyKey): boolean {
  const i = INPUTS[key];
  return sameJson(pick(a, i.project), pick(b, i.project)) && sameList(a.boards, b.boards, i.boards) && sameList(a.feeders, b.feeders, i.feeders)
    && (!(key === 'sizing' || key === 'checks' || key === 'fault' || key === 'protection') || sameJson(a.ties, b.ties))
    && (key !== 'sizing' || sameJson(a.standbyTxs, b.standbyTxs))
    && (key !== 'checks' || (sameJson(a.trays, b.trays) && sameList(a.feeders, b.feeders, ['trayRoute'])))
    && sameJson(countedRisers(a, key), countedRisers(b, key))
    && sameJson(mvInputs(a, key), mvInputs(b, key));
}

/** Studies whose inputs changed since the run (all of them before any run). */
export function staleStudies(run: CalcRun | undefined, project: Project): StudyKey[] {
  if (!run) return [...STUDY_KEYS];
  if (run.project === project) return [];
  return STUDY_KEYS.filter((k) => !sameInputs(project, run.project, k));
}

/** Why calculated results cannot be exported now, in words, or undefined when they can (the export bars and the Export centre). */
export const resultsBlocked = (run: CalcRun | undefined, stale: readonly string[]): string | undefined =>
  !run ? 'Run the calculations first (F5)' : stale.length ? 'Results out of date — run the calculations (F5)' : undefined;
