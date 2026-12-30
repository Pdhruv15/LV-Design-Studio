// @vitest-environment jsdom
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { act, useState } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import CadPage from './CadPage';
import { useCad, useCadDocs, type CadState } from './cadState';
import { useSheetUi } from '../sld/sheetUi';
import '../../engines/cad/cadOps';
import { sampleProject } from '../../data/sampleProject';
import type { Project, SketchItem } from '../../types';
import { DRAFT_DEFAULTS } from '../../model/cadDraft';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
type Seen = { preview?: SketchItem[]; selectedSketch?: string | string[] | null; windowSelect?: boolean };
const seen = vi.hoisted(() => ({ last: {} as Seen }));
vi.mock('./CadCanvas', async (importOriginal) => {
  const real = await importOriginal<typeof import('./CadCanvas')>();
  const Canvas = real.default;
  return {
    ...real,
    default: (p: Parameters<typeof Canvas>[0]) => {
      seen.last = { preview: p.preview, selectedSketch: p.selectedSketch, windowSelect: p.windowSelect };
      return Canvas(p);
    }
  };
});
class Stub { moveTo() {} lineTo() {} closePath() {} arc() {} observe() {} disconnect() {} }
Object.assign(globalThis, { Path2D: Stub, ResizeObserver: Stub });
HTMLCanvasElement.prototype.getContext = (() => null) as unknown as HTMLCanvasElement['getContext'];

const root0 = path.resolve(__dirname, '../../..');
const bytes = (rel: string) => new Uint8Array(readFileSync(path.join(root0, rel)));
const F = 'sample-villa-gf.dxf';
const X = 200000;
const line = (id: string, layer: string, a: [number, number], b: [number, number]): SketchItem => ({ id, kind: 'line', layer, pts: [a, b] });

const villa: Project = {
  ...sampleProject,
  id: 'p1',
  cadPlanLinks: undefined,
  cadLayerFile: undefined,
  cadLayerStyle: undefined,
  cadSketch: undefined,
  cadGroups: undefined,
  lvPoints: [],
  elvDevices: [],
  cadPlans: [{ building: 'V', level: 'GF', file: F, units: 4 }],
  building: { buildings: [{ id: 'V', name: 'Villa', levels: [{ id: 'GF', name: 'Ground', kind: 'ground', heightM: 4 }] }], rooms: [] }
};

let root: Root, host: HTMLDivElement, state: CadState, project: Project;
const onChange = vi.fn((p: Project, _msg: string) => { project = p; });

beforeEach(() => {
  host = document.createElement('div');
  document.body.appendChild(host);
  root = createRoot(host);
  localStorage.clear();
  project = villa;
  onChange.mockClear();
  (window as { lvds?: unknown }).lvds = {
    cadFile: {
      engine: async () => bytes('electron/cad/lvds_cad_reader_bg.wasm'),
      sampleBytes: vi.fn(async (name: string) => ({ file: name, bytes: bytes(`electron/samples/${name}`) }))
    }
  };
});
afterEach(() => {
  act(() => root.unmount());
  document.body.innerHTML = '';
  delete (window as { lvds?: unknown }).lvds;
});

function Host({ start = villa }: { start?: Project }) {
  const cad = useCad(useCadDocs('p1'));
  const [p, setP] = useState(start);
  const sheetUi = useSheetUi();
  state = cad;
  return <CadPage cad={cad} project={p} onChange={(next, msg) => { setP(next); onChange(next, msg); }} onStatus={() => {}} sheetUi={sheetUi} draft={DRAFT_DEFAULTS} />;
}

