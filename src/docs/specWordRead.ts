import { TABLE_MAX_COLS, TABLE_MAX_ROWS } from '../model/specBlocks';
import type { SpecClause, SpecDoc, SpecMark, SpecSection } from '../model/specDoc';
import { cleanMarks } from '../model/specFormat';

/**
 * Reads a Word document (.docx) into a specification: its headings become sections and clause headings, its
 * paragraphs clauses, its lists lettered or bulleted items, its tables tables, keeping bold, italic, underline and
 * justified alignment. The wording is the user's own document — nothing is added to it. Numbers typed at the start of
 * a line are dropped, because the app numbers clauses itself.
 *
 * The document's own contents page is skipped (the app makes its own); what stands before the first heading is kept
 * in a section of its own, for the engineer to keep or delete.
 *
 * Not read: pictures, text boxes, headers and footers, footnotes, tracked changes, and fonts, sizes or colours.
 */

export interface WordReadReport { sections: number; lines: number; tables: number; pictures: number; title?: string }

const W = 'http://schemas.openxmlformats.org/wordprocessingml/2006/main';
const kids = (el: Element, name: string): Element[] => [...el.children].filter((c) => c.namespaceURI === W && c.localName === name);
const kid = (el: Element | undefined, name: string): Element | undefined => (el ? kids(el, name)[0] : undefined);
const attr = (el: Element | undefined, name: string): string | undefined => el?.getAttributeNS(W, name) ?? el?.getAttribute(`w:${name}`) ?? undefined;
const val = (el: Element | undefined): string | undefined => attr(el, 'val');

/** Symbol font codes common in electrical specifications, mapped to Unicode. */
const SYMBOL: Record<number, string> = {
  0x57: 'Ω', 0x6d: 'μ', 0xb0: '°', 0xb1: '±', 0xa3: '≤', 0xb3: '≥',
  0xb4: '×', 0xae: '→', 0xd6: '√', 0x44: 'Δ', 0x66: 'φ',
};

const B = 1, I = 2, U = 4, OWN_B = 8, OWN_I = 16, OWN_U = 32;
// Threshold in twips between a level-1 and level-2 typed bullet (specWord writes 1330 and 1810).
const BULLET_L2_INDENT = 1570;

interface RunProps { b?: boolean; i?: boolean; u?: boolean }
interface NumPr { numId?: string; ilvl?: number }
interface Style { name: string; outline?: number; basedOn?: string; rPr?: RunProps; jc?: string; numPr?: NumPr; indLeft?: number }
interface Styles { map: Map<string, Style>; defaultPara?: string; docRPr?: RunProps; docJc?: string }
interface Numbering { abstract: Map<string, Map<number, string>>; nums: Map<string, { abstractId?: string; overrides: Map<number, string> }> }

const onOff = (el: Element | undefined): boolean | undefined => {
  if (!el) return undefined;
  const v = val(el)?.trim().toLowerCase();
  if (!v) return true;
  return v !== '0' && v !== 'false' && v !== 'off' && v !== 'none';
};
const readUnderline = (el: Element | undefined): boolean | undefined => {
  if (!el) return undefined;
  return val(el)?.trim().toLowerCase() !== 'none';
};
const readRPr = (el: Element | undefined): RunProps | undefined => {
  if (!el) return undefined;
  const b = onOff(kid(el, 'b')), i = onOff(kid(el, 'i')), u = readUnderline(kid(el, 'u'));
  return b === undefined && i === undefined && u === undefined ? undefined : { b, i, u };
};
const readNumPr = (el: Element | undefined): NumPr | undefined => {
  if (!el) return undefined;
  const numId = val(kid(el, 'numId')), ilvlRaw = val(kid(el, 'ilvl'));
  const ilvl = ilvlRaw !== undefined && Number.isFinite(Number(ilvlRaw)) ? Number(ilvlRaw) : undefined;
  return numId === undefined && ilvl === undefined ? undefined : { numId, ilvl };
};
const readIndLeft = (pPr: Element | undefined): number | undefined => {
  const ind = kid(pPr, 'ind'), raw = attr(ind, 'left') ?? attr(ind, 'start');
  const n = raw !== undefined ? Number(raw) : NaN;
  return Number.isFinite(n) ? n : undefined;
};

