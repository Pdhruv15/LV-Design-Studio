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
