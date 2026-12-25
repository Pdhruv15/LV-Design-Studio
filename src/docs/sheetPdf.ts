import type ExcelJS from 'exceljs';
import type { Project } from '../types';
import { docFooter, printDoc } from './printDoc';
import { EDGE, statusSpan } from './printStyles';
import { columnClass, dropBlankColumns, esc, isNumericCell, reportStatusOf } from './report';
import { revisionStamp } from '../model/revisions';
import { fmtDate, fmtFixed } from '../util/format';
import type { Schedule } from './schedules';

/** Authority forms as PDF: the same worksheets the Excel export lays out
 * (merged cells, bold headings, column widths) printed as HTML tables, so
 * the PDF and the Excel always match. */

/** A number as Excel shows it: with the decimals of its format when it has one of ours (#,##0.00), else as it is. */
const shown = (v: number, numFmt?: string) => {
  const f = numFmt ? /^#,##0(?:\.(0+))?$/.exec(numFmt) : null;
  return f ? fmtFixed(v, f[1]?.length ?? 0) : String(+v.toFixed(3));
};

const text = (v: ExcelJS.CellValue, numFmt?: string): string => {
  if (v === null || v === undefined) return '';
  if (typeof v === 'object') {
    if (v instanceof Date) return fmtDate(v);
    if ('result' in v) return text(v.result as ExcelJS.CellValue);
    if ('richText' in v) return v.richText.map((t) => t.text).join('');
    if ('text' in v) return String(v.text);
    if ('error' in v) return String(v.error);
  }
  return typeof v === 'number' ? shown(v, numFmt) : String(v);
};

const addr = (a: string) => {
  const m = a.match(/^([A-Z]+)(\d+)$/)!;
  const col = [...m[1]].reduce((n, ch) => n * 26 + ch.charCodeAt(0) - 64, 0);
  return { col, row: Number(m[2]) };
};

export function worksheetHtml(ws: ExcelJS.Worksheet): string {
  const spans = new Map<string, { cols: number; rows: number }>();
  const hidden = new Set<string>();
  for (const range of (ws.model as { merges?: string[] }).merges ?? []) {
    const [a, b] = range.split(':').map(addr);
    spans.set(`${a.row}:${a.col}`, { cols: b.col - a.col + 1, rows: b.row - a.row + 1 });
    for (let r = a.row; r <= b.row; r++) for (let c = a.col; c <= b.col; c++) if (r !== a.row || c !== a.col) hidden.add(`${r}:${c}`);
  }
  const nCols = ws.columnCount, nRows = ws.rowCount;
  const widths = Array.from({ length: nCols }, (_, i) => ws.getColumn(i + 1).width ?? 10);
  const total = widths.reduce((a, w) => a + w, 0);
  const cols = widths.map((w) => `<col style="width:${((w / total) * 100).toFixed(2)}%">`).join('');
  const rows: string[] = [];
  for (let r = 1; r <= nRows; r++) {
    const row = ws.getRow(r);
    const cells: string[] = [];
    let turned = false;
    for (let c = 1; c <= nCols; c++) {
      if (hidden.has(`${r}:${c}`)) continue;
      const cell = row.getCell(c);
      const sp = spans.get(`${r}:${c}`);
      const bold = cell.font?.bold ? 'font-weight:700;' : '';
      const fill = (cell.fill as ExcelJS.FillPattern | undefined)?.fgColor?.argb;
      const bg = fill && fill !== 'FFFFFFFF' ? `background:#${fill.slice(2)};` : '';
      const fg = cell.font?.color?.argb && cell.font.color.argb !== 'FF000000' ? `color:#${cell.font.color.argb.slice(2)};` : '';
      const al = cell.alignment?.horizontal ? `text-align:${cell.alignment.horizontal === 'centerContinuous' ? 'center' : cell.alignment.horizontal};` : typeof cell.value === 'number' ? 'text-align:right;' : '';
      const vert = cell.alignment?.textRotation ? ' class="v"' : '';
      turned ||= !!vert && !sp;
      // Only the lines the sheet sets; a merged cell takes its right and bottom lines from its last column and row.
      const right = row.getCell(c + (sp?.cols ?? 1) - 1), bottom = ws.getRow(r + (sp?.rows ?? 1) - 1).getCell(c);
      const border = ([['top', cell], ['right', right], ['bottom', bottom], ['left', cell]] as const)
        .map(([side, at]) => (at.border?.[side]?.style ? '' : `border-${side}:none;`)).join('');
      cells.push(`<td${sp ? `${sp.cols > 1 ? ` colspan="${sp.cols}"` : ''}${sp.rows > 1 ? ` rowspan="${sp.rows}"` : ''}` : ''}${vert} style="${bold}${bg}${fg}${al}${border}">${esc(text(cell.value, cell.numFmt)).replace(/\n/g, '<br>')}</td>`);
    }
    // A row does not grow for its rotated text, so it takes the height set in the sheet.
    rows.push(`<tr${turned && row.height ? ` style="height:${row.height}pt"` : ''}>${cells.join('')}</tr>`);
  }
  // The rows down to the column headings (the ones Excel repeats on every page) also repeat in the PDF.
  const titles = Number(ws.pageSetup.printTitlesRow?.split(':')[1] ?? 0);
  const head = titles ? `<thead>${rows.slice(0, titles).join('')}</thead>` : '';
  return `<table class="form"><colgroup>${cols}</colgroup>${head}<tbody>${rows.slice(titles).join('')}</tbody></table>`;
}

