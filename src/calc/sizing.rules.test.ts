import { describe, expect, it } from 'vitest';
import { REFERENCE_CABLE_TABLE } from './cableTable';
import { breakerTypeOf, evaluateEarthing } from './earthing';
import { evaluateFeeder, groupFactor, upstreamVoltageDropPct, voltageDropPct } from './electrical';
import {
  STANDARD_BREAKER_A,
  STANDARD_ICU_KA,
  applyAllRecommendations,
  applyRecommendation,
  recommend,
  type SelectionMode
} from './sizing';
import type { Board, BreakerType, Feeder, Project } from '../types';

const CASES = 500;
const NETWORK_CASES = 200;
const REL_TOL = 1e-9;
const SQRT3 = Math.sqrt(3);
const MODES: readonly SelectionMode[] = ['fix', 'optimise'];
const BREAKER_TYPES: readonly (BreakerType | undefined)[] = [undefined, 'B', 'C', 'D', 'MCCB', 'ACB'];
const INCOMER_CSAS = REFERENCE_CABLE_TABLE.filter((c) => c.csaMm2 >= 50).map((c) => c.csaMm2);
const CABLE_BY_CSA = new Map(REFERENCE_CABLE_TABLE.map((c) => [c.csaMm2, c]));

// Ambient correction factors for 90 C XLPE at 5 K steps from 25 C, rounded to 2 decimals.
const AMBIENT_STEPS: readonly (readonly [number, number])[] = Array.from({ length: 10 }, (_, i) => {
  const t = 25 + 5 * i;
  return [t, Math.round(Math.sqrt((90 - t) / 60) * 100) / 100] as const;
});

interface IncomerInput {
  lengthM: number;
  csaMm2: number;
  runs: number;
  breakerRatingA: number;
  breakerIcuKa: number;
}

interface CircuitInput {
  boardId: 'MDB' | 'DB';
  cores: 2 | 4;
  loadKw: number;
  kvar?: number;
  demandFactor: number;
  powerFactor: number;
  lengthM: number;
  csaMm2: number;
  runs: number;
  breakerRatingA: number;
  breakerIcuKa: number;
  breakerType?: BreakerType;
}

