import type { MvLoop, MvLoopFeedKind, MvLoopSection, Project } from '../types';
import { parseLoopCable } from '../calc/mvRing';
import { mvSourcesOf } from '../calc/mvSources';
import { MV_SOURCE_KINDS } from '../model/hvSupply';
import { addMvLoop, loopSummaries, updateMvLoop, type LoopCheck, type LoopSummary } from '../model/mvLoops';
import { networkTypeOf } from '../model/mvRadial';
import { mainBoards } from '../model/transformers';
import { fmtFixed as fmt, fmtUpTo } from '../util/format';
import { mvFormOf, type MvForm } from './mvSubstationSheet';
import { cellName, STYLE, type SheetEdit, type SheetModel } from './sheet';

/** MV side → Grid & generators, second grid: one row per named MV loop (the ring cable, what is on it, the ring currents,
 * the normally open point) and a blank row that adds a loop when a name is typed. The unnamed default rings have no record
 * to edit and are not rows. Which RMUs and substations are on a loop is set on the Substations and RMUs tabs. */

export interface MvLoopLine { loopId: string; feed: MvLoopFeedKind; radial: boolean; severity: 'ok' | 'warn' | 'bad' | 'note' | 'none' }
export type MvLoopRow = { type: 'loop'; loop: MvLoopLine } | { type: 'blank' };

export interface MvLoopSheet extends SheetModel {
  rows: MvLoopRow[];
  form: MvForm;
}

const COLS = 16;
/** The ORDER list of a radial feeder: which way its cable runs through the substations. */
export const LOOP_ORDERS = ['Substation order', 'Reverse order'];
/** The TYPE list; an open ring is stored as no type. */
const TYPES: { label: string; value: MvLoop['networkType'] }[] = [{ label: 'Open ring', value: undefined }, { label: 'Radial', value: 'radial' }, { label: 'Closed ring', value: 'closed-ring' }];
const key = (s: string) => s.trim().toLowerCase();
const blank = (v: string) => v === '' || v === '—';
/** Digits with one decimal point, or NaN: no hex, exponent or "Infinity". */
const numOf = (v: string, unit?: RegExp) => {
  const n = (unit ? v.replace(unit, '') : v).trim().replace(/,(?=\d{3}\b)/g, '').replace(',', '.');
  return /^-?(\d+(\.\d*)?|\.\d+)$/.test(n) ? Number(n) : NaN;
};
/** Whether two cable texts may name different cables: the same size and metal, or the same words, are one cable. */
function newCable(a: string | undefined, b: string | undefined): boolean {
  const plain = (t: string | undefined) => (t ?? '').toLowerCase().replace(/\s+/g, '');
  const x = parseLoopCable(a), y = parseLoopCable(b);
  return x && y ? x.csaMm2 !== y.csaMm2 || x.metal !== y.metal : plain(a) !== plain(b);
}
/** A loop's sections without what was typed for the loop cable; undefined when nothing was. */
function clearedForCable(sections: MvLoopSection[] | undefined): MvLoopSection[] | undefined {
  if (!sections?.some((s) => !s.csaMm2 && (s.ratedA !== undefined || s.rOhmPerKm !== undefined || s.xOhmPerKm !== undefined))) return undefined;
  return sections.map((s) => {
    if (s.csaMm2) return s;
    const { ratedA: _a, rOhmPerKm: _r, xOhmPerKm: _x, ...rest } = s;
    return rest;
  }).filter((s) => Object.keys(s).length > 2);
}

/** One entry of the Fed from list, with what it sets on the loop. */
interface FeedChoice { label: string; patch: Partial<MvLoop> }

/** Everything a loop can be fed from: each grid source (the utility, or its MV switchboard bus), each MV source and each transformer board. */
export function loopFeedChoices(project: Project, loop?: MvLoop): FeedChoice[] {
  const grids = project.gridSources ?? [];
  const none = { sourceId: undefined, mvSourceId: undefined, txBoardId: undefined, section: undefined };
  const gridChoices = (suffix: string, kind: 'grid' | 'mv-switchboard'): FeedChoice[] => (grids.length ? grids : [undefined]).map((g, i) => ({
    label: g ? `${g.name}${suffix}` : `Utility grid${suffix}`,
    patch: { ...none, feedKind: kind, ...(i > 0 && g ? { sourceId: g.id } : {}), ...(kind === 'mv-switchboard' ? { section: loop?.section ?? 'A' } : {}) }
  }));
  return [
    ...gridChoices('', 'grid'),
    ...gridChoices(' · MV switchboard', 'mv-switchboard'),
    ...mvSourcesOf(project).map((s) => ({ label: `${s.name} (${MV_SOURCE_KINDS.find((k) => k.value === s.kind)?.label ?? s.kind})`, patch: { ...none, feedKind: 'mv-source' as const, mvSourceId: s.id } })),
    ...mainBoards(project).filter((b) => b.sourceKva).map((b) => ({ label: `${b.id} (${b.sourceKva} kVA)`, patch: { ...none, feedKind: 'transformer' as const, txBoardId: b.id } }))
  ];
}

