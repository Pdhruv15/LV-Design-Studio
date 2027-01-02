import { describe, expect, it } from 'vitest';
import { newProject, type Project } from '../types';
import { mvDesignReportHtml } from './mvDesignReport';
import { mvSyncScheduleHtml } from './mvSyncPrint';

const TODAY = new Date('2026-12-31T12:00:00Z');
const project: Project = {
  ...newProject('Sync <print>'),
  gridSources: [{ id: 'GRID-1', name: 'MVS-1', kv: 11, faultMva: 250 }],
  mvSources: [{ id: 'DG-1', name: 'Gensets', kind: 'generator', kva: 2000, units: 3, nPlusOne: true, xdPct: 15, stepUp: { kva: 6000, zPct: 6, lvKv: 0.415 } }]
};

describe('MV sync panel printed schedule', () => {
  it('prints every cubicle on A3 with ratings and the relay key', () => {
    const html = mvSyncScheduleHtml(project, TODAY);
    expect(html).toContain('size: A3 landscape');
    expect(html).toContain('SCHEDULE OF MV SYNCHRONISING PANEL');
    for (const t of ['Generator 1', 'Generator 3', 'Standby set', 'Bus section breaker', 'Normally closed', 'Spare', 'Relay function key', 'Ratings:']) expect(html).toContain(t);
    expect(html).not.toMatch(/undefined|NaN|\[object|Infinity|SYNC:GRID/);
    expect(html).toContain('Sync &lt;print&gt;');
  });

  it('is a section of the design report only when there is a panel', () => {
    expect(mvDesignReportHtml(project, TODAY)).toContain('Generator synchronising panel');
    expect(mvDesignReportHtml(newProject('Empty'), TODAY)).not.toContain('Generator synchronising panel');
  });
});

describe('MV reports table setting', () => {
  it('follows the report rules: headings and figures centred, no header-only fault table', () => {
    for (const html of [mvSyncScheduleHtml(project, TODAY), mvDesignReportHtml(project, TODAY)]) {
      expect(html).toContain('thead th, thead th.n { text-align: center !important');
      expect(html).toContain('td.n { text-align: center !important');
      expect(html).not.toMatch(/\.n \{ text-align: right/);
    }
    expect(mvDesignReportHtml(project, TODAY)).not.toContain('Fault levels and switchgear');
  });
});
