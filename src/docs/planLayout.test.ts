import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { DOMParser } from '@xmldom/xmldom';
import { sampleProject } from '../data/sampleProject';
import { placeBoard, placeLvPoint } from '../model/cadDevices';
import { wireLevel } from '../model/cadWiring';
import { dropRefGeometry, keepRefGeometry } from '../model/cadRefs';
import { issueSheets, renumber, setOf, sheetChecks, sheetHash, sheetType, type DrawingSheet, type PlanType } from '../model/drawingSet';
import type { Project, SketchItem } from '../types';
import { toFront } from '../model/cadDrawOrder';
import { addPlanSheets, drawingAreaMm, drawnTextMm, layoutPaper, layoutViewports, planDrawing, planLegendLabels, planLevels, planNotes, planScale } from './planLayout';
import type { PlanViewport } from '../model/planViewports';
import { CHAR_W } from '../model/cadText';
import { buildSheetDxfPages } from './sheetDxf';
import { buildSldSheetHtml } from './sldSheet';
import { abbreviationsIn } from './sldNotes';

const gf = { building: 'V', level: 'GF' };
const box = (x0: number, y0: number, x1: number, y1: number): [number, number][] => [[x0, y0], [x1, y0], [x1, y1], [x0, y1]];
/** A villa ground floor: a 20 × 12 m majlis with the DB at its corner, three lights 4 m apart (lighting circuit) and a
 * socket (power circuit). */
function villa(width = 20): Project {
  let p: Project = {
    ...sampleProject, lvPoints: undefined, cadWiring: undefined, cadSketch: undefined, cadLength: undefined, elvDevices: undefined, drawingSet: undefined,
    building: {
      buildings: [{ id: 'V', name: 'Villa', levels: [{ id: 'GF', name: 'Ground floor', kind: 'ground', heightM: 4 }, { id: 'FF', name: 'First floor', kind: 'typical', heightM: 4 }] }],
      rooms: [{ id: 'r1', buildingId: 'V', levelId: 'GF', name: 'Majlis', type: 'living', areaM2: width * 12, outline: box(0, 0, width, 12) }]
    }
  };
  p = placeBoard(p, 'DB-GF1', gf, 1, 1);
  for (const x of [6, 10, 14]) p = placeLvPoint(p, gf, 'ltg', 'DB-GF1-Y1', x, 6).project;
  p = placeLvPoint(p, gf, 's13', 'DB-GF1-B6', width - 1, 1).project;
  return wireLevel(p, gf).project;
}
const sheetOf = (p: Project, type: PlanType = 'lighting') => {
  const r = addPlanSheets(setOf(p), p, type);
  return { set: r.set, sheets: r.set.sheets.filter((s) => r.ids.includes(s.id)) };
};
/** The centres of the circles drawn (paper mm). */
const circles = (svg: string) => [...svg.matchAll(/<circle cx="([\d.]+)" cy="([\d.]+)" r="1.8"/g)].map((m) => [Number(m[1]), Number(m[2])]);

type Pt = [number, number];
const tray = (id: string, pts: Pt[], widthMm = 300, service = 'Power', route = 'A'): SketchItem => ({ id, kind: 'pline', layer: 'E-TRAY', pts, tray: { widthMm, service, route } });
const route = (id: string, pts: Pt[], feederId: string): SketchItem => ({ id, kind: 'pline', layer: 'E-CABLE', pts, cable: { feederId } });
/** The project with `items` drawn on the ground floor's plan, a file in millimetres (INSUNITS 4) unless told otherwise. */
const drawn = (p: Project, items: SketchItem[], units = 4): Project => ({ ...p, cadPlans: [{ building: 'V', level: 'GF', file: 'GF.dwg', units }], cadSketch: [{ file: 'gf.DWG', items }] });
/** The numbers of a path's M and L points (paper mm): [x, y] pairs in order. */
const pathPts = (d: string) => [...d.matchAll(/[ML]([\d.-]+) ([\d.-]+)/g)].map((m) => [Number(m[1]), Number(m[2])]);
const heavy = (svg: string) => /<path d="([^"]+)" fill="none" stroke="#000" stroke-width="0.5"\/>/.exec(svg)?.[1] ?? '';
const dashed = (svg: string) => /<path class="ln" d="([^"]+)" fill="none" stroke="#000" stroke-width="0.25" stroke-dasharray="2 1"\/>/.exec(svg)?.[1] ?? '';
/** The text elements with this text: position and rotation (paper mm, degrees). Tray and cable text: its capitals
 * 2.5 mm high, the font 2.5 × 2048 / 1467 (Arial's em per capital). */
