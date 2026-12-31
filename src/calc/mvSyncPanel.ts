import type { GridSource, MvSource, MvSyncCubicle, MvSyncPanel, Project } from '../types';
import { fmtUpTo } from '../util/format';
import { kCpcOf } from './cableFamily';
import { gridFaultMva } from './electrical';
import { mvBusCases, mvBusDemand, mvSwitchgearCases, type MvCheckStatus } from './mvChecks';
import { MV_CABLE_SIZES } from './mvRing';
import { mvSourceGridId, mvSourcesOf, stepUpOf } from './mvSources';

/** MV generator synchronising panel calculations: generator sets, cubicle layout suggestion,
 * ratings and protection checks, load sharing steps, bus section cases and bus fault levels. */

const SQRT3 = Math.sqrt(3);

export const SYNC_BREAKER_A = [630, 1250, 2000, 2500, 3150] as const;
export const SYNC_BREAKER_KA = [16, 20, 25, 31.5, 40] as const;
export const SYNC_CT_PRIMARY_A = [50, 75, 100, 150, 200, 300, 400, 600, 800, 1000, 1200, 1500, 2000, 2500, 3000] as const;

export interface SyncSet {
  key: string;
  label: string;
  sourceId: string;
  setNo: number;
  kva: number;
  kw: number;
  minLoadPct: number;
  off: boolean;
  standby: boolean;
  stepUp: boolean;
}

export interface SyncCheck {
  label: string;
  status: MvCheckStatus;
  text: string;
}

export interface SyncCubicleRow {
  no: string;
  cubicle: MvSyncCubicle;
  name: string;
  connectedTo: string;
  ratedKva?: number;
  demandKva?: number;
  currentA?: number;
  designA?: number;
  breakerA?: number;
  breakerKa?: number;
  ctPrimaryA?: number;
  ctSecondaryA?: 1 | 5;
  vt: boolean;
  cableMm2?: number;
  cableMetal?: 'cu' | 'al';
  suggested: Set<string>;
  relays: string[];
  syncCheck: NonNullable<MvSyncCubicle['syncCheck']>;
  checks: SyncCheck[];
  status: 'ok' | 'warn' | 'bad';
}

export interface SyncSectionSummary {
  section: 'A' | 'B';
  sets: SyncSet[];
  ratedKva: number;
  demandKva: number;
  demandKw: number;
}

export interface SyncTotals {
  installedKva: number;
  installedKw: number;
  firmKva: number;
  firmKw: number;
  demandKva: number;
  demandKw: number;
  demandA?: number;
}

export interface SyncSharingRow {
  running: number;
  sets: SyncSet[];
  capacityKva: number;
  capacityKw: number;
  loadKva: number;
  loadKw: number;
  loadingPct?: number;
  status: MvCheckStatus;
  text: string;
}

export interface SyncSectionCase {
  bus: 'A + B' | 'A' | 'B';
  sets: SyncSet[];
  capacityKw: number;
  loadKw: number;
  loadingPct?: number;
  oneOutPct?: number;
  setsFaultKa?: number;
  status: MvCheckStatus;
  text: string;
}

export interface SyncPanelResult {
  panel: MvSyncPanel;
  grid?: GridSource;
  kv?: number;
  ratedKv?: number;
  sectionsCount: 1 | 2;
  normal: 'closed' | 'open';
  operation: NonNullable<MvSyncPanel['operation']>;
  clearingS: number;
  busbarA: number;
  busbarSuggested: boolean;
  withstandKa: number;
  withstandS: number;
  withstandSuggested: boolean;
  withstandCheck: SyncCheck;
  busFaultKa?: number;
  rows: SyncCubicleRow[];
  sections: SyncSectionSummary[];
  totals: SyncTotals;
  sharing: SyncSharingRow[];
  sectionCases: SyncSectionCase[];
  notes: string[];
}

const pos = (v: number | undefined): v is number => typeof v === 'number' && Number.isFinite(v) && v > 0;
const finiteKa = (v: number | undefined): v is number => typeof v === 'number' && Number.isFinite(v) && v > 0 && v < 1e5;
const validPf = (v: number | undefined, fallback: number): number => (pos(v) && v <= 1 ? v : fallback);
const setUnits = (s: Pick<MvSource, 'units'>): number => (typeof s.units === 'number' && Number.isFinite(s.units) ? Math.max(1, Math.floor(s.units)) : 1);
const cableK = (metal: 'cu' | 'al'): number => kCpcOf({ conductor: metal, insulation: 'xlpe', form: 'multi' });

const pickRating = (list: readonly number[], need: number | undefined): number => {
  const target = need !== undefined && Number.isFinite(need) && need > 0 ? need : 0;
  return list.find((v) => v >= target - 1e-9) ?? list[list.length - 1];
};

const suggestBreakerA = (designA: number | undefined): number => pickRating(SYNC_BREAKER_A, designA);
const suggestBreakerKa = (needKa: number | undefined): number => pickRating(SYNC_BREAKER_KA, needKa);
const suggestCtPrimaryA = (designA: number | undefined): number => pickRating(SYNC_CT_PRIMARY_A, designA !== undefined ? 1.25 * designA : 0);

function suggestCableMm2(busFaultKa: number | undefined, clearingS: number, metal: 'cu' | 'al'): number {
  if (busFaultKa === undefined) return MV_CABLE_SIZES[0];
  const need = busFaultKa * Math.sqrt(clearingS);
  const k = cableK(metal);
  return MV_CABLE_SIZES.find((mm2) => (k * mm2) / 1000 >= need - 1e-9) ?? MV_CABLE_SIZES[MV_CABLE_SIZES.length - 1];
}

