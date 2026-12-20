import type { MvLoop, MvLoopFeedKind, Project } from '../types';
import { mvSourcesOf } from '../calc/mvSources';
import { MV_SOURCE_KINDS } from '../model/hvSupply';
import { addMvLoop, loopSummaries, updateMvLoop, type LoopCheck, type LoopSummary } from '../model/mvLoops';
import { mainBoards } from '../model/transformers';
import { fmtFixed as fmt, fmtUpTo } from '../util/format';
import { mvFormOf, type MvForm } from './mvSubstationSheet';
import { cellName, STYLE, type SheetEdit, type SheetModel } from './sheet';

/** MV side → Grid & generators, second grid: one row per named MV loop (the ring cable, what is on it, the ring currents,
 * the normally open point) and a blank row that adds a loop when a name is typed. The unnamed default rings have no record
 * to edit and are not rows. Which RMUs and substations are on a loop is set on the Substations and RMUs tabs. */

export interface MvLoopLine { loopId: string; feed: MvLoopFeedKind; severity: 'ok' | 'warn' | 'bad' | 'none' }
export type MvLoopRow = { type: 'loop'; loop: MvLoopLine } | { type: 'blank' };

export interface MvLoopSheet extends SheetModel {
  rows: MvLoopRow[];
  form: MvForm;
}

const COLS = 14;
const key = (s: string) => s.trim().toLowerCase();
const blank = (v: string) => v === '' || v === '—';
const numOf = (v: string, unit?: RegExp) => Number((unit ? v.replace(unit, '') : v).trim().replace(/,(?=\d{3}\b)/g, '').replace(',', '.'));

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

/** The first bad then the first warn of a loop's checks in a few words, else a tick. */
function statusOf(checks: LoopCheck[]): { text: string; severity: MvLoopLine['severity'] } {
  const short = (c: LoopCheck) => (/^No normally open/.test(c.text) ? 'no N/O'
    : /^\d+ normally open/.test(c.text) ? 'more than one N/O'
      : /^N−1 loop current/.test(c.text) ? (c.status === 'bad' ? 'one leg out over cable' : 'one leg out near cable rating')
        : /^Select an MV source/.test(c.text) ? 'no source chosen'
          : /^Select a transformer/.test(c.text) ? 'no transformer chosen' : c.text);
  const bad = checks.find((c) => c.status === 'bad'), warn = checks.find((c) => c.status === 'warn');
  if (bad) return { text: short(bad), severity: 'bad' };
  if (warn) return { text: short(warn), severity: 'warn' };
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
    l[0] = lp.name;
    l[1] = feedLabelOf(project, lp, choices);
    l[2] = fk === 'mv-switchboard' ? lp.section ?? 'A' : '—';
    l[3] = lp.kv ? String(lp.kv) : sum ? String(sum.sourceKv) : '';
    l[4] = lp.cable ?? '';
    l[5] = lp.ratedA ? String(lp.ratedA) : '';
    l[6] = lp.lengthM ? fmtUpTo(lp.lengthM, 1) : '';
    l[7] = sum ? String(sum.rmus.length) : '0';
    l[8] = sum ? String(sum.substations.length) : '0';
    l[9] = sum && sum.demandKva > 0 ? fmt(sum.demandKva, 0) : '—';
    l[10] = sum?.leg1CurrentA !== undefined && sum.leg2CurrentA !== undefined ? `${fmt(sum.leg1CurrentA, 1)} / ${fmt(sum.leg2CurrentA, 1)}` : '—';
    l[11] = sum && sum.fullLoopCurrentA > 0 ? fmt(sum.fullLoopCurrentA, 1) : '—';
    l[12] = sum?.normallyOpen.length ? sum.normallyOpen.map((n) => `${n.rmu} ${n.way}`).join(', ') : '—';
    l[13] = st.text;
    const y = rows.length;
    for (const x of [7, 8, 9, 10, 11, 12]) styles[cellName(x, y)] = STYLE.calc;
    if (fk !== 'mv-switchboard') styles[cellName(2, y)] = STYLE.calc;
    if (!lp.kv) styles[cellName(3, y)] = STYLE.muted;
    rows.push({ type: 'loop', loop: { loopId: lp.id, feed: fk, severity: st.severity } });
    lines.push(l);
  }
  rows.push({ type: 'blank' });
  lines.push(line());

  const titles = ['NAME', 'FED FROM', 'SECTION', 'kV', 'CABLE', 'RATED A', 'LENGTH m', 'RMUs', 'SUBSTATIONS', 'DEMAND kVA', 'BOTH LEGS', 'ONE LEG OUT', 'N/O AT', 'STATUS'];
  const widths = [110, 170, 66, 56, 170, 70, 76, 56, 96, 90, 100, 90, 110, 200];
  const left = new Set([0, 1, 4, 12, 13]);
  const sources: Record<number, string[]> = { 1: ['—', ...choices.map((c) => c.label)], 2: ['A', 'B'] };

  const editable = (y: number, x: number): boolean => {
    const r = rows[y];
    if (!r) return false;
    if (r.type === 'blank') return x === 0;
    if (x === 2) return r.loop.feed === 'mv-switchboard';
    return x <= 6;
  };

  return {
    cols: titles.map((title, x) => ({ title, width: widths[x], input: true, align: left.has(x) ? 'left' : 'center', source: sources[x] })),
    data: lines,
    merges: {},
    groups: [{ title: 'LOOP', colspan: 4 }, { title: 'RING CABLE', colspan: 3 }, { title: 'ON THE LOOP', colspan: 3 }, { title: 'CURRENT A', colspan: 2 }, { title: '', colspan: 2 }],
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
        if (blank(v)) continue;
        const c = loopFeedChoices(p, lp).find((x) => key(x.label) === key(v));
        if (!c) rejected.push(`${lp.name}: ${v} is not a source, MV switchboard or transformer of this project`); else patch = c.patch;
        break;
      }
      case 2: { const b = v.toUpperCase(); if (b === 'A' || b === 'B') patch = { section: b }; else rejected.push(`${lp.name}: section is A or B`); break; }
      case 3: case 5: case 6: {
        const n = blank(v) ? undefined : numOf(v, e.x === 3 ? /\s*kV$/i : e.x === 5 ? /\s*A$/i : /\s*m$/i);
        if (n !== undefined && !(n > 0)) { rejected.push(`${lp.name}: ${sheet.cols[e.x].title} must be more than 0`); break; }
        patch = e.x === 3 ? { kv: n } : e.x === 5 ? { ratedA: n } : { lengthM: n };
        break;
      }
      case 4: patch = { cable: blank(v) ? undefined : v }; break;
      default: continue;
    }
    if (patch) {
      p = updateMvLoop(p, id, patch);
      messages.push(`Updated ${patch.name ?? lp.name} (undo with ⌘Z)`);
    }
  }
  return { project: p, rejected, messages };
}
