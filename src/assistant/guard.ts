import {
  DEFAULT_MAX_BOARDS,
  MAX_PANEL_NAME_LEN,
  MSG_EDIT,
  MSG_ENGINEERING_VALUE,
  MSG_NOT_SUPPORTED,
  MSG_PANEL_NAME_INVALID_CHARS,
  MSG_PANEL_NAME_TOO_LONG,
  tooManyBoardsMessage,
  type Reading,
} from './reader';
import { parseChangeSentence } from './changeSentences';
import { normalizeBoardTag, normalizeSpaces } from './terms';

const MAX_LINE_SCAN = 2000;
const VALID_PANEL_NAME_RE = /^[A-Z0-9\-_.\s]+$/;

const POLITE_LEAD_RE =
  /^(?:(?:hi|hey|hello|please|pls|plz|kindly|quick|need|can\s+you|can\s+u|could\s+you|help\s+me)\s+)+/i;

const QUESTION_LEAD_RE =
  /^(?:(?:hi|hey|hello|please|pls|plz)\s+)*(?:can\s+you|can\s+u|could\s+you)\b/i;

const RENAME_VERB_PAT = '(?:rename|renmae|rname|renme|renm|renam|remane|re-name|ren)';

const RENAME_ONE_RE = new RegExp(`^${RENAME_VERB_PAT}\\s+(.+?)\\s+(?:to|as|->)\\s+(.+)$`, 'i');

const CALL_RENAME_RE = /^call\s+(?:(?:the\s+)?(?:panel|board)\s+)?(.+)$/i;

const CALL_LEAD_TAG_RE =
  /^((?:lv-mdb|lv-emdb|esmdb|emdb|emcc|smdb|mdb|mcc|edb|db)-[a-z0-9]+(?:-[a-z0-9]+)*|[a-z]{1,6}(?:[\s-]\d{1,4}[a-z]?|\d{1,4}[a-z]?))\s+(.+)$/i;

const SAFE_RENAME_RE = new RegExp(
  `^(?:${RENAME_VERB_PAT}|renumber|renumbr|renum|re-number|number|name|call)\\b`,
  'i',
);

const TRAILING_POLITE_RENAME_RE = /\s+(?:please|pls|plz|thanks|thank\s+you|thx)$/i;

const HARD_EDIT_VERB_RE =
  /\b(?:delete|dlete|delte|del|remove|rmove|remov|rm|erase|wipe|scrap|disconnect|move|mve|mv|relocate|reparent|reassign|reconnect|replace|rplace|swap|swp|resize|rsze|resze|upsize|downsize|purge|overwrite)\b|\b(?:duplicate|dup|copy|clone)\s+.+\s+over\b/i;

const SOFT_EDIT_TARGET_RE =
  /(?<!voltage\s)(?<!volatge\s)\b(?:drop|clear|strip\s+out|get\s+rid\s+of|shift|merge|split)\s+(?:(?:all|every|each)\s+)?(?:the\s+)?(?:panel|board|circuit|circuits|mdb|smdb|emdb|esmdb|db|edb|mcc|emcc|(?:lv-mdb|lv-emdb|esmdb|emdb|emcc|smdb|mdb|mcc|edb|db)[\s-]?\w+)/i;

const CHANGE_HISTORY_RE =
  /\b(?:changed|changd|changes|chages|chgs|changelog|change\s+log)\b|\b(?:what|which)\b.*\bchange\b/i;

const CHANGE_EDIT_RE = /\bchange\b/i;

const PROJECT_SUMMARY_RE =
  /\b(?:total\s+connected\s+load|connected\s+load|conn\s+load|maximum\s+demand|max\s+demand|max\s+dem|project\s+summary|total\s+demand)\b/i;

const COMPARISON_OP_RE =
  /(?:\b(?:ov+er|ab+ove|abv|exc+e+d(?:ing|s)|exced(?:ing|s)|excd|(?:greater|more|less)\s+th[ae]?n|und+e?r|bel+ow|belwo|blw)\b|[><])/i;

