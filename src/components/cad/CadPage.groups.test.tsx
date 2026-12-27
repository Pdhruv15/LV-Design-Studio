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
import { groupItems, groupsOf, groupsOut } from '../../model/cadGroups';
import { withLayerStyle } from '../../model/cadLayerStyle';
import { shapesOut, sketchOf } from '../../model/cadSketch';
import { drawingWithDevices } from '../../engines/cad/cadEngine';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
class Stub { moveTo() {} lineTo() {} closePath() {} arc() {} observe() {} disconnect() {} }
Object.assign(globalThis, { Path2D: Stub, ResizeObserver: Stub });
HTMLCanvasElement.prototype.getContext = (() => null) as unknown as HTMLCanvasElement['getContext'];

const root0 = path.resolve(__dirname, '../../..');
const bytes = (rel: string) => new Uint8Array(readFileSync(path.join(root0, rel)));
const FILE = 'sample-villa-gf.dxf';
const X = 200000;
const line = (id: string, y: number, layer = 'LV-SKETCH'): SketchItem => ({
  id,
  kind: 'line',
  layer,
  pts: [[X, y], [X + 4000, y]]
});

const villa: Project = {
  ...sampleProject,
  id: 'p1',
  cadPlanLinks: undefined,
  cadLayerFile: undefined,
  cadLayerStyle: undefined,
  cadSketch: undefined,
  cadGroups: undefined,
  cadPlans: [{ building: 'V', level: 'GF', file: FILE, units: 4 }],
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
const clickAt = async (x: number, y: number, shiftKey = false) => {
  const [sx, sy] = screenOf(x, y);
  const c = document.querySelector('canvas.cad-over')!;
  await act(async () => {
    c.dispatchEvent(new MouseEvent('mousemove', { clientX: sx, clientY: sy, bubbles: true }));
    c.dispatchEvent(new MouseEvent('mouseup', { clientX: sx, clientY: sy, button: 0, shiftKey, bubbles: true }));
  });
};
const openWith = async (start: Project) => {
  project = start;
  act(() => root.render(<Host start={start} />));
  await until(() => state.view?.file === FILE);
  act(() => state.toggle('osnap'));
};

describe('Design CAD GROUP, UNGROUP and PICKSTYLE', () => {
  it('groups pre-selected objects immediately (one undo step), groups interactively with Enter, and ungroups', async () => {
    const start: Project = {
      ...villa,
      cadSketch: [{ file: FILE, items: [line('S1', 0), line('S2', 2000), line('S3', 4000), line('S4', 6000)] }]
    };
    await openWith(start);

    // Pre-select S1 and S2 via window, then run G: groups immediately in one undo step.
    await dragWindow([X - 500, -500], [X + 4500, 2500]);
    onChange.mockClear();
    await command('G');
    expect(onChange).toHaveBeenCalledTimes(1);
    expect(state.tool).toBe('none');
    expect(groupsOf(project, FILE)).toEqual([{ name: '*A1', members: ['S1', 'S2'] }]);

    // Interactive GROUP: prompts "GROUP  Select objects:", clicks S3 and S4, Enter commits in one undo step.
    onChange.mockClear();
    await command('GROUP');
    expect(state.tool).toBe('group');
    expect(state.history.some((l) => l.includes('GROUP  Select objects:'))).toBe(true);
    await clickAt(X + 2000, 4000);
    await clickAt(X + 2000, 6000);
    await command('');
    expect(onChange).toHaveBeenCalledTimes(1);
    expect(state.tool).toBe('none');
    expect(groupsOf(project, FILE)).toEqual([
      { name: '*A1', members: ['S1', 'S2'] },
      { name: '*A2', members: ['S3', 'S4'] }
    ]);

    // UNGROUP interactive: prompts "UNGROUP  Select a group:", clicking S1 dissolves *A1 in one undo step.
    onChange.mockClear();
    await command('UNGROUP');
    expect(state.tool).toBe('ungroup');
    expect(state.history.some((l) => l.includes('UNGROUP  Select a group:'))).toBe(true);
    await clickAt(X + 2000, 0);
    expect(onChange).toHaveBeenCalledTimes(1);
    expect(state.tool).toBe('none');
    expect(groupsOf(project, FILE)).toEqual([{ name: '*A2', members: ['S3', 'S4'] }]);
  });

  it('expands click and crossing selection to the whole group so MOVE, COPY, ROTATE, MIRROR, SCALE, ARRAY and clipboard act on all members', async () => {
    const base: Project = {
      ...villa,
      cadSketch: [{ file: FILE, items: [line('S1', 0), line('S2', 2000)] }]
    };
    const grouped = groupItems(base, FILE, ['S1', 'S2']).project;
    await openWith(grouped);

    // Clicking S1 selects the whole group (*A1); MOVE shifts both S1 and S2.
    await clickAt(X + 2000, 0);
    await command('M');
    await command('0,0');
    await command('0,1000');
    expect(sketchOf(project, FILE).map((it) => it.pts[0][1])).toEqual([1000, 3000]);
    expect(groupsOf(project, FILE)).toEqual([{ name: '*A1', members: ['S1', 'S2'] }]);

    // Crossing window touching only S1 expands to both S1 and S2; COPY creates a new group (*A2) of the copies.
    await dragWindow([X + 2500, 1500], [X + 1500, 500]);
    await command('CO');
    await command('0,0');
    await command('0,5000');
    await command('');
    expect(sketchOf(project, FILE)).toHaveLength(4);
    expect(groupsOf(project, FILE)).toEqual([
      { name: '*A1', members: ['S1', 'S2'] },
      { name: '*A2', members: ['S3', 'S4'] }
    ]);

    // Click S1 (whole group *A1) and SCALE x2 about (X, 1000): both S1 and S2 scale.
    await clickAt(X + 2000, 1000);
    await command('SC');
    await command(`${X},1000`);
    await command('2');
    const scaledItems = sketchOf(project, FILE).slice(0, 2);
    expect(scaledItems[0].pts[1][0]).toBeCloseTo(X + 8000, 3);
    expect(scaledItems[1].pts[0][1]).toBeCloseTo(5000, 3);

    // Click S3 (whole group *A2) and COPYCLIP + PASTECLIP: pasted copies become a new group (*A3).
    await clickAt(X + 2000, 6000);
    await command('COPYCLIP');
    await command('PASTECLIP');
    await command(`${X},12000`);
    expect(sketchOf(project, FILE)).toHaveLength(6);
    expect(groupsOf(project, FILE)).toEqual([
      { name: '*A1', members: ['S1', 'S2'] },
      { name: '*A2', members: ['S3', 'S4'] },
      { name: '*A3', members: ['S5', 'S6'] }
    ]);

    // Click S5 (*A3) and MIRROR keeping originals: mirrored copies become a new group (*A4).
    await clickAt(X + 2000, 12000);
    await command('MI');
    await command(`${X},10000`);
    await command(`${X + 1000},10000`);
    await command('N');
    expect(sketchOf(project, FILE)).toHaveLength(8);
    expect(groupsOf(project, FILE).map((g) => g.name)).toEqual(['*A1', '*A2', '*A3', '*A4']);

    // Click S1 (*A1) and ARRAY (default 2x3 = 5 extra instances): each instance becomes its own group.
    await clickAt(X + 2000, 1000);
    await command('AR');
    await command('R');
    expect(groupsOf(project, FILE)).toHaveLength(9);
  });

  it('supports PICKSTYLE 0 to erase one member (keeping remaining >= 2 grouped), OOPS restores group membership, and locked members are not pulled in', async () => {
    const base: Project = {
      ...villa,
      cadSketch: [{ file: FILE, items: [line('S1', 0), line('S2', 2000), line('S3', 4000, 'LOCKED-L')] }]
    };
    let start = groupItems(base, FILE, ['S1', 'S2', 'S3']).project;
    start = withLayerStyle(start, FILE, 'LOCKED-L', { lock: true });
    await openWith(start);

    // With PICKSTYLE=1 (default), clicking S1 expands only within pickable (S1 and S2; S3 on locked layer stays untouched).
    await clickAt(X + 2000, 0);
    await command('M');
    await command('0,0');
    await command('0,500');
    expect(sketchOf(project, FILE).map((it) => it.pts[0][1])).toEqual([500, 2500, 4000]);

    // Unlock LOCKED-L by switching project without lock: test PICKSTYLE 0 single-member erase + OOPS restore.
    const unlocked = groupItems({
      ...villa,
      cadSketch: [{ file: FILE, items: [line('S1', 0), line('S2', 2000), line('S3', 4000)] }]
    }, FILE, ['S1', 'S2', 'S3']).project;
    await act(async () => { root.unmount(); });
    root = createRoot(host);
    await openWith(unlocked);

    onChange.mockClear();
    await command('PICKSTYLE 0');
    expect(onChange).not.toHaveBeenCalled(); // session-only switch, no undo step
    await clickAt(X + 2000, 4000);
    await command('ERASE');
    expect(sketchOf(project, FILE).map((it) => it.id)).toEqual(['S1', 'S2']);
    expect(groupsOf(project, FILE)).toEqual([{ name: '*A1', members: ['S1', 'S2'] }]);

    // OOPS brings S3 back AND restores its membership in *A1.
    await command('OOPS');
    expect(sketchOf(project, FILE).map((it) => it.id)).toEqual(['S1', 'S2', 'S3']);
    expect(groupsOf(project, FILE)).toEqual([{ name: '*A1', members: ['S1', 'S2', 'S3'] }]);

    // Exporting with groupsOut works cleanly with the existing pre-built WASM.
    const dxf = await drawingWithDevices(
      state.view!,
      [],
      [...shapesOut(sketchOf(project, FILE), 0.001), ...groupsOut(groupsOf(project, FILE))],
      'dxf'
    );
    expect(dxf.byteLength).toBeGreaterThan(0);
  });
});