function worstStatus(checks: readonly SyncCheck[]): 'ok' | 'warn' | 'bad' {
  if (checks.some((c) => c.status === 'bad')) return 'bad';
  if (checks.some((c) => c.status === 'warn')) return 'warn';
  return 'ok';
}

/** Individual generator sets on `gridId` from the project's `generator` MV sources, in project order. */
export function syncSets(project: Pick<Project, 'gridSources' | 'mvSources'>, gridId: string): SyncSet[] {
  const out: SyncSet[] = [];
  let seq = 1;
  for (const s of mvSourcesOf(project)) {
    if (s.kind !== 'generator' || mvSourceGridId(project, s) !== gridId) continue;
    const count = setUnits(s);
    const kva = pos(s.kva) ? s.kva : 0;
    const pf = validPf(s.ratedPf, 0.8);
    const minLoadPct = pos(s.minLoadPct) ? s.minLoadPct : 30;
    const stepUp = !!stepUpOf(s);
    for (let setNo = 1; setNo <= count; setNo++) {
      out.push({
        key: `${s.id}#${setNo}`,
        label: `G${seq++}`,
        sourceId: s.id,
        setNo,
        kva,
        kw: kva * pf,
        minLoadPct,
        off: !!s.off,
        standby: !!s.nPlusOne && setNo === count,
        stepUp
      });
    }
  }
  return out;
}

/** All synchronising panels: stored ones, plus an unstored suggestion for each grid source with 2+ sets and no stored panel. */
export function syncPanelsOf(project: Pick<Project, 'gridSources' | 'mvSources' | 'mvSyncPanels'>): MvSyncPanel[] {
  const stored = project.mvSyncPanels ?? [];
  const covered = new Set(stored.map((p) => p.gridSourceId));
  const usedNames = new Set(stored.map((p) => p.name.trim().toLowerCase()));
  const auto: MvSyncPanel[] = [];
  let n = 1;
  for (const g of project.gridSources ?? []) {
    if (covered.has(g.id) || syncSets(project, g.id).length < 2) continue;
    let name = `MV-SYNC-${n++}`;
    while (usedNames.has(name.toLowerCase())) name = `MV-SYNC-${n++}`;
    usedNames.add(name.toLowerCase());
    auto.push({ id: `SYNC:${g.id}`, name, gridSourceId: g.id });
  }
  return [...stored, ...auto];
}

/** Suggested cubicles for a panel, in the physical order they stand along the switchboard. */
export function suggestCubicles(project: Pick<Project, 'gridSources' | 'mvSources'>, panel: Pick<MvSyncPanel, 'gridSourceId' | 'sections'>): MvSyncCubicle[] {
  const sets = syncSets(project, panel.gridSourceId);
  const sections: 1 | 2 = panel.sections ?? 2;
  const gen = (s: SyncSet, section: 'A' | 'B'): MvSyncCubicle => ({
    id: `gen:${s.key}`,
    type: 'generator',
    section,
    sourceId: s.sourceId,
    setNo: s.setNo
  });

  if (sections === 1) {
    return [
      ...sets.map((s) => gen(s, 'A')),
      { id: 'vt:A', type: 'bus-vt', section: 'A' },
      { id: 'out:A', type: 'outgoing', section: 'A', toSection: 'both' },
      { id: 'spare:A', type: 'spare', section: 'A' }
    ];
  }

  const split = Math.ceil(sets.length / 2);
  const setsA = sets.slice(0, split);
  const setsB = sets.slice(split);
  return [
    ...setsA.map((s) => gen(s, 'A')),
    { id: 'vt:A', type: 'bus-vt', section: 'A' },
    { id: 'out:A', type: 'outgoing', section: 'A', toSection: 'A' },
    { id: 'section', type: 'bus-section', section: 'A' },
    { id: 'riser', type: 'bus-riser', section: 'B' },
    ...setsB.map((s) => gen(s, 'B')),
    { id: 'vt:B', type: 'bus-vt', section: 'B' },
    { id: 'out:B', type: 'outgoing', section: 'B', toSection: 'B' },
    { id: 'spare:B', type: 'spare', section: 'B' }
  ];
}

function lastIndex<T>(list: readonly T[], pred: (x: T) => boolean): number {
  for (let i = list.length - 1; i >= 0; i--) if (pred(list[i])) return i;
  return -1;
}

