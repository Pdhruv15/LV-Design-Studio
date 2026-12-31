import type { DrawingInfo, Project } from '../types';
import { svgToDxf } from '../diagram/exportSvg';
import { toDxf, type Dashed, type DxfPrimitive } from './dxf';
import { ABBR_CORNER_W, cornerAbbrReserve, defaultSideMm, isAbbrOnlyKind, sheetBody, sheetTitleBlock, SHEET_MM, zoneFields, zonesOn, type SheetInfo } from './sldSheet';
import { LEGEND_LABEL_PX, LEGEND_TEXT_MM } from '../diagram/legendLayout';
import { mergedText, splitSheetTable, TABLE_INFO_GAP_MM, TABLE_LINE_MM, TABLE_ROW_MM, TABLE_TITLE_MM, TABLE_WRAP_LINE_MM, tableBodyRowHeights, tableColWidths, tableFootRowHeights, tableHeadMm, tableHeightMm, tableInfoRowHeights, tableSubheadMm, type SheetTable } from './sheetTable';
import { abbreviationsIn } from './sldNotes';
import { fillParams } from '../model/params';
import { FIRE_NOTE } from '../model/cableRefs';
import { MAX_REV_ROWS, revRowsIn, revRowValues, templateSize } from '../model/titleBlock';
import { drawnTitleBlockDxf, templateTitleBlockDxf, type TitleDetail } from './titleBlockDxf';
import { CAP_EM, LINE_EM, textInBox, textWidth, wrapDxfText, type DxfBox } from './dxfLayout';
import { schedulePages, scheduleNotes, UNDER_GAP_MM, UNDER_TOP_MM } from './scheduleSheet';
import { typicalPages, TYPICAL_BLOCK_GAP_MM, TYPICAL_GAP_MM, type TypicalBlock } from './typicalLayout';
import { MARKUP_LAYERS, markupDxf } from '../model/sheetMarkup';

/** Paper-sized, editable R12 drawings. Overflow is placed on additional
 * sheets, never discarded or drawn across the diagram. */
export const SHEET_LAYERS: Record<string, number> = {
  'E-FRAME': 7, 'E-TITLE': 7, 'E-LEGEND': 8, 'E-NOTES': 7, 'E-SYMBOL': 3, 'E-CABLE': 7, 'E-BUSBAR': 1, 'E-TEXT': 7, 'E-RESULT': 4, 'E-PANEL': 8, ...MARKUP_LAYERS
};
/** The PDF's title block font sizes (src/docs/sldSheet.ts, titleBlockFragment) in CSS px, and the mm of one px. */
const PX_MM = 25.4 / 96, TB_LABEL_PX = 6.5, TB_VALUE_PX = 9.5, TITLE_VALUE_PX = 13, REV_HEAD_PX = 7;
const LAYER_OF: Record<string, string> = { SYMBOL: 'E-SYMBOL', CABLE: 'E-CABLE', BUSBAR: 'E-BUSBAR', TEXT: 'E-TEXT', RESULT: 'E-RESULT', PANEL: 'E-PANEL' };
type SheetSize = NonNullable<DrawingInfo['sheet']>;
export interface DxfSheetPage { data: string; index: number; count: number; continuation: boolean; warnings: string[] }
const rect = (layer: string, b: DxfBox): DxfPrimitive => ({ type: 'polyline', layer, closed: true, points: [[b.x, b.y], [b.x + b.w, b.y], [b.x + b.w, b.y + b.h], [b.x, b.y + b.h]] });

function sizeOf(svg: string) {
  const match = svg.match(/viewBox=["']([^"']+)["']/);
  if (!match) return { x: 0, y: 0, w: 1000, h: 700 };
  const a = match[1].trim().split(/[\s,]+/).map(Number);
  if (a.length !== 4 || !a.every(Number.isFinite) || a[2] <= 0 || a[3] <= 0) throw new Error('The drawing has an invalid SVG viewBox.');
  return { x: a[0], y: a[1], w: a[2], h: a[3] };
}

function shift(p: DxfPrimitive, dx: number, dy = 0): DxfPrimitive {
  switch (p.type) {
    case 'line': return { ...p, x1: p.x1 + dx, y1: p.y1 + dy, x2: p.x2 + dx, y2: p.y2 + dy };
    case 'polyline': case 'solid': return { ...p, points: p.points.map(([x, y]) => [x + dx, y + dy]) };
    case 'insert': return { ...p, x: p.x + dx, y: p.y + dy, attribs: p.attribs.map((a) => ({ ...a, x: a.x + dx, y: a.y + dy })), ...(p.extent ? { extent: [[p.extent[0][0] + dx, p.extent[0][1] + dy], [p.extent[1][0] + dx, p.extent[1][1] + dy]] as [[number, number], [number, number]] } : {}) };
    default: return { ...p, x: p.x + dx, y: p.y + dy };
  }
}

function placeSvg(svg: string, box: DxfBox, layer?: string, centre = true): { items: DxfPrimitive[]; usedH: number; scale: number } {
  if (box.w <= 0 || box.h <= 0) throw new Error('The title block leaves no room for the drawing.');
  const source = sizeOf(svg);
  const s = Math.min(box.w / source.w, box.h / source.h);
  const dw = source.w * s, dh = source.h * s;
  const ox = box.x + (centre ? (box.w - dw) / 2 : 0);
  const oy = box.y + (centre ? (box.h - dh) / 2 : box.h - dh);
  const items = svgToDxf(svg, source.h).map((q): DxfPrimitive => {
    const L = layer ?? LAYER_OF[q.layer] ?? 'E-SYMBOL';
    // A dashed element keeps one entity; its linetype follows its length on paper (dash 3 mm, or 1.5 mm when short);
    // a dash-dot element is drawn dash-dot, and a panel frame with the closer panel dashes.
    const { dashed, ...p } = q as typeof q & { dashed?: Dashed };
    const lt = (mm: number): { linetype?: string } => dashed ? { linetype: dashed === 'dashdot' ? 'LV-DASHDOT' : q.layer === 'PANEL' ? 'LV-PANEL' : mm < 18 ? 'LV-DASHED2' : 'LV-DASHED' } : {};
    const run = (pts: [number, number][], closed?: boolean) => pts.reduce((a, c, j) => a + (j ? Math.hypot(c[0] - pts[j - 1][0], c[1] - pts[j - 1][1]) : 0), closed && pts.length ? Math.hypot(pts[0][0] - pts[pts.length - 1][0], pts[0][1] - pts[pts.length - 1][1]) : 0) * s;
    const X = (x: number) => ox + (x - source.x) * s, Y = (y: number) => oy + (y + source.y) * s;
    switch (p.type) {
      case 'line': return { ...p, layer: L, x1: X(p.x1), y1: Y(p.y1), x2: X(p.x2), y2: Y(p.y2), ...lt(Math.hypot(p.x2 - p.x1, p.y2 - p.y1) * s), ...(p.width ? { width: p.width * s } : {}) };
      case 'polyline': return { ...p, layer: L, points: p.points.map(([a, b]) => [X(a), Y(b)]), ...lt(run(p.points, p.closed)), ...(p.width ? { width: p.width * s } : {}) };
      case 'solid': return { ...p, layer: L, points: p.points.map(([a, b]) => [X(a), Y(b)]) };
      case 'circle': return { ...p, layer: L, x: X(p.x), y: Y(p.y), r: p.r * s, ...lt(2 * Math.PI * p.r * s) };
      case 'text': return { ...p, layer: L, x: X(p.x), y: Y(p.y), height: p.height * s, ...(p.width ? { width: p.width * s } : {}) };
      case 'insert': return { ...p, layer: L, x: X(p.x), y: Y(p.y), scale: (p.scale ?? 1) * s, ...(p.extent ? { extent: [[X(p.extent[0][0]), Y(p.extent[0][1])], [X(p.extent[1][0]), Y(p.extent[1][1])]] as [[number, number], [number, number]] } : {}) };
    }
  });
  return { items, usedH: dh, scale: s };
}

