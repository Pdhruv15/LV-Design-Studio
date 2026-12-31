import { currentRevision } from '../model/revisions';
import { cableDataNotice } from '../calc/cableTable';
import type { DrawingInfo, Project } from '../types';
import { RISER_DIAG_SIDE_MM, type SheetFurniture } from '../model/drawingSet';
import { schedulePages, scheduleNotes, UNDER_GAP_MM, UNDER_TOP_MM, type SchedulePage, type ScheduleSheet } from './scheduleSheet';
import { typicalPages, TYPICAL_BLOCK_GAP_MM, TYPICAL_GAP_MM, type TypicalBlock, type TypicalSheet } from './typicalLayout';
import { mergedText, splitSheetTable, tableHeadMm, tableHeightMm, wrappedLineCount, type SheetTable } from './sheetTable';
import { esc } from './report';
import { borderOf, drawnTitleBlockHtml, MAX_REV_ROWS, PAPER_MM, revRowsIn, revRowValues, templateKindOf, templateOf, templateSize, titleBlockHtml, type Border, type Paper, type TitleTemplate } from '../model/titleBlock';
import { fillParams } from '../model/params';
import { abbreviationsIn } from './sldNotes';
import { LEGEND_LABEL_PX, LEGEND_TEXT_MM, legendHeightMm } from '../diagram/legendLayout';
import { FIRE_NOTE } from '../model/cableRefs';
import { markupLayerHtml, type SheetMarkup } from '../model/sheetMarkup';
import { isRasterDataUrl, num } from '../util/escape';
import { fmtDate } from '../util/format';

/** The SLD as a drawing sheet: frame, the diagram scaled to fit, and a
 * title block (company, project, owner, consultant, title, drawing no.,
 * revision, date, scale, drawn / checked / approved, revision history). */

export const SHEET_MM: Record<NonNullable<DrawingInfo['sheet']>, { w: number; h: number }> = PAPER_MM;

export const DEFAULT_DRAWING_TITLE = 'SINGLE LINE DIAGRAM';
/** Show (a part of the network on the SLD): the exported drawing is titled with it, e.g. "SINGLE LINE DIAGRAM — SS-1";
 * the project's own title is kept as it is. */
export const partDrawing = (d: DrawingInfo, part?: string): DrawingInfo => (part ? { ...d, title: `${d.title?.trim() || DEFAULT_DRAWING_TITLE} — ${part}` } : d);

export interface TitleBlock {
  company: string;
  project: string;
  owner: string;
  consultant: string;
  title: string;
  number: string;
  revision: string;
  date: string;
  scale: string;
  drawnBy: string;
  checkedBy: string;
  approvedBy: string;
  logo?: string; // data: URL
  history: { id: string; date: string; description: string; by?: string }[];
}

export function titleBlockOf(project: Project, date = new Date().toISOString().slice(0, 10), revRows = 4): TitleBlock {
  const d = project.drawing ?? {};
  const rev = currentRevision(project);
  return {
    company: d.company ?? project.info?.consultant ?? '',
    project: project.name,
    owner: project.info?.owner ?? '',
    consultant: project.info?.consultant ?? '',
    title: d.title || DEFAULT_DRAWING_TITLE,
    number: d.number ?? '',
    revision: rev?.id ?? '—',
    date: fmtDate(rev?.date ?? date),
    scale: 'NTS',
    drawnBy: d.drawnBy ?? '',
    checkedBy: d.checkedBy ?? '',
    approvedBy: d.approvedBy ?? '',
    logo: isRasterDataUrl(d.logo) ? d.logo : undefined,
    history: (project.revisions ?? []).slice(-revRows).reverse().map((r) => ({ id: r.id, date: fmtDate(r.date), description: r.description, ...(r.by ? { by: r.by } : {}) }))
  };
}

/** The title block of one sheet of a set (the project's, with the sheet's own values). */
export function sheetTitleBlock(project: Project, one?: SheetInfo, revRows = one?.furniture?.revRows ?? 4): TitleBlock {
  const t = titleBlockOf(project, undefined, revRows);
  if (one) {
    t.number = one.no; t.title = one.title;
    if (one.rev) t.revision = one.rev;
    if (one.date) t.date = fmtDate(one.date);
    if (one.drawnBy) t.drawnBy = one.drawnBy;
    if (one.checkedBy) t.checkedBy = one.checkedBy;
    if (one.approvedBy) t.approvedBy = one.approvedBy;
    if (one.scale) t.scale = one.scale;
    if (one.history?.length) t.history = one.history.slice(-revRows).reverse().map((r) => ({ ...r, date: fmtDate(r.date) }));
  }
  // A revision typed for a sheet that has no issue yet: the revision table shows the same one as the title block.
  if (!t.history.length && one?.rev) t.history = [{ id: one.rev, date: '', description: 'Not issued' }];
  return t;
}

/** Print-ready HTML for one sheet (the PDF export renders it). svg is the
 * diagram as standalone SVG markup. */
/** One sheet of a set: number, title, position and its own title block values. */
export interface SheetInfo { no: string; title: string; count: number; index: number; status?: string; rev?: string; date?: string; drawnBy?: string; checkedBy?: string; approvedBy?: string; scale?: string; history?: { id: string; date: string; description: string }[];
  /** CABLE SCHEDULE legend: reference numbers used on the drawings. */
  cables?: { ref: number; text: string; fireRated?: boolean }[];
  /** Symbol legend as SVG: goes in the legend column with the cable schedule and abbreviations. */
  legendSvg?: string;
  /** A short table at the foot of the legend column, just above the title block. */
  summary?: { title: string; rows: [string, string][]; /** Left out when it would go on to another page: the drawing has its figures. */ ifRoom?: boolean };
  /** Width of the legend column (mm at scale 1), when narrower than the usual one. */
  sideMm?: number;
  /** Notes on this sheet only (after the project's SLD notes). */
  notes?: string[];
  /** Markups drawn on this sheet (paper mm). */
  markups?: SheetMarkup[];
  /** Pens (src/model/plotSetup.ts): the frame's width, the title block and table lines (mm), extra CSS for the
   * drawing's lines, and the plot stamp printed in the margin. Blank: as always. */
  plot?: { frame?: number; lines?: number; ink?: string; css?: string; stamp?: string };
  /** What prints around the drawing (src/model/drawingSet.ts SheetFurniture): zone references, centring marks, the
   * column's text height, where the notes go, the revision table's rows. Blank: as always. */
  furniture?: SheetFurniture;
  /** The sheet's kind (src/model/drawingSet.ts DrawingSheet), for a title block chosen per kind of sheet. */
  kind?: string;
  /** The legend goes in a strip along the foot of the drawing area (drawn for stripInnerMm), not in the column. */
  legendStrip?: boolean;
  /** The set's legend sheet: no drawing; the legend across the sheet, then the abbreviations and the general notes. */
  legendSheet?: boolean;
  /** The abbreviations to print, when not those found in the drawing (the legend sheet's, or none on a sheet that refers to it). */
  abbreviations?: [string, string][];
  /** A table under the drawing (a board sheet's load schedule, src/docs/sheetTable.ts). */
  table?: SheetTable;
  /** A second table beside the first (the MV overview sheet's transformer schedule beside its RMU schedule). */
  table2?: SheetTable;
  /** A schedule sheet: no drawing; the schedule from the top of the sheet, a small table and the notes under it. */
  schedule?: ScheduleSheet;
  /** One board drawn for all the boards equal to it: its schedule under the drawing, the list of the boards beside it. */
  typical?: TypicalSheet;
  /** Legend and notes tables placed on a plan sheet's layout (src/model/sheetTables.ts), drawn: where each goes (mm,
   * drawing area, from its top left corner), its width and height, and its SVG. */
  tables?: { id: string; kind: 'legend' | 'notes'; x: number; y: number; w: number; h: number; svg: string }[];
  /** A placed notes table holds the notes: no notes box, the project's notes included. */
  notesOff?: boolean }

/** The legend column (legend, cable schedule, abbreviations, summary): its width and padding, mm at scale 1. A DB riser
 * sheet's narrower column is RISER_SIDE_MM and another riser sheet's RISER_DIAG_SIDE_MM (src/model/drawingSet.ts). */
export const SIDE_MM = 92, SIDE_PAD_MM = 2;
/** Width (mm at scale 1) of the corner abbreviations box on board and earthing sheets without a side column. */
export const ABBR_CORNER_W = 56;
/** Sheet kinds that omit the side column when it would hold only the abbreviations. */
export const isAbbrOnlyKind = (kind?: string) => kind === 'board' || kind === 'earthing' || kind === 'earthRiser' || kind === 'earthFloor';
/** Default side-column width for a sheet when `one.sideMm` is not set. */
export const defaultSideMm = (one?: SheetInfo) => one?.sideMm ?? (one?.kind === 'riser' ? RISER_DIAG_SIDE_MM : SIDE_MM);

/** Estimate the height (mm at scale 1) of a 56 mm corner abbreviations box. */
export function abbrCornerHeightMm(rows: [string, string][], tm = LEGEND_TEXT_MM): number {
  if (!rows.length) return 0;
  const r = tm / LEGEND_TEXT_MM;
  const descW = Math.max(20, ABBR_CORNER_W - 14.5);
  const body = rows.reduce((h, [, d]) => h + wrappedLineCount(d, descW, tm) * 3.6 * r, 0);
  return 6.5 * r + body + 2;
}

/** Room (same units as drawW/drawH) to reserve on one edge of the drawing box so a corner abbreviations box never
 * covers the fitted drawing; returns all zeros when the centred drawing already clears the corner. */
