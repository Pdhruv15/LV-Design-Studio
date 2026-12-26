import ExcelJS from 'exceljs';
import { describe, expect, it } from 'vitest';
import { sampleProject } from '../data/sampleProject';
import { specView, type SpecDoc } from '../model/specDoc';
import { issueRevision } from '../model/specRevisions';
import { starterSpec } from '../model/specStarter';
import type { Project } from '../types';
import { buildComplianceWorkbook, complianceSections, DECISIONS, RESPONSES } from './specCompliance';

/** Returns true when an ARGB hex string is greyscale (R === G === B). */
function isGreyArgb(argb: string | undefined): boolean {
  if (!argb) return true;
  const hex = argb.length === 8 ? argb.slice(2) : argb;
  if (!/^[0-9a-f]{6}$/i.test(hex)) return false;
  return hex.slice(0, 2).toLowerCase() === hex.slice(2, 4).toLowerCase()
    && hex.slice(2, 4).toLowerCase() === hex.slice(4, 6).toLowerCase();
}

function assertGreyscaleOnly(wb: ExcelJS.Workbook) {
  for (const ws of wb.worksheets) {
    ws.eachRow({ includeEmpty: true }, (row) => {
      row.eachCell({ includeEmpty: true }, (cell) => {
        if (cell.font?.color) {
          expect(cell.font.color.theme, `${ws.name} ${cell.address} font theme`).toBeUndefined();
          expect(isGreyArgb(cell.font.color.argb), `${ws.name} ${cell.address} font ${cell.font.color.argb}`).toBe(true);
        }
        const fill = cell.fill;
        if (fill && fill.type === 'pattern' && fill.pattern !== 'none') {
          if (fill.fgColor) {
            expect(fill.fgColor.theme, `${ws.name} ${cell.address} fg theme`).toBeUndefined();
            expect(isGreyArgb(fill.fgColor.argb), `${ws.name} ${cell.address} fg ${fill.fgColor.argb}`).toBe(true);
          }
          if (fill.bgColor) {
            expect(fill.bgColor.theme, `${ws.name} ${cell.address} bg theme`).toBeUndefined();
            expect(isGreyArgb(fill.bgColor.argb), `${ws.name} ${cell.address} bg ${fill.bgColor.argb}`).toBe(true);
          }
        }
        if (cell.border) {
          for (const side of [cell.border.top, cell.border.left, cell.border.bottom, cell.border.right]) {
            if (side?.color) {
              expect(side.color.theme, `${ws.name} ${cell.address} border theme`).toBeUndefined();
              expect(isGreyArgb(side.color.argb), `${ws.name} ${cell.address} border ${side.color.argb}`).toBe(true);
            }
          }
        }
      });
    });
  }
}

async function roundTrip(wb: ExcelJS.Workbook): Promise<ExcelJS.Workbook> {
  const buf = await wb.xlsx.writeBuffer();
  const back = new ExcelJS.Workbook();
  await back.xlsx.load(buf as ArrayBuffer);
  return back;
}

