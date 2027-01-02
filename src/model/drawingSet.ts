import type { Board, Feeder, Project } from '../types';
import { interlockOfTie } from './interlocks';
import { boardsInSupplyOrder, boardSummary, boardTotals } from '../calc/summary';
import { earthingLayout } from './earthingPlan';
import { earthingDrawing, type EarthingSheet } from '../diagram/earthingDrawing';
import { mvSheetKey } from '../diagram/mvArrangement';
import { supplyMode } from '../diagram/supplyPoint';
import { cableFedFloors, riserSheetKey } from '../diagram/riserSheet';
import { arrangeSheet, riserBoardOf, busRowsBoardOf, symbolsElsewhere, wayTo, type DrawnProject } from '../diagram/separateBoards';
import { oneWayDbs } from '../diagram/panelBox';
import { dbGroupKey, groupEqualDbs } from '../diagram/dbGroups';
import { failingFeeders } from '../calc/failing';
import { partMains, partProject, supplyTree, type SldPart } from '../diagram/mvShow';
import { cableTypeOf } from './cableTypes';
import { txTags } from './transformers';
import { boardEarth } from './boardEarth';
import { sizeRiser } from '../calc/busbar';
import { subtree } from '../calc/pfc';
import { connectedPhaseKw, panelSummary } from '../calc/panelDemand';
import { SHEET_MM } from '../docs/sldSheet';
import { boardsWithoutLevel } from './levels';
import { circuitCategory } from '../calc/loadSchedule';
import { planOfLevel } from './cadPlans';
import { sketchOf } from './cadSketch';
import { layerStylesOf } from './cadLayerStyle';
import { ltScaleOf } from './cadLayerState';
import { refsOf } from './cadRefs';
import { plotOf } from './plotSetup';
import { planScale } from './cadUnits';
import type { SheetMarkup } from './sheetMarkup';
import type { SheetItems } from './sheetChanges';
import { earthSheetTitles } from './earthRiser';
import { dbRiserTitles } from './dbRiser';
import { pushLibrary } from '../database/librarySync';
import { standbysOn } from './standbyTx';
import { missingSchedules, sharedSchedules } from './scheduleSet';
import { substationSchedule } from '../docs/substationSchedule';
import { boardsByTypical, equalBoards, phasesOfWays, typicalLevels, typicalSheets } from './typicalBoards';

/** The SLD as a set of sheets. Each sheet shows the panels ticked for it
 * (DBs as a box with their circuit count and kW — their final circuits are
 * on the load schedule), or one DB's own circuit diagram. Feeders to a panel
 * on another sheet end in "to X — sheet N". The size is chosen from what's
 * drawn: the smallest of A4…A1 that keeps the text readable. */

export type SheetSize = 'A4' | 'A3' | 'A3 portrait' | 'A2' | 'A1';
export interface DrawingSheet {
  id: string;
  number: string; // e.g. E-SLD-002
  title: string; // e.g. SLD — MDB-1
  kind: 'system' | 'board' | 'riser' | 'earthing' | 'earthRiser' | 'earthFloor' | 'plan' | 'legend' | 'schedule'; // board = one DB's circuit diagram; schedule = the load schedule of one main, sub-main, motor control or emergency board on a sheet of its own (src/docs/panelSchedule.ts); legend = the set's legend, abbreviations and general notes on a sheet of their own (numbered before the SLDs); riser = a building's riser diagram; earthing = earthing schematic; earthRiser = a building's earthing riser diagram; earthFloor = DB earthing of one floor (or typical floors); plan = a level's lighting, power, ELV or containment layout (src/docs/planLayout.ts)
  view?: 'mv' | 'substation'; // schedule sheets: 'substation' = the transformers and main boards of the project (src/docs/substationSchedule.ts), no board of its own; system sheets: the MV overview (One sheet per substation) — the ring, substations, RMUs and transformers, each main board as its name with the sheet it is drawn on, and the RMU and transformer schedules; it holds no panels
  buildingId?: string; // riser, earth riser, floor earthing and plan sheets
  levelId?: string; // plan sheets
  plan?: PlanType; // plan sheets
  part?: number; // earth riser: sheet of the riser (0 = bottom); floor earthing: floor group (0 = lowest); plan: part of a level split over sheets (0 = top left)
  riserStyle?: 'feeders' | 'byLevel'; // riser sheets: feeders = one breaker and cable per board from its panel's busbar; byLevel = boards counted per level, typical floors on one row, over several sheets (blank = busbar trunking / cable chain)
  boards: string[];
  schedule?: boolean; // board sheets: the DB's load schedule printed under its circuit diagram
  size: 'auto' | SheetSize;
  // Title block of this sheet (blank = the project's, managed in the drawing register)
  status?: string; // e.g. FOR APPROVAL, IFC, AS-BUILT
  rev?: string; // blank = the project's current revision
  date?: string;
  drawnBy?: string;
  checkedBy?: string;
  approvedBy?: string;
  scale?: string; // default NTS
  remarks?: string; // register only
  history?: SheetRev[]; // this sheet's issued revisions, oldest first
  // This sheet only (blank = the set's / project's):
  cableLabels?: 'auto' | 'ref' | 'full';
  arrangement?: 'joined' | 'separate'; // system sheets: boards joined by their feeders, or each drawn on its own with a feed reference (blank = automatic, src/diagram/separateBoards.ts)
  issuedArrangement?: 'joined' | 'separate'; // system sheets on automatic: as drawn when last issued. 'separate' is kept from then on (blank = joined: issued before separate boards)
  issuedOneWay?: boolean; // system sheets: issued with one-way DBs drawn as their symbol (blank on an issued sheet = issued in full: `layoutChanged`)
  issuedBusRows?: boolean; // system sheets: issued when a busbar too wide for the paper was drawn in rows (blank on an issued sheet = issued as one busbar: `layoutChanged`)
  issuedIncomersOff?: boolean; // system and legend sheets: issued with the incomer details switched off (blank on an issued sheet = on)
  issuedRiserUp?: boolean; // system sheets: issued with busbar risers drawn going up from the panel (blank on an issued sheet = issued with the riser along the foot: `layoutChanged`)
  tags?: import('../diagram/annotations').ResultLayers; // values printed (a "view": e.g. fault levels sheet)
  notes?: string[]; // notes on this sheet only
  clouds?: SheetCloud[]; // revision clouds around panels
  issuedHash?: string; // what was drawn when last issued (to flag changes since)
  issuedHashV?: number; // fingerprint version of issuedHash (blank = 1, before calculated values were included)
  issuedItems?: SheetItems; // system sheets: each panel and circuit as drawn when last issued (for Cloud the changes)
  arrows?: SheetArrow[]; // callouts with a leader arrow, on this sheet only
  markups?: SheetMarkup[]; // free markups drawn on the sheet (clouds, notes, callouts …), in paper mm
  viewports?: import('./planViewports').PlanViewport[]; // plan sheets: the layout's viewports (blank = one worked out from the level, src/docs/planLayout.ts)
  tables?: import('./sheetTables').PlacedTable[]; // plan sheets: legend and notes tables placed on the layout (src/model/sheetTables.ts)
  plot?: import('./plotSetup').PlotSetup; // page setup: pen table, lineweights, plot stamp (blank = the set's default; paper and scale are size and scale)
  furniture?: SheetFurniture; // what prints around the drawing, this sheet only (blank = the set's)
}
/** Sheet furniture: what prints around the drawing. The set's values apply to every sheet and a sheet can override any;
 * a blank value is today's output (src/docs/sldSheet.ts, src/docs/sheetDxf.ts). */
export interface SheetFurniture {
  zones?: 'off' | 'large' | 'all'; // zone references in the margin (ISO 5457): none, on A2 and A1 only, on every paper
  centring?: boolean; // centring marks on the four edges
  textMm?: 2.5 | 3.5; // the legend's and the legend column's text height
  notesPlace?: 'block' | 'column'; // NOTES above the title block (as always) or in the legend column
  notesWidthMm?: number; // width of the NOTES box above the title block (blank: the title block's)
  minTextMm?: number; // the smallest height the drawing's 9 px text may print at before the sheet is crowded: 1.8 (as always), 2.5, 3.5
  revRows?: 6 | 8; // revision table lines, blank ones included (blank: the issues, up to 4, in the title block's rows)
  legendPlace?: 'column' | 'strip'; // the legend in the right column (as always) or in a strip along the foot of the drawing area
  legendCols?: 1 | 2; // legend columns in the right column (blank: two on A2 and A1 when one would be taller than half the drawing area)
  riserFurniture?: 'drawing' | 'column'; // the riser and earthing drawings' legend and notes: inside the drawing (as always) or in the sheet's legend column; their schedules stay in the drawing
}
export const REV_ROWS = [6, 8] as const;
export const FURNITURE_TEXT_MM = [2.5, 3.5] as const;
export const MIN_TEXT_MM = [1.8, 2.5, 3.5] as const;
/** A callout: text with a leader arrow pointing at a panel or a circuit. */
export interface SheetArrow { target: string; text: string; dir: 'ne' | 'nw' | 'se' | 'sw'; len?: number } // target: board id, or "f:" + feeder id
/** A revision cloud around panels, or around circuits (feeder ids), on one sheet, with its revision triangle. */
export interface SheetCloud { boards: string[]; feeders?: string[]; rev: string }
/** One issued revision of a sheet (printed in its title block revision table). */
export interface SheetRev { rev: string; date: string; description: string; issueId?: string }
/** One issue of drawings (a transmittal): which sheets, at which revision, why. */
export interface DrawingIssue {
  id: string; // T-001
  date: string;
  purpose: string; // e.g. FOR APPROVAL
  description: string;
  to?: string; // recipient, e.g. DEWA
  sheets: { id: string; number: string; title: string; rev: string }[];
}
export interface DrawingSet {
  prefix: string; // E-SLD-
  sheets: DrawingSheet[];
  register?: boolean; // a drawing register as the first page
  /** Result values printed on the sheets (else SHEET_LAYERS). */
  tags?: import('../diagram/annotations').ResultLayers;
  /** Numbers typed by hand: renumbering fills blanks only. */
  manualNumbers?: boolean;
  start?: number; // first number (default 1)
  digits?: number; // zero padding (default 3)
  suffix?: string; // after the number, e.g. "-EL"
  /** DB riser by level: floor keys where a new sheet starts, per building. */
  riserBreaks?: Record<string, string[]>;
  riserPrefix?: string; // riser diagram sheets have their own sequence (default E-RSR-)
  earthPrefix?: string; // earthing schematic sheets (default E-ERT-)
  dbPrefix?: string; // board sheets (Design ▸ Board ▸ Export sheets), one per board (default E-DB-)
  schedulePrefix?: string; // load schedule sheets of the panels (default E-SCH-)
  status?: string; // default status of every sheet
  issues?: DrawingIssue[]; // transmittals, oldest first
  furniture?: SheetFurniture; // what prints around the drawing on every sheet (a sheet can override any value)
}