export function cornerAbbrReserve(svg: string, drawW: number, drawH: number, boxW: number, boxH: number, corner: 'top-right' | 'bottom-right'): { right: number; top: number; bottom: number } {
  if (drawW <= 0 || drawH <= 0 || boxW <= 0 || boxH <= 0) return { right: 0, top: 0, bottom: 0 };
  const m = svg.match(/viewBox=["']([^"']+)["']/);
  const nums = m ? m[1].trim().split(/[\s,]+/).map(Number) : [];
  const vw = nums.length === 4 && nums.every(Number.isFinite) && nums[2] > 0 && nums[3] > 0 ? nums[2] : 0;
  const vh = vw ? nums[3] : 0;
  if (vw && vh) {
    const s0 = Math.min(drawW / vw, drawH / vh);
    const dw0 = vw * s0, dh0 = vh * s0;
    const clearX = (drawW - dw0) / 2 >= boxW - 1e-6;
    const clearY = (drawH - dh0) / 2 >= boxH - 1e-6;
    if (clearX || clearY) return { right: 0, top: 0, bottom: 0 };
    const remW = Math.max(0, drawW - boxW), remH = Math.max(0, drawH - boxH);
    const sR = remW > 0 ? Math.min(remW / vw, drawH / vh) : 0;
    const sV = remH > 0 ? Math.min(drawW / vw, remH / vh) : 0;
    if (sR >= sV && remW > 0) return { right: boxW, top: 0, bottom: 0 };
    if (remH > 0) return corner === 'top-right' ? { right: 0, top: boxH, bottom: 0 } : { right: 0, top: 0, bottom: boxH };
    return { right: Math.min(boxW, drawW * 0.4), top: 0, bottom: 0 };
  }
  return corner === 'top-right' ? { right: 0, top: Math.min(boxH, drawH * 0.4), bottom: 0 } : { right: 0, top: 0, bottom: Math.min(boxH, drawH * 0.4) };
}
/** The inner width of the legend column a legend is drawn for (src/diagram/legendLayout.ts). */
export const sideInnerMm = (sideMm = SIDE_MM) => sideMm - 2 * SIDE_PAD_MM;
/** The inner width of a legend strip along the foot of the drawing area, beside the legend column, on a paper. */
export const stripInnerMm = (sheet: NonNullable<DrawingInfo['sheet']>, sideMm = SIDE_MM) => SHEET_MM[sheet].w - 30 - sideMm - 2 * SIDE_PAD_MM;
/** Legend columns in the right column: the setting, else two on A2 and A1 when one column would be taller than half the
 * drawing area, else one. */
export function legendColsFor(fz: SheetFurniture, sheet: NonNullable<DrawingInfo['sheet']>, labels: string[], widthMm = sideInnerMm()): 1 | 2 {
  if (fz.legendCols) return fz.legendCols;
  if (!labels.length || !(sheet === 'A2' || sheet === 'A1')) return 1;
  return legendHeightMm(labels, widthMm, fz.textMm) > 0.5 * (SHEET_MM[sheet].h - FRAME_H - BAND - 6) ? 2 : 1;
}

/** The standard block's three equal columns (60 mm at full size). */
const titleCols = (k: number) => `<col style="width:${+(60 * k).toFixed(2)}mm">`.repeat(3);

/** Fixed row heights (mm at scale 1) of the standard HTML title block (sum = 44 mm): every row keeps a fixed height so
 * wrapped or unbroken text stays inside its cell and never pushes the block up over the drawing or legend column. */
const STD_TB_ROWS = [7.6, 8.4, 9, 6.4, 6.3, 6.3] as const;
const STD_TB_H = 44;

/** The standard block's six rows of cells over three equal columns. A cell on the block's left edge is `l`, on its right
 * edge `e`: the block sits in the sheet frame's corner, so the frame draws its right and bottom edges (never twice). */
function standardTitleRows(project: Project, t: TitleBlock, one: SheetInfo | undefined, sheet: NonNullable<DrawingInfo['sheet']>, status = one?.status ?? ''): string[] {
  const td = (edge: string, span: number, key: string, value: string, extra = '') =>
    `<td class="t${edge}${extra}"${span > 1 ? ` colspan="${span}"` : ''}><span class="k">${key}</span>${value}</td>`;
  const v = (s: string, smAt: number, xsAt = Infinity) => `<span class="v${s.length > xsAt ? ' xs' : s.length > smAt ? ' sm' : ''}">${esc(s)}</span>`;
  const hasLogo = isRasterDataUrl(t.logo);
  return [
    td(' l e', 3, 'Company / consultant', `${hasLogo ? `<img class="logo" src="${esc(t.logo!)}" alt="">` : ''}${v(t.company, hasLogo ? 120 : 180)}`),
    td(' l', 2, 'Project', v(t.project, 110)) + td(' e', 1, 'Owner', v(t.owner, 52)),
    td(' l e', 3, `Drawing title${status ? ` — <b>${esc(status)}</b>` : ''}`, v(t.title, 68, 150), ' title'),
    td(' l', 1, 'Drawing no.', v(t.number, 30)) + td('', 1, 'Revision', v(t.revision, 30)) + td(' e', 1, 'Date', v(t.date, 30)),
    td(' l', 1, 'Drawn', v(t.drawnBy, 30)) + td('', 1, 'Checked', v(t.checkedBy, 30)) + td(' e', 1, 'Approved', v(t.approvedBy, 30)),
    td(' l', 2, 'Sheet', v(`${one ? `${one.index} of ${one.count} · ` : ''}${sheet} · Scale ${t.scale}`, 68)) + td(' e', 1, 'System', v(`${project.voltageV} V, 3Ph + N, ${project.frequencyHz} Hz`, 32))
  ];
}

/** The title block as CSS and HTML, placed bottom right of its positioned parent: the project's own template when it has
 * one, otherwise the standard block. Shared by the drawing sheets and the SLD pages of the study reports. k scales it. */
export function titleBlockFragment(project: Project, t: TitleBlock, custom: ReturnType<typeof templateOf>, extra: Record<string, string>, one: SheetInfo | undefined, sheet: NonNullable<DrawingInfo['sheet']>, k: number, status = one?.status ?? ''): { css: string; html: string } {
  const mm = (v: number) => `${+(v * k).toFixed(2)}mm`;
  const px = (v: number) => `${+(v * k).toFixed(2)}px`;
  const lw = lineScale(one), ink = one?.plot?.ink ?? '#000';
  const rowCss = STD_TB_ROWS.map((h, i) => `    .tb tr:nth-child(${i + 1}) { height: ${mm(h)}; }`).join('\n');
  // Heavier top and left edges; the frame's own border is the right and bottom ones.
  const css = `    .tb { position: absolute; right: 0; bottom: 0; width: ${mm(180)}; height: ${mm(STD_TB_H)}; border-collapse: collapse; table-layout: fixed; }
${rowCss}
    .tb td.t { border: ${mm(0.25 * lw)} solid ${ink}; padding: ${mm(0.3)} ${mm(1.5)}; vertical-align: top; overflow: hidden; overflow-wrap: anywhere; word-break: break-word; }
    .tb tr:first-child td { border-top: ${mm(0.5 * lw)} solid ${ink}; }
    .tb td.l { border-left: ${mm(0.5 * lw)} solid ${ink}; }
    .tb td.e { border-right: 0; }
    .tb tr:last-child td { border-bottom: 0; }
    .tb .k { display: block; font-size: ${px(6.5)}; line-height: 1.1; height: ${mm(1.9)}; color: #333; text-transform: uppercase; letter-spacing: .03em; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
    .tb .v { display: -webkit-box; -webkit-box-orient: vertical; -webkit-line-clamp: 1; overflow: hidden; text-overflow: ellipsis; overflow-wrap: anywhere; word-break: break-word; font-size: ${px(9.5)}; line-height: 1.1; font-weight: 600; max-height: ${mm(3.5)}; }
    .tb .v.sm { font-size: ${px(7.5)}; line-height: 1.05; }
    .tb tr:nth-child(1) .v { -webkit-line-clamp: 2; max-height: ${mm(4.9)}; }
    .tb tr:nth-child(2) .v { -webkit-line-clamp: 2; max-height: ${mm(5.7)}; }
    .tb tr:nth-child(2) .v.sm { font-size: ${px(7)}; line-height: 1.02; -webkit-line-clamp: 3; max-height: ${mm(5.7)}; }
    .tb .title .v { font-size: ${px(13)}; line-height: 1.1; -webkit-line-clamp: 1; max-height: ${mm(6.3)}; }
    .tb .title .v.sm { font-size: ${px(10)}; line-height: 1.08; -webkit-line-clamp: 2; max-height: ${mm(6.3)}; }
    .tb .title .v.xs { font-size: ${px(7.5)}; line-height: 1.04; -webkit-line-clamp: 3; max-height: ${mm(6.3)}; }
    .tb tr:nth-child(4) .v { max-height: ${mm(3.8)}; }
    .tb tr:nth-child(4) .v.sm { font-size: ${px(7)}; line-height: 1.02; -webkit-line-clamp: 2; max-height: ${mm(3.8)}; }
    .tb tr:nth-child(6) .v { max-height: ${mm(3.6)}; }
    .tb .logo { float: right; max-height: ${mm(4.9)}; max-width: ${mm(45)}; margin-left: ${mm(2)}; }
    .tbx { position: absolute; right: 0; bottom: 0; }
`;
  const html = custom ? `<div class="tbx" style="transform:scale(${k});transform-origin:100% 100%">${titleBlockHtml(custom, project, extra, true, t.history)}</div>`
    : `    <table class="tb"><colgroup>${titleCols(k)}</colgroup>${standardTitleRows(project, t, one, sheet, status).map((r) => `<tr>${r}</tr>`).join('')}</table>`;
  return { css, html };
}

/** How much heavier (or lighter) the title block and table lines print than their standard 0.25 mm. */
const lineScale = (one?: SheetInfo) => (one?.plot?.lines ? one.plot.lines / 0.25 : 1);

/** One block flowing in the legend column, legend sheet, or a continuation sheet column. */
type FlowBlock =
  | { kind: 'cables'; rows: { ref: number; text: string; fireRated?: boolean }[]; fire: boolean; continued: boolean }
  | { kind: 'abbr'; rows: [string, string][]; cols: number; continued: boolean }
  | { kind: 'notes'; items: string[]; start: number; continued: boolean }
  | { kind: 'summary'; title: string; rows: [string, string][]; continued: boolean };

/** Height (mm at scale 1) of a cable schedule row in a column of width colInnerW. */
const cableRowMm = (text: string, colInnerW: number, tm: number) =>
  Math.max(6.2, wrappedLineCount(text, Math.max(20, colInnerW - 10), tm) * 3.5 * (tm / LEGEND_TEXT_MM) + 1.5);

