import { describe, expect, it } from 'vitest';
import { DEFAULT_TYPES, newAssessment, withGroups, type LoadAssessment } from '../calc/loadAssessment';
import { keepBothDiversities } from '../calc/laDiversity';
import type { LaGroup, LaGroupRow } from '../calc/loadGroups';
import { newProject, type Project } from '../types';
import { conceptPanels, sumLoads } from './conceptPanels';
import { buildConceptReportHtml, conceptReportLandscape } from './conceptReport';

// Made-up site: 30 + 20 villas, common services with a fire pump on the generator only.
const row = (id: string, kw: number, pf: number, uf: number, more: Partial<LaGroupRow> = {}): LaGroupRow => ({ id, label: id, kw, pf, uf, ...more });
const group = (id: string, name: string, kind: LaGroup['kind'], qty: number, rows: LaGroupRow[]): LaGroup => ({ id, name, kind, pf: 0.9, uf: 1, df: 1, types: [{ id: `${id}t`, label: 'Type', qty, rows }] });
const villas = (essential = true): LaGroup[] => [
  group('a', '2-bedroom villas', 'units', 30, [{ id: 'l', label: 'Lighting', area: 160, density: 9, pf: 0.95, uf: 0.75 }, row('Air conditioning', 20, 0.85, 0.9)]),
  group('b', '4-bedroom villas', 'units', 20, [row('Air conditioning', 35, 0.85, 0.9)]),
  group('s', 'Common services', 'services', 1, [row('Street lighting', 25, 0.95, 1), row('Booster pump', 30, 0.85, 0.7, essential ? { essentialPct: 100 } : {}), ...(essential ? [row('Fire pump', 75, 0.85, 1, { df: 0, essentialPct: 100 })] : [])])
];
const site = (groups = villas(), more: Partial<Project> = {}, la: Partial<LoadAssessment> = {}): Project => {
  const a = withGroups(newAssessment(DEFAULT_TYPES[0], { gfaM2: 5000, floors: 2 }));
  return { ...newProject('Sample villas'), loadAssessment: { ...a, groups, ssStage: { count: 2 }, supply: { ...a.supply, coincidence: 0.9, sparePct: 10, maxLoadingPct: 80, voltage: 400, sizeList: 'market', maxTxKva: 1000 }, ...la }, ...more };
};
const text = (html: string) => html.replace(/<style>[\s\S]*?<\/style>/, '').replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ');

