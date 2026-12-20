import { describe, expect, it } from 'vitest';
import { cableSchedule, equipmentSchedule } from './schedules';
import { buildReportHtml } from './calcReport';
import { toCsv } from '../util/files';
import { sampleProject } from '../data/sampleProject';
import type { Project } from '../types';

describe('schedules', () => {
  it('cable schedule has one row per cable and the default CPC sizes', () => {
    const s = cableSchedule(sampleProject);
    expect(s.rows).toHaveLength(sampleProject.feeders.length);
    const inc = s.rows.find((r) => r[0] === 'C-INC-GF')!;
    expect(inc[5]).toBe('2 × 4C × 150 mm²'); // DEWA Table 3: 500 A needs 2 × 150 mm²
    expect(inc[6]).toBe(95); // 150 / 2 = 75, next standard size
    const mcc = s.rows.find((r) => r[0] === 'C-INC-MCC')!;
    expect(mcc[5]).toBe('4C × 240 mm²');
    expect(mcc[6]).toBe(120); // 240 / 2
  });

  it('equipment schedule includes the transformer and every board', () => {
    const s = equipmentSchedule(sampleProject);
    expect(s.rows.map((r) => r[0])).toEqual(['TX-MDB-1', 'MDB-1', 'SMDB-GF', 'DB-GF1', 'SMDB-FF', 'MCC-1']);
  });

  it('equipment schedule: a transformer is fed from the utility at its grid source\'s voltage', () => {
    const fed = (p: Project) => equipmentSchedule(p).rows.find((r) => r[0] === 'TX-MDB-1')![10];
    expect([fed(sampleProject), fed({ ...sampleProject, gridSources: [{ id: 'G', name: 'G', kv: 33 }] })]).toEqual(['Utility 11 kV', 'Utility 33 kV']);
  });

  it('schedule PDFs use the shared running header/footer and hide always-blank columns', async () => {
    const { scheduleHtml } = await import('./sheetPdf');
    const cableHtml = scheduleHtml(sampleProject, cableSchedule(sampleProject), 'Cable schedule');
    expect(cableHtml).toContain('counter(pages)');
    expect(cableHtml).not.toContain('<th>Tray route</th>');
    const eqHtml = scheduleHtml(sampleProject, equipmentSchedule(sampleProject), 'Equipment schedule');
    expect(eqHtml).not.toContain('<th>Surge protection</th>');
    expect(eqHtml).toContain('<th>Manufacturer</th>');
    const bare = { ...sampleProject, boards: sampleProject.boards.map((b) => ({ ...b, manufacturer: undefined, model: undefined, spd: undefined })) };
    const bareEqHtml = scheduleHtml(bare, equipmentSchedule(bare), 'Equipment schedule');
    expect(bareEqHtml).not.toContain('<th>Manufacturer</th>');
    expect(bareEqHtml).not.toContain('<th>Model</th>');
    expect(bareEqHtml).not.toContain('<th>Surge protection</th>');
  });
});

describe('CSV', () => {
  it('quotes cells with commas, quotes and newlines', () => {
    const csv = toCsv(['a', 'b'], [['x, y', 'say "hi"'], ['line\nbreak', 3]]);
    expect(csv).toBe('﻿a,b\r\n"x, y","say ""hi"""\r\n"line\nbreak",3');
  });
});

describe('calculation report', () => {
  it('is a complete HTML document with every section and escapes user text', () => {
    const html = buildReportHtml({ ...sampleProject, name: 'Tower <A&B>' });
    expect(html.startsWith('<!doctype html>')).toBe(true);
    expect(html).toContain('Tower &lt;A&amp;B&gt;');
    expect(html).not.toContain('Tower <A&B>');
    for (const h of ['Design basis', 'Load assessment', 'Transformer and standby generator sizing', 'Cable and breaker sizing', 'Short circuit study', 'Earth fault loop',
      'Protection discrimination study', 'Power factor correction', 'Assumptions', 'Calculation record']) {
      expect(html).toContain(h);
    }
    expect(html).not.toContain('Cable schedule');
    expect(html).not.toContain('DB schedule');
  });
});

describe('DEWA load distribution schedule', () => {
  it('lists every circuit of the villa DB with R/Y/B watts and ELCB groups', async () => {
    const { loadScheduleRows, buildLoadScheduleHtml, loadScheduleCsv } = await import('./loadScheduleDoc');
    const d = loadScheduleRows(sampleProject, 'DB-GF1');
    expect(d.rows).toHaveLength(21);
    // Lighting fills ways 1-2 (R2 left spare); power starts on the next ELCB section.
    expect(d.rows.map((r) => r.ref).slice(0, 5)).toEqual(['R1', 'Y1', 'B1', 'Y2', 'B2']);
    expect(d.groups.map((g) => g.ways)).toEqual([[1, 2], [3, 4], [5, 6], [7, 8]]);
    expect(d.groups.map((g) => `${g.category} ${g.sensitivityMa}`)).toEqual(['lighting 100', 'power 30', 'power 30', 'power 30']);
    for (const r of d.rows) expect(r.f.cableCsaMm2).toBeGreaterThanOrEqual(r.category === 'lighting' ? 2.5 : 4);
    expect(d.imbalance).toBeLessThan(10);
    for (const r of d.rows) expect([r.ph.R, r.ph.Y, r.ph.B].filter((x) => x !== '')).toHaveLength(1);
    const html = buildLoadScheduleHtml(sampleProject, 'DB-GF1');
    expect(html).toContain('LOAD DISTRIBUTION SCHEDULE');
    expect(html).toContain('WATT / UNIT');
    expect(html).toContain('ELCB-1');
    const csv = loadScheduleCsv(sampleProject, 'DB-GF1');
    expect(csv.rows).toHaveLength(21 + 3); // watt/unit row + circuits + connected total + maximum demand
  });
});
