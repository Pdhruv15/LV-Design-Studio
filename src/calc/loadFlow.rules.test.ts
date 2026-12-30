import { describe, expect, it } from 'vitest';
import { unbalancedFlow, VOLTAGE_UNBALANCE_LIMIT_PCT, type UnbalancedBoard, type UnbalancedCircuit, type UnbalancedFlow } from './unbalancedFlow';
import { exportDss } from '../engines/opendss/exportDss';
import { evaluateProject, feederRating } from './electrical';
import { getCable } from './cableTable';
import { boardVoltageV, feederVoltageV } from './boardVoltage';
import type { CableFamily } from './cableFamily';
import type { Board, Feeder, Phase, Project } from '../types';

const CASES = 500;
const MIN_CHECKED = 200;
const SQRT3 = Math.sqrt(3);
const CU_ALPHA = 0.00393;
const AL_ALPHA = 0.00403;
const PHASES = ['R', 'Y', 'B'] as const;
type Ph = (typeof PHASES)[number];

const V_REL_TOL = 1e-5;
const PCT_ABS_TOL = 0.002;
const CALC_REL_TOL = 1e-9;
const SCRIPT_REL_TOL = 1e-5;
const LIMIT_MARGIN = 1e-4;

const CU_SIZES = [1.5, 2.5, 4, 6, 10, 16, 25, 35, 50, 70, 95, 120, 150, 185, 240, 300] as const;
const INCOMER_SIZES = [25, 35, 50, 70, 95, 120, 150, 185, 240, 300] as const;
const CIRCUIT_SIZES = [2.5, 4, 6, 10, 16, 25, 35, 50] as const;
const AL_SIZES = [16, 25, 35, 50, 70, 95, 120, 150, 185, 240, 300] as const;
const TX_KVAS = [315, 500, 630, 800, 1000, 1250, 1600, 2000, 2500] as const;
const AL_TYPES = ['AL/XLPE/SWA/PVC', 'AL/XLPE 1C'] as const;

