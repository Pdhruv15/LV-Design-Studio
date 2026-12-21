import { AlignmentType, BorderStyle, Document, Footer, Header, HeadingLevel, ImageRun, Packer, PageNumber, PageOrientation, Paragraph, ShadingType, Table, TableCell, TableOfContents, TableRow, TextRun, WidthType } from 'docx';
import { cableDataNotice } from '../calc/cableTable';
import { CALC_DISCLAIMER, REPORT_STATUS_TEXT, type ReportStatus } from '../calc/statusText';
import type { Project } from '../types';
import { fmtFixed } from '../util/format';
import { fig } from './report';
import { laBandText, laGenText, laTxText } from './designBasis';
import { NOT_DEFINED, pageFrame } from './reportFrame';
import { planReport, scopeText, type ReportMeta, type ReportOptions, type Scope, type Section } from './studyReport';

/** Word (.docx) output of the design report. Landscape A4 so the wide tables fit. */

const COLOR = { ok: '13803D', warn: 'A86500', bad: 'C21F32', nc: '5B6B82', data: 'A86500' } as const;
const border = { style: BorderStyle.SINGLE, size: 4, color: '9AA6B8' };
const borders = { top: border, bottom: border, left: border, right: border };

type Cell = Section['tables'][number]['rows'][number][number];
const cellText = (c: Cell) => (typeof c === 'object' && 's' in c ? String(c.v) : String(c));
const cellColor = (c: Cell) => (typeof c === 'object' && 's' in c ? COLOR[c.s] : undefined);

function table(headers: string[], rows: Cell[][]): Table {
  const head = new TableRow({
    tableHeader: true,
    children: headers.map((h) => new TableCell({ borders, shading: { type: ShadingType.CLEAR, color: 'auto', fill: 'EEF2F7' }, children: [new Paragraph({ children: [new TextRun({ text: h, bold: true, size: 16 })] })] }))
  });
  const body = rows.map((r) => new TableRow({
    children: r.map((c) => new TableCell({ borders, children: [new Paragraph({ children: [new TextRun({ text: cellText(c), size: 16, color: cellColor(c), bold: !!cellColor(c) && cellColor(c) !== COLOR.ok })] })] }))
  }));
  return new Table({ width: { size: 100, type: WidthType.PERCENTAGE }, rows: [head, ...body] });
}

function logoRun(project: Project): ImageRun | undefined {
  const logo = project.drawing?.logo;
  const m = logo?.match(/^data:image\/(png|jpe?g);base64,(.+)$/);
  if (!m) return undefined;
  const bin = atob(m[2]);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  return new ImageRun({ type: m[1] === 'png' ? 'png' : 'jpg', data: bytes, transformation: { width: 150, height: 50 } });
}

const LABEL: Record<ReportStatus | 'info', string> = { ...REPORT_STATUS_TEXT, info: 'NOTE' };
const P = (text: string, o: { italics?: boolean; color?: string; bold?: boolean; size?: number } = {}) => new Paragraph({ children: [new TextRun({ text, ...o })] });
const bullets = (xs: string[]) => xs.map((x) => new Paragraph({ bullet: { level: 0 }, children: [new TextRun(x)] }));
const missing = (x?: string): Cell => (x ? x : { v: NOT_DEFINED, s: 'data' });

/** The design report as an editable Word document: the same plan, numbering and
 * sections as the PDF (cover, document control, contents, design basis, studies,
 * results and compliance, appendices). Charts and single line diagrams are in the
 * PDF only; the Word contents is a field Word fills in (Update field). */