describe('concept report by main panel', () => {
  const c = conceptPanels(site())!, html = buildConceptReportHtml(site(), { date: '2026-12-28' });

  it('MD is the sum of the loads after their demand factor, the generator-only load apart', () => {
    const a = 30 * ((0.16 * 9 * 0.75) / 0.95 + (20 * 0.9) / 0.85), b = (20 * 35 * 0.9) / 0.85, s = 25 / 0.95 + (30 * 0.7) / 0.85;
    expect(c.total.md).toBeCloseTo(a + b + s, 6);
    expect(c.total.tcl).toBeCloseTo(30 * 21.44 + 700 + 55, 6);
    expect(c.total.ess).toBeCloseTo((30 * 0.7) / 0.85 + 75 / 0.85, 6);
  });

  it('the panels, the unit types and the load sheets add up to the same load', () => {
    const mains = sumLoads(c.subs.flatMap((x) => x.mains));
    for (const k of ['tcl', 'mdKw', 'md', 'essKw', 'ess'] as const) expect(mains[k]).toBeCloseTo(c.total[k], 6);
    expect(sumLoads(c.boards.map((b) => ({ tcl: 0, mdKw: 0, md: 0, essKw: b.essKw, ess: b.ess }))).ess).toBeCloseTo(c.total.ess, 6);
    const qty = (name: string) => c.subs.flatMap((x) => x.mains).flatMap((m) => m.rows).filter((r) => r.load === name).reduce((s, r) => s + (r.qty ?? 0), 0);
    expect(qty('2-bedroom villas')).toBeCloseTo(30, 6);
    expect(qty('4-bedroom villas')).toBeCloseTo(20, 6);
  });

  it('says so when a division by percentage gives a part of a unit', () => {
    const split = (pct: number[]) => conceptPanels(site(undefined, {}, { ssStage: { count: 2, split: { a: pct } } }))!.notes.join();
    expect(split([55, 45])).toContain('Whole number of units');
  });

  it('sizes the generator in kVA and kW, and names the largest motor load', () => {
    for (const b of c.boards) {
      expect(b.ess).toBeLessThanOrEqual(b.generator.kva! * 0.8 + 1e-6);
      expect(b.essKw).toBeLessThanOrEqual(b.generator.kw! * 0.8 + 1e-6);
    }
    expect(c.boards.some((b) => b.motor?.label === 'Fire pump' && b.motor.kw === 75)).toBe(true);
  });

  it('prints the sections in order, landscape, black and white, with one sheet per unit type', () => {
    expect(conceptReportLandscape(site())).toBe(true);
    expect(html).toContain('size: A4 landscape');
    const t = text(html), at = ['1. Project summary', '2. Load by unit type', '3. Maximum demand', '4. Loads on each main panel', '5. Essential load', '6. Space requirements', '7. Design assumptions', '8. To be confirmed', 'Appendix A.', 'A1. 2-bedroom villas · quantity 30', 'A3. Common services'].map((h) => t.indexOf(h));
    expect(at.every((x) => x >= 0)).toBe(true);
    expect([...at].sort((x, y) => x - y)).toEqual(at);
    for (const h of html.match(/#[0-9a-f]{3,6}\b/gi) ?? []) expect(['#000', '#444', '#999', '#fff', '#f2f2f2']).toContain(h.toLowerCase());
    expect(t).not.toMatch(/NaN|undefined|Infinity|MDL|Dubai|DEWA|coincidence/);
  });

  it('leaves the essential and future columns out when there is none', () => {
    const p = site(villas(false)), t = text(buildConceptReportHtml({ ...p, loadAssessment: { ...p.loadAssessment!, supply: { ...p.loadAssessment!.supply, sparePct: 0 } } }));
    expect(t).not.toMatch(/Essential|generator|Generator|Future load \d/);
    expect(t).toContain('5. Space requirements');
    expect(t).toContain('No future load is included');
  });

  it('shows the diversity of an item only when it is used, and says when it is used twice', () => {
    expect(text(html)).not.toContain('used on items');
    const g = villas();
    g[0].types[0].rows[1].df = 0.8;
    const t = text(buildConceptReportHtml(site(g)));
    expect(t).toContain('× the diversity factor of the item');
    expect(t).toContain('Diversity is used on items of the load sheets and again at the main panel');
  });

  it('prints both diversity factors with the reason when they are kept', () => {
    const g = villas();
    g[0].df = 0.85;
    const p = site(g), t = text(buildConceptReportHtml({ ...p, loadAssessment: keepBothDiversities(p.loadAssessment!, 'Agreed with the client') }));
    expect(t).toContain('0.85 within 2-bedroom villas, and 0.90 between groups at the main panel: Agreed with the client');
    expect(t).not.toContain('Diversity is used on items');
  });

  it('uses the substations of the assessment, not other saved ones, and says so', () => {
    const p = site(undefined, { substations: [1, 2, 3].map((i) => ({ id: `s${i}`, name: `S-${i}`, type: 'detached-ground' as const, transformers: 1 })) });
    expect(conceptPanels(p)!.subs.map((s) => s.ref)).toEqual(['SS-1', 'SS-2']);
    expect(text(buildConceptReportHtml(p))).toContain('This report uses the load assessment');
  });

  it('shows the RMU room of a detached substation, so the row adds up', () => {
    const p = site(undefined, { substations: ['SS-1', 'SS-2'].map((name) => ({ id: name, name, type: 'detached-ground' as const, transformers: 2 })) }), s = conceptPanels(p)!.subs[0];
    expect(s.rooms.reduce((x, r) => x + r.areaM2, 0)).toBeCloseTo(s.totalM2!, 1);
    expect(text(buildConceptReportHtml(p))).toContain('RMU room (m)');
  });

  it('shows where the room sizes come from, and asks to agree a smaller one', () => {
    const units = c.subs[0].units, plain = text(buildConceptReportHtml(site()));
    expect(plain).toContain('Size from');
    expect(plain).toContain('Standard sizes');
    expect(plain).not.toContain('Project: size set');
    const own = site(undefined, { substations: c.subs.map((s, i) => ({ id: s.ref, name: s.ref, type: 'conventional', transformers: s.units, ...(i ? {} : { sizes: { lv: { lengthM: 3, widthM: 3, madeFor: `conventional|${units}` } } }) })) });
    const t = text(buildConceptReportHtml(own));
    expect(t).toMatch(/3(\.00)? × 3(\.00)? 9(\.0)?/);
    expect(t).toContain('Project: size set for this substation.');
    expect(t).toContain('SS-1: smaller than the standard size, to be agreed with the electricity authority (LV electrical room)');
  });

  it('says what is missing before the transformers are chosen', () => {
    const t = text(buildConceptReportHtml(site([group('a', 'Villas', 'units', 1, [])])));
    expect(t).toContain('no transformers and substations in the load assessment yet');
    expect(t).not.toMatch(/NaN|undefined|Infinity/);
  });
});