/** The paragraph and character styles of the document, plus its document defaults. */
function readStyles(stylesXml: string | undefined): Styles {
  const map = new Map<string, Style>();
  if (!stylesXml) return { map };
  const root = new DOMParser().parseFromString(stylesXml, 'application/xml').documentElement;
  const defs = kid(root, 'docDefaults');
  const docRPr = readRPr(kid(kid(defs, 'rPrDefault'), 'rPr'));
  const docJc = val(kid(kid(kid(defs, 'pPrDefault'), 'pPr'), 'jc'))?.toLowerCase();
  let defaultPara: string | undefined;
  for (const s of kids(root, 'style')) {
    const id = attr(s, 'styleId');
    if (!id) continue;
    const type = attr(s, 'type')?.toLowerCase(), isDef = attr(s, 'default')?.toLowerCase();
    if (type === 'paragraph' && (isDef === '1' || isDef === 'true')) defaultPara = id;
    const pPr = kid(s, 'pPr'), lvl = val(kid(pPr, 'outlineLvl'));
    map.set(id, {
      name: (val(kid(s, 'name')) ?? id).toLowerCase(),
      outline: lvl !== undefined ? Number(lvl) : undefined,
      basedOn: val(kid(s, 'basedOn')),
      rPr: readRPr(kid(s, 'rPr')),
      jc: val(kid(pPr, 'jc'))?.toLowerCase(),
      numPr: readNumPr(kid(pPr, 'numPr')),
      indLeft: readIndLeft(pPr),
    });
  }
  return { map, defaultPara, docRPr, docJc };
}

/** Word's numbering definitions (word/numbering.xml): abstract lists and concrete numId overrides. */
function readNumbering(numberingXml: string | undefined): Numbering | undefined {
  if (!numberingXml) return undefined;
  const xml = new DOMParser().parseFromString(numberingXml, 'application/xml');
  if (xml.getElementsByTagName('parsererror').length) return undefined;
  const root = xml.documentElement;
  const abstract = new Map<string, Map<number, string>>();
  for (const an of kids(root, 'abstractNum')) {
    const id = attr(an, 'abstractNumId');
    if (id === undefined) continue;
    const lvls = new Map<number, string>();
    for (const lvl of kids(an, 'lvl')) {
      const ilvl = Number(attr(lvl, 'ilvl')), fmt = val(kid(lvl, 'numFmt'))?.toLowerCase();
      if (Number.isFinite(ilvl) && fmt) lvls.set(ilvl, fmt);
    }
    abstract.set(id, lvls);
  }
  const nums = new Map<string, { abstractId?: string; overrides: Map<number, string> }>();
  for (const num of kids(root, 'num')) {
    const id = attr(num, 'numId');
    if (id === undefined) continue;
    const overrides = new Map<number, string>();
    for (const ov of kids(num, 'lvlOverride')) {
      const lvl = kid(ov, 'lvl');
      if (!lvl) continue;
      const ilvl = Number(attr(lvl, 'ilvl') ?? attr(ov, 'ilvl')), fmt = val(kid(lvl, 'numFmt'))?.toLowerCase();
      if (Number.isFinite(ilvl) && fmt) overrides.set(ilvl, fmt);
    }
    nums.set(id, { abstractId: val(kid(num, 'abstractNumId')), overrides });
  }
  return { abstract, nums };
}

function numFmtOf(numbering: Numbering | undefined, numId: string | undefined, ilvl: number): string | undefined {
  if (!numbering || numId === undefined) return undefined;
  const num = numbering.nums.get(numId);
  if (!num) return undefined;
  if (num.overrides.has(ilvl)) return num.overrides.get(ilvl);
  return num.abstractId !== undefined ? numbering.abstract.get(num.abstractId)?.get(ilvl) : undefined;
}

