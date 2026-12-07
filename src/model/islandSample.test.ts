import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import { minFaultKa, minImpedanceToBoard } from '../calc/minFault';
import { islandSample, islandCableRows } from './islandSample';
import { sampleFileText } from './startSamples';
import { parseProject } from '../headless/project';
import { checkReferences } from './integrity';
import { projectInputIssues } from './projectValidate';
import { setCables } from '../calc/cableTable';
import { feederFamily, type CableFamily } from '../calc/cableFamily';
import { cableImpedance, designCurrentA, evaluateFeeder, faultCurrentKA, generatorMinSource, gridImpedance, gridImpedanceMin, impedanceToBoard, supplySourceLevel, transformerZ } from '../calc/electrical';
import { C_MIN, cpcOf, evaluateEarthing, instantaneousTripA } from '../calc/earthing';
import { panelSummary } from '../calc/panelDemand';
import { peakFactor, puFaultAt } from '../calc/perUnit';
import { faultPointResults } from '../calc/faultPoints';
import { phaseNeutralFault } from '../calc/phaseNeutral';
import { incomerBreakerCheck } from '../calc/incomerBreaker';
import { busVoltagesKv, solveSketch, type ScSketch } from '../calc/scSketch';
import type { Board, Feeder, Project } from '../types';

const DIR = path.resolve(process.cwd(), 'docs/samples/island-lv-network');
const WRITE = process.env.WRITE_ISLAND_SAMPLE === '1';
const FILES = { A: 'Island LV network - scenario A.lvds', B: 'Island LV network - scenario B.lvds' } as const;
const pA = islandSample('A');
const pB = islandSample('B');
interface Fault { Rmax: number; Xmax: number; Ik_max_kA: number; kappa: number; ip_kA: number; Rmin: number; Xmin: number; Ik_min_kA: number }
interface Expected {
  elements: Record<'T1' | 'W0' | 'TU1' | 'C1', { R20: number; X: number }> & Record<'G1', { Rmax: number; Xmax: number }>;
  cables: Record<string, { R20: number; X: number }>;
  faults: Record<string, Fault>;
  phaseNeutral: Record<string, { Ik1_max_kA: number; Ik1_min_kA: number }>;
  devices: { duty_Ik_kA: number; duty_ip_kA: number; breaking: string; making: string; Ik_min_protected_kA: number; sensitivity_ratio: number; sensitivity: string }[];
  adiabatic: { S_min_mm2: number; k2S2_A2s: number; result: string }[];
  loads: { Ib_A: number; result: string; P_kW?: number }[];
}
const exp = JSON.parse(fs.readFileSync(path.join(DIR, 'sample_project.json'), 'utf-8')) as {
  inputs: { devices: { id: string; pickup_A: number }[] };
  expectedResults: Record<'A' | 'B', Expected>;
};
const EA = exp.expectedResults.A, EB = exp.expectedResults.B;

// ---- Comparison table -----------------------------------------------------------------------------------------------

type Verdict = 'OK' | 'differs' | 'not supported' | 'not comparable';
interface Row { item: string; expected: number | string; app: number | string | null; dec: number; nc?: boolean; note?: string }
const TOL_PCT = 0.5;
const fmt = (v: number | string | null, dec: number): string => (v === null ? '–' : typeof v === 'number' ? v.toFixed(dec) : v);
function judge(r: Row): { diff: string; result: Verdict } {
  if (r.app === null) return { diff: '–', result: 'not supported' };
  const num = typeof r.app === 'number' && typeof r.expected === 'number';
  const diff = num ? ((r.app as number) - (r.expected as number)) / (r.expected as number) * 100 : NaN;
  const diffText = Number.isFinite(diff) ? (Math.abs(diff) < 0.05 ? '0.0' : diff.toFixed(1)) : '–';
  if (r.nc) return { diff: diffText, result: 'not comparable' };
  if (num) return { diff: diffText, result: Math.abs(diff) <= TOL_PCT ? 'OK' : 'differs' };
  return { diff: '–', result: r.app === r.expected ? 'OK' : 'differs' };
}
function table(title: string, intro: string, rows: Row[], withNote = false): string {
  const head = withNote ? '| Item | Expected | App | Diff % | Result | Note |\n|---|---:|---:|---:|---|---|' : '| Item | Expected | App | Diff % | Result |\n|---|---:|---:|---:|---|';
  const body = rows.map((r) => { const j = judge(r); return `| ${r.item} | ${fmt(r.expected, r.dec)} | ${fmt(r.app, r.dec)} | ${j.diff} | ${j.result} |${withNote ? ` ${r.note ?? ''} |` : ''}`; });
  return `### ${title}\n\n${intro ? `${intro}\n\n` : ''}${head}\n${body.join('\n')}\n`;
}
const mohm = (v: number): number => v * 1000;
const status = (s: string): string => (s === 'ok' ? 'OK' : s === 'bad' ? 'FAIL' : 'WARN');
const feeder = (p: Project, id: string): Feeder => p.feeders.find((f) => f.id === id)!;
const boardById = (p: Project, id: string): Board => p.boards.find((b) => b.id === id)!;
const kA = (p: Project, id: string): number => faultCurrentKA(impedanceToBoard(p, id), p.voltageV);