interface FlowLine { text: string; layer: string; heading?: boolean; section: string; blockLines?: number }

/** Lay out every physical sheet before serializing it, so file/ZIP export
 * and the single-file API share the same complete output. */
function sheetPages(project: Project, svg: string, size: SheetSize, one?: SheetInfo): { items: DxfPrimitive[][]; warnings: string[] } {
  const { w, h } = SHEET_MM[size];
  // A whole-border template for the paper: its block at the paper's origin in place of the frame, zone strip and title
  // band; everything else inside its drawing area (y up here).
  const lay = sheetBody(project, size, one?.kind), border = lay.border, custom = lay.custom, k = lay.k;
  const frame = border ? { x: lay.frame.x, y: h - lay.frame.y - lay.frame.h, w: lay.frame.w, h: lay.frame.h } : { x: 20, y: 10, w: w - 30, h: h - 20 };
  const t = sheetTitleBlock(project, one);
  const dims = custom ? templateSize(custom) : { w: 180, h: 44 };
  if (custom && [...custom.cols, ...custom.rows].some((v) => !Number.isFinite(v) || v <= 0)) throw new Error('The title block needs positive row heights and column widths.');
  const extra: Record<string, string> = {
    SheetNo: t.number, DrawingNo: t.number, SheetTitle: t.title, DrawingTitle: t.title,
    SheetCount: String(one?.count ?? 1), SheetIndex: String(one?.index ?? 1), SheetSize: size,
    Status: one?.status ?? '', Scale: t.scale, Rev: t.revision, RevDate: t.date,
    ...(one?.history?.length ? { RevDescription: t.history[0]?.description ?? '' } : {}),
    ...(one?.drawnBy ? { DrawnBy: t.drawnBy } : {}), ...(one?.checkedBy ? { CheckedBy: t.checkedBy } : {}), ...(one?.approvedBy ? { ApprovedBy: t.approvedBy } : {}),
    ...revRowValues(sheetTitleBlock(project, one, MAX_REV_ROWS).history)
  };
  const fz = one?.furniture ?? {}, tm = fz.textMm ?? LEGEND_TEXT_MM;
  const warnings: string[] = [], details: TitleDetail[] = [];
  const title: DxfPrimitive[] = [];
  const bounded = (b: DxfBox, value: string, height: number, label: string) => {
    let items = textInBox('E-TITLE', b, value, height, 'left', height / CAP_EM * LINE_EM);
    if (items.some((p) => p.type === 'text' && (p.width ?? 0) < textWidth(p.text, p.height) * 0.55)) {
      const reference = details.length + 1;
      details.push({ label: `[${reference}] ${label}`, value });
      items = textInBox('E-TITLE', b, `[${reference}]`, height, 'left', height / CAP_EM * LINE_EM);
    }
    title.push(...items);
  };
  const tbW = border ? 0 : dims.w * k;
  const tbx = frame.x + frame.w - tbW;
  const cells: [string, string, number][][] = [
    [['Company / consultant', t.company, 3]],
    [['Project', t.project, 2], ['Owner', t.owner, 1]],
    [[`Drawing title${one?.status ? ` - ${one.status}` : ''}`, t.title, 3]],
    [['Drawing no.', t.number, 1], ['Revision', t.revision, 1], ['Date', t.date, 1]],
    [['Drawn', t.drawnBy, 1], ['Checked', t.checkedBy, 1], ['Approved', t.approvedBy, 1]],
    [['Sheet', `${one?.index ?? 1} of ${one?.count ?? 1} - ${size} - Scale ${t.scale}`, 2], ['System', `${project.voltageV} V, 3Ph + N, ${project.frequencyHz} Hz`, 1]]
  ];
  // Grow ordinary rows to accommodate wrapped values; exceptionally large
  // values are listed in the additional-information area instead of crushed.
  const rows = cells.map((row, i) => Math.max([7.6, 8.4, 9, 6.4, 6.3, 6.3][i] * k, ...row.map(([, value, span]) => {
    const height = (i === 2 ? TITLE_VALUE_PX : TB_VALUE_PX) * PX_MM * CAP_EM * k;
    const count = Math.min(3, Math.max(1, wrapDxfText(value, tbW * span / 3 - 3 * k, height).length));
    return 2.7 * k + count * height / CAP_EM * LINE_EM;
  })));
  // The revision lines: the issues (up to 4), or the fixed 6 or 8 of the sheet furniture, blank ones included.
  const issued = t.history.length ? t.history : [{ id: '-', date: '', description: 'Not issued' }];
  const revLines = one?.furniture?.revRows ?? issued.length;
  const history = [...issued.slice(0, revLines), ...Array.from({ length: Math.max(0, revLines - issued.length) }, () => ({ id: '', date: '', description: '' }))];
  // The band along the frame's foot is as high as the title block (a template too short for the revision table makes
  // it higher), and the revision table beside the block follows its rows. Every line is drawn once: the frame is the
  // band's foot and outer edges, one line its top.
  const titleH = border ? 0 : custom ? dims.h * k : rows.reduce((a, b) => a + b, 0);
  const band = border ? 0 : Math.max(titleH, (5 + history.length * 4.5) * k);
  if (!border && (!Number.isFinite(band) || band > frame.h * 0.65 || !Number.isFinite(tbW) || tbW <= 0 || tbW >= frame.w)) throw new Error('The title block is too large for the selected paper size.');
  const titleBox = { x: tbx, y: frame.y, w: tbW, h: titleH };
  const bandTop = frame.y + band, titleTop = frame.y + titleH;
  // A template draws its own grid, its top edge included; a revision table standing taller closes its side above it.
  if (!border) title.push({ type: 'line', layer: 'E-TITLE', x1: frame.x, y1: bandTop, x2: custom ? tbx : frame.x + frame.w, y2: bandTop });
  if (band > titleH + 1e-6) title.push({ type: 'line', layer: 'E-TITLE', x1: tbx, y1: titleTop, x2: tbx, y2: bandTop });
  if (border) {
    // The whole border as one block with attributes at the paper's origin, at its own size.
    const result = drawnTitleBlockDxf(border, project, { x: 0, y: 0, w, h }, extra);
    title.push(...result.items); warnings.push(...result.warnings);
  } else if (custom) {
    const result = templateTitleBlockDxf(custom, project, titleBox, extra, t.history);
    title.push(...result.items); warnings.push(...result.warnings); details.push(...result.details);
  } else {
    title.push({ type: 'line', layer: 'E-TITLE', x1: tbx, y1: frame.y, x2: tbx, y2: bandTop });
    let top = bandTop;
    cells.forEach((row, i) => {
      const rh = rows[i], bottom = top - rh;
      if (i) title.push({ type: 'line', layer: 'E-TITLE', x1: tbx, y1: top, x2: tbx + tbW, y2: top });
      let x = tbx;
      row.forEach(([label, value, span]) => {
        const cw = tbW * span / 3;
        if (x > tbx) title.push({ type: 'line', layer: 'E-TITLE', x1: x, y1: bottom, x2: x, y2: top });
        bounded({ x: x + 1.5 * k, y: top - 2.4 * k, w: cw - 3 * k, h: 2.1 * k }, label.toUpperCase(), TB_LABEL_PX * PX_MM * CAP_EM * k, `${label} caption`);
        bounded({ x: x + 1.5 * k, y: bottom + 0.3 * k, w: cw - 3 * k, h: rh - 2.7 * k }, value, (i === 2 ? TITLE_VALUE_PX : TB_VALUE_PX) * PX_MM * CAP_EM * k, label);
        x += cw;
      });
      top = bottom;
    });
    if (t.logo) warnings.push('DXF omits the raster logo; the logo is available in the PDF.');
  }
  const rvw = frame.w - tbW;
  const revCols = [0, 0.14, 0.36, 1];
  const blockRows = custom ? custom.rows.map((v) => v * k) : rows;
  const revRows = blockRows.length > history.length && band === titleH ? blockRows : [5 * k, ...Array<number>(history.length).fill((band - 5 * k) / history.length)];
  let revTop = bandTop;
  if (!border) [['REV', 'DATE', 'DESCRIPTION'], ...history.map((r) => [r.id, r.date, r.description])].forEach((row, i) => {
    const rh = revRows[i], bottom = revTop - rh;
    // The ruled line under the row, unless that is the frame's own foot.
    if (bottom > frame.y + 1e-6) title.push({ type: 'line', layer: 'E-TITLE', x1: frame.x, y1: bottom, x2: frame.x + rvw, y2: bottom });
    row.forEach((s, j) => bounded({ x: frame.x + rvw * revCols[j] + k, y: bottom + 0.5 * k, w: rvw * (revCols[j + 1] - revCols[j]) - 2 * k, h: rh - k }, s, (i ? tm * CAP_EM : REV_HEAD_PX * PX_MM * CAP_EM) * k,
      i ? `Revision ${row[0]}${j === 2 ? ' description' : j === 1 ? ' date' : ''}` : s));
    revTop = bottom;
  });

  const bodyBottom = frame.y + band + 3;
  const bodyTop = frame.y + frame.h - 3;
  const bodyH = bodyTop - bodyBottom;
  const colW = Math.min(defaultSideMm(one) * k, frame.w * 0.4);
  const contentW = colW - 4 * k;
  // Column text at a 2.5 mm font (ISO 3098) or the set's 3.5 mm, as the PDF prints it, in capitals of 0.716 of that and
  // the PDF's line pitch (3.6 mm at 2.5); A4 alone shrinks it with the furniture.
  const cap = Math.max(1.5, tm * CAP_EM * k), headingCap = cap;
  const step = Math.max(3.6 * tm / 2.5 * k, cap * LINE_EM), headingStep = step + 0.5 * k;
  const flow: FlowLine[] = [];
  const section = (heading: string, values: string[], layer = 'E-LEGEND') => {
    const content = values.flatMap((value) => {
      const lines = wrapDxfText(value, contentW, cap);
      return lines.map((text, i): FlowLine => ({ text, layer, section: heading, ...(i === 0 ? { blockLines: lines.length } : {}) }));
    });
    if (!content.length) return;
    flow.push({ text: heading, layer, heading: true, section: heading });
    flow.push(...content);
  };
  const cables = one?.cables ?? [];
  const abbr = one?.abbreviations ?? (project.drawing?.abbreviations === false ? [] : abbreviationsIn(svg));
  const notes = (one?.notesOff ? [] : [...(project.drawing?.notes ?? []), ...(one?.notes ?? [])]).filter((n) => n.trim()).map((n, i) => `${i + 1}. ${fillParams(n, project, extra)}`);
  const borderRevs = border && !revRowsIn(border) ? history.filter((r) => r.id).map((r) => `${r.id}   ${r.date}   ${r.description}`) : [];
  const legend = one?.legendSvg ?? '';
  const legendSheet = !!one?.legendSheet;
  const abbrOnlyKind = isAbbrOnlyKind(one?.kind);
  const otherSide = !!legend || cables.length > 0 || notes.length > 0 || details.length > 0 || !!one?.summary || borderRevs.length > 0;
  const cornerAbbr = !legendSheet && abbrOnlyKind && !otherSide && abbr.length > 0;
  if (cables.length) section('CABLE SCHEDULE', [...cables.map((c) => `(${c.ref})${c.fireRated ? ' *' : ''}  ${c.text}`), ...(cables.some((c) => c.fireRated) ? [`NOTE: ${FIRE_NOTE}`] : [])]);
  if (abbr.length && !cornerAbbr) section('ABBREVIATIONS', abbr.map(([a, d]) => `${a}   ${d}`));
  if (notes.length) section('NOTES', notes, 'E-NOTES');
  if (details.length) section('TITLE BLOCK DETAILS', details.map((d) => `${d.label}: ${d.value}`), 'E-NOTES');
  if (one?.summary) section(one.summary.title, one.summary.rows.map(([a, v]) => `${a}   ${v}`));
  // A border without revision rows of its own: the app's revision table as lines of the column.
  if (borderRevs.length) section('REVISIONS', borderRevs, 'E-TITLE');
  const side = !legendSheet && !one?.typical && !!(legend || flow.length);
  // Sheet furniture outside the frame: zone references in a 5 mm strip (numbers along the top and bottom, letters down
  // the sides, fields of about 50 mm) and centring marks, on every page of the sheet.
  const outside: DxfPrimitive[] = [];
  if (!border && zonesOn(fz, size)) {
    const nx = zoneFields(frame.w), ny = zoneFields(frame.h), cw = frame.w / nx, ch = frame.h / ny, th = 2.5;
    outside.push(rect('E-FRAME', { x: frame.x - 5, y: frame.y - 5, w: frame.w + 10, h: frame.h + 10 }));
    for (let i = 0; i < nx; i++) {
      const x = frame.x + i * cw;
      if (i) outside.push({ type: 'line', layer: 'E-FRAME', x1: x, y1: frame.y - 5, x2: x, y2: frame.y }, { type: 'line', layer: 'E-FRAME', x1: x, y1: frame.y + frame.h, x2: x, y2: frame.y + frame.h + 5 });
      for (const y of [frame.y - 5, frame.y + frame.h]) outside.push({ type: 'text', layer: 'E-FRAME', x: x + cw / 2, y: y + (5 - th) / 2, height: th, text: String(i + 1), align: 'center' });
    }
    for (let i = 0; i < ny; i++) {
      const yTop = frame.y + frame.h - i * ch; // lettered from the top
      if (i) outside.push({ type: 'line', layer: 'E-FRAME', x1: frame.x - 5, y1: yTop, x2: frame.x, y2: yTop }, { type: 'line', layer: 'E-FRAME', x1: frame.x + frame.w, y1: yTop, x2: frame.x + frame.w + 5, y2: yTop });
      for (const x of [frame.x - 2.5, frame.x + frame.w + 2.5]) outside.push({ type: 'text', layer: 'E-FRAME', x, y: yTop - ch / 2 - th / 2, height: th, text: String.fromCharCode(65 + i), align: 'center' });
    }
  }
  if (fz.centring && !border) {
    const cx = frame.x + frame.w / 2, cy = h / 2;
    outside.push({ type: 'line', layer: 'E-FRAME', x1: cx, y1: h, x2: cx, y2: h - 10, width: 0.7 }, { type: 'line', layer: 'E-FRAME', x1: cx, y1: 0, x2: cx, y2: 10, width: 0.7 },
      { type: 'line', layer: 'E-FRAME', x1: 0, y1: cy, x2: 10, y2: cy, width: 0.7 }, { type: 'line', layer: 'E-FRAME', x1: w, y1: cy, x2: w - 10, y2: cy, width: 0.7 });
  }
  const pages: DxfPrimitive[][] = [];
  const base = () => [rect('E-FRAME', { x: 0, y: 0, w, h }), ...(border ? [] : [rect('E-FRAME', frame)]), ...outside, ...title];
  const first = base(); pages.push(first);
  const colX = frame.x + frame.w - colW;
  let cursor = 0;
  const writeColumn = (out: DxfPrimitive[], x: number, top: number, bottom: number) => {
    let y = top;
    if (cursor && cursor < flow.length && !flow[cursor].heading) {
      out.push(...textInBox(flow[cursor].layer, { x: x + 2 * k, y: y - headingStep, w: contentW, h: headingStep }, `${flow[cursor].section} - continued`, headingCap));
      y -= headingStep;
    }
    while (cursor < flow.length) {
      const line = flow[cursor], height = line.heading ? headingStep : step;
      const blockHeight = (line.blockLines ?? 1) * step;
      const nextHeight = (flow[cursor + 1]?.blockLines ?? 1) * step;
      // Keep ordinary schedule rows together. Exceptionally long paragraphs
      // can continue across columns without losing any of their lines.
      const needed = line.heading ? height + (nextHeight <= top - bottom - height ? nextHeight : step)
        : line.blockLines && blockHeight <= top - bottom - headingStep ? blockHeight : height;
      if (y - needed < bottom - 1e-8) break;
      out.push(...textInBox(line.layer, { x: x + 2 * k, y: y - height, w: contentW, h: height }, line.text, line.heading ? headingCap : cap));
      y -= height; cursor++;
    }
  };
  if (side) {
    // The legend column's edge runs from the title block's top line (the band's, when the column is wider) to the frame's.
    first.push({ type: 'line', layer: 'E-LEGEND', x1: colX, y1: colX >= tbx - 1e-6 ? titleTop : bandTop, x2: colX, y2: frame.y + frame.h });
    let top = bodyTop;
    if (legend && !one?.legendStrip) {
      // Drawn for the column's width (src/diagram/legendLayout.ts), so at that width its labels are 2.5 mm; the
      // schedules and notes take the room below, and what does not fit goes on a continuation sheet.
      const r = placeSvg(legend, { x: colX + 2 * k, y: bodyBottom, w: contentW, h: bodyH }, 'E-LEGEND', false);
      first.push(...r.items); top -= r.usedH + 3 * k;
    }
    writeColumn(first, colX, top, bodyBottom);
  }
  if (one?.typical) {
    // A typical board's sheet, page for page as the PDF: the drawing over the schedule, the list and notes beside them.
    const bw = (frame.w - 6) / k, notice = Math.max(5, 4 * k), avail = (bodyH - notice) / k, legendH = legend ? Number(legend.match(/data-h="([\d.]+)"/)?.[1] ?? 0) / (LEGEND_LABEL_PX / tm) : 0;
    const own = [...notes.map((n) => n.replace(/^\d+\. /, '')), ...details.map((d) => `${d.label}: ${d.value}`), ...borderRevs];
    const p = typicalPages(one.typical, sizeOf(svg), own, legendH, tm, bw, avail), colMm = p.colW * k;
    const table = (page: DxfPrimitive[], t: SheetTable, x: number, top: number, wide: number, h1: number) => page.push(...tableDxf(t, { x, y: top - h1 * k, w: wide, h: h1 * k }, tm * k, k));
    const column = (page: DxfPrimitive[], blocks: TypicalBlock[], x: number, from: number) => {
      let y = from;
      for (const b of blocks) {
        if ('table' in b) table(page, b.table, x, y, colMm, b.h);
        else if ('notes' in b) { let ny = y; for (const line of ['NOTES', ...scheduleNotes(b.notes).flatMap((n) => wrapDxfText(n, colMm, cap))]) { page.push(...textInBox('E-NOTES', { x, y: ny - step, w: colMm, h: step }, line, cap)); ny -= step; } }
        else page.push(...placeSvg(legend, { x, y: y - b.h * k, w: colMm, h: b.h * k }, 'E-LEGEND', false).items);
        y -= (b.h + TYPICAL_BLOCK_GAP_MM) * k;
      }
    };
    const x0 = frame.x + 3, top = bodyTop - p.headH * k;
    first.push(...textInBox('E-NOTES', { x: x0, y: bodyTop - 5 * k, w: frame.w - 6, h: 5 * k }, one.typical.heading, headingCap), ...textInBox('E-NOTES', { x: x0, y: bodyTop - 5 * k - step, w: frame.w - 6, h: step }, one.typical.line, cap));
    const drawn = placeSvg(svg, { x: x0, y: top - p.drawH * k, w: p.leftW * k, h: p.drawH * k });
    first.push(...drawn.items);
    if (drawn.items.some((q) => q.type === 'text' && q.text.trim() && q.height < 1.5)) warnings.push('Some diagram labels are smaller than 1.5 mm; use a larger paper size or split the drawing for readability.');
    if (p.table) table(first, p.table.table, x0, top - (p.drawH + 2) * k, p.leftW * k, p.table.h);
    column(first, p.right, x0 + (p.leftW + TYPICAL_GAP_MM) * k, top);
    p.rest.forEach((r, i) => {
      const page = base(), y = bodyTop - notice;
      pages.push(page);
      page.push(...textInBox('E-NOTES', { x: x0, y, w: frame.w - 6, h: notice }, `${t.number || 'SLD'} - CONTINUATION ${i + 1} OF ${p.rest.length}`, headingCap));
      if ('table' in r) table(page, r.table, x0, y, frame.w - 6, r.h);
      else r.columns.forEach((c, j) => column(page, c, x0 + j * (p.colW + TYPICAL_GAP_MM) * k, y));
    });
    if (p.rest.length) first.push(...textInBox('E-NOTES', { x: x0, y: bodyBottom, w: frame.w - 6, h: notice }, `Additional information: ${p.rest.length} continuation sheet${p.rest.length > 1 ? 's' : ''}`, Math.max(1.5, 1.9 * k)));
    first.push(...markupDxf(one.markups ?? [], h));
    return { items: pages, warnings };
  }
  if (one?.schedule) {
    // A schedule sheet, page for page as the PDF: the table from the top, then the small table beside the notes.
    const bw = (frame.w - 6) / k, notice = Math.max(5, 4 * k), avail = (bodyH - notice) / k;
    const parts = schedulePages(one.schedule, tm, bw, avail);
    const notesAt = (page: DxfPrimitive[], notes: string[], x: number, y: number, w: number) => {
      let ny = y;
      for (const line of ['NOTES', ...scheduleNotes(notes).flatMap((n) => wrapDxfText(n, w, cap))]) { page.push(...textInBox('E-NOTES', { x, y: ny - step, w, h: step }, line, cap)); ny -= step; }
    };
    parts.forEach((p, i) => {
      const page = i ? base() : first;
      if (i) pages.push(page);
      let top = bodyTop;
      if (i) { page.push(...textInBox('E-NOTES', { x: frame.x + 3, y: top - notice, w: frame.w - 6, h: notice }, `${t.number || 'SCHEDULE'} - CONTINUATION ${i} OF ${parts.length - 1}`, headingCap)); top -= notice; }
      if (p.table) { const h1 = tableHeightMm(p.table, tm, bw) * k; page.push(...tableDxf(p.table, { x: frame.x + 3, y: top - h1, w: frame.w - 6, h: h1 }, tm * k, k)); top -= h1; }
      if (p.under) {
        top -= UNDER_TOP_MM * k;
        let x = frame.x + 3;
        for (const c of p.under.columns) {
          const w2 = c.widthMm * k;
          if (c.table) { const h2 = tableHeightMm(c.table, tm, c.widthMm) * k; page.push(...tableDxf(c.table, { x, y: top - h2, w: w2, h: h2 }, tm * k, k)); }
          else notesAt(page, c.notes ?? [], x, top - 2 * k, w2);
          x += w2 + UNDER_GAP_MM * k;
        }
        if (p.under.notes) notesAt(page, p.under.notes, frame.x + 3, top - (p.under.columns.length ? p.under.heightMm + UNDER_TOP_MM : 0) * k, frame.w - 6);
      }
    });
    if (parts.length > 1) first.push(...textInBox('E-NOTES', { x: frame.x + 3, y: bodyBottom, w: frame.w - 6, h: notice }, `Additional information: ${parts.length - 1} continuation sheet${parts.length > 2 ? 's' : ''}`, Math.max(1.5, 1.9 * k)));
    first.push(...markupDxf(one.markups ?? [], h));
    return { items: pages, warnings };
  }
  if (legendSheet) {
    // The legend across the sheet, then the abbreviations and notes in columns under it; nothing else is drawn.
    const legendH = legend ? Number(legend.match(/data-h="([\d.]+)"/)?.[1] ?? 0) / (LEGEND_LABEL_PX / tm) * k : 0;
    let top = bodyTop;
    if (legend) { first.push(...placeSvg(legend, { x: frame.x + 3, y: bodyTop - legendH, w: frame.w - 6, h: legendH }, 'E-LEGEND', false).items); top -= legendH + 3 * k; }
    const columns = Math.max(1, Math.floor((frame.w - 6) / colW));
    const start = cursor, colItems: DxfPrimitive[] = [];
    for (let j = 0; j < columns && cursor < flow.length; j++) writeColumn(colItems, frame.x + 3 + j * colW, top, bodyBottom);
    if (cursor < flow.length) {
      // Multi-page legend sheet: reserve the continuation notice band along the foot so it does not overlap column text.
      cursor = start;
      const reserve = Math.max(5, 4 * k);
      for (let j = 0; j < columns && cursor < flow.length; j++) writeColumn(first, frame.x + 3 + j * colW, top, bodyBottom + reserve);
    } else first.push(...colItems);
  }
  // Stack the foot bands inside the drawing area cleanly from the bottom up (matching the PDF's strip -> table ->
  // drawing order, with DXF's continuation notice below them when continuation sheets are needed):
  //   [notice] -> [legend strip] -> [under-drawing table] -> [drawing].
  // An oversized table that leaves too little room for the drawing moves onto continuation sheet(s), splitting across
  // pages when taller than one continuation body so export never fails or overflows the frame.
  const strip = !legendSheet && !!legend && !!one?.legendStrip;
  const stripH = strip ? (Number(legend.match(/data-h="([\d.]+)"/)?.[1] ?? 0) / (LEGEND_LABEL_PX / tm) + 4) * k : 0;
  const table = one?.table, table2 = table ? one?.table2 : undefined;
  const drawAreaW = frame.w - 6 - (side ? colW : 0);
  let tableW1 = drawAreaW, tableW2 = drawAreaW;
  if (table && table2) {
    const wa = table.widths.reduce((a, b) => a + b, 0), wb = table2.widths.reduce((a, b) => a + b, 0), gap = 4 * k;
    tableW1 = (drawAreaW - gap) * wa / (wa + wb);
    tableW2 = drawAreaW - gap - tableW1;
  }
  const tableH = table ? Math.max(tableHeightMm(table, tm, tableW1 / k), table2 ? tableHeightMm(table2, tm, tableW2 / k) : 0) * k : 0;
  // Corner abbreviations box on abbr-only board / earthing sheets: 56 mm wide, ruled, top-right with a table else bottom-right.
  const abbrBoxW = cornerAbbr ? Math.min(ABBR_CORNER_W * k, drawAreaW * 0.45) : 0;
  const abbrInnerW = Math.max(10 * k, abbrBoxW - 4 * k);
  const abbrLines = cornerAbbr ? abbr.flatMap(([a, d]) => wrapDxfText(`${a}   ${d}`, abbrInnerW, cap)) : [];
  const abbrBoxH = cornerAbbr ? Math.min(bodyH - stripH, 2 * k + headingStep + abbrLines.length * step) : 0;
  const abbrCornerPos: 'top-right' | 'bottom-right' = table ? 'top-right' : 'bottom-right';
  const flowContinuation = cursor < flow.length;
  const baseNoticeH = flowContinuation ? Math.max(5, 4 * k) : 0;
  const hasDrawing = !legendSheet && !!svg.trim();
  const minDrawingH = Math.max(hasDrawing ? Math.min(40 * k, bodyH * 0.2) : 0, cornerAbbr && table ? abbrBoxH + 2 * k : 0);
  const tableOnFirst = !table || bodyH - baseNoticeH - stripH - tableH >= minDrawingH;
  const tableContinuation = !!table && !tableOnFirst;
  const hasContinuation = flowContinuation || tableContinuation;
  const noticeH = hasContinuation ? Math.max(5, 4 * k) : 0;
  const stripY = bodyBottom + noticeH;
  const tableY = stripY + stripH;
  const tableOnFirstH = table && tableOnFirst ? tableH : 0;
  if (strip) {
    first.push({ type: 'line', layer: 'E-LEGEND', x1: frame.x, y1: stripY + stripH, x2: side ? colX : frame.x + frame.w, y2: stripY + stripH });
    first.push(...placeSvg(legend, { x: frame.x + 2 * k, y: stripY + 2 * k, w: frame.w - (side ? colW : 0) - 4 * k, h: stripH - 4 * k }, 'E-LEGEND', false).items);
  }
  if (table && tableOnFirst) {
    const box = { x: frame.x + 3, y: tableY, w: drawAreaW, h: tableH };
    if (!table2) first.push(...tableDxf(table, box, tm * k, k));
    else {
      const gap = 4 * k;
      first.push(...tableDxf(table, { ...box, w: tableW1 }, tm * k, k), ...tableDxf(table2, { ...box, x: box.x + tableW1 + gap, w: tableW2 }, tm * k, k));
    }
  }
  // Legend and notes tables placed on a plan sheet's layout, at their place over the drawing area (y down there).
  for (const pt of one?.tables ?? []) first.push(...placeSvg(pt.svg, { x: frame.x + 3 + pt.x, y: bodyTop - pt.y - pt.h, w: pt.w, h: pt.h }, pt.kind === 'notes' ? 'E-NOTES' : 'E-LEGEND', false).items);
  const drawBox: DxfBox = { x: frame.x + 3, y: tableY + tableOnFirstH, w: drawAreaW, h: bodyH - noticeH - stripH - tableOnFirstH };
  if (cornerAbbr && abbrBoxH > 0) {
    const abbrBox: DxfBox = {
      x: frame.x + frame.w - 3 - abbrBoxW,
      y: abbrCornerPos === 'top-right' ? bodyTop - abbrBoxH : stripY + stripH,
      w: abbrBoxW,
      h: abbrBoxH
    };
    first.push(rect('E-LEGEND', abbrBox));
    let ay = abbrBox.y + abbrBox.h - k;
    first.push(...textInBox('E-LEGEND', { x: abbrBox.x + 2 * k, y: ay - headingStep, w: abbrInnerW, h: headingStep }, 'ABBREVIATIONS', headingCap));
    ay -= headingStep;
    for (const line of abbrLines) {
      if (ay - step < abbrBox.y + 0.5 * k) break;
      first.push(...textInBox('E-LEGEND', { x: abbrBox.x + 2 * k, y: ay - step, w: abbrInnerW, h: step }, line, cap));
      ay -= step;
    }
    const res = cornerAbbrReserve(svg, drawBox.w, drawBox.h, abbrBoxW + 2 * k, abbrBoxH + 2 * k, abbrCornerPos);
    drawBox.w -= res.right;
    drawBox.h -= res.top + res.bottom;
    drawBox.y += res.bottom;
  }
  const drawing = !hasDrawing ? { items: [] as DxfPrimitive[] } : placeSvg(svg, drawBox);
  first.push(...drawing.items);
  first.push(...markupDxf(one?.markups ?? [], h)); // after the drawing, so they sit on top
  if (drawing.items.some((p) => p.type === 'text' && p.text.trim() && p.height < 1.5)) warnings.push('Some diagram labels are smaller than 1.5 mm; use a larger paper size or split the drawing for readability.');
  if (hasContinuation) {
    const columns = Math.max(1, Math.floor((frame.w - 6) / colW));
    while (cursor < flow.length) {
      const page = base(), start = cursor;
      pages.push(page);
      for (let j = 0; j < columns && cursor < flow.length; j++) {
        const x = frame.x + 3 + j * colW;
        if (j) page.push({ type: 'line', layer: 'E-LEGEND', x1: x, y1: bodyBottom, x2: x, y2: bodyTop - noticeH });
        writeColumn(page, x, bodyTop - noticeH, bodyBottom);
      }
      if (cursor === start) throw new Error('The title block leaves too little space for notes and schedules. Choose a larger paper size.');
    }
    if (tableContinuation && table) {
      const contBox: DxfBox = { x: frame.x + 3, y: bodyBottom, w: frame.w - 6, h: bodyTop - noticeH - bodyBottom };
      const contW1 = contBox.w / k, contH1 = contBox.h / k;
      if (table2) {
        const wa = table.widths.reduce((a, b) => a + b, 0), wb = table2.widths.reduce((a, b) => a + b, 0), gap = 4 * k, w1 = (contBox.w - gap) * wa / (wa + wb), w2 = contBox.w - gap - w1;
        if (tableHeightMm(table, tm, w1 / k) * k <= contBox.h + 1e-6 && tableHeightMm(table2, tm, w2 / k) * k <= contBox.h + 1e-6) {
          const page = base();
          page.push(...tableDxf(table, { ...contBox, w: w1 }, tm * k, k), ...tableDxf(table2, { ...contBox, x: contBox.x + w1 + gap, w: w2 }, tm * k, k));
          pages.push(page);
        } else {
          for (const tbl of [table, table2]) {
            for (const chunk of splitSheetTable(tbl, tm, contW1, 0, contW1, contH1, ' - continued').rest) {
              const page = base();
              page.push(...tableDxf(chunk, contBox, tm * k, k));
              pages.push(page);
            }
          }
        }
      } else {
        for (const chunk of splitSheetTable(table, tm, contW1, 0, contW1, contH1, ' - continued').rest) {
          const page = base();
          page.push(...tableDxf(chunk, contBox, tm * k, k));
          pages.push(page);
        }
      }
    }
    first.push(...textInBox('E-NOTES', { x: frame.x + 3, y: bodyBottom, w: drawAreaW, h: noticeH }, `Additional information: ${pages.length - 1} continuation sheet${pages.length > 2 ? 's' : ''}`, Math.max(1.5, 1.9 * k)));
    pages.slice(1).forEach((page, i) => page.push(...textInBox('E-NOTES', { x: frame.x + 3, y: bodyTop - noticeH, w: frame.w - 6, h: noticeH }, `${t.number || 'SLD'} - CONTINUATION ${i + 1} OF ${pages.length - 1}`, headingCap)));
  }
  if (pages.length > 1 && one?.summary?.ifRoom) {
    const without = sheetPages(project, svg, size, { ...one, summary: undefined });
    if (without.items.length < pages.length) return without;
  }
  return { items: pages, warnings: [...new Set(warnings)] };
}

