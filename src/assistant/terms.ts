export type BoardType = 'MDB' | 'SMDB' | 'EMDB' | 'ESMDB' | 'DB' | 'EDB' | 'MCC' | 'EMCC';

export type GotoView = 'schedule' | 'sld' | 'cad' | 'boq' | 'documents' | 'settings';

export const BOARD_TERMS: Record<string, BoardType> = {
  mdb: 'MDB',
  'main distribution board': 'MDB',
  'main board': 'MDB',
  smdb: 'SMDB',
  'sub-main': 'SMDB',
  'sub main': 'SMDB',
  'sub-main board': 'SMDB',
  'sub main board': 'SMDB',
  'sub-main distribution board': 'SMDB',
  'sub main distribution board': 'SMDB',
  emdb: 'EMDB',
  'emergency mdb': 'EMDB',
  'emergency main distribution board': 'EMDB',
  'emergency main board': 'EMDB',
  esmdb: 'ESMDB',
  'emergency smdb': 'ESMDB',
  'emergency sub-main': 'ESMDB',
  'emergency sub main': 'ESMDB',
  'emergency sub-main board': 'ESMDB',
  'emergency sub main board': 'ESMDB',
  db: 'DB',
  'distribution board': 'DB',
  'final board': 'DB',
  'final distribution board': 'DB',
  'tpn db': 'DB',
  'spn db': 'DB',
  edb: 'EDB',
  'emergency db': 'EDB',
  'emergency distribution board': 'EDB',
  mcc: 'MCC',
  'motor control centre': 'MCC',
  'motor control center': 'MCC',
  emcc: 'EMCC',
  'emergency mcc': 'EMCC',
  'emergency motor control centre': 'EMCC',
  'emergency motor control center': 'EMCC',
};

const BASE_LEVEL_TERMS: Record<string, string> = {
  b3: 'B3',
  'basement 3': 'B3',
  'third basement': 'B3',
  '3rd basement': 'B3',
  b2: 'B2',
  'basement 2': 'B2',
  'second basement': 'B2',
  '2nd basement': 'B2',
  b1: 'B1',
  basement: 'B1',
  'basement 1': 'B1',
  'first basement': 'B1',
  '1st basement': 'B1',
  lg: 'LG',
  'lower ground': 'LG',
  'lower ground floor': 'LG',
  gf: 'GF',
  g: 'GF',
  ground: 'GF',
  'ground floor': 'GF',
  'level 0': 'GF',
  l0: 'GF',
  m: 'M',
  mezz: 'M',
  mezzanine: 'M',
  'mezzanine floor': 'M',
  ff: '1F',
  first: '1F',
  'first floor': '1F',
  sf: '2F',
  second: '2F',
  'second floor': '2F',
  tf: '3F',
  third: '3F',
  'third floor': '3F',
  fourth: '4F',
  'fourth floor': '4F',
  fifth: '5F',
  'fifth floor': '5F',
  rf: 'RF',
  roof: 'RF',
  'roof floor': 'RF',
  urf: 'URF',
  'upper roof': 'URF',
  'upper roof floor': 'URF',
};

function ordinalSuffix(n: number): string {
  const mod100 = n % 100;
  if (mod100 >= 11 && mod100 <= 13) return 'th';
  const mod10 = n % 10;
  if (mod10 === 1) return 'st';
  if (mod10 === 2) return 'nd';
  if (mod10 === 3) return 'rd';
  return 'th';
}

function buildLevelTerms(): Record<string, string> {
  const map: Record<string, string> = { ...BASE_LEVEL_TERMS };
  for (let i = 1; i <= 40; i++) {
    const code = `${i}F`;
    const ord = `${i}${ordinalSuffix(i)}`;
    map[`${i}f`] = code;
    map[ord] = code;
    map[`${ord} floor`] = code;
    map[`level ${i}`] = code;
    map[`floor ${i}`] = code;
    map[`l${i}`] = code;
    map[`f${i}`] = code;
  }
  return map;
}

