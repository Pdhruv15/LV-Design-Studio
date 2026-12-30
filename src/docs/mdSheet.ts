import { dutyOf, fireLoad } from '../calc/circuitDuty';
import { boardLocation } from '../model/levels';
import { cables } from '../calc/cableTable';
import { builtUpAreaOf } from '../calc/building';
import { breakerTypeOf, cpcOf } from '../calc/earthing';
import { calculatedLevelCell, runsOf } from '../calc/electrical';
import { isScheduleCircuit } from '../calc/loadSchedule';
import { applyRecommendation, breakerRatings, recommend } from '../calc/sizing';
import { CABLE_TYPES, incomerDeviceOf, type Board, type Feeder, type MeterType, type Project, type SpareWay, type SwitchDevice } from '../types';
import { isDbBoard, spareLabel, spareWaysOf, updateSpareWay, type SparePatch } from '../model/spareWays';
import { roleOf } from '../model/emergency';
import { cableTypeOf } from '../model/cableTypes';
import { txTags } from '../model/transformers';
import { supplyAuthorityOf } from '../model/designReference';
import { cellName, parseCount, parsePositive, STYLE, type SheetEdit, type SheetModel } from './sheet';
import { add, connectedPhaseKw, feederConnected, panelDf, panelSummary, runningPhaseKw, sum, ZERO } from '../calc/panelDemand';
import { groupBoardWays, type RiserTapOffItem, type RiserWayGroup } from '../model/boardRiserWays';

export { connectedPhaseKw, panelDf, panelSummary };

/** "Details of connected load, maximum demand & kWh metering" — the
 * authority form for a meter cabinet, MDB, SMDB or MCC: its incomer, then
 * every outgoing feeder (to boards or equipment) with cable, connected load
 * per phase, TCL, MDL and proposed kWh meter. Loads come from everything
 * below each feeder, down to the DB load schedules. Only an equipment
 * feeder's own TCL can be typed: it is that feeder's load. */

export type MdColKey =
  | 'name' | 'sptp' | 'ACB' | 'MCCB' | 'ISOL' | 'fault' | 'cores' | 'type' | 'size' | 'ecc' | 'length'
  | 'R' | 'Y' | 'B' | 'tcl' | 'mdl' | '1-PH' | '3-PH' | 'CT' | 'remarks';

export type MdRow =
  | { type: 'incomer'; feeder?: Feeder }
  | { type: 'label' }
  | { type: 'feeder'; feeder: Feeder; toBoard?: Board }
  /** A busbar riser grouped as one outgoing way on its source board. */
  | { type: 'riser'; group: RiserWayGroup }
  /** A read-only tap-off breakdown row shown when a riser way is expanded on screen (never adds to totals). */
  | { type: 'riserTap'; group: RiserWayGroup; tapOff: RiserTapOffItem; isLast: boolean }
  /** A spare breaker or a space on the panel. */
  | { type: 'way'; way: SpareWay }
  /** The blank line at the end of the form. */
  | { type: 'spare' };

export interface MdSheetOptions {
  /** Riser IDs expanded on screen to show their read-only tap-off sub-rows. */
  expandedRisers?: ReadonlySet<string>;
  /** 'screen' shows Ib in remarks and mixed-case riser name; 'print' (default, Excel/PDF) shows "See Note n". */
  mode?: 'screen' | 'print';
}

export interface MdSheet extends SheetModel {
  board: Board;
  keys: MdColKey[];
  rows: MdRow[];
  totals: string[];
  /** Header and footer fields of the form. */
  form: {
    title: string;
    /** The form has the proposed kWh meter columns and legend. */
    metering: boolean;
    project: string;
    area: string;
    completion: string;
    owner: string;
    consultant: string;
    plotNo: string;
    boardLine: string; // e.g. "MDB-V4A (FED FROM METER CABINET)"
    location: string;
    connectedTo: string[]; // "MDB CONNECTED TO: …", "DB's CONNECTED TO: …"
    demandFactor: number;
    maxDemandKw: number;
    totalConnectedKw: number;
    builtUpArea: string;
    contractor: string;
    tel: string;
    fax: string;
    /** Footnotes for busbar riser outgoing ways ("Note 1: ..."); empty when the board feeds no busbar riser. */
    notes: string[];
  };
}

