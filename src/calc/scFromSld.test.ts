import { afterAll, describe, expect, it } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import { buildAnnotations } from '../diagram/annotations';
import { sampleProject } from '../data/sampleProject';
import { parseProject } from '../headless/project';
import { anonymizeProject } from '../model/anonymize';
import { checkReferences } from '../model/integrity';
import { projectInputIssues } from '../model/projectValidate';
import { unsafeReason } from '../model/projectSafety';
import { SC_SAMPLE_FILE, scReferenceSample } from '../model/scReferenceSample';
import { canTurnIntoFull, voltageLevelsV } from '../model/shortCircuitMode';
import { sampleFileText } from '../model/startSamples';
import { applyDrop, canDrop } from '../model/sldEdit';
import { runCalculations } from './runs';
import { DEFAULT_LAYERS } from '../diagram/annotations';
import { evaluateProject } from './electrical';
import { allItems } from '../components/cad/cadContextMenu';
import { runSldMenu, type SldMenuCtx } from '../components/sld/sldMenuRun';
import { sldMenu } from '../model/sldMenu';
import { PALETTE } from '../model/sldEdit';
import { scStripItem } from '../model/shortCircuitMode';
import { faultPointResult, faultPointResults } from './faultPoints';
import { C_MAX } from './electrical';
import { getCable } from './cableTable';
import { puFaultAt } from './perUnit';
import { addInlineTx, boardVoltageV, removeInlineTx, scBoardFault, scNeedsSolver, scSketchOfProject, scStudyOf, setLevelVoltage } from './scFromSld';
import type { Project } from '../types';

const DIR = path.resolve(process.cwd(), 'docs/samples/short-circuit-study');
const WRITE = process.env.WRITE_SC_SAMPLE === '1';
const sample = scReferenceSample();
const ik = (id: string): number => faultPointResults(sample).find((r) => r.point.id === id)!.ikKa;

// ---- An independent hand calculation of the reference drawing (per unit, 100 MVA base; the solver is not used) ----------------------------
type Z = { r: number; x: number };
const add = (a: Z, b: Z): Z => ({ r: a.r + b.r, x: a.x + b.x });
const par = (a: Z, b: Z): Z => { const d = (z: Z) => z.r * z.r + z.x * z.x, ya = { g: a.r / d(a), b: -a.x / d(a) }, yb = { g: b.r / d(b), b: -b.x / d(b) }, g = ya.g + yb.g, s = ya.b + yb.b, m = g * g + s * s; return { r: g / m, x: -s / m }; };
const split = (z: number, xr: number): Z => ({ r: z / Math.sqrt(1 + xr * xr), x: (z * xr) / Math.sqrt(1 + xr * xr) });
const abs = (z: Z): number => Math.hypot(z.r, z.x);
const SB = 100, SQ3 = Math.sqrt(3);
const ibase = (kv: number): number => SB / (SQ3 * kv);
// Source 500 MVA, X/R 10, c 1.1: Zq = 1.1 x 100 / 500 = 0.22 -> 0.0219 + j0.2189
const zq = split((1.1 * SB) / 500, 10);
// TX-1 1000 kVA, 5 %, X/R 5: 5 % x 100 / 1 MVA = 5.0 -> 0.9806 + j4.9029
const zt1 = split(0.05 * SB / 1, 5);
// GEN-1 800 kVA, X"d 15 %, X/R 10: 15 % x 100 / 0.8 MVA = 18.75 -> 1.8657 + j18.6569, times KG = 1.05 / (1 + 0.15 x 0.6) = 0.96330 (IEC 60909-0 eq. 18)
const KG = C_MAX / (1 + 0.15 * 0.6);
const zg = ((z: Z): Z => ({ r: z.r * KG, x: z.x * KG }))(split(0.15 * SB / 0.8, 10));
// F2: (Zq + Zt1) in parallel with Zg
const zSupply = add(zq, zt1), zF2 = par(zSupply, zg);
// Cable 4C 240 mm2 Cu/XLPE, 50 m, from the app's cable table (R at 20 C, X per km); base Z at 0.415 kV = 0.415^2 / 100 = 1.72225 mOhm
const cab = getCable(240), zBase415 = (0.415 * 0.415) / SB;
const zCab: Z = { r: (cab.rOhmPerKm20C * 0.05) / zBase415, x: (cab.xOhmPerKm * 0.05) / zBase415 };
const zF3 = add(zF2, zCab);
// TX-2 250 kVA, 4 %, X/R 5: 4 % x 100 / 0.25 = 16.0 (a zero-length cable follows it)
const zt2 = split(0.04 * SB / 0.25, 5);
const zF4 = add(zF3, zt2);
const hand = {
  F1: (1.1 * ibase(11)) / abs(par(zq, add(zt1, zg))), // the MV network, and GEN-1 through TX-1 in parallel with it (500 / (sqrt3 x 11) = 26.24 kA without the set)
  F2: (C_MAX * ibase(0.415)) / abs(zF2),
  F3: (C_MAX * ibase(0.415)) / abs(zF3),
  F4: (C_MAX * ibase(0.69)) / abs(zF4)
};

