import type { Board, Feeder, LoadType, PlanPanel, PlanTransformer, Project, SpaceArea, SpacePlan } from '../types';
import { withGeneratorInStep } from './generatorSets';
import { assess, type LoadAssessment } from '../calc/loadAssessment';
import { isLaBoard, LA_LV, LA_MDB, loadTypeOfName } from '../calc/loadAssessmentMdb';
import { lvStage, type LvItem, type LvPanel, type LvStage, type LvSubstation } from '../calc/laPanels';
import { applyRecommendation, generatorForBoard, recommend } from '../calc/sizing';
import { rmuWays } from '../calc/hvSupply';
import { emptyPlan } from '../calc/spacePlan';
import { withAssessmentSettings } from '../calc/spacePlanLink';
import { prefixOf } from './emergency';
import { removeDanglingReferences } from './integrity';
import { nextRmus, withTransformer } from './transformers';
import { addStandby, standbyFor } from './standbyTx';

/** The LV panels of the load assessment (src/calc/laPanels.ts) on the SLD: per substation its RMU, a main board per
 * busbar section with its transformer, the LV panels and the essential board, the load lines as feeders, and the
 * standby transformer. The boards are tagged with their place in the assessment, so doing it again brings those up to
 * date and leaves everything else, your own feeders on them included. */

const round = (x: number) => Math.round(x * 100) / 100;
const clean = (s?: string) => s?.trim() || undefined;
const LOAD = 'la:p:';

interface LvLoad { tag: string; panel: string; name: string; kw: number; pf: number; demandFactor: number; loadType: LoadType; essential: boolean; life: boolean }

/** The feeders of the placed lines: one per line and part; a services line gives one per item, as its plant is fed apart. */
export function lvLoads(x: LvStage): LvLoad[] {
  const out: LvLoad[] = [];
  for (const l of x.lines) for (const p of l.parts) {
    const add = (panel: string | undefined, name: string, key: string, items: LvItem[], essential: boolean, life: boolean) => {
      const share = (i: LvItem) => (i.life ? (life ? 1 : 0) : life ? 0 : essential ? i.essentialShare : 1 - i.essentialShare) * p.shares[i.type];
      let kw = 0, kva = 0, demand = 0;
      for (const i of items) { const k = i.kw * share(i) * (life ? i.demandFactor : 1); kw += k; kva += k / i.pf; demand += life ? k : k * i.demandFactor; } // fire-only: at its full load
      if (!panel || !(round(kw) > 0)) return;
      out.push({ tag: `${LOAD}${l.id}:${p.index}:${life ? 'g' : essential ? 'e' : 'n'}${key}`, panel, name: `${name}${l.parts.length > 1 ? ` ${p.index + 1}` : ''}${essential && !life && items.some((i) => !i.life && i.essentialShare < 1) ? ' (essential)' : ''}`,
        kw: round(kw), pf: Math.round((kw / kva) * 1000) / 1000, demandFactor: Math.round((demand / kw) * 10000) / 10000, loadType: loadTypeOfName(name), essential, life });
    };
    const sets: [string, string, LvItem[]][] = l.kind === 'services' ? l.items.map((i) => [i.label === l.name ? l.name : `${l.name}: ${i.label}`, `:${i.id}`, [i]]) : [[l.name, '', l.items]];
    for (const [name, key, items] of sets) {
      add(p.normal, name, key, items, false, false);
      add(p.essential, name, key, items, true, false);
      add(p.essential, name, key, items, true, true);
    }
  }
  return out;
}

export interface LaBoardsResult {
  project: Project;
  created: string[]; updated: string[]; removed: string[];
  /** Boards the assessment no longer has that still carry something of yours. */
  left: string[];
  standbys: string[]; loads: number;
  openKva: number; // load that is not on a panel yet, so not on the SLD
  spacePlan: 'filled' | 'own'; // 'own': the space plan holds your own work and was left as it is
}

/** Diversity between units at the main board, undefined when there is none. */
const diversityOf = (a: LoadAssessment): number | undefined => (a.supply.coincidence > 0 && a.supply.coincidence < 1 ? a.supply.coincidence : undefined);

const subName = (s: LvSubstation) => (s.name ? `${s.ref} ${s.name}` : s.ref);

/** `only`: the panels to have on the SLD, by their reference in the assessment; absent: all. A panel in detailed design
 * is left exactly as it is. */
