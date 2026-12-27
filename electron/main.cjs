const { app, BrowserWindow, session, ipcMain, dialog, shell, screen, clipboard } = require('electron');
const path = require('node:path');
const fs = require('node:fs');
const os = require('node:os');
const check = require('./ipcValidate.cjs');
const database = require('./database.cjs');
const projectFiles = require('./projectFiles.cjs');
const trust = require('./trust.cjs');
const windowPlace = require('./windowPlace.cjs');
const { LIMITS, readTextFileLimited, readJsonLimited } = require('./limits.cjs');
const { runJsonProcess } = require('./engineRunner.cjs');
const safeFs = require('./safeFs.cjs');
const { htmlToPdf, htmlToPrinter, printerList, pdfSession, SHEETS } = require('./pdfRender.cjs');
const cadFile = require('./cadFile.cjs');
const errorLog = require('./errorLog.cjs');
const folderTemplates = require('./folderTemplates.cjs');
const projectFolders = require('./projectFolders.cjs');
const folderScan = require('./folderScan.cjs');
const betaUpdate = require('./betaUpdate.cjs');
const liveLink = require('./liveLink.cjs');

// `lvds` (the command line) exports drawings and PDFs through this app with --lvds-headless-export:
// no window and none of the app's start-up, only the export (headlessExport.cjs).
const headless = process.argv.includes('--lvds-headless-export');
if (headless) require('./headlessExport.cjs');

const isDev = !app.isPackaged;
/** The app's own page: the bundled index.html, or in development the exact dev-server origin (LVDS_DEV_URL,
 * default http://127.0.0.1:5173). Development builds load from that server and must never be distributed. */
const DEV_ORIGIN = isDev ? trust.devUrlFrom() : undefined;
const ENTRY_FILE = path.join(__dirname, '..', 'dist', 'index.html');
const isAppUrl = trust.appUrlTest({ isDev, devOrigin: DEV_ORIGIN, entryFile: ENTRY_FILE });
const isAppOrigin = trust.appOriginTest({ isDev, devOrigin: DEV_ORIGIN });

// Settings file lives in the OS user-data folder (not synced) and stores
// only ONE thing: the path to the projects folder, which the user can
// point at a Google Drive / OneDrive / Dropbox sync folder.
const settingsPath = path.join(app.getPath('userData'), 'settings.json');

const DEFAULT_PROJECTS = () => path.join(os.homedir(), 'LV Design Studio Projects');
/** Settings, with every field checked: a folder or program path is an absolute path, else it is left out
 * (a damaged settings file falls back to the defaults rather than crashing on a wrong type). */
function readSettings() {
  let raw;
  try { raw = readJsonLimited(settingsPath, LIMITS.settingsBytes, 'settings.json'); } catch { raw = {}; }
  const absPath = (v) => (typeof v === 'string' && v.length < 4096 && path.isAbsolute(v) ? v : undefined);
  const out = { projectsFolder: absPath(raw && raw.projectsFolder) || DEFAULT_PROJECTS() };
  const db = absPath(raw && raw.databaseFolder);
  const py = absPath(raw && raw.pythonPath);
  if (db) out.databaseFolder = db;
  if (py) out.pythonPath = py;
  return out;
}

function writeSettings(settings) {
  fs.mkdirSync(path.dirname(settingsPath), { recursive: true });
  safeFs.replaceFile(settingsPath, JSON.stringify(settings, null, 2)); // atomic, private, never through a link
}

function ensureProjectsFolder() {
  const { projectsFolder, databaseFolder } = readSettings();
  database.setFolder(databaseFolder);
  fs.mkdirSync(projectsFolder, { recursive: true });
  return projectsFolder;
}

let win;
const logDir = path.join(app.getPath('userData'), 'logs');

/** Every IPC handler goes through this: only the app's own page in its main window, top frame, may call. */
const handle = trust.trustedHandler(ipcMain, () => win, isAppUrl, (channel, why) => console.warn(`[lvds] refused IPC ${channel}: ${why}`));
/** The window a dialog belongs to: the (already checked) sender's. */
const ownerOf = (evt) => BrowserWindow.fromWebContents(evt.sender) ?? win;

