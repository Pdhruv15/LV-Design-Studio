import type { Project } from '../types';
import { settingsOf } from '../types';
import { boardVoltageV } from '../calc/boardVoltage';
import { DEFAULT_INTAKE_TX_XR, DEFAULT_TRANSFORMER_XR } from '../calc/electrical';
import { mvRatedKva, mvSourcesOf } from '../calc/mvSources';
import { sizeTransformers, txGenPlanOf, typicalImpedancePct } from '../calc/txGen';
import { transformerPrimaryKv } from '../calc/transformerVoltage';
import { setTransformer } from './transformers';
import { updateGridSource } from './hvSupply';
import { GEN_RULES, TX_RULES, applyGenDraft, applyTxDraft, genDraftOf, txDraftOf, within, type EditResult, type MvRule, type TxDraft } from './mvEdit';
import { substationGrid } from './substationGrid';

/** The rows of MV side → Transformers: every transformer of the project in one list. The RMU transformers (one per main
 * board, in the Substations grid's order) come first, then the step-up transformers of the MV generation and storage
 * sources ("GT-1" …), then the intake transformers of the grid sources ("IT-1" …). */

export type TxGridKind = 'step-down' | 'step-up' | 'intake';
/** What a row is flagged for; a row can carry more than one. */
export type TxGridFlag = 'over' | 'oversized' | 'n1';
export const FLAG_TEXT: Record<TxGridFlag, string> = { over: 'over limit', oversized: 'oversized', n1: 'N−1 over' };

export interface TxGridRow {
  key: string;
  kind: TxGridKind;
  /** Board id (step-down), MV source id (step-up) or grid source id (intake). */
  id: string;
  tag: string;
  substation?: string;
  rmu?: string;
  /** T1..T3 on its RMU (step-down). */
  way?: string;
  /** Where a step-up (MV SWB · bus A) or an intake (the grid source) sits; the RMU · way column of a step-down. */
  where: string;
  feeds: string;
  /** Rating of one unit, kVA. */
  kva?: number;
  units: number;
  ratio: string;
  direction: string;
  vector: string;
  vectorDefault: boolean;
  zPct?: number;
  zDefault: boolean;
  xr?: number;
  xrDefault: boolean;
  tapPct?: number;
  demandKva?: number;
  loadingPct?: number;
  recommendedKva?: number;
  /** Units the size needed is split into (1 = one transformer). */
  split: number;
  flags: TxGridFlag[];
}
export interface TxGridTotals {
  counts: Record<TxGridKind, number>;
  installedKva: number;
  demandKva: number;
  loadingPct?: number;
  flagged: Record<TxGridFlag, number>;
}
export interface TxGridData { rows: TxGridRow[]; totals: TxGridTotals; limitPct: number }

const num = (v: number) => +v.toFixed(3);
const kvText = (v: number) => `${num(v)}`;

/** A row's flags: over the loading limit, oversized (the size needed is a smaller size and the loading is under 50 %), and N−1 over. */
export function flagsOf(r: Pick<TxGridRow, 'kva' | 'loadingPct' | 'recommendedKva'> & { split?: number }, limitPct: number, n1Over = false): TxGridFlag[] {
  const out: TxGridFlag[] = [];
  if (r.loadingPct !== undefined && r.loadingPct > limitPct) out.push('over');
  if (r.kva && r.recommendedKva && (r.split ?? 1) === 1 && r.recommendedKva < r.kva && r.loadingPct !== undefined && r.loadingPct < 50) out.push('oversized');
  if (n1Over) out.push('n1');
  return out;
}

