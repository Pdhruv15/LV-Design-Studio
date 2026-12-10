import { describe, expect, it } from 'vitest';
import type { Project } from '../types';
import { addBuilding, addLevel } from '../model/buildingEdit';
import { floorList } from '../model/levels';
import { renameByLevel } from '../model/renamePanels';
import { readCommand, type SetupCommand } from './reader';
import { floorsForLevels, previewSetup, type SetupOptions } from './setup';

function deepFreeze<T>(value: T): T {
  if (value && typeof value === 'object') {
    Object.freeze(value);
    for (const v of Object.values(value as Record<string, unknown>)) {
      deepFreeze(v);
    }
  }
  return value;
}

function emptyProject(overrides: Partial<Project> = {}): Project {
  return {
    name: '',
    voltageV: 415,
    frequencyHz: 50,
    ambientC: 45,
    vdLimitPct: 4,
    boards: [],
    feeders: [],
    updatedAt: '2026-01-01T00:00:00.000Z',
    ...overrides,
  };
}

function projectWithMdbAndSmdb(): Project {
  return emptyProject({
    name: 'Existing Project',
    boards: [
      { id: 'MDB-01', name: 'MDB-01', kind: 'MDB' },
      { id: 'SMDB-01', name: 'SMDB-01', kind: 'SMDB', upstreamId: 'MDB-01' },
    ],
  });
}

function projectWithTwoMainBoards(): Project {
  return emptyProject({
    name: 'Two Mains',
    boards: [
      { id: 'MDB-01', name: 'MDB-01', kind: 'MDB' },
      { id: 'MDB-02', name: 'MDB-02', kind: 'MDB' },
    ],
  });
}

function projectWithOneBuilding(): Project {
  let p = emptyProject({
    name: 'Tower Project',
    boards: [{ id: 'MDB-01', name: 'MDB-01', kind: 'MDB' }],
  });
  const b = addBuilding(p, { name: 'Building A' });
  p = b.project;
  p = addLevel(p, b.building.id, { name: 'Ground floor', kind: 'ground' }).project;
  p = addLevel(p, b.building.id, { name: '1st floor', kind: 'typical' }).project;
  p = addLevel(p, b.building.id, { name: '2nd floor', kind: 'typical' }).project;
  p = addLevel(p, b.building.id, { name: 'Roof', kind: 'roof' }).project;
  return p;
}

function projectWithTwoBuildings(): Project {
  let p = projectWithOneBuilding();
  const b2 = addBuilding(p, { name: 'Building B' });
  p = b2.project;
  p = addLevel(p, b2.building.id, { name: 'Ground floor', kind: 'ground' }).project;
  p = addLevel(p, b2.building.id, { name: 'Roof', kind: 'roof' }).project;
  return p;
}

function runViaReader(project: Project, text: string, opts?: SetupOptions) {
  const reading = readCommand(text);
  expect(reading.type).toBe('setup');
  if (reading.type !== 'setup') throw new Error(`Expected setup reading for "${text}"`);
  const before = structuredClone(project);
  const frozen = deepFreeze(structuredClone(project));
  const preview = previewSetup(frozen, reading.command, opts);
  expect(frozen).toEqual(before);
  return preview;
}

describe('floorsForLevels', () => {
  it('resolves an inclusive floor range from GF to 2F', () => {
    const p = deepFreeze(projectWithOneBuilding());
    const bId = p.building!.buildings[0].id;
    const res = floorsForLevels(p, bId, { from: 'GF', to: '2F' });
    expect(Array.isArray(res)).toBe(true);
    if (!Array.isArray(res)) return;
    expect(res.map((f) => f.name)).toEqual(['Ground floor', '1st floor', '2nd floor']);
  });

  it('resolves an explicit list of levels', () => {
    const p = deepFreeze(projectWithOneBuilding());
    const bId = p.building!.buildings[0].id;
    const res = floorsForLevels(p, bId, { list: ['GF', 'RF'] });
    expect(Array.isArray(res)).toBe(true);
    if (!Array.isArray(res)) return;
    expect(res.map((f) => f.name)).toEqual(['Ground floor', 'Roof']);
  });

  it('asks when a requested level is missing from the building', () => {
    const p = deepFreeze(projectWithOneBuilding());
    const bId = p.building!.buildings[0].id;
    const res = floorsForLevels(p, bId, { from: 'B1', to: 'RF' });
    expect(res).toEqual({ ask: 'Building A has no level B1.' });

    const res2 = floorsForLevels(p, bId, { list: ['GF', 'URF'] });
    expect(res2).toEqual({ ask: 'Building A has no level URF.' });
  });
});

