import type { Project } from '../types';
import { VECTOR_GROUPS } from '../calc/transformerVoltage';
import { boardSummary } from '../calc/summary';
import { txSizeOptions } from '../model/transformers';
import { FLAG_TEXT, transformerGrid, editTxCell, type TxGridData, type TxGridField, type TxGridKind, type TxGridRow } from '../model/transformerGrid';
import { fmtFixed as fmt } from '../util/format';
import { mvFormOf, type MvForm } from './mvSubstationSheet';
import { cellName, STYLE, type SheetEdit, type SheetModel } from './sheet';

/** MV side → Transformers drawn as a form on the load schedule's grid: one section per kind of transformer (step-down
 * to the LV main boards, step-up of the generators and PV, intake), a label row each, one row per transformer. */

export type MvTxRow = { type: 'label'; kind: TxGridKind } | { type: 'tx'; row: TxGridRow };

export interface MvTransformerSheet extends SheetModel {
  rows: MvTxRow[];
  data: (string | number)[][];
  tx: TxGridData;
  /** Rows whose LV fault rests on the placeholder supply (no Z % on the transformer): shown grey. */
  assumedFault: Set<number>;
  form: MvForm;
  foot: { stepDown: { n: number; kva: number }; stepUp: { n: number; kva: number }; limitPct: number };
}

export interface MvTransformerSheetOptions {
  /** Only this kind's section. */
  kind?: TxGridKind;
}

const COLS = 17;
const SECTIONS: { kind: TxGridKind; label: string }[] = [
  { kind: 'step-down', label: 'STEP-DOWN — RMU TEE-OFFS TO LV MAIN BOARDS' },
  { kind: 'step-up', label: 'STEP-UP — GENERATORS AND PV TO THE MV SWITCHBOARD' },
  { kind: 'intake', label: 'INTAKE — HV/MV OR MV/MV' }
];
const FIELD_OF_COL: Record<number, TxGridField> = { 4: 'kva', 7: 'vector', 8: 'zPct', 9: 'xr', 10: 'tapPct' };
const calcCols = [2, 3, 5, 6, 11, 12, 13, 14, 15, 16];
const num = (v?: number, d = 2) => (v === undefined ? '' : String(+v.toFixed(d)));
const kvaText = (v?: number) => (v === undefined ? '—' : fmt(v, 0));
const pctText = (v?: number) => (v === undefined ? '—' : `${fmt(v, 1)} %`);

/** Prospective fault level at the main board's busbar, kA (one decimal); '—' when it cannot be worked out. `assumed`: the
 * board has no transformer impedance, so the figure rests on the app's placeholder supply, not on this transformer. */
function faultOf(project: Project, boardId: string): { text: string; assumed: boolean } {
  const b = project.boards.find((x) => x.id === boardId);
  if (!b) return { text: '—', assumed: false };
  try {
    const s = boardSummary(project, b);
    return Number.isFinite(s.faultKA) ? { text: fmt(s.faultKA, 1), assumed: !!s.faultAssumed || !b.sourceImpedancePct } : { text: '—', assumed: false };
  } catch { return { text: '—', assumed: false }; }
}

