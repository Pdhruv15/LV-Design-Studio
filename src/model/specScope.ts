import { loadTypeOf } from '../calc/summary';
import { boardsOnGenerator, generatorBoards } from './generatorSets';
import { sizeUps } from '../calc/ups';
import { mvPlan } from '../diagram/mvArrangement';
import { lvSupplied, type Project } from '../types';
import type { SpecDoc, SpecSection } from './specDoc';
import { usedIds } from './specRefs';
import { num, transformersOf } from './specEquipment';
import { equipmentIn, starterSpec, type SpecScopeKey } from './specStarter';
import { txTags } from './transformers';

/** Checks whether the specification's included sections match the equipment in the project, and applies chosen
 * additions, ticks and unticks without deleting or editing any wording. */

export type MatchKey = SpecScopeKey | 'containment';
export interface MatchRow { key: MatchKey; action: 'add' | 'tick' | 'untick'; sectionId?: string; title: string; found: string; what: string }

// Starter order of the matchable equipment kinds; add/tick rows and untick rows follow this order.
const ORDER: MatchKey[] = ['mv', 'transformers', 'generators', 'ups', 'pv', 'pfc', 'mcc', 'busbar', 'containment'];
const SCOPE_KEYS: SpecScopeKey[] = ['mv', 'transformers', 'generators', 'ups', 'pv', 'pfc', 'mcc', 'busbar'];
const KEY_SET = new Set<string>(ORDER);

const TITLE_RE: Record<MatchKey, RegExp> = {
  mv: /\b((mv|medium[- ]voltage)(?! (power )?cables?\b)|rmus?|ring main units?)\b/i,
  transformers: /(?<!\b(?:current|voltage|instrument|potential|metering)[\s-]+)\btransformers?\b/i,
  generators: /\b(generators?|generating sets?|gensets?)\b/i,
  ups: /\b(ups|uninterruptible)\b/i,
  pv: /\b(solar|pv|photovoltaics?)\b/i,
  pfc: /\b(power factor|a?pfc|capacitor banks?|capacitors)\b/i,
  mcc: /\b(motor control cent(?:re|er)s?|e?mccs?)\b/i,
  busbar: /\b(busbars?|bus ?ducts?|bus ?ways?)\b/i,
  containment: /\b(containment|cable trays?|cable ladders?|cable management|cable trunking|cable baskets?|trays?)\b/i
};

// Subjects every project has: a title that also names one (“LV switchboards and motor control centres”) is never offered for unticking.
const ALWAYS_RE = /\b((?<!(mv|medium[- ]voltage) )switchboards?|(distribution|panel) ?boards?|cables|wiring|earthing|lightning|lighting|testing|commissioning)\b/i;

const ABSENT: Record<MatchKey, string> = {
  transformers: 'No transformers',
  mcc: 'No motor control centre',
  pv: 'No solar PV',
  generators: 'No standby generator',
  ups: 'No UPS',
  pfc: 'No capacitor bank',
  busbar: 'No busbar trunking',
  mv: 'No MV switchgear',
  containment: 'No cable tray routes'
};

const hasEquipment = (p: Project): Record<MatchKey, boolean> => ({
  ...equipmentIn(p),
  containment: !!(p.trays?.routes.length || p.feeders.some((f) => f.trayRoute?.trim()))
});

/** Keys covered by a section: an appendix never counts; a section with a scopeKey covers only that key. */
function coveredKeys(sec: SpecSection): MatchKey[] {
  if (sec.appendix) return [];
  if (sec.scopeKey) return KEY_SET.has(sec.scopeKey) ? [sec.scopeKey as MatchKey] : [];
  return ORDER.filter((k) => TITLE_RE[k].test(sec.title));
}

const withRating = (label: string, rating?: string): string => (rating ? `${label}, ${rating}` : label);
const joinItems = (items: string[]): string => {
  const clean = items.map((s) => s.trim()).filter(Boolean);
  if (clean.length <= 3) return clean.join('; ');
  return [...clean.slice(0, 3), `and ${clean.length - 3} more`].join('; ');
};

