import { describe, expect, it } from 'vitest';
import { attDispLabel, attDispPrompt, basePrompt, formatBaseCoord, parseAttDispInput } from './cadBaseAttdisp';
import { attDispOf, drawingBaseOf, drawingBaseOverrideOf, withAttDisp, withDrawingBase } from '../../model/cadLayerState';
import { defFromGeometry } from '../../model/cadBlockLibrary';
import { expandAll, expandInsert, type CadBlockDef } from '../../model/cadBlocks';
import { gripMoved, gripsOf } from '../../model/cadEdit';
import { keepRefGeometry, placeRef, placeRefExtras, printedRefs, dropRefGeometry, type CadRef, type RefGeometry } from '../../model/cadRefs';
import { insBaseOut } from '../../model/cadSketch';
import { layoutPlotSvg } from '../../docs/layoutPlot';
import { fileDesignOf, fileDesignSvg } from '../../docs/planLayout';
import { sampleProject } from '../../data/sampleProject';
import type { Project, SketchItem } from '../../types';
import { donutItem } from './cadDonut';

describe('BASE and ATTDISP pure helpers and storage', () => {
  it('formats BASE prompt and stores per-drawing base point in cadLayerFile', () => {
    expect(formatBaseCoord(-0)).toBe('0');
    expect(basePrompt([0, 0])).toBe('BASE  Enter base point <0,0>:');
    expect(basePrompt([125.5, -40])).toBe('BASE  Enter base point <125.5,-40>:');

    const baseProject = { ...sampleProject, cadLayerFile: undefined } as Project;
    expect(drawingBaseOf(baseProject, 'gf.dxf')).toEqual([0, 0]);
    expect(drawingBaseOf(baseProject, 'gf.dxf', [10, 20])).toEqual([10, 20]);
    expect(drawingBaseOverrideOf(baseProject, 'gf.dxf')).toBeUndefined();

    const p1 = withDrawingBase(baseProject, 'gf.dxf', [100, 250]);
    expect(drawingBaseOf(p1, 'GF.DXF')).toEqual([100, 250]);
    expect(drawingBaseOverrideOf(p1, 'gf.dxf')).toEqual([100, 250]);
    expect(insBaseOut([100, 250])).toEqual({ layer: '', kind: 'insbase', pts: [[100, 250]] });

    // Setting back to fallback clears the override cleanly.
    const p2 = withDrawingBase(p1, 'gf.dxf', [0, 0]);
    expect(drawingBaseOverrideOf(p2, 'gf.dxf')).toBeUndefined();
    expect(p2.cadLayerFile).toBeUndefined();
  });

  it('defFromGeometry and reference placement honour drawing base points', () => {
    const g: RefGeometry = {
      file: 'sym.dxf',
      units: 4,
      base: [100, 50],
      segs: Float64Array.from([100, 50, 140, 50]),
      segLayers: Uint16Array.from([0]),
      layers: [{ name: '0', rgb: 0xff000007 }],
      texts: [{ x: 110, y: 60, h: 10, rot: 0, s: 'DB', layer: 0 }],
      fills: [{ layer: 0, solid: true, loops: [[[100, 50], [120, 50], [120, 70], [100, 70]]], lines: [] }]
    };

    // Block library import shifts geometry by -g.base (or project override when given).
    const def = defFromGeometry('SYM', g);
    expect(def.items[0].pts).toEqual([[0, 0], [40, 0]]);
    expect(def.items[1].pts).toEqual([[10, 10]]);
    expect(def.items[2].pts).toEqual([[0, 0], [20, 0], [20, 20], [0, 20]]);

    const defOverride = defFromGeometry('SYM', g, [120, 50]);
    expect(defOverride.items[0].pts).toEqual([[-20, 0], [20, 0]]);

    // Reference placement shifts geometry by -base before scale, rotate and translate.
    const ref: CadRef = { name: 'SYM', file: 'sym.dxf', type: 'overlay', at: [500, 300], scale: 2, rot: 0, fade: 50, print: true };
    const placed = placeRef(g, ref);
    expect([...placed.segs]).toEqual([500, 300, 580, 300]);
    const extras = placeRefExtras(g, ref);
    expect(extras.texts[0]).toMatchObject({ x: 520, y: 320 });
    expect(extras.fills[0].loops[0][0]).toEqual([500, 300]);

    // Project base override beats cached file base on printedRefs too.
    keepRefGeometry(g);
    try {
      const p = withDrawingBase({ ...sampleProject, cadRefs: { 'host.dxf': [ref] } } as Project, 'sym.dxf', [110, 50]);
      const pr = printedRefs(p, 'host.dxf', 1);
      expect([...pr[0].segs!]).toEqual([480, 300, 560, 300]);
    } finally {
      dropRefGeometry('sym.dxf');
    }
  });

  it('parses ATTDISP options, stores per drawing and controls block attribute expansion & grips', () => {
    expect(attDispLabel('normal')).toBe('Normal');
    expect(attDispLabel('on')).toBe('ON');
    expect(attDispLabel('off')).toBe('OFF');
    expect(attDispPrompt('normal')).toBe('ATTDISP  Enter attribute visibility setting [Normal/ON/OFF] <Normal>:');
    expect(parseAttDispInput('n')).toBe('normal');
    expect(parseAttDispInput('NORMAL')).toBe('normal');
    expect(parseAttDispInput('on')).toBe('on');
    expect(parseAttDispInput('off')).toBe('off');
    expect(parseAttDispInput('of')).toBe('off');
    expect(parseAttDispInput('maybe')).toBeUndefined();

    const p0 = { ...sampleProject, cadLayerFile: undefined } as Project;
    expect(attDispOf(p0, 'gf.dxf')).toBe('normal');
    const pOn = withAttDisp(p0, 'gf.dxf', 'on');
    expect(attDispOf(pOn, 'GF.DXF')).toBe('on');
    const pOff = withAttDisp(pOn, 'gf.dxf', 'off');
    expect(attDispOf(pOff, 'gf.dxf')).toBe('off');
    const pNorm = withAttDisp(pOff, 'gf.dxf', 'normal');
    expect(attDispOf(pNorm, 'gf.dxf')).toBe('normal');
    expect(pNorm.cadLayerFile).toBeUndefined();

    const def: CadBlockDef = {
      name: 'FIX',
      items: [
        { id: 'c', kind: 'circle', layer: '0', pts: [[0, 0]], r: 50 },
        { id: 'a1', kind: 'attdef', layer: '0', pts: [[60, 0]], tag: 'CIRCUIT', text: 'L1', h: 20 },
        { id: 'a2', kind: 'attdef', layer: '0', pts: [[60, -30]], tag: 'WATTS', text: '36', h: 20, att: { invisible: true } }
      ]
    };
    const ins: SketchItem = { id: 'S1', kind: 'insert', layer: 'LV-SKETCH', pts: [[1000, 1000]], block: 'FIX', attrs: { CIRCUIT: 'DB1/R1', WATTS: '24' } };

    expect(expandInsert(ins, [def], 0, 'normal').filter((x) => x.kind === 'text').map((x) => x.text)).toEqual(['DB1/R1']);
    expect(expandInsert(ins, [def], 0, 'on').filter((x) => x.kind === 'text').map((x) => x.text)).toEqual(['DB1/R1', '24']);
    expect(expandAll([ins], [def], 'off').filter((x) => x.kind === 'text')).toEqual([]);

    expect(gripsOf(ins, [def], 'normal').map((g) => g.tag)).toEqual([undefined, 'CIRCUIT']);
    expect(gripsOf(ins, [def], 'on').map((g) => g.tag)).toEqual([undefined, 'CIRCUIT', 'WATTS']);
    expect(gripsOf(ins, [def], 'off').map((g) => g.tag)).toEqual([undefined]);
    const moved = gripMoved(ins, 2, [1080, 960], [def], 'on');
    expect(moved.attrAt?.WATTS?.at).toEqual([80, -40]);
  });

  it('printed plan sheets render opaque donuts solid black with scaled holes, and keep attributes Normal', () => {
    const def: CadBlockDef = {
      name: 'TAG',
      items: [
        { id: 'c', kind: 'circle', layer: '0', pts: [[0, 0]], r: 100 },
        { id: 'a1', kind: 'attdef', layer: '0', pts: [[150, 0]], tag: 'VIS', text: 'VISIBLE_TAG', h: 100 },
        { id: 'a2', kind: 'attdef', layer: '0', pts: [[150, -150]], tag: 'HID', text: 'HIDDEN_TAG', h: 100, att: { invisible: true } }
      ]
    };
    const ins: SketchItem = { id: 'S1', kind: 'insert', layer: 'LV-SKETCH', pts: [[5000, 5000]], block: 'TAG' };
    const ring: SketchItem = { id: 'S2', ...donutItem([3000, 3000], 100, 200, 'LV-SKETCH') };
    const plainSolid: SketchItem = { id: 'S3', kind: 'circle', layer: 'LV-HATCH', pts: [[7000, 3000]], r: 200, hatch: { pattern: 'solid', scale: 3, angle: 0 } };
    const p: Project = {
      ...sampleProject,
      building: { buildings: [{ id: 'B1', name: 'Main', levels: [{ id: 'L1', name: 'GF', kind: 'ground', heightM: 4 }] }], rooms: [] },
      cadPlans: [{ building: 'B1', level: 'L1', file: 'gf.dxf', units: 4 }],
      cadSketch: [{ file: 'gf.dxf', items: [ins, ring, plainSolid] }],
      cadBlockDefs: [{ file: 'gf.dxf', defs: [def] }],
      cadLayerFile: { 'gf.dxf': { attDisp: 'off' } }
    };
    const d = fileDesignOf(p, 'gf.dxf', 4, { building: 'B1', level: 'L1' })!;
    const svg = fileDesignSvg(p, d, [0, 0, 10000, 10000], (x) => x / 100, (y) => 100 - y / 100, 0.01, 'sh1');

    // Attributes stay Normal on printed sheets even when ATTDISP is OFF (and hidden stays hidden).
    expect(svg).toContain('VISIBLE_TAG');
    expect(svg).not.toContain('HIDDEN_TAG');

    // Opaque donut prints solid black (#000) with evenodd hole; ordinary solid hatch stays light grey (not #000).
    expect(svg).toContain('fill-rule="evenodd" fill="#000"');
    expect(svg).toMatch(/<circle[^>]+fill="#(?:[b-f][0-9a-f]){3}"/);
    // Hole coordinates are scaled from mm to metres (no giant unscaled 3000 mm SVG coords).
    expect(svg).not.toContain('3050');

    // Layout plot keeps invisible model attributes hidden (Normal).
    const plot = layoutPlotSvg(
      { name: 'L1', tab: 1, paper: [420, 297], margins: [5, 5, 5, 5], at: [0, 0], mm_per_unit: 1, viewports: [{ x: 10, y: 10, w: 200, h: 150, cx: 500, cy: 500, vh: 1000, locked: false, on: true }], origin: [0, 0], segs: new Float32Array(), segColors: new Uint32Array(), segLayers: new Uint16Array(), texts: [], layers: [] },
      {
        segs: new Float32Array(),
        segLayers: new Uint16Array(),
        info: {
          format: 'DXF', units: 4, origin: [0, 0], extents: [0, 0, 1000, 1000], layers: [{ name: '0', rgb: 0xff000007, on: true, count: 0 }],
          texts: [
            { x: 500, y: 500, h: 20, rot: 0, s: 'MODEL_VIS', layer: 0, rgb: 0xff000007, align: 0, att: true },
            { x: 500, y: 450, h: 20, rot: 0, s: 'MODEL_INV', layer: 0, rgb: 0xff000007, align: 0, att: true, inv: true }
          ],
          segments: 0, snaps: 0, truncated: false, linetypes: [[]], fills: []
        }
      }
    ).svg;
    expect(plot).toContain('MODEL_VIS');
    expect(plot).not.toContain('MODEL_INV');
  });
});