/** A sheet table (src/docs/sheetTable.ts) as lines and text: title, info block or lines above, then the grid, from the
 * top of its box down. font: the PDF's font size, printed as capitals of 0.716 of it; k: the furniture scale. */
function tableDxf(t: SheetTable, box: DxfBox, font: number, k: number): DxfPrimitive[] {
  const tm = font / k, scale = tm / 2.5;
  const cap = font * CAP_EM, pitch = 3.6 * font / 2.5, wrapPitch = TABLE_WRAP_LINE_MM * (font / 2.5);
  const out: DxfPrimitive[] = [], layer = 'E-NOTES';
  const widths = tableColWidths(t.widths, box.w);
  const colX: number[] = [];
  widths.reduce((acc, w) => (colX.push(acc), acc + w), box.x);
  const spanAt = new Map<string, number>(), covered = new Set<string>(), skipRule = new Set<string>();
  for (const m of t.merges ?? []) {
    if (m.row < 0 || m.row >= t.rows.length || m.rowSpan < 2) continue;
    const span = Math.min(m.rowSpan, t.rows.length - m.row);
    if (span < 2) continue;
    spanAt.set(`${m.row}:${m.col}`, span);
    for (let d = 1; d < span; d++) covered.add(`${m.row + d}:${m.col}`);
    for (let d = 0; d < span - 1; d++) skipRule.add(`${m.row + d}:${m.col}`);
  }
  let y = box.y + box.h - 2 * k;
  const titleH = TABLE_TITLE_MM * scale * k;
  out.push(...textInBox(layer, { x: box.x, y: y - titleH, w: box.w, h: titleH }, t.title, cap, 'left', pitch));
  y -= titleH;
  const linesHere = () => {
    for (const l of t.lines) {
      const lh = TABLE_LINE_MM * scale * k;
      out.push(...textInBox(layer, { x: box.x, y: y - lh, w: box.w, h: lh }, l, cap, 'left', pitch));
      y -= lh;
    }
  };
  if (t.linesFirst) linesHere();
  // Ruled label/value info block above the main table (DB load schedule).
  if (t.info?.rows.length) {
    const icw = tableColWidths(t.info.widths, box.w);
    const icolX: number[] = [];
    icw.reduce((acc, w) => (icolX.push(acc), acc + w), box.x);
    const infoHs = tableInfoRowHeights(t.info, tm, box.w / k).map((h) => h * k);
    const infoTop = y;
    out.push({ type: 'line', layer, x1: box.x, y1: infoTop, x2: box.x + box.w, y2: infoTop });
    t.info.rows.forEach((row, ri) => {
      let rh = infoHs[ri];
      row.forEach((c, j) => {
        const lw = icw[2 * j] - 1.2 * k, vw = icw[2 * j + 1] - 1.2 * k;
        const lines = Math.max(lw > 0 ? wrapDxfText(c.label, lw, cap).length : 1, vw > 0 ? wrapDxfText(c.value, vw, cap).length : 1);
        rh = Math.max(rh, lines * wrapPitch + 1.2 * k);
      });
      row.forEach((c, j) => {
        const lx = icolX[2 * j], vx = icolX[2 * j + 1];
        if (c.label) out.push(...textInBox(layer, { x: lx + 0.6 * k, y: y - rh + 0.4 * k, w: icw[2 * j] - 1.2 * k, h: rh - 0.8 * k }, c.label, cap, 'left', wrapPitch, 'middle'));
        if (c.value) out.push(...textInBox(layer, { x: vx + 0.6 * k, y: y - rh + 0.4 * k, w: icw[2 * j + 1] - 1.2 * k, h: rh - 0.8 * k }, c.value, cap, 'left', wrapPitch, 'middle'));
      });
      y -= rh;
      out.push({ type: 'line', layer, x1: box.x, y1: y, x2: box.x + box.w, y2: y });
    });
    for (const x of [...icolX, box.x + box.w]) out.push({ type: 'line', layer, x1: x, y1: infoTop, x2: x, y2: y });
    y -= TABLE_INFO_GAP_MM * scale * k;
  }
  if (!t.linesFirst) linesHere();
  const rh = TABLE_ROW_MM * scale * k, top = y;
  const vert = new Set(t.verticalHead ?? []);
  const headWrap = t.head.some((v, i) => {
    if (vert.has(i)) return false;
    const cw = widths[i] - 1.2 * k;
    return !!v && cw > 0 && wrapDxfText(v, cw, cap).length > 1;
  });
  const headH = vert.size || t.groups?.length ? tableHeadMm(t, tm, box.w / k) * k : headWrap ? 2 * rh : rh;
  const groupAt = (i: number) => t.groups?.find((g) => i >= g.at && i < g.at + g.span);
  // Heading row (horizontal or rotated 90 deg CCW bottom-to-top for point columns).
  for (const g of t.groups ?? []) {
    const gx = colX[g.at], gw = widths.slice(g.at, g.at + g.span).reduce((a, b) => a + b, 0);
    out.push(...textInBox(layer, { x: gx + 0.6 * k, y: y - rh + 0.4 * k, w: gw - 1.2 * k, h: rh - 0.8 * k }, g.label, cap, 'center', wrapPitch, 'middle'), { type: 'line', layer, x1: gx, y1: y - rh, x2: gx + gw, y2: y - rh });
  }
  t.head.forEach((v, i) => {
    if (!v) return;
    const under = groupAt(i) ? rh : 0;
    if (vert.has(i)) {
      const avail = Math.max(cap, headH - 1.6 * k);
      const fitW = Math.min(avail, textWidth(v, cap));
      const tx = colX[i] + widths[i] / 2 + cap * 0.375;
      const ty = y - headH + 0.8 * k;
      out.push({ type: 'text', layer, x: tx, y: ty, height: cap, text: v, align: 'left', rotation: 90, width: fitW });
    } else {
      out.push(...textInBox(layer, { x: colX[i] + 0.6 * k, y: y - headH + 0.4 * k, w: widths[i] - 1.2 * k, h: headH - under - 0.8 * k }, v, cap, t.left.includes(i) ? 'left' : 'center', wrapPitch, vert.size || t.groups?.length ? 'middle' : 'top'));
    }
  });
  y -= headH;
  out.push({ type: 'line', layer, x1: box.x, y1: y, x2: box.x + box.w, y2: y });
  const headBottom = y;

  // Optional WATT / UNIT subhead row under the headings.
  const subSpan = t.subhead ? Math.min(t.subhead.labelSpan, widths.length) : 0;
  if (t.subhead) {
    const subH = tableSubheadMm(t, tm, box.w / k) * k;
    const spanW = (subSpan < widths.length ? colX[subSpan] : box.x + box.w) - colX[0];
    if (t.subhead.label) out.push(...textInBox(layer, { x: colX[0] + 0.6 * k, y: y - subH + 0.4 * k, w: spanW - 1.2 * k, h: subH - 0.8 * k }, t.subhead.label, cap, 'right', wrapPitch, 'middle'));
    t.subhead.cells.forEach((v, j) => {
      const ci = subSpan + j;
      if (v && ci < widths.length) out.push(...textInBox(layer, { x: colX[ci] + 0.6 * k, y: y - subH + 0.4 * k, w: widths[ci] - 1.2 * k, h: subH - 0.8 * k }, v, cap, 'center', wrapPitch, 'middle'));
    });
    y -= subH;
    out.push({ type: 'line', layer, x1: box.x, y1: y, x2: box.x + box.w, y2: y });
  }
  const subBottom = y;

  // Body rows (variable row heights when `t.wrap` is on; vertically merged ELCB cells span their group's combined height).
  const bodyHs = tableBodyRowHeights(t, tm, box.w / k).map((h) => h * k);
  if (t.wrap) {
    t.rows.forEach((cells, r) => {
      let h = bodyHs[r];
      cells.forEach((v, i) => {
        if (!v || covered.has(`${r}:${i}`) || spanAt.has(`${r}:${i}`)) return;
        const cw = widths[i] - 1.2 * k;
        if (cw > 0) h = Math.max(h, wrapDxfText(v, cw, cap).length * wrapPitch + 1.2 * k);
      });
      bodyHs[r] = h;
    });
  }
  t.rows.forEach((cells, body) => {
    const h = bodyHs[body];
    cells.forEach((v, i) => {
      const key = `${body}:${i}`;
      if (covered.has(key)) return;
      const span = spanAt.get(key);
      if (v) {
        let ch = h;
        if (span) {
          ch = 0;
          for (let d = 0; d < span; d++) ch += bodyHs[body + d];
        }
        out.push(...textInBox(layer, { x: colX[i] + 0.6 * k, y: y - ch + 0.4 * k, w: widths[i] - 1.2 * k, h: ch - 0.8 * k }, span ? mergedText(v) : v, cap, span ? 'center' : t.left.includes(i) ? 'left' : 'center', t.wrap ? wrapPitch : undefined, span || t.wrap ? 'middle' : 'top'));
      }
    });
    y -= h;
    if (skipRule.size) {
      let segStart: number | null = null;
      for (let i = 0; i < widths.length; i++) {
        if (skipRule.has(`${body}:${i}`)) {
          if (segStart !== null) { out.push({ type: 'line', layer, x1: segStart, y1: y, x2: colX[i], y2: y }); segStart = null; }
        } else if (segStart === null) {
          segStart = colX[i];
        }
      }
      if (segStart !== null) out.push({ type: 'line', layer, x1: segStart, y1: y, x2: box.x + box.w, y2: y });
    } else {
      out.push({ type: 'line', layer, x1: box.x, y1: y, x2: box.x + box.w, y2: y });
    }
  });
  const bodyBottom = y;

  // Foot rows (optional spanned right-aligned label across columns 0..footSpan-1).
  const fSpan = t.footSpan && t.footSpan > 1 ? Math.min(t.footSpan, widths.length) : 0;
  const footHs = tableFootRowHeights(t, tm, box.w / k).map((h) => h * k);
  t.foot.forEach((cells, fi) => {
    let fh = footHs[fi];
    if (t.wrap) {
      if (fSpan) {
        const spanW = (fSpan < widths.length ? colX[fSpan] : box.x + box.w) - colX[0] - 1.2 * k;
        const label = cells.slice(0, fSpan).find((s) => s.trim()) ?? '';
        if (label && spanW > 0) fh = Math.max(fh, wrapDxfText(label, spanW, cap).length * wrapPitch + 1.2 * k);
      }
      for (let c = fSpan; c < cells.length; c++) {
        const cw = widths[c] - 1.2 * k;
        if (cells[c] && cw > 0) fh = Math.max(fh, wrapDxfText(cells[c], cw, cap).length * wrapPitch + 1.2 * k);
      }
    }
    if (fSpan) {
      const spanW = (fSpan < widths.length ? colX[fSpan] : box.x + box.w) - colX[0];
      const label = cells.slice(0, fSpan).find((s) => s.trim()) ?? '';
      if (label) out.push(...textInBox(layer, { x: colX[0] + 0.6 * k, y: y - fh + 0.4 * k, w: spanW - 1.2 * k, h: fh - 0.8 * k }, label, cap, 'right', wrapPitch, 'middle'));
      for (let c = fSpan; c < cells.length; c++) {
        if (cells[c]) out.push(...textInBox(layer, { x: colX[c] + 0.6 * k, y: y - fh + 0.4 * k, w: widths[c] - 1.2 * k, h: fh - 0.8 * k }, cells[c], cap, t.left.includes(c) ? 'left' : 'center', t.wrap ? wrapPitch : undefined, t.wrap ? 'middle' : 'top'));
      }
    } else {
      cells.forEach((v, i) => {
        if (v) out.push(...textInBox(layer, { x: colX[i] + 0.6 * k, y: y - fh + 0.4 * k, w: widths[i] - 1.2 * k, h: fh - 0.8 * k }, v, cap, t.left.includes(i) ? 'left' : 'center', t.wrap ? wrapPitch : undefined, t.wrap ? 'middle' : 'top'));
      });
    }
    y -= fh;
    out.push({ type: 'line', layer, x1: box.x, y1: y, x2: box.x + box.w, y2: y });
  });
  const tableBottom = y;

  // Top rule and vertical column rules (skipping spanned regions in subhead / foot rows).
  out.push({ type: 'line', layer, x1: box.x, y1: top, x2: box.x + box.w, y2: top });
  out.push({ type: 'line', layer, x1: box.x, y1: top, x2: box.x, y2: tableBottom });
  out.push({ type: 'line', layer, x1: box.x + box.w, y1: top, x2: box.x + box.w, y2: tableBottom });
  for (let i = 1; i < widths.length; i++) {
    const x = colX[i];
    const g = groupAt(i);
    const segs: [number, number][] = [[headBottom, g && i > g.at ? top - rh : top]];
    if (subBottom < headBottom && (!subSpan || i >= subSpan)) segs.push([subBottom, headBottom]);
    if (bodyBottom < subBottom) segs.push([bodyBottom, subBottom]);
    if (tableBottom < bodyBottom && (!fSpan || i >= fSpan)) segs.push([tableBottom, bodyBottom]);
    const merged: [number, number][] = [];
    for (const [b, tp] of segs) {
      const prev = merged[merged.length - 1];
      if (prev && Math.abs(prev[0] - tp) < 1e-6) prev[0] = b;
      else merged.push([b, tp]);
    }
    for (const [b, tp] of merged) out.push({ type: 'line', layer, x1: x, y1: tp, x2: x, y2: b });
  }
  return out;
}

