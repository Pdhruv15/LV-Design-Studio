import type { SketchItem } from '../types';
import { dimMeasure, type DimLook } from './cadSketch';
import { parseFrame, parseJust, rejustified } from './cadText';
import { noteAttached, noteFromText, parseAttach, plainText } from './cadMtext';
import { withMleaderText } from './cadMleader';
import { DIM_ARROWS, lookOf, STANDARD, type CadDimStyle, type CadMleaderStyle } from './cadStyles';
import { cleanTag } from './cadAttributes';
import { hatchArea, HATCH_IDS, type HatchPattern } from './cadAnnotate';
import { defOf, type CustomPattern } from './cadHatch';
import { attdefsOf, attrValue, blockDefOf, type CadBlockDef } from './cadBlocks';
import { DATA_TABLE_KINDS } from './cadTable';

type Pt = [number, number];

/** Design CAD → Properties palette: the geometry, text, hatch, dimension, leader, table and block data of drawn objects,
 * read and set in metres (to the drawing's units by `k`, metres per drawing unit) and degrees. An edit keeps the
 * object's id, layer, tray route and cable, so what links to it (schedules, fittings, circuits by feeder) stays.
 * Several objects take the same value each. */

/** The kind a value belongs to: the Geometry section shows when all the objects are of one of these. */
export type GeomKind = 'line' | 'xline' | 'ray' | 'leader' | 'pline' | 'circle' | 'arc' | 'ellipse' | 'cloud' | 'tray' | 'cable' | 'text' | 'mtext' | 'mleader' | 'dim' | 'dimang' | 'point' | 'insert' | 'attdef' | 'dtable';
export const geomKind = (it: SketchItem): GeomKind =>
  it.dtable ? 'dtable'
  : it.tray ? 'tray'
  : it.cable ? 'cable'
  : it.cloud ? 'cloud'
  : it.leader ? 'leader'
  : it.infinite ?? (it.dimKind === 'angular' ? 'dimang' : it.kind);

/** What an object is, as the palette and the toolbar beside it name it. */
export const kindLabel = (it: SketchItem) => (it.dtable ? 'Table' : it.hatch ? 'Hatch' : it.tray ? 'Cable tray' : it.cable ? 'Cable route' : it.cloud ? 'Revision cloud' : it.leader ? 'Leader' : it.mask && it.kind === 'pline' ? 'Mask'
  : it.infinite === 'xline' ? 'Construction line' : it.infinite === 'ray' ? 'Ray'
  : it.kind === 'dim' ? (it.dimKind ? { radius: 'Radius dimension', diameter: 'Diameter dimension', angular: 'Angular dimension', arclen: 'Arc length dimension', jogged: 'Jogged radius dimension', ordinate: 'Ordinate dimension' }[it.dimKind] : 'Dimension')
  : { line: 'Line', pline: it.closed ? 'Closed polyline' : 'Polyline', circle: 'Circle', arc: 'Arc', ellipse: 'Ellipse', text: 'Text', mtext: 'Note', mleader: 'Multileader', point: 'Point', insert: 'Block', attdef: 'Attribute' }[it.kind]);

export type PropKey = 'sx' | 'sy' | 'ex' | 'ey' | 'dx' | 'dy' | 'len' | 'ang' | 'cx' | 'cy' | 'r' | 'diam' | 'circ' | 'area'
  | 'a0' | 'a1' | 'sweep' | 'arclen' | 'asx' | 'asy' | 'aex' | 'aey'
  | 'rx' | 'ry' | 'eratio' | 'arc' | 'cloudRev' | 'vx' | 'vy' | 'bulge' | 'closed' | 'vcount' | 'rectSize'
  | 'width' | 'service' | 'troute' | 'cfeeder'
  | 'text' | 'tstyle' | 'h' | 'rot' | 'just' | 'frame' | 'mask' | 'lsp'
  | 'measured' | 'override' | 'dstyle' | 'dprec' | 'darrow' | 'dsize' | 'dext'
  | 'boxw' | 'attach' | 'block' | 'bscale'
  | 'tag' | 'prompt' | 'attInv' | 'attConst' | 'attPreset' | 'attLock'
  | 'mlstyle' | 'mlarrow' | 'mlsize' | 'mlland' | 'mlframe' | 'mlcount'
  | 'htype' | 'hpattern' | 'hscale' | 'hangle' | 'hox' | 'hoy' | 'hislands' | 'hassoc' | 'harea'
  | 'tsource' | 'tscope' | 'theading' | 'tx' | 'ty' | 'th';
export interface PropDef { key: PropKey; label: string; unit?: 'm' | 'deg'; ro?: boolean; text?: boolean }

const L = (key: PropKey, label: string, more: Partial<PropDef> = {}): PropDef => ({ key, label, unit: 'm', ...more });
const A = (key: PropKey, label: string, more: Partial<PropDef> = {}): PropDef => ({ key, label, unit: 'deg', ...more });
const T = (key: PropKey, label: string, more: Partial<PropDef> = {}): PropDef => ({ key, label, text: true, ...more });

/** Whether a closed polyline is a 4-vertex axis-aligned rectangle with no arc bulges. */
export function isOrthoRect(it: SketchItem): boolean {
  if (it.kind !== 'pline' || !it.closed || it.pts.length !== 4 || it.bulges?.some((b) => Math.abs(b) > 1e-9)) return false;
  let w = 0, h = 0;
  for (let i = 0; i < 4; i += 1) {
    const a = it.pts[i], b = it.pts[(i + 1) % 4];
    const dx = Math.abs(b[0] - a[0]), dy = Math.abs(b[1] - a[1]);
    const tol = 1e-6 * Math.max(1, dx, dy);
    if (dx <= tol && dy > tol) h = Math.max(h, dy);
    else if (dy <= tol && dx > tol) w = Math.max(w, dx);
    else return false;
  }
  return w > 0 && h > 0;
}

