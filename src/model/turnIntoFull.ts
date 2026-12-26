import type { Board, Feeder, Project } from '../types';
import { faultPointResult } from '../calc/faultPoints';
import { scBoardFault, scNeedsSolver } from '../calc/scFromSld';
import { icuSteps } from '../calc/sizing';
import { isStudyProject, studyTabs, turnIntoFull } from './shortCircuitMode';
import { txTag } from './transformers';

// Turn into full project: what the dialog previews (what stays, what comes back, what is left to do) and the fault duty
// every breaker, isolator and busbar must meet, so the to-dos carry a figure. Pure: nothing here changes the project except
// `suggestBreakers`, which returns a new one.

/** Ribbon tabs a quick study hides, in ribbon order (the Documents tab stays, narrowed, as the Short circuit tab). */
const HIDDEN_TABS: { id: string; label: string }[] = [
  { id: 'schedule', label: 'Load schedule' }, { id: 'cad', label: 'Design CAD' }, { id: 'sheets', label: 'Sheets' }, { id: 'spec', label: 'Specification' },
  { id: 'stages', label: 'Stages' }, { id: 'reports', label: 'Documents' }, { id: 'cost', label: 'BOM / Cost' }, { id: 'standards', label: 'Standards' }
];
const COMES_BACK_FIELDS = ['ratings', 'devices', 'loads', 'location'];

export interface TurnIntoFullPreview {
  kept: string[];
  comesBack: { tabs: string[]; fields: string[] };
  todo: { outgoing: number; incomers: number; busbars: number; boardsWithoutLoads: number };
}

export type DutyKind = 'ACB' | 'MCCB' | 'Isolator';

export interface FaultDutyRow {
  /** "MDB-1 incomer", "C1 outgoing". */
  item: string;
  /** "TX-1 → MDB-1", "MDB-1 → SMDB-1", "end of C1". */
  where: string;
  kind: DutyKind;
  role: 'incomer' | 'outgoing';
  boardId: string;
  /** The circuit of an outgoing breaker. */
  feederId?: string;
  /** Must break, kA (a breaker; an isolator has none). */
  icuKa?: number;
  /** Must make, kA peak. */
  icmKa?: number;
  /** Must withstand for 1 s, kA (an isolator, or its conditional rating with the upstream breaker). */
  icwKa?: number;
  /** First-board incomer with other sources on its busbar (D4): the busbar's whole fault, kA; the duty above is the larger of the supply branch and the other branches. */
  busbarTotalKa?: number;
  /** The device has no rating entered yet (the to-do). */
  blank: boolean;
}

/** The maximum fault at a board's busbar: Ik″, ip and what feeds it (the sketch solver's drawings, with an in-line transformer, give no branches). */
const busbarFault = (p: Project, boardId: string): { ikKa: number; ipKa: number; fedBy?: { label: string; ka: number }[] } | undefined => {
  if (scNeedsSolver(p)) {
    const r = scBoardFault(p, boardId);
    return r && r.ikMaxKa > 0 && Number.isFinite(r.ikMaxKa) && Number.isFinite(r.ipKa) ? { ikKa: r.ikMaxKa, ipKa: r.ipKa } : undefined;
  }
  const r = faultPointResult(p, { id: 'duty', boardId });
  return !r.problem && Number.isFinite(r.ikKa) && r.ikKa > 0 && Number.isFinite(r.ipKa) ? r : undefined;
};

const boardOf = (p: Project, id: string): Board | undefined => p.boards.find((b) => b.id === id);
const hasSupplyDevice = (b: Board) => !b.upstreamId && !!b.supply?.device;
const incomerKind = (b: Board): DutyKind => {
  const d = b.incomerDevice;
  if (d === 'ACB') return 'ACB';
  if (d === 'MCCB') return 'MCCB';
  if (d === 'ISOL' || d === 'MCCB-NA') return 'Isolator';
  if (!b.upstreamId) return (b.sourceKva ?? 0) >= 500 ? 'ACB' : 'MCCB';
  return 'Isolator'; // a downstream board with no breaker incomer
};
const incomerBlank = (b: Board, kind: DutyKind): boolean => {
  const d = b.incomerBreaker;
  return kind === 'Isolator' ? d?.icwKa === undefined && d?.conditionalKa === undefined : d?.icuKa === undefined && d?.icmKa === undefined;
};
/** An outgoing breaker is blank until its making capacity is typed: a study never asks for breaker data, so Icu holds a placeholder. */
const outgoingBlank = (f: Feeder) => f.breakerIcmKa === undefined;

