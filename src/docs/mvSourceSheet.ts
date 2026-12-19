import type { GridSource, MvSource, MvSourceKind, Project } from '../types';
import { INVERTER_FAULT_MULTIPLE, MV_INVERTER_FAULT_MULTIPLE } from '../calc/electrical';
import { mvSourceChecks, type MvCheck } from '../calc/mvChecks';
import { mvFirmKva, mvIslandFormed, mvIslandHolders, mvRatedKva, mvSourcesOf } from '../calc/mvSources';
import { MV_SOURCE_KINDS, addMvSource, setMvSourceKind, updateGridSource, updateMvSource } from '../model/hvSupply';
import { fmtFixed as fmt, fmtUpTo } from '../util/format';
import { mvFormOf, type MvForm } from './mvSubstationSheet';
import { cellName, STYLE, type SheetEdit, type SheetModel } from './sheet';

/** MV side → Grid & generators, first grid: the MV sources as a form on the load schedule's grid. Three sections (the grid
 * supply, the generators on the sync panel with their sub-total, renewables and storage) and a blank row that adds a PV
 * source when a name is typed. Fields the cells do not reach (step-up transformer, grid-forming, kWh, minimum load, the
 * grid sources' relays) stay in the Edit generator window and the cards under the grids. */

export interface MvSourceLine {
  /** GridSource.id or MvSource.id. */
  id: string;
  kind: MvSourceKind | 'grid';
  hasStepUp: boolean;
  severity: 'ok' | 'warn' | 'bad' | 'none';
}
export type MvSourceRow =
  | { type: 'label'; section: 'grid' | 'gen' | 'ren' }
  | { type: 'grid'; line: MvSourceLine }
  | { type: 'src'; line: MvSourceLine }
  | { type: 'subtotal' }
  | { type: 'blank' };

export interface MvSourceSheet extends SheetModel {
  rows: MvSourceRow[];
  form: MvForm;
  foot: { supply: string; ratedKva: number; firmKva: number; sets: number; loops: number; island: string };
}

const COLS = 13;
const YES_NO = ['Yes', 'No'];
const key = (s: string) => s.trim().toLowerCase();
const kindLabel = (k: MvSourceKind) => MV_SOURCE_KINDS.find((o) => o.value === k)?.label ?? k;
/** A typed number: decimal point or comma, thousands commas, a trailing unit. */
const numOf = (v: string, unit?: RegExp): number => {
  const t = (unit ? v.replace(unit, '') : v).trim();
  return /^\d{1,3}(,\d{3})+(\.\d+)?$/.test(t) ? Number(t.replace(/,/g, '')) : Number(t.replace(',', '.'));
};
const blank = (v: string) => v === '' || v === '—';

/** What the grid source's step-up side reads: "20,000 kVA · 10 %", or "—" when the fault level is entered at the MV bus. */
const intakeText = (g: GridSource) => (g.intakeTx ? `${(g.intakeTx.units ?? 1) > 1 ? `${g.intakeTx.units} × ` : ''}${fmt(g.intakeTx.kva, 0)} kVA · ${fmtUpTo(g.intakeTx.zPct, 2)} %` : '—');
const stepUpText = (s: MvSource) => (s.stepUp ? `${fmt(s.stepUp.kva, 0)} kVA · ${fmtUpTo(s.stepUp.zPct, 2)} %` : '—');

/** The default fault multiple (× In) of an inverter source of this kind. */
const defaultMultiple = (k: MvSourceKind) => (k === 'pv' || k === 'wind' || k === 'battery' ? MV_INVERTER_FAULT_MULTIPLE[k] : INVERTER_FAULT_MULTIPLE);

/** The cell text of X″d / fault level and whether it is a default (shown muted, not stored). */
function reactanceOf(s: MvSource): { text: string; isDefault: boolean } {
  if (s.kind === 'generator') return { text: `${fmtUpTo(s.xdPct ?? 15, 2)} %`, isDefault: s.xdPct === undefined };
  if (s.kind === 'other' || s.kind === 'wind') {
    if (s.faultMultiple) return { text: `${fmtUpTo(s.faultMultiple, 2)} × In`, isDefault: false };
    if (s.xdPct) return { text: `${fmtUpTo(s.xdPct, 2)} %`, isDefault: false };
  }
  return s.faultMultiple ? { text: `${fmtUpTo(s.faultMultiple, 2)} × In`, isDefault: false } : { text: `${fmtUpTo(defaultMultiple(s.kind), 2)} × In`, isDefault: true };
}