export function createLaBoards(project: Project, a: LoadAssessment, only?: ReadonlySet<string>): LaBoardsResult | undefined {
  const x = lvStage(a, assess(a));
  if (!x) return undefined;
  let p = project;
  const onSld = (id: string) => !only || only.has(id);
  const tagged = new Map(project.boards.filter((b) => b.generated?.startsWith(LA_LV)).map((b) => [b.generated!.slice(LA_LV.length), b]));
  const detailed = (id: string) => !!tagged.get(id)?.laDetailed;
  const panelsOn = x.panels.filter((q) => onSld(q.id));
  const mainsOf = (s: LvSubstation) => s.mains.filter((m) => !only || tagged.has(m.id) || m.panels.some((q) => onSld(q.id)));
  const taken = new Set([...p.boards.map((b) => b.id), ...p.feeders.map((f) => f.id)]);
  const unique = (base: string) => { let id = base; for (let n = 2; taken.has(id); n++) id = `${base}-${n}`; taken.add(id); return id; };
  const created: string[] = [], updated: string[] = [];
  const M = prefixOf(p, 'MDB'), E = prefixOf(p, 'ESMDB');
  // A board's reference with the project's own prefix for its type.
  const refOf = (id: string) => id.replace(/^MDB-/, `${M}-`).replace(/^ESMDB-/, `${E}-`);
  const put = (tag: string, id: string, fields: (b: Board | undefined) => Partial<Board>, spare?: Board): string => {
    const have = p.boards.find((b) => b.generated === tag) ?? spare;
    if (have) { p = { ...p, boards: p.boards.map((b) => (b.id === have.id ? { ...b, ...fields(b), generated: tag } : b)) }; updated.push(have.id); return have.id; }
    const made = unique(refOf(id));
    p = { ...p, boards: [...p.boards, { id: made, name: made, ...fields(undefined), generated: tag }] };
    created.push(made);
    return made;
  };

  // Main boards made by "Create MDB + feeders" are taken over as the first sections, so the load is there once.
  const spares = p.boards.filter((b) => b.generated === LA_MDB && !b.upstreamId);
  const boardOf = new Map<string, string>();
  const newMains = new Set<string>();
  for (const s of x.subs) {
    const mains = mainsOf(s);
    if (!mains.length) continue;
    const tags = mains.map((m) => `${LA_LV}${m.id}`);
    const need = s.mains.length + (s.standby ? 1 : 0), config = `RR${'T'.repeat(Math.max(1, need))}`, substation = subName(s);
    const own = clean(p.boards.find((b) => b.generated && tags.includes(b.generated) && clean(b.rmu))?.rmu);
    const rmu = own ?? nextRmus(p, 1)[0], record = (p.rmus ?? []).find((r) => r.name === rmu);
    p = { ...p, rmus: record
      ? p.rmus!.map((r) => (r === record ? { ...r, substation, ...(rmuWays(r.config ?? 'RRTT').tOff < need ? { config } : {}) } : r))
      : [...(p.rmus ?? []), { name: rmu, config, substation }] };
    mains.forEach((m, i) => {
      const spare = p.boards.some((b) => b.generated === tags[i]) ? undefined : spares.shift();
      const id = put(tags[i], m.id, (b) => {
        const { ratedCurrentA: _r, ...rest } = b ?? ({} as Board);
        const t = withTransformer(rest as Board, x.txKva, x.voltage);
        return {
          name: m.name, kind: 'MDB', upstreamId: undefined, substation, rmu, txRef: m.tx, sourceKva: t.sourceKva,
          sourceImpedancePct: b?.sourceKva === x.txKva ? b.sourceImpedancePct : t.sourceImpedancePct, ratedCurrentA: m.incomer ?? t.ratedCurrentA,
          aggregateFactor: diversityOf(a),
          // An earlier version kept the diversity as the panel's demand factor, on the connected load.
          ...(b?.generated === tags[i] && b.aggregateFactor === undefined && b.mdDemandFactor === a.supply.coincidence ? { mdDemandFactor: undefined } : {})
        };
      }, spare);
      if (created.includes(id) || spare) newMains.add(id);
      boardOf.set(m.id, id);
    });
    for (const q of mains.flatMap((m) => m.panels)) {
      if (!onSld(q.id)) continue;
      if (detailed(q.id)) { boardOf.set(q.id, tagged.get(q.id)!.id); continue; }
      const up = boardOf.get(s.mains[q.section].id)!;
      const id = put(`${LA_LV}${q.id}`, q.id, () => ({ name: q.name, kind: q.kind === 'essential' ? 'ESMDB' : 'SMDB', upstreamId: up, ...(q.incomer ? { ratedCurrentA: q.incomer } : {}) }));
      boardOf.set(q.id, id);
    }
  }
  const current = new Set(boardOf.values());

  // The load feeders are made afresh, each keeping its reference and the cable length typed on it.
  const before = new Map(p.feeders.filter((f) => f.fromRoom?.startsWith(LOAD)).map((f) => [f.fromRoom!, f]));
  const frozen = new Set(p.boards.filter((b) => b.laDetailed).map((b) => b.id));
  const mine = (f: Feeder) => (!!f.fromRoom?.startsWith(LOAD) || (!!f.fromRoom?.startsWith('la:') && p.boards.some((b) => b.id === f.boardId && isLaBoard(b)))) && !frozen.has(f.boardId);
  p = { ...p, feeders: p.feeders.filter((f) => !mine(f)) };
  const incomers: { feeder: string; panel: LvPanel }[] = [], loads: string[] = [];
  for (const q of panelsOn) {
    if (detailed(q.id)) continue;
    const id = boardOf.get(q.id)!, up = p.boards.find((b) => b.id === id)!.upstreamId!;
    const have = p.feeders.find((f) => f.feedsBoardId === id);
    const start = { boardId: up, cableCsaMm2: 6, parallel: undefined, breakerRatingA: q.incomer ?? 100 };
    if (have) { p = { ...p, feeders: p.feeders.map((f) => (f === have ? { ...f, ...start } : f)) }; incomers.push({ feeder: have.id, panel: q }); continue; }
    const fid = unique(`INC-${id}`);
    p = { ...p, feeders: [...p.feeders, { id: fid, name: `Incomer to ${id}`, feedsBoardId: id, loadKw: 0, demandFactor: 1, powerFactor: a.supply.pf > 0 && a.supply.pf <= 1 ? a.supply.pf : 0.9, lengthM: 40, cores: 4, breakerIcuKa: 36, device: 'MCCB', ...start }] };
    incomers.push({ feeder: fid, panel: q });
  }
  for (const l of lvLoads(x)) {
    if (!onSld(l.panel) || detailed(l.panel)) continue;
    const board = boardOf.get(l.panel)!, old = before.get(l.tag), motor = l.loadType === 'motor' || l.loadType === 'fire-pump';
    let n = 1;
    while (taken.has(`${board}-F${n}`) && !(old && old.id === `${board}-F${n}`)) n++;
    const fid = old && old.boardId === board && !p.feeders.some((f) => f.id === old.id) ? old.id : unique(`${board}-F${n}`);
    p = { ...p, feeders: [...p.feeders, {
      id: fid, boardId: board, name: l.name, loadKw: l.kw, demandFactor: l.demandFactor, powerFactor: l.pf, lengthM: old?.lengthM ?? 40, cableCsaMm2: 6, cores: 4,
      breakerRatingA: 32, breakerIcuKa: 25, loadType: l.loadType, essential: l.essential || undefined, ...(l.life ? { fireOnly: true } : {}), localIsolator: motor || undefined, fromRoom: l.tag
    }] };
    loads.push(fid);
  }

  // Boards the assessment no longer has: removed (leaves first) when nothing of yours is on them.
  const removed: string[] = [];
  const stale = () => p.boards.filter((b) => isLaBoard(b) && !current.has(b.id));
  for (let again = true; again;) {
    again = false;
    for (const b of stale()) {
      if (p.feeders.some((f) => f.boardId === b.id) || p.boards.some((c) => c.upstreamId === b.id)) continue;
      const rmu = clean(b.rmu);
      p = { ...p, boards: p.boards.filter((c) => c !== b), feeders: p.feeders.filter((f) => f.feedsBoardId !== b.id) };
      if (rmu && !p.boards.some((c) => clean(c.rmu) === rmu) && !(p.standbyTxs ?? []).some((s) => clean(s.rmu) === rmu && s.boards.some((id) => p.boards.some((c) => c.id === id)))) p = { ...p, rmus: (p.rmus ?? []).filter((r) => r.name !== rmu) };
      removed.push(b.id);
      again = true;
    }
  }
  if (removed.length) p = removeDanglingReferences(p);
  const left = stale().map((b) => b.id);

  // Standby transformers; without one, new sections side by side get a normally open coupler.
  const standbys: string[] = [];
  for (const s of x.subs) {
    const mains = mainsOf(s), ids = mains.map((m) => boardOf.get(m.id)!);
    if (!ids.length) continue;
    const old = (p.standbyTxs ?? []).find((t) => t.generated && t.boards.some((id) => ids.includes(id)));
    const user = !old && ids.some((id) => standbyFor(p, id));
    if (s.standby && !user) {
      const base = old ? { ...p, standbyTxs: p.standbyTxs!.filter((t) => t !== old) } : p;
      const made = addStandby(base, ids);
      if (!made.standby) continue;
      const others = new Set([...made.project.boards.map((b) => b.id), ...(base.standbyTxs ?? []).map((t) => t.id)]);
      let id = old?.id ?? s.standby.id;
      for (let n = 2; others.has(id); n++) id = `${s.standby.id}-${n}`;
      const kept = old && old.sourceKva === s.standby.kva ? { sourceImpedancePct: old.sourceImpedancePct, vectorGroup: old.vectorGroup, rmu: old.rmu } : {};
      const next = { ...made.standby, ...kept, id, ratingA: s.standby.ratingA ?? made.standby.ratingA, generated: 'la' as const };
      p = { ...made.project, standbyTxs: made.project.standbyTxs!.map((t) => (t === made.standby ? next : t)) };
      standbys.push(id);
    } else if (!s.standby) {
      if (old) { const { standbyTxs, ...rest } = p, more = standbyTxs!.filter((t) => t !== old); p = more.length ? { ...rest, standbyTxs: more } : rest; }
      if (user) continue;
      for (let i = 0; i + 1 < ids.length; i++) {
        const [l, r] = [ids[i], ids[i + 1]];
        if (!(old || newMains.has(l) || newMains.has(r)) || (p.ties ?? []).some((t) => (t.a === l && t.b === r) || (t.a === r && t.b === l))) continue;
        p = { ...p, ties: [...(p.ties ?? []), { id: `BC-${l}-${r}`, a: l, b: r, ratingA: Math.min(mains[i].incomer ?? 0, mains[i + 1].incomer ?? 0) }] };
      }
    }
  }

  // Sizes from the top down. The incomers keep the ratings of the table.
  for (const { feeder, panel } of incomers) {
    const f = p.feeders.find((y) => y.id === feeder)!, next = applyRecommendation(f, recommend(p, f, 'fix'));
    p = { ...p, feeders: p.feeders.map((y) => (y === f ? { ...next, breakerRatingA: panel.incomer ?? next.breakerRatingA } : y)) };
  }
  for (const id of loads) {
    const f = p.feeders.find((y) => y.id === id)!, next = applyRecommendation(f, recommend(p, f, 'optimise'));
    p = { ...p, feeders: p.feeders.map((y) => (y === f ? next : y)) };
  }
  // The essential boards get their generator through a changeover switch; one you chose stays unless it is too small.
  for (const q of panelsOn.filter((y) => y.kind === 'essential' && !detailed(y.id))) {
    const id = boardOf.get(q.id)!, kva = q.designKva > 0 ? generatorForBoard(p, id) : undefined;
    if (!kva) continue;
    p = { ...p, boards: withGeneratorInStep(p.boards.map((b) => (b.id !== id || (b.standby && b.standby.kva >= kva) ? b : { ...b, standby: { changeover: 'ATS' as const, ...b.standby, kva } })), id) };
  }

  const plan = laSpacePlan(p, a, x, boardOf);
  if (plan) p = { ...p, spacePlan: plan };
  return { project: p, created, updated, removed, left, standbys, loads: loads.length, openKva: x.openKva, spacePlan: plan ? 'filled' : 'own' };
}

