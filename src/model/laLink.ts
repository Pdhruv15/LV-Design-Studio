import type { Board, Feeder, PointType, Project } from '../types';
import { assess, type LoadAssessment } from '../calc/loadAssessment';
import { LA_LV } from '../calc/loadAssessmentMdb';
import { kept, lvStage, type LvPanel, type LvStage } from '../calc/laPanels';
import { groupLetter, rowFigures, type LaGroup, type LaUnitType } from '../calc/loadGroups';
import { LA_DB } from '../calc/laTags';
import { ownMdKw } from '../calc/panelDemand';
import { applyRecommendation, recommend } from '../calc/sizing';
import { normalTotals } from '../calc/summary';
import { createLaBoards, lvLoads } from './laBoards';
import { prefixOf } from './emergency';
import { addCircuit, balancePhases, refreshBoard, updateCircuit } from './schedule';
import { copyTypical, typicalKey } from './typicalDbs';

/** The link between the LV panels of the load assessment and the SLD. A panel is not on the SLD, there as concept (its
 * loads follow the assessment) or in detailed design (its villas or flats are DBs; the assessment never changes it and
 * only shows the difference). So a load is on the SLD once. */

export type LaStage = 'none' | 'concept' | 'detailed' | 'gone';
export interface LaUnits { key: string; name: string; units: number }
export interface LaLinkRow {
  id: string; main: string; kind: 'main' | 'lv' | 'essential'; name: string;
  /** What is on it: "7 × 3-bedroom villas, Common services". */
  load: string;
  units: LaUnits[];
  stage: LaStage; board?: string; // its board on the SLD
  assessKw: number; sldKw?: number;
}
export interface LaMainRow extends LaLinkRow {
  tx: string; panels: LaLinkRow[];
  /** Loading of its transformer by what is on the SLD, with the future load, %; the limit of the assessment. */
  loadingPct?: number; limitPct: number;
}

const tagOf = (id: string) => `${LA_LV}${id}`;
const kw = (xs: { kw: number; demandFactor: number; life: boolean }[]) => xs.filter((l) => !l.life).reduce((s, l) => s + l.kw * l.demandFactor, 0);
const unitName = (g: LaGroup, t: LaUnitType) => (g.types.length > 1 ? `${g.name}, ${t.label}` : g.name);
const dbKey = (g: LaGroup, t: LaUnitType) => `${LA_DB}${g.id}:${t.id}`;
const groupOf = (a: LoadAssessment, line: string) => { const key = line.slice(0, line.lastIndexOf('@')); return a.groups?.find((g) => key === g.id || key.startsWith(`${g.id}:`)); };
const whole = (v: number) => String(Math.round(v * 10) / 10);

/** A group of villas or flats, each with a DB of its own; the Equipment group counts lifts and pumps, which stay loads. */
const hasDbs = (g: LaGroup | undefined): g is LaGroup => g?.kind === 'units' && g.from !== 'building';
/** The villas or flats whose normal load is on a panel, per unit type. */
function unitsOn(a: LoadAssessment, x: LvStage, panel: string): (LaUnits & { g: LaGroup; t: LaUnitType; tag: string })[] {
  const out: ReturnType<typeof unitsOn> = [];
  for (const l of x.lines) for (const part of l.parts) {
    const g = part.normal === panel ? groupOf(a, l.id) : undefined;
    if (hasDbs(g)) for (const t of g.types) {
      const item = l.items.find((i) => i.type === t.id && !i.life && i.essentialShare < 1);
      if (item) out.push({ key: dbKey(g, t), name: unitName(g, t), units: item.units * part.shares[t.id], g, t, tag: `la:p:${l.id}:${part.index}:n` });
    }
  }
  return out;
}

export const sldPanels = (p: Project): Set<string> => new Set(p.boards.filter((b) => b.generated?.startsWith(LA_LV) && b.upstreamId).map((b) => b.generated!.slice(LA_LV.length)));

