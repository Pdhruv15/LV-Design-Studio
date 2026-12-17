import { describe, expect, it } from 'vitest';
import { sampleProject } from '../data/sampleProject';
import { evaluateFeeder } from '../calc/electrical';
import { layoutSystem } from '../diagram/layout';
import { newProject, type Project } from '../types';
import { BOARD_KINDS } from '../types';
import { runCalculations } from '../calc/runs';
import { supplyMode } from '../diagram/supplyPoint';
import { applyDrop, applyMove, armHint, boardTakes, canDrop, canMove, dropHint, stayOnBoard, type DropTarget, type PaletteItem } from './sldEdit';
import { applyReference, BUILT_IN_REFERENCES } from './designReference';

const bus = (boardId: string) => ({ type: 'bus' as const, boardId });
const canvas = { type: 'canvas' as const };

describe('drag and drop SLD', () => {
  it('dropping a DB on a busbar adds the board with its breaker and incomer cable, connected', () => {
    const r = applyDrop(sampleProject, { kind: 'board', board: 'DB' }, bus('SMDB-FF'));
    const db = r.project.boards.find((b) => b.id === 'DB-1')!;
    expect(db).toMatchObject({ kind: 'DB', upstreamId: 'SMDB-FF', ratedCurrentA: 63 });
    const inc = r.project.feeders.find((f) => f.feedsBoardId === 'DB-1')!;
    expect(inc).toMatchObject({ boardId: 'SMDB-FF', breakerRatingA: 63, cores: 4 });
    expect(evaluateFeeder(r.project, inc).ampacity).toBeGreaterThanOrEqual(63); // cable rated for its breaker
    expect(r.select).toEqual({ type: 'board', id: 'DB-1' });
    expect(r.message).toMatch(/load schedule/);
    expect(layoutSystem(r.project).boards.some((b) => b.board.id === 'DB-1')).toBe(true);
  });

  it('dropping a load on a busbar adds a feeder sized by the app', () => {
    const r = applyDrop(sampleProject, { kind: 'load', preset: 'chiller' }, bus('MDB-1'));
    const f = r.project.feeders.find((x) => x.id === r.select!.id)!;
    expect(f).toMatchObject({ boardId: 'MDB-1', name: 'Chiller 1', loadKw: 150, loadType: 'hvac' });
    expect(evaluateFeeder(r.project, f).status).not.toBe('bad');
    expect(f.breakerRatingA).toBeGreaterThanOrEqual(250);
  });

  it('numbers repeated drops', () => {
    const a = applyDrop(sampleProject, { kind: 'load', preset: 'motor' }, bus('MCC-1'));
    const b = applyDrop(a.project, { kind: 'load', preset: 'motor' }, bus('MCC-1'));
    expect([a.select!.id, b.select!.id]).toEqual(['MCC-1-MOTOR-1', 'MCC-1-MOTOR-2']);
    const s1 = applyDrop(sampleProject, { kind: 'board', board: 'SMDB' }, bus('MDB-1'));
    const s2 = applyDrop(s1.project, { kind: 'board', board: 'SMDB' }, bus('MDB-1'));
    expect(s2.select!.id).toBe('SMDB-2');
  });

  it('starts a new project from the empty canvas: meter cabinet → MDB → SMDB → DB', () => {
    let p: Project = { ...newProject('Blank'), boards: [], feeders: [] };
    p = applyDrop(p, { kind: 'board', board: 'MC' }, canvas).project;
    expect(p.boards[0]).toMatchObject({ id: 'MC-1', kind: 'MC', supply: { device: 'MCCB' } });
    expect(p.boards[0].supply?.fedFrom).toBeUndefined();
    p = applyDrop(p, { kind: 'board', board: 'MDB' }, bus('MC-1')).project;
    p = applyDrop(p, { kind: 'board', board: 'SMDB' }, bus('MDB-1')).project;
    p = applyDrop(p, { kind: 'board', board: 'DB' }, bus('SMDB-1')).project;
    expect(p.boards.map((b) => `${b.id}<${b.upstreamId ?? ''}`)).toEqual(['MC-1<', 'MDB-1<MC-1', 'SMDB-1<MDB-1', 'DB-1<SMDB-1']);
    expect(p.feeders.map((f) => f.id)).toEqual(['INC-MDB-1', 'INC-SMDB-1', 'INC-DB-1']);
  });

  it("a new supply is named after the project's authority", () => {
    const addc = applyReference({ ...newProject('Blank'), boards: [], feeders: [] }, BUILT_IN_REFERENCES.find((r) => r.id === 'builtin-addc')!);
    expect(applyDrop(addc, { kind: 'board', board: 'MC' }, canvas).project.boards[0].supply?.fedFrom).toBe('ADDC');
    expect(applyDrop(addc, { kind: 'board', board: 'MDB' }, canvas).project.boards[0].supply?.fedFrom).toBe('ADDC');
  });

  it('a transformer makes a new supply on the canvas, or powers a main board', () => {
    const r = applyDrop(sampleProject, { kind: 'transformer' }, canvas);
    expect(r.project.boards.find((b) => b.id === r.select!.id)).toMatchObject({ kind: 'MDB', sourceKva: 1000 });
    const p = { ...newProject('x') };
    const bare = { ...p, boards: [{ ...p.boards[0], sourceKva: undefined, sourceImpedancePct: undefined }] };
    const t = applyDrop(bare, { kind: 'transformer' }, bus('MDB-1'));
    expect(t.project.boards[0]).toMatchObject({ sourceKva: 1000, sourceImpedancePct: 5 }); // the typical value for 1000 kVA, as everywhere a transformer is added
    const again = applyDrop(sampleProject, { kind: 'transformer' }, bus('MDB-1'));
    expect(again.project).toBe(sampleProject);
    expect(again.message).toMatch(/already has a 1000 kVA transformer/);
  });

  it('protection devices change the feeder they are dropped on', () => {
    const iso = applyDrop(sampleProject, { kind: 'device', device: 'ISOL' }, { type: 'feeder', feederId: 'INC-DBGF1' });
    expect(iso.project.feeders.find((f) => f.id === 'INC-DBGF1')!.device).toBe('ISOL');
    const acb = applyDrop(sampleProject, { kind: 'device', device: 'ACB' }, { type: 'feeder', feederId: 'INC-GF' });
    expect(acb.project.feeders.find((f) => f.id === 'INC-GF')).toMatchObject({ breakerType: 'ACB', device: 'ACB' });
    const mcb = applyDrop(sampleProject, { kind: 'device', device: 'MCB' }, { type: 'feeder', feederId: 'INC-GF' });
    expect(mcb.project.feeders.find((f) => f.id === 'INC-GF')!.breakerType).toBe('MCCB');
    expect(mcb.message).toMatch(/MCBs go up to 63 A/);
  });

  it('refuses drops that make no sense, with a hint', () => {
    const cases: [PaletteItem, Parameters<typeof canDrop>[2]][] = [
      [{ kind: 'load', preset: 'ahu' }, canvas],
      [{ kind: 'board', board: 'MC' }, bus('MDB-1')],
      [{ kind: 'board', board: 'MDB' }, bus('SMDB-GF')],
      [{ kind: 'transformer' }, bus('SMDB-GF')],
      [{ kind: 'device', device: 'MCCB' }, bus('MDB-1')],
      [{ kind: 'cable' }, canvas]
    ];
    for (const [item, target] of cases) {
      expect(canDrop(sampleProject, item, target)).toBe(false);
      const r = applyDrop(sampleProject, item, target);
      expect(r.project).toBe(sampleProject);
      expect(r.message).toBe(dropHint(item));
    }
  });
});