/** Height (mm at scale 1) of a notes item in a column of width colInnerW. */
const noteItemMm = (text: string, colInnerW: number, tm: number) =>
  wrappedLineCount(text, Math.max(20, colInnerW - 8), tm) * 3.5 * (tm / LEGEND_TEXT_MM) + 0.5;

/** Height (mm at scale 1) of a summary row in a column of width colInnerW. */
const summaryRowMm = (label: string, colInnerW: number, tm: number) =>
  Math.max(4.2 * (tm / LEGEND_TEXT_MM), wrappedLineCount(label, Math.max(20, colInnerW - 20), tm) * 3.5 * (tm / LEGEND_TEXT_MM) + 1.0);

/** Fill a column of height availH (scale-1 mm) from queue, splitting blocks between entries so nothing is clipped. */
function takeFlowBlocks(queue: FlowBlock[], availH: number, colInnerW: number, tm: number, gapMm: number, abbrCols: number, forceAtLeastOne: boolean): { placed: FlowBlock[]; remaining: FlowBlock[] } {
  const r = tm / LEGEND_TEXT_MM;
  const placed: FlowBlock[] = [], remaining: FlowBlock[] = [];
  let used = 0;
  for (const b of queue) {
    if (remaining.length) { remaining.push(b); continue; }
    const gap = placed.length > 0 ? gapMm : 0;
    const room = availH - used - gap;
    const must = forceAtLeastOne && placed.length === 0;
    if (b.kind === 'cables') {
      const headH = 6.2 * r + 1;
      const fireH = b.fire ? wrappedLineCount(`NOTE: ${FIRE_NOTE}`, Math.max(20, colInnerW - 4), tm) * 3.5 * r + 2.5 : 0;
      const rowHs = b.rows.map((c) => cableRowMm(c.text, colInnerW, tm));
      const total = headH + rowHs.reduce((a, v) => a + v, 0) + fireH;
      if (total <= room) { placed.push(b); used += gap + total; continue; }
      let h = headH, take = 0;
      for (let i = 0; i < b.rows.length; i++) {
        if (h + rowHs[i] <= room || (must && i === 0)) { h += rowHs[i]; take++; } else break;
      }
      if (take === b.rows.length && b.fire && b.rows.length > 1) take = b.rows.length - 1;
      if (take === b.rows.length && b.fire && b.rows.length === 1 && !must) { remaining.push(b); continue; }
      if (take === 0 && !must) { remaining.push(b); continue; }
      if (take === 0) { placed.push(b); used += gap + total; continue; }
      placed.push({ ...b, rows: b.rows.slice(0, take), fire: false });
      remaining.push({ ...b, rows: b.rows.slice(take), fire: b.fire, continued: true });
      used += gap + h;
    } else if (b.kind === 'abbr') {
      const cols = Math.max(1, abbrCols), headH = 6.5 * r + 0.5, rowH = 3.6 * r;
      const total = headH + Math.ceil(b.rows.length / cols) * rowH;
      if (total <= room) { placed.push({ ...b, cols }); used += gap + total; continue; }
      const maxLines = Math.floor((room - headH) / rowH);
      const take = must ? Math.max(1, maxLines * cols) : maxLines * cols;
      if (take <= 0) { remaining.push(b); continue; }
      const n = Math.min(b.rows.length, take);
      placed.push({ ...b, rows: b.rows.slice(0, n), cols });
      if (n < b.rows.length) remaining.push({ ...b, rows: b.rows.slice(n), continued: true });
      used += gap + headH + Math.ceil(n / cols) * rowH;
    } else if (b.kind === 'notes') {
      const headH = 6.5 * r + 0.5;
      const itemHs = b.items.map((s) => noteItemMm(s, colInnerW, tm));
      const total = headH + itemHs.reduce((a, v) => a + v, 0);
      if (total <= room) { placed.push(b); used += gap + total; continue; }
      let h = headH, take = 0;
      for (let i = 0; i < b.items.length; i++) {
        if (h + itemHs[i] <= room || (must && i === 0)) { h += itemHs[i]; take++; } else break;
      }
      if (take === 0) { remaining.push(b); continue; }
      placed.push({ ...b, items: b.items.slice(0, take) });
      if (take < b.items.length) remaining.push({ ...b, items: b.items.slice(take), start: b.start + take, continued: true });
      used += gap + h;
    } else {
      const headH = 6.2 * r + 0.5;
      const rowHs = b.rows.map(([a]) => summaryRowMm(a, colInnerW, tm));
      const total = headH + rowHs.reduce((a, v) => a + v, 0);
      if (total <= room) { placed.push(b); used += gap + total; continue; }
      let h = headH, take = 0;
      for (let i = 0; i < b.rows.length; i++) {
        if (h + rowHs[i] <= room || (must && i === 0)) { h += rowHs[i]; take++; } else break;
      }
      if (take === 0) { remaining.push(b); continue; }
      placed.push({ ...b, rows: b.rows.slice(0, take) });
      if (take < b.rows.length) remaining.push({ ...b, rows: b.rows.slice(take), continued: true });
      used += gap + h;
    }
  }
  return { placed, remaining };
}

/** Render a flow block (cable schedule, abbreviations, notes, summary) as HTML. */
function flowBlockHtml(b: FlowBlock, extraStyle = ''): string {
  if (b.kind === 'cables') {
    const head = `CABLE SCHEDULE${b.continued ? ' (continued)' : ''}`;
    const rows = b.rows.length ? `<table>${b.rows.map((c) => `<tr><td class="n"><span>${c.ref}</span></td><td>${esc(c.text)}</td></tr>`).join('')}</table>` : '';
    return `<div class="cs"><h5>${head}</h5>${rows}${b.fire ? `<p><b>NOTE:</b> ${esc(FIRE_NOTE)}</p>` : ''}</div>`;
  }
  if (b.kind === 'abbr') {
    return `<div class="abbr"><b>ABBREVIATIONS${b.continued ? ' (continued)' : ''}</b>${b.rows.map(([a, d]) => `<div><span>${esc(a)}</span>${esc(d)}</div>`).join('')}</div>`;
  }
  if (b.kind === 'notes') {
    return `<div class="notes"${extraStyle ? ` style="${extraStyle}"` : ''}><b>NOTES${b.continued ? ' (continued)' : ''}</b><ol${b.start > 1 ? ` start="${b.start}"` : ''}>${b.items.map((n) => `<li>${esc(n)}</li>`).join('')}</ol></div>`;
  }
  return `<div class="sum"><b>${esc(b.title)}${b.continued ? ' (continued)' : ''}</b><table>${b.rows.map(([a, v]) => `<tr><td>${esc(a)}</td><td>${esc(v)}</td></tr>`).join('')}</table></div>`;
}

const CONT_HDR_MM = 7, CONT_NOTICE_MM = 4.5;