/** Every main panel and LV panel, in the assessment and on the SLD side by side. Undefined while there are no panels. */
export function laLinkRows(project: Project, a: LoadAssessment): LaMainRow[] | undefined {
  const x = lvStage(a, assess(a));
  if (!x) return undefined;
  const loads = lvLoads(x), boardOf = new Map(project.boards.filter((b) => b.generated).map((b) => [b.generated!, b]));
  const mdOf = (b: Board) => ownMdKw(project, b) ?? normalTotals(project, b.id).demandKw;
  const row = (q: LvPanel): LaLinkRow => {
    const board = boardOf.get(tagOf(q.id)), units = unitsOn(a, x, q.id);
    const other = [...new Set(x.lines.filter((l) => l.parts.some((y) => (q.kind === 'essential' ? y.essential : !hasDbs(groupOf(a, l.id)) && y.normal) === q.id)).map((l) => l.name))];
    return {
      id: q.id, main: q.main, kind: q.kind, name: q.name, units: units.map(({ key, name, units: n }) => ({ key, name, units: n })),
      load: [...units.map((u) => (u.units >= 1.05 || u.t.qty > 1 ? `${whole(u.units)} × ${u.name}` : u.name)), ...other].join(', ') || '–',
      stage: !board ? 'none' : board.laDetailed ? 'detailed' : 'concept', board: board?.id,
      assessKw: kw(loads.filter((l) => l.panel === q.id)), ...(board ? { sldKw: mdOf(board) } : {})
    };
  };
  return x.mains.map((m) => {
    const board = boardOf.get(tagOf(m.id)), panels = m.panels.map(row);
    // A board of a panel the assessment no longer has.
    for (const b of project.boards) if (board && b.upstreamId === board.id && b.generated?.startsWith(LA_LV) && !x.panels.some((q) => tagOf(q.id) === b.generated)) {
      panels.push({ id: b.generated.slice(LA_LV.length), main: m.id, kind: 'lv', name: b.name, load: '–', units: [], stage: 'gone', board: b.id, assessKw: 0, sldKw: mdOf(b) });
    }
    const t = board && normalTotals(project, board.id);
    return {
      id: m.id, main: m.id, kind: 'main', name: m.name, tx: m.tx, load: '–', units: [], panels, stage: board ? 'concept' : 'none', board: board?.id, limitPct: x.loadingPct,
      assessKw: panels.reduce((s, q) => s + q.assessKw, 0),
      ...(board ? { sldKw: mdOf(board), loadingPct: (Math.hypot(t!.demandKw, t!.demandKvar) * (1 + (a.supply.sparePct || 0) / 100) * 100) / x.txKva } : {})
    };
  });
}

// ---- Typical DBs ----

export interface LaTypeSet { prefix: string; lengthM: number; circuits: boolean }
export interface LaTypeRow { key: string; name: string; prefix: string; lengthM: number; rows: number; kw: number; lead?: string; linked: number; own: string[] }

const typesOf = (a: LoadAssessment) => (a.groups ?? []).flatMap((g, i) => (hasDbs(g) ? g.types.map((t, k) => ({ g, t, code: `${groupLetter(i)}${g.types.length > 1 ? k + 1 : ''}` })) : []));
/** The loads of one unit that its DB carries: not what is on the essential board. */
const unitRows = (g: LaGroup, t: LaUnitType) => t.rows.flatMap((r) => {
  const f = rowFigures(r, g), k = f.kw * (1 - Math.min(100, Math.max(0, r.essentialPct ?? 0)) / 100);
  return f.df === 0 || !(k > 0) ? [] : [{ label: r.label.trim() || 'Load', kw: k, pf: f.pf, demandFactor: Math.round(f.uf * f.df * 10000) / 10000 }];
});

/** The unit types of the assessment with their DBs so far and the names proposed for new ones. */
export function laTypeRows(project: Project, a: LoadAssessment): LaTypeRow[] {
  const D = prefixOf(project, 'DB');
  return typesOf(a).map(({ g, t, code }) => {
    const key = dbKey(g, t), bs = project.boards.filter((b) => typicalKey(b) === key), lead = bs.find((b) => b.typical === 'lead'), rows = unitRows(g, t);
    return { key, name: unitName(g, t), prefix: lead?.id.replace(/\d+$/, '') || `${D}-${code}-`, lengthM: project.feeders.find((f) => f.feedsBoardId === lead?.id)?.lengthM ?? 40, rows: rows.length, kw: rows.reduce((s, r) => s + r.kw, 0),
      lead: lead?.id, linked: bs.filter((b) => b.typical === 'linked').length, own: bs.filter((b) => !b.typical).map((b) => b.id) };
  });
}