/** The Geometry rows of a kind (a polyline's X and Y are those of the vertex shown); a line of several segments takes no
 * typed length or angle. */
export function geometryRows(kind: GeomKind, items: SketchItem[]): PropDef[] {
  const straight = items.every((it) => it.pts.length === 2);
  switch (kind) {
    case 'line': return [L('sx', 'Start X'), L('sy', 'Start Y'), L('ex', 'End X'), L('ey', 'End Y'), L('dx', 'Delta X', { ro: true }), L('dy', 'Delta Y', { ro: true }), L('len', 'Length', { ro: !straight }), A('ang', 'Angle', { ro: !straight })];
    case 'xline': case 'ray': return [L('sx', 'Base X'), L('sy', 'Base Y'), L('ex', 'Through X'), L('ey', 'Through Y'), A('ang', 'Angle')];
    case 'leader': return [L('vx', 'Vertex X'), L('vy', 'Vertex Y'), L('len', 'Length', { ro: true }), T('vcount', 'Vertices', { ro: true })];
    case 'circle': return [L('cx', 'Centre X'), L('cy', 'Centre Y'), L('r', 'Radius'), L('diam', 'Diameter'), L('circ', 'Circumference', { ro: true }), T('area', 'Area', { ro: true })];
    case 'arc': return [L('cx', 'Centre X'), L('cy', 'Centre Y'), L('r', 'Radius'), A('a0', 'Start angle'), A('a1', 'End angle'), A('sweep', 'Total angle', { ro: true }), L('arclen', 'Arc length', { ro: true }), L('asx', 'Start X', { ro: true }), L('asy', 'Start Y', { ro: true }), L('aex', 'End X', { ro: true }), L('aey', 'End Y', { ro: true })];
    case 'ellipse': return [L('cx', 'Centre X'), L('cy', 'Centre Y'), L('rx', 'Major radius'), L('ry', 'Minor radius'), { key: 'eratio', label: 'Radius ratio' }, A('ang', 'Rotation'), L('circ', 'Circumference', { ro: true }), T('area', 'Area', { ro: true })];
    case 'cloud': return [L('vx', 'X'), L('vy', 'Y'), L('len', 'Outline length', { ro: true }), L('arc', 'Arc length'), T('cloudRev', 'Reverse')];
    case 'pline': {
      const allClosed = items.length > 0 && items.every((it) => it.closed);
      const allRect = allClosed && items.every(isOrthoRect);
      return [
        L('vx', 'Vertex X'), L('vy', 'Vertex Y'), { key: 'bulge', label: 'Segment bulge' },
        L('len', allClosed ? 'Perimeter' : 'Length', { ro: true }),
        ...(allClosed ? [T('area', 'Area', { ro: true })] : []),
        T('closed', 'Closed'),
        T('vcount', 'Vertices', { ro: true }),
        ...(allRect ? [T('rectSize', 'Width × Height', { ro: true })] : [])
      ];
    }
    case 'tray': return [T('width', 'Width'), T('service', 'Service'), T('troute', 'Route'), L('vx', 'X'), L('vy', 'Y'), L('len', 'Length', { ro: true })];
    case 'cable': return [T('cfeeder', 'Feeder'), L('vx', 'X'), L('vy', 'Y'), L('len', 'Route length', { ro: true })];
    case 'point': return [L('sx', 'X'), L('sy', 'Y')];
    case 'text': case 'mtext': return [L('sx', 'Position X'), L('sy', 'Position Y')];
    case 'mleader': return [L('sx', 'Landing X'), L('sy', 'Landing Y')];
    case 'insert': return [T('block', 'Block name', { ro: true }), L('sx', 'Position X'), L('sy', 'Position Y'), { key: 'bscale', label: 'Scale' }, A('rot', 'Rotation')];
    case 'attdef': return [T('tag', 'Tag'), T('prompt', 'Prompt'), T('text', 'Default'), L('sx', 'Position X'), L('sy', 'Position Y'), L('h', 'Height'), A('rot', 'Rotation'), T('just', 'Justify'), T('attInv', 'Invisible'), T('attConst', 'Constant'), T('attPreset', 'Preset'), T('attLock', 'Lock position')];
    case 'dtable': return [T('tsource', 'Source', { ro: true }), T('tscope', 'Scope'), T('theading', 'Heading'), L('tx', 'Position X', { ro: true }), L('ty', 'Position Y', { ro: true }), L('th', 'Text height', { ro: true })];
    default: return [];
  }
}

/** The Text rows: contents, style, height and rotation; for a dimension its measured value, override, style, rotation
 * and precision; for a note its box's width, line spacing and anchor. */
export function textRows(kind: GeomKind): PropDef[] {
  if (kind === 'text') return [T('text', 'Contents'), T('tstyle', 'Style'), L('h', 'Height'), A('rot', 'Rotation'), T('just', 'Justify'), T('frame', 'Frame'), T('mask', 'Background mask')];
  if (kind === 'mtext') return [T('text', 'Contents'), T('tstyle', 'Style'), L('h', 'Height'), L('boxw', 'Width'), { key: 'lsp', label: 'Line spacing' }, A('rot', 'Rotation'), T('attach', 'Justify'), T('mask', 'Background mask')];
  if (kind === 'mleader') return [T('text', 'Contents'), T('mlstyle', 'Style'), L('h', 'Text height'), L('boxw', 'Text width'), T('mlarrow', 'Arrowhead'), L('mlsize', 'Arrow size'), L('mlland', 'Landing'), T('mlframe', 'Frame'), T('mlcount', 'Leaders', { ro: true })];
  if (kind === 'dim') return [L('measured', 'Measured', { ro: true }), T('override', 'Text override'), T('dstyle', 'Dim style'), L('h', 'Text height'), A('rot', 'Text rotation'), T('dprec', 'Precision')];
  if (kind === 'dimang') return [A('measured', 'Measured', { ro: true }), T('override', 'Text override'), T('dstyle', 'Dim style'), L('h', 'Text height'), A('rot', 'Text rotation'), T('dprec', 'Precision')];
  return [];
}

