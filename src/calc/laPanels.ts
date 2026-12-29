import type { LaPanel, LaPanelLine, LaResult, LoadAssessment } from './loadAssessment';
import { ssStage, wholeShares, type SsStage } from './laSubstations';
import { groupLetter, rowFigures, type LaGroup } from './loadGroups';
import { STANDARD_BREAKER_A } from './sizing';

/** Stage 4 of the supply chain: the LV panels. Each substation has one main LV panel with a busbar section per duty
 * transformer (MDB-1A on TX-1A …); LV panels and an essential board hang on the sections, and every load line of
 * stage 3 is placed on a panel, its normal and its essential part apart. Until something is changed the panels and
 * places are the app's suggestion, worked out afresh from the load; from then on they are kept as they are. */

const SQRT3 = Math.sqrt(3);
/** An incomer is loaded to 85 % at most, as the app's own breaker selection does. */
const INCOMER_LOADING = 0.85;
/** A services line below this share of a section's capacity goes on the common services panel. */
const SMALL = 0.1;
const MAX_PARTS = 26;

const near = (v: number) => Math.abs(v) < 0.05;
export const ampsOf = (kva: number, voltage: number) => (kva * 1000) / (SQRT3 * voltage);
/** The standard rating at or above a current; undefined above the largest. */
const standardA = (a: number) => STANDARD_BREAKER_A.find((x) => x >= a - 1e-6);
/** An LV panel's incomer for its design current. */
export const panelIncomerA = (designA: number) => (designA > 0 ? standardA(designA / INCOMER_LOADING) : undefined);

export type LvState = 'ok' | 'warn' | 'bad';
/** One load row of a line, for the feeders: the share of the item that is on this substation. */
export interface LvItem { id: string; type: string; /** Units of its type on this substation. */ units: number; label: string; kw: number; pf: number; demandFactor: number; essentialShare: number; life: boolean }
export interface LvPart {
  line: string; // LvLine.id
  index: number; ref: string; // "2a"
  diversifiedKva: number; // in the normal demand
  normalKva: number; essentialKva: number;
  /** Essential load that is on the generator only (not in the normal demand). */
  lifeKva: number;
  normal?: string; essential?: string; // panel ids; absent: not placed
  openKva: number;
  /** Share of the line on this part, by unit type: whole villas or flats where they can be divided so. */
  shares: Record<string, number>;
}
export interface LvLine {
  id: string; // "<group or group:item>@<substation>"
  no: number; ss: number; ref: string; name: string; kind: LaGroup['kind'];
  sharePct: number; diversifiedKva: number; essentialKva: number; parts: LvPart[]; items: LvItem[]; remarks: string;
}
export interface LvPanel extends LaPanel {
  main: string; // the section that feeds it
  lines: number; diversifiedKva: number; designKva: number; designA: number; essentialKva: number;
  incomer?: number; busbarA?: number; override: boolean; loading: number; state: LvState; note: string;
}
export interface LvMain {
  id: string; tx: string; ss: number; section: number; name: string;
  panels: LvPanel[]; lines: number; diversifiedKva: number; designKva: number; designA: number; essentialKva: number;
  incomer?: number; busbarA?: number; override: boolean;
  /** Of the transformer at the loading limit. */
  loading: number; state: LvState; note: string;
}
export interface LvStandby { id: string; kva: number; ratingA?: number; override: boolean }
export interface LvSubstation {
  ref: string; name: string; duty: number; units: number; mains: LvMain[]; standby?: LvStandby;
  lines: LvLine[]; lineCount: number; diversifiedKva: number; designKva: number; normalKva: number; essentialKva: number; openKva: number;
  loading: number; state: LvState; note: string;
}
export interface LvStage {
  ss: SsStage; txKva: number; loadingPct: number; voltage: number; factor: number;
  subs: LvSubstation[]; lines: LvLine[]; panels: LvPanel[]; mains: LvMain[];
  /** The panels and places are the app's suggestion. */
  suggested: boolean;
  diversifiedKva: number; designKva: number; normalKva: number; essentialKva: number; openKva: number;
  /** The design kVA adds up to the site maximum demand. */
  matches: boolean; faultKa: number;
}

const letterOf = (i: number) => groupLetter(i);
export const mainId = (ss: number, section: number) => `MDB-${ss + 1}${letterOf(section)}`;
export const txId = (ss: number, section: number) => `TX-${ss + 1}${letterOf(section)}`;

