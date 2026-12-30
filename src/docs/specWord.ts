import { ShadingType, AlignmentType, BorderStyle, Bookmark, Document, ImportedXmlComponent, LeaderType, LineRuleType, PageReference, Footer, Header, HeadingLevel, ImageRun, Packer, PageNumber, PageOrientation, Paragraph, SectionType, TabStopType, Table, TableCell, TableLayoutType, TableRow, TextRun, VerticalAlign, WidthType, type ParagraphChild } from 'docx';
import { changeRows, deletedBySection, marksOf, specChanges } from '../model/specRevisions';
import { missingText, slotRuns, specAnchor, specContents, specFields, specRevisionRows, specSetup, specStamp, specView, SPEC_PAPER_MM, type SpecDoc, type SpecLine, type SpecPage, type SpecRun } from '../model/specDoc';
import { tableGrid } from '../model/specTable';
import { headingPt, specStyle } from '../model/specStyle';
import type { Project } from '../types';
import { missingList, specInfoRows, wideTable } from './specReport';
import { fmtDate } from '../util/format';

// Kept apart from specReport.ts so the docx library loads only when the Word file is exported.
/** The specification as a Word file in the built-in format: the cover page (or a title block), the contents with
 * page numbers, then each included section on a new page with numbered clauses on a hanging indent, and the paper, margins, header, footer, logo and
 * watermark of the page setup. Headings use Word's own heading styles, so the engineer can restyle the file or build a table of
 * contents from it. A value the project does not have is written as DATA REQUIRED in bold. */

const INDENT = 850; // twips: where clause text starts, the number hanging before it
const STEP = 480; // twips: one level of indent (items a), b) … and i), ii) …)
const runStyle = (r: SpecRun, more: { bold?: boolean; italics?: boolean; size?: number; shading?: { type: (typeof ShadingType)[keyof typeof ShadingType]; fill: string; color: string } }) => ({
  ...more, ...(r.b ? { bold: true } : {}), ...(r.i ? { italics: true } : {}), ...(r.u ? { underline: {} } : {})
});
const runs = (l: SpecLine, more: { bold?: boolean; italics?: boolean; size?: number; shading?: { type: (typeof ShadingType)[keyof typeof ShadingType]; fill: string; color: string } } = {}) =>
  l.runs.map((r) => ('text' in r ? new TextRun({ text: r.text, ...runStyle(r, more) }) : r.value !== undefined ? new TextRun({ text: r.value, ...runStyle(r, more) }) : new TextRun({ text: missingText(r), bold: true, underline: {} })));

const TWIP = 1440 / 25.4; // twips per mm
const NONE = { style: BorderStyle.NONE, size: 0, color: 'FFFFFF' };
function logoRun(logo: string | undefined, width = 108, height = 36): ImageRun | undefined {
  const m = logo?.match(/^data:image\/(png|jpe?g);base64,([A-Za-z0-9+/=]+)$/);
  if (!m) return undefined;
  const bin = atob(m[2]), bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  return new ImageRun({ type: m[1] === 'png' ? 'png' : 'jpg', data: bytes, transformation: { width, height } });
}
/** A picture of the text at its share of the text width (`wide`, in pixels), its own proportions kept. */
function pictureRun(image: NonNullable<SpecLine['image']>, wide: number): ImageRun | undefined {
  const m = image.src.match(/^data:image\/(png|jpeg);base64,([A-Za-z0-9+/=]+)$/);
  if (!m) return undefined;
  const bin = atob(m[2]), bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  const width = Math.round((wide * image.widthPct) / 100);
  return new ImageRun({ type: m[1] === 'png' ? 'png' : 'jpg', data: bytes, transformation: { width, height: Math.max(1, Math.round((width * image.h) / image.w)) } });
}
/** A header or footer: its three slots as one row of a borderless table (left, centre, right). */
function slotRow(edge: 'header' | 'footer', slots: readonly string[], doc: SpecDoc, project: Project, s: SpecPage): Table {
  const logo = logoRun(s.logo);
  const cell = (text: string, i: number) => {
    const side = ['left', 'center', 'right'][i];
    const children: ParagraphChild[] = logo && s.logoPlace === `${edge}-${side}` ? [logo]
      : slotRuns(text, doc, project).map((r) => ('text' in r ? new TextRun({ text: r.text, size: 16 }) : new TextRun({ children: [r.page === 'page' ? PageNumber.CURRENT : PageNumber.TOTAL_PAGES], size: 16 })));
    return new TableCell({ width: { size: 100 / 3, type: WidthType.PERCENTAGE }, borders: { top: NONE, bottom: NONE, left: NONE, right: NONE }, children: [new Paragraph({ alignment: [AlignmentType.LEFT, AlignmentType.CENTER, AlignmentType.RIGHT][i], children })] });
  };
  return new Table({ width: { size: 100, type: WidthType.PERCENTAGE }, borders: { top: NONE, bottom: NONE, left: NONE, right: NONE, insideHorizontal: NONE, insideVertical: NONE }, rows: [new TableRow({ children: slots.map(cell) })] });
}
/** The watermark, written the way Word writes its own (Design > Watermark): word art across the middle of the
 * page in light grey, behind the text. It sits in the header, so it repeats on every page, and Word's own
 * watermark tools can change or remove it. */
