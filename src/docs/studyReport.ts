import { pageTitleBlock } from './sldSheet';
import { factorsText } from '../calc/installation';
import { tapBoostPct } from '../calc/transformerVoltage';
import { cableDataNotice } from '../calc/cableTable';
import { CALC_DISCLAIMER } from '../calc/statusText';
import { REPORT_STATUS_TEXT, STATUS_TEXT, type ReportStatus } from '../calc/statusText';
import type { FeederResult, Status } from '../calc/electrical';
import { cableLengthM, cableSizeText, conductorText, feedsFault, GENERATOR_XD_SUBTRANSIENT_PCT, INVERTER_FAULT_MULTIPLE, MV_INVERTER_FAULT_MULTIPLE, resistanceFactor } from '../calc/electrical';
import { familyOfType } from '../calc/cableFamily';
import { systemVoltagesV, systemVoltageText } from '../calc/boardVoltage';
import { signedPct, vdCases } from '../calc/voltageRise';
import type { EarthingResult } from '../calc/earthing';
import { phaseBalance, PHASE_UNBALANCE_CHECK_PCT } from '../calc/phaseBalance';
import { unbalancedFlow, VOLTAGE_UNBALANCE_LIMIT_PCT } from '../calc/unbalancedFlow';
import { breakerTypeOf, cpcOf, disconnectionLabel, evaluateStandbyEarthingAll, sensitivityMarginOf } from '../calc/earthing';
import type { SelectivityResult } from '../calc/protection';
import { isScheduleCircuit } from '../calc/loadSchedule';
import { boardRatedA, boardSummary, boardsInSupplyOrder } from '../calc/summary';
import { settingsOf } from '../calc/sizing';
import { planPfc, pfcPlanOf, STRATEGY_LABEL } from '../calc/pfc';
import { sizeGeneratorByBoards, sizeTransformers, txGenPlanOf, txGenSizeList, type TxRow } from '../calc/txGen';
import { txSizeListText } from '../calc/sizeLists';
import { parallelOperation } from '../calc/parallelTx';
import { existingChecks } from '../calc/existing';
import { MATERIAL_LABEL, sizeRiser } from '../calc/busbar';
import { motorStartVdLimit, vdRow, type VdRow } from '../calc/voltageDrop';
import { incomerBasis, motorsRun, MOTOR_LOCKED_ROTOR_MULTIPLE, MOTOR_RX } from '../calc/electrical';
import { baseMvaOf, lvBase, puElements, puFaultAt } from '../calc/perUnit';
import { faultPointResults } from '../calc/faultPoints';
import { minFaultAtBoardKa } from '../calc/minFault';
import { phaseNeutralFault } from '../calc/phaseNeutral';
import { incomerBreakerCheck, type IncomerBreakerCheck } from '../calc/incomerBreaker';
import { GENERATOR_XD_TRANSIENT_PCT, MOTOR_START_DIP_LIMIT_PCT } from '../calc/motor';
import type { ResultLayers } from '../diagram/annotations';
import type { ColorBy } from '../diagram/heatmap';
import { currentRevision } from '../model/revisions';
import type { Board, Feeder, GridSource, MvRelay, MvSource, MvSourceKind, Project, StudyReportKind, StudyReportSetup } from '../types';
import { dropBlankColumns, esc, fig, Figure, isNumericCell, isNumericColumn, REPORT_CSS, reportStatusOf } from './report';
import { PRINT, statusSpan } from './printStyles';
import { destMarker } from './outline';
import { buildResults, resultsSections } from './compliance';
import { equipmentData, planAppendices } from './appendices';
import { cableStatus, distributionSection, loadSection, structureSection } from './calcSections';
import { buildDesignBasis, designBasisSections } from './designBasis';
import type { ReportType } from './reportTypes';
import { buildCalcRecord, calcRecordHtml } from './calcRecord';
import { docFooter, pageFrameCss } from './printDoc';
import { numberSubsections, coverPageHtml, numberSections, REPORT_DOC_CSS, reportDoc, tocHtml, type ReportMeta } from './reportFrame';
import { cableTypeOf, fireRatingIssues } from '../model/cableTypes';
import { cableSchedule } from './schedules';
import { fmtUpTo } from '../util/format';
import { mvMinNetworkText, mvNetworkText, rmuSource } from '../calc/hvSupply';
import { onMvSide } from '../diagram/mvArrangement';
import { mvBusCases, mvSourceChecks, mvSwitchgearCheck } from '../calc/mvChecks';
import { mvGradingChains, type MvGradingChain } from '../calc/mvGrading';
import { gradingChartSvg, mvGradingChart } from '../calc/mvGradingChart';
import { mvFirmKva, mvRatedKva, mvSourceFormsIsland, mvSourceGridId, mvSourceIsMachine, mvSourcesOf } from '../calc/mvSources';

/** Submission reports for chosen studies on a chosen part of the network:
 * e.g. only the short circuit study, only for MDB-3 and what it feeds.
 * Calculations always run on the whole network (a board's fault level and
 * voltage depend on everything upstream of it); the report only shows the
 * boards and circuits in scope, with an SLD of just that part. */

export interface StudyInfo {
  key: StudyReportKind;
  label: string;
  title: string; // report heading
  description: string;
  /** Result labels and colouring on the study's SLD (none = no SLD). */
  sld?: { layers: ResultLayers; colorBy: ColorBy; note: string };
}

const NO_LAYERS: ResultLayers = { current: false, voltage: false, vd: false, fault: false, pf: false, loading: false };

export const STUDIES: StudyInfo[] = [
  { key: 'load', label: 'Load assessment', title: 'Load assessment', description: 'Connected load, demand, maximum demand and the design load of each main board', sld: undefined },
  { key: 'sizing', label: 'Transformer & generator', title: 'Transformer and standby generator sizing', description: 'Transformer per main board (size, loading, fault level, main breaker) and the standby generator from the boards on it', sld: undefined },
  { key: 'dist', label: 'LV distribution', title: 'LV distribution', description: 'Boards with bus ratings and loading, and the major feeders between them', sld: undefined },
  { key: 'cable', label: 'Cable & breaker sizing', title: 'Cable and breaker sizing', description: 'Ib ≤ In ≤ Iz with installation method, ambient / ground and grouping derating, voltage drop',
    sld: { layers: { ...NO_LAYERS, current: true, loading: true }, colorBy: 'utilisation', note: 'Current and breaker loading; colour = design current ÷ cable rating' } },
  { key: 'lf', label: 'Load flow & voltage drop', title: 'Load flow and voltage drop study', description: 'Busbar demand, current, power factor and voltage; feeder current and voltage drop from the source',
    sld: { layers: { ...NO_LAYERS, current: true, voltage: true, vd: true }, colorBy: 'vd', note: 'Current, busbar voltage and total voltage drop; colour = voltage drop ÷ limit' } },
  { key: 'sc', label: 'Short circuit', title: 'Short circuit study', description: 'Fault levels at every busbar, breaking capacity of every breaker, fault at the cable ends',
    sld: { layers: { ...NO_LAYERS, fault: true }, colorBy: 'fault', note: 'Ik″ = prospective 3-phase fault current; colour = fault at the breaker ÷ its breaking capacity' } },
  { key: 'disc', label: 'Discrimination', title: 'Protection discrimination study', description: 'Selectivity between each breaker and the one above it', sld: undefined },
  { key: 'earth', label: 'Earth fault loop', title: 'Earth fault loop impedance and disconnection', description: 'Zs, earth fault current, disconnection time and protective conductor size',
    sld: { layers: NO_LAYERS, colorBy: 'earth', note: 'Zs against the largest Zs that disconnects in time' } },
  { key: 'phase', label: 'Phase balance', title: 'Phase balance', description: 'Demand current on R / Y / B at every board, estimated neutral current and current unbalance; single-phase circuits without a phase flagged', sld: undefined },
  { key: 'busbar', label: 'Busbar risers', title: 'Busbar trunking risers', description: 'Busway rating (copper / aluminium), conductor area, voltage drop per floor, short-circuit withstand, size and weight (tables only)', sld: undefined },
  { key: 'pfc', label: 'Power factor correction', title: 'Power factor correction', description: 'Capacitor banks as planned (central / group / individual): kvar, steps, detuning, breaker and cable, PF before and after', sld: undefined },
  { key: 'schedules', label: 'Cable schedule', title: 'Cable schedule', description: 'The cable schedule for the boards in scope',
    sld: { layers: NO_LAYERS, colorBy: 'none', note: 'Boards, circuits, breakers and cables as designed' } }
];
export const studyInfo = (k: StudyReportKind) => STUDIES.find((s) => s.key === k)!;

export const DEFAULT_SETUP: StudyReportSetup = { boards: [], downstream: true, studies: ['sc'], sld: true, separate: false };
export const setupOf = (p: Project): StudyReportSetup => ({ ...DEFAULT_SETUP, ...p.studyReport });

// ---- Scope -----------------------------------------------------------------

export interface Scope {
  /** Boards in the report, in supply order. */
  boards: Board[];
  ids: Set<string>;
  /** Top boards of the scope (their supply is outside it, or they're mains). */
  roots: Board[];
  /** Outgoing circuits of the boards in scope (without load schedule circuits). */
  feeders: Feeder[];
  /** Final circuits of the DBs in scope (load schedules). */
  finals: Feeder[];
  /** Cables feeding the scope's top boards from outside it. */
  incomers: Feeder[];
  all: boolean;
}

/** Whole installation or the selected boards (older reports: all when none chosen). */
export const scopeMode = (setup: Pick<StudyReportSetup, 'boards' | 'mode'>): 'all' | 'selected' => setup.mode ?? (setup.boards.length ? 'selected' : 'all');
/** Chosen boards that no longer exist (e.g. a saved set after a rename). */
export const missingBoards = (project: Project, boards: string[]) => boards.filter((id) => !project.boards.some((b) => b.id === id));

export function scopeOf(project: Project, setup: Pick<StudyReportSetup, 'boards' | 'downstream' | 'mode'>): Scope {
  const known = new Set(project.boards.map((b) => b.id));
  const chosen = setup.boards.filter((id) => known.has(id));
  const ids = new Set<string>(scopeMode(setup) === 'all' ? project.boards.map((b) => b.id) : chosen);
  if (setup.downstream) {
    let grew = true;
    while (grew) {
      grew = false;
      for (const b of project.boards) if (b.upstreamId && ids.has(b.upstreamId) && !ids.has(b.id)) { ids.add(b.id); grew = true; }
    }
  }
  const boards = boardsInSupplyOrder(project).filter((b) => ids.has(b.id));
  const roots = boards.filter((b) => !b.upstreamId || !ids.has(b.upstreamId));
  const inScope = project.feeders.filter((f) => ids.has(f.boardId));
  return {
    boards, ids, roots,
    feeders: inScope.filter((f) => !isScheduleCircuit(f)),
    finals: inScope.filter(isScheduleCircuit),
    incomers: roots.map((r) => project.feeders.find((f) => f.feedsBoardId === r.id && f.boardId === r.upstreamId)).filter((f): f is Feeder => !!f),
    all: ids.size === project.boards.length && project.boards.length > 0
  };
}

/** The part of the network drawn on a scoped SLD: the boards in scope and
 * their circuits. Top boards keep their upstream reference, so the drawing
 * shows what feeds them. */
export function drawingProject(project: Project, scope: Scope): Project {
  return { ...project, boards: project.boards.filter((b) => scope.ids.has(b.id)), feeders: project.feeders.filter((f) => scope.ids.has(f.boardId)), ties: (project.ties ?? []).filter((t) => scope.ids.has(t.a) && scope.ids.has(t.b)) };
}

export function scopeText(project: Project, scope: Scope): string {
  if (scope.all) return `Whole installation (${scope.boards.length} boards)`;
  const below = scope.boards.filter((b) => !scope.roots.includes(b)).map((b) => b.id);
  return `${scope.roots.map((b) => b.id).join(', ')}${below.length ? ` and downstream: ${below.join(', ')}` : ''}`;
}

// ---- Sections ----------------------------------------------------------------

/** Text, a plain number, a calculated figure (printed with its format, a real number in Excel) or a value with a status. */
export type Cell = string | number | Figure | { v: string | number; s: ReportStatus };
/** `appendix`: a long detail table printed in the appendices, not in the section. */
export interface Table { title?: string; headers: string[]; rows: Cell[][]; appendix?: boolean | import('./appendices').AppendixKind }
export interface Section {
  key: StudyReportKind;
  title: string;
  method: string[];
  summary: { label: string; value: string; status?: Status }[];
  tables: Table[];
  statuses: Status[];
  /** Standard layout (calcSections.ts): inputs, design criteria, feeder cards, verification. */
  inputs?: [string, string][];
  criteria?: [string, string][];
  cards?: { title: string; rows: [string, Cell][] }[];
  verification?: Table;
  /** Charts printed after the tables (black-and-white SVG drawn in currentColor). */
  figures?: { title: string; svg: string }[];
}

export interface CalcData {
  project: Project; // the calculated project (last run)
  results: FeederResult[];
  earthing: EarthingResult[];
  selectivity: SelectivityResult[];
}