describe('previewSetup — boards', () => {
  it('handles the mockup case: 1 MDB feeding 3 SMDBs, and 1 DB under SMDB-02', () => {
    const p = emptyProject();
    const res = runViaReader(p, '1 MDB feeding 3 SMDBs, and 1 DB under SMDB-02');
    expect(res.kind).toBe('boards');
    if (res.kind !== 'boards') return;

    expect(res.spec.incomers).toBe(true);
    expect(res.plan.ok).toBe(true);
    expect(res.plan.boards).toHaveLength(5);
    const db = res.plan.boards.find((b) => b.kind === 'DB');
    expect(db?.id).toBe('DB-01');
    expect(db?.upstreamId).toBe('SMDB-02');
    expect(res.edits['DB-01']?.parentKey).toBe('SMDB-02');
    expect(res.plan.feeders.some((f) => f.boardId === 'SMDB-02' && f.feedsBoardId === 'DB-01')).toBe(true);
    expect(res.summary).toContain('Create 5 boards:');
    expect(res.summary).toContain('SMDB-01 to SMDB-03');
    expect(res.summary).toContain('DB-01');
  });

  it('continues SMDB numbering in an existing project without modifying existing boards', () => {
    const p = projectWithMdbAndSmdb();
    const res = runViaReader(p, 'Add 2 SMDBs');
    expect(res.kind).toBe('boards');
    if (res.kind !== 'boards') return;

    expect(res.spec.mdbs).toEqual({ existing: ['MDB-01'] });
    expect(res.plan.boards.map((b) => b.id)).toEqual(['SMDB-02', 'SMDB-03']);
    expect(res.plan.boards.every((b) => b.upstreamId === 'MDB-01')).toBe(true);
  });

  it('connects new DBs to an existing SMDB tag via edits', () => {
    const p = projectWithMdbAndSmdb();
    const res = runViaReader(p, 'Add 2 DBs under SMDB-01');
    expect(res.kind).toBe('boards');
    if (res.kind !== 'boards') return;

    expect(res.plan.ok).toBe(true);
    expect(res.plan.boards.map((b) => b.id)).toEqual(['DB-01', 'DB-02']);
    expect(res.plan.boards.every((b) => b.upstreamId === 'SMDB-01')).toBe(true);
  });

  it('asks when under names an unknown board tag', () => {
    const p = projectWithMdbAndSmdb();
    const res = runViaReader(p, 'Add 1 DB under SMDB-02');
    expect(res).toEqual({
      kind: 'ask',
      ask: 'There is no SMDB-02. Which board feeds the DBs?',
    });
  });

  it('asks for unsupported board types (EMDB, ESMDB, EDB, MCC, EMCC)', () => {
    const p = projectWithMdbAndSmdb();
    expect(runViaReader(p, 'Add 1 EMDB')).toEqual({
      kind: 'ask',
      ask: 'EMDB boards are added from the board form for now.',
    });
    expect(runViaReader(p, 'Add 2 MCCs')).toEqual({
      kind: 'ask',
      ask: 'MCC boards are added from the board form for now.',
    });
  });

  it('asks when no main board exists in the project and no MDB is created', () => {
    const p = emptyProject();
    const res = runViaReader(p, 'Add 3 SMDBs');
    expect(res).toEqual({
      kind: 'ask',
      ask: 'Which main board feeds these? Add an MDB first, e.g. 1 MDB feeding 3 SMDBs.',
    });
  });

  it('asks which main board when several exist and none is named in under', () => {
    const p = projectWithTwoMainBoards();
    const res = runViaReader(p, 'Add 2 SMDBs');
    expect(res).toEqual({
      kind: 'ask',
      ask: 'Which main board: MDB-01 or MDB-02?',
    });
  });

  it('limits listed main boards to at most 5 when asking', () => {
    const p = emptyProject({
      boards: Array.from({ length: 7 }, (_, i) => ({
        id: `MDB-0${i + 1}`,
        name: `MDB-0${i + 1}`,
        kind: 'MDB' as const,
      })),
    });
    const res = runViaReader(p, 'Add 1 SMDB');
    expect(res.kind).toBe('ask');
    if (res.kind !== 'ask') return;
    expect(res.ask).toBe('Which main board: MDB-01, MDB-02, MDB-03, MDB-04 or MDB-05?');
  });

  it('uses the named main board when several exist and under names it', () => {
    const p = projectWithTwoMainBoards();
    const res = runViaReader(p, 'Add 2 SMDBs under MDB-02');
    expect(res.kind).toBe('boards');
    if (res.kind !== 'boards') return;
    expect(res.spec.mdbs).toEqual({ existing: ['MDB-02'] });
    expect(res.plan.boards.every((b) => b.upstreamId === 'MDB-02')).toBe(true);
  });

  it('plans per-floor boards from ground to roof', () => {
    const p = projectWithOneBuilding();
    const res = runViaReader(p, 'One SMDB and 2 DBs per floor, ground to roof');
    expect(res.kind).toBe('boards');
    if (res.kind !== 'boards') return;

    expect(res.spec.mode).toBe('floors');
    expect(res.spec.floors).toHaveLength(4);
    expect(res.plan.ok).toBe(true);
    expect(res.plan.boards).toHaveLength(12);
    expect(res.plan.boards.filter((b) => b.kind === 'SMDB')).toHaveLength(4);
    expect(res.plan.boards.filter((b) => b.kind === 'DB')).toHaveLength(8);
  });

  it('uses every floor of the only building when basis is floor and no range is given', () => {
    const p = projectWithOneBuilding();
    const res = runViaReader(p, '1 SMDB per floor');
    expect(res.kind).toBe('boards');
    if (res.kind !== 'boards') return;

    expect(res.spec.mode).toBe('floors');
    expect(res.spec.floors).toHaveLength(4);
    expect(res.plan.boards).toHaveLength(4);
  });

  it('asks to add a building when per-floor is requested on a project with no building', () => {
    const p = projectWithMdbAndSmdb();
    const res = runViaReader(p, '1 SMDB per floor');
    expect(res).toEqual({
      kind: 'ask',
      ask: 'Add the building and its levels first, e.g. Building A with ground, first and roof.',
    });
  });

  it('asks which building when per-floor is requested on a project with multiple buildings', () => {
    const p = projectWithTwoBuildings();
    const res = runViaReader(p, '1 SMDB per floor, ground to roof');
    expect(res).toEqual({
      kind: 'ask',
      ask: 'Which building: Building A or Building B?',
    });
  });

  it('refuses when planned boards exceed the 50-board limit', () => {
    const p = projectWithMdbAndSmdb();
    // 5 SMDBs each feeding 10 DBs = 5 + 50 = 55 boards (> 50)
    const res = runViaReader(p, '5 SMDBs each feeding 10 DBs');
    expect(res).toEqual({
      kind: 'refused',
      message: 'That makes 55 boards; the limit is 50 per command.',
    });
  });

  it('respects a custom maxBoards option', () => {
    const p = emptyProject();
    const res = runViaReader(p, '1 MDB feeding 3 SMDBs', { maxBoards: 3 });
    expect(res).toEqual({
      kind: 'refused',
      message: 'That makes 4 boards; the limit is 3 per command.',
    });
  });

  it('returns ask with planner bad check when planner rejects spec (e.g. >20 MDBs)', () => {
    const p = emptyProject();
    const res = runViaReader(p, '25 MDBs');
    expect(res).toEqual({
      kind: 'ask',
      ask: 'New MDB quantity must be a whole number from 1 to 20.',
    });
  });
});

