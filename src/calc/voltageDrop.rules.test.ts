import { describe, expect, it } from 'vitest';
import { REFERENCE_CABLE_TABLE } from './cableTable';
import { suggestCable, vdPath, vdRow } from './voltageDrop';
import type { Board, Feeder, Project } from '../types';

const SQRT3 = Math.sqrt(3);
const COPPER_ALPHA = 0.00393;
const REL_TOL = 1e-9;
const CASES = 500;

/** Deterministic Mulberry32 PRNG; fixed seed per test keeps every run reproducible. */
function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const randRange = (rng: () => number, min: number, max: number) => min + rng() * (max - min);
const randInt = (rng: () => number, min: number, max: number) => min + Math.floor(rng() * (max - min + 1));
const randPick = <T>(rng: () => number, items: readonly T[]): T => items[Math.floor(rng() * items.length)];

const closeRel = (actual: number, expected: number, rel = REL_TOL): boolean => {
  if (actual === expected) return true;
  if (!Number.isFinite(actual) || !Number.isFinite(expected)) return false;
  return Math.abs(actual - expected) <= rel * Math.max(Math.abs(actual), Math.abs(expected));
};

interface CaseInputs {
  loadKw: number;
  demandFactor: number;
  powerFactor: number;
  lengthM: number;
  cableCsaMm2: number;
  cores: 2 | 4;
  parallel: number;
  voltageV: number;
  vdTempC: number | undefined;
}

const randomInputs = (rng: () => number): CaseInputs => ({
  loadKw: randRange(rng, 0.1, 400),
  demandFactor: randRange(rng, 0.1, 1),
  powerFactor: randRange(rng, 0.5, 1),
  lengthM: randRange(rng, 1, 500),
  cableCsaMm2: randPick(rng, REFERENCE_CABLE_TABLE).csaMm2,
  cores: rng() < 0.5 ? 2 : 4,
  parallel: randInt(rng, 1, 4),
  voltageV: randRange(rng, 380, 415),
  vdTempC: rng() < 0.25 ? undefined : randRange(rng, 20, 90)
});

const mkFeeder = (over: Partial<Feeder> = {}): Feeder => ({
  id: 'F1',
  boardId: 'MDB',
  name: 'Load',
  loadKw: 10,
  demandFactor: 1,
  powerFactor: 0.85,
  lengthM: 20,
  cableCsaMm2: 10,
  cores: 4,
  parallel: 1,
  breakerRatingA: 63,
  breakerIcuKa: 25,
  ...over
});

const mkProject = (
  feeders: Feeder[],
  boards: Board[] = [{ id: 'MDB', name: 'MDB', kind: 'MDB', sourceKva: 1000, sourceImpedancePct: 5 }],
  over: Partial<Project> = {}
): Project => ({
  name: 'VD Rules',
  voltageV: 400,
  frequencyHz: 50,
  ambientC: 30,
  vdLimitPct: 4,
  updatedAt: '',
  boards,
  feeders,
  ...over
});

const projectFor = (inp: CaseInputs, vdLimitPct = 4): { project: Project; feeder: Feeder } => {
  const feeder = mkFeeder({
    loadKw: inp.loadKw,
    demandFactor: inp.demandFactor,
    powerFactor: inp.powerFactor,
    lengthM: inp.lengthM,
    cableCsaMm2: inp.cableCsaMm2,
    cores: inp.cores,
    parallel: inp.parallel
  });
  const project = mkProject([feeder], undefined, {
    voltageV: inp.voltageV,
    vdTempC: inp.vdTempC,
    vdLimitPct
  });
  return { project, feeder };
};

interface IncomerSpec {
  lengthM: number;
  cableCsaMm2: number;
  parallel: number;
}

const randomIncomer = (rng: () => number): IncomerSpec => ({
  lengthM: randRange(rng, 1, 500),
  cableCsaMm2: randPick(rng, REFERENCE_CABLE_TABLE).csaMm2,
  parallel: randInt(rng, 1, 4)
});