const POINTS: { fp: string; board: string }[] = [
  { fp: 'F1', board: 'LVB-01' }, { fp: 'F2', board: 'DB-01' }, { fp: 'F3', board: 'MP-01' },
  { fp: 'F4A', board: 'SDB-A' }, { fp: 'F4B', board: 'SDB-B' }, { fp: 'F4C', board: 'SDB-C' }, { fp: 'F4D', board: 'SDB-D' }
];
const CABLES = ['C2', 'C3', 'C4A', 'C4B', 'C4C', 'C4D', 'C5'] as const;
const DEVICES: { q: string; cable?: string; board: string }[] = [
  { q: 'Q1', board: 'LVB-01' }, { q: 'Q2', cable: 'C2', board: 'LVB-01' }, { q: 'Q3', cable: 'C3', board: 'DB-01' },
  { q: 'Q4A', cable: 'C4A', board: 'MP-01' }, { q: 'Q4B', cable: 'C4B', board: 'MP-01' }, { q: 'Q4C', cable: 'C4C', board: 'MP-01' }, { q: 'Q4D', cable: 'C4D', board: 'MP-01' },
  { q: 'Q5', cable: 'C5', board: 'SDB-A' }
];

/** A first board fed by a generator set alone (the hand calculation's F0), in memory only: not connected to the island network. */
function generatorBoardProject(): { p: Project; b: Board } {
  const b: Board = { id: 'GEN-1', name: 'GEN-1', kind: 'MDB', supply: { fedFrom: 'Generator set', kind: 'generator', ratedKva: 3000, xdPct: 15, raPct: 1, xdTransientPct: 25, sustainedMultiple: 3 } };
  return { p: { ...islandSample('A'), boards: [b], feeders: [], faultPoints: undefined, gridSources: undefined }, b };
}

// ---- Short circuit sketch ---------------------------------------------------------------------------------------------

const TREFOIL: CableFamily = { conductor: 'cu', insulation: 'xlpe', form: 'trefoil' };
const FLAT: CableFamily = { conductor: 'cu', insulation: 'xlpe', form: 'flat' };
const DEFAULT: CableFamily = { conductor: 'cu', insulation: 'xlpe', form: 'multi' };
/** The network of the hand calculation as a sketch. W0 (busduct) is left out: the sketch has no busduct. */
function islandSketch(scenario: 'A' | 'B'): ScSketch {
  const bus = (id: string) => ({ id, name: id });
  const gen = (id: string, busId: string) => ({ id, name: id, busId, kva: 3000, xdSubPct: 15, xdTransPct: 25, sustainedMultiple: 3, raPct: 1, kv: 0.4 });
  const tu = (id: string, from: string) => ({ id, name: id, fromBusId: from, toBusId: 'HV11', kva: 3150, primaryKv: 0.4, secondaryKv: 11, zPct: 6, pkKw: 28 }); // TU1: Z 6 %, Pk 75 °C 28 kW on 3150 kVA
  const cab = (id: string, from: string, to: string, csaMm2: number, lengthM: number, family: CableFamily) => ({ id, fromBusId: from, toBusId: to, csaMm2, family, lengthM });
  const boards = ['LVB-01', 'DB-01', 'MP-01', 'SDB-A', 'SDB-B', 'SDB-C', 'SDB-D'];
  const B = scenario === 'B';
  return {
    id: 'island', name: 'Island LV network',
    buses: [bus('GEN'), ...(B ? [bus('GEN2')] : []), bus('HV11'), bus('T1HV'), ...boards.map(bus)],
    sources: [],
    generators: [gen('G1', 'GEN'), ...(B ? [gen('G2', 'GEN2')] : [])],
    transformers: [tu('TU1', 'GEN'), ...(B ? [tu('TU2', 'GEN2')] : []), { id: 'T1', name: 'T1', fromBusId: 'T1HV', toBusId: 'LVB-01', kva: 1000, primaryKv: 11, secondaryKv: 0.4, zPct: 6, pkKw: 11 }],
    cables: [
      cab('C1', 'HV11', 'T1HV', 240, 6, FLAT),
      ...['C2', 'C3', 'C4A', 'C4B', 'C4C', 'C4D'].map((id) => { const f = feeder(pA, id); return cab(id, f.boardId, f.feedsBoardId!, f.cableCsaMm2, f.lengthM, id === 'C2' ? TREFOIL : DEFAULT); })
    ],
    motors: [],
    faultPoints: [{ id: 'F0', name: 'F0', busId: 'GEN' }, { id: 'F0A', name: 'F0A', busId: 'HV11' }, ...[['F1', 'LVB-01'], ['F2', 'DB-01'], ['F3', 'MP-01'], ['F4A', 'SDB-A'], ['F4B', 'SDB-B'], ['F4C', 'SDB-C'], ['F4D', 'SDB-D']].map(([id, busId]) => ({ id, name: id, busId }))]
  };
}

