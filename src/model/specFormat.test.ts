import { describe, expect, it } from 'vitest';
import type { SpecClause } from './specDoc';
import { cleanMarks, clearFormat, formatOf, hasMark, moveMarks, replaceRange, toggleMark, withFormat } from './specFormat';

const cl = (text: string, more: Partial<SpecClause> = {}): SpecClause => ({ id: 'C1', kind: 'clause', text, ...more });

describe('specification formatting — cleanMarks', () => {
  it('clamps to text, drops empty or styleless marks, merges overlaps and joins same-style neighbours', () => {
    expect(cleanMarks('Hello world', undefined)).toBeUndefined();
    expect(cleanMarks('', [{ start: 0, end: 5, b: true }])).toBeUndefined();
    expect(cleanMarks('Hello', [{ start: 2, end: 2, b: true }, { start: 0, end: 5 }])).toBeUndefined();
    expect(cleanMarks('Hello world', [
      { start: 6, end: 20, b: true },
      { start: -3, end: 5, b: true },
      { start: 3, end: 8, i: true }
    ])).toEqual([
      { start: 0, end: 3, b: true },
      { start: 3, end: 5, b: true, i: true },
      { start: 5, end: 6, i: true },
      { start: 6, end: 8, b: true, i: true },
      { start: 8, end: 11, b: true }
    ]);
    expect(cleanMarks('Hello world', [{ start: 0, end: 5, u: true }, { start: 5, end: 11, u: true }])).toEqual([{ start: 0, end: 11, u: true }]);
  });

  it('widens an edge inside a {{field}} to the whole field, and leaves edges at field boundaries alone', () => {
    const text = 'Rated {{main.rated}} at 50 Hz.'; // {{main.rated}} is [6, 20)
    expect(cleanMarks(text, [{ start: 0, end: 10, b: true }])).toEqual([{ start: 0, end: 20, b: true }]);
    expect(cleanMarks(text, [{ start: 10, end: 23, i: true }])).toEqual([{ start: 6, end: 23, i: true }]);
    expect(cleanMarks(text, [{ start: 8, end: 12, u: true }])).toEqual([{ start: 6, end: 20, u: true }]);
    expect(cleanMarks(text, [{ start: 0, end: 6, b: true }, { start: 20, end: 23, b: true }])).toEqual([{ start: 0, end: 6, b: true }, { start: 20, end: 23, b: true }]);
  });
});

describe('specification formatting — toggleMark, hasMark, clearFormat', () => {
  it('toggles on a range or the whole text, and preserves other styles', () => {
    const a = cl('Copper busbars');
    expect(hasMark(a, 'b')).toBe(false);
    const b = toggleMark(a, 'b', { start: 0, end: 6 });
    expect(b.marks).toEqual([{ start: 0, end: 6, b: true }]);
    expect(hasMark(b, 'b', { start: 0, end: 6 })).toBe(true);
    expect(hasMark(b, 'b')).toBe(false);
    // Partial coverage turns the whole range on
    const allBold = toggleMark(b, 'b');
    expect(allBold.marks).toEqual([{ start: 0, end: 14, b: true }]);
    expect(hasMark(allBold, 'b')).toBe(true);
    // Add italic to part, then toggle bold off on the whole text — italic remains
    const bi = toggleMark(allBold, 'i', { start: 7, end: 14 });
    const onlyI = toggleMark(bi, 'b', { start: 0, end: 0 });
    expect(onlyI.marks).toEqual([{ start: 7, end: 14, i: true }]);
    expect(toggleMark(onlyI, 'i', { start: 7, end: 14 }).marks).toBeUndefined();
  });

  it('toggles whole {{field}} when selection ends inside it', () => {
    const c = cl('Rated {{main.rated}}.');
    const on = toggleMark(c, 'b', { start: 8, end: 12 });
    expect(on.marks).toEqual([{ start: 6, end: 20, b: true }]);
    expect(hasMark(on, 'b', { start: 6, end: 20 })).toBe(true);
    expect(toggleMark(on, 'b', { start: 8, end: 12 }).marks).toBeUndefined();
  });

  it('clearFormat clears range marks only when given a range, else marks and align, keeping bullet', () => {
    const c = cl('Copper busbars.', { bullet: true, align: 'justify', marks: [{ start: 0, end: 15, b: true, u: true }] });
    const part = clearFormat(c, { start: 0, end: 7 });
    expect(part.marks).toEqual([{ start: 7, end: 15, b: true, u: true }]);
    expect(part.align).toBe('justify');
    expect(part.bullet).toBe(true);
    const all = clearFormat(c);
    expect(all.marks).toBeUndefined();
    expect(all.align).toBeUndefined();
    expect(all.bullet).toBe(true);
    expect(clearFormat(c, { start: 3, end: 3 }).align).toBeUndefined();
  });
});

