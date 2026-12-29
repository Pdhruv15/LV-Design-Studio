import type { LaCategory } from './loadAssessment';

/**
 * Load assessment as group sheets (step 1 of the supply chain: calculate the load).
 *
 * A group is a class of similar load: villas, back of house, high-rise flats, common
 * services. A "units" group holds one or more unit types (2-bed, 3-bed …), each with its
 * own item rows and a quantity; a "services" group is plant that does not repeat (one
 * type, quantity 1). Power factor, demand factor and diversity factor are set once on the
 * group and any item may override them; every item may carry an essential (standby
 * generator) share. Nothing here knows about substations, transformers or panels.
 */

export type LaGroupKind = 'units' | 'services';
export type LaColumnKey = 'pf' | 'kva' | 'uf' | 'df' | 'area' | 'ess' | 'rem';
export const LA_COLUMNS: { key: LaColumnKey; label: string }[] = [
  { key: 'pf', label: 'Power factor' }, { key: 'kva', label: 'kVA' }, { key: 'uf', label: 'Demand factor' }, { key: 'df', label: 'Diversity factor' },
  { key: 'area', label: 'Area / density' }, { key: 'ess', label: 'Essential load' }, { key: 'rem', label: 'Remarks' }
];

export interface LaGroupRow {
  id: string;
  label: string;
  /** m² and W/m²: kW = area × density ÷ 1000. Without a density the kW is typed. */
  area?: number;
  density?: number;
  kw?: number;
  /** Absent: the group's value (an override when present). */
  pf?: number;
  uf?: number;
  df?: number;
  /** The item's own demand factor while one factor applies to the whole assessment (`LaGroup.flatUf`). */
  flatUf?: number;
  /** Share on the standby generator, 0–100. Absent: none. */
  essentialPct?: number;
  remarks?: string;
}
export interface LaUnitType { id: string; label: string; qty: number; rows: LaGroupRow[] }
export interface LaGroupRef { building?: string; levels?: string; drawing?: string }
export interface LaGroup {
  id: string;
  name: string;
  kind: LaGroupKind;
  pf: number;
  uf: number;
  df: number;
  /** One demand factor for every item, set on all the groups together (`setFlatDemand`). The items keep their
   * individual factors (`uf`), which apply again when it is taken off. Absent: individual factors. */
  flatUf?: number;
  types: LaUnitType[];
  ref?: LaGroupRef;
  remarks?: string;
  /** The Equipment group: its unit types, quantities, items, kW and demand factors come from the rooms in Building
   * information and are replaced by "Update from Building"; the rest is the user's. */
  from?: 'building';
}

export interface RowFigures {
  kw: number; pf: number; uf: number; df: number;
  kva: number; // connected kVA
  demandKva: number; // × demand factor
  diversifiedKva: number; // × diversity factor
  demandKw: number; // kW × demand × diversity (the maximum-demand kW)
  essentialKva: number;
  essentialKw: number;
}
export interface Totals { connectedKw: number; connectedKva: number; diversifiedKva: number; demandKw: number; essentialKva: number; essentialKw: number }

const num = (x: unknown, d = 0) => (typeof x === 'number' && Number.isFinite(x) ? x : d);
export const validPf = (x: number | undefined, fallback = 0.9) => (x !== undefined && x > 0 && x <= 1 ? x : fallback);

export const rowKw = (r: LaGroupRow): number => (r.density !== undefined ? (num(r.area) * r.density) / 1000 : num(r.kw));

/** The demand factor of the whole assessment when the switch sets one. */
export const FLAT_DEMAND = 0.8;
export const flatDemandOf = (groups: LaGroup[]): number | undefined => groups.find((g) => g.flatUf !== undefined)?.flatUf;
/** One demand factor on every item of every group, or (undefined) back to the individual factors, which are never changed. */
export function setFlatDemand(groups: LaGroup[], uf: number | undefined): LaGroup[] {
  return groups.map(({ flatUf: _g, ...g }) => ({ ...g, ...(uf !== undefined ? { flatUf: uf } : {}), types: g.types.map((t) => ({ ...t, rows: t.rows.map(({ flatUf: _r, ...r }) => r) })) }));
}
/** Which of an item's own demand factors is in use: load on the generator only (diversity factor 0) is not in the normal demand, so it keeps its individual one. */
export const demandKey = (r: LaGroupRow, g: Pick<LaGroup, 'df' | 'flatUf'>): 'uf' | 'flatUf' => (g.flatUf !== undefined && (r.df ?? g.df) !== 0 ? 'flatUf' : 'uf');

/** One item's figures. A diversity factor of 0 marks load that is on the standby generator only
 * (it is out of the normal demand but counted in full for the generator), as the old categories did. */
