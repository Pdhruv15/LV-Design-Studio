import { describe, expect, it } from 'vitest';
import { DEWA_TX_KVA, GENERATOR_KVA, MARKET_TX_KVA } from './sizeLists';
import {
  STANDARD_BREAKER_A,
  STANDARD_ICU_KA,
  STANDARD_UPS_KVA,
  chooseGenerator,
  sizeGenerator,
  transformerBreakerA
} from './sizing';
import { TXGEN_DEFAULTS, sizeGeneratorByBoards, sizeTransformers, type TxGenPlan } from './txGen';
import { standbyBreakerA } from '../model/standbyTx';
import { withTransformer } from '../model/transformers';
import { LI_MODULE_AH, UPS_DEFAULTS, VRLA_BLOCK_AH, sizeUps, type BatteryChem, type UpsLoad, type UpsSystem } from './ups';
import type { Board, Feeder, LoadType, Project, StarterType, StudySettings } from '../types';

const CASES = 500;
const REL_TOL = 1e-9;
const ABS_TOL = 1e-9;
const LIMIT_SKIP_REL = 1e-6;
const SQRT3 = Math.sqrt(3);
const DEFAULT_XR = 5;
const DC_BREAKERS = [16, 20, 25, 32, 40, 50, 63, 80, 100, 125, 160, 200, 250, 315, 400, 500, 630, 800, 1000, 1250, 1600];
const STARTER_OPTIONS: readonly (StarterType | undefined)[] = [undefined, 'DOL', 'SD', 'SS', 'VFD'];
const OTHER_LOAD_TYPES: readonly (LoadType | undefined)[] = [undefined, 'lighting', 'sockets', 'hvac'];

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

function closeTo(actual: number, expected: number): boolean {
  const diff = Math.abs(actual - expected);
  return diff <= ABS_TOL + REL_TOL * Math.max(Math.abs(actual), Math.abs(expected));
}

function nearBoundary(value: number, limit: number): boolean {
  return Math.abs(value - limit) <= LIMIT_SKIP_REL * Math.max(Math.abs(limit), 1);
}

function nearAny(value: number, limits: readonly number[]): boolean {
  return limits.some((l) => nearBoundary(value, l));
}

function fmtCase(caseNo: number, label: string, input: unknown): string {
  return `case #${caseNo} (${label}) inputs=${JSON.stringify(input)}`;
}

// ---- Independent electrical and sizing calculations (never call app sizing) ----

function circuitNormalPQ(f: Feeder): { p: number; q: number } {
  if (f.feedsBoardId || f.generation || f.kvar || f.standbyUnit || f.fireOnly) return { p: 0, q: 0 };
  const p = f.loadKw * f.demandFactor;
  const pf = Math.min(Math.max(f.powerFactor, 0.01), 1);
  return { p, q: p * Math.tan(Math.acos(pf)) };
}

function circuitFirePQ(f: Feeder): { p: number; q: number } {
  if (f.feedsBoardId || f.generation || f.kvar || !f.fireOnly) return { p: 0, q: 0 };
  const p = f.loadKw;
  const pf = Math.min(Math.max(f.powerFactor, 0.01), 1);
  return { p, q: p * Math.tan(Math.acos(pf)) };
}

function subtreeIds(project: Project, rootId: string): Set<string> {
  const out = new Set<string>([rootId]);
  for (let added = true; added; ) {
    added = false;
    for (const b of project.boards) {
      if (b.upstreamId && out.has(b.upstreamId) && !out.has(b.id)) {
        out.add(b.id);
        added = true;
      }
    }
  }
  return out;
}

function indepBoardNormalPQ(project: Project, boardId: string): { p: number; q: number; kva: number } {
  const ids = subtreeIds(project, boardId);
  let p = 0;
  let q = 0;
  for (const f of project.feeders) {
    if (!ids.has(f.boardId)) continue;
    const pq = circuitNormalPQ(f);
    p += pq.p;
    q += pq.q;
  }
  return { p, q, kva: Math.hypot(p, q) };
}

function indepBoardFirePQ(project: Project, boardId: string): { p: number; q: number } {
  const ids = subtreeIds(project, boardId);
  let p = 0;
  let q = 0;
  for (const f of project.feeders) {
    if (!ids.has(f.boardId)) continue;
    const pq = circuitFirePQ(f);
    p += pq.p;
    q += pq.q;
  }
  return { p, q };
}

function indepIsEssential(f: Feeder): boolean {
  if (f.feedsBoardId || f.generation || f.kvar) return false;
  if (f.essential !== undefined) return f.essential;
  return Boolean(f.fireOnly) || f.loadType === 'fire-pump';
}

function indepStarterMultiple(starter?: StarterType): number {
  if (starter === 'SD') return 2;
  if (starter === 'SS') return 3;
  if (starter === 'VFD') return 1.2;
  return 6;
}

function indepMotorStartKva(f: Feeder): number {
  const running = f.loadKw / Math.max(f.powerFactor, 0.1);
  return running * indepStarterMultiple(f.starter);
}

function indepIsMotor(f: Feeder): boolean {
  return !f.feedsBoardId && !f.generation && !f.kvar && (f.loadType === 'motor' || f.loadType === 'fire-pump');
}

function indepGenRatedKw(kva: number): number {
  return 0.8 * kva;
}

function indepDipPct(startKva: number, genKva: number): number {
  return (startKva / (startKva + genKva / 0.25)) * 100;
}

function indepTxFigures(voltageV: number, sKva: number, ukPct: number, xr: number, loadKva: number, pf: number) {
  const zMag = (voltageV * voltageV * (ukPct / 100)) / (sKva * 1000);
  const r = zMag / Math.sqrt(1 + xr * xr);
  const x = r * xr;
  const faultKa = (1.05 * voltageV) / (SQRT3 * Math.hypot(r, x)) / 1000;
  const flcA = (sKva * 1000) / (SQRT3 * voltageV);
  const ur = ukPct / Math.sqrt(1 + xr * xr);
  const ux = ur * xr;
  const clampedPf = Math.min(Math.max(pf, 0), 1);
  const regulationPct = (loadKva / sKva) * (ur * clampedPf + ux * Math.sin(Math.acos(clampedPf)));
  return { flcA, faultKa, regulationPct };
}

// ---- Random network builder (fresh project object per call) ----

interface NetworkOpts {
  mainCount?: 1 | 2;
  maxLoadKw?: number;
  withStandby?: boolean;
  withInstalledTx?: boolean;
  withBusbarAndXr?: boolean;
  withFireOnly?: boolean;
  forceFireOnly?: boolean;
  allowFireOnly?: boolean;
  forceMotors?: boolean;
  minCircuitsPerBoard?: number;
}

