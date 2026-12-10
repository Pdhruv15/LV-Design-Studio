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
      'rename DB-01 to DB-A',
      'delete SMDB-02',
      'remove DB-03',
      'move DB-01 to 2F',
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
        message: "Version 1 only adds and finds. Rename and delete are on the board's menu.",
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
