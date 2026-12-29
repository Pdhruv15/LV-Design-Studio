import { groupFactor } from './electrical';
import { canRead } from './sheetFormula';

/** What Insert function (Sheets, Formulas tab) shows for each function of sheetFormula.ts: what it gives, and each input's name and
 * unit. sheetFunctionInfo.test.ts checks that every function is here with the inputs it takes. */
export type FunctionGroup = 'electrical' | 'elv' | 'maths';
export interface FunctionInput {
  name: string;
  unit?: string;
  /** number and cells go into the formula as typed; a value that is not a number, a cell or a formula is put in quotes. */
  kind: 'number' | 'cells' | 'value';
  /** May be left out. `usual`: the value then used, when the function has one (from the inputs so far, when it depends on them). */
  optional?: boolean;
  usual?: string | ((typed: string[]) => string | undefined);
}
export interface FunctionInfo { group: FunctionGroup; gives: string; unit?: string; inputs: FunctionInput[] }

const n = (name: string, unit?: string): FunctionInput => ({ name, kind: 'number', ...(unit && { unit }) });
const o = (name: string, unit: string | undefined, usual?: FunctionInput['usual']): FunctionInput => ({ ...n(name, unit), optional: true, ...(usual !== undefined && { usual }) });
const cells = (name: string): FunctionInput => ({ name, kind: 'cells' });
const v = (name: string, optional = false): FunctionInput => ({ name, kind: 'value', ...(optional && { optional }) });
const PHASES = o('Phases', '3 or 1', '3');
/** 400 V line to line for three phases, 230 V to neutral for one; not known when the phases come from a cell. */
const volts = (at: number) => o('Voltage', 'V', (t) => ({ '': '400', 3: '400', 1: '230' } as Record<string, string>)[(t[at] ?? '').trim()]);
/** Up to four numbers, cells or ranges. */
const LIST: FunctionInput[] = [cells('Cells'), ...['More cells', 'More cells (2)', 'More cells (3)'].map((name) => ({ ...cells(name), optional: true }))];
const electrical = (gives: string, unit: string | undefined, ...inputs: FunctionInput[]): FunctionInfo => ({ group: 'electrical', gives, ...(unit && { unit }), inputs });
const elv = (gives: string, unit: string | undefined, ...inputs: FunctionInput[]): FunctionInfo => ({ group: 'elv', gives, ...(unit && { unit }), inputs });
const maths = (gives: string, ...inputs: FunctionInput[]): FunctionInfo => ({ group: 'maths', gives, inputs });