function buildRandomProject(rng: () => number, opts: NetworkOpts = {}): Project {
  const voltageV = randRange(rng, 380, 415);
  const studySettings: StudySettings = {
    futureGrowthPct: randRange(rng, 0, 40),
    transformerMaxLoadingPct: randRange(rng, 60, 100),
    generatorMaxLoadingPct: randRange(rng, 60, 100)
  };
  const mainCount = opts.mainCount ?? (rng() < 0.5 ? 1 : 2);
  const maxLoadKw = opts.maxLoadKw ?? 400;
  const allowFire = opts.allowFireOnly ?? true;
  const boards: Board[] = [];
  const feeders: Feeder[] = [];
  let feederSeq = 0;

  for (let m = 1; m <= mainCount; m++) {
    const mainId = `MDB-${m}`;
    const mainBoard: Board = {
      id: mainId,
      name: `Main Board ${m}`,
      kind: 'MDB'
    };
    if (opts.withInstalledTx) {
      mainBoard.sourceKva = randRange(rng, 100, 3500);
      if (rng() < 0.5) mainBoard.sourceImpedancePct = randRange(rng, 4, 7.5);
    }
    if (opts.withBusbarAndXr) {
      mainBoard.ratedCurrentA = pick(rng, STANDARD_BREAKER_A);
      if (rng() < 0.5) mainBoard.sourceXr = randRange(rng, 2.5, 10);
    }
    boards.push(mainBoard);

    const subCount = randInt(rng, 0, 4);
    const localIds = [mainId];
    for (let s = 1; s <= subCount; s++) {
      const parentId = pick(rng, localIds);
      const subId = `B-${m}-${s}`;
      boards.push({
        id: subId,
        name: `Sub Board ${m}.${s}`,
        kind: parentId === mainId ? 'SMDB' : 'DB',
        upstreamId: parentId
      });
      feederSeq++;
      feeders.push({
        id: `INC-${feederSeq}`,
        boardId: parentId,
        name: `Incomer to ${subId}`,
        feedsBoardId: subId,
        loadKw: 0,
        demandFactor: 1,
        powerFactor: 0.9,
        lengthM: 20,
        cableCsaMm2: 95,
        cores: 4,
        breakerRatingA: 250,
        breakerIcuKa: pick(rng, STANDARD_ICU_KA)
      });
      localIds.push(subId);
    }

    for (const bid of localIds) {
      const minC = opts.minCircuitsPerBoard ?? 0;
      const count = randInt(rng, minC, 6);
      for (let c = 1; c <= count; c++) {
        feederSeq++;
        const roll = rng();
        const isGen = roll < 0.08;
        const isStandby = !isGen && roll >= 0.08 && roll < 0.16;
        const isFire = allowFire && !isGen && !isStandby && roll >= 0.16 && roll < (opts.withFireOnly ? 0.34 : 0.24);

        let loadType: LoadType | undefined;
        let starter: StarterType | undefined;
        if (!isGen) {
          const tRoll = rng();
          if (opts.forceMotors && c === 1) {
            loadType = rng() < 0.5 ? 'motor' : 'fire-pump';
            starter = pick(rng, STARTER_OPTIONS);
          } else if (tRoll < 0.25) {
            loadType = 'motor';
            starter = pick(rng, STARTER_OPTIONS);
          } else if (tRoll < 0.38) {
            loadType = 'fire-pump';
            starter = pick(rng, STARTER_OPTIONS);
          } else {
            loadType = pick(rng, OTHER_LOAD_TYPES);
          }
        }

        const essRoll = rng();
        const essential = essRoll < 0.33 ? true : essRoll < 0.66 ? false : undefined;

        feeders.push({
          id: `C-${feederSeq}`,
          boardId: bid,
          name: `Circuit ${feederSeq}`,
          loadKw: randRange(rng, 0.1, maxLoadKw),
          demandFactor: randRange(rng, 0.2, 1),
          powerFactor: randRange(rng, 0.6, 1),
          lengthM: 25,
          cableCsaMm2: 16,
          cores: 4,
          breakerRatingA: 100,
          breakerIcuKa: pick(rng, STANDARD_ICU_KA),
          ...(isGen ? { generation: true } : {}),
          ...(isStandby ? { standbyUnit: true } : {}),
          ...(isFire ? { fireOnly: true } : {}),
          ...(loadType ? { loadType } : {}),
          ...(starter ? { starter } : {}),
          ...(essential !== undefined ? { essential } : {})
        });
      }
    }
  }

  if (opts.withStandby) {
    for (const b of boards) {
      if (rng() < 0.28) {
        b.standby = { kva: pick(rng, GENERATOR_KVA) };
      }
    }
  }

  if (opts.forceFireOnly && allowFire) {
    const targetBoard = pick(rng, boards);
    feederSeq++;
    feeders.push({
      id: `C-${feederSeq}`,
      boardId: targetBoard.id,
      name: `Fire Circuit ${feederSeq}`,
      loadKw: randRange(rng, 5, 150),
      demandFactor: randRange(rng, 0.2, 1),
      powerFactor: randRange(rng, 0.7, 1),
      lengthM: 25,
      cableCsaMm2: 16,
      cores: 4,
      breakerRatingA: 100,
      breakerIcuKa: pick(rng, STANDARD_ICU_KA),
      fireOnly: true,
      loadType: 'fire-pump',
      starter: pick(rng, STARTER_OPTIONS)
    });
  }

  return {
    name: 'SourceSizingRuleTest',
    voltageV,
    frequencyHz: 50,
    ambientC: 40,
    vdLimitPct: 4,
    updatedAt: '',
    studySettings,
    txGen: { includePfc: false },
    boards,
    feeders
  };
}

function cloneProject(project: Project): Project {
  return {
    ...project,
    studySettings: project.studySettings ? { ...project.studySettings } : undefined,
    txGen: project.txGen ? { ...project.txGen, genBoards: { ...project.txGen.genBoards } } : undefined,
    ties: project.ties ? project.ties.map((t) => ({ ...t })) : undefined,
    boards: project.boards.map((b) => ({ ...b, standby: b.standby ? { ...b.standby } : undefined })),
    feeders: project.feeders.map((f) => ({ ...f }))
  };
}

function randPlan(rng: () => number, overrides: Partial<TxGenPlan> = {}): TxGenPlan {
  return {
    ...TXGEN_DEFAULTS,
    includePfc: false,
    sizeList: rng() < 0.5 ? 'market' : 'dewa',
    ...overrides
  };
}

function randUpsSystem(rng: () => number, patch: Partial<UpsSystem> = {}): UpsSystem {
  const chem: BatteryChem = patch.chem ?? (rng() < 0.5 ? 'vrla' : 'li-ion');
  const blockV = patch.blockV ?? (chem === 'vrla' ? 12 : 51.2);
  const dcVoltage = patch.dcVoltage ?? (chem === 'vrla' ? pick(rng, [192, 240, 360, 384, 480]) : pick(rng, [256, 307.2, 358.4, 409.6, 512]));
  return {
    ...UPS_DEFAULTS,
    id: 'ups-1',
    name: 'UPS 1',
    chem,
    blockV,
    dcVoltage,
    growthPct: randRange(rng, 0, 40),
    maxLoadingPct: randRange(rng, 60, 100),
    outputPf: randRange(rng, 0.8, 1),
    inverterEff: randRange(rng, 0.85, 0.98),
    autonomyMin: randRange(rng, 5, 240),
    ageing: randRange(rng, 1, 1.35),
    tempFactor: randRange(rng, 1, 1.3),
    designMargin: randRange(rng, 1, 1.25),
    loads: [],
    ...patch
  };
}

