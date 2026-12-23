import { describe, expect, it } from 'vitest';
import fs from 'node:fs';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import path from 'node:path';
import { ASSESSMENT_FILE, VILLA_FILE, VILLA_SPACES, assessmentSample, villaSample } from './villaSamples';
import { sampleFileText } from './startSamples';
import { parseProject } from '../headless/project';
import { checkReferences } from './integrity';
import { projectInputIssues } from './projectValidate';
import { runCalculations } from '../calc/runs';
import SystemDiagram from '../components/SystemDiagram';
import { boardPhaseKw, circuitWatts, elcbGroups, imbalancePct, minWireMm2 } from '../calc/loadSchedule';
import { PHASE_UNBALANCE_CHECK_PCT } from '../calc/phaseBalance';
import { boardTotals } from '../calc/summary';
import { assess } from '../calc/loadAssessment';
import { groupTotals } from '../calc/loadGroups';

const DIR = path.resolve(process.cwd(), 'docs/samples');
const WRITE = process.env.WRITE_SAMPLES === '1';
const villa = villaSample(), assessment = assessmentSample();
const samples = [[VILLA_FILE, villa], [ASSESSMENT_FILE, assessment]] as const;

describe('sample projects', () => {
  it(WRITE ? 'writes the sample files' : 'the committed files are what the builder makes', () => {
    for (const [file, p] of samples) {
      if (WRITE) fs.writeFileSync(path.join(DIR, file), sampleFileText(p));
      expect(fs.readFileSync(path.join(DIR, file), 'utf-8') === sampleFileText(p), `${file} is not what src/model/villaSamples.ts builds. Run: npm run samples`).toBe(true);
    }
    expect(fs.readdirSync(DIR).filter((f) => f.endsWith('.lvds')).sort()).toEqual(samples.map(([file]) => file));
  });

  it('opens as saved, with no dangling reference, no input issue and no authority named', () => {
    for (const [file, p] of samples) {
      expect(parseProject(sampleFileText(p), file)).toEqual({ ...p, format: 'lvds.project' });
      expect(checkReferences(p), file).toEqual([]);
      expect(projectInputIssues(p), file).toEqual([]);
      expect(sampleFileText(p)).not.toMatch(/DEWA|ADDC|SEWA|FEWA|Etihad/i);
    }
  });
});