const LABEL: Record<Status, string> = STATUS_TEXT;
const S = (s: Status): Cell => ({ v: LABEL[s], s });
const NOT_CHECKED: Cell = { v: REPORT_STATUS_TEXT.nc, s: 'nc' };
const worst = (xs: Status[]): Status => (xs.includes('bad') ? 'bad' : xs.includes('warn') ? 'warn' : 'ok');
const tally = (xs: Status[]) => `${xs.filter((x) => x === 'ok').length} pass · ${xs.filter((x) => x === 'warn').length} warning · ${xs.filter((x) => x === 'bad').length} fail`;

const MV_KIND_LABEL: Record<MvSourceKind, string> = {
  generator: 'Genset',
  pv: 'Solar PV',
  battery: 'Battery',
  wind: 'Wind',
  other: 'Other'
};

/** Grid sources with MV generation that apply to `scope`: all of them when `scope.all`, else those feeding an MV-side board in scope. */
function mvGridsInScope(p: Project, scope: Scope): GridSource[] {
  const all = mvSourcesOf(p);
  if (!all.length) return [];
  const grids = (p.gridSources ?? []).filter((g) => all.some((s) => mvSourceGridId(p, s) === g.id));
  if (scope.all) return grids;
  const fed = new Set(
    scope.boards
      .filter(onMvSide)
      .map((b) => {
        const rmu = b.rmu?.trim();
        return rmu ? rmuSource(p, rmu)?.id : p.gridSources?.[0]?.id;
      })
      .filter((id): id is string => !!id)
  );
  return grids.filter((g) => fed.has(g.id));
}

function mvSourcesTable(p: Project, grids: GridSource[]): Table | undefined {
  if (!grids.length) return undefined;
  const gridById = new Map(grids.map((g) => [g.id, g]));
  const sources = mvSourcesOf(p).filter((s) => {
    const gid = mvSourceGridId(p, s);
    return !!gid && gridById.has(gid);
  });
  if (!sources.length) return undefined;
  const pos = (v: number | undefined): v is number => typeof v === 'number' && Number.isFinite(v) && v > 0;
  const showBus = sources.some((s) => s.section === 'B') || grids.some((g) => !!g.couplerOpen);
  const showFirm = sources.some(mvSourceFormsIsland);
  const showStepUp = sources.some((s) => !!s.stepUp && pos(s.stepUp.kva));
  const showKwh = sources.some((s) => s.kind === 'battery' && pos(s.kwh));
  const showMinLoad = sources.some((s) => s.kind === 'generator' && pos(s.minLoadPct));
  const allMachine = sources.every(mvSourceIsMachine);
  const allInverter = sources.every((s) => !mvSourceIsMachine(s));
  const faultHeader = allMachine ? 'X″d (%)' : allInverter ? '× In' : 'X″d / × In';
  const stepUpText = (s: MvSource, kv: number): string => {
    if (!s.stepUp || !pos(s.stepUp.kva)) return '—';
    const parts = [
      `${Math.round(s.stepUp.kva).toLocaleString('en-US')} kVA`,
      Number.isFinite(s.stepUp.zPct) ? `${+s.stepUp.zPct.toFixed(1)} %` : '— %',
      ...(pos(s.stepUp.lvKv) && pos(kv) ? [`${+s.stepUp.lvKv.toFixed(3)}/${+kv.toFixed(3)} kV`] : [])
    ];
    return parts.join(' · ');
  };
  const faultParam = (s: MvSource): string => {
    if (mvSourceIsMachine(s)) {
      const xd = pos(s.xdPct) ? s.xdPct : GENERATOR_XD_SUBTRANSIENT_PCT;
      return allMachine ? String(+xd.toFixed(1)) : `${+xd.toFixed(1)} %`;
    }
    const k = pos(s.faultMultiple)
      ? s.faultMultiple
      : (s.kind === 'pv' || s.kind === 'wind' || s.kind === 'battery' ? MV_INVERTER_FAULT_MULTIPLE[s.kind] : INVERTER_FAULT_MULTIPLE);
    return allInverter ? String(+k.toFixed(2)) : `${+k.toFixed(2)} × In`;
  };
  const headers = [
    'Grid source', 'Source', 'Kind',
    ...(showBus ? ['Bus'] : []),
    'Sets × kVA', 'Rated (kVA)',
    ...(showFirm ? ['Firm N−1 (kVA)'] : []),
    ...(showKwh ? ['kWh'] : []),
    ...(showMinLoad ? ['Min load (%)'] : []),
    ...(showStepUp ? ['Step-up transformer'] : []),
    faultHeader, 'In service'
  ];
  const rows: Cell[][] = sources.map((s) => {
    const g = gridById.get(mvSourceGridId(p, s)!)!;
    const u = pos(s.units) && s.units > 1 ? Math.round(s.units) : 1;
    const setsText = `${u} × ${Math.round(s.kva).toLocaleString('en-US')}${s.nPlusOne ? ' (N+1)' : ''}`;
    return [
      `${g.name} · ${+g.kv.toFixed(3)} kV`,
      s.name || s.id,
      MV_KIND_LABEL[s.kind],
      ...(showBus ? [s.section === 'B' ? 'B' : 'A'] : []),
      setsText,
      fig.fixed(mvRatedKva(s), 0),
      ...(showFirm ? [mvSourceFormsIsland(s) ? fig.fixed(mvFirmKva(s), 0) : '—'] : []),
      ...(showKwh ? [s.kind === 'battery' && pos(s.kwh) ? fig.fixed(s.kwh, 0) : '—'] : []),
      ...(showMinLoad ? [s.kind === 'generator' && pos(s.minLoadPct) ? fig.loading(s.minLoadPct) : '—'] : []),
      ...(showStepUp ? [stepUpText(s, g.kv)] : []),
      faultParam(s),
      s.off ? 'No' : 'Yes'
    ];
  });
  return { title: 'MV sources', headers, rows };
}

function mvChecksTable(p: Project, grids: GridSource[]): { table?: Table; statuses: Status[] } {
  if (!grids.length) return { statuses: [] };
  const gridById = new Map(grids.map((g) => [g.id, g]));
  const groups = mvSourceChecks(p).filter((gc) => gridById.has(gc.gridId));
  const statuses: Status[] = groups.flatMap((gc) =>
    gc.checks.filter((k) => k.status === 'bad' || k.status === 'warn').map((k) => k.status as Status)
  );
  const rows: Cell[][] = [];
  for (const gc of groups) {
    const g = gridById.get(gc.gridId)!;
    const head = `${gc.gridName} · ${+g.kv.toFixed(3)} kV`;
    const dem = `${Math.round(gc.demandKva).toLocaleString('en-US')} kVA demand`;
    gc.checks.forEach((k, i) => {
      const gridCell = i === 0 ? `${head} · ${dem}` : '';
      rows.push([gridCell, k.label, k.text, k.status === 'info' ? '—' : S(k.status)]);
    });
  }
  return {
    table: rows.length ? { title: 'MV generation checks', headers: ['Grid source', 'Check', 'Value', 'Result'], rows } : undefined,
    statuses
  };
}

function mvFaultsTable(p: Project, grids: GridSource[]): Table | undefined {
  if (!grids.length) return undefined;
  const anySwb = grids.some((g) => typeof g.mvSwbKa === 'number' && Number.isFinite(g.mvSwbKa) && g.mvSwbKa > 0);
  const rows: Cell[][] = [];
  for (const g of grids) {
    const cases = mvBusCases(p, g);
    if (!cases.length) continue;
    const swg = mvSwitchgearCheck(p, g);
    const gLabel = `${g.name} · ${+g.kv.toFixed(3)} kV`;
    for (const c of cases) {
      rows.push([
        gLabel,
        c.bus,
        c.caseLabel,
        c.sourcesIn.length ? c.sourcesIn.join(', ') : '—',
        fig.fault(c.ikMaxKa),
        c.ikMinKa !== undefined ? fig.fault(c.ikMinKa) : '—',
        c.peakKa !== undefined ? fig.fault(c.peakKa) : '—',
        ...(anySwb ? [swg ? `${swg.ratedKa} / ${swg.durationS} s (peak ${+swg.ratedPeakKa.toFixed(1)})` : '—', swg ? S(swg.caseStatus(c)) : '—'] : [])
      ]);
    }
  }
  if (!rows.length) return undefined;
  return {
    title: 'Fault levels at the MV switchboard',
    headers: ['Grid source', 'Bus', 'Case', 'Sources in', 'Ik″ max (kA)', 'Ik min (kA)', 'Peak ip (kA)', ...(anySwb ? ['Switchgear (kA)', 'Result'] : [])],
    rows
  };
}

/** MV grading chains (RMU → transformer → main board) in `scope` that have at least one check. */
function mvChainsInScope(p: Project, scope: Scope): MvGradingChain[] {
  if (!(p.rmus?.length || p.boards.some((b) => b.rmu?.trim()))) return [];
  return mvGradingChains(p).filter((c) => c.checks.length > 0 && (scope.all || scope.ids.has(c.board.id)));
}

/** "MV protection settings": the tee-off relays / fuses, MV incomer and upstream relays of the chains; columns only when used. */
function mvProtectionTable(chains: MvGradingChain[]): Table | undefined {
  type Dev = { name: string; feeds: string; relay?: MvRelay; fuseA?: number; points?: number };
  const devs: Dev[] = [];
  const seen = new Set<string>();
  const add = (key: string, d: Dev) => { if (!seen.has(key)) { seen.add(key); devs.push(d); } };
  const pos = (v: number | undefined): v is number => typeof v === 'number' && Number.isFinite(v) && v > 0;
  const hasRelay = (r: MvRelay | undefined): r is MvRelay => !!r && (pos(r.pickupA) || pos(r.highSetA) || pos(r.earthPickupA));
  for (const c of chains) {
    const feeds = `${Math.round(c.tx.kva).toLocaleString('en-US')} kVA → ${c.board.id}`;
    if (c.rmu.tOff === 'vcb' && hasRelay(c.rmu.relay)) add(`t:${c.rmu.name}`, { name: `${c.rmu.name} tee-off relay`, feeds, relay: c.rmu.relay });
    else if (c.rmu.tOff === 'fuse' && (pos(c.rmu.fuseA) || (c.rmu.fusePoints?.length ?? 0) >= 2)) add(`t:${c.rmu.name}`, { name: `${c.rmu.name} tee-off fuse`, feeds, fuseA: c.rmu.fuseA, points: c.rmu.fusePoints?.length });
  }
  for (const c of chains) {
    const g = c.grid;
    if (!g) continue;
    if (hasRelay(g.incomerRelay)) add(`i:${g.id}`, { name: 'MV incomer', feeds: `${g.name} MV switchboard`, relay: g.incomerRelay });
    if (hasRelay(g.upstreamRelay)) add(`u:${g.id}`, { name: `${g.name} upstream`, feeds: `${g.name} supply`, relay: g.upstreamRelay });
  }
  if (!devs.length) return undefined;
  const anyRelay = devs.some((d) => d.relay);
  const anyHigh = devs.some((d) => pos(d.relay?.highSetA));
  const anyEarth = devs.some((d) => pos(d.relay?.earthPickupA));
  const anyFuse = devs.some((d) => d.relay === undefined);
  const anyPoints = devs.some((d) => pos(d.points));
  const num = (v: number | undefined, dp = 0) => (pos(v) ? (dp ? String(+v.toFixed(dp)) : Math.round(v).toLocaleString('en-US')) : '—');
  const headers = [
    'Device', 'Feeds',
    ...(anyRelay ? ['CT ratio', 'Curve', 'I> (A)', 'TMS'] : []),
    ...(anyHigh ? ['I>> (A)', 'I>> delay (s)'] : []),
    ...(anyEarth ? ['Ie> (A)', 'Ie curve', 'Ie TMS'] : []),
    ...(anyFuse ? ['Fuse (A)'] : []),
    ...(anyPoints ? ['Fuse curve'] : [])
  ];
  const rows: Cell[][] = devs.map((d) => {
    const r = d.relay;
    return [
      d.name, d.feeds,
      ...(anyRelay ? [r?.ctRatio?.trim() || '—', r && pos(r.pickupA) ? (r.curve ?? 'SI') : '—', num(r?.pickupA), r && pos(r.pickupA) ? num(r.tms, 2) : '—'] : []),
      ...(anyHigh ? [num(r?.highSetA), r && pos(r.highSetA) ? String(+(r.highSetDelayS ?? 0.05).toFixed(2)) : '—'] : []),
      ...(anyEarth ? [num(r?.earthPickupA), r && pos(r.earthPickupA) ? (r.earthCurve ?? r.curve ?? 'SI') : '—', r && pos(r.earthPickupA) ? num(r.earthTms, 2) : '—'] : []),
      ...(anyFuse ? [r ? '—' : num(d.fuseA)] : []),
      ...(anyPoints ? [pos(d.points) ? `${d.points} maker's points` : r ? '—' : 'Generic'] : [])
    ];
  });
  return { title: 'MV protection settings', headers, rows };
}

export function buildSection(key: StudyReportKind, data: CalcData, scope: Scope): Section {
  if (key === 'load') return loadSection(data, scope, studyInfo(key).title);
  if (key === 'dist') return distributionSection(data, scope, studyInfo(key).title);
  return structureSection(baseSection(key, data, scope), data, scope);
}

