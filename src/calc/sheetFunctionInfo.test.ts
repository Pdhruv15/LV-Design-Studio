import { describe, expect, it } from 'vitest';
import { ELECTRICAL_FUNCTIONS } from './sheetElectrical';
import { ELV_FUNCTIONS } from './sheetElv';
import { evaluateSheet, SHEET_FUNCTIONS } from './sheetFormula';
import { buildFormula, FUNCTION_INFO, usualOf } from './sheetFunctionInfo';

const value = (f: string, cells: Record<string, string> = {}) => evaluateSheet({ ...cells, Z99: f }).Z99;
const formula = (name: string, ...typed: string[]) => { const r = buildFormula(name, typed); return 'formula' in r ? r.formula : r.problem; };

describe('FUNCTION_INFO', () => {
  it('has every function of the sheets, and no other', () => {
    expect(Object.keys(FUNCTION_INFO).sort()).toEqual([...SHEET_FUNCTIONS].sort());
  });

  it('gives the electrical and ELV functions the inputs they take', () => {
    for (const [group, list] of [['electrical', ELECTRICAL_FUNCTIONS], ['elv', ELV_FUNCTIONS]] as const) for (const [name, f] of Object.entries(list)) {
      const { inputs, group: g } = FUNCTION_INFO[name];
      expect([name, g, inputs.filter((i) => !i.optional).length, inputs.length]).toEqual([name, group, f.min, f.max]);
      expect(inputs.flatMap((i, k) => (i.kind === 'value' ? [k] : []))).toEqual(f.words ?? []);
    }
  });

  it('the usual values shown are the ones the functions use', () => {
    const typed: Record<string, string[]> = { AMPS: ['10', '0.9'], KW: ['20', '0.9'], VD: ['63', '45', '16', '0.9'], CABLESIZE: ['100', '40', '0.9', '40', '4'], DERATE: ['45'], FAULTKA: ['1000', '6'], FABATT: ['200', '900'], FACHARGE: ['24'], NVRTB: ['10', '4', '30'], PAWATTS: ['120'], VDDC: ['300', '200', '1.5'], LEFT: ['abc'], RIGHT: ['abc'] };
    const covered = Object.keys(FUNCTION_INFO).filter((f) => FUNCTION_INFO[f].inputs.some((i) => i.usual !== undefined) && !['MATCH', 'XLOOKUP'].includes(f));
    expect(Object.keys(typed).sort()).toEqual(covered.sort());
    for (const [name, t] of Object.entries(typed)) {
      const full = [...t];
      for (const input of FUNCTION_INFO[name].inputs.slice(t.length)) { const u = usualOf(input, full); if (u !== undefined) full.push(u); }
      expect([name, value(formula(name, ...full))]).toEqual([name, value(formula(name, ...t))]);
      expect(value(formula(name, ...t)).error).toBeUndefined();
    }
  });

  it('one phase is 230 V, and phases from a cell leave the voltage open', () => {
    const volts = FUNCTION_INFO.AMPS.inputs[3];
    expect(usualOf(volts, ['', '', '1'])).toBe('230');
    expect(usualOf(volts, ['', '', 'B2'])).toBeUndefined();
  });
});

