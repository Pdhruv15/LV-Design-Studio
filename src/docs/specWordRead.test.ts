// @vitest-environment jsdom
import { Packer } from 'docx';
import { describe, expect, it } from 'vitest';
import { sampleProject } from '../data/sampleProject';
import { specView, type SpecDoc } from '../model/specDoc';
import { starterSpec } from '../model/specStarter';
import { buildSpecDocx } from './specWord';
import { readSpecDocx, specFromWordXml, wordReadText, FRONT } from './specWordRead';

const NS = 'xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main" xmlns:wp="http://schemas.openxmlformats.org/drawingml/2006/wordprocessingDrawing"';
const p = (text: string, pPr = '') => `<w:p>${pPr ? `<w:pPr>${pPr}</w:pPr>` : ''}<w:r><w:t xml:space="preserve">${text}</w:t></w:r></w:p>`;
const styled = (id: string, text: string) => p(text, `<w:pStyle w:val="${id}"/>`);
const body = (inner: string) => `<?xml version="1.0"?><w:document ${NS}><w:body>${inner}<w:sectPr/></w:body></w:document>`;
const STYLES = `<?xml version="1.0"?><w:styles ${NS}>
  <w:style w:type="paragraph" w:styleId="Titre"><w:name w:val="Title"/></w:style>
  <w:style w:type="paragraph" w:styleId="H1"><w:name w:val="heading 1"/></w:style>
  <w:style w:type="paragraph" w:styleId="H2"><w:name w:val="heading 2"/></w:style>
  <w:style w:type="paragraph" w:styleId="H3"><w:name w:val="Heading 3"/></w:style>
  <w:style w:type="paragraph" w:styleId="SpecHead"><w:name w:val="Spec head"/><w:basedOn w:val="H2"/></w:style>
  <w:style w:type="paragraph" w:styleId="Outlined"><w:name w:val="Clause title"/><w:pPr><w:outlineLvl w:val="1"/></w:pPr></w:style>
  <w:style w:type="paragraph" w:styleId="TOC1"><w:name w:val="toc 1"/></w:style>
</w:styles>`;
const shape = (d: SpecDoc) => d.sections.map((s) => [s.title, ...s.clauses.map((c) => `${c.kind[0]}${c.level ?? 0}:${c.kind === 'table' ? JSON.stringify(c.table!.rows) : c.text}`)]);