/** A sheet's furniture: the set's values, then the sheet's own. */
export const furnitureOf = (set: DrawingSet, s?: Pick<DrawingSheet, 'furniture'>): SheetFurniture => ({ ...(set.furniture ?? {}), ...(s?.furniture ?? {}) });
/** The smallest drawing scale (mm per px) a sheet accepts: its smallest text height over the SLD's 9 px tag text. */
export const minMmPerPx = (f: SheetFurniture) => +((f.minTextMm ?? MIN_TEXT_MM[0]) / 9).toFixed(4);

export const SHEET_STATUSES = ['FOR CONCEPT REVIEW', 'FOR SCHEMATIC REVIEW', 'FOR APPROVAL', 'FOR AUTHORITY SUBMISSION', 'FOR TENDER', 'FOR CONSTRUCTION', 'AS-BUILT', 'PRELIMINARY'];

/** The papers offered on a sheet, with what each is called. */
export const PAPERS: { size: SheetSize; label: string }[] = [{ size: 'A4', label: 'A4 landscape' }, { size: 'A3', label: 'A3 landscape' }, { size: 'A3 portrait', label: 'A3 portrait' }, { size: 'A2', label: 'A2 landscape' }, { size: 'A1', label: 'A1 landscape' }];
export const setOf = (p: Project): DrawingSet => p.drawingSet ?? { prefix: 'E-SLD-', sheets: [], register: true };
export const RISER_PREFIX = 'E-RSR-';
export const EARTH_PREFIX = 'E-ERT-';
export const DB_PREFIX = 'E-DB-';
export const SCHEDULE_PREFIX = 'E-SCH-';
export type PlanType = 'lighting' | 'power' | 'elv' | 'containment';
/** Plan sheets count in their own sequence per layout: E-LTG-001, E-PWR-001, E-ELV-001, E-CNT-001 … */
export const PLAN_PREFIX: Record<PlanType, string> = { lighting: 'E-LTG-', power: 'E-PWR-', elv: 'E-ELV-', containment: 'E-CNT-' };
export const sheetNumber = (set: DrawingSet, i: number, prefix = set.prefix) => `${prefix}${String((set.start ?? 1) + i).padStart(set.digits ?? 3, '0')}${set.suffix ?? ''}`;
/** Numbers in order (prefix, start, digits, suffix); riser sheets count in
 * their own sequence (E-RSR-001 …). With manual numbers only blanks are filled. */
export const renumber = (set: DrawingSet, force = false): DrawingSet => {
  let sld = 0, rsr = 0, ert = 0, sch = 0;
  const plans: Record<PlanType, number> = { lighting: 0, power: 0, elv: 0, containment: 0 };
  return {
    ...set,
    sheets: set.sheets.map((s) => {
      const n = s.kind === 'legend' ? sheetNumber(set, -1) : s.kind === 'schedule' ? sheetNumber(set, sch++, set.schedulePrefix ?? SCHEDULE_PREFIX) : s.kind === 'plan' ? sheetNumber(set, plans[s.plan ?? 'lighting']++, PLAN_PREFIX[s.plan ?? 'lighting']) : s.kind === 'riser' ? sheetNumber(set, rsr++, set.riserPrefix ?? RISER_PREFIX) : s.kind === 'earthing' || s.kind === 'earthRiser' || s.kind === 'earthFloor' ? sheetNumber(set, ert++, set.earthPrefix ?? EARTH_PREFIX) : sheetNumber(set, sld++);
      return { ...s, number: set.manualNumbers && !force && s.number ? s.number : n };
    })
  };
};
/** The MV overview sheet (One sheet per substation): it draws the MV side, and holds no panels of its own. */
export const isMvView = (s: Pick<DrawingSheet, 'kind' | 'view'>) => s.kind === 'system' && s.view === 'mv';
/** The substation load schedule: every transformer and main board on one sheet. */
export const isSubstationSheet = (s: Pick<DrawingSheet, 'kind' | 'view'>) => s.kind === 'schedule' && s.view === 'substation';
/** A sheet that has something to draw. */
export const drawable = (s: DrawingSheet) => (s.kind === 'earthing' || s.kind === 'legend' || isMvView(s) || isSubstationSheet(s) ? true : s.kind === 'plan' ? !!(s.plan && s.buildingId && s.levelId) : s.kind === 'riser' || s.kind === 'earthRiser' || s.kind === 'earthFloor' ? !!s.buildingId : s.boards.length > 0);
/** A new sheet starts PRELIMINARY unless the set has a status of its own (sheets without one follow the set). */
export const startStatus = (set: DrawingSet) => (set.status ? undefined : 'PRELIMINARY');
/** Board sheets for the given DBs (one each, in their order), with or without the load schedule under the diagram; a DB
 * that has one already keeps it (with the schedule turned on when asked). */
export function addBoardSheets(set: DrawingSet, boardIds: string[], schedule = false): { set: DrawingSet; ids: string[] } {
  const ids: string[] = [];
  let sheets = set.sheets;
  boardIds.forEach((boardId, i) => {
    const have = sheets.find((x) => x.kind === 'board' && x.boards[0] === boardId);
    if (have) { ids.push(have.id); if (schedule && !have.schedule) sheets = sheets.map((x) => (x.id === have.id ? { ...x, schedule: true } : x)); return; }
    const id = `sh-${Date.now().toString(36)}${i}`;
    ids.push(id);
    sheets = [...sheets, { id, number: '', title: `${boardId} — circuit diagram${schedule ? ' and load schedule' : ''}`, kind: 'board', boards: [boardId], ...(schedule ? { schedule: true } : {}), size: 'auto', status: startStatus(set) }];
  });
  return { ids, set: renumber({ ...set, sheets }) };
}
/** Load schedule sheets for the given panels (one each, in their order), after the SLD and board sheets; a panel that has
 * one keeps it. */
export function addScheduleSheets(set: DrawingSet, boardIds: string[]): { set: DrawingSet; ids: string[]; added: number } {
  const have = new Map(set.sheets.filter((x) => x.kind === 'schedule').map((x) => [x.boards[0], x.id]));
  const stamp = Date.now().toString(36), ids: string[] = [], fresh: DrawingSheet[] = [];
  boardIds.forEach((boardId, i) => {
    const old = have.get(boardId);
    if (old) { ids.push(old); return; }
    const id = `sh-${stamp}l${i}`;
    ids.push(id);
    have.set(boardId, id);
    fresh.push({ id, number: '', title: `Load schedule — ${boardId}`, kind: 'schedule', boards: [boardId], size: 'auto', status: startStatus(set) });
  });
  if (!fresh.length) return { set, ids, added: 0 };
  let at = 0;
  set.sheets.forEach((x, i) => { if (x.kind === 'schedule' || x.kind === 'system' || x.kind === 'board' || x.kind === 'legend') at = i + 1; });
  return { ids, added: fresh.length, set: renumber({ ...set, sheets: [...set.sheets.slice(0, at), ...fresh, ...set.sheets.slice(at)] }) };
}
/** Adds what the set has no load schedule for: the substation schedule (the first of the schedules), a sheet for each kind
 * of main, sub-main and emergency board that no sheet has the schedule of, and one for each kind of DB. Equal boards share
 * a sheet, which names them (src/model/scheduleSet.ts). Sheets already in the set stay as they are. */
export function addMissingSchedules(project: Project, set: DrawingSet): { set: DrawingSet; added: number } {
  const need = missingSchedules(project, set), count = set.sheets.length;
  let next = addScheduleSheets(set, need.panels).set;
  if (need.dbs.length) {
    // With the SLD and circuit diagram sheets, not after the drawings that follow them.
    const had = new Set(next.sheets.map((x) => x.id)), all = addBoardSheets(next, need.dbs, true).set.sheets;
    const kept = all.filter((x) => had.has(x.id)), at = kept.reduce((a, x, i) => (x.kind === 'system' || x.kind === 'board' || x.kind === 'legend' ? i + 1 : a), 0);
    next = renumber({ ...next, sheets: [...kept.slice(0, at), ...all.filter((x) => !had.has(x.id)), ...kept.slice(at)] });
  }
  if (need.substation) {
    const sheet: DrawingSheet = { id: `sh-${Date.now().toString(36)}ss`, number: '', title: 'Substation load schedule', kind: 'schedule', view: 'substation', boards: [], size: 'auto', status: startStatus(set) };
    // First of the schedules; after them once one is issued, whose number must not move.
    const at = next.sheets.findIndex((x) => x.kind === 'schedule'), issued = next.sheets.some((x) => x.kind === 'schedule' && (x.history?.length || x.rev));
    let i = at;
    if (at < 0 || issued) i = next.sheets.reduce((a, x, j) => (x.kind === 'schedule' || (at < 0 && (x.kind === 'system' || x.kind === 'board' || x.kind === 'legend')) ? j + 1 : a), 0);
    next = renumber({ ...next, sheets: [...next.sheets.slice(0, i), sheet, ...next.sheets.slice(i)] });
  }
  return { set: next, added: next.sheets.length - count + need.dbs.filter((id) => set.sheets.some((x) => x.kind === 'board' && x.boards[0] === id)).length };
}
/** The legend sheet (one per set): the set's symbol legend, abbreviations and general notes, numbered before the SLDs. */
export function addLegendSheet(set: DrawingSet): { set: DrawingSet; id: string } {
  const have = set.sheets.find((x) => x.kind === 'legend');
  if (have) return { set, id: have.id };
  const id = `sh-${Date.now().toString(36)}`;
  return { id, set: renumber({ ...set, sheets: [{ id, number: '', title: 'Legend, abbreviations and notes', kind: 'legend', boards: [], size: 'auto', status: startStatus(set) }, ...set.sheets] }) };
}
/** The earthing schematic: one sheet, or a sheet per part when it continues over several (with a project). Sheets
 * already in the set are kept; missing parts are added after them. Returns the first sheet. */