export function transformerGrid(project: Project): TxGridData {
  const limitPct = settingsOf(project).transformerMaxLoadingPct;
  let sized: ReturnType<typeof sizeTransformers> = [];
  try { sized = sizeTransformers(project, { ...txGenPlanOf(project), txBoards: [] }); } catch { sized = []; }
  const byBoard = new Map(sized.map((r) => [r.board.id, r]));
  const boards = new Map(project.boards.map((b) => [b.id, b]));
  const rows: TxGridRow[] = [];

  for (const s of substationGrid(project).substations) {
    const n1Over = s.total.n1LoadingPct !== undefined && s.total.n1LoadingPct > 100;
    for (const m of s.rmus) for (const t of m.txs) {
      const b = boards.get(t.boardId);
      if (!b) continue;
      const need = byBoard.get(t.boardId);
      const row: TxGridRow = {
        key: `tx:${t.boardId}`, kind: 'step-down', id: t.boardId, tag: t.tag ?? t.boardId,
        substation: s.named ? s.name : undefined, rmu: m.name, way: t.way, where: m.name ? `${m.name} · ${t.way}` : '—', feeds: t.feeds,
        kva: t.kva, units: t.units,
        ratio: `${kvText(transformerPrimaryKv(project, b))} / ${(boardVoltageV(project, t.boardId) / 1000).toFixed(3)} kV`,
        direction: 'Step-down',
        vector: b.vectorGroup ?? 'Dyn11', vectorDefault: !b.vectorGroup,
        zPct: b.sourceImpedancePct ?? (t.kva ? typicalImpedancePct(t.kva) : undefined), zDefault: b.sourceImpedancePct === undefined,
        xr: b.sourceXr ?? DEFAULT_TRANSFORMER_XR, xrDefault: b.sourceXr === undefined,
        tapPct: b.sourceTapPct, demandKva: t.demandKva, loadingPct: t.loadingPct, recommendedKva: need?.recommendedKva, split: need?.split ?? 1, flags: []
      };
      row.flags = flagsOf(row, limitPct, n1Over);
      rows.push(row);
    }
  }

  const grids = project.gridSources ?? [];
  const sources = mvSourcesOf(project).filter((s) => s.stepUp);
  sources.forEach((s, i) => {
    const su = s.stepUp!;
    const grid = grids.find((g) => g.id === (s.gridSourceId ?? grids[0]?.id));
    const rated = mvRatedKva(s);
    const row: TxGridRow = {
      key: `gt:${s.id}`, kind: 'step-up', id: s.id, tag: `GT-${i + 1}`, where: `MV SWB · bus ${s.section ?? 'A'}`, feeds: s.name,
      kva: su.kva, units: 1, ratio: `${kvText(su.lvKv)} / ${grid ? kvText(grid.kv) : '—'} kV`, direction: 'Step-up',
      vector: 'YNd11', vectorDefault: true, zPct: su.zPct, zDefault: false, xr: su.xr ?? DEFAULT_TRANSFORMER_XR, xrDefault: su.xr === undefined,
      demandKva: rated, loadingPct: su.kva > 0 ? (rated / su.kva) * 100 : undefined, split: 1, flags: []
    };
    row.flags = flagsOf(row, 100);
    rows.push(row);
  });
  grids.filter((g) => g.intakeTx).forEach((g, i) => {
    const t = g.intakeTx!;
    rows.push({
      key: `it:${g.id}`, kind: 'intake', id: g.id, tag: `IT-${i + 1}`, where: g.name || g.id, feeds: g.name || g.id,
      kva: t.kva, units: t.units ?? 1, ratio: `${kvText(t.hvKv)} / ${kvText(g.kv)} kV`, direction: t.role === 'mv-mv' ? 'MV/MV' : 'Intake (HV/MV)',
      vector: 'Dyn11', vectorDefault: true, zPct: t.zPct, zDefault: false, xr: t.xr ?? DEFAULT_INTAKE_TX_XR, xrDefault: t.xr === undefined, split: 1, flags: []
    });
  });

  const installedKva = rows.reduce((n, r) => n + (r.kva ?? 0) * r.units, 0);
  const demandKva = rows.filter((r) => r.kind === 'step-down').reduce((n, r) => n + (r.demandKva ?? 0), 0);
  const stepDownKva = rows.filter((r) => r.kind === 'step-down').reduce((n, r) => n + (r.kva ?? 0) * r.units, 0);
  return {
    rows, limitPct,
    totals: {
      counts: { 'step-down': rows.filter((r) => r.kind === 'step-down').length, 'step-up': sources.length, intake: rows.filter((r) => r.kind === 'intake').length },
      installedKva, demandKva, loadingPct: stepDownKva > 0 ? (demandKva / stepDownKva) * 100 : undefined,
      flagged: { over: rows.filter((r) => r.flags.includes('over')).length, oversized: rows.filter((r) => r.flags.includes('oversized')).length, n1: rows.filter((r) => r.flags.includes('n1')).length }
    }
  };
}

export type TxGridField = 'kva' | 'zPct' | 'xr' | 'tapPct' | 'vector';
const LABEL: Record<TxGridField, string> = { kva: 'Rating', zPct: 'Impedance', xr: 'X/R', tapPct: 'Tap', vector: 'Vector group' };
const RANGE: Record<TxGridField, string> = { kva: 'more than 0 kVA', zPct: '0.5 to 20 %', xr: 'more than 0', tapPct: '−15 to 15 %', vector: '' };

/** A number typed in a cell: blank is allowed for the optional ones (it clears them), a number out of its range is refused. */
function typed(text: string, rule: MvRule, label: string, range: string, optional: boolean): { value?: number; problem?: string } {
  const t = text.trim().replace(/,/g, '');
  if (!t) return optional ? {} : { problem: `${label}: enter a number` };
  const v = Number(t);
  return Number.isFinite(v) && within(v, rule) ? { value: v } : { problem: `${label} must be ${range}` };
}

/** One cell typed into the grid, through the same checks as the edit windows. Step-down rows edit the board, step-up rows the
 * source's `stepUp`, intake rows the grid source's `intakeTx`. */