describe('any board as a first board on the empty canvas', () => {
  const empty = (): Project => ({ ...newProject('Blank'), boards: [], feeders: [] });
  const MAIN = ['MDB', 'LV-MDB', 'LV-ACB', 'MC'];
  it('adds one first board of every kind, calculates, and a non-main one is fed from a board', () => {
    for (const { value } of BOARD_KINDS) {
      const r = applyDrop(empty(), { kind: 'board', board: value }, canvas);
      expect(r.project.boards).toHaveLength(1);
      expect(r.project.boards[0]).toMatchObject({ kind: value });
      expect(r.project.feeders).toEqual([]);
      expect(() => runCalculations(r.project)).not.toThrow();
      if (!MAIN.includes(value)) {
        expect(supplyMode(r.project.boards[0])).toBe('board');
        expect(r.project.boards[0].supply).toEqual({ fedBy: 'board' });
        expect(r.message).toBe(`Added ${r.project.boards[0].id} as a first board, fed from a board outside this project — set its supply on the Supply tab`);
      } else expect(r.message).toMatch(/\(new supply\)/);
    }
    expect(applyDrop(empty(), { kind: 'board', board: 'UPS' }, canvas).project.boards[0].upsKva).toBe(10);
  });
  it('a second first board leaves the transformer board as it was', () => {
    const base = { ...newProject('X') };
    const r = applyDrop(base, { kind: 'board', board: 'DB' }, canvas);
    expect(r.project.boards.map((b) => b.id)).toEqual(['MDB-1', 'DB-1']);
    expect(r.project.boards[0]).toBe(base.boards[0]);
  });
  it('keeps the busbar rules and gives the hints', () => {
    expect(canDrop(sampleProject, { kind: 'board', board: 'MDB' }, bus('SMDB-GF'))).toBe(false);
    expect(canDrop(sampleProject, { kind: 'board', board: 'MC' }, bus('MDB-1'))).toBe(false);
    expect(dropHint({ kind: 'board', board: 'DB' })).toBe('Drop the DB on a busbar, or on the empty canvas to start from it');
    expect(dropHint({ kind: 'board', board: 'LV-MDB' })).toBe('Drop the LV-MDB on the empty canvas, or on a meter cabinet busbar');
    expect(dropHint({ kind: 'board', board: 'MDB' })).toBe('Drop an MDB on the empty canvas, or on a meter cabinet busbar');
    expect(armHint({ kind: 'board', board: 'DB' }, 'DB')).toContain('busbar or canvas');
  });
});