describe('the reference drawing, F1 to F4 against a hand calculation', () => {
  it('uses the sketch solver (an in-line transformer, three voltage levels)', () => {
    expect(scNeedsSolver(sample)).toBe(true);
    expect(voltageLevelsV(sample).sort((a, b) => a - b)).toEqual([208, 415, 690]);
    expect(scStudyOf(sample).solution.warnings).toEqual([]);
  });
  it('F1 26.49 kA, F2 36.05 kA, F3 21.87 kA, F4 3.90 kA', () => {
    // Per unit on 100 MVA (Zbase 0.415 kV = 1.72225 mOhm, Ibase 0.415 kV = 139.12 kA, Ibase 0.69 kV = 83.67 kA).
    // F1: the network alone gives S / (sqrt3 x 11 kV) = 26.24 kA; GEN-1 feeds the MV bus through TX-1: Zt1 + Zg = 2.848 + j22.86 p.u. in parallel with Zq, Ik = 1.1 x 5.249 / |Z| = 26.49 kA.
    // F2: Zq + Zt1 = (0.0219 + j0.2189) + (0.9806 + j4.9029) = 1.0025 + j5.1218; in parallel with Zg = KG x (1.8657 + j18.6569) = 1.7972 + j17.9723
    //     gives 0.6948 + j3.9921 = 4.052 p.u.; Ik = 1.05 x 139.12 / 4.052 = 36.05 kA.
    // F3: the cable, 0.0754 + j0.07 ohm/km x 0.05 km = 2.189 + j2.032 p.u.; Z = 2.884 + j6.024 = 6.679 p.u.; Ik = 1.05 x 139.12 / 6.679 = 21.87 kA.
    // F4: TX-2 4 % on 250 kVA = 16.0 p.u. (X/R 5: 3.138 + j15.689); Z = 6.022 + j21.713 = 22.53 p.u.; Ik = 1.05 x 83.67 / 22.53 = 3.90 kA
    //     (the voltage ratio of the transformer is the nominal one, so per unit carries the fault across it unchanged).
    for (const id of ['F1', 'F2', 'F3', 'F4'] as const) expect(Math.abs(ik(id) / hand[id] - 1), id).toBeLessThan(0.001);
    expect(hand.F1).toBeCloseTo(26.49, 1);
    expect(hand.F2).toBeCloseTo(36.05, 1);
    expect([ik('F1'), ik('F2'), ik('F3'), ik('F4')].map((v) => +v.toFixed(2))).toEqual([+hand.F1.toFixed(2), +hand.F2.toFixed(2), +hand.F3.toFixed(2), +hand.F4.toFixed(2)]);
  });
  it('each mark reports its voltage level and no problem', () => {
    const r = faultPointResults(sample);
    expect(r.map((x) => x.kv)).toEqual([11, 0.415, 0.415, 0.69]);
    expect(r.every((x) => !x.problem)).toBe(true);
    expect(r.slice(1).every((x) => Number.isFinite(x.ipKa) && x.ipKa > x.ikKa)).toBe(true);
  });
  it('the board labels read the same solver (Ik″ and ip at MCC-1 equal F4)', () => {
    const a = buildAnnotations(sample, runCalculations(sample).results).boards;
    expect(a['MCC-1'].faultKA).toBeCloseTo(ik('F4'), 6);
    expect(a['MCC-1'].ipKA).toBeCloseTo(faultPointResults(sample)[3].ipKa, 6);
    expect(a['DB-IT'].faultKA).toBeGreaterThan(0);
    expect(scBoardFault(sample, 'SMDB-1')!.kv).toBe(0.415);
  });
  it('the sample file is what the builder makes, and opens as it was saved', () => {
    const file = path.join(DIR, SC_SAMPLE_FILE);
    if (WRITE) { fs.mkdirSync(DIR, { recursive: true }); fs.writeFileSync(file, sampleFileText(sample)); }
    expect(fs.existsSync(file) ? fs.readFileSync(file, 'utf-8') : undefined, `${SC_SAMPLE_FILE} is not what src/model/scReferenceSample.ts builds. Run: WRITE_SC_SAMPLE=1 npx vitest run src/calc/scFromSld.test.ts`).toBe(sampleFileText(sample));
    expect(parseProject(sampleFileText(sample), SC_SAMPLE_FILE)).toEqual({ ...sample, format: 'lvds.project' });
    expect(checkReferences(sample)).toEqual([]);
    expect(projectInputIssues(sample)).toEqual([]);
    expect(unsafeReason(JSON.parse(sampleFileText(sample)))).toBeUndefined();
  });
});
afterAll(() => undefined);