function createWindow() {
  win = new BrowserWindow({
    width: 1440,
    height: 900,
    minWidth: 1000,
    minHeight: 640,
    backgroundColor: '#15171A',
    webPreferences: {
      preload: path.join(__dirname, 'preload.cjs'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      webSecurity: true,
      webviewTag: false
    }
  });

  errorLog.watchWindow(win, { dialog, version: app.getVersion(), log: (text) => errorLog.appendError(logDir, text), quit: () => app.quit() });

  // The app never navigates away or opens windows of its own: links to the
  // web open in the system browser, anything else is refused.
  win.webContents.setWindowOpenHandler(({ url, frameName }) => {
    // The one window the app opens itself: a blank page the app fills (Design CAD in its own window). It gets no
    // preload, so it has no access to the app's bridge.
    if (trust.detachedWindowOk({ url, frameName })) {
      return {
        action: 'allow',
        overrideBrowserWindowOptions: {
          minWidth: 1000,
          minHeight: 640,
          backgroundColor: '#15171A',
          webPreferences: { contextIsolation: true, nodeIntegration: false, sandbox: true, webSecurity: true, webviewTag: false }
        }
      };
    }
    const external = trust.externalUrl(url);
    if (external) shell.openExternal(external);
    return { action: 'deny' };
  });
  // A detached window opens no windows and goes nowhere else; while one is open the main window keeps painting
  // (a hidden or covered window would otherwise slow its timers).
  let detachedOpen = 0;
  win.webContents.on('did-create-window', (child) => {
    detachedOpen += 1;
    win.webContents.setBackgroundThrottling(false);
    // A remembered place on a screen that is no longer connected: open on the main window's screen instead.
    try {
      if (!windowPlace.boundsVisible(child.getBounds(), screen.getAllDisplays().map((d) => d.workArea))) {
        child.setBounds(windowPlace.centredIn(child.getBounds(), screen.getDisplayMatching(win.getBounds()).workArea));
      }
    } catch { /* keep the place the system gave */ }
    child.webContents.setWindowOpenHandler(({ url }) => {
      const external = trust.externalUrl(url);
      if (external) shell.openExternal(external);
      return { action: 'deny' };
    });
    child.webContents.on('will-navigate', (e) => e.preventDefault());
    child.once('closed', () => {
      detachedOpen -= 1;
      if (detachedOpen <= 0 && !win.isDestroyed()) win.webContents.setBackgroundThrottling(true);
    });
  });
  win.webContents.on('will-navigate', (e, url) => {
    if (url !== win.webContents.getURL()) e.preventDefault();
  });

  // The app asks before closing with unsaved changes (beforeunload);
  // Electron leaves showing the question to us.
  win.webContents.on('will-prevent-unload', (e) => {
    const choice = dialog.showMessageBoxSync(win, {
      type: 'warning',
      buttons: ['Close without saving', 'Cancel'],
      defaultId: 1,
      cancelId: 1,
      title: 'Unsaved changes',
      message: 'The project has unsaved changes.',
      detail: 'Close anyway? A recovery copy is kept, and the app offers it the next time it starts.'
    });
    if (choice === 0) e.preventDefault(); // preventDefault here lets the window close
  });

  if (isDev) {
    // If the Vite dev server isn't running the window would stay blank, so
    // explain what's wrong and retry until the server comes up.
    win.webContents.on('did-fail-load', (_e, _code, _desc, url) => {
      if (!url.startsWith(DEV_ORIGIN)) return;
      const html = `<body style="background:#15171A;color:#E6E8EB;font:15px system-ui;padding:40px">
        <h2>Waiting for the dev server…</h2>
        <p>The app screens come from the Vite dev server at ${DEV_ORIGIN}, which isn't running.</p>
        <p>Start the app with <code>npm run dev</code> from the project folder. This window retries every 3 seconds.</p></body>`;
      win.loadURL(`data:text/html;charset=utf-8,${encodeURIComponent(html)}`);
      setTimeout(() => !win.isDestroyed() && win.loadURL(DEV_ORIGIN), 3000);
    });
    win.loadURL(DEV_ORIGIN);
    win.webContents.openDevTools({ mode: 'detach' });
  } else {
    win.loadFile(ENTRY_FILE);
  }
}

app.whenReady().then(() => {
  if (headless) return;
  // Pages get no device or browser permissions (camera, location, notifications…) except writing to the
  // clipboard, and only the app's own page in its main window gets that.
  const allowed = check.ALLOWED_PERMISSIONS;
  session.defaultSession.setPermissionRequestHandler((wc, permission, callback, details) =>
    callback(trust.permissionRequestOk({ wc, win, permission, requestingUrl: (details && details.requestingUrl) || wc.getURL(), allowed, isAppUrl })));
  session.defaultSession.setPermissionCheckHandler((wc, permission, requestingOrigin) =>
    trust.permissionCheckOk({ wc, win, permission, requestingOrigin, allowed, isAppOrigin }));
  ensureProjectsFolder();
  createWindow();
  betaUpdate.startBetaUpdateChecks({
    isPackaged: app.isPackaged,
    currentVersion: app.getVersion(),
    getWindow: () => win,
    showMessageBox: (window, options) => dialog.showMessageBox(window, options),
    openExternal: (url) => shell.openExternal(url)
  });

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow();
  });
});