describe('the hint while an item waits for its click', () => {
  it('says where the item goes, in the words of the drawing', () => {
    expect(armHint({ kind: 'transformer' }, 'Transformer')).toMatch(/^Transformer: click a .+ on the drawing to place it — Esc cancels$/);
    expect(armHint({ kind: 'transformer' }, 'Transformer')).toContain('canvas');
    expect(armHint({ kind: 'capacitor' }, 'Capacitor bank')).toContain('click a busbar on the drawing');
    expect(armHint({ kind: 'device', device: 'MCCB' }, 'MCCB')).toContain('click a feeder on the drawing');
  });
});

describe('moving on the diagram', () => {
  const fd = (feederId: string) => ({ type: 'feeder' as const, feederId });
  const order = (p: Project, board: string) => p.feeders.filter((f) => f.boardId === board).map((f) => f.id);

  it('moves a load to another busbar, re-checking its sizes', () => {
    const r = applyMove(sampleProject, { kind: 'feeder', id: 'GF-HVAC' }, bus('SMDB-FF'));
    const f = r.project.feeders.find((x) => x.id === 'GF-HVAC')!;
    expect(f.boardId).toBe('SMDB-FF');
    expect(order(r.project, 'SMDB-FF').slice(-1)).toEqual(['GF-HVAC']);
    expect(r.message).toBe('Moved HVAC from SMDB-GF to SMDB-FF');
    expect(evaluateFeeder(r.project, f).ampacityStatus).toBe('ok');
  });

  it('reorders along a busbar by dropping before another feeder', () => {
    const r = applyMove(sampleProject, { kind: 'feeder', id: 'GF-HVAC' }, fd('GF-LTG'));
    expect(order(r.project, 'SMDB-GF')).toEqual(['GF-HVAC', 'GF-LTG', 'GF-SKT', 'GF-VRF', 'INC-DBGF1']);
    expect(r.message).toBe('Moved HVAC before Lighting');
  });

  it('moves a board with its incomer and everything below it', () => {
    const r = applyMove(sampleProject, { kind: 'board', id: 'DB-GF1' }, bus('SMDB-FF'));
    expect(r.project.boards.find((b) => b.id === 'DB-GF1')!.upstreamId).toBe('SMDB-FF');
    expect(r.project.feeders.find((f) => f.id === 'INC-DBGF1')!.boardId).toBe('SMDB-FF');
    expect(r.project.feeders.filter((f) => f.boardId === 'DB-GF1')).toHaveLength(21);
    expect(layoutSystem(r.project).boards.find((b) => b.board.id === 'DB-GF1')!.depth).toBe(2);
  });

  it('flags a moved board\'s incomer for a length check only when its busbar changes', () => {
    const inc = (p: Project) => p.feeders.find((f) => f.id === 'INC-DBGF1')!;
    const r = applyMove(sampleProject, { kind: 'board', id: 'DB-GF1' }, bus('SMDB-FF'));
    expect(inc(r.project).lengthToCheck).toBe(true);
    expect(r.message).toMatch(/ — check the incomer cable length$/);
    const same = applyMove(sampleProject, { kind: 'board', id: 'DB-GF1' }, bus('SMDB-GF'));
    expect(inc(same.project).lengthToCheck).toBeUndefined();
    expect(same.message).not.toMatch(/check the incomer/);
    expect(applyMove(sampleProject, { kind: 'feeder', id: 'GF-HVAC' }, bus('SMDB-FF')).message).not.toMatch(/check the incomer/);
  });

  it('never moves a board under itself, and main boards have nothing to move', () => {
    expect(canMove(sampleProject, { kind: 'board', id: 'SMDB-GF' }, bus('DB-GF1'))).toBe(false);
    expect(canMove(sampleProject, { kind: 'board', id: 'SMDB-GF' }, bus('SMDB-GF'))).toBe(false);
    expect(canMove(sampleProject, { kind: 'board', id: 'MDB-1' }, bus('SMDB-GF'))).toBe(false);
    expect(canMove(sampleProject, { kind: 'feeder', id: 'GF-HVAC' }, fd('GF-HVAC'))).toBe(false);
    expect(canMove(sampleProject, { kind: 'feeder', id: 'GF-HVAC' }, canvas)).toBe(false);
    const r = applyMove(sampleProject, { kind: 'board', id: 'SMDB-GF' }, bus('DB-GF1'));
    expect(r.project).toBe(sampleProject);
  });
});