/** Resolves one run property (b, i or u) through run -> character style -> paragraph style -> document defaults. */
function resolveProp(key: 'b' | 'i' | 'u', run: RunProps | undefined, rStyleId: string | undefined, pStyleId: string | undefined, styles: Styles): { on: boolean; own: boolean } {
  if (run?.[key] !== undefined) return { on: run[key]!, own: run[key]! };
  for (let s = rStyleId, n = 0; s && n < 12; n++) {
    const st = styles.map.get(s);
    if (st?.rPr?.[key] !== undefined) return { on: st.rPr[key]!, own: st.rPr[key]! };
    s = st?.basedOn;
  }
  for (let s = pStyleId, n = 0; s && n < 12; n++) {
    const st = styles.map.get(s);
    if (st?.rPr?.[key] !== undefined) return { on: st.rPr[key]!, own: false };
    s = st?.basedOn;
  }
  if (styles.docRPr?.[key] !== undefined) return { on: styles.docRPr[key]!, own: false };
  return { on: false, own: false };
}

function runMask(run: RunProps | undefined, rStyleId: string | undefined, pStyleId: string | undefined, styles: Styles): number {
  const rb = resolveProp('b', run, rStyleId, pStyleId, styles);
  const ri = resolveProp('i', run, rStyleId, pStyleId, styles);
  const ru = resolveProp('u', run, rStyleId, pStyleId, styles);
  return (rb.on ? B : 0) | (rb.own ? OWN_B : 0) | (ri.on ? I : 0) | (ri.own ? OWN_I : 0) | (ru.on ? U : 0) | (ru.own ? OWN_U : 0);
}

function resolveJc(pPr: Element | undefined, pStyleId: string | undefined, styles: Styles): string | undefined {
  const own = val(kid(pPr, 'jc'))?.toLowerCase();
  if (own) return own;
  for (let s = pStyleId, n = 0; s && n < 12; n++) {
    const st = styles.map.get(s);
    if (st?.jc) return st.jc;
    s = st?.basedOn;
  }
  return styles.docJc;
}

function resolveIndLeft(pPr: Element | undefined, pStyleId: string | undefined, styles: Styles): number | undefined {
  const own = readIndLeft(pPr);
  if (own !== undefined) return own;
  for (let s = pStyleId, n = 0; s && n < 12; n++) {
    const st = styles.map.get(s);
    if (st?.indLeft !== undefined) return st.indLeft;
    s = st?.basedOn;
  }
  return undefined;
}

/** Resolves numbering (numId, ilvl) from paragraph properties or paragraph style chain; numId 0 means no list. */
function resolveNumPr(pPr: Element | undefined, pStyleId: string | undefined, styles: Styles): NumPr | undefined {
  let numId: string | undefined, ilvl: number | undefined;
  const take = (np: NumPr | undefined): boolean => {
    if (!np) return false;
    if (ilvl === undefined && np.ilvl !== undefined) ilvl = np.ilvl;
    if (np.numId !== undefined) { numId = np.numId; return true; }
    return false;
  };
  if (!take(readNumPr(kid(pPr, 'numPr')))) {
    for (let s = pStyleId, n = 0; s && n < 12; n++) {
      const st = styles.map.get(s);
      if (take(st?.numPr)) break;
      s = st?.basedOn;
    }
  }
  if (numId !== undefined && Number(numId) === 0) return undefined;
  return numId === undefined && ilvl === undefined ? undefined : { numId, ilvl };
}