export function buildSldSheetHtml(project: Project, svg: string, sheet: NonNullable<DrawingInfo['sheet']> = 'A3', one?: SheetInfo): string {
  const { w, h } = SHEET_MM[sheet];
  const t = sheetTitleBlock(project, one);
  const status = one?.status ?? '';
  const extra: Record<string, string> = one
    ? { SheetNo: one.no, SheetTitle: one.title, SheetCount: String(one.count), SheetIndex: String(one.index), SheetSize: sheet, DrawingNo: one.no, DrawingTitle: one.title, Status: status, Scale: t.scale,
      ...(one.rev ? { Rev: one.rev } : {}), ...(one.date ? { RevDate: fmtDate(one.date) } : {}), ...(one.drawnBy ? { DrawnBy: one.drawnBy } : {}), ...(one.checkedBy ? { CheckedBy: one.checkedBy } : {}), ...(one.approvedBy ? { ApprovedBy: one.approvedBy } : {}) }
    : { SheetNo: t.number, SheetTitle: t.title, SheetCount: '1', SheetIndex: '1', SheetSize: sheet, Status: '', Scale: t.scale };
  // A whole-border template for the paper stands in for the frame, the zone strip and the title band; the sheet's
  // furniture then works inside its drawing area (sheetBody), at full size, and the border's own revision rows
  // ({Rev1} …) fill from the issues, newest first.
  const { border, frame, body, k, custom } = sheetBody(project, sheet, one?.kind);
  Object.assign(extra, revRowValues(sheetTitleBlock(project, one, MAX_REV_ROWS).history));
  const notes = one?.notesOff ? [] : [...(project.drawing?.notes ?? []), ...(one?.notes ?? [])];
  const filledNotes = notes.map((n) => fillParams(n, project));
  const abbr = one?.abbreviations ?? (project.drawing?.abbreviations === false ? [] : abbreviationsIn(svg));
  const history = t.history.length ? t.history : [{ id: '—', date: '', description: 'Not issued' }];
  // Sheet furniture (title block, revision table, abbreviations, notes) at its standard size.
  const mm = (v: number) => `${+(v * k).toFixed(2)}mm`;
  const px = (v: number) => `${+(v * k).toFixed(2)}px`;
  const lw = lineScale(one); // title block, legend and table lines at the pen width
  const tbW = custom ? templateSize(custom).w : 180;
  const cables = one?.cables ?? [];
  const legendSvg = one?.legendSvg ?? '';
  // Legend column on the right (top to bottom): LEGEND, CABLE SCHEDULE,
  // ABBREVIATIONS — one width, one alignment. Without a column (single
  // SLD export) the abbreviations stay bottom left.
  const summary = one?.summary;
  const legendSheet = !!one?.legendSheet;
  const fz = one?.furniture ?? {}, tm = fz.textMm ?? LEGEND_TEXT_MM; // the column's text height
  const zones = !border && zonesOn(fz, sheet), nx = zoneFields(w - FRAME_W), ny = zoneFields(h - FRAME_H);
  // The legend in a strip along the foot of the drawing area: as high as the legend was drawn (its data-h at its px per
  // mm), plus its padding; the notes then go in the column, out of its way.
  const strip = !!one?.legendStrip && !!legendSvg;
  const legendH = legendSvg ? Number(legendSvg.match(/data-h="([\d.]+)"/)?.[1] ?? 0) / (LEGEND_LABEL_PX / tm) : 0;
  const stripH = strip ? legendH + 2 * SIDE_PAD_MM : 0;
  const revBox = !!border && !revRowsIn(border);
  const abbrOnlyKind = isAbbrOnlyKind(one?.kind);
  const hasColumnBase = !!legendSvg || cables.length > 0 || abbr.length > 0 || !!summary;
  const sideHasOther = !!legendSvg || cables.length > 0 || !!summary || revBox || (fz.notesPlace === 'column' && filledNotes.length > 0);
  const side = !!one && !legendSheet && hasColumnBase && (!abbrOnlyKind || sideHasOther);
  const cornerAbbr = !!one && !legendSheet && !side && abbrOnlyKind && abbr.length > 0;
  const csW = side ? defaultSideMm(one) : 0; // legend column width (mm at scale 1)
  const notesInColumn = (fz.notesPlace === 'column' || strip || revBox) && side; // the notes join the column above the app's revision table in a border
  const drawW = (frame.w - 6) / k - csW;
  const notesW = Math.min(fz.notesWidthMm ?? tbW, Math.max(40, drawW));
  const notesOutside = notes.length > 0 && !notesInColumn && !legendSheet;
  const fire = cables.some((c) => c.fireRated);
  // The revision table and the title block share the band along the frame's foot, row for row, so each line of one runs
  // on into the other: the standard block in the same table, a template beside a table of its own row heights.
  const gen = `Generated by LV Design Studio${cableDataNotice(project) ? ` — ${esc(cableDataNotice(project))}` : ''}`;
  const revCells = (i: number, rows: number) => (i === 0 ? '<td class="r u h">Rev</td><td class="r u h">Date</td><td class="r u h">Description</td>'
    : i === rows - 1 ? `<td class="r gen" colspan="3">${gen}</td>`
    : i <= history.length ? `<td class="r u">${esc(history[i - 1].id)}</td><td class="r u">${esc(history[i - 1].date)}</td><td class="r u">${esc(history[i - 1].description)}</td>`
    : fz.revRows ? '<td class="r u"></td><td class="r u"></td><td class="r u"></td>' // a fixed table rules its blank lines too
    : '<td class="r" colspan="3"></td>');
  // A template too short for the revision table: the table stands taller, closed by a line on the template's left edge
  // (a collapsed table border lies half outside the table), and the legend column comes down to the template. A fixed
  // number of revision lines (6 or 8, blank ones included) gets a table of its own rows beside the standard block too.
  const revLines = fz.revRows ?? history.length;
  const own = custom || !!fz.revRows;
  const blockH = custom ? templateSize(custom).h : STD_TB_H;
  const tooShort = own ? Math.max(0, 9 + revLines * 4.5 - blockH) : 0;
  // In a border without revision rows of its own, the app's revision table stands at the foot of the legend column, or
  // over the body's bottom right corner when the sheet has no column.
  const revH = revBox ? 9 + revLines * 4.5 : 0;
  const revBoxHtml = revBox ? `<div class="rvb"><table><colgroup><col style="width:10%"><col style="width:18%"><col></colgroup>${[5, ...Array<number>(revLines).fill(4.5), 4].map((rh, i, all) => `<tr style="height:${mm(rh)}">${revCells(i, all.length)}</tr>`).join('')}</table></div>` : '';
  const { css: tbCss } = titleBlockFragment(project, t, custom, extra, one, sheet, k);
  const bandFor = (pt: TitleBlock, pe: Record<string, string>) => {
    if (border) return '';
    if (own) {
      const { html: tbHtml } = titleBlockFragment(project, pt, custom, pe, one, sheet, k);
      const { w: cw, h: ch } = custom ? templateSize(custom) : { w: 180, h: STD_TB_H };
      const n = revLines + 2;
      const rows = tooShort ? [5, ...Array<number>(revLines).fill(4.5), 4] : custom && custom.rows.length >= n ? custom.rows : Array<number>(n).fill(ch / n);
      return `<div class="band cb" style="height:${mm(ch + tooShort)}"><table class="rv" style="width:calc(100% - ${mm(cw)})"><colgroup><col style="width:10%"><col style="width:18%"><col></colgroup>${rows.map((rh, i) => `<tr style="height:${mm(num(rh))}">${revCells(i, rows.length)}</tr>`).join('')}</table>${tooShort ? `<div class="rvx" style="left:calc(100% - ${mm(cw + 0.25)});bottom:${mm(ch)};height:${mm(tooShort)}"></div>` : ''}${tbHtml}</div>`;
    }
    const revW = w - 31.4 - 180 * k; // inside the frame's 0.7 mm border, less the title block
    const col = (v: number) => `<col style="width:${+v.toFixed(2)}mm">`;
    return `<table class="tb band"><colgroup>${col(revW * 0.1)}${col(revW * 0.18)}<col>${titleCols(k)}</colgroup>${standardTitleRows(project, pt, one, sheet, status).map((r, i, all) => `<tr>${revCells(i, all.length)}${r}</tr>`).join('')}</table>`;
  };

  // Usable body dimensions (scale-1 mm) for overflow detection and continuation sheet layout.
  const bodyH1 = (body.h - tooShort * k) / k;
  const drawAreaW1 = (body.w - 6) / k - csW;
  const contBodyW1 = (body.w - 6) / k;
  const contBodyH1 = Math.max(20, bodyH1 - 6 / k - CONT_HDR_MM - (revBox ? revH + 2 : 0));

  // Under-drawing schedule table(s): reserve at least 35 % of body height for the diagram (and room for the top-right
  // corner abbreviations box when present) and spill overflowing rows onto continuation sheets.
  const table = one?.table, table2 = table ? one?.table2 : undefined;
  const abbrCornerPos: 'top-right' | 'bottom-right' = table ? 'top-right' : 'bottom-right';
  const rawCornerAbbrH1 = cornerAbbr ? abbrCornerHeightMm(abbr, tm) : 0;
  const minDrawH1 = Math.max(0.35 * bodyH1, cornerAbbr && table ? rawCornerAbbrH1 + 2 : 0);
  const maxTableH1 = Math.max(0, bodyH1 - 6 / k - stripH - minDrawH1);
  let w1a = drawAreaW1, w1b = drawAreaW1;
  if (table && table2) {
    const wa = table.widths.reduce((a, b) => a + b, 0), wb = table2.widths.reduce((a, b) => a + b, 0);
    w1a = (drawAreaW1 - 4) * wa / (wa + wb);
    w1b = drawAreaW1 - 4 - w1a;
  }
  const fullTableH = table ? Math.max(tableHeightMm(table, tm, w1a), table2 ? tableHeightMm(table2, tm, w1b) : 0) : 0;
  const tableOverflows = table ? fullTableH > maxTableH1 : false;
  const tableCapH1 = tableOverflows ? Math.max(0, maxTableH1 - CONT_NOTICE_MM) : maxTableH1;
  const t1Split = table ? splitSheetTable(table, tm, w1a, tableCapH1, contBodyW1, contBodyH1) : undefined;
  const t2Split = table2 ? splitSheetTable(table2, tm, w1b, tableCapH1, contBodyW1, contBodyH1) : undefined;
  const p1Table = t1Split?.first, p1Table2 = t2Split?.first;
  const tableH = p1Table || p1Table2 ? Math.max(p1Table ? tableHeightMm(p1Table, tm, table2 ? w1a : drawAreaW1) : 0, p1Table2 ? tableHeightMm(p1Table2, tm, w1b) : 0) : 0;
  const tableConts: SheetTable[] = [...(t1Split?.rest ?? []), ...(t2Split?.rest ?? [])];

  // Legend column, legend sheet, and floating notes/abbreviations: split any blocks that exceed page 1's height onto
  // multi-column continuation sheets so nothing is clipped by overflow: hidden.
  let p1SideBlocks: FlowBlock[] = [], p1LgBlocks: FlowBlock[] = [];
  let p1FloatNotes: FlowBlock | undefined, p1FloatAbbr: FlowBlock | undefined;
  let legendCapH1 = 0;
  const flowRem: FlowBlock[] = [];

  if (legendSheet) {
    const availLgH1 = Math.max(0, bodyH1 - 6 / k - (revBox ? revH + 3 : 0));
    if (legendSvg && legendH > availLgH1) legendCapH1 = availLgH1;
    const remLgH1 = Math.max(0, availLgH1 - Math.min(legendH, availLgH1) - (legendH > 0 ? 3 : 0));
    const lgAbbrCols = abbr.length > 24 ? 3 : abbr.length > 8 ? 2 : 1;
    const lgQueue: FlowBlock[] = [
      ...(abbr.length ? [{ kind: 'abbr' as const, rows: abbr, cols: lgAbbrCols, continued: false }] : []),
      ...(filledNotes.length ? [{ kind: 'notes' as const, items: filledNotes, start: 1, continued: false }] : [])
    ];
    const res = takeFlowBlocks(lgQueue, remLgH1, contBodyW1, tm, 3, lgAbbrCols, false);
    p1LgBlocks = res.placed;
    flowRem.push(...res.remaining);
  } else {
    if (side) {
      const sideTotalH1 = (tooShort && csW <= tbW ? body.h : body.h - tooShort * k) / k;
      const availSideH1 = Math.max(0, sideTotalH1 - 2 * SIDE_PAD_MM - (revBox ? revH + 2 : 0));
      const sideLegendH = legendSvg && !strip ? legendH : 0;
      if (sideLegendH > availSideH1) legendCapH1 = availSideH1;
      const remSideH1 = Math.max(0, availSideH1 - Math.min(sideLegendH, availSideH1) - (sideLegendH > 0 ? 2 : 0));
      const sideAbbrCols = csW >= 150 ? 2 : 1;
      const sideQueue: FlowBlock[] = [
        ...(cables.length ? [{ kind: 'cables' as const, rows: cables, fire, continued: false }] : []),
        ...(abbr.length ? [{ kind: 'abbr' as const, rows: abbr, cols: sideAbbrCols, continued: false }] : []),
        ...(notesInColumn && filledNotes.length ? [{ kind: 'notes' as const, items: filledNotes, start: 1, continued: false }] : []),
        ...(summary ? [{ kind: 'summary' as const, title: summary.title, rows: summary.rows, continued: false }] : [])
      ];
      const res = takeFlowBlocks(sideQueue, remSideH1, sideInnerMm(csW), tm, 2, sideAbbrCols, false);
      const drop = summary?.ifRoom && res.remaining.some((b) => b.kind === 'summary');
      p1SideBlocks = drop ? res.placed.filter((b) => b.kind !== 'summary') : res.placed;
      flowRem.push(...(drop ? res.remaining.filter((b) => b.kind !== 'summary') : res.remaining));
    } else if (abbr.length) {
      if (cornerAbbr) {
        const availCornerH1 = Math.max(12, bodyH1 - 6 / k - stripH - (table ? tableH + 2 : 0));
        const res = takeFlowBlocks([{ kind: 'abbr', rows: abbr, cols: 1, continued: false }], availCornerH1, ABBR_CORNER_W - 4, tm, 2, 1, false);
        p1FloatAbbr = res.placed[0];
        flowRem.push(...res.remaining);
      } else {
        const floatAbbrCols = abbr.length > 12 ? 2 : 1;
        const res = takeFlowBlocks([{ kind: 'abbr', rows: abbr, cols: floatAbbrCols, continued: false }], Math.max(0, bodyH1 - 3 / k), contBodyW1 * 0.5, tm, 2, floatAbbrCols, false);
        p1FloatAbbr = res.placed[0];
        flowRem.push(...res.remaining);
      }
    }
    const cornerAbbrH1 = cornerAbbr && p1FloatAbbr && p1FloatAbbr.kind === 'abbr' ? abbrCornerHeightMm(p1FloatAbbr.rows, tm) : 0;
    if (!notesInColumn && filledNotes.length) {
      const cornerBotExtra = cornerAbbrH1 > 0 && abbrCornerPos === 'bottom-right' ? cornerAbbrH1 + 2 : 0;
      const availNotesH1 = Math.max(0, bodyH1 - (3 + stripH + tableH + cornerBotExtra + (revBox && !side ? revH + 2 : 0)) - 3 / k);
      const res = takeFlowBlocks([{ kind: 'notes', items: filledNotes, start: 1, continued: false }], availNotesH1, notesW, tm, 2, 1, false);
      p1FloatNotes = res.placed[0];
      flowRem.push(...res.remaining);
    }
  }

  // Flow remaining blocks across multi-column continuation sheets (matching sheetDxf.ts).
  const flowContPages: FlowBlock[][][] = [];
  if (flowRem.length) {
    const colTarget = csW > 0 && csW < SIDE_MM ? csW : SIDE_MM;
    const contCols = Math.max(1, Math.floor(contBodyW1 / colTarget));
    const contColW1 = (contBodyW1 - (contCols - 1) * 3) / contCols;
    let pending = flowRem.slice();
    while (pending.length) {
      const pageCols: FlowBlock[][] = [];
      for (let col = 0; col < contCols && pending.length; col++) {
        const res = takeFlowBlocks(pending, contBodyH1, contColW1, tm, 2, 1, col === 0);
        if (res.placed.length) pageCols.push(res.placed);
        pending = res.remaining;
      }
      flowContPages.push(pageCols);
    }
  }

  // A schedule sheet: its pages, always with room for the continuation notice.
  const schPages = one?.schedule ? schedulePages(one.schedule, tm, contBodyW1, contBodyH1) : [];
  const schHtml = (p: SchedulePage) => {
    const notes = (list: string[]) => `<div class="tbl schn"><h5>NOTES</h5>${scheduleNotes(list).map((n) => `<p>${esc(n)}</p>`).join('')}</div>`;
    const cols = p.under?.columns.map((c) => (c.table ? `<div style="width:${mm(c.widthMm)}">${renderTbl(c.table, false, c.widthMm)}</div>` : notes(c.notes ?? []))).join('');
    return `${p.table ? renderTbl(p.table, false, contBodyW1) : ''}${cols ? `<div class="schu">${cols}</div>` : ''}${p.under?.notes ? `<div class="schu">${notes(p.under.notes)}</div>` : ''}`;
  };
  // A typical board's sheet: laid out as one, in place of the drawing, column and notes above.
  const typ = one?.typical ? typicalPages(one.typical, svgSize(svg), filledNotes, legendH, tm, contBodyW1, contBodyH1) : undefined;
  const typBlock = (b: TypicalBlock, width1: number) => ('table' in b ? renderTbl(b.table, false, width1) : 'notes' in b ? `<div class="tbl schn"><h5>NOTES</h5>${scheduleNotes(b.notes).map((n) => `<p>${esc(n)}</p>`).join('')}</div>` : `<div class="lg">${legendSvg}</div>`);
  const totalCont = typ ? typ.rest.length : tableConts.length + flowContPages.length + Math.max(0, schPages.length - 1);
  const noticeH = totalCont > 0 ? CONT_NOTICE_MM : 0;
  const baseNo = t.number.trim();
  const contNo = (c: number) => (baseNo ? `${baseNo}-C${c}` : `CONT-${c}`);
  const contNoticeHtml = totalCont > 0 ? `<div class="cont-note">Continued on ${esc(totalCont === 1 ? contNo(1) : `${contNo(1)} – ${contNo(totalCont)}`)}</div>` : '';

  const p1FloatNotesStyle = `width:${mm(notesW)}`;
  const p1LegendHtml = legendSvg ? `<div class="lg${legendCapH1 > 0 ? ' lg-cap' : ''}">${legendSvg}</div>` : '';
  const renderTbl = (tbl: SheetTable, grow = false, width1?: number) =>
    tableHtml(tbl, grow, tbl.verticalHead?.length ? mm(tableHeadMm(tbl, tm, width1)) : undefined);
  const p1TableHtml = p1Table && p1Table2 ? `<div class="tbls">${renderTbl(p1Table, true, w1a)}${renderTbl(p1Table2, true, w1b)}</div>`
    : p1Table ? renderTbl(p1Table, false, drawAreaW1) : p1Table2 ? renderTbl(p1Table2, false, w1b) : '';
  const cornerAbbrPlacedH1 = cornerAbbr && p1FloatAbbr && p1FloatAbbr.kind === 'abbr' ? abbrCornerHeightMm(p1FloatAbbr.rows, tm) : 0;
  const drawAvailH1 = Math.max(0, bodyH1 - 6 / k - stripH - noticeH - tableH - (revBox && !side ? revH + 2 : 0));
  const cornerRes = cornerAbbrPlacedH1 > 0
    ? cornerAbbrReserve(svg, drawAreaW1, drawAvailH1, ABBR_CORNER_W + 2, cornerAbbrPlacedH1 + 2, abbrCornerPos)
    : { right: 0, top: 0, bottom: 0 };
  const cornerNotesBot = cornerAbbrPlacedH1 > 0 && abbrCornerPos === 'bottom-right' && notesOutside && p1FloatNotes ? cornerAbbrPlacedH1 + 2 : 0;
  const p1FloatAbbrHtml = p1FloatAbbr
    ? cornerAbbr
      ? flowBlockHtml(p1FloatAbbr).replace('<div class="abbr">', `<div class="abbr abbr-corner ${abbrCornerPos === 'top-right' ? 'top' : 'bot'}">`)
      : flowBlockHtml(p1FloatAbbr)
    : '';

  const p1BodyHtml = typ ? `
    <div class="typ"><div class="tbl" style="height:${mm(typ.headH)}"><h5>${esc(one!.typical!.heading)}</h5><p>${esc(one!.typical!.line)}</p></div><div class="typr">
    <div style="width:${mm(typ.leftW)}"><div class="drawing" style="height:${mm(typ.drawH)}">${svg}</div>${typ.table ? `<div style="margin-top:${mm(2)}">${renderTbl(typ.table.table, false, typ.leftW)}</div>` : ''}</div>
    <div class="typc" style="width:${mm(typ.colW)}">${typ.right.map((b) => typBlock(b, typ.colW)).join('')}</div></div></div>${revBoxHtml}${contNoticeHtml}` : schPages.length ? `
    <div class="sch">${schHtml(schPages[0])}</div>${revBoxHtml}${contNoticeHtml}` : `${legendSheet ? `
    <div class="lgsheet">${p1LegendHtml}${p1LgBlocks.map((b) => flowBlockHtml(b)).join('')}${revBoxHtml}</div>` : `
    ${notesOutside && p1FloatNotes ? `<div class="main"><div class="drawing">${svg}</div>${flowBlockHtml(p1FloatNotes, p1FloatNotesStyle)}</div>` : `<div class="drawing">${svg}</div>`}${p1TableHtml}${(one?.tables ?? []).map((pt) => `<div class="ptab" data-id="${esc(pt.id)}" style="left:${num(3 + pt.x)}mm;top:${num(3 + pt.y)}mm;width:${num(pt.w)}mm">${pt.svg}</div>`).join('')}`}
    ${strip ? `<div class="strip"><div class="lg">${legendSvg}</div></div>` : ''}
    ${side ? `<div class="side">${legendSvg && !strip ? p1LegendHtml : ''}${p1SideBlocks.map((b) => flowBlockHtml(b)).join('')}${revBoxHtml}</div>` : ''}
    ${!side && !legendSheet && p1FloatAbbrHtml ? p1FloatAbbrHtml : ''}
    ${!side && !legendSheet ? revBoxHtml : ''}
    ${contNoticeHtml}`;

  const renderChrome = (bodyHtml: string, noOverride?: string, withMarkups = true) => {
    const pt = noOverride ? { ...t, number: noOverride } : t;
    const pe = noOverride ? { ...extra, SheetNo: noOverride, DrawingNo: noOverride } : extra;
    return `${border ? `
  <div class="brd">${drawnTitleBlockHtml(border, project, pe, false)}</div>` : ''}
  <div class="frame"><div class="body">${bodyHtml}
  </div>
    ${bandFor(pt, pe)}
  </div>
  ${zones ? `<div class="zn zt">${zoneCells(nx)}</div><div class="zn zb">${zoneCells(nx)}</div><div class="zn zl">${zoneCells(ny, true)}</div><div class="zn zr">${zoneCells(ny, true)}</div>` : ''}${fz.centring && !border ? centringHtml(w, h) : ''}
  ${withMarkups ? markupLayerHtml(one?.markups ?? [], w, h) : ''}${one?.plot?.stamp ? `
  <div class="stamp">${esc(one.plot.stamp)}</div>` : ''}`;
  };

  const contHtmls: string[] = [];
  let contIdx = 0;
  for (const p of typ?.rest ?? []) {
    contIdx++;
    const hdr = `<div class="cont-h">${esc(baseNo || t.title)} — CONTINUATION ${contIdx} OF ${totalCont}</div>`;
    const inner = 'table' in p ? renderTbl(p.table, false, contBodyW1) : `<div class="typr">${p.columns.map((c) => `<div class="typc" style="width:${mm(typ!.colW)}">${c.map((b) => typBlock(b, typ!.colW)).join('')}</div>`).join('')}</div>`;
    contHtmls.push(`<div class="sheet">${renderChrome(`${hdr}<div class="cont-body typ">${inner}</div>${revBoxHtml}`, contNo(contIdx), false)}</div>`);
  }
  for (const ct of typ ? [] : tableConts) {
    contIdx++;
    const hdr = `<div class="cont-h">${esc(baseNo || t.title)} — CONTINUATION ${contIdx} OF ${totalCont}</div>`;
    const inner = `${hdr}<div class="cont-body">${renderTbl(ct, false, contBodyW1)}</div>${revBoxHtml}`;
    contHtmls.push(`<div class="sheet">${renderChrome(inner, contNo(contIdx), false)}</div>`);
  }
  for (const p of schPages.slice(1)) {
    contIdx++;
    const hdr = `<div class="cont-h">${esc(baseNo || t.title)} — CONTINUATION ${contIdx} OF ${totalCont}</div>`;
    contHtmls.push(`<div class="sheet">${renderChrome(`${hdr}<div class="cont-body sch">${schHtml(p)}</div>${revBoxHtml}`, contNo(contIdx), false)}</div>`);
  }
  for (const cols of typ ? [] : flowContPages) {
    contIdx++;
    const hdr = `<div class="cont-h">${esc(baseNo || t.title)} — CONTINUATION ${contIdx} OF ${totalCont}</div>`;
    const colsHtml = `<div class="cont-cols">${cols.map((col) => `<div class="cont-col">${col.map((b) => flowBlockHtml(b)).join('')}</div>`).join('')}</div>`;
    const inner = `${hdr}<div class="cont-body">${colsHtml}</div>${revBoxHtml}`;
    contHtmls.push(`<div class="sheet">${renderChrome(inner, contNo(contIdx), false)}</div>`);
  }

  const legendCapCss = legendCapH1 > 0 ? `
    .lg-cap svg { max-height: ${mm(legendCapH1)}; width: auto; max-width: 100%; margin: 0 auto; }` : '';
  const contCss = totalCont > 0 ? `
    .sheet { position: relative; width: ${w}mm; height: ${h}mm; overflow: hidden; break-inside: avoid; break-after: page; page-break-after: always; }
    .sheet:last-child { break-after: auto; page-break-after: auto; }
    @media print { .sheet { height: 100vh; } }
    .sheet:not(:first-child) .rvb { bottom: 3mm; }
    .cont-h { position: absolute; left: 3mm; right: 3mm; top: 3mm; height: ${mm(5.5)}; line-height: ${mm(5)}; font-size: ${mm(tm)}; font-weight: 700; border-bottom: ${mm(0.25 * lw)} solid #000; }
    .cont-body { position: absolute; left: 3mm; right: 3mm; top: calc(3mm + ${mm(CONT_HDR_MM)}); bottom: ${mm(3 + (revBox ? revH + 2 : 0))}; }
    .cont-body .tbl { position: static; width: 100%; height: auto; overflow: visible; }
    .cont-cols { display: flex; gap: ${mm(3)}; height: 100%; align-items: stretch; }
    .cont-col { flex: 1 1 0; min-width: 0; display: flex; flex-direction: column; gap: ${mm(2)}; }
    .cont-col .cs, .cont-col .abbr, .cont-col .notes, .cont-col .sum { position: static; width: auto; max-height: none; overflow: visible; border: ${mm(0.25 * lw)} solid #000; column-count: 1; }
    .cont-col .sum { margin-top: 0; }
    .cont-note { position: absolute; left: 3mm; bottom: ${strip ? mm(stripH + 1) : '3mm'}; font-size: ${mm(tm * 0.85)}; line-height: ${mm(3.8)}; font-style: italic; }` : '';

  const typCss = typ ? `
    .typ:not(.cont-body) { position: absolute; inset: 3mm; } .typ .tbl { position: static; height: auto; overflow: visible; } .typ .drawing { position: static; }
    .typr { display: flex; gap: ${mm(TYPICAL_GAP_MM)}; align-items: flex-start; } .typr > div { flex: none; } .typc { display: flex; flex-direction: column; gap: ${mm(TYPICAL_BLOCK_GAP_MM)}; }` : '';
  const schCss = schPages.length ? `
    .sch { position: absolute; inset: 3mm; } .sch .tbl { position: static; height: auto; overflow: visible; }
    .schu { display: flex; gap: ${mm(UNDER_GAP_MM)}; margin-top: ${mm(UNDER_TOP_MM)}; } .schn { flex: 1; min-width: 0; }` : '';
  const pagesMarkup = totalCont > 0
    ? `<div class="sheet">${renderChrome(p1BodyHtml)}</div>${contHtmls.join('')}`
    : renderChrome(p1BodyHtml);
  return `<!doctype html><html><head><meta charset="utf-8"><title>${esc(t.number || t.title)}</title><style>
    @page { size: ${w}mm ${h}mm; margin: 0; }
    * { box-sizing: border-box; }
    html, body { margin: 0; width: ${w}mm;${totalCont > 0 ? '' : ` height: ${h}mm;`} font: ${px(9)} Arial, sans-serif; color: #000; background: #fff; }
    .frame { position: absolute; inset: ${border ? `${num(frame.y)}mm ${+(w - frame.x - frame.w).toFixed(2)}mm ${+(h - frame.y - frame.h).toFixed(2)}mm ${num(frame.x)}mm; border: 0` : `10mm 10mm 10mm 20mm; border: ${+(one?.plot?.frame ?? 0.7).toFixed(2)}mm solid ${one?.plot?.ink ?? '#000'}`}; display: flex; flex-direction: column; }
    .brd { position: absolute; left: 0; top: 0; width: ${w}mm; height: ${h}mm; }
    .stamp { position: absolute; left: ${num(frame.x)}mm; bottom: ${zones ? 1.5 : 4}mm; font-size: 2mm; color: #000; white-space: nowrap; }${one?.plot?.css ? `
    ${one.plot.css}` : ''}
    .body { position: relative; flex: 1; min-height: 0; }
    .drawing { position: absolute; inset: 3mm;${cornerRes.top ? ` top: calc(3mm + ${mm(cornerRes.top)});` : ''} right: calc(3mm + ${mm(csW + cornerRes.right)}); bottom: ${mm(3 + stripH + noticeH + tableH + cornerRes.bottom)}; display: flex; align-items: center; justify-content: center; }
    .main { position: absolute; left: 3mm; top: ${cornerRes.top ? `calc(3mm + ${mm(cornerRes.top)})` : '3mm'}; right: calc(3mm + ${mm(csW + cornerRes.right)}); bottom: ${mm(3 + stripH + noticeH + tableH + Math.max(cornerRes.bottom, cornerNotesBot) + (revBox && !side ? revH + 2 : 0))}; display: flex; flex-direction: column; gap: ${mm(2)}; }
    .main .drawing { position: static; flex: 1; min-height: 0; }
    .main .notes { position: static; flex: none; align-self: flex-end; max-width: 100%; border-right: ${mm(0.25 * lw)} solid #000; }
    .tbl { position: absolute; left: 3mm; right: calc(3mm + ${mm(csW)}); bottom: ${mm(3 + stripH + noticeH)}; height: ${mm(tableH)}; font-size: ${mm(tm)}; overflow: hidden; }
    .tbl h5 { margin: 0 0 ${mm(1)}; font-size: ${mm(tm)}; font-weight: 700; } .tbl p { margin: 0; line-height: ${mm(3.6 * tm / 2.5)}; }
    .tbl table { width: 100%; border-collapse: collapse; table-layout: fixed; margin-top: ${mm(1)}; } .tbl th, .tbl td { border: ${mm(0.18 * lw)} solid #000; padding: 0 ${mm(0.8)}; height: ${mm(4.4 * tm / 2.5)}; text-align: center; overflow: hidden; white-space: nowrap; text-overflow: ellipsis; font-weight: 400; }
    .tbl th { font-weight: 700; white-space: normal; height: auto; line-height: 1.1; padding-top: ${mm(0.4)}; padding-bottom: ${mm(0.4)}; } .tbl th.v { vertical-align: bottom; padding: ${mm(0.8)} ${mm(0.3)}; overflow: visible; } .tbl th.v span { display: inline-block; writing-mode: vertical-rl; transform: rotate(180deg); white-space: nowrap; line-height: 1; } .tbl td.l { text-align: left; } .tbl td.r { text-align: right; } .tbl td.m { white-space: pre-line; height: auto; line-height: 1.15; vertical-align: middle; text-align: center; text-overflow: clip; overflow-wrap: break-word; } .tbl tr.sub td { font-weight: 700; } .tbl tr.f td { font-weight: 700; }
    .tbl .tbl-info { display: grid; margin-top: ${mm(1)}; border-top: ${mm(0.18 * lw)} solid #000; border-left: ${mm(0.18 * lw)} solid #000; } .tbl .tbl-info > div { border-right: ${mm(0.18 * lw)} solid #000; border-bottom: ${mm(0.18 * lw)} solid #000; padding: ${mm(0.5)} ${mm(0.8)}; min-height: ${mm(4.4 * tm / 2.5)}; line-height: 1.15; text-align: left; overflow-wrap: break-word; } .tbl .tbl-info > div.ik, .tbl .tbl-info > div.b { font-weight: 700; } .tbl[data-wrap] table { margin-top: ${mm(1.5)}; } .tbl[data-wrap] td { white-space: normal; overflow-wrap: break-word; text-overflow: clip; overflow: visible; height: auto; min-height: ${mm(4.4 * tm / 2.5)}; line-height: 1.15; padding: ${mm(0.5)} ${mm(0.8)}; }
    .tbls { position: absolute; left: 3mm; right: calc(3mm + ${mm(csW)}); bottom: ${mm(3 + stripH + noticeH)}; height: ${mm(tableH)}; display: flex; gap: ${mm(4)}; } .tbls .tbl { position: static; flex: 1 1 0; min-width: 0; height: 100%; }
    .lgsheet { position: absolute; inset: 3mm; display: flex; flex-direction: column; gap: ${mm(3)}; overflow: hidden; }
    .lgsheet .abbr, .lgsheet .notes { position: static; width: auto; border: ${mm(0.25 * lw)} solid #000; }
    .lgsheet .abbr { column-count: ${abbr.length > 24 ? 3 : abbr.length > 8 ? 2 : 1}; }
    .strip { position: absolute; left: 0; right: ${mm(csW)}; bottom: 0; height: ${mm(stripH)}; padding: ${mm(SIDE_PAD_MM)}; border-top: ${mm(0.25 * lw)} solid #000; background: #fff; }
    .lg svg { width: 100%; height: auto; display: block; }
    .ptab { position: absolute; } .ptab svg { display: block; width: 100%; height: auto; }
    .drawing svg { width: 100%; height: 100%; }
    ${tbCss}
    .band { position: relative; flex: none; width: 100%; font-size: ${mm(tm)}; }
    .tb.band { position: static; }
    .rv { position: absolute; left: 0; top: 0; height: 100%; border-collapse: collapse; table-layout: fixed; }
    .rvx { position: absolute; border-left: ${mm(0.5 * lw)} solid #000; }
    .band td.r, .rvb td.r { border: 0; padding: ${mm(0.6)} ${mm(1.5)}; text-align: left; vertical-align: middle; overflow: hidden; white-space: nowrap; text-overflow: ellipsis; }
    .rv td.r { padding: ${mm(0.4)} ${mm(1.5)}; line-height: 1.1; }
    .band tr:first-child td.r { border-top: ${mm(0.5 * lw)} solid #000; }
    .band td.u, .rvb td.u { border-bottom: ${mm(0.2)} solid #999; }
    .band td.h, .rvb td.h { font-size: ${px(7)}; font-weight: 700; text-transform: uppercase; }
    .band td.gen, .rvb td.gen { vertical-align: bottom; font-size: ${px(6.5)}; color: #555; }
    .rvb { position: absolute; right: 0; bottom: ${mm(3 + stripH + noticeH + tableH)}; width: ${mm(tbW)}; border: ${mm(0.25 * lw)} solid #000; background: #fff; font-size: ${mm(tm)}; }
    .rvb table { width: 100%; border-collapse: collapse; table-layout: fixed; }
    .side .rvb, .lgsheet .rvb { position: static; width: auto; margin-top: auto; flex: none; }
    .side .sum + .rvb { margin-top: 0; }
    .notes { position: absolute; right: 0; bottom: ${mm(3 + stripH + noticeH + tableH)}; font-size: ${mm(tm)}; border: ${mm(0.25 * lw)} solid #000; border-right: 0; padding: ${mm(1)} ${mm(2)}; background: #fff; overflow-wrap: break-word; }
    .side .notes { position: static; flex: none; border-right: ${mm(0.25 * lw)} solid #000; }
    .notes ol { margin: ${mm(0.5)} 0 0; padding-left: ${mm(4)}; }
    .side { position: absolute; right: 0; top: 0; width: ${mm(csW)}; bottom: ${tooShort && csW <= tbW ? `-${mm(tooShort)}` : 0}; display: flex; flex-direction: column; gap: ${mm(2)}; overflow: hidden; border-left: ${mm(0.25 * lw)} solid #000; padding: ${mm(SIDE_PAD_MM)}; }
    .side .sum { margin-top: auto; flex: none; border: ${mm(0.25 * lw)} solid #000; font-size: ${mm(tm)}; }
    .sum b { display: block; font-size: ${mm(tm)}; padding: ${mm(1)} ${mm(2)}; border-bottom: ${mm(0.25 * lw)} solid #000; }
    .sum table { width: 100%; border-collapse: collapse; } .sum td { padding: ${mm(0.3)} ${mm(2)}; border-bottom: ${mm(0.15 * lw)} solid #000; } .sum tr:last-child td { border-bottom: 0; } .sum td + td { text-align: right; font-weight: 600; white-space: nowrap; width: ${mm(16)}; }
    .side .abbr, .side .cs { position: static; width: auto; max-height: none; border: ${mm(0.25 * lw)} solid #000; column-count: 1; }
    .side .abbr { column-count: ${csW >= 150 ? 2 : 1}; }
    .abbr { position: absolute; left: 0; bottom: 0; font-size: ${mm(tm)}; border: ${mm(0.25 * lw)} solid #000; border-left: 0; border-bottom: 0; padding: ${mm(1)} ${mm(2)}; background: #fff; column-count: ${abbr.length > 12 ? 2 : 1}; column-gap: ${mm(4)}; }
    .abbr b { display: block; column-span: all; font-size: ${mm(tm)}; margin-bottom: ${mm(0.5)}; }
    .abbr div { break-inside: avoid; white-space: nowrap; } .abbr span { display: inline-block; min-width: ${mm(10)}; padding-right: ${mm(1.5)}; font-weight: 600; }
    .abbr.abbr-corner { left: auto; right: 3mm; width: ${mm(ABBR_CORNER_W)}; border: ${mm(0.25 * lw)} solid #000; column-count: 1; }
    .abbr.abbr-corner.top { top: 3mm; bottom: auto; }
    .abbr.abbr-corner.bot { top: auto; bottom: ${mm(3 + stripH + noticeH)}; }
    .abbr.abbr-corner div { white-space: normal; display: flex; gap: ${mm(1.5)}; }
    .abbr.abbr-corner span { flex: none; min-width: ${mm(10)}; padding-right: 0; }
    .cs { position: absolute; right: 0; top: 0; width: ${mm(csW)}; max-height: 100%; overflow: hidden; border-left: ${mm(0.25 * lw)} solid #000; border-bottom: ${mm(0.25 * lw)} solid #000; background: #fff; font-size: ${mm(tm)}; }
    .cs h5 { margin: 0; padding: ${mm(1)} ${mm(2)}; font-size: ${mm(tm)}; text-align: center; text-decoration: underline; border-bottom: ${mm(0.25 * lw)} solid #000; }
    .cs table { width: 100%; border-collapse: collapse; } .cs td { border-bottom: ${mm(0.15 * lw)} solid #000; padding: ${mm(0.6)} ${mm(1)}; vertical-align: middle; }
    .cs .n { width: ${mm(8)}; text-align: center; } .cs .n span { display: inline-block; min-width: ${mm(4.6)}; line-height: ${mm(4.2)}; border: ${mm(0.25 * lw)} solid #000; border-radius: 50%; font-weight: 700; }
    .cs p { margin: 0; padding: ${mm(1)} ${mm(2)}; font-size: ${mm(tm)}; }
    .zn { position: absolute; display: flex; font-size: 2.5mm; line-height: 1; color: #000; }
    .zt { left: ${FRAME_W - 10}mm; right: 10mm; top: 5mm; height: 5mm; border-top: 0.35mm solid #000; } .zb { left: ${FRAME_W - 10}mm; right: 10mm; bottom: 5mm; height: 5mm; border-bottom: 0.35mm solid #000; }
    .zl { top: 10mm; bottom: 10mm; left: ${FRAME_W - 15}mm; width: 5mm; flex-direction: column; border-left: 0.35mm solid #000; } .zr { top: 10mm; bottom: 10mm; right: 5mm; width: 5mm; flex-direction: column; border-right: 0.35mm solid #000; }
    .zn span { flex: 1; display: flex; align-items: center; justify-content: center; border-left: 0.35mm solid #000; } .zn span:first-child { border-left: 0; }
    .zl span, .zr span { border-left: 0; border-top: 0.35mm solid #000; } .zl span:first-child, .zr span:first-child { border-top: 0; }
    .cm { position: absolute; background: #000; }${legendCapCss}${schCss}${contCss}${typCss}
  </style></head><body>${pagesMarkup}
  </body></html>`;
}