describe('specification formatting — moveMarks and replaceRange', () => {
  it('moves marks through edits before, inside, directly at the end, across and after a mark', () => {
    const base = 'Use copper busbars.';
    const m = [{ start: 4, end: 10, b: true as const }]; // "copper"
    // Before the mark
    expect(moveMarks(base, 'Always use copper busbars.', m)).toEqual([{ start: 11, end: 17, b: true }]);
    // Directly before the mark does not take its style
    expect(moveMarks(base, 'Use tinned copper busbars.', m)).toEqual([{ start: 11, end: 17, b: true }]);
    // Inside the mark stretches it
    expect(moveMarks(base, 'Use copXper busbars.', m)).toEqual([{ start: 4, end: 11, b: true }]);
    // Directly at the end takes its style
    expect(moveMarks(base, 'Use coppered busbars.', m)).toEqual([{ start: 4, end: 12, b: true }]);
    // After the mark stays
    expect(moveMarks(base, 'Use copper busbars here.', m)).toEqual([{ start: 4, end: 10, b: true }]);
    // Mark wholly inside deleted text goes
    expect(moveMarks(base, 'Use busbars.', m)).toBeUndefined();
    // Deletion across start/end trims only the deleted portion
    expect(moveMarks(base, 'Use copbars.', m)).toEqual([{ start: 4, end: 7, b: true }]);
    expect(moveMarks(base, 'Useper busbars.', m)).toEqual([{ start: 3, end: 6, b: true }]);
  });

  it('handles fields inside and at the ends of marks', () => {
    const text = 'Board {{main.id}} rated {{main.rated}}.';
    const m = [{ start: 6, end: 17, b: true as const }, { start: 24, end: 38, i: true as const }];
    // Edit between the two fields
    expect(moveMarks(text, 'Board {{main.id}} is rated {{main.rated}}.', m)).toEqual([
      { start: 6, end: 17, b: true },
      { start: 27, end: 41, i: true }
    ]);
    // Insert a field directly at the end of a mark
    const c = cl('Copper busbars.', { marks: [{ start: 0, end: 6, b: true }] });
    const ins = replaceRange(c, 6, 6, '{{main.rated}}');
    expect(ins.text).toBe('Copper{{main.rated}} busbars.');
    expect(ins.marks).toEqual([{ start: 0, end: 20, b: true }]);
  });

  it('replaceRange shifts exact positions even with two equal words', () => {
    const c = cl('copper and copper', { marks: [{ start: 11, end: 17, b: true }] }); // second "copper"
    const firstReplaced = replaceRange(c, 0, 6, 'tinned copper');
    expect(firstReplaced.text).toBe('tinned copper and copper');
    expect(firstReplaced.marks).toEqual([{ start: 18, end: 24, b: true }]);
    // Replacing the exact marked word keeps its style on the replacement
    const secondReplaced = replaceRange(c, 11, 17, '{{main.busbar}}');
    expect(secondReplaced.text).toBe('copper and {{main.busbar}}');
    expect(secondReplaced.marks).toEqual([{ start: 11, end: 26, b: true }]);
    // Deleting the first of two equal words preserves the mark on the second
    const firstDeleted = replaceRange(cl('aa', { marks: [{ start: 1, end: 2, u: true }] }), 0, 1, '');
    expect(firstDeleted.text).toBe('a');
    expect(firstDeleted.marks).toEqual([{ start: 0, end: 1, u: true }]);
  });
});

describe('specification formatting — formatOf and withFormat', () => {
  it('copies kind, level, bullet, align and whole-text marks; replaces the target format', () => {
    const src = cl('All bold here.', {
      level: 2, bullet: true, align: 'justify',
      marks: [{ start: 0, end: 14, b: true }, { start: 0, end: 3, i: true }] // i is partial -> not copied
    });
    const fmt = formatOf(src)!;
    expect(fmt).toEqual({ kind: 'clause', level: 2, bullet: true, align: 'justify', b: true });

    const target = cl('Target note.', { kind: 'note', marks: [{ start: 0, end: 6, u: true }] });
    const applied = withFormat(target, fmt);
    expect(applied).toEqual({
      id: 'C1', kind: 'clause', text: 'Target note.', level: 2, bullet: true, align: 'justify',
      marks: [{ start: 0, end: 12, b: true }]
    });

    // Plain format clears the target's marks, align, bullet and level
    const plain = withFormat(applied, formatOf(cl('Plain'))!);
    expect(plain).toEqual({ id: 'C1', kind: 'clause', text: 'Target note.' });
  });

  it('tables and pictures never give or take a format', () => {
    const tbl: SpecClause = { id: 'T1', kind: 'table', text: 'Boards', table: { rows: [['A']] } };
    const pic: SpecClause = { id: 'P1', kind: 'image', text: 'Riser', image: { src: 'data:image/png;base64,AA', w: 10, h: 10 } };
    const fmt = formatOf(cl('Bold', { marks: [{ start: 0, end: 4, b: true }] }))!;
    expect(formatOf(tbl)).toBeUndefined();
    expect(formatOf(pic)).toBeUndefined();
    expect(withFormat(tbl, fmt)).toBe(tbl);
    expect(withFormat(pic, fmt)).toBe(pic);
  });
});
