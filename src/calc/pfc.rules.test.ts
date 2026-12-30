import { describe, expect, it } from 'vitest';
import { switchedKvar, switchedOnBoard } from './capSwitching';
import { addPfcBanks, harmonicShare, PFC_DEFAULTS, planPfc, type PfcPlan, type PfcStrategy } from './pfc';
import { calcPfc, type PfcCalcInput, type PfcInputMode, type PfcLoadRow } from './pfcCalc';
import { breakerRatings, sizePfc } from './sizing';
import { boardTotals } from './summary';
import type { Board, Feeder, LoadType, Project, StarterType } from '../types';

const CASES = 500;
const REL_TOL = 1e-9;
const ABS_TOL = 1e-6;
const BOUNDARY_TOL = 1e-6;
const SQRT3 = Math.sqrt(3);
const STEPS: readonly number[] = [5, 10, 12.5, 25, 50];
const STARTERS: readonly StarterType[] = ['DOL', 'SD', 'SS', 'VFD'];
const LOAD_TYPES: readonly LoadType[] = ['motor', 'hvac', 'lighting', 'it', 'ev', 'general'];
const MODES: readonly PfcInputMode[] = ['kw-pf', 'kva-pf', 'vi-pf', 'bill', 'loads'];
const HARMONICS: readonly ('none' | 'some' | 'high')[] = ['none', 'some', 'high'];

