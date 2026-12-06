import { describe, expect, it } from 'vitest';
import { centreLine, centreMark } from './cadCentre';

/** Annotate → Centre lines (v2.399): centre marks and centre lines as plain lines in the Center linetype. */
describe('centre marks and centre lines', () => {
  it('marks a circle with a horizontal and a vertical line through its centre, past it by the extension', () => {
    expect(centreMark([1000, 2000], 500, 300, 'LV-ANNO')).toEqual([
      { kind: 'line', layer: 'LV-ANNO', lt: 'center', pts: [[200, 2000], [1800, 2000]] },
      { kind: 'line', layer: 'LV-ANNO', lt: 'center', pts: [[1000, 1200], [1000, 2800]] }
    ]);
  });

  it('draws the centre line midway between two lines, whichever way the second runs, past their ends', () => {
    const a: [[number, number], [number, number]] = [[0, 0], [4000, 0]];
    const same = centreLine(a, [[0, 1000], [4000, 1000]], 300, 'LV-ANNO');
    expect(same).toEqual({ kind: 'line', layer: 'LV-ANNO', lt: 'center', pts: [[-300, 500], [4300, 500]] });
    expect(centreLine(a, [[4000, 1000], [0, 1000]], 300, 'LV-ANNO')).toEqual(same); // reversed: the same line
    // Lines of different lengths: from the middle of their starts to the middle of their ends.
    expect(centreLine([[0, 0], [0, 2000]], [[1000, 1000], [1000, 3000]], 0, 'X')!.pts).toEqual([[500, 500], [500, 2500]]);
  });

  it('draws nothing for two points (lines with no length)', () => {
    expect(centreLine([[-1000, 0], [1000, 0]], [[1000, 0], [-1000, 0]], 0, 'X')!.pts).toEqual([[-1000, 0], [1000, 0]]); // the same line twice
    expect(centreLine([[0, 0], [0, 0]], [[500, 500], [500, 500]], 300, 'X')).toBeUndefined();
  });
});
