// @vitest-environment node
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { sampleProject } from '../data/sampleProject';
import type { Project } from '../types';
import { parseProject } from './project';
import { callTool, toolByName, type ToolContext } from './tools';
import { readLog } from './write';
import { readCommand } from '../assistant/reader';

let root: string, folder: string;
let ctx: ToolContext;
const blank: Project = { ...sampleProject, id: 'proj-blank', boards: [], feeders: [] };
const project = () => parseProject(fs.readFileSync(path.join(folder, 'Blank.json'), 'utf-8'), 'Blank.json');
// eslint-disable-next-line @typescript-eslint/no-explicit-any -- tool results are checked field by field
const run = async (name: string, args: Record<string, unknown>): Promise<Record<string, any>> => (await callTool(toolByName(name)!, args, ctx)) as Record<string, any>;
const reading = readCommand('1 MDB feeding 3 SMDBs');
if (reading.type !== 'setup') throw new Error('the reader no longer reads the test sentence');
const boards = reading.command;

beforeAll(() => {
  root = fs.mkdtempSync(path.join(os.tmpdir(), 'lvds-assistant-'));
  process.env.LVDS_APP_DATA = path.join(root, 'app');
});
afterAll(() => { delete process.env.LVDS_APP_DATA; fs.rmSync(root, { recursive: true, force: true }); });
beforeEach(() => {
  folder = fs.mkdtempSync(path.join(root, 'projects-'));
  fs.writeFileSync(path.join(folder, 'Blank.json'), JSON.stringify(blank, null, 2));
  ctx = { folder, anywhere: false, write: true };
});

describe('Assistant commands on the command line and MCP', () => {
  it('check_command says what the app takes and how many confirmations it needs', async () => {
    expect(await run('check_command', { command: boards })).toMatchObject({ ok: true, effect: 'create', confirmations: 1 });
    expect(await run('check_command', { command: { kind: 'rename', mode: 'one', from: 'DB-1', to: 'DB-GF' } })).toMatchObject({ ok: true, effect: 'change', confirmations: 2 });
    expect((await run('check_command', { command: { kind: 'delete', panel: 'DB-1' } })).ok).toBe(false);
  });

  it('run_command previews, then creates boards with a backup and a log line', async () => {
    const preview = await run('run_command', { project: 'Blank', command: boards });
    expect(preview).toMatchObject({ mode: 'preview', written: false });
    expect(preview.details.boards).toHaveLength(4);
    expect(project().boards).toHaveLength(0);
    const done = await run('run_command', { project: 'Blank', command: boards, mode: 'apply' });
    expect(done).toMatchObject({ mode: 'done', written: true });
    expect(project().boards.map((b) => b.id).sort()).toEqual([...preview.details.boards].sort());
    expect(readLog(folder).map((e) => e.tool)).toEqual(['run_command']);
  });

  it('a rename changes what exists, so it needs the preview summary typed back', async () => {
    await run('run_command', { project: 'Blank', command: boards, mode: 'apply' });
    const rename = { kind: 'rename', mode: 'one', from: 'SMDB-01', to: 'SMDB-GF' };
    const preview = await run('run_command', { project: 'Blank', command: rename });
    expect(preview.details).toMatchObject({ effect: 'change', confirmations: 2 });
    await expect(run('run_command', { project: 'Blank', command: rename, mode: 'apply' })).rejects.toThrow(/second confirmation/);
    await expect(run('run_command', { project: 'Blank', command: rename, mode: 'apply', confirm: 'yes' })).rejects.toThrow(/second confirmation/);
    expect(project().boards.some((b) => b.id === 'SMDB-GF')).toBe(false);
    await run('run_command', { project: 'Blank', command: rename, mode: 'apply', confirm: preview.summary });
    expect(project().boards.some((b) => b.id === 'SMDB-GF')).toBe(true);
  });

  it('refuses engineering values, the board limit and the job folder', async () => {
    await expect(run('run_command', { project: 'Blank', command: { kind: 'boards', groups: [{ type: 'MDB', count: 1, basis: 'total', ratingA: 1600 }] } })).rejects.toThrow();
    await expect(run('run_command', { project: 'Blank', command: { kind: 'boards', groups: [{ type: 'DB', count: 60, basis: 'total' }] } })).rejects.toThrow(/Too many boards/);
    await expect(run('run_command', { project: 'Blank', command: { kind: 'jobFolder', template: 'villa' } })).rejects.toThrow(/in the app/);
    expect(readLog(folder)).toEqual([]);
  });

  it('mv_schedule gives the MV side substation schedule', async () => {
    const s = await run('mv_schedule', { project: 'Blank' });
    expect(Array.isArray(s.rows)).toBe(true);
    expect(s.total).toBeDefined();
    expect(typeof s.limitPct).toBe('number');
  });
});
