import { changeRows, deletedBySection, marksOf, specChanges } from '../model/specRevisions';
import { captionText, lineText, missingText, slotRuns, specAnchor, specContents, specFields, specRevisionRows, specSetup, specStamp, specView, SPEC_PAPER_MM, SPEC_PARTIES, type SpecDoc, type SpecLine, type SpecPage, type SpecRun, type SpecStyle, type SpecView } from '../model/specDoc';
import { tableGrid, type GridCell } from '../model/specTable';
import { cleanStyle, headingPt, specStyle } from '../model/specStyle';
import type { Project } from '../types';
import { cssImage, cssStr } from './printDoc';
import { destMarker } from './outline';
import { esc } from './report';
import { fmtDate } from '../util/format';
import type { PdfPage } from '../util/files';

/** The specification as a printable document (black-and-white) on the paper, margins, header, footer, logo and
 * watermark of its page setup: the cover page (or, without one, a title block with the document information),
 * the contents page with page numbers, then every included section with its numbered clauses. Values from the project are printed as plain
 * text; a value the project does not have prints as DATA REQUIRED in bold, so it cannot be missed. */

const CSS = `
  body { font: 10.5pt/1.5 Arial, sans-serif; color: #000; margin: 0; }
  header { border-bottom: 2px solid #000; padding-bottom: 6px; margin-bottom: 10px; }
  h1 { font-size: 18pt; margin: 0 0 2px; } h2 { font-size: 13pt; margin: 18px 0 6px; break-after: avoid; } h3 { font-size: 10.5pt; margin: 10px 0 2px; break-after: avoid; }
  .meta { font-size: 9pt; }
  ol.contents { list-style: none; padding: 0; margin: 6px 0 0; } ol.contents li { display: grid; grid-template-columns: 34px 1fr auto; gap: 6px; padding: 2px 0; }
  ol.contents li.l2 { padding-left: 34px; grid-template-columns: 40px 1fr auto; font-size: 9.5pt; }
  ol.contents .dots { border-bottom: 0.5pt dotted #000; margin-bottom: 3px; } ol.contents li > span:nth-child(2) { display: flex; gap: 6px; } ol.contents li > span:nth-child(2) i { flex: 1; font-style: normal; }
  a.dest { display: block; height: 0; }
  .cl, figure.blk, h2 { position: relative; }
  .chg.cld { background-clip: padding-box; }
  .chg { background: rgb(0 0 0 / 0.12); -webkit-print-color-adjust: exact; print-color-adjust: exact; }
  .cld { border: 12px solid transparent; border-image: url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='288' height='288' viewBox='0 0 36 36' fill='none' stroke='black' stroke-width='1'%3E%3Cpath d='M12 10A6 6 0 0 1 24 10M12 26A6 6 0 0 0 24 26M10 12A6 6 0 0 0 10 24M26 12A6 6 0 0 1 26 24M10 12A5 5 0 1 1 12 10M24 10A5 5 0 1 1 26 12M26 24A5 5 0 1 1 24 26M12 26A5 5 0 1 1 10 24'/%3E%3C/svg%3E") 96 / 12px / 5px round; }
  .cl.cld, figure.blk.cld { margin-top: 7px; margin-bottom: 11px; }
  svg.rv { position: absolute; right: 0; top: 0; width: 6.5mm; height: 5.7mm; } .cl:has(svg.rv), h2:has(svg.rv), figure.blk:has(svg.rv) figcaption { padding-right: 8mm; } figure.blk figcaption { position: relative; }
  .cl.del s { text-decoration: line-through; }
  figure.blk { margin: 8px 0 10px 46px; } figure.blk.brk { break-before: page; } figure.blk.pic { break-inside: avoid; }
  figure.blk figcaption { font-size: 9pt; font-weight: 700; margin: 0 0 3px; } figure.blk.pic figcaption { margin: 3px 0 0; }
  figure.blk img { display: block; height: auto; }
  table.tb { border-collapse: collapse; width: 100%; font-size: 9pt; } table.tb th, table.tb td { border: 0.4pt solid #000; padding: 1.2mm 1.8mm; text-align: left; vertical-align: middle; } table.tb th { text-align: center; }
  table.tb.wide { font-size: 6.5pt; } table.tb.wide th, table.tb.wide td { padding: 0.8mm 0.9mm; }
  table.tb thead { display: table-header-group; } table.tb tr { break-inside: avoid; }
  @page cover { margin: 18mm; @top-left { content: none; } @top-center { content: none; } @top-right { content: none; } @bottom-left { content: none; } @bottom-center { content: none; } @bottom-right { content: none; } }
  .cover { page: cover; display: flex; flex-direction: column; }
  .cover .ctop { display: flex; justify-content: space-between; align-items: flex-end; gap: 10mm; border-bottom: 1.2pt solid #000; padding-bottom: 4mm; min-height: 20mm; font-size: 11pt; font-weight: 700; }
  .cover .ctop img { height: 18mm; width: auto; max-width: 70mm; object-fit: contain; object-position: left bottom; }
  .cover .cmid { flex: 1; display: flex; flex-direction: column; justify-content: center; }
  .cover .k { font-size: 9pt; letter-spacing: .2em; text-transform: uppercase; }
  .cover h1 { font-size: 26pt; margin: 3mm 0 2mm; } .cover .pn { font-size: 14pt; margin-bottom: 3mm; }
  table.rev { border-collapse: collapse; width: 100%; font-size: 9pt; margin-top: 6mm; } table.rev th, table.rev td { border: 0.4pt solid #000; padding: 1.4mm 2mm; text-align: left; vertical-align: middle; } table.rev th { text-align: center; } .cover table.rev td:nth-child(1), .cover table.rev td:nth-child(2) { text-align: center; white-space: nowrap; }
  .cnote { font-size: 9pt; margin-top: 5mm; }
  .cl { display: grid; grid-template-columns: 46px 1fr; gap: 4px; margin: 3px 0; break-inside: avoid; }
  .cl.h { font-weight: 700; margin-top: 10px; break-after: avoid; } .cl.n { font-style: italic; }
  .cl.l1 { margin-left: 46px; grid-template-columns: 28px 1fr; } .cl.l2 { margin-left: 74px; grid-template-columns: 28px 1fr; }
  .cl.h.l1 { margin-left: 0; grid-template-columns: 46px 1fr; font-size: 10pt; margin-top: 6px; } .cl.brk { break-before: page; } .cl.j > span:last-child { text-align: justify; }
  .req { font-weight: 700; text-decoration: underline; }
  .missing { border: 1px solid #000; padding: 6px 8px; margin: 10px 0; font-size: 9pt; }
  section { break-before: page; } section.first { break-before: auto; }
  table.info { border-collapse: collapse; margin: 8px 0 4px; font-size: 9.5pt; } table.info td { padding: 2px 14px 2px 0; vertical-align: top; } table.info td:first-child { font-weight: 700; }
  .wm { position: fixed; top: 0; bottom: 0; left: 0; right: 0; display: flex; align-items: center; justify-content: center; z-index: -1; }
  .wm span { transform: rotate(-40deg); font-size: 84pt; font-weight: 700; letter-spacing: .08em; white-space: nowrap; opacity: 0.1; }`;