const WORDART = '<v:shapetype id="_x0000_t136" coordsize="21600,21600" o:spt="136" adj="10800" path="m@7,l@8,m@5,21600l@6,21600e"><v:formulas><v:f eqn="sum #0 0 10800"/><v:f eqn="prod #0 2 1"/><v:f eqn="sum 21600 0 @1"/><v:f eqn="sum 0 0 @2"/><v:f eqn="sum 21600 0 @3"/><v:f eqn="if @0 @3 0"/><v:f eqn="if @0 21600 @1"/><v:f eqn="if @0 0 @2"/><v:f eqn="if @0 @4 21600"/><v:f eqn="mid @5 @6"/><v:f eqn="mid @8 @5"/><v:f eqn="mid @7 @8"/><v:f eqn="mid @6 @7"/><v:f eqn="sum @6 0 @5"/></v:formulas><v:path textpathok="t" o:connecttype="custom" o:connectlocs="@9,0;@10,10800;@11,21600;@12,10800" o:connectangles="270,180,90,0"/><v:textpath on="t" fitshape="t"/><v:handles><v:h position="#0,bottomRight" xrange="6629,14971"/></v:handles><o:lock v:ext="edit" text="t" shapetype="t"/></v:shapetype>';
const xmlText = (v: string) => v.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]!));
function watermark(text: string, n = 1): Paragraph {
  const wide = Math.min(460, Math.max(150, text.length * 62)); // points: about the page diagonal for a long word
  const run = ImportedXmlComponent.fromXmlString(`<w:r><w:rPr><w:noProof/></w:rPr><w:pict>${WORDART}<v:shape id="PowerPlusWaterMarkObject${n}" o:spid="_x0000_s205${n}" type="#_x0000_t136" style="position:absolute;margin-left:0;margin-top:0;width:${wide}pt;height:${Math.round(wide / Math.max(2.4, text.length * 0.55))}pt;rotation:320;z-index:-251658752;mso-position-horizontal:center;mso-position-horizontal-relative:margin;mso-position-vertical:center;mso-position-vertical-relative:margin" o:allowincell="f" fillcolor="silver" stroked="f"><v:fill opacity=".5"/><v:textpath style="font-family:&quot;Arial&quot;;font-size:1pt" string="${xmlText(text)}"/></v:shape></w:pict></w:r>`);
  return new Paragraph({ children: [run as unknown as ParagraphChild] }); // a ready-made run: the library has no watermark of its own
}

const ALIGN_MAP = { left: AlignmentType.LEFT, center: AlignmentType.CENTER, right: AlignmentType.RIGHT } as const;
/** Column widths in twips summing exactly to `total`. */
function colTwips(widths: number[], total: number): number[] {
  const out = widths.map((w) => Math.max(1, Math.round((w / 100) * total)));
  const diff = total - out.reduce((a, b) => a + b, 0);
  if (diff !== 0) out[out.length - 1] = Math.max(1, out[out.length - 1] + diff);
  return out;
}

