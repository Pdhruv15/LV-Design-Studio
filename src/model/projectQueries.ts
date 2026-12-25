import { buildDashboard } from '../calc/dashboard';
import { supplySourceLevel, type Status } from '../calc/electrical';
import type { CalcRun } from '../calc/runs';
import { motorTripText } from '../calc/quickFix';
import { boardRatedA, boardSummary, boardsInSupplyOrder, systemSummary } from '../calc/summary';
import { boardLocation } from './levels';
import { projectInputIssues } from './projectValidate';
import { supplyGiven, type Board, type BoardKind, type Project } from '../types';

export const r = (x: number | undefined, d = 2): number | undefined =>
  x === undefined || !Number.isFinite(x) ? undefined : Math.round(x * 10 ** d) / 10 ** d;

const keep = (s: string, status: string) =>
  status === 'all' || s === 'bad' || (status === 'warn' && s === 'warn');

export function cableText(f: Project['feeders'][number]): string {
  return `${(f.parallel ?? 1) > 1 ? `${f.parallel} × ` : ''}${f.cores}C × ${f.cableCsaMm2} mm², ${f.lengthM} m`;
}

export interface CircuitRow {
  id: string;
  panel: string;
  name: string;
  feeds: string | undefined;
  ibA: number | undefined;
  breakerA: number;
  cable: string;
  izA: number | undefined;
  loadingPct: number | undefined;
  vdPct: number | undefined;
  vdTotalPct: number | undefined;
  faultKA: number | undefined;
  icuKA: number;
  status: Status;
  issues?: string[];
}

export interface CircuitIssue {
  circuit: string;
  panel: string;
  status: string;
  issues: string[];
}

export interface SupplyDetail {
  supply?: Record<string, unknown>;
  supplyFaultLevel?: { kA: number | undefined; basis: 'calculated'; from: string | undefined };
  incomingCable?: {
    ibA: number | undefined;
    inA: number | undefined;
    izA: number | undefined;
    vdPct: number | undefined;
    vdUsedPct: number | undefined;
    vdTotalPct: number | undefined;
    faultAtSupplyKA: number | undefined;
    faultAtBoardKA: number | undefined;
    faultAssumed?: true;
    status: Status;
    issues?: string[];
  };
  supplyDiscrimination?: {
    circuit: string;
    breakerA: number;
    supplyDeviceA: number;
    ratio: number | undefined;
    status: Status;
    issues: string[];
  }[];
}

export interface ProjectSummaryRow {
  name: string;
  status: string;
  revision: string | undefined;
  settings: {
    voltageV: number;
    frequencyHz: number;
    ambientC: number;
    vdLimitPct: number;
  };
  panels: number;
  circuits: number;
  connectedKw: number | undefined;
  demandKw: number | undefined;
  demandKva: number | undefined;
  powerFactor: number | undefined;
  demandCurrentA: number | undefined;
  transformers: {
    panel: string;
    kva: number;
    demandKva: number | undefined;
    loadingPct: number | undefined;
    status: Status;
  }[];
  generators: { boardId: string; kva: number }[];
  studies: { study: string; pass: number; check: number; fail: number }[];
  todo: { fail: number; check: number };
}

export interface PanelRow {
  id: string;
  name: string;
  kind: BoardKind | undefined;
  fedFrom: string | undefined;
  location: string | undefined;
  circuits: number;
  demandKw: number | undefined;
  demandKva: number | undefined;
  currentA: number | undefined;
  ratedA: number | undefined;
  loadingPct: number | undefined;
  voltagePct: number | undefined;
  faultKA: number | undefined;
  faultAssumed?: true;
  allowedA?: number | undefined;
  allowedLoadingPct?: number | undefined;
}

export interface PanelDetail extends SupplyDetail {
  id: string;
  name: string;
  kind: BoardKind | undefined;
  fedFrom: string | undefined;
  location: string | undefined;
  ratedA: number | undefined;
  demandKw: number | undefined;
  demandKva: number | undefined;
  currentA: number | undefined;
  loadingPct: number | undefined;
  voltagePct: number | undefined;
  faultKA: number | undefined;
  faultAssumed?: true;
  allowedA?: number | undefined;
  allowedLoadingPct?: number | undefined;
  incomer: { id: string; breakerA: number; cable: string } | undefined;
  circuits: CircuitRow[];
}

export interface ChecksResult {
  studies: { study: string; pass: number; check: number; fail: number }[];
  inputIssues: number;
  fail: number;
  check: number;
  items: { status: Status; text: string; panel: string | undefined; circuit: string | undefined }[];
  more: number;
  circuits: CircuitIssue[];
}

export interface CircuitResults {
  circuits: CircuitRow[];
  more: number;
}

/** The values given from upstream for a first board on an LV supply, its incoming cable check and its upstream device
 * against its outgoing breakers; nothing for a board that has none of the given values. */