/** The Lines & Arrows rows for dimensions: arrowhead, arrow size and extension line visibility. */
export function dimArrowRows(kind: GeomKind): PropDef[] {
  if (kind === 'dim' || kind === 'dimang') return [T('darrow', 'Arrowhead'), L('dsize', 'Arrow size'), T('dext', 'Ext line 1 / 2')];
  return [];
}

/** The Hatch rows (when every object picked is a hatch): type, pattern, spacing on paper (mm), angle, the pattern's
 * origin, islands, whether it follows its boundary, and its net area. */
export const hatchRows = (): PropDef[] => [
  T('htype', 'Type'), T('hpattern', 'Pattern'), { key: 'hscale', label: 'Spacing (paper mm)' }, A('hangle', 'Angle'),
  L('hox', 'Origin X'), L('hoy', 'Origin Y'), T('hislands', 'Islands', { ro: true }), T('hassoc', 'Associative'), T('harea', 'Net area', { ro: true })
];

const len = (pts: Pt[], closed?: boolean) => pts.slice(1).reduce((t, q, i) => t + Math.hypot(q[0] - pts[i][0], q[1] - pts[i][1]), 0) + (closed && pts.length > 2 ? Math.hypot(pts[0][0] - pts[pts.length - 1][0], pts[0][1] - pts[pts.length - 1][1]) : 0);
const deg = (a: number) => (((a * 180) / Math.PI) % 360 + 360) % 360;
const rad = (d: number) => (d * Math.PI) / 180;
const vIdx = (it: SketchItem, v: number) => Math.max(0, Math.min(it.pts.length - 1, v));
const measuredOf = (it: SketchItem) => dimMeasure(it);

const arcSweepRad = (a0: number, a1: number) => {
  const d = ((a1 - a0) % (2 * Math.PI) + 2 * Math.PI) % (2 * Math.PI);
  return d < 1e-9 ? 2 * Math.PI : d;
};

const ellipseCircumference = (a: number, b: number) => Math.PI * (3 * (a + b) - Math.sqrt(Math.max(0, (3 * a + b) * (a + 3 * b))));

/** Closed polyline area (drawing units²), including any circular arc bulge segments. */
function plineArea(it: Pick<SketchItem, 'pts' | 'bulges'>): number {
  const p = it.pts;
  if (p.length < 3) return 0;
  let s = 0;
  for (let i = 0; i < p.length; i += 1) {
    const a = p[i], b = p[(i + 1) % p.length];
    s += (a[0] * b[1] - b[0] * a[1]) / 2;
    const bulge = it.bulges?.[i] ?? 0;
    if (Math.abs(bulge) > 1e-9) {
      const chord = Math.hypot(b[0] - a[0], b[1] - a[1]);
      const th = 4 * Math.atan(Math.abs(bulge));
      const r = chord / (2 * Math.sin(th / 2));
      s += 0.5 * r * r * (th - Math.sin(th)) * Math.sign(bulge);
    }
  }
  return Math.abs(s);
}

const defaultDimLook = (it: SketchItem, k: number): DimLook => {
  const h = it.h ?? 0.25 / k;
  return { arrow: 'tick', size: h * 0.8, off: h * 0.3, ext: h * 0.5, unit: 'm', decimals: 2 };
};

export const DIM_PRECS = ['0', '0.0', '0.00', '0.000', '0.0000'] as const;
export const DIM_EXT_OPTS = ['On / On', 'Off / On', 'On / Off', 'Off / Off'] as const;