export const deviceOf = (f: Feeder): SwitchDevice => f.device ?? (breakerTypeOf(f) === 'ACB' ? 'ACB' : 'MCCB');

/** Meter suggested by the form's own legend: (1) 1-phase up to 60 A,
 * (2) 3-phase up to 125 A, otherwise CT metering. */
export function suggestedMeter(ratingA: number, threePhase: boolean): MeterType {
  if (!threePhase && ratingA <= 60) return '1-PH';
  return ratingA <= 125 ? '3-PH' : 'CT';
}

/** Boards that get this form: any board with outgoing feeders that are not
 * DB load schedule circuits. */
export const hasMdSheet = (project: Project, boardId: string) =>
  project.feeders.some((f) => f.boardId === boardId && !isScheduleCircuit(f));

const kw = (v: number) => v.toFixed(2);

/** An outgoing feeder whose TCL is its own load (typed here), not what a
 * panel below draws. Generation and capacitor banks have no connected load. */
const ownLoad = (row: MdRow | undefined): row is { type: 'feeder'; feeder: Feeder } =>
  row?.type === 'feeder' && !row.toBoard && !row.feeder.generation && !row.feeder.kvar && row.feeder.loadType !== 'capacitor';

/** Authority form titles, by panel type (the DEWA submission table). */
export const MD_TITLE_METERING = 'DETAILS OF CONNECTED LOAD, MAX. DEMAND & kWh METERING';
export const MD_TITLE = 'DETAILS OF CONNECTED LOAD / MAX. DEMAND';
const METERING_ROLES = new Set(['MC', 'LV-ACB', 'MDB', 'LV-MDB', 'EMDB', 'LV-EMDB']);

/** The form a panel gets: with kWh metering for the substation-side and main
 * boards (LV ACB, LV MDB, EMDB, LV EMDB, any board fed from the authority);
 * connected load / maximum demand only for SMDB, ESMDB, MCC, EMCC and the rest. */
export function mdFormOf(project: Project, board: Board): { title: string; metering: boolean } {
  const metering = !board.upstreamId || METERING_ROLES.has(roleOf(project, board));
  return { title: metering ? MD_TITLE_METERING : MD_TITLE, metering };
}

/** The transformer a main board's form names as its supply: where the project has no authority to name ("AUTHORITY"). */
export const ownTransformer = (project: Project, board: Board): string | undefined =>
  board.sourceKva && supplyAuthorityOf(project) === 'AUTHORITY' ? txTags(project).get(board.id) : undefined;