describe('one voltage level: the adapter matches today\'s board-by-board study to 0.5 %', () => {
  const single = (p: Project): Project => ({ ...p, purpose: 'shortCircuit', motorContribution: false });
  it('the sample project: every board and every fault point', () => {
    const p = single({ ...sampleProject, faultPoints: [{ id: 'F1', boardId: sampleProject.boards[0].id }, ...sampleProject.feeders.filter((f) => f.feedsBoardId).slice(0, 3).map((f, i) => ({ id: `F${i + 2}`, feederId: f.id, distanceM: f.lengthM / 2 }))] });
    expect(scNeedsSolver(p)).toBe(false);
    for (const b of p.boards) {
      const sc = scBoardFault(p, b.id)!;
      expect(Math.abs(sc.ikMaxKa / puFaultAt(p, b).ikKa - 1), b.id).toBeLessThan(0.005);
      expect(Math.abs(sc.ipKa / puFaultAt(p, b).ipKa - 1), b.id).toBeLessThan(0.005);
    }
    for (const point of p.faultPoints!) {
      const today = faultPointResult(p, point), study = scStudyOf(p).solution.faultPoints.find((r) => r.id === point.id)!;
      // A 3-core or 4-core circuit: the same three-phase fault. A 2-core cable is line-to-neutral in today's study: not compared.
      const f = point.feederId ? p.feeders.find((x) => x.id === point.feederId)! : undefined;
      if (f && f.cores < 3) continue;
      expect(Math.abs(study.ikMaxKa / today.ikKa - 1), point.id).toBeLessThan(0.005);
    }
  });
  it('a generator in parallel and running motors', () => {
    const base = sampleProject.boards.find((b) => !b.upstreamId)!;
    const p = single({ ...sampleProject, motorContribution: true, boards: sampleProject.boards.map((b) => (b.id === base.id ? { ...b, standby: { kva: 800, parallel: true } } : b)) });
    for (const b of p.boards) expect(Math.abs(scBoardFault(p, b.id)!.ikMaxKa / puFaultAt(p, b).ikKa - 1), b.id).toBeLessThan(0.005);
  });
  it('fault points on cables with running motors and a generator in parallel: the far-end sources feed in on both paths', () => {
    const base = sampleProject.boards.find((b) => !b.upstreamId)!;
    const cables = sampleProject.feeders.filter((f) => f.cores >= 3 && (f.feedsBoardId || f.loadType === 'motor'));
    const points = cables.flatMap((f) => [0, 0.5, 1].map((t, i) => ({ id: `F${f.id}-${i}`, feederId: f.id, distanceM: f.lengthM * t })));
    for (const p of [
      { ...sampleProject, purpose: 'shortCircuit' as const, motorContribution: true, faultPoints: points },
      { ...sampleProject, purpose: 'shortCircuit' as const, motorContribution: true, faultPoints: points, boards: sampleProject.boards.map((b) => (b.id === base.id ? { ...b, standby: { kva: 800, parallel: true } } : b)) }
    ]) {
      expect(scNeedsSolver(p)).toBe(false);
      const study = scStudyOf(p).solution.faultPoints;
      for (const point of points) expect(Math.abs(study.find((r) => r.id === point.id)!.ikMaxKa / faultPointResult(p, point).ikKa - 1), point.id).toBeLessThan(0.001);
    }
  });
  it('a cable fault at either end equals the fault on the busbar there', () => {
    const p = { ...sampleProject, purpose: 'shortCircuit' as const, motorContribution: true };
    const f = p.feeders.find((x) => x.id === 'INC-MCC')!;
    expect(faultPointResult(p, { id: 'A', feederId: f.id, distanceM: 0 }).ikKa).toBeCloseTo(faultPointResult(p, { id: 'B', boardId: f.boardId }).ikKa, 6);
    expect(faultPointResult(p, { id: 'A', feederId: f.id, distanceM: f.lengthM }).ikKa).toBeCloseTo(faultPointResult(p, { id: 'B', boardId: f.feedsBoardId! }).ikKa, 6);
  });
  it('a cable fault is fed by the near board and by what lies beyond the cable, and the shares add up to Ik″', () => {
    const base = sampleProject.boards.find((b) => !b.upstreamId)!;
    const cables = sampleProject.feeders.filter((f) => f.cores >= 3 && (f.feedsBoardId || f.loadType === 'motor'));
    for (const p of [
      { ...sampleProject, purpose: 'shortCircuit' as const, motorContribution: true },
      { ...sampleProject, purpose: 'shortCircuit' as const, motorContribution: true, boards: sampleProject.boards.map((b) => (b.id === base.id ? { ...b, standby: { kva: 800, parallel: true } } : b)) }
    ]) {
      for (const f of cables) for (const t of [0, 0.5, 1]) {
        const r = faultPointResult(p, { id: 'A', feederId: f.id, distanceM: f.lengthM * t }), sum = r.fedBy!.reduce((s, b) => s + b.ka, 0);
        expect(Math.abs(sum / r.ikKa - 1), `${f.id} at ${t}`).toBeLessThan(0.02);
        expect(r.fedBy!.filter((b) => b.label === `from ${f.feedsBoardId}`).length, f.id).toBeLessThanOrEqual(1);
      }
    }
    const p = { ...sampleProject, purpose: 'shortCircuit' as const, motorContribution: true };
    const f = p.feeders.find((x) => x.id === 'INC-MCC')!;
    const at = (t: number) => faultPointResult(p, { id: 'A', feederId: f.id, distanceM: f.lengthM * t }).fedBy!;
    const far = (t: number) => at(t).find((b) => b.label === `from ${f.feedsBoardId}`)!.ka;
    expect(far(1)).toBeGreaterThan(far(0.5));
    expect(far(0.5)).toBeGreaterThan(far(0));
  });
  it('a main board on a given supply level', () => {
    const b = sampleProject.boards.find((x) => !x.upstreamId)!;
    const p = single({ ...sampleProject, boards: sampleProject.boards.map((x) => (x.id === b.id ? { id: b.id, name: b.name, supply: { faultKa: 25, xr: 6 } } : x)) });
    for (const x of p.boards) expect(Math.abs(scBoardFault(p, x.id)!.ikMaxKa / puFaultAt(p, x).ikKa - 1), x.id).toBeLessThan(0.005);
  });
});

