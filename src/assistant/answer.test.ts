import { describe, expect, it } from 'vitest';
import { runCalculations } from '../calc/runs';
import { sampleProject } from '../data/sampleProject';
import { projectSummaryOf } from '../model/projectQueries';
import type { Project } from '../types';
import { answerQuestion, resolveGoto, type GoItem } from './answer';
import { readCommand, type Question, type Reading } from './reader';

function deepFreeze<T>(obj: T): T {
  if (obj && typeof obj === 'object') {
    Object.freeze(obj);
    for (const val of Object.values(obj as Record<string, unknown>)) {
      if (val && typeof val === 'object' && !Object.isFrozen(val)) {
        deepFreeze(val);
      }
    }
  }
  return obj;
}

function asQuestion(text: string): Question {
  const reading = readCommand(text);
  if (reading.type !== 'question') {
    throw new Error(`Expected question for "${text}", got ${reading.type}`);
  }
  return reading.question;
}

function asGoto(text: string): Extract<Reading, { type: 'goto' }> {
  const reading = readCommand(text);
  if (reading.type !== 'goto') {
    throw new Error(`Expected goto for "${text}", got ${reading.type}`);
  }
  return reading;
}

function buildFixture(): Project {
  const base = JSON.parse(JSON.stringify(sampleProject)) as Project;
  base.building = {
    buildings: [
      {
        id: 'b1',
        name: 'Main Building',
        levels: [
          { id: 'lvl-b1', name: 'B1', kind: 'basement', heightM: 3.5 },
          { id: 'lvl-gf', name: 'GF', kind: 'ground', heightM: 4 },
          { id: 'lvl-1f', name: '1F', kind: 'typical', heightM: 3.5 },
          { id: 'lvl-rf', name: 'RF', kind: 'roof', heightM: 3 },
        ],
      },
    ],
    rooms: [],
  };

  base.boards = base.boards.map((b) => {
    if (b.id === 'MDB-1') return { ...b, kind: 'LV-MDB', level: { building: 'b1', level: 'lvl-gf' } };
    if (b.id === 'SMDB-GF') return { ...b, level: { building: 'b1', level: 'lvl-gf' } };
    if (b.id === 'SMDB-FF') return { ...b, level: { building: 'b1', level: 'lvl-1f' } };
    if (b.id === 'MCC-1') return { ...b, level: { building: 'b1', level: 'lvl-b1' } };
    if (b.id === 'DB-GF1') return { ...b, level: { building: 'b1', level: 'lvl-gf' } };
    return b;
  });

  base.boards.push({
    id: 'DB-03',
    name: 'First floor distribution board',
    kind: 'DB',
    upstreamId: 'SMDB-FF',
    ratedCurrentA: 100,
    level: { building: 'b1', level: 'lvl-1f' },
  });

  // Add a feeder to DB-03 and make GF-SKT exceed VD limit & fail checks
  base.feeders = base.feeders.map((f) =>
    f.id === 'GF-SKT' ? { ...f, cableCsaMm2: 1.5, lengthM: 120 } : f,
  );
  base.feeders.push(
    {
      id: 'INC-DB03',
      boardId: 'SMDB-FF',
      name: 'Incomer to DB-03',
      loadKw: 0,
      demandFactor: 1,
      powerFactor: 0.9,
      lengthM: 25,
      cableCsaMm2: 25,
      cores: 4,
      breakerRatingA: 100,
      breakerIcuKa: 25,
      feedsBoardId: 'DB-03',
      breakerType: 'MCCB',
    },
    {
      id: 'DB03-C1',
      boardId: 'DB-03',
      name: 'Office lighting',
      loadKw: 6,
      demandFactor: 1,
      powerFactor: 0.9,
      lengthM: 30,
      cableCsaMm2: 4,
      cores: 2,
      breakerRatingA: 32,
      breakerIcuKa: 10,
      breakerType: 'C',
      loadType: 'lighting',
    },
  );

  return base;
}

