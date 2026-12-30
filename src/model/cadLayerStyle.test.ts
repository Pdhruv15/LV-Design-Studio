import { describe, expect, it } from 'vitest';
import { sampleProject } from '../data/sampleProject';
import { clampTransparency, drawnLayers, effective, layersOut, layerStylesOf, LINETYPES, linetypeIdOf, linetypeOptions, matchedProps, styleOf, transparencyAlpha, withLayerStyle, withProps } from './cadLayerStyle';
import { applyLayerPatch } from './cadLayerState';
import type { CustomLinetype } from './cadLinetypes';
import type { Project, SketchItem } from '../types';

const p: Project = { ...sampleProject, cadLayerStyle: undefined };
const line: SketchItem = { id: 'S1', kind: 'line', layer: 'LV-SKETCH', pts: [[0, 0], [1, 0]] };

describe('layer manager styles', () => {
  it('a layer\'s style is kept per drawing file; blank fields drop out, an empty style is removed', () => {
    const a = withLayerStyle(p, 'Plan.DWG', 'LV-SKETCH', { color: '#ff3b30', lt: 'dashed', lw: 0.35 });
    expect(layerStylesOf(a, 'plan.dwg')).toEqual({ 'LV-SKETCH': { color: '#ff3b30', lt: 'dashed', lw: 0.35 } });
    expect(styleOf(layerStylesOf(a, 'plan.dwg'), 'lv-sketch').lt).toBe('dashed');
    const b = withLayerStyle(a, 'plan.dwg', 'lv-sketch', { color: undefined, lock: true });
    expect(layerStylesOf(b, 'plan.dwg')).toEqual({ 'lv-sketch': { lt: 'dashed', lw: 0.35, lock: true } });
    const c = withLayerStyle(b, 'plan.dwg', 'LV-SKETCH', { lt: undefined, lw: undefined, lock: false });
    expect(c.cadLayerStyle).toBeUndefined();
  });

  it('an object shows with its own colour, linetype, lineweight, transparency and ltScale, else its layer\'s', () => {
    const styles = { 'LV-SKETCH': { color: '#34c759', lt: 'center' as const, lw: 0.5, lock: true, transparency: 40 } };
    expect(effective(line, styles)).toEqual({ color: '#34c759', dash: LINETYPES.center.dash, lw: 0.5, hidden: false, lock: true, transparency: 40, ltScale: 1 });
    const own = withProps(line, { color: '#ff3b30', lt: 'dot', lw: 0.18, transparency: 0, ltScale: 2 });
    expect(effective(own, styles)).toMatchObject({ color: '#ff3b30', dash: LINETYPES.dot.dash, lw: 0.18, transparency: 0, ltScale: 2 });
    expect(withProps(own, { color: undefined, lt: undefined, transparency: undefined, ltScale: 1 })).toEqual({ ...line, lw: 0.18 }); // back to ByLayer / default
    expect(effective(line, {})).toEqual({ color: undefined, dash: [], lw: 0, hidden: false, lock: false, transparency: 0, ltScale: 1 });
    expect([clampTransparency(-5), clampTransparency(120), transparencyAlpha(0), transparencyAlpha(50), transparencyAlpha(90)]).toEqual([0, 90, 1, 0.5, 0.1]);
  });

  it('layer transparency (0-90), description and newVpFreeze drop when cleared', () => {
    const a = withLayerStyle(p, 'Plan.DWG', 'LV-SKETCH', { transparency: 120, description: '  Lighting overlay  ', newVpFreeze: true });
    expect(layerStylesOf(a, 'plan.dwg')['LV-SKETCH']).toEqual({ transparency: 90, description: 'Lighting overlay', newVpFreeze: true });
    const b = withLayerStyle(a, 'Plan.DWG', 'LV-SKETCH', { transparency: 0, description: '   ', newVpFreeze: false });
    expect(b.cadLayerStyle).toBeUndefined();
  });

  it('match properties copies layer and properties; a tray keeps its own layer', () => {
    const from: SketchItem = { ...line, id: 'S2', layer: 'LV-ANNO', color: '#0a84ff', lt: 'hidden', lw: 0.25, transparency: 30, ltScale: 1.5 };
    expect(matchedProps(from, line)).toEqual({ ...line, layer: 'LV-ANNO', color: '#0a84ff', lt: 'hidden', lw: 0.25, transparency: 30, ltScale: 1.5 });
    const tray: SketchItem = { ...line, id: 'T1', kind: 'pline', layer: 'E-TRAY', tray: { widthMm: 300 } };
    expect(matchedProps(from, tray)).toMatchObject({ layer: 'E-TRAY', lt: 'hidden' });
    expect(drawnLayers([tray, line])).toEqual(['E-TRAY', 'LV-SKETCH', 'LV-ANNO', 'LV-HATCH']);
  });
});