interface CaseInput {
  voltageV: number;
  ambientC: number;
  vdLimitPct: number;
  sourceKva: number;
  sourceImpedancePct: number;
  incomer?: IncomerInput;
  circuit: CircuitInput;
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

function randIncomer(rng: () => number): IncomerInput {
  return {
    lengthM: randRange(rng, 5, 50),
    csaMm2: pick(rng, INCOMER_CSAS),
    runs: randInt(rng, 1, 4),
    breakerRatingA: pick(rng, STANDARD_BREAKER_A),
    breakerIcuKa: pick(rng, STANDARD_ICU_KA)
  };
}

function randCase(
  rng: () => number,
  opts: {
    forceBoard?: 'MDB' | 'DB';
    forceCores?: 2 | 4;
    maxLoadKw4?: number;
    randomBreakerType?: boolean;
  } = {}
): CaseInput {
  const onDb = opts.forceBoard ? opts.forceBoard === 'DB' : rng() < 0.5;
  const cores: 2 | 4 = opts.forceCores ?? (rng() < 0.5 ? 4 : 2);
  const maxLoad4 = opts.maxLoadKw4 ?? 600;
  const loadKw = cores === 4 ? randRange(rng, 0.5, maxLoad4) : randRange(rng, 0.2, 20);
  const breakerType = opts.randomBreakerType ? pick(rng, BREAKER_TYPES) : undefined;
  return {
    voltageV: randRange(rng, 380, 415),
    ambientC: randRange(rng, 25, 60),
    vdLimitPct: randRange(rng, 3, 6),
    sourceKva: randRange(rng, 500, 2500),
    sourceImpedancePct: randRange(rng, 4, 7),
    ...(onDb ? { incomer: randIncomer(rng) } : {}),
    circuit: {
      boardId: onDb ? 'DB' : 'MDB',
      cores,
      loadKw,
      demandFactor: randRange(rng, 0.3, 1),
      powerFactor: randRange(rng, 0.7, 1),
      lengthM: randRange(rng, 1, 250),
      csaMm2: pick(rng, REFERENCE_CABLE_TABLE).csaMm2,
      runs: randInt(rng, 1, 2),
      breakerRatingA: pick(rng, STANDARD_BREAKER_A),
      breakerIcuKa: pick(rng, STANDARD_ICU_KA),
      ...(breakerType ? { breakerType } : {})
    }
  };
}

// Fresh project object per case/variation so per-project memoisation never leaks.
function buildProject(input: CaseInput): { project: Project; circuit: Feeder; incomer?: Feeder } {
  const boards: Board[] = [
    {
      id: 'MDB',
      name: 'MDB',
      sourceKva: input.sourceKva,
      sourceImpedancePct: input.sourceImpedancePct
    }
  ];
  const feeders: Feeder[] = [];
  let incomer: Feeder | undefined;

  if (input.incomer) {
    boards.push({ id: 'DB', name: 'DB', upstreamId: 'MDB' });
    incomer = {
      id: 'INC1',
      boardId: 'MDB',
      name: 'MDB to DB',
      feedsBoardId: 'DB',
      loadKw: 0,
      demandFactor: 1,
      powerFactor: 0.9,
      lengthM: input.incomer.lengthM,
      cableCsaMm2: input.incomer.csaMm2,
      cores: 4,
      ...(input.incomer.runs > 1 ? { parallel: input.incomer.runs } : {}),
      breakerRatingA: input.incomer.breakerRatingA,
      breakerIcuKa: input.incomer.breakerIcuKa
    };
    feeders.push(incomer);
  }

  const circuit: Feeder = {
    id: 'C1',
    boardId: input.circuit.boardId,
    name: 'Load 1',
    loadKw: input.circuit.loadKw,
    ...(input.circuit.kvar !== undefined ? { kvar: input.circuit.kvar } : {}),
    demandFactor: input.circuit.demandFactor,
    powerFactor: input.circuit.powerFactor,
    lengthM: input.circuit.lengthM,
    cableCsaMm2: input.circuit.csaMm2,
    cores: input.circuit.cores,
    ...(input.circuit.runs > 1 ? { parallel: input.circuit.runs } : {}),
    breakerRatingA: input.circuit.breakerRatingA,
    breakerIcuKa: input.circuit.breakerIcuKa,
    ...(input.circuit.breakerType ? { breakerType: input.circuit.breakerType } : {})
  };
  feeders.push(circuit);

  const project: Project = {
    name: 'SizingRuleTest',
    voltageV: input.voltageV,
    frequencyHz: 50,
    ambientC: input.ambientC,
    vdLimitPct: input.vdLimitPct,
    updatedAt: '',
    boards,
    feeders
  };
  return { project, circuit, incomer };
}

function replaceFeeder(project: Project, updated: Feeder): Project {
  return {
    ...project,
    boards: project.boards.map((b) => ({ ...b })),
    feeders: project.feeders.map((f) => (f.id === updated.id ? { ...updated } : { ...f }))
  };
}

// Independent electrical figures (do not call the app for these).
function indepIb(input: CaseInput): number {
  const c = input.circuit;
  if (c.kvar !== undefined) {
    return (c.kvar * 1000) / (SQRT3 * input.voltageV);
  }
  const pW = c.loadKw * 1000 * c.demandFactor;
  if (c.cores === 4) {
    return pW / (SQRT3 * input.voltageV * c.powerFactor);
  }
  const u0 = input.voltageV / SQRT3;
  return pW / (u0 * c.powerFactor);
}

function indepAmbientFactor(ambientC: number): number {
  if (ambientC <= AMBIENT_STEPS[0][0]) return AMBIENT_STEPS[0][1];
  const last = AMBIENT_STEPS[AMBIENT_STEPS.length - 1];
  if (ambientC >= last[0]) return last[1];
  const idx = Math.floor((ambientC - 25) / 5);
  const [t0, f0] = AMBIENT_STEPS[idx];
  const [t1, f1] = AMBIENT_STEPS[idx + 1];
  return f0 + ((ambientC - t0) / (t1 - t0)) * (f1 - f0);
}

function indepIz(csaMm2: number, runs: number, ambientC: number): number {
  const spec = CABLE_BY_CSA.get(csaMm2);
  if (!spec) throw new Error(`Unknown cable CSA: ${csaMm2}`);
  return spec.ampacityA * indepAmbientFactor(ambientC) * groupFactor(runs) * runs;
}

function indepBoardFaultKa(input: CaseInput): number {
  const zTxMag = (input.voltageV * input.voltageV * (input.sourceImpedancePct / 100)) / (input.sourceKva * 1000);
  const rTx = zTxMag / Math.sqrt(1 + 25);
  const xTx = 5 * rTx;
  let r = rTx;
  let x = xTx;
  if (input.circuit.boardId === 'DB' && input.incomer) {
    const spec = CABLE_BY_CSA.get(input.incomer.csaMm2);
    if (!spec) throw new Error(`Unknown incomer CSA: ${input.incomer.csaMm2}`);
    const km = input.incomer.lengthM / 1000;
    r += (spec.rOhmPerKm20C * km) / input.incomer.runs;
    x += (spec.xOhmPerKm * km) / input.incomer.runs;
  }
  return (1.05 * input.voltageV) / (SQRT3 * Math.hypot(r, x)) / 1000;
}

function indepOwnVdPct(
  ib: number,
  csaMm2: number,
  runs: number,
  lengthM: number,
  cores: 2 | 4,
  cosPhi: number,
  voltageV: number
): number {
  const spec = CABLE_BY_CSA.get(csaMm2);
  if (!spec) throw new Error(`Unknown cable CSA: ${csaMm2}`);
  const sinPhi = Math.sqrt(Math.max(0, 1 - cosPhi * cosPhi));
  const k = cores === 4 ? SQRT3 : 2;
  const vRef = cores === 4 ? voltageV : voltageV / SQRT3;
  const dropV = (k * ib * lengthM * (1.2 * spec.rOhmPerKm20C * cosPhi + spec.xOhmPerKm * sinPhi)) / runs / 1000;
  return (dropV / vRef) * 100;
}

function nextStandard(list: readonly number[], value: number): number | undefined {
  return list.find((x) => x >= value - 1e-9);
}

function mentionsEarthFault(note: string | undefined): boolean {
  return note !== undefined && /earth fault/i.test(note);
}

function cableRank(csaMm2: number | undefined, runs: number | undefined): number {
  if (csaMm2 === undefined) return Number.POSITIVE_INFINITY;
  return (runs ?? 1) * 10000 + csaMm2;
}

function fmtCase(caseNo: number, label: string, input: unknown): string {
  return `case #${caseNo} (${label}) inputs=${JSON.stringify(input)}`;
}

function fitsRule10(ratingA: number, type: BreakerType, mode: SelectionMode): boolean {
  if (ratingA > 1600) return type === 'ACB';
  if (ratingA >= 80) return type === 'MCCB' || (mode === 'fix' && type === 'ACB');
  return true;
}

describe('breaker and cable selection rules', () => {
  it('selects the smallest standard breaker at or above Ib / 0.85 in optimise and keeps adequate breakers in fix', () => {
    const rng = makeRng(1001);
    for (let i = 1; i <= CASES; i++) {
      const input = randCase(rng);
      const ib = indepIb(input);
      const minReq = ib / 0.85;
      const expectedOpt = nextStandard(STANDARD_BREAKER_A, minReq);
      const msg = fmtCase(i, `ib=${ib.toFixed(2)}`, input);
      expect(expectedOpt, `${msg} [expected standard breaker]`).toBeDefined();

      const { project: pOpt, circuit: cOpt } = buildProject(input);
      const rOpt = recommend(pOpt, cOpt, 'optimise');
      expect(rOpt.breakerRatingA, `${msg} [optimise]`).toBe(expectedOpt);

      const { project: pFix, circuit: cFix } = buildProject(input);
      const rFix = recommend(pFix, cFix, 'fix');
      expect(rFix.breakerRatingA, `${msg} [fix defined]`).toBeDefined();
      expect(rFix.breakerRatingA! >= expectedOpt!, `${msg} [fix >= min]`).toBe(true);
      if (input.circuit.breakerRatingA >= expectedOpt!) {
        expect(rFix.breakerRatingA, `${msg} [fix keeps adequate]`).toBe(input.circuit.breakerRatingA);
      } else {
        expect(rFix.breakerRatingA, `${msg} [fix upsizes to min]`).toBe(expectedOpt);
      }
    }
  });

  it('maintains Ib <= In <= Iz coordination whenever a breaker and cable are recommended', () => {
    const rng = makeRng(2002);
    for (let i = 1; i <= CASES; i++) {
      const input = randCase(rng);
      const ib = indepIb(input);
      for (const mode of MODES) {
        const { project, circuit } = buildProject(input);
        const r = recommend(project, circuit, mode);
        if (r.breakerRatingA === undefined || r.cableCsaMm2 === undefined) continue;
        const runs = r.parallel ?? 1;
        const iz = indepIz(r.cableCsaMm2, runs, input.ambientC);
        const msg = fmtCase(i, `${mode} In=${r.breakerRatingA} csa=${r.cableCsaMm2}x${runs}`, input);
        expect(ib <= r.breakerRatingA * (1 + REL_TOL), `${msg} [Ib=${ib} <= In=${r.breakerRatingA}]`).toBe(true);
        expect(r.breakerRatingA <= iz * (1 + REL_TOL), `${msg} [In=${r.breakerRatingA} <= Iz=${iz}]`).toBe(true);
      }
    }
  });

  it('chooses breaking capacity at or above the independent board fault and minimal in optimise', () => {
    const rng = makeRng(3003);
    for (let i = 1; i <= CASES; i++) {
      const input = randCase(rng);
      const ikKa = indepBoardFaultKa(input);
      const expectedOpt = nextStandard(STANDARD_ICU_KA, ikKa);
      const msg = fmtCase(i, `ik=${ikKa.toFixed(3)}kA`, input);
      expect(expectedOpt, `${msg} [expected standard Icu]`).toBeDefined();

      const { project: pOpt, circuit: cOpt } = buildProject(input);
      const rOpt = recommend(pOpt, cOpt, 'optimise');
      expect(rOpt.breakerIcuKa, `${msg} [optimise]`).toBe(expectedOpt);

      const { project: pFix, circuit: cFix } = buildProject(input);
      const rFix = recommend(pFix, cFix, 'fix');
      expect(rFix.breakerIcuKa, `${msg} [fix defined]`).toBeDefined();
      expect(rFix.breakerIcuKa! >= ikKa * (1 - REL_TOL), `${msg} [fix Icu=${rFix.breakerIcuKa} >= Ik=${ikKa}]`).toBe(true);
    }
  });

  it('keeps total voltage drop within 85% of the limit for load circuits and 1% for incomers', () => {
    const rng = makeRng(4004);
    for (let i = 1; i <= CASES; i++) {
      const input = randCase(rng);
      const ib = indepIb(input);
      const limit = 0.85 * input.vdLimitPct;
      for (const mode of MODES) {
        const { project, circuit } = buildProject(input);
        const r = recommend(project, circuit, mode);
        if (r.cableCsaMm2 !== undefined) {
          const runs = r.parallel ?? 1;
          const ownVd = indepOwnVdPct(ib, r.cableCsaMm2, runs, input.circuit.lengthM, input.circuit.cores, input.circuit.powerFactor, input.voltageV);
          const upVd = upstreamVoltageDropPct(project, input.circuit.boardId);
          const totalVd = ownVd + upVd;
          const msg = fmtCase(i, `load ${mode} vd=${totalVd.toFixed(4)}/${limit.toFixed(4)}`, input);
          expect(totalVd <= limit + REL_TOL * Math.max(limit, 1), msg).toBe(true);
        }
      }

      // Also verify an MDB -> DB incomer on every case.
      const dbInput = randCase(rng, { forceBoard: 'DB' });
      for (const mode of MODES) {
        const { project, incomer } = buildProject(dbInput);
        const rInc = recommend(project, incomer!, mode);
        if (rInc.cableCsaMm2 !== undefined) {
          const appliedInc = applyRecommendation(incomer!, rInc);
          const nextProject = replaceFeeder(project, appliedInc);
          const incVd = voltageDropPct(appliedInc, nextProject);
          const msg = fmtCase(i, `incomer ${mode} vd=${incVd.toFixed(4)}`, dbInput);
          expect(incVd <= 1 + REL_TOL, msg).toBe(true);
        }
      }
    }
  });

  it('picks the smallest allowed cable in runs-then-size order in optimise when earth fault does not intervene', () => {
    const rng = makeRng(5005);
    for (let i = 1; i <= CASES; i++) {
      const input = randCase(rng);
      const { project, circuit } = buildProject(input);
      const r = recommend(project, circuit, 'optimise');
      if (r.breakerRatingA === undefined || r.cableCsaMm2 === undefined) continue;
      if (mentionsEarthFault(r.note)) continue;

      const ib = indepIb(input);
      const maxRuns = ib > 1000 ? 8 : 4;
      const requiredIz = Math.max(ib, r.breakerRatingA);
      const budget = 0.85 * input.vdLimitPct - upstreamVoltageDropPct(project, input.circuit.boardId);
      const chosenRuns = r.parallel ?? 1;
      const chosenRank = cableRank(r.cableCsaMm2, chosenRuns);
      const msg = fmtCase(i, `chosen=${r.cableCsaMm2}x${chosenRuns} In=${r.breakerRatingA}`, input);

      for (let runs = 1; runs <= maxRuns; runs++) {
        for (const spec of REFERENCE_CABLE_TABLE) {
          if (runs > 1 && spec.csaMm2 < 50) continue;
          if (cableRank(spec.csaMm2, runs) >= chosenRank) continue;
          const iz = indepIz(spec.csaMm2, runs, input.ambientC);
          const vd = indepOwnVdPct(ib, spec.csaMm2, runs, input.circuit.lengthM, input.circuit.cores, input.circuit.powerFactor, input.voltageV);
          const fitsIz = iz >= requiredIz * (1 + REL_TOL);
          const fitsVd = vd <= budget - REL_TOL * Math.max(Math.abs(budget), 1);
          expect(
            fitsIz && fitsVd,
            `${msg} [earlier ${spec.csaMm2}x${runs} fits: Iz=${iz.toFixed(2)}>=${requiredIz}, vd=${vd.toFixed(4)}<=${budget.toFixed(4)}]`
          ).toBe(false);
        }
      }
    }
  });

  it('reports no fit when no allowed cable qualifies and omits the breaker above 4000 A', () => {
    const rng = makeRng(6006);
    let noCableCount = 0;
    let overBreakerCount = 0;

    for (let i = 1; i <= CASES; i++) {
      const input = randCase(rng, { maxLoadKw4: 4000 });
      const ib = indepIb(input);
      const maxRuns = ib > 1000 ? 8 : 4;

      for (const mode of MODES) {
        const { project, circuit } = buildProject(input);
        const r = recommend(project, circuit, mode);
        const msg = fmtCase(i, `${mode} ib=${ib.toFixed(2)}`, input);

        if (ib / 0.85 > 4000 + REL_TOL * 4000) {
          if (mode === 'optimise') overBreakerCount++;
          expect(r.breakerRatingA, `${msg} [breakerRatingA undefined]`).toBeUndefined();
          expect(r.note, `${msg} [over-breaker note]`).toMatch(/above.*breaker/i);
        } else if (r.breakerRatingA !== undefined && r.cableCsaMm2 === undefined) {
          if (mode === 'optimise') noCableCount++;
          expect(r.note?.startsWith('No cable fits'), `${msg} [note=${r.note}]`).toBe(true);
          const requiredIz = Math.max(ib, r.breakerRatingA);
          const budget = 0.85 * input.vdLimitPct - upstreamVoltageDropPct(project, input.circuit.boardId);

          for (let runs = 1; runs <= maxRuns; runs++) {
            for (const spec of REFERENCE_CABLE_TABLE) {
              if (runs > 1 && spec.csaMm2 < 50) continue;
              const iz = indepIz(spec.csaMm2, runs, input.ambientC);
              const vd = indepOwnVdPct(ib, spec.csaMm2, runs, input.circuit.lengthM, input.circuit.cores, input.circuit.powerFactor, input.voltageV);
              const fitsIz = iz >= requiredIz * (1 + REL_TOL);
              const fitsVd = vd <= budget - REL_TOL * Math.max(Math.abs(budget), 1);
              expect(
                fitsIz && fitsVd,
                `${msg} [${spec.csaMm2}x${runs} unexpectedly fits: Iz=${iz.toFixed(2)}>=${requiredIz}, vd=${vd.toFixed(4)}<=${budget.toFixed(4)}]`
              ).toBe(false);
            }
          }
        }
      }
    }

    expect(noCableCount, `only ${noCableCount} no-cable-fits cases`).toBeGreaterThanOrEqual(20);
    expect(overBreakerCount, `only ${overBreakerCount} over-4000A cases`).toBeGreaterThanOrEqual(20);
  });

  it('settles with changed false when recommend is re-run after applyRecommendation', () => {
    const rng = makeRng(7007);
    for (let i = 1; i <= CASES; i++) {
      const input = randCase(rng, { randomBreakerType: true });
      for (const mode of MODES) {
        const { project, circuit } = buildProject(input);
        const r1 = recommend(project, circuit, mode);
        if (r1.breakerRatingA === undefined || r1.cableCsaMm2 === undefined) continue;
        const applied = applyRecommendation(circuit, r1);
        const nextProject = replaceFeeder(project, applied);
        const r2 = recommend(nextProject, applied, mode);
        const msg = fmtCase(i, `${mode} r1=${JSON.stringify({ in: r1.breakerRatingA, icu: r1.breakerIcuKa, csa: r1.cableCsaMm2, par: r1.parallel, type: r1.breakerType, cpc: r1.cpcMm2, note: r1.note })} r2=${JSON.stringify({ in: r2.breakerRatingA, icu: r2.breakerIcuKa, csa: r2.cableCsaMm2, par: r2.parallel, type: r2.breakerType, cpc: r2.cpcMm2, note: r2.note })}`, input);
        expect(r2.changed, msg).toBe(false);
      }
    }
  });

  it('never lowers breaker, Icu or cable Iz in fix mode for already adequate circuits and leaves them unchanged when breaker type fits', () => {
    const rng = makeRng(8008);
    let adequateCount = 0;

    for (let i = 1; i <= CASES; i++) {
      let input = randCase(rng, { randomBreakerType: true });

      // Construct oversized-but-adequate cases on a share of iterations so at least 50 are guaranteed.
      if (i % 4 === 0) {
        const { project: baseProj, circuit: baseCirc } = buildProject(input);
        const opt = recommend(baseProj, baseCirc, 'optimise');
        if (opt.breakerRatingA !== undefined && opt.breakerIcuKa !== undefined && opt.cableCsaMm2 !== undefined) {
          const inIdx = STANDARD_BREAKER_A.indexOf(opt.breakerRatingA);
          const icuIdx = STANDARD_ICU_KA.indexOf(opt.breakerIcuKa);
          const biggerIn = STANDARD_BREAKER_A[Math.min(inIdx + 1, STANDARD_BREAKER_A.length - 1)];
          const biggerIcu = STANDARD_ICU_KA[Math.min(icuIdx + 1, STANDARD_ICU_KA.length - 1)];
          const optRuns = opt.parallel ?? 1;
          const biggerCable = REFERENCE_CABLE_TABLE.find(
            (c) => c.csaMm2 > opt.cableCsaMm2! && indepIz(c.csaMm2, optRuns, input.ambientC) >= biggerIn * (1 + REL_TOL)
          );
          if (biggerCable) {
            const typeForIn: BreakerType = biggerIn > 1600 ? 'ACB' : biggerIn >= 80 ? (rng() < 0.3 ? 'ACB' : 'MCCB') : 'C';
            input = {
              ...input,
              circuit: {
                ...input.circuit,
                breakerRatingA: biggerIn,
                breakerIcuKa: biggerIcu,
                csaMm2: biggerCable.csaMm2,
                runs: optRuns,
                breakerType: typeForIn
              }
            };
          }
        }
      }

      const { project, circuit } = buildProject(input);
      const ib = indepIb(input);
      const minIn = nextStandard(STANDARD_BREAKER_A, ib / 0.85);
      const presentRuns = input.circuit.runs;
      const presentIz = indepIz(input.circuit.csaMm2, presentRuns, input.ambientC);
      const ikKa = indepBoardFaultKa(input);
      const ownVd = indepOwnVdPct(ib, input.circuit.csaMm2, presentRuns, input.circuit.lengthM, input.circuit.cores, input.circuit.powerFactor, input.voltageV);
      const upVd = upstreamVoltageDropPct(project, input.circuit.boardId);
      const limit = 0.85 * input.vdLimitPct;

      const meets1 = minIn !== undefined && input.circuit.breakerRatingA >= minIn;
      const meets2 = ib <= input.circuit.breakerRatingA * (1 + REL_TOL) && input.circuit.breakerRatingA <= presentIz * (1 + REL_TOL);
      const meets3 = input.circuit.breakerIcuKa >= ikKa * (1 - REL_TOL);
      const meets4 = ownVd + upVd <= limit + REL_TOL * Math.max(limit, 1);
      if (!meets1 || !meets2 || !meets3 || !meets4) continue;

      const earthing = evaluateEarthing(project, circuit);
      if (earthing.disconnection === 'bad' || earthing.adiabatic === 'bad') continue;

      adequateCount++;
      const rFix = recommend(project, circuit, 'fix');
      const msg = fmtCase(i, `adequate present=${input.circuit.breakerRatingA}A/${input.circuit.breakerIcuKa}kA/${input.circuit.csaMm2}x${presentRuns}`, input);
      expect(rFix.breakerRatingA, `${msg} [breaker defined]`).toBeDefined();
      expect(rFix.breakerIcuKa, `${msg} [Icu defined]`).toBeDefined();
      expect(rFix.cableCsaMm2, `${msg} [cable defined]`).toBeDefined();
      expect(rFix.breakerRatingA! >= input.circuit.breakerRatingA, `${msg} [In not lowered]`).toBe(true);
      expect(rFix.breakerIcuKa! >= input.circuit.breakerIcuKa, `${msg} [Icu not lowered]`).toBe(true);

      const recIz = indepIz(rFix.cableCsaMm2!, rFix.parallel ?? 1, input.ambientC);
      expect(recIz >= presentIz * (1 - REL_TOL), `${msg} [Iz=${recIz} >= ${presentIz}]`).toBe(true);

      const presentType = breakerTypeOf(circuit);
      if (fitsRule10(input.circuit.breakerRatingA, presentType, 'fix')) {
        expect(rFix.changed, `${msg} [changed false, note=${rFix.note}]`).toBe(false);
      }
    }

    expect(adequateCount, `only ${adequateCount} adequate cases checked`).toBeGreaterThanOrEqual(50);
  });

  it('moves breaker and cable choice monotonically with higher load, longer cable and hotter ambient in optimise', () => {
    const rng = makeRng(9009);
    for (let i = 1; i <= CASES; i++) {
      const base = randCase(rng);

      // Higher load never gives a smaller breaker or an earlier cable choice.
      const maxKw = base.circuit.cores === 4 ? 600 : 20;
      const loadA = randRange(rng, base.circuit.cores === 4 ? 0.5 : 0.2, maxKw * 0.85);
      const loadB = randRange(rng, loadA + 0.1, maxKw);
      const inLoadA: CaseInput = { ...base, circuit: { ...base.circuit, loadKw: loadA } };
      const inLoadB: CaseInput = { ...base, circuit: { ...base.circuit, loadKw: loadB } };
      const pLoadA = buildProject(inLoadA);
      const pLoadB = buildProject(inLoadB);
      const rLoadA = recommend(pLoadA.project, pLoadA.circuit, 'optimise');
      const rLoadB = recommend(pLoadB.project, pLoadB.circuit, 'optimise');
      const loadMsg = fmtCase(i, `load ${loadA.toFixed(2)} -> ${loadB.toFixed(2)} kW`, base);
      if (rLoadA.breakerRatingA !== undefined && rLoadB.breakerRatingA !== undefined) {
        expect(rLoadB.breakerRatingA >= rLoadA.breakerRatingA, `${loadMsg} [breaker ${rLoadA.breakerRatingA} -> ${rLoadB.breakerRatingA}]`).toBe(true);
      }
      if (!mentionsEarthFault(rLoadA.note) && !mentionsEarthFault(rLoadB.note)) {
        expect(
          cableRank(rLoadB.cableCsaMm2, rLoadB.parallel) >= cableRank(rLoadA.cableCsaMm2, rLoadA.parallel),
          `${loadMsg} [cable ${rLoadA.cableCsaMm2}x${rLoadA.parallel ?? 1} -> ${rLoadB.cableCsaMm2}x${rLoadB.parallel ?? 1}]`
        ).toBe(true);
      }

      // Longer cable never gives an earlier cable choice.
      const lenA = randRange(rng, 1, 210);
      const lenB = randRange(rng, lenA + 1, 250);
      const pLenA = buildProject({ ...base, circuit: { ...base.circuit, lengthM: lenA } });
      const pLenB = buildProject({ ...base, circuit: { ...base.circuit, lengthM: lenB } });
      const rLenA = recommend(pLenA.project, pLenA.circuit, 'optimise');
      const rLenB = recommend(pLenB.project, pLenB.circuit, 'optimise');
      const lenMsg = fmtCase(i, `length ${lenA.toFixed(1)} -> ${lenB.toFixed(1)} m`, base);
      if (!mentionsEarthFault(rLenA.note) && !mentionsEarthFault(rLenB.note)) {
        expect(
          cableRank(rLenB.cableCsaMm2, rLenB.parallel) >= cableRank(rLenA.cableCsaMm2, rLenA.parallel),
          `${lenMsg} [cable ${rLenA.cableCsaMm2}x${rLenA.parallel ?? 1} -> ${rLenB.cableCsaMm2}x${rLenB.parallel ?? 1}]`
        ).toBe(true);
      }

      // Hotter ambient never gives an earlier cable choice.
      const ambA = randRange(rng, 25, 55);
      const ambB = randRange(rng, ambA + 0.5, 60);
      const pAmbA = buildProject({ ...base, ambientC: ambA });
      const pAmbB = buildProject({ ...base, ambientC: ambB });
      const rAmbA = recommend(pAmbA.project, pAmbA.circuit, 'optimise');
      const rAmbB = recommend(pAmbB.project, pAmbB.circuit, 'optimise');
      const ambMsg = fmtCase(i, `ambient ${ambA.toFixed(1)} -> ${ambB.toFixed(1)} C`, base);
      if (!mentionsEarthFault(rAmbA.note) && !mentionsEarthFault(rAmbB.note)) {
        expect(
          cableRank(rAmbB.cableCsaMm2, rAmbB.parallel) >= cableRank(rAmbA.cableCsaMm2, rAmbA.parallel),
          `${ambMsg} [cable ${rAmbA.cableCsaMm2}x${rAmbA.parallel ?? 1} -> ${rAmbB.cableCsaMm2}x${rAmbB.parallel ?? 1}]`
        ).toBe(true);
      }
    }
  });

  it('assigns breaker types by rating band and sizes capacitor bank breakers to at least 1.43 x Q / (sqrt3 x U)', () => {
    const rng = makeRng(10010);
    for (let i = 1; i <= CASES; i++) {
      // Allow higher loads on some cases so > 1600 A (ACB) is exercised alongside 80-1600 A.
      const input = randCase(rng, { maxLoadKw4: i % 3 === 0 ? 1800 : 600, randomBreakerType: true });
      for (const mode of MODES) {
        const { project, circuit } = buildProject(input);
        const r = recommend(project, circuit, mode);
        if (r.breakerRatingA === undefined) continue;
        const presentType = breakerTypeOf(circuit);
        const msg = fmtCase(i, `${mode} In=${r.breakerRatingA} presentType=${presentType}`, input);
        if (r.breakerRatingA > 1600) {
          expect(r.breakerType, msg).toBe('ACB');
        } else if (r.breakerRatingA >= 80) {
          const expectedType: BreakerType = mode === 'fix' && presentType === 'ACB' ? 'ACB' : 'MCCB';
          expect(r.breakerType, msg).toBe(expectedType);
        }
      }

      // Capacitor bank sizing in optimise mode.
      const capBase = randCase(rng, { forceCores: 4 });
      const kvar = randRange(rng, 10, 600);
      const capInput: CaseInput = {
        ...capBase,
        circuit: {
          ...capBase.circuit,
          cores: 4,
          loadKw: 0,
          kvar
        }
      };
      const { project: capProj, circuit: capCirc } = buildProject(capInput);
      const rCap = recommend(capProj, capCirc, 'optimise');
      const expectedCapIn = nextStandard(STANDARD_BREAKER_A, (1.43 * kvar * 1000) / (SQRT3 * capInput.voltageV));
      const capMsg = fmtCase(i, `capacitor ${kvar.toFixed(1)} kvar`, capInput);
      expect(rCap.breakerRatingA, capMsg).toBe(expectedCapIn);
    }
  });

  it('sizes a whole MDB -> SMDB -> two DBs network cleanly with applyAllRecommendations', () => {
    const rng = makeRng(11011);
    let totalFeeders = 0;
    let checkedFeeders = 0;

    for (let i = 1; i <= NETWORK_CASES; i++) {
      const voltageV = randRange(rng, 380, 415);
      const ambientC = randRange(rng, 25, 60);
      const vdLimitPct = randRange(rng, 3, 6);
      const sourceKva = randRange(rng, 500, 2500);
      const sourceImpedancePct = randRange(rng, 4, 7);

      const boards: Board[] = [
        { id: 'MDB', name: 'MDB', sourceKva, sourceImpedancePct },
        { id: 'SMDB', name: 'SMDB', upstreamId: 'MDB' },
        { id: 'DB1', name: 'DB1', upstreamId: 'SMDB' },
        { id: 'DB2', name: 'DB2', upstreamId: 'SMDB' }
      ];

      const feeders: Feeder[] = [
        {
          id: 'INC_SMDB',
          boardId: 'MDB',
          name: 'MDB to SMDB',
          feedsBoardId: 'SMDB',
          loadKw: 0,
          demandFactor: 1,
          powerFactor: 0.9,
          lengthM: randRange(rng, 5, 80),
          cableCsaMm2: 4,
          cores: 4,
          breakerRatingA: 16,
          breakerIcuKa: 6
        },
        {
          id: 'INC_DB1',
          boardId: 'SMDB',
          name: 'SMDB to DB1',
          feedsBoardId: 'DB1',
          loadKw: 0,
          demandFactor: 1,
          powerFactor: 0.9,
          lengthM: randRange(rng, 5, 80),
          cableCsaMm2: 4,
          cores: 4,
          breakerRatingA: 16,
          breakerIcuKa: 6
        },
        {
          id: 'INC_DB2',
          boardId: 'SMDB',
          name: 'SMDB to DB2',
          feedsBoardId: 'DB2',
          loadKw: 0,
          demandFactor: 1,
          powerFactor: 0.9,
          lengthM: randRange(rng, 5, 80),
          cableCsaMm2: 4,
          cores: 4,
          breakerRatingA: 16,
          breakerIcuKa: 6
        }
      ];

      for (const dbId of ['DB1', 'DB2'] as const) {
        const count = randInt(rng, 2, 4);
        for (let k = 1; k <= count; k++) {
          const loadKw = randRange(rng, 0.5, 40);
          const cores: 2 | 4 = loadKw <= 15 && rng() < 0.3 ? 2 : 4;
          feeders.push({
            id: `${dbId}_L${k}`,
            boardId: dbId,
            name: `${dbId} Load ${k}`,
            loadKw,
            demandFactor: randRange(rng, 0.3, 1),
            powerFactor: randRange(rng, 0.7, 1),
            lengthM: randRange(rng, 5, 60),
            cableCsaMm2: 4,
            cores,
            breakerRatingA: 16,
            breakerIcuKa: 6
          });
        }
      }

      const project: Project = {
        name: `Net_${i}`,
        voltageV,
        frequencyHz: 50,
        ambientC,
        vdLimitPct,
        updatedAt: '',
        boards,
        feeders
      };

      const finalProject = applyAllRecommendations(project);
      for (const f of finalProject.feeders) {
        totalFeeders++;
        const r = recommend(finalProject, f);
        const skip =
          r.breakerRatingA === undefined ||
          r.cableCsaMm2 === undefined ||
          r.note?.startsWith('No cable fits') ||
          /earth leakage/i.test(r.note ?? '');
        if (skip) continue;

        checkedFeeders++;
        const ev = evaluateFeeder(finalProject, f);
        const msg = fmtCase(i, `feeder ${f.id}`, {
          voltageV,
          ambientC,
          vdLimitPct,
          sourceKva,
          sourceImpedancePct,
          feeder: f,
          eval: { ib: ev.ib, ampacity: ev.ampacity, fault: ev.breakerFaultKA, vdTotalPct: ev.vdTotalPct, status: ev.status }
        });
        expect(f.breakerRatingA >= ev.ib * (1 - REL_TOL), `${msg} [In >= Ib]`).toBe(true);
        expect(ev.ampacity >= f.breakerRatingA * (1 - REL_TOL), `${msg} [Iz >= In]`).toBe(true);
        expect(f.breakerIcuKa >= ev.breakerFaultKA * (1 - REL_TOL), `${msg} [Icu >= fault]`).toBe(true);
        expect(ev.status, `${msg} [status not bad]`).not.toBe('bad');
      }
    }

    const ratio = checkedFeeders / totalFeeders;
    expect(ratio, `only ${checkedFeeders}/${totalFeeders} (${(ratio * 100).toFixed(1)}%) feeders checked`).toBeGreaterThanOrEqual(0.9);
  });
});
