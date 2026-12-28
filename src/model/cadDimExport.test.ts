import { describe, expect, it } from 'vitest';
import type { SketchItem } from '../types';
import { sampleProject } from '../data/sampleProject';
import { blockDefsOut, dimOf, shapesOut, type DimLook } from './cadSketch';
import { layersOut, withLayerStyle } from './cadLayerStyle';
import type { CadBlockDef } from './cadBlocks';

const look: DimLook = { arrow: 'closed', size: 250, off: 60, ext: 125, unit: 'mm', decimals: 0 };

describe('dimension pseudo-shapes for DXF/DWG save and WBLOCK', () => {
  it('emits linear, aligned, radius, diameter, angular and ordinate dimensions as kind "dim" with semantic points, style fields and exact block geometry', () => {
    const items: SketchItem[] = [
      { id: 'lin', kind: 'dim', layer: 'LV-DIM', dimStyle: 'LV 1:100', pts: [[0, 0], [4000, 1000], [2000, 2000]], dir: 0, h: 200, look, text: '<> mm', color: '#ff0000' },
      { id: 'ali', kind: 'dim', layer: 'LV-DIM', pts: [[0, 0], [3000, 4000], [0, 5000], [1200, 3200]], h: 200, rot: 0.25, look: { ...look, unit: 'm', decimals: 2, arrow: 'tick', trimZeros: true, comma: true, prefix: '≈', suffix: ' m' } },
      { id: 'rad', kind: 'dim', dimKind: 'radius', layer: 'LV-DIM', pts: [[1000, 1000], [1500, 1000], [1000, 1800]], h: 90, look: { ...look, unit: 'm', decimals: 2 } },
      { id: 'dia', kind: 'dim', dimKind: 'diameter', layer: 'LV-DIM', pts: [[1000, 1000], [1500, 1000], [1800, 1000]], h: 90, look: { ...look, unit: 'm', decimals: 2 }, text: 'TYP.' },
      { id: 'ang', kind: 'dim', dimKind: 'angular', layer: 'LV-DIM', pts: [[3000, 3000], [4000, 3000], [3000, 4000], [3300, 3300]], h: 90, look: { ...look, unit: 'm', decimals: 2 } },
      { id: 'ord', kind: 'dim', dimKind: 'ordinate', layer: 'LV-DIM', pts: [[-500, 2000], [-500, 3000], [0, 0]], dir: Math.PI / 2, h: 90, look: { ...look, unit: 'm', decimals: 2 } }
    ];

    const out = shapesOut(items, 0.001);
    expect(out.map((s) => [s.kind, s.dim?.form, s.id])).toEqual([
      ['dim', 'linear', 'lin'],
      ['dim', 'aligned', 'ali'],
      ['dim', 'radius', 'rad'],
      ['dim', 'diameter', 'dia'],
      ['dim', 'angular', 'ang'],
      ['dim', 'ordinate', 'ord']
    ]);

    // Linear: definition point lies on the dimension line above p2; override preserves <>; block text has resolved label.
    const [lin, ali, rad, dia, ang, ord] = out;
    expect(lin).toMatchObject({ layer: 'LV-DIM', name: 'LV 1:100', text: '<> mm', h: 200, color: '#ff0000' });
    expect(lin.pts).toEqual([[0, 0], [4000, 1000], [4000, 2000]]);
    expect(lin.dim).toMatchObject({ form: 'linear', dir: 0, measure: 4000, arrowSize: 250, off: 60, ext: 125, lfac: 1, decimals: 0 });
    expect(lin.items!.find((s) => s.kind === 'text')).toMatchObject({ text: '4000 mm', h: 200, just: 'C' });

    // Aligned: moved text sets textUser and textRot; tick sets tick=true; formatting maps to lfac/post/comma/trimZeros.
    expect(ali.name).toBe('Standard');
    expect(ali.text).toBeUndefined();
    expect(ali.dim).toMatchObject({ form: 'aligned', measure: 5000, textUser: true, textRot: 0.25, tick: true, lfac: 0.001, decimals: 2, trimZeros: true, comma: true, post: '≈<> m' });
    expect(ali.items!.filter((s) => s.kind === 'line')).toHaveLength(dimOf(items[1], 0.001).lines.length);

    // Radius: chord point q lies along the radial direction toward at (straight up from centre); leader = 800 - 500 = 300.
    expect(rad.pts[0]).toEqual([1000, 1000]);
    expect(rad.pts[1][0]).toBeCloseTo(1000, 6);
    expect(rad.pts[1][1]).toBeCloseTo(1500, 6);
    expect(rad.dim).toMatchObject({ form: 'radius', measure: 500, leader: 300, textUser: true });

    // Diameter: opposite chord points q2 and q span the circle; text override kept.
    expect(dia.pts).toEqual([[500, 1000], [1500, 1000]]);
    expect(dia.text).toBe('TYP.');
    expect(dia.dim).toMatchObject({ form: 'diameter', measure: 1000, leader: 300, textUser: true });

    // Angular: 4 points [vertex, p1, p2, arcAt], measure in radians, block contains the arc.
    expect(ang.pts).toEqual([[3000, 3000], [4000, 3000], [3000, 4000], [3300, 3300]]);
    expect(ang.dim!.measure).toBeCloseTo(Math.PI / 2, 9);
    expect(ang.items!.filter((s) => s.kind === 'arc')).toHaveLength(1);

    // Ordinate: negative value preserves its minus sign in the text override.
    expect(ord.pts).toEqual([[-500, 2000], [-500, 3000], [0, 0]]);
    expect(ord.text).toBe('-0.50');
    expect(ord.dim).toMatchObject({ form: 'ordinate', dir: Math.PI / 2, measure: 500 });
  });

  it('falls back to loose lines, arcs and text for arclen and jogged dimensions (unsupported in R12/WBLOCK and class-registered in DWG)', () => {
    const arclen: SketchItem = { id: 'al', kind: 'dim', dimKind: 'arclen', layer: 'LV-ANNO', pts: [[0, 0], [1000, 0], [0, 1000], [919.24, 919.24]], h: 90, look };
    const jogged: SketchItem = { id: 'jg', kind: 'dim', dimKind: 'jogged', layer: 'LV-ANNO', pts: [[0, 0], [500, 0], [900, 0], [200, 150]], h: 90, look };
    for (const it of [arclen, jogged]) {
      const out = shapesOut([it], 0.001);
      expect(out.some((s) => s.kind === 'dim'), it.id).toBe(false);
      expect(out.some((s) => s.kind === 'line'), it.id).toBe(true);
      expect(out.some((s) => s.kind === 'text'), it.id).toBe(true);
    }
  });

  it('keeps kind "dim" inside blockDefsOut and collects its layer in WBLOCK layersOut', () => {
    const dim: SketchItem = { id: 'd1', kind: 'dim', layer: 'LV-DIM', pts: [[0, 0], [2000, 0], [1000, 500]], h: 150, look };
    const blkDim: SketchItem = { id: 'd2', kind: 'dim', layer: 'E-DIM-BLK', pts: [[0, 0], [1000, 0], [500, 300]], h: 100, look };
    const def: CadBlockDef = { name: 'B1', items: [blkDim] };

    const shapes = [...shapesOut([dim], 0.001, [def]), ...blockDefsOut([def], 0.001)];
    expect(shapes[0].kind).toBe('dim');
    expect(shapes[1].items![0].kind).toBe('dim');

    let q = withLayerStyle(sampleProject, 'Plan.dwg', 'LV-DIM', { color: '#ff0000', lw: 0.25 });
    q = withLayerStyle(q, 'Plan.dwg', 'E-DIM-BLK', { color: 'idx:3' });
    const layers = layersOut(q, 'Plan.dwg', { shapes, metresPerUnit: 0.001 });
    expect(layers.map((l) => [l.name, l.color])).toEqual([
      ['LV-DIM', '#ff0000'],
      ['E-DIM-BLK', 'idx:3']
    ]);
  });
});