const until = async (ok: () => boolean) => {
  for (let i = 0; i < 200 && !ok(); i += 1) await act(async () => { await new Promise((r) => setTimeout(r, 50)); });
  expect(ok()).toBe(true);
};
const flush = async () => {
  for (let i = 0; i < 5; i += 1) await act(async () => { await new Promise((r) => setTimeout(r, 0)); });
};
const command = async (text: string) => {
  const input = document.querySelector('input[aria-label="Command"]') as HTMLInputElement;
  await act(async () => {
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(input, text);
    input.dispatchEvent(new Event('input', { bubbles: true }));
  });
  await act(async () => { input.form!.requestSubmit(); });
  await flush();
};
const screenOf = (x: number, y: number) => {
  const { extents: [x0, y0, x1, y1] } = state.view!.info;
  const scale = Math.min(800 / (x1 - x0), 500 / (y1 - y0)) * 0.92;
  return [(x - (x0 + x1) / 2) * scale + 400, 250 - (y - (y0 + y1) / 2) * scale];
};
const clickAt = async (x: number, y: number) => {
  const [sx, sy] = screenOf(x, y);
  const c = document.querySelector('canvas.cad-over')!;
  await act(async () => {
    c.dispatchEvent(new MouseEvent('mousemove', { clientX: sx, clientY: sy, bubbles: true }));
    c.dispatchEvent(new MouseEvent('mouseup', { clientX: sx, clientY: sy, button: 0, bubbles: true }));
  });
  await flush();
};
const hover = async (x: number, y: number) => {
  const [sx, sy] = screenOf(x, y);
  await act(async () => {
    document.querySelector('canvas.cad-over')!.dispatchEvent(new MouseEvent('mousemove', { clientX: sx, clientY: sy, bubbles: true }));
  });
};
const esc = async () => {
  await act(async () => {
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
  });
};
const openWith = async (start: Project) => {
  project = start;
  act(() => root.render(<Host start={start} />));
  await until(() => state.view?.file === F);
  await flush();
  act(() => state.toggle('osnap'));
};
const items = () => project.cadSketch?.[0]?.items ?? [];
const item = (id: string) => items().find((x) => x.id === id)!;
const hist = () => document.querySelector('.cad-hist')?.textContent ?? '';