function sectionH(): string {
  const sA = solveSketch(islandSketch('A')), sB = solveSketch(islandSketch('B'));
  const at = (s: typeof sA, id: string) => s.faultPoints.find((r) => r.id === id)!;
  const rows: Row[] = [];
  const pts: [string, Fault, Fault, number][] = [['F0', EA.faults.F0, EB.faults.F0, 1], ['F0A', EA.faults.F0A, EB.faults.F0A, 0.4 / 11], ...POINTS.map(({ fp }) => [fp, EA.faults[fp], EB.faults[fp], 1] as [string, Fault, Fault, number])];
  for (const [id, e, eB, k] of pts) {
    const a = at(sA, id), b = at(sB, id), unit = id === 'F0A' ? ' (11 kV)' : '';
    rows.push(
      { item: `${id} Ik'' max${unit}, scenario A`, expected: e.Ik_max_kA * k, app: a.ikMaxKa, dec: 3 }, { item: `${id} kappa`, expected: e.kappa, app: peakFactor(a.rPu, a.xPu), dec: 3 },
      { item: `${id} ip${unit}`, expected: e.ip_kA * k, app: a.ipKa, dec: 3 }, { item: `${id} Ik min${unit}`, expected: e.Ik_min_kA * k, app: a.ikMinKa, dec: 3 },
      { item: `${id} Ik'' max${unit}, scenario B`, expected: eB.Ik_max_kA * k, app: b.ikMaxKa, dec: 3 }
    );
  }
  const f1 = at(sA, 'F1'), mo = (pu: number) => pu * (0.4 * 0.4 / sA.baseMva) * 1000;
  rows.push({ item: 'F1 sum R max (mOhm at 400 V)', expected: EA.faults.F1.Rmax, app: mo(f1.rPu), dec: 3 }, { item: 'F1 sum X max (mOhm at 400 V)', expected: EA.faults.F1.Xmax, app: mo(f1.xPu), dec: 3 });
  const intro = 'The same network entered in the short circuit sketch (no screen yet): buses GEN, HV11, T1HV and the seven boards; generator G1 (3000 kVA, X\u2033d 15 %, X\u2032d 25 %, sustained 3 x rated, ra 1 %, 0.4 kV), TU1 (3150 kVA, 6 %, X/R from 6 % and 28 kW), C1, T1 and the cables C2 to C4D with the rows of the sample; scenario B adds G2 with its own TU2. The sketch has no busduct, so W0 is left out. The sketch takes the bus voltages from its sources and generators: G1 (and G2) carry their own 0.4 kV, which gives every bus its voltage, so no grid source is added. The maximum case applies the IEC 60909-0 correction KG to the generators (c 1.05 \u00f7 (1 + 0.15 x 0.6) = 0.963). '
    + 'F0A is compared in actual 11 kV current (expected x 0.4 / 11); the solver uses c 1.1 (maximum) and 1.0 (minimum) at MV where the hand calculation uses 1.05 and 0.95. No F5: the sketch is three-phase only. Ik min is the generator sustained current (3 x rated) with c min.';
  return table('h. The same network in the short circuit sketch solver (`solveSketch`, no screen yet)', intro, rows);
}