function baseSection(key: StudyReportKind, data: CalcData, scope: Scope): Section {
  const p = data.project;
  const byId = new Map(data.results.map((r) => [r.feeder.id, r]));
  const res = (fs: Feeder[]) => fs.map((f) => byId.get(f.id)).filter((r): r is FeederResult => !!r);
  const circuits = [...scope.incomers, ...scope.feeders];
  const to = (f: Feeder) => f.feedsBoardId ?? f.name;
  const tag = (f: Feeder) => (scope.incomers.includes(f) ? `${f.id} (incomer)` : f.id);
  const lenCell = (f: Feeder): number | '—' => (f.inlineTx && f.lengthM === 0 ? '—' : fig.plain(cableLengthM(f.lengthM), 2));
  const lfCableText = (f: Feeder) => {
    const s = conductorText(f);
    if (f.busduct || (f.inlineTx && !(f.lengthM > 0))) return s;
    return familyOfType(f.cableType).conductor === 'al' ? `${s} (Al)` : s;
  };
  const info = studyInfo(key);

  if (key === 'sc') {
    const sums = scope.boards.map((b) => boardSummary(p, b));
    // Every breaker in scope, final circuits included.
    const rs = res([...circuits, ...scope.finals]);
    const making = rs.filter((r) => r.making);
    const incs = scope.boards.map((b) => incomerBreakerCheck(p, b)).filter((c): c is IncomerBreakerCheck => !!c);
    const statuses = [...rs.map((r) => r.icuStatus), ...making.map((r) => r.making!.status), ...incs.map((c) => c.status)];
    // The same impedances in per unit on the project's base (src/calc/perUnit.ts).
    const pu3 = (v: number) => (Number.isFinite(v) ? v.toFixed(3) : '—');
    const base = lvBase(p), inScope = new Set(scope.boards.map((b) => b.id));
    const puFaults = scope.boards.map((b) => puFaultAt(p, b));
    const kaCell = (k: number | undefined) => (k !== undefined && Number.isFinite(k) ? fig.fault(k) : '—');
    const lnRows = [...scope.boards.map((b) => [b.id, phaseNeutralFault(p, b.id)] as const), ...rs.filter((r) => r.feeder.cores === 2).map((r) => [`${tag(r.feeder)} (far end)`, phaseNeutralFault(p, r.feeder.boardId, r.feeder)] as const)]
      .map(([place, ln]) => [place, kaCell(ln?.maxKa), kaCell(ln?.minKa)]);
    // Fault points marked on the SLD: those on a board or circuit in scope.
    const inFeeders = new Set([...circuits, ...scope.finals].map((f) => f.id));
    const marks = faultPointResults(p).filter((r) => (r.point.rmuName ? scope.boards.some((b) => b.rmu?.trim() === r.point.rmuName!.trim()) : r.point.txBoardId ? inScope.has(r.point.txBoardId) : r.point.feederId ? inFeeders.has(r.point.feederId) : !!r.point.boardId && inScope.has(r.point.boardId)));
    const mvFaults = mvFaultsTable(p, mvGridsInScope(p, scope));
    return {
      key, title: info.title, statuses,
      method: [
        `Maximum prospective symmetrical 3-phase fault current Ik″, simplified method based on IEC 60909-0 (preliminary — not a full IEC 60909 study): voltage factor c max = 1.05, cable R at 20 °C, ${mvNetworkText(p) ? 'MV network impedance from the grid fault level' : 'upstream MV network infinite'}, transformer correction factor KT not applied.${p.boards.some((b) => b.supply?.kind === 'generator' || b.standby?.parallel) ? ' A generator is taken on its sub-transient impedance with the correction factor KG (IEC 60909-0 eq. 18, cos φ 0.8).' : ''}`,
        ...(mvNetworkText(p) ? [`${mvNetworkText(p)}.`] : []),
        `Minimum 3-phase fault current Ik min (IEC 60909-0): voltage factor c min = 0.95, cable R at 80 °C (1.24 × the 20 °C value), an LV supply on its minimum fault level when given, a generator source on its sustained fault current or X′d, running motors and sets in parallel left out. ${mvMinNetworkText(p)} No result where the source fault level is assumed.`,
        'Source impedance from the transformer rating and %Z (split by its X/R ratio); cable R at 20 °C and X per km; parallel runs divide the impedance.',
        ...(p.boards.some((b) => b.sourcePkKw) || p.feeders.some((f) => f.inlineTx?.sourcePkKw) ? ['Transformer R from the load loss Pk where given (IEC 60909-0 eq. 7): at 20 °C for maximum faults, at 75 °C for minimum.'] : []),
        ...((p.ties ?? []).some((t) => t.closed) ? ['Main boards joined by a closed bus coupler: the transformers run in parallel and their impedances combine (coupler impedance neglected), so the busbar fault is from all of them together.'] : []),
        ...(incs.length ? [`Incomer breakers, from the data typed on the board: Icu ≥ Ik″ max and Icm ≥ ip at the busbar; the busbar Ik min ≥ ${sensitivityMarginOf(p) > 1 ? `${sensitivityMarginOf(p)} × ` : ''}the pick-up of the release that clears it (Ii × Ir, or Isd × Ir when Ii is off), Ir = the board rating × the Ir setting.`] : []),
        ...(making.length ? ['Making capacity check (IEC 60947-2), where the breaker Icm is given: Icm ≥ the peak current ip = κ × √2 × Ik″ at the breaker terminals.'] : []),
        'Breaking capacity check: the fault at the breaker terminals (supply busbar) must not exceed the breaker Icu. Fault at the cable end: 3-phase for 3/4-core circuits, line-to-neutral for 2-core.',
        'Phase-neutral fault Ik1 (simplified loop): the 3-phase source impedance at the busbar plus the neutral of each cable from the transformer or supply point (neutral the size of the phase), and for a 2-core circuit its phase and neutral to the far end; maximum with c max 1.05 and cable R at 20 °C, minimum with c min 0.95 and cable R at 80 °C. No result where a cable on the way has no neutral (3-core) or the source fault level is assumed.',
        motorsRun(p) ? `Running motors add to the fault: each as ${MOTOR_LOCKED_ROTOR_MULTIPLE} × its rated current (R/X ${MOTOR_RX}) behind its own cable; motors on a variable speed drive are left out.` : 'Motor contribution is neglected.',
        p.boards.some((b) => b.standby?.parallel) ? 'A generator marked as running in parallel with the supply adds to the fault at its board through its sub-transient reactance (X″d 15 %, X/R 10, or the armature resistance ra when typed). KG = c max / (1 + x″d sin φ), with cos φ 0.8, is applied to its impedance (IEC 60909-0 eq. 18); other generation is neglected.' : 'Generation is neglected.',
        ...(p.feeders.some(feedsFault) ? ['PV, battery and wind converter units are current sources (IEC 60909-0:2016): each adds k × its rated current (k 1.2 unless set) to the fault, times the ratio of the impedance of the path it shares with the fault to the fault\'s own (1 at its own busbar), and ip adds √2 × that current. They are left out of the minimum fault while the supply runs.'] : []),
        `Per-unit tables: base ${String(+baseMvaOf(p).toFixed(2))} MVA; at ${String(+p.voltageV.toFixed(1))} V the base current is ${base.ika.toFixed(2)} kA and the base impedance ${(base.zOhm * 1000).toFixed(3)} mΩ. Ik″ = c × base current ÷ Z (p.u.), the same current as the ohm method above. Peak current ip = κ × √2 × Ik″, with κ = 1.02 + 0.98 e^(−3R/X) (IEC 60909-0).`
      ],
      summary: [
        { label: 'Highest busbar fault', value: (() => { const fs = sums.map((s) => s.faultKA).filter(Number.isFinite); return fs.length ? `${fig.fault(Math.max(...fs))} kA` : '—'; })() },
        { label: 'Breakers checked', value: tally(statuses), status: worst(statuses) },
        ...(rs.some((r) => r.faultAssumed) ? [{ label: 'Not verified — source fault level assumed', value: `${rs.filter((r) => r.faultAssumed).length} breakers: the source has no transformer data or supply fault level`, status: 'warn' as const }] : [])
      ],
      tables: [
        { title: 'Fault levels at the busbars', headers: ['Board', 'Type', 'Fed from', 'Busbar rating (A)', 'Ik″ max (kA)', 'Ik min (kA)'],
          rows: sums.map((s) => [s.board.id, s.board.kind ?? (s.board.upstreamId ? 'DB' : 'MDB'), s.board.upstreamId ?? (s.board.sourceKva ? `Transformer ${s.board.sourceKva} kVA, ${s.board.sourceImpedancePct ?? '—'} % Z` : 'Authority supply'), s.board.ratedCurrentA ?? '—', fig.fault(s.faultKA), ((k) => (k !== undefined && Number.isFinite(k) ? fig.fault(k) : '—'))(minFaultAtBoardKa(p, s.board.id))]) },
        ...(mvFaults ? [mvFaults] : []),
        { title: 'Breaker breaking capacity', headers: ['Circuit', 'Board', 'To', 'Breaker', 'Ik″ at breaker (kA)', 'Icu (kA)', 'Margin (%)', 'Result'],
          rows: rs.map((r) => [tag(r.feeder), r.feeder.boardId, to(r.feeder), `${r.feeder.breakerRatingA} A ${breakerTypeOf(r.feeder)}`, fig.fault(r.breakerFaultKA), r.feeder.breakerIcuKa, fig.loading((r.feeder.breakerIcuKa / r.breakerFaultKA - 1) * 100), r.faultAssumed ? NOT_CHECKED : S(r.icuStatus)]) },
        ...(making.length ? [{ title: 'Breaker making capacity', headers: ['Circuit', 'Board', 'To', 'Breaker', 'Ik″ at breaker (kA)', 'Peak ip (kA)', 'Icm (kA)', 'Result'],
          rows: making.map((r) => [tag(r.feeder), r.feeder.boardId, to(r.feeder), `${r.feeder.breakerRatingA} A ${breakerTypeOf(r.feeder)}`, fig.fault(r.breakerFaultKA), fig.fault(r.making!.ipKa), r.feeder.breakerIcmKa!, r.faultAssumed ? NOT_CHECKED : S(r.making!.status)]) }] : []),
        ...(incs.length ? [{ title: 'Incomer breakers', headers: ['Board', 'Ik″ (kA)', 'Icu (kA)', 'Peak ip (kA)', 'Icm (kA)', 'Release', 'Pick-up (A)', 'Ik min (kA)', 'Ik min ÷ pick-up', 'Result'],
          rows: incs.map((c) => [c.board.id, fig.fault(c.faultKa), c.icu?.ka ?? '—', fig.fault(c.ipKa), c.icm?.ka ?? '—',
            c.pickup ? `${c.pickup.by}${c.pickup.tsdS !== undefined ? `, tsd ${c.pickup.tsdS} s` : ''}${c.pickup.by === 'Isd' && c.board.incomerBreaker?.iiMultiple === 'off' ? ', Ii off' : ''}` : '—',
            c.pickup ? fig.current(c.pickup.a) : '—', c.pickup?.minKa !== undefined ? fig.fault(c.pickup.minKa) : '—', c.pickup?.ratio !== undefined ? fig.ratio(c.pickup.ratio) : '—', S(c.status)]) }] : []),
        { title: 'Fault at the end of each cable', headers: ['Circuit', 'From', 'To', 'Cable', 'Length (m)', 'Ik at cable end (kA)'],
          rows: rs.map((r) => [tag(r.feeder), r.feeder.boardId, to(r.feeder), cableSizeText(r.feeder), lenCell(r.feeder), fig.fault(r.endFaultKA)]) },
        { title: 'Phase-neutral fault', headers: ['Place', 'Ik1 max (kA)', 'Ik1 min (kA)'], rows: lnRows },
        { title: `Impedance data in per unit — base ${String(+baseMvaOf(p).toFixed(2))} MVA`, headers: ['Element', 'Data', 'Base kV', 'R (p.u.)', 'X (p.u.)', 'Z (p.u.)', 'How'],
          rows: puElements(p, inScope).map((e) => [e.element, e.data, e.baseKv, pu3(e.pu.r), pu3(e.pu.x), pu3(e.pu.z), e.how]) },
        { title: 'Fault at the busbars in per unit', headers: ['Board', 'kV', 'R (p.u.)', 'X (p.u.)', 'Z (p.u.)', 'X/R', 'Ik″ (kA)', 'κ', 'Peak ip (kA)'],
          rows: puFaults.map((f) => [f.board.id, String(+f.kv.toFixed(3)), pu3(f.pu.r), pu3(f.pu.x), pu3(f.pu.z), Number.isFinite(f.xr) ? f.xr.toFixed(1) : '—', fig.fault(f.ikKa), f.kappa.toFixed(2), fig.fault(f.ipKa)]) },
        ...(marks.length ? [{ title: 'Fault points', headers: ['Point', 'Place', 'kV', 'R (p.u.)', 'X (p.u.)', 'Z (p.u.)', 'X/R', 'Ik″ (kA)', 'Ik min (kA)', 'Peak ip (kA)', 'Line-earth, minimum (kA)', 'Breaker Icu (kA)'],
          rows: marks.map((r) => (r.problem
            ? [r.point.id, `${r.point.name ? `${r.point.name}: ` : ''}${r.place}`, '—', '—', '—', '—', '—', '—', '—', '—', '—', { v: `No result: ${r.problem}`, s: 'warn' as const }]
            : [r.point.id, `${r.point.name ? `${r.point.name}: ` : ''}${r.place}`, String(+r.kv.toFixed(3)), pu3(r.pu.r), pu3(r.pu.x), pu3(r.pu.z), Number.isFinite(r.xr) ? r.xr.toFixed(1) : '—', fig.fault(r.ikKa), r.ikMinKa !== undefined ? fig.fault(r.ikMinKa) : '—', fig.fault(r.ipKa), r.earthKa !== undefined ? fig.fault(r.earthKa) : '—',
              r.icuKa === undefined ? '—' : { v: `${r.icuKa} — ${r.icuOk ? 'PASS' : 'below the fault at its terminals'}`, s: r.icuOk ? 'ok' as const : 'bad' as const }])) }] : [])
      ]
    };
  }

  if (key === 'lf') {
    const sums = scope.boards.map((b) => boardSummary(p, b));
    const allCircuits = [...circuits, ...scope.finals].filter((f) => !f.generation);
    const rs = res(allCircuits);
    // Motors: the drop while starting has its own limit (running drop × starting current).
    const starts = allCircuits.map((f) => vdRow(p, f)).filter((r) => r.startPct !== undefined);
    const startStatus = (r: VdRow): Status => (!Number.isFinite(r.startPct!) || r.startPct! > motorStartVdLimit() ? 'bad' : 'ok');
    const cases = vdCases(p);
    const genFeeders = cases
      ? cases.generation.map((id) => p.feeders.find((f) => f.id === id)).filter((f): f is Feeder => !!f && (scope.all || scope.ids.has(f.boardId)))
      : [];
    const showRise = !!cases && genFeeders.length > 0;
    const statuses = [
      ...rs.map((r) => r.vdStatus),
      ...starts.map(startStatus),
      ...sums.map((s) => s.loadingStatus).filter((x): x is Status => !!x),
      ...(showRise && cases!.riseOk === false ? ['bad' as const] : [])
    ];
    const hasInlineTx = allCircuits.some((f) => !!f.inlineTx) || p.feeders.some((f) => !!f.inlineTx);
    const multiV = systemVoltagesV(p).length > 1;
    const vPcts = sums.map((s) => s.voltagePct).filter(Number.isFinite);
    const at = (id: string) => (cases && id === cases.boardId ? '' : ` (${id})`);
    return {
      key, title: info.title, statuses,
      method: [
        'Balanced 3-phase load flow from the design loads: demand = connected load × demand factor, summed up the network (kW and kVAr separately).',
        `Voltage drop per cable: √3 · I · L · (R cosφ + X sinφ) for 3-phase${multiV ? " (% of each board's line voltage)" : ''}, 2 · I · L · (…) for single-phase; R at ${p.vdTempC === undefined ? 'operating temperature (1.2 × R20' : `${p.vdTempC} °C (R20 × ${resistanceFactor(p.vdTempC).toFixed(3)}`}, IEC 60228). Busbar voltage = nominal minus the drops of the incomers above it. Limit ${p.vdLimitPct} % from the main board to the load.`,
        hasInlineTx
          ? 'Main transformer regulation is not included (busbar voltages start at the main board); in-line transformer regulation ε = (S ÷ Sn) · (uR cosφ + uX sinφ) less tap boost is included on each in-line transformer feeder and downstream busbars.'
          : 'Transformer regulation is not included (busbar voltages are measured from the main LV busbar).',
        ...(p.boards.some((b) => !b.upstreamId && b.sourceKva && b.sourceImpedancePct && tapBoostPct(b)) ? ['Transformer tap: the no-load secondary voltage on the set tap is counted at the main board (tap −2.5 % gives +2.56 %).'] : []),
        ...(showRise ? [`Generation circuits (${genFeeders.map((f) => f.id).join(', ')}) are excluded from load voltage drop and assessed separately for voltage rise at light load (${fmtUpTo(cases!.rise.loadPct, 1)} % of full) with full export.`] : []),
        `Motors: drop while starting = upstream drop + cable drop × the starter's starting-current multiple; limit ${motorStartVdLimit()} %.`
      ],
      summary: [
        { label: 'Total demand of the scope', value: `${fig.power(scope.roots.reduce((a, b) => a + boardSummary(p, b).demandKw, 0))} kW · ${fig.power(scope.roots.reduce((a, b) => a + boardSummary(p, b).demandKva, 0))} kVA` },
        { label: 'Lowest busbar voltage', value: vPcts.length ? `${Math.min(...vPcts).toFixed(2)} %` : '—' },
        { label: 'Circuits checked', value: tally(rs.map((r) => r.vdStatus)), status: worst(statuses) }
      ],
      tables: [
        { title: 'Busbars', headers: ['Board', 'Connected (kW)', 'Demand (kW)', 'Demand (kVA)', 'PF', 'Current (A)', 'Rating (A)', 'Loading (%)', 'Voltage (V)', '% of nominal'],
          rows: sums.map((s) => [s.board.id, fig.power(s.connectedKw), fig.power(s.demandKw), fig.power(s.demandKva), fig.ratio(s.powerFactor), fig.current(s.currentA), boardRatedA(s.board) ?? '—', s.loadingPct === undefined ? '—' : { v: String(fig.loading(s.loadingPct)), s: s.loadingStatus ?? 'ok' }, fig.volts(s.voltageV), fig.pct(s.voltagePct)]) },
        { title: 'Feeders', headers: ['Circuit', 'From', 'To', 'Cable', 'Length (m)', 'Ib (A)', 'PF', 'ΔV cable (%)', 'ΔV total (%)', 'Result'],
          rows: rs.map((r) => [tag(r.feeder), r.feeder.boardId, to(r.feeder), lfCableText(r.feeder), lenCell(r.feeder), fig.current(r.ib), r.feeder.feedsBoardId ? fig.ratio(incomerBasis(r.feeder, p).current.pf) : fig.ratio(r.feeder.powerFactor), fig.pct(r.vdPct), fig.pct(r.vdTotalPct), !Number.isFinite(r.vdTotalPct) ? { v: REPORT_STATUS_TEXT.data, s: 'data' as const } : S(r.vdStatus)]) },
        ...(starts.length ? [{ title: `Motor starting — limit ${motorStartVdLimit()} % source to motor`, headers: ['Circuit', 'From', 'Motor', 'Running ΔV total (%)', 'Starting ΔV total (%)', 'Limit (%)', 'Result'],
          rows: starts.map((r) => [tag(r.feeder), r.from.id, r.toType, fig.pct(r.totalPct), fig.pct(r.startPct!), motorStartVdLimit(), !Number.isFinite(r.startPct!) ? { v: REPORT_STATUS_TEXT.data, s: 'data' as const } : S(startStatus(r))]) }] : []),
        ...(showRise ? [
          { title: 'Voltage rise — generation', headers: ['Case', 'Loads', 'Generation', `${cases!.boardId} (%)`, 'Worst (%)', 'Limit', 'Result'],
            rows: [
              ['Drop', 'Full (demand factors)', 'Off', signedPct(cases!.drop.boardPct[cases!.boardId] ?? 0), `${signedPct(cases!.drop.worstPct)}${at(cases!.drop.worstAt)}`, `${fmtUpTo(cases!.dropLimitPct, 1)} % drop`, S(cases!.dropOk ? 'ok' : 'bad')],
              ['Rise', `Light (${fmtUpTo(cases!.rise.loadPct, 1)} % of full)`, 'Full export', signedPct(cases!.rise.boardPct[cases!.boardId] ?? 0), `${signedPct(cases!.rise.worstPct)}${at(cases!.rise.worstAt)}`, cases!.riseLimitPct !== undefined ? `${fmtUpTo(cases!.riseLimitPct, 1)} % rise` : 'No limit set', cases!.riseOk === undefined ? '—' : S(cases!.riseOk ? 'ok' : 'bad')]
            ] as Cell[][] },
          { title: 'Generation circuits — voltage rise', headers: ['Circuit', 'From', 'Generation', 'Export (kW)', 'Cable', 'Length (m)', 'Terminal rise (%)'],
            rows: genFeeders.map((f) => [f.id, f.boardId, f.name || f.id, fig.power(f.loadKw), lfCableText(f), lenCell(f), signedPct(cases!.terminalPct[f.id])]) }
        ] : [])
      ]
    };
  }

  if (key === 'cable') {
    const rs = res([...circuits, ...scope.finals]);
    const statuses = rs.map(cableStatus);
    return {
      key, title: info.title, statuses,
      method: [
        `Cu/XLPE/SWA multicore cable, rated for each circuit's IEC 60364-5-52 installation method (E free air / tray unless set); derated for air ambient (methods A–E) or ground temperature and soil thermal resistivity (D1 / D2, reference 20 °C and 2.5 K·m/W), and for grouping (the cable tray route for method E, else the circuit's own parallel runs: bunched for A–C, in ducts / in the ground for D1 / D2).`,
        'Overload protection per IEC 60364-4-43: Ib ≤ In ≤ Iz. Voltage drop from the main board to the load within the limit. Breaker Icu ≥ the fault at its terminals.'
      ],
      summary: [
        { label: 'Circuits checked', value: tally(statuses), status: worst(statuses) },
        { label: 'Ambient', value: `${p.ambientC} °C` },
        ...(() => {
          const fr = fireRatingIssues(p).filter((f) => rs.some((r) => r.feeder.id === f.id));
          return fr.length ? [{ label: 'Life safety circuits not on fire-rated cable', value: fr.map((f) => f.id).join(', '), status: 'warn' as const }] : [];
        })()
      ],
      tables: [{
        title: 'Cables and breakers', headers: ['Circuit', 'From', 'To', 'Cable', 'Installation', 'Derating', 'Ib (A)', 'Breaker In (A)', 'Iz (A)', 'Ib ≤ In ≤ Iz', 'ΔV total (%)', 'Result'],
        rows: rs.map((r, i) => [tag(r.feeder), r.feeder.boardId, to(r.feeder), `${cableSizeText(r.feeder)} ${cableTypeOf(p, r.feeder).code} + ${cpcOf(r.feeder)} CPC`, r.rating.method, `${factorsText(r.rating)}${r.tray && r.rating.method === 'E' ? ` (tray ${r.tray.route})` : ''}`, fig.current(r.ib), `${r.feeder.breakerRatingA} ${breakerTypeOf(r.feeder)}`, fig.current(r.ampacity), r.rating.missing ? { v: REPORT_STATUS_TEXT.data, s: 'data' as const } : S(r.protectionStatus), fig.pct(r.vdTotalPct), S(statuses[i])])
      }]
    };
  }

  if (key === 'earth') {
    const want = new Set([...circuits, ...scope.finals].map((f) => f.id));
    const es = data.earthing.filter((e) => want.has(e.feeder.id));
    const statuses = es.map((e) => e.status);
    const firstK = es[0]?.adiabaticK;
    const commonK = es.every((e) => e.adiabaticK === firstK) ? firstK : undefined;
    const cpcMin = (e: EarthingResult): Cell => {
      const notes: string[] = [];
      if (commonK === undefined) notes.push(`k = ${e.adiabaticK}`);
      if (e.adiabaticByI2t) notes.push(`passes on let-through I²t ${e.feeder.breakerI2tA2s} A²s`);
      if (e.runs > 1) notes.push(`${e.runs} runs, ${fig.current(e.cpcCurrentA)} A each${e.adiabatic === 'warn' ? ', assumed sharing' : ''}`);
      return { v: `${fig.plain(e.adiabaticMinMm2, 1)}${notes.length ? ` (${notes.join(', ')})` : ''}`, s: e.adiabatic };
    };
    const earthRow = (e: EarthingResult): Cell[] => [tag(e.feeder), e.feeder.boardId, `${e.feeder.breakerRatingA} A ${breakerTypeOf(e.feeder)}`, e.cpcMm2, e.sourceMissing ? (e.lengthMissing ? '—' : `≥ ${fig.ohm(e.zsOhm)}`) : fig.ohm(e.zsOhm), fig.maxZs(e.maxZsOhm, !!e.rcdMa), e.sourceMissing ? (Number.isFinite(e.faultA) ? `≤ ${fig.current(e.faultA)}` : '—') : fig.current(e.faultA), fig.current(e.tripA), `${e.requiredS}${e.requiredBasis.startsWith('Project rule') ? ' (project rule)' : ''}${e.basisSupported ? '' : ' (not verified)'}`,
          { v: disconnectionLabel(e), s: e.disconnection }, cpcMin(e), S(e.status)];
    const standbyEs = evaluateStandbyEarthingAll(p).filter((e) => want.has(e.feeder.id));
    const phaseEs = es.filter((e) => e.phaseAdiabatic);
    return {
      key, title: info.title, statuses,
      criteria: [['Protective conductor', commonK === undefined ? 'Adiabatic, k by cable family' : `Adiabatic, k = ${commonK}`]],
      method: [
        'TN-S system. Earth fault loop impedance Zs = Ze (at the supply board) + (R phase + R cpc) of the circuit, at operating temperature; minimum fault current with c = 0.95.',
        `Protective conductor (adiabatic): S ≥ I·√t ÷ ${commonK ?? 'k (from the cable family)'}, t = 0.1 s when tripping instantaneously (not the device let-through energy), with I the current through the conductor checked. Parallel runs: each CPC carries an equal share of the end-of-circuit fault (identical runs bonded at both ends); a result that passes only on that assumption is marked "assumed sharing" (warning) because a fault within one run or unequal runs are not covered. The total fault current sets the disconnection check.`,
        ...(phaseEs.length ? ['Where the device clearing time is given, it replaces the 0.1 s in the protective conductor check; where the let-through I²t is given and the device trips instantaneously, the protective conductor also passes when k²S² of one conductor ≥ that I²t. Phase conductor (IEC 60364-4-43 434.5.2), where the device clearing time or let-through I²t is given: S ≥ Ik″ max at the cable origin × √t ÷ k with t the clearing time; when that fails or no time is given, k²S² ≥ the let-through I²t. One run carries the whole fault current.'] : []),
        `Disconnection per IEC 60364-4-41 Table 41.1 (TN, U0 in the 230 V band): 0.4 s for final circuits up to 63 A with socket-outlets and up to 32 A supplying fixed equipment only; 5 s for distribution circuits and other final circuits. Circuits whose purpose is not set are treated as socket-outlet circuits.${data.project.strictFinalDisconnection ? ' Project rule (stricter than the standard): every final circuit up to 63 A in 0.4 s.' : ''} Instantaneous tripping when If ≥ ${data.project.sensitivityMargin && data.project.sensitivityMargin > 1 ? `${data.project.sensitivityMargin} × Ia (project sensitivity margin)` : 'Ia'}; below that, a 5 s circuit needs the breaker's time-current curve checked. Protective conductor checked by the adiabatic equation${commonK === undefined ? '' : ` (k = ${commonK})`}.`
      ],
      summary: [{ label: 'Circuits checked', value: tally(statuses), status: worst(statuses) },
        ...(() => { const m = [...new Set(es.map((e) => e.sourceMissing).filter((x): x is string => !!x))]; return m.length ? [{ label: 'Not verified — supply loop incomplete', value: `${m.join('; ')} (Ze not assumed 0; Zs a minimum, If a maximum)`, status: 'warn' as const }] : []; })(),
        ...(() => { const m = [...new Set(es.map((e) => e.sourceEstimated).filter((x): x is string => !!x))]; return m.length ? [{ label: 'Ze estimated', value: `${m.join('; ')} (3-phase source impedance, without the return path of the supply cable: confirm Ze with the supply)` }] : []; })()],
      tables: [{
        title: 'Earth fault loop', headers: ['Circuit', 'Board', 'Breaker', 'CPC (mm²)', 'Zs (Ω)', 'Max Zs (Ω)', 'If (A)', 'Ia (A)', 'Required (s)', 'Disconnection', 'CPC min, each (mm²)', 'Result'],
        rows: es.map(earthRow)
      },
      ...(standbyEs.length ? [{
        title: 'Standby generator alone — minimum fault current (supply off; transient reactance X′d, 25 % when not typed)', headers: ['Circuit', 'Board', 'Breaker', 'CPC (mm²)', 'Zs (Ω)', 'Max Zs (Ω)', 'If (A)', 'Ia (A)', 'Required (s)', 'Disconnection', 'CPC min, each (mm²)', 'Result'],
        rows: standbyEs.map(earthRow)
      }] : []),
      ...(phaseEs.length ? [{
        title: 'Phase conductor adiabatic check', headers: ['Circuit', 'Board', 'Breaker', 'Cable', 'Ik″ max (kA)', 'Clearing time (s)', 'S min (mm²)', 'k²S² (A²s)', 'Let-through I²t (A²s)', 'Result'],
        rows: phaseEs.map((e) => { const a = e.phaseAdiabatic!; return [tag(e.feeder), e.feeder.boardId, `${e.feeder.breakerRatingA} A ${breakerTypeOf(e.feeder)}`, cableSizeText(e.feeder), fig.fault(a.faultKa), a.clearingS ?? '—', a.minMm2 !== undefined ? fig.plain(a.minMm2, 2) : '—', fig.plain(a.k2s2, 0), a.i2t ?? '—', S(a.status)]; })
      }] : [])]
    };
  }

  if (key === 'phase') {
    const pb = scope.boards.map((b) => phaseBalance(p, b.id));
    const uf = unbalancedFlow(p);
    const ub = uf.boards.filter((x) => scope.ids.has(x.boardId));
    const uc = uf.circuits.filter((x) => scope.ids.has(x.feeder.boardId) && isScheduleCircuit(x.feeder));
    const statuses = [...pb.map((x) => x.status), ...ub.map((x) => x.status), ...uc.map((x) => x.status)];
    const unassigned = [...new Map(pb.flatMap((x) => x.unassigned).map((f) => [f.id, f])).values()];
    return {
      key, title: info.title, statuses,
      method: [
        'Demand kW and kvar per phase (each load\'s demand factor and power factor), downstream boards included: single-phase circuits on their labelled phase R / Y / B; 3-phase loads spread evenly.',
        `Phase current I = S ÷ U0 at nominal voltage (U0 = ${fig.plain(p.voltageV / Math.sqrt(3))} V). Neutral current = phasor sum of the three phase currents, phases 120° apart, at fundamental frequency — triplen harmonics (e.g. from LED drivers and IT loads) add to the neutral and are not included.`,
        `Current unbalance = largest deviation from the average phase current ÷ the average. Flagged above ${PHASE_UNBALANCE_CHECK_PCT} % (app default, not a standard's limit).`,
        'Phase balance limits: demand-based at nominal voltage. Single-phase circuits with no phase set are spread evenly, which hides their unbalance; they are listed.',
        `Unbalanced load flow: per-phase backward / forward sweep with the neutral conductor, each board's phase demand at constant power at its own voltage (cable losses not added upstream). Transformer (Dyn, Z0 ≈ Z1) as its impedance in each phase, neutral earthed at the main board, MV network infinite. Incomer phase and neutral conductors at R (${p.vdTempC !== undefined ? `${p.vdTempC} °C` : '20 °C value × 1.2'}) and X per km, neutral the size of the phase, mutual coupling neglected.`,
        `Drop per phase from the main busbar (limit ${p.vdLimitPct} %, worst phase); a negative drop is a phase raised by the neutral shift. Single-phase circuits without a phase taken on the lowest phase. Voltage unbalance = negative ÷ positive sequence, flagged above ${VOLTAGE_UNBALANCE_LIMIT_PCT} % (IEC 61000-2-2 compatibility level). Neutral current against the incomer's rating. Fundamental only — triplen harmonics not included.`,
        ...(uf.converged ? [] : [`The load flow did not converge in ${uf.iterations} iterations: the figures are the last iteration's — check for heavily overloaded cables.`])
      ],
      summary: [{ label: 'Boards checked', value: tally(statuses), status: worst(statuses) },
        ...(unassigned.length ? [{ label: 'Single-phase circuits without a phase', value: `${unassigned.length} (${unassigned.slice(0, 8).map((f) => f.id).join(', ')}${unassigned.length > 8 ? ' …' : ''}) — spread evenly, unbalance may be understated`, status: 'warn' as const }] : [])],
      tables: [{
        title: 'Phase balance at each board (demand)', headers: ['Board', 'R (A)', 'Y (A)', 'B (A)', 'R / Y / B (kW)', 'Neutral (A)', 'Unbalance (%)', 'No phase set', 'Result'],
        rows: pb.map((x) => [x.boardId, fig.current(x.currentA.R), fig.current(x.currentA.Y), fig.current(x.currentA.B), `${fig.power(x.kw.R)} / ${fig.power(x.kw.Y)} / ${fig.power(x.kw.B)}`, fig.current(x.neutralA),
          { v: String(fig.loading(x.unbalancePct)), s: x.unbalancePct > PHASE_UNBALANCE_CHECK_PCT + 1e-9 ? 'warn' : 'ok' }, x.unassigned.length ? { v: x.unassigned.length, s: 'warn' } : 0, S(x.status)])
      }, {
        title: 'Unbalanced load flow — busbars', headers: ['Board', 'R / Y / B (V)', 'Drop R / Y / B (%)', 'Neutral (A)', 'Neutral shift (V)', 'Voltage unbalance (%)', 'Result'],
        rows: ub.map((x) => [x.boardId, `${fig.volts(x.voltageV.R)} / ${fig.volts(x.voltageV.Y)} / ${fig.volts(x.voltageV.B)}`,
          { v: `${fig.pct(x.vdPct.R)} / ${fig.pct(x.vdPct.Y)} / ${fig.pct(x.vdPct.B)}`, s: x.vdPct[x.worstPhase] > p.vdLimitPct + 1e-9 ? 'bad' : x.vdPct[x.worstPhase] > p.vdLimitPct * 0.85 ? 'warn' : 'ok' },
          x.neutralIz !== undefined ? { v: `${fig.current(x.neutralA)} (Iz ${fig.current(x.neutralIz)})`, s: 'bad' } : fig.current(x.neutralA), fig.neutralShift(x.neutralShiftV),
          { v: String(fig.fixed(x.unbalancePct, 1)), s: x.unbalancePct > VOLTAGE_UNBALANCE_LIMIT_PCT + 1e-9 ? 'warn' : 'ok' }, S(x.status)])
      }, {
        title: 'Unbalanced load flow — circuits (worst phase at the far end)', headers: ['Circuit', 'Board', 'Phase', 'Lowest end voltage (V)', 'Drop from main busbar (%)', 'Result'],
        rows: uc.map((x) => [tag(x.feeder), x.feeder.boardId, x.phase === 'RYB' ? (x.feeder.cores === 2 ? 'not set (lowest)' : '3-phase') : x.phase, fig.volts(x.endV), fig.pct(x.vdPct), S(x.status)])
      }]
    };
  }

  if (key === 'disc') {
    const want = new Set(circuits.map((f) => f.id));
    const ss = data.selectivity.filter((s) => want.has(s.downstream.id) || want.has(s.upstream.id));
    const lvStatuses = ss.map((s) => s.status);
    // MV grading (RMU tee-off, MV incomer, upstream relay against the LV main breaker): only when MV devices are entered.
    const chains = mvChainsInScope(p, scope);
    const mvStatuses: Status[] = chains.flatMap((c) => c.checks.map((k) => (k.status === 'info' ? 'ok' : k.status)));
    const set = settingsOf(p);
    const statuses = [...lvStatuses, ...mvStatuses];
    const mvSettings = chains.length ? mvProtectionTable(chains) : undefined;
    return {
      key, title: info.title, statuses,
      method: [
        'Each breaker against the breaker above it. Overload (time) selectivity: In upstream ÷ In downstream ≥ 1.6.',
        'Short-circuit selectivity: total when the maximum fault at the downstream breaker stays below the upstream magnetic no-trip threshold; otherwise partial up to that current. Confirm with the manufacturer\'s selectivity tables.',
        ...(chains.length ? [
          `MV grading, per RMU → transformer → main board: relays by the IEC 60255-151 curves (t = TMS × k ÷ ((I/I>)^α − 1)) with the I>> high-set; fuses by the maker's points where typed, else a generic MV fuse curve. LV faults are referred to MV by the voltage ratio. Margins: ${+set.gradingMarginRelayS.toFixed(2)} s relay to relay, ${+set.gradingMarginFuseS.toFixed(2)} s with a fuse or the LV breaker; inrush ${+set.inrushMultiple.toFixed(1)} × FLC for ${+set.inrushTimeS.toFixed(2)} s; through-fault cleared within 2 s (IEC 60076-5).`,
          'Relay pairs are graded at the maximum MV switchboard fault; the upstream setting comes from the network operator. Dyn transformers: an LV earth fault is not seen on the MV side, so the MV earth relays grade among themselves only.'
        ] : [])
      ],
      summary: [
        { label: 'Pairs checked', value: tally(lvStatuses), status: worst(lvStatuses) },
        ...(chains.length ? [{ label: 'MV grading checks', value: tally(mvStatuses), status: worst(mvStatuses) }] : [])
      ],
      tables: [{
        title: 'Selectivity', headers: ['Upstream', 'Downstream', 'In ratio', 'Fault at downstream (kA)', 'Selectivity limit (kA)', 'Short circuit', 'Result'],
        rows: ss.map((s) => [`${s.upstream.id} (${s.upstream.breakerRatingA} A)`, `${s.downstream.id} (${s.downstream.breakerRatingA} A)`, fig.ratio(s.ratio), fig.fault(s.faultKA), fig.fault(s.limitKA), s.shortCircuit === 'total' ? 'Total' : 'Partial', S(s.status)])
      },
      ...(mvSettings ? [mvSettings] : []),
      ...chains.map((c) => ({
        title: `MV grading checks — ${c.rmu.name} → ${Math.round(c.tx.kva).toLocaleString('en-US')} kVA ${c.tx.vector} → ${c.board.id}`,
        headers: ['Check', 'Device', 'At', 'Value', 'Limit', 'Result'],
        rows: c.checks.map((k): Cell[] => [k.label, k.device, k.at, k.value, k.limit, k.status === 'info' ? '—' : S(k.status)])
      }))],
      figures: chains.map((c) => mvGradingChart(p, c)).filter((ch) => ch.curves.length > 0)
        .map((ch) => ({ title: `MV grading curves — ${ch.title}`, svg: gradingChartSvg(ch) }))
    };
  }

  if (key === 'busbar') {
    const rs = (p.busRisers ?? []).filter((r) => !r.sourceBoardId || scope.all || scope.ids.has(r.sourceBoardId)).map((r) => sizeRiser(p, r));
    const st = (x: ReturnType<typeof sizeRiser>): Status => (!x.type || x.icwOk === false ? 'bad' : x.icwAssumed || x.vdTopPct > p.vdLimitPct / 2 ? 'warn' : 'ok');
    const statuses = rs.map(st);
    return {
      key, title: info.title, statuses,
      method: [
        'Demand: a board floor at its maximum demand on its MD form (TCL × DF), or the load entered on the page, × the riser diversity: same as the MD forms (1.0, the default when every floor is a board), IEC 61439-6 by tap-offs (0.9 for 2–3, 0.8 for 4–5, 0.7 for 6–9, 0.6 for 10 or more; the default for loads entered on the page), or typed.',
        'Rating: Ib ≤ In (feeding breaker) ≤ busway rating × ambient derating (≈ 1 % per °C above 40 °C).',
        'Voltage drop floor by floor: ΔU = √3 · I · L · (R cos φ + X sin φ), each riser section carrying the diversified load of the tap-offs above it.',
        'Short-circuit: the busway’s Icw (1 s) ≥ the fault level at the board feeding it. Busway data: ' + (p.busbarData ? 'as entered for this project.' : 'typical sandwich busway — confirm with the manufacturer.')
      ],
      summary: [{ label: 'Risers checked', value: tally(statuses), status: statuses.length ? worst(statuses) : undefined },
        ...rs.map((x) => ({ label: x.riser.name, value: x.type ? `${x.type.ratingA} A ${MATERIAL_LABEL[x.riser.material].toLowerCase()}` : '—', status: st(x) }))],
      tables: [
        { title: 'Busbar risers', headers: ['Riser', 'From', 'Tap-offs', 'Diversity', 'Demand (kW)', 'Ib (A)', 'Breaker (A)', 'Busway', 'Area / phase (mm²)', 'Icw (kA) · fault (kA)', 'Vd top (%)', 'W × H (mm)', 'Length (m)', 'Weight (kg)', 'Result'],
          rows: rs.map((x) => [x.riser.name, x.riser.sourceBoardId ?? '—', x.tapOffs, `${fig.ratio(x.diversity)} (${x.diversityRule === 'forms' ? 'MD forms' : x.diversityRule === 'iec' ? 'IEC 61439' : 'typed'})`, fig.power(x.demandKw), fig.current(x.designA), fig.plain(x.feederBreakerA),
            x.type ? `${x.type.ratingA} A ${MATERIAL_LABEL[x.riser.material]}` : 'Above the data', x.type ? x.type.csaMm2 : '—',
            x.type ? `${x.type.icwKa} · ${x.faultKa !== undefined ? `${fig.fault(x.faultKa)}${x.icwAssumed ? ' (assumed)' : ''}` : '—'}` : '—', fig.pct(x.vdTopPct), x.type ? `${x.type.widthMm} × ${x.type.heightMm}` : '—', fig.size(x.lengthM), x.weightKg !== undefined ? fig.fixed(x.weightKg, 0) : '—', S(st(x))]) },
        ...rs.map((x) => ({ title: `${x.riser.name} — tap-offs`, headers: ['Floor', 'Board', 'Load (kW)', 'Current (A)', 'Tap-off (A)', 'Floors', 'Height (m)', 'Vd (%)'],
          rows: x.floors.map((f) => [f.floor.name, f.floor.boardId ?? '—', fig.power(f.kw), fig.current(f.currentA), f.tapOffA ?? '—', f.floor.count ?? 1, fig.fixed(f.heightM, 1), fig.pct(f.vdPct)]) }))
      ]
    };
  }

  if (key === 'pfc') return pfcSection(p, scope);

  if (key === 'sizing') {
    const set = settingsOf(p);
    const plan = txGenPlanOf(p);
    const tx = sizeTransformers(p, plan).filter((r) => scope.ids.has(r.board.id));
    const gen = sizeGeneratorByBoards(p, plan);
    const par = parallelOperation(p).filter((g) => g.boards.some((id) => scope.ids.has(id)));
    // Extension of an existing installation (and a shared supply): only the boards and RMUs of this scope.
    const ex = p.boards.some((b) => b.existing) ? existingChecks(p, data.results).filter((c) => c.kind === 'rmu' ? p.boards.some((b) => b.rmu?.trim() === c.id && scope.ids.has(b.id)) : c.kind === 'feeder' ? scope.ids.has(p.feeders.find((f) => f.id === c.id)?.boardId ?? '') : scope.ids.has(c.id.split(':')[0])) : [];
    const txStatus = (r: TxRow): Status => (r.adequate === false ? 'bad' : r.outage && !r.outage.ok ? 'warn' : r.checks && (r.checks.icuOk === false || r.checks.busbarOk === false) ? 'warn' : 'ok');
    // A generator demand above the largest standard set is a failure, never left out.
    const genNeeded = gen.demandKw > 0 || gen.recommendedKva !== undefined;
    const genTooBig = genNeeded && gen.recommendedKva === undefined;
    const genStatus: Status | undefined = !genNeeded ? undefined : genTooBig || gen.installedOk === false ? 'bad' : 'ok';
    const genSize = genTooBig ? `${fig.power(Math.max(gen.runningDesignKva, gen.startDesignKva))} kVA needed (${gen.governing}) — above the largest standard set` : `${gen.recommendedKva} kVA / ${fig.plain(gen.recommendedKw ?? 0)} kW`;
    const genScope = scope.all ? '' : ' (sized for the whole installation — the generator is shared)';
    const mvGrids = mvGridsInScope(p, scope);
    const mvSrcTable = mvSourcesTable(p, mvGrids);
    const mvChk = mvChecksTable(p, mvGrids);
    const statuses = [...tx.map(txStatus), ...par.map((g) => g.status), ...ex.map((c) => c.status), ...mvChk.statuses, ...(genStatus ? [genStatus] : [])];
    const pfcTaken = tx.some((r) => r.pfcKvar > 0);
    return {
      key, title: info.title, statuses,
      method: [
        `Transformer per main board: maximum demand${pfcTaken ? ' (after the planned power factor correction)' : ''} × (1 + ${set.futureGrowthPct} % growth) ÷ ${set.transformerMaxLoadingPct} % design loading, next ${txSizeListText(txGenSizeList(plan))}.`,
        `For that size: full-load current and main breaker, LV fault level (typical IEC 60076-5 impedance, ${mvNetworkText(p) ? 'behind the grid source impedance' : 'infinite MV source'}), voltage regulation at the design demand.`,
        `Bus couplers: with one transformer out, the other carries both boards up to ${plan.emergencyLoadingPct} % of its rating. Duty / standby: two transformers, each for the whole load.`,
        ...(ex.length ? ['Existing installation: each existing board\'s recorded maximum demand covers the existing load on and below it, and the new load is added on top. Other buildings on a shared supply (not drawn here): the higher of each one\'s allocated and recorded load is kept for it; with a recorded MD, the existing load is the higher of the MD and the drawn existing load plus what is kept. Transformer: existing + new within the design loading; incomers, existing feeders and spare ways checked; a new transformer on an existing RMU needs a spare T-off way (at most 2 transformers per RMU).'] : []),
        ...(par.length ? ['Transformers in parallel (closed bus coupler), IEC 60076-8: the joined demand is shared in proportion to kVA ÷ uk %; each share within the design loading; the coupler carries what one side supplies beyond its own load. Same vector group required; uk % within 10 % and ratings within 2 : 1 for even sharing; same voltage ratio and tap position assumed. The busbar fault is from all the transformers together; the earth fault loop keeps one transformer (coupler open, the minimum fault).'] : []),
        `Standby generator from the boards on it (share of each), plus circuits marked essential. The set must carry the running kVA and the running kW at ${set.generatorMaxLoadingPct} % loading: rating ≥ max(kVA ÷ ${set.generatorMaxLoadingPct / 100}, kW ÷ (0.8 × ${set.generatorMaxLoadingPct / 100})), with rated kW = 0.8 × rated kVA unless the Generators list gives the set's kW; or larger if the largest motor, started last, would dip the voltage over ${MOTOR_START_DIP_LIMIT_PCT} % (X′d ${GENERATOR_XD_TRANSIENT_PCT} %).`
      ],
      summary: [
        { label: 'Items checked', value: tally(statuses), status: statuses.length ? worst(statuses) : undefined },
        ...tx.map((r) => ({ label: `${r.board.id} transformer`, value: r.recommendedKva ? `${r.split > 1 ? `${r.split} × ` : r.n1 ? '2 × ' : ''}${r.recommendedKva} kVA` : '—', status: txStatus(r) })),
        ...(genNeeded ? [{ label: `Standby generator${genScope}`, value: genSize, status: genStatus }] : [])
      ],
      tables: [
        { title: 'Transformers', headers: ['Main board', 'Demand (kVA)', 'PF', 'Design (kVA)', 'Recommended', 'Installed · loading', 'FLC · main breaker', 'LV fault (kA) · lowest Icu', 'Regulation (%)', 'Result'],
          rows: tx.map((r) => [r.board.id, fig.power(r.demandKva), fig.ratio(r.pf), fig.power(r.designKva),
            r.recommendedKva ? `${r.split > 1 ? `${r.split} × ` : r.n1 ? '2 × ' : ''}${r.recommendedKva} kVA${r.n1 ? ' (duty / standby)' : ''}` : '—',
            r.installedKva ? `${r.installedKva} kVA · ${fig.loading(r.loadingPct!)} %` : '—',
            r.checks ? `${fig.current(r.checks.flcA)} A · ${r.checks.acbA} A` : '—',
            r.checks ? `${fig.fault(r.checks.faultKa)} · ${r.checks.minIcuKa ?? '—'}` : '—',
            r.checks ? fig.pct(r.checks.regulationPct) : '—', S(txStatus(r))]) },
        ...par.flatMap((g) => [{ title: `Transformers in parallel — ${g.boards.join(' + ')}`, headers: ['Transformer', 'Rating · uk', 'Vector group', 'Section load (kVA)', 'Share (kVA)', 'Loading (%)', 'Result'],
          rows: [
            ...g.transformers.map((t) => [t.boardId, `${t.kva} kVA · ${t.impedancePct} %`, t.vectorGroup, fig.power(t.sectionKva), fig.power(t.shareKva), fig.loading(t.loadingPct), S(t.status)]),
            ...g.couplers.map((c) => [`Coupler ${c.tie.id}`, `${c.tie.ratingA} A`, `${c.tie.a} ↔ ${c.tie.b}`, '—', c.currentA !== undefined ? `${fig.current(c.currentA)} A` : 'ring — not worked out', c.loadingPct !== undefined ? fig.loading(c.loadingPct) : '—', S(c.status)]),
            ['Joined busbar', `${fig.power(g.demandKva)} kVA demand`, '—', '—', '—', `fault ${fig.fault(g.faultKA)} kA`, S('ok')],
            ...g.conditions.map((c) => ['Condition', c.text, '—', '—', '—', '—', S(c.status)])
          ] }]),
        ...(ex.length ? [{ title: 'Existing installation and shared supply', headers: ['Check', 'Existing + new', 'Limit', 'Result', 'Status'],
          rows: ex.map((c) => [c.item, c.value, c.limit, c.result, S(c.status)]) }] : []),
        ...(tx.some((r) => r.outage) ? [{ title: 'Bus coupler — one transformer out', headers: ['Transformer', 'Also carries', 'Load (kVA)', 'Of its rating (%)', 'Result'],
          rows: tx.filter((r) => r.outage).map((r) => [r.board.id, r.outage!.with, fig.power(r.outage!.kva), r.outage!.pctOfRecommended !== undefined ? fig.loading(r.outage!.pctOfRecommended) : '—', S(r.outage!.ok ? 'ok' : 'warn')]) }] : []),
        ...(mvSrcTable ? [mvSrcTable] : []),
        ...(mvChk.table ? [mvChk.table] : []),
        ...(genNeeded ? [
          { title: `Standby generator — loads${genScope}`, headers: ['Board / circuit', 'Share (%)', 'Demand (kW)', 'Reactive (kvar)'],
            rows: [...gen.picks.filter((x) => !x.within && x.pct > 0).map((x) => [x.board.id + (x.auto === 'emdb' ? ' (EMDB)' : x.auto === 'standby' ? ' (ATS)' : ''), x.pct, fig.power(x.kw), fig.power(x.kvar)]),
              ...gen.circuits.map((f) => [`${f.id} ${f.name} (essential circuit)`, 100, fig.power(f.loadKw * f.demandFactor), '—'])] },
          { title: 'Standby generator — size', headers: ['Item', 'Value'],
            rows: [
              ['Running demand', `${fig.power(gen.demandKw)} kW · ${fig.power(gen.demandKva)} kVA`],
              ['For the running load', `${fig.power(gen.runningDesignKva)} kVA — ${gen.governing === 'kW' ? 'set by the kW (rated kW = 0.8 × kVA)' : gen.governing === 'kVA' ? 'set by the kVA' : 'running; the motor start sets the size'}`],
              ...(gen.motor ? [
                ['Largest motor start', `${gen.motor.feeder.id}: ${fig.power(gen.motor.startingKva)} kVA starting with ${fig.power(gen.motor.baseKva)} kVA already running`],
                ['For the motor start', `${fig.power(gen.startDesignKva)} kVA (dip ${fig.pct(gen.motor.dipPct ?? 0)} % on the recommended set)`]
              ] : []),
              ['Recommended', genTooBig ? `None — ${genSize}. Consider sets in parallel or splitting the essential load.` : `${gen.recommendedKva} kVA / ${fig.plain(gen.recommendedKw!)} kW at 0.8 PF`],
              ['Result', S(genStatus!)],
              ...(gen.softStartKva ? [['With a soft starter on the largest motor', `${gen.softStartKva} kVA`]] : []),
              ['Full-load current · ATS / breaker', gen.flcA !== undefined ? `${fig.current(gen.flcA)} A · ${gen.atsA ?? '—'} A` : '—'],
              ['Installed', gen.installedKva ? `${gen.installedKva} kVA / ${fig.plain(gen.installedKva * 0.8)} kW${gen.installedOk === false ? ' — too small' : ''}` : '—']
            ] }
        ] : [])
      ]
    };
  }


  // schedules
  const cs = cableSchedule(p);
  const inScope = new Set([...scope.ids]);
  const incomerTags = new Set(scope.incomers.map((f) => `C-${f.id}`));
  const toCell = (c: string | number | Figure): Cell => { const st = reportStatusOf(c); return st ? { v: REPORT_STATUS_TEXT[st], s: st } : c; };
  return {
    key, title: info.title, statuses: [],
    method: ['Schedules of the boards in scope, from the design data and the latest calculation run.'],
    summary: [{ label: 'Boards', value: String(scope.boards.length) }],
    tables: [
      { title: 'Cable schedule', headers: cs.headers, rows: cs.rows.filter((r) => inScope.has(String(r[1])) || incomerTags.has(String(r[0]))).map((r) => r.map(toCell)) }
    ]
  };
}

/** Power factor correction as planned on the PFC page, for the boards in scope. */
export function pfcSection(p: Project, scope: Scope): Section {
  const r = planPfc(p);
  const plan = pfcPlanOf(p);
  const rows = r.rows.filter((x) => scope.ids.has(x.boardId));
  const mains = r.mains.filter((m) => scope.ids.has(m.boardId));
  const statuses: Status[] = rows.map((x) => (x.warn ? 'warn' : x.bankKvar === 0 || x.pfAfter >= x.pfTarget - 1e-6 || x.kind === 'load' ? 'ok' : 'warn'));
  const kvar = rows.reduce((s, x) => s + x.bankKvar, 0);
  const noted = rows.filter((x) => x.notes.length);
  return {
    key: 'pfc', title: studyInfo('pfc').title, statuses,
    method: [
      `Strategy: ${STRATEGY_LABEL[plan.strategy]}.${plan.strategy !== 'central' && plan.remainder ? ' The main board has a bank for what the others leave.' : ''}`,
      `Qc = P × (tan φ1 − tan φ2) to PF ${r.pfTarget}, from the maximum demand (demand factors applied). Capacitors already on the drawing are included.`,
      'Banks are sized from the bottom up: each bank only covers what the banks below it do not, so nothing is corrected twice.',
      `Board banks: automatic (APFC) in ${plan.stepKvar} kvar steps, rounded up. Individual capacitors: fixed, rounded down (never over-correct a motor).`,
      `Detuned (7 %, 189 Hz) where non-linear load ≥ 25 % of demand${plan.detuning === 'auto' ? '' : ` — set to ${plan.detuning ? `${plan.detuning} %` : 'none'} for this project`}. Capacitor rating ≥ 1.05 × U ÷ (1 − p).`,
      `Breaker ≥ 1.43 × bank current (IEC 60831 1.3 × overcurrent and capacitance tolerance). Light-load check at ${plan.lightLoadPct} % of demand.`
    ],
    summary: [
      { label: 'Target PF', value: String(r.pfTarget) },
      { label: 'Capacitors (new)', value: `${fig.plain(kvar, 1)} kvar in ${rows.filter((x) => x.bankKvar).length} banks` },
      ...mains.map((m) => ({ label: `${m.boardId} PF`, value: `${m.pfBefore.toFixed(2)} → ${m.pfAfter.toFixed(3)}`, status: (m.pfAfter >= r.pfTarget - 1e-6 ? 'ok' : 'warn') as Status })),
      ...mains.filter((m) => m.releasedKva > 0.5).map((m) => ({ label: `${m.boardId} capacity released`, value: `${fig.power(m.releasedKva)} kVA${m.loadingBeforePct !== undefined ? ` (transformer ${fig.loading(m.loadingBeforePct)} % → ${fig.loading(m.loadingAfterPct!)} %)` : ''}` }))
    ],
    tables: [
      { title: 'Capacitor banks', headers: ['Location', 'Demand (kW)', 'Reactive (kvar)', 'Existing (kvar)', 'Banks below (kvar)', 'PF now', 'Required (kvar)', 'Bank', 'Detuning · capacitor V', 'Breaker · cable', 'PF after', 'Current (A)', 'Result'],
        rows: rows.map((x, k) => [
          x.kind === 'load' ? `  ${x.label} (at the load)` : x.label, fig.power(x.demandKw), fig.power(x.demandKvar), x.existingKvar ? fig.plain(x.existingKvar, 1) : '—', x.downstreamKvar ? fig.plain(x.downstreamKvar, 1) : '—',
          fig.ratio(x.pfBefore), fig.power(x.requiredKvar),
          x.bankKvar ? (x.steps > 1 ? `${fig.plain(x.bankKvar, 1)} kvar (${x.steps} × ${x.stepKvar})` : `${fig.plain(x.bankKvar, 1)} kvar fixed`) : 'Not required',
          x.bankKvar ? `${x.detunedPct ? `${x.detunedPct} %` : 'None'} · ${x.capVoltageV} V` : '—',
          x.bankKvar ? `${x.breakerA ?? '—'} A · ${x.cable ?? '—'}` : '—',
          fig.pf3(x.pfAfter), `${fig.current(x.currentBeforeA)} → ${fig.current(x.currentAfterA)}`, S(statuses[k])
        ]) },
      { title: 'Main boards', headers: ['Main board', 'Demand (kW)', 'PF before', 'PF after', 'kVA before → after', 'Released (kVA)', 'Transformer loading (%)'],
        rows: mains.map((m) => [m.boardId, fig.power(m.demandKw), fig.ratio(m.pfBefore), fig.pf3(m.pfAfter), `${fig.power(m.kvaBefore)} → ${fig.power(m.kvaAfter)}`, fig.power(m.releasedKva), m.loadingBeforePct !== undefined ? `${fig.loading(m.loadingBeforePct)} → ${fig.loading(m.loadingAfterPct!)}` : '—']) },
      ...(noted.length ? [{ title: 'Notes', headers: ['Location', 'Note'], rows: noted.flatMap((x) => x.notes.map((t) => [x.label, t])) }] : [])
    ]
  };
}

// ---- Output --------------------------------------------------------------------

export type { ReportMeta } from './reportFrame';

export const defaultTitle = (studies: StudyReportKind[], type?: ReportType) =>
  type === 'authority' ? 'Authority submission — single line diagram and load schedule' : studies.length === 1 ? studyInfo(studies[0]).title : 'Electrical design studies';

/** The studies that get an SLD sheet. The plain SLD of the schedules is drawn only
 * when no study with results on its SLD is in the report (e.g. a DEWA submission). */
export function sldStudies(keys: StudyReportKind[]): StudyReportKind[] {
  const withResults = keys.filter((k) => k !== 'schedules' && studyInfo(k).sld);
  return withResults.length ? withResults : keys.filter((k) => k === 'schedules');
}

/** True when a study section has at least one row, feeder card or verification row to report. */
export const hasSectionContent = (s: Section): boolean =>
  s.tables.some((t) => t.rows.length > 0) || (s.cards?.length ?? 0) > 0 || (s.verification?.rows.length ?? 0) > 0;

export const cellHtml = (c: Cell) => {
  if (typeof c === 'object' && 's' in c) return `<td class="${c.s}${isNumericCell(c) ? ' n' : ''}">${statusSpan(esc(c.v))}</td>`;
  return `<td${isNumericCell(c) ? ' class="n"' : ''}>${esc(c)}</td>`;
};
export const tableHtml = (t: Table) => {
  if (!t.rows.length) return '';
  const { headers, rows } = dropBlankColumns(t.headers, t.rows);
  return `${t.title ? `<h3>${esc(t.title)}</h3>` : ''}<table><thead><tr>${headers.map((h, i) => `<th${isNumericColumn(rows, i) ? ' class="n"' : ''}>${esc(h)}</th>`).join('')}</tr></thead><tbody>${rows.map((r) => `<tr>${r.map(cellHtml).join('')}</tr>`).join('')}</tbody></table>`;
};
export const kvHtml = (rows: [string, string][]) => `<table class="kv"><tbody>${rows.map(([k, v]) => `<tr><th>${esc(k)}</th><td>${esc(v)}</td></tr>`).join('')}</tbody></table>`;
const cardHtml = (c: NonNullable<Section['cards']>[number]) => `<div class="card"><b>${esc(c.title)}</b><table><tbody>${c.rows.map(([k, v]) => `<tr><th>${esc(k)}</th>${cellHtml(v)}</tr>`).join('')}</tbody></table></div>`;

/** One SLD page of the report: a framed drawing sheet with the same title block as the drawing set (the project's own template
 * when it has one), the study and scope beside it, and the sheet's position in the report. */
function sldPage(project: Project, scope: Scope, s: Section, svg: string, meta: ReportMeta, rev: ReturnType<typeof currentRevision>, index: number, count: number): string {
  const tb = pageTitleBlock(project, {
    no: meta.docNo ?? '', title: `${s.title} — single line diagram`, count, index, rev: rev?.id, date: rev?.date, scale: 'NTS',
    drawnBy: meta.preparedBy, checkedBy: meta.checkedBy
  }, 'A3');
  return `<section class="sld"><div class="sld-frame" style="--tbh:${tb.h}mm">
    <div class="sld-body">${svg}</div>
    <div class="sld-foot">
      <div class="sld-meta"><b>${esc(s.title)} — single line diagram</b>Scope: ${esc(scopeText(project, scope))}<br>${esc(studyInfo(s.key).sld?.note ?? '')}</div>
      ${tb.html}
    </div>
  </div></section>`;
}

/** The report as print-ready HTML: cover, then per study its method, results
 * summary, SLD (A3 page) and tables (A4 landscape). */
export interface ReportOptions { designBasis?: boolean; results?: boolean; data?: CalcData; /** When the results were calculated, and whether the inputs are unchanged since (calculation record). */ calculatedAt?: number; current?: boolean; /** Page of each contents entry (anchor → page), from a first print. */ pages?: Record<string, number> }

/** Everything the design report contains, numbered — shared by the PDF (HTML) and Word builders. */
export function planReport(project: Project, scope: Scope, sections: Section[], meta: ReportMeta, sldKeys: StudyReportKind[], opts: ReportOptions = {}) {
  const single = sections.length === 1;
  const active = sections.filter(hasSectionContent);
  const doc = reportDoc(project, meta);
  const basisData = !single && opts.designBasis ? buildDesignBasis(project, active) : undefined;
  const basis = basisData ? designBasisSections(basisData) : [];
  const resultsData = !single && opts.results && opts.data ? buildResults(opts.data, scope) : undefined;
  const results = resultsData ? resultsSections(resultsData) : [];
  const equipment = !single && (opts.results || active.some((s) => s.key === 'dist' || s.key === 'sizing')) ? equipmentData(project, scope.ids) : [];
  const record = buildCalcRecord(project, { calculatedAt: opts.calculatedAt, current: opts.current, statuses: active.flatMap((s) => s.statuses), warningsAt: 'see the Results summary under Contents' });
  const appendices = single ? [] : planAppendices(project, active, sldKeys, equipment, basisData ?? (active.length ? buildDesignBasis(project, active) : undefined), record);
  const numbered = numberSections([...basis, ...active, ...results].map((s) => ({ title: s.title })));
  const entries = [...numbered, ...appendices.map((a) => ({ number: `Appendix ${a.letter}`, title: a.title, level: 1, anchor: `app-${a.letter}` }))];
  const basisNo = numbered.slice(0, basis.length), secNo = numbered.slice(basis.length, basis.length + active.length), resNo = numbered.slice(basis.length + active.length);
  /** The appendices holding a section's detail tables or its SLD. */
  const appendixOf = (s: Section) => appendices.filter((a) => a.tables.some((t) => t.section === s) || a.slds.includes(s.key));
  return { single, doc, sections: active, basisData, basis, resultsData, results, appendices, entries, basisNo, secNo, resNo, appendixOf, record };
}

/** Compact Page-1 document header block for a single study printed alone (no cover page). */
function singleStudyHead(project: Project, scope: Scope, doc: ReturnType<typeof reportDoc>): string {
  const cell = (v?: string, span = 1) => `<td${span > 1 ? ` colspan="${span}"` : ''}${v?.trim() ? '' : ' class="sig"'}>${esc(v?.trim() ?? '')}</td>`;
  return `<div class="head">
    <div><div class="k">LV electrical</div><h1>${esc(doc.title)}</h1><p>${esc(doc.projectName)}${doc.location ? ` · ${esc(doc.location)}` : ''} · Scope: ${esc(scopeText(project, scope))} · System: ${esc(`${systemVoltageText(project)}, 3-phase + N, ${project.frequencyHz} Hz, TN-S`)}</p></div>
    <table class="doc">
      <tr><th>Doc no.</th>${cell(doc.docNo)}<th>Rev</th>${cell(doc.revision)}</tr>
      <tr><th>Date</th>${cell(doc.date, 3)}</tr>
      <tr><th>Prepared</th>${cell(doc.preparedBy)}<th>Checked</th>${cell(doc.checkedBy)}</tr>
      <tr><th>Approved</th>${cell(doc.approvedBy, 3)}</tr>
    </table>
  </div>`;
}

/** The report as print-ready HTML:
 * - Single study (`sections.length === 1`): only that study's content with the shared
 *   running header/footer and compact Page-1 block (no cover, contents, document control
 *   or wrapper pages), plus its A3 SLD page when supplied.
 * - Multi-study report: ONE cover page (identification, compact revision history, sign-off),
 *   contents, design basis, studies, results and compliance, then appendices ending with
 *   the calculation record. */
export function buildStudyReportHtml(project: Project, scope: Scope, sections: Section[], meta: ReportMeta, slds: Partial<Record<StudyReportKind, string>> = {}, opts: ReportOptions = {}): string {
  const rev = currentRevision(project);
  const sldKeys = sections.filter((s) => hasSectionContent(s) && slds[s.key]).map((s) => s.key);
  const plan = planReport(project, scope, sections, meta, sldKeys, opts);
  const { single, doc, sections: active, basis, results, appendices, entries, basisNo, secNo, resNo } = plan;
  const tbCss = sldKeys.length ? pageTitleBlock(project, { no: '', title: '', count: 1, index: 1 }, 'A3').css : '';
  const sharedCss = `
    .appendix { break-before: page; }
    .study, .basis { margin-top: 6mm; } .study:first-of-type, .basis:first-of-type { margin-top: 0; }
    .study h2, .basis h2 { margin-top: 6mm; }
    .chart { margin: 8px 0 12px; break-inside: avoid; } .chart figcaption { margin-top: 2px; }
    .kv { width: 70%; } .kv th { width: 32%; }
    .overall { margin: 0 0 6px; font-size: 10pt; } .overall span { color: ${PRINT.ink2}; }
    .cards { display: grid; grid-template-columns: repeat(3, 1fr); gap: 8px; } .card { break-inside: avoid; border: ${PRINT.thin} solid ${PRINT.rule}; padding: 1.6mm 2.4mm; }
    .card > b { display: block; margin-bottom: 4px; } .card table { margin: 0; } .card th { width: 55%; background: none; font-weight: 400; } .scope { color: ${PRINT.ink2}; margin: 0 0 6px; }
    .grid, .grid.grid3 { grid-template-columns: repeat(3, 1fr); } .grid.grid4 { grid-template-columns: repeat(4, 1fr); }
    .sld { page: sld; break-before: page; height: 270mm; break-inside: avoid; overflow: hidden; }
    .sld-frame { position: relative; box-sizing: border-box; height: 100%; border: 0.7mm solid #000; display: flex; flex-direction: column; }
    .sld-body { flex: 1; min-height: 0; padding: 3mm; display: flex; align-items: center; justify-content: center; overflow: hidden; } .sld-body svg { width: 100%; height: 100%; }
    .sld-foot { position: relative; flex: none; display: flex; align-items: flex-end; justify-content: space-between; min-height: var(--tbh); }
    .sld-meta { flex: 1; min-width: 0; padding: 3mm; font-size: 9px; line-height: 1.4; color: #222; overflow-wrap: anywhere; } .sld-meta b { font-size: 11px; display: block; color: #000; }
    ${tbCss}
    .sld-foot .tb, .sld-foot .tbx { position: static; flex: none; margin: 0; box-shadow: none; }
    .sld-foot .tbx table { margin: 0; box-shadow: none; }`;

  if (single) {
    const s = sections[0];
    const hasContent = hasSectionContent(s);
    const kpis = s.summary.filter((k) => k.value && k.value !== '—');
    const frameCss = pageFrameCss({
      company: doc.company,
      logo: doc.logo,
      projectName: doc.projectName,
      title: doc.title,
      footer: docFooter(project, { docNo: doc.docNo, rev: doc.revision, date: meta.date }),
      landscape: true
    });
    const studyHtml = hasContent ? `
<section class="study" id="sec-1">
  ${destMarker('sec-1', s.title)}
  ${s.statuses.length ? `<p class="overall">Overall status: <span class="${worst(s.statuses)}">${statusSpan(esc(LABEL[worst(s.statuses)]))}</span> <span>(${esc(tally(s.statuses))})</span></p>` : ''}
  ${s.inputs?.length ? `<h3>Input</h3>${kvHtml(s.inputs)}` : ''}
  ${s.criteria?.length ? `<h3>Design criteria</h3>${kvHtml(s.criteria)}` : ''}
  <h3>Method</h3><ul>${s.method.map((m) => `<li>${esc(m)}</li>`).join('')}</ul>
  ${kpis.length ? `<h3>Result</h3>
  <div class="grid">${kpis.map((k) => `<div class="kpi"><span>${esc(k.label)}</span><b class="${k.status ?? ''}">${esc(k.value)}</b></div>`).join('')}</div>` : ''}
  ${s.tables.filter((t) => !t.appendix).map(tableHtml).join('')}
  ${s.cards?.length ? `<h3>Selection — major feeders</h3><div class="cards">${s.cards.map(cardHtml).join('')}</div>` : ''}
  ${s.verification ? tableHtml({ ...s.verification, title: `Verification — ${s.verification.title}` }) : ''}
  ${s.tables.filter((t) => t.appendix).map(tableHtml).join('')}
  <p class="note">Calculations cover the whole network; this report shows the part in scope. ${esc(CALC_DISCLAIMER)} Results must be checked by a qualified engineer before submission.${cableDataNotice(project) ? ` <b>${esc(cableDataNotice(project))}</b>` : ''}</p>
</section>` : `<section class="study" id="sec-1"><p class="note">No items in the selected scope for this study.</p></section>`;
    const sldHtml = hasContent && slds[s.key] ? sldPage(project, scope, s, slds[s.key]!, meta, rev, 1, 1) : '';
    return `<!doctype html><html><head><meta charset="utf-8"><title>${esc(project.name)} — ${esc(meta.title)}</title><style>${REPORT_CSS}${REPORT_DOC_CSS}
    ${frameCss}
    @page sld { size: A3 landscape; margin: 10mm; @top-left { content: none; } @top-right { content: none; } @bottom-left { content: none; } @bottom-right { content: none; } }
    @media screen { body { padding: 21mm 14mm 16mm 16mm; } }
    .head { display: flex; justify-content: space-between; gap: 8mm; align-items: flex-start; margin-bottom: 3mm; padding-bottom: 2mm; border-bottom: ${PRINT.heavy} solid ${PRINT.rule}; }
    .head .k { font-size: 8pt; letter-spacing: .2em; color: ${PRINT.ink2}; text-transform: uppercase; }
    .head h1 { font-size: 16pt; margin: 0.5mm 0 1mm; }
    .head p { margin: 0; color: ${PRINT.ink2}; font-size: ${PRINT.table}; }
    table.doc { width: 95mm; margin: 0; font-size: 8pt; flex: none; }
    table.doc th { width: 18mm; font-weight: 700; }
    table.doc td.sig { min-width: 18mm; }
    ${sharedCss}
  </style></head><body>${singleStudyHead(project, scope, doc)}${studyHtml}${sldHtml}
</body></html>`;
  }

  const cover = coverPageHtml(doc, [
    ['Scope', scopeText(project, scope)], ['Studies', active.map((s) => s.title).join('; ')], ['System', `${systemVoltageText(project)}, 3-phase + N, ${project.frequencyHz} Hz, TN-S`]
  ], `<p class="note">Calculations cover the whole network; this report shows the part in scope. ${esc(CALC_DISCLAIMER)} Results must be checked by a qualified engineer before submission.${cableDataNotice(project) ? ` <b>${esc(cableDataNotice(project))}</b>` : ''}</p>`);
  const tableNo = { n: 0 };
  const basisHtml = basis.map((b, i) => `
<section class="basis" id="${basisNo[i].anchor}">
  <h2>${destMarker(basisNo[i].anchor, `${basisNo[i].number}. ${b.title}`)}${basisNo[i].number}. ${esc(b.title)}</h2>${numberSubsections(b.html, basisNo[i].number, tableNo)}
</section>`).join('');
  const summaryCol = active.length ? `<div><h3>Results summary</h3>
  <table><thead><tr><th>Section</th><th>Study</th><th>Result</th></tr></thead><tbody>
    ${active.map((s, i) => `<tr><td>${secNo[i].number}</td><td>${esc(s.title)}</td>${s.statuses.length ? `<td class="${worst(s.statuses)}">${esc(tally(s.statuses))}</td>` : '<td>—</td>'}</tr>`).join('')}
  </tbody></table></div>` : '';
  const contents = tocHtml(entries, opts.pages).replace('<ol class="toc-list">', '<div class="toc-grid"><ol class="toc-list">').replace('</ol>', `</ol>${summaryCol}</div>`);
  const body = active.map((s, i) => {
    const apps = plan.appendixOf(s);
    const kpis = s.summary.filter((k) => k.value && k.value !== '—');
    return `
<section class="study" id="${secNo[i].anchor}">
  <h2>${destMarker(secNo[i].anchor, `${secNo[i].number}. ${s.title}`)}${secNo[i].number}. ${esc(s.title)}</h2>${numberSubsections(`
  <p class="scope">Scope: ${esc(scopeText(project, scope))}</p>
  ${s.statuses.length ? `<p class="overall">Overall status: <span class="${worst(s.statuses)}">${statusSpan(esc(LABEL[worst(s.statuses)]))}</span> <span>(${esc(tally(s.statuses))})</span></p>` : ''}
  ${s.inputs?.length ? `<h3>Input</h3>${kvHtml(s.inputs)}` : ''}
  ${s.criteria?.length ? `<h3>Design criteria</h3>${kvHtml(s.criteria)}` : ''}
  <h3>Method</h3><ul>${s.method.map((m) => `<li>${esc(m)}</li>`).join('')}</ul>
  ${kpis.length ? `<h3>Result</h3>
  <div class="grid">${kpis.map((k) => `<div class="kpi"><span>${esc(k.label)}</span><b class="${k.status ?? ''}">${esc(k.value)}</b></div>`).join('')}</div>` : ''}
  ${s.tables.filter((t) => !t.appendix).map(tableHtml).join('')}
  ${(s.figures ?? []).map((g) => `<div style="break-inside:avoid;color:#000"><h3>${esc(g.title)}</h3>${g.svg}</div>`).join('')}
  ${s.cards?.length ? `<h3>Selection — major feeders</h3><div class="cards">${s.cards.map(cardHtml).join('')}</div>` : ''}
  ${s.verification ? tableHtml({ ...s.verification, title: `Verification — ${s.verification.title}` }) : ''}
  ${apps.length ? `<p class="caption">See also ${apps.map((a) => `Appendix ${a.letter} (${a.title.toLowerCase()})`).join(', ')}.</p>` : ''}`, secNo[i].number, tableNo)}
</section>`;
  }).join('');
  const resultsHtml = results.map((r, i) => `
<section class="basis" id="${resNo[i].anchor}">
  <h2>${destMarker(resNo[i].anchor, `${resNo[i].number}. ${r.title}`)}${resNo[i].number}. ${esc(r.title)}</h2>${numberSubsections(r.html, resNo[i].number, tableNo)}
</section>`).join('');
  const appendixHtml = appendices.map((a) => {
    const head = `<h2>${destMarker(`app-${a.letter}`, `Appendix ${a.letter} — ${a.title}`)}Appendix ${a.letter} — ${esc(a.title)}</h2>`;
    if (a.kind === 'sld') {
      const list = `<table><thead><tr><th>Sheet</th><th>Study</th><th>Shows</th></tr></thead><tbody>${a.slds.map((k, i) => `<tr><td>${i + 1} of ${a.slds.length}</td><td>${esc(studyInfo(k).title)}</td><td>${esc(studyInfo(k).sld?.note ?? '')}</td></tr>`).join('')}</tbody></table>`;
      return `
<section class="appendix" id="app-${a.letter}">${head}${numberSubsections(`<h3>Sheets</h3>${list}<p class="caption">Each sheet shows the scope of this report: ${esc(scopeText(project, scope))}.</p>`, a.letter, tableNo)}</section>
${a.slds.map((k, i) => sldPage(project, scope, active.find((s) => s.key === k)!, slds[k]!, meta, rev, i + 1, a.slds.length)).join('')}`;
    }
    if (a.kind === 'record' && a.record) {
      return `
<section class="appendix" id="app-${a.letter}">${head}${calcRecordHtml(a.record, '')}</section>`;
    }
    const inner = a.kind === 'refs'
      ? a.refs.map((r) => tableHtml({ title: r.title, headers: r.headers, rows: r.rows })).join('')
      : a.tables.map(({ section, table: t }) => {
        const title = section && active.length > 1 ? `${section.title} — ${t.title ?? ''}` : t.title;
        return t.rows.length ? tableHtml({ ...t, title }) : '';
      }).join('');
    return `
<section class="appendix" id="app-${a.letter}">${head}${numberSubsections(inner, a.letter, tableNo)}</section>`;
  }).join('');
  return `<!doctype html><html><head><meta charset="utf-8"><title>${esc(project.name)} — ${esc(meta.title)}</title><style>${REPORT_CSS}${REPORT_DOC_CSS}
    @page sld { size: A3 landscape; margin: 10mm; }
    ${sharedCss}
  </style></head><body>${cover}${contents}${basisHtml}${body}${resultsHtml}${appendixHtml}

</body></html>`;
}