const FRAME_W = 30, FRAME_H = 20, BAND = 44;

/** The size of a drawn SVG, from its viewBox. */
export function svgSize(svg: string): { w: number; h: number } {
  const [, , w, h] = (svg.match(/viewBox=["']([^"']+)["']/)?.[1] ?? '').trim().split(/[\s,]+/).map(Number);
  return w > 0 && h > 0 ? { w, h } : { w: 1000, h: 700 };
}

/** The paper a typical board's sheet takes: the smallest from A3 up that keeps the drawing readable. */
export function typicalPaper(project: Project, t: TypicalSheet, drawing: { w: number; h: number }, notes: string[], legendH: number, tm: number, min: number, chosen?: Paper): { size: Paper; fits: boolean } {
  const on = (size: Paper) => {
    const { body, k } = sheetBody(project, size, 'system');
    return typicalPages(t, drawing, notes, legendH, tm, (body.w - 6) / k, Math.max(20, (body.h - 6) / k - CONT_HDR_MM)).scale * k >= min;
  };
  const size = chosen ?? (['A3', 'A2'] as const).find(on) ?? 'A1';
  return { size, fits: on(size) };
}

/** A sheet table (src/docs/sheetTable.ts) as HTML: title, info block or lines, head, subhead, rows and totals. Beside
 * another (`grow`), it takes the share of the row its column widths ask. */