describe('Typed selection modes at Select objects prompts (F, WP, CP, P, L)', () => {
  it('F (Fence) shows rubber line preview, ignores locked/frozen/hidden layers, and selects crossed objects in SCALE', async () => {
    const start: Project = {
      ...villa,
      cadSketch: [{ file: F, items: [
        line('A', 'LV-SKETCH', [X, 0], [X + 4000, 0]),
        line('B', 'LV-SKETCH', [X, 1000], [X + 4000, 1000]),
        line('MISS', 'LV-SKETCH', [X, 5000], [X + 4000, 5000]),
        line('LOCKED', 'E-LOCK', [X, 500], [X + 4000, 500]),
        line('FROZEN', 'E-FRZ', [X, 600], [X + 4000, 600]),
        line('HIDDEN', 'E-OFF', [X, 700], [X + 4000, 700])
      ] }],
      cadLayerStyle: { [F]: { 'E-LOCK': { lock: true }, 'E-FRZ': { freeze: true }, 'E-OFF': { hidden: true } } }
    };
    await openWith(start);
    await command('SCALE');
    await command('F');
    expect(seen.last.windowSelect).toBe(false);
    await clickAt(X + 2000, -500);
    await hover(X + 2000, 1500);
    // Rubber line preview while picking fence points.
    expect(seen.last.preview?.some((p) => p.id === '_sel' && p.kind === 'line' && p.pts.length === 2)).toBe(true);
    await clickAt(X + 2000, 1500);
    // Enter ends the fence.
    await command('');
    expect(seen.last.selectedSketch).toEqual(['A', 'B']);
    expect(seen.last.preview?.some((p) => p.id === '_sel')).toBe(false);

    // Enter ends SCALE's pick phase, then base point and factor 2.
    await command('');
    await command(`${X},0`);
    await command('2');
    expect(Math.round(item('A').pts[1][0])).toBe(X + 8000);
    expect(Math.round(item('B').pts[1][0])).toBe(X + 8000);
    // Uncrossed and non-pickable objects stayed untouched.
    expect(Math.round(item('MISS').pts[1][0])).toBe(X + 4000);
    expect(Math.round(item('LOCKED').pts[1][0])).toBe(X + 4000);
    expect(Math.round(item('FROZEN').pts[1][0])).toBe(X + 4000);
    expect(Math.round(item('HIDDEN').pts[1][0])).toBe(X + 4000);
  });

  it('WP (Window Polygon) shows closed rubber polygon preview and selects only wholly inside pickable objects', async () => {
    const start: Project = {
      ...villa,
      cadSketch: [{ file: F, items: [
        line('IN', 'LV-SKETCH', [X + 1000, 1000], [X + 2000, 1000]),
        line('CROSS', 'LV-SKETCH', [X + 1000, 2000], [X + 5000, 2000]),
        line('LOCKED', 'E-LOCK', [X + 1000, 1500], [X + 2000, 1500])
      ] }],
      cadLayerStyle: { [F]: { 'E-LOCK': { lock: true } } }
    };
    await openWith(start);
    await command('MIRROR');
    await command('WP');
    await command(`${X},0`);
    await command(`${X + 3000},0`);
    await hover(X + 3000, 3000);
    // Rubber polygon preview closes once 2+ points and cursor exist.
    expect(seen.last.preview?.some((p) => p.id === '_sel' && p.kind === 'pline' && p.closed === true && p.pts.length === 3)).toBe(true);
    await command(`${X + 3000},3000`);
    await command(`${X},3000`);
    await command('');
    expect(seen.last.selectedSketch).toEqual(['IN']);
  });

  it('CP (Crossing Polygon) selects inside and crossing objects in MOVE and moves them', async () => {
    const start: Project = {
      ...villa,
      cadSketch: [{ file: F, items: [
        line('IN', 'LV-SKETCH', [X + 1000, 1000], [X + 2000, 1000]),
        line('CROSS', 'LV-SKETCH', [X + 1000, 2000], [X + 5000, 2000]),
        line('OUT', 'LV-SKETCH', [X + 6000, 6000], [X + 7000, 6000]),
        line('HIDDEN', 'E-OFF', [X + 1000, 1500], [X + 2000, 1500])
      ] }],
      cadLayerStyle: { [F]: { 'E-OFF': { hidden: true } } }
    };
    await openWith(start);
    await command('MOVE');
    await command('CP');
    await command(`${X},0`);
    await command(`${X + 3000},0`);
    await command(`${X + 3000},3000`);
    await command(`${X},3000`);
    await command('');
    expect(seen.last.selectedSketch).toEqual(['IN', 'CROSS']);
    // MOVE now accepts base point and second point directly.
    await command(`${X},0`);
    await command(`${X + 500},0`);
    expect(Math.round(item('IN').pts[0][0])).toBe(X + 1500);
    expect(Math.round(item('CROSS').pts[0][0])).toBe(X + 1500);
    expect(Math.round(item('OUT').pts[0][0])).toBe(X + 6000);
    expect(Math.round(item('HIDDEN').pts[0][0])).toBe(X + 1000);
  });

  it('L (Last) picks the last visible, pickable drawn object and skips locked/frozen/hidden newer ones', async () => {
    const start: Project = {
      ...villa,
      cadSketch: [{ file: F, items: [
        line('FIRST', 'LV-SKETCH', [X, 0], [X + 1000, 0]),
        line('LAST_OK', 'LV-SKETCH', [X, 1000], [X + 1000, 1000]),
        line('NEWER_LOCKED', 'E-LOCK', [X, 2000], [X + 1000, 2000]),
        line('NEWER_FROZEN', 'E-FRZ', [X, 3000], [X + 1000, 3000]),
        line('NEWER_HIDDEN', 'E-OFF', [X, 4000], [X + 1000, 4000])
      ] }],
      cadLayerStyle: { [F]: { 'E-LOCK': { lock: true }, 'E-FRZ': { freeze: true }, 'E-OFF': { hidden: true } } }
    };
    await openWith(start);
    await command('LAYCUR');
    await command('L');
    expect(seen.last.selectedSketch).toEqual(['LAST_OK']);
  });

  it('P (Previous) recalls the previous selection set across commands and drops unpickable items', async () => {
    const start: Project = {
      ...villa,
      cadSketch: [{ file: F, items: [
        line('A', 'LV-SKETCH', [X, 0], [X + 1000, 0]),
        line('B', 'E-TWO', [X, 1000], [X + 1000, 1000]),
        line('C', 'LV-SKETCH', [X, 2000], [X + 1000, 2000])
      ] }]
    };
    await openWith(start);
    // Select A and B via Fence inside SCALE, finish SCALE (which clears selection).
    await command('SCALE');
    await command('F');
    await command(`${X + 500},-200`);
    await command(`${X + 500},1200`);
    await command('');
    expect(seen.last.selectedSketch).toEqual(['A', 'B']);
    await command('');
    await command(`${X},0`);
    await command('1');
    // Clear selection, then start MIRROR and type P.
    await esc();
    expect(seen.last.selectedSketch).toEqual([]);
    await command('MIRROR');
    await command('P');
    expect(seen.last.selectedSketch).toEqual(['A', 'B']);
    // Cancel MIRROR, then select only B and hide it with HIDEOBJECTS -> P drops B and keeps A when {A,B} was previous.
    await esc();
    // Lock E-TWO by selecting B alone, running LAYLCK, then clearing selection.
    await esc();
    await command('SCALE');
    await command('F');
    await command(`${X + 500},900`);
    await command(`${X + 500},1100`);
    await command('');
    expect(seen.last.selectedSketch).toEqual(['B']);
    await esc();
    // Hide B with HIDEOBJECTS (B is selected after Esc cancelled SCALE).
    await command('HIDEOBJECTS');
    await command('MIRROR');
    await command('P');
    // B is hidden so previous selection {B} has no pickable objects!
    expect(seen.last.selectedSketch).toEqual([]);
    expect(hist()).toContain('Previous selection has no pickable objects');
  });

  it('supports Undo (U) and rejects too-few points on Enter during Fence / WP', async () => {
    const start: Project = {
      ...villa,
      cadSketch: [{ file: F, items: [line('A', 'LV-SKETCH', [X, 0], [X + 2000, 0])] }]
    };
    await openWith(start);
    await command('SCALE');
    await command('F');
    await command(`${X + 500},-500`);
    await command(`${X + 500},500`);
    // Undo removes second point; Enter now has only 1 point (< 2 required).
    await command('U');
    await command('');
    expect(seen.last.selectedSketch).toEqual([]);
    expect(hist()).toContain('Need at least 2 points');
    // WP with only 2 points also rejected on Enter.
    await command('WP');
    await command(`${X},0`);
    await command(`${X + 1000},0`);
    await command('');
    expect(hist()).toContain('Need at least 3 points');
  });

  it('Esc cancels only the active fence/polygon and keeps idle and non-selection prompts intact', async () => {
    const start: Project = {
      ...villa,
      cadSketch: [{ file: F, items: [
        line('A', 'LV-SKETCH', [X, 0], [X + 1000, 0]),
        line('B', 'LV-SKETCH', [X, 1000], [X + 1000, 1000])
      ] }]
    };
    await openWith(start);
    await command('GROUP');
    await command('F');
    await command(`${X},0`);
    await esc();
    // Still inside GROUP tool after Esc cancelled the fence!
    expect(state.tool).toBe('group');
    await esc();
    expect(state.tool).toBe('none');
    // At idle prompt, L starts LINE (not Last), F starts FILLET (not Fence), P starts PAN (not Previous).
    await command('L');
    expect(state.tool).toBe('line');
    await esc();
    await command('F');
    expect(state.tool).toBe('fillet');
    await esc();
    await command('P');
    expect(state.tool).toBe('pan');
    await esc();
    // At DRAWORDER options prompt (after selecting with L + Enter), F applies Front rather than starting Fence.
    await command('DRAWORDER');
    await command('L');
    await command('');
    await command('F');
    expect(state.tool).toBe('none');
  });
});
