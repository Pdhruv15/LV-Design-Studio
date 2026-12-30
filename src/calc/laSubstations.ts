import { laStandbyPolicy, type LaResult, type LaSsStage, type LoadAssessment } from './loadAssessment';
import { groupLetter, groupTotals, rowFigures, type LaGroup } from './loadGroups';
import { typicalImpedancePct } from './sizeLists';

/** Placeholders, not authority figures: both are cells of the Basis table. */
export const SS_MAX_PER_ROOM = 3;
export const SS_BOARD_KA = 65;
const SS_OPTIONS = 6;

/** One row of the substation options table: the duty units spread over n rooms. */
export interface SsOption {
  count: number;
  duty: number[]; // duty units per substation, the larger rooms first
  units: number[]; // with the standby units
  standby: number; totalUnits: number; biggestRoom: number;
  faultKa: number; // the duty units of the biggest room in parallel, on an unlimited MV supply
  installedKva: number;
  roomOk: boolean; faultOk: boolean;
  result: 'suggested' | 'passes' | 'room' | 'fault' | 'both';
}
export type SplitBasis = 'duty' | 'equal' | 'typed' | `all:${number}`;
/** One row of the split table: a group, or an item of a services group that is split by item. */
export interface SsLine {
  key: string; ref: string; name: string; groupId: string; kind: LaGroup['kind'];
  item: boolean; byItem: boolean; // a group split by item is only a heading: its items carry the load
  diversifiedKva: number; essentialKva: number;
  pct: number[]; sumPct: number; ok: boolean; basis: SplitBasis;
  kva: number[]; essential: number[]; remarks: string;
  /** Units (villas, flats…) of each type per substation, by type id. Whole numbers unless the shares are typed. */
  units?: Record<string, number[]>;
}
export interface SsRoom { ref: string; name: string; duty: number; units: number; diversifiedKva: number; essentialKva: number; mdKva: number; capacityKva: number; loading: number }
export interface SsStage {
  tx?: { duty: number; kva: number; picked: boolean };
  standby: NonNullable<LaSsStage['standby']>; maxPerRoom: number; boardKa: number;
  options: SsOption[]; suggested?: number; chosen?: number;
  /** The option the split table uses: the chosen one, else the suggested one. */
  active?: number;
  rooms: SsRoom[]; lines: SsLine[]; allOk: boolean; diversifiedKva: number; mdKva: number; loadingPct: number;
}

/** n units over s rooms as evenly as they go, the larger rooms first. */
export function spreadUnits(n: number, s: number): number[] {
  const out: number[] = [];
  for (let i = 0, left = n; i < s; i++) { const x = Math.ceil(left / (s - i)); out.push(x); left -= x; }
  return out;
}

/** A row's shares over n substations in %: typed, equal, or (absent) by the duty units of each substation. */
export function sharesOf(split: 'equal' | number[] | undefined, duty: number[]): { pct: number[]; basis: SplitBasis } {
  const n = duty.length;
  if (n === 1) return { pct: [100], basis: 'all:0' };
  if (split === 'equal') return { pct: duty.map(() => 100 / n), basis: 'equal' };
  if (Array.isArray(split)) {
    const pct = duty.map((_, i) => Math.max(0, Number(split[i]) || 0));
    const all = pct.findIndex((p) => p === 100);
    return { pct, basis: all >= 0 && pct.every((p, i) => i === all || p === 0) ? `all:${all}` : 'typed' };
  }
  const sum = duty.reduce((s, d) => s + d, 0);
  return { pct: duty.map((d) => (sum ? (d / sum) * 100 : 0)), basis: 'duty' };
}

/** A whole quantity divided by weight into whole numbers (largest remainder; `from` turns where the ties go). Undefined
 * when it is not whole or there is less than one for each share: it is then divided by percentage. */
export function wholeShares(qty: number, weights: number[], from = 0): number[] | undefined {
  const n = weights.length, all = weights.reduce((s, w) => s + w, 0);
  if (!Number.isInteger(qty) || qty < n || !(all > 0)) return undefined;
  const exact = weights.map((w) => (qty * w) / all), out = exact.map((v) => Math.floor(v + 1e-9));
  const order = exact.map((v, i) => ({ i, rest: v - out[i], turn: (i - from + n) % n })).sort((p, q) => (Math.abs(p.rest - q.rest) > 1e-9 ? q.rest - p.rest : p.turn - q.turn));
  for (let left = qty - out.reduce((s, v) => s + v, 0), k = 0; left > 0; left--, k++) out[order[k].i]++;
  return out;
}

const near100 = (v: number) => Math.abs(v - 100) < 0.05;

/** Stage 3 of the supply chain: how many substations the duty transformers of stage 2 are spread over, then the
 * share of each group per substation. */
