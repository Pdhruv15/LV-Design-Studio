import type { MvLoop, Project } from '../types';
import { rmuWays } from '../calc/hvSupply';
import { mvFirmKva, mvSourcesOf } from '../calc/mvSources';
import { transformerPrimaryKv } from '../calc/transformerVoltage';
import { renameRmu } from '../model/rmuEdit';
import { createSubstation, ratingText, substationGrid, substationStatus, type GridRmu, type GridSubstation, type GridTx } from '../model/substationGrid';
import { moveSubstationAmong, renameSubstation, rmuConfig } from '../model/substations';
import { setTransformer, txSizeOptions } from '../model/transformers';
import { fmtFixed as fmt } from '../util/format';
import { cellName, STYLE, type SheetEdit, type SheetModel } from './sheet';

/** MV side → Substations drawn as a form on the load schedule's grid: one section per MV loop (a label row, its
 * substations with one row per transformer, a loop total), then the substations on no loop. The substation's and the
 * RMU's cells are merged over their transformers' rows. */

export type MvSubRow =
  | { type: 'loop'; loopId?: string }
  | { type: 'tx'; sub: GridSubstation; rmu: GridRmu; tx?: GridTx }
  | { type: 'loopTotal'; loopId?: string }
  | { type: 'blank' };

/** The substations of one section, in ring order: the ring-order cell (1, 2, …) counts the named ones. */
export interface MvSubSection { loopId?: string; label: string; names: string[]; ordered: boolean }

export interface MvSubstationSheetOptions {
  /** Only this loop's section ('' = the substations on no loop). */
  loop?: string;
  /** One row per substation. */
  collapsed?: boolean;
}

export interface MvSubstationSheet extends SheetModel {
  rows: MvSubRow[];
  collapsed: boolean;
  sections: MvSubSection[];
  totals: string[];
  form: { title: string; project: string; area: string; completion: string; owner: string; consultant: string; plotNo: string; location: string; supplyLine: string };
  foot: { installedKva: number; demandKva: number; loadingPct?: number; mvCurrentA?: number; limitPct: number; standby?: string };
}

export const MV_CONFIGS = ['RRT', 'RRTT', 'RRTTT'];
const COLS = 18;
const kva = (v?: number) => (v === undefined ? '—' : fmt(v, 0));
const pctText = (v?: number) => (v === undefined ? '—' : `${fmt(v, 1)} %`);
const ampsText = (v?: number) => (v === undefined ? '—' : fmt(v, 1));
const key = (s: string) => s.trim().toLowerCase();
const plural = (n: number, w: string) => `${n} ${w}${n === 1 ? '' : 's'}`;
const sum = (xs: number[]) => xs.reduce((a, b) => a + b, 0);

/** "11 / 0.433": primary kV of the transformer's board over the project's LV voltage. */
const ratioText = (project: Project, boardId: string): string => {
  const b = project.boards.find((x) => x.id === boardId);
  const primary = b ? transformerPrimaryKv(project, b) : 11;
  return `${primary} / ${Number((project.voltageV / 1000).toFixed(3))}`;
};

/** The text of the loop's label row: "LOOP 1 — 11 kV · 3C × 240 mm² · 400 A". */
export function loopLabel(loop?: MvLoop): string {
  if (!loop) return 'NO LOOP';
  const parts = [loop.kv ? `${loop.kv} kV` : '', loop.cable?.trim() ?? '', loop.ratedA ? `${loop.ratedA} A` : ''].filter(Boolean);
  return `${loop.name.toUpperCase()}${parts.length ? ` — ${parts.join(' · ')}` : ''}`;
}