/** Boards in drawing order: each first board, then below it each cable and the board it feeds. */
function walk(p: Project): { board: Board; via?: Feeder }[] {
  const out: { board: Board; via?: Feeder }[] = [], seen = new Set<string>();
  const visit = (board: Board, via?: Feeder) => {
    if (seen.has(board.id)) return;
    seen.add(board.id);
    out.push({ board, via });
    for (const f of p.feeders) {
      const child = f.boardId === board.id && f.feedsBoardId ? boardOf(p, f.feedsBoardId) : undefined;
      if (child) visit(child, f);
    }
  };
  for (const b of p.boards) if (!b.upstreamId) visit(b);
  for (const b of p.boards) visit(b, p.feeders.find((f) => f.feedsBoardId === b.id));
  return out;
}

/** What each incomer and each board-feeding cable's breaker must meet: breakers Icu ≥ Ik″ and Icm ≥ ip; an isolator Icm ≥ ip and Icw 1 s ≥ Ik″
 * (never Icu). A breaker's duty is the fault on its load side busbar (an outgoing: the busbar it leaves). A first-board incomer with other
 * sources on its busbar carries the larger of its supply branch and the other branches (D4), not the busbar total. */
export function faultDutyRows(p: Project): FaultDutyRow[] {
  const rows: FaultDutyRow[] = [];
  for (const { board: b, via } of walk(p)) {
    const own = busbarFault(p, b.id);
    const kind = incomerKind(b);
    const first = !b.upstreamId;
    const row: FaultDutyRow = {
      item: `${b.id} incomer`, where: first ? `${txTag(p, b.id) ?? 'Source'} → ${b.id}` : `end of ${via?.id ?? b.upstreamId}`,
      kind, role: 'incomer', boardId: b.id, blank: !hasSupplyDevice(b) && incomerBlank(b, kind)
    };
    if (own) {
      let ik = own.ikKa, ip = own.ipKa;
      const fed = own.fedBy;
      if (first && fed && fed.length > 1) {
        const others = fed.slice(1).reduce((s, x) => s + x.ka, 0);
        const duty = Math.min(own.ikKa, Math.max(fed[0].ka, others));
        ip = own.ipKa * (duty / own.ikKa);
        ik = duty;
        row.busbarTotalKa = own.ikKa;
      }
      if (kind === 'Isolator') Object.assign(row, { icmKa: ip, icwKa: ik });
      else Object.assign(row, { icuKa: ik, icmKa: ip });
    }
    rows.push(row);
    for (const f of p.feeders) {
      if (f.boardId !== b.id || !f.feedsBoardId || !boardOf(p, f.feedsBoardId)) continue;
      const out: FaultDutyRow = {
        item: `${f.id} outgoing`, where: `${b.id} → ${f.feedsBoardId}`, kind: f.breakerType === 'ACB' ? 'ACB' : 'MCCB', role: 'outgoing',
        boardId: b.id, feederId: f.id, blank: outgoingBlank(f)
      };
      if (own) Object.assign(out, { icuKa: own.ikKa, icmKa: own.ipKa });
      rows.push(out);
    }
  }
  // Rows come in drawing order: the incomer of a board, then the cables that leave it (each followed by the board it feeds).
  return orderRows(rows, p);
}

function orderRows(rows: FaultDutyRow[], p: Project): FaultDutyRow[] {
  const incomer = new Map(rows.filter((r) => r.role === 'incomer').map((r) => [r.boardId, r]));
  const out = new Map<string, FaultDutyRow[]>();
  for (const r of rows) if (r.role === 'outgoing') out.set(r.boardId, [...(out.get(r.boardId) ?? []), r]);
  const result: FaultDutyRow[] = [], seen = new Set<string>();
  const visit = (id: string) => {
    if (seen.has(id)) return;
    seen.add(id);
    const i = incomer.get(id);
    if (i) result.push(i);
    for (const o of out.get(id) ?? []) {
      result.push(o);
      const to = p.feeders.find((f) => f.id === o.feederId)?.feedsBoardId;
      if (to) visit(to);
    }
  };
  for (const r of rows) if (r.role === 'incomer') visit(r.boardId);
  return result;
}