describe('reading a Word document — with heading styles', () => {
  const { doc, report } = specFromWordXml(body([
    styled('Titre', 'Electrical specification'),
    p('Project: Tower A'),
    styled('TOC1', '1 General 3'),
    p('Contents'),
    `<w:p><w:r><w:t>2 Boards</w:t></w:r><w:r><w:instrText> PAGEREF _Toc1 \\h </w:instrText></w:r><w:r><w:t>5</w:t></w:r></w:p>`,
    styled('H1', '1. GENERAL'),
    styled('H2', '1.1 Scope'),
    p('1.1.1 The works include:'),
    p('low voltage switchboards;', '<w:numPr><w:ilvl w:val="0"/><w:numId w:val="3"/></w:numPr>'),
    p('main board;', '<w:numPr><w:ilvl w:val="1"/><w:numId w:val="3"/></w:numPr>'),
    p('Note: see the schedule.'),
    styled('SpecHead', 'Submissions'),
    `<w:p><w:r><w:t>Drawings </w:t></w:r><w:r><w:tab/><w:t>and</w:t><w:br/><w:t>samples.</w:t></w:r><w:del><w:r><w:delText>removed</w:delText></w:r></w:del><w:r><w:drawing><wp:inline/></w:drawing></w:r></w:p>`,
    styled('H3', 'Samples'),
    styled('Outlined', 'Tests'),
    p(''),
    styled('H1', 'BOARDS'),
    `<w:tbl><w:tr><w:tc><w:p><w:r><w:t>Board</w:t></w:r></w:p></w:tc><w:tc><w:p><w:r><w:t>Rating</w:t></w:r></w:p></w:tc></w:tr><w:tr><w:tc><w:p><w:r><w:t>MDB-1</w:t></w:r></w:p><w:p><w:r><w:t>main</w:t></w:r></w:p></w:tc></w:tr></w:tbl>`,
    `<w:tbl><w:tr><w:tc><w:p/></w:tc></w:tr></w:tbl>`
  ].join('')), STYLES);

  it('makes sections of Heading 1, clause headings of the rest, items of list levels, tables of tables', () => {
    expect(doc.title).toBe('Electrical specification');
    expect(shape(doc)).toEqual([
      [FRONT, 'c0:Project: Tower A'],
      ['GENERAL', 'h0:Scope', 'c0:The works include:', 'c1:low voltage switchboards;', 'c2:main board;', 'n0:Note: see the schedule.', 'h0:Submissions', 'c0:Drawings and samples.', 'h1:Samples', 'h0:Tests'],
      ['BOARDS', 't0:[["Board","Rating"],["MDB-1 main",""]]']
    ]);
  });

  it('skips the document\'s own contents page, drops typed numbers, and reports what was read and what was not', () => {
    expect(JSON.stringify(doc)).not.toContain('PAGEREF');
    expect(report).toMatchObject({ sections: 3, lines: 10, tables: 1, pictures: 1 });
    expect(wordReadText(report)).toBe('3 sections, 10 lines, 1 table; 1 picture not brought in — add it with Add picture');
    expect(specView(doc, sampleProject).blocks[1].lines.map((l) => l.no)).toEqual(['2.1', '2.1.1', 'a)', 'i)', '', '2.2', '2.2.1', '2.2.2', '2.3']);
  });
});

describe('reading a Word document — typed numbers only, no styles', () => {
  const { doc } = specFromWordXml(body([
    p('1.0 GENERAL'), p('1.1 Scope of works'), p('1.1.1 The contractor shall supply all materials.'), p('(a) switchboards;'), p('(b) cables:'), p('(i) power cables;'), p('(ii) control cables.'),
    p('1.1.2 All work shall be completed to the satisfaction of the engineer.'), p('h) eighth item;'), p('i) ninth item;'),
    p('SECTION 2 CABLES'), p('2.1 General'), p('2.1.1 Cables shall be copper.'), p('• armoured where buried.'), p('2.2 A line that reads as a sentence, so it is a clause.')
  ].join('')));

  it('reads the depth from the numbers: a section, a heading, clauses, lettered and numbered items', () => {
    expect(shape(doc)).toEqual([
      ['GENERAL', 'h0:Scope of works', 'c0:The contractor shall supply all materials.', 'c1:switchboards;', 'c1:cables:', 'c2:power cables;', 'c2:control cables.',
        'c0:All work shall be completed to the satisfaction of the engineer.', 'c1:eighth item;', 'c1:ninth item;'],
      ['CABLES', 'h0:General', 'c0:Cables shall be copper.', 'c1:armoured where buried.', 'c0:A line that reads as a sentence, so it is a clause.']
    ]);
  });
});

describe('reading a Word document — files', () => {
  it('reads back the app\'s own Word export: the same sections with the same lines, the contents page skipped', async () => {
    const start = starterSpec();
    const { doc } = await readSpecDocx(await Packer.toBuffer(buildSpecDocx(sampleProject, start)));
    const read = doc.sections.filter((s) => s.title !== FRONT), given = specView(start, sampleProject).blocks;
    expect(read.map((s) => s.title)).toEqual(given.map((b) => b.title));
    expect(read.map((s) => s.clauses.map((c) => c.kind))).toEqual(given.map((b) => b.lines.map((l) => l.kind)));
    expect(JSON.stringify(read)).not.toContain('Contents');
  });

  it('refuses a file that is not a Word document, in plain words', async () => {
    await expect(readSpecDocx(new TextEncoder().encode('hello'))).rejects.toThrow('not a Word document (.docx). An older .doc file must first be saved as .docx');
    const JSZip = (await import('jszip')).default;
    const zip = new JSZip(); zip.file('other.txt', 'x');
    await expect(readSpecDocx(await zip.generateAsync({ type: 'uint8array' }))).rejects.toThrow('not a Word document (.docx).');
    expect(() => specFromWordXml(body(p('')))).toThrow('No text was found');
  });
});

