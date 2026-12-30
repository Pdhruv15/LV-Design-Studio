import { boardTotals } from '../calc/summary';
import { rmuRecord, txRatio } from '../calc/hvSupply';
import { mvCableText, type MvRingSection } from '../calc/mvRing';
import { mvSwitchgearCheck, rmuChecks, mvSourceChecks } from '../calc/mvChecks';
import { mvGradingChains } from '../calc/mvGrading';
import { loopSummaries, type LoopSummary } from '../model/mvLoops';
import { mainBoards, txTags } from '../model/transformers';
import type { Board, Project } from '../types';
import { ringDropPct } from '../calc/mvRingDrop';

export interface ReportTx { id: string; tag: string; substation: string; rmu: string; kva: number; kw: number; kvar: number; kvaDemand: number; z?: number; vector: string; ratio: string }
export interface ReportSection { from: string; to: string; lengthM?: number; normalA?: number; worstA?: number; pct?: number; dropPct?: number; cable?: string; r?: number; x?: number; ratedA?: number }
export interface ReportLoop {
  summary: LoopSummary; name: string; txs: ReportTx[]; sections: ReportSection[];
  /** The point (RMU or `tx:` id) after which the ring is open. */
  openAfter?: number;
  labels: { name: string; txs: number }[];
  currentA?: number; maxPct?: number; maxDropPct?: number; status: 'Pass' | 'Review';
}

const txOf = (project: Project, tags: Map<string, string>, b: Board): ReportTx => {
  const t = boardTotals(project, b.id);
  return {
    id: b.id, tag: tags.get(b.id) ?? b.id, substation: b.substation ?? '', rmu: b.rmu ?? '', kva: b.sourceKva!, kw: t.demandKw, kvar: t.demandKvar,
    kvaDemand: Math.hypot(t.demandKw, t.demandKvar), z: b.sourceImpedancePct, vector: b.vectorGroup ?? 'Dyn11', ratio: txRatio(project, b)
  };
};

const max = (v: (number | undefined)[]) => { const n = v.filter((x): x is number => x !== undefined); return n.length ? Math.max(...n) : undefined; };

export function reportData(project: Project) {
  const tags = txTags(project);
  const txs = new Map(mainBoards(project).filter((b) => b.sourceKva).map((b) => [b.id, txOf(project, tags, b)]));
  const name = (end: string, feed: string) => (!end ? feed : end.startsWith('tx:') ? tags.get(end.slice(3)) ?? end.slice(3) : end);

  const loops: ReportLoop[] = loopSummaries(project).filter((s) => s.points.length).map((s) => {
    const loop = project.mvLoops?.find((l) => l.id === s.loopId);
    const own = s.transformers.map((id) => txs.get(id)).filter((t): t is ReportTx => !!t);
    const kw = own.reduce((a, t) => a + t.kw, 0), kvar = own.reduce((a, t) => a + t.kvar, 0);
    const radial = s.networkType === 'radial';
    const nop = !s.networkType && s.normallyOpen.length === 1 ? s.normallyOpen[0] : undefined;
    const open = nop && s.points.indexOf(nop.rmu) + (nop.way === 'R1' ? 0 : 1);
    const ring: MvRingSection[] = s.ring?.sections ?? [];
    // A closed ring is fed from both ends at once, and an open ring with no open point has no normal running.
    const drops = ring.length && (radial || open !== undefined) ? ringDropPct(ring, s.sourceKv, kw > 0 ? kw / Math.hypot(kw, kvar) : 1, open) : [];
    const sections = ring.map((r, i): ReportSection => ({
      from: name(r.from, s.feedLabel), to: name(r.to, s.feedLabel), lengthM: r.lengthM, normalA: r.currentA, worstA: r.worstA, pct: r.pct, dropPct: drops[i],
      cable: r.cable && mvCableText(r.cable), r: r.rOhmPerKm, x: r.xOhmPerKm, ratedA: r.ratedA ?? loop?.ratedA
    }));
    const labels = s.points.map((p) => {
      if (p.startsWith('tx:')) return { name: txs.get(p.slice(3))?.substation || tags.get(p.slice(3)) || p.slice(3), txs: 1 };
      const on = own.filter((t) => t.rmu === p);
      return { name: on[0]?.substation || p, txs: on.length };
    });
    return {
      summary: s, name: s.name, txs: own, sections, openAfter: open, labels,
      currentA: radial ? s.feederCurrentA : s.fullLoopCurrentA, maxPct: max(sections.map((x) => x.pct)) ?? s.loadingPct, maxDropPct: max(drops),
      status: s.checks.some((c) => c.status === 'bad' || c.status === 'warn') ? 'Review' : 'Pass'
    };
  });

  const onLoop = new Set(loops.flatMap((l) => l.txs.map((t) => t.id)));
  return {
    loops,
    txs: [...txs.values()],
    offLoop: [...txs.values()].filter((t) => !onLoop.has(t.id)),
    rmus: loops.flatMap((l) => l.summary.rmus.map((r) => ({ loop: l.name, name: r, record: rmuRecord(project, r), substation: l.txs.find((t) => t.rmu === r)?.substation ?? '' }))),
    rmuChecks: rmuChecks(project),
    switchboards: (project.gridSources ?? []).flatMap((g) => { const check = mvSwitchgearCheck(project, g); return check ? [{ grid: g, check }] : []; }),
    sourceChecks: mvSourceChecks(project),
    grading: mvGradingChains(project).filter((c) => c.checks.length > 0)
  };
}