describe('complianceSections', () => {
  it('keeps original view order and numbers when only a subset of sections is chosen', () => {
    const doc: SpecDoc = {
      title: 'Electrical Specification',
      sections: [
        { id: 'S1', title: 'General', included: true, clauses: [{ id: 'C1', kind: 'clause', text: 'First clause.' }] },
        { id: 'S2', title: 'Hidden', included: false, clauses: [{ id: 'C2', kind: 'clause', text: 'Not included.' }] },
        { id: 'S3', title: 'Switchboards', included: true, clauses: [{ id: 'C3', kind: 'heading', text: 'Ratings' }, { id: 'C4', kind: 'clause', text: 'Busbars shall be copper.' }] },
        { id: 'S4', title: 'Schedules', included: true, appendix: true, clauses: [{ id: 'C5', kind: 'clause', text: 'See attached.' }] }
      ]
    };
    const view = specView(doc, sampleProject);
    // Request S4 before S3 to verify view order is kept and numbers never reset to 1.
    const out = complianceSections(view, ['S4', 'S3']);
    expect(out.map((s) => s.id)).toEqual(['S3', 'S4']);
    expect(out[0].heading).toBe('2 Switchboards');
    expect(out[0].rows).toEqual([
      { kind: 'heading', no: '2.1', text: 'Ratings' },
      { kind: 'clause', no: '2.1.1', text: 'Busbars shall be copper.' }
    ]);
    expect(out[0].clauses).toBe(1);
    expect(out[1].heading).toBe('Appendix A — Schedules');
    expect(out[1].rows).toEqual([{ kind: 'clause', no: 'A.1', text: 'See attached.' }]);
    expect(out[1].clauses).toBe(1);
  });

  it('handles items, bullets, notes, tables, pictures, blank lines and missing labels', () => {
    const doc: SpecDoc = {
      title: 'Test Specification',
      sections: [{
        id: 'S1',
        title: 'Equipment',
        included: true,
        clauses: [
          { id: 'C0', kind: 'clause', bullet: true, text: 'Leading bullet before any numbered clause.' },
          { id: 'C1', kind: 'heading', text: 'General' },
          { id: 'C1b', kind: 'heading', text: '   ' },
          { id: 'C2', kind: 'clause', text: 'Equipment shall include:' },
          { id: 'C3', kind: 'clause', level: 1, text: 'Lettered item.' },
          { id: 'C4', kind: 'clause', level: 2, text: 'Roman item.' },
          { id: 'C5', kind: 'clause', bullet: true, text: 'Bulleted detail.' },
          { id: 'C5b', kind: 'clause', text: '  ' },
          { id: 'C6', kind: 'note', text: 'Confirm on site.' },
          { id: 'C6b', kind: 'note', text: '' },
          { id: 'C7', kind: 'table', text: 'Switchboard ratings', table: { rows: [['A', 'B']] } },
          { id: 'C8', kind: 'table', text: '', table: { rows: [['C', 'D']] } },
          { id: 'C9', kind: 'table', text: 'Table without data' },
          { id: 'C10', kind: 'image', text: 'Single-line layout', image: { src: 'data:image/png;base64,AA==', w: 10, h: 10 } },
          { id: 'C11', kind: 'image', text: '   ', image: { src: 'data:image/png;base64,AA==', w: 10, h: 10 } },
          { id: 'C12', kind: 'image', text: 'Image without source' }
        ]
      }]
    };
    const [sec] = complianceSections(specView(doc, sampleProject));
    expect(sec.clauses).toBe(5);
    // Blank heading C1b was numbered 1.2 in specView and dropped here, so clauses after it keep 1.2.1.
    expect(sec.rows).toEqual([
      { kind: 'clause', no: '•', text: 'Leading bullet before any numbered clause.' },
      { kind: 'heading', no: '1.1', text: 'General' },
      { kind: 'clause', no: '1.2.1', text: 'Equipment shall include:' },
      { kind: 'clause', no: '1.2.1 a)', text: 'Lettered item.' },
      { kind: 'clause', no: '1.2.1 a) i)', text: 'Roman item.' },
      { kind: 'clause', no: '1.2.1 •', text: 'Bulleted detail.' },
      { kind: 'note', no: '', text: 'Note: Confirm on site.' },
      { kind: 'note', no: '', text: 'Table 1 — Switchboard ratings (see the specification)' },
      { kind: 'note', no: '', text: 'Table 2 (see the specification)' },
      { kind: 'note', no: '', text: 'Figure 1 — Single-line layout (see the specification)' },
      { kind: 'note', no: '', text: 'Figure 2 (see the specification)' }
    ]);
  });

  it('extracts every included section of starterSpec for sampleProject', () => {
    const doc = starterSpec(sampleProject);
    const view = specView(doc, sampleProject);
    const secs = complianceSections(view);
    expect(secs.length).toBe(view.blocks.length);
    expect(secs.map((s) => s.id)).toEqual(view.blocks.map((b) => b.id));
    expect(secs.every((s) => s.clauses > 0)).toBe(true);
    expect(secs.reduce((n, s) => n + s.clauses, 0)).toBeGreaterThan(20);
  });
});

