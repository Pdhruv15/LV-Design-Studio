import { describe, expect, it } from 'vitest';
import { TABLE_BLANK, tableCount, typedTable } from './cadTable';

/** Annotate → Tables → Table (v2.416): a table typed by hand, drawn as lines and texts. */
describe('typedTable', () => {
  const items = typedTable({ rows: 2, cols: 3, heading: 'Socket schedule' }, [0, 0], 2.5, 'LV-ANNO');
  const lines = items.filter((x) => x.kind === 'line'), texts = items.filter((x) => x.kind === 'text');

  it('draws the heading, a header row and the body as texts on the layer given', () => {
    expect(texts.map((t) => t.text)).toEqual(['Socket schedule', 'Column 1', 'Column 2', 'Column 3', ...Array(6).fill(TABLE_BLANK)]);
    expect(items.every((x) => x.layer === 'LV-ANNO')).toBe(true);
  });

  it('rules a line under each row, both sides and between the columns', () => {
    // 2 body rows + header + heading = 4 rows: 5 horizontal lines, 2 sides, 2 column lines.
    expect(lines).toHaveLength(9);
    const ys = lines.filter((l) => l.pts[0][1] === l.pts[1][1]).map((l) => l.pts[0][1]);
    expect(ys[0]).toBe(0);
    expect(ys[4]).toBeCloseTo(-4 * 1.8 * 2.5, 6);
  });

  it('keeps every column at least ten text heights wide', () => {
    const top = lines[0];
    expect(top.pts[1][0] - top.pts[0][0]).toBeGreaterThanOrEqual(3 * 10 * 2.5 - 1e-9);
  });

  it('draws an empty heading row when no heading is given', () => {
    const t = typedTable({ rows: 1, cols: 1, heading: '  ' }, [5, 5], 1, 'L').filter((x) => x.kind === 'text');
    expect(t.map((x) => x.text)).toEqual(['Column 1', TABLE_BLANK]);
  });
});

describe('tableCount', () => {
  it('takes whole numbers from 1 to the most allowed', () => {
    expect(tableCount('4', 20)).toBe(4);
    expect(tableCount(' 20 ', 20)).toBe(20);
    expect(tableCount('0', 20)).toBeUndefined();
    expect(tableCount('21', 20)).toBeUndefined();
    expect(tableCount('2.5', 20)).toBeUndefined();
    expect(tableCount('', 20)).toBeUndefined();
  });
});
