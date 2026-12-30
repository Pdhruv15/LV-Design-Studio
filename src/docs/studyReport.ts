import { runningKw } from '../calc/circuitDuty';
import { mvMeshReport, mvMeshFaultReport } from './mvMeshReport';
import { meshCoupledNote, meshLevelNote, meshRmuNames } from '../calc/mvMeshLevels';
import { centreFigures } from './figureColumns';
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
import { breakerTypeOf, cpcOf, disconnectionLabel, evaluateStandbyEarthingAll } from '../calc/earthing';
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
import { scArrangementNote } from '../calc/scFromSld';
import { minFaultAtBoardKa } from '../calc/minFault';
import { phaseNeutralFault } from '../calc/phaseNeutral';
import { incomerBreakerCheck, type IncomerBreakerCheck } from '../calc/incomerBreaker';
import { GENERATOR_XD_TRANSIENT_PCT, MOTOR_START_DIP_LIMIT_PCT } from '../calc/motor';
import type { ResultLayers } from '../diagram/annotations';
import type { ColorBy } from '../diagram/heatmap';
import { currentRevision } from '../model/revisions';
import { lvSupplied } from '../types';
import type { Board, Feeder, GridSource, MvRelay, MvSource, MvSourceKind, Project, StudyReportKind, StudyReportSetup } from '../types';
import { columnClass, dropBlankColumns, esc, fig, Figure, isNumericCell, REPORT_CSS, reportStatusOf } from './report';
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
import { mvBusCases, mvSourceChecks, mvSwitchgearCases, mvSwitchgearCheck } from '../calc/mvChecks';
import { gradingSettings, mvGradingChains, type MvGradingChain } from '../calc/mvGrading';
import { gradingChartSvg, mvGradingChart } from '../calc/mvGradingChart';
import { mvFirmKva, mvRatedKva, mvSourceFormsIsland, mvSourceGridId, mvSourceIsMachine, mvSourcesOf } from '../calc/mvSources';
import { groupBy } from '../util/sets';
import { standbysOn } from '../model/standbyTx';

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
  return { ...project, boards: project.boards.filter((b) => scope.ids.has(b.id)), feeders: project.feeders.filter((f) => scope.ids.has(f.boardId)), ties: (project.ties ?? []).filter((t) => scope.ids.has(t.a) && scope.ids.has(t.b)), standbyTxs: standbysOn(project, scope.ids) };
}

export function scopeText(project: Project, scope: Scope): string {
  if (scope.all) return `Whole installation (${scope.boards.length} boards)`;
  const below = scope.boards.filter((b) => !scope.roots.includes(b)).map((b) => b.id);
  return `${scope.roots.map((b) => b.id).join(', ')}${below.length ? ` and downstream: ${below.join(', ')}` : ''}`;
}

// ---- Sections ----------------------------------------------------------------

/** Text, a plain number, a calculated figure (printed with its format, a real number in Excel) or a value with a status. */
export type Cell = string | number | Figure | { v: string | number; s: ReportStatus };
/** `appendix`: a full per-circuit / detail table printed in the study's appendix, not in the main body.
 * `summaryOnly`: a board-level rollup summary whose underlying rows are checked in another table (skipped by unresolvedChecks). */
