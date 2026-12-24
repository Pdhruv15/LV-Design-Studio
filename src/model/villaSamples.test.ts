// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import fs from 'node:fs';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import path from 'node:path';
import { ASSESSMENT_FILE, LIGHTING, VILLA_FILE, VILLA_SPACES, assessmentSample, villaSample } from './villaSamples';
import { sampleFileText } from './startSamples';
import { VILLA_PLANS, villaPlanDxf } from './villaPlans';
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
import { faultPointResults } from '../calc/faultPoints';
import { buildBom } from '../calc/bom';
import { sizePv } from '../calc/solar';
import { lightningRisk, studyRiskInputs } from '../calc/lightningRisk';
import { cableSchedule } from '../docs/schedules';
import { readCadDrawing } from '../engines/cad/reader';
import { planFromDrawing } from './cadDrawing';
import { layerMapFor, roomsFromPlan } from './cadRooms';
import { luminaireSchedule } from './luminaireSchedule';
import { specView } from './specDoc';
import { specDocxBytes } from '../docs/specWord';

const DIR = path.resolve(process.cwd(), 'docs/samples');
const WRITE = process.env.WRITE_SAMPLES === '1';
const PLANS = path.resolve(process.cwd(), 'electron/samples');
const villa = villaSample(), assessment = assessmentSample();
const samples = [[VILLA_FILE, villa], [ASSESSMENT_FILE, assessment]] as const;