export const LEVEL_TERMS: Record<string, string> = buildLevelTerms();

export const NUMBER_WORDS: Record<string, number> = {
  zero: 0,
  one: 1,
  two: 2,
  three: 3,
  four: 4,
  five: 5,
  six: 6,
  seven: 7,
  eight: 8,
  nine: 9,
  ten: 10,
  eleven: 11,
  twelve: 12,
  thirteen: 13,
  fourteen: 14,
  fifteen: 15,
  sixteen: 16,
  seventeen: 17,
  eighteen: 18,
  nineteen: 19,
  twenty: 20,
};

export const VIEW_TERMS: Array<[string, GotoView]> = [
  ['single line diagram', 'sld'],
  ['single-line diagram', 'sld'],
  ['bill of quantities', 'boq'],
  ['project settings', 'settings'],
  ['load schedules', 'schedule'],
  ['load schedule', 'schedule'],
  ['single line', 'sld'],
  ['single-line', 'sld'],
  ['cad drawings', 'cad'],
  ['cad drawing', 'cad'],
  ['floor plan', 'cad'],
  ['floorplan', 'cad'],
  ['schedules', 'schedule'],
  ['schedule', 'schedule'],
  ['documents', 'documents'],
  ['document', 'documents'],
  ['settings', 'settings'],
  ['setting', 'settings'],
  ['drawings', 'cad'],
  ['drawing', 'cad'],
  ['reports', 'documents'],
  ['report', 'documents'],
  ['plans', 'cad'],
  ['plan', 'cad'],
  ['docs', 'documents'],
  ['sld', 'sld'],
  ['cad', 'cad'],
  ['boq', 'boq'],
];

export const STOP_WORDS = new Set([
  'a',
  'an',
  'the',
  'to',
  'of',
  'for',
  'in',
  'on',
  'at',
  'me',
  'my',
  'please',
  'page',
  'tab',
  'view',
  'screen',
  'open',
  'show',
  'go',
  'goto',
  'take',
  'jump',
  'navigate',
  // Polite and conversational filler: never part of a place name.
  'pull',
  'up',
  'bring',
  'switch',
  'swich',
  'over',
  'straight',
  'into',
  'let',
  'lets',
  's',
  'i',
  'd',
  'll',
  'like',
  'want',
  'see',
  'inspect',
  'would',
  'could',
  'can',
  'you',
  'u',
  'pls',
  'plz',
  'showing',
  'layout',
  'panel',
]);

export function normalizeSpaces(s: string): string {
  return s.replace(/\s+/g, ' ').trim();
}

export function buildBoardLookup(extraTerms?: Record<string, BoardType>): Array<[string, BoardType]> {
  const merged: Record<string, BoardType> = { ...BOARD_TERMS };
  if (extraTerms) {
    for (const [k, v] of Object.entries(extraTerms)) {
      const key = normalizeSpaces(k.toLowerCase());
      if (key) merged[key] = v;
    }
  }
  return Object.entries(merged).sort((a, b) => b[0].length - a[0].length);
}

