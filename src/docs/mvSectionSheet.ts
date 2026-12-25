import { mvPlan } from '../diagram/mvArrangement';
import { feederRoutes } from '../model/mvPrimary';
import type { MvLoop, MvLoopSection, Project } from '../types';
import { matchSections, MV_CABLE_SIZES, mvCableOf, mvCableText, parseLoopCable, type MvRingResult } from '../calc/mvRing';
import { loopSummaries, sectionRating, updateMvSection } from '../model/mvLoops';
import { txName } from '../model/transformers';
import { fmtFixed as fmt, fmtUpTo } from '../util/format';
import { cellName, STYLE, type SheetEdit, type SheetModel } from './sheet';

/** MV side → Grid & generators, under the loops: the cable sections of the selected loop, in ring order from the supply.
 * Length, cable, rating, R and X are typed or chosen (muted while they take their default); the rest is calculated. */

export interface MvSectionRow { from: string; to: string; severity: 'ok' | 'warn' | 'bad' | 'note' | 'none' }

export interface MvSectionSheet extends SheetModel {
  loopId: string;
  title: string;
  rows: MvSectionRow[];
}

const LENGTH = 2, CABLE = 3, RATED = 4, R = 5, X = 6, STATUS = 10;
const LOOP_CABLE = ' (loop cable)';
const blank = (v: string) => v === '' || v === '—';
/** Digits with one decimal point, or NaN: no hex, exponent or "Infinity". */
const decimal = (v: string) => (/^-?(\d+(\.\d*)?|\.\d+)$/.test(v) ? Number(v) : NaN);
const numOf = (v: string, unit: RegExp) => decimal(v.replace(unit, '').trim().replace(/,(?=\d{3}\b)/g, '').replace(',', '.'));
const TYPED_FOR_CABLE = [['ratedA', 'RATED A'], ['rOhmPerKm', 'R'], ['xOhmPerKm', 'X']] as const;
const sameCable = (a?: MvLoopSection, b?: { csaMm2: number; metal: string }) => a?.csaMm2 === b?.csaMm2 && a?.metal === b?.metal;

function statusOf(ring: MvRingResult, i: number, loop: MvLoop, open: number | undefined): { text: string; severity: MvSectionRow['severity'] } {
  const s = ring.sections[i];
  // What the loop says of this section comes first, whatever else is missing.
  const said = sectionRating(ring, i, loop);
  const when = s.worstCase ? ` with ${s.worstCase}` : '';
  if (said === 'over') return { text: `over rating${when}`, severity: 'bad' };
  if (said === 'near') return { text: `near rating${when}`, severity: 'warn' };
  if (said === 'missing') return { text: 'rating missing', severity: 'warn' };
  if (ring.problem === 'cable' && !s.cable) return { text: 'choose the cable size', severity: 'note' };
  if (ring.problem === 'lengths') return { text: 'ring lengths missing', severity: 'note' };
  if (ring.problem === 'no-length') return { text: 'no length left for blank sections', severity: 'bad' };
  if (ring.problem) return { text: '—', severity: 'none' };
  if (!s.ratedA) return { text: 'rating missing', severity: 'warn' };
  if (i === open) return { text: 'N/O', severity: 'note' };
  return s.pct === undefined ? { text: '—', severity: 'none' } : { text: '✓', severity: 'ok' };
}

