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
  ...sampleProject, id: 'p-dtable', cadPlanLinks: undefined,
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
  const cad = useCad(useCadDocs('p-dtable'));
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

describe('Design CAD: Project-data tables (TABLE, DTABLE, TABLEUPDATE)', () => {
  it('DTABLE places a DB load summary table via typed coordinates and TABLEUPDATE refreshes it', async () => {
    const start: Project = { ...baseVilla, cadSketch: [{ file: FILE, items: [] }] };
    project = start;
    await act(async () => { root.render(<Host start={start} />); });
    await until(() => state.view?.file === FILE);

    await command('DTABLE');
    await command('B');
    await command('10,20');

    expect(onChange).toHaveBeenCalledTimes(1);
    expect(onChange.mock.calls[0][1]).toContain('DTABLE  DB load summary');
    const items = sketchOf(project, FILE);
    expect(items.some((it) => it.dtable?.kind === 'boards')).toBe(true);
    expect(items.filter((it) => it.kind === 'text').map((it) => it.text)).toContain(start.boards[0].name);

    await command('TBU');
    expect(onChange).toHaveBeenCalledTimes(2);
    expect(onChange.mock.calls[1][1]).toContain('TABLEUPDATE  1 table updated');
  });
});