const textsOf = (svg: string, text: string) => [...svg.matchAll(/<text x="([\d.-]+)" y="([\d.-]+)" transform="rotate\(([\d.-]+) [^"]+" font-size="3.49"[^>]*>([^<]*)</g)]
  .filter((m) => m[4] === text).map((m) => ({ x: Number(m[1]), y: Number(m[2]), rot: Number(m[3]) }));

describe('plan sheets (Design CAD → Sheets → Plans)', () => {
  beforeAll(() => vi.stubGlobal('DOMParser', DOMParser));
  afterAll(() => vi.unstubAllGlobals());

  it('reads the scale and finds the levels with something on each layout', () => {
    expect([planScale('1:50'), planScale('1 : 200'), planScale(undefined), planScale('NTS')]).toEqual([50, 200, 100, 100]);
    const p = villa();
    expect(planLevels(p, 'lighting').map((l) => l.name)).toEqual(['Ground floor']);
    expect(planLevels(p, 'power').map((l) => l.levelId)).toEqual(['GF']);
    expect(planLevels(p, 'elv')).toEqual([]);
  });

  it('draws a board by its kind with the tag beside it, and the legend lists the kinds drawn', () => {
    const p = placeBoard(villa(), 'SMDB-GF', gf, 3, 3);
    const d = planDrawing(p, sheetOf(p, 'power').sheets[0])!;
    const half = d.svg.match(/<path d="M([\d.]+) ([\d.]+)L([\d.]+) \2L\1 ([\d.]+)Z" fill="#000"\/>/)!;
    expect(half).not.toBeNull();
    const x = Number(half[1]) + 3.5; // the board's centre
    const tag = d.svg.match(/<text x="([\d.]+)" y="[\d.]+" font-size="2.8" font-weight="700" fill="#000">SMDB-GF<\/text>/)!;
    expect(Number(tag[1])).toBeCloseTo(x + 4.2, 1);
    expect(d.legendSvg).toContain('Sub-main distribution board (SMDB)');
    expect(d.legendSvg).toContain('Distribution board (DB)'); // DB-GF1 is placed too
    const q = { ...p, boards: p.boards.map((b) => (b.id === 'DB-GF1' ? { ...b, planPoint: undefined } : b)) };
    expect(planDrawing(q, sheetOf(q, 'power').sheets[0])!.legendSvg).not.toContain('>Distribution board (DB)<');
  });

  it('adds a sheet per level, numbered per layout, at 1:100, and only once', () => {
    const p = villa();
    const { set, sheets } = sheetOf(p);
    expect(sheets.map((s) => [s.number, s.title, s.scale, s.size, s.kind])).toEqual([['E-LTG-001', 'Ground floor · Lighting layout', '1:100', 'auto', 'plan']]);
    expect(sheetType(sheets[0])).toBe('plan');
    const both = addPlanSheets(set, p, 'power').set;
    expect(both.sheets.map((s) => s.number)).toEqual(['E-LTG-001', 'E-PWR-001']);
    expect(addPlanSheets(both, p, 'lighting').ids).toEqual([]);
    expect(renumber(both, true).sheets.map((s) => s.number)).toEqual(['E-LTG-001', 'E-PWR-001']);
  });

  it('draws the level at its true scale on the paper it needs, the architect plan grey and the design black', () => {
    const p = villa();
    const s = sheetOf(p).sheets[0];
    const d = planDrawing(p, s)!;
    expect(d.size).toBe('A3');
    const area = drawingAreaMm(p, 'A3');
    expect(area).toEqual({ w: 292, h: 230 });
    expect(d.svg).toContain(`viewBox="0 0 ${area.w} ${area.h}"`);
    // Lights 4 m apart are 40 mm apart at 1:100.
    const lights = circles(d.svg).sort((a, b) => a[0] - b[0]);
    expect(lights).toHaveLength(3);
    expect(lights[1][0] - lights[0][0]).toBeCloseTo(40, 1);
    expect(d.svg).toMatch(/stroke="#8c8c8c"/);
    expect(d.svg).toContain('MAJLIS');
    expect(d.svg).toMatch(/DB-GF1\/Y1 · \dC × [\d.]+ mm² · \d+ m/); // the home run's tag
    expect(d.svg).toContain('GROUND FLOOR · LIGHTING LAYOUT');
    expect(d.svg).toContain('SCALE 1:100 AT A3');
    expect(d.svg).not.toContain('B6'); // the socket circuit is on the power layout
    expect(d.legendSvg).toMatch(/>Light<\/text>.*>3<\/text>/s);
    expect(d.legendSvg).not.toContain('KEY PLAN');
    // Black and white only.
    expect([...d.svg.matchAll(/(?:fill|stroke)="(#[0-9a-f]{3,6})"/gi)].every((m) => /^#(000|fff|8c8c8c)$/i.test(m[1]))).toBe(true);
    // At 1:50 the lights are 80 mm apart.
    expect((() => { const l = circles(planDrawing(p, { ...s, scale: '1:50' })!.svg).sort((a, b) => a[0] - b[0]); return l[1][0] - l[0][0]; })()).toBeCloseTo(80, 1);
  });

  it('keeps the north arrow and scale bar clear of the notes box, on every paper', () => {
    // The notes box lies over the drawing area's bottom right, 180 mm wide from the frame's right edge.
    for (const [scale, size, width] of [['1:100', 'A3', 420], ['1:50', 'A2', 594], ['1:50', 'A1', 841]] as const) {
      const p = villa(size === 'A1' ? 40 : 20); // A1: too wide for A2 at 1:50
      const d = planDrawing(p, { ...sheetOf(p).sheets[0], scale })!;
      expect(d.size).toBe(size);
      const [, cx] = /<circle cx="([\d.]+)" cy="[\d.]+" r="4.5"/.exec(d.svg)!;
      const notesLeft = width - 33 - 180;
      expect(Number(cx) + 4.5).toBeLessThanOrEqual(notesLeft);
      const bar = [...d.svg.matchAll(/<rect x="([\d.]+)" y="[\d.]+" width="10" height="1.6"/g)].map((m) => Number(m[1]));
      expect(bar).toHaveLength(5);
      expect(bar[4] + 10).toBeLessThanOrEqual(Number(cx) - 4.5);
    }
  });

  it('keeps the scale in the DXF sheet', () => {
    const p = villa();
    const d = planDrawing(p, sheetOf(p).sheets[0])!;
    const [page] = buildSheetDxfPages(p, d.svg, d.size, { no: 'E-LTG-001', title: 'Ground floor · Lighting layout', index: 1, count: 1, legendSvg: d.legendSvg, scale: '1:100' });
    // CIRCLE entities: centre x (10) and radius (40); the light symbols have r 1.8.
    const xs: number[] = [];
    const lines = page.data.split(/\r?\n/);
    for (let i = 0; i < lines.length - 1; i += 2) {
      if (lines[i].trim() !== '0' || lines[i + 1] !== 'CIRCLE') continue;
      let x = 0, r = 0;
      for (let j = i + 2; j < lines.length - 1 && lines[j].trim() !== '0'; j += 2) { if (lines[j].trim() === '10') x = Number(lines[j + 1]); if (lines[j].trim() === '40') r = Number(lines[j + 1]); }
      if (Math.abs(r - 1.8) < 0.1) xs.push(x);
    }
    xs.sort((a, b) => a - b);
    expect(xs.length).toBeGreaterThanOrEqual(3);
    expect(xs[1] - xs[0]).toBeGreaterThan(38);
    expect(xs[1] - xs[0]).toBeLessThan(42);
  });

  it('splits a level too big for A1 into parts with a key plan and match lines', () => {
    const p = villa(200); // 202 m with the margin: 2 020 mm at 1:100, three A1 drawing areas wide
    const { set, sheets } = sheetOf(p);
    expect(sheets.map((s) => [s.number, s.title, s.part])).toEqual([
      ['E-LTG-001', 'Ground floor · Lighting layout · part 1 of 3', 0],
      ['E-LTG-002', 'Ground floor · Lighting layout · part 2 of 3', 1],
      ['E-LTG-003', 'Ground floor · Lighting layout · part 3 of 3', 2]
    ]);
    const numberOf = (part: number) => set.sheets.find((x: DrawingSheet) => x.part === part)?.number;
    const mid = planDrawing(p, sheets[1], numberOf)!;
    expect(mid.size).toBe('A1');
    expect(mid.svg).toContain('MATCH LINE · SEE E-LTG-001');
    expect(mid.svg).toContain('MATCH LINE · SEE E-LTG-003');
    expect(mid.svg).toContain('PART 2 OF 3');
    expect(mid.legendSvg).toContain('KEY PLAN');
    // The lights at 6–14 m are on part 1 only.
    expect(circles(planDrawing(p, sheets[0], numberOf)!.svg)).toHaveLength(3);
    expect(circles(mid.svg)).toHaveLength(0);
    expect(planDrawing(p, { ...sheets[0], part: 5 })).toBeUndefined();
  });

  it('notes what the sheet shows and that it is a design-stage layout', () => {
    const p = villa();
    const notes = planNotes(p, sheetOf(p).sheets[0]);
    expect(notes.some((n) => /grey/.test(n))).toBe(true);
    expect(notes.some((n) => /not for construction/.test(n))).toBe(true);
    expect(notes.some((n) => /Circuit tags/.test(n))).toBe(true);
    expect(notes.some((n) => /Cable trays/.test(n))).toBe(false);
  });

  describe('drawn work (Design CAD lines, hatches and text) on plan sheets', () => {
    const work: SketchItem[] = [
      { id: 'S1', kind: 'line', layer: 'LV-SKETCH', pts: [[10000, -2000], [10000, 14000]], lt: 'center', lw: 0.35 },
      { id: 'S2', kind: 'pline', layer: 'LV-HATCH', closed: true, pts: box(12000, 0, 20000, 4000), hatch: { pattern: 'ansi31', scale: 3, angle: 0 } },
      { id: 'S3', kind: 'circle', layer: 'LV-HATCH', pts: [[4000, 4000]], r: 1000, hatch: { pattern: 'solid', scale: 3, angle: 0 } },
      { id: 'S4', kind: 'text', layer: 'LV-ANNO', pts: [[2000, 10000]], text: 'PLANT <A>', h: 250, rot: 0 },
      { id: 'S5', kind: 'pline', layer: 'LV-ANNO', pts: [[16000, 2000], [18000, 8000], [19000, 8000]], leader: true },
      { id: 'S6', kind: 'dim', layer: 'LV-ANNO', pts: [[0, 0], [20000, 0], [10000, -1000]], text: '20.00' },
      { id: 'S7', kind: 'text', layer: 'E-HELP', pts: [[2000, 8000]], text: 'HELPER', h: 250, rot: 0 },
      { id: 'S8', kind: 'line', layer: 'E-OFF', pts: [[0, 6000], [20000, 6000]] }
    ];
    const withWork = (extra: Partial<Project> = {}) => ({ ...drawn(villa(), work), cadLayerStyle: { 'gf.dwg': { 'E-HELP': { noPrint: true }, 'E-OFF': { hidden: true } } }, ...extra });
    const svgOf = (p: Project, plot?: DrawingSheet['plot']) => { const s = sheetOf(p).sheets[0]; return planDrawing(p, { ...s, ...(plot ? { plot } : {}) })!.svg; };

    it('prints the drawn work in its draw order: later in the list is on top (S7 of the 2D gap plan)', () => {
      const group = (p: Project) => /<g class="drawn" clip-path="url\(#dw-[\w-]+\)">(.*?)<\/g>/.exec(svgOf(p))![1];
      const g = group(withWork());
      expect(g.indexOf('<circle')).toBeLessThan(g.indexOf('PLANT')); // the solid circle, then the text over it
      const lifted = group({ ...withWork(), ...drawn(villa(), toFront(work, ['S3'])) });
      expect(lifted.indexOf('<circle')).toBeGreaterThan(lifted.indexOf('PLANT'));
    });

    it('prints an attribute definition as its tag, and an insert\'s attribute values where they sit (S11)', () => {
      const ad: SketchItem = { id: 'A1', kind: 'attdef', layer: 'LV-ANNO', pts: [[2000, 2000]], tag: 'DB_REF', text: 'DB-1', h: 250 };
      const ins: SketchItem = { id: 'B1', kind: 'insert', layer: 'LV-SKETCH', pts: [[5000, 5000]], block: 'LT', attrs: { CIRCUIT: 'DB1/L3' } };
      const defs = [{ name: 'LT', items: [{ id: 'a', kind: 'attdef' as const, layer: '0', pts: [[0, 0]] as [number, number][], tag: 'CIRCUIT', text: 'L1', h: 250 }, { id: 'w', kind: 'attdef' as const, layer: '0', pts: [[0, -400]] as [number, number][], tag: 'WATTS', text: '36', h: 250, att: { invisible: true as const } }] }];
      const g = /<g class="drawn" clip-path="url\(#dw-[\w-]+\)">(.*?)<\/g>/.exec(svgOf({ ...withWork(), ...drawn(villa(), [ad, ins]), cadBlockDefs: [{ file: 'GF.dwg', defs }] }))![1];
      expect(g).toMatch(/>DB_REF<\/text>/);
      expect(g).toMatch(/>DB1\/L3<\/text>/);
      expect(g).not.toMatch(/>36<\/text>/);
    });

    it('prints an insert as what its block shows, at the insert\'s place and scale (S9)', () => {
      const ins: SketchItem = { id: 'B1', kind: 'insert', layer: 'LV-SKETCH', pts: [[5000, 5000]], block: 'DB-A', sc: 2 };
      const p: Project = { ...withWork(), ...drawn(villa(), [ins]), cadBlockDefs: [{ file: 'GF.dwg', defs: [{ name: 'DB-A', items: [
        { id: 'r', kind: 'pline', layer: '0', closed: true, pts: [[0, 0], [400, 0], [400, 300], [0, 300]] }, { id: 't', kind: 'text', layer: 'LV-ANNO', pts: [[50, 100]], text: 'DB', h: 100 }] }] }] };
      const g = /<g class="drawn" clip-path="url\(#dw-[\w-]+\)">(.*?)<\/g>/.exec(svgOf(p))![1];
      // At 1:100: the 0.8 × 0.6 m rectangle is 8 × 6 mm on paper, the text 2 mm high (its capitals: the font 2.79).
      const m = /<path d="M([\d.]+) ([\d.]+)L([\d.]+) ([\d.]+)L([\d.]+) ([\d.]+)L([\d.]+) ([\d.]+)L/.exec(g)!;
      expect(Number(m[3]) - Number(m[1])).toBeCloseTo(8);
      expect(Number(m[6]) - Number(m[4])).toBeCloseTo(-6);
      expect(g).toMatch(/font-size="2.79"[^>]*>DB<\/text>/);
    });

    it('prints drawn points with the point style: 2 mm across when sized to the screen, else at their size in the drawing\'s units (S8)', () => {
      const pt: SketchItem = { id: 'P1', kind: 'point', layer: 'LV-SKETCH', pts: [[5000, 5000]] };
      const group = (p: Project) => /<g class="drawn" clip-path="url\(#dw-[\w-]+\)">(.*?)<\/g>/.exec(svgOf(p))![1];
      // A dot sized to the screen: a filled circle of 0.25 mm.
      expect(group({ ...withWork(), ...drawn(villa(), [pt]) })).toMatch(/<circle cx="[\d.]+" cy="[\d.]+" r="0.25" fill="#000" stroke="none"\/>/);
      // A plus in a circle, 400 mm across on the plan: at 1:100, a 2 mm circle and two 4 mm lines.
      const g = group({ ...withWork(), ...drawn(villa(), [pt]), cadPointStyle: { mode: 34, size: 400, relative: false } });
      expect(g).toMatch(/<circle cx="[\d.]+" cy="[\d.]+" r="2" fill="none"/);
      const m = /<path d="M([\d.]+) ([\d.]+)L([\d.]+) ([\d.]+)M([\d.]+) ([\d.]+)L([\d.]+) ([\d.]+)" fill="none"/.exec(g)!;
      expect(Number(m[3]) - Number(m[1])).toBeCloseTo(4);
      expect(Number(m[8]) - Number(m[6])).toBeCloseTo(-4);
    });

    it('prints lines at their linetype and lineweight, text at its drawn height, black, over the architect\'s plan', () => {
      const svg = svgOf(withWork());
      const g = /<g class="drawn" clip-path="url\(#dw-[\w-]+\)">(.*?)<\/g>/.exec(svg)![1];
      const centre = /<path d="([^"]+)" fill="none" stroke="#000" stroke-width="0.35" stroke-dasharray="12 3 2 3"\/>/.exec(g)![1];
      const [a, b] = pathPts(centre);
      expect(a[1] - b[1]).toBeCloseTo(160, 1); // 16 m at 1:100, up the plan
      expect(a[0]).toBeCloseTo(b[0], 6);
      expect(g).toMatch(/<text x="[\d.]+" y="[\d.]+" font-size="3.49" fill="#000">PLANT &lt;A&gt;<\/text>/); // 250 mm at 1:100: capitals 2.5 mm high
      expect(g).toMatch(/font-size="[\d.]+" text-anchor="middle" fill="#000">20.00<\/text>/); // the dimension's text
      expect(g).not.toContain('HELPER'); // its layer set not to print
      expect(g.match(/stroke-width="0.25"/g)).toHaveLength(2); // the dimension and the leader at the drawn-lines pen; the line on the layer that is off is left out
      expect(svg.indexOf('class="drawn"')).toBeGreaterThan(svg.indexOf('MAJLIS')); // over the architect's plan
      expect(svg.indexOf('class="drawn"')).toBeLessThan(svg.indexOf('DB-GF1')); // under the design
    });

    it('leaves a frozen layer off the sheet, as one that is off', () => {
      const p = withWork({ cadLayerStyle: { 'gf.dwg': { 'LV-ANNO': { freeze: true } } } });
      const g = /<g class="drawn" clip-path="url\(#dw-[\w-]+\)">(.*?)<\/g>/.exec(svgOf(p))![1];
      expect(g).not.toContain('PLANT');
      expect(g).toContain('HELPER');
    });

    it('scales drawn dash patterns by the drawing\'s LTSCALE, leaving scale 1 identical to today', () => {
      const baseSvg = svgOf(withWork());
      expect(svgOf(withWork({ cadLayerFile: { 'gf.dwg': { ltScale: 1 } } }))).toBe(baseSvg);
      const scaledSvg = svgOf(withWork({ cadLayerFile: { 'gf.dwg': { ltScale: 2 } } }));
      expect(scaledSvg).toContain('stroke-dasharray="24 6 4 6"');
      const halfSvg = svgOf(withWork({ cadLayerFile: { 'gf.dwg': { ltScale: 0.5 } } }));
      expect(halfSvg).toContain('stroke-dasharray="6 1.5 1 1.5"');
    });

    it('prints loaded .lin linetypes on plan sheets with LTSCALE and updates existing objects when reloaded', () => {
      const customLine: SketchItem = { id: 'CL1', kind: 'line', layer: 'LV-SKETCH', pts: [[1000, 1000], [15000, 1000]], lt: 'BORDER_P' };
      const p1: Project = { ...drawn(villa(), [customLine]), cadLinetypes: [{ name: 'BORDER_P', pattern: [10, -4, 0, -4] }] };
      expect(svgOf(p1)).toContain('stroke-dasharray="10 4 0.5 4"');
      expect(svgOf({ ...p1, cadLayerFile: { 'gf.dwg': { ltScale: 2 } } })).toContain('stroke-dasharray="20 8 1 8"');
      // Reloading BORDER_P with a new pattern changes what already-drawn objects print.
      const p2: Project = { ...p1, cadLinetypes: [{ name: 'BORDER_P', pattern: [14, -2] }] };
      expect(svgOf(p2)).toContain('stroke-dasharray="14 2"');
      expect(svgOf(p2)).not.toContain('stroke-dasharray="10 4 0.5 4"');
    });

    it('prints a dimension of a style at its paper sizes, with its length measured in its unit', () => {
      const dim: SketchItem = { id: 'D1', kind: 'dim', layer: 'LV-ANNO', pts: [[0, 0], [20000, 0], [10000, -1000]], h: 200, look: { arrow: 'closed', size: 250, off: 60, ext: 125, unit: 'mm', decimals: 0 } };
      const g = /<g class="drawn" clip-path="url\(#dw-[\w-]+\)">(.*?)<\/g>/.exec(svgOf(drawn(villa(), [dim])))![1];
      expect(g).toMatch(/font-size="2.79" text-anchor="middle" fill="#000">20000<\/text>/); // 200 mm at 1:100: capitals 2 mm high
      const pts = pathPts(/<path d="([^"]+)"/.exec(g)![1]);
      const lens = pts.slice(1).map((q, i) => Math.hypot(q[0] - pts[i][0], q[1] - pts[i][1]));
      expect(lens.some((l) => Math.abs(l - Math.hypot(2.5, 2.5 / 6)) < 0.01)).toBe(true); // the arrow's side: 250 mm, 2.5 mm on paper
      expect(Math.max(...lens)).toBeLessThan(201); // nothing longer than the dimension line (20 m = 200 mm)
    });

    it('hatches with the hatch pen inside their outline; Solid light grey; a leader\'s arrow', () => {
      const svg = svgOf(withWork());
      expect(svg).toMatch(/<clipPath id="(dw-[\w-]+-1)"><path d="M[^"]+Z" clip-rule="evenodd"\/><\/clipPath>.*<path d="M[^"]+" clip-path="url\(#\1\)" fill="none" stroke="#666666" stroke-width="0.13"\/>/s);
      expect(svg).toMatch(/<circle cx="[\d.]+" cy="[\d.]+" r="10" fill="#b3b3b3" stroke="none"\/>/); // 1 m radius at 1:100
      expect(svg).toMatch(/<path d="M[\d.]+ [\d.]+L[\d.]+ [\d.]+L[\d.]+ [\d.]+Z" fill="#000" stroke="none"\/>/);
    });

    it('prints a Mask (MASK) white with no outline, over the work drawn before it and under what comes after (v2.398)', () => {
      const mask: SketchItem = { id: 'M1', kind: 'pline', layer: 'LV-ANNO', closed: true, mask: true, pts: box(1000, 9000, 6000, 11000) };
      const g = /<g class="drawn" clip-path="url\(#dw-[\w-]+\)">(.*?)<\/g>/.exec(svgOf({ ...withWork(), ...drawn(villa(), [work[2], mask, work[3]]) }))![1];
      const white = /<path d="M[\d.]+ [\d.]+L[\d.]+ [\d.]+L[\d.]+ [\d.]+L[\d.]+ [\d.]+Z" fill="#fff" stroke="none"\/>/.exec(g);
      expect(white).not.toBeNull();
      expect(g.indexOf('<circle')).toBeLessThan(white!.index); // over the solid circle drawn before it
      expect(white!.index).toBeLessThan(g.indexOf('PLANT')); // under the text drawn after it
    });

    it('prints a dashed pattern with its dashes and a dotted one as dots, both inside the outline', () => {
      const brick: SketchItem = { id: 'B1', kind: 'pline', layer: 'LV-HATCH', closed: true, pts: box(12000, 0, 20000, 4000), hatch: { pattern: 'brick', scale: 3, angle: 0 } };
      const gravel: SketchItem = { ...brick, id: 'G1', pts: box(0, 0, 8000, 4000), hatch: { pattern: 'gravel', scale: 3, angle: 0 } };
      const svg = svgOf(drawn(villa(), [brick, gravel]));
      expect(svg).toMatch(/<path d="M[^"]+" clip-path="url\(#(dw-[\w-]+-0)\)" fill="none" stroke="#666666" stroke-width="0.13"\/><path d="M[^"]+" clip-path="url\(#\1\)" fill="none" stroke="#666666" stroke-width="0.13" stroke-dasharray="3 3"\/>/); // courses, then joints
      expect(svg).toMatch(/<path d="(M[\d.-]+ [\d.-]+h0)+" clip-path="url\(#dw-[\w-]+-1\)" fill="none" stroke="#666666" stroke-width="0.35" stroke-linecap="round"\/>/);
    });

    it('a hatch with islands is one path filled and clipped even-odd; a circle one as two arcs; the pattern starts at its origin', () => {
      const ansi = { pattern: 'ansi31' as const, scale: 3, angle: 0 };
      const holed: SketchItem = { id: 'H1', kind: 'pline', layer: 'LV-HATCH', closed: true, pts: box(0, 0, 8000, 4000), hatch: ansi, holes: [box(2000, 1000, 4000, 3000)] };
      const round: SketchItem = { id: 'H2', kind: 'circle', layer: 'LV-HATCH', pts: [[14000, 2000]], r: 1500, hatch: { ...ansi, pattern: 'solid' }, holes: [box(13500, 1500, 14500, 2500)] };
      const svg = svgOf(drawn(villa(), [holed, round]));
      expect(svg).toMatch(/<clipPath id="dw-[\w-]+-0"><path d="M[^"]+ZM[^"]+Z" clip-rule="evenodd"\/><\/clipPath>/);
      expect(svg).toMatch(/<path d="M[^"]+a[\d.]+ [\d.]+ 0 1 0 [^"]+ZM[^"]+Z" fill-rule="evenodd" fill="#b3b3b3" stroke="none"\/>/);
      // With an origin the pattern lines move: the same hatch with another origin prints other lines.
      const at = (o?: [number, number]) => svgOf(drawn(villa(), [{ ...holed, hatch: { ...ansi, ...(o ? { origin: o } : {}) } }]));
      const lines = (x: string) => /<path d="(M[^"]+)" clip-path/.exec(x)![1];
      expect(lines(at([1000, 700]))).not.toBe(lines(at()));
    });

    it('page setup can leave it off; all one thin line thins it; it is fingerprinted only where there is some', () => {
      const p = withWork();
      expect(svgOf(p, { drawn: false })).not.toContain('class="drawn"');
      expect(svgOf(p, { weights: 'thin' })).not.toContain('stroke-width="0.35" stroke-dasharray');
      expect(svgOf(villa())).not.toContain('class="drawn"');
      const s = sheetOf(p).sheets[0], set = sheetOf(p).set;
      const moved: Project = { ...p, cadSketch: [{ file: 'gf.DWG', items: work.map((it) => (it.id === 'S1' ? { ...it, pts: [[11000, -2000], [11000, 14000]] as Pt[] } : it)) }] };
      expect(sheetHash(moved, set, s)).not.toBe(sheetHash(p, set, s));
      expect(sheetHash({ ...moved, drawingSet: undefined }, set, { ...s, plot: { drawn: false } })).toBe(sheetHash(p, set, { ...s, plot: { drawn: false } }));
      expect(drawnTextMm(p, s)).toEqual({ scale: 100, mm: 2.5 });
      expect(drawnTextMm(villa(), s)).toBeUndefined();
    });

    it('the drawn work alone makes no sheet', () => {
      const p = drawn({ ...villa(), lvPoints: undefined, cadWiring: undefined }, work);
      expect(planLevels(p, 'lighting')).toEqual([]);
    });
  });

  describe('layouts (paper space) through viewports', () => {
    const withVps = (s: DrawingSheet, viewports: PlanViewport[]): DrawingSheet => ({ ...s, viewports });

    it('a sheet without viewports has one worked out from the level, and prints the same through it', () => {
      const p = villa(), [s] = sheetOf(p).sheets;
      const [v] = layoutViewports(p, s);
      expect(v).toEqual({ id: 'vp1', box: [36, 38, 220, 140], at: [10, 6], scale: 100 }); // the level and 1 m around it: 22 × 14 m at 1:100, centred
      expect(layoutPaper(p, s)).toEqual({ size: 'A3', area: drawingAreaMm(p, 'A3') });
      const before = planDrawing(p, s)!, through = planDrawing(p, withVps(s, [v]))!;
      expect(circles(through.svg)).toEqual(circles(before.svg));
      expect(through.svg).toContain('data-vp="vp1"');
      expect(through.svg).toContain('SCALE 1:100 AT A3');
      expect(through.legendSvg).toBe(before.legendSvg);
    });

    it('legend and notes tables placed on the layout: drawn at their place from the sheet\'s rows and notes; the column legend goes', () => {
      const p = villa(), [s] = sheetOf(p).sheets;
      const plain = planDrawing(p, s)!;
      expect(plain.tables).toBeUndefined();
      expect(plain.legendOff).toBeFalsy();
      expect(planLegendLabels(p, s)).toEqual(plain.labels);
      expect(plain.labels).toContain('Light');
      const withTables: DrawingSheet = { ...s, tables: [{ id: 'tb1', kind: 'legend', at: [200, 10], widthMm: 92 }, { id: 'tb2', kind: 'notes', at: [200, 120], widthMm: 120, textMm: 3.5, title: 'GENERAL NOTES' }] };
      const d = planDrawing(p, withTables)!;
      expect(d.legendOff).toBe(true);
      expect(d.legendSvg).toBe(plain.legendSvg); // still drawn; the sheet leaves it out
      expect(d.tables).toHaveLength(2);
      const [lg, nt] = d.tables!;
      expect(lg).toMatchObject({ id: 'tb1', kind: 'legend', x: 200, y: 10, w: 92 });
      expect(lg.svg).toContain('LEGEND · LIGHTING LAYOUT');
      expect(lg.svg).toContain('font-size="2.5">Light</text>');
      expect(lg.svg).toMatch(/width="92mm" height="[\d.]+mm" data-h="[\d.]+"/);
      expect(lg.h).toBeGreaterThan(10);
      expect(nt).toMatchObject({ kind: 'notes', x: 200, y: 120, w: 120 });
      expect(nt.svg).toContain('GENERAL NOTES');
      expect(nt.svg).toContain('font-size="3.5">1. ');
      expect(nt.svg).toContain('Design stage layout'); // the plan's own notes
      // Rows hidden and added, two columns, a title of its own.
      const t2 = planDrawing(p, { ...s, tables: [{ id: 'tb1', kind: 'legend', at: [0, 0], widthMm: 150, cols: 2, hidden: ['Light'], extra: ['Existing fitting, to remain'], title: 'KEY' }] })!.tables![0];
      expect(t2.svg).not.toContain('>Light<');
      expect(t2.svg).toContain('>Existing fitting, to remain<');
      expect(t2.svg).toContain('>KEY<');
      expect(t2.svg).toContain('translate(77 0)'); // the second column starts at half the width, plus the padding
    });

    it('a second viewport shows a key plan at 1:500; one can show another plan type, freeze a layer and print its frame', () => {
      const p = drawn(villa(), [{ id: 'n1', kind: 'text', layer: 'E-NOTES', pts: [[2000, 2000]], text: 'NOTE A', h: 250 }, { id: 'l1', kind: 'line', layer: 'E-SKETCH', pts: [[0, 3000], [20000, 3000]] }]);
      const [s] = sheetOf(p).sheets, [main] = layoutViewports(p, s);
      const key: PlanViewport = { id: 'vp2', box: [10, 10, 50, 30], at: [10, 6], scale: 500, frame: true };
      const d = planDrawing(p, withVps(s, [main, key]))!;
      expect(circles(d.svg)).toHaveLength(6); // three lights in each
      const inKey = circles(d.svg).filter(([x, y]) => x >= 10 && x <= 60 && y >= 10 && y <= 40);
      expect(inKey.map(([x]) => x)).toEqual([27, 35, 43]); // 4 m apart at 1:500 = 8 mm, the light at 10 m in the middle (35 mm)
      expect(d.svg).toContain('<rect x="10" y="10" width="50" height="30" fill="none" stroke="#000" stroke-width="0.35"/>');
      expect(d.svg).not.toContain(`<rect x="${main.box[0]}" y="${main.box[1]}" width="${main.box[2]}" height="${main.box[3]}" fill="none" stroke="#000"`); // its frame does not print
      expect(d.svg.match(/NOTE A/g)).toHaveLength(2);
      expect(d.svg.match(/>DB-GF1</g)).toHaveLength(1); // the key plan (1:500 beside 1:100) leaves the DB name and circuit tags out
      expect(d.svg.match(/DB-GF1\/Y1 · /g)).toHaveLength(1);
      const frozen = planDrawing(p, withVps(s, [main, { ...key, frozen: ['e-notes'] }]))!;
      expect(frozen.svg.match(/NOTE A/g)).toHaveLength(1); // frozen in the key plan only
      const power = planDrawing(p, withVps(s, [main, { ...key, shows: 'power' }]))!;
      expect(circles(power.svg)).toHaveLength(3); // the key plan shows the power layout: no lights there
    });

    it('a clipped viewport (VPCLIP) is cut at its outline: lines end there, symbols outside it are left out, and its frame prints as the outline', () => {
      const p = villa(), { set, sheets: [s] } = sheetOf(p), [v] = layoutViewports(p, s);
      // The frame's top right is cut away from 0.6 across and 0.6 down: on the paper from 168, 122; in the model beyond x 12.2 m above y 4.6 m.
      const cut: PlanViewport = { ...v, frame: true, clip: [[0, 0], [0.6, 0], [0.6, 0.6], [1, 0.6], [1, 1], [0, 1]] };
      const d = planDrawing(p, withVps(s, [cut]))!.svg, shape = 'M36 38L168 38L168 122L256 122L256 178L36 178Z';
      expect(d).toMatch(new RegExp(`<clipPath id="vp-[\\w-]+"><path d="${shape}" clip-rule="evenodd"/></clipPath>`));
      expect(d).toContain(`<path d="${shape}" fill="none" stroke="#000" stroke-width="0.35"/>`);
      expect(d).not.toContain('<rect x="36" y="38" width="220" height="140"');
      // The light at 14 m is in the part cut away; the two at 6 and 10 m stay.
      expect(circles(d).map(([x]) => x)).toEqual([106, 146]);
      expect(circles(planDrawing(p, withVps(s, [{ ...v, frame: true }]))!.svg)).toHaveLength(3);
      // The room's outline and the wiring stop at the outline: no point of a line lies in the part cut away.
      const pts = [...d.matchAll(/<path (?:class="ln" )?d="([^"]+)" fill="none"/g)].filter((m) => m[1] !== shape).flatMap((m) => pathPts(m[1]));
      expect(pts.length).toBeGreaterThan(8);
      expect(pts.filter(([x, y]) => x > 168.01 && y < 121.99)).toEqual([]);
      expect(pts.some(([x, y]) => Math.abs(x - 168) < 0.01 && y < 122)).toBe(true); // cut on the notch's side
      expect(sheetHash(p, set, withVps(s, [cut]))).not.toBe(sheetHash(p, set, withVps(s, [{ ...v, frame: true }])));
    });

    it('viewports are fingerprinted only where set', () => {
      const p = villa(), { set, sheets: [s] } = sheetOf(p), [v] = layoutViewports(p, s);
      expect(sheetHash(p, set, withVps(s, [v]))).not.toBe(sheetHash(p, set, s));
      expect(sheetHash(p, set, withVps(s, [{ ...v, scale: 50 }]))).not.toBe(sheetHash(p, set, withVps(s, [v])));
    });
  });

  describe('references (Xref)', () => {
    // The structure in metres: a grid line along y = 6 m and one on a layer set not to print; placed 1 m to the right.
    const str = { name: 'STR-GF', file: 'STR-GF.dxf', type: 'overlay' as const, at: [1000, 0] as Pt, scale: 1000, rot: 0, fade: 50, print: true, layers: { 'S-BEAM': { noPrint: true } } };
    const withRef = (over: Partial<typeof str> = {}): Project => ({ ...drawn(villa(), []), cadRefs: { 'gf.dwg': [{ ...str, ...over }] } });
    const svgOf = (p: Project) => planDrawing(p, sheetOf(p).sheets[0])!;
    afterAll(() => dropRefGeometry('STR-GF.dxf'));

    it('prints a reference read in this session with the References pen, grey and thin, under the architect\'s plan', () => {
      const p = withRef();
      expect(svgOf(p).svg).not.toContain('class="ref"');
      expect(planNotes(p, sheetOf(p).sheets[0])).toContain('Not printed: reference STR-GF (not read in this session: open the plan in Design CAD, then print again).');
      keepRefGeometry({ file: 'STR-GF.dxf', units: 6, segs: Float64Array.from([0, 6, 18, 6, 0, 2, 18, 2]), segLayers: Uint16Array.from([0, 1]), layers: [{ name: 'S-GRID', rgb: 1 }, { name: 'S-BEAM', rgb: 2 }] });
      const d = svgOf(p);
      const [, path] = /<path class="ref" d="([^"]+)" fill="none" stroke="#b3b3b3" stroke-width="0.13"\/>/.exec(d.svg)!;
      const [a, b] = pathPts(path);
      expect(b[0] - a[0]).toBeCloseTo(180, 1); // 18 m at 1:100; the beam line (not printed) is left out
      expect(pathPts(path)).toHaveLength(2);
      expect(d.svg.indexOf('class="ref"')).toBeLessThan(d.svg.indexOf('MAJLIS'));
      expect(d.legendSvg).toContain('STR-GF (reference)');
      expect(planNotes(p, sheetOf(p).sheets[0])).toContain('References shown grey for coordination: STR-GF.');
    });

    it('a reference set not to print, or unloaded, stays off; its placing is fingerprinted only where one prints', () => {
      expect(svgOf(withRef({ print: false })).svg).not.toContain('class="ref"');
      expect(svgOf(withRef({ unloaded: true } as Partial<typeof str>)).svg).not.toContain('class="ref"');
      const p = withRef(), { set, sheets: [s] } = sheetOf(p);
      expect(sheetHash(withRef({ at: [2000, 0] }), set, s)).not.toBe(sheetHash(p, set, s));
      expect(sheetHash(withRef({ print: false }), set, s)).toBe(sheetHash(drawn(villa(), []), set, s));
    });
  });

  describe('containment layout', () => {
    const run = tray('S1', [[2000, 3000], [18000, 3000]]);

    it('is offered only for levels with trays or cable routes drawn, numbered in its own series', () => {
      const p = villa();
      expect(planLevels(p, 'containment')).toEqual([]); // a DB is placed, but no containment is drawn
      expect(addPlanSheets(setOf(p), p, 'containment').ids).toEqual([]);
      expect(planLevels(drawn(p, [{ id: 'S9', kind: 'line', layer: 'LV-SKETCH', pts: [[0, 0], [5000, 0]] }]), 'containment')).toEqual([]); // nor a plain line
      const q = drawn(p, [run]);
      expect(planLevels(q, 'containment').map((l) => l.name)).toEqual(['Ground floor']);
      const { set, sheets } = sheetOf(q, 'containment');
      expect(sheets.map((s) => [s.number, s.title, s.scale, sheetType(s)])).toEqual([['E-CNT-001', 'Ground floor · Containment layout', '1:100', 'plan']]);
      const both = addPlanSheets(set, q, 'lighting').set;
      expect(both.sheets.map((s) => s.number)).toEqual(['E-CNT-001', 'E-LTG-001']);
      expect(addPlanSheets(both, q, 'containment').ids).toEqual([]);
    });

    it('draws a tray at its true scale, a heavy line broken for its label', () => {
      const p = drawn(villa(), [run]);
      const d = planDrawing(p, sheetOf(p, 'containment').sheets[0])!;
      expect(d.size).toBe('A3');
      expect(d.svg).toContain('GROUND FLOOR · CONTAINMENT LAYOUT');
      expect(d.svg).toContain('DB-GF1'); // the DB it runs to
      expect(d.svg).not.toMatch(/<circle cx="[\d.]+" cy="[\d.]+" r="1.8"/); // no lights or sockets
      // 16 m at 1:100 is 160 mm, broken in the middle for 16 characters of text (each 0.84 × 2.5 mm wide) and a height.
      const pts = pathPts(heavy(d.svg));
      expect(pts).toHaveLength(4);
      expect(pts[3][0] - pts[0][0]).toBeCloseTo(160, 1);
      expect(pts[2][0] - pts[1][0]).toBeCloseTo(CHAR_W * 2.5 * 16 + 2.5, 1);
      const [label] = textsOf(d.svg, 'CT 300 POWER · A');
      expect(label.x).toBeCloseTo((pts[0][0] + pts[3][0]) / 2, 1);
      expect(label.rot).toBeCloseTo(0, 5);
      expect(label.y).toBeGreaterThan(pts[0][1]); // the baseline below the line, so the text is centred on it
      expect(d.legendSvg).toMatch(/LEGEND · CONTAINMENT LAYOUT/);
      expect(d.legendSvg).toMatch(/>CT 300 POWER · A<\/text>.*>16\.0 m<\/text>/s);
      expect(d.legendSvg).toContain('Distribution board');
      expect(d.legendSvg).not.toContain('Cable route');
      // Black and white only.
      expect([...d.svg.matchAll(/(?:fill|stroke)="(#[0-9a-f]{3,6})"/gi)].every((m) => /^#(000|fff|8c8c8c)$/i.test(m[1]))).toBe(true);
      // At 1:50 it is 320 mm, too long for A3, and the paper follows.
      const big = planDrawing(p, { ...sheetOf(p, 'containment').sheets[0], scale: '1:50' })!;
      const at50 = pathPts(heavy(big.svg));
      expect(at50[3][0] - at50[0][0]).toBeCloseTo(320, 1);
      expect(big.size).toBe('A2');
    });

    it('reads the drawing in the units of its plan file', () => {
      const inMetres = drawn(villa(), [tray('S1', [[2, 3], [18, 3]])], 6);
      const pts = pathPts(heavy(planDrawing(inMetres, sheetOf(inMetres, 'containment').sheets[0])!.svg));
      expect(pts[3][0] - pts[0][0]).toBeCloseTo(160, 1);
      // The engineer's choice for the file wins over what the drawing says.
      const chosen = { ...inMetres, cadPlanUnits: { 'gf.dwg': 'mm' as const } };
      const small = pathPts(heavy(planDrawing(chosen, sheetOf(chosen, 'containment').sheets[0])!.svg));
      expect(small[small.length - 1][0] - small[0][0]).toBeCloseTo(0.16, 1);
    });

    it('takes the paper from the runs as well as the rooms', () => {
      const p = drawn(villa(), [tray('S1', [[2000, 3000], [40000, 3000]])]); // past the 20 m room: 42 m wide, 420 mm at 1:100
      expect(planDrawing(p, sheetOf(p, 'containment').sheets[0])!.size).toBe('A2');
    });

    it('turns a label with its run, never upside down', () => {
      const p = drawn(villa(), [tray('S1', [[3000, 11000], [3000, 1000]])]); // drawn downward
      const d = planDrawing(p, sheetOf(p, 'containment').sheets[0])!;
      expect(textsOf(d.svg, 'CT 300 POWER · A')[0].rot).toBeCloseTo(-90, 1); // reads up the sheet
      const [page] = buildSheetDxfPages(p, d.svg, d.size, { no: 'E-CNT-001', title: 'Containment', index: 1, count: 1, legendSvg: d.legendSvg, scale: '1:100' });
      expect(page.data).toMatch(/CT 300 POWER - A/);
      expect(page.data).toMatch(/\n50\r?\n90\r?\n/); // the same turn in the DXF
    });

    it('tags cable routes with their cable and size, stacking the tags of routes on one path', () => {
      const path: Pt[] = [[2000, 5000], [18000, 5000]];
      const p = drawn(villa(), [route('S1', path, 'DB-GF1-Y1'), route('S2', path, 'INC-DBGF1'), route('S3', path, 'GONE')]);
      const d = planDrawing(p, sheetOf(p, 'containment').sheets[0])!;
      expect(pathPts(dashed(d.svg))).toHaveLength(4); // two routes; the one whose circuit is gone is left off
      const texts = [...d.svg.matchAll(/transform="rotate[^>]*>([^<]+)</g)].map((m) => m[1]);
      expect(texts).toHaveLength(2);
      expect(texts[0]).toMatch(/^DB-GF1\/Y1 · \dC × [\d.]+ mm²$/);
      expect(texts[1]).toMatch(/→ DB-GF1 · /);
      expect(d.svg).not.toContain('GONE');
      const [a] = textsOf(d.svg, texts[0]), [b] = textsOf(d.svg, texts[1]);
      expect(a.x).toBeCloseTo(b.x, 1);
      expect(a.y - b.y).toBeCloseTo((5 / 3) * 2.5, 1); // a line's spacing: 5/3 of the capitals' height
      expect(d.legendSvg).toContain('Cable route, with its cable and size');
      // Only the plan's bits of text survive into R12: the arrow is spelled out.
      const [page] = buildSheetDxfPages(p, d.svg, d.size, { no: 'E-CNT-001', title: 'Containment', index: 1, count: 1, legendSvg: d.legendSvg, scale: '1:100' });
      expect(page.data).toMatch(/ -> DB-GF1 - /);
    });

    it('does not stack tags that do not meet', () => {
      const p = drawn(villa(), [route('S1', [[2000, 5000], [18000, 5000]], 'DB-GF1-Y1'), route('S2', [[2000, 9000], [18000, 9000]], 'DB-GF1-B6')]);
      const d = planDrawing(p, sheetOf(p, 'containment').sheets[0])!;
      const y = [...d.svg.matchAll(/<text x="[\d.-]+" y="([\d.-]+)" transform="rotate/g)].map((m) => Number(m[1]));
      expect(y[0] - y[1]).toBeCloseTo(40, 1); // 4 m apart at 1:100, each its own distance above its line
    });

    it('moves a route\'s tag off a tray label beside it, and never the tray label', () => {
      const p = drawn(villa(), [tray('S1', [[2000, 5000], [18000, 5000]]), route('S2', [[2000, 5300], [18000, 5300]], 'DB-GF1-Y1')]);
      const d = planDrawing(p, sheetOf(p, 'containment').sheets[0])!;
      const line = pathPts(heavy(d.svg))[0][1];
      const [label] = textsOf(d.svg, 'CT 300 POWER · A');
      expect(label.y).toBeCloseTo(line + 0.5 * 2.5, 1); // its capitals centred on the line
      const tag = [...d.svg.matchAll(/<text x="[\d.-]+" y="([\d.-]+)" transform="rotate[^>]*>(DB-GF1[^<]*)</g)][0];
      expect(Number(tag[1])).toBeLessThan(label.y - 2.5);
    });

    it('leaves a route out of a tray label it runs through, but not one running beside it', () => {
      const along = drawn(villa(), [tray('S1', [[2000, 5000], [18000, 5000]]), route('S2', [[2000, 5000], [18000, 5000]], 'DB-GF1-Y1')]);
      const d = planDrawing(along, sheetOf(along, 'containment').sheets[0])!;
      const t = pathPts(heavy(d.svg)), r = pathPts(dashed(d.svg));
      expect(r).toHaveLength(4);
      expect(r[1][0]).toBeCloseTo(t[1][0], 1); // the route stops where the tray's line stops for its label
      expect(r[2][0]).toBeCloseTo(t[2][0], 1);
      // Across a label too, whichever way the label runs.
      const across = drawn(villa(), [tray('S1', [[10000, 2000], [10000, 10000]]), route('S2', [[6000, 6000], [14000, 6000]], 'DB-GF1-Y1')]);
      const cut = pathPts(dashed(planDrawing(across, sheetOf(across, 'containment').sheets[0])!.svg));
      expect(cut).toHaveLength(4);
      expect(cut[2][0] - cut[1][0]).toBeCloseTo(2.5, 1); // the label's height on paper
      // A route a metre to the side is whole.
      const beside = drawn(villa(), [tray('S1', [[2000, 5000], [18000, 5000]]), route('S2', [[2000, 6000], [18000, 6000]], 'DB-GF1-Y1')]);
      expect(pathPts(dashed(planDrawing(beside, sheetOf(beside, 'containment').sheets[0])!.svg))).toHaveLength(2);
    });

    it('counts the fittings on the sheet in the legend', () => {
      const p = drawn(villa(), [tray('S1', [[2000, 2000], [10000, 2000], [10000, 10000]])]);
      const d = planDrawing(p, sheetOf(p, 'containment').sheets[0])!;
      expect(d.legendSvg).toMatch(/>Bend 90° 300<\/text>.*>1<\/text>/s);
      expect(d.legendSvg).toMatch(/>16\.0 m<\/text>/);
    });

    it('labels a run on every part of a split level, except a piece too short for its label', () => {
      // 202 m wide: three A1 parts of 67.3 m, split at x = 66.3 and 133.7 m.
      const p = drawn(villa(200), [tray('S1', [[5000, 3000], [195000, 3000]]), tray('S2', [[10000, 8000], [66800, 8000]], 150, 'ELV', 'B')]);
      const { set, sheets } = sheetOf(p, 'containment');
      expect(sheets.map((s) => s.number)).toEqual(['E-CNT-001', 'E-CNT-002', 'E-CNT-003']);
      const numberOf = (part: number) => set.sheets.find((x) => x.part === part)?.number;
      const [a, b, c] = sheets.map((s) => planDrawing(p, s, numberOf)!);
      for (const d of [a, b, c]) expect(textsOf(d.svg, 'CT 300 POWER · A')).toHaveLength(1);
      expect(b.svg).toContain('MATCH LINE · SEE E-CNT-001');
      // The second tray ends 0.5 m into part 2: its label stays on part 1, but the piece is drawn and counted.
      expect(textsOf(a.svg, 'CT 150 ELV · B')).toHaveLength(1);
      expect(textsOf(b.svg, 'CT 150 ELV · B')).toHaveLength(0);
      expect(b.legendSvg).toMatch(/>CT 150 ELV · B<\/text>.*>0\.5 m<\/text>/s);
      // The tray's lengths on the three sheets add up to the run.
      const shown = [a, b, c].map((d) => Number(new RegExp('>CT 300 POWER · A</text>.*?>([\\d.]+) m</text>', 's').exec(d.legendSvg)![1]));
      expect(shown.reduce((t, m) => t + m, 0)).toBeCloseTo(190, 0);
    });

    it('keeps a short run\'s label when the whole run shows', () => {
      const p = drawn(villa(200), [tray('S1', [[10000, 3000], [11000, 3000]])]); // 1 m, shorter than its label
      const parts = sheetOf(p, 'containment').sheets.map((s) => planDrawing(p, s)!);
      expect(parts.flatMap((d) => textsOf(d.svg, 'CT 300 POWER · A'))).toHaveLength(1);
    });

    it('explains CT as a cable tray, on the sheet and in its DXF', () => {
      const p = drawn(villa(), [run]);
      const d = planDrawing(p, sheetOf(p, 'containment').sheets[0])!;
      expect(abbreviationsIn(d.svg)).toContainEqual(['CT', 'Cable tray']);
      const html = buildSldSheetHtml(p, d.svg, d.size, { no: 'E-CNT-001', title: 'Containment', index: 1, count: 1, legendSvg: d.legendSvg, scale: '1:100' });
      expect(html).toContain('Cable tray');
      expect(html).not.toContain('Current transformer');
      const [page] = buildSheetDxfPages(p, d.svg, d.size, { no: 'E-CNT-001', title: 'Containment', index: 1, count: 1, legendSvg: d.legendSvg, scale: '1:100' });
      expect(page.data).toContain('Cable tray');
      expect(page.data).not.toContain('Current transformer');
      // The other layouts give it no meaning of their own.
      expect(planDrawing(p, sheetOf(p, 'lighting').sheets[0])!.svg).not.toContain('data-abbr');
    });

    it('notes how to read the sheet', () => {
      const p = drawn(villa(), [run]);
      const notes = planNotes(p, sheetOf(p, 'containment').sheets[0]);
      expect(notes.some((n) => /Cable trays as a single line/.test(n))).toBe(true);
      expect(notes.some((n) => /Circuit tags/.test(n))).toBe(false);
      expect(notes.some((n) => /not for construction/.test(n))).toBe(true);
    });
  });

  describe('fingerprint: an issued plan sheet is changed when what it draws changes', () => {
    const lightsMoved = (p: Project): Project => ({ ...p, lvPoints: p.lvPoints!.map((d) => (d.type === 'ltg' ? { ...d, x: d.x + 1 } : d)) });
    const socketMoved = (p: Project): Project => ({ ...p, lvPoints: p.lvPoints!.map((d) => (d.type === 's13' ? { ...d, x: d.x - 1 } : d)) });
    const hashOf = (p: Project, type: PlanType) => { const { set, sheets } = sheetOf(p, type); return (q: Project) => sheetHash(q, set, sheets[0]); };

    it('a device changes its own layout only', () => {
      const p = villa();
      const lighting = hashOf(p, 'lighting'), power = hashOf(p, 'power');
      expect(lighting(lightsMoved(p))).not.toBe(lighting(p));
      expect(power(lightsMoved(p))).toBe(power(p));
      expect(power(socketMoved(p))).not.toBe(power(p));
      expect(lighting(socketMoved(p))).toBe(lighting(p));
    });

    it('the DB, the rooms, the wiring tag and the scale change it; another level does not', () => {
      const p = villa();
      const { set, sheets: [s] } = sheetOf(p);
      const h = sheetHash(p, set, s);
      const hash = (q: Project) => sheetHash(q, set, s);
      expect(hash({ ...p, boards: p.boards.map((b) => (b.id === 'DB-GF1' ? { ...b, planPoint: { x: 2, y: 2 } } : b)) })).not.toBe(h);
      expect(hash({ ...p, building: { ...p.building!, rooms: p.building!.rooms!.map((r) => ({ ...r, name: 'Hall' })) } })).not.toBe(h);
      expect(hash({ ...p, feeders: p.feeders.map((f) => (f.id === 'DB-GF1-Y1' ? { ...f, cableCsaMm2: 4 } : f)) })).not.toBe(h);
      expect(hash({ ...p, feeders: p.feeders.map((f) => (f.id === 'DB-GF1-Y1' ? { ...f, breakerRatingA: 32 } : f)) })).toBe(h); // not printed here
      expect(hash({ ...p, cadLength: { dropM: 3 } })).not.toBe(h); // the tag's length
      expect(sheetHash(p, set, { ...s, scale: '1:50' })).not.toBe(h);
      const ff = placeLvPoint(p, { building: 'V', level: 'FF' }, 'ltg', 'DB-GF1-R3', 5, 5).project;
      expect(hash(ff)).toBe(h);
      // A wired circuit's points on another level do change it: its length is on the tag.
      expect(hash(placeLvPoint(p, { building: 'V', level: 'FF' }, 'ltg', 'DB-GF1-Y1', 5, 5).project)).not.toBe(h);
    });

    it('the runs drawn, and the cable a route is tagged with, change a containment sheet', () => {
      const p = drawn(villa(), [tray('S1', [[2000, 3000], [18000, 3000]]), route('S2', [[2000, 5000], [18000, 5000]], 'DB-GF1-Y1')]);
      const { set, sheets: [s] } = sheetOf(p, 'containment');
      const h = sheetHash(p, set, s);
      const items = p.cadSketch![0].items;
      const hash = (q: Project) => sheetHash(q, set, s);
      expect(hash(drawn(p, [{ ...items[0], pts: [[2000, 3000], [19000, 3000]] }, items[1]]))).not.toBe(h);
      expect(hash(drawn(p, [{ ...items[0], tray: { widthMm: 450, service: 'Power', route: 'A' } }, items[1]]))).not.toBe(h);
      expect(hash(drawn(p, [items[0]]))).not.toBe(h);
      expect(hash({ ...p, feeders: p.feeders.map((f) => (f.id === 'DB-GF1-Y1' ? { ...f, cableCsaMm2: 4 } : f)) })).not.toBe(h);
      expect(hash(drawn(p, items, 6))).not.toBe(h); // the plan now reads in metres
      expect(hash(drawn(p, [...items, { id: 'S9', kind: 'line', layer: 'LV-SKETCH', pts: [[0, 0], [5, 5]] }]))).not.toBe(h); // drawn work prints too
      // What the sheet does not draw: the lights.
      expect(hash(lightsMoved(p))).toBe(h);
    });

    it('an ELV sheet follows its devices', () => {
      const device = { id: 'E1', type: 'smoke-detector' as const, buildingId: 'V', levelId: 'GF', x: 5, y: 5 };
      const p: Project = { ...villa(), elvDevices: [device] };
      const elv = hashOf(p, 'elv');
      expect(elv({ ...p, elvDevices: [{ ...device, x: 6 }] })).not.toBe(elv(p));
      expect(elv(lightsMoved(p))).toBe(elv(p));
    });

    it('flags a sheet issued now; one issued before keeps its fingerprint', () => {
      const p = villa();
      const { set, sheets: [s] } = sheetOf(p);
      const issued = issueSheets(set, [s.id], { date: '2026-11-01', purpose: 'FOR APPROVAL', description: '', bump: true }, undefined, (x) => sheetHash(p, set, x)).set;
      expect(sheetChecks(p, issued).some((c) => c.text.includes('changed since'))).toBe(false);
      expect(sheetChecks(lightsMoved(p), issued).some((c) => c.text.includes(`${s.number} changed since`))).toBe(true);
      const before: DrawingSheet = { ...s, issuedHash: 'x', issuedHashV: 2 };
      expect(sheetHash(lightsMoved(p), set, before)).toBe(sheetHash(p, set, before));
    });
  });
});