/** "3 × 2,000 kVA gensets, N+1, firm 4,000 kVA" for the generators in service; undefined with none. */
function standbyText(project: Project): string | undefined {
  const gens = mvSourcesOf(project).filter((g) => g.kind === 'generator' && !g.off);
  const sets = gens.reduce((n, g) => n + (g.units ?? 1), 0);
  if (!sets) return undefined;
  const firm = gens.reduce((t, g) => t + mvFirmKva(g), 0);
  const one = gens.length === 1 ? gens[0] : undefined;
  const what = one ? `${sets} × ${fmt(one.kva, 0)} kVA genset${sets === 1 ? '' : 's'}${one.nPlusOne ? ', N+1' : ''}` : `${plural(sets, 'genset')}`;
  return `${what}, firm ${fmt(firm, 0)} kVA`;
}

export type MvForm = MvSubstationSheet['form'];
/** The project header of the MV form sheets (shared by the Substations and Transformers grids). */
export function mvFormOf(project: Project, title: string): MvForm {
  const info = project.info ?? {};
  const grid = project.gridSources?.[0];
  return {
    title,
    project: project.name,
    area: info.area ?? '',
    completion: info.plannedCompletion ?? '',
    owner: info.owner ?? '',
    consultant: info.consultant ?? '',
    plotNo: info.plotNo ?? '',
    location: '',
    supplyLine: grid ? `${grid.kv} kV SUPPLY · SOURCE: ${(grid.name ?? '').toUpperCase()}` : 'MV SUPPLY'
  };
}