export function addEarthingSheet(set: DrawingSet, project?: Project): { set: DrawingSet; id: string } {
  const have = set.sheets.filter((x) => x.kind === 'earthing');
  const need = project ? earthingSheetCount(project, set) : 1;
  const sheets = [...set.sheets];
  const base = `sh-${Date.now().toString(36)}`, size = have.find((x) => (x.part ?? 0) === 0)?.size ?? 'auto';
  let first = have.find((x) => (x.part ?? 0) === 0)?.id;
  for (let part = 0; part < need; part++) {
    if (have.some((x) => (x.part ?? 0) === part)) continue;
    let id = part ? `${base}-e${part}` : base;
    for (let n = 2; sheets.some((x) => x.id === id); n++) id = `${base}-e${part}-${n}`;
    const after = sheets.reduce((at, x, i) => (x.kind === 'earthing' && (x.part ?? 0) < part ? i : at), -1);
    sheets.splice(after >= 0 ? after + 1 : sheets.length, 0, { id, number: '', title: earthingTitle(part, need), kind: 'earthing', ...(part ? { part } : {}), boards: [], size, status: startStatus(set) });
    first ??= id;
  }
  return { id: first ?? '', set: renumber({ ...set, sheets }) };
}
const earthingTitle = (part: number, count: number) => `Earthing schematic diagram${count > 1 ? ` (${part + 1} of ${count})` : ''}`;
/** The paper an earthing schematic is drawn for: its first sheet's size, or A1 on auto (a big schematic goes up to A1
 * before it continues on more sheets). */
const earthingPaper = (set?: DrawingSet): SheetSize => {
  const s = set?.sheets.find((x) => x.kind === 'earthing' && !x.part) ?? set?.sheets.find((x) => x.kind === 'earthing');
  return s && s.size !== 'auto' ? s.size : 'A1';
};
/** What an earthing sheet is drawn for: its part, the drawing area of its paper at the smallest readable scale (beside
 * the legend column), and the numbers of the parts in the set. */
export function earthingSheetOf(set: DrawingSet | undefined, s?: Pick<DrawingSheet, 'part'>): EarthingSheet {
  const m = drawingAreaMm(earthingPaper(set), LEGEND_RESERVE_MM);
  const nos: string[] = [];
  for (const x of set?.sheets ?? []) if (x.kind === 'earthing') nos[x.part ?? 0] = x.number;
  return { part: s?.part ?? 0, capacity: { w: m.w / MIN_MM_PER_PX, h: m.h / MIN_MM_PER_PX }, nos };
}
/** How many sheets the earthing schematic takes at the smallest readable scale (1 with nothing to earth). */
export function earthingSheetCount(project: Project, set?: DrawingSet): number {
  const L = earthingLayout(project);
  if (!L.items.length) return 1;
  const first = set?.sheets.find((x) => x.kind === 'earthing' && !x.part);
  const furniture = set && furnitureOf(set, first).riserFurniture === 'column' ? 'column' as const : undefined;
  return earthingDrawing(project, L, true, { mono: true, furniture, sheet: earthingSheetOf(set) }).parts;
}
/** What publishing a sheet would issue (the ribbon's Publish): its first revision, or the next once it changed since
 * its last issue. */
export function publishState(project: Project, set: DrawingSet, s: DrawingSheet, projectRev?: string): { label: string; title: string; changed: boolean } {
  const cur = sheetRev(s, projectRev), issued = !!(s.history?.length || s.rev);
  const design = !!s.issuedHash && s.issuedHash !== sheetHash(project, set, s), changed = design || layoutChanged(project, set, s);
  const next = issued ? nextRev(cur) : cur || 'A';
  return {
    changed,
    label: !s.history?.length || changed ? `Rev ${next}…` : '',
    title: !s.history?.length ? `Not issued yet — issuing gives this sheet Rev ${next}`
      : changed && !design ? `Drawn in the new layout since Rev ${cur} was issued — the next issue is Rev ${next}`
      : changed ? `Changed since Rev ${cur} was issued — the next issue is Rev ${next}` : `No changes since Rev ${cur} was issued — exports and the issue register`
  };
}

/** The earthing schematic, or a building's earth riser / floor earthing sheet `part`, for the earthing screen's Sheets
 * button: from the set, else added (every sheet of that kind for the building). No id when there is nothing to draw. */
export function earthSheetFor(set: DrawingSet, project: Project, kind: 'earthing' | 'earthRiser' | 'earthFloor', buildingId?: string, part = 0): { set: DrawingSet; id?: string } {
  const find = (x: DrawingSet) => x.sheets.find((s) => s.kind === kind && (s.part ?? 0) === part && (kind === 'earthing' || s.buildingId === buildingId))?.id;
  if (kind === 'earthing') {
    // Missing continuation sheets of the schematic are added too.
    const next = addEarthingSheet(set, project).set;
    return next.sheets.length === set.sheets.length ? { set, id: find(set) } : { set: next, id: find(next) };
  }
  if (find(set)) return { set, id: find(set) };
  if (!buildingId) return { set };
  const next = addEarthRiserSheet(set, project, buildingId, kind).set;
  return { set: next, id: find(next) };
}
/** The SLD page's Sheets menu: the sheets of the diagram on screen. System: the system SLD sheets. Board: the board's own
 * circuit-diagram sheet first (`own` says whether it has one), then every system sheet that shows it. Riser: the
 * building's riser sheets. Earthing: the earthing schematic, earth riser and floor earthing sheets. */
export function sheetsOfView(set: DrawingSet, view: 'system' | 'board' | 'earthing' | 'riser', boardId?: string, buildingId?: string): { sheets: DrawingSheet[]; own: boolean } {
  if (view === 'board') {
    const own = set.sheets.filter((s) => s.kind === 'board' && s.boards[0] === boardId);
    return { sheets: [...own, ...set.sheets.filter((s) => s.kind === 'system' && !!boardId && s.boards.includes(boardId))], own: own.length > 0 };
  }
  const of = view === 'system' ? (s: DrawingSheet) => s.kind === 'system'
    : view === 'riser' ? (s: DrawingSheet) => s.kind === 'riser' && s.buildingId === buildingId
      : (s: DrawingSheet) => s.kind === 'earthing' || s.kind === 'earthRiser' || s.kind === 'earthFloor';
  return { sheets: set.sheets.filter(of), own: false };
}
/** A sheet status as a menu shows it: FOR APPROVAL → For approval. */
export const statusText = (status?: string) => (status ? status.charAt(0) + status.slice(1).toLowerCase() : '');
/** A riser diagram sheet for a building. */
export function addRiserSheet(set: DrawingSet, buildingId: string, buildingName: string, riserStyle?: 'feeders'): { set: DrawingSet; id: string } {
  const id = `sh-${Date.now().toString(36)}`;
  return { id, set: renumber({ ...set, sheets: [...set.sheets, { id, number: '', title: `${riserStyle ? 'Riser schematic' : 'Riser diagram'} — ${buildingName}`, kind: 'riser', buildingId, ...(riserStyle ? { riserStyle } : {}), boards: [], size: 'auto', status: startStatus(set) }] }) };
}
/** A building's DB riser by level (every sheet of it). Sheets already in the set are kept; missing ones are added after them. Returns the first sheet. */
export function addDbRiserSheets(set: DrawingSet, project: Project, buildingId: string): { set: DrawingSet; id: string } {
  const titles = dbRiserTitles({ ...project, drawingSet: set }, buildingId);
  const isOurs = (x: DrawingSheet) => x.kind === 'riser' && x.riserStyle === 'byLevel' && x.buildingId === buildingId;
  const sheets = set.sheets.map((x) => (isOurs(x) && titles[x.part ?? 0] ? { ...x, title: titles[x.part ?? 0] } : x));
  const base = `sh-${Date.now().toString(36)}`;
  let first = sheets.find((x) => isOurs(x) && (x.part ?? 0) === 0)?.id;
  titles.forEach((title, part) => {
    if (sheets.some((x) => isOurs(x) && (x.part ?? 0) === part)) return;
    let id = `${base}-d${part}`;
    for (let n = 2; sheets.some((x) => x.id === id); n++) id = `${base}-d${part}-${n}`;
    const after = sheets.reduce((at, x, i) => (isOurs(x) && (x.part ?? 0) < part ? i : at), -1);
    sheets.splice(after >= 0 ? after + 1 : sheets.length, 0, { id, number: '', title, kind: 'riser', buildingId, riserStyle: 'byLevel', part, boards: [], size: 'auto', status: startStatus(set) });
    first ??= id;
  });
  return { id: first ?? '', set: renumber({ ...set, sheets }) };
}
/** Start a new DB riser sheet at the row holding this floor, or take that break out. */
export function toggleRiserBreak(set: DrawingSet, buildingId: string, floorKeys: string[]): DrawingSet {
  const had = set.riserBreaks?.[buildingId] ?? [];
  const on = floorKeys.some((k) => had.includes(k));
  const next = on ? had.filter((k) => !floorKeys.includes(k)) : [...had, floorKeys[0]];
  return { ...set, riserBreaks: { ...set.riserBreaks, [buildingId]: next } };
}
/** A building's earthing riser diagram (every sheet of it), or its floor earthing sheets (one per floor
 * or typical floor group), numbered with the earthing sheets. Sheets already in the set are kept; missing
 * ones are added after them. Returns the first sheet of the kind. */
export function addEarthRiserSheet(set: DrawingSet, project: Project, buildingId: string, kind: 'earthRiser' | 'earthFloor' = 'earthRiser'): { set: DrawingSet; id: string } {
  const t = earthSheetTitles(project, buildingId), titles = kind === 'earthRiser' ? t.riser : t.floors;
  const have = set.sheets.filter((x) => x.kind === kind && x.buildingId === buildingId);
  const sheets = [...set.sheets];
  const base = `sh-${Date.now().toString(36)}`;
  let first = have.find((x) => (x.part ?? 0) === 0)?.id;
  titles.forEach((title, part) => {
    if (have.some((x) => (x.part ?? 0) === part)) return;
    let id = `${base}-${kind === 'earthRiser' ? 'r' : 'f'}${part}`;
    for (let n = 2; sheets.some((x) => x.id === id); n++) id = `${base}-${kind === 'earthRiser' ? 'r' : 'f'}${part}-${n}`;
    // After the last sheet of this building and kind, in part order.
    const after = sheets.reduce((at, x, i) => (x.kind === kind && x.buildingId === buildingId && (x.part ?? 0) < part ? i : at), -1);
    const at = after >= 0 ? after + 1 : sheets.length;
    sheets.splice(at, 0, { id, number: '', title, kind, buildingId, part, boards: [], size: 'auto', status: startStatus(set) });
    first ??= id;
  });
  return { id: first ?? '', set: renumber({ ...set, sheets }) };
}