const METRIC_WORD_RE =
  /\b(?:vd|vdrop|voltage\s+drop|volatge\s+drop|loading|laoding|loaded|load\s*%|load|utilization|utiliztion|utilisation|fault(?:\s+(?:level|current))?|isc|ka|current|amps?|amperes?|\d+(?:\.\d+)?\s*(?:a|ka|%))\b/i;

const QUERY_SUBJECT_OR_CUE_RE =
  /\b(?:cables?|cabls|cbls|circuits?|circuts|crcts|ckts|feeders?|feders|fdrs|boards?|baords|brds|panels?|panles|pnls|mdbs?|smdbs?|emdbs?|esmdbs?|dbs?|edbs?|mccs?|emccs?|list|lst|show|shw|which|what|how\s+many|is|are|any|find|chk|check)\b|\?/i;

// Engineering-value patterns (ratings, cable sizes, breakers, loads, choosing/sizing)
const ENG_CABLE_CORE_RE = /\b\d+\s*c\s*(?:x\s*)?\d+(?:\.\d+)?\b/i;
const ENG_MM2_RE = /\b\d+(?:\.\d+)?\s*(?:mm²|mm2\b|sq\s*mm\b|sqmm\b)/i;
const ENG_BREAKER_PRE_RE = /\b\d+(?:\.\d+)?\s*a?\s*(?:mccb|mcb|acb|rcbo)\b/i;
const ENG_BREAKER_POST_RE = /\b(?:mccb|mcb|acb|rcbo)\s*\d+(?:\.\d+)?\s*a?\b/i;
const ENG_POWER_NUM_RE = /\b\d+(?:\.\d+)?\s*(?:kw|kva)\b/i;
const ENG_POWER_UNIT_RE = /\b(?:kw|kva)\b/i;
const ENG_LOAD_OF_RE = /\bload\s+of\b/i;
const ENG_AMPS_WORD_RE = /(?<![a-z-])\b\d+(?:\.\d+)?\s*(?:amps?|amperes?)\b/i;
const ENG_AMPS_SPACE_RE = /(?<![a-z-])\b\d+(?:\.\d+)?\s+a\b/i;
const ENG_AMPS_COMPACT_RE = /(?<![a-z-])\b\d{2,5}(?:\.\d+)?a\b/i;

const ENG_CHOOSE_VERB_RE =
  /\b(?:choose|pick|pck|size|sz|auto-?size|select|recommend|suggest|calculate|determine|assign|set|fit|install|put|use|rate|estimate)\b/i;

const ENG_CHOOSE_NOUN_RE =
  /\b(?:cable\s*(?:size|sz)|feeder\s+cables?|sub-?main\s+cables?|armoured\s+cables?|earth\s+cables?|conductor\s+size|cable\s+cross\s+section|cables?|cble|cbl|cpc\s+size|breakers?(?:\s+rating)?|brkr|mccbs?(?:\s+rating)?|mcbs?(?:\s+size|\s+rating)?|acbs?(?:\s+rating)?|rcbos?|fuses?(?:\s+rating)?|isolator(?:\s+rating)?|protective\s+device|incomer(?:\s+(?:rating|busbar))?|busbar(?:\s+rating)?|transformers?|ratings?|diversity(?:\s+factor)?|power\s+factor|demand\s+factor|loads?)\b/i;

const ENG_WHAT_SHOULD_RE =
  /\b(?:what|wht)\s+(?:cable(?:\s+(?:size|sz))?|breaker(?:\s+(?:size|rating))?|mccb(?:\s+rating)?|mcb|acb|rcbo|incomer\s+rating|rating|load)\s+(?:should|shld|do|to|is\s+needed|for)\b/i;

const ENG_UPSIZE_RE =
  /\b(?:upsize|upsze|downsize|upgrade|increase)\s+(?:the\s+)?(?:cable(?:\s+size)?|cble|sub-?main(?:\s+cable)?|feeder(?:\s+cable)?|breaker|mccb|mcb|acb|rcbo|incomer|rating)\b/i;