describe('a full project is unchanged', () => {
  it('without the short circuit purpose the board-by-board study is used, whatever the data', () => {
    const full: Project = { ...sample, purpose: undefined };
    expect(scNeedsSolver(full)).toBe(false);
    const r = faultPointResult(full, { id: 'F2', boardId: 'MDB-1' });
    expect(r.ikKa).toBeCloseTo(puFaultAt(full, full.boards.find((b) => b.id === 'MDB-1')!).ikKa, 9);
  });
  it('the fault results of a project with several boards at one voltage do not read the new fields', () => {
    const p = { ...sampleProject, faultPoints: [{ id: 'F1', boardId: sampleProject.boards[0].id }] };
    expect(faultPointResults(p)).toEqual(faultPointResults({ ...p }));
    expect(scNeedsSolver(p)).toBe(false);
  });
});

describe('the in-line transformer on the drawing', () => {
  const two = (): Project => {
    const p = scReferenceSample();
    return removeInlineTx(removeInlineTx(p, 'INC-MCC-1'), 'INC-DB-IT');
  };
  it('dropped on a circuit it sets the transformer and the board voltage; removed it clears both', () => {
    const p = two();
    expect(scNeedsSolver(p)).toBe(false);
    expect(canTurnIntoFull(p)).toBe(true);
    expect(canDrop(p, { kind: 'inlineTx' }, { type: 'feeder', feederId: 'INC-MCC-1' })).toBe(true);
    expect(canDrop(p, { kind: 'inlineTx' }, { type: 'bus', boardId: 'MCC-1' })).toBe(false);
    const r = applyDrop(p, { kind: 'inlineTx' }, { type: 'feeder', feederId: 'INC-MCC-1' });
    expect(r.project.feeders.find((f) => f.id === 'INC-MCC-1')!.inlineTx).toEqual({ sourceKva: 250, sourceImpedancePct: 4 });
    expect(r.project.boards.find((b) => b.id === 'MCC-1')!.voltageV).toBe(400);
    expect(scNeedsSolver(r.project)).toBe(true);
    expect(canTurnIntoFull(r.project)).toBe(true); // step 7b: the full studies read the transformer and the board voltages
    const again = applyDrop(r.project, { kind: 'inlineTx' }, { type: 'feeder', feederId: 'INC-MCC-1' });
    expect(again.project).toBe(r.project);
    const back = removeInlineTx(r.project, 'INC-MCC-1');
    expect(back.feeders.find((f) => f.id === 'INC-MCC-1')!.inlineTx).toBeUndefined();
    expect('voltageV' in back.boards.find((b) => b.id === 'MCC-1')!).toBe(false);
    expect(canTurnIntoFull(back)).toBe(true);
  });
  it('a short circuit study and a full project take it, and only on a circuit that feeds a board', () => {
    const full: Project = { ...two(), purpose: undefined };
    expect(canDrop(full, { kind: 'inlineTx' }, { type: 'feeder', feederId: 'INC-MCC-1' })).toBe(true);
    const withLoad: Project = { ...two(), feeders: [...two().feeders, { id: 'L1', boardId: 'MDB-1', name: 'Load', loadKw: 1, demandFactor: 1, powerFactor: 0.9, lengthM: 10, cableCsaMm2: 4, cores: 4, breakerRatingA: 16, breakerIcuKa: 10 }] };
    expect(canDrop(withLoad, { kind: 'inlineTx' }, { type: 'feeder', feederId: 'L1' })).toBe(false);
  });
  it('the level voltage reaches the boards below, up to the next transformer', () => {
    let p = sample;
    p = { ...p, boards: [...p.boards, { id: 'SUB', name: 'SUB', upstreamId: 'MCC-1' }], feeders: [...p.feeders, { id: 'INC-SUB', boardId: 'MCC-1', name: 'To SUB', feedsBoardId: 'SUB', loadKw: 0, demandFactor: 1, powerFactor: 0.9, lengthM: 20, cableCsaMm2: 70, cores: 4, breakerRatingA: 100, breakerIcuKa: 10 }] };
    p = setLevelVoltage(p, 'MCC-1', 690);
    expect(boardVoltageV(p, 'SUB')).toBe(690);
    expect(boardVoltageV(p, 'MDB-1')).toBe(415);
    const study = scStudyOf(p).solution;
    expect(study.buses.find((b) => b.id === 'SUB')!.kv).toBe(0.69);
    expect(study.buses.find((b) => b.id === 'SUB')!.ikMaxKa).toBeLessThan(study.buses.find((b) => b.id === 'MCC-1')!.ikMaxKa);
  });
  it('a transformer at the same voltage on both sides still goes through the solver', () => {
    const p = setLevelVoltage(addInlineTx(two(), 'INC-MCC-1')!, 'MCC-1', 415);
    expect(voltageLevelsV(p)).toEqual([415]);
    expect(scNeedsSolver(p)).toBe(true);
    expect(canTurnIntoFull(p)).toBe(true);
    expect(faultPointResults({ ...p, faultPoints: [{ id: 'F4', boardId: 'MCC-1' }] })[0].ikKa).toBeLessThan(ik('F3'));
  });
  it('the sketch has the transformers on the circuits, the grid source and the generator', () => {
    const s = scSketchOfProject(sample);
    expect(s.transformers.map((t) => t.id).sort()).toEqual(['T:INC-DB-IT', 'T:INC-MCC-1', 'T:MDB-1']);
    expect(s.sources.map((x) => x.faultMva)).toEqual([500]);
    expect(s.generators.map((g) => [g.busId, g.kva, g.xdSubPct])).toEqual([['MDB-1', 800, 15]]);
  });
});

