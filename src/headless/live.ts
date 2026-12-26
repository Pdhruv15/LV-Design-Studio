import fs from 'node:fs';
import net from 'node:net';
import path from 'node:path';
import type { Project } from '../types';
import { appDataDir, LIVE_REF, parseProject } from './project';

/** Live link, `lvds` side (MCP plan steps 5 and 6): asks the desktop app about the project open in it, over the local
 * connection the app opens while Preferences → Appearance & saving → "Let an AI program read the project open in this
 * window" is on (electron/liveLink.cjs). The app writes where it listens and a new key to live-link.json in its data
 * folder at each start. Reading changes nothing. A change (askChange) is sent to the app only when "Let it change the open
 * project too" is on there, and the app applies it after the engineer's press, or at once in Auto (src/model/liveChanges.ts). */

/** The file the app writes (electron/liveLink.cjs LIVE_FILE). */
export const LIVE_FILE = 'live-link.json';
/** How long to wait for the app (it gives itself 20 s to answer, and 10 minutes for the engineer's press on a change). */
const WAIT_MS = 25000;
const PRESS_WAIT_MS = 11 * 60 * 1000;
/** The largest answer read: a project file's limit plus room for the wrapping. */
const MAX_ANSWER_BYTES = 51 * 1024 * 1024;

export const LIVE_OFF = 'The live link is off. In LV Design Studio (the desktop app) open Profile & preferences → Appearance & saving and turn on "Let an AI program read the project open in this window", or use the saved project files.';
const NOT_RUNNING = 'LV Design Studio is not running with the live link on. Open the desktop app, or use the saved project files.';

interface LiveInfo { path: string; key: string }

/** Where the app listens and its key; undefined when the link is off (no file, or a file that is not the app's). */
export function liveInfo(dir = appDataDir()): LiveInfo | undefined {
  let raw: unknown;
  try {
    const file = path.join(dir, LIVE_FILE);
    if (!fs.lstatSync(file).isFile()) return undefined; // never through a link
    raw = JSON.parse(fs.readFileSync(file, 'utf-8'));
  } catch { return undefined; }
  const v = raw as { version?: unknown; path?: unknown; key?: unknown };
  if (v?.version !== 1 || typeof v.path !== 'string' || typeof v.key !== 'string' || !/^[0-9a-f]{64}$/.test(v.key)) return undefined;
  // Only the app's own kinds of address: a named pipe of its own, or a socket file.
  if (!(/^\\\\\.\\pipe\\lvds-live-[0-9a-f]{16}$/.test(v.path) || (path.isAbsolute(v.path) && /\.sock$/.test(v.path)))) return undefined;
  return { path: v.path, key: v.key };
}

/** One request to the app: resolves with its answer, or rejects with a message for the AI program. */
export function askApp(method: 'status' | 'project' | 'calculate' | 'goto' | 'change' | 'undo', params: Record<string, unknown> = {}, dir?: string): Promise<unknown> {
  const info = liveInfo(dir);
  if (!info) return Promise.reject(new Error(LIVE_OFF));
  return new Promise((resolve, reject) => {
    let buf = '', done = false;
    const conn = net.createConnection(info.path);
    const finish = (err: Error | undefined, value?: unknown) => {
      if (done) return;
      done = true;
      clearTimeout(timer);
      conn.destroy();
      if (err) reject(err); else resolve(value);
    };
    const timer = setTimeout(() => finish(new Error('LV Design Studio did not answer in time.')), method === 'change' || method === 'undo' ? PRESS_WAIT_MS : WAIT_MS);
    conn.setEncoding('utf-8');
    conn.on('connect', () => conn.write(`${JSON.stringify({ key: info.key, id: 1, method, params })}\n`));
    conn.on('data', (chunk: Buffer | string) => {
      // A whole project can come back: look for the end of the line only in what just came.
      const from = buf.length;
      buf += String(chunk);
      if (buf.length > MAX_ANSWER_BYTES) { finish(new Error('The answer from LV Design Studio is too large.')); return; }
      const nl = buf.indexOf('\n', from);
      if (nl < 0) return;
      let msg: { ok?: unknown; result?: unknown; error?: unknown };
      try { msg = JSON.parse(buf.slice(0, nl)); } catch { finish(new Error('LV Design Studio sent an answer that could not be read.')); return; }
      if (msg.ok === true) finish(undefined, msg.result);
      else finish(new Error(typeof msg.error === 'string' ? msg.error.slice(0, 500) : 'LV Design Studio could not answer.'));
    });
    conn.on('error', (e: NodeJS.ErrnoException) => finish(new Error(['ENOENT', 'ECONNREFUSED', 'EPIPE'].includes(e.code ?? '') ? NOT_RUNNING : `Could not reach LV Design Studio (${e.code ?? e.message}).`)));
    conn.on('close', () => finish(new Error('LV Design Studio closed the link before answering.')));
  });
}

export interface LiveProject { project: Project; file: string; rev: number }

/** The project open in the app, checked like a file (shape check and migration, in memory only), its file name when it
 * was saved to one (so MCP can hide it) and its rev (a change made on it is refused once the project changed in the app).
 * full: as it is in the app, drawn work included, for a change (the app sends it only while changes are on). */
export function liveProject(dir?: string, full = false): Promise<LiveProject> {
  // One tool call reads it twice when names are hidden (to hide them, then to answer): one request serves both.
  const key = `${full ? 'full:' : ''}${dir ?? ''}`;
  const hit = recent.get(key);
  if (hit && Date.now() - hit.at < REUSE_MS) return hit.p;
  const p = readLive(dir, full);
  recent.set(key, { at: Date.now(), p });
  p.catch(() => recent.delete(key));
  return p;
}
const REUSE_MS = 1000;
const recent = new Map<string, { at: number; p: Promise<LiveProject> }>();

async function readLive(dir: string | undefined, full: boolean): Promise<LiveProject> {
  const r = await askApp('project', full ? { full: true } : {}, dir) as { project?: unknown; file?: unknown; rev?: unknown } | undefined;
  if (!r || typeof r !== 'object' || !r.project) throw new Error('LV Design Studio sent no project.');
  const file = typeof r.file === 'string' && r.file ? path.basename(r.file) : LIVE_REF;
  return { project: parseProject(JSON.stringify(r.project), 'The open project'), file, rev: typeof r.rev === 'number' ? r.rev : -1 };
}

/** What the app did with a change: applied (after the engineer's press, or in Auto), or not, and why. */
export interface LiveChangeAnswer { applied: boolean; note: string }

/** Sends a change to the app: the whole project after it, made on the copy with this rev. Waits for the engineer's press
 * (up to 10 minutes) unless the project is in Auto there. */
export async function askChange(change: { tool: string; kind: 'create' | 'change' | 'delete'; summary: string; warnings: string[]; check: boolean; base: number; project: Project; client?: string }, dir?: string): Promise<LiveChangeAnswer> {
  recent.clear(); // the next read sees the change
  const r = await askApp('change', change as unknown as Record<string, unknown>, dir) as Partial<LiveChangeAnswer> | undefined;
  recent.clear();
  return { applied: r?.applied === true, note: typeof r?.note === 'string' ? r.note.slice(0, 500) : '' };
}
