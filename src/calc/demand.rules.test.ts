import { describe, expect, it } from 'vitest';
import { boardDemandKw, designCurrentA } from './electrical';
import { boardPhaseKw, boardPhasePQ } from './loadSchedule';
import { connectedPhaseKw, panelSummary, runningPhaseKw } from './panelDemand';
import { phaseBalance } from './phaseBalance';
import { boardTotals } from './summary';
import type { Board, Feeder, Project } from '../types';

const CASES = 500;
const REL_TOL = 1e-9;
const ABS_TOL = 1e-9;
const SQRT3 = Math.sqrt(3);
const PHASES = ['R', 'Y', 'B'] as const;

type Phase = (typeof PHASES)[number];

interface PhasePQVal {
  p: number;
  q: number;
}

interface IndepBoard {
  demandKw: number;
  demandKvar: number;
  connectedKw: number;
  generationKw: number;
  phase: Record<Phase, PhasePQVal>;
  connectedPhase: Record<Phase, number>;
  runningPhase: Record<Phase, number>;
}

interface BoardSpec {
  id: string;
  upstreamId?: string;
  mdDemandFactor?: number;
  existing?: Board['existing'];
}

interface CircuitSpec {
  id: string;
  boardId: string;
  feedsBoardId?: string;
  loadKw: number;
  demandFactor: number;
  powerFactor: number;
  cores: 2 | 4;
  phase?: Phase;
  generation?: true;
  standbyUnit?: true;
  fireOnly?: true;
  existing?: true;
  kvar?: number;
  capSteps?: number;
}

interface NetworkSpec {
  voltageV: number;
  panelDiversityInIb: boolean;
  fireMode?: true;
  projectMdDemandFactor?: number;
  pfTarget?: number;
  boards: BoardSpec[];
  circuits: CircuitSpec[];
}

interface RandOpts {
  allowGen?: boolean;
  allowStandby?: boolean;
  allowFire?: boolean;
  forceDiversity?: boolean;
  noDiversity?: boolean;
  onlyThreePhase?: boolean;
  allowProjectDf?: boolean;
  minAlwaysLoad?: boolean;
}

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

function shuffle<T>(rng: () => number, items: readonly T[]): T[] {
  const out = [...items];
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
}

function randCircuitSpec(rng: () => number, id: string, boardId: string, opts: RandOpts): CircuitSpec {
  const cores: 2 | 4 = opts.onlyThreePhase ? 4 : rng() < 0.5 ? 4 : 2;
  const phase: Phase | undefined = cores === 2 && rng() < 0.75 ? pick(rng, PHASES) : undefined;
  const allowGen = opts.allowGen ?? true;
  const allowStandby = opts.allowStandby ?? true;
  const allowFire = opts.allowFire ?? true;

  let generation: true | undefined;
  let standbyUnit: true | undefined;
  let fireOnly: true | undefined;
  const roll = rng();
  if (allowGen && roll < 0.15) generation = true;
  else if (allowStandby && roll < 0.3) standbyUnit = true;
  else if (allowFire && roll < 0.45) fireOnly = true;

  return {
    id,
    boardId,
    loadKw: randRange(rng, 0.1, 200),
    demandFactor: randRange(rng, 0, 1),
    powerFactor: randRange(rng, 0.6, 1),
    cores,
    ...(phase !== undefined ? { phase } : {}),
    ...(generation ? { generation } : {}),
    ...(standbyUnit ? { standbyUnit } : {}),
    ...(fireOnly ? { fireOnly } : {})
  };
}

function randNetwork(rng: () => number, opts: RandOpts = {}): NetworkSpec {
  const boardCount = randInt(rng, 3, 7);
  const panelDiversityInIb = opts.noDiversity ? false : opts.forceDiversity ? true : rng() < 0.5;
  const projectMdDemandFactor = opts.allowProjectDf && rng() < 0.4 ? randRange(rng, 0.3, 1) : undefined;

  const depths = new Map<string, number>([['MDB', 0]]);
  const boards: BoardSpec[] = [
    {
      id: 'MDB',
      ...(rng() < 0.5 ? { mdDemandFactor: randRange(rng, 0.3, 1) } : {})
    }
  ];
  const circuits: CircuitSpec[] = [];
  let seq = 1;

  for (let i = 1; i < boardCount; i++) {
    const eligible = boards.filter((b) => (depths.get(b.id) ?? 0) < 3);
    const parent = pick(rng, eligible);
    const id = `B${i}`;
    depths.set(id, (depths.get(parent.id) ?? 0) + 1);
    boards.push({
      id,
      upstreamId: parent.id,
      ...(rng() < 0.5 ? { mdDemandFactor: randRange(rng, 0.3, 1) } : {})
    });
    // Incomer feeder with random placeholder load/DF/PF that must never count.
    circuits.push({
      id: `INC-${id}`,
      boardId: parent.id,
      feedsBoardId: id,
      loadKw: randRange(rng, 0.1, 200),
      demandFactor: randRange(rng, 0, 1),
      powerFactor: randRange(rng, 0.6, 1),
      cores: 4
    });
  }

  for (const b of boards) {
    const count = randInt(rng, 0, 6);
    for (let j = 0; j < count; j++) {
      circuits.push(randCircuitSpec(rng, `C${seq++}`, b.id, opts));
    }
  }

  if (opts.minAlwaysLoad && !circuits.some((c) => !c.feedsBoardId && !c.generation && !c.standbyUnit && !c.fireOnly)) {
    const targetBoard = pick(rng, boards);
    circuits.push(randCircuitSpec(rng, `C${seq++}`, targetBoard.id, { ...opts, allowGen: false, allowStandby: false, allowFire: false }));
  }

  return {
    voltageV: randRange(rng, 380, 415),
    panelDiversityInIb,
    ...(projectMdDemandFactor !== undefined ? { projectMdDemandFactor } : {}),
    boards,
    circuits
  };
}

