import { Packer } from 'docx';
import { describe, expect, it } from 'vitest';
import { sampleProject } from '../data/sampleProject';
import type { SpecDoc } from '../model/specDoc';
import { issueRevision, withMarks } from '../model/specRevisions';
import { setStyle } from '../model/specStyle';
import { buildSpecDocx } from './specWord';

describe('specification — design parameters in Word', () => {
  it('prints a set parameter as plain text, an empty one as DATA REQUIRED, and keeps parameters off the cover', async () => {
    const doc: SpecDoc = {
      title: 'Electrical specification',
      params: [
        { id: 'P1', name: 'Maximum outdoor temperature', value: '50', unit: '°C' },
        { id: 'P2', name: 'Altitude above sea level', value: '', unit: 'm' }
      ],
      setup: { cover: { on: true }, contents: { on: false } },
      sections: [{ id: 'S1', title: 'General', included: true, clauses: [
        { id: 'C1', kind: 'clause', text: 'Suit {{param.P1}}, altitude {{param.P2}}, old {{param.P9}}.' }
      ] }]
    };
    const { default: JSZip } = await import('jszip');
    const xml = await (await JSZip.loadAsync(await Packer.toBuffer(buildSpecDocx(sampleProject, doc)))).file('word/document.xml')!.async('string');
    expect(xml).toContain('50 °C');
    expect(xml).toMatch(/<w:b\/>[\s\S]*?<w:u w:val="single"\/>[\s\S]*?DATA REQUIRED: Altitude above sea level/);
    expect(xml).toMatch(/<w:b\/>[\s\S]*?<w:u w:val="single"\/>[\s\S]*?DATA REQUIRED: design parameter/);
    expect(xml).not.toContain('Maximum outdoor temperature\t'); // not printed on cover
  });
});