export function buildMvSubstationSheet(project: Project, opts: MvSubstationSheetOptions = {}): MvSubstationSheet {
  const collapsed = !!opts.collapsed;
  const data = substationGrid(project);
  const loops = project.mvLoops ?? [];
  const limitPct = data.limitPct;

  // Sections: one per loop, then the substations on no loop (only when there are any; with no loops at all, just the substations).
  const onLoop = (s: GridSubstation) => !!s.loopId && loops.some((l) => l.id === s.loopId);
  const all: { loop?: MvLoop; subs: GridSubstation[]; label: boolean }[] = loops.length
    ? loops.map((l) => ({ loop: l, subs: data.substations.filter((s) => s.loopId === l.id), label: true }))
    : [];
  const orphans = data.substations.filter((s) => !onLoop(s));
  if (!loops.length) all.push({ subs: data.substations, label: false });
  else if (orphans.length) all.push({ subs: orphans, label: true });
  const shown = opts.loop === undefined ? all : all.filter((sec) => (sec.loop?.id ?? '') === opts.loop);

  const sections: MvSubSection[] = shown.map((sec) => ({
    loopId: sec.loop?.id, label: loopLabel(sec.loop), names: sec.subs.filter((s) => s.named).map((s) => s.name), ordered: !!sec.loop
  }));
  const maxM = Math.max(1, ...sections.filter((s) => s.ordered).map((s) => s.names.length));

  const rows: MvSubRow[] = [];
  const lines: (string | number)[][] = [];
  const merges: Record<string, [number, number]> = {};
  const styles: Record<string, string> = {};
  const ringOk: boolean[] = [];
  const line = () => Array<string | number>(COLS).fill('');
  const calcCols = [4, 5, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16, 17];
  const subCols = [0, 1, 11, 12, 13, 14, 15, 16, 17];
  const push = (r: MvSubRow, l: (string | number)[], ring = false) => { rows.push(r); lines.push(l); ringOk.push(ring); };

  shown.forEach((sec, si) => {
    const section = sections[si];
    if (sec.label) {
      const l = line();
      l[0] = section.label;
      const y = rows.length;
      merges[cellName(0, y)] = [COLS, 1];
      for (let x = 0; x < COLS; x++) styles[cellName(x, y)] = STYLE.label;
      push({ type: 'loop', loopId: sec.loop?.id }, l);
    }
    for (const s of sec.subs) {
      const st = substationStatus(s, limitPct);
      const t = s.total;
      const ring = section.ordered && s.named ? String(section.names.indexOf(s.name) + 1) : '';
      const totalsCells = (l: (string | number)[]) => {
        l[11] = kva(t.installedKva || undefined);
        l[12] = kva(t.firmKva);
        l[13] = t.transformers.length ? kva(t.demandKva) : '—';
        l[14] = pctText(t.loadingPct);
        l[15] = pctText(t.n1LoadingPct);
        l[16] = ampsText(t.mvCurrentA);
        l[17] = st.text;
      };
      if (collapsed) {
        const txs = s.rmus.flatMap((m) => m.txs);
        const l = line();
        l[0] = s.name;
        l[1] = ring;
        l[2] = s.rmus.filter((m) => m.name).map((m) => [m.name, m.config].filter(Boolean).join(' · ')).join(', ');
        l[5] = txs.map((x) => x.tag ?? '—').join(', ');
        l[6] = ratingText(txs);
        l[7] = [...new Set(txs.map((x) => ratioText(project, x.boardId)))].join(', ');
        l[8] = txs.map((x) => x.feeds).join(', ');
        l[9] = txs.length ? kva(sum(txs.map((x) => x.demandKva))) : '—';
        l[10] = pctText(t.loadingPct);
        totalsCells(l);
        const y = rows.length;
        for (const x of calcCols) styles[cellName(x, y)] = STYLE.calc;
        push({ type: 'tx', sub: s, rmu: s.rmus[0] ?? { txs: [], used: 0 } }, l);
        continue;
      }
      const y0 = rows.length;
      const rmus = s.rmus.length ? s.rmus : [{ txs: [], used: 0 } as GridRmu];
      rmus.forEach((m) => {
        const n = Math.max(1, m.txs.length);
        const my = rows.length;
        if (n > 1) for (const x of [2, 3]) merges[cellName(x, my)] = [1, n];
        for (let i = 0; i < n; i++) {
          const x = m.txs[i];
          const l = line();
          const first = rows.length === y0;
          if (first) { l[0] = s.name; l[1] = ring; totalsCells(l); }
          if (i === 0) { l[2] = m.name ?? ''; l[3] = m.config ?? ''; }
          if (x) {
            l[4] = x.way;
            l[5] = x.tag ?? '—';
            l[6] = x.kva ? String(x.kva) : '';
            l[7] = ratioText(project, x.boardId);
            l[8] = x.feeds;
            l[9] = kva(x.demandKva);
            l[10] = pctText(x.loadingPct);
          }
          const y = rows.length;
          if (x) for (const c of calcCols) styles[cellName(c, y)] = STYLE.calc;
          else for (const c of subCols.filter((c) => c >= 11)) styles[cellName(c, y)] = STYLE.calc;
          push({ type: 'tx', sub: s, rmu: m, tx: x }, l, !!sec.loop && s.named);
        }
      });
      const count = rows.length - y0;
      if (count > 1) for (const x of subCols) merges[cellName(x, y0)] = [1, count];
    }
    if (sec.label) {
      const l = line();
      l[0] = `TOTAL ${section.label.split(' — ')[0]}`;
      const subs = sec.subs;
      const installed = sum(subs.map((s) => s.total.installedKva));
      const demand = sum(subs.map((s) => s.total.demandKva));
      const amps = subs.some((s) => s.total.mvCurrentA !== undefined) ? sum(subs.map((s) => s.total.mvCurrentA ?? 0)) : undefined;
      l[9] = subs.some((s) => s.total.transformers.length) ? kva(sum(subs.flatMap((s) => s.rmus.flatMap((m) => m.txs.map((x) => x.demandKva))))) : '—';
      l[11] = kva(installed || undefined);
      l[13] = subs.some((s) => s.total.transformers.length) ? kva(demand) : '—';
      l[14] = pctText(installed > 0 ? (demand / installed) * 100 : undefined);
      l[16] = ampsText(amps);
      const y = rows.length;
      merges[cellName(0, y)] = [9, 1];
      for (let x = 0; x < COLS; x++) styles[cellName(x, y)] = STYLE.calc;
      push({ type: 'loopTotal', loopId: sec.loop?.id }, l);
    }
  });
  if (!collapsed) push({ type: 'blank' }, line());

  const ratings = txSizeOptions(project).map(String);
  const titles = ['NAME', 'RING ORDER', 'RMU', 'CONFIG', 'WAY', 'TAG', 'RATING kVA', 'RATIO kV', 'FEEDS (LV MAIN BOARD)', 'MD kVA', 'LOADING', 'INSTALLED kVA', 'FIRM N−1 kVA', 'DEMAND kVA', 'LOADING', 'N−1 LOADING', 'MV CURRENT A', 'STATUS'];
  const widths = [130, 74, 80, 64, 44, 64, 78, 80, 150, 74, 70, 84, 84, 78, 70, 78, 80, 90];
  const left = new Set([0, 2, 8, 17]);
  const ringList = Array.from({ length: maxM }, (_, i) => String(i + 1));

  const editable = (y: number, x: number): boolean => {
    const r = rows[y];
    if (!r) return false;
    if (r.type === 'blank') return x === 0;
    if (r.type !== 'tx') return false;
    if (collapsed) return x === 0 && r.sub.named;
    if (x === 0) return r.sub.named;
    if (x === 1) return ringOk[y];
    if (x === 2 || x === 3) return !!r.rmu.name;
    return x === 6 && !!r.tx;
  };

  const tot = data.total;
  const named = data.substations.filter((s) => s.named).length;
  const warnings = data.substations.filter((s) => substationStatus(s, limitPct).text !== '✓').length;
  const totals = Array<string>(COLS).fill('');
  totals[0] = `TOTAL · ${named} SUBSTATIONS`;
  totals[9] = kva(sum(data.substations.flatMap((s) => s.rmus.flatMap((m) => m.txs.map((x) => x.demandKva)))));
  totals[11] = kva(tot.installedKva || undefined);
  totals[13] = kva(tot.demandKva);
  totals[14] = pctText(tot.loadingPct);
  totals[16] = ampsText(tot.mvCurrentA);
  totals[17] = warnings ? `${warnings} to check` : '✓';

  return {
    cols: titles.map((title, x) => ({
      title, width: widths[x], input: true, align: left.has(x) ? 'left' : 'center',
      source: x === 1 ? ringList : x === 3 ? MV_CONFIGS : x === 6 ? ratings : undefined
    })),
    data: lines,
    merges,
    groups: [{ title: 'SUBSTATION', colspan: 2 }, { title: 'RING MAIN UNIT', colspan: 2 }, { title: 'TRANSFORMER', colspan: 4 }, { title: 'LOAD', colspan: 3 }, { title: 'SUBSTATION TOTAL', colspan: 6 }, { title: '', colspan: 1 }],
    totals,
    styles,
    editable,
    freezeColumns: 1,
    shape: JSON.stringify([
      rows.map((r) => (r.type === 'tx' ? `tx:${r.sub.name}:${r.rmu.name ?? ''}:${r.tx?.boardId ?? ''}` : r.type === 'blank' ? 'blank' : `${r.type}:${r.loopId ?? ''}`)),
      merges, collapsed, opts.loop ?? null, ringList, ratings
    ]),
    rows, collapsed, sections,
    form: mvFormOf(project, 'SCHEDULE OF MV SUBSTATIONS, TRANSFORMERS & RMUs'),
    foot: { installedKva: tot.installedKva, demandKva: tot.demandKva, loadingPct: tot.loadingPct, mvCurrentA: tot.mvCurrentA, limitPct, standby: standbyText(project) }
  };
}