// Any other web contents (the hidden PDF windows, anything unexpected): no webviews, no new windows.
app.on('web-contents-created', (_e, contents) => {
  contents.on('will-attach-webview', (e) => e.preventDefault());
  contents.setWindowOpenHandler(() => ({ action: 'deny' }));
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit();
});

// ---- Live link (MCP plan step 5): `lvds mcp` reads the open project while the Preferences switch is on ----
// A request goes to the app's window, which answers from what it shows (src/model/liveLink.ts). A change waits for the
// engineer's press there, or is applied at once in Auto (src/model/liveChanges.ts).
const liveAsks = new Map();
let liveSeq = 0;
const live = liveLink.createLiveLink({
  dir: app.getPath('userData'),
  ask: (method, params, signal) => new Promise((resolve, reject) => {
    if (!win || win.isDestroyed()) { reject(new Error('LV Design Studio has no window open.')); return; }
    const id = ++liveSeq;
    // The AI program went away or the time is up: a card waiting for the engineer's press is taken down.
    const drop = (why) => { if (!liveAsks.delete(id)) return; clearTimeout(timer); if (win && !win.isDestroyed()) win.webContents.send('live:cancel', { id }); reject(new Error(why)); };
    const timer = setTimeout(() => drop('LV Design Studio did not answer in time.'), liveLink.answerMs(method));
    liveAsks.set(id, { resolve, reject, timer });
    if (signal) signal.addEventListener('abort', () => drop('The AI program stopped waiting.'), { once: true });
    win.webContents.send('live:request', { id, method, params });
  }),
  onClients: () => { if (win && !win.isDestroyed()) win.webContents.send('live:status', live.status()); }
});
handle('live:set', (_evt, on) => live.set(on === true));
handle('live:status', () => live.status());
// The MCP settings of this copy of the app, for the engineer's own AI program. Copied from here, so it also works when
// Design CAD has a window of its own (a page may use the clipboard only while its window has the focus).
handle('live:copyConfig', (_evt, write) => {
  const script = isDev ? path.join(__dirname, '..', 'dist-cli', 'lvds.mjs') : path.join(process.resourcesPath, 'lvds', 'lvds.mjs');
  clipboard.writeText(liveLink.connectionText({ execPath: process.execPath, script, write: write === true, appImage: process.env.APPIMAGE }));
});
handle('live:answer', (_evt, a) => {
  const ask = a && typeof a === 'object' ? liveAsks.get(a.id) : undefined;
  if (!ask) return;
  liveAsks.delete(a.id);
  clearTimeout(ask.timer);
  if (a.ok === true) {
    try { check.liveAnswer(a.result); } catch (e) { ask.reject(e); return; }
    ask.resolve(a.result);
  } else ask.reject(new Error(typeof a.error === 'string' ? a.error.slice(0, 500) : 'LV Design Studio could not answer.'));
});
app.on('will-quit', () => { live.stop().catch(() => {}); });

// ---- IPC: settings ----
handle('settings:get', () => readSettings());

handle('settings:chooseProjectsFolder', async (evt) => {
  const result = await dialog.showOpenDialog(ownerOf(evt), {
    title: 'Choose folder for project files (e.g. a Google Drive synced folder)',
    properties: ['openDirectory', 'createDirectory']
  });
  if (result.canceled || result.filePaths.length === 0) return readSettings();
  const settings = { ...readSettings(), projectsFolder: result.filePaths[0] };
  writeSettings(settings);
  return settings;
});

/** The Excel database in its own folder (e.g. on Google Drive); projects stay where they are.
 * reset: back to "LV Database" inside the projects folder. */
handle('settings:chooseDatabaseFolder', async (evt, reset) => {
  if (reset === true) { const { databaseFolder: _d, ...rest } = readSettings(); writeSettings(rest); return readSettings(); }
  const result = await dialog.showOpenDialog(ownerOf(evt), {
    title: 'Choose the folder with the LV Database workbooks (e.g. a Google Drive folder)',
    properties: ['openDirectory', 'createDirectory']
  });
  if (result.canceled || result.filePaths.length === 0) return readSettings();
  const settings = { ...readSettings(), databaseFolder: result.filePaths[0] };
  writeSettings(settings);
  return settings;
});

// ---- IPC: projects (one .lvds file per project; older ones are .json, see projectFiles.cjs) ----
const projectsIndexPath = path.join(app.getPath('userData'), 'projects-index.json');
let trashPurged = false;
handle('projects:list', () => {
  const folder = ensureProjectsFolder();
  if (!trashPurged) { trashPurged = true; projectFiles.bestEffort('empty the trash', () => projectFiles.purgeTrash(folder)); } // once per run: what has been deleted for 30 days goes
  return projectFiles.listProjectsMeta(folder, projectsIndexPath).list;
});