export function buildMvTransformerSheet(project: Project, opts: MvTransformerSheetOptions = {}): MvTransformerSheet {
  const tx = transformerGrid(project);
  const rows: MvTxRow[] = [];
  const lines: (string | number)[][] = [];
  const merges: Record<string, [number, number]> = {};
  const styles: Record<string, string> = {};
  const assumedFault = new Set<number>();

  for (const sec of SECTIONS) {
    if (opts.kind && opts.kind !== sec.kind) continue;
    const mine = tx.rows.filter((r) => r.kind === sec.kind);
    if (!mine.length) continue;
    const label = Array<string | number>(COLS).fill('');
    label[0] = sec.label;
    merges[cellName(0, rows.length)] = [COLS, 1];
    for (let x = 0; x < COLS; x++) styles[cellName(x, rows.length)] = STYLE.label;
    rows.push({ type: 'label', kind: sec.kind });
    lines.push(label);
    for (const r of mine) {
      const down = r.kind === 'step-down';
      const known = r.loadingPct !== undefined;
      const fault = down ? faultOf(project, r.id) : { text: '—', assumed: false };
      const l: (string | number)[] = [
        r.tag, r.substation ?? '', r.where, r.direction, r.kva ? String(r.kva) : '', String(r.units), r.ratio,
        r.vector, num(r.zPct), num(r.xr), num(r.tapPct), r.feeds,
        kvaText(r.demandKva), pctText(r.loadingPct),
        down && r.recommendedKva ? (r.split > 1 ? `${r.split} × ${r.recommendedKva}` : String(r.recommendedKva)) : down ? '—' : '',
        fault.text,
        r.flags.length ? r.flags.map((f) => FLAG_TEXT[f]).join(' · ') : known ? '✓' : '—'
      ];
      const y = rows.length;
      for (const c of calcCols) styles[cellName(c, y)] = STYLE.calc;
      if (r.vectorDefault) styles[cellName(7, y)] = STYLE.muted;
      if (r.zDefault) styles[cellName(8, y)] = STYLE.muted;
      if (r.xrDefault) styles[cellName(9, y)] = STYLE.muted;
      if (fault.assumed) { styles[cellName(15, y)] = STYLE.muted; assumedFault.add(y); }
      rows.push({ type: 'tx', row: r });
      lines.push(l);
    }
  }

  const ratings = txSizeOptions(project).map(String);
  const vectors = [...VECTOR_GROUPS];
  const titles = ['TAG', 'SUBSTATION', 'RMU · WAY', 'DIRECTION', 'kVA', 'UNITS', 'RATIO kV', 'VECTOR', 'Z %', 'X/R', 'TAP %', 'FEEDS', 'DEMAND kVA', 'LOADING', 'SIZE NEEDED kVA', 'LV FAULT kA', 'STATUS'];
  const widths = [60, 110, 110, 110, 74, 54, 110, 70, 58, 58, 62, 150, 84, 74, 100, 84, 130];
  const left = new Set([0, 1, 2, 3, 11, 16]);

  const editable = (y: number, x: number): boolean => {
    const r = rows[y];
    if (r?.type !== 'tx') return false;
    return r.row.kind === 'step-down' ? [4, 7, 8, 9, 10].includes(x) : [4, 8, 9].includes(x);
  };

  const c = tx.totals.counts;
  const totals = Array<string>(COLS).fill('');
  totals[0] = `TOTAL · ${[c['step-down'] && `${c['step-down']} STEP-DOWN`, c['step-up'] && `${c['step-up']} STEP-UP`, c.intake && `${c.intake} INTAKE`].filter(Boolean).join(' · ')}`;
  totals[4] = kvaText(tx.totals.installedKva || undefined);
  totals[12] = kvaText(tx.totals.demandKva);
  totals[13] = pctText(tx.totals.loadingPct);
  const toCheck = tx.rows.filter((r) => r.flags.length).length;
  totals[16] = toCheck ? `${toCheck} to check` : '✓';

  const kvaOf = (k: TxGridKind) => tx.rows.filter((r) => r.kind === k).reduce((n, r) => n + (r.kva ?? 0) * r.units, 0);
  return {
    cols: titles.map((title, x) => ({
      title, width: widths[x], input: true, align: left.has(x) ? 'left' : 'center',
      source: x === 4 ? ratings : x === 7 ? vectors : undefined
    })),
    data: lines,
    merges,
    groups: [{ title: 'TRANSFORMER', colspan: 4 }, { title: 'RATING', colspan: 7 }, { title: 'LOAD', colspan: 4 }, { title: 'FAULT', colspan: 1 }, { title: '', colspan: 1 }],
    totals,
    styles,
    editable,
    freezeColumns: 1,
    shape: JSON.stringify([rows.map((r) => (r.type === 'label' ? `label:${r.kind}` : r.row.key)), merges, opts.kind ?? null, ratings, vectors]),
    rows, tx, assumedFault,
    form: mvFormOf(project, 'SCHEDULE OF TRANSFORMERS'),
    foot: { stepDown: { n: c['step-down'], kva: kvaOf('step-down') }, stepUp: { n: c['step-up'], kva: kvaOf('step-up') }, limitPct: tx.limitPct }
  };
}

/** Applies typed, picked or pasted values through the same checks as the Edit windows; each applied edit adds its status
 * line, each refused one its reason. */
export function applyMvTransformerEdits(project: Project, sheet: MvTransformerSheet, edits: SheetEdit[]): { project: Project; rejected: string[]; messages: string[] } {
  const rejected: string[] = [];
  const messages: string[] = [];
  let p = project;
  for (const e of edits) {
    if (!sheet.editable(e.y, e.x)) continue;
    const r = sheet.rows[e.y];
    const field = FIELD_OF_COL[e.x];
    if (r?.type !== 'tx' || !field) continue;
    // Same value as shown (and not a default being pinned): nothing to apply.
    if (String(e.value ?? '').trim() === String(sheet.data[e.y][e.x]) && sheet.styles[cellName(e.x, e.y)] !== STYLE.muted) continue;
    const out = editTxCell(p, r.row, field, String(e.value ?? ''));
    if (out.problem) rejected.push(out.problem);
    else { p = out.project; if (out.message) messages.push(out.message); }
  }
  return { project: p, rejected, messages };
}
