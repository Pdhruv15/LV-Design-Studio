// @vitest-environment jsdom
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { act, useState } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import CadPage from './CadPage';
import { useCad, useCadDocs, type CadState } from './cadState';
import type { OwnAliases } from './cadCommands';
import { useSheetUi } from '../sld/sheetUi';
import '../../engines/cad/cadOps';
import { sampleProject } from '../../data/sampleProject';
import type { Project, SketchItem } from '../../types';
import { DRAFT_DEFAULTS } from '../../model/cadDraft';
import { addSketch, sketchOf } from '../../model/cadSketch';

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

let root: Root, host: HTMLDivElement, state: CadState, project: Project;
const onUndo = vi.fn();

beforeEach(() => {
  host = document.createElement('div');
  document.body.appendChild(host);
  root = createRoot(host);
  localStorage.clear();
  project = villa;
  onUndo.mockClear();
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

function Host({ start = villa, aliases }: { start?: Project; aliases?: OwnAliases }) {
  const cad = useCad(useCadDocs('p1'));
  const [p, setP] = useState(start);
  const sheetUi = useSheetUi();
  state = cad;
  project = p;
  return (
    <CadPage
      cad={cad}
      project={p}
      onChange={(next) => { project = next; setP(next); }}
      onUndo={onUndo}
      canUndo={true}
      aliases={aliases}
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
const esc = () => act(async () => { window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true })); });
const hist = (n = 1) => state.history[state.history.length - n];
const items = () => sketchOf(project, FILE);
const openSample = async (start = villa, aliases?: OwnAliases) => {
  act(() => root.render(<Host start={start} aliases={aliases} />));
  await until(() => state.view?.file === FILE);
};
const withItems = (list: Omit<SketchItem, 'id'>[]) => list.reduce((p, it) => addSketch(p, FILE, it).project, villa);

describe('Design CAD in-command U (Undo)', () => {
  it('LINE: U removes segments one by one, restores previous endpoint for continued drawing, and never touches pre-existing objects or calls project undo', async () => {
    const start = withItems([{ kind: 'circle', layer: 'LV-SKETCH', pts: [[9000, 9000]], r: 500 }]);
    // Even with a custom alias U -> UNDO and canUndo=true, U inside a running command must not trigger global undo.
    await openSample(start, { U: 'UNDO' });

    await command('LINE');
    await command('U');
    expect(state.tool).toBe('line');
    expect(hist()).toBe('LINE  Nothing to undo in this command.');
    expect(onUndo).not.toHaveBeenCalled();

    // Also test UNDO keyword while running a command.
    await command('UNDO');
    expect(state.tool).toBe('line');
    expect(hist()).toBe('LINE  Nothing to undo in this command.');
    expect(onUndo).not.toHaveBeenCalled();

    await command('0,0');
    await command('1000,0');
    await command('1000,1000');
    expect(items().filter((x) => x.kind === 'line')).toHaveLength(2);

    // U removes second segment (1000,0 -> 1000,1000) and restores active point to 1000,0.
    await command('U');
    expect(state.tool).toBe('line');
    expect(hist()).toBe('LINE  Last segment undone. Specify next point or Enter to stop:');
    expect(items().filter((x) => x.kind === 'line')).toHaveLength(1);
    expect(onUndo).not.toHaveBeenCalled();

    // Relative point continues from restored 1000,0 -> 2000,0.
    await command('@1000,0');
    const lines = items().filter((x) => x.kind === 'line');
    expect(lines).toHaveLength(2);
    expect(lines[1].pts).toEqual([[1000, 0], [2000, 0]]);

    // Step back all segments + first point + extra U: pre-existing circle stays untouched.
    await command('U');
    await command('U');
    expect(items().filter((x) => x.kind === 'line')).toHaveLength(0);
    await command('U'); // undoes first point
    expect(hist()).toBe('LINE  First point undone. Specify first point:');
    await command('U'); // nothing left
    expect(hist()).toBe('LINE  Nothing to undo in this command.');
    expect(state.tool).toBe('line');
    expect(items().filter((x) => x.kind === 'circle')).toHaveLength(1);
    expect(onUndo).not.toHaveBeenCalled();

    // Enter finishes a chain; U after Enter does not remove the finished chain.
    await command('0,0');
    await command('500,0');
    await command('');
    expect(items().filter((x) => x.kind === 'line')).toHaveLength(1);
    await command('U');
    expect(hist()).toBe('LINE  Nothing to undo in this command.');
    expect(items().filter((x) => x.kind === 'line')).toHaveLength(1);

    // Esc ends LINE; UNDO at idle calls normal project undo.
    await esc();
    expect(state.tool).toBe('none');
    await command('UNDO');
    expect(onUndo).toHaveBeenCalledTimes(1);
  });

  it('RAY: U removes last drawn ray keeping base point, then removes base point', async () => {
    await openSample();
    await command('RAY');
    await command('0,0');
    await command('1000,0');
    await command('0,1000');
    expect(items()).toHaveLength(2);

    await command('U');
    expect(state.tool).toBe('ray');
    expect(items()).toHaveLength(1);

    // Next through point still uses the same base point (0,0).
    await command('1000,1000');
    expect(items()).toHaveLength(2);
    expect(items()[1].pts).toEqual([[0, 0], [1000, 1000]]);

    await command('U');
    await command('U');
    expect(items()).toHaveLength(0);
    await command('U'); // removes base point
    expect(hist()).toBe('RAY  Point undone. Specify start point:');
    await command('U');
    expect(hist()).toBe('RAY  Nothing to undo in this command.');
    expect(state.tool).toBe('ray');
  });

  it('PLINE: U removes the last vertex without ending PLINE and allows continuing to Close', async () => {
    await openSample();
    await command('PLINE');
    await command('0,0');
    await command('1000,0');
    await command('1000,9999'); // mistake
    await command('U');
    expect(state.tool).toBe('pline');
    expect(hist()).toBe('PLINE  Last point undone. Specify next point or [Close], Enter to finish:');

    await command('1000,1000');
    await command('0,1000');
    await command('C');
    const pl = items().find((x) => x.kind === 'pline');
    expect(pl?.closed).toBe(true);
    expect(pl?.pts).toEqual([[0, 0], [1000, 0], [1000, 1000], [0, 1000]]);

    // At 0 points, U stays in PLINE and does not undo the just-committed polyline.
    await command('U');
    expect(state.tool).toBe('pline');
    expect(hist()).toBe('PLINE  Nothing to undo in this command.');
    expect(items()).toHaveLength(1);
    expect(onUndo).not.toHaveBeenCalled();
  });

  it('polygon point picking: AREA, TRACE, polygonal REVCLOUD and MASK step back corners with U', async () => {
    await openSample();

    // AREA: 2 m x 1 m rectangle after undoing a bad 3rd corner.
    await command('AREA');
    await command('0,0');
    await command('2000,0');
    await command('2000,5000');
    await command('U');
    expect(state.tool).toBe('area');
    expect(hist()).toBe('AREA  Last point undone. Specify next corner point or press Enter to close:');
    await command('2000,1000');
    await command('0,1000');
    await command('');
    expect(hist()).toContain('Area = 2.00 m²');

    // AREA Object mode -> U returns to corner picking.
    await command('O');
    await command('U');
    expect(state.tool).toBe('area');
    expect(hist()).toBe('AREA  Stepped back. Specify first corner point or [Object]:');

    // TRACE: 3 m x 2 m rectangle after undoing a bad corner.
    await command('TRACE');
    await command('0,0');
    await command('3000,0');
    await command('9999,9999');
    await command('U');
    expect(state.tool).toBe('trace');
    await command('3000,2000');
    await command('0,2000');
    await command('');
    expect(hist()).toContain('Area = 6.00 m²');

    // Polygonal REVCLOUD: undo bad corner and close.
    await command('REVCLOUD');
    await command('P');
    await command('0,0');
    await command('2000,0');
    await command('9000,9000');
    await command('U');
    expect(state.tool).toBe('revcloud');
    expect(hist()).toBe('REVCLOUD  Last point undone. Specify next point:');
    await command('2000,2000');
    await command('0,2000');
    await command('C');
    await command('N'); // decline reverse
    const cloud = items().find((x) => x.cloud);
    expect(cloud?.pts).toEqual([[0, 0], [2000, 0], [2000, 2000], [0, 2000]]);

    // Polygonal MASK (WIPEOUT): undo bad corner, and test U down to 0 points keeping polygonal mode.
    await command('MASK');
    await command('P');
    await command('100,100');
    await command('U');
    expect(hist()).toBe('MASK  First point undone. Specify first point:');
    await command('U');
    expect(hist()).toBe('MASK  Nothing to undo in this command.');
    expect(state.tool).toBe('wipeout');
    await command('0,0');
    await command('1000,0');
    await command('5000,5000');
    await command('U');
    await command('1000,1000');
    await command('C');
    const mask = items().find((x) => x.mask);
    expect(mask?.pts).toEqual([[0, 0], [1000, 0], [1000, 1000]]);
    expect(onUndo).not.toHaveBeenCalled();
  });

  it('DIST: U steps back the first point without ending DI and stays running at 0 points', async () => {
    await openSample();
    await command('DI');
    await command('U');
    expect(state.tool).toBe('dist');
    expect(hist()).toBe('DI  Nothing to undo in this command.');
    expect(onUndo).not.toHaveBeenCalled();

    await command('0,0');
    await command('U');
    expect(state.tool).toBe('dist');
    expect(hist()).toBe('DI  First point undone. Specify first point:');

    // Continued measurement uses the replacement first point (1000,0 -> 4000,0 = 3.00 m).
    await command('1000,0');
    await command('4000,0');
    expect(hist()).toContain('Distance = 3.00 m');
    expect(state.tool).toBe('dist');

    // After measurement completes, U has nothing to step back and keeps DI active.
    await command('U');
    expect(state.tool).toBe('dist');
    expect(hist()).toBe('DI  Nothing to undo in this command.');
    expect(onUndo).not.toHaveBeenCalled();
  });

  it('DIMCONTINUE and DIMBASELINE: U removes only dimensions added in this command and restores chaining base', async () => {
    const baseDim: Omit<SketchItem, 'id'> = {
      kind: 'dim',
      layer: 'LV-ANNO',
      pts: [[0, 0], [1000, 0], [500, 400]],
      dir: 0,
      text: '1.00',
      h: 250
    };
    await openSample(withItems([baseDim]));

    // DIMCONTINUE
    await command('DCO');
    await command('U');
    expect(state.tool).toBe('dimcont');
    expect(hist()).toBe('DIMCONTINUE  Nothing to undo in this command.');
    expect(items()).toHaveLength(1); // base dim untouched

    await command('2000,0'); // D1: 1000 -> 2000
    await command('3500,0'); // D2: 2000 -> 3500
    expect(items()).toHaveLength(3);

    await command('U'); // removes D2; next pick chains from D1 (2000,0)
    expect(state.tool).toBe('dimcont');
    expect(items()).toHaveLength(2);
    await command('3000,0'); // D2': 2000 -> 3000
    expect(items()).toHaveLength(3);
    expect(items()[2].pts[0]).toEqual([2000, 0]);
    expect(items()[2].pts[1]).toEqual([3000, 0]);

    // Step back both continued dims; a 3rd U must NOT remove the pre-existing baseDim.
    await command('U');
    await command('U');
    expect(items()).toHaveLength(1);
    await command('U');
    expect(hist()).toBe('DIMCONTINUE  Nothing to undo in this command.');
    expect(items()).toHaveLength(1);
    expect(state.tool).toBe('dimcont');

    // DIMBASELINE
    await command('DBA');
    await command('2000,0'); // B1
    await command('3500,0'); // B2
    expect(items()).toHaveLength(3);
    const b1LineY = items()[1].pts[2][1];
    const b2LineY = items()[2].pts[2][1];
    expect(b2LineY).toBeGreaterThan(b1LineY);

    await command('U'); // removes B2; next baseline dim steps out to B2's level (not a 3rd level)
    expect(items()).toHaveLength(2);
    await command('3000,0');
    expect(items()).toHaveLength(3);
    expect(items()[2].pts[2][1]).toBeCloseTo(b2LineY, 4);

    await command('U');
    await command('U');
    expect(items()).toHaveLength(1);
    await command('U');
    expect(hist()).toBe('DIMBASELINE  Nothing to undo in this command.');
    expect(items()).toHaveLength(1);
    expect(onUndo).not.toHaveBeenCalled();
  });

  it('preserves commands where U is an existing option or literal text (TEXT, TCASE)', async () => {
    const start = withItems([{ kind: 'text', layer: 'LV-ANNO', pts: [[500, 500]], text: 'hello', h: 250 }]);
    await openSample(start);

    // TEXT: typing U at text prompt places the literal letter "U".
    await command('TEXT');
    await command('1000,1000');
    await command(''); // accept height
    await command(''); // accept rotation
    await command('U');
    expect(items().some((x) => x.kind === 'text' && x.text === 'U')).toBe(true);
    await esc();

    // TCASE: U selects Upper case.
    await command('SELECTALL');
    await command('TCASE');
    await command('U');
    expect(items().some((x) => x.kind === 'text' && x.text === 'HELLO')).toBe(true);
  });
});