/** Ik″ at each board's own busbar, kA: what the busbar's Icw must be at least. */
export function busbarDuty(p: Project): { boardId: string; icwKa?: number; blank: boolean }[] {
  return p.boards.map((b) => ({ boardId: b.id, icwKa: busbarFault(p, b.id)?.ikKa, blank: b.busbarIcwKa === undefined }));
}

const list = (a: string[], max = 6) => (a.length > max ? `${a.slice(0, max).join(', ')} and ${a.length - max} more` : a.join(', '));

/** Boards with no load typed on any circuit of their own. */
export const boardsWithoutLoads = (p: Project): Board[] =>
  p.boards.filter((b) => !p.feeders.some((f) => f.boardId === b.id && !f.feedsBoardId && !f.generation && f.loadKw > 0));

export function turnIntoFullPreview(p: Project): TurnIntoFullPreview {
  const rows = faultDutyRows(p);
  const sources = [...(p.gridSources ?? []).map((g) => g.name || 'Source'), ...(p.rmus ?? []).map((r) => r.name), ...p.boards.filter((b) => b.sourceKva).map((b) => txTag(p, b.id) ?? b.id),
    ...(p.boards.some((b) => b.standby) ? ['generator'] : []), ...(p.feeders.some((f) => f.loadType === 'motor') ? ['motor group'] : [])];
  const cables = p.feeders.filter((f) => f.feedsBoardId).map((f) => f.id);
  const marks = (p.faultPoints ?? []).map((x) => x.id);
  const kept = [
    sources.length ? list(sources) : '', p.boards.length ? `${list(p.boards.map((b) => b.id))} and their voltages` : '',
    cables.length ? `${list(cables)}: type, size, length, runs` : '', marks.length ? `${marks.length > 1 ? `${marks[0]}–${marks[marks.length - 1]}` : marks[0]} and the fault report` : ''
  ].filter(Boolean);
  return {
    kept,
    comesBack: { tabs: HIDDEN_TABS.filter((t) => !studyTabs(p.purpose).includes(t.id) || t.id === 'reports').map((t) => t.label), fields: COMES_BACK_FIELDS },
    todo: {
      outgoing: rows.filter((r) => r.role === 'outgoing' && r.blank).length,
      incomers: rows.filter((r) => r.role === 'incomer' && r.blank).length,
      busbars: p.boards.filter((b) => b.busbarIcwKa === undefined).length,
      boardsWithoutLoads: boardsWithoutLoads(p).length
    }
  };
}

/** Making capacity Icm of a breaker of this Icu: the factor n of IEC 60947-2 Table 2 (1.5, 1.7, 2.0, 2.1, 2.2). */
export const icmOfIcu = (icuKa: number): number => icuKa * (icuKa <= 6 ? 1.5 : icuKa <= 10 ? 1.7 : icuKa <= 20 ? 2 : icuKa <= 50 ? 2.1 : 2.2);
const round1 = (v: number) => Math.round(v * 10) / 10;

/** The smallest database Icu step with Icu ≥ the duty and its making capacity ≥ ip. */
export function fittingBreaker(icuKa: number, icmKa: number): { icuKa: number; icmKa: number } | undefined {
  const step = icuSteps().find((s) => s >= icuKa - 1e-9 && icmOfIcu(s) >= icmKa - 1e-9);
  return step === undefined ? undefined : { icuKa: step, icmKa: round1(icmOfIcu(step)) };
}

/** Each blank breaker gets the smallest Icu ≥ Ik″ and Icm ≥ ip from the database, marked suggested. Typed values and isolators are not touched;
 * ratings in A stay blank. */