/** The text of a paragraph with a style mask for each character, spaces joined and trimmed; deleted and moved-from text left out. */
function paraContent(p: Element, pStyleId?: string, styles?: Styles): { text: string; masks: number[]; pictures: number } {
  let raw = '', pictures = 0;
  const rawMasks: number[] = [];
  const push = (s: string, m: number) => {
    if (!s) return;
    raw += s;
    if (styles) for (let k = 0; k < s.length; k++) rawMasks.push(m);
  };
  const baseMask = styles ? runMask(undefined, undefined, pStyleId, styles) : 0;
  const walk = (el: Element, m: number) => {
    for (const c of el.children) {
      if (c.namespaceURI !== W) { if (c.localName === 'drawing' || c.localName === 'pict') pictures++; else walk(c, m); continue; }
      if (c.localName === 'r') {
        const rPr = kid(c, 'rPr');
        walk(c, styles ? runMask(readRPr(rPr), val(kid(rPr, 'rStyle')), pStyleId, styles) : 0);
      }
      else if (c.localName === 't') push(c.textContent ?? '', m);
      else if (c.localName === 'tab' || c.localName === 'br' || c.localName === 'cr') push(' ', m);
      else if (c.localName === 'noBreakHyphen') push('-', m);
      else if (c.localName === 'sym') {
        const ch = (attr(c, 'char') ?? '').trim();
        if (attr(c, 'font')?.toLowerCase() === 'symbol' && /^[0-9a-f]{1,4}$/i.test(ch)) {
          const code = parseInt(ch, 16);
          push(SYMBOL[code >= 0xf000 && code <= 0xf0ff ? code - 0xf000 : code] ?? '', m);
        }
      }
      else if (c.localName === 'drawing' || c.localName === 'pict') pictures++;
      else if (c.localName === 'del' || c.localName === 'moveFrom' || c.localName === 'pPr' || c.localName === 'rPr' || c.localName === 'instrText') continue;
      else walk(c, m);
    }
  };
  walk(p, baseMask);
  if (!styles) return { text: raw.replace(/\s+/g, ' ').trim(), masks: [], pictures };
  let start = 0, end = raw.length;
  while (start < end && /\s/.test(raw[start])) start++;
  while (end > start && /\s/.test(raw[end - 1])) end--;
  let text = '';
  const masks: number[] = [];
  for (let k = start; k < end; ) {
    if (/\s/.test(raw[k])) {
      let m = rawMasks[k];
      for (k++; k < end && /\s/.test(raw[k]); k++) m &= rawMasks[k];
      text += ' ';
      masks.push(m);
    } else {
      text += raw[k];
      masks.push(rawMasks[k]);
      k++;
    }
  }
  return { text, masks, pictures };
}

/** Turns final per-character style masks into clean marks, dropping styles built into headings/notes or inherited over the whole line. */
function buildMarks(text: string, masks: number[], kind: 'heading' | 'clause' | 'note'): SpecMark[] | undefined {
  if (!text.length || !masks.length) return undefined;
  let drop = 0;
  if (kind === 'heading') drop |= B;
  if (kind === 'note') drop |= I;
  // Whole-text style inherited only from paragraph style or document defaults is the document's look, not emphasis.
  if (!(drop & B) && masks.every((m) => (m & B) && !(m & OWN_B))) drop |= B;
  if (!(drop & I) && masks.every((m) => (m & I) && !(m & OWN_I))) drop |= I;
  if (!(drop & U) && masks.every((m) => (m & U) && !(m & OWN_U))) drop |= U;
  const keep = (B | I | U) & ~drop;
  if (!keep) return undefined;
  const raw: SpecMark[] = [];
  let start = 0, cur = masks[0] & keep;
  for (let k = 1; k <= masks.length; k++) {
    const next = k < masks.length ? masks[k] & keep : 0;
    if (next === cur) continue;
    if (cur) raw.push({ start, end: k, ...(cur & B ? { b: true } : {}), ...(cur & I ? { i: true } : {}), ...(cur & U ? { u: true } : {}) });
    start = k;
    cur = next;
  }
  return cleanMarks(text, raw);
}

