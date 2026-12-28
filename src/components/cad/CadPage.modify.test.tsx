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
import '../../engines/cad/cadOps';
import { sampleProject } from '../../data/sampleProject';
import type { Project, SketchItem } from '../../types';
import type { CadBlockDef } from '../../model/cadBlocks';
import { DRAFT_DEFAULTS, type DraftSettings } from '../../model/cadDraft';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
type Seen = { preview?: SketchItem[]; shadowDevices?: { x: number; y: number }[]; movingPoints?: [number, number][]; selectedSketch?: string | string[] | null };
const seen = vi.hoisted(() => ({ last: {} as Seen }));
vi.mock('./CadCanvas', async (importOriginal) => {
  const real = await importOriginal<typeof import('./CadCanvas')>();
  const Canvas = real.default;
  return { ...real, default: (p: Parameters<typeof Canvas>[0]) => { seen.last = { preview: p.preview, shadowDevices: p.shadowDevices, movingPoints: p.movingPoints, selectedSketch: p.selectedSketch }; return Canvas(p); } };
});
class Stub { moveTo() {} lineTo() {} closePath() {} observe() {} disconnect() {} }
Object.assign(globalThis, { Path2D: Stub, ResizeObserver: Stub });
HTMLCanvasElement.prototype.getContext = (() => null) as unknown as HTMLCanvasElement['getContext'];

