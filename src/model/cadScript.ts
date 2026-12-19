import { cadCommand, type CadAction, type OwnAliases } from '../components/cad/cadCommands';

/**
 * SCRIPT: a plain text file of commands, one per line, typed into the command line in turn. Pure: the page plays the
 * lines (`CadPage.tsx`), this reads the file, names the lines a script may not run and words the command-line messages.
 */

export interface ScriptLine { n: number; text: string; /** A pause for the user to pick this many objects (`; picked 3 objects (pick them again)`). */ pick?: number }

/** A line `*Cancel*` plays as Esc: it ends the running command and does not stop the script. */
export const SCRIPT_CANCEL = '*Cancel*';
/** The pick pause: `; picked 3 objects (pick them again)` → 3; none for any other line. */
export function pickedIn(commentLine: string): number | undefined {
  const m = /^\s*;\s*picked (\d+) objects? \(pick them again\)\s*$/.exec(commentLine);
  return m ? Number(m[1]) : undefined;
}
export const scriptPickAsk = (n: number, count: number): string => `SCRIPT  Line ${n}: pick the ${count} object${count === 1 ? '' : 's'}, then press Enter.`;

/** The lines of a script file. Line numbers are those of a text editor (comments and empty lines count). A BOM is dropped,
 * CRLF and LF both end a line, trailing spaces go, and one final line break ends the last line rather than adding an
 * empty one. A line whose first non-blank character is `;` is a comment and is not played (only a whole line: a `;` inside
 * a line may be part of a text typed at a prompt), except `; picked N objects (pick them again)`, which pauses the script.
 * An empty line is played: it is Enter. */
export function parseScript(text: string): { lines: ScriptLine[]; total: number } {
  const all = (text.charCodeAt(0) === 0xfeff ? text.slice(1) : text).split(/\r\n|\n|\r/);
  if (all.length > 1 && all[all.length - 1] === '') all.pop();
  const lines: ScriptLine[] = [];
  all.forEach((raw, i) => {
    const line = raw.trimEnd();
    if (line.trimStart().startsWith(';')) {
      const pick = pickedIn(line);
      if (pick !== undefined) lines.push({ n: i + 1, text: line, pick });
      return;
    }
    lines.push({ n: i + 1, text: line });
  });
  return { lines, total: all.length };
}

/** The commands a script does not run: they save, close, quit, open a file window or start another script. One table. */
const REFUSED_ACTIONS: ReadonlySet<CadAction> = new Set<CadAction>([
  'new', 'open', 'close', 'closeOthers', 'save', 'saveDwg', 'saveAs', 'tbSave', 'export', 'exportPdf', 'pngOut', 'wblock', 'plot', 'publish', 'script'
]);
/** Typed names that are no command here but still end or leave the program. */
const REFUSED_NAMES: ReadonlySet<string> = new Set(['EXIT', 'QUIT', 'PUBLISH']);

/** Why this line is not run from a script, as the message the command line shows; none when it may run. `idle`: no
 * command is waiting for a value, so the first word of the line is a command name. While a command waits, only a whole
 * line of four letters or more is taken as a command name (an option letter such as W or N, or a word of a text, is not). */
export function scriptRefusal(line: number, typed: string, own?: OwnAliases, idle = true): string | undefined {
  const c = typed.trim().toUpperCase().replace(/\s+/g, ' ');
  if (!c) return undefined;
  const names = idle ? [c, c.split(' ')[0]] : c.length >= 4 ? [c] : [];
  for (const name of names) {
    const cmd = cadCommand(name, own);
    if (REFUSED_NAMES.has(name) || (cmd && 'action' in cmd && REFUSED_ACTIONS.has(cmd.action))) return `SCRIPT  Line ${line}: ${name} is not run from a script.`;
  }
  return undefined;
}

/** The line as the history echoes it: `SCRIPT   2: LAYER N` (the number is two wide so the lines line up). */
export const scriptEcho = (l: ScriptLine): string => `SCRIPT  ${String(l.n).padStart(2)}:${l.text ? ` ${l.text}` : ''}`;

/** The message a command line gave for a line that failed: an unknown command or a wrong option; none otherwise. */
export function scriptFailure(n: number, said: readonly string[]): string | undefined {
  for (const s of said) {
    const u = /^Unknown command ("[^"]*")/.exec(s);
    if (u) return `SCRIPT  Stopped at line ${n}: ${u[1]} is not a command.`;
    const o = /("[^"]*" is not an option\.)/.exec(s);
    if (o) return `SCRIPT  Stopped at line ${n}: ${o[1]}`;
  }
  return undefined;
}

export const scriptEnd = (file: string, lines: number, changed: boolean): string => `SCRIPT  ${file}: ${lines} line${lines === 1 ? '' : 's'} run${changed ? ' · ⌘Z undoes it all' : ''}`;
export const scriptEscStop = (n: number, total: number): string => `SCRIPT  Stopped by Esc at line ${n} of ${total}.`;
/** A script that ran a line that the command line refused leaves the drawing as it was. */
export const SCRIPT_UNCHANGED = 'SCRIPT  Nothing was changed.';
