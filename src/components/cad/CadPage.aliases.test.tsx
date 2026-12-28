// @vitest-environment jsdom
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { act, useState } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import CadPage from './CadPage';
import { useCad, useCadDocs, type CadState } from './cadState';
import { useSheetUi } from '../sld/sheetUi';
import type { CadShow } from './cadObjectMenus';
import '../../engines/cad/cadOps'; // loaded ahead: the engine loads it on demand, which a busy test run can make slow
import { sampleProject } from '../../data/sampleProject';
import type { Project } from '../../types';
import { LV_PALETTE, placeItem } from '../../model/cadDevices';
import { DRAFT_DEFAULTS, type DraftSettings } from '../../model/cadDraft';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
// jsdom has no canvas drawing or resize observer: drawing is skipped, the page still works (the view is 800 × 500).
class Stub { moveTo() {} lineTo() {} closePath() {} observe() {} disconnect() {} }
Object.assign(globalThis, { Path2D: Stub, ResizeObserver: Stub });
HTMLCanvasElement.prototype.getContext = (() => null) as unknown as HTMLCanvasElement['getContext'];

const root0 = path.resolve(__dirname, '../../..');
const bytes = (rel: string) => new Uint8Array(readFileSync(path.join(root0, rel)));
const villa: Project = {
  ...sampleProject, id: 'p1', cadPlanLinks: undefined,
  building: { buildings: [{ id: 'V', name: 'Villa', levels: [{ id: 'GF', name: 'Ground', kind: 'ground', heightM: 4 }] }], rooms: [] }
};
let root: Root, host: HTMLDivElement, state: CadState, project: Project;
const onChange = vi.fn((p: Project, _message: string) => { project = p; });
const onPrefs = vi.fn((_p: { draft: DraftSettings; autosaveMin: number }) => {});
beforeEach(() => {
  host = document.createElement('div'); document.body.appendChild(host); root = createRoot(host); localStorage.clear(); project = villa; onChange.mockClear();
  (window as { lvds?: unknown }).lvds = { cadFile: {
    engine: async () => bytes('electron/cad/lvds_cad_reader_bg.wasm'),
    sampleBytes: vi.fn(async (name: string) => ({ file: name, bytes: bytes(`electron/samples/${name}`) })),
    openBytes: vi.fn(async () => ({ file: 'plan.dwg', path: '/plans/plan.dwg', bytes: bytes('tests/fixtures/cad/plan-2018.dwg') }))
  } };
});
afterEach(() => { act(() => root.unmount()); document.body.innerHTML = ''; delete (window as { lvds?: unknown }).lvds; });