/** Frame, title block, notes and legend belong to no equipment: they are tagged with their sheet
 * ("sheet:1", …) so an update in CAD can refresh them too (revision, schedules). */
const sheetTagged = (items: DxfPrimitive[], index: number) => items.map((p) => (p.tag ? p : { ...p, tag: `sheet:${index}` }));

/** One portable DXF per paper sheet, suitable for ZIP export. */
export function buildSheetDxfPages(project: Project, svg: string, size: SheetSize, one?: SheetInfo): DxfSheetPage[] {
  const result = sheetPages(project, svg, size, one);
  return result.items.map((items, i) => ({ data: toDxf(sheetTagged(items, i + 1), SHEET_LAYERS, { insunits: 4 }), index: i + 1, count: result.items.length, continuation: i > 0, warnings: result.warnings }));
}

/** Compatibility API: a single DXF retains all continuation sheets arranged
 * side by side. User-facing exports use the individual paper sheets above. */
export function buildSheetDxf(project: Project, svg: string, size: SheetSize, one?: SheetInfo): string {
  const result = sheetPages(project, svg, size, one);
  return toDxf(result.items.flatMap((items, i) => sheetTagged(items, i + 1).map((p) => shift(p, i * (SHEET_MM[size].w + 20)))), SHEET_LAYERS, { insunits: 4 });
}
