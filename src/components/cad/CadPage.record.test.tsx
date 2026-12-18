// @vitest-environment jsdom
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { useState } from 'react';
import CadPage from './CadPage';
import { useCad, useCadDocs, type CadState } from './cadState';
import { useSheetUi } from '../sld/sheetUi';
import '../../engines/cad/cadOps'; // loaded ahead: the engine loads it on demand, which a busy test run can make slow
import { sampleProject } from '../../data/sampleProject';
import type { Project } from '../../types';
import { DRAFT_DEFAULTS } from '../../model/cadDraft';
import { stepLabel, useHistory } from '../../model/history';
import { saveText } from '../../util/files';

vi.mock('../../util/files', async (importOriginal) => ({ ...(await importOriginal<typeof import('../../util/files')>()), saveText: vi.fn(async () => 'Saved recorded.scr') }));
(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
// jsdom has no canvas drawing or resize observer: drawing is skipped, the page still works (the view is 800 × 500).
class Stub { moveTo() {} lineTo() {} closePath() {} observe() {} disconnect() {} }
Object.assign(globalThis, { Path2D: Stub, ResizeObserver: Stub });
HTMLCanvasElement.prototype.getContext = (() => null) as unknown as HTMLCanvasElement['getContext'];

const root0 = path.resolve(__dirname, '../../..');
const bytes = (rel: string) => new Uint8Array(readFileSync(path.join(root0, rel)));
const villa: Project = {
  ...sampleProject, id: 'p1', cadPlanLinks: undefined, cadSketch: undefined, cadLayerFile: undefined, cadLayerStyle: undefined,
  building: { buildings: [{ id: 'V', name: 'Villa', levels: [{ id: 'GF', name: 'Ground', kind: 'ground', heightM: 4 }] }], rooms: [] }
};
let root: Root, host: HTMLDivElement, state: CadState, project: Project;
beforeEach(() => {
  host = document.createElement('div'); document.body.appendChild(host); root = createRoot(host); localStorage.clear(); project = villa;
  (window as { lvds?: unknown }).lvds = { cadFile: {
    engine: async () => bytes('electron/cad/lvds_cad_reader_bg.wasm'),
    sampleBytes: vi.fn(async (name: string) => ({ file: name, bytes: bytes(`electron/samples/${name}`) })),
    openBytes: vi.fn(async () => ({ file: 'plan.dwg', path: '/plans/plan.dwg', bytes: bytes('tests/fixtures/cad/plan-2018.dwg') }))
  } };
});
afterEach(() => { act(() => root.unmount()); document.body.innerHTML = ''; delete (window as { lvds?: unknown }).lvds; });

function Host({ start }: { start: Project }) {
  const cad = useCad(useCadDocs('p1'));
  const h = useHistory(start);
  const sheetUi = useSheetUi();
  const [draft, setDraft] = useState(DRAFT_DEFAULTS);
  state = cad; project = h.value;
  return <CadPage cad={cad} project={h.value} onChange={(next, msg, join) => h.set(next, { step: !join, join, label: stepLabel(msg) })} onStatus={() => {}} sheetUi={sheetUi}
    onUndo={h.undo} canUndo={h.canUndo} draft={draft} onPrefs={(x) => setDraft(x.draft)} />;
}
/** Waits for something on screen (a slower machine takes longer), up to 10 s. */
const until = async (ok: () => boolean) => { for (let i = 0; i < 200 && !ok(); i += 1) await act(async () => { await new Promise((r) => setTimeout(r, 50)); }); expect(ok()).toBe(true); };
const flush = async () => { for (let i = 0; i < 5; i += 1) await act(async () => { await new Promise((r) => setTimeout(r, 0)); }); };
const command = async (text: string) => {
  const input = document.querySelector('input[aria-label="Command"]') as HTMLInputElement;
  await act(async () => {
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(input, text);
    input.dispatchEvent(new Event('input', { bubbles: true }));
  });
  await act(async () => { input.form!.requestSubmit(); });
};
/** SCRIPT, with the file picker answered by a file of this name and text. */
const script = async (name: string, text: string) => {
  await command('SCRIPT');
  const input = document.querySelector('input[aria-label="Script file"]') as HTMLInputElement;
  Object.defineProperty(input, 'files', { value: [{ name, text: async () => text }], configurable: true });
  await act(async () => { input.dispatchEvent(new Event('change', { bubbles: true })); });
};
/** Drawing units → canvas pixels, through the fitted 800 × 500 view. */
const screenOf = (x: number, y: number) => {
  const { extents: [x0, y0, x1, y1] } = state.view!.info;
  const scale = Math.min(800 / (x1 - x0), 500 / (y1 - y0)) * 0.92;
  return [(x - (x0 + x1) / 2) * scale + 400, 250 - (y - (y0 + y1) / 2) * scale];
};
/** A click on the drawing at a point in drawing units. */
const clickAt = async (x: number, y: number) => {
  const [sx, sy] = screenOf(x, y);
  const c = document.querySelector('canvas.cad-over')!;
  await act(async () => {
    c.dispatchEvent(new MouseEvent('mousemove', { clientX: sx, clientY: sy, bubbles: true }));
    c.dispatchEvent(new MouseEvent('mouseup', { clientX: sx, clientY: sy, button: 0, bubbles: true }));
  });
};
const esc = () => act(async () => { document.querySelector('input[aria-label="Command"]')!.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true })); });
const layers = () => Object.values(project.cadLayerFile ?? {}).flatMap((f) => f.layers ?? []);
const lines = () => (project.cadSketch ?? []).flatMap((f) => f.items).filter((it) => it.kind === 'line');
const said = () => state.history;
const last = () => said()[said().length - 1];
const saved = vi.mocked(saveText);