// Seeded PRNG (mulberry32).
function makeRng(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const randRange = (rng: () => number, min: number, max: number): number => min + rng() * (max - min);
const randInt = (rng: () => number, min: number, max: number): number => min + Math.floor(rng() * (max - min + 1));
const pick = <T,>(rng: () => number, items: readonly T[]): T => items[Math.floor(rng() * items.length)];
const round2 = (n: number): number => Math.round(n * 100) / 100;

function shuffle<T>(rng: () => number, items: readonly T[]): T[] {
  const out = [...items];
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
}

function isClose(actual: number, expected: number, relTol: number, absTol = 0): boolean {
  if (!Number.isFinite(actual) || !Number.isFinite(expected)) return false;
  return Math.abs(actual - expected) <= Math.max(absTol, relTol * Math.max(Math.abs(actual), Math.abs(expected)));
}

// Complex arithmetic for the independent load-flow solver.
type C = { re: number; im: number };
type Three = Record<Ph, C>;
const c = (re: number, im = 0): C => ({ re, im });
const cAdd = (a: C, b: C): C => c(a.re + b.re, a.im + b.im);
const cSub = (a: C, b: C): C => c(a.re - b.re, a.im - b.im);
const cMul = (a: C, b: C): C => c(a.re * b.re - a.im * b.im, a.re * b.im + a.im * b.re);
const cDiv = (a: C, b: C): C => {
  const m = b.re * b.re + b.im * b.im;
  return c((a.re * b.re + a.im * b.im) / m, (a.im * b.re - a.re * b.im) / m);
};
const cConj = (a: C): C => c(a.re, -a.im);
const cAbs = (a: C): number => Math.hypot(a.re, a.im);
const cPolar = (m: number, ang: number): C => c(m * Math.cos(ang), m * Math.sin(ang));

const PHASE_ANG: Record<Ph, number> = { R: 0, Y: (-2 * Math.PI) / 3, B: (2 * Math.PI) / 3 };
const A_OP = cPolar(1, (2 * Math.PI) / 3);
const A2_OP = cMul(A_OP, A_OP);

// Independent cable family lookup (without calling electrical.ts).
function indepFamily(project: Project, f: Feeder): CableFamily {
  if (!project.cableDataByType || !f.cableType) return { conductor: 'cu', insulation: 'xlpe', form: 'multi' };
  const map: Record<string, CableFamily> = {
    'XLPE 1C': { conductor: 'cu', insulation: 'xlpe', form: 'trefoil' },
    'XLPE 1C FLAT': { conductor: 'cu', insulation: 'xlpe', form: 'flat' },
    'PVC/PVC': { conductor: 'cu', insulation: 'pvc', form: 'multi' },
    'PVC/SWA/PVC': { conductor: 'cu', insulation: 'pvc', form: 'multi' },
    'PVC 1C': { conductor: 'cu', insulation: 'pvc', form: 'trefoil' },
    'AL/XLPE/SWA/PVC': { conductor: 'al', insulation: 'xlpe', form: 'multi' },
    'AL/XLPE 1C': { conductor: 'al', insulation: 'xlpe', form: 'trefoil' }
  };
  return map[f.cableType] ?? { conductor: 'cu', insulation: 'xlpe', form: 'multi' };
}

// Independent feeder impedance (ohm, one phase conductor; parallel runs divide R and X).
function indepFeederZ(project: Project, f: Feeder): C {
  if (f.busduct) {
    return c((f.busduct.rMohmPerM * 1.2 * f.lengthM) / 1000, (f.busduct.xMohmPerM * f.lengthM) / 1000);
  }
  const fam = indepFamily(project, f);
  const spec = getCable(f.cableCsaMm2, fam);
  const alpha = fam.conductor === 'al' ? AL_ALPHA : CU_ALPHA;
  const factor = project.vdTempC === undefined ? 1.2 : 1 + alpha * (project.vdTempC - 20);
  const runs = Math.max(1, Math.round(f.parallel ?? 1));
  return c((spec.rOhmPerKm20C * factor * f.lengthM) / 1000 / runs, (spec.xOhmPerKm * f.lengthM) / 1000 / runs);
}

// Independent transformer impedance (ohm, referred to voltageV).
function indepTxZ(kva: number, zPct: number, voltageV: number, xr?: number, pkKw?: number): C {
  const sVa = kva * 1000;
  const z = (voltageV * voltageV * (zPct / 100)) / sVa;
  if (pkKw !== undefined && pkKw > 0) {
    const r = (pkKw * 1000 * voltageV * voltageV) / (sVa * sVa);
    if (r < z) return c(r, Math.sqrt(z * z - r * r));
  }
  const ratio = xr ?? 5;
  const r = z / Math.sqrt(1 + ratio * ratio);
  return c(r, r * ratio);
}

// Independent switched capacitor bank kvar (target PF 0.95, whole steps).
function indepSwitchedCaps(caps: Feeder[], pKw: number, qKvar: number, targetPf = 0.95): Map<string, number> {
  const out = new Map<string, number>();
  let qRem = qKvar;
  for (const cap of caps) {
    const rated = cap.kvar ?? 0;
    const steps = Math.max(1, Math.round(cap.capSteps ?? 1));
    const step = rated / steps;
    let chosen = 0;
    let reached = false;
    for (let k = 0; k <= steps; k++) {
      const qa = qRem - k * step;
      const s = Math.hypot(pKw, qa);
      const pf = s > 0 ? pKw / s : 1;
      if (qa >= 0 && pf >= targetPf) {
        chosen = k * step;
        reached = true;
        break;
      }
    }
    if (!reached) {
      let best = 0;
      for (let k = 0; k <= steps; k++) {
        if (qRem - k * step >= 0) best = k * step;
      }
      chosen = best;
    }
    out.set(cap.id, chosen);
    qRem -= chosen;
  }
  return out;
}

// Independent board demand per phase (W, var).
function indepBoardDemandVA(project: Project, boardId: string, seen = new Set<string>()): Three {
  if (seen.has(boardId)) return { R: c(0), Y: c(0), B: c(0) };
  seen.add(boardId);
  const out: Three = { R: c(0), Y: c(0), B: c(0) };
  const addPhase = (f: Feeder, pKw: number, qKvar: number) => {
    if (f.cores === 2 && f.phase && f.phase !== 'RYB') {
      out[f.phase] = cAdd(out[f.phase], c(pKw * 1000, qKvar * 1000));
    } else {
      const third = c((pKw * 1000) / 3, (qKvar * 1000) / 3);
      for (const ph of PHASES) out[ph] = cAdd(out[ph], third);
    }
  };
  const caps: Feeder[] = [];
  for (const f of project.feeders) {
    if (f.boardId !== boardId) continue;
    if (f.feedsBoardId) {
      const sub = indepBoardDemandVA(project, f.feedsBoardId, new Set(seen));
      for (const ph of PHASES) out[ph] = cAdd(out[ph], sub[ph]);
      continue;
    }
    if (f.generation || f.standbyUnit || f.fireOnly) continue;
    if (f.kvar) {
      caps.push(f);
      continue;
    }
    const pKw = f.loadKw * f.demandFactor;
    const pf = Math.min(Math.max(f.powerFactor, 0.01), 1);
    const qKvar = pKw * Math.tan(Math.acos(pf));
    addPhase(f, pKw, qKvar);
  }
  const board = project.boards.find((b) => b.id === boardId);
  const div = project.panelDiversityInIb && board?.mdDemandFactor !== undefined && board.mdDemandFactor > 0 ? board.mdDemandFactor : 1;
  if (div !== 1) {
    for (const ph of PHASES) out[ph] = c(out[ph].re * div, out[ph].im * div);
  }
  if (caps.length) {
    const pKw = (out.R.re + out.Y.re + out.B.re) / 1000;
    const qKvar = (out.R.im + out.Y.im + out.B.im) / 1000;
    const sw = indepSwitchedCaps(caps, pKw, qKvar);
    for (const cap of caps) addPhase(cap, cap.loadKw * cap.demandFactor, -(sw.get(cap.id) ?? 0));
  }
  return out;
}

interface IndepBoardResult {
  boardId: string;
  vPn: Three;
  voltageV: Record<Ph, number>;
  vdPct: Record<Ph, number>;
  worstPhase: Ph;
  neutralA: number;
  neutralShiftV: number;
  unbalancePct: number;
}

interface IndepCircuitResult {
  feederId: string;
  phase: Ph | 'RYB';
  endV: number;
  vdPct: number;
}

interface IndepFlowResult {
  boards: Map<string, IndepBoardResult>;
  circuits: Map<string, IndepCircuitResult>;
  notEnergised: Set<string>;
  converged: boolean;
  maxResidual: number;
}

// Independent 4-wire per-phase load flow solver with residual check.
function indepSolveFlow(project: Project, maxIter = 200): IndepFlowResult {
  const u0 = project.voltageV / SQRT3;
  const e0: Three = { R: cPolar(u0, PHASE_ANG.R), Y: cPolar(u0, PHASE_ANG.Y), B: cPolar(u0, PHASE_ANG.B) };
  const byId = new Map(project.boards.map((b) => [b.id, b]));
  const incomer = new Map<string, Feeder>();
  for (const f of project.feeders) {
    if (f.feedsBoardId && byId.get(f.feedsBoardId)?.upstreamId === f.boardId && !incomer.has(f.feedsBoardId)) {
      incomer.set(f.feedsBoardId, f);
    }
  }

  // Topological order from roots downward.
  const order: Board[] = [];
  const added = new Set<string>();
  const roots = project.boards.filter((b) => !b.upstreamId);
  const visit = (b: Board) => {
    if (added.has(b.id)) return;
    added.add(b.id);
    order.push(b);
    for (const child of project.boards) {
      if (child.upstreamId === b.id) visit(child);
    }
  };
  for (const r of roots) visit(r);
  for (const b of project.boards) visit(b);

  const rootOf = new Map<string, Board>();
  for (const b of order) {
    if (!b.upstreamId) {
      if (b.sourceKva && b.sourceImpedancePct) rootOf.set(b.id, b);
    } else {
      const r = rootOf.get(b.upstreamId);
      if (r && incomer.has(b.id)) rootOf.set(b.id, r);
    }
  }
  const live = order.filter((b) => rootOf.has(b.id));
  const notEnergised = new Set(order.filter((b) => !rootOf.has(b.id)).map((b) => b.id));

  const demand = new Map<string, Three>();
  for (const b of live) demand.set(b.id, indepBoardDemandVA(project, b.id));

  const vPn = new Map<string, Three>();
  const vPhase = new Map<string, Three>();
  const vNeutral = new Map<string, C>();
  const cur = new Map<string, Three>();
  for (const b of live) vPn.set(b.id, { ...e0 });
  // Kirchhoff at a busbar: its own loads at constant power, plus the currents of the boards below times its diversity.
  const currentOf = (b: Board, s: Three, vb: Three): Three => {
    const div = project.panelDiversityInIb && b.mdDemandFactor ? b.mdDemandFactor : 1;
    const below = live.filter((x) => x.upstreamId === b.id);
    const out = {} as Three;
    for (const ph of PHASES) {
      let own = s[ph];
      for (const x of below) own = cSub(own, c(demand.get(x.id)![ph].re * div, demand.get(x.id)![ph].im * div));
      out[ph] = cConj(cDiv(own, vb[ph]));
      for (const x of below) { const i = cur.get(x.id)?.[ph] ?? c(0); out[ph] = cAdd(out[ph], c(i.re * div, i.im * div)); }
    }
    return out;
  };

  let converged = false;
  for (let iter = 0; iter < maxIter; iter++) {
    let maxDiff = 0;
    for (const b of live) {
      const s = demand.get(b.id)!;
      const vb = vPn.get(b.id)!;
      const i = currentOf(b, s, vb);
      let vp: Three;
      let vn: C;
      if (!b.upstreamId) {
        const z = indepTxZ(b.sourceKva!, b.sourceImpedancePct!, project.voltageV, b.sourceXr, b.sourcePkKw);
        vp = { R: cSub(e0.R, cMul(z, i.R)), Y: cSub(e0.Y, cMul(z, i.Y)), B: cSub(e0.B, cMul(z, i.B)) };
        vn = c(0);
      } else {
        const z = indepFeederZ(project, incomer.get(b.id)!);
        const upP = vPhase.get(b.upstreamId)!;
        const upN = vNeutral.get(b.upstreamId)!;
        vp = { R: cSub(upP.R, cMul(z, i.R)), Y: cSub(upP.Y, cMul(z, i.Y)), B: cSub(upP.B, cMul(z, i.B)) };
        vn = cAdd(upN, cMul(z, cAdd(cAdd(i.R, i.Y), i.B)));
      }
      const next: Three = { R: cSub(vp.R, vn), Y: cSub(vp.Y, vn), B: cSub(vp.B, vn) };
      for (const ph of PHASES) maxDiff = Math.max(maxDiff, cAbs(cSub(next[ph], vb[ph])));
      vPhase.set(b.id, vp);
      vNeutral.set(b.id, vn);
      vPn.set(b.id, next);
      cur.set(b.id, i);
    }
    if (maxDiff < u0 * 1e-12) {
      converged = true;
      break;
    }
  }

  // Residual check on the converged voltages.
  let maxResidual = 0;
  for (const b of live) {
    const s = demand.get(b.id)!;
    const vb = vPn.get(b.id)!;
    const i = currentOf(b, s, vb);
    let vp: Three;
    let vn: C;
    if (!b.upstreamId) {
      const z = indepTxZ(b.sourceKva!, b.sourceImpedancePct!, project.voltageV, b.sourceXr, b.sourcePkKw);
      vp = { R: cSub(e0.R, cMul(z, i.R)), Y: cSub(e0.Y, cMul(z, i.Y)), B: cSub(e0.B, cMul(z, i.B)) };
      vn = c(0);
    } else {
      const z = indepFeederZ(project, incomer.get(b.id)!);
      const upP = vPhase.get(b.upstreamId)!;
      const upN = vNeutral.get(b.upstreamId)!;
      vp = { R: cSub(upP.R, cMul(z, i.R)), Y: cSub(upP.Y, cMul(z, i.Y)), B: cSub(upP.B, cMul(z, i.B)) };
      vn = cAdd(upN, cMul(z, cAdd(cAdd(i.R, i.Y), i.B)));
    }
    for (const ph of PHASES) maxResidual = Math.max(maxResidual, cAbs(cSub(vb[ph], cSub(vp[ph], vn))));
  }

  const boards = new Map<string, IndepBoardResult>();
  for (const b of live) {
    const vb = vPn.get(b.id)!;
    const vm = vPn.get(rootOf.get(b.id)!.id)!;
    const i = cur.get(b.id)!;
    const voltageV: Record<Ph, number> = { R: cAbs(vb.R), Y: cAbs(vb.Y), B: cAbs(vb.B) };
    const vdPct: Record<Ph, number> = {
      R: ((cAbs(vm.R) - voltageV.R) / u0) * 100,
      Y: ((cAbs(vm.Y) - voltageV.Y) / u0) * 100,
      B: ((cAbs(vm.B) - voltageV.B) / u0) * 100
    };
    const worstPhase = PHASES.reduce<Ph>((w, ph) => (vdPct[ph] > vdPct[w] ? ph : w), 'R');
    const neutralA = cAbs(cAdd(cAdd(i.R, i.Y), i.B));
    const neutralShiftV = cAbs(vNeutral.get(b.id)!);
    // Unbalance = negative / positive sequence of the line voltages.
    const vRY = cSub(vb.R, vb.Y);
    const vYB = cSub(vb.Y, vb.B);
    const vBR = cSub(vb.B, vb.R);
    const v1 = cAbs(cAdd(cAdd(vRY, cMul(A_OP, vYB)), cMul(A2_OP, vBR)));
    const v2 = cAbs(cAdd(cAdd(vRY, cMul(A2_OP, vYB)), cMul(A_OP, vBR)));
    const unbalancePct = v1 > 0 ? (v2 / v1) * 100 : 0;
    boards.set(b.id, { boardId: b.id, vPn: vb, voltageV, vdPct, worstPhase, neutralA, neutralShiftV, unbalancePct });
  }

  const circuits = new Map<string, IndepCircuitResult>();
  for (const f of project.feeders) {
    if (f.feedsBoardId || f.kvar || f.generation || !rootOf.has(f.boardId)) continue;
    const vb = vPn.get(f.boardId)!;
    const vm = vPn.get(rootOf.get(f.boardId)!.id)!;
    const z = indepFeederZ(project, f);
    const kw = f.standbyUnit || f.fireOnly ? f.loadKw : f.loadKw * f.demandFactor;
    const pf = Math.min(Math.max(f.powerFactor, 0.01), 1);
    const s = c(kw * 1000, kw * 1000 * Math.tan(Math.acos(pf)));
    const ends: { ph: Ph; u: number }[] = [];
    let phase: Ph | 'RYB' = 'RYB';
    if (f.cores === 2) {
      const on: readonly Ph[] = f.phase && f.phase !== 'RYB' ? [f.phase] : PHASES;
      if (on.length === 1) phase = on[0];
      const zLoop = c(2 * z.re, 2 * z.im);
      for (const ph of on) {
        const i = cConj(cDiv(s, vb[ph]));
        ends.push({ ph, u: cAbs(cSub(vb[ph], cMul(zLoop, i))) });
      }
    } else {
      const sPh = c(s.re / 3, s.im / 3);
      for (const ph of PHASES) {
        const i = cConj(cDiv(sPh, vb[ph]));
        ends.push({ ph, u: cAbs(cSub(vb[ph], cMul(z, i))) });
      }
    }
    const worst = ends.reduce((w, e) => (cAbs(vm[e.ph]) - e.u > cAbs(vm[w.ph]) - w.u ? e : w));
    const vdPct = ((cAbs(vm[worst.ph]) - worst.u) / u0) * 100;
    circuits.set(f.id, { feederId: f.id, phase, endV: Math.min(...ends.map((e) => e.u)), vdPct });
  }

  return { boards, circuits, notEnergised, converged, maxResidual };
}

// Closed-form receiving-end phase voltage for a single impedance R + jX with constant P, Q per phase.
function closedFormPhaseV(ePhase: number, r: number, x: number, pW: number, qVar: number): number | null {
  const b = 2 * (pW * r + qVar * x) - ePhase * ePhase;
  const cTerm = (pW * pW + qVar * qVar) * (r * r + x * x);
  const disc = b * b - 4 * cTerm;
  if (disc < 0) return null;
  const v2 = (-b + Math.sqrt(disc)) / 2;
  return v2 > 0 ? Math.sqrt(v2) : null;
}

interface GenOpts {
  balanced?: boolean;
  includeSpecial?: boolean;
  includeCaps?: boolean;
  includeDiversity?: boolean;
  cableDataByType?: boolean;
  alCables?: boolean;
  busductIncomers?: boolean;
  allowHighDrop?: boolean;
  maxMain?: number;
  maxChildren?: number;
}

// Random radial LV network generator (fresh Project every call).
function genProject(rng: () => number, caseNo: number, opts: GenOpts = {}): Project {
  const voltageV = round2(randRange(rng, 380, 415));
  const vdTempC = rng() < 0.5 ? undefined : Math.round(randRange(rng, 40, 90));
  const vdLimitPct = pick(rng, [3, 4, 5]);
  const panelDiversityInIb = opts.includeDiversity ? rng() < 0.5 : false;
  const mainCount = randInt(rng, 1, opts.maxMain ?? 2);

  const boards: Board[] = [];
  const feeders: Feeder[] = [];
  let fIdx = 0;

  for (let m = 0; m < mainCount; m++) {
    const mId = `MDB${m + 1}`;
    const sourceKva = pick(rng, TX_KVAS);
    const sourceImpedancePct = round2(randRange(rng, 4, 7));
    const sourceXr = rng() < 0.5 ? round2(randRange(rng, 3, 12)) : undefined;
    const maxPk = (sourceKva * (sourceImpedancePct / 100)) * 0.4;
    const sourcePkKw = rng() < 0.35 ? round2(randRange(rng, 0.5, Math.max(1, maxPk))) : undefined;
    const mdDemandFactor = panelDiversityInIb && rng() < 0.5 ? round2(randRange(rng, 0.65, 0.95)) : undefined;
    boards.push({
      id: mId,
      name: `Main Board ${m + 1}`,
      sourceKva,
      sourceImpedancePct,
      ...(sourceXr !== undefined ? { sourceXr } : {}),
      ...(sourcePkKw !== undefined ? { sourcePkKw } : {}),
      ...(mdDemandFactor !== undefined ? { mdDemandFactor } : {})
    });

    const childCount = randInt(rng, 0, opts.maxChildren ?? 3);
    const subBoards: string[] = [mId];
    for (let k = 0; k < childCount; k++) {
      // Allow up to 3 levels: parent is either MDB or first child.
      const parentId = k === 0 || rng() < 0.6 ? mId : subBoards[randInt(rng, 0, Math.min(subBoards.length - 1, 2))];
      const bId = `DB${m + 1}_${k + 1}`;
      const bDiv = panelDiversityInIb && rng() < 0.5 ? round2(randRange(rng, 0.7, 0.95)) : undefined;
      boards.push({ id: bId, name: `Sub Board ${m + 1}-${k + 1}`, upstreamId: parentId, ...(bDiv !== undefined ? { mdDemandFactor: bDiv } : {}) });
      subBoards.push(bId);

      const useBusduct = !!opts.busductIncomers && rng() < 0.65;
      const useAl = !useBusduct && !!opts.alCables && rng() < 0.7;
      const incSize = opts.allowHighDrop
        ? pick(rng, [10, 16, 25, 35, 50, 70, 95, 120] as const)
        : useAl
          ? pick(rng, AL_SIZES.slice(2))
          : pick(rng, INCOMER_SIZES);
      const parallel = useBusduct ? 1 : rng() < 0.35 ? randInt(rng, 1, 3) : 1;
      const incLen = round2(randRange(rng, 10, opts.allowHighDrop ? 90 : 55));
      feeders.push({
        id: `INC_${++fIdx}`,
        boardId: parentId,
        feedsBoardId: bId,
        name: `Incomer ${bId}`,
        loadKw: 0,
        demandFactor: 1,
        powerFactor: 1,
        lengthM: incLen,
        cableCsaMm2: incSize,
        ...(parallel > 1 ? { parallel } : {}),
        ...(useAl ? { cableType: pick(rng, AL_TYPES) } : {}),
        ...(useBusduct
          ? {
              busduct: {
                rMohmPerM: round2(randRange(rng, 0.05, 0.35)),
                xMohmPerM: round2(randRange(rng, 0.04, 0.2)),
                ratingA: pick(rng, [400, 630, 800, 1000])
              }
            }
          : {}),
        cores: 4,
        breakerRatingA: 250,
        breakerIcuKa: 36
      });
    }

    // Add 1-6 final circuits per board.
    for (const bId of subBoards) {
      const nCircuits = randInt(rng, 1, 6);
      for (let j = 0; j < nCircuits; j++) {
        const useAl = !!opts.alCables && rng() < 0.6;
        const size = useAl ? pick(rng, AL_SIZES.slice(0, 6)) : pick(rng, CIRCUIT_SIZES);
        const len = round2(randRange(rng, 5, 80));
        const loadKw = round2(randRange(rng, 0.5, opts.allowHighDrop ? 28 : 20));
        const demandFactor = round2(randRange(rng, 0.2, 1));
        const powerFactor = round2(randRange(rng, 0.6, 1));
        let cores: 2 | 4 = 4;
        let phase: Phase | undefined = 'RYB';
        if (!opts.balanced) {
          const r = rng();
          if (r < 0.45) {
            cores = 2;
            phase = pick(rng, PHASES);
          } else if (r < 0.65) {
            cores = 2;
            phase = undefined;
          }
        }
        const extra: Partial<Feeder> = {};
        if (opts.includeSpecial && j > 0) {
          const sp = rng();
          if (sp < 0.08) extra.standbyUnit = true;
          else if (sp < 0.16) extra.fireOnly = true;
          else if (sp < 0.24) extra.generation = true;
        }
        feeders.push({
          id: `F_${++fIdx}`,
          boardId: bId,
          name: `Circuit ${fIdx}`,
          loadKw,
          demandFactor,
          powerFactor,
          lengthM: len,
          cableCsaMm2: size,
          ...(useAl ? { cableType: pick(rng, AL_TYPES) } : {}),
          cores,
          ...(phase ? { phase } : {}),
          breakerRatingA: 63,
          breakerIcuKa: 10,
          ...extra
        });
      }
      if (opts.includeCaps && rng() < 0.25) {
        feeders.push({
          id: `CAP_${++fIdx}`,
          boardId: bId,
          name: `Cap ${fIdx}`,
          loadKw: 0,
          demandFactor: 1,
          powerFactor: 1,
          kvar: pick(rng, [5, 10, 15, 25]),
          capSteps: pick(rng, [1, 2, 4]),
          lengthM: round2(randRange(rng, 5, 25)),
          cableCsaMm2: 16,
          cores: 4,
          breakerRatingA: 63,
          breakerIcuKa: 10
        });
      }
    }
  }

  return {
    name: `Case_${caseNo}`,
    voltageV,
    frequencyHz: 50,
    ambientC: 30,
    vdLimitPct,
    ...(vdTempC !== undefined ? { vdTempC } : {}),
    ...(panelDiversityInIb ? { panelDiversityInIb: true } : {}),
    ...(opts.cableDataByType ? { cableDataByType: true } : {}),
    boards,
    feeders,
    updatedAt: ''
  };
}

// Small parser for OpenDSS scripts produced by exportDss.
interface DssElement {
  cls: string;
  name: string;
  params: Record<string, string>;
  raw: string;
}

interface ParsedDss {
  elements: DssElement[];
  commands: string[];
}

function parseDss(script: string): ParsedDss {
  const elements: DssElement[] = [];
  const commands: string[] = [];
  for (const rawLine of script.split(/[\r\n\u2028\u2029]/)) {
    const line = rawLine.trim();
    if (!line || line.startsWith('!')) continue;
    commands.push(line);
    if (!line.startsWith('New ')) continue;
    const rest = line.slice(4).trim();
    const spaceIdx = rest.indexOf(' ');
    const head = spaceIdx === -1 ? rest : rest.slice(0, spaceIdx);
    const dotIdx = head.indexOf('.');
    const cls = dotIdx === -1 ? head : head.slice(0, dotIdx);
    const name = dotIdx === -1 ? '' : head.slice(dotIdx + 1);
    const params: Record<string, string> = {};
    const body = spaceIdx === -1 ? '' : rest.slice(spaceIdx + 1);
    const re = /([A-Za-z0-9_%-]+)=(\[[^\]]*\]|\S+)/g;
    let m: RegExpExecArray | null;
    while ((m = re.exec(body)) !== null) {
      params[m[1]] = m[2];
    }
    elements.push({ cls, name, params, raw: line });
  }
  return { elements, commands };
}

