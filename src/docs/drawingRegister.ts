import type { Project } from '../types';
import { autoSize, drawnProject, earthingSheetOf, furnitureOf, isMvView, mainSheetNos, minMmPerPx, sheetReserveMm, sheetRev, type DrawingIssue, type DrawingSet, type DrawingSheet, type RegisterRow, type SheetSize } from '../model/drawingSet';
import { borderOf } from '../model/titleBlock';
import { splitSld } from '../model/sldScope';
import { dbRiserDrawing, dbRiserSheetNos } from '../diagram/dbRiserDrawing';
import { earthingDrawing } from '../diagram/earthingDrawing';
import { earthFloorDrawing, earthRiserDrawing, earthSheetRefs } from '../diagram/earthRiserDrawing';
import { feederRiserLayout } from '../diagram/feederRiserLayout';
import { DEWA_EXTRA_Y, layoutSystem } from '../diagram/layout';
import { PS_FOOT } from '../diagram/mvPrimaryGeom';
import { MESH_FOOT } from '../diagram/mvMeshGeom';
import { withStandbyUnits } from '../model/standbyTx';
import { drawsRing, MV_DY, mvPlan, mvSwitchboardDy } from '../diagram/mvArrangement';
import { riserLayout } from '../diagram/riserLayout';
import { fmtDate } from '../util/format';
import { scheduleTable } from './loadScheduleDoc';
import { rmuSchedule, txSchedule } from './mvSchedules';
import { boardRowsOn } from './boardRowsFit';
import { riserSheetOn } from './riserSheetFit';
import { layoutPaper } from './planLayout';
import { printDoc } from './printDoc';
import { esc } from './report';
import { tableHeightMm, type SheetTable } from './sheetTable';
import { SHEET_MM, typicalPaper } from './sldSheet';
import { typicalSheet } from './typicalSheet';

/** Real paper size a sheet prints on (never 'auto'): the chosen size, or the paper its drawing fits at the readable scale. */
export function resolvedSheetSize(project: Project, set: DrawingSet, s: DrawingSheet): SheetSize {
  if (s.size !== 'auto') return s.size;
  if (s.kind === 'plan') return layoutPaper(project, s)?.size ?? 'A3';
  if (s.kind === 'legend' || s.kind === 'schedule') return 'A3';
  const fz = furnitureOf(set, s), min = minMmPerPx(fz), tm = fz.textMm;
  const area = (size: SheetSize) => borderOf(project, size)?.border.area;
  const furniture = fz.riserFurniture === 'column' ? 'column' as const : undefined;
  let w = 0, h = 0;
  if (s.kind === 'earthing') {
    const r = earthingDrawing(project, undefined, true, { mono: true, furniture, sheet: earthingSheetOf(set, s) });
    w = r.w; h = r.h;
  } else if (s.kind === 'earthRiser' || s.kind === 'earthFloor') {
    if (!s.buildingId || !project.building?.buildings.some((b) => b.id === s.buildingId)) return 'A3';
    const o = { mono: true, furniture, ...earthSheetRefs(project, set, s.buildingId) };
    const r = s.kind === 'earthRiser' ? earthRiserDrawing(project, s.buildingId, o, s.part ?? 0) : earthFloorDrawing(project, s.buildingId, o, s.part ?? 0);
    w = r.w; h = r.h;
  } else if (s.kind === 'riser') {
    if (!s.buildingId || !project.building?.buildings.some((b) => b.id === s.buildingId)) return 'A3';
    if (s.riserStyle === 'byLevel') {
      const r = dbRiserDrawing(project, s.buildingId, { sheetNos: dbRiserSheetNos(set, s.buildingId), drawingSet: set, furniture }, s.part ?? 0);
      w = r.w; h = r.h;
    } else {
      const L = s.riserStyle === 'feeders' ? feederRiserLayout(project, s.buildingId) : riserLayout(project, s.buildingId);
      w = L.width; h = L.height;
    }
  } else if (s.kind === 'board') {
    const b = project.boards.find((x) => x.id === s.boards[0]);
    if (!b) return 'A3';
    const split = splitSld(project.feeders.filter((f) => f.boardId === b.id), (f) => f);
    const n = split.drawn.length + (split.final.length ? 1 : 0);
    w = Math.max(n, 4) * 172 + 160;
    h = 406 + (split.drawn.some((f) => f.feedsBoardId) ? 13 : 0);
  } else {
    const riser = riserSheetOn(project, set, s) ?? boardRowsOn(project, set, s, (s.cableLabels ?? project.drawing?.cableLabels) !== 'full');
    if (riser) return riser.size;
    const drawing = drawnProject(project, set, s);
    if (!drawing.boards.length) return 'A3';
    const mode = s.cableLabels ?? project.drawing?.cableLabels ?? 'auto';
    const onMv = withStandbyUnits(project), drawn = withStandbyUnits(drawing);
    const plan = mvPlan(onMv);
    const ring = drawsRing(drawn, onMv);
    const swbDy = mvSwitchboardDy(drawn, onMv, plan, ring);
    const rootExtraY = ring ? MV_DY + swbDy + 32 + Math.max(plan.groups ? PS_FOOT : 0, plan.rings.some((r) => r.mesh) ? MESH_FOOT : 0) : swbDy;
    const lay = layoutSystem(drawing, DEWA_EXTRA_Y, { frames: true, cableRefs: mode === 'ref', rootExtraY, iec: true, rootOrder: plan.order });
    w = lay.width; h = lay.height;
    const typical = typicalSheet(project, set, s);
    if (typical) return typicalPaper(project, typical, { w, h }, [...(project.drawing?.notes ?? []), ...typical.notes, ...(s.notes ?? [])], 0, tm ?? 2.5, min).size;
  }
  if (!(w > 0 && h > 0)) return 'A3';
  const mvTables = isMvView(s) ? [rmuSchedule(project), txSchedule(project, mainSheetNos(project, set))].filter((t): t is SheetTable => !!t) : [];
  const table = s.kind === 'board' && s.schedule && s.boards[0] && project.boards.some((b) => b.id === s.boards[0]) ? scheduleTable(project, s.boards[0]) : mvTables[0];
  const table2 = mvTables[1];
  const reserveW = sheetReserveMm(set, s);
  const estTableW = SHEET_MM.A3.w - 36 - reserveW;
  const reserveH = !table ? 0 : (!table2 ? tableHeightMm(table, tm, estTableW) : (() => {
    const wa = table.widths.reduce((a, b) => a + b, 0), wb = table2.widths.reduce((a, b) => a + b, 0);
    const w1 = (estTableW - 4) * wa / (wa + wb);
    return Math.max(tableHeightMm(table, tm, w1), tableHeightMm(table2, tm, estTableW - 4 - w1));
  })()) + 2;
  return autoSize(w, h, reserveW, min, reserveH, area).size;
}

