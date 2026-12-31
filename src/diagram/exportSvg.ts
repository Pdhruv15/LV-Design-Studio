import { dxfBlockName, type DxfBlock, type DxfPrimitive } from '../docs/dxf';
import { SYMBOLS, symBody, type SymbolId } from './symbolLibrary';
import { pathPoints } from './svgPath';
import { dashedRuns } from './svgDash';
import { withPrintTheme } from '../theme/theme';
export { pathPoints } from './svgPath';

/** The SLD for printing and CAD: the live diagram copied with its computed
 * styles written in, every colour turned into black-on-white, and on-screen-only parts such as the check-status dots and
 * the Colour by → Supply colours removed. */

const STYLE_PROPS = ['paint-order', 'stroke-linejoin', 'stroke', 'stroke-width', 'stroke-dasharray', 'fill', 'opacity', 'font-size', 'font-weight', 'font-family', 'text-anchor', 'display', 'writing-mode'];
const DROP = '.bus-hit, .sel-ring, title, .grid-bg, .status-dot, .screen-bar';
/** Marks in a status colour on screen (revision clouds, cable references, circuits that fail a check), the
 * way numbers (muted and faded on screen) and the MV cables (accent colour, faded on screen) that print solid black,
 * like the rest of the drawing. */
const PRINT_BLACK = '.rev-cloud path, .cable-ref-c, .ln.warn, .ln.bad, .load.warn, .load.bad, .icon.warn *, .icon.bad *, .way-no, .ln.mv';
/** Fills tinted on screen with a mix of two theme colours, which the palette cannot map (the RMU box): white on paper. */
const PRINT_WHITE = '.rmu-box';
const HALO: Record<string, string> = { 'paint-order': 'stroke', 'stroke-linejoin': 'round', stroke: '#ffffff', 'stroke-width': '3px' };
/** Colours shown on screen only (Colour by → Supply): taken off while the styles are read, so the drawing prints as drawn. */
const SCREEN_ONLY = '.screen-c, .screen-c *';
const KEEP_FILL = new Set(['none', '#ffffff', 'rgba(0, 0, 0, 0)']);

/** Theme colour (rgb string) → print colour, and the muted colour's rgb string. */
function printPalette(): { map: Map<string, string>; muted: string } {
  const probe = document.createElement('span');
  document.body.appendChild(probe);
  const rgb = (cssVar: string) => {
    probe.style.color = `var(${cssVar})`;
    return getComputedStyle(probe).color;
  };
  const map = new Map<string, string>([
    [rgb('--tx'), '#000000'], [rgb('--mut'), '#444444'], [rgb('--line'), '#000000'], [rgb('--bus'), '#000000'],
    [rgb('--acc'), '#000000'], [rgb('--p2'), '#ffffff'], [rgb('--panel'), '#ffffff'], [rgb('--bg'), '#ffffff'],
    // Status colours, result labels and phase tags print black: PDFs are black-and-white.
    ...['--ok', '--warn', '--bad', '--res-cur', '--res-fault', '--res-pf', '--ph-r', '--ph-y', '--ph-b', '--ph-ryb'].map((v): [string, string] => [rgb(v), '#000000'])
  ]);
  const muted = rgb('--mut');
  probe.remove();
  return { map, muted };
}

export function printableSvg(live: SVGSVGElement, width: number, height: number): string {
  // The palette below maps the dark theme's colours; read everything with it in force.
  return withPrintTheme(() => withoutScreenColours(live, () => printableSvgDark(live, width, height)));
}

/** Runs `read` with the screen-only colours taken off the live drawing, then puts them back exactly
 * (one pass each way, so the styles are worked out again only once). */
function withoutScreenColours<T>(live: SVGSVGElement, read: () => T): T {
  const lifted = [...live.querySelectorAll<SVGElement>(SCREEN_ONLY)].map((el) => [el, el.getAttribute('style')] as const);
  for (const [el] of lifted) { el.style.removeProperty('stroke'); el.style.removeProperty('fill'); }
  try {
    return read();
  } finally {
    for (const [el, style] of lifted) { if (style === null) el.removeAttribute('style'); else el.setAttribute('style', style); }
  }
}