/** The sections of a loop; undefined when nothing is on it. */
export function buildMvSectionSheet(project: Project, loopId: string | undefined): MvSectionSheet | undefined {
  const loop = (project.mvLoops ?? []).find((l) => l.id === loopId);
  const sum = loop && loopSummaries(project).find((s) => s.loopId === loop.id);
  const ring = sum?.ring;
  if (!loop || !sum || !ring) return undefined;
  const radial = loop.networkType === 'radial', closed = loop.networkType === 'closed-ring';
  const loopCable = parseLoopCable(loop.cable);
  const end = (e: string) => (!e ? sum.feedLabel : e.startsWith('tx:') ? txName(project, e.slice(3)) ?? e.slice(3) : e);
  // The open section of an open ring: the one with no current while exactly one N/O is set.
  const nop = !loop.networkType && sum.normallyOpen.length === 1 ? sum.normallyOpen[0] : undefined;
  const open = nop && sum.points.indexOf(nop.rmu) + (nop.way === 'R1' ? 0 : 1);

  const rows: MvSectionRow[] = [];
  const data: (string | number)[][] = [];
  const styles: Record<string, string> = {};
  const shown = (v: number | undefined) => (v === undefined ? '—' : fmt(v, 1));
  ring.sections.forEach((s, i) => {
    const t = s.stored;
    const st = statusOf(ring, i, loop, open);
    data.push([
      String(i + 1), `${end(s.from)} – ${end(s.to)}`,
      s.lengthM === undefined ? '' : fmtUpTo(s.lengthM, 1),
      s.cable ? mvCableText(s.cable) : '',
      s.ratedA === undefined ? '' : fmtUpTo(s.ratedA, 1),
      s.rOhmPerKm === undefined ? '' : t?.rOhmPerKm !== undefined ? fmtUpTo(s.rOhmPerKm, 4) : s.rOhmPerKm.toFixed(s.rOhmPerKm < 0.1 ? 4 : 3),
      s.xOhmPerKm === undefined ? '' : t?.xOhmPerKm !== undefined ? fmtUpTo(s.xOhmPerKm, 4) : s.xOhmPerKm.toFixed(3),
      shown(s.currentA),
      // While something is missing, the worst current only where a verdict rests on it.
      radial ? (s.worstA !== undefined ? shown(s.worstA) : 'no back-feed') : ring.problem && s.pct === undefined ? '—' : shown(s.worstA),
      shown(s.pct),
      st.text
    ]);
    for (const x of [0, 1, 7, 8, 9]) styles[cellName(x, i)] = STYLE.calc;
    [t?.lengthM, t?.csaMm2, t?.ratedA, t?.rOhmPerKm, t?.xOhmPerKm].forEach((v, k) => { if (v === undefined) styles[cellName(LENGTH + k, i)] = STYLE.muted; });
    rows.push({ from: s.from, to: s.to, severity: st.severity });
  });

  const total = loop.lengthM && loop.lengthM > 0 ? fmtUpTo(loop.lengthM, 1) : undefined;
  const typed = `${fmtUpTo(ring.typedM, 1)} m typed`;
  const note = !ring.blanks ? `${typed}${total ? `, loop LENGTH m ${total}` : ''}`
    : ring.shareM !== undefined ? `${typed} + ${ring.blanks} blank × ${fmtUpTo(ring.shareM, 1)} m = ${fmtUpTo(ring.totalM, 1)} m, against the loop's LENGTH m ${total}`
      : `${typed} + ${ring.blanks} blank${total ? `, loop LENGTH m ${total}` : ''}`;
  const count = data.length;
  // RMUs of other feeders that can change over to this one: the feeders they come from.
  const from = radial ? feederRoutes(project, mvPlan(project)).get(loop.id)?.flatMap((it) => (it.from ? [it.from] : [])) ?? [] : [];
  const names = [...new Set(from)].map((id) => project.mvLoops?.find((l) => l.id === id)?.name ?? id);
  const takes = from.length ? ` · takes ${from.length} RMU${from.length === 1 ? '' : 's'} from ${names.join(', ')}` : '';

  const titles = ['No.', 'FROM – TO', 'LENGTH m', 'CABLE', 'RATED A', 'R Ω/km (20 °C)', 'X Ω/km (typical)', 'CURRENT A', 'WORST A', '% OF RATED (worst)', 'STATUS'];
  const widths = [46, 270, 90, 140, 80, 110, 120, 100, 90, 130, 200];
  const choices = [loopCable ? `${mvCableText(loopCable)}${LOOP_CABLE}` : '', ...(['cu', 'al'] as const).flatMap((metal) => MV_CABLE_SIZES.map((csaMm2) => mvCableText({ csaMm2, metal })))];

  return {
    loopId: loop.id,
    title: `${radial ? 'FEEDER' : 'RING'} SECTIONS — ${loop.name} (${radial ? 'radial' : closed ? 'closed ring' : 'open ring'})${radial && loop.reverse ? ', reverse order' : ''}${takes}${closed ? ' · needs ring breakers and protection' : ''}`,
    cols: titles.map((title, x) => ({ title, width: widths[x], input: x >= LENGTH && x <= X, align: x === 1 || x === CABLE || x === STATUS ? 'left' : 'center', ...(x === CABLE ? { source: choices } : {}) })),
    data,
    merges: {},
    groups: [{ title: radial ? 'FEEDER' : 'RING', colspan: 2 }, { title: 'SECTION CABLE', colspan: 5 }, { title: 'LOAD', colspan: 3 }, { title: '', colspan: 1 }],
    totals: [`TOTAL · ${count} section${count === 1 ? '' : 's'}`, '', ring.totalM === undefined ? '—' : fmtUpTo(ring.totalM, 1), note, '', '', '', '', '', '', ''],
    totalSpans: [2, 0, 1, 8, 0, 0, 0, 0, 0, 0, 0],
    styles,
    editable: (y, x) => y < count && x >= LENGTH && x <= X,
    freezeColumns: 2,
    shape: JSON.stringify([loop.id, rows.map((r) => [r.from, r.to]), choices[0]]),
    rows
  };
}