describe('answerQuestion', () => {
  const fixture = buildFixture();
  const run = runCalculations(fixture);
  deepFreeze(fixture);
  deepFreeze(run);

  it('answers project_summary with figures copied from projectSummaryOf', () => {
    const q = asQuestion('project summary');
    const ans = answerQuestion(fixture, run, q);
    const expected = projectSummaryOf(fixture, run);

    expect(ans.title).toBe(fixture.name);
    expect(ans.more).toBe(0);
    expect(ans.note).toBeUndefined();
    expect(ans.rows.find((r) => r.label === 'Connected load')?.value).toBe(`${expected.connectedKw} kW`);
    expect(ans.rows.find((r) => r.label === 'Maximum demand')?.value).toBe(
      `${expected.demandKw} kW / ${expected.demandKva} kVA`,
    );
    expect(ans.rows.find((r) => r.label === 'Demand current')?.value).toBe(`${expected.demandCurrentA} A`);
    expect(ans.rows.find((r) => r.label === 'Panels')?.value).toBe(String(expected.panels));
    expect(ans.rows.find((r) => r.label === 'Circuits')?.value).toBe(String(expected.circuits));
    expect(ans.rows.find((r) => r.label === 'Checks')?.value).toBe(
      `${expected.todo.fail} fail, ${expected.todo.check} check`,
    );
  });

  it('sets stale note first when resultsStale is true', () => {
    const q = asQuestion('project summary');
    const ans = answerQuestion(fixture, run, q, { resultsStale: true });
    expect(ans.note).toBe(
      'Results are older than the last change. Press Run (F5) for current figures.',
    );
    expect(Object.keys(ans)[0]).toBe('note');
  });

  it('lists panels by level and boardType (MDB matches LV-MDB)', () => {
    const onFirst = answerQuestion(fixture, run, asQuestion('boards on the first floor'));
    expect(onFirst.rows.map((r) => r.go?.panel)).toEqual(['SMDB-FF', 'DB-03']);

    const mdbsOnGf = answerQuestion(fixture, run, asQuestion('which MDBs are on GF?'));
    expect(mdbsOnGf.rows.map((r) => r.go?.panel)).toEqual(['MDB-1']);
  });

  it('filters panels by loadingPct, currentA, faultKa and rejects vdPct on panels', () => {
    const highCurrent = answerQuestion(fixture, run, asQuestion('which panels have current over 200 A?'));
    expect(highCurrent.rows.length).toBeGreaterThan(0);
    expect(highCurrent.rows.every((r) => r.value?.endsWith(' A') && r.go?.panel)).toBe(true);

    const highFault = answerQuestion(fixture, run, asQuestion('panels with fault level over 10 kA'));
    expect(highFault.rows.length).toBeGreaterThan(0);
    expect(highFault.rows.every((r) => r.value?.endsWith(' kA') && r.go?.panel)).toBe(true);

    const lowLoad = answerQuestion(fixture, run, asQuestion('boards with loading under 90%'));
    expect(lowLoad.rows.length).toBeGreaterThan(0);
    expect(lowLoad.rows.every((r) => r.value?.endsWith(' %') && r.go?.panel)).toBe(true);

    const badFilter = answerQuestion(fixture, run, asQuestion('which boards have voltage drop over 3%?'));
    expect(badFilter.title).toBe("I can't filter panels by voltage drop.");
    expect(badFilter.rows).toEqual([]);
    expect(badFilter.more).toBe(0);
  });

  it('returns upstream supply chain bottom-first for feeds and handles unknown panel', () => {
    const chain = answerQuestion(fixture, run, asQuestion('what feeds DB-03?'));
    expect(chain.rows.map((r) => r.go?.panel)).toEqual(['DB-03', 'SMDB-FF', 'MDB-1']);

    const missing = answerQuestion(fixture, run, asQuestion('what feeds DB-09?'));
    expect(missing.title).toBe('No panel DB-09.');
    expect(missing.rows).toEqual([]);
  });

  it('lists the boards supplied from a board, not the chain above it', () => {
    const all = answerQuestion(fixture, run, asQuestion('which boards are fed from MDB-1?'));
    expect(all.title).toMatch(/^Panels fed from MDB-1 \(\d+\)$/);
    const ids = all.rows.map((r) => r.go?.panel);
    expect(ids).toEqual(expect.arrayContaining(['SMDB-FF', 'DB-03']));
    expect(ids).not.toContain('MDB-1');
    expect(all.rows.find((r) => r.go?.panel === 'DB-03')?.value).toBe('Fed from SMDB-FF');

    const dbs = answerQuestion(fixture, run, asQuestion('show all DBs supplied by riser panel SMDB-FF'));
    expect(dbs.title).toMatch(/^DB panels fed from SMDB-FF/);
    expect(dbs.rows.map((r) => r.go?.panel)).toContain('DB-03');
    expect(dbs.rows.map((r) => r.go?.panel)).not.toContain('SMDB-FF');

    expect(answerQuestion(fixture, run, asQuestion('what is fed from DB-03')).title).toBe('Panels fed from DB-03 (0)');
    expect(answerQuestion(fixture, run, asQuestion('what is fed from DB-09')).title).toBe('No panel DB-09.');
  });

  it('returns get_panel circuits with status and go links, and handles unknown panel', () => {
    const ans = answerQuestion(fixture, run, asQuestion('details of DB-03'));
    expect(ans.rows).toHaveLength(1);
    expect(ans.rows[0].go).toEqual({ panel: 'DB-03', circuit: 'DB03-C1' });
    expect(ans.rows[0].value).toMatch(/^(OK|Check|Fail)/);

    const missing = answerQuestion(fixture, run, asQuestion('details of DB-09'));
    expect(missing.title).toBe('No panel DB-09.');
    expect(missing.rows).toEqual([]);
  });

  it('filters circuit_results by vdPct over project limit and other metrics', () => {
    const overLimit = answerQuestion(
      fixture,
      run,
      asQuestion('which circuits have voltage drop over the limit?'),
    );
    expect(overLimit.rows.some((r) => r.go?.circuit === 'GF-SKT')).toBe(true);
    expect(overLimit.rows.every((r) => r.value?.endsWith(' %') && r.go?.panel && r.go?.circuit)).toBe(
      true,
    );

    const byCurrent = answerQuestion(fixture, run, asQuestion('circuits with current over 100 A'));
    expect(byCurrent.rows.length).toBeGreaterThan(0);
    expect(byCurrent.rows.every((r) => r.value?.endsWith(' A') && r.go?.circuit)).toBe(true);

    const byPanel = answerQuestion(fixture, run, asQuestion('circuits in DB-03'));
    expect(byPanel.rows).toHaveLength(1);
    expect(byPanel.rows[0].go).toEqual({ panel: 'DB-03', circuit: 'DB03-C1' });
  });

  it('answers run_checks for failing and all to-do items with go links', () => {
    const failing = answerQuestion(fixture, run, asQuestion("what's failing?"));
    expect(failing.rows.length).toBeGreaterThan(0);
    expect(failing.rows.every((r) => r.value === 'Fail')).toBe(true);
    expect(failing.rows.some((r) => r.go?.panel || r.go?.circuit)).toBe(true);

    const allChecks = answerQuestion(fixture, run, asQuestion('run checks'));
    expect(allChecks.rows.length).toBeGreaterThanOrEqual(failing.rows.length);
  });

  it('answers list_changes with documents view link', () => {
    const ans = answerQuestion(fixture, run, asQuestion('what changed today?'));
    expect(ans.title).toBe('Changes are listed under Reports → Changes.');
    expect(ans.rows).toHaveLength(1);
    expect(ans.rows[0].go).toEqual({ view: 'documents' });
  });

  it('answers load_demand from the engine figures: project, one panel, by type, factors', () => {
    const board = fixture.boards[0].id;
    const proj = answerQuestion(fixture, run, { tool: 'load_demand' });
    expect(proj.rows.some((r) => r.label === 'Maximum demand')).toBe(true);
    const one = answerQuestion(fixture, run, { tool: 'load_demand', panel: board });
    const detail = projectSummaryOf(fixture, run);
    expect(one.rows[0].label).toBe('Maximum demand');
    expect(one.rows.some((r) => r.label === 'Board demand factor')).toBe(true);
    expect(detail.panels).toBe(fixture.boards.length);
    const many = answerQuestion(fixture, run, { tool: 'load_demand', boardType: 'DB' });
    const kva = many.rows.map((r) => Number(/([\d.]+) kVA/.exec(r.value ?? '')?.[1] ?? 0));
    expect(kva).toEqual([...kva].sort((x, y) => y - x));
    expect(answerQuestion(fixture, run, { tool: 'load_demand', panel: 'NOPE-1' }).title).toBe('No panel NOPE-1.');
    const df = answerQuestion(fixture, run, { tool: 'load_demand', panel: board, diversity: true });
    expect(df.rows[0].label).toBe('Board demand factor');
  });

  it('answers connected load and power factor from the board and project figures', () => {
    const board = fixture.boards[0];
    const summary = projectSummaryOf(fixture, run);
    const proj = answerQuestion(fixture, run, { tool: 'load_demand', measure: 'connected' });
    expect(proj.rows).toEqual([{ label: 'Connected load', value: `${Math.round(summary.connectedKw! * 100) / 100} kW` }]);
    const pf = answerQuestion(fixture, run, { tool: 'load_demand', measure: 'powerFactor' });
    expect(pf.rows[0].label).toBe('Power factor');
    expect(Number(pf.rows[0].value)).toBeCloseTo(summary.powerFactor!, 2);
    const one = answerQuestion(fixture, run, { tool: 'load_demand', panel: board.id, measure: 'connected' });
    expect(one.rows[0].label).toBe('Connected load');
    const many = answerQuestion(fixture, run, { tool: 'load_demand', boardType: 'DB', measure: 'connected' });
    const kw = many.rows.map((row) => Number(/([\d.]+) kW/.exec(row.value ?? '')?.[1] ?? 0));
    expect(kw).toEqual([...kw].sort((x, y) => y - x));
    const low = answerQuestion(fixture, run, { tool: 'load_demand', boardType: 'DB', measure: 'powerFactor' });
    const factors = low.rows.map((row) => Number(row.value));
    expect(factors).toEqual([...factors].sort((x, y) => x - y));
    expect(answerQuestion(fixture, run, { tool: 'load_demand', panel: 'NOPE-1', measure: 'powerFactor' }).title).toBe('No panel NOPE-1.');
  });

  it('caps rows at maxRows and sets more to the remainder', () => {
    const ans = answerQuestion(fixture, run, asQuestion('list panels'), { maxRows: 2 });
    expect(ans.rows).toHaveLength(2);
    expect(ans.more).toBe(fixture.boards.length - 2);
  });
});

