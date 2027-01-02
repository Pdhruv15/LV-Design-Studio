import type { BusTie, Project } from '../types';
import { settingsOf } from '../types';
import { chains, interlockGroups, isLocked, joinsTx, type InterlockGroup } from '../model/interlocks';
import { txName } from '../model/transformers';
import { faultWithUnits, impedanceToBoard, sourceAssumed, type Status } from './electrical';
import { parallelOperation } from './parallelTx';
import { transformerOutage } from './scenario';
import { boardDemandKva } from './sizing';
import { txGenPlanOf } from './txGen';

export interface PositionSource { tag: string; kva: number; demandKva: number; loadingPct: number; boards: string[] }
/** One position the interlock allows, worked out. */
export interface CouplerPosition {
  /** "Normal", "TX-1 out, BC-1 closed". */
  text: string;
  kind: 'normal' | 'outage' | 'parallel';
  sources: PositionSource[];
  coupler?: { id: string; ratingA: number; currentA?: number };
  /** The highest fault level of the group's busbars, and the busbar whose breakers it exceeds. */
  faultKa: number;
  faultBoard: string;
  short?: { boardId: string; icuKa: number; faultKa: number };
  status: Status;
  problems: string[];
}
export interface PositionGroup {
  interlock?: InterlockGroup;
  boards: string[];
  positions: CouplerPosition[];
  /** Positions that govern: the highest loading and the highest fault level. */
  worstLoading: CouplerPosition;
  worstFault: CouplerPosition;
}

/** The highest loading of a position's transformers, %. */
export const positionLoading = (x: CouplerPosition) => Math.max(0, ...x.sources.map((s) => s.loadingPct));

/** Every group of main boards joined by couplers, in each position the interlock allows: normal, and each transformer
 * out with a coupler or a standby transformer taking its load. Couplers without an interlock can also be closed with all
 * transformers in, so that position is checked too. */
