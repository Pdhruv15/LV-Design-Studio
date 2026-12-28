// @vitest-environment jsdom
import { beforeEach, describe, expect, it } from 'vitest';
import { LIBRARY_KEYS } from '../database/librarySync';
import type { SpecDoc } from './specDoc';
import {
  cleanStyle, FONTS, fontsHere, loadOfficeStyle, sameStyle, saveOfficeStyle, setStyle, SPEC_STYLE_KEY, specStyle, STYLE_STANDARD, withStyle
} from './specStyle';

const doc: SpecDoc = { title: 'Spec', sections: [{ id: 'S1', title: 'General', included: true, clauses: [] }] };

describe('specification document styles', () => {
  beforeEach(() => localStorage.clear());

  it('ignores junk input without throwing', () => {
    for (const junk of [undefined, null, 42, 'Cambria', [], ['Arial'], true]) {
      expect(cleanStyle(junk)).toEqual({});
      expect(specStyle(junk as never)).toEqual({});
      expect(specStyle({ ...doc, setup: junk as never })).toEqual({});
      expect(specStyle({ ...doc, setup: { style: junk as never } })).toEqual({});
    }
    expect(cleanStyle({
      font: 'Bad"Font</style>', textPt: Number.NaN, line: Number.POSITIVE_INFINITY,
      title: 'other', headPt: '12', noMm: null, tableHead: 'blue'
    })).toEqual({});
    expect(cleanStyle({ font: ' Leading' })).toEqual({});
    expect(cleanStyle({ font: 'A'.repeat(41) })).toEqual({});
    expect(cleanStyle({ font: 'A'.repeat(40) })).toEqual({ font: 'A'.repeat(40) });
  });

  it('clamps numeric values to their limits and drops values equal to the standard', () => {
    expect(cleanStyle({ textPt: 2, headPt: 99, line: 0.2, noMm: 3 })).toEqual({ textPt: 8, headPt: 16, line: 1, noMm: 10 });
    expect(cleanStyle({ textPt: 20, headPt: 4, line: 9, noMm: 80 })).toEqual({ textPt: 14, headPt: 8, line: 2.5, noMm: 30 });
    expect(cleanStyle({ ...STYLE_STANDARD })).toEqual({});
    expect(cleanStyle({ font: 'Arial', textPt: 10.5, line: 1.5, headPt: 10.5, noMm: 15 })).toEqual({ noMm: 15 });
    expect(cleanStyle({ font: 'Segoe UI', title: 'capitals-line', tableHead: 'grey', noMm: 18 })).toEqual({
      font: 'Segoe UI', title: 'capitals-line', tableHead: 'grey', noMm: 18
    });
  });

  it('withStyle and setStyle clean values and leave no empty style or setup objects', () => {
    const styled = withStyle(doc, { font: 'Cambria', textPt: 11, noMm: 16 });
    expect(styled.setup).toEqual({ style: { font: 'Cambria', textPt: 11, noMm: 16 } });

    // Setting back to standard drops each key, then drops style and setup completely
    const back = withStyle(styled, { font: 'Arial', textPt: 10.5, noMm: undefined });
    expect('setup' in back).toBe(false);

    // Keeps other page setup fields while dropping empty style
    const withPaper: SpecDoc = { ...doc, setup: { paper: 'A3', style: { font: 'Georgia' } } };
    const cleared = setStyle(withPaper, undefined);
    expect(cleared.setup).toEqual({ paper: 'A3' });
    expect('style' in cleared.setup!).toBe(false);

    // Same style compares cleaned values
    expect(sameStyle({}, { font: 'Arial', textPt: 10.5 })).toBe(true);
    expect(sameStyle({ font: 'Cambria' }, { font: 'Cambria', line: 1.5 })).toBe(true);
    expect(sameStyle({ noMm: 14 }, { noMm: 15 })).toBe(false);
  });

  it('saves and loads the office style, syncs via LIBRARY_KEYS, allows empty standard, and ignores bad stored text', () => {
    expect(LIBRARY_KEYS).toContain(SPEC_STYLE_KEY);
    expect(loadOfficeStyle()).toBeUndefined();

    expect(saveOfficeStyle({ font: 'Cambria', textPt: 11, title: 'capitals-line' })).toBe(true);
    expect(loadOfficeStyle()).toEqual({ font: 'Cambria', textPt: 11, title: 'capitals-line' });

    // Saving the standard (empty) look is allowed and loads back as {}
    expect(saveOfficeStyle({ font: 'Arial', textPt: 10.5 })).toBe(true);
    expect(loadOfficeStyle()).toEqual({});

    // Stored junk is cleaned or rejected
    localStorage.setItem(SPEC_STYLE_KEY, JSON.stringify({ font: 'Georgia', textPt: 99, title: 'nope' }));
    expect(loadOfficeStyle()).toEqual({ font: 'Georgia', textPt: 14 });
    for (const bad of ['{not json', 'null', '[]', '"Georgia"', '123']) {
      localStorage.setItem(SPEC_STYLE_KEY, bad);
      expect(loadOfficeStyle()).toBeUndefined();
    }
  });

  it('fontsHere returns Arial only without a canvas, with FONTS starting with Arial', () => {
    expect(FONTS[0]).toBe('Arial');
    expect(fontsHere()).toEqual(['Arial']);
    expect(fontsHere()).toBe(fontsHere()); // cached
  });
});