describe('match properties on hatches', () => {
  const h = (x: Partial<SketchItem['hatch'] & object> = {}): SketchItem => ({ id: 'H', kind: 'pline', layer: 'LV-HATCH', closed: true, pts: [[0, 0], [1, 0], [1, 1]], hatch: { pattern: 'ansi31', scale: 3, angle: 0, ...x }, holes: [[[0.1, 0.1], [0.2, 0.1], [0.2, 0.2]]], assoc: ['S1', 'S2'] });
  it('a hatch to a hatch also takes the pattern, spacing, angle and custom pattern; not its origin, islands or sources', () => {
    const from = h({ pattern: 'brick', scale: 5, angle: 30 }), to = { ...h({ origin: [4, 4] }), id: 'T', pts: [[5, 5], [6, 5], [6, 6]] as [number, number][], holes: undefined, assoc: undefined };
    const out = matchedProps(from, to);
    expect(out.hatch).toEqual({ pattern: 'brick', scale: 5, angle: 30, origin: [4, 4] });
    expect(out.holes).toBeUndefined();
    expect(out.assoc).toBeUndefined();
    const custom = { name: 'MYGRID', lines: [{ angle: 0, base: [0, 0] as [number, number], offset: [0, 1] as [number, number], dashes: [] }] };
    expect(matchedProps(h({ pattern: 'MYGRID', custom }), to).hatch!.custom).toEqual(custom);
    expect(matchedProps(from, { ...to, hatch: { ...to.hatch!, custom } }).hatch!.custom).toBeUndefined();
    // A line takes only the usual four.
    expect(matchedProps(from, line).hatch).toBeUndefined();
  });
});

describe('loaded .lin linetypes in styles, effective, matching and lookup', () => {
  const loaded: CustomLinetype[] = [
    { name: 'BORDER_A', pattern: [12, -3, 12, -3, 0, -3] },
    { name: 'DASHED2', pattern: [3, -1.5] }
  ];

  it('resolves loaded linetypes on objects and layers, updates immediately on reload, and clears stale ltName on edit', () => {
    const styles = { 'LV-SKETCH': { lt: 'BORDER_A' } };
    expect(effective(line, styles, loaded).dash).toEqual([12, 3, 12, 3, 0.5, 3]);
    const own = withProps({ ...line, ltName: 'OLD_DWG_LT' }, { lt: 'BORDER_A' });
    expect(own.ltName).toBeUndefined();
    expect(effective(own, {}, loaded).dash).toEqual([12, 3, 12, 3, 0.5, 3]);

    // Reloading BORDER_A with a new pattern changes objects already referencing it.
    const reloaded: CustomLinetype[] = [{ name: 'BORDER_A', pattern: [20, -5] }];
    expect(effective(own, {}, reloaded).dash).toEqual([20, 5]);
    expect(effective(line, styles, reloaded).dash).toEqual([20, 5]);

    // Matching copies the loaded linetype and clears stale ltName on target.
    expect(matchedProps(own, { ...line, id: 'S2', ltName: 'OTHER' })).toMatchObject({ lt: 'BORDER_A' });
    expect(matchedProps(own, { ...line, id: 'S2', ltName: 'OTHER' }).ltName).toBeUndefined();

    // Exact built-in wins, then exact loaded (before family fallback), then built-in family fallback.
    expect(linetypeIdOf('DASHED', loaded)).toBe('dashed');
    expect(linetypeIdOf('dashed2', loaded)).toBe('DASHED2');
    expect(linetypeIdOf('border_a', loaded)).toBe('BORDER_A');
    expect(linetypeIdOf('DASHED2')).toBe('dashed');
    expect(linetypeOptions(loaded).map((o) => o.label).slice(-2)).toEqual(['BORDER_A', 'DASHED2']);
  });
});

