import { describe, expect, it } from 'vitest';
import JSZip from 'jszip';
import { sampleProject } from '../data/sampleProject';
import { newRiser } from '../calc/busbar';
import { DEFAULT_TYPES, newAssessment } from '../calc/loadAssessment';
import { runCalculations } from '../calc/runs';
import type { ReportStatus } from '../calc/statusText';
import { boardSummary } from '../calc/summary';
import { buildDashboard } from '../calc/dashboard';
import { vdCandidates, vdRows } from '../calc/voltageDrop';
import { issueRevision, revisionStamp } from '../model/revisions';
import type { Feeder, Project } from '../types';
import { Figure, fmtFixed, txt } from '../util/format';
import { fig } from './report';
import { printDocs } from '../../tests/fixtures/printDocs';
import { buildResults } from './compliance';
import { buildReportHtml } from './calcReport';
import { conceptReport, conceptReportHtml } from './conceptReport';
import { buildDashboardHtml } from './dashboardPdf';
import { unresolvedChecks } from './issuePackage';
import { coverPageHtml, reportDoc } from './reportFrame';
import { buildSection, buildStudyReportHtml, cellHtml, scopeOf, STUDIES, type CalcData, type Cell, type Table } from './studyReport';
import { buildStudyDocx, docxBytes } from './studyWord';
import { buildStudyWorkbook } from './studyWorkbook';
import { buildVdReportHtml, VD_HEADERS, vdCells, vdCsvCells } from './voltageDropReport';

/** The sample with its loads ×40, so thousands show, and the optional tables switched on. */
const project: Project = issueRevision({
  ...sampleProject,
  feeders: [...sampleProject.feeders.map((f) => ({ ...f, loadKw: f.loadKw * 40 })),
    { id: 'M1', boardId: 'MDB-1', name: 'Pump', loadKw: 30, demandFactor: 1, powerFactor: 0.85, lengthM: 120, cableCsaMm2: 25, cores: 3, breakerRatingA: 80, breakerIcuKa: 36, loadType: 'motor', starter: 'DOL', essential: true } as Feeder],
  busRisers: [{ ...newRiser('BR-1', 'MDB-1'), floors: [{ id: 'T', name: 'Typical', kw: 45, pf: 0.9, count: 20 }] }],
  txGen: { genBoards: { 'MDB-1': 60 } }
}, { description: 'First issue', date: '2026-10-15', by: 'QA' });

const run = runCalculations(project);
const p = run.project;
const data: CalcData = { project: p, results: run.results, earthing: run.earthing, selectivity: run.selectivity };
const scope = scopeOf(p, { boards: [], downstream: true });
const sections = STUDIES.map((s) => buildSection(s.key, data, scope));
const root = p.boards.find((b) => !b.upstreamId)!;
const rootSum = boardSummary(p, root);

// Headings of the columns that hold ratings or typed limits: they print as written.
const AS_WRITTEN = /rating|breaker|icu|installed|tap-off|bank|existing|allowable|limit \(%\)|selected|recommended|share/i;
// Expected decimals by heading and magnitude, matching IEC report number formats (Rule 2).
const expectedDecimals = (t: Table, h: string, v: number): number | undefined => {
  const a = Math.abs(v);
  if (/\((kW|kVA|kvar)\)$/.test(h)) return a >= 100 ? 0 : 1;
  if (/\(A\)$/.test(h)) return a >= 100 ? 0 : 1;
  if (/\(kA\)$/.test(h)) return a >= 1 ? 1 : 2;
  if (/Neutral shift \(V\)$/.test(h)) return 1;
  if (/\(V\)$/.test(h)) return 0;
  if (/Loading \(%\)|Highest Zs ÷ max Zs \(%\)|Unbalance \(%\)|Of its rating \(%\)|Min load \(%\)/.test(h)) return 0;
  if (/^Margin \(%\)$/.test(h)) return /Voltage drop/i.test(t.title ?? '') ? 2 : 0;
  if (/Voltage unbalance \(%\)/.test(h)) return 1;
  if (/\(%\)$|% of nominal/.test(h)) return 2;
  if (/\(Ω\)$/.test(h)) return a < 1 ? 3 : a <= 10 ? 2 : 0;
  if (/^PF$|^PF (now|before)$|Demand ÷ connected|In ratio/.test(h)) return 2;
  if (/^PF after$/.test(h)) return 3;
  return undefined;
};