// Fresh project object per case/variation so per-project memoisation never leaks.
function buildProject(spec: NetworkSpec): Project {
  const boards: Board[] = spec.boards.map((b) => ({
    id: b.id,
    name: b.id,
    ...(b.id === 'MDB' ? { sourceKva: 1000, sourceImpedancePct: 6 } : {}),
    ...(b.upstreamId !== undefined ? { upstreamId: b.upstreamId } : {}),
    ...(b.mdDemandFactor !== undefined ? { mdDemandFactor: b.mdDemandFactor } : {}),
    ...(b.existing !== undefined ? { existing: { ...b.existing } } : {})
  }));

  const feeders: Feeder[] = spec.circuits.map((c) => ({
    id: c.id,
    boardId: c.boardId,
    name: c.id,
    ...(c.feedsBoardId !== undefined ? { feedsBoardId: c.feedsBoardId } : {}),
    loadKw: c.loadKw,
    demandFactor: c.demandFactor,
    powerFactor: c.powerFactor,
    lengthM: 20,
    cableCsaMm2: 35,
    cores: c.cores,
    ...(c.phase !== undefined ? { phase: c.phase } : {}),
    breakerRatingA: 200,
    breakerIcuKa: 36,
    ...(c.generation ? { generation: true } : {}),
    ...(c.standbyUnit ? { standbyUnit: true } : {}),
    ...(c.fireOnly ? { fireOnly: true } : {}),
    ...(c.existing ? { existing: true } : {}),
    ...(c.kvar !== undefined ? { kvar: c.kvar } : {}),
    ...(c.capSteps !== undefined ? { capSteps: c.capSteps } : {})
  }));

  return {
    name: 'DemandRuleTest',
    voltageV: spec.voltageV,
    frequencyHz: 50,
    ambientC: 40,
    vdLimitPct: 4,
    updatedAt: '',
    panelDiversityInIb: spec.panelDiversityInIb,
    ...(spec.fireMode ? { fireMode: true } : {}),
    ...(spec.projectMdDemandFactor !== undefined ? { info: { mdDemandFactor: spec.projectMdDemandFactor } } : {}),
    ...(spec.pfTarget !== undefined ? { studySettings: { pfTarget: spec.pfTarget } } : {}),
    boards,
    feeders
  };
}

// Independent recursive walk over feeders (no app calculation functions called).
function indepDiv(project: Project, board: Board | undefined): number {
  const df = board?.mdDemandFactor;
  return project.panelDiversityInIb && df !== undefined && Number.isFinite(df) && df > 0 ? df : 1;
}

function indepRecordedPQ(project: Project, board: Board | undefined): PhasePQVal | undefined {
  const e = board?.existing;
  if (!e) return undefined;
  const baseKva =
    e.recordedKva !== undefined
      ? e.recordedKva
      : e.recordedA !== undefined
        ? (SQRT3 * project.voltageV * e.recordedA) / 1000
        : undefined;
  if (baseKva === undefined || baseKva <= 0) return undefined;
  const kva = baseKva * (1 + (e.marginPct ?? 0) / 100);
  const pf = e.powerFactor ?? 0.9;
  return { p: kva * pf, q: kva * Math.sin(Math.acos(pf)) };
}

function indepBoard(project: Project, boardId: string, covered = false): IndepBoard {
  const board = project.boards.find((b) => b.id === boardId);
  const rec = !covered ? indepRecordedPQ(project, board) : undefined;
  const cov = covered || !!rec;

  const phase: Record<Phase, PhasePQVal> = {
    R: { p: (rec?.p ?? 0) / 3, q: (rec?.q ?? 0) / 3 },
    Y: { p: (rec?.p ?? 0) / 3, q: (rec?.q ?? 0) / 3 },
    B: { p: (rec?.p ?? 0) / 3, q: (rec?.q ?? 0) / 3 }
  };
  const connectedPhase: Record<Phase, number> = {
    R: (rec?.p ?? 0) / 3,
    Y: (rec?.p ?? 0) / 3,
    B: (rec?.p ?? 0) / 3
  };
  const runningPhase: Record<Phase, number> = {
    R: (rec?.p ?? 0) / 3,
    Y: (rec?.p ?? 0) / 3,
    B: (rec?.p ?? 0) / 3
  };
  let generationKw = 0;

  for (const f of project.feeders) {
    if (f.boardId !== boardId) continue;
    if (f.feedsBoardId) {
      const sub = indepBoard(project, f.feedsBoardId, cov);
      for (const ph of PHASES) {
        phase[ph].p += sub.phase[ph].p;
        phase[ph].q += sub.phase[ph].q;
        connectedPhase[ph] += sub.connectedPhase[ph];
        runningPhase[ph] += sub.runningPhase[ph];
      }
      generationKw += sub.generationKw;
      continue;
    }
    if (cov && f.existing) continue;
    if (f.kvar) continue;
    if (f.generation) {
      generationKw += f.loadKw * f.demandFactor;
      continue;
    }
    const isAlways = !f.standbyUnit && !f.fireOnly;
    const kw = isAlways ? f.loadKw * f.demandFactor : 0;
    const kvar = kw * Math.tan(Math.acos(f.powerFactor));

    if (f.cores === 2 && f.phase && f.phase !== 'RYB') {
      phase[f.phase].p += kw;
      phase[f.phase].q += kvar;
      connectedPhase[f.phase] += f.loadKw;
      if (isAlways) runningPhase[f.phase] += f.loadKw;
    } else {
      for (const ph of PHASES) {
        phase[ph].p += kw / 3;
        phase[ph].q += kvar / 3;
        connectedPhase[ph] += f.loadKw / 3;
        if (isAlways) runningPhase[ph] += f.loadKw / 3;
      }
    }
  }

  const div = indepDiv(project, board);
  for (const ph of PHASES) {
    phase[ph].p *= div;
    phase[ph].q *= div;
  }

  return {
    demandKw: phase.R.p + phase.Y.p + phase.B.p,
    demandKvar: phase.R.q + phase.Y.q + phase.B.q,
    connectedKw: connectedPhase.R + connectedPhase.Y + connectedPhase.B,
    generationKw,
    phase,
    connectedPhase,
    runningPhase
  };
}