export function buildMdSheet(project: Project, boardId: string, opts?: MdSheetOptions): MdSheet {
  const board = project.boards.find((b) => b.id === boardId)!;
  const authority = supplyAuthorityOf(project);
  const tx = ownTransformer(project, board);
  const upstream = board.upstreamId ? project.boards.find((b) => b.id === board.upstreamId) : undefined;
  const incomer = project.feeders.find((f) => f.feedsBoardId === boardId && f.boardId === board.upstreamId);
  const outgoing = project.feeders.filter((f) => f.boardId === boardId && !isScheduleCircuit(f));
  const grouped = groupBoardWays(project, boardId);
  const df = panelDf(project, board);
  const { title, metering } = mdFormOf(project, board);
  const sizes = cables().map((c) => String(c.csaMm2));
  const ratings = breakerRatings().map(String);

  const keys: MdColKey[] = ['name', 'sptp', 'ACB', 'MCCB', 'ISOL', 'fault', 'cores', 'type', 'size', 'ecc', 'length', 'R', 'Y', 'B', 'tcl', 'mdl', ...(metering ? ['1-PH', '3-PH', 'CT'] as const : []), 'remarks'];
  const at = (k: MdColKey) => keys.indexOf(k);
  const titles: Record<MdColKey, string> = {
    name: 'CIRCUIT/FEEDER SMDB/ DB NO.', sptp: 'SP/ TP', ACB: 'ACB', MCCB: 'MCCB', ISOL: 'ISOL', fault: 'FAULT DUTY kA',
    cores: 'NO. OF CORES: 1C/2C/4C', type: 'TYPE: XLPE/PVC/SWA', size: 'SIZE', ecc: 'ECC SIZE 1C mm2', length: 'LENGTH OF CABLE (Mtrs)',
    R: 'R-PH kW', Y: 'Y-PH kW', B: 'B-PH kW', tcl: 'TOTAL CONNECTED /INSTALLED LOAD (TCL) Kw', mdl: 'MAXIMUM DEMAND/ OPERATIONAL LOAD (MDL) Kw',
    '1-PH': '1-PH (1)', '3-PH': '3-PH (2)', CT: 'LV/HV-CT (3)', remarks: 'REMARKS'
  };
  const widths: Partial<Record<MdColKey, number>> = { name: 190, type: 104, remarks: 150, tcl: 84, mdl: 84, cores: 64, length: 64 };

  const rows: MdRow[] = [{ type: 'incomer', feeder: incomer }, { type: 'label' }];
  for (const entry of grouped.ways) {
    if (entry.kind === 'feeder') {
      rows.push({ type: 'feeder', feeder: entry.feeder, toBoard: entry.toBoard });
    } else {
      rows.push({ type: 'riser', group: entry.group });
      if (opts?.expandedRisers?.has(entry.group.riser.id)) {
        entry.group.tapOffs.forEach((tapOff, idx) => {
          rows.push({ type: 'riserTap', group: entry.group, tapOff, isLast: idx === entry.group.tapOffs.length - 1 });
        });
      }
    }
  }
  if (!isDbBoard(board)) for (const w of spareWaysOf(board)) rows.push({ type: 'way', way: w });
  rows.push({ type: 'spare' });

  const blank = () => keys.map((): string | number => '');
  const cableCells = (line: (string | number)[], f: Feeder) => {
    line[at('sptp')] = f.cores >= 3 ? 'TP' : 'SP';
    line[at(deviceOf(f))] = f.breakerRatingA;
    line[at('fault')] = f.breakerIcuKa;
    line[at('cores')] = `${f.cores}C`;
    line[at('type')] = f.cableType ?? cableTypeOf(project, f).value;
    line[at('size')] = runsOf(f) > 1 ? `${runsOf(f)}x${f.cableCsaMm2}` : f.cableCsaMm2;
    line[at('ecc')] = cpcOf(f);
    line[at('length')] = f.lengthM;
  };

  let total = ZERO, totalMdl = 0;
  const onlyFire = sum(runningPhaseKw(project, boardId)) < 1e-9; // its own form gives the fire-only loads as its demand
  const mdlOf = (f: Feeder, toBoard?: Board): number =>
    sum(toBoard ? runningPhaseKw(project, toBoard.id) : dutyOf(f) === 'always' ? feederConnected(f) : ZERO) * df
    + (onlyFire ? (toBoard ? fireLoad(project, toBoard.id).p : dutyOf(f) === 'fire' ? f.loadKw : 0) : 0);
  const meters: Record<MeterType, number> = { '1-PH': 0, '3-PH': 0, CT: 0 };
  const merges: Record<string, [number, number]> = {};
  const data = rows.map((row, y) => {
    const line = blank();
    if (row.type === 'label') {
      line[0] = 'OUT GOING';
      merges[cellName(0, y)] = [keys.length, 1];
      return line;
    }
    if (row.type === 'spare') return line;
    if (row.type === 'way') {
      const w = row.way;
      line[at('name')] = spareLabel(w);
      if (w.kind === 'space') { line[at('remarks')] = w.remarks ?? ''; return line; }
      line[at('sptp')] = w.phase === 'RYB' ? 'TP' : 'SP';
      line[at(w.device ?? (w.ratingA > 1600 ? 'ACB' : 'MCCB'))] = w.ratingA;
      if (w.icuKa) line[at('fault')] = w.icuKa;
      for (const k of ['R', 'Y', 'B', 'tcl', 'mdl'] as const) line[at(k)] = kw(0);
      line[at('remarks')] = w.remarks ?? '';
      return line;
    }
    if (row.type === 'incomer') {
      line[at('name')] = 'INCOMER';
      if (row.feeder) {
        cableCells(line, row.feeder);
        const m = row.feeder.kwhMeter;
        if (m && metering) { line[at(m)] = 1; meters[m]++; }
        return line;
      }
      const s = board.supply ?? {};
      const rating = s.ratingA ?? board.ratedCurrentA;
      line[at('sptp')] = 'TP';
      // Its own incomer as the SLD draws it, unless the supply names one.
      const own = incomerDeviceOf(board), device: SwitchDevice = s.device ?? (own === 'ACB' || own === 'ISOL' ? own : 'MCCB');
      if (rating) line[at(device)] = rating;
      if (!s.faultKa && device !== 'ISOL' && board.incomerBreaker?.icuKa) line[at('fault')] = board.incomerBreaker.icuKa;
      else if (s.faultKa) line[at('fault')] = s.faultKa;
      else if (!board.sourceKva && calculatedLevelCell(project, board)) { const c = calculatedLevelCell(project, board)!; line[at('fault')] = c.cell; line[at('remarks')] = c.remark; }
      line[at('cores')] = s.cable ?? `BY ${s.fedFrom ?? tx ?? authority}`;
      merges[cellName(at('cores'), y)] = [3, 1];
      line[at('ecc')] = s.ecc ?? '';
      const m = s.meter ?? (rating ? suggestedMeter(rating, true) : undefined);
      if (m && metering) { line[at(m)] = 1; meters[m]++; }
      return line;
    }
    if (row.type === 'riser') {
      const g = row.group;
      total = add(total, g.phases);
      totalMdl += g.mdlKw;
      line[at('name')] = opts?.mode === 'screen'
        ? g.riser.name
        : `${g.riser.name.toUpperCase()} (${g.tapOffCount} TAP-OFF${g.tapOffCount === 1 ? '' : 'S'})`;
      line[at('sptp')] = 'TP';
      if (g.breakerRatingA !== undefined) line[at(g.breakerDevice)] = g.breakerRatingA;
      if (g.faultKa !== undefined) line[at('fault')] = g.faultKa;
      line[at('cores')] = g.buswayText;
      merges[cellName(at('cores'), y)] = [4, 1];
      line[at('length')] = Number(g.lengthM.toFixed(1));
      line[at('R')] = kw(g.phases.R);
      line[at('Y')] = kw(g.phases.Y);
      line[at('B')] = kw(g.phases.B);
      line[at('tcl')] = kw(g.tclKw);
      line[at('mdl')] = kw(g.mdlKw);
      if (metering) {
        const rm: Record<MeterType, number> = { '1-PH': 0, '3-PH': 0, CT: 0 };
        for (const t of g.tapOffs) if (t.feeder.kwhMeter) rm[t.feeder.kwhMeter]++;
        (['1-PH', '3-PH', 'CT'] as MeterType[]).forEach((m) => {
          if (rm[m]) { line[at(m)] = rm[m]; meters[m] += rm[m]; }
        });
      }
      line[at('remarks')] = opts?.mode === 'screen' ? `Ib ${g.designA.toFixed(1)} A` : `See Note ${g.noteIndex}`;
      return line;
    }
    if (row.type === 'riserTap') {
      // Read-only tap-off sub-row: never adds to total or meters (already counted in the riser row above).
      const t = row.tapOff;
      line[at('name')] = `${row.isLast ? '└─ ' : '├─ '}${t.floorLabel} · ${t.boardSummaryLabel}`;
      cableCells(line, t.feeder);
      line[at('R')] = kw(t.phases.R);
      line[at('Y')] = kw(t.phases.Y);
      line[at('B')] = kw(t.phases.B);
      line[at('tcl')] = kw(t.tclKw);
      line[at('mdl')] = kw(t.mdlKw);
      if (t.feeder.kwhMeter && metering) line[at(t.feeder.kwhMeter)] = 1;
      line[at('remarks')] = `${t.tapOffA !== undefined ? `${t.tapOffA} A tap-off · ` : ''}Ib ${t.currentA.toFixed(1)} A`;
      return line;
    }
    const f = row.feeder;
    const p = row.toBoard ? connectedPhaseKw(project, row.toBoard.id) : feederConnected(f);
    total = add(total, p);
    const mdl = mdlOf(f, row.toBoard);
    totalMdl += mdl;
    line[at('name')] = row.toBoard ? `${row.toBoard.id} (${row.toBoard.name.toUpperCase()})` : (f.name || f.id).toUpperCase();
    cableCells(line, f);
    line[at('R')] = kw(p.R);
    line[at('Y')] = kw(p.Y);
    line[at('B')] = kw(p.B);
    line[at('tcl')] = kw(sum(p));
    line[at('mdl')] = kw(mdl);
    if (f.kwhMeter && metering) { line[at(f.kwhMeter)] = 1; meters[f.kwhMeter]++; }
    const duty = row.toBoard ? 'always' : dutyOf(f);
    line[at('remarks')] = f.remarks ?? (opts?.mode === 'screen' || duty === 'always' ? '' : duty === 'fire' ? 'FIRE ONLY' : 'STANDBY UNIT');
    return line;
  });

  const totals = keys.map(() => '');
  totals[at('length')] = 'TOTAL PER PHASE';
  totals[at('R')] = kw(total.R);
  totals[at('Y')] = kw(total.Y);
  totals[at('B')] = kw(total.B);
  totals[at('tcl')] = kw(sum(total));
  totals[at('mdl')] = kw(totalMdl);
  if (metering) (['1-PH', '3-PH', 'CT'] as MeterType[]).forEach((m) => (totals[at(m)] = meters[m] ? String(meters[m]) : ''));

  const editable = (y: number, x: number): boolean => {
    const row = rows[y];
    const k = keys[x];
    if (!row || !k || row.type === 'label' || row.type === 'spare' || row.type === 'riser' || row.type === 'riserTap') return false;
    // A spare takes its breaker, fault duty and remarks; a space only remarks.
    if (row.type === 'way') return k === 'remarks' || (row.way.kind === 'spare' && ['ACB', 'MCCB', 'ISOL', 'fault'].includes(k));
    if (k === 'tcl') return ownLoad(row);
    if (['sptp', 'R', 'Y', 'B', 'mdl'].includes(k)) return false;
    if (row.type === 'incomer') {
      if (row.feeder) return k !== 'name';
      return ['ACB', 'MCCB', 'ISOL', 'fault', 'cores', 'ecc', '1-PH', '3-PH', 'CT'].includes(k);
    }
    return k !== 'name' || !row.toBoard; // a panel's name is the board's
  };

  const styles: Record<string, string> = {};
  rows.forEach((row, y) => keys.forEach((k, x) => {
    const name = cellName(x, y);
    if (row.type === 'label') styles[name] = STYLE.label;
    else if (row.type === 'spare') styles[name] = STYLE.muted;
    else styles[name] = editable(y, x) ? STYLE.input : STYLE.calc;
    if ((row.type === 'incomer' || row.type === 'way' || row.type === 'riser') && k === 'name') styles[name] += ';font-weight:700';
  }));

  const kids = outgoing.filter((f) => f.feedsBoardId).map((f) => f.feedsBoardId!);
  const supplyName = upstream ? upstream.id : board.supply?.fedFrom ? `${board.supply.fedFrom} METER CABINET` : tx ?? `${authority} METER CABINET`;
  const info = project.info ?? {};
  const groups = [
    { title: '', colspan: 2 },
    { title: 'RATING (AMPS)', colspan: 3 },
    { title: '', colspan: 1 },
    { title: 'CABLE SIZE, TYPE & No.OF CORES', colspan: 3 },
    { title: '', colspan: 2 },
    { title: 'CONNECTED LOAD kW', colspan: 3 },
    { title: '', colspan: 2 },
    ...(metering ? [{ title: 'PROPOSED TYPE & No OF kWh METER', colspan: 3 }] : []),
    { title: '', colspan: 1 }
  ];

  const sheet: MdSheet = {
    board,
    keys,
    rows,
    data,
    merges,
    groups,
    totals,
    styles,
    editable,
    freezeColumns: 1,
    cols: keys.map((k) => ({
      title: titles[k],
      width: widths[k] ?? 58,
      input: true,
      align: k === 'name' || k === 'remarks' ? 'left' : 'center',
      wrap: k === 'name' || k === 'remarks',
      source: k === 'size' ? undefined : k === 'ecc' ? sizes : k === 'cores' ? ['2C', '3C', '4C'] : k === 'type' ? CABLE_TYPES : ['ACB', 'MCCB', 'ISOL'].includes(k) ? ratings : undefined
    })),
    shape: JSON.stringify([keys, rows.map((r) => (r.type === 'feeder' ? r.feeder.id : r.type === 'way' ? `way:${r.way.id}:${r.way.kind}` : r.type === 'riser' ? `riser:${r.group.riser.id}` : r.type === 'riserTap' ? `riserTap:${r.group.riser.id}:${r.tapOff.feeder.id}` : r.type)), merges]),
    form: {
      title,
      metering,
      project: project.name,
      area: info.area ?? '',
      completion: info.plannedCompletion ?? '',
      owner: info.owner ?? '',
      consultant: info.consultant ?? '',
      plotNo: info.plotNo ?? '',
      boardLine: `${board.id} (FED FROM ${upstream ? upstream.id : board.supply?.fedFrom ?? tx ?? authority})`,
      location: boardLocation(project, board),
      connectedTo: [`${board.kind ?? (upstream ? 'SMDB' : 'MDB')} CONNECTED TO: ${supplyName}`, ...(kids.length ? [`DB's CONNECTED TO: ${board.id}`] : [])],
      demandFactor: Math.abs(totalMdl - sum(total) * df) < 1e-6 ? df : Math.round((totalMdl / sum(total)) * 100) / 100,
      maxDemandKw: totalMdl,
      totalConnectedKw: sum(total),
      builtUpArea: builtUpAreaOf(project) ? String(builtUpAreaOf(project)) : '',
      contractor: info.contractor ?? '',
      tel: info.tel ?? '',
      fax: info.fax ?? '',
      notes: grouped.risers.map((g) => g.noteText)
    }
  };
  return sheet;
}