describe('sample 1: G+1 villa', () => {
  const run = runCalculations(villa);

  it('is one MDB feeding the roof SMDB and a DB per floor, and nothing else', () => {
    expect(villa.boards.map((b) => [b.id, b.kind, b.upstreamId, b.level?.level])).toEqual([
      ['MDB-1', 'MDB', undefined, 'G'], ['SMDB-RF', 'SMDB', 'MDB-1', 'R'], ['DB-GF', 'DB', 'MDB-1', 'G'], ['DB-FF', 'DB', 'MDB-1', '1']
    ]);
    expect(villa.feeders.filter((f) => f.boardId === 'MDB-1').map((f) => f.feedsBoardId)).toEqual(['SMDB-RF', 'DB-GF', 'DB-FF']);
    expect(villa.feeders.filter((f) => f.loadType === 'hvac').every((f) => f.boardId === 'SMDB-RF')).toBe(true);
    expect(villa.feeders.filter((f) => f.boardId === 'SMDB-RF').every((f) => f.loadType === 'hvac')).toBe(true);
  });

  it('passes every check: cables, breakers, voltage drop, earthing and the incoming cable', () => {
    expect(run.results.filter((r) => r.status !== 'ok').map((r) => r.feeder.id)).toEqual([]);
    expect(run.earthing.filter((r) => r.disconnection !== 'ok' || r.adiabatic !== 'ok').map((r) => r.feeder.id)).toEqual([]);
    expect(run.selectivity.filter((r) => !r.ratioOk).map((r) => r.downstream.id)).toEqual([]);
    expect(run.supplyIncomers?.map((r) => r.status)).toEqual(['ok']);
  });

  it('has a proper schedule: loads from the points, wire sizes, balanced phases, no mixed ELCB', () => {
    for (const id of ['DB-GF', 'DB-FF']) {
      const board = villa.boards.find((b) => b.id === id)!, circuits = villa.feeders.filter((f) => f.boardId === id);
      const slots = [...circuits, ...board.spareWays!].map((c) => `${c.phase}${c.way}`);
      expect(new Set(slots).size, id).toBe(slots.length);
      expect(slots.length % 3, `${id}: every way is filled or spare`).toBe(0);
      for (const f of circuits) {
        expect(f.loadKw, f.id).toBeCloseTo(circuitWatts(f, board) / 1000, 6);
        expect(f.cableCsaMm2, f.id).toBeGreaterThanOrEqual(minWireMm2(villa, f));
      }
      expect(imbalancePct(boardPhaseKw(villa, id)), id).toBeLessThan(PHASE_UNBALANCE_CHECK_PCT);
      expect(elcbGroups(villa, board).map((g) => g.category), id).not.toContain('mixed');
    }
    expect(boardTotals(villa, 'MDB-1').connectedKw).toBeCloseTo(60.47, 2);
  });

  it('the SLD draws the breaker and cable of the load schedule on every feeder', () => {
    const none = () => {};
    const svg = renderToStaticMarkup(createElement(SystemDiagram, { project: villa, results: run.results, hideLegend: true, selectedFeederId: null, selectedBoardId: null, onSelectFeeder: none, onSelectBoard: none }));
    const text = svg.replace(/<[^>]+>/g, '\n').replace(/\n+/g, '\n');
    const drawn = [...text.matchAll(/(\d+)A TPN MCB\n(\d)C (\d+)mm² [^\n]*\n[^\n]*· (\d+)m/g)].map((m) => m.slice(1).join(' '));
    const feeders = villa.feeders.filter((f) => !f.phase); // the DBs' final circuits are on their schedules
    expect(drawn.sort()).toEqual(feeders.map((f) => [f.breakerRatingA, f.cores, f.cableCsaMm2, f.lengthM].join(' ')).sort());
    // A board carries the rating of the breaker that feeds it.
    for (const f of villa.feeders.filter((x) => x.feedsBoardId)) expect(villa.boards.find((b) => b.id === f.feedsBoardId)!.ratedCurrentA, f.id).toBe(f.breakerRatingA);
  });
});

describe('sample 2: 3-bedroom villa load assessment', () => {
  const a = assessment.loadAssessment!, r = assess(a);

  it('adds up by category (kW, by hand) at a diversity of 0.8', () => {
    expect(a.gfaM2).toBe(260);
    expect(a.groups!.map((g) => [g.name, +groupTotals(g).connectedKw.toFixed(2)])).toEqual([
      ['Lighting', 2.68], ['Small power', 13.48], ['HVAC (ducted split AC)', 12.28], ['Kitchen equipment', 9], ['EV charger', 7]
    ]);
    expect(r.connectedKw).toBeCloseTo(44.44, 2);
    expect(r.mdKw).toBeCloseTo(0.8 * r.connectedKw, 6);
    expect(r.categories.every((c) => Math.abs(c.diversity - 0.8) < 1e-9)).toBe(true);
  });

  it('has the rooms asked for, one EV charger and no pool', () => {
    const names = VILLA_SPACES.map((s) => s.name);
    expect(names.filter((n) => /bedroom/i.test(n))).toHaveLength(3);
    expect(names.filter((n) => /king/.test(n))).toHaveLength(2);
    expect(names).toEqual(expect.arrayContaining(['Kitchen', 'Living room', 'Majlis', "Maid's room", "Maid's bathroom", 'Laundry', 'Powder room', "Driver's room", 'Garage', 'Garden lighting', 'Pump room']));
    expect(JSON.stringify(a.groups).match(/EV charger, 7 kW/g)).toHaveLength(1);
    expect(a.services.pool).toBe(false);
  });
});
