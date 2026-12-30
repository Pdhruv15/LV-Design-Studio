import { describe, expect, it } from 'vitest';
import { sampleProject } from '../data/sampleProject';
import { addPfcBanks, capacitorFeeder, capVoltage, harmonicShare, PFC_DEFAULTS, planPfc, subtree } from './pfc';
import { sizePfc } from './sizing';
import { buildSection, scopeOf } from '../docs/studyReport';
import type { Board, Feeder, Project } from '../types';

const central = planPfc(sampleProject, PFC_DEFAULTS);
const mdb = central.rows.find((r) => r.boardId === 'MDB-1')!;

describe('power factor correction plan', () => {
  it('central: only the main board, same bank as before', () => {
    expect(central.rows.map((r) => r.key)).toEqual(['board:MDB-1']);
    expect(mdb.bankKvar).toBe(sizePfc(sampleProject, 'MDB-1').bankKvar);
    expect(mdb.steps * mdb.stepKvar).toBe(mdb.bankKvar);
    expect(mdb.pfAfter).toBeGreaterThanOrEqual(central.pfTarget);
    expect(central.notCorrected).toContain('SMDB-GF');
    // Only the chosen main boards.
    expect(planPfc(sampleProject, { ...PFC_DEFAULTS, boards: ['SMDB-GF'] }).rows.map((r) => r.boardId)).toEqual(['MDB-1']); // not a main board: ignored in central
  });

  it('group: a sub-board bank is taken off the main board’s — nothing corrected twice', () => {
    const g = planPfc(sampleProject, { ...PFC_DEFAULTS, strategy: 'group', boards: ['SMDB-GF'] });
    const sub = g.rows.find((r) => r.boardId === 'SMDB-GF')!;
    const main = g.rows.find((r) => r.boardId === 'MDB-1')!;
    expect(sub.bankKvar).toBeGreaterThan(0);
    expect(main.downstreamKvar).toBe(sub.bankKvar);
    expect(main.remainder).toBe(true);
    expect(main.bankKvar + sub.bankKvar).toBeLessThanOrEqual(mdb.bankKvar + g.plan.stepKvar);
    expect(g.mains[0].pfAfter).toBeGreaterThanOrEqual(g.pfTarget);
    // Without the remainder bank only the chosen board.
    expect(planPfc(sampleProject, { ...PFC_DEFAULTS, strategy: 'group', boards: ['SMDB-GF'], remainder: false }).rows.map((r) => r.boardId)).toEqual(['SMDB-GF']);
  });

  it('individual: fixed capacitors at the larger motors, never over-correcting; VFDs skipped', () => {
    const r = planPfc(sampleProject, { ...PFC_DEFAULTS, strategy: 'individual', minKw: 5 });
    const loads = r.rows.filter((x) => x.kind === 'load');
    expect(loads.length).toBeGreaterThan(0);
    for (const l of loads) expect(l.bankKvar).toBeLessThanOrEqual(l.requiredKvar + 1e-9);
    const vfd: Project = { ...sampleProject, feeders: sampleProject.feeders.map((f) => (f.id === loads[0].feederId ? { ...f, starter: 'VFD' as const } : f)) };
    const v = planPfc(vfd, { ...PFC_DEFAULTS, strategy: 'individual', minKw: 5 }).rows.find((x) => x.feederId === loads[0].feederId)!;
    expect(v.bankKvar).toBe(0);
    expect(v.notes.join(' ')).toMatch(/VFD/);
  });

  it('detuning from non-linear load, capacitor voltage, light-load warning', () => {
    expect([capVoltage(415, 0), capVoltage(415, 7), capVoltage(415, 14)]).toEqual([440, 480, 525]);
    const it: Project = { ...sampleProject, feeders: sampleProject.feeders.map((f) => (f.boardId === 'SMDB-GF' && !f.feedsBoardId ? { ...f, loadType: 'it' as const } : f)) };
    const d = planPfc(it, { ...PFC_DEFAULTS, strategy: 'group', boards: ['SMDB-GF'] }).rows.find((r) => r.boardId === 'SMDB-GF')!;
    expect(d.detunedPct).toBe(7);
    expect(d.capVoltageV).toBe(480);
    const big = planPfc(sampleProject, { ...PFC_DEFAULTS, stepKvar: 50, lightLoadPct: 20 }).rows[0];
    expect(big.notes.join(' ')).toMatch(/leading/);
  });

  it('add to SLD: banks become capacitor ways, and nothing more is needed', () => {
    const g = planPfc(sampleProject, { ...PFC_DEFAULTS, strategy: 'group', boards: ['SMDB-GF'] });
    const { project, added } = addPfcBanks(sampleProject, g);
    expect(added).toHaveLength(2);
    const caps = project.feeders.filter((f) => f.loadType === 'capacitor');
    expect(caps.map((f) => f.boardId).sort()).toEqual(['MDB-1', 'SMDB-GF']);
    expect(caps.every((f) => (f.breakerRatingA ?? 0) >= ((f.kvar! * 1000) / (Math.sqrt(3) * 415)) * 1.43)).toBe(true);
    const again = planPfc(project, g.plan);
    expect(again.totalKvar).toBe(0);
    expect(again.rows.find((r) => r.boardId === 'MDB-1')!.existingKvar).toBe(g.totalKvar);
    // A board that already has a bank gets it enlarged, not a second one.
    const low = { ...project, studySettings: { ...project.studySettings, pfTarget: 0.99 } };
    const more = addPfcBanks(low, planPfc(low, g.plan)).project;
    expect(more.feeders.filter((f) => f.loadType === 'capacitor').length).toBe(2);
  });

  it('study report section, filtered to the scope', () => {
    const p: Project = { ...sampleProject, pfc: { strategy: 'group', boards: ['SMDB-GF'] } };
    const data = { project: p, results: [], earthing: [], selectivity: [] };
    const all = buildSection('pfc', data, scopeOf(p, { boards: [], downstream: true }));
    expect(all.tables[0].rows.length).toBe(2);
    const one = buildSection('pfc', data, scopeOf(p, { boards: ['SMDB-GF'], downstream: true }));
    expect(one.tables[0].rows.length).toBe(1);
    expect(subtree(p, 'MDB-1').size).toBe(p.boards.length);
  });
});

