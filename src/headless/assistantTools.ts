import { z } from 'zod';
import { checkCommand, setupCommandSchema } from '../assistant/policy';
import { previewSetup } from '../assistant/setup';
import { applyHierarchy } from '../model/hierarchy';
import type { Project } from '../types';
import { edit } from './editTools';
import type { Tool } from './tools';

/** The Project Assistant's commands from the command line, MCP and the local API: the same command JSON the
 * Assistant panel and the offline model use (`SetupCommand`, src/assistant/reader.ts), checked by the same rules
 * (src/assistant/policy.ts) and previewed by the same code (`previewSetup`). No command sets a rating, cable size,
 * breaker or load. A command that changes what exists (rename, project details) needs the preview's summary
 * typed back as `confirm`, the second confirmation. */

const project = z.string().describe('Project file name in the projects folder, as given by list_projects; "@open" = the project open in the desktop app (see app_status)');
const command = setupCommandSchema.describe('One Assistant command, e.g. {"kind":"boards","groups":[{"type":"MDB","count":1,"basis":"total"},{"type":"SMDB","count":3,"basis":"parent","under":"MDB"}]}');
const mode = z.enum(['preview', 'apply']).default('preview').describe('preview = show what would change, nothing is written; apply = change the project file (a backup is kept; undo_change puts it back)');

function planned(p: Project, input: unknown, write: boolean, confirm: unknown) {
  const checked = checkCommand(input);
  if (!checked.ok) throw new Error(checked.message);
  const { command: c, policy } = checked;
  if (c.kind === 'jobFolder') throw new Error('The job folder makes folders on disk: make it in the app (Project Assistant or Projects).');
  const preview = previewSetup(p, c);
  let next: Project;
  let details: Record<string, unknown>;
  switch (preview.kind) {
    case 'boards':
      if (!preview.plan.ok) throw new Error(`Cannot create these boards: ${preview.plan.checks.filter((x) => x.level === 'bad').map((x) => x.text).join('; ')}`);
      next = applyHierarchy(p, preview.plan);
      details = { boards: preview.plan.boards.map((b) => b.id), incomers: preview.plan.feeders.length, checks: preview.plan.checks };
      break;
    case 'building':
      next = preview.next;
      details = { added: preview.added };
      break;
    case 'details':
      next = preview.next;
      details = { changed: preview.changed };
      break;
    case 'edit':
    case 'change':
      next = preview.next;
      details = {};
      break;
    case 'rename':
      if (!preview.next) throw new Error(`Cannot rename: ${preview.problems.join('; ')}`);
      next = preview.next;
      details = { pairs: preview.pairs, skipped: preview.skipped };
      break;
    case 'ask':
      throw new Error(preview.ask);
    case 'refused':
      throw new Error(preview.message);
    default:
      throw new Error('That command is not supported here.');
  }
  if (write && policy.confirmations === 2 && confirm !== preview.summary) {
    throw new Error(`This changes what is already in the project, so it needs a second confirmation: after the engineer agrees, call again with confirm "${preview.summary}".`);
  }
  return { next, summary: preview.summary, details: { command: c, effect: policy.effect, confirmations: policy.confirmations, ...details } };
}

export const ASSISTANT_TOOLS: Tool[] = [
  {
    name: 'check_command',
    title: 'Check an Assistant command',
    description: 'Checks one Project Assistant command (the JSON the Assistant panel uses) without a project: whether the app takes it, and whether it creates (one confirmation) or changes what exists (two). Nothing is read or written.',
    input: { command: z.unknown().describe('The command JSON to check') },
    run: (a) => {
      const res = checkCommand(a.command);
      return res.ok ? { ok: true, command: res.command, effect: res.policy.effect, confirmations: res.policy.confirmations } : { ok: false, message: res.message };
    }
  },
  {
    name: 'run_command',
    title: 'Run an Assistant command',
    description: 'Runs one Project Assistant command on a project: create boards (MDB feeding SMDBs and DBs), a building with its levels, project details, or rename panels (by level, renumber, or one name). The same checks and preview as the Assistant panel; no ratings, cable sizes, breakers or loads. Preview first; a change to what exists (rename, project details) also needs the preview\'s summary as confirm when applied.',
    input: {
      project,
      command,
      mode,
      confirm: z.string().optional().describe('For a change to what exists: the preview\'s summary, word for word, once the engineer has confirmed it a second time')
    },
    usesProject: true, writes: true,
    run: (a, ctx) => {
      const write = a.mode === 'apply';
      return edit(a, ctx, 'run_command', write, (p) => planned(p, a.command, write, a.confirm));
    }
  }
];