export interface Table { title?: string; headers: string[]; rows: Cell[][]; appendix?: boolean | import('./appendices').AppendixKind; summaryOnly?: boolean }
export interface Section {
  key: StudyReportKind;
  title: string;
  method: string[];
  summary: { label: string; value: string; status?: Status }[];
  tables: Table[];
  statuses: Status[];
  /** Compact basis / criteria strip (rendered inline under the heading). */
  inputs?: [string, string][];
  criteria?: [string, string][];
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
const pwf = (xs: Status[]) => `${xs.filter((x) => x === 'ok').length} / ${xs.filter((x) => x === 'warn').length} / ${xs.filter((x) => x === 'bad').length}`;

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
    const swg = mvSwitchgearCheck(p, g);
    const cases = swg ? mvSwitchgearCases(p, g) : mvBusCases(p, g);
    if (!cases.length) continue;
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
    const rsByBoard = groupBy(rs, (r) => r.feeder.boardId);
    const nonPassing = rs.filter((r) => r.icuStatus !== 'ok');
    const making = rs.filter((r) => r.making);
    const incs = scope.boards.map((b) => incomerBreakerCheck(p, b)).filter((c): c is IncomerBreakerCheck => !!c);
    const statuses = [...rs.map((r) => r.icuStatus), ...making.map((r) => r.making!.status), ...incs.map((c) => c.status)];
    // The same impedances in per unit on the project's base (src/calc/perUnit.ts).
    const pu3 = (v: number) => (Number.isFinite(v) ? v.toFixed(3) : '—');
    const base = lvBase(p), inScope = new Set(scope.boards.map((b) => b.id));
    const puFaults = scope.boards.map((b) => puFaultAt(p, b));
    const puByBoard = new Map(puFaults.map((f) => [f.board.id, f]));
    const kaCell = (k: number | undefined) => (k !== undefined && Number.isFinite(k) ? fig.fault(k) : '—');
    const lnRows = [...scope.boards.map((b) => [b.id, phaseNeutralFault(p, b.id)] as const), ...rs.filter((r) => r.feeder.cores === 2).map((r) => [`${tag(r.feeder)} (far end)`, phaseNeutralFault(p, r.feeder.boardId, r.feeder)] as const)]
      .map(([place, ln]) => [place, kaCell(ln?.maxKa), kaCell(ln?.minKa)]);
    // Fault points marked on the SLD: those on a board or circuit in scope.
    const inFeeders = new Set([...circuits, ...scope.finals].map((f) => f.id));
    const marks = faultPointResults(p).filter((r) => (r.point.rmuName ? scope.boards.some((b) => b.rmu?.trim() === r.point.rmuName!.trim()) : r.point.txBoardId ? inScope.has(r.point.txBoardId) : r.point.feederId ? inFeeders.has(r.point.feederId) : !!r.point.boardId && inScope.has(r.point.boardId)));
    const mvFaults = mvFaultsTable(p, mvGridsInScope(p, scope));
    const meshFaults = scope.all || scope.boards.some((b) => meshRmuNames(p).has(b.rmu?.trim() ?? '')) ? mvMeshFaultReport(p) : undefined;
    statuses.push(...(meshFaults?.statuses ?? []));
    const fedFromLabel = (b: Board) => b.upstreamId ?? (b.sourceKva ? `Tx ${b.sourceKva} kVA, ${b.sourceImpedancePct ?? '—'} % Z` : b.supply?.fedBy === 'board' ? 'External board' : 'Authority supply');
    const breakerRow = (r: FeederResult): Cell[] => [tag(r.feeder), r.feeder.boardId, to(r.feeder), `${r.feeder.breakerRatingA} A ${breakerTypeOf(r.feeder)}`, fig.fault(r.breakerFaultKA), r.feeder.breakerIcuKa, fig.loading((r.feeder.breakerIcuKa / r.breakerFaultKA - 1) * 100), r.faultAssumed ? NOT_CHECKED : S(r.icuStatus)];
    const contribNotes = [
      mvNetworkText(p) ? `${mvNetworkText(p)}` : 'MV network infinite',
      ...(p.boards.some((b) => b.sourcePkKw) || p.feeders.some((f) => f.inlineTx?.sourcePkKw) ? ['transformer R from Pk'] : []),
      ...((p.ties ?? []).some((t) => t.closed) ? ['closed bus couplers in parallel'] : []),
      motorsRun(p) ? `motors included (${MOTOR_LOCKED_ROTOR_MULTIPLE} × In, R/X ${MOTOR_RX})` : 'motors neglected',
      p.boards.some((b) => b.standby?.parallel) ? 'parallel generator included (KG, X″d)' : p.feeders.some(feedsFault) ? 'inverter generation included (IEC 60909-0:2016)' : 'generation neglected'
    ];
    return {
      key, title: info.title, statuses,
      method: [
        `Simplified IEC 60909-0 (preliminary): Ik″ max with c max = 1.05 and cable R at 20 °C; Ik min with c min = 0.95 and cable R at 80 °C (${mvMinNetworkText(p)}). KT not applied; ${contribNotes.join('; ')}.`,
        `Per-unit tables: base ${String(+baseMvaOf(p).toFixed(2))} MVA; at ${String(+p.voltageV.toFixed(1))} V the base current is ${base.ika.toFixed(2)} kA and the base impedance ${(base.zOhm * 1000).toFixed(3)} mΩ (ip = κ · √2 · Ik″).`,
        ...[scArrangementNote(p), meshLevelNote(p), meshCoupledNote(p)].filter((x): x is string => !!x)
      ],
      summary: [
        { label: 'Highest busbar fault', value: (() => { const fs = sums.map((s) => s.faultKA).filter(Number.isFinite); return fs.length ? `${fig.fault(Math.max(...fs))} kA` : '—'; })() },
        { label: 'Breakers checked', value: tally(statuses), status: worst(statuses) },
        ...(rs.some((r) => r.faultAssumed) ? [{ label: 'Not verified — source fault level assumed', value: `${rs.filter((r) => r.faultAssumed).length} breakers: the source has no transformer data or supply fault level`, status: 'warn' as const }] : [])
      ],
      tables: [
        { title: 'Fault levels at the busbars', summaryOnly: true, headers: ['Board', 'Fed from', 'Busbar (A)', 'Ik″ max (kA)', 'Ik min (kA)', 'Peak ip (kA)', 'X/R', 'Governing circuit', 'Icu (kA)', 'Margin (kA)', 'Breakers (P/W/F)', 'Status'],
          rows: sums.map((s) => {
            const pf = puByBoard.get(s.board.id);
            const minKa = minFaultAtBoardKa(p, s.board.id);
            const here = rsByBoard.get(s.board.id) ?? [];
            const g = here.length ? here.reduce((a, r) => (r.feeder.breakerIcuKa / r.breakerFaultKA < a.feeder.breakerIcuKa / a.breakerFaultKA ? r : a)) : undefined;
            const st = here.map((r) => r.icuStatus);
            return [
              s.board.id, fedFromLabel(s.board), s.board.ratedCurrentA ?? '—',
              fig.fault(s.faultKA), minKa !== undefined && Number.isFinite(minKa) ? fig.fault(minKa) : '—',
              pf ? fig.fault(pf.ipKa) : '—', pf && Number.isFinite(pf.xr) ? pf.xr.toFixed(1) : '—',
              g ? g.feeder.id : '—', g ? g.feeder.breakerIcuKa : '—', g ? fig.fault(g.feeder.breakerIcuKa - g.breakerFaultKA) : '—',
              here.length ? pwf(st) : '—', !g ? '—' : g.faultAssumed ? NOT_CHECKED : S(worst(st))
            ];
          }) },
        ...(mvFaults ? [mvFaults] : []),
        ...(meshFaults?.tables ?? []),
        ...(nonPassing.length ? [{ title: 'Non-passing breakers', headers: ['Circuit', 'Board', 'To', 'Breaker', 'Ik″ at breaker (kA)', 'Icu (kA)', 'Margin (%)', 'Result'], rows: nonPassing.map(breakerRow) }] : []),
        { title: 'Breaker breaking capacity', headers: ['Circuit', 'Board', 'To', 'Breaker', 'Ik″ at breaker (kA)', 'Icu (kA)', 'Margin (%)', 'Result'],
          rows: rs.map(breakerRow) },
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
    const badRs = rs.filter((r) => r.vdStatus !== 'ok' || !Number.isFinite(r.vdTotalPct));
    // Final circuits are checked with the feeders; their full listing goes to the appendix (the worst per board stays in the body).
    const finalIds = new Set(scope.finals.map((f) => f.id));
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
    const mesh = scope.all || scope.boards.some((b) => meshRmuNames(p).has(b.rmu?.trim() ?? '')) ? mvMeshReport(p) : undefined;
    statuses.push(...(mesh?.statuses ?? []));
    const hasInlineTx = allCircuits.some((f) => !!f.inlineTx) || p.feeders.some((f) => !!f.inlineTx);
    const multiV = systemVoltagesV(p).length > 1;
    const vPcts = sums.map((s) => s.voltagePct).filter(Number.isFinite);
    const at = (id: string) => (cases && id === cases.boardId ? '' : ` (${id})`);
    const feederHeaders = ['Circuit', 'From', 'To', 'Cable', 'Length (m)', 'Ib (A)', 'PF', 'ΔV cable (%)', 'ΔV total (%)', 'Result'];
    const feederRow = (r: FeederResult): Cell[] => [tag(r.feeder), r.feeder.boardId, to(r.feeder), lfCableText(r.feeder), lenCell(r.feeder), fig.current(r.ib), r.feeder.feedsBoardId ? fig.ratio(incomerBasis(r.feeder, p).current.pf) : fig.ratio(r.feeder.powerFactor), fig.pct(r.vdPct), fig.pct(r.vdTotalPct), !Number.isFinite(r.vdTotalPct) ? { v: REPORT_STATUS_TEXT.data, s: 'data' as const } : S(r.vdStatus)];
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
        `Motors: drop while starting = upstream drop + cable drop × the starter's starting-current multiple; limit ${motorStartVdLimit()} %.`,
        ...(mesh?.method ?? [])
      ],
      summary: [
        { label: 'Total demand of the scope', value: `${fig.power(scope.roots.reduce((a, b) => a + boardSummary(p, b).demandKw, 0))} kW · ${fig.power(scope.roots.reduce((a, b) => a + boardSummary(p, b).demandKva, 0))} kVA` },
        { label: 'Lowest busbar voltage', value: vPcts.length ? `${Math.min(...vPcts).toFixed(2)} %` : '—' },
        { label: 'Circuits checked', value: tally(rs.map((r) => r.vdStatus)), status: worst(statuses) }
      ],
      tables: [
        { title: 'Busbars', headers: ['Board', 'Demand (kVA)', 'PF', 'Current (A)', 'Rating (A)', 'Loading (%)', 'Voltage (V)', '% of nominal'],
          rows: sums.map((s) => [s.board.id, fig.power(s.demandKva), fig.ratio(s.powerFactor), fig.current(s.currentA), boardRatedA(s.board) ?? '—', s.loadingPct === undefined ? '—' : { v: String(fig.loading(s.loadingPct)), s: s.loadingStatus ?? 'ok' }, fig.volts(s.voltageV), fig.pct(s.voltagePct)]) },
        ...(mesh?.tables ?? []),
        ...(rs.length > 40 && badRs.length ? [{ title: 'Non-passing feeders', headers: feederHeaders, rows: badRs.map(feederRow) }] : []),
        { title: 'Feeders', headers: feederHeaders, rows: rs.filter((r) => !finalIds.has(r.feeder.id)).map(feederRow) },
        ...(finalIds.size ? [{ title: 'Final circuits — voltage drop', appendix: true as const, headers: feederHeaders, rows: rs.filter((r) => finalIds.has(r.feeder.id)).map(feederRow) }] : []),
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
    const subRs = res(circuits);
    const finalRs = res(scope.finals);
    const rs = [...subRs, ...finalRs];
    const statuses = rs.map(cableStatus);
    const finalsByBoard = groupBy(finalRs, (r) => r.feeder.boardId);
    const badFinals = finalRs.filter((r) => cableStatus(r) !== 'ok' || r.rating.missing);
    const headers = ['Circuit', 'From', 'To', 'Cable', 'Installation', 'Derating', 'Ib (A)', 'Breaker In (A)', 'Iz (A)', 'ΔV total (%)', 'Result'];
    const cableCellStatus = (r: FeederResult): Cell => {
      if (r.rating.missing) return { v: REPORT_STATUS_TEXT.data, s: 'data' as const };
      const other = worst([r.protectionStatus, r.ampacityStatus, r.vdStatus]);
      return other === 'ok' && r.faultAssumed ? NOT_CHECKED : S(worst([other, r.icuStatus]));
    };
    const cableRow = (r: FeederResult): Cell[] => [
      tag(r.feeder), r.feeder.boardId, to(r.feeder), `${cableSizeText(r.feeder)} ${cableTypeOf(p, r.feeder).code} + ${cpcOf(r.feeder)} CPC`,
      r.rating.method, `${factorsText(r.rating)}${r.tray && r.rating.method === 'E' ? ` (tray ${r.tray.route})` : ''}`,
      fig.current(r.ib), `${r.feeder.breakerRatingA} ${breakerTypeOf(r.feeder)}`, fig.current(r.ampacity), fig.pct(r.vdTotalPct),
      cableCellStatus(r)
    ];
    return {
      key, title: info.title, statuses,
      method: [
        'Cu/XLPE multicore cables rated per IEC 60364-5-52 installation method with ambient/ground and grouping derating (tray route for method E, else parallel runs); checked for Ib ≤ In ≤ Iz (IEC 60364-4-43), total ΔV and breaker Icu.'
      ],
      summary: [
        { label: 'Circuits checked', value: tally(statuses), status: worst(statuses) },
        ...(() => {
          const fr = fireRatingIssues(p).filter((f) => rs.some((r) => r.feeder.id === f.id));
          return fr.length ? [{ label: 'Life safety circuits not on fire-rated cable', value: fr.map((f) => f.id).join(', '), status: 'warn' as const }] : [];
        })()
      ],
      tables: [
        ...(subRs.length ? [{ title: 'Sub-main and equipment feeders', headers, rows: subRs.map(cableRow) }] : []),
        ...(finalRs.length ? [{ title: 'Final circuits summary', summaryOnly: true, headers: ['Board', 'Circuits', 'Pass / warning / fail', 'Status'],
          rows: scope.boards.flatMap((b) => {
            const here = finalsByBoard.get(b.id) ?? [];
            if (!here.length) return [];
            const other = worst(here.map((r) => worst([r.protectionStatus, r.ampacityStatus, r.vdStatus])));
            const st = here.map(cableStatus), w = worst(st);
            return [[b.id, here.length, pwf(st), here.some((r) => r.rating.missing) ? { v: REPORT_STATUS_TEXT.data, s: 'data' as const } : other === 'ok' && here.some((r) => r.faultAssumed) ? NOT_CHECKED : S(w)]];
          }) }] : []),
        ...(badFinals.length ? [{ title: 'Non-passing final circuits', headers, rows: badFinals.map(cableRow) }] : []),
        ...(finalRs.length ? [{ title: 'Cables and breakers — final circuits', appendix: true as const, headers, rows: finalRs.map(cableRow) }] : [])
      ]
    };
  }

  if (key === 'earth') {
    const want = new Set([...circuits, ...scope.finals].map((f) => f.id));
    const es = data.earthing.filter((e) => want.has(e.feeder.id));
    const distEs = es.filter((e) => !isScheduleCircuit(e.feeder));
    const finalEs = es.filter((e) => isScheduleCircuit(e.feeder));
    const badFinalEs = finalEs.filter((e) => e.status !== 'ok');
    const esByBoard = groupBy(es, (e) => e.feeder.boardId);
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
    const earthHeaders = ['Circuit', 'Board', 'Breaker', 'CPC (mm²)', 'Zs (Ω)', 'Max Zs (Ω)', 'If (A)', 'Ia (A)', 'Required (s)', 'Disconnection', 'CPC min, each (mm²)', 'Result'];
    const earthRow = (e: EarthingResult): Cell[] => [tag(e.feeder), e.feeder.boardId, `${e.feeder.breakerRatingA} A ${breakerTypeOf(e.feeder)}`, e.cpcMm2, e.sourceMissing ? (e.lengthMissing ? '—' : `≥ ${fig.ohm(e.zsOhm)}`) : fig.ohm(e.zsOhm), fig.maxZs(e.maxZsOhm, !!e.rcdMa), e.sourceMissing ? (Number.isFinite(e.faultA) ? `≤ ${fig.current(e.faultA)}` : '—') : fig.current(e.faultA), fig.current(e.tripA), `${e.requiredS}${e.requiredBasis.startsWith('Project rule') ? ' (project rule)' : ''}${e.basisSupported ? '' : ' (not verified)'}`,
          { v: disconnectionLabel(e), s: e.disconnection }, cpcMin(e), S(e.status)];
    const standbyEs = evaluateStandbyEarthingAll(p).filter((e) => want.has(e.feeder.id));
    const phaseEs = es.filter((e) => e.phaseAdiabatic);
    const hasParallel = es.some((e) => e.runs > 1);
    const mainRows = [...distEs, ...badFinalEs];
    return {
      key, title: info.title, statuses,
      criteria: [['Protective conductor', commonK === undefined ? 'Adiabatic, k by cable family' : `Adiabatic, k = ${commonK}`]],
      method: [
        `TN-S loop impedance Zs = Ze + (R phase + R cpc) at operating temperature; minimum If with c = 0.95 against IEC 60364-4-41 disconnection times (0.4 s final / 5 s dist.${data.project.strictFinalDisconnection ? '; project rule 0.4 s all finals ≤ 63 A' : ''}).`,
        `Adiabatic CPC check: S ≥ I·√t ÷ ${commonK ?? 'k (from the cable family)'} (t = 0.1 s for instantaneous trip or entered clearing time / let-through I²t).${hasParallel ? ' Parallel runs: each CPC carries an equal share of the end-of-circuit fault; results passing only on that assumption are marked "assumed sharing".' : ''}`
      ],
      summary: [{ label: 'Circuits checked', value: tally(statuses), status: worst(statuses) },
        ...(() => { const m = [...new Set(es.map((e) => e.sourceMissing).filter((x): x is string => !!x))]; return m.length ? [{ label: 'Not verified — supply loop incomplete', value: `${m.join('; ')} (Ze not assumed 0; Zs a minimum, If a maximum)`, status: 'warn' as const }] : []; })(),
        ...(() => { const m = [...new Set(es.map((e) => e.sourceEstimated).filter((x): x is string => !!x))]; return m.length ? [{ label: 'Ze estimated', value: `${m.join('; ')} (3-phase source impedance, without the return path of the supply cable: confirm Ze with the supply)` }] : []; })()],
      tables: [
        ...(finalEs.length ? [{ title: 'Earth fault loop on each board', summaryOnly: true, headers: ['Board', 'Circuits', 'Highest Zs ÷ max Zs (%)', 'Pass / warning / fail', 'Status'],
          rows: scope.boards.flatMap((b) => {
            const here = esByBoard.get(b.id) ?? [];
            if (!here.length) return [];
            const st = here.map((e) => e.status);
            return [[b.id, here.length, fig.loading(Math.max(...here.map((e) => e.zsOhm / e.maxZsOhm)) * 100), pwf(st), S(worst(st))]];
          }) }] : []),
        ...(mainRows.length ? [{ title: finalEs.length ? 'Earth fault loop — distribution and equipment' : 'Earth fault loop', headers: earthHeaders, rows: mainRows.map(earthRow) }] : []),
        ...(standbyEs.length ? [{
          title: 'Standby generator alone — minimum fault current (supply off; transient reactance X′d, 25 % when not typed)', headers: earthHeaders,
          rows: standbyEs.map(earthRow)
        }] : []),
        ...(phaseEs.length ? [{
          title: 'Phase conductor adiabatic check', headers: ['Circuit', 'Board', 'Breaker', 'Cable', 'Ik″ max (kA)', 'Clearing time (s)', 'S min (mm²)', 'k²S² (A²s)', 'Let-through I²t (A²s)', 'Result'],
          rows: phaseEs.map((e) => { const a = e.phaseAdiabatic!; return [tag(e.feeder), e.feeder.boardId, `${e.feeder.breakerRatingA} A ${breakerTypeOf(e.feeder)}`, cableSizeText(e.feeder), fig.fault(a.faultKa), a.clearingS ?? '—', a.minMm2 !== undefined ? fig.plain(a.minMm2, 2) : '—', fig.plain(a.k2s2, 0), a.i2t ?? '—', S(a.status)]; })
        }] : []),
        ...(finalEs.length ? [{ title: 'Earth fault loop — final circuits', appendix: true as const, headers: earthHeaders, rows: finalEs.map(earthRow) }] : [])
      ]
    };
  }

  if (key === 'phase') {
    const pb = scope.boards.map((b) => phaseBalance(p, b.id)).filter((x) => !x.singlePhase);
    const uf = unbalancedFlow(p);
    const ub = uf.boards.filter((x) => scope.ids.has(x.boardId));
    const ubByBoard = new Map(ub.map((x) => [x.boardId, x]));
    const uc = uf.circuits.filter((x) => scope.ids.has(x.feeder.boardId) && isScheduleCircuit(x.feeder));
    const badUc = uc.filter((x) => x.status !== 'ok');
    const statuses = [...pb.map((x) => x.status), ...ub.map((x) => x.status), ...uc.map((x) => x.status)];
    const unassigned = [...new Map(pb.flatMap((x) => x.unassigned).map((f) => [f.id, f])).values()];
    const circuitHeaders = ['Circuit', 'Board', 'Phase', 'Lowest end voltage (V)', 'Drop from main busbar (%)', 'Result'];
    const circuitRow = (x: typeof uc[number]): Cell[] => [tag(x.feeder), x.feeder.boardId, x.phase === 'RYB' ? (x.feeder.cores === 2 ? 'not set (lowest)' : '3-phase') : x.phase, fig.volts(x.endV), fig.pct(x.vdPct), Number.isFinite(x.vdPct) ? S(x.status) : { v: REPORT_STATUS_TEXT.data, s: 'data' as const }];
    return {
      key, title: info.title, statuses,
      criteria: [['Current unbalance', `≤ ${PHASE_UNBALANCE_CHECK_PCT} %`], ['Voltage unbalance', `≤ ${VOLTAGE_UNBALANCE_LIMIT_PCT} % (IEC 61000-2-2)`], ['VD limit', `${p.vdLimitPct} %`]],
      method: [
        `Demand per phase (R/Y/B) at U0 = ${systemVoltagesV(p).length > 1 ? "each board's line voltage ÷ √3" : `${fig.plain(p.voltageV / Math.sqrt(3))} V`}; fundamental frequency only (triplen harmonics excluded).`,
        `Unbalanced load flow: per-phase backward / forward sweep with the neutral conductor (${p.vdTempC !== undefined ? `${p.vdTempC} °C` : '1.2 × R20'}); voltage unbalance = negative ÷ positive sequence.${uf.converged ? '' : ` Did not converge in ${uf.iterations} iterations.`}`,
        ...(scope.boards.some(lvSupplied) ? ['Main boards on an LV supply: voltages are worked from the supply point at nominal voltage, less the drop already used upstream and that of the incoming cable; the source impedance is not included.'] : [])
      ],
      summary: [{ label: 'Boards checked', value: tally(statuses), status: worst(statuses) },
        ...(unassigned.length ? [{ label: 'Single-phase circuits without a phase', value: `${unassigned.length} (${unassigned.slice(0, 8).map((f) => f.id).join(', ')}${unassigned.length > 8 ? ' …' : ''}) — spread evenly, unbalance may be understated`, status: 'warn' as const }] : [])],
      tables: [
        { title: 'Board phase balance and unbalanced voltages', headers: ['Board', 'R / Y / B (A)', 'Neutral (A)', 'I unbal. (%)', 'R / Y / B (V)', 'Drop R / Y / B (%)', 'V unbal. (%)', 'No phase set', 'Result'],
          rows: pb.map((x) => {
            const u = ubByBoard.get(x.boardId);
            const rowStatus = worst(u ? [x.status, u.status] : [x.status]);
            return [
              x.boardId,
              `${fig.current(x.currentA.R)} / ${fig.current(x.currentA.Y)} / ${fig.current(x.currentA.B)}`,
              u && u.neutralIz !== undefined ? { v: `${fig.current(u.neutralA)} (Iz ${fig.current(u.neutralIz)})`, s: 'bad' as const } : fig.current(u ? u.neutralA : x.neutralA),
              { v: String(fig.loading(x.unbalancePct)), s: x.unbalancePct > PHASE_UNBALANCE_CHECK_PCT + 1e-9 ? 'warn' as const : 'ok' as const },
              u ? `${fig.volts(u.voltageV.R)} / ${fig.volts(u.voltageV.Y)} / ${fig.volts(u.voltageV.B)}` : '—',
              u ? { v: `${fig.pct(u.vdPct.R)} / ${fig.pct(u.vdPct.Y)} / ${fig.pct(u.vdPct.B)}`, s: u.vdPct[u.worstPhase] > p.vdLimitPct + 1e-9 ? 'bad' as const : u.vdPct[u.worstPhase] > p.vdLimitPct * 0.85 ? 'warn' as const : 'ok' as const } : '—',
              u ? { v: String(fig.fixed(u.unbalancePct, 1)), s: u.unbalancePct > VOLTAGE_UNBALANCE_LIMIT_PCT + 1e-9 ? 'warn' as const : 'ok' as const } : '—',
              x.unassigned.length ? { v: x.unassigned.length, s: 'warn' as const } : 0,
              u && !Number.isFinite(u.vdPct[u.worstPhase]) ? { v: REPORT_STATUS_TEXT.data, s: 'data' as const } : S(rowStatus)
            ];
          }) },
        ...(badUc.length ? [{ title: 'Unbalanced load flow — circuits exceeding limit', headers: circuitHeaders, rows: badUc.map(circuitRow) }] : []),
        ...(uc.length ? [{ title: 'Unbalanced load flow — circuits (worst phase at the far end)', appendix: true as const, headers: circuitHeaders, rows: uc.map(circuitRow) }] : [])
      ]
    };
  }

  if (key === 'disc') {
    const want = new Set(circuits.map((f) => f.id));
    const ss = data.selectivity.filter((s) => want.has(s.downstream.id) || want.has(s.upstream.id));
    const distPairs = ss.filter((s) => !isScheduleCircuit(s.downstream));
    const finalPairs = ss.filter((s) => isScheduleCircuit(s.downstream));
    const failFinalPairs = finalPairs.filter((s) => s.status === 'bad');
    const finalsByBoard = groupBy(finalPairs, (s) => s.downstream.boardId);
    const lvStatuses = ss.map((s) => s.status);
    // MV grading (RMU tee-off, MV incomer, upstream relay against the LV main breaker): only when MV devices are entered.
    const chains = mvChainsInScope(p, scope);
    const mvStatuses: Status[] = chains.flatMap((c) => c.checks.map((k) => (k.status === 'info' ? 'ok' : k.status)));
    const set = gradingSettings(p);
    const statuses = [...lvStatuses, ...mvStatuses];
    const mvSettings = chains.length ? mvProtectionTable(chains) : undefined;
    const pairHeaders = ['Upstream', 'Downstream', 'Board', 'In ratio', 'Fault at downstream (kA)', 'Selectivity limit (kA)', 'Short circuit', 'Result'];
    const pairRow = (s: SelectivityResult): Cell[] => [
      `${s.upstream.id} (${s.upstream.breakerRatingA} A)`, `${s.downstream.id} (${s.downstream.breakerRatingA} A)`, s.downstream.boardId,
      fig.ratio(s.ratio), fig.fault(s.faultKA), fig.fault(s.limitKA), s.shortCircuit === 'total' ? 'Total' : 'Partial', S(s.status)
    ];
    const mainPairs = [...distPairs, ...failFinalPairs];
    return {
      key, title: info.title, statuses,
      method: [
        'Overload selectivity: In upstream ÷ In downstream ≥ 1.6. Short-circuit selectivity: total when fault at downstream stays below upstream magnetic threshold, else partial up to that limit (confirm with manufacturer selectivity tables).',
        ...(chains.length ? [
          `MV grading per RMU → transformer → main board (IEC 60255-151 relays / MV fuses; margins ${+set.gradingMarginRelayS.toFixed(2)} s relay-relay, ${+set.gradingMarginFuseS.toFixed(2)} s fuse/LV; inrush ${+set.inrushMultiple.toFixed(1)} × FLC for ${+set.inrushTimeS.toFixed(2)} s; through-fault ≤ 2 s).`
        ] : [])
      ],
      summary: [
        { label: 'Pairs checked', value: tally(lvStatuses), status: worst(lvStatuses) },
        ...(chains.length ? [{ label: 'MV grading checks', value: tally(mvStatuses), status: worst(mvStatuses) }] : [])
      ],
      tables: [
        ...(mainPairs.length ? [{ title: 'Distribution breaker pairs', headers: pairHeaders, rows: mainPairs.map(pairRow) }] : []),
        ...(finalPairs.length ? [{ title: 'Final board summary', summaryOnly: true, headers: ['Board', 'Incomer', 'Outgoing circuits', 'Fault (kA)', 'Selectivity limit (kA)', 'Result'],
          rows: scope.boards.flatMap((b) => {
            const list = finalsByBoard.get(b.id) ?? [];
            if (!list.length) return [];
            const inc = list[0].upstream;
            const partial = list.filter((x) => x.shortCircuit !== 'total').length;
            const fails = list.filter((x) => x.status === 'bad').length;
            const detail = [partial ? `${partial} partial` : '', fails ? `${fails} fail` : ''].filter(Boolean).join(', ') || 'all total';
            const limits = [...new Set(list.map((x) => String(fig.fault(x.limitKA))))];
            return [[b.id, `${inc.id} (${inc.breakerRatingA} A)`, `${list.length} circuits (${detail})`, fig.fault(Math.max(...list.map((x) => x.faultKA))), limits.length === 1 ? fig.fault(list[0].limitKA) : limits.join(' / '), S(worst(list.map((x) => x.status)))]];
          }) }] : []),
        ...(mvSettings ? [mvSettings] : []),
        ...chains.map((c) => ({
          title: `MV grading checks — ${c.rmu.name} → ${Math.round(c.tx.kva).toLocaleString('en-US')} kVA ${c.tx.vector} → ${c.board.id}`,
          headers: ['Check', 'Device', 'At', 'Value', 'Limit', 'Result'],
          rows: c.checks.map((k): Cell[] => [k.label, k.device, k.at, k.value, k.limit, k.status === 'info' ? '—' : S(k.status)])
        })),
        ...(finalPairs.length ? [{ title: 'Selectivity — final circuits', appendix: true as const, headers: pairHeaders, rows: finalPairs.map(pairRow) }] : [])
      ],
      figures: chains.map((c) => mvGradingChart(p, c)).filter((ch) => ch.curves.length > 0)
        .map((ch) => ({ title: `MV grading curves — ${ch.title}`, svg: gradingChartSvg(ch) }))
    };
  }

  if (key === 'busbar') {
    const rs = (p.busRisers ?? []).filter((r) => !r.sourceBoardId || scope.all || scope.ids.has(r.sourceBoardId)).map((r) => sizeRiser(p, r));
    const st = (x: ReturnType<typeof sizeRiser>): Status => (!x.type || x.icwOk === false ? 'bad' : x.icwAssumed || x.vdTopPct > p.vdLimitPct / 2 ? 'warn' : 'ok');
    const statuses = rs.map(st);
    const totalFloors = rs.reduce((a, x) => a + x.floors.length, 0);
    const tapOffsAppendix = rs.length > 3 || totalFloors > 25;
    return {
      key, title: info.title, statuses,
      criteria: [['Rating', 'Ib ≤ In ≤ busway × ambient derating'], ['Short-circuit', 'Icw (1 s) ≥ source Ik″']],
      method: [
        'Diversified demand per floor (MD forms or IEC 61439-6); busway rating derated for ambient above 40 °C; floor-by-floor ΔV = √3 · I · L · (R cosφ + X sinφ).',
        'Busway data: ' + (p.busbarData ? 'project data.' : 'typical sandwich busway — confirm with manufacturer.')
      ],
      summary: [{ label: 'Risers checked', value: tally(statuses), status: statuses.length ? worst(statuses) : undefined },
        ...rs.map((x) => ({ label: x.riser.name, value: x.type ? `${x.type.ratingA} A ${MATERIAL_LABEL[x.riser.material].toLowerCase()}` : '—', status: st(x) }))],
      tables: [
        { title: 'Busbar risers', headers: ['Riser', 'From', 'Tap-offs', 'Diversity', 'Demand (kW)', 'Ib (A)', 'Breaker (A)', 'Busway', 'Icw / fault (kA)', 'Vd end (%)', 'Length (m)', 'Size · weight', 'Result'],
          rows: rs.map((x) => [x.riser.name, x.riser.sourceBoardId ?? '—', x.tapOffs, `${fig.ratio(x.diversity)} (${x.diversityRule === 'forms' ? 'MD' : x.diversityRule === 'iec' ? 'IEC' : 'typed'})`, fig.power(x.demandKw), fig.current(x.designA), fig.plain(x.feederBreakerA),
            x.type ? `${x.type.ratingA} A ${MATERIAL_LABEL[x.riser.material]} (${x.type.csaMm2} mm²)` : 'Above the data',
            x.type ? `${x.type.icwKa} / ${x.faultKa !== undefined ? `${fig.fault(x.faultKa)}${x.icwAssumed ? ' (assumed)' : ''}` : '—'}` : '—', fig.pct(x.vdTopPct), fig.size(x.lengthM),
            x.type ? `${x.type.widthMm} × ${x.type.heightMm} mm${x.weightKg !== undefined ? ` · ${fig.fixed(x.weightKg, 0)} kg` : ''}` : '—', S(st(x))]) },
        ...rs.map((x) => ({ title: `${x.riser.name} — tap-offs`, ...(tapOffsAppendix ? { appendix: true as const } : {}), headers: ['Floor', 'Board', 'Load (kW)', 'Current (A)', 'Tap-off (A)', 'Floors', 'Height (m)', 'Vd (%)'],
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
    const txStatus = (r: TxRow): Status => (r.adequate === false ? 'bad' : (r.outage && !r.outage.ok) || (r.standby && !r.standby.ok) || (r.fire && !r.fire.ok) ? 'warn' : r.checks && (r.checks.acbA === undefined || r.checks.icuOk === false || r.checks.busbarOk === false) ? 'warn' : 'ok');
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
    const sizeListKind = txGenSizeList(plan);
    const sizeListDesc = sizeListKind === 'dewa' ? 'standard size (500 / 1000 / 1500 kVA)' : txSizeListText(sizeListKind);
    return {
      key, title: info.title, statuses,
      method: [
        `Transformer per main board: demand${pfcTaken ? ' (after planned PFC)' : ''} × (1 + ${set.futureGrowthPct} % growth) ÷ ${set.transformerMaxLoadingPct} % design loading, next ${sizeListDesc}; typical IEC 60076-5 impedance (${mvNetworkText(p) ? 'behind grid source impedance' : 'infinite MV source'}).`,
        ...(tx.some((r) => r.outage) ? [`Coupler outage check: single transformer carries both boards up to ${plan.emergencyLoadingPct} %.`] : []),
        ...(tx.some((r) => r.fire) ? ['In a fire: the fire loads in full on top of the normal demand, against the transformer rating.'] : []),
        ...(par.length ? ['Parallel transformers (IEC 60076-8): load shared by kVA ÷ uk %; same vector group required, uk % within 10 %, ratings within 2 : 1.'] : []),
        ...(ex.length ? ['Existing installation and shared supply: recorded MD and other buildings\' allocations cover existing load; new load added on top within design loading.'] : []),
        ...(genNeeded ? [`Standby generator: running kVA and kW at ${set.generatorMaxLoadingPct} % loading (0.8 PF), checked for largest motor start dip ≤ ${MOTOR_START_DIP_LIMIT_PCT} % (X′d ${GENERATOR_XD_TRANSIENT_PCT} %).`] : [])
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
            r.checks ? `${fig.current(r.checks.flcA)} A · ${r.checks.acbA ? `${r.checks.acbA} A` : 'no listed breaker fits'}` : '—',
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
        ...(tx.some((r) => r.standby) ? [{ title: 'Standby transformer — one transformer out', headers: ['Main board', 'Standby transformer', 'Load (kVA)', 'Of its rating (%)', 'Result'],
          rows: tx.filter((r) => r.standby).map((r) => [r.board.id, `${r.standby!.id}, ${r.standby!.kva} kVA`, fig.power(r.standby!.demandKva), fig.loading(r.standby!.pct), S(r.standby!.ok ? 'ok' : 'warn')]) }] : []),
        ...(tx.some((r) => r.fire) ? [{ title: 'Supply in a fire', headers: ['Transformer', 'Fire loads (kW)', 'Load (kVA)', 'Of its rating (%)', 'Result'],
          rows: tx.filter((r) => r.fire).map((r) => [r.board.id, fig.power(r.fire!.fireKw), fig.power(r.fire!.kva), r.fire!.pct !== undefined ? fig.loading(r.fire!.pct) : '—', S(r.fire!.ok ? 'ok' : 'warn')]) }] : []),
        ...(mvSrcTable ? [mvSrcTable] : []),
        ...(mvChk.table ? [mvChk.table] : []),
        ...(genNeeded ? [
          { title: `Standby generator — loads${genScope}`, headers: ['Board / circuit', 'Share (%)', 'Demand (kW)', 'Reactive (kvar)'],
            rows: [...gen.picks.filter((x) => !x.within && x.pct > 0).map((x) => [x.board.id + (x.auto === 'emdb' ? ' (EMDB)' : x.auto === 'standby' ? ' (ATS)' : ''), x.pct, fig.power(x.kw), fig.power(x.kvar)]),
              ...gen.circuits.map((f) => [`${f.id} ${f.name} (essential circuit)`, 100, fig.power(runningKw(f)), '—'])] },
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
              ...(gen.installedKva ? [['Installed', `${gen.installedKva} kVA / ${fig.plain(gen.installedKva * 0.8)} kW${gen.installedOk === false ? ' — too small' : ''}`] as Cell[]] : [])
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
  const mainByBoard = new Map(mains.map((m) => [m.boardId, m]));
  const statuses: Status[] = rows.map((x) => (x.warn ? 'warn' : x.bankKvar === 0 || x.pfAfter >= x.pfTarget - 1e-6 || x.kind === 'load' ? 'ok' : 'warn'));
  const kvar = rows.reduce((s, x) => s + x.bankKvar, 0);
  const noted = rows.filter((x) => x.notes.length);
  return {
    key: 'pfc', title: studyInfo('pfc').title, statuses,
    criteria: [['Strategy', STRATEGY_LABEL[plan.strategy]], ['Target PF', String(r.pfTarget)], ['Steps', `${plan.stepKvar} kvar`], ['Breaker', '≥ 1.43 × In (IEC 60831)']],
    method: [
      `Qc = P × (tan φ1 − tan φ2) bottom-up on demand (existing capacitors included); board banks APFC rounded up, individual fixed rounded down.`,
      `Detuned (7 %, 189 Hz) when non-linear load ≥ 25 %${plan.detuning === 'auto' ? '' : ` (set to ${plan.detuning ? `${plan.detuning} %` : 'none'})`}; light-load check at ${plan.lightLoadPct} %.`
    ],
    summary: [
      { label: 'Target PF', value: String(r.pfTarget) },
      { label: 'Capacitors (new)', value: `${fig.plain(kvar, 1)} kvar in ${rows.filter((x) => x.bankKvar).length} banks` },
      ...mains.map((m) => ({ label: `${m.boardId} PF`, value: `${m.pfBefore.toFixed(2)} → ${m.pfAfter.toFixed(3)}`, status: (m.pfAfter >= r.pfTarget - 1e-6 ? 'ok' : 'warn') as Status })),
      ...mains.filter((m) => m.releasedKva > 0.5).map((m) => ({ label: `${m.boardId} capacity released`, value: `${fig.power(m.releasedKva)} kVA${m.loadingBeforePct !== undefined ? ` (transformer ${fig.loading(m.loadingBeforePct)} % → ${fig.loading(m.loadingAfterPct!)} %)` : ''}` }))
    ],
    tables: [
      { title: 'Capacitor banks', headers: ['Location', 'Demand (kW)', 'Reactive (kvar)', 'Existing (kvar)', 'Banks below (kvar)', 'PF now', 'Required (kvar)', 'Bank', 'Detuning · capacitor V', 'Breaker · cable', 'PF after', 'Released (kVA)', 'Tx loading (%)', 'Result'],
        rows: rows.map((x, k) => {
          const m = x.kind !== 'load' ? mainByBoard.get(x.boardId) : undefined;
          return [
            x.kind === 'load' ? `  ${x.label} (at the load)` : x.label, fig.power(x.demandKw), fig.power(x.demandKvar), x.existingKvar ? fig.plain(x.existingKvar, 1) : '—', x.downstreamKvar ? fig.plain(x.downstreamKvar, 1) : '—',
            fig.ratio(x.pfBefore), fig.power(x.requiredKvar),
            x.bankKvar ? (x.steps > 1 ? `${fig.plain(x.bankKvar, 1)} kvar (${x.steps} × ${x.stepKvar})` : `${fig.plain(x.bankKvar, 1)} kvar fixed`) : 'Not required',
            x.bankKvar ? `${x.detunedPct ? `${x.detunedPct} %` : 'None'} · ${x.capVoltageV} V` : '—',
            x.bankKvar ? `${x.breakerA ?? '—'} A · ${x.cable ?? '—'}` : '—',
            fig.pf3(x.pfAfter),
            m && m.releasedKva > 0.5 ? fig.power(m.releasedKva) : '—',
            m && m.loadingBeforePct !== undefined ? `${fig.loading(m.loadingBeforePct)} → ${fig.loading(m.loadingAfterPct!)}` : '—',
            S(statuses[k])
          ];
        }) },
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

/** True when a study section has at least one row or verification row to report. */
export const hasSectionContent = (s: Section): boolean =>
  s.tables.some((t) => t.rows.length > 0) || (s.verification?.rows.length ?? 0) > 0;

/** True when a study section has main-body tables (not appendix-only like Cable schedule). */
export const hasMainBodyContent = (s: Section): boolean =>
  s.tables.some((t) => !t.appendix && t.rows.length > 0) || (s.verification?.rows.length ?? 0) > 0;

export const cellHtml = (c: Cell, column = '') => {
  const cls = isNumericCell(c) ? 'n' : column;
  if (typeof c === 'object' && 's' in c) return `<td class="${c.s}${cls ? ` ${cls}` : ''}">${statusSpan(esc(c.v))}</td>`;
  return `<td${cls ? ` class="${cls}"` : ''}>${esc(c)}</td>`;
};
export const tableHtml = (t: Table) => {
  if (!t.rows.length) return '';
  const { headers, rows } = dropBlankColumns(t.headers, t.rows);
  const cls = headers.map((h, i) => columnClass(h, rows, i));
  return `${t.title ? `<h3>${esc(t.title)}</h3>` : ''}<table><thead><tr>${headers.map((h) => `<th>${esc(h)}</th>`).join('')}</tr></thead><tbody>${rows.map((r) => `<tr>${r.map((c, i) => cellHtml(c, cls[i])).join('')}</tr>`).join('')}</tbody></table>`;
};
export const kvHtml = (rows: [string, string][]) => `<table class="kv"><tbody>${rows.map(([k, v]) => `<tr><th>${esc(k)}</th><td>${esc(v)}</td></tr>`).join('')}</tbody></table>`;

/** Compact 1–3 line criteria, basis and non-redundant alert strip rendered directly under a study heading. */
export function sectionBasisHtml(s: Section): string {
  const strip = [...(s.inputs ?? []), ...(s.criteria ?? [])].map(([k, v]) => `<b>${esc(k)}:</b> ${esc(v)}`).join(' · ');
  const method = s.method.length ? `<p class="method-line">${s.method.map((m) => esc(m)).join(' ')}</p>` : '';
  const alerts = s.summary.filter((k) =>
    k.value && k.value !== '—' &&
    (k.status === 'bad' || k.status === 'warn' || /^Ze estimated/i.test(k.label)) &&
    !/^(Circuits|Boards|Pairs|Items|Breakers|Risers) checked$/i.test(k.label) &&
    !/\d+ pass · \d+ (?:check|warning) · \d+ fail/.test(k.value)
  );
  const alertHtml = alerts.map((a) => `<p class="alert-line">${a.status ? `<span class="${a.status}">${statusSpan(esc(LABEL[a.status]))}</span> — ` : ''}<b>${esc(a.label)}:</b> ${esc(a.value)}</p>`).join('');
  return `${strip ? `<p class="basis-line">${strip}</p>` : ''}${method}${alertHtml}`;
}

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
  // Appendix-only sections (such as Cable schedule) go straight to their appendix without a blank pointer section in the body.
  const bodySections = single ? active : active.filter(hasMainBodyContent);
  const doc = reportDoc(project, meta);
  const basisData = !single && opts.designBasis ? buildDesignBasis(project, active) : undefined;
  const basis = basisData ? designBasisSections(basisData) : [];
  const resultsData = !single && opts.results && opts.data ? buildResults(opts.data, scope) : undefined;
  const results = resultsData ? resultsSections(resultsData) : [];
  const equipment = !single && (opts.results || active.some((s) => s.key === 'dist' || s.key === 'sizing')) ? equipmentData(project, scope.ids) : [];
  const record = buildCalcRecord(project, { calculatedAt: opts.calculatedAt, current: opts.current, statuses: active.flatMap((s) => s.statuses), warningsAt: 'see the Results summary under Contents' });
  const appendices = single ? [] : planAppendices(project, active, sldKeys, equipment, basisData ?? (active.length ? buildDesignBasis(project, active) : undefined), record, !!basisData);
  const numbered = numberSections([...basis, ...bodySections, ...results].map((s) => ({ title: s.title })));
  const entries = [...numbered, ...appendices.map((a) => ({ number: `Appendix ${a.letter}`, title: a.title, level: 1, anchor: `app-${a.letter}` }))];
  const basisNo = numbered.slice(0, basis.length), secNo = numbered.slice(basis.length, basis.length + bodySections.length), resNo = numbered.slice(basis.length + bodySections.length);
  /** The appendices holding a section's detail tables or its SLD. */
  const appendixOf = (s: Section) => appendices.filter((a) => a.tables.some((t) => t.section === s) || a.slds.includes(s.key));
  return { single, doc, sections: bodySections, allActive: active, basisData, basis, resultsData, results, appendices, entries, basisNo, secNo, resNo, appendixOf, record };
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
 *   contents, compact design basis, lean study sections, compliance summary, then one
 *   titled appendix per study (with full per-circuit listings), equipment/SLD/refs and
 *   the calculation record. */
export function buildStudyReportHtml(project: Project, scope: Scope, sections: Section[], meta: ReportMeta, slds: Partial<Record<StudyReportKind, string>> = {}, opts: ReportOptions = {}): string {
  const rev = currentRevision(project);
  const sldKeys = sections.filter((s) => hasSectionContent(s) && slds[s.key]).map((s) => s.key);
  const plan = planReport(project, scope, sections, meta, sldKeys, opts);
  const { single, doc, sections: active, allActive, basis, results, appendices, entries, basisNo, secNo, resNo } = plan;
  const hasCableOrLf = allActive.some((s) => s.key === 'cable' || s.key === 'lf');
  const tbCss = sldKeys.length ? pageTitleBlock(project, { no: '', title: '', count: 1, index: 1 }, 'A3').css : '';
  const sharedCss = `
    .appendix { break-before: page; }
    .study, .basis { margin-top: 5mm; } .study:first-of-type, .basis:first-of-type { margin-top: 0; }
    .study h2, .basis h2 { margin-top: 5mm; }
    .study h3 + table, .appendix h3 + table { break-before: avoid; }
    .basis-line { font-size: ${PRINT.small}; color: ${PRINT.ink}; margin: 0 0 1.5mm; }
    .method-line { font-size: ${PRINT.small}; color: ${PRINT.ink2}; margin: 0 0 2mm; }
    .alert-line { font-size: ${PRINT.table}; margin: 0 0 1.5mm; }
    .chart { margin: 8px 0 12px; break-inside: avoid; } .chart figcaption { margin-top: 2px; }
    .kv { width: 70%; } .kv th { width: 32%; }
    .overall { margin: 0 0 2mm; font-size: 9.5pt; } .overall span { color: ${PRINT.ink2}; }
    .scope { color: ${PRINT.ink2}; margin: 0 0 2mm; font-size: ${PRINT.small}; }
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
  ${sectionBasisHtml(s)}
  ${s.tables.filter((t) => !t.appendix).map(tableHtml).join('')}
  ${s.verification ? tableHtml({ ...s.verification, title: `Verification — ${s.verification.title}` }) : ''}
  ${s.tables.filter((t) => t.appendix).map(tableHtml).join('')}
  <p class="note">Calculations cover the whole network; this report shows the part in scope. ${esc(CALC_DISCLAIMER)} Results must be checked by a qualified engineer before submission.${cableDataNotice(project) ? ` <b>${esc(cableDataNotice(project))}</b>` : ''}</p>
</section>` : `<section class="study" id="sec-1"><p class="note">No items in the selected scope for this study.</p></section>`;
    const sldHtml = hasContent && slds[s.key] ? sldPage(project, scope, s, slds[s.key]!, meta, rev, 1, 1) : '';
    return centreFigures(`<!doctype html><html><head><meta charset="utf-8"><title>${esc(project.name)} — ${esc(meta.title)}</title><style>${REPORT_CSS}${REPORT_DOC_CSS}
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
</body></html>`);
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
    ${active.map((s, i) => `<tr><td class="c">${secNo[i].number}</td><td>${esc(s.title)}</td>${s.statuses.length ? `<td class="${worst(s.statuses)}">${esc(tally(s.statuses))}</td>` : '<td>—</td>'}</tr>`).join('')}
  </tbody></table></div>` : '';
  const contents = tocHtml(entries, opts.pages).replace('<ol class="toc-list">', '<div class="toc-grid"><ol class="toc-list">').replace('</ol>', `</ol>${summaryCol}</div>`);
  const body = active.map((s, i) => {
    const apps = plan.appendixOf(s);
    const detailApps = apps.filter((a) => a.kind !== 'sld');
    const sldApp = apps.find((a) => a.kind === 'sld');
    // In a multi-study report, omit duplicate Major feeders from LV distribution when Cable sizing or Load flow is included.
    const mainTables = s.tables.filter((t) => !t.appendix && !(s.key === 'dist' && hasCableOrLf && t.title === 'Major feeders'));
    const refParts = [
      ...detailApps.map((a) => `full listing: Appendix ${a.letter}`),
      ...(sldApp ? [`single line diagram: Appendix ${sldApp.letter}`] : [])
    ];
    return `
<section class="study" id="${secNo[i].anchor}">
  <h2>${destMarker(secNo[i].anchor, `${secNo[i].number}. ${s.title}`)}${secNo[i].number}. ${esc(s.title)}</h2>${numberSubsections(`
  ${s.statuses.length ? `<p class="overall">Overall status: <span class="${worst(s.statuses)}">${statusSpan(esc(LABEL[worst(s.statuses)]))}</span> <span>(${esc(tally(s.statuses))})</span></p>` : ''}
  ${sectionBasisHtml(s)}
  ${mainTables.map(tableHtml).join('')}
  ${(s.figures ?? []).map((g) => `<div style="break-inside:avoid;color:#000"><h3>${esc(g.title)}</h3>${g.svg}</div>`).join('')}
  ${s.verification ? tableHtml({ ...s.verification, title: `Verification — ${s.verification.title}` }) : ''}
  ${refParts.length ? `<p class="caption">See ${esc(refParts.join('; '))}.</p>` : ''}`, secNo[i].number, tableNo)}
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
${a.slds.map((k, i) => sldPage(project, scope, allActive.find((s) => s.key === k)!, slds[k]!, meta, rev, i + 1, a.slds.length)).join('')}`;
    }
    if (a.kind === 'record' && a.record) {
      return `
<section class="appendix" id="app-${a.letter}">${head}${calcRecordHtml(a.record, '')}</section>`;
    }
    const inner = a.kind === 'refs'
      ? a.refs.map((r) => tableHtml({ title: r.title, headers: r.headers, rows: r.rows })).join('')
      : a.tables.map(({ table: t }) => (t.rows.length ? tableHtml(t) : '')).join('');
    return `
<section class="appendix" id="app-${a.letter}">${head}${numberSubsections(inner, a.letter, tableNo)}</section>`;
  }).join('');
  return centreFigures(`<!doctype html><html><head><meta charset="utf-8"><title>${esc(project.name)} — ${esc(meta.title)}</title><style>${REPORT_CSS}${REPORT_DOC_CSS}
    @page sld { size: A3 landscape; margin: 10mm; }
    ${sharedCss}
  </style></head><body>${cover}${contents}${basisHtml}${body}${resultsHtml}${appendixHtml}

</body></html>`);
}

