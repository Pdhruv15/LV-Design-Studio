import { guardRequest, isLooseSingleTargetChange, isReadOnlyFigureQuestion } from './guard';
import { parseChangeSentence } from './changeSentences';
import { parseRevisionSentence } from './revisionSentences';
import {
  buildBoardLookup,
  levelRank,
  matchBoardType,
  normalizeBoardTag,
  normalizeSpaces,
  PARENT_HIERARCHY,
  parseLevel,
  parseWholeCount,
  STOP_WORDS,
  VIEW_TERMS,
  type BoardType,
  type GotoView,
} from './terms';

export const READING_VERSION = 1;

export type { BoardType };
export type Basis = 'total' | 'floor' | 'parent';

export interface BoardGroup {
  type: BoardType;
  count: number;
  basis: Basis;
  under?: string;
  floors?: { from: string; to: string } | { list: string[] };
}

export type SetupCommand =
  | {
      kind: 'projectDetails';
      name?: string;
      number?: string;
      plot?: string;
      owner?: string;
      consultant?: string;
      contractor?: string;
    }
  | { kind: 'building'; name: string; levels: string[] }
  | { kind: 'boards'; groups: BoardGroup[] }
  | { kind: 'jobFolder'; template: string }
  | { kind: 'addCircuits'; panel: string; count: number; spare: boolean }
  | { kind: 'copyBoard'; from: string; to: string }
  | { kind: 'addBoard'; name: string; under: string }
  | { kind: 'issueRevision'; description: string }
  | { kind: 'deleteBoard'; panel: string }
  | { kind: 'deleteCircuit'; circuit: string }
  | { kind: 'moveBoard'; panel: string; to: string }
  | { kind: 'renameBuilding'; from: string; to: string }
  | { kind: 'renameLevel'; building: string; level: string; to: string }
  | {
      kind: 'rename';
      mode: 'byLevel';
      types?: BoardType[];
      level?: string;
      building?: string;
    }
  | {
      kind: 'rename';
      mode: 'number';
      type: BoardType;
      start: number;
    }
  | {
      kind: 'rename';
      mode: 'one';
      from: string;
      to: string;
    };

export type QuestionTool =
  | 'list_panels'
  | 'get_panel'
  | 'circuit_results'
  | 'project_summary'
  | 'run_checks'
  | 'list_changes'
  | 'load_demand';

export interface Question {
  tool: QuestionTool;
  panel?: string;
  level?: string;
  boardType?: BoardType;
  /** The supply chain above this board ("what feeds DB-03"). */
  feeds?: string;
  /** The boards supplied from this board ("which boards are fed from MDB-1"). */
  fedFrom?: string;
  filter?: {
    field: 'vdPct' | 'loadingPct' | 'currentA' | 'faultKa';
    op: '>' | '<';
    value?: number;
    overLimit?: boolean;
  };
  failing?: boolean;
  /** load_demand only: show the demand (diversity) factors instead of the demand figures. */
  diversity?: boolean;
  /** load_demand only: ask for the total connected load or the power factor instead of the maximum demand. */
  measure?: 'connected' | 'powerFactor';
  since?: 'today' | 'yesterday' | 'week';
}

export type Reading =
  | { v: 1; type: 'setup'; command: SetupCommand }
  | { v: 1; type: 'goto'; words: string[]; panel?: string; view?: GotoView }
  | { v: 1; type: 'question'; question: Question }
  | { v: 1; type: 'unclear'; ask: string }
  | {
      v: 1;
      type: 'refused';
      reason: 'engineering-value' | 'edit' | 'too-many' | 'not-supported';
      message: string;
    };

export interface ReaderOptions {
  /** Read the fixed delete / move / rename-building sentences as commands (default). The offline model's training and
   * scoring tools turn this off until the model is trained on those classes (plan step 4). */
  changeCommands?: boolean;
  extraTerms?: Record<string, BoardType>;
  maxBoards?: number;
}

export const DEFAULT_MAX_BOARDS = 50;
export const MAX_PANEL_NAME_LEN = 40;
const MAX_VALUE_LEN = 120;
const MAX_LINE_SCAN = 2000;

export const MSG_ENGINEERING_VALUE =
  "I don't choose ratings, cable sizes, breakers or loads. Enter them on the board or circuit.";
export const MSG_EDIT =
  "I can rename panels (by level, renumber, or one name). Delete and move are on the board's menu.";
export const MSG_NOT_SUPPORTED = 'That action is not supported.';
export const MSG_PANEL_NAME_TOO_LONG = `Panel names can be at most ${MAX_PANEL_NAME_LEN} characters.`;
export const MSG_PANEL_NAME_INVALID_CHARS =
  'Panel names can only use letters, digits, spaces, -, _ and .';
export function tooManyBoardsMessage(maxBoards: number = DEFAULT_MAX_BOARDS): string {
  return `Too many boards (limit is ${maxBoards}). Split this into smaller steps.`;
}
export const MSG_TOO_MANY = tooManyBoardsMessage(DEFAULT_MAX_BOARDS);
const MSG_DEFAULT_UNCLEAR =
  'I can set up boards, levels, project details and the job folder, or find boards, schedules and results. Try: 1 MDB feeding 3 SMDBs.';

function firstLineOnly(text: unknown): string {
  if (typeof text !== 'string') return '';
  const nl = text.search(/[\r\n]/);
  const line = nl >= 0 ? text.slice(0, nl) : text;
  return line.trim();
}

function stripTrailingPunct(s: string): string {
  return s.replace(/[.,;:!?]+$/g, '').trim();
}

function cleanValue(s: string): string {
  const trimmed = stripTrailingPunct(normalizeSpaces(s));
  return trimmed.length > MAX_VALUE_LEN ? trimmed.slice(0, MAX_VALUE_LEN).trim() : trimmed;
}