function printableSvgDark(live: SVGSVGElement, width: number, height: number): string {
  const { map: palette, muted } = printPalette();
  const clone = live.cloneNode(true) as SVGSVGElement;
  const src = [live, ...live.querySelectorAll('*')];
  const dst = [clone, ...clone.querySelectorAll('*')];
  src.forEach((el, i) => {
    const out = dst[i] as SVGElement;
    const cs = getComputedStyle(el);
    const black = el.matches(PRINT_BLACK), halo = el.hasAttribute('data-print-halo');
    const style = STYLE_PROPS.map((p) => {
      let v = cs.getPropertyValue(p);
      if (!v) return '';
      // Feeder lines, breakers and load boxes are muted on screen; on paper only muted texts stay grey.
      const mutedLine = p === 'stroke' && !!muted && v === muted;
      if (p === 'stroke' || p === 'fill') v = palette.get(v) ?? v;
      if (p === 'stroke' && (black || mutedLine)) v = '#000000';
      if (p === 'fill' && black && !KEEP_FILL.has(v)) v = '#000000';
      if (p === 'fill' && el.matches(PRINT_WHITE)) v = '#ffffff';
      // Faded text and lines come out soft (rasterised) in the PDF, so solid black marks print at full opacity.
      if (p === 'opacity' && black) v = '1';
      if (p === 'font-family') v = 'Arial, Helvetica, sans-serif';
      // Small text that a frame or cable passes behind: a white edge under the letters keeps it readable on paper.
      if (halo && p in HALO) v = HALO[p];
      return `${p}:${v}`;
    }).filter(Boolean).join(';');
    out.setAttribute('style', style);
    // CAD uses a different font. Store the live text's length before this
    // clone is detached so TEXT Fit can preserve its horizontal footprint.
    const textEl = el as Partial<SVGTextElement>; // a text of this or of another window
    if (textEl.getComputedTextLength) {
      const length = textEl.getComputedTextLength();
      if (Number.isFinite(length) && length > 0) out.setAttribute('data-dxf-width', String(length));
    }
  });
  clone.querySelectorAll(DROP).forEach((e) => e.remove());
  clone.setAttribute('xmlns', 'http://www.w3.org/2000/svg');
  clone.setAttribute('viewBox', `0 0 ${width} ${height}`);
  clone.setAttribute('preserveAspectRatio', 'xMidYMid meet');
  clone.removeAttribute('width');
  clone.removeAttribute('height');
  clone.style.background = '#ffffff';
  return new XMLSerializer().serializeToString(clone);
}

// ---- SVG → DXF ----

type M = [number, number, number, number, number, number]; // a b c d e f
const IDENT: M = [1, 0, 0, 1, 0, 0];
const mul = (m: M, n: M): M => [
  m[0] * n[0] + m[2] * n[1], m[1] * n[0] + m[3] * n[1],
  m[0] * n[2] + m[2] * n[3], m[1] * n[2] + m[3] * n[3],
  m[0] * n[4] + m[2] * n[5] + m[4], m[1] * n[4] + m[3] * n[5] + m[5]
];
const apply = (m: M, x: number, y: number): [number, number] => [m[0] * x + m[2] * y + m[4], m[1] * x + m[3] * y + m[5]];