describe('sample projects', () => {
  it(WRITE ? 'writes the sample files' : 'the committed files are what the builder makes', () => {
    for (const [file, p] of samples) {
      if (WRITE) fs.writeFileSync(path.join(DIR, file), sampleFileText(p));
      expect(fs.readFileSync(path.join(DIR, file), 'utf-8') === sampleFileText(p), `${file} is not what src/model/villaSamples.ts builds. Run: npm run samples`).toBe(true);
    }
    for (const plan of VILLA_PLANS) {
      const file = path.join(PLANS, plan.file), text = villaPlanDxf(plan);
      if (WRITE) fs.writeFileSync(file, text);
      expect(fs.readFileSync(file, 'utf-8') === text, `${plan.file} is not what src/model/villaPlans.ts draws. Run: npm run samples`).toBe(true);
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
    expect(villa.feeders.filter((f) => f.boardId === 'MDB-1').map((f) => f.feedsBoardId ?? f.loadType)).toEqual(['SMDB-RF', 'DB-GF', 'DB-FF', 'pv']);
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
    expect(boardTotals(villa, 'MDB-1').connectedKw).toBeCloseTo(68.27, 2);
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

describe('sample 1: the studies on the same villa', () => {
  const run = runCalculations(villa);

  it('voltage drop: the worst circuit is well inside the 4 % limit', () => {
    const worst = [...run.results].sort((a, b) => b.vdTotalPct - a.vdTotalPct)[0];
    expect([worst.feeder.id, worst.vdTotalPct.toFixed(2)]).toEqual(['DB-GF-B6', '2.06']);
  });

  it('short circuit: every busbar and the longest final circuit, falling away from the 16 kA source', () => {
    const r = faultPointResults(villa);
    expect(r.map((x) => [x.point.boardId ?? x.point.feederId, x.ikKa.toFixed(2)])).toEqual([['MDB-1', '12.50'], ['SMDB-RF', '8.00'], ['DB-GF', '9.91'], ['DB-FF', '5.94'], ['DB-GF-B2', '0.47']]);
    // Each board's outgoing breakers can break its fault level.
    for (const f of villa.feeders) expect(f.breakerIcuKa, f.id).toBeGreaterThanOrEqual(r.find((x) => x.point.boardId === f.boardId)!.ikKa);
    const ground = villa.feeders.filter((f) => f.boardId === 'DB-GF');
    expect(Math.max(...ground.map((f) => f.lengthM))).toBe(villa.feeders.find((f) => f.id === 'DB-GF-B2')!.lengthM);
    expect(villa.faultPoints![4].distanceM).toBe(35);
  });

  it('cable schedule: one row per circuit, all passing', () => {
    const { headers, rows } = cableSchedule(villa);
    expect(rows).toHaveLength(villa.feeders.length);
    expect(rows.every((row) => row[headers.indexOf('Status')] === 'PASS')).toBe(true);
  });

  it('BOQ: the panels, armoured cable lengths and points of the schedule', () => {
    const bom = buildBom(villa), qty = (text: string) => bom.filter((i) => i.description.includes(text)).reduce((n, i) => n + i.qty, 0);
    expect(bom.filter((i) => i.section === 'A').reduce((n, i) => n + i.qty, 0)).toBe(4);
    expect([qty('4C × 25 mm²'), qty('4C × 10 mm²'), qty('4C × 4 mm²')]).toEqual([30, 45, 69]);
    const points = (t: 'ltg' | 's13') => villa.feeders.reduce((n, f) => n + (f.points?.[t] ?? 0), 0);
    expect([qty('Lighting point'), qty('13 A socket-outlet')]).toEqual([points('ltg'), points('s13')]);
  });

  it('solar PV: on grid, inside the roof area and the connected load, and drawn as sized', () => {
    const r = sizePv(villa.pv!, villa.voltageV), connected = boardTotals(villa, 'MDB-1').connectedKw;
    expect([r.status, r.panels, r.kwp, r.inverters * r.inverterKw]).toEqual(['ok', 28, 15.4, 15]);
    expect(r.roofNeededM2).toBeLessThanOrEqual(villa.pv!.roofAreaM2!);
    expect(r.kwp).toBeLessThan(connected);
    const way = villa.feeders.find((f) => f.generation)!;
    expect([way.boardId, way.loadKw, way.breakerRatingA]).toEqual(['MDB-1', 15, r.acBreakerA]);
    expect(villa.upsSystems ?? []).toEqual([]); // no battery
    expect(buildBom(villa).find((i) => i.description.includes('PV module'))?.qty).toBe(28);
  });

  it('specification: every value filled in, and its tables agree with the boards, breakers, lights and PV', async () => {
    const spec = villa.spec!, view = specView(spec, villa);
    const table = (caption: string) => spec.sections.flatMap((s) => s.clauses).find((c) => c.kind === 'table' && c.text === caption)!.table!.rows.slice(1);
    expect(view.missing).toEqual([]);
    expect(view.blocks.map((b) => b.no)).toEqual(['1', '2', '3', '4', '5', '6', '7', '8', '9', '10', '11', '12', 'A']);
    expect(table('Distribution boards').map((r) => [r[0], r[3]])).toEqual(villa.boards.map((b) => [b.id, `${b.ratedCurrentA} A`]));
    expect(table('Feeders from the main board').map((r) => r[1])).toEqual(['63 A TP+N', '63 A TP+N', '40 A TP+N', '32 A TP+N']);
    expect(table('Luminaires counted on the floor plans').map((r) => Number(r[1]))).toEqual(luminaireSchedule(villa).map((l) => l.count));
    expect(table('Design basis')[0][1]).toBe('68.27 kW');
    expect(table('Solar PV system')[1][1]).toBe('15.4 kWp: 28 modules of 550 W in 2 strings of 14');
    expect(table('RCCB groups').map((r) => r[3])).toEqual(Array(7).fill('30 mA'));
    expect(buildBom(villa).filter((i) => i.description.startsWith('RCCB')).map((i) => [/(\d+) mA/.exec(i.description)![1], i.qty])).toEqual([['30', 6], ['30', 1]]);
    expect(table('Target and calculated lighting levels').every((r) => Number(r[2]) >= Number(r[1]))).toBe(true);
    expect((await specDocxBytes(villa, spec)).length).toBeGreaterThan(5000);
  });

  it('lightning assessment: complete, and no protection needed for a direct strike', () => {
    const r = lightningRisk(studyRiskInputs(villa.lightning!));
    // 18 × 14 + 6 × 8.6 × (18 + 14) + 9π × 8.6² = 3994.37 m²; × 0.1 × 10 × 2 per km² × 0.5 × 10⁻⁴ loss
    expect(r.collectionAreaM2).toBeCloseTo(3994.37, 2);
    expect(r.rows[0].risk).toBeCloseTo(3.994e-7, 10);
    expect(r).toMatchObject({ status: 'ok', minimum: 'none', sensitivityMinimum: 'none', missing: [] });
  });
});

describe('sample 1: floor plans and lighting', () => {
  it('the drawings hold the rooms and boards of the project', () => {
    for (const plan of VILLA_PLANS) {
      expect(villa.cadPlans).toContainEqual({ building: 'villa', level: plan.level, file: plan.file, units: 4 });
      const d = planFromDrawing(readCadDrawing(new Uint8Array(fs.readFileSync(path.join(PLANS, plan.file)))));
      const drawn = roomsFromPlan(d, layerMapFor(villa, d.layers ?? []), undefined).rooms.map((r) => [r.name.toUpperCase(), r.areaM2.toFixed(1)]);
      for (const r of villa.building!.rooms.filter((x) => x.levelId === plan.level && x.name !== 'Stair')) expect(drawn, r.name).toContainEqual([r.name.toUpperCase(), r.areaM2.toFixed(1)]);
      expect(d.symbols.map((x) => x.name).sort()).toEqual(plan.boards.map(([id]) => id).sort());
    }
  });

  it('every room reaches its target lux, with no spacing or power density warning', () => {
    expect(LIGHTING.map((x) => x.room.id)).toEqual(villa.building!.rooms.map((r) => r.id));
    for (const { room, targetLux, result } of LIGHTING) {
      expect(result.achievedLux, room.name).toBeGreaterThanOrEqual(targetLux);
      expect(result.warnings.filter((w) => !w.startsWith('UF estimated')), room.name).toEqual([]);
    }
  });

  it('the lights on the plans are the lighting points of the load schedule; only the 9 outdoor lights are not placed', () => {
    const placed = (id: string) => villa.lvPoints!.filter((d) => d.feederId === id).length;
    const extra = villa.feeders.filter((f) => f.loadType === 'lighting').map((f) => [f.id, (f.points!.ltg ?? 0) - placed(f.id)]).filter(([, n]) => n);
    expect(extra).toEqual([['DB-GF-B2', 6], ['DB-FF-B1', 3]]);
    expect(luminaireSchedule(villa).reduce((n, t) => n + t.count, 0)).toBe(villa.lvPoints!.length);
  });
});

describe('sample 2: 3-bedroom villa load assessment', () => {
  const a = assessment.loadAssessment!, r = assess(a);

  it('adds up by category (kW, by hand) at a diversity of 0.8', () => {
    expect(a.gfaM2).toBe(260);
    expect(a.groups!.map((g) => [g.name, +groupTotals(g).connectedKw.toFixed(2)])).toEqual([
      ['Lighting', 2.68], ['Small power', 9.28], ['Water heaters', 12], ['HVAC (ducted split AC)', 12.28], ['Kitchen equipment', 9], ['EV charger', 7]
    ]);
    expect(r.connectedKw).toBeCloseTo(52.24, 2);
    // One 3 kW heater per bathroom, on its own line.
    expect(a.groups!.find((g) => g.id === 'wh')!.types[0].rows.map((x) => x.kw)).toEqual([3, 3, 3, 3]);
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
