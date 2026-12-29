import type { Project } from '../types';
import { buildingCount, buildingInfoOf } from './building';
import { buildingFigures, EQ_GROUP_ID, EQ_PREFIX, equipmentFromRooms, equipmentTypes, isOutdoor, laSpaces, rowArea, rowsFromRooms, setAreaMode, type LaCustomLoad, type LaFromBuilding, type LaRow, type LaSpace, type LoadAssessment } from './loadAssessment';
import { flatDemandOf, groupLetter, newGroup, rowKw, validPf, type LaGroup, type LaUnitType } from './loadGroups';

/** Building information against the load assessment: the figures and the space mix
 * Building gives now, beside the ones the assessment holds, and what differs. Nothing
 * here changes the assessment on its own; updateFromBuilding does, when asked. */

export interface LaLinkFigure {
  key: 'gfa' | 'floors' | 'parking';
  building?: number; // absent: Building information has no such figure
  assessment: number;
  differs: boolean;
  /** Building against the assessment, in % of the assessment's figure. */
  pct?: number;
}

/** A space of the area schedule on either side. */
export interface LaLinkSpace { id: string; label: string; buildingM2?: number; assessmentM2?: number; differs: boolean }

export interface LaLink {
  /** Every building of the project, with its GFA above ground and whether the assessment counts it. */
  buildings: { id: string; name: string; counted: boolean; gfaM2: number }[];
  /** The counted building with the most floors above ground. */
  tallest?: string;
  /** Building information has a figure or a room for the counted buildings. */
  hasBuilding: boolean;
  figures: LaLinkFigure[];
  spaces: LaLinkSpace[];
  /** The area schedule Building gives (m² per space, rooms and flats above ground). */
  buildingRows: LaRow[];
  buildingAreaM2: number;
  mixDiffers: boolean;
  /** Room equipment on either side; present only when Building has equipment or the assessment holds some
   * (custom loads `bi-eq-…`, or the Equipment group on group sheets, whose letter is `group`). `rooms` and
   * `buildings` count the ones with equipment in Building, identical buildings included. */
  equipment?: { buildingKw: number; assessmentKw: number; differs: boolean; rooms: number; buildings: number; group?: string };
  differs: boolean;
  /** Differs, and the user has not kept their own figures against this state of Building. */
  notice: boolean;
}

/** More than 10 % apart (and more than 1 m²) is a difference worth marking. */
const apart = (a: number, b: number) => Math.abs(a - b) > Math.max(1, 0.1 * Math.max(a, b));
const sameSpace = (a: LaSpace, b: LaSpace) => a.id === b.id || a.label.toLowerCase() === b.label.toLowerCase();

/** The state of Building information an assessment is compared with, as one string. */
function signature(f: { gfaM2?: number; floors?: number; parkingM2?: number }, rows: LaRow[], eq: LaCustomLoad[], types?: LaUnitType[]): string {
  const parts = [Math.round(f.gfaM2 ?? 0), f.floors ?? 0, Math.round(f.parkingM2 ?? 0), ...rows.map((r) => `${r.id}:${r.areaM2 ?? 0}`).sort()];
  if (eq.length) parts.push(...eq.map((c) => `${c.id}:${c.qty}:${c.kw}:${c.diversity}`).sort());
  if (types?.length) parts.push(fromRooms(types)); // group sheets: room by room
  return parts.join('|');
}

/** What the rooms give the Equipment group, as one string: building, quantity, and each room's name, kW and demand factor. */
const fromRooms = (types: LaUnitType[]): string =>
  JSON.stringify(types.map((t) => [t.id, t.label, t.qty, ...t.rows.map((r) => [r.id, r.label, r.kw, r.uf])]));
const equipmentGroup = (groups: LaGroup[] | undefined): LaGroup | undefined => groups?.find((g) => g.from === 'building');

/** The groups with the Equipment group brought up to the rooms: added at the end when it is missing, removed when no
 * room has equipment. Power factor, diversity factor, essential share and remarks stay the user's. */