/** The feed a loop has now, as its label in `loopFeedChoices` ('—' when its source or board is not set). */
function feedLabelOf(project: Project, loop: MvLoop, choices: FeedChoice[]): string {
  const fk: MvLoopFeedKind = loop.feedKind ?? (loop.mvSourceId ? 'mv-source' : loop.txBoardId ? 'transformer' : 'grid');
  const hit = choices.find((c) => {
    if (c.patch.feedKind !== fk) return false;
    if (fk === 'mv-source') return c.patch.mvSourceId === loop.mvSourceId;
    if (fk === 'transformer') return c.patch.txBoardId === loop.txBoardId;
    const g = project.gridSources ?? [];
    const want = loop.sourceId && g.some((x) => x.id === loop.sourceId) ? loop.sourceId : g[0]?.id;
    return (c.patch.sourceId ?? g[0]?.id) === want;
  });
  return hit?.label ?? '—';
}

/** Two RMU names, then how many more. */
const named = (names: string[]) => `${names.slice(0, 2).join(', ')}${names.length > 2 ? ` + ${names.length - 2}` : ''}`;

const SHORT: Partial<Record<LoopCheck['code'], (c: LoopCheck) => string>> = {
  'no-nop': () => 'no N/O',
  'many-nop': () => 'more than one N/O',
  'closed-nop': () => 'N/O set on closed ring',
  'loop-load': (c) => (c.status === 'bad' ? 'one leg out over cable' : 'one leg out near cable rating'),
  'changed-over': (c) => `${named(c.rmus!)} ${c.rmus!.length > 1 ? 'run' : 'runs'} on ${c.on}`,
  'either-feeder': (c) => `${named(c.rmus!)} counted on both feeders`,
  'feeder-load': (c) => `${c.status === 'bad' ? 'feeder over cable' : 'feeder near cable rating'}${c.when ? ` with ${c.when}` : ''}`,
  'no-source': () => 'no source chosen',
  'no-transformer': () => 'no transformer chosen'
};

/** The first bad then the first warn of a loop's checks in a few words, else its neutral note, else a tick. */
function statusOf(checks: LoopCheck[]): { text: string; severity: MvLoopLine['severity'] } {
  const short = (c: LoopCheck) => SHORT[c.code]?.(c) ?? c.text;
  const bad = checks.find((c) => c.status === 'bad'), warn = checks.find((c) => c.status === 'warn'), note = checks.find((c) => c.status === 'note');
  if (bad) return { text: short(bad), severity: 'bad' };
  if (warn) return { text: short(warn), severity: 'warn' };
  if (note) return { text: short(note), severity: 'note' };
  return checks.length ? { text: '✓', severity: 'ok' } : { text: '—', severity: 'none' };
}

