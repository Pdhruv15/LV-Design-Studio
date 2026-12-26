import type { LaResult, LoadAssessment } from './loadAssessment';
import { groupLetter, groupUnits, rowFigures, summarize, type LaGroup } from './loadGroups';

/** One line of the site load summary: a group of the group sheets, every figure of its row (stage 1 of the supply chain). */
export interface SiteLine {
  groupId: string; ref: string; name: string; kind: LaGroup['kind'];
  quantity: number; kw: number; pf: number; kva: number; uf: number; demandKva: number; df: number;
  diversifiedKva: number; essentialPct: number; essentialKva: number; share: number; remarks: string;
  /** Per unit of the group (an average when it has several unit types). */
  perUnitKw: number; perUnitKva: number;
  /** Diversified kW, each item at its own power factor, and the essential share in kW. */
  demandKw: number; essentialKw: number;
}
export interface SiteSummary {
  lines: SiteLine[];
  total: Omit<SiteLine, 'groupId' | 'ref' | 'name' | 'kind' | 'quantity' | 'remarks' | 'perUnitKw' | 'perUnitKva'>;
  coincidence: number; sparePct: number;
  mdKva: number; mdKw: number; pf: number; voltage: number; currentA: number;
  essentialKva: number; genMargin: number; generatorKva: number;
  /** The part of the maximum demand added by the spare / future growth. */
  spareKva: number; spareKw: number; essentialKw: number;
}

const ratio = (a: number, b: number, d = 1) => (b > 0 ? a / b : d);

/** The groups as table lines, then the site rows: coincidence and spare are typed, the site maximum demand
 * kVA follows (Σ diversified × coincidence × (1 + spare)) and is where the transformer stage starts from. */
export function siteSummary(a: LoadAssessment, r: LaResult): SiteSummary {
  const groups = a.groups ?? [];
  const s = summarize(groups);
  const lines: SiteLine[] = s.rows.map((x, i) => {
    // Items on the generator only (diversity factor 0) are not in the normal demand.
    let demandKva = 0, generatorOnlyKva = 0;
    for (const t of x.group.types) for (const row of t.rows) {
      const f = rowFigures(row, x.group), v = f.demandKva * Math.max(0, t.qty || 0);
      if (f.df === 0) generatorOnlyKva += v; else demandKva += v;
    }
    const t = x.totals;
    return {
      groupId: x.group.id, ref: groupLetter(i), name: x.group.name, kind: x.group.kind, quantity: groupUnits(x.group),
      kw: t.connectedKw, pf: ratio(t.connectedKw, t.connectedKva, x.group.pf), kva: t.connectedKva,
      uf: ratio(demandKva, t.connectedKva, x.group.uf), demandKva, df: ratio(t.diversifiedKva, demandKva, x.group.df),
      diversifiedKva: t.diversifiedKva, essentialPct: Math.min(1, ratio(t.essentialKva, t.diversifiedKva || generatorOnlyKva, 0)), essentialKva: t.essentialKva,
      share: x.share, remarks: x.group.remarks ?? '',
      perUnitKw: x.perUnitKw, perUnitKva: x.perUnitKva, demandKw: t.demandKw, essentialKw: t.essentialKw
    };
  });
  const sum = (k: 'kw' | 'kva' | 'demandKva' | 'diversifiedKva' | 'essentialKva' | 'demandKw' | 'essentialKw') => lines.reduce((v, l) => v + l[k], 0);
  const kva = sum('kva'), demandKva = sum('demandKva'), diversifiedKva = sum('diversifiedKva'), essentialKva = sum('essentialKva');
  const demandKw = sum('demandKw'), essentialKw = sum('essentialKw');
  const voltage = a.supply.voltage || 400;
  const sparePct = a.supply.sparePct || 0;
  const spare = (md: number) => (sparePct > 0 ? md - md / (1 + sparePct / 100) : 0);
  return {
    lines,
    total: { kw: sum('kw'), pf: ratio(sum('kw'), kva, 0), kva, uf: ratio(demandKva, kva, 0), demandKva, df: ratio(diversifiedKva, demandKva, 0), diversifiedKva, essentialPct: Math.min(1, ratio(essentialKva, diversifiedKva || demandKva, 0)), essentialKva, share: lines.length ? 1 : 0, demandKw, essentialKw },
    coincidence: a.supply.coincidence || 1, sparePct,
    mdKva: r.mdKva, mdKw: r.mdKw, pf: ratio(r.mdKw, r.mdKva, 0), voltage,
    currentA: r.mdKva > 0 ? (r.mdKva * 1000) / (Math.sqrt(3) * voltage) : 0,
    essentialKva, genMargin: a.supply.genMargin || 1, generatorKva: r.generatorKvaRequired,
    spareKva: spare(r.mdKva), spareKw: spare(r.mdKw), essentialKw
  };
}