const buildChain = (load: CaseInputs, incomers: IncomerSpec[], vdLimitPct = 4): { project: Project; loadFeeder: Feeder } => {
  const boards: Board[] = [{ id: 'MDB', name: 'MDB', kind: 'MDB', sourceKva: 1000, sourceImpedancePct: 5 }];
  const feeders: Feeder[] = [];
  const names = incomers.length === 1 ? ['DB'] : ['SMDB', 'DB'];

  incomers.forEach((inc, idx) => {
    const fromId = idx === 0 ? 'MDB' : names[idx - 1];
    const toId = names[idx];
    const kind = toId === 'SMDB' ? 'SMDB' : 'DB';
    boards.push({ id: toId, name: toId, kind, upstreamId: fromId });
    feeders.push(
      mkFeeder({
        id: `INC-${toId}`,
        boardId: fromId,
        feedsBoardId: toId,
        name: `${toId} Incomer`,
        loadKw: 0,
        demandFactor: 1,
        powerFactor: 0.85,
        lengthM: inc.lengthM,
        cableCsaMm2: inc.cableCsaMm2,
        cores: 4,
        parallel: inc.parallel,
        breakerRatingA: kind === 'SMDB' ? 400 : 250,
        breakerIcuKa: kind === 'SMDB' ? 36 : 25
      })
    );
  });

  const lastBoardId = names[names.length - 1];
  const loadFeeder = mkFeeder({
    id: 'DB-LOAD',
    boardId: lastBoardId,
    name: 'DB Load',
    loadKw: load.loadKw,
    demandFactor: load.demandFactor,
    powerFactor: load.powerFactor,
    lengthM: load.lengthM,
    cableCsaMm2: load.cableCsaMm2,
    cores: load.cores,
    parallel: load.parallel
  });
  feeders.push(loadFeeder);

  const project = mkProject(feeders, boards, {
    voltageV: load.voltageV,
    vdTempC: load.vdTempC,
    vdLimitPct
  });
  return { project, loadFeeder };
};

const fmt = (i: number, data: Record<string, unknown>) => `case ${i}: ${JSON.stringify(data)}`;