/** The load lines of stage 3 per substation, with their items at the share this substation takes. */
function linesOf(a: LoadAssessment, x: SsStage): Omit<LvLine, 'parts' | 'remarks'>[] {
  const out: Omit<LvLine, 'parts' | 'remarks'>[] = [];
  let no = 0;
  x.rooms.forEach((_, ss) => {
    for (const l of x.lines) {
      const pct = (l.pct[ss] ?? 0) / 100, g = a.groups?.find((y) => y.id === l.groupId);
      if (l.byItem || !g || pct <= 0) continue;
      const items: LvItem[] = [];
      for (const t of g.types) for (const r of t.rows) {
        if (l.item && l.key !== `${g.id}:${r.id}`) continue;
        const f = rowFigures(r, g), q = l.units?.[t.id]?.[ss] ?? Math.max(0, t.qty || 0) * pct;
        if (!(f.kw * q > 0)) continue;
        const life = f.df === 0, base = f.uf * (f.df || 1);
        items.push({ id: `${t.id}.${r.id}`, type: t.id, units: q, label: r.label, kw: f.kw * q, pf: f.pf, demandFactor: base, essentialShare: life ? 1 : Math.min(100, Math.max(0, r.essentialPct ?? 0)) / 100, life });
        // Load on the generator only counts for the essential share the item states.
        if (life) items[items.length - 1].kw *= Math.min(100, Math.max(0, r.essentialPct ?? 0)) / 100;
      }
      const diversifiedKva = l.kva[ss], essentialKva = l.essential[ss];
      if (!(diversifiedKva > 0) && !(essentialKva > 0)) continue;
      out.push({ id: `${l.key}@${ss}`, no: ++no, ss, ref: l.ref, name: l.name, kind: l.kind, sharePct: l.pct[ss], diversifiedKva, essentialKva, items: items.filter((i) => i.kw > 0) });
    }
  });
  return out;
}
type RawLine = ReturnType<typeof linesOf>[number];

const itemKva = (i: LvItem) => (i.kw / i.pf) * i.demandFactor;
const lifeOf = (l: RawLine) => l.items.filter((i) => i.life).reduce((s, i) => s + itemKva(i), 0);
/** The normal part of a line: what is in the normal demand and not on the generator. */
const normalOf = (l: RawLine) => Math.max(0, l.diversifiedKva - (l.essentialKva - lifeOf(l)));

/** The parts of a line, by unit type: equal, but with whole villas or flats (20 on three parts: 7, 7 and 6). */
function partShares(l: RawLine, count: number): Record<string, number>[] {
  const units = new Map(l.items.map((i) => [i.type, i.units]));
  const out = Array.from({ length: count }, () => ({}) as Record<string, number>);
  let from = 0;
  for (const [type, q] of units) {
    const near0 = Math.abs(q - Math.round(q)) < 1e-6, whole = l.kind === 'units' && near0 ? wholeShares(Math.round(q), out.map(() => 1), from) : undefined;
    if (whole) from = (from + (Math.round(q) % count)) % count;
    out.forEach((s, i) => { s[type] = whole ? whole[i] / Math.round(q) : 1 / count; });
  }
  return out;
}
/** The share of a part in the line's normal, essential and generator-only load. */
function partWeights(l: RawLine, shares: Record<string, number>): { normal: number; essential: number; life: number } {
  const of = (f: (i: LvItem) => number) => { let on = 0, all = 0; for (const i of l.items) { const v = f(i); all += v; on += v * shares[i.type]; } return all > 0 ? on / all : 0; };
  return { normal: of((i) => (i.life ? 0 : itemKva(i) * (1 - i.essentialShare))), essential: of((i) => itemKva(i) * (i.life ? 1 : i.essentialShare)), life: of((i) => (i.life ? itemKva(i) : 0)) };
}

type Places = Record<string, LaPanelLine>;

/** The first suggestion: large lines divided so that no part takes more than half a section, small services together
 * on one panel, one essential board per substation, and the panels spread over the sections by load. */
