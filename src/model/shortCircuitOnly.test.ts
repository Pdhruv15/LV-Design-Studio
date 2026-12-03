import { describe, expect, it } from 'vitest';
import { newProject, type Feeder, type Project } from '../types';
import { isShortCircuitOnly } from './purpose';
import { applyStartLevel, SHORT_CIRCUIT_SCOPE, startIsShortCircuit, startLevelText } from './startLevel';
import { newBrief } from './brief';
import { migrateProject } from './projectMigrate';
import { addFaultPoint, faultPointResults } from '../calc/faultPoints';
import { impedanceToBoard } from '../calc/electrical';
import { puFaultAt } from '../calc/perUnit';
import { buildDashboard } from '../calc/dashboard';
import { projectReadiness } from '../calc/projectReadiness';
import { applyDrop, canDrop } from './sldEdit';
import { earthFaultAtA, earthFaultStandbyAloneA } from '../calc/earthing';

const cable = (over: Partial<Feeder> = {}): Feeder => ({ id: 'INC-SMDB', boardId: 'MDB-1', name: 'To SMDB-1', feedsBoardId: 'SMDB-1', loadKw: 0, demandFactor: 1, powerFactor: 0.9, lengthM: 50, cableCsaMm2: 240, cores: 4, breakerRatingA: 400, breakerIcuKa: 36, ...over });
/** The short circuit start with a source level, a generator in parallel, a sub-board on a cable and marks on every kind of place. */
function study(): Project {
  const p = applyStartLevel(newProject('SC'), { level: 'shortCircuit' });
  const withData: Project = {
    ...p,
    gridSources: [{ ...p.gridSources![0], faultMva: 500, xr: 10 }],
    rmus: [{ name: 'RMU-1' }],
    boards: [{ ...p.boards[0], rmu: 'RMU-1', standby: { kva: 800, parallel: true, xdPct: 15, xdTransientPct: 25 } }, { id: 'SMDB-1', name: 'Sub', upstreamId: 'MDB-1' }],
    feeders: [cable()]
  };
  let q = withData;
  for (const at of [{ rmuName: 'RMU-1' }, { txBoardId: 'MDB-1' }, { boardId: 'MDB-1' }, { boardId: 'SMDB-1' }, { feederId: 'INC-SMDB', distanceM: 20 }]) q = addFaultPoint(q, at);
  return q;
}

describe('the short circuit purpose', () => {
  it('is a flag a full project does not have', () => {
    expect(isShortCircuitOnly(newProject('X'))).toBe(false);
    expect(isShortCircuitOnly(undefined)).toBe(false);
    expect(isShortCircuitOnly({ purpose: 'shortCircuit' })).toBe(true);
  });
  it('the start makes one board fed by an 11 kV source with its fault level blank, and no circuits or loads', () => {
    const p = applyStartLevel(newProject('SC'), { level: 'shortCircuit' });
    expect(startIsShortCircuit({ level: 'shortCircuit' })).toBe(true);
    expect(startLevelText({ level: 'shortCircuit' })).toBe('Short circuit study');
    expect(p.purpose).toBe('shortCircuit');
    expect(p.boards).toHaveLength(1);
    expect(p.feeders).toEqual([]);
    expect(p.gridSources).toHaveLength(1);
    expect(p.gridSources![0]).toMatchObject({ kv: 11 });
    expect(p.gridSources![0].faultMva).toBeUndefined();
    expect(p.gridSources![0].faultKa).toBeUndefined();
    expect(p.boards[0].sourceKva).toBeGreaterThan(0);
  });
  it('sets the brief scope to SLD and Studies, without deliverables', () => {
    const base = { ...newProject('SC'), brief: newBrief('consultant') };
    const p = applyStartLevel(base, { level: 'shortCircuit' });
    expect(p.brief!.scope).toEqual(SHORT_CIRCUIT_SCOPE);
    expect(SHORT_CIRCUIT_SCOPE).toEqual(['sld', 'studies']);
    expect(p.brief!.deliverables).toEqual([]);
  });
  it('is kept by a save and load; a file without it stays a full project', () => {
    const p = applyStartLevel(newProject('SC'), { level: 'shortCircuit' });
    const back = migrateProject(JSON.parse(JSON.stringify(p)) as Project);
    expect(back.purpose).toBe('shortCircuit');
    const full = migrateProject(JSON.parse(JSON.stringify(newProject('F'))) as Project);
    expect(full.purpose).toBeUndefined();
    expect('purpose' in full).toBe(false);
  });
});

