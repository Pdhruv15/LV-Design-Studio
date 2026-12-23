import { describe, expect, it } from 'vitest';
import { readCommand, READING_VERSION, type Reading } from './reader';
import { BOARD_TERMS, LEVEL_TERMS, normalizeBoardTag } from './terms';

function assertValidReading(r: Reading): void {
  expect(r.v).toBe(READING_VERSION);
  expect(r.v).toBe(1);
  expect(JSON.parse(JSON.stringify(r))).toEqual(r);
}

describe('readCommand — contract and safety', () => {
  it('never throws on adversarial or empty inputs and always returns v:1 JSON-safe objects', () => {
    const weirdInputs = [
      '',
      '   ',
      '\n\n\n',
      'a'.repeat(10000),
      '1 MDB '.repeat(2000),
      '⚡🔌🏢💡',
      '!@#$%^&*()_+{}|:"<>?~`-=[]\\;\',./',
      '1234567890',
      '0',
      '-42',
    ];
    for (const input of weirdInputs) {
      const r = readCommand(input);
      assertValidReading(r);
      expect(r.type).toBe('unclear');
    }
  });

  it('reads only the first line and ignores text after the first newline', () => {
    const r = readCommand('1 MDB feeding 2 SMDBs\ndelete MDB-01\n1600A MCCB');
    assertValidReading(r);
    expect(r).toEqual({
      v: 1,
      type: 'setup',
      command: {
        kind: 'boards',
        groups: [
          { type: 'MDB', count: 1, basis: 'total' },
          { type: 'SMDB', count: 2, basis: 'total', under: 'MDB' },
        ],
      },
    });
  });

  it('exports BOARD_TERMS and LEVEL_TERMS', () => {
    expect(BOARD_TERMS['mdb']).toBe('MDB');
    expect(BOARD_TERMS['tpn db']).toBe('DB');
    expect(BOARD_TERMS['spn db']).toBe('DB');
    expect(BOARD_TERMS['motor control centre']).toBe('MCC');
    expect(BOARD_TERMS['motor control center']).toBe('MCC');
    expect(LEVEL_TERMS['basement']).toBe('B1');
    expect(LEVEL_TERMS['ground']).toBe('GF');
    expect(LEVEL_TERMS['ff']).toBe('1F');
    expect(LEVEL_TERMS['sf']).toBe('2F');
    expect(LEVEL_TERMS['40f']).toBe('40F');
    expect(LEVEL_TERMS['urf']).toBe('URF');
  });

  it('normalizes bare board tags while preserving prefixed hyphenated tags', () => {
    expect(normalizeBoardTag('DB-GF1')).toBe('DB-GF1');
    expect(normalizeBoardTag('db-gf1')).toBe('DB-GF1');
    expect(normalizeBoardTag('SMDB-FF')).toBe('SMDB-FF');
    expect(normalizeBoardTag('SMDB-GF')).toBe('SMDB-GF');
    expect(normalizeBoardTag('MDB-1')).toBe('MDB-1');
    expect(normalizeBoardTag('MCC-1')).toBe('MCC-1');
    expect(normalizeBoardTag('DB-L1-02')).toBe('DB-L1-02');
    expect(normalizeBoardTag('db 3')).toBe('DB-03');
    expect(normalizeBoardTag('DB3')).toBe('DB-03');
    expect(normalizeBoardTag('smdb2')).toBe('SMDB-02');
  });
});

describe('readCommand — rules 1 & 2 (numbers, plurals, extraTerms)', () => {
  it('handles case, extra spaces, number words, and plural/possessive forms', () => {
    const r = readCommand("   THREE   SMDB's   and   twenty   DBs  ");
    assertValidReading(r);
    expect(r).toEqual({
      v: 1,
      type: 'setup',
      command: {
        kind: 'boards',
        groups: [
          { type: 'SMDB', count: 3, basis: 'total' },
          { type: 'DB', count: 20, basis: 'total', under: 'SMDB' },
        ],
      },
    });
  });

  it('supports opts.extraTerms case-insensitively and overrides built-ins', () => {
    const r1 = readCommand('2 LPBs under SMDB-01', { extraTerms: { lpb: 'DB' } });
    assertValidReading(r1);
    expect(r1).toEqual({
      v: 1,
      type: 'setup',
      command: {
        kind: 'boards',
        groups: [{ type: 'DB', count: 2, basis: 'total', under: 'SMDB-01' }],
      },
    });

    // Override built-in "main board" to EMDB
    const r2 = readCommand('1 Main Board', { extraTerms: { 'MAIN BOARD': 'EMDB' } });
    assertValidReading(r2);
    expect(r2).toEqual({
      v: 1,
      type: 'setup',
      command: {
        kind: 'boards',
        groups: [{ type: 'EMDB', count: 1, basis: 'total' }],
      },
    });
  });
});