function indepFirePhasePQ(project: Project, boardId: string): Record<Phase, PhasePQVal> {
  const out: Record<Phase, PhasePQVal> = {
    R: { p: 0, q: 0 },
    Y: { p: 0, q: 0 },
    B: { p: 0, q: 0 }
  };
  const visit = (id: string) => {
    for (const f of project.feeders) {
      if (f.boardId !== id) continue;
      if (f.feedsBoardId) {
        visit(f.feedsBoardId);
        continue;
      }
      if (f.generation || f.kvar || !f.fireOnly) continue;
      const p = f.loadKw;
      const q = p * Math.tan(Math.acos(f.powerFactor));
      if (f.cores === 2 && f.phase && f.phase !== 'RYB') {
        out[f.phase].p += p;
        out[f.phase].q += q;
      } else {
        for (const ph of PHASES) {
          out[ph].p += p / 3;
          out[ph].q += q / 3;
        }
      }
    }
  };
  visit(boardId);
  return out;
}

function ancestorsOf(boards: readonly Board[], startId: string): string[] {
  const byId = new Map(boards.map((b) => [b.id, b]));
  const chain: string[] = [];
  let cur: string | undefined = startId;
  while (cur) {
    chain.push(cur);
    cur = byId.get(cur)?.upstreamId;
  }
  return chain;
}

function subtreeIds(project: Project, boardId: string): Set<string> {
  const ids = new Set<string>([boardId]);
  const stack = [boardId];
  while (stack.length) {
    const id = stack.pop()!;
    for (const f of project.feeders) {
      if (f.boardId === id && f.feedsBoardId && !ids.has(f.feedsBoardId)) {
        ids.add(f.feedsBoardId);
        stack.push(f.feedsBoardId);
      }
    }
  }
  return ids;
}

function tolOf(a: number, b: number): number {
  return Math.max(ABS_TOL, REL_TOL * Math.max(Math.abs(a), Math.abs(b)));
}

function expectClose(actual: number, expected: number, msg: string): void {
  expect(
    Math.abs(actual - expected) <= tolOf(actual, expected),
    `${msg}: actual=${actual}, expected=${expected}`
  ).toBe(true);
}

function expectNeverLower(a: number, b: number, msg: string): void {
  expect(a >= b - tolOf(a, b), `${msg}: expected ${a} >= ${b}`).toBe(true);
}

function expectNeverHigher(a: number, b: number, msg: string): void {
  expect(a <= b + tolOf(a, b), `${msg}: expected ${a} <= ${b}`).toBe(true);
}

function fmtCase(caseNo: number, label: string, input: unknown): string {
  return `case #${caseNo} (${label}) inputs=${JSON.stringify(input)}`;
}

