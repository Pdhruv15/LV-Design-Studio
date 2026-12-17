import type { Project } from '../types';
import { settingsOf } from '../types';
import type { Status } from './electrical';
import { sizeTransformers, txGenPlanOf, type TxRow } from './txGen';
import { transformerPrimaryKv } from './transformerVoltage';
import { txUnits } from '../model/earthingPlan';
import { substationRows } from '../model/substations';
import { mainBoards, txTag } from '../model/transformers';

/** MV side → Substation schedule: one row per substation (ring order, as the SLD draws them) with its RMUs and
 * transformers, the installed and firm (N−1) kVA, the demand of the main boards below and the MV current, then a total
 * row, like the load schedule's total summary but at substation level. Main boards with a transformer and no
 * substation are listed last under "No substation". */

export interface SubstationScheduleTx {
  boardId: string;
  tag?: string;
  /** Rating of one unit, kVA. */
  kva?: number;
  units: number;
  demandKva: number;
  loadingPct?: number;
}
export interface SubstationScheduleRow {
  name: string;
  /** False for the "No substation" row. */
  named: boolean;
  rmus: string[];
  transformers: SubstationScheduleTx[];
  /** Σ unit kVA × units. */
  installedKva: number;
  /** Installed less the largest unit, when there are two units or more (N−1); else undefined. */
  firmKva?: number;
  demandKw: number;
  demandKvar: number;
  demandKva: number;
  /** Demand ÷ installed, %. */
  loadingPct?: number;
  /** Demand ÷ firm, %: the substation with one unit out. */
  n1LoadingPct?: number;
  /** Demand current on the MV side, A (at the transformers' primary voltage). */
  mvCurrentA?: number;
  status: Status;
}
export interface SubstationSchedule {
  rows: SubstationScheduleRow[];
  total: Omit<SubstationScheduleRow, 'name' | 'named' | 'rmus' | 'transformers' | 'status'> & { transformers: number; rmus: number };
  /** Transformer loading limit, % (Project settings). */
  limitPct: number;
}

const pct = (a: number, b: number) => (b > 0 ? (a / b) * 100 : undefined);

export function substationSchedule(project: Project): SubstationSchedule {
  const limitPct = settingsOf(project).transformerMaxLoadingPct;
  let sized: TxRow[] = [];
  try { sized = sizeTransformers(project, { ...txGenPlanOf(project), txBoards: [] }); } catch { sized = []; }
  const byBoard = new Map(sized.map((r) => [r.board.id, r]));
  const units = txUnits(project);
  const boards = new Map(project.boards.map((b) => [b.id, b]));

  const build = (name: string, named: boolean, rmus: string[], ids: string[]): SubstationScheduleRow => {
    const transformers: SubstationScheduleTx[] = [];
    const unitKvas: number[] = [];
    let p = 0, q = 0, ampsKva = 0, kv = 0;
    for (const id of [...new Set(ids)]) {
      const b = boards.get(id);
      if (!b) continue;
      const r = byBoard.get(id);
      const n = units.get(id) ?? 1;
      const kva = b.sourceKva;
      if (kva) for (let i = 0; i < n; i++) unitKvas.push(kva);
      const d = r?.demandKva ?? 0;
      p += r?.demandKw ?? 0; q += r?.demandKvar ?? 0;
      transformers.push({ boardId: id, tag: txTag(project, id), kva, units: n, demandKva: d, loadingPct: kva ? pct(d, kva * n) : undefined });
      const v = transformerPrimaryKv(project, b);
      if (v > 0) { ampsKva += d; kv = Math.max(kv, v); }
    }
    const installedKva = unitKvas.reduce((s, x) => s + x, 0);
    const firmKva = unitKvas.length >= 2 ? installedKva - Math.max(...unitKvas) : undefined;
    const demandKva = Math.hypot(p, q);
    const loadingPct = pct(demandKva, installedKva);
    const n1LoadingPct = firmKva !== undefined ? pct(demandKva, firmKva) : undefined;
    const status: Status = loadingPct === undefined ? 'warn' : loadingPct > limitPct ? 'bad' : n1LoadingPct !== undefined && n1LoadingPct > 100 ? 'warn' : 'ok';
    return { name, named, rmus, transformers, installedKva, firmKva, demandKw: p, demandKvar: q, demandKva, loadingPct, n1LoadingPct, mvCurrentA: kv > 0 ? ampsKva / (Math.sqrt(3) * kv) : undefined, status };
  };

  const rows = substationRows(project).map((s) => build(s.name, true, s.rmus.map((m) => (m.config ? `${m.name} · ${m.config}` : m.name)), s.transformers));
  const placed = new Set(rows.flatMap((r) => r.transformers.map((t) => t.boardId)));
  const loose = mainBoards(project).filter((b) => b.sourceKva && !placed.has(b.id)).map((b) => b.id);
  if (loose.length) rows.push(build('No substation', false, [], loose));

  const sum = (f: (r: SubstationScheduleRow) => number) => rows.reduce((s, r) => s + f(r), 0);
  const installedKva = sum((r) => r.installedKva);
  const demandKw = sum((r) => r.demandKw), demandKvar = sum((r) => r.demandKvar);
  const demandKva = Math.hypot(demandKw, demandKvar);
  return {
    rows,
    limitPct,
    total: {
      transformers: sum((r) => r.transformers.reduce((s, t) => s + t.units, 0)),
      rmus: sum((r) => r.rmus.length),
      installedKva,
      demandKw, demandKvar, demandKva,
      loadingPct: pct(demandKva, installedKva),
      mvCurrentA: rows.some((r) => r.mvCurrentA !== undefined) ? sum((r) => r.mvCurrentA ?? 0) : undefined,
    },
  };
}
