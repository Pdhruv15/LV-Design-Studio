import { describe, expect, it } from 'vitest';
import { sampleProject } from '../data/sampleProject';
import { buildXlsx, readXlsx } from '../docs/sheetXlsx';
import { sheetValues } from './sheets';
import { buildUtilityWorkbook } from './sheetTemplates';

describe('sheets — multi-sheet utility workbook starter', () => {
  it('builds 3 linked tabs whose cross-sheet formulas evaluate live and round-trip through .xlsx with freeze panes', async () => {
    const sheets = buildUtilityWorkbook(sampleProject);
    expect(sheets.map((s) => s.name)).toEqual(['Project Summary', 'Board Schedule', 'Spec Compliance']);
    expect(sheets.every((s) => s.freeze?.rows === 1)).toBe(true);

    const summaryVals = sheetValues(sheets[0], sheets);
    const boardVals = sheetValues(sheets[1], sheets);
    const bTotRow = sampleProject.boards.length + 2;

    expect(summaryVals.B10.value).toBe(sampleProject.boards.length);
    expect(summaryVals.B11.value).toBe(boardVals[`E${bTotRow}`].value);
    expect(summaryVals.B12.value).toBe(boardVals[`F${bTotRow}`].value);
    expect(Number(summaryVals.B13.value)).toBeGreaterThan(0);

    // Round-trip through .xlsx preserves freeze panes and live cross-sheet formulas.
    const wb = buildXlsx(sheets);
    const buf = (await wb.xlsx.writeBuffer()) as ArrayBuffer;
    const { sheets: back, report } = await readXlsx(buf, 'workbook.xlsx');
    expect(report.keptFormulas).toBe(0);
    expect(back[0].freeze).toEqual({ rows: 1 });
    expect(back[1].freeze).toEqual({ rows: 1 });
    expect(sheetValues(back[0], back).B10.value).toBe(sampleProject.boards.length);
  });
});