describe('buildComplianceWorkbook', () => {
  it('writes and reads back headings, bands, validations, protection, print setup, formulas, text safety and greyscale only', async () => {
    const longText = 'A'.repeat(32_500);
    const baseDoc: SpecDoc = {
      title: 'LV Electrical Specification',
      info: { number: 'SPC-001', client: 'Doc Client Ltd', mainContractor: 'BuildCo' },
      sections: [
        {
          id: 'S1',
          title: 'General',
          included: true,
          clauses: [
            { id: 'C1', kind: 'heading', text: 'Scope' },
            { id: 'C2', kind: 'clause', text: '=1+1' },
            { id: 'C3', kind: 'note', text: 'Verify before manufacture.' },
            { id: 'C4', kind: 'clause', text: longText }
          ]
        },
        {
          id: 'S2',
          title: 'Notes only',
          included: true,
          clauses: [
            { id: 'C5', kind: 'note', text: 'Information only.' }
          ]
        },
        {
          id: 'S3',
          title: 'Switchboards',
          included: true,
          clauses: [
            { id: 'C6', kind: 'clause', text: 'Main switchboard shall be rated {{main.rated}}.' }
          ]
        }
      ]
    };
    const issued = issueRevision(baseDoc, { id: 'A', description: 'Issued for tender' }, new Date('2026-05-10'), sampleProject);
    // Edit one clause after issuing so "(changed since)" is shown.
    const doc: SpecDoc = {
      ...issued,
      sections: issued.sections.map((s) => (s.id === 'S3'
        ? { ...s, clauses: [...s.clauses, { id: 'C7', kind: 'clause', text: 'Busbars shall be tin-plated copper.' }] }
        : s))
    };
    const project: Project = {
      ...sampleProject,
      name: 'Tower A & B',
      info: { ...sampleProject.info, owner: 'Project Owner', consultant: 'Design Partners' }
    };

    const wb = buildComplianceWorkbook(project, doc, {
      sectionIds: ['S1', 'S2', 'S3'],
      submittalNo: 'MS-012',
      submittalTitle: 'LV switchboards'
    });
    const back = await roundTrip(wb);

    expect(back.creator).toBe('LV Design Studio');
    expect(back.worksheets.map((w) => w.name)).toEqual(['Compliance sheet', 'Summary']);
    assertGreyscaleOnly(back);

    const main = back.getWorksheet('Compliance sheet')!;
    const sum = back.getWorksheet('Summary')!;

    // Print setup & footer with '&' doubled on both sheets.
    for (const ws of [main, sum]) {
      expect(ws.pageSetup.paperSize).toBe(9);
      expect(ws.pageSetup.orientation).toBe('landscape');
      expect(ws.pageSetup.fitToWidth).toBe(1);
      expect(ws.pageSetup.fitToHeight).toBe(ws === main ? 0 : 1); // the summary is one page
      expect(ws.headerFooter.oddFooter).toContain('Tower A && B');
      expect(ws.headerFooter.oddFooter).toContain('Page &P of &N');
    }

    // Top lines & two-row table heading on Compliance sheet.
    expect(main.getCell('A1').value).toBe('SPECIFICATION COMPLIANCE SHEET');
    expect(String(main.getCell('A2').value)).toContain('Tower A & B · LV Electrical Specification · Rev A — 10 May 2026 (changed since)');
    expect(main.getCell('A3').value).toBe('Submittal: MS-012 — LV switchboards');
    // Row 4 is blank spacer; rows 5 and 6 are table headings.
    expect(main.getCell('A5').value).toBe('Specification');
    expect(main.getCell('C5').value).toBe('Contractor');
    expect(main.getCell('E5').value).toBe('Consultant');
    expect([1, 2, 3, 4, 5, 6].map((c) => main.getCell(6, c).value)).toEqual([
      'Clause', 'Requirement', 'Response', 'Offered value or reason for deviation', 'Comment', 'Decision'
    ]);
    expect(main.pageSetup.printTitlesRow).toBe('5:6');
    expect(main.views[0]).toMatchObject({ state: 'frozen', ySplit: 6 });

    // Section 1 band (row 7), rows 8..11: heading (8), clause '=1+1' (9), note (10), long clause (11).
    expect(main.getCell('A7').value).toBe('1 General');
    expect(main.getCell('A7').font?.bold).toBe(true);
    expect(main.getCell('A8').value).toBe('1.1');
    expect(main.getCell('B8').value).toBe('Scope');
    expect(main.getCell('B8').font?.bold).toBe(true);
    // Heading row answer cells locked, no validation.
    for (const c of [3, 4, 5, 6]) {
      expect(main.getCell(8, c).protection?.locked).not.toBe(false);
      expect(main.getCell(8, c).dataValidation).toBeUndefined();
    }

    // Clause row 9: "=1+1" stays a string (not a formula), unlocked answer cells, list validations.
    expect(main.getCell('A9').value).toBe('1.1.1');
    expect(main.getCell('B9').value).toBe('=1+1');
    expect(main.getCell('B9').type).not.toBe(ExcelJS.ValueType.Formula);
    expect(main.getCell('B9').protection?.locked).not.toBe(false);
    for (const c of [3, 4, 5, 6]) expect(main.getCell(9, c).protection?.locked).toBe(false);
    expect(main.getCell('C9').dataValidation).toMatchObject({
      type: 'list',
      allowBlank: true,
      showErrorMessage: true,
      errorStyle: 'stop',
      error: 'Choose Comply or Deviate.',
      formulae: [`"${RESPONSES.join(',')}"`]
    });
    expect(main.getCell('F9').dataValidation).toMatchObject({
      type: 'list',
      allowBlank: true,
      showErrorMessage: true,
      errorStyle: 'stop',
      error: 'Choose Accepted, Not accepted or Clarify.',
      formulae: [`"${DECISIONS.join(',')}"`]
    });
    expect(main.getCell('D9').dataValidation).toBeUndefined();
    expect(main.getCell('E9').dataValidation).toBeUndefined();

    // Note row 10: italic, locked answer cells, no validation.
    expect(main.getCell('B10').value).toBe('Note: Verify before manufacture.');
    expect(main.getCell('B10').font?.italic).toBe(true);
    for (const c of [3, 4, 5, 6]) {
      expect(main.getCell(10, c).protection?.locked).not.toBe(false);
      expect(main.getCell(10, c).dataValidation).toBeUndefined();
    }

    // Clause row 11: truncated text <= 32,000 ending with suffix.
    const clipped = String(main.getCell('B11').value);
    expect(clipped.length).toBeLessThanOrEqual(32_000);
    expect(clipped.endsWith('… (see the specification)')).toBe(true);

    // Section 2 band (row 12), note row (13); Section 3 band (row 14), clauses (15, 16).
    expect(main.getCell('A12').value).toBe('2 Notes only');
    expect(main.getCell('A14').value).toBe('3 Switchboards');
    expect(main.getCell('A15').value).toBe('3.1');
    expect(main.getCell('A16').value).toBe('3.2');

    // Sheet protection on both sheets: protected, no password or hash, allows selecting & formatting rows/cols.
    for (const ws of [main, sum]) {
      const sp = (ws as unknown as { sheetProtection?: Record<string, unknown> }).sheetProtection;
      expect(sp).toBeDefined();
      expect(sp?.sheet).toBe(true);
      expect(sp?.hashValue).toBeUndefined();
      expect(sp?.saltValue).toBeUndefined();
      expect(sp?.algorithmName).toBeUndefined();
      expect(sp?.password).toBeUndefined();
      expect(sp?.selectLockedCells).not.toBe(false);
      expect(sp?.selectUnlockedCells).not.toBe(false);
      expect(sp?.formatRows).toBe(true);
      expect(sp?.formatColumns).toBe(true);
    }

    // Summary sheet details, party resolution (doc.info wins over project.info; blank MEP contractor omitted).
    const detailRow = (label: string) => {
      for (let i = 1; i <= sum.rowCount; i++) if (sum.getCell(i, 1).value === label) return i;
      return -1;
    };
    expect(sum.getCell(detailRow('Project'), 2).value).toBe('Tower A & B');
    expect(sum.getCell(detailRow('Client'), 2).value).toBe('Doc Client Ltd');
    expect(sum.getCell(detailRow('Consultant'), 2).value).toBe('Design Partners');
    expect(sum.getCell(detailRow('Main contractor'), 2).value).toBe('BuildCo');
    expect(detailRow('MEP contractor')).toBe(-1);
    expect(sum.getCell(detailRow('Document no.'), 2).value).toBe('SPC-001');
    expect(sum.getCell(detailRow('Revision'), 2).value).toBe('Rev A — 10 May 2026 (changed since)');
    for (const lbl of ['Submittal no.', 'Submittal title', 'Submittal date']) {
      const r = detailRow(lbl);
      expect(r).toBeGreaterThan(0);
      expect(sum.getCell(r, 2).protection?.locked).toBe(false);
    }
    expect(sum.getCell(detailRow('Submittal date'), 2).value).toBeNull();
    expect(sum.getCell(detailRow('Project'), 2).protection?.locked).not.toBe(false);

    // Summary section table formulas point at exact section row ranges.
    const tblHead = detailRow('Section');
    expect(sum.pageSetup.printTitlesRow).toBeUndefined();
    const s1Row = tblHead + 1;
    const s2Row = tblHead + 2;
    const s3Row = tblHead + 3;
    const totRow = tblHead + 4;

    const expectFormula = (cell: ExcelJS.Cell, formula: string, result: number) => {
      expect(cell.formula).toBe(formula);
      expect(cell.result).toBe(result);
    };

    expect(sum.getCell(s1Row, 1).value).toBe('1 General');
    expect(sum.getCell(s1Row, 2).value).toBe(2);
    expectFormula(sum.getCell(s1Row, 3), 'COUNTIF(\'Compliance sheet\'!$C$8:$C$11,"Comply")', 0);
    expectFormula(sum.getCell(s1Row, 4), 'COUNTIF(\'Compliance sheet\'!$C$8:$C$11,"Deviate")', 0);
    expectFormula(sum.getCell(s1Row, 5), `B${s1Row}-C${s1Row}-D${s1Row}`, 2);
    expectFormula(sum.getCell(s1Row, 6), 'COUNTIF(\'Compliance sheet\'!$F$8:$F$11,"Accepted")', 0);
    expectFormula(sum.getCell(s1Row, 7), 'COUNTIF(\'Compliance sheet\'!$F$8:$F$11,"Not accepted")', 0);
    expectFormula(sum.getCell(s1Row, 8), 'COUNTIF(\'Compliance sheet\'!$F$8:$F$11,"Clarify")', 0);
    expectFormula(sum.getCell(s1Row, 9), `B${s1Row}-F${s1Row}-G${s1Row}-H${s1Row}`, 2);

    // Section 2 has 0 clauses -> plain zeros, no formula.
    expect(sum.getCell(s2Row, 1).value).toBe('2 Notes only');
    for (let c = 2; c <= 9; c++) expect(sum.getCell(s2Row, c).value).toBe(0);

    // Section 3 rows are 15..16.
    expect(sum.getCell(s3Row, 1).value).toBe('3 Switchboards');
    expect(sum.getCell(s3Row, 2).value).toBe(2);
    expectFormula(sum.getCell(s3Row, 3), 'COUNTIF(\'Compliance sheet\'!$C$15:$C$16,"Comply")', 0);
    expectFormula(sum.getCell(s3Row, 6), 'COUNTIF(\'Compliance sheet\'!$F$15:$F$16,"Accepted")', 0);

    // Total row SUMs across s1Row..s3Row.
    expect(sum.getCell(totRow, 1).value).toBe('Total');
    expectFormula(sum.getCell(totRow, 2), `SUM(B${s1Row}:B${s3Row})`, 4);
    expectFormula(sum.getCell(totRow, 3), `SUM(C${s1Row}:C${s3Row})`, 0);
    expectFormula(sum.getCell(totRow, 5), `SUM(E${s1Row}:E${s3Row})`, 4);
    expectFormula(sum.getCell(totRow, 9), `SUM(I${s1Row}:I${s3Row})`, 4);

    // Sign-off table: Contractor and Consultant rows, height 28, unlocked cells.
    const cSign = detailRow('Contractor');
    const kSign = detailRow('Consultant');
    expect(cSign).toBeGreaterThan(totRow);
    // Find the sign-off Consultant row (below Contractor, not the details row above).
    let signConsultant = -1;
    for (let i = cSign + 1; i <= sum.rowCount; i++) if (sum.getCell(i, 1).value === 'Consultant') { signConsultant = i; break; }
    expect(kSign).toBeLessThan(tblHead);
    expect(signConsultant).toBe(cSign + 1);
    for (const sr of [cSign, signConsultant]) {
      expect(sum.getRow(sr).height).toBe(28);
      expect(sum.getCell(sr, 2).protection?.locked).toBe(false);
      expect(sum.getCell(sr, 5).protection?.locked).toBe(false);
      expect(sum.getCell(sr, 8).protection?.locked).toBe(false);
    }
  });

  it('shows Not issued when no revision exists and omits Submittal line and Document no. when blank', async () => {
    const doc = starterSpec(sampleProject);
    const view = specView(doc, sampleProject);
    const wb = buildComplianceWorkbook(sampleProject, doc, { sectionIds: [view.blocks[0].id] });
    const back = await roundTrip(wb);
    const main = back.getWorksheet('Compliance sheet')!;
    const sum = back.getWorksheet('Summary')!;

    expect(String(main.getCell('A2').value)).toContain('Not issued');
    // Without submittal no/title, row 3 is blank and table heading starts on row 4.
    expect(main.getCell('A3').value).toBeNull();
    expect(main.getCell('A4').value).toBe('Specification');
    expect(main.pageSetup.printTitlesRow).toBe('4:5');

    let docNoRow = -1, revVal: unknown;
    for (let i = 1; i <= sum.rowCount; i++) {
      if (sum.getCell(i, 1).value === 'Document no.') docNoRow = i;
      if (sum.getCell(i, 1).value === 'Revision') revVal = sum.getCell(i, 2).value;
    }
    expect(docNoRow).toBe(-1);
    expect(revVal).toBe('Not issued');
  });
});
