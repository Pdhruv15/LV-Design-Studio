// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import SystemDiagram from '../components/SystemDiagram';
import { mvPlan } from '../diagram/mvArrangement';
import { partProject } from '../diagram/mvShow';
import { faultPointResults } from '../calc/faultPoints';
import { rmuChecks } from '../calc/mvChecks';
import { runCalculations } from '../calc/runs';
import { substationSchedule } from '../calc/substationSchedule';
import { cableSchedule } from '../docs/schedules';
import { parseProject } from '../headless/project';
import { checkReferences } from './integrity';
import { loopSummaries } from './mvLoops';
import { mvSamples } from './mvSamples';
import { projectInputIssues } from './projectValidate';
import { sampleFileText } from './startSamples';

const DIR = path.resolve(process.cwd(), 'docs/samples/mv-networks');
const WRITE = process.env.WRITE_SAMPLES === '1';
const samples = mvSamples();
const [radial, ring, selective, closed] = samples.map((s) => s.project);
const counts = (p: typeof radial) => { const t = substationSchedule(p); return [t.rows.length, t.total.rmus, t.total.transformers]; };

describe('MV network samples', () => {
  it(WRITE ? 'writes the sample files' : 'the committed files are what the builder makes', () => {
    for (const { file, project } of samples) {
      if (WRITE) fs.writeFileSync(path.join(DIR, file), sampleFileText(project));
      expect(fs.readFileSync(path.join(DIR, file), 'utf-8') === sampleFileText(project), `${file} is not what src/model/mvSamples.ts builds. Run: npm run samples`).toBe(true);
    }
    expect(fs.readdirSync(DIR).filter((f) => f.endsWith('.lvds')).sort()).toEqual(samples.map((s) => s.file));
  });

  for (const { file, project: p } of samples) {
    it(`${file}: opens as saved, names no authority, and every check that applies passes`, () => {
      expect(parseProject(sampleFileText(p), file)).toEqual({ ...p, format: 'lvds.project' });
      expect(checkReferences(p)).toEqual([]);
      expect(projectInputIssues(p)).toEqual([]);
      expect(sampleFileText(p)).not.toMatch(/DEWA|ADDC|SEWA|FEWA|Etihad/i);
      // The mesh sample shows one RMU rated below the level the mesh raises it to.
      const failing = file === '06-mesh.lvds' ? ['RMU-03'] : [];
      expect(rmuChecks(p).filter((r) => r.checks.some((c) => c.status !== 'ok')).map((r) => r.rmu)).toEqual(failing);
      expect(cableSchedule(p).rows.filter((r) => r[r.length - 1] !== 'PASS')).toEqual([]);
      for (const f of faultPointResults(p)) expect(f.icuOk, f.place).toBe(true);
      for (const s of substationSchedule(p).rows) for (const t of s.transformers) expect(t.loadingPct!, t.boardId).toBeLessThan(file === '06-mesh.lvds' ? 100 : 80);
    });
    it(`${file}: every RMU and transformer is drawn`, () => {
      const none = () => {};
      const svg = renderToStaticMarkup(createElement(SystemDiagram, { project: p, results: runCalculations(p).results, hideLegend: true, selectedFeederId: null, selectedBoardId: null, onSelectFeeder: none, onSelectBoard: none }));
      const drawn = [...svg.matchAll(/data-rmu="([^"]+)"/g)].map((m) => m[1]);
      expect(drawn.sort()).toEqual(p.rmus!.map((r) => r.name).sort());
      for (const b of p.boards) expect(svg, b.id).toContain(b.id);
      if (process.env.DUMP_SVG) fs.writeFileSync(path.join(process.env.DUMP_SVG, `${file}.svg`), svg);
    });
  }

  it('closed ring: every section within its rating, the current each way and the level at each RMU', () => {
    expect(counts(closed)).toEqual([8, 8, 8]);
    const [l] = loopSummaries(closed);
    expect([l.networkType, l.rmus.length, l.normallyOpen.length]).toEqual(['closed-ring', 8, 0]);
    expect(l.ring!.problem).toBeUndefined();
    expect(l.ring!.shareM).toBe(425);
    expect(l.ring!.sections.every((x) => x.pct! < 80 && x.currentA! > 0)).toBe(true);
    expect(l.ring!.faultKa.every((ka) => ka! > 10 && ka! < 20)).toBe(true);
    expect(l.checks.map((c) => c.status)).toEqual(['ok', 'note']);
  });

  it('radial: 2 feeders of 5 substations, each ending in a unit with one ring switch', () => {
    expect(counts(radial)).toEqual([10, 10, 10]);
    expect(loopSummaries(radial).map((l) => [l.name, l.rmus.length, l.normallyOpen.length])).toEqual([['Feeder 1', 5, 0], ['Feeder 2', 5, 0]]);
    for (const r of mvPlan(radial).rings) expect(r.items.map((x) => x.kind === 'rmu' && x.ringWays)).toEqual([2, 2, 2, 2, 1]);
  });

  it('open ring: 2 rings of 8 substations, one open point in the middle, and one end can carry the whole ring', () => {
    expect(counts(ring)).toEqual([16, 16, 20]);
    for (const l of loopSummaries(ring)) {
      expect([l.rmus.length, l.transformers.length, l.normallyOpen.length]).toEqual([8, 10, 1]);
      expect(l.demandKva).toBeGreaterThan(5900); expect(l.demandKva).toBeLessThan(6100);
      expect(l.loadingPct!).toBeLessThan(80);
      expect(l.leg1CurrentA! / l.fullLoopCurrentA).toBeCloseTo(0.5, 1);
      expect(l.checks.map((c) => c.status)).toEqual(['ok', 'ok']);
    }
  });

  it('secondary selective: each substation has a transformer on both feeders and a coupler, and one of them can carry it', () => {
    expect(counts(selective)).toEqual([6, 12, 12]);
    for (const s of substationSchedule(selective).rows) expect(s.n1LoadingPct!, s.name).toBeLessThanOrEqual(100);
    const loopOf = (id: string) => selective.rmus!.find((r) => r.name === selective.boards.find((b) => b.id === id)!.rmu)!.loopId;
    expect(selective.ties!.map((t) => [loopOf(t.a), loopOf(t.b), !!t.closed])).toEqual(Array(6).fill(['FEEDER-A', 'FEEDER-B', false]));
    // Show, one substation: its two boards side by side with their coupler, and no other.
    for (const t of selective.ties!) {
      const part = partProject(selective, { kind: 'substation', name: t.id.replace('BC', 'SS') });
      expect(part.boards.map((b) => b.id), t.id).toEqual([t.a, t.b]);
    }
    // A feeder lost: the other one carries both.
    expect(loopSummaries(selective).reduce((n, l) => n + l.fullLoopCurrentA, 0)).toBeLessThan(400);
  });
});