describe('layersOut: layer settings sent on Save / Save As and WBLOCK', () => {
  const F = 'Plan.DWG';
  const loaded: CustomLinetype[] = [{ name: 'BORDER_A', pattern: [12, -3, 0, -3] }];

  it('emits all 7 settings for styled drawn layers with layer "0" and scales linetype patterns', () => {
    let q = withLayerStyle(p, F, 'LV-SKETCH', { color: '#ff3b30', lt: 'dashed', lw: 0.35, hidden: true, freeze: true, lock: true, noPrint: true });
    q = withLayerStyle(q, F, 'E-CUSTOM', { color: 'idx:3', lt: 'BORDER_A', lw: 0.18 });
    q = { ...q, cadLinetypes: loaded };
    const out = layersOut(q, 'plan.dwg', {
      shapes: [
        { layer: 'LV-SKETCH', kind: 'line' },
        { layer: '', kind: 'blockdef', items: [{ layer: 'E-CUSTOM', kind: 'circle' }] },
        { layer: 'LV-PLAIN', kind: 'line' },
        { layer: '', kind: 'pointstyle' },
        { layer: '0', kind: 'group' }
      ],
      metresPerUnit: 0.001,
      ltScale: 2
    });
    expect(out).toEqual([
      { layer: '0', kind: 'layer', pts: [], name: 'LV-SKETCH', color: '#ff3b30', lt: 'DASHED', ltdash: [1200, -600], lw: 35, on: false, freeze: true, lock: true, plot: false },
      { layer: '0', kind: 'layer', pts: [], name: 'E-CUSTOM', color: 'idx:3', lt: 'BORDER_A', ltdash: [2400, -600, 0, -600], lw: 18 }
    ]);
  });

  it('for opened-drawing layers, sends only explicitly changed properties and omits untouched layers', () => {
    let q = applyLayerPatch(p, F, [{ name: 'A-WALL', group: 'arch', drawingOn: true }], { color: 'idx:8', lock: true });
    q = applyLayerPatch(q, F, [{ name: 'A-HID', group: 'arch', drawingOn: false }], { on: true });
    q = applyLayerPatch(q, F, [{ name: 'A-OFF', group: 'arch', drawingOn: true }], { on: false });
    q = withLayerStyle(q, F, 'E-LV-POINTS', { color: 'idx:1', noPrint: true });
    q = withLayerStyle(q, F, 'UNUSED-LAYER', { color: '#0a84ff' });

    const out = layersOut(q, F, {
      drawingLayers: ['0', 'A-WALL', 'A-HID', 'A-OFF', 'A-KEEP'],
      shapes: [{ layer: 'a-wall', kind: 'line' }],
      devices: [{ layer: 'E-LV-POINTS' }],
      metresPerUnit: 0.001
    });
    expect(out).toEqual([
      { layer: '0', kind: 'layer', pts: [], name: 'A-WALL', color: 'idx:8', lock: true },
      { layer: '0', kind: 'layer', pts: [], name: 'A-HID', on: true },
      { layer: '0', kind: 'layer', pts: [], name: 'A-OFF', on: false },
      { layer: '0', kind: 'layer', pts: [], name: 'E-LV-POINTS', color: 'idx:1', plot: false }
    ]);
    // Untouched A-KEEP and unrelated UNUSED-LAYER are omitted; partial overrides carry no unset keys.
    expect(out.find((l) => l.name === 'A-WALL')).not.toHaveProperty('on');
    expect(out.find((l) => l.name === 'A-WALL')).not.toHaveProperty('lt');
    expect(out.find((l) => l.name === 'A-WALL')).not.toHaveProperty('lw');
    expect(out.find((l) => l.name === 'A-WALL')).not.toHaveProperty('plot');
  });

  it('for WBLOCK (no drawingLayers), sends only layers referenced by the selected shapes, inserts and devices', () => {
    let q = withLayerStyle(p, F, 'LV-SKETCH', { color: '#ff3b30', lw: 0.25 });
    q = withLayerStyle(q, F, 'E-ATT', { color: 'idx:2' });
    q = withLayerStyle(q, F, 'E-OTHER', { color: '#0a84ff' });
    q = applyLayerPatch(q, F, [{ name: 'A-WALL', group: 'arch', drawingOn: true }], { on: false, color: 'idx:8' });

    const out = layersOut(q, F, {
      shapes: [{ layer: 'LV-SKETCH', kind: 'insert', atts: [{ layer: 'E-ATT' }] }],
      metresPerUnit: 0.001
    });
    expect(out).toEqual([
      { layer: '0', kind: 'layer', pts: [], name: 'LV-SKETCH', color: '#ff3b30', lw: 25 },
      { layer: '0', kind: 'layer', pts: [], name: 'E-ATT', color: 'idx:2' }
    ]);
  });

  it('emits layer transparency and description when set', () => {
    const q = withLayerStyle(p, F, 'E-OVL', { transparency: 50, description: 'Overlay grid' });
    const out = layersOut(q, F, { shapes: [{ layer: 'E-OVL', kind: 'line' }], metresPerUnit: 0.001 });
    expect(out).toEqual([{ layer: '0', kind: 'layer', pts: [], name: 'E-OVL', transparency: 50, description: 'Overlay grid' }]);
  });
});