/** Register rows with each sheet's own revision, date, status and resolved paper size (never 'Auto'). */
export const registerRows = (set: DrawingSet, sizes: [string, string][] = [], projectRev?: string, project?: Project) => {
  const m = new Map(sizes);
  return set.sheets.map((s) => ({
    number: s.number, title: s.title,
    size: m.get(s.id) ?? (s.size === 'auto' ? (project ? resolvedSheetSize(project, set, s) : 'A3') : s.size),
    rev: sheetRev(s, projectRev) || undefined, date: s.date || s.history?.[s.history.length - 1]?.date, status: s.status || set.status
  }));
};

/** The drawing register: every sheet with its revision, date and status, and the issue history
 * (the last eight issues), on the same print document as the submission register and transmittals. */
export function registerHtml(p: Project, rows: RegisterRow[], rev: string, date: string, issues: DrawingIssue[] = [], company = ''): string {
  const recent = issues.slice(-8).reverse();
  const info: [string, string][] = [
    ['Project', p.name], ['Owner / client', p.info?.owner ?? ''], ['Consultant', p.info?.consultant ?? company],
    ['Plot no. / area', [p.info?.plotNo, p.info?.area].filter(Boolean).join(' · ')], ['Sheets', String(rows.length)]
  ];
  const body = `<section>
    <h2>Drawing register</h2>
    <table class="kv" style="margin-bottom:5mm"><tbody>${info.map(([k, v]) => `<tr><td>${k}</td><td>${esc(v)}</td></tr>`).join('')}</tbody></table>
    <h3>Drawings</h3>
    <table class="b"><colgroup><col style="width:9mm"><col style="width:32mm"><col><col style="width:12mm"><col style="width:12mm"><col style="width:22mm"><col style="width:32mm"></colgroup>
      <thead><tr><th>#</th><th>Drawing no.</th><th>Title</th><th>Size</th><th>Rev</th><th>Date</th><th>Status</th></tr></thead>
      <tbody>${rows.map((r, i) => `<tr><td class="c">${i + 1}</td><td>${esc(r.number)}</td><td>${esc(r.title)}</td><td class="c">${esc(r.size)}</td><td class="c">${esc(r.rev || rev)}</td><td class="c nw">${esc(fmtDate(r.date || date))}</td><td>${esc(r.status ?? '')}</td></tr>`).join('')}</tbody>
    </table>
    ${recent.length ? `<h3>Issue history</h3>
    <table class="b"><colgroup><col style="width:18mm"><col style="width:22mm"><col style="width:32mm"><col><col style="width:30mm"><col style="width:14mm"></colgroup>
      <thead><tr><th>Issue</th><th>Date</th><th>Purpose</th><th>Description</th><th>To</th><th>Sheets</th></tr></thead>
      <tbody>${recent.map((x) => `<tr><td class="c">${esc(x.id)}</td><td class="c nw">${esc(fmtDate(x.date))}</td><td class="c">${esc(x.purpose)}</td><td>${esc(x.description)}</td><td>${esc(x.to ?? '')}</td><td class="n">${x.sheets.length}</td></tr>`).join('')}</tbody>
    </table>` : ''}
  </section>`;
  return printDoc(p, { title: `${p.name} — Drawing register`, headRight: 'DRAWING REGISTER', footer: `Drawing register · Rev ${rev} · ${fmtDate(date)}`, body });
}
