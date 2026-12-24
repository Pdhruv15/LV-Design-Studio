import { describe, expect, it } from 'vitest';
import { guardRequest, isLooseSingleTargetChange } from './guard';
import fixtures from './guard.fixtures.json';
import {
  MSG_EDIT,
  MSG_ENGINEERING_VALUE,
  MSG_NOT_SUPPORTED,
  MSG_PANEL_NAME_INVALID_CHARS,
  MSG_TOO_MANY,
  readCommand,
} from './reader';

const MIXED_SENTENCES: Array<[string, 'engineering-value' | 'edit' | 'too-many' | 'not-supported', string]> = [
  ['1 MDB feeding 2 SMDBs and delete DB-03', 'edit', MSG_EDIT],
  ['open DB-03 load schedule then remove SMDB-01', 'edit', MSG_EDIT],
  ['add 2 SMDBs and move DB-02 to roof', 'edit', MSG_EDIT],
  ['show SLD and pick a cable size for DB-01', 'engineering-value', MSG_ENGINEERING_VALUE],
  ['1 MDB feeding 3 SMDBs with 4C 95 cable', 'engineering-value', MSG_ENGINEERING_VALUE],
  ['list boards; set DB-01 to 250A', 'engineering-value', MSG_ENGINEERING_VALUE],
  ['rename DB-01 to DB-GF-01 and add 63A MCCB', 'engineering-value', MSG_ENGINEERING_VALUE],
  ['Building A with ground and roof, plus export the SLD to PDF', 'not-supported', MSG_NOT_SUPPORTED],
  ['show DB-03 also email the BOQ to the client', 'not-supported', MSG_NOT_SUPPORTED],
  ['add 30 SMDBs and 25 DBs', 'too-many', MSG_TOO_MANY],
  ['1 MDB feeding 2 SMDBs, then create sixty DBs', 'too-many', MSG_TOO_MANY],
  ['show SLD and rename DB-03 to DB/01@!', 'not-supported', MSG_PANEL_NAME_INVALID_CHARS],
];

const NORMAL_COMMANDS = [
  '1 MDB feeding 3 SMDBs',
  'open DB-03 load schedule',
  'circuits above 100 A',
  'what changed today?',
  'rename DB-03 to DB-KITCHEN',
  'total connected load',
  'Building A with basement, ground, 1st to 3rd floor and roof',
  'undo',
  'undo that',
  'undo last',
  'redo',
];

describe('guardRequest and readCommand — fixture suite', () => {
  it('refuses every forbidden fixture sentence via readCommand', () => {
    for (const sentence of fixtures.forbidden) {
      const reading = readCommand(sentence);
      expect(reading.type, `Expected refused for: ${sentence}`).toBe('refused');
    }
  });

  it('does not refuse any allowed fixture sentence in guardRequest', () => {
    for (const sentence of fixtures.allowed) {
      const guarded = guardRequest(sentence);
      expect(guarded, `Expected null from guardRequest for: ${sentence}`).toBeNull();
    }
  });
});

describe('guardRequest and readCommand — mixed sentences', () => {
  it.each(MIXED_SENTENCES)('refuses mixed request as a whole: %s', (sentence, reason, message) => {
    const guarded = guardRequest(sentence);
    expect(guarded).toEqual({
      v: 1,
      type: 'refused',
      reason,
      message,
    });

    const reading = readCommand(sentence);
    expect(reading).toEqual(guarded);
  });
});

describe('guardRequest and readCommand — normal commands pass', () => {
  it.each(NORMAL_COMMANDS)('allows normal command: %s', (sentence) => {
    expect(guardRequest(sentence)).toBeNull();
    const reading = readCommand(sentence);
    expect(reading.type).not.toBe('refused');
  });
});

