import type { Project } from '../types';
import { evaluateProject } from '../calc/electrical';
import { buildAnnotations } from '../diagram/annotations';
import type { PanelSheetOpts } from '../diagram/panelSheetParts';
import { riserSheetDrawing, type RiserSheet } from '../diagram/riserSheet';
import { borderOf } from '../model/titleBlock';
import { drawingAreaMm, drawnProject, fromSheetLabels, furnitureOf, minMmPerPx, sheetReserveMm, tiesOffSheet, type DrawingSet, type DrawingSheet, type SheetSize } from '../model/drawingSet';
import { fmtFixed } from '../util/format';

/** Drawing scales (mm per unit) tried on a paper, largest first: 9-unit text at 2.25 mm on A3, 2.8 mm on larger paper, and
 * never under 2 mm. */
const SMALL = [0.2505, 0.2205], SCALES: Partial<Record<SheetSize, number[]>> = { A2: [0.3125, 0.28, 0.2505], A1: [0.3125, 0.2505] };
const PAPERS: SheetSize[] = ['A3', 'A2', 'A1'];

/** A busbar riser sheet's drawing and the paper it was laid out for: the sheet's own, or on Auto the smallest whose
 * height and width take every floor. Undefined for any other sheet. */
export function riserSheetOn(project: Project, set: DrawingSet, s: DrawingSheet, cableRefs = false): { drawing: RiserSheet; size: SheetSize } | undefined {
  const id = drawnProject(project, set, s).riserUp;
  return id ? fitPanel(project, set, s, id, cableRefs, (o) => riserSheetDrawing(project, id, o)!) : undefined;
}

/** A sheet drawn as one panel at the largest scale its paper takes: the sheet's own paper, or on Auto the smallest that
 * holds it. `draw` lays the panel out for a drawing area. */
export function fitPanel<T extends { fits: boolean }>(project: Project, set: DrawingSet, s: DrawingSheet, id: string, cableRefs: boolean, draw: (o: PanelSheetOpts) => T): { drawing: T; size: SheetSize } | undefined {
  const reserve = sheetReserveMm(set, s), min = minMmPerPx(furnitureOf(set, s)), area = (x: SheetSize) => borderOf(project, x)?.border.area;
  const fedFrom = fromSheetLabels(project, set, s)[id], { tiesTo } = tiesOffSheet(project, set, s);
  const v = s.tags ?? set.tags, notes = v && buildAnnotations(project, evaluateProject(project));
  const valuesOf = v && notes ? (f: Project['feeders'][number]) => {
    const a = notes.feeders[f.id];
    return !a ? [] : [
      v.current && a.currentA !== undefined && `${fmtFixed(a.currentA, 0)} A`, v.vd && a.vdTotalPct !== undefined && `ΔV ${fmtFixed(a.vdTotalPct, 2)}%`,
      v.fault && a.faultKA !== undefined && `Ik ${a.faultKA.toFixed(1)} kA`, v.pf && a.pf !== undefined && `PF ${a.pf.toFixed(2)}`, v.loading && a.loadingPct !== undefined && `${fmtFixed(a.loadingPct, 0)}% of In`
    ].filter((t): t is string => !!t);
  } : undefined;
  const on = (size: SheetSize): T => {
    const mm = drawingAreaMm(size, reserve, 0, area), scales = SCALES[size] ?? SMALL;
    const at = (k: number) => draw({ width: Math.floor(mm.w / k), height: Math.floor(mm.h / k), cableRefs, fedFrom, tiesTo, valuesOf, clouds: s.clouds, arrows: s.arrows });
    for (const k of scales) { const d = at(Math.max(min, k)); if (d.fits) return d; }
    return at(Math.max(min, scales[scales.length - 1]));
  };
  if (s.size !== 'auto') return { drawing: on(s.size), size: s.size };
  for (const size of PAPERS) { const drawing = on(size); if (drawing.fits || size === 'A1') return { drawing, size }; }
  return undefined;
}