/** A value of an object: metres or degrees as a number, else text (undefined when it has none). */
export function propValue(it: SketchItem, key: PropKey, k: number, v = 0): number | string | undefined {
  const p = it.pts, last = p[p.length - 1];
  switch (key) {
    case 'sx': return p[0][0] * k;
    case 'sy': return p[0][1] * k;
    case 'ex': return last[0] * k;
    case 'ey': return last[1] * k;
    case 'dx': return (last[0] - p[0][0]) * k;
    case 'dy': return (last[1] - p[0][1]) * k;
    case 'len': return len(p, it.closed) * k;
    case 'ang': return it.kind === 'ellipse' ? deg(Math.atan2(it.ax?.[1] ?? 0, it.ax?.[0] ?? 1)) : deg(Math.atan2(last[1] - p[0][1], last[0] - p[0][0]));
    case 'rx': return it.ax ? Math.hypot(it.ax[0], it.ax[1]) * k : undefined;
    case 'ry': return it.ax ? Math.hypot(it.ax[0], it.ax[1]) * (it.ratio ?? 1) * k : undefined;
    case 'eratio': return it.kind === 'ellipse' ? it.ratio ?? 1 : undefined;
    case 'arc': return it.cloud !== undefined ? it.cloud * k : undefined;
    case 'cloudRev': return it.cloud !== undefined ? (it.cloudRev ? 'Yes' : 'No') : undefined;
    case 'cx': return p[0][0] * k;
    case 'cy': return p[0][1] * k;
    case 'r': return (it.r ?? 0) * k;
    case 'diam': return it.kind === 'circle' ? (it.r ?? 0) * 2 * k : undefined;
    case 'circ': {
      if (it.kind === 'circle') return 2 * Math.PI * (it.r ?? 0) * k;
      if (it.kind === 'ellipse' && it.ax) {
        const a = Math.hypot(it.ax[0], it.ax[1]) * k;
        return ellipseCircumference(a, a * (it.ratio ?? 1));
      }
      return undefined;
    }
    case 'area': {
      if (it.kind === 'circle') return `${(Math.PI * ((it.r ?? 0) * k) ** 2).toFixed(2)} m²`;
      if (it.kind === 'ellipse' && it.ax) {
        const a = Math.hypot(it.ax[0], it.ax[1]) * k;
        return `${(Math.PI * a * a * (it.ratio ?? 1)).toFixed(2)} m²`;
      }
      if (it.kind === 'pline' && it.closed) return `${(plineArea(it) * k * k).toFixed(2)} m²`;
      return undefined;
    }
    case 'a0': return deg(it.a0 ?? 0);
    case 'a1': return deg(it.a1 ?? 0);
    case 'sweep': return it.kind === 'arc' ? (arcSweepRad(it.a0 ?? 0, it.a1 ?? 0) * 180) / Math.PI : undefined;
    case 'arclen': return it.kind === 'arc' ? (it.r ?? 0) * k * arcSweepRad(it.a0 ?? 0, it.a1 ?? 0) : undefined;
    case 'asx': return it.kind === 'arc' ? (p[0][0] + (it.r ?? 0) * Math.cos(it.a0 ?? 0)) * k : undefined;
    case 'asy': return it.kind === 'arc' ? (p[0][1] + (it.r ?? 0) * Math.sin(it.a0 ?? 0)) * k : undefined;
    case 'aex': return it.kind === 'arc' ? (p[0][0] + (it.r ?? 0) * Math.cos(it.a1 ?? 0)) * k : undefined;
    case 'aey': return it.kind === 'arc' ? (p[0][1] + (it.r ?? 0) * Math.sin(it.a1 ?? 0)) * k : undefined;
    case 'vx': return p[vIdx(it, v)][0] * k;
    case 'vy': return p[vIdx(it, v)][1] * k;
    case 'bulge': return it.kind === 'pline' && !it.cloud ? it.bulges?.[vIdx(it, v)] ?? 0 : undefined;
    case 'closed': return it.closed ? 'Yes' : 'No';
    case 'vcount': return String(p.length);
    case 'rectSize': {
      if (!isOrthoRect(it)) return undefined;
      const xs = p.map((q) => q[0]), ys = p.map((q) => q[1]);
      const w = (Math.max(...xs) - Math.min(...xs)) * k, h = (Math.max(...ys) - Math.min(...ys)) * k;
      return `${w.toFixed(2)} × ${h.toFixed(2)} m`;
    }
    case 'just': return it.kind === 'text' || it.kind === 'attdef' ? it.just ?? 'L' : undefined;
    case 'tstyle': return it.kind === 'text' || it.kind === 'mtext' ? it.textStyle ?? STANDARD : undefined;
    case 'frame': return it.kind === 'text' ? it.frame ?? 'none' : undefined;
    case 'mask': return it.kind === 'text' || it.kind === 'mtext' ? (it.mask ? 'Yes' : 'No') : undefined;
    case 'lsp': return it.kind === 'mtext' ? it.lsp ?? 1 : undefined;
    case 'width': return it.tray ? String(it.tray.widthMm) : undefined;
    case 'service': return it.tray?.service ?? '';
    case 'troute': return it.tray?.route ?? '';
    case 'cfeeder': return it.cable?.feederId ?? '';
    case 'text': return it.kind === 'mtext' || it.kind === 'mleader' ? plainText(it) : it.text ?? '';
    case 'mlstyle': return it.ml ? it.ml.style : undefined;
    case 'mlarrow': return it.ml?.arrow;
    case 'mlsize': return it.ml ? it.ml.size * k : undefined;
    case 'mlland': return it.ml ? it.ml.land * k : undefined;
    case 'mlframe': return it.kind === 'mleader' ? (it.ml?.frame ? 'Yes' : 'No') : undefined;
    case 'mlcount': return it.kind === 'mleader' ? String(it.pts.length - 1) : undefined;
    case 'boxw': return it.kind === 'mtext' || it.kind === 'mleader' ? (it.w ?? 0) * k : undefined;
    case 'block': return it.kind === 'insert' ? it.block ?? '' : undefined;
    case 'tag': return it.kind === 'attdef' ? it.tag ?? '' : undefined;
    case 'prompt': return it.kind === 'attdef' ? it.prompt ?? '' : undefined;
    case 'attInv': return it.kind === 'attdef' ? (it.att?.invisible ? 'Yes' : 'No') : undefined;
    case 'attConst': return it.kind === 'attdef' ? (it.att?.constant ? 'Yes' : 'No') : undefined;
    case 'attPreset': return it.kind === 'attdef' ? (it.att?.preset ? 'Yes' : 'No') : undefined;
    case 'attLock': return it.kind === 'attdef' ? (it.att?.lock ? 'Yes' : 'No') : undefined;
    case 'bscale': return it.kind === 'insert' ? it.sc ?? 1 : undefined;
    case 'attach': return it.kind === 'mtext' ? it.just ?? 'TL' : undefined;
    case 'h': return it.h !== undefined ? it.h * k : undefined;
    case 'rot': return deg(it.rot ?? 0);
    case 'htype': return it.hatch ? (defOf(it.hatch).solid ? 'Solid' : 'Pattern') : undefined;
    case 'hpattern': return it.hatch ? (it.hatch.custom?.name ?? it.hatch.pattern.toUpperCase()) : undefined;
    case 'hscale': return it.hatch?.scale;
    case 'hangle': return it.hatch ? deg(rad(it.hatch.angle)) : undefined;
    case 'hox': return it.hatch ? (it.hatch.origin?.[0] ?? 0) * k : undefined;
    case 'hoy': return it.hatch ? (it.hatch.origin?.[1] ?? 0) * k : undefined;
    case 'hislands': return it.hatch ? String(it.holes?.length ?? 0) : undefined;
    case 'hassoc': return it.hatch ? (it.assoc?.length ? 'Yes' : 'No') : undefined;
    case 'harea': return it.hatch ? `${(hatchArea(it) * k * k).toFixed(2)} m²` : undefined;
    case 'measured': return it.dimKind === 'angular' ? measuredOf(it) : measuredOf(it) * k;
    // A dimension of a style has text only when typed over; one drawn before styles keeps its length as its text.
    case 'override': return it.look ? it.text ?? '' : it.text !== undefined && it.text !== (measuredOf(it) * k).toFixed(2) ? it.text : '';
    case 'dstyle': return it.kind === 'dim' ? it.dimStyle ?? STANDARD : undefined;
    case 'dprec': {
      if (it.kind !== 'dim') return undefined;
      const dec = Math.max(0, Math.min(4, Math.round(it.look?.decimals ?? 2)));
      return DIM_PRECS[dec];
    }
    case 'darrow': return it.kind === 'dim' ? it.look?.arrow ?? 'tick' : undefined;
    case 'dsize': return it.kind === 'dim' ? (it.look?.size ?? (it.h ?? 0) * 0.8) * k : undefined;
    case 'dext': return it.kind === 'dim' ? `${it.look?.hideExt1 ? 'Off' : 'On'} / ${it.look?.hideExt2 ? 'Off' : 'On'}` : undefined;
    case 'tsource': return it.dtable ? (it.dtable.kind === 'blank' ? 'Blank table' : DATA_TABLE_KINDS.find((x) => x.id === it.dtable!.kind)?.label ?? it.dtable.kind) : undefined;
    case 'tscope': return it.dtable ? (it.dtable.scope === 'level' ? 'This level' : 'All levels') : undefined;
    case 'theading': return it.dtable ? it.dtable.heading ?? '' : undefined;
    case 'tx': return it.dtable ? it.dtable.at[0] * k : undefined;
    case 'ty': return it.dtable ? it.dtable.at[1] * k : undefined;
    case 'th': return it.dtable ? it.dtable.h * k : undefined;
  }
}