const cssNum = (v: number): string => String(Number(v.toFixed(3)));

/** Extra CSS rules for the document's chosen style; empty string when no style is set. */
export function styleCss(s: SpecStyle): string {
  const c = cleanStyle(s);
  if (!Object.keys(c).length) return '';
  const out: string[] = [];
  const body: string[] = [];
  if (c.font) body.push(`font-family: "${c.font}", Arial, sans-serif;`);
  if (c.textPt !== undefined) body.push(`font-size: ${cssNum(c.textPt)}pt;`);
  if (c.line !== undefined) body.push(`line-height: ${cssNum(c.line)};`);
  if (body.length) out.push(`body { ${body.join(' ')} }`);
  if (c.textPt !== undefined) {
    out.push(`figure.blk figcaption, table.tb:not(.wide) { font-size: ${cssNum(c.textPt - 1.5)}pt; }`);
    out.push(`ol.contents li.l2, table.info { font-size: ${cssNum(c.textPt - 1)}pt; }`);
    out.push(`h2 { font-size: ${cssNum(c.textPt + 2.5)}pt; }`);
  }
  const head = headingPt(c);
  if (head !== undefined) out.push(`.cl.h { font-size: ${cssNum(head)}pt; }`, `.cl.h.l1 { font-size: ${cssNum(head - 0.5)}pt; }`);
  if (c.title === 'capitals-line') {
    out.push('h2 { text-transform: uppercase; letter-spacing: .03em; margin-bottom: 3mm; }');
    out.push('h2:not(.cld) { border-bottom: 0.75pt solid #000; padding-bottom: 2mm; }');
    out.push(`h2.sn { display: grid; grid-template-columns: ${c.noMm !== undefined ? `${cssNum(c.noMm)}mm` : '46px'} 1fr; gap: 4px; }`);
  }
  if (c.noMm !== undefined) {
    const w = `${cssNum(c.noMm)}mm`;
    out.push(`.cl, .cl.h.l1 { grid-template-columns: ${w} 1fr; }`);
    out.push(`.cl.l1 { margin-left: ${w}; }`);
    out.push(`.cl.l2 { margin-left: calc(${w} + 28px); }`);
    out.push(`figure.blk { margin-left: calc(${w} + 4px); }`); // 4px: the gap before the clause text, so a table starts in line with it
  }
  if (c.tableHead === 'grey') out.push('table.tb th, table.rev th { background: #d9d9d9; -webkit-print-color-adjust: exact; print-color-adjust: exact; }');
  return `\n  ${out.join('\n  ')}`;
}