export function suggestBreakers(p: Project, rows: FaultDutyRow[] = faultDutyRows(p)): Project {
  const feeders = new Map<string, { icuKa: number; icmKa: number }>(), boards = new Map<string, { icuKa: number; icmKa: number }>();
  for (const r of rows) {
    if (!r.blank || r.kind === 'Isolator' || r.icuKa === undefined || r.icmKa === undefined) continue;
    const fit = fittingBreaker(r.icuKa, r.icmKa);
    if (!fit) continue;
    if (r.role === 'outgoing' && r.feederId) feeders.set(r.feederId, fit);
    else if (r.role === 'incomer') boards.set(r.boardId, fit);
  }
  if (!feeders.size && !boards.size) return p;
  return {
    ...p,
    feeders: p.feeders.map((f) => { const s = feeders.get(f.id); return s ? { ...f, breakerIcuKa: s.icuKa, breakerIcmKa: s.icmKa, breakerSuggested: true } : f; }),
    boards: p.boards.map((b) => { const s = boards.get(b.id); return s ? { ...b, incomerBreaker: { ...b.incomerBreaker, icuKa: s.icuKa, icmKa: s.icmKa, suggested: true } } : b; })
  };
}

/** The device as it stands: what a "still to choose" mark compares with, so typing a rating or an Icu ends it. */
const breakerState = (f: Feeder) => `${f.breakerRatingA}/${f.breakerIcuKa}`;
const incomerState = (b: Board) => `${b.incomerDevice ?? ''}/${b.ratedCurrentA ?? ''}`;

/** Marks each device the study left blank as still to be chosen. */
function markToChoose(p: Project): Project {
  const blank = faultDutyRows(p).filter((r) => r.blank);
  const feeders = new Set(blank.map((r) => (r.role === 'outgoing' ? r.feederId : undefined))), boards = new Set(blank.map((r) => (r.role === 'incomer' ? r.boardId : undefined)));
  return {
    ...p,
    feeders: p.feeders.map((f) => (feeders.has(f.id) ? { ...f, breakerToChoose: breakerState(f) } : f)),
    boards: p.boards.map((b) => (boards.has(b.id) ? { ...b, incomerToChoose: incomerState(b) } : b))
  };
}

/** The change the dialog applies, as one project: breakers suggested from the fault level when asked, the blank ones marked, then the purpose cleared. */
export const applyTurnIntoFull = (p: Project, suggest: boolean): Project => turnIntoFull(markToChoose(suggest ? suggestBreakers(p) : p));

export interface SwitchgearTodo {
  /** "C1 outgoing", "MDB-1 incomer". */
  item: string;
  boardId: string;
  feederId?: string;
  part: 'incomer' | 'outgoing';
  /** What the device must meet, 1 decimal: "MCCB · Icu ≥ 35.9 kA · Icm ≥ 86.6 kA", "Isolator · Icw ≥ 20.5 kA · Icm ≥ 35.5 kA". */
  needs: string;
  /** A suggested rating is in place but the user has not accepted it (edited it) yet. */
  suggested: boolean;
}

const kA = (v: number) => v.toFixed(1);

/** The devices of a full project still to be chosen: those a study left blank (marked by Turn into full project) and suggested ones not
 * yet accepted, each with the fault duty it must meet. An ordinary design is never nagged for an Icm it leaves blank, fault marks or not. */
export function switchgearTodos(p: Project): SwitchgearTodo[] {
  if (isStudyProject(p) || !p.faultPoints?.length) return [];
  const out: SwitchgearTodo[] = [];
  for (const r of faultDutyRows(p)) {
    if (r.icmKa === undefined || (r.icuKa === undefined && r.icwKa === undefined)) continue;
    const f = r.role === 'outgoing' ? p.feeders.find((x) => x.id === r.feederId) : undefined, b = boardOf(p, r.boardId);
    const suggested = r.role === 'outgoing' ? !!f?.breakerSuggested : !!b?.incomerBreaker?.suggested;
    const left = r.role === 'outgoing' ? !!f && f.breakerToChoose === breakerState(f) : !!b && b.incomerToChoose === incomerState(b);
    if (!(r.blank && left) && !suggested) continue;
    const duty = r.kind === 'Isolator' ? `Icw ≥ ${kA(r.icwKa ?? 0)} kA · Icm ≥ ${kA(r.icmKa)} kA` : `Icu ≥ ${kA(r.icuKa ?? 0)} kA · Icm ≥ ${kA(r.icmKa)} kA`;
    out.push({ item: r.item, boardId: r.boardId, feederId: r.feederId, part: r.role, needs: `${r.kind} · ${duty}`, suggested });
  }
  return out;
}
