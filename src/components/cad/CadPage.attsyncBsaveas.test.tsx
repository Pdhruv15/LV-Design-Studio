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
import { blockDefOf, blockDefsOf, expandInsert, type CadBlockDef } from '../../model/cadBlocks';
import { sketchOf } from '../../model/cadSketch';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
class Stub { moveTo() {} lineTo() {} closePath() {} arc() {} observe() {} disconnect() {} }
Object.assign(globalThis, { Path2D: Stub, ResizeObserver: Stub });
HTMLCanvasElement.prototype.getContext = (() => null) as unknown as HTMLCanvasElement['getContext'];

const root0 = path.resolve(__dirname, '../../..');
const bytes = (rel: string) => new Uint8Array(readFileSync(path.join(root0, rel)));
const FILE = 'sample-villa-gf.dxf';
const ED = `Block B1 = ${FILE}.dxf`;

const villa: Project = {
  ...sampleProject,
  id: 'p1',
  cadPlanLinks: undefined,
  cadLayerFile: undefined,
  cadLayerStyle: undefined,
  cadSketch: undefined,
  cadBlockDefs: undefined,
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

const clickAt = async (x: number, y: number) => {
  const [sx, sy] = screenOf(x, y);
  const c = document.querySelector('canvas.cad-over')!;
  await act(async () => {
    c.dispatchEvent(new MouseEvent('mousemove', { clientX: sx, clientY: sy, bubbles: true }));
    c.dispatchEvent(new MouseEvent('mouseup', { clientX: sx, clientY: sy, button: 0, bubbles: true }));
  });
};

const hist = (n = 1) => state.history[state.history.length - n];
const openSample = async (start = villa) => {
  project = start;
  act(() => root.render(<Host start={start} />));
  await until(() => state.view?.file === FILE);
};

const X = 200000;
const ltDef: CadBlockDef = {
  name: 'LT',
  items: [
    { id: 'l1', kind: 'line', layer: '0', pts: [[0, 0], [4000, 0]] },
    { id: 'a1', kind: 'attdef', layer: '0', pts: [[200, 100]], tag: 'CIRCUIT', prompt: 'Circuit', text: 'L1', h: 120, rot: 0.3 },
    { id: 'a2', kind: 'attdef', layer: '0', pts: [[200, -150]], tag: 'WATTS', prompt: 'Watts', text: '36', h: 90 }
  ]
};
const otherDef: CadBlockDef = {
  name: 'OTHER',
  items: [{ id: 'l1', kind: 'line', layer: '0', pts: [[0, 0], [2000, 0]] }]
};

const makeAttSyncProject = (): Project => ({
  ...villa,
  cadBlockDefs: [{ file: FILE, defs: [ltDef, otherDef] }],
  cadSketch: [{
    file: FILE,
    items: [
      {
        id: 'S1', kind: 'insert', layer: 'E-LTG', pts: [[X, 0]], block: 'LT',
        attrs: { CIRCUIT: 'DB1/L4', OLD: 'removed' },
        attrAt: { CIRCUIT: { at: [900, 900], h: 300, rot: 1.2 } }
      },
      {
        id: 'S2', kind: 'insert', layer: 'E-LTG', pts: [[X, 5000]], block: 'lt',
        attrs: { CIRCUIT: 'DB1/L5' }
      },
      {
        id: 'S3', kind: 'insert', layer: 'E-LTG', pts: [[X, 10000]], block: 'OTHER',
        attrs: { KEEP: 'yes' }
      },
      { id: 'S4', kind: 'line', layer: '0', pts: [[X, 15000], [X + 4000, 15000]] }
    ]
  }]
});

describe('ATTSYNC typed command', () => {
  it('syncs every placed insert of the named block in one undo step via ATTSYNC <name>', async () => {
    await openSample(makeAttSyncProject());
    onChange.mockClear();

    await command('ATTSYNC lt');
    expect(onChange).toHaveBeenCalledTimes(1);
    expect(hist(1)).toBe('ATTSYNC  "LT": 2 inserts updated · ⌘Z to undo');

    const items = sketchOf(project, FILE);
    const s1 = items.find((it) => it.id === 'S1')!;
    const s2 = items.find((it) => it.id === 'S2')!;
    const s3 = items.find((it) => it.id === 'S3')!;
    expect(s1.attrs).toEqual({ CIRCUIT: 'DB1/L4', WATTS: '36' });
    expect(s1.attrAt).toBeUndefined();
    expect(s2.attrs).toEqual({ CIRCUIT: 'DB1/L5', WATTS: '36' });
    expect(s3.attrs).toEqual({ KEEP: 'yes' });

    const shown = expandInsert(s1, [ltDef]).filter((x) => x.kind === 'text');
    expect(shown.find((t) => t.text === 'DB1/L4')).toMatchObject({ pts: [[X + 200, 100]], h: 120, rot: 0.3 });
    expect(shown.find((t) => t.text === '36')).toMatchObject({ pts: [[X + 200, -150]], h: 90 });

    // Already in sync: second run does not push an undo step.
    onChange.mockClear();
    await command('ATTSYNC LT');
    expect(onChange).not.toHaveBeenCalled();
    expect(hist(1)).toBe('ATTSYNC  2 inserts of "LT" already in sync.');
  });

  it('prompts for a block or [Name] when run alone, supports [Name] and invalid name retry', async () => {
    await openSample(makeAttSyncProject());
    onChange.mockClear();

    await command('ATTSYNC');
    expect(state.tool).toBe('attsync');
    expect(hist(1)).toContain('ATTSYNC  Select a block or [Name]:');

    await command('N');
    expect(hist(1)).toBe('ATTSYNC  Block name (LT, OTHER):');

    await command('NOPE');
    expect(hist(2)).toBe('ATTSYNC  No block "NOPE" in this drawing.');
    expect(hist(1)).toBe('ATTSYNC  Block name (LT, OTHER):');
    expect(state.tool).toBe('attsync');

    await command('LT');
    expect(onChange).toHaveBeenCalledTimes(1);
    expect(state.tool).toBe('none');
    expect(sketchOf(project, FILE).find((it) => it.id === 'S1')!.attrs).toEqual({ CIRCUIT: 'DB1/L4', WATTS: '36' });
  });

  it('picks a block insert on the canvas to sync all inserts of its definition', async () => {
    await openSample(makeAttSyncProject());
    act(() => state.toggle('osnap'));
    onChange.mockClear();

    await command('ATTSYNC');
    expect(state.tool).toBe('attsync');

    // Clicking a plain line refuses and keeps prompting.
    await clickAt(X + 2000, 15000);
    expect(onChange).not.toHaveBeenCalled();
    expect(hist(1)).toContain('not a block');
    expect(state.tool).toBe('attsync');

    // Clicking the insert S1 syncs both S1 and S2 in one undo step.
    await clickAt(X + 2000, 0);
    expect(onChange).toHaveBeenCalledTimes(1);
    expect(state.tool).toBe('none');
    const items = sketchOf(project, FILE);
    expect(items.find((it) => it.id === 'S1')!.attrs).toEqual({ CIRCUIT: 'DB1/L4', WATTS: '36' });
    expect(items.find((it) => it.id === 'S1')!.attrAt).toBeUndefined();
    expect(items.find((it) => it.id === 'S2')!.attrs).toEqual({ CIRCUIT: 'DB1/L5', WATTS: '36' });
  });

  it('syncs immediately when a single block insert is already selected', async () => {
    await openSample(makeAttSyncProject());
    act(() => state.setSelected('sk:S1'));
    onChange.mockClear();

    await command('ATTSYNC');
    expect(onChange).toHaveBeenCalledTimes(1);
    expect(state.tool).toBe('none');
    expect(sketchOf(project, FILE).find((it) => it.id === 'S2')!.attrs).toEqual({ CIRCUIT: 'DB1/L5', WATTS: '36' });
  });
});

describe('BSAVEAS typed command', () => {
  const b1: CadBlockDef = { name: 'B1', units: 4, items: [{ id: 'b1', kind: 'line', layer: '0', pts: [[0, 0], [2000, 0]] }] };
  const bExist: CadBlockDef = { name: 'EXISTING', units: 4, items: [{ id: 'b1', kind: 'circle', layer: '0', pts: [[0, 0]], r: 100 }] };

  it('refuses outside the block editor', async () => {
    await openSample({ ...villa, cadBlockDefs: [{ file: FILE, defs: [b1] }] });
    onChange.mockClear();

    await command('BSAVEAS');
    expect(hist(1)).toBe('BSAVEAS  Not in the block editor (BEDIT opens a block in it).');
    await command('BSAVEAS B2');
    expect(hist(1)).toBe('BSAVEAS  Not in the block editor (BEDIT opens a block in it).');
    expect(onChange).not.toHaveBeenCalled();
  });

  it('saves edited objects under a new name, leaves the original unchanged, and refuses names already used', async () => {
    const start: Project = {
      ...villa,
      cadBlockDefs: [{ file: FILE, defs: [b1, bExist] }],
      cadSketch: [{ file: FILE, items: [{ id: 'I1', kind: 'insert', layer: '0', pts: [[X, 0]], block: 'B1' }] }]
    };
    await openSample(start);
    act(() => state.toggle('osnap'));

    await command('BEDIT B1');
    await until(() => state.view?.file === ED);

    // Draw a second line inside the block editor.
    await command('L');
    await command('0,500');
    await command('2000,500');
    await command('');

    onChange.mockClear();

    // Refuse original block's name and another existing block's name (case-insensitive).
    await command('BSAVEAS b1');
    expect(onChange).not.toHaveBeenCalled();
    expect(hist(1)).toContain('already exists');

    await command('BSAVEAS existing');
    expect(onChange).not.toHaveBeenCalled();
    expect(hist(1)).toContain('already exists');

    // Inline BSAVEAS with a new name saves in one undo step; B1 is untouched.
    await command('BSAVEAS B2');
    expect(onChange).toHaveBeenCalledTimes(1);
    expect(hist(1)).toContain('"B2" saved in sample-villa-gf.dxf: 2 objects ("B1" unchanged)');

    const b1After = blockDefOf(blockDefsOf(project, FILE), 'B1')!;
    const b2After = blockDefOf(blockDefsOf(project, FILE), 'B2')!;
    expect(b1After.items).toHaveLength(1);
    expect(b2After.items).toHaveLength(2);
    expect(b2After.items.map((it) => it.pts)).toEqual([[[0, 0], [2000, 0]], [[0, 500], [2000, 500]]]);

    // Prompted BSAVEAS refuses an already-used name, re-prompts, then saves under a fresh name.
    onChange.mockClear();
    await command('BSAVEAS');
    expect(hist(1)).toBe('BSAVEAS  New block name:');
    await command('B2');
    expect(onChange).not.toHaveBeenCalled();
    expect(hist(1)).toContain('already exists');
    expect(hist(1)).toContain('New block name:');
    await command('B3');
    expect(onChange).toHaveBeenCalledTimes(1);
    expect(blockDefOf(blockDefsOf(project, FILE), 'B3')?.items).toHaveLength(2);

    // Close block editor without saving back to B1: B1 stays original, B2 and B3 stay in host drawing.
    await command('BCLOSE');
    expect(hist(1)).toBe('BCLOSE  Save the changes to "B1"? [Yes/No/Cancel] <Yes>:');
    await command('N');
    expect(state.view?.file).toBe(FILE);
    expect(blockDefOf(blockDefsOf(project, FILE), 'B1')?.items).toHaveLength(1);
    expect(blockDefOf(blockDefsOf(project, FILE), 'B2')?.items).toHaveLength(2);
    expect(blockDefOf(blockDefsOf(project, FILE), 'B3')?.items).toHaveLength(2);
  });
});
