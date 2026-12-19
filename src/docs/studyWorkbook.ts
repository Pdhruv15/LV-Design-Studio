import ExcelJS from 'exceljs';
import type { ReportStatus } from '../calc/statusText';
import { currentRevision } from '../model/revisions';
import type { Project } from '../types';
import { Figure } from '../util/format';
import type { ReportMeta } from './reportFrame';
import { scopeText, studyInfo, type Cell, type Scope, type Section } from './studyReport';

const MARGINS: ExcelJS.Margins = { left: 0.4, right: 0.4, top: 0.5, bottom: 0.5, header: 0.2, footer: 0.2 };
// A4 landscape printable width with 0.4 in margins ≈ 1046 px; step up to A3 when default 11 pt text would print below 7 pt.
const A4_PRINTABLE_PX = 1046;

const cellText = (c: Cell): string => (c instanceof Figure ? String(c) : typeof c === 'object' ? String(c.v) : String(c));

/** Per-column widths sized from table headers (allowing 2-line wrap) and cell values. */
function columnWidths(tables: Section['tables'], summary: Section['summary'], maxCol: number): number[] {
  const widths = Array.from({ length: maxCol }, () => 8);
  for (const t of tables) {
    t.headers.forEach((h, i) => {
      const longestWord = h.split(/\s+/).reduce((m, w) => Math.max(m, w.length), 0);
      widths[i] = Math.max(widths[i], Math.max(longestWord, Math.ceil(h.length / 2)) + 2);
    });
    for (const r of t.rows) {
      r.forEach((c, i) => {
        if (i < maxCol) widths[i] = Math.max(widths[i], cellText(c).length + 2);
      });
    }
  }
  if (!tables.length) {
    for (const k of summary) {
      widths[0] = Math.max(widths[0], k.label.length + 2);
      if (maxCol > 1) widths[1] = Math.max(widths[1], k.value.length + 2);
    }
  }
  return widths.map((w, i) => Math.min(i === 0 ? 28 : 26, Math.max(8, w)));
}

// Kept apart from studyReport.ts so ExcelJS loads only when a workbook is exported, not at start-up.
/** The report's tables as an Excel workbook: a cover sheet and one sheet per study. */
export function buildStudyWorkbook(project: Project, scope: Scope, sections: Section[], meta: ReportMeta): ExcelJS.Workbook {
  const wb = new ExcelJS.Workbook();
  wb.creator = 'LV Design Studio';
  const FILL: Record<ReportStatus, string> = { ok: 'FF13803D', warn: 'FFA86500', bad: 'FFC21F32', nc: 'FF5B6B82', data: 'FFA86500' };
  const cover = wb.addWorksheet('Cover');
  cover.columns = [{ width: 22 }, { width: 90 }];
  cover.addRow([meta.title]).font = { bold: true, size: 14 };
  cover.addRow([]);
  for (const [k, v] of [['Project', project.name], ['Scope', scopeText(project, scope)], ['Studies', sections.map((s) => s.title).join('; ')], ['Document no.', meta.docNo ?? ''], ['Revision', currentRevision(project)?.id ?? '—'], ['Prepared by', meta.preparedBy ?? ''], ['Checked by', meta.checkedBy ?? '']]) {
    const r = cover.addRow([k, v]);
    r.getCell(1).font = { bold: true };
    r.getCell(2).alignment = { vertical: 'top', wrapText: true };
  }
  cover.pageSetup = { paperSize: 9, orientation: 'landscape', fitToPage: true, fitToWidth: 1, fitToHeight: 0, margins: MARGINS, printArea: `A1:B${cover.rowCount}` };
  for (const s of sections) {
    const name = studyInfo(s.key).label.replace(/[\\/?*[\]:]/g, ' ').slice(0, 31);
    const ws = wb.addWorksheet(name);
    ws.addRow([s.title]).font = { bold: true, size: 13 };
    ws.addRow([`Scope: ${scopeText(project, scope)}`]);
    for (const k of s.summary) {
      const r = ws.addRow([k.label, k.value]);
      r.getCell(1).alignment = { vertical: 'top', wrapText: true };
      r.getCell(2).alignment = { vertical: 'top', wrapText: true };
    }
    let headerRow: number | undefined;
    for (const t of s.tables) {
      ws.addRow([]);
      if (t.title) ws.addRow([t.title]).font = { bold: true };
      const h = ws.addRow(t.headers);
      if (headerRow === undefined) headerRow = h.number;
      h.font = { bold: true };
      h.eachCell((c) => {
        c.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFEEF2F7' } };
        c.alignment = { vertical: 'middle', wrapText: true };
      });
      for (const r of t.rows) {
        const row = ws.addRow(r.map((c) => (c instanceof Figure ? c.value : typeof c === 'object' ? c.v : c)));
        r.forEach((c, i) => {
          const cell = row.getCell(i + 1);
          cell.alignment = { vertical: 'top', wrapText: true };
          if (c instanceof Figure) cell.numFmt = c.numFmt;
          else if (typeof c === 'object') cell.font = { color: { argb: FILL[c.s] }, bold: c.s === 'bad' };
        });
      }
    }
    const maxCol = Math.max(1, s.summary.length ? 2 : 1, ...s.tables.map((t) => t.headers.length));
    const widths = columnWidths(s.tables, s.summary, maxCol);
    widths.forEach((w, i) => { ws.getColumn(i + 1).width = w; });
    const totalPx = widths.reduce((sum, w) => sum + w * 7 + 5, 0);
    const paperSize = ((11 * A4_PRINTABLE_PX) / totalPx < 7 ? 8 : 9) as ExcelJS.PaperSize;
    const printTitlesRow = s.tables.length === 1 && headerRow !== undefined ? `${headerRow}:${headerRow}` : '1:2';
    ws.pageSetup = {
      paperSize,
      orientation: 'landscape',
      fitToPage: true,
      fitToWidth: 1,
      fitToHeight: 0,
      margins: MARGINS,
      printTitlesRow,
      printArea: `A1:${ws.getColumn(maxCol).letter}${ws.rowCount}`
    };
  }
  return wb;
}
