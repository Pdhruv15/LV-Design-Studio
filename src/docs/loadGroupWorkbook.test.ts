import ExcelJS from 'exceljs';
import { describe, expect, it } from 'vitest';
import { workbookBytes } from './formWorkbook';
import { loadGroupWorkbook } from './loadGroupWorkbook';
import type { LaGroup } from '../calc/loadGroups';

const villas = (): LaGroup => ({
  id: 'g1', name: 'Villas', kind: 'units', pf: 0.8, uf: 0.5, df: 1, types: [
    { id: 't1', label: '2-bed', qty: 3, rows: [{ id: 'a', label: 'Lighting', area: 100, density: 80 }, { id: 'b', label: 'HVAC', kw: 16, uf: 1, essentialPct: 50, remarks: 'Split units' }] },
    { id: 't2', label: '3-bed', qty: 2, rows: [{ id: 'c', label: 'Lighting', kw: 40, pf: 1 }] }
  ]
});

/** Written out and read back, as the user would open it. */
async function open(g: LaGroup, letter = 'A') {
  const wb = new ExcelJS.Workbook();
  await wb.xlsx.load((await workbookBytes(loadGroupWorkbook(g, letter, 'Sample project'))).buffer as ArrayBuffer);
  return wb;
}
const rows = (ws: ExcelJS.Worksheet) => {
  const out: ExcelJS.CellValue[][] = [];
  ws.eachRow({ includeEmpty: true }, (r) => out.push((r.values as ExcelJS.CellValue[]).slice(1)));
  return out;
};
const totals = (ws: ExcelJS.Worksheet) => rows(ws).filter((r) => r[6] === 'kVA' || r[6] === 'kW').map((r) => [r[5], r[6]]);

describe('loadGroupWorkbook', () => {
  it('has one sheet per unit type with every column and item', async () => {
    const wb = await open(villas());
    expect(wb.worksheets.map((w) => w.name)).toEqual(['A 2-bed', 'A 3-bed']);
    const t = rows(wb.worksheets[0]);
    expect(t[1][0]).toBe('Sample project');
    expect(t[4]).toEqual(['Item', 'Description', 'Area m²', 'Load density', 'Unit', 'Total power kW', 'Power factor', 'Total power kVA', 'Demand factor', 'Demanded kVA', 'Diversity factor', 'Diversified kVA', 'Essential %', 'Essential kVA', 'Remarks']);
    expect(t[5][1]).toBe('Villas — group values');
    expect(t[5][12]).toBe('mixed');
    // 100 m² × 80 W/m² = 8 kW = 10 kVA, × 0.5
    expect([t[6][0], t[6][2], t[6][3], t[6][4], t[6][5], t[6][7], t[6][9], t[6][11]]).toEqual(['A.1', 100, 80, 'W/m²', 8, 10, 5, 5]);
    // 16 kW = 20 kVA, demand factor 1, half on the generator
    expect([t[7][4], t[7][5], t[7][7], t[7][11], t[7][12], t[7][13], t[7][14]]).toEqual(['kW', 16, 20, 20, 50, 10, 'Split units']);
  });
  it('closes each sheet with the sub total of one unit and the group total', async () => {
    const wb = await open(villas());
    // 2-bed: 25 kVA, 20 kW, essential 10 kVA / 8 kW; 3-bed: 20 kVA, 20 kW; group 3 × and 2 ×
    expect(totals(wb.worksheets[0])).toEqual([[25, 'kVA'], [20, 'kW'], [10, 'kVA'], [8, 'kW'], [115, 'kVA'], [100, 'kW'], [30, 'kVA'], [24, 'kW']]);
    expect(totals(wb.worksheets[1])).toEqual([[20, 'kVA'], [20, 'kW'], [0, 'kVA'], [0, 'kW'], [115, 'kVA'], [100, 'kW'], [30, 'kVA'], [24, 'kW']]);
    expect(rows(wb.worksheets[0]).map((r) => r[0])).toContain('Group total — A · 5 units (3 × 2-bed, 2 × 3-bed)');
  });
  it('is black and white', async () => {
    const wb = await open(villas());
    wb.worksheets[0].eachRow((r) => r.eachCell((c) => {
      expect((c.fill as ExcelJS.FillPattern | undefined)?.pattern ?? 'none').toBe('none');
      expect([undefined, 'FF000000']).toContain(c.font?.color?.argb);
    }));
  });
  it('an empty group or type still gives a sheet with zero totals', async () => {
    const none = await open({ ...villas(), types: [] });
    expect(none.worksheets.map((w) => w.name)).toEqual(['A Villas']);
    expect(totals(none.worksheets[0]).map((x) => x[0])).toEqual([0, 0, 0, 0, 0, 0, 0, 0]);
    const bare = await open({ ...villas(), kind: 'services', types: [{ id: 'f', label: 'Services', qty: 1, rows: [] }] }, 'D');
    expect(totals(bare.worksheets[0]).map((x) => x[0])).toEqual([0, 0, 0, 0, 0, 0, 0, 0]);
  });
  it('makes safe, unique sheet names of at most 31 characters', async () => {
    const long = 'Typical apartment with balcony and store';
    const types = ["a/b:c*d?e[f]g\\h", long, long, long.toUpperCase(), "ends with '"].map((label, i) => ({ id: `t${i}`, label, qty: 1, rows: [] }));
    const names = (await open({ ...villas(), types })).worksheets.map((w) => w.name);
    expect(names).toHaveLength(5);
    expect(names[0]).toBe('A a-b-c-d-e-f-g-h');
    expect(names[4]).toBe('A ends with');
    expect(new Set(names.map((n) => n.toLowerCase())).size).toBe(5);
    for (const n of names) {
      expect(n.length).toBeLessThanOrEqual(31);
      expect(n).not.toMatch(/[[\]:*?/\\]|^'|'$/);
    }
  });
});