export function couplerPositions(p: Project): PositionGroup[] {
  const ties = (p.ties ?? []).filter((t) => joinsTx(p, t));
  if (!ties.length) return [];
  const normalLimit = settingsOf(p).transformerMaxLoadingPct, outageLimit = txGenPlanOf(p).emergencyLoadingPct;
  const locks = interlockGroups(p), tag = (id: string) => txName(p, id) ?? id;
  const icuOf = (id: string) => {
    if (sourceAssumed(p, id)) return undefined;
    const all = [...p.feeders.filter((f) => f.boardId === id).map((f) => f.breakerIcuKa), p.boards.find((b) => b.id === id)?.incomerBreaker?.icuKa].filter((k): k is number => !!k);
    return all.length ? Math.min(...all) : undefined;
  };
  return chains(ties).map((g) => {
    const position = (q: Project, kind: CouplerPosition['kind'], text: string, o: { tie?: BusTie; failed?: string; from?: string; standby?: string } = {}): CouplerPosition => {
      const par = parallelOperation(q).filter((x) => x.boards.some((id) => g.boards.includes(id)));
      const shared = new Map(par.flatMap((x) => x.transformers.map((t) => [t.boardId, t] as const)));
      const sources = q.boards.filter((b) => g.boards.includes(b.id) && !b.upstreamId && b.sourceKva).map((b): PositionSource => {
        const demandKva = shared.get(b.id)?.shareKva ?? boardDemandKva(q, b.id);
        return { tag: o.standby && b.id === o.failed ? o.standby : tag(b.id), kva: b.sourceKva!, demandKva, loadingPct: (demandKva / b.sourceKva!) * 100, boards: o.from === b.id ? [b.id, o.failed!] : [b.id] };
      });
      const faults = g.boards.map((id) => ({ boardId: id, faultKa: faultWithUnits(q, id, impedanceToBoard(q, id)).ikKa, icuKa: icuOf(id) })).filter((f) => Number.isFinite(f.faultKa));
      const most = faults.reduce((a, f) => (f.faultKa > a.faultKa ? f : a), faults[0] ?? { boardId: g.boards[0], faultKa: NaN, icuKa: undefined });
      const under = faults.filter((f) => f.icuKa !== undefined && f.icuKa < f.faultKa - 1e-6).sort((a, b) => a.icuKa! - a.faultKa - (b.icuKa! - b.faultKa))[0];
      const run = kind === 'outage' && o.failed && o.tie ? transformerOutage({ ...p, ties: [o.tie] }, o.failed, false).outage.tie?.currentA : undefined;
      const inPar = par.flatMap((x) => x.couplers).filter((c) => c.currentA !== undefined).sort((a, b) => b.loadingPct! - a.loadingPct!)[0];
      const coupler = o.tie ? { id: o.tie.id, ratingA: o.tie.ratingA, currentA: run } : inPar ? { id: inPar.tie.id, ratingA: inPar.tie.ratingA, currentA: inPar.currentA } : undefined;
      const problems: string[] = [], limit = kind === 'outage' ? outageLimit : normalLimit;
      let status: Status = 'ok';
      const fail = (s: Status, t: string) => { problems.push(t); if (s === 'bad' || status === 'ok') status = s; };
      for (const s of sources) if (s.loadingPct > limit + 1e-6) fail(s.loadingPct > Math.max(100, limit) + 1e-6 && kind !== 'outage' ? 'bad' : 'warn', `${s.tag} is above ${limit} %`);
      if (coupler?.currentA !== undefined && coupler.currentA > coupler.ratingA + 1e-6) fail('bad', `${coupler.id} is above its ${coupler.ratingA} A rating`);
      if (under) fail('bad', `${under.boardId}: lowest breaking capacity ${under.icuKa} kA is below ${under.faultKa.toFixed(1)} kA`);
      for (const c of kind === 'outage' ? [] : par.flatMap((x) => x.conditions)) fail(c.status, c.text);
      return { text, kind, sources, ...(coupler ? { coupler } : {}), faultKa: most.faultKa, faultBoard: most.boardId, ...(under ? { short: { boardId: under.boardId, icuKa: under.icuKa!, faultKa: under.faultKa } } : {}), status, problems };
    };
    const positions = [position(p, 'normal', 'Normal')];
    for (const id of g.boards) {
      for (const s of p.standbyTxs ?? []) if (s.boards.includes(id)) positions.push(position(transformerOutage({ ...p, standbyTxs: [s] }, id).project, 'outage', `${tag(id)} out, ${s.id} closed`, { failed: id, standby: s.id }));
      for (const t of g.ties) if (t.a === id || t.b === id) {
        const from = t.a === id ? t.b : t.a;
        // Any other coupler of the failed board opens or stays open: its busbar has one supply.
        const others = p.ties!.map((x) => { if (x.id === t.id || (x.a !== id && x.b !== id)) return x; const { closed: _closed, ...open } = x; return open; });
        const q = transformerOutage({ ...p, ties: [t, ...others.filter((x) => x.id !== t.id)] }, id, false).project;
        positions.push(position(q, 'outage', `${tag(id)} out, ${t.id} closed`, { tie: t, failed: id, from }));
      }
    }
    const free = g.ties.filter((t) => !t.closed && !isLocked(p, t));
    if (free.length) {
      const shut = new Set(free.map((t) => t.id));
      positions.push(position({ ...p, ties: p.ties!.map((t) => (shut.has(t.id) ? { ...t, closed: true } : t)) }, 'parallel', `All transformers in, ${free.map((t) => t.id).join(' and ')} closed`));
    }
    const lock = locks.find((l) => l.ties.some((id) => g.ties.some((t) => t.id === id)));
    return {
      ...(lock ? { interlock: lock } : {}), boards: g.boards, positions,
      worstLoading: positions.reduce((a, x) => (positionLoading(x) > positionLoading(a) ? x : a)),
      worstFault: positions.reduce((a, x) => (x.faultKa > a.faultKa + 1e-9 ? x : a))
    };
  });
}