export function buildStudyDocx(project: Project, scope: Scope, sections: Section[], meta: ReportMeta, opts: ReportOptions = {}): Document {
  const plan = planReport(project, scope, sections, meta, [], opts);
  const { single, doc, sections: active, basisData, resultsData, appendices, basisNo, secNo, resNo } = plan;
  const logo = logoRun(project);
  const tableNo = { n: 0 };
  const out: (Paragraph | Table | TableOfContents)[] = [];
  const h1 = (text: string) => out.push(new Paragraph({ heading: HeadingLevel.HEADING_1, pageBreakBefore: true, children: [new TextRun(text)] }));
  let prefix = '', sub = 0;
  const h3 = (text: string) => out.push(new Paragraph({ heading: HeadingLevel.HEADING_3, children: [new TextRun(prefix ? `${prefix}.${++sub}  ${text}` : text)] }));
  const section = (number: string, title: string) => { h1(`${number}${/^\d/.test(number) ? '.' : ' —'} ${title}`); prefix = number.replace(/^Appendix /, ''); sub = 0; };
  const tbl = (title: string | undefined, headers: string[], rows: Cell[][]) => {
    if (!rows.length) return;
    if (title) h3(title);
    out.push(P(`Table ${++tableNo.n}`, { size: 14, color: '5B6B82' }), table(headers, rows));
  };
  const kvT = (rows: [string, Cell][]) => out.push(table(['Item', 'Value'], rows.map(([k, v]) => [k, v])));
  const sign = () => table(['Role', 'Name', 'Signature', 'Date'], ([['Prepared by', doc.preparedBy], ['Checked by', doc.checkedBy], ['Approved by', doc.approvedBy]] as const).map(([k, v]) => [k, missing(v), '', '']));
  const revText = doc.revision ? `${doc.revision}${doc.revisionDate ? ` (${doc.revisionDate})` : ''}` : undefined;

  if (single) {
    const x = sections[0];
    out.push(new Paragraph({ heading: HeadingLevel.HEADING_1, children: [new TextRun(doc.title)] }), P(`${doc.projectName} · Scope: ${scopeText(project, scope)}`, { color: '5B6B82' }));
    if (x.statuses.length) {
      const w = x.statuses.includes('bad') ? 'bad' : x.statuses.includes('warn') ? 'warn' : 'ok';
      out.push(new Paragraph({ children: [new TextRun('Overall status: '), new TextRun({ text: LABEL[w], bold: true, color: COLOR[w] })] }));
    }
    const strip = [...(x.inputs ?? []), ...(x.criteria ?? [])].map(([k, v]) => `${k}: ${v}`).join(' · ');
    if (strip) out.push(P(strip, { size: 16 }));
    if (x.method.length) out.push(P(x.method.join(' '), { size: 16, color: '5B6B82' }));
    for (const t of x.tables.filter((y) => !y.appendix)) tbl(t.title, t.headers, t.rows);
    if (x.verification) tbl(`Verification — ${x.verification.title}`, x.verification.headers, x.verification.rows);
    for (const t of x.tables.filter((y) => y.appendix)) tbl(t.title, t.headers, t.rows);
    out.push(P(`Results must be checked by a qualified engineer before submission. ${CALC_DISCLAIMER}${cableDataNotice(project) ? ` ${cableDataNotice(project)}` : ''}`, { size: 16, color: '5B6B82' }));
  } else {
  // ONE cover page: identification, compact revision history (last 4), sign-off
  if (logo) out.push(new Paragraph({ alignment: AlignmentType.RIGHT, children: [logo] }));
  out.push(P(doc.projectName, { color: '5B6B82' }), new Paragraph({ heading: HeadingLevel.TITLE, children: [new TextRun({ text: doc.title })] }));
  kvT([['Project', doc.projectName], ['Project no.', missing(doc.projectNo)], ['Client', missing(doc.client)], ['Consultant', missing(doc.consultant)], ['Contractor', missing(doc.contractor)],
    ...(doc.location ? [['Plot / area', doc.location] as [string, Cell]] : []), ['Scope', scopeText(project, scope)], ['Studies', active.map((x) => x.title).join('; ')],
    ['System', `${project.voltageV} V, 3-phase + N, ${project.frequencyHz} Hz, TN-S`], ['Document no.', missing(doc.docNo)], ['Revision', missing(revText)], ['Date', doc.date], ['Issue status', missing(doc.issueStatus)]]);
  h3('Revision history');
  out.push(doc.revisions.length ? table(['Rev.', 'Date', 'Description', 'By'], [...doc.revisions].reverse().slice(0, 4).map((r) => [r.id, r.date, r.description, missing(r.by)])) : P('No revision has been issued for this project. This report is an unissued draft.', { color: COLOR.warn }));
  h3('Prepared, checked and approved');
  out.push(sign(), P(`Results must be checked by a qualified engineer before submission. ${CALC_DISCLAIMER}${cableDataNotice(project) ? ` ${cableDataNotice(project)}` : ''}`, { size: 16, color: '5B6B82' }));

  // Contents (unnumbered)
  prefix = '';
  out.push(new Paragraph({ heading: HeadingLevel.HEADING_2, pageBreakBefore: true, children: [new TextRun('Contents')] }),
    new TableOfContents('Contents', { hyperlink: true, headingStyleRange: '1-1' }),
    P('If the page numbers are missing, right-click the contents and choose Update field.', { italics: true, size: 16, color: '5B6B82' }));
  h3('Results summary');
  out.push(table(['Section', 'Study', 'Result'], active.map((x, i) => {
    const f = x.statuses.filter((y) => y === 'bad').length, w = x.statuses.filter((y) => y === 'warn').length;
    return [secNo[i].number, x.title, x.statuses.length ? { v: `${x.statuses.length - f - w} pass · ${w} warning · ${f} fail`, s: f ? 'bad' : w ? 'warn' : 'ok' } : '—'];
  })));

  // Compact Design basis (+ optional concept Load assessment)
  if (basisData) {
    const b = basisData, n0 = (x: number, d = 0) => x.toLocaleString('en-US', { maximumFractionDigits: d });
    section(basisNo[0].number, basisNo[0].title);
    const overview: [string, Cell][] = [
      ...(b.system.supply.length ? [['Incoming supply', b.system.supply.join('; ')] as [string, Cell]] : []),
      ...(b.system.transformers.length ? [['Transformers', b.system.transformers.join('; ')] as [string, Cell]] : []),
      ...(b.system.distribution.length ? [['LV distribution', b.system.distribution.join(' ')] as [string, Cell]] : []),
      ...(b.system.emergency.length ? [['Emergency supply', b.system.emergency.join('; ')] as [string, Cell]] : []),
      ...(b.system.ups.length ? [['UPS', b.system.ups.join('; ')] as [string, Cell]] : []),
      ...(b.system.other.length ? [['Other systems', b.system.other.join('; ')] as [string, Cell]] : [])
    ];
    if (overview.length) { h3('System overview'); kvT(overview); }
    if (b.scope.defined) {
      h3('Scope');
      out.push(P(`Included: ${b.scope.included.join('; ')}.${b.scope.excluded.length ? ` Excluded: ${b.scope.excluded.join('; ')}.` : ''}`));
    }
    h3('Codes and standards');
    if (b.standards.project.length) out.push(...bullets(b.standards.project));
    if (b.standards.methods.length) tbl('Calculation basis', ['Standard', 'Used for'], b.standards.methods.map((m) => [m.standard, m.used]));
    tbl('Design criteria', ['Parameter', 'Design value', 'Source'], b.criteria.filter((c) => c.value).map((c) => [c.parameter, c.value!, c.source]));
    const l = b.loadAssessment;
    if (l && basisNo[1]) {
      section(basisNo[1].number, basisNo[1].title);
      out.push(P('Early-stage maximum demand from the building type, its area schedule and the services it needs, before load schedules exist. It is not the designed load.', { size: 16 }));
      h3('Building');
      kvT([['Building type', l.typeLabel], ['Gross floor area above ground', `${n0(l.gfaM2)} m²`], ['Floors above ground', n0(l.floors)], ['Basement car park', l.parkingM2 ? `${n0(l.parkingM2)} m²` : 'None'],
        ['Typical maximum demand for this type', `${n0(l.vaBand[0])}–${n0(l.vaBand[1])} VA/m² of GFA`], ['Share of HVAC and special services on the generator', `${n0(l.essentialPct)} %`]]);
      tbl('Area schedule', ['Space', '% of GFA', 'Area (m²)', 'Lighting (W/m²)', 'Small power (W/m²)', l.acElectrical ? 'A/C, electrical (W/m²)' : 'Cooling, thermal (W/m²)', 'Dwelling'],
        [...l.rows.map((x) => [x.label, fmtFixed(x.pct, 1), n0(x.areaM2), n0(x.ltg, 1), n0(x.pwr, 1), n0(x.clg), x.dwelling ? 'Yes' : '']), [l.outdoorM2 ? 'Total without outdoor spaces' : 'Total', fmtFixed(l.pctTotal, 1), n0(l.areaM2), '', '', '', '']]);
      tbl('Service requirements', ['Service', 'Selection', 'Connected (kW)'], l.services.map((x) => [x.service, x.selection, fig.power(x.kw)]));
      if (l.notSelected.length) out.push(P(`Not selected: ${l.notSelected.join(', ')}.`, { size: 16 }));
      tbl('Load categories and maximum demand', ['Category', 'Connected (kW)', 'Diversity', 'Demand (kW)', 'On generator (%)'], [
        ...l.categories.map((c) => [c.label, fig.power(c.connectedKw), fig.ratio(c.diversity), fig.power(c.demandKw), c.generatorPct === undefined ? '—' : fig.loading(c.generatorPct)]),
        ['Sum of demands', fig.power(l.connectedKw), '', fig.power(l.sumDemandKw), ''],
        [`× coincidence ${fig.ratio(l.coincidence)}${l.sparePct ? ` × ${fig.ratio(1 + l.sparePct / 100)} future spare` : ''} = maximum demand`, '', '', `${fig.power(l.mdKw)} kW`, ''],
        [`÷ power factor ${fig.ratio(l.pf)}`, '', '', `${fig.power(l.mdKva)} kVA`, '']]);
      tbl('Supply', ['Item', 'Value', 'Basis'], [
        ['Maximum demand', `${fig.power(l.mdKw)} kW · ${fig.power(l.mdKva)} kVA`, ''],
        ['Load density', laBandText(l), `${n0(l.vaBand[0])}–${n0(l.vaBand[1])} VA/m² for "${l.typeLabel}"`],
        ...(l.tx ? [['Transformers', laTxText(l.tx), `Each loaded to ${n0(l.tx.maxLoadingPct)} % or less, largest size ${fig.plain(l.tx.maxTxKva)} kVA, ${fig.plain(l.tx.voltage)} V`], ['LV incomer per transformer', `${fig.current(l.tx.incomerA)} A`, `${fig.plain(l.tx.kva)} kVA at ${fig.plain(l.tx.voltage)} V`]] as Cell[][]
          : [['Transformers', l.mdKva > 0 ? 'No size fits' : 'No demand', 'Check the transformer sizes, largest size and maximum loading']]),
        ['Essential demand', `${fig.power(l.generatorKw)} kW`, 'Each category\'s demand × its share on the generator. Fire and life safety at full load.'],
        ['Standby generator', laGenText(l), `${fig.power(l.generatorKvaRequired)} kVA required = ${fig.power(l.generatorKw)} kW ÷ ${fig.ratio(l.pf)} pf × ${fig.ratio(l.genMargin)} margin`]]);
      out.push(P('The built-in densities and factors are placeholders until you replace them with your own library. This assessment is a planning estimate. Check it against the load schedules as the design develops.', { italics: true, size: 16 }));
    }
  }

  // Studies (lean main body; full per-circuit listings in per-study appendices)
  const hasCableOrLf = plan.allActive.some((s) => s.key === 'cable' || s.key === 'lf');
  active.forEach((x, i) => {
    section(secNo[i].number, x.title);
    if (x.statuses.length) {
      const w = x.statuses.includes('bad') ? 'bad' : x.statuses.includes('warn') ? 'warn' : 'ok';
      out.push(new Paragraph({ children: [new TextRun('Overall status: '), new TextRun({ text: LABEL[w], bold: true, color: COLOR[w] })] }));
    }
    const strip = [...(x.inputs ?? []), ...(x.criteria ?? [])].map(([k, v]) => `${k}: ${v}`).join(' · ');
    if (strip) out.push(P(strip, { size: 16 }));
    if (x.method.length) out.push(P(x.method.join(' '), { size: 16, color: '5B6B82' }));
    const mainTables = x.tables.filter((y) => !y.appendix && !(x.key === 'dist' && hasCableOrLf && y.title === 'Major feeders'));
    for (const t of mainTables) tbl(t.title, t.headers, t.rows);
    if (x.verification) tbl(`Verification — ${x.verification.title}`, x.verification.headers, x.verification.rows);
    const apps = plan.appendixOf(x);
    if (apps.length) out.push(P(`See ${apps.map((a) => (a.kind === 'sld' ? `single line diagram: Appendix ${a.letter}` : `full listing: Appendix ${a.letter}`)).join('; ')}.`, { italics: true, color: '5B6B82' }));
  });

  // Master compliance summary
  if (resultsData && resNo[0]) {
    const r = resultsData;
    section(resNo[0].number, resNo[0].title);
    tbl(undefined, ['Design check', 'Governing item', 'Calculated', 'Requirement / selected', 'Margin', 'Status'], r.compliance.map((c) => [c.check, c.item, c.calculated, c.requirement, c.margin, { v: LABEL[c.status], s: c.status }]));
    out.push(P('Each row shows the item with the least margin; the status is the worst over all items of that check. Engineering review and approval are separate.', { italics: true, size: 16, color: '5B6B82' }));
  }

  // Appendices (one per study, plus Equipment data, SLDs, Reference documents and Calculation record)
  for (const a of appendices) {
    section(`Appendix ${a.letter}`, a.title);
    if (a.kind === 'sld') out.push(P('The single line diagrams are A3 sheets in the PDF report.', { italics: true }));
    if (a.kind === 'record' && a.record) {
      out.push(P('What these results were calculated from, with what, and how far they can be relied on.', { italics: true, size: 16 }));
      kvT(a.record.rows.map((r) => [r.label, r.lines.join('; ')]));
      out.push(new Paragraph({ children: [new TextRun({ text: `Validation status: ${a.record.status}. `, bold: true }), new TextRun(a.record.statusText)] }));
    }
    for (const ref of a.refs) tbl(ref.title, ref.headers, ref.rows);
    for (const { table: t } of a.tables) tbl(t.title, t.headers, t.rows);
  }
  }

  const frame = pageFrame(doc);
  const small = (text: string) => new TextRun({ text, size: 14, color: '5B6B82' });
  const headText = frame.headerLeft ? `${frame.headerLeft}   ·   ${frame.headerRight}` : frame.headerRight;
  return new Document({
    creator: meta.preparedBy ?? 'LV Design Studio',
    title: meta.title,
    features: { updateFields: true },
    styles: { default: { document: { run: { font: 'Arial', size: 20 } } } },
    sections: [{
      properties: { titlePage: !single, page: { size: { orientation: PageOrientation.LANDSCAPE }, margin: { top: 900, bottom: 720, left: 720, right: 720 } } },
      headers: { default: new Header({ children: [new Paragraph({ children: [small(headText)] })] }), first: new Header({ children: [] }) },
      footers: {
        default: new Footer({ children: [new Paragraph({ children: [small(`${frame.footerLeft}   ·   Page `), new TextRun({ children: [PageNumber.CURRENT], size: 14, color: '5B6B82' }), small(' of '), new TextRun({ children: [PageNumber.TOTAL_PAGES], size: 14, color: '5B6B82' })] })] }),
        first: new Footer({ children: [] })
      },
      children: out
    }]
  });
}

export async function docxBytes(doc: Document): Promise<Uint8Array> {
  return new Uint8Array(await (await Packer.toBlob(doc)).arrayBuffer());
}