/** Applies typed, picked or pasted values through `updateMvSection`; each applied edit adds its status line, each
 * refused one its reason. A blank clears the typed value, so the default comes back. */
export function applyMvSectionEdits(project: Project, sheet: MvSectionSheet, edits: SheetEdit[]): { project: Project; rejected: string[]; messages: string[] } {
  const rejected: string[] = [];
  const messages: string[] = [];
  let p = project;
  // The stored section behind a row, matched as the calculation does (a ring with one RMU has the same ends twice).
  const storedAt = (y: number) => matchSections((p.mvLoops ?? []).find((l) => l.id === sheet.loopId)?.sections ?? [], sheet.rows.map((r) => [r.from, r.to] as const))[y];
  // Rows whose cable changed, with the section as it was: its typed values went, unless the same change brings them.
  const recabled = new Map<number, MvLoopSection>();
  for (const e of edits) {
    if (!sheet.editable(e.y, e.x)) continue;
    const row = sheet.rows[e.y];
    const v = String(e.value ?? '').trim();
    // Same value as shown (and not a default being pinned): nothing to apply. After a new cable in the same change every
    // cell of the row counts, since what it showed has just been cleared.
    if (!recabled.has(e.y) && v === String(sheet.data[e.y][e.x]) && sheet.styles[cellName(e.x, e.y)] !== STYLE.muted) continue;
    const where = `section ${e.y + 1}`;
    let patch: Partial<MvLoopSection>;
    if (e.x === CABLE) {
      const old = storedAt(e.y);
      const loopCable = parseLoopCable((p.mvLoops ?? []).find((l) => l.id === sheet.loopId)?.cable);
      const back = blank(v) || v.endsWith(LOOP_CABLE);
      const cable = back ? undefined : mvCableOf(v);
      if (!back && !cable) { rejected.push(`${where}: CABLE is 95 to 300 mm² Cu or Al`); continue; }
      if (back ? old?.csaMm2 === undefined : sameCable(old, cable)) continue;
      // The rating, R and X typed over belong to the cable they were typed for.
      const eff = (c?: { csaMm2: number; metal: string }) => (c ? `${c.csaMm2}${c.metal}` : '');
      const was = old?.csaMm2 && old.metal ? { csaMm2: old.csaMm2, metal: old.metal } : loopCable;
      const changed = eff(was) !== eff(cable ?? loopCable);
      if (changed && old && !recabled.has(e.y)) recabled.set(e.y, old);
      patch = { csaMm2: cable?.csaMm2, metal: cable?.metal, ...(changed ? { ratedA: undefined, rOhmPerKm: undefined, xOhmPerKm: undefined } : {}) };
    } else {
      // R and X are under 1: their comma is a decimal comma (0,125), never a thousands separator.
      const n = blank(v) ? undefined : e.x === LENGTH ? numOf(v, /\s*m$/i) : e.x === RATED ? numOf(v, /\s*A$/i) : decimal(v.replace(/\s*Ω\/km$/i, '').replace(',', '.'));
      // A section may have no length (a solid joint); a rating, R and X may not be nothing.
      if (n !== undefined && !(Number.isFinite(n) && (e.x === LENGTH ? n >= 0 : n > 0))) {
        rejected.push(`${where}: ${sheet.cols[e.x].title} must be ${e.x === LENGTH ? '0 or more' : 'more than 0'}`);
        continue;
      }
      patch = e.x === LENGTH ? { lengthM: n } : e.x === RATED ? { ratedA: n } : e.x === R ? { rOhmPerKm: n } : { xOhmPerKm: n };
    }
    const next = updateMvSection(p, sheet.loopId, row.from, row.to, patch);
    if (next !== p) { p = next; messages.push(`Updated ${where} (undo with ⌘Z)`); }
  }
  for (const [y, old] of recabled) {
    const now = storedAt(y);
    const gone = TYPED_FOR_CABLE.filter(([k]) => old[k] !== undefined && now?.[k] === undefined).map(([, name]) => name);
    if (gone.length) messages.push(`section ${y + 1}: ${gone.join(', ')} cleared for the new cable (undo with ⌘Z)`);
  }
  return { project: p, rejected, messages };
}
