// @vitest-environment node
import fs from 'node:fs';
import { createRequire } from 'node:module';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js';
import { sampleProject } from '../data/sampleProject';
import { runCalculations } from '../calc/runs';
import { CHANGES_OFF, liveAnswer, type LiveChangeAsk, type LiveState } from '../model/liveLink';
import { gateOf, incomingProject } from '../model/liveChanges';
import { callTool, groupOf, toolByName, type ToolContext } from './tools';
import { LIVE_FILE, LIVE_OFF, liveInfo } from './live';
import { LIVE_REF, resolveProject } from './project';
import { createMcp, mcpConfig } from './mcp';

/** Live link (MCP plan steps 5 and 6): the app's side (electron/liveLink.cjs, src/model/liveLink.ts) and lvds's side
 * (src/headless/live.ts, liveTools.ts, editTools.ts editLive) together, over a real local connection. The window's
 * cards and undo buttons are tested in src/components/McpChangesPanel.test.tsx. */

interface Link { start(): Promise<{ on: boolean; clients: number }>; stop(): Promise<{ on: boolean; clients: number }>; status(): { on: boolean; clients: number } }
const require = createRequire(import.meta.url);
const app = require('../../electron/liveLink.cjs') as {
  createLiveLink(o: { dir: string; ask: (m: string, p: Record<string, unknown>) => Promise<unknown> }): Link;
  socketPathFor(dir: string, platform?: string, tmp?: string): string;
  connectionText(o: { execPath: string; script: string; write: boolean; appImage?: string }): string;
  LIVE_FILE: string;
};

let dir: string, folder: string, link: Link, ctx: ToolContext;
const gone: { panel?: string; circuit?: string; view?: string }[] = [];
let calculated = 0;
const state: LiveState = { project: sampleProject, unsaved: true, outOfDate: ['Voltage drop'], file: 'Villa.lvds', rev: 0, changes: 'off' };
/** The engineer's press on the next card (Ask each time, or a delete): true = Create / Apply / Delete, false = Decline / Keep it. */
let press = true;
const asked: LiveChangeAsk[] = [];
let undone = 0;

beforeAll(async () => {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), 'lvds-live-'));
  folder = fs.mkdtempSync(path.join(os.tmpdir(), 'lvds-live-projects-'));
  ctx = { folder, anywhere: false, appData: dir };
  link = app.createLiveLink({
    dir,
    ask: (method, params) => liveAnswer(method, params, state, {
      calculate: () => { calculated++; return runCalculations(state.project); },
      goTo: (go) => { gone.push(go); },
      snapshot: async (p) => p,
      // The window's side in short (src/components/McpChangesPanel.tsx useLiveChanges): a card, or Auto.
      change: async (c) => {
        asked.push(c);
        if (c.base !== state.rev) return { applied: false, note: 'stale' };
        const next = incomingProject(c.project);
        if (gateOf(state.changes === 'auto' ? 'auto' : 'ask', c.kind) !== 'apply' && !press) return { applied: false, note: c.kind === 'delete' ? 'kept' : 'declined' };
        state.project = next;
        state.rev++;
        return { applied: true, note: 'applied' };
      },
      undoLast: async () => { undone++; return { applied: true, note: 'undone' }; }
    })
  });
  await link.start();
});
afterAll(async () => {
  await link.stop();
  fs.rmSync(dir, { recursive: true, force: true });
  fs.rmSync(folder, { recursive: true, force: true });
});

const run = async (name: string, args: Record<string, unknown> = {}) => (await callTool(toolByName(name)!, args, ctx)) as Record<string, unknown>;

