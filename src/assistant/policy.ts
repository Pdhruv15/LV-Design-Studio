import { z } from 'zod';
import {
  DEFAULT_MAX_BOARDS,
  MAX_PANEL_NAME_LEN,
  MSG_PANEL_NAME_INVALID_CHARS,
  MSG_PANEL_NAME_TOO_LONG,
  tooManyBoardsMessage,
  type SetupCommand,
} from './reader';

/** One set of rules for an Assistant command, whoever wrote it: the reader from a typed sentence, the offline
 * model, or a program over the command line / MCP (`run_command`, src/headless/assistantTools.ts). The command
 * JSON is checked here before any preview, so a command that did not come from the reader meets the same limits
 * as one that did: names, counts and at most `maxBoards` boards. Engineering values (ratings, cable sizes,
 * breakers, loads) have no place in this shape, so no command can set them. */

export type CommandEffect = 'create' | 'change';

export interface CommandPolicy {
  /** create = adds to the project; change = changes something that is already there. */
  effect: CommandEffect;
  /** How many confirmations the engineer gives before it is applied: 1 to create, 2 to change. */
  confirmations: 1 | 2;
}

/** create needs one confirmation (the preview); a change to what exists needs two. */
export function policyOf(command: SetupCommand): CommandPolicy {
  switch (command.kind) {
    case 'boards':
    case 'building':
    case 'jobFolder':
    case 'addCircuits':
    case 'copyBoard':
    case 'addBoard':
    case 'issueRevision':
      return { effect: 'create', confirmations: 1 };
    case 'projectDetails':
    case 'rename':
    case 'deleteBoard':
    case 'deleteCircuit':
    case 'moveBoard':
    case 'renameBuilding':
    case 'renameLevel':
      return { effect: 'change', confirmations: 2 };
  }
}

const BOARD_TYPES = ['MDB', 'SMDB', 'EMDB', 'ESMDB', 'DB', 'EDB', 'MCC', 'EMCC'] as const;
const MAX_TEXT = 120;
const MAX_LEVELS = 200;
const PANEL_NAME_RE = /^[A-Z0-9\-_.\s]+$/;

const text = z.string().trim().min(1).max(MAX_TEXT);
const boardType = z.enum(BOARD_TYPES);

const boardGroup = z.object({
  type: boardType,
  count: z.number().int().min(1),
  basis: z.enum(['total', 'floor', 'parent']),
  under: text.optional(),
  floors: z.union([
    z.object({ from: text, to: text }).strict(),
    z.object({ list: z.array(text).min(1).max(MAX_LEVELS) }).strict(),
  ]).optional(),
}).strict();

/** The JSON shape of a setup command (`SetupCommand` in reader.ts), checked strictly: unknown fields are refused. */
export const setupCommandSchema = z.union([
  z.object({
    kind: z.literal('projectDetails'),
    name: text.optional(), number: text.optional(), plot: text.optional(),
    owner: text.optional(), consultant: text.optional(), contractor: text.optional(),
  }).strict(),
  z.object({ kind: z.literal('building'), name: text, levels: z.array(text).max(MAX_LEVELS) }).strict(),
  z.object({ kind: z.literal('boards'), groups: z.array(boardGroup).min(1).max(20) }).strict(),
  z.object({ kind: z.literal('jobFolder'), template: text }).strict(),
  z.object({ kind: z.literal('addCircuits'), panel: text, count: z.number().int().min(1).max(24), spare: z.boolean() }).strict(),
  z.object({ kind: z.literal('copyBoard'), from: text, to: text }).strict(),
  z.object({ kind: z.literal('addBoard'), name: text, under: text }).strict(),
  z.object({ kind: z.literal('issueRevision'), description: text }).strict(),
  z.object({ kind: z.literal('deleteBoard'), panel: text }).strict(),
  z.object({ kind: z.literal('deleteCircuit'), circuit: text }).strict(),
  z.object({ kind: z.literal('moveBoard'), panel: text, to: text }).strict(),
  z.object({ kind: z.literal('renameBuilding'), from: text, to: z.string().trim().min(1).max(60) }).strict(),
  z.object({ kind: z.literal('renameLevel'), building: text, level: text, to: z.string().trim().min(1).max(60) }).strict(),
  z.object({
    kind: z.literal('rename'), mode: z.literal('byLevel'),
    types: z.array(boardType).min(1).optional(), level: text.optional(), building: text.optional(),
  }).strict(),
  z.object({ kind: z.literal('rename'), mode: z.literal('number'), type: boardType, start: z.number().int().min(1).max(999) }).strict(),
  z.object({ kind: z.literal('rename'), mode: z.literal('one'), from: text, to: text }).strict(),
]);

export type CommandCheck =
  | { ok: true; command: SetupCommand; policy: CommandPolicy }
  | { ok: false; message: string };

/** Boards a command asks for, counted as written (a per-floor or per-parent count is a lower bound). */
function requestedBoards(command: SetupCommand): number {
  return command.kind === 'boards' ? command.groups.reduce((n, g) => n + g.count, 0) : 0;
}

/** Checks a command before it is previewed: its shape, the panel name rules and the board limit. */
export function checkCommand(input: unknown, maxBoards: number = DEFAULT_MAX_BOARDS): CommandCheck {
  const parsed = setupCommandSchema.safeParse(input);
  if (!parsed.success) {
    const first = parsed.error.issues[0];
    const where = first?.path.length ? ` (${first.path.join('.')})` : '';
    return { ok: false, message: `Not a command this app takes${where}: ${first?.message ?? 'wrong shape'}.` };
  }
  let command = parsed.data as SetupCommand;
  if (command.kind === 'rename' && command.mode === 'one') {
    const to = command.to.toUpperCase();
    if (to.length > MAX_PANEL_NAME_LEN) return { ok: false, message: MSG_PANEL_NAME_TOO_LONG };
    if (!PANEL_NAME_RE.test(to)) return { ok: false, message: MSG_PANEL_NAME_INVALID_CHARS };
    command = { ...command, to };
  }
  if (command.kind === 'copyBoard' || command.kind === 'addBoard') {
    const name = (command.kind === 'copyBoard' ? command.to : command.name).toUpperCase();
    if (name.length > MAX_PANEL_NAME_LEN) return { ok: false, message: MSG_PANEL_NAME_TOO_LONG };
    if (!PANEL_NAME_RE.test(name)) return { ok: false, message: MSG_PANEL_NAME_INVALID_CHARS };
    command = command.kind === 'copyBoard' ? { ...command, to: name } : { ...command, name };
  }
  if (requestedBoards(command) > maxBoards) return { ok: false, message: tooManyBoardsMessage(maxBoards) };
  return { ok: true, command, policy: policyOf(command) };
}