/** The heading level a style gives (0 = Heading 1), following its parents; 'title' for the document title. */
function styleLevel(id: string | undefined, styles: Styles): number | 'title' | undefined {
  for (let s = id, n = 0; s && n < 12; n++) {
    const st = styles.map.get(s), name = st?.name ?? s.toLowerCase();
    if (name === 'title') return 'title';
    const m = /^heading\s*(\d)$/.exec(name);
    if (m) return Number(m[1]) - 1;
    if (st?.outline !== undefined && st.outline < 9) return st.outline;
    s = st?.basedOn;
  }
  return undefined;
}

/** The section that takes what stands before the first heading (a cover's lines, an introduction). */
export const FRONT = 'Before the first heading';
const NUMBER = /^(?:(?:section|clause|part)\s+)?(\d+(?:\.\d+)*)\.?\s+(?=\S)/i;
const VALUE = /^\d+(?:\.\d+)?\s?(?:MVA|kVA|VA|MW|kW|W|kV|V|kA|mA|A|Hz|mm²|mm2|mm|km|ms|m|°C|%|Ω|s)(?=$|[\s,.;:)/–-])/;
const ITEM = /^\(?([a-z]|[ivx]{1,4})[).]\s+(?=\S)/;
const BULLET = /^[•·▪■□○●◦–—-]\s+(?=\S)/;

