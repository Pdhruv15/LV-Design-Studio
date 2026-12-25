import type { Status } from '../calc/electrical';
import { REPORT_STATUS_TEXT, type ReportStatus } from '../calc/statusText';
import type { Project } from '../types';
import { currentRevision } from '../model/revisions';
import { fig as baseFig, Figure, fmtDateLong } from '../util/format';
import { PRINT, PRINT_BASE_CSS, STATUS_CSS, statusSpan } from './printStyles';

export { Figure };

/** Shared pieces of the plain print documents: escaping, number formatting, status helpers,
 * status tallies, the black-and-white additions and the page-1 document block.
 * The calculation report itself is in calcReport.ts. */

const fixed = (v: number | undefined, d: number): Figure | '—' =>
  v === undefined || !Number.isFinite(v) ? '—' : new Figure(v, d);

/** Scaled decimals: `hi` decimals when |v| (after rounding to `lo`) >= `at`, else `lo` decimals. */
const scaled = (v: number | undefined, at: number, hi: number, lo: number): Figure | '—' => {
  if (v === undefined || !Number.isFinite(v)) return '—';
  return new Figure(v, Math.abs(Number(v.toFixed(lo))) >= at ? hi : lo);
};

/** Shared IEC report number formats used by every PDF report (extends `util/format` `fig`):
 * formatting only — never changes a calculated value, and stays a real `Figure` for Excel. */
export const fig = {
  ...baseFig,
  /** Fault current (kA): 1 decimal; 2 decimals only if < 1.0 kA. */
  fault: (v: number | undefined) => scaled(v, 1, 1, 2),
  /** Current (A): whole amps for ≥ 100 A; 1 decimal for < 100 A. */
  current: (v: number | undefined) => scaled(v, 100, 0, 1),
  /** Power (kW, kVA, kvar): whole numbers for ≥ 100; 1 decimal for < 100. */
  power: (v: number | undefined) => scaled(v, 100, 0, 1),
  /** Voltage (V): whole volts. */
  volts: (v: number | undefined) => fixed(v, 0),
  /** Neutral shift (V): 1 decimal. */
  neutralShift: (v: number | undefined) => fixed(v, 1),
  /** Voltage drop (%): 2 decimals. */
  pct: (v: number | undefined) => fixed(v, 2),
  /** Loading / spare / imbalance (%): whole percent. */
  loading: (v: number | undefined) => fixed(v, 0),
  /** Power factor / diversity / derating: 2 decimals. */
  ratio: (v: number | undefined) => fixed(v, 2),
  /** Power factor verified against a tight target: 3 decimals. */
  pf3: (v: number | undefined) => fixed(v, 3),
  /** Loop impedance Zs (Ω): 3 decimals if < 1 Ω, 2 decimals if 1–10 Ω, whole ohms if > 10 Ω. */
  ohm: (v: number | undefined): Figure | '—' => {
    if (v === undefined || !Number.isFinite(v)) return '—';
    if (Math.abs(Number(v.toFixed(3))) < 1) return new Figure(v, 3);
    if (Math.abs(v) <= 10 && Math.abs(Number(v.toFixed(2))) <= 10) return new Figure(v, 2);
    return new Figure(v, 0);
  },
  /** Max loop impedance (Ω): `> 500 (RCD)` for RCD-protected circuits above 500 Ω, else `fig.ohm`. */
  maxZs: (v: number | undefined, rcd = false): Figure | string =>
    rcd && v !== undefined && Number.isFinite(v) && v > 500 ? '> 500 (RCD)' : fig.ohm(v),
  /** Cable lengths (m) and areas (m²): whole numbers. */
  size: (v: number | undefined) => fixed(v, 0),
  /** Energy (kWh): whole numbers for ≥ 100; 1 decimal for < 100. */
  energy: (v: number | undefined) => scaled(v, 100, 0, 1),
  /** Cable mV/A/m: 2 decimals; 3 decimals only if < 1.0. */
  mvAm: (v: number | undefined) => scaled(v, 1, 2, 3),
  /** Weight (kg/m): 2 decimals. */
  weight: (v: number | undefined) => fixed(v, 2),
  /** Any other calculated figure with explicit decimals (e.g. riser floor height 1 decimal). */
  fixed,
  /** Ratings, sizes and bank kvar: whole integers without commas (real numbers in Excel). */
  plain: baseFig.plain
};