// Seeded PRNG (mulberry32) so every test run is deterministic.
function makeRng(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function randRange(rng: () => number, min: number, max: number): number {
  return min + rng() * (max - min);
}

function randInt(rng: () => number, min: number, max: number): number {
  return min + Math.floor(rng() * (max - min + 1));
}

function pick<T>(rng: () => number, items: readonly T[]): T {
  return items[Math.floor(rng() * items.length)];
}

function isClose(actual: number, expected: number, relTol = REL_TOL, absTol = ABS_TOL): boolean {
  if (!Number.isFinite(actual) || !Number.isFinite(expected)) return false;
  return Math.abs(actual - expected) <= Math.max(absTol, relTol * Math.max(Math.abs(actual), Math.abs(expected)));
}

function nearInteger(x: number): boolean {
  return Math.abs(x - Math.round(x)) < BOUNDARY_TOL * Math.max(1, Math.abs(x));
}

// Independent brute-force switching over k = 0..n whole steps.
function bruteSwitchedKvar(
  p: number,
  q: number,
  bankKvar: number,
  steps: number,
  targetPf: number
): { k: number; kvar: number; reached: boolean } {
  const n = Math.max(1, Math.round(steps));
  const step = bankKvar / n;
  for (let k = 0; k <= n; k++) {
    const qa = q - k * step;
    const s = Math.hypot(p, qa);
    const pf = s > 0 ? p / s : 1;
    if (qa >= 0 && pf >= targetPf) return { k, kvar: k * step, reached: true };
  }
  let best = 0;
  for (let k = 0; k <= n; k++) {
    if (q - k * step >= 0) best = k;
  }
  return { k: best, kvar: best * step, reached: false };
}

function nearSwitchingBoundary(p: number, q: number, bankKvar: number, steps: number, targetPf: number): boolean {
  const n = Math.max(1, Math.round(steps));
  const step = bankKvar / n;
  const qScale = Math.max(1, Math.abs(q), bankKvar);
  for (let k = 0; k <= n; k++) {
    const qa = q - k * step;
    if (Math.abs(qa) <= BOUNDARY_TOL * qScale) return true;
    const s = Math.hypot(p, qa);
    const pf = s > 0 ? p / s : 1;
    if (Math.abs(pf - targetPf) <= BOUNDARY_TOL) return true;
  }
  return false;
}

function nearNeedBoundary(p: number, q: number, stepKvar: number, targetPf: number): boolean {
  const qTarget = p * Math.tan(Math.acos(Math.min(Math.max(targetPf, 0.01), 1)));
  const diff = q - qTarget;
  if (Math.abs(diff) <= BOUNDARY_TOL * Math.max(1, Math.abs(q), Math.abs(qTarget))) return true;
  if (diff > 0 && nearInteger(diff / stepKvar)) return true;
  return false;
}

// Independent normal demand of a single circuit.
function independentCircuitPQ(f: Feeder): { p: number; q: number } {
  if (f.feedsBoardId || f.generation || f.kvar || f.loadType === 'capacitor' || f.standbyUnit || f.fireOnly) {
    return { p: 0, q: 0 };
  }
  const p = f.loadKw * f.demandFactor;
  const pf = Math.min(Math.max(f.powerFactor, 0.01), 1);
  return { p, q: p * Math.tan(Math.acos(pf)) };
}

// Independent board demand without capacitors (bottom-up with board diversity).
function independentBoardPQ(project: Project, boardId: string): { p: number; q: number } {
  let p = 0;
  let q = 0;
  for (const f of project.feeders) {
    if (f.boardId !== boardId) continue;
    if (f.feedsBoardId) {
      const sub = independentBoardPQ(project, f.feedsBoardId);
      p += sub.p;
      q += sub.q;
    } else {
      const pq = independentCircuitPQ(f);
      p += pq.p;
      q += pq.q;
    }
  }
  const b = project.boards.find((x) => x.id === boardId);
  const div = project.panelDiversityInIb && b?.mdDemandFactor !== undefined && b.mdDemandFactor > 0 ? b.mdDemandFactor : 1;
  return { p: p * div, q: q * div };
}

function independentSubtree(project: Project, boardId: string): Set<string> {
  const out = new Set<string>([boardId]);
  let grew = true;
  while (grew) {
    grew = false;
    for (const f of project.feeders) {
      if (out.has(f.boardId) && f.feedsBoardId && !out.has(f.feedsBoardId)) {
        out.add(f.feedsBoardId);
        grew = true;
      }
    }
  }
  return out;
}

// Share of a kvar at one board that a board above it sees: the diversity factors of the boards in between and its own.
function independentShare(project: Project, from: string, to: string): number {
  let share = 1;
  let id = from;
  while (id !== to) {
    id = project.boards.find((b) => b.id === id)!.upstreamId!;
    share *= (project.panelDiversityInIb && project.boards.find((b) => b.id === id)!.mdDemandFactor) || 1;
  }
  return share;
}

interface NetworkOpts {
  withDiversity?: boolean;
  existingCaps?: 'none' | 'fixed' | 'auto' | 'mixed';
  minSubBoards?: number;
  forceMotor?: boolean;
}

function makeNetwork(rng: () => number, opts: NetworkOpts = {}): Project {
  const voltageV = Math.round(randRange(rng, 380, 415));
  const pfTarget = Number(randRange(rng, 0.9, 1).toFixed(4));
  const useDiv = opts.withDiversity ?? false;
  const mainCount = randInt(rng, 1, 2);
  const boards: Board[] = [];
  const feeders: Feeder[] = [];
  let fIdx = 0;

  const mkIncomer = (boardId: string, feedsBoardId: string): Feeder => ({
    id: `INC-${++fIdx}`,
    boardId,
    name: `Incomer ${feedsBoardId}`,
    loadKw: 0,
    demandFactor: 1,
    powerFactor: 1,
    lengthM: 20,
    cableCsaMm2: 120,
    cores: 4,
    breakerRatingA: 400,
    breakerIcuKa: 36,
    feedsBoardId
  });

  const mkLoad = (boardId: string, forceMotor = false): Feeder => {
    const id = `F-${++fIdx}`;
    const r = rng();
    const isGen = !forceMotor && r < 0.06;
    const isStandby = !forceMotor && !isGen && r < 0.12;
    const isFire = !forceMotor && !isGen && !isStandby && r < 0.18;
    const loadType: LoadType = forceMotor ? 'motor' : isGen ? 'pv' : pick(rng, LOAD_TYPES);
    const starter: StarterType | undefined = loadType === 'motor' ? pick(rng, STARTERS) : undefined;
    return {
      id,
      boardId,
      name: `Load ${id}`,
      loadKw: Number(randRange(rng, 0.5, 300).toFixed(2)),
      demandFactor: Number(randRange(rng, 0.2, 1).toFixed(3)),
      powerFactor: Number(randRange(rng, 0.5, 1).toFixed(4)),
      lengthM: 25,
      cableCsaMm2: 25,
      cores: 4,
      breakerRatingA: 100,
      breakerIcuKa: 25,
      loadType,
      ...(starter ? { starter } : {}),
      ...(isGen ? { generation: true } : {}),
      ...(isStandby ? { standbyUnit: true } : {}),
      ...(isFire ? { fireOnly: true } : {})
    };
  };

  for (let m = 1; m <= mainCount; m++) {
    const mainId = `MDB-${m}`;
    const mainDiv = useDiv && rng() < 0.6 ? Number(randRange(rng, 0.55, 0.95).toFixed(3)) : undefined;
    boards.push({
      id: mainId,
      name: mainId,
      kind: 'MDB',
      sourceKva: Math.round(randRange(rng, 500, 2500)),
      sourceImpedancePct: 5,
      ratedCurrentA: 2500,
      ...(mainDiv !== undefined ? { mdDemandFactor: mainDiv } : {})
    });

    const subCount = randInt(rng, opts.minSubBoards ?? 0, 3);
    const level1: string[] = [];
    for (let s = 1; s <= subCount; s++) {
      const parentId = level1.length > 0 && rng() < 0.35 ? pick(rng, level1) : mainId;
      const isL2 = parentId !== mainId;
      const subId = `${mainId}-${isL2 ? 'DB' : 'SMDB'}-${s}`;
      const subDiv = useDiv && rng() < 0.7 ? Number(randRange(rng, 0.55, 0.95).toFixed(3)) : undefined;
      boards.push({
        id: subId,
        name: subId,
        kind: isL2 ? 'DB' : 'SMDB',
        upstreamId: parentId,
        ...(subDiv !== undefined ? { mdDemandFactor: subDiv } : {})
      });
      feeders.push(mkIncomer(parentId, subId));
      if (!isL2) level1.push(subId);
    }
  }

  // Ensure at least one board has diversity < 1 when withDiversity is requested.
  if (useDiv && !boards.some((b) => b.mdDemandFactor !== undefined && b.mdDemandFactor < 1)) {
    boards[0].mdDemandFactor = Number(randRange(rng, 0.6, 0.9).toFixed(3));
  }

  for (let bi = 0; bi < boards.length; bi++) {
    const b = boards[bi];
    const nCircuits = randInt(rng, 1, 6);
    for (let c = 0; c < nCircuits; c++) {
      feeders.push(mkLoad(b.id, Boolean(opts.forceMotor && bi === 0 && c === 0)));
    }
  }

  const capMode = opts.existingCaps ?? 'none';
  if (capMode !== 'none') {
    let placed = false;
    for (const b of boards) {
      if (rng() < 0.5 || (!placed && b === boards[boards.length - 1])) {
        placed = true;
        const nCaps = randInt(rng, 1, 2);
        for (let k = 0; k < nCaps; k++) {
          const isAuto = capMode === 'auto' || (capMode === 'mixed' && rng() < 0.5);
          const id = `CAP-${++fIdx}`;
          feeders.push({
            id,
            boardId: b.id,
            name: `Existing cap ${id}`,
            loadKw: 0,
            demandFactor: 1,
            powerFactor: 1,
            kvar: Number(randRange(rng, 10, 150).toFixed(1)),
            ...(isAuto ? { capSteps: randInt(rng, 1, 8) } : {}),
            lengthM: 10,
            cableCsaMm2: 25,
            cores: 4,
            breakerRatingA: 250,
            breakerIcuKa: 25,
            loadType: 'capacitor'
          });
        }
      }
    }
  }

  return {
    id: 'pfc-rules',
    name: 'PFC rules test',
    voltageV,
    frequencyHz: 50,
    ambientC: 45,
    vdLimitPct: 4,
    panelDiversityInIb: useDiv,
    studySettings: { pfTarget },
    boards,
    feeders,
    updatedAt: '2026-01-01T00:00:00.000Z'
  };
}

function summarizeProject(project: Project): string {
  const bs = project.boards.map((b) => `${b.id}(up=${b.upstreamId ?? '-'},div=${b.mdDemandFactor ?? 1})`).join(',');
  const fs = project.feeders
    .filter((f) => !f.feedsBoardId)
    .map((f) =>
      f.kvar
        ? `${f.id}@${f.boardId}:cap=${f.kvar}kvar/${f.capSteps ?? 'fixed'}`
        : `${f.id}@${f.boardId}:${f.loadKw}kW*${f.demandFactor}@pf${f.powerFactor}${f.loadType ? `(${f.loadType}${f.starter ? `/${f.starter}` : ''})` : ''}${f.standbyUnit ? '[stby]' : ''}${f.fireOnly ? '[fire]' : ''}${f.generation ? '[gen]' : ''}`
    )
    .join('; ');
  return `U=${project.voltageV}V, target=${project.studySettings?.pfTarget}, divOn=${!!project.panelDiversityInIb}, boards=[${bs}], feeders=[${fs}]`;
}

function projectComplexity(project: Project): number {
  const kw = project.feeders.reduce((s, f) => s + (Number.isFinite(f.loadKw) ? f.loadKw : 0), 0);
  return project.boards.length * 10000 + project.feeders.length * 1000 + kw;
}

function randCalcInput(rng: () => number, opts: { mode?: PfcInputMode; maxKw?: number; maxPf?: number; allowLeadingBill?: boolean } = {}): PfcCalcInput {
  const mode = opts.mode ?? pick(rng, MODES);
  const voltageV = Math.round(randRange(rng, 380, 415));
  const targetPf = Number(randRange(rng, 0.9, 1).toFixed(4));
  const stepKvar = pick(rng, STEPS);
  const harmonics = pick(rng, HARMONICS);
  const pfMax = opts.maxPf ?? 1;
  const maxKw = opts.maxKw ?? 500;
  const pf = Number(randRange(rng, 0.5, pfMax).toFixed(4));
  const base: PfcCalcInput = { mode, voltageV, targetPf, stepKvar, harmonics };

  if (mode === 'kw-pf') return { ...base, kw: Number(randRange(rng, 1, maxKw).toFixed(2)), pf };
  if (mode === 'kva-pf') return { ...base, kva: Number(randRange(rng, 1, maxKw).toFixed(2)), pf };
  if (mode === 'vi-pf') return { ...base, currentA: Number(randRange(rng, 2, (maxKw * 1000) / (SQRT3 * voltageV)).toFixed(2)), pf };
  if (mode === 'bill') {
    const hours = randInt(rng, 24, 744);
    const kw = randRange(rng, 1, maxKw);
    const kwh = Number((kw * hours).toFixed(2));
    const qSign = opts.allowLeadingBill && rng() < 0.1 ? -1 : 1;
    const kvarh = Number((qSign * kw * Math.tan(Math.acos(pf)) * hours).toFixed(2));
    return { ...base, kwh, kvarh, hours };
  }
  const n = randInt(rng, 1, 6);
  const loads: PfcLoadRow[] = Array.from({ length: n }, (_, i) => ({
    name: `L${i + 1}`,
    kw: Number(randRange(rng, 0.5, maxKw / n).toFixed(2)),
    pf: Number(randRange(rng, 0.5, pfMax).toFixed(4)),
    qty: randInt(rng, 1, 4)
  }));
  return { ...base, loads };
}

function independentLoadOf(input: PfcCalcInput): { p: number; q: number } {
  const pf = input.pf ?? 0.8;
  switch (input.mode) {
    case 'kw-pf': {
      const p = input.kw ?? 0;
      return { p, q: p * Math.tan(Math.acos(pf)) };
    }
    case 'kva-pf': {
      const s = input.kva ?? 0;
      return { p: s * pf, q: s * Math.sin(Math.acos(pf)) };
    }
    case 'vi-pf': {
      const s = (SQRT3 * input.voltageV * (input.currentA ?? 0)) / 1000;
      return { p: s * pf, q: s * Math.sin(Math.acos(pf)) };
    }
    case 'bill': {
      const h = input.hours ?? 720;
      return { p: (input.kwh ?? 0) / h, q: (input.kvarh ?? 0) / h };
    }
    case 'loads': {
      let p = 0;
      let q = 0;
      for (const r of input.loads ?? []) {
        const kw = r.kw * r.qty;
        p += kw;
        q += kw * Math.tan(Math.acos(r.pf));
      }
      return { p, q };
    }
  }
}

interface FailureRecord {
  size: number;
  msg: string;
}

function reportFailures(failures: FailureRecord[]): void {
  if (failures.length === 0) return;
  failures.sort((a, b) => a.size - b.size);
  expect.fail(`${failures.length} of ${CASES} cases failed; smallest:\n${failures[0].msg}`);
}

describe('power factor correction rules', () => {
  // 1. switchedKvar
  it('switchedKvar matches brute-force switching, uses whole steps within bank, and never makes a lagging board leading', () => {
    const rng = makeRng(101);
    const failures: FailureRecord[] = [];
    let tested = 0;
    let attempt = 0;
    while (tested < CASES && attempt < CASES * 10) {
      attempt++;
      const p = rng() < 0.05 ? 0 : Number(randRange(rng, 0.5, 800).toFixed(2));
      const lagging = rng() < 0.85;
      const q = lagging ? Number(randRange(rng, 0, 600).toFixed(2)) : -Number(randRange(rng, 1, 200).toFixed(2));
      const bankKvar = Number(randRange(rng, 5, 500).toFixed(2));
      const steps = randInt(rng, 1, 12);
      const targetPf = Number(randRange(rng, 0.9, 1).toFixed(4));
      if (nearSwitchingBoundary(p, q, bankKvar, steps, targetPf)) continue;
      tested++;

      const actual = switchedKvar(p, q, bankKvar, steps, targetPf);
      const brute = bruteSwitchedKvar(p, q, bankKvar, steps, targetPf);
      const step = bankKvar / steps;
      const wholeSteps = Math.abs(actual / step - Math.round(actual / step)) < 1e-6;
      const withinBank = actual >= -1e-9 && actual <= bankKvar + 1e-9;
      const notLeading = !lagging || q - actual >= -1e-9;

      if (!isClose(actual, brute.kvar) || !wholeSteps || !withinBank || !notLeading) {
        failures.push({
          size: p + Math.abs(q) + bankKvar,
          msg: `case #${tested}: p=${p}, q=${q}, bank=${bankKvar}, steps=${steps}, target=${targetPf} -> got=${actual}, expected=${brute.kvar}`
        });
      }
    }
    expect(tested).toBe(CASES);
    reportFailures(failures);
  });

  // 2. switchedOnBoard + boardTotals
  it('switchedOnBoard counts fixed capacitors in full, switches automatic banks in turn, never switches auto on a leading board, and matches boardTotals', () => {
    const rng = makeRng(102);
    const failures: FailureRecord[] = [];
    let tested = 0;
    let attempt = 0;
    while (tested < CASES && attempt < CASES * 10) {
      attempt++;
      const project = makeNetwork(rng, { withDiversity: rng() < 0.4, existingCaps: 'mixed' });
      const targetPf = project.studySettings!.pfTarget!;
      // Test a board that has at least one capacitor.
      const capBoards = project.boards.filter((b) => project.feeders.some((f) => f.boardId === b.id && f.kvar));
      if (capBoards.length === 0) continue;
      // Pick a leaf-most board with capacitors so child boards do not already have capacitors mixed in.
      const board = capBoards[capBoards.length - 1];
      const hasChildCap = project.feeders.some((f) => f.boardId !== board.id && f.kvar && independentSubtree(project, board.id).has(f.boardId));
      if (hasChildCap) continue;

      const load = independentBoardPQ(project, board.id);
      const caps = project.feeders.filter((f) => f.boardId === board.id && f.kvar && !f.feedsBoardId);
      const fixed = caps.filter((c) => !c.capSteps);
      const auto = caps.filter((c) => c.capSteps);

      let rest = load.q;
      const expectedMap = new Map<string, number>();
      let boundary = false;
      for (const c of fixed) {
        const k = c.kvar ?? 0;
        expectedMap.set(c.id, k);
        rest -= k;
      }
      for (const c of auto) {
        const bank = c.kvar ?? 0;
        const steps = c.capSteps ?? 1;
        if (nearSwitchingBoundary(load.p, rest, bank, steps, targetPf)) {
          boundary = true;
          break;
        }
        const k = rest < 0 ? 0 : bruteSwitchedKvar(load.p, rest, bank, steps, targetPf).kvar;
        expectedMap.set(c.id, k);
        rest -= k;
      }
      if (boundary) continue;
      tested++;

      const actualMap = switchedOnBoard(caps, load.p, load.q, targetPf);
      const tot = boardTotals(project, board.id);
      let badReason = '';

      let sumExp = 0;
      for (const c of caps) {
        const exp = expectedMap.get(c.id) ?? 0;
        const act = actualMap.get(c.id) ?? 0;
        sumExp += exp;
        if (!isClose(act, exp)) {
          badReason = `cap ${c.id} (${c.capSteps ? `auto ${c.capSteps}x` : 'fixed'} ${c.kvar} kvar): got=${act}, expected=${exp}`;
          break;
        }
      }
      if (!badReason && !isClose(tot.demandKvar, load.q - sumExp)) {
        badReason = `boardTotals(${board.id}).demandKvar=${tot.demandKvar}, expected=${load.q - sumExp}`;
      }
      if (badReason) {
        failures.push({
          size: projectComplexity(project),
          msg: `case #${tested}: ${badReason} | board=${board.id}, load=(${load.p}, ${load.q}) | ${summarizeProject(project)}`
        });
      }
    }
    expect(tested).toBe(CASES);
    reportFailures(failures);
  });

  // 3. Direction: adding steps of the same size never lowers PF reached
  it('adding steps of the same size to a bank never lowers the power factor reached', () => {
    const rng = makeRng(103);
    const failures: FailureRecord[] = [];
    let tested = 0;
    let attempt = 0;
    while (tested < CASES && attempt < CASES * 10) {
      attempt++;
      const p = Number(randRange(rng, 1, 500).toFixed(2));
      const pf0 = randRange(rng, 0.5, 0.98);
      const q = Number((p * Math.tan(Math.acos(pf0))).toFixed(2));
      const step = pick(rng, STEPS);
      const steps1 = randInt(rng, 1, 10);
      const steps2 = steps1 + randInt(rng, 1, 6);
      const targetPf = Number(randRange(rng, 0.9, 1).toFixed(4));
      if (
        nearSwitchingBoundary(p, q, steps1 * step, steps1, targetPf) ||
        nearSwitchingBoundary(p, q, steps2 * step, steps2, targetPf)
      ) {
        continue;
      }
      tested++;

      const sw1 = switchedKvar(p, q, steps1 * step, steps1, targetPf);
      const sw2 = switchedKvar(p, q, steps2 * step, steps2, targetPf);
      const pf1 = p / Math.hypot(p, q - sw1);
      const pf2 = p / Math.hypot(p, q - sw2);
      if (pf2 < pf1 - REL_TOL) {
        failures.push({
          size: p + q,
          msg: `case #${tested}: p=${p}, q=${q}, step=${step}, steps=${steps1}->${steps2}, target=${targetPf} -> pf ${pf1} -> ${pf2}`
        });
      }
    }
    expect(tested).toBe(CASES);
    reportFailures(failures);
  });

  // 4. calcPfc P and Q for each input mode
  it('calcPfc computes P and Q equal to independent figures across all input modes', () => {
    const rng = makeRng(104);
    const failures: FailureRecord[] = [];
    for (let i = 1; i <= CASES; i++) {
      const mode = MODES[(i - 1) % MODES.length];
      const input = randCalcInput(rng, { mode, allowLeadingBill: true });
      const exp = independentLoadOf(input);
      const res = calcPfc(input);
      if (!isClose(res.p, exp.p) || !isClose(res.q1, exp.q)) {
        failures.push({
          size: exp.p + Math.abs(exp.q),
          msg: `case #${i}: input=${JSON.stringify(input)} -> got=(${res.p}, ${res.q1}), expected=(${exp.p}, ${exp.q})`
        });
      }
    }
    reportFailures(failures);
  });

  // 5. calcPfc bank sizing
  it('calcPfc sizes requiredKvar and bankKvar in whole steps covering the need, or 0 when nothing is needed', () => {
    const rng = makeRng(105);
    const failures: FailureRecord[] = [];
    let tested = 0;
    let attempt = 0;
    while (tested < CASES && attempt < CASES * 10) {
      attempt++;
      const input = randCalcInput(rng, { allowLeadingBill: true });
      const { p, q } = independentLoadOf(input);
      if (nearNeedBoundary(p, q, input.stepKvar, input.targetPf)) continue;
      tested++;

      const res = calcPfc(input);
      const req = Math.max(0, q - p * Math.tan(Math.acos(input.targetPf)));
      const whole = res.steps * input.stepKvar === res.bankKvar;
      const ok =
        isClose(res.requiredKvar, req) &&
        whole &&
        (req === 0 ? res.bankKvar === 0 && res.steps === 0 : res.bankKvar >= req - REL_TOL && res.steps >= 1);

      if (!ok) {
        failures.push({
          size: p + Math.abs(q),
          msg: `case #${tested}: input=${JSON.stringify(input)} -> req=${res.requiredKvar} (exp ${req}), bank=${res.bankKvar}, steps=${res.steps}`
        });
      }
    }
    expect(tested).toBe(CASES);
    reportFailures(failures);
  });

  // 6. calcPfc after-values
  it('calcPfc after-values match brute-force switching, never end leading on a lagging load, and satisfy releasedKva and lossReductionPct', () => {
    const rng = makeRng(106);
    const failures: FailureRecord[] = [];
    let tested = 0;
    let attempt = 0;
    while (tested < CASES && attempt < CASES * 10) {
      attempt++;
      const input = randCalcInput(rng, { allowLeadingBill: false });
      const { p, q } = independentLoadOf(input);
      if (nearNeedBoundary(p, q, input.stepKvar, input.targetPf)) continue;

      const res = calcPfc(input);
      if (res.steps > 0 && nearSwitchingBoundary(p, q, res.bankKvar, res.steps, input.targetPf)) continue;
      if (res.steps === 0 && Math.abs(p / Math.hypot(p, q) - input.targetPf) <= BOUNDARY_TOL) continue;
      tested++;

      const sw = res.steps > 0 ? bruteSwitchedKvar(p, q, res.bankKvar, res.steps, input.targetPf).kvar : 0;
      const q2 = q - sw;
      const s1 = Math.hypot(p, q);
      const s2 = Math.hypot(p, q2);
      const pf2 = s2 > 0 ? p / s2 : 1;
      const i1 = (s1 * 1000) / (SQRT3 * input.voltageV);
      const i2 = (s2 * 1000) / (SQRT3 * input.voltageV);
      const released = s1 - s2;
      const lossRed = i1 > 0 ? (1 - (i2 / i1) ** 2) * 100 : 0;
      const reachedExp = pf2 >= input.targetPf - REL_TOL;

      const ok =
        isClose(res.activeKvar, sw) &&
        isClose(res.q2, q2) &&
        isClose(res.s2, s2) &&
        isClose(res.pf2, pf2) &&
        isClose(res.i2, i2) &&
        res.q2 >= -1e-9 &&
        !res.leading2 &&
        res.targetReached === reachedExp &&
        res.releasedKva >= -1e-9 &&
        isClose(res.releasedKva, released) &&
        isClose(res.lossReductionPct, lossRed);

      if (!ok) {
        failures.push({
          size: p + q,
          msg: `case #${tested}: input=${JSON.stringify(input)} -> got={active:${res.activeKvar},q2:${res.q2},s2:${res.s2},pf2:${res.pf2},i2:${res.i2},reached:${res.targetReached},rel:${res.releasedKva},loss:${res.lossReductionPct}} exp={active:${sw},q2:${q2},s2:${s2},pf2:${pf2},i2:${i2},reached:${reachedExp},rel:${released},loss:${lossRed}}`
        });
      }
    }
    expect(tested).toBe(CASES);
    reportFailures(failures);
  });

  // 7. calcPfc suggested smaller step
  it('re-running calcPfc with suggestedStepKvar reaches the target without going leading', () => {
    const rng = makeRng(107);
    const failures: FailureRecord[] = [];
    let tested = 0;
    let attempt = 0;
    while (tested < CASES && attempt < CASES * 40) {
      attempt++;
      const stepKvar = pick(rng, [10, 12.5, 25, 50]);
      const input: PfcCalcInput = {
        ...randCalcInput(rng, { maxKw: 120, maxPf: 0.94, allowLeadingBill: false }),
        stepKvar
      };
      const res1 = calcPfc(input);
      if (res1.suggestedStepKvar === undefined) continue;
      const { p, q } = independentLoadOf(input);
      if (nearNeedBoundary(p, q, res1.suggestedStepKvar, input.targetPf)) continue;
      const res2 = calcPfc({ ...input, stepKvar: res1.suggestedStepKvar });
      if (res2.steps > 0 && nearSwitchingBoundary(p, q, res2.bankKvar, res2.steps, input.targetPf)) continue;
      tested++;

      if (!res2.targetReached || res2.leading2 || res2.q2 < -1e-9 || res2.pf2 < input.targetPf - REL_TOL) {
        failures.push({
          size: p + q,
          msg: `case #${tested}: input=${JSON.stringify(input)}, suggested=${res1.suggestedStepKvar} -> reached=${res2.targetReached}, q2=${res2.q2}, pf2=${res2.pf2}`
        });
      }
    }
    expect(tested).toBe(CASES);
    reportFailures(failures);
  });

  // 8. calcPfc breaker and capacitor voltage
  it('calcPfc selects the smallest breaker >= 1.43 x bank current (or undefined) and capacitor voltage >= 1.05 x U / (1 - detuning)', () => {
    const rng = makeRng(108);
    const ratings = breakerRatings();
    const failures: FailureRecord[] = [];
    let tested = 0;
    let attempt = 0;
    while (tested < CASES && attempt < CASES * 10) {
      attempt++;
      const large = rng() < 0.15;
      const input = randCalcInput(rng, { maxKw: large ? 8000 : 800, maxPf: 0.94, allowLeadingBill: false });
      if (rng() < 0.4) input.thdIPct = Number(randRange(rng, 0, 60).toFixed(1));
      const res = calcPfc(input);
      if (res.bankKvar <= 0) continue;

      const bankI = (res.bankKvar * 1000) / (SQRT3 * input.voltageV);
      const minIn = 1.43 * bankI;
      if (ratings.some((r) => Math.abs(r - minIn) <= BOUNDARY_TOL * Math.max(1, r))) continue;
      tested++;

      const expectedBreaker = ratings.find((r) => r >= minIn);
      const minCapV = (1.05 * input.voltageV) / (1 - res.detunedPct / 100);
      const breakerOk =
        res.breakerA === expectedBreaker &&
        (res.breakerA === undefined
          ? ratings[ratings.length - 1] < minIn
          : res.breakerA >= minIn - REL_TOL &&
            (ratings.indexOf(res.breakerA) === 0 || ratings[ratings.indexOf(res.breakerA) - 1] < minIn));
      const capVOk = res.capVoltageV >= minCapV - ABS_TOL;

      if (!isClose(res.bankCurrentA, bankI) || !breakerOk || !capVOk) {
        failures.push({
          size: res.bankKvar,
          msg: `case #${tested}: U=${input.voltageV}, bank=${res.bankKvar}, detuned=${res.detunedPct}% -> bankI=${res.bankCurrentA} (exp ${bankI}), breaker=${res.breakerA} (exp ${expectedBreaker}), capV=${res.capVoltageV} (min ${minCapV})`
        });
      }
    }
    expect(tested).toBe(CASES);
    reportFailures(failures);
  });

  // 9. calcPfc compare rows
  it('calcPfc compare rows cover each target need, match brute-force switching, and set reached iff achievedPf >= target', () => {
    const rng = makeRng(109);
    const failures: FailureRecord[] = [];
    let tested = 0;
    let attempt = 0;
    while (tested < CASES && attempt < CASES * 10) {
      attempt++;
      const input = randCalcInput(rng, { allowLeadingBill: false });
      const { p, q } = independentLoadOf(input);
      const res = calcPfc(input);
      let near = false;
      for (const c of res.compare) {
        if (nearNeedBoundary(p, q, input.stepKvar, c.pf)) {
          near = true;
          break;
        }
        const steps = c.bank > 0 ? Math.round(c.bank / input.stepKvar) : 0;
        if (steps > 0 && nearSwitchingBoundary(p, q, c.bank, steps, c.pf)) {
          near = true;
          break;
        }
        if (steps === 0 && Math.abs((Math.hypot(p, q) > 0 ? p / Math.hypot(p, q) : 1) - c.pf) <= BOUNDARY_TOL) {
          near = true;
          break;
        }
      }
      if (near) continue;
      tested++;

      for (const c of res.compare) {
        const need = Math.max(0, q - p * Math.tan(Math.acos(c.pf)));
        const steps = c.bank > 0 ? Math.round(c.bank / input.stepKvar) : 0;
        const sw = steps > 0 ? bruteSwitchedKvar(p, q, c.bank, steps, c.pf).kvar : 0;
        const qa = q - sw;
        const s = Math.hypot(p, qa);
        const expPf = s > 0 ? p / s : 1;
        const expReached = expPf >= c.pf - REL_TOL;
        const covers = need === 0 ? c.bank === 0 : c.bank >= need - REL_TOL && Math.abs(c.bank / input.stepKvar - steps) < 1e-6;
        if (!isClose(c.kvar, need) || !covers || !isClose(c.activeKvar, sw) || !isClose(c.achievedPf, expPf) || c.reached !== expReached) {
          failures.push({
            size: p + q,
            msg: `case #${tested} target=${c.pf}: input=${JSON.stringify(input)} -> row=${JSON.stringify(c)}, exp={need:${need},sw:${sw},pf:${expPf},reached:${expReached}}`
          });
          break;
        }
      }
    }
    expect(tested).toBe(CASES);
    reportFailures(failures);
  });

  // 10. planPfc central
  it('planPfc central matches independent demand, required kvar, bank, switched kvar, PF, kVA, and currents on every main board', () => {
    const rng = makeRng(110);
    const failures: FailureRecord[] = [];
    let tested = 0;
    let attempt = 0;
    while (tested < CASES && attempt < CASES * 10) {
      attempt++;
      const project = makeNetwork(rng, { withDiversity: rng() < 0.4, existingCaps: 'none' });
      const stepKvar = pick(rng, STEPS);
      const targetPf = project.studySettings!.pfTarget!;
      const mains = project.boards.filter((b) => !b.upstreamId);

      let near = false;
      for (const m of mains) {
        const { p, q } = independentBoardPQ(project, m.id);
        if (nearNeedBoundary(p, q, stepKvar, targetPf)) {
          near = true;
          break;
        }
        const req = Math.max(0, q - p * Math.tan(Math.acos(targetPf)));
        const bank = req > 0 ? Math.ceil(req / stepKvar) * stepKvar : 0;
        const steps = bank > 0 ? Math.round(bank / stepKvar) : 0;
        if (steps > 0 && nearSwitchingBoundary(p, q, bank, steps, targetPf)) {
          near = true;
          break;
        }
      }
      if (near) continue;
      tested++;

      const res = planPfc(project, { ...PFC_DEFAULTS, strategy: 'central', boards: [], stepKvar });
      for (const m of mains) {
        const row = res.rows.find((r) => r.boardId === m.id);
        const { p, q } = independentBoardPQ(project, m.id);
        const req = Math.max(0, q - p * Math.tan(Math.acos(targetPf)));
        const bank = req > 0 ? Math.ceil(req / stepKvar) * stepKvar : 0;
        const steps = bank > 0 ? Math.round(bank / stepKvar) : 0;
        const sw = steps > 0 ? bruteSwitchedKvar(p, q, bank, steps, targetPf).kvar : 0;
        const kvaBefore = Math.hypot(p, q);
        const pfBefore = kvaBefore > 0 ? p / kvaBefore : 1;
        const kvaAfter = Math.hypot(p, q - sw);
        const pfAfter = kvaAfter > 0 ? p / kvaAfter : 1;
        const iBefore = (kvaBefore * 1000) / (SQRT3 * project.voltageV);
        const iAfter = (kvaAfter * 1000) / (SQRT3 * project.voltageV);

        const ok =
          !!row &&
          isClose(row.demandKw, p) &&
          isClose(row.demandKvar, q) &&
          isClose(row.requiredKvar, req) &&
          isClose(row.bankKvar, bank) &&
          isClose(row.switchedKvar, sw) &&
          isClose(row.pfBefore, pfBefore) &&
          isClose(row.pfAfter, pfAfter) &&
          isClose(row.kvaBefore, kvaBefore) &&
          isClose(row.kvaAfter, kvaAfter) &&
          isClose(row.currentBeforeA, iBefore) &&
          isClose(row.currentAfterA, iAfter);

        if (!ok) {
          failures.push({
            size: projectComplexity(project),
            msg: `case #${tested} board=${m.id}: step=${stepKvar} -> row=${JSON.stringify(row)}, exp={p:${p},q:${q},req:${req},bank:${bank},sw:${sw},pfBefore:${pfBefore},pfAfter:${pfAfter},kvaBefore:${kvaBefore},kvaAfter:${kvaAfter}} | ${summarizeProject(project)}`
          });
          break;
        }
      }
    }
    expect(tested).toBe(CASES);
    reportFailures(failures);
  });

  // 11. planPfc group and individual
  it('planPfc group and individual obey motor eligibility, never over-correct a motor or VFD, never make a board leading, and net out downstream banks', () => {
    const rng = makeRng(111);
    const failures: FailureRecord[] = [];
    let tested = 0;
    let attempt = 0;
    while (tested < CASES && attempt < CASES * 10) {
      attempt++;
      const strategy: PfcStrategy = rng() < 0.5 ? 'group' : 'individual';
      const project = makeNetwork(rng, {
        withDiversity: rng() < 0.3,
        existingCaps: 'none',
        minSubBoards: strategy === 'group' ? 1 : 0,
        forceMotor: strategy === 'individual'
      });
      const stepKvar = pick(rng, STEPS);
      const targetPf = project.studySettings!.pfTarget!;
      const remainder = rng() < 0.5;
      const minKw = Number(randRange(rng, 5, 40).toFixed(1));
      const subBoards = project.boards.filter((b) => b.upstreamId).map((b) => b.id);
      const chosen = strategy === 'group' ? subBoards.filter(() => rng() < 0.6) : [];
      if (strategy === 'group' && chosen.length === 0 && subBoards.length > 0) chosen.push(subBoards[0]);

      const plan: PfcPlan = { ...PFC_DEFAULTS, strategy, boards: chosen, remainder, stepKvar, minKw };
      const res = planPfc(project, plan);

      // Skip if any board row is near a sizing/switching boundary.
      let near = false;
      for (const r of res.rows) {
        if (r.kind === 'board') {
          const qNet = r.demandKvar - r.downstreamKvar;
          if (nearNeedBoundary(r.demandKw, qNet, stepKvar, targetPf)) {
            near = true;
            break;
          }
          if (r.steps > 0 && nearSwitchingBoundary(r.demandKw, qNet, r.bankKvar, r.steps, targetPf)) {
            near = true;
            break;
          }
        }
      }
      if (near) continue;
      tested++;

      let bad = '';
      if (strategy === 'individual') {
        for (const r of res.rows.filter((x) => x.kind === 'load')) {
          const f = project.feeders.find((x) => x.id === r.feederId);
          if (!f) {
            bad = `load row ${r.key} has unknown feeder`;
            break;
          }
          const lt = f.loadType ?? (f.generation ? 'pv' : 'general');
          if ((lt !== 'motor' && lt !== 'hvac') || f.loadKw < minKw || f.powerFactor >= targetPf || f.generation || f.feedsBoardId || f.standbyUnit || f.fireOnly) {
            bad = `ineligible load row ${f.id}: type=${lt}, kw=${f.loadKw}, minKw=${minKw}, pf=${f.powerFactor}, target=${targetPf}`;
            break;
          }
          if (f.starter === 'VFD' && (r.bankKvar !== 0 || r.switchedKvar !== 0)) {
            bad = `VFD ${f.id} got bank=${r.bankKvar}`;
            break;
          }
          if (r.bankKvar > r.requiredKvar + REL_TOL) {
            bad = `individual cap ${f.id} over-corrected: bank=${r.bankKvar} > req=${r.requiredKvar}`;
            break;
          }
          if (r.demandKvar - r.switchedKvar < -1e-9) {
            bad = `individual cap ${f.id} went leading: qAfter=${r.demandKvar - r.switchedKvar}`;
            break;
          }
        }
      }

      if (!bad) {
        for (const r of res.rows.filter((x) => x.kind === 'board')) {
          const sub = independentSubtree(project, r.boardId);
          const expDown = res.rows
            .filter((o) => o.key !== r.key && sub.has(o.boardId))
            .reduce((s, o) => s + o.switchedKvar * independentShare(project, o.boardId, r.boardId), 0);
          const qRem = r.demandKvar - expDown;
          const expReq = Math.max(0, qRem - r.demandKw * Math.tan(Math.acos(targetPf)));
          const expBank = expReq > 0 ? Math.ceil(expReq / stepKvar) * stepKvar : 0;
          if (!isClose(r.downstreamKvar, expDown)) {
            bad = `board ${r.boardId} downstreamKvar=${r.downstreamKvar}, expected=${expDown}`;
            break;
          }
          if (!isClose(r.requiredKvar, expReq) || !isClose(r.bankKvar, expBank)) {
            bad = `board ${r.boardId} req=${r.requiredKvar} (exp ${expReq}), bank=${r.bankKvar} (exp ${expBank})`;
            break;
          }
          if (r.demandKvar - r.downstreamKvar - r.switchedKvar < -1e-9) {
            bad = `board ${r.boardId} went leading: qAfter=${r.demandKvar - r.downstreamKvar - r.switchedKvar}`;
            break;
          }
        }
      }

      if (bad) {
        failures.push({
          size: projectComplexity(project),
          msg: `case #${tested}: ${bad} | plan=${JSON.stringify(plan)} | ${summarizeProject(project)}`
        });
      }
    }
    expect(tested).toBe(CASES);
    reportFailures(failures);
  });

  // 11b. Motor capacitors on boards with diversity
  it('a motor capacitor is cut only as far as needed to keep every board above it from going leading', () => {
    const rng = makeRng(1112);
    const failures: FailureRecord[] = [];
    let cut = 0;
    for (let i = 1; i <= CASES; i++) {
      const project = makeNetwork(rng, { withDiversity: true, existingCaps: 'none', forceMotor: true });
      // Mostly motors, so that the capacitors come close to the diversified demand.
      project.feeders = project.feeders.map((f) => (f.feedsBoardId || f.generation ? f : { ...f, loadType: 'motor', starter: 'DOL', powerFactor: Math.min(f.powerFactor, 0.8) }));
      project.studySettings = { pfTarget: 1 };
      const unit = 2.5;
      const res = planPfc(project, { ...PFC_DEFAULTS, strategy: 'individual', remainder: false, stepKvar: 25, minKw: 1 });
      const loads = res.rows.filter((r) => r.kind === 'load');
      const left = new Map(
        project.boards.map((b) => {
          const sub = independentSubtree(project, b.id);
          const taken = loads.filter((r) => sub.has(r.boardId)).reduce((s, r) => s + r.bankKvar * independentShare(project, r.boardId, b.id), 0);
          return [b.id, independentBoardPQ(project, b.id).q - taken];
        })
      );
      let bad = [...left].filter(([, q]) => q < -ABS_TOL).map(([id, q]) => `${id} went leading: ${q}`)[0] ?? '';
      for (const r of loads) {
        const full = Math.floor(r.requiredKvar / unit + 1e-9) * unit;
        if (bad || r.bankKvar >= full) continue;
        cut++;
        const above = project.boards.filter((b) => independentSubtree(project, b.id).has(r.boardId));
        const fits = above.every((b) => left.get(b.id)! - unit * independentShare(project, r.boardId, b.id) >= ABS_TOL);
        if (fits) bad = `${r.key} is ${r.bankKvar} kvar, but ${unit} kvar more would fit (needs ${full})`;
      }
      if (bad) failures.push({ size: projectComplexity(project), msg: `case #${i}: ${bad} | ${summarizeProject(project)}` });
    }
    expect(cut).toBeGreaterThan(CASES / 5);
    reportFailures(failures);
  });

  // 12. planPfc mains totals
  it('planPfc mains totals match installed banks in subtree, releasedKva, transformer loading, and totalKvar', () => {
    const rng = makeRng(112);
    const failures: FailureRecord[] = [];
    for (let i = 1; i <= CASES; i++) {
      const strategy = pick<PfcStrategy>(rng, ['central', 'group', 'individual']);
      const project = makeNetwork(rng, { withDiversity: rng() < 0.3, existingCaps: 'none' });
      const subBoards = project.boards.filter((b) => b.upstreamId).map((b) => b.id);
      const chosen = strategy === 'group' ? subBoards.filter(() => rng() < 0.5) : [];
      const plan: PfcPlan = {
        ...PFC_DEFAULTS,
        strategy,
        boards: chosen,
        remainder: rng() < 0.5,
        stepKvar: pick(rng, STEPS),
        minKw: Number(randRange(rng, 5, 30).toFixed(1))
      };
      const res = planPfc(project, plan);

      let bad = '';
      const expTotal = res.rows.reduce((s, r) => s + r.bankKvar, 0);
      if (!isClose(res.totalKvar, expTotal)) {
        bad = `totalKvar=${res.totalKvar}, expected=${expTotal}`;
      }
      if (!bad) {
        for (const m of res.mains) {
          const sub = independentSubtree(project, m.boardId);
          const expPlanned = res.rows.filter((r) => sub.has(r.boardId)).reduce((s, r) => s + r.bankKvar, 0);
          const expReleased = m.kvaBefore - m.kvaAfter;
          const b = project.boards.find((x) => x.id === m.boardId)!;
          const expLoadBefore = (m.kvaBefore / b.sourceKva!) * 100;
          const expLoadAfter = (m.kvaAfter / b.sourceKva!) * 100;

          if (
            !isClose(m.plannedKvar, expPlanned) ||
            !isClose(m.releasedKva, expReleased) ||
            !isClose(m.loadingBeforePct ?? NaN, expLoadBefore) ||
            !isClose(m.loadingAfterPct ?? NaN, expLoadAfter)
          ) {
            bad = `main ${m.boardId}: planned=${m.plannedKvar} (exp ${expPlanned}), rel=${m.releasedKva} (exp ${expReleased}), loadBefore=${m.loadingBeforePct} (exp ${expLoadBefore}), loadAfter=${m.loadingAfterPct} (exp ${expLoadAfter})`;
            break;
          }
        }
      }
      if (bad) {
        failures.push({
          size: projectComplexity(project),
          msg: `case #${i}: ${bad} | plan=${JSON.stringify(plan)} | ${summarizeProject(project)}`
        });
      }
    }
    reportFailures(failures);
  });

  // 13. Round-trip helper
  function runRoundTrip(
    seed: number,
    makeCase: (rng: () => number) => { project: Project; plan: PfcPlan }
  ): void {
    const rng = makeRng(seed);
    const failures: FailureRecord[] = [];
    let tested = 0;
    let attempt = 0;
    while (tested < CASES && attempt < CASES * 10) {
      attempt++;
      const { project, plan } = makeCase(rng);
      const targetPf = project.studySettings!.pfTarget!;
      const planRes = planPfc(project, plan);
      let near = false;
      for (const r of planRes.rows) {
        if (r.kind === 'board' && r.steps > 0) {
          const qNet = r.demandKvar - r.downstreamKvar;
          if (nearSwitchingBoundary(r.demandKw, qNet, r.bankKvar, r.steps, targetPf)) {
            near = true;
            break;
          }
        }
      }
      if (near) continue;
      tested++;

      const { project: after } = addPfcBanks(project, planRes);
      for (const m of planRes.mains) {
        const t = boardTotals(after, m.boardId);
        const actualKva = Math.hypot(t.demandKw, t.demandKvar);
        const actualPf = actualKva > 0 ? t.demandKw / actualKva : 1;
        if (!isClose(actualKva, m.kvaAfter, 1e-3, ABS_TOL) || !isClose(actualPf, m.pfAfter, 1e-3, ABS_TOL)) {
          failures.push({
            size: projectComplexity(project),
            msg: `case #${tested} main=${m.boardId}: promised=(kva:${m.kvaAfter.toFixed(3)}, pf:${m.pfAfter.toFixed(4)}), actual=(kva:${actualKva.toFixed(3)}, pf:${actualPf.toFixed(4)}, Q:${t.demandKvar.toFixed(3)}) | plan=${JSON.stringify(plan)} | ${summarizeProject(project)}`
          });
          break;
        }
      }
    }
    expect(tested).toBe(CASES);
    reportFailures(failures);
  }

  // 13a. Round trip: central without existing capacitors
  it('round trip (central, no existing capacitors): boardTotals matches planned kVA and PF on every main board', () => {
    runRoundTrip(1131, (rng) => {
      const project = makeNetwork(rng, { withDiversity: false, existingCaps: 'none' });
      const plan: PfcPlan = { ...PFC_DEFAULTS, strategy: 'central', boards: [], stepKvar: pick(rng, STEPS) };
      return { project, plan };
    });
  });

  // 13b. Round trip: group
  it('round trip (group): boardTotals matches planned kVA and PF on every main board', () => {
    runRoundTrip(1132, (rng) => {
      const project = makeNetwork(rng, { withDiversity: false, existingCaps: 'none', minSubBoards: 1 });
      const subBoards = project.boards.filter((b) => b.upstreamId).map((b) => b.id);
      const chosen = subBoards.filter(() => rng() < 0.6);
      if (chosen.length === 0) chosen.push(subBoards[0]);
      const plan: PfcPlan = { ...PFC_DEFAULTS, strategy: 'group', boards: chosen, remainder: rng() < 0.5, stepKvar: pick(rng, STEPS) };
      return { project, plan };
    });
  });

  // 13c. Round trip: individual
  it('round trip (individual): boardTotals matches planned kVA and PF on every main board', () => {
    runRoundTrip(1133, (rng) => {
      const project = makeNetwork(rng, { withDiversity: false, existingCaps: 'none', forceMotor: true });
      const plan: PfcPlan = {
        ...PFC_DEFAULTS,
        strategy: 'individual',
        boards: [],
        remainder: rng() < 0.5,
        stepKvar: pick(rng, STEPS),
        minKw: Number(randRange(rng, 5, 30).toFixed(1))
      };
      return { project, plan };
    });
  });

  // 13d. Round trip: with board diversity
  it('round trip (with board diversity): boardTotals matches planned kVA and PF on every main board', () => {
    runRoundTrip(1134, (rng) => {
      const strategy = pick<PfcStrategy>(rng, ['central', 'group', 'individual']);
      const project = makeNetwork(rng, { withDiversity: true, existingCaps: 'none', minSubBoards: strategy === 'group' ? 1 : 0 });
      const subBoards = project.boards.filter((b) => b.upstreamId).map((b) => b.id);
      const chosen = strategy === 'group' ? subBoards.filter(() => rng() < 0.6) : [];
      if (strategy === 'group' && chosen.length === 0 && subBoards.length > 0) chosen.push(subBoards[0]);
      const plan: PfcPlan = {
        ...PFC_DEFAULTS,
        strategy,
        boards: chosen,
        remainder: rng() < 0.5,
        stepKvar: pick(rng, STEPS),
        minKw: Number(randRange(rng, 5, 30).toFixed(1))
      };
      return { project, plan };
    });
  });

  // 13e. Round trip: with existing fixed capacitor
  it('round trip (with existing fixed capacitor): boardTotals matches planned kVA and PF on every main board', () => {
    runRoundTrip(1135, (rng) => {
      const strategy = pick<PfcStrategy>(rng, ['central', 'group', 'individual']);
      const project = makeNetwork(rng, { withDiversity: false, existingCaps: 'fixed', minSubBoards: strategy === 'group' ? 1 : 0 });
      const subBoards = project.boards.filter((b) => b.upstreamId).map((b) => b.id);
      const chosen = strategy === 'group' ? subBoards.filter(() => rng() < 0.6) : [];
      if (strategy === 'group' && chosen.length === 0 && subBoards.length > 0) chosen.push(subBoards[0]);
      const plan: PfcPlan = {
        ...PFC_DEFAULTS,
        strategy,
        boards: chosen,
        remainder: rng() < 0.5,
        stepKvar: pick(rng, STEPS),
        minKw: Number(randRange(rng, 5, 30).toFixed(1))
      };
      return { project, plan };
    });
  });

  // 13f. Round trip: with existing automatic bank
  it('round trip (with existing automatic bank): boardTotals matches planned kVA and PF on every main board', () => {
    runRoundTrip(1136, (rng) => {
      const strategy = pick<PfcStrategy>(rng, ['central', 'group', 'individual']);
      const project = makeNetwork(rng, { withDiversity: false, existingCaps: 'auto', minSubBoards: strategy === 'group' ? 1 : 0 });
      const subBoards = project.boards.filter((b) => b.upstreamId).map((b) => b.id);
      const chosen = strategy === 'group' ? subBoards.filter(() => rng() < 0.6) : [];
      if (strategy === 'group' && chosen.length === 0 && subBoards.length > 0) chosen.push(subBoards[0]);
      const plan: PfcPlan = {
        ...PFC_DEFAULTS,
        strategy,
        boards: chosen,
        remainder: rng() < 0.5,
        stepKvar: pick(rng, STEPS),
        minKw: Number(randRange(rng, 5, 30).toFixed(1))
      };
      return { project, plan };
    });
  });

  // 14. Re-planning after central plan reached target
  it('re-planning after a central plan that reached the target asks for 0 bankKvar on that main board', () => {
    const rng = makeRng(114);
    const failures: FailureRecord[] = [];
    let tested = 0;
    let attempt = 0;
    while (tested < CASES && attempt < CASES * 10) {
      attempt++;
      const project = makeNetwork(rng, { withDiversity: rng() < 0.3, existingCaps: 'none' });
      const plan: PfcPlan = { ...PFC_DEFAULTS, strategy: 'central', boards: [], stepKvar: pick(rng, STEPS) };
      const res1 = planPfc(project, plan);
      const reachedMains = res1.mains.filter((m) => m.pfAfter >= res1.pfTarget + BOUNDARY_TOL);
      if (reachedMains.length === 0) continue;
      tested++;

      const { project: after } = addPfcBanks(project, res1);
      const res2 = planPfc(after, plan);
      for (const m of reachedMains) {
        const row2 = res2.rows.find((r) => r.boardId === m.boardId);
        if (!row2 || row2.bankKvar !== 0) {
          failures.push({
            size: projectComplexity(project),
            msg: `case #${tested} main=${m.boardId}: pfAfter1=${m.pfAfter}, target=${res1.pfTarget}, bankKvar2=${row2?.bankKvar} | ${summarizeProject(project)}`
          });
          break;
        }
      }
    }
    expect(tested).toBe(CASES);
    reportFailures(failures);
  });

  // 15. addPfcBanks breaker, immutability, unique ids, and keys filter
  it('addPfcBanks sizes breaker >= 1.43 x bank current, leaves other feeders and boards unchanged, keeps ids unique, and honours keys', () => {
    const rng = makeRng(115);
    const ratings = breakerRatings();
    const maxBreaker = ratings[ratings.length - 1];
    const failures: FailureRecord[] = [];
    for (let i = 1; i <= CASES; i++) {
      const strategy = pick<PfcStrategy>(rng, ['central', 'group', 'individual']);
      const project = makeNetwork(rng, { withDiversity: false, existingCaps: 'none', minSubBoards: strategy === 'group' ? 1 : 0 });
      const subBoards = project.boards.filter((b) => b.upstreamId).map((b) => b.id);
      const chosen = strategy === 'group' ? subBoards.filter(() => rng() < 0.6) : [];
      const plan: PfcPlan = {
        ...PFC_DEFAULTS,
        strategy,
        boards: chosen,
        remainder: rng() < 0.5,
        stepKvar: pick(rng, STEPS),
        minKw: Number(randRange(rng, 5, 30).toFixed(1))
      };
      const origBoards = structuredClone(project.boards);
      const origFeeders = structuredClone(project.feeders);
      const origIds = new Set(origFeeders.map((f) => f.id));

      const res = planPfc(project, plan);
      const { project: after } = addPfcBanks(project, res);
      let bad = '';

      // Boards and existing feeders unchanged.
      if (JSON.stringify(after.boards) !== JSON.stringify(origBoards)) {
        bad = 'boards were modified';
      }
      if (!bad) {
        const afterById = new Map(after.feeders.map((f) => [f.id, f]));
        for (const f of origFeeders) {
          if (JSON.stringify(afterById.get(f.id)) !== JSON.stringify(f)) {
            bad = `existing feeder ${f.id} changed`;
            break;
          }
        }
      }
      // Unique ids across boards and feeders.
      if (!bad) {
        const allIds = [...after.boards.map((b) => b.id), ...after.feeders.map((f) => f.id)];
        if (new Set(allIds).size !== allIds.length) bad = 'duplicate ids after addPfcBanks';
      }
      // New capacitor feeders have breaker >= 1.43 x bank current.
      if (!bad) {
        for (const f of after.feeders) {
          if (origIds.has(f.id)) continue;
          const bankI = ((f.kvar ?? 0) * 1000) / (SQRT3 * project.voltageV);
          if (1.43 * bankI <= maxBreaker && f.breakerRatingA < 1.43 * bankI - REL_TOL) {
            bad = `cap feeder ${f.id} (${f.kvar} kvar) breaker=${f.breakerRatingA} < 1.43*${bankI.toFixed(2)}`;
            break;
          }
        }
      }
      // keys subset adds only those rows.
      if (!bad) {
        const positive = res.rows.filter((r) => r.bankKvar > 0);
        if (positive.length > 0) {
          const subset = positive.filter(() => rng() < 0.5).map((r) => r.key);
          if (subset.length === 0) subset.push(positive[0].key);
          const fresh = structuredClone(project);
          const { project: subAfter, added } = addPfcBanks(fresh, res, subset);
          const addedCount = subAfter.feeders.length - fresh.feeders.length;
          if (addedCount !== subset.length || added.length !== subset.length) {
            bad = `keys filter added ${addedCount} feeders (added.length=${added.length}), expected ${subset.length}`;
          }
        }
      }

      if (bad) {
        failures.push({
          size: projectComplexity(project),
          msg: `case #${i}: ${bad} | plan=${JSON.stringify(plan)} | ${summarizeProject(project)}`
        });
      }
    }
    reportFailures(failures);
  });

  // 16. sizePfc vs central planPfc (25 kvar steps) and achievable PF
  it('sizePfc matches central planPfc (25 kvar) requiredKvar and bankKvar and never reports an unachievable PF after', () => {
    const rng = makeRng(116);
    const failures: FailureRecord[] = [];
    let tested = 0;
    let attempt = 0;
    while (tested < CASES && attempt < CASES * 10) {
      attempt++;
      const project = makeNetwork(rng, { withDiversity: rng() < 0.3, existingCaps: 'none' });
      const targetPf = project.studySettings!.pfTarget!;
      const mains = project.boards.filter((b) => !b.upstreamId);

      let near = false;
      for (const m of mains) {
        const { p, q } = independentBoardPQ(project, m.id);
        if (nearNeedBoundary(p, q, 25, targetPf)) {
          near = true;
          break;
        }
        const req = Math.max(0, q - p * Math.tan(Math.acos(targetPf)));
        const bank = req > 0 ? Math.ceil(req / 25) * 25 : 0;
        const steps = bank > 0 ? Math.round(bank / 25) : 0;
        if (steps > 0 && nearSwitchingBoundary(p, q, bank, steps, targetPf)) {
          near = true;
          break;
        }
      }
      if (near) continue;
      tested++;

      const central = planPfc(project, { ...PFC_DEFAULTS, strategy: 'central', boards: [], stepKvar: 25 });
      for (const m of mains) {
        const s = sizePfc(project, m.id);
        const row = central.rows.find((r) => r.boardId === m.id)!;
        const steps = s.bankKvar > 0 ? Math.round(s.bankKvar / 25) : 0;
        const sw = steps > 0 ? bruteSwitchedKvar(s.demandKw, s.demandKvar, s.bankKvar, steps, s.pfTarget).kvar : 0;
        const qAfter = s.demandKvar - sw;
        const sAfter = Math.hypot(s.demandKw, qAfter);
        const maxAchievablePf = sAfter > 0 ? s.demandKw / sAfter : 1;

        if (!isClose(s.requiredKvar, row.requiredKvar) || !isClose(s.bankKvar, row.bankKvar) || s.pfAfter > maxAchievablePf + REL_TOL) {
          failures.push({
            size: projectComplexity(project),
            msg: `case #${tested} main=${m.id}: sizePfc={req:${s.requiredKvar},bank:${s.bankKvar},pfAfter:${s.pfAfter}}, central={req:${row.requiredKvar},bank:${row.bankKvar}}, brutePfAfter=${maxAchievablePf} | ${summarizeProject(project)}`
          });
          break;
        }
      }
    }
    expect(tested).toBe(CASES);
    reportFailures(failures);
  });

  // 17. Harmonics and auto detuning
  it('harmonicShare matches the independent non-linear share and auto detuning is 7% iff harmonicShare >= 25%', () => {
    const rng = makeRng(117);
    const failures: FailureRecord[] = [];
    let tested = 0;
    let attempt = 0;
    while (tested < CASES && attempt < CASES * 10) {
      attempt++;
      const project = makeNetwork(rng, { withDiversity: false, existingCaps: rng() < 0.3 ? 'mixed' : 'none' });
      const mains = project.boards.filter((b) => !b.upstreamId);

      const expectedByMain = new Map<string, number>();
      let near = false;
      for (const m of mains) {
        const sub = independentSubtree(project, m.id);
        let all = 0;
        let nl = 0;
        for (const f of project.feeders) {
          if (!sub.has(f.boardId) || f.feedsBoardId || f.generation || f.kvar || f.loadType === 'capacitor') continue;
          const kw = f.standbyUnit || f.fireOnly ? 0 : f.loadKw * f.demandFactor;
          all += kw;
          if (f.starter === 'VFD' || f.loadType === 'it' || f.loadType === 'ev') nl += kw;
          else if (f.loadType === 'lighting') nl += kw * 0.5;
        }
        const share = all > 0 ? nl / all : 0;
        if (Math.abs(share - 0.25) <= BOUNDARY_TOL) {
          near = true;
          break;
        }
        expectedByMain.set(m.id, share);
      }
      if (near) continue;
      tested++;

      const res = planPfc(project, { ...PFC_DEFAULTS, strategy: 'central', boards: [], detuning: 'auto' });
      for (const m of mains) {
        const sub = independentSubtree(project, m.id);
        const expShare = expectedByMain.get(m.id)!;
        const actShare = harmonicShare(project, sub);
        const row = res.rows.find((r) => r.boardId === m.id)!;
        const expDetuned = expShare >= 0.25 ? 7 : 0;
        if (!isClose(actShare, expShare) || row.detunedPct !== expDetuned) {
          failures.push({
            size: projectComplexity(project),
            msg: `case #${tested} main=${m.id}: share=${actShare} (exp ${expShare}), detunedPct=${row.detunedPct} (exp ${expDetuned}) | ${summarizeProject(project)}`
          });
          break;
        }
      }
    }
    expect(tested).toBe(CASES);
    reportFailures(failures);
  });

  // 18. Bad input: NaN, zero or negative
  it('bad inputs (NaN, zero, negative kW, PF, voltage, step, target) give finite results and never a negative bank', () => {
    const rng = makeRng(118);
    const badNums = [NaN, -100, -1, 0, 0.001, 0.5, 0.95, 2, 100];
    const failures: FailureRecord[] = [];

    for (let i = 1; i <= CASES; i++) {
      const kw = pick(rng, badNums);
      const pf = pick(rng, badNums);
      const v = pick(rng, badNums);
      const step = pick(rng, badNums);
      const target = pick(rng, badNums);
      const bank = pick(rng, badNums);
      const q = pick(rng, badNums);
      const steps = pick(rng, badNums);

      // switchedKvar
      const sw = switchedKvar(kw, q, bank, steps, target);
      if (!Number.isFinite(sw) || sw < 0) {
        failures.push({
          size: i,
          msg: `case #${i} switchedKvar(${kw}, ${q}, ${bank}, ${steps}, ${target}) -> ${sw}`
        });
        continue;
      }

      // calcPfc
      const mode = pick(rng, MODES);
      const calcIn: PfcCalcInput = {
        mode,
        kw,
        kva: kw,
        currentA: kw,
        pf,
        kwh: kw,
        kvarh: q,
        hours: step,
        loads: [{ name: 'Bad', kw, pf, qty: pick(rng, badNums) }],
        voltageV: v,
        targetPf: target,
        stepKvar: step,
        harmonics: pick(rng, HARMONICS)
      };
      const c = calcPfc(calcIn);
      const calcNums = [
        c.p, c.q1, c.s1, c.pf1, c.i1, c.requiredKvar, c.bankKvar, c.steps, c.stepKvar,
        c.activeSteps, c.activeKvar, c.q2, c.s2, c.pf2, c.i2, c.releasedKva, c.lossReductionPct,
        c.capVoltageV, c.bankCurrentA
      ];
      if (!calcNums.every(Number.isFinite) || c.bankKvar < 0 || c.requiredKvar < 0 || c.activeKvar < 0) {
        failures.push({
          size: i,
          msg: `case #${i} calcPfc(${JSON.stringify(calcIn)}) -> non-finite or negative bank: bank=${c.bankKvar}, req=${c.requiredKvar}, p=${c.p}, q1=${c.q1}, pf2=${c.pf2}`
        });
        continue;
      }

      // planPfc
      const project: Project = {
        id: `bad-${i}`,
        name: 'Bad',
        voltageV: v,
        frequencyHz: 50,
        ambientC: 45,
        vdLimitPct: 4,
        studySettings: { pfTarget: target },
        boards: [{ id: 'MDB-1', name: 'MDB-1', kind: 'MDB', sourceKva: 500, sourceImpedancePct: 5 }],
        feeders: [
          {
            id: 'F-1',
            boardId: 'MDB-1',
            name: 'Bad load',
            loadKw: kw,
            demandFactor: pick(rng, badNums),
            powerFactor: pf,
            lengthM: 20,
            cableCsaMm2: 25,
            cores: 4,
            breakerRatingA: 100,
            breakerIcuKa: 25,
            loadType: 'motor'
          }
        ],
        updatedAt: '2026-01-01T00:00:00.000Z'
      };
      const pRes = planPfc(project, { ...PFC_DEFAULTS, strategy: pick(rng, ['central', 'individual']), stepKvar: step, minKw: pick(rng, badNums) });
      const badRow = pRes.rows.find(
        (r) =>
          ![
            r.demandKw, r.demandKvar, r.requiredKvar, r.bankKvar, r.switchedKvar,
            r.pfBefore, r.pfAfter, r.kvaBefore, r.kvaAfter, r.currentBeforeA, r.currentAfterA,
            r.harmonicPct, r.detunedPct, r.capVoltageV, r.bankCurrentA
          ].every(Number.isFinite) ||
          r.bankKvar < 0 ||
          r.requiredKvar < 0 ||
          r.switchedKvar < 0
      );
      const badMain = pRes.mains.find(
        (m) =>
          ![m.demandKw, m.pfBefore, m.pfAfter, m.kvaBefore, m.kvaAfter, m.releasedKva, m.plannedKvar, m.switchedKvar].every(Number.isFinite) ||
          m.plannedKvar < 0
      );
      if (badRow || badMain || !Number.isFinite(pRes.totalKvar) || pRes.totalKvar < 0) {
        failures.push({
          size: i,
          msg: `case #${i} planPfc(kw=${kw}, pf=${pf}, v=${v}, step=${step}, target=${target}) -> totalKvar=${pRes.totalKvar}, badRow=${JSON.stringify(badRow)}, badMain=${JSON.stringify(badMain)}`
        });
      }
    }
    reportFailures(failures);
  });
});
