import { afterEach, describe, expect, it } from 'vitest';
import { REFERENCE_CABLE_TABLE, cableDataStatus, cables, getCable, methodRating, projectCableIssues, resolveCable, setCables, setProjectCables, type CableSpec } from './cableTable';
import { sampleProject } from '../data/sampleProject';
import { parseProject } from '../headless/project';
import { projectInputIssues } from '../model/projectValidate';
import type { CableFamily } from './cableFamily';

const ref = (csa: number) => REFERENCE_CABLE_TABLE.find((c) => c.csaMm2 === csa)!;
const mine = (csa: number, extra: Partial<CableSpec> = {}): CableSpec => ({ csaMm2: csa, rOhmPerKm20C: 0.5, xOhmPerKm: 0.2, ampacityA: 111, ...extra });

afterEach(() => { setProjectCables(undefined); setCables(null); });

describe('project cable rows', () => {
  it('lookup order: project row, then database row, then built-in', () => {
    setCables([{ ...ref(35), rOhmPerKm20C: 0.6 }, { ...ref(50), rOhmPerKm20C: 0.4 }]);
    setProjectCables([mine(35)]);
    expect(getCable(35).rOhmPerKm20C).toBe(0.5); // project
    expect(getCable(50).rOhmPerKm20C).toBe(0.4); // database
    expect(resolveCable(70)).toEqual({ spec: ref(70), source: 'fallback' }); // built-in
    setProjectCables(undefined);
    expect(getCable(35).rOhmPerKm20C).toBe(0.6);
  });

  it('with no project rows the results are unchanged', () => {
    const before = [getCable(240), resolveCable(16), methodRating(25, 'E'), cables()];
    setProjectCables(undefined);
    setProjectCables([]);
    expect([getCable(240), resolveCable(16), methodRating(25, 'E'), cables()]).toEqual(before);
    expect(cables()).toBe(REFERENCE_CABLE_TABLE);
  });

  it('a project row works on the built-in table and adds a size the database lacks', () => {
    setProjectCables([mine(16), mine(400)]);
    expect(getCable(16).xOhmPerKm).toBe(0.2);
    expect(getCable(400).ampacityA).toBe(111);
    expect(cables().map((c) => c.csaMm2)).toContain(400);
    expect(cables()).toEqual([...cables()].sort((a, b) => a.csaMm2 - b.csaMm2));
  });

  it('source: manufacturer only with manufacturer and document, else user', () => {
    setProjectCables([mine(16), mine(25, { manufacturer: 'Maker', referenceDoc: 'DS-1' })]);
    expect(resolveCable(16)?.source).toBe('user');
    expect(resolveCable(25)?.source).toBe('manufacturer');
    expect(cableDataStatus({ feeders: [{ cableCsaMm2: 16 }] as never }).sizes).toEqual([{ csaMm2: 16, source: 'user' }]);
  });

  it('method ratings: the project row first, a method it lacks comes from the database row', () => {
    setCables([{ ...ref(35), methodRatings: { C: 150, B1: 140 } }]);
    setProjectCables([mine(35, { methodRatings: { C: 99 } })]);
    expect(methodRating(35, 'E')?.a).toBe(111);
    expect(methodRating(35, 'C')?.a).toBe(99);
    expect(methodRating(35, 'B1')?.a).toBe(140);
    expect(methodRating(35, 'A1')).toBeNull();
  });

  it('another cable family is matched by family and size', () => {
    const al: CableFamily = { conductor: 'al', insulation: 'xlpe', form: 'multi' };
    setProjectCables([mine(95, { family: al }), mine(95)]);
    expect(resolveCable(95, al)?.spec.family).toEqual(al);
    expect(resolveCable(95, al)?.spec.ampacityA).toBe(111);
    expect(resolveCable(95)?.spec.family).toBeUndefined();
  });

  it('unusable rows are ignored and the first of a repeated size wins', () => {
    setProjectCables([mine(16, { rOhmPerKm20C: -1 }), mine(25), mine(25, { rOhmPerKm20C: 9 })]);
    expect(getCable(16)).toEqual(ref(16));
    expect(getCable(25).rOhmPerKm20C).toBe(0.5);
  });

  it('checks the rows', () => {
    expect(projectCableIssues(undefined)).toEqual([]);
    expect(projectCableIssues([mine(16)])).toEqual([]);
    expect(projectCableIssues('x')).toHaveLength(1);
    expect(projectCableIssues([mine(0), mine(16, { xOhmPerKm: -0.1 }), mine(25, { ampacityA: NaN }), mine(35, { methodRatings: { Z: 5 } as never }), mine(50), mine(50), null])).toHaveLength(6);
    const p = { ...sampleProject, cableRows: [mine(16, { rOhmPerKm20C: 0 })] };
    expect(projectInputIssues(p).some((i) => i.text.includes('Project cable rows') && i.status === 'bad')).toBe(true);
    expect(projectInputIssues({ ...sampleProject, cableRows: [mine(16)] }).some((i) => i.text.includes('Project cable rows'))).toBe(false);
  });

  it('is saved in the file and used after loading it again', () => {
    const rows = [mine(16, { manufacturer: 'Maker', referenceDoc: 'DS-1', methodRatings: { C: 120 } })];
    const text = JSON.stringify({ ...sampleProject, cableRows: rows });
    const loaded = parseProject(text, 'x.lvds');
    expect(loaded.cableRows).toEqual(rows);
    expect(getCable(16).rOhmPerKm20C).toBe(0.5);
    expect(methodRating(16, 'C')).toEqual({ a: 120, source: 'manufacturer' });
    const plain = parseProject(JSON.stringify(sampleProject), 'y.lvds');
    expect(plain.cableRows).toBeUndefined();
    expect(getCable(16)).toEqual(ref(16));
  });
});
