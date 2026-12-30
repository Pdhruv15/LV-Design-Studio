import { Packer } from 'docx';
import { describe, expect, it } from 'vitest';
import { sampleProject } from '../data/sampleProject';
import { issueRevision, withMarks } from '../model/specRevisions';
import { addDetail, specView, withInfo, withSetup, type SpecDoc } from '../model/specDoc';
import { starterSpec } from '../model/specStarter';
import type { Project } from '../types';
import { CATALOGUE, unavailable } from '../components/docs/exportCatalogue';
import { buildSpecHtml, missingList, specPlainText, styleCss, wideTable } from './specReport';
import { setStyle } from '../model/specStyle';
import { buildSpecDocx } from './specWord';

const bare: Project = { ...sampleProject, boards: sampleProject.boards.map((b) => ({ ...b, busbarMaterial: undefined, ipRating: undefined })), lightning: undefined, earthingPlan: undefined };
const doc: SpecDoc = { title: 'Electrical specification', sections: [
  { id: 'S1', title: 'General <scope>', included: true, clauses: [{ id: 'C1', kind: 'heading', text: 'Scope' }, { id: 'C2', kind: 'clause', text: 'For {{project.name}} at {{project.voltage}}.' }, { id: 'C3', kind: 'note', text: 'A note.' }] },
  { id: 'S2', title: 'Left out', included: false, clauses: [{ id: 'C4', kind: 'clause', text: 'Never printed.' }] },
  { id: 'S3', title: 'Switchboards', included: true, clauses: [{ id: 'C5', kind: 'clause', text: 'Busbars {{main.busbar}}; IP {{main.ip}}.' }, { id: 'C6', kind: 'clause', text: 'Again {{main.busbar}}.' }] }
] };