function tableHtml(t: SheetTable, grow = false, headH?: string): string {
  const total = t.widths.reduce((a, b) => a + b, 0);
  const spanAt = new Map<string, number>(), covered = new Set<string>();
  for (const m of t.merges ?? []) {
    if (m.row < 0 || m.row >= t.rows.length || m.rowSpan < 2) continue;
    const span = Math.min(m.rowSpan, t.rows.length - m.row);
    if (span < 2) continue;
    spanAt.set(`${m.row}:${m.col}`, span);
    for (let k = 1; k < span; k++) covered.add(`${m.row + k}:${m.col}`);
  }
  const vert = new Set(t.verticalHead ?? []);
  const cell = (v: string, i: number, tag = 'td') => `<${tag}${t.left.includes(i) ? ' class="l"' : ''}>${esc(v)}</${tag}>`;
  const groupAt = (i: number) => t.groups?.find((g) => i >= g.at && i < g.at + g.span);
  const headCell = (h: string, i: number) => (vert.has(i) ? `<th class="v"><span>${esc(h)}</span></th>` : cell(h, i, 'th'));
  const bodyCell = (v: string, r: number, c: number) => {
    const key = `${r}:${c}`;
    if (covered.has(key)) return '';
    const span = spanAt.get(key);
    return span ? `<td class="m" rowspan="${span}">${esc(mergedText(v))}</td>` : cell(v, c);
  };
  // Two heading rows with group headings: a column without one stands over both.
  const headHtml = t.groups?.length
    ? `${t.head.map((h, i) => { const g = groupAt(i); return !g ? cell(h, i, `th rowspan="2"`).replace('</th rowspan="2">', '</th>') : i === g.at ? `<th colspan="${g.span}">${esc(g.label)}</th>` : ''; }).join('')}</tr><tr>${t.head.map((h, i) => (groupAt(i) ? cell(h, i, 'th') : '')).join('')}</tr>`
    : `${t.head.map((h, i) => headCell(h, i)).join('')}</tr>`;
  const infoTotal = t.info ? t.info.widths.reduce((a, b) => a + b, 0) : 0;
  const infoHtml = t.info && infoTotal > 0
    ? `<div class="tbl-info" style="grid-template-columns:${t.info.widths.map((w) => `${+((w / infoTotal) * 100).toFixed(2)}%`).join(' ')}">${t.info.rows.flatMap((row) => row.map((c) => `<div class="ik">${esc(c.label)}</div><div class="iv${c.bold ? ' b' : ''}">${esc(c.value)}</div>`)).join('')}</div>`
    : '';
  const linesHtml = t.lines.map((l) => `<p>${esc(l)}</p>`).join('');
  const subHtml = t.subhead
    ? `<tr class="sub"><td colspan="${t.subhead.labelSpan}" class="r">${esc(t.subhead.label)}</td>${t.subhead.cells.map((v) => `<td>${esc(v)}</td>`).join('')}</tr>`
    : '';
  const footSpan = t.footSpan && t.footSpan > 1 ? Math.min(t.footSpan, t.head.length) : 0;
  const footRow = (r: string[]) => {
    if (!footSpan) return `<tr class="f">${r.map((v, i) => cell(v, i)).join('')}</tr>`;
    const label = r.slice(0, footSpan).find((s) => s.trim()) ?? '';
    return `<tr class="f"><td colspan="${footSpan}" class="r">${esc(label)}</td>${r.slice(footSpan).map((v, i) => cell(v, footSpan + i)).join('')}</tr>`;
  };
  return `<div class="tbl"${t.wrap ? ' data-wrap="1"' : ''}${grow ? ` style="flex-grow:${num(total)}"` : ''}><h5>${esc(t.title)}</h5>${t.linesFirst ? linesHtml + infoHtml : infoHtml + linesHtml}<table><colgroup>${t.widths.map((w) => `<col style="width:${+((w / total) * 100).toFixed(2)}%">`).join('')}</colgroup><thead><tr${headH ? ` style="height:${headH}"` : ''}>${headHtml}${subHtml}</thead><tbody>${t.rows.map((r, ri) => `<tr${t.boldRows?.includes(ri) ? ' class="f"' : ''}>${r.map((v, ci) => bodyCell(v, ri, ci)).join('')}</tr>`).join('')}${t.foot.map(footRow).join('')}</tbody></table></div>`;
}