export function suggestPanels(a: LoadAssessment, x: SsStage): { panels: LaPanel[]; lines: Places } {
  const panels: LaPanel[] = [], lines: Places = {};
  const raw = linesOf(a, x), k = x.mdKva > 0 && x.diversifiedKva > 0 ? x.mdKva / x.diversifiedKva : 1;
  x.rooms.forEach((room, ss) => {
    const cap = room.duty > 0 ? room.capacityKva / room.duty / k : 0;
    const mine = raw.filter((l) => l.ss === ss);
    interface Block { name: string; kind: LaPanel['kind']; kva: number; puts: { line: string; part: number }[]; order: number }
    const blocks: Block[] = [];
    const common: Block = { name: 'Common services', kind: 'lv', kva: 0, puts: [], order: 0 };
    const essential: Block = { name: 'Essential board', kind: 'essential', kva: 0, puts: [], order: 1e6 };
    mine.forEach((l, i) => {
      const normal = normalOf(l), ess = !near(l.essentialKva);
      const parts = near(normal) || room.duty < 2 || !(cap > 0) ? 1 : Math.min(MAX_PARTS, Math.max(1, Math.ceil(normal / (cap / 2) - 1e-6)));
      const place: LaPanelLine = parts > 1 ? { parts } : {};
      lines[l.id] = place;
      const weights = partShares(l, parts).map((s) => partWeights(l, s));
      for (let p = 0; p < parts; p++) {
        if (!near(normal)) {
          if (l.kind === 'services' && normal < cap * SMALL) { common.kva += normal * weights[p].normal; common.puts.push({ line: l.id, part: p }); common.order = Math.max(common.order, i); }
          else blocks.push({ name: parts > 1 ? `${l.name} ${p + 1}` : l.name, kind: 'lv', kva: normal * weights[p].normal, puts: [{ line: l.id, part: p }], order: i + p / 100 });
        }
        if (ess) { essential.kva += (l.diversifiedKva - normal) * weights[p].essential; essential.puts.push({ line: l.id, part: p }); }
      }
    });
    if (common.puts.length === 1) common.name = mine.find((l) => l.id === common.puts[0].line)!.name;
    if (common.puts.length) blocks.push(common);
    if (essential.puts.length) blocks.push(essential);
    const load = Array.from({ length: room.duty }, () => 0), on = load.map(() => [] as Block[]);
    for (const b of [...blocks].sort((p, q) => q.kva - p.kva || p.order - q.order)) {
      const i = load.indexOf(Math.min(...load));
      load[i] += b.kva; on[i].push(b);
    }
    let n = 0;
    on.forEach((bs, section) => bs.sort((p, q) => p.order - q.order).forEach((b) => {
      const id = b.kind === 'essential' ? `ESMDB-${ss + 1}` : `LVP-${ss + 1}.${++n}`;
      panels.push({ id, ss, section, name: b.name, kind: b.kind });
      for (const p of b.puts) {
        const key = b.kind === 'essential' ? 'essential' : 'normal';
        const list = [...(lines[p.line][key] ?? [])];
        list[p.part] = id;
        lines[p.line] = { ...lines[p.line], [key]: list };
      }
    }));
  });
  return { panels, lines };
}

const worst = (xs: LvState[]): LvState => (xs.includes('bad') ? 'bad' : xs.includes('warn') ? 'warn' : 'ok');
const loadState = (v: number): LvState => (v > 1.0005 ? 'bad' : v >= 0.95 ? 'warn' : 'ok');