export function editTxCell(project: Project, row: Pick<TxGridRow, 'kind' | 'id'>, field: TxGridField, text: string): EditResult {
  const bad = (problem: string): EditResult => ({ project, message: '', problem });
  if (row.kind === 'step-down') {
    const d = txDraftOf(project, row.id);
    if (!d) return bad(`No board ${row.id}`);
    if (field === 'vector') return applyTxDraft(project, row.id, { ...d, vectorGroup: text.trim() });
    const r = typed(text, TX_RULES[field], LABEL[field], RANGE[field], field !== 'kva');
    if (r.problem) return bad(r.problem);
    return applyTxDraft(project, row.id, { ...d, [field]: r.value } as TxDraft);
  }
  if (field === 'tapPct' || field === 'vector') return bad(`${LABEL[field]} is not edited here`);
  if (row.kind === 'step-up') {
    const src = (project.mvSources ?? []).find((s) => s.id === row.id);
    if (!src?.stepUp) return bad(`No step-up transformer on ${row.id}`);
    const rule = field === 'kva' ? GEN_RULES.kva : field === 'zPct' ? GEN_RULES.zPct : GEN_RULES.xr;
    const r = typed(text, rule, LABEL[field], field === 'zPct' ? 'more than 0, up to 30 %' : RANGE[field], field === 'xr');
    if (r.problem) return bad(r.problem);
    const { xr: _x, ...rest } = src.stepUp;
    const stepUp = { ...rest, ...(field === 'xr' ? (r.value ? { xr: r.value } : {}) : src.stepUp.xr ? { xr: src.stepUp.xr } : {}), ...(field === 'kva' ? { kva: r.value! } : {}), ...(field === 'zPct' ? { zPct: r.value! } : {}) };
    const out = applyGenDraft(project, row.id, { ...genDraftOf(src), stepUp });
    return out.problem ? out : { ...out, message: `${src.name} step-up ${LABEL[field].toLowerCase()} updated (undo with ⌘Z)` };
  }
  const g = (project.gridSources ?? []).find((x) => x.id === row.id);
  if (!g?.intakeTx) return bad(`No intake transformer on ${row.id}`);
  const rule = field === 'kva' ? TX_RULES.kva : field === 'zPct' ? TX_RULES.zPct : TX_RULES.xr;
  const r = typed(text, rule, LABEL[field], RANGE[field], field === 'xr');
  if (r.problem) return bad(r.problem);
  const { xr: _x, ...rest } = g.intakeTx;
  const intakeTx = { ...rest, ...(field === 'xr' ? (r.value ? { xr: r.value } : {}) : g.intakeTx.xr ? { xr: g.intakeTx.xr } : {}), ...(field === 'kva' ? { kva: r.value! } : {}), ...(field === 'zPct' ? { zPct: r.value! } : {}) };
  return { project: updateGridSource(project, row.id, { intakeTx }), message: `${g.name || g.id} intake ${LABEL[field].toLowerCase()} updated (undo with ⌘Z)` };
}

/** Every step-down transformer in a substation gets the rating of one of them. */
export function sameRatingInSubstation(project: Project, boardId: string): EditResult {
  const rows = transformerGrid(project).rows.filter((r) => r.kind === 'step-down');
  const me = rows.find((r) => r.id === boardId);
  if (!me?.kva) return { project, message: '', problem: 'Give this transformer a rating first' };
  if (!me.substation) return { project, message: '', problem: 'This transformer is in no substation' };
  const mates = rows.filter((r) => r.substation === me.substation && r.kva !== me.kva);
  if (!mates.length) return { project, message: `Every transformer in ${me.substation} is ${me.kva} kVA already` };
  let p = project;
  for (const r of mates) p = setTransformer(p, r.id, me.kva);
  return { project: p, message: `${mates.length + 1} transformers in ${me.substation} are now ${me.kva} kVA (undo with ⌘Z)` };
}

/** A step-down transformer set to the size needed. */
export function applySizeNeeded(project: Project, boardId: string): EditResult {
  const r = transformerGrid(project).rows.find((x) => x.kind === 'step-down' && x.id === boardId);
  if (!r?.recommendedKva || r.split > 1) return { project, message: '', problem: 'No single size needed for this transformer' };
  if (r.recommendedKva === r.kva) return { project, message: `${r.tag} is ${r.kva} kVA already` };
  return { project: setTransformer(project, boardId, r.recommendedKva), message: `${r.tag} is now ${r.recommendedKva} kVA (undo with ⌘Z)` };
}

/** Every step-down transformer with a single size needed set to it. */
export function sizeAllTransformers(project: Project): EditResult {
  const rows = transformerGrid(project).rows.filter((r) => r.kind === 'step-down' && r.recommendedKva && r.split === 1 && r.recommendedKva !== r.kva);
  if (!rows.length) return { project, message: 'Every transformer is at its size needed' };
  let p = project;
  for (const r of rows) p = setTransformer(p, r.id, r.recommendedKva!);
  return { project: p, message: `${rows.length} transformer${rows.length === 1 ? '' : 's'} sized (undo with ⌘Z)` };
}
