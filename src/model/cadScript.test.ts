import { describe, expect, it } from 'vitest';
import { parseScript, scriptEcho, scriptEnd, scriptFailure, scriptRefusal } from './cadScript';

describe('parseScript', () => {
  it('keeps the file\'s line numbers, drops whole-line comments and keeps empty lines as Enter', () => {
    const { lines, total } = parseScript('; header\nLAYER N E-LIGHT\n\n   ; indented comment\nTH\n3.5\n');
    expect(lines).toEqual([{ n: 2, text: 'LAYER N E-LIGHT' }, { n: 3, text: '' }, { n: 5, text: 'TH' }, { n: 6, text: '3.5' }]);
    expect(total).toBe(6);
  });
  it('reads CRLF and a BOM, trims trailing spaces and keeps a ; inside a line', () => {
    const { lines } = parseScript('﻿LAYER N A  \r\nT\r\n20,10\r\nNOTE ; kept\r\n');
    expect(lines.map((l) => l.text)).toEqual(['LAYER N A', 'T', '20,10', 'NOTE ; kept']);
    expect(lines.map((l) => l.n)).toEqual([1, 2, 3, 4]);
  });
  it('treats one final line break as the end of the last line, not as an extra empty line', () => {
    expect(parseScript('A\nB').lines).toHaveLength(2);
    expect(parseScript('A\nB\n').lines).toHaveLength(2);
    expect(parseScript('A\nB\n\n').lines).toEqual([{ n: 1, text: 'A' }, { n: 2, text: 'B' }, { n: 3, text: '' }]);
    expect(parseScript('').lines).toEqual([{ n: 1, text: '' }]);
  });
});

describe('scriptRefusal', () => {
  it('refuses the commands that save, close, quit, open a file window or start another script', () => {
    for (const c of ['SAVE', 'qsave', 'SAVEAS', 'DXFOUT', 'SAVEDWG', 'CLOSE', 'CLOSEALL', 'OPEN', 'NEW', 'PLOT', 'PUBLISH', 'EXIT', 'QUIT', 'SCRIPT', 'SCR', 'EXPORT', 'WBLOCK']) {
      expect(scriptRefusal(3, c)).toBe(`SCRIPT  Line 3: ${c.toUpperCase()} is not run from a script.`);
    }
  });
  it('looks at the first word of a line while no command waits, and at a whole long line while one does', () => {
    expect(scriptRefusal(5, 'SAVEAS plan.dxf')).toBe('SCRIPT  Line 5: SAVEAS is not run from a script.');
    expect(scriptRefusal(5, 'SAVEAS plan.dxf', undefined, false)).toBeUndefined();
    expect(scriptRefusal(5, 'OPEN', undefined, false)).toBe('SCRIPT  Line 5: OPEN is not run from a script.');
    // an option letter, a word of a text, a value
    expect(scriptRefusal(5, 'W', undefined, false)).toBeUndefined();
    expect(scriptRefusal(5, 'OPEN THE DOOR', undefined, false)).toBeUndefined();
  });
  it('lets ordinary lines through, an empty one included, and follows the user\'s own typed names', () => {
    for (const c of ['', 'LAYER N E-LIGHT', 'CLAYER E-POWER', '20,10', 'TH', 'OFFICE SETUP']) expect(scriptRefusal(1, c)).toBeUndefined();
    expect(scriptRefusal(1, 'SV', { SV: 'SAVE' })).toBe('SCRIPT  Line 1: SV is not run from a script.');
  });
});

describe('script messages', () => {
  it('echoes a line with its number two wide, and an empty line without a trailing space', () => {
    expect(scriptEcho({ n: 2, text: 'LAYER N E-LIGHT' })).toBe('SCRIPT   2: LAYER N E-LIGHT');
    expect(scriptEcho({ n: 12, text: '' })).toBe('SCRIPT  12:');
  });
  it('finds a refused line in what the command line said', () => {
    expect(scriptFailure(14, ['Unknown command "LAYR". Press F1 for the list.'])).toBe('SCRIPT  Stopped at line 14: "LAYR" is not a command.');
    expect(scriptFailure(4, ['DIMBREAK  "X" is not an option. Auto · Manual'])).toBe('SCRIPT  Stopped at line 4: "X" is not an option.');
    expect(scriptFailure(2, ['LAYER  E-LIGHT added · ⌘Z to undo'])).toBeUndefined();
  });
  it('words the end', () => {
    expect(scriptEnd('office-setup.scr', 11, true)).toBe('SCRIPT  office-setup.scr: 11 lines run · ⌘Z undoes it all');
    expect(scriptEnd('a.scr', 1, false)).toBe('SCRIPT  a.scr: 1 line run');
  });
});
