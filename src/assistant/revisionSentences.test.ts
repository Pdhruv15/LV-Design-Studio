import { describe, expect, it } from 'vitest';
import { readCommand } from './reader';

const revision = (description: string) => ({ v: 1, type: 'setup', command: { kind: 'issueRevision', description } });

describe('new revision sentences', () => {
  it.each([
    ['plz issue a new revision for IFC stage 2', 'IFC stage 2'],
    ['go ahead and bump the rev for coordination update', 'coordination update'],
    ['freeze the design and stamp revision basement redesign', 'basement redesign'],
    ['log an IFC release noted as client comments closed', 'client comments closed'],
    ['cut a tender revision called Package 3', 'Package 3'],
    ['publish as-built rev with description final handover, thanks', 'final handover'],
    ['mark formal submission rev as-built handover', 'as-built handover'],
    ['create revision snapshot: before value engineering', 'before value engineering'],
  ])('%s', (sentence, description) => {
    expect(readCommand(sentence)).toEqual(revision(description));
  });

  it('keeps the mark the engineer gives the revision', () => {
    expect(readCommand('could you issue Rev 02 for construction')).toEqual(revision('Rev 02 for construction'));
    expect(readCommand('cut a new rev C2 for tender')).toEqual(revision('Rev C2 for tender'));
    expect(readCommand('issue a new revision for 2 bedroom villas')).toEqual(revision('2 bedroom villas'));
  });

  it('leaves out who receives it only when the revision is released to them', () => {
    expect(readCommand('please release Rev B for tender to client')).toEqual(revision('Rev B for tender'));
    expect(readCommand('issue a revision for handover to client')).toEqual(revision('handover to client'));
  });

  it.each([
    'create a revision cloud around DB-1',
    'publish the revision history',
    'issue a new rev of DB-12',
    'make a revision to DB-12',
    'bump the rev',
    'log an IFC release',
    'release DB-12',
  ])('does not make a revision from "%s"', (sentence) => {
    expect(readCommand(sentence).type).toBe('unclear');
  });

  it('still refuses a delete in the same sentence', () => {
    expect(readCommand('issue rev B and delete DB-3').type).toBe('refused');
  });
});
