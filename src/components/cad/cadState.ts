import { useCallback, useEffect, useRef, useState } from 'react';
import type { CadView } from '../../engines/cad/cadEngine';
import type { CadToggles } from './CadCanvas';
import type { ObjectProps } from '../../model/cadLayerStyle';
import type { PlanTarget } from '../../model/planTarget';
import type { OptAt } from '../../model/cadOptions';
import type { ElvSystem } from '../../elv/defaults';
import type { ElvDeviceType } from '../../elv/devices';
import type { Project } from '../../types';

/** The tool working on the drawing: none (Select: a click inspects the object under it, Shift-click or a window picks
 * several devices or drawn objects), a measuring tool, an LV containment segment check (`containment`), a level check (`check`: its list is in the side panel), a room tool (`room`
 * click inside, `trace` its corners, `name` pick its name), drawing a cable tray run (`tray`) or a feeder's cable route
 * (`cable`, or `link` a line of the drawing as it), placing a device (or `fill` a room with an ELV device)
 * (`dev`), wiring a circuit (`wire`, Wire one), devices along a line (`arl`) or
 * matching another (`match`), modifying the selected object (`move`, `copy`, `rotate`, `mirror`, `scale`, `stretch`), editing what was drawn (`trim`,
 * `extend`, `offset`, `fillet`, `chamfer`, `break`, `join`, `explode`, `array`), drawing (`line`, `pline`, `rect`, `circle`, `arc`)
 * or annotating (`text`, `dim` (its kind from what is clicked); linear `dimlin`, aligned `dimal`, continued `dimcont`, baseline `dimbase`), or placing (`xattach`) or clipping (`xclip`) a reference, or cropping a block (`crop`). More drawing tools: `polygon`,
 * `ellipse`, the circle by two or three points (`circle2p`, `circle3p`) or by its diameter (`circled`), the arc by start,
 * centre and end (`arcsce`), and the revision cloud (`revcloud`). Text tools on the texts picked: `tjust` (justify
 * without moving), `th` (height on paper), `talign` (line up or space), `tcase`, `tprefix` / `tsuffix`, `torient` (readable),
 * `tcen` (centre between two points), `tcopy` (the words of another text), `tframe` (a circle, box or hexagon round them),
 * `tmask` (a paper-colour fill under them); `tcount` places or renumbers texts in sequence; `lensum` totals the lengths picked, `lentxt` writes each run's length, `traytag` repeats a tray's label along it, `count` asks what to do with the count just made (by layer, a table, copy), `lbl` writes text along a segment, `dtag` writes a tag that follows each device picked (src/model/cadDeviceTags.ts); `keynote` a numbered hexagon
 * with a legend line; `rtall` tags every room of the level. */
export type CadTool = 'none' | 'dist' | 'area' | 'containment' | 'check' | 'room' | 'trace' | 'name' | 'tray' | 'cable' | 'link' | 'dev' | 'fill' | 'lux' | 'sockroom' | 'roomtemplate' | 'em' | 'arl' | 'match' | 'wire' | 'move' | 'copy' | 'rotate' | 'mirror' | 'scale' | 'align' | 'stretch' | 'trim' | 'extend' | 'offset' | 'fillet' | 'chamfer' | 'break' | 'join' | 'explode' | 'array' | 'matchprop' | 'hatch' | 'leader' | 'rtag' | 'north' | 'planbase' | 'line' | 'xline' | 'ray' | 'pline' | 'rect' | 'circle' | 'arc' | 'text' | 'dim' | 'xattach' | 'xclip'
  | 'polygon' | 'ellipse' | 'circle2p' | 'circle3p' | 'circled' | 'arcsce' | 'revcloud' | 'wipeout' | 'table' | 'centermark' | 'centerline' | 'crop'
  | 'dimlin' | 'dimal' | 'dimcont' | 'dimbase' | 'qdim' | 'dimspace' | 'dimbreak' | 'dimtedit' | 'tjust' | 'th' | 'talign' | 'tcase' | 'tprefix' | 'tsuffix' | 'torient' | 'tcen' | 'tcopy' | 'rtall' | 'tframe' | 'tmask' | 'tcount' | 'lensum' | 'lentxt' | 'dtag' | 'traytag' | 'count' | 'lbl' | 'keynote' | 'mtext' | 'mleader' | 'mleaderadd' | 'mleaderremove' | 'mleaderalign' | 'mleadercollect' | 'draworder' | 'texttofront' | 'point' | 'divide' | 'measure' | 'block' | 'blockpick' | 'insert' | 'attedit' | 'attpick' | 'attsync' | 'copybase' | 'paste'
  | 'zoom' | 'zoomwin' | 'zoomscale' | 'pan' | 'selsim' | 'dimrad' | 'dimdia' | 'dimang' | 'dimarc' | 'dimjog' | 'dimord' | 'textedit' | 'hatchedit' | 'boundary'
  | 'laycur' | 'copytolayer' | 'laymrg' | 'laywalk' | 'idpoint' | 'angle' | 'measuregeom'
  | 'overkill' | 'tsum' | 'txt2mtxt' | 'jump' | 'swlink' | 'rescale' | 'annocheck' | 'purge' | 'dtable' | 'pedit' | 'lengthen' | 'reverse' | 'donut' | 'base' | 'group' | 'ungroup';