export function rowFigures(r: LaGroupRow, g: Pick<LaGroup, 'pf' | 'uf' | 'df' | 'flatUf'>): RowFigures {
  const k = demandKey(r, g);
  const kw = rowKw(r), pf = validPf(r.pf ?? g.pf), uf = num(r[k] ?? g[k], 1), df = num(r.df ?? g.df, 1);
  const kva = kw / pf, demandKva = kva * uf, diversifiedKva = demandKva * df;
  const ess = Math.min(100, Math.max(0, num(r.essentialPct))) / 100;
  const base = uf * (df || 1);
  return { kw, pf, uf, df, kva, demandKva, diversifiedKva, demandKw: kw * uf * df, essentialKva: kva * base * ess, essentialKw: kw * base * ess };
}

const zero = (): Totals => ({ connectedKw: 0, connectedKva: 0, diversifiedKva: 0, demandKw: 0, essentialKva: 0, essentialKw: 0 });
const add = (t: Totals, f: RowFigures, q: number) => {
  t.connectedKw += f.kw * q; t.connectedKva += f.kva * q; t.diversifiedKva += f.diversifiedKva * q; t.demandKw += f.demandKw * q;
  t.essentialKva += f.essentialKva * q; t.essentialKw += f.essentialKw * q;
};

/** One unit of the type (quantity 1). */
export function typeTotals(t: LaUnitType, g: LaGroup): Totals {
  const out = zero();
  for (const r of t.rows) add(out, rowFigures(r, g), 1);
  return out;
}
/** The whole group: every unit type × its quantity. */
export function groupTotals(g: LaGroup): Totals {
  const out = zero();
  for (const t of g.types) for (const r of t.rows) add(out, rowFigures(r, g), Math.max(0, num(t.qty)));
  return out;
}
export const groupUnits = (g: LaGroup): number => g.types.reduce((s, t) => s + Math.max(0, num(t.qty)), 0);

export const groupLetter = (i: number): string => {
  let n = i, s = '';
  do { s = String.fromCharCode(65 + (n % 26)) + s; n = Math.floor(n / 26) - 1; } while (n >= 0);
  return s;
};

/** The item types its own demand factor; one that comes from the room is not an override. */
const ownDemand = (r: LaGroupRow, g: LaGroup): boolean => g.from !== 'building' && r[demandKey(r, g)] !== undefined;

/** Items whose power factor, demand factor, diversity factor or essential share differ from the group's. */
export function overrides(g: LaGroup): number {
  let n = 0;
  for (const t of g.types) for (const r of t.rows) n += (r.pf !== undefined ? 1 : 0) + (ownDemand(r, g) ? 1 : 0) + (r.df !== undefined ? 1 : 0);
  return n;
}
/** Overrides that sit in a column the user has hidden (still applied). */
export function hiddenOverrides(g: LaGroup, hide: LaColumnKey[]): number {
  let n = 0;
  for (const t of g.types) for (const r of t.rows) {
    if (hide.includes('pf') && r.pf !== undefined) n++;
    if (hide.includes('uf') && ownDemand(r, g)) n++;
    if (hide.includes('df') && r.df !== undefined) n++;
    if (hide.includes('ess') && r.essentialPct) n++;
    if (hide.includes('area') && r.density !== undefined) n++;
  }
  return n;
}

/** Back to the group's values: every item's own power factor, demand factor and diversity factor removed.
 * While one demand factor applies to the whole assessment, the individual factors it stands in for are kept. */
export function resetOverrides(g: LaGroup): LaGroup {
  return { ...g, types: g.types.map((t) => ({ ...t, rows: t.rows.map((row) => {
    const { pf: _p, uf, df: _d, flatUf: _f, ...r } = row;
    return demandKey(row, g) === 'flatUf' && uf !== undefined ? { ...r, uf } : r;
  }) })) };
}
/** The tri-state of the essential column: every item marked, none, or mixed. */
export function essentialState(g: LaGroup): 'all' | 'none' | 'mixed' {
  const rows = g.types.flatMap((t) => t.rows);
  const marked = rows.filter((r) => (r.essentialPct ?? 0) > 0).length;
  return rows.length === 0 || marked === 0 ? 'none' : marked === rows.length ? 'all' : 'mixed';
}
export function setEssentialAll(g: LaGroup, pct: number): LaGroup {
  return { ...g, types: g.types.map((t) => ({ ...t, rows: t.rows.map((r) => ({ ...r, essentialPct: pct > 0 ? pct : undefined })) })) };
}

