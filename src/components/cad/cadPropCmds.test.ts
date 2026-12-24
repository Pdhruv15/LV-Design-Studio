import { describe, expect, it } from 'vitest';
import {
  colorPrompt,
  formatLtScale,
  lineweightLabel,
  lineweightPrompt,
  linetypeLabel,
  linetypeListText,
  linetypePrompt,
  ltScalePrompt,
  parseColorInput,
  parseLineweightInput,
  parseLinetypeInput,
  parseLtScaleInput,
  snapLineweight
} from './cadPropCmds';

describe('COLOR command helpers', () => {
  it('formats the prompt with the current colour label', () => {
    expect(colorPrompt(undefined)).toBe('COLOR  Enter colour (1-255, name, or R,G,B) or [ByLayer] <ByLayer>:');
    expect(colorPrompt('idx:1')).toBe('COLOR  Enter colour (1-255, name, or R,G,B) or [ByLayer] <Red (1)>:');
    expect(colorPrompt('#12ab34')).toBe('COLOR  Enter colour (1-255, name, or R,G,B) or [ByLayer] <RGB 18,171,52>:');
  });

  it('parses BYLAYER, colour indices 1-255, standard names, R,G,B and hex', () => {
    expect(parseColorInput('BYLAYER')).toEqual({ ok: true, color: undefined });
    expect(parseColorInput('by layer')).toEqual({ ok: true, color: undefined });
    expect(parseColorInput('BL')).toEqual({ ok: true, color: undefined });
    expect(parseColorInput('1')).toEqual({ ok: true, color: 'idx:1' });
    expect(parseColorInput('255')).toEqual({ ok: true, color: 'idx:255' });
    expect(parseColorInput('color 8')).toEqual({ ok: true, color: 'idx:8' });
    expect(parseColorInput('Red')).toEqual({ ok: true, color: 'idx:1' });
    expect(parseColorInput('yellow')).toEqual({ ok: true, color: 'idx:2' });
    expect(parseColorInput('GREEN')).toEqual({ ok: true, color: 'idx:3' });
    expect(parseColorInput('cyan')).toEqual({ ok: true, color: 'idx:4' });
    expect(parseColorInput('blue')).toEqual({ ok: true, color: 'idx:5' });
    expect(parseColorInput('magenta')).toEqual({ ok: true, color: 'idx:6' });
    expect(parseColorInput('white')).toEqual({ ok: true, color: 'idx:7' });
    expect(parseColorInput('black')).toEqual({ ok: true, color: 'idx:7' });
    expect(parseColorInput('grey')).toEqual({ ok: true, color: 'idx:8' });
    expect(parseColorInput('light gray')).toEqual({ ok: true, color: 'idx:9' });
    expect(parseColorInput('dark grey')).toEqual({ ok: true, color: '#48484a' });
    expect(parseColorInput('255,0,128')).toEqual({ ok: true, color: '#ff0080' });
    expect(parseColorInput('18, 171, 52')).toEqual({ ok: true, color: '#12ab34' });
    expect(parseColorInput('#0a84ff')).toEqual({ ok: true, color: '#0a84ff' });
  });

  it('rejects out-of-range indices, bad RGB, empty input and non-colour words', () => {
    for (const bad of ['', '0', '256', '-1', '300,0,0', '1,2', 'purple', 'bad', 'abc']) {
      expect(parseColorInput(bad), bad).toEqual({ ok: false });
    }
  });
});

