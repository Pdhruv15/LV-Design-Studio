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
import { ltScaleOf, newPropsOf } from '../../model/cadLayerState';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
class Stub { moveTo() {} lineTo() {} closePath() {} observe() {} disconnect() {} }
Object.assign(globalThis, { Path2D: Stub, ResizeObserver: Stub });
HTMLCanvasElement.prototype.getContext = (() => null) as unknown as HTMLCanvasElement['getContext'];

const root0 = path.resolve(__dirname, '../../..');
const bytes = (rel: string) => new Uint8Array(readFileSync(path.join(root0, rel)));
const FILE = 'sample-villa-gf.dxf';
const villa: Project = {
  ...sampleProject, id: 'p1', cadPlanLinks: undefined, cadLayerFile: undefined, cadLayerStyle: undefined,
  building: { buildings: [{ id: 'V', name: 'Villa', levels: [{ id: 'GF', name: 'Ground', kind: 'ground', heightM: 4 }] }], rooms: [] }
};

let root: Root, host: HTMLDivElement, state: CadState, project: Project;
const onChange = vi.fn((p: Project, _msg: string) => { project = p; });

beforeEach(() => {
  host = document.createElement('div'); document.body.appendChild(host); root = createRoot(host);
  localStorage.clear(); project = villa; onChange.mockClear();
  (window as { lvds?: unknown }).lvds = {
    cadFile: {
      engine: async () => bytes('electron/cad/lvds_cad_reader_bg.wasm'),
      sampleBytes: vi.fn(async (name: string) => ({ file: name, bytes: bytes(`electron/samples/${name}`) })),
      openBytes: vi.fn(async () => ({ file: 'plan.dwg', path: '/plans/plan.dwg', bytes: bytes('tests/fixtures/cad/plan-2018.dwg') }))
    }
  };
});
afterEach(() => { act(() => root.unmount()); document.body.innerHTML = ''; delete (window as { lvds?: unknown }).lvds; });