function parseBracketList(val: string | undefined): string[] {
  if (!val) return [];
  const inner = val.startsWith('[') && val.endsWith(']') ? val.slice(1, -1) : val;
  return inner.trim().split(/\s+/).filter(Boolean);
}

function stripNodes(bus: string | undefined): string {
  if (!bus) return '';
  const dot = bus.indexOf('.');
  return dot === -1 ? bus : bus.slice(0, dot);
}

function boardMap(f: UnbalancedFlow): Map<string, UnbalancedBoard> {
  return new Map(f.boards.map((b) => [b.boardId, b]));
}

function circuitMap(f: UnbalancedFlow): Map<string, UnbalancedCircuit> {
  return new Map(f.circuits.map((x) => [x.feeder.id, x]));
}

function describeProject(p: Project): string {
  return JSON.stringify({
    name: p.name,
    voltageV: p.voltageV,
    vdTempC: p.vdTempC,
    vdLimitPct: p.vdLimitPct,
    panelDiversityInIb: p.panelDiversityInIb,
    cableDataByType: p.cableDataByType,
    boards: p.boards.map((b) => ({
      id: b.id,
      up: b.upstreamId,
      v: b.voltageV,
      kva: b.sourceKva,
      z: b.sourceImpedancePct,
      xr: b.sourceXr,
      pk: b.sourcePkKw,
      div: b.mdDemandFactor,
      supply: b.supply
    })),
    feeders: p.feeders.map((f) => ({
      id: f.id,
      b: f.boardId,
      to: f.feedsBoardId,
      kw: f.loadKw,
      df: f.demandFactor,
      pf: f.powerFactor,
      L: f.lengthM,
      csa: f.cableCsaMm2,
      par: f.parallel,
      c: f.cores,
      ph: f.phase,
      type: f.cableType,
      busduct: f.busduct,
      inlineTx: f.inlineTx,
      kvar: f.kvar,
      gen: f.generation,
      stby: f.standbyUnit,
      fire: f.fireOnly
    }))
  });
}