/** Sample plans shipped with the app (electron/samples, made by scripts/make-sample-villa-plans.mjs), shown while no
 * drawing is open — a test aid. To remove: empty this list and delete the files and cad:sampleBytes. */
export const SAMPLE_PLANS: { file: string; label: string }[] = [
  { file: 'sample-villa-gf.dxf', label: 'Sample villa · Ground floor' },
  { file: 'sample-villa-ff.dxf', label: 'Sample villa · First floor' },
  // The plans of the sample project (docs/samples/01-villa.lvds, drawn by src/model/villaPlans.ts).
  { file: 'villa-ground-floor.dxf', label: 'Sample project · Ground floor' },
  { file: 'villa-first-floor.dxf', label: 'Sample project · First floor' }
];
export const isSample = (file: string) => SAMPLE_PLANS.some((x) => x.file === file);
/** The sample plans offered in a project: only its own when it has some (another villa's plan is of none of its levels,
 * so the first level's lights would be drawn on it), else the test villa's. `open`, the drawing shown, stays listed. */
export function samplePlansFor(p: Pick<Project, 'cadPlans'>, open?: string): typeof SAMPLE_PLANS {
  const own = SAMPLE_PLANS.filter((x) => p.cadPlans?.some((y) => y.file.toLowerCase() === x.file));
  const offered = own.length ? own : SAMPLE_PLANS.slice(0, 2);
  return SAMPLE_PLANS.filter((x) => offered.includes(x) || x.file === open);
}