/** Short list of the equipment of this kind found in the project, at most three items then "and N more". */
function foundText(p: Project, key: SpecScopeKey): string {
  switch (key) {
    case 'transformers': {
      const tags = txTags(p);
      return joinItems(transformersOf(p).map((x) => {
        const kva = num(x.tx.sourceKva, 'kVA');
        if (x.inLine) return withRating(x.boardId ? `In line to ${x.boardId}` : 'In-line transformer', kva);
        const tag = (x.boardId && tags.get(x.boardId)) ?? x.boardId ?? 'Transformer';
        return withRating(tag, x.units > 1 && kva ? `${x.units} × ${kva}` : kva);
      }));
    }
    case 'mcc':
      return joinItems(p.boards.filter((b) => b.kind === 'MCC' || b.kind === 'EMCC').map((b) => withRating(b.id, num(b.ratedCurrentA, 'A'))));
    case 'pv': {
      const items = [
        ...p.feeders.filter((f) => loadTypeOf(f) === 'pv').map((f) => `Circuit ${f.name?.trim() || f.id}${f.boardId ? ` on ${f.boardId}` : ''}`),
        ...p.boards.filter((b) => b.supply?.kind === 'pv').map((b) => withRating(b.id, num(b.supply?.ratedKva, 'kVA'))),
        ...(p.mvSources ?? []).filter((s) => s.kind === 'pv').map((s) => withRating(s.name?.trim() || s.id, num(s.kva, 'kVA')))
      ];
      return items.length ? joinItems(items) : 'PV array';
    }
    case 'generators': {
      const items = [
        ...generatorBoards(p).map((b) => withRating(boardsOnGenerator(p, b).map((x) => x.id).join(', '), num(b.standby!.kva, 'kVA'))),
        ...p.boards.filter((b) => !b.standby && !b.upstreamId && lvSupplied(b) && b.supply?.kind === 'generator').map((b) => withRating(b.id, num(b.supply?.ratedKva, 'kVA'))),
        ...(p.mvSources ?? []).filter((s) => s.kind === 'generator').map((s) => {
          const kva = num(s.kva, 'kVA');
          return withRating(s.name?.trim() || s.id, s.units && s.units > 1 && kva ? `${s.units} × ${kva}` : kva);
        })
      ];
      return joinItems(items);
    }
    case 'ups': {
      // Match specEquipment deduplication: a system on a board that already carries upsKva is that board's UPS.
      const upsBoards = p.boards.filter((b) => b.kind === 'UPS' || b.upsKva);
      const rated = new Set(upsBoards.filter((b) => b.upsKva).map((b) => b.id));
      const systems = (p.upsSystems ?? []).filter((s) => !(s.boardId && rated.has(s.boardId)));
      const sized = new Set(systems.map((s) => s.boardId));
      const items = [
        ...upsBoards.filter((b) => !sized.has(b.id)).map((b) => withRating(b.id, num(b.upsKva, 'kVA'))),
        ...systems.map((s) => withRating(s.name?.trim() || s.boardId || s.id, num(sizeUps(p, s).upsKva, 'kVA')))
      ];
      return joinItems(items);
    }
    case 'pfc':
      return joinItems(p.feeders.filter((f) => f.loadType === 'capacitor').map((f) => withRating(f.name?.trim() || f.id, num(f.kvar, 'kvar'))));
    case 'busbar':
      return joinItems([
        ...p.feeders.filter((f) => f.busduct).map((f) => f.name?.trim() || f.id),
        ...(p.busRisers ?? []).map((r) => r.name?.trim() || r.id)
      ]);
    case 'mv': {
      const rmus = [...new Set(mvPlan(p).rings.flatMap((r) => r.items).filter((it) => it.kind === 'rmu').map((it) => it.name.trim()).filter(Boolean))];
      if (rmus.length) return joinItems(rmus);
      const items: string[] = [];
      if ((p.gridSources ?? []).some((g) => g.mvSwbKa)) items.push('MV switchboard');
      for (const s of p.mvSources ?? []) { const label = s.name?.trim() || s.id; if (label) items.push(label); }
      return items.length ? joinItems(items) : 'MV switchboard';
    }
  }
}

function findInDoc(sections: SpecSection[], st: SpecSection): number {
  if (st.scopeKey) {
    const byKey = sections.findIndex((s) => !s.appendix && s.scopeKey === st.scopeKey);
    if (byKey >= 0) return byKey;
  }
  const low = st.title.trim().toLowerCase();
  return sections.findIndex((s) => !s.appendix && s.title.trim().toLowerCase() === low);
}

/** Where a starter section goes in `sections`, following the starter order and always before the first appendix. */
function insertIndex(sections: SpecSection[], starter: SpecSection[], starterIndex: number): number {
  const firstApp = sections.findIndex((s) => s.appendix);
  const limit = firstApp < 0 ? sections.length : firstApp;
  for (let i = starterIndex - 1; i >= 0; i--) {
    const at = findInDoc(sections, starter[i]);
    if (at >= 0) return Math.min(at + 1, limit);
  }
  for (let i = starterIndex + 1; i < starter.length; i++) {
    const at = findInDoc(sections, starter[i]);
    if (at >= 0) return Math.min(at, limit);
  }
  let lastNum = -1;
  for (let i = 0; i < limit; i++) if (!sections[i].appendix) lastNum = i;
  return lastNum + 1;
}