/** A project file inside the projects folder: a plain .lvds (or older .json) name, never a
 * path that leads outside it (e.g. "../x"). */
function projectPath(folder, file) {
  if (typeof file !== 'string' || !/^[^\\/:*?"<>|]+\.(lvds|json)$/i.test(file) || file.startsWith('.')) throw new Error(`Not a project file name: ${file}`);
  const full = path.resolve(folder, file);
  if (path.dirname(full) !== path.resolve(folder)) throw new Error(`Outside the projects folder: ${file}`);
  safeFs.assertNotLink(full, file); // a link in the projects folder is never opened, saved over or deleted
  return full;
}

handle('projects:load', (_evt, file) => readProject(file).project);

/** The project and what the file was when it was read (to notice later changes made by someone else). */
handle('projects:read', (_evt, file) => readProject(file));

function readProject(file) {
  const full = projectPath(ensureProjectsFolder(), file);
  const project = readProjectText(full, file);
  const stamp = projectFiles.projectStampOf(full);
  // Its drawn work (name.lvplan beside it) as bytes; the renderer puts it back (src/model/projectStore.ts).
  const link = projectFiles.planLinkOf(project);
  const plan = link && projectFiles.readPlanFor(path.dirname(full), path.basename(full), link);
  return plan ? { project, stamp, plan } : { project, stamp };
}

function readProjectText(full, file) {
  const text = readTextFileLimited(full, LIMITS.projectBytes, file);
  try {
    return JSON.parse(text);
  } catch (e) {
    // A damaged file: offer the last good version kept beside it.
    const bak = `${full}.bak`;
    if (fs.existsSync(bak)) {
      let p;
      try { p = readJsonLimited(bak, LIMITS.projectBytes, `${file}.bak`); } catch (e2) {
        throw new Error(`${file} is damaged and could not be read (${e.message}); its backup ${file}.bak is damaged too (${e2.message}).`);
      }
      return { ...p, _restoredFromBackup: true };
    }
    throw new Error(`${file} is damaged and could not be read (${e.message}).`);
  }
}

handle('projects:stat', (_evt, file) => projectFiles.projectStampOf(projectPath(ensureProjectsFolder(), file)));

/** Saves a project. `expected` is what the file was when this app opened or last saved it; when the file
 * now holds something else (another computer, a sync tool, another program) nothing is written and the
 * answer is a conflict — unless `force`, which keeps the other version as name.lvds.theirs-….bak.
 * An older name.json is saved as name.lvds, and the .json stays as its backup (name.lvds.bak).
 * `plan`: the drawn work as name.lvplan bytes, written beside it first (projectFiles.saveProjectPair). */
handle('projects:save', (_evt, args) => {
  const { file, data, plan, expected, force } = check.projectSaveArgs(args);
  const folder = ensureProjectsFolder();
  const idPart = String((data && data.id) || Date.now()).replace(/[^a-z0-9]/gi, '').slice(0, 8);
  const safeFile = file || projectFiles.uniqueFileName(folder, `${slugify(data.name || 'untitled')}-${idPart}`);
  const full = projectPath(folder, safeFile);
  let conflicted = false;
  if (file) {
    const disk = projectFiles.projectStampOf(full);
    if (projectFiles.decideSave(expected, disk, plan && projectFiles.sha(plan)) === 'conflict') {
      if (!force) return { conflict: true, file: safeFile, disk };
      conflicted = true;
    }
  }
  const native = projectFiles.nativeFileName(folder, safeFile);
  const stamp = projectFiles.saveProjectPair(projectPath(folder, native), data, plan, { keepTheirs: conflicted });
  projectFiles.retireOldFile(folder, safeFile, native);
  return { file: native, stamp };
});

/** Open project…: pick a .lvds (or older .json) project anywhere (projectFiles.pickedProject). */
handle('projects:pick', async (evt) => {
  const folder = ensureProjectsFolder();
  const result = await dialog.showOpenDialog(ownerOf(evt), { title: 'Open project', defaultPath: folder, filters: [{ name: 'LV Design Studio project', extensions: ['lvds', 'json'] }], properties: ['openFile'] });
  if (result.canceled || result.filePaths.length === 0) return null;
  return projectFiles.pickedProject(folder, result.filePaths[0]);
});

// Projects opened from Finder / Explorer (a .lvds double-clicked, or dropped on the app icon) wait here until the
// window takes them, like drawings below (planOpened).
const pendingProjects = [];
const isProjectArg = (file) => typeof file === 'string' && path.isAbsolute(file) && file.toLowerCase().endsWith(projectFiles.PROJECT_EXT);
function projectOpened(file) {
  pendingProjects.push(file);
  if (win && !win.isDestroyed()) {
    if (win.isMinimized()) win.restore();
    win.focus();
    win.webContents.send('projects:pending');
  }
}
if (!headless) for (const arg of process.argv.slice(1)) if (isProjectArg(arg)) pendingProjects.push(arg);
handle('projects:takePending', () => {
  const file = pendingProjects.shift();
  return file ? projectFiles.pickedProject(ensureProjectsFolder(), file) : null;
});

/** A file dropped on the start screen: it joins the same queues as one opened from Finder / Explorer. */
handle('projects:openDropped', (_evt, file) => {
  if (isPlanFile(file)) { planOpened(file); return true; }
  if (!isProjectArg(file) && !(typeof file === 'string' && path.isAbsolute(file) && /\.json$/i.test(file))) return false;
  projectOpened(file);
  return true;
});

/** Delete moves the project to the trash folder (kept 30 days, restorable). */
handle('projects:delete', (_evt, file) => {
  projectFiles.moveToTrash(ensureProjectsFolder(), path.basename(projectPath(ensureProjectsFolder(), file)));
  return true;
});
handle('projects:trashList', () => projectFiles.listTrash(ensureProjectsFolder()));
handle('projects:restore', (_evt, trashFile) => projectFiles.restoreFromTrash(ensureProjectsFolder(), trashFile));
handle('projects:emptyTrash', () => projectFiles.purgeTrash(ensureProjectsFolder(), 0));

// ---- IPC: recovery copies of unsaved work (autosave), one file per project ----
const recoveryDir = path.join(app.getPath('userData'), 'recovery');
const legacyRecoveryPath = path.join(app.getPath('userData'), 'recovery.json');
handle('recovery:write', (_evt, r) => projectFiles.writeRecovery(recoveryDir, check.recoveryArgs(r)));
handle('recovery:readAll', () => projectFiles.readRecoveries(recoveryDir, ensureProjectsFolder(), legacyRecoveryPath));
handle('recovery:read', () => projectFiles.readRecoveries(recoveryDir, ensureProjectsFolder(), legacyRecoveryPath)[0] || null);
handle('recovery:clear', (_evt, id) => (typeof id === 'string' && id ? projectFiles.clearRecovery(recoveryDir, id) : true));
/** Options → Files & saving: shows one of the app's own folders in the file manager. The block library is the only
 * folder the screen names, so it is only pointed out in its parent folder, never opened. */
handle('settings:showFolder', async (_evt, kind, folder) => {
  if (kind === 'projects') return shell.openPath(ensureProjectsFolder());
  if (kind === 'recovery') { fs.mkdirSync(recoveryDir, { recursive: true }); return shell.openPath(recoveryDir); }
  if (kind === 'blocks') {
    const dir = typeof folder === 'string' && folder.length < 4096 && path.isAbsolute(folder) ? folder : undefined;
    if (!dir || !fs.statSync(dir, { throwIfNoEntry: false })?.isDirectory()) return 'The folder was not found';
    shell.showItemInFolder(dir);
    return '';
  }
  throw new Error('Refused: folder');
});

// ---- IPC: the error log (src/util/errorLog.ts) ----
handle('log:error', (_evt, text) => errorLog.appendError(logDir, check.logText(text)));

/** Where a save dialog starts: the folder of the output's role in the project folder (spec F2) when the
 * renderer asks for one and it is a real folder on this computer, else the Projects folder. Only a start:
 * nothing is written until the user confirms the dialog. */
const saveStart = (dir) => projectFolders.startDir(dir) || ensureProjectsFolder();

// ---- IPC: export a generated text file (e.g. OpenDSS script) ----
handle('files:saveText', async (evt, args) => {
  const { defaultName, defaultDir, content, filter } = check.saveTextArgs(args);
  const result = await dialog.showSaveDialog(ownerOf(evt), {
    title: 'Export',
    defaultPath: path.join(saveStart(defaultDir), defaultName),
    filters: [filter]
  });
  if (result.canceled || !result.filePath) return null;
  fs.writeFileSync(result.filePath, content, 'utf-8');
  return result.filePath;
});

// ---- IPC: export a generated binary file (e.g. an .xlsx workbook) ----
// Drawings (DWG / DXF) the user chose in a save dialog this session: Design CAD's Save may write over these, and only these.
const chosenDrawings = new Set();
handle('files:saveBinary', async (evt, args) => {
  const { defaultName, defaultDir, bytes, filter } = check.saveBinaryArgs(args);
  const result = await dialog.showSaveDialog(ownerOf(evt), {
    title: 'Export',
    defaultPath: path.join(saveStart(defaultDir), defaultName),
    filters: [filter]
  });
  if (result.canceled || !result.filePath) return null;
  fs.writeFileSync(result.filePath, bytes);
  if (/\.(dwg|dxf)$/i.test(result.filePath)) chosenDrawings.add(path.resolve(result.filePath));
  return result.filePath;
});
handle('files:overwriteBinary', async (_evt, args) => {
  const { file, bytes, bak } = check.overwriteBinaryArgs(args);
  const target = path.resolve(file);
  if (!chosenDrawings.has(target)) throw new Error('Save can only write over a drawing saved with Save As in this session.');
  if (bak && fs.existsSync(target)) fs.copyFileSync(target, target.replace(/\.(dwg|dxf)$/i, '.bak'));
  fs.writeFileSync(target, bytes);
  return target;
});

// ---- IPC: drawings (DWG / DXF) for Design CAD, which reads them with its own engine in the window ----
// Plans opened from Finder / Explorer ("Open with LV Design Studio", or dropped on the app icon) wait here until the
// window takes them: macOS sends open-file (also before the app is ready), Windows passes the path on the command line.
const pendingPlans = [];
const isPlanFile = (file) => typeof file === 'string' && path.isAbsolute(file) && /\.(dwg|dxf)$/i.test(file);
function planOpened(file) {
  if (!isPlanFile(file)) return;
  pendingPlans.push(file);
  if (win && !win.isDestroyed()) {
    if (win.isMinimized()) win.restore();
    win.focus();
    win.webContents.send('cad:pending');
  }
}
app.on('open-file', (event, file) => { event.preventDefault(); if (isProjectArg(file)) projectOpened(file); else planOpened(file); });
if (!headless) for (const arg of process.argv.slice(1)) if (isPlanFile(arg)) pendingPlans.push(arg);
handle('cad:takePending', async () => {
  const file = pendingPlans.shift();
  return file ? { file: path.basename(file), path: file, bytes: cadFile.readDrawingBytes(file) } : null;
});
// The sample G+1 villa plans shipped with the app (electron/samples), shown in Design CAD while no drawing is open —
// a test aid, to be removed later with SAMPLE_PLANS in src/components/cad/cadState.ts.
const SAMPLE_PLANS = new Set(['sample-villa-gf.dxf', 'sample-villa-ff.dxf', 'villa-ground-floor.dxf', 'villa-first-floor.dxf']);
// The CAD view reads drawings itself (engine in the window): the engine, and a drawing's bytes.
handle('cad:engine', () => cadFile.engineBytes());
// `templates`: drawing templates (DWT) are offered too, for a drawing that is only read (layouts from another drawing).
handle('cad:openBytes', async (evt, opts) => {
  const templates = !!opts && opts.templates === true;
  const result = await dialog.showOpenDialog(ownerOf(evt), { title: 'Open a drawing', defaultPath: ensureProjectsFolder(), filters: [{ name: 'CAD drawing', extensions: templates ? ['dwg', 'dxf', 'dwt'] : ['dwg', 'dxf'] }], properties: ['openFile'] });
  if (result.canceled || result.filePaths.length === 0) return null;
  const file = result.filePaths[0];
  return { file: path.basename(file), path: file, bytes: cadFile.readDrawingBytes(file, templates) };
});
handle('cad:readBytes', (_evt, file) => (isPlanFile(file) && fs.existsSync(file) ? { file: path.basename(file), path: file, bytes: cadFile.readDrawingBytes(file) } : null));
// Show a plan in Finder / Explorer (Plans → right-click → Show in folder).
handle('cad:showInFolder', (_evt, file) => { if (!isPlanFile(file) || !fs.existsSync(file)) return false; shell.showItemInFolder(file); return true; });
handle('cad:stat', (_evt, file) => { if (!isPlanFile(file) || !fs.existsSync(file)) return null; const st = fs.statSync(file); return { mtimeMs: st.mtimeMs, size: st.size }; });
// The Blocks palette's library: a folder of DWG / DXF files chosen in a dialog, or listed again by its path.
handle('cad:chooseBlockFolder', async (evt) => {
  const result = await dialog.showOpenDialog(ownerOf(evt), { title: 'Choose the folder of block drawings (one DWG or DXF per block)', properties: ['openDirectory'] });
  if (result.canceled || result.filePaths.length === 0) return null;
  return cadFile.listDrawingFolder(result.filePaths[0]);
});
// Plans from a folder: the folder with the architect's level drawings, listed (DWG / DXF, names and paths only).
handle('cad:choosePlanFolder', async (evt) => {
  const result = await dialog.showOpenDialog(ownerOf(evt), { title: 'Folder with the level plans', properties: ['openDirectory'] });
  if (result.canceled || result.filePaths.length === 0) return null;
  return cadFile.listDrawingFolder(result.filePaths[0]);
});
handle('cad:listFolder', (_evt, folder) => (typeof folder === 'string' && fs.existsSync(folder) && fs.statSync(folder).isDirectory() ? cadFile.listDrawingFolder(folder) : null));
handle('cad:sampleBytes', (_evt, name) => (SAMPLE_PLANS.has(name) ? { file: name, bytes: cadFile.readDrawingBytes(path.join(__dirname, 'samples', name)) } : null));


// ---- IPC: LV Database (Excel workbooks in the projects folder) ----
let stopWatching = () => {};
let watchedFolder = null;

async function initDatabase(seeds) {
  const projectsFolder = ensureProjectsFolder();
  const { created } = await database.ensureDatabase(projectsFolder, seeds);
  if (watchedFolder !== database.folderFor(projectsFolder)) {
    stopWatching();
    watchedFolder = database.folderFor(projectsFolder);
    stopWatching = database.watchDatabase(projectsFolder, async () => {
      if (win && !win.isDestroyed()) win.webContents.send('database:changed', await database.readDatabase(projectsFolder));
    });
  }
  return { ...(await database.readDatabase(projectsFolder)), created };
}

handle('database:init', (_evt, seeds) => initDatabase(seeds));
handle('database:read', () => database.readDatabase(ensureProjectsFolder()));
handle('database:write', (_evt, bookId, rows) => database.writeBook(ensureProjectsFolder(), bookId, check.workbookRows(bookId, rows)));
handle('database:library:read', () => database.readLibrary(ensureProjectsFolder()));
handle('database:library:write', (_evt, data) => database.writeLibrary(ensureProjectsFolder(), check.libraryData(data)));

// Folder templates: the user's own, in the settings folder (built-in ones are in the app's code).
const templatesDir = app.getPath('userData');
handle('folderTemplates:list', () => folderTemplates.read(templatesDir));
handle('folderTemplates:save', (_evt, t) => folderTemplates.save(templatesDir, t));
handle('folderTemplates:delete', (_evt, id) => folderTemplates.remove(templatesDir, id));
handle('folderTemplates:setDefault', (_evt, id) => folderTemplates.setDefault(templatesDir, id ?? null));
handle('folderTemplates:import', async (evt) => {
  const result = await dialog.showOpenDialog(ownerOf(evt), { title: 'Import folder templates', filters: [{ name: 'Folder templates', extensions: ['json'] }], properties: ['openFile'] });
  if (result.canceled || result.filePaths.length === 0) return null;
  const full = result.filePaths[0];
  return folderTemplates.importText(templatesDir, readTextFileLimited(full, LIMITS.folderTemplatesBytes, path.basename(full), { follow: true }));
});
handle('folderTemplates:export', async (evt, args) => {
  const text = folderTemplates.exportText(args);
  const result = await dialog.showSaveDialog(ownerOf(evt), { title: 'Export folder templates', defaultPath: path.join(app.getPath('documents'), check.folderTemplatesExportArgs(args).defaultName), filters: [{ name: 'Folder templates', extensions: ['json'] }] });
  if (result.canceled || !result.filePath) return null;
  fs.writeFileSync(result.filePath, text, 'utf-8');
  return result.filePath;
});
// Learn from folder (folderScan.cjs): the user picks a job folder here; only its folder names are read.
handle('folders:scanNames', async (evt) => {
  const result = await dialog.showOpenDialog(ownerOf(evt), { title: 'Choose a job folder to learn from', defaultPath: app.getPath('documents'), properties: ['openDirectory'] });
  if (result.canceled || result.filePaths.length === 0) return null;
  return folderScan.scanNames(result.filePaths[0]);
});
// A project's folders (projectFolders.cjs): new empty folders only; nothing is deleted, moved or renamed.
handle('projectFolders:chooseParent', async (evt, start) => {
  const result = await dialog.showOpenDialog(ownerOf(evt), {
    title: 'Choose where the project folder goes',
    defaultPath: typeof start === 'string' && start.length < 4096 && path.isAbsolute(start) ? start : ensureProjectsFolder(),
    properties: ['openDirectory', 'createDirectory']
  });
  return result.canceled || result.filePaths.length === 0 ? null : result.filePaths[0];
});
handle('projectFolders:create', (_evt, args) => projectFolders.create(args));
handle('projectFolders:status', (_evt, args) => projectFolders.status(args));
handle('projectFolders:fileCounts', (_evt, args) => projectFolders.fileCounts(args));
// After a project save: a copy of the project file in the project folder's projectFile folder (decision 1, option B).
handle('projectFolders:saveCopy', (_evt, args) => {
  if (typeof args !== 'object' || args === null) throw new Error('Refused: project file copy');
  const source = projectPath(ensureProjectsFolder(), args.sourceFile);
  return projectFolders.saveCopy({ root: args.root, relDir: args.relDir, fileName: args.fileName }, source);
});
handle('projectFolders:open', async (_evt, root) => (await shell.openPath(projectFolders.openable(root))) || null);
handle('database:open', (_evt, file) => {
  const folder = database.folderFor(ensureProjectsFolder());
  // Only files the spec knows about, or the folder itself.
  const book = database.spec.books.find((b) => b.file === file);
  return shell.openPath(book ? path.join(folder, book.file) : folder);
});

// ---- IPC: render an HTML report to PDF ----

handle('files:savePdf', async (evt, args) => {
  const { defaultName, defaultDir, html, pageSize, landscape, cssPages } = check.pdfArgs(args);
  const result = await dialog.showSaveDialog(ownerOf(evt), {
    title: 'Save PDF report',
    defaultPath: path.join(saveStart(defaultDir), defaultName),
    filters: [{ name: 'PDF', extensions: ['pdf'] }]
  });
  if (result.canceled || !result.filePath) return null;
  // Render in a hidden window with no preload/bridge: the report is plain
  // HTML generated by the app and never needs Node or IPC access.
  const pdfWin = new BrowserWindow({ show: false, webPreferences: { contextIsolation: true, nodeIntegration: false, sandbox: true, javascript: false, webSecurity: true, session: pdfSession() } });
  pdfWin.webContents.on('will-navigate', (e) => e.preventDefault());
  // The HTML goes in a private temporary folder (unpredictable name, this user only), removed afterwards.
  const tmpDir = safeFs.makePrivateTempDir('lvds-pdf-');
  try {
    const tmp = path.join(tmpDir, 'report.html');
    safeFs.writeNewFile(tmp, html);
    await pdfWin.loadFile(tmp);
    const size = SHEETS[pageSize] ?? pageSize;
    // cssPages: the document sets its own page sizes and margins (@page),
    // e.g. A4 tables with A3 drawing pages in one file.
    const pdf = cssPages
      ? await pdfWin.webContents.printToPDF({ preferCSSPageSize: true, printBackground: true })
      : await pdfWin.webContents.printToPDF({ pageSize: size, landscape: SHEETS[pageSize] ? false : landscape, printBackground: true, margins: { marginType: pageSize === 'A4' ? 'default' : 'none' } });
    fs.writeFileSync(result.filePath, pdf);
    return result.filePath;
  } finally {
    pdfWin.destroy();
    safeFs.removeDir(tmpDir);
  }
});

// ---- IPC: HTML → PDF bytes (no dialog), to merge several parts into one file ----
handle('files:pdfBytes', (_evt, args) => htmlToPdf(check.pdfArgs(args)));

// ---- IPC: printers (Design CAD → Output): the list, and a sheet printed on one of them with no dialog ----
handle('files:printers', (evt) => printerList(evt.sender));
handle('files:printHtml', async (evt, args) => htmlToPrinter(check.printArgs(args), await printerList(evt.sender)));

// ---- IPC: external calculation engines (Python helper) ----
// engines/python/lvds_engine.py runs OpenDSS (OpenDSSDirect.py) and
// pandapower. It reads one JSON request on stdin and answers on stdout.
const engineScript = isDev
  ? path.join(__dirname, '..', 'engines', 'python', 'lvds_engine.py')
  : path.join(process.resourcesPath, 'python', 'lvds_engine.py');

function pythonPath() {
  return readSettings().pythonPath || (process.platform === 'win32' ? 'python' : 'python3');
}

/** The Python engine, run once per request (bounded output, timeout, settles exactly once). */
const runEngine = (request, timeoutMs = 120000) => runJsonProcess({ command: pythonPath(), args: [engineScript], input: request, timeoutMs, what: 'Engine', startError: (m) => `Could not start Python (${pythonPath()}): ${m}` });

handle('engines:probe', () => runEngine({ engine: 'probe' }, 30000));
handle('engines:run', (_evt, request) => runEngine(check.engineRequest(request)));

handle('settings:choosePython', async (evt) => {
  const result = await dialog.showOpenDialog(ownerOf(evt), {
    title: 'Choose the Python executable that has OpenDSSDirect.py / pandapower installed',
    properties: ['openFile']
  });
  if (result.canceled || result.filePaths.length === 0) return readSettings();
  const settings = { ...readSettings(), pythonPath: result.filePaths[0] };
  writeSettings(settings);
  return settings;
});

function slugify(s) {
  return String(s).toLowerCase().trim().replace(/[^a-z0-9]+/g, '-').replace(/(^-|-$)/g, '');
}
