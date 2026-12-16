// @vitest-environment jsdom
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { useState } from 'react';
import CadPage from './CadPage';
import { useCad, useCadDocs, type CadState } from './cadState';
import { useSheetUi } from '../sld/sheetUi';
import '../../engines/cad/cadOps'; // loaded ahead: the engine loads it on demand, which a busy test run can make slow
import { sampleProject } from '../../data/sampleProject';
import type { Project } from '../../types';
import { DRAFT_DEFAULTS } from '../../model/cadDraft';
import { stepLabel, useHistory } from '../../model/history';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
// jsdom has no canvas drawing or resize observer: drawing is skipped, the page still works (the view is 800 × 500).
class Stub { moveTo() {} lineTo() {} closePath() {} observe() {} disconnect() {} }
Object.assign(globalThis, { Path2D: Stub, ResizeObserver: Stub });
HTMLCanvasElement.prototype.getContext = (() => null) as unknown as HTMLCanvasElement['getContext'];

const root0 = path.resolve(__dirname, '../../..');
const bytes = (rel: string) => new Uint8Array(readFileSync(path.join(root0, rel)));
const villa: Project = {
  ...sampleProject, id: 'p1', cadPlanLinks: undefined, cadSketch: undefined, cadLayerFile: undefined, cadLayerStyle: undefined,
  building: { buildings: [{ id: 'V', name: 'Villa', levels: [{ id: 'GF', name: 'Ground', kind: 'ground', heightM: 4 }] }], rooms: [] }
};
let root: Root, host: HTMLDivElement, state: CadState, project: Project;
beforeEach(() => {
  host = document.createElement('div'); document.body.appendChild(host); root = createRoot(host); localStorage.clear(); project = villa;
  (window as { lvds?: unknown }).lvds = { cadFile: {
    engine: async () => bytes('electron/cad/lvds_cad_reader_bg.wasm'),
    sampleBytes: vi.fn(async (name: string) => ({ file: name, bytes: bytes(`electron/samples/${name}`) })),
    openBytes: vi.fn(async () => ({ file: 'plan.dwg', path: '/plans/plan.dwg', bytes: bytes('tests/fixtures/cad/plan-2018.dwg') }))
  } };
});
afterEach(() => { act(() => root.unmount()); document.body.innerHTML = ''; delete (window as { lvds?: unknown }).lvds; });

function Host({ start }: { start: Project }) {
  const cad = useCad(useCadDocs('p1'));
  const h = useHistory(start);
  const sheetUi = useSheetUi();
  const [draft, setDraft] = useState(DRAFT_DEFAULTS);
  state = cad; project = h.value;
  return <CadPage cad={cad} project={h.value} onChange={(next, msg, join) => h.set(next, { step: !join, join, label: stepLabel(msg) })} onStatus={() => {}} sheetUi={sheetUi}
    onUndo={h.undo} canUndo={h.canUndo} draft={draft} onPrefs={(x) => setDraft(x.draft)} />;
}
/** Waits for something on screen (a slower machine takes longer), up to 10 s. */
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
/** SCRIPT, with the file picker answered by a file of this name and text. */
const script = async (name: string, text: string) => {
  await command('SCRIPT');
  const input = document.querySelector('input[aria-label="Script file"]') as HTMLInputElement;
  Object.defineProperty(input, 'files', { value: [{ name, text: async () => text }], configurable: true });
  await act(async () => { input.dispatchEvent(new Event('change', { bubbles: true })); });
};
const layers = () => Object.values(project.cadLayerFile ?? {}).flatMap((f) => f.layers ?? []);
const said = () => state.history;
const last = () => said()[said().length - 1];