describe('transformer, generator and UPS sizing rules', () => {
  // Rule 1
  it('computes transformer demand and design kVA from independent board totals, growth and loading limit', () => {
    const rng = makeRng(101);
    for (let i = 1; i <= CASES; i++) {
      const project = buildRandomProject(rng);
      const plan = randPlan(rng);
      const rows = sizeTransformers(project, plan);
      const growth = (project.studySettings!.futureGrowthPct ?? 20) / 100;
      const limit = (project.studySettings!.transformerMaxLoadingPct ?? 80) / 100;

      for (const row of rows) {
        const indep = indepBoardNormalPQ(project, row.board.id);
        const expectedDesign = (indep.kva * (1 + growth)) / limit;
        const msg = fmtCase(i, `board=${row.board.id} list=${plan.sizeList}`, {
          studySettings: project.studySettings,
          indep,
          expectedDesign,
          got: { demandKw: row.demandKw, demandKvar: row.demandKvar, demandKva: row.demandKva, designKva: row.designKva }
        });
        expect(closeTo(row.demandKw, indep.p), `${msg} [demandKw]`).toBe(true);
        expect(closeTo(row.demandKvar, indep.q), `${msg} [demandKvar]`).toBe(true);
        expect(closeTo(row.demandKva, indep.kva), `${msg} [demandKva]`).toBe(true);
        expect(closeTo(row.designKva, expectedDesign), `${msg} [designKva]`).toBe(true);
      }
    }
  });

  // Rule 2
  it('selects the minimal transformer size and split count to cover design kVA', () => {
    const rng = makeRng(202);
    for (let i = 1; i <= CASES; i++) {
      const project = buildRandomProject(rng, { maxLoadKw: i % 3 === 0 ? 400 : 120 });
      const plan = randPlan(rng);
      const sizes = plan.sizeList === 'dewa' ? DEWA_TX_KVA : MARKET_TX_KVA;
      const largest = sizes[sizes.length - 1];
      const rows = sizeTransformers(project, plan);

      for (const row of rows) {
        const design = row.designKva;
        if (nearAny(design, sizes) || nearBoundary(design / largest, Math.round(design / largest))) continue;

        const expectedSplit = design <= largest ? 1 : Math.ceil(design / largest);
        const msg = fmtCase(i, `board=${row.board.id} list=${plan.sizeList} design=${design.toFixed(3)}`, {
          sizes,
          design,
          split: row.split,
          recommendedKva: row.recommendedKva
        });

        expect(row.split, `${msg} [split]`).toBe(expectedSplit);
        expect(row.recommendedKva, `${msg} [recommendedKva defined]`).toBeDefined();
        expect(row.recommendedKva! * row.split >= design - ABS_TOL - REL_TOL * design, `${msg} [covers design]`).toBe(true);

        if (row.split === 1) {
          const idx = sizes.indexOf(row.recommendedKva!);
          expect(idx, `${msg} [in list]`).toBeGreaterThanOrEqual(0);
          if (idx > 0) {
            expect(sizes[idx - 1] < design, `${msg} [next smaller ${sizes[idx - 1]} would not cover]`).toBe(true);
          }
        } else {
          expect(row.recommendedKva, `${msg} [split uses largest size]`).toBe(largest);
          expect((row.split - 1) * largest < design, `${msg} [fewest splits]`).toBe(true);
        }
      }
    }
  });

  // Rule 3
  it('evaluates installed transformer loading percentage and adequacy against design kVA', () => {
    const rng = makeRng(303);
    for (let i = 1; i <= CASES; i++) {
      const project = buildRandomProject(rng, { withInstalledTx: true });
      const plan = randPlan(rng);
      const rows = sizeTransformers(project, plan);

      for (const row of rows) {
        const installed = row.board.sourceKva!;
        if (nearBoundary(installed, row.designKva)) continue;
        const expectedLoading = (row.demandKva / installed) * 100;
        const expectedAdequate = installed >= row.designKva;
        const msg = fmtCase(i, `board=${row.board.id} installed=${installed.toFixed(2)} design=${row.designKva.toFixed(2)}`, {
          demandKva: row.demandKva,
          designKva: row.designKva,
          installed,
          loadingPct: row.loadingPct,
          adequate: row.adequate
        });
        expect(row.loadingPct, `${msg} [loadingPct defined]`).toBeDefined();
        expect(closeTo(row.loadingPct!, expectedLoading), `${msg} [loadingPct]`).toBe(true);
        expect(row.adequate, `${msg} [adequate]`).toBe(expectedAdequate);
      }
    }
  });

  // Rule 4
  it('checks transformer FLC, fault level, voltage regulation, main ACB, busbar rating and breaker Icu', () => {
    const rng = makeRng(404);
    for (let i = 1; i <= CASES; i++) {
      const project = buildRandomProject(rng, { withBusbarAndXr: true, minCircuitsPerBoard: 1 });
      const plan = randPlan(rng);
      const rows = sizeTransformers(project, plan);

      for (const row of rows) {
        const c = row.checks;
        if (!c) continue;
        const xr = row.board.sourceXr ?? DEFAULT_XR;
        const pf = row.demandKva > 0 ? row.demandKw / row.demandKva : 1;
        const indep = indepTxFigures(project.voltageV, c.kva, c.impedancePct, xr, row.demandKva / row.split, pf);
        const icus = project.feeders.filter((f) => f.boardId === row.board.id && f.breakerIcuKa).map((f) => f.breakerIcuKa!);
        const minIcu = icus.length ? Math.min(...icus) : undefined;
        const busbarA = row.board.ratedCurrentA!;

        if (nearBoundary(busbarA, indep.flcA)) continue;
        if (minIcu !== undefined && nearBoundary(minIcu, indep.faultKa)) continue;

        const msg = fmtCase(i, `board=${row.board.id} tx=${c.kva}kVA uk=${c.impedancePct}% U=${project.voltageV.toFixed(1)}V`, {
          xr,
          busbarA,
          minIcu,
          indep,
          got: { flcA: c.flcA, faultKa: c.faultKa, regulationPct: c.regulationPct, acbA: c.acbA, busbarOk: c.busbarOk, icuOk: c.icuOk }
        });

        expect(closeTo(c.flcA, indep.flcA), `${msg} [flcA]`).toBe(true);
        expect(closeTo(c.faultKa, indep.faultKa), `${msg} [faultKa]`).toBe(true);
        expect(closeTo(c.regulationPct, indep.regulationPct), `${msg} [regulationPct]`).toBe(true);
        // The first standard rating that carries the full-load current, 5,000 A being the largest for a transformer.
        const carries = [...STANDARD_BREAKER_A, 5000].filter((a) => a >= indep.flcA);
        if (!nearAny(indep.flcA, [...STANDARD_BREAKER_A, 5000])) {
          expect(c.acbA, `${msg} [acbA]`).toBe(carries.length ? Math.min(...carries) : undefined);
        }
        expect(c.busbarOk, `${msg} [busbarOk]`).toBe(busbarA >= indep.flcA);
        if (minIcu !== undefined) {
          expect(c.icuOk, `${msg} [icuOk]`).toBe(minIcu >= indep.faultKa);
        }
      }
    }
  });

  // Rule 5
  it('computes bus-coupler outage load and adequacy and fire-only load sums', () => {
    const rng = makeRng(505);
    for (let i = 1; i <= CASES; i++) {
      const project = buildRandomProject(rng, { mainCount: 2, withFireOnly: true, forceFireOnly: i % 2 === 0 });
      project.ties = [{ id: 'BC-1', a: 'MDB-1', b: 'MDB-2', ratingA: 1600 }];
      const emergencyLoadingPct = randRange(rng, 80, 130);
      const plan = randPlan(rng, { emergencyLoadingPct });
      const rows = sizeTransformers(project, plan);
      const pq1 = indepBoardNormalPQ(project, 'MDB-1');
      const pq2 = indepBoardNormalPQ(project, 'MDB-2');
      const expectedOutageKva = Math.hypot(pq1.p + pq2.p, pq1.q + pq2.q);

      for (const row of rows) {
        expect(row.outage, fmtCase(i, `board=${row.board.id} missing outage`, { emergencyLoadingPct })).toBeDefined();
        const limitKva = (row.recommendedKva ?? 0) * (emergencyLoadingPct / 100);
        const msg = fmtCase(i, `board=${row.board.id} emergency=${emergencyLoadingPct.toFixed(1)}%`, {
          expectedOutageKva,
          recommendedKva: row.recommendedKva,
          limitKva,
          outage: row.outage
        });
        expect(closeTo(row.outage!.kva, expectedOutageKva), `${msg} [outage kva]`).toBe(true);
        if (!nearBoundary(expectedOutageKva, limitKva)) {
          expect(row.outage!.ok, `${msg} [outage ok]`).toBe(limitKva > 0 && expectedOutageKva <= limitKva);
        }

        const normal = row.board.id === 'MDB-1' ? pq1 : pq2;
        const fire = indepBoardFirePQ(project, row.board.id);
        if (fire.p > 0) {
          const expectedFireKva = Math.hypot(normal.p + fire.p, normal.q + fire.q);
          const fMsg = fmtCase(i, `board=${row.board.id} fire`, { normal, fire, expectedFireKva, got: row.fire });
          expect(row.fire, `${fMsg} [fire defined]`).toBeDefined();
          expect(closeTo(row.fire!.kva, expectedFireKva), `${fMsg} [fire kva]`).toBe(true);
        } else {
          expect(row.fire, fmtCase(i, `board=${row.board.id} no fire`, { fire })).toBeUndefined();
        }
      }
    }
  });

  // Rule 6
  it('chooses the smallest standard generator covering kVA, kW and motor start and is monotonic', () => {
    const rng = makeRng(606);
    for (let i = 1; i <= CASES; i++) {
      const demandKva = randRange(rng, 1, 2600);
      const pf = randRange(rng, 0.6, 1);
      const demandKw = demandKva * pf;
      const loadingFrac = randRange(rng, 0.6, 1);
      const startKva = rng() < 0.3 ? 0 : randRange(rng, 1, 2700);

      const reqKva = demandKva / loadingFrac;
      const reqKwAsKva = demandKw / (0.8 * loadingFrac);
      if (nearAny(reqKva, GENERATOR_KVA) || nearAny(reqKwAsKva, GENERATOR_KVA) || nearAny(startKva, GENERATOR_KVA)) {
        continue;
      }

      const choice = chooseGenerator(demandKw, demandKva, loadingFrac, startKva);
      const fits = (k: number) => k * loadingFrac >= demandKva && indepGenRatedKw(k) * loadingFrac >= demandKw && k >= startKva;
      const expected = GENERATOR_KVA.find(fits);
      const msg = fmtCase(i, 'chooseGenerator', { demandKw, demandKva, loadingFrac, startKva, choice, expected });

      if (expected !== undefined) {
        expect(choice.kva, `${msg} [chosen kva]`).toBe(expected);
        expect(choice.noFit, `${msg} [noFit false]`).toBe(false);
        expect(choice.kva! * loadingFrac >= demandKva - ABS_TOL - REL_TOL * demandKva, `${msg} [kVA]`).toBe(true);
        expect(indepGenRatedKw(choice.kva!) * loadingFrac >= demandKw - ABS_TOL - REL_TOL * demandKw, `${msg} [kW]`).toBe(true);
        expect(choice.kva! >= startKva - ABS_TOL - REL_TOL * startKva, `${msg} [startKva]`).toBe(true);
        const smaller = GENERATOR_KVA.filter((k) => k < choice.kva!);
        expect(smaller.some(fits), `${msg} [no smaller fits]`).toBe(false);
      } else {
        expect(choice.kva, `${msg} [undefined]`).toBeUndefined();
        expect(choice.noFit, `${msg} [noFit true]`).toBe(true);
      }

      // Monotonicity: raising any one demand input never gives a smaller set.
      const bumps: [string, number, number, number][] = [
        ['demandKw', Math.min(demandKva, demandKw + randRange(rng, 1, 200)), demandKva, startKva],
        ['demandKva', demandKw, demandKva + randRange(rng, 1, 300), startKva],
        ['startKva', demandKw, demandKva, startKva + randRange(rng, 1, 300)]
      ];
      for (const [label, kw2, kva2, st2] of bumps) {
        const raised = chooseGenerator(kw2, kva2, loadingFrac, st2);
        const mMsg = fmtCase(i, `bump ${label}`, { base: { demandKw, demandKva, loadingFrac, startKva, choice }, raised });
        if (choice.noFit) {
          expect(raised.noFit, `${mMsg} [still noFit]`).toBe(true);
        } else if (!raised.noFit) {
          expect(raised.kva! >= choice.kva!, `${mMsg} [not smaller]`).toBe(true);
        }
      }
    }
  });

  // Rule 7
  it('sums essential and standby-backed loads once in sizeGenerator and identifies the largest motor by starting kVA', () => {
    const rng = makeRng(707);
    for (let i = 1; i <= CASES; i++) {
      const project = buildRandomProject(rng, { withStandby: true, withFireOnly: true });
      const res = sizeGenerator(project);

      const backed = new Set<string>();
      for (const b of project.boards) {
        if (b.standby) {
          for (const id of subtreeIds(project, b.id)) backed.add(id);
        }
      }

      let expP = 0;
      let expQ = 0;
      let maxStart = -1;
      for (const f of project.feeders) {
        if (f.feedsBoardId || f.generation || f.kvar) continue;
        if (!indepIsEssential(f) && !backed.has(f.boardId)) continue;
        const kw = f.fireOnly ? f.loadKw : f.standbyUnit ? 0 : f.loadKw * f.demandFactor;
        const pf = Math.min(Math.max(f.powerFactor, 0.01), 1);
        expP += kw;
        expQ += kw * Math.tan(Math.acos(pf));
        if (indepIsMotor(f)) {
          maxStart = Math.max(maxStart, indepMotorStartKva(f));
        }
      }
      const expKva = Math.hypot(expP, expQ);
      const msg = fmtCase(i, 'sizeGenerator', {
        expP,
        expKva,
        maxStart,
        got: { demandKw: res.demandKw, demandKva: res.demandKva, largestMotorStart: res.largestMotor?.startingKva }
      });

      expect(closeTo(res.demandKw, expP), `${msg} [demandKw]`).toBe(true);
      expect(closeTo(res.demandKva, expKva), `${msg} [demandKva]`).toBe(true);
      if (maxStart >= 0) {
        expect(res.largestMotor, `${msg} [largestMotor defined]`).toBeDefined();
        expect(closeTo(res.largestMotor!.startingKva, maxStart), `${msg} [largestMotor startingKva]`).toBe(true);
      } else {
        expect(res.largestMotor, `${msg} [no motor]`).toBeUndefined();
      }
    }
  });

  // Rule 8
  it('computes sizeGeneratorByBoards demand with board shares, nested picks without double counting, full fire loads and outside essentials', () => {
    const rng = makeRng(808);
    for (let i = 1; i <= CASES; i++) {
      const project = buildRandomProject(rng, { withFireOnly: true });
      const genBoards: Record<string, number> = {};
      for (const b of project.boards) {
        const r = rng();
        if (r < 0.2) genBoards[b.id] = 0;
        else if (r < 0.55) genBoards[b.id] = randRange(rng, 1, 100);
      }
      // Explicitly pick a sub-board under another picked board on half the cases when possible.
      const subBoards = project.boards.filter((b) => b.upstreamId);
      if (subBoards.length && i % 2 === 0) {
        const child = pick(rng, subBoards);
        genBoards[child.upstreamId!] = randRange(rng, 10, 100);
        genBoards[child.id] = randRange(rng, 10, 100);
      }

      const plan = randPlan(rng, { genBoards });
      const res = sizeGeneratorByBoards(project, plan);

      // Independent calculation: positive-share boards not inside another positive-share board.
      const positiveIds = new Set(Object.entries(genBoards).filter(([, pct]) => pct > 0).map(([id]) => id));
      const ancestors = (id: string): string[] => {
        const out: string[] = [];
        let cur = project.boards.find((b) => b.id === id)?.upstreamId;
        while (cur) {
          out.push(cur);
          cur = project.boards.find((b) => b.id === cur)?.upstreamId;
        }
        return out;
      };
      const topPicked = [...positiveIds].filter((id) => !ancestors(id).some((a) => positiveIds.has(a)));
      const coveredBoards = new Set<string>();
      let expP = 0;
      let expQ = 0;
      for (const id of topPicked) {
        const share = genBoards[id] / 100;
        const norm = indepBoardNormalPQ(project, id);
        const fire = indepBoardFirePQ(project, id);
        expP += norm.p * share + fire.p;
        expQ += norm.q * share + fire.q;
        for (const sub of subtreeIds(project, id)) coveredBoards.add(sub);
      }
      for (const f of project.feeders) {
        if (coveredBoards.has(f.boardId)) continue;
        if (!indepIsEssential(f)) continue;
        const kw = f.fireOnly ? f.loadKw : f.standbyUnit ? 0 : f.loadKw * f.demandFactor;
        const pf = Math.min(Math.max(f.powerFactor, 0.01), 1);
        expP += kw;
        expQ += kw * Math.tan(Math.acos(pf));
      }
      const expKva = Math.hypot(expP, expQ);
      const msg = fmtCase(i, 'sizeGeneratorByBoards', {
        genBoards,
        topPicked,
        expP,
        expQ,
        expKva,
        got: { demandKw: res.demandKw, demandKvar: res.demandKvar, demandKva: res.demandKva }
      });

      expect(closeTo(res.demandKw, expP), `${msg} [demandKw]`).toBe(true);
      expect(closeTo(res.demandKvar, expQ), `${msg} [demandKvar]`).toBe(true);
      expect(closeTo(res.demandKva, expKva), `${msg} [demandKva]`).toBe(true);
    }
  });

  // Rule 9
  it('enforces motor starting dip <= 15% and checks installed standby generator adequacy', () => {
    const rng = makeRng(909);
    for (let i = 1; i <= CASES; i++) {
      const project = buildRandomProject(rng, { withStandby: true, forceMotors: true, maxLoadKw: 200, minCircuitsPerBoard: 1 });
      // Ensure at least one board has a standby generator so installedOk is exercised on every case.
      if (!project.boards.some((b) => b.standby)) {
        project.boards[0].standby = { kva: pick(rng, GENERATOR_KVA) };
      }
      const plan = randPlan(rng);
      const res = sizeGeneratorByBoards(project, plan);
      const loading = (project.studySettings!.generatorMaxLoadingPct ?? 80) / 100;

      if (res.recommendedKva !== undefined && res.motor) {
        const expDip = indepDipPct(res.motor.startingKva, res.recommendedKva);
        const msg = fmtCase(i, 'motor dip', {
          recommendedKva: res.recommendedKva,
          startingKva: res.motor.startingKva,
          expDip,
          gotDip: res.motor.dipPct
        });
        expect(res.motor.dipPct, `${msg} [dipPct defined]`).toBeDefined();
        expect(closeTo(res.motor.dipPct!, expDip), `${msg} [dipPct formula]`).toBe(true);
        expect(res.motor.dipPct! <= 15 + ABS_TOL + REL_TOL * 15, `${msg} [dip <= 15%]`).toBe(true);
      }

      const installedKva = project.boards.filter((b) => b.standby).reduce((acc, b) => acc + b.standby!.kva, 0);
      const installedKw = indepGenRatedKw(installedKva);
      const startReq = res.motor ? (0.25 * res.motor.startingKva * (1 - 0.15)) / 0.15 : 0;

      if (
        nearBoundary(installedKva * loading, res.demandKva) ||
        nearBoundary(installedKw * loading, res.demandKw) ||
        nearBoundary(installedKva, startReq)
      ) {
        continue;
      }

      const expectedOk =
        installedKva * loading >= res.demandKva &&
        installedKw * loading >= res.demandKw &&
        installedKva >= startReq;
      const okMsg = fmtCase(i, 'installedOk', {
        installedKva,
        loading,
        demandKva: res.demandKva,
        demandKw: res.demandKw,
        startReq,
        expectedOk,
        gotOk: res.installedOk
      });
      expect(res.installedOk, okMsg).toBe(expectedOk);
    }
  });

  // Rule 10
  it('computes UPS load kVA and kW from a load list or a linked board', () => {
    const rng = makeRng(1010);
    for (let i = 1; i <= CASES; i++) {
      const project = buildRandomProject(rng, { allowFireOnly: false });

      // Load-list mode
      const count = randInt(rng, 0, 8);
      const loads: UpsLoad[] = [];
      let expKva = 0;
      let expKw = 0;
      for (let k = 1; k <= count; k++) {
        const qty = randInt(rng, 0, 10);
        const mode = randInt(rng, 0, 4);
        const pf = mode === 2 || mode === 3 ? undefined : randRange(rng, 0.6, 1);
        const effPf = pf ?? 0.9;
        let va: number | undefined;
        let w: number | undefined;
        if (mode === 0 || mode === 2) {
          w = randRange(rng, 50, 20000);
        } else if (mode === 1 || mode === 3) {
          va = randRange(rng, 50, 20000);
        } else {
          va = randRange(rng, 50, 20000);
          w = va * effPf;
        }
        loads.push({ id: `L-${k}`, name: `Load ${k}`, qty, ...(va !== undefined ? { va } : {}), ...(w !== undefined ? { w } : {}), ...(pf !== undefined ? { pf } : {}) });
        const itemVa = va ?? (w !== undefined ? w / effPf : 0);
        const itemW = w ?? itemVa * effPf;
        expKva += (qty * itemVa) / 1000;
        expKw += (qty * itemW) / 1000;
      }

      const listUps = randUpsSystem(rng, { loads });
      const rList = sizeUps(project, listUps);
      const lMsg = fmtCase(i, 'load list', { loads, expKva, expKw, got: { loadKva: rList.loadKva, loadKw: rList.loadKw } });
      expect(closeTo(rList.loadKva, expKva), `${lMsg} [loadKva]`).toBe(true);
      expect(closeTo(rList.loadKw, expKw), `${lMsg} [loadKw]`).toBe(true);

      // Linked-board mode
      const board = pick(rng, project.boards);
      const boardUps = randUpsSystem(rng, { boardId: board.id, loads: [] });
      const rBoard = sizeUps(project, boardUps);
      const indep = indepBoardNormalPQ(project, board.id);
      const bMsg = fmtCase(i, `linked board=${board.id}`, { indep, got: { loadKva: rBoard.loadKva, loadKw: rBoard.loadKw } });
      expect(closeTo(rBoard.loadKw, indep.p), `${bMsg} [board loadKw]`).toBe(true);
      expect(closeTo(rBoard.loadKva, indep.kva), `${bMsg} [board loadKva]`).toBe(true);
    }
  });

  // Rule 11
  it('sizes the smallest standard UPS covering both kVA and kW with growth and loading limit and reports max loading', () => {
    const rng = makeRng(1111);
    for (let i = 1; i <= CASES; i++) {
      const project = buildRandomProject(rng, { mainCount: 1, maxLoadKw: 10 });
      const va = randRange(rng, 200, i % 5 === 0 ? 900000 : 250000);
      const pf = randRange(rng, 0.7, 1);
      const w = va * pf;
      const ups = randUpsSystem(rng, { loads: [{ id: 'L1', name: 'Load', qty: 1, va, w, pf }] });
      const r = sizeUps(project, ups);

      const loadKva = va / 1000;
      const loadKw = w / 1000;
      const g = 1 + ups.growthPct / 100;
      const lim = ups.maxLoadingPct / 100;
      const reqByKva = (loadKva * g) / lim;
      const reqByKw = (loadKw * g) / (lim * ups.outputPf);
      if (nearAny(reqByKva, STANDARD_UPS_KVA) || nearAny(reqByKw, STANDARD_UPS_KVA)) continue;

      const fits = (k: number) => k * lim >= loadKva * g && k * ups.outputPf * lim >= loadKw * g;
      const expected = STANDARD_UPS_KVA.find(fits);
      const msg = fmtCase(i, 'sizeUps', {
        loadKva,
        loadKw,
        growthPct: ups.growthPct,
        maxLoadingPct: ups.maxLoadingPct,
        outputPf: ups.outputPf,
        expected,
        got: { upsKva: r.upsKva, loadingPct: r.loadingPct }
      });

      if (expected !== undefined) {
        expect(r.upsKva, `${msg} [upsKva]`).toBe(expected);
        const smaller = STANDARD_UPS_KVA.filter((k) => k < r.upsKva!);
        expect(smaller.some(fits), `${msg} [no smaller fits]`).toBe(false);
        const expectedLoading = Math.max((loadKva / r.upsKva!) * 100, (loadKw / (r.upsKva! * ups.outputPf)) * 100);
        expect(r.loadingPct, `${msg} [loadingPct defined]`).toBeDefined();
        expect(closeTo(r.loadingPct!, expectedLoading), `${msg} [loadingPct]`).toBe(true);
      } else {
        expect(r.upsKva, `${msg} [undefined when none fits]`).toBeUndefined();
      }
    }
  });

  // Rule 12
  it('sizes a UPS linked to a board for its demand with the fire-only loads in full', () => {
    const rng = makeRng(1212);
    for (let i = 1; i <= CASES; i++) {
      const project = buildRandomProject(rng, {
        mainCount: 1,
        maxLoadKw: i % 4 === 0 ? 400 : 120,
        withFireOnly: true,
        forceFireOnly: i % 2 === 0,
        minCircuitsPerBoard: 1
      });
      const board = pick(rng, project.boards);
      const norm = indepBoardNormalPQ(project, board.id);
      const fire = indepBoardFirePQ(project, board.id);
      const totalP = norm.p + fire.p;
      const totalQ = norm.q + fire.q;
      const totalKva = Math.hypot(totalP, totalQ);
      const linked = sizeUps(project, randUpsSystem(rng, { boardId: board.id, loads: [] }));
      const msg = fmtCase(i, `board=${board.id}`, {
        norm,
        fire,
        totalKva,
        linkedLoadKva: linked.loadKva,
        linkedLoadKw: linked.loadKw
      });

      expect(closeTo(linked.loadKw, totalP), `${msg} [kW with fire-only]`).toBe(true);
      expect(closeTo(linked.loadKva, totalKva), `${msg} [kVA with fire-only]`).toBe(true);
    }
  });

  // Rule 13
  it('sizes VRLA and Li-ion battery Ah and strings to cover required Ah and requested autonomy', () => {
    const rng = makeRng(1313);
    for (let i = 1; i <= CASES; i++) {
      const project = buildRandomProject(rng, { mainCount: 1, maxLoadKw: 10 });
      const loadKw = randRange(rng, 0.5, 120);
      const ups = randUpsSystem(rng, {
        loads: [{ id: 'L1', name: 'Load', qty: 1, w: loadKw * 1000, pf: 0.9 }]
      });
      const r = sizeUps(project, ups);

      const expectedStringV = r.blocksPerString * ups.blockV;
      const g = 1 + ups.growthPct / 100;
      const hours = ups.autonomyMin / 60;
      const expectedReqAh =
        (((loadKw * g) / ups.inverterEff) * 1000 * hours / expectedStringV / r.rate) *
        ups.ageing *
        ups.tempFactor *
        ups.designMargin;
      const msg = fmtCase(i, `chem=${ups.chem} autonomy=${ups.autonomyMin.toFixed(1)}min`, {
        loadKw,
        ups: {
          chem: ups.chem,
          autonomyMin: ups.autonomyMin,
          dcVoltage: ups.dcVoltage,
          blockV: ups.blockV,
          growthPct: ups.growthPct,
          inverterEff: ups.inverterEff,
          ageing: ups.ageing,
          tempFactor: ups.tempFactor,
          designMargin: ups.designMargin
        },
        expectedStringV,
        expectedReqAh,
        got: { stringV: r.stringV, rate: r.rate, requiredAh: r.requiredAh, blockAh: r.blockAh, strings: r.strings, runtimeMin: r.runtimeMin }
      });

      expect(closeTo(r.stringV, expectedStringV), `${msg} [stringV]`).toBe(true);
      expect(closeTo(r.requiredAh, expectedReqAh), `${msg} [requiredAh]`).toBe(true);

      if (r.blockAh !== undefined) {
        const installedAh = r.blockAh * r.strings;
        const sizes = ups.chem === 'vrla' ? VRLA_BLOCK_AH : LI_MODULE_AH;
        expect(sizes.includes(r.blockAh), `${msg} [blockAh in list]`).toBe(true);
        expect(installedAh >= expectedReqAh - ABS_TOL - REL_TOL * expectedReqAh, `${msg} [installedAh >= requiredAh]`).toBe(true);
        expect(r.runtimeMin, `${msg} [runtimeMin defined]`).toBeDefined();
        expect(r.runtimeMin! >= ups.autonomyMin - ABS_TOL - REL_TOL * ups.autonomyMin, `${msg} [runtimeMin >= autonomyMin]`).toBe(true);
      }
    }
  });

  // Rule 14
  it('sizes the battery DC breaker to 1.25 x end-of-discharge current at the UPS rating or flags no-fit', () => {
    const rng = makeRng(1414);
    let noFitCount = 0;
    for (let i = 1; i <= CASES; i++) {
      const project = buildRandomProject(rng, { mainCount: 1, maxLoadKw: 10 });
      const loadKw = randRange(rng, 1, i % 4 === 0 ? 700 : 200);
      const ups = randUpsSystem(rng, {
        loads: [{ id: 'L1', name: 'Load', qty: 1, w: loadKw * 1000, pf: 0.9 }]
      });
      const r = sizeUps(project, ups);

      const g = 1 + ups.growthPct / 100;
      const dcKw = Math.max(loadKw * g, r.upsKva === undefined ? 0 : r.upsKva * ups.outputPf) / ups.inverterEff;
      const stringV = r.blocksPerString * ups.blockV;
      const vEnd = ups.chem === 'vrla' ? (stringV / 2) * (ups.endCellV ?? 1.75) : r.blocksPerString * (ups.endModuleV ?? ups.blockV * (2.8 / 3.2));
      const iEnd = (dcKw * 1000) / vEnd;
      const reqA = 1.25 * iEnd;
      if (nearAny(reqA, DC_BREAKERS)) continue;

      const msg = fmtCase(i, `chem=${ups.chem} reqA=${reqA.toFixed(2)}`, {
        loadKw,
        dcVoltage: ups.dcVoltage,
        vEnd,
        iEnd,
        reqA,
        got: { dcBreakerRequiredA: r.dcBreakerRequiredA, dcBreakerA: r.dcBreakerA, dcBreakerNoFit: r.dcBreakerNoFit }
      });

      expect(closeTo(r.dcBreakerRequiredA, reqA), `${msg} [dcBreakerRequiredA]`).toBe(true);
      const expectedBreaker = DC_BREAKERS.find((a) => a >= reqA);
      if (expectedBreaker !== undefined) {
        expect(r.dcBreakerA, `${msg} [dcBreakerA]`).toBe(expectedBreaker);
        expect(r.dcBreakerA! >= reqA - ABS_TOL - REL_TOL * reqA, `${msg} [covers required]`).toBe(true);
        expect(r.dcBreakerNoFit, `${msg} [dcBreakerNoFit false]`).toBe(false);
      } else {
        noFitCount++;
        expect(r.dcBreakerA, `${msg} [dcBreakerA undefined]`).toBeUndefined();
        expect(r.dcBreakerNoFit, `${msg} [dcBreakerNoFit true]`).toBe(true);
      }
    }
    expect(noFitCount, 'expected some dcBreakerNoFit cases').toBeGreaterThan(0);
  });

  // Rule 15
  it('rejects bad UPS inputs with no upsKva, no blockAh and an inputIssue', () => {
    const rng = makeRng(1515);
    const badFields = ['autonomyMin', 'dcVoltage', 'blockV', 'inverterEff', 'outputPf', 'maxLoadingPct'] as const;
    for (let i = 1; i <= CASES; i++) {
      const project = buildRandomProject(rng, { mainCount: 1, maxLoadKw: 10 });
      const field = pick(rng, badFields);
      let badVal: number;
      if (field === 'maxLoadingPct') {
        const kind = randInt(rng, 0, 3);
        badVal = kind === 0 ? 0 : kind === 1 ? -randRange(rng, 1, 50) : kind === 2 ? Number.NaN : randRange(rng, 100.1, 200);
      } else {
        const kind = randInt(rng, 0, 2);
        badVal = kind === 0 ? Number.NaN : kind === 1 ? 0 : -randRange(rng, 0.1, 100);
      }

      const ups = randUpsSystem(rng, {
        loads: [{ id: 'L1', name: 'Load', qty: 1, w: 10000, pf: 0.9 }],
        [field]: badVal
      });
      const r = sizeUps(project, ups);
      const msg = fmtCase(i, `${field}=${String(badVal)}`, { field, badVal, upsKva: r.upsKva, blockAh: r.blockAh, inputIssue: r.inputIssue });

      expect(r.upsKva, `${msg} [upsKva undefined]`).toBeUndefined();
      expect(r.blockAh, `${msg} [blockAh undefined]`).toBeUndefined();
      expect(Boolean(r.inputIssue), `${msg} [inputIssue set]`).toBe(true);
    }
  });

  // Rule 16
  it('never shrinks transformer, generator, UPS or required Ah when raising load, growth or autonomy', () => {
    const rng = makeRng(1616);
    for (let i = 1; i <= CASES; i++) {
      const base = buildRandomProject(rng, { mainCount: 1, maxLoadKw: 150, withStandby: true, minCircuitsPerBoard: 1 });
      const plan = randPlan(rng);
      const normalCircuit = base.feeders.find((f) => !f.feedsBoardId && !f.generation && !f.standbyUnit && !f.fireOnly);

      // 1. Raise one load -> transformer and generator never smaller.
      if (normalCircuit) {
        const bumpedLoad = cloneProject(base);
        const target = bumpedLoad.feeders.find((f) => f.id === normalCircuit.id)!;
        target.loadKw += randRange(rng, 1, 100);

        const txA = sizeTransformers(cloneProject(base), plan)[0];
        const txB = sizeTransformers(cloneProject(bumpedLoad), plan)[0];
        const txCapA = (txA.recommendedKva ?? 0) * txA.split;
        const txCapB = (txB.recommendedKva ?? 0) * txB.split;
        expect(
          txCapB >= txCapA - ABS_TOL,
          fmtCase(i, 'raise load -> tx', { id: normalCircuit.id, txCapA, txCapB })
        ).toBe(true);

        const gA = sizeGenerator(cloneProject(base));
        const gB = sizeGenerator(cloneProject(bumpedLoad));
        if (gA.recommendedKva !== undefined && gB.recommendedKva !== undefined) {
          expect(
            gB.recommendedKva >= gA.recommendedKva,
            fmtCase(i, 'raise load -> sizeGenerator', { id: normalCircuit.id, a: gA.recommendedKva, b: gB.recommendedKva })
          ).toBe(true);
        }

        const gbA = sizeGeneratorByBoards(cloneProject(base), plan);
        const gbB = sizeGeneratorByBoards(cloneProject(bumpedLoad), plan);
        if (gbA.recommendedKva !== undefined && gbB.recommendedKva !== undefined) {
          expect(
            gbB.recommendedKva >= gbA.recommendedKva,
            fmtCase(i, 'raise load -> sizeGeneratorByBoards', { id: normalCircuit.id, a: gbA.recommendedKva, b: gbB.recommendedKva })
          ).toBe(true);
        }
      }

      // 2. Raise growth -> transformer never smaller.
      const bumpedGrowth = cloneProject(base);
      bumpedGrowth.studySettings = {
        ...bumpedGrowth.studySettings,
        futureGrowthPct: (bumpedGrowth.studySettings?.futureGrowthPct ?? 20) + randRange(rng, 1, 30)
      };
      const txGA = sizeTransformers(cloneProject(base), plan)[0];
      const txGB = sizeTransformers(cloneProject(bumpedGrowth), plan)[0];
      expect(
        (txGB.recommendedKva ?? 0) * txGB.split >= (txGA.recommendedKva ?? 0) * txGA.split - ABS_TOL,
        fmtCase(i, 'raise growth -> tx', { a: txGA.recommendedKva, splitA: txGA.split, b: txGB.recommendedKva, splitB: txGB.split })
      ).toBe(true);

      // 3. UPS: raise load, growth, or autonomy -> upsKva and requiredAh never smaller.
      const baseKw = randRange(rng, 1, 150);
      const upsBase = randUpsSystem(rng, { loads: [{ id: 'L1', name: 'Load', qty: 1, w: baseKw * 1000, pf: 0.9 }] });
      const rBase = sizeUps(cloneProject(base), upsBase);

      const upsMoreLoad = { ...upsBase, loads: [{ id: 'L1', name: 'Load', qty: 1, w: (baseKw + randRange(rng, 1, 80)) * 1000, pf: 0.9 }] };
      const rMoreLoad = sizeUps(cloneProject(base), upsMoreLoad);
      if (rBase.upsKva !== undefined && rMoreLoad.upsKva !== undefined) {
        expect(rMoreLoad.upsKva >= rBase.upsKva, fmtCase(i, 'raise load -> upsKva', { a: rBase.upsKva, b: rMoreLoad.upsKva })).toBe(true);
      }
      expect(rMoreLoad.requiredAh >= rBase.requiredAh - ABS_TOL - REL_TOL * rBase.requiredAh, fmtCase(i, 'raise load -> requiredAh', { a: rBase.requiredAh, b: rMoreLoad.requiredAh })).toBe(true);

      const upsMoreGrowth = { ...upsBase, growthPct: upsBase.growthPct + randRange(rng, 1, 30) };
      const rMoreGrowth = sizeUps(cloneProject(base), upsMoreGrowth);
      if (rBase.upsKva !== undefined && rMoreGrowth.upsKva !== undefined) {
        expect(rMoreGrowth.upsKva >= rBase.upsKva, fmtCase(i, 'raise growth -> upsKva', { a: rBase.upsKva, b: rMoreGrowth.upsKva })).toBe(true);
      }
      expect(rMoreGrowth.requiredAh >= rBase.requiredAh - ABS_TOL - REL_TOL * rBase.requiredAh, fmtCase(i, 'raise growth -> requiredAh', { a: rBase.requiredAh, b: rMoreGrowth.requiredAh })).toBe(true);

      const upsMoreAuto = { ...upsBase, autonomyMin: upsBase.autonomyMin + randRange(rng, 1, 120) };
      const rMoreAuto = sizeUps(cloneProject(base), upsMoreAuto);
      if (rBase.upsKva !== undefined && rMoreAuto.upsKva !== undefined) {
        expect(rMoreAuto.upsKva >= rBase.upsKva, fmtCase(i, 'raise autonomy -> upsKva', { a: rBase.upsKva, b: rMoreAuto.upsKva })).toBe(true);
      }
      expect(rMoreAuto.requiredAh >= rBase.requiredAh - ABS_TOL - REL_TOL * rBase.requiredAh, fmtCase(i, 'raise autonomy -> requiredAh', { a: rBase.requiredAh, b: rMoreAuto.requiredAh })).toBe(true);
    }
  });

  it('gives a transformer a main breaker that carries its full-load current, or none', () => {
    expect(transformerBreakerA(1000, 400)).toBe(1600); // 1,443 A
    expect(transformerBreakerA(2500, 400)).toBe(4000); // 3,608 A
    expect(transformerBreakerA(3150, 400)).toBe(5000); // 4,547 A
    expect(transformerBreakerA(4000, 400)).toBeUndefined(); // 5,774 A
    const mdb: Board = { id: 'M', name: 'M', kind: 'MDB', ratedCurrentA: 1600 };
    expect(withTransformer(mdb, 3150, 400).ratedCurrentA).toBe(5000);
    expect(withTransformer(mdb, 4000, 400).ratedCurrentA).toBe(1600); // left as entered, and flagged as too small
    expect(standbyBreakerA(3150, 400)).toBe(5000);
    expect(standbyBreakerA(4000, 400)).toBe(5774);
  });
});