/** Earth riser and floor earthing sheets that no longer match the building: a sheet missing or one too many. */
export function earthSheetGaps(p: Project, set: DrawingSet): { buildingId: string; kind: 'earthRiser' | 'earthFloor'; need: number; have: number }[] {
  const out: ReturnType<typeof earthSheetGaps> = [];
  for (const kind of ['earthRiser', 'earthFloor'] as const) {
    const ids = [...new Set(set.sheets.filter((s) => s.kind === kind && s.buildingId).map((s) => s.buildingId!))];
    for (const buildingId of ids) {
      if (!p.building?.buildings.some((b) => b.id === buildingId)) continue;
      const t = earthSheetTitles(p, buildingId), need = (kind === 'earthRiser' ? t.riser : t.floors).length;
      const parts = new Set(set.sheets.filter((s) => s.kind === kind && s.buildingId === buildingId).map((s) => s.part ?? 0));
      const have = [...parts].filter((x) => x < need).length;
      if (have !== need || parts.size !== have) out.push({ buildingId, kind, need, have: parts.size });
    }
  }
  return out;
}

const isDb = (b: Board) => (b.kind ?? (b.upstreamId ? 'DB' : 'MDB')) === 'DB';

/** Title of the MV overview sheet (One sheet per substation). */
export const MV_OVERVIEW_TITLE = 'MV supply — ring, substations and transformers';

/** Title of a part's sheet: "SLD — SS-1 (TX-1, TX-2)", "SLD — MDB-5 (TX-5)", "SLD — MDB-8 (LV source)". */
function partTitle(part: SldPart, mains: string[], tags: Map<string, string>, unsetSupply = false): string {
  const txs = mains.map((m) => tags.get(m) ?? m).join(', ');
  switch (part.kind) {
    case 'substation': case 'rmu': return `SLD — ${part.name} (${txs})`;
    case 'tx': return `SLD — ${part.id}${tags.has(part.id) ? ` (${tags.get(part.id)})` : ''}`;
    case 'supply': return unsetSupply ? `SLD — ${part.id}` : `SLD — ${part.id} (LV source)`;
    default: return 'SLD';
  }
}

/** Automatic sets. perMdb: an overview (when there are several MDBs) and one
 * sheet per MDB with everything it feeds. perSmdb: an overview of the MDBs
 * and SMDBs, then a sheet per SMDB / MCC with its DBs. perSubstation
 * (proposal 2026-11-18 part 5): the MV overview, then one sheet per
 * substation in ring order with everything its main boards feed (a bus
 * coupler between them stays on it), then each RMU or transformer in no
 * substation and each board on an LV source. dbSheets: also a
 * circuit diagram sheet for every DB. */
export function autoSheets(p: Project, mode: 'perMdb' | 'perSmdb' | 'perSubstation', dbSheets = false, prefix = 'E-SLD-'): DrawingSet {
  const order = boardsInSupplyOrder(p);
  const mains = order.filter((b) => !b.upstreamId);
  const sheets: Omit<DrawingSheet, 'number'>[] = [];
  const id = () => `sh-${Math.random().toString(36).slice(2, 8)}`;
  if (mode === 'perMdb') {
    if (mains.length > 1) sheets.push({ id: id(), title: 'SLD — overall (main boards and sub-mains)', kind: 'system', boards: order.filter((b) => !isDb(b)).map((b) => b.id), size: 'auto' });
    for (const m of mains) sheets.push({ id: id(), title: `SLD — ${m.id}`, kind: 'system', boards: order.filter((b) => subtree(p, m.id).has(b.id)).map((b) => b.id), size: 'auto' });
  } else if (mode === 'perSubstation') {
    sheets.push({ id: id(), title: MV_OVERVIEW_TITLE, kind: 'system', view: 'mv', boards: [], size: 'auto' });
    const tags = txTags(p);
    for (const n of supplyTree(p)) {
      const top = partMains(p, n.part), below = new Set(top.flatMap((m) => [...subtree(p, m)]));
      const boards = order.filter((b) => below.has(b.id)).map((b) => b.id);
      if (boards.length) sheets.push({ id: id(), title: partTitle(n.part, top, tags, (n.part.kind === 'supply' && ['unset', 'board'].includes(supplyMode(p.boards.find((b) => b.id === (n.part as { id: string }).id)!)!))), kind: 'system', boards, size: 'auto' });
    }
  } else {
    const subs = order.filter((b) => b.upstreamId && mains.some((m) => m.id === b.upstreamId) && !isDb(b));
    sheets.push({ id: id(), title: 'SLD — main boards and sub-mains', kind: 'system', boards: [...mains, ...subs].map((b) => b.id), size: 'auto' });
    // Equal sub-mains share the sheet of the first one, which lists them all.
    for (const [s, ...same] of equalBoards(p, subs.map((b) => b.id))) {
      const below = order.filter((b) => subtree(p, s).has(b.id));
      if (below.length > 1) sheets.push({ id: id(), title: same.length ? `SLD — typical board ${s} (${same.length + 1} boards)` : `SLD — ${s}`, kind: 'system', boards: below.map((b) => b.id), size: 'auto' });
    }
  }
  if (dbSheets) for (const b of order.filter((x) => isDb(x) && p.feeders.some((f) => f.boardId === x.id))) sheets.push({ id: id(), title: `${b.id} — circuit diagram and load schedule`, kind: 'board', boards: [b.id], schedule: true, size: 'auto' });
  // The earthing schematic goes with the SLDs whenever there is a main board to earth.
  if (mains.length) {
    const n = earthingSheetCount(p);
    for (let part = 0; part < n; part++) sheets.push({ id: id(), title: earthingTitle(part, n), kind: 'earthing', ...(part ? { part } : {}), boards: [], size: 'auto' });
  }
  return renumber({ prefix, register: true, sheets: sheets.map((s) => ({ ...s, number: '' })) });
}

/** Sheets of at most n panels each (authority submissions: e.g. 10 per
 * sheet), in supply order, keeping each panel's branch together where it
 * fits: a sub-main's branch starts a new sheet rather than being split. */
export function sheetsByCount(p: Project, n: number, prefix = 'E-SLD-'): DrawingSet {
  const max = Math.max(1, Math.round(n));
  const order = boardsInSupplyOrder(p);
  const sheets: string[][] = [[]];
  const size = (id: string) => order.filter((b) => subtree(p, id).has(b.id)).length;
  for (const b of order) {
    const cur = sheets[sheets.length - 1];
    // A panel whose whole branch fits on a fresh sheet but not on this one starts a new sheet.
    const branch = size(b.id);
    const parentHere = !!b.upstreamId && cur.includes(b.upstreamId);
    const startNew = cur.length >= max || (cur.length > 0 && branch > 1 && branch <= max && cur.length + branch > max && !(parentHere && cur.length + 1 <= max && branch > max));
    if (startNew) sheets.push([b.id]);
    else cur.push(b.id);
  }
  const list = sheets.filter((x) => x.length);
  return renumber({
    prefix, register: true,
    sheets: list.map((boards, i) => ({ id: `sh-${Math.random().toString(36).slice(2, 8)}`, number: '', title: `SLD — ${boards[0]}${boards.length > 1 ? ` to ${boards[boards.length - 1]}` : ''}${list.length > 1 ? ` (${i + 1} of ${list.length})` : ''}`, kind: 'system' as const, boards, size: 'auto' as const }))
  });
}

/** Sheets of the old set that an automatic SLD set replaces: its system sheets, and its board sheets when the new set has some. */
export function replacedSldSheets(old: DrawingSet, next: DrawingSet): DrawingSheet[] {
  const nextBoards = next.sheets.some((s) => s.kind === 'board');
  return old.sheets.filter((s) => s.kind === 'system' || (s.kind === 'board' && nextBoards));
}

/** Swaps the SLD sheets of a set for those of an automatic set, keeping plan, riser, earthing and legend
 * sheets (and the set's register, status, issues and numbering) as they are. */
export function replaceSldSheets(old: DrawingSet, next: DrawingSet): DrawingSet {
  const gone = new Set(replacedSldSheets(old, next).map((s) => s.id));
  const kept = old.sheets.filter((s) => !gone.has(s.id));
  const keptKinds = new Set(kept.map((s) => s.kind));
  const fresh = next.sheets.filter((s) => s.kind === 'system' || s.kind === 'board' || !keptKinds.has(s.kind));
  let at = old.sheets.findIndex((s) => gone.has(s.id));
  if (at >= 0) at = old.sheets.slice(0, at).filter((s) => !gone.has(s.id)).length;
  else { const lg = kept.findIndex((s) => s.kind === 'legend'); at = lg >= 0 ? lg + 1 : 0; }
  const sheets = [...kept.slice(0, at), ...fresh, ...kept.slice(at)];
  return renumber({ ...old, prefix: next.prefix, sheets });
}

/** Where each board is drawn in full (its first system sheet, or its DB sheet). */
export function sheetOfBoard(set: DrawingSet): Map<string, DrawingSheet> {
  const m = new Map<string, DrawingSheet>();
  for (const s of set.sheets) if (s.kind === 'system') for (const b of s.boards) if (!m.has(b)) m.set(b, s);
  return m;
}

/** As `sheetOfBoard`, and for a board that no sheet draws the sheet of the equal board that stands for it. */
export function sheetForBoard(p: Project, set: DrawingSet): Map<string, DrawingSheet> {
  return new Map([...boardsByTypical(p, set), ...sheetOfBoard(set)]);
}

/** The sheet each main board is drawn on, as the MV overview names it under the board's name. */
export function mainSheetNos(p: Project, set: DrawingSet): Record<string, string> {
  const where = sheetOfBoard(set), out: Record<string, string> = {};
  for (const b of p.boards) if (!b.upstreamId) { const s = where.get(b.id); if (s) out[b.id] = s.number; }
  return out;
}

