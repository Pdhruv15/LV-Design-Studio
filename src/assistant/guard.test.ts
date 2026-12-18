import { describe, expect, it } from 'vitest';
import { guardRequest } from './guard';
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
