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
import { openDrawing } from '../../engines/cad/cadEngine';
import { sampleProject } from '../../data/sampleProject';
import { DRAFT_DEFAULTS } from '../../model/cadDraft';
import type { CadBlockDef } from '../../model/cadBlocks';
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

beforeEach(() => {
  host = document.createElement('div');
  document.body.appendChild(host);
  root = createRoot(host);
  localStorage.clear();
  saveBinary = vi.fn(async () => '/plans/out.dxf');
  (window as { lvds?: unknown }).lvds = {
    cadFile: {
      engine: async () => bytes('electron/cad/lvds_cad_reader_bg.wasm'),
      sampleBytes: vi.fn(async (name: string) => ({ file: name, bytes: bytes(`electron/samples/${name}`) }))
    },
    files: { saveBinary }
  };
});

afterEach(() => {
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

const appBlockDef: CadBlockDef = {
  name: 'LT',
  units: 4,
  items: [
    { id: 'c', kind: 'circle', layer: '0', pts: [[0, 0]], r: 100 },
    { id: 'a1', kind: 'attdef', layer: '0', pts: [[150, 0]], tag: 'CIRCUIT', prompt: 'Circuit', text: 'L1', h: 50 },
    { id: 'a2', kind: 'attdef', layer: 'LV-ANNO', pts: [[150, -80]], tag: 'WATTS', text: '36', h: 40, att: { invisible: true } },
    { id: 'a3', kind: 'attdef', layer: '0', pts: [[0, 150]], tag: 'TYPE', text: 'LED', h: 40, att: { constant: true } }
  ]
};

const appInsert: SketchItem = {
  id: 'S1',
  kind: 'insert',
  layer: 'E-LIGHTING',
  pts: [[5000, 3000]],
  block: 'LT',
  attrs: { CIRCUIT: 'DB1/L3', WATTS: '18' },
  attrAt: { CIRCUIT: { at: [200, 40] } }
};

describe('Save / Save As and WBLOCK preserve block attribute values', () => {
  it.each(['dxf', 'dwg'] as const)('Save As (%s) writes attribute values of app-defined blocks', async (fmt) => {
    const start: Project = {
      ...baseProject,
      cadBlockDefs: [{ file: FILE, defs: [appBlockDef] }],
      cadSketch: [{ file: FILE, items: [appInsert] }]
    };
    act(() => root.render(<Host start={start} saveFormat={fmt} />));
    await until(() => !!state.view);

    const out = await saveFromDialog('SAVEAS');
    expect(out.defaultName).toMatch(new RegExp(`\\.${fmt}$`));
    const back = await openDrawing(`saved.${fmt}`, out.bytes);
    try {
      const ins = back.blocks().find((b) => b.block === 'LT');
      expect(ins?.attributes).toEqual({ CIRCUIT: 'DB1/L3', WATTS: '18', TYPE: 'LED' });
      const shown = back.info.texts.find((t) => t.s === 'DB1/L3');
      expect(shown).toBeDefined();
      expect([shown!.x, shown!.y]).toEqual([5200, 3040]);
      const hidden = back.info.texts.find((t) => t.s === '18');
      expect(hidden?.inv).toBe(true);
    } finally {
      back.close();
    }
  });

  it('WBLOCK writes attribute values of selected app-defined block inserts', async () => {
    const start: Project = {
      ...baseProject,
      cadBlockDefs: [{ file: FILE, defs: [appBlockDef] }],
      cadSketch: [{ file: FILE, items: [appInsert] }]
    };
    act(() => root.render(<Host start={start} />));
    await until(() => !!state.view);
    act(() => state.setSelected('sk:S1'));

    await command('WBLOCK');
    await until(() => saveBinary.mock.calls.length > 0);
    const out = (saveBinary.mock.calls[0] as unknown as [{ defaultName: string; bytes: Uint8Array }])[0];
    const back = await openDrawing('wblock.dxf', out.bytes);
    try {
      const ins = back.blocks().find((b) => b.block === 'LT');
      expect(ins?.attributes).toEqual({ CIRCUIT: 'DB1/L3', WATTS: '18', TYPE: 'LED' });
    } finally {
      back.close();
    }
  });

  it.each(['dxf', 'dwg'] as const)('Save As (%s) and WBLOCK write attribute values for an insert whose block comes from the opened drawing itself', async (fmt) => {
    const drawingInsert: SketchItem = {
      id: 'S9',
      kind: 'insert',
      layer: 'E-LIGHT',
      pts: [[5000, 3000]],
      block: 'L1',
      attrs: { CCT: 'DB-GF1/CUSTOM' }
    };
    const start: Project = {
      ...baseProject,
      cadBlockDefs: undefined,
      cadSketch: [{ file: FILE, items: [drawingInsert] }]
    };
    act(() => root.render(<Host start={start} saveFormat={fmt} />));
    await until(() => !!state.view);

    const saved = await saveFromDialog('SAVEAS');
    const backSave = await openDrawing(`saved-arch.${fmt}`, saved.bytes);
    try {
      expect(backSave.blocks().some((b) => b.block === 'L1' && b.attributes.CCT === 'DB-GF1/CUSTOM')).toBe(true);
    } finally {
      backSave.close();
    }

    if (fmt === 'dxf') {
      act(() => state.setSelected('sk:S9'));
      const before = saveBinary.mock.calls.length;
      await command('WBLOCK');
      await until(() => saveBinary.mock.calls.length > before);
      const wOut = (saveBinary.mock.calls[saveBinary.mock.calls.length - 1] as unknown as [{ bytes: Uint8Array }])[0];
      const backW = await openDrawing('wblock-arch.dxf', wOut.bytes);
      try {
        expect(backW.blocks().some((b) => b.block === 'L1' && b.attributes.CCT === 'DB-GF1/CUSTOM')).toBe(true);
      } finally {
        backW.close();
      }
    }
  });
});