describe('generator, UPS, capacitor bank and database equipment', () => {
  it('a generator on a board makes everything below it essential, sized for that load', async () => {
    const { sizeGenerator, boardDemandKva } = await import('../calc/sizing');
    const r = applyDrop(sampleProject, { kind: 'generator' }, bus('SMDB-FF'));
    const b = r.project.boards.find((x) => x.id === 'SMDB-FF')!;
    expect(b.standby!.kva).toBeGreaterThanOrEqual(boardDemandKva(sampleProject, 'SMDB-FF') / 0.8);
    const gen = sizeGenerator(r.project);
    expect(gen.essential.map((f) => f.id).sort()).toEqual(['FF-IT', 'FF-LAB', 'FF-LTG', 'FF-OFF', 'MCC-FP']);
    expect(applyDrop(r.project, { kind: 'generator' }, bus('SMDB-FF')).message).toMatch(/already has a \d+ kVA standby generator/);
  });

  it('a UPS board is created with its incomer and a UPS rating', () => {
    const r = applyDrop(sampleProject, { kind: 'board', board: 'UPS' }, bus('SMDB-FF'));
    expect(r.project.boards.find((b) => b.id === 'UPS-1')).toMatchObject({ kind: 'UPS', upstreamId: 'SMDB-FF', upsKva: 10 });
  });

  it('a capacitor bank is sized to the PF target, its breaker at 1.43 × its current, and it improves the PF', async () => {
    const { sizePfc } = await import('../calc/sizing');
    const { boardSummary } = await import('../calc/summary');
    const before = sizePfc(sampleProject, 'MDB-1');
    expect(before.bankKvar).toBeGreaterThan(0);
    const r = applyDrop(sampleProject, { kind: 'capacitor' }, bus('MDB-1'));
    const f = r.project.feeders.find((x) => x.id === r.select!.id)!;
    expect([f.kvar, f.loadType, f.loadKw]).toEqual([before.bankKvar, 'capacitor', 0]);
    const ic = (before.bankKvar * 1000) / (Math.sqrt(3) * 415);
    expect(evaluateFeeder(r.project, f).ib).toBeCloseTo(ic, 6);
    expect(f.breakerRatingA).toBeGreaterThanOrEqual(ic * 1.43);
    const mdb = (p: typeof sampleProject) => boardSummary(p, p.boards.find((b) => b.id === 'MDB-1')!);
    expect(mdb(r.project).powerFactor).toBeGreaterThanOrEqual(0.95);
    expect(mdb(r.project).demandKw).toBeCloseTo(mdb(sampleProject).demandKw, 9);
    expect(sizePfc(r.project, 'MDB-1').bankKvar).toBe(0); // nothing more needed
  });

  it("drops the user's own equipment from the database with its kW, PF and phases", async () => {
    const { libraryEntries, libraryLoadType } = await import('./sldEdit');
    const lib = [
      { name: 'AHU-01 Carrier 39HQ', watts: 7500, pf: 0.86, phases: 3 as const, manufacturer: 'Carrier', category: 'HVAC' },
      { name: 'Booster pump', watts: 2200, pf: 0.82, phases: 1 as const },
      { name: 'LED downlight', watts: 12, column: 'ltg' as const }
    ];
    expect(libraryEntries(lib).map((e) => e.label)).toEqual(['AHU-01 Carrier 39HQ', 'Booster pump']);
    expect([libraryLoadType(lib[0]), libraryLoadType(lib[1])]).toEqual(['hvac', 'motor']);
    const r = applyDrop(sampleProject, { kind: 'library', name: 'Booster pump' }, bus('MCC-1'), lib);
    const f = r.project.feeders.find((x) => x.id === r.select!.id)!;
    expect(f).toMatchObject({ name: 'Booster pump', loadKw: 2.2, powerFactor: 0.82, cores: 2, loadType: 'motor' });
    const ahu = applyDrop(sampleProject, { kind: 'library', name: 'AHU-01 Carrier 39HQ' }, bus('MCC-1'), lib);
    expect(ahu.project.feeders.find((x) => x.id === ahu.select!.id)!.remarks).toBe('Carrier');
    expect(applyDrop(sampleProject, { kind: 'library', name: 'Gone' }, bus('MCC-1'), lib).project).toBe(sampleProject);
  });
});

