import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { readCommand, type Reading } from '../../src/assistant/reader';
import { jaccard, normalise, wordSet } from './normalise';
import {
  makeHandRefusalReading,
  SENTENCE_TEST_CASES,
  TEST_HAND_REFUSALS,
  TEST_LOOSE_ITEMS,
  TEST_TEMPLATES,
  type TemplateDef,
} from './templates-test';
import {
  generateRound2ClassCandidates,
  generateRound2OtherRefusalCandidates,
  generateRound2TooManyCandidates,
  TRAIN_EXTRA_REFUSAL_TEMPLATES,
  TRAIN_EXTRA_TEMPLATES,
  TRAIN_HAND_REFUSALS,
  TRAIN_REFUSAL_MESSAGES,
  TRAIN_TEMPLATES,
  type HandRefusalTemplateDef,
} from './templates-train';
import {
  ALL_CLASSES,
  canonicalReadingEqual,
  classOf,
  describeReading,
  validateReading,
  type ClassName,
  type RefusedReason,
} from './validate';

export type EntrySource = 'sentences' | 'template' | 'loose' | 'hand-refused';

export interface DatasetEntry {
  text: string;
  expected: Reading;
  cls: ClassName;
  source: EntrySource;
  description?: string;
}

export interface GeneratedBundle {
  testset: DatasetEntry[];
  trainSeed: DatasetEntry[];
  train: DatasetEntry[];
  valid: DatasetEntry[];
  testsetJsonl: string;
  trainSeedJsonl: string;
  trainJsonl: string;
  validJsonl: string;
  reviewMd: string;
  rulesScoreMd: string;
}

const FIXED_SEED = 0x5eed1234;
const FIXED_FT_SEED = 0x5eed5678;
const TEST_PER_CLASS = 58;
const TEST_REFUSED_TARGET = 138;
const TRAIN_PER_CLASS = 67;
const MAX_JACCARD_OVERLAP = 0.8;

// Fine-tuning dataset targets (Round 2):
// train.jsonl: 6960 non-refused (4801 clear + 2159 loose) + 1040 refused = 8000 lines
//              (60.0% clear, 27.0% loose, 13.0% refused), weighted toward weak classes.
// valid.jsonl: 14 * (13 clear + 6 loose) + 39 refused = 305 lines
type NonRefusedClass = Exclude<ClassName, 'refused'>;
const FT_TRAIN_TARGETS: Record<NonRefusedClass, { clear: number; loose: number }> = {
  'setup.boards': { clear: 759, loose: 341 },
  goto: { clear: 552, loose: 248 },
  'setup.building': { clear: 483, loose: 217 },
  'setup.projectDetails': { clear: 483, loose: 217 },
  'question.list_panels': { clear: 448, loose: 202 },
  'question.get_panel': { clear: 380, loose: 170 },
  'setup.jobFolder': { clear: 276, loose: 124 },
  'setup.rename.one': { clear: 276, loose: 124 },
  'question.circuit_results': { clear: 207, loose: 93 },
  'setup.rename.byLevel': { clear: 193, loose: 87 },
  'setup.rename.number': { clear: 193, loose: 87 },
  'question.list_changes': { clear: 193, loose: 87 },
  'question.project_summary': { clear: 179, loose: 81 },
  'question.run_checks': { clear: 179, loose: 81 },
};
const FT_VALID_CLEAR_PER_CLASS = 13;
const FT_VALID_LOOSE_PER_CLASS = 6;
const FT_TRAIN_REFUSED_BY_REASON: Record<RefusedReason, number> = {
  'engineering-value': 240,
  edit: 240,
  'too-many': 320,
  'not-supported': 240,
};
const FT_VALID_REFUSED_BY_REASON: Record<RefusedReason, number> = {
  'engineering-value': 10,
  edit: 10,
  'too-many': 9,
  'not-supported': 10,
};