/** Merge suggested missing items into an already written-down panel without changing or removing stored cubicles. */
export function mergeSuggestion(project: Pick<Project, 'gridSources' | 'mvSources'>, panel: MvSyncPanel): MvSyncCubicle[] {
  if (!panel.cubicles) return suggestCubicles(project, panel);
  const list: MvSyncCubicle[] = [...panel.cubicles];
  const sections: 1 | 2 = panel.sections ?? 2;
  const usedIds = new Set(list.map((c) => c.id));
  const uniqueId = (base: string): string => {
    if (!usedIds.has(base)) { usedIds.add(base); return base; }
    for (let n = 2; ; n++) {
      const cand = `${base}:${n}`;
      if (!usedIds.has(cand)) { usedIds.add(cand); return cand; }
    }
  };

  // Add an incomer for each set not yet present on a generator cubicle.
  const presentKeys = new Set(
    list.filter((c) => c.type === 'generator' && c.sourceId).map((c) => `${c.sourceId}#${c.setNo ?? 1}`)
  );
  for (const s of syncSets(project, panel.gridSourceId)) {
    if (presentKeys.has(s.key)) continue;
    let sec: 'A' | 'B' = 'A';
    if (sections === 2) {
      const countA = list.filter((c) => c.type === 'generator' && c.section === 'A').length;
      const countB = list.filter((c) => c.type === 'generator' && c.section === 'B').length;
      sec = countA <= countB ? 'A' : 'B';
    }
    const added: MvSyncCubicle = { id: uniqueId(`gen:${s.key}`), type: 'generator', section: sec, sourceId: s.sourceId, setNo: s.setNo };
    const afterGen = lastIndex(list, (c) => c.type === 'generator' && c.section === sec);
    if (afterGen >= 0) {
      list.splice(afterGen + 1, 0, added);
    } else if (sec === 'A') {
      list.splice(0, 0, added);
    } else {
      const riserIdx = list.findIndex((c) => c.type === 'bus-riser');
      if (riserIdx >= 0) {
        list.splice(riserIdx + 1, 0, added);
      } else {
        const firstB = list.findIndex((c) => c.section === 'B');
        list.splice(firstB >= 0 ? firstB : list.length, 0, added);
      }
    }
    presentKeys.add(s.key);
  }

  // Add a missing bus VT per section.
  const secList: ('A' | 'B')[] = sections === 2 ? ['A', 'B'] : ['A'];
  for (const sec of secList) {
    if (list.some((c) => c.type === 'bus-vt' && c.section === sec)) continue;
    const vt: MvSyncCubicle = { id: uniqueId(`vt:${sec}`), type: 'bus-vt', section: sec };
    const afterGen = lastIndex(list, (c) => c.type === 'generator' && c.section === sec);
    if (afterGen >= 0) {
      list.splice(afterGen + 1, 0, vt);
    } else if (sec === 'A') {
      const before = list.findIndex((c) => c.type === 'bus-section' || c.section === 'B');
      list.splice(before >= 0 ? before : list.length, 0, vt);
    } else {
      const riserIdx = list.findIndex((c) => c.type === 'bus-riser');
      if (riserIdx >= 0) {
        list.splice(riserIdx + 1, 0, vt);
      } else {
        const firstB = list.findIndex((c) => c.section === 'B');
        list.splice(firstB >= 0 ? firstB : list.length, 0, vt);
      }
    }
  }

  // Add missing bus section breaker and bus riser when the panel has two sections.
  if (sections === 2) {
    const hasSec = list.some((c) => c.type === 'bus-section');
    const hasRiser = list.some((c) => c.type === 'bus-riser');
    if (!hasSec && !hasRiser) {
      const lastA = lastIndex(list, (c) => c.section === 'A');
      const firstB = list.findIndex((c) => c.section === 'B');
      const at = lastA >= 0 ? lastA + 1 : (firstB >= 0 ? firstB : list.length);
      list.splice(at, 0, { id: uniqueId('section'), type: 'bus-section', section: 'A' }, { id: uniqueId('riser'), type: 'bus-riser', section: 'B' });
    } else if (!hasSec) {
      const riserIdx = list.findIndex((c) => c.type === 'bus-riser');
      list.splice(riserIdx, 0, { id: uniqueId('section'), type: 'bus-section', section: 'A' });
    } else if (!hasRiser) {
      const secIdx = list.findIndex((c) => c.type === 'bus-section');
      list.splice(secIdx + 1, 0, { id: uniqueId('riser'), type: 'bus-riser', section: 'B' });
    }
  }

  return list;
}

/** Highest bus fault level (kA) for this panel's operating mode, or undefined when not known. */
function busFaultOf(project: Project, grid: GridSource | undefined, operation: NonNullable<MvSyncPanel['operation']>): number | undefined {
  if (!grid || !pos(grid.kv)) return undefined;
  if (operation === 'island') {
    const islandGrid: GridSource = { ...grid, off: true, couplerOpen: false };
    const islandProj: Project = {
      ...project,
      gridSources: (project.gridSources ?? []).map((g) => (g.id === grid.id ? islandGrid : g))
    };
    const kas = mvBusCases(islandProj, islandGrid).map((c) => c.ikMaxKa).filter(finiteKa);
    return kas.length ? Math.max(...kas) : undefined;
  }
  if (!grid.off && gridFaultMva(grid) === undefined) return undefined;
  const kas = mvSwitchgearCases(project, grid).map((c) => c.ikMaxKa).filter(finiteKa);
  return kas.length ? Math.max(...kas) : undefined;
}

/** Fault level (kA) contributed by a specific list of running generator sets alone (grid off, bus closed). */
function setsFaultOf(project: Project, grid: GridSource | undefined, runningSets: readonly SyncSet[], sourcesById: Map<string, MvSource>): number | undefined {
  if (!grid || !pos(grid.kv) || !runningSets.length) return undefined;
  const counts = new Map<string, number>();
  for (const s of runningSets) counts.set(s.sourceId, (counts.get(s.sourceId) ?? 0) + 1);
  const caseSources: MvSource[] = [];
  for (const [sourceId, units] of counts) {
    const src = sourcesById.get(sourceId);
    if (!src || !pos(src.kva)) continue;
    // The step-up rating covers the source's whole group; on this panel each set has its own, so it goes with the sets running.
    const stepUp = src.stepUp && { ...src.stepUp, kva: (src.stepUp.kva * units) / setUnits(src) };
    caseSources.push({ ...src, units, ...(stepUp ? { stepUp } : {}), section: 'A', off: false });
  }
  if (!caseSources.length) return undefined;
  const caseGrid: GridSource = { ...grid, off: true, couplerOpen: false };
  const caseProj: Project = {
    ...project,
    gridSources: (project.gridSources ?? []).map((g) => (g.id === grid.id ? caseGrid : g)),
    mvSources: caseSources
  };
  const kas = mvBusCases(caseProj, caseGrid).map((c) => c.ikMaxKa).filter(finiteKa);
  return kas.length ? Math.max(...kas) : undefined;
}