describe('every report column follows its rule', () => {
  const tables: Table[] = [
    ...sections.flatMap((s) => [...s.tables, ...(s.verification ? [s.verification] : [])]),
    ...(() => { const r = buildResults(data, scope); return [...r.equipment, r.load, r.cables]; })()
  ];

  it('calculated columns are figures with the decimals of their kind', () => {
    let checked = 0;
    for (const t of tables) t.rows.forEach((row) => row.forEach((c, i) => {
      const h = t.headers[i];
      if (AS_WRITTEN.test(h) || typeof c === 'string' || (typeof c === 'object' && 's' in c)) return;
      if (!(c instanceof Figure)) return;
      const want = expectedDecimals(t, h, c.value);
      if (want === undefined) return;
      expect(c.decimals, `${t.title} — ${h} (${c.value})`).toBe(want);
      checked += 1;
    }));
    expect(checked).toBeGreaterThan(500);
  });

  it('ratings stay whole with no comma, and real numbers', () => {
    let checked = 0;
    for (const t of tables) t.rows.forEach((row) => row.forEach((c, i) => {
      if (!/(rating|Icu|Installed) \((A|kA|kVA)\)/.test(t.headers[i]) || typeof c === 'string') return;
      expect(typeof c, `${t.title} — ${t.headers[i]}`).toBe('number');
      expect(String(c)).toMatch(/^\d+(\.\d+)?$/);
      checked += 1;
    }));
    expect(checked).toBeGreaterThan(10);
  });

  it('the figures are the calculated values, rounded to what is printed', () => {
    const cable = sections.find((s) => s.key === 'cable')!.tables[0];
    const col = (h: string) => cable.headers.indexOf(h);
    for (const row of cable.rows) {
      const id = String(row[0]).replace(' (incomer)', '');
      const r = run.results.find((x) => x.feeder.id === id)!;
      expect((row[col('Ib (A)')] as Figure).value).toBe((fig.current(r.ib) as Figure).value);
      expect((row[col('Iz (A)')] as Figure).value).toBe((fig.current(r.ampacity) as Figure).value);
      expect((row[col('ΔV total (%)')] as Figure).value).toBe(Number(r.vdTotalPct.toFixed(2)));
    }
    const load = sections.find((s) => s.key === 'load')!.tables[0].rows.find((r) => r[0] === root.id)!;
    expect((load[1] as Figure).value).toBe((fig.power(rootSum.connectedKw) as Figure).value);
    expect((load[6] as Figure).value).toBe((fig.current(rootSum.currentA) as Figure).value);
  });

  it('units appear once in column headers and are not repeated in numeric cells', () => {
    for (const t of tables) {
      t.headers.forEach((h, i) => {
        const m = /\((%|kVA|kW|kvar|A|kA|V|m|m²|Ω)\)$/.exec(h);
        if (!m) return;
        const unit = m[1];
        for (const row of t.rows) {
          const c = row[i];
          const text = String(typeof c === 'object' && 's' in c ? c.v : c);
          if (text === '—' || text === '> 500 (RCD)') continue;
          // Combined text cells (e.g. "100 A MCCB" or "fault 29.3 kA") are excluded from single-value unit checks.
          if (/^[A-Za-z]|\b(MCB|MCCB|ACB|kVA|fault)\b/.test(text)) continue;
          expect(text.endsWith(` ${unit}`), `${t.title} — ${h}: "${text}" repeats ${unit}`).toBe(false);
        }
      });
    }
  });

  it('a power factor checked against its target keeps three decimals', () => {
    const banks = sections.find((s) => s.key === 'pfc')!.tables[0];
    const after = banks.headers.indexOf('PF after');
    for (const row of banks.rows) expect((row[after] as Figure).decimals).toBe(3);
    expect(String(fig.pf3(0.947))).toBe('0.947');
  });
});

