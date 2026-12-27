import { boardVoltageV } from '../calc/boardVoltage';
import type { Board, Project } from '../types';
import { lineText, specFields, specView, withClause, withSectionIncluded, type SpecDoc, type SpecField, type SpecSection, type SpecView } from './specDoc';
import { refTarget } from './specRefs';
import { generatorsOf, mvVoltagesOf, num, transformersOf, txt, upsOf } from './specEquipment';
import { applyMatch, matchProject, type MatchKey, type MatchRow } from './specScope';
import { txTags } from './transformers';

/** Checks the specification against the project without changing it: typed values that no equipment of that kind in
 * the project has, missing project values and schedules, and sections that do not match the project's equipment. */

export type CheckKind = 'different' | 'missing' | 'reference' | 'section';
export interface CheckFix { label: string; apply: (doc: SpecDoc) => SpecDoc }
export interface CheckItem { id: string; kind: CheckKind; ref: string; sectionId?: string; clauseId?: string; found: string; typed?: string; fix?: CheckFix }

const KIND_NAME: Record<MatchKey, string> = {
  mv: 'MV switchgear',
  transformers: 'transformers',
  generators: 'generators',
  ups: 'UPS systems',
  pv: 'solar PV',
  pfc: 'power factor correction',
  mcc: 'motor control centres',
  busbar: 'busbar trunking',
  containment: 'cable containment'
};

const FIELD_RE = /\{\{\s*([a-zA-Z0-9_.-]+)\s*\}\}/g;
// Numeric units are case-sensitive so "a" or "va" never match; IP ignores case and an optional space.
const VALUE_RE = /(?<![A-Za-z0-9_.,])(?:((?:\d{1,3}(?:,\d{3})+|\d+)(?:\.\d+)?)[ \u00A0]*(kVA|MVA|kA|kV|Hz|°C|A|V)(?![A-Za-z0-9_²³·•]|\/[A-Za-zµμ°])|([Ii][Pp][ \u00A0]?[0-9Xx]{2}[A-Za-z]?)(?![A-Za-z0-9_]))/g;
const SINGLE_NUM_RE = /^((?:\d{1,3}(?:,\d{3})+|\d+)(?:\.\d+)?)[ \u00A0]*(kVA|kA|kV|Hz|°C|A|V)$/;
const SINGLE_IP_RE = /^[Ii][Pp][ \u00A0]?[0-9Xx]{2}[A-Za-z]?$/;

const BEFORE_LIMIT_RE = /\b(?:up\s+to|above|over|below|under|exceeding|more\s+than|greater\s+than|less\s+than|at\s+least|minimum(?:\s+of)?|maximum(?:\s+of)?|from|between|to|and|or)\s+$/i;
const NOT_LESS_THAN_RE = /\bnot\s+less\s+than\s+$/i;
const BEFORE_CMP_RE = /[<>≤≥]=?\s*$/;
const BEFORE_DASH_RE = /(?:(?<![A-Za-z0-9_-])(?:\d{1,3}(?:,\d{3})+|\d+)(?:\.\d+)?(?:[ \u00A0]*(?:kVA|MVA|kA|kV|Hz|°C|A|V))?|(?<![A-Za-z0-9_])[Ii][Pp][ \u00A0]?[0-9Xx]{2}[A-Za-z]?)\s*[-–—]\s*$/;
const AFTER_LIMIT_RE = /^\s+(?:and\s+above|and\s+below|or\s+more|or\s+less|and\s+over|minimum|maximum)\b/i;
const AFTER_TO_OR_RE = /^\s+(?:to|or)\s+(?:\d|[Ii][Pp][ \u00A0]?[0-9Xx]{2})/i;
const DUAL_HZ_RE = /\b(?:50|60)\s*\/\s*$/;