function Host({ start = villa }: { start?: Project }) {
  const cad = useCad(useCadDocs('p1'));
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
const hist = (n = 1) => state.history[state.history.length - n];
const openSample = async (start = villa) => {
  act(() => root.render(<Host start={start} />));
  await until(() => state.view?.file === FILE);
};

describe('Design CAD typed object-property and LTSCALE commands', () => {
  it('COLOR (COL, COLOUR) prompts with current value and accepts BYLAYER, 1-255, names and R,G,B', async () => {
    await openSample();
    await command('COLOR');
    expect(hist(1)).toBe('COLOR  Enter colour (1-255, name, or R,G,B) or [ByLayer] <ByLayer>:');
    await command('red');
    expect(newPropsOf(project, FILE).color).toBe('idx:1');

    // Prompt reflects the new current value; invalid input stays at the prompt.
    await command('COL');
    expect(hist(1)).toBe('COLOR  Enter colour (1-255, name, or R,G,B) or [ByLayer] <Red (1)>:');
    await command('0');
    expect(hist(2)).toContain('is not a colour');
    expect(hist(1)).toContain('<Red (1)>:');
    await command('12');
    expect(newPropsOf(project, FILE).color).toBe('idx:12');

    // R,G,B via COLOUR alias and BYLAYER reset (inline and prompted).
    await command('COLOUR 18,171,52');
    expect(newPropsOf(project, FILE).color).toBe('#12ab34');
    await command('COLOR');
    await command(''); // empty Enter keeps current value
    expect(newPropsOf(project, FILE).color).toBe('#12ab34');
    expect(hist(1)).toContain('Kept RGB 18,171,52');
    await command('COL BYLAYER');
    expect(newPropsOf(project, FILE).color).toBeUndefined();
  });

  it('LINETYPE (LT, LTYPE) prompts, lists linetypes on ?, sets app linetypes and resets with BYLAYER', async () => {
    await openSample();
    await command('LT');
    expect(hist(1)).toBe('LINETYPE  Enter linetype name (? to list) or [ByLayer] <ByLayer>:');
    await command('?');
    expect(hist(2)).toBe('LINETYPE  Available linetypes: ByLayer, Continuous, Dashed, Hidden, Center, Dot, Dash dot, Phantom.');
    expect(hist(1)).toBe('LINETYPE  Enter linetype name (? to list) or [ByLayer] <ByLayer>:');
    await command('dash dot');
    expect(newPropsOf(project, FILE).lt).toBe('dashdot');

    await command('LTYPE');
    expect(hist(1)).toBe('LINETYPE  Enter linetype name (? to list) or [ByLayer] <Dash dot>:');
    await command('notaline');
    expect(hist(2)).toContain('is not a linetype');
    await command('BYLAYER');
    expect(newPropsOf(project, FILE).lt).toBeUndefined();

    await command('LINETYPE hidden');
    expect(newPropsOf(project, FILE).lt).toBe('hidden');
  });

  it('LWEIGHT (LW, LINEWEIGHT) prompts, snaps mm to the app lineweight list and resets with BYLAYER', async () => {
    await openSample();
    await command('LW');
    expect(hist(1)).toBe('LWEIGHT  Enter lineweight in mm or [ByLayer] <ByLayer>:');
    await command('0.31');
    expect(newPropsOf(project, FILE).lw).toBe(0.35);

    await command('LINEWEIGHT');
    expect(hist(1)).toBe('LWEIGHT  Enter lineweight in mm or [ByLayer] <0.35 mm>:');
    await command('-1');
    expect(hist(2)).toContain('is not a lineweight');
    await command('0.62 mm');
    expect(newPropsOf(project, FILE).lw).toBe(0.7);

    await command('LWEIGHT BYLAYER');
    expect(newPropsOf(project, FILE).lw).toBeUndefined();
  });

  it('LTSCALE (LTS) stores a positive scale per drawing in one undo step and rejects non-positive input', async () => {
    await openSample();
    expect(ltScaleOf(project, FILE)).toBe(1);
    onChange.mockClear();

    await command('LTSCALE');
    expect(hist(1)).toBe('LTSCALE  Enter new linetype scale factor <1>:');
    await command('0');
    expect(hist(2)).toContain('positive number');
    expect(onChange).not.toHaveBeenCalled();

    await command('2.5');
    expect(ltScaleOf(project, FILE)).toBe(2.5);
    expect(onChange).toHaveBeenCalledTimes(1); // one undo step
    expect(project.cadLayerFile?.[FILE]?.ltScale).toBe(2.5);

    // Inline LTS alias, then reset to 1 clears stored override.
    await command('LTS 0.5');
    expect(ltScaleOf(project, FILE)).toBe(0.5);
    expect(onChange).toHaveBeenCalledTimes(2);

    await command('LTS 1');
    expect(ltScaleOf(project, FILE)).toBe(1);
    expect(project.cadLayerFile).toBeUndefined();
    expect(onChange).toHaveBeenCalledTimes(3);

    // Esc cancels an open prompt without changing project state.
    await command('COLOR');
    await act(async () => { window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true })); });
    expect(hist(1)).toBe('*Cancel*');
    expect(onChange).toHaveBeenCalledTimes(3);
  });

  it('LINETYPE L loads a .lin file in one undo step, updates existing objects on reload, lists in ?, dropdowns and layer manager', async () => {
    // Host with single-step undo history to verify one undo removes a load completely.
    const stack: Project[] = [villa];
    let undoFn: (() => void) | undefined;
    function UndoHost() {
      const cad = useCad(useCadDocs('p1'));
      const [idx, setIdx] = useState(0);
      const cur = stack[idx];
      project = cur;
      state = cad;
      undoFn = () => setIdx((i) => Math.max(0, i - 1));
      const sheetUi = useSheetUi();
      return (
        <CadPage
          cad={cad}
          project={cur}
          onChange={(next, msg) => {
            stack.splice(idx + 1, stack.length, next);
            setIdx(idx + 1);
            onChange(next, msg);
          }}
          onStatus={() => {}}
          sheetUi={sheetUi}
          draft={DRAFT_DEFAULTS}
        />
      );
    }
    act(() => root.render(<UndoHost />));
    await until(() => state.view?.file === FILE);

    const pickLin = async (name: string, content: string) => {
      const input = document.querySelector('input[aria-label="Linetype file"]') as HTMLInputElement;
      expect(input).not.toBeNull();
      const clickSpy = vi.spyOn(input, 'click').mockImplementation(() => {});
      await command('LINETYPE');
      await command('L');
      expect(clickSpy).toHaveBeenCalledTimes(1);
      clickSpy.mockRestore();
      const file = { name, size: content.length, text: async () => content } as unknown as File;
      Object.defineProperty(input, 'files', { configurable: true, value: [file] });
      await act(async () => { input.dispatchEvent(new Event('change', { bubbles: true })); });
    };

    const lin1 = [
      '; Made-up test linetypes',
      '*DASHED,Try to overwrite built-in',
      'A,20,-5',
      '*SITE_FENCE,Long dash dot',
      'A,10,-4,0,-4',
      '*COMPLEX_GAS,Text linetype',
      'A,10,-3,["GAS",STANDARD,S=2,R=0,X=-1,Y=-1],-3'
    ].join('\n');

    onChange.mockClear();
    await pickLin('site.lin', lin1);
    expect(onChange).toHaveBeenCalledTimes(1); // one undo step
    expect(project.cadLinetypes).toEqual([{ name: 'SITE_FENCE', description: 'Long dash dot', pattern: [10, -4, 0, -4] }]);
    expect(hist(1)).toContain('built-in kept: DASHED');
    expect(hist(1)).toContain('skipped text/shape: COMPLEX_GAS');

    // One undo removes the load cleanly.
    act(() => undoFn?.());
    expect(project.cadLinetypes).toBeUndefined();

    // Load again, verify ? lists it after built-ins, ribbonInfo exposes it, and LINETYPE sets it.
    await pickLin('site.lin', lin1);
    expect(project.cadLinetypes?.map((l) => l.name)).toEqual(['SITE_FENCE']);
    expect(state.ribbonInfo?.linetypes).toEqual(['SITE_FENCE']);

    await command('LT');
    await command('?');
    expect(hist(2)).toBe('LINETYPE  Available linetypes: ByLayer, Continuous, Dashed, Hidden, Center, Dot, Dash dot, Phantom, SITE_FENCE.');
    await command('site_fence');
    expect(newPropsOf(project, FILE).lt).toBe('SITE_FENCE');

    // Properties palette lists SITE_FENCE after the built-ins.
    const propSelect = document.querySelector('select[aria-label="Linetype of new objects"]') as HTMLSelectElement;
    expect(propSelect).not.toBeNull();
    expect([...propSelect.options].map((o) => o.textContent).slice(-1)).toEqual(['SITE_FENCE']);
    expect(propSelect.value).toBe('SITE_FENCE');

    // Layer manager palette lists SITE_FENCE after the built-ins.
    await command('LM');
    const layerLtBtn = document.querySelector('button[aria-label="LV-SKETCH linetype"]') as HTMLButtonElement;
    expect(layerLtBtn).not.toBeNull();
    act(() => layerLtBtn.click());
    const lb = document.querySelector('table[aria-label="Linetypes"]')!;
    expect([...lb.querySelectorAll('tbody tr td:first-child')].map((el) => el.textContent).slice(-1)).toEqual(['SITE_FENCE']);
    // It is in use as the new objects' linetype, so there is nothing for Delete unused to remove.
    expect([...document.querySelectorAll<HTMLButtonElement>('button')].find((b) => b.textContent === 'Delete unused')!.disabled).toBe(true);
    act(() => { [...document.querySelectorAll<HTMLButtonElement>('[aria-label="Select linetype"] button')].find((b) => b.textContent === 'Cancel')!.click(); });

    // Draw a line using SITE_FENCE, then reload site.lin with an updated pattern: the already-drawn object's effective pattern updates.
    const { sketchOf } = await import('../../model/cadSketch');
    const { effective } = await import('../../model/cadLayerStyle');
    await command('LINE');
    await command('0,0');
    await command('5000,0');
    await command('');
    expect(sketchOf(project, FILE)).toHaveLength(1);
    expect(sketchOf(project, FILE)[0].lt).toBe('SITE_FENCE');
    expect(effective(sketchOf(project, FILE)[0], {}, project.cadLinetypes).dash).toEqual([10, 4, 0.5, 4]);
    const lin2 = '*SITE_FENCE,Updated pattern\nA,16,-6\n';
    await pickLin('site.lin', lin2);
    expect(project.cadLinetypes).toEqual([{ name: 'SITE_FENCE', description: 'Updated pattern', pattern: [16, -6] }]);
    expect(sketchOf(project, FILE)[0].lt).toBe('SITE_FENCE');
    expect(effective(sketchOf(project, FILE)[0], {}, project.cadLinetypes).dash).toEqual([16, 6]);
  });
});

describe('LAYERSTATE', () => {
  it('opens the layer palette with its Layer states list, by either name', async () => {
    await openSample();
    const list = () => document.querySelector('[role="dialog"][aria-label="Layer states manager"]');
    await command('LAS');
    await until(() => !!list());
    await command('LM');
    expect(list()).toBeNull();
    await command('LM');
    expect(document.querySelector('.cad-lp-head')).not.toBeNull();
    expect(list()).toBeNull();
    await command('LAYERSTATE');
    await until(() => !!list());
  });
});