/** Zone references (ISO 5457): fields of about 50 mm along the frame, numbered along the top and bottom, lettered down
 * the sides, in a 5 mm strip outside the frame. */
export const zoneFields = (frameMm: number) => Math.max(2, Math.round(frameMm / 50));
export const zonesOn = (f: SheetFurniture, sheet: NonNullable<DrawingInfo['sheet']>) => f.zones === 'all' || (f.zones === 'large' && (sheet === 'A2' || sheet === 'A1'));
const zoneCells = (n: number, letters = false) => Array.from({ length: n }, (_, i) => `<span>${letters ? String.fromCharCode(65 + i) : i + 1}</span>`).join('');
/** Centring marks: 10 mm lines in from the paper's edges at the frame's middle. */
function centringHtml(w: number, h: number): string {
  const cx = +(FRAME_W - 10 + (w - FRAME_W) / 2).toFixed(2), cy = +(h / 2).toFixed(2);
  return `<div class="cm" style="left:${cx}mm;top:0;width:0.7mm;height:10mm"></div><div class="cm" style="left:${cx}mm;bottom:0;width:0.7mm;height:10mm"></div><div class="cm" style="top:${cy}mm;left:0;height:0.7mm;width:10mm"></div><div class="cm" style="top:${cy}mm;right:0;height:0.7mm;width:10mm"></div>`;
}

