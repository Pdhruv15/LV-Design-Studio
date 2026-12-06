import type { SketchItem } from '../types';
import { dimMeasure } from './cadSketch';
import { parseFrame, parseJust, rejustified } from './cadText';
import { noteAttached, noteFromText, parseAttach, plainText } from './cadMtext';
import { withMleaderText } from './cadMleader';
import { DIM_ARROWS } from './cadStyles';
import { cleanTag } from './cadAttributes';
import { hatchArea } from './cadAnnotate';

type Pt = [number, number];

/** Design CAD → Properties palette: the geometry and text of drawn objects, read and set in metres (to the drawing's
 * units by `k`, metres per drawing unit) and degrees. An edit keeps the object's id, layer, tray route and cable, so
 * what links to it (schedules, fittings, circuits by feeder) stays. Several objects take the same value each. */

/** The kind a value belongs to: the Geometry section shows when all the objects are of one of these. */
export type GeomKind = 'line' | 'xline' | 'ray' | 'pline' | 'circle' | 'arc' | 'ellipse' | 'cloud' | 'tray' | 'cable' | 'text' | 'mtext' | 'mleader' | 'dim' | 'dimang' | 'point' | 'insert' | 'attdef';
export const geomKind = (it: SketchItem): GeomKind => (it.tray ? 'tray' : it.cable ? 'cable' : it.cloud ? 'cloud' : it.infinite ?? (it.dimKind === 'angular' ? 'dimang' : it.kind));
/** What an object is, as the palette and the toolbar beside it name it. */
export const kindLabel = (it: SketchItem) => (it.hatch ? 'Hatch' : it.tray ? 'Cable tray' : it.cable ? 'Cable route' : it.cloud ? 'Revision cloud' : it.mask && it.kind === 'pline' ? 'Mask'
  : it.infinite === 'xline' ? 'Construction line' : it.infinite === 'ray' ? 'Ray'
  : it.kind === 'dim' ? (it.dimKind ? { radius: 'Radius dimension', diameter: 'Diameter dimension', angular: 'Angular dimension', arclen: 'Arc length dimension', jogged: 'Jogged radius dimension', ordinate: 'Ordinate dimension' }[it.dimKind] : 'Dimension')
  : { line: 'Line', pline: it.closed ? 'Closed polyline' : 'Polyline', circle: 'Circle', arc: 'Arc', ellipse: 'Ellipse', text: 'Text', mtext: 'Note', mleader: 'Multileader', point: 'Point', insert: 'Block', attdef: 'Attribute' }[it.kind]); 

export type PropKey = 'sx' | 'sy' | 'ex' | 'ey' | 'len' | 'ang' | 'cx' | 'cy' | 'r' | 'a0' | 'a1' | 'rx' | 'ry' | 'arc' | 'vx' | 'vy' | 'closed' | 'width' | 'service'
  | 'text' | 'h' | 'rot' | 'just' | 'frame' | 'mask' | 'measured' | 'override' | 'boxw' | 'attach' | 'block' | 'bscale' | 'tag' | 'prompt'
  | 'mlstyle' | 'mlarrow' | 'mlsize' | 'mlland' | 'mlframe' | 'mlcount'
  | 'hpattern' | 'hscale' | 'hangle' | 'hox' | 'hoy' | 'hislands' | 'hassoc' | 'harea';
export interface PropDef { key: PropKey; label: string; unit?: 'm' | 'deg'; ro?: boolean; text?: boolean }

const L = (key: PropKey, label: string, more: Partial<PropDef> = {}): PropDef => ({ key, label, unit: 'm', ...more });
const A = (key: PropKey, label: string, more: Partial<PropDef> = {}): PropDef => ({ key, label, unit: 'deg', ...more });
const T = (key: PropKey, label: string, more: Partial<PropDef> = {}): PropDef => ({ key, label, text: true, ...more });

/** The Geometry rows of a kind (a polyline's X and Y are those of the vertex shown); a line of several segments takes no
 * typed length or angle. */
