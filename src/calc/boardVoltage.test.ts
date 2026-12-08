import { describe, expect, it } from 'vitest';
import { sampleProject } from '../data/sampleProject';
import { startSamples } from '../model/startSamples';
import type { Feeder, Project } from '../types';
import { boardVoltageV } from './boardVoltage';
import { getCable } from './cableTable';
import { feederFamily } from './cableFamily';
import { C_MIN, disconnectionBasis, earthFaultAtA, earthLoopToBoard, evaluateEarthingAll } from './earthing';
import { cableImpedance, designCurrentA, evaluateFeeder, evaluateProject, faultCurrentKA, faultWithUnits, impedanceToBoard, rOperatingOhmPerKm, runsOf, voltageDropPct } from './electrical';
import { minFaultAtBoardKa } from './minFault';
import { boardSummary } from './summary';

const SQRT3 = Math.sqrt(3);
const round2 = (n: number) => Math.round(n * 100) / 100;

/** Every per-board and per-circuit result a full project gives, as plain data. */
function results(p: Project): unknown {
  return {
    feeders: evaluateProject(p),
    earthing: evaluateEarthingAll(p),
    boards: p.boards.map((b) => { const { board: _b, incomer: _i, ...rest } = boardSummary(p, b); return { ...rest, minKa: minFaultAtBoardKa(p, b.id) }; }),
    ib: p.feeders.map((f) => designCurrentA(f, p)),
    vd: p.feeders.map((f) => voltageDropPct(f, p))
  };
}
const same = (p: Project): void => expect(JSON.stringify(results(p))).toBe(JSON.stringify(results(JSON.parse(JSON.stringify(p)))));
const withBoardVoltages = (p: Project, v: number): Project => ({ ...p, boards: p.boards.map((b) => ({ ...b, voltageV: v })) });
const withoutBoardVoltages = (p: Project): Project => ({ ...p, boards: p.boards.map(({ voltageV: _v, ...b }) => b) });

const projects: [string, Project][] = [['demonstration project', sampleProject], ...startSamples().map((s): [string, Project] => [s.file, s.project])];

describe('a project with no board voltage', () => {
  it.each(projects)('%s: every result is as with the project voltage alone', (_n, p) => {
    expect(p.boards.some((b) => b.voltageV !== undefined)).toBe(false);
    const a = JSON.stringify(results(p));
    expect(JSON.stringify(results(withoutBoardVoltages(p)))).toBe(a);
    same(p);
  });
  it.each(projects)('%s: every board at the project voltage written out gives the same numbers', (_n, p) => {
    const nums = (q: Project) => {
      const r = results(q) as { feeders: Record<string, unknown>[]; boards: Record<string, unknown>[]; ib: number[]; vd: number[] };
      const { feeders, boards, ib, vd } = r;
      return { feeders: feeders.map(({ feeder: _f, ...x }) => x), boards: boards.map(({ voltageV: v, faultKA, currentA, voltagePct, minKa }) => ({ v, faultKA, currentA, voltagePct, minKa })), ib, vd };
    };
    expect(nums(withBoardVoltages(p, p.voltageV))).toEqual(nums(p));
  });
});

describe('boardVoltageV', () => {
  it('is the board\'s own, else the board above\'s, else the project\'s', () => {
    const p: Project = { ...sampleProject, boards: sampleProject.boards.map((b) => (b.id === 'SMDB-GF' ? { ...b, voltageV: 690 } : b)) };
    expect(boardVoltageV(p, 'SMDB-GF')).toBe(690);
    expect(boardVoltageV(p, 'DB-GF1')).toBe(690);
    expect(boardVoltageV(p, 'MDB-1')).toBe(415);
    expect(boardVoltageV(p, 'NOPE')).toBe(415);
  });
});