describe('changeover and PMU from the library', () => {
  const emdb = sampleProject.boards[1].id;
  it('adds a generator with interlocked incomers, instruments and PMU', () => {
    const r = applyDrop(sampleProject, { kind: 'generator', changeover: 'ACB' }, { type: 'bus', boardId: emdb });
    const b = r.project.boards.find((x) => x.id === emdb)!;
    expect(b.standby?.changeover).toBe('ACB');
    expect(b).toMatchObject({ instruments: true, pmu: true });
  });
  it('puts a PMU on a board from its busbar only', () => {
    const pmu: PaletteItem = { kind: 'accessory', accessory: 'pmu' };
    expect(canDrop(sampleProject, pmu, { type: 'bus', boardId: emdb })).toBe(true);
    expect(canDrop(sampleProject, pmu, { type: 'feeder', feederId: sampleProject.feeders[0].id })).toBe(false);
    expect(applyDrop(sampleProject, pmu, { type: 'bus', boardId: emdb }).project.boards.find((x) => x.id === emdb)!.pmu).toBe(true);
  });
});

describe('what a board takes on the Board tab', () => {
  it('lists only items that fit a sub-main board: no transformer, meter cabinet or MDB', () => {
    expect(boardTakes(sampleProject, { kind: 'transformer' }, 'SMDB-FF')).toBe(false);
    expect(boardTakes(sampleProject, { kind: 'board', board: 'MC' }, 'SMDB-FF')).toBe(false);
    expect(boardTakes(sampleProject, { kind: 'board', board: 'MDB' }, 'SMDB-FF')).toBe(false);
    expect(boardTakes(sampleProject, { kind: 'load', preset: 'ahu' }, 'SMDB-FF')).toBe(true);
    expect(boardTakes(sampleProject, { kind: 'generator' }, 'SMDB-FF')).toBe(true);
    expect(boardTakes(sampleProject, { kind: 'accessory', accessory: 'rcd' }, 'SMDB-FF')).toBe(true);
  });
  it('takes an RCD only when the board has a way, a starter only when it has a motor way', () => {
    const rcd: PaletteItem = { kind: 'accessory', accessory: 'rcd' };
    const starter: PaletteItem = { kind: 'starter', starter: 'DOL' };
    const bare: Project = { ...sampleProject, feeders: sampleProject.feeders.filter((f) => f.boardId !== 'SMDB-FF') };
    expect(boardTakes(bare, rcd, 'SMDB-FF')).toBe(false);
    expect(boardTakes(sampleProject, starter, 'SMDB-FF')).toBe(false);
    expect(boardTakes(sampleProject, starter, 'MCC-1')).toBe(true);
  });
  it('stays on the board: a new board is shown by its way here; anything else is left alone', () => {
    const r = applyDrop(sampleProject, { kind: 'board', board: 'DB' }, bus('SMDB-FF'));
    expect(r.select).toEqual({ type: 'board', id: 'DB-1' });
    const way = r.project.feeders.find((f) => f.boardId === 'SMDB-FF' && f.feedsBoardId === 'DB-1')!;
    expect(stayOnBoard(r.project, r.select, 'SMDB-FF')).toEqual({ type: 'feeder', id: way.id });
    expect(stayOnBoard(r.project, { type: 'board', id: 'SMDB-FF' }, 'SMDB-FF')).toEqual({ type: 'board', id: 'SMDB-FF' });
    expect(stayOnBoard(r.project, r.select, 'MDB-1')).toEqual({ type: 'board', id: 'DB-1' }); // fed from another board
    expect(stayOnBoard(r.project, { type: 'feeder', id: 'FF-OFF' }, 'SMDB-FF')).toEqual({ type: 'feeder', id: 'FF-OFF' });
    expect(stayOnBoard(r.project, undefined, 'SMDB-FF')).toBeUndefined();
  });
});

