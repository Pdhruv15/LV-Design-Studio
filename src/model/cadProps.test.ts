import { describe, expect, it } from 'vitest';
import {
  dimArrowRows, geometryRows, geomKind, hatchRows, isOrthoRect, kindChoices, kindLabel, parseTyped, propValue,
  sharedInsertAttrs, sharedValue, shownValue, textRows, withDimStyle, withHatchPattern, withInsertAttr, withProp,
  type PropDef
} from './cadProps';
import type { CadBlockDef } from './cadBlocks';
import type { SketchItem } from '../types';

const k = 0.001; // a drawing in mm
const line: SketchItem = { id: 'S1', kind: 'line', layer: 'LV-SKETCH', pts: [[1000, 2000], [5000, 2000]] };
const def = (key: PropDef['key']) => [
  ...geometryRows(geomKind(line), [line]),
  ...geometryRows('arc', []),
  ...geometryRows('tray', []),
  ...geometryRows('pline', []),
  ...textRows('text'),
  ...textRows('dim')
].find((d) => d.key === key)!;

describe('properties palette: geometry in metres and degrees', () => {
  it('a line: start, end, delta, length and angle; length and angle move its end', () => {
    expect(['sx', 'sy', 'ex', 'ey', 'dx', 'dy', 'len', 'ang'].map((key) => propValue(line, key as PropDef['key'], k))).toEqual([1, 2, 5, 2, 4, 0, 4, 0]);
    const longer = withProp(line, 'len', 6, k)!;
    expect(longer.pts[1][0]).toBeCloseTo(7000, 6);
    const up = withProp(line, 'ang', 90, k)!;
    expect(up.pts[1][0]).toBeCloseTo(1000, 6);
    expect(up.pts[1][1]).toBeCloseTo(6000, 6);
    expect(withProp(line, 'ex', 7.5, k)!.pts).toEqual([[1000, 2000], [7500, 2000]]);
    expect(withProp(line, 'len', 0, k)).toBeUndefined();
    // Connected lines: no typed length or angle.
    const zig: SketchItem = { ...line, pts: [[0, 0], [1000, 0], [1000, 1000]] };
    expect(geometryRows('line', [zig]).filter((d) => d.ro).map((d) => d.key)).toEqual(['dx', 'dy', 'len', 'ang']);
    expect(withProp(zig, 'len', 5, k)).toBeUndefined();
  });

  it('construction lines and rays show their base, through point and direction, but no finite length', () => {
    const xline: SketchItem = { ...line, id: 'XL', infinite: 'xline', pts: [[1000, 2000], [1000, 5000]] };
    const ray: SketchItem = { ...xline, id: 'R', infinite: 'ray' };
    expect([geomKind(xline), kindLabel(xline), geomKind(ray), kindLabel(ray)]).toEqual(['xline', 'Construction line', 'ray', 'Ray']);
    expect(geometryRows('xline', [xline]).map((d) => [d.key, d.label])).toEqual([
      ['sx', 'Base X'], ['sy', 'Base Y'], ['ex', 'Through X'], ['ey', 'Through Y'], ['ang', 'Angle']
    ]);
    expect(propValue(xline, 'ang', k)).toBe(90);
    expect(withProp(xline, 'len', 4, k)).toBeUndefined();
    expect(withProp(ray, 'ang', 0, k)!.pts).toEqual([[1000, 2000], [4000, 2000]]);
  });

  it('a circle and an arc: centre, radius, diameter, circumference, area, sweep, arc length and endpoints', () => {
    const circle: SketchItem = { id: 'C1', kind: 'circle', layer: 'LV-SKETCH', pts: [[1000, 2000]], r: 2000 };
    expect(propValue(circle, 'diam', k)).toBe(4);
    expect(propValue(circle, 'circ', k) as number).toBeCloseTo(4 * Math.PI, 6);
    expect(propValue(circle, 'area', k)).toBe('12.57 m²');
    expect(withProp(circle, 'diam', 6, k)!.r).toBeCloseTo(3000, 6);
    expect(withProp(circle, 'cx', 1.25, k)!.pts).toEqual([[1250, 2000]]);

    const arc: SketchItem = { id: 'A1', kind: 'arc', layer: 'LV-SKETCH', pts: [[0, 0]], r: 2000, a0: 0, a1: Math.PI / 2 };
    expect(propValue(arc, 'r', k)).toBe(2);
    expect(propValue(arc, 'a1', k)).toBeCloseTo(90, 9);
    expect(propValue(arc, 'sweep', k)).toBeCloseTo(90, 9);
    expect(propValue(arc, 'arclen', k) as number).toBeCloseTo(Math.PI, 6);
    expect(propValue(arc, 'asx', k) as number).toBeCloseTo(2, 6);
    expect(propValue(arc, 'asy', k) as number).toBeCloseTo(0, 6);
    expect(propValue(arc, 'aex', k) as number).toBeCloseTo(0, 6);
    expect(propValue(arc, 'aey', k) as number).toBeCloseTo(2, 6);
    expect(withProp(arc, 'a1', 180, k)!.a1).toBeCloseTo(Math.PI, 9);
    expect(withProp(arc, 'r', 3.5, k)!.r).toBeCloseTo(3500, 9);
    expect(withProp(arc, 'r', -1, k)).toBeUndefined();
  });

  it('a polyline: vertex, bulge, area, vertices, closed, and orthogonal rectangle width × height', () => {
    const pl: SketchItem = { id: 'P1', kind: 'pline', layer: 'LV-SKETCH', pts: [[0, 0], [3000, 0], [3000, 4000]] };
    expect([propValue(pl, 'vx', k, 1), propValue(pl, 'vy', k, 2), propValue(pl, 'len', k), propValue(pl, 'vcount', k)]).toEqual([3, 4, 7, '3']);
    expect(withProp(pl, 'vy', 1, k, 1)!.pts[1]).toEqual([3000, 1000]);
    const curved = withProp(pl, 'bulge', 0.5, k, 0)!;
    expect(curved.bulges).toEqual([0.5, 0, 0]);
    expect(propValue(curved, 'bulge', k, 0)).toBe(0.5);
    expect('bulges' in withProp(curved, 'bulge', 0, k, 0)!).toBe(false);
    // Open polyline: last vertex has no following segment.
    expect(withProp(pl, 'bulge', 0.5, k, 2)).toBeUndefined();

    const shut = withProp(pl, 'closed', 'Yes', k)!;
    expect(shut.closed).toBe(true);
    expect(propValue(shut, 'len', k)).toBe(12);
    expect(propValue(shut, 'area', k)).toBe('6.00 m²');
    expect('closed' in withProp(shut, 'closed', 'No', k)!).toBe(false);

    const rect: SketchItem = { id: 'R1', kind: 'pline', layer: 'LV-SKETCH', closed: true, pts: [[0, 0], [8000, 0], [8000, 6000], [0, 6000]] };
    expect(isOrthoRect(rect)).toBe(true);
    expect(propValue(rect, 'rectSize', k)).toBe('8.00 × 6.00 m');
    expect(propValue(rect, 'area', k)).toBe('48.00 m²');
    expect(geometryRows('pline', [rect]).some((r) => r.key === 'rectSize')).toBe(true);
  });

  it('a leader has its own kind and vertex rows', () => {
    const ld: SketchItem = { id: 'LD1', kind: 'line', layer: 'LV-ANNO', pts: [[0, 0], [1000, 1000], [2000, 1000]], leader: true };
    expect([geomKind(ld), kindLabel(ld)]).toEqual(['leader', 'Leader']);
    expect(geometryRows('leader', [ld]).map((r) => r.key)).toEqual(['vx', 'vy', 'len', 'vcount']);
    expect(propValue(ld, 'vcount', k)).toBe('3');
  });

  it('a tray and a cable route: route and feeder editable, id and links preserved', () => {
    const tray: SketchItem = { id: 'T1', kind: 'pline', layer: 'E-TRAY', pts: [[0, 0], [6000, 0]], tray: { widthMm: 300, service: 'Power', route: 'TR-1' } };
    const moved = withProp(tray, 'vx', 8, k, 1)!;
    expect(moved).toEqual({ ...tray, pts: [[0, 0], [8000, 0]] });
    expect(propValue(moved, 'len', k)).toBe(8);
    expect(withProp(tray, 'width', '450', k)!.tray).toEqual({ widthMm: 450, service: 'Power', route: 'TR-1' });
    expect(withProp(tray, 'service', '', k)!.tray).toEqual({ widthMm: 300, route: 'TR-1' });
    expect(withProp(tray, 'troute', 'TR-2', k)!.tray).toEqual({ widthMm: 300, service: 'Power', route: 'TR-2' });
    expect(withProp(tray, 'troute', '', k)!.tray).toEqual({ widthMm: 300, service: 'Power' });
    expect(withProp(tray, 'closed', 'Yes', k)).toBeUndefined();

    const cable: SketchItem = { id: 'C1', kind: 'pline', layer: 'E-CABLE', pts: [[0, 0], [1000, 0]], cable: { feederId: 'F1' } };
    expect(geomKind(cable)).toBe('cable');
    expect(propValue(cable, 'cfeeder', k)).toBe('F1');
    expect(withProp(cable, 'cfeeder', 'F2', k)!.cable).toEqual({ feederId: 'F2' });
    expect(withProp(cable, 'vy', 2, k, 0)).toEqual({ ...cable, pts: [[0, 2000], [1000, 0]] });
  });

  it('text, mtext and dimensions: style, position, line spacing, rotation, arrows and extension lines', () => {
    const t: SketchItem = { id: 'X1', kind: 'text', layer: 'LV-ANNO', pts: [[1000, 2000]], text: 'DB-1', h: 250, rot: 0 };
    expect([propValue(t, 'sx', k), propValue(t, 'sy', k), propValue(t, 'tstyle', k), propValue(t, 'h', k), propValue(t, 'rot', k)]).toEqual([1, 2, 'Standard', 0.25, 0]);
    expect(withProp(t, 'tstyle', 'Room Labels', k)!.textStyle).toBe('Room Labels');
    expect('textStyle' in withProp({ ...t, textStyle: 'Room Labels' }, 'tstyle', 'Standard', k)!).toBe(false);
    expect(withProp(t, 'rot', 90, k)!.rot).toBeCloseTo(Math.PI / 2, 9);
    expect(withProp(t, 'text', 'DB-2', k)!.text).toBe('DB-2');
    expect(withProp(t, 'text', ' ', k)).toBeUndefined();

    const mt: SketchItem = { id: 'M1', kind: 'mtext', layer: 'LV-ANNO', pts: [[500, 600]], note: [{ runs: [{ s: 'Hello' }] }], h: 250, lsp: 1.5 };
    expect([propValue(mt, 'lsp', k), propValue(mt, 'mask', k)]).toEqual([1.5, 'No']);
    expect(withProp(mt, 'lsp', 1.25, k)!.lsp).toBe(1.25);
    expect('lsp' in withProp(mt, 'lsp', 1, k)!).toBe(false);
    expect(withProp(mt, 'mask', 'Yes', k)!.mask).toBe(true);

    const d: SketchItem = { id: 'D1', kind: 'dim', layer: 'LV-ANNO', pts: [[0, 0], [4200, 0], [2100, -500]], text: '4.20', h: 250 };
    expect([propValue(d, 'measured', k), propValue(d, 'override', k), propValue(d, 'dstyle', k)]).toEqual([4.2, '', 'Standard']);
    const o = withProp(d, 'override', 'VARIES ON SITE', k)!;
    expect(propValue(o, 'override', k)).toBe('VARIES ON SITE');
    expect(withProp(o, 'override', '', k)!.text).toBe('4.20');
    expect(textRows('dim').find((x) => x.key === 'measured')!.ro).toBe(true);
    expect(dimArrowRows('dim').map((r) => r.key)).toEqual(['darrow', 'dsize', 'dext']);
    const d2 = withProp(withProp(withProp(d, 'dprec', '0.0', k)!, 'darrow', 'archTick', k)!, 'dext', 'Off / On', k)!;
    expect([propValue(d2, 'dprec', k), propValue(d2, 'darrow', k), propValue(d2, 'dext', k)]).toEqual(['0.0', 'archTick', 'Off / On']);
    const dRot = withProp(d, 'rot', 45, k)!;
    expect(propValue(dRot, 'rot', k)).toBeCloseTo(45, 6);
    const dStyled = withDimStyle(d, {
      name: 'Plans 1:100', arrow: 'closed', arrow2: 'same', arrowMm: 2, textMm: 2.5, offsetMm: 0.6, extendMm: 1.25,
      dleMm: 0, hideExt1: false, hideExt2: false, textPos: 'outside', textAlong: 'centre', textFlat: false, gapMm: 0.6,
      decimals: 1, unit: 'm', scale: 1, round: 0, trimZeros: false, comma: false, prefix: '', suffix: ''
    }, 100)!;
    expect([dStyled.dimStyle, dStyled.look?.arrow, dStyled.look?.decimals, dStyled.h]).toEqual(['Plans 1:100', 'closed', 1, 250]);
  });

  it('a dimension of a style: its text is measured until typed over; blank measures it again in its unit', () => {
    const d: SketchItem = { id: 'D2', kind: 'dim', layer: 'LV-ANNO', pts: [[0, 0], [4200, 0], [2100, -500]], h: 200, look: { arrow: 'closed', size: 250, off: 60, ext: 125, unit: 'mm', decimals: 0 } };
    expect(propValue(d, 'override', k)).toBe('');
    const o = withProp(d, 'override', '4.20', k)!;
    expect([o.text, propValue(o, 'override', k)]).toEqual(['4.20', '4.20']);
    const back = withProp(o, 'override', ' ', k)!;
    expect('text' in back).toBe(false);
    expect(back.look).toEqual(d.look);
  });

  it('attdef modes and table properties', () => {
    const ad: SketchItem = { id: 'AD1', kind: 'attdef', layer: 'LV-ANNO', pts: [[1000, 2000]], tag: 'TAG', prompt: 'Enter tag', text: 'L1', h: 250 };
    const inv = withProp(ad, 'attInv', 'Yes', k)!;
    expect(inv.att?.invisible).toBe(true);
    expect(propValue(inv, 'attInv', k)).toBe('Yes');
    expect('att' in withProp(inv, 'attInv', 'No', k)!).toBe(false);

    const tbl: SketchItem = { id: 'DT1', kind: 'text', layer: 'LV-ANNO', pts: [[0, 0]], text: 'Code', dtable: { id: 'DT1', kind: 'luminaires', at: [2000, 3000], h: 250, scope: 'all', heading: 'Lights' } };
    expect([geomKind(tbl), kindLabel(tbl)]).toEqual(['dtable', 'Table']);
    expect([propValue(tbl, 'tsource', k), propValue(tbl, 'tscope', k), propValue(tbl, 'theading', k), propValue(tbl, 'tx', k), propValue(tbl, 'ty', k)]).toEqual(['Luminaire schedule', 'All levels', 'Lights', 2, 3]);
    expect(withProp(tbl, 'tscope', 'This level', k)!.dtable!.scope).toBe('level');
    expect(withProp(tbl, 'theading', 'Level 2 Lights', k)!.dtable!.heading).toBe('Level 2 Lights');
  });
});