function comparison(): string {
  const f = (p: Project, id: string) => feeder(p, id);
  const out: string[] = [];
  out.push('<!-- Generated by src/model/islandSample.test.ts (WRITE_ISLAND_SAMPLE=1). Do not edit. -->');
  out.push('# Island LV network: hand calculation against the app\n');
  out.push('Expected = `sample_project.json` (`expectedResults`). App = the app\'s own calculation functions run on `Island LV network - scenario A.lvds` (B where stated), with the cable rows of the sample (`islandCableRows`). Diff % = (app - expected) / expected x 100; `OK` when it is within 0.5 %. `not supported`: the app has no such result. `not comparable`: the app figure is the nearest one, but of a different quantity. Impedances in mOhm referred to 400 V, currents in kA.\n');

  // a. Elements
  const gridZ = gridImpedance(pA.gridSources![0], 400)!;
  const t1 = transformerZ(1000, 6, 400, undefined, 11, 'max');
  const gen = generatorBoardProject();
  const genZ = supplySourceLevel(gen.p, gen.b).z;
  const aRows: Row[] = [
    { item: 'T1 R (R20, max case)', expected: EA.elements.T1.R20, app: mohm(t1.r), dec: 3 },
    { item: 'T1 X', expected: EA.elements.T1.X, app: mohm(t1.x), dec: 3 },
    { item: 'Source at F0A, R (grid source = G1 + W0 + TU1 equivalent)', expected: EA.faults.F0A.Rmax, app: mohm(gridZ.r), dec: 3 },
    { item: 'Source at F0A, X', expected: EA.faults.F0A.Xmax, app: mohm(gridZ.x), dec: 3 },
    { item: 'G1 R max (stand-alone generator board)', expected: EA.elements.G1.Rmax, app: mohm(genZ.r), dec: 3 },
    { item: 'G1 X max (stand-alone generator board)', expected: EA.elements.G1.Xmax, app: mohm(genZ.x), dec: 3 }
  ];
  for (const id of CABLES) {
    const fe = f(pA, id), z = cableImpedance(fe.cableCsaMm2, fe.lengthM, 1, feederFamily(pA, fe));
    aRows.push({ item: `${id} R20`, expected: EA.cables[id].R20, app: mohm(z.r), dec: 3 }, { item: `${id} X`, expected: EA.cables[id].X, app: mohm(z.x), dec: 3 });
  }
  for (const [id, key] of [['W0', 'W0'], ['TU1', 'TU1'], ['C1', 'C1']] as const) {
    const dec = id === 'C1' ? 5 : 3;
    aRows.push({ item: `${id} R20 (no such element)`, expected: EA.elements[key].R20, app: null, dec }, { item: `${id} X`, expected: EA.elements[key].X, app: null, dec });
  }
  out.push(table('a. Element impedances (mOhm)', '', aRows));

  // b. 7.1 faults
  const bRows: Row[] = [];
  const addPoint = (label: string, e: Fault, eB: Fault, zA: { r: number; x: number }, ikA: number, kappa: number, ipKa: number, ikB: number | null, zMin: { r: number; x: number } | null) => {
    bRows.push(
      { item: `${label} sum R max`, expected: e.Rmax, app: mohm(zA.r), dec: 3 }, { item: `${label} sum X max`, expected: e.Xmax, app: mohm(zA.x), dec: 3 },
      { item: `${label} Ik'' max, scenario A`, expected: e.Ik_max_kA, app: ikA, dec: 3 }, { item: `${label} kappa`, expected: e.kappa, app: kappa, dec: 3 }, { item: `${label} ip`, expected: e.ip_kA, app: ipKa, dec: 3 },
      { item: `${label} sum R min`, expected: e.Rmin, app: zMin && mohm(zMin.r), dec: 3 }, { item: `${label} sum X min`, expected: e.Xmin, app: zMin && mohm(zMin.x), dec: 3 },
      { item: `${label} Ik min`, expected: e.Ik_min_kA, app: zMin && minFaultKa(zMin, 400), dec: 3 },
      { item: `${label} Ik'' max, scenario B`, expected: eB.Ik_max_kA, app: ikB, dec: 3 }
    );
  };
  for (const { fp, board } of POINTS) {
    const z = impedanceToBoard(pA, board), pu = puFaultAt(pA, boardById(pA, board));
    expect(pu.ikKa).toBeCloseTo(faultCurrentKA(z, 400), 9);
    const zMin = minImpedanceToBoard(pA, board);
    expect(zMin.missing).toBeUndefined();
    addPoint(fp, EA.faults[fp], EB.faults[fp], z, faultCurrentKA(z, 400), pu.kappa, pu.ipKa, kA(pB, board), zMin.z);
  }
  {
    // F0: a generator set alone on its own board, not connected to the network above.
    const level = supplySourceLevel(gen.p, gen.b), kappa = peakFactor(level.z.r, level.z.x);
    const min = generatorMinSource(gen.p, gen.b)!;
    const e = EA.faults.F0;
    bRows.push(
      { item: 'F0 (stand-alone generator board, not connected) sum R max', expected: e.Rmax, app: mohm(level.z.r), dec: 3 }, { item: 'F0 sum X max', expected: e.Xmax, app: mohm(level.z.x), dec: 3 },
      { item: "F0 Ik'' max", expected: e.Ik_max_kA, app: level.ka, dec: 3 }, { item: 'F0 kappa', expected: e.kappa, app: kappa, dec: 3 }, { item: 'F0 ip', expected: e.ip_kA, app: kappa * Math.SQRT2 * level.ka, dec: 3 },
      { item: 'F0 sum R min (sustained 3 x rated, c min)', expected: e.Rmin, app: mohm(min.z.r), dec: 3 }, { item: 'F0 sum X min', expected: e.Xmin, app: mohm(min.z.x), dec: 3 },
      { item: 'F0 Ik min', expected: e.Ik_min_kA, app: faultCurrentKA(min.z, 400, C_MIN), dec: 3 }
    );
    // F0A: the grid source alone (the input equivalent of G1 + W0 + TU1) at c 1.05.
    const eA = EA.faults.F0A, eAB = EB.faults.F0A, gB = gridImpedance(pB.gridSources![0], 400)!;
    const k0 = peakFactor(gridZ.r, gridZ.x), ik0 = faultCurrentKA(gridZ, 400);
    bRows.push(
      { item: 'F0A (grid source, input equivalent) sum R max', expected: eA.Rmax, app: mohm(gridZ.r), dec: 3 }, { item: 'F0A sum X max', expected: eA.Xmax, app: mohm(gridZ.x), dec: 3 },
      { item: "F0A Ik'' max (c 1.05)", expected: eA.Ik_max_kA, app: ik0, dec: 3 }, { item: 'F0A kappa', expected: eA.kappa, app: k0, dec: 3 }, { item: 'F0A ip', expected: eA.ip_kA, app: k0 * Math.SQRT2 * ik0, dec: 3 },
      { item: 'F0A Ik min (c 0.95)', expected: eA.Ik_min_kA, app: minFaultKa(gridImpedanceMin(pA.gridSources![0], 400)!, 400), dec: 3 },
      { item: "F0A Ik'' max B", expected: eAB.Ik_max_kA, app: faultCurrentKA(gB, 400), dec: 3 }
    );
  }
  out.push(table('b. 7.1 Three-phase faults', 'F1 to F4D: scenario A on the busbar of each board (`impedanceToBoard`, `faultCurrentKA`, `puFaultAt`); the last row of each point is scenario B. F0 is a separate in-memory generator board, not part of the saved project. Minimum (`minImpedanceToBoard`, `minFaultKa`): c min, cables at 80 °C, the grid source on its minimum level (0.382 kA at 11 kV, the hand calculation\'s F0A minimum, at c min 1.0 as IEC 60909-0 gives for MV).', bRows));

  // c. 7.2 phase-neutral
  const cRows: Row[] = [];
  for (const id of ['F4A', 'F4B', 'F4C', 'F4D', 'F5'] as const) {
    const at = (p: Project) => (id === 'F5' ? phaseNeutralFault(p, 'SDB-A', f(p, 'C5')) : phaseNeutralFault(p, POINTS.find((x) => x.fp === id)!.board))!;
    const a = at(pA), b = at(pB);
    cRows.push({ item: `${id} Ik1 max (phase-neutral)`, expected: EA.phaseNeutral[id].Ik1_max_kA, app: a.maxKa, dec: 3 }, { item: `${id} Ik1 min`, expected: EA.phaseNeutral[id].Ik1_min_kA, app: a.minKa ?? null, dec: 3 },
      { item: `${id} Ik1 max, scenario B`, expected: EB.phaseNeutral[id].Ik1_max_kA, app: b.maxKa, dec: 3 });
  }
  cRows.push({ item: 'F5 Ik1 max: nearest app figure, C5 end fault (2-core, no upstream neutral)', expected: EA.phaseNeutral.F5.Ik1_max_kA, app: evaluateFeeder(pA, f(pA, 'C5')).endFaultKA, dec: 3, nc: true });
  out.push(table('c. 7.2 Phase-neutral faults', 'App = `phaseNeutralFault`: the three-phase source impedance at the board (maximum: `impedanceToBoard`, c max 1.05, R20; minimum: `minImpedanceToBoard`, c min 0.95, R x 1.24) plus the neutral of each cable from LVB-01, and for F5 the phase and neutral of C5.', cRows));
  const loopRows: Row[] = [];
  const loopFeeders: [string, string][] = [['C4A', 'F4A'], ['C4B', 'F4B'], ['C4C', 'F4C'], ['C4D', 'F4D'], ['C5', 'F5']];
  for (const [id, fp] of loopFeeders) {
    const e = evaluateEarthing(pA, f(pA, id));
    loopRows.push({ item: `${fp} earth fault loop, minimum (${id}), phase-CPC`, expected: EA.phaseNeutral[fp as 'F4A'].Ik1_min_kA, app: e.faultA / 1000, dec: 3, nc: true, note: `CPC ${cpcOf(f(pA, id))} mm2, Ze ${e.zeOhm.toFixed(4)} Ohm, Zs ${e.zsOhm.toFixed(4)} Ohm` });
  }
  out.push(table('c2. Nearest app figure: earth fault loop (phase-CPC, minimum)', 'Expected = the hand calculation\'s minimum phase-neutral current. App = `evaluateEarthing`: c min 0.95, U0 / Zs, loop of phase and protective conductor at operating temperature.', loopRows, true));

  // d. 7.3 devices
  const dRows: Row[] = [];
  for (const [i, d] of DEVICES.entries()) {
    const e = EA.devices[i], eB = EB.devices[i];
    const fe = d.cable ? f(pA, d.cable) : undefined, feB = d.cable ? f(pB, d.cable) : undefined;
    const earth = fe ? evaluateEarthing(pA, fe) : undefined;
    const pickup = exp.inputs.devices.find((x) => x.id === d.q)!.pickup_A;
    if (!fe) {
      // Q1: the incomer breaker data on LVB-01 (incomerBreakerCheck).
      const c = incomerBreakerCheck(pA, boardById(pA, d.board))!, cB = incomerBreakerCheck(pB, boardById(pB, d.board))!;
      dRows.push(
        { item: `${d.q} duty Ik'' (kA)`, expected: e.duty_Ik_kA, app: c.faultKa, dec: 3 },
        { item: `${d.q} duty ip (kA)`, expected: e.duty_ip_kA, app: c.ipKa, dec: 3 },
        { item: `${d.q} breaking (incomer Icu 50 kA)`, expected: e.breaking, app: status(c.icu!.status), dec: 0 },
        { item: `${d.q} breaking, scenario B`, expected: eB.breaking, app: status(cB.icu!.status), dec: 0 },
        { item: `${d.q} making (Icm >= ip, incomer Icm 105 kA)`, expected: e.making, app: status(c.icm!.status), dec: 0 },
        { item: `${d.q} pick-up (A): Isd 3 x Ir, Ii off`, expected: pickup, app: c.pickup!.a, dec: 1 },
        { item: `${d.q} minimum fault protected (kA): busbar Ik min`, expected: e.Ik_min_protected_kA, app: c.pickup!.minKa!, dec: 3 },
        { item: `${d.q} sensitivity ratio: Ik min / pick-up`, expected: e.sensitivity_ratio, app: c.pickup!.ratio!, dec: 2 },
        { item: `${d.q} sensitivity (Ik min >= 1.2 x pick-up)`, expected: e.sensitivity, app: status(c.pickup!.status), dec: 0 }
      );
      continue;
    }
    dRows.push(
      { item: `${d.q} duty Ik'' (kA)`, expected: e.duty_Ik_kA, app: fe ? evaluateFeeder(pA, fe).breakerFaultKA : kA(pA, d.board), dec: 3 },
      { item: `${d.q} duty ip (kA)`, expected: e.duty_ip_kA, app: puFaultAt(pA, boardById(pA, d.board)).ipKa, dec: 3 },
      { item: `${d.q} breaking`, expected: e.breaking, app: fe ? status(evaluateFeeder(pA, fe).icuStatus) : null, dec: 0 },
      { item: `${d.q} breaking, scenario B`, expected: eB.breaking, app: feB ? status(evaluateFeeder(pB, feB).icuStatus) : null, dec: 0 },
      { item: `${d.q} making (Icm >= ip)`, expected: e.making, app: fe ? (fe.breakerIcmKa ? status(evaluateFeeder(pA, fe).making!.status) : 'n/a') : null, dec: 0 },
      { item: `${d.q} pick-up (A): app = instantaneousTripA`, expected: pickup, app: fe ? instantaneousTripA(fe) : null, dec: 1 },
      { item: `${d.q} trip current used by the app's check (A): 5 x IΔn when the circuit has an RCD`, expected: pickup, app: earth ? earth.tripA : null, dec: 2, nc: true },
      { item: `${d.q} minimum fault protected (kA): app = phase-CPC at the far end of the cable`, expected: e.Ik_min_protected_kA, app: earth ? earth.faultA / 1000 : null, dec: 3, nc: true },
      { item: `${d.q} sensitivity ratio: app = If / trip current used`, expected: e.sensitivity_ratio, app: earth ? earth.faultA / earth.tripA : null, dec: 2, nc: true },
      { item: `${d.q} sensitivity (app trip check, If >= 1.2 x Ia)`, expected: e.sensitivity, app: earth ? status(earth.disconnection) : null, dec: 0 }
    );
  }
  out.push(table('d. 7.3 Devices Q1 to Q5', 'Q1 is the T1 incomer: the incomer breaker data on LVB-01 (ACB, Icu 50 kA, Icm 105 kA, Isd 3 x Ir, tsd 0.3 s, Ii off), checked by `incomerBreakerCheck`. Duty at the board where the device is installed.', dRows));

  // e. 7.4 adiabatic
  const eRows: Row[] = [];
  for (const [i, id] of CABLES.entries()) {
    const e = EA.adiabatic[i];
    const a = evaluateEarthing(pA, f(pA, id)).phaseAdiabatic!;
    eRows.push({ item: `${id} S min, phase conductor (mm2), I'k at origin x sqrt(0.01) / 143`, expected: e.S_min_mm2, app: a.minMm2!, dec: 2 }, { item: `${id} k2S2 against let-through I2t`, expected: e.k2S2_A2s, app: a.k2s2, dec: 0 },
      { item: `${id} phase conductor result`, expected: e.result, app: a.status === 'ok' ? (a.by === 'i2t' ? 'OK (let-through I²t)' : 'OK') : status(a.status), dec: 0 });
  }
  for (const [i, id] of CABLES.entries()) {
    const fe = f(pA, id), e = EA.adiabatic[i], earth = evaluateEarthing(pA, fe);
    const t = earth.faultA >= earth.tripA ? fe.breakerClearingS ?? 0.1 : earth.requiredS;
    eRows.push({ item: `${id} nearest app figure: CPC S required (mm2), t ${t} s, CPC ${earth.cpcMm2} mm2, ${status(earth.adiabatic)}`, expected: e.S_min_mm2, app: earth.adiabaticWholeMm2, dec: 2, nc: true });
  }
  out.push(table('e. 7.4 Cable adiabatic check', 'Phase conductor: `phaseAdiabaticOf` (in `evaluateEarthing`), Ik\u2033 max at the cable origin (`breakerFaultKA`) with the device clearing time typed on each breaker (0.01 s), then k2S2 against the let-through I2t typed on Q5 (25000 A2s). The protective conductor is checked as before against the minimum earth fault current, now at the typed clearing time when the device trips instantaneously.', eRows));

  // f. 7.5 loads
  const fRows: Row[] = [];
  const loads: [string, string, string][] = [['SDB-A', 'C4A', 'Q4A'], ['SDB-B', 'C4B', 'Q4B'], ['SDB-C', 'C4C', 'Q4C'], ['SDB-D', 'C4D', 'Q4D']];
  for (const [i, [bd, id]] of loads.entries()) {
    const ib = designCurrentA(f(pA, id), pA), e = EA.loads[i];
    fRows.push({ item: `${bd} Ib (${id})`, expected: e.Ib_A, app: ib, dec: 2 }, { item: `${bd} Ib <= In`, expected: e.result, app: ib <= f(pA, id).breakerRatingA ? 'OK' : 'FAIL', dec: 0 });
  }
  {
    const ib = designCurrentA(f(pA, 'C5'), pA), e = EA.loads[4];
    fRows.push({ item: 'OUT-A1 Ib (C5)', expected: e.Ib_A, app: ib, dec: 2 }, { item: 'OUT-A1 Ib <= In', expected: e.result, app: ib <= f(pA, 'C5').breakerRatingA ? 'OK' : 'FAIL', dec: 0 });
    const m = EA.loads[5], ibM = designCurrentA(f(pA, 'C3'), pA);
    fRows.push({ item: 'MP-01 P (kW): MDL = TCL x DF 0.9 (`panelSummary`)', expected: m.P_kW!, app: panelSummary(pA, boardById(pA, 'MP-01')).mdlKw, dec: 2 },
      { item: 'DB-01 P (kW): MDL of the board above MP-01 (its own DF 1; the 0.9 of MP-01 is not carried up)', expected: m.P_kW!, app: panelSummary(pA, boardById(pA, 'DB-01')).mdlKw, dec: 2 },
      { item: 'MP-01 Ib (C3, against Q3): `designCurrentA` with the project option panel diversity in the incomer current (the sum of the loads x the DF 0.9 of MP-01, on the most loaded phase)', expected: m.Ib_A, app: ibM, dec: 2 }, { item: 'MP-01 Ib <= In', expected: m.result, app: ibM <= f(pA, 'C3').breakerRatingA ? 'OK' : 'FAIL', dec: 0 });
  }
  out.push(table('f. 7.5 Loads', 'Design current of the incomer of each board (`designCurrentA`: the most loaded phase). SDB-A reads higher than the balanced figure because OUT-A1 (3.2 kW) is on phase R while the other circuits are balanced: R carries about 11.6 kW against 9.5 kW balanced. The diversity of MP-01 (0.9) is the board\'s demand factor (`mdDemandFactor`): it sets its maximum demand (MDL = TCL x DF) on the SLD and the MD forms, and, with the project option on (set in this sample, as the hand calculation does), the sizing current of C3. The MDL of the board above (DB-01, its own DF 1) is not changed by the option.', fRows));

  // g. Fault points
  const gRows: Row[] = [];
  const marks = faultPointResults(pA);
  for (const r of marks) {
    const id = r.point.id;
    if (id === 'F5') {
      gRows.push({ item: 'F5 Ik (line-to-neutral at the far end of C5; nearest to the phase-neutral figure)', expected: EA.phaseNeutral.F5.Ik1_max_kA, app: r.ikKa, dec: 3, nc: true },
        { item: 'F5 earth fault current (minimum)', expected: EA.phaseNeutral.F5.Ik1_min_kA, app: r.earthKa ?? null, dec: 3, nc: true });
      continue;
    }
    const e = EA.faults[id];
    gRows.push({ item: `${id} Ik'' (${r.place})`, expected: e.Ik_max_kA, app: r.ikKa, dec: 3 }, { item: `${id} kappa`, expected: e.kappa, app: r.kappa, dec: 3 }, { item: `${id} ip`, expected: e.ip_kA, app: r.ipKa, dec: 3 });
    if (id.startsWith('F4')) gRows.push({ item: `${id} earth fault current (minimum, phase-CPC) against Ik1 min`, expected: EA.phaseNeutral[id as 'F4A'].Ik1_min_kA, app: r.earthKa ?? null, dec: 3, nc: true });
  }
  out.push(table('g. Fault points of the project (`faultPointResults`)', 'The per-unit table of the short circuit report, as printed for the marks F1 to F5 on the SLD.', gRows));
  out.push(sectionH());
  return out.join('\n');
}