describe('specification — PDF document', () => {
  it('has the title, the contents, and every included section with its numbers; nothing of a section left out', () => {
    const html = buildSpecHtml({ ...sampleProject, name: 'Tower <A>' }, doc);
    expect(html).toContain('<h1>Electrical specification</h1>');
    expect(html).toContain('Tower &lt;A&gt;');
    expect(html).toContain('<li><span>1</span><span>General &lt;scope&gt;<i class="dots"></i></span><span></span></li><li><span>2</span><span>Switchboards<i class="dots"></i></span><span></span></li>');
    expect(html).toContain('<h2>2 Switchboards</h2>');
    expect(html).toContain(`<span>1.1.1</span><span>For Tower &lt;A&gt; at ${sampleProject.voltageV} V.</span>`);
    expect(html).toContain('class="cl h"');
    expect(html).toContain('class="cl n"');
    expect(html).not.toContain('Never printed');
    expect(html).not.toContain('{{');
  });

  it('is black-and-white', () => {
    expect(buildSpecHtml(sampleProject, starterSpec()).match(/#[0-9a-f]{3,6}\b/gi)!.every((c) => /^#000$/i.test(c))).toBe(true);
  });

  it('a value the project lacks prints as DATA REQUIRED, and the first page lists each one with its clauses', () => {
    const html = buildSpecHtml(bare, doc);
    expect(html).toContain('<span class="req">DATA REQUIRED: Busbar material</span>');
    expect(missingList(specView(doc, bare))).toEqual([{ label: 'Busbar material', clauses: ['2.1', '2.2'] }, { label: 'Degree of protection', clauses: ['2.1'] }]);
    expect(html).toContain('the project has no value for: Busbar material (2.1, 2.2); Degree of protection (2.1).');
    expect(buildSpecHtml(sampleProject, { ...doc, sections: [doc.sections[0]] })).not.toContain('class="missing"');
  });

  it('plain text: a number, a tab and the text on each line', () => {
    expect(specPlainText(sampleProject, doc).split('\n').slice(0, 4)).toEqual(['1\tGeneral <scope>', '1.1\tScope', `1.1.1\tFor ${sampleProject.name} at ${sampleProject.voltageV} V.`, '\tA note.']);
  });

  it('is in the Export centre once a specification is written', () => {
    const entry = CATALOGUE.find((e) => e.key === 'specification')!;
    const ctx = (project: Project) => ({ project }) as Parameters<typeof unavailable>[1];
    expect(unavailable(entry, ctx(sampleProject))).toBe('No specification written yet (Specification page)');
    expect(unavailable(entry, ctx({ ...sampleProject, spec: doc }))).toBeUndefined();
    const part = entry.build(ctx({ ...sampleProject, spec: doc }))[0];
    expect(part.title).toBe('Specification');
    expect(part.html).toContain('<h2>2 Switchboards</h2>');
    expect(part.page).toMatchObject({ pageSize: 'A4', landscape: false, cssPages: true, selfNumbered: true });
    expect(part.page.paginate!({ spec_S3: 4 })).toContain('<span>Switchboards<i class="dots"></i></span><span>4</span>');
    expect(entry.build(ctx({ ...sampleProject, spec: withSetup(doc, { paper: 'A3' }) }))[0].page).toMatchObject({ pageSize: 'A3 portrait' });
  });
});

describe('specification — document information and page setup in the PDF', () => {
  const PNG = 'data:image/png;base64,iVBORw0KGgo=';
  it('prints on the default paper with the project, the title, the revision and page numbers in the margins', () => {
    const html = buildSpecHtml({ ...sampleProject, name: 'Tower "A"', info: undefined, drawing: undefined }, doc);
    expect(html).toContain('@page { size: A4 portrait; margin: 22mm 16mm 20mm 18mm;');
    expect(html).toContain('@top-left { content: "Tower \\"A\\"";');
    expect(html).toContain('@top-right { content: "Electrical specification";');
    expect(html).toContain('@bottom-right { content: "Page " counter(page) " of " counter(pages);');
    expect(html).toContain('@top-center { content: "";');
    expect(html).not.toContain('class="wm"');
    expect(html).not.toContain('class="info"');
  });

  it('follows the page setup: paper, margins, footer text, the logo in its place and the watermark', () => {
    let d = withInfo(doc, { number: 'E-001', status: 'For tender', mepContractor: 'MEP <Co>' });
    d = addDetail(addDetail(d, 'Plot number', '373'), 'Not filled');
    d = withSetup(d, { paper: 'A3', landscape: true, marginsMm: { top: 30, right: 20, bottom: 25, left: 20 }, footer: ['{{doc.number}} · {{doc.status}}', '', '{{page}}'], logo: PNG, logoPlace: 'header-right', watermark: 'DRAFT <1>', cover: { on: false } });
    const html = buildSpecHtml(sampleProject, d);
    expect(html).toContain('@page { size: A3 landscape; margin: 30mm 20mm 25mm 20mm;');
    expect(html).toContain('@bottom-left { content: "E-001 · For tender";');
    expect(html).toContain('@bottom-right { content: counter(page);');
    expect(html).toContain(`@top-right { content: ""; width: 45mm; background: url("${PNG}")`);
    expect(html).toContain('<div class="wm"><span>DRAFT &lt;1&gt;</span></div>');
    expect(html).toContain('<tr><td>Document number</td><td>E-001</td></tr><tr><td>Document status</td><td>For tender</td></tr>');
    expect(html).toContain('<tr><td>MEP contractor</td><td>MEP &lt;Co&gt;</td></tr><tr><td>Plot number</td><td>373</td></tr></table>');
    expect(html).not.toContain('Not filled');
    expect(html.match(/#[0-9a-f]{3,6}\b/gi)!.every((c) => /^#000$/i.test(c))).toBe(true);
  });

  it('a logo that is not a plain picture is left out', () => {
    expect(buildSpecHtml(sampleProject, withSetup(doc, { logo: 'javascript:alert(1)', logoPlace: 'header-left' }))).not.toContain('javascript');
  });
});

describe('specification — cover page and contents page', () => {
  const p: Project = { ...sampleProject, revisions: [{ id: 'A', date: '2026-10-01', description: 'For <review>', by: 'PS', snapshot: sampleProject }] };
  const full = withInfo(doc, { number: 'E-001', status: 'For tender', client: 'Client Co' });

  it('the cover carries the title, project, number, status, parties, the revision table and the note, on a page with no header or footer', () => {
    const html = buildSpecHtml(p, withSetup(full, { cover: { note: 'Read with the <drawings>.' } }));
    const cover = html.slice(html.indexOf('<section class="cover'), html.indexOf('</section>'));
    expect(html).toContain('@page cover { margin: 18mm; @top-left { content: none; }');
    expect(cover).toContain('style="height: 258mm"');
    expect(cover).toContain('<div class="k">For tender</div><h1>Electrical specification</h1>');
    expect(cover).toContain(`<div class="meta">E-001 · `);
    expect(cover).toContain('<tr><td>Client</td><td>Client Co</td></tr>');
    expect(cover).not.toContain('<td>Document number</td>');
    expect(cover).toContain('<table class="rev"><tr><th>Rev</th><th>Date</th><th>Description</th><th>By</th></tr><tr><td>A</td>');
    expect(cover).toContain('For &lt;review&gt;</td><td>PS</td>');
    expect(cover).toContain('<div class="cnote">Read with the &lt;drawings&gt;.</div>');
    expect(html.slice(html.indexOf('</section>'))).toContain('<section><h2>Contents</h2>');
  });

  it('each part of the cover can be left off; with no cover the title block is back on the first page', () => {
    const html = buildSpecHtml(p, withSetup(full, { cover: { parties: false, revisions: false } }));
    expect(html).not.toContain('<td>Client</td>');
    expect(html).not.toContain('<table class="rev">');
    const plain = buildSpecHtml(p, withSetup(full, { cover: { on: false } }));
    expect(plain).not.toContain('<section class="cover');
    expect(plain).toContain('<section class="first"><header><h1>Electrical specification</h1>');
    expect(plain).toContain('<tr><td>Document number</td><td>E-001</td></tr>');
  });

  it('the contents list the sections with the page each landed on, and the clause headings when asked', () => {
    const html = buildSpecHtml(p, withSetup(full, { contents: { headings: true } }), { spec_S1: 3, spec_S1_C1: 3, spec_S3: 5 });
    expect(html).toContain('<li><span>1</span><span>General &lt;scope&gt;<i class="dots"></i></span><span>3</span></li><li class="l2"><span>1.1</span><span>Scope<i class="dots"></i></span><span>3</span></li>');
    expect(html).toContain('<section id="spec_S3"><a class="dest" href="#spec_S3" data-bm="2 Switchboards"></a><h2>2 Switchboards</h2>');
    expect(html).toContain('<div id="spec_S1_C1" class="cl h"><span><a class="dest" href="#spec_S1_C1"></a>1.1</span>');
    const bare = buildSpecHtml(p, withSetup(full, { contents: { pageNumbers: false } }), { spec_S1: 3 });
    expect(bare).toContain('<li><span>1</span><span>General &lt;scope&gt;</span><span></span></li>');
    expect(buildSpecHtml(p, withSetup(full, { contents: { on: false } }))).not.toContain('Contents');
  });

  it('the Word file has the cover on a first page of its own, bookmarks on the sections and page fields in the contents', async () => {
    const JSZip = (await import('jszip')).default;
    const xml = async (d: SpecDoc) => (await JSZip.loadAsync(await Packer.toBuffer(buildSpecDocx(p, d)))).file('word/document.xml')!.async('string');
    const on = await xml(withSetup(full, { contents: { headings: true } }));
    expect(on).toContain('<w:titlePg/>');
    expect(on).toContain('w:name="spec_S1"');
    expect(on).toContain('w:name="spec_S1_C1"');
    expect(on).toMatch(/PAGEREF spec_S3/);
    expect(on).toContain('For &lt;review&gt;');
    const off = await xml(withSetup(full, { cover: { on: false }, contents: { pageNumbers: false } }));
    expect(off).not.toContain('<w:titlePg/>');
    expect(off).not.toMatch(/PAGEREF/);
  });
});

describe('specification — indent levels, page breaks and appendices in the output', () => {
  const d: SpecDoc = { title: 'Spec', setup: { cover: { on: false } }, sections: [
    { id: 'S1', title: 'Cable schedule', included: true, appendix: true, clauses: [{ id: 'A1', kind: 'clause', text: 'See the schedule.' }] },
    { id: 'S2', title: 'General', included: true, clauses: [
      { id: 'C1', kind: 'heading', text: 'Scope' }, { id: 'C2', kind: 'clause', text: 'The works include:' }, { id: 'C3', kind: 'clause', text: 'boards;', level: 1 }, { id: 'C4', kind: 'clause', text: 'main board;', level: 2 },
      { id: 'C5', kind: 'heading', text: 'Limits', level: 1 }, { id: 'C6', kind: 'clause', text: 'New page.', breakBefore: true }] }
  ] };

  it('PDF: items are indented with letters, a sub-heading is numbered under its heading, a page break is on its line, the appendix is last', () => {
    const html = buildSpecHtml(sampleProject, d);
    expect(html).toContain('<div class="cl  l1"><span>a)</span><span>boards;</span></div><div class="cl  l2"><span>i)</span><span>main board;</span></div>');
    expect(html).toContain('<div class="cl h l1"><span>1.1.2</span><span>Limits</span></div><div class="cl  brk"><span>1.1.2.1</span><span>New page.</span></div>');
    expect(html).toContain('<h2>Appendix A — Cable schedule</h2><div class="cl "><span>A.1</span>');
    expect(html.indexOf('<h2>1 General</h2>')).toBeLessThan(html.indexOf('<h2>Appendix A'));
    expect(html).toContain('<li><span>A</span><span>Appendix — Cable schedule<i class="dots"></i></span><span></span></li>');
    expect(specPlainText(sampleProject, d).split('\n').slice(2, 5)).toEqual(['1.1.1\tThe works include:', '\ta)\tboards;', '\t\ti)\tmain board;']);
  });

  it('Word: the same, with a page break before the marked line and Heading 3 for a sub-heading', async () => {
    const JSZip = (await import('jszip')).default;
    const xml = await (await JSZip.loadAsync(await Packer.toBuffer(buildSpecDocx(sampleProject, d)))).file('word/document.xml')!.async('string');
    expect(xml).toContain('<w:pStyle w:val="Heading3"/>');
    expect(xml).toMatch(/<w:ind w:left="1330" w:hanging="480"\/>[\s\S]*?a\)/);
    expect(xml).toMatch(/<w:ind w:left="1810" w:hanging="480"\/>[\s\S]*?i\)/);
    expect(xml).toMatch(/<w:pageBreakBefore\/>(?:(?!<\/w:p>)[\s\S])*1\.1\.2\.1/);
    expect(xml).toContain('Appendix A — Cable schedule');
  });
});

describe('specification — tables and pictures in the output', () => {
  const PIC = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAHgAAAAoCAIAAAC6iKlyAAAAc0lEQVR4Xu3QQQ0AIBDAMMC/5yOIYK/WwJLtmVn8d/4neIyOGB0xOmJ0xOiI0RGjI0ZHjI4YHTE6YnTE6IjREaMjRkeMjhgdMTpidMToiNERoyNGR4yOGB0xOmJ0xOiI0RGjI0ZHjI4YHTE6YnTE6IjRkQub1QNNNLL5wAAAAABJRU5ErkJggg==';
  const d: SpecDoc = { title: 'Spec', setup: { cover: { on: false } }, sections: [{ id: 'S1', title: 'General', included: true, clauses: [
    { id: 'C1', kind: 'clause', text: 'See below.' },
    { id: 'C2', kind: 'table', text: 'Boards <main>', table: { rows: [['Board', 'Rating'], ['MDB & Co', '1600 A']] } },
    { id: 'C3', kind: 'table', text: '', breakBefore: true, table: { rows: [['a', 'b']], header: false } },
    { id: 'C4', kind: 'image', text: 'Riser', image: { src: PIC, w: 120, h: 40, widthPct: 50 } },
    { id: 'C5', kind: 'image', text: '', image: { src: 'javascript:alert(1)', w: 1, h: 1 } }] }] };

  it('PDF: a table with its caption above and a repeating header row, a picture with its caption under', () => {
    const html = buildSpecHtml(sampleProject, d);
    expect(html).toContain('<figure class="blk"><figcaption>Table 1 — Boards &lt;main&gt;</figcaption><table class="tb"><thead><tr><th>Board</th><th>Rating</th></tr></thead><tbody><tr><td>MDB &amp; Co</td><td>1600 A</td></tr></tbody></table></figure>');
    expect(html).toContain('<figure class="blk brk"><figcaption>Table 2</figcaption><table class="tb"><tbody><tr><td>a</td><td>b</td></tr></tbody></table></figure>');
    expect(html).toContain(`<figure class="blk pic"><img src="${PIC}" style="width: 50%" alt=""><figcaption>Figure 1 — Riser</figcaption></figure>`);
    expect(html).toContain('<figure class="blk pic"><figcaption>Figure 2</figcaption></figure>');
    expect(html).not.toContain('javascript');
    expect(specPlainText(sampleProject, d).split('\n').slice(1, 6)).toEqual(['1.1\tSee below.', 'Table 1 — Boards <main>', 'Board\tRating', 'MDB & Co\t1600 A', 'Table 2']);
  });

  it('Word: the table with a header row, the picture at its share of the text width, both with captions', async () => {
    const JSZip = (await import('jszip')).default;
    const zip = await JSZip.loadAsync(await Packer.toBuffer(buildSpecDocx(sampleProject, d)));
    const xml = await zip.file('word/document.xml')!.async('string');
    expect(xml).toContain('Table 1');
    expect(xml).toContain('MDB &amp; Co');
    expect(xml).toContain('<w:tblHeader/>');
    expect(xml).toContain('Figure 1');
    expect(Object.keys(zip.files).filter((f) => /^word\/media\/.+/.test(f)).length).toBe(1);
    // 50 % of the text width less the clause indent: (210 − 18 − 16) mm = 9978 twips, less 850, at 15 twips a pixel: 304 pixels wide, 101 high (120 × 40 kept in proportion).
    expect(xml).toMatch(/<wp:extent cx="2895600" cy="962025"\/>/);
  });
});

describe('specification — its own revisions in the output', () => {
  const first: SpecDoc = { title: 'Spec', setup: { cover: { on: false }, contents: { on: false } }, sections: [{ id: 'S1', title: 'Boards', included: true, clauses: [
    { id: 'C1', kind: 'clause', text: 'Unchanged.' }, { id: 'C2', kind: 'clause', text: 'Old wording.' }, { id: 'C3', kind: 'clause', text: 'Gone <later>.' },
    { id: 'C4', kind: 'table', text: 'Boards', table: { rows: [['MDB', '1600']] } }] }] };
  const a = issueRevision(first, { id: 'A', description: 'For tender', by: 'PS' }, new Date('2026-10-01T08:00:00Z'));
  const s = a.sections[0];
  const b = issueRevision({ ...a, sections: [{ ...s, title: 'Main boards', clauses: [s.clauses[0], { ...s.clauses[1], text: 'New wording.' }, { ...s.clauses[3], table: { rows: [['MDB', '2000']] } }, { id: 'C5', kind: 'clause', text: 'Added.' }] }] },
    { id: 'B', description: 'Revised' }, new Date('2026-11-17T08:00:00Z'));

  it('PDF: by default a changed line is highlighted and carries the revision mark; unchanged lines carry nothing', () => {
    const html = buildSpecHtml(sampleProject, b);
    expect(html).toContain('<div class="cl "><span>1.1</span><span>Unchanged.</span></div>');
    expect(html).toMatch(/<div class="cl {2}chg"><span><svg class="rv"[^>]*>.*?>B<\/text><\/svg>1\.2<\/span><span>New wording\.<\/span><\/div>/);
    expect(html).toMatch(/<h2 class="chg"><svg class="rv".*?<\/svg>1 Main boards<\/h2>/);
    expect(html).toMatch(/<figure class="blk chg"><figcaption><svg class="rv".*?<\/svg>Table 1 — Boards<\/figcaption>/);
    expect(html).not.toContain('Gone');
    expect(html).not.toContain('Changes in revision');
    expect(html).toContain(' · REV B · ');
    expect(html.match(/#[0-9a-f]{3,6}\b/gi)!.every((c) => /^#000$/i.test(c))).toBe(true);
  });

  it('PDF: the cloud, the deleted words and the change list page are there when asked; marks can be turned off', () => {
    const all = buildSpecHtml(sampleProject, withMarks(b, { cloud: true, deleted: true, list: true, highlight: false }));
    expect(all).toContain('<div class="cl  cld"><span><svg class="rv"');
    expect(all).toMatch(/<div class="cl del"><span><svg class="rv".*?<\/svg><\/span><span><s>Gone &lt;later&gt;\.<\/s><\/span><\/div>/);
    expect(all).toContain('<h2>Changes in revision B</h2><div class="meta">Compared with revision A.</div><table class="rev"><tr><th>Clause</th><th>Change</th><th>Text</th></tr><tr><td>1</td><td>Title changed</td><td>1 Main boards</td></tr><tr><td>1.2</td><td>Changed</td><td>New wording.</td></tr><tr><td>after 1.2</td><td>Deleted</td><td>Gone &lt;later&gt;.</td></tr>');
    const none = buildSpecHtml(sampleProject, withMarks(b, { highlight: false, triangle: false }));
    expect(none).not.toContain('class="rv"');
    expect(none).not.toMatch(/class="[^"]*\bchg\b/);
  });

  it('the first revision, and a document with none, print with no marks', () => {
    for (const d of [first, a]) { const html = buildSpecHtml(sampleProject, withMarks(d, { cloud: true, list: true })); expect(html).not.toContain('class="rv"'); expect(html).not.toContain('Changes in revision'); }
  });

  it('the cover revision table is the specification\'s own', () => {
    const html = buildSpecHtml(sampleProject, { ...b, setup: {} });
    expect(html).toContain('<tr><td>A</td>');
    expect(html).toContain('<td>For tender</td><td>PS</td></tr><tr><td>B</td>');
  });

  it('Word: shading and the revision mark on a changed line, a box for the cloud, struck text and the change list', async () => {
    const JSZip = (await import('jszip')).default;
    const xml = async (d: SpecDoc) => (await JSZip.loadAsync(await Packer.toBuffer(buildSpecDocx(sampleProject, d)))).file('word/document.xml')!.async('string');
    const plain = await xml(b);
    expect(plain).toMatch(/<w:shd [^>]*w:fill="D9D9D9"[^>]*\/>(?:(?!<\/w:p>)[\s\S])*New wording\./);
    expect(plain).toContain('△B');
    expect(plain).not.toContain('<w:strike/>');
    expect(plain).not.toContain('<w:pBdr>');
    const all = await xml(withMarks(b, { cloud: true, deleted: true, list: true }));
    expect(all).toMatch(/<w:pBdr>(?:(?!<\/w:p>)[\s\S])*New wording\./);
    expect(all).toMatch(/<w:strike\/>(?:(?!<\/w:p>)[\s\S])*Gone &lt;later&gt;\./);
    expect(all).toContain('Changes in revision B');
    expect(all).toContain('Compared with revision A.');
    expect(await xml(a)).not.toContain('△');
  });
});

describe('specification — Word file', () => {
  it('carries the page setup: paper and margins, the header and footer slots with page numbers, and the watermark', async () => {
    const JSZip = (await import('jszip')).default;
    let d = withInfo(starterSpec(), { number: 'E-001' });
    d = withSetup(d, { paper: 'A3', marginsMm: { top: 30, right: 20, bottom: 25, left: 20 }, footer: ['{{doc.number}}', '', 'Page {{page}} of {{pages}}'], watermark: 'DRAFT & "CHECK"' });
    const zip = await JSZip.loadAsync(await Packer.toBuffer(buildSpecDocx(sampleProject, d)));
    const [body, header, footer] = await Promise.all(['word/document.xml', 'word/header1.xml', 'word/footer1.xml'].map((f) => zip.file(f)!.async('string')));
    expect(body).toMatch(/<w:pgSz w:w="16838" w:h="23811" w:orient="portrait"\/>/);
    expect(body).toMatch(/<w:pgMar w:top="1701" w:right="1134" w:bottom="1417" w:left="1134"/);
    expect(body).toContain('E-001');
    expect(header).toContain(sampleProject.name.replace(/&/g, '&amp;'));
    expect(header).toContain('string="DRAFT &amp; &quot;CHECK&quot;"');
    expect(footer).toContain('E-001');
    expect(footer).toMatch(/PAGE[\s\S]*NUMPAGES/);
    const plain = await JSZip.loadAsync(await Packer.toBuffer(buildSpecDocx(sampleProject, starterSpec())));
    expect(await plain.file('word/header1.xml')!.async('string')).not.toContain('v:textpath');
  });

  it('packs to a .docx', async () => {
    const buf = await Packer.toBuffer(buildSpecDocx(bare, starterSpec()));
    expect(buf.subarray(0, 2).toString()).toBe('PK');
    expect(buf.length).toBeGreaterThan(4000);
  });
});

describe('specification — live schedules in the exports', () => {
  const live: SpecDoc = { title: 'S', sections: [{ id: 'S1', title: 'Boards', included: true, clauses: [
    { id: 'T1', kind: 'table', text: 'Board schedule', schedule: { kind: 'boards' } }, { id: 'T2', kind: 'table', text: 'Cable schedule', schedule: { kind: 'cables' } },
    { id: 'T3', kind: 'table', text: 'Finishes', schedule: { kind: 'sheet', sheetName: 'Finishes' } }] }] };

  it('PDF: every row under a repeating header, a wide table smaller, one with no data in bold and listed on the first page', () => {
    const html = buildSpecHtml(sampleProject, live);
    expect(html).toContain('Table 1 — Board schedule');
    expect(html).toContain('<table class="tb"><thead><tr><th>Board</th>');
    expect(html).toContain('<table class="tb wide"><thead><tr><th>Cable tag</th>');
    expect(html.match(/<td>C-/g)).toHaveLength(sampleProject.feeders.filter((f) => !f.busduct).length);
    expect(html).toContain('<span class="req">DATA REQUIRED: the sheet “Finishes” is no longer in the project</span>');
    expect(html).toContain('Sheet Finishes (Table 3)');
    expect(specPlainText(sampleProject, live)).toContain('MCC-1\tPump room MCC');
  });

  it('Word: the same rows', async () => {
    const { default: JSZip } = await import('jszip');
    const xml = await (await JSZip.loadAsync(await Packer.toBuffer(buildSpecDocx(sampleProject, live)))).file('word/document.xml')!.async('string');
    expect(xml).toContain('Pump room MCC');
    expect(xml).toContain('Cable tag');
    expect(xml).toContain('DATA REQUIRED: the sheet “Finishes” is no longer in the project');
  });
});

describe('specification — inline formatting, justify and bullets in the exports', () => {
  const formatted: SpecDoc = { title: 'Spec', setup: { cover: { on: false }, contents: { on: false } }, sections: [{ id: 'S1', title: 'Boards', included: true, clauses: [
    { id: 'C1', kind: 'clause', text: 'Use <copper> for {{project.name}} and {{main.busbar}}.', align: 'justify',
      marks: [{ start: 4, end: 12, b: true, u: true }, { start: 17, end: 33, i: true }, { start: 38, end: 53, b: true }] },
    { id: 'C2', kind: 'clause', text: 'Bullet point.', bullet: true },
    { id: 'C3', kind: 'clause', text: 'Sub-bullet.', bullet: true, level: 2 },
    { id: 'C4', kind: 'note', text: 'Justified note.', align: 'justify' }
  ] }] };

  it('PDF: outputs b/i/u around escaped text and fields, justify class, bullets and stays black-and-white', () => {
    const p: Project = { ...bare, name: 'Tower <A>' };
    const html = buildSpecHtml(p, formatted);
    expect(html).toContain('.cl.j > span:last-child { text-align: justify; }');
    expect(html).toContain('<div class="cl  j"><span>1.1</span><span>Use <b><u>&lt;copper&gt;</u></b> for <i>Tower &lt;A&gt;</i> and <span class="req">DATA REQUIRED: Busbar material</span>.</span></div>');
    expect(html).toContain('<div class="cl  l1"><span>•</span><span>Bullet point.</span></div>');
    expect(html).toContain('<div class="cl  l2"><span>•</span><span>Sub-bullet.</span></div>');
    expect(html).toContain('<div class="cl n j"><span></span><span>Justified note.</span></div>');
    expect(html.match(/#[0-9a-f]{3,6}\b/gi)!.every((c) => /^#000$/i.test(c))).toBe(true);
  });

  it('Word: outputs bold/italics/underline runs, justified alignment and bullet paragraphs with level indents', async () => {
    const { default: JSZip } = await import('jszip');
    const p: Project = { ...bare, name: 'Tower <A>' };
    const xml = await (await JSZip.loadAsync(await Packer.toBuffer(buildSpecDocx(p, formatted)))).file('word/document.xml')!.async('string');
    expect(xml).toContain('<w:jc w:val="both"/>');
    expect(xml).toMatch(/<w:b\/>[\s\S]*?<w:u w:val="single"\/>[\s\S]*?&lt;copper&gt;/);
    expect(xml).toMatch(/<w:i\/>[\s\S]*?Tower &lt;A&gt;/);
    expect(xml).toMatch(/<w:ind w:left="1330" w:hanging="480"\/>[\s\S]*?•/);
    expect(xml).toMatch(/<w:ind w:left="1810" w:hanging="480"\/>[\s\S]*?Sub-bullet\./);
  });
});

describe('specification — live clause references in PDF and Word', () => {
  const refDoc: SpecDoc = { title: 'Spec', setup: { cover: { on: false }, contents: { on: false } }, sections: [
    { id: 'S1', title: 'General', included: true, clauses: [
      { id: 'C1', kind: 'clause', text: 'See {{ref.C2}} and {{ref.C2.no}}.' },
      { id: 'C2', kind: 'clause', text: 'Target clause.' }
    ] }
  ] };

  it('resolved references print as plain text in PDF and Word with no warning box, staying black-and-white', async () => {
    const html = buildSpecHtml(sampleProject, refDoc);
    expect(html).toContain('<span>1.1</span><span>See clause 1.2 and 1.2.</span>');
    expect(html).not.toContain('REFERENCE REQUIRED');
    expect(html).not.toContain('class="missing"');
    expect(html.match(/#[0-9a-f]{3,6}\b/gi)!.every((c) => /^#000$/i.test(c))).toBe(true);
    const { default: JSZip } = await import('jszip');
    const xml = await (await JSZip.loadAsync(await Packer.toBuffer(buildSpecDocx(sampleProject, refDoc)))).file('word/document.xml')!.async('string');
    expect(xml).toContain('clause 1.2');
    expect(xml).not.toContain('REFERENCE REQUIRED');
  });

  it('broken references print as bold underlined REFERENCE REQUIRED with a summary line after DATA REQUIRED (and alone when none missing)', async () => {
    const brokenOnly: SpecDoc = { title: 'Spec', setup: { cover: { on: false }, contents: { on: false } }, sections: [
      { id: 'S1', title: 'General', included: true, clauses: [
        { id: 'C1', kind: 'clause', text: 'Bad {{ref.GONE}} and {{ref.GONE.no}}.' },
        { id: 'C2', kind: 'clause', text: 'Also {{ref.NOPE}}.' }
      ] }
    ] };
    expect(missingList(specView(brokenOnly, sampleProject))).toEqual([]);
    const htmlOnly = buildSpecHtml(sampleProject, brokenOnly);
    expect(htmlOnly).toContain('<span class="req">REFERENCE REQUIRED</span>');
    expect(htmlOnly).toContain('<div class="missing"><b>REFERENCE REQUIRED</b> — a clause it refers to is not in this specification: 1.1, 1.2.</div>');
    expect(htmlOnly).not.toContain('DATA REQUIRED');

    const { default: JSZip } = await import('jszip');
    const xmlOnly = await (await JSZip.loadAsync(await Packer.toBuffer(buildSpecDocx(sampleProject, brokenOnly)))).file('word/document.xml')!.async('string');
    expect(xmlOnly).toMatch(/<w:b\/>[\s\S]*?<w:u w:val="single"\/>[\s\S]*?REFERENCE REQUIRED/);
    expect(xmlOnly).toContain(' — a clause it refers to is not in this specification: 1.1, 1.2.');

    // With both missing data and broken references: REFERENCE REQUIRED summary comes right after DATA REQUIRED
    const both: SpecDoc = { ...brokenOnly, sections: [{ ...brokenOnly.sections[0], clauses: [
      { id: 'C1', kind: 'clause', text: 'Doc {{doc.number}} and {{ref.GONE}}.' },
      brokenOnly.sections[0].clauses[1]
    ] }] };
    const htmlBoth = buildSpecHtml(sampleProject, both);
    const dataIdx = htmlBoth.indexOf('<div class="missing"><b>DATA REQUIRED</b>');
    const refIdx = htmlBoth.indexOf('<div class="missing"><b>REFERENCE REQUIRED</b>');
    expect(dataIdx).toBeGreaterThan(-1);
    expect(refIdx).toBeGreaterThan(dataIdx);
    const xmlBoth = await (await JSZip.loadAsync(await Packer.toBuffer(buildSpecDocx(sampleProject, both)))).file('word/document.xml')!.async('string');
    expect(xmlBoth.indexOf('REFERENCE REQUIRED')).toBeGreaterThan(xmlBoth.indexOf('DATA REQUIRED'));
  });
});

describe('specification — design parameters in PDF', () => {
  it('prints a set parameter as plain text (not on the cover), an empty one as DATA REQUIRED, and leaves docs without parameters unchanged', () => {
    const withoutParams: SpecDoc = {
      title: 'Electrical specification',
      setup: { cover: { on: true }, contents: { on: false } },
      sections: [{ id: 'S1', title: 'General', included: true, clauses: [{ id: 'C1', kind: 'clause', text: 'Voltage {{project.voltage}}.' }] }]
    };
    expect(buildSpecHtml(sampleProject, withoutParams)).toBe(buildSpecHtml(sampleProject, { ...withoutParams, params: [] }));

    const withParams: SpecDoc = {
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
    const html = buildSpecHtml(sampleProject, withParams);
    const cover = html.slice(html.indexOf('<section class="cover'), html.indexOf('</section>'));
    expect(cover).not.toContain('Maximum outdoor temperature');
    expect(cover).not.toContain('50 °C');
    expect(html).toContain('<span>1.1</span><span>Suit 50 °C, altitude <span class="req">DATA REQUIRED: Altitude above sea level</span>, old <span class="req">DATA REQUIRED: design parameter</span>.</span>');
    expect(html.match(/#[0-9a-f]{3,6}\b/gi)!.every((c) => /^#000$/i.test(c))).toBe(true);
  });
});

describe('specification — document styles in PDF', () => {
  const sample: SpecDoc = {
    title: 'Electrical specification',
    setup: { cover: { on: true }, contents: { on: true, headings: true } },
    sections: [
      { id: 'S1', title: 'LV switchboards', included: true, clauses: [
        { id: 'C1', kind: 'heading', text: 'General' },
        { id: 'C2', kind: 'heading', text: 'Ratings', level: 1 },
        { id: 'C3', kind: 'clause', text: 'Main clause.' },
        { id: 'C4', kind: 'clause', text: 'Item a.', level: 1 },
        { id: 'C5', kind: 'clause', text: 'Item i.', level: 2 },
        { id: 'C6', kind: 'table', text: 'Boards', table: { rows: [['Board', 'Rating'], ['MDB-1', '1600 A']] } },
        { id: 'C7', kind: 'table', text: 'Wide', table: { rows: [Array.from({ length: 11 }, (_, i) => `C${i}`), Array.from({ length: 11 }, (_, i) => `V${i}`)] } }
      ] },
      { id: 'S2', title: 'Schedule', included: true, appendix: true, clauses: [{ id: 'A1', kind: 'clause', text: 'Appendix clause.' }] }
    ]
  };

  it('no style gives byte-for-byte the same HTML as style: {} and adds none of the new rules', () => {
    const plain = buildSpecHtml(sampleProject, sample);
    const empty = buildSpecHtml(sampleProject, { ...sample, setup: { ...sample.setup, style: {} } });
    expect(plain).toBe(empty);
    expect(styleCss({})).toBe('');
    expect(plain).not.toContain('h2.sn');
    expect(plain).not.toContain('#d9d9d9');
    expect(plain).not.toContain('text-transform: uppercase; letter-spacing: .03em');
  });

  it('applies each setting cleanly without long decimals, and wide tables keep 6.5pt', () => {
    const styled = setStyle(sample, { font: 'Cambria', textPt: 11, line: 1.4, headPt: 12, title: 'capitals-line', noMm: 16, tableHead: 'grey' });
    const html = buildSpecHtml(sampleProject, styled);
    // Font in body and @page header/footer boxes; revision triangle font stays Arial
    expect(html).toContain('font-family: "Cambria", Arial, sans-serif;');
    expect(html).toContain('font: 8pt "Cambria", Arial, sans-serif;');
    // Sizes and line spacing without long decimals
    expect(html).toContain('font-size: 11pt; line-height: 1.4;');
    expect(html).toContain('figure.blk figcaption, table.tb:not(.wide) { font-size: 9.5pt; }');
    expect(html).toContain('ol.contents li.l2, table.info { font-size: 10pt; }');
    expect(html).toContain('h2 { font-size: 13.5pt; }');
    expect(html).toContain('.cl.h { font-size: 12pt; }');
    expect(html).toContain('.cl.h.l1 { font-size: 11.5pt; }');
    // Wide table rule still holds 6.5pt and is excluded from the table.tb override
    expect(html).toContain('table.tb.wide { font-size: 6.5pt; }');
    expect(html).toContain('<table class="tb wide">');
    // Number column
    expect(html).toContain('.cl, .cl.h.l1 { grid-template-columns: 16mm 1fr; }');
    expect(html).toContain('.cl.l1 { margin-left: 16mm; }');
    expect(html).toContain('.cl.l2 { margin-left: calc(16mm + 28px); }');
    expect(html).toContain('figure.blk { margin-left: calc(16mm + 4px); }');
    // Capitals + line under, numbered section title in number column, appendix stays one text
    expect(html).toContain('h2 { text-transform: uppercase; letter-spacing: .03em; margin-bottom: 3mm; }');
    expect(html).toContain('h2:not(.cld) { border-bottom: 0.75pt solid #000; padding-bottom: 2mm; }');
    expect(html).toContain('h2.sn { display: grid; grid-template-columns: 16mm 1fr; gap: 4px; }');
    expect(html).toContain('<h2 class="sn"><span>1</span><span>LV switchboards</span></h2>');
    expect(html).toContain('<h2>Appendix A — Schedule</h2>');
    // Grey table heading with exact print color adjust
    expect(html).toContain('table.tb th, table.rev th { background: #d9d9d9; -webkit-print-color-adjust: exact; print-color-adjust: exact; }');
    // No long decimals
    expect(styleCss({ textPt: 10.5 - 0.1 })).not.toMatch(/\d+\.\d{4,}/);
  });

  it('clause headings print at the size the card shows, also when only the text size is changed', () => {
    const css = styleCss({ textPt: 10 });
    expect(css).toContain('font-size: 10pt;');
    expect(css).toContain('.cl.h { font-size: 10.5pt; }');
    expect(css).toContain('.cl.h.l1 { font-size: 10pt; }');
    expect(styleCss({ font: 'Cambria' })).not.toContain('.cl.h');
  });

  it('a font name with a quote or </style> never reaches the HTML', () => {
    const bad1 = buildSpecHtml(sampleProject, { ...sample, setup: { ...sample.setup, style: { font: 'Bad"Font' } } });
    const bad2 = buildSpecHtml(sampleProject, { ...sample, setup: { ...sample.setup, style: { font: 'X</style><script>alert(1)</script>' } } });
    expect(bad1).toBe(buildSpecHtml(sampleProject, sample));
    expect(bad2).toBe(buildSpecHtml(sampleProject, sample));
    expect(bad2).not.toContain('<script>');
    expect(styleCss({ font: 'Bad"</style>' })).toBe('');
  });

  it('revision cloud on a title still wins over the capitals-line rule', () => {
    const revA = issueRevision(sample, { id: 'A', description: 'Issued' }, new Date('2026-10-01T08:00:00Z'));
    const renamed: SpecDoc = {
      ...revA,
      sections: [ { ...revA.sections[0], title: 'Main switchboards' }, revA.sections[1] ]
    };
    const styledCloud = setStyle(withMarks(renamed, { cloud: true, highlight: false }), { title: 'capitals-line' });
    const html = buildSpecHtml(sampleProject, styledCloud);
    expect(html).toContain('<h2 class="sn cld"><span><svg class="rv"');
    expect(html).toContain('</span><span>Main switchboards</span></h2>');
    expect(html).toContain('h2:not(.cld) { border-bottom: 0.75pt solid #000; padding-bottom: 2mm; }');
  });
});

describe('specification — rich tables and landscape pages in PDF', () => {
  it('adds nothing new to the HTML of a plain document', () => {
    const plain: SpecDoc = {
      title: 'Plain', setup: { cover: { on: false }, watermark: 'DRAFT' },
      sections: [{ id: 'S1', title: 'General', included: true, clauses: [
        { id: 'C1', kind: 'table', text: 'Boards', table: { rows: [['Board', 'Rating'], ['MDB-1', '1600 A']] } }
      ] }]
    };
    const html = buildSpecHtml(sampleProject, plain);
    expect(html).not.toContain('<colgroup>');
    expect(html).not.toContain('table-layout: fixed');
    expect(html).not.toContain('overflow-wrap: anywhere');
    expect(html).not.toContain('class="ls"');
    expect(html).not.toContain('@page landscape');
    expect(html).not.toContain('@left-middle');
    expect(html).toContain('<div class="wm"><span>DRAFT</span></div>');
    expect(html).toContain('<figure class="blk"><figcaption>Table 1 — Boards</figcaption><table class="tb"><thead><tr><th>Board</th><th>Rating</th></tr></thead><tbody><tr><td>MDB-1</td><td>1600 A</td></tr></tbody></table></figure>');
  });

  it('prints colgroup, spans, alignment, bold, note row, and plain-text note', () => {
    const d: SpecDoc = {
      title: 'Spec', setup: { cover: { on: false }, contents: { on: false } },
      sections: [{ id: 'S1', title: 'General', included: true, clauses: [
        {
          id: 'T1', kind: 'table', text: 'Schedule',
          table: {
            rows: [['H1', 'H2', 'H3'], ['Span', '', 'Right'], ['', '', 'Plain']],
            widths: [30, 30, 40],
            merges: [[1, 0, 2, 2]],
            cells: { '0,0': { align: 'left' }, '1,0': { align: 'center', b: true }, '1,2': { align: 'right' } },
            note: 'Dimensions in mm.'
          }
        },
        { id: 'T2', kind: 'table', text: 'Blank note', table: { rows: [['A', 'B']], note: '   ' } }
      ] }]
    };
    const html = buildSpecHtml(sampleProject, d);
    expect(html).toContain('overflow-wrap: anywhere');
    expect(html).toContain('<table class="tb" style="table-layout: fixed"><colgroup><col style="width: 30%"><col style="width: 30%"><col style="width: 40%"></colgroup>');
    expect(html).toContain('<th style="text-align: left">H1</th><th>H2</th><th>H3</th>');
    expect(html).toContain('<td rowspan="2" colspan="2" style="text-align: center; font-weight: 700">Span</td><td style="text-align: right">Right</td>');
    expect(html).toContain('<tr style="break-before: avoid"><td colspan="3">Dimensions in mm.</td></tr>');
    // Blank note prints nothing
    expect(html).toContain('<figcaption>Table 2 — Blank note</figcaption><table class="tb"><thead><tr><th>A</th><th>B</th></tr></thead><tbody></tbody></table>');
    expect(specPlainText(sampleProject, d)).toContain('Dimensions in mm.');
    expect(specPlainText(sampleProject, d).endsWith('A\tB')).toBe(true);
  });

  it('wideTable uses 10 columns on portrait and 14 columns on landscape', () => {
    const cols = (n: number) => [Array.from({ length: n }, (_, i) => `C${i}`)];
    expect(wideTable(cols(10), false)).toBe(false);
    expect(wideTable(cols(11), false)).toBe(true);
    expect(wideTable(cols(14), true)).toBe(false);
    expect(wideTable(cols(15), true)).toBe(true);
  });

  it('groups consecutive landscape tables, puts a leading section title and deleted lines inside .ls, omits figure brk, and draws SVG watermarks safely', () => {
    const first: SpecDoc = {
      title: 'Spec', setup: { paper: 'A4', watermark: 'DRAFT <\'A"(1)>' },
      sections: [
        { id: 'S1', title: 'Leading landscape', included: true, clauses: [
          { id: 'D1', kind: 'clause', text: 'Deleted before table.' },
          { id: 'T1', kind: 'table', text: 'First', breakBefore: true, landscape: true, table: { rows: [Array.from({ length: 12 }, (_, i) => `H${i}`), Array.from({ length: 12 }, (_, i) => `V${i}`)] } },
          { id: 'T2', kind: 'table', text: 'Second', landscape: true, table: { rows: [['A', 'B'], ['1', '2']] } },
          { id: 'C1', kind: 'clause', text: 'Back to portrait.' }
        ] }
      ]
    };
    const revA = issueRevision(first, { id: 'A', description: 'Issued' }, new Date('2026-10-01T08:00:00Z'));
    const next = withMarks({
      ...revA,
      sections: [{ ...revA.sections[0], clauses: revA.sections[0].clauses.filter((c) => c.id !== 'D1') }]
    }, { deleted: true });
    const html = buildSpecHtml(sampleProject, next);
    expect(html).toContain('.ls { page: landscape; }');
    expect(html).toContain('@page landscape { size: A4 landscape; @left-middle { content: url("data:image/svg+xml,');
    expect(html).toContain('@page cover { @left-middle { content: url("data:image/svg+xml,');
    // Section title, destMarker, deleted line, and both landscape tables are inside one .ls div; portrait clause outside
    expect(html).toMatch(/<section id="spec_S1"><div class="ls"><a class="dest"[^>]*><\/a><h2>1 Leading landscape<\/h2><div class="cl del">[\s\S]*?Table 1 — First[\s\S]*?Table 2 — Second[\s\S]*?<\/figure><\/div><div class="cl "><span>1\.1<\/span><span>Back to portrait\.<\/span><\/div><\/section>/);
    // Figure inside .ls drops brk, and 12-col landscape table is not wide
    expect(html).not.toContain('<figure class="blk brk"><figcaption>Table 1');
    expect(html).toContain('<figcaption>Table 1 — First</figcaption><table class="tb">');
    // Fixed watermark box omitted; hidden preload imgs present; special chars XML-escaped and ' ( ) percent-encoded
    expect(html).not.toContain('<div class="wm">');
    expect((html.match(/<img src="data:image\/svg\+xml,/g) ?? []).length).toBe(3);
    const urls = [...html.matchAll(/@left-middle \{ content: url\("(data:image\/svg\+xml,[^"]+)"\)/g)].map((m) => m[1]);
    expect(urls.length).toBe(3);
    for (const u of urls) {
      expect(u).not.toMatch(/[()']/);
      const decoded = decodeURIComponent(u.slice('data:image/svg+xml,'.length));
      expect(decoded).toContain('DRAFT &lt;');
      expect(decoded).toContain('&quot;');
      expect(decoded).toContain('&gt;');
      expect(decoded).toContain("font-size='29.6'");
    }
    expect(decodeURIComponent(urls[1].slice('data:image/svg+xml,'.length))).toContain("width='297mm' height='168mm' viewBox='0 0 297 168'");
  });

  it('a page break asked for between two landscape tables holds', () => {
    const table = { rows: [['A', 'B'], ['1', '2']] };
    const d: SpecDoc = { title: 'T', sections: [{ id: 'S1', title: 'Tables', included: true, clauses: [
      { id: 'T1', kind: 'table', text: 'One', landscape: true, breakBefore: true, table },
      { id: 'T2', kind: 'table', text: 'Two', landscape: true, breakBefore: true, table }
    ] }] };
    const html = buildSpecHtml(sampleProject, d);
    expect(html).toContain('<figure class="blk"><figcaption>Table 1');
    expect(html).toContain('<figure class="blk brk"><figcaption>Table 2');
  });
});
