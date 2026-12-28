import type { Board, Feeder, Project } from '../types';
import { applyStartLevel } from './startLevel';
import { setFedFrom } from './supplyEdit';
import { withUids } from './stableIds';

/** Quick study on Projects home: one study, no project setup. All three are built. */
export const QUICK_STUDIES = [
  { id: 'shortCircuit', label: 'Short circuit', ready: true },
  { id: 'voltageDrop', label: 'Voltage drop', ready: true },
  { id: 'motorStarting', label: 'Motor starting', ready: true }
] as const;

/** Where the start network comes from: the grid, transformer and main board; an LV supply with its declared fault level; or a copy of another project's network. */
export type QuickStart = 'grid' | 'lvSupply' | 'copy';
export const QUICK_VOLTAGES = [380, 400, 415, 480, 690];

/** The studies that can be started as a project of their own (the project's `purpose`). */
export type QuickStudyId = NonNullable<Project['purpose']>;

export interface QuickStudySpec {
  /** The study: short circuit when absent. */
  study?: QuickStudyId;
  name: string;
  voltageV: number;
  start: QuickStart;
  /** Declared fault level of the LV supply, kA (start 'lvSupply'). */
  faultKa?: number;
  /** Start 'copy': the saved file to copy from; '' = the project open now. */
  copyFrom?: string;
}

/** Board fields a copy keeps: the identity, place in the tree, voltage and the supply / transformer data (sources, transformers, boards). */
const BOARD_KEEP: (keyof Board)[] = ['id', 'name', 'upstreamId', 'voltageV', 'kind', 'sourceKva', 'sourceImpedancePct', 'sourceXr', 'sourcePkKw', 'vectorGroup', 'sourcePrimaryKv', 'sourceTapPct', 'rmu', 'substation', 'supply', 'standby'];
/** Feeder fields a copy keeps: the cable (and what it joins); breakerRatingA / breakerIcuKa stay only because the type requires them (not drawn in a study). No breaker type, device or load data. */
const FEEDER_KEEP: (keyof Feeder)[] = ['id', 'boardId', 'name', 'loadKw', 'demandFactor', 'powerFactor', 'lengthM', 'cableCsaMm2', 'parallel', 'touchingCables', 'busduct', 'cores', 'breakerRatingA', 'breakerIcuKa', 'generation', 'loadType', 'cpcMm2', 'installMethod', 'feedsBoardId', 'inlineTx'];

const pick = <T extends object>(o: T, keys: (keyof T)[]): T => Object.fromEntries(keys.filter((k) => o[k] !== undefined).map((k) => [k, o[k]])) as T;
/** A cable of the network: a board-to-board incomer (with any in-line transformer), a generator or a motor. Circuits to loads are left out. */
const isNetworkCable = (f: Feeder) => !!f.feedsBoardId || !!f.generation || f.loadType === 'motor';

/** The network of `from` for a quick study: sources, transformers, boards and cables only. No breakers, isolators, load circuits, earthing, riser or other design data. */
export function copyNetwork(base: Project, from: Project): Project {
  const boards = from.boards.map((b) => { const c = pick(b, BOARD_KEEP); delete c.uid; return c; });
  const ids = new Set(boards.map((b) => b.id));
  const feeders = from.feeders.filter((f) => isNetworkCable(f) && ids.has(f.boardId)).map((f) => { const c = pick(f, FEEDER_KEEP); delete c.uid; return c; });
  return withUids({ ...base, boards, feeders, ...(from.gridSources?.length ? { gridSources: from.gridSources } : {}), ...(from.mvSources?.length ? { mvSources: from.mvSources } : {}), ...(from.rmus?.length ? { rmus: from.rmus } : {}), ...(from.mvLinks?.length ? { mvLinks: from.mvLinks } : {}), ...(from.mvLinksParallel ? { mvLinksParallel: true } : {}) });
}

/** The project of a quick study (short circuit, voltage drop or motor starting): `base` (a new project with the user's defaults) with the chosen
 * name and voltage, the start network placed and the purpose set. No client, scope, deliverables or folder template. */
export function buildQuickStudy(base: Project, spec: QuickStudySpec, from?: Project): Project {
  const purpose: QuickStudyId = spec.study ?? 'shortCircuit';
  const sized: Project = { ...base, name: spec.name.trim(), voltageV: spec.voltageV };
  if (spec.start === 'copy') {
    if (!from) throw new Error('Choose a project to copy the network from.');
    return { ...copyNetwork(sized, from), purpose };
  }
  if (spec.start === 'grid') return { ...applyStartLevel(sized, { level: 'shortCircuit' }), purpose };
  const p = applyStartLevel(sized, { level: 'source' });
  const first = setFedFrom(p, p.boards[0], 'source');
  const supply = { ...first.supply, ...(spec.faultKa && spec.faultKa > 0 ? { faultKa: spec.faultKa } : {}) };
  return withUids({ ...p, boards: [{ ...first, supply }], purpose });
}