const RECENT = (projectId: string | undefined) => `lvds.cad.${projectId ?? 'new'}`;
/** The drawing a project had open in the CAD view last time on this computer (its path stays out of the project file). */
export const rememberedDrawing = (projectId: string | undefined): string | undefined => { try { return localStorage.getItem(RECENT(projectId)) ?? undefined; } catch { return undefined; } };
const remember = (projectId: string | undefined, path?: string) => { try { if (path) localStorage.setItem(RECENT(projectId), path); } catch { /* not remembered */ } };
/** The devices placed last with Add device on this computer, newest first (the gallery's Recent row). */
const RECENT_DEVICES = 'lvds.cadRecentDevices';
/** `id` put first in the list of the devices placed last (once, at most `max`). */
export const withRecentDevice = (list: string[], id: string, max = 6): string[] => [id, ...list.filter((x) => x !== id)].slice(0, max);
const recentDevicesSaved = (): string[] => { try { const v = JSON.parse(localStorage.getItem(RECENT_DEVICES) ?? '[]') as unknown; return Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string').slice(0, 6) : []; } catch { return []; } };
const PATHS = (projectId: string | undefined) => `lvds.cad.paths.${projectId ?? 'new'}`;
const paths = (projectId: string | undefined): Record<string, string> => { try { return JSON.parse(localStorage.getItem(PATHS(projectId)) ?? '{}') as Record<string, string>; } catch { return {}; } };
/** Where a plan file of the project was opened from on this computer, to open it again from Plans. */
export const pathOfPlan = (projectId: string | undefined, file: string): string | undefined => paths(projectId)[file.toLowerCase()];
export const rememberPath = (projectId: string | undefined, file: string, path?: string) => {
  try { if (path) localStorage.setItem(PATHS(projectId), JSON.stringify({ ...paths(projectId), [file.toLowerCase()]: path })); } catch { /* not remembered */ }
};

const SKIPPED = (projectId: string | undefined, host: string) => `lvds.cad.refsOff.${projectId ?? 'new'}.${host.toLowerCase()}`;
/** References inside a plan's drawing that were detached on this computer: not looked for again when the plan opens. */
export const skippedRefs = (projectId: string | undefined, host: string): string[] => { try { return JSON.parse(localStorage.getItem(SKIPPED(projectId, host)) ?? '[]') as string[]; } catch { return []; } };
export const skipRef = (projectId: string | undefined, host: string, name: string, off: boolean) => {
  const rest = skippedRefs(projectId, host).filter((n) => n.toLowerCase() !== name.toLowerCase());
  try { localStorage.setItem(SKIPPED(projectId, host), JSON.stringify(off ? [...rest, name] : rest)); } catch { /* not remembered */ }
};

/** What the ribbon asks of the page showing the drawing; nothing while the page is not shown. */
/** What the ribbon runs on the page; `newDrawing` opens a blank drawing (NEW); `command` runs a command as if typed on the command line (TEXTSTYLE, LAYISO…);
 * `setProps` sets the colour, linetype or lineweight of the drawn objects picked, or of new objects when none is. */
export interface CadActions { newDrawing: () => void; save: () => void; saveDwg: () => void; saveAs: () => void; exportAs: (kind: CadExport) => void; publish: () => void; purge: () => void; settings: (at?: OptAt) => void; close: () => void; closeOthers: () => void; remove: () => void; addFound: () => void; schedules: () => void; copyLevels: () => void; wireAll: () => void; layerManager: () => void; layerStates: () => void; refs: () => void; layoutCmd: (cmd: string) => void; command: (text: string) => void; reopen: () => void; setProps: (patch: ObjectProps) => void; showOnPlan: (t: PlanTarget) => void; plansFromFolder: () => void }
export const NO_ACTIONS: CadActions = { newDrawing: () => {}, save: () => {}, saveDwg: () => {}, saveAs: () => {}, exportAs: () => {}, publish: () => {}, purge: () => {}, settings: () => {}, close: () => {}, closeOthers: () => {}, remove: () => {}, addFound: () => {}, schedules: () => {}, copyLevels: () => {}, wireAll: () => {}, layerManager: () => {}, layerStates: () => {}, refs: () => {}, layoutCmd: () => {}, command: () => {}, reopen: () => {}, setProps: () => {}, showOnPlan: () => {}, plansFromFolder: () => {} };

/** File → Export: a PDF of the view or of the layout, a PNG image, the objects picked as DXF, the devices placed or the
 * cable routes' lengths as Excel. */
export type CadExport = 'pdfView' | 'pdfLayout' | 'png' | 'wblock' | 'devices' | 'cables' | 'attributes' | 'attributesCsv';
/** Where a drawing was last saved this session (Save writes there again): the file name and path (none for a browser
 * download), as what and in which version, and what went in. */
export interface SavedCopy { name: string; path?: string; as: 'dwg' | 'dxf'; version: string; drawn: boolean; devices: boolean; wiring: boolean; bind: boolean }

/** What the ribbon shows of the drawing on the page: its layers (colour as CSS) and the current one, and the colour,
 * linetype and lineweight of the drawn objects picked (`picked` of them; 'varies' when they differ) or of new objects. */
export interface CadRibbonInfo {
  /** The drawn layers (those new objects can go on). */
  layers: { name: string; color?: string; on: boolean; freeze: boolean; lock: boolean }[];
  current: string;
  picked: number;
  props: { [K in keyof ObjectProps]: ObjectProps[K] | 'varies' };
  /** Loaded .lin linetype names of the project (listed after the built-ins in the ribbon dropdown). */
  linetypes?: string[];
  /** The drawing's own blocks, for Insert's arrow (S10 of the 2D gap plan). */
  blocks: string[];
  /** The multileader styles and the current one, for the Annotate list. */
  mleaderStyles?: { names: string[]; current: string };
  /** The dimension styles, the current one, and the style of the dimensions picked ('varies' when they differ; left
   * out with none picked), for the Dimensions list. */
  dimStyles?: { names: string[]; current: string; picked?: string };
  /** The text styles and the current one, for the Text panel's list. */
  textStyles?: { names: string[]; current: string };
  /** The text height on paper (mm) for the Text panel: of the texts and notes picked ('varies' when they differ), or of new text. */
  textH?: { mm: number | 'varies'; picked: boolean };
  /** The drawing's DIMLAYER: a layer's name, '.' for the current layer, or left out for the annotation layer. */
  dimLayer?: string;
  /** The drawing's MLEADERLAYER, as dimLayer: where new multileaders go. */
  mlLayer?: string;
  /** The scales offered for viewports (1:n). */
  scales?: number[];
  /** The viewport the layout tools act on: locked, and whether its frame prints. */
  vp?: { locked: boolean; frame: boolean };
}

/** A drawing open in a tab of one window, `slot` (its zoom and pan stay with CadCanvas; its layers' On is kept in the project, cadLayerState). */
interface OpenDrawing { view: CadView; slot: CadSlot }
/** The drawings open, a tab each, and the one each window shows. */
interface Tabs { open: OpenDrawing[]; shown: Record<CadSlot, CadView | null> }
/** The window of the whole page, or of the CAD page in the main window. */
export const MAIN_SLOT = 'a';
/** The window of drawings moved out of the page (one such window for now). */
export const PLAN_SLOT = 'b';
const sameFile = (a: string, b: string) => a.toLowerCase() === b.toLowerCase();
const sameBytes = (a: Uint8Array, b: Uint8Array) => a.length === b.length && a.every((x, i) => x === b[i]);
/** Above this many lines open at once (about 1 GB of engine memory) the command line suggests closing some. */
const MANY_LINES = 1_000_000;
/** How much of a drawing cut off at the engine's limit is shown: "62 %" (rounded down, so never 100 %), or "part of it"
 * from an engine that does not count what it left out. */
export const shownPart = (info: { segments: number; dropped?: number }): string => (info.dropped ? `${Math.min(99, Math.floor((100 * info.segments) / (info.segments + info.dropped)))} %` : 'part of it');

/** The drawings of the project and what belongs to all of them, whichever window shows them (`useCadDocs`). */
export type CadDocs = ReturnType<typeof useCadDocs>;
/** Which window of Design CAD a page is: 'a' (the page in the main window, or the whole-page CAD window) or, later, a
 * window of one drawing. */
export type CadSlot = string;
/** What a window hears of the drawings: another tab is shown (its selection ends), a drawing was opened (its view fits). */
type DocsEvent = 'shown' | 'opened';
/** The tab each window shows after `shown` of `slot` goes: the one to the right, else the last. */
const nextIn = (list: OpenDrawing[], going: ReadonlySet<CadView>, from: CadView | null, slot: CadSlot): CadView | null => {
  const mine = list.filter((d) => d.slot === slot), left = mine.filter((d) => !going.has(d.view));
  const after = mine.slice(mine.findIndex((d) => d.view === from) + 1).find((d) => left.includes(d));
  return left.some((d) => d.view === from) ? from : (after ?? left[left.length - 1])?.view ?? null;
};

/** The drawings open and what is shared by every Design CAD window: the tabs, which drawing changed and where each was
 * saved, the command log and the devices placed last. Kept by the app so the drawings stay open while other pages are
 * shown; each window's own state is `useCad(docs, slot)`. */
export function useCadDocs(projectId: string | undefined) {
  const [tabs, setTabsState] = useState<Tabs>({ open: [], shown: {} });
  // The same, as of now: what opens and closes drawings may run between renders.
  const now = useRef(tabs);
  const setTabs = useCallback((next: Tabs) => { now.current = next; setTabsState(next); }, []);
  // Drawings changed since they were last saved (by file name, lower case), and where each was saved this session.
  const [dirty, setDirty] = useState<ReadonlySet<string>>(() => new Set());
  const markDirty = useCallback((file: string, on = true) => setDirty((d) => {
    const k = file.toLowerCase();
    if (d.has(k) === on) return d;
    const n = new Set(d); if (on) n.add(k); else n.delete(k); return n;
  }), []);
  const isDirty = useCallback((file: string) => dirty.has(file.toLowerCase()), [dirty]);
  const saved = useRef(new Map<string, SavedCopy>());
  const [history, setHistory] = useState<string[]>([]);
  const [recentDevices, setRecentDevices] = useState<string[]>(recentDevicesSaved);
  const usedDevice = useCallback((id: string) => setRecentDevices((list) => {
    const next = withRecentDevice(list, id);
    try { localStorage.setItem(RECENT_DEVICES, JSON.stringify(next)); } catch { /* not remembered */ }
    return next;
  }), []);
  const say = useCallback((line: string) => setHistory((h) => [...h.slice(-49), line]), []);
  // The windows listening, by slot.
  const listeners = useRef(new Set<{ slot: CadSlot; fn: (e: DocsEvent) => void }>());
  const subscribe = useCallback((slot: CadSlot, fn: (e: DocsEvent) => void) => {
    const l = { slot, fn }; listeners.current.add(l);
    return () => { listeners.current.delete(l); };
  }, []);
  const emit = useCallback((e: DocsEvent, slot: CadSlot) => { for (const l of [...listeners.current]) if (l.slot === slot) l.fn(e); }, []);
  // Each open drawing keeps its own engine; closing it gives back that memory. Only when the store goes (the app), never
  // when one window does: a window closing leaves the drawings open.
  useEffect(() => () => { for (const d of now.current.open) d.view.close(); now.current = { open: [], shown: {} }; }, []);
  /** A drawing has been open, or the sample villa offered, since the app started: it does not come back by itself. */
  const sampleDone = useRef(false);
  const changeTabs = useCallback((next: Tabs) => {
    const before = now.current.shown;
    setTabs(next);
    for (const slot of new Set([...Object.keys(before), ...Object.keys(next.shown)])) {
      if ((before[slot] ?? null) === (next.shown[slot] ?? null)) continue;
      emit('shown', slot);
      const v = next.shown[slot];
      if (v) remember(projectId, v.path);
    }
  }, [projectId, setTabs, emit]);
  /** Moves a drawing's tab to another window, where it shows; the window it leaves shows its next tab. The drawing
   * itself (its engine, zoom and pan) is the same one. */
  const moveToSlot = useCallback((v: CadView, to: CadSlot) => {
    const cur = now.current, d = cur.open.find((x) => x.view === v);
    if (!d) return;
    if (d.slot === to) { if (cur.shown[to] !== v) changeTabs({ ...cur, shown: { ...cur.shown, [to]: v } }); return; }
    const from = d.slot;
    const shown = { ...cur.shown, [to]: v, [from]: cur.shown[from] === v ? nextIn(cur.open, new Set([v]), v, from) : cur.shown[from] ?? null };
    changeTabs({ open: cur.open.map((x) => (x === d ? { ...x, slot: to } : x)), shown });
  }, [changeTabs]);
  /** Moves every drawing of window `from` to `to`, which shows the one `from` showed (a window closing gives its drawings back). */
  const moveAll = useCallback((from: CadSlot, to: CadSlot) => {
    const cur = now.current;
    if (!cur.open.some((d) => d.slot === from)) return;
    changeTabs({ open: cur.open.map((d) => (d.slot === from ? { ...d, slot: to } : d)), shown: { ...cur.shown, [from]: null, [to]: cur.shown[from] ?? cur.shown[to] ?? null } });
  }, [changeTabs]);
  /** Shows the tab of an open drawing, as it was left, in window `slot` (a drawing of another window comes here). */
  const show = useCallback((v: CadView, slot: CadSlot = MAIN_SLOT) => {
    if (now.current.open.some((d) => d.view === v)) moveToSlot(v, slot);
  }, [moveToSlot]);
  /** The drawings of a window, in tab order. */
  const drawingsOf = useCallback((slot: CadSlot) => now.current.open.filter((d) => d.slot === slot).map((d) => d.view), []);
  /** The open drawing of a file, by name as the project keeps its plans. */
  const tabOf = useCallback((file: string) => now.current.open.find((d) => sameFile(d.view.file, file))?.view, []);
  /** Opens a drawing in a new tab; `replaces` (the plan it takes over from) gives up its tab. */
  const open = useCallback((v: CadView, replaces?: CadView, slot: CadSlot = MAIN_SLOT) => {
    sampleDone.current = true;
    const list = now.current.open;
    if (list.some((d) => d.view === v)) { show(v, slot); return; }
    const same = list.find((d) => sameFile(d.view.file, v.file));
    // Opened again and unchanged: its tab as it was left, and the copy just read gives back its memory.
    if (same && same.view.path === v.path && sameBytes(same.view.bytes, v.bytes)) {
      v.close();
      show(same.view, slot);
      say(`${same.view.file} is already open`);
      return;
    }
    // A file of the same name (changed, or from another folder) takes over its tab.
    const gone = list.filter((d) => d === same || d.view === replaces);
    for (const d of gone) d.view.close();
    const next = list.filter((d) => !gone.includes(d));
    const into = gone.length ? gone[0].slot : slot;
    next.splice(gone.length ? list.indexOf(gone[0]) : next.length, 0, { view: v, slot: into });
    changeTabs({ open: next, shown: { ...now.current.shown, [into]: v } });
    emit('opened', into);
    rememberPath(projectId, v.file, v.path);
    say(`Command: OPEN  ${v.file} — ${v.info.format}, ${v.info.layers.length} layers${v.info.truncated ? ` (very large: ${shownPart(v.info)} shown)` : ''}`);
    const lines = next.reduce((n, d) => n + d.view.info.segments, 0);
    if (next.length > 1 && lines > MANY_LINES) say(`${next.length} drawings open use about ${(lines / MANY_LINES).toFixed(1)} GB of memory. Close the ones you do not need (CLOSE).`);
  }, [projectId, say, show, changeTabs, emit]);
  /** Closes drawings (all of them when none are named), giving back their memory: the tab to the right shows next, else
   * the last one. What was drawn stays in the project, by file name. Returns what was done, for the status line. */
  const close = useCallback((views?: CadView[]) => {
    const { open: list, shown } = now.current;
    const going = list.filter((d) => !views || views.includes(d.view));
    if (!going.length) return undefined;
    const left = list.filter((d) => !going.includes(d)), goingViews = new Set(going.map((d) => d.view));
    const nextShown: Tabs['shown'] = {};
    for (const slot of new Set(list.map((d) => d.slot))) nextShown[slot] = nextIn(list, goingViews, shown[slot] ?? null, slot);
    for (const d of going) { d.view.close(); markDirty(d.view.file, false); }
    changeTabs({ open: left, shown: nextShown });
    const done = `${going.length === 1 ? going[0].view.file : `${going.length} drawings`} closed. What you drew stays in the project.`;
    say(done);
    return done;
  }, [say, changeTabs, markDirty]);
  /** Another project has been opened: the drawings open are the last one's plans, so none stays. The same project
   * opened again (its version on disk, recovered work) keeps them. */
  const projectOpened = useCallback((id: string | undefined) => { if (id !== projectId) close(); }, [projectId, close]);

  return { projectId, shown: tabs.shown, tabs: tabs.open, drawingsOf, moveToSlot, moveAll, open, show, close, markDirty, isDirty, dirty, saved, tabOf, projectOpened, sampleDone, history, say, recentDevices, usedDevice, subscribe };
}

/** State of one window of the CAD view: its tool, panels, selection and choices, on the drawings of `docs`. */
export function useCad(docs: CadDocs, slot: CadSlot = 'a') {
  const [toggles, setToggles] = useState<CadToggles>({ snap: false, osnap: true, ortho: false, grid: true, dyn: true, polar: false, otrack: false, lwt: true });
  const [fitKey, setFitKey] = useState(0);
  const [showLayers, setShowLayers] = useState(true);
  /** The Blocks palette (INSERT), docked beside the drawing like the layer palette. */
  const [showBlocks, setShowBlocks] = useState(false);
  const [tool, setTool] = useState<CadTool>('none');
  // Devices: what Add device places, on which circuit / board, the device selected (the level is the plan's: cadPlans).
  const [device, setDevice] = useState('ltg');
  /** Fill room (FILL): the ELV device it places — its own choice (the arrow of Fill room, or the palette while FILL runs). */
  const [fillDevice, setFillDevice] = useState<ElvDeviceType>('smoke-detector');
  /** The system Coverage shows — its own choice (the arrow of Coverage, or Coverage on a device's menu). */
  const [coverageSystem, setCoverageSystem] = useState<ElvSystem>('fire-alarm');
  const [feederId, setFeederId] = useState('');
  const [boardId, setBoardId] = useState('');
  const [selected, setSelected] = useState<string | null>(null);
  const [showDevices, setShowDevices] = useState(true);
  // Model or a layout (paper space): the layout's sheet id (null = Model), its viewport selected, and the viewport worked in (MS).
  const [layout, setLayoutState] = useState<string | null>(null);
  const [vpSel, setVpSel] = useState<string | null>(null);
  const [msVp, setMsVp] = useState<string | null>(null);
  const setLayout = useCallback((id: string | null) => { setLayoutState(id); setVpSel(null); setMsVp(null); }, []);
  /** Cable tray runs: the width drawn, and the tray route (none until the engineer assigns one). */
  const [tray, setTray] = useState<{ widthMm: number; service: string; route: string }>({ widthMm: 300, service: 'Power', route: '' });
  /** ELV coverage shown (Level → Coverage) for the system chosen on its arrow. */
  const [coverage, setCoverage] = useState(false);
  /** Circuit wiring tags shown on the plan (Wiring → Tags). */
  const [wireTags, setWireTags] = useState(true);
  /** The feeder whose cable route is drawn or linked. */
  const [cableFeeder, setCableFeeder] = useState('');
  /** The Layer roles table in the side panel (File → Layer roles). */
  const [showRoles, setShowRoles] = useState(false);
  /** Save DXF, Delete, Add found rooms, Update schedules and Copy to level (ribbon), set by the page while it is shown. */
  const actions = useRef<CadActions>(NO_ACTIONS);
  /** Text being typed for the TEXT tool: where it goes (drawing units). */
  const [textAt, setTextAt] = useState<[number, number] | null>(null);
  // A text placed at the next click as it is (a title block field from the Properties palette): its words, height and layer.
  const [textPreset, setTextPreset] = useState<{ text: string; h: number; layer: string } | null>(null);
  // Another tab shown ends the selection and the text being typed; a drawing opened fits to the window.
  const { subscribe } = docs;
  useEffect(() => subscribe(slot, (e) => {
    if (e === 'shown') { setSelected(null); setTextAt(null); setTextPreset(null); }
    else setFitKey((k) => k + 1);
  }), [subscribe, slot]);
  // ORTHO and POLAR turn each other off, as they ask for different directions.
  const toggle = useCallback((k: keyof CadToggles) => setToggles((t) => ({ ...t, [k]: !t[k], ...(k === 'ortho' && !t.ortho ? { polar: false } : k === 'polar' && !t.polar ? { ortho: false } : {}) })), []);
  // The properties palette shown (Ctrl+1), and the taller command history (F2) or the command list (F1).
  const [showProps, setShowProps] = useState(true);
  const [log, setLog] = useState<'history' | 'help' | null>(null);
  // What the ribbon asked of the page while another page was shown: it runs once the page is there (it loads lazily).
  const pending = useRef<((a: CadActions) => void) | null>(null);
  // The layers and properties the ribbon shows, as the page last had them (null with no drawing).
  const [ribbonInfo, setRibbonInfo] = useState<CadRibbonInfo | null>(null);
  // GRID (F7) steps lines → dots → off, like the SLD's grid.
  const [gridDots, setGridDots] = useState(false);
  const cycleGrid = () => {
    if (!toggles.grid) { setToggles((t) => ({ ...t, grid: true })); setGridDots(false); }
    else if (!gridDots) setGridDots(true);
    else { setToggles((t) => ({ ...t, grid: false })); setGridDots(false); }
  };

  // This window's drawings and the one it shows; opening and showing are in this window, and closing all means all of its own.
  const { open: openIn, show: showIn, close: closeIn, drawingsOf, tabs, shown } = docs;
  const drawings = tabs.filter((d) => d.slot === slot).map((d) => d.view);
  const open = useCallback((v: CadView, replaces?: CadView) => openIn(v, replaces, slot), [openIn, slot]);
  const show = useCallback((v: CadView) => showIn(v, slot), [showIn, slot]);
  const close = useCallback((views?: CadView[]) => closeIn(views ?? drawingsOf(slot)), [closeIn, drawingsOf, slot]);

  return { ...docs, slot, view: shown[slot] ?? null, drawings, open, show, close, setGridDots, setToggles, toggles, toggle, gridDots, textPreset, setTextPreset, cycleGrid, fitKey, fit: () => setFitKey((k) => k + 1), showLayers, setShowLayers, showBlocks, setShowBlocks, tool, setTool, device, setDevice, fillDevice, setFillDevice, coverageSystem, setCoverageSystem, feederId, setFeederId, boardId, setBoardId, selected, setSelected, showDevices, setShowDevices, tray, setTray, cableFeeder, setCableFeeder, wireTags, setWireTags, coverage, setCoverage, showRoles, setShowRoles, actions, pending, ribbonInfo, setRibbonInfo, showProps, setShowProps, log, setLog, textAt, setTextAt, layout, setLayout, vpSel, setVpSel, msVp, setMsVp };
}

export type CadState = ReturnType<typeof useCad>;
