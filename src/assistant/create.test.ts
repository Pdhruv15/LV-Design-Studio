import { describe, expect, it } from 'vitest';
import type { Project } from '../types';
import { checkCommand, policyOf } from './policy';
import { readCommand, type SetupCommand } from './reader';
import { previewSetup } from './setup';

function project(): Project {
  return {
    name: 'P', voltageV: 415, frequencyHz: 50, ambientC: 45, vdLimitPct: 4, updatedAt: '2026-01-01T00:00:00.000Z',
    boards: [
      { id: 'MDB-01', name: 'MDB-01', kind: 'MDB' },
      { id: 'SMDB-01', name: 'SMDB-01', kind: 'SMDB', upstreamId: 'MDB-01' },
      { id: 'DB-12', name: 'DB-12', kind: 'DB', upstreamId: 'SMDB-01' },
    ],
    feeders: [
      { id: 'DB-12-C1', boardId: 'DB-12', name: 'Lights', loadKw: 1, demandFactor: 1, powerFactor: 0.9, lengthM: 20, cableCsaMm2: 2.5, cores: 2, breakerRatingA: 16, breakerIcuKa: 10 },
    ],
  };
}

function commandOf(text: string): SetupCommand {
  const r = readCommand(text);
  if (r.type !== 'setup') throw new Error(`not a setup command: ${text} → ${r.type}`);
  return r.command;
}

describe('create commands: reading', () => {
  it.each([
    ['add 6 spare ways to DB-12', { kind: 'addCircuits', panel: 'DB-12', count: 6, spare: true }],
    ['Add six circuits to DB 12.', { kind: 'addCircuits', panel: 'DB-12', count: 6, spare: false }],
    ['copy DB-12 as DB-13', { kind: 'copyBoard', from: 'DB-12', to: 'DB-13' }],
    ['please clone db-12 to db-14', { kind: 'copyBoard', from: 'DB-12', to: 'DB-14' }],
    ['add SMDB-05 under MDB-01', { kind: 'addBoard', name: 'SMDB-05', under: 'MDB-01' }],
    ['issue Rev B', { kind: 'issueRevision', description: 'Rev B' }],
    ['issue revision for tender', { kind: 'issueRevision', description: 'tender' }],
    ['add 3F to Tower A', { kind: 'building', name: 'Tower A', levels: ['3F'] }],
    ['add 2F and 3F to Block B', { kind: 'building', name: 'Block B', levels: ['2F', '3F'] }],
  ])('%s', (text, command) => {
    expect(commandOf(text)).toEqual(command);
  });

  it('keeps asking for more than it can take, and does not make a building out of a board', () => {
    expect(readCommand('add 99 circuits to DB-12').type).toBe('unclear');
    expect(readCommand('add 3F to DB-12').type).toBe('unclear');
  });

  it('still refuses what is not a create command', () => {
    expect(readCommand('delete all the DBs').type).toBe('refused');
    expect(readCommand('add a 63 A breaker to DB-12').type).not.toBe('setup');
  });
});

describe('create commands: policy', () => {
  it('each takes one confirmation and passes the checks', () => {
    for (const text of ['add 6 spare ways to DB-12', 'copy DB-12 as DB-13', 'add SMDB-05 under MDB-01', 'issue Rev B']) {
      const c = commandOf(text);
      expect(policyOf(c)).toEqual({ effect: 'create', confirmations: 1 });
      expect(checkCommand(c).ok).toBe(true);
    }
  });

  it('refuses a bad name, too many circuits and unknown fields', () => {
    expect(checkCommand({ kind: 'copyBoard', from: 'DB-12', to: 'DB 1/3' }).ok).toBe(false);
    expect(checkCommand({ kind: 'addCircuits', panel: 'DB-12', count: 99, spare: true }).ok).toBe(false);
    expect(checkCommand({ kind: 'addBoard', name: 'DB-13', under: 'SMDB-01', ratedA: 400 }).ok).toBe(false);
  });
});

describe('create commands: preview', () => {
  it('adds blank circuits and spare ways to a board', () => {
    const p = project();
    const c = previewSetup(p, commandOf('add 3 circuits to DB-12'));
    expect(c.kind).toBe('edit');
    if (c.kind === 'edit') expect(c.next.feeders.filter((f) => f.boardId === 'DB-12')).toHaveLength(4);
    const s = previewSetup(p, commandOf('add 2 spare ways to DB-12'));
    expect(s.kind).toBe('edit');
    if (s.kind === 'edit') expect(s.next.boards.find((b) => b.id === 'DB-12')?.spareWays).toHaveLength(2);
    expect(p.feeders).toHaveLength(1);
  });

  it('copies a board beside itself, with its circuits', () => {
    const p = project();
    const r = previewSetup(p, commandOf('copy DB-12 as DB-13'));
    expect(r.kind).toBe('edit');
    if (r.kind === 'edit') {
      const copy = r.next.boards.find((b) => b.id === 'DB-13');
      expect(copy?.upstreamId).toBe('SMDB-01');
      expect(r.next.feeders.some((f) => f.boardId === 'DB-13')).toBe(true);
      expect(r.summary).toContain('DB-13');
    }
  });

  it('adds a board under a parent, and says when it cannot', () => {
    const p = project();
    const r = previewSetup(p, commandOf('add DB-20 under SMDB-01'));
    expect(r.kind).toBe('edit');
    if (r.kind === 'edit') expect(r.next.boards.find((b) => b.id === 'DB-20')?.upstreamId).toBe('SMDB-01');
    expect(previewSetup(p, commandOf('add DB-20 under SMDB-09')).kind).toBe('ask');
    expect(previewSetup(p, commandOf('add DB-12 under SMDB-01')).kind).toBe('ask');
    expect(previewSetup(p, commandOf('copy DB-12 as DB-12')).kind).toBe('ask');
    expect(previewSetup(p, commandOf('copy MDB-01 as MDB-02')).kind).toBe('ask');
  });

  it('issues a revision and says which one', () => {
    const r = previewSetup(project(), commandOf('issue Rev B'));
    expect(r.kind).toBe('edit');
    if (r.kind === 'edit') {
      expect(r.next.revisions).toHaveLength(1);
      expect(r.summary).toContain('revision A');
    }
  });
});