// ---- Tests ------------------------------------------------------------------------------------------------------------

describe('island LV network sample', () => {
  beforeAll(() => setCables(islandCableRows()));
  afterAll(() => setCables(null));

  it(WRITE ? 'writes the sample files and the comparison' : 'the committed files are what the builder makes', () => {
    const want: [string, string][] = [[FILES.A, sampleFileText(pA)], [FILES.B, sampleFileText(pB)], ['comparison.md', comparison()]];
    if (WRITE) {
      fs.mkdirSync(DIR, { recursive: true });
      for (const [file, text] of want) fs.writeFileSync(path.join(DIR, file), text);
      return;
    }
    for (const [file, text] of want) {
      const onDisk = fs.existsSync(path.join(DIR, file)) ? fs.readFileSync(path.join(DIR, file), 'utf-8') : undefined;
      expect(onDisk === text, `${file} is not what src/model/islandSample.ts and this test make. Run: WRITE_ISLAND_SAMPLE=1 npx vitest run src/model/islandSample.test.ts`).toBe(true);
    }
  });

  it('each file opens like the app opens it and comes back unchanged', () => {
    for (const [s, file] of [[pA, FILES.A], [pB, FILES.B]] as const) expect(parseProject(sampleFileText(s), file)).toEqual({ ...s, format: 'lvds.project' });
  });

  it('has no dangling reference and no input issue', () => {
    for (const s of [pA, pB]) {
      expect(checkReferences(s), s.name).toEqual([]);
      expect(projectInputIssues(s), s.name).toEqual([]);
    }
  });

  it('names no authority or supplier', () => {
    for (const s of [pA, pB]) expect(`${sampleFileText(s)}\n${s.name}`).not.toMatch(/DEWA|ADDC|SEWA|FEWA|Etihad/i);
  });

  it('builds the network of the hand calculation', () => {
    expect(pA.boards.map((b) => b.id)).toEqual(['LVB-01', 'DB-01', 'MP-01', 'SDB-A', 'SDB-B', 'SDB-C', 'SDB-D']);
    expect(pA.gridSources![0].faultKa).toBe(0.8144);
    expect(pB.gridSources![0].faultKa).toBe(1.6289);
    expect(pA.gridSources![0].faultKaMin).toBe(0.382);
    expect(pB.gridSources![0].faultKaMin).toBeUndefined();
    expect(pA.faultPoints!.map((p) => p.id)).toEqual(['F1', 'F2', 'F3', 'F4A', 'F4B', 'F4C', 'F4D', 'F5']);
    expect(feeder(pA, 'C2').cableType).toBe('XLPE 1C');
    expect(feeder(pA, 'C5')).toMatchObject({ phase: 'R', cores: 2, cableCsaMm2: 2.5, lengthM: 26, breakerRatingA: 20, breakerType: 'B', breakerIcuKa: 10, rcdMa: 30 });
  });

  it('the cable rows keep the reference table and have no size twice in a family', () => {
    const rows = islandCableRows(), keys = rows.map((r) => `${r.family ? `${r.family.conductor}-${r.family.insulation}-${r.family.form}` : 'default'}|${r.csaMm2}`);
    expect(new Set(keys).size).toBe(keys.length);
    expect(rows.filter((r) => !r.family).length).toBe(16);
  });

  it('uses the given cable rows: R20 and X of the hand calculation', () => {
    for (const id of CABLES) {
      const fe = feeder(pA, id), z = cableImpedance(fe.cableCsaMm2, fe.lengthM, 1, feederFamily(pA, fe));
      expect(mohm(z.r), id).toBeCloseTo(EA.cables[id].R20, 3);
      expect(mohm(z.x), id).toBeCloseTo(EA.cables[id].X, 3);
    }
  });

  it('the sketch gives no warning: the generators give their buses the voltage, and no grid source is added', () => {
    expect(islandSketch('A').sources).toEqual([]);
    expect(busVoltagesKv(islandSketch('A')).warnings).toEqual([]);
    expect(solveSketch(islandSketch('A')).warnings).toEqual([]);
    expect(solveSketch(islandSketch('B')).warnings).toEqual([]);
  });

  it('writes the comparison with the first line and the five columns', () => {
    const text = comparison();
    expect(text.split('\n')[0]).toBe('<!-- Generated by src/model/islandSample.test.ts (WRITE_ISLAND_SAMPLE=1). Do not edit. -->');
    expect(text).toContain('| Item | Expected | App | Diff % | Result |');
    expect(text).not.toMatch(/NaN|undefined/);
  });
});