export function buildSpecDocx(project: Project, doc: SpecDoc): Document {
  const v = specView(doc, project), missing = missingList(v), setup = specSetup(doc, project), st = specStyle(doc);
  const hp = (pt: number) => Math.round(pt * 2);
  const bodySize = st.textPt !== undefined ? hp(st.textPt) : 21;
  const smallSize = st.textPt !== undefined ? hp(st.textPt - 1.5) : 18;
  const contentsL1 = st.textPt !== undefined ? hp(st.textPt) : 21;
  const contentsL2 = st.textPt !== undefined ? hp(st.textPt - 1) : 19;
  const h1Size = st.textPt !== undefined ? hp(st.textPt + 3.5) : 28;
  const secHeadSize = st.textPt !== undefined ? hp(st.textPt + 2.5) : 26;
  const headPt = headingPt(st);
  const h2Size = headPt !== undefined ? hp(headPt) : 22;
  const h3Size = headPt !== undefined ? hp(headPt - 0.5) : 21;
  const indent = st.noMm !== undefined ? Math.round(st.noMm * TWIP) : INDENT;
  const capTitle = st.title === 'capitals-line';
  const titleBorder = { bottom: { style: BorderStyle.SINGLE, size: 6, color: '000000', space: 4 } };
  const headShade = st.tableHead === 'grey' ? { shading: { type: ShadingType.CLEAR, fill: 'D9D9D9', color: 'auto' } } : {};
  const [w, h] = SPEC_PAPER_MM[setup.paper], m = setup.marginsMm;
  const fields = new Map(specFields(project, doc).map((f) => [f.key, f.value]));
  const textWideOf = (ls: boolean) => Math.round(((ls ? h : w) - m.left - m.right) * TWIP);
  const textWide = textWideOf(setup.landscape);
  const infoLines = (rows: [string, string][], after: number) => rows.map(([k, x], i) => new Paragraph({ tabStops: [{ type: TabStopType.LEFT, position: 2600 }], spacing: { after: i === rows.length - 1 ? after : 0 }, children: [new TextRun({ text: `${k}\t`, bold: true }), new TextRun(x)] }));
  const parts: { landscape: boolean; children: (Paragraph | Table)[] }[] = [{ landscape: setup.landscape, children: [] }];
  const curPart = () => parts[parts.length - 1];
  const body = parts[0].children;
  const wantLandscape = (ls: boolean) => {
    if (curPart().landscape === ls) return;
    if (curPart().children.length === 0) { curPart().landscape = ls; return; }
    parts.push({ landscape: ls, children: [] });
  };
  if (setup.cover.on) {
    const c = setup.cover, logo = c.logo ? logoRun(setup.logo, 180, 60) : undefined;
    const revs = c.revisions ? specRevisionRows(project, doc) : [];
    const line = { style: BorderStyle.SINGLE, size: 4, color: '000000' }, box = { top: line, bottom: line, left: line, right: line };
    const cell = (text: string, bold = false) => new TableCell({ borders: box, ...(bold ? headShade : {}), children: [new Paragraph({ children: [new TextRun({ text, bold, size: 18 })] })] });
    body.push(
      new Paragraph({ tabStops: [{ type: TabStopType.RIGHT, position: textWide }], border: { bottom: { style: BorderStyle.SINGLE, size: 12, color: '000000', space: 6 } }, children: [...(logo ? [logo] : []), new TextRun({ text: `\t${fields.get('party.consultant') ?? ''}`, bold: true, size: 22 })] }),
      new Paragraph({ spacing: { before: 3600 }, children: [new TextRun({ text: (fields.get('doc.status') ?? '').toUpperCase(), size: 18, characterSpacing: 40 })] }),
      new Paragraph({ heading: HeadingLevel.TITLE, children: [new TextRun(doc.title)] }),
      new Paragraph({ children: [new TextRun({ text: project.name, size: 28 })] }),
      new Paragraph({ spacing: { after: 1800 }, children: [new TextRun([fields.get('doc.number'), specStamp(doc, project)].filter(Boolean).join(' · '))] }),
      ...infoLines(specInfoRows(doc, project, { number: false, parties: c.parties, details: c.details }), 300)
    );
    if (revs.length) body.push(new Table({ width: { size: 100, type: WidthType.PERCENTAGE }, rows: [
      new TableRow({ tableHeader: true, children: ['Rev', 'Date', 'Description', 'By'].map((x) => cell(x, true)) }),
      ...revs.map((r) => new TableRow({ children: [cell(r.id), cell(fmtDate(r.date)), cell(r.description), cell(r.by)] }))
    ] }));
    if (c.note) body.push(new Paragraph({ spacing: { before: 300 }, children: [new TextRun({ text: c.note, size: 18 })] }));
  } else {
    const info = specInfoRows(doc, project);
    body.push(
      new Paragraph({ heading: HeadingLevel.TITLE, children: [new TextRun(doc.title)] }),
      new Paragraph({ children: [new TextRun({ text: `${project.name} · ${specStamp(doc, project)}` })], spacing: { after: info.length ? 120 : 300 } }),
      ...infoLines(info, 300)
    );
  }
  const entries = setup.contents.on ? specContents(v, setup.contents.headings) : [];
  if (entries.length) {
    body.push(new Paragraph({ pageBreakBefore: setup.cover.on, ...(capTitle ? { border: titleBorder } : {}), children: [new TextRun({ text: 'Contents', bold: true, size: secHeadSize, ...(capTitle ? { allCaps: true } : {}) })], spacing: { after: 120 } }));
    // The page number is a Word field: Word fills it in when the file is opened (it asks to update the fields).
    for (const e of entries) body.push(new Paragraph({
      indent: { left: e.level === 2 ? INDENT : 0 }, tabStops: [{ type: TabStopType.LEFT, position: INDENT + (e.level === 2 ? INDENT : 0) }, { type: TabStopType.RIGHT, position: textWide, leader: LeaderType.DOT }],
      children: [new TextRun({ text: `${e.no}\t${e.title}`, size: e.level === 2 ? contentsL2 : contentsL1 }), ...(setup.contents.pageNumbers ? [new TextRun('\t'), new PageReference(e.id)] : [])]
    }));
  }
  if (missing.length) {
    body.push(new Paragraph({ pageBreakBefore: setup.cover.on && !entries.length, spacing: { before: 300 }, children: [new TextRun({ text: 'DATA REQUIRED', bold: true }), new TextRun(` — the project has no value for: ${missing.map((x) => `${x.label} (${x.clauses.join(', ')})`).join('; ')}.`)] }));
  }
  const brokenClauses = [...new Set(v.broken.map((x) => x.clauseNo || `section ${x.sectionNo}`))];
  if (brokenClauses.length) {
    body.push(new Paragraph({ pageBreakBefore: setup.cover.on && !entries.length && !missing.length, spacing: { before: 300 }, children: [new TextRun({ text: 'REFERENCE REQUIRED', bold: true }), new TextRun(` — a clause it refers to is not in this specification: ${brokenClauses.join(', ')}.`)] }));
  }
  const marked = setup.contents.on && setup.contents.headings;
  // What changed against the revision before, shown as chosen: grey shading (highlight), a box round the line (Word
  // has no cloud border), the revision mark after the line, the deleted words struck through.
  const ch = specChanges(doc, project), mk = marksOf(doc), on = ch.base !== undefined, gone = on && mk.deleted ? deletedBySection(ch) : undefined;
  const edge = { style: BorderStyle.SINGLE, size: 8, color: '000000', space: 2 };
  const shade = { shading: { type: ShadingType.CLEAR, fill: 'D9D9D9', color: 'auto' } };
  const marks = (changed: boolean) => {
    const hit = on && changed;
    return { hit, run: hit && mk.highlight ? shade : {}, para: hit && mk.cloud ? { border: { top: edge, bottom: edge, left: edge, right: edge } } : {}, tail: hit && mk.triangle ? [new TextRun({ text: `  △${ch.rev}`, bold: true, size: 16 })] : [] };
  };
  const struck = (sectionId: string, after: string) => { for (const l of gone?.get(sectionId)?.get(after) ?? []) curPart().children.push(new Paragraph({ indent: { left: indent + (l.level ?? 0) * STEP }, spacing: { after: 100 }, children: [new TextRun({ text: l.text.replace(/\{\{\s*([^}\s]+)\s*\}\}/g, (_, k: string) => fields.get(k) ?? k) || (l.kind === 'table' ? 'Table' : 'Picture'), strike: true }), ...(mk.triangle ? [new TextRun({ text: `  △${ch.rev}`, bold: true, size: 16 })] : [])] })); };
  if (on && mk.list) {
    const rows = changeRows(doc, v, ch, project), line = { style: BorderStyle.SINGLE, size: 4, color: '000000' }, box = { top: line, bottom: line, left: line, right: line };
    const cell = (text: string, bold = false) => new TableCell({ borders: box, ...(bold ? headShade : {}), margins: { top: 40, bottom: 40, left: 90, right: 90 }, children: [new Paragraph({ children: [new TextRun({ text, bold, size: 18 })] })] });
    body.push(new Paragraph({ pageBreakBefore: true, spacing: { after: 80 }, ...(capTitle ? { border: titleBorder } : {}), children: [new TextRun({ text: `Changes in revision ${ch.rev}${ch.issued ? '' : ' (draft)'}`, bold: true, size: secHeadSize, ...(capTitle ? { allCaps: true } : {}) })] }),
      new Paragraph({ spacing: { after: 160 }, children: [new TextRun({ text: `Compared with revision ${ch.base}.`, size: 18 })] }));
    if (rows.length) body.push(new Table({ width: { size: 100, type: WidthType.PERCENTAGE }, rows: [new TableRow({ tableHeader: true, children: ['Clause', 'Change', 'Text'].map((x) => cell(x, true)) }), ...rows.map((r) => new TableRow({ children: [cell(r.ref), cell(r.what), cell(r.text)] }))] }));
    else body.push(new Paragraph({ children: [new TextRun('No changes.')] }));
  }
  for (const b of v.blocks) {
    const fresh = ch.newSections.has(b.id), hm = marks(fresh || ch.titles.has(b.id));
    const numTitle = capTitle && !b.appendix;
    const startsLs = !!b.lines[0]?.landscape;
    wantLandscape(startsLs ? true : setup.landscape);
    const secAtTop = curPart().children.length === 0;
    curPart().children.push(new Paragraph({
      heading: HeadingLevel.HEADING_1, ...(secAtTop ? {} : { pageBreakBefore: true }),
      ...(numTitle ? { indent: { left: indent, hanging: indent }, tabStops: [{ type: TabStopType.LEFT, position: indent }] } : {}),
      ...hm.para,
      children: [new Bookmark({ id: specAnchor(b.id), children: [new TextRun({ text: numTitle ? `${b.no}\t${b.title}` : b.heading, ...hm.run })] }), ...hm.tail]
    }));
    struck(b.id, '');
    for (let li = 0; li < b.lines.length; li++) {
      const l = b.lines[li];
      const wantLs = l.landscape ? true : setup.landscape;
      wantLandscape(wantLs);
      const lineAtTop = curPart().children.length === 0;
      const partWide = textWideOf(wantLs);
      const brk = l.breakBefore && (!l.landscape || b.lines[li - 1]?.landscape) && !lineAtTop ? { pageBreakBefore: true } : {}, m = marks(!fresh && ch.lines.has(l.id));
      const out = curPart().children;
      if (l.table || l.image) {
        const caption = (before: number, after: number) => new Paragraph({ ...(l.table ? brk : {}), keepNext: !!l.table, indent: { left: indent }, spacing: { before, after }, children: [new TextRun({ text: l.label ?? '', bold: true, size: smallSize, ...m.run }), ...(l.runs.some((r) => !('text' in r) || r.text.trim()) ? [new TextRun({ text: ' — ', bold: true, size: smallSize }), ...runs(l, { bold: true, size: smallSize, ...m.run })] : []), ...m.tail] });
        if (l.table) {
          const t = l.table, wide = wideTable(t.rows, !!l.landscape), side = wide ? 50 : 90, tblWide = partWide - indent;
          const line = { style: BorderStyle.SINGLE, size: 4, color: '000000' }, box = { top: line, bottom: line, left: line, right: line };
          let tableEl: Table;
          if (l.live) {
            tableEl = new Table({
              width: { size: tblWide, type: WidthType.DXA }, indent: { size: indent, type: WidthType.DXA },
              rows: t.rows.map((cells, i) => new TableRow({ tableHeader: t.header && i === 0, cantSplit: true, children: cells.map((c) => new TableCell({ borders: box, ...(t.header && i === 0 ? headShade : {}), margins: { top: 40, bottom: 40, left: side, right: side }, children: [new Paragraph({ children: [new TextRun({ text: c, size: wide ? 13 : smallSize, bold: (t.header && i === 0) || !!l.live?.missing })] })] })) }))
            });
          } else {
            const grid = tableGrid(t), nc = t.rows[0]?.length ?? 1;
            const twips = t.widths ? colTwips(t.widths, tblWide) : undefined;
            const tableRows = grid.map((cells, i) => new TableRow({
              tableHeader: t.header && i === 0, cantSplit: true,
              children: cells.map((cell) => {
                const isHead = t.header && i === 0, merged = cell.rs > 1 || cell.cs > 1;
                const cellW = twips ? twips.slice(cell.c, cell.c + cell.cs).reduce((a, x) => a + x, 0) : undefined;
                const align = cell.align ? ALIGN_MAP[cell.align] : undefined;
                return new TableCell({
                  borders: box,
                  ...(isHead ? headShade : {}),
                  ...(cell.cs > 1 ? { columnSpan: cell.cs } : {}),
                  ...(cell.rs > 1 ? { rowSpan: cell.rs } : {}),
                  ...(merged ? { verticalAlign: VerticalAlign.CENTER } : {}),
                  ...(cellW !== undefined ? { width: { size: cellW, type: WidthType.DXA } } : {}),
                  margins: { top: 40, bottom: 40, left: side, right: side },
                  children: [new Paragraph({ ...(align ? { alignment: align } : {}), children: [new TextRun({ text: cell.text, size: wide ? 13 : smallSize, bold: isHead || !!cell.b })] })]
                });
              })
            }));
            if (t.note?.trim()) {
              tableRows.push(new TableRow({
                cantSplit: true,
                children: [new TableCell({
                  borders: box,
                  ...(nc > 1 ? { columnSpan: nc } : {}),
                  ...(twips ? { width: { size: tblWide, type: WidthType.DXA } } : {}),
                  margins: { top: 40, bottom: 40, left: side, right: side },
                  children: [new Paragraph({ children: [new TextRun({ text: t.note, size: wide ? 13 : smallSize })] })]
                })]
              }));
            }
            tableEl = new Table({
              width: { size: tblWide, type: WidthType.DXA }, indent: { size: indent, type: WidthType.DXA },
              // The library counts the columns by the cells of a row, too few where cells are merged.
              ...(twips ? { layout: TableLayoutType.FIXED, columnWidths: twips } : t.merges ? { columnWidths: Array<number>(nc).fill(100) } : {}),
              rows: tableRows
            });
          }
          out.push(caption(120, 60), tableEl, new Paragraph({ spacing: { after: 60 }, children: [] }));
        } else {
          const pic = pictureRun(l.image!, (partWide - indent) / 15); // 15 twips to a pixel
          if (pic) out.push(new Paragraph({ ...brk, keepNext: true, indent: { left: indent }, spacing: { before: 120 }, children: [pic] }));
          out.push(caption(40, 160));
        }
        if ((gone?.get(b.id)?.get(l.id)?.length ?? 0) > 0) {
          if (l.landscape && !b.lines[li + 1]?.landscape) wantLandscape(setup.landscape);
          struck(b.id, l.id);
        }
        continue;
      }
      const left = indent + (l.kind === 'heading' ? 0 : l.level * STEP), hang = l.level ? STEP : indent; // an item's letter hangs in a narrower column
      if (l.kind === 'heading') out.push(new Paragraph({ ...brk, ...m.para, heading: l.level ? HeadingLevel.HEADING_3 : HeadingLevel.HEADING_2, tabStops: [{ type: TabStopType.LEFT, position: indent }], children: marked ? [new Bookmark({ id: specAnchor(b.id, l.id), children: [new TextRun(`${l.no}\t`), ...runs(l, m.run)] }), ...m.tail] : [new TextRun(`${l.no}\t`), ...runs(l, m.run), ...m.tail] }));
      else if (l.kind === 'note') out.push(new Paragraph({ ...brk, ...m.para, indent: { left }, spacing: { after: 100 }, ...(l.justify ? { alignment: AlignmentType.JUSTIFIED } : {}), children: [...runs(l, { italics: true, ...m.run }), ...m.tail] }));
      else out.push(new Paragraph({ ...brk, ...m.para, indent: { left, hanging: hang }, tabStops: [{ type: TabStopType.LEFT, position: left }], spacing: { after: 100 }, alignment: l.justify ? AlignmentType.JUSTIFIED : AlignmentType.LEFT, children: [new TextRun(`${l.no}\t`), ...runs(l, m.run), ...m.tail] }));
      struck(b.id, l.id);
    }
  }
  const mark = (n: number) => (setup.watermark ? [watermark(setup.watermark, n)] : []); // one shape per header, as Word numbers its own
  const pageOf = (ls: boolean) => ({ size: { width: Math.round(w * TWIP), height: Math.round(h * TWIP), orientation: ls ? PageOrientation.LANDSCAPE : PageOrientation.PORTRAIT }, margin: { top: Math.round(m.top * TWIP), right: Math.round(m.right * TWIP), bottom: Math.round(m.bottom * TWIP), left: Math.round(m.left * TWIP) } });
  return new Document({
    features: { updateFields: setup.contents.on && setup.contents.pageNumbers }, // Word then fills in the contents page numbers
    creator: 'LV Design Studio', title: `${project.name} — ${doc.title}`,
    // Black headings (Word's own are blue): the specification prints black-and-white.
    styles: {
      default: { document: { run: { font: st.font ?? 'Arial', size: bodySize }, ...(st.line !== undefined ? { paragraph: { spacing: { line: Math.round(240 * st.line / 1.15), lineRule: LineRuleType.AUTO } } } : {}) } },
      paragraphStyles: [
        { id: 'Title', name: 'Title', basedOn: 'Normal', next: 'Normal', quickFormat: true, run: { size: 40, bold: true, color: '000000' }, paragraph: { spacing: { after: 80 } } },
        { id: 'Heading1', name: 'Heading 1', basedOn: 'Normal', next: 'Normal', quickFormat: true, run: { size: h1Size, bold: true, color: '000000', ...(capTitle ? { allCaps: true } : {}) }, paragraph: { spacing: { after: 160 }, ...(capTitle ? { border: titleBorder } : {}) } },
        { id: 'Heading3', name: 'Heading 3', basedOn: 'Normal', next: 'Normal', quickFormat: true, run: { size: h3Size, bold: true, color: '000000' }, paragraph: { spacing: { before: 140, after: 60 } } },
        { id: 'Heading2', name: 'Heading 2', basedOn: 'Normal', next: 'Normal', quickFormat: true, run: { size: h2Size, bold: true, color: '000000' }, paragraph: { spacing: { before: 200, after: 80 } } }
      ]
    },
    sections: parts.map((part, pi) => (pi === 0 ? {
      // Word swaps width and height itself for landscape.
      properties: { titlePage: setup.cover.on, page: pageOf(part.landscape) },
      // The cover carries no header or footer (only the watermark).
      headers: { default: new Header({ children: [slotRow('header', setup.header, doc, project, setup), ...mark(1)] }), ...(setup.cover.on ? { first: new Header({ children: [new Paragraph({}), ...mark(2)] }) } : {}) },
      footers: { default: new Footer({ children: [slotRow('footer', setup.footer, doc, project, setup)] }), ...(setup.cover.on ? { first: new Footer({ children: [new Paragraph({})] }) } : {}) },
      children: part.children
    } : {
      properties: { type: SectionType.NEXT_PAGE, page: pageOf(part.landscape) },
      children: part.children
    }))
  });
}

export async function specDocxBytes(project: Project, doc: SpecDoc): Promise<Uint8Array> {
  return new Uint8Array(await (await Packer.toBlob(buildSpecDocx(project, doc))).arrayBuffer());
}