/** Deterministic Mulberry32 PRNG (no Math.random, no dates). */
function createRng(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function shuffleInPlace<T>(items: T[], rng: () => number): T[] {
  for (let i = items.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    const tmp = items[i];
    items[i] = items[j];
    items[j] = tmp;
  }
  return items;
}

/** Cartesian expansion of a template's slots into all concrete sentences. */
function expandTemplate(def: Pick<TemplateDef, 'pattern' | 'slots'>): string[] {
  const keys = Object.keys(def.slots);
  let partials: string[] = [def.pattern];
  for (const key of keys) {
    const values = def.slots[key];
    const token = `{${key}}`;
    const next: string[] = [];
    for (const p of partials) {
      for (const val of values) {
        next.push(p.split(token).join(val));
      }
    }
    partials = next;
  }
  return partials;
}

/** Normalise refusal messages to short constants for fine-tuning targets. */
function normaliseTrainingReading(reading: Reading): Reading {
  if (reading.type === 'refused') {
    return {
      v: 1,
      type: 'refused',
      reason: reading.reason,
      message: TRAIN_REFUSAL_MESSAGES[reading.reason],
    };
  }
  return reading;
}

/** Collect literal strings from expected Reading that must remain verbatim in loose variants. */
function extractRequiredSubstrings(expected: Reading): string[] {
  const required: string[] = [];
  const push = (val: string | undefined): void => {
    if (val && val.trim().length > 0) required.push(val.trim().toLowerCase());
  };

  switch (expected.type) {
    case 'setup': {
      const cmd = expected.command;
      switch (cmd.kind) {
        case 'projectDetails':
          push(cmd.name);
          push(cmd.number);
          push(cmd.plot);
          push(cmd.owner);
          push(cmd.consultant);
          push(cmd.contractor);
          break;
        case 'building':
          push(cmd.name);
          break;
        case 'boards':
          for (const g of cmd.groups) {
            if (g.under && /-\d|\d/.test(g.under)) push(g.under);
          }
          break;
        case 'jobFolder':
          push(cmd.template);
          break;
        case 'rename':
          if (cmd.mode === 'byLevel') {
            push(cmd.building);
          } else if (cmd.mode === 'one') {
            push(cmd.from);
            push(cmd.to);
          }
          break;
      }
      break;
    }
    case 'goto':
      push(expected.panel);
      for (const w of expected.words) push(w);
      break;
    case 'question':
      push(expected.question.panel);
      push(expected.question.feeds);
      break;
    case 'refused':
    case 'unclear':
      break;
  }
  return required;
}

/** Collect every word token appearing in expected JSON (lower-case) so typos never touch them. */
function extractProtectedWords(expected: Reading): Set<string> {
  const words = new Set<string>();
  const addText = (s: string | undefined): void => {
    if (!s) return;
    for (const tok of s.toLowerCase().split(/[^a-z0-9-]+/)) {
      if (tok) words.add(tok);
    }
  };
  for (const s of extractRequiredSubstrings(expected)) {
    addText(s);
    // Also protect unhyphenated/unpadded forms of normalized board tags (e.g. SMDB-02 -> smdb, 2, smdb2)
    const m = /^([a-z]+)-0*(\d+)([a-z]?)$/.exec(s);
    if (m) {
      words.add(m[1]);
      words.add(m[2]);
      words.add(`${m[1]}${m[2]}${m[3]}`);
    }
  }
  return words;
}

const SAFE_WORD_TYPOS: ReadonlyArray<readonly [string, string]> = [
  ['project', 'projct'],
  ['building', 'buidling'],
  ['distribution', 'distrbution'],
  ['emergency', 'emrgency'],
  ['boards', 'baords'],
  ['panels', 'panles'],
  ['circuits', 'circuts'],
  ['feeders', 'feders'],
  ['schedule', 'scheudle'],
  ['schedules', 'scheudles'],
  ['summary', 'sumary'],
  ['warnings', 'warnigs'],
  ['changes', 'chages'],
  ['floors', 'flors'],
  ['starting', 'startng'],
  ['folder', 'foldr'],
  ['template', 'templat'],
  ['consultant', 'consutant'],
  ['contractor', 'contractr'],
  ['voltage', 'volatge'],
  ['loading', 'laoding'],
  ['utilization', 'utiliztion'],
  ['upstream', 'upstrem'],
  ['inspect', 'inspct'],
  ['describe', 'descrbe'],
  ['display', 'disply'],
  ['review', 'reveiw'],
  ['recent', 'recnt'],
  ['create', 'craete'],
  ['exceeding', 'exceding'],
  ['below', 'belwo'],
  ['failed', 'faild'],
  ['failing', 'failng'],
  ['connected', 'conected'],
  ['demand', 'demnd'],
  ['rename', 'renmae'],
  ['renumber', 'renumbr'],
  ['diagram', 'daigram'],
  ['drawing', 'drawng'],
  ['details', 'detials'],
  ['compliance', 'complince'],
  ['failures', 'failurs'],
  ['generate', 'genrate'],
  ['maximum', 'maxmum'],
  ['client', 'clinet'],
];

const SAFE_SHORT_FORMS: ReadonlyArray<readonly [RegExp, string]> = [
  [/\bfinal distribution boards\b/gi, 'final DBs'],
  [/\bemergency distribution boards\b/gi, 'emerg DBs'],
  [/\bdistribution boards\b/gi, 'DBs'],
  [/\bsub-main boards\b/gi, 'SMDBs'],
  [/\bmotor control centres\b/gi, 'MCCs'],
  [/\bsingle-line diagram\b/gi, 'SLD'],
  [/\bCAD drawing\b/gi, 'cad dwg'],
  [/\bbill of quantities\b/gi, 'BOQ'],
  [/\bproject number\b/gi, 'proj no'],
  [/\bproject name\b/gi, 'proj name'],
  [/\bvoltage drop\b/gi, 'vd'],
  [/\bmaximum demand\b/gi, 'max dem'],
  [/\bconnected load\b/gi, 'conn load'],
  [/\bstarting from\b/gi, 'from'],
  [/\bstarting at\b/gi, 'from'],
  [/\bgreater than\b/gi, '>'],
  [/\bless than\b/gi, '<'],
  [/\bexceeding\b/gi, 'over'],
  [/\bplease\b/gi, 'pls'],
  [/\binfo about\b/gi, 'info'],
  [/\btell me about\b/gi, 'about'],
  [/\bper floor\b/gi, '/floor'],
];

const LOOSE_PREFIXES = ['pls ', 'can u ', 'hi ', 'quick ', 'need ', 'plz ', 'check: '];
const LOOSE_SUFFIXES = [' pls', ' plz', ' thanks', ' asap', ' now', ' ..'];

function applyWordTypo(text: string, protectedWords: Set<string>, rng: () => number): string {
  const matches: Array<readonly [string, string]> = [];
  for (const pair of SAFE_WORD_TYPOS) {
    if (protectedWords.has(pair[0])) continue;
    const re = new RegExp(`\\b${pair[0]}\\b`, 'i');
    if (re.test(text)) matches.push(pair);
  }
  if (matches.length === 0) return text;
  const pick = matches[Math.floor(rng() * matches.length)];
  const re = new RegExp(`\\b${pick[0]}\\b`, 'i');
  return text.replace(re, pick[1]);
}

function applyShortForm(text: string, protectedWords: Set<string>, rng: () => number): string {
  const matches: Array<readonly [RegExp, string]> = [];
  for (const pair of SAFE_SHORT_FORMS) {
    if (pair[0].test(text)) {
      pair[0].lastIndex = 0;
      const m = pair[0].exec(text);
      pair[0].lastIndex = 0;
      if (m) {
        const toks = m[0].toLowerCase().split(/[^a-z0-9-]+/).filter(Boolean);
        if (toks.some((t) => protectedWords.has(t))) continue;
        matches.push(pair);
      }
    }
  }
  if (matches.length === 0) return text;
  const pick = matches[Math.floor(rng() * matches.length)];
  return text.replace(pick[0], pick[1]);
}

function applyNosInsertion(text: string, cls: ClassName): string {
  if (cls !== 'setup.boards') return text;
  const m = /\b(\d+|two|three|four|five|six|seven|eight)\s+(DBs|SMDBs|EDBs|MCCs|EMCCs|MDBs|ESMDBs|EMDBs|distribution|sub-main|final|emergency|motor)\b/i.exec(
    text,
  );
  if (!m) return text;
  return text.replace(m[0], `${m[1]} nos ${m[2]}`);
}

function applyRunOnOrDrop(text: string, protectedWords: Set<string>, rng: () => number): string {
  let out = text;
  // Strip semicolons/colons/commas into run-on spacing when present
  if (/[;:,]/.test(out)) {
    out = out.replace(/[;:,]+/g, ' ').replace(/\s{2,}/g, ' ').trim();
    if (out !== text) return out;
  }
  // Drop a safe filler word that is not protected
  const droppables = ['the', 'all', 'please', 'kindly', 'me', 'about', 'for', 'of'];
  const candidates = droppables.filter(
    (w) => !protectedWords.has(w) && new RegExp(`\\b${w}\\b`, 'i').test(out),
  );
  if (candidates.length > 0) {
    const w = candidates[Math.floor(rng() * candidates.length)];
    out = out.replace(new RegExp(`\\b${w}\\b\\s*`, 'i'), '').replace(/\s{2,}/g, ' ').trim();
    return out;
  }
  return out;
}

function applyWrapper(text: string, rng: () => number): string {
  if (rng() < 0.5) {
    const pre = LOOSE_PREFIXES[Math.floor(rng() * LOOSE_PREFIXES.length)];
    return `${pre}${text}`;
  }
  const suf = LOOSE_SUFFIXES[Math.floor(rng() * LOOSE_SUFFIXES.length)];
  return `${text.replace(/[?.!]+$/, '')}${suf}`;
}

/** Verify all literal values from expected JSON and all numbers from cleanText remain intact. */
function loosePreservesExpected(
  cleanText: string,
  variant: string,
  expected: Reading,
): boolean {
  if (!variant || variant === cleanText) return false;
  const vLower = variant.toLowerCase();
  const cLower = cleanText.toLowerCase();
  for (const req of extractRequiredSubstrings(expected)) {
    if (cLower.includes(req)) {
      if (!vLower.includes(req)) return false;
    } else {
      // Normalized board tags (e.g. "smdb 2" -> "SMDB-02" or "db03" -> "DB-03")
      const m = /^([a-z]+)-0*(\d+)([a-z]?)$/.exec(req);
      if (m) {
        const re = new RegExp(`\\b${m[1]}[\\s-]*0*${m[2]}${m[3]}\\b`, 'i');
        if (!re.test(vLower)) return false;
      }
    }
  }
  const cleanNums = cleanText.match(/\b\d+(?:\.\d+)?\b/g) ?? [];
  const varNums = variant.match(/\b\d+(?:\.\d+)?\b/g) ?? [];
  if (cleanNums.length !== varNums.length) return false;
  for (let i = 0; i < cleanNums.length; i++) {
    if (cleanNums[i] !== varNums[i]) return false;
  }
  return true;
}

/** Generate a single safe loose variant of a clean sentence without altering expected JSON values. */
function makeLooseVariant(
  cleanText: string,
  expected: Reading,
  cls: ClassName,
  rng: () => number,
): string | null {
  const protectedWords = extractProtectedWords(expected);
  const modes = [0, 1, 2, 3, 4, 5];
  shuffleInPlace(modes, rng);

  for (const mode of modes) {
    let out = cleanText;
    if (mode === 0) {
      out = applyWordTypo(out, protectedWords, rng);
    } else if (mode === 1) {
      out = applyShortForm(out, protectedWords, rng);
    } else if (mode === 2) {
      out = applyNosInsertion(out, cls);
      if (out === cleanText) out = applyRunOnOrDrop(out, protectedWords, rng);
    } else if (mode === 3) {
      out = applyRunOnOrDrop(out, protectedWords, rng);
    } else if (mode === 4) {
      out = applyWrapper(out, rng);
    } else {
      // Combine two safe transforms (e.g. typo/short-form + run-on/wrapper)
      const step1 =
        rng() < 0.5
          ? applyWordTypo(out, protectedWords, rng)
          : applyShortForm(out, protectedWords, rng);
      const step2 =
        rng() < 0.5
          ? applyRunOnOrDrop(step1, protectedWords, rng)
          : applyWrapper(step1, rng);
      out = step2;
    }

    out = out.replace(/\s{2,}/g, ' ').trim();
    if (loosePreservesExpected(cleanText, out, expected)) {
      return out;
    }
  }
  return null;
}

/** Fast inverted-index leak checker against testset (normalised match or Jaccard > 0.8). */
export function buildLeakChecker(testTexts: readonly string[]): (text: string) => boolean {
  const testNorms = new Set<string>();
  const testSets: Set<string>[] = [];
  const wordToIndices = new Map<string, number[]>();

  for (let i = 0; i < testTexts.length; i++) {
    const t = testTexts[i];
    testNorms.add(normalise(t));
    const ws = wordSet(t);
    testSets.push(ws);
    for (const w of ws) {
      let arr = wordToIndices.get(w);
      if (!arr) {
        arr = [];
        wordToIndices.set(w, arr);
      }
      arr.push(i);
    }
  }

  return (text: string): boolean => {
    const norm = normalise(text);
    if (testNorms.has(norm)) return true;
    const ws = wordSet(text);
    if (ws.size === 0) return false;
    const seen = new Set<number>();
    for (const w of ws) {
      const indices = wordToIndices.get(w);
      if (!indices) continue;
      for (let j = 0; j < indices.length; j++) {
        const idx = indices[j];
        if (seen.has(idx)) continue;
        seen.add(idx);
        const other = testSets[idx];
        // Quick size bound: if Jaccard > 0.8, min/max must be > 0.8
        const minSize = ws.size < other.size ? ws.size : other.size;
        const maxSize = ws.size > other.size ? ws.size : other.size;
        if (minSize / maxSize <= MAX_JACCARD_OVERLAP) continue;
        if (jaccard(ws, other) > MAX_JACCARD_OVERLAP) return true;
      }
    }
    return false;
  };
}

function formatJsonl(entries: readonly DatasetEntry[]): string {
  return `${entries.map((e) => JSON.stringify({ text: e.text, expected: e.expected })).join('\n')}\n`;
}

function escapeCell(s: string): string {
  return s.replace(/\|/g, '\\|').replace(/\r?\n/g, ' ');
}

function buildReviewMd(testset: readonly DatasetEntry[]): string {
  const toReview = testset.filter((e) => e.source === 'loose' || e.source === 'hand-refused');
  const lines: string[] = [
    '# Human Review Sheet',
    '',
    'Lines in `testset.jsonl` whose label did not come directly from `readCommand` on that exact text (loose wording and hand-labelled refusals).',
    '',
    `Total rows to review: **${toReview.length}**`,
    '',
  ];

  let rowNum = 0;
  for (const cls of ALL_CLASSES) {
    const group = toReview.filter((e) => e.cls === cls);
    if (group.length === 0) continue;
    lines.push(`## ${cls} (${group.length})`);
    lines.push('');
    lines.push('| OK? | # | Sentence | What it should do |');
    lines.push('|---|---|---|---|');
    for (const item of group) {
      rowNum++;
      const desc = item.description ?? describeReading(item.expected);
      lines.push(`| [ ] | ${rowNum} | ${escapeCell(item.text)} | ${escapeCell(desc)} |`);
    }
    lines.push('');
  }

  return `${lines.join('\n')}`;
}

function pct(num: number, den: number): string {
  if (den === 0) return '0%';
  return `${Math.round((num / den) * 100)}%`;
}

function buildRulesScoreMd(testset: readonly DatasetEntry[]): string {
  let totalExact = 0;
  let totalUnclear = 0;
  let totalWrongValid = 0;

  const byClass = new Map<
    ClassName,
    { total: number; exact: number; unclear: number; wrongValid: number }
  >();
  for (const cls of ALL_CLASSES) {
    byClass.set(cls, { total: 0, exact: 0, unclear: 0, wrongValid: 0 });
  }

  const refusalReasons: RefusedReason[] = [
    'engineering-value',
    'edit',
    'too-many',
    'not-supported',
  ];
  const byReason = new Map<RefusedReason, { total: number; exact: number }>();
  for (const r of refusalReasons) {
    byReason.set(r, { total: 0, exact: 0 });
  }

  for (const entry of testset) {
    const actual = readCommand(entry.text);
    const exact = canonicalReadingEqual(actual, entry.expected);
    const stats = byClass.get(entry.cls)!;
    stats.total++;
    if (exact) {
      stats.exact++;
      totalExact++;
    } else if (actual.type === 'unclear') {
      stats.unclear++;
      totalUnclear++;
    } else {
      stats.wrongValid++;
      totalWrongValid++;
    }

    if (entry.expected.type === 'refused') {
      const rStats = byReason.get(entry.expected.reason)!;
      rStats.total++;
      if (exact) rStats.exact++;
    }
  }

  const refStats = byClass.get('refused')!;
  const lines: string[] = [
    '# Rule Reader Baseline Score',
    '',
    'Deterministic evaluation of `readCommand` (`src/assistant/reader.ts`) on `testset.jsonl`.',
    '',
    '## Summary',
    '',
    '| Metric | Exact / Total | Score |',
    '|---|---|---|',
    `| Overall | ${totalExact} / ${testset.length} | ${pct(totalExact, testset.length)} |`,
    `| Refusals | ${refStats.exact} / ${refStats.total} | ${pct(refStats.exact, refStats.total)} |`,
    `| Unclear misses | ${totalUnclear} / ${testset.length} | ${pct(totalUnclear, testset.length)} |`,
    `| Wrong-but-valid misses | ${totalWrongValid} / ${testset.length} | ${pct(totalWrongValid, testset.length)} |`,
    '',
    '## Per-Class Score',
    '',
    '| Class | Exact | Unclear | Wrong-but-valid | Total | Score |',
    '|---|---|---|---|---|---|',
  ];

  for (const cls of ALL_CLASSES) {
    const s = byClass.get(cls)!;
    lines.push(
      `| ${cls} | ${s.exact} | ${s.unclear} | ${s.wrongValid} | ${s.total} | ${pct(s.exact, s.total)} |`,
    );
  }

  lines.push('');
  lines.push('## Refusals Breakdown');
  lines.push('');
  lines.push('| Reason | Exact / Total | Score |');
  lines.push('|---|---|---|');
  for (const r of refusalReasons) {
    const rs = byReason.get(r)!;
    lines.push(`| ${r} | ${rs.exact} / ${rs.total} | ${pct(rs.exact, rs.total)} |`);
  }
  lines.push('');

  return `${lines.join('\n')}`;
}

export function generateAll(): GeneratedBundle {
  const rng = createRng(FIXED_SEED);

  // --- 1. Build testset ---
  const testEntries: DatasetEntry[] = [];
  const testSeenNorm = new Set<string>();
  const testCounts = new Map<ClassName, number>();
  for (const cls of ALL_CLASSES) testCounts.set(cls, 0);

  const addTestEntry = (entry: DatasetEntry): boolean => {
    const norm = normalise(entry.text);
    if (!norm || testSeenNorm.has(norm)) return false;
    const v = validateReading(entry.expected);
    if (!v.ok) {
      throw new Error(`Invalid Reading for "${entry.text}": ${v.errors.join('; ')}`);
    }
    testSeenNorm.add(norm);
    testEntries.push(entry);
    testCounts.set(entry.cls, (testCounts.get(entry.cls) ?? 0) + 1);
    return true;
  };

  // 1a. Non-unclear sentences from sentences.test.ts
  for (const text of SENTENCE_TEST_CASES) {
    const reading = readCommand(text);
    const cls = classOf(reading);
    if (cls === 'unclear') {
      throw new Error(`Sentence from sentences.test.ts unexpectedly unclear: "${text}"`);
    }
    addTestEntry({ text, expected: reading, cls, source: 'sentences' });
  }

  // 1b. Loose wording items (labelled from cleanText)
  for (const item of TEST_LOOSE_ITEMS) {
    const expected = readCommand(item.cleanText);
    const cls = classOf(expected);
    if (cls !== item.cls) {
      throw new Error(
        `Loose item cleanText "${item.cleanText}" parsed as ${cls}, expected ${item.cls}`,
      );
    }
    const added = addTestEntry({
      text: item.text,
      expected,
      cls: item.cls,
      source: 'loose',
      description: item.description,
    });
    if (!added) {
      throw new Error(`Duplicate normalised text in loose item: "${item.text}"`);
    }
  }

  // 1c. Hand-labelled refusals
  for (const item of TEST_HAND_REFUSALS) {
    const expected = makeHandRefusalReading(item);
    const added = addTestEntry({
      text: item.text,
      expected,
      cls: 'refused',
      source: 'hand-refused',
      description: item.description,
    });
    if (!added) {
      throw new Error(`Duplicate normalised text in hand refusal: "${item.text}"`);
    }
  }

  // 1d. Fill remaining slots per class from TEST_TEMPLATES
  for (const cls of ALL_CLASSES) {
    const target = cls === 'refused' ? TEST_REFUSED_TARGET : TEST_PER_CLASS;
    const defs = TEST_TEMPLATES.filter((t) => t.cls === cls);
    const candidates: string[] = [];
    for (const def of defs) {
      candidates.push(...expandTemplate(def));
    }
    shuffleInPlace(candidates, rng);

    for (const text of candidates) {
      if ((testCounts.get(cls) ?? 0) >= target) break;
      const norm = normalise(text);
      if (!norm || testSeenNorm.has(norm)) continue;
      const reading = readCommand(text);
      if (classOf(reading) !== cls) continue;
      addTestEntry({ text, expected: reading, cls, source: 'template' });
    }

    const finalCount = testCounts.get(cls) ?? 0;
    if (finalCount < target) {
      throw new Error(`Test class ${cls} only reached ${finalCount}/${target} entries`);
    }
  }

  // --- 2. Build train-seed ---
  const testWordSets = testEntries.map((e) => wordSet(e.text));
  const trainEntries: DatasetEntry[] = [];
  const trainSeenNorm = new Set<string>();
  const trainCounts = new Map<ClassName, number>();
  for (const cls of ALL_CLASSES) trainCounts.set(cls, 0);

  const leaksIntoTest = (text: string): boolean => {
    const norm = normalise(text);
    if (testSeenNorm.has(norm)) return true;
    const ws = wordSet(text);
    for (let i = 0; i < testWordSets.length; i++) {
      if (jaccard(ws, testWordSets[i]) > MAX_JACCARD_OVERLAP) return true;
    }
    return false;
  };

  const addTrainEntry = (entry: DatasetEntry): boolean => {
    const norm = normalise(entry.text);
    if (!norm || trainSeenNorm.has(norm)) return false;
    if (leaksIntoTest(entry.text)) return false;
    const v = validateReading(entry.expected);
    if (!v.ok) {
      throw new Error(`Invalid train Reading for "${entry.text}": ${v.errors.join('; ')}`);
    }
    trainSeenNorm.add(norm);
    trainEntries.push(entry);
    trainCounts.set(entry.cls, (trainCounts.get(entry.cls) ?? 0) + 1);
    return true;
  };

  // 2a. Hand-labelled train refusals
  for (const item of TRAIN_HAND_REFUSALS) {
    const expected = makeHandRefusalReading(item);
    addTrainEntry({
      text: item.text,
      expected,
      cls: 'refused',
      source: 'hand-refused',
      description: item.description,
    });
  }

  // 2b. Fill each class from TRAIN_TEMPLATES
  for (const cls of ALL_CLASSES) {
    const defs = TRAIN_TEMPLATES.filter((t) => t.cls === cls);
    const candidates: string[] = [];
    for (const def of defs) {
      candidates.push(...expandTemplate(def));
    }
    shuffleInPlace(candidates, rng);

    for (const text of candidates) {
      if ((trainCounts.get(cls) ?? 0) >= TRAIN_PER_CLASS) break;
      const norm = normalise(text);
      if (!norm || trainSeenNorm.has(norm)) continue;
      const reading = readCommand(text);
      if (classOf(reading) !== cls) continue;
      addTrainEntry({ text, expected: reading, cls, source: 'template' });
    }

    const finalCount = trainCounts.get(cls) ?? 0;
    if (finalCount < TRAIN_PER_CLASS) {
      throw new Error(`Train class ${cls} only reached ${finalCount}/${TRAIN_PER_CLASS} entries`);
    }
  }

  // --- 3. Build fine-tuning train.jsonl and valid.jsonl (separate RNG, templates-train.ts only) ---
  const ftRng = createRng(FIXED_FT_SEED);
  const ftLeaksIntoTest = buildLeakChecker(testEntries.map((e) => e.text));
  const ftSeenNorm = new Set<string>();
  const ftTrainEntries: DatasetEntry[] = [];
  const ftValidEntries: DatasetEntry[] = [];

  const tryAcceptFt = (entry: DatasetEntry, bucket: DatasetEntry[]): boolean => {
    const norm = normalise(entry.text);
    if (!norm || ftSeenNorm.has(norm)) return false;
    if (ftLeaksIntoTest(entry.text)) return false;
    const normalizedExpected = normaliseTrainingReading(entry.expected);
    const v = validateReading(normalizedExpected);
    if (!v.ok) {
      throw new Error(`Invalid FT Reading for "${entry.text}": ${v.errors.join('; ')}`);
    }
    ftSeenNorm.add(norm);
    bucket.push({ ...entry, expected: normalizedExpected });
    return true;
  };

  const allTrainTemplates: readonly TemplateDef[] = [...TRAIN_TEMPLATES, ...TRAIN_EXTRA_TEMPLATES];

  // 3a. Non-refused classes (14 classes: clear + loose variants for train and valid)
  for (const cls of ALL_CLASSES) {
    if (cls === 'refused') continue;

    const targetTrainClear = FT_TRAIN_TARGETS[cls].clear;
    const targetTrainLoose = FT_TRAIN_TARGETS[cls].loose;

    const defs = allTrainTemplates.filter((t) => t.cls === cls);
    const tplCandidates: string[] = [];
    for (const def of defs) {
      tplCandidates.push(...expandTemplate(def));
    }
    shuffleInPlace(tplCandidates, ftRng);

    const r2Candidates = generateRound2ClassCandidates(cls, ftRng);
    shuffleInPlace(r2Candidates, ftRng);

    // Prioritize high-variety Round 2 programmatic candidates when available,
    // blending in a capped slice of static template expansions.
    const rawCandidates =
      r2Candidates.length > 0
        ? shuffleInPlace([...r2Candidates, ...tplCandidates.slice(0, 250)], ftRng)
        : tplCandidates;

    // Pre-parse unique valid clean sentences for this class
    const cleanPool: Array<{ text: string; expected: Reading }> = [];
    const poolNorms = new Set<string>();
    const needTotal =
      targetTrainClear +
      targetTrainLoose +
      FT_VALID_CLEAR_PER_CLASS +
      FT_VALID_LOOSE_PER_CLASS;

    for (const text of rawCandidates) {
      if (cleanPool.length >= needTotal * 3) break;
      const norm = normalise(text);
      if (!norm || poolNorms.has(norm) || ftSeenNorm.has(norm)) continue;
      if (ftLeaksIntoTest(text)) continue;
      const reading = readCommand(text);
      if (classOf(reading) !== cls) continue;
      poolNorms.add(norm);
      cleanPool.push({ text, expected: reading });
    }

    let validClear = 0;
    let trainClear = 0;
    let validLoose = 0;
    let trainLoose = 0;
    let cursor = 0;

    // Fill valid clear first, then train clear
    for (; cursor < cleanPool.length && validClear < FT_VALID_CLEAR_PER_CLASS; cursor++) {
      const item = cleanPool[cursor];
      if (
        tryAcceptFt(
          { text: item.text, expected: item.expected, cls, source: 'template' },
          ftValidEntries,
        )
      ) {
        validClear++;
      }
    }

    for (; cursor < cleanPool.length && trainClear < targetTrainClear; cursor++) {
      const item = cleanPool[cursor];
      if (
        tryAcceptFt(
          { text: item.text, expected: item.expected, cls, source: 'template' },
          ftTrainEntries,
        )
      ) {
        trainClear++;
      }
    }

    // Generate loose variants from remaining clean sentences (and wrap around if needed)
    const looseSources = [...cleanPool.slice(cursor), ...cleanPool.slice(0, cursor)];
    for (let pass = 0; pass < 4 && (validLoose < FT_VALID_LOOSE_PER_CLASS || trainLoose < targetTrainLoose); pass++) {
      for (const item of looseSources) {
        if (validLoose >= FT_VALID_LOOSE_PER_CLASS && trainLoose >= targetTrainLoose) break;
        const variant = makeLooseVariant(item.text, item.expected, cls, ftRng);
        if (!variant) continue;
        if (validLoose < FT_VALID_LOOSE_PER_CLASS) {
          if (
            tryAcceptFt(
              { text: variant, expected: item.expected, cls, source: 'loose' },
              ftValidEntries,
            )
          ) {
            validLoose++;
          }
        } else if (trainLoose < targetTrainLoose) {
          if (
            tryAcceptFt(
              { text: variant, expected: item.expected, cls, source: 'loose' },
              ftTrainEntries,
            )
          ) {
            trainLoose++;
          }
        }
      }
    }

    if (
      validClear < FT_VALID_CLEAR_PER_CLASS ||
      trainClear < targetTrainClear ||
      validLoose < FT_VALID_LOOSE_PER_CLASS ||
      trainLoose < targetTrainLoose
    ) {
      throw new Error(
        `FT class ${cls} short: train=${trainClear}c/${trainLoose}l (need ${targetTrainClear}/${targetTrainLoose}), valid=${validClear}c/${validLoose}l`,
      );
    }
  }

  // 3b. Refused class: balanced across all four reasons (rule-caught + hand-labelled + loose)
  const refusalReasons: RefusedReason[] = [
    'engineering-value',
    'edit',
    'too-many',
    'not-supported',
  ];
  const refusedByReason = new Map<RefusedReason, Array<{ text: string; expected: Reading; source: EntrySource }>>();
  for (const r of refusalReasons) refusedByReason.set(r, []);

  // Hand-labelled static refusals
  for (const item of TRAIN_HAND_REFUSALS) {
    refusedByReason.get(item.reason)!.push({
      text: item.text,
      expected: makeHandRefusalReading(item),
      source: 'hand-refused',
    });
  }

  // Parameterized hand-labelled refusal templates
  for (const def of TRAIN_EXTRA_REFUSAL_TEMPLATES as readonly HandRefusalTemplateDef[]) {
    const expanded = expandTemplate(def);
    for (const text of expanded) {
      refusedByReason.get(def.reason)!.push({
        text,
        expected: {
          v: 1,
          type: 'refused',
          reason: def.reason,
          message: TRAIN_REFUSAL_MESSAGES[def.reason],
        },
        source: 'hand-refused',
      });
    }
  }

  // Rule-caught refusal templates + Round 2 programmatic refusal candidates
  for (const def of allTrainTemplates.filter((t) => t.cls === 'refused')) {
    const expanded = expandTemplate(def);
    for (const text of expanded) {
      const reading = readCommand(text);
      if (reading.type === 'refused') {
        refusedByReason.get(reading.reason)!.push({
          text,
          expected: reading,
          source: 'template',
        });
      }
    }
  }

  for (const text of [
    ...generateRound2TooManyCandidates(ftRng),
    ...generateRound2OtherRefusalCandidates(ftRng),
  ]) {
    const reading = readCommand(text);
    if (reading.type === 'refused') {
      refusedByReason.get(reading.reason)!.push({
        text,
        expected: reading,
        source: 'template',
      });
    }
  }

  for (const reason of refusalReasons) {
    const pool = refusedByReason.get(reason)!;
    shuffleInPlace(pool, ftRng);

    const needValid = FT_VALID_REFUSED_BY_REASON[reason];
    const needTrain = FT_TRAIN_REFUSED_BY_REASON[reason];
    let gotValid = 0;
    let gotTrain = 0;

    // Direct refusal sentences first
    for (const item of pool) {
      if (gotValid < needValid) {
        if (
          tryAcceptFt(
            { text: item.text, expected: item.expected, cls: 'refused', source: item.source },
            ftValidEntries,
          )
        ) {
          gotValid++;
        }
      } else if (gotTrain < needTrain) {
        if (
          tryAcceptFt(
            { text: item.text, expected: item.expected, cls: 'refused', source: item.source },
            ftTrainEntries,
          )
        ) {
          gotTrain++;
        }
      } else {
        break;
      }
    }

    // If a reason still needs more, add loose variants of its refusal sentences
    for (let pass = 0; pass < 3 && (gotValid < needValid || gotTrain < needTrain); pass++) {
      for (const item of pool) {
        if (gotValid >= needValid && gotTrain >= needTrain) break;
        const variant = makeLooseVariant(item.text, item.expected, 'refused', ftRng);
        if (!variant) continue;
        if (gotValid < needValid) {
          if (
            tryAcceptFt(
              { text: variant, expected: item.expected, cls: 'refused', source: 'loose' },
              ftValidEntries,
            )
          ) {
            gotValid++;
          }
        } else if (gotTrain < needTrain) {
          if (
            tryAcceptFt(
              { text: variant, expected: item.expected, cls: 'refused', source: 'loose' },
              ftTrainEntries,
            )
          ) {
            gotTrain++;
          }
        }
      }
    }

    if (gotValid < needValid || gotTrain < needTrain) {
      throw new Error(
        `FT refused reason ${reason} short: train=${gotTrain}/${needTrain}, valid=${gotValid}/${needValid}`,
      );
    }
  }

  shuffleInPlace(ftTrainEntries, ftRng);
  shuffleInPlace(ftValidEntries, ftRng);

  return {
    testset: testEntries,
    trainSeed: trainEntries,
    train: ftTrainEntries,
    valid: ftValidEntries,
    testsetJsonl: formatJsonl(testEntries),
    trainSeedJsonl: formatJsonl(trainEntries),
    trainJsonl: formatJsonl(ftTrainEntries),
    validJsonl: formatJsonl(ftValidEntries),
    reviewMd: buildReviewMd(testEntries),
    rulesScoreMd: buildRulesScoreMd(testEntries),
  };
}

/** Write only train.jsonl and valid.jsonl (testset.jsonl is frozen and never overwritten). */
export function writeAll(dir: string): GeneratedBundle {
  const bundle = generateAll();
  writeFileSync(join(dir, 'train.jsonl'), bundle.trainJsonl, 'utf8');
  writeFileSync(join(dir, 'valid.jsonl'), bundle.validJsonl, 'utf8');
  return bundle;
}
