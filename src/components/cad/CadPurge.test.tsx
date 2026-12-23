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
import { withBlockDef } from '../../model/cadBlocks';
import { withNewLayer } from '../../model/cadLayerState';
import { STANDARD_TEXT } from '../../model/cadStyles';
import { DRAFT_DEFAULTS } from '../../model/cadDraft';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
class Stub { moveTo() {} lineTo() {} closePath() {} observe() {} disconnect() {} }
Object.assign(globalThis, { Path2D: Stub, ResizeObserver: Stub });
HTMLCanvasElement.prototype.getContext = (() => null) as unknown as HTMLCanvasElement['getContext'];

const root0 = path.resolve(__dirname, '../../..');
const bytes = (rel: string) => new Uint8Array(readFileSync(path.join(root0, rel)));
const FILE = 'sample-villa-gf.dxf';
const baseVilla: Project = {
  ...sampleProject, id: 'p-purge', cadPlanLinks: undefined,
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
  const cad = useCad(useCadDocs('p-purge'));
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
const clickBtn = async (text: string, inside: ParentNode = document) => {
  const btn = [...inside.querySelectorAll('button')].find((b) => b.textContent?.trim() === text);
  expect(btn, `button "${text}"`).toBeTruthy();
  await act(async () => { btn!.click(); });
};

function projectWithUnused(): Project {
  const ln: SketchItem = { id: 'B1', kind: 'line', layer: '0', pts: [[0, 0], [1, 0]] };
  let p = baseVilla;
  p = withBlockDef(p, FILE, { name: 'CHILD_BLK', items: [ln] });
  p = withBlockDef(p, FILE, { name: 'PARENT_BLK', items: [{ id: 'B2', kind: 'insert', layer: '0', pts: [[0, 0]], block: 'CHILD_BLK' }] });
  p = withNewLayer(p, FILE, 'TEMP-1');
  p = withNewLayer(p, FILE, 'TEMP-2');
  p = { ...p, cadTextStyles: { current: 'Standard', styles: [{ ...STANDARD_TEXT, name: 'OLD_TXT' }] } };
  return p;
}

describe('Design CAD: PURGE (S16)', () => {
  it('PU opens the Purge dialog, toggles nested items, purges checked items and supports Purge all in one undo step', async () => {
    const start = projectWithUnused();
    project = start;
    await act(async () => { root.render(<Host start={start} />); });
    await until(() => state.view?.file === FILE);

    await command('PU');
    const dlg = document.querySelector('[role="dialog"][aria-label="Purge"]')!;
    expect(dlg).toBeTruthy();
    // Nested is on by default: both PARENT_BLK and CHILD_BLK are listed.
    expect(dlg.textContent).toContain('PARENT_BLK');
    expect(dlg.textContent).toContain('CHILD_BLK');
    expect(dlg.textContent).toContain('TEMP-1');
    expect(dlg.textContent).toContain('OLD_TXT');

    // Turning off "Purge nested items" hides CHILD_BLK (referenced by PARENT_BLK).
    const nestedBox = dlg.querySelector('input[aria-label="Purge nested items"]') as HTMLInputElement;
    await act(async () => { nestedBox.click(); });
    expect(dlg.textContent).toContain('PARENT_BLK');
    expect(dlg.textContent).not.toContain('CHILD_BLK');

    // Check TEMP-1 and click Purge checked -> one undo step removing only TEMP-1.
    const l1 = dlg.querySelector('input[aria-label="Layers: TEMP-1"]') as HTMLInputElement;
    await act(async () => { l1.click(); });
    await clickBtn('Purge checked', dlg);
    expect(onChange).toHaveBeenCalledTimes(1);
    expect(onChange.mock.calls[0][1]).toContain('PURGE  1 layer removed');
    expect(project.cadLayerFile?.[FILE]?.layers).toEqual(['TEMP-2']);

    // Reopen PU and use Purge all with nested on (default) -> removes both blocks, TEMP-2 and OLD_TXT in one undo step.
    await command('PURGE');
    const dlg2 = document.querySelector('[role="dialog"][aria-label="Purge"]')!;
    await clickBtn('Purge all', dlg2);
    expect(onChange).toHaveBeenCalledTimes(2);
    expect(onChange.mock.calls[1][1]).toContain('2 blocks, 1 layer, 1 text style removed');
    expect(project.cadBlockDefs).toBeUndefined();
    expect(project.cadTextStyles).toBeUndefined();
  });

  it('Confirm each item lets the user accept or skip items individually before applying one undo step', async () => {
    const start = projectWithUnused();
    project = start;
    await act(async () => { root.render(<Host start={start} />); });
    await until(() => state.view?.file === FILE);

    await command('PU');
    const dlg = document.querySelector('[role="dialog"][aria-label="Purge"]')!;
    const confirmBox = dlg.querySelector('input[aria-label="Confirm each item"]') as HTMLInputElement;
    await act(async () => { confirmBox.click(); });
    const l1 = dlg.querySelector('input[aria-label="Layers: TEMP-1"]') as HTMLInputElement;
    const l2 = dlg.querySelector('input[aria-label="Layers: TEMP-2"]') as HTMLInputElement;
    await act(async () => { l1.click(); l2.click(); });
    await clickBtn('Purge checked', dlg);
    expect(dlg.textContent).toContain('Purge layer "TEMP-1"?');
    await clickBtn('Yes', dlg);
    expect(dlg.textContent).toContain('Purge layer "TEMP-2"?');
    await clickBtn('No', dlg);
    expect(onChange).toHaveBeenCalledTimes(1);
    expect(onChange.mock.calls[0][1]).toContain('PURGE  1 layer removed');
    expect(project.cadLayerFile?.[FILE]?.layers).toEqual(['TEMP-2']);
  });

  it('-PURGE runs the command-line workflow with category, wildcard and Yes/No confirmation', async () => {
    const start = projectWithUnused();
    project = start;
    await act(async () => { root.render(<Host start={start} />); });
    await until(() => state.view?.file === FILE);

    await command('-PURGE');
    await command('LA');
    await command('TEMP-1');
    await command('Y');
    expect(onChange).toHaveBeenCalledTimes(1);
    expect(onChange.mock.calls[0][1]).toContain('PURGE  1 layer removed');
    expect(project.cadLayerFile?.[FILE]?.layers).toEqual(['TEMP-2']);
  });
});