function defaultRelays(c: MvSyncCubicle, syncCheck: NonNullable<MvSyncCubicle['syncCheck']>): string[] {
  switch (c.type) {
    case 'generator': return ['25', '27/59', '81', '32R', '40', '46', '50/51', '51N'];
    case 'outgoing': return c.toSection && syncCheck !== 'none' ? ['25', '50/51', '50N/51N'] : ['50/51', '50N/51N'];
    case 'bus-vt': return ['27/59', '81'];
    case 'bus-section': return ['25', '50/51', '50N/51N'];
    default: return [];
  }
}

function defaultSyncCheck(c: MvSyncCubicle): NonNullable<MvSyncCubicle['syncCheck']> {
  if (c.syncCheck) return c.syncCheck;
  if (c.type === 'generator' || c.type === 'bus-section') return 'auto-dead-or-step';
  if (c.type === 'outgoing' && c.toSection) return 'auto-in-step';
  return 'none';
}

function defaultRatedKv(kv: number | undefined): number | undefined {
  if (!kv) return undefined;
  if (kv <= 12) return 12;
  if (kv <= 24) return 24;
  return 36;
}

function defaultCubicleName(
  c: MvSyncCubicle,
  sectionsCount: 1 | 2,
  set: SyncSet | undefined,
  genOrd: number,
  swbFeederOrd: number,
  otherOutOrd: number
): string {
  switch (c.type) {
    case 'generator': return `Generator ${set ? set.label.slice(1) : genOrd}`;
    case 'bus-vt': return sectionsCount === 1 ? 'Bus VT' : `Bus VT ${c.section}`;
    case 'outgoing': return c.toSection ? `Feeder ${swbFeederOrd} to MV switchboard` : (c.toName?.trim() || `Outgoing ${otherOutOrd}`);
    case 'bus-section': return 'Bus section breaker';
    case 'bus-riser': return 'Bus riser';
    case 'spare': return 'Spare';
  }
}

/** Full calculation for one MV synchronising panel: rows, checks, section summaries, totals,
 * load sharing steps, bus section cases and notes. Never mutates `project` or `panel`. */