function stripPluralVariants(term: string): string[] {
  const variants: string[] = [term];
  const noApostropheS = term.replace(/['’]s$/i, '');
  if (noApostropheS !== term) variants.push(noApostropheS);
  if (term.endsWith('s') && term.length > 2) {
    variants.push(term.slice(0, -1));
  }
  if (term.endsWith('es') && term.length > 3) {
    variants.push(term.slice(0, -2));
  }
  return variants;
}

export function matchBoardType(
  raw: string,
  lookup: Array<[string, BoardType]>,
): BoardType | null {
  const cleaned = normalizeSpaces(raw.toLowerCase().replace(/[.,;:!?]+$/g, ''));
  if (!cleaned) return null;
  const candidates = stripPluralVariants(cleaned);
  for (const cand of candidates) {
    for (const [key, type] of lookup) {
      if (cand === key) return type;
    }
  }
  return null;
}

export function parseLevel(raw: string): string | null {
  let cleaned = normalizeSpaces(raw.toLowerCase().replace(/[.,;:!?]+$/g, ''));
  if (!cleaned) return null;
  cleaned = cleaned.replace(/^the\s+/, '');
  if (LEVEL_TERMS[cleaned]) return LEVEL_TERMS[cleaned];
  const withoutFloor = cleaned.replace(/\s+(?:floor|level)$/, '');
  if (LEVEL_TERMS[withoutFloor]) return LEVEL_TERMS[withoutFloor];
  return null;
}

export function levelRank(code: string): number {
  switch (code) {
    case 'B3':
      return -30;
    case 'B2':
      return -20;
    case 'B1':
      return -10;
    case 'LG':
      return -5;
    case 'GF':
      return 0;
    case 'M':
      return 5;
    case 'RF':
      return 500;
    case 'URF':
      return 600;
    default: {
      const m = /^(\d{1,2})F$/.exec(code);
      if (m) return Number(m[1]) * 10;
      return 999;
    }
  }
}

export function normalizeBoardTag(raw: string): string | null {
  const cleaned = normalizeSpaces(raw).replace(/[.,;:!?]+$/g, '');
  // Keep tags that already have a board-type prefix and a hyphenated suffix as typed (uppercase).
  if (/^(?:lv-mdb|lv-emdb|esmdb|emdb|emcc|smdb|mdb|mcc|edb|db)-[a-z0-9]+(?:-[a-z0-9]+)*$/i.test(cleaned)) {
    return cleaned.toUpperCase();
  }
  const m = /^([a-z]{1,6})([\s-]?)(\d{1,4})([a-z])?$/i.exec(cleaned);
  if (!m) return null;
  const prefix = m[1].toUpperCase();
  const sep = m[2];
  const digits = m[3];
  const suffix = m[4] ? m[4].toUpperCase() : '';

  // Avoid confusing bare level codes (B1..B3, L0..L40, F1..F40) with board tags.
  if (!sep && !suffix && prefix.length === 1) {
    const n = Number(digits);
    if (prefix === 'B' && n >= 1 && n <= 3) return null;
    if ((prefix === 'L' || prefix === 'F') && n >= 0 && n <= 40) return null;
  }

  // Avoid confusing common unit tokens like "100A" (handled by starting with letters) or "4C"
  // or "MM2" / "KVA" etc.
  if (prefix === 'MM' || prefix === 'KV' || prefix === 'KW') return null;
  // "the 2D drawing" is not a board called THE-02D.
  if (prefix === 'THE') return null;

  const padded = digits.length === 1 ? `0${digits}` : digits;
  return `${prefix}-${padded}${suffix}`;
}

export function parseWholeCount(token: string): number | 'invalid' | null {
  const cleaned = token.toLowerCase().trim();
  if (!cleaned) return null;
  if (cleaned === 'half' || /^\d+\s*\/\s*\d+$/.test(cleaned) || /^\d+\.\d+$/.test(cleaned)) {
    return 'invalid';
  }
  if (/^\d+$/.test(cleaned)) {
    const n = Number(cleaned);
    return n >= 1 ? n : 'invalid';
  }
  if (Object.prototype.hasOwnProperty.call(NUMBER_WORDS, cleaned)) {
    const n = NUMBER_WORDS[cleaned];
    return n >= 1 ? n : 'invalid';
  }
  return null;
}

export const PARENT_HIERARCHY: Record<BoardType, BoardType[]> = {
  MDB: [],
  EMDB: [],
  SMDB: ['MDB'],
  ESMDB: ['EMDB', 'MDB'],
  MCC: ['MDB', 'SMDB'],
  EMCC: ['EMDB', 'ESMDB', 'MDB'],
  DB: ['SMDB', 'MDB', 'ESMDB', 'EMDB'],
  EDB: ['ESMDB', 'EMDB', 'SMDB', 'MDB'],
};