/** translate / rotate / scale, as the diagram uses them. */
export function parseTransform(t: string | null): M {
  let m = IDENT;
  for (const [, fn, args] of (t ?? '').matchAll(/(\w+)\(([^)]*)\)/g)) {
    const a = args.split(/[\s,]+/).filter(Boolean).map(Number);
    if (fn === 'translate') m = mul(m, [1, 0, 0, 1, a[0] ?? 0, a[1] ?? 0]);
    else if (fn === 'scale') m = mul(m, [a[0], 0, 0, a[1] ?? a[0], 0, 0]);
    else if (fn === 'rotate') {
      const r = ((a[0] ?? 0) * Math.PI) / 180;
      const [cx, cy] = [a[1] ?? 0, a[2] ?? 0];
      m = mul(mul(mul(m, [1, 0, 0, 1, cx, cy]), [Math.cos(r), Math.sin(r), -Math.sin(r), Math.cos(r), 0, 0]), [1, 0, 0, 1, -cx, -cy]);
    }
  }
  return m;
}

const layerOf = (el: Element): string => {
  if (el.getAttribute('data-dxf-layer') === 'BUSBAR') return 'BUSBAR';
  const parent = el.parentNode?.nodeType === 1 ? el.parentNode as Element : undefined;
  const cls = `${el.getAttribute('class') ?? ''} ${parent?.getAttribute('class') ?? ''}`;
  if (el.tagName === 'text') return /\bres\b/.test(cls) ? 'RESULT' : 'TEXT';
  if (/\bbus\b/.test(el.getAttribute('class') ?? '') || /\briser-bus\b/.test(cls)) return 'BUSBAR';
  // The dashed frame round a panel is not a cable ("frame-ln" would match `ln` below).
  if (/(?:^|\s)frame-ln(?:\s|$)/.test(el.getAttribute('class') ?? '')) return 'PANEL';
  if (/\bln\b/.test(el.getAttribute('class') ?? '')) return 'CABLE';
  return 'SYMBOL';
};

/** An equipment tag from a diagram group's data-lv-id ("feeder:<id>", "board:<id>"): printable ASCII, at most
 * 200 characters (DXF extended-data strings are limited to 255), else none. */
export function lvTag(v: string | null): string {
  return v && /^(feeder|board):[\x21-\x7e]{1,193}$/.test(v) ? v : '';
}

type Insert = Extract<DxfPrimitive, { type: 'insert' }>;
const symbolBlocks = new Map<string, { block: DxfBlock; bounds: [[number, number], [number, number]] }>();

/** The block of a library symbol (one per symbol, orientation and drawn scale, so texts and dashes keep their
 * size): the symbol about its body centre, y up, on layer 0 so the insert's layer applies. Side labels are left out. */
function symbolBlock(id: SymbolId, flipped: boolean, drawn: number, existing = false) {
  const key = `${id}${flipped ? '-UP' : ''}${drawn === 1 ? '' : `-${Math.round(drawn * 100)}`}${existing ? '-EX' : ''}`;
  let hit = symbolBlocks.get(key);
  if (!hit) {
    const items = svgToDxf(`<svg xmlns="http://www.w3.org/2000/svg"><g class="iec">${symBody(id, 0, 0, drawn, flipped, existing)}</g></svg>`, 0, true);
    const xs: number[] = [], ys: number[] = [];
    for (const i of items) {
      const pts: [number, number][] = i.type === 'line' ? [[i.x1, i.y1], [i.x2, i.y2]] : i.type === 'polyline' || i.type === 'solid' ? i.points : i.type === 'circle' ? [[i.x - i.r, i.y - i.r], [i.x + i.r, i.y + i.r]] : i.type === 'text' ? [[i.x, i.y], [i.x, i.y + i.height]] : [];
      for (const [x, y] of pts) { xs.push(x); ys.push(y); }
    }
    const lo = (a: number[]) => a.reduce((m, v) => Math.min(m, v), 0), hi = (a: number[]) => a.reduce((m, v) => Math.max(m, v), 0);
    hit = { block: { name: dxfBlockName(`LV-${key}`), items, attdefs: [] }, bounds: [[lo(xs), lo(ys)], [hi(xs), hi(ys)]] };
    symbolBlocks.set(key, hit);
  }
  return hit;
}