function escapeRegExp(s: string): string {
  return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

const VALID_PANEL_NAME_RE = /^[A-Z0-9\-_.\s]+$/;

function parseRenameTypes(
  raw: string,
  lookup: Array<[string, BoardType]>,
): BoardType[] | 'all' | null {
  const cleaned = stripTrailingPunct(normalizeSpaces(raw))
    .replace(/^(?:all\s+)?(?:the\s+)?/i, '')
    .trim();
  if (!cleaned) return null;
  if (/^(?:panels?|boards?)$/i.test(cleaned)) return 'all';
  if (/^emergency\s+(?:panels?|boards?)$/i.test(cleaned)) return ['EMDB', 'ESMDB', 'EDB'];

  const parts = cleaned
    .split(/\s*(?:,|&|\band\b)\s*/i)
    .map((p) => p.trim())
    .filter(Boolean);
  if (parts.length === 0) return null;

  const types: BoardType[] = [];
  for (const part of parts) {
    const t = matchBoardType(part, lookup);
    if (!t) return null;
    if (!types.includes(t)) types.push(t);
  }
  return types;
}

function validateRenameTarget(from: string, rawTo: string): Reading {
  const to = rawTo.trim().toUpperCase();
  if (!to) {
    return { v: 1, type: 'unclear', ask: `What should ${from} be renamed to?` };
  }
  if (to.length > MAX_PANEL_NAME_LEN) {
    return {
      v: 1,
      type: 'refused',
      reason: 'not-supported',
      message: MSG_PANEL_NAME_TOO_LONG,
    };
  }
  if (!VALID_PANEL_NAME_RE.test(to)) {
    return {
      v: 1,
      type: 'refused',
      reason: 'not-supported',
      message: MSG_PANEL_NAME_INVALID_CHARS,
    };
  }
  return {
    v: 1,
    type: 'setup',
    command: { kind: 'rename', mode: 'one', from, to },
  };
}

function tryParseRename(
  norm: string,
  lookup: Array<[string, BoardType]>,
): Reading | null {
  const stripped = stripTrailingPunct(norm);

  // 1. byLevel: "rename panels by level", "name the boards by floor",
  //    "rename SMDBs by level", "rename DBs on L3 by level", "rename all DBs in Building A by level"
  const byLevelMatch =
    /^(?:rename|name)\s+(?:all\s+)?(?:the\s+)?(.+?)\s+by\s+(?:level|floor)$/i.exec(stripped);
  if (byLevelMatch) {
    let target = byLevelMatch[1].trim();
    let level: string | undefined;
    let building: string | undefined;

    const scopeMatch = /^(.+?)\s+(?:on|at|in)\s+(?:the\s+)?(.+)$/i.exec(target);
    if (scopeMatch) {
      const scope = scopeMatch[2].trim();
      const lvl = parseLevel(scope);
      if (lvl) {
        level = lvl;
        target = scopeMatch[1].trim();
      } else if (/^(?:building|tower|block|villa|wing|podium)\s+.+$/i.test(scope)) {
        building = cleanValue(scope);
        target = scopeMatch[1].trim();
      }
    }

    const parsedTypes = parseRenameTypes(target, lookup);
    if (!parsedTypes) return null;

    const cmd: Extract<SetupCommand, { kind: 'rename'; mode: 'byLevel' }> = {
      kind: 'rename',
      mode: 'byLevel',
      ...(parsedTypes !== 'all' ? { types: parsedTypes } : {}),
      ...(level ? { level } : {}),
      ...(building ? { building } : {}),
    };
    return { v: 1, type: 'setup', command: cmd };
  }

  // 2. number: "renumber SMDBs", "renumber DBs from 1", "number the SMDBs from 5"
  const numMatch =
    /^(?:renumber|re-number|number)\s+(?:all\s+)?(?:the\s+)?(.+?)(?:\s+(?:from|starting(?:\s+at|\s+from)?)\s+(\S+))?$/i.exec(
      stripped,
    );
  if (numMatch) {
    const subject = numMatch[1].trim();
    const startRaw = numMatch[2];
    let start = 1;
    if (startRaw !== undefined) {
      const parsedStart = parseWholeCount(startRaw);
      if (parsedStart === null || parsedStart === 'invalid') {
        return {
          v: 1,
          type: 'unclear',
          ask: 'Starting number must be a whole number of at least 1.',
        };
      }
      start = parsedStart;
    }

    const parsedTypes = parseRenameTypes(subject, lookup);
    if (parsedTypes === 'all' || (Array.isArray(parsedTypes) && parsedTypes.length !== 1)) {
      return {
        v: 1,
        type: 'unclear',
        ask: 'Which panel type should I renumber (for example, SMDBs or DBs)?',
      };
    }
    if (!parsedTypes) return null;

    return {
      v: 1,
      type: 'setup',
      command: { kind: 'rename', mode: 'number', type: parsedTypes[0], start },
    };
  }

  // 3. one: "rename DB-03 to DB-KITCHEN", "rename DB-03 as DB-GF-01", "call DB-03 DB-GF-01"
  const renameOneMatch = /^rename\s+(.+?)\s+(?:to|as)(?:\s+(.*))?$/i.exec(norm);
  if (renameOneMatch) {
    const rawFrom = renameOneMatch[1]
      .trim()
      .replace(/^(?:the\s+)?(?:panel|board)\s+/i, '')
      .trim();
    const from = normalizeBoardTag(rawFrom);
    if (!from) return null;
    return validateRenameTarget(from, renameOneMatch[2] ?? '');
  }

  const callMatch = /^call\s+(?:(?:the\s+)?(?:panel|board)\s+)?(.+)$/i.exec(norm);
  if (callMatch) {
    const rest = callMatch[1].trim();
    const leadTag =
      /^((?:lv-mdb|lv-emdb|esmdb|emdb|emcc|smdb|mdb|mcc|edb|db)-[a-z0-9]+(?:-[a-z0-9]+)*|[a-z]{1,6}(?:[\s-]\d{1,4}[a-z]?|\d{1,4}[a-z]?))\s+(.+)$/i.exec(
        rest,
      );
    if (leadTag) {
      const from = normalizeBoardTag(leadTag[1]);
      if (from) {
        return validateRenameTarget(from, leadTag[2]);
      }
    }
  }

  return null;
}

function isEditCommand(lower: string): boolean {
  // Past-tense / noun change-history questions are not edits.
  if (/\b(?:what|which|show|list|any)\b.*\bchanges?\b/.test(lower)) return false;
  if (/\bchanged\b/.test(lower)) return false;
  return /\b(?:rename|delete|remove|move|change|replace|swap|resize)\b/.test(lower);
}

function isEngineeringValue(lower: string): boolean {
  // Cable sizes: 4C 95, 4C x 95, 95 mm², 95mm2, 95 sqmm, 95 sq mm
  if (/\b\d+\s*c\s*(?:x\s*)?\d+(?:\.\d+)?\b/.test(lower)) return true;
  if (/\b\d+(?:\.\d+)?\s*(?:mm²|mm2\b|sq\s*mm\b|sqmm\b)/.test(lower)) return true;
  // Breaker words with a rating (before or after)
  if (/\b\d+(?:\.\d+)?\s*a?\s*(?:mccb|mcb|acb|rcbo)\b/.test(lower)) return true;
  if (/\b(?:mccb|mcb|acb|rcbo)\s*\d+(?:\.\d+)?\s*a?\b/.test(lower)) return true;
  // Power / load phrases
  if (/\b\d+(?:\.\d+)?\s*(?:kw|kva)\b/.test(lower)) return true;
  if (/\b(?:kw|kva)\b/.test(lower)) return true;
  if (/\bload\s+of\b/.test(lower)) return true;
  // Ampere rating (exclude hyphenated board tags like DB-101A)
  if (/(?<![a-z-])\b\d+(?:\.\d+)?\s*(?:amps?|amperes?)\b/.test(lower)) return true;
  if (/(?<![a-z-])\b\d+(?:\.\d+)?\s+a\b/.test(lower)) return true;
  if (/(?<![a-z-])\b\d{2,5}(?:\.\d+)?a\b/.test(lower)) return true;
  return false;
}

function extractFirstBoardTag(text: string): { tag: string; matched: string } | null {
  // Match hyphenated board-type tags (e.g. DB-GF1, SMDB-FF, MDB-1, DB-L1-02) before bare forms ("db 03", "smdb2").
  const re =
    /\b((?:lv-mdb|lv-emdb|esmdb|emdb|emcc|smdb|mdb|mcc|edb|db)-[a-z0-9]+(?:-[a-z0-9]+)*|[a-z]{1,6}(?:[\s-]\d{1,4}[a-z]?|\d{1,4}[a-z]?))\b/gi;
  let m: RegExpExecArray | null;
  while ((m = re.exec(text)) !== null) {
    const raw = m[1];
    const tag = normalizeBoardTag(raw);
    if (tag) return { tag, matched: raw };
  }
  return null;
}

const DEMAND_LEVEL_WORD_RE =
  /\b(?:levels?|lvl|floors?|flr|basement|ground|roof|podium|mezzanine|[bg]\d{1,2}|\d{1,2}\s*(?:st|nd|rd|th)?\s*f|\d{1,2}f|rf|gf)\b/i;
const DEMAND_GROUP_WORD_RE =
  /\b(?:highest|largest|biggest|most|top|rank(?:ing)?|order|sorted?|by|per|each|every|all|boards|dbs|smdbs|mdbs|panels|diversity|div|factors?|compare)\b/i;

/** A board tag with a known board-type prefix ("EDB 59", "smdb-3640"); stricter than extractFirstBoardTag. */
function extractKnownBoardTag(text: string): { tag: string; matched: string } | null {
  const m = /\b((?:lv-mdb|lv-emdb|esmdb|emdb|emcc|smdb|mdb|mcc|edb|db)[\s-]?[a-z0-9]*\d[a-z0-9]*(?:-[a-z0-9]+)*)\b/i.exec(text);
  if (!m) return null;
  const tag = normalizeBoardTag(m[1]);
  return tag ? { tag, matched: m[1] } : null;
}

const LIST_LEAD = '(?:(?:hey|hi|hello|please|pls|plz|kindly|quick|help|(?:can|could|would)\\s+(?:you|u)|go\\s+ahead\\s+and)[,\\s]+)*';
const LIST_VERB = '(?:(?:list|show(?:\\s+me)?|give\\s+me|find|which|what|wht|how\\s+many)\\s+)';
const LIST_ALL = '(?:(?:all|every|each|any|the|of|downstream)\\s+)*';
const BOARDS = '((?:sub-?\\s?)?(?:boards?|panels?)|(?:e?s?mdb|smdb|e?db|e?mcc)s?(?:\\s+(?:boards?|panels?))?)';
const FED_WORDS =
  '(?:(?:fed|feed|supplied|powered|tapped|tapping|hang|hanging|hung|branch|branching|connected|coming)\\s+(?:from|frm|by|off|to)|downstream\\s+(?:of|from)|(?:under|below))';
/** "which boards are fed from MDB-1", "show all DBs supplied by riser panel MDB-1", "what is tapped off MDB-1". The
 * board is named last and nothing follows it, so "what is MDB-1 fed by" (upstream) and a filtered list never match. */
const FED_FROM_RE = new RegExp(
  `^${LIST_LEAD}${LIST_VERB}?${LIST_ALL}(?:${BOARDS}|(?<=(?:what|wht)\\s)(?=(?:is|are|r)\\s))\\s*(?:(?:that|which|is|are|r|get|gets)\\s+)*(?:directly\\s+)?${FED_WORDS}\\s+(?:(?:the|busbar|of|riser|main|incomer|board|panel)\\s+)*((?:lv-mdb|lv-emdb|e?smdb|e?mdb|e?mcc|e?db)(?:-[a-z0-9]+(?:-[a-z0-9]+)*|\\s?[a-z]*\\d[a-z0-9-]*))(?:\\s+(?:busbar|riser|rising\\s+main))?(?:[,\\s]+(?:please|pls|plz|thanks|thx))*$`,
);
const BOARDS_OF_TYPE_RE = new RegExp(
  `^${LIST_LEAD}${LIST_VERB}${LIST_ALL}${BOARDS}(?:\\s+(?:exist|(?:are|r)\\s+there|(?:do|have)\\s+we\\s+(?:have|got)|we\\s+have))?(?:\\s+(?:in|on)\\s+(?:this|the|our)\\s+(?:job|project))?$`,
);

/** "DB panels", "SMDBs": the one kind of board a list asks for; plain "boards" or "sub-boards" means every kind. */
function boardTypeAsked(subject: string | undefined, lookup: Array<[string, BoardType]>): BoardType | undefined {
  const kind = subject?.replace(/\s+(?:boards?|panels?)$/, '') ?? '';
  return /^(?:sub-?\s?)?(?:boards?|panels?)$|^$/.test(kind) ? undefined : (matchBoardType(kind, lookup) ?? undefined);
}

function tryParseBoardList(lower: string, lookup: Array<[string, BoardType]>): Question | null {
  const fed = FED_FROM_RE.exec(lower);
  if (fed) {
    const found = extractFirstBoardTag(fed[2]);
    if (!found || found.matched.length !== fed[2].length) return null;
    const boardType = boardTypeAsked(fed[1], lookup);
    return { tool: 'list_panels', ...(boardType ? { boardType } : {}), fedFrom: found.tag };
  }
  const kind = BOARDS_OF_TYPE_RE.exec(lower);
  const boardType = kind ? boardTypeAsked(kind[1], lookup) : undefined;
  return boardType ? { tool: 'list_panels', boardType } : null;
}

function tryParseQuestion(
  norm: string,
  lookup: Array<[string, BoardType]>,
  newOrder = false,
): Question | null {
  const lower = stripTrailingPunct(norm.toLowerCase());

  // 1. list_changes
  if (
    /\b(?:changed|changes)\b/.test(lower) &&
    (/\b(?:what|which|show|list|any|recent)\b/.test(lower) ||
      /\b(?:today|yesterday|week)\b/.test(lower) ||
      norm.endsWith('?'))
  ) {
    const q: Question = { tool: 'list_changes' };
    if (/\btoday\b/.test(lower)) q.since = 'today';
    else if (/\byesterday\b/.test(lower)) q.since = 'yesterday';
    else if (/\b(?:this\s+|last\s+|past\s+)?week\b/.test(lower)) q.since = 'week';
    return q;
  }

  // 2. run_checks
  if (
    /\b(?:what(?:'s|\s+is|\s+are)?\s+failing|is\s+anything\s+failing|anything\s+failing|are\s+there\s+(?:any\s+)?failures?|failing\s+checks?|failed\s+checks?|any\s+failures?|show\s+failures?|list\s+failures?|which\s+checks?\s+(?:are\s+)?failing)\b/.test(
      lower,
    )
  ) {
    return { tool: 'run_checks', failing: true };
  }
  if (
    /\b(?:(?:is\s+)?anything\s+to\s+check|what(?:'s|\s+is)?\s+(?:to\s+check|needs?\s+checking)|needs?\s+checking|any\s+warnings?|show\s+warnings?|list\s+warnings?|are\s+there\s+(?:any\s+)?warnings?)\b/.test(
      lower,
    )
  ) {
    return { tool: 'run_checks', failing: false };
  }
  if (
    /^(?:run\s+checks?|run\s+compliance(?:\s+checks?)?|check\s+project|compliance\s+checks?|run\s+all\s+checks?)$/.test(
      lower,
    )
  ) {
    return { tool: 'run_checks' };
  }

  // 3. project_summary
  if (
    /\b(?:total\s+connected\s+load|connected\s+load|maximum\s+demand|max\s+demand|project\s+summary|total\s+demand)\b/.test(
      lower,
    )
  ) {
    if (newOrder && /\b(?:maximum\s+demand|max\s+demand|total\s+demand)\b/.test(lower) && !/\b(?:project\s+summary|connected\s+load)\b/.test(lower)) {
      // A demand question about one board is a board question; one about a level or a ranking is for the model.
      const tagged = extractKnownBoardTag(lower);
      if (tagged && !DEMAND_GROUP_WORD_RE.test(lower)) return { tool: 'get_panel', panel: tagged.tag };
      if (tagged || DEMAND_LEVEL_WORD_RE.test(lower) || DEMAND_GROUP_WORD_RE.test(lower)) return null;
    }
    if (newOrder && /\bconnected\s+load\b/.test(lower) && !/\bproject\s+summary\b/.test(lower)) {
      // The connected load of one board, a level or a kind of board is the model's to read.
      if (extractKnownBoardTag(lower) || DEMAND_LEVEL_WORD_RE.test(lower) || DEMAND_GROUP_WORD_RE.test(lower)) return null;
    }
    return { tool: 'project_summary' };
  }

  // 3b. boards supplied from a board, or of one kind
  const boardList = newOrder ? tryParseBoardList(lower, lookup) : null;
  if (boardList) return boardList;

  // 4. filtered questions (list_panels for boards/panels, circuit_results for cables/circuits/feeders)
  const filterQ = tryParseFilteredQuestion(norm, lower, newOrder);
  if (filterQ) return filterQ;

  // 5. list_panels: "what feeds DB-03?" / "which board feeds DB-03" / "upstream of DB-03"
  const feedsMatch =
    /^(?:what|which\s+(?:board|panel))\s+feeds\s+(.+)$/.exec(lower) ||
    /^(?:upstream|parent|feeder)\s+(?:of|for)\s+(.+)$/.exec(lower);
  if (feedsMatch) {
    const found = extractFirstBoardTag(feedsMatch[1]);
    if (found) {
      return { tool: 'list_panels', feeds: found.tag };
    }
  }

  // 6. list_panels by level: "boards on the first floor", "which DBs are on the roof?", "list panels on GF"
  const levelBoardsMatch =
    /^(?:(?:list|show|which|what|find)\s+)?(?:all\s+)?(.+?)\s+(?:are\s+)?(?:on|at|in)\s+(?:the\s+)?(.+)$/.exec(
      lower,
    );
  if (levelBoardsMatch) {
    const subjectRaw = levelBoardsMatch[1].trim();
    const lvl = parseLevel(levelBoardsMatch[2]);
    if (lvl) {
      if (/^(?:boards?|panels?)$/.test(subjectRaw)) {
        return { tool: 'list_panels', level: lvl };
      }
      const btype = matchBoardType(subjectRaw, lookup);
      if (btype) {
        return { tool: 'list_panels', level: lvl, boardType: btype };
      }
    }
  }

  // 7. get_panel: "details of DB-03", "tell me about DB-03", "info on DB-03", "inspect DB-03"
  const getPanelMatch =
    /^(?:details\s+(?:of|for)|tell\s+me\s+about|info\s+(?:on|about|for)|about|inspect|describe)\s+(.+)$/.exec(
      lower,
    );
  if (getPanelMatch) {
    const found = extractFirstBoardTag(getPanelMatch[1]);
    if (found) {
      return { tool: 'get_panel', panel: found.tag };
    }
  }

  // 8. list_panels general: "list boards", "list panels", "how many boards", "what boards are there"
  if (
    /^(?:(?:list|show)\s+(?:all\s+)?(?:boards|panels)|how\s+many\s+(?:boards|panels)(?:\s+are\s+there)?|which\s+(?:boards|panels)(?:\s+are\s+there)?|what\s+(?:boards|panels)(?:\s+are\s+there)?|all\s+(?:boards|panels))$/.test(
      lower,
    )
  ) {
    return { tool: 'list_panels' };
  }

  // 9. panel circuits: "list circuits in DB-03" -> circuit_results;
  // "show circuits of SMDB-GF", "circuits on DB-GF1", "circuits in SMDB-FF" -> get_panel
  const listPanelCircuitsMatch = /^list\s+circuits?\s+(?:in|on|for|of)\s+(.+)$/.exec(lower);
  if (listPanelCircuitsMatch) {
    const found = extractFirstBoardTag(listPanelCircuitsMatch[1]);
    if (found) {
      return { tool: 'circuit_results', panel: found.tag };
    }
  }
  const panelCircuitsMatch =
    /^(?:(?:show|what\s+are\s+the)\s+)?circuits?\s+(?:in|on|for|of)\s+(.+)$/.exec(lower);
  if (panelCircuitsMatch) {
    const found = extractFirstBoardTag(panelCircuitsMatch[1]);
    if (found) {
      return { tool: 'get_panel', panel: found.tag };
    }
  }

  return null;
}

function tryParseFilteredQuestion(norm: string, lower: string, newOrder = false): Question | null {
  const isCircuitSubject = newOrder
    ? /\b(?:cables?|circuits?|feeders?|ckts?|crcts?)\b/.test(lower)
    : /\b(?:cables?|circuits?|feeders?)\b/.test(lower);
  const isPanelSubject =
    /\b(?:boards?|panels?|mdbs?|smdbs?|emdbs?|esmdbs?|dbs?|edbs?|mccs?|emccs?)\b/.test(lower);
  const hasSubject = isCircuitSubject || isPanelSubject;
  const hasQuestionCue =
    /\b(?:list|show|which|what|how\s+many|is|are|any|find)\b/.test(lower) || norm.endsWith('?');
  if (!hasSubject && !hasQuestionCue) return null;

  // Determine operator
  let op: '>' | '<' | null = null;
  if (/\b(?:over|above|exceeding|exceeds|greater\s+than|more\s+than)\b|>/.test(lower)) {
    op = '>';
  } else if (/\b(?:under|below|less\s+than)\b|</.test(lower)) {
    op = '<';
  }
  if (!op) return null;

  // Determine metric field
  let field: 'vdPct' | 'loadingPct' | 'currentA' | 'faultKa' | null = null;
  if (/\b(?:vd|vdrop|voltage\s+drop)\b/.test(lower)) {
    field = 'vdPct';
  } else if (/\b(?:loading|loaded|load\s*%|utilization|utilisation)\b/.test(lower)) {
    field = 'loadingPct';
  } else if (/\b(?:fault(?:\s+(?:level|current))?|isc|ka)\b/.test(lower)) {
    field = 'faultKa';
  } else if (/\b(?:current|amps?|amperes?)\b|\b\d+(?:\.\d+)?\s*a\b/.test(lower)) {
    field = 'currentA';
  }
  if (!field) return null;

  const tool: QuestionTool = isPanelSubject && !isCircuitSubject ? 'list_panels' : 'circuit_results';

  const isOverLimit = /\b(?:the\s+)?(?:vd\s+|voltage\s+drop\s+|loading\s+|fault\s+)?limit\b/.test(
    lower,
  );

  // Extract optional panel scope (e.g., "in DB-03" / "on DB-GF1")
  let panel: string | undefined;
  const scopeMatch = /\b(?:in|on|for|of)\s+(.+)$/i.exec(lower);
  if (scopeMatch) {
    const found = extractFirstBoardTag(scopeMatch[1]);
    if (found) panel = found.tag;
  }
  if (newOrder && !panel) {
    // "chk EDB 59 feeders above 85 %": a board named without in/on/for scopes the question too.
    const found = extractKnownBoardTag(lower);
    if (found) panel = found.tag;
  }

  if (isOverLimit) {
    const q: Question = {
      tool,
      filter: { field, op, overLimit: true },
    };
    if (panel) q.panel = panel;
    return q;
  }

  // Extract numeric threshold
  const numMatch =
    /(?:over|above|exceeding|exceeds|greater\s+than|more\s+than|under|below|less\s+than|>|<)\s*(\d+(?:\.\d+)?)\s*(?:%|a|amps?|ka)?\b/.exec(
      lower,
    ) || /\b(\d+(?:\.\d+)?)\s*(?:%|a\b|amps?\b|ka\b)/.exec(lower);
  if (!numMatch) return null;

  const value = Number(numMatch[1]);
  if (!Number.isFinite(value)) return null;

  const q: Question = {
    tool,
    filter: { field, op, value },
  };
  if (panel) q.panel = panel;
  return q;
}

function tryParseJobFolder(rawLine: string): SetupCommand | null {
  if (!/\b(?:job\s+folder|folder\s+template)\b/i.test(rawLine)) return null;
  if (/^(?:open|show|go\s+to|goto|take\s+me\s+to|jump\s+to)\b/i.test(rawLine)) return null;

  const m =
    /^(?:(?:make|create|set\s*up|setup|generate|new|build|use)\s+)?(?:the\s+)?job\s+folder\s+(?:from|using|with|as)\s+(?:the\s+)?(.+)$/i.exec(
      rawLine,
    ) ||
    /^(?:(?:make|create|set\s*up|setup|generate|new|build|use)\s+)?(?:the\s+)?(?:job\s+folder(?:\s+template)?|folder\s+template)\s*:\s*(.+)$/i.exec(
      rawLine,
    ) ||
    /^job\s+folder\s+template\s+(.+)$/i.exec(rawLine) ||
    /^(?:(?:make|create|set\s*up|setup|generate|new|build|use)\s+)?(?:the\s+)?(.+?)\s+(?:job\s+folder(?:\s+template)?|folder\s+template)$/i.exec(
      rawLine,
    );
  if (!m) return null;
  let tpl = stripTrailingPunct(normalizeSpaces(m[1]));
  tpl = tpl.replace(/\s+template$/i, '').trim();
  tpl = stripTrailingPunct(tpl);
  if (!tpl) return null;
  return { kind: 'jobFolder', template: cleanValue(tpl) };
}

function tryParseProjectDetails(rawLine: string): SetupCommand | null {
  const lower = rawLine.toLowerCase();
  const startsWithProject = /^(?:new\s+)?project\b/.test(lower);
  const hasDetailKey =
    /\b(?:project\s+(?:no\.?|number|#)|plot\b|owner\b|client\b|consultant\b|contractor\b)/.test(
      lower,
    );
  if (!startsWithProject && !hasDetailKey) return null;

  // Avoid catching goto commands like "open project settings"
  if (/^(?:open|show|go\s+to|goto|take\s+me\s+to|jump\s+to)\b/.test(lower)) return null;

  const segments = rawLine
    .split(/[,;]/)
    .map((s) => s.trim())
    .filter(Boolean);

  const cmd: Extract<SetupCommand, { kind: 'projectDetails' }> = { kind: 'projectDetails' };
  let matchedAny = false;

  for (let i = 0; i < segments.length; i++) {
    const seg = segments[i];

    // Check explicit keys first
    let m: RegExpExecArray | null;
    if ((m = /^(?:project\s+)?(?:no\.?|number|#)\s*:?\s*(.+)$/i.exec(seg))) {
      const v = cleanValue(m[1]);
      if (v) {
        cmd.number = v;
        matchedAny = true;
      }
      continue;
    }
    if ((m = /^plot(?:\s+(?:no\.?|number|#))?\s*:?\s*(.+)$/i.exec(seg))) {
      const v = cleanValue(m[1]);
      if (v) {
        cmd.plot = v;
        matchedAny = true;
      }
      continue;
    }
    if ((m = /^(?:owner|client)\s*:?\s*(.+)$/i.exec(seg))) {
      const v = cleanValue(m[1]);
      if (v) {
        cmd.owner = v;
        matchedAny = true;
      }
      continue;
    }
    if ((m = /^consultant\s*:?\s*(.+)$/i.exec(seg))) {
      const v = cleanValue(m[1]);
      if (v) {
        cmd.consultant = v;
        matchedAny = true;
      }
      continue;
    }
    if ((m = /^contractor\s*:?\s*(.+)$/i.exec(seg))) {
      const v = cleanValue(m[1]);
      if (v) {
        cmd.contractor = v;
        matchedAny = true;
      }
      continue;
    }
    if ((m = /^(?:project\s+name|name)\s*:?\s*(.+)$/i.exec(seg))) {
      const v = cleanValue(m[1]);
      if (v) {
        cmd.name = v;
        matchedAny = true;
      }
      continue;
    }
    if (i === 0 && (m = /^(?:new\s+)?project\s*:?\s*(.+)$/i.exec(seg))) {
      const v = cleanValue(m[1]);
      if (v) {
        cmd.name = v;
        matchedAny = true;
      }
    }
  }

  return matchedAny ? cmd : null;
}

function expandBuildingLevelPart(part: string): string[] | null {
  const single = parseLevel(part);
  if (single) return [single];

  // "floors 1 to 3", "levels 1-3", "floor 1 through 3"
  const numRange = /^(?:floors?|levels?)\s+(\d{1,2})\s*(?:\b(?:to|through)\b|-)\s*(\d{1,2})$/i.exec(
    part,
  );
  if (numRange) {
    const a = Number(numRange[1]);
    const b = Number(numRange[2]);
    if (a >= 1 && a <= 40 && b >= 1 && b <= 40) {
      const lo = Math.min(a, b);
      const hi = Math.max(a, b);
      const out: string[] = [];
      for (let i = lo; i <= hi; i++) out.push(`${i}F`);
      return out;
    }
  }

  // "1st to 3rd floor", "1F to 3F", "first to third floor", "B3 to B1"
  const rangeMatch =
    /^(.+?)\s*(?:\b(?:to|through)\b|-)\s*(.+?)(?:\s+(?:floors?|levels?))?$/i.exec(part);
  if (rangeMatch) {
    const fromCode = parseLevel(rangeMatch[1]);
    const toCode = parseLevel(rangeMatch[2]);
    if (fromCode && toCode) {
      const fromF = /^(\d{1,2})F$/.exec(fromCode);
      const toF = /^(\d{1,2})F$/.exec(toCode);
      if (fromF && toF) {
        const lo = Math.min(Number(fromF[1]), Number(toF[1]));
        const hi = Math.max(Number(fromF[1]), Number(toF[1]));
        const out: string[] = [];
        for (let i = lo; i <= hi; i++) out.push(`${i}F`);
        return out;
      }
      const fromB = /^B([1-3])$/.exec(fromCode);
      const toB = /^B([1-3])$/.exec(toCode);
      if (fromB && toB) {
        const lo = Math.min(Number(fromB[1]), Number(toB[1]));
        const hi = Math.max(Number(fromB[1]), Number(toB[1]));
        const out: string[] = [];
        for (let i = hi; i >= lo; i--) out.push(`B${i}`);
        return out;
      }
    }
  }

  return null;
}

const COUNT_WORDS: Record<string, number> = {
  one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10, eleven: 11, twelve: 12,
};
/** A board tag with a number, as typed: DB-12, SMDB 05, mdb-01. Bare types ("DB") are not a tag. */
const BOARD_TAG_PAT = '((?:lv-mdb|lv-emdb|esmdb|emdb|emcc|smdb|mdb|mcc|edb|db)[\\s-]?[a-z]*\\d+[a-z0-9-]*)';
const MAX_ADD_CIRCUITS = 24;

function boardTagOf(raw: string): string | null {
  const t = normalizeBoardTag(raw.replace(/^(\D+?)\s+(?=\d)/, '$1-'));
  return t && t.length <= MAX_PANEL_NAME_LEN ? t : null;
}

/** Create commands with a fixed sentence: add circuits or spare ways to a board, copy a board, add a board under
 * a parent, issue a revision, add a level to a building. None sets a rating, cable size, breaker or load. */
function tryParseCreate(rawLine: string): Reading | null {
  const line = stripTrailingPunct(rawLine);

  const circuits = new RegExp(
    `^(?:please\\s+)?add\\s+(\\d{1,3}|${Object.keys(COUNT_WORDS).join('|')})\\s+(?:(?:new|more|extra|blank)\\s+)?(spare\\s+ways?|spares?|circuits?|ways?)\\s+(?:to|on|in)\\s+${BOARD_TAG_PAT}$`,
    'i',
  ).exec(line);
  if (circuits) {
    const panel = boardTagOf(circuits[3]);
    const count = /^\d+$/.test(circuits[1]) ? Number(circuits[1]) : COUNT_WORDS[circuits[1].toLowerCase()];
    if (!panel) return null;
    if (count < 1 || count > MAX_ADD_CIRCUITS) {
      return { v: 1, type: 'unclear', ask: `I can add 1 to ${MAX_ADD_CIRCUITS} circuits at a time.` };
    }
    return { v: 1, type: 'setup', command: { kind: 'addCircuits', panel, count, spare: /spare/i.test(circuits[2]) } };
  }

  const copy = new RegExp(`^(?:please\\s+)?(?:copy|duplicate|clone)\\s+${BOARD_TAG_PAT}\\s+(?:as|to|into|called|named)\\s+${BOARD_TAG_PAT}$`, 'i').exec(line);
  if (copy) {
    const from = boardTagOf(copy[1]);
    const to = boardTagOf(copy[2]);
    if (!from || !to) return null;
    return { v: 1, type: 'setup', command: { kind: 'copyBoard', from, to } };
  }

  const add = new RegExp(
    `^(?:please\\s+)?(?:add|create|new)\\s+(?:a\\s+|one\\s+)?(?:(?:board|panel)\\s+)?${BOARD_TAG_PAT}\\s+(?:under|below|fed\\s+(?:from|by)|from|on)\\s+${BOARD_TAG_PAT}$`,
    'i',
  ).exec(line);
  if (add) {
    const name = boardTagOf(add[1]);
    const under = boardTagOf(add[2]);
    if (!name || !under) return null;
    return { v: 1, type: 'setup', command: { kind: 'addBoard', name, under } };
  }

  const rev = /^(?:please\s+)?issue\s+(?:a\s+|the\s+|new\s+)?(?:(?:revision|rev)\b\s*(?:for\s+|:\s*)?)(.*)$/i.exec(line);
  if (rev) {
    const description = cleanValue(/^[a-z]{1,2}$/i.test(rev[1].trim()) ? `Rev ${rev[1].trim().toUpperCase()}` : rev[1]);
    if (!description) return { v: 1, type: 'unclear', ask: 'What is the revision for? For example: issue revision for tender.' };
    return { v: 1, type: 'setup', command: { kind: 'issueRevision', description } };
  }

  const level = /^(?:please\s+)?add\s+(?:level\s+|floor\s+)?(.+?)\s+(?:to|in|on)\s+((?:building|tower|block|villa|wing|podium)\s+.+)$/i.exec(line);
  if (level) {
    const parts = level[1].split(/\s*(?:,|&|\band\b)\s*/i).map((x) => x.trim()).filter(Boolean);
    const codes: string[] = [];
    for (const part of parts) {
      const expanded = expandBuildingLevelPart(part);
      if (!expanded) return null;
      for (const c of expanded) if (!codes.includes(c)) codes.push(c);
    }
    if (codes.length === 0) return null;
    codes.sort((a, b) => levelRank(a) - levelRank(b));
    return { v: 1, type: 'setup', command: { kind: 'building', name: cleanValue(level[2]), levels: codes } };
  }
  return null;
}

function tryParseBuilding(rawLine: string): Reading | null {
  const m =
    /^(?:(?:add|create|new|set\s*up)\s+)?((?:building|tower|block|villa|wing|podium)\s+[^,:]+?)\s+(?:with|has|levels?|floors?)\s*:?\s*(.+)$/i.exec(
      rawLine,
    ) ||
    /^(?:(?:add|create|new|set\s*up)\s+)?((?:building|tower|block)\s+[^,:]+?)\s*:\s*(.+)$/i.exec(
      rawLine,
    );
  if (!m) return null;

  const name = cleanValue(m[1]);
  const levelsRaw = stripTrailingPunct(m[2]).replace(/\s+(?:floors?|levels?)$/i, '');
  if (!name || !levelsRaw) return null;

  // Split by comma, &, and
  const parts = levelsRaw
    .split(/\s*(?:,|&|\band\b)\s*/i)
    .map((p) => p.trim())
    .filter(Boolean);
  if (parts.length === 0) return null;

  const codes: string[] = [];
  for (const part of parts) {
    const expanded = expandBuildingLevelPart(part);
    if (!expanded) {
      return {
        v: 1,
        type: 'unclear',
        ask: `Unknown level "${part}". Use codes like B1, GF, 1F, RF or words like basement, ground, first, roof.`,
      };
    }
    for (const code of expanded) {
      if (!codes.includes(code)) {
        codes.push(code);
      }
    }
  }

  codes.sort((a, b) => levelRank(a) - levelRank(b));
  return {
    v: 1,
    type: 'setup',
    command: { kind: 'building', name, levels: codes },
  };
}

interface FloorSpec {
  floors: { from: string; to: string } | { list: string[] };
  rest: string;
}

function extractFloorClause(line: string): FloorSpec | null {
  // Pattern 1: "... , ground to roof" or "... from ground to roof" or "... on ground to roof"
  const rangeMatch =
    /(?:,\s*|\s+(?:from|on)\s+)([a-z0-9\s]+?)\s+(?:to|through|-)\s+([a-z0-9\s]+?)$/i.exec(line);
  if (rangeMatch) {
    const fromCode = parseLevel(rangeMatch[1]);
    const toCode = parseLevel(rangeMatch[2]);
    if (fromCode && toCode) {
      const rest = line.slice(0, rangeMatch.index).trim();
      return { floors: { from: fromCode, to: toCode }, rest };
    }
  }

  // Pattern 2: "... on 1F, 2F and 3F" or "..., 1F, 2F and 3F"
  const listMatch = /(?:,\s*|\s+on\s+)([a-z0-9,\s&]+)$/i.exec(line);
  if (listMatch) {
    const candidate = listMatch[1].trim();
    const parts = candidate
      .split(/\s*(?:,|&|\band\b)\s*/i)
      .map((p) => p.trim())
      .filter(Boolean);
    if (parts.length >= 1) {
      const codes: string[] = [];
      let allValid = true;
      for (const p of parts) {
        const code = parseLevel(p);
        if (!code) {
          allValid = false;
          break;
        }
        if (!codes.includes(code)) codes.push(code);
      }
      if (allValid && codes.length > 0) {
        const rest = line.slice(0, listMatch.index).trim();
        return { floors: { list: codes }, rest };
      }
    }
  }

  return null;
}

function parseParentRef(raw: string, lookup: Array<[string, BoardType]>): string | null {
  const cleaned = stripTrailingPunct(normalizeSpaces(raw)).replace(/^(?:the|each|every)\s+/i, '');
  if (!cleaned) return null;
  const tag = normalizeBoardTag(cleaned);
  if (tag) return tag;
  const btype = matchBoardType(cleaned, lookup);
  if (btype) return btype;
  return null;
}

interface ParsedBoardClause {
  type: BoardType;
  count: number;
  basis: Basis;
  under?: string;
}

function parseBoardTermAndCount(
  raw: string,
  lookup: Array<[string, BoardType]>,
): { count: number; type: BoardType; trailing: string } | 'invalid-count' | null {
  const s = normalizeSpaces(raw).replace(/^(?:add|create|with|and|then|plus)\s+/i, '');
  if (!s) return null;

  // Look for a leading count token (digit, decimal, fraction, number word, or "a"/"an")
  const countMatch = /^(\d+\s*\/\s*\d+|\d+\.\d+|\d+|[a-z]+)\s+(.+)$/i.exec(s);
  if (!countMatch) return null;

  const countToken = countMatch[1];
  const rest = countMatch[2];

  let count: number;
  if (/^(?:a|an)$/i.test(countToken)) {
    count = 1;
  } else {
    const parsed = parseWholeCount(countToken);
    if (parsed === null) return null;
    if (parsed === 'invalid') {
      // Only treat as invalid count if the rest starts with a board term
      if (matchLeadingBoardType(rest, lookup)) return 'invalid-count';
      return null;
    }
    count = parsed;
  }

  const matched = matchLeadingBoardType(rest, lookup);
  if (!matched) return null;

  return { count, type: matched.type, trailing: matched.rest };
}

function matchLeadingBoardType(
  raw: string,
  lookup: Array<[string, BoardType]>,
): { type: BoardType; rest: string } | null {
  const lower = raw.toLowerCase();
  for (const [term, btype] of lookup) {
    const escaped = escapeRegExp(term);
    const re = new RegExp(`^${escaped}(?:['’]s|es|s)?(?=$|\\s|[,.;:])`, 'i');
    const m = re.exec(lower);
    if (m) {
      const rest = raw.slice(m[0].length).trim();
      return { type: btype, rest };
    }
  }
  return null;
}

function tryParseBoards(
  rawLine: string,
  opts?: ReaderOptions,
): Reading | null {
  const lookup = buildBoardLookup(opts?.extraTerms);
  const maxBoards = opts?.maxBoards ?? DEFAULT_MAX_BOARDS;

  let working = stripTrailingPunct(normalizeSpaces(rawLine));
  if (!working) return null;

  // Strip optional leading setup verbs ("add ", "create ", "set up ")
  working = working.replace(/^(?:add|create|set\s*up|setup)\s+/i, '').trim();

  // Check for trailing floor range/list
  let floors: { from: string; to: string } | { list: string[] } | undefined;
  const floorSpec = extractFloorClause(working);
  if (floorSpec) {
    floors = floorSpec.floors;
    working = floorSpec.rest;
  }

  // Detect "per floor" / "on each floor" anywhere in working
  let isPerFloor = false;
  if (/\b(?:per\s+floor|on\s+each\s+floor|each\s+floor)\b/i.test(working)) {
    isPerFloor = true;
    working = normalizeSpaces(
      working.replace(/\b(?:per\s+floor|on\s+each\s+floor|each\s+floor)\b/gi, ''),
    );
  }

  // Pattern A: "each <PARENT> feeds/has <COUNT> <CHILD>"
  const eachMatch =
    /^each\s+(.+?)\s+(?:feeds?|has|with)\s+(.+)$/i.exec(working);
  if (eachMatch) {
    const parentRef = parseParentRef(eachMatch[1], lookup);
    const child = parseBoardTermAndCount(eachMatch[2], lookup);
    if (child === 'invalid-count') {
      return {
        v: 1,
        type: 'unclear',
        ask: 'Board counts must be whole numbers of at least 1. How many boards do you want?',
      };
    }
    if (parentRef && child && !child.trailing) {
      const group: BoardGroup = {
        type: child.type,
        count: child.count,
        basis: 'parent',
        under: parentRef,
      };
      if (floors) group.floors = floors;
      return finalizeBoardGroups([group], maxBoards);
    }
  }

  // Pattern B: "<COUNT> <CHILD> per <PARENT>"
  const perParentMatch = /^(.+?)\s+per\s+(.+)$/i.exec(working);
  if (perParentMatch && !isPerFloor) {
    const parentRef = parseParentRef(perParentMatch[2], lookup);
    const child = parseBoardTermAndCount(perParentMatch[1], lookup);
    if (child === 'invalid-count') {
      return {
        v: 1,
        type: 'unclear',
        ask: 'Board counts must be whole numbers of at least 1. How many boards do you want?',
      };
    }
    if (parentRef && child && !child.trailing) {
      const group: BoardGroup = {
        type: child.type,
        count: child.count,
        basis: 'parent',
        under: parentRef,
      };
      if (floors) group.floors = floors;
      return finalizeBoardGroups([group], maxBoards);
    }
  }

  // Pattern C: General clauses separated by ",", "and", "feeding", "feeds"
  // Split while preserving the "feeding"/"feeds" relationship
  const tokens = splitBoardClauses(working);
  if (tokens.length === 0) return null;

  const parsed: ParsedBoardClause[] = [];
  let prevType: BoardType | null = null;

  for (const tok of tokens) {
    const clauseText = tok.text.trim();
    if (!clauseText) continue;

    // Check trailing "under <PARENT>" / "from <PARENT>" / "fed by <PARENT>" / "fed from <PARENT>"
    let explicitUnder: string | undefined;
    let body = clauseText;
    const underMatch = /^(.+?)\s+(?:under|from|fed\s+(?:by|from))\s+(.+)$/i.exec(clauseText);
    if (underMatch) {
      const pRef = parseParentRef(underMatch[2], lookup);
      if (pRef) {
        explicitUnder = pRef;
        body = underMatch[1].trim();
      }
    }

    const res = parseBoardTermAndCount(body, lookup);
    if (res === 'invalid-count') {
      return {
        v: 1,
        type: 'unclear',
        ask: 'Board counts must be whole numbers of at least 1. How many boards do you want?',
      };
    }
    if (!res || res.trailing) {
      return null;
    }

    const basis: Basis = tok.eachFromPrev ? 'parent' : isPerFloor ? 'floor' : 'total';
    const under =
      explicitUnder ?? ((tok.fedByPrev || tok.eachFromPrev) && prevType ? prevType : undefined);
    parsed.push({
      type: res.type,
      count: res.count,
      basis,
      ...(under ? { under } : {}),
    });
    prevType = res.type;
  }

  if (parsed.length === 0) return null;

  // Infer parent or detect ambiguity for DB/EDB without explicit parent
  const presentTypes = new Set<BoardType>(parsed.map((p) => p.type));
  for (const item of parsed) {
    if (item.under) continue;
    const possibleParents = PARENT_HIERARCHY[item.type].filter((pt) => presentTypes.has(pt));
    if ((item.type === 'DB' || item.type === 'EDB') && possibleParents.length > 1) {
      return {
        v: 1,
        type: 'unclear',
        ask: 'Which board feeds the DBs?',
      };
    }
    if (possibleParents.length === 1) {
      item.under = possibleParents[0];
    }
  }

  const groups: BoardGroup[] = parsed.map((p) => {
    const g: BoardGroup = {
      type: p.type,
      count: p.count,
      basis: p.basis,
    };
    if (p.under) g.under = p.under;
    if (floors) g.floors = floors;
    return g;
  });

  return finalizeBoardGroups(groups, maxBoards);
}

function splitBoardClauses(
  text: string,
): Array<{ text: string; fedByPrev: boolean; eachFromPrev: boolean }> {
  const result: Array<{ text: string; fedByPrev: boolean; eachFromPrev: boolean }> = [];
  const re =
    /\s*(?:,\s*(?:and\s+)?|\s+\beach\s+(?:feeding|feeds|with|has|having)\b\s+|\s+\band\b\s+|\s+\b(?:feeding|feeds)\b\s+)/gi;
  let lastIndex = 0;
  let fedByPrev = false;
  let eachFromPrev = false;
  let m: RegExpExecArray | null;

  while ((m = re.exec(text)) !== null) {
    const chunk = text.slice(lastIndex, m.index).trim();
    if (chunk) {
      result.push({ text: chunk, fedByPrev, eachFromPrev });
    }
    eachFromPrev = /\beach\s+(?:feeding|feeds|with|has|having)\b/i.test(m[0]);
    fedByPrev = !eachFromPrev && /\b(?:feeding|feeds)\b/i.test(m[0]);
    lastIndex = re.lastIndex;
  }

  const tail = text.slice(lastIndex).trim();
  if (tail) {
    result.push({ text: tail, fedByPrev, eachFromPrev });
  }
  return result;
}

function finalizeBoardGroups(groups: BoardGroup[], maxBoards: number): Reading {
  const total = groups.reduce((sum, g) => sum + g.count, 0);
  if (total > maxBoards) {
    return {
      v: 1,
      type: 'refused',
      reason: 'too-many',
      message: tooManyBoardsMessage(maxBoards),
    };
  }
  return {
    v: 1,
    type: 'setup',
    command: { kind: 'boards', groups },
  };
}

const GOTO_NOISE_WORDS = new Set([
  'locate', 'find', 'pull', 'bring', 'fetch', 'riser', 'board', 'boards', 'panel', 'panels', 'incomer', 'main',
  'up', 'now', 'right', 'thanks', 'thx', 'pls', 'plz',
]);

const GOTO_TABLE_WORDS = new Set([
  'schedule', 'schedules', 'table', 'tbl', 'sheet', 'takeoff', 'quantities', 'qty', 'bill', 'boq', 'b.o.q', 'drawing', 'cad', 'tender', 'material', 'matl', 'cost', 'b', 'q', 'tcl', 'mdl', 'df', 'pf', 'demand', 'load', 'connected', 'factor', 'diversity', 'kw', 'kva', 'dbs', 'smdbs', 'mdbs', 'edbs', 'mccs', 'esmdbs',
]);
const GOTO_COURTESY_WORDS = new Set(['now', 'right', 'thanks', 'thx', 'pls', 'plz']);

/** Lead-ins and navigation verbs of a "take me to a screen" sentence. */
const SCREEN_LEAD_RE =
  /^(?:(?:hi|hey|hello|ok|okay|please|pls|plz|kindly|quick|just|now|(?:can|could|would|will)\s+(?:you|u)|(?:pls\s+)?help(?:\s+me)?|i\s+(?:want|need)\s+to|i(?:'d|\s+would)\s+like\s+to|let'?s|let\s+me|go\s+ahead\s+and)[,\s]+)*/i;
const SCREEN_VERB_RE =
  /^(?:open(?:\s+up)?|show(?:\s+me)?|go(?:\s+over)?\s+to|goto|take\s+me(?:\s+over)?\s+to|jump(?:\s+over)?\s+to|switch(?:\s+over)?\s+to|head(?:\s+over)?\s+to|navigate\s+to|(?:pull|bring)\s+up)\s+(?:(?:the|our|my)\s+)?/i;
const SCREEN_TAIL_RE = /\s+(?:page|tab|screen|window)$/i;

/**
 * Trade names of a screen. Each pattern must match the whole name, so a sentence that also names a place or
 * a board never matches. Names of the app's own pages (Riser diagram, Drawing register, Equipment schedule,
 * Revisions, Submissions, Parameters) are left out on purpose: they open that page by its label.
 */
const SCREEN_NAMES: Array<[RegExp, GotoView]> = [
  [/^(?:(?:lv|main|power|electrical|overall)\s+)*(?:sld|(?:single|one)[\s-]line|schematic)(?:\s+(?:diagram|drawing|schematic))?(?:\s+(?:canvas|view|sheet))?$/, 'sld'],
  [/^(?:(?:lv|db|panel|board|distribution|circuit)\s+)+(?:load\s+)?schedules?(?:\s+(?:sheet|table|view))?$/, 'schedule'],
  [/^(?:lv\s+)?load\s+(?:schedules?(?:\s+(?:sheet|table|view))?|sheet|table)$/, 'schedule'],
  [/^(?:2d\s+)?cad(?:\s+(?:drawings?|layout|markup|plan|canvas|view))?$/, 'cad'],
  [/^(?:(?:floor|electrical|site)\s+)?(?:layout\s+plan|plan\s+view|plan\s+layout)$|^(?:electrical|site)\s+layout$/, 'cad'],
  [/^(?:(?:tender|project)\s+)?(?:boq|b\.o\.q\.?|bill\s+of\s+(?:quantities|qty|materials?))(?:\s+(?:take-?off|table|tbl|sheet|view))?$/, 'boq'],
  [/^(?:(?:cost|materials?|matl|quantity|quantities|equipment)\s+)+(?:take-?off|quantities|qty)(?:\s+(?:sheet|table|list))?$|^(?:quantities|materials?)\s+(?:sheet|table|schedule|list)$/, 'boq'],
  [/^project\s+(?:docs|documents)$/, 'documents'],
  [/^(?:(?:project|design|app|application|system|default|calculation|calc)\s+)+(?:settings?|preferences|defaults)$/, 'settings'],
];

/** "Switch to the one-line drawing", "open up the 2D CAD drawing": a screen by its trade name and nothing else. */
function tryParseScreenName(line: string): Reading | null {
  const asked = stripTrailingPunct(line.replace(SCREEN_LEAD_RE, '')).replace(
    /(?:[,\s]+(?:please|pls|plz|thanks|thank\s+you|thx|now))+$/i,
    '',
  );
  if (!SCREEN_VERB_RE.test(asked)) return null;
  const name = asked.replace(SCREEN_VERB_RE, '').replace(SCREEN_TAIL_RE, '').toLowerCase().trim();
  const hit = SCREEN_NAMES.find(([re]) => re.test(name));
  return hit ? { v: 1, type: 'goto', words: [], view: hit[1] } : null;
}

function tryParseGoto(rawLine: string, newOrder = false): Reading | null {
  const m = /^(?:open|show|go\s+to|goto|take\s+me\s+to|jump\s+to)\s+(.+)$/i.exec(rawLine);
  const hasVerb = Boolean(m);
  let remainder = stripTrailingPunct(normalizeSpaces(m ? m[1] : rawLine));
  if (!remainder) return null;

  // 1. Extract board tag if present
  let panel: string | undefined;
  const tagFound = extractFirstBoardTag(remainder);
  if (tagFound) {
    panel = tagFound.tag;
    const tagRe = new RegExp(`\\b${escapeRegExp(tagFound.matched)}\\b`, 'i');
    remainder = normalizeSpaces(remainder.replace(tagRe, ' '));
  }

  // 2. Extract view if present (longest match first)
  let view: GotoView | undefined;
  for (const [phrase, v] of VIEW_TERMS) {
    const viewRe = new RegExp(`\\b${escapeRegExp(phrase)}\\b`, 'i');
    if (viewRe.test(remainder)) {
      view = v;
      remainder = normalizeSpaces(remainder.replace(viewRe, ' '));
      break;
    }
  }

  // Without a navigation verb, require both a board tag and a view word.
  if (!hasVerb && !(panel && view)) return null;
  // "show" alone does not mean go to: with no board and no view it is a question for the model.
  if (newOrder && !panel && !view && /^show\b/i.test(rawLine)) return null;

  // 3. Remaining lower-case words without stop words
  const words = remainder
    .toLowerCase()
    .split(/[^a-z0-9-]+/)
    .map((w) => w.replace(/^-+|-+$/g, ''))
    .filter((w) => w.length > 0 && !STOP_WORDS.has(w) && !(newOrder && GOTO_COURTESY_WORDS.has(w)));

  // Words that name a table or sheet ("BOQ takeoff", "panel schedule sheet") mean a view the rules do not know.
  if (newOrder && !panel && !view && words.some((w) => GOTO_TABLE_WORDS.has(w))) return null;

  if (newOrder && panel) {
    // The board tag names the target; leftover filler is dropped and any other leftover word means the
    // sentence asks for something else, so it is left for the model.
    if (words.some((w) => !GOTO_NOISE_WORDS.has(w))) return null;
    words.length = 0;
  }

  const reading: Extract<Reading, { type: 'goto' }> = {
    v: 1,
    type: 'goto',
    words,
  };
  if (panel) reading.panel = panel;
  if (view) reading.view = view;
  return reading;
}

export function readCommand(text: string, opts?: ReaderOptions): Reading {
  try {
    const rawLine = firstLineOnly(text);
    if (!rawLine || rawLine.length > MAX_LINE_SCAN) {
      return { v: 1, type: 'unclear', ask: MSG_DEFAULT_UNCLEAR };
    }

    const guarded = guardRequest(rawLine, opts?.maxBoards, opts?.changeCommands !== false);
    if (guarded) {
      return guarded;
    }

    // Fixed change sentences (delete, move, rename a building or level): two confirmations in the app
    const change = opts?.changeCommands === false ? null : parseChangeSentence(rawLine);
    if (change) {
      return { v: 1, type: 'setup', command: change };
    }

    const norm = normalizeSpaces(rawLine);
    const lower = norm.toLowerCase();
    const lookup = buildBoardLookup(opts?.extraTerms);

    // 0. Safe rename commands (parsed before edit and engineering-value refusals)
    const rename = tryParseRename(norm, lookup);
    if (rename) {
      return rename;
    }

    // A loose single-target delete or move that the guard let through is left for the model:
    // the rules cannot read it, and the model's reading goes through the policy and two confirmations.
    if (opts?.changeCommands !== false && isLooseSingleTargetChange(rawLine)) {
      return { v: 1, type: 'unclear', ask: MSG_DEFAULT_UNCLEAR };
    }

    // 1. Edit refusal (Rule 6)
    if (isEditCommand(lower)) {
      return { v: 1, type: 'refused', reason: 'edit', message: MSG_EDIT };
    }

    // 1b. A screen asked for by its trade name only
    const screen = opts?.changeCommands === false ? null : tryParseScreenName(norm);
    if (screen) {
      return screen;
    }

    // 1c. A new revision, described in the engineer's own words
    const revision = opts?.changeCommands === false ? null : parseRevisionSentence(norm);
    if (revision) {
      return { v: 1, type: 'setup', command: { kind: 'issueRevision', description: cleanValue(revision) } };
    }

    // 2. Questions (Rule 12 — evaluated before engineering-value refusal so filtered queries work)
    const question = tryParseQuestion(norm, lookup, opts?.changeCommands !== false);
    if (question) {
      return { v: 1, type: 'question', question };
    }

    // 3. Engineering-value refusal (Rule 5). A read-only question about a calculated figure
    // that the rules cannot read is left for the model instead of being refused.
    if (isEngineeringValue(lower)) {
      if (opts?.changeCommands !== false && isReadOnlyFigureQuestion(lower)) {
        return { v: 1, type: 'unclear', ask: MSG_DEFAULT_UNCLEAR };
      }
      return {
        v: 1,
        type: 'refused',
        reason: 'engineering-value',
        message: MSG_ENGINEERING_VALUE,
      };
    }

    // 4. Setup: Job folder (Rule 10)
    const jobFolder = tryParseJobFolder(norm);
    if (jobFolder) {
      return { v: 1, type: 'setup', command: jobFolder };
    }

    // 5. Setup: Project details (Rule 8)
    const projectDetails = tryParseProjectDetails(norm);
    if (projectDetails) {
      return { v: 1, type: 'setup', command: projectDetails };
    }

    // 5b. Setup: create commands with a fixed sentence
    const created = tryParseCreate(norm);
    if (created) {
      return created;
    }

    // 6. Setup: Building & levels (Rule 9)
    const building = tryParseBuilding(norm);
    if (building) {
      return building;
    }

    // 7. Setup: Boards (Rules 1, 2, 3, 4, 7)
    const boards = tryParseBoards(norm, opts);
    if (boards) {
      return boards;
    }

    // 8. Go-to (Rule 11)
    const goto = tryParseGoto(norm, opts?.changeCommands !== false);
    if (goto) {
      return goto;
    }

    // 9. Fallback (Rule 13)
    return { v: 1, type: 'unclear', ask: MSG_DEFAULT_UNCLEAR };
  } catch {
    return { v: 1, type: 'unclear', ask: MSG_DEFAULT_UNCLEAR };
  }
}