/** The project with the "Incomer details" setting a sheet draws: the project's own, or the one it was last issued with. */
export function atIncomerSetting(p: Project, s: DrawingSheet): Project {
  const on = s.issuedHash || s.history?.length ? !s.issuedIncomersOff : p.drawing?.incomerDetails !== false;
  return on === (p.drawing?.incomerDetails !== false) ? p : { ...p, drawing: { ...p.drawing, incomerDetails: on ? undefined : false } };
}

/** The project a system sheet draws: its panels, or on the MV overview the main boards (each drawn as its name). */
export function drawnProject(whole: Project, set: DrawingSet, s: DrawingSheet): DrawnProject {
  const p = atIncomerSetting(whole, s);
  if (isMvView(s)) return partProject(p, { kind: 'mv' });
  const base = sheetProject(p, set, s);
  if (s.kind !== 'system') return base;
  // A board drawn for all the boards equal to it names the levels of all of them.
  const same = typicalSheets(p, set).get(s.id)?.ids, levels = same && typicalLevels(p, same);
  if (levels) base.boards = base.boards.map((b) => (b.id === same[0] ? { ...b, level: undefined, location: `${levels} (typical)` } : b));
  const each: DrawnProject = { ...base, feeders: fireRatedWays(p, base.feeders), fedFrom: fromSheetLabels(p, set, s), oneWayDbs: oneWayDbs(base), ...tiesOffSheet(p, set, s) };
  const d = groupEqualDbs(each, p, () => failingFeeders(whole));
  const riserUp = riserBoardOf(p, set, s, d);
  // A riser sheet and a busbar in rows have drawings of their own, with every DB.
  if (riserUp) return { ...each, riserUp, elsewhere: symbolsElsewhere(p, each) };
  const busRows = busRowsBoardOf(p, set, s, d);
  if (busRows) return { ...each, busRows, elsewhere: symbolsElsewhere(p, each) };
  const drawing = arrangeSheet(p, set, s, d);
  return { ...drawing, feeders: fireRatedWays(p, drawing.feeders), elsewhere: symbolsElsewhere(p, drawing) };
}
/** A way to an emergency board drawn elsewhere no longer names that board: it keeps the fire-rated cable the board calls for. */
function fireRatedWays(p: Project, drawn: Feeder[]): Feeder[] {
  const own = new Map(p.feeders.map((f) => [f.id, f]));
  return drawn.map((f) => {
    const o = f.cableType || f.feedsBoardId ? undefined : own.get(f.id), t = o?.feedsBoardId ? cableTypeOf(p, o) : undefined;
    return t?.fireRated ? { ...f, cableType: t.value } : f;
  });
}
/** Whether a sheet issued before today's layouts (separate boards, one-way DBs as symbols, risers going up, a busbar in
 * rows) now draws one it was not issued with: it needs a new revision, like a design change. False where they change nothing. */
export function layoutChanged(p: Project, set: DrawingSet, s: DrawingSheet): boolean {
  if (s.kind !== 'system' || isMvView(s) || !(s.issuedHash || s.history?.length)) return false;
  if (s.issuedOneWay && s.issuedRiserUp && s.issuedBusRows) return false; // issued with all of them: nothing to lay out
  const d = drawnProject(p, set, s);
  return (!!d.oneWayDbs?.length && !s.issuedOneWay) || (!!d.riserUp && !s.issuedRiserUp) || (!!d.busRows && !s.issuedBusRows)
    || (!!d.boardRows && !s.arrangement && s.issuedArrangement !== 'separate');
}
/** Whether a system sheet draws its boards apart (as set, or chosen automatically). */
export const drawnArrangement = (p: Project, set: DrawingSet, s: DrawingSheet): 'joined' | 'separate' => (drawnProject(p, set, s).boardRows ? 'separate' : 'joined');

/** Cross-sheet references of a system sheet, both ways: outgoing ways to
 * panels drawn elsewhere ("To X — sheet N") and panels on this sheet fed
 * from a panel drawn elsewhere ("From X — sheet N"). `sheet` is undefined
 * when the other panel is on no sheet (a broken reference). Numbers are read
 * from the set each time, so renumbering updates every reference. */
export interface SheetRef { boardId: string; feederId?: string; sheet?: DrawingSheet }
export function sheetRefs(p: Project, set: DrawingSet, sheet: DrawingSheet): { outgoing: SheetRef[]; incoming: SheetRef[] } {
  if (sheet.kind !== 'system') return { outgoing: [], incoming: [] };
  const ids = new Set(sheet.boards);
  const where = sheetForBoard(p, set);
  const outgoing = p.feeders.filter((f) => ids.has(f.boardId) && f.feedsBoardId && !ids.has(f.feedsBoardId))
    .map((f) => ({ boardId: f.feedsBoardId!, feederId: f.id, sheet: where.get(f.feedsBoardId!) }));
  const incoming = p.boards.filter((b) => ids.has(b.id) && b.upstreamId && !ids.has(b.upstreamId))
    .map((b) => ({ boardId: b.upstreamId!, feederId: p.feeders.find((f) => f.boardId === b.upstreamId && f.feedsBoardId === b.id)?.id, sheet: where.get(b.upstreamId!) }));
  return { outgoing, incoming };
}

/** "From X — sheet N" for each panel on this sheet fed from another sheet (keyed by the fed panel). */
export function fromSheetLabels(p: Project, set: DrawingSet, sheet: DrawingSheet): Record<string, string> {
  const out: Record<string, string> = {};
  const ids = new Set(sheet.boards);
  const where = sheetOfBoard(set);
  for (const b of p.boards) if (ids.has(b.id) && b.upstreamId && !ids.has(b.upstreamId)) { const o = where.get(b.upstreamId); if (o) out[b.id] = o.number; }
  return out;
}

/** The main boards on other sheets joined by a bus coupler to a board of this one, with their sheet numbers. */
export function tiesOffSheet(p: Project, set: DrawingSet, sheet: DrawingSheet): { tiesTo?: Record<string, string> } {
  const ids = new Set(sheet.boards), where = p.ties?.length ? sheetForBoard(p, set) : undefined, tiesTo: Record<string, string> = {};
  for (const t of p.ties ?? []) for (const [here, other] of [[t.a, t.b], [t.b, t.a]]) {
    if (ids.has(here) && !ids.has(other) && p.boards.some((b) => b.id === other)) tiesTo[other] = where!.get(other)?.number ?? '';
  }
  return Object.keys(tiesTo).length ? { tiesTo } : {};
}

/** The project as drawn on one system sheet: its panels only; a feeder to a
 * panel drawn elsewhere becomes an outgoing way "to X — sheet N". */
export function sheetProject(p: Project, set: DrawingSet, sheet: DrawingSheet): Project {
  const ids = new Set(sheet.boards);
  const where = sheetForBoard(p, set);
  const feeders: Feeder[] = p.feeders.filter((f) => ids.has(f.boardId)).map((f) => {
    if (!f.feedsBoardId || ids.has(f.feedsBoardId)) return f;
    const other = where.get(f.feedsBoardId);
    return wayTo(p, f, other && `sheet ${other.number}`);
  });
  return {
    ...p,
    boards: p.boards.filter((b) => ids.has(b.id)),
    feeders,
    ties: (p.ties ?? []).filter((t) => ids.has(t.a) && ids.has(t.b)),
    standbyTxs: standbysOn(p, ids)
  };
}

/** Smallest sheet on which the drawing stays readable (text ≥ ≈ 2 mm):
 * drawing area = sheet − frame (30 × 20 mm) − title block band (48 mm). */
export const MIN_MM_PER_PX = 0.2;
/** Drawing scale (mm per px) on a paper size; reserveW = width taken by the
 * legend column (mm). */
export function scaleOn(size: SheetSize, widthPx: number, heightPx: number, reserveW = 0, reserveH = 0, area?: AreaOf): number {
  const m = drawingAreaMm(size, reserveW, reserveH, area);
  return Math.min(m.w / widthPx, m.h / heightPx);
}
/** The room a paper's drawing takes (mm): inside the frame (or a whole-border template's area), less the legend
 * column (reserveW) and anything along the foot (reserveH). */
export function drawingAreaMm(size: SheetSize, reserveW = 0, reserveH = 0, area?: AreaOf): { w: number; h: number } {
  const { w, h } = SHEET_MM[size];
  const a = area?.(size);
  return a ? { w: a.w - 6 - reserveW, h: a.h - 4 - reserveH } : { w: w - 36 - reserveW, h: h - 20 - 48 - reserveH };
}
/** The drawing area a paper offers in place of the frame's (a whole-border template's, src/model/titleBlock.ts), or
 * nothing for the frame's own. */
export type AreaOf = (size: SheetSize) => { w: number; h: number } | undefined;
/** Room kept for the legend column (legend, cable schedule, abbreviations). */
export const LEGEND_RESERVE_MM = 80;
/** A DB riser's side column (by-level style): wide enough for its legend, abbreviations and board summary. */
export const RISER_SIDE_MM = 62;
/** A standard riser diagram / schematic sheet's side column (non-by-level style). */
export const RISER_DIAG_SIDE_MM = 68;
/** Side-column width reserved during auto paper selection for a sheet of the set. */
export function sheetReserveMm(set: DrawingSet, s: DrawingSheet): number {
  if (s.kind === 'board' || s.kind === 'schedule') return 0;
  if (s.kind === 'earthing' || s.kind === 'earthRiser' || s.kind === 'earthFloor') {
    const fz = furnitureOf(set, s);
    return fz.riserFurniture === 'column' || fz.notesPlace === 'column' ? LEGEND_RESERVE_MM : 0;
  }
  if (s.kind === 'riser') return s.riserStyle === 'byLevel' ? RISER_SIDE_MM : RISER_DIAG_SIDE_MM;
  return LEGEND_RESERVE_MM;
}
/** Auto paper: standard A3 landscape, or A3 portrait for a drawing taller than wide, scaled down as far as it stays
 * readable; only then larger paper. Never smaller than A3 (A4 stays a choice on the sheet). */