describe('LINETYPE command helpers', () => {
  it('formats the prompt and lists every app linetype', () => {
    expect(linetypeLabel(undefined)).toBe('ByLayer');
    expect(linetypeLabel('dashdot')).toBe('Dash dot');
    expect(linetypePrompt(undefined)).toBe('LINETYPE  Enter linetype name (? to list) or [ByLayer] <ByLayer>:');
    expect(linetypePrompt('dashed')).toBe('LINETYPE  Enter linetype name (? to list) or [ByLayer] <Dashed>:');
    expect(linetypeListText()).toBe('LINETYPE  Available linetypes: ByLayer, Continuous, Dashed, Hidden, Center, Dot, Dash dot, Phantom.');
  });

  it('parses ?, BYLAYER and all app linetype names, rejecting unknowns', () => {
    expect(parseLinetypeInput('?')).toEqual({ kind: 'list' });
    expect(parseLinetypeInput('BYLAYER')).toEqual({ kind: 'set', lt: undefined });
    expect(parseLinetypeInput('bl')).toEqual({ kind: 'set', lt: undefined });
    expect(parseLinetypeInput('continuous')).toEqual({ kind: 'set', lt: 'continuous' });
    expect(parseLinetypeInput('DASHED')).toEqual({ kind: 'set', lt: 'dashed' });
    expect(parseLinetypeInput('Hidden')).toEqual({ kind: 'set', lt: 'hidden' });
    expect(parseLinetypeInput('centre')).toEqual({ kind: 'set', lt: 'center' });
    expect(parseLinetypeInput('Dot')).toEqual({ kind: 'set', lt: 'dot' });
    expect(parseLinetypeInput('dash dot')).toEqual({ kind: 'set', lt: 'dashdot' });
    expect(parseLinetypeInput('DASH-DOT')).toEqual({ kind: 'set', lt: 'dashdot' });
    expect(parseLinetypeInput('phantom')).toEqual({ kind: 'set', lt: 'phantom' });
    for (const bad of ['', 'zigzag', 'dashed2', '123']) {
      expect(parseLinetypeInput(bad), bad).toEqual({ kind: 'invalid' });
    }
  });
});

describe('LWEIGHT command helpers', () => {
  it('formats the prompt and snaps widths in mm to the app lineweight list', () => {
    expect(lineweightLabel(undefined)).toBe('ByLayer');
    expect(lineweightLabel(0.35)).toBe('0.35 mm');
    expect(lineweightPrompt(undefined)).toBe('LWEIGHT  Enter lineweight in mm or [ByLayer] <ByLayer>:');
    expect(lineweightPrompt(0.5)).toBe('LWEIGHT  Enter lineweight in mm or [ByLayer] <0.50 mm>:');
    expect(snapLineweight(0.05)).toBe(0.13);
    expect(snapLineweight(0.25)).toBe(0.25);
    expect(snapLineweight(0.31)).toBe(0.35);
    expect(snapLineweight(0.62)).toBe(0.7);
    expect(snapLineweight(2.0)).toBe(1);
  });

  it('parses BYLAYER and positive widths in mm, rejecting zero, negative and non-numeric text', () => {
    expect(parseLineweightInput('BYLAYER')).toEqual({ ok: true, lw: undefined });
    expect(parseLineweightInput('0.35')).toEqual({ ok: true, lw: 0.35, snapped: false });
    expect(parseLineweightInput('0.35 mm')).toEqual({ ok: true, lw: 0.35, snapped: false });
    expect(parseLineweightInput('0,62')).toEqual({ ok: true, lw: 0.7, snapped: true });
    for (const bad of ['', '0', '-0.25', 'thick', '0.25px']) {
      expect(parseLineweightInput(bad), bad).toEqual({ ok: false });
    }
  });
});

describe('LTSCALE command helpers', () => {
  it('formats the prompt and parses positive scale factors only', () => {
    expect(formatLtScale(1)).toBe('1');
    expect(formatLtScale(0.5)).toBe('0.5');
    expect(ltScalePrompt(1)).toBe('LTSCALE  Enter new linetype scale factor <1>:');
    expect(ltScalePrompt(2.5)).toBe('LTSCALE  Enter new linetype scale factor <2.5>:');
    expect(parseLtScaleInput('2')).toBe(2);
    expect(parseLtScaleInput('0.5')).toBe(0.5);
    expect(parseLtScaleInput('1,25')).toBe(1.25);
    expect(parseLtScaleInput('.25')).toBe(0.25);
    for (const bad of ['', '0', '-1', '-0.5', 'abc', '1e5', 'Infinity']) {
      expect(parseLtScaleInput(bad), bad).toBeUndefined();
    }
  });
});