describe('a sub-board with its own voltage (project 415 V, board 690 V)', () => {
  const load = (id: string, boardId: string): Feeder => ({ id, boardId, name: id, loadKw: 30, demandFactor: 1, powerFactor: 0.85, lengthM: 50, cableCsaMm2: 35, cores: 4, breakerRatingA: 63, breakerIcuKa: 36 });
  const p: Project = {
    ...sampleProject,
    boards: [...sampleProject.boards, { id: 'SUB-690', name: 'SUB-690', kind: 'SMDB', upstreamId: 'MDB-1', voltageV: 690 }],
    feeders: [...sampleProject.feeders,
      { id: 'INC-690', boardId: 'MDB-1', name: 'To SUB-690', feedsBoardId: 'SUB-690', loadKw: 0, demandFactor: 1, powerFactor: 0.85, lengthM: 20, cableCsaMm2: 95, cores: 4, breakerRatingA: 200, breakerIcuKa: 36 },
      load('L-690', 'SUB-690'), load('L-415', 'MDB-1')]
  };
  const f690 = p.feeders.find((f) => f.id === 'L-690')!, f415 = p.feeders.find((f) => f.id === 'L-415')!;

  it('the circuit on the 690 V board takes its current at 690 V', () => {
    // Ib = 30 000 ÷ (√3 · 690 · 0.85) = 29.53 A
    expect(round2(designCurrentA(f690, p))).toBe(29.53);
    expect(round2(evaluateFeeder(p, f690).ib)).toBe(29.53);
  });
  it('the circuit on the 415 V main board is unchanged', () => {
    // Ib = 30 000 ÷ (√3 · 415 · 0.85) = 49.10 A
    expect(round2(designCurrentA(f415, p))).toBe(49.1);
    const base = { ...p, boards: p.boards.filter((b) => b.id !== 'SUB-690'), feeders: p.feeders.filter((f) => f.boardId !== 'SUB-690' && f.id !== 'INC-690') };
    expect(evaluateFeeder(p, f415).vdPct).toBeCloseTo(evaluateFeeder(base, base.feeders.find((f) => f.id === 'L-415')!).vdPct, 12);
  });
  it('the voltage drop is worked against 690 V', () => {
    const ib = 30000 / (SQRT3 * 690 * 0.85), family = feederFamily(p, f690);
    const z = rOperatingOhmPerKm(f690.cableCsaMm2, p.vdTempC, family) * 0.85 + getCable(f690.cableCsaMm2, family).xOhmPerKm * Math.sqrt(1 - 0.85 * 0.85);
    expect(voltageDropPct(f690, p)).toBeCloseTo(((SQRT3 * ib * z * (f690.lengthM / 1000)) / 690) * 100, 9);
  });
  it('the fault level at the board is c · 690 V over the impedance referred to 690 V', () => {
    const k2 = (690 / 415) ** 2, up = impedanceToBoard(p, 'MDB-1'), inc = p.feeders.find((f) => f.id === 'INC-690')!, c = cableImpedance(inc.cableCsaMm2, inc.lengthM, runsOf(inc), feederFamily(p, inc));
    const z = { r: up.r * k2 + c.r, x: up.x * k2 + c.x };
    // plus the demonstration project's PV circuit on MDB-1 (a current source: 15.93 → 15.95 kA at SUB-690)
    expect(evaluateFeeder(p, f690).breakerFaultKA).toBeCloseTo(faultWithUnits(p, 'SUB-690', z, 690).ikKa, 9);
    expect(boardSummary(p, p.boards.find((b) => b.id === 'SUB-690')!).faultKA).toBeCloseTo(faultWithUnits(p, 'SUB-690', z, 690).ikKa, 9);
    expect(faultWithUnits(p, 'SUB-690', z, 690).ikKa).toBeGreaterThan(faultCurrentKA(z, 690));
  });
  it('the earth fault current and the disconnection check use the board\'s U0', () => {
    const z = earthLoopToBoard(p, 'SUB-690');
    expect(earthFaultAtA(p, 'SUB-690')).toBeCloseTo((C_MIN * 690) / SQRT3 / Math.hypot(z.r, z.x), 9);
    expect(disconnectionBasis(f690, p).basis).toContain('U0 398 V');
    expect(disconnectionBasis(f690, p).supported).toBe(false);
    expect(disconnectionBasis(f415, p).basis).toContain('U0 240 V');
  });
});
