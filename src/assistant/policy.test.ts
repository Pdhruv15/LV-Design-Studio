import { describe, expect, it } from 'vitest';
import { checkCommand, policyOf } from './policy';
import { readCommand, type SetupCommand } from './reader';

function commandOf(text: string): SetupCommand {
  const r = readCommand(text);
  if (r.type !== 'setup') throw new Error(`not a setup command: ${text} → ${r.type}`);
  return r.command;
}

describe('command policy', () => {
  it('passes what the reader makes from a typed sentence, unchanged', () => {
    for (const text of ['1 MDB feeding 3 SMDBs', 'rename SMDB-01 to SMDB-GF']) {
      const command = commandOf(text);
      const res = checkCommand(command);
      expect(res.ok).toBe(true);
      if (res.ok) expect(res.command).toEqual(command);
    }
  });

  it('one confirmation to create, two to change what exists', () => {
    expect(policyOf({ kind: 'boards', groups: [{ type: 'MDB', count: 1, basis: 'total' }] })).toEqual({ effect: 'create', confirmations: 1 });
    expect(policyOf({ kind: 'building', name: 'Tower A', levels: ['GF'] }).confirmations).toBe(1);
    expect(policyOf({ kind: 'jobFolder', template: 'villa' }).confirmations).toBe(1);
    expect(policyOf({ kind: 'rename', mode: 'one', from: 'DB-1', to: 'DB-GF' })).toEqual({ effect: 'change', confirmations: 2 });
    expect(policyOf({ kind: 'projectDetails', name: 'Villa 12' }).confirmations).toBe(2);
  });

  it('refuses a shape the app does not take, including engineering values', () => {
    expect(checkCommand({ kind: 'delete', panel: 'DB-1' }).ok).toBe(false);
    expect(checkCommand({ kind: 'boards', groups: [{ type: 'MDB', count: 1, basis: 'total', ratingA: 1600 }] }).ok).toBe(false);
    expect(checkCommand({ kind: 'boards', groups: [{ type: 'XYZ', count: 1, basis: 'total' }] }).ok).toBe(false);
    expect(checkCommand({ kind: 'boards', groups: [{ type: 'DB', count: 0, basis: 'total' }] }).ok).toBe(false);
    expect(checkCommand('1 MDB').ok).toBe(false);
    expect(checkCommand(null).ok).toBe(false);
  });

  it('keeps the board limit across groups', () => {
    const many = { kind: 'boards', groups: [{ type: 'SMDB', count: 30, basis: 'total' }, { type: 'DB', count: 30, basis: 'total' }] };
    const res = checkCommand(many);
    expect(res).toEqual({ ok: false, message: 'Too many boards (limit is 50). Split this into smaller steps.' });
    expect(checkCommand(many, 100).ok).toBe(true);
  });

  it('applies the panel name rules to a single rename', () => {
    expect(checkCommand({ kind: 'rename', mode: 'one', from: 'DB-1', to: 'x'.repeat(41) })).toMatchObject({ ok: false, message: expect.stringMatching(/at most 40/) });
    expect(checkCommand({ kind: 'rename', mode: 'one', from: 'DB-1', to: 'DB/1' })).toMatchObject({ ok: false, message: expect.stringMatching(/letters, digits/) });
    const res = checkCommand({ kind: 'rename', mode: 'one', from: 'DB-1', to: ' db-gf ' });
    expect(res.ok && res.command).toEqual({ kind: 'rename', mode: 'one', from: 'DB-1', to: 'DB-GF' });
  });
});