function Host({ start = villa, show }: { start?: Project; show?: (s: CadShow) => void }) {
  const cad = useCad(useCadDocs('p1'));
  const [p, setP] = useState(start);
  const sheetUi = useSheetUi();
  const [draft, setDraft] = useState(DRAFT_DEFAULTS);
  state = cad;
  return <CadPage cad={cad} project={p} onChange={(next, msg) => { setP(next); onChange(next, msg); }} onStatus={() => {}} sheetUi={sheetUi}
    draft={draft} onPrefs={(x) => { setDraft(x.draft); onPrefs(x); }} onShow={show} />;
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
/** Drawing units → canvas pixels, through the fitted 800 × 500 view. */
const screenOf = (x: number, y: number) => {
  const { extents: [x0, y0, x1, y1] } = state.view!.info;
  const scale = Math.min(800 / (x1 - x0), 500 / (y1 - y0)) * 0.92;
  return [(x - (x0 + x1) / 2) * scale + 400, 250 - (y - (y0 + y1) / 2) * scale];
};
/** A selection window dragged from one point to another (drawing units). */
const dragWindow = async (a: [number, number], b: [number, number]) => {
  const [[ax, ay], [bx, by]] = [screenOf(...a), screenOf(...b)];
  const c = document.querySelector('canvas.cad-over')!;
  await act(async () => {
    c.dispatchEvent(new MouseEvent('mousedown', { clientX: ax, clientY: ay, button: 0, bubbles: true }));
    c.dispatchEvent(new MouseEvent('mousemove', { clientX: (ax + bx) / 2, clientY: (ay + by) / 2, bubbles: true }));
    c.dispatchEvent(new MouseEvent('mousemove', { clientX: bx, clientY: by, bubbles: true }));
    c.dispatchEvent(new MouseEvent('mouseup', { clientX: bx, clientY: by, button: 0, bubbles: true }));
  });
};
/** A click on the drawing at a point in drawing units, through the fitted 800 × 500 view. */
const clickAt = async (x: number, y: number, shiftKey = false) => {
  const [sx, sy] = screenOf(x, y);
  const c = document.querySelector('canvas.cad-over')!;
  await act(async () => {
    c.dispatchEvent(new MouseEvent('mousemove', { clientX: sx, clientY: sy, bubbles: true }));
    c.dispatchEvent(new MouseEvent('mouseup', { clientX: sx, clientY: sy, button: 0, shiftKey, bubbles: true }));
  });
};


describe('CAD command aliases (2026-11-14)', () => {
  const line = (id: string, a: [number, number], b: [number, number]) => ({ id, kind: 'line' as const, layer: 'LV-SKETCH', pts: [a, b] });
  const X = 200000;
  const two: Project = { ...villa, cadSketch: [{ file: 'sample-villa-gf.dxf', items: [line('S1', [X, 0], [X + 4000, 0]), line('S2', [X + 6000, 1000], [X + 6000, 5000])] }] };
  const hist = () => document.querySelector('.cad-hist')?.textContent ?? '';
  const items = () => project.cadSketch![0].items;
  const start = async () => { project = two; act(() => root.render(<Host start={two} />)); await flush(); act(() => state.toggle('osnap')); };
  /** S1 picked, then ALIGN: the first source point is asked. */
  const alignS1 = async () => {
    await dragWindow([X - 500, -500], [X + 4500, 500]);
    await command('ALIGN');
    await until(() => hist().includes('ALIGN  Specify first source point:'));
  };

  it('LENSUM on a picked tray adds its length in the history, then writes the table on LV-ANNO at a click', async () => {
    const tray = { id: 'S3', kind: 'pline' as const, layer: 'E-TRAY', pts: [[X, 0], [X + 4000, 0]] as [number, number][], tray: { widthMm: 300, service: 'Power' } };
    project = { ...villa, cadSketch: [{ file: 'sample-villa-gf.dxf', items: [tray] }] };
    act(() => root.render(<Host start={project} />)); await flush();
    await dragWindow([X - 500, -500], [X + 4500, 500]);
    await command('LENSUM');
    await until(() => state.history.some((l) => /^LENSUM {2}CT 300 POWER \(E-TRAY\): 1 run, \d+\.\d m$/.test(l)));
    await until(() => hist().includes('LENSUM  [Write at a point/Copy/Done] <Done>:'));
    await command('W');
    await until(() => hist().includes('LENSUM  Click where the table\'s top left corner goes:'));
    await clickAt(X + 1000, 3000);
    await until(() => items().length > 1);
    expect(items().slice(1).every((it) => it.layer === 'LV-ANNO')).toBe(true);
    expect(items().some((it) => it.kind === 'text' && it.text === 'Total')).toBe(true);
    await command('');
    expect(state.tool).toBe('none');
  });

  it('TRAYTAG on a picked tray asks the spacing, repeats its label along it and says how many, as one undo step', async () => {
    const tray = { id: 'S3', kind: 'pline' as const, layer: 'E-TRAY', pts: [[X, 0], [X + 30000, 0]] as [number, number][], tray: { widthMm: 300, service: 'Power' } };
    project = { ...villa, cadSketch: [{ file: 'sample-villa-gf.dxf', items: [tray] }] };
    act(() => root.render(<Host start={project} />)); await flush();
    await dragWindow([X - 500, -500], [X + 30500, 500]);
    await command('TRAYTAG');
    await until(() => hist().includes('TRAYTAG  Every <6 m>:'));
    await command('0');
    await until(() => hist().includes('is not a spacing'));
    await command('');
    await until(() => state.history.some((l) => /^TRAYTAG {2}\d+ tags? on 1 run$/.test(l)));
    expect(items().length).toBeGreaterThan(1);
    expect(items().slice(1).every((it) => it.kind === 'text' && it.text === 'CT 300 POWER' && it.layer === 'LV-ANNO')).toBe(true);
    expect(state.tool).toBe('none');
  });

  it('COUNT of the objects picked says them, then By layer, Table and Copy follow', async () => {
    await start();
    await dragWindow([X - 500, -500], [X + 4500, 500]);
    await command('COUNT');
    await until(() => state.history.some((l) => /^COUNT {2}Picked: .* — 1 in all$/.test(l)));
    await until(() => hist().includes('[Layer/Table/Copy] <Done>:'));
    await command('L');
    await until(() => state.history.includes('COUNT  By layer: LV-SKETCH 1 — 1 in all'));
    await command('T');
    await until(() => hist().includes('COUNT  Click where the table\'s top left corner goes:'));
    await clickAt(X + 1000, 3000);
    await until(() => items().length > 2);
    expect(items().slice(2).every((it) => it.layer === 'LV-ANNO')).toBe(true);
    expect(items().some((it) => it.kind === 'text' && it.text === 'Total')).toBe(true);
    expect(state.tool).toBe('none');
  });

  it('LBL writes typed text along the segment clicked and LENTXT writes the length of the line picked', async () => {
    await start();
    await command('LBL');
    await until(() => hist().includes('LBL  Select a line or a segment:'));
    await clickAt(X + 2000, 0);
    await until(() => hist() === 'LBL  Text:');
    await command('Spare');
    await until(() => hist().includes('LBL  [Above/Below] <Above>:'));
    await command('');
    await until(() => items().length === 3);
    expect(items()[2]).toMatchObject({ kind: 'text', text: 'Spare', layer: 'LV-ANNO', just: 'MC' });
    await until(() => hist() === 'LBL  Select the next segment or Enter:');
    await command('');
    expect(state.tool).toBe('none');
    await dragWindow([X - 500, -500], [X + 4500, 500]);
    await command('LENTXT');
    await until(() => hist().includes('LENTXT  [Above/Below] <Above>:'));
    await command('b');
    await until(() => items().length === 4);
    expect(items()[3].text).toMatch(/^\d+\.\d m$/);
  });

  it('TR is Trim and TRACE traces a room', async () => {
    await start();
    await command('TR');
    await until(() => hist().includes('TRIM  Select the part to cut away'));
    expect(state.tool).toBe('trim');
    await command('TRACE');
    await until(() => state.tool === 'trace');
  });

  it('XL draws XLINE construction lines and RAY draws rays, retaining the base until Enter', async () => {
    await start();
    await command('XL');
    await until(() => state.tool === 'xline');
    await command(`${X},7000`);
    await command(`${X + 1000},7000`);
    await command(`${X},8000`);
    await until(() => items().filter((x) => x.infinite === 'xline').length === 2);
    const xlines = items().filter((x) => x.infinite === 'xline');
    expect(xlines.map((x) => x.pts)).toEqual([[[X, 7000], [X + 1000, 7000]], [[X, 7000], [X, 8000]]]);
    await command('');
    await until(() => state.tool === 'none');

    await command('RAY');
    await until(() => state.tool === 'ray');
    await command(`${X},9000`);
    await command(`@1000<90`);
    await until(() => items().some((x) => x.infinite === 'ray'));
    const ray = items().find((x) => x.infinite === 'ray')!;
    expect(ray.pts[0]).toEqual([X, 9000]);
    expect(ray.pts[1][0]).toBeCloseTo(X, 9);
    expect(ray.pts[1][1]).toBeCloseTo(10000, 9);
  });

  it('LA opens the layer palette, LAYERS shows the Layers panel', async () => {
    await start();
    const side = state.showLayers;
    await command('LA');
    await until(() => !!document.querySelector('[aria-label="Layer palette"]'));
    expect(state.showLayers).toBe(side);
    await command('LA');
    await until(() => !document.querySelector('[aria-label="Layer palette"]'));
    await command('LAYERS');
    await until(() => state.showLayers === !side);
  });

  it('MA then a click on a drawn line hands over to the properties match, asking for the destination', async () => {
    await start();
    await command('MA');
    await until(() => hist().includes('MA  Match: click the device (or drawn object) to copy from:'));
    await clickAt(X + 2000, 0);
    await until(() => state.tool === 'matchprop');
    await until(() => hist().includes('MATCHPROP  Select destination object(s):'));
    expect(hist()).not.toContain('Select the source object');
  });

  it('ALIGN with one pair moves, with two pairs turns (and N does not scale), Y scales', async () => {
    await start();
    await alignS1();
    await command(`${X},0`);
    await until(() => hist().includes('ALIGN  Specify first destination point:'));
    await command(`${X + 1000},1000`);
    await until(() => hist().includes('ALIGN  Specify second source point or <continue>:'));
    await command(`${X},0`);
    await until(() => hist().includes('ALIGN  The source points are the same: specify the second source point again:'));
    await command(`${X + 4000},0`);
    await until(() => hist().includes('ALIGN  Specify second destination point:'));
    await command(`${X + 1000},1000`);
    await until(() => hist().includes('ALIGN  The destination points are the same: specify the second destination point again:'));
    await command(`${X + 1000},3000`);
    await until(() => hist().includes('ALIGN  Scale objects to the alignment points? [Yes/No] <No>:'));
    await command('N'); // answers the question; it is not the NEW command
    await until(() => onChange.mock.calls.some((c) => String(c[1]).startsWith('ALIGN')));
    expect(onChange.mock.calls[onChange.mock.calls.length - 1][1]).toBe('ALIGN  1 object aligned, turned 90° · ⌘Z to undo');
    const [a, b] = items().find((x) => x.id === 'S1')!.pts;
    expect([a[0], a[1], b[0], b[1]].map(Math.round)).toEqual([X + 1000, 1000, X + 1000, 5000]);
    expect(state.tool).toBe('none');
  });

  it('ALIGN with Enter at the second source point only moves', async () => {
    await start();
    await alignS1();
    await command(`${X},0`);
    await command(`${X},2000`);
    await until(() => hist().includes('ALIGN  Specify second source point or <continue>:'));
    await command('');
    await until(() => onChange.mock.calls.some((c) => c[1] === 'ALIGN  1 object aligned (moved) · ⌘Z to undo'));
    expect(items().find((x) => x.id === 'S1')!.pts).toEqual([[X, 2000], [X + 4000, 2000]]);
  });

  it('ALIGN: Yes at the scale question scales to the destination length', async () => {
    await start();
    await alignS1();
    await command(`${X},0`);
    await command(`${X},0`);
    await command(`${X + 4000},0`);
    await command(`${X},2000`);
    await until(() => hist().includes('Scale objects to the alignment points?'));
    await command('Y');
    await until(() => onChange.mock.calls.some((c) => String(c[1]).includes('scaled')));
    expect(onChange.mock.calls[onChange.mock.calls.length - 1][1]).toBe('ALIGN  1 object aligned, turned 90°, scaled 0.5 · ⌘Z to undo');
    const [a, b] = items().find((x) => x.id === 'S1')!.pts;
    expect([a[0], a[1], b[0], b[1]].map(Math.round)).toEqual([X, 0, X, 2000]);
  });

  it('PP and PRINT run PLOT, which on the Model tab is the PDF of the view, as EXPORTPDF', async () => {
    await start();
    const exported = () => state.history.filter((h) => h.startsWith('EXPORT')).length;
    await command('EXPORTPDF');
    await until(() => exported() === 1);
    await command('PP');
    await until(() => exported() === 2);
    await command('PRINT');
    await until(() => exported() === 3);
    expect(state.history.filter((h) => h === 'Command: PLOT')).toHaveLength(2);
  });

  it('DTAG on a picked light: Circuit, Beside writes one linked tag, said once as one undo step', async () => {
    await start();
    act(() => { state.setFeederId('DB-GF1-Y1'); state.setDevice('ltg'); state.setTool('dev'); });
    await clickAt(X + 6000, 3000);
    await until(() => (project.lvPoints ?? []).length === 1);
    act(() => state.setTool('none'));
    await dragWindow([X + 5000, 2000], [X + 7000, 4000]);
    await command('DTAG');
    await until(() => hist().includes('DTAG  Show [Circuit/Load/Type/Room/All] <Circuit>:'));
    await command('C');
    await until(() => hist().includes('DTAG  Place [Beside/Leader/Frame] <Beside>:'));
    await command('');
    await until(() => state.history.includes('DTAG  1 tag written · ⌘Z to undo'));
    const tag = items().find((x) => x.kind === 'text' && x.dtag);
    expect(tag).toMatchObject({ text: 'DB-GF1/Y1', layer: 'LV-ANNO', just: 'ML', dtag: { show: 'circuit' } });
    expect(state.tool).toBe('none');
  });

  it('a drawing opened with an out-of-date device tag says so once; DTAG U rewrites it as one undo step and the mark goes', async () => {
    const placed = placeItem(villa, LV_PALETTE.find((x) => x.id === 'ltg')!, { building: 'V', level: 'GF' }, 206, 3, { feederId: 'DB-GF1-Y1' }).project;
    const tag = { id: 'T1', kind: 'text' as const, layer: 'LV-ANNO', pts: [[X, 0]] as [number, number][], text: 'DB-GF1/R9', h: 250, dtag: { key: 'lv:P1', show: 'circuit' as const } };
    project = { ...placed, cadSketch: [{ file: 'sample-villa-gf.dxf', items: [tag] }] };
    act(() => root.render(<Host start={project} />)); await flush();
    await until(() => state.history.includes('DTAG  1 tag needs updating — type DTAG U'));
    await command('DTAG U');
    await until(() => state.history.includes('DTAG  1 tag updated'));
    expect(items()[0]).toMatchObject({ text: 'DB-GF1/Y1', dtag: { key: 'lv:P1', show: 'circuit' } });
    expect(state.history.filter((l) => l.includes('needs updating'))).toHaveLength(1);
    await command('DTAG U');
    await until(() => state.history.includes('DTAG  Every tag is up to date.'));
  });
  describe('layer tools, ID and ANGLE (batch 6)', () => {
    const FILE = 'sample-villa-gf.dxf';
    const layered = (extra: Partial<Project> = {}): Project => ({ ...villa, ...extra, cadSketch: [{ file: FILE, items: [{ ...line('S1', [X, 0], [X + 4000, 0]), layer: 'E-TEMP' }, line('S2', [X + 6000, 1000], [X + 6000, 5000])] }] });
    const layerOf = (id: string) => items().find((x) => x.id === id)!.layer;

    it('LAYCUR on picked lines moves them to the current layer, said once as one undo step', async () => {
      project = layered({ cadLayerFile: { [FILE]: { current: 'E-LIGHT', layers: ['E-LIGHT', 'E-TEMP'] } } });
      act(() => root.render(<Host start={project} />)); await flush();
      await dragWindow([X - 500, -500], [X + 7000, 6000]);
      await command('LAYCUR');
      await until(() => state.history.includes('LAYCUR  2 objects moved to E-LIGHT · ⌘Z to undo'));
      expect([layerOf('S1'), layerOf('S2')]).toEqual(['E-LIGHT', 'E-LIGHT']);
      expect(state.tool).toBe('none');
    });

    it('ID gives a point in metres and ANGLE the angle between two lines', async () => {
      await start();
      await command('ID');
      await until(() => hist().includes('ID  Specify point:'));
      await command('4000,2500');
      await until(() => state.history.some((l) => /^ID {2}X = [\d.]+ m, Y = [\d.]+ m$/.test(l)));
      expect(state.tool).toBe('none');
      await command('ANGLE');
      await until(() => hist().includes('ANGLE  Select the first line:'));
      await clickAt(X + 2000, 0);
      await until(() => hist().includes('ANGLE  Select the second line:'));
      await clickAt(X + 6000, 3000);
      await until(() => state.history.includes('ANGLE  90.00° (the other side 90.00°)'));
      expect(state.tool).toBe('none');
    });

    it('LAYWALK shows one layer at a time; Esc puts every layer back exactly as it was', async () => {
      const before = layered({ cadLayerFile: { [FILE]: { layers: ['E-TEMP'] } } });
      project = before;
      act(() => root.render(<Host start={before} />)); await flush();
      await command('LAYWALK');
      await until(() => /LAYWALK {2}LV-SKETCH \(\d+ of \d+\) \[Next\/Previous\/Done\] <Next>:/.test(hist()));
      expect(project).not.toBe(before);
      await command('');
      await until(() => state.history.filter((l) => /^LAYWALK {2}\S+ \(\d+ of \d+\) /.test(l)).length === 2);
      expect(state.history.filter((l) => /^LAYWALK {2}\S+ \(\d+ of \d+\) /.test(l))[1]).not.toContain('LV-SKETCH');
      expect(project.cadLayerFile?.[FILE]?.iso?.length).toBeGreaterThan(0);
      act(() => { window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' })); });
      await until(() => state.history.includes('LAYWALK  Every layer is back as it was.'));
      expect(project).toBe(before);
      expect(state.tool).toBe('none');
    });

    it('LAYWALK Done keeps the view', async () => {
      const before = layered({ cadLayerFile: { [FILE]: { layers: ['E-TEMP'] } } });
      project = before;
      act(() => root.render(<Host start={before} />)); await flush();
      await command('LAYWALK');
      await until(() => hist().includes('LAYWALK  LV-SKETCH ('));
      await command('D');
      await until(() => state.history.some((l) => l.startsWith('LAYWALK  Done: LV-SKETCH stays shown')));
      expect(project).not.toBe(before);
      expect(state.history).not.toContain('LAYWALK  Every layer is back as it was.');
    });

    it('LAYMRG asks both layers, then Yes merges one into the other as one undo step; the current layer is refused', async () => {
      project = layered({ cadLayerFile: { [FILE]: { layers: ['E-TEMP', 'E-LIGHT'] } } });
      act(() => root.render(<Host start={project} />)); await flush();
      await command('LAYMRG');
      await until(() => hist().includes('LAYMRG  Select an object on the layer to merge:'));
      await clickAt(X + 2000, 0);
      await until(() => hist().includes('LAYMRG  Select an object on the layer to merge into:'));
      await command('N');
      await until(() => hist().includes('LAYMRG  Layer to merge into:'));
      await command('E-LIGHT');
      await until(() => hist().includes('LAYMRG  Merge 1 object of E-TEMP into E-LIGHT and remove E-TEMP? [Yes/No] <No>:'));
      await command('Y');
      await until(() => state.history.includes('LAYMRG  E-TEMP merged into E-LIGHT (1 object); E-TEMP removed · ⌘Z to undo'));
      expect(layerOf('S1')).toBe('E-LIGHT');
      expect(project.cadLayerFile?.[FILE]?.layers).toEqual(['E-LIGHT']);
      await command('CLAYER E-LIGHT');
      await until(() => state.history.some((l) => l.startsWith('CLAYER  Current layer: E-LIGHT')));
      await command('LAYMRG');
      await until(() => state.tool === 'laymrg');
      await clickAt(X + 2000, 0);
      await until(() => hist().includes('merge into:'));
      await command('N');
      await command('LV-SKETCH');
      await until(() => state.history.includes('LAYMRG  E-LIGHT is the current layer; set another one current first.'));
    });

    it('COPYTOLAYER with a name that is not a layer offers Create, then copies in place', async () => {
      await start();
      await dragWindow([X - 500, -500], [X + 4500, 500]);
      await command('COPYTOLAYER');
      await until(() => hist().includes('COPYTOLAYER  Layer name or [Pick an object] <LV-SKETCH>:'));
      await command('E-POWR');
      await until(() => hist().includes('COPYTOLAYER  No layer E-POWR. [Create/Retype] <Retype>:'));
      await command('C');
      await until(() => state.history.includes('COPYTOLAYER  1 object copied to E-POWR · ⌘Z to undo'));
      expect(items()).toHaveLength(3);
      expect(items().filter((x) => x.layer === 'E-POWR')).toHaveLength(1);
      expect(layerOf('S1')).toBe('LV-SKETCH');
      expect(project.cadLayerFile?.[FILE]?.layers).toContain('E-POWR');
    });
  });
  describe('clean-up, text and switch tools (batch 6, part 2)', () => {
    const FILE = 'sample-villa-gf.dxf';
    const t = (id: string, text: string, y: number) => ({ id, kind: 'text' as const, layer: 'LV-ANNO', pts: [[X, y]] as [number, number][], text, h: 250 });
    it('OVERKILL with Enter for all lines asks the tolerance and removes a doubled line as one undo step', async () => {
      project = { ...villa, cadSketch: [{ file: FILE, items: [line('S1', [X, 0], [X + 4000, 0]), line('S2', [X + 4000, 0], [X, 0]), line('S3', [X, 1000], [X + 4000, 1000])] }] };
      act(() => root.render(<Host start={project} />)); await flush();
      await command('OVERKILL');
      await until(() => hist().includes('OVERKILL  Select objects or Enter for all drawn lines:'));
      await command('');
      await until(() => hist().includes('OVERKILL  Tolerance <1 mm>:'));
      await command('');
      await until(() => state.history.includes('OVERKILL  1 duplicate line removed, 0 overlaps cut back · ⌘Z to undo'));
      expect(items().map((x) => x.id)).toEqual(['S1', 'S3']);
    });
    it('OVERKILL with Enter for all merges touching arcs into a circle and removes arcs on a circle', async () => {
      const a1 = { id: 'A1', kind: 'arc' as const, layer: 'LV-SKETCH', pts: [[X + 500, 500]] as [number, number][], r: 300, a0: 0, a1: Math.PI };
      const a2 = { id: 'A2', kind: 'arc' as const, layer: 'LV-SKETCH', pts: [[X + 500, 500]] as [number, number][], r: 300, a0: Math.PI, a1: 2 * Math.PI };
      const c1 = { id: 'C1', kind: 'circle' as const, layer: 'LV-SKETCH', pts: [[X + 1500, 500]] as [number, number][], r: 300 };
      const onC = { id: 'A3', kind: 'arc' as const, layer: 'LV-SKETCH', pts: [[X + 1500, 500]] as [number, number][], r: 300, a0: 0, a1: Math.PI / 2 };
      project = { ...villa, cadSketch: [{ file: FILE, items: [a1, a2, c1, onC] }] };
      act(() => root.render(<Host start={project} />)); await flush();
      await command('OVERKILL');
      await until(() => hist().includes('OVERKILL  Select objects or Enter for all drawn lines:'));
      await command('');
      await until(() => hist().includes('OVERKILL  Tolerance <1 mm>:'));
      await command('');
      await until(() => state.history.includes('OVERKILL  0 duplicate lines removed, 2 overlaps cut back · ⌘Z to undo'));
      expect(items().map((x) => [x.id, x.kind])).toEqual([['A1', 'circle'], ['C1', 'circle']]);
    });
    it('OVERKILL accepts pre-selected arcs and skips directly to tolerance while leaving unselected arcs alone', async () => {
      const a1 = { id: 'A1', kind: 'arc' as const, layer: 'LV-SKETCH', pts: [[X + 500, 500]] as [number, number][], r: 300, a0: 0, a1: Math.PI };
      const a2 = { id: 'A2', kind: 'arc' as const, layer: 'LV-SKETCH', pts: [[X + 500, 500]] as [number, number][], r: 300, a0: 0, a1: Math.PI };
      const a3 = { id: 'A3', kind: 'arc' as const, layer: 'LV-SKETCH', pts: [[X + 3500, 500]] as [number, number][], r: 300, a0: 0, a1: Math.PI };
      const a4 = { id: 'A4', kind: 'arc' as const, layer: 'LV-SKETCH', pts: [[X + 3500, 500]] as [number, number][], r: 300, a0: 0, a1: Math.PI };
      project = { ...villa, cadSketch: [{ file: FILE, items: [a1, a2, a3, a4] }] };
      act(() => root.render(<Host start={project} />)); await flush();
      await until(() => !!state.view?.info);
      await dragWindow([X, 0], [X + 1000, 1000]);
      await command('OVERKILL');
      await until(() => hist().includes('OVERKILL  Tolerance <1 mm>:'));
      await command('');
      await until(() => state.history.includes('OVERKILL  1 duplicate line removed, 0 overlaps cut back · ⌘Z to undo'));
      expect(items().map((x) => x.id)).toEqual(['A1', 'A3', 'A4']);
    });
    it('RESCALE 200 resizes a drawn text for 1:200, says so and sets the annotation scale as one undo step', async () => {
      project = { ...villa, cadSketch: [{ file: FILE, items: [t('S1', 'Lobby', 0)] }] };
      act(() => root.render(<Host start={project} />)); await flush();
      await command('RESCALE');
      await until(() => hist().includes('RESCALE  From 1:<100> to 1:<200>:'));
      await command('200');
      await until(() => hist().includes('RESCALE  [All annotation/Selection] <All>:'));
      await command('');
      await until(() => state.history.includes('RESCALE  1 object resized for 1:200 (1 text) · ⌘Z to undo'));
      expect(items()[0].h).toBe(500);
      expect(project.cadAnno?.scale).toBe(200);
    });
    it('ANNOCHECK by Paper and scale numbers a text that prints too small and offers the loop', async () => {
      project = { ...villa, cadSketch: [{ file: FILE, items: [t('S1', 'Lobby', 0)] }] };
      act(() => root.render(<Host start={project} />)); await flush();
      await command('ANNOCHECK');
      await until(() => hist().includes('ANNOCHECK  Check [Each layout/Paper and scale] <Each layout>:'));
      await command('');
      await until(() => state.history.includes('ANNOCHECK  No layouts yet: check by Paper and scale.'));
      await command('');
      await until(() => hist().includes('ANNOCHECK  Print scale 1:<100>:'));
      await command('200');
      await until(() => hist().includes('ANNOCHECK  Smallest text [1.8/2.5] <1.8>:'));
      await command('');
      await until(() => state.history.includes('1  "Lobby" prints 1.25 mm (paper A1, 1:200)'));
      await until(() => hist().includes('ANNOCHECK  1 finding. [Next/Zoom to n/Pick all/Fix/Done] <Next>:'));
      await command('F');
      await until(() => state.history.includes('ANNOCHECK  1 text raised to 1.8 mm · ⌘Z to undo'));
      expect(items()[0].h).toBe(360);
    });
    it('TSUM on picked texts says the total in the history, and Write at a point puts it on LV-ANNO', async () => {
      project = { ...villa, cadSketch: [{ file: FILE, items: [t('S1', '1.2 kW', 0), t('S2', '800 W', 400), t('S3', 'Lobby', 800)] }] };
      act(() => root.render(<Host start={project} />)); await flush();
      await dragWindow([X - 500, -500], [X + 3000, 1500]);
      await command('TSUM');
      await until(() => state.history.includes('TSUM  3 texts, 2 with a number: 1.2 kW + 800 W = 2 kW'));
      await until(() => hist().includes('TSUM  [Write at a point/Done] <Done>:'));
      await command('W');
      await clickAt(X + 1000, 3000);
      await until(() => items().length === 4);
      expect(items()[3]).toMatchObject({ kind: 'text', layer: 'LV-ANNO', text: '2 kW' });
    });
    it('TXT2MTXT joins picked texts into one note and removes them, as one undo step', async () => {
      project = { ...villa, cadSketch: [{ file: FILE, items: [t('S1', 'Upper', 400), t('S2', 'Lower', 0)] }] };
      act(() => root.render(<Host start={project} />)); await flush();
      await dragWindow([X - 500, -500], [X + 3000, 1000]);
      await command('TXT2MTXT');
      await until(() => state.history.includes('TXT2MTXT  2 texts joined into one note · ⌘Z to undo'));
      expect(items()).toHaveLength(1);
      expect(items()[0].kind).toBe('mtext');
    });
    it('JUMP on a picked line draws a half-circle where another line crosses it', async () => {
      project = { ...villa, cadSketch: [{ file: FILE, items: [line('S1', [X, 0], [X + 4000, 0]), line('S2', [X + 2000, -1000], [X + 2000, 1000])] }] };
      act(() => root.render(<Host start={project} />)); await flush();
      await clickAt(X + 500, 0);
      await command('JUMP');
      await until(() => hist().includes('JUMP  [Arc/Gap] <Arc>:'));
      await command('');
      await until(() => state.history.includes('JUMP  1 jump made · ⌘Z to undo'));
      expect(items().filter((x) => x.kind === 'arc')).toHaveLength(1);
      expect(items().some((x) => x.id === 'S1')).toBe(false);
    });
    it('SWLINK asks the switch, then the lights, and draws one dashed linked line', async () => {
      await start();
      act(() => { state.setFeederId('DB-GF1-Y1'); state.setDevice('ltg'); state.setTool('dev'); });
      await clickAt(X + 6000, 3000);
      await until(() => (project.lvPoints ?? []).length === 1);
      act(() => state.setTool('none'));
      act(() => { state.setDevice('switch'); state.setTool('dev'); });
      await clickAt(X, 3000);
      await until(() => (project.cadAccessories ?? []).length === 1);
      act(() => state.setTool('none'));
      await command('SWLINK');
      await until(() => hist().includes('SWLINK  Select the switch:'));
      await clickAt(200000 + 0, 3000);
      await until(() => hist().includes('SWLINK  Select the lights it controls, then Enter:'));
      await clickAt(X + 6000, 3000);
      await until(() => hist().includes('SWLINK  1 light — Enter when done'));
      await command('');
      await until(() => state.history.some((l) => /^SWLINK {2}Switch .+ → 1 light · ⌘Z to undo$/.test(l)));
      const link = items().find((x) => x.swlink)!;
      expect(link).toMatchObject({ layer: 'LV-ANNO', lt: 'dashed' });
      expect(link.swlink!.lights).toHaveLength(1);
    });
  });

  describe('MEASUREGEOM (MEA) and OOPS (OO) (step C6)', () => {
    const FILE = 'sample-villa-gf.dxf';

    it('MEA prompts options, hands Distance (D / Enter) to dist, Area (AR) to area, and cancels on Esc', async () => {
      await start();
      await command('MEA');
      await until(() => hist().includes('MEASUREGEOM  [Distance/Radius/Angle/Area] <Distance>:'));
      expect(state.tool).toBe('measuregeom');
      await command('');
      await until(() => state.tool === 'dist');

      await command('MEASUREGEOM');
      await until(() => state.tool === 'measuregeom');
      await command('D');
      await until(() => state.tool === 'dist');

      await command('MEA');
      await until(() => state.tool === 'measuregeom');
      await command('AR');
      await until(() => state.tool === 'area');

      await command('MEA');
      await until(() => state.tool === 'measuregeom');
      act(() => { window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' })); });
      await until(() => state.tool === 'none');
    });

    it('MEA Radius measures a circle and Angle measures two lines or an arc', async () => {
      const circle = { id: 'S3', kind: 'circle' as const, layer: 'LV-SKETCH', pts: [[X + 2000, 3000]] as [number, number][], r: 1000 };
      const arc = { id: 'S4', kind: 'arc' as const, layer: 'LV-SKETCH', pts: [[X + 5000, 3000]] as [number, number][], r: 1000, a0: 0, a1: Math.PI / 2 };
      project = { ...villa, cadSketch: [{ file: FILE, items: [line('S1', [X, 0], [X + 4000, 0]), line('S2', [X + 6000, 1000], [X + 6000, 5000]), circle, arc] }] };
      act(() => root.render(<Host start={project} />)); await flush();
      act(() => state.toggle('osnap'));

      await command('MEA');
      await until(() => state.tool === 'measuregeom');
      await command('R');
      await until(() => hist().includes('MEASUREGEOM  Select arc or circle:'));
      await clickAt(X + 3000, 3000);
      await until(() => state.history.includes('MEASUREGEOM  Radius = 1000.00, Diameter = 2000.00'));
      expect(state.tool).toBe('none');

      await command('MEA');
      await until(() => state.tool === 'measuregeom');
      await command('A');
      await until(() => hist().includes('MEASUREGEOM  Select arc or first line:'));
      await clickAt(X + 2000, 0);
      await until(() => hist().includes('MEASUREGEOM  Select second line:'));
      await clickAt(X + 6000, 3000);
      await until(() => state.history.includes('MEASUREGEOM  Angle = 90.00° (the other side 90.00°)'));
      expect(state.tool).toBe('none');

      await command('MEA');
      await until(() => state.tool === 'measuregeom');
      await command('A');
      await until(() => hist().includes('MEASUREGEOM  Select arc or first line:'));
      await clickAt(X + 5000 + 1000 * Math.SQRT1_2, 3000 + 1000 * Math.SQRT1_2);
      await until(() => state.history.includes('MEASUREGEOM  Angle = 90.00°'));
      expect(state.tool).toBe('none');
    });

    it('OO brings back only the last ERASE even after another command, once as one undo step, then clears', async () => {
      await start();
      await command('OO');
      await until(() => state.history.includes('OOPS  Nothing erased to bring back.'));

      // Erase S1, then draw another line so a new command runs between ERASE and OOPS
      await dragWindow([X - 500, -500], [X + 4500, 500]);
      await command('ERASE');
      await until(() => items().length === 1);
      expect(items()[0].id).toBe('S2');

      await command('LINE');
      await until(() => state.tool === 'line');
      await command(`${X},2000`);
      await command(`${X + 2000},2000`);
      await command('');
      act(() => { window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' })); });
      await until(() => state.tool === 'none' && items().length === 2);

      const callsBefore = onChange.mock.calls.length;
      await command('OO');
      await until(() => state.history.includes('OOPS  1 object brought back · ⌘Z to undo'));
      expect(onChange.mock.calls.length).toBe(callsBefore + 1);
      expect(items()).toHaveLength(3);
      expect(items().some((x) => x.pts[0][1] === 0 && x.pts[1][1] === 0)).toBe(true);
      expect(items().some((x) => x.pts[0][1] === 2000 && x.pts[1][1] === 2000)).toBe(true);

      // Second OOPS has nothing left to bring back
      await command('OOPS');
      await until(() => state.history.filter((l) => l === 'OOPS  Nothing erased to bring back.').length === 2);

      // Two consecutive ERASEs: OO restores only the second one
      await dragWindow([X - 500, -500], [X + 4500, 500]);
      await command('E');
      await until(() => items().length === 2);
      await dragWindow([X - 500, 1500], [X + 2500, 2500]);
      await command('E');
      await until(() => items().length === 1);

      await command('OO');
      await until(() => items().length === 2);
      expect(items().some((x) => x.pts[0][1] === 2000)).toBe(true);
      expect(items().some((x) => x.pts[0][1] === 0)).toBe(false);
    });
  });
});
