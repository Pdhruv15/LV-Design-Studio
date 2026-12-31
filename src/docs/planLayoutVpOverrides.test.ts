import { describe, expect, it } from 'vitest';
import { sampleProject } from '../data/sampleProject';
import { layoutDesign, layoutPlotSvg } from './layoutPlot';
import { asFileLayout, type DrawingLayout } from '../model/drawingLayouts';
import type { CadView } from '../engines/cad/cadEngine';
import type { Project } from '../types';

const F = 'GF.dwg';

function sampleModel(): Pick<CadView, 'segs' | 'segLayers' | 'info'> {
  return {
    segs: new Float32Array([0, 0, 1000, 0, 0, 500, 1000, 500]),
    segLayers: new Uint16Array([0, 1]),
    info: {
      format: 'DXF',
      units: 4,
      origin: [0, 0],
      extents: [0, 0, 1000, 500],
      layers: [
        { name: 'A-WALL', rgb: 0x808080, on: true, count: 1 },
        { name: 'A-FURN', rgb: 0x505050, on: true, count: 1 }
      ],
      texts: [],
      segments: 2,
      snaps: 0,
      truncated: false,
      linetypes: [[]],
      fills: []
    }
  };
}

describe('viewport layer overrides in screen and plot output', () => {
  const project: Project = {
    ...sampleProject,
    cadSketch: [{
      file: F,
      items: [
        { id: 'S1', kind: 'line', layer: 'E-LIGHT', pts: [[0, 0], [1000, 0]] },
        { id: 'S2', kind: 'line', layer: 'E-POWER', pts: [[0, 200], [1000, 200]] }
      ]
    }]
  };

  const dwgLayout: DrawingLayout = {
    name: 'Layout1',
    paper: [420, 297],
    viewports: [{
      x: 10, y: 10, w: 400, h: 277, cx: 500, cy: 250, vh: 2000,
      frozen: ['E-POWER', 'A-FURN'],
      layerOverrides: {
        'E-LIGHT': { color: '#ff0000', lt: 'dashed', lw: 0.5, transparency: 50 },
        'A-WALL': { color: '#00ff00', lt: 'hidden', lw: 0.35, transparency: 60 }
      }
    }]
  };
  const fileLayout = asFileLayout(dwgLayout, 1);

  it('screen layoutDesign applies VP freeze, VP colour, VP linetype, VP lineweight and VP transparency', () => {
    const [screenSvg] = layoutDesign(project, F, 4, fileLayout, undefined, true);
    expect(screenSvg).toContain('stroke="#ff0000"');
    expect(screenSvg).toContain('stroke-width="0.5"');
    expect(screenSvg).toContain('stroke-dasharray="6 3"');
    expect(screenSvg).toContain('opacity="0.5"');
    // E-POWER is VP-frozen: only one line path emitted
    expect((screenSvg.match(/<path /g) ?? []).length).toBe(1);
  });

  it('plot layoutDesign and layoutPlotSvg apply VP freeze, linetype and lineweight but stay black-and-white with no transparency', () => {
    const [plotDesignSvg] = layoutDesign(project, F, 4, fileLayout, undefined, false);
    expect(plotDesignSvg).toContain('stroke="#000"');
    expect(plotDesignSvg).not.toContain('#ff0000');
    expect(plotDesignSvg).not.toContain('opacity=');
    expect(plotDesignSvg).toContain('stroke-width="0.5"');
    expect(plotDesignSvg).toContain('stroke-dasharray="6 3"');
    expect((plotDesignSvg.match(/<path /g) ?? []).length).toBe(1);

    const { svg } = layoutPlotSvg(fileLayout, sampleModel(), { design: [plotDesignSvg] });
    // A-WALL has VP hidden linetype and 0.35 lineweight, still black-and-white, no opacity; A-FURN is VP-frozen
    expect(svg).toContain('stroke="#000" stroke-width="0.35" stroke-dasharray="3 1.5"');
    expect(svg).not.toContain('#00ff00');
    expect(svg).not.toContain('opacity=');
  });
});