/** Cuts the cables already drawn where a background patch (`bg-fill`) hides them on screen, so that CAD, which has
 * no patch, shows no line through the device drawn there. `a`, `b`: the patch's opposite corners. */
function cutCables(out: DxfPrimitive[], a: [number, number], b: [number, number]) {
  const lo = [Math.min(a[0], b[0]), Math.min(a[1], b[1])], hi = [Math.max(a[0], b[0]), Math.max(a[1], b[1])];
  // The stretch of segment p→q inside the patch, as fractions of its length.
  const inside = (p: [number, number], q: [number, number]): [number, number] | undefined => {
    let t0 = 0, t1 = 1;
    for (const i of [0, 1]) {
      const d = q[i] - p[i];
      if (Math.abs(d) < 1e-9) { if (p[i] <= lo[i] || p[i] >= hi[i]) return; continue; }
      const u = (lo[i] - p[i]) / d, v = (hi[i] - p[i]) / d;
      t0 = Math.max(t0, Math.min(u, v)); t1 = Math.min(t1, Math.max(u, v));
    }
    return t1 - t0 > 1e-9 ? [t0, t1] : undefined;
  };
  const at = (p: [number, number], q: [number, number], t: number): [number, number] => [p[0] + (q[0] - p[0]) * t, p[1] + (q[1] - p[1]) * t];
  for (let n = out.length - 1; n >= 0; n--) {
    const e = out[n];
    if (e.layer !== 'CABLE' || (e.type !== 'line' && (e.type !== 'polyline' || e.closed || e.bulges))) continue;
    const pts: [number, number][] = e.type === 'line' ? [[e.x1, e.y1], [e.x2, e.y2]] : e.points;
    const runs: [number, number][][] = [[pts[0]]];
    let cut = false;
    for (let i = 1; i < pts.length; i++) {
      const p = pts[i - 1], q = pts[i], t = inside(p, q), run = runs[runs.length - 1];
      if (!t) { run.push(q); continue; }
      cut = true;
      if (t[0] > 1e-9) run.push(at(p, q, t[0]));
      runs.push(t[1] < 1 - 1e-9 ? [at(p, q, t[1]), q] : [q]);
    }
    if (!cut) continue;
    out.splice(n, 1, ...runs.filter((r) => r.length > 1).map((r): DxfPrimitive => (e.type === 'line'
      ? { ...e, x1: r[0][0], y1: r[0][1], x2: r[1][0], y2: r[1][1] }
      : { ...e, points: r })));
  }
}

/** DXF entities from printable SVG markup, y flipped so the drawing is
 * upright in CAD (SVG y grows downward). Library symbols (`data-sym` groups) become inserts of
 * shared blocks; `block` converts a block's own drawing: every item on layer 0. */