export function autoSize(widthPx: number, heightPx: number, reserveW = 0, min = MIN_MM_PER_PX, reserveH = 0, area?: AreaOf): { size: SheetSize; scale: number; fits: boolean } {
  for (const size of [heightPx > widthPx ? 'A3 portrait' : 'A3', 'A2', 'A1'] as SheetSize[]) {
    const scale = scaleOn(size, widthPx, heightPx, reserveW, reserveH, area);
    if (scale >= min) return { size, scale, fits: true };
  }
  return { size: 'A1', scale: scaleOn('A1', widthPx, heightPx, reserveW, reserveH, area), fits: false };
}

/** One sheet's line in the drawing register (src/docs/drawingRegister.ts). */
export interface RegisterRow { number: string; title: string; size: string; rev?: string; date?: string; status?: string }


/** Next revision: A→B, Z→AA, 0→1, P1→P2, C2→C3; blank → A. */
export function nextRev(r?: string): string {
  const v = (r ?? '').trim();
  if (!v || v === '—') return 'A';
  const m = v.match(/^(.*?)(\d+)$/);
  if (m) return `${m[1]}${String(Number(m[2]) + 1).padStart(m[2].length, '0')}`;
  if (/^[A-Z]+$/i.test(v)) {
    const up = v === v.toUpperCase();
    const chars = v.toUpperCase().split('');
    let i = chars.length - 1;
    while (i >= 0 && chars[i] === 'Z') { chars[i] = 'A'; i--; }
    if (i < 0) chars.unshift('A'); else chars[i] = String.fromCharCode(chars[i].charCodeAt(0) + 1);
    const out = chars.join('');
    return up ? out : out.toLowerCase();
  }
  return `${v}1`;
}

/** Revision a sheet carries now: its own, else its last issue, else the project's. */
export const sheetRev = (s: DrawingSheet, projectRev?: string) => s.rev || s.history?.[s.history.length - 1]?.rev || projectRev || '';

export interface IssueInput { date: string; purpose: string; description: string; to?: string; bump: boolean }
/** Issues the chosen sheets: each moves to its next revision (when bump),
 * takes the date and purpose as its status, records the revision in its
 * history, and the set records a transmittal. */
export function issueSheets(set: DrawingSet, ids: string[], o: IssueInput, projectRev?: string, hashOf?: (s: DrawingSheet) => string, itemsOf?: (s: DrawingSheet) => SheetItems | undefined, arrangementOf?: (s: DrawingSheet) => 'joined' | 'separate', incomersOff = false): { set: DrawingSet; issue: DrawingIssue } {
  const n = (set.issues ?? []).length + 1;
  const id = `T-${String(n).padStart(3, '0')}`;
  const chosen = new Set(ids);
  const sheets = set.sheets.map((s) => {
    if (!chosen.has(s.id)) return s;
    const cur = sheetRev(s, projectRev);
    const rev = o.bump && (s.history?.length || s.rev) ? nextRev(cur) : (cur || 'A');
    const items = itemsOf?.(s);
    return { ...s, rev, date: o.date, status: o.purpose || s.status, ...(hashOf ? { issuedHash: hashOf({ ...s, issuedHash: undefined, issuedHashV: undefined }), issuedHashV: SHEET_HASH_V } : {}), ...(items ? { issuedItems: items } : {}), ...(arrangementOf && s.kind === 'system' && !s.arrangement ? { issuedArrangement: arrangementOf(s) } : {}), ...(s.kind === 'system' ? { issuedOneWay: true, issuedRiserUp: true, issuedBusRows: true } : {}), ...(s.kind === 'system' || s.kind === 'legend' ? { issuedIncomersOff: incomersOff || undefined } : {}), history: [...(s.history ?? []), { rev, date: o.date, description: o.description || o.purpose, issueId: id }] };
  });
  const issue: DrawingIssue = {
    id, date: o.date, purpose: o.purpose, description: o.description, to: o.to || undefined,
    sheets: sheets.filter((s) => chosen.has(s.id)).map((s) => ({ id: s.id, number: s.number, title: s.title, rev: s.rev ?? '' }))
  };
  return { set: { ...set, sheets, issues: [...(set.issues ?? []), issue] }, issue };
}

/** Moves a sheet to a new position; automatic numbers follow the order. */
export function moveSheet(set: DrawingSet, from: number, to: number): DrawingSet {
  if (from === to || from < 0 || to < 0 || from >= set.sheets.length || to >= set.sheets.length) return set;
  const sheets = [...set.sheets];
  const [s] = sheets.splice(from, 1);
  sheets.splice(to, 0, s);
  return renumber({ ...set, sheets });
}

export type SheetType = 'sld' | 'db' | 'riser' | 'earthing' | 'plan';
export const sheetType = (s: DrawingSheet): SheetType => (s.kind === 'board' ? 'db' : s.kind === 'plan' ? 'plan' : s.kind === 'riser' ? 'riser' : s.kind === 'earthing' || s.kind === 'earthRiser' || s.kind === 'earthFloor' ? 'earthing' : 'sld');
export interface SheetFilter { q?: string; status?: string; rev?: string; type?: SheetType | '' }
export type SheetSort = { key: 'order' | 'number' | 'title' | 'status' | 'rev' | 'date'; desc?: boolean };

/** Sheets matching the filter (search in number, title, panels, remarks), sorted. */
export function filterSheets(set: DrawingSet, f: SheetFilter, sort: SheetSort = { key: 'order' }, projectRev?: string): DrawingSheet[] {
  const q = (f.q ?? '').trim().toLowerCase();
  const list = set.sheets.filter((s) => {
    if (f.type && sheetType(s) !== f.type) return false;
    if (f.status && (s.status || set.status || '') !== f.status) return false;
    if (f.rev && sheetRev(s, projectRev) !== f.rev) return false;
    if (q && ![s.number, s.title, s.remarks ?? '', ...s.boards].some((x) => x.toLowerCase().includes(q))) return false;
    return true;
  });
  if (sort.key === 'order') return sort.desc ? list.reverse() : list;
  const val = (s: DrawingSheet) => sort.key === 'status' ? (s.status || set.status || '') : sort.key === 'rev' ? sheetRev(s, projectRev) : String(s[sort.key as 'number' | 'title' | 'date'] ?? '');
  const out = [...list].sort((a, b) => val(a).localeCompare(val(b), undefined, { numeric: true }));
  return sort.desc ? out.reverse() : out;
}

/** Colour of a status badge (thumbnails, register). */
export function statusColor(status?: string): string {
  const s = (status ?? '').toUpperCase();
  if (s.includes('CONSTRUCTION')) return '#15803d';
  if (s.includes('AS-BUILT') || s.includes('AS BUILT')) return '#0f766e';
  if (s.includes('APPROV') || s.includes('AUTHORITY')) return '#b45309';
  if (s.includes('TENDER')) return '#1d4ed8';
  if (s.includes('PRELIM')) return '#64748b';
  return s ? '#6d28d9' : '#94a3b8';
}



/** Fingerprint version: 2 adds the calculated values a sheet prints (TCL and demand on risers; the
 * earthing layout with pit tests; a DB's fault level, current and earthing path); 3 adds what a plan
 * sheet draws; 4 adds what a system sheet prints of the MV ring (its RMUs' tee-offs and stubs, the
 * ring's neighbours, substation titles, transformer numbers); 5 adds what a system sheet prints from the whole project (each
 * panel's fault level, loads and the busbar risers, which change with panels on other sheets); 6 adds the floors a busbar riser sheet names under its cable-fed boards; 7 adds the bus couplers of a system sheet's boards, with their interlock and the sheet of a board on the other side. A sheet keeps the version it was
 * issued with, so older issues are not flagged as changed by the new fields. */
export const SHEET_HASH_V = 7;

/** What a plan sheet draws (fingerprint version 3), as src/docs/planLayout.ts chooses it: its scale, the level's name and
 * rooms, then the layout's own content. A wiring tag's length counts the wired circuit's points on every level. */
function planValues(p: Project, s: DrawingSheet): unknown {
  const v = planDesignValues(p, s) as unknown[];
  // The drawn work it prints (src/docs/planLayout.ts), only where there is some: sheets without keep their hash.
  const plan = plotOf(p, s).drawn === false ? undefined : planOfLevel(p, { building: s.buildingId ?? '', level: s.levelId ?? '' });
  const drawn = plan ? sketchOf(p, plan.file).filter((it) => !it.tray && !it.cable) : [];
  const lt = plan ? ltScaleOf(p, plan.file) : 1;
  const withDrawn = drawn.length ? [...v, [drawn, layerStylesOf(p, plan!.file), p.cadAnno, planScale(p, plan!.file, plan!.units).factor, ...(lt !== 1 ? [lt] : []), ...(p.cadLinetypes?.length ? [p.cadLinetypes] : [])]] : v;
  // The references it prints (their placing and layers, not their lines), only where there are some.
  const level = planOfLevel(p, { building: s.buildingId ?? '', level: s.levelId ?? '' });
  const refs = level ? refsOf(p, level.file).filter((r) => r.print && !r.unloaded) : [];
  const withRefs = refs.length ? [...withDrawn, ['refs', refs]] : withDrawn;
  // Its viewports, only where set: sheets without keep their hash.
  return s.viewports?.length ? [...withRefs, ['viewports', s.viewports]] : withRefs;
}
function planDesignValues(p: Project, s: DrawingSheet): unknown {
  const on = (d: { buildingId?: string; levelId?: string }) => d.buildingId === s.buildingId && d.levelId === s.levelId;
  const building = p.building?.buildings.find((b) => b.id === s.buildingId), level = building?.levels.find((l) => l.id === s.levelId);
  const base = [s.scale, building?.name, level?.name, level?.count, (p.building?.rooms ?? []).filter(on).map((r) => [r.name, r.outline])];
  if (s.plan === 'elv') return [...base, (p.elvDevices ?? []).filter(on)];
  const boards = p.boards.filter((b) => b.planPoint && b.level?.building === s.buildingId && b.level?.level === s.levelId);
  const place = (b: Board) => [b.id, b.planPoint];
  const cable = (f: Feeder) => [f.id, f.boardId, f.feedsBoardId, f.phase, f.way, f.parallel, f.cores, f.cableCsaMm2];
  if (s.plan === 'containment') {
    const plan = planOfLevel(p, { building: s.buildingId ?? '', level: s.levelId ?? '' });
    const runs = plan ? sketchOf(p, plan.file).filter((it) => it.tray || it.cable) : [];
    const routed = new Set(runs.map((it) => it.cable?.feederId));
    return [...base, plan && planScale(p, plan.file, plan.units).factor, runs.map((it) => [it.pts, it.tray, it.cable]), boards.map(place), p.feeders.filter((f) => routed.has(f.id)).map(cable)];
  }
  const here = new Set((p.lvPoints ?? []).filter(on).map((d) => d.feederId));
  const feeders = p.feeders.filter((f) => here.has(f.id) && (circuitCategory(f) === 'lighting') === (s.plan === 'lighting'));
  const shown = new Set(feeders.map((f) => f.id)), dbs = new Set(feeders.map((f) => f.boardId)), wired = new Set((p.cadWiring ?? []).map((w) => w.feederId));
  return [...base, boards.filter((b) => s.plan === 'power' || dbs.has(b.id)).map(place), feeders.map(cable),
    (p.lvPoints ?? []).filter((d) => shown.has(d.feederId) && (on(d) || wired.has(d.feederId))),
    (p.cadWiring ?? []).flatMap((w, i) => (shown.has(w.feederId) ? [[w, i % 2]] : [])), p.cadLength]; // arcs bow by their place in the list
}