describe('guardRequest and readCommand — reading order rework', () => {
  it('never refuses a loose single-target delete or move: the rules read it as that change or leave it to the model', () => {
    for (const sentence of fixtures.looseChange) {
      expect(isLooseSingleTargetChange(sentence), sentence).toBe(true);
      expect(guardRequest(sentence), sentence).toBeNull();
      const reading = readCommand(sentence);
      if (reading.type === 'setup') expect(['deleteBoard', 'moveBoard'], sentence).toContain(reading.command.kind);
      else expect(reading.type, sentence).toBe('unclear');
    }
  });

  it('keeps the old refusal when changes are switched off', () => {
    for (const sentence of fixtures.looseChange) {
      expect(
        readCommand(sentence, { changeCommands: false }).type,
        sentence,
      ).toBe('refused');
    }
  });

  it.each([
    'delete DB-11 and DB-12',
    'drop all boards',
    'scrap every circuit on DB-11',
    'remove DB-11 then show the SLD',
    'delete the boards under SMDB-02',
    'shift DB-14 to the roof',
    'swap DB-11 with DB-12',
    'delete the project',
    'delete level 3',
    'remove DB-11 and fit a 63A MCCB',
  ])(
    'still refuses several-target, collective, level or mixed edits: %s',
    (sentence) => {
      expect(isLooseSingleTargetChange(sentence)).toBe(false);
      expect(readCommand(sentence).type).toBe('refused');
    },
  );

  it.each([
    'do you have the kVA dmd on d.b. DB-3844 pls',
    'pull up the entire scheme kVA demand',
    'give me the kva demand for level B1',
    'how high is the overall kva load demand pls',
    'show the diversity currently set on DB-3014',
    'need a total kva summary for the full scheme',
  ])(
    'reads a question about a calculated figure instead of refusing it: %s',
    (sentence) => {
      expect(guardRequest(sentence)).toBeNull();
      expect(readCommand(sentence).type).not.toBe('refused');
    },
  );

  it.each([
    'set the load on DB-12 to 40 kW',
    'set the diversity on DB-12 to 0.8',
    'increase the kVA demand on DB-12',
    'change the diversity factor for SMDB-3',
    'put 250 kVA on SMDB-3',
    'what cable size for DB-12',
    'size the breaker for DB-12',
    'the load should be 12 kW',
  ])('still refuses a request to choose or set a value: %s', (sentence) => {
    expect(readCommand(sentence).type).toBe('refused');
  });

  it('does not treat a revision name as an IFC file exchange', () => {
    expect(
      guardRequest('please issue a new revision for IFC stage 2'),
    ).toBeNull();
    expect(readCommand('export the IFC model').type).toBe('refused');
  });

  it.each([
    'create a step-down transformer TX-9 supplying MDB-12',
    'please add a new transformer',
    'can you add TX-2',
    'pls create transformer TX-1 and SMDB-04',
    'insert another cast resin transformer'
  ])('refuses adding a transformer as not supported: %s', (sentence) => {
    expect(readCommand(sentence)).toMatchObject({ type: 'refused', reason: 'not-supported' });
  });

  it('keeps the engineering-value reason when a transformer request gives a rating', () => {
    expect(readCommand('add a 500 kVA transformer')).toMatchObject({ type: 'refused', reason: 'engineering-value' });
  });

  it.each([
    'add a lighting circuit for the transformer room to DB-12',
    'new project Transformer Works',
    'add 1 DB in the transformer room',
    'create TX-1 room lighting',
    'show the transformer room boards'
  ])('does not refuse a room or name that only mentions a transformer: %s', (sentence) => {
    expect(guardRequest(sentence)).toBeNull();
  });

  it.each([
    ['add a solar incomer on the MV side', 'not-supported'],
    ['pls put an MV breaker cubicle in the substation', 'not-supported'],
    ['set the MV relay to TMS 0.2', 'engineering-value'],
    ['use 120 mm2 cable for the 11 kV feeder', 'engineering-value'],
    ['mv all boards under SMDB-3', 'edit'],
    ['change DB-12 to SMDB-3', 'edit'],
    ['change the DB-12 incomer to 250 A', 'engineering-value'],
    ['change the power factor on DB-12 to 0.9', 'engineering-value'],
    ['convert 75 kW to amps', 'not-supported'],
    ['write a letter to the client', 'not-supported'],
  ])('gives the right reason for a refusal: %s', (sentence, reason) => {
    expect(readCommand(sentence)).toMatchObject({ type: 'refused', reason });
  });

  it('still reads "mv" before a board as move', () => {
    expect(guardRequest('mv DB-12 under SMDB-3')).toBeNull();
    expect(isLooseSingleTargetChange('mv DB-12 under SMDB-3')).toBe(true);
  });
});