export function ssStage(a: LoadAssessment, r: LaResult): SsStage {
  const st = a.ssStage ?? {};
  const standby = laStandbyPolicy(a);
  const maxPerRoom = st.maxPerRoom || SS_MAX_PER_ROOM, boardKa = st.boardKa || SS_BOARD_KA;
  const loadingPct = a.supply.maxLoadingPct || 100;
  const base = { standby, maxPerRoom, boardKa, loadingPct, mdKva: r.mdKva };
  if (!r.tx) return { ...base, options: [], rooms: [], lines: [], allOk: true, diversifiedKva: 0 };
  const { duty: nDuty, kva } = r.tx;
  const unitKa = (kva * 1000) / (Math.sqrt(3) * (a.supply.voltage || 400)) / (typicalImpedancePct(kva) / 100) / 1000;

  const options: SsOption[] = [];
  for (let s = 1; s <= Math.min(nDuty, SS_OPTIONS); s++) {
    const duty = spreadUnits(nDuty, s);
    // One standby for the site stands in the smallest room.
    const units = duty.map((d, i) => d + (standby === 'substation' || (standby === 'site' && i === s - 1) ? 1 : 0));
    const extra = units.reduce((x, u) => x + u, 0) - nDuty, biggestRoom = Math.max(...units), faultKa = duty[0] * unitKa;
    const roomOk = biggestRoom <= maxPerRoom, faultOk = faultKa <= boardKa;
    options.push({ count: s, duty, units, standby: extra, totalUnits: nDuty + extra, biggestRoom, faultKa, installedKva: (nDuty + extra) * kva, roomOk, faultOk,
      result: roomOk && faultOk ? 'passes' : !roomOk && !faultOk ? 'both' : roomOk ? 'fault' : 'room' });
  }
  const first = options.find((o) => o.result === 'passes');
  if (first) first.result = 'suggested';
  const chosen = st.count !== undefined && options[st.count - 1] ? st.count : undefined;
  const active = chosen ?? first?.count;
  const tx = { duty: nDuty, kva, picked: a.txStage?.duty === nDuty };
  if (active === undefined) return { ...base, tx, options, rooms: [], lines: [], allOk: true, diversifiedKva: 0 };

  const opt = options[active - 1];
  const lines: SsLine[] = [];
  const line = (key: string, ref: string, name: string, g: LaGroup, item: boolean, byItem: boolean, diversifiedKva: number, essentialKva: number) => {
    const shares = sharesOf(st.split?.[key], opt.duty), { basis } = shares;
    let { pct } = shares, kva = pct.map((p) => (diversifiedKva * p) / 100), essential = pct.map((p) => (essentialKva * p) / 100), units: SsLine['units'];
    if (g.kind === 'units') {
      // Villas and flats go to a substation whole, unless you typed the shares.
      let from = 0;
      const whole = basis === 'typed' ? [] : g.types.map((t) => { const u = wholeShares(t.qty, pct, from); if (u) from = (from + (t.qty % pct.length)) % pct.length; return u; });
      units = Object.fromEntries(g.types.map((t, i) => [t.id, whole[i] ?? pct.map((p) => (Math.max(0, t.qty || 0) * p) / 100)]));
      if (whole.some(Boolean) && diversifiedKva > 0) {
        const one = g.types.map((t) => ({ id: t.id, ...groupTotals({ ...g, types: [{ ...t, qty: 1 }] }) }));
        kva = pct.map((_, k) => one.reduce((s, o) => s + o.diversifiedKva * units![o.id][k], 0));
        essential = pct.map((_, k) => one.reduce((s, o) => s + o.essentialKva * units![o.id][k], 0));
        pct = kva.map((v) => (v / diversifiedKva) * 100);
      }
    }
    const sumPct = pct.reduce((s, p) => s + p, 0);
    lines.push({ key, ref, name, groupId: g.id, kind: g.kind, item, byItem, diversifiedKva, essentialKva, pct, sumPct, ok: byItem || near100(sumPct), basis, kva, essential, remarks: st.remarks?.[key] ?? '', ...(units ? { units } : {}) });
  };
  (a.groups ?? []).forEach((g, gi) => {
    const t = groupTotals(g), letter = groupLetter(gi);
    const byItem = g.kind === 'services' && active > 1 && !!st.byItem?.includes(g.id);
    line(g.id, letter, g.name, g, false, byItem, t.diversifiedKva, t.essentialKva);
    if (!byItem) return;
    const head = lines[lines.length - 1];
    let i = 0;
    for (const ty of g.types) for (const row of ty.rows) {
      const f = rowFigures(row, g), q = Math.max(0, ty.qty || 0);
      line(`${g.id}:${row.id}`, `${letter}.${++i}`, row.label, g, true, false, f.diversifiedKva * q, f.essentialKva * q);
    }
    // The heading shows what its items add up to.
    const items = lines.slice(lines.indexOf(head) + 1);
    head.kva = opt.duty.map((_, k) => items.reduce((s, l) => s + l.kva[k], 0));
    head.essential = opt.duty.map((_, k) => items.reduce((s, l) => s + l.essential[k], 0));
  });
  const load = lines.filter((l) => !l.byItem);
  const factor = (a.supply.coincidence || 1) * (1 + (a.supply.sparePct || 0) / 100);
  const rooms = opt.duty.map((d, i): SsRoom => {
    const diversifiedKva = load.reduce((s, l) => s + l.kva[i], 0), mdKva = diversifiedKva * factor, capacityKva = (d * kva * loadingPct) / 100;
    return { ref: `SS-${i + 1}`, name: st.names?.[i] ?? '', duty: d, units: opt.units[i], diversifiedKva, essentialKva: load.reduce((s, l) => s + l.essential[i], 0), mdKva, capacityKva, loading: capacityKva > 0 ? mdKva / capacityKva : 0 };
  });
  return { ...base, tx, options, suggested: first?.count, chosen, active, rooms, lines, allOk: lines.every((l) => l.ok), diversifiedKva: load.reduce((s, l) => s + l.diversifiedKva, 0) };
}

export const SS_RESULT: Record<SsOption['result'], string> = {
  suggested: 'Fewest rooms that pass both limits', passes: 'Passes; more rooms than needed', room: 'More units than the room allows',
  fault: 'Fault level above the board rating', both: 'Room and fault level exceeded'
};
export const basisLabel = (b: SplitBasis): string => (b === 'duty' ? 'By duty units' : b === 'equal' ? 'Equal shares' : b === 'typed' ? 'Typed' : `All in SS-${+b.slice(4) + 1}`);