/** Stage 4 as shown and as made on the SLD. Undefined while stage 3 has no substations. */
export function lvStage(a: LoadAssessment, r: LaResult): LvStage | undefined {
  const x = ssStage(a, r);
  if (!x.tx || !x.rooms.length || !x.lines.length) return undefined;
  const st = a.lvStage ?? {};
  const suggested = !st.panels;
  const plan = st.panels ? { panels: st.panels, lines: st.lines ?? {} } : suggestPanels(a, x);
  const voltage = a.supply.voltage || 400, txKva = x.tx.kva, loadingPct = x.loadingPct;
  const factor = (a.supply.coincidence || 1) * (1 + (a.supply.sparePct || 0) / 100);
  // A panel on a substation or section that is no longer there is left out (and back when it is).
  const valid = plan.panels.filter((p) => p.section < (x.rooms[p.ss]?.duty ?? 0));
  const byId = new Map(valid.map((p) => [p.id, p]));

  const lines: LvLine[] = linesOf(a, x).map((l) => {
    const place = plan.lines[l.id] ?? {}, count = Math.min(MAX_PARTS, Math.max(1, Math.round(place.parts ?? 1)));
    const shares = partShares(l, count), lifeAll = lifeOf(l), normalAll = normalOf(l);
    const on = (id: string | null | undefined, kind: LaPanel['kind']) => { const p = id ? byId.get(id) : undefined; return p && p.ss === l.ss && p.kind === kind ? p.id : undefined; };
    const parts = Array.from({ length: count }, (_, i): LvPart => {
      const w = partWeights(l, shares[i]), life = lifeAll * w.life, normalKva = normalAll * w.normal, essentialKva = l.essentialKva * w.essential;
      const normal = near(normalKva) ? undefined : on(place.normal?.[i], 'lv'), essential = near(essentialKva) ? undefined : on(place.essential?.[i], 'essential');
      return {
        line: l.id, index: i, ref: count > 1 ? `${l.no}${String.fromCharCode(97 + i)}` : String(l.no), diversifiedKva: normalKva + essentialKva - life, shares: shares[i],
        normalKva: near(normalKva) ? 0 : normalKva, essentialKva: near(essentialKva) ? 0 : essentialKva, lifeKva: life, normal, essential,
        openKva: (normal || near(normalKva) ? 0 : normalKva) + (essential || near(essentialKva) ? 0 : essentialKva)
      };
    });
    return { ...l, parts, remarks: st.remarks?.[l.id] ?? '' };
  });

  const allParts = lines.flatMap((l) => l.parts);
  const panels = valid.map((p): LvPanel => {
    const n = allParts.filter((q) => q.normal === p.id), e = allParts.filter((q) => q.essential === p.id);
    const essentialKva = e.reduce((s, q) => s + q.essentialKva, 0);
    const normalKva = n.reduce((s, q) => s + q.normalKva, 0), designKva = normalKva + essentialKva;
    const diversifiedKva = designKva - e.reduce((s, q) => s + q.lifeKva, 0);
    const designA = ampsOf(designKva, voltage), own = panelIncomerA(designA);
    const incomer = p.incomerA ?? own, loading = incomer ? designA / incomer : 0;
    const over = !incomer && designA > 0;
    return {
      ...p, main: mainId(p.ss, p.section), lines: new Set([...n, ...e]).size, diversifiedKva, designKva, designA, essentialKva, incomer, busbarA: incomer,
      override: p.incomerA !== undefined && p.incomerA !== own, loading, state: over ? 'bad' : loading > 1.0005 ? 'bad' : 'ok',
      note: over ? `above ${STANDARD_BREAKER_A[STANDARD_BREAKER_A.length - 1].toLocaleString('en-US')} A: divide it` : p.kind === 'essential' ? '+ generator (ATS)' : designKva > 0 ? 'of the incomer' : 'no load yet'
    };
  });

  const ownMain = standardA(ampsOf(txKva, voltage));
  const subs = x.rooms.map((room, ss): LvSubstation => {
    const mains = Array.from({ length: room.duty }, (_, section): LvMain => {
      const id = mainId(ss, section), typed = st.mains?.[id], ps = panels.filter((p) => p.ss === ss && p.section === section);
      const diversifiedKva = ps.reduce((s, p) => s + p.diversifiedKva, 0), designKva = diversifiedKva * factor;
      const loading = designKva / ((txKva * loadingPct) / 100), incomer = typed?.incomerA ?? ownMain, bad = ps.find((p) => p.state === 'bad');
      return {
        id, tx: txId(ss, section), ss, section, name: typed?.name || `Main LV panel${room.duty > 1 ? `, section ${letterOf(section)}` : ''}`,
        panels: ps, lines: ps.reduce((s, p) => s + p.lines, 0), diversifiedKva, designKva, designA: ampsOf(designKva, voltage), essentialKva: ps.reduce((s, p) => s + p.essentialKva, 0),
        incomer, busbarA: incomer, override: typed?.incomerA !== undefined && typed.incomerA !== ownMain, loading,
        state: worst([loadState(loading), incomer && incomer < ampsOf(designKva, voltage) ? 'bad' : 'ok', bad ? 'bad' : 'ok']),
        note: loading > 1.0005 ? `over ${txId(ss, section)} at ${+loadingPct.toFixed(1)} %` : bad ? `${bad.id} over its incomer` : incomer && incomer < ampsOf(designKva, voltage) ? 'over its incomer' : `of ${txId(ss, section)} at ${+loadingPct.toFixed(1)} %`
      };
    });
    const mine = lines.filter((l) => l.ss === ss), parts = mine.flatMap((l) => l.parts), openKva = parts.reduce((s, p) => s + p.openKva, 0);
    const badMain = mains.find((m) => m.state === 'bad');
    const key = String(ss), stA = st.standbyA?.[key];
    return {
      ref: room.ref, name: room.name, duty: room.duty, units: room.units, mains, lines: mine, lineCount: parts.length,
      ...(room.units > room.duty ? { standby: { id: `TX-${ss + 1}S`, kva: txKva, ratingA: stA ?? ownMain, override: stA !== undefined && stA !== ownMain } } : {}),
      diversifiedKva: room.diversifiedKva, designKva: room.mdKva, normalKva: parts.reduce((s, p) => s + p.normalKva, 0), essentialKva: room.essentialKva, openKva, loading: room.loading,
      state: worst([loadState(room.loading), badMain ? 'bad' : 'ok', near(openKva) ? 'ok' : 'warn']),
      note: badMain ? (badMain.panels.some((p) => p.state === 'bad') && badMain.loading <= 1.0005 ? badMain.note : `${badMain.id} overloaded`) : near(openKva) ? '✓ all placed' : `${openKva.toLocaleString('en-US', { minimumFractionDigits: 1, maximumFractionDigits: 1 })} kVA not placed`
    };
  });
  const sum = (f: (s: LvSubstation) => number) => subs.reduce((t, s) => t + f(s), 0);
  const designKva = sum((s) => s.designKva);
  const opt = x.options.find((o) => o.count === x.active);
  return {
    ss: x, txKva, loadingPct, voltage, factor, subs, lines, panels, mains: subs.flatMap((s) => s.mains), suggested,
    diversifiedKva: sum((s) => s.diversifiedKva), designKva, normalKva: sum((s) => s.normalKva), essentialKva: sum((s) => s.essentialKva), openKva: sum((s) => s.openKva),
    matches: near(designKva - x.mdKva), faultKa: opt?.faultKa ?? 0
  };
}

