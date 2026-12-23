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
import { sketchOf } from '../../model/cadSketch';
import { DRAFT_DEFAULTS } from '../../model/cadDraft';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
class Stub { moveTo() {} lineTo() {} closePath() {} observe() {} disconnect() {} }
Object.assign(globalThis, { Path2D: Stub, ResizeObserver: Stub });
HTMLCanvasElement.prototype.getContext = (() => null) as unknown as HTMLCanvasElement['getContext'];

const root0 = path.resolve(__dirname, '../../..');
const bytes = (rel: string) => new Uint8Array(readFileSync(path.join(root0, rel)));
const FILE = 'sample-villa-gf.dxf';
const baseVilla: Project = {
  ...sampleProject, id: 'p-pedit', cadPlanLinks: undefined,
  building: { buildings: [{ id: 'V', name: 'Villa', levels: [{ id: 'GF', name: 'Ground', kind: 'ground', heightM: 4 }] }], rooms: [] }
};

let root: Root, host: HTMLDivElement, state: CadState, project: Project;
const onChange = vi.fn((p: Project, _msg: string) => { project = p; });

beforeEach(() => {
  host = document.createElement('div'); document.body.appendChild(host); root = createRoot(host); localStorage.clear(); project = baseVilla; onChange.mockClear();
  (window as { lvds?: unknown }).lvds = { cadFile: {
    engine: async () => bytes('electron/cad/lvds_cad_reader_bg.wasm'),
    sampleBytes: vi.fn(async (name: string) => ({ file: name, bytes: bytes(`electron/samples/${name}`) }))
  } };
});
afterEach(() => { act(() => root.unmount()); document.body.innerHTML = ''; delete (window as { lvds?: unknown }).lvds; });

function Host({ start }: { start: Project }) {
  const cad = useCad(useCadDocs('p-pedit'));
  const [p, setP] = useState(start);
  const sheetUi = useSheetUi();
  state = cad;
  return <CadPage cad={cad} project={p} onChange={(next, msg) => { setP(next); onChange(next, msg); }} onStatus={() => {}} sheetUi={sheetUi} draft={DRAFT_DEFAULTS} />;
}

const until = async (ok: () => boolean) => { for (let i = 0; i < 200 && !ok(); i += 1) await act(async () => { await new Promise((r) => setTimeout(r, 50)); }); expect(ok()).toBe(true); };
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
const clickAt = async (x: number, y: number) => {
  const [sx, sy] = screenOf(x, y);
  const c = document.querySelector('canvas.cad-over')!;
  await act(async () => {
    c.dispatchEvent(new MouseEvent('mousemove', { clientX: sx, clientY: sy, bubbles: true }));
    c.dispatchEvent(new MouseEvent('mouseup', { clientX: sx, clientY: sy, button: 0, bubbles: true }));
  });
};

describe('Design CAD: PEDIT, LENGTHEN and REVERSE (S19)', () => {
  const X = 200000;

  it('PE converts a line to a polyline, joins a touching line, closes and reverses it', async () => {
    const items: SketchItem[] = [
      { id: 'S1', kind: 'line', layer: 'LV-SKETCH', pts: [[X, 0], [X + 4000, 0]] },
      { id: 'S2', kind: 'line', layer: 'LV-SKETCH', pts: [[X + 4000, 0], [X + 4000, 3000]] }
    ];
    const start: Project = { ...baseVilla, cadSketch: [{ file: FILE, items }] };
    project = start;
    await act(async () => { root.render(<Host start={start} />); });
    await until(() => state.view?.file === FILE);

    await command('PE');
    await clickAt(X + 2000, 0);
    await command('Y'); // convert line to polyline
    expect(sketchOf(project, FILE).find((x) => x.id === 'S1')?.kind).toBe('pline');

    await command('J'); // join S2
    expect(sketchOf(project, FILE)).toHaveLength(1);
    expect(sketchOf(project, FILE)[0].pts).toHaveLength(3);

    await command('C'); // close
    expect(sketchOf(project, FILE)[0].closed).toBe(true);

    await command('R'); // reverse
    expect(sketchOf(project, FILE)[0].pts[0]).toEqual([X + 4000, 3000]);

    await command('D'); // done
    expect(state.tool).toBe('none');
  });

  it('LEN changes a line to an exact total length in metres', async () => {
    const items: SketchItem[] = [{ id: 'S1', kind: 'line', layer: 'LV-SKETCH', pts: [[X, 0], [X + 4000, 0]] }];
    const start: Project = { ...baseVilla, cadSketch: [{ file: FILE, items }] };
    project = start;
    await act(async () => { root.render(<Host start={start} />); });
    await until(() => state.view?.file === FILE);

    await command('LEN');
    await command('T');
    await command('6'); // 6 metres = 6000 mm
    await clickAt(X + 3500, 0);
    expect(sketchOf(project, FILE)[0].pts[1][0]).toBeCloseTo(X + 6000);
  });
});
