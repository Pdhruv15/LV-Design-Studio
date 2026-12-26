import ExcelJS from 'exceljs';
import type { Project } from '../types';
import { captionText, lineText, SPEC_PARTIES, specView, type SpecDoc, type SpecPartyKey, type SpecView } from '../model/specDoc';
import { changedSinceIssue } from '../model/specRevisions';
import { fmtDate } from '../util/format';

/** Specification compliance sheet as an Excel workbook: chosen sections from the specification
 * with locked clause text, contractor response and consultant decision drop-downs, and a
 * summary sheet with live COUNTIF counts and a sign-off block. */

export const RESPONSES = ['Comply', 'Deviate'] as const;
export const DECISIONS = ['Accepted', 'Not accepted', 'Clarify'] as const;

export interface ComplianceOptions {
  sectionIds: string[];
  submittalNo?: string;
  submittalTitle?: string;
}

export type ComplianceRow = { kind: 'heading' | 'clause' | 'note'; no: string; text: string };
export interface ComplianceSection { id: string; heading: string; rows: ComplianceRow[]; clauses: number }

const SHEET_MAIN = 'Compliance sheet';
const FONT = 'Arial';
const BLACK = 'FF000000';
const HEAD_FILL = 'FFD9D9D9';
const BAND_FILL = 'FFE8E8E8';
const MUTED_FILL = 'FFF2F2F2';
const MAX_TEXT = 32_000;
const TRUNC_SUFFIX = '… (see the specification)';
const WHOLE = '#,##0';

const PROTECT_OPTS: Partial<ExcelJS.WorksheetProtection> = {
  selectLockedCells: true,
  selectUnlockedCells: true,
  formatRows: true,
  formatColumns: true
};

const clip = (s: string): string => (s.length > MAX_TEXT ? `${s.slice(0, MAX_TEXT - TRUNC_SUFFIX.length)}${TRUNC_SUFFIX}` : s);
const thin = (): Partial<ExcelJS.Border> => ({ style: 'thin', color: { argb: BLACK } });
const boxBorder = (): Partial<ExcelJS.Borders> => ({ top: thin(), left: thin(), bottom: thin(), right: thin() });
const solidFill = (argb: string): ExcelJS.Fill => ({ type: 'pattern', pattern: 'solid', fgColor: { argb } });

/** ExcelJS can share style objects across cells, so always assign a fresh style object. */
function restyle(cell: ExcelJS.Cell, patch: Partial<ExcelJS.Style>) {
  cell.style = { ...cell.style, ...patch };
}

interface CellOpt {
  bold?: boolean;
  italic?: boolean;
  size?: number;
  align?: 'left' | 'center' | 'right';
  valign?: 'top' | 'middle';
  wrap?: boolean;
  border?: boolean;
  fill?: string;
  numFmt?: string;
  unlocked?: boolean;
}

function styleCell(cell: ExcelJS.Cell, o: CellOpt = {}) {
  restyle(cell, {
    font: { name: FONT, size: o.size ?? 9, bold: !!o.bold, italic: !!o.italic, color: { argb: BLACK } },
    alignment: { horizontal: o.align ?? 'left', vertical: o.valign ?? 'top', wrapText: o.wrap ?? true },
    ...(o.border ? { border: boxBorder() } : {}),
    ...(o.fill ? { fill: solidFill(o.fill) } : {}),
    ...(o.numFmt ? { numFmt: o.numFmt } : {}),
    protection: { locked: !o.unlocked }
  });
}

function setText(ws: ExcelJS.Worksheet, r: number, c: number, text: string, o: CellOpt = {}) {
  const cell = ws.getCell(r, c);
  // Always store a string value, even when the text begins with "=".
  cell.value = clip(text);
  styleCell(cell, o);
}

function setBlank(ws: ExcelJS.Worksheet, r: number, c: number, o: CellOpt = {}) {
  const cell = ws.getCell(r, c);
  cell.value = null;
  styleCell(cell, o);
}

function setMergedText(ws: ExcelJS.Worksheet, r: number, c1: number, c2: number, text: string | null, o: CellOpt = {}) {
  if (c2 > c1) ws.mergeCells(r, c1, r, c2);
  const master = ws.getCell(r, c1);
  master.value = text === null ? null : clip(text);
  for (let c = c1; c <= c2; c++) styleCell(ws.getCell(r, c), o);
}

function listValidation(items: readonly string[], title: string, error: string): ExcelJS.DataValidation {
  return {
    type: 'list',
    allowBlank: true,
    formulae: [`"${items.join(',')}"`],
    showErrorMessage: true,
    errorStyle: 'stop',
    errorTitle: title,
    error
  };
}