// ---- Changes ----

/** The assessment with the panels and places in use written down, so that a change starts from what is shown. */
export function kept(a: LoadAssessment, x: LvStage): LoadAssessment {
  return a.lvStage?.panels ? a : { ...a, lvStage: { ...a.lvStage, ...suggestPanels(a, x.ss) } };
}
const patchStage = (a: LoadAssessment, p: Partial<NonNullable<LoadAssessment['lvStage']>>): LoadAssessment => ({ ...a, lvStage: { ...a.lvStage, ...p } });

const without = <T,>(o: Record<string, T> | undefined, k: string): Record<string, T> => { const { [k]: _gone, ...rest } = o ?? {}; return rest; };

export function setMain(a: LoadAssessment, id: string, p: { name?: string; incomerA?: number }): LoadAssessment {
  const { name, incomerA } = { ...a.lvStage?.mains?.[id], ...p };
  const next = { ...(name ? { name } : {}), ...(incomerA ? { incomerA } : {}) };
  return patchStage(a, { mains: Object.keys(next).length ? { ...a.lvStage?.mains, [id]: next } : without(a.lvStage?.mains, id) });
}
export const setStandbyA = (a: LoadAssessment, ss: number, ratingA: number | undefined): LoadAssessment =>
  patchStage(a, { standbyA: ratingA ? { ...a.lvStage?.standbyA, [ss]: ratingA } : without(a.lvStage?.standbyA, String(ss)) });
export const setLineRemark = (a: LoadAssessment, line: string, v: string): LoadAssessment =>
  patchStage(a, { remarks: v ? { ...a.lvStage?.remarks, [line]: v } : without(a.lvStage?.remarks, line) });

