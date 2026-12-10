import { describe, expect, it } from 'vitest';
import { runCalculations } from '../calc/runs';
import { sampleProject } from '../data/sampleProject';
import type { Project } from '../types';
import {
  cableText,
  circuitIssues,
  circuitResultsOf,
  getPanelOf,
  listPanelsOf,
  projectSummaryOf,
  r,
  runChecksOf,
} from './projectQueries';

const failingProject: Project = {
  ...sampleProject,
  name: 'Failing copy',
  feeders: sampleProject.feeders.map((f) =>
    f.id === 'GF-SKT' ? { ...f, cableCsaMm2: 1.5, lengthM: 120 } : f,
  ),
};

describe('projectQueries', () => {
  const run = runCalculations(sampleProject);
  const failRun = runCalculations(failingProject);

  it('r rounds finite numbers and returns undefined for undefined/non-finite', () => {
    expect(r(1.2345, 2)).toBe(1.23);
    expect(r(1.2345, 1)).toBe(1.2);
    expect(r(undefined)).toBeUndefined();
    expect(r(Number.NaN)).toBeUndefined();
    expect(r(Number.POSITIVE_INFINITY)).toBeUndefined();
  });

  it('cableText formats single and parallel cables', () => {
    const single = sampleProject.feeders.find((f) => f.id === 'GF-LTG')!;
    const parallel = sampleProject.feeders.find((f) => f.id === 'INC-GF')!;
    expect(cableText(single)).toBe('4C × 25 mm², 30 m');
    expect(cableText(parallel)).toBe('2 × 4C × 150 mm², 35 m');
  });

  it('projectSummaryOf returns headline figures matching the project', () => {
    const summary = projectSummaryOf(sampleProject, run);
    expect(summary.name).toBe(sampleProject.name);
    expect(summary.settings).toEqual({
      voltageV: sampleProject.voltageV,
      frequencyHz: sampleProject.frequencyHz,
      ambientC: sampleProject.ambientC,
      vdLimitPct: sampleProject.vdLimitPct,
    });
    expect(summary.panels).toBe(sampleProject.boards.length);
    expect(summary.circuits).toBe(sampleProject.feeders.length);
    expect(summary.connectedKw).toBeGreaterThan(0);
    expect(summary.demandKw).toBeGreaterThan(0);
    expect(summary.demandKva).toBeGreaterThan(0);
    expect(summary.demandCurrentA).toBeGreaterThan(0);
    expect(summary.transformers).toHaveLength(1);
    expect(summary.transformers[0].panel).toBe('MDB-1');
    expect(summary.todo.fail).toBe(0);
  });

  it('listPanelsOf returns every panel in supply order with electrical figures', () => {
    const panels = listPanelsOf(sampleProject);
    expect(panels).toHaveLength(sampleProject.boards.length);
    expect(panels[0].id).toBe('MDB-1');
    expect(panels[0].fedFrom).toBe('1000 kVA transformer');
    const smdb = panels.find((p) => p.id === 'SMDB-GF')!;
    expect(smdb.kind).toBe('SMDB');
    expect(smdb.fedFrom).toBe('MDB-1');
    expect(smdb.currentA).toBeGreaterThan(0);
    expect(smdb.loadingPct).toBeGreaterThan(0);
    expect(smdb.faultKA).toBeGreaterThan(0);
  });

  it('getPanelOf resolves exact and case-insensitive ids and throws on unknown panel', () => {
    const detail = getPanelOf(sampleProject, run, 'smdb-gf');
    expect(detail.id).toBe('SMDB-GF');
    expect(detail.fedFrom).toBe('MDB-1');
    expect(detail.incomer?.id).toBe('INC-GF');
    expect(detail.circuits.length).toBeGreaterThan(0);
    expect(detail.circuits.every((c) => c.panel === 'SMDB-GF')).toBe(true);

    expect(() => getPanelOf(sampleProject, run, 'NO-SUCH')).toThrowError(
      /No panel "NO-SUCH"\. Panels:/,
    );
  });

  it('runChecksOf reports failures, respects status filter and max/more cap', () => {
    const okChecks = runChecksOf(sampleProject, run, 'bad', 50);
    expect(okChecks.fail).toBe(0);
    expect(okChecks.items).toHaveLength(0);

    const badChecks = runChecksOf(failingProject, failRun, 'bad', 1);
    expect(badChecks.fail).toBeGreaterThan(0);
    expect(badChecks.items).toHaveLength(1);
    expect(badChecks.more).toBe(badChecks.fail - 1);
    expect(badChecks.circuits.length).toBeGreaterThan(0);

    const issues = circuitIssues(failRun, 'bad');
    expect(issues.some((x) => x.circuit === 'GF-SKT' && x.status === 'bad')).toBe(true);
  });

  it('circuitResultsOf filters by panel and status and caps with more', () => {
    const all = circuitResultsOf(run, undefined, 'all', 5);
    expect(all.circuits).toHaveLength(5);
    expect(all.more).toBe(run.results.length - 5);

    const onPanel = circuitResultsOf(run, 'smdb-ff', 'all', 50);
    expect(onPanel.circuits.length).toBeGreaterThan(0);
    expect(onPanel.circuits.every((c) => c.panel === 'SMDB-FF')).toBe(true);
    expect(onPanel.more).toBe(0);

    const badOnly = circuitResultsOf(failRun, 'SMDB-GF', 'bad', 50);
    expect(badOnly.circuits.some((c) => c.id === 'GF-SKT')).toBe(true);
  });
});