describe('specification — document styles in Word', () => {
  const base: SpecDoc = {
    title: 'Electrical specification',
    setup: { cover: { on: true }, contents: { on: true, headings: true } },
    sections: [
      { id: 'S1', title: 'LV switchboards', included: true, clauses: [
        { id: 'C1', kind: 'heading', text: 'General' },
        { id: 'C2', kind: 'heading', text: 'Ratings', level: 1 },
        { id: 'C3', kind: 'clause', text: 'Main clause.' },
        { id: 'C4', kind: 'table', text: 'Boards', table: { rows: [['Board', 'Rating'], ['MDB-1', '1600 A']] } },
        { id: 'C5', kind: 'table', text: 'Wide', table: { rows: [Array.from({ length: 11 }, (_, i) => `C${i}`), Array.from({ length: 11 }, (_, i) => `V${i}`)] } }
      ] },
      { id: 'S2', title: 'Schedule', included: true, appendix: true, clauses: [{ id: 'A1', kind: 'clause', text: 'Appendix clause.' }] }
    ]
  };
  const readXml = async (d: SpecDoc) => {
    const { default: JSZip } = await import('jszip');
    const zip = await JSZip.loadAsync(await Packer.toBuffer(buildSpecDocx(sampleProject, d)));
    return {
      doc: await zip.file('word/document.xml')!.async('string'),
      styles: await zip.file('word/styles.xml')!.async('string')
    };
  };

  it('no style and style: {} give identical document.xml and styles.xml', async () => {
    const plain = await readXml(base);
    const empty = await readXml({ ...base, setup: { ...base.setup, style: {} } });
    expect(empty.doc).toBe(plain.doc);
    expect(empty.styles).toBe(plain.styles);
  });

  it('headings keep 10.5 pt when only the text size is changed', async () => {
    const { styles } = await readXml(setStyle(base, { textPt: 10 }));
    expect(styles).toMatch(/w:styleId="Heading2"[\s\S]*?<w:sz w:val="21"\/>/);
    expect(styles).toMatch(/w:styleId="Heading3"[\s\S]*?<w:sz w:val="20"\/>/);
  });

  it('applies each style setting in styles.xml and document.xml', async () => {
    const revA = issueRevision(base, { id: 'A', description: 'Issued' }, new Date('2026-10-01T08:00:00Z'));
    const revB = issueRevision({
      ...revA,
      sections: [{ ...revA.sections[0], clauses: revA.sections[0].clauses.map((c) => (c.id === 'C3' ? { ...c, text: 'Updated clause.' } : c)) }, revA.sections[1]]
    }, { id: 'B', description: 'Revised' }, new Date('2026-11-01T08:00:00Z'));
    const styled = setStyle(withMarks(revB, { list: true }), {
      font: 'Cambria', textPt: 11, line: 1.4, headPt: 12, title: 'capitals-line', noMm: 16, tableHead: 'grey'
    });
    const { doc, styles } = await readXml(styled);

    // Default font, text size (11pt -> 22 half-pt), line spacing (round(240 * 1.4 / 1.15) = 292)
    expect(styles).toContain('w:ascii="Cambria"');
    expect(styles).toMatch(/<w:docDefaults>[\s\S]*?<w:sz w:val="22"\/>/);
    expect(styles).toMatch(/<w:pPrDefault>[\s\S]*?<w:spacing w:line="292" w:lineRule="auto"\/>/);
    // Heading1: 11 + 3.5 = 14.5pt -> 29 half-pt, allCaps, bottom border size 6 space 4
    expect(styles).toMatch(/w:styleId="Heading1"[\s\S]*?<w:pBdr><w:bottom w:val="single" w:color="000000" w:sz="6" w:space="4"\/><\/w:pBdr>[\s\S]*?<w:caps\/>[\s\S]*?<w:sz w:val="29"\/>/);
    // Heading2 = 12pt (24), Heading3 = 11.5pt (23)
    expect(styles).toMatch(/w:styleId="Heading2"[\s\S]*?<w:sz w:val="24"\/>/);
    expect(styles).toMatch(/w:styleId="Heading3"[\s\S]*?<w:sz w:val="23"\/>/);
    // Number column 16 mm -> Math.round(16 * 1440 / 25.4) = 907 twips; contents keeps 850
    expect(doc).toContain('w:left="907" w:hanging="907"');
    expect(doc).toContain('w:pos="850"');
    // Numbered section title uses tab & hanging indent inside bookmark; appendix stays single heading text
    expect(doc).toMatch(/<w:bookmarkStart[^>]*w:name="spec_S1"[^>]*\/>[\s\S]*?>1\tLV switchboards<\/w:t><\/w:r><w:bookmarkEnd/);
    expect(doc).toContain('Appendix A — Schedule');
    // Contents and Changes headings: 11 + 2.5 = 13.5pt -> 27 half-pt, allCaps, bottom border
    expect(doc).toMatch(/<w:bottom w:val="single" w:color="000000" w:sz="6" w:space="4"\/>(?:(?!<\/w:p>)[\s\S])*<w:caps\/>(?:(?!<\/w:p>)[\s\S])*<w:sz w:val="27"\/>(?:(?!<\/w:p>)[\s\S])*Contents/);
    expect(doc).toMatch(/<w:bottom w:val="single" w:color="000000" w:sz="6" w:space="4"\/>(?:(?!<\/w:p>)[\s\S])*<w:caps\/>(?:(?!<\/w:p>)[\s\S])*<w:sz w:val="27"\/>(?:(?!<\/w:p>)[\s\S])*Changes in revision B/);
    // Contents lines: 11pt (22) and 10pt (20); captions and normal tables 9.5pt (19); wide table keeps 13
    expect(doc).toMatch(/<w:sz w:val="20"\/>(?:(?!<\/w:r>)[\s\S])*1\.1/);
    expect(doc).toMatch(/<w:sz w:val="19"\/>(?:(?!<\/w:r>)[\s\S])*MDB-1/);
    expect(doc).toMatch(/<w:sz w:val="13"\/>(?:(?!<\/w:r>)[\s\S])*V0/);
    // Grey shading on heading cells of cover revision table, change list and clause tables
    expect(doc).toMatch(/<w:shd [^>]*w:fill="D9D9D9"[^>]*\/>(?:(?!<\/w:tc>)[\s\S])*Rev/);
    expect(doc).toMatch(/<w:shd [^>]*w:fill="D9D9D9"[^>]*\/>(?:(?!<\/w:tc>)[\s\S])*Clause/);
    expect(doc).toMatch(/<w:shd [^>]*w:fill="D9D9D9"[^>]*\/>(?:(?!<\/w:tc>)[\s\S])*Board/);
  });
});

