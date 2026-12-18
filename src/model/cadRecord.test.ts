import { describe, expect, it } from 'vitest';
import { recordAlready, recordCancel, recordComment, recordedText, recordLine, recordPicked, recordPoint, recordTyped, RECORD_START, stopKept } from './cadRecord';
import { parseScript, pickedIn, SCRIPT_CANCEL } from './cadScript';

describe('what is written (RECORD)', () => {
  it('writes typed lines as typed, and an Enter as an empty line', () => {
    for (const t of ['LAYER N E-LIGHT', 'L', '12.4,8.15', '@5,0', '@3<45', 'PUMP ROOM']) expect(recordTyped(t)).toBe(t);
    expect(recordTyped('')).toBe('');
    expect(recordTyped('   ')).toBe('');
    expect(recordLine('  LAYER N A  ')).toBe('LAYER N A');
  });
  it('writes a clicked point in the drawing units, 2 decimals for mm, cm and in, 3 for m and ft, trailing zeros dropped', () => {
    expect(recordPoint([12400.126, 8150], 'mm')).toBe('12400.13,8150');
    expect(recordPoint([12.4, 8.15], 'm')).toBe('12.4,8.15');
    expect(recordPoint([12.4004, 8.1506], 'm')).toBe('12.4,8.151');
    expect(recordPoint([3.456, 7.1], 'ft')).toBe('3.456,7.1');
    expect(recordPoint([3.456, 7.1], 'in')).toBe('3.46,7.1');
    expect(recordPoint([100.004, -2.5], 'cm')).toBe('100,-2.5');
    expect(recordPoint([-0.0001, 0], 'm')).toBe('0,0');
  });
  it('writes Esc as *Cancel*, which SCRIPT plays as Esc', () => {
    expect(recordCancel()).toBe('*Cancel*');
    expect(recordCancel()).toBe(SCRIPT_CANCEL);
  });
  it('writes the commands SCRIPT refuses as a comment, so the file still runs', () => {
    expect(recordTyped('SAVE')).toBe('; SAVE (not run from a script)');
    expect(recordTyped('saveas')).toBe('; SAVEAS (not run from a script)');
    expect(recordTyped('PLOT')).toBe('; PLOT (not run from a script)');
    expect(recordTyped('OPEN', undefined, false)).toBe('; OPEN (not run from a script)');
    expect(recordComment('wblock')).toBe('; WBLOCK (not run from a script)');
    // a value at a prompt is not a command
    expect(recordTyped('W', undefined, false)).toBe('W');
  });
  it('writes UNDO and REDO as a comment', () => {
    expect(recordTyped('UNDO')).toBe('; UNDO (not written)');
    expect(recordTyped('redo')).toBe('; REDO (not written)');
  });
  it('does not write zoom, pan, regen, the layer palette, RECORD or STOP', () => {
    for (const t of ['Z', 'ZOOM', 'Z E', 'ZOOM EXTENTS', 'FIT', 'Z P', 'Z O', 'P', 'PAN', 'REGEN', 'RE', 'LAYERS', 'RECORD', 'STOP']) expect(recordTyped(t), t).toBeUndefined();
    expect(recordTyped('P', undefined, false)).toBe('P');
  });
  it('writes the picks of objects as a comment, which SCRIPT reads back', () => {
    expect(recordPicked(3)).toBe('; picked 3 objects (pick them again)');
    expect(recordPicked(1)).toBe('; picked 1 object (pick them again)');
    expect(pickedIn(recordPicked(3))).toBe(3);
    expect(pickedIn(recordPicked(1))).toBe(1);
    expect(pickedIn('; picked 3 things')).toBeUndefined();
    expect(pickedIn('; SAVE (not run from a script)')).toBeUndefined();
  });
});

describe('the file', () => {
  it('starts with one comment line, and the lines kept follow; SCRIPT reads it back with its line numbers', () => {
    const kept = ['LAYER N E-LIGHT', 'L', '12.4,8.15', '@5,0', '', '; SAVE (not run from a script)', '*Cancel*', recordPicked(2), ''];
    const text = recordedText(kept);
    expect(text.split('\n')[0]).toBe('; recorded.scr: recorded in Design CAD');
    expect(text.split('\n')).toHaveLength(kept.length + 2);
    const { lines, total } = parseScript(text);
    expect(total).toBe(kept.length + 1);
    expect(lines.map((l) => l.text)).toEqual(['LAYER N E-LIGHT', 'L', '12.4,8.15', '@5,0', '', '*Cancel*', recordPicked(2), '']);
    expect(lines.find((l) => l.pick)?.n).toBe(9);
  });
  it('words the messages', () => {
    expect(RECORD_START).toBe('RECORD  Recording: every command and answer you type or click is kept. STOP saves it.');
    expect(recordAlready(6)).toBe('RECORD  Already recording (6 lines so far). STOP saves it.');
    expect(stopKept(14, 'recorded.scr')).toBe('STOP  14 lines kept in recorded.scr');
  });
});