const RATED_RE = /\brat(?:ed|ings?)\b/i;
const BOARD_SKIP_RE = /\b(?:breakers?|mccbs?|mcbs?|acbs?|incomers?|outgoings?|circuits?|fuses?|isolators?|couplers?|transfer switch(?:es)?|ats|cts?|current transformers?|trunking|bus ?ducts?|bus ?ways?|risers?|motors?|starters?|ring main|rmus?)\b/i;
const WITHSTAND_RE = /\bwithstand\b/i;
const WITHSTAND_SKIP_RE = /\b(?:rmus?|ring main|mv|medium[- ]voltage)\b/i;
// Another part of a board (its neutral bar, its instruments) has a rating of its own, and so has a withstand for another time.
const PART_OF_RE = /\b(?:of|in|on|inside|within|beside|near|for|from|to|feeding)\s+(?:the\s+|each\s+|every\s+|a\s+|any\s+)?(?:main\s+|lv\s+)*$/i;
const PEAK_RE = /\b(?:peak|making|impulse|surge)\b/i;
const OTHER_TIME_RE = /\bfor\s+(?!1(?:\.0)?\s*(?:s|sec|second)\b)\d+(?:\.\d+)?\s*(?:s|ms|secs?|seconds?)\b/i;
const ENCLOSURE_RE = /\b(?:degrees? of protection|enclosures?|ingress)\b/i;
// The only words that may stand between a board and its own rating.
const LINK_RE = /^(?:[\s,:;()=-]|\b(?:shall|be|is|are|has|have|having|a|an|the|and|with|at|of|its|current|rated|ratings?|assembly|assemblies|enclosures?|degrees?|protection|ingress|not|less|than|short|time|withstand|continuous|normal|main|lv|low|voltage|minimum)\b)*$/i;
const SWB_TITLE_RE = /\b(?:switchboards?|distribution boards?|panel ?boards?)\b/i;
const IP_SKIP_RE = /\b(?:outdoors?|outside|wet|plant rooms?|weatherproof)\b/i;
const TX_RE = /(?<!\b(?:current|voltage|isolating|control|instrument|potential|metering|auxiliary|earthing)[\s-]+)\btransformers?\b/i;
const INSTR_TX_RE = /\b(?:current|voltage|isolating|control|instrument|potential|metering|auxiliary|earthing)[\s-]+transformers?\b/i;
const GEN_RE = /\b(?:generators?|generating sets?|gensets?)\b/i;
const UPS_RE = /\b(?:ups|uninterruptible)\b/i;
const LOAD_SKIP_RE = /\b(?:loads?|loading|demands?)\b/i;
const OTHER_SEC_RE = /\b(?:switchboards?|distribution boards?|panel ?boards?|cables?|wiring|earthing|lightning|lighting|testing|commissioning|mv|medium[- ]voltage|rmus?|solar|pv|capacitor|power factor|motor control|mccs?|busbar|trunking|containment)\b/i;
const LV_VOLT_RE = /\b(?:system|nominal|supply) voltage\b|\b(?:the|a|v|lv|phase|mains|power|incoming|electrical|electricity)\s+supply\b(?!\s+side)|\bsupply\s*(?:is|shall be|:)/i;
const LV_VOLT_SKIP_RE = /\b(?:dc|controls?|coils?|batter(?:y|ies)|tests?|testing|insulat\w*|megger|impulse|extra[- ]low|cables?|surge|rated|ratings?|mats?|alternators?)\b/i;
// The value has to be the ambient temperature itself: “ambient temperature of 45 °C” or “45 °C ambient”.
const AMBIENT_BEFORE_RE = /\bambient(?:\s+air)?(?:\s+temperatures?)?(?:\s+(?:of|is|shall be|at))?\s*:?\s*$/i;
const AMBIENT_AFTER_RE = /^\s*\(?ambient\b/i;
const AMBIENT_SKIP_RE = /\b(?:ground|soil|cables?|batter(?:y|ies)|storage|conductors?|average|mean|rise|indoors?|rooms?|ups|luminaires?|led|lamps?|reference)\b/i;
const MV_VOLT_RE = /\b(?:system voltage|nominal voltage)\b/i;
const MV_VOLT_SKIP_RE = /\b(?:rated|impulse|tests?|testing)\b/i;
const ABBREV_RE = /\b(?:e\.g|i\.e|approx|no|fig|ref|min|max|vs|drg|etc)$/i;

const escapeRe = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const normIp = (s: string) => s.replace(/\s+/g, '').toUpperCase();
const close = (a: number, b: number, tol = 1e-6) => Math.abs(a - b) <= tol;

interface Seg { plain: boolean; text: string; origStart: number; origEnd: number; dispStart: number; dispEnd: number }

/** Splits a clause's original text into plain and field segments, tracking both original and rendered offsets. */
function segmentsOf(orig: string, fields: Map<string, SpecField>): { segs: Seg[]; display: string } {
  const segs: Seg[] = [];
  let at = 0, disp = 0;
  for (const m of orig.matchAll(FIELD_RE)) {
    const idx = m.index!;
    if (idx > at) {
      const text = orig.slice(at, idx);
      segs.push({ plain: true, text, origStart: at, origEnd: idx, dispStart: disp, dispEnd: disp + text.length });
      disp += text.length;
    }
    const text = fields.get(m[1])?.value ?? '';
    segs.push({ plain: false, text, origStart: idx, origEnd: idx + m[0].length, dispStart: disp, dispEnd: disp + text.length });
    disp += text.length;
    at = idx + m[0].length;
  }
  if (at < orig.length) {
    const text = orig.slice(at);
    segs.push({ plain: true, text, origStart: at, origEnd: orig.length, dispStart: disp, dispEnd: disp + text.length });
  }
  return { segs, display: segs.map((s) => s.text).join('') };
}

/** Bounds of the sentence in `text` that holds `pos`, keeping decimal points and common abbreviations intact. */
function sentenceBounds(text: string, pos: number): [number, number] {
  const isBreak = (i: number): boolean => {
    const ch = text[i];
    if (ch === '\n' || ch === '!' || ch === '?') return true;
    if (ch !== '.') return false;
    if (i > 0 && i + 1 < text.length && /\d/.test(text[i - 1]) && /\d/.test(text[i + 1])) return false;
    if (i + 1 < text.length && !/\s/.test(text[i + 1])) return false;
    return !ABBREV_RE.test(text.slice(Math.max(0, i - 10), i));
  };
  let start = 0;
  for (let i = pos - 1; i >= 0; i--) {
    if (isBreak(i)) { start = i + 1; break; }
  }
  let end = text.length;
  for (let i = pos; i < text.length; i++) {
    if (isBreak(i)) { end = i; break; }
  }
  return [start, end];
}

function afterDashSameUnit(after: string, unit: string): boolean {
  if (unit === 'IP') return /^\s*[-–—]\s*[Ii][Pp][ \u00A0]?[0-9Xx]{2}/.test(after);
  const compat = unit === 'kVA' || unit === 'MVA' ? '(?:kVA|MVA)' : escapeRe(unit);
  return new RegExp(`^\\s*[-–—]\\s*(?:\\d{1,3}(?:,\\d{3})+|\\d+)(?:\\.\\d+)?[ \\u00A0]*${compat}(?![A-Za-z0-9_²³·•])`).test(after);
}

function isLimitOrRange(before: string, after: string, unit: string, allowNotLessThan: boolean): boolean {
  if (BEFORE_CMP_RE.test(before) || BEFORE_DASH_RE.test(before)) return true;
  if (BEFORE_LIMIT_RE.test(before)) {
    if (!(allowNotLessThan && NOT_LESS_THAN_RE.test(before))) return true;
  }
  if (AFTER_LIMIT_RE.test(after) || AFTER_TO_OR_RE.test(after) || afterDashSameUnit(after, unit)) return true;
  return false;
}

/** Whether the value at `start`–`end` of a sentence is the board's own: “switchboard shall be rated 1,600 A”, “1,600 A main board”. */
function ofBoard(sent: string, start: number, end: number, boardRe: RegExp): boolean {
  for (const m of sent.matchAll(boardRe)) {
    const at = m.index!, to = at + m[0].length;
    if (to <= start && !PART_OF_RE.test(sent.slice(0, at)) && LINK_RE.test(sent.slice(to, start))) return true;
    if (at >= end && LINK_RE.test(sent.slice(end, at))) return true;
  }
  return false;
}

/** Names one to three items, or the first and "N others" when there are more. */
function describe(items: { label: string; text: string }[]): string {
  if (items.length === 1) return `${items[0].label} is ${items[0].text}`;
  if (items.length === 2) return `${items[0].label} is ${items[0].text} and ${items[1].label} is ${items[1].text}`;
  if (items.length === 3) return `${items[0].label} is ${items[0].text}, ${items[1].label} is ${items[1].text} and ${items[2].label} is ${items[2].text}`;
  return `${items[0].label} is ${items[0].text} and ${items.length - 1} others`;
}

/** Which single equipment kind (transformers, generators or UPS) a section covers on its own, if any. */
function sectionKindOnly(sec: SpecSection): 'transformers' | 'generators' | 'ups' | undefined {
  if (sec.scopeKey) return sec.scopeKey === 'transformers' || sec.scopeKey === 'generators' || sec.scopeKey === 'ups' ? sec.scopeKey : undefined;
  if (OTHER_SEC_RE.test(sec.title)) return undefined;
  const hits = [TX_RE.test(sec.title) ? 'transformers' : undefined, GEN_RE.test(sec.title) ? 'generators' : undefined, UPS_RE.test(sec.title) ? 'ups' : undefined].filter((x): x is 'transformers' | 'generators' | 'ups' => !!x);
  return hits.length === 1 ? hits[0] : undefined;
}

function makeFix(
  fieldKey: string,
  ruleUnit: string,
  fields: Map<string, SpecField>,
  inSet: (v: number | string) => boolean,
  secId: string,
  clId: string,
  origText: string,
  origStart: number,
  origEnd: number
): CheckFix | undefined {
  const f = fields.get(fieldKey);
  if (!f?.value) return undefined;
  const val = f.value.trim();
  if (ruleUnit === 'IP') {
    if (!SINGLE_IP_RE.test(val) || !inSet(normIp(val))) return undefined;
  } else {
    const m = SINGLE_NUM_RE.exec(val);
    if (!m || m[2] !== ruleUnit) return undefined;
    const n = Number(m[1].replace(/,/g, ''));
    if (!Number.isFinite(n) || !inSet(n)) return undefined;
  }
  return {
    label: `Use ${f.label}`,
    apply: (curDoc: SpecDoc): SpecDoc => {
      const curCl = curDoc.sections.find((s) => s.id === secId)?.clauses.find((c) => c.id === clId);
      if (!curCl || curCl.text !== origText) return curDoc;
      return withClause(curDoc, secId, clId, { text: `${origText.slice(0, origStart)}{{${fieldKey}}}${origText.slice(origEnd)}` });
    }
  };
}

/** Checks the specification against the project: typed values that differ from the project, missing values and
 * schedules, and sections to add, tick or untick. Does not modify the input. */
export function specCheck(doc: SpecDoc, p: Project, view?: SpecView, rows?: MatchRow[]): CheckItem[] {
  const v = view ?? specView(doc, p);
  const matchRows = rows ?? matchProject(doc, p);
  const fields = new Map(specFields(p, doc).map((f) => [f.key, f]));
  const secById = new Map(doc.sections.map((s) => [s.id, s]));
  const blockNoById = new Map(v.blocks.map((b) => [b.id, b.no]));

  // Project data for rules 1 to 10, reusing specEquipment helpers so ratings are never worked out twice.
  const orderedBoards: Board[] = [...p.boards.filter((b) => !b.upstreamId), ...p.boards.filter((b) => b.upstreamId)];
  const boardIds = p.boards.map((b) => b.id.trim()).filter((id) => id.length >= 2);
  const boardRe = new RegExp(`(?<![A-Za-z0-9])(?:switchboards?|main boards?|distribution boards?${boardIds.map((id) => `|${escapeRe(id)}`).join('')})(?![A-Za-z0-9])`, 'gi');

  const ratedBoards = orderedBoards.filter((b) => b.ratedCurrentA !== undefined && Number.isFinite(b.ratedCurrentA) && b.ratedCurrentA > 0);
  const ratedBoardNums = ratedBoards.map((b) => b.ratedCurrentA!);
  const ratedBoardItems = ratedBoards.map((b) => ({ label: b.id, text: num(b.ratedCurrentA, 'A')! }));

  const icwBoards = orderedBoards.filter((b) => b.busbarIcwKa !== undefined && Number.isFinite(b.busbarIcwKa) && b.busbarIcwKa > 0);
  const icwNums = icwBoards.map((b) => b.busbarIcwKa!);
  const icwItems = icwBoards.map((b) => ({ label: b.id, text: num(b.busbarIcwKa, 'kA')! }));

  const ipBoards = orderedBoards.filter((b) => txt(b.ipRating));
  const ipSet = new Set(ipBoards.map((b) => normIp(b.ipRating!)));
  const ipItems = ipBoards.map((b) => ({ label: b.id, text: txt(b.ipRating)! }));

  const txs = transformersOf(p).filter((x) => x.tx.sourceKva !== undefined && Number.isFinite(x.tx.sourceKva) && x.tx.sourceKva > 0);
  const tags = txTags(p);
  const txNums = txs.length ? [...txs.map((x) => x.tx.sourceKva!), txs.reduce((s, x) => s + x.units * x.tx.sourceKva!, 0)] : [];
  const txItems = txs.map((x) => {
    const kva = num(x.tx.sourceKva, 'kVA')!;
    const label = x.inLine ? (x.boardId ? `In-line transformer to ${x.boardId}` : 'In-line transformer') : ((x.boardId && tags.get(x.boardId)) ?? x.boardId ?? 'Transformer');
    return { label, text: x.units > 1 ? `${x.units} × ${kva}` : kva };
  });

  const gens = generatorsOf(p).filter((g) => g.rating !== undefined && Number.isFinite(g.rating) && g.rating > 0);
  const genNums = gens.length ? [...gens.map((g) => g.rating!), gens.reduce((s, g) => s + g.units * g.rating!, 0)] : [];
  const genItems = gens.map((g) => {
    const kva = num(g.rating, 'kVA')!;
    return { label: g.label, text: g.units > 1 ? `${g.units} × ${kva}` : kva };
  });

  const upsList = upsOf(p).filter((u) => u.rating !== undefined && Number.isFinite(u.rating) && u.rating > 0);
  const upsNums = upsList.map((u) => u.rating!);
  const upsItems = upsList.map((u) => ({ label: u.label, text: num(u.rating, 'kVA')! }));

  const lvBase = p.voltageV !== undefined && Number.isFinite(p.voltageV) && p.voltageV > 0 ? p.voltageV : undefined;
  const txSecVoltages = txs.filter((x) => x.boardId).map((x) => boardVoltageV(p, x.boardId!)).filter((vv) => Number.isFinite(vv) && vv > 0);
  const lvVoltages = [...new Set([...(lvBase !== undefined ? [lvBase] : []), ...txSecVoltages])];
  const matchesLvVoltage = (val: number) => lvVoltages.some((vv) => close(val, vv) || close(val, vv / Math.sqrt(3), 1.5));

  const freqVal = p.frequencyHz !== undefined && Number.isFinite(p.frequencyHz) && p.frequencyHz > 0 ? p.frequencyHz : undefined;

  const ambientText = fields.get('project.ambient')?.value;
  const ambientMatch = ambientText ? SINGLE_NUM_RE.exec(ambientText.trim()) : undefined;
  const ambientVal = ambientMatch && ambientMatch[2] === '°C' ? Number(ambientMatch[1].replace(/,/g, '')) : undefined;

  const mvNums = mvVoltagesOf(p);
  const mvText = [...new Set(mvNums.map((kv) => num(kv, 'kV')!))].join(', ');

  // 1. Different values
  const different: CheckItem[] = [];
  for (const b of v.blocks) {
    const sec = secById.get(b.id);
    if (!sec) continue;
    const swbTitle = SWB_TITLE_RE.test(sec.title) && !WITHSTAND_SKIP_RE.test(sec.title);
    const mvSec = sec.scopeKey === 'mv' || (WITHSTAND_SKIP_RE.test(sec.title) && !/\blv\b/i.test(sec.title)); // MV switchgear has ratings of its own
    const secOnly = sectionKindOnly(sec);
    const clById = new Map(sec.clauses.map((c) => [c.id, c]));

    for (const l of b.lines) {
      if (l.kind !== 'heading' && l.kind !== 'clause' && l.kind !== 'note') continue;
      const cl = clById.get(l.id);
      if (!cl) continue;
      const { segs, display } = segmentsOf(cl.text, fields);
      const ref = l.ref || b.no;

      for (const seg of segs) {
        if (!seg.plain) continue;
        for (const m of seg.text.matchAll(VALUE_RE)) {
          const typed = m[0];
          const localStart = m.index!;
          const localEnd = localStart + typed.length;
          const origStart = seg.origStart + localStart;
          const origEnd = seg.origStart + localEnd;
          const dispStart = seg.dispStart + localStart;
          const dispEnd = seg.dispStart + localEnd;
          const [sStart, sEnd] = sentenceBounds(display, dispStart);
          const sent = display.slice(sStart, sEnd);
          const before = display.slice(sStart, dispStart);
          const after = display.slice(dispEnd, sEnd);

          const own = () => !mvSec && !WITHSTAND_SKIP_RE.test(sent) && ofBoard(sent, dispStart - sStart, dispEnd - sStart, boardRe);

          const isIp = m[3] !== undefined;
          const unit = isIp ? 'IP' : m[2];
          const rawNum = isIp ? NaN : Number(m[1].replace(/,/g, ''));
          const isMva = unit === 'MVA';
          const val = isMva ? rawNum * 1000 : rawNum;

          // Rule 2 allows "not less than"; every other rule skips all limit and range forms.
          if (isLimitOrRange(before, after, unit, unit === 'kA')) continue;

          const push = (found: string, fieldKey: string, ruleUnit: string, inSet: (x: number | string) => boolean, allowFix = true) => {
            const fix = allowFix ? makeFix(fieldKey, ruleUnit, fields, inSet, b.id, l.id, cl.text, origStart, origEnd) : undefined;
            different.push({ id: `different:${b.id}:${l.id}:${origStart}`, kind: 'different', ref, sectionId: b.id, clauseId: l.id, found, typed, ...(fix ? { fix } : {}) });
          };

          if (unit === 'A') {
            if (!ratedBoardNums.length) continue;
            if (!RATED_RE.test(sent) || BOARD_SKIP_RE.test(sent) || !own()) continue;
            if (ratedBoardNums.some((x) => close(val, x))) continue;
            push(`“${typed}” is typed. No board in the project is rated ${typed}; ${describe(ratedBoardItems)}.`, 'main.rated', 'A', (x) => ratedBoardNums.some((y) => close(x as number, y)));
          } else if (unit === 'kA') {
            if (!icwNums.length) continue;
            if (!WITHSTAND_RE.test(sent) || mvSec || WITHSTAND_SKIP_RE.test(sent) || PEAK_RE.test(sent) || OTHER_TIME_RE.test(sent)) continue;
            if (!own() && !(swbTitle && /\bshort[- ]time\b/i.test(sent))) continue;
            if (icwNums.some((x) => close(val, x))) continue;
            push(`“${typed}” is typed. No board in the project has a withstand of ${typed}; ${describe(icwItems)}.`, 'main.icw', 'kA', (x) => icwNums.some((y) => close(x as number, y)));
          } else if (unit === 'IP') {
            if (!ipSet.size) continue;
            if (IP_SKIP_RE.test(sent) || mvSec || BOARD_SKIP_RE.test(sent)) continue;
            if (!own() && !(swbTitle && ENCLOSURE_RE.test(sent))) continue;
            if (ipSet.has(normIp(typed))) continue;
            push(`“${typed}” is typed. No board in the project is ${typed}; ${describe(ipItems)}.`, 'main.ip', 'IP', (x) => ipSet.has(x as string));
          } else if (unit === 'kVA' || unit === 'MVA') {
            if (LOAD_SKIP_RE.test(sent) || /^\s+load\b/i.test(after)) continue;
            const hasTx = TX_RE.test(sent), hasGen = GEN_RE.test(sent), hasUps = UPS_RE.test(sent);
            if ((hasTx ? 1 : 0) + (hasGen ? 1 : 0) + (hasUps ? 1 : 0) >= 2) continue;
            if (hasTx || (secOnly === 'transformers' && !INSTR_TX_RE.test(sent) && !hasGen && !hasUps && RATED_RE.test(sent))) {
              if (!txNums.length || txNums.some((x) => close(val, x))) continue;
              push(`“${typed}” is typed. No transformer in the project is rated ${typed}; ${describe(txItems)}.`, 'tx.ratings', 'kVA', (x) => txNums.some((y) => close(x as number, y)), !isMva);
            } else if (hasGen || (secOnly === 'generators' && !hasTx && !hasUps && RATED_RE.test(sent))) {
              if (!genNums.length || genNums.some((x) => close(val, x))) continue;
              push(`“${typed}” is typed. No generator in the project is rated ${typed}; ${describe(genItems)}.`, 'gen.ratings', 'kVA', (x) => genNums.some((y) => close(x as number, y)), !isMva);
            } else if (hasUps || (secOnly === 'ups' && !hasTx && !hasGen && RATED_RE.test(sent))) {
              if (!upsNums.length || upsNums.some((x) => close(val, x))) continue;
              push(`“${typed}” is typed. No UPS in the project is rated ${typed}; ${describe(upsItems)}.`, 'ups.ratings', 'kVA', (x) => upsNums.some((y) => close(x as number, y)), !isMva);
            }
          } else if (unit === 'V') {
            if (!lvVoltages.length || val < 200 || val > 1000) continue;
            if (!LV_VOLT_RE.test(sent) || LV_VOLT_SKIP_RE.test(sent)) continue;
            if (matchesLvVoltage(val)) continue;
            const shownV = lvBase !== undefined ? num(lvBase, 'V')! : num(lvVoltages[0], 'V')!;
            push(`“${typed}” is typed. The project’s system voltage is ${shownV}.`, 'project.voltage', 'V', (x) => matchesLvVoltage(x as number), val >= 300);
          } else if (unit === 'Hz') {
            if (freqVal === undefined || (val !== 50 && val !== 60) || DUAL_HZ_RE.test(before)) continue;
            if (close(val, freqVal)) continue;
            push(`“${typed}” is typed. The project’s frequency is ${num(freqVal, 'Hz')}.`, 'project.frequency', 'Hz', (x) => close(x as number, freqVal));
          } else if (unit === '°C') {
            if (ambientVal === undefined) continue;
            if (!(AMBIENT_BEFORE_RE.test(before) || AMBIENT_AFTER_RE.test(after)) || AMBIENT_SKIP_RE.test(sent)) continue;
            if (close(val, ambientVal)) continue;
            push(`“${typed}” is typed. The project’s ambient temperature is ${ambientText}.`, 'project.ambient', '°C', (x) => close(x as number, ambientVal));
          } else if (unit === 'kV') {
            if (!mvNums.length || val < 1) continue;
            if (!MV_VOLT_RE.test(sent) || MV_VOLT_SKIP_RE.test(sent)) continue;
            if (mvNums.some((x) => close(val, x))) continue;
            push(`“${typed}” is typed. The project’s MV voltage is ${mvText}.`, 'mv.voltage', 'kV', (x) => mvNums.some((y) => close(x as number, y)));
          }
        }
      }
    }
  }

  // 2. Missing data and broken references — walked through view.blocks to match view.missing in order and count
  const missing: CheckItem[] = [];
  const reference: CheckItem[] = [];
  const excludedById = new Map<string, SpecSection>();
  const paramKeys = new Set((doc.params ?? []).filter((x) => x.name.trim()).map((x) => `param.${x.id}`));
  for (const s of doc.sections) {
    if (s.included) continue;
    excludedById.set(s.id, s);
    for (const c of s.clauses) excludedById.set(c.id, s);
  }
  let mi = 0;
  for (const b of v.blocks) {
    for (const l of b.lines) {
      let occ = 0, rocc = 0;
      for (const r of l.runs) {
        if ('field' in r && r.value === undefined) {
          if (r.ref) {
            const ref = l.ref || b.no;
            const target = refTarget(r.field);
            const unticked = target ? excludedById.get(target.id) : undefined;
            reference.push(unticked
              ? { id: `reference:${b.id}:${l.id}:${rocc++}`, kind: 'reference', ref, sectionId: b.id, clauseId: l.id, found: `It refers to a clause of ${unticked.title}, which is not included.`, fix: { label: 'Tick section', apply: (d) => withSectionIncluded(d, unticked.id, true) } }
              : { id: `reference:${b.id}:${l.id}:${rocc++}`, kind: 'reference', ref, sectionId: b.id, clauseId: l.id, found: 'The clause it refers to was deleted or is not included.' });
            continue;
          }
          const m = v.missing[mi++];
          const ref = (m?.clauseNo || l.ref) || b.no;
          const label = m?.label ?? r.label;
          const key = m?.key ?? r.field;
          const found = key.startsWith('param.')
            ? (paramKeys.has(key) ? `${label} has no value: set it in Design parameters.` : 'A design parameter it uses is not in this specification.')
            : label === key ? `“${key}” is not a project value.` : `${label} is not set in the project.`;
          missing.push({ id: `missing:${b.id}:${l.id}:${key}:${occ++}`, kind: 'missing', ref, sectionId: b.id, clauseId: l.id, found });
        }
      }
      if (l.live?.missing) {
        const m = v.missing[mi++];
        const ref = (m?.clauseNo || l.ref) || b.no;
        const name = lineText(l).trim() || m?.label || l.live.kind;
        const raw = l.table?.rows[0]?.[0]?.replace(/^DATA REQUIRED:\s*/, '') ?? 'no data in the project';
        const reason = raw.endsWith('.') ? raw : `${raw}.`;
        missing.push({ id: `missing:${b.id}:${l.id}:schedule.${l.live.kind}`, kind: 'missing', ref, sectionId: b.id, clauseId: l.id, found: `${name}: ${reason}` });
      }
    }
  }

  // 3. Sections to add, tick or untick
  const section: CheckItem[] = matchRows.map((row) => {
    const id = `section:${row.action}:${row.key}${row.sectionId ? `:${row.sectionId}` : ''}`;
    if (row.action === 'add') {
      return {
        id, kind: 'section', ref: 'None',
        found: `${row.found} is in the project. No section covers ${KIND_NAME[row.key]}.`,
        fix: { label: 'Add section', apply: (d) => applyMatch(d, p, [row.key]).doc }
      };
    }
    if (row.action === 'tick') {
      return {
        id, kind: 'section', ref: 'None', sectionId: row.sectionId,
        found: `${row.found} is in the project. The section ${row.title} is not included.`,
        fix: { label: 'Tick section', apply: (d) => withSectionIncluded(d, row.sectionId!, true) }
      };
    }
    return {
      id, kind: 'section', ref: (row.sectionId && blockNoById.get(row.sectionId)) || '', sectionId: row.sectionId,
      found: `${row.title} is included. ${row.found} in the project.`,
      fix: { label: 'Untick section', apply: (d) => withSectionIncluded(d, row.sectionId!, false) }
    };
  });

  return [...different, ...missing, ...reference, ...section];
}