const FORM_CSS = `@page { size: A4 landscape; margin: 9mm; }
  body { font: 8.5px/1.3 Arial, "Segoe UI", sans-serif; color: #111; margin: 0 ${EDGE} 0 0; }
  h1 { font-size: 12px; margin: 0 0 4px; } .sub { color: #555; margin: 0 0 6px; }
  table.form { border-collapse: collapse; width: 100%; table-layout: fixed; page-break-after: always; }
  table.form:last-of-type { page-break-after: auto; }
  table.form td { border: 1px solid #444; padding: 1.5px 3px; height: 11px; vertical-align: middle; overflow-wrap: break-word; }
  table.form thead { display: table-header-group; } table.form tr { break-inside: avoid; }
  table.form td.v { writing-mode: vertical-rl; transform: rotate(180deg); overflow-wrap: normal; }
  table.sched { border-collapse: collapse; width: 100%; } table.sched th, table.sched td { border: 1px solid #444; padding: 2px 3px; }
  table.sched th { background: #f2f2f2; font-size: 8px; } table.sched thead { display: table-header-group; } table.sched tr { break-inside: avoid; }
  tr.total td { font-weight: 700; background: #f2f2f2; }`;

/** Every sheet of a forms workbook as one printable page set. */
export function workbookHtml(project: Project, wb: ExcelJS.Workbook, title: string): string {
  return `<!doctype html><html><head><meta charset="utf-8"><title>${esc(title)}</title><style>${FORM_CSS}</style></head><body>
  ${wb.worksheets.map((ws) => worksheetHtml(ws)).join('\n')}
  <p class="sub">${esc(project.name)} · ${esc(revisionStamp(project))}</p>
  </body></html>`;
}

/** A schedule (DB / cable / equipment) as a printable table with repeated headings. */
export function scheduleHtml(project: Project, schedule: Schedule, title: string): string {
  const { headers, rows } = dropBlankColumns(schedule.headers, schedule.rows);
  const cls = headers.map((h, i) => columnClass(h, rows, i));
  const cell = (c: Schedule['rows'][number][number], i: number) => {
    const st = reportStatusOf(c);
    if (st) return `<td class="${st} c">${statusSpan(esc(c))}</td>`;
    const k = isNumericCell(c) ? 'n' : cls[i];
    return `<td${k ? ` class="${k}"` : ''}>${esc(c)}</td>`;
  };
  const body = `<style>
  h1 { font-size: 12pt; margin: 0 0 2mm; }
  table.sched { border-collapse: collapse; width: 100%; font-size: 7.5pt; }
  table.sched th, table.sched td { border: 0.4pt solid #000; padding: 1mm 1.5mm; text-align: left; }
  table.sched th { background: #f2f2f2; }
  tr.total td { font-weight: 700; background: #f2f2f2; }
  </style>
  <h1>${esc(title)}</h1>
  <table class="sched"><thead><tr>${headers.map((h) => `<th>${esc(h)}</th>`).join('')}</tr></thead><tbody>
  ${rows.map((r, i) => `<tr${schedule.totalRows?.includes(i) ? ' class="total"' : ''}>${r.map(cell).join('')}</tr>`).join('')}
  </tbody></table>`;
  return printDoc(project, { title, headRight: title, footer: docFooter(project), body, landscape: true });
}