export function buildMvLoopSheet(project: Project): MvLoopSheet {
  const loops = project.mvLoops ?? [];
  const sums = new Map(loopSummaries(project).filter((s): s is LoopSummary & { loopId: string } => !!s.loopId).map((s) => [s.loopId, s]));
  const rows: MvLoopRow[] = [];
  const lines: (string | number)[][] = [];
  const styles: Record<string, string> = {};
  const line = () => Array<string | number>(COLS).fill('');
  const choices = loopFeedChoices(project);

  for (const lp of loops) {
    const sum = sums.get(lp.id);
    const fk: MvLoopFeedKind = lp.feedKind ?? (lp.mvSourceId ? 'mv-source' : lp.txBoardId ? 'transformer' : 'grid');
    const st = statusOf(sum?.checks ?? []);
    const l = line();
    const radial = lp.networkType === 'radial', closed = lp.networkType === 'closed-ring';
    const hasRmus = !!sum?.rmus.length;
    l[0] = lp.name;
    l[1] = (TYPES.find((t) => t.value === lp.networkType) ?? TYPES[0]).label;
    l[2] = feedLabelOf(project, lp, choices);
    l[3] = fk === 'mv-switchboard' ? lp.section ?? 'A' : '—';
    l[4] = lp.kv ? String(lp.kv) : sum ? String(sum.sourceKv) : '';
    l[5] = lp.cable ?? '';
    l[6] = lp.ratedA ? String(lp.ratedA) : '';
    l[7] = lp.lengthM ? fmtUpTo(lp.lengthM, 1) : '';
    l[8] = radial ? LOOP_ORDERS[lp.reverse ? 1 : 0] : '—';
    l[9] = sum ? String(sum.rmus.length) : '0';
    l[10] = sum ? String(sum.substations.length) : '0';
    l[11] = sum && sum.demandKva > 0 ? fmt(sum.demandKva, 0) : '—';
    // Radial: the one feeder current, and nothing can back-feed it. Closed ring: the two ends, split by the section cables.
    const ends = sum?.ring && !sum.ring.problem ? [sum.ring.sections[0].currentA!, sum.ring.sections[sum.ring.sections.length - 1].currentA!] : undefined;
    l[12] = radial ? (sum?.feederCurrentA !== undefined && ((hasRmus && sum.fullLoopCurrentA > 0) || sum.transferA !== undefined) ? fmt(sum.feederCurrentA, 1) : '—')
      : closed ? (hasRmus ? (ends ? `${fmt(ends[0], 1)} / ${fmt(ends[1], 1)}` : 'not calculated') : '—')
        : sum?.leg1CurrentA !== undefined && sum.leg2CurrentA !== undefined ? `${fmt(sum.leg1CurrentA, 1)} / ${fmt(sum.leg2CurrentA, 1)}` : '—';
    // Radial: the worst case with a changeover (one other feeder or supply out); nothing can back-feed it otherwise.
    l[13] = radial ? (sum?.transferA !== undefined ? fmt(sum.transferA, 1) : hasRmus ? 'no back-feed' : '—') : sum && sum.fullLoopCurrentA > 0 && (!closed || hasRmus) ? fmt(sum.fullLoopCurrentA, 1) : '—';
    l[14] = sum?.normallyOpen.length ? sum.normallyOpen.map((n) => `${n.rmu} ${n.way}`).join(', ') : '—';
    l[15] = st.text;
    const y = rows.length;
    for (const x of [9, 10, 11, 12, 13, 14]) styles[cellName(x, y)] = STYLE.calc;
    if (!radial) styles[cellName(8, y)] = STYLE.calc;
    else if (!lp.reverse) styles[cellName(8, y)] = STYLE.muted;
    if (fk !== 'mv-switchboard') styles[cellName(3, y)] = STYLE.calc;
    if (!lp.kv) styles[cellName(4, y)] = STYLE.muted;
    rows.push({ type: 'loop', loop: { loopId: lp.id, feed: fk, radial, severity: st.severity } });
    lines.push(l);
  }
  rows.push({ type: 'blank' });
  lines.push(line());

  const titles = ['NAME', 'TYPE', 'FED FROM', 'SECTION', 'kV', 'CABLE', 'RATED A', 'LENGTH m', 'ORDER', 'RMUs', 'SUBSTATIONS', 'DEMAND kVA', 'BOTH LEGS', 'ONE LEG OUT', 'N/O AT', 'STATUS'];
  const widths = [110, 116, 170, 66, 56, 170, 70, 76, 150, 56, 96, 90, 100, 90, 110, 200];
  const left = new Set([0, 1, 2, 5, 8, 14, 15]);
  const sources: Record<number, string[]> = { 1: TYPES.map((t) => t.label), 2: ['—', ...choices.map((c) => c.label)], 3: ['A', 'B'], 8: LOOP_ORDERS };

  const editable = (y: number, x: number): boolean => {
    const r = rows[y];
    if (!r) return false;
    if (r.type === 'blank') return x === 0;
    if (x === 3) return r.loop.feed === 'mv-switchboard';
    if (x === 8) return r.loop.radial;
    return x <= 7;
  };

  return {
    cols: titles.map((title, x) => ({ title, width: widths[x], input: true, align: left.has(x) ? 'left' : 'center', source: sources[x] })),
    data: lines,
    merges: {},
    groups: [{ title: 'LOOP', colspan: 5 }, { title: 'RING CABLE', colspan: 4 }, { title: 'ON THE LOOP', colspan: 3 }, { title: 'CURRENT A', colspan: 2 }, { title: '', colspan: 2 }],
    styles,
    editable,
    freezeColumns: 1,
    shape: JSON.stringify([rows.map((r) => (r.type === 'loop' ? `loop:${r.loop.loopId}:${r.loop.feed}` : 'blank')), choices.map((c) => c.label)]),
    rows,
    form: mvFormOf(project, 'MV SOURCES AND LOOPS')
  };
}