const POINT: [RegExp, PointType][] = [
  [/light/i, 'ltg'], [/water heat|geyser|boiler/i, 'wh'], [/cook|oven|hob/i, 'cooker'], [/exhaust/i, 'exfan'], [/a\/?c\b|air.?con|cooling|hvac|split/i, 'sac'], [/fcu|fan coil/i, 'fcu'], [/pump/i, 'pump'], [/socket|small power/i, 's13']
];
const pointOf = (label: string): PointType => POINT.find(([re]) => re.test(label))?.[1] ?? 'spare1';
/** A load above this goes on a three-phase circuit, kW. */
const SINGLE_PHASE_KW = 4.6;

/** One circuit per load of the load sheet, sized and balanced over the phases. */
function addUnitCircuits(p: Project, id: string, g: LaGroup, t: LaUnitType): Project {
  for (const r of unitRows(g, t)) {
    const c = addCircuit(p, id, r.kw > SINGLE_PHASE_KW ? 'RYB' : undefined);
    p = updateCircuit(c.project, c.id, { room: r.label, powerFactor: r.pf, demandFactor: r.demandFactor, loadItems: [{ name: r.label, pointType: pointOf(r.label), quantity: 1, unitWatts: Math.round(r.kw * 1000) }] });
  }
  return balancePhases(p, id);
}

/** The villas or flats of a concept panel as DBs of their type. Its other loads stay as they are, and the panel is in
 * detailed design from then on. */
function detailPanel(project: Project, a: LoadAssessment, x: LvStage, panel: string, sets: Record<string, LaTypeSet>): { project: Project; dbs: string[] } {
  const board = project.boards.find((b) => b.generated === tagOf(panel)), units = unitsOn(a, x, panel), dbs: string[] = [];
  if (!board || board.laDetailed || !units.length) return { project, dbs };
  const tags = new Set(units.map((u) => u.tag)), info = new Map(laTypeRows(project, a).map((t) => [t.key, t]));
  let p: Project = { ...project, boards: project.boards.map((b) => (b === board ? { ...b, laDetailed: true } : b)), feeders: project.feeders.filter((f) => !(f.boardId === board.id && f.fromRoom && tags.has(f.fromRoom))) };
  for (const { key, name, units: q, g, t } of units) {
    const set = sets[key] ?? { ...info.get(key)!, circuits: true }, n = Math.max(1, Math.round(q));
    const taken = new Set([...p.boards.map((b) => b.id), ...p.feeders.map((f) => f.id)]);
    const pad = Math.max(2, String(Math.round(t.qty || 0)).length), ids: string[] = [];
    for (let no = 1; ids.length < n; no++) { const id = `${set.prefix}${String(no).padStart(pad, '0')}`; if (!taken.has(id)) ids.push(id); }
    let lead = p.boards.find((b) => typicalKey(b) === key && b.typical === 'lead')?.id;
    const nameOf = (id: string) => `${name} ${id.slice(set.prefix.length)}`;
    const make = (id: string, typical: Board['typical']): Board => ({ id, name: nameOf(id), kind: 'DB', upstreamId: board.id, generated: key, typical });
    const fresh = !lead;
    p = { ...p, boards: [...p.boards, ...ids.map((id, i) => make(id, fresh && i === 0 ? 'lead' : 'linked'))] };
    // The incomers first: a circuit is sized with its board fed.
    const incomer = (id: string): Feeder => ({ id: taken.has(`INC-${id}`) ? `INC-${id}-DB` : `INC-${id}`, boardId: board.id, feedsBoardId: id, name: nameOf(id), loadKw: 0, demandFactor: 1, powerFactor: 0.9, lengthM: set.lengthM, cableCsaMm2: 10, cores: 4, breakerRatingA: 63, breakerIcuKa: 25, device: 'MCCB' });
    p = { ...p, feeders: [...p.feeders, incomer(ids[0])] };
    if (fresh) { lead = ids[0]; if (set.circuits) p = addUnitCircuits(p, lead, g, t); }
    else p = copyTypical(p, lead!, [ids[0]]);
    // The DBs of a type on one panel are alike, so one is sized and the others take its size.
    const first = p.feeders.find((f) => f.feedsBoardId === ids[0])!, sized = applyRecommendation(first, recommend(p, first, 'optimise'));
    p = { ...p, feeders: [...p.feeders.map((f) => (f === first ? sized : f)), ...ids.slice(1).map((id) => { const { id: fid, name: fname } = incomer(id); return { ...sized, id: fid, name: fname, feedsBoardId: id }; })],
      boards: p.boards.map((b) => (ids.includes(b.id) ? { ...b, ratedCurrentA: sized.breakerRatingA } : b)) };
    // The circuits again with the DB on its real cable: a larger one lets more fault current through. All DBs of the type
    // take the highest breaking capacity that one of them needs.
    if (fresh) p = refreshBoard(p, lead!);
    const probe = refreshBoard(p, ids[0]), icu = Math.max(0, ...probe.feeders.filter((f) => f.boardId === ids[0]).map((f) => f.breakerIcuKa));
    p = { ...p, feeders: p.feeders.map((f) => (f.boardId === lead && !f.feedsBoardId && f.breakerIcuKa < icu ? { ...f, breakerIcuKa: icu } : f)) };
    p = copyTypical(p, lead!, p.boards.filter((b) => b.typical === 'linked' && typicalKey(b) === key).map((b) => b.id));
    dbs.push(...ids);
  }
  return { project: p, dbs };
}

