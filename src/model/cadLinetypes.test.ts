import { describe, expect, it } from 'vitest';
import { sampleProject } from '../data/sampleProject';
import {
  BAD_LIN_NAME,
  customLinetypeOf,
  isBuiltinLinetypeName,
  linPatternToDash,
  linetypesOf,
  MAX_LIN_BYTES,
  MAX_LIN_NAME,
  mergeLinetypes,
  parseLin,
  validCustomLinetype,
  withLinetypes
} from './cadLinetypes';
import type { Project } from '../types';

describe('parseLin: .lin linetype file parser', () => {
  it('parses simple dash/gap/dot linetypes with comments, CRLF and BOM', () => {
    const text = [
      '\uFEFF; Invented test linetype definitions',
      '',
      '*LONG_DASH,Long dash ____  ____',
      'A,10,-4 ; trailing comment',
      '*BORDER_TEST,Dash dash dot',
      'A, 12, -3, 12, -3, 0, -3',
      '*DOT_ONLY,Dots only',
      'a,0,-2.5',
      '*PLAIN_CONT,No gaps',
      'A'
    ].join('\r\n');

    const res = parseLin(text);
    expect(res.errors).toEqual([]);
    expect(res.skippedComplex).toEqual([]);
    expect(res.linetypes).toEqual([
      { name: 'LONG_DASH', description: 'Long dash ____  ____', pattern: [10, -4] },
      { name: 'BORDER_TEST', description: 'Dash dash dot', pattern: [12, -3, 12, -3, 0, -3] },
      { name: 'DOT_ONLY', description: 'Dots only', pattern: [0, -2.5] },
      { name: 'PLAIN_CONT', description: 'No gaps', pattern: [] }
    ]);
  });

  it('skips text and shape [...] linetypes and reports them by name', () => {
    const text = [
      '*KEEP_ME,Simple',
      'A,8,-2',
      '*TEXT_PIPE,Pipe with text',
      'A,10,-4,["PIPE",STANDARD,S=2,R=0,X=-2,Y=-1],-5',
      '*SHAPE_FENCE,Fence with shape',
      'A,6,-2,[MARK1,symbols.shx,s=1],-2',
      '*KEEP_TOO,Also simple',
      'A,4,-2,0,-2'
    ].join('\n');

    const res = parseLin(text);
    expect(res.errors).toEqual([]);
    expect(res.skippedComplex).toEqual(['TEXT_PIPE', 'SHAPE_FENCE']);
    expect(res.linetypes.map((l) => l.name)).toEqual(['KEEP_ME', 'KEEP_TOO']);
  });

  it('rejects DXF-disallowed table name characters and names longer than 255 characters', () => {
    const badChars = ['<', '>', '/', '\\', '"', ':', ';', '?', '*', '|', '=', '`', ','];
    for (const ch of badChars) {
      expect(BAD_LIN_NAME.test(`A${ch}B`)).toBe(true);
    }
    const text = [
      '*BAD<NAME,Angle bracket',
      'A,5,-2',
      '*BAD/SLASH,Slash',
      'A,5,-2',
      '*BAD:COLON,Colon',
      'A,5,-2',
      '*BAD|PIPE,Pipe',
      'A,5,-2',
      '*BAD=EQ,Equals',
      'A,5,-2',
      '*BAD`TICK,Backtick',
      'A,5,-2',
      `*${'X'.repeat(MAX_LIN_NAME + 1)},Too long`,
      'A,5,-2',
      `*${'Y'.repeat(MAX_LIN_NAME)},Exact limit`,
      'A,5,-2'
    ].join('\n');

    const res = parseLin(text);
    expect(res.linetypes.map((l) => l.name)).toEqual(['Y'.repeat(MAX_LIN_NAME)]);
    expect(res.errors).toHaveLength(7);
    expect(res.errors.some((e) => e.includes('longer than 255'))).toBe(true);
    expect(res.errors.some((e) => e.includes('DXF linetype name'))).toBe(true);
  });

  it('rejects reserved names, malformed definitions, duplicate names and oversized files without crashing', () => {
    const text = [
      'A,5,-2', // before any header
      '*BYLAYER,Reserved',
      'A,5,-2',
      '*BYBLOCK,Reserved',
      'A,5,-2',
      '*NO_DEF,Missing pattern',
      '*BAD_ALIGN,Wrong alignment',
      'B,5,-2',
      '*NEG_START,Starts with gap',
      'A,-3,6',
      '*ZERO_ONLY,Only dot',
      'A,0',
      '*BAD_NUM,Non-numeric',
      'A,5,abc',
      '*DUP_LT,First',
      'A,6,-2',
      '*dup_lt,Second',
      'A,3,-1'
    ].join('\n');

    const res = parseLin(text);
    expect(res.linetypes).toEqual([{ name: 'DUP_LT', description: 'First', pattern: [6, -2] }]);
    expect(res.errors.length).toBeGreaterThanOrEqual(8);

    const huge = `*HUGE,Too big\nA,${'1,-1,'.repeat(Math.ceil(MAX_LIN_BYTES / 5))}`;
    const bigRes = parseLin(huge);
    expect(bigRes.linetypes).toEqual([]);
    expect(bigRes.errors[0]).toContain('2 MB');
  });
});