describe('the same value reads the same in every report', () => {
  const kw = String(fig.power(rootSum.connectedKw));
  const ib = String(fig.current(run.results.find((r) => r.feeder.id === 'INC-GF')!.ib));
  const textOf = (xml: string) => xml.replace(/<[^>]+>/g, ' ');
  const numberCell = (v: string) => new RegExp(`<td class="n"(?: style="--[^"]*")?>${v}</td>`);

  it('in the PDFs', () => {
    expect(kw).toMatch(/,/);
    expect(buildReportHtml(p)).toMatch(numberCell(kw));
    expect(buildReportHtml(p)).toMatch(numberCell(ib));
    expect(buildStudyReportHtml(p, scope, sections, { title: 'T' }, {}, { designBasis: true, results: true, data })).toMatch(numberCell(kw));
    expect(buildVdReportHtml(p, vdRows(p, vdCandidates(p).map((f) => f.id)), 'Entire system')).toContain(ib);
    expect(conceptReportHtml(conceptReport(p))).toContain(`${kw} kW`);
  });

  it('in the Word report', async () => {
    const bytes = await docxBytes(buildStudyDocx(p, scope, sections, { title: 'T' }, { designBasis: true, results: true, data }));
    const text = textOf(await (await JSZip.loadAsync(bytes)).file('word/document.xml')!.async('string'));
    expect(text).toContain(`${kw} kW`);
    expect(text).toContain(ib);
  });

  it('the project summary keeps its headline figures whole and loading whole percent', () => {
    const d = buildDashboard(p, run);
    const html = buildDashboardHtml(p, d);
    expect(html).toContain(`>${fmtFixed(d.connectedKw, 0)} kW<`);
    expect(html).not.toContain(fmtFixed(d.connectedKw, 2));
    expect(html).toContain(`${fig.loading(d.transformers[0].loadingPct)} %`);
  });

  it('ratings read as an engineer writes them in the concept report and the design basis', () => {
    const big = { ...p, loadAssessment: { ...newAssessment(DEFAULT_TYPES[0], { gfaM2: 24000, floors: 20, parkingM2: 8000 }, { types: [] }), inReport: true } };
    expect(conceptReportHtml(conceptReport(big))).toMatch(/× 1250 kVA/);
    expect(conceptReportHtml(conceptReport(big))).not.toMatch(/× 1,\d{3} kVA/);
    expect(buildStudyReportHtml(big, scope, [], { title: 'T' }, {}, { designBasis: true })).not.toMatch(/× 1,\d{3} kVA/);
  });
});

describe('Excel keeps real numbers', () => {
  const wb = buildStudyWorkbook(p, scope, sections, { title: 'T' });
  const sheet = wb.getWorksheet('Load flow & voltage drop')!;
  const headers = (first: string) => { let found = -1; sheet.eachRow((row, n) => { if (found < 0 && row.getCell(1).value === first) found = n; }); return found; };

  it('a calculated figure is a number with a display format', () => {
    const at = headers('Board');
    const row = sheet.getRow(at + 1);
    expect(row.getCell(1).value).toBe(root.id);
    expect(row.getCell(2).value).toBe((fig.power(rootSum.demandKva) as Figure).value);
    expect(row.getCell(2).numFmt).toBe('#,##0');
    expect(row.getCell(3).value).toBe(Number(rootSum.powerFactor.toFixed(2)));
    expect(row.getCell(4).numFmt).toBe('#,##0');
    expect(row.getCell(7).numFmt).toBe('#,##0');
  });

  it('a rating stays a plain number and text stays text', () => {
    const row = sheet.getRow(headers('Board') + 1);
    expect(row.getCell(5).value).toBe(root.ratedCurrentA);
    expect(row.getCell(5).numFmt).toBeFalsy();
    expect(typeof row.getCell(1).value).toBe('string');
  });

  it('every figure reaches the sheet as a number', () => {
    let figures = 0, numbers = 0;
    for (const s of sections) for (const t of s.tables) for (const r of t.rows) figures += r.filter((c) => c instanceof Figure).length;
    wb.eachSheet((ws) => ws.eachRow((row) => row.eachCell((c) => { if (typeof c.value === 'number' && c.numFmt) numbers += 1; })));
    expect(numbers).toBe(figures);
  });
});