describe('previewSetup — building', () => {
  it('adds a new building with mapped levels bottom-to-top', () => {
    const p = emptyProject();
    const res = runViaReader(
      p,
      'Building A with basement 2, basement 1, lower ground, ground, mezzanine, first, second, third, fourth, roof, upper roof',
    );
    expect(res.kind).toBe('building');
    if (res.kind !== 'building') return;

    expect(res.added.building).toBe('Building A');
    expect(res.added.levels).toEqual([
      'Basement 2',
      'Basement 1',
      'Lower ground',
      'Ground floor',
      'Mezzanine',
      '1st floor',
      '2nd floor',
      '3rd floor',
      '4th floor',
      'Roof',
      'Upper roof',
    ]);
    const levels = res.next.building?.buildings[0].levels ?? [];
    expect(levels.map((l) => [l.name, l.kind])).toEqual([
      ['Basement 2', 'basement'],
      ['Basement 1', 'basement'],
      ['Lower ground', 'basement'],
      ['Ground floor', 'ground'],
      ['Mezzanine', 'other'],
      ['1st floor', 'typical'],
      ['2nd floor', 'typical'],
      ['3rd floor', 'typical'],
      ['4th floor', 'typical'],
      ['Roof', 'roof'],
      ['Upper roof', 'roof'],
    ]);
  });

  it('adds a building with basement and a level range (1st to 3rd floor)', () => {
    const p = emptyProject();
    const res = runViaReader(p, 'Building A with basement, ground, 1st to 3rd floor and roof');
    expect(res.kind).toBe('building');
    if (res.kind !== 'building') return;

    expect(res.added).toEqual({
      building: 'Building A',
      levels: ['Basement 1', 'Ground floor', '1st floor', '2nd floor', '3rd floor', 'Roof'],
    });
    const levels = res.next.building?.buildings[0].levels ?? [];
    expect(levels.map((l) => l.name)).toEqual([
      'Basement 1',
      'Ground floor',
      '1st floor',
      '2nd floor',
      '3rd floor',
      'Roof',
    ]);
  });

  it('adds only missing levels to an existing building', () => {
    const p = projectWithOneBuilding();
    const res = runViaReader(p, 'Building A with ground, first, third, roof');
    expect(res.kind).toBe('building');
    if (res.kind !== 'building') return;

    expect(res.added).toEqual({ building: 'Building A', levels: ['3rd floor'] });
    expect(res.next.building?.buildings).toHaveLength(1);
    expect(res.next.building?.buildings[0].levels.map((l) => l.name)).toContain('3rd floor');
  });

  it('asks when an existing building already has all requested levels', () => {
    const p = projectWithOneBuilding();
    const res = runViaReader(p, 'Building A with ground, first, roof');
    expect(res).toEqual({
      kind: 'ask',
      ask: 'Building A already has those levels.',
    });
  });

  it('catches addBuilding errors and returns ask', () => {
    const p = deepFreeze(emptyProject());
    const cmd: SetupCommand = { kind: 'building', name: '   ', levels: ['GF'] };
    const res = previewSetup(p, cmd);
    expect(res).toEqual({ kind: 'ask', ask: 'The building name is empty.' });
  });
});

