import type { LaResult, LoadAssessment } from './loadAssessment';
import { groupLetter, groupUnits, rowFigures, summarize, type LaGroup } from './loadGroups';

/** One line of the site load summary: a group of the group sheets, every figure of its row (stage 1 of the supply chain). */
export interface SiteLine {
  groupId: string; ref: string; name: string; kind: LaGroup['kind'];
  quantity: number; kw: number; pf: number; kva: number; uf: number; demandKva: number; df: number;
  diversifiedKva: number; essentialPct: number; essentialKva: number; share: number; remarks: string;
}
export interface SiteSummary {
  lines: SiteLine[];
  total: Omit<SiteLine, 'groupId' | 'ref' | 'name' | 'kind' | 'quantity' | 'remarks'>;
  coincidence: number; sparePct: number;
  mdKva: number; mdKw: number; pf: number; voltage: number; currentA: number;
  essentialKva: number; genMargin: number; generatorKva: number;
}

const ratio = (a: number, b: number, d = 1) => (b > 0 ? a / b : d);

/** The groups as table lines, then the site rows: coincidence and spare are typed, the site maximum demand
 * kVA follows (Σ diversified × coincidence × (1 + spare)) and is where the transformer stage starts from. */
export function siteSummary(a: LoadAssessment, r: LaResult): SiteSummary {
  const groups = a.groups ?? [];
  const s = summarize(groups);
  const lines: SiteLine[] = s.rows.map((x, i) => {
    let demandKva = 0;
    for (const t of x.group.types) for (const row of t.rows) demandKva += rowFigures(row, x.group).demandKva * Math.max(0, t.qty || 0);
    const t = x.totals;
    return {
      groupId: x.group.id, ref: groupLetter(i), name: x.group.name, kind: x.group.kind, quantity: groupUnits(x.group),
      kw: t.connectedKw, pf: ratio(t.connectedKw, t.connectedKva, x.group.pf), kva: t.connectedKva,
      uf: ratio(demandKva, t.connectedKva, x.group.uf), demandKva, df: ratio(t.diversifiedKva, demandKva, x.group.df),
      diversifiedKva: t.diversifiedKva, essentialPct: Math.min(1, ratio(t.essentialKva, t.diversifiedKva || demandKva, 0)), essentialKva: t.essentialKva,
      share: x.share, remarks: x.group.remarks ?? ''
    };
  });
  const sum = (k: 'kw' | 'kva' | 'demandKva' | 'diversifiedKva' | 'essentialKva') => lines.reduce((v, l) => v + l[k], 0);
  const kva = sum('kva'), demandKva = sum('demandKva'), diversifiedKva = sum('diversifiedKva'), essentialKva = sum('essentialKva');
  const voltage = a.supply.voltage || 400;
  return {
    lines,
    total: { kw: sum('kw'), pf: ratio(sum('kw'), kva, 0), kva, uf: ratio(demandKva, kva, 0), demandKva, df: ratio(diversifiedKva, demandKva, 0), diversifiedKva, essentialPct: Math.min(1, ratio(essentialKva, diversifiedKva || demandKva, 0)), essentialKva, share: lines.length ? 1 : 0 },
    coincidence: a.supply.coincidence || 1, sparePct: a.supply.sparePct || 0,
    mdKva: r.mdKva, mdKw: r.mdKw, pf: ratio(r.mdKw, r.mdKva, 0), voltage,
    currentA: r.mdKva > 0 ? (r.mdKva * 1000) / (Math.sqrt(3) * voltage) : 0,
    essentialKva, genMargin: a.supply.genMargin || 1, generatorKva: r.generatorKvaRequired
  };
}

const num = (v: number, d: number) => String(+v.toFixed(d));

/** The summary as tab-separated text, so it pastes into Excel as a table (the group lines, the total and the site rows). */
export function siteSummaryTsv(x: SiteSummary): string {
  const head = ['Ref', 'Group', 'Kind', 'Quantity', 'Connected kW', 'Power factor', 'Connected kVA', 'Demand factor', 'Demanded kVA', 'Diversity factor', 'Diversified kVA', 'Essential %', 'Essential kVA', 'Share of site', 'Remarks'];
  const row = (ref: string, name: string, kind: string, q: string, l: Omit<SiteLine, 'groupId' | 'ref' | 'name' | 'kind' | 'quantity' | 'remarks'>, rem: string) =>
    [ref, name, kind, q, num(l.kw, 1), num(l.pf, 2), num(l.kva, 1), num(l.uf, 2), num(l.demandKva, 1), num(l.df, 2), num(l.diversifiedKva, 1), num(l.essentialPct * 100, 0) + ' %', num(l.essentialKva, 1), num(l.share * 100, 0) + ' %', rem];
  const tail = (label: string, value: string, unit = '') => [label, '', '', '', '', '', '', '', '', '', value, unit];
  const rows = [
    ...x.lines.map((l) => row(l.ref, l.name, l.kind === 'units' ? 'Units' : 'Services', String(l.quantity), l, l.remarks)),
    row('Σ', 'All groups', '', '', x.total, ''),
    tail('Site coincidence factor', num(x.coincidence, 2)), tail('Spare / future growth', num(x.sparePct, 1), '%'),
    tail('Site maximum demand', num(x.mdKva, 1), 'kVA'), tail('Site maximum demand', num(x.mdKw, 1), 'kW'), tail('Site power factor', num(x.pf, 2)),
    tail(`Rated current at ${num(x.voltage, 0)} V`, num(x.currentA, 0), 'A'), tail('Essential load (generator basis)', num(x.essentialKva, 1), 'kVA'),
    tail(`Generator required (× ${num(x.genMargin, 2)})`, num(x.generatorKva, 1), 'kVA')
  ];
  return [head, ...rows].map((r) => r.join('\t')).join('\n');
}
