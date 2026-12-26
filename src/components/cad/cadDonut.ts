import { circlePts } from '../../model/cadHatchAssoc';
import type { ObjectProps } from '../../model/cadLayerStyle';
import type { SketchItem } from '../../types';

/** Pure helpers for Design CAD's DO / DONUT command: prompts, diameter parsing/validation,
 * default sizing (0 inside, 200 mm outside in drawing units), and filled-ring geometry. */

type Pt = [number, number];

export const DONUT_DEFAULT_INSIDE = 0;
export const DONUT_DEFAULT_OUTSIDE_MM = 200;
export const DONUT_HOLE_SIDES = 64;
export const DONUT_CENTRE_PROMPT = 'DONUT  Specify centre of donut:';

export type DonutStep = 'inside' | 'outside' | 'centre';

export function formatDonutNumber(n: number): string {
  const v = Object.is(n, -0) ? 0 : n;
  return String(+v.toFixed(6));
}

/** Default outside diameter in drawing units (200 mm converted by metresPerUnit). */
export function donutDefaultOutside(metresPerUnit: number): number {
  if (!Number.isFinite(metresPerUnit) || metresPerUnit <= 0) return DONUT_DEFAULT_OUTSIDE_MM;
  return +(DONUT_DEFAULT_OUTSIDE_MM * 0.001 / metresPerUnit).toPrecision(12);
}

export function donutInsidePrompt(defaultInside: number): string {
  return `DONUT  Specify inside diameter of donut <${formatDonutNumber(defaultInside)}>:`;
}

export function donutOutsidePrompt(defaultOutside: number): string {
  return `DONUT  Specify outside diameter of donut <${formatDonutNumber(defaultOutside)}>:`;
}

/** Suggested default outside diameter after `inside` is chosen: keeps `lastOutside` when larger, else adds the default size. */
export function nextOutsideDefault(lastOutside: number, inside: number, metresPerUnit: number): number {
  if (Number.isFinite(lastOutside) && lastOutside > inside && lastOutside > 0) return lastOutside;
  return +(inside + donutDefaultOutside(metresPerUnit)).toPrecision(12);
}

/** Parses a diameter typed at the DONUT inside/outside prompt. */
export function parseDonutDiameter(
  raw: string,
  kind: 'inside' | 'outside',
  inside = 0
): { ok: true; value: number } | { ok: false; error: string } {
  const t = raw.trim();
  if (!/^(?:\d+\.?\d*|\.\d+)$/.test(t)) {
    return {
      ok: false,
      error: kind === 'inside'
        ? 'DONUT  Type a non-negative number (0 for a solid dot).'
        : 'DONUT  Type a positive outside diameter.'
    };
  }
  const n = Number(t);
  if (!Number.isFinite(n)) {
    return { ok: false, error: 'DONUT  Type a valid number.' };
  }
  if (kind === 'inside') {
    if (n < 0) return { ok: false, error: 'DONUT  Inside diameter cannot be negative.' };
    return { ok: true, value: n };
  }
  if (n <= 0) return { ok: false, error: 'DONUT  Outside diameter must be greater than 0.' };
  if (n <= inside) return { ok: false, error: 'DONUT  Outside diameter must be greater than inside diameter.' };
  return { ok: true, value: n };
}

/** One donut as a single existing circle SketchItem with an opaque solid hatch and optional circular hole. */
export function donutItem(
  centre: Pt,
  insideDia: number,
  outsideDia: number,
  layer: string,
  props: ObjectProps = {}
): Omit<SketchItem, 'id'> {
  const outerR = outsideDia / 2;
  const innerR = insideDia > 0 ? insideDia / 2 : 0;
  return {
    kind: 'circle',
    layer,
    pts: [[centre[0], centre[1]]],
    r: outerR,
    hatch: { pattern: 'solid', scale: 3, angle: 0, opaque: true },
    ...(innerR > 0 ? { holes: [circlePts(centre, innerR, DONUT_HOLE_SIDES)] } : {}),
    ...props
  };
}