describe('properties palette: several objects, shown and typed values', () => {
  it('a value they share, else varies', () => {
    const b = { ...line, id: 'S2', pts: [[1000, 3000], [5000, 3000]] as [number, number][] };
    expect(sharedValue([line, b], 'sx', k)).toBe(1);
    expect(sharedValue([line, b], 'sy', k)).toBe('varies');
    expect(sharedValue([line, b], 'len', k)).toBe(4);
  });

  it('metres to 2 decimals, degrees to 1; typed values take a comma and the unit', () => {
    expect(shownValue(def('ex'), 4.2)).toBe('4.20');
    expect(shownValue(def('len'), 3.5)).toBe('3.50 m');
    expect(shownValue(geometryRows('cloud', [])[3], 0.75)).toBe('0.75 m');
    expect(shownValue(def('a0'), 45.04)).toBe('45.0°');
    expect(parseTyped(def('ex'), '4,25')).toBe(4.25);
    expect(parseTyped(def('ang'), '30°')).toBe(30);
    expect(parseTyped(def('ex'), '3.1 m')).toBe(3.1);
    expect(parseTyped(def('ex'), 'abc')).toBeUndefined();
    expect(parseTyped(def('ex'), '')).toBeUndefined();
    expect(parseTyped(def('text'), 'DB 1')).toBe('DB 1');
  });

  it('the kinds picked, for the drop-down', () => {
    const t: SketchItem = { id: 'X1', kind: 'text', layer: 'LV-ANNO', pts: [[0, 0]], text: 'A' };
    expect(kindChoices([line, { ...line, id: 'S2' }, t])).toEqual([{ id: '', label: 'All', n: 3 }, { id: 'Line', label: 'Line', n: 2 }, { id: 'Text', label: 'Text', n: 1 }]);
  });

  it('shows and sets an ellipse\'s radii, ratio, area, circumference and rotation, and a cloud\'s arc length and reverse', () => {
    const e: SketchItem = { id: 'E', kind: 'ellipse', layer: 'L', pts: [[1000, 0]], ax: [4000, 0], ratio: 0.5 };
    expect(geomKind(e)).toBe('ellipse');
    expect(geometryRows('ellipse', [e]).map((d) => d.key)).toEqual(['cx', 'cy', 'rx', 'ry', 'eratio', 'ang', 'circ', 'area']);
    expect([propValue(e, 'rx', 0.001), propValue(e, 'ry', 0.001), propValue(e, 'eratio', 0.001), propValue(e, 'ang', 0.001)]).toEqual([4, 2, 0.5, 0]);
    expect(propValue(e, 'area', 0.001)).toBe('25.13 m²');
    expect(withProp(e, 'eratio', 0.75, 0.001)!.ratio).toBe(0.75);
    expect(withProp(e, 'eratio', 1.5, 0.001)).toBeUndefined();
    expect(withProp(e, 'ry', 3, 0.001)).toMatchObject({ ax: [4000, 0], ratio: 0.75 });
    const swapped = withProp(e, 'ry', 5, 0.001)!;
    expect([swapped.ax!.map((v) => +v.toFixed(6) + 0), swapped.ratio]).toEqual([[0, 5000], 0.8]);
    expect(withProp(e, 'ang', 90, 0.001)!.ax!.map((v) => +v.toFixed(6) + 0)).toEqual([0, 4000]);

    const cloud: SketchItem = { id: 'C', kind: 'pline', layer: 'LV-ANNO', pts: [[0, 0], [10000, 0], [10000, 4000], [0, 4000]], closed: true, cloud: 1500 };
    expect(geomKind(cloud)).toBe('cloud');
    expect(propValue(cloud, 'arc', 0.001)).toBe(1.5);
    expect(propValue(cloud, 'cloudRev', 0.001)).toBe('No');
    expect(withProp(cloud, 'cloudRev', 'Yes', 0.001)!.cloudRev).toBe(true);
    expect(withProp(cloud, 'arc', 2, 0.001)!.cloud).toBe(2000);
    expect(withProp(e, 'arc', 2, 0.001)).toBeUndefined();
  });
});