export function svgToDxf(svgMarkup: string, height: number, block = false): DxfPrimitive[] {
  const doc = new DOMParser().parseFromString(svgMarkup, 'image/svg+xml');
  const out: DxfPrimitive[] = [];
  const flip = ([x, y]: [number, number]): [number, number] => [x, height - y];
  const walk = (el: Element, m: M, inheritedSize = 11, inheritedDash = '', inheritedTag = '', inheritedIec = false) => {
    const style = el.getAttribute('style') ?? '';
    if (/display:\s*none/.test(style) || /opacity:\s*0(?![.\d])/.test(style)) return;
    // Generated SVGs such as the earthing drawing use presentation attributes
    // and inherited sizes; live diagram exports write the computed inline style.
    const declaredSize = Number(style.match(/font-size:\s*([\d.]+)/)?.[1] ?? el.getAttribute('font-size'));
    const size = Number.isFinite(declaredSize) && declaredSize > 0 ? declaredSize : inheritedSize;
    const dash = style.match(/(?:^|;)\s*stroke-dasharray:\s*([^;]+)/)?.[1] ?? (el.hasAttribute('stroke-dasharray') ? el.getAttribute('stroke-dasharray')! : inheritedDash);
    const mm = mul(m, parseTransform(el.getAttribute('transform')));
    // Library symbol groups keep their dash pieces until symbols become blocks.
    const inIec = inheritedIec || (el.tagName === 'g' && /\biec\b/.test(el.getAttribute('class') ?? ''));
    // The board or feeder this element belongs to travels with it into CAD (see lvTag).
    const tag = lvTag(el.getAttribute('data-lv-id')) || inheritedTag;
    const emit = (p: DxfPrimitive) => out.push(tag ? { ...p, tag } : p);
    const num = (a: string) => Number(el.getAttribute(a) ?? 0);
    const layer = block ? '0' : layerOf(el);
    const scale = Math.hypot(mm[0], mm[1]) || 1;
    const pattern = dash.trim().split(/[\s,]+/).filter(Boolean).map((v) => /^(?:\d+\.?\d*|\.\d+)(?:px)?$/.test(v) ? parseFloat(v) : NaN);
    const dashed = pattern.length > 0 && pattern.every((v) => Number.isFinite(v) && v >= 0) && pattern.some((v) => v > 0);
    const push = (p: DxfPrimitive) => {
      if (!dashed || (p.type !== 'line' && p.type !== 'polyline')) { emit(p); return; }
      // One entity per dashed element; the sheet picks its linetype. Wide busbars and symbols keep pieces.
      // A long dash, a gap, a short dash and a gap is a dash-dot line (a substation frame).
      if (!inIec && !p.width) { emit({ ...p, dashed: pattern.length === 4 && pattern[2] < pattern[0] / 2 ? 'dashdot' : true }); return; }
      const points: [number, number][] = p.type === 'line' ? [[p.x1, p.y1], [p.x2, p.y2]] : p.points;
      const closed = p.type === 'polyline' && p.closed;
      // Dash in SVG user space, then transform each endpoint. Using only an
      // x-axis scale would distort spacing on vertically stretched paths.
      const determinant = mm[0] * mm[3] - mm[1] * mm[2];
      const invertible = Math.abs(determinant) > 1e-12;
      const source = invertible ? points.map(([x, y]): [number, number] => {
        const dx = x - mm[4], dy = height - y - mm[5];
        return [(mm[3] * dx - mm[2] * dy) / determinant, (-mm[1] * dx + mm[0] * dy) / determinant];
      }) : points;
      for (const run of dashedRuns(closed && source.length ? [...source, source[0]] : source, invertible ? pattern : pattern.map((v) => v * scale))) {
        emit({ type: 'polyline', layer: p.layer, points: invertible ? run.map(([x, y]) => flip(apply(mm, x, y))) : run, ...(p.width ? { width: p.width } : {}) });
      }
    };
    const symId = el.tagName === 'g' && !block ? el.getAttribute('data-sym') : null;
    if (symId && symId in SYMBOLS) {
      const { block: def, bounds } = symbolBlock(symId as SymbolId, el.hasAttribute('data-sym-flip'), Number(el.getAttribute('data-sym-s')) || 1, el.hasAttribute('data-sym-ex'));
      const [px, py] = flip(apply(mm, Number(el.getAttribute('data-sym-x')), Number(el.getAttribute('data-sym-y'))));
      const k = scale;
      const rot = -Math.atan2(mm[1], mm[0]);
      const [c, sn] = [Math.cos(rot), Math.sin(rot)];
      const corners = [[bounds[0][0], bounds[0][1]], [bounds[1][0], bounds[0][1]], [bounds[1][0], bounds[1][1]], [bounds[0][0], bounds[1][1]]].map(([a, b]): [number, number] => [px + k * (a * c - b * sn), py + k * (a * sn + b * c)]);
      const xs = corners.map((q) => q[0]), ys = corners.map((q) => q[1]);
      emit({ type: 'insert', layer: 'SYMBOL', name: def.name, x: px, y: py, scale: k, ...(Math.abs(rot) > 1e-9 ? { rotation: rot * 180 / Math.PI } : {}), block: def, attribs: [], extent: [[Math.min(...xs), Math.min(...ys)], [Math.max(...xs), Math.max(...ys)]] } as Insert);
      // Only the side labels stay outside the block.
      for (const c2 of Array.from(el.childNodes)) if (c2.nodeType === 1 && (c2 as Element).hasAttribute('data-sym-side')) walk(c2 as Element, mm, size, dash, tag, true);
      return;
    }
    // Only busbars need a filled CAD width. Ordinary lines retain thin,
    // editable centrelines rather than turning every symbol into a ribbon.
    const strokeWidth = Number(style.match(/(?:^|;)\s*stroke-width:\s*([\d.]+)/)?.[1] ?? el.getAttribute('stroke-width') ?? 4);
    const width = layer === 'BUSBAR' && strokeWidth > 0 ? strokeWidth * scale : undefined;
    const noStroke = /stroke:\s*none/.test(style) || /stroke:\s*rgba\(0, 0, 0, 0\)/.test(style);
    // Black-filled rects, polygons and paths of 3 or 4 corners also become filled SOLIDs.
    const fill = (style.match(/(?:^|;)\s*fill:\s*([^;]+)/)?.[1] ?? el.getAttribute('fill') ?? '').trim().toLowerCase();
    const blackFill = fill === '#000' || fill === '#000000' || fill === 'rgb(0, 0, 0)';
    const solid = (corners: [number, number][]) => {
      const pts = corners.length > 1 && corners[0][0] === corners[corners.length - 1][0] && corners[0][1] === corners[corners.length - 1][1] ? corners.slice(0, -1) : corners;
      if (blackFill && (pts.length === 3 || pts.length === 4)) emit({ type: 'solid', layer, points: pts.map(([a, b]) => flip(apply(mm, a, b))) });
    };
    switch (el.tagName) {
      case 'line': {
        if (noStroke) break;
        const [x1, y1] = flip(apply(mm, num('x1'), num('y1')));
        const [x2, y2] = flip(apply(mm, num('x2'), num('y2')));
        push({ type: 'line', layer, x1, y1, x2, y2, ...(width ? { width } : {}) });
        break;
      }
      case 'rect': {
        const [x, y, w, h] = [num('x'), num('y'), num('width'), num('height')];
        solid([[x, y], [x + w, y], [x + w, y + h], [x, y + h]]);
        if (!block && /(?:^|\s)bg-fill(?:\s|$)/.test(el.getAttribute('class') ?? '')) cutCables(out, flip(apply(mm, x, y)), flip(apply(mm, x + w, y + h)));
        if (noStroke) break;
        const [rx, ry] = [num('rx'), num('ry')];
        const r = Math.max(0, Math.min(rx || ry, ry || rx, w / 2, h / 2));
        if (r > 0 && !width && !(dashed && inIec)) {
          // Rounded corners as arc bulges. y is flipped, so the arc direction follows the transform's handedness.
          const k = (mm[0] * mm[3] - mm[1] * mm[2] > 0 ? -1 : 1) * Math.tan(Math.PI / 8);
          const corners: [number, number][] = [[x + r, y], [x + w - r, y], [x + w, y + r], [x + w, y + h - r], [x + w - r, y + h], [x + r, y + h], [x, y + h - r], [x, y + r]];
          push({ type: 'polyline', layer, closed: true, points: corners.map(([a, b]) => flip(apply(mm, a, b))), bulges: [0, k, 0, k, 0, k, 0, k] });
          break;
        }
        push({ type: 'polyline', layer, closed: true, points: [[x, y], [x + w, y], [x + w, y + h], [x, y + h]].map(([a, b]) => flip(apply(mm, a, b))), ...(width ? { width } : {}) });
        break;
      }
      case 'ellipse': {
        if (noStroke) break;
        const [cx, cy, rx, ry] = [num('cx'), num('cy'), num('rx'), num('ry')];
        if (rx <= 0 || ry <= 0) break;
        // R12 has no ELLIPSE entity; use a closed polyline for the RCD symbol.
        const count = Math.min(512, Math.max(16, Math.ceil(Math.PI / Math.acos(Math.max(-1, 1 - 0.2 / Math.max(rx, ry))))));
        const points = Array.from({ length: count }, (_, i) => {
          const a = 2 * Math.PI * i / count;
          return flip(apply(mm, cx + rx * Math.cos(a), cy + ry * Math.sin(a)));
        });
        push({ type: 'polyline', layer, closed: true, points });
        break;
      }
      case 'circle': {
        if (noStroke) break;
        const [x, y] = flip(apply(mm, num('cx'), num('cy')));
        if (dashed && inIec && num('r') > 0) {
          const count = Math.min(512, Math.max(16, Math.ceil(Math.PI / Math.acos(Math.max(-1, 1 - 0.2 / num('r'))))));
          const points = Array.from({ length: count }, (_, j) => {
            const angle = 2 * Math.PI * j / count;
            return flip(apply(mm, num('cx') + num('r') * Math.cos(angle), num('cy') + num('r') * Math.sin(angle)));
          });
          push({ type: 'polyline', layer, points, closed: true });
        } else emit({ type: 'circle', layer, x, y, r: num('r') * Math.hypot(mm[0], mm[1]), ...(dashed && !inIec ? { dashed: true } : {}) });
        break;
      }
      case 'polygon':
      case 'polyline': {
        if (noStroke && el.tagName === 'polyline') break;
        const pts = (el.getAttribute('points') ?? '').trim().split(/[\s,]+/).map(Number);
        const run: [number, number][] = [];
        for (let i = 0; i + 1 < pts.length; i += 2) run.push(flip(apply(mm, pts[i], pts[i + 1])));
        if (el.tagName === 'polygon') solid(Array.from({ length: Math.floor(pts.length / 2) }, (_, i): [number, number] => [pts[2 * i], pts[2 * i + 1]]));
        if (run.length > 1) push({ type: 'polyline', layer, points: run, closed: el.tagName === 'polygon', ...(width ? { width } : {}) });
        break;
      }
      case 'path': {
        for (const run of pathPoints(el.getAttribute('d') ?? '')) solid(run);
        if (noStroke) break;
        for (const run of pathPoints(el.getAttribute('d') ?? '')) push({ type: 'polyline', layer, points: run.map(([a, b]) => flip(apply(mm, a, b))), ...(width ? { width } : {}) });
        break;
      }
      case 'text': {
        const text = el.textContent ?? '';
        const anchor = style.match(/text-anchor:\s*(\w+)/)?.[1] ?? el.getAttribute('text-anchor');
        // Export-only clearance moves DEWA cable text below the glands;
        // neither printable SVG/PDF nor the interactive canvas is changed.
        const [x, y] = flip(apply(mm, num('x') + num('data-dxf-dx'), num('y') + num('data-dxf-dy')));
        const measured = num('data-dxf-width');
        const limit = num('data-dxf-max-width');
        const textWidth = measured > 0 ? (limit > 0 ? Math.min(measured, limit) : measured) : limit;
        const rot = -Math.atan2(mm[1], mm[0]) * 180 / Math.PI; // SVG y is down, DXF y is up
        emit({ type: 'text', layer, x, y, height: size * 0.72 * scale, text, align: anchor === 'middle' ? 'center' : anchor === 'end' ? 'right' : 'left', ...(textWidth > 0 ? { width: textWidth * scale } : {}), ...(Math.abs(rot) > 0.5 ? { rotation: rot } : {}) });
        return; // tspans are part of the text
      }
    }
    for (const c of Array.from(el.childNodes)) if (c.nodeType === 1) walk(c as Element, mm, size, dash, tag, inIec);
  };
  walk(doc.documentElement, IDENT);
  return out;
}