/** A status in a few words: the first bad, then the first warn of the checks, else a tick. */
function statusOf(checks: MvCheck[]): { text: string; severity: MvSourceLine['severity'] } {
  const short = (c: MvCheck): string => {
    if (c.label.startsWith('Step-up')) return 'step-up overloaded';
    const own: Record<string, string> = { 'N−1 capacity': 'N−1 capacity short', 'Reverse power': c.status === 'bad' ? 'export over the limit' : 'exports to the grid', Island: 'island not formed', 'Genset minimum load': 'below genset minimum load', 'MV switchgear': 'switchgear rating' };
    return own[c.label] ?? c.label.toLowerCase();
  };
  const bad = checks.find((c) => c.status === 'bad'), warn = checks.find((c) => c.status === 'warn');
  if (bad) return { text: short(bad), severity: 'bad' };
  if (warn) return { text: short(warn), severity: 'warn' };
  return checks.length ? { text: '✓', severity: 'ok' } : { text: '—', severity: 'none' };
}

export function buildMvSourceSheet(project: Project): MvSourceSheet {
  const grids = project.gridSources ?? [];
  const sources = mvSourcesOf(project);
  const gens = sources.filter((s) => s.kind === 'generator');
  const ren = sources.filter((s) => s.kind !== 'generator');
  const checks = new Map(mvSourceChecks(project).map((c) => [c.gridId, c.checks]));
  const rows: MvSourceRow[] = [];
  const lines: (string | number)[][] = [];
  const merges: Record<string, [number, number]> = {};
  const styles: Record<string, string> = {};
  const line = () => Array<string | number>(COLS).fill('');
  const style = (x: number, y: number, st: string) => { styles[cellName(x, y)] = st; };

  const label = (section: 'grid' | 'gen' | 'ren', text: string) => {
    const l = line();
    l[0] = text;
    const y = rows.length;
    merges[cellName(0, y)] = [COLS, 1];
    for (let x = 0; x < COLS; x++) style(x, y, STYLE.label);
    rows.push({ type: 'label', section });
    lines.push(l);
  };

  label('grid', 'GRID SUPPLY');
  for (const g of grids) {
    // The grid row's status: the checks of this grid's bus, without the per-source lines (those sit on the source rows).
    const own = (checks.get(g.id) ?? []).filter((c) => !/^(Step-up|Battery hours) /.test(c.label));
    const st = checks.has(g.id) ? statusOf(own) : { text: '—', severity: 'none' as const };
    const l = line();
    l[0] = g.name;
    l[1] = 'Grid';
    for (const x of [2, 3, 4, 5, 6, 7]) l[x] = '—';
    l[8] = String(g.kv);
    l[9] = g.faultMva ? `${fmtUpTo(g.faultMva, 2)} MVA` : g.faultKa ? `${fmtUpTo(g.faultKa, 2)} kA` : '—';
    l[10] = intakeText(g);
    l[11] = g.off ? 'No' : 'Yes';
    l[12] = st.text;
    const y = rows.length;
    for (const x of [1, 2, 3, 4, 5, 6, 7, 10]) style(x, y, STYLE.calc);
    rows.push({ type: 'grid', line: { id: g.id, kind: 'grid', hasStepUp: !!g.intakeTx, severity: st.severity } });
    lines.push(l);
  }

  const sourceRow = (s: MvSource) => {
    const st = s.off ? { text: '—', severity: 'none' as const } : statusOf([
      ...(checks.get(s.gridSourceId ?? grids[0]?.id ?? '') ?? []).filter((c) => c.label === `Step-up ${s.name || s.id}` || (s.kind === 'generator' && c.label === 'Genset minimum load'))
    ]);
    const x = reactanceOf(s);
    const l = line();
    l[0] = s.name;
    l[1] = kindLabel(s.kind);
    l[2] = s.section === 'B' ? 'B' : 'A';
    l[3] = String(s.units ?? 1);
    l[4] = fmtUpTo(s.kva, 2);
    l[5] = s.kind === 'generator' ? (s.nPlusOne ? 'Yes' : 'No') : '—';
    l[6] = fmt(mvRatedKva(s), 0);
    l[7] = fmt(mvFirmKva(s), 0);
    l[8] = s.stepUp ? String(s.stepUp.lvKv) : '—';
    l[9] = x.text;
    l[10] = stepUpText(s);
    l[11] = s.off ? 'No' : 'Yes';
    l[12] = st.text;
    const y = rows.length;
    for (const c of [6, 7, 10]) style(c, y, STYLE.calc);
    if (s.kind !== 'generator') style(5, y, STYLE.calc);
    if (!s.stepUp) style(8, y, STYLE.calc);
    if (x.isDefault) style(9, y, STYLE.muted);
    rows.push({ type: 'src', line: { id: s.id, kind: s.kind, hasStepUp: !!s.stepUp, severity: st.severity } });
    lines.push(l);
  };

  label('gen', 'GENERATORS — SYNC PANEL');
  gens.forEach(sourceRow);
  const running = gens.filter((g) => !g.off);
  const sets = running.reduce((n, g) => n + (g.units ?? 1), 0);
  const ratedKva = running.reduce((t, g) => t + mvRatedKva(g), 0);
  const firmKva = running.reduce((t, g) => t + mvFirmKva(g), 0);
  if (gens.length) {
    const l = line();
    l[0] = `SYNC PANEL · ${sets} SET${sets === 1 ? '' : 'S'}`;
    l[6] = fmt(ratedKva, 0);
    l[7] = fmt(firmKva, 0);
    const y = rows.length;
    merges[cellName(0, y)] = [6, 1];
    for (let x = 0; x < COLS; x++) style(x, y, `${STYLE.calc};font-weight:700`);
    rows.push({ type: 'subtotal' });
    lines.push(l);
  }
  label('ren', 'RENEWABLES AND STORAGE');
  ren.forEach(sourceRow);
  rows.push({ type: 'blank' });
  lines.push(line());

  const titles = ['NAME', 'KIND', 'SECTION', 'UNITS', 'kVA EACH', 'N+1', 'RATED kVA', 'FIRM kVA', 'kV', 'X″d / FAULT LEVEL', 'STEP-UP TX', 'IN SERVICE', 'STATUS'];
  const widths = [130, 84, 66, 60, 80, 56, 84, 84, 60, 120, 120, 80, 200];
  const left = new Set([0, 1, 9, 10, 12]);
  const sourcesOf: Record<number, string[]> = { 1: MV_SOURCE_KINDS.map((o) => o.label), 2: ['A', 'B'], 5: YES_NO, 11: YES_NO };

  const editable = (y: number, x: number): boolean => {
    const r = rows[y];
    if (!r || r.type === 'label' || r.type === 'subtotal') return false;
    if (r.type === 'blank') return x === 0;
    if (r.type === 'grid') return x === 0 || x === 8 || x === 9 || x === 11;
    if (x === 0 || x === 1 || x === 2 || x === 3 || x === 4 || x === 9 || x === 11) return true;
    if (x === 5) return r.line.kind === 'generator';
    return x === 8 && r.line.hasStepUp;
  };

  const first = grids[0];
  const declared = first?.faultMva ? `${fmtUpTo(first.faultMva, 2)} MVA` : first?.faultKa ? `${fmtUpTo(first.faultKa, 2)} kA` : '';
  const supply = first ? `${fmtUpTo(first.kv, 1)} kV${declared ? `, ${declared}` : ''}` : '—';
  const offGrids = grids.filter((x) => x.off);
  const island = offGrids.map((og) => {
    const msg = mvIslandFormed(project, og.id)
      ? `Island held by: ${mvIslandHolders(project, og.id).map((s) => s.name || s.id).join(', ')}`
      : 'Island not formed: no genset, battery or grid-forming PV/wind in service.';
    return offGrids.length > 1 ? `${og.name}: ${msg}` : msg;
  }).join(' · ');

  return {
    cols: titles.map((title, x) => ({ title, width: widths[x], input: true, align: left.has(x) ? 'left' : 'center', source: sourcesOf[x] })),
    data: lines,
    merges,
    groups: [{ title: 'SOURCE', colspan: 3 }, { title: 'UNITS', colspan: 5 }, { title: 'CONNECTION', colspan: 4 }, { title: '', colspan: 1 }],
    styles,
    editable,
    freezeColumns: 1,
    shape: JSON.stringify([
      rows.map((r) => (r.type === 'src' ? `src:${r.line.id}:${r.line.kind}:${r.line.hasStepUp ? 1 : 0}` : r.type === 'grid' ? `grid:${r.line.id}` : r.type === 'label' ? `label:${r.section}` : r.type)),
      merges
    ]),
    rows,
    form: mvFormOf(project, 'MV SOURCES AND LOOPS'),
    foot: { supply, ratedKva, firmKva, sets, loops: (project.mvLoops ?? []).length, island }
  };
}