function applyPageSetup(ws: ExcelJS.Worksheet, p: Project, printTitlesRow?: string) {
  ws.pageSetup = {
    paperSize: 9,
    orientation: 'landscape',
    fitToPage: true,
    fitToWidth: 1,
    fitToHeight: printTitlesRow ? 0 : 1, // without a heading to repeat, the sheet is one page
    margins: { left: 0.4, right: 0.4, top: 0.5, bottom: 0.5, header: 0.3, footer: 0.3 },
    ...(printTitlesRow ? { printTitlesRow } : {})
  };
  ws.headerFooter = {
    oddFooter: `&L&"${FONT}"&8${p.name.replace(/&/g, '&&')}&R&"${FONT}"&8Page &P of &N`
  };
}

function revisionText(doc: SpecDoc, p: Project): string {
  const last = doc.revisions?.[doc.revisions.length - 1];
  if (!last) return 'Not issued';
  return `Rev ${last.id} — ${fmtDate(last.date)}${changedSinceIssue(doc, p) ? ' (changed since)' : ''}`;
}

function partyValue(p: Project, doc: SpecDoc, key: SpecPartyKey): string {
  return doc.info?.[key]?.trim() || SPEC_PARTIES.find((x) => x.key === key)!.from(p)?.trim() || '';
}

/** Sections from the view in their original order and numbering (never renumbered for a subset). */
export function complianceSections(view: SpecView, sectionIds?: string[]): ComplianceSection[] {
  const wanted = sectionIds ? new Set(sectionIds) : undefined;
  const out: ComplianceSection[] = [];
  for (const b of view.blocks) {
    if (wanted && !wanted.has(b.id)) continue;
    const rows: ComplianceRow[] = [];
    let clauses = 0;
    for (const l of b.lines) {
      if (l.kind === 'table' || l.kind === 'image') {
        if (!l.label) continue;
        rows.push({ kind: 'note', no: '', text: `${captionText(l)} (see the specification)` });
        continue;
      }
      const text = lineText(l).trim();
      if (!text) continue;
      if (l.kind === 'heading') {
        rows.push({ kind: 'heading', no: l.no, text });
      } else if (l.kind === 'note') {
        rows.push({ kind: 'note', no: '', text: `Note: ${text}` });
      } else {
        const no = l.bullet ? `${l.ref} •`.trim() : l.ref;
        rows.push({ kind: 'clause', no, text });
        clauses++;
      }
    }
    out.push({ id: b.id, heading: b.heading, rows, clauses });
  }
  return out;
}