describe('buildFormula', () => {
  it('leaves blank inputs off the end and fills one in between with its usual value', () => {
    expect(formula('VD', '63', '45', '16', '0.9')).toBe('=VD(63,45,16,0.9)');
    expect(formula('VD', 'A1', 'B1', '16', '0.9', '', '', '2')).toBe('=VD(A1,B1,16,0.9,3,400,2)');
    expect(formula('VD', '63', '45', '16', '0.9', 'C1', '', '2')).toBe('Give Voltage');
    expect(formula('SUM', 'A1:A4', '', 'C1')).toBe('=SUM(A1:A4,C1)');
    expect(formula('PI')).toBe('=PI()');
  });

  it('says what is missing or cannot be read', () => {
    expect(formula('VD', '63')).toBe('Give Length');
    expect(formula('BREAKER', '1,000')).toBe('Current: "1,000" is not a number or a cell');
    expect(formula('BREAKER', 'ten')).toBe('Current: "ten" is not a number or a cell');
    expect(formula('BREAKER', '1),SUM(2')).toContain('is not a number or a cell');
  });

  it('puts words and conditions in quotes, and leaves cells and expressions as they are', () => {
    expect(formula('CAMRANGE', '90', '3840', 'R')).toBe('=CAMRANGE(90,3840,"R")');
    expect(value(formula('CAMRANGE', '90', '3840', 'R')).error).toBeUndefined();
    expect(formula('IF', 'A1>10', 'Too high', 'OK')).toBe('=IF(A1>10,"Too high","OK")');
    expect(formula('SUMIF', 'A1:A3', '>10')).toBe('=SUMIF(A1:A3,">10")');
    expect(value(formula('SUMIF', 'A1:A3', '>10'), { A1: '5', A2: '20', A3: '30' }).value).toBe(50);
    expect(formula('UPPER', 'a 6" pipe')).toBe('=UPPER("a 6"" pipe")');
    expect(formula('ROUND', '=A1/3', '2')).toBe('=ROUND(A1/3,2)');
  });

  it('keeps optional pairs aligned in SUMIFS, COUNTIFS and IFS', () => {
    expect(formula('SUMIFS', 'B1:B5', 'A1:A5', '>1')).toBe('=SUMIFS(B1:B5,A1:A5,">1")');
    expect(formula('SUMIFS', 'B1:B5', 'A1:A5', '>1', '', '', 'C1:C5', 'R')).toBe('=SUMIFS(B1:B5,A1:A5,">1",C1:C5,"R")');
    expect(formula('SUMIFS', 'B1:B5', 'A1:A5', '>1', 'D1:D5', '')).toBe('Give Condition 2');
    expect(formula('SUMIFS', 'B1:B5', 'A1:A5', '>1', '', 'R')).toBe('Give Cells to test 2');
    expect(formula('SUMIFS', 'B1:B5', 'A1:A5', '>1', 'D1:D5', '', 'C1:C5', 'R')).toBe('Give Condition 2');
    expect(formula('COUNTIFS', 'A1:A5', '>1', '', '', 'C1:C5', 'R')).toBe('=COUNTIFS(A1:A5,">1",C1:C5,"R")');
    expect(formula('COUNTIFS', 'A1:A5', '>1', 'B1:B5', '<5', 'C1:C5', '')).toBe('Give Condition 3');
    expect(formula('IFS', 'A1>10', 'high', '', '', 'TRUE', 'low')).toBe('=IFS(A1>10,"high",TRUE,"low")');
    expect(formula('IFS', 'A1>10', 'high', 'A1>5', '')).toBe('Give Value if true 2');
  });

  it('XLOOKUP requires Value if not found when a later option is filled', () => {
    expect(formula('XLOOKUP', 'A1', 'B1:B5', 'C1:C5')).toBe('=XLOOKUP(A1,B1:B5,C1:C5)');
    expect(formula('XLOOKUP', 'A1', 'B1:B5', 'C1:C5', '', '-1')).toBe('Give Value if not found');
    expect(formula('XLOOKUP', 'A1', 'B1:B5', 'C1:C5', 'None', '', '-1')).toBe('=XLOOKUP(A1,B1:B5,C1:C5,"None",0,-1)');
    const c = { A1: 'P1', B1: 'L1', B2: 'P1', C1: '10', C2: '20' };
    expect(value(formula('XLOOKUP', 'A1', 'B1:B2', 'C1:C2'), c)).toEqual(value(formula('XLOOKUP', 'A1', 'B1:B2', 'C1:C2', 'None', '0', '1'), c));
  });

  it('a format goes in as text, so its decimals are kept', () => {
    expect(formula('TEXT', 'A1', '0.00')).toBe('=TEXT(A1,"0.00")');
    expect(value(formula('TEXT', '2', '0.00')).value).toBe('2.00');
    expect(value(formula('TEXT', '63', '0 "A"')).value).toBe('63 A');
    expect(formula('TEXT', 'A1', '"0.0"')).toBe('=TEXT(A1,"0.0")');
    expect(formula('TEXT', 'A1', 'B1')).toBe('=TEXT(A1,B1)');
  });
});
