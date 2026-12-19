// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import { sampleProject } from '../data/sampleProject';
import { scheduleTable } from './loadScheduleDoc';
import { splitSheetTable, tableHeadLines, tableHeightMm, TABLE_ROW_MM, type SheetTable } from './sheetTable';
import { buildSldSheetHtml, sheetBody } from './sldSheet';

const parse = (html: string) => new DOMParser().parseFromString(html, 'text/html');

/** A DB's load schedule as a table under its circuit diagram on the board sheet. */
describe('schedule table on a board sheet', () => {
  const db = sampleProject.boards.find((b) => b.kind === 'DB' && sampleProject.feeders.some((f) => f.boardId === b.id))!;
  it('has the schedule document\'s columns and rows, totals at the foot', () => {
    const t = scheduleTable(sampleProject, db.id);
    expect(t.title).toContain(db.id);
    expect(t.head.slice(0, 7)).toEqual(['Sl.', 'Cct', 'ELCB', 'MCB A', 'Wire mm²', 'ECC mm²', 'Room / area']);
    expect(t.head.slice(-4)).toEqual(['R (W)', 'Y (W)', 'B (W)', 'Remarks']);
    expect(t.rows.length).toBeGreaterThan(0);
    for (const r of [...t.rows, ...t.foot]) expect(r).toHaveLength(t.head.length);
    expect(t.widths).toHaveLength(t.head.length);
    expect(t.foot[0]).toContain('TOTAL CONNECTED LOAD (W)');
    expect(t.lines[0]).toContain(`DB: ${db.id}`);
    expect(tableHeightMm(t)).toBeCloseTo(5 + t.lines.length * 3.6 + (2 + t.rows.length + 2) * TABLE_ROW_MM + 4, 6);
    expect(tableHeightMm(t, 3.5)).toBeGreaterThan(tableHeightMm(t));
  });
  it('prints under the drawing, which moves up by its height', () => {
    const t = scheduleTable(sampleProject, db.id);
    const html = buildSldSheetHtml(sampleProject, '<svg viewBox="0 0 100 50"></svg>', 'A3', { no: 'E-DB-001', title: 'DB', count: 1, index: 1, table: t });
    expect(html).toContain('<div class="tbl">');
    expect(html).toContain(`.tbl { position: absolute; left: 3mm; right: calc(3mm + 92mm); bottom: 3mm; height: ${+tableHeightMm(t).toFixed(2)}mm`);
    expect(html).toContain(`bottom: ${+(3 + tableHeightMm(t)).toFixed(2)}mm; display: flex`);
    expect((html.match(/<tr>/g) ?? []).length).toBeGreaterThanOrEqual(t.rows.length + 1);
  });

  it('includes wrapped header lines past two lines in tableHeightMm', () => {
    const t: SheetTable = {
      title: 'SCHEDULE', lines: [],
      head: ['Sl.', 'Long Multi Word Header Description Text', 'Load'],
      rows: [['1', 'Lighting', '1000']], foot: [],
      widths: [10, 12, 10], left: [1]
    };
    expect(tableHeadLines(t, 60, 2.5)).toBeGreaterThan(2);
    expect(tableHeightMm(t, 2.5, 60)).toBeGreaterThan(tableHeightMm(t, 2.5));
  });

  it('spills a 51-circuit board schedule onto A3 continuation sheets without collapsing the drawing or clipping totals', () => {
    const base = scheduleTable(sampleProject, db.id);
    const rows51 = Array.from({ length: 51 }, (_, i) => [String(i + 1), `R${i + 1}`, ...base.rows[0].slice(2, 6), `Circuit room ${i + 1}`, ...base.rows[0].slice(7)]);
    const big: SheetTable = { ...base, rows: rows51 };
    const { body } = sheetBody(sampleProject, 'A3');
    expect(tableHeightMm(big)).toBeGreaterThan(body.h);

    const html = buildSldSheetHtml(sampleProject, '<svg viewBox="0 0 100 50"></svg>', 'A3', { no: 'E-DB-001', title: 'DB-GF1 SLD', count: 2, index: 1, table: big });
    const doc = parse(html);
    const sheets = [...doc.querySelectorAll('.sheet')];
    expect(sheets.length).toBeGreaterThan(1);

    // Page 1 drawing area stays positive and healthy (at least 35 % of body height).
    const bottomMm = Number(html.match(/\.drawing \{[^}]*bottom: ([\d.]+)mm/)?.[1]);
    expect(bottomMm).toBeGreaterThan(0);
    expect(body.h - 3 - bottomMm).toBeGreaterThanOrEqual(0.34 * body.h);

    // Page 1 carries a continuation notice; continuation sheets carry the same title block with -C1 suffix.
    expect(sheets[0].querySelector('.cont-note')?.textContent).toContain('E-DB-001-C1');
    expect(sheets[1].textContent).toContain('E-DB-001-C1');
    expect(sheets[1].querySelector('.cont-h')?.textContent).toContain('CONTINUATION 1 OF');

    // Heading row repeated on every sheet; all 51 circuit rows preserved in order; totals appear only on the final sheet.
    const allDataRows: string[] = [];
    sheets.forEach((sh, idx) => {
      const ths = [...sh.querySelectorAll('.tbl thead th')].map((e) => e.textContent);
      expect(ths).toEqual(big.head);
      const dataRows = [...sh.querySelectorAll('.tbl tbody tr:not(.f)')];
      allDataRows.push(...dataRows.map((tr) => tr.querySelector('td')?.textContent ?? ''));
      const footRows = [...sh.querySelectorAll('.tbl tbody tr.f')];
      if (idx < sheets.length - 1) expect(footRows).toHaveLength(0);
      else {
        expect(footRows).toHaveLength(2);
        expect(footRows[0].textContent).toContain('TOTAL CONNECTED LOAD (W)');
        expect(footRows[1].textContent).toContain('MAXIMUM DEMAND (W)');
      }
    });
    expect(allDataRows).toEqual(Array.from({ length: 51 }, (_, i) => String(i + 1)));
  });

  it('never orphans totals alone when all data rows fit page 1 except the foot rows', () => {
    const base = scheduleTable(sampleProject, db.id);
    const rows = Array.from({ length: 10 }, (_, i) => [String(i + 1), ...base.rows[0].slice(1)]);
    const t: SheetTable = { ...base, rows };
    const noFootH = tableHeightMm({ ...t, foot: [] }, 2.5, 290);
    const fullH = tableHeightMm(t, 2.5, 290);
    const split = splitSheetTable(t, 2.5, 290, (noFootH + fullH) / 2, 380, 210);
    expect(split.first?.rows.length).toBe(9);
    expect(split.first?.foot).toEqual([]);
    expect(split.rest).toHaveLength(1);
    expect(split.rest[0].rows.length).toBe(1);
    expect(split.rest[0].foot).toEqual(t.foot);
  });

  it('spills an overflowing second side-by-side table onto a continuation sheet with repeated headings', () => {
    const a: SheetTable = { title: 'RMU SCHEDULE', lines: [], head: ['RMU', 'Feeds'], rows: [['RMU-1', 'TX-1']], foot: [], widths: [30, 60], left: [0] };
    const b: SheetTable = { title: 'TRANSFORMER SCHEDULE', lines: [], head: ['TX', 'kVA'], rows: Array.from({ length: 45 }, (_, i) => [`TX-${i + 1}`, '1000']), foot: [['TOTAL', '45000']], widths: [40, 30], left: [0] };
    const html = buildSldSheetHtml(sampleProject, '<svg viewBox="0 0 100 50"></svg>', 'A3', { no: 'E-MV-001', title: 'MV OVERVIEW', count: 1, index: 1, table: a, table2: b });
    const doc = parse(html);
    const sheets = [...doc.querySelectorAll('.sheet')];
    expect(sheets.length).toBeGreaterThan(1);
    expect(sheets[0].querySelectorAll('.tbls > .tbl')).toHaveLength(2);
    const txLabels = [...doc.querySelectorAll('.tbl tbody tr:not(.f) td:first-child')].map((e) => e.textContent).filter((s) => s?.startsWith('TX-'));
    expect(txLabels).toHaveLength(45);
    expect(txLabels[44]).toBe('TX-45');
    expect(sheets[sheets.length - 1].querySelector('.tbl tbody tr.f')?.textContent).toContain('45000');
  });
});