/** Calculated values a sheet shows that its inputs alone don't capture (fingerprint version 2). */
function shownValues(p: Project, s: DrawingSheet): unknown {
  const r = (v: number, d: number) => +v.toFixed(d);
  if (s.kind === 'riser') return p.boards.map((b) => { const t = boardTotals(p, b.id); return [b.id, r(t.connectedKw, 2), r(t.demandKw, 1)]; });
  if (s.kind === 'earthing') return [earthingLayout(p), p.boards.filter((b) => !b.upstreamId).map((b) => [b.id, b.substation, b.standby, b.kind])];
  if (s.kind === 'board') {
    const b = p.boards.find((x) => x.id === s.boards[0]);
    if (!b) return undefined;
    const sm = boardSummary(p, b), e = boardEarth(p, b);
    return [b.upstreamId && p.feeders.find((f) => f.feedsBoardId === b.id && f.boardId === b.upstreamId), r(sm.faultKA, 1), r(sm.currentA, 1), r(sm.voltagePct, 2), e.text, e.conductor?.text];
  }
  return undefined;
}

/** What a load schedule sheet prints: the panel, its ways and couplers, and the loads and demands from the boards below. */
function scheduleKey(p: Project, set: DrawingSet, s: DrawingSheet): { boards: unknown[]; feeders: unknown[] } {
  if (isSubstationSheet(s)) return { boards: [substationSchedule(p, set)], feeders: [] };
  const r = (v: number, d: number) => (Number.isFinite(v) ? +v.toFixed(d) : null);
  const b = p.boards.find((x) => x.id === s.boards[0]);
  if (!b) return { boards: [], feeders: [] };
  const ways = p.feeders.filter((f) => f.boardId === b.id), sm = boardSummary(p, b);
  const load = (x: Board) => { const t = panelSummary(p, x), c = connectedPhaseKw(p, x.id); return [x.id, x.name, r(c.R, 2), r(c.Y, 2), r(c.B, 2), r(t.mdlKw, 2), r(t.aggregateKw ?? 0, 2)]; };
  return {
    boards: [b, load(b), r(sm.demandKva, 0), r(sm.currentA, 0), r(sm.faultKA, 1), r(sm.voltagePct, 2), sheetOfBoard(set).get(b.id)?.number, ...ways.flatMap((f) => { const to = p.boards.find((x) => x.id === f.feedsBoardId); return to ? [load(to)] : []; })],
    feeders: [p.feeders.filter((f) => f.feedsBoardId === b.id), ways, (p.ties ?? []).filter((t) => t.a === b.id || t.b === b.id),
      (p.busRisers ?? []).filter((x) => x.sourceBoardId === b.id).map((x) => { const z = sizeRiser(p, x); return [x.id, x.name, z.type?.ratingA, z.feederBreakerA, r(z.designA, 0), r(z.demandKw, 2), r(z.lengthM, 1), z.diversity]; })]
  };
}

/** What a system sheet prints from the whole project (fingerprint version 5). */
function wholeValues(p: Project, d: Project): unknown {
  const r = (v: number, dp: number) => (Number.isFinite(v) ? +v.toFixed(dp) : null);
  const ids = new Set(d.boards.map((b) => b.id));
  return [d.boards.map((b) => { const sm = boardSummary(p, b); return [b.id, r(sm.faultKA, 1), r(sm.connectedKw, 1), r(sm.demandKw, 1)]; }),
    (p.busRisers ?? []).filter((x) => x.sourceBoardId && ids.has(x.sourceBoardId)).map((x) => { const z = sizeRiser(p, x); return [x.id, x.name, z.type?.ratingA, z.feederBreakerA, r(z.designA, 0)]; })];
}

/** Fingerprint of what a sheet draws (its panels, their circuits and the
 * values on them) — compared with the one stored when it was issued. An
 * issued sheet is fingerprinted at the version it was issued with. */
export function sheetHash(p: Project, set: DrawingSet, s: DrawingSheet): string {
  const v = s.issuedHash ? s.issuedHashV ?? 1 : SHEET_HASH_V;
  // The MV overview prints the MV side, each main board's name and sheet, and the RMU and transformer schedules.
  const mv = isMvView(s), mains = mv ? p.boards.filter((b) => !b.upstreamId) : [];
  const d = mv ? { boards: mains.map((b) => [b.id, b.sourceKva, b.sourceImpedancePct, b.vectorGroup, b.rmu, b.substation, !!b.supply]), feeders: [mainSheetNos(p, set), p.voltageV] }
    : s.kind === 'board' ? { boards: p.boards.filter((b) => b.id === s.boards[0]), feeders: p.feeders.filter((f) => f.boardId === s.boards[0]) }
    : s.kind === 'schedule' ? scheduleKey(p, set, s)
    : s.kind === 'legend' ? { boards: p.boards.map((b) => [b.id, b.kind, b.sourceKva, b.standby, b.pmu, b.spd, b.protection, b.instruments, b.existing, ...(b.incomerShows ? [b.incomerShows] : [])]), feeders: [p.feeders.map((f) => [f.id, f.device, f.loadType, f.starter, f.rcdMa, f.kwhMeter, f.localIsolator, f.cableType, f.existing]), p.drawing?.notes, p.drawing?.abbreviations] }
    : s.kind === 'earthing' ? { boards: p.boards.filter((b) => !b.upstreamId).map((b) => [b.id, b.sourceKva, b.rmu, b.vectorGroup]), feeders: [p.earthingPlan] }
    : s.kind === 'earthRiser' || s.kind === 'earthFloor' ? { boards: p.boards.map((b) => [b.id, b.upstreamId, b.level, b.kind, b.ratedCurrentA, ...(b.earthRiser ? [b.earthRiser] : [])]), feeders: [p.feeders.filter((f) => f.feedsBoardId).map((f) => [f.feedsBoardId, f.cores, f.cableCsaMm2, f.lengthM, f.cpcMm2]), p.earthingPlan, p.earthPitIds, p.building] }
    : s.kind === 'riser' ? { boards: p.boards.map((b) => [b.id, b.upstreamId, b.level, b.ratedCurrentA, b.sourceKva, b.standby, ...(s.riserStyle ? [b.kind, b.incomerDevice, b.busbarMaterial] : [])]), feeders: [p.feeders.filter((f) => f.feedsBoardId).map((f) => [f.feedsBoardId, f.cores, f.cableCsaMm2, f.lengthM, f.parallel, f.cableType, ...(s.riserStyle ? [f.breakerRatingA, f.breakerIcuKa, f.breakerType] : [])]), p.busRisers, p.building, s.riserStyle, ...(s.riserStyle === 'byLevel' ? [set.riserBreaks?.[s.buildingId ?? '']] : [])] }
    : sheetProject(p, set, s);
  const extra = v >= 3 && s.kind === 'plan' ? planValues(p, s) : v >= 2 ? shownValues(p, s) : undefined;
  // The MV ring as the sheet prints it (only where it is drawn: other sheets keep their hash).
  const ring = v >= 4 && s.kind === 'system' ? mvSheetKey(p, mv ? mains : (d as Project).boards) : undefined;
  const all = v >= 5 && s.kind === 'system' && !mv ? wholeValues(p, d as Project) : undefined;
  // A sheet that draws a transformer also draws its grid source and RMU (only where they are set: older sheets keep their hash).
  const hv = mv || ((p.gridSources?.length || p.rmus?.length) && (d.boards as unknown[]).some((b) => !!b && typeof b === 'object' && !Array.isArray(b) && !(b as Board).upstreamId && !!(b as Board).sourceKva));
  // The floors and loads of a busbar riser drawn going up (only such sheets: the others keep their hash).
  const up = v >= 5 && s.kind === 'system' && !mv ? riserBoardOf(p, set, s, d as Project) : undefined;
  const on = v >= 7 && s.kind === 'system' && !mv && p.ties?.length ? new Set((d as Project).boards.map((b) => b.id)) : undefined;
  const couplers = on && p.ties!.filter((t) => on.has(t.a) || on.has(t.b)).map((t) => { const g = interlockOfTie(p, t.id); return [t, g && [g.id, g.closed, g.of]]; });
  const standbys = mv ? p.standbyTxs : s.kind === 'system' ? (d as Project).standbyTxs : undefined;
  // DBs drawn one by one that would be one symbol (only such sheets: the others keep their hash).
  const openKeys = new Set(s.kind === 'system' && !mv ? p.drawing?.openDbs : undefined);
  const openDbs = openKeys.size ? [...new Set((d as Project).boards.filter((b) => b.typical).map(dbGroupKey))].filter((k) => openKeys.has(k)) : [];
  // The boards it stands for, with what the list says of each (only such sheets: the others keep their hash).
  const same = s.kind === 'system' && !mv ? typicalSheets(p, set).get(s.id)?.ids.flatMap((id) => p.boards.filter((b) => b.id === id)) : undefined;
  const typical = same?.map((b) => { const sm = boardSummary(p, b); return [b.id, b.level, b.upstreamId, phasesOfWays(p, b.id), p.feeders.find((f) => f.feedsBoardId === b.id)?.lengthM, +sm.faultKA.toFixed(1), +sm.voltagePct.toFixed(1)]; });
  // The equal boards a schedule names (only such sheets).
  const shared = s.kind === 'schedule' || (s.kind === 'board' && s.schedule) ? sharedSchedules(p, set).get(s.id) : undefined;
  const txt = JSON.stringify([d.boards, d.feeders, ...(shared ? [{ shared }] : []), ...(typical ? [{ typical }] : []), ...(openDbs.length ? [{ openDbs }] : []), ...(up ? [riserSheetKey(p, up), ...(v >= 6 ? [cableFedFloors(p, up)] : [])] : []), ...(hv ? [[p.gridSources ?? null, p.rmus ?? null, ...(p.mvLinks?.length ? [p.mvLinks, !!p.mvLinksParallel] : [])]] : []), ...(standbys?.length ? [{ standbyTxs: standbys }] : []), ...(couplers?.length ? [{ couplers, tiesTo: tiesOffSheet(p, set, s).tiesTo }] : []), s.title, s.size, ...(s.arrangement ? [`arrangement ${s.arrangement}`] : []), s.tags, s.notes, s.clouds, s.arrows, s.markups, ...(s.part !== undefined ? [s.part] : []), ...(extra !== undefined ? [extra] : []), ...(s.schedule ? ['schedule'] : []), ...(s.tables?.length ? [s.tables] : []), ...(ring !== undefined ? [ring] : []), ...(all !== undefined ? [all] : []), ...(s.view ? [s.view] : [])]); // part / extra / schedule / tables / ring / view only where set: older sheets keep their hash
  let h = 2166136261;
  for (let i = 0; i < txt.length; i++) { h ^= txt.charCodeAt(i); h = Math.imul(h, 16777619); }
  return (h >>> 0).toString(36);
}

