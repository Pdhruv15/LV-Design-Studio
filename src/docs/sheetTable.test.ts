// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import { sampleProject } from '../data/sampleProject';
import { elcbColumn, loadScheduleRows, scheduleTable } from './loadScheduleDoc';
import { setNoRcd, setRcbo } from '../model/elcbs';
import { sliceSheetTableRows, splitSheetTable, tableBodyRowHeights, tableHeadLines, tableHeadMm, tableHeightMm, tableInfoMm, tableSubheadMm, wrappedLineCount, TABLE_ROW_MM, type SheetTable } from './sheetTable';
import { rmuSchedule, txSchedule } from './mvSchedules';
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
    expect(t.lines).toEqual([]);
    expect(t.info?.widths).toEqual([9, 17, 9, 18, 9, 38]);
    expect(t.info?.rows[0][0]).toEqual({ label: 'DB No.', value: db.id, bold: true });
    expect(t.info?.rows.flat().map((c) => c.label)).toEqual(['DB No.', 'Description', 'Location', 'Fed from', 'Incomer', 'Incomer cable']);
    expect(t.subhead?.label).toBe('WATT / UNIT');
    expect(t.subhead?.labelSpan).toBe(7);
    expect(t.verticalHead?.length).toBeGreaterThan(0);
    expect(t.widths[6]).toBe(16);
    expect(t.widths[t.widths.length - 1]).toBe(10);
    expect(tableHeadMm(t)).toBe(16);
    expect(tableHeightMm(t)).toBeCloseTo(5 + tableInfoMm(t) + tableHeadMm(t) + tableSubheadMm(t) + (t.rows.length + 2) * TABLE_ROW_MM + 4, 6);
    expect(tableHeightMm(t, 3.5)).toBeGreaterThan(tableHeightMm(t));
  });
  it('prints under the drawing, which moves up by its height', () => {
    const t = scheduleTable(sampleProject, db.id);
    const html = buildSldSheetHtml(sampleProject, '<svg viewBox="0 0 100 50"></svg>', 'A3', { no: 'E-DB-001', title: 'DB', count: 1, index: 1, kind: 'board', table: t });
    const h = tableHeightMm(t, 2.5, 384);
    expect(html).toContain('<div class="tbl" data-wrap="1">');
    expect(html).toContain(`.tbl { position: absolute; left: 3mm; right: calc(3mm + 0mm); bottom: 3mm; height: ${+h.toFixed(2)}mm`);
    expect(html).toContain(`bottom: ${+(3 + h).toFixed(2)}mm; display: flex`);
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

  it('plans two lines for an RCBO cell whose capitals print wider than the average letter, so no row is cut off at the foot', () => {
    const base = scheduleTable(sampleProject, db.id), rcbo = 'RCBO-1 20 A 30 mA 2P';
    // The ELCB column of a schedule across an A3 sheet: 27 mm of text in 24 mm.
    expect(wrappedLineCount(rcbo, 24.1, 2.5)).toBe(2);
    expect(wrappedLineCount('ELCB-1', 24.1, 2.5)).toBe(1);
    const t: SheetTable = { ...base, merges: undefined, rows: Array.from({ length: 9 }, (_, i) => [String(i + 1), `R${i + 1}`, rcbo, '20', '4', '4', 'Sockets', ...base.head.slice(7).map(() => '')]) };
    for (const h of tableBodyRowHeights(t, 2.5, 384)) expect(h).toBeCloseTo(TABLE_ROW_MM + 3.2, 6);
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

    // Heading row and WATT / UNIT row repeated on every sheet; all 51 circuit rows preserved in order; totals only on the final sheet.
    const allDataRows: string[] = [];
    sheets.forEach((sh, idx) => {
      const ths = [...sh.querySelectorAll('.tbl thead th')].map((e) => e.textContent);
      expect(ths).toEqual(big.head);
      expect(sh.querySelector('.tbl thead tr.sub td')?.textContent).toBe('WATT / UNIT');
      if (idx === 0) expect(sh.querySelector('.tbl .tbl-info')).not.toBeNull();
      else expect(sh.querySelector('.tbl .tbl-info')).toBeNull();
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

  it('merges ELCB group cells in scheduleTable and emits HTML rowspan without covered cells', () => {
    const t = scheduleTable(sampleProject, db.id);
    const cols = elcbColumn(loadScheduleRows(sampleProject, db.id).entries);
    const expectedMerges = cols.flatMap((c, row) => (c && c.span > 1 ? [{ row, col: 2, rowSpan: c.span }] : []));
    expect(expectedMerges.length).toBeGreaterThan(0);
    expect(t.merges).toEqual(expectedMerges);
    expect(t.left).not.toContain(2);

    // Single-row RCBO and No RCD cells stay unmerged; multi-row ELCB groups merge.
    const feeders = sampleProject.feeders.filter((f) => f.boardId === db.id);
    let mixed = setRcbo(sampleProject, feeders[1].id, true, 30);
    mixed = setNoRcd(mixed, feeders[2].id, 'Fire alarm');
    const mt = scheduleTable(mixed, db.id);
    for (const m of mt.merges ?? []) {
      expect(m.col).toBe(2);
      expect(m.rowSpan).toBeGreaterThanOrEqual(2);
      expect(mt.rows[m.row][2]).toMatch(/^ELCB-/);
    }

    const html = buildSldSheetHtml(sampleProject, '<svg viewBox="0 0 100 50"></svg>', 'A3', { no: 'E-DB-001', title: 'DB', count: 1, index: 1, kind: 'board', table: t });
    expect(html).toContain('.tbl td.m { white-space: pre-line;');
    const doc = parse(html);
    const trs = [...doc.querySelectorAll('.tbl tbody tr:not(.f)')];
    expect(trs).toHaveLength(t.rows.length);
    const covered = new Set<number>();
    for (const m of expectedMerges) {
      const td = trs[m.row].querySelector('td.m');
      expect(td?.getAttribute('rowspan')).toBe(String(m.rowSpan));
      expect(td?.textContent).toBe(t.rows[m.row][2].replace(' ', '\n'));
      for (let r = m.row + 1; r < m.row + m.rowSpan; r++) covered.add(r);
    }
    trs.forEach((tr, r) => {
      expect(tr.querySelectorAll('td')).toHaveLength(covered.has(r) ? t.head.length - 1 : t.head.length);
    });

    // Tables without merges keep full cell counts and no rowspan.
    const flat: SheetTable = { title: 'RMU SCHEDULE', lines: [], head: ['RMU', 'Feeds'], rows: [['RMU-1', 'TX-1'], ['RMU-2', 'TX-2']], foot: [], widths: [30, 60], left: [0] };
    const flatDoc = parse(buildSldSheetHtml(sampleProject, '<svg viewBox="0 0 100 50"></svg>', 'A3', { no: 'E-MV-001', title: 'MV', count: 1, index: 1, table: flat }));
    expect(flatDoc.querySelectorAll('.tbl tbody td[rowspan]')).toHaveLength(0);
    for (const tr of flatDoc.querySelectorAll('.tbl tbody tr')) expect(tr.querySelectorAll('td')).toHaveLength(2);
  });

  it('clips merged ELCB groups across page breaks, re-bases indexes, and repeats ELCB text on continuations', () => {
    const t: SheetTable = {
      title: 'SCHEDULE', lines: [],
      head: ['Sl.', 'Cct', 'ELCB', 'Room'],
      rows: [
        ['1', 'R1', 'ELCB-1 40 A 30 mA 4P', 'Room 1'],
        ['2', 'Y1', '', 'Room 2'],
        ['3', 'B1', '', 'Room 3'],
        ['4', 'R2', '', 'Room 4'],
        ['5', 'Y2', '', 'Room 5'],
        ['6', 'B2', '', 'Room 6'],
        ['7', 'R3', 'ELCB-2 40 A 30 mA 4P', 'Room 7'],
        ['8', 'Y3', '', 'Room 8']
      ],
      foot: [['', '', '', 'TOTAL']],
      widths: [4, 4, 10, 12],
      left: [3],
      merges: [{ row: 0, col: 2, rowSpan: 6 }, { row: 6, col: 2, rowSpan: 2 }]
    };

    // Direct slicing: mid-group split and 1-row tail spill without mutating source rows.
    const head = sliceSheetTableRows(t, 0, 4);
    expect(head.merges).toEqual([{ row: 0, col: 2, rowSpan: 4 }]);
    const tail = sliceSheetTableRows(t, 4, 8);
    expect(tail.rows[0][2]).toBe('ELCB-1 40 A 30 mA 4P');
    expect(tail.merges).toEqual([{ row: 0, col: 2, rowSpan: 2 }, { row: 2, col: 2, rowSpan: 2 }]);
    const singleTail = sliceSheetTableRows(t, 5, 6);
    expect(singleTail.rows[0][2]).toBe('ELCB-1 40 A 30 mA 4P');
    expect(singleTail.merges).toBeUndefined();
    expect(t.rows[4][2]).toBe('');
    expect(t.rows[5][2]).toBe('');

    // splitSheetTable cutting inside the 6-row ELCB-1 group (after row 4).
    const h4 = tableHeightMm({ ...t, rows: t.rows.slice(0, 4), foot: [] }, 2.5, 290);
    const split = splitSheetTable(t, 2.5, 290, h4 + 0.5, 380, 210);
    expect(split.first?.rows).toHaveLength(4);
    expect(split.first?.merges).toEqual([{ row: 0, col: 2, rowSpan: 4 }]);
    expect(split.rest).toHaveLength(1);
    expect(split.rest[0].rows).toHaveLength(4);
    expect(split.rest[0].rows[0][2]).toBe('ELCB-1 40 A 30 mA 4P');
    expect(split.rest[0].merges).toEqual([{ row: 0, col: 2, rowSpan: 2 }, { row: 2, col: 2, rowSpan: 2 }]);

    // HTML output for both pages has clipped rowspans and valid cell counts on every row.
    const html = buildSldSheetHtml(sampleProject, '<svg viewBox="0 0 100 50"></svg>', 'A3', {
      no: 'E-DB-001', title: 'DB', count: 1, index: 1,
      table: { ...t, rows: Array.from({ length: 48 }, (_, i) => [String(i + 1), `R${i + 1}`, i % 6 === 0 ? `ELCB-${i / 6 + 1} 40 A 30 mA 4P` : '', `Room ${i + 1}`]), merges: Array.from({ length: 8 }, (_, g) => ({ row: g * 6, col: 2, rowSpan: 6 })) }
    });
    const doc = parse(html);
    const sheets = [...doc.querySelectorAll('.sheet')];
    expect(sheets.length).toBeGreaterThan(1);
    const contFirstTd = sheets[1].querySelector('.tbl tbody tr td:nth-child(3)');
    expect(contFirstTd?.textContent).toMatch(/^ELCB-\d+\s40 A 30 mA 4P$/);
    for (const sh of sheets) {
      const trs = [...sh.querySelectorAll('.tbl tbody tr:not(.f)')];
      const cov = new Set<number>();
      trs.forEach((tr, r) => {
        const span = Number(tr.querySelector('td.m')?.getAttribute('rowspan') ?? 0);
        for (let k = 1; k < span; k++) cov.add(r + k);
        expect(tr.querySelectorAll('td')).toHaveLength(cov.has(r) ? 3 : 4);
      });
    }
  });

  it('prints info block, WATT / UNIT subhead, vertical point headings, spanned totals and wrapped rows without ellipsis (A1–A6)', () => {
    const longRoom = 'Master bedroom dressing corridor and walk-in wardrobe area';
    const longRemark = 'Dedicated fire-rated supply with local isolator adjacent to unit';
    const p = {
      ...sampleProject,
      feeders: sampleProject.feeders.map((f, i) => (f.boardId === db.id && i === sampleProject.feeders.findIndex((x) => x.boardId === db.id)
        ? { ...f, room: longRoom, remarks: longRemark }
        : f))
    };
    const t = scheduleTable(p, db.id);
    const html = buildSldSheetHtml(p, '<svg viewBox="0 0 100 50"></svg>', 'A2', { no: 'E-DB-001', title: 'DB', count: 1, index: 1, kind: 'board', table: t });
    const doc = parse(html);

    // A1: ruled info block with exact column shares, bold DB No. value, and no "CABLE SIZE:" prefix.
    const infoEl = doc.querySelector<HTMLElement>('.tbl .tbl-info')!;
    expect(infoEl.style.gridTemplateColumns).toBe('9% 17% 9% 18% 9% 38%');
    expect([...infoEl.querySelectorAll('.ik')].map((e) => e.textContent)).toEqual(['DB No.', 'Description', 'Location', 'Fed from', 'Incomer', 'Incomer cable']);
    expect(infoEl.querySelector('.iv.b')?.textContent).toBe(db.id);
    expect(infoEl.textContent).not.toContain('CABLE SIZE:');

    // A2: WATT / UNIT row in thead spanning 7 columns right-aligned, followed by point values and 4 blanks.
    const subCells = [...doc.querySelectorAll('.tbl thead tr.sub td')];
    expect(subCells[0].getAttribute('colspan')).toBe('7');
    expect(subCells[0].classList.contains('r')).toBe(true);
    expect(subCells[0].textContent).toBe('WATT / UNIT');
    expect(subCells.slice(-4).map((e) => e.textContent)).toEqual(['', '', '', '']);

    // A3: vertical point headings rotated bottom-to-top, >= 16 mm tall, growing for long custom labels.
    const vths = [...doc.querySelectorAll('.tbl thead th.v')];
    expect(vths).toHaveLength(t.verticalHead!.length);
    expect(html).toContain('writing-mode: vertical-rl; transform: rotate(180deg)');
    const longVert: SheetTable = { ...t, head: t.head.map((h, i) => (i === 7 ? 'VERY LONG POINT TYPE' : h)) };
    expect(tableHeadMm(longVert, 2.5, 384)).toBeGreaterThan(16);

    // A4: total rows span every column before R (W), right-aligned, with phase imbalance and "Total N W" in Remarks.
    const footRows = [...doc.querySelectorAll('.tbl tbody tr.f')];
    expect(footRows).toHaveLength(2);
    const f0 = [...footRows[0].querySelectorAll('td')];
    const f1 = [...footRows[1].querySelectorAll('td')];
    expect(f0[0].getAttribute('colspan')).toBe(String(t.footSpan));
    expect(f0[0].classList.contains('r')).toBe(true);
    expect(f0[0].textContent).toBe('TOTAL CONNECTED LOAD (W)');
    expect(f0[4].textContent).toMatch(/^Total [\d,]+ W$/);
    expect(f1[0].getAttribute('colspan')).toBe(String(t.footSpan));
    expect(f1[0].textContent).toMatch(/^MAXIMUM DEMAND \(W\).* — phase imbalance \d+ %$/);
    expect(f1[4].textContent).toMatch(/^Total [\d,]+ W$/);

    // A6: wrapped cells grow row height and disable ellipsis truncation; MV schedules keep their old flat format.
    const rowHs = tableBodyRowHeights(t, 2.5, 384);
    const longIdx = t.rows.findIndex((r) => r[6] === longRoom);
    expect(longIdx).toBeGreaterThanOrEqual(0);
    expect(rowHs[longIdx]).toBeGreaterThan(TABLE_ROW_MM);
    expect(tableHeightMm(t, 2.5, 384)).toBeGreaterThan(tableHeightMm(t, 2.5));
    expect(html).toContain('.tbl[data-wrap] td { white-space: normal; overflow-wrap: break-word; text-overflow: clip;');
    const rmu = rmuSchedule(sampleProject), tx = txSchedule(sampleProject);
    for (const mv of [rmu, tx].filter((x): x is SheetTable => !!x)) {
      expect(mv.wrap).toBeUndefined();
      expect(mv.info).toBeUndefined();
      expect(mv.subhead).toBeUndefined();
      expect(mv.verticalHead).toBeUndefined();
      expect(mv.footSpan).toBeUndefined();
    }
  });
});
