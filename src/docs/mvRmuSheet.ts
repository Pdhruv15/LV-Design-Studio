import type { MvLoop, Project, Rmu } from '../types';
import { meshRmuNames } from '../calc/mvMeshLevels';
import { RMU_CONFIGS } from '../types';
import { rmuRecord, rmuTeeOffs, rmuWays } from '../calc/hvSupply';
import { rmuChecks, type RmuCheck } from '../calc/mvChecks';
import { RMU_INSULATIONS, RMU_OWNERS, RMU_RATED_KVS, RMU_TOFFS } from '../model/hvSupply';
import { addRmuNamed } from '../model/mvGrow';
import { loopSummaries, setRmuAlternate, type LoopCheck, type LoopSummary } from '../model/mvLoops';
import { withAlternates } from '../model/mvPrimary';
import { usableAlternate } from '../calc/mvAlternate';
import { rmuInitialDraft, saveRmu } from '../model/rmuEdit';
import { txUnits } from '../model/earthingPlan';
import { rmuUsed, substationNames } from '../model/substations';
import { fmtFixed as fmt, fmtUpTo } from '../util/format';
import { loopLabel, mvFormOf, type MvForm } from './mvSubstationSheet';
import { cellName, STYLE, type SheetEdit, type SheetModel } from './sheet';

/** MV side → RMUs drawn as a form on the load schedule's grid: one section per MV loop (a label row, its RMUs in ring order),
 * the RMUs on no loop, a blank row that adds an RMU when a name is typed, and a totals line. */

export interface MvRmuLine {
  name: string;
  loopId?: string;
  /** The first board that names it; an RMU feeding none can be deleted and takes a substation. */
  fedBy?: string;
  canNop: boolean;
  /** An alternate feeder can be chosen (or cleared): on a feeder, with two incoming ways and another radial feeder. */
  canAlt: boolean;
  tOff?: Rmu['tOff'];
  severity: 'ok' | 'warn' | 'bad' | 'none';
}
export type MvRmuRow = { type: 'loop'; loopId?: string } | { type: 'rmu'; rmu: MvRmuLine } | { type: 'blank' };

/** The RMUs of one section, in ring order. */
export interface MvRmuSection { loop?: MvLoop; names: string[]; label: boolean }

export interface MvRmuSheetOptions {
  /** Only this loop's section ('' = the RMUs on no loop). */
  loop?: string;
}

export interface MvRmuSheet extends SheetModel {
  rows: MvRmuRow[];
  sections: MvRmuSection[];
  form: MvForm;
  foot: { rmus: number; loops: number; used: number; teeOffs: number; toCheck: number };
}

const COLS = 19;
/** Columns: the alternate feeder, and those that follow it. */
const ALT = 9, NOP = 10, USED = 11, DEVICE = 12, FUSE = 13, OWNER = 14, KA_RATED = 15, KA_AT = 16, ONE_OUT = 17;
export const RMU_STATUS = 18;
export const RMU_AMPS = [400, 630, 800];
export const RMU_KA_S = ['16 kA · 1 s', '20 kA · 1 s', '20 kA · 3 s', '25 kA · 1 s', '25 kA · 3 s'];
/** Standard MV fuse ratings (A). */
export const RMU_FUSES = [6.3, 10, 16, 20, 25, 31.5, 40, 50, 63, 80, 100, 125, 160, 200];
const calcCols = [7, 8, USED, KA_RATED, KA_AT, ONE_OUT, RMU_STATUS];
const labelOf = <T extends string>(list: readonly { value: T; label: string }[], v?: T) => list.find((o) => o.value === v)?.label ?? '';
const plural = (n: number, w: string) => `${n} ${w}${n === 1 ? '' : 's'}`;
const sum = (xs: number[]) => xs.reduce((a, b) => a + b, 0);
const kAsText = (r?: Rmu) => (r?.ikKa ? `${fmtUpTo(r.ikKa, 1)} kA · ${r.ikDurationS ?? 1} s` : '');
const key = (s: string) => s.trim().toLowerCase();