export function syncPanel(project: Project, panel: MvSyncPanel): SyncPanelResult {
  const grid = (project.gridSources ?? []).find((g) => g.id === panel.gridSourceId);
  const kv = pos(grid?.kv) ? grid!.kv : undefined;
  const ratedKv = pos(panel.ratedKv) ? panel.ratedKv : defaultRatedKv(kv);
  const sectionsCount: 1 | 2 = panel.sections ?? 2;
  const normal: 'closed' | 'open' = panel.busSectionOpen ? 'open' : 'closed';
  const operation: NonNullable<MvSyncPanel['operation']> = panel.operation ?? 'short-parallel';
  const clearingS = pos(panel.clearingS) ? panel.clearingS : 0.5;
  const withstandS = pos(panel.withstandS) ? panel.withstandS : 3;
  const startNextPct = pos(panel.startNextPct) ? panel.startNextPct : 90;

  // With one section every cubicle stands on it, whatever section it was written with.
  const cubicles = (panel.cubicles ?? suggestCubicles(project, panel)).map((c): MvSyncCubicle =>
    (sectionsCount === 1 && c.section === 'B' ? { ...c, section: 'A' } : c));
  const allSets = syncSets(project, panel.gridSourceId);
  const setsByKey = new Map(allSets.map((s) => [s.key, s]));
  const sourcesById = new Map(mvSourcesOf(project).map((s) => [s.id, s]));

  // Count how many cubicles claim each generator set key (to flag duplicates on both rows).
  const genKeyCounts = new Map<string, number>();
  for (const c of cubicles) {
    if (c.type !== 'generator' || !c.sourceId) continue;
    const key = `${c.sourceId}#${c.setNo ?? 1}`;
    genKeyCounts.set(key, (genKeyCounts.get(key) ?? 0) + 1);
  }

  // Active sets present on this panel's generator cubicles (deduplicated, in project set order).
  const activeSetKeysOnPanel = new Set<string>();
  const secSetKeys: Record<'A' | 'B', Set<string>> = { A: new Set(), B: new Set() };
  const secSets: Record<'A' | 'B', SyncSet[]> = { A: [], B: [] };
  for (const c of cubicles) {
    if (c.type !== 'generator' || !c.sourceId) continue;
    const key = `${c.sourceId}#${c.setNo ?? 1}`;
    const s = setsByKey.get(key);
    if (!s || s.off) continue;
    activeSetKeysOnPanel.add(key);
    if (!secSetKeys[c.section].has(key)) {
      secSetKeys[c.section].add(key);
      secSets[c.section].push(s);
    }
  }
  const panelActiveSets = allSets.filter((s) => !s.off && activeSetKeysOnPanel.has(s.key));

  // Switchboard demand per section and whole switchboard; split equally when multiple cubicles feed a section.
  const demA = mvBusDemand(project, panel.gridSourceId, 'A');
  const demB = mvBusDemand(project, panel.gridSourceId, 'B');
  const demWhole = mvBusDemand(project, panel.gridSourceId);
  const nFeedA = cubicles.filter((c) => c.type === 'outgoing' && (c.toSection === 'A' || c.toSection === 'both')).length;
  const nFeedB = cubicles.filter((c) => c.type === 'outgoing' && (c.toSection === 'B' || c.toSection === 'both')).length;

  // Bus fault level, withstand and busbar ratings.
  const busFaultKa = busFaultOf(project, grid, operation);
  const suggestedWithstandKa = suggestBreakerKa(busFaultKa);
  const withstandSuggested = !pos(panel.withstandKa);
  const withstandKa = withstandSuggested ? suggestedWithstandKa : panel.withstandKa!;
  const withstandCheck: SyncCheck = busFaultKa === undefined
    ? { label: 'Withstand', status: 'info', text: 'bus fault not known: enter the grid fault level' }
    : withstandKa < busFaultKa - 1e-9
      ? { label: 'Withstand', status: 'bad', text: `${fmtUpTo(withstandKa, 1)} kA ${fmtUpTo(withstandS, 1)} s is below the ${busFaultKa.toFixed(1)} kA bus fault` }
      : { label: 'Withstand', status: 'ok', text: `${fmtUpTo(withstandKa, 1)} kA ${fmtUpTo(withstandS, 1)} s covers the ${busFaultKa.toFixed(1)} kA bus fault` };

  const allSetsKva = panelActiveSets.reduce((sum, s) => sum + s.kva, 0);
  const allSetsA = kv ? allSetsKva / (SQRT3 * kv) : undefined;
  const busbarSuggested = !pos(panel.busbarA);
  const busbarA = busbarSuggested ? suggestBreakerA(allSetsA) : panel.busbarA!;

  const breakerKaNeed = Math.max(busFaultKa ?? 0, pos(panel.withstandKa) ? panel.withstandKa : 0);
  const defaultBreakerKa = suggestBreakerKa(breakerKaNeed);

  // Per-section demand accumulators (vectors: kW and kvar summed separately).
  const secKw: Record<'A' | 'B', number> = { A: 0, B: 0 };
  const secKvar: Record<'A' | 'B', number> = { A: 0, B: 0 };

  let genOrd = 0;
  let swbFeederOrd = 0;
  let otherOutOrd = 0;

  const rows: SyncCubicleRow[] = cubicles.map((c, idx) => {
    const no = `P${idx + 1}`;
    const suggested = new Set<string>();
    const checks: SyncCheck[] = [];

    const setKey = c.type === 'generator' && c.sourceId ? `${c.sourceId}#${c.setNo ?? 1}` : undefined;
    const set = setKey ? setsByKey.get(setKey) : undefined;

    if (c.type === 'generator') genOrd++;
    if (c.type === 'outgoing') {
      if (c.toSection) swbFeederOrd++;
      else otherOutOrd++;
    }

    const name = c.name?.trim() || defaultCubicleName(c, sectionsCount, set, genOrd, swbFeederOrd, otherOutOrd);

    // Connected-to description, powers and currents.
    let connectedTo = '—';
    let ratedKva: number | undefined;
    let demandKva: number | undefined;
    let currentA: number | undefined;
    let designA: number | undefined;

    if (c.type === 'generator') {
      if (set) {
        connectedTo = set.stepUp ? `${set.label} (step-up)` : set.label;
        ratedKva = set.kva;
        currentA = kv ? set.kva / (SQRT3 * kv) : undefined;
        designA = currentA;
        if (set.off) checks.push({ label: 'Generator set', status: 'info', text: 'out of service' });
        if ((genKeyCounts.get(setKey!) ?? 0) > 1) {
          checks.push({ label: 'Duplicate set', status: 'bad', text: `${set.label} is assigned to more than one cubicle` });
        }
      } else if (c.sourceId) {
        connectedTo = c.sourceId;
        checks.push({ label: 'Generator set', status: 'bad', text: 'set is not in Grid & generators' });
      }
    } else if (c.type === 'outgoing') {
      if (c.toSection) {
        const swbLabel = grid?.name || 'MV switchboard';
        connectedTo = c.toSection === 'both' ? `${swbLabel}, sections A & B` : `${swbLabel}, section ${c.toSection}`;
        const kw = (c.toSection === 'A' || c.toSection === 'both' ? (nFeedA > 0 ? demA.kw / nFeedA : 0) : 0)
          + (c.toSection === 'B' || c.toSection === 'both' ? (nFeedB > 0 ? demB.kw / nFeedB : 0) : 0);
        const kvar = (c.toSection === 'A' || c.toSection === 'both' ? (nFeedA > 0 ? demA.kvar / nFeedA : 0) : 0)
          + (c.toSection === 'B' || c.toSection === 'both' ? (nFeedB > 0 ? demB.kvar / nFeedB : 0) : 0);
        secKw[c.section] += kw;
        secKvar[c.section] += kvar;
        demandKva = Math.hypot(kw, kvar);
        currentA = kv ? demandKva / (SQRT3 * kv) : undefined;
        // Either feeder to the MV switchboard may carry the whole switchboard demand.
        designA = kv ? demWhole.kva / (SQRT3 * kv) : undefined;
      } else {
        const otherName = c.toName?.trim();
        ratedKva = pos(c.toKva) ? c.toKva : undefined;
        connectedTo = otherName ? (ratedKva ? `${otherName} (${fmtUpTo(ratedKva, 0)} kVA)` : otherName) : '—';
        if (pos(c.toDemandKva)) {
          const pf = validPf(c.toPf, 0.9);
          const kw = c.toDemandKva * pf;
          const kvar = c.toDemandKva * Math.sqrt(Math.max(0, 1 - pf * pf));
          secKw[c.section] += kw;
          secKvar[c.section] += kvar;
          demandKva = c.toDemandKva;
          currentA = kv ? demandKva / (SQRT3 * kv) : undefined;
        }
        const designKva = Math.max(ratedKva ?? 0, demandKva ?? 0);
        designA = kv ? designKva / (SQRT3 * kv) : undefined;
      }
    } else if (c.type === 'bus-vt') {
      connectedTo = sectionsCount === 1 ? 'Main busbar' : `Section ${c.section} busbar`;
    } else if (c.type === 'bus-section') {
      connectedTo = 'Section A to section B';
      designA = allSetsA;
    } else if (c.type === 'bus-riser') {
      connectedTo = 'Section B busbar';
    }

    const hasBreaker = c.type === 'generator' || c.type === 'outgoing' || c.type === 'bus-section' || c.type === 'spare';
    const hasCt = c.type === 'generator' || c.type === 'outgoing' || c.type === 'bus-section';
    const hasCable = c.type === 'generator' || c.type === 'outgoing';

    let breakerA: number | undefined;
    let breakerKa: number | undefined;
    let ctPrimaryA: number | undefined;
    let ctSecondaryA: 1 | 5 | undefined;
    let cableMm2: number | undefined;
    let cableMetal: 'cu' | 'al' | undefined;

    if (hasBreaker) {
      if (pos(c.breakerA)) {
        breakerA = c.breakerA;
      } else {
        breakerA = suggestBreakerA(designA);
        suggested.add('breakerA');
      }
      if (pos(c.breakerKa)) {
        breakerKa = c.breakerKa;
      } else {
        breakerKa = defaultBreakerKa;
        suggested.add('breakerKa');
      }

      if (designA !== undefined && designA > 0) {
        if (breakerA < designA - 1e-9) {
          checks.push({ label: 'Breaker rating', status: 'bad', text: `${breakerA} A is below the ${designA.toFixed(1)} A design current` });
        } else {
          checks.push({ label: 'Breaker rating', status: 'ok', text: `${breakerA} A covers ${designA.toFixed(1)} A` });
        }
      }

      if (busFaultKa === undefined) {
        checks.push({ label: 'Fault rating', status: 'info', text: 'bus fault not known: enter the grid fault level' });
      } else if (breakerKa < busFaultKa - 1e-9) {
        checks.push({ label: 'Fault rating', status: 'bad', text: `${fmtUpTo(breakerKa, 1)} kA is below the ${busFaultKa.toFixed(1)} kA bus fault` });
      } else {
        checks.push({ label: 'Fault rating', status: 'ok', text: `${fmtUpTo(breakerKa, 1)} kA covers the ${busFaultKa.toFixed(1)} kA bus fault` });
      }
    }

    if (hasCt) {
      if (pos(c.ctPrimaryA)) {
        ctPrimaryA = c.ctPrimaryA;
      } else {
        ctPrimaryA = suggestCtPrimaryA(designA);
        suggested.add('ctPrimaryA');
      }
      if (c.ctSecondaryA === 1 || c.ctSecondaryA === 5) {
        ctSecondaryA = c.ctSecondaryA;
      } else {
        ctSecondaryA = 1;
        suggested.add('ctSecondaryA');
      }

      if (designA !== undefined && designA > 0) {
        if (ctPrimaryA < designA - 1e-9) {
          checks.push({ label: 'CT ratio', status: 'bad', text: `${ctPrimaryA}/${ctSecondaryA} A is below the ${designA.toFixed(1)} A design current` });
        } else if (ctPrimaryA < 1.25 * designA - 1e-9) {
          checks.push({ label: 'CT ratio', status: 'warn', text: `${ctPrimaryA}/${ctSecondaryA} A has less than 25 % margin over ${designA.toFixed(1)} A` });
        } else {
          checks.push({ label: 'CT ratio', status: 'ok', text: `${ctPrimaryA}/${ctSecondaryA} A covers ${designA.toFixed(1)} A` });
        }
      }
    }

    if (hasCable) {
      if (c.cableMetal === 'cu' || c.cableMetal === 'al') {
        cableMetal = c.cableMetal;
      } else {
        cableMetal = 'cu';
        suggested.add('cableMetal');
      }
      if (pos(c.cableMm2)) {
        cableMm2 = c.cableMm2;
      } else {
        cableMm2 = suggestCableMm2(busFaultKa, clearingS, cableMetal);
        suggested.add('cableMm2');
      }

      if (busFaultKa !== undefined) {
        const holdKa = (cableK(cableMetal) * cableMm2) / (1000 * Math.sqrt(clearingS));
        const metalText = cableMetal === 'al' ? 'Al' : 'Cu';
        if (holdKa < busFaultKa - 1e-9) {
          checks.push({
            label: 'Cable fault withstand',
            status: 'bad',
            text: `${cableMm2} mm² ${metalText} holds ${holdKa.toFixed(1)} kA for ${fmtUpTo(clearingS, 2)} s against ${busFaultKa.toFixed(1)} kA bus fault`
          });
        } else {
          checks.push({
            label: 'Cable fault withstand',
            status: 'ok',
            text: `${cableMm2} mm² ${metalText} holds ${holdKa.toFixed(1)} kA for ${fmtUpTo(clearingS, 2)} s against ${busFaultKa.toFixed(1)} kA bus fault`
          });
        }
      }

      if (pos(c.cableRatedA)) {
        if (designA !== undefined && c.cableRatedA < designA - 1e-9) {
          checks.push({ label: 'Cable current rating', status: 'bad', text: `${fmtUpTo(c.cableRatedA, 1)} A is below the ${designA.toFixed(1)} A design current` });
        } else {
          checks.push({ label: 'Cable current rating', status: 'ok', text: designA !== undefined ? `${fmtUpTo(c.cableRatedA, 1)} A covers ${designA.toFixed(1)} A` : `${fmtUpTo(c.cableRatedA, 1)} A` });
        }
      } else {
        checks.push({ label: 'Cable current rating', status: 'info', text: 'cable current rating not entered: check against manufacturer data' });
      }
    }

    const vt = c.vt ?? (c.type === 'generator' || c.type === 'bus-vt' || (c.type === 'outgoing' && !!c.toSection));
    const syncCheck = defaultSyncCheck(c);
    const relays = c.relays !== undefined ? [...c.relays] : defaultRelays(c, syncCheck);

    return {
      no,
      cubicle: c,
      name,
      connectedTo,
      ...(ratedKva !== undefined ? { ratedKva } : {}),
      ...(demandKva !== undefined ? { demandKva } : {}),
      ...(currentA !== undefined ? { currentA } : {}),
      ...(designA !== undefined ? { designA } : {}),
      ...(breakerA !== undefined ? { breakerA } : {}),
      ...(breakerKa !== undefined ? { breakerKa } : {}),
      ...(ctPrimaryA !== undefined ? { ctPrimaryA } : {}),
      ...(ctSecondaryA !== undefined ? { ctSecondaryA } : {}),
      vt,
      ...(cableMm2 !== undefined ? { cableMm2 } : {}),
      ...(cableMetal !== undefined ? { cableMetal } : {}),
      suggested,
      relays,
      syncCheck,
      checks,
      status: worstStatus(checks)
    };
  });

  // Section summaries and whole-panel totals.
  const secList: ('A' | 'B')[] = sectionsCount === 2 ? ['A', 'B'] : ['A'];
  const sections: SyncSectionSummary[] = secList.map((section) => ({
    section,
    sets: secSets[section],
    ratedKva: secSets[section].reduce((sum, s) => sum + s.kva, 0),
    demandKva: Math.hypot(secKw[section], secKvar[section]),
    demandKw: secKw[section]
  }));

  const installedKva = panelActiveSets.reduce((sum, s) => sum + s.kva, 0);
  const installedKw = panelActiveSets.reduce((sum, s) => sum + s.kw, 0);
  const hasNPlusOne = panelActiveSets.some((s) => sourcesById.get(s.sourceId)?.nPlusOne);
  const largestKva = panelActiveSets.length ? Math.max(...panelActiveSets.map((s) => s.kva)) : 0;
  const largestKw = panelActiveSets.length ? Math.max(...panelActiveSets.map((s) => s.kw)) : 0;
  const firmKva = hasNPlusOne ? Math.max(0, installedKva - largestKva) : installedKva;
  const firmKw = hasNPlusOne ? Math.max(0, installedKw - largestKw) : installedKw;

  const totalKw = secKw.A + secKw.B;
  const totalKvar = secKvar.A + secKvar.B;
  const totalKva = Math.hypot(totalKw, totalKvar);
  const demandA = kv ? totalKva / (SQRT3 * kv) : undefined;
  const totals: SyncTotals = {
    installedKva,
    installedKw,
    firmKva,
    firmKw,
    demandKva: totalKva,
    demandKw: totalKw,
    ...(demandA !== undefined ? { demandA } : {})
  };

  // Load sharing and starting table: 1..N active sets in startOrder.
  const orderedSets: SyncSet[] = [];
  const activeByKey = new Map(panelActiveSets.map((s) => [s.key, s]));
  const seenStart = new Set<string>();
  for (const k of panel.startOrder ?? []) {
    const s = activeByKey.get(k);
    if (s && !seenStart.has(k)) { orderedSets.push(s); seenStart.add(k); }
  }
  for (const s of panelActiveSets) {
    if (!seenStart.has(s.key)) orderedSets.push(s);
  }

  const sharing: SyncSharingRow[] = orderedSets.map((_, i) => {
    const running = i + 1;
    const runningSets = orderedSets.slice(0, running);
    const capacityKva = runningSets.reduce((sum, s) => sum + s.kva, 0);
    const capacityKw = runningSets.reduce((sum, s) => sum + s.kw, 0);
    if (totalKva <= 1e-9 && totalKw <= 1e-9) {
      return { running, sets: runningSets, capacityKva, capacityKw, loadKva: 0, loadKw: 0, status: 'info', text: 'no demand' };
    }
    if (capacityKva <= 0 && capacityKw <= 0) {
      return { running, sets: runningSets, capacityKva, capacityKw, loadKva: totalKva, loadKw: totalKw, status: 'bad', text: 'no set capacity' };
    }
    const kwPct = capacityKw > 0 ? (totalKw / capacityKw) * 100 : 0;
    const kvaPct = capacityKva > 0 ? (totalKva / capacityKva) * 100 : 0;
    const loadingPct = Math.max(kwPct, kvaPct);
    const maxMinLoad = Math.max(...runningSets.map((s) => s.minLoadPct));

    let status: MvCheckStatus;
    let text: string;
    if (loadingPct > 100 + 1e-9) {
      status = 'bad';
      text = 'overloaded: shed load until another set is in';
    } else if (loadingPct > startNextPct + 1e-9) {
      status = 'warn';
      text = 'above the start level: the next set starts';
    } else if (loadingPct < maxMinLoad - 1e-9) {
      status = 'warn';
      text = `under the minimum load of ${fmtUpTo(maxMinLoad, 1)} %`;
    } else {
      status = 'ok';
      text = 'within limits';
    }
    return { running, sets: runningSets, capacityKva, capacityKw, loadKva: totalKva, loadKw: totalKw, loadingPct, status, text };
  });

  // Bus section running cases: closed (A + B) and, with two sections, A and B alone.
  const makeSectionCase = (bus: 'A + B' | 'A' | 'B', caseSets: SyncSet[], loadKw: number, loadKva: number): SyncSectionCase => {
    const capacityKw = caseSets.reduce((sum, s) => sum + s.kw, 0);
    const capacityKva = caseSets.reduce((sum, s) => sum + s.kva, 0);
    const setsFaultKa = setsFaultOf(project, grid, caseSets, sourcesById);
    if (loadKw <= 1e-9) {
      return {
        bus,
        sets: caseSets,
        capacityKw,
        loadKw: 0,
        ...(setsFaultKa !== undefined ? { setsFaultKa } : {}),
        status: 'info',
        text: 'no demand'
      };
    }
    if (!caseSets.length) {
      return {
        bus,
        sets: caseSets,
        capacityKw: 0,
        loadKw,
        ...(setsFaultKa !== undefined ? { setsFaultKa } : {}),
        status: 'bad',
        text: 'no set on this section'
      };
    }
    if (capacityKw <= 0) {
      return {
        bus,
        sets: caseSets,
        capacityKw: 0,
        loadKw,
        ...(setsFaultKa !== undefined ? { setsFaultKa } : {}),
        status: 'bad',
        text: 'no set capacity'
      };
    }
    // The higher of the kW (engine) and kVA (alternator) loading, as in the load sharing table.
    const loadingPct = Math.max(loadKw / capacityKw, loadKva / capacityKva) * 100;
    const maxSetKw = Math.max(...caseSets.map((s) => s.kw));
    const oneOutKw = capacityKw - maxSetKw;
    const oneOutKva = capacityKva - Math.max(...caseSets.map((s) => s.kva));
    const oneOutPct = caseSets.length > 1 && oneOutKw > 0 && oneOutKva > 0 ? Math.max(loadKw / oneOutKw, loadKva / oneOutKva) * 100 : undefined;

    let status: MvCheckStatus;
    let text: string;
    if (loadingPct > 100 + 1e-9) {
      status = 'bad';
      text = 'overloaded';
    } else if (oneOutPct === undefined) {
      status = 'warn';
      text = bus === 'A + B' ? 'no spare set' : `no spare set: close the bus section if ${caseSets[0].label} stops`;
    } else if (oneOutPct > 100 + 1e-9) {
      status = 'warn';
      text = 'overloaded with one set out';
    } else {
      status = 'ok';
      text = bus === 'A + B' && normal === 'closed' ? 'normal position' : 'holds with one set out';
    }

    return {
      bus,
      sets: caseSets,
      capacityKw,
      loadKw,
      loadingPct,
      ...(oneOutPct !== undefined ? { oneOutPct } : {}),
      ...(setsFaultKa !== undefined ? { setsFaultKa } : {}),
      status,
      text
    };
  };

  const sectionCases: SyncSectionCase[] = [
    makeSectionCase('A + B', panelActiveSets, totalKw, totalKva),
    ...(sectionsCount === 2 ? [makeSectionCase('A', secSets.A, secKw.A, Math.hypot(secKw.A, secKvar.A)), makeSectionCase('B', secSets.B, secKw.B, Math.hypot(secKw.B, secKvar.B))] : [])
  ];

  const notes: string[] = [];
  for (const [section, dem, feeders] of [['A', demA, nFeedA], ['B', demB, nFeedB]] as const) {
    if (dem.kva > 1e-9 && !feeders) notes.push(`No feeder to MV switchboard section ${section}: its ${fmtUpTo(dem.kva, 0)} kVA is not counted`);
  }
  if (normal === 'open' && sectionsCount === 2) {
    for (const c of sectionCases) {
      if ((c.bus === 'A' || c.bus === 'B') && (c.status === 'warn' || c.status === 'bad')) {
        notes.push(`Bus section normally open: section ${c.bus} alone — ${c.text}`);
      }
    }
  }

  return {
    panel,
    ...(grid ? { grid } : {}),
    ...(kv !== undefined ? { kv } : {}),
    ...(ratedKv !== undefined ? { ratedKv } : {}),
    sectionsCount,
    normal,
    operation,
    clearingS,
    busbarA,
    busbarSuggested,
    withstandKa,
    withstandS,
    withstandSuggested,
    withstandCheck,
    ...(busFaultKa !== undefined ? { busFaultKa } : {}),
    rows,
    sections,
    totals,
    sharing,
    sectionCases,
    notes
  };
}
