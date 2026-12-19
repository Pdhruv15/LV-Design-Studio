import { cadCommand, type CadAction, type OwnAliases } from '../components/cad/cadCommands';
import type { CadTool } from '../components/cad/cadState';
import type { CadUnit } from './cadUnits';
import { SCRIPT_CANCEL, scriptRefusal } from './cadScript';

/**
 * RECORD / STOP: the lines a script file would hold for what was typed and clicked. Pure: the page decides when to write
 * (`CadPage.tsx`), this words each line and the file, and names the view commands that are never written.
 */

/** Zoom, pan, regen and the layer palette change no drawing, and RECORD and STOP are not part of the script: not written.
 * One list (the tools, then the commands that are no tool). */
export const RECORD_VIEW_TOOLS: readonly CadTool[] = ['zoom', 'zoomwin', 'zoomscale', 'pan'];
const RECORD_VIEW_ACTIONS: ReadonlySet<CadAction> = new Set<CadAction>(['fit', 'zoomPrev', 'zoomSel', 'regen', 'layers', 'record', 'stopRecord']);

/** The line as typed (one line; an empty line is Enter). */
export const recordLine = (text: string): string => text.trim().replace(/\s*[\r\n]+\s*/g, ' ');

/** A clicked point as `x,y` in the drawing's own units: 2 decimals for mm, cm and in, 3 for m and ft, trailing zeros dropped. */
export function recordPoint(p: readonly [number, number], units: CadUnit): string {
  const d = units === 'm' || units === 'ft' ? 3 : 2;
  const n = (v: number) => String(Number((Math.abs(v) < 0.5 * 10 ** -d ? 0 : v).toFixed(d)));
  return `${n(p[0])},${n(p[1])}`;
}

/** Esc: ends the running command. SCRIPT plays this line as Esc. */
export const recordCancel = (): string => SCRIPT_CANCEL;

/** A line a script cannot or should not run, kept as a comment so the file still plays: `; SAVE (not run from a script)`. */
export const recordComment = (name: string, why: 'refused' | 'undo' = 'refused'): string =>
  `; ${name.toUpperCase()} ${why === 'undo' ? '(not written)' : '(not run from a script)'}`;
/** Objects picked at a `Select objects` prompt: a typed point cannot pick them, so SCRIPT asks for them again. */
export const recordPicked = (n: number): string => `; picked ${n} object${n === 1 ? '' : 's'} (pick them again)`;

/** What a typed line adds to the recording: the line, a comment, or nothing (a view command). `idle`: no command is
 * waiting for a value, so the first word is a command name (as `scriptRefusal`). */
export function recordTyped(typed: string, own?: OwnAliases, idle = true): string | undefined {
  const line = recordLine(typed);
  if (!line) return '';
  const refused = scriptRefusal(0, line, own, idle);
  if (refused) return recordComment(/: (.+) is not run from a script\.$/.exec(refused)?.[1] ?? line.split(' ')[0]);
  const c = line.toUpperCase().replace(/\s+/g, ' ');
  for (const name of idle ? [c, c.split(' ')[0]] : c.length >= 4 ? [c] : []) {
    const cmd = cadCommand(name, own);
    if (!cmd) continue;
    if ('action' in cmd && (cmd.action === 'undo' || cmd.action === 'redo')) return recordComment(cmd.action, 'undo');
    if (('tool' in cmd && RECORD_VIEW_TOOLS.includes(cmd.tool)) || ('action' in cmd && RECORD_VIEW_ACTIONS.has(cmd.action))) return undefined;
  }
  return line;
}

/** The file: one comment line first, then the lines kept. */
export const recordedText = (lines: readonly string[], name = 'recorded.scr'): string => `; ${name}: recorded in Design CAD\n${lines.join('\n')}\n`;

export const RECORD_START = 'RECORD  Recording: every command and answer you type or click is kept. STOP saves it.';
export const recordAlready = (kept: number): string => `RECORD  Already recording (${kept} line${kept === 1 ? '' : 's'} so far). STOP saves it.`;
export const STOP_NOT_RECORDING = 'STOP  Not recording. RECORD starts it.';
export const STOP_NOTHING = 'STOP  Nothing was recorded.';
export const STOP_DROPPED = 'STOP  Not saved; the recording is dropped.';
export const stopKept = (kept: number, file: string): string => `STOP  ${kept} line${kept === 1 ? '' : 's'} kept in ${file}`;