function withEquipment(a: LoadAssessment, types: LaUnitType[]): LaGroup[] {
  const groups = a.groups ?? [], old = equipmentGroup(groups);
  if (!types.length) {
    const rest = groups.filter((g) => g !== old);
    return rest.length ? rest : [newGroup([])]; // never empty: without groups the area schedule would be the load again
  }
  const flatUf = flatDemandOf(groups);
  const base: LaGroup = old ?? { id: EQ_GROUP_ID, name: 'Equipment', kind: 'units', from: 'building', pf: validPf(a.supply.pf), uf: 1, df: 1, ...(flatUf !== undefined ? { flatUf } : {}), types: [] };
  const next: LaGroup = {
    ...base, types: types.map((t) => {
      const had = base.types.find((x) => x.id === t.id);
      const whole = had?.rows.find((r) => r.id.startsWith(EQ_PREFIX)); // one item for the building, from before the group sheets
      return { ...t, rows: t.rows.map((r) => {
        const { pf, df, essentialPct, remarks } = had?.rows.find((x) => x.id === r.id) ?? whole ?? {};
        return { ...r, ...(pf !== undefined ? { pf } : {}), ...(df !== undefined ? { df } : {}), ...(essentialPct !== undefined ? { essentialPct } : {}), ...(remarks !== undefined ? { remarks } : {}) };
      }) };
    })
  };
  return old ? groups.map((g) => (g === old ? next : g)) : [...groups, next];
}

export function laLink(project: Project, a: LoadAssessment, spaces: LaSpace[] = laSpaces()): LaLink {
  const info = buildingInfoOf(project);
  const ids = a.from?.buildingIds;
  const counted = (id: string) => !ids?.length || ids.includes(id);
  const each = info.buildings.map((b) => ({ b, f: buildingFigures(project, [b.id]) }));
  const top = each.filter((x) => counted(x.b.id) && x.f.floors).sort((x, y) => (y.f.floors ?? 0) - (x.f.floors ?? 0))[0];
  const f = buildingFigures(project, ids);
  const figure = (key: LaLinkFigure['key'], building: number | undefined, assessment: number): LaLinkFigure => ({
    key, building, assessment, differs: building !== undefined && Math.round(building) !== Math.round(assessment),
    pct: building !== undefined && assessment > 0 ? ((building - assessment) / assessment) * 100 : undefined
  });
  const figures = [figure('gfa', f.gfaM2, a.gfaM2), figure('floors', f.floors, a.floors), figure('parking', f.parkingM2, a.parkingM2)];
  const buildingRows = rowsFromRooms(project, spaces, ids);
  const used = new Set<LaRow>();
  const linkSpaces: LaLinkSpace[] = a.rows.map((r) => {
    const b = buildingRows.find((x) => !used.has(x) && sameSpace(x, r));
    if (b) used.add(b);
    const assessmentM2 = rowArea(a, r);
    return { id: r.id, label: r.label, buildingM2: b?.areaM2, assessmentM2, differs: b ? apart(b.areaM2 ?? 0, assessmentM2) : buildingRows.length > 0 && assessmentM2 > 1 && !isOutdoor(r) };
  });
  for (const b of buildingRows) if (!used.has(b)) linkSpaces.push({ id: b.id, label: b.label, buildingM2: b.areaM2, differs: (b.areaM2 ?? 0) > 1 });
  if (a.groups?.length) for (const x of linkSpaces) x.differs = false; // the load is on the group sheets: the area schedule is not used
  const mixDiffers = buildingRows.length > 0 && linkSpaces.some((x) => x.differs);
  const buildingEq = equipmentFromRooms(project, ids);
  const types = equipmentTypes(project, ids);
  const counts = { rooms: types.reduce((s, t) => s + t.rows.length, 0), buildings: types.reduce((s, t) => s + t.qty, 0) };
  const assessmentEq = a.custom.filter((c) => c.id.startsWith(EQ_PREFIX));
  let equipment: LaLink['equipment'];
  if (a.groups?.length) {
    const g = equipmentGroup(a.groups);
    const kwOf = (list: LaUnitType[]) => list.reduce((s, t) => s + t.qty * t.rows.reduce((v, r) => v + rowKw(r), 0), 0);
    if (types.length || g) equipment = { buildingKw: kwOf(types), assessmentKw: kwOf(g?.types ?? []), differs: fromRooms(types) !== fromRooms(g?.types ?? []), ...counts, ...(g ? { group: groupLetter(a.groups.indexOf(g)) } : {}) };
  } else if (buildingEq.length || assessmentEq.length) {
    const buildingKw = buildingEq.reduce((s, c) => s + c.qty * c.kw, 0);
    const assessmentKw = assessmentEq.reduce((s, c) => s + c.qty * c.kw, 0);
    const buildingDem = buildingEq.reduce((s, c) => s + c.qty * c.kw * c.diversity, 0);
    const assessmentDem = assessmentEq.reduce((s, c) => s + c.qty * c.kw * c.diversity, 0);
    equipment = { buildingKw, assessmentKw, differs: Math.abs(buildingKw - assessmentKw) > 0.05 || Math.abs(buildingDem - assessmentDem) > 0.05, ...counts };
  }
  const differs = figures.some((x) => x.differs) || mixDiffers || !!equipment?.differs;
  return {
    buildings: each.map(({ b, f: bf }) => ({ id: b.id, name: buildingCount(b) > 1 ? `${b.name} × ${buildingCount(b)}` : b.name, counted: counted(b.id), gfaM2: bf.gfaM2 ?? 0 })),
    tallest: top?.b.name, hasBuilding: figures.some((x) => x.building !== undefined) || buildingRows.length > 0 || buildingEq.length > 0,
    figures, spaces: linkSpaces, buildingRows, buildingAreaM2: buildingRows.reduce((s, r) => s + (r.areaM2 ?? 0), 0),
    mixDiffers, ...(equipment ? { equipment } : {}), differs, notice: differs && a.from?.kept !== signature(f, buildingRows, buildingEq, a.groups?.length ? types : undefined)
  };
}