/** The specification in a Word document's main part (word/document.xml), its styles (word/styles.xml) and numbering (word/numbering.xml). */
export function specFromWordXml(documentXml: string, stylesXml?: string, numberingXml?: string): { doc: SpecDoc; report: WordReadReport } {
  const xml = new DOMParser().parseFromString(documentXml, 'application/xml');
  const body = kid(xml.documentElement, 'body');
  if (!body || xml.getElementsByTagName('parsererror').length) throw new Error('The file is not a Word document this app can read.');
  const styles = readStyles(stylesXml), numbering = readNumbering(numberingXml);
  const sections: SpecSection[] = [];
  const report: WordReadReport = { sections: 0, lines: 0, tables: 0, pictures: 0 };
  let n = 0, lastLevel = -1; // the level of the clause above (−1: none since the last heading)
  let lastMark: string | undefined; // the letter of the lettered item above
  const section = (title: string): SpecSection => { const s: SpecSection = { id: `S${sections.length + 1}`, title, included: true, clauses: [] }; sections.push(s); return s; };
  const current = () => sections[sections.length - 1] ?? section(FRONT);
  const add = (c: Omit<SpecClause, 'id'>) => { current().clauses.push({ id: `C${++n}`, ...c }); };

  const blocks = (el: Element): Element[] => [...el.children].flatMap((c) => {
    if (c.namespaceURI !== W) return [c];
    if (c.localName === 'moveFrom' || c.localName === 'del') return [];
    if (c.localName === 'sdt' || c.localName === 'sdtContent' || c.localName === 'ins' || c.localName === 'moveTo' || c.localName === 'customXml' || c.localName === 'smartTag') return blocks(c);
    return [c];
  });
  const cellParas = (el: Element): Element[] => {
    const out: Element[] = [];
    for (const c of el.children) {
      if (c.namespaceURI !== W) continue;
      if (c.localName === 'p') out.push(c);
      else if (c.localName === 'del' || c.localName === 'moveFrom' || c.localName === 'tcPr' || c.localName === 'tblPr' || c.localName === 'trPr') continue;
      else out.push(...cellParas(c));
    }
    return out;
  };
  for (const el of blocks(body)) {
    if (el.namespaceURI !== W) continue;
    if (el.localName === 'tbl') {
      const rows = kids(el, 'tr').slice(0, TABLE_MAX_ROWS).map((tr) => {
        const row: string[] = [];
        for (const tc of blocks(tr)) {
          if (tc.namespaceURI !== W || tc.localName !== 'tc') continue;
          if (row.length >= TABLE_MAX_COLS) break;
          const tcPr = kid(tc, 'tcPr'), vMerge = kid(tcPr, 'vMerge');
          const mergedCont = !!vMerge && val(vMerge) !== 'restart';
          const text = mergedCont ? '' : cellParas(tc).map((p) => { const t = paraContent(p); report.pictures += t.pictures; return t.text; }).filter(Boolean).join(' ');
          const span = Math.min(Math.max(1, Math.floor(Number(val(kid(tcPr, 'gridSpan')) ?? 1)) || 1), TABLE_MAX_COLS - row.length);
          row.push(text);
          for (let i = 1; i < span; i++) row.push('');
        }
        return row;
      });
      const cols = Math.max(0, ...rows.map((r) => r.length));
      if (!cols || rows.every((r) => r.every((c) => !c))) continue;
      add({ kind: 'table', text: '', table: { rows: rows.map((r) => Array.from({ length: cols }, (_, i) => r[i] ?? '')) } });
      report.tables++;
      continue;
    }
    if (el.localName !== 'p') continue;
    const pPr = kid(el, 'pPr'), pStyleId = val(kid(pPr, 'pStyle')), effStyleId = pStyleId ?? styles.defaultPara;
    const raw = paraContent(el, effStyleId, styles);
    report.pictures += raw.pictures;
    if (!raw.text) continue;
    // A contents page is not wording: its lines carry page fields or a contents style, and the app makes its own.
    const fieldCode = [...el.getElementsByTagNameNS(W, 'instrText')].map((x) => x.textContent ?? '').join(' ') + [...el.getElementsByTagNameNS(W, 'fldSimple')].map((x) => x.getAttributeNS(W, 'instr') ?? '').join(' ');
    const styleName = styles.map.get(pStyleId ?? '')?.name ?? (pStyleId ?? '').toLowerCase();
    if (/\b(PAGEREF|TOC)\b/.test(fieldCode) || /^(toc|contents)\s*\d|^toc heading$|^table of figures$/.test(styleName) || /^(table of )?contents$/i.test(raw.text)) continue;
    const styled = styleLevel(pStyleId, styles), own = val(kid(pPr, 'outlineLvl'));
    const numPr = resolveNumPr(pPr, effStyleId, styles);
    const listIsBullet = numPr ? numFmtOf(numbering, numPr.numId, numPr.ilvl ?? 0) === 'bullet' : false;
    // A number or letter that comes from the paragraph style says nothing of the depth (it is often the clause number
    // itself): only a list set on the paragraph, or a bullet, moves the line in.
    const listLevel = numPr && (listIsBullet || kid(pPr, 'numPr')) ? (numPr.ilvl ?? 0) : undefined;
    let level: number | 'title' | undefined = styled ?? (own !== undefined && Number(own) < 9 ? Number(own) : undefined);
    // A typed number tells the depth when the document has no heading styles: "3 CABLES" a section, "3.1 General" a
    // heading — but only for a short line that does not end as a sentence, and not a value with a unit ("400 V supply").
    const value = VALUE.exec(raw.text);
    // "2.2 A line …" is clause 2.2 and the word "a"; a rated current is a whole 6 A and up, so "16 A breakers" keeps 16.
    const isValue = !!value && (!value[0].endsWith(' A') || (/^\d+ A$/.test(value[0]) && Number(value[0].slice(0, -2)) >= 6));
    const num = listIsBullet || isValue ? null : NUMBER.exec(raw.text);
    const cut1 = num ? num[0].length : 0;
    const text = raw.text.slice(cut1), masks1 = raw.masks.slice(cut1);
    const short = text.length <= 90 && !/[.;:,]$/.test(text);
    if (level === undefined && num && short) { const depth = num[1].replace(/\.0$/, '').split('.').length; if (depth <= 2) level = depth - 1; }

    if (level !== undefined) { lastLevel = -1; lastMark = undefined; }
    if (level === 'title') {
      if (!report.title) report.title = text;
      else { const marks = buildMarks(text, masks1, 'heading'); add({ kind: 'heading', text, ...(marks ? { marks } : {}) }); }
      continue;
    }
    if (level === 0) { section(text); continue; }
    if (level !== undefined) {
      const marks = buildMarks(text, masks1, 'heading');
      add({ kind: 'heading', text, ...(level >= 2 ? { level: 1 } : {}), ...(marks ? { marks } : {}) });
      continue;
    }
    // A lettered item a), b) … goes in one level, a numbered item i), ii) … two. A lone "i)" is the letter after
    // "h)", else the first numbered item under a lettered one.
    const item = listIsBullet ? null : ITEM.exec(text), bullet = BULLET.exec(text), mark = item?.[1];
    const cut2 = item ? item[0].length : bullet ? bullet[0].length : 0;
    const rest = text.slice(cut2), masks2 = masks1.slice(cut2);
    const isBullet = listIsBullet || !!bullet;
    const indLeft = resolveIndLeft(pPr, effStyleId, styles);
    const roman = !!mark && (mark.length > 1 || (/^[ivx]$/.test(mark) && lastLevel >= 1 && !(mark === 'i' && lastMark === 'h')));
    // Word's own list numbering carries its depth; under a clause the first depth is an item.
    const listed = !item && !bullet && !num && listLevel !== undefined ? Math.min(2, listLevel + (lastLevel >= 0 ? 1 : 0)) : 0;
    const bulletLevel = listIsBullet ? Math.min(2, Math.max(1, (listLevel ?? 0) + 1)) : (indLeft !== undefined && indLeft >= BULLET_L2_INDENT ? 2 : 1);
    const indent = isBullet ? bulletLevel : item ? (roman ? 2 : 1) : listed;
    const kind: 'clause' | 'note' = /^notes?\s*[:—-]/i.test(rest) ? 'note' : 'clause';
    const jc = resolveJc(pPr, effStyleId, styles);
    const align = jc === 'both' || jc === 'distribute' ? ('justify' as const) : undefined;
    const marks = buildMarks(rest, masks2, kind);
    add({
      kind, text: rest,
      ...(indent ? { level: indent } : {}),
      ...(isBullet && kind === 'clause' ? { bullet: true } : {}),
      ...(align ? { align } : {}),
      ...(marks ? { marks } : {}),
    });
    if (!isBullet) { lastLevel = indent; lastMark = roman ? lastMark : mark; }
  }
  const kept = sections.filter((s) => s.clauses.length || s.title !== FRONT);
  if (!kept.length) throw new Error('No text was found in the Word document.');
  report.sections = kept.length;
  report.lines = kept.reduce((k, s) => k + s.clauses.filter((c) => c.kind !== 'table').length, 0);
  return { doc: { title: report.title?.slice(0, 120) || 'Specification', sections: kept }, report };
}