describe('voltage drop calculation rules', () => {
  it('matches an independent first-principles calculation of vdV and vdPct', () => {
    const rng = mulberry32(101);
    for (let i = 0; i < CASES; i++) {
      const inp = randomInputs(rng);
      const { project, feeder } = projectFor(inp);
      const r = vdRow(project, feeder);

      const spec = REFERENCE_CABLE_TABLE.find((c) => c.csaMm2 === inp.cableCsaMm2)!;
      const u0 = inp.voltageV / SQRT3;
      const currentA =
        inp.cores === 4
          ? (inp.loadKw * 1000 * inp.demandFactor) / (SQRT3 * inp.voltageV * inp.powerFactor)
          : (inp.loadKw * 1000 * inp.demandFactor) / (u0 * inp.powerFactor);
      const rOp =
        inp.vdTempC === undefined
          ? spec.rOhmPerKm20C * 1.2
          : spec.rOhmPerKm20C * (1 + COPPER_ALPHA * (inp.vdTempC - 20));
      const sinPhi = Math.sqrt(1 - inp.powerFactor * inp.powerFactor);
      const k = inp.cores === 4 ? SQRT3 : 2;
      const expVdV = (k * currentA * inp.lengthM * (rOp * inp.powerFactor + spec.xOhmPerKm * sinPhi)) / inp.parallel / 1000;
      const baseV = inp.cores === 4 ? inp.voltageV : u0;
      const expVdPct = (expVdV / baseV) * 100;

      expect(closeRel(r.vdV, expVdV), fmt(i, { ...inp, actual: r.vdV, expected: expVdV })).toBe(true);
      expect(closeRel(r.vdPct, expVdPct), fmt(i, { ...inp, actual: r.vdPct, expected: expVdPct })).toBe(true);
    }
  });

  it('never lowers vdV for a longer cable and doubles vdV when length doubles', () => {
    const rng = mulberry32(202);
    for (let i = 0; i < CASES; i++) {
      const inp = randomInputs(rng);
      const l1 = randRange(rng, 1, 500);
      const l2 = randRange(rng, 1, 500);
      const shortLen = Math.min(l1, l2);
      const longLen = Math.max(l1, l2);

      const a = projectFor({ ...inp, lengthM: shortLen });
      const b = projectFor({ ...inp, lengthM: longLen });
      const d = projectFor({ ...inp, lengthM: shortLen * 2 });

      const rShort = vdRow(a.project, a.feeder);
      const rLong = vdRow(b.project, b.feeder);
      const rDouble = vdRow(d.project, d.feeder);

      expect(rLong.vdV, fmt(i, { ...inp, shortLen, longLen, rShort: rShort.vdV, rLong: rLong.vdV })).toBeGreaterThanOrEqual(rShort.vdV);
      expect(closeRel(rDouble.vdV, 2 * rShort.vdV), fmt(i, { ...inp, shortLen, actual: rDouble.vdV, expected: 2 * rShort.vdV })).toBe(true);
    }
  });

  it('never lowers vdV for a higher load', () => {
    const rng = mulberry32(303);
    for (let i = 0; i < CASES; i++) {
      const inp = randomInputs(rng);
      const p1 = randRange(rng, 0.1, 400);
      const p2 = randRange(rng, 0.1, 400);
      const lowKw = Math.min(p1, p2);
      const highKw = Math.max(p1, p2);

      const a = projectFor({ ...inp, loadKw: lowKw });
      const b = projectFor({ ...inp, loadKw: highKw });

      const rLow = vdRow(a.project, a.feeder);
      const rHigh = vdRow(b.project, b.feeder);

      expect(rHigh.vdV, fmt(i, { ...inp, lowKw, highKw, rLow: rLow.vdV, rHigh: rHigh.vdV })).toBeGreaterThanOrEqual(rLow.vdV);
    }
  });

  it('never raises vdV for a larger cable size across every neighbouring table pair', () => {
    const rng = mulberry32(404);
    for (let i = 0; i < CASES; i++) {
      const inp = randomInputs(rng);
      for (let j = 0; j < REFERENCE_CABLE_TABLE.length - 1; j++) {
        const smallerCsa = REFERENCE_CABLE_TABLE[j].csaMm2;
        const largerCsa = REFERENCE_CABLE_TABLE[j + 1].csaMm2;

        const a = projectFor({ ...inp, cableCsaMm2: smallerCsa });
        const b = projectFor({ ...inp, cableCsaMm2: largerCsa });

        const rSmall = vdRow(a.project, a.feeder);
        const rLarge = vdRow(b.project, b.feeder);

        expect(
          rLarge.vdV,
          fmt(i, { ...inp, smallerCsa, largerCsa, rSmall: rSmall.vdV, rLarge: rLarge.vdV })
        ).toBeLessThanOrEqual(rSmall.vdV);
      }
    }
  });

  it('never raises vdV for more parallel runs and scales vdV as 1/n of one run', () => {
    const rng = mulberry32(505);
    for (let i = 0; i < CASES; i++) {
      const inp = randomInputs(rng);
      const base = projectFor({ ...inp, parallel: 1 });
      const r1 = vdRow(base.project, base.feeder);
      let prev = r1.vdV;

      for (let runs = 2; runs <= 4; runs++) {
        const cur = projectFor({ ...inp, parallel: runs });
        const rN = vdRow(cur.project, cur.feeder);

        expect(rN.vdV, fmt(i, { ...inp, runs, prev, actual: rN.vdV })).toBeLessThanOrEqual(prev);
        expect(closeRel(rN.vdV, r1.vdV / runs), fmt(i, { ...inp, runs, actual: rN.vdV, expected: r1.vdV / runs })).toBe(true);
        prev = rN.vdV;
      }
    }
  });

  it('never lowers vdV for a hotter conductor', () => {
    const rng = mulberry32(606);
    for (let i = 0; i < CASES; i++) {
      const inp = randomInputs(rng);
      const t1 = randRange(rng, 20, 90);
      const t2 = randRange(rng, 20, 90);
      const coolC = Math.min(t1, t2);
      const hotC = Math.max(t1, t2);

      const a = projectFor({ ...inp, vdTempC: coolC });
      const b = projectFor({ ...inp, vdTempC: hotC });

      const rCool = vdRow(a.project, a.feeder);
      const rHot = vdRow(b.project, b.feeder);

      expect(rHot.vdV, fmt(i, { ...inp, coolC, hotC, rCool: rCool.vdV, rHot: rHot.vdV })).toBeGreaterThanOrEqual(rCool.vdV);
    }
  });

  it('gives a higher vdPct on 2 cores than on 4 cores for the same load', () => {
    const rng = mulberry32(707);
    for (let i = 0; i < CASES; i++) {
      const inp = randomInputs(rng);
      const a = projectFor({ ...inp, cores: 2 });
      const b = projectFor({ ...inp, cores: 4 });

      const r2 = vdRow(a.project, a.feeder);
      const r4 = vdRow(b.project, b.feeder);

      expect(r2.vdPct, fmt(i, { ...inp, vdPct2: r2.vdPct, vdPct4: r4.vdPct })).toBeGreaterThan(r4.vdPct);
    }
  });

  it('keeps totalPct equal to upstreamPct + vdPct, every figure finite and non-negative, and status consistent with thresholds', () => {
    const rng = mulberry32(808);
    let upstreamPushedOver = 0;

    for (let i = 0; i < CASES; i++) {
      const inp = randomInputs(rng);
      const incomer = randomIncomer(rng);
      const vdLimitPct = randRange(rng, 1, 8);
      const { project, loadFeeder } = buildChain(inp, [incomer], vdLimitPct);
      const r = vdRow(project, loadFeeder);

      const msg = fmt(i, { ...inp, incomer, vdLimitPct, vdPct: r.vdPct, upstreamPct: r.upstreamPct, totalPct: r.totalPct, status: r.status });
      expect(r.upstreamPct, msg).toBeGreaterThan(0);
      expect(closeRel(r.totalPct, r.upstreamPct + r.vdPct), msg).toBe(true);

      const figures: Record<string, number> = {
        loadKw: r.loadKw,
        scheduleCircuits: r.scheduleCircuits,
        pf: r.pf,
        ib: r.ib,
        mvPerAm: r.mvPerAm,
        vdV: r.vdV,
        vdPct: r.vdPct,
        upstreamPct: r.upstreamPct,
        totalPct: r.totalPct,
        limitPct: r.limitPct,
        rOhmPerKm: r.rOhmPerKm,
        xOhmPerKm: r.xOhmPerKm
      };
      for (const [key, val] of Object.entries(figures)) {
        expect(Number.isFinite(val) && val >= 0, fmt(i, { ...inp, incomer, vdLimitPct, field: key, val })).toBe(true);
      }

      if (r.vdPct <= vdLimitPct && r.totalPct > vdLimitPct) upstreamPushedOver++;

      const expectedStatus = r.totalPct > vdLimitPct ? 'bad' : r.totalPct > vdLimitPct * 0.85 ? 'warn' : 'ok';
      expect(r.status, msg).toBe(expectedStatus);
    }

    expect(upstreamPushedOver, `expected at least 20 cases where vdPct <= limit < totalPct, got ${upstreamPushedOver}`).toBeGreaterThanOrEqual(20);
  });

  it('sums vdPct along vdPath on an MDB -> SMDB -> DB chain and never lowers load totalPct when lengthening an incomer', () => {
    const rng = mulberry32(909);

    for (let i = 0; i < CASES; i++) {
      const load = randomInputs(rng);
      const incSmdb = randomIncomer(rng);
      const incDb = randomIncomer(rng);
      const extraSmdb = randRange(rng, 1, 200);
      const extraDb = randRange(rng, 1, 200);

      const base = buildChain(load, [incSmdb, incDb]);
      const path = vdPath(base.project, base.loadFeeder);
      const loadRow = vdRow(base.project, base.loadFeeder);
      const pathSum = path.reduce((acc, row) => acc + row.vdPct, 0);

      expect(path.length, fmt(i, { load, incSmdb, incDb, pathLen: path.length })).toBe(3);
      expect(
        closeRel(loadRow.totalPct, pathSum),
        fmt(i, { load, incSmdb, incDb, totalPct: loadRow.totalPct, pathSum })
      ).toBe(true);

      const longerSmdb = buildChain(load, [{ ...incSmdb, lengthM: incSmdb.lengthM + extraSmdb }, incDb]);
      const longerSmdbTotal = vdRow(longerSmdb.project, longerSmdb.loadFeeder).totalPct;
      expect(
        longerSmdbTotal,
        fmt(i, { load, incSmdb, incDb, extraSmdb, baseTotal: loadRow.totalPct, longerSmdbTotal })
      ).toBeGreaterThanOrEqual(loadRow.totalPct);

      const longerDb = buildChain(load, [incSmdb, { ...incDb, lengthM: incDb.lengthM + extraDb }]);
      const longerDbTotal = vdRow(longerDb.project, longerDb.loadFeeder).totalPct;
      expect(
        longerDbTotal,
        fmt(i, { load, incSmdb, incDb, extraDb, baseTotal: loadRow.totalPct, longerDbTotal })
      ).toBeGreaterThanOrEqual(loadRow.totalPct);
    }
  });

  it('suggests the smallest larger cable within the limit, or undefined when none fits', () => {
    const rng = mulberry32(1010);
    let sawDefined = false;
    let sawUndefined = false;
    let upstreamBlockedCases = 0;

    for (let i = 0; i < CASES; i++) {
      const inp = randomInputs(rng);
      const incomer = randomIncomer(rng);
      const vdLimitPct = randRange(rng, 1, 8);
      const { project, loadFeeder } = buildChain(inp, [incomer], vdLimitPct);
      const baseRow = vdRow(project, loadFeeder);
      expect(baseRow.upstreamPct, fmt(i, { ...inp, incomer, vdLimitPct, upstreamPct: baseRow.upstreamPct })).toBeGreaterThan(0);

      const suggestion = suggestCable(project, loadFeeder);
      let caseBlockedByUpstream = false;

      if (suggestion !== undefined) {
        sawDefined = true;
        const msg = fmt(i, { ...inp, incomer, vdLimitPct, suggestion });
        expect(suggestion.csaMm2, msg).toBeGreaterThan(inp.cableCsaMm2);

        const sugProj = buildChain({ ...inp, cableCsaMm2: suggestion.csaMm2 }, [incomer], vdLimitPct);
        const sugRow = vdRow(sugProj.project, sugProj.loadFeeder);
        expect(sugRow.totalPct, fmt(i, { ...inp, incomer, vdLimitPct, suggestion, sugTotalPct: sugRow.totalPct })).toBeLessThanOrEqual(vdLimitPct);

        for (const c of REFERENCE_CABLE_TABLE) {
          if (c.csaMm2 <= inp.cableCsaMm2 || c.csaMm2 >= suggestion.csaMm2) continue;
          const midProj = buildChain({ ...inp, cableCsaMm2: c.csaMm2 }, [incomer], vdLimitPct);
          const midRow = vdRow(midProj.project, midProj.loadFeeder);
          expect(
            midRow.totalPct,
            fmt(i, { ...inp, incomer, vdLimitPct, suggestion, testedCsa: c.csaMm2, midTotalPct: midRow.totalPct })
          ).toBeGreaterThan(vdLimitPct);
          if (midRow.vdPct <= vdLimitPct && midRow.totalPct > vdLimitPct) caseBlockedByUpstream = true;
        }
      } else {
        sawUndefined = true;
        for (const c of REFERENCE_CABLE_TABLE) {
          if (c.csaMm2 <= inp.cableCsaMm2) continue;
          const largerProj = buildChain({ ...inp, cableCsaMm2: c.csaMm2 }, [incomer], vdLimitPct);
          const largerRow = vdRow(largerProj.project, largerProj.loadFeeder);
          expect(
            largerRow.totalPct,
            fmt(i, { ...inp, incomer, vdLimitPct, testedCsa: c.csaMm2, largerTotalPct: largerRow.totalPct })
          ).toBeGreaterThan(vdLimitPct);
          if (largerRow.vdPct <= vdLimitPct && largerRow.totalPct > vdLimitPct) caseBlockedByUpstream = true;
        }
      }

      if (caseBlockedByUpstream) upstreamBlockedCases++;
    }

    expect(sawDefined, 'expected at least one defined suggestion across random cases').toBe(true);
    expect(sawUndefined, 'expected at least one undefined suggestion across random cases').toBe(true);
    expect(
      upstreamBlockedCases,
      `expected at least 20 cases where a larger cable had vdPct <= limit < totalPct, got ${upstreamBlockedCases}`
    ).toBeGreaterThanOrEqual(20);
  });
});
