// Live link (MCP plan step 5, read side): while the switch in Preferences is on, `lvds mcp` can read the project open
// in the app, run its calculations and open a board or view, over a local connection on this computer only (a Unix
// socket in the app's data folder, a named pipe on Windows). Each start writes a new random key to live-link.json in
// the app's data folder (readable by this user only); every request carries it. Nothing here changes a project: the
// app answers from what it shows. A change (MCP plan step 6) goes to the window, which applies it after the engineer's
// press, or at once in Auto (src/model/liveChanges.ts). Plain Node, so it can be unit tested.

const crypto = require('node:crypto');
const fs = require('node:fs');
const net = require('node:net');
const path = require('node:path');

/** The file `lvds mcp` reads to find the app (src/headless/live.ts LIVE_FILE). */
const LIVE_FILE = 'live-link.json';
/** What a request may ask (src/headless/live.ts). */
const METHODS = new Set(['status', 'project', 'calculate', 'goto', 'change', 'undo']);
/** One request line (a change carries the whole project), and how long the app has to answer one: a change waits for
 * the engineer's press. */
const MAX_REQUEST_BYTES = 51 * 1024 * 1024;
const ANSWER_MS = 20000;
const PRESS_MS = 10 * 60 * 1000;
const answerMs = (method) => (method === 'change' || method === 'undo' ? PRESS_MS : ANSWER_MS);
/** AI programs connected at once. */
const MAX_CLIENTS = 8;

/** Where the link listens: a named pipe on Windows (named from the data folder, so two users never share one), else a
 * socket in the data folder, or in the temporary folder when that path is too long for a socket (about 100 characters). */
function socketPathFor(dir, platform = process.platform, tmp = require('node:os').tmpdir()) {
  const tag = crypto.createHash('sha256').update(dir).digest('hex').slice(0, 16);
  if (platform === 'win32') return `\\\\.\\pipe\\lvds-live-${tag}`;
  const inDir = path.join(dir, 'live.sock');
  return Buffer.byteLength(inDir) < 100 ? inDir : path.join(tmp, `lvds-live-${tag}.sock`);
}

/** Same length and same bytes, compared in constant time. */
function keyMatches(given, key) {
  if (typeof given !== 'string') return false;
  const a = Buffer.from(given), b = Buffer.from(key);
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}

/** One request line, checked: { key, id, method, params }. Throws a short reason. */
function parseRequest(line, key) {
  let msg;
  try { msg = JSON.parse(line); } catch { throw new Error('not JSON'); }
  if (!msg || typeof msg !== 'object' || Array.isArray(msg)) throw new Error('not a request');
  if (!keyMatches(msg.key, key)) throw new Error('wrong key');
  if (!METHODS.has(msg.method)) throw new Error('unknown request');
  const params = msg.params === undefined ? {} : msg.params;
  if (!params || typeof params !== 'object' || Array.isArray(params)) throw new Error('params is not an object');
  return { id: msg.id, method: msg.method, params };
}

/**
 * The link. `ask(method, params, signal)` asks the app's window and resolves with its answer; the signal aborts when the
 * AI program goes away or the time is up, so a card waiting for a press is taken down. `onClients(n)` is told when the
 * number of connected AI programs changes.
 */