/** Applies typed or pasted values: ratings, fault duty, cable, meter and
 * remarks go to the feeder (or the board's supply for an authority-fed
 * incomer). An equipment feeder's TCL sets its load, and its breaker and
 * cable are re-sized like a drop on the SLD (unless sized by hand, or the
 * same edit sets them); a panel's load comes from below. */
export function applyMdEdits(project: Project, sheet: MdSheet, edits: SheetEdit[]): { project: Project; rejected: string[] } {
  const rejected: string[] = [];
  const feederPatch = new Map<string, Partial<Feeder>>();
  let supply = sheet.board.supply ? { ...sheet.board.supply } : undefined;
  let supplyTouched = false;
  const cell = (e: SheetEdit) => cellName(e.x, e.y);
  const sizes = new Set(cables().map((c) => c.csaMm2));
  const wayPatch = new Map<string, SparePatch>();

  for (const e of edits) {
    if (!sheet.editable(e.y, e.x)) continue;
    const row = sheet.rows[e.y];
    const k = sheet.keys[e.x];
    const v = String(e.value ?? '').trim();
    if (row.type === 'way') {
      const wp = wayPatch.get(row.way.id) ?? {};
      if (k === 'ACB' || k === 'MCCB' || k === 'ISOL') {
        if (v === '') continue;
        const n = parsePositive(v);
        if (n === null) { rejected.push(`${cellName(e.x, e.y)}: "${v}" is not a rating in amps`); continue; }
        wp.device = k;
        wp.ratingA = n;
      } else if (k === 'fault') {
        const n = v === '' ? undefined : parsePositive(v);
        if (n === null) { rejected.push(`${cellName(e.x, e.y)}: "${v}" is not a fault duty in kA`); continue; }
        wp.icuKa = n;
      } else if (k === 'remarks') wp.remarks = v || undefined;
      wayPatch.set(row.way.id, wp);
      continue;
    }
    const f = row.type === 'feeder' ? row.feeder : row.type === 'incomer' ? row.feeder : undefined;
    const bad = (what: string) => rejected.push(`${cell(e)}: "${v}" is not ${what}`);

    if (!f) {
      // Authority supply of this board (incomer row with no upstream feeder).
      supply = { ...supply };
      supplyTouched = true;
      if (k === 'ACB' || k === 'MCCB' || k === 'ISOL') {
        if (v === '') continue;
        const n = parsePositive(v);
        if (n === null) { bad('a rating in amps'); continue; }
        supply.device = k;
        supply.ratingA = n;
      } else if (k === 'fault') {
        const n = v === '' ? undefined : parsePositive(v);
        if (n === null) { bad('a fault duty in kA'); continue; }
        supply.faultKa = n;
      } else if (k === 'cores') supply.cable = v || undefined;
      else if (k === 'ecc') supply.ecc = v || undefined;
      else if (k === '1-PH' || k === '3-PH' || k === 'CT') {
        const n = parseCount(v);
        if (n === null) { bad('a number of meters'); continue; }
        if (n > 0) supply.meter = k;
        else if (supply.meter === k) supply.meter = undefined;
      }
      continue;
    }

    const patch = feederPatch.get(f.id) ?? {};
    if (k === 'ACB' || k === 'MCCB' || k === 'ISOL') {
      if (v === '') continue; // clearing one device column doesn't remove the breaker
      const n = parsePositive(v);
      if (n === null) { bad('a rating in amps'); continue; }
      patch.device = k;
      patch.breakerRatingA = n;
    } else if (k === 'fault') {
      const n = parsePositive(v);
      if (n === null) { bad('a fault duty in kA'); continue; }
      patch.breakerIcuKa = n;
    } else if (k === 'cores') {
      const n = Number(v.replace(/c$/i, ''));
      if (![2, 3, 4].includes(n)) { bad('2C, 3C or 4C'); continue; }
      patch.cores = n as 2 | 3 | 4;
    } else if (k === 'type') patch.cableType = v || undefined;
    else if (k === 'size' || k === 'ecc') {
      if (k === 'ecc' && v === '') { patch.cpcMm2 = undefined; feederPatch.set(f.id, patch); continue; }
      // "2x240" = two 240 mm² cables in parallel
      const runs = k === 'size' ? v.match(/^(\d+)\s*[x×]\s*(.+)$/) : null;
      if (runs) patch.parallel = Number(runs[1]) > 1 ? Number(runs[1]) : undefined;
      const n = parsePositive(runs ? runs[2] : v);
      if (n === null || !sizes.has(n)) { bad('a cable size from the cable table'); continue; }
      if (k === 'size') patch.cableCsaMm2 = n;
      else patch.cpcMm2 = n;
    } else if (k === 'length') {
      const n = parsePositive(v);
      if (n === null) { bad('a length in metres'); continue; }
      patch.lengthM = n;
    } else if (k === '1-PH' || k === '3-PH' || k === 'CT') {
      const n = parseCount(v);
      if (n === null) { bad('a number of meters'); continue; }
      if (n > 0) patch.kwhMeter = k;
      else if ((patch.kwhMeter ?? f.kwhMeter) === k) patch.kwhMeter = undefined;
    } else if (k === 'remarks') patch.remarks = v || undefined;
    else if (k === 'name') patch.name = v || f.id;
    else if (k === 'tcl') {
      const n = parsePositive(v.replace(/\s*kw$/i, ''));
      if (n === null) { bad('a load in kW'); continue; }
      patch.loadKw = n;
    }
    feederPatch.set(f.id, patch);
  }

  let p = project;
  if (feederPatch.size) {
    p = {
      ...p,
      feeders: p.feeders.map((f) => {
        const patch = feederPatch.get(f.id);
        if (!patch) return f;
        const next: Feeder = { ...f, ...patch };
        for (const key of Object.keys(patch) as (keyof Feeder)[]) if (patch[key] === undefined) delete next[key];
        return next;
      })
    };
    // A new load re-sizes its breaker and cable, unless sized by hand or typed in the same edit.
    const sizing: (keyof Feeder)[] = ['breakerRatingA', 'breakerIcuKa', 'cableCsaMm2', 'parallel', 'cpcMm2'];
    for (const [id, patch] of feederPatch) {
      if (patch.loadKw === undefined || sizing.some((key) => key in patch)) continue;
      const f = p.feeders.find((x) => x.id === id)!;
      if (f.manualSize) continue;
      const sized = applyRecommendation(f, recommend(p, f, 'optimise'));
      p = { ...p, feeders: p.feeders.map((x) => (x.id === id ? sized : x)) };
    }
  }
  if (supplyTouched) p = { ...p, boards: p.boards.map((b) => (b.id === sheet.board.id ? { ...b, supply } : b)) };
  for (const [id, wp] of wayPatch) p = updateSpareWay(p, sheet.board.id, id, wp);
  return { project: p, rejected };
}
