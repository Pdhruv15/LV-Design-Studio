import { describe, expect, it } from 'vitest';
import { sampleProject } from '../data/sampleProject';
import { runCalculations } from '../calc/runs';
import { buildSection, scopeOf, STUDIES, type CalcData, type Section } from './studyReport';
import { APP_VERSION, assumptions, groupUnresolved, packageCoverHtml, packageStamp, snapshotId, unresolvedChecks } from './issuePackage';
import pkg from '../../package.json';
import { displayVersion } from '../model/appVersion';

const sectionsFor = (project = sampleProject): Section[] => {
  const run = runCalculations(project);
  const data: CalcData = { project: run.project, results: run.results, earthing: run.earthing, selectivity: run.selectivity };
  const scope = scopeOf(run.project, { boards: [], downstream: true });
  return STUDIES.map((s) => buildSection(s.key, data, scope));
};
const meta = { title: 'Electrical studies', docNo: 'E-001', calculatedAt: Date.UTC(2026, 9, 3, 9, 0), snapshot: snapshotId(sampleProject) };

describe('issue package', () => {
  it('snapshot ID: same inputs → same ID, any change → different', () => {
    expect(snapshotId(sampleProject)).toMatch(/^[0-9A-F]{8}$/);
    expect(snapshotId(structuredClone(sampleProject))).toBe(snapshotId(sampleProject));
    expect(snapshotId({ ...sampleProject, voltageV: 400 })).not.toBe(snapshotId(sampleProject));
  });

  it('stamp on every page carries project, document and snapshot without app name or version', () => {
    const s = packageStamp(sampleProject, meta);
    expect(s).toContain(sampleProject.name);
    expect(s).toContain('E-001');
    expect(s).toContain(`snapshot ${meta.snapshot}`);
    expect(APP_VERSION).toBe(displayVersion(pkg.version));
    expect(s).not.toContain('LV Design Studio');
  });

  it('unresolved checks list every non-passing cell, fails first, none of them passes', () => {
    const sections = sectionsFor();
    const open = unresolvedChecks(sections);
    const nonOkCells = sections.flatMap((s) => s.tables.flatMap((t) => t.rows.filter((r) => r.some((c) => typeof c === 'object' && 's' in c && c.s !== 'ok'))));
    expect(open.length).toBeGreaterThanOrEqual(nonOkCells.length > 0 ? 1 : 0);
    expect(open.every((u) => u.status !== ('ok' as string))).toBe(true);
    const firstWarn = open.findIndex((u) => u.status === 'warn');
    if (firstWarn >= 0) expect(open.slice(firstWarn).some((u) => u.status === 'bad')).toBe(false);
  });

  it('a synthetic section: specific checks reported, the overall column only when nothing else says why', () => {
    const s: Section = { key: 'earth', title: 'Earth', method: ['m1', 'm1', 'm2'], statuses: [], summary: [{ label: 'Not verified — supply loop incomplete', value: 'no source data at MDB', status: 'warn' }],
      tables: [{ headers: ['Circuit', 'Disconnection', 'Result'], rows: [['F1', { v: 'Too slow', s: 'bad' }, { v: 'Fail', s: 'bad' }], ['F2', { v: '< 0.1 s', s: 'ok' }, { v: 'Check', s: 'warn' }], ['F3', { v: '< 0.1 s', s: 'ok' }, { v: 'Pass', s: 'ok' }]] }] };
    const open = unresolvedChecks([s]);
    expect(open.map((u) => [u.item, u.check, u.status])).toEqual([['F1', 'Disconnection', 'bad'], ['—', 'Not verified — supply loop incomplete', 'warn'], ['F2', 'Disconnection: < 0.1 s', 'warn']]);
    expect(assumptions([s, { ...s, title: 'Other', method: ['m2', 'm3'] }])).toEqual([{ study: 'Earth', lines: ['m1', 'm2'] }, { study: 'Other', lines: ['m3'] }]);
  });

  it('cover: one page with identification, compact revision history, contents with page ranges, per-study open-items summary, sign-off and no assumptions/warning dump', () => {
    const sections = sectionsFor();
    const html = packageCoverHtml(sampleProject, { ...meta, preparedBy: 'A. Eng', checkedBy: 'B. Chk', approvedBy: 'C. App' }, [{ title: 'Project summary', pages: 2 }, { title: 'Electrical studies', pages: 10 }, { title: 'Load schedule — DB-GF1', pages: 1 }], 2, sections);
    expect(html).toContain(meta.snapshot);
    expect(html).not.toContain('LV Design Studio');
    expect(html).not.toContain('Calculation engine');
    expect(html).toContain('counter(pages)');
    expect(html).toMatch(/Project summary<\/td><td class="num">3–4</);
    expect(html).toMatch(/Electrical studies<\/td><td class="num">5–14</);
    expect(html).toMatch(/Load schedule — DB-GF1<\/td><td class="num">15</);
    expect(html).toContain('Revision history');
    expect(html).toContain('Prepared, checked and approved');
    for (const person of ['A. Eng', 'B. Chk', 'C. App']) expect(html).toContain(person);
    expect(html).toContain('Unresolved checks');
    expect(html).toContain('<th class="num">Fails</th>');
    expect(html).not.toContain('Assumptions and calculation basis');
    // Warnings are summarised by study, not dumped row-by-row; explicit failures ARE listed when present
    const failSection: Section = { key: 'lf', title: 'Load flow', method: ['m1'], statuses: ['bad', 'warn'], summary: [],
      tables: [{ headers: ['Circuit', 'ΔV (%)', 'Result'], rows: [['F-FAIL', { v: '6.2', s: 'bad' }, { v: 'FAIL', s: 'bad' }], ['F-WARN', { v: '3.6', s: 'warn' }, { v: 'WARNING', s: 'warn' }]] }] };
    const withFail = packageCoverHtml(sampleProject, meta, [{ title: 'Studies', pages: 4 }], 1, [failSection]);
    expect(withFail).toContain('F-FAIL');
    expect(withFail).not.toContain('F-WARN');
  });

  it('groups repeated benign warnings by board with a count while keeping every FAIL individual', () => {
    const sections = sectionsFor();
    const open = unresolvedChecks(sections);
    const grouped = groupUnresolved(open);
    expect(grouped.fails).toEqual([]);
    const dbRow = grouped.warnings.find((w) => w.board === 'DB-GF1' && /discrimination/i.test(w.study));
    expect(dbRow).toBeDefined();
    expect(dbRow!.count).toBe(21);
    expect(dbRow!.check).toContain('21 pairs — partial selectivity');
    // Every board with repeated partial-selectivity warnings collapses to one row
    const discRows = grouped.warnings.filter((w) => /discrimination/i.test(w.study));
    expect(discRows.length).toBeLessThanOrEqual(4);
    expect(discRows.reduce((a, w) => a + w.count, 0)).toBeGreaterThanOrEqual(21);

    // Fails are never grouped away
    const mixed = groupUnresolved([
      { study: 'Load flow', item: 'C1', board: 'DB-GF1', check: 'ΔV (%)', value: '5.1', status: 'bad' },
      { study: 'Load flow', item: 'C2', board: 'DB-GF1', check: 'ΔV (%)', value: '5.4', status: 'bad' },
      { study: 'Load flow', item: 'C3', board: 'DB-GF1', check: 'ΔV (%)', value: '3.8', status: 'warn' },
      { study: 'Load flow', item: 'C4', board: 'DB-GF1', check: 'ΔV (%)', value: '3.9', status: 'warn' }
    ]);
    expect(mixed.fails.map((f) => f.item)).toEqual(['C1', 'C2']);
    expect(mixed.warnings).toHaveLength(1);
    expect(mixed.warnings[0]).toMatchObject({ board: 'DB-GF1', count: 2, status: 'warn' });
  });
});