describe('previewSetup — details', () => {
  it('fills empty project name and info fields', () => {
    const p = emptyProject();
    const res = runViaReader(
      p,
      'Project Al Noor Villa, no P2611, plot 4412, owner Mr Ali, consultant ABC, contractor XYZ',
    );
    expect(res.kind).toBe('details');
    if (res.kind !== 'details') return;

    expect(res.next.name).toBe('Al Noor Villa');
    expect(res.next.info).toEqual({
      projectNo: 'P2611',
      plotNo: '4412',
      owner: 'Mr Ali',
      consultant: 'ABC',
      contractor: 'XYZ',
    });
    expect(res.changed).toEqual([
      'name',
      'projectNo',
      'plotNo',
      'owner',
      'consultant',
      'contractor',
    ]);
    expect(res.summary).toBe(
      'Set project details: project name Al Noor Villa, project number P2611, plot number 4412, owner Mr Ali, consultant ABC, contractor XYZ.',
    );
  });

  it('leaves existing non-empty fields unchanged and notes them in summary', () => {
    const p = emptyProject({
      name: 'Existing Tower',
      info: { owner: 'Mr X' },
    });
    const res = runViaReader(p, 'Project New Name, plot 100, owner Mr Y');
    expect(res.kind).toBe('details');
    if (res.kind !== 'details') return;

    expect(res.next.name).toBe('Existing Tower');
    expect(res.next.info?.owner).toBe('Mr X');
    expect(res.next.info?.plotNo).toBe('100');
    expect(res.changed).toEqual(['plotNo']);
    expect(res.summary).toBe(
      'Set project details: plot number 100 (kept: project name (Existing Tower), owner (Mr X)).',
    );
  });

  it('asks when all requested details are already set', () => {
    const p = emptyProject({
      name: 'Villa',
      info: { owner: 'Mr X', plotNo: '12' },
    });
    const res = runViaReader(p, 'owner Mr Y, plot 99');
    expect(res).toEqual({
      kind: 'ask',
      ask: 'Those details are already set.',
    });
  });
});

