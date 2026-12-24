import { dxfText, dxfTextWidth, type DxfPrimitive } from './dxf';

/** Paper-space boxes use a bottom-left origin, in mm. */
export interface DxfBox { x: number; y: number; w: number; h: number }

/** A DXF text height is the capital height; Arial's is 0.716 of its font size, and its normal line height 1.15 of it.
 * The PDF sets sheet text by font size, so the DXF takes both from there. */
export const CAP_EM = 0.716, LINE_EM = 1.15;

/** A stable footprint for fitted R12 text, independent of the installed font. */
export const textWidth = dxfTextWidth;

export function wrapDxfText(value: string, width: number, height: number): string[] {
  const limit = Math.max(1, Math.floor(width / (height * 0.65)));
  const lines: string[] = [];
  for (const paragraph of value.split(/\r\n|[\r\n]/)) {
    let line = '';
    for (const word of dxfText(paragraph).trim().split(/\s+/).filter(Boolean)) {
      if (line && line.length + 1 + word.length > limit) { lines.push(line); line = ''; }
      let rest = word;
      while (rest.length > limit) {
        if (line) { lines.push(line); line = ''; }
        lines.push(rest.slice(0, limit)); rest = rest.slice(limit);
      }
      if (rest) line += `${line ? ' ' : ''}${rest}`;
    }
    if (line) lines.push(line);
  }
  return lines;
}

/** Emit editable, fitted text with cap height and descenders inside the box.
 * Fixed cells may fit multiple wrapped lines into one baseline; callers can
 * move excessive content onto a continuation sheet instead of compressing it. */
export function textInBox(layer: string, box: DxfBox, value: string, height: number, align: 'left' | 'center' | 'right' = 'left', pitch?: number, valign: 'top' | 'middle' = 'top'): DxfPrimitive[] {
  if (![box.x, box.y, box.w, box.h, height].every(Number.isFinite) || box.w <= 0 || box.h <= 0 || height <= 0) return [];
  const cap = Math.min(height, box.h / 1.25);
  const step = pitch && pitch > 0 ? pitch : cap * 1.5; // line pitch: 1.5 caps unless the caller gives one
  const lines = wrapDxfText(value, box.w, cap);
  const count = Math.max(1, Math.floor((box.h + cap * 0.25) / step));
  const group = Math.max(1, Math.ceil(lines.length / count));
  const grouped: string[] = [];
  for (let j = 0; j < lines.length; j += group) grouped.push(lines.slice(j, j + group).join(' '));
  if (!grouped.length) return [];
  const blockH = cap + (grouped.length - 1) * step;
  const topY = valign === 'middle' ? box.y + box.h - Math.max(0, (box.h - blockH) / 2) : box.y + box.h;
  return grouped.map((text, idx) => ({
    type: 'text', layer,
    x: box.x + (align === 'center' ? box.w / 2 : align === 'right' ? box.w : 0),
    y: topY - cap - idx * step,
    height: cap, text, width: Math.min(box.w, textWidth(text, cap)), align
  }));
}