/** The RMU names of the project (boards' `rmu` and `project.rmus`), as the checks list them. */
function rmuNamesOf(project: Project): string[] {
  const mains = project.boards.filter((b) => !b.upstreamId);
  return [...new Set([...mains.map((b) => b.rmu?.trim()).filter((x): x is string => !!x), ...(project.rmus ?? []).map((r) => r.name)])];
}

/** The sections of the RMUs tab: one per MV loop, then the RMUs on no loop (the only section, unlabelled, with no loops).
 * `ring` holds, per RMU, the ring it is on with its RMUs in order. */
export function rmuSections(project: Project): { sections: MvRmuSection[]; ring: Map<string, LoopSummary>; names: string[] } {
  const names = rmuNamesOf(project);
  // The RMUs on the mesh are listed apart (mvMeshSheet).
  const onMesh = meshRmuNames(project);
  const known = new Set(names.filter((n) => !onMesh.has(n)));
  const sums = loopSummaries(project);
  const ring = new Map<string, LoopSummary>();
  for (const s of sums) for (const n of s.rmus) if (known.has(n)) ring.set(n, s);
  const loops = project.mvLoops ?? [];
  const sections: MvRmuSection[] = loops.map((l) => ({ loop: l, names: (sums.find((s) => s.loopId === l.id)?.rmus ?? []).filter((n) => known.has(n)), label: true }));
  const placed = new Set(sections.flatMap((s) => s.names));
  const orphans = [...new Set([...sums.filter((s) => !s.loopId || !loops.some((l) => l.id === s.loopId)).flatMap((s) => s.rmus), ...names])].filter((n) => known.has(n) && !placed.has(n));
  if (!loops.length) sections.push({ names: orphans, label: false });
  else if (orphans.length) sections.push({ names: orphans, label: true });
  return { sections, ring, names };
}

/** The first bad then the first warn of an RMU's own checks and its loop's, in a few words. */
function statusOf(checks: RmuCheck[], loopChecks: LoopCheck[], loop?: LoopSummary, running: LoopCheck[] = []): { text: string; severity: MvRmuLine['severity'] } {
  const own: Record<string, string> = { 'Tee-off ways': 'too many tee-offs used', 'Rated voltage': 'kV below the supply', 'Short-time rating': 'kA rating below the fault' };
  const short: Partial<Record<LoopCheck['code'], (c: LoopCheck) => string>> = {
    'no-nop': () => `no N/O in ${loop?.name ?? 'the loop'}`,
    'closed-nop': () => 'N/O set on closed ring',
    'loop-load': (c) => (c.status === 'bad' ? 'one leg out over cable' : 'one leg out near cable A'),
    'feeder-load': (c) => `${c.status === 'bad' ? 'feeder over cable' : 'feeder near cable A'}${c.when ? ` with ${c.when}` : ''}`
  };
  const ofLoop = (c: LoopCheck) => short[c.code]?.(c) ?? c.text;
  // What this RMU itself runs on comes before its loop's checks.
  const changed = running.map((c) => ({ status: c.status, text: c.code === 'changed-over' ? 'on alternate all the time' : 'counted on both feeders' }));
  const all = [...checks.map((c) => ({ status: c.status, text: own[c.label] ?? c.text })), ...changed, ...loopChecks.map((c) => ({ status: c.status, text: ofLoop(c) }))];
  const bad = all.find((c) => c.status === 'bad'), warn = all.find((c) => c.status === 'warn');
  if (bad) return { text: bad.text, severity: 'bad' };
  if (warn) return { text: warn.text, severity: 'warn' };
  return all.length ? { text: '✓', severity: 'ok' } : { text: '—', severity: 'none' };
}