describe('cells print with their format everywhere', () => {
  it('PDF cells right-align numbers and style status words', () => {
    expect(cellHtml(fig.power(1234.5))).toBe('<td class="n">1,235</td>');
    expect(cellHtml(fig.power(38.04))).toBe('<td class="n">38.0</td>');
    expect(cellHtml(1000)).toBe('<td class="n">1000</td>');
    expect(cellHtml('—')).toBe('<td>—</td>');
    expect(cellHtml({ v: 'FAIL', s: 'bad' })).toBe('<td class="bad"><span class="st">FAIL</span></td>');
    expect(cellHtml({ v: '49', s: 'ok' })).toBe('<td class="ok n"><span class="st">49</span></td>');
  });

  it('shared report formatter follows IEC report number rules and leaves screen txt unchanged', () => {
    expect([String(fig.fault(29.34)), String(fig.fault(0.85)), String(fig.fault(0.996))]).toEqual(['29.3', '0.85', '1.0']);
    expect([String(fig.current(350.4)), String(fig.current(17728.7)), String(fig.current(43.7)), String(fig.current(99.96))]).toEqual(['350', '17,729', '43.7', '100']);
    expect([String(fig.power(529.4)), String(fig.power(38.04)), String(fig.power(16.84)), String(fig.power(99.96))]).toEqual(['529', '38.0', '16.8', '100']);
    expect([String(fig.volts(415.2)), String(fig.volts(234.4)), String(fig.neutralShift(0.12))]).toEqual(['415', '234', '0.1']);
    expect([String(fig.pct(0.43)), String(fig.pct(2.57)), String(fig.loading(49.4)), String(fig.loading(55.6))]).toEqual(['0.43', '2.57', '49', '56']);
    expect([String(fig.ratio(0.88)), String(fig.pf3(0.952))]).toEqual(['0.88', '0.952']);
    expect([String(fig.ohm(0.396)), String(fig.ohm(2.45)), String(fig.ohm(15.2))]).toEqual(['0.396', '2.45', '15']);
    expect([String(fig.maxZs(1517.469, true)), String(fig.maxZs(1517.469, false)), String(fig.maxZs(0.396, true))]).toEqual(['> 500 (RCD)', '1,517', '0.396']);
    expect([String(fig.size(35.4)), String(fig.size(235.08)), String(fig.energy(82890.5)), String(fig.energy(12.54))]).toEqual(['35', '235', '82,891', '12.5']);
    expect([String(fig.mvAm(1.512)), String(fig.mvAm(8.234)), String(fig.mvAm(0.144))]).toEqual(['1.51', '8.23', '0.144']);
    // Screen formatter stays untouched
    expect([txt.power(529.4), txt.current(350.4), txt.fault(29.34), txt.volts(415.2)]).toEqual(['529.40', '350.4', '29.34', '415.2']);
  });

  it('earth fault report caps RCD Max Zs at > 500 (RCD) instead of printing 4 decimals', () => {
    const earthTables = buildSection('earth', data, scope).tables.filter((t) => t.headers.includes('Max Zs (Ω)'));
    const allRows = earthTables.flatMap((t) => { const col = t.headers.indexOf('Max Zs (Ω)'); return t.rows.map((r) => String(r[col])); });
    expect(allRows.filter((v) => v === '> 500 (RCD)').length).toBeGreaterThan(0);
    for (const v of allRows) expect(v).not.toMatch(/\.\d{4}$/);
  });

  it('a figure is never mistaken for a status', () => {
    const cells: Cell[][] = [['A', fig.power(1234.5), { v: 'FAIL', s: 'bad' }]];
    const open = unresolvedChecks([{ key: 'lf', title: 'T', method: [], summary: [], statuses: [], tables: [{ headers: ['Item', 'kW', 'Result'], rows: cells }] }]);
    expect(open).toEqual([{ study: 'T', item: 'A', check: 'kW: 1,235', value: 'FAIL', status: 'bad' }]);
  });

  it('the voltage drop CSV keeps plain numbers, so a spreadsheet reads them', () => {
    const r = vdRows(p, vdCandidates(p).map((f) => f.id)).find((x) => x.feeder.id === 'INC-GF')!;
    const i = VD_HEADERS.indexOf('Ib (A)');
    expect(vdCells(r)[i]).toMatch(/,/);
    expect(vdCsvCells(r)[i]).toBe(vdCells(r)[i].replace(/,/g, ''));
    expect(vdCsvCells(r)[VD_HEADERS.indexOf('To')]).toBe(vdCells(r)[VD_HEADERS.indexOf('To')]);
  });
});