/** The object with a value set (metres or degrees, or text); undefined when it does not take it (the edit is refused). */
export function withProp(it: SketchItem, key: PropKey, value: number | string, k: number, v = 0): SketchItem | undefined {
  const n = typeof value === 'number' ? value : NaN, u = n / k;
  const num = Number.isFinite(n);
  const p = it.pts.map((q): Pt => [q[0], q[1]]), i = p.length - 1;
  const at = (j: number, x?: number, y?: number) => { p[j] = [x ?? p[j][0], y ?? p[j][1]]; return { ...it, pts: p }; };
  switch (key) {
    case 'sx': case 'cx': return num ? at(0, u) : undefined;
    case 'sy': case 'cy': return num ? at(0, undefined, u) : undefined;
    case 'ex': return num ? at(i, u) : undefined;
    case 'ey': return num ? at(i, undefined, u) : undefined;
    case 'vx': return num ? at(vIdx(it, v), u) : undefined;
    case 'vy': return num ? at(vIdx(it, v), undefined, u) : undefined;
    case 'bulge': {
      if (!num || it.kind !== 'pline' || it.cloud || it.tray || it.cable) return undefined;
      const idx = vIdx(it, v);
      if (!it.closed && idx >= p.length - 1) return undefined;
      const bulges = p.map((_, j) => (j === idx ? n : it.bulges?.[j] ?? 0));
      const { bulges: _b, ...rest } = it;
      return bulges.some((b) => Math.abs(b) > 1e-12) ? { ...rest, bulges } : rest;
    }
    case 'len': case 'ang': {
      // An ellipse's rotation: its major axis turned to the angle.
      if (key === 'ang' && it.kind === 'ellipse') {
        if (!num || !it.ax) return undefined;
        const r = Math.hypot(it.ax[0], it.ax[1]);
        return { ...it, ax: [r * Math.cos(rad(n)), r * Math.sin(rad(n))] };
      }
      if (!num || it.kind !== 'line' || p.length !== 2 || (key === 'len' && !!it.infinite)) return undefined;
      const a = key === 'ang' ? rad(n) : Math.atan2(p[1][1] - p[0][1], p[1][0] - p[0][0]);
      const l = key === 'len' ? u : Math.hypot(p[1][0] - p[0][0], p[1][1] - p[0][1]);
      if (!(l > 0)) return undefined;
      return at(1, p[0][0] + l * Math.cos(a), p[0][1] + l * Math.sin(a));
    }
    case 'r': return num && u > 0 && (it.kind === 'circle' || it.kind === 'arc') ? { ...it, r: u } : undefined;
    case 'diam': return num && u > 0 && it.kind === 'circle' ? { ...it, r: u / 2 } : undefined;
    // An ellipse's radii: the major one keeps the minor's length (the longer stays the major axis).
    case 'rx': case 'ry': {
      if (!num || !(u > 0) || it.kind !== 'ellipse' || !it.ax) return undefined;
      const a = Math.hypot(it.ax[0], it.ax[1]), b = a * (it.ratio ?? 1);
      const [na, nb] = key === 'rx' ? [u, b] : [a, u];
      const [ma, mb] = na >= nb ? [na, nb] : [nb, na], th = Math.atan2(it.ax[1], it.ax[0]) + (na >= nb ? 0 : Math.PI / 2);
      return { ...it, ax: [ma * Math.cos(th), ma * Math.sin(th)], ratio: mb / ma };
    }
    case 'eratio': return num && n > 0 && n <= 1 && it.kind === 'ellipse' ? { ...it, ratio: n } : undefined;
    case 'arc': return num && u > 0 && it.cloud !== undefined ? { ...it, cloud: u } : undefined;
    case 'cloudRev': {
      if (it.cloud === undefined) return undefined;
      const rev = String(value) === 'Yes';
      const { cloudRev: _r, ...rest } = it;
      return rev ? { ...rest, cloudRev: true } : rest;
    }
    case 'a0': return num && it.kind === 'arc' ? { ...it, a0: rad(n) } : undefined;
    case 'a1': return num && it.kind === 'arc' ? { ...it, a1: rad(n) } : undefined;
    case 'closed': {
      if (it.kind !== 'pline' || it.tray || it.cable) return undefined;
      const c = String(value) === 'Yes';
      if (c && p.length < 3) return undefined;
      const { closed: _c, ...rest } = it;
      return c ? { ...rest, closed: true } : rest;
    }
    case 'width': { const w = Number(value); return it.tray && w > 0 ? { ...it, tray: { ...it.tray, widthMm: w } } : undefined; }
    case 'service': {
      if (!it.tray) return undefined;
      const { service: _s, ...t } = it.tray, s = String(value).trim();
      return { ...it, tray: s ? { ...t, service: s } : t };
    }
    case 'troute': {
      if (!it.tray) return undefined;
      const { route: _r, ...t } = it.tray, r = String(value).trim();
      return { ...it, tray: r ? { ...t, route: r } : t };
    }
    case 'cfeeder': {
      const f = String(value).trim();
      return it.cable && f ? { ...it, cable: { feederId: f } } : undefined;
    }
    // A note's contents: its paragraphs as plain lines (bold and underline go; the editor keeps them).
    case 'text': return it.kind === 'mleader' ? withMleaderText(it, String(value)) : it.kind === 'mtext' ? (String(value).trim() ? { ...it, note: noteFromText(String(value)) } : undefined) : it.kind === 'attdef' ? { ...it, text: String(value) } : it.kind === 'text' && String(value).trim() ? { ...it, text: String(value) } : undefined;
    case 'tstyle': {
      if (it.kind !== 'text' && it.kind !== 'mtext') return undefined;
      const s = String(value).trim();
      const { textStyle: _ts, ...rest } = it;
      return s && s !== STANDARD ? { ...rest, textStyle: s } : rest;
    }
    case 'lsp': {
      if (!num || !(n > 0) || it.kind !== 'mtext') return undefined;
      const { lsp: _l, ...rest } = it;
      return Math.abs(n - 1) < 1e-9 ? rest : { ...rest, lsp: n };
    }
    case 'mlarrow': { const a = DIM_ARROWS.find((x) => x.id === String(value)); return a && it.ml ? { ...it, ml: { ...it.ml, arrow: a.id } } : undefined; }
    case 'mlsize': return num && n >= 0 && it.ml ? { ...it, ml: { ...it.ml, size: u } } : undefined;
    case 'mlland': return num && n >= 0 && it.ml ? { ...it, ml: { ...it.ml, land: u } } : undefined;
    case 'mlframe': { if (!it.ml) return undefined; const { frame: _f, ...ml } = it.ml; return { ...it, ml: String(value) === 'Yes' ? { ...ml, frame: true } : ml }; }
    case 'tag': { const t = cleanTag(String(value)); return t && it.kind === 'attdef' ? { ...it, tag: t } : undefined; }
    case 'prompt': return it.kind === 'attdef' ? { ...it, prompt: String(value) } : undefined;
    case 'attInv': case 'attConst': case 'attPreset': case 'attLock': {
      if (it.kind !== 'attdef') return undefined;
      const flag = { attInv: 'invisible', attConst: 'constant', attPreset: 'preset', attLock: 'lock' }[key] as 'invisible' | 'constant' | 'preset' | 'lock';
      const on = String(value) === 'Yes';
      const cur = { ...(it.att ?? {}) };
      if (on) cur[flag] = true; else delete cur[flag];
      const { att: _a, ...rest } = it;
      return Object.keys(cur).length ? { ...rest, att: cur } : rest;
    }
    case 'h': return num && u > 0 && (it.kind === 'text' || it.kind === 'mtext' || it.kind === 'mleader' || it.kind === 'attdef' || it.kind === 'dim') ? { ...it, h: u } : undefined;
    case 'boxw': { if (!num || (it.kind !== 'mtext' && it.kind !== 'mleader')) return undefined; const { w: _w, ...rest } = it; return u > 0 ? { ...rest, w: u } : rest; }
    case 'attach': { const j = parseAttach(String(value)); return j && it.kind === 'mtext' ? noteAttached(it, j) : undefined; }
    case 'rot': {
      if (!num || (it.kind !== 'text' && it.kind !== 'mtext' && it.kind !== 'insert' && it.kind !== 'attdef' && it.kind !== 'dim')) return undefined;
      if (it.kind === 'dim') {
        const a = rad(n);
        const { rot: _r, ...rest } = it;
        return Math.abs(deg(a)) < 1e-6 ? rest : { ...rest, rot: a };
      }
      return { ...it, rot: rad(n) };
    }
    case 'htype': {
      if (!it.hatch) return undefined;
      const want = String(value);
      if (want === 'Solid') { const { custom: _c, ...h } = it.hatch; return { ...it, hatch: { ...h, pattern: 'solid' } }; }
      if (want === 'Pattern') {
        if (!defOf(it.hatch).solid) return it;
        const { custom: _c, ...h } = it.hatch;
        return { ...it, hatch: { ...h, pattern: 'ansi31' } };
      }
      return undefined;
    }
    case 'hpattern': return withHatchPattern(it, String(value));
    case 'hscale': return num && n > 0 && it.hatch ? { ...it, hatch: { ...it.hatch, scale: n } } : undefined;
    case 'hangle': return num && it.hatch ? { ...it, hatch: { ...it.hatch, angle: deg(rad(n)) } } : undefined;
    case 'hox': case 'hoy': return num && it.hatch ? { ...it, hatch: { ...it.hatch, origin: [key === 'hox' ? u : it.hatch.origin?.[0] ?? 0, key === 'hoy' ? u : it.hatch.origin?.[1] ?? 0] } } : undefined;
    // Associative: only Yes → No is taken (the hatch keeps its shape); tying one to objects is done when it is made.
    case 'hassoc': { if (!it.hatch || !it.assoc?.length || String(value) !== 'No') return undefined; const { assoc: _a, ...rest } = it; return rest; }
    case 'bscale': return num && n > 0 && it.kind === 'insert' ? { ...it, sc: n } : undefined;
    case 'just': { const j = parseJust(String(value)); return j && it.kind === 'text' ? rejustified(it, j) : j && it.kind === 'attdef' ? { ...it, ...(j === 'L' ? { just: undefined } : { just: j }) } : undefined; }
    case 'frame': { const f = parseFrame(String(value)); if (!f || it.kind !== 'text') return undefined; const { frame: _f, ...rest } = it; return f === 'none' ? rest : { ...rest, frame: f }; }
    case 'mask': { if (it.kind !== 'text' && it.kind !== 'mtext') return undefined; const { mask: _m, ...rest } = it; return String(value) === 'Yes' ? { ...rest, mask: true } : rest; }
    case 'override': {
      if (it.kind !== 'dim') return undefined;
      const t = String(value).trim();
      if (t) return { ...it, text: t };
      // Blank: one of a style (or a radius, diameter or angle) is measured again in its unit and decimals; one drawn
      // before styles gets its length.
      if (it.look || it.dimKind) { const { text: _t, ...rest } = it; return rest; }
      return { ...it, text: (measuredOf(it) * k).toFixed(2) };
    }
    case 'dstyle': {
      if (it.kind !== 'dim') return undefined;
      const s = String(value).trim();
      const { dimStyle: _ds, ...rest } = it;
      return s && s !== STANDARD ? { ...rest, dimStyle: s } : rest;
    }
    case 'dprec': {
      if (it.kind !== 'dim') return undefined;
      const idx = DIM_PRECS.indexOf(String(value) as (typeof DIM_PRECS)[number]);
      if (idx < 0) return undefined;
      const look = { ...(it.look ?? defaultDimLook(it, k)), decimals: idx };
      return { ...it, look };
    }
    case 'darrow': {
      const a = DIM_ARROWS.find((x) => x.id === String(value));
      if (!a || it.kind !== 'dim') return undefined;
      const look = { ...(it.look ?? defaultDimLook(it, k)), arrow: a.id };
      return { ...it, look };
    }
    case 'dsize': {
      if (!num || !(n >= 0) || it.kind !== 'dim') return undefined;
      const look = { ...(it.look ?? defaultDimLook(it, k)), size: u };
      return { ...it, look };
    }
    case 'dext': {
      if (it.kind !== 'dim') return undefined;
      const m = /^(On|Off) \/ (On|Off)$/.exec(String(value));
      if (!m) return undefined;
      const base = { ...(it.look ?? defaultDimLook(it, k)) };
      const { hideExt1: _1, hideExt2: _2, ...rest } = base;
      const look: DimLook = { ...rest, ...(m[1] === 'Off' ? { hideExt1: true } : {}), ...(m[2] === 'Off' ? { hideExt2: true } : {}) };
      return { ...it, look };
    }
    case 'tscope': {
      if (!it.dtable) return undefined;
      const s = String(value) === 'This level' ? 'level' : String(value) === 'All levels' ? 'all' : undefined;
      return s ? { ...it, dtable: { ...it.dtable, scope: s } } : undefined;
    }
    case 'theading': {
      if (!it.dtable) return undefined;
      const h = String(value).trim();
      const { heading: _h, ...dt } = it.dtable;
      return { ...it, dtable: h ? { ...dt, heading: h } : dt };
    }
    default: return undefined;
  }
}

