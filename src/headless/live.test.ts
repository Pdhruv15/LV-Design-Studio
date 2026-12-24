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
import { liveAnswer, type LiveState } from '../model/liveLink';
import { callTool, groupOf, toolByName, type ToolContext } from './tools';
import { LIVE_FILE, LIVE_OFF, liveInfo } from './live';
import { LIVE_REF, resolveProject } from './project';
import { createMcp, mcpConfig } from './mcp';

/** Live link (MCP plan step 5): the app's side (electron/liveLink.cjs, src/model/liveLink.ts) and lvds's side
 * (src/headless/live.ts, liveTools.ts) together, over a real local connection. Read only. */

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
const state: LiveState = { project: sampleProject, unsaved: true, outOfDate: ['Voltage drop'], file: 'Villa.lvds' };

beforeAll(async () => {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), 'lvds-live-'));
  folder = fs.mkdtempSync(path.join(os.tmpdir(), 'lvds-live-projects-'));
  ctx = { folder, anywhere: false, appData: dir };
  link = app.createLiveLink({
    dir,
    ask: (method, params) => liveAnswer(method, params, state, {
      calculate: () => { calculated++; return runCalculations(state.project); },
      goTo: (go) => { gone.push(go); },
      snapshot: async (p) => p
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
    expect(await run('app_status')).toEqual({ open: true, unsaved: true, savedToFile: true, resultsOutOfDate: ['Voltage drop'], panels: sampleProject.boards.length, circuits: sampleProject.feeders.length });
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

  it('changes go to saved files only: "@open" is refused by the tools that write', async () => {
    expect(() => resolveProject({ ref: '@open', folder, anywhere: false })).toThrow(/can only be read/);
    await expect(Promise.resolve().then(() => callTool(toolByName('add_panel')!, { project: '@open', kind: 'DB', fedFrom: 'MDB-1' }, { ...ctx, write: true }))).rejects.toThrow(/can only be read/);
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