describe('maximum demand, phase loads and incomer current rules', () => {
  it('matches independent board totals and keeps generation separate from load and diversity', () => {
    const rng = makeRng(1001);
    for (let i = 1; i <= CASES; i++) {
      const spec = randNetwork(rng);
      const project = buildProject(spec);
      for (const b of project.boards) {
        const actual = boardTotals(project, b.id);
        const indep = indepBoard(project, b.id);
        const msg = fmtCase(i, `board=${b.id}`, spec);

        expectClose(actual.demandKw, indep.demandKw, `${msg} [demandKw]`);
        expectClose(actual.demandKvar, indep.demandKvar, `${msg} [demandKvar]`);
        expectClose(actual.connectedKw, indep.connectedKw, `${msg} [connectedKw]`);
        expectClose(actual.generationKw, indep.generationKw, `${msg} [generationKw]`);
      }
    }
  });

  it('gives the same demand across boardDemandKw, boardTotals, boardPhaseKw and boardPhasePQ', () => {
    const rng = makeRng(2002);
    for (let i = 1; i <= CASES; i++) {
      const spec = randNetwork(rng);
      const project = buildProject(spec);
      for (const b of project.boards) {
        const totals = boardTotals(project, b.id);
        const demand = boardDemandKw(project, b.id);
        const phaseKw = boardPhaseKw(project, b.id);
        const phasePq = boardPhasePQ(project, b.id, new Set(), false, true);
        const sumPhaseKw = phaseKw.R + phaseKw.Y + phaseKw.B;
        const sumPhaseP = phasePq.R.p + phasePq.Y.p + phasePq.B.p;
        const sumPhaseQ = phasePq.R.q + phasePq.Y.q + phasePq.B.q;
        const msg = fmtCase(i, `board=${b.id}`, spec);

        expectClose(demand, totals.demandKw, `${msg} [boardDemandKw vs boardTotals]`);
        expectClose(sumPhaseKw, totals.demandKw, `${msg} [boardPhaseKw sum vs boardTotals]`);
        expectClose(sumPhaseP, totals.demandKw, `${msg} [boardPhasePQ P sum vs boardTotals]`);
        expectClose(sumPhaseQ, totals.demandKvar, `${msg} [boardPhasePQ Q sum vs demandKvar]`);
      }
    }
  });

  it('matches independent phase real and reactive power on R, Y and B', () => {
    const rng = makeRng(3003);
    for (let i = 1; i <= CASES; i++) {
      const spec = randNetwork(rng);
      const project = buildProject(spec);
      for (const b of project.boards) {
        const indep = indepBoard(project, b.id);
        const phaseKw = boardPhaseKw(project, b.id);
        const phasePq = boardPhasePQ(project, b.id, new Set(), false, true);
        const msg = fmtCase(i, `board=${b.id}`, spec);

        for (const ph of PHASES) {
          expectClose(phaseKw[ph], indep.phase[ph].p, `${msg} [boardPhaseKw.${ph}]`);
          expectClose(phasePq[ph].p, indep.phase[ph].p, `${msg} [boardPhasePQ.${ph}.p]`);
          expectClose(phasePq[ph].q, indep.phase[ph].q, `${msg} [boardPhasePQ.${ph}.q]`);
        }
      }
    }
  });

  it('applies standby and fire-only duty rules and counts fire-only loads in full in fire mode', () => {
    const rng = makeRng(4004);
    for (let i = 1; i <= CASES; i++) {
      const spec = randNetwork(rng, { minAlwaysLoad: true });
      const candidates = spec.circuits.filter((c) => !c.feedsBoardId && !c.generation && !c.standbyUnit && !c.fireOnly);
      const target = pick(rng, candidates);

      const baseProject = buildProject(spec);
      const standbySpec: NetworkSpec = {
        ...spec,
        circuits: spec.circuits.map((c) => (c.id === target.id ? { ...c, standbyUnit: true } : c))
      };
      const fireOnlySpec: NetworkSpec = {
        ...spec,
        circuits: spec.circuits.map((c) => (c.id === target.id ? { ...c, fireOnly: true } : c))
      };
      const fireModeSpec: NetworkSpec = { ...fireOnlySpec, fireMode: true };

      const standbyProject = buildProject(standbySpec);
      const fireOnlyProject = buildProject(fireOnlySpec);
      const fireModeProject = buildProject(fireModeSpec);

      const chain = ancestorsOf(baseProject.boards, target.boardId);
      const boardById = new Map(baseProject.boards.map((b) => [b.id, b]));
      const cumDiv = new Map<string, number>();
      let prod = 1;
      for (const id of chain) {
        prod *= indepDiv(baseProject, boardById.get(id));
        cumDiv.set(id, prod);
      }
      const targetKw = target.loadKw * target.demandFactor;

      for (const b of baseProject.boards) {
        const baseTotals = boardTotals(baseProject, b.id);
        const sbTotals = boardTotals(standbyProject, b.id);
        const foTotals = boardTotals(fireOnlyProject, b.id);
        const drop = cumDiv.has(b.id) ? targetKw * cumDiv.get(b.id)! : 0;
        const msg = fmtCase(i, `target=${target.id}, board=${b.id}`, spec);

        expectClose(sbTotals.demandKw, baseTotals.demandKw - drop, `${msg} [standby demandKw]`);
        expectClose(sbTotals.connectedKw, baseTotals.connectedKw, `${msg} [standby connectedKw]`);
        expectClose(foTotals.demandKw, baseTotals.demandKw - drop, `${msg} [fireOnly demandKw]`);
        expectClose(foTotals.connectedKw, baseTotals.connectedKw, `${msg} [fireOnly connectedKw]`);

        // In fire mode, each fire-only unit counts at full loadKw with no demand or diversity factor.
        const indepNormal = indepBoard(fireOnlyProject, b.id);
        const indepFire = indepFirePhasePQ(fireModeProject, b.id);
        const fireP = indepFire.R.p + indepFire.Y.p + indepFire.B.p;
        const fireQ = indepFire.R.q + indepFire.Y.q + indepFire.B.q;
        const fmTotals = boardTotals(fireModeProject, b.id);
        const fmDemand = boardDemandKw(fireModeProject, b.id);
        const fmPhaseKw = boardPhaseKw(fireModeProject, b.id);
        const fmPhasePq = boardPhasePQ(fireModeProject, b.id, new Set(), false, true);

        expectClose(fmTotals.demandKw, indepNormal.demandKw + fireP, `${msg} [fireMode demandKw]`);
        expectClose(fmTotals.demandKvar, indepNormal.demandKvar + fireQ, `${msg} [fireMode demandKvar]`);
        expectClose(fmDemand, indepNormal.demandKw + fireP, `${msg} [fireMode boardDemandKw]`);
        for (const ph of PHASES) {
          expectClose(fmPhaseKw[ph], indepNormal.phase[ph].p + indepFire[ph].p, `${msg} [fireMode boardPhaseKw.${ph}]`);
          expectClose(fmPhasePq[ph].p, indepNormal.phase[ph].p + indepFire[ph].p, `${msg} [fireMode boardPhasePQ.${ph}.p]`);
          expectClose(fmPhasePq[ph].q, indepNormal.phase[ph].q + indepFire[ph].q, `${msg} [fireMode boardPhasePQ.${ph}.q]`);
        }
      }
    }
  });

  it('matches independent connected and running phase loads and keeps demand within connected load', () => {
    const rng = makeRng(5005);
    for (let i = 1; i <= CASES; i++) {
      const spec = randNetwork(rng);
      const project = buildProject(spec);
      for (const b of project.boards) {
        const indep = indepBoard(project, b.id);
        const conn = connectedPhaseKw(project, b.id);
        const run = runningPhaseKw(project, b.id);
        const summary = panelSummary(project, b);
        const totals = boardTotals(project, b.id);
        const msg = fmtCase(i, `board=${b.id}`, spec);

        for (const ph of PHASES) {
          expectClose(conn[ph], indep.connectedPhase[ph], `${msg} [connectedPhaseKw.${ph}]`);
          expectClose(run[ph], indep.runningPhase[ph], `${msg} [runningPhaseKw.${ph}]`);
        }
        expectClose(summary.tclKw, conn.R + conn.Y + conn.B, `${msg} [panelSummary.tclKw]`);
        expectNeverHigher(totals.demandKw, totals.connectedKw, `${msg} [demandKw <= connectedKw]`);
      }
    }
  });

  it('computes panel summary demand factor and maximum demand load from board, project or derived factor', () => {
    const rng = makeRng(6006);
    for (let i = 1; i <= CASES; i++) {
      const spec = randNetwork(rng, {
        allowStandby: false,
        allowFire: false,
        noDiversity: true,
        allowProjectDf: true
      });
      const project = buildProject(spec);
      for (const b of project.boards) {
        const indep = indepBoard(project, b.id);
        const summary = panelSummary(project, b);
        const expectedDf =
          b.mdDemandFactor !== undefined
            ? b.mdDemandFactor
            : project.info?.mdDemandFactor !== undefined
              ? project.info.mdDemandFactor
              : indep.connectedKw > 0
                ? Math.round(Math.min(1, indep.demandKw / indep.connectedKw) * 100) / 100
                : 1;
        const msg = fmtCase(i, `board=${b.id}`, spec);

        expectClose(summary.tclKw, indep.connectedKw, `${msg} [tclKw]`);
        expectClose(summary.df, expectedDf, `${msg} [df]`);
        expectClose(summary.mdlKw, summary.tclKw * expectedDf, `${msg} [mdlKw]`);
      }
    }
  });

  it('applies recorded existing demand in kVA or A and avoids double-counting covered existing circuits', () => {
    const rng = makeRng(7007);
    for (let i = 1; i <= CASES; i++) {
      const base = randNetwork(rng);
      const recBoard = pick(rng, base.boards);
      const useAmps = rng() < 0.5;
      const powerFactor = rng() < 0.7 ? randRange(rng, 0.7, 1) : undefined;
      const marginPct = rng() < 0.7 ? randRange(rng, 0, 30) : undefined;
      const existingData: Board['existing'] = {
        ...(useAmps ? { recordedA: randRange(rng, 20, 800) } : { recordedKva: randRange(rng, 10, 500) }),
        ...(powerFactor !== undefined ? { powerFactor } : {}),
        ...(marginPct !== undefined ? { marginPct } : {})
      };

      const spec: NetworkSpec = {
        ...base,
        boards: base.boards.map((b) => (b.id === recBoard.id ? { ...b, existing: existingData } : b)),
        circuits: base.circuits.map((c) => (!c.feedsBoardId && rng() < 0.5 ? { ...c, existing: true } : c))
      };
      const project = buildProject(spec);
      const checkIds = ancestorsOf(project.boards, recBoard.id);

      for (const id of checkIds) {
        const indep = indepBoard(project, id);
        const totals = boardTotals(project, id);
        const demand = boardDemandKw(project, id);
        const phaseKw = boardPhaseKw(project, id);
        const msg = fmtCase(i, `recBoard=${recBoard.id}, board=${id}, useAmps=${useAmps}`, spec);

        expectClose(totals.demandKw, indep.demandKw, `${msg} [boardTotals.demandKw]`);
        expectClose(totals.demandKvar, indep.demandKvar, `${msg} [boardTotals.demandKvar]`);
        expectClose(totals.connectedKw, indep.connectedKw, `${msg} [boardTotals.connectedKw]`);
        expectClose(demand, indep.demandKw, `${msg} [boardDemandKw]`);
        for (const ph of PHASES) {
          expectClose(phaseKw[ph], indep.phase[ph].p, `${msg} [boardPhaseKw.${ph}]`);
        }
      }
    }
  });

  it('computes circuit design current for 4-core and 2-core loads and full load for standby or fire-only units', () => {
    const rng = makeRng(8008);
    for (let i = 1; i <= CASES; i++) {
      const spec = randNetwork(rng);
      const project = buildProject(spec);
      const u = project.voltageV;
      const u0 = u / SQRT3;

      for (const f of project.feeders) {
        if (f.feedsBoardId || f.generation || f.kvar) continue;
        const pW = (f.standbyUnit || f.fireOnly ? f.loadKw : f.loadKw * f.demandFactor) * 1000;
        const expected = f.cores >= 3 ? pW / (SQRT3 * u * f.powerFactor) : pW / (u0 * f.powerFactor);
        const actual = designCurrentA(f, project);
        const msg = fmtCase(i, `feeder=${f.id}`, spec);

        expectClose(actual, expected, `${msg} [designCurrentA]`);
      }
    }
  });

  it('computes incomer design current from the heaviest downstream phase and ignores incomer placeholders', () => {
    const rng = makeRng(9009);
    for (let i = 1; i <= CASES; i++) {
      const spec = randNetwork(rng, { allowGen: false, allowStandby: false, allowFire: false });
      const project = buildProject(spec);
      const altSpec: NetworkSpec = {
        ...spec,
        circuits: spec.circuits.map((c) =>
          c.feedsBoardId
            ? { ...c, loadKw: randRange(rng, 0.1, 200), demandFactor: randRange(rng, 0, 1), powerFactor: randRange(rng, 0.6, 1) }
            : c
        )
      };
      const altProject = buildProject(altSpec);
      const u0 = project.voltageV / SQRT3;

      for (const f of project.feeders) {
        if (!f.feedsBoardId) continue;
        const indep = indepBoard(project, f.feedsBoardId);
        const expected = Math.max(...PHASES.map((ph) => (Math.hypot(indep.phase[ph].p, indep.phase[ph].q) * 1000) / u0));
        const actual = designCurrentA(f, project);
        const altFeeder = altProject.feeders.find((x) => x.id === f.id)!;
        const altActual = designCurrentA(altFeeder, altProject);
        const msg = fmtCase(i, `incomer=${f.id}`, spec);

        expectClose(actual, expected, `${msg} [incomer designCurrentA]`);
        expectClose(altActual, actual, `${msg} [incomer placeholder invariance]`);
      }
    }
  });

  it('computes phase balance currents, neutral phasor sum, unbalance and unassigned single-phase loads', () => {
    const rng = makeRng(10010);
    const phaseAngles: Record<Phase, number> = {
      R: 0,
      Y: (-2 * Math.PI) / 3,
      B: (2 * Math.PI) / 3
    };

    for (let i = 1; i <= CASES; i++) {
      const spec = randNetwork(rng);
      const project = buildProject(spec);
      const u0 = project.voltageV / SQRT3;

      for (const b of project.boards) {
        const indep = indepBoard(project, b.id);
        const actual = phaseBalance(project, b.id);
        const msg = fmtCase(i, `board=${b.id}`, spec);

        const expI: Record<Phase, number> = { R: 0, Y: 0, B: 0 };
        let nx = 0;
        let ny = 0;
        for (const ph of PHASES) {
          const { p, q } = indep.phase[ph];
          const cur = (Math.hypot(p, q) * 1000) / u0;
          expI[ph] = cur;
          const ang = phaseAngles[ph] - Math.atan2(q, p);
          nx += cur * Math.cos(ang);
          ny += cur * Math.sin(ang);
          expectClose(actual.currentA[ph], cur, `${msg} [currentA.${ph}]`);
        }

        const expNeutral = Math.hypot(nx, ny);
        const avg = (expI.R + expI.Y + expI.B) / 3;
        const expUnbal = avg > 0 ? (Math.max(...PHASES.map((ph) => Math.abs(expI[ph] - avg))) / avg) * 100 : 0;

        expectClose(actual.neutralA, expNeutral, `${msg} [neutralA]`);
        expectClose(actual.unbalancePct, expUnbal, `${msg} [unbalancePct]`);

        const sub = subtreeIds(project, b.id);
        const expectedUnassigned = project.feeders
          .filter((f) => sub.has(f.boardId) && !f.feedsBoardId && !f.generation && !f.kvar && f.cores === 2 && !f.phase)
          .map((f) => f.id)
          .sort();
        const actualUnassigned = actual.unassigned.map((f) => f.id).sort();
        expect(actualUnassigned, `${msg} [unassigned]`).toEqual(expectedUnassigned);
      }

      // Only 3-phase circuits gives neutral 0 and unbalance 0.
      const balancedSpec: NetworkSpec = {
        ...spec,
        circuits: spec.circuits.map((c) => ({ ...c, cores: 4, phase: undefined }))
      };
      const balancedProject = buildProject(balancedSpec);
      for (const b of balancedProject.boards) {
        const bal = phaseBalance(balancedProject, b.id);
        const msg = fmtCase(i, `3ph-only board=${b.id}`, balancedSpec);
        expectClose(bal.neutralA, 0, `${msg} [neutralA]`);
        expectClose(bal.unbalancePct, 0, `${msg} [unbalancePct]`);
        expect(bal.unassigned, `${msg} [unassigned]`).toEqual([]);
      }
    }
  });

  it('responds monotonically to raising a circuit load or demand factor without affecting other branches', () => {
    const rng = makeRng(11011);
    for (let i = 1; i <= CASES; i++) {
      const spec = randNetwork(rng, { minAlwaysLoad: true });
      const candidates = spec.circuits.filter((c) => !c.feedsBoardId);
      const target = pick(rng, candidates);
      const raisedKw = target.loadKw + randRange(rng, 0.1, 100);
      const raisedDf = Math.min(1, target.demandFactor + randRange(rng, 0.01, 1 - target.demandFactor + 0.01));

      const baseProject = buildProject(spec);
      const kwProject = buildProject({
        ...spec,
        circuits: spec.circuits.map((c) => (c.id === target.id ? { ...c, loadKw: raisedKw } : c))
      });
      const dfProject = buildProject({
        ...spec,
        circuits: spec.circuits.map((c) => (c.id === target.id ? { ...c, demandFactor: raisedDf } : c))
      });

      const above = new Set(ancestorsOf(baseProject.boards, target.boardId));

      for (const b of baseProject.boards) {
        const baseD = boardTotals(baseProject, b.id).demandKw;
        const kwD = boardTotals(kwProject, b.id).demandKw;
        const dfD = boardTotals(dfProject, b.id).demandKw;
        const msg = fmtCase(i, `target=${target.id}, board=${b.id}`, spec);

        if (above.has(b.id)) {
          expectNeverLower(kwD, baseD, `${msg} [raised loadKw]`);
          expectNeverLower(dfD, baseD, `${msg} [raised demandFactor]`);
          expectNeverLower(boardDemandKw(kwProject, b.id), boardDemandKw(baseProject, b.id), `${msg} [boardDemandKw loadKw]`);
          expectNeverLower(boardDemandKw(dfProject, b.id), boardDemandKw(baseProject, b.id), `${msg} [boardDemandKw demandFactor]`);
        } else {
          expectClose(kwD, baseD, `${msg} [unrelated board loadKw]`);
          expectClose(dfD, baseD, `${msg} [unrelated board demandFactor]`);
          expectClose(boardDemandKw(kwProject, b.id), boardDemandKw(baseProject, b.id), `${msg} [unrelated boardDemandKw loadKw]`);
          expectClose(boardDemandKw(dfProject, b.id), boardDemandKw(baseProject, b.id), `${msg} [unrelated boardDemandKw demandFactor]`);
        }
      }
    }
  });

  it('is invariant to board and feeder order and to splitting a circuit into two matching parts', () => {
    const rng = makeRng(12012);
    for (let i = 1; i <= CASES; i++) {
      const spec = randNetwork(rng, { minAlwaysLoad: true });
      const baseProject = buildProject(spec);
      const shuffledProject = buildProject({
        ...spec,
        boards: shuffle(rng, spec.boards),
        circuits: shuffle(rng, spec.circuits)
      });

      for (const b of baseProject.boards) {
        const t1 = boardTotals(baseProject, b.id);
        const t2 = boardTotals(shuffledProject, b.id);
        const pk1 = boardPhaseKw(baseProject, b.id);
        const pk2 = boardPhaseKw(shuffledProject, b.id);
        const pq1 = boardPhasePQ(baseProject, b.id, new Set(), false, true);
        const pq2 = boardPhasePQ(shuffledProject, b.id, new Set(), false, true);
        const msg = fmtCase(i, `shuffle board=${b.id}`, spec);

        expectClose(t2.demandKw, t1.demandKw, `${msg} [demandKw]`);
        expectClose(t2.demandKvar, t1.demandKvar, `${msg} [demandKvar]`);
        expectClose(t2.connectedKw, t1.connectedKw, `${msg} [connectedKw]`);
        expectClose(t2.generationKw, t1.generationKw, `${msg} [generationKw]`);
        expectClose(boardDemandKw(shuffledProject, b.id), boardDemandKw(baseProject, b.id), `${msg} [boardDemandKw]`);
        for (const ph of PHASES) {
          expectClose(pk2[ph], pk1[ph], `${msg} [boardPhaseKw.${ph}]`);
          expectClose(pq2[ph].p, pq1[ph].p, `${msg} [boardPhasePQ.${ph}.p]`);
          expectClose(pq2[ph].q, pq1[ph].q, `${msg} [boardPhasePQ.${ph}.q]`);
        }
      }

      // Split one circuit into two with the same phase, PF and DF whose loadKw add up to it.
      const splittable = spec.circuits.filter((c) => !c.feedsBoardId);
      const target = pick(rng, splittable);
      const frac = randRange(rng, 0.1, 0.9);
      const partA: CircuitSpec = { ...target, id: `${target.id}a`, loadKw: target.loadKw * frac };
      const partB: CircuitSpec = { ...target, id: `${target.id}b`, loadKw: target.loadKw * (1 - frac) };
      const splitProject = buildProject({
        ...spec,
        circuits: spec.circuits.flatMap((c) => (c.id === target.id ? [partA, partB] : [c]))
      });

      for (const b of baseProject.boards) {
        const t1 = boardTotals(baseProject, b.id);
        const t2 = boardTotals(splitProject, b.id);
        const pk1 = boardPhaseKw(baseProject, b.id);
        const pk2 = boardPhaseKw(splitProject, b.id);
        const pq1 = boardPhasePQ(baseProject, b.id, new Set(), false, true);
        const pq2 = boardPhasePQ(splitProject, b.id, new Set(), false, true);
        const msg = fmtCase(i, `split target=${target.id}, board=${b.id}`, spec);

        expectClose(t2.demandKw, t1.demandKw, `${msg} [demandKw]`);
        expectClose(t2.demandKvar, t1.demandKvar, `${msg} [demandKvar]`);
        expectClose(t2.connectedKw, t1.connectedKw, `${msg} [connectedKw]`);
        expectClose(t2.generationKw, t1.generationKw, `${msg} [generationKw]`);
        expectClose(boardDemandKw(splitProject, b.id), boardDemandKw(baseProject, b.id), `${msg} [boardDemandKw]`);
        for (const ph of PHASES) {
          expectClose(pk2[ph], pk1[ph], `${msg} [boardPhaseKw.${ph}]`);
          expectClose(pq2[ph].p, pq1[ph].p, `${msg} [boardPhasePQ.${ph}.p]`);
          expectClose(pq2[ph].q, pq1[ph].q, `${msg} [boardPhasePQ.${ph}.q]`);
        }
      }
    }
  });

  it('applies fixed and automatic capacitor banks without reducing them by board diversity', () => {
    const rng = makeRng(13013);
    let targetReachedWithSteps = 0;
    let targetNotReached = 0;
    for (let i = 1; i <= CASES; i++) {
      const base = randNetwork(rng, { minAlwaysLoad: true });
      const capBoard = pick(rng, base.boards);
      const bankKvar = randRange(rng, 5, 200);
      const capSteps = randInt(rng, 2, 12);
      const pfTarget = rng() < 0.6 ? randRange(rng, 0.85, 0.99) : undefined;
      const effectiveTarget = pfTarget ?? 0.95;

      // Ensure capBoard often has a typed diversity factor when panelDiversityInIb is on.
      const baseSpec: NetworkSpec = {
        ...base,
        ...(pfTarget !== undefined ? { pfTarget } : {}),
        boards: base.boards.map((b) =>
          b.id === capBoard.id && base.panelDiversityInIb && b.mdDemandFactor === undefined
            ? { ...b, mdDemandFactor: randRange(rng, 0.3, 0.95) }
            : b
        )
      };

      const baseProject = buildProject(baseSpec);
      const baseTotals = boardTotals(baseProject, capBoard.id);

      // Fixed capacitor bank (no capSteps, loadKw 0).
      const fixedBank: CircuitSpec = {
        id: 'CAP-FIXED',
        boardId: capBoard.id,
        loadKw: 0,
        demandFactor: 1,
        powerFactor: 1,
        cores: 4,
        kvar: bankKvar
      };
      const fixedProject = buildProject({
        ...baseSpec,
        circuits: [...baseSpec.circuits, fixedBank]
      });
      const fixedTotals = boardTotals(fixedProject, capBoard.id);
      const fixedPq = boardPhasePQ(fixedProject, capBoard.id, new Set(), false, true);
      const fixedMsg = fmtCase(i, `fixed cap on ${capBoard.id}, kvar=${bankKvar}`, baseSpec);

      expectClose(fixedTotals.demandKw, baseTotals.demandKw, `${fixedMsg} [demandKw unchanged]`);
      expectClose(fixedTotals.demandKvar, baseTotals.demandKvar - bankKvar, `${fixedMsg} [demandKvar lowered by exact kvar]`);
      expectClose(fixedPq.R.p + fixedPq.Y.p + fixedPq.B.p, baseTotals.demandKw, `${fixedMsg} [phasePQ P unchanged]`);
      expectClose(fixedPq.R.q + fixedPq.Y.q + fixedPq.B.q, baseTotals.demandKvar - bankKvar, `${fixedMsg} [phasePQ Q lowered]`);

      // Automatic capacitor bank (capSteps 2-12).
      const autoBank: CircuitSpec = {
        id: 'CAP-AUTO',
        boardId: capBoard.id,
        loadKw: 0,
        demandFactor: 1,
        powerFactor: 1,
        cores: 4,
        kvar: bankKvar,
        capSteps
      };
      const autoProject = buildProject({
        ...baseSpec,
        circuits: [...baseSpec.circuits, autoBank]
      });
      const autoTotals = boardTotals(autoProject, capBoard.id);
      const autoMsg = fmtCase(
        i,
        `auto cap on ${capBoard.id}, kvar=${bankKvar}, steps=${capSteps}, target=${effectiveTarget}`,
        baseSpec
      );

      expectClose(autoTotals.demandKw, baseTotals.demandKw, `${autoMsg} [demandKw unchanged]`);
      expectNeverLower(autoTotals.demandKvar, 0, `${autoMsg} [never leading]`);

      const switched = baseTotals.demandKvar - autoTotals.demandKvar;
      const stepKvar = bankKvar / capSteps;
      const stepsUsed = Math.round(switched / stepKvar);

      expect(stepsUsed >= 0 && stepsUsed <= capSteps, `${autoMsg} [stepsUsed=${stepsUsed} in 0..${capSteps}]`).toBe(true);
      expectClose(switched, stepsUsed * stepKvar, `${autoMsg} [whole number of steps, not reduced by diversity]`);

      if (stepsUsed > 0) {
        const qOneFewer = baseTotals.demandKvar - (stepsUsed - 1) * stepKvar;
        const sOneFewer = Math.hypot(baseTotals.demandKw, qOneFewer);
        const pfOneFewer = sOneFewer > 0 ? baseTotals.demandKw / sOneFewer : 1;
        expect(
          pfOneFewer < effectiveTarget + ABS_TOL,
          `${autoMsg} [one step fewer pf=${pfOneFewer} should be below target=${effectiveTarget}]`
        ).toBe(true);
      }

      const sAfter = Math.hypot(autoTotals.demandKw, autoTotals.demandKvar);
      const pfAfter = sAfter > 0 ? autoTotals.demandKw / sAfter : 1;
      if (pfAfter < effectiveTarget - ABS_TOL) {
        targetNotReached++;
        const allIn = stepsUsed === capSteps;
        const nextQ = baseTotals.demandKvar - (stepsUsed + 1) * stepKvar;
        const nextWouldLead = nextQ < -ABS_TOL;
        expect(
          allIn || nextWouldLead,
          `${autoMsg} [pfAfter=${pfAfter} < target=${effectiveTarget}, stepsUsed=${stepsUsed}/${capSteps}, nextQ=${nextQ}]`
        ).toBe(true);
      } else if (stepsUsed > 0) {
        targetReachedWithSteps++;
      }
    }
    expect(targetReachedWithSteps, `targetReachedWithSteps=${targetReachedWithSteps}`).toBeGreaterThanOrEqual(20);
    expect(targetNotReached, `targetNotReached=${targetNotReached}`).toBeGreaterThanOrEqual(20);
  });
});