/** The space plan with these transformers, panels and loads; undefined when it holds work of your own. */
function laSpacePlan(project: Project, a: LoadAssessment, x: LvStage, boardOf: Map<string, string>): SpacePlan | undefined {
  const plan = project.spacePlan ?? emptyPlan();
  if (plan.areas.some((r) => r.from !== 'la') || (!plan.transformers.every((t) => t.from === 'la')) || (!plan.transformers.length && plan.panels.length)) return undefined;
  const transformers: PlanTransformer[] = [], panels: PlanPanel[] = [], areas: SpaceArea[] = [];
  for (const s of x.subs) {
    const building = subName(s), mains = s.mains.filter((m) => boardOf.has(m.id));
    if (!mains.length) continue;
    const rmu = clean(project.boards.find((b) => b.id === boardOf.get(mains[0].id))?.rmu);
    for (const m of mains) {
      transformers.push({ id: m.tx, kva: x.txKva, rmu, substation: building, from: 'la' });
      panels.push({ id: boardOf.get(m.id)!, building, kind: 'MDB', transformer: m.tx });
      for (const q of m.panels) if (boardOf.has(q.id)) panels.push({ id: boardOf.get(q.id)!, building, kind: 'SMDB', location: q.name, parent: boardOf.get(m.id)! });
    }
    if (s.standby) transformers.push({ id: s.standby.id, kva: s.standby.kva, rmu, substation: building, standby: true, from: 'la' });
  }
  for (const l of lvLoads(x)) {
    if (!boardOf.has(l.panel)) continue;
    const q = x.panels.find((y) => y.id === l.panel)!;
    areas.push({ id: l.tag, building: subName(x.subs[q.ss]), name: l.name, use: 'services', kw: l.kw, demandFactor: l.life ? 0 : l.demandFactor, panel: boardOf.get(l.panel), from: 'la', ...(l.essential ? { genShare: 1 } : {}) });
  }
  const { kept: _k, ...rest } = plan;
  return { ...rest, areas, panels, transformers, settings: { ...withAssessmentSettings(plan.settings, a), transformerKva: x.txKva, maxTransformersPerRmu: Math.max(plan.settings.maxTransformersPerRmu, ...x.subs.map((s) => s.units)) } };
}