describe('previewSetup — job folder', () => {
  it('resolves a template by single word inside its name (Villa)', () => {
    const p = emptyProject();
    const res = runViaReader(p, 'Create job folder from Villa template');
    expect(res).toEqual({
      kind: 'jobFolder',
      templateId: 'villa-small',
      templateName: 'Villa / small building',
      summary: 'Set up job folder using the Villa / small building template.',
    });
  });

  it('resolves alternate job folder phrasings via readCommand', () => {
    const p = emptyProject();
    const r1 = runViaReader(p, 'use the villa job folder');
    expect(r1.kind).toBe('jobFolder');
    if (r1.kind === 'jobFolder') expect(r1.templateId).toBe('villa-small');

    const r2 = runViaReader(p, 'use the contractor folder template');
    expect(r2.kind).toBe('jobFolder');
    if (r2.kind === 'jobFolder') expect(r2.templateId).toBe('contractor-shop');

    const r3 = runViaReader(p, 'set up the job folder as consultant');
    expect(r3.kind).toBe('jobFolder');
    if (r3.kind === 'jobFolder') expect(r3.templateId).toBe('consultant-full');
  });

  it('resolves a template by exact id or name case-insensitively', () => {
    const p = emptyProject();
    const byId = runViaReader(p, 'job folder using iso19650');
    expect(byId.kind).toBe('jobFolder');
    if (byId.kind === 'jobFolder') {
      expect(byId.templateId).toBe('iso19650');
    }

    const byName = runViaReader(p, 'job folder with contractor shop drawings');
    expect(byName.kind).toBe('jobFolder');
    if (byName.kind === 'jobFolder') {
      expect(byName.templateId).toBe('contractor-shop');
    }
  });

  it('asks listing templates when none matches', () => {
    const p = emptyProject();
    const res = runViaReader(p, 'Create job folder using Hospital template');
    expect(res.kind).toBe('ask');
    if (res.kind !== 'ask') return;
    expect(res.ask).toContain('Electrical consultant full');
    expect(res.ask).toContain('Villa / small building');
  });

  it('asks which template when several match', () => {
    const p = emptyProject();
    const res = runViaReader(p, 'Create job folder using building template');
    expect(res).toEqual({
      kind: 'ask',
      ask: 'Which folder template: Villa / small building or Multi-building?',
    });
  });

  it('uses custom templates from opts.templates', () => {
    const p = emptyProject();
    const res = runViaReader(p, 'job folder from Retail', {
      templates: [{ id: 'retail-fitout', name: 'Retail fit-out' }],
    });
    expect(res).toEqual({
      kind: 'jobFolder',
      templateId: 'retail-fitout',
      templateName: 'Retail fit-out',
      summary: 'Set up job folder using the Retail fit-out template.',
    });
  });
});

describe('previewSetup — safety', () => {
  it('never throws on malformed direct commands', () => {
    const p = deepFreeze(emptyProject());
    const bad = { kind: 'boards', groups: [] } as SetupCommand;
    expect(() => previewSetup(p, bad)).not.toThrow();
    expect(previewSetup(p, bad).kind).toBe('ask');
  });
});