function createLiveLink({ dir, ask, onClients = () => {}, platform = process.platform }) {
  let server, key, file, sock;
  const clients = new Set();
  const changed = () => onClients(clients.size);

  function removeFiles() {
    try { if (file) fs.rmSync(file, { force: true }); } catch { /* already gone */ }
    // A socket file left by a crash would stop the next start (Windows pipes leave nothing).
    try { if (sock && platform !== 'win32' && fs.lstatSync(sock).isSocket()) fs.rmSync(sock); } catch { /* none */ }
  }

  function serve(conn) {
    if (clients.size >= MAX_CLIENTS) { conn.destroy(); return; }
    clients.add(conn);
    changed();
    let buf = '';
    const open = new Set();
    const reply = (msg) => { if (!conn.destroyed) conn.write(`${JSON.stringify(msg)}\n`); };
    conn.setEncoding('utf-8');
    conn.on('data', (chunk) => {
      // A change carries the whole project: look for the end of the line only in what just came.
      const from = buf.length;
      buf += chunk;
      let nl = buf.indexOf('\n', from);
      if (nl < 0 && buf.length > MAX_REQUEST_BYTES) { reply({ ok: false, error: 'Request too large.' }); conn.destroy(); return; }
      for (; nl >= 0; nl = buf.indexOf('\n')) {
        const line = buf.slice(0, nl);
        buf = buf.slice(nl + 1);
        if (!line.trim()) continue;
        let req;
        try { req = parseRequest(line, key); } catch (e) {
          reply({ ok: false, error: `Refused: ${e.message}.` });
          if (e.message === 'wrong key') conn.destroy();
          continue;
        }
        const id = typeof req.id === 'string' || typeof req.id === 'number' ? req.id : null;
        const stop = new AbortController();
        open.add(stop);
        let timer;
        Promise.race([
          Promise.resolve().then(() => ask(req.method, req.params, stop.signal)),
          new Promise((_r, reject) => { timer = setTimeout(() => { stop.abort(); reject(new Error('LV Design Studio did not answer in time.')); }, answerMs(req.method)); })
        ]).then((result) => reply({ id, ok: true, result }), (e) => reply({ id, ok: false, error: String((e && e.message) || e) }))
          .finally(() => { clearTimeout(timer); open.delete(stop); });
      }
    });
    const gone = () => { for (const s of open) s.abort(); open.clear(); if (clients.delete(conn)) changed(); };
    conn.on('close', gone);
    conn.on('error', gone);
  }

  /** Starts listening and writes a new key. Resolves once the link is up. */
  async function start() {
    if (server) return status();
    sock = socketPathFor(dir, platform);
    file = path.join(dir, LIVE_FILE);
    key = crypto.randomBytes(32).toString('hex');
    removeFiles();
    fs.mkdirSync(dir, { recursive: true });
    server = net.createServer(serve);
    await new Promise((resolve, reject) => {
      server.once('error', reject);
      server.listen(sock, () => { server.off('error', reject); resolve(); });
    }).catch((e) => { server = undefined; throw e; });
    if (platform !== 'win32') { try { fs.chmodSync(sock, 0o600); } catch { /* the key still guards it */ } }
    const tmp = `${file}.${process.pid}.tmp`;
    fs.writeFileSync(tmp, JSON.stringify({ version: 1, path: sock, key, pid: process.pid }), { mode: 0o600 });
    fs.renameSync(tmp, file);
    return status();
  }

  /** Stops listening, ends every connection and removes the key. */
  async function stop() {
    const s = server;
    server = undefined;
    for (const c of clients) c.destroy();
    clients.clear();
    changed();
    if (s) await new Promise((resolve) => s.close(() => resolve()));
    removeFiles();
    key = undefined;
    return status();
  }

  function status() { return { on: !!server, clients: clients.size }; }

  return { start, stop, set: (on) => (on ? start() : stop()), status };
}

/** The "mcpServers" entry an AI program needs to start `lvds mcp` from this copy of the app, as text to paste: the same
 * as `lvds mcp-config` prints (src/headless/mcp.ts mcpConfig). Throws the reason when there is nothing to start. */
function connectionText({ execPath, script, write, appImage }) {
  // An AppImage is unpacked to a new temporary folder at each start: its paths would not work the next time.
  if (appImage) throw new Error('the AppImage has no fixed place for the MCP server. Extract it (--appimage-extract) and start the app from that folder.');
  if (!fs.existsSync(script)) throw new Error('the MCP server (lvds.mjs) is not in this copy of the app.');
  return JSON.stringify({
    mcpServers: { 'lv-design-studio': { command: execPath, args: [script, 'mcp', ...(write ? ['--write'] : [])], env: { ELECTRON_RUN_AS_NODE: '1' } } }
  }, null, 2);
}

module.exports = { createLiveLink, connectionText, socketPathFor, parseRequest, keyMatches, answerMs, LIVE_FILE, METHODS, MAX_REQUEST_BYTES, ANSWER_MS, PRESS_MS, MAX_CLIENTS };