describe('load flow rules: unbalancedFlow', () => {
  it('1. board voltages, drops, neutral current, neutral shift and unbalance equal the independent solution', () => {
    const rng = makeRng(1001);
    let checked = 0;
    for (let i = 0; i < CASES; i++) {
      const p = genProject(rng, i, { includeSpecial: true, includeCaps: true, includeDiversity: true });
      const ref = indepSolveFlow(p);
      if (!ref.converged) continue;
      if (ref.maxResidual >= 1e-9) {
        expect.fail(`Case ${i}: independent solver residual ${ref.maxResidual} >= 1e-9; input=${describeProject(p)}`);
      }
      const res = unbalancedFlow(p);
      if (!res.converged) {
        expect.fail(`Case ${i}: app did not converge; input=${describeProject(p)}`);
      }
      const byId = boardMap(res);
      if (byId.size !== ref.boards.size) {
        expect.fail(`Case ${i}: board count mismatch app=${byId.size} ref=${ref.boards.size}; input=${describeProject(p)}`);
      }
      for (const [id, rb] of ref.boards) {
        const ab = byId.get(id);
        if (!ab) expect.fail(`Case ${i}: missing board ${id}; input=${describeProject(p)}`);
        for (const ph of PHASES) {
          if (!isClose(ab.voltageV[ph], rb.voltageV[ph], V_REL_TOL)) {
            expect.fail(`Case ${i} board ${id} V_${ph}: app=${ab.voltageV[ph]} ref=${rb.voltageV[ph]}; input=${describeProject(p)}`);
          }
          if (!isClose(ab.vdPct[ph], rb.vdPct[ph], 0, PCT_ABS_TOL)) {
            expect.fail(`Case ${i} board ${id} vdPct_${ph}: app=${ab.vdPct[ph]} ref=${rb.vdPct[ph]}; input=${describeProject(p)}`);
          }
        }
        if (!isClose(ab.vdPct[ab.worstPhase], Math.max(...PHASES.map((ph) => rb.vdPct[ph])), 0, PCT_ABS_TOL)) {
          expect.fail(`Case ${i} board ${id} worstPhase: app=${ab.worstPhase} drops=${JSON.stringify(rb.vdPct)}; input=${describeProject(p)}`);
        }
        if (!isClose(ab.neutralA, rb.neutralA, V_REL_TOL, 1e-5)) {
          expect.fail(`Case ${i} board ${id} neutralA: app=${ab.neutralA} ref=${rb.neutralA}; input=${describeProject(p)}`);
        }
        if (!isClose(ab.neutralShiftV, rb.neutralShiftV, V_REL_TOL, 1e-5)) {
          expect.fail(`Case ${i} board ${id} neutralShiftV: app=${ab.neutralShiftV} ref=${rb.neutralShiftV}; input=${describeProject(p)}`);
        }
        if (!isClose(ab.unbalancePct, rb.unbalancePct, V_REL_TOL, PCT_ABS_TOL)) {
          expect.fail(`Case ${i} board ${id} unbalancePct: app=${ab.unbalancePct} ref=${rb.unbalancePct}; input=${describeProject(p)}`);
        }
      }
      checked++;
    }
    expect(checked).toBeGreaterThanOrEqual(MIN_CHECKED);
  });

  it('2. balanced loads have zero neutral current and unbalance, and main-only and one-cable boards match the closed form', () => {
    const rng = makeRng(1002);
    let checked = 0;
    for (let i = 0; i < CASES; i++) {
      const voltageV = round2(randRange(rng, 380, 415));
      const ePhase = voltageV / SQRT3;
      const vdTempC = rng() < 0.5 ? undefined : Math.round(randRange(rng, 40, 90));
      const sourceKva = pick(rng, TX_KVAS);
      const sourceImpedancePct = round2(randRange(rng, 4, 7));
      const sourceXr = rng() < 0.5 ? round2(randRange(rng, 3, 12)) : undefined;
      const sourcePkKw = rng() < 0.35 ? round2(randRange(rng, 0.5, sourceKva * (sourceImpedancePct / 100) * 0.4)) : undefined;
      const loadKw = round2(randRange(rng, 5, 120));
      const df = round2(randRange(rng, 0.4, 1));
      const pf = round2(randRange(rng, 0.65, 1));
      const pPh = (loadKw * df * 1000) / 3;
      const qPh = pPh * Math.tan(Math.acos(pf));
      const zTx = indepTxZ(sourceKva, sourceImpedancePct, voltageV, sourceXr, sourcePkKw);

      // (a) Main board alone.
      const pMain: Project = {
        name: `BalMain_${i}`,
        voltageV,
        frequencyHz: 50,
        ambientC: 30,
        vdLimitPct: 4,
        ...(vdTempC !== undefined ? { vdTempC } : {}),
        boards: [
          {
            id: 'MDB',
            name: 'MDB',
            sourceKva,
            sourceImpedancePct,
            ...(sourceXr !== undefined ? { sourceXr } : {}),
            ...(sourcePkKw !== undefined ? { sourcePkKw } : {})
          }
        ],
        feeders: [
          {
            id: 'L1',
            boardId: 'MDB',
            name: 'Load',
            loadKw,
            demandFactor: df,
            powerFactor: pf,
            lengthM: 20,
            cableCsaMm2: 35,
            cores: 4,
            breakerRatingA: 250,
            breakerIcuKa: 36
          }
        ],
        updatedAt: ''
      };
      const vMainClosed = closedFormPhaseV(ePhase, zTx.re, zTx.im, pPh, qPh);
      if (vMainClosed === null) continue;
      const resMain = unbalancedFlow(pMain);
      const bm = boardMap(resMain).get('MDB')!;
      if (bm.neutralA > 1e-6 || bm.unbalancePct > 1e-6) {
        expect.fail(`Case ${i} main-only: neutralA=${bm.neutralA} unbalancePct=${bm.unbalancePct}`);
      }
      for (const ph of PHASES) {
        if (!isClose(bm.voltageV[ph], vMainClosed, V_REL_TOL)) {
          expect.fail(`Case ${i} main-only V_${ph}: app=${bm.voltageV[ph]} closed=${vMainClosed}`);
        }
      }

      // (b) One-cable board (loads only on DB).
      const incSize = pick(rng, INCOMER_SIZES);
      const incLen = round2(randRange(rng, 10, 80));
      const parallel = rng() < 0.35 ? randInt(rng, 1, 3) : 1;
      const incFeeder: Feeder = {
        id: 'INC',
        boardId: 'MDB',
        feedsBoardId: 'DB',
        name: 'Incomer',
        loadKw: 0,
        demandFactor: 1,
        powerFactor: 1,
        lengthM: incLen,
        cableCsaMm2: incSize,
        ...(parallel > 1 ? { parallel } : {}),
        cores: 4,
        breakerRatingA: 250,
        breakerIcuKa: 36
      };
      const pOne: Project = {
        ...pMain,
        name: `BalOne_${i}`,
        boards: [...pMain.boards, { id: 'DB', name: 'DB', upstreamId: 'MDB' }],
        feeders: [
          incFeeder,
          {
            id: 'L1',
            boardId: 'DB',
            name: 'Load',
            loadKw,
            demandFactor: df,
            powerFactor: pf,
            lengthM: 20,
            cableCsaMm2: 35,
            cores: 4,
            breakerRatingA: 250,
            breakerIcuKa: 36
          }
        ]
      };
      const zCab = indepFeederZ(pOne, incFeeder);
      const vDbClosed = closedFormPhaseV(ePhase, zTx.re + zCab.re, zTx.im + zCab.im, pPh, qPh);
      if (vDbClosed === null) continue;
      const resOne = unbalancedFlow(pOne);
      const bDb = boardMap(resOne).get('DB')!;
      if (bDb.neutralA > 1e-6 || bDb.neutralShiftV > 1e-6 || bDb.unbalancePct > 1e-6) {
        expect.fail(`Case ${i} one-cable: neutralA=${bDb.neutralA} shift=${bDb.neutralShiftV} unbal=${bDb.unbalancePct}`);
      }
      for (const ph of PHASES) {
        if (!isClose(bDb.voltageV[ph], vDbClosed, V_REL_TOL)) {
          expect.fail(
            `Case ${i} one-cable DB V_${ph} (voltageV=${voltageV}, kva=${sourceKva}, zPct=${sourceImpedancePct}, loadKw=${loadKw}, df=${df}, pf=${pf}, incSize=${incSize}, incLen=${incLen}, par=${parallel}): app=${bDb.voltageV[ph]} closed=${vDbClosed}`
          );
        }
      }
      checked++;
    }
    expect(checked).toBeGreaterThanOrEqual(MIN_CHECKED);
  });

  it('3. every final circuit far-end voltage and drop equal the independent calculation', () => {
    const rng = makeRng(1003);
    let checked = 0;
    for (let i = 0; i < CASES; i++) {
      const p = genProject(rng, i, { includeSpecial: true, includeDiversity: true });
      const ref = indepSolveFlow(p);
      if (!ref.converged || ref.maxResidual >= 1e-9) continue;
      const res = unbalancedFlow(p);
      const cm = circuitMap(res);
      if (cm.size !== ref.circuits.size) {
        expect.fail(`Case ${i}: circuit count app=${cm.size} ref=${ref.circuits.size}; input=${describeProject(p)}`);
      }
      for (const [id, rc] of ref.circuits) {
        const ac = cm.get(id);
        if (!ac) expect.fail(`Case ${i}: missing circuit ${id}; input=${describeProject(p)}`);
        if (ac.phase !== rc.phase) {
          expect.fail(`Case ${i} circuit ${id} phase: app=${ac.phase} ref=${rc.phase}`);
        }
        if (!isClose(ac.endV, rc.endV, V_REL_TOL)) {
          expect.fail(`Case ${i} circuit ${id} endV: app=${ac.endV} ref=${rc.endV}; input=${describeProject(p)}`);
        }
        if (!isClose(ac.vdPct, rc.vdPct, 0, PCT_ABS_TOL)) {
          expect.fail(`Case ${i} circuit ${id} vdPct: app=${ac.vdPct} ref=${rc.vdPct}; input=${describeProject(p)}`);
        }
      }
      checked++;
    }
    expect(checked).toBeGreaterThanOrEqual(MIN_CHECKED);
  });

  it('4. rotating phased circuits R->Y->B->R rotates results identically and reordering boards and feeders changes nothing', () => {
    const rng = makeRng(1004);
    const rot: Record<Ph, Ph> = { R: 'Y', Y: 'B', B: 'R' };
    let checked = 0;
    for (let i = 0; i < CASES; i++) {
      const p = genProject(rng, i, { includeSpecial: true, includeDiversity: true });
      const base = unbalancedFlow(p);
      if (!base.converged) continue;

      // Rotate phased circuits one phase on.
      const pRot: Project = {
        ...p,
        boards: p.boards.map((b) => ({ ...b })),
        feeders: p.feeders.map((f) =>
          f.phase && f.phase !== 'RYB' ? { ...f, phase: rot[f.phase] } : { ...f }
        )
      };
      const rRot = unbalancedFlow(pRot);
      const bmBase = boardMap(base);
      const bmRot = boardMap(rRot);
      for (const [id, bb] of bmBase) {
        const br = bmRot.get(id)!;
        for (const ph of PHASES) {
          const nextPh = rot[ph];
          if (!isClose(br.voltageV[nextPh], bb.voltageV[ph], CALC_REL_TOL, 1e-9)) {
            expect.fail(`Case ${i} rot board ${id} V: ${nextPh}=${br.voltageV[nextPh]} vs ${ph}=${bb.voltageV[ph]}`);
          }
          if (!isClose(br.vdPct[nextPh], bb.vdPct[ph], CALC_REL_TOL, 1e-9)) {
            expect.fail(`Case ${i} rot board ${id} vdPct: ${nextPh}=${br.vdPct[nextPh]} vs ${ph}=${bb.vdPct[ph]}`);
          }
        }
        if (!isClose(br.neutralA, bb.neutralA, CALC_REL_TOL, 1e-9) || !isClose(br.neutralShiftV, bb.neutralShiftV, CALC_REL_TOL, 1e-9) || !isClose(br.unbalancePct, bb.unbalancePct, CALC_REL_TOL, 1e-9) || br.status !== bb.status) {
          expect.fail(`Case ${i} rot board ${id} invariants changed`);
        }
      }

      // Shuffle boards and feeders.
      const pShuf: Project = {
        ...p,
        boards: shuffle(rng, p.boards.map((b) => ({ ...b }))),
        feeders: shuffle(rng, p.feeders.map((f) => ({ ...f })))
      };
      const rShuf = unbalancedFlow(pShuf);
      const bmShuf = boardMap(rShuf);
      const cmBase = circuitMap(base);
      const cmShuf = circuitMap(rShuf);
      for (const [id, bb] of bmBase) {
        const bs = bmShuf.get(id);
        if (!bs) expect.fail(`Case ${i} shuffle missing board ${id}`);
        for (const ph of PHASES) {
          if (!isClose(bs.voltageV[ph], bb.voltageV[ph], CALC_REL_TOL, 1e-9)) {
            expect.fail(`Case ${i} shuffle board ${id} V_${ph}: ${bs.voltageV[ph]} vs ${bb.voltageV[ph]}`);
          }
        }
        if (!isClose(bs.neutralA, bb.neutralA, CALC_REL_TOL, 1e-9) || bs.status !== bb.status) {
          expect.fail(`Case ${i} shuffle board ${id} mismatch`);
        }
      }
      for (const [id, cb] of cmBase) {
        const cs = cmShuf.get(id);
        if (!cs || !isClose(cs.endV, cb.endV, CALC_REL_TOL, 1e-9) || !isClose(cs.vdPct, cb.vdPct, CALC_REL_TOL, 1e-9)) {
          expect.fail(`Case ${i} shuffle circuit ${id} mismatch`);
        }
      }
      checked++;
    }
    expect(checked).toBeGreaterThanOrEqual(MIN_CHECKED);
  });

  it('5. direction: longer or smaller incomer, more balanced load, and larger transformer move voltages the right way', () => {
    const rng = makeRng(1005);
    let checked = 0;
    for (let i = 0; i < CASES; i++) {
      const p = genProject(rng, i, { balanced: true, maxMain: 1, maxChildren: 2 });
      const base = unbalancedFlow(p);
      if (!base.converged) continue;
      const bmBase = boardMap(base);

      // (a) Longer incomer never raises the fed board's worst voltage.
      const inc = p.feeders.find((f) => f.feedsBoardId);
      if (inc) {
        const pLong: Project = {
          ...p,
          boards: p.boards.map((b) => ({ ...b })),
          feeders: p.feeders.map((f) => (f.id === inc.id ? { ...f, lengthM: round2(f.lengthM * 1.4 + 5) } : { ...f }))
        };
        const rLong = unbalancedFlow(pLong);
        if (rLong.converged) {
          const b0 = bmBase.get(inc.feedsBoardId!)!;
          const b1 = boardMap(rLong).get(inc.feedsBoardId!)!;
          const w0 = Math.min(b0.voltageV.R, b0.voltageV.Y, b0.voltageV.B);
          const w1 = Math.min(b1.voltageV.R, b1.voltageV.Y, b1.voltageV.B);
          if (w1 > w0 + 1e-7) {
            expect.fail(`Case ${i}: longer incomer raised voltage ${w0} -> ${w1}`);
          }
        }
        // Smaller incomer (next smaller CSA if available) never raises voltage.
        const idx = CU_SIZES.indexOf(inc.cableCsaMm2 as (typeof CU_SIZES)[number]);
        if (idx > 3) {
          const smaller = CU_SIZES[idx - 1];
          const pSmall: Project = {
            ...p,
            boards: p.boards.map((b) => ({ ...b })),
            feeders: p.feeders.map((f) => (f.id === inc.id ? { ...f, cableCsaMm2: smaller } : { ...f }))
          };
          const rSmall = unbalancedFlow(pSmall);
          if (rSmall.converged) {
            const b0 = bmBase.get(inc.feedsBoardId!)!;
            const b1 = boardMap(rSmall).get(inc.feedsBoardId!)!;
            const w0 = Math.min(b0.voltageV.R, b0.voltageV.Y, b0.voltageV.B);
            const w1 = Math.min(b1.voltageV.R, b1.voltageV.Y, b1.voltageV.B);
            if (w1 > w0 + 1e-7) {
              expect.fail(`Case ${i}: smaller incomer ${inc.cableCsaMm2}->${smaller} raised voltage ${w0} -> ${w1}`);
            }
          }
        }
      }

      // (b) More balanced load never raises any board's voltage.
      const pMore: Project = {
        ...p,
        boards: p.boards.map((b) => ({ ...b })),
        feeders: p.feeders.map((f) => (!f.feedsBoardId ? { ...f, loadKw: round2(f.loadKw * 1.25 + 1) } : { ...f }))
      };
      const rMore = unbalancedFlow(pMore);
      if (rMore.converged) {
        const bmMore = boardMap(rMore);
        for (const [id, b0] of bmBase) {
          const b1 = bmMore.get(id)!;
          for (const ph of PHASES) {
            if (b1.voltageV[ph] > b0.voltageV[ph] + 1e-7) {
              expect.fail(`Case ${i}: more balanced load raised board ${id} V_${ph} ${b0.voltageV[ph]} -> ${b1.voltageV[ph]}`);
            }
          }
        }
      }

      // (c) Larger transformer (same %Z, no Pk) never lowers the main busbar voltage.
      const main = p.boards.find((b) => !b.upstreamId)!;
      const pTxBase: Project = {
        ...p,
        boards: p.boards.map((b) => (b.id === main.id ? { ...b, sourcePkKw: undefined } : { ...b })),
        feeders: p.feeders.map((f) => ({ ...f }))
      };
      const pTxBig: Project = {
        ...p,
        boards: p.boards.map((b) => (b.id === main.id ? { ...b, sourcePkKw: undefined, sourceKva: b.sourceKva! * 1.5 } : { ...b })),
        feeders: p.feeders.map((f) => ({ ...f }))
      };
      const rTx0 = unbalancedFlow(pTxBase);
      const rTx1 = unbalancedFlow(pTxBig);
      if (rTx0.converged && rTx1.converged) {
        const v0 = boardMap(rTx0).get(main.id)!.voltageV.R;
        const v1 = boardMap(rTx1).get(main.id)!.voltageV.R;
        if (v1 < v0 - 1e-7) {
          expect.fail(`Case ${i}: larger transformer lowered main voltage ${v0} -> ${v1}`);
        }
      }
      checked++;
    }
    expect(checked).toBeGreaterThanOrEqual(MIN_CHECKED);
  });

  it('6. status matches drop limit, neutral rating and unbalance rules', () => {
    const rng = makeRng(1006);
    let checked = 0;
    let unbalanceOnly = 0;
    for (let i = 0; i < CASES; i++) {
      const p = genProject(rng, i, { allowHighDrop: true, maxMain: 1, maxChildren: 2 });
      // Every other case: one phase loaded and a high drop limit, so that the voltage unbalance alone sets the status.
      if (i % 2) {
        p.vdLimitPct = 40;
        for (const f of p.feeders) if (!f.feedsBoardId) Object.assign(f, { cores: 2, phase: 'R' });
      }
      const res = unbalancedFlow(p);
      if (!res.converged) continue;
      const limit = p.vdLimitPct;
      for (const x of res.circuits) {
        if (Math.abs(x.vdPct - limit) < LIMIT_MARGIN || Math.abs(x.vdPct - limit * 0.85) < LIMIT_MARGIN) continue;
        const expected = x.vdPct > limit ? 'bad' : x.vdPct > limit * 0.85 ? 'warn' : 'ok';
        if (x.status !== expected) expect.fail(`Case ${i} circuit ${x.feeder.id}: status=${x.status} expected=${expected} (drop=${x.vdPct} limit=${limit})`);
      }
      for (const b of res.boards) {
        const inc = p.feeders.find((f) => f.feedsBoardId === b.boardId && f.boardId === p.boards.find((x) => x.id === b.boardId)?.upstreamId);
        const iz = inc ? feederRating(p, inc).iz : undefined;
        const worstDrop = b.vdPct[b.worstPhase];
        const nearLimit =
          Math.abs(worstDrop - limit) < LIMIT_MARGIN ||
          Math.abs(worstDrop - limit * 0.85) < LIMIT_MARGIN ||
          Math.abs(b.unbalancePct - VOLTAGE_UNBALANCE_LIMIT_PCT) < LIMIT_MARGIN ||
          (iz !== undefined && Number.isFinite(iz) && Math.abs(b.neutralA - iz) < LIMIT_MARGIN);
        if (nearLimit) continue;

        const isBad = worstDrop > limit || (iz !== undefined && Number.isFinite(iz) && b.neutralA > iz);
        const isWarn = !isBad && (worstDrop > limit * 0.85 || b.unbalancePct > VOLTAGE_UNBALANCE_LIMIT_PCT);
        const expected = isBad ? 'bad' : isWarn ? 'warn' : 'ok';
        if (isWarn && worstDrop < limit * 0.85 && b.unbalancePct < 3) unbalanceOnly++;
        if (b.status !== expected) {
          expect.fail(
            `Case ${i} board ${b.boardId}: status=${b.status} expected=${expected} (drop=${worstDrop} limit=${limit} unbal=${b.unbalancePct} neutralA=${b.neutralA} iz=${iz})`
          );
        }
      }
      checked++;
    }
    expect(checked).toBeGreaterThanOrEqual(MIN_CHECKED);
    expect(unbalanceOnly).toBeGreaterThanOrEqual(10);
  });

  it('7. every board is energised or notEnergised (never both or neither), normal networks converge, and overloaded networks never report converged with a wrong voltage or ok with NaN', () => {
    const rng = makeRng(1007);
    let checked = 0;
    for (let i = 0; i < CASES; i++) {
      const p = genProject(rng, i, { includeSpecial: true });
      // Occasionally disconnect one board or remove a source to test notEnergised partition.
      if (i % 5 === 0 && p.boards.length > 1) {
        const dropInc = p.feeders.find((f) => f.feedsBoardId);
        if (dropInc) p.feeders = p.feeders.filter((f) => f.id !== dropInc.id);
      }
      const res = unbalancedFlow(p);
      const inBoards = new Set(res.boards.map((b) => b.boardId));
      const inNot = new Set(res.notEnergised);
      for (const b of p.boards) {
        const a = inBoards.has(b.id);
        const n = inNot.has(b.id);
        if (a === n) {
          expect.fail(`Case ${i} board ${b.id}: inBoards=${a} inNotEnergised=${n}`);
        }
      }
      if (!res.converged) {
        expect.fail(`Case ${i}: normal network did not converge; input=${describeProject(p)}`);
      }
      checked++;
    }
    expect(checked).toBeGreaterThanOrEqual(MIN_CHECKED);

    // Overloaded balanced networks beyond the voltage-collapse nose point.
    let overloadedChecked = 0;
    for (let i = 0; i < CASES; i++) {
      const voltageV = round2(randRange(rng, 380, 415));
      const ePhase = voltageV / SQRT3;
      const sourceKva = pick(rng, [315, 500, 630]);
      const sourceImpedancePct = round2(randRange(rng, 4, 7));
      const incSize = pick(rng, [10, 16, 25]);
      const incLen = round2(randRange(rng, 60, 150));
      const pf = round2(randRange(rng, 0.7, 0.95));
      const incFeeder: Feeder = {
        id: 'INC',
        boardId: 'MDB',
        feedsBoardId: 'DB',
        name: 'Incomer',
        loadKw: 0,
        demandFactor: 1,
        powerFactor: 1,
        lengthM: incLen,
        cableCsaMm2: incSize,
        cores: 4,
        breakerRatingA: 250,
        breakerIcuKa: 36
      };
      const baseProj: Project = {
        name: `Overload_${i}`,
        voltageV,
        frequencyHz: 50,
        ambientC: 30,
        vdLimitPct: 4,
        boards: [
          { id: 'MDB', name: 'MDB', sourceKva, sourceImpedancePct },
          { id: 'DB', name: 'DB', upstreamId: 'MDB' }
        ],
        feeders: [incFeeder],
        updatedAt: ''
      };
      const zTx = indepTxZ(sourceKva, sourceImpedancePct, voltageV);
      const zCab = indepFeederZ(baseProj, incFeeder);
      const rTot = zTx.re + zCab.re;
      const xTot = zTx.im + zCab.im;
      const zMag = Math.hypot(rTot, xTot);
      // Max transferable active power per phase at this pf is roughly E^2 / (2*(Z + R + X*tan)).
      const tan = Math.tan(Math.acos(pf));
      const pMaxPh = (ePhase * ePhase) / (2 * (Math.hypot(1, tan) * zMag + rTot + xTot * tan));
      const overloadKw = round2(((pMaxPh * 3) / 1000) * randRange(rng, 1.5, 4));
      const pOver: Project = {
        ...baseProj,
        boards: baseProj.boards.map((b) => ({ ...b })),
        feeders: [
          { ...incFeeder },
          {
            id: 'BIG',
            boardId: 'DB',
            name: 'Huge load',
            loadKw: overloadKw,
            demandFactor: 1,
            powerFactor: pf,
            lengthM: 10,
            cableCsaMm2: 25,
            cores: 4,
            breakerRatingA: 250,
            breakerIcuKa: 36
          }
        ]
      };
      const pPh = (overloadKw * 1000) / 3;
      const qPh = pPh * tan;
      if (closedFormPhaseV(ePhase, rTot, xTot, pPh, qPh) !== null) continue;

      const res = unbalancedFlow(pOver);
      for (const b of res.boards) {
        const hasNan = !Number.isFinite(b.voltageV.R) || !Number.isFinite(b.voltageV.Y) || !Number.isFinite(b.voltageV.B) || !Number.isFinite(b.vdPct[b.worstPhase]);
        if (hasNan && b.status === 'ok') {
          expect.fail(`Overload case ${i} board ${b.boardId}: reported status='ok' with NaN values (${JSON.stringify(b)})`);
        }
      }
      if (res.converged) {
        const db = boardMap(res).get('DB')!;
        const v = db.voltageV.R;
        const lhs = v ** 4 + (2 * (pPh * rTot + qPh * xTot) - ePhase * ePhase) * v * v + (pPh * pPh + qPh * qPh) * (rTot * rTot + xTot * xTot);
        if (!Number.isFinite(v) || Math.abs(lhs) > 1e-3 * ePhase ** 4) {
          expect.fail(`Overload case ${i}: converged=true with wrong voltage V=${v} (overloadKw=${overloadKw}, voltageV=${voltageV}, incLen=${incLen}, incSize=${incSize})`);
        }
      }
      overloadedChecked++;
    }
    expect(overloadedChecked).toBeGreaterThanOrEqual(MIN_CHECKED);
  });

  it('8. BOARD VOLTAGE: a main board with its own voltageV matches a project whose project voltage is that voltage', () => {
    const rng = makeRng(1008);
    let checked = 0;
    for (let i = 0; i < CASES; i++) {
      const boardV = pick(rng, [480, 600, 690, 1000]);
      const base = genProject(rng, i, { maxMain: 1, maxChildren: 2 });
      const pOwn: Project = {
        ...base,
        voltageV: 400,
        boards: base.boards.map((b) => (!b.upstreamId ? { ...b, voltageV: boardV } : { ...b })),
        feeders: base.feeders.map((f) => ({ ...f }))
      };
      const pProj: Project = {
        ...base,
        voltageV: boardV,
        boards: base.boards.map((b) => ({ ...b })),
        feeders: base.feeders.map((f) => ({ ...f }))
      };
      const rOwn = unbalancedFlow(pOwn);
      const rProj = unbalancedFlow(pProj);
      if (!rProj.converged) continue;
      const bmOwn = boardMap(rOwn);
      const bmProj = boardMap(rProj);
      for (const [id, bp] of bmProj) {
        const bo = bmOwn.get(id)!;
        for (const ph of PHASES) {
          if (!isClose(bo.voltageV[ph], bp.voltageV[ph], V_REL_TOL)) {
            expect.fail(`Case ${i} board ${id} V_${ph} (boardV=${boardV} in 400V project): own=${bo.voltageV[ph]} proj=${bp.voltageV[ph]}`);
          }
          if (!isClose(bo.vdPct[ph], bp.vdPct[ph], 0, PCT_ABS_TOL)) {
            expect.fail(`Case ${i} board ${id} vdPct_${ph} (boardV=${boardV}): own=${bo.vdPct[ph]} proj=${bp.vdPct[ph]}`);
          }
        }
        if (!isClose(bo.neutralA, bp.neutralA, V_REL_TOL, 1e-5)) {
          expect.fail(`Case ${i} board ${id} neutralA (boardV=${boardV}): own=${bo.neutralA} proj=${bp.neutralA}`);
        }
      }
      checked++;
    }
    expect(checked).toBeGreaterThanOrEqual(MIN_CHECKED);
  });

  it('9. IN-LINE TRANSFORMER: a board fed through inlineTx includes the transformer drop and matches the closed form', () => {
    const rng = makeRng(1009);
    let checked = 0;
    for (let i = 0; i < CASES; i++) {
      const primV = pick(rng, [400, 690, 11000]);
      const secV = 400;
      const mainKva = pick(rng, [1000, 1600, 2000, 2500]);
      const mainZ = round2(randRange(rng, 4, 6));
      const inKva = pick(rng, [100, 160, 250, 315, 500]);
      const inZ = round2(randRange(rng, 4, 6.5));
      const inXr = round2(randRange(rng, 3, 10));
      const loadKw = round2(randRange(rng, 10, inKva * 0.6));
      const pf = round2(randRange(rng, 0.75, 0.98));
      const incLen = round2(randRange(rng, 10, 50));
      const incSize = pick(rng, [50, 70, 95, 120, 150, 185, 240]);

      const incFeeder: Feeder = {
        id: 'INC',
        boardId: 'MDB',
        feedsBoardId: 'SUB',
        name: 'Inline tx incomer',
        loadKw: 0,
        demandFactor: 1,
        powerFactor: 1,
        lengthM: incLen,
        cableCsaMm2: incSize,
        cores: 4,
        breakerRatingA: 400,
        breakerIcuKa: 36,
        inlineTx: { sourceKva: inKva, sourceImpedancePct: inZ, sourceXr: inXr }
      };
      const p: Project = {
        name: `InlineTx_${i}`,
        voltageV: primV,
        frequencyHz: 50,
        ambientC: 30,
        vdLimitPct: 5,
        boards: [
          { id: 'MDB', name: 'MDB', sourceKva: mainKva, sourceImpedancePct: mainZ, voltageV: primV },
          { id: 'SUB', name: 'SUB', upstreamId: 'MDB', voltageV: secV }
        ],
        feeders: [
          incFeeder,
          {
            id: 'L1',
            boardId: 'SUB',
            name: 'Load',
            loadKw,
            demandFactor: 1,
            powerFactor: pf,
            lengthM: 15,
            cableCsaMm2: 50,
            cores: 4,
            breakerRatingA: 250,
            breakerIcuKa: 36
          }
        ],
        updatedAt: ''
      };

      const res = unbalancedFlow(p);
      if (!res.converged) continue;
      const bMain = boardMap(res).get('MDB')!;
      const bSub = boardMap(res).get('SUB')!;
      const primPu = bMain.voltageV.R / (primV / SQRT3);
      const eSec = primPu * (secV / SQRT3);
      const zInTx = indepTxZ(inKva, inZ, secV, inXr);
      const zCab = indepFeederZ(p, incFeeder);
      const pPh = (loadKw * 1000) / 3;
      const qPh = pPh * Math.tan(Math.acos(pf));
      const vSecClosed = closedFormPhaseV(eSec, zInTx.re + zCab.re, zInTx.im + zCab.im, pPh, qPh);
      if (vSecClosed === null) continue;

      const relErr = Math.abs(bSub.voltageV.R - vSecClosed) / vSecClosed;
      if (relErr > 0.0005) {
        expect.fail(
          `Case ${i} (primV=${primV}, secV=${secV}, inKva=${inKva}, inZ=${inZ}, loadKw=${loadKw}): app SUB V=${bSub.voltageV.R}, closed=${vSecClosed}, relErr=${(relErr * 100).toFixed(4)}%`
        );
      }
      checked++;
    }
    expect(checked).toBeGreaterThanOrEqual(MIN_CHECKED);
  });

  it('9b. IN-LINE TRANSFORMER, unbalanced loads: a delta primary carries no neutral current, a star primary does, and power is kept', () => {
    const rng = makeRng(10092);
    for (let i = 0; i < CASES; i++) {
      const star = i % 2 === 1;
      const kw = PHASES.map(() => round2(randRange(rng, 1, 25)));
      const line = (id: string, boardId: string, extra: Partial<Feeder>): Feeder => ({ id, boardId, name: id, loadKw: 0, demandFactor: 1, powerFactor: 1, lengthM: 20, cableCsaMm2: 95, cores: 4, breakerRatingA: 250, breakerIcuKa: 36, ...extra });
      const p: Project = {
        name: `Unbal_${i}`, voltageV: 690, frequencyHz: 50, ambientC: 30, vdLimitPct: 5, updatedAt: '',
        boards: [{ id: 'MDB', name: 'MDB', sourceKva: 1000, sourceImpedancePct: 5 }, { id: 'UP', name: 'UP', upstreamId: 'MDB' }, { id: 'SUB', name: 'SUB', upstreamId: 'UP', voltageV: 400 }],
        feeders: [
          line('I1', 'MDB', { feedsBoardId: 'UP' }),
          line('I2', 'UP', { feedsBoardId: 'SUB', inlineTx: { sourceKva: 160, sourceImpedancePct: 4, ...(star ? { vectorGroup: 'YNyn0' } : {}) } }),
          ...PHASES.map((ph, k) => line(`L${ph}`, 'SUB', { cores: 2, phase: ph, loadKw: kw[k], powerFactor: 0.9 }))
        ]
      };
      const res = unbalancedFlow(p);
      const bm = boardMap(res);
      const up = bm.get('UP')!, sub = bm.get('SUB')!;
      // Neutral current behind the transformer: the phasor sum of the three load currents at the voltages reported.
      if (Math.max(...kw) - Math.min(...kw) < 1) continue;
      if (!res.converged || sub.neutralA < 0.5) expect.fail(`Case ${i}: converged=${res.converged} sub neutral=${sub.neutralA}`);
      if (star ? !isClose(up.neutralA, (sub.neutralA * 400) / 690, 0.001) : up.neutralA > 1e-6) expect.fail(`Case ${i} star=${star}: primary neutral=${up.neutralA}, secondary=${sub.neutralA}`);
      if (Math.max(sub.vdPct.R, sub.vdPct.Y, sub.vdPct.B) <= Math.max(up.vdPct.R, up.vdPct.Y, up.vdPct.B)) expect.fail(`Case ${i}: no drop in the transformer`);
    }
  });

  it('10. LV SUPPLY: a main board with a stated supply is solved from its supply point, with the boards below it', () => {
    const rng = makeRng(1010);
    let checked = 0;
    let mainSolvedCount = 0;
    let mainNotEnergisedCount = 0;
    for (let i = 0; i < CASES; i++) {
      const base = genProject(rng, i, { maxMain: 1, maxChildren: 3 });
      const faultKa = round2(randRange(rng, 10, 50));
      const xr = round2(randRange(rng, 2, 8));
      const p: Project = {
        ...base,
        boards: base.boards.map((b) =>
          !b.upstreamId
            ? {
                id: b.id,
                name: b.name,
                supply: {
                  fedFrom: 'Utility',
                  faultKa,
                  xr,
                  ratingA: 800,
                  ...(i % 2 ? { vdUsedPct: 1.5, incomer: { cableCsaMm2: 240, lengthM: 30, parallel: 2 } } : {})
                }
              }
            : { ...b }
        ),
        feeders: base.feeders.map((f) => ({ ...f }))
      };
      const res = unbalancedFlow(p);
      const inBoards = new Set(res.boards.map((b) => b.boardId));
      const inNot = new Set(res.notEnergised);
      const mainId = p.boards.find((b) => !b.upstreamId)!.id;
      // The main board: nominal voltage, less the drop used upstream and that of the incoming cable (balanced closed form below).
      if (!inBoards.has(mainId) || inNot.size) expect.fail(`Case ${i}: LV-supplied main board not solved (${[...inNot].join(', ')})`);
      if (!(i % 2)) {
        const m = boardMap(res).get(mainId)!;
        for (const ph of PHASES) if (!isClose(m.voltageV[ph], p.voltageV / SQRT3, CALC_REL_TOL) || Math.abs(m.vdPct[ph]) > 1e-9) expect.fail(`Case ${i}: main busbar ${m.voltageV[ph]} V, drop ${m.vdPct[ph]} %`);
      } else {
        const kw = round2(randRange(rng, 20, 250));
        const one: Project = { ...p, boards: [p.boards.find((b) => b.id === mainId)!], feeders: [{ ...p.feeders.find((f) => !f.feedsBoardId)!, boardId: mainId, cores: 4, phase: 'RYB', loadKw: kw, demandFactor: 1, powerFactor: 0.9 }] };
        const z = indepFeederZ(one, { ...one.feeders[0], cableType: undefined, busduct: undefined, cableCsaMm2: 240, lengthM: 30, parallel: 2 });
        const u0 = p.voltageV / SQRT3, pPh = (kw * 1000) / 3;
        const want = closedFormPhaseV(u0 * 0.985, z.re, z.im, pPh, pPh * Math.tan(Math.acos(0.9)))!;
        const m = boardMap(unbalancedFlow(one)).get(mainId)!;
        if (!isClose(m.voltageV.R, want, V_REL_TOL) || !isClose(m.vdPct.R, (1 - want / u0) * 100, 0, PCT_ABS_TOL)) expect.fail(`Case ${i}: main busbar ${m.voltageV.R} V (${m.vdPct.R} %), expected ${want} V`);
      }
      const mainSolved = inBoards.has(mainId);
      if (mainSolved) mainSolvedCount++;
      else mainNotEnergisedCount++;

      for (const b of p.boards) {
        const a = inBoards.has(b.id);
        const n = inNot.has(b.id);
        if (a === n) {
          expect.fail(`Case ${i} board ${b.id}: inBoards=${a} inNotEnergised=${n}`);
        }
        // If main is not energised, no downstream board may be drawn as solved.
        if (!mainSolved && a) {
          expect.fail(`Case ${i}: main board ${mainId} is in notEnergised but downstream board ${b.id} is in boards`);
        }
      }
      checked++;
    }
    expect(checked).toBeGreaterThanOrEqual(MIN_CHECKED);
    expect(mainSolvedCount + mainNotEnergisedCount).toBe(checked);
  });

  it('11. CABLE DATA: cableDataByType with aluminium cables and busduct incomers match the independent solution', () => {
    const rng = makeRng(1011);
    let checked = 0;
    for (let i = 0; i < CASES; i++) {
      const p = genProject(rng, i, {
        cableDataByType: true,
        alCables: true,
        busductIncomers: i % 2 === 0,
        maxMain: 1,
        maxChildren: 2
      });
      const ref = indepSolveFlow(p);
      if (!ref.converged || ref.maxResidual >= 1e-9) continue;
      const res = unbalancedFlow(p);
      if (!res.converged) expect.fail(`Case ${i}: app did not converge; input=${describeProject(p)}`);
      const bm = boardMap(res);
      for (const [id, rb] of ref.boards) {
        const ab = bm.get(id)!;
        for (const ph of PHASES) {
          if (!isClose(ab.voltageV[ph], rb.voltageV[ph], V_REL_TOL)) {
            expect.fail(`Case ${i} board ${id} V_${ph}: app=${ab.voltageV[ph]} ref=${rb.voltageV[ph]}; input=${describeProject(p)}`);
          }
          if (!isClose(ab.vdPct[ph], rb.vdPct[ph], 0, PCT_ABS_TOL)) {
            expect.fail(`Case ${i} board ${id} vdPct_${ph}: app=${ab.vdPct[ph]} ref=${rb.vdPct[ph]}; input=${describeProject(p)}`);
          }
        }
      }
      const cm = circuitMap(res);
      for (const [id, rc] of ref.circuits) {
        const ac = cm.get(id)!;
        if (!isClose(ac.endV, rc.endV, V_REL_TOL)) {
          expect.fail(`Case ${i} circuit ${id} endV: app=${ac.endV} ref=${rc.endV}; input=${describeProject(p)}`);
        }
      }
      checked++;
    }
    expect(checked).toBeGreaterThanOrEqual(MIN_CHECKED);
  });

  it('12. bad input (NaN, zero, negative length, load, pf, voltage, kVA) never throws and never gives ok with a NaN value', () => {
    const rng = makeRng(1012);
    const badVals = [NaN, 0, -1, -50, Infinity, -Infinity];
    let checked = 0;
    for (let i = 0; i < CASES; i++) {
      const p = genProject(rng, i, { maxMain: 1, maxChildren: 1 });
      const kind = i % 6;
      const bad = pick(rng, badVals);
      if (kind === 0) p.voltageV = bad;
      else if (kind === 1) p.boards[0].sourceKva = bad;
      else if (kind === 2) p.feeders[0].lengthM = bad;
      else if (kind === 3) p.feeders[p.feeders.length - 1].loadKw = bad;
      else if (kind === 4) p.feeders[p.feeders.length - 1].powerFactor = bad;
      else p.boards[0].sourceImpedancePct = bad;

      let res: UnbalancedFlow;
      try {
        res = unbalancedFlow(p);
      } catch (err) {
        expect.fail(`Case ${i} (kind=${kind}, bad=${String(bad)}): threw ${String(err)}`);
      }
      for (const b of res.boards) {
        const anyNan =
          !Number.isFinite(b.voltageV.R) ||
          !Number.isFinite(b.voltageV.Y) ||
          !Number.isFinite(b.voltageV.B) ||
          !Number.isFinite(b.vdPct.R) ||
          !Number.isFinite(b.vdPct.Y) ||
          !Number.isFinite(b.vdPct.B) ||
          !Number.isFinite(b.neutralA) ||
          !Number.isFinite(b.unbalancePct);
        if (anyNan && b.status !== 'bad') {
          expect.fail(`Case ${i} (kind=${kind}, bad=${String(bad)}) board ${b.boardId}: status='ok' with non-finite value (${JSON.stringify(b)})`);
        }
      }
      for (const cir of res.circuits) {
        if ((!Number.isFinite(cir.endV) || !Number.isFinite(cir.vdPct)) && cir.status !== 'bad') {
          expect.fail(`Case ${i} (kind=${kind}, bad=${String(bad)}) circuit ${cir.feeder.id}: status='ok' with non-finite endV=${cir.endV} vdPct=${cir.vdPct}`);
        }
      }
      // The circuit with the bad value itself is never a pass (a length or load of zero is a valid value).
      if (kind >= 2 && kind <= 4 && !(bad === 0 && kind !== 4)) {
        const f = p.feeders[kind === 2 ? 0 : p.feeders.length - 1];
        const own = res.circuits.find((x) => x.feeder.id === f.id) ?? res.boards.find((b) => b.boardId === f.feedsBoardId);
        if (own && own.status !== 'bad') expect.fail(`Case ${i} (kind=${kind}, bad=${String(bad)}): ${f.id} status=${own.status}`);
      }
      if ((kind === 0 || kind === 1) && res.boards.some((b) => b.status !== 'bad')) expect.fail(`Case ${i} (kind=${kind}, bad=${String(bad)}): ${JSON.stringify(res.boards)}`);
      checked++;
    }
    expect(checked).toBeGreaterThanOrEqual(MIN_CHECKED);
  });

  it('12b. one bad value or one overloaded supply does not spoil the boards that do not depend on it', () => {
    const rng = makeRng(10122);
    for (let i = 0; i < CASES; i++) {
      const p = genProject(rng, i, { maxMain: 1 });
      const other = genProject(makeRng(50_000 + i), i, { maxMain: 1 });
      const two: Project = {
        ...p,
        boards: [...p.boards, ...other.boards.map((b) => ({ ...b, id: `X${b.id}`, ...(b.upstreamId ? { upstreamId: `X${b.upstreamId}` } : {}) }))],
        feeders: [...p.feeders, ...other.feeders.map((f) => ({ ...f, id: `X${f.id}`, boardId: `X${f.boardId}`, ...(f.feedsBoardId ? { feedsBoardId: `X${f.feedsBoardId}` } : {}) }))]
      };
      const last = two.feeders[two.feeders.length - 1];
      last.loadKw = i % 2 ? NaN : 1e6;
      const res = boardMap(unbalancedFlow(two));
      for (const [id, want] of boardMap(unbalancedFlow(p))) {
        const got = res.get(id)!;
        if (got.status !== want.status || !isClose(got.voltageV.R, want.voltageV.R, V_REL_TOL)) expect.fail(`Case ${i} board ${id}: ${got.status} ${got.voltageV.R} V, alone ${want.status} ${want.voltageV.R} V`);
      }
      if (res.get(last.boardId)!.status !== 'bad') expect.fail(`Case ${i}: ${last.boardId} status=${res.get(last.boardId)!.status}`);
    }
  });
});