describe('the supply name of a dropped first board', () => {
  const empty = (p: Project = newProject('Blank')): Project => ({ ...p, boards: [], feeders: [] });
  it('is blank without a design reference', () => {
    const p = applyDrop(empty(), { kind: 'board', board: 'MDB' }, canvas).project;
    expect(p.boards[0].supply).toEqual({});
  });
  it('is the authority of the applied design reference', () => {
    const withRef = applyReference(empty(), BUILT_IN_REFERENCES.find((r) => r.id === 'builtin-addc')!);
    expect(applyDrop(withRef, { kind: 'board', board: 'MDB' }, canvas).project.boards[0].supply).toEqual({ fedFrom: 'ADDC' });
    expect(applyDrop(withRef, { kind: 'board', board: 'MC' }, canvas).project.boards[0].supply?.fedFrom).toBe('ADDC');
  });
});

describe('MV sources on the equipment strip', () => {
  const swb: DropTarget = { type: 'mvswb', gridId: 'GRID-1' };
  const gen: PaletteItem = { kind: 'mvsource', source: 'generator' };
  const pv: PaletteItem = { kind: 'mvsource', source: 'pv' };
  it('canDrop allows mvsource only on mvswb and refuses bus, feeder, canvas, rmu and tx', () => {
    expect(canDrop(sampleProject, gen, swb)).toBe(true);
    expect(canDrop(sampleProject, pv, swb)).toBe(true);
    expect(canDrop(sampleProject, gen, bus('MDB-1'))).toBe(false);
    expect(canDrop(sampleProject, gen, { type: 'feeder', feederId: 'FF-LAB' })).toBe(false);
    expect(canDrop(sampleProject, gen, canvas)).toBe(false);
    expect(canDrop(sampleProject, gen, { type: 'rmu', name: 'RMU-1' })).toBe(false);
    expect(canDrop(sampleProject, gen, { type: 'tx', boardId: 'MDB-1' })).toBe(false);
  });
  it('applyDrop adds the MV source on mvswb and refuses a bus', () => {
    const withGrid: Project = { ...sampleProject, gridSources: [{ id: 'GRID-1', name: 'GRID-1', kv: 11 }] };
    const rg = applyDrop(withGrid, gen, swb);
    expect(rg.project.mvSources).toHaveLength(1);
    expect(rg.project.mvSources?.[0]).toMatchObject({ kind: 'generator', units: 2, gridSourceId: 'GRID-1' });
    const rp = applyDrop(rg.project, pv, swb);
    expect(rp.project.mvSources).toHaveLength(2);
    expect(rp.project.mvSources?.[1]).toMatchObject({ kind: 'pv', gridSourceId: 'GRID-1' });
    const refused = applyDrop(withGrid, gen, bus('MDB-1'));
    expect(refused.project).toBe(withGrid);
  });
});