export function buildMvRmuSheet(project: Project, opts: MvRmuSheetOptions = {}): MvRmuSheet {
  const { sections: all, ring, names } = rmuSections(project);
  const shown = opts.loop === undefined ? all : all.filter((s) => (s.loop?.id ?? '') === opts.loop);
  const checks = new Map(rmuChecks(project).map((c) => [c.rmu, c]));
  const units = txUnits(project);
  const substations = substationNames(project);
  const loops = project.mvLoops ?? [];
  const radials = loops.filter((l) => l.networkType === 'radial');
  const loopName = (id?: string) => loops.find((l) => l.id === id)?.name;
  const sumOf = new Map(loopSummaries(project).map((x) => [x.loopId, x]));
  // Feeders that an RMU with a counted alternate uses, as normal or alternate: an RMU there without one is said.
  const paired = new Set((project.rmus ?? []).flatMap((r) => { const a = usableAlternate(project, r.name); return a ? [a.normal.id, a.alt.id] : []; }));
  const calcLine = (name: string) => rmuUsed(project, name, units);
  /** An RMU's status: its own checks and, for the last RMU of a named loop, the loop's (once per loop, as the mockup). */
  const statusFor = (name: string) => {
    const sum = ring.get(name);
    const order = sum?.rmus.filter((n) => names.includes(n)) ?? [];
    const loop = sum?.loopId && loops.some((l) => l.id === sum.loopId) && order[order.length - 1] === name ? sum : undefined;
    const running = [...sumOf.values()].flatMap((x) => x.checks).find((c) => c.rmus?.includes(name));
    const out = statusOf(checks.get(name)?.checks ?? [], loop ? loop.checks.filter((c) => !c.rmus && (c.status === 'bad' || c.status === 'warn')) : [], sum, running ? [running] : []);
    if ((out.severity === 'ok' || out.severity === 'none') && sum?.loopId && paired.has(sum.loopId) && !rmuRecord(project, name)?.altLoopId) return { text: 'one feeder only', severity: 'none' as const };
    return out;
  };

  const rows: MvRmuRow[] = [];
  const lines: (string | number)[][] = [];
  const merges: Record<string, [number, number]> = {};
  const styles: Record<string, string> = {};
  const line = () => Array<string | number>(COLS).fill('');

  for (const sec of shown) {
    if (sec.label) {
      const l = line();
      l[0] = loopLabel(sec.loop);
      const y = rows.length;
      merges[cellName(0, y)] = [COLS, 1];
      for (let x = 0; x < COLS; x++) styles[cellName(x, y)] = STYLE.label;
      rows.push({ type: 'loop', loopId: sec.loop?.id });
      lines.push(l);
    }
    for (const name of sec.names) {
      const r = rmuRecord(project, name);
      const sum = ring.get(name);
      const radial = sum?.networkType === 'radial';
      const cfg = r?.config?.trim().toUpperCase() || undefined;
      const canNop = (cfg ? rmuWays(cfg).ring : 2) >= 2;
      const fedBy = project.boards.find((b) => b.rmu?.trim() === name)?.id;
      const ends = sum?.feedLabel ?? '—';
      const ik = checks.get(name)?.faultKa;
      // Its neighbours on the feeder's route (with a changeover the route also holds other feeders' RMUs).
      const route = sum?.points.filter((n) => !n.startsWith('tx:')) ?? [];
      const here = route.indexOf(name);
      const alt = usableAlternate(project, name);
      const altSum = alt && sumOf.get(alt.alt.id);
      const st = statusFor(name);
      const used = calcLine(name), takes = rmuTeeOffs(project, name);
      const l = line();
      l[0] = name;
      l[1] = rmuInitialDraft(project, name).substation ?? '';
      l[2] = cfg ?? '';
      l[3] = r?.ratedKv ? String(r.ratedKv) : '';
      l[4] = r?.ratedA ? String(r.ratedA) : '';
      l[5] = kAsText(r);
      l[6] = labelOf(RMU_INSULATIONS, r?.insulation);
      l[7] = here < 0 ? '—' : here === 0 ? ends : route[here - 1];
      // A one-way unit has no way on; where feeders change over, the last one still says the feeder ends there.
      const stops = !!cfg && rmuWays(cfg).ring < 2 && !(radial && here === route.length - 1 && paired.has(sum!.loopId!));
      l[8] = here < 0 || stops ? '—' : here === route.length - 1 ? (radial ? 'end of feeder' : ends) : route[here + 1];
      l[ALT] = loopName(r?.altLoopId) ?? '—';
      l[NOP] = alt ? `${alt.alt.name} switch` : canNop ? r?.normallyOpen ?? '—' : '—';
      l[USED] = `${used} of ${takes}`;
      l[DEVICE] = labelOf(RMU_TOFFS, r?.tOff);
      l[FUSE] = r?.tOff === 'fuse' ? (r.fuseA ? String(r.fuseA) : '') : r?.tOff === 'vcb' ? (r.relay ? [r.relay.curve, r.relay.pickupA ? `${r.relay.pickupA} A` : ''].filter(Boolean).join(' ') || 'relay set' : 'relay not set') : '—';
      l[OWNER] = labelOf(RMU_OWNERS, r?.owner);
      l[KA_RATED] = ik || r?.ikKa ? `${ik ? fmt(ik, 1) : '—'} / ${r?.ikKa ? fmtUpTo(r.ikKa, 1) : '—'}` : '—';
      // The level at the RMU from the grid, through the loop's cables; the rating check stays on the supply busbar.
      const point = sum?.points.indexOf(name) ?? -1;
      const atRmu = point < 0 ? undefined : sum?.ring?.faultKa[point];
      const altPoint = altSum?.points.indexOf(name) ?? -1;
      const altKa = altPoint < 0 ? undefined : altSum?.ring?.faultKa[altPoint];
      const kaText = (v?: number) => (v === undefined ? '—' : fmt(v, 1));
      l[KA_AT] = r?.altLoopId ? `${kaText(atRmu)} / ${kaText(altKa)}` : kaText(atRmu);
      l[ONE_OUT] = altSum ? `${altSum.transferA === undefined ? '—' : fmt(altSum.transferA, 1)} / ${altSum.ratedA ?? '—'} on ${alt!.alt.name}`
        : sum && (radial || sum.fullLoopCurrentA > 0) ? `${radial ? 'no back-feed' : fmt(sum.fullLoopCurrentA, 1)} / ${sum.ratedA ?? '—'}` : '—';
      l[RMU_STATUS] = st.text;
      const y = rows.length;
      for (const c of calcCols) styles[cellName(c, y)] = STYLE.calc;
      if (fedBy) styles[cellName(1, y)] = STYLE.calc;
      const canAlt = !!r?.altLoopId || (radial && canNop && radials.length > 1);
      if (!canAlt) styles[cellName(ALT, y)] = STYLE.calc;
      if (!canNop || alt) styles[cellName(NOP, y)] = STYLE.calc;
      if (r?.tOff !== 'fuse') styles[cellName(FUSE, y)] = STYLE.calc;
      if (r?.ikKa && r.ikDurationS === undefined) styles[cellName(5, y)] = STYLE.muted;
      rows.push({ type: 'rmu', rmu: { name, loopId: sec.loop?.id, fedBy, canNop: canNop && !alt, canAlt, tOff: r?.tOff, severity: st.severity } });
      lines.push(l);
    }
  }
  rows.push({ type: 'blank' });
  lines.push(line());

  // The total counts every RMU, whichever loop is shown.
  const totalUsed = sum(names.map(calcLine));
  const totalTeeOffs = sum(names.map((n) => rmuTeeOffs(project, n)));
  const allChecks = names.filter((n) => ['bad', 'warn'].includes(statusFor(n).severity)).length;
  const totals = Array<string>(COLS).fill('');
  totals[0] = 'TOTAL';
  totals[1] = plural(names.length, 'RMU');
  totals[USED] = `${totalUsed} of ${totalTeeOffs}`;
  totals[RMU_STATUS] = allChecks ? `${allChecks} to check` : '✓';

  const titles = ['NAME', 'SUBSTATION', 'CONFIG', 'kV', 'BUSBAR A', 'kA · s', 'INSULATION', 'RING IN', 'RING OUT', 'ALTERNATE FEEDER', 'N/O', 'USED', 'DEVICE', 'FUSE A / RELAY', 'OWNER', 'FAULT kA / RATED', 'kA AT RMU', 'RING A ONE LEG OUT / CABLE', 'STATUS'];
  const widths = [90, 96, 80, 48, 72, 96, 84, 110, 110, 140, 120, 66, 140, 100, 100, 112, 100, 190, 210];
  const left = new Set([0, 1, 7, 8, ALT, DEVICE, OWNER, RMU_STATUS]);
  const sources: Record<number, string[]> = {
    1: ['', ...substations], 2: RMU_CONFIGS, 3: ['', ...RMU_RATED_KVS.map(String)], 4: ['', ...RMU_AMPS.map(String)], 5: ['', ...RMU_KA_S],
    6: ['', ...RMU_INSULATIONS.map((o) => o.label)], [ALT]: ['—', ...radials.map((l) => l.name)], [NOP]: ['—', 'R1', 'R2'], [DEVICE]: ['', ...RMU_TOFFS.map((o) => o.label)],
    [FUSE]: ['', ...RMU_FUSES.map(String)], [OWNER]: ['', ...RMU_OWNERS.map((o) => o.label)]
  };

  const editable = (y: number, x: number): boolean => {
    const r = rows[y];
    if (!r || r.type === 'loop') return false;
    if (r.type === 'blank') return x === 0;
    const m = r.rmu;
    if (x === 0 || x === 2 || (x >= 3 && x <= 6) || x === DEVICE || x === OWNER) return true;
    if (x === 1) return !m.fedBy;
    if (x === ALT) return m.canAlt;
    if (x === NOP) return m.canNop;
    return x === FUSE && m.tOff === 'fuse';
  };

  const form = mvFormOf(project, 'SCHEDULE OF RING MAIN UNITS');
  form.supplyLine = [`${fmtUpTo(project.gridSources?.[0]?.kv ?? loops[0]?.kv ?? 11, 1)} kV`, loops.length ? plural(loops.length, 'loop').toUpperCase() : '', plural(names.length, 'RMU')].filter(Boolean).join(' · ');

  return {
    cols: titles.map((title, x) => ({ title, width: widths[x], input: true, align: left.has(x) ? 'left' : 'center', source: sources[x] })),
    data: lines,
    merges,
    groups: [{ title: 'RING MAIN UNIT', colspan: 3 }, { title: 'RATINGS', colspan: 4 }, { title: 'RING', colspan: 4 }, { title: 'TEE-OFFS', colspan: 4 }, { title: 'CHECKS', colspan: 3 }],
    totals,
    styles,
    editable,
    freezeColumns: 1,
    shape: JSON.stringify([
      rows.map((r) => (r.type === 'rmu' ? `rmu:${r.rmu.name}:${r.rmu.fedBy ? 1 : 0}:${r.rmu.canNop ? 1 : 0}${r.rmu.canAlt ? 1 : 0}:${r.rmu.tOff ?? ''}` : r.type === 'blank' ? 'blank' : `loop:${r.loopId ?? ''}`)),
      merges, opts.loop ?? null, substations
    ]),
    rows, sections: shown, form,
    foot: { rmus: names.length, loops: loops.length, used: totalUsed, teeOffs: totalTeeOffs, toCheck: allChecks }
  };
}

