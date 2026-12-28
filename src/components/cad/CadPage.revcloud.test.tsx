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
import { addSketch, cloudLobes, rectangle, sketchOf } from '../../model/cadSketch';
import { record, undo, type History } from '../../model/history';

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
  cadPlans: [{ building: 'V', level: 'GF', file: FILE, units: 4 }],
  building: { buildings: [{ id: 'V', name: 'Villa', levels: [{ id: 'GF', name: 'Ground', kind: 'ground', heightM: 4 }] }], rooms: [] }
};

let root: Root, host: HTMLDivElement, state: CadState, histState: History<Project>;
let setHistRef: (fn: (h: History<Project>) => History<Project>) => void;
const onChange = vi.fn((_p: Project, _msg: string, _join?: boolean) => {});

beforeEach(() => {
  host = document.createElement('div');
  document.body.appendChild(host);
  root = createRoot(host);
  localStorage.clear();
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
  const [h, setH] = useState<History<Project>>(() => ({ past: [], present: start, future: [], at: 0, pastLabels: [], futureLabels: [] }));
  const sheetUi = useSheetUi();
  state = cad;
  histState = h;
  setHistRef = setH;
  return (
    <CadPage
      cad={cad}
      project={h.present}
      onChange={(next, msg, join) => {
        onChange(next, msg, join);
        setH((cur) => record(cur, next, Date.now(), join ? undefined : 0, msg, !!join));
      }}
      onStatus={() => {}}
      sheetUi={sheetUi}
      draft={DRAFT_DEFAULTS}
    />
  );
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
const undoOnce = () => act(() => { setHistRef((cur) => undo(cur)); });
const hist = (n = 1) => state.history[state.history.length - n];
const openSample = async (start = villa) => {
  act(() => root.render(<Host start={start} />));
  await until(() => state.view?.file === FILE);
};
const withItems = (items: Omit<SketchItem, 'id'>[]) => items.reduce((p, it) => addSketch(p, FILE, it).project, villa);

describe('Design CAD REVCLOUD [Object] and Reverse direction [Yes/No]', () => {
  it('converts a drawn rectangle, closed polyline, circle and ellipse via [Object] in one undo step, with Yes/No reverse', async () => {
    const rect: Omit<SketchItem, 'id'> = { kind: 'pline', layer: 'LV-SKETCH', closed: true, pts: rectangle([1000, 1000], [4000, 3000]) };
    const poly: Omit<SketchItem, 'id'> = { kind: 'pline', layer: 'LV-SKETCH', closed: true, pts: [[6000, 1000], [8000, 1000], [7000, 3000]] };
    const circle: Omit<SketchItem, 'id'> = { kind: 'circle', layer: 'E-POWER', pts: [[12000, 2000]], r: 1000 };
    const ellipse: Omit<SketchItem, 'id'> = { kind: 'ellipse', layer: 'LV-SKETCH', pts: [[18000, 2000]], ax: [2000, 0], ratio: 0.5 };
    const start = withItems([rect, poly, circle, ellipse]);
    await openSample(start);

    // 1. Rectangle -> Object -> Reverse Yes -> inward cloud, original replaced, ONE undo step restores the rectangle.
    await command('REVCLOUD');
    expect(hist(1)).toContain('[Arc/Polygonal/Object]');
    await command('A');
    await command('500');
    await command('O');
    expect(hist(1)).toBe('REVCLOUD  Select rectangle, closed polyline, circle or ellipse:');
    await command('2000,1000'); // point on bottom edge of rectangle
    expect(hist(1)).toBe('REVCLOUD  Reverse direction [Yes/No] <No>:');
    const afterRectPick = sketchOf(histState.present, FILE);
    expect(afterRectPick).toHaveLength(4);
    expect(afterRectPick[0]).toMatchObject({ id: 'S1', kind: 'pline', closed: true, cloud: 500 });
    expect(afterRectPick[0].cloudRev).toBeUndefined();

    await command('Y');
    expect(hist(1)).toContain('[Arc/Polygonal/Object]');
    const afterRectRev = sketchOf(histState.present, FILE);
    expect(afterRectRev[0].cloudRev).toBe(true);
    expect(cloudLobes(afterRectRev[0]).bulge).toBe(-0.5);
    expect(histState.past).toHaveLength(1);
    undoOnce();
    expect(sketchOf(histState.present, FILE)[0]).toEqual({ ...rect, id: 'S1' });

    // 2. Closed polyline -> Object -> Enter (default No) -> outward cloud, one undo step.
    await command('O');
    await command('7000,1000'); // point on bottom edge of triangle
    expect(hist(1)).toBe('REVCLOUD  Reverse direction [Yes/No] <No>:');
    await command('');
    const afterPoly = sketchOf(histState.present, FILE);
    expect(afterPoly[1]).toMatchObject({ id: 'S2', kind: 'pline', closed: true, cloud: 500, pts: poly.pts });
    expect(afterPoly[1].cloudRev).toBeUndefined();
    expect(cloudLobes(afterPoly[1]).bulge).toBe(0.5);
    expect(histState.past).toHaveLength(1);

    // 3. Circle -> Object -> Reverse Yes -> inward cloud with r stripped, one undo step.
    await command('O');
    await command('13000,2000'); // point on circumference of circle
    expect(hist(1)).toBe('REVCLOUD  Reverse direction [Yes/No] <No>:');
    await command('YES');
    const afterCircle = sketchOf(histState.present, FILE);
    expect(afterCircle[2]).toMatchObject({ id: 'S3', kind: 'pline', layer: 'E-POWER', closed: true, cloud: 500, cloudRev: true });
    expect(afterCircle[2].r).toBeUndefined();
    expect(afterCircle[2].pts.length).toBe(13);
    expect(histState.past).toHaveLength(2);
    undoOnce();
    expect(sketchOf(histState.present, FILE)[2]).toEqual({ ...circle, id: 'S3' });

    // 4. Ellipse -> Object -> Reverse No -> outward cloud with ax/ratio stripped, one undo step.
    await command('O');
    await command('20000,2000'); // major axis endpoint of ellipse
    expect(hist(1)).toBe('REVCLOUD  Reverse direction [Yes/No] <No>:');
    await command('N');
    const afterEll = sketchOf(histState.present, FILE);
    expect(afterEll[3]).toMatchObject({ id: 'S4', kind: 'pline', closed: true, cloud: 500 });
    expect(afterEll[3].ax).toBeUndefined();
    expect(afterEll[3].ratio).toBeUndefined();
    expect(afterEll[3].cloudRev).toBeUndefined();
    expect(histState.past).toHaveLength(2);
    undoOnce();
    expect(sketchOf(histState.present, FILE)[3]).toEqual({ ...ellipse, id: 'S4' });
  });

  it('rejects open polylines, existing revision clouds and empty picks in [Object] mode', async () => {
    const open: Omit<SketchItem, 'id'> = { kind: 'pline', layer: 'LV-SKETCH', pts: [[1000, 1000], [4000, 1000], [4000, 3000]] };
    const existing: Omit<SketchItem, 'id'> = { kind: 'pline', layer: 'LV-ANNO', closed: true, cloud: 500, pts: rectangle([6000, 1000], [8000, 3000]) };
    await openSample(withItems([open, existing]));

    onChange.mockClear();
    await command('REVCLOUD');
    await command('O');
    await command('2000,1000'); // hits open polyline
    expect(hist(1)).toBe('REVCLOUD  Pick a rectangle, closed polyline, circle or ellipse:');
    await command('7000,1000'); // hits existing cloud (actually arc dips below y=1000, let's hit corner [6000,1000])
    await command('6000,1000');
    expect(hist(1)).toBe('REVCLOUD  That is already a revision cloud. Select another object:');
    await command('50000,50000'); // nothing there
    expect(hist(1)).toContain('No drawn object there');
    expect(onChange).not.toHaveBeenCalled();
  });

  it('asks Reverse direction [Yes/No] after normal rectangular and polygonal clouds, with one undo step', async () => {
    await openSample(villa);

    // Rectangular cloud -> Yes reverses inward, single undo removes it.
    await command('REVCLOUD');
    await command('500');
    await command('1000,1000');
    await command('4000,3000');
    expect(hist(1)).toBe('REVCLOUD  Reverse direction [Yes/No] <No>:');
    expect(sketchOf(histState.present, FILE)).toHaveLength(1);
    expect(sketchOf(histState.present, FILE)[0].cloudRev).toBeUndefined();

    // Invalid answer re-prompts.
    await command('MAYBE');
    expect(hist(1)).toBe('REVCLOUD  Yes or No. Reverse direction [Yes/No] <No>:');

    await command('Y');
    expect(sketchOf(histState.present, FILE)[0].cloudRev).toBe(true);
    expect(histState.past).toHaveLength(1);
    undoOnce();
    expect(sketchOf(histState.present, FILE)).toHaveLength(0);

    // Polygonal cloud -> No keeps outward; second polygonal cloud -> Yes reverses inward.
    await command('P');
    await command('1000,5000');
    await command('3000,5000');
    await command('2000,7000');
    await command('C');
    expect(hist(1)).toBe('REVCLOUD  Reverse direction [Yes/No] <No>:');
    await command('N');
    expect(sketchOf(histState.present, FILE)[0].cloudRev).toBeUndefined();

    await command('P');
    await command('5000,5000');
    await command('7000,5000');
    await command('6000,7000');
    await command('');
    expect(hist(1)).toBe('REVCLOUD  Reverse direction [Yes/No] <No>:');
    await command('YES');
    const clouds = sketchOf(histState.present, FILE);
    expect(clouds).toHaveLength(2);
    expect(clouds[1].cloudRev).toBe(true);
    expect(histState.past).toHaveLength(2);
    undoOnce();
    expect(sketchOf(histState.present, FILE)).toHaveLength(1);
  });

  it('takes a point at Reverse direction as No and starts the next cloud', async () => {
    await openSample(villa);
    await command('REVCLOUD');
    await command('500');
    await command('1000,1000');
    await command('4000,3000');
    await command('6000,1000');
    await command('9000,3000');
    const clouds = sketchOf(histState.present, FILE);
    expect(clouds).toHaveLength(2);
    expect(clouds[0].cloudRev).toBeUndefined();
  });
});