describe('the new fields in saved files', () => {
  it('survive anonymizing and pass the file safety check; a text value is refused', () => {
    const out = anonymizeProject(sample).project;
    const f = out.feeders.find((x) => x.inlineTx)!;
    expect(f.inlineTx).toEqual({ sourceKva: 250, sourceImpedancePct: 4, vectorGroup: 'Dyn11' });
    expect(out.boards.some((b) => b.voltageV === 690)).toBe(true);
    const raw = JSON.parse(JSON.stringify(sample));
    raw.feeders.find((x: { inlineTx?: object }) => x.inlineTx).inlineTx.sourceKva = 'a lot';
    expect(unsafeReason(raw)).toContain('in-line transformer');
    const bad = { ...sample, feeders: sample.feeders.map((x) => (x.inlineTx ? { ...x, inlineTx: { ...x.inlineTx, sourceImpedancePct: 0 } } : x)) };
    expect(projectInputIssues(bad).some((i) => i.text.includes('in-line transformer impedance'))).toBe(true);
  });
});

describe('the in-line transformer in the strip and the right-click menu', () => {
  it('is a strip item of the short circuit study, in the library as one entry', () => {
    const entry = PALETTE.flatMap((g) => g.entries).find((e) => e.item.kind === 'inlineTx')!;
    expect(entry.label).toBe('In-line transformer');
    expect(scStripItem(entry.item)).toBe(true);
  });
  it('its menu edits or removes it, and removing is one step that clears the board voltage', () => {
    const state = { project: sample, calcProject: sample, results: evaluateProject(sample), canUndo: false, canRedo: false, layers: DEFAULT_LAYERS, colorBy: 'none' as const, supply: 'normal' as const, hasGenerator: false, outages: [], grid: 'lines' as const, detail: 'all' as const };
    const m = sldMenu(state, { kind: 'inlinetx', feederId: 'INC-MCC-1' })!;
    expect(allItems(m.items).map((x) => x.label)).toEqual(['Edit transformer…', 'Remove transformer']);
    expect(sldMenu(state, { kind: 'inlinetx', feederId: 'INC-SMDB-1' })).toBeNull();
    const applied: { project: Project }[] = [];
    const ctx = { project: sample, apply: (r: { project: Project }) => applied.push(r) } as unknown as SldMenuCtx;
    runSldMenu(ctx, { kind: 'inlinetx', feederId: 'INC-MCC-1' }, 'inltxremove');
    expect(applied.length).toBe(1);
    expect(applied[0].project.feeders.find((f) => f.id === 'INC-MCC-1')!.inlineTx).toBeUndefined();
    expect(applied[0].project.boards.find((b) => b.id === 'MCC-1')!.voltageV).toBeUndefined();
  });
});