/** Sets a hatch's pattern to a built-in pattern id (case-insensitive) or a loaded custom pattern. */
export function withHatchPattern(it: SketchItem, patternName: string, customPatterns?: readonly CustomPattern[]): SketchItem | undefined {
  if (!it.hatch) return undefined;
  const want = patternName.trim();
  if (!want) return undefined;
  const builtin = HATCH_IDS.find((id) => id.toLowerCase() === want.toLowerCase());
  if (builtin) {
    const { custom: _c, ...h } = it.hatch;
    return { ...it, hatch: { ...h, pattern: builtin as HatchPattern } };
  }
  const custom = customPatterns?.find((c) => c.name.toLowerCase() === want.toLowerCase());
  if (custom) return { ...it, hatch: { ...it.hatch, pattern: custom.name, custom } };
  return undefined;
}

/** Applies a full dimension style (its name, look and paper text height) to a dimension item. */
export function withDimStyle(it: SketchItem, style: CadDimStyle, unitsPerMm: number): SketchItem | undefined {
  if (it.kind !== 'dim') return undefined;
  const { dimStyle: _ds, ...rest } = it;
  return { ...rest, ...(style.name !== STANDARD ? { dimStyle: style.name } : {}), look: lookOf(style, unitsPerMm), h: style.textMm * unitsPerMm };
}