describe('load flow rules: OpenDSS export', () => {
  it('13. one Line per feeder with matching buses, Loads at kW x df (standby/fire 0), Capacitors at full kvar, Generators as Generator', () => {
    const rng = makeRng(2013);
    let checked = 0;
    for (let i = 0; i < CASES; i++) {
      const p = genProject(rng, i, { includeSpecial: true, includeCaps: true });
      const { script } = exportDss(p);
      const parsed = parseDss(script);
      const lines = parsed.elements.filter((e) => e.cls === 'Line');
      const loads = new Map(parsed.elements.filter((e) => e.cls === 'Load').map((e) => [e.name, e]));
      const caps = new Map(parsed.elements.filter((e) => e.cls === 'Capacitor').map((e) => [e.name, e]));
      const gens = new Map(parsed.elements.filter((e) => e.cls === 'Generator').map((e) => [e.name, e]));

      if (lines.length !== p.feeders.length) {
        expect.fail(`Case ${i}: Line count ${lines.length} !== feeder count ${p.feeders.length}`);
      }
      const lineByName = new Map(lines.map((l) => [l.name, l]));
      for (const f of p.feeders) {
        const line = lineByName.get(f.id);
        if (!line) expect.fail(`Case ${i}: missing Line.${f.id}`);
        const expBus1 = `bb_${f.boardId}`;
        const expBus2 = f.feedsBoardId ? `bb_${f.feedsBoardId}` : `ld_${f.id}`;
        if (stripNodes(line.params.bus1) !== expBus1 || stripNodes(line.params.bus2) !== expBus2) {
          expect.fail(`Case ${i} Line.${f.id}: buses (${line.params.bus1}, ${line.params.bus2}) !== (${expBus1}, ${expBus2})`);
        }
        if (f.feedsBoardId) continue;
        const vKv = feederVoltageV(p, f) / 1000;
        const expKv = f.cores === 2 ? vKv / SQRT3 : vKv;
        if (f.kvar) {
          const cap = caps.get(f.id);
          if (!cap) expect.fail(`Case ${i}: missing Capacitor.${f.id}`);
          if (!isClose(Number(cap.params.kvar), f.kvar, SCRIPT_REL_TOL, 0.001) || !isClose(Number(cap.params.kv), expKv, SCRIPT_REL_TOL, 0.0005)) {
            expect.fail(`Case ${i} Capacitor.${f.id}: kvar=${cap.params.kvar} (exp ${f.kvar}), kv=${cap.params.kv} (exp ${expKv})`);
          }
        } else if (f.generation) {
          const gen = gens.get(f.id);
          if (!gen) expect.fail(`Case ${i}: missing Generator.${f.id}`);
          const expKw = f.loadKw * f.demandFactor;
          if (!isClose(Number(gen.params.kW), expKw, SCRIPT_REL_TOL, 0.001) || !isClose(Number(gen.params.pf), f.powerFactor, SCRIPT_REL_TOL, 0.001)) {
            expect.fail(`Case ${i} Generator.${f.id}: kW=${gen.params.kW} pf=${gen.params.pf}`);
          }
        } else {
          const ld = loads.get(f.id);
          if (!ld) expect.fail(`Case ${i}: missing Load.${f.id}`);
          const expKw = f.standbyUnit || f.fireOnly ? 0 : f.loadKw * f.demandFactor;
          if (
            !isClose(Number(ld.params.kW), expKw, SCRIPT_REL_TOL, 0.001) ||
            !isClose(Number(ld.params.pf), f.powerFactor, SCRIPT_REL_TOL, 0.001) ||
            !isClose(Number(ld.params.kv), expKv, SCRIPT_REL_TOL, 0.0005)
          ) {
            expect.fail(
              `Case ${i} Load.${f.id}: kW=${ld.params.kW} (exp ${expKw}), pf=${ld.params.pf} (exp ${f.powerFactor}), kv=${ld.params.kv} (exp ${expKv})`
            );
          }
        }
      }
      checked++;
    }
    expect(checked).toBeGreaterThanOrEqual(MIN_CHECKED);
  });

  function checkDssImpedanceCase(p: Project, caseNo: number, label: string): void {
    const { script } = exportDss(p);
    const parsed = parseDss(script);
    const lineByName = new Map(parsed.elements.filter((e) => e.cls === 'Line').map((e) => [e.name, e]));
    const codeByName = new Map(parsed.elements.filter((e) => e.cls === 'LineCode').map((e) => [e.name, e]));
    const evalMap = new Map(evaluateProject(p).map((r) => [r.feeder.id, r]));

    for (const f of p.feeders) {
      const line = lineByName.get(f.id);
      if (!line) expect.fail(`${label} case ${caseNo}: missing Line.${f.id}`);
      const lc = codeByName.get(line.params.linecode);
      if (!lc) expect.fail(`${label} case ${caseNo}: missing LineCode.${line.params.linecode}`);
      const r1 = Number(lc.params.r1);
      const x1 = Number(lc.params.x1);
      const lenM = Number(line.params.length);
      const rScript = (r1 * lenM) / 1000;
      const xScript = (x1 * lenM) / 1000;

      const mult = f.cores === 2 ? 2 : 1;
      const zExp = indepFeederZ(p, f);
      const rExp = zExp.re * mult;
      const xExp = zExp.im * mult;
      // Half of last printed digit: r1/x1 have 6 decimals, length has 3 decimals.
      const rTol = Math.max(SCRIPT_REL_TOL * Math.max(rScript, rExp), (5e-7 * lenM) / 1000 + (r1 * 5e-4) / 1000 + 1e-9);
      const xTol = Math.max(SCRIPT_REL_TOL * Math.max(xScript, xExp), (5e-7 * lenM) / 1000 + (x1 * 5e-4) / 1000 + 1e-9);
      if (Math.abs(rScript - rExp) > rTol || Math.abs(xScript - xExp) > xTol) {
        expect.fail(
          `${label} case ${caseNo} feeder ${f.id} (${f.cableType ?? 'default'}, busduct=${!!f.busduct}, par=${f.parallel ?? 1}, vdTempC=${p.vdTempC}): script Z=(${rScript}, ${xScript}) exp=(${rExp}, ${xExp})`
        );
      }

      if (!f.feedsBoardId && !f.kvar && !f.generation) {
        const er = evalMap.get(f.id)!;
        const cos = f.powerFactor;
        const sin = Math.sqrt(Math.max(0, 1 - cos * cos));
        const v = feederVoltageV(p, f);
        // For 2-core, script R and X already hold the go-and-return factor of 2.
        const vdScriptPct =
          f.cores === 2
            ? ((er.ib * (rScript * cos + xScript * sin)) / (v / SQRT3)) * 100
            : ((SQRT3 * er.ib * (rScript * cos + xScript * sin)) / v) * 100;
        if (!isClose(vdScriptPct, er.vdPct, SCRIPT_REL_TOL, PCT_ABS_TOL)) {
          expect.fail(
            `${label} case ${caseNo} feeder ${f.id}: vd from script=${vdScriptPct}% vs evaluateProject vdPct=${er.vdPct}%`
          );
        }
      }
    }
  }

  it('14a. IMPEDANCE (copper): script linecode impedance and voltage drop match the app', () => {
    const rng = makeRng(20141);
    let checked = 0;
    for (let i = 0; i < CASES; i++) {
      const p = genProject(rng, i, { maxMain: 1, maxChildren: 2 });
      p.vdTempC = undefined;
      for (const f of p.feeders) delete f.parallel;
      checkDssImpedanceCase(p, i, 'copper');
      checked++;
    }
    expect(checked).toBeGreaterThanOrEqual(MIN_CHECKED);
  });

  it('14b. IMPEDANCE (aluminium by type): script linecode impedance and voltage drop match the app', () => {
    const rng = makeRng(20142);
    let checked = 0;
    for (let i = 0; i < CASES; i++) {
      const p = genProject(rng, i, { cableDataByType: true, alCables: true, maxMain: 1, maxChildren: 2 });
      p.vdTempC = undefined;
      checkDssImpedanceCase(p, i, 'aluminium');
      checked++;
    }
    expect(checked).toBeGreaterThanOrEqual(MIN_CHECKED);
  });

  it('14c. IMPEDANCE (busduct): script linecode impedance and voltage drop match the app', () => {
    const rng = makeRng(20143);
    let checked = 0;
    for (let i = 0; i < CASES; i++) {
      const p = genProject(rng, i, { busductIncomers: true, maxMain: 1, maxChildren: 2 });
      // Ensure at least one busduct feeder in every case.
      if (!p.feeders.some((f) => f.busduct)) {
        p.feeders[0].busduct = { rMohmPerM: round2(randRange(rng, 0.05, 0.35)), xMohmPerM: round2(randRange(rng, 0.04, 0.2)), ratingA: 630 };
      }
      checkDssImpedanceCase(p, i, 'busduct');
      checked++;
    }
    expect(checked).toBeGreaterThanOrEqual(MIN_CHECKED);
  });

  it('14d. IMPEDANCE (parallel runs): script linecode impedance and voltage drop match the app', () => {
    const rng = makeRng(20144);
    let checked = 0;
    for (let i = 0; i < CASES; i++) {
      const p = genProject(rng, i, { maxMain: 1, maxChildren: 2 });
      p.vdTempC = undefined;
      for (const f of p.feeders) f.parallel = randInt(rng, 2, 3);
      checkDssImpedanceCase(p, i, 'parallel');
      checked++;
    }
    expect(checked).toBeGreaterThanOrEqual(MIN_CHECKED);
  });

  it('14e. IMPEDANCE (vdTempC): script linecode impedance and voltage drop match the app', () => {
    const rng = makeRng(20145);
    let checked = 0;
    for (let i = 0; i < CASES; i++) {
      const p = genProject(rng, i, { maxMain: 1, maxChildren: 2 });
      p.vdTempC = Math.round(randRange(rng, 40, 90));
      checkDssImpedanceCase(p, i, 'vdTempC');
      checked++;
    }
    expect(checked).toBeGreaterThanOrEqual(MIN_CHECKED);
  });

  it('15. TRANSFORMER: XHL and %loadloss combine to %Z, Pk sets %loadloss, kVs match board voltage, and inlineTx has two buses with cable on secondary', () => {
    const rng = makeRng(2015);
    let checked = 0;
    for (let i = 0; i < CASES; i++) {
      const primV = pick(rng, [400, 690, 11000]);
      const secV = 400;
      const mainKva = pick(rng, TX_KVAS);
      const mainZ = round2(randRange(rng, 4, 7));
      const mainXr = rng() < 0.5 ? round2(randRange(rng, 3, 12)) : undefined;
      const mainPk = rng() < 0.5 ? round2(randRange(rng, 1, mainKva * (mainZ / 100) * 0.45)) : undefined;
      const inKva = pick(rng, [100, 250, 315, 500]);
      const inZ = round2(randRange(rng, 4, 6.5));
      const inXr = rng() < 0.5 ? round2(randRange(rng, 3, 10)) : undefined;
      const inPk = rng() < 0.5 ? round2(randRange(rng, 0.5, inKva * (inZ / 100) * 0.45)) : undefined;

      const p: Project = {
        name: `Tx_${i}`,
        voltageV: primV,
        frequencyHz: 50,
        ambientC: 30,
        vdLimitPct: 4,
        boards: [
          {
            id: 'MDB',
            name: 'MDB',
            sourceKva: mainKva,
            sourceImpedancePct: mainZ,
            ...(mainXr !== undefined ? { sourceXr: mainXr } : {}),
            ...(mainPk !== undefined ? { sourcePkKw: mainPk } : {}),
            voltageV: primV
          },
          { id: 'SUB', name: 'SUB', upstreamId: 'MDB', voltageV: secV }
        ],
        feeders: [
          {
            id: 'INC1',
            boardId: 'MDB',
            feedsBoardId: 'SUB',
            name: 'Incomer',
            loadKw: 0,
            demandFactor: 1,
            powerFactor: 1,
            lengthM: 25,
            cableCsaMm2: 95,
            cores: 4,
            breakerRatingA: 250,
            breakerIcuKa: 36,
            inlineTx: {
              sourceKva: inKva,
              sourceImpedancePct: inZ,
              ...(inXr !== undefined ? { sourceXr: inXr } : {}),
              ...(inPk !== undefined ? { sourcePkKw: inPk } : {})
            }
          },
          {
            id: 'L1',
            boardId: 'SUB',
            name: 'Load',
            loadKw: 20,
            demandFactor: 1,
            powerFactor: 0.9,
            lengthM: 15,
            cableCsaMm2: 16,
            cores: 4,
            breakerRatingA: 63,
            breakerIcuKa: 10
          }
        ],
        updatedAt: ''
      };

      const { script } = exportDss(p);
      const parsed = parseDss(script);
      const txMain = parsed.elements.find((e) => e.cls === 'Transformer' && e.name === 'TX_MDB');
      const txIn = parsed.elements.find((e) => e.cls === 'Transformer' && e.name === 'TXI_INC1');
      const lineInc = parsed.elements.find((e) => e.cls === 'Line' && e.name === 'INC1');
      if (!txMain || !txIn || !lineInc) expect.fail(`Case ${i}: missing Transformer or Line element`);

      const checkTx = (tx: DssElement, kva: number, zPct: number, pk: number | undefined, xr: number | undefined, expKv1: number, expKv2: number, tag: string) => {
        const xhl = Number(tx.params.XHL);
        const ll = Number(tx.params['%loadloss']);
        const comb = Math.hypot(xhl, ll);
        if (!isClose(comb, zPct, SCRIPT_REL_TOL, 0.0005)) {
          expect.fail(`Case ${i} ${tag}: hypot(XHL=${xhl}, %loadloss=${ll})=${comb} !== %Z=${zPct}`);
        }
        if (pk !== undefined) {
          const expLl = (pk / kva) * 100;
          if (!isClose(ll, expLl, SCRIPT_REL_TOL, 0.0005)) {
            expect.fail(`Case ${i} ${tag}: %loadloss=${ll} !== Pk/S=${expLl}`);
          }
        } else if (!isClose(ll, zPct / Math.hypot(1, xr ?? 5), SCRIPT_REL_TOL, 0.0005)) {
          expect.fail(`Case ${i} ${tag}: %loadloss=${ll} for %Z=${zPct} and X/R=${xr}`);
        }
        const kvs = parseBracketList(tx.params.kVs).map(Number);
        if (kvs.length !== 2 || !isClose(kvs[0], expKv1, SCRIPT_REL_TOL, 0.0005) || !isClose(kvs[1], expKv2, SCRIPT_REL_TOL, 0.0005)) {
          expect.fail(`Case ${i} ${tag}: kVs=${tx.params.kVs} !== [${expKv1} ${expKv2}]`);
        }
      };

      checkTx(txMain, mainKva, mainZ, mainPk, mainXr, 11, boardVoltageV(p, 'MDB') / 1000, 'TX_MDB');
      checkTx(txIn, inKva, inZ, inPk, inXr, boardVoltageV(p, 'MDB') / 1000, boardVoltageV(p, 'SUB') / 1000, 'TXI_INC1');

      const inBuses = parseBracketList(txIn.params.buses);
      if (inBuses.length !== 2 || inBuses[0] !== 'bb_MDB' || inBuses[1] !== 'tx_INC1') {
        expect.fail(`Case ${i} TXI_INC1: buses=${txIn.params.buses} !== [bb_MDB tx_INC1]`);
      }
      if (stripNodes(lineInc.params.bus1) !== 'tx_INC1' || stripNodes(lineInc.params.bus2) !== 'bb_SUB') {
        expect.fail(`Case ${i} Line.INC1: bus1=${lineInc.params.bus1} bus2=${lineInc.params.bus2} !== tx_INC1, bb_SUB`);
      }
      checked++;
    }
    expect(checked).toBeGreaterThanOrEqual(MIN_CHECKED);
  });

  it('16. DIVERSITY: when a board has a diversity factor below 1, total Load kW matches main board demand or warnings say it does not', () => {
    const rng = makeRng(2016);
    let checked = 0;
    for (let i = 0; i < CASES; i++) {
      const p = genProject(rng, i, { maxMain: 1, maxChildren: 2 });
      p.panelDiversityInIb = true;
      p.boards[0].mdDemandFactor = round2(randRange(rng, 0.55, 0.9));
      const { script, warnings } = exportDss(p);
      const parsed = parseDss(script);
      const totalLoadKw = parsed.elements
        .filter((e) => e.cls === 'Load')
        .reduce((sum, e) => sum + Number(e.params.kW), 0);
      const indepMain = indepBoardDemandVA(p, p.boards[0].id);
      const expectedMainKw = (indepMain.R.re + indepMain.Y.re + indepMain.B.re) / 1000;
      const matches = isClose(totalLoadKw, expectedMainKw, SCRIPT_REL_TOL, 0.05);
      const warned = warnings.some((w) => /divers|demand|factor/i.test(w));
      if (!matches && !warned) {
        expect.fail(
          `Case ${i} (div=${p.boards[0].mdDemandFactor}): script total Load kW=${totalLoadKw.toFixed(3)} !== app main demand=${expectedMainKw.toFixed(3)} kW, and warnings=${JSON.stringify(warnings)}`
        );
      }
      checked++;
    }
    expect(checked).toBeGreaterThanOrEqual(MIN_CHECKED);
  });

  it('17. Names: awkward ids keep every element and bus name unique without losing anything, and line breaks in user text never inject a command line', () => {
    const rng = makeRng(2017);
    const awkwardPool = [
      'DB 1',
      'DB.1',
      'db_1',
      'DB-1',
      'DB/1',
      '   ',
      'A'.repeat(80),
      'Board\nClear',
      'Panel\r\nSolve',
      'Sub\u2028Show Faults',
      'Feed\u2029Redirect x'
    ];
    let checked = 0;
    for (let i = 0; i < CASES; i++) {
      const nSub = randInt(rng, 1, 3);
      const usedBoardIds = new Set<string>();
      const nextId = (prefix: string): string => {
        for (let t = 0; t < 20; t++) {
          const cand = rng() < 0.7 ? pick(rng, awkwardPool) : `${prefix} ${randInt(rng, 1, 4)}.${pick(rng, ['a', 'A', '1'])}`;
          if (!usedBoardIds.has(cand)) {
            usedBoardIds.add(cand);
            return cand;
          }
        }
        const fallback = `${prefix}_${usedBoardIds.size}`;
        usedBoardIds.add(fallback);
        return fallback;
      };

      const mainId = nextId('MDB');
      const boards: Board[] = [{ id: mainId, name: `Main\nClear ${i}`, sourceKva: 1000, sourceImpedancePct: 5 }];
      const feeders: Feeder[] = [];
      const usedFeederIds = new Set<string>();
      const nextFeederId = (): string => {
        for (let t = 0; t < 20; t++) {
          const cand = rng() < 0.7 ? pick(rng, awkwardPool) : `F ${randInt(rng, 1, 4)}.${pick(rng, ['x', 'X'])}`;
          if (!usedFeederIds.has(cand)) {
            usedFeederIds.add(cand);
            return cand;
          }
        }
        const fallback = `F_${usedFeederIds.size}`;
        usedFeederIds.add(fallback);
        return fallback;
      };

      for (let k = 0; k < nSub; k++) {
        const subId = nextId('DB');
        boards.push({ id: subId, name: `Sub\r\nSolve ${k}`, upstreamId: mainId });
        feeders.push({
          id: nextFeederId(),
          boardId: mainId,
          feedsBoardId: subId,
          name: `Incomer\nClear ${k}`,
          loadKw: 0,
          demandFactor: 1,
          powerFactor: 1,
          lengthM: 20,
          cableCsaMm2: 50,
          cores: 4,
          breakerRatingA: 125,
          breakerIcuKa: 36
        });
        feeders.push({
          id: nextFeederId(),
          boardId: subId,
          name: `Load\u2028Solve ${k}`,
          loadKw: 10,
          demandFactor: 0.8,
          powerFactor: 0.9,
          lengthM: 15,
          cableCsaMm2: 10,
          cores: 4,
          breakerRatingA: 32,
          breakerIcuKa: 10
        });
      }

      const p: Project = {
        name: `Proj\r\nClear\nSolve\u2028Redirect ${i}`,
        voltageV: 400,
        frequencyHz: 50,
        ambientC: 30,
        vdLimitPct: 4,
        boards,
        feeders,
        updatedAt: ''
      };

      const { script } = exportDss(p);
      const parsed = parseDss(script);

      // Every element (Class.name) is case-insensitively unique.
      const seenElem = new Set<string>();
      for (const el of parsed.elements) {
        const key = `${el.cls.toLowerCase()}.${el.name.toLowerCase()}`;
        if (seenElem.has(key)) {
          expect.fail(`Case ${i}: duplicate DSS element ${el.cls}.${el.name}`);
        }
        seenElem.add(key);
      }

      // Every board has a distinct busbar name and nothing is lost.
      const lines = parsed.elements.filter((e) => e.cls === 'Line');
      const loads = parsed.elements.filter((e) => e.cls === 'Load');
      if (lines.length !== feeders.length || loads.length !== nSub) {
        expect.fail(
          `Case ${i}: lost elements lines=${lines.length}/${feeders.length} loads=${loads.length}/${nSub} (boards=${JSON.stringify(boards.map((b) => b.id))}, feeders=${JSON.stringify(feeders.map((f) => ({ id: f.id, b: f.boardId, to: f.feedsBoardId })))})`
        );
      }
      const boardBuses = new Set<string>();
      for (const l of lines) {
        const b1 = stripNodes(l.params.bus1).toLowerCase();
        const b2 = stripNodes(l.params.bus2).toLowerCase();
        if (b1.startsWith('bb_')) boardBuses.add(b1);
        if (b2.startsWith('bb_')) boardBuses.add(b2);
      }
      if (boardBuses.size !== boards.length) {
        expect.fail(`Case ${i}: unique board buses=${boardBuses.size} !== boards=${boards.length}`);
      }

      // No injected command lines from line breaks in user text.
      const clearCount = parsed.commands.filter((cmd) => cmd === 'Clear').length;
      const solveCount = parsed.commands.filter((cmd) => cmd === 'Solve').length;
      const redirectCount = parsed.commands.filter((cmd) => cmd.startsWith('Redirect')).length;
      if (clearCount !== 1 || solveCount !== 1 || redirectCount !== 0) {
        expect.fail(`Case ${i}: injected command line detected (Clear=${clearCount}, Solve=${solveCount}, Redirect=${redirectCount})`);
      }
      checked++;
    }
    expect(checked).toBeGreaterThanOrEqual(MIN_CHECKED);
  });

  it('18. script has no NaN, Infinity or undefined for valid projects, and bad input either avoids them or emits a warning', () => {
    const rng = makeRng(2018);
    const badTextRe = /\b(NaN|Infinity|undefined)\b/;
    let checked = 0;
    for (let i = 0; i < CASES; i++) {
      const p = genProject(rng, i, { includeSpecial: true, includeCaps: true });
      const { script } = exportDss(p);
      if (badTextRe.test(script)) {
        expect.fail(`Valid case ${i}: script contains NaN/Infinity/undefined`);
      }

      // Bad input: NaN length or zero voltage.
      const pBad: Project = {
        ...p,
        boards: p.boards.map((b) => ({ ...b })),
        feeders: p.feeders.map((f) => ({ ...f }))
      };
      const kind = i % 6;
      if (kind === 0) pBad.feeders[0].lengthM = NaN;
      else if (kind === 1) pBad.voltageV = 0;
      else if (kind === 2) Object.assign(pBad.feeders.find((f) => !f.feedsBoardId)!, { loadKw: Infinity });
      else if (kind === 3) Object.assign(pBad.feeders.find((f) => !f.feedsBoardId)!, { powerFactor: NaN });
      else if (kind === 4) pBad.boards[0].sourceKva = Infinity;
      else pBad.frequencyHz = NaN;

      const badRes = exportDss(pBad);
      if (badTextRe.test(badRes.script) || badRes.warnings.length === 0) {
        const match = badRes.script.match(badTextRe)?.[0] ?? '';
        expect.fail(`Bad case ${i} (kind=${kind}): text '${match}', ${badRes.warnings.length} warnings`);
      }
      checked++;
    }
    expect(checked).toBeGreaterThanOrEqual(MIN_CHECKED);
  });
});