describe('the purpose changes what is shown, not the numbers', () => {
  it('gives the same Ik″ at every board and fault point in both purposes', () => {
    const sc = study();
    const { purpose: _p, ...rest } = sc;
    const full: Project = rest;
    expect(isShortCircuitOnly(sc)).toBe(true);
    expect(isShortCircuitOnly(full)).toBe(false);
    for (const b of sc.boards) {
      expect(puFaultAt(sc, b).ikKa).toBe(puFaultAt(full, b).ikKa);
      expect(impedanceToBoard(sc, b.id)).toEqual(impedanceToBoard(full, b.id));
    }
    const a = faultPointResults(sc), b = faultPointResults(full);
    expect(a).toHaveLength(5);
    expect(a.map((r) => [r.place, r.ikKa, r.ipKa, r.pu.z, r.earthKa])).toEqual(b.map((r) => [r.place, r.ikKa, r.ipKa, r.pu.z, r.earthKa]));
    expect(a.every((r) => !r.problem && r.ikKa > 0)).toBe(true);
  });
});

describe('the to-do list of a short circuit study', () => {
  it('shows a source without a fault level, an unfed board and a cable without a length, and no breaker or busbar line', () => {
    const p = applyStartLevel(newProject('SC'), { level: 'shortCircuit' });
    const open: Project = { ...p, boards: [...p.boards, { id: 'SMDB-1', name: 'Sub', upstreamId: 'MDB-1' }, { id: 'DB-9', name: 'Loose', upstreamId: 'SMDB-1' }], feeders: [cable({ lengthM: 0, breakerIcuKa: 1 })] };
    const texts = buildDashboard(open).todo.map((t) => t.text);
    expect(texts.some((t) => /no fault level/i.test(t))).toBe(true);
    expect(texts.some((t) => /DB-9 is not fed/.test(t))).toBe(true);
    expect(texts.some((t) => /INC-SMDB.*length/.test(t))).toBe(true);
    expect(texts.some((t) => /breaker|busbar|Icw|Icu|selective|earth fault|PF |power factor|voltage drop/i.test(t))).toBe(false);
  });
  it('is clear once the source level and the length are entered', () => {
    const p = study();
    expect(buildDashboard(p).todo).toEqual([]);
  });
  it('the same project as a full project keeps its full to-do list', () => {
    const p = study();
    const { purpose: _p, ...full } = p;
    expect(buildDashboard(full as Project).todo.length).toBeGreaterThan(0);
  });
  it('readiness leaves out the stages a short circuit study does not have', () => {
    const p = study();
    const d = buildDashboard(p);
    const stages = projectReadiness(p, d);
    expect(stages.filter((s) => s.applicable).map((s) => s.id)).toEqual(['calculate', 'resolve']);
    const { purpose: _p, ...full } = p;
    expect(projectReadiness(full as Project, buildDashboard(full as Project)).filter((s) => s.applicable).length).toBeGreaterThan(2);
  });
});