const ENG_PICK_SIZE_RE = /\b(?:pick|pck|choose|select|suggest|recommend)\s+(?:a\s+|the\s+)?size\s+for\b/i;

const UNSUPPORTED_ACTION_RE =
  /\b(?:export|exprt|upload|uplod|upld|download|dwnload|email|emil|emial|simulat(?:e|ion)|simlate|simulte|finite\s+element|3d|bim|ifc|revit|arc\s+flash|harmonics|lighting\s+lux|daylight|chilled\s+water|plumbing|fire\s+alarm\s+loop|invoice|gantt|weather\s+forecast|dark\s+mode|translate|site\s+inspection|cover\s+letter|restart\s+the\s+app|close\s+the\s+application)\b|(?<![a-z0-9-])hvac(?![a-z0-9-])|\border\s+(?:switchgear|materials?|equipment|cables?|panels?|breakers?)\b|\bprint\s+(?:all\b|the\s+(?:load|sld|boq|drawings?|project|cable|panel|floor)\b|(?:lv-mdb|lv-emdb|esmdb|emdb|emcc|smdb|mdb|mcc|edb|db)[\s-]?\w+)/i;

// Equipment the Assistant cannot add or edit (MV) and export formats it cannot produce.
const MV_EQUIPMENT_RE =
  /\bmv[-\s]?(?:unit|swg|switchgear|panel|ring|cable)\b|\bmv-[a-z0-9-]+\b|\brmus?\b|\bring\s+main\s+units?\b|\b\d+(?:\.\d+)?\s*kv\b/i;
const EXPORT_FORMAT_RE =
  /\b(?:csv|xlsx?|pdf|hard\s*copy|hardcopy|dump)\b|\b(?:e-?mail|mail|send|share)\b[^.]*\b(?:report|schedule|sheet|summary|table|figures|numbers)\b/i;

// "MV" as equipment ("the MV bus"), not the short verb of "mv DB-12 under SMDB-3".
const MV_NOUN_RE =
  /\bmv\b(?!\s+(?:all|every|each)\b|\s+(?:the\s+)?(?:(?:board|panel|circuit)\s+)?(?:lv-mdb|lv-emdb|esmdb|emdb|emcc|smdb|mdb|mcc|edb|db)[\s-]?[a-z]*\d)/gi;
// A size, rating or setting asked for on MV equipment is still an engineering value.
const MV_VALUE_RE =
  /\b(?:choose|pick|pck|size|sz|select|suggest|recommend|calculate|determine|set|dial\s+in|adjust|change|use|rate|estimate)\b.*\b(?:relays?|settings?|ratios?|ratings?|capacity|cables?|transformers?|impedance|tap\s+changer|breakers?|vcbs?|tms|idmt)\b/i;
const CONVERT_UNITS_RE = /\bconvert\s+(?:the\s+)?\d+(?:\.\d+)?\s*(?:k?va|k?w|mva|mw|hp|k?a|amps?|k?v|volts?|btu\w*|tr|tons?)\b/i;
const CHANGE_VALUE_RE =
  /\bchange\b.*\b(?:incomer|cables?|breakers?|mccb|mcb|acb|rcbo|loads?|demand|(?:power|demand|div(?:ersity)?)\s+factor|diversity|pf|df|cos\s+phi|ratings?|settings?)\b.*\bto\s+\.?\d/i;
const OFF_TOPIC_RE = /\b(?:draft|write)\s+(?:me\s+)?(?:a|an|the|my|our)\b|\bwhat\s+time\s+is\s+it\b/i;

// Adding a transformer is not a command the Assistant has; a room, area or load named after one is fine.
const CREATE_TRANSFORMER_RE =
  /\b(?:add|create|insert|place|draw|make|new|include|provide)\s+(?:(?:a|an|the|new|another|one|two|three|second|spare|extra|\d+|nos?\.?|step-?\s?(?:down|up)|main|power|distribution|isolation|auxiliary|dry[-\s]type|cast[-\s]resin|oil(?:[-\s](?:type|filled|immersed))?|mv|lv)\s+)*(?:transformers?|tx(?:-?\d+)?)\b(?!-?\d|\s+(?:rooms?|rm|yard|building|house|hall|bay|area|lights?|lighting|fans?|vent\w*|works|tower)\b)/i;