/** Applies a multileader style (its name, arrowhead, size, landing, gap, frame and height) to a multileader item. */
export function withMleaderStyle(it: SketchItem, style: CadMleaderStyle, unitsPerMm: number): SketchItem | undefined {
  if (it.kind !== 'mleader' || !it.ml) return undefined;
  const ml: NonNullable<SketchItem['ml']> = {
    style: style.name,
    arrow: style.arrow,
    size: style.arrowMm * unitsPerMm,
    land: style.landing ? style.landingMm * unitsPerMm : 0,
    gap: style.gapMm * unitsPerMm,
    ...(style.frame ? { frame: true } : {})
  };
  return { ...it, ml, ...(style.textMm > 0 ? { h: style.textMm * unitsPerMm } : {}) };
}

export interface SharedInsertAttr {
  tag: string;
  prompt?: string;
  constant: boolean;
  preset: boolean;
  value: string | 'varies';
}

/** Shared attributes across one or more selected block inserts, in the first block's tag order. Constant attributes
 * are marked read-only; differing values across inserts return `'varies'`. */
export function sharedInsertAttrs(inserts: SketchItem[], blocks: CadBlockDef[]): SharedInsertAttr[] {
  if (!inserts.length || !inserts.every((it) => it.kind === 'insert')) return [];
  const defs = inserts.map((ins) => blockDefOf(blocks, ins.block));
  const attLists = defs.map((d) => attdefsOf(d));
  if (!attLists[0].length) return [];
  const out: SharedInsertAttr[] = [];
  const seen = new Set<string>();
  for (const ad0 of attLists[0]) {
    const tag = ad0.tag ?? '';
    if (!tag || seen.has(tag.toLowerCase())) continue;
    seen.add(tag.toLowerCase());
    const matched = attLists.map((list) => list.find((a) => (a.tag ?? '').toLowerCase() === tag.toLowerCase()));
    if (matched.some((a) => !a)) continue;
    const constant = matched.every((a) => !!a!.att?.constant);
    const preset = matched.every((a) => !!a!.att?.preset);
    const vals = inserts.map((ins, idx) => attrValue(ins, matched[idx]!));
    const same = vals.every((v) => v === vals[0]);
    out.push({ tag, prompt: ad0.prompt || undefined, constant, preset, value: same ? vals[0] : 'varies' });
  }
  return out;
}