describe('reading a Word document — edge cases', () => {
  it('leaves out tracked moveFrom text and keeps moveTo text, inline and at body level', () => {
    const { doc } = specFromWordXml(body([
      styled('H1', '1. GENERAL'),
      `<w:moveFrom><w:p><w:r><w:t>Old moved paragraph.</w:t></w:r></w:p></w:moveFrom>`,
      `<w:p><w:r><w:t>Keep </w:t></w:r><w:moveFrom><w:r><w:t>old </w:t></w:r></w:moveFrom><w:moveTo><w:r><w:t>moved</w:t></w:r></w:moveTo><w:r><w:t> text.</w:t></w:r></w:p>`,
      `<w:moveTo><w:p><w:r><w:t>New moved paragraph.</w:t></w:r></w:p></w:moveTo>`,
    ].join('')), STYLES);
    expect(shape(doc)).toEqual([
      ['GENERAL', 'c0:Keep moved text.', 'c0:New moved paragraph.']
    ]);
  });

  it('maps common electrical Symbol font characters to Unicode and ignores other fonts or codes', () => {
    const sym = (char: string, font = 'Symbol') => `<w:r><w:sym w:font="${font}" w:char="${char}"/></w:r>`;
    const { doc } = specFromWordXml(body([
      styled('H1', '1. SYMBOLS'),
      `<w:p><w:r><w:t>10 </w:t></w:r>${sym('F057')}<w:r><w:t> / </w:t></w:r>${sym('0057')}<w:r><w:t> and 5 </w:t></w:r>${sym('F06D')}<w:r><w:t>F</w:t></w:r></w:p>`,
      `<w:p><w:r><w:t>25</w:t></w:r>${sym('F0B0')}<w:r><w:t>C </w:t></w:r>${sym('F0B1')}<w:r><w:t>5 </w:t></w:r>${sym('F0A3')}<w:r><w:t> </w:t></w:r>${sym('F0B3')}<w:r><w:t> </w:t></w:r>${sym('F0B4')}<w:r><w:t> </w:t></w:r>${sym('F0AE')}<w:r><w:t> </w:t></w:r>${sym('F0D6')}<w:r><w:t> </w:t></w:r>${sym('F044')}<w:r><w:t> </w:t></w:r>${sym('F066')}</w:p>`,
      `<w:p><w:r><w:t>Ignore </w:t></w:r>${sym('F057', 'Wingdings')}${sym('F0FF')}<w:r><w:t>other</w:t></w:r></w:p>`,
    ].join('')), STYLES);
    expect(shape(doc)).toEqual([
      ['SYMBOLS', 'c0:10 Ω / Ω and 5 μF', 'c0:25°C ±5 ≤ ≥ × → √ Δ φ', 'c0:Ignore other']
    ]);
  });

  it('aligns horizontally merged table cells with gridSpan, keeps vMerge continuations empty, and caps width', () => {
    const { doc } = specFromWordXml(body([
      styled('H1', '1. SCHEDULE'),
      `<w:tbl>` +
        `<w:tr><w:tc><w:tcPr><w:gridSpan w:val="2"/></w:tcPr><w:p><w:r><w:t>Supply</w:t></w:r></w:p></w:tc><w:tc><w:p><w:r><w:t>Notes</w:t></w:r></w:p></w:tc></w:tr>` +
        `<w:tr><w:tc><w:tcPr><w:vMerge w:val="restart"/></w:tcPr><w:p><w:r><w:t>MDB-1</w:t></w:r></w:p></w:tc><w:tc><w:p><w:r><w:t>400 V</w:t></w:r></w:p></w:tc><w:tc><w:p><w:r><w:t>Main</w:t></w:r></w:p></w:tc></w:tr>` +
        `<w:tr><w:tc><w:tcPr><w:vMerge/></w:tcPr><w:p/></w:tc><w:tc><w:p><w:r><w:t>230 V</w:t></w:r></w:p></w:tc><w:tc><w:p><w:r><w:t>Aux</w:t></w:r></w:p></w:tc></w:tr>` +
      `</w:tbl>`,
    ].join('')), STYLES);
    expect(shape(doc)).toEqual([
      ['SCHEDULE', 't0:[["Supply","","Notes"],["MDB-1","400 V","Main"],["","230 V","Aux"]]']
    ]);
    const wide = specFromWordXml(body(
      `<w:tbl><w:tr><w:tc><w:tcPr><w:gridSpan w:val="50"/></w:tcPr><w:p><w:r><w:t>Wide</w:t></w:r></w:p></w:tc></w:tr></w:tbl>`
    ));
    expect(wide.doc.sections[0].clauses[0].table!.rows[0].length).toBe(30);
  });

  it('keeps lines starting with a numeric value and unit as clauses rather than headings', () => {
    const { doc } = specFromWordXml(body([
      p('1.0 GENERAL'),
      p('400 V supply'),
      p('2.5 mm² cables'),
      p('11 kV ring main unit'),
      p('100 A main switch'),
      p('50 Hz frequency'),
      p('25 °C ambient'),
      p('10 Ω earthing'),
      p('30 ms trip'),
      p('2.5mm2 flex'),
      p('100% load'),
      p('1.1 Scope'),
    ].join('')));
    expect(shape(doc)).toEqual([
      ['GENERAL', 'c0:400 V supply', 'c0:2.5 mm² cables', 'c0:11 kV ring main unit', 'c0:100 A main switch',
        'c0:50 Hz frequency', 'c0:25 °C ambient', 'c0:10 Ω earthing', 'c0:30 ms trip', 'c0:2.5mm2 flex', 'c0:100% load', 'h0:Scope']
    ]);
  });

  it('keeps a current rating in a sentence, and reads a small number before the word "A" as a clause number', () => {
    const { doc } = specFromWordXml(body([
      p('1.0 GENERAL'),
      p('16 A breakers shall be used.'),
      p('2 A contractor shall provide the test certificates.'),
    ].join('')));
    expect(shape(doc)).toEqual([
      ['GENERAL', 'c0:16 A breakers shall be used.', 'c0:A contractor shall provide the test certificates.']
    ]);
  });

  it('joins a nested table into its outer cell without counting or reading inner paragraphs twice', () => {
    const { doc, report } = specFromWordXml(body([
      styled('H1', '1. BOARDS'),
      `<w:tbl><w:tr>` +
        `<w:tc><w:p><w:r><w:t>Outer</w:t></w:r></w:p><w:tbl><w:tr><w:tc><w:p><w:r><w:t>Inner 1</w:t></w:r></w:p></w:tc><w:tc><w:p><w:r><w:t>Inner 2</w:t></w:r></w:p></w:tc></w:tr></w:tbl></w:tc>` +
        `<w:tc><w:p><w:r><w:t>Right</w:t></w:r></w:p></w:tc>` +
      `</w:tr></w:tbl>`,
    ].join('')), STYLES);
    expect(shape(doc)).toEqual([
      ['BOARDS', 't0:[["Outer Inner 1 Inner 2","Right"]]']
    ]);
    expect(report).toMatchObject({ sections: 1, lines: 0, tables: 1, pictures: 0 });
  });

  it('reads 2,000 plain paragraphs into 2,000 lines', () => {
    const { doc, report } = specFromWordXml(body(
      Array.from({ length: 2000 }, (_, i) => p(`Clause line ${i + 1}.`)).join('')
    ));
    expect(report.lines).toBe(2000);
    expect(doc.sections).toHaveLength(1);
    expect(doc.sections[0].clauses).toHaveLength(2000);
  });
});