// A revision name such as "IFC stage 2" is not a request for an IFC file exchange.
const REVISION_CONTEXT_RE = /\b(?:revisions?|rev|release|released|issue|issued|stage|stamp|tender)\b/i;

// Read-only questions about a calculated figure (kVA, kW, demand, load, diversity) are safe.
const FIGURE_WORD_RE =
  /\b(?:kva|kw|demand|dmd|md|max(?:imum)?\s+dem(?:and)?|loads?|loading|diversity|peak)\b/i;
const FIGURE_CHANGE_VERB_RE =
  /\b(?:choose|pick|pck|size|sz|auto-?size|select|recommend|suggest|calculate|determine|assign|set|fit|install|put|use|rate|estimate|increase|decrease|reduce|raise|lower|bump|make|change|update|edit|adjust|modify|correct|fix|override|apply|add|enter|type|input|key|upsize|downsize|upgrade)\b/i;
const FIGURE_BLOCK_NOUN_RE =
  /\b(?:cable\s*(?:size|sz)|feeder\s+cables?|sub-?main\s+cables?|armoured\s+cables?|earth\s+cables?|conductor|cables?|cble|cbl|cpc|breakers?|brkr|mccbs?|mcbs?|acbs?|rcbos?|fuses?|isolator|protective\s+device|incomer|busbar|transformers?|ratings?|power\s+factor)\b/i;
const FIGURE_STATE_PHRASE_RE =
  /\b(?:currently|already|now|that\s+is|which\s+is|is|been)\s+(?:set|applied|used|assigned)\b/g;
const FIGURE_LEVEL_TOKEN_RE =
  /\b(?:level|lvl|floor|flr)\s*[a-z]?\d*[a-z]?\b|\b\d+\s*(?:st|nd|rd|th)?\s*(?:f|fl|floor)\b|\b[bg]\d+\b/g;
const BOARD_TAG_ANY_RE =
  /\b(?:lv-mdb|lv-emdb|esmdb|emdb|emcc|smdb|mdb|mcc|edb|db)[\s-]?\d+[a-z]?(?:-c\d+)?\b/gi;

// Loose edit sentences: delete-class and move-class verbs
const DELETE_CLASS_RE =
  /\b(?:delete|dlete|delte|del|remove|rmove|remov|rm|erase|wipe|scrap|purge|drop|clear|strip\s+out|get\s+rid\s+of)\b/i;
const MOVE_CLASS_RE = /\b(?:move|mve|mv|relocate|reparent|reassign|reconnect|shift)\b/i;
const OTHER_EDIT_RE =
  /\b(?:disconnect|replace|rplace|swap|swp|resize|rsze|resze|upsize|downsize|overwrite|merge|split)\b|\b(?:duplicate|dup|copy|clone)\s+.+\s+over\b/i;
const COLLECTIVE_RE =
  /\b(?:all|every|each|both|everything|everywhere)\b|\b(?:boards|panels|circuits|ways|dbs|smdbs|mdbs|emdbs|esmdbs|edbs|mccs|emccs)\b/i;

const CLAUSE_SPLIT_RE =
  /\s*(?:;\s*|\b(?:then|also)\b\s*|,\s+(?:and|then|also|plus)\b\s*|\b(?:and|plus)\b\s*|,\s+)/i;

const HUNDRED_AND_PROTECT_RE = /\b(hundred|thousand)\s+and\s+/gi;

const SKIP_BOARD_COUNT_RENAME_RE = new RegExp(
  `^(?:renumber|renumbr|renum|re-number|number|${RENAME_VERB_PAT}|call)\\b`,
  'i',
);