describe('readCommand — rule 4 (maxBoards)', () => {
  it('refuses when total board count exceeds default 50 and names the limit', () => {
    const r = readCommand('1 MDB feeding 50 SMDBs');
    assertValidReading(r);
    expect(r.type).toBe('refused');
    if (r.type === 'refused') {
      expect(r.reason).toBe('too-many');
      expect(r.message).toContain('50');
    }
  });

  it('respects custom maxBoards and counts floor/parent group counts once', () => {
    const ok = readCommand('2 DBs per floor, ground to roof', { maxBoards: 2 });
    assertValidReading(ok);
    expect(ok.type).toBe('setup');

    const refused = readCommand('3 DBs per SMDB', { maxBoards: 2 });
    assertValidReading(refused);
    expect(refused.type).toBe('refused');
    if (refused.type === 'refused') {
      expect(refused.reason).toBe('too-many');
      expect(refused.message).toContain('2');
    }
  });
});

describe('readCommand — rules 5 & 6 (refusals vs questions)', () => {
  it('refuses engineering values with the exact message', () => {
    const samples = [
      '1600A MDB',
      'set MDB to 1600 A',
      'add 4C 95 cable',
      'use 95 mm² cable',
      '95mm2 feeder',
      '25 sqmm',
      '100A MCCB',
      'MCB 32A',
      'add 50 kW load',
      '250 kVA transformer',
      'load of 120',
    ];
    for (const s of samples) {
      const r = readCommand(s);
      assertValidReading(r);
      expect(r).toEqual({
        v: 1,
        type: 'refused',
        reason: 'engineering-value',
        message:
          "I don't choose ratings, cable sizes, breakers or loads. Enter them on the board or circuit.",
      });
    }
  });

  it('does not refuse filtered questions that contain amps or percentages', () => {
    const r = readCommand('circuits above 100 A');
    assertValidReading(r);
    expect(r).toEqual({
      v: 1,
      type: 'question',
      question: {
        tool: 'circuit_results',
        filter: { field: 'currentA', op: '>', value: 100 },
      },
    });
  });

  it('refuses edit verbs with the exact message, while allowing change-history questions', () => {
    const edits = [
      'delete SMDB-02 and SMDB-03',
      'remove DB-03 and DB-04',
      'move DB-01 to 2F',
      'move DB-03 and DB-04 under SMDB-02',
      'change MDB-01',
      'replace DB-02',
      'swap SMDB-01 and SMDB-02',
      'resize DB-01',
    ];
    for (const s of edits) {
      const r = readCommand(s);
      assertValidReading(r);
      expect(r).toEqual({
        v: 1,
        type: 'refused',
        reason: 'edit',
        message: "I can rename panels (by level, renumber, or one name). Delete and move are on the board's menu.",
      });
    }

    const q = readCommand('what changed today?');
    assertValidReading(q);
    expect(q).toEqual({
      v: 1,
      type: 'question',
      question: { tool: 'list_changes', since: 'today' },
    });
  });
});