/** Whether the boards made from the LV panels still match the assessment, those in detailed design apart. A panel that is
 * not on the SLD does not count. Undefined when there are no boards. */
export function laBoardsStep(project: Project, a: LoadAssessment): { boards: string[]; inStep: boolean; boardsKw: number; assessmentKw: number } | undefined {
  const boards = project.boards.filter((b) => b.generated?.startsWith(LA_LV));
  if (!boards.length) return undefined;
  const x = lvStage(a, assess(a));
  const concept = new Set(boards.filter((b) => !b.laDetailed).map((b) => b.generated!.slice(LA_LV.length)));
  const ids = new Set(boards.filter((b) => !b.laDetailed).map((b) => b.id));
  const want = x ? lvLoads(x).filter((l) => concept.has(l.panel)) : [], have = project.feeders.filter((f) => f.fromRoom?.startsWith(LOAD) && ids.has(f.boardId));
  const kw = (xs: { kw: number; demandFactor: number; life: boolean }[]) => xs.filter((l) => !l.life).reduce((s, l) => s + l.kw * l.demandFactor, 0);
  const byTag = new Map(have.map((f) => [f.fromRoom!, f])), byBoard = new Map(boards.map((b) => [b.generated!, b]));
  const inStep = !!x && want.length === have.length
    && want.every((l) => { const f = byTag.get(l.tag); return !!f && Math.abs(f.loadKw - l.kw) < 0.01 && Math.abs(f.demandFactor - l.demandFactor) < 1e-3 && f.boardId === byBoard.get(`${LA_LV}${l.panel}`)?.id; })
    && boards.every((b) => x.mains.some((m) => b.generated === `${LA_LV}${m.id}`) || x.panels.some((q) => b.generated === `${LA_LV}${q.id}`))
    && x.mains.filter((m) => byBoard.has(`${LA_LV}${m.id}`)).every((m) => byBoard.get(`${LA_LV}${m.id}`)?.sourceKva === x.txKva && byBoard.get(`${LA_LV}${m.id}`)?.aggregateFactor === diversityOf(a))
    && x.panels.filter((q) => concept.has(q.id)).every((q) => byBoard.get(`${LA_LV}${q.id}`)?.upstreamId === byBoard.get(`${LA_LV}${q.main}`)?.id);
  return { boards: boards.filter((b) => !b.upstreamId).map((b) => b.id), inStep, boardsKw: kw(have.map((f) => ({ kw: f.loadKw, demandFactor: f.demandFactor, life: !!f.fireOnly }))), assessmentKw: kw(want) };
}
