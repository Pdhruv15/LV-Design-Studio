import { boardTotals } from '../calc/summary';
import { cellName, formatSheetPrefix } from '../calc/sheetFormula';
import type { Project } from '../types';
import { autoFitWidths, DEFAULT_COLS, DEFAULT_ROWS, newSheet, sheetNameError, type Sheet, type SheetStyle } from './sheets';
import { starterSpec } from './specDoc';

/**
 * Multi-sheet utility workbook builder: generates a ready-to-export 3-tab engineering workbook
 * (Project Summary, Board Schedule, Spec Compliance) wired together with live cross-sheet formulas,
 * freeze panes, borders and auto-fitted column widths.
 */

function uniqueName(base: string, taken: Sheet[]): string {
  let name = base.trim().slice(0, 31) || 'Sheet';
  for (let n = 2; sheetNameError(name, taken); n++) name = `${base.trim().slice(0, 27)} (${n})`;
  return name;
}

const HEAD_STYLE: SheetStyle = { bold: true, fill: true, border: 'trBl', align: 'center', wrap: true };
const TOTAL_STYLE: SheetStyle = { bold: true, border: 'tB', fmt: 'dec2' };
const CELL_BORDER: SheetStyle = { border: 'trbl' };

export function buildUtilityWorkbook(project: Project, existing: Sheet[] = []): Sheet[] {
  const created: Sheet[] = [];
  const allTaken = () => [...existing, ...created];

  // 1. Board Schedule
  const boardName = uniqueName('Board Schedule', allTaken());
  const bBase = newSheet(allTaken(), boardName);
  const bCells: Record<string, string> = {};
  const bStyles: Record<string, SheetStyle> = {};
  const bHeaders = ['Board', 'Name', 'Type', 'Rated (A)', 'Connected (kW)', 'Max Demand (kW)', 'Icw (kA)', 'IP', 'Location'];
  bHeaders.forEach((h, i) => { const k = cellName(i + 1, 1); bCells[k] = h; bStyles[k] = HEAD_STYLE; });
  project.boards.forEach((b, idx) => {
    const r = idx + 2;
    const tot = boardTotals(project, b.id);
    const vals = [
      b.id,
      b.name || '',
      b.kind ?? '',
      b.ratedCurrentA ? String(b.ratedCurrentA) : '',
      String(Number(tot.connectedKw.toFixed(2))),
      String(Number(tot.demandKw.toFixed(2))),
      b.busbarIcwKa ? String(b.busbarIcwKa) : '',
      b.ipRating ?? '',
      b.location ?? ''
    ];
    vals.forEach((v, i) => {
      const k = cellName(i + 1, r);
      if (v !== '') bCells[k] = v;
      bStyles[k] = i === 4 || i === 5 ? { ...CELL_BORDER, fmt: 'dec2' } : CELL_BORDER;
    });
  });
  const bLast = Math.max(2, project.boards.length + 1);
  const bTotRow = project.boards.length + 2;
  bCells[cellName(1, bTotRow)] = 'TOTAL';
  bStyles[cellName(1, bTotRow)] = { bold: true, border: 'tB' };
  bCells[cellName(5, bTotRow)] = project.boards.length ? `=SUM(E2:E${bLast})` : '0';
  bStyles[cellName(5, bTotRow)] = TOTAL_STYLE;
  bCells[cellName(6, bTotRow)] = project.boards.length ? `=SUM(F2:F${bLast})` : '0';
  bStyles[cellName(6, bTotRow)] = TOTAL_STYLE;
  const boardSheet: Sheet = {
    ...bBase,
    cells: bCells,
    styles: bStyles,
    freeze: { rows: 1 },
    rows: Math.max(DEFAULT_ROWS, bTotRow + 5),
    cols: Math.max(DEFAULT_COLS, bHeaders.length + 1)
  };
  created.push(boardSheet);

  // 2. Spec Compliance Matrix
  const specName = uniqueName('Spec Compliance', allTaken());
  const cBase = newSheet(allTaken(), specName);
  const cCells: Record<string, string> = {};
  const cStyles: Record<string, SheetStyle> = {};
  const cHeaders = ['Section', 'Title', 'Scope', 'Compliance', 'Remarks'];
  cHeaders.forEach((h, i) => { const k = cellName(i + 1, 1); cCells[k] = h; cStyles[k] = HEAD_STYLE; });
  const spec = project.spec ?? starterSpec();
  spec.sections.forEach((sec, idx) => {
    const r = idx + 2;
    const vals = [String(idx + 1), sec.title, sec.included ? 'Included' : 'Excluded', sec.included ? 'Comply' : 'N/A', ''];
    vals.forEach((v, i) => {
      const k = cellName(i + 1, r);
      if (v !== '') cCells[k] = v;
      cStyles[k] = CELL_BORDER;
    });
  });
  const cLast = Math.max(2, spec.sections.length + 1);
  const specSheet: Sheet = {
    ...cBase,
    cells: cCells,
    styles: cStyles,
    freeze: { rows: 1 },
    rows: Math.max(DEFAULT_ROWS, cLast + 5),
    cols: Math.max(DEFAULT_COLS, cHeaders.length + 1)
  };
  created.push(specSheet);

  // 3. Project Summary (cross-sheet formulas pulling from Board Schedule & Spec Compliance)
  const sumName = uniqueName('Project Summary', allTaken());
  const sBase = newSheet(allTaken(), sumName);
  const bRef = formatSheetPrefix(boardName);
  const cRef = formatSheetPrefix(specName);
  const sCells: Record<string, string> = {
    A1: 'PROJECT ELECTRICAL SUMMARY',
    A3: 'Project', B3: project.name,
    A4: 'System voltage (V)', B4: String(project.voltageV),
    A5: 'Frequency (Hz)', B5: String(project.frequencyHz),
    A6: 'Ambient temperature (°C)', B6: String(project.ambientC),
    A7: 'Voltage drop limit (%)', B7: String(project.vdLimitPct),
    A9: 'Summary KPI', B9: 'Value',
    A10: 'Total boards', B10: project.boards.length ? `=COUNTA(${bRef}A2:A${bLast})` : '0',
    A11: 'Total connected load (kW)', B11: `=${bRef}E${bTotRow}`,
    A12: 'Total maximum demand (kW)', B12: `=${bRef}F${bTotRow}`,
    A13: 'Spec sections compliant', B13: spec.sections.length ? `=COUNTIF(${cRef}D2:D${cLast},"Comply")` : '0'
  };
  const sStyles: Record<string, SheetStyle> = {
    A1: { bold: true, fill: true, align: 'center', border: 'TRBL' },
    A9: HEAD_STYLE, B9: HEAD_STYLE,
    B11: { ...CELL_BORDER, fmt: 'dec2', bold: true },
    B12: { ...CELL_BORDER, fmt: 'dec2', bold: true }
  };
  for (let r = 3; r <= 7; r++) { sStyles[`A${r}`] = { bold: true, border: 'trbl' }; sStyles[`B${r}`] = CELL_BORDER; }
  for (let r = 10; r <= 13; r++) { sStyles[`A${r}`] = { bold: true, border: 'trbl' }; if (!sStyles[`B${r}`]) sStyles[`B${r}`] = CELL_BORDER; }
  const summarySheet: Sheet = {
    ...sBase,
    cells: sCells,
    styles: sStyles,
    merges: [{ r0: 1, c0: 1, r1: 1, c1: 4 }],
    freeze: { rows: 1 },
    rows: DEFAULT_ROWS,
    cols: DEFAULT_COLS
  };

  // Return Summary first, then Board Schedule, then Spec Compliance, all auto-fitted with cross-sheet values resolved.
  const ordered = [summarySheet, boardSheet, specSheet];
  const allForFit = [...existing, ...ordered];
  return ordered.map((sh) => autoFitWidths(sh, allForFit));
}