/** Applies typed, picked or pasted values with the grid's own edit functions; each applied edit adds its status line,
 * each refused one its reason. */
export function applyMvSubstationEdits(project: Project, sheet: MvSubstationSheet, edits: SheetEdit[]): { project: Project; rejected: string[]; messages: string[] } {
  const rejected: string[] = [];
  const messages: string[] = [];
  let p = project;
  // Names changed earlier in the same batch, so a later edit of the same row still finds its substation / RMU.
  const subName = new Map<string, string>();
  const rmuName = new Map<string, string>();
  const nameOf = (m: Map<string, string>, n: string) => m.get(key(n)) ?? n;

  for (const e of edits) {
    if (!sheet.editable(e.y, e.x)) continue;
    const row = sheet.rows[e.y];
    const v = String(e.value ?? '').trim();
    if (row.type === 'blank') {
      if (!v) continue;
      const r = createSubstation(p, v);
      if (r.problem) rejected.push(r.problem); else { p = r.project; messages.push(`${r.name} added (undo with ⌘Z)`); }
      continue;
    }
    if (row.type !== 'tx') continue;
    const s = row.sub;
    const sub = nameOf(subName, s.name);
    if (e.x === 0) {
      if (!v || v === sub) continue;
      const r = renameSubstation(p, sub, v);
      if (r.problem) rejected.push(r.problem);
      else { p = r.project; subName.set(key(s.name), v); messages.push(`Renamed ${sub} to ${v} (undo with ⌘Z)`); }
    } else if (e.x === 1) {
      const k = Number(/^\s*(\d+)/.exec(v)?.[1]);
      const sec = sheet.sections.find((c) => c.names.includes(s.name));
      if (!sec || !Number.isInteger(k)) continue;
      const m = sec.names.length;
      if (k < 1 || k > m) { rejected.push(`${sub}: ring order is 1 to ${m} in ${sec.label.split(' — ')[0]}`); continue; }
      if (k === sec.names.indexOf(s.name) + 1) continue;
      const next = moveSubstationAmong(p, sub, sec.names.map((n) => nameOf(subName, n)), k);
      const word = (project.mvLoops ?? []).find((l) => l.id === sec.loopId)?.networkType === 'radial' ? 'feeder' : 'ring';
      if (next === p) rejected.push(`${sub} is on another ${word} than ${sec.names[k - 1]}: it cannot move there`);
      else { p = next; messages.push(`${sub} is now ${k} of ${m} in ${sec.label.split(' — ')[0]} (undo with ⌘Z)`); }
    } else if (e.x === 2 && row.rmu.name) {
      const from = nameOf(rmuName, row.rmu.name);
      if (!v || v === from) continue;
      const r = renameRmu(p, from, v);
      if (r.problem) rejected.push(r.problem);
      else { p = r.project; rmuName.set(key(row.rmu.name), v); messages.push(`Renamed ${from} to ${v} (undo with ⌘Z)`); }
    } else if (e.x === 3 && row.rmu.name) {
      const name = nameOf(rmuName, row.rmu.name);
      const config = v.toUpperCase();
      if (!config || config === row.rmu.config) continue;
      if (!MV_CONFIGS.includes(config)) { rejected.push(`${v} is not an RMU configuration`); continue; }
      const takes = rmuWays(config).tOff;
      if (takes < row.rmu.used) { rejected.push(`${name} has ${plural(row.rmu.used, 'transformer')}: ${config} takes ${takes}`); continue; }
      p = rmuConfig(p, name, config).project;
      messages.push(`${name} is now ${config} (undo with ⌘Z)`);
    } else if (e.x === 6 && row.tx) {
      const n = Number(v.replace(/,/g, ''));
      if (!Number.isFinite(n) || n <= 0 || v === '') { rejected.push('Enter a rating in kVA'); continue; }
      if (n === row.tx.kva) continue;
      p = setTransformer(p, row.tx.boardId, n);
      messages.push(`${row.tx.tag ?? row.tx.boardId} is now ${fmt(n, 0)} kVA (undo with ⌘Z)`);
    }
  }
  return { project: p, rejected, messages };
}