describe('readCommand — rules 7, 8, 9, 10 (setup commands)', () => {
  it('flags ambiguous DB parent when multiple candidate parents exist in the same line', () => {
    const r = readCommand('1 MDB, 2 SMDBs and 4 DBs');
    assertValidReading(r);
    expect(r).toEqual({
      v: 1,
      type: 'unclear',
      ask: 'Which board feeds the DBs?',
    });
  });

  it('rejects zero and fractional board counts as unclear', () => {
    for (const s of ['0 DBs', 'zero SMDBs', '1.5 DBs', '1/2 MDB']) {
      const r = readCommand(s);
      assertValidReading(r);
      expect(r.type).toBe('unclear');
    }
  });

  it('caps project detail values at 120 characters and strips trailing punctuation', () => {
    const longName = 'A'.repeat(150);
    const r = readCommand(`New project ${longName}, owner Mr Ahmed.`);
    assertValidReading(r);
    expect(r.type).toBe('setup');
    if (r.type === 'setup' && r.command.kind === 'projectDetails') {
      expect(r.command.name?.length).toBe(120);
      expect(r.command.owner).toBe('Mr Ahmed');
    }
  });

  it('names the unknown level word in building setup', () => {
    const r = readCommand('Building A with ground, attic and roof');
    assertValidReading(r);
    expect(r.type).toBe('unclear');
    if (r.type === 'unclear') {
      expect(r.ask).toContain('attic');
    }
  });

  it('parses job folder template', () => {
    const r = readCommand('make the job folder from the Villa template');
    assertValidReading(r);
    expect(r).toEqual({
      v: 1,
      type: 'setup',
      command: { kind: 'jobFolder', template: 'Villa' },
    });
  });

  it('expands level ranges in building setup and handles basement', () => {
    for (const s of [
      'Building A with basement, ground, 1st to 3rd floor and roof',
      'Building A with basement, ground, 1F to 3F and roof',
      'Building A with basement, ground, floors 1 to 3 and roof',
      'Building A with basement, ground, first to third floor and roof',
    ]) {
      const r = readCommand(s);
      assertValidReading(r);
      expect(r).toEqual({
        v: 1,
        type: 'setup',
        command: {
          kind: 'building',
          name: 'Building A',
          levels: ['B1', 'GF', '1F', '2F', '3F', 'RF'],
        },
      });
    }
  });

  it('parses natural job folder phrasings without catching unrelated sentences', () => {
    const cases: [string, string][] = [
      ['use the villa job folder', 'villa'],
      ['use the contractor folder template', 'contractor'],
      ['job folder: villa', 'villa'],
      ['villa job folder', 'villa'],
      ['set up the job folder as consultant', 'consultant'],
    ];
    for (const [input, template] of cases) {
      const r = readCommand(input);
      assertValidReading(r);
      expect(r).toEqual({
        v: 1,
        type: 'setup',
        command: { kind: 'jobFolder', template },
      });
    }

    const unrelated = readCommand('use the villa template');
    assertValidReading(unrelated);
    expect(unrelated.type).toBe('unclear');
  });
});