export function geometryRows(kind: GeomKind, items: SketchItem[]): PropDef[] {
  const straight = items.every((it) => it.pts.length === 2);
  switch (kind) {
    case 'line': return [L('sx', 'Start X'), L('sy', 'Start Y'), L('ex', 'End X'), L('ey', 'End Y'), L('len', 'Length', { ro: !straight }), A('ang', 'Angle', { ro: !straight })];
    case 'xline': case 'ray': return [L('sx', 'Base X'), L('sy', 'Base Y'), L('ex', 'Through X'), L('ey', 'Through Y'), A('ang', 'Angle')];
    case 'circle': return [L('cx', 'Centre X'), L('cy', 'Centre Y'), L('r', 'Radius')];
    case 'arc': return [L('cx', 'Centre X'), L('cy', 'Centre Y'), L('r', 'Radius'), A('a0', 'Start angle'), A('a1', 'End angle')];
    case 'ellipse': return [L('cx', 'Centre X'), L('cy', 'Centre Y'), L('rx', 'Major radius'), L('ry', 'Minor radius'), A('ang', 'Rotation')];
    case 'cloud': return [L('vx', 'X'), L('vy', 'Y'), L('len', 'Outline length', { ro: true }), L('arc', 'Arc length')];
    case 'pline': return [L('vx', 'X'), L('vy', 'Y'), L('len', 'Length', { ro: true }), T('closed', 'Closed')];
    case 'tray': return [T('width', 'Width'), T('service', 'Service'), L('vx', 'X'), L('vy', 'Y'), L('len', 'Length', { ro: true })];
    case 'cable': return [L('vx', 'X'), L('vy', 'Y'), L('len', 'Length', { ro: true })];
    case 'point': return [L('sx', 'X'), L('sy', 'Y')];
    case 'insert': return [T('block', 'Block', { ro: true }), L('sx', 'X'), L('sy', 'Y'), { key: 'bscale', label: 'Scale' }, A('rot', 'Rotation')];
    case 'attdef': return [T('tag', 'Tag'), T('prompt', 'Prompt'), T('text', 'Default'), L('h', 'Height'), A('rot', 'Rotation'), T('just', 'Justify')];
    default: return [];
  }
}
/** The Text rows: contents, height and rotation; for a dimension its measured value and the text shown over it; for a
 * note its box's width and where its anchor sits on the box. */
export function textRows(kind: GeomKind): PropDef[] {
  if (kind === 'text') return [T('text', 'Contents'), L('h', 'Height'), A('rot', 'Rotation'), T('just', 'Justify'), T('frame', 'Frame'), T('mask', 'Mask')];
  if (kind === 'mtext') return [T('text', 'Contents'), L('h', 'Height'), L('boxw', 'Width'), A('rot', 'Rotation'), T('attach', 'Justify')];
  if (kind === 'mleader') return [T('text', 'Contents'), T('mlstyle', 'Style', { ro: true }), L('h', 'Text height'), T('mlarrow', 'Arrowhead'), L('mlsize', 'Arrow size'), L('mlland', 'Landing'), T('mlframe', 'Frame'), T('mlcount', 'Leaders', { ro: true })];
  if (kind === 'dim') return [L('measured', 'Measured', { ro: true }), T('override', 'Text override'), L('h', 'Text height')];
  if (kind === 'dimang') return [A('measured', 'Measured', { ro: true }), T('override', 'Text override'), L('h', 'Text height')];
  return [];
}

/** The Hatch rows (when every object picked is a hatch): pattern, spacing on paper (mm), angle, the pattern's origin,
 * islands, whether it follows its boundary, and its net area. */
export const hatchRows = (): PropDef[] => [T('hpattern', 'Pattern', { ro: true }), { key: 'hscale', label: 'Spacing (paper mm)' }, A('hangle', 'Angle'), L('hox', 'Origin X'), L('hoy', 'Origin Y'),
  T('hislands', 'Islands', { ro: true }), T('hassoc', 'Associative'), T('harea', 'Area', { ro: true })];

const len = (pts: Pt[], closed?: boolean) => pts.slice(1).reduce((t, q, i) => t + Math.hypot(q[0] - pts[i][0], q[1] - pts[i][1]), 0) + (closed && pts.length > 2 ? Math.hypot(pts[0][0] - pts[pts.length - 1][0], pts[0][1] - pts[pts.length - 1][1]) : 0);
const deg = (a: number) => (((a * 180) / Math.PI) % 360 + 360) % 360;
const rad = (d: number) => (d * Math.PI) / 180;
const vIdx = (it: SketchItem, v: number) => Math.max(0, Math.min(it.pts.length - 1, v));
const measuredOf = (it: SketchItem) => dimMeasure(it);

