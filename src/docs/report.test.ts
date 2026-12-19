import { describe, expect, it } from 'vitest';
import { sampleProject } from '../data/sampleProject';
import { forgetNetworks } from '../calc/network/index';
import { buildReportHtml, calcReportData, calcReportSections, CALC_REPORT_STUDIES } from './calcReport';
import { dropBlankColumns, esc } from './report';
import { buildSubmissionRegisterHtml } from './submissionReport';
import { buildDashboardHtml } from './dashboardPdf';
import { buildDashboard } from '../calc/dashboard';
import { buildVariationHtml } from './variationReport';
import { buildBoqHtml } from './boqWorkbook';
import { buildBom } from '../calc/bom';
import { priceBom } from '../model/priceList';
import { runCalculations } from '../calc/runs';
import { buildSection, scopeOf, tableHtml } from './studyReport';

describe('calculation report page 1', () => {
  it('is black and white: no coloured text or fills', () => {
    const html = buildReportHtml(sampleProject);
    const colours = [...new Set(html.match(/#[0-9a-f]{3}(?:[0-9a-f]{3})?\b/gi) ?? [])];
    const grey = (h: string) => { const x = h.length === 4 ? h.slice(1).split('').map((c) => c + c) : [h.slice(1, 3), h.slice(3, 5), h.slice(5, 7)]; return x.every((c) => c.toLowerCase() === x[0].toLowerCase()); };
    expect(colours.filter((c) => !grey(c))).toEqual([]);
  });

  it('leaves unset document fields blank for signing and fills set ones', () => {
    const blank = buildReportHtml({ ...sampleProject, params: undefined, calcReportDocNo: undefined });
    expect(blank.match(/class="sig"/g)?.length).toBeGreaterThanOrEqual(4);
    const set = buildReportHtml({ ...sampleProject, calcReportDocNo: 'CR-001', params: { designedBy: 'A. Engineer', checkedBy: 'B. Checker', approvedBy: 'C. Approver' } });
    for (const v of ['CR-001', 'A. Engineer', 'B. Checker', 'C. Approver']) expect(set).toContain(v);
  });

  it('shows 10 items needing attention on page 1 and lists every one after the summary', () => {
    const p = { ...sampleProject, vdLimitPct: 0.01 };
    const html = buildReportHtml(p);
    const n = Number(html.match(/Needs attention \((\d+)\)/)?.[1]);
    expect(n).toBeGreaterThan(10);
    expect(html).toContain(`…and ${n - 10} more`);
    // Nothing left out: the full list has one row per unresolved check, each with its status.
    const all = html.match(/<h2[^>]*>(?:<a class="dest"[^>]*><\/a>)?Items needing attention \(all (\d+)\)<\/h2>\s*<table[\s\S]*?<\/table>/);
    expect(Number(all?.[1])).toBe(n);
    expect(all![0].match(/<tr><td class="(bad|warn)">/g)).toHaveLength(n);
    expect(all![0].match(/<tbody>[\s\S]*<\/tbody>/)![0]).not.toMatch(/>PASS</);
    // Rule 4: no separate Value column repeating the status word, and FAIL is boxed via statusSpan.
    expect(all![0]).not.toContain('<th>Value</th>');
    expect(all![0]).toContain('<td class="bad"><span class="st">FAIL</span></td>');
    // Overall PASS stays plain (<span class="ok">), not bold (<b>).
    expect(buildReportHtml(sampleProject)).not.toMatch(/Overall status: <b class="ok">/);
    expect(buildReportHtml(sampleProject)).toMatch(/Overall status: <span class="ok"><span class="st">PASS<\/span><\/span>/);
  });

  it('has one cover page with identification, compact revision history and sign-off, and puts Calculation record in the last appendix', () => {
    const html = buildReportHtml({ ...sampleProject, calcReportDocNo: 'CR-001', info: { ...sampleProject.info, owner: 'Acme Client' } });
    expect(html.match(/class="cover"/g)).toHaveLength(1);
    expect(html).not.toContain('class="doc-control"');
    const cover = html.slice(html.indexOf('<section class="cover"'), html.indexOf('</section>'));
    for (const text of [sampleProject.name, 'Acme Client', 'Calculation report', 'CR-001', 'Revision history', 'Prepared by', 'Checked by', 'Approved by']) expect(cover).toContain(text);
    expect(html.indexOf('id="app-A"')).toBeGreaterThan(html.indexOf('id="assumptions"'));
    expect(html).toContain('Appendix A — Calculation record');
  });

  it('has a page-numbered running header and footer with doc no · rev · date and no app version clutter', () => {
    const html = buildReportHtml({ ...sampleProject, calcReportDocNo: 'CR-001' });
    expect(html).toContain('counter(pages)');
    expect(html).toContain('Calculation report');
    expect(html).toContain('CR-001');
    expect(html).not.toContain('LV Design Studio');
    expect(html).not.toContain('Ground (buried cables)');
  });

  it('drops always-blank table columns, hides empty KPI tiles, empty comments log and unpaginated BOQ page column', () => {
    const pruned = dropBlankColumns(['A', 'Blank', 'Dash', 'B'], [['x', '', '—', '1'], ['y', ' ', '—', '2']]);
    expect(pruned).toEqual({ headers: ['A', 'B'], rows: [['x', '1'], ['y', '2']] });

    const run = runCalculations(sampleProject);
    const dashHtml = buildDashboardHtml(sampleProject, buildDashboard(sampleProject, run));
    expect(dashHtml).not.toContain('<div class="v">—</div>');
    expect(dashHtml).not.toContain('LV Design Studio');

    const subHtml = buildSubmissionRegisterHtml({ ...sampleProject, submissions: [{ id: 'S-1', kind: 'Report', title: 'Calc', docs: [], to: 'Authority', purpose: 'For approval', date: '2026-10-15', status: 'submitted', comments: [] }] }, '2026-10-15');
    expect(subHtml).not.toContain('No comments recorded');
    expect(subHtml).not.toContain('Comments and actions');

    expect(buildVariationHtml(sampleProject)).not.toContain('BOM / Cost → Revisions');

    const bom = priceBom(buildBom(sampleProject));
    expect(buildBoqHtml(sampleProject, bom)).not.toContain('<th>Page</th>');
    expect(buildBoqHtml(sampleProject, bom, undefined, false, { [`bill-${bom.sections[0].section}`]: 4 })).toContain('<th>Page</th>');
  });
});

describe('calculation report and study report: one source', () => {
  // Phase 2 exit criterion: the same inputs give the same figures in every report route.
  const p = { ...sampleProject, vdLimitPct: 1 }; // some fails, so statuses are compared too
  const run = runCalculations(p);
  const data = { project: run.project, results: run.results, earthing: run.earthing, selectivity: run.selectivity };
  const scope = scopeOf(run.project, { boards: [], downstream: true });

  it('builds each section exactly as the study report does', () => {
    expect(calcReportSections(p)).toEqual(CALC_REPORT_STUDIES.map((k) => buildSection(k, data, scope)));
  });

  it('prints every study-report table unchanged', () => {
    const html = buildReportHtml(p);
    for (const k of CALC_REPORT_STUDIES) for (const t of buildSection(k, data, scope).tables) expect(html).toContain(tableHtml(t));
  });

  it('a report for the same calculation with another document number is the same as one built whole', () => {
    const typed = buildReportHtml({ ...sampleProject, calcReportDocNo: 'CR-00' }, sampleProject);
    const next = buildReportHtml({ ...sampleProject, calcReportDocNo: 'CR-001' }, sampleProject);
    expect(next).toBe(buildReportHtml({ ...sampleProject, calcReportDocNo: 'CR-001' }));
    expect(typed).toBe(buildReportHtml({ ...sampleProject, calcReportDocNo: 'CR-00' }));
    expect(next).not.toBe(typed);
    // The calculation is worked out once for a project object…
    expect(calcReportData(sampleProject)).toBe(calcReportData(sampleProject));
    // …and again for an edited project, and when the data behind the results changes.
    const edited = { ...sampleProject, feeders: sampleProject.feeders.map((f) => (f.id === 'GF-SKT' ? { ...f, loadKw: f.loadKw + 5 } : f)) };
    expect(buildReportHtml(edited)).not.toBe(buildReportHtml(sampleProject));
    const before = calcReportData(sampleProject);
    forgetNetworks();
    expect(calcReportData(sampleProject)).not.toBe(before);
    expect(calcReportData(sampleProject)).toEqual(before);
  });

  it('text is escaped, plain values are left as they are', () => {
    expect(esc('MDB-1 <A&B> "x" \'y\'')).toBe('MDB-1 &lt;A&amp;B&gt; &quot;x&quot; &#39;y&#39;');
    expect(esc('Ground floor DB')).toBe('Ground floor DB');
    expect(esc(12.5)).toBe('12.5');
    expect(esc(undefined)).toBe('');
    expect(esc(null)).toBe('');
    expect(esc(0)).toBe('0');
  });
});