export function supplyOf(b: Board, run: CalcRun): SupplyDetail {
  if (!supplyGiven(b) && !b.supply?.kind) return {};
  const { kind, device, ratingA, faultKa, irSetting, fedBy, ref, xr, ratedKva, xdPct, xdTransientPct, sustainedMultiple, faultMultiple, faultKaMin, vdUsedPct, zeOhm, allowedA, incomer } = b.supply!;
  const given = { kind, fedBy: fedBy ?? 'source', ref, device, ratingA, irSetting, faultKa, xr, ratedKva, xdPct, xdTransientPct, sustainedMultiple, faultMultiple, faultKaMin, vdUsedPct, zeOhm, allowedA, incomer };
  const level = supplySourceLevel(run.project, b); // typed, calculated from the source rating, or assumed
  const cable = run.supplyIncomers?.find((x) => x.board.id === b.id);
  const pairs = run.supplySelectivity?.filter((x) => x.board.id === b.id);
  return {
    supply: Object.fromEntries(Object.entries(given).filter(([, v]) => v !== undefined)),
    ...(level.basis === 'calculated' && { supplyFaultLevel: { kA: r(level.ka, 2), basis: level.basis, from: level.text } }),
    ...(cable && { incomingCable: { ibA: r(cable.ibA, 1), inA: cable.inA, izA: r(cable.izA, 1), vdPct: r(cable.vdPct), vdUsedPct: r(cable.vdUsedPct), vdTotalPct: r(cable.vdTotalPct), faultAtSupplyKA: r(cable.faultSupplyKA, 2), faultAtBoardKA: r(cable.faultBoardKA, 1), ...(cable.faultAssumed && { faultAssumed: true as const }), status: cable.status, ...(cable.reasons.length && { issues: cable.reasons }) } }),
    ...(pairs?.length && { supplyDiscrimination: pairs.map((x) => ({ circuit: x.downstream.id, breakerA: x.downstream.breakerRatingA, supplyDeviceA: x.upstream.ratingA, ratio: r(x.ratio, 2), status: x.status, issues: x.reasons })) })
  };
}

export function circuitRow(x: CalcRun['results'][number]): CircuitRow {
  const f = x.feeder;
  const failed = [
    x.ampacityStatus === 'bad' && 'cable rating Iz < Ib',
    x.protectionStatus === 'bad' && 'not Ib ≤ In ≤ Iz',
    x.vdStatus !== 'ok' && `voltage drop ${r(x.vdTotalPct)} %`,
    x.limits?.status === 'bad' && x.limits.message,
    x.motorTrip && x.motorTrip.status !== 'ok' && motorTripText(x.motorTrip),
    x.icuStatus === 'bad' && `breaker Icu ${f.breakerIcuKa} kA < fault ${r(x.breakerFaultKA, 1)} kA`,
    x.faultAssumed && 'breaker Icu not verified: source fault level assumed',
    x.loadingPct > 85 && `loading ${r(x.loadingPct, 0)} %`
  ].filter((s): s is string => typeof s === 'string');
  return {
    id: f.id, panel: f.boardId, name: f.name, feeds: f.feedsBoardId,
    ibA: r((x.breakerIb ?? x.ib), 1), breakerA: f.breakerRatingA, cable: cableText(f), izA: r(x.ampacity, 1),
    loadingPct: r(x.loadingPct, 0), vdPct: r(x.vdPct), vdTotalPct: r(x.vdTotalPct),
    faultKA: r(x.breakerFaultKA, 1), icuKA: f.breakerIcuKa, status: x.status,
    ...(failed.length ? { issues: failed } : {})
  };
}

/** Each circuit that fails (or needs checking) in any study, with what failed: the detail behind the to-do list. */
export function circuitIssues(run: CalcRun, status: string): CircuitIssue[] {
  const by = new Map<string, CircuitIssue>();
  const add = (f: Project['feeders'][number], s: string, issue: string) => {
    if (!keep(s, status)) return;
    const e = by.get(f.id) ?? { circuit: f.id, panel: f.boardId, status: s, issues: [] };
    if (s === 'bad') e.status = 'bad';
    e.issues.push(issue);
    by.set(f.id, e);
  };
  for (const x of run.results) if (x.status !== 'ok') for (const i of circuitRow(x).issues ?? [`check (${x.status})`]) add(x.feeder, x.status, i);
  for (const x of run.earthing) {
    if (x.disconnection !== 'ok') add(x.feeder, x.disconnection, `earth fault: Zs ${r(x.zsOhm, 3)} Ω vs max ${r(x.maxZsOhm, 3)} Ω (${x.requiredS} s required)`);
    if (x.adiabatic !== 'ok') add(x.feeder, x.adiabatic, `CPC ${x.cpcMm2} mm² vs ${r(x.adiabaticMinMm2, 1)} mm² needed for the fault energy`);
  }
  for (const x of run.selectivity) if (x.status !== 'ok') add(x.downstream, x.status, `selectivity with ${x.upstream.id}: ${x.shortCircuit}${x.ratioOk ? '' : `, In ratio ${r(x.ratio, 2)} < 1.6`}`);
  return [...by.values()].sort((a, b) => (a.status === b.status ? 0 : a.status === 'bad' ? -1 : 1));
}

