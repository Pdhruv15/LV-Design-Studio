import { describe, expect, it } from 'vitest';
import { sampleProject } from '../../data/sampleProject';
import { runCalculations } from '../../calc/runs';
import { CATALOGUE, CATEGORIES, unavailable, type ExportContext } from './exportCatalogue';
import { PFC_CALC_DEFAULT } from '../../calc/pfcCalc';
import { UPS_DEFAULTS } from '../../calc/ups';
import { PV_DEFAULTS } from '../../calc/solar';
import { CONTAINMENT_DEFAULT } from '../../calc/containment';
import { emptyTrayPlan } from '../../calc/cableTray';
import { registerRows } from '../../docs/drawingRegister';
import { buildRegisterWorkbook } from '../../docs/registerWorkbook';
import { network } from '../../../tests/fixtures/networks';
import type { Project } from '../../types';

const run = runCalculations(sampleProject);
const ctx: ExportContext = { project: sampleProject, run, stale: [] };

describe('export centre catalogue', () => {
  it('has every one of the seven groups, and unique keys', () => {
    for (const c of CATEGORIES) expect(CATALOGUE.some((e) => e.category === c), c).toBe(true);
    expect(new Set(CATALOGUE.map((e) => e.key)).size).toBe(CATALOGUE.length);
  });

  it('builds every available document of the sample project as a complete HTML page', () => {
    const built = CATALOGUE.filter((e) => !unavailable(e, ctx));
    expect(built.length).toBeGreaterThanOrEqual(10);
    for (const e of built) {
      const parts = e.build(ctx);
      expect(parts.length, e.key).toBeGreaterThan(0);
      for (const p of parts) {
        expect(p.html.trimStart().toLowerCase().startsWith('<!doctype html>'), `${e.key}: doctype`).toBe(true);
        expect(p.html, `${e.key}: no unfilled tokens`).not.toContain('${');
        expect(p.file, `${e.key}: file name`).toMatch(/^[\w.-][\w .()-]*$/);
        expect(p.page.cssPages, `${e.key}: cssPages`).toBe(true);
      }
    }
  });

  it('holds back documents that need results until the calculations are run and current', () => {
    const needs = CATALOGUE.filter((e) => e.needsRun);
    expect(needs.length).toBeGreaterThan(0);
    for (const e of needs) {
      expect(unavailable(e, { ...ctx, run: undefined })).toMatch(/Run the calculations/);
      expect(unavailable(e, { ...ctx, stale: ['vd'] as ExportContext['stale'] })).toMatch(/out of date/);
    }
    expect(CATALOGUE.filter((e) => !e.needsRun && !e.missing).every((e) => !unavailable(e, { ...ctx, run: undefined }))).toBe(true);
  });

  it('says why a document has nothing to export', () => {
    const empty = { ...sampleProject, pfcCalc: undefined, upsSystems: [], substations: [] };
    const c = { ...ctx, project: empty };
    expect(unavailable(CATALOGUE.find((e) => e.key === 'pfc-calc')!, c)).toBe('No PFC calculation entered');
    expect(unavailable(CATALOGUE.find((e) => e.key === 'ups')!, c)).toBe('No UPS system entered');
    expect(unavailable(CATALOGUE.find((e) => e.key === 'dm-form')!, c)).toBe('No substation entered');
  });

  it('builds the documents that need their own inputs once those are entered', () => {
    const p = {
      ...sampleProject, pfcCalc: { ...PFC_CALC_DEFAULT, title: 'MDB-1' },
      upsSystems: [{ ...UPS_DEFAULTS, id: 'u', name: 'UPS-1', loads: [{ id: 'a', name: 'Servers', qty: 10, w: 1000, pf: 0.9 }] }],
      lightning: { lengthM: 30, widthM: 20, heightM: 12, method: 'mesh', meshM: 10, downSpacingM: 15 },
      pv: PV_DEFAULTS, containmentCalc: CONTAINMENT_DEFAULT,
      trays: { ...emptyTrayPlan(), routes: [{ id: 'r', name: 'A', lengthM: 20, cables: [{ id: 'c', cores: 4, csaMm2: 95, qty: 2 }] }] },
      substations: [{ id: 's', name: 'SS-1', type: 'conventional', transformers: 2 }],
      building: { buildings: [{ id: 'b1', name: 'Tower A', levels: [{ id: 'g', name: 'Ground', kind: 'ground', grossAreaM2: 400 }] }], rooms: [] },
      drawingSet: { prefix: 'E-SLD-', register: true, sheets: [{ id: 'a', number: 'E-SLD-001', title: 'SLD — MDB-1', kind: 'system', boards: ['MDB-1'], size: 'A3' }],
        issues: [{ id: 'T-001', date: '2026-10-15', purpose: 'FOR APPROVAL', description: 'First issue', to: 'DEWA', sheets: [{ id: 'a', number: 'E-SLD-001', title: 'SLD — MDB-1', rev: 'A' }] }] }
    } as unknown as Project;
    const c = { ...ctx, project: p };
    for (const key of ['pfc-calc', 'ups', 'lightning', 'solar', 'containment', 'tray-schedule', 'dm-form', 'project-summary', 'building-summary', 'drawing-register', 'submissions']) {
      const e = CATALOGUE.find((x) => x.key === key)!;
      expect(unavailable(e, c), key).toBeUndefined();
      const parts = e.build(c);
      expect(parts.length, key).toBe(1);
      expect(parts[0].html.trimStart().toLowerCase().startsWith('<!doctype html>'), key).toBe(true);
      expect(parts[0].page.cssPages, `${key}: cssPages`).toBe(true);
      expect(parts[0].html, `${key}: @page size`).toMatch(/@page\s*\{[^}]*\bsize\s*:/i);
    }
    const tray = CATALOGUE.find((x) => x.key === 'tray-schedule')!.build(c)[0];
    expect(tray.page).toMatchObject({ pageSize: 'A4', landscape: true, cssPages: true });
    expect(tray.html).toContain('@page{size:A4 landscape;margin:12mm}');
    for (const key of ['pfc-calc', 'ups', 'lightning', 'solar', 'containment', 'dm-form', 'building-summary']) {
      expect(CATALOGUE.find((x) => x.key === key)!.build(c)[0].page.landscape, `${key}: portrait`).toBe(false);
    }
    expect(CATALOGUE.find((x) => x.key === 'project-summary')!.build(c)[0].page.landscape).toBe(true);
  });

  it('resolves real paper sizes (never Auto) in the Export Centre drawing register and Excel register workbook', () => {
    const big = network(12, 'shallow');
    const set = {
      prefix: 'E-SLD-', register: true,
      sheets: [
        { id: 'small', number: 'E-SLD-001', title: 'Small sheet', kind: 'system' as const, boards: [big.boards[0].id], size: 'auto' as const },
        { id: 'wide', number: 'E-SLD-002', title: 'Full network', kind: 'system' as const, boards: big.boards.map((b) => b.id), size: 'auto' as const }
      ]
    };
    const p = { ...big, drawingSet: set } as Project;
    const entry = CATALOGUE.find((x) => x.key === 'drawing-register')!;
    const html = entry.build({ project: p, run: undefined, stale: [] })[0].html;
    expect(html).not.toContain('>Auto<');
    const rows = registerRows(set, [], undefined, p);
    expect(rows.map((r) => r.size)).not.toContain('Auto');
    expect(['A2', 'A1']).toContain(rows[1].size);
    expect(html).toContain(`>${rows[0].size}<`);
    expect(html).toContain(`>${rows[1].size}<`);

    const wb = buildRegisterWorkbook(p, set);
    const ws = wb.getWorksheet('Drawing register')!;
    const xlSizes: string[] = [];
    ws.eachRow((r) => { if (typeof r.getCell(1).value === 'number') xlSizes.push(String(r.getCell(4).value)); });
    expect(xlSizes).toEqual(rows.map((r) => r.size));
  });
});