describe('live link', () => {
  it('the app writes where it listens and a key, readable by this user only', () => {
    expect(app.LIVE_FILE).toBe(LIVE_FILE);
    const info = liveInfo(dir)!;
    expect(info.key).toMatch(/^[0-9a-f]{64}$/);
    if (process.platform !== 'win32') expect(fs.statSync(path.join(dir, LIVE_FILE)).mode & 0o077).toBe(0);
    expect(app.socketPathFor('D:\\LV Design Studio\\data', 'win32')).toMatch(/^\\\\\.\\pipe\\lvds-live-[0-9a-f]{16}$/);
    expect(app.socketPathFor(`/${'x'.repeat(120)}`, 'darwin', '/tmp')).toMatch(/^\/tmp\/lvds-live-[0-9a-f]{16}\.sock$/);
  });

  it('app_status, run_calculations and go_to are core tools that read only', () => {
    for (const n of ['app_status', 'run_calculations', 'go_to']) {
      expect(toolByName(n)?.writes).toBeFalsy();
      expect(groupOf(toolByName(n)!)).toBe('core');
    }
  });

  it('app_status reports the open project', async () => {
    expect(await run('app_status')).toEqual({ open: true, changes: 'off', unsaved: true, savedToFile: true, resultsOutOfDate: ['Voltage drop'], panels: sampleProject.boards.length, circuits: sampleProject.feeders.length });
  });

  it('the read tools take "@open" and answer as for its file', async () => {
    fs.writeFileSync(path.join(folder, 'Villa.json'), JSON.stringify(sampleProject));
    expect(await run('project_summary', { project: LIVE_REF })).toEqual(await run('project_summary', { project: 'Villa' }));
    expect(await run('list_panels', { project: '@OPEN' })).toEqual(await run('list_panels', { project: 'Villa' }));
  });

  it('run_calculations runs them in the app', async () => {
    const r = await run('run_calculations');
    expect(calculated).toBe(1);
    expect(r.feeders).toBe(runCalculations(sampleProject).results.length);
  });

  it('go_to opens a view, a panel or a circuit, and refuses what is not there', async () => {
    expect(await run('go_to', { panel: 'smdb-gf' })).toEqual({ opened: 'SMDB-GF' });
    expect(await run('go_to', { circuit: 'GF-LTG' })).toEqual({ opened: 'SMDB-GF / GF-LTG' });
    expect(await run('go_to', { view: 'schedule', panel: 'MDB-1' })).toEqual({ opened: 'schedule / MDB-1' });
    expect(gone).toEqual([{ panel: 'SMDB-GF' }, { panel: 'SMDB-GF', circuit: 'GF-LTG' }, { view: 'schedule', panel: 'MDB-1' }]);
    await expect(run('go_to', { panel: 'NOPE' })).rejects.toThrow('No panel "NOPE"');
    await expect(run('go_to', {})).rejects.toThrow('Give a view, a panel or a circuit');
    expect(gone).toHaveLength(3);
  });

  it('reads only while changes are off in the app', async () => {
    expect(() => resolveProject({ ref: '@open', folder, anywhere: false })).toThrow(/saved project files only/);
    await expect(run('add_panel', { project: '@open', kind: 'DB', fedFrom: 'MDB-1', mode: 'apply' })).rejects.toThrow(CHANGES_OFF);
    await expect(run('undo_last')).rejects.toThrow(CHANGES_OFF);
    expect(asked).toHaveLength(0);
  });

  describe('changes to the open project (step 6)', () => {
    const boards = () => state.project.boards.map((b) => b.id);
    const reset = (changes: LiveState['changes']) => { state.project = sampleProject; state.rev = 0; state.changes = changes; press = true; asked.length = 0; };

    it('a preview changes nothing; an apply is sent to the app with the whole project, as a create', async () => {
      reset('ask');
      const preview = await run('add_panel', { project: '@open', kind: 'DB', id: 'DB-NEW', fedFrom: 'MDB-1' });
      expect(preview.mode).toBe('preview');
      expect(asked).toHaveLength(0);
      const r = await run('add_panel', { project: '@open', kind: 'DB', id: 'DB-NEW', fedFrom: 'MDB-1', mode: 'apply' });
      expect(r).toMatchObject({ mode: 'done', written: true, inApp: true });
      expect(asked[0]).toMatchObject({ tool: 'add_panel', kind: 'create', base: 0, check: false });
      expect(boards()).toContain('DB-NEW');
    });

    it('Ask each time: a declined change leaves the project as it was', async () => {
      reset('ask');
      press = false;
      const r = await run('rename_panels', { project: '@open', renames: [{ from: 'DB-GF1', to: 'DB-G1' }], mode: 'apply' });
      expect(r).toMatchObject({ mode: 'not applied', written: false, note: 'declined' });
      expect(asked[0].kind).toBe('change');
      expect(boards()).toContain('DB-GF1');
    });

    it('Auto: applied without a press; a delete still asks, and Keep it keeps the panel', async () => {
      reset('auto');
      press = false;
      expect((await run('add_panel', { project: '@open', kind: 'DB', id: 'DB-AUTO', fedFrom: 'MDB-1', mode: 'apply' })).written).toBe(true);
      const del = await run('delete_panel', { project: '@open', panel: 'DB-AUTO', approvedBy: 'Engineer', mode: 'apply' });
      expect(del).toMatchObject({ mode: 'not applied', note: 'kept' });
      expect(asked.map((a) => a.kind)).toEqual(['create', 'delete']);
      expect(boards()).toContain('DB-AUTO');
    });

    it('sizes come from the app\'s own calculation, as a proposal marked for the engineer\'s check', async () => {
      reset('auto');
      state.project = { ...sampleProject, feeders: sampleProject.feeders.map((f) => (f.id === 'GF-SKT' ? { ...f, cableCsaMm2: 1.5 } : f)) };
      const r = await run('size_circuits', { project: '@open', scope: 'failing', mode: 'propose' });
      expect(r.written).toBe(true);
      expect(asked[0]).toMatchObject({ tool: 'size_circuits', kind: 'create', check: true });
      // A proposal in Reports → Changes: the design keeps its cable until the engineer applies it.
      const mods = state.project.modifications ?? [];
      expect(mods[mods.length - 1]?.status).toBe('proposed');
      expect(state.project.feeders.find((f) => f.id === 'GF-SKT')!.cableCsaMm2).toBe(1.5);
    });

    it('set_supply (values from the AI program) and the file tools stay with saved files', async () => {
      reset('auto');
      await expect(run('set_supply', { project: '@open', panel: 'MDB-1', mode: 'apply' })).rejects.toThrow(/saved project files only/);
      await expect(run('undo_change', { project: '@open' })).rejects.toThrow(/saved project files only/);
      expect(asked).toHaveLength(0);
    });

    it('undo_last asks the app to take back the AI program\'s last step', async () => {
      reset('ask');
      expect(await run('undo_last')).toEqual({ applied: true, note: 'undone' });
      expect(undone).toBe(1);
      reset('off');
    });
  });

  it('MCP hides the open project\'s names as it does a file\'s', async () => {
    const [a, b] = InMemoryTransport.createLinkedPair();
    const client = new Client({ name: 'test', version: '1.0' });
    await Promise.all([createMcp({ ...ctx, hideNames: true }, '1.0').connect(a), client.connect(b)]);
    const res = await client.callTool({ name: 'project_summary', arguments: { project: '@open' } });
    const text = (res.content as { text: string }[])[0].text;
    expect(res.isError).toBeFalsy();
    expect(text).not.toContain(sampleProject.name);
    expect(text).toContain('"panels":');
    await client.close();
  });

  it('a request without the key is refused and the connection closed', async () => {
    const info = liveInfo(dir)!;
    const answer = await new Promise<string>((resolve, reject) => {
      let buf = '';
      const c = net.createConnection(info.path, () => c.write(`${JSON.stringify({ key: '0'.repeat(64), id: 1, method: 'project' })}\n`));
      c.setEncoding('utf-8');
      c.on('data', (d: Buffer | string) => { buf += String(d); });
      c.on('close', () => resolve(buf));
      c.on('error', reject);
    });
    expect(JSON.parse(answer)).toEqual({ ok: false, error: 'Refused: wrong key.' });
    expect(answer).not.toContain('Demonstration');
  });

  it('when switched off, the tools say how to turn it on and the key is gone', async () => {
    await link.stop();
    expect(fs.existsSync(path.join(dir, LIVE_FILE))).toBe(false);
    await expect(run('app_status')).rejects.toThrow(LIVE_OFF);
    await link.start();
    expect((await run('app_status')).open).toBe(true);
  });
});

describe('connection details copied from the app', () => {
  const script = path.resolve('electron/liveLink.cjs'); // any file that exists
  it('are what lvds mcp-config prints for the installed app, read only unless asked', () => {
    for (const write of [false, true]) {
      expect(JSON.parse(app.connectionText({ execPath: '/app/LV', script, write }))).toEqual(mcpConfig({ execPath: '/app/LV', script, electron: true }, write));
    }
    expect(app.connectionText({ execPath: '/app/LV', script, write: false })).not.toContain('--write');
  });
  it('are refused, with the reason, when they would not work', () => {
    expect(() => app.connectionText({ execPath: '/app/LV', script: '/none/lvds.mjs', write: false })).toThrow(/not in this copy/);
    expect(() => app.connectionText({ execPath: '/tmp/.mount/lv', script, write: false, appImage: '/home/x/LV.AppImage' })).toThrow(/AppImage/);
  });
});