const root0 = path.resolve(__dirname, '../../..');
const bytes = (rel: string) => new Uint8Array(readFileSync(path.join(root0, rel)));
const F = 'sample-villa-gf.dxf';
const villa: Project = {
  ...sampleProject, id: 'p1', cadPlanLinks: undefined, lvPoints: [], elvDevices: [],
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
const screenOf = (x: number, y: number) => {
  const { extents: [x0, y0, x1, y1] } = state.view!.info;
  const scale = Math.min(800 / (x1 - x0), 500 / (y1 - y0)) * 0.92;
  return [(x - (x0 + x1) / 2) * scale + 400, 250 - (y - (y0 + y1) / 2) * scale];
};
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
const clickAt = async (x: number, y: number) => {
  const [sx, sy] = screenOf(x, y);
  const c = document.querySelector('canvas.cad-over')!;
  await act(async () => {
    c.dispatchEvent(new MouseEvent('mousemove', { clientX: sx, clientY: sy, bubbles: true }));
    c.dispatchEvent(new MouseEvent('mouseup', { clientX: sx, clientY: sy, button: 0, bubbles: true }));
  });
};
const hover = (x: number, y: number) => {
  const [sx, sy] = screenOf(x, y);
  return act(async () => { document.querySelector('canvas.cad-over')!.dispatchEvent(new MouseEvent('mousemove', { clientX: sx, clientY: sy, bubbles: true })); });
};

const X = 200000;
const line = (id: string, layer: string, a: [number, number], b: [number, number]): SketchItem => ({ id, kind: 'line', layer, pts: [a, b] });
const hist = () => document.querySelector('.cad-hist')?.textContent ?? '';
const said = () => onChange.mock.calls[onChange.mock.calls.length - 1]?.[1] ?? '';
const items = () => project.cadSketch![0].items;
const item = (id: string) => items().find((x) => x.id === id)!;
const r0 = (q: [number, number][]) => q.map((p) => p.map(Math.round));
const openWith = async (p: Project) => { project = p; act(() => root.render(<Host start={p} />)); await until(() => !!state.view); await flush(); act(() => state.toggle('osnap')); };

describe('STRETCH respects pickable objects and OFFSET uses curLayer', () => {
  it('STRETCH ignores locked, frozen and hidden layers (including whole-moved objects) in preview and apply', async () => {
    const start: Project = {
      ...villa,
      cadSketch: [{ file: F, items: [
        line('OPEN', 'LV-SKETCH', [X, 0], [X + 4000, 0]),
        line('LOCKED', 'E-LOCK', [X, 100], [X + 4000, 100]),
        { id: 'LOCKC', kind: 'circle', layer: 'E-LOCK', pts: [[X + 4000, 150]], r: 200 },
        line('FROZEN', 'E-FRZ', [X, 200], [X + 4000, 200]),
        line('OFF', 'E-OFF', [X, 300], [X + 4000, 300])
      ] }],
      cadLayerStyle: { [F]: { 'E-LOCK': { lock: true }, 'E-FRZ': { freeze: true }, 'E-OFF': { hidden: true } } }
    };
    await openWith(start);
    await command('STRETCH');
    await dragWindow([X + 4500, 500], [X + 3500, -200]);
    await until(() => hist().includes('STRETCH  Specify base point:'));
    expect(seen.last.selectedSketch).toEqual(['OPEN']);
    expect(seen.last.movingPoints).toEqual([[X + 4000, 0]]);
    await command(`${X + 4000},0`);
    await until(() => hist().includes('STRETCH  Specify second point:'));
    await hover(X + 5000, 0);
    await until(() => seen.last.preview?.length === 1);
    expect(seen.last.preview!.map((it) => it.id)).toEqual(['OPEN']);
    await command('@1000,0');
    await until(() => said().includes('STRETCH  1 drawn object'));
    expect(r0(item('OPEN').pts)).toEqual([[X, 0], [X + 5000, 0]]);
    expect(r0(item('LOCKED').pts)).toEqual([[X, 100], [X + 4000, 100]]);
    expect(r0(item('LOCKC').pts)).toEqual([[X + 4000, 150]]);
    expect(r0(item('FROZEN').pts)).toEqual([[X, 200], [X + 4000, 200]]);
    expect(r0(item('OFF').pts)).toEqual([[X, 300], [X + 4000, 300]]);
  });

  it('STRETCH ignores objects faded by REFEDIT and devices while REFEDIT is active', async () => {
    const B1: CadBlockDef = { name: 'B1', items: [{ id: 'b1', kind: 'line', layer: '0', pts: [[0, 0], [4000, 0]] }] };
    const start: Project = {
      ...villa,
      cadBlockDefs: [{ file: F, defs: [B1] }],
      cadSketch: [{ file: F, items: [
        { id: 'I1', kind: 'insert', layer: '0', pts: [[X, 0]], block: 'B1' },
        line('OUT', 'LV-SKETCH', [X, 200], [X + 4000, 200])
      ] }],
      lvPoints: [{ id: 'P1', type: 'ltg', feederId: 'DB-GF1-Y1', buildingId: 'V', levelId: 'GF', x: (X + 4000) / 1000, y: 0.1 }]
    };
    await openWith(start);
    await clickAt(X + 1000, 0);
    await command('REFEDIT');
    await until(() => !!project.cadRefEdit);
    const workId = items().find((it) => it.id !== 'OUT')!.id;
    await command('STRETCH');
    await dragWindow([X + 4500, 500], [X + 3500, -200]);
    await until(() => hist().includes('STRETCH  Specify base point:'));
    expect(seen.last.selectedSketch).toEqual([workId]);
    expect(seen.last.movingPoints).toEqual([[X + 4000, 0]]);
    await command(`${X + 4000},0`);
    await until(() => hist().includes('STRETCH  Specify second point:'));
    await hover(X + 5000, 0);
    await until(() => seen.last.preview?.length === 1);
    expect(seen.last.preview!.map((it) => it.id)).toEqual([workId]);
    expect(seen.last.shadowDevices).toBeUndefined();
    await command('@1000,0');
    await until(() => said().includes('STRETCH  1 drawn object'));
    expect(r0(item(workId).pts)).toEqual([[X, 0], [X + 5000, 0]]);
    expect(r0(item('OUT').pts)).toEqual([[X, 200], [X + 4000, 200]]);
    expect(project.lvPoints![0].x).toBeCloseTo((X + 4000) / 1000, 6);
  });

  it('STRETCH skips hidden devices (HIDEOBJECTS) in preview and apply, while still moving shown ones', async () => {
    const start: Project = {
      ...villa,
      cadSketch: [{ file: F, items: [] }],
      lvPoints: [
        { id: 'P1', type: 'ltg', feederId: 'DB-GF1-Y1', buildingId: 'V', levelId: 'GF', x: 5, y: 5 },
        { id: 'P2', type: 'ltg', feederId: 'DB-GF1-Y1', buildingId: 'V', levelId: 'GF', x: 6, y: 5 }
      ]
    };
    await openWith(start);
    await clickAt(5000, 5000);
    await command('HIDEOBJECTS');
    await until(() => state.history.some((l) => l.startsWith('HIDEOBJECTS  1 object hidden')));
    await command('STRETCH');
    await dragWindow([6500, 5500], [4500, 4500]);
    await until(() => hist().includes('STRETCH  Specify base point:'));
    await command('6000,5000');
    await until(() => hist().includes('STRETCH  Specify second point:'));
    await hover(7000, 5000);
    await until(() => (seen.last.shadowDevices?.length ?? 0) > 0);
    expect(seen.last.shadowDevices).toHaveLength(1);
    await command('@1000,0');
    await until(() => said().includes('STRETCH  0 drawn objects and 1 device'));
    expect(project.lvPoints!.find((d) => d.id === 'P1')!.x).toBeCloseTo(5, 6);
    expect(project.lvPoints!.find((d) => d.id === 'P2')!.x).toBeCloseTo(7, 6);
  });

  it('OFFSET with Layer = Current names and uses the current layer (curLayer), not DRAW_LAYER', async () => {
    const start: Project = {
      ...villa,
      cadLayerFile: { [F]: { current: 'E-LIGHT', layers: ['E-LIGHT', 'E-POWER'] } },
      cadSketch: [{ file: F, items: [
        line('S1', 'E-POWER', [X, 0], [X + 4000, 0]),
        { id: 'T1', kind: 'pline', layer: 'E-TRAY', pts: [[X, 3000], [X + 4000, 3000]], tray: { widthMm: 300, route: 'TR-1' } }
      ] }]
    };
    await openWith(start);
    await command('OFFSET');
    await until(() => hist().includes('OFFSET  Specify offset distance or [Through/Erase/Layer]'));
    await command('L');
    await until(() => state.history.some((l) => l.startsWith('OFFSET  Copies on the ')));
    expect(state.history.find((l) => l.startsWith('OFFSET  Copies on the '))).toBe('OFFSET  Copies on the current layer (E-LIGHT)');
    await command('0.5');
    await until(() => hist().includes('OFFSET  Select object to offset'));
    await clickAt(X + 2000, 0);
    await until(() => hist().includes('OFFSET  Specify point on side to offset:'));
    await clickAt(X + 2000, 1000);
    await until(() => items().length === 3);
    expect(items()[2].layer).toBe('E-LIGHT');
    // Trays stay on their own layer even when Layer = Current.
    await clickAt(X + 2000, 3000);
    await until(() => hist().includes('OFFSET  Specify point on side to offset:'));
    await clickAt(X + 2000, 4000);
    await until(() => items().length === 4);
    expect(items()[3].layer).toBe('E-TRAY');
  });
});

describe('ROTATE and SCALE [Copy/Reference] and BREAK on circles and arcs', () => {
  const near = (a: [number, number][], b: [number, number][], tol = 5) =>
    a.length === b.length && a.every((p, i) => Math.hypot(p[0] - b[i][0], p[1] - b[i][1]) < tol);

  it('ROTATE Copy keeps original and rotates copy in one undo step; Reference aligns by two points with preview', async () => {
    const start: Project = {
      ...villa,
      cadSketch: [{ file: F, items: [
        line('L1', 'LV-SKETCH', [X, 0], [X + 3000, 4000]) // length 5000, angle ~53.13°
      ] }]
    };
    await openWith(start);
    // ROTATE with Copy and typed angle 90°.
    await clickAt(X + 1500, 2000);
    await command('RO');
    await command(`${X},0`);
    await until(() => hist().includes('ROTATE  Specify rotation angle (degrees) or [Copy/Reference]:'));
    const callsBefore = onChange.mock.calls.length;
    await command('C');
    await until(() => hist().includes('Copy — specify rotation angle (degrees) or [Reference]:'));
    await hover(X, 5000); // 90° preview
    await until(() => seen.last.preview?.length === 1);
    expect(near(seen.last.preview![0].pts, [[X, 0], [X - 4000, 3000]], 100)).toBe(true);
    await command('90');
    await until(() => items().length === 2);
    expect(onChange.mock.calls.length - callsBefore).toBe(1); // one undo step
    expect(r0(item('L1').pts)).toEqual([[X, 0], [X + 3000, 4000]]); // original kept
    const copy = items().find((x) => x.id !== 'L1')!;
    expect(r0(copy.pts)).toEqual([[X, 0], [X - 4000, 3000]]);

    // ROTATE Reference (two points) to align L1 onto +X (0°), in one undo step, with live preview.
    await clickAt(X + 1500, 2000);
    await command('RO');
    await command(`${X},0`);
    await until(() => hist().includes('[Copy/Reference]'));
    const callsRef = onChange.mock.calls.length;
    await command('R');
    await until(() => hist().includes('ROTATE  Specify reference angle <0>:'));
    await command(`${X},0`);
    await until(() => hist().includes('ROTATE  Specify second point:'));
    await hover(X + 3000, 4000);
    await until(() => seen.last.preview?.length === 1 && near(seen.last.preview[0].pts, [[X, 0], [X + 3000, 4000]], 100));
    await command(`${X + 3000},4000`);
    await until(() => hist().includes('ROTATE  Specify new angle (degrees) or [Points]:'));
    await hover(X + 5000, 0); // new angle 0° => L1 aligns horizontally to (X+5000, 0)
    await until(() => seen.last.preview?.length === 1 && near(seen.last.preview[0].pts, [[X, 0], [X + 5000, 0]], 100));
    await command('0');
    await until(() => r0(item('L1').pts)[1][1] === 0);
    expect(onChange.mock.calls.length - callsRef).toBe(1);
    expect(r0(item('L1').pts)).toEqual([[X, 0], [X + 5000, 0]]);
  });

  it('ROTATE Copy + Reference on multiple objects (drawn + device) keeps originals in one undo step', async () => {
    const start: Project = {
      ...villa,
      cadSketch: [{ file: F, items: [line('L1', 'LV-SKETCH', [X, 0], [X + 4000, 0])] }],
      lvPoints: [{ id: 'P1', type: 'ltg', feederId: 'DB-GF1-Y1', buildingId: 'V', levelId: 'GF', x: (X + 2000) / 1000, y: 0 }]
    };
    await openWith(start);
    await dragWindow([X - 500, -500], [X + 4500, 500]);
    await command('ROTATE');
    await command(`${X},0`);
    const callsBefore = onChange.mock.calls.length;
    await command('C');
    await command('R');
    await command('30');
    await command('120'); // delta = +90°
    await until(() => items().length === 2);
    expect(onChange.mock.calls.length - callsBefore).toBe(1);
    expect(r0(item('L1').pts)).toEqual([[X, 0], [X + 4000, 0]]);
    expect(r0(items().find((x) => x.id !== 'L1')!.pts)).toEqual([[X, 0], [X, 4000]]);
    expect(project.lvPoints).toHaveLength(2);
    const copiedLight = project.lvPoints!.find((d) => d.id !== 'P1')!;
    expect([Math.round(copiedLight.x * 1000), Math.round(copiedLight.y * 1000)]).toEqual([X, 2000]);
  });

  it('SCALE Copy and Reference (typed and two points) keep preview working and commit in one undo step', async () => {
    const start: Project = {
      ...villa,
      cadSketch: [{ file: F, items: [line('L1', 'LV-SKETCH', [X, 0], [X + 4000, 0])] }]
    };
    await openWith(start);
    // SCALE Copy + Reference by two points: ref length 4000 -> new length 6000 (× 1.5), original kept.
    await dragWindow([X - 500, -500], [X + 4500, 500]);
    await command('SCALE');
    await command(`${X},0`);
    await until(() => hist().includes('SCALE  Specify scale factor or [Copy/Reference] <2>:'));
    const callsBefore = onChange.mock.calls.length;
    await command('C');
    await until(() => hist().includes('Copy — specify scale factor or [Reference] <2>:'));
    await command('R');
    await until(() => hist().includes('SCALE  Specify reference length <1>:'));
    await command(`${X},0`);
    await until(() => hist().includes('SCALE  Specify second point:'));
    await command(`${X + 4000},0`);
    await until(() => hist().includes('SCALE  Specify new length or [Points]:'));
    await hover(X + 6000, 0);
    await until(() => seen.last.preview?.length === 1 && near(seen.last.preview[0].pts, [[X, 0], [X + 6000, 0]], 100));
    await command('6000');
    await until(() => items().length === 2);
    expect(onChange.mock.calls.length - callsBefore).toBe(1);
    expect(r0(item('L1').pts)).toEqual([[X, 0], [X + 4000, 0]]); // original kept
    expect(r0(items().find((x) => x.id !== 'L1')!.pts)).toEqual([[X, 0], [X + 6000, 0]]);

    // SCALE Reference with typed lengths (no Copy): 4 -> 2 (× 0.5) in one undo step.
    await clickAt(X + 2000, 0);
    await command('SC');
    await command(`${X},0`);
    const callsRef = onChange.mock.calls.length;
    await command('R');
    await command('4');
    await command('2');
    await until(() => r0(item('L1').pts)[1][0] === X + 2000);
    expect(onChange.mock.calls.length - callsRef).toBe(1);
  });

  it('BREAK turns a drawn circle into an arc (CCW first->second removed) and breaks or splits a drawn arc in one undo step', async () => {
    const start: Project = {
      ...villa,
      cadSketch: [{ file: F, items: [
        { id: 'C1', kind: 'circle', layer: 'LV-SKETCH', pts: [[X + 4000, 0]], r: 2000 }
      ] }]
    };
    await openWith(start);
    // Break circle from 0° to 90° CCW => arc from 90° to 0° (keeps ID C1, one undo step).
    await command('BREAK');
    const callsCircle = onChange.mock.calls.length;
    await clickAt(X + 6000, 0); // 0° on circle
    await until(() => hist().includes('BREAK  Specify second break point <split here>:'));
    await command(`${X + 4000},2000`); // 90°
    await until(() => item('C1').kind === 'arc');
    expect(onChange.mock.calls.length - callsCircle).toBe(1);
    expect(item('C1').a0).toBeCloseTo(Math.PI / 2, 2);
    expect(item('C1').a1).toBeCloseTo(0, 2);

    // Split the resulting arc at 180° (Enter for <split here>) => two arcs in one undo step.
    const callsArc = onChange.mock.calls.length;
    await clickAt(X + 2000, 0); // 180° on the arc
    await until(() => hist().includes('BREAK  Specify second break point <split here>:'));
    await command('');
    await until(() => items().length === 2);
    expect(onChange.mock.calls.length - callsArc).toBe(1);
    expect(items().every((it) => it.kind === 'arc')).toBe(true);
    expect(item('C1').a0).toBeCloseTo(Math.PI / 2, 2);
    expect(item('C1').a1).toBeCloseTo(Math.PI, 2);
    const second = items().find((it) => it.id !== 'C1')!;
    expect(second.a0).toBeCloseTo(Math.PI, 2);
    expect(second.a1).toBeCloseTo(0, 2);
  });
});