/** Updates one attribute tag across all selected inserts in one batch (skips inserts where that tag is constant). */
export function withInsertAttr(inserts: SketchItem[], blocks: CadBlockDef[], tag: string, value: string): SketchItem[] {
  const low = tag.toLowerCase();
  return inserts.map((ins) => {
    if (ins.kind !== 'insert') return ins;
    const ad = attdefsOf(blockDefOf(blocks, ins.block)).find((a) => (a.tag ?? '').toLowerCase() === low);
    if (!ad || ad.att?.constant) return ins;
    const ownTag = ad.tag ?? tag;
    return { ...ins, attrs: { ...ins.attrs, [ownTag]: value } };
  });
}

/** The value shown for several objects: the one they share, else 'varies'. */
export function sharedValue(items: SketchItem[], key: PropKey, k: number, v = 0): number | string | undefined | 'varies' {
  const vals = items.map((it) => propValue(it, key, k, v));
  const first = vals[0];
  const eq = (a: typeof first, b: typeof first) => (typeof a === 'number' && typeof b === 'number' ? Math.abs(a - b) < 1e-9 * Math.max(1, Math.abs(a)) : a === b);
  return vals.every((x) => eq(x, first)) ? first : 'varies';
}

const METRE_UNIT_KEYS = new Set<PropKey>(['len', 'measured', 'arc', 'dx', 'dy', 'circ', 'arclen']);

/** The value as shown: metres to 2 decimals, degrees to 1. */
export const shownValue = (def: PropDef, v: number | string | undefined) =>
  v === undefined ? '' : typeof v === 'string' ? v : def.unit === 'deg' ? `${v.toFixed(1)}°` : METRE_UNIT_KEYS.has(def.key) ? `${v.toFixed(2)} m` : v.toFixed(2);

/** A typed value for a row: a number for metres and degrees (a comma as the decimal mark, the unit left off), else the
 * text; undefined when it is not a number. */
export function parseTyped(def: PropDef, text: string): number | string | undefined {
  if (def.text) return text;
  const n = Number(text.trim().replace(/\s*(m|°|deg)$/i, '').replace(',', '.'));
  return text.trim() && Number.isFinite(n) ? n : undefined;
}

/** The kinds of the objects picked, with their counts, for the palette's drop-down: All first. */
export function kindChoices(items: SketchItem[]): { id: string; label: string; n: number }[] {
  const by = new Map<string, number>();
  for (const it of items) by.set(kindLabel(it), (by.get(kindLabel(it)) ?? 0) + 1);
  return [{ id: '', label: 'All', n: items.length }, ...[...by].map(([id, n]) => ({ id, label: id, n }))];
}