describe('properties palette: hatches', () => {
  const h: SketchItem = {
    id: 'H', kind: 'pline', layer: 'LV-HATCH', closed: true, pts: [[0, 0], [10000, 0], [10000, 10000], [0, 10000]],
    hatch: { pattern: 'brick', scale: 3, angle: 30, origin: [1000, 2000] },
    holes: [[[2000, 2000], [4000, 2000], [4000, 4000], [2000, 4000]]], assoc: ['S1', 'S2']
  };
  it('is a Hatch, with editable type and pattern plus spacing, angle, origin, islands, associative and net area', () => {
    expect(kindLabel(h)).toBe('Hatch');
    expect(kindLabel({ ...h, hatch: undefined })).toBe('Closed polyline');
    expect(kindLabel({ ...h, hatch: undefined, mask: true })).toBe('Mask');
    expect(hatchRows().map((r) => r.label)).toEqual(['Type', 'Pattern', 'Spacing (paper mm)', 'Angle', 'Origin X', 'Origin Y', 'Islands', 'Associative', 'Net area']);
    expect(hatchRows().filter((r) => r.ro).map((r) => r.key)).toEqual(['hislands', 'harea']);
    expect((['htype', 'hpattern', 'hscale', 'hangle', 'hox', 'hoy', 'hislands', 'hassoc', 'harea'] as const).map((key) => propValue(h, key, k)))
      .toEqual(['Pattern', 'BRICK', 3, 30, 1, 2, '1', 'Yes', '96.00 m²']);
    expect(propValue({ ...h, assoc: undefined, holes: undefined }, 'hislands', k)).toBe('0');
    expect(propValue(line, 'hpattern', k)).toBeUndefined();
  });
  it('type, pattern, spacing, angle and origin are editable; Associative takes only Yes to No', () => {
    expect(withProp(h, 'htype', 'Solid', k)!.hatch!.pattern).toBe('solid');
    expect(withProp(withProp(h, 'htype', 'Solid', k)!, 'htype', 'Pattern', k)!.hatch!.pattern).toBe('ansi31');
    expect(withHatchPattern(h, 'ANSI31')!.hatch!.pattern).toBe('ansi31');
    expect(withProp(h, 'hscale', 4, k)!.hatch!.scale).toBe(4);
    expect(withProp(h, 'hscale', 0, k)).toBeUndefined();
    expect(withProp(h, 'hangle', -30, k)!.hatch!.angle).toBe(330);
    expect(withProp(h, 'hox', 5, k)!.hatch!.origin).toEqual([5000, 2000]);
    expect(withProp(h, 'hoy', 5, k)!.hatch!.origin).toEqual([1000, 5000]);
    expect(withProp(h, 'hassoc', 'Yes', k)).toBeUndefined();
    const off = withProp(h, 'hassoc', 'No', k)!;
    expect(off.assoc).toBeUndefined();
    expect(off.pts).toEqual(h.pts);
    expect(withProp(off, 'hassoc', 'No', k)).toBeUndefined();
    expect(sharedValue([h, { ...h, id: 'H2', hatch: { ...h.hatch!, scale: 5 } }], 'hscale', k)).toBe('varies');
  });
});

