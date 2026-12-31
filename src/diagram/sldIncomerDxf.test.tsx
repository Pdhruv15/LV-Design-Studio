// @vitest-environment jsdom
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import SystemDiagram from '../components/SystemDiagram';
import { evaluateProject } from '../calc/electrical';
import { sampleProject } from '../data/sampleProject';
import type { DxfPrimitive } from '../docs/dxf';
import { svgToDxf } from './exportSvg';

const svg = (body: string) => `<svg xmlns="http://www.w3.org/2000/svg">${body}</svg>`;
const lines = (items: DxfPrimitive[]) => items.flatMap((i) => (i.type === 'line' ? [[i.x1, i.y1, i.x2, i.y2]] : []));

describe('cables behind a symbol in the CAD export', () => {
  it('cuts a cable where the diagram hides it, and only a cable drawn before the patch', () => {
    const out = svgToDxf(svg('<line x1="50" y1="0" x2="50" y2="100" class="ln"/><rect x="48" y="40" width="4" height="24" class="bg-fill"/><line x1="50" y1="40" x2="43" y2="60" class="ln"/><line x1="80" y1="0" x2="80" y2="100" class="ln"/>'), 100);
    expect(lines(out)).toEqual([[50, 100, 50, 60], [50, 36, 50, 0], [50, 60, 43, 40], [80, 100, 80, 0]]);
  });

  it('leaves no cable across any non-automatic incomer of the diagram', () => {
    const project = { ...sampleProject, boards: sampleProject.boards.map((b) => ({ ...b, incomerDevice: 'MCCB-NA' as const })) };
    const host = document.createElement('div');
    host.innerHTML = renderToStaticMarkup(<SystemDiagram project={project} calcProject={project} results={evaluateProject(project)}
      selectedFeederId={null} selectedBoardId={null} onSelectFeeder={() => {}} onSelectBoard={() => {}} onDrawing={() => {}} />);
    const out = svgToDxf(host.querySelector('svg .acc')!.closest('svg')!.outerHTML, 2000);
    const devices = out.filter((i): i is Extract<DxfPrimitive, { type: 'insert' }> => i.type === 'insert' && /NONAUTO/.test(i.name));
    expect(devices.filter((d) => d.name === 'LV-NONAUTO-75')).toHaveLength(4);
    const cables = out.filter((i): i is Extract<DxfPrimitive, { type: 'line' }> => i.type === 'line' && i.layer === 'CABLE' && Math.abs(i.x1 - i.x2) < 0.01);
    // The legend's sample (another scale) has no cable through it.
    for (const d of devices.filter((x) => x.name === 'LV-NONAUTO-75')) {
      // The terminals are 12 units above and below the insertion point.
      const [lo, hi] = [d.y - 12, d.y + 12];
      const here = cables.filter((c) => Math.abs(c.x1 - d.x) < 0.01).map((c) => [Math.min(c.y1, c.y2), Math.max(c.y1, c.y2)]);
      expect(here.filter(([a, b]) => a < hi - 0.01 && b > lo + 0.01)).toEqual([]);
      expect(here.some(([a]) => Math.abs(a - hi) < 0.01)).toBe(true);
      expect(here.some(([, b]) => Math.abs(b - lo) < 0.01)).toBe(true);
    }
  });
});