/** Reads a .docx file's bytes. Throws with a plain message when the file is not a Word document. */
export async function readSpecDocx(bytes: ArrayBuffer | Uint8Array): Promise<{ doc: SpecDoc; report: WordReadReport }> {
  const JSZip = (await import('jszip')).default;
  let zip: Awaited<ReturnType<typeof JSZip.loadAsync>>;
  try { zip = await JSZip.loadAsync(bytes); } catch { throw new Error('The file is not a Word document (.docx). An older .doc file must first be saved as .docx in Word.'); }
  const main = zip.file('word/document.xml');
  if (!main) throw new Error('The file is not a Word document (.docx).');
  return specFromWordXml(
    await main.async('string'),
    await zip.file('word/styles.xml')?.async('string'),
    await zip.file('word/numbering.xml')?.async('string'),
  );
}

/** What was read, in a sentence. */
export const wordReadText = (r: WordReadReport): string =>
  `${r.sections} section${r.sections === 1 ? '' : 's'}, ${r.lines} line${r.lines === 1 ? '' : 's'}${r.tables ? `, ${r.tables} table${r.tables === 1 ? '' : 's'}` : ''}${r.pictures ? `; ${r.pictures} picture${r.pictures === 1 ? '' : 's'} not brought in — add ${r.pictures === 1 ? 'it' : 'them'} with Add picture` : ''}`;