describe('properties palette: multi-select block attributes', () => {
  const blocks: CadBlockDef[] = [{
    name: 'FIX-LED',
    units: 4,
    explodable: true,
    items: [
      { id: 'a1', kind: 'attdef', layer: '0', pts: [[0, 0]], tag: 'TAG', prompt: 'Fixture tag', text: 'L1' },
      { id: 'a2', kind: 'attdef', layer: '0', pts: [[0, 0]], tag: 'CCT', prompt: 'Circuit', text: 'R1' },
      { id: 'a3', kind: 'attdef', layer: '0', pts: [[0, 0]], tag: 'TYPE', text: 'LED 36W', att: { constant: true } }
    ]
  }];
  const i1: SketchItem = { id: 'I1', kind: 'insert', layer: 'E-LIGHT', pts: [[0, 0]], block: 'FIX-LED', attrs: { TAG: 'L1-01', CCT: 'DB1/R1' } };
  const i2: SketchItem = { id: 'I2', kind: 'insert', layer: 'E-LIGHT', pts: [[2000, 0]], block: 'FIX-LED', attrs: { TAG: 'L1-02', CCT: 'DB1/R1' } };

  it('aggregates shared attributes with varies and updates all inserts in one batch, leaving constants intact', () => {
    expect(sharedInsertAttrs([i1, i2], blocks)).toEqual([
      { tag: 'TAG', prompt: 'Fixture tag', constant: false, preset: false, value: 'varies' },
      { tag: 'CCT', prompt: 'Circuit', constant: false, preset: false, value: 'DB1/R1' },
      { tag: 'TYPE', prompt: undefined, constant: true, preset: false, value: 'LED 36W' }
    ]);
    const updated = withInsertAttr([i1, i2], blocks, 'CCT', 'DB1/Y1');
    expect(updated.map((x) => x.attrs?.CCT)).toEqual(['DB1/Y1', 'DB1/Y1']);
    expect(updated.map((x) => x.attrs?.TAG)).toEqual(['L1-01', 'L1-02']);
    // Constant attributes are not overwritten.
    expect(withInsertAttr([i1, i2], blocks, 'TYPE', 'OTHER')).toEqual([i1, i2]);
  });
});