const ESCAPES: Record<string, string> = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
const NEEDS_ESCAPE = /[&<>"']/;
// Most cells of a report are numbers and plain words: those are returned as they are.
export const esc = (v: unknown) => {
  const s = typeof v === 'string' ? v : String(v ?? '');
  return NEEDS_ESCAPE.test(s) ? s.replace(/[&<>"']/g, (c) => ESCAPES[c]) : s;
};

const STATUS_BY_TEXT = new Map<string, ReportStatus>(
  (Object.entries(REPORT_STATUS_TEXT) as [ReportStatus, string][]).map(([k, v]) => [v, k])
);
/** Maps any of the five standard report status words (PASS / WARNING / FAIL / NOT CHECKED / DATA REQUIRED) to its status key. */
export const reportStatusOf = (c: unknown): ReportStatus | undefined =>
  typeof c === 'string' ? STATUS_BY_TEXT.get(c) : undefined;

/** Inline status word with standard black-and-white styling (PASS plain, WARNING bold, FAIL bold boxed, NOT CHECKED / DATA REQUIRED italic). */
export const statusWordHtml = (s: ReportStatus, text: string = REPORT_STATUS_TEXT[s]) =>
  `<span class="${s}">${statusSpan(esc(text))}</span>`;

const NUM_TEXT = /^-?[\d,]+(?:\.\d+)?$/;
/** True when a table cell holds a numeric value (`Figure` or `number`, directly or wrapped with a status). */
export const isNumericCell = (c: unknown): boolean =>
  c instanceof Figure || typeof c === 'number' || (typeof c === 'object' && c !== null && 's' in c && 'v' in c && (typeof c.v === 'number' || (typeof c.v === 'string' && NUM_TEXT.test(c.v.trim()))));

const NUMBER_CELL = /^[+\-−≤≥<>]?\s?[\d,]+(?:\.\d+)?(?:\s?(?:%|s))?$/;
/** A number with a short note or a footnote mark after it: "> 500 (RCD)", "19.6 (2 runs, 8,864 A each)", "8 *". */
const NUMBER_NOTE = /^[+\-−≤≥<>]?\s?[\d,]+(?:\.\d+)?\s?(?:\(.*\)|\*)$/;
const CODE_HEADS = new Set(['phase', 'ip', 'vector group', 'rev', 'no.', '#', 'unit', 'section', 'dwelling', 'result', 'status', 'severity', 'date', 'sp/tp', 'installation']);
const cellText = (c: unknown): string => String(typeof c === 'object' && c !== null && 'v' in c ? c.v : c ?? '').trim();

/** How a printed column is set (see CELL_CSS): 'n' numbers centred on their decimal points, 'c' short codes centred, 'nw' references
 * and cable sizes kept on one line, '' text left. Read from the whole column, so every cell in it lines up. */
export function columnClass(header: string, rows: unknown[][], col: number): '' | 'n' | 'c' | 'nw' {
  const cells = rows.map((r) => r[col]).filter((c) => !isBlankCell(c));
  if (!cells.length) return '';
  const texts = cells.map(cellText);
  if (CODE_HEADS.has(header.trim().toLowerCase()) && texts.every((t) => t.length <= 14)) return 'c';
  const numbers = cells.filter((c, i) => isNumericCell(c) || NUMBER_CELL.test(texts[i])).length;
  if (numbers && cells.every((c, i) => isNumericCell(c) || NUMBER_CELL.test(texts[i]) || NUMBER_NOTE.test(texts[i]))) return 'n';
  if (texts.every((t) => t.length <= 20 && ((/\d|-/.test(t) && !/\s/.test(t)) || /mm²$/.test(t)))) return 'nw';
  return '';
}

export const tally = (statuses: Status[]) => {
  const n = (s: Status) => statuses.filter((x) => x === s).length;
  return { ok: n('ok'), warn: n('warn'), bad: n('bad') };
};

const BLANK_CELL = /^$|^[—–-]$/;
/** True when a table cell holds no value (empty or a dash). Status cells are never blank. */
export function isBlankCell(c: unknown): boolean {
  if (c === null || c === undefined) return true;
  if (typeof c === 'object' && 's' in c) return false;
  return BLANK_CELL.test(String(c).trim());
}

/** Drops columns that are blank in every row, keeping at least one column. */
export function dropBlankColumns<T>(headers: string[], rows: T[][]): { headers: string[]; rows: T[][] } {
  if (!rows.length || headers.length <= 1) return { headers, rows };
  const keep = headers.map((_, i) => i).filter((i) => rows.some((r) => !isBlankCell(r[i])));
  if (!keep.length || keep.length === headers.length) return { headers, rows };
  return { headers: keep.map((i) => headers[i]), rows: rows.map((r) => keep.map((i) => r[i])) };
}

/** Black-and-white additions to the plain print document (calculation and voltage drop
 * reports): status in words (fails bold), tables that repeat their header on each page,
 * and the page-1 document block. */
export const PLAIN_CSS = `<style>
html, body { background: #fff; color-scheme: light; }
@media screen { body { padding: 21mm 14mm 16mm 16mm; } } /* on-screen preview: the printed page's margins */
table.grid { margin: 1mm 0 3mm; font-size: ${PRINT.table}; } table.grid thead { display: table-header-group; break-inside: avoid; } table.grid tr { break-inside: avoid; }
table.grid tr.total td { font-weight: 700; background: #f2f2f2; } h2, h3, caption { break-after: avoid; } h2 { margin: 5mm 0 2mm; }
.m, .note { color: #444; }${STATUS_CSS}
.head { display: flex; justify-content: space-between; gap: 8mm; align-items: flex-start; margin-bottom: 2mm; }
.head h1 { font-size: 18pt; margin: 0.5mm 0 1mm; } table.doc { width: 95mm; margin: 0; font-size: 8pt; } table.doc th { width: 20mm; }
.sum { display: grid; grid-template-columns: 95mm 1fr; gap: 4mm; align-items: start; } .sum .box { margin: 1mm 0 3mm; }
.sum .box table td { padding: 0.6mm 2mm 0.6mm 0; vertical-align: top; } .sum .box table td:first-child { white-space: nowrap; }
</style>`;

/** How many failing / warning items page 1 lists before pointing to the tables. */
export const ATTENTION_MAX = 10;

/** Page-1 heading of a plain report: title and project on the left, the document block on
 * the right (doc no., rev from the current revision, date, prepared / checked / approved
 * from Parameters). Blank cells are left for signing by hand. */
export function reportHead(project: Project, title: string, docNo?: string, extra = ''): string {
  const date = fmtDateLong(new Date());
  const rev = currentRevision(project);
  const prm = project.params ?? {};
  const cell = (v?: string, span = 1) => `<td${span > 1 ? ` colspan="${span}"` : ''}${v?.trim() ? '' : ' class="sig"'}>${esc(v?.trim() ?? '')}</td>`;
  const place = [project.info?.plotNo && `Plot ${project.info.plotNo}`, project.info?.area].filter(Boolean).join(', ');
  return `<div class="head"><div><div class="k">LV electrical</div><h1>${esc(title)}</h1><p>${esc(project.name)}${place ? ` · ${esc(place)}` : ''}${extra ? ` · ${esc(extra)}` : ''}</p></div>
<table class="grid doc">
    <tr><th>Doc no.</th>${cell(docNo)}<th>Rev</th>${cell(rev?.id)}</tr>
    <tr><th>Date</th>${cell(date, 3)}</tr>
    <tr><th>Prepared</th>${cell(prm.designedBy)}<th>Checked</th>${cell(prm.checkedBy)}</tr>
    <tr><th>Approved</th>${cell(prm.approvedBy, 3)}</tr></table></div>`;
}

/** Print styles shared by the PDF reports (A4 landscape): the shared black-and-white print tokens. */
export const REPORT_CSS = `
    @page { size: A4 landscape; margin: 14mm 12mm; }
    ${PRINT_BASE_CSS}`;
