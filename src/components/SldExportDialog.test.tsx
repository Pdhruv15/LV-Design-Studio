// @vitest-environment jsdom
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { flushSync } from 'react-dom';
import { createRoot, type Root } from 'react-dom/client';
import SldExportDialog from './SldExportDialog';
import SystemDiagram, { canvasDrawing } from './SystemDiagram';
import { evaluateProject } from '../calc/electrical';
import { cableRefsUsed } from '../model/cableRefs';
import { savePdf, saveText } from '../util/files';
import { network } from '../../tests/fixtures/networks';

vi.mock('../util/files', async (real) => ({ ...await real<typeof import('../util/files')>(), savePdf: vi.fn(async () => 'Saved'), saveText: vi.fn(async () => 'Saved') }));

const noop = () => {};
// With an id, as every real project has: the canvas opens zoomed in, once per project.
const project = { ...network(5, 'shallow'), id: 'zoomed' };
const results = evaluateProject(project);
const CIRCUIT = /class="fd[ "]/g;

describe('SLD Export dialog', () => {
  let host: HTMLDivElement, root: Root;
  /** The design canvas with the dialog open or closed, as in App.tsx. */
  const draw = (exporting: boolean) => flushSync(() => root.render(<>
    <SystemDiagram {...canvasDrawing(exporting)} project={project} calcProject={project} results={results} selectedFeederId={null} selectedBoardId={null}
      onSelectFeeder={noop} onSelectBoard={noop} onDrawing={noop} resizable fullScreen onToggleFullScreen={noop} />
    {exporting && <SldExportDialog project={project} onSave={noop} onStatus={noop} onClose={noop} />}
  </>));
  const circuitsDrawn = () => host.querySelectorAll('.sysdiag > svg .fd').length;

  beforeEach(() => {
    vi.stubGlobal('ResizeObserver', class { observe() {} unobserve() {} disconnect() {} });
    vi.stubGlobal('SVGTextElement', class {}); // not in jsdom
    vi.spyOn(Element.prototype, 'clientWidth', 'get').mockReturnValue(1400);
    vi.spyOn(Element.prototype, 'clientHeight', 'get').mockReturnValue(800);
    vi.mocked(savePdf).mockClear();
    vi.mocked(saveText).mockClear();
    host = document.createElement('div');
    document.body.appendChild(host);
    root = createRoot(host);
    draw(false);
  });
  afterEach(() => {
    root.unmount();
    host.remove();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it('draws only what is in view until the dialog opens, and again once it closes', () => {
    expect(host.querySelector('.sysdiag > svg')!.getAttribute('viewBox')).toMatch(/ 1400 800$/);
    expect(circuitsDrawn()).toBeLessThan(project.feeders.length);
    draw(true);
    expect(circuitsDrawn()).toBe(project.feeders.length);
    draw(false);
    expect(circuitsDrawn()).toBeLessThan(project.feeders.length);
  });

  it.each([['SVG', saveText], ['PDF A3', savePdf]])('exports the whole drawing as %s when the canvas is zoomed in', async (label, save) => {
    draw(true);
    [...document.querySelectorAll('button')].find((b) => b.textContent === label)!.click();
    await vi.waitFor(() => expect(save).toHaveBeenCalled());
    const out = String(vi.mocked(save).mock.calls[0][1]);
    expect(out.match(CIRCUIT)).toHaveLength(project.feeders.length);
    for (const b of project.boards) expect(out).toContain(`>${b.id}<`);
  });

  it('exports PDF sheets with CSS page size and self-numbering so A4 keeps zero margins', async () => {
    draw(true);
    const select = document.querySelector<HTMLSelectElement>('select')!;
    flushSync(() => {
      Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, 'value')!.set!.call(select, 'A4');
      select.dispatchEvent(new Event('change', { bubbles: true }));
    });
    [...document.querySelectorAll('button')].find((b) => b.textContent === 'PDF A4')!.click();
    await vi.waitFor(() => expect(savePdf).toHaveBeenCalled());
    expect(vi.mocked(savePdf).mock.calls[0][1]).toContain('@page { size: 297mm 210mm; margin: 0; }');
    expect(vi.mocked(savePdf).mock.calls[0][2]).toEqual({ cssPages: true, selfNumbered: true });
  });

  it('includes the CABLE SCHEDULE table in single-SLD PDF when cable reference numbers are active', async () => {
    const refProject = { ...project, drawing: { ...project.drawing, cableLabels: 'ref' as const } };
    const refs = cableRefsUsed(refProject);
    expect(refs.length).toBeGreaterThan(0);
    flushSync(() => root.render(<>
      <SystemDiagram {...canvasDrawing(true)} project={refProject} calcProject={refProject} results={results} selectedFeederId={null} selectedBoardId={null}
        onSelectFeeder={noop} onSelectBoard={noop} onDrawing={noop} resizable fullScreen onToggleFullScreen={noop} />
      <SldExportDialog project={refProject} onSave={noop} onStatus={noop} onClose={noop} />
    </>));
    [...document.querySelectorAll('button')].find((b) => b.textContent === 'PDF A3')!.click();
    await vi.waitFor(() => expect(savePdf).toHaveBeenCalled());
    const html = String(vi.mocked(savePdf).mock.calls[0][1]);
    expect(html).toContain('CABLE SCHEDULE');
    for (const c of refs) expect(html).toContain(`<span>${c.ref}</span>`);

    // Without cableLabels: 'ref', single-SLD PDF keeps no cable schedule column.
    vi.mocked(savePdf).mockClear();
    draw(false);
    draw(true);
    [...document.querySelectorAll('button')].find((b) => b.textContent === 'PDF A3')!.click();
    await vi.waitFor(() => expect(savePdf).toHaveBeenCalled());
    expect(String(vi.mocked(savePdf).mock.calls[0][1])).not.toContain('CABLE SCHEDULE');
  });

  it('is how the App draws its canvas', () => {
    expect(readFileSync(path.resolve(__dirname, '../App.tsx'), 'utf8')).toContain('{...canvasDrawing(showExport)}');
  });
});