const withFrom = (a: LoadAssessment, from: LaFromBuilding): LoadAssessment => {
  const clean: LaFromBuilding = { ...(from.buildingIds?.length ? { buildingIds: from.buildingIds } : {}), ...(from.kept ? { kept: from.kept } : {}) };
  const { from: _old, ...rest } = a;
  return Object.keys(clean).length ? { ...rest, from: clean } : rest;
};

/** The assessment with Building's figures and/or its area schedule taken over. A space the
 * assessment already has keeps its W/m² and Dwelling tick; the services, diversities and
 * supply settings are untouched. On group sheets the area schedule is not used: only the
 * figures and, with `equipment`, the Equipment group are taken. */
export function updateFromBuilding(project: Project, a: LoadAssessment, take: { figures: boolean; schedule: boolean; equipment?: boolean }, spaces: LaSpace[] = laSpaces()): LoadAssessment {
  const ids = a.from?.buildingIds;
  let next = a;
  if (take.figures) {
    const f = buildingFigures(project, ids);
    if (f.gfaM2 || f.floors) next = { ...next, gfaM2: f.gfaM2 ?? next.gfaM2, floors: f.floors ?? next.floors, parkingM2: f.parkingM2 ?? 0 };
  }
  if (take.equipment && a.groups?.length) next = { ...next, groups: withEquipment(a, equipmentTypes(project, ids)) };
  if (take.schedule && !a.groups?.length) {
    const rows = rowsFromRooms(project, spaces, ids);
    if (rows.length) next = { ...setAreaMode(next, 'm2'), rows: rows.map((r) => { const own = a.rows.find((x) => sameSpace(x, r)); return own ? { ...own, pct: undefined, areaM2: r.areaM2 } : r; }) };
    const eq = equipmentFromRooms(project, ids);
    const hadEq = a.custom.some((c) => c.id.startsWith(EQ_PREFIX));
    if (eq.length || hadEq) {
      const gen = new Map(a.custom.filter((c) => c.id.startsWith(EQ_PREFIX)).map((c) => [c.id, c.onGenerator]));
      const kept = next.custom.filter((c) => !c.id.startsWith(EQ_PREFIX));
      next = { ...next, custom: [...kept, ...eq.map((c) => ({ ...c, onGenerator: gen.get(c.id) ?? c.onGenerator }))] };
    }
  }
  return withFrom(next, { buildingIds: ids });
}

/** Keeps the assessment's own figures: the notice stays away until Building information changes again. */
export function keepFigures(project: Project, a: LoadAssessment, spaces: LaSpace[] = laSpaces()): LoadAssessment {
  const ids = a.from?.buildingIds;
  return withFrom(a, { buildingIds: ids, kept: signature(buildingFigures(project, ids), rowsFromRooms(project, spaces, ids), equipmentFromRooms(project, ids), a.groups?.length ? equipmentTypes(project, ids) : undefined) });
}

/** Sets which buildings the assessment counts (every building: no list kept). */
export function countBuildings(project: Project, a: LoadAssessment, ids: string[]): LoadAssessment {
  const all = buildingInfoOf(project).buildings.map((b) => b.id);
  const picked = all.filter((id) => ids.includes(id));
  return withFrom(a, { buildingIds: picked.length === all.length ? undefined : picked });
}