describe('answerQuestion on sampleProject', () => {
  const sampleRun = runCalculations(sampleProject);

  it('traces feed chain for DB-GF1 without mangling tag', () => {
    const ans = answerQuestion(sampleProject, sampleRun, asQuestion('what feeds DB-GF1?'));
    expect(ans.rows.map((r) => r.go?.panel)).toEqual(['DB-GF1', 'SMDB-GF', 'MDB-1']);
  });

  it('answers panel circuit questions via get_panel for SMDB-GF, DB-GF1 and SMDB-FF', () => {
    for (const [text, panel] of [
      ['show circuits of SMDB-GF', 'SMDB-GF'],
      ['circuits on DB-GF1', 'DB-GF1'],
      ['circuits in SMDB-FF', 'SMDB-FF'],
    ] as const) {
      const q = asQuestion(text);
      expect(q).toEqual({ tool: 'get_panel', panel });
      const ans = answerQuestion(sampleProject, sampleRun, q);
      expect(ans.rows.length).toBeGreaterThan(0);
      expect(ans.rows.every((r) => r.go?.panel === panel && r.go?.circuit)).toBe(true);
    }
  });

  it('matches level filters against boardLocation and tag when panels have no level', () => {
    const gfDbs = answerQuestion(sampleProject, sampleRun, asQuestion('which DBs are on the ground floor?'));
    expect(gfDbs.rows.map((r) => r.go?.panel)).toEqual(['DB-GF1']);

    const ffBoards = answerQuestion(sampleProject, sampleRun, asQuestion('boards on the first floor'));
    expect(ffBoards.rows.map((r) => r.go?.panel)).toEqual(['SMDB-FF']);
  });

  it('shows To check count row when what is failing? has no failures', () => {
    const expectedCheck = projectSummaryOf(sampleProject, sampleRun).todo.check;
    const ans = answerQuestion(sampleProject, sampleRun, asQuestion('what is failing?'));
    expect(ans.title).toBe('No failing checks');
    expect(ans.note).toBeUndefined();
    expect(ans.rows).toEqual([{ label: 'To check', value: String(expectedCheck) }]);
    expect(ans.more).toBe(0);
  });

  it('handles anything to check / what needs checking / any warnings', () => {
    for (const text of ['anything to check', 'what needs checking', 'any warnings']) {
      const q = asQuestion(text);
      expect(q).toEqual({ tool: 'run_checks', failing: false });
      const ans = answerQuestion(sampleProject, sampleRun, q);
      expect(ans.title).toContain('0 failing');
    }
  });
});