export function buildComplianceWorkbook(p: Project, doc: SpecDoc, o: ComplianceOptions): ExcelJS.Workbook {
  const wb = new ExcelJS.Workbook();
  wb.creator = 'LV Design Studio';

  const view = specView(doc, p);
  const sections = complianceSections(view, o.sectionIds);
  const rev = revisionText(doc, p);
  const subNo = o.submittalNo?.trim() ?? '';
  const subTitle = o.submittalTitle?.trim() ?? '';

  // ---- Sheet 1: Compliance sheet
  const ws = wb.addWorksheet(SHEET_MAIN);
  ws.columns = [
    { width: 12 },
    { width: 60 },
    { width: 12 },
    { width: 38 },
    { width: 34 },
    { width: 14 }
  ];

  let r = 1;
  setMergedText(ws, r, 1, 6, 'SPECIFICATION COMPLIANCE SHEET', { bold: true, size: 14 });
  r++;
  setMergedText(ws, r, 1, 6, [p.name.trim(), doc.title.trim(), rev].filter(Boolean).join(' · '));
  r++;
  if (subNo || subTitle) {
    setMergedText(ws, r, 1, 6, `Submittal: ${[subNo, subTitle].filter(Boolean).join(' — ')}`);
    r++;
  }
  r++; // blank row before table heading

  const headRow1 = r;
  const headRow2 = r + 1;
  setMergedText(ws, headRow1, 1, 2, 'Specification', { bold: true, align: 'center', valign: 'middle', fill: HEAD_FILL, border: true });
  setMergedText(ws, headRow1, 3, 4, 'Contractor', { bold: true, align: 'center', valign: 'middle', fill: HEAD_FILL, border: true });
  setMergedText(ws, headRow1, 5, 6, 'Consultant', { bold: true, align: 'center', valign: 'middle', fill: HEAD_FILL, border: true });

  const colHeads: [string, 'left' | 'center'][] = [
    ['Clause', 'left'],
    ['Requirement', 'left'],
    ['Response', 'center'],
    ['Offered value or reason for deviation', 'left'],
    ['Comment', 'left'],
    ['Decision', 'center']
  ];
  colHeads.forEach(([label, align], i) => {
    setText(ws, headRow2, i + 1, label, { bold: true, align, valign: 'middle', fill: HEAD_FILL, border: true });
  });

  r = headRow2 + 1;
  const placed: { sec: ComplianceSection; firstRow: number; lastRow: number }[] = [];
  const respVal = listValidation(RESPONSES, 'Response', 'Choose Comply or Deviate.');
  const decVal = listValidation(DECISIONS, 'Decision', 'Choose Accepted, Not accepted or Clarify.');

  for (const sec of sections) {
    setMergedText(ws, r, 1, 6, sec.heading, { bold: true, fill: BAND_FILL, border: true });
    r++;
    const firstRow = r;
    for (const row of sec.rows) {
      if (row.kind === 'heading') {
        setText(ws, r, 1, row.no, { bold: true, border: true });
        setText(ws, r, 2, row.text, { bold: true, border: true });
        for (let c = 3; c <= 6; c++) setBlank(ws, r, c, { fill: MUTED_FILL, border: true });
      } else if (row.kind === 'note') {
        setBlank(ws, r, 1, { italic: true, border: true });
        setText(ws, r, 2, row.text, { italic: true, border: true });
        for (let c = 3; c <= 6; c++) setBlank(ws, r, c, { fill: MUTED_FILL, border: true });
      } else {
        setText(ws, r, 1, row.no, { border: true });
        setText(ws, r, 2, row.text, { border: true });
        setBlank(ws, r, 3, { align: 'center', border: true, unlocked: true });
        ws.getCell(r, 3).dataValidation = { ...respVal };
        setBlank(ws, r, 4, { border: true, unlocked: true });
        setBlank(ws, r, 5, { border: true, unlocked: true });
        setBlank(ws, r, 6, { align: 'center', border: true, unlocked: true });
        ws.getCell(r, 6).dataValidation = { ...decVal };
      }
      r++;
    }
    placed.push({ sec, firstRow, lastRow: r - 1 });
  }

  ws.views = [{ state: 'frozen', ySplit: headRow2, xSplit: 0 }];
  applyPageSetup(ws, p, `${headRow1}:${headRow2}`);
  // Empty password stores no hash/password so Excel unprotects without prompting.
  void ws.protect('', PROTECT_OPTS);

  // ---- Sheet 2: Summary
  const sum = wb.addWorksheet('Summary');
  sum.columns = [
    { width: 38 },
    { width: 10 },
    { width: 11 },
    { width: 11 },
    { width: 13 },
    { width: 11 },
    { width: 13 },
    { width: 11 },
    { width: 13 }
  ];

  let sr = 1;
  setMergedText(sum, sr, 1, 9, 'SUMMARY', { bold: true, size: 14 });
  sr += 2;

  const mainContractor = partyValue(p, doc, 'mainContractor');
  const mepContractor = partyValue(p, doc, 'mepContractor');
  const docNo = doc.info?.number?.trim() ?? '';
  const details: { label: string; value: string; unlocked?: boolean }[] = [
    { label: 'Project', value: p.name.trim() },
    { label: 'Client', value: partyValue(p, doc, 'client') },
    { label: 'Consultant', value: partyValue(p, doc, 'consultant') },
    ...(mainContractor ? [{ label: 'Main contractor', value: mainContractor }] : []),
    ...(mepContractor ? [{ label: 'MEP contractor', value: mepContractor }] : []),
    { label: 'Specification', value: doc.title.trim() },
    ...(docNo ? [{ label: 'Document no.', value: docNo }] : []),
    { label: 'Revision', value: rev },
    { label: 'Submittal no.', value: subNo, unlocked: true },
    { label: 'Submittal title', value: subTitle, unlocked: true },
    { label: 'Submittal date', value: '', unlocked: true }
  ];

  for (const d of details) {
    setText(sum, sr, 1, d.label, { bold: true, fill: MUTED_FILL, border: true });
    setMergedText(sum, sr, 2, 9, d.value ? d.value : null, { border: true, unlocked: d.unlocked });
    sr++;
  }
  sr++; // blank row before section summary table

  const tblHead = sr;
  const sumHeads = ['Section', 'Clauses', 'Comply', 'Deviate', 'Not answered', 'Accepted', 'Not accepted', 'Clarify', 'Not reviewed'];
  sumHeads.forEach((h, i) => {
    setText(sum, tblHead, i + 1, h, { bold: true, align: i === 0 ? 'left' : 'center', valign: 'middle', fill: HEAD_FILL, border: true });
  });
  sr++;

  const dataStart = sr;
  let totalClauses = 0;
  const setNum = (rowNum: number, col: number, v: number | { formula: string; result: number }, bold = false, fill?: string) => {
    const cell = sum.getCell(rowNum, col);
    cell.value = v;
    styleCell(cell, { bold, align: 'right', border: true, numFmt: WHOLE, fill });
  };

  for (const { sec, firstRow, lastRow } of placed) {
    totalClauses += sec.clauses;
    setText(sum, sr, 1, sec.heading, { border: true });
    setNum(sr, 2, sec.clauses);
    if (sec.clauses > 0) {
      const cRange = `'${SHEET_MAIN}'!$C$${firstRow}:$C$${lastRow}`;
      const fRange = `'${SHEET_MAIN}'!$F$${firstRow}:$F$${lastRow}`;
      setNum(sr, 3, { formula: `COUNTIF(${cRange},"${RESPONSES[0]}")`, result: 0 });
      setNum(sr, 4, { formula: `COUNTIF(${cRange},"${RESPONSES[1]}")`, result: 0 });
      setNum(sr, 5, { formula: `B${sr}-C${sr}-D${sr}`, result: sec.clauses });
      setNum(sr, 6, { formula: `COUNTIF(${fRange},"${DECISIONS[0]}")`, result: 0 });
      setNum(sr, 7, { formula: `COUNTIF(${fRange},"${DECISIONS[1]}")`, result: 0 });
      setNum(sr, 8, { formula: `COUNTIF(${fRange},"${DECISIONS[2]}")`, result: 0 });
      setNum(sr, 9, { formula: `B${sr}-F${sr}-G${sr}-H${sr}`, result: sec.clauses });
    } else {
      for (let c = 3; c <= 9; c++) setNum(sr, c, 0);
    }
    sr++;
  }
  const dataEnd = sr - 1;

  setText(sum, sr, 1, 'Total', { bold: true, fill: BAND_FILL, border: true });
  const cols = ['B', 'C', 'D', 'E', 'F', 'G', 'H', 'I'] as const;
  cols.forEach((col, i) => {
    const cached = col === 'B' || col === 'E' || col === 'I' ? totalClauses : 0;
    const val = placed.length > 0 ? { formula: `SUM(${col}${dataStart}:${col}${dataEnd})`, result: cached } : 0;
    setNum(sr, i + 2, val, true, BAND_FILL);
  });
  sr += 2;

  setMergedText(sum, sr++, 1, 9, 'How to fill this sheet', { bold: true });
  setMergedText(sum, sr++, 1, 9, 'Contractor: choose Comply or Deviate for each clause, then give the offered value, or the reason for a deviation.');
  setMergedText(sum, sr++, 1, 9, 'Consultant: add a comment where needed and choose Accepted, Not accepted or Clarify.');
  setMergedText(sum, sr++, 1, 9, 'The clause text is locked; the sheet has no password.');
  sr++;

  setBlank(sum, sr, 1, { fill: HEAD_FILL, border: true });
  setMergedText(sum, sr, 2, 4, 'Name', { bold: true, align: 'center', valign: 'middle', fill: HEAD_FILL, border: true });
  setMergedText(sum, sr, 5, 7, 'Signature', { bold: true, align: 'center', valign: 'middle', fill: HEAD_FILL, border: true });
  setMergedText(sum, sr, 8, 9, 'Date', { bold: true, align: 'center', valign: 'middle', fill: HEAD_FILL, border: true });
  sr++;

  for (const role of ['Contractor', 'Consultant']) {
    sum.getRow(sr).height = 28;
    setText(sum, sr, 1, role, { bold: true, valign: 'middle', fill: MUTED_FILL, border: true });
    setMergedText(sum, sr, 2, 4, null, { valign: 'middle', border: true, unlocked: true });
    setMergedText(sum, sr, 5, 7, null, { valign: 'middle', border: true, unlocked: true });
    setMergedText(sum, sr, 8, 9, null, { valign: 'middle', border: true, unlocked: true });
    sr++;
  }

  // One page, so the sign-off stays with the counts; only a very long list of sections runs on.
  applyPageSetup(sum, p, placed.length > 30 ? `${tblHead}:${tblHead}` : undefined);
  void sum.protect('', PROTECT_OPTS);

  return wb;
}