describe('dates in reports', () => {
  it('a revision date prints short, a cover date in full', () => {
    const d = reportDoc(project, { title: 'T', date: '2026-10-15' });
    expect(d.revisionDate).toBe('15 Oct 2026');
    expect(d.date).toBe('15 October 2026');
    expect(d.revisions[0].date).toBe('15 Oct 2026');
    expect(coverPageHtml(d, [])).toContain('<td>15 Oct 2026</td>');
    expect(revisionStamp(project)).toBe('REV A · 15 Oct 2026');
    expect(reportDoc(project, { title: 'T', date: 'Mid October' }).date).toBe('Mid October');
  });

  it('the concept report prints the short date', () => {
    expect(conceptReportHtml(conceptReport(p, { date: '2026-11-01' }))).toContain('Printed 1 Nov 2026');
  });

  it('no report prints an ISO date', () => {
    const docs = printDocs(project);
    for (const name of ['calculation-report', 'study-report', 'technical-review', 'clarification', 'project-summary', 'pfc-calculation', 'containment', 'ups', 'solar-pv', 'issue-package-cover']) {
      const text = docs[name].replace(/<style[\s\S]*?<\/style>/g, '').replace(/<[^>]+>/g, ' ');
      expect(text.match(/\b20\d\d-\d\d-\d\d\b/), name).toBeNull();
    }
  });
});

describe('reports on an assumed source fault level', () => {
  const calc = (pr: Project): { d: CalcData; sc: ReturnType<typeof scopeOf> } => { const r = runCalculations(pr); return { d: { project: r.project, results: r.results, earthing: r.earthing, selectivity: r.selectivity }, sc: scopeOf(r.project, { boards: [], downstream: true }) }; };
  const cells = (t: Table) => t.rows.flat().filter((c): c is { v: string | number; s: ReportStatus } => typeof c === 'object' && 's' in c);
  it('shows breaking capacity as NOT CHECKED, never a pass', () => {
    const { d, sc } = calc({ ...sampleProject, boards: sampleProject.boards.map((b) => (b.upstreamId ? b : { ...b, sourceKva: undefined, sourceImpedancePct: undefined })) });
    const res = buildResults(d, sc);
    expect(res.compliance.find((c) => c.check === 'Fault level (breaking capacity)')?.status).toBe('nc');
    const sec = buildSection('sc', d, sc);
    expect(cells(sec.tables.find((t) => t.title === 'Breaker breaking capacity')!).every((c) => c.s === 'nc')).toBe(true);
    expect(sec.summary?.some((x) => /not verified/i.test(x.label))).toBe(true);
  });
  it('a project with a source is unchanged: pass / fail cells, no not-verified row', () => {
    const { d, sc } = calc(sampleProject);
    expect(buildResults(d, sc).compliance.find((c) => c.check === 'Fault level (breaking capacity)')?.status).not.toBe('nc');
    const sec = buildSection('sc', d, sc);
    expect(cells(sec.tables.find((t) => t.title === 'Breaker breaking capacity')!).some((c) => c.s === 'nc')).toBe(false);
    expect(sec.summary?.some((x) => /not verified/i.test(x.label))).toBe(false);
  });
});