describe('resolveGoto', () => {
  const items: GoItem[] = [
    { id: 'panel:MDB-1', label: 'MDB-1', hint: 'Main Distribution Board', group: 'Panels' },
    { id: 'panel:DB-03', label: 'DB-03', hint: 'First floor distribution board', group: 'Panels' },
    { id: 'sched:DB-03', label: 'DB-03 load schedule', hint: 'First floor DB', group: 'Schedule' },
    { id: 'view:sld', label: 'Single line diagram', hint: 'SLD view', group: 'Views' },
    { id: 'view:boq', label: 'Bill of quantities', hint: 'BOQ', group: 'Views' },
    { id: 'view:cad-gf', label: 'Ground floor plan', hint: 'GF', group: 'CAD drawings' },
    { id: 'view:cad-1f', label: 'First floor plan', hint: '1F', group: 'CAD drawings' },
    { id: 'tool:cable', label: 'Cable sizing calculator', hint: 'Quick calc', group: 'Tools' },
  ];

  it('picks a single best match for panel, view, and panel+view', () => {
    const byPanel = resolveGoto(asGoto('open MDB-1'), items);
    expect(byPanel).toEqual({ pick: items[0] });

    const byView = resolveGoto(asGoto('open single line diagram'), items);
    expect(byView).toEqual({ pick: items[3] });

    const byBoth = resolveGoto(asGoto('open DB-03 schedule'), items);
    expect(byBoth).toEqual({ pick: items[2] });
  });

  it('opens the main page of a view directly when only the view is named', () => {
    const pages: GoItem[] = [
      { id: 'c:Export the SLD…', label: 'Export the SLD…', hint: 'PDF DXF SVG', group: 'Commands' },
      { id: 'p:design', label: 'Design (SLD)', group: 'Pages' },
      { id: 'p:load-schedule', label: 'Load schedule', group: 'Pages' },
      { id: 'p:cable-schedule', label: 'Cable schedule', group: 'Pages' },
      { id: 'p:equipment', label: 'Equipment schedule', group: 'Pages' },
    ];
    expect(resolveGoto(asGoto('open the load schedule'), pages)).toEqual({ pick: pages[2] });
    expect(resolveGoto(asGoto('open the SLD'), pages)).toEqual({ pick: pages[1] });
    expect(resolveGoto(asGoto('open the cable schedule'), pages)).toEqual({ pick: pages[3] });
    expect(resolveGoto(asGoto('open the equipment schedule'), pages)).toEqual({ pick: pages[4] });
  });

  it('returns choices when 2 to 8 items tie equally', () => {
    const res = resolveGoto(asGoto('open floor plan'), items);
    expect('choices' in res).toBe(true);
    if ('choices' in res) {
      expect(res.choices.map((c) => c.id)).toEqual(['view:cad-gf', 'view:cad-1f']);
    }
  });

  it('falls back to matching all words like filterCommands', () => {
    const res = resolveGoto(asGoto('open cable sizing'), items);
    expect(res).toEqual({ pick: items[7] });
  });

  it('returns none with Search ⌘K hint when nothing matches', () => {
    const res = resolveGoto(asGoto('open DB-09'), items);
    expect(res).toEqual({ none: 'Nothing called DB-09. Try Search ⌘K.' });
  });
});