describe('mergeLinetypes, linPatternToDash and project helpers', () => {
  it('keeps built-ins untouched, replaces reloaded names in place, and allows variants like DASHED2', () => {
    expect(isBuiltinLinetypeName('DASHED')).toBe(true);
    expect(isBuiltinLinetypeName('Dash dot')).toBe(true);
    expect(isBuiltinLinetypeName('DASHED2')).toBe(false);

    const first = mergeLinetypes(undefined, [
      { name: 'DASHED', pattern: [20, -10] },
      { name: 'DASHED2', pattern: [3, -1.5] },
      { name: 'CABLE_TR', pattern: [8, -2, 0, -2] }
    ]);
    expect(first.keptBuiltin).toEqual(['DASHED']);
    expect(first.added).toEqual(['DASHED2', 'CABLE_TR']);
    expect(first.replaced).toEqual([]);

    const reload = mergeLinetypes(first.linetypes, [
      { name: 'cable_tr', description: 'Updated', pattern: [15, -5] }
    ]);
    expect(reload.added).toEqual([]);
    expect(reload.replaced).toEqual(['cable_tr']);
    expect(reload.linetypes.map((l) => l.name)).toEqual(['DASHED2', 'cable_tr']);
    expect(customLinetypeOf(reload.linetypes, 'CABLE_TR')?.pattern).toEqual([15, -5]);

    const p: Project = { ...sampleProject, cadLinetypes: undefined };
    expect(linetypesOf(p)).toEqual([]);
    const p1 = withLinetypes(p, reload.linetypes);
    expect(p1.cadLinetypes).toHaveLength(2);
    expect(withLinetypes(p1, []).cadLinetypes).toBeUndefined();
  });

  it('converts signed .lin patterns to even-length canvas/SVG dash arrays and validates custom objects', () => {
    expect(linPatternToDash([10, -4])).toEqual([10, 4]);
    expect(linPatternToDash([12, -3, 0, -3])).toEqual([12, 3, 0.5, 3]);
    expect(linPatternToDash([0, -2])).toEqual([0.5, 2]);
    // Odd alternating runs stay even length so Canvas2D/SVG never invert dashes and gaps on repeat.
    expect(linPatternToDash([6, -3, 2])).toEqual([6, 3, 2, 0]);
    expect(linPatternToDash([5])).toEqual([]);
    expect(linPatternToDash([])).toEqual([]);

    expect(validCustomLinetype({ name: 'GOOD_1', pattern: [6, -3] })).toBe(true);
    expect(validCustomLinetype({ name: 'BAD:NAME', pattern: [6, -3] })).toBe(false);
    expect(validCustomLinetype({ name: 'NEG', pattern: [-3, 6] })).toBe(false);
    expect(validCustomLinetype({ name: 'NAN', pattern: [NaN] })).toBe(false);
  });
});