/** Allocates section and clause ids unused in both the current document and all issued revisions. */
function idAllocator(doc: SpecDoc): (prefix: 'S' | 'C') => string {
  const used = usedIds(doc);
  for (const r of doc.revisions ?? []) {
    for (const s of r.sections) {
      used.add(s.id);
      for (const l of s.lines) used.add(l.id);
    }
  }
  const n = { S: 1, C: 1 };
  return (prefix) => {
    while (used.has(`${prefix}${n[prefix]}`)) n[prefix]++;
    const id = `${prefix}${n[prefix]++}`;
    used.add(id);
    return id;
  };
}

/** Compares the specification's sections against the equipment in the project. */
export function matchProject(doc: SpecDoc, p: Project): MatchRow[] {
  const has = hasEquipment(p);
  const covered = new Map(doc.sections.map((s) => [s.id, coveredKeys(s)]));
  let starter: SpecSection[] | undefined;
  const getStarter = () => (starter ??= starterSpec(p).sections);

  const addOrTick: MatchRow[] = [];
  for (const key of SCOPE_KEYS) {
    if (!has[key]) continue;
    if (doc.sections.some((s) => s.included && covered.get(s.id)!.includes(key))) continue;
    const unticked = doc.sections.find((s) => !s.included && !s.appendix && s.scopeKey === key)
      ?? doc.sections.find((s) => !s.included && covered.get(s.id)!.includes(key));
    if (unticked) {
      addOrTick.push({ key, action: 'tick', sectionId: unticked.id, title: unticked.title, found: foundText(p, key), what: 'Ticks the section; its wording stays' });
    } else {
      const stList = getStarter();
      const si = stList.findIndex((s) => s.scopeKey === key);
      if (si < 0) continue;
      const at = insertIndex(doc.sections, stList, si);
      const what = at === 0 ? 'Adds the section first' : `Adds the section after ${doc.sections[at - 1].title}`;
      addOrTick.push({ key, action: 'add', title: stList[si].title, found: foundText(p, key), what });
    }
  }

  const untick: MatchRow[] = [];
  for (const s of doc.sections) {
    if (!s.included || s.appendix || (!s.scopeKey && ALWAYS_RE.test(s.title))) continue;
    const keys = covered.get(s.id)!;
    if (keys.length > 0 && keys.every((k) => !has[k])) {
      untick.push({ key: keys[0], action: 'untick', sectionId: s.id, title: s.title, found: keys.map((k) => ABSENT[k]).join('; '), what: 'Unticks the section; its wording stays' });
    }
  }
  untick.sort((a, b) => ORDER.indexOf(a.key) - ORDER.indexOf(b.key));
  return [...addOrTick, ...untick];
}

/** Applies the chosen match rows to `doc` without mutating it or changing any existing clause wording. */
export function applyMatch(doc: SpecDoc, p: Project, keys: Iterable<MatchKey>): { doc: SpecDoc; added: string[]; ticked: string[]; unticked: string[] } {
  const wanted = new Set(keys);
  if (!wanted.size) return { doc, added: [], ticked: [], unticked: [] };
  const rows = matchProject(doc, p).filter((r) => wanted.has(r.key));
  if (!rows.length) return { doc, added: [], ticked: [], unticked: [] };

  const added: string[] = [], ticked: string[] = [], unticked: string[] = [];
  let sections = doc.sections.slice();

  const toTick = new Set(rows.filter((r) => r.action === 'tick' && r.sectionId).map((r) => r.sectionId!));
  const toUntick = new Set(rows.filter((r) => r.action === 'untick' && r.sectionId).map((r) => r.sectionId!));
  if (toTick.size || toUntick.size) {
    sections = sections.map((s) => {
      if (toTick.has(s.id) && !s.included) { ticked.push(s.title); return { ...s, included: true }; }
      if (toUntick.has(s.id) && s.included) { unticked.push(s.title); return { ...s, included: false }; }
      return s;
    });
  }

  const toAdd = rows.filter((r) => r.action === 'add');
  if (toAdd.length) {
    const starter = starterSpec(p).sections;
    const alloc = idAllocator(doc);
    for (const row of toAdd) {
      const si = starter.findIndex((s) => s.scopeKey === row.key);
      if (si < 0) continue;
      const src = starter[si];
      const fresh: SpecSection = {
        ...src,
        id: alloc('S'),
        included: true,
        clauses: src.clauses.map((cl) => ({ ...cl, id: alloc('C') }))
      };
      sections.splice(insertIndex(sections, starter, si), 0, fresh);
      added.push(fresh.title);
    }
  }

  if (!added.length && !ticked.length && !unticked.length) return { doc, added, ticked, unticked };
  return { doc: { ...doc, sections }, added, ticked, unticked };
}
