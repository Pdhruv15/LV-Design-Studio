import ExcelJS from 'exceljs';
import { essentialState, groupTotals, groupUnits, rowFigures, typeTotals, type LaGroup, type LaUnitType, type Totals } from '../calc/loadGroups';

/** One group of the load assessment as a workbook: a sheet per unit type with the group values,
 * every item with all the columns of the on-screen sheet, the sub total of one unit and the group total.
 * Black and white. */

const TWO_DECIMALS = '#,##0.00';
const thin: Partial<ExcelJS.Border> = { style: 'thin', color: { argb: 'FF000000' } };
const BORDER: Partial<ExcelJS.Borders> = { top: thin, left: thin, bottom: thin, right: thin };

const HEAD = ['Item', 'Description', 'Area m²', 'Load density', 'Unit', 'Total power kW', 'Power factor', 'Total power kVA', 'Demand factor', 'Demanded kVA', 'Diversity factor', 'Diversified kVA', 'Essential %', 'Essential kVA', 'Remarks'];
const WIDTHS = [8, 36, 10, 10, 8, 12, 10, 12, 10, 12, 10, 12, 11, 12, 28];

const r2 = (v: number) => +v.toFixed(2);

/** A sheet name Excel accepts: none of []:*?/\, no apostrophe at either end, not "History",
 * at most 31 characters and unique without regard to case. */
function sheetName(used: Set<string>, name: string): string {
  const tidy = (s: string) => s.replace(/^[\s']+|[\s']+$/g, '');
  const base = tidy(name.replace(/[[\]:*?/\\\p{Cc}]/gu, '-')) || 'Sheet';
  let n = tidy(base.slice(0, 31));
  for (let i = 2; used.has(n.toLowerCase()) || n.toLowerCase() === 'history'; i++) n = `${base.slice(0, 30 - String(i).length)} ${i}`;
  used.add(n.toLowerCase());
  return n;
}

function tableRow(ws: ExcelJS.Worksheet, values: (string | number | null)[], o: { bold?: boolean; head?: boolean } = {}) {
  const row = ws.addRow(values);
  for (let c = 1; c <= HEAD.length; c++) {
    const cell = row.getCell(c);
    cell.border = BORDER;
    cell.alignment = { vertical: 'middle', horizontal: !o.head && (c === 2 || c === HEAD.length) ? 'left' : 'center', wrapText: !!o.head || c === 2 || c === HEAD.length };
    if (o.bold || o.head) cell.font = { bold: true };
  }
  return row;
}

/** Label across the first five columns, then the value and its unit. */
function totalRow(ws: ExcelJS.Worksheet, label: string, value: number, unit: string, bold = false) {
  const row = ws.addRow([label, '', '', '', '', r2(value), unit]);
  ws.mergeCells(row.number, 1, row.number, 5);
  row.getCell(6).numFmt = TWO_DECIMALS;
  for (let c = 1; c <= 7; c++) {
    row.getCell(c).border = BORDER;
    if (bold) row.getCell(c).font = { bold: true };
  }
}

function totalBlock(ws: ExcelJS.Worksheet, label: string, essential: string, t: Totals) {
  totalRow(ws, label, t.diversifiedKva, 'kVA', true);
  totalRow(ws, 'Same, in kW (each item at its own power factor)', t.demandKw, 'kW');
  totalRow(ws, essential, t.essentialKva, 'kVA');
  totalRow(ws, `${essential}, in kW`, t.essentialKw, 'kW');
}

export function loadGroupWorkbook(g: LaGroup, letter: string, projectName: string): ExcelJS.Workbook {
  const wb = new ExcelJS.Workbook();
  wb.creator = 'LV Design Studio';
  const used = new Set<string>();
  const units = g.kind === 'units';
  const count = groupUnits(g);
  const mix = g.types.map((t) => `${Math.max(0, t.qty || 0)} × ${t.label}`).join(', ');
  const ess = essentialState(g);
  // A group without unit types still gives a sheet, with zero totals.
  const types: LaUnitType[] = g.types.length ? g.types : [{ id: '', label: '', qty: 0, rows: [] }];
  for (const type of types) {
    const ws = wb.addWorksheet(sheetName(used, `${letter} ${type.label || g.name}`), {
      pageSetup: { paperSize: 9, orientation: 'landscape', fitToPage: true, fitToWidth: 1, fitToHeight: 0, printTitlesRow: '5:5' }
    });
    ws.columns = WIDTHS.map((width) => ({ width }));
    ws.addRow([`${letter} — ${g.name} — load assessment`]).font = { bold: true, size: 13 };
    ws.addRow([projectName]);
    ws.addRow([units ? [type.label && `Unit type: ${type.label}`, `Quantity: ${Math.max(0, type.qty || 0)}`].filter(Boolean).join(' · ') : 'Services']);
    ws.addRow([]);
    tableRow(ws, HEAD, { head: true });
    const gv = tableRow(ws, [letter, `${g.name} — group values`, null, null, '', null, g.pf, null, g.flatUf ?? g.uf, null, g.df, null, ess === 'none' ? '' : ess, null, g.remarks ?? ''], { bold: true });
    for (const c of [7, 9, 11]) gv.getCell(c).numFmt = TWO_DECIMALS;
    type.rows.forEach((row, i) => {
      const f = rowFigures(row, g), byDensity = row.density !== undefined;
      const x = tableRow(ws, [
        `${letter}.${i + 1}`, row.label, byDensity ? r2(row.area ?? 0) : null, byDensity ? r2(row.density!) : null, byDensity ? 'W/m²' : 'kW',
        r2(f.kw), r2(f.pf), r2(f.kva), r2(f.uf), r2(f.demandKva), r2(f.df), r2(f.diversifiedKva),
        row.essentialPct ? r2(row.essentialPct) : null, row.essentialPct ? r2(f.essentialKva) : null, row.remarks ?? ''
      ]);
      for (const c of [3, 4, 6, 7, 8, 9, 10, 11, 12, 14]) x.getCell(c).numFmt = TWO_DECIMALS;
    });
    ws.addRow([]);
    totalBlock(ws, `Sub total — ${letter} · one ${units && type.label ? type.label : g.name}`, 'Essential load on the standby generator', typeTotals(type, g));
    totalBlock(ws, `Group total — ${letter} · ${count} unit${count === 1 ? '' : 's'}${units && mix ? ` (${mix})` : ''}`, 'Essential load of the group', groupTotals(g));
  }
  return wb;
}