const mkFeeder = (id: string, boardId: string, kw: number, pf: number, extra: Partial<Feeder> = {}): Feeder => ({
  id, boardId, name: id, loadKw: kw, demandFactor: 1, powerFactor: pf,
  lengthM: 10, cableCsaMm2: 16, cores: 4, breakerRatingA: 63, breakerIcuKa: 25, ...extra
});

const mkProject = (boards: Board[], feeders: Feeder[], pfTarget = 0.95, voltageV = 400): Project => ({
  ...sampleProject,
  voltageV,
  pfc: undefined,
  studySettings: { ...sampleProject.studySettings, pfTarget },
  boards,
  feeders,
  ties: undefined,
  trays: undefined
});

const singleBoard = (feeders: Feeder[], pfTarget = 0.95, voltageV = 400): Project =>
  mkProject([{ id: 'MDB-1', name: 'MDB-1', kind: 'MDB', sourceKva: 500, sourceImpedancePct: 5 }], feeders, pfTarget, voltageV);

describe('PFC design study edge cases and hand-calculated regression', () => {
  it('P = 0: zero-kW board needs no capacitor bank', () => {
    // Hand working: P = 0 -> Q = 0, PF_before = 1, Qc = 0, bank = 0, steps = 0, Ib = 0, breaker = undefined.
    const r = planPfc(singleBoard([mkFeeder('L1', 'MDB-1', 0, 0.8)]), PFC_DEFAULTS);
    const row = r.rows[0];
    expect(row.demandKw).toBeCloseTo(0, 2);
    expect(row.demandKvar).toBeCloseTo(0, 2);
    expect(row.pfBefore).toBeCloseTo(1.0, 2);
    expect(row.requiredKvar).toBeCloseTo(0, 2);
    expect(row.bankKvar).toBeCloseTo(0, 2);
    expect(row.steps).toBe(0);
    expect(row.pfAfter).toBeCloseTo(1.0, 2);
    expect(row.bankCurrentA).toBeCloseTo(0, 2);
    expect(row.breakerA).toBeUndefined();
    expect(r.totalKvar).toBe(0);
  });

  it('PF already at/above target and pf1 = 1 need 0 kvar', () => {
    // Hand working (100 kW, target 0.95 -> Q2t = 32.87 kvar):
    // PF 0.95 -> Q = 32.87; PF 0.98 -> Q = 20.31; PF 1.00 -> Q = 0, S = 100.00 kVA -> all Qc = 0, bank = 0.
    for (const [pf, qExp] of [[0.95, 32.87], [0.98, 20.31], [1.0, 0]] as const) {
      const row = planPfc(singleBoard([mkFeeder('L1', 'MDB-1', 100, pf)]), PFC_DEFAULTS).rows[0];
      expect(row.demandKvar).toBeCloseTo(qExp, 2);
      expect(row.requiredKvar).toBeCloseTo(0, 2);
      expect(row.bankKvar).toBeCloseTo(0, 2);
      expect(row.steps).toBe(0);
      expect(row.pfAfter).toBeCloseTo(pf, 2);
      expect(row.breakerA).toBeUndefined();
      if (pf === 1.0) {
        expect(row.kvaBefore).toBeCloseTo(100.0, 2);
        expect(row.kvaAfter).toBeCloseTo(100.0, 2);
      }
    }
  });

  it('target = 1: exact correction to unity with IEC 60831 breaker >= 1.43 x In', () => {
    // Hand working: 100 kW @ 0.80 -> Q = 75.00, Q2t = 0, Qc = 75.00 -> bank = 75 (3 x 25), PF_after = 1.00, S_after = 100.00.
    // Ib = 75000 / (sqrt(3) * 400) = 108.25 A; 1.43 * Ib = 154.80 A -> breaker = 160 A.
    const row = planPfc(singleBoard([mkFeeder('L1', 'MDB-1', 100, 0.8)], 1.0), PFC_DEFAULTS).rows[0];
    expect(row.requiredKvar).toBeCloseTo(75.0, 2);
    expect(row.bankKvar).toBe(75);
    expect(row.steps).toBe(3);
    expect(row.pfAfter).toBeCloseTo(1.0, 2);
    expect(row.kvaAfter).toBeCloseTo(100.0, 2);
    expect(row.bankCurrentA).toBeCloseTo(108.25, 2);
    expect(row.breakerA).toBe(160);
  });

  it('very low PF (0.5 -> 0.95) computes kvar, released kVA, current, and 315 A breaker', () => {
    // Hand working: 100 kW @ 0.50 -> Q = 173.21, S1 = 200.00, Q2t = 32.87 -> Qc = 140.34 -> bank = 150 (6 x 25).
    // Q_after = 23.21, S2 = 102.66, PF2 = 0.97, released = 97.34 kVA; Ib = 216.51 A, 1.43 * Ib = 309.60 A -> 315 A.
    const res = planPfc(singleBoard([mkFeeder('L1', 'MDB-1', 100, 0.5)]), PFC_DEFAULTS);
    const row = res.rows[0];
    expect(row.demandKvar).toBeCloseTo(173.21, 2);
    expect(row.requiredKvar).toBeCloseTo(140.34, 2);
    expect(row.bankKvar).toBe(150);
    expect(row.steps).toBe(6);
    expect(row.pfAfter).toBeCloseTo(0.97, 2);
    expect(row.kvaBefore).toBeCloseTo(200.0, 2);
    expect(row.kvaAfter).toBeCloseTo(102.66, 2);
    expect(res.mains[0].releasedKva).toBeCloseTo(97.34, 2);
    expect(row.bankCurrentA).toBeCloseTo(216.51, 2);
    expect(row.breakerA).toBe(315);
  });

  it('steps that do not divide required kvar and invalid stepKvar fallback', () => {
    // Hand working: 100 kW @ 0.80 -> Qc = 42.13 kvar.
    // step 15 -> ceil(42.13/15)*15 = 45 (3 x 15), Q2 = 30.00, PF2 = 0.96, Ib = 64.95 A, 1.43*Ib = 92.88 -> 100 A.
    // step 12.5 -> 50 (4 x 12.5), Ib = 72.17 A -> 125 A; step <= 0 / NaN: pins the existing guard (fallback to 25).
    const proj = singleBoard([mkFeeder('L1', 'MDB-1', 100, 0.8)]);
    const r15 = planPfc(proj, { ...PFC_DEFAULTS, stepKvar: 15 }).rows[0];
    expect(r15.bankKvar).toBe(45);
    expect(r15.steps).toBe(3);
    expect(r15.pfAfter).toBeCloseTo(0.96, 2);
    expect(r15.bankCurrentA).toBeCloseTo(64.95, 2);
    expect(r15.breakerA).toBe(100);

    const r12 = planPfc(proj, { ...PFC_DEFAULTS, stepKvar: 12.5 }).rows[0];
    expect(r12.bankKvar).toBe(50);
    expect(r12.steps).toBe(4);
    expect(r12.bankCurrentA).toBeCloseTo(72.17, 2);
    expect(r12.breakerA).toBe(125);

    for (const badStep of [-10, 0, Number.NaN]) {
      const rb = planPfc(proj, { ...PFC_DEFAULTS, stepKvar: badStep }).rows[0];
      expect(rb.stepKvar).toBe(25);
      expect(rb.bankKvar).toBe(50);
    }
  });

  it('detuning 7% and 14%, capVoltage across voltages, and harmonicShare lighting half-weight', () => {
    // Hand working: capVoltage = next std >= 1.05 * U / (1 - p), or ceil to 10 V above 880 V.
    // 400 V: [420.00->440, 451.61->460, 488.37->525]; 690 V: [724.50->800, 779.03->800, 842.44->880]; 800 V @ 14%: 976.74 -> 980.
    // harmonicShare: 100 kW lighting (counted at 50 kW) + 100 kW general = 50/200 = 0.25 -> triggers 7% auto detuning.
    expect([capVoltage(400, 0), capVoltage(400, 7), capVoltage(400, 14)]).toEqual([440, 460, 525]);
    expect([capVoltage(690, 0), capVoltage(690, 7), capVoltage(690, 14)]).toEqual([800, 800, 880]);
    expect(capVoltage(800, 14)).toBe(980);

    const proj = singleBoard([
      mkFeeder('LTG', 'MDB-1', 100, 0.8, { loadType: 'lighting' }),
      mkFeeder('GEN', 'MDB-1', 100, 0.8, { loadType: 'general' })
    ]);
    expect(harmonicShare(proj, new Set(['MDB-1']))).toBeCloseTo(0.25, 2);
    const autoRow = planPfc(proj, { ...PFC_DEFAULTS, detuning: 'auto' }).rows[0];
    expect(autoRow.detunedPct).toBe(7);
    expect(autoRow.capVoltageV).toBe(460);

    const d7 = planPfc(proj, { ...PFC_DEFAULTS, detuning: 7 }).rows[0];
    expect(d7.detunedPct).toBe(7);
    expect(d7.capVoltageV).toBe(460);

    const d14 = planPfc(proj, { ...PFC_DEFAULTS, detuning: 14 }).rows[0];
    expect(d14.detunedPct).toBe(14);
    expect(d14.capVoltageV).toBe(525);
  });

  it('central vs group vs individual strategies on a 2-board synthetic project', () => {
    // Hand working (400 V, target 0.95, step 25): MDB G1 100 kW@0.8 + MCC (M1 50 kW@0.8 SD + M2 30 kW@0.8 VFD) = 180 kW, Q = 135.00.
    // Central: Qc = 75.84 -> 100 kvar, PF2 = 0.98, rel = 41.63, Ib = 144.34 -> 250 A; NL = 30/180 = 16.67% -> 0% detuned + warn.
    // Group (MCC + rem): MCC Qc = 33.71 -> 50 kvar (37.5% NL -> 7%, 460 V, 125 A); MDB rem Qc = 25.84 -> 50 kvar (125 A), total = 100.
    // Individual (minKw 11 + rem): M1 Qc = 21.07 floored to 20.00 (2.5 unit, PF2 = 0.94, 50 A); M2 VFD = 0; MDB rem Qc = 55.84 -> 75 (160 A), total = 95.
    const proj = mkProject(
      [
        { id: 'MDB-1', name: 'MDB-1', kind: 'MDB', sourceKva: 500, sourceImpedancePct: 5 },
        { id: 'MCC-1', name: 'MCC-1', kind: 'MCC', upstreamId: 'MDB-1' }
      ],
      [
        mkFeeder('INC-MCC', 'MDB-1', 0, 1, { feedsBoardId: 'MCC-1' }),
        mkFeeder('G1', 'MDB-1', 100, 0.8, { loadType: 'general' }),
        mkFeeder('M1', 'MCC-1', 50, 0.8, { loadType: 'motor', starter: 'SD' }),
        mkFeeder('M2', 'MCC-1', 30, 0.8, { loadType: 'motor', starter: 'VFD' })
      ]
    );

    const c = planPfc(proj, { ...PFC_DEFAULTS, strategy: 'central', detuning: 'auto', stepKvar: 25 });
    expect(c.rows).toHaveLength(1);
    expect(c.rows[0].requiredKvar).toBeCloseTo(75.84, 2);
    expect(c.rows[0].bankKvar).toBe(100);
    expect(c.rows[0].pfAfter).toBeCloseTo(0.98, 2);
    expect(c.rows[0].bankCurrentA).toBeCloseTo(144.34, 2);
    expect(c.rows[0].breakerA).toBe(250);
    expect(c.rows[0].detunedPct).toBe(0);
    expect(c.rows[0].warn).toBe(true);
    expect(c.mains[0].releasedKva).toBeCloseTo(41.63, 2);
    expect(c.totalKvar).toBe(100);

    const g = planPfc(proj, { ...PFC_DEFAULTS, strategy: 'group', boards: ['MCC-1'], remainder: true, detuning: 'auto', stepKvar: 25 });
    const gMcc = g.rows.find((r) => r.boardId === 'MCC-1')!;
    const gMdb = g.rows.find((r) => r.boardId === 'MDB-1')!;
    expect(gMcc.requiredKvar).toBeCloseTo(33.71, 2);
    expect(gMcc.bankKvar).toBe(50);
    expect(gMcc.detunedPct).toBe(7);
    expect(gMcc.capVoltageV).toBe(460);
    expect(gMcc.breakerA).toBe(125);
    expect(gMdb.downstreamKvar).toBe(50);
    expect(gMdb.remainder).toBe(true);
    expect(gMdb.requiredKvar).toBeCloseTo(25.84, 2);
    expect(gMdb.bankKvar).toBe(50);
    expect(gMdb.pfAfter).toBeCloseTo(0.98, 2);
    expect(gMdb.breakerA).toBe(125);
    expect(g.totalKvar).toBe(100);

    const ind = planPfc(proj, { ...PFC_DEFAULTS, strategy: 'individual', minKw: 11, remainder: true, detuning: 'auto', stepKvar: 25 });
    const m1 = ind.rows.find((r) => r.feederId === 'M1')!;
    const m2 = ind.rows.find((r) => r.feederId === 'M2')!;
    const iMdb = ind.rows.find((r) => r.boardId === 'MDB-1')!;
    expect(m1.requiredKvar).toBeCloseTo(21.07, 2);
    expect(m1.bankKvar).toBe(20);
    expect(m1.pfAfter).toBeCloseTo(0.94, 2);
    expect(m1.bankCurrentA).toBeCloseTo(28.87, 2);
    expect(m1.breakerA).toBe(50);
    expect(m1.notes.join(' ')).toMatch(/Star-delta/);
    expect(m1.notes.join(' ')).toMatch(/self-excitation/);
    expect(m2.bankKvar).toBe(0);
    expect(m2.breakerA).toBeUndefined();
    expect(iMdb.downstreamKvar).toBe(20);
    expect(iMdb.requiredKvar).toBeCloseTo(55.84, 2);
    expect(iMdb.bankKvar).toBe(75);
    expect(iMdb.pfAfter).toBeCloseTo(0.98, 2);
    expect(iMdb.breakerA).toBe(160);
    expect(ind.totalKvar).toBe(95);

    const indNoRem = planPfc(proj, { ...PFC_DEFAULTS, strategy: 'individual', minKw: 11, remainder: false, stepKvar: 25 });
    expect(indNoRem.totalKvar).toBe(20);
    expect(indNoRem.notCorrected).toContain('MDB-1');
  });

  it('1-phase final loads vs 3-phase final loads on a 3-phase board give identical bank sizing', () => {
    // Hand working: 3 x 20 kW @ 0.80 (1-phase R/Y/B, cores: 2) = 60 kW, Q = 45.00 kvar, same as 1 x 60 kW @ 0.80 (3-phase).
    // Qc = 45.00 - 60 * tan(acos(0.95)) = 25.28 -> 3-phase bank = 50 kvar, Ib = 72.17 A, breaker = 125 A.
    const onePh = singleBoard([
      mkFeeder('LR', 'MDB-1', 20, 0.8, { cores: 2, phase: 'R' }),
      mkFeeder('LY', 'MDB-1', 20, 0.8, { cores: 2, phase: 'Y' }),
      mkFeeder('LB', 'MDB-1', 20, 0.8, { cores: 2, phase: 'B' })
    ]);
    const threePh = singleBoard([mkFeeder('L3', 'MDB-1', 60, 0.8, { cores: 4 })]);
    const r1 = planPfc(onePh, PFC_DEFAULTS).rows[0];
    const r3 = planPfc(threePh, PFC_DEFAULTS).rows[0];
    expect(r1.demandKw).toBeCloseTo(60.0, 2);
    expect(r1.demandKvar).toBeCloseTo(45.0, 2);
    expect(r1.requiredKvar).toBeCloseTo(25.28, 2);
    expect(r1.bankKvar).toBe(50);
    expect(r1.bankCurrentA).toBeCloseTo(72.17, 2);
    expect(r1.breakerA).toBe(125);
    expect(r1.requiredKvar).toBeCloseTo(r3.requiredKvar, 2);
    expect(r1.bankKvar).toBe(r3.bankKvar);
    expect(r1.breakerA).toBe(r3.breakerA);
  });

  it('addPfcBanks partial keys inserts only the chosen individual bank and reduces MDB remainder', () => {
    // Hand working: adding only M1-CAP (20 kvar, fixed) on MCC-1 takes off 20 kvar (Q_MCC: 60 -> 40, Q_MDB: 135 -> 115).
    // Re-planning central at MDB-1: Qc = 115.00 - 59.16 = 55.84 -> bank = 75 kvar, existingKvar = 20.
    const proj = mkProject(
      [
        { id: 'MDB-1', name: 'MDB-1', kind: 'MDB', sourceKva: 500, sourceImpedancePct: 5 },
        { id: 'MCC-1', name: 'MCC-1', kind: 'MCC', upstreamId: 'MDB-1' }
      ],
      [
        mkFeeder('INC-MCC', 'MDB-1', 0, 1, { feedsBoardId: 'MCC-1' }),
        mkFeeder('G1', 'MDB-1', 100, 0.8, { loadType: 'general' }),
        mkFeeder('M1', 'MCC-1', 50, 0.8, { loadType: 'motor', starter: 'SD' }),
        mkFeeder('M2', 'MCC-1', 30, 0.8, { loadType: 'motor', starter: 'VFD' })
      ]
    );
    const ind = planPfc(proj, { ...PFC_DEFAULTS, strategy: 'individual', minKw: 11, remainder: true, stepKvar: 25 });
    const { project: updated, added } = addPfcBanks(proj, ind, ['load:M1']);
    expect(added).toEqual(['M1-CAP 20 kvar']);
    const idxM1 = updated.feeders.findIndex((f) => f.id === 'M1');
    const cap = updated.feeders[idxM1 + 1];
    expect(cap.id).toBe('M1-CAP');
    expect(cap.boardId).toBe('MCC-1');
    expect(cap.kvar).toBe(20);
    expect(cap.capSteps).toBeUndefined(); // fixed: switched with its motor, not by the board's relay
    expect(cap.breakerRatingA).toBe(50);

    // Planning the motors again gives M1 nothing more.
    const again = planPfc(updated, { ...PFC_DEFAULTS, strategy: 'individual', minKw: 11, remainder: false, stepKvar: 25 }).rows.find((r) => r.key === 'load:M1')!;
    expect(again.existingKvar).toBe(20);
    expect(again.bankKvar).toBe(0);

    const replan = planPfc(updated, { ...PFC_DEFAULTS, strategy: 'central', stepKvar: 25 }).rows[0];
    expect(replan.existingKvar).toBe(20);
    expect(replan.demandKvar).toBeCloseTo(115.0, 2);
    expect(replan.requiredKvar).toBeCloseTo(55.84, 2);
    expect(replan.bankKvar).toBe(75);
  });

  it('capacitorFeeder sets IEC 60831 breaker >= 1.43 x In and detunedPct metadata', () => {
    // Hand working: 150 kvar @ 400 V -> Ib = 150000 / (sqrt(3) * 400) = 216.51 A; 1.43 * Ib = 309.60 A -> 315 A.
    const proj = singleBoard([mkFeeder('L1', 'MDB-1', 100, 0.5)]);
    const f = capacitorFeeder(proj, 'MDB-1', 'CAP-1', 'Detuned bank', 150, 6, 14);
    expect(f.kvar).toBe(150);
    expect(f.capSteps).toBe(6);
    expect(f.detunedPct).toBe(14);
    expect(f.cores).toBe(4);
    expect(f.loadType).toBe('capacitor');
    expect(f.breakerRatingA).toBe(315);
  });

  it('small board (10 kW @ 0.80, 25 kvar step): APFC switches 0 of 1 step without going leading and suggests a smaller step', () => {
    // Hand working: 10 kW @ 0.80 -> Q = 7.50 kvar, S1 = 12.50 kVA, I1 = 18.04 A.
    // Q2t = 10 * tan(acos(0.95)) = 3.29 -> need = 4.21 kvar -> bank = 25 (1 x 25), Ib = 36.08 A -> breaker = 63 A.
    // 1 step (25) > Q (7.50), so APFC switches 0 of 1 step (0 kvar): qAfter = 7.50, pfAfter = 0.80, kvaAfter = 12.50, released = 0.
    // suggestStep(7.50, 4.21, 25) = 7.5 because ceil(4.21 / 7.5) * 7.5 = 7.5 <= 7.50.
    const res = planPfc(singleBoard([mkFeeder('L1', 'MDB-1', 10, 0.8)]), PFC_DEFAULTS);
    const row = res.rows[0];
    const main = res.mains[0];
    expect(row.bankKvar).toBe(25);
    expect(row.steps).toBe(1);
    expect(row.switchedKvar).toBe(0);
    expect(row.pfAfter).toBeCloseTo(0.8, 2);
    expect(row.kvaAfter).toBeCloseTo(12.5, 2);
    expect(row.currentAfterA).toBeCloseTo(18.04, 2);
    expect(row.breakerA).toBe(63);
    expect(row.warn).toBe(true);
    expect(row.notes.join(' ')).toMatch(/switches 0 of 1 step /);
    expect(row.notes.join(' ')).toMatch(/A (\d|\.)+ kvar step would reach/);
    expect(main.plannedKvar).toBe(25);
    expect(main.switchedKvar).toBe(0);
    expect(main.pfAfter).toBeCloseTo(0.8, 2);
    expect(main.kvaAfter).toBeCloseTo(12.5, 2);
    expect(main.releasedKva).toBeCloseTo(0, 2);
    expect(res.totalKvar).toBe(25);
  });

  it('partial switching (40 kW @ 0.50, 25 kvar step): APFC switches 2 of 3 steps and suggests a 20 kvar step', () => {
    // Hand working: 40 kW @ 0.50 -> Q = 69.28 kvar, S1 = 80.00 kVA, I1 = 115.47 A.
    // Q2t = 40 * tan(acos(0.95)) = 13.15 -> need = 56.13 -> bank = 75 (3 x 25), Ib = 108.25 A -> breaker = 160 A.
    // k = 2 -> Q_after = 69.28 - 50 = 19.28 >= 0 (PF = 0.9008); k = 3 -> -5.72 < 0 (blocked) => switchedKvar = 50.
    // S2 = hypot(40, 19.28) = 44.40 kVA, I2 = 64.09 A, released = 80.00 - 44.40 = 35.60 kVA, loadingAfter = 44.40 / 500 = 8.88%.
    // suggestStep(69.28, 56.13, 25) = 20 because ceil(56.13 / 20) * 20 = 60 <= 69.28.
    const res = planPfc(singleBoard([mkFeeder('L1', 'MDB-1', 40, 0.5)]), PFC_DEFAULTS);
    const row = res.rows[0];
    const main = res.mains[0];
    expect(row.requiredKvar).toBeCloseTo(56.13, 2);
    expect(row.bankKvar).toBe(75);
    expect(row.steps).toBe(3);
    expect(row.switchedKvar).toBe(50);
    expect(row.pfAfter).toBeCloseTo(0.9, 2);
    expect(row.kvaAfter).toBeCloseTo(44.4, 2);
    expect(row.currentAfterA).toBeCloseTo(64.09, 2);
    expect(row.bankCurrentA).toBeCloseTo(108.25, 2);
    expect(row.breakerA).toBe(160);
    expect(row.warn).toBe(true);
    expect(row.notes.join(' ')).toMatch(/switches 2 of 3 steps \(50\.00 kvar\)/);
    expect(row.notes.join(' ')).toMatch(/PF 0\.901/);
    expect(row.notes.join(' ')).toMatch(/A 20 kvar step would reach/);
    expect(main.plannedKvar).toBe(75);
    expect(main.switchedKvar).toBe(50);
    expect(main.pfAfter).toBeCloseTo(0.9, 2);
    expect(main.kvaAfter).toBeCloseTo(44.4, 2);
    expect(main.releasedKva).toBeCloseTo(35.6, 2);
    expect(main.loadingAfterPct).toBeCloseTo(8.88, 2);
  });

  it('group: upper board downstreamKvar uses lower board switchedKvar when lower switches less than installed', () => {
    // Hand working (400 V, target 0.95, step 25):
    // SMDB-1: 40 kW @ 0.50 -> Q = 69.28, need = 56.13 -> bank = 75 (3 x 25), switches 2 of 3 steps = 50 kvar (PF 0.90).
    // MDB-1: G1 100 kW @ 0.80 (Q = 75.00) + SMDB-1 -> total P = 140 kW, Q = 144.28, S1 = 201.04 kVA.
    // downstream = SMDB-1 switchedKvar = 50 (not 75) -> q = 94.28; Q2t = 140 * tan(acos(0.95)) = 46.02 -> need = 48.27 -> bank = 50 (2 x 25).
    // MDB-1 switches all 50 kvar -> Q_after = 44.28, S2 = 146.84 kVA, PF2 = 0.953, released = 54.20 kVA.
    // Main: plannedKvar = 75 + 50 = 125, switchedKvar = 50 + 50 = 100, totalKvar = 125.
    const proj = mkProject(
      [
        { id: 'MDB-1', name: 'MDB-1', kind: 'MDB', sourceKva: 500, sourceImpedancePct: 5 },
        { id: 'SMDB-1', name: 'SMDB-1', kind: 'SMDB', upstreamId: 'MDB-1' }
      ],
      [
        mkFeeder('INC-SMDB', 'MDB-1', 0, 1, { feedsBoardId: 'SMDB-1' }),
        mkFeeder('G1', 'MDB-1', 100, 0.8, { loadType: 'general' }),
        mkFeeder('S1', 'SMDB-1', 40, 0.5, { loadType: 'general' })
      ]
    );
    const res = planPfc(proj, { ...PFC_DEFAULTS, strategy: 'group', boards: ['SMDB-1'], remainder: true, stepKvar: 25 });
    const sub = res.rows.find((r) => r.boardId === 'SMDB-1')!;
    const mdbRow = res.rows.find((r) => r.boardId === 'MDB-1')!;
    const main = res.mains[0];
    expect(sub.bankKvar).toBe(75);
    expect(sub.switchedKvar).toBe(50);
    expect(sub.pfAfter).toBeCloseTo(0.9, 2);
    expect(mdbRow.downstreamKvar).toBe(sub.switchedKvar);
    expect(mdbRow.remainder).toBe(true);
    expect(mdbRow.requiredKvar).toBeCloseTo(48.27, 2);
    expect(mdbRow.bankKvar).toBe(50);
    expect(mdbRow.switchedKvar).toBe(50);
    expect(mdbRow.pfAfter).toBeCloseTo(0.95, 2);
    expect(main.plannedKvar).toBe(125);
    expect(main.switchedKvar).toBe(100);
    expect(main.pfAfter).toBeCloseTo(0.95, 2);
    expect(main.kvaAfter).toBeCloseTo(146.84, 2);
    expect(main.releasedKva).toBeCloseTo(54.2, 2);
    expect(res.totalKvar).toBe(125);
  });
  it('planPfc: negative loadKw (-100 kW) or NaN loadKw/powerFactor gives finite clamped demand and 0 bank', () => {
    // Hand working: negative or NaN demandKw -> p = 0, q = 0 -> pfBefore = 1, requiredKvar = 0, bankKvar = 0, totalKvar = 0.
    // 100 kW with NaN powerFactor -> boardTotals has demandKvar = NaN -> p = 100, q = 0 -> pfBefore = 1, kvaBefore = 100, bankKvar = 0.
    // Individual motor with negative loadKw -> p = 0, q = 0 -> pfBefore = 1, bankKvar = 0.
    for (const badKw of [-100, Number.NaN]) {
      const res = planPfc(singleBoard([mkFeeder('L1', 'MDB-1', badKw, 0.8)]), PFC_DEFAULTS);
      const row = res.rows[0];
      expect(row.demandKw).toBeCloseTo(0, 2);
      expect(row.demandKvar).toBeCloseTo(0, 2);
      expect(row.pfBefore).toBeCloseTo(1, 2);
      expect(row.requiredKvar).toBeCloseTo(0, 2);
      expect(row.bankKvar).toBe(0);
      expect(res.totalKvar).toBe(0);
      expect(res.mains[0].demandKw).toBeCloseTo(0, 2);
      expect(res.mains[0].pfBefore).toBeCloseTo(1, 2);
      expect(res.mains[0].kvaBefore).toBeCloseTo(0, 2);
    }

    const nanPf = planPfc(singleBoard([mkFeeder('L1', 'MDB-1', 100, Number.NaN)]), PFC_DEFAULTS);
    expect(nanPf.rows[0].demandKw).toBeCloseTo(100, 2);
    expect(nanPf.rows[0].demandKvar).toBeCloseTo(0, 2);
    expect(nanPf.rows[0].pfBefore).toBeCloseTo(1, 2);
    expect(nanPf.rows[0].requiredKvar).toBeCloseTo(0, 2);
    expect(nanPf.rows[0].bankKvar).toBe(0);
    expect(nanPf.totalKvar).toBe(0);
    expect(nanPf.mains[0].kvaBefore).toBeCloseTo(100, 2);

    const indNeg = planPfc(
      singleBoard([mkFeeder('M1', 'MDB-1', -50, 0.8, { loadType: 'motor' })]),
      { ...PFC_DEFAULTS, strategy: 'individual', minKw: -100, remainder: false }
    );
    expect(indNeg.rows[0].demandKw).toBeCloseTo(0, 2);
    expect(indNeg.rows[0].demandKvar).toBeCloseTo(0, 2);
    expect(indNeg.rows[0].pfBefore).toBeCloseTo(1, 2);
    expect(indNeg.rows[0].bankKvar).toBe(0);
  });

  it('capVoltage: negative or NaN detuning counts as 0, non-positive or NaN voltage counts as 400 V', () => {
    // Hand working: detuning <= 0 or NaN -> 0%: 1.05 * 400 = 420.00 -> 440 V (= capVoltage(400, 0)).
    // systemV <= 0 or NaN -> 400 V: 400 V @ 0% -> 440 V; 400 V @ 7% -> 420 / 0.93 = 451.61 -> 460 V.
    expect(capVoltage(400, -7)).toBe(capVoltage(400, 0));
    expect(capVoltage(400, Number.NaN)).toBe(capVoltage(400, 0));
    expect(capVoltage(400, -7)).toBe(440);
    expect(capVoltage(Number.NaN, 0)).toBe(440);
    expect(capVoltage(-400, 7)).toBe(460);
  });

  it('planPfc: P = 0 or PF >= target gives +0 bankKvar (Object.is 0)', () => {
    // Hand working: need = 0 -> Math.max(0, Math.ceil(0 / 25 - 1e-9) * 25) = +0 (not -0).
    for (const [kw, pf] of [[0, 0.8], [100, 0.95], [100, 0.98]] as const) {
      const res = planPfc(singleBoard([mkFeeder('L1', 'MDB-1', kw, pf)]), PFC_DEFAULTS);
      expect(Object.is(res.rows[0].bankKvar, 0)).toBe(true);
      expect(Object.is(res.mains[0].plannedKvar, 0)).toBe(true);
      expect(Object.is(res.totalKvar, 0)).toBe(true);
    }
  });
});