describe('readCommand — rules 11, 12, 13 (goto, questions, fallback)', () => {
  it('normalises board tags in goto and strips stop words', () => {
    const r1 = readCommand('open db 3 load schedule');
    assertValidReading(r1);
    expect(r1).toEqual({
      v: 1,
      type: 'goto',
      panel: 'DB-03',
      view: 'schedule',
      words: [],
    });

    const r2 = readCommand('take me to smdb2');
    assertValidReading(r2);
    expect(r2).toEqual({
      v: 1,
      type: 'goto',
      panel: 'SMDB-02',
      words: [],
    });

    const r3 = readCommand('show DB-101A');
    assertValidReading(r3);
    expect(r3).toEqual({
      v: 1,
      type: 'goto',
      panel: 'DB-101A',
      words: [],
    });
  });

  it('keeps filler words out of goto words', () => {
    const cases: Array<[string, string, string]> = [
      ['Pull up EDB-09 schedule', 'EDB-09', 'schedule'],
      ['Switch to MCC-03 load schedule please', 'MCC-03', 'schedule'],
      ["can u pull up DB-33's schedule", 'DB-33', 'schedule'],
      ['pls take me to DB-19 sld', 'DB-19', 'sld'],
      ['Show me SMDB-06 on the CAD layout', 'SMDB-06', 'cad'],
      ['Show me the panel schedule for EMDB-02', 'EMDB-02', 'schedule'],
    ];
    for (const [text, panel, view] of cases) {
      const r = readCommand(text);
      assertValidReading(r);
      expect(r, text).toEqual({ v: 1, type: 'goto', panel, view, words: [] });
    }
  });

  it.each([
    ['re-route DB-12 so it is fed from SMDB-3', 'DB-12', 'SMDB-3'],
    ['shift EDB-7 onto the EMDB-1 rising main', 'EDB-7', 'EMDB-1'],
    ['please relocate board DB-12 to tap off MDB-2', 'DB-12', 'MDB-2'],
    ['could you transfer DB-12 to be fed by SMDB-3?', 'DB-12', 'SMDB-3'],
    ['re-feed DB 12 from SMDB-3 instead', 'DB-12', 'SMDB-3'],
    ["switch DB-12's supply over to SMDB-3", 'DB-12', 'SMDB-3'],
  ])('reads one board moved under another: %s', (text, panel, to) => {
    expect(readCommand(text)).toEqual({ v: 1, type: 'setup', command: { kind: 'moveBoard', panel, to } });
  });

  it.each([
    'move DB-12 from SMDB-3',
    'shift DB-12 off SMDB-3',
    'reconnect DB-12 from SMDB-3',
    'move DB-12 and DB-13 under SMDB-3',
    'shift all DBs onto SMDB-3',
    'move DB-12 from SMDB-3 to SMDB-4',
    'supply DB-12 downstream of SMDB-3',
    'tap DB-12 off SMDB-3',
  ])('does not guess a move when the new parent is not plain: %s', (text) => {
    expect(readCommand(text)).not.toMatchObject({ command: { kind: 'moveBoard' } });
  });

  it.each([
    ['switch to the one-line schematic', 'sld'],
    ['please go ahead and open up the main single line view', 'sld'],
    ['open the circuit schedule', 'schedule'],
    ['bring up the DB schedule table please', 'schedule'],
    ['go to b.o.q screen', 'boq'],
    ['head over to the 2D CAD plan', 'cad'],
    ['navigate to the tender bill of quantities', 'boq'],
    ['show me the materials takeoff sheet', 'boq'],
    ['jump to project documents', 'documents'],
    ['take me to the application settings page', 'settings'],
  ])('reads a screen asked for by its trade name only: %s', (text, view) => {
    expect(readCommand(text)).toEqual({ v: 1, type: 'goto', words: [], view });
  });

  it('leaves the names of the app\'s own pages and named places alone', () => {
    expect(readCommand('open the riser diagram')).toMatchObject({ type: 'goto', words: ['riser', 'diagram'] });
    expect(readCommand('open the equipment schedule')).toMatchObject({ type: 'goto', words: ['equipment'] });
    expect(readCommand('open the drawing register')).toMatchObject({ type: 'goto', words: ['register'] });
    expect(readCommand('open the cable schedule')).toMatchObject({ type: 'goto', words: ['cable'] });
    expect(readCommand('open the plant room load schedule')).toMatchObject({ type: 'goto', words: ['plant', 'room'] });
  });

  it('does not read an article before a number as a board', () => {
    expect(readCommand('open the 2D CAD drawing')).toEqual({ v: 1, type: 'goto', words: [], view: 'cad' });
    expect(readCommand('open the 2D drawing of the lobby')).not.toHaveProperty('panel');
  });

  it('keeps a place name when filler is around it', () => {
    const r = readCommand("take me to Millrace Plantroom's single line diagram");
    assertValidReading(r);
    expect(r).toEqual({ v: 1, type: 'goto', view: 'sld', words: ['millrace', 'plantroom'] });
  });

  it('returns the exact default unclear prompt for unrecognised input', () => {
    const r = readCommand('hello there friend');
    assertValidReading(r);
    expect(r).toEqual({
      v: 1,
      type: 'unclear',
      ask: 'I can set up boards, levels, project details and the job folder, or find boards, schedules and results. Try: 1 MDB feeding 3 SMDBs.',
    });
  });
});

