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
import type { Project } from '../../types';
import { DRAFT_DEFAULTS } from '../../model/cadDraft';
import { attDispOf, drawingBaseOf, withCurrentLayer, withNewProps } from '../../model/cadLayerState';
import { sketchOf } from '../../model/cadSketch';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
class Stub { moveTo() {} lineTo() {} closePath() {} arc() {} observe() {} disconnect() {} }
Object.assign(globalThis, { Path2D: Stub, ResizeObserver: Stub });
HTMLCanvasElement.prototype.getContext = (() => null) as unknown as HTMLCanvasElement['getContext'];

const root0 = path.resolve(__dirname, '../../..');
const bytes = (rel: string) => new Uint8Array(readFileSync(path.join(root0, rel)));
const FILE = 'sample-villa-gf.dxf';
const villa: Project = {
  ...sampleProject,
  id: 'p1',
  cadPlanLinks: undefined,
  cadLayerFile: undefined,
  cadLayerStyle: undefined,
  cadSketch: undefined,
  cadPlans: [{ building: 'V', level: 'GF', file: FILE, units: 4, base: { x: 111, y: 222 } }],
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
const hist = (n = 1) => state.history[state.history.length - n];
const openSample = async (start = villa) => {
  act(() => root.render(<Host start={start} />));
  await until(() => state.view?.file === FILE);
};

describe('Design CAD DO/DONUT, BA/BASE and ATTDISP/AD commands', () => {
  it('DO/DONUT uses 0 / 200 mm defaults, current layer & props, repeats centres (one undo step each), and remembers last diameters', async () => {
    const start = withNewProps(withCurrentLayer(villa, FILE, 'E-EARTH'), FILE, { color: 'idx:1', lw: 0.35 });
    await openSample(start);

    await command('DO');
    expect(hist(1)).toContain('DONUT  Specify inside diameter of donut <0>:');
    await command(''); // accept 0 (solid dot)
    expect(hist(1)).toBe('DONUT  Specify outside diameter of donut <200>:');
    await command(''); // accept 200
    expect(hist(1)).toBe('DONUT  Specify centre of donut:');

    // Place two solid dots: each is one undo step (one onChange call).
    onChange.mockClear();
    await command('1000,2000');
    expect(onChange).toHaveBeenCalledTimes(1);
    expect(hist(1)).toBe('DONUT  Specify centre of donut:');
    await command('3000,4000');
    expect(onChange).toHaveBeenCalledTimes(2);
    expect(hist(1)).toBe('DONUT  Specify centre of donut:');
    await command(''); // Enter finishes DONUT
    expect(state.tool).toBe('none');

    const dots = sketchOf(project, FILE);
    expect(dots).toHaveLength(2);
    expect(dots[0]).toMatchObject({ kind: 'circle', layer: 'E-EARTH', pts: [[1000, 2000]], r: 100, color: 'idx:1', lw: 0.35, hatch: { pattern: 'solid', opaque: true } });
    expect(dots[0].holes).toBeUndefined();

    // Run DONUT again with custom ring diameters; next run remembers them.
    await command('DONUT');
    expect(hist(1)).toContain('<0>:');
    await command('60');
    expect(hist(1)).toBe('DONUT  Specify outside diameter of donut <200>:');
    await command('140');
    expect(hist(1)).toBe('DONUT  Specify centre of donut:');
    await command('5000,6000');
    await command('');
    const ring = sketchOf(project, FILE)[2];
    expect(ring).toMatchObject({ kind: 'circle', pts: [[5000, 6000]], r: 70, hatch: { pattern: 'solid', opaque: true } });
    expect(ring.holes).toHaveLength(1);

    await command('DO');
    expect(hist(1)).toContain('<60>:');
    await command('');
    expect(hist(1)).toBe('DONUT  Specify outside diameter of donut <140>:');
    await command('');
    await command('');
  });

  it('BA/BASE sets the drawing base point in one undo step, keeps on Enter, and leaves PLANBASE untouched', async () => {
    await openSample();
    await command('BASE');
    expect(hist(1)).toContain('BASE  Enter base point <0,0>:');
    onChange.mockClear();
    await command(''); // Enter keeps
    expect(onChange).not.toHaveBeenCalled();
    expect(state.tool).toBe('none');
    expect(hist(2)).toBe('BASE  Kept 0,0.');

    await command('BA');
    expect(hist(1)).toContain('BASE  Enter base point <0,0>:');
    await command('150,250');
    expect(onChange).toHaveBeenCalledTimes(1);
    expect(state.tool).toBe('none');
    expect(drawingBaseOf(project, FILE)).toEqual([150, 250]);

    // Next BASE prompt reflects the updated base point; inline BA works too.
    await command('BASE');
    expect(hist(1)).toContain('BASE  Enter base point <150,250>:');
    await command('');
    await command('BA 300,400');
    expect(drawingBaseOf(project, FILE)).toEqual([300, 400]);

    // PLANBASE on cadPlans is completely untouched.
    expect(project.cadPlans?.[0].base).toEqual({ x: 111, y: 222 });
  });

  it('ATTDISP/AD prompts with current setting, updates Normal/ON/OFF in one undo step, and keeps on Enter', async () => {
    await openSample();
    await command('ATTDISP');
    expect(hist(1)).toBe('ATTDISP  Enter attribute visibility setting [Normal/ON/OFF] <Normal>:');
    onChange.mockClear();
    await command(''); // Enter keeps
    expect(onChange).not.toHaveBeenCalled();
    expect(hist(1)).toBe('ATTDISP  Kept Normal.');

    await command('AD');
    await command('invalid');
    expect(hist(2)).toContain('is not valid');
    expect(hist(1)).toBe('ATTDISP  Enter attribute visibility setting [Normal/ON/OFF] <Normal>:');
    await command('ON');
    expect(onChange).toHaveBeenCalledTimes(1);
    expect(attDispOf(project, FILE)).toBe('on');

    await command('ATTDISP');
    expect(hist(1)).toBe('ATTDISP  Enter attribute visibility setting [Normal/ON/OFF] <ON>:');
    await command('OFF');
    expect(onChange).toHaveBeenCalledTimes(2);
    expect(attDispOf(project, FILE)).toBe('off');

    await command('AD Normal');
    expect(onChange).toHaveBeenCalledTimes(3);
    expect(attDispOf(project, FILE)).toBe('normal');
  });
});