/** Applies typed, picked or pasted values through the model's own update functions; each applied edit adds its status line,
 * each refused one its reason. A name typed in the blank row adds a PV source (its kind can then be changed in its row). */
export function applyMvSourceEdits(project: Project, sheet: MvSourceSheet, edits: SheetEdit[]): { project: Project; rejected: string[]; messages: string[] } {
  const rejected: string[] = [];
  const messages: string[] = [];
  let p = project;
  for (const e of edits) {
    if (!sheet.editable(e.y, e.x)) continue;
    const row = sheet.rows[e.y];
    const v = String(e.value ?? '').trim();
    if (row.type === 'blank') {
      if (!v) continue;
      const before = new Set((p.mvSources ?? []).map((s) => s.id));
      const added = addMvSource(p, 'pv');
      const id = (added.mvSources ?? []).find((s) => !before.has(s.id))!.id;
      p = updateMvSource(added, id, { name: v });
      messages.push(`Added PV ${v} (change its kind in the row; undo with ⌘Z)`);
      continue;
    }
    if (row.type !== 'grid' && row.type !== 'src') continue;
    const id = row.line.id;
    // Same value as shown (and not a default being pinned): nothing to apply.
    if (v === String(sheet.data[e.y][e.x]) && sheet.styles[cellName(e.x, e.y)] !== STYLE.muted) continue;
    if (row.type === 'grid') {
      const g = (p.gridSources ?? []).find((x) => x.id === id);
      if (!g) continue;
      let patch: Partial<GridSource> | undefined;
      switch (e.x) {
        case 0: patch = { name: v || g.id }; break;
        case 8: { const n = numOf(v, /\s*kV$/i); if (v && n > 0) patch = { kv: n }; else rejected.push(`${g.name}: voltage must be more than 0`); break; }
        case 9: {
          if (blank(v)) { patch = { faultMva: undefined, faultKa: undefined }; break; }
          const m = /^([\d.,]+)\s*(MVA|kA)?$/i.exec(v);
          const n = m ? numOf(m[1]) : NaN;
          if (!m || !(n > 0)) rejected.push(`${g.name}: enter the fault level as 250 MVA or 12.4 kA`);
          else patch = /^kA$/i.test(m[2] ?? '') ? { faultKa: n, faultMva: undefined } : { faultMva: n };
          break;
        }
        case 11: { const on = /^(yes|y|true|1)$/i.test(v), off = /^(no|n|false|0)$/i.test(v); if (on || off) patch = { off: off || undefined }; else rejected.push(`${g.name}: in service is Yes or No`); break; }
        default: continue;
      }
      if (patch) { p = updateGridSource(p, id, patch); messages.push(`Updated ${patch.name ?? g.name} (undo with ⌘Z)`); }
      continue;
    }
    const s = (p.mvSources ?? []).find((x) => x.id === id);
    if (!s) continue;
    let next = undefined as Project | undefined;
    const patch = (q: Partial<MvSource>) => { next = updateMvSource(p, id, q); };
    switch (e.x) {
      case 0: patch({ name: v || s.id }); break;
      case 1: {
        const o = MV_SOURCE_KINDS.find((k) => key(k.label) === key(v) || key(k.value) === key(v));
        if (!o) rejected.push(`${s.name}: ${v} is not a source kind`); else next = setMvSourceKind(p, id, o.value);
        break;
      }
      case 2: { const b = v.toUpperCase(); if (b === 'A' || b === 'B') patch({ section: b === 'B' ? 'B' : undefined }); else rejected.push(`${s.name}: section is A or B`); break; }
      case 3: { const n = blank(v) ? undefined : numOf(v); if (n === undefined || (Number.isFinite(n) && n >= 1)) patch({ units: n === undefined ? undefined : Math.max(1, Math.round(n)) }); else rejected.push(`${s.name}: sets must be 1 or more`); break; }
      case 4: { const n = numOf(v, /\s*kVA$/i); if (v && n > 0) patch({ kva: n }); else rejected.push(`${s.name}: rating must be more than 0`); break; }
      case 5: { const on = /^(yes|y|true|1)$/i.test(v), off = /^(no|n|false|0)$/i.test(v); if (on || off) patch({ nPlusOne: on || undefined }); else rejected.push(`${s.name}: N+1 is Yes or No`); break; }
      case 8: { const n = numOf(v, /\s*kV$/i); if (v && n > 0 && s.stepUp) patch({ stepUp: { ...s.stepUp, lvKv: n } }); else rejected.push(`${s.name}: voltage must be more than 0`); break; }
      case 9: {
        if (blank(v)) { patch({ xdPct: undefined, faultMultiple: undefined }); break; }
        const pct = v.includes('%');
        const n = numOf(v, /\s*(%|[×x*]\s*In)$/i);
        if (!(n > 0)) { rejected.push(`${s.name}: enter a number: X″d as 15 % or a fault multiple as 1.2 × In`); break; }
        if (s.kind === 'generator') patch({ xdPct: n });
        else if (s.kind === 'pv' || s.kind === 'battery') { if (pct) rejected.push(`${s.name}: an inverter source takes a fault multiple (× In)`); else patch({ faultMultiple: n }); }
        else patch(pct ? { xdPct: n, faultMultiple: undefined } : { faultMultiple: n, xdPct: undefined });
        break;
      }
      case 11: { const on = /^(yes|y|true|1)$/i.test(v), off = /^(no|n|false|0)$/i.test(v); if (on || off) patch({ off: off || undefined }); else rejected.push(`${s.name}: in service is Yes or No`); break; }
      default: continue;
    }
    if (next && next !== p) { p = next; messages.push(`Updated ${e.x === 0 && v ? v : s.name} (undo with ⌘Z)`); }
  }
  return { project: p, rejected, messages };
}