export interface GroupSummary {
  group: LaGroup; letter: string; units: number; totals: Totals;
  perUnitKw: number; perUnitKva: number; share: number; // share of the summed diversified kVA, 0–1
}
export function summarize(groups: LaGroup[]): { rows: GroupSummary[]; totals: Totals } {
  const all = zero();
  const rows = groups.map((g, i) => {
    const totals = groupTotals(g), units = groupUnits(g);
    for (const k of Object.keys(all) as (keyof Totals)[]) all[k] += totals[k];
    return { group: g, letter: groupLetter(i), units, totals, perUnitKw: units ? totals.connectedKw / units : totals.connectedKw, perUnitKva: units ? totals.diversifiedKva / units : totals.diversifiedKva, share: 0 };
  });
  for (const r of rows) r.share = all.diversifiedKva > 0 ? r.totals.diversifiedKva / all.diversifiedKva : 0;
  return { rows, totals: all };
}

const slug = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'item';

/** The groups as the old category list the MDB, concept report and Design Basis already read: one
 * category per group and item name (the unit types add up), its diversity the demand × diversity
 * factor and its generator share the essential kW over the normal demand. */
export function groupCategories(groups: LaGroup[]): LaCategory[] {
  const out = new Map<string, { label: string; connected: number; connectedKva: number; demand: number; essential: number }>();
  const several = groups.length > 1;
  for (const g of groups) {
    for (const t of g.types) {
      const q = Math.max(0, num(t.qty));
      for (const r of t.rows) {
        const f = rowFigures(r, g);
        const key = `custom:${g.id}-${slug(r.label)}`;
        const cur = out.get(key) ?? { label: several ? `${g.name}: ${r.label}` : r.label, connected: 0, connectedKva: 0, demand: 0, essential: 0 };
        cur.connected += f.kw * q; cur.connectedKva += f.kva * q; cur.demand += f.demandKw * q; cur.essential += f.essentialKw * q;
        out.set(key, cur);
      }
    }
  }
  return [...out].map(([key, c]) => {
    const diversity = c.connected > 0 ? c.demand / c.connected : 0;
    // assess() counts connected × (diversity || 1) × share on the generator
    const base = diversity > 0 ? c.demand : c.connected;
    return { key, label: c.label, connectedKw: c.connected, diversity, demandKw: c.demand, generatorShare: base > 0 ? Math.min(1, c.essential / base) : 0, editable: false, powerFactor: c.connectedKva > 0 ? validPf(c.connected / c.connectedKva) : undefined };
  }).filter((c) => c.connectedKw > 0);
}

/** kVA sums for the supply sizing: each item at its own power factor. */
export function groupKva(groups: LaGroup[]): { diversifiedKva: number; essentialKva: number } {
  const t = summarize(groups).totals;
  return { diversifiedKva: t.diversifiedKva, essentialKva: t.essentialKva };
}

const uid = (p: string) => `${p}${Date.now().toString(36)}${Math.floor(Math.random() * 1e4).toString(36)}`;
const nextId = (used: string[], p: string): string => { for (let n = 1; ; n++) if (!used.includes(`${p}${n}`)) return `${p}${n}`; };

export function newGroup(groups: LaGroup[], kind: LaGroupKind = 'units'): LaGroup {
  const id = nextId(groups.map((g) => g.id), 'g');
  const units = kind === 'units', flatUf = flatDemandOf(groups);
  return {
    id, name: units ? 'New group' : 'Common services', kind, pf: 0.9, uf: 0.8, df: 0.9, ...(flatUf !== undefined ? { flatUf } : {}),
    types: [{ id: uid('t'), label: units ? 'Type 1' : 'Services', qty: 1, rows: [{ id: uid('r'), label: 'Lighting', kw: 0 }] }]
  };
}
export const newRow = (label = 'New item'): LaGroupRow => ({ id: uid('r'), label, kw: 0 });
export function newType(g: LaGroup, label?: string, copyFrom?: LaUnitType): LaUnitType {
  const rows = copyFrom ? copyFrom.rows.map((r) => ({ ...r, id: uid('r') })) : [newRow('Lighting')];
  return { id: uid('t'), label: label ?? `Type ${g.types.length + 1}`, qty: 1, rows };
}

export interface GroupIssue { group: string; text: string }
/** Plain-language checks shown above the sheet. */
export function groupIssues(groups: LaGroup[]): GroupIssue[] {
  const out: GroupIssue[] = [];
  for (const g of groups) {
    for (const t of g.types) {
      if (t.qty <= 0) out.push({ group: g.name, text: `${t.label}: quantity is 0, so it adds no load` });
      for (const r of t.rows) {
        if (r.pf !== undefined && !(r.pf > 0 && r.pf <= 1)) out.push({ group: g.name, text: `${r.label}: power factor must be between 0 and 1` });
        for (const [k, v] of [['demand factor', r[demandKey(r, g)]], ['diversity factor', r.df]] as const) if (v !== undefined && (v < 0 || v > 1)) out.push({ group: g.name, text: `${r.label}: ${k} must be between 0 and 1` });
      }
    }
  }
  return out;
}