describe('reading a Word document — formatting, alignment and bullets', () => {
  const run = (text: string, rPr = '') => `<w:r>${rPr ? `<w:rPr>${rPr}</w:rPr>` : ''}<w:t xml:space="preserve">${text}</w:t></w:r>`;
  const para = (runs: string, pPr = '') => `<w:p>${pPr ? `<w:pPr>${pPr}</w:pPr>` : ''}${runs}</w:p>`;
  const FMT_STYLES = `<?xml version="1.0"?><w:styles ${NS}>
    <w:docDefaults><w:rPrDefault><w:rPr><w:u w:val="single"/></w:rPr></w:rPrDefault></w:docDefaults>
    <w:style w:type="paragraph" w:styleId="Normal" w:default="1"><w:name w:val="Normal"/><w:rPr><w:u w:val="none"/></w:rPr></w:style>
    <w:style w:type="paragraph" w:styleId="H1"><w:name w:val="Heading 1"/><w:rPr><w:b/></w:rPr></w:style>
    <w:style w:type="paragraph" w:styleId="H2"><w:name w:val="Heading 2"/><w:rPr><w:b/></w:rPr></w:style>
    <w:style w:type="paragraph" w:styleId="BaseItalic"><w:name w:val="Base Italic"/><w:rPr><w:i/></w:rPr></w:style>
    <w:style w:type="paragraph" w:styleId="SubItalic"><w:name w:val="Sub Italic"/><w:basedOn w:val="BaseItalic"/><w:pPr><w:jc w:val="both"/></w:pPr></w:style>
    <w:style w:type="paragraph" w:styleId="BulletPara"><w:name w:val="Bullet Para"/><w:pPr><w:numPr><w:ilvl w:val="0"/><w:numId w:val="10"/></w:numPr></w:pPr></w:style>
    <w:style w:type="character" w:styleId="Emph"><w:name w:val="Emphasis"/><w:rPr><w:i/></w:rPr></w:style>
    <w:style w:type="character" w:styleId="StrongEmph"><w:name w:val="Strong Emphasis"/><w:basedOn w:val="Emph"/><w:rPr><w:b/></w:rPr></w:style>
  </w:styles>`;

  const NUMBERING = `<?xml version="1.0"?><w:numbering ${NS}>
    <w:abstractNum w:abstractNumId="0">
      <w:lvl w:ilvl="0"><w:numFmt w:val="bullet"/></w:lvl>
      <w:lvl w:ilvl="1"><w:numFmt w:val="bullet"/></w:lvl>
      <w:lvl w:ilvl="2"><w:numFmt w:val="bullet"/></w:lvl>
    </w:abstractNum>
    <w:abstractNum w:abstractNumId="1">
      <w:lvl w:ilvl="0"><w:numFmt w:val="decimal"/></w:lvl>
      <w:lvl w:ilvl="1"><w:numFmt w:val="lowerLetter"/></w:lvl>
    </w:abstractNum>
    <w:num w:numId="10"><w:abstractNumId w:val="0"/></w:num>
    <w:num w:numId="11"><w:abstractNumId w:val="1"/></w:num>
    <w:num w:numId="12">
      <w:abstractNumId w:val="1"/>
      <w:lvlOverride w:ilvl="0"><w:lvl w:ilvl="0"><w:numFmt w:val="bullet"/></w:lvl></w:lvlOverride>
    </w:num>
    <w:num w:numId="13">
      <w:abstractNumId w:val="0"/>
      <w:lvlOverride w:ilvl="0"><w:lvl w:ilvl="0"><w:numFmt w:val="decimal"/></w:lvl></w:lvlOverride>
    </w:num>
  </w:numbering>`;

  it('tracks bold, italic and underline with offsets in the final text after dropped numbers and joined spaces', () => {
    const { doc } = specFromWordXml(body([
      styled('H1', '1. GENERAL'),
      // Leading spaces, typed clause number, multiple spaces & tabs, bold/italic/underline runs
      para(
        run('  1.1.1   ') + run('All   ') + run('copper', '<w:b/>') + '<w:r><w:tab/><w:t>and</w:t></w:r>' + run('   ')
        + run('armoured', '<w:i w:val="true"/><w:u w:val="single"/>') + run(' cables.  ')
      ),
      // Lettered item with dropped prefix and underline turned off
      para(run('a) ') + run('first ', '<w:u w:val="double"/>') + run('plain', '<w:u w:val="none"/>')),
      // {{field}} keeps its text and widens partial marks via cleanMarks
      para(run('Rated ') + run('{{main.', '<w:b/>') + run('rated}} A.')),
      // Table cells stay plain even with bold runs
      `<w:tbl><w:tr><w:tc>${para(run('Header', '<w:b/><w:i/>'))}</w:tc></w:tr></w:tbl>`,
    ].join('')), FMT_STYLES);

    const clauses = doc.sections[0].clauses;
    expect(clauses[0].text).toBe('All copper and armoured cables.');
    expect(clauses[0].marks).toEqual([
      { start: 4, end: 10, b: true },
      { start: 15, end: 23, i: true, u: true },
    ]);
    expect(clauses[1].text).toBe('first plain');
    expect(clauses[1].level).toBe(1);
    expect(clauses[1].marks).toEqual([{ start: 0, end: 6, u: true }]);
    expect(clauses[2].text).toBe('Rated {{main.rated}} A.');
    expect(clauses[2].marks).toEqual([{ start: 6, end: 20, b: true }]);
    expect(clauses[3]).toMatchObject({ kind: 'table', table: { rows: [['Header']] } });
    expect(clauses[3].marks).toBeUndefined();
  });

  it('resolves run rPr > character style > paragraph style (basedOn) > doc defaults, handles off values and whole-text inherited rules', () => {
    const docDefaultBold = `<?xml version="1.0"?><w:styles ${NS}>
      <w:docDefaults><w:rPrDefault><w:rPr><w:b/></w:rPr></w:rPrDefault></w:docDefaults>
      <w:style w:type="paragraph" w:styleId="H1"><w:name w:val="Heading 1"/></w:style>
    </w:styles>`;

    // Whole text bold only from docDefaults -> no mark; turning bold off on one word keeps bold on the rest
    const d1 = specFromWordXml(body([
      styled('H1', '1. DEFAULTS'),
      para(run('Whole paragraph inherits default bold.')),
      para(run('Bold ') + run('normal', '<w:b w:val="0"/>') + run(' bold.')),
    ].join('')), docDefaultBold).doc.sections[0].clauses;
    expect(d1[0].marks).toBeUndefined();
    expect(d1[1].marks).toEqual([{ start: 0, end: 5, b: true }, { start: 11, end: 17, b: true }]);

    // Paragraph style chain (SubItalic -> BaseItalic), character style chain (StrongEmph -> Emph), run override, justify
    const d2 = specFromWordXml(body([
      styled('H1', '1. STYLES'),
      // Whole text italic only from paragraph style -> italic dropped; bold on a run stays; jc=both from style -> justify
      para(run('All ') + run('copper', '<w:b/>') + run(' cables.'), '<w:pStyle w:val="SubItalic"/>'),
      // Turning italic off on one run keeps inherited italic on the rest and combines bold+italic on the bold run
      para(run('All ') + run('copper', '<w:b/>') + run(' plain', '<w:i w:val="false"/>') + run(' end.'), '<w:pStyle w:val="SubItalic"/>'),
      // Character style StrongEmph (basedOn Emph) sets b+i; run overrides b=off
      para(run('Use ') + run('strong', '<w:rStyle w:val="StrongEmph"/>') + run(' and ') + run('only italic', '<w:rStyle w:val="StrongEmph"/><w:b w:val="off"/>') + run('.')),
      // Whole text bold set on the run itself counts; jc=distribute -> justify
      para(run('Important clause.', '<w:b w:val="1"/>'), '<w:jc w:val="distribute"/>'),
      // Heading takes no bold (even on run) and no justify, but keeps italic/underline on runs
      para(run('1.1 ') + run('Scope', '<w:b/><w:i/><w:u w:val="single"/>'), '<w:pStyle w:val="H2"/><w:jc w:val="both"/>'),
      // Note takes no italic (even on run), keeps bold and justify
      para(run('Note: ', '<w:i/>') + run('check', '<w:b/><w:i/>') + run(' rating.', '<w:i/>'), '<w:jc w:val="both"/>'),
    ].join('')), FMT_STYLES).doc.sections[0].clauses;

    expect(d2[0]).toMatchObject({ text: 'All copper cables.', align: 'justify', marks: [{ start: 4, end: 10, b: true }] });
    expect(d2[1]).toMatchObject({
      text: 'All copper plain end.',
      align: 'justify',
      marks: [{ start: 0, end: 4, i: true }, { start: 4, end: 10, b: true, i: true }, { start: 16, end: 21, i: true }],
    });
    expect(d2[2].marks).toEqual([
      { start: 4, end: 10, b: true, i: true },
      { start: 15, end: 26, i: true },
    ]);
    expect(d2[3]).toMatchObject({ text: 'Important clause.', align: 'justify', marks: [{ start: 0, end: 17, b: true }] });
    expect(d2[4]).toMatchObject({ kind: 'heading', text: 'Scope', marks: [{ start: 0, end: 5, i: true, u: true }] });
    expect(d2[4].align).toBeUndefined();
    expect(d2[5]).toMatchObject({ kind: 'note', text: 'Note: check rating.', align: 'justify', marks: [{ start: 6, end: 11, b: true }] });
  });

  it('reads bullets from numbering.xml (including overrides, styles and numId 0) without disturbing clause or letter sequences', () => {
    const { doc } = specFromWordXml(body([
      styled('H1', '1. LISTS'),
      styled('H2', '1.1 Scope'),
      // Bullet directly under a heading from numbering.xml at ilvl 0, 1, 2 (clamped to 2)
      para(run('top bullet'), '<w:numPr><w:ilvl w:val="0"/><w:numId w:val="10"/></w:numPr>'),
      para(run('nested bullet'), '<w:numPr><w:ilvl w:val="1"/><w:numId w:val="10"/></w:numPr>'),
      para(run('deep bullet'), '<w:numPr><w:ilvl w:val="2"/><w:numId w:val="10"/></w:numPr>'),
      // Because bullets do not count as a clause number, a decimal list at ilvl 0 right after still stays level 0
      para(run('First numbered clause.'), '<w:numPr><w:ilvl w:val="0"/><w:numId w:val="11"/></w:numPr>'),
      // Override: numId 12 overrides abstract decimal -> bullet
      para(run('override bullet'), '<w:numPr><w:ilvl w:val="0"/><w:numId w:val="12"/></w:numPr>'),
      // Override: numId 13 overrides abstract bullet -> decimal (not a bullet; under clause -> level 1)
      para(run('override numbered'), '<w:numPr><w:ilvl w:val="0"/><w:numId w:val="13"/></w:numPr>'),
      // Numbering inherited from paragraph style BulletPara
      para(run('styled bullet'), '<w:pStyle w:val="BulletPara"/>'),
      // numId 0 cancels list inherited from paragraph style
      para(run('not a list.'), '<w:pStyle w:val="BulletPara"/><w:numPr><w:numId w:val="0"/></w:numPr>'),
      // Bullet between h) and i) does not break the letter sequence
      para(run('h) eighth item;')),
      para(run('bullet between letters'), '<w:numPr><w:ilvl w:val="0"/><w:numId w:val="10"/></w:numPr>'),
      para(run('i) ninth item;')),
      // Typed bullet
      para(run('• typed bullet')),
    ].join('')), FMT_STYLES, NUMBERING);

    const cs = doc.sections[0].clauses;
    expect(cs.map((c) => [c.kind, c.level ?? 0, !!c.bullet, c.text])).toEqual([
      ['heading', 0, false, 'Scope'],
      ['clause', 1, true, 'top bullet'],
      ['clause', 2, true, 'nested bullet'],
      ['clause', 2, true, 'deep bullet'],
      ['clause', 0, false, 'First numbered clause.'],
      ['clause', 1, true, 'override bullet'],
      ['clause', 1, false, 'override numbered'],
      ['clause', 1, true, 'styled bullet'],
      ['clause', 0, false, 'not a list.'],
      ['clause', 1, false, 'eighth item;'],
      ['clause', 1, true, 'bullet between letters'],
      ['clause', 1, false, 'ninth item;'],
      ['clause', 1, true, 'typed bullet'],
    ]);
  });

  it('leaves lines numbered by their paragraph style as clauses, not items under the first', () => {
    const styles = FMT_STYLES.replace('</w:styles>', '<w:style w:type="paragraph" w:styleId="NumPara"><w:name w:val="List Number"/><w:pPr><w:numPr><w:numId w:val="11"/></w:numPr></w:pPr></w:style></w:styles>');
    const { doc } = specFromWordXml(body([styled('H1', 'General'), styled('NumPara', 'First.'), styled('NumPara', 'Second.'), styled('NumPara', 'Third.')].join('')), styles, NUMBERING);
    expect(doc.sections[0].clauses.map((c) => [c.level ?? 0, !!c.bullet])).toEqual([[0, false], [0, false], [0, false]]);
  });

  it('round-trips a specification written by specWord with marks, justify and bullets at both levels', async () => {
    const orig: SpecDoc = {
      title: 'Round trip test',
      setup: { cover: { on: false }, contents: { on: false } },
      sections: [{
        id: 'S1', title: 'Cables', included: true,
        clauses: [
          { id: 'C1', kind: 'heading', text: 'General requirements', marks: [{ start: 8, end: 20, i: true, u: true }] },
          {
            id: 'C2', kind: 'clause', text: 'All power cables shall be copper and armoured.',
            align: 'justify',
            marks: [{ start: 4, end: 9, b: true }, { start: 26, end: 32, i: true }, { start: 37, end: 45, b: true, u: true }],
          },
          { id: 'C3', kind: 'clause', text: 'Whole bold clause.', marks: [{ start: 0, end: 18, b: true }] },
          { id: 'C4', kind: 'clause', level: 1, bullet: true, align: 'justify', text: 'Level one bullet item.', marks: [{ start: 6, end: 9, b: true }] },
          { id: 'C5', kind: 'clause', level: 2, bullet: true, text: 'Level two bullet item.', marks: [{ start: 6, end: 9, i: true, u: true }] },
          { id: 'C6', kind: 'note', align: 'justify', text: 'Note: verify volt drop.', marks: [{ start: 6, end: 12, b: true, u: true }] },
        ],
      }],
    };
    const bytes = await Packer.toBuffer(buildSpecDocx(sampleProject, orig));
    const { doc } = await readSpecDocx(bytes);
    const sec = doc.sections.find((s) => s.title === 'Cables')!;
    expect(sec.clauses.map(({ kind, level, bullet, align, text, marks }) => ({ kind, level, bullet, align, text, marks }))).toEqual(
      orig.sections[0].clauses.map(({ kind, level, bullet, align, text, marks }) => ({ kind, level, bullet, align, text, marks }))
    );
  });
});

