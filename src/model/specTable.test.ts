import { describe, expect, it } from 'vitest';
import type { SpecTable } from './specDoc';
import {
  addCol, addRow, canMerge, cleanTable, deleteCol, deleteRow, expandArea, formatCells, hasMergeIn, mergeCells, resizeCol, splitCells, tableGrid
} from './specTable';

describe('specTable — cleanTable and tableGrid', () => {
  it('leaves a plain table unchanged and without any new optional keys', () => {
    const plain: SpecTable = { rows: [['Board', 'Rating'], ['MDB-1', '1600 A']] };
    const cleaned = cleanTable(plain);
    expect(cleaned).toEqual({ rows: [['Board', 'Rating'], ['MDB-1', '1600 A']] });
    expect(Object.keys(cleaned)).toEqual(['rows']);
    expect(tableGrid(plain)).toEqual([
      [{ r: 0, c: 0, rs: 1, cs: 1, text: 'Board' }, { r: 0, c: 1, rs: 1, cs: 1, text: 'Rating' }],
      [{ r: 1, c: 0, rs: 1, cs: 1, text: 'MDB-1' }, { r: 1, c: 1, rs: 1, cs: 1, text: '1600 A' }]
    ]);
  });

  it('scales positive widths to 100 and rejects malformed, overlapping, out-of-range, and header-body merges', () => {
    const t: SpecTable = {
      rows: [['H1', 'H2', 'H3'], ['A', 'B', 'C'], ['D', 'E', 'F']],
      widths: [1, 1, 1],
      merges: [
        [0, 0, 2, 1], // joins header and body -> dropped
        [0, 0, 1, 2], // header-only merge -> kept
        [1, 0, 2, 2], // body 2x2 merge -> kept
        [2, 1, 1, 2], // overlaps [1, 0, 2, 2] -> dropped
        [1, 2, 1, 1], // single cell -> dropped
        [1, 2, 1, 5], // out of range -> dropped
        [1.5, 0, 1, 2], // non-integer -> dropped
        [-1, 0, 2, 1] // negative -> dropped
      ],
      cells: {
        '0,0': { align: 'left' },
        '1,0': { align: 'right', b: true },
        '9,9': { b: true }, // out of range -> dropped
        'bad': { align: 'center' }, // bad key -> dropped
        '1,2': {} // empty -> dropped
      },
      note: 'All values nominal.'
    };
    const c = cleanTable(t);
    expect(c.widths).toEqual([33.3, 33.3, 33.4]);
    expect(c.merges).toEqual([[0, 0, 1, 2], [1, 0, 2, 2]]);
    expect(c.cells).toEqual({ '0,0': { align: 'left' }, '1,0': { align: 'right', b: true } });
    expect(c.note).toBe('All values nominal.');

    const grid = tableGrid(c);
    expect(grid[0]).toEqual([
      { r: 0, c: 0, rs: 1, cs: 2, text: 'H1', align: 'left' },
      { r: 0, c: 2, rs: 1, cs: 1, text: 'H3' }
    ]);
    expect(grid[1]).toEqual([
      { r: 1, c: 0, rs: 2, cs: 2, text: 'A', align: 'right', b: true },
      { r: 1, c: 2, rs: 1, cs: 1, text: 'C' }
    ]);
    expect(grid[2]).toEqual([{ r: 2, c: 2, rs: 1, cs: 1, text: 'F' }]);
  });

  it('allows merging row 0 with row 1 when header is false', () => {
    const t: SpecTable = { rows: [['A', 'B'], ['C', 'D']], header: false, merges: [[0, 0, 2, 1]] };
    expect(cleanTable(t).merges).toEqual([[0, 0, 2, 1]]);
  });

  it('never throws on wrong types, NaN, Infinity, empty optional parts, or null', () => {
    expect(cleanTable(null as unknown as SpecTable)).toEqual({ rows: [] });
    const bad = {
      rows: [['A', 42], 'not-a-row'],
      header: 'yes',
      widths: [NaN, Infinity],
      merges: ['bad', [0, 0, 1]],
      cells: { '0,0': { align: 'justify', b: 'yes' } },
      note: 123
    } as unknown as SpecTable;
    expect(cleanTable(bad)).toEqual({ rows: [['A', ''], []] });

    const badW = cleanTable({ rows: [['a', 'b']], widths: [50], merges: [], cells: {} });
    expect(Object.keys(badW)).toEqual(['rows']);
    expect(cleanTable({ rows: [['a', 'b']], widths: [0, 100] }).widths).toBeUndefined();
    expect(cleanTable({ rows: [['a', 'b']], widths: [-10, 110] }).widths).toBeUndefined();
  });
});