describe('previewSetup — rename', () => {
  function projectForRename(): Project {
    let p = emptyProject({ name: 'Rename Project' });
    const b = addBuilding(p, { name: 'Building A' });
    p = b.project;
    p = addLevel(p, b.building.id, { name: 'Ground floor', kind: 'ground' }).project;
    p = addLevel(p, b.building.id, { name: '1st floor', kind: 'typical' }).project;
    const floors = floorList(p.building);
    const gf = floors.find((f) => f.name === 'Ground floor')!.ref;
    const l1 = floors.find((f) => f.name === '1st floor')!.ref;
    p = {
      ...p,
      boards: [
        { id: 'MDB-01', name: 'MDB-01', kind: 'MDB', level: gf },
        { id: 'SMDB-01', name: 'SMDB-01', kind: 'SMDB', upstreamId: 'MDB-01', level: gf },
        { id: 'SMDB-02', name: 'SMDB-02', kind: 'SMDB', upstreamId: 'MDB-01', level: l1 },
        { id: 'DB-01', name: 'DB-01', kind: 'DB', upstreamId: 'SMDB-01', level: gf },
        { id: 'DB-02', name: 'DB-02', kind: 'DB', upstreamId: 'SMDB-01', level: gf },
        { id: 'DB-03', name: 'DB-03', kind: 'DB', upstreamId: 'SMDB-02', level: l1 },
        { id: 'DB-04', name: 'DB-04', kind: 'DB', upstreamId: 'SMDB-02' },
      ],
      feeders: [
        {
          id: 'INC-SMDB-01',
          boardId: 'MDB-01',
          feedsBoardId: 'SMDB-01',
          name: 'To SMDB-01',
          lengthM: 10,
          cableCsaMm2: 35,
          breakerRatingA: 100,
          breakerIcuKa: 25,
          loadKw: 0,
          demandFactor: 1,
          powerFactor: 0.9,
          cores: 4,
        },
        {
          id: 'INC-DB-03',
          boardId: 'SMDB-02',
          feedsBoardId: 'DB-03',
          name: 'To DB-03',
          lengthM: 10,
          cableCsaMm2: 16,
          breakerRatingA: 63,
          breakerIcuKa: 10,
          loadKw: 0,
          demandFactor: 1,
          powerFactor: 0.9,
          cores: 4,
        },
      ],
    };
    return p;
  }

  it('renames panels by level matching renameByLevel, reports skipped = 1, and updates INC feeders', () => {
    const p = projectForRename();
    const res = runViaReader(p, 'rename panels by level');
    expect(res.kind).toBe('rename');
    if (res.kind !== 'rename') return;

    expect(res.pairs).toEqual(renameByLevel(p));
    expect(res.skipped).toBe(1);
    expect(res.problems).toEqual([]);
    expect(res.next).toBeDefined();
    expect(res.summary).toBe(`Rename ${res.pairs.length} panels`);

    // INC-<board> feeders follow the renamed panel ids
    const db03Pair = res.pairs.find((pair) => pair.from === 'DB-03')!;
    const smdb01Pair = res.pairs.find((pair) => pair.from === 'SMDB-01')!;
    expect(res.next!.feeders.some((f) => f.id === `INC-${db03Pair.to}`)).toBe(true);
    expect(res.next!.feeders.some((f) => f.id === `INC-${smdb01Pair.to}`)).toBe(true);
  });

  it('counts skipped panels without a level when a building filter is set without a level', () => {
    const p = projectForRename();
    const res = runViaReader(p, 'rename all DBs in Building A by level');
    expect(res.kind).toBe('rename');
    if (res.kind !== 'rename') return;

    expect(res.skipped).toBe(1);
    expect(res.pairs.every((pair) => pair.from.startsWith('DB-'))).toBe(true);
    expect(res.pairs.some((pair) => pair.from === 'DB-04')).toBe(false);
  });

  it('renumbers SMDBs from 5 to SMDB-05 and SMDB-06', () => {
    const p = projectForRename();
    const res = runViaReader(p, 'renumber SMDBs from 5');
    expect(res.kind).toBe('rename');
    if (res.kind !== 'rename') return;

    expect(res.pairs.map((x) => [x.from, x.to])).toEqual([
      ['SMDB-01', 'SMDB-05'],
      ['SMDB-02', 'SMDB-06'],
    ]);
    expect(res.problems).toEqual([]);
    expect(res.next).toBeDefined();
    expect(res.next!.feeders.some((f) => f.id === 'INC-SMDB-05')).toBe(true);
  });

  it('reports a problem and omits next when single-panel rename clashes with an existing name', () => {
    const p = projectForRename();
    const res = runViaReader(p, 'rename DB-03 to DB-01');
    expect(res.kind).toBe('rename');
    if (res.kind !== 'rename') return;

    expect(res.problems.length).toBeGreaterThan(0);
    expect(res.next).toBeUndefined();
  });

  it('refuses when renaming more than 200 panels', () => {
    const boards = Array.from({ length: 205 }, (_, i) => ({
      id: `DB-${String(i + 1).padStart(3, '0')}`,
      name: `DB-${String(i + 1).padStart(3, '0')}`,
      kind: 'DB' as const,
      upstreamId: 'MDB-01',
    }));
    const p = emptyProject({
      boards: [{ id: 'MDB-01', name: 'MDB-01', kind: 'MDB' }, ...boards],
    });
    const res = runViaReader(p, 'renumber DBs from 500');
    expect(res).toEqual({
      kind: 'refused',
      message: 'That renames 205 panels; narrow it by type or level.',
    });
  });

  it('refuses when nothing needs renaming', () => {
    const p = projectForRename();
    const res = runViaReader(p, 'rename DB-03 to DB-03');
    expect(res).toEqual({
      kind: 'refused',
      message: 'Nothing to rename: the names already match.',
    });
  });
});
