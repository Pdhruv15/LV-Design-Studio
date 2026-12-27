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
import * as cadEngine from '../../engines/cad/cadEngine';
import { sampleProject } from '../../data/sampleProject';
import { DRAFT_DEFAULTS } from '../../model/cadDraft';
import { applyLayerPatch } from '../../model/cadLayerState';
import { withLayerStyle } from '../../model/cadLayerStyle';
import type { Project, SketchItem } from '../../types';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
class Stub { moveTo() {} lineTo() {} closePath() {} arc() {} observe() {} disconnect() {} }
Object.assign(globalThis, { Path2D: Stub, ResizeObserver: Stub });
HTMLCanvasElement.prototype.getContext = (() => null) as unknown as HTMLCanvasElement['getContext'];

const root0 = path.resolve(__dirname, '../../..');
const bytes = (rel: string) => new Uint8Array(readFileSync(path.join(root0, rel)));
const FILE = 'sample-villa-gf.dxf';

const baseProject: Project = {
  ...sampleProject,
  id: 'p1',
  cadPlanLinks: undefined,
  cadLayerFile: undefined,
  cadLayerStyle: undefined,
  cadSketch: undefined,
  cadBlockDefs: undefined,
  cadGroups: undefined,
  cadPlans: [{ building: 'V', level: 'GF', file: FILE, units: 4 }],
  building: { buildings: [{ id: 'V', name: 'Villa', levels: [{ id: 'GF', name: 'Ground', kind: 'ground', heightM: 4 }] }], rooms: [] }
};

let root: Root, host: HTMLDivElement, state: CadState;
let saveBinary: ReturnType<typeof vi.fn>;
let drawSpy: ReturnType<typeof vi.spyOn>;

beforeEach(() => {
  host = document.createElement('div');
  document.body.appendChild(host);
  root = createRoot(host);
  localStorage.clear();
  saveBinary = vi.fn(async () => '/plans/out.dxf');
  drawSpy = vi.spyOn(cadEngine, 'drawingWithDevices');
  (window as { lvds?: unknown }).lvds = {
    cadFile: {
      engine: async () => bytes('electron/cad/lvds_cad_reader_bg.wasm'),
      sampleBytes: vi.fn(async (name: string) => ({ file: name, bytes: bytes(`electron/samples/${name}`) }))
    },
    files: { saveBinary }
  };
});

afterEach(() => {
  drawSpy.mockRestore();
  act(() => root.unmount());
  document.body.innerHTML = '';
  delete (window as { lvds?: unknown }).lvds;
});

function Host({ start, saveFormat = 'dxf' }: { start: Project; saveFormat?: 'dxf' | 'dwg' }) {
  const cad = useCad(useCadDocs('p1'));
  const [p, setP] = useState(start);
  const sheetUi = useSheetUi();
  state = cad;
  return <CadPage cad={cad} project={p} onChange={(next) => setP(next)} onStatus={() => {}} sheetUi={sheetUi} draft={{ ...DRAFT_DEFAULTS, saveFormat }} />;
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

const saveFromDialog = async (cmd: string) => {
  const before = saveBinary.mock.calls.length;
  await command(cmd);
  const dlg = document.querySelector('[role="dialog"]') as HTMLElement;
  expect(dlg).not.toBeNull();
  const btn = [...dlg.querySelectorAll('button')].find((b) => b.textContent?.trim() === 'Save') as HTMLButtonElement;
  await act(async () => { btn.click(); });
  await until(() => saveBinary.mock.calls.length > before);
  return (saveBinary.mock.calls[saveBinary.mock.calls.length - 1] as unknown as [{ defaultName: string; bytes: Uint8Array }])[0];
};

describe('Save As and WBLOCK send layer settings and stay compatible with older WASM', () => {
  it('Save As sends settings for added and modified drawing layers, and WBLOCK sends only selected objects\' layers', async () => {
    const items: SketchItem[] = [
      { id: 'S1', kind: 'line', layer: 'LV-SKETCH', pts: [[0, 0], [1000, 0]] },
      { id: 'S2', kind: 'line', layer: 'E-OTHER', pts: [[0, 500], [1000, 500]] }
    ];
    let start: Project = { ...baseProject, cadSketch: [{ file: FILE, items }] };
    start = withLayerStyle(start, FILE, 'LV-SKETCH', { color: '#ff3b30', lt: 'dashed', lw: 0.35, hidden: true, freeze: true, lock: true, noPrint: true });
    start = withLayerStyle(start, FILE, 'E-OTHER', { color: 'idx:4' });
    start = applyLayerPatch(start, FILE, [{ name: 'A-WALL', group: 'arch', drawingOn: true }], { on: false, color: 'idx:8', lock: true });

    act(() => root.render(<Host start={start} saveFormat="dxf" />));
    await until(() => !!state.view);

    // Save As: sends LV-SKETCH, E-OTHER, and modified A-WALL (with only its explicitly changed properties).
    const saved = await saveFromDialog('SAVEAS');
    const saveShapes = (drawSpy.mock.calls[drawSpy.mock.calls.length - 1]?.[2] ?? []) as { kind: string; layer: string; name?: string }[];
    const saveLayers = saveShapes.filter((s) => s.kind === 'layer');
    expect(saveLayers).toEqual([
      { layer: '0', kind: 'layer', pts: [], name: 'A-WALL', color: 'idx:8', on: false, lock: true },
      { layer: '0', kind: 'layer', pts: [], name: 'LV-SKETCH', color: '#ff3b30', lt: 'DASHED', ltdash: [600, -300], lw: 35, on: false, freeze: true, lock: true, plot: false },
      { layer: '0', kind: 'layer', pts: [], name: 'E-OTHER', color: 'idx:4' }
    ]);

    // Pre-built (older) WASM ignores the new "layer" shape without creating a stray layer.
    const backSave = await cadEngine.openDrawing('saved.dxf', saved.bytes);
    try {
      expect(backSave.info.layers.some((l) => l.name === '')).toBe(false);
    } finally {
      backSave.close();
    }

    // WBLOCK on S1 only: sends LV-SKETCH only (not E-OTHER and not A-WALL).
    act(() => state.setSelected('sk:S1'));
    const before = saveBinary.mock.calls.length;
    await command('WBLOCK');
    await until(() => saveBinary.mock.calls.length > before);
    const wblockShapes = (drawSpy.mock.calls[drawSpy.mock.calls.length - 1]?.[2] ?? []) as { kind: string; layer: string; name?: string }[];
    const wblockLayers = wblockShapes.filter((s) => s.kind === 'layer');
    expect(wblockLayers).toEqual([
      { layer: '0', kind: 'layer', pts: [], name: 'LV-SKETCH', color: '#ff3b30', lt: 'DASHED', ltdash: [600, -300], lw: 35, on: false, freeze: true, lock: true, plot: false }
    ]);

    const wOut = (saveBinary.mock.calls[saveBinary.mock.calls.length - 1] as unknown as [{ bytes: Uint8Array }])[0];
    const backWblock = await cadEngine.openDrawing('wblock.dxf', wOut.bytes);
    try {
      expect(backWblock.info.layers.some((l) => l.name === '')).toBe(false);
      expect(backWblock.info.layers.some((l) => l.name === 'A-WALL')).toBe(false);
      expect(backWblock.info.layers.some((l) => l.name === 'E-OTHER')).toBe(false);
    } finally {
      backWblock.close();
    }
  });
});