describe('the Fault point tool on an RMU and a transformer primary', () => {
  const p = study();
  const clean: Project = { ...p, faultPoints: undefined };
  it('marks an RMU by its name', () => {
    expect(canDrop(clean, { kind: 'faultPoint' }, { type: 'rmu', name: 'RMU-1' })).toBe(true);
    const r = applyDrop(clean, { kind: 'faultPoint' }, { type: 'rmu', name: 'RMU-1' });
    expect(r.project.faultPoints).toEqual([{ id: 'F1', rmuName: 'RMU-1' }]);
    expect(r.message).toMatch(/^Fault point F1 on RMU-1 busbar \(MV\)/);
  });
  it('marks the primary of a main board\'s transformer', () => {
    expect(canDrop(clean, { kind: 'faultPoint' }, { type: 'txPrimary', boardId: 'MDB-1' })).toBe(true);
    const r = applyDrop(clean, { kind: 'faultPoint' }, { type: 'txPrimary', boardId: 'MDB-1' });
    expect(r.project.faultPoints).toEqual([{ id: 'F1', txBoardId: 'MDB-1' }]);
    expect(r.message).toMatch(/primary \(MV\), MDB-1/);
  });
  it('refuses an unknown RMU, a board with no transformer, and every other item', () => {
    expect(canDrop(clean, { kind: 'faultPoint' }, { type: 'rmu', name: 'RMU-9' })).toBe(false);
    expect(canDrop(clean, { kind: 'faultPoint' }, { type: 'txPrimary', boardId: 'SMDB-1' })).toBe(false);
    expect(canDrop(clean, { kind: 'transformer' }, { type: 'rmu', name: 'RMU-1' })).toBe(false);
    expect(canDrop(clean, { kind: 'cable' }, { type: 'txPrimary', boardId: 'MDB-1' })).toBe(false);
  });
});

describe('the minimum fault with the standby set alone', () => {
  // 400 kVA set on the 415 V board, X′d 25 %: |Z| = 0.25 × 415² ÷ 400 000 = 0.11 ohm; Ik = 0.95 × (415 ÷ √3) ÷ 0.11 = 2.11 kA.
  const base = (xdT?: number): Project => ({
    name: 'T', voltageV: 415, frequencyHz: 50, ambientC: 40, vdLimitPct: 4, updatedAt: '',
    gridSources: [{ id: 'G1', name: 'Ring', kv: 11, faultMva: 500 }],
    boards: [{ id: 'MDB', name: 'M', sourceKva: 1000, sourceImpedancePct: 5, standby: { kva: 400, parallel: true, ...(xdT ? { xdTransientPct: xdT } : {}) } }],
    feeders: []
  });
  it('is on X′d: 25 % when not typed, the typed value otherwise', () => {
    expect(earthFaultStandbyAloneA(base(), 'MDB')! / 1000).toBeCloseTo(2.11, 2);
    // 20 %: |Z| = 0.09 ohm, 0.95 × 239.6 ÷ 0.0861 = 2.64 kA.
    expect(earthFaultStandbyAloneA(base(20), 'MDB')! / 1000).toBeCloseTo(2.64, 2);
  });
  it('is lower than the supply\'s minimum fault, so the fault point takes it', () => {
    const p = base();
    expect(earthFaultAtA(p, 'MDB')! / 1000).toBeGreaterThan(2.11);
    const r = faultPointResults(addFaultPoint(p, { boardId: 'MDB' }))[0];
    expect(r.earthKa).toBeCloseTo(2.11, 2);
  });
  it('is not there without a standby set, and the fault point keeps the supply value', () => {
    const { standby: _s, ...board } = base().boards[0];
    const p: Project = { ...base(), boards: [board] };
    expect(earthFaultStandbyAloneA(p, 'MDB')).toBeUndefined();
    expect(faultPointResults(addFaultPoint(p, { boardId: 'MDB' }))[0].earthKa).toBeCloseTo(earthFaultAtA(p, 'MDB')! / 1000, 9);
  });
  it('reaches a board below the set through its incomer cable', () => {
    const p: Project = { ...base(), boards: [...base().boards, { id: 'SMDB', name: 'S', upstreamId: 'MDB' }], feeders: [cable({ id: 'INC', boardId: 'MDB', feedsBoardId: 'SMDB' })] };
    expect(earthFaultStandbyAloneA(p, 'SMDB')!).toBeLessThan(earthFaultStandbyAloneA(p, 'MDB')!);
  });
  it('leaves the maximum fault on X″d: X′d does not change Ik″, X″d does', () => {
    const ik = (xdT: number, xd?: number) => { const p = base(xdT); p.boards[0].standby!.xdPct = xd; return puFaultAt(p, p.boards[0]).ikKa; };
    expect(ik(25)).toBe(ik(40));
    expect(ik(25, 10)).toBeGreaterThan(ik(25, 15));
  });
});