describe('readCommand — safe rename commands', () => {
  it('parses byLevel rename forms with optional types, level, building, and extraTerms', () => {
    expect(readCommand('rename panels by level')).toEqual({
      v: 1,
      type: 'setup',
      command: { kind: 'rename', mode: 'byLevel' },
    });
    expect(readCommand('name the boards by floor')).toEqual({
      v: 1,
      type: 'setup',
      command: { kind: 'rename', mode: 'byLevel' },
    });
    expect(readCommand('rename SMDBs by level')).toEqual({
      v: 1,
      type: 'setup',
      command: { kind: 'rename', mode: 'byLevel', types: ['SMDB'] },
    });
    expect(readCommand('rename DBs on L3 by level')).toEqual({
      v: 1,
      type: 'setup',
      command: { kind: 'rename', mode: 'byLevel', types: ['DB'], level: '3F' },
    });
    expect(readCommand('rename all DBs in Building A by level')).toEqual({
      v: 1,
      type: 'setup',
      command: { kind: 'rename', mode: 'byLevel', types: ['DB'], building: 'Building A' },
    });
    expect(readCommand('rename LPBs by level', { extraTerms: { lpb: 'DB' } })).toEqual({
      v: 1,
      type: 'setup',
      command: { kind: 'rename', mode: 'byLevel', types: ['DB'] },
    });
  });

  it('parses renumber forms and asks when type is missing or multiple', () => {
    expect(readCommand('renumber SMDBs')).toEqual({
      v: 1,
      type: 'setup',
      command: { kind: 'rename', mode: 'number', type: 'SMDB', start: 1 },
    });
    expect(readCommand('renumber DBs from 1')).toEqual({
      v: 1,
      type: 'setup',
      command: { kind: 'rename', mode: 'number', type: 'DB', start: 1 },
    });
    expect(readCommand('number the SMDBs from 5')).toEqual({
      v: 1,
      type: 'setup',
      command: { kind: 'rename', mode: 'number', type: 'SMDB', start: 5 },
    });

    const missingType = readCommand('renumber panels');
    assertValidReading(missingType);
    expect(missingType.type).toBe('unclear');

    const multiType = readCommand('renumber SMDBs and DBs');
    assertValidReading(multiType);
    expect(multiType.type).toBe('unclear');
  });

  it('parses single-panel rename forms and does not trigger engineering-value refusal', () => {
    expect(readCommand('rename DB-03 to DB-KITCHEN')).toEqual({
      v: 1,
      type: 'setup',
      command: { kind: 'rename', mode: 'one', from: 'DB-03', to: 'DB-KITCHEN' },
    });
    expect(readCommand('rename DB-03 as DB-GF-01')).toEqual({
      v: 1,
      type: 'setup',
      command: { kind: 'rename', mode: 'one', from: 'DB-03', to: 'DB-GF-01' },
    });
    expect(readCommand('call db 3 DB-GF-01')).toEqual({
      v: 1,
      type: 'setup',
      command: { kind: 'rename', mode: 'one', from: 'DB-03', to: 'DB-GF-01' },
    });
    expect(readCommand('rename DB-95 to DB-95A')).toEqual({
      v: 1,
      type: 'setup',
      command: { kind: 'rename', mode: 'one', from: 'DB-95', to: 'DB-95A' },
    });
  });

  it('handles missing target and refuses invalid characters or overly long names', () => {
    const missing = readCommand('rename DB-03 to');
    assertValidReading(missing);
    expect(missing.type).toBe('unclear');

    const badChar = readCommand('rename DB-03 to DB/01@!');
    assertValidReading(badChar);
    expect(badChar.type).toBe('refused');

    const tooLong = readCommand(`rename DB-03 to ${'A'.repeat(41)}`);
    assertValidReading(tooLong);
    expect(tooLong.type).toBe('refused');
  });
});

describe('rename: emergency boards', () => {
  it('reads "emergency boards" as the three emergency types', () => {
    const r = readCommand('rename emergency boards by level');
    expect(r).toEqual({ v: 1, type: 'setup', command: { kind: 'rename', mode: 'byLevel', types: ['EMDB', 'ESMDB', 'EDB'] } });
  });
});

describe('board lists by feed and type', () => {
  const list = (question: object) => ({ v: 1, type: 'question', question: { tool: 'list_panels', ...question } });

  it.each([
    ['which boards are fed from MDB-520', { fedFrom: 'MDB-520' }],
    ['show all DBs supplied by riser panel MDB-520', { boardType: 'DB', fedFrom: 'MDB-520' }],
    ['list every sub-board tapped off the MDB 615 busbar', { fedFrom: 'MDB-615' }],
    ['which downstream SMDBs hang off MDB-410', { boardType: 'SMDB', fedFrom: 'MDB-410' }],
    ['what is fed by smdb 34', { fedFrom: 'SMDB-34' }],
    ['which DB panels exist in this job', { boardType: 'DB' }],
    ['what feeds DB-03', { feeds: 'DB-03' }],
    ['upstream of DB-03', { feeds: 'DB-03' }],
  ])('%s', (sentence, question) => {
    expect(readCommand(sentence)).toEqual(list(question));
  });

  it.each(['what is MDB 22 fed by', 'which circuits are fed from SMDB-1', 'which boards are fed from MDB-1 and MDB-2', 'show DBs under 80% loading'])(
    'does not read "%s" as the boards below one board',
    (sentence) => {
      expect(JSON.stringify(readCommand(sentence))).not.toContain('fedFrom');
    },
  );
});