/** A value of an object: metres or degrees as a number, else text (undefined when it has none). */
export function propValue(it: SketchItem, key: PropKey, k: number, v = 0): number | string | undefined {
  const p = it.pts, last = p[p.length - 1];
  switch (key) {
    case 'sx': return p[0][0] * k;
    case 'sy': return p[0][1] * k;
    case 'ex': return last[0] * k;
    case 'ey': return last[1] * k;
    case 'len': return len(p, it.closed) * k;
    case 'ang': return it.kind === 'ellipse' ? deg(Math.atan2(it.ax?.[1] ?? 0, it.ax?.[0] ?? 1)) : deg(Math.atan2(last[1] - p[0][1], last[0] - p[0][0]));
    case 'rx': return it.ax ? Math.hypot(it.ax[0], it.ax[1]) * k : undefined;
    case 'ry': return it.ax ? Math.hypot(it.ax[0], it.ax[1]) * (it.ratio ?? 1) * k : undefined;
    case 'arc': return it.cloud !== undefined ? it.cloud * k : undefined;
    case 'cx': return p[0][0] * k;
    case 'cy': return p[0][1] * k;
    case 'r': return (it.r ?? 0) * k;
    case 'a0': return deg(it.a0 ?? 0);
    case 'a1': return deg(it.a1 ?? 0);
    case 'vx': return p[vIdx(it, v)][0] * k;
    case 'vy': return p[vIdx(it, v)][1] * k;
    case 'closed': return it.closed ? 'Yes' : 'No';
    case 'just': return it.kind === 'text' || it.kind === 'attdef' ? it.just ?? 'L' : undefined;
    case 'frame': return it.kind === 'text' ? it.frame ?? 'none' : undefined;
    case 'mask': return it.kind === 'text' ? (it.mask ? 'Yes' : 'No') : undefined;
    case 'width': return it.tray ? String(it.tray.widthMm) : undefined;
    case 'service': return it.tray?.service ?? '';
    case 'text': return it.kind === 'mtext' || it.kind === 'mleader' ? plainText(it) : it.text ?? '';
    case 'mlstyle': return it.ml ? it.ml.style : undefined;
    case 'mlarrow': return it.ml?.arrow;
    case 'mlsize': return it.ml ? it.ml.size * k : undefined;
    case 'mlland': return it.ml ? it.ml.land * k : undefined;
    case 'mlframe': return it.kind === 'mleader' ? (it.ml?.frame ? 'Yes' : 'No') : undefined;
    case 'mlcount': return it.kind === 'mleader' ? String(it.pts.length - 1) : undefined;
    case 'boxw': return it.kind === 'mtext' ? (it.w ?? 0) * k : undefined;
    case 'block': return it.kind === 'insert' ? it.block ?? '' : undefined;
    case 'tag': return it.kind === 'attdef' ? it.tag ?? '' : undefined;
    case 'prompt': return it.kind === 'attdef' ? it.prompt ?? '' : undefined;
    case 'bscale': return it.kind === 'insert' ? it.sc ?? 1 : undefined;
    case 'attach': return it.kind === 'mtext' ? it.just ?? 'TL' : undefined;
    case 'h': return it.h !== undefined ? it.h * k : undefined;
    case 'rot': return deg(it.rot ?? 0);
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
    // An ellipse's radii: the major one keeps the minor's length (the longer stays the major axis).
    case 'rx': case 'ry': {
      if (!num || !(u > 0) || it.kind !== 'ellipse' || !it.ax) return undefined;
      const a = Math.hypot(it.ax[0], it.ax[1]), b = a * (it.ratio ?? 1);
      const [na, nb] = key === 'rx' ? [u, b] : [a, u];
      const [ma, mb] = na >= nb ? [na, nb] : [nb, na], th = Math.atan2(it.ax[1], it.ax[0]) + (na >= nb ? 0 : Math.PI / 2);
      return { ...it, ax: [ma * Math.cos(th), ma * Math.sin(th)], ratio: mb / ma };
    }
    case 'arc': return num && u > 0 && it.cloud !== undefined ? { ...it, cloud: u } : undefined;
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
    // A note's contents: its paragraphs as plain lines (bold and underline go; the editor keeps them).
    case 'text': return it.kind === 'mleader' ? withMleaderText(it, String(value)) : it.kind === 'mtext' ? (String(value).trim() ? { ...it, note: noteFromText(String(value)) } : undefined) : it.kind === 'attdef' ? { ...it, text: String(value) } : it.kind === 'text' && String(value).trim() ? { ...it, text: String(value) } : undefined;
    case 'mlarrow': { const a = DIM_ARROWS.find((x) => x.id === String(value)); return a && it.ml ? { ...it, ml: { ...it.ml, arrow: a.id } } : undefined; }
    case 'mlsize': return num && n >= 0 && it.ml ? { ...it, ml: { ...it.ml, size: u } } : undefined;
    case 'mlland': return num && n >= 0 && it.ml ? { ...it, ml: { ...it.ml, land: u } } : undefined;
    case 'mlframe': { if (!it.ml) return undefined; const { frame: _f, ...ml } = it.ml; return { ...it, ml: String(value) === 'Yes' ? { ...ml, frame: true } : ml }; }
    case 'tag': { const t = cleanTag(String(value)); return t && it.kind === 'attdef' ? { ...it, tag: t } : undefined; }
    case 'prompt': return it.kind === 'attdef' ? { ...it, prompt: String(value) } : undefined;
    case 'h': return num && u > 0 && (it.kind === 'text' || it.kind === 'mtext' || it.kind === 'mleader' || it.kind === 'attdef' || it.kind === 'dim') ? { ...it, h: u } : undefined;
    case 'boxw': { if (!num || it.kind !== 'mtext') return undefined; const { w: _w, ...rest } = it; return u > 0 ? { ...rest, w: u } : rest; }
    case 'attach': { const j = parseAttach(String(value)); return j && it.kind === 'mtext' ? noteAttached(it, j) : undefined; }
    case 'rot': return num && (it.kind === 'text' || it.kind === 'mtext' || it.kind === 'insert' || it.kind === 'attdef') ? { ...it, rot: rad(n) } : undefined;
    case 'hscale': return num && n > 0 && it.hatch ? { ...it, hatch: { ...it.hatch, scale: n } } : undefined;
    case 'hangle': return num && it.hatch ? { ...it, hatch: { ...it.hatch, angle: deg(rad(n)) } } : undefined;
    case 'hox': case 'hoy': return num && it.hatch ? { ...it, hatch: { ...it.hatch, origin: [key === 'hox' ? u : it.hatch.origin?.[0] ?? 0, key === 'hoy' ? u : it.hatch.origin?.[1] ?? 0] } } : undefined;
    // Associative: only Yes → No is taken (the hatch keeps its shape); tying one to objects is done when it is made.
    case 'hassoc': { if (!it.hatch || !it.assoc?.length || String(value) !== 'No') return undefined; const { assoc: _a, ...rest } = it; return rest; }
    case 'bscale': return num && n > 0 && it.kind === 'insert' ? { ...it, sc: n } : undefined;
    case 'just': { const j = parseJust(String(value)); return j && it.kind === 'text' ? rejustified(it, j) : j && it.kind === 'attdef' ? { ...it, ...(j === 'L' ? { just: undefined } : { just: j }) } : undefined; }
    case 'frame': { const f = parseFrame(String(value)); if (!f || it.kind !== 'text') return undefined; const { frame: _f, ...rest } = it; return f === 'none' ? rest : { ...rest, frame: f }; }
    case 'mask': { if (it.kind !== 'text') return undefined; const { mask: _m, ...rest } = it; return String(value) === 'Yes' ? { ...rest, mask: true } : rest; }
    case 'override': {
      if (it.kind !== 'dim') return undefined;
      const t = String(value).trim();
      if (t) return { ...it, text: t };
      // Blank: one of a style (or a radius, diameter or angle) is measured again in its unit and decimals; one drawn
      // before styles gets its length.
      if (it.look || it.dimKind) { const { text: _t, ...rest } = it; return rest; }
      return { ...it, text: (measuredOf(it) * k).toFixed(2) };
    }
    default: return undefined;
  }
}

/** The value shown for several objects: the one they share, else 'varies'. */
export function sharedValue(items: SketchItem[], key: PropKey, k: number, v = 0): number | string | undefined | 'varies' {
  const vals = items.map((it) => propValue(it, key, k, v));
  const first = vals[0];
  const eq = (a: typeof first, b: typeof first) => (typeof a === 'number' && typeof b === 'number' ? Math.abs(a - b) < 1e-9 * Math.max(1, Math.abs(a)) : a === b);
  return vals.every((x) => eq(x, first)) ? first : 'varies';
}

/** The value as shown: metres to 2 decimals, degrees to 1. */
export const shownValue = (def: PropDef, v: number | string | undefined) =>
  v === undefined ? '' : typeof v === 'string' ? v : def.unit === 'deg' ? `${v.toFixed(1)}°` : def.key === 'len' || def.key === 'measured' || def.key === 'arc' ? `${v.toFixed(2)} m` : v.toFixed(2);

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