export interface LaAddResult { project: Project; panels: string[]; dbs: string[]; detailed: string[] }
/** Puts panels on the SLD, each as one load per group or as DBs; a concept panel that is there already can become DBs.
 * The panels and the places of the loads are written down first, so a later suggestion never moves a load that is on
 * the SLD to another panel. */
export function addLaPanels(project: Project, a: LoadAssessment, picks: Record<string, 'load' | 'dbs'>, sets: Record<string, LaTypeSet> = {}): LaAddResult | undefined {
  const x0 = lvStage(a, assess(a));
  if (!x0) return undefined;
  const next = kept(a, x0), x = lvStage(next, assess(next))!, had = sldPanels(project);
  const made = createLaBoards({ ...project, loadAssessment: next }, next, new Set([...had, ...Object.keys(picks)]));
  if (!made) return undefined;
  let p = made.project;
  const dbs: string[] = [], detailed: string[] = [];
  for (const [id, as] of Object.entries(picks)) if (as === 'dbs') { const r = detailPanel(p, next, x, id, sets); if (r.dbs.length) { p = r.project; dbs.push(...r.dbs); detailed.push(id); } }
  return { project: p, panels: Object.keys(picks).filter((id) => !had.has(id)), dbs, detailed };
}

/** The project with a changed assessment. The concept panels on the SLD follow it; those in detailed design and the
 * panels that are not on the SLD do not change. */
export function followAssessment(project: Project, a: LoadAssessment): Project {
  const on = sldPanels(project), plain = { ...project, loadAssessment: a };
  if (!on.size) return plain;
  const x = lvStage(a, assess(a));
  if (!x) return plain;
  const next = kept(a, x);
  // A panel moved to another section, substation or type has a new reference: its board goes with it.
  const old = new Set(project.loadAssessment?.lvStage?.panels?.map((q) => q.id)), now = next.lvStage!.panels!.map((q) => q.id);
  const gone = [...on].filter((id) => old.has(id) && !now.includes(id)), added = now.filter((id) => !old.has(id));
  let p: Project = { ...plain, loadAssessment: next };
  if (old.size && gone.length === 1 && added.length === 1) {
    p = { ...p, boards: p.boards.map((b) => (b.generated === tagOf(gone[0]) ? { ...b, generated: tagOf(added[0]) } : b)) };
    on.delete(gone[0]); on.add(added[0]);
  }
  return createLaBoards(p, next, on)?.project ?? p;
}

/** A DB of a unit type that stands on its own takes the typical DB again. */
export function linkAgain(project: Project, id: string): Project {
  const b = project.boards.find((x) => x.id === id), key = b && typicalKey(b), lead = project.boards.find((x) => key && typicalKey(x) === key && x.typical === 'lead');
  if (!lead || lead === b) return project;
  return copyTypical({ ...project, boards: project.boards.map((x) => (x === b ? { ...x, typical: 'linked' as const } : x)) }, lead.id, [id]);
}