export function projectSummaryOf(p: Project, run: CalcRun): ProjectSummaryRow {
  const sys = systemSummary(p);
  const d = buildDashboard(p, run);
  return {
    name: p.name,
    status: d.info.status,
    revision: d.info.revision,
    settings: { voltageV: p.voltageV, frequencyHz: p.frequencyHz, ambientC: p.ambientC, vdLimitPct: p.vdLimitPct },
    panels: p.boards.length,
    circuits: p.feeders.length,
    connectedKw: r(sys.connectedKw, 1),
    demandKw: r(sys.demandKw, 1),
    demandKva: r(sys.demandKva, 1),
    powerFactor: r(sys.powerFactor),
    demandCurrentA: r(sys.currentA, 1),
    transformers: d.transformers.map((t) => ({ panel: t.boardId, kva: t.kva, demandKva: r(t.demandKva, 1), loadingPct: r(t.loadingPct, 1), status: t.status })),
    generators: d.generators,
    studies: d.studies.map((s) => ({ study: s.label, pass: s.pass, check: s.check, fail: s.fail })),
    todo: { fail: d.todo.filter((t) => t.status === 'bad').length, check: d.todo.filter((t) => t.status === 'warn').length }
  };
}

export function listPanelsOf(p: Project): PanelRow[] {
  return boardsInSupplyOrder(p).map((b) => {
    const s = boardSummary(p, b);
    return {
      id: b.id, name: b.name, kind: b.kind, fedFrom: b.upstreamId ?? (b.sourceKva ? `${b.sourceKva} kVA transformer` : undefined),
      location: boardLocation(p, b) || undefined, circuits: s.outgoing,
      demandKw: r(s.demandKw, 1), demandKva: r(s.demandKva, 1), currentA: r(s.currentA, 1), ratedA: boardRatedA(b),
      loadingPct: r(s.loadingPct, 1), voltagePct: r(s.voltagePct), faultKA: r(s.faultKA, 1), ...(s.faultAssumed && { faultAssumed: true as const }),
      ...(s.allowedA !== undefined && { allowedA: r(s.allowedA, 1), allowedLoadingPct: r(s.allowedLoadingPct!, 1) })
    };
  });
}

export function getPanelOf(p: Project, run: CalcRun, id: string): PanelDetail {
  const b = p.boards.find((x) => x.id === id) ?? p.boards.find((x) => x.id.toLowerCase() === id.toLowerCase());
  if (!b) throw new Error(`No panel "${id}". Panels: ${p.boards.map((x) => x.id).join(', ')}`);
  const s = boardSummary(p, b);
  return {
    id: b.id, name: b.name, kind: b.kind, fedFrom: b.upstreamId, location: boardLocation(p, b) || undefined,
    ratedA: boardRatedA(b), demandKw: r(s.demandKw, 1), demandKva: r(s.demandKva, 1), currentA: r(s.currentA, 1),
    loadingPct: r(s.loadingPct, 1), voltagePct: r(s.voltagePct), faultKA: r(s.faultKA, 1), ...(s.faultAssumed && { faultAssumed: true as const }),
    ...(s.allowedA !== undefined && { allowedA: r(s.allowedA, 1), allowedLoadingPct: r(s.allowedLoadingPct!, 1) }), ...supplyOf(b, run),
    incomer: s.incomer ? { id: s.incomer.id, breakerA: s.incomer.breakerRatingA, cable: cableText(s.incomer) } : undefined,
    circuits: run.results.filter((x) => x.feeder.boardId === b.id).map(circuitRow)
  };
}

export function runChecksOf(p: Project, run: CalcRun, status: string, max: number): ChecksResult {
  const d = buildDashboard(p, run);
  const items = d.todo.filter((t) => keep(t.status, status));
  return {
    studies: d.studies.map((s) => ({ study: s.label, pass: s.pass, check: s.check, fail: s.fail })),
    inputIssues: projectInputIssues(p).length,
    fail: d.todo.filter((t) => t.status === 'bad').length,
    check: d.todo.filter((t) => t.status === 'warn').length,
    items: items.slice(0, max).map((t) => ({ status: t.status, text: t.text, panel: t.go?.boardId, circuit: t.go?.feederId })),
    more: Math.max(0, items.length - max),
    circuits: circuitIssues(run, status).slice(0, max)
  };
}

export function circuitResultsOf(run: CalcRun, panel: string | undefined, status: string, max: number): CircuitResults {
  const panelLower = panel ? panel.toLowerCase() : undefined;
  const rows = run.results.filter((x) => (!panelLower || x.feeder.boardId.toLowerCase() === panelLower) && keep(x.status, status));
  return { circuits: rows.slice(0, max).map(circuitRow), more: Math.max(0, rows.length - max) };
}