describe('specTable — mergeCells, canMerge, splitCells', () => {
  const base: SpecTable = {
    rows: [
      ['H1', 'H2', 'H3'],
      ['A', 'B', 'C'],
      ['D', '', 'F'],
      ['G', 'H', 'I']
    ]
  };

  it('enforces header rule and single-cell rule in canMerge and mergeCells', () => {
    expect(canMerge(base, { r0: 1, c0: 1, r1: 1, c1: 1 })).toBe(false);
    expect(canMerge(base, { r0: 0, c0: 0, r1: 1, c1: 0 })).toBe(false);
    expect(canMerge(base, { r0: 0, c0: 0, r1: 0, c1: 1 })).toBe(true);
    expect(canMerge({ ...base, header: false }, { r0: 0, c0: 0, r1: 1, c1: 0 })).toBe(true);
    expect(mergeCells(base, 0, 0, 1, 0)).toBe(base);
    expect(mergeCells(base, 1, 1, 1, 1)).toBe(base);
  });

  it('joins non-empty text in reading order, grows across touched merges, and splits cleanly', () => {
    const m1 = mergeCells(base, 1, 0, 2, 1);
    expect(m1.merges).toEqual([[1, 0, 2, 2]]);
    expect(m1.rows[1][0]).toBe('A B D');
    expect([m1.rows[1][1], m1.rows[2][0], m1.rows[2][1]]).toEqual(['', '', '']);
    // Re-merging the exact same single merged cell is a no-op
    expect(canMerge(m1, { r0: 1, c0: 0, r1: 2, c1: 1 })).toBe(false);
    expect(mergeCells(m1, 1, 0, 2, 1)).toBe(m1);

    // Growing across a touched merge: selecting (2, 1) to (3, 2) expands to (1, 0)..(3, 2)
    expect(expandArea(m1, { r0: 2, c0: 1, r1: 3, c1: 2 })).toEqual({ r0: 1, c0: 0, r1: 3, c1: 2 });
    const m2 = mergeCells(m1, 3, 2, 2, 1); // reversed coordinates
    expect(m2.merges).toEqual([[1, 0, 3, 3]]);
    expect(m2.rows[1][0]).toBe('A B D C F G H I');

    // Split drops touched merges and omits merges when none left
    expect(hasMergeIn(m2, { r0: 2, c0: 2, r1: 2, c1: 2 })).toBe(true);
    expect(hasMergeIn(m2, { r0: 0, c0: 0, r1: 0, c1: 2 })).toBe(false);
    expect(splitCells(m2, 0, 0, 0, 2)).toBe(m2);
    const split = splitCells(m2, 2, 2, 2, 2);
    expect(split.merges).toBeUndefined();
  });

  it('merges at table edges (bottom-right corner)', () => {
    const m = mergeCells(base, 2, 1, 3, 2);
    expect(m.merges).toEqual([[2, 1, 2, 2]]);
    expect(m.rows[2][1]).toBe('F H I');
  });
});

describe('specTable — formatCells and resizeCol', () => {
  it('stores only non-default alignment (header default centre, body default left) and toggles bold', () => {
    const t: SpecTable = { rows: [['H1', 'H2'], ['A', 'B']] };
    const f1 = formatCells(t, { r0: 0, c0: 0, r1: 0, c1: 0 }, { align: 'left' });
    expect(f1.cells).toEqual({ '0,0': { align: 'left' } });
    // Resetting header to centre drops the entry
    expect(formatCells(f1, { r0: 0, c0: 0, r1: 0, c1: 0 }, { align: 'center' }).cells).toBeUndefined();

    // Body cell: right + bold, then left removes align, then b:false removes entry
    const f2 = formatCells(t, { r0: 1, c0: 1, r1: 1, c1: 1 }, { align: 'right', b: true });
    expect(f2.cells).toEqual({ '1,1': { align: 'right', b: true } });
    const f3 = formatCells(f2, { r0: 1, c0: 1, r1: 1, c1: 1 }, { align: 'left' });
    expect(f3.cells).toEqual({ '1,1': { b: true } });
    expect(formatCells(f3, { r0: 1, c0: 1, r1: 1, c1: 1 }, { b: false }).cells).toBeUndefined();

    // Header cell ignores bold (header cells are always bold)
    expect(formatCells(t, { r0: 0, c0: 0, r1: 0, c1: 1 }, { b: true }).cells).toBeUndefined();
    // With header: false, row 0 behaves as a body row
    expect(formatCells({ ...t, header: false }, { r0: 0, c0: 0, r1: 0, c1: 0 }, { b: true }).cells).toEqual({ '0,0': { b: true } });
  });

  it('resizeCol clamps each column to at least 3 %, rounds to 0.1 %, and preserves sum 100', () => {
    expect(resizeCol([50, 50], 0, 10)).toEqual([60, 40]);
    expect(resizeCol([50, 50], 0, 49)).toEqual([97, 3]);
    expect(resizeCol([50, 50], 0, -49)).toEqual([3, 97]);
    const r = resizeCol([33.3, 33.3, 33.4], 0, 1.25);
    expect(r).toEqual([34.6, 32, 33.4]);
    expect(Number(r.reduce((a, b) => a + b, 0).toFixed(1))).toBe(100);
  });
});