describe('specification — rich tables and landscape sections in Word', () => {
  const readXml = async (d: SpecDoc) => {
    const { default: JSZip } = await import('jszip');
    const zip = await JSZip.loadAsync(await Packer.toBuffer(buildSpecDocx(sampleProject, d)));
    return await zip.file('word/document.xml')!.async('string');
  };

  it('writes gridSpan, vMerge, vertical alignment, fixed tblGrid summing to table width, alignment, bold, and note row only when used', async () => {
    const plain: SpecDoc = {
      title: 'Plain', setup: { cover: { on: false }, contents: { on: false } },
      sections: [{ id: 'S1', title: 'General', included: true, clauses: [
        { id: 'T1', kind: 'table', text: 'Simple', table: { rows: [['A', 'B'], ['1', '2']] } }
      ] }]
    };
    const plainXml = await readXml(plain);
    expect(plainXml).not.toContain('w:tblLayout');
    expect(plainXml).not.toContain('w:gridSpan');
    expect(plainXml).not.toContain('w:vMerge');
    expect(plainXml).not.toContain('w:vAlign');

    const rich: SpecDoc = {
      title: 'Rich', setup: { cover: { on: false }, contents: { on: false } },
      sections: [{ id: 'S1', title: 'General', included: true, clauses: [
        {
          id: 'T1', kind: 'table', text: 'Detailed',
          table: {
            rows: [['H1', 'H2', 'H3'], ['Merged', '', 'Right'], ['', '', 'Plain']],
            widths: [25, 25, 50],
            merges: [[1, 0, 2, 2]],
            cells: { '0,0': { align: 'left' }, '1,0': { align: 'center', b: true }, '1,2': { align: 'right' } },
            note: 'Note across all columns.'
          }
        }
      ] }]
    };
    const xml = await readXml(rich);
    expect(xml).toContain('<w:tblLayout w:type="fixed"/>');
    expect(xml).toContain('<w:gridSpan w:val="2"/>');
    expect(xml).toContain('<w:gridSpan w:val="3"/>'); // note row
    expect(xml).toContain('<w:vMerge w:val="restart"/>');
    expect(xml).toContain('<w:vMerge w:val="continue"/>');
    expect(xml).toContain('<w:vAlign w:val="center"/>');
    expect(xml).toContain('<w:jc w:val="center"/>');
    expect(xml).toContain('<w:jc w:val="right"/>');
    expect(xml).toContain('Note across all columns.');

    // Verify tblGrid columns sum exactly to tblW
    const tblW = Number(xml.match(/<w:tblW[^>]*w:w="(\d+)"[^>]*\/>/)![1]);
    const gridCols = [...xml.matchAll(/<w:gridCol w:w="(\d+)"\/>/g)].map((m) => Number(m[1]));
    expect(gridCols.length).toBe(3);
    expect(gridCols.reduce((a, b) => a + b, 0)).toBe(tblW);
  });

  it('creates portrait/landscape Word sections, keeps headers only on the first section, puts leading section title in landscape without pageBreakBefore, and sizes table to landscape width', async () => {
    const d: SpecDoc = {
      title: 'Mixed', setup: { paper: 'A4', cover: { on: true }, contents: { on: false } },
      sections: [
        { id: 'S1', title: 'Portrait', included: true, clauses: [{ id: 'C1', kind: 'clause', text: 'Intro.' }] },
        { id: 'S2', title: 'Wide section', included: true, clauses: [
          { id: 'T1', kind: 'table', text: 'Wide table', breakBefore: true, landscape: true, table: { rows: [['A', 'B'], ['1', '2']], widths: [40, 60] } },
          { id: 'C2', kind: 'clause', text: 'After landscape.', breakBefore: true }
        ] }
      ]
    };
    const xml = await readXml(d);
    const sectPrs = [...xml.matchAll(/<w:sectPr>[\s\S]*?<\/w:sectPr>/g)].map((m) => m[0]);
    expect(sectPrs.length).toBe(3); // portrait -> landscape -> portrait

    // First section keeps titlePg and headerReference; later sections have nextPage and NO headerReference or titlePg
    expect(sectPrs[0]).toContain('<w:titlePg/>');
    expect(sectPrs[0]).toContain('w:headerReference');
    expect(sectPrs[1]).toContain('w:orient="landscape"');
    expect(sectPrs[1]).toContain('<w:type w:val="nextPage"/>');
    expect(sectPrs[1]).not.toContain('w:headerReference');
    expect(sectPrs[1]).not.toContain('w:footerReference');
    expect(sectPrs[1]).not.toContain('<w:titlePg/>');
    expect(sectPrs[2]).not.toContain('w:orient="landscape"');
    expect(sectPrs[2]).toContain('<w:type w:val="nextPage"/>');
    expect(sectPrs[2]).not.toContain('w:headerReference');

    // Section 2 heading is inside the landscape part (after the paragraph holding section 0's sectPr) and has NO pageBreakBefore
    const firstSectEnd = xml.indexOf('</w:p>', xml.indexOf('</w:sectPr>'));
    const secondSectStart = xml.indexOf('<w:sectPr>', firstSectEnd);
    const lsBody = xml.slice(firstSectEnd, secondSectStart);
    expect(lsBody).toContain('2 Wide section');
    expect(lsBody).toContain('Table 1');
    expect(lsBody).not.toContain('<w:pageBreakBefore/>');

    // Table width matches landscape text width minus indent: round((297 - 18 - 16) * 1440 / 25.4) - 850 = 14910 - 850 = 14060
    const expectedTblW = Math.round((297 - 18 - 16) * (1440 / 25.4)) - 850;
    expect(lsBody).toMatch(new RegExp(`<w:tblW[^>]*w:w="${expectedTblW}"[^>]*\\/>`));

    // First clause in third (portrait) part omits pageBreakBefore because nextPage already breaks
    const thirdBody = xml.slice(xml.indexOf('</w:p>', xml.indexOf('</w:sectPr>', secondSectStart)));
    expect(thirdBody).toContain('After landscape.');
    expect(thirdBody).not.toContain('<w:pageBreakBefore/>');
  });

  it('keeps every column when each row has merged cells, and a page break asked for between two landscape tables', async () => {
    const d: SpecDoc = { title: 'T', setup: { contents: { on: false } }, sections: [{ id: 'S1', title: 'Tables', included: true, clauses: [
      { id: 'T1', kind: 'table', text: 'One', landscape: true, table: { rows: [['A', '', 'B'], ['1', '2', '']], merges: [[0, 0, 1, 2], [1, 1, 1, 2]] } },
      { id: 'T2', kind: 'table', text: 'Two', landscape: true, breakBefore: true, table: { rows: [['A', 'B'], ['1', '2']] } }
    ] }] };
    const xml = await readXml(d);
    expect((/<w:tblGrid>([\s\S]*?)<\/w:tblGrid>/.exec(xml)![1].match(/<w:gridCol/g) ?? []).length).toBe(3);
    expect(xml.slice(xml.indexOf('One'))).toMatch(/<w:pageBreakBefore\/>[\s\S]*Two/);
  });
});