/** Applies typed, picked or pasted values through `updateMvLoop` (what the Loop table did); each applied edit adds its
 * status line, each refused one its reason. A name typed in the blank row adds a loop. */
export function applyMvLoopEdits(project: Project, sheet: MvLoopSheet, edits: SheetEdit[]): { project: Project; rejected: string[]; messages: string[] } {
  const rejected: string[] = [];
  const messages: string[] = [];
  let p = project;
  const notes: string[] = [];
  for (const e of edits) {
    if (!sheet.editable(e.y, e.x)) continue;
    const row = sheet.rows[e.y];
    const v = String(e.value ?? '').trim();
    if (row.type === 'blank') {
      if (!v) continue;
      const r = addMvLoop(p, { name: v });
      p = r.project;
      messages.push(`Added ${r.loop.name} (undo with ⌘Z)`);
      continue;
    }
    const id = row.loop.loopId;
    const lp = (p.mvLoops ?? []).find((x) => x.id === id);
    if (!lp) continue;
    // Same value as shown (and not a default being pinned): nothing to apply.
    if (v === String(sheet.data[e.y][e.x]) && sheet.styles[cellName(e.x, e.y)] !== STYLE.muted) continue;
    let patch: Partial<MvLoop> | undefined;
    switch (e.x) {
      case 0: patch = { name: v || lp.id }; break;
      case 1: {
        const t = blank(v) ? TYPES[0] : TYPES.find((x) => key(x.label) === key(v));
        if (!t) rejected.push(`${lp.name}: type is ${TYPES.map((x) => x.label).join(', ')}`); else if (t.value !== networkTypeOf(lp)) patch = { networkType: t.value };
        break;
      }
      case 2: {
        if (blank(v)) continue;
        const c = loopFeedChoices(p, lp).find((x) => key(x.label) === key(v));
        if (!c) rejected.push(`${lp.name}: ${v} is not a source, MV switchboard or transformer of this project`); else patch = c.patch;
        break;
      }
      case 3: { const b = v.toUpperCase(); if (b === 'A' || b === 'B') patch = { section: b }; else rejected.push(`${lp.name}: section is A or B`); break; }
      case 4: case 6: case 7: {
        const n = blank(v) ? undefined : numOf(v, e.x === 4 ? /\s*kV$/i : e.x === 6 ? /\s*A$/i : /\s*m$/i);
        if (n !== undefined && !(n > 0)) { rejected.push(`${lp.name}: ${sheet.cols[e.x].title} must be more than 0`); break; }
        patch = e.x === 4 ? { kv: n } : e.x === 6 ? { ratedA: n } : { lengthM: n };
        break;
      }
      case 5: patch = { cable: blank(v) ? undefined : v }; break;
      case 8: {
        const k = blank(v) ? 0 : LOOP_ORDERS.findIndex((o) => key(o) === key(v));
        if (k < 0) rejected.push(`${lp.name}: ORDER is ${LOOP_ORDERS.join(' or ')}`); else if ((k === 1) !== !!lp.reverse) patch = { reverse: k === 1 ? true : undefined };
        break;
      }
      default: continue;
    }
    if (patch) {
      p = updateMvLoop(p, id, patch);
      messages.push(`Updated ${patch.name ?? lp.name} (undo with ⌘Z)`);
      // A rating, R and X typed on a section belong to the cable it had.
      const cleared = 'cable' in patch && newCable(lp.cable, patch.cable) ? clearedForCable(lp.sections) : undefined;
      if (cleared) {
        p = updateMvLoop(p, id, { sections: cleared.length ? cleared : undefined });
        notes.push(`${lp.name}: RATED A, R and X typed on sections with the loop cable cleared (undo with ⌘Z)`);
      }
    }
  }
  // Last, so the status line ends on it.
  return { project: p, rejected, messages: [...messages, ...notes] };
}