/** Applies typed, picked or pasted values through the Edit RMU window's own save (`saveRmu`); each applied edit adds its
 * status line, each refused one its reason. A name typed in the blank row adds an RMU. */
export function applyMvRmuEdits(project: Project, sheet: MvRmuSheet, edits: SheetEdit[], opts: MvRmuSheetOptions = {}): { project: Project; rejected: string[]; messages: string[] } {
  const rejected: string[] = [];
  const messages: string[] = [];
  let p = project;
  const loops = project.mvLoops ?? [];
  // Names changed earlier in the same batch, so a later edit of the same row still finds its RMU.
  const renamed = new Map<string, string>();
  const nameOf = (n: string) => renamed.get(key(n)) ?? n;
  const pick = <T extends string>(list: readonly { value: T; label: string }[], v: string): { value?: T; bad?: boolean } => {
    if (v === '' || v === '—') return {};
    const o = list.find((x) => key(x.label) === key(v) || key(x.value) === key(v));
    return o ? { value: o.value } : { bad: true };
  };

  for (const e of edits) {
    if (!sheet.editable(e.y, e.x)) continue;
    const row = sheet.rows[e.y];
    const v = String(e.value ?? '').trim();
    if (row.type === 'blank') {
      if (!v) continue;
      const r = addRmuNamed(p, { name: v, substation: substationNames(p)[0], loopId: opts.loop || undefined });
      if (r.project === p) rejected.push(r.message); else { p = r.project; messages.push(r.message); }
      continue;
    }
    if (row.type !== 'rmu') continue;
    const name = nameOf(row.rmu.name);
    // Same value as shown (and not a default being pinned): nothing to apply.
    if (v === String(sheet.data[e.y][e.x]) && sheet.styles[cellName(e.x, e.y)] !== STYLE.muted) continue;
    if (e.x === ALT) {
      const lp = loops.find((l) => key(l.name) === key(v));
      if (v !== '' && v !== '—' && !lp) { rejected.push(`${name}: ${v} is not a radial feeder`); continue; }
      if (lp && lp.networkType !== 'radial') { rejected.push(`${name}: ${lp.name} is not a radial feeder`); continue; }
      const r = setRmuAlternate(p, name, lp?.id);
      if (r.message) rejected.push(r.message);
      else if (r.project !== p) { p = r.project; messages.push(`Updated ${name} (undo with ⌘Z)`); }
      continue;
    }
    const patch: Partial<Rmu> = {};
    let problem: string | undefined;
    switch (e.x) {
      case 0: patch.name = v; break;
      case 1: patch.substation = v === '—' ? undefined : v || undefined; break;
      case 2: patch.config = v.toUpperCase(); if (!RMU_CONFIGS.includes(patch.config)) problem = `${v} is not an RMU configuration`; break;
      case 3: {
        const n = v === '' || v === '—' ? undefined : Number(v);
        if (n !== undefined && !(RMU_RATED_KVS as readonly number[]).includes(n)) problem = `Rated voltage is ${RMU_RATED_KVS.join(', ')} kV`;
        patch.ratedKv = n;
        break;
      }
      case 4: {
        const n = v === '' || v === '—' ? undefined : Number(v.replace(/\s*A$/i, '').replace(',', '.'));
        if (n !== undefined && !(n > 0)) problem = 'Busbar current must be more than 0';
        patch.ratedA = n;
        break;
      }
      case 5: {
        if (v === '' || v === '—') { patch.ikKa = undefined; patch.ikDurationS = undefined; break; }
        const m = /^(\d+(?:[.,]\d+)?)\s*(?:kA)?\s*(?:[·x×*/-]\s*(\d+(?:\.\d+)?)\s*s?)?$/i.exec(v);
        const ka = m ? Number(m[1].replace(',', '.')) : NaN;
        const dur = m?.[2] === undefined ? undefined : Number(m[2]);
        if (!m || !(ka > 0)) problem = 'Enter the short-time rating as 20 kA · 1 s';
        else if (dur !== undefined && dur !== 1 && dur !== 3) problem = 'Short-time duration is 1 s or 3 s';
        else { patch.ikKa = ka; if (dur !== undefined) patch.ikDurationS = dur as 1 | 3; }
        break;
      }
      case 6: { const o = pick(RMU_INSULATIONS, v); if (o.bad) problem = `${v} is not an insulation type`; patch.insulation = o.value; break; }
      case NOP: { const w = v.toUpperCase(); if (w && w !== '—' && w !== 'R1' && w !== 'R2') problem = 'Normally open is R1, R2 or —'; patch.normallyOpen = w === 'R1' || w === 'R2' ? w : undefined; break; }
      case DEVICE: { const o = pick(RMU_TOFFS, v); if (o.bad) problem = `${v} is not a tee-off device`; patch.tOff = o.value; break; }
      case FUSE: {
        const n = v === '' ? undefined : Number(v.replace(/\s*A$/i, '').replace(',', '.'));
        if (n !== undefined && !(n > 0)) problem = 'Fuse rating must be more than 0';
        patch.fuseA = n;
        break;
      }
      case OWNER: { const o = pick(RMU_OWNERS, v); if (o.bad) problem = `${v} is not an owner`; patch.owner = o.value; break; }
      default: continue;
    }
    if (problem) { rejected.push(`${name}: ${problem}`); continue; }
    const r = saveRmu(p, name, { ...rmuInitialDraft(p, name), ...patch });
    if (r.problem) { rejected.push(r.problem); continue; }
    if (r.name !== name) renamed.set(key(row.rmu.name), r.name);
    if (r.project !== p) { messages.push(withAlternates(p, r.project, r.name !== name ? `Renamed ${name} to ${r.name} (undo with ⌘Z)` : `Updated ${r.name} (undo with ⌘Z)`)); p = r.project; }
  }
  return { project: p, rejected, messages };
}