describe('specTable — addRow, addCol, deleteRow, deleteCol with merges, widths and formats', () => {
  it('plain table operations add no optional keys', () => {
    const plain: SpecTable = { rows: [['a', 'b'], ['c', 'd']] };
    expect(Object.keys(addRow(plain, 0))).toEqual(['rows']);
    expect(Object.keys(addCol(plain, 0))).toEqual(['rows']);
    expect(Object.keys(deleteRow(plain, 0))).toEqual(['rows']);
    expect(Object.keys(deleteCol(plain, 0))).toEqual(['rows']);
  });

  it('addRow grows merges it lands inside, shifts later merges/cells, and copies alignment (not bold) from row below when after header', () => {
    const t: SpecTable = {
      rows: [['H1', 'H2'], ['A', '10'], ['B', '20'], ['C', '30']],
      merges: [[1, 0, 2, 1]],
      cells: { '0,0': { align: 'left' }, '1,1': { align: 'right', b: true }, '3,1': { align: 'center', b: true } },
      note: 'Keep me'
    };
    // Insert after header row (row 0): takes alignment of row below (row 1), not bold; merge [1,0,2,1] shifts to [2,0,2,1]
    const afterHead = addRow(t, 0);
    expect(afterHead.merges).toEqual([[2, 0, 2, 1]]);
    expect(afterHead.cells).toEqual({
      '0,0': { align: 'left' },
      '1,1': { align: 'right' },
      '2,1': { align: 'right', b: true },
      '4,1': { align: 'center', b: true }
    });
    expect(afterHead.note).toBe('Keep me');

    // Insert inside vertical merge [1,0,2,1] (after row 1, so ins = 2): merge grows to [1,0,3,1]
    const inside = addRow(t, 1);
    expect(inside.merges).toEqual([[1, 0, 3, 1]]);
    expect(inside.cells!['2,1']).toEqual({ align: 'right' }); // alignment copied, not bold
    expect(inside.cells!['4,1']).toEqual({ align: 'center', b: true }); // shifted down
  });

  it('addCol halves the column width, grows merges inside, shifts later parts, and copies body alignment only', () => {
    const t: SpecTable = {
      rows: [['H1', 'H2', 'H3'], ['A', 'B', 'C']],
      widths: [40, 40, 20],
      merges: [[1, 0, 1, 2]],
      cells: { '0,0': { align: 'left' }, '1,0': { align: 'right', b: true }, '1,2': { align: 'center' } }
    };
    // Insert after col 0 (inside merge [1,0,1,2]): col 0 width 40 halves to 20, 20; merge grows to [1,0,1,3]
    const inside = addCol(t, 0);
    expect(inside.widths).toEqual([20, 20, 40, 20]);
    expect(inside.merges).toEqual([[1, 0, 1, 3]]);
    expect(inside.cells).toEqual({ '0,0': { align: 'left' }, '1,0': { align: 'right', b: true }, '1,3': { align: 'center' } });

    // Insert after col 2: halves col 2 (20 -> 10, 10) and takes its body cell alignment ('center')
    const atEnd = addCol(t, 2);
    expect(atEnd.widths).toEqual([40, 40, 10, 10]);
    expect(atEnd.cells!['1,3']).toEqual({ align: 'center' });
    expect(atEnd.cells!['0,3']).toBeUndefined();
  });

  it('deleteRow and deleteCol shrink merges, move text and format when the first row/col is deleted, drop 1-cell merges, and share freed width proportionally', () => {
    const t: SpecTable = {
      rows: [['H1', 'H2', 'H3'], ['Span', '', 'R1'], ['', '', 'R2'], ['X', 'Y', 'Z']],
      widths: [20, 20, 60],
      merges: [[1, 0, 2, 2]],
      cells: { '1,0': { align: 'center', b: true }, '3,2': { align: 'right' } }
    };
    // Delete first row of merge (row 1): text 'Span' and format move to new row 1 (old row 2), merge shrinks to 1x2
    const d1 = deleteRow(t, 1);
    expect(d1.rows[1][0]).toBe('Span');
    expect(d1.merges).toEqual([[1, 0, 1, 2]]);
    expect(d1.cells).toEqual({ '1,0': { align: 'center', b: true }, '2,2': { align: 'right' } });

    // Delete first col of remaining 1x2 merge (col 0): text moves to col 0 (old col 1), merge shrinks to 1x1 -> gone; widths [20, 60] -> [25, 75]
    const d2 = deleteCol(d1, 0);
    expect(d2.rows[1][0]).toBe('Span');
    expect(d2.merges).toBeUndefined();
    expect(d2.widths).toEqual([25, 75]);
    expect(d2.cells).toEqual({ '1,0': { align: 'center', b: true }, '2,1': { align: 'right' } });
  });
});