describe('SCRIPT, ALIASEDIT and LAYER N <name> (batch 7)', () => {
  const start = async () => { project = villa; act(() => root.render(<Host start={villa} />)); await flush(); };
  const SAMPLE = '; office-setup.scr: two named layers, a text height, a title note\nLAYER N X-LIGHT\nLAYER N X-POWER\nCLAYER X-POWER\nTH\n\n3.5\nT\n20,10\n\n\nOFFICE SETUP\n\n';

  it('LAYER N with a name adds that layer, refuses a used or bad name, and without a name keeps the next free one', async () => {
    await start();
    await command('LAYER N X-LIGHT');
    expect(last()).toBe('LAYER  X-LIGHT added · ⌘Z to undo');
    expect(layers()).toEqual(['X-LIGHT']);
    await command('layer n x-light');
    expect(last()).toBe('LAYER  x-light already exists.');
    await command('LAYER N E-LIGHT'); // the drawing's own layer
    expect(last()).toBe('LAYER  E-LIGHT already exists.');
    await command('LAYER N A:B');
    expect(last()).toMatch(/^LAYER {2}A layer name cannot have/);
    await command('LAYER N');
    expect(last()).toMatch(/^LAYER {2}Layer1 added/);
    expect(layers()).toEqual(['X-LIGHT', 'Layer1']);
  });

  it('ALIASEDIT opens Options at Shortcuts & aliases', async () => {
    await start();
    await command('ALIASEDIT');
    await until(() => !!document.querySelector('[aria-label="Options"], .cad-opt, [role="dialog"]') && /Typed names/.test(document.body.textContent ?? ''));
    expect(document.body.textContent).toContain('Shortcuts & aliases');
  });

  it('plays the sample file, echoes each line, ends with the count, and one undo takes the whole run back', async () => {
    await start();
    await script('office-setup.scr', SAMPLE);
    await until(() => said().some((l) => l.startsWith('SCRIPT  office-setup.scr:')));
    expect(said()).toContain('SCRIPT  Script file: office-setup.scr');
    expect(said()).toContain('SCRIPT   2: LAYER N X-LIGHT');
    expect(said()).toContain('SCRIPT  13:');
    expect(last()).toBe('SCRIPT  office-setup.scr: 12 lines run · ⌘Z undoes it all');
    expect(layers()).toEqual(['X-LIGHT', 'X-POWER']);
    expect(project.cadLayerFile![Object.keys(project.cadLayerFile!)[0]].current).toBe('X-POWER');
    expect(project.cadSketch?.flatMap((f) => f.items).some((it) => it.kind === 'text' && it.text === 'OFFICE SETUP')).toBe(true);
    await command('UNDO');
    expect(project).toBe(villa);
  });

  it('stops at a mistyped line and leaves the drawing as it was', async () => {
    await start();
    await script('layers.scr', 'LAYER N X-LIGHT\nLAYER N X-POWER\nLAYR\nLAYER N X-OTHER\n');
    await until(() => said().includes('SCRIPT  Nothing was changed.')).catch((e) => { console.log(said().slice(-6).join('\n')); throw e; });
    expect(said()).toContain('SCRIPT  Stopped at line 3: "LAYR" is not a command.');
    expect(said()).not.toContain('SCRIPT   4: LAYER N X-OTHER');
    await flush();
    expect(layers()).toEqual([]);
    expect(project).toBe(villa);
  });

  it('refuses SAVE in a script, and a script that starts another', async () => {
    await start();
    await script('a.scr', 'LAYER N X-LIGHT\nSAVE\n');
    await until(() => said().includes('SCRIPT  Nothing was changed.')).catch((e) => { console.log(said().slice(-6).join('\n')); throw e; });
    expect(said()).toContain('SCRIPT  Line 2: SAVE is not run from a script.');
    expect(layers()).toEqual([]);
    await script('b.scr', 'SCRIPT\n');
    await until(() => said().filter((l) => l === 'SCRIPT  Nothing was changed.').length === 2);
    expect(said()).toContain('SCRIPT  Line 1: SCRIPT is not run from a script.');
  });

  it('stops on Esc and leaves the drawing as it was', async () => {
    await start();
    // A long file: Esc comes while it is still playing, after the first layers were added.
    const lines = Array.from({ length: 400 }, (_, i) => `LAYER N X-L${i + 1}`);
    // Outside act, so the run plays on its own while the test waits and presses Esc.
    await command('SCRIPT');
    const file = document.querySelector('input[aria-label="Script file"]') as HTMLInputElement;
    Object.defineProperty(file, 'files', { value: [{ name: 'long.scr', text: async () => lines.join('\n') }], configurable: true });
    const flag = globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean };
    flag.IS_REACT_ACT_ENVIRONMENT = false;
    try {
      file.dispatchEvent(new Event('change', { bubbles: true }));
      for (let i = 0; i < 400 && !said().some((l) => /^SCRIPT {2}\d+: LAYER N X-L/.test(l)); i += 1) await new Promise((r) => setTimeout(r, 5));
      document.querySelector('input[aria-label="Command"]')!.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
      for (let i = 0; i < 400 && !said().includes('SCRIPT  Nothing was changed.'); i += 1) await new Promise((r) => setTimeout(r, 25));
    } finally { flag.IS_REACT_ACT_ENVIRONMENT = true; }
    expect(said()).toContain('SCRIPT  Nothing was changed.');
    expect(said().some((l) => /^SCRIPT {2}Stopped by Esc at line \d+ of 400\.$/.test(l))).toBe(true);
    expect(said().some((l) => l.startsWith('SCRIPT  long.scr:'))).toBe(false);
    await flush();
    expect(layers()).toEqual([]);
    expect(project).toBe(villa);
  });
});