export const FUNCTION_INFO: Record<string, FunctionInfo> = {
  AMPS: electrical('Line current of a load', 'A', n('Load', 'kW'), n('Power factor'), PHASES, volts(2)),
  BREAKER: electrical('Next breaker rating at or above a current', 'A', n('Current', 'A')),
  CABLESIZE: electrical('Smallest cable for the current, the breaker and the voltage drop', 'mm²', n('Current', 'A'), n('Length', 'm'), n('Power factor'), n('Ambient', '°C'), n('Voltage drop limit', '%'), PHASES, volts(5), o('Parallel runs', undefined, '1'),
    o('Grouping factor', undefined, (t) => { const runs = Number(t[7]?.trim() || 1); return Number.isInteger(runs) && runs >= 1 ? String(groupFactor(runs)) : undefined; }), o('Breaker', 'A')),
  CPC: electrical('Protective conductor for a line conductor', 'mm²', n('Line conductor', 'mm²')),
  DERATE: electrical('Rating factor of a cable for its surroundings', undefined, n('Ambient', '°C'), o('Grouping factor', undefined, '1')),
  FAULTKA: electrical('Fault level at the LV terminals of a transformer', 'kA', n('Transformer', 'kVA'), n('Impedance', '%'), o('Voltage', 'V', '400')),
  KVAR: electrical('Capacitor to raise the power factor', 'kvar', n('Load', 'kW'), n('Power factor now'), n('Power factor wanted')),
  KW: electrical('Power at a current', 'kW', n('Current', 'A'), n('Power factor'), PHASES, volts(2)),
  TXSIZE: electrical('Next transformer rating at or above a load', 'kVA', n('Load', 'kVA')),
  VD: electrical('Voltage drop of a cable run', '%', n('Current', 'A'), n('Length', 'm'), n('Cable size', 'mm²'), n('Power factor'), PHASES, volts(4), o('Parallel runs', undefined, '1')),

  CAMRANGE: elv('Distance at which a camera still meets a class', 'm', n('Field of view', '°'), n('Horizontal pixels'), v('Class: D, O, R or I')),
  FABATT: elv('Fire alarm battery', 'Ah', n('Standby current', 'mA'), n('Alarm current', 'mA'), o('Standby time', 'h', '24'), o('Alarm time', 'h', '0.5'), o('Ageing factor', undefined, '1.25')),
  FACHARGE: elv('Charger current for a battery', 'A', n('Battery', 'Ah'), o('Recharge time', 'h', '24')),
  NVRTB: elv('Recording storage', 'TB', n('Cameras'), n('Stream of each', 'Mbps'), n('Days kept'), o('Hours a day', 'h', '24')),
  PAWATTS: elv('Amplifier power for the speakers', 'W', n('Speaker taps in total', 'W'), o('Headroom factor', undefined, '1.25')),
  POESWITCH: elv('Number of PoE switches', undefined, n('Devices'), n('Power of each', 'W'), n('Ports of a switch'), n('PoE power of a switch', 'W')),
  VDDC: elv('Voltage drop of a two-wire DC circuit', '%', n('Current', 'mA'), n('Length', 'm'), n('Cable size', 'mm²'), o('Voltage', 'V', '24'), o('Conductor temperature', '°C', '20')),

  ABS: maths('The number without its sign', n('Number')),
  AND: maths('TRUE when every condition is true', v('Condition'), v('Condition 2', true), v('Condition 3', true), v('Condition 4', true)),
  AVERAGE: maths('Average of the numbers', ...LIST),
  CEILING: maths('Rounds up to a multiple', n('Number'), n('Multiple')),
  CONCATENATE: maths('Joins texts', v('Text'), v('Text 2', true), v('Text 3', true), v('Text 4', true)),
  COUNT: maths('How many cells hold a number', ...LIST),
  COUNTA: maths('How many cells are not blank', ...LIST),
  COUNTIF: maths('How many cells meet a condition', cells('Cells'), v('Condition, such as >10')),
  FALSE: maths('The value FALSE'),
  FLOOR: maths('Rounds down to a multiple', n('Number'), n('Multiple')),
  HLOOKUP: maths('Finds a value in the first row and gives one below it', v('Value to find'), cells('Table'), n('Row of the table'), v('Nearest below: TRUE or FALSE', true)),
  IF: maths('One value when a condition is true, another when not', v('Condition, such as A1>10'), v('Value if true'), v('Value if not', true)),
  IFERROR: maths('A value, or another one when it is an error', v('Value'), v('Value if error')),
  INDEX: maths('The cell at a row and column of a table', cells('Table'), n('Row of the table'), o('Column of the table', undefined)),
  INT: maths('Rounds down to a whole number', n('Number')),
  ISBLANK: maths('TRUE when a cell is blank', v('Cell')),
  ISNUMBER: maths('TRUE when a cell holds a number', v('Cell')),
  LEFT: maths('The first letters of a text', v('Text'), o('How many', undefined, '1')),
  LEN: maths('How many letters a text has', v('Text')),
  LOWER: maths('The text in small letters', v('Text')),
  MATCH: maths('The place of a value in a row or column', v('Value to find'), cells('Row or column'), o('0 for an exact match', undefined, '1')),
  MAX: maths('The largest number', ...LIST),
  MID: maths('Letters from inside a text', v('Text'), n('First letter'), n('How many')),
  MIN: maths('The smallest number', ...LIST),
  MOD: maths('What is left after a division', n('Number'), n('Divided by')),
  NOT: maths('TRUE when the condition is not true', v('Condition')),
  OR: maths('TRUE when any condition is true', v('Condition'), v('Condition 2', true), v('Condition 3', true), v('Condition 4', true)),
  PI: maths('The number pi'),
  POWER: maths('A number to a power', n('Number'), n('Power')),
  RIGHT: maths('The last letters of a text', v('Text'), o('How many', undefined, '1')),
  ROUND: maths('Rounds to the nearest', n('Number'), n('Decimals')),
  ROUNDDOWN: maths('Rounds towards zero', n('Number'), n('Decimals')),
  ROUNDUP: maths('Rounds away from zero', n('Number'), n('Decimals')),
  SQRT: maths('Square root', n('Number')),
  SUM: maths('Adds the numbers', ...LIST),
  SUMIF: maths('Adds the numbers that meet a condition', cells('Cells to test'), v('Condition, such as >10'), { ...cells('Cells to add'), optional: true }),
  SUMPRODUCT: maths('Multiplies the cells side by side, then adds', ...LIST),
  TRIM: maths('The text without extra spaces', v('Text')),
  TRUE: maths('The value TRUE'),
  UPPER: maths('The text in capitals', v('Text')),
  VLOOKUP: maths('Finds a value in the first column and gives one beside it', v('Value to find'), cells('Table'), n('Column of the table'), v('Nearest below: TRUE or FALSE', true))
};

/** The value used when an input is left blank, if the function has one. */
export const usualOf = (input: FunctionInput, typed: string[]): string | undefined => (typeof input.usual === 'function' ? input.usual(typed) : input.usual);

/** The formula for what was typed in the boxes, or what is still wrong. Blank inputs at the end are left off; one before a filled one gets its usual value. */
export function buildFormula(name: string, typed: string[]): { formula: string } | { problem: string } {
  const { inputs } = FUNCTION_INFO[name], text = inputs.map((_, i) => (typed[i] ?? '').trim().replace(/^=/, ''));
  let last = inputs.length;
  while (last > 0 && !text[last - 1] && inputs[last - 1].optional) last--;
  const args: string[] = [];
  for (let i = 0; i < last; i++) {
    const input = inputs[i], t = text[i] || (input.optional ? usualOf(input, text) : undefined);
    // One of the "more cells" or further conditions left out in between is skipped.
    if (t === undefined && input.optional && input.usual === undefined && inputs[last - 1].kind === input.kind && /^(More cells|Condition \d|Text \d)/.test(input.name)) continue;
    if (t === undefined) return { problem: `Give ${input.name}` };
    if (canRead(t)) args.push(t);
    else if (input.kind === 'value') args.push(`"${t.replace(/^"|"$/g, '').replace(/"/g, '""')}"`);
    else return { problem: `${input.name}: "${t}" is not a number or a cell` };
  }
  return { formula: `=${name}(${args.join(',')})` };
}