/** Whether the legend column's contents fit the paper: the legend (drawn at LEGEND_PX_PER_MM, so its height is known),
 * the cable schedule, the abbreviations and the summary, each at 2.5 mm text, against the drawing area's height. The
 * column clips what does not fit (overflow hidden), so a sheet whose column is full wants a larger paper. */
export function legendColumnFits(project: Project, svg: string, sheet: NonNullable<DrawingInfo['sheet']>, one: SheetInfo): boolean {
  if (one.legendSheet) return true;
  const fz = one.furniture ?? {}, tm = fz.textMm ?? LEGEND_TEXT_MM, r = tm / LEGEND_TEXT_MM; // rows grow with the text
  const legendH = one.legendStrip ? 0 : Number(one.legendSvg?.match(/data-h="([\d.]+)"/)?.[1] ?? 0) / (LEGEND_LABEL_PX / tm);
  const cables = one.cables ?? [], abbr = one.abbreviations ?? (project.drawing?.abbreviations === false ? [] : abbreviationsIn(svg));
  const notes = fz.notesPlace === 'column' || (one.legendStrip && one.legendSvg) ? [...(project.drawing?.notes ?? []), ...(one.notes ?? [])].filter((n) => n.trim()).length : 0;
  if (isAbbrOnlyKind(one.kind) && !one.legendSvg && !cables.length && !one.summary && !notes) return true;
  const parts = [legendH, cables.length ? (7 + cables.length * 5.2 + (cables.some((c) => c.fireRated) ? 5 : 0)) * r : 0, abbr.length ? (6 + abbr.length * 3.6) * r : 0, one.summary ? (6 + one.summary.rows.length * 3.6) * r : 0, notes ? (6 + notes * 4) * r : 0];
  const need = parts.reduce((a, b) => a + b, 0) + parts.filter(Boolean).length * 2 + 2 * SIDE_PAD_MM;
  const { body, k } = sheetBody(project, sheet, one.kind);
  return need * k <= body.h - 6;
}

/** What a sheet of this paper is laid out in (paper mm from the top left): its frame and the room inside it above the
 * title band (body), the furniture scale and the block chosen for the kind of sheet; or, when the paper has a
 * whole-border template (src/model/titleBlock.ts borderOf), the border and its drawing area as frame and body, at
 * full size and with no block of its own. */
export function sheetBody(project: Project, sheet: Paper, kind?: string): { border?: TitleTemplate & { border: Border }; frame: { x: number; y: number; w: number; h: number }; body: { w: number; h: number }; k: number; custom?: TitleTemplate } {
  const { w, h } = SHEET_MM[sheet];
  const border = borderOf(project, sheet);
  if (border) return { border, frame: border.border.area, body: { w: border.border.area.w, h: border.border.area.h }, k: 1 };
  const custom = templateOf(project, templateKindOf(kind));
  const k = furnitureScale(sheet, custom ? templateSize(custom) : undefined);
  const frame = { x: FRAME_W - 10, y: 10, w: w - FRAME_W, h: h - FRAME_H };
  return { frame, body: { w: frame.w, h: +(frame.h - (custom ? templateSize(custom).h : BAND) * k).toFixed(2) }, k, custom };
}

/** One scale for everything around the drawing (title block, revision table, abbreviations, notes). The title block
 * keeps its standard size on every paper from A3 to A1 (180 mm wide, ISO 7200), so its values print at 2.5 mm, the
 * ISO 3098 minimum, and it never grows with the paper or the drawing. On A4 it shrinks only as far as it must to fit
 * (within ≈ 60 % of the width and 30 % of the height). */
export function furnitureScale(sheet: NonNullable<DrawingInfo['sheet']>, tb?: { w: number; h: number }): number {
  const { w, h } = SHEET_MM[sheet];
  const tbW = tb?.w ?? 180, tbH = tb?.h ?? BAND;
  return +Math.min(1, ((w - FRAME_W) * 0.6) / tbW, ((h - FRAME_H) * 0.3) / tbH).toFixed(3);
}

/** The title block for one SLD page of a report, with the same fields, template and look as a drawing sheet. */
export function pageTitleBlock(project: Project, one: SheetInfo, sheet: NonNullable<DrawingInfo['sheet']> = 'A3', k = 1): { css: string; html: string; w: number; h: number } {
  const t = sheetTitleBlock(project, one);
  const custom = templateOf(project, 'report');
  const extra: Record<string, string> = { SheetNo: one.no, SheetTitle: one.title, SheetCount: String(one.count), SheetIndex: String(one.index), SheetSize: sheet, DrawingNo: one.no, DrawingTitle: one.title, Status: one.status ?? '', Scale: t.scale,
    ...(one.rev ? { Rev: one.rev } : {}), ...(one.date ? { RevDate: fmtDate(one.date) } : {}), ...(one.drawnBy ? { DrawnBy: one.drawnBy } : {}), ...(one.checkedBy ? { CheckedBy: one.checkedBy } : {}) };
  const size = custom ? templateSize(custom) : { w: 180, h: STD_TB_H };
  return { ...titleBlockFragment(project, t, custom, extra, one, sheet, k), w: size.w * k, h: size.h * k };
}