function nextPanelId(panels: LaPanel[], ss: number, kind: LaPanel['kind']): string {
  const used = new Set(panels.map((p) => p.id));
  if (kind === 'essential' && !used.has(`ESMDB-${ss + 1}`)) return `ESMDB-${ss + 1}`;
  const base = kind === 'essential' ? `ESMDB-${ss + 1}.` : `LVP-${ss + 1}.`;
  let n = kind === 'essential' ? 2 : 1;
  while (used.has(`${base}${n}`)) n++;
  return `${base}${n}`;
}
/** A new LV panel: in the first substation with load still to place, else the first; on its least loaded section. */
export function addPanel(a: LoadAssessment, x: LvStage): { a: LoadAssessment; id: string } {
  const b = kept(a, x), panels = b.lvStage!.panels!;
  const ss = Math.max(0, x.subs.findIndex((s) => !near(s.openKva)));
  const main = x.subs[ss].mains.reduce((m, y) => (y.designKva < m.designKva ? y : m));
  const id = nextPanelId(panels, ss, 'lv');
  return { a: patchStage(b, { panels: [...panels, { id, ss, section: main.section, name: 'New panel', kind: 'lv' }] }), id };
}
/** Its lines are then not placed. */
export function removePanel(a: LoadAssessment, x: LvStage, id: string): LoadAssessment {
  const b = kept(a, x);
  const off = (xs?: (string | null)[]) => xs?.map((y) => (y === id ? null : y));
  return patchStage(b, {
    panels: b.lvStage!.panels!.filter((p) => p.id !== id),
    lines: Object.fromEntries(Object.entries(b.lvStage!.lines ?? {}).map(([k, l]) => [k, { ...l, ...(l.normal ? { normal: off(l.normal) } : {}), ...(l.essential ? { essential: off(l.essential) } : {}) }]))
  });
}
/** Name, incomer (undefined: the app's), type or the section that feeds it. Another type or substation gives it the
 * reference of its new place; its lines then have to be placed again. */
export function setPanel(a: LoadAssessment, x: LvStage, id: string, p: { name?: string; incomerA?: number | undefined; kind?: LaPanel['kind']; main?: string }): LoadAssessment {
  const b = kept(a, x), panels = b.lvStage!.panels!, cur = panels.find((y) => y.id === id);
  if (!cur) return a;
  const main = p.main ? x.mains.find((m) => m.id === p.main) : undefined;
  const next: LaPanel = { ...cur, ...(p.name ? { name: p.name } : {}), ...(p.kind ? { kind: p.kind } : {}), ...(main ? { ss: main.ss, section: main.section } : {}) };
  if ('incomerA' in p) { if (p.incomerA) next.incomerA = p.incomerA; else delete next.incomerA; }
  if (next.kind === cur.kind && next.ss === cur.ss) return patchStage(b, { panels: panels.map((y) => (y === cur ? next : y)) });
  next.id = nextPanelId(panels, next.ss, next.kind);
  const c = removePanel(b, x, id);
  return patchStage(c, { panels: panels.map((y) => (y === cur ? next : y)) });
}
/** Places a part's normal or essential load on a panel ('' takes it off). */
export function placePart(a: LoadAssessment, x: LvStage, part: LvPart, which: 'normal' | 'essential', panel: string): LoadAssessment {
  const b = kept(a, x), l = b.lvStage!.lines?.[part.line] ?? {}, count = x.lines.find((y) => y.id === part.line)?.parts.length ?? 1;
  const list = Array.from({ length: count }, (_, i) => (i === part.index ? panel || null : l[which]?.[i] ?? null));
  return patchStage(b, { lines: { ...b.lvStage!.lines, [part.line]: { ...l, [which]: list } } });
}
/** Divides a line into equal parts; a new part starts on the panel of the last one. */
export function setParts(a: LoadAssessment, x: LvStage, line: string, n: number): LoadAssessment {
  const count = Math.min(MAX_PARTS, Math.max(1, Math.round(n)));
  const b = kept(a, x), l = b.lvStage!.lines?.[line] ?? {};
  const resize = (xs?: (string | null)[]) => (xs?.length ? Array.from({ length: count }, (_, i) => (i < xs.length ? xs[i] ?? null : xs[xs.length - 1] ?? null)) : undefined);
  const normal = resize(l.normal), essential = resize(l.essential);
  return patchStage(b, { lines: { ...b.lvStage!.lines, [line]: { ...(count > 1 ? { parts: count } : {}), ...(normal ? { normal } : {}), ...(essential ? { essential } : {}) } } });
}
/** Back to the app's suggestion: the panels and places typed go; names and incomers of the main boards and the remarks stay. */
export function suggestAgain(a: LoadAssessment): LoadAssessment {
  const { panels: _p, lines: _l, ...rest } = a.lvStage ?? {};
  return { ...a, lvStage: rest };
}
