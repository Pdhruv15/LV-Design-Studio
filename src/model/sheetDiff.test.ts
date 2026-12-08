import { describe, expect, it } from 'vitest';
import { newSheet, withCells } from './sheets';
import { diffBooks, diffSheets } from './sheetDiff';

describe('sheets — revision diff', () => {
  it('reports added, removed and changed cells including evaluated formula changes', () => {
    const a = withCells({ ...newSheet(), name: 'MDB-1' }, { A1: '10', B1: '=A1*2', C1: 'Old' });
    const b = withCells({ ...newSheet(), name: 'MDB-1' }, { A1: '15', B1: '=A1*2', D1: 'New' });
    const diffs = diffSheets(a, b);
    expect(diffs).toEqual([
      { cell: 'A1', kind: 'changed', beforeRaw: '10', afterRaw: '15', beforeShown: '10', afterShown: '15' },
      { cell: 'B1', kind: 'changed', beforeRaw: '=A1*2', afterRaw: '=A1*2', beforeShown: '20', afterShown: '30' },
      { cell: 'C1', kind: 'removed', beforeRaw: 'Old', beforeShown: 'Old' },
      { cell: 'D1', kind: 'added', afterRaw: 'New', afterShown: 'New' }
    ]);
  });

  it('compares multi-sheet workbooks by sheet name', () => {
    const s1 = withCells({ ...newSheet([], 'Rates'), id: 'S1' }, { A1: '5' });
    const s2 = withCells({ ...newSheet([], 'Summary'), id: 'S2' }, { A1: '=Rates!A1*2' });
    const s1Next = withCells(s1, { A1: '8' });
    const s3 = withCells({ ...newSheet([], 'Notes'), id: 'S3' }, { A1: 'Rev B' });

    const res = diffBooks([s1, s2], [s1Next, s2, s3]);
    expect(res.map((r) => [r.name, r.status])).toEqual([
      ['Rates', 'changed'],
      ['Summary', 'changed'], // cross-sheet value changed from 10 to 16
      ['Notes', 'added']
    ]);
    expect(res[1].changes[0]).toMatchObject({ cell: 'A1', beforeShown: '10', afterShown: '16' });
  });
});