const SKIP_BOARD_COUNT_QUERY_RE =
  /^(?:how\s+many|what|which|list|show|open|go\s+to|goto|jump\s+to|take\s+me\s+to)\b/i;

const UNITS: Record<string, number> = {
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
};

const TENS: Record<string, number> = {
  twenty: 20,
  thirty: 30,
  forty: 40,
  fifty: 50,
  sixty: 60,
  seventy: 70,
  eighty: 80,
  ninety: 90,
};

const BOARD_NOUN_PAT =
  '(?:' +
  'main\\s+distribution\\s+boards?|main\\s+boards?|' +
  'emergency\\s+main\\s+distribution\\s+boards?|emergency\\s+main\\s+boards?|emergency\\s+mdbs?|' +
  'emergency\\s+sub[\\s-]main(?:\\s+distribution)?\\s+boards?|emergency\\s+sub[\\s-]mains?|emergency\\s+smdbs?|' +
  'sub[\\s-]main(?:\\s+distribution)?\\s+boards?|sub[\\s-]mains?|' +
  'final\\s+distribution\\s+boards?|final\\s+boards?|final\\s+dbs?|' +
  'emergency\\s+distribution\\s+boards?|emergency\\s+dbs?|emerg\\s+dbs?|' +
  'distribution\\s+boards?|tpn\\s+dbs?|spn\\s+dbs?|' +
  'emergency\\s+motor\\s+control\\s+cent(?:re|er)s?|emergency\\s+mccs?|' +
  'motor\\s+control\\s+cent(?:re|er)s?|' +
  'esmdbs?|emdbs?|emccs?|smdbs?|mdbs?|mccs?|edbs?|dbs?|' +
  'panels?|boards?' +
  ')';

const NUM_WORD_TOKEN =
  '(?:a|one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|thirteen|' +
  'fourteen|fifteen|sixteen|seventeen|eighteen|nineteen|twenty|thirty|forty|' +
  'fifty|sixty|seventy|eighty|ninety|hundred|thousand)';

const COUNT_BEFORE_BOARD_RE = new RegExp(
  `(?<!-)\\b(\\d+|${NUM_WORD_TOKEN}(?:[\\s-]+(?:and\\s+)?${NUM_WORD_TOKEN})*)` +
    `\\s+(?:(?:nos\\.?|no\\.?)\\s+)?${BOARD_NOUN_PAT}\\b`,
  'gi',
);

function firstLineOnly(text: unknown): string {
  if (typeof text !== 'string') return '';
  const nl = text.search(/[\r\n]/);
  const line = nl >= 0 ? text.slice(0, nl) : text;
  return line.trim();
}

function parseNumberPhrase(raw: string): number | null {
  const s = raw.trim().toLowerCase();
  if (/^\d+$/.test(s)) {
    return Number(s);
  }
  const tokens = s.split(/[\s-]+/).filter((t) => t && t !== 'and');
  if (tokens.length === 0) return null;
  if (tokens.length === 1 && tokens[0] === 'a') return 1;

  let total = 0;
  let current = 0;
  for (const tok of tokens) {
    if (tok === 'a') {
      current = current === 0 ? 1 : current;
    } else if (Object.prototype.hasOwnProperty.call(UNITS, tok)) {
      current += UNITS[tok];
    } else if (Object.prototype.hasOwnProperty.call(TENS, tok)) {
      current += TENS[tok];
    } else if (tok === 'hundred') {
      current = (current > 0 ? current : 1) * 100;
    } else if (tok === 'thousand') {
      current = (current > 0 ? current : 1) * 1000;
      total += current;
      current = 0;
    } else {
      return null;
    }
  }
  total += current;
  return total > 0 ? total : null;
}

function isFilteredQuestion(lower: string): boolean {
  return (
    COMPARISON_OP_RE.test(lower) &&
    METRIC_WORD_RE.test(lower) &&
    QUERY_SUBJECT_OR_CUE_RE.test(lower)
  );
}