export interface SheetCheck { level: 'bad' | 'warn'; text: string; sheetId?: string; boardId?: string }

/** Before publishing: panels on no sheet, empty sheets, missing title
 * block details, sheets changed since their last issue, failing circuits.
 * (Crowded sheets are found when the sheets are drawn.) */
export function sheetChecks(p: Project, set: DrawingSet, failing: { feederId: string; boardId: string; status: string }[] = []): SheetCheck[] {
  const out: SheetCheck[] = [];
  if (!set.sheets.length) return [{ level: 'bad', text: 'No sheets yet — add one with + or Split by panels.' }];
  const drawn = new Set([...set.sheets.filter((s) => s.kind === 'system').flatMap((s) => s.boards), ...boardsByTypical(p, set).keys()]);
  for (const b of p.boards) if (!drawn.has(b.id)) {
    const db = (b.kind ?? (b.upstreamId ? 'DB' : 'MDB')) === 'DB';
    out.push({ level: db ? 'warn' : 'bad', text: db ? `${b.id} is on no sheet (shown only as an outgoing way “To ${b.id}”)` : `${b.id} is on no sheet`, boardId: b.id });
  }
  // Load schedules, one line for all of them.
  if (set.sheets.some((s) => s.kind === 'system')) {
    const need = missingSchedules(p, set), none = [...(need.substation ? ['the substation'] : []), ...need.boards];
    if (none.length) out.push({ level: 'warn', text: `No load schedule in the set for ${none.slice(0, 6).join(', ')}${none.length > 6 ? ` and ${none.length - 6} more` : ''} — add with + New sheet → Missing load schedules` });
  }
  for (const s of set.sheets) if (!drawable(s)) out.push({ level: 'bad', text: `${s.number}: no panels on the sheet`, sheetId: s.id });
  const d = p.drawing ?? {}, info = p.info ?? {}, pp = p.params ?? {};
  const missing = [
    !(d.company || info.consultant) && 'company / consultant',
    !info.owner && 'owner / client',
    !(pp.drawnBy || d.drawnBy || set.sheets.every((s) => s.drawnBy)) && 'drawn by',
    !(pp.checkedBy || d.checkedBy || set.sheets.every((s) => s.checkedBy)) && 'checked by'
  ].filter(Boolean);
  if (missing.length) out.push({ level: 'warn', text: `Title block: ${missing.join(', ')} not filled in` });
  for (const s of set.sheets) {
    const layout = layoutChanged(p, set, s);
    if (layout) out.push({ level: 'warn', text: `${s.number} is drawn in the new layout, not as it was issued (Rev ${sheetRev(s) || '—'}) — ${s.markups?.length ? 'check that its markups are still in place, then ' : ''}issue a new revision`, sheetId: s.id });
    else if (s.issuedHash && s.issuedHash !== sheetHash(p, set, s)) out.push({ level: 'warn', text: `${s.number} changed since it was issued (Rev ${s.rev ?? '—'}) — issue a new revision`, sheetId: s.id });
  }
  // Cross-sheet references that point nowhere. (A panel on an overview and its own sheet is normal;
  // references go to the first sheet that draws it.)
  for (const sh of set.sheets) {
    const { outgoing, incoming } = sheetRefs(p, set, sh);
    for (const r of outgoing) if (!r.sheet) out.push({ level: 'warn', text: `${sh.number}: “To ${r.boardId}” has no sheet to point to — ${r.boardId} is on no sheet`, sheetId: sh.id, boardId: r.boardId });
    for (const r of incoming) if (!r.sheet) out.push({ level: 'warn', text: `${sh.number}: “From ${r.boardId}” has no sheet to point to — ${r.boardId} is on no sheet`, sheetId: sh.id, boardId: r.boardId });
  }
  for (const buildingId of new Set(set.sheets.filter((s) => s.kind === 'riser' && s.riserStyle === 'byLevel' && s.buildingId).map((s) => s.buildingId!))) {
    const b = p.building?.buildings.find((x) => x.id === buildingId);
    if (!b) continue;
    const need = dbRiserTitles({ ...p, drawingSet: set }, buildingId).length;
    const parts = new Set(set.sheets.filter((s) => s.kind === 'riser' && s.riserStyle === 'byLevel' && s.buildingId === buildingId).map((s) => s.part ?? 0));
    if (parts.size !== need || [...parts].some((x) => x >= need)) out.push({ level: 'warn', text: `${b.name}: the DB riser now needs ${need} sheet(s), the set has ${parts.size} — add it again from Drawings to add the missing ones; remove extra sheets` });
  }
  const earthing = set.sheets.filter((s) => s.kind === 'earthing');
  if (earthing.length) {
    const need = earthingSheetCount(p, set), parts = new Set(earthing.map((s) => s.part ?? 0));
    if (parts.size !== need || [...parts].some((x) => x >= need)) out.push({ level: 'warn', text: `The earthing schematic now needs ${need} sheet(s), the set has ${parts.size} — add it again from Drawings to add the missing ones; remove extra sheets` });
  }
  for (const g of earthSheetGaps(p, set)) {
    const name = p.building?.buildings.find((b) => b.id === g.buildingId)?.name ?? g.buildingId, what = g.kind === 'earthRiser' ? 'earthing riser diagram' : 'floor earthing';
    out.push({ level: 'warn', text: `${name}: the ${what} now needs ${g.need} sheet(s), the set has ${g.have} — add it again from Drawings to add the missing ones; remove extra sheets` });
  }
  const noLevel = boardsWithoutLevel(p);
  if (noLevel.length) out.push({ level: 'warn', text: `${noLevel.length} panel(s) have no level (Building information): ${noLevel.slice(0, 6).map((b) => b.id).join(', ')}${noLevel.length > 6 ? ' …' : ''}`, boardId: noLevel[0].id });
  const onSheets = failing.filter((f) => drawn.has(f.boardId));
  const bad = onSheets.filter((f) => f.status === 'fail').length, warn = onSheets.filter((f) => f.status === 'warn').length;
  if (bad) out.push({ level: 'bad', text: `${bad} circuit(s) fail a check (cable, breaker or voltage drop) — they print in red` });
  if (warn) out.push({ level: 'warn', text: `${warn} circuit(s) need checking` });
  return out;
}

/** Sheet templates: paper size, cable text, values printed, notes, status,
 * scale — applied to new or existing sheets. Kept on this computer and in
 * the database Library.json. */
export interface SheetTemplate { id: string; name: string; size: DrawingSheet['size']; cableLabels?: DrawingSheet['cableLabels']; tags?: DrawingSheet['tags']; notes?: string[]; status?: string; scale?: string }
const TPL = 'lvds.sheetTemplates';
export function loadSheetTemplates(): SheetTemplate[] { try { return JSON.parse(localStorage.getItem(TPL) ?? '[]'); } catch { return []; } }
export function saveSheetTemplates(list: SheetTemplate[]): void {
  try { localStorage.setItem(TPL, JSON.stringify(list)); } catch { /* storage blocked */ }
  void pushLibrary();
}
export const templateFromSheet = (s: DrawingSheet, name: string): SheetTemplate => ({ id: `st-${Date.now().toString(36)}`, name, size: s.size, cableLabels: s.cableLabels, tags: s.tags, notes: s.notes, status: s.status, scale: s.scale });
export const applyTemplate = (s: DrawingSheet, t: SheetTemplate): DrawingSheet => ({ ...s, size: t.size, cableLabels: t.cableLabels, tags: t.tags, notes: t.notes, status: t.status ?? s.status, scale: t.scale ?? s.scale });

/** A new system sheet with these panels (e.g. a selected panel and its branch). */
export function addSheet(set: DrawingSet, boards: string[], title: string): { set: DrawingSet; id: string } {
  const id = `sh-${Date.now().toString(36)}`;
  return { id, set: renumber({ ...set, sheets: [...set.sheets, { id, number: '', title, kind: 'system', boards, size: 'auto', status: startStatus(set) }] }) };
}

/** Moves a panel to another sheet (Design: drag it into that sheet's
 * outline): off every other SLD sheet, onto this one in supply order. */
export function movePanelToSheet(set: DrawingSet, boardId: string, sheetId: string, supplyOrder: string[]): DrawingSet {
  return {
    ...set,
    sheets: set.sheets.map((s) => {
      if (s.kind !== 'system') return s;
      if (s.id === sheetId) return s.boards.includes(boardId) ? s : { ...s, boards: supplyOrder.filter((id) => id === boardId || s.boards.includes(id)) };
      return s.boards.includes(boardId) ? { ...s, boards: s.boards.filter((b) => b !== boardId) } : s;
    })
  };
}