/** Encodes a centred diagonal watermark SVG for a CSS `@page` margin box (used when a document mixes portrait and landscape pages). */
function watermarkSvgUrl(text: string, w: number, h: number): string {
  const sw = cssNum(w), sh = cssNum(h), cx = cssNum(w / 2), cy = cssNum(h / 2);
  const svg = `<svg xmlns='http://www.w3.org/2000/svg' width='${sw}mm' height='${sh}mm' viewBox='0 0 ${sw} ${sh}'><text x='${cx}' y='${cy}' text-anchor='middle' dominant-baseline='central' font-family='Arial, sans-serif' font-size='29.6' font-weight='700' letter-spacing='2.4' fill='#000' fill-opacity='0.1' transform='rotate(-40 ${cx} ${cy})'>${esc(text)}</text></svg>`;
  const enc = encodeURIComponent(svg).replace(/[()']/g, (c) => `%${c.charCodeAt(0).toString(16).toUpperCase()}`);
  return `data:image/svg+xml,${enc}`;
}

/** The @page rule: paper, margins, and the three header and three footer boxes (text, page numbers or the logo). */
function pageCss(doc: SpecDoc, project: Project, s: SpecPage, font?: string, wmUrl?: string): string {
  const logo = cssImage(s.logo);
  const boxFont = font ? `"${font}", Arial, sans-serif` : 'Arial, sans-serif';
  const box = (where: 'top' | 'bottom', i: number, text: string) => {
    const side = ['left', 'center', 'right'][i], edge = where === 'top' ? 'header' : 'footer';
    const line = where === 'top' ? 'vertical-align: bottom; padding-bottom: 2mm; border-bottom: 0.4pt solid #000;' : 'vertical-align: top; padding-top: 2mm; border-top: 0.4pt solid #000;';
    if (logo && s.logoPlace === `${edge}-${side}`) return `@${where}-${side} { content: ""; width: 45mm; background: url("${logo}") no-repeat ${side} ${where === 'top' ? 'bottom 2mm' : 'top 2mm'} / auto 9mm; ${line} }`;
    const content = slotRuns(text, doc, project).map((r) => ('text' in r ? cssStr(r.text) : `counter(${r.page})`)).join(' ') || '""';
    return `@${where}-${side} { content: ${content}; font: 8pt ${boxFont}; color: #000; ${line} }`;
  };
  const m = s.marginsMm;
  const wm = wmUrl ? `\n  @left-middle { content: url("${wmUrl}"); text-align: left; vertical-align: middle; }` : '';
  return `@page { size: ${s.paper} ${s.landscape ? 'landscape' : 'portrait'}; margin: ${m.top}mm ${m.right}mm ${m.bottom}mm ${m.left}mm;
  ${s.header.map((x, i) => box('top', i, x)).join('\n  ')}
  ${s.footer.map((x, i) => box('bottom', i, x)).join('\n  ')}${wm}
}`;
}
/** How the PDF is printed: the paper of the page setup, the document's own header, footer and page numbers. */
export function specPdfPage(project: Project, doc: SpecDoc): PdfPage {
  const s = specSetup(doc, project);
  return {
    pageSize: s.paper === 'A3' ? (s.landscape ? 'A3' : 'A3 portrait') : 'A4', landscape: s.landscape, cssPages: true, selfNumbered: true,
    // The contents page numbers: printed once to see where each section lands, then again with the numbers.
    ...(s.contents.on && s.contents.pageNumbers ? { paginate: (pages: Record<string, number>) => buildSpecHtml(project, doc, pages) } : {})
  };
}
/** The document information that has a value: number, status, the parties and the engineer's own details. */
export function specInfoRows(doc: SpecDoc, project: Project, show: { number?: boolean; parties?: boolean; details?: boolean } = {}): [string, string][] {
  const keys = new Set([...(show.number === false ? [] : ['doc.number', 'doc.status']), ...(show.parties === false ? [] : SPEC_PARTIES.map((x) => `party.${x.key}`))]);
  return specFields(project, doc).filter((f) => f.value !== undefined && (keys.has(f.key) || (show.details !== false && f.key.startsWith('detail.')))).map((f) => [f.label, f.value!]);
}

const styleHtml = (s: string, r: SpecRun) => { let out = s; if (r.u) out = `<u>${out}</u>`; if (r.i) out = `<i>${out}</i>`; if (r.b) out = `<b>${out}</b>`; return out; };
const lineHtml = (l: SpecLine) => l.runs.map((r) => ('text' in r ? styleHtml(esc(r.text), r) : r.value !== undefined ? styleHtml(esc(r.value), r) : `<span class="req">${esc(missingText(r))}</span>`)).join('');
/** Fields with no value, each once, with the clauses that use it. */
export function missingList(v: SpecView): { label: string; clauses: string[] }[] {
  const by = new Map<string, string[]>();
  for (const m of v.missing) by.set(m.label, [...(by.get(m.label) ?? []), m.clauseNo || `section ${m.sectionNo}`]);
  return [...by].map(([label, clauses]) => ({ label, clauses }));
}
/** A table of many columns (a live cable schedule) prints smaller, so it stays within the page. */
export const wideTable = (rows: string[][], landscape = false): boolean => (rows[0]?.length ?? 0) > (landscape ? 14 : 10);
/** A table or a picture of the text, with its numbered caption (above a table, under a picture). A picture that is
 * not a plain PNG or JPEG is left out, its caption kept. */
function blockHtml(l: SpecLine, mark = { cls: '', tri: '' }, prev?: SpecLine): string {
  const cap = lineHtml(l), caption = `<figcaption>${mark.tri}${esc(l.label ?? '')}${cap.trim() ? ` — ${cap}` : ''}</figcaption>`, 
    // The first table of a landscape page starts that page by itself; a page break asked for between two such tables holds.
    brk = `${l.breakBefore && (!l.landscape || prev?.landscape) ? ' brk' : ''}${mark.cls}`;
  if (l.table) {
    const wide = wideTable(l.table.rows, !!l.landscape) ? ' wide' : '';
    if (l.live) {
      const row = (cells: string[], tag: 'th' | 'td') => `<tr>${cells.map((c) => `<${tag}>${l.live?.missing ? `<span class="req">${esc(c)}</span>` : esc(c)}</${tag}>`).join('')}</tr>`;
      const [head, ...rest] = l.table.rows;
      return `<figure class="blk${brk}">${caption}<table class="tb${wide}">${l.table.header ? `<thead>${row(head, 'th')}</thead>` : ''}<tbody>${(l.table.header ? rest : l.table.rows).map((x) => row(x, 'td')).join('')}</tbody></table></figure>`;
    }
    const grid = tableGrid(l.table), nc = l.table.rows[0]?.length ?? 1, hasW = !!l.table.widths?.length;
    const colgroup = hasW ? `<colgroup>${l.table.widths!.map((w) => `<col style="width: ${w}%">`).join('')}</colgroup>` : '';
    const tblStyle = hasW ? ' style="table-layout: fixed"' : '';
    const row = (cells: GridCell[], tag: 'th' | 'td') => `<tr>${cells.map((c) => {
      const rs = c.rs > 1 ? ` rowspan="${c.rs}"` : '', cs = c.cs > 1 ? ` colspan="${c.cs}"` : '';
      const styles: string[] = [];
      if (c.align && c.align !== (tag === 'th' ? 'center' : 'left')) styles.push(`text-align: ${c.align}`);
      if (c.b && tag === 'td') styles.push('font-weight: 700');
      const style = styles.length ? ` style="${styles.join('; ')}"` : '';
      return `<${tag}${rs}${cs}${style}>${esc(c.text)}</${tag}>`;
    }).join('')}</tr>`;
    const note = l.table.note?.trim() ? l.table.note : undefined;
    const noteRow = note ? `<tr style="break-before: avoid"><td${nc > 1 ? ` colspan="${nc}"` : ''}>${esc(note)}</td></tr>` : '';
    const [head, ...rest] = grid;
    return `<figure class="blk${brk}">${caption}<table class="tb${wide}"${tblStyle}>${colgroup}${l.table.header && head ? `<thead>${row(head, 'th')}</thead>` : ''}<tbody>${(l.table.header ? rest : grid).map((x) => row(x, 'td')).join('')}${noteRow}</tbody></table></figure>`;
  }
  const ok = l.image && /^data:image\/(png|jpeg);base64,[A-Za-z0-9+/=]+$/.test(l.image.src);
  return `<figure class="blk pic${brk}">${ok ? `<img src="${l.image!.src}" style="width: ${l.image!.widthPct}%" alt="">` : ''}${caption}</figure>`;
}

/** `pages`: the page each contents entry landed on, from a first print (see specPdfPage); none: no numbers yet. */
export function buildSpecHtml(project: Project, doc: SpecDoc, pages: Record<string, number> = {}): string {
  const v = specView(doc, project), missing = missingList(v), setup = specSetup(doc, project), st = specStyle(doc);
  const fields = new Map(specFields(project, doc).map((f) => [f.key, f.value]));
  const infoTable = (rows: [string, string][]) => (rows.length ? `<table class="info">${rows.map(([k, x]) => `<tr><td>${esc(k)}</td><td>${esc(x)}</td></tr>`).join('')}</table>` : '');
  const stamp = esc(specStamp(doc, project));
  const hasFixedWidth = v.blocks.some((b) => b.lines.some((l) => !l.live && !!l.table?.widths?.length));
  const hasLandscape = v.blocks.some((b) => b.lines.some((l) => !!l.landscape));
  const pageWm = hasLandscape && !!setup.watermark;
  const [paperW, paperH] = SPEC_PAPER_MM[setup.paper];
  const wmPortrait = pageWm ? watermarkSvgUrl(setup.watermark!, paperW, paperH - setup.marginsMm.top - setup.marginsMm.bottom) : undefined;
  const wmLandscape = pageWm ? watermarkSvgUrl(setup.watermark!, paperH, paperW - setup.marginsMm.top - setup.marginsMm.bottom) : undefined;
  const wmCover = pageWm && setup.cover.on ? watermarkSvgUrl(setup.watermark!, paperW, paperH - 36) : undefined;
  const extraRules: string[] = [];
  if (hasFixedWidth) extraRules.push('table.tb[style*="table-layout: fixed"] th, table.tb[style*="table-layout: fixed"] td { overflow-wrap: anywhere; }');
  if (hasLandscape) {
    extraRules.push('.ls { page: landscape; }');
    const lsWm = wmLandscape ? ` @left-middle { content: url("${wmLandscape}"); text-align: left; vertical-align: middle; }` : '';
    extraRules.push(`@page landscape { size: ${setup.paper} landscape;${lsWm} }`);
    if (wmCover) extraRules.push(`@page cover { @left-middle { content: url("${wmCover}"); text-align: left; vertical-align: middle; } }`);
  }
  const extraCss = extraRules.length ? `\n  ${extraRules.join('\n  ')}` : '';
  const mark = pageWm
    ? [wmPortrait!, wmLandscape!, ...(wmCover ? [wmCover] : [])].map((u) => `<img src="${u}" alt="" style="position:absolute;width:0;height:0">`).join('')
    : setup.watermark ? `<div class="wm"><span>${esc(setup.watermark)}</span></div>` : '';
  const warn = missing.length ? `<div class="missing"><b>DATA REQUIRED</b> — the project has no value for: ${missing.map((m) => `${esc(m.label)} (${esc(m.clauses.join(', '))})`).join('; ')}.</div>` : '';
  const brokenClauses = [...new Set(v.broken.map((x) => x.clauseNo || `section ${x.sectionNo}`))];
  const refWarn = brokenClauses.length ? `<div class="missing"><b>REFERENCE REQUIRED</b> — a clause it refers to is not in this specification: ${esc(brokenClauses.join(', '))}.</div>` : '';
  const warns = `${warn}${refWarn}`;
  const entries = setup.contents.on ? specContents(v, setup.contents.headings) : [];
  const page = (id: string) => (setup.contents.pageNumbers && pages[id] ? String(pages[id]) : '');
  const contents = entries.length ? `<h2>Contents</h2><ol class="contents">${entries.map((e) => `<li${e.level === 2 ? ' class="l2"' : ''}><span>${esc(e.no)}</span><span>${esc(e.title)}${setup.contents.pageNumbers ? '<i class="dots"></i>' : ''}</span><span>${page(e.id)}</span></li>`).join('')}</ol>` : '';

  let front: string;
  if (setup.cover.on) {
    const c = setup.cover, logo = c.logo ? cssImage(setup.logo) : undefined;
    const revs = c.revisions ? specRevisionRows(project, doc) : [];
    const sub = [fields.get('doc.number'), stamp].filter(Boolean).join(' · ');
    const [pw, ph] = SPEC_PAPER_MM[setup.paper];
    const cover = `<section class="cover first" style="height: ${(setup.landscape ? pw : ph) - 39}mm"><div class="ctop">${logo ? `<img src="${logo}" alt="">` : '<span></span>'}<span>${esc(fields.get('party.consultant') ?? '')}</span></div>
<div class="cmid">${fields.get('doc.status') ? `<div class="k">${esc(fields.get('doc.status')!)}</div>` : ''}<h1>${esc(doc.title)}</h1><div class="pn">${esc(project.name)}</div><div class="meta">${sub}</div></div>
${infoTable(specInfoRows(doc, project, { number: false, parties: c.parties, details: c.details }))}
${revs.length ? `<table class="rev"><tr><th>Rev</th><th>Date</th><th>Description</th><th>By</th></tr>${revs.map((r) => `<tr><td>${esc(r.id)}</td><td>${esc(fmtDate(r.date))}</td><td>${esc(r.description)}</td><td>${esc(r.by)}</td></tr>`).join('')}</table>` : ''}
${c.note ? `<div class="cnote">${esc(c.note)}</div>` : ''}</section>`;
    front = `${cover}${contents || warns ? `<section>${contents}${warns}</section>` : ''}`;
  } else {
    front = `<section class="first"><header><h1>${esc(doc.title)}</h1><div class="meta">${esc(project.name)} · ${stamp}</div></header>${infoTable(specInfoRows(doc, project))}${contents}${warns}</section>`;
  }
  // What changed against the revision before: shown as the engineer chose (highlight, cloud, revision mark, the
  // deleted words struck through), each mark carrying the revision it belongs to.
  const ch = specChanges(doc, project), mk = marksOf(doc), on = ch.base !== undefined, gone = on && mk.deleted ? deletedBySection(ch) : new Map<string, Map<string, { text: string; kind: string; level?: number }[]>>();
  const tri = on && mk.triangle ? `<svg class="rv" viewBox="0 0 24 21"><path d="M12 1.5 22.5 19.5h-21z" fill="none" stroke="#000" stroke-width="1.2"/><text x="12" y="16.5" text-anchor="middle" font-size="9" font-family="Arial, sans-serif">${esc(ch.rev)}</text></svg>` : '';
  const marked = (changed: boolean) => (on && changed ? { cls: `${mk.highlight ? ' chg' : ''}${mk.cloud ? ' cld' : ''}`, tri } : { cls: '', tri: '' });
  const struck = (sectionId: string, after: string) => (gone.get(sectionId)?.get(after) ?? []).map((l) => `<div class="cl del${l.level ? ` l${l.level}` : ''}"><span>${tri}</span><span><s>${esc(l.text.replace(/\{\{\s*([^}\s]+)\s*\}\}/g, (_, k: string) => fields.get(k) ?? k) || (l.kind === 'table' ? 'Table' : 'Picture'))}</s></span></div>`).join('');
  const sections = v.blocks.map((b) => {
    const fresh = ch.newSections.has(b.id), head = marked(fresh || ch.titles.has(b.id));
    const h2 = st.title === 'capitals-line' && !b.appendix
      ? `<h2 class="sn${head.cls}"><span>${head.tri}${esc(b.no)}</span><span>${esc(b.title)}</span></h2>`
      : `<h2${head.cls ? ` class="${head.cls.trim()}"` : ''}>${head.tri}${esc(b.heading)}</h2>`;
    const renderLine = (l: SpecLine, prev?: SpecLine) => {
      const m = marked(!fresh && ch.lines.has(l.id));
      if (l.table || l.image) return blockHtml(l, m, prev);
      const id = specAnchor(b.id, l.id), anchored = l.kind === 'heading' && setup.contents.on && setup.contents.headings;
      return `<div${anchored ? ` id="${id}"` : ''} class="cl ${l.kind === 'heading' ? 'h' : l.kind === 'note' ? 'n' : ''}${l.level ? ` l${l.level}` : ''}${l.justify ? ' j' : ''}${l.breakBefore ? ' brk' : ''}${m.cls}"><span>${anchored ? `<a class="dest" href="#${id}"></a>` : ''}${m.tri}${esc(l.no)}</span><span>${lineHtml(l)}</span></div>`;
    };
    const startsLs = !!b.lines[0]?.landscape;
    let inLs = startsLs;
    let inner = `${startsLs ? '<div class="ls">' : ''}${destMarker(specAnchor(b.id), b.heading)}${h2}${struck(b.id, '')}`;
    for (let i = 0; i < b.lines.length; i++) {
      const l = b.lines[i], isLs = !!l.landscape;
      if (isLs && !inLs) { inner += '<div class="ls">'; inLs = true; }
      else if (!isLs && inLs) { inner += '</div>'; inLs = false; }
      inner += renderLine(l, b.lines[i - 1]);
      const tail = struck(b.id, l.id);
      if (inLs && !b.lines[i + 1]?.landscape) { inner += '</div>'; inLs = false; }
      inner += tail;
    }
    if (inLs) inner += '</div>';
    return `<section id="${specAnchor(b.id)}">${inner}</section>`;
  }).join('');
  const rows = on && mk.list ? changeRows(doc, v, ch, project) : [];
  const list = on && mk.list ? `<section><h2>Changes in revision ${esc(ch.rev)}${ch.issued ? '' : ' (draft)'}</h2><div class="meta">Compared with revision ${esc(ch.base!)}.</div>${rows.length ? `<table class="rev"><tr><th>Clause</th><th>Change</th><th>Text</th></tr>${rows.map((r) => `<tr><td>${esc(r.ref)}</td><td>${esc(r.what)}</td><td>${esc(r.text)}</td></tr>`).join('')}</table>` : '<p>No changes.</p>'}</section>` : '';
  return `<!doctype html><html><head><meta charset="utf-8"><title>${esc(project.name)} — ${esc(doc.title)}</title><style>${pageCss(doc, project, setup, st.font, wmPortrait)}${CSS}${styleCss(st)}${extraCss}</style></head><body>${mark}${front}${list}${sections}</body></html>`;
}

/** The specification as plain text lines (number, tab, text), for a quick copy or a check. */
export const specPlainText = (project: Project, doc: SpecDoc): string =>
  specView(doc, project).blocks.map((b) => [b.appendix ? b.heading : `${b.no}\t${b.title}`, ...b.lines.flatMap((l) => (l.table ? [captionText(l), ...l.table.rows.map((r) => r.join('\t')), ...(l.table.note?.trim() ? [l.table.note] : [])] : l.image ? [captionText(l)] : [`${'\t'.repeat(l.kind === 'heading' ? 0 : l.level)}${l.no}\t${lineText(l)}`]))].join('\n')).join('\n\n');