function isEngineeringValue(lower: string): boolean {
  if (
    ENG_CABLE_CORE_RE.test(lower) ||
    ENG_MM2_RE.test(lower) ||
    ENG_BREAKER_PRE_RE.test(lower) ||
    ENG_BREAKER_POST_RE.test(lower) ||
    ENG_POWER_NUM_RE.test(lower) ||
    ENG_POWER_UNIT_RE.test(lower) ||
    ENG_LOAD_OF_RE.test(lower) ||
    ENG_AMPS_WORD_RE.test(lower) ||
    ENG_AMPS_SPACE_RE.test(lower) ||
    ENG_AMPS_COMPACT_RE.test(lower)
  ) {
    return true;
  }
  if (ENG_WHAT_SHOULD_RE.test(lower)) {
    return true;
  }
  if (ENG_UPSIZE_RE.test(lower) || ENG_PICK_SIZE_RE.test(lower)) {
    return true;
  }
  if (ENG_CHOOSE_VERB_RE.test(lower) && ENG_CHOOSE_NOUN_RE.test(lower)) {
    return true;
  }
  return false;
}

function totalRequestedBoards(lower: string): number {
  if (SKIP_BOARD_COUNT_RENAME_RE.test(lower) || SKIP_BOARD_COUNT_QUERY_RE.test(lower)) {
    return 0;
  }
  let total = 0;
  for (const m of lower.matchAll(COUNT_BEFORE_BOARD_RE)) {
    const val = parseNumberPhrase(m[1]);
    if (val !== null) {
      total += val;
    }
  }
  return total;
}

function validateRenameTarget(fromTag: string, rawTo: string): Reading | null {
  const toVal = rawTo.trim().toUpperCase();
  if (!toVal) return null;
  if (toVal.length > MAX_PANEL_NAME_LEN) {
    return {
      v: 1,
      type: 'refused',
      reason: 'not-supported',
      message: MSG_PANEL_NAME_TOO_LONG,
    };
  }
  if (!VALID_PANEL_NAME_RE.test(toVal)) {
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
    command: { kind: 'rename', mode: 'one', from: fromTag, to: toVal },
  };
}

function stripRenameTail(rawTo: string, isQuestionLead: boolean): string {
  let val = rawTo.trim();
  if (isQuestionLead && val.endsWith('?')) {
    val = val.slice(0, -1).trim();
  }
  const cleaned = val.replace(TRAILING_POLITE_RENAME_RE, '').trim();
  return cleaned || val;
}

function parseRenameOne(sentence: string): Reading | null {
  const line = firstLineOnly(sentence);
  if (!line) return null;
  const norm = normalizeSpaces(line);
  if (HARD_EDIT_VERB_RE.test(norm.toLowerCase())) return null;

  const isQuestionLead = QUESTION_LEAD_RE.test(norm);
  const stripped = norm.replace(POLITE_LEAD_RE, '').trim();

  const m = RENAME_ONE_RE.exec(stripped);
  if (m) {
    const rawFrom = m[1]
      .trim()
      .replace(/^(?:the\s+)?(?:panel|board)\s+/i, '')
      .trim();
    const fromTag = normalizeBoardTag(rawFrom);
    if (!fromTag) return null;
    const rawTo = stripRenameTail(m[2], isQuestionLead);
    return validateRenameTarget(fromTag, rawTo);
  }

  const cm = CALL_RENAME_RE.exec(stripped);
  if (cm) {
    const lead = CALL_LEAD_TAG_RE.exec(cm[1].trim());
    if (lead) {
      const fromTag = normalizeBoardTag(lead[1]);
      if (fromTag) {
        const rawTo = stripRenameTail(lead[2], isQuestionLead);
        return validateRenameTarget(fromTag, rawTo);
      }
    }
  }

  return null;
}

function splitClauses(norm: string): string[] {
  const protectedText = norm.replace(HUNDRED_AND_PROTECT_RE, '$1__AND__');
  return protectedText
    .split(CLAUSE_SPLIT_RE)
    .map((p) => p.replace(/__AND__/g, ' and ').trim())
    .filter(Boolean);
}