describe('RECORD and STOP (E3)', () => {
  const start = async () => { project = villa; saved.mockClear(); act(() => root.render(<Host start={villa} />)); await flush(); };

  it('records typed lines, a clicked point and Esc, STOP saves them, and SCRIPT plays the file to the same drawing', async () => {
    await start();
    await command('STOP');
    expect(last()).toBe('STOP  Not recording. RECORD starts it.');
    await command('RECORD');
    expect(last()).toBe('RECORD  Recording: every command and answer you type or click is kept. STOP saves it.');
    await command('LAYER N X-LIGHT');
    await command('Z E'); // a view command is not written
    await command('L');
    await clickAt(200000, 0);
    await command('@5000,0');
    await command('');
    await command('RECORD');
    expect(last()).toMatch(/^RECORD {2}Already recording \(\d+ lines so far\)\. STOP saves it\.$/);
    await command('L');
    await clickAt(210000, 3000);
    await esc();
    await command('STOP');
    await until(() => last().startsWith('STOP  '));
    expect(saved).toHaveBeenCalledTimes(1);
    const [name, text, filter, ext] = saved.mock.calls[0];
    expect([name, filter, ext, saved.mock.calls[0][4]]).toEqual(['recorded.scr', 'Design CAD script (.scr)', 'scr', { output: 'cadScript' }]);
    const rows = text.split('\n');
    expect(rows[0]).toBe('; recorded.scr: recorded in Design CAD');
    expect(rows.slice(1, 3)).toEqual(['LAYER N X-LIGHT', 'L']);
    expect(rows[3]).toMatch(/^-?[\d.]+,-?[\d.]+$/);
    expect(rows.slice(4, 7)).toEqual(['@5000,0', '', 'L']);
    expect(rows[8]).toBe('*Cancel*');
    expect(rows.slice(9)).toEqual(['']);
    expect(last()).toBe(`STOP  ${rows.length - 2} lines kept in recorded.scr`);
    const drawn = lines().map((l) => l.pts);
    expect(drawn).toHaveLength(1);
    expect(layers()).toEqual(['X-LIGHT']);
    // Played back on a fresh page, the file makes the same line.
    project = villa;
    act(() => root.render(<Host key="again" start={villa} />));
    await flush();
    await script('recorded.scr', text);
    await until(() => said().some((l) => l.startsWith('SCRIPT  recorded.scr:')));
    expect(lines().map((l) => l.pts)).toEqual(drawn);
    expect(layers()).toEqual(['X-LIGHT']);
  });

  it('keeps the number of objects picked at a Select objects prompt, then the Enter, and not the picking clicks', async () => {
    const X = 200000, line = (id: string, a: [number, number], b: [number, number]) => ({ id, kind: 'line' as const, layer: 'LV-SKETCH', pts: [a, b] });
    const two: Project = { ...villa, cadSketch: [{ file: 'sample-villa-gf.dxf', items: [line('S1', [X, 0], [X + 4000, 0]), line('S2', [X + 4000, 0], [X + 8000, 0])] }] };
    project = two; saved.mockClear();
    act(() => root.render(<Host start={two} />));
    await flush();
    await command('RECORD');
    await command('J');
    await clickAt(X + 2000, 0);
    await clickAt(X + 6000, 0);
    await until(() => /^JOIN {2}.*2.* — Enter when done/.test(last()));
    await command('');
    await command('STOP');
    await until(() => last().startsWith('STOP  '));
    expect(saved.mock.calls[0][1]).toBe('; recorded.scr: recorded in Design CAD\nJ\n; picked 2 objects (pick them again)\n\n');
  });

  it('writes the object picked for MOVE as the pick comment, keeps the base point as x,y, and SCRIPT pauses at the comment', async () => {
    const X = 200000, one: Project = { ...villa, cadSketch: [{ file: 'sample-villa-gf.dxf', items: [{ id: 'S1', kind: 'line', layer: 'LV-SKETCH', pts: [[X, 0], [X + 4000, 0]] }] }] };
    project = one; saved.mockClear();
    act(() => root.render(<Host start={one} />));
    await flush();
    await command('RECORD');
    await command('MOVE');
    await clickAt(X + 2000, 0);
    await until(() => /^MOVE {2}Specify base point/.test(last()));
    await clickAt(X + 2000, 1000);
    await command('@2000,0');
    await command('STOP');
    await until(() => last().startsWith('STOP  '));
    const text = saved.mock.calls[0][1];
    const rows = text.split('\n');
    expect(rows.slice(0, 4)).toEqual(['; recorded.scr: recorded in Design CAD', 'MOVE', '; picked 1 object (pick them again)', '']);
    expect(rows[4]).toMatch(/^-?[\d.]+,-?[\d.]+$/);
    expect(rows[5]).toBe('@2000,0');
    // Played back, the script waits for the pick.
    act(() => root.render(<Host key="replay" start={one} />));
    await flush();
    await script('recorded.scr', text);
    await until(() => said().includes('SCRIPT  Line 3: pick the 1 object, then press Enter.'));
    expect(said().some((l) => l.startsWith('SCRIPT  recorded.scr:'))).toBe(false);
    await clickAt(X + 2000, 0);
    await until(() => /^MOVE {2}Specify base point/.test(last()));
    await command('');
    await until(() => said().some((l) => l.startsWith('SCRIPT  recorded.scr:')));
    expect(said().filter((l) => /Stopped|Nothing was changed/.test(l))).toEqual([]);
  });

  it('says so when nothing was recorded, and drops the recording when the save dialog is cancelled', async () => {
    await start();
    await command('RECORD');
    await command('STOP');
    expect(last()).toBe('STOP  Nothing was recorded.');
    expect(saved).not.toHaveBeenCalled();
    saved.mockResolvedValueOnce(null);
    await command('RECORD');
    await command('LAYER N X-A');
    await command('SAVE');
    await command('STOP');
    await until(() => last() === 'STOP  Not saved; the recording is dropped.');
    expect(saved.mock.calls[0][1]).toContain('LAYER N X-A\n; SAVE (not run from a script)\n');
    await command('STOP');
    expect(last()).toBe('STOP  Not recording. RECORD starts it.');
  });

  it('does not record what a script plays', async () => {
    await start();
    await command('RECORD');
    await script('a.scr', 'LAYER N X-LIGHT\n');
    await until(() => said().some((l) => l.startsWith('SCRIPT  a.scr:')));
    await command('STOP');
    await until(() => last().startsWith('STOP  '));
    // only the typed SCRIPT itself (a refused command, kept as a comment), none of the lines the script played
    expect(saved.mock.calls[0][1]).toBe('; recorded.scr: recorded in Design CAD\n; SCRIPT (not run from a script)\n');
  });

  it('plays *Cancel* as Esc without stopping the script', async () => {
    await start();
    await script('c.scr', 'L\n*Cancel*\nLAYER N X-LIGHT\n');
    await until(() => said().some((l) => l.startsWith('SCRIPT  c.scr:')));
    expect(said()).not.toContain('SCRIPT  Nothing was changed.');
    expect(layers()).toEqual(['X-LIGHT']);
  });

  it('pauses at a pick comment, asks for the picks, and goes on after Enter', async () => {
    await start();
    await script('p.scr', 'JOIN\n; picked 2 objects (pick them again)\n\nLAYER N X-B\n');
    await until(() => said().includes('SCRIPT  Line 2: pick the 2 objects, then press Enter.'));
    await flush();
    expect(layers()).toEqual([]);
    expect(said().some((l) => l.startsWith('SCRIPT  p.scr:'))).toBe(false);
    await command('');
    await until(() => said().some((l) => l.startsWith('SCRIPT  p.scr:')));
    expect(layers()).toEqual(['X-B']);
    expect(said()).not.toContain('SCRIPT   3:');
  });

  it('stops a paused script on Esc and leaves the drawing as it was', async () => {
    await start();
    await script('p.scr', 'LAYER N X-A\nJOIN\n; picked 2 objects (pick them again)\n\nLAYER N X-B\n');
    await until(() => said().includes('SCRIPT  Line 3: pick the 2 objects, then press Enter.'));
    await esc();
    await until(() => said().includes('SCRIPT  Nothing was changed.'));
    expect(said()).toContain('SCRIPT  Stopped by Esc at line 3 of 5.');
    expect(layers()).toEqual([]);
  });
});