describe('reports: LV supply rating, estimated Ze and the issue list on an assumed source', () => {
  const rootOf = (p: Project, f: (b: Project['boards'][number]) => Project['boards'][number]): Project => ({ ...p, boards: p.boards.map((b) => (b.upstreamId ? b : f(b))) });
  const calc = (pr: Project): { d: CalcData; sc: ReturnType<typeof scopeOf> } => { const r = runCalculations(pr); return { d: { project: r.project, results: r.results, earthing: r.earthing, selectivity: r.selectivity }, sc: scopeOf(r.project, { boards: [], downstream: true }) }; };
  const lv = rootOf(sampleProject, (b) => ({ ...b, sourceKva: undefined, sourceImpedancePct: undefined, ratedCurrentA: undefined, supply: { faultKa: 25, ratingA: 1600 } }));

  it('the board tables show the supply rating the loading is divided by; a board with a busbar rating keeps it', () => {
    const { d, sc } = calc(lv);
    const bus = (t: Table) => t.rows.find((r) => r[0] === 'MDB-1')!;
    expect(bus(buildResults(d, sc).equipment.find((t) => t.title?.startsWith('Distribution boards'))!)[2]).toBe(1600);
    expect(bus(buildSection('dist', d, sc).tables.find((t) => t.title === 'Distribution boards')!)[3]).toBe(1600);
    const base = calc(sampleProject);
    expect(bus(buildResults(base.d, base.sc).equipment.find((t) => t.title?.startsWith('Distribution boards'))!)[2]).toBe(sampleProject.boards[0].ratedCurrentA);
  });
  it('the earth fault report says the Ze is estimated from the supply fault level', () => {
    const { d, sc } = calc(lv);
    const row = buildSection('earth', d, sc).summary.find((x) => x.label.startsWith('Ze estimated'));
    expect(row?.value).toContain('Ze estimated from the supply fault level at MDB-1');
    expect(row?.status).toBeUndefined();
    const base = calc(sampleProject);
    expect(buildSection('earth', base.d, base.sc).summary.some((x) => x.label.startsWith('Ze estimated'))).toBe(false);
  });
  it('the busbar fault summary, cable sizing table and cable summary show NOT CHECKED for the Icu on an assumed source, and the sample keeps PASS', () => {
    const assumed = rootOf(sampleProject, (b) => ({ ...b, sourceKva: undefined, sourceImpedancePct: undefined }));
    const { d, sc } = calc(assumed);
    const last = (r: Cell[]) => r[r.length - 1] as { v: string; s: string };
    const scBus = buildSection('sc', d, sc).tables[0];
    const govCol = scBus.headers.indexOf('Governing circuit');
    expect(scBus.rows.filter((r) => r[govCol] !== '—').every((r) => last(r).s === 'nc')).toBe(true);
    const cableRows = buildSection('cable', d, sc).tables[0].rows;
    expect(cableRows.length).toBeGreaterThan(0);
    expect(cableRows.every((r) => last(r).s !== 'ok')).toBe(true);
    expect(cableRows.some((r) => last(r).s === 'nc')).toBe(true);
    const cab = (x: ReturnType<typeof calc>) => buildResults(x.d, x.sc).equipment.concat(buildResults(x.d, x.sc).cables).filter((t) => t.title === 'Cable summary').flatMap((t) => t.rows.map(last));
    expect(cab({ d, sc }).length).toBeGreaterThan(0);
    expect(cab({ d, sc }).every((c) => c.s !== 'ok')).toBe(true);
    const base = calc(sampleProject);
    const baseRows = buildSection('cable', base.d, base.sc).tables[0].rows;
    expect(baseRows.every((r) => last(r).s !== 'nc')).toBe(true);
    expect(baseRows.some((r) => last(r).s === 'ok')).toBe(true);
    expect(cab(base).some((c) => c.s === 'ok')).toBe(true);
  });
  it('the issue list and the calculation report name an unchecked breaking capacity, never "undefined"', () => {
    const assumed = rootOf(sampleProject, (b) => ({ ...b, sourceKva: undefined, sourceImpedancePct: undefined }));
    const { d, sc } = calc(assumed);
    const open = unresolvedChecks([buildSection('sc', d, sc)]);
    expect(open.some((u) => u.status === 'nc' && u.value === 'NOT CHECKED')).toBe(true);
    const html = buildReportHtml(assumed);
    expect(html).not.toContain('undefined');
    expect(html).toContain('NOT CHECKED');
    expect(buildReportHtml(sampleProject)).not.toContain('undefined');
  });
});