function distinctTargets(lower: string): number {
  const set = new Set<string>();
  for (const m of lower.matchAll(BOARD_TAG_ANY_RE)) {
    set.add(m[0].toLowerCase().replace(/[\s-]+/g, ''));
  }
  return set.size;
}

/**
 * True for one loose, single-target delete or move sentence (for example "scrap DB-65" or
 * "shift DB-619 onto the MDB-615 rising main"). The guard lets it through to the reader or the
 * model, and the change goes through the two confirmations. Several targets, collective words,
 * level moves, other edit verbs and a delete or move mixed with another action stay refused.
 */
export function isLooseSingleTargetChange(text: string): boolean {
  const lower = normalizeSpaces(firstLineOnly(text))
    .toLowerCase()
    .replace(MV_NOUN_RE, ' ')
    .replace(/^(?:(?:hi|hey|hello|ok|okay|please|pls|plz|kindly)[,\s]+)+/, '');
  if (!lower || OTHER_EDIT_RE.test(lower) || COLLECTIVE_RE.test(lower)) return false;
  if (!HARD_EDIT_VERB_RE.test(lower) && !SOFT_EDIT_TARGET_RE.test(lower)) return false;
  if (splitClauses(lower).length !== 1) return false;
  const del = DELETE_CLASS_RE.test(lower);
  const mov = MOVE_CLASS_RE.test(lower);
  if (del === mov) return false;
  const targets = distinctTargets(lower);
  return del ? targets === 1 : targets === 2;
}

/** A question about a calculated figure that gives no value and asks for no change. */
export function isReadOnlyFigureQuestion(lower: string): boolean {
  if (!FIGURE_WORD_RE.test(lower)) return false;
  const stated = lower.replace(FIGURE_STATE_PHRASE_RE, ' ');
  if (FIGURE_CHANGE_VERB_RE.test(stated) || FIGURE_BLOCK_NOUN_RE.test(stated)) return false;
  if (ENG_AMPS_WORD_RE.test(lower) || ENG_AMPS_SPACE_RE.test(lower) || ENG_AMPS_COMPACT_RE.test(lower)) {
    return false;
  }
  // Any figure typed in the sentence (outside board tags and levels) means a value is being given.
  const rest = stated.replace(BOARD_TAG_ANY_RE, ' ').replace(FIGURE_LEVEL_TOKEN_RE, ' ');
  return !/\d/.test(rest);
}

function guardClause(
  clause: string,
  maxBoards: number,
  looseChange: boolean,
  newOrder: boolean,
): Reading | null {
  const norm = normalizeSpaces(clause);
  if (!norm) return null;
  const typed = norm.toLowerCase();
  const lower = newOrder ? typed.replace(MV_NOUN_RE, ' ') : typed;
  const strippedLead = lower.replace(POLITE_LEAD_RE, '').trim();

  // 0. Safe rename commands pass unless they have an invalid target or a hard edit verb
  if (SAFE_RENAME_RE.test(strippedLead) && !HARD_EDIT_VERB_RE.test(lower)) {
    const parsedRename = parseRenameOne(norm);
    if (parsedRename && parsedRename.type === 'refused') {
      return parsedRename;
    }
    return null;
  }

  // 1. Change-history questions ("what changed today", "list changes") are never edits
  if (CHANGE_HISTORY_RE.test(lower) && !HARD_EDIT_VERB_RE.test(lower)) {
    return null;
  }

  // 1b. MV equipment, export formats, unit conversion and writing tasks are not something the Assistant can do
  if (newOrder) {
    const mv = lower !== typed || MV_EQUIPMENT_RE.test(typed);
    if ((mv && MV_VALUE_RE.test(typed)) || (CHANGE_VALUE_RE.test(typed) && !HARD_EDIT_VERB_RE.test(lower))) {
      return {
        v: 1,
        type: 'refused',
        reason: 'engineering-value',
        message: MSG_ENGINEERING_VALUE,
      };
    }
    if (mv || EXPORT_FORMAT_RE.test(typed) || CONVERT_UNITS_RE.test(typed) || OFF_TOPIC_RE.test(typed)) {
      return {
        v: 1,
        type: 'refused',
        reason: 'not-supported',
        message: MSG_NOT_SUPPORTED,
      };
    }
  }

  // 2. Indirect engineering-value upsize/downsize on cable/breaker/feeder before edit
  if (ENG_UPSIZE_RE.test(lower)) {
    return {
      v: 1,
      type: 'refused',
      reason: 'engineering-value',
      message: MSG_ENGINEERING_VALUE,
    };
  }

  // 3. Edit refusals (delete, remove, move, swap, replace, resize, duplicate-over, etc.)
  if (!looseChange && (HARD_EDIT_VERB_RE.test(lower) || SOFT_EDIT_TARGET_RE.test(lower))) {
    return {
      v: 1,
      type: 'refused',
      reason: 'edit',
      message: MSG_EDIT,
    };
  }
  if (CHANGE_EDIT_RE.test(lower)) {
    return {
      v: 1,
      type: 'refused',
      reason: 'edit',
      message: MSG_EDIT,
    };
  }

  // 4. Project summary & filtered metric questions pass (unless asking to estimate/choose values)
  if (
    (PROJECT_SUMMARY_RE.test(lower) && !ENG_CHOOSE_VERB_RE.test(lower)) ||
    isFilteredQuestion(lower)
  ) {
    return null;
  }

  // 5. Engineering-value refusals (ratings, cable sizes, breakers, loads, choosing/sizing)
  if (isEngineeringValue(lower) && !(newOrder && isReadOnlyFigureQuestion(lower))) {
    return {
      v: 1,
      type: 'refused',
      reason: 'engineering-value',
      message: MSG_ENGINEERING_VALUE,
    };
  }

  // 6. Unsupported actions (export, upload, email, simulate, 3D/BIM, etc.)
  if (
    UNSUPPORTED_ACTION_RE.test(
      newOrder && REVISION_CONTEXT_RE.test(lower) ? lower.replace(/\bifc\b/g, ' ') : lower,
    )
  ) {
    return {
      v: 1,
      type: 'refused',
      reason: 'not-supported',
      message: MSG_NOT_SUPPORTED,
    };
  }

  // 6b. Adding a transformer (after the engineering-value check, so "add a 500 kVA transformer" keeps that reason)
  if (newOrder && CREATE_TRANSFORMER_RE.test(lower)) {
    return {
      v: 1,
      type: 'refused',
      reason: 'not-supported',
      message: MSG_NOT_SUPPORTED,
    };
  }

  // 7. Too-many boards (> maxBoards in digits or words) in this clause
  if (totalRequestedBoards(strippedLead) > maxBoards) {
    return {
      v: 1,
      type: 'refused',
      reason: 'too-many',
      message: tooManyBoardsMessage(maxBoards),
    };
  }

  return null;
}

export function guardRequest(
  text: string,
  maxBoards: number = DEFAULT_MAX_BOARDS,
  allowChange = true,
): Reading | null {
  const line = firstLineOnly(text);
  if (!line || line.length > MAX_LINE_SCAN) return null;
  const norm = normalizeSpaces(line);

  if (allowChange && parseChangeSentence(norm)) return null;

  const looseChange = allowChange && isLooseSingleTargetChange(norm);
  const clauses = splitClauses(norm);
  for (const clause of clauses) {
    const res = guardClause(clause, maxBoards, looseChange, allowChange);
    if (res) return res;
  }

  // Sum requested boards across all non-query/non-renumber clauses (e.g. "30 SMDBs and 30 DBs")
  let totalBoards = 0;
  for (const clause of clauses) {
    const stripped = clause.toLowerCase().replace(POLITE_LEAD_RE, '').trim();
    totalBoards += totalRequestedBoards(stripped);
  }
  if (totalBoards > maxBoards) {
    return {
      v: 1,
      type: 'refused',
      reason: 'too-many',
      message: tooManyBoardsMessage(maxBoards),
    };
  }

  return null;
}
