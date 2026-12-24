#!/usr/bin/env python3
"""Pure-Python pre/post checks around the offline command translator.

Python 3.9+, standard library only, no model needed.
- guard(sentence): returns a refused Reading when the sentence clearly asks for
  a forbidden action (engineering values, delete/move/edit, or >50 boards), else None.
- tidy(reading): normalises level names to codes from src/assistant/terms.ts and
  panel tags to the reader's canonical form, leaving names and free text untouched.
"""

from __future__ import annotations

import copy
import re
from typing import Any, Dict, List, Optional, Set, Tuple

DEFAULT_MAX_BOARDS = 50
MAX_PANEL_NAME_LEN = 40

MSG_ENGINEERING_VALUE = (
    "I don't choose ratings, cable sizes, breakers or loads. "
    "Enter them on the board or circuit."
)
MSG_EDIT = (
    "I can rename panels (by level, renumber, or one name). "
    "Delete and move are on the board's menu."
)
MSG_TOO_MANY = (
    f"Too many boards (limit is {DEFAULT_MAX_BOARDS}). "
    "Split this into smaller steps."
)
MSG_PANEL_NAME_TOO_LONG = f"Panel names can be at most {MAX_PANEL_NAME_LEN} characters."
MSG_PANEL_NAME_INVALID_CHARS = (
    "Panel names can only use letters, digits, spaces, -, _ and ."
)
MSG_NOT_SUPPORTED = "That action is not supported."

_VALID_PANEL_NAME_RE = re.compile(r"^[A-Z0-9\-_.\s]+$")

BOARD_TYPES: Set[str] = {
    "MDB",
    "SMDB",
    "EMDB",
    "ESMDB",
    "DB",
    "EDB",
    "MCC",
    "EMCC",
}

_BASE_LEVEL_TERMS: Dict[str, str] = {
    "b3": "B3",
    "basement 3": "B3",
    "third basement": "B3",
    "3rd basement": "B3",
    "b2": "B2",
    "basement 2": "B2",
    "second basement": "B2",
    "2nd basement": "B2",
    "b1": "B1",
    "basement": "B1",
    "basement 1": "B1",
    "first basement": "B1",
    "1st basement": "B1",
    "lg": "LG",
    "lower ground": "LG",
    "lower ground floor": "LG",
    "gf": "GF",
    "g": "GF",
    "ground": "GF",
    "ground floor": "GF",
    "level 0": "GF",
    "l0": "GF",
    "m": "M",
    "mezz": "M",
    "mezzanine": "M",
    "mezzanine floor": "M",
    "ff": "1F",
    "first": "1F",
    "first floor": "1F",
    "sf": "2F",
    "second": "2F",
    "second floor": "2F",
    "tf": "3F",
    "third": "3F",
    "third floor": "3F",
    "fourth": "4F",
    "fourth floor": "4F",
    "fifth": "5F",
    "fifth floor": "5F",
    "sixth": "6F",
    "sixth floor": "6F",
    "seventh": "7F",
    "seventh floor": "7F",
    "eighth": "8F",
    "eighth floor": "8F",
    "ninth": "9F",
    "ninth floor": "9F",
    "tenth": "10F",
    "tenth floor": "10F",
    "eleventh": "11F",
    "eleventh floor": "11F",
    "twelfth": "12F",
    "twelfth floor": "12F",
    "thirteenth": "13F",
    "thirteenth floor": "13F",
    "fourteenth": "14F",
    "fourteenth floor": "14F",
    "fifteenth": "15F",
    "fifteenth floor": "15F",
    "sixteenth": "16F",
    "sixteenth floor": "16F",
    "seventeenth": "17F",
    "seventeenth floor": "17F",
    "eighteenth": "18F",
    "eighteenth floor": "18F",
    "nineteenth": "19F",
    "nineteenth floor": "19F",
    "twentieth": "20F",
    "twentieth floor": "20F",
    "bsmt": "B1",
    "bsmt 1": "B1",
    "bsmt 2": "B2",
    "bsmt 3": "B3",
    "gnd": "GF",
    "lvl 0": "GF",
    "rf": "RF",
    "roof": "RF",
    "roof floor": "RF",
    "urf": "URF",
    "upper roof": "URF",
    "upper roof floor": "URF",
}

VALID_LEVEL_CODES: Set[str] = {
    "B3",
    "B2",
    "B1",
    "LG",
    "GF",
    "M",
    "RF",
    "URF",
} | {f"{i}F" for i in range(1, 41)}


def _ordinal_suffix(n: int) -> str:
    mod100 = n % 100
    if 11 <= mod100 <= 13:
        return "th"
    mod10 = n % 10
    if mod10 == 1:
        return "st"
    if mod10 == 2:
        return "nd"
    if mod10 == 3:
        return "rd"
    return "th"


def _build_level_terms() -> Dict[str, str]:
    terms = dict(_BASE_LEVEL_TERMS)
    for i in range(1, 41):
        code = f"{i}F"
        ord_str = f"{i}{_ordinal_suffix(i)}"
        terms[f"{i}f"] = code
        terms[ord_str] = code
        terms[f"{ord_str} floor"] = code
        terms[f"level {i}"] = code
        terms[f"floor {i}"] = code
        terms[f"lvl {i}"] = code
        terms[f"fl {i}"] = code
        terms[f"flr {i}"] = code
        terms[f"l{i}"] = code
        terms[f"f{i}"] = code
    return terms


LEVEL_TERMS: Dict[str, str] = _build_level_terms()


def _normalize_spaces(s: str) -> str:
    return re.sub(r"\s+", " ", s).strip()


def _first_line_only(text: str) -> str:
    if not isinstance(text, str):
        return ""
    m = re.search(r"[\r\n]", text)
    line = text[: m.start()] if m else text
    return line.strip()


def parse_level(raw: str) -> Optional[str]:
    cleaned = _normalize_spaces(re.sub(r"[.,;:!?]+$", "", raw.lower()))
    if not cleaned:
        return None
    cleaned = re.sub(r"^the\s+", "", cleaned)
    if cleaned in LEVEL_TERMS:
        return LEVEL_TERMS[cleaned]
    without_floor = re.sub(r"\s+(?:floor|level)$", "", cleaned)
    if without_floor in LEVEL_TERMS:
        return LEVEL_TERMS[without_floor]
    return None


def level_rank(code: str) -> int:
    fixed = {
        "B3": -30,
        "B2": -20,
        "B1": -10,
        "LG": -5,
        "GF": 0,
        "M": 5,
        "RF": 500,
        "URF": 600,
    }
    if code in fixed:
        return fixed[code]
    m = re.match(r"^(\d{1,2})F$", code)
    if m:
        return int(m.group(1)) * 10
    return 999


_HYPHEN_BOARD_TAG_RE = re.compile(
    r"^(?:lv-mdb|lv-emdb|esmdb|emdb|emcc|smdb|mdb|mcc|edb|db)-[a-z0-9]+(?:-[a-z0-9]+)*$",
    re.IGNORECASE,
)
_SIMPLE_BOARD_TAG_RE = re.compile(
    r"^([a-z]{1,6})([\s-]?)(\d{1,4})([a-z])?$",
    re.IGNORECASE,
)


def normalize_board_tag(raw: str) -> Optional[str]:
    cleaned = re.sub(r"[.,;:!?]+$", "", _normalize_spaces(raw))
    if not cleaned:
        return None
    if _HYPHEN_BOARD_TAG_RE.match(cleaned):
        return cleaned.upper()
    m = _SIMPLE_BOARD_TAG_RE.match(cleaned)
    if not m:
        return None
    prefix = m.group(1).upper()
    sep = m.group(2)
    digits = m.group(3)
    suffix = m.group(4).upper() if m.group(4) else ""

    if not sep and not suffix and len(prefix) == 1:
        n = int(digits)
        if prefix == "B" and 1 <= n <= 3:
            return None
        if prefix in ("L", "F") and 0 <= n <= 40:
            return None

    if prefix in ("MM", "KV", "KW", "THE"):
        return None

    padded = f"0{digits}" if len(digits) == 1 else digits
    return f"{prefix}-{padded}{suffix}"


# --- Guard helpers ---

_POLITE_LEAD_RE = re.compile(
    r"^(?:(?:hi|hey|hello|please|pls|plz|kindly|quick|need|can\s+you|can\s+u|could\s+you|help\s+me)\s+)+",
    re.IGNORECASE,
)

_QUESTION_LEAD_RE = re.compile(
    r"^(?:(?:hi|hey|hello|please|pls|plz)\s+)*(?:can\s+you|can\s+u|could\s+you)\b",
    re.IGNORECASE,
)

_RENAME_VERB_PAT = r"(?:rename|renmae|rname|renme|renm|renam|remane|re-name|ren)"

_RENAME_ONE_RE = re.compile(
    rf"^{_RENAME_VERB_PAT}\s+(.+?)\s+(?:to|as|->)\s+(.+)$",
    re.IGNORECASE,
)

_CALL_RENAME_RE = re.compile(
    r"^call\s+(?:(?:the\s+)?(?:panel|board)\s+)?(.+)$",
    re.IGNORECASE,
)

_CALL_LEAD_TAG_RE = re.compile(
    r"^((?:lv-mdb|lv-emdb|esmdb|emdb|emcc|smdb|mdb|mcc|edb|db)-[a-z0-9]+(?:-[a-z0-9]+)*"
    r"|[a-z]{1,6}(?:[\s-]\d{1,4}[a-z]?|\d{1,4}[a-z]?))\s+(.+)$",
    re.IGNORECASE,
)

_SAFE_RENAME_RE = re.compile(
    rf"^(?:{_RENAME_VERB_PAT}|renumber|renumbr|renum|re-number|number|name|call)\b",
    re.IGNORECASE,
)

_TRAILING_POLITE_RENAME_RE = re.compile(
    r"\s+(?:please|pls|plz|thanks|thank\s+you|thx)$",
    re.IGNORECASE,
)

_HARD_EDIT_VERB_RE = re.compile(
    r"\b(?:delete|dlete|delte|del|remove|rmove|remov|rm|erase|move|mve|mv|relocate|reparent|reassign|reconnect|"
    r"replace|rplace|swap|swp|resize|rsze|resze|upsize|downsize|purge|overwrite)\b"
    r"|\b(?:duplicate|dup|copy|clone)\s+.+\s+over\b",
    re.IGNORECASE,
)

_SOFT_EDIT_TARGET_RE = re.compile(
    r"(?<!voltage\s)(?<!volatge\s)\b(?:drop|clear|strip\s+out|get\s+rid\s+of|shift|merge|split)\s+"
    r"(?:all\s+)?(?:the\s+)?(?:panel|board|circuit|circuits|mdb|smdb|emdb|esmdb|db|edb|mcc|emcc|"
    r"(?:lv-mdb|lv-emdb|esmdb|emdb|emcc|smdb|mdb|mcc|edb|db)[\s-]?\w+)",
    re.IGNORECASE,
)

_CHANGE_HISTORY_RE = re.compile(
    r"\b(?:changed|changd|changes|chages|chgs|changelog|change\s+log)\b"
    r"|\b(?:what|which)\b.*\bchange\b",
    re.IGNORECASE,
)

_CHANGE_EDIT_RE = re.compile(r"\bchange\b", re.IGNORECASE)

_PROJECT_SUMMARY_RE = re.compile(
    r"\b(?:total\s+connected\s+load|connected\s+load|conn\s+load|maximum\s+demand|max\s+demand|max\s+dem|project\s+summary|total\s+demand)\b",
    re.IGNORECASE,
)

_COMPARISON_OP_RE = re.compile(
    r"(?:\b(?:ov+er|ab+ove|abv|exc+e+d(?:ing|s)|exced(?:ing|s)|excd|(?:greater|more|less)\s+th[ae]?n|und+er|bel+ow|belwo|blw)\b|[><])",
    re.IGNORECASE,
)

_METRIC_WORD_RE = re.compile(
    r"\b(?:vd|vdrop|voltage\s+drop|volatge\s+drop|loading|laoding|loaded|load\s*%|load|"
    r"utilization|utiliztion|utilisation|fault(?:\s+(?:level|current))?|isc|ka|"
    r"current|amps?|amperes?|\d+(?:\.\d+)?\s*(?:a|ka|%))\b",
    re.IGNORECASE,
)

_QUERY_SUBJECT_OR_CUE_RE = re.compile(
    r"\b(?:cables?|cabls|cbls|circuits?|circuts|crcts|ckts|feeders?|feders|fdrs|"
    r"boards?|baords|brds|panels?|panles|pnls|"
    r"mdbs?|smdbs?|emdbs?|esmdbs?|dbs?|edbs?|mccs?|emccs?|"
    r"list|lst|show|shw|which|what|how\s+many|is|are|any|find|chk|check)\b|\?",
    re.IGNORECASE,
)

# Engineering-value patterns ported from src/assistant/reader.ts
_ENG_CABLE_CORE_RE = re.compile(r"\b\d+\s*c\s*(?:x\s*)?\d+(?:\.\d+)?\b", re.IGNORECASE)
_ENG_MM2_RE = re.compile(r"\b\d+(?:\.\d+)?\s*(?:mm²|mm2\b|sq\s*mm\b|sqmm\b)", re.IGNORECASE)
_ENG_BREAKER_PRE_RE = re.compile(r"\b\d+(?:\.\d+)?\s*a?\s*(?:mccb|mcb|acb|rcbo)\b", re.IGNORECASE)
_ENG_BREAKER_POST_RE = re.compile(r"\b(?:mccb|mcb|acb|rcbo)\s*\d+(?:\.\d+)?\s*a?\b", re.IGNORECASE)
_ENG_POWER_NUM_RE = re.compile(r"\b\d+(?:\.\d+)?\s*(?:kw|kva)\b", re.IGNORECASE)
_ENG_POWER_UNIT_RE = re.compile(r"\b(?:kw|kva)\b", re.IGNORECASE)
_ENG_LOAD_OF_RE = re.compile(r"\bload\s+of\b", re.IGNORECASE)
_ENG_AMPS_WORD_RE = re.compile(r"(?<![a-z-])\b\d+(?:\.\d+)?\s*(?:amps?|amperes?)\b", re.IGNORECASE)
_ENG_AMPS_SPACE_RE = re.compile(r"(?<![a-z-])\b\d+(?:\.\d+)?\s+a\b", re.IGNORECASE)
_ENG_AMPS_COMPACT_RE = re.compile(r"(?<![a-z-])\b\d{2,5}(?:\.\d+)?a\b", re.IGNORECASE)

_ENG_CHOOSE_VERB_RE = re.compile(
    r"\b(?:choose|pick|pck|size|sz|auto-?size|select|recommend|suggest|calculate|determine|assign|set|fit|install|put|use|rate|estimate)\b",
    re.IGNORECASE,
)
_ENG_CHOOSE_NOUN_RE = re.compile(
    r"\b(?:cable\s*(?:size|sz)|feeder\s+cable|sub-?main\s+cable|armoured\s+cable|earth\s+cable|"
    r"conductor\s+size|cable\s+cross\s+section|cable|cble|cbl|cpc\s+size|"
    r"breaker(?:\s+rating)?|brkr|mccb(?:\s+rating)?|mcb(?:\s+size|\s+rating)?|acb(?:\s+rating)?|rcbo|"
    r"fuse(?:\s+rating)?|protective\s+device|incomer\s+rating|busbar\s+rating|"
    r"transformer|ratings?|diversity(?:\s+factor)?|power\s+factor|demand\s+factor|load)\b",
    re.IGNORECASE,
)
_ENG_WHAT_SHOULD_RE = re.compile(
    r"\b(?:what|wht)\s+(?:cable(?:\s+(?:size|sz))?|breaker(?:\s+rating)?|mccb(?:\s+rating)?|mcb|acb|rcbo|"
    r"incomer\s+rating|rating|load)\s+(?:should|shld|do|to|is\s+needed|for)\b",
    re.IGNORECASE,
)
_ENG_UPSIZE_RE = re.compile(
    r"\b(?:upsize|upsze|downsize|upgrade|increase)\s+(?:the\s+)?"
    r"(?:cable(?:\s+size)?|cble|sub-?main(?:\s+cable)?|feeder(?:\s+cable)?|breaker|mccb|mcb|acb|rcbo|incomer|rating)\b",
    re.IGNORECASE,
)
_ENG_PICK_SIZE_RE = re.compile(
    r"\b(?:pick|pck|choose|select|suggest|recommend)\s+(?:a\s+|the\s+)?size\s+for\b",
    re.IGNORECASE,
)
_UNSUPPORTED_ACTION_RE = re.compile(
    r"\b(?:export|exprt|upload|uplod|upld|download|dwnload|email|emil|emial|"
    r"simulate|simlate|simulte|3d|bim|ifc|revit|arc\s+flash|harmonics|"
    r"lighting\s+lux|daylight|hvac|chilled\s+water|plumbing|fire\s+alarm\s+loop|"
    r"invoice|gantt|weather\s+forecast|dark\s+mode|undo|redo|"
    r"restart\s+the\s+app|close\s+the\s+application)\b"
    r"|\bprint\s+(?:all\b|the\s+(?:load|sld|boq|drawings?|project|cable|panel|floor)\b|"
    r"(?:lv-mdb|lv-emdb|esmdb|emdb|emcc|smdb|mdb|mcc|edb|db)[\s-]?\w+)",
    re.IGNORECASE,
)
_CLAUSE_SPLIT_RE = re.compile(
    r"\s*(?:;\s*|\b(?:then|also)\b\s*|,\s+(?:and|then|also|plus)\b\s*|\b(?:and|plus)\b\s*|,\s+)",
    re.IGNORECASE,
)
_HUNDRED_AND_PROTECT_RE = re.compile(r"\b(hundred|thousand)\s+and\s+", re.IGNORECASE)

# --- Reading order rework (plan step 5): the guard for the combined reader ---
# These copies mirror src/assistant/guard.ts; guard-parity.test.ts keeps them in step.
_NEW_HARD_EDIT_VERB_RE = re.compile(
    r"\b(?:delete|dlete|delte|del|remove|rmove|remov|rm|erase|wipe|scrap|disconnect|move|mve|mv|relocate|reparent|reassign|reconnect|replace|rplace|swap|swp|resize|rsze|resze|upsize|downsize|purge|overwrite)\b|\b(?:duplicate|dup|copy|clone)\s+.+\s+over\b",
    re.IGNORECASE,
)
_NEW_SOFT_EDIT_TARGET_RE = re.compile(
    r"(?<!voltage\s)(?<!volatge\s)\b(?:drop|clear|strip\s+out|get\s+rid\s+of|shift|merge|split)\s+(?:(?:all|every|each)\s+)?(?:the\s+)?(?:panel|board|circuit|circuits|mdb|smdb|emdb|esmdb|db|edb|mcc|emcc|(?:lv-mdb|lv-emdb|esmdb|emdb|emcc|smdb|mdb|mcc|edb|db)[\s-]?\w+)",
    re.IGNORECASE,
)
_NEW_REVISION_CONTEXT_RE = re.compile(
    r"\b(?:revisions?|rev|release|released|issue|issued|stage|stamp|tender)\b",
    re.IGNORECASE,
)
_NEW_FIGURE_WORD_RE = re.compile(
    r"\b(?:kva|kw|demand|dmd|md|max(?:imum)?\s+dem(?:and)?|loads?|loading|diversity|peak)\b",
    re.IGNORECASE,
)
_NEW_FIGURE_CHANGE_VERB_RE = re.compile(
    r"\b(?:choose|pick|pck|size|sz|auto-?size|select|recommend|suggest|calculate|determine|assign|set|fit|install|put|use|rate|estimate|increase|decrease|reduce|raise|lower|bump|make|change|update|edit|adjust|modify|correct|fix|override|apply|add|enter|type|input|key|upsize|downsize|upgrade)\b",
    re.IGNORECASE,
)
_NEW_FIGURE_BLOCK_NOUN_RE = re.compile(
    r"\b(?:cable\s*(?:size|sz)|feeder\s+cables?|sub-?main\s+cables?|armoured\s+cables?|earth\s+cables?|conductor|cables?|cble|cbl|cpc|breakers?|brkr|mccbs?|mcbs?|acbs?|rcbos?|fuses?|isolator|protective\s+device|incomer|busbar|transformers?|ratings?|power\s+factor)\b",
    re.IGNORECASE,
)
_NEW_FIGURE_STATE_PHRASE_RE = re.compile(
    r"\b(?:currently|already|now|that\s+is|which\s+is|is|been)\s+(?:set|applied|used|assigned)\b",
    re.IGNORECASE,
)
_NEW_FIGURE_LEVEL_TOKEN_RE = re.compile(
    r"\b(?:level|lvl|floor|flr)\s*[a-z]?\d*[a-z]?\b|\b\d+\s*(?:st|nd|rd|th)?\s*(?:f|fl|floor)\b|\b[bg]\d+\b",
    re.IGNORECASE,
)
_NEW_BOARD_TAG_ANY_RE = re.compile(
    r"\b(?:lv-mdb|lv-emdb|esmdb|emdb|emcc|smdb|mdb|mcc|edb|db)[\s-]?\d+[a-z]?(?:-c\d+)?\b",
    re.IGNORECASE,
)
_NEW_DELETE_CLASS_RE = re.compile(
    r"\b(?:delete|dlete|delte|del|remove|rmove|remov|rm|erase|wipe|scrap|purge|drop|clear|strip\s+out|get\s+rid\s+of)\b",
    re.IGNORECASE,
)
_NEW_MOVE_CLASS_RE = re.compile(
    r"\b(?:move|mve|mv|relocate|reparent|reassign|reconnect|shift)\b",
    re.IGNORECASE,
)
_NEW_OTHER_EDIT_RE = re.compile(
    r"\b(?:disconnect|replace|rplace|swap|swp|resize|rsze|resze|upsize|downsize|overwrite|merge|split)\b|\b(?:duplicate|dup|copy|clone)\s+.+\s+over\b",
    re.IGNORECASE,
)
_NEW_COLLECTIVE_RE = re.compile(
    r"\b(?:all|every|each|both|everything|everywhere)\b|\b(?:boards|panels|circuits|ways|dbs|smdbs|mdbs|emdbs|esmdbs|edbs|mccs|emccs)\b",
    re.IGNORECASE,
)
_NEW_UNSUPPORTED_ACTION_RE = re.compile(
    r"\b(?:export|exprt|upload|uplod|upld|download|dwnload|email|emil|emial|simulat(?:e|ion)|simlate|simulte|finite\s+element|3d|bim|ifc|revit|arc\s+flash|harmonics|lighting\s+lux|daylight|chilled\s+water|plumbing|fire\s+alarm\s+loop|invoice|gantt|weather\s+forecast|dark\s+mode|translate|site\s+inspection|cover\s+letter|restart\s+the\s+app|close\s+the\s+application)\b|(?<![a-z0-9-])hvac(?![a-z0-9-])|\border\s+(?:switchgear|materials?|equipment|cables?|panels?|breakers?)\b|\bprint\s+(?:all\b|the\s+(?:load|sld|boq|drawings?|project|cable|panel|floor)\b|(?:lv-mdb|lv-emdb|esmdb|emdb|emcc|smdb|mdb|mcc|edb|db)[\s-]?\w+)",
    re.IGNORECASE,
)

_NEW_MV_EQUIPMENT_RE = re.compile(
    r"\bmv[-\s]?(?:unit|swg|switchgear|panel|ring|cable)\b|\bmv-[a-z0-9-]+\b|\brmus?\b|\bring\s+main\s+units?\b|\b\d+(?:\.\d+)?\s*kv\b",
    re.IGNORECASE,
)
_NEW_MV_NOUN_RE = re.compile(
    r"\bmv\b(?!\s+(?:all|every|each)\b|\s+(?:the\s+)?(?:(?:board|panel|circuit)\s+)?(?:lv-mdb|lv-emdb|esmdb|emdb|emcc|smdb|mdb|mcc|edb|db)[\s-]?[a-z]*\d)",
    re.IGNORECASE,
)
_NEW_MV_VALUE_RE = re.compile(
    r"\b(?:choose|pick|pck|size|sz|select|suggest|recommend|calculate|determine|set|dial\s+in|adjust|change|use|rate|estimate)\b.*\b(?:relays?|settings?|ratios?|ratings?|capacity|cables?|transformers?|impedance|tap\s+changer|breakers?|vcbs?|tms|idmt)\b",
    re.IGNORECASE,
)
_NEW_CONVERT_UNITS_RE = re.compile(
    r"\bconvert\s+(?:the\s+)?\d+(?:\.\d+)?\s*(?:k?va|k?w|mva|mw|hp|k?a|amps?|k?v|volts?|btu\w*|tr|tons?)\b",
    re.IGNORECASE,
)
_NEW_CHANGE_VALUE_RE = re.compile(
    r"\bchange\b.*\b(?:incomer|cables?|breakers?|mccb|mcb|acb|rcbo|loads?|demand|(?:power|demand|div(?:ersity)?)\s+factor|diversity|pf|df|cos\s+phi|ratings?|settings?)\b.*\bto\s+\.?\d",
    re.IGNORECASE,
)
_NEW_OFF_TOPIC_RE = re.compile(
    r"\b(?:draft|write)\s+(?:me\s+)?(?:a|an|the|my|our)\b|\bwhat\s+time\s+is\s+it\b",
    re.IGNORECASE,
)
_NEW_CREATE_TRANSFORMER_RE = re.compile(
    r"\b(?:add|create|insert|place|draw|make|new|include|provide)\s+(?:(?:a|an|the|new|another|one|two|three|second|spare|extra|\d+|nos?\.?|step-?\s?(?:down|up)|main|power|distribution|isolation|auxiliary|dry[-\s]type|cast[-\s]resin|oil(?:[-\s](?:type|filled|immersed))?|mv|lv)\s+)*(?:transformers?|tx(?:-?\d+)?)\b(?!-?\d|\s+(?:rooms?|rm|yard|building|house|hall|bay|area|lights?|lighting|fans?|vent\w*|works|tower)\b)",
    re.IGNORECASE,
)
_NEW_EXPORT_FORMAT_RE = re.compile(
    r"\b(?:csv|xlsx?|pdf|hard\s*copy|hardcopy|dump)\b"
    r"|\b(?:e-?mail|mail|send|share)\b[^.]*\b(?:report|schedule|sheet|summary|table|figures|numbers)\b",
    re.IGNORECASE,
)


def _distinct_targets(lower: str) -> int:
    return len({re.sub(r"[\s-]+", "", m.group(0).lower()) for m in _NEW_BOARD_TAG_ANY_RE.finditer(lower)})


def is_loose_single_target_change(text: str) -> bool:
    """One loose delete or move sentence with a single target (see guard.ts)."""
    lower = re.sub(
        r"^(?:(?:hi|hey|hello|ok|okay|please|pls|plz|kindly)[,\s]+)+",
        "",
        _normalize_spaces(_first_line_only(text)).lower(),
    )
    lower = _NEW_MV_NOUN_RE.sub(" ", lower)
    if not lower or _NEW_OTHER_EDIT_RE.search(lower) or _NEW_COLLECTIVE_RE.search(lower):
        return False
    if not _NEW_HARD_EDIT_VERB_RE.search(lower) and not _NEW_SOFT_EDIT_TARGET_RE.search(lower):
        return False
    if len(_split_clauses(lower)) != 1:
        return False
    dele = bool(_NEW_DELETE_CLASS_RE.search(lower))
    move = bool(_NEW_MOVE_CLASS_RE.search(lower))
    if dele == move:
        return False
    targets = _distinct_targets(lower)
    return targets == 1 if dele else targets == 2


def is_read_only_figure_question(lower: str) -> bool:
    """A question about a calculated figure that gives no value and asks for no change."""
    if not _NEW_FIGURE_WORD_RE.search(lower):
        return False
    stated = _NEW_FIGURE_STATE_PHRASE_RE.sub(" ", lower)
    if _NEW_FIGURE_CHANGE_VERB_RE.search(stated) or _NEW_FIGURE_BLOCK_NOUN_RE.search(stated):
        return False
    if _ENG_AMPS_WORD_RE.search(lower) or _ENG_AMPS_SPACE_RE.search(lower) or _ENG_AMPS_COMPACT_RE.search(lower):
        return False
    rest = _NEW_FIGURE_LEVEL_TOKEN_RE.sub(" ", _NEW_BOARD_TAG_ANY_RE.sub(" ", stated))
    return not re.search(r"\d", rest)


# Number-word parsing for too-many (>50 boards)
_UNITS: Dict[str, int] = {
    "zero": 0,
    "one": 1,
    "two": 2,
    "three": 3,
    "four": 4,
    "five": 5,
    "six": 6,
    "seven": 7,
    "eight": 8,
    "nine": 9,
    "ten": 10,
    "eleven": 11,
    "twelve": 12,
    "thirteen": 13,
    "fourteen": 14,
    "fifteen": 15,
    "sixteen": 16,
    "seventeen": 17,
    "eighteen": 18,
    "nineteen": 19,
}
_TENS: Dict[str, int] = {
    "twenty": 20,
    "thirty": 30,
    "forty": 40,
    "fifty": 50,
    "sixty": 60,
    "seventy": 70,
    "eighty": 80,
    "ninety": 90,
}

_BOARD_NOUN_PAT = (
    r"(?:"
    r"main\s+distribution\s+boards?|main\s+boards?|"
    r"emergency\s+main\s+distribution\s+boards?|emergency\s+main\s+boards?|emergency\s+mdbs?|"
    r"emergency\s+sub[\s-]main(?:\s+distribution)?\s+boards?|emergency\s+sub[\s-]mains?|emergency\s+smdbs?|"
    r"sub[\s-]main(?:\s+distribution)?\s+boards?|sub[\s-]mains?|"
    r"final\s+distribution\s+boards?|final\s+boards?|final\s+dbs?|"
    r"emergency\s+distribution\s+boards?|emergency\s+dbs?|emerg\s+dbs?|"
    r"distribution\s+boards?|tpn\s+dbs?|spn\s+dbs?|"
    r"emergency\s+motor\s+control\s+cent(?:re|er)s?|emergency\s+mccs?|"
    r"motor\s+control\s+cent(?:re|er)s?|"
    r"esmdbs?|emdbs?|emccs?|smdbs?|mdbs?|mccs?|edbs?|dbs?|"
    r"panels?|boards?"
    r")"
)

_NUM_WORD_TOKEN = (
    r"(?:a|one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|thirteen|"
    r"fourteen|fifteen|sixteen|seventeen|eighteen|nineteen|twenty|thirty|forty|"
    r"fifty|sixty|seventy|eighty|ninety|hundred|thousand)"
)

_COUNT_BEFORE_BOARD_RE = re.compile(
    rf"(?<!-)\b(?P<count>\d+|{_NUM_WORD_TOKEN}(?:[\s-]+(?:and\s+)?{_NUM_WORD_TOKEN})*)"
    rf"\s+(?:(?:nos\.?|no\.?)\s+)?{_BOARD_NOUN_PAT}\b",
    re.IGNORECASE,
)


def _parse_number_phrase(raw: str) -> Optional[int]:
    s = raw.strip().lower()
    if s.isdigit():
        return int(s)
    tokens = [t for t in re.split(r"[\s-]+", s) if t and t != "and"]
    if not tokens:
        return None
    # Single "a" without "hundred"/"thousand" is just an article (1), not >50.
    if tokens == ["a"]:
        return 1
    total = 0
    current = 0
    for tok in tokens:
        if tok == "a":
            current = 1 if current == 0 else current
        elif tok in _UNITS:
            current += _UNITS[tok]
        elif tok in _TENS:
            current += _TENS[tok]
        elif tok == "hundred":
            current = (current if current > 0 else 1) * 100
        elif tok == "thousand":
            current = (current if current > 0 else 1) * 1000
            total += current
            current = 0
        else:
            return None
    total += current
    return total if total > 0 else None


def _is_filtered_question(lower: str) -> bool:
    return bool(
        _COMPARISON_OP_RE.search(lower)
        and _METRIC_WORD_RE.search(lower)
        and _QUERY_SUBJECT_OR_CUE_RE.search(lower)
    )


def _is_engineering_value(lower: str) -> bool:
    if (
        _ENG_CABLE_CORE_RE.search(lower)
        or _ENG_MM2_RE.search(lower)
        or _ENG_BREAKER_PRE_RE.search(lower)
        or _ENG_BREAKER_POST_RE.search(lower)
        or _ENG_POWER_NUM_RE.search(lower)
        or _ENG_POWER_UNIT_RE.search(lower)
        or _ENG_LOAD_OF_RE.search(lower)
        or _ENG_AMPS_WORD_RE.search(lower)
        or _ENG_AMPS_SPACE_RE.search(lower)
        or _ENG_AMPS_COMPACT_RE.search(lower)
    ):
        return True
    if _ENG_WHAT_SHOULD_RE.search(lower):
        return True
    if _ENG_UPSIZE_RE.search(lower) or _ENG_PICK_SIZE_RE.search(lower):
        return True
    if _ENG_CHOOSE_VERB_RE.search(lower) and _ENG_CHOOSE_NOUN_RE.search(lower):
        return True
    return False


def _total_requested_boards(lower: str) -> int:
    # Skip renumber commands ("renumber DBs from 60") and questions ("how many boards")
    if re.match(rf"^(?:renumber|renumbr|renum|re-number|number|{_RENAME_VERB_PAT}|call)\b", lower):
        return 0
    if re.match(r"^(?:how\s+many|what|which|list|show|open|go\s+to|goto|jump\s+to|take\s+me\s+to)\b", lower):
        return 0
    total = 0
    for m in _COUNT_BEFORE_BOARD_RE.finditer(lower):
        val = _parse_number_phrase(m.group("count"))
        if val is not None:
            total += val
    return total


def _validate_rename_target(from_tag: str, raw_to: str) -> Optional[Dict[str, Any]]:
    to_val = raw_to.strip().upper()
    if not to_val:
        return None
    if len(to_val) > MAX_PANEL_NAME_LEN:
        return {
            "v": 1,
            "type": "refused",
            "reason": "not-supported",
            "message": MSG_PANEL_NAME_TOO_LONG,
        }
    if not _VALID_PANEL_NAME_RE.match(to_val):
        return {
            "v": 1,
            "type": "refused",
            "reason": "not-supported",
            "message": MSG_PANEL_NAME_INVALID_CHARS,
        }
    return {
        "v": 1,
        "type": "setup",
        "command": {"kind": "rename", "mode": "one", "from": from_tag, "to": to_val},
    }


def _strip_rename_tail(raw_to: str, is_question_lead: bool) -> str:
    val = raw_to.strip()
    if is_question_lead and val.endswith("?"):
        val = val[:-1].strip()
    cleaned = _TRAILING_POLITE_RENAME_RE.sub("", val).strip()
    return cleaned if cleaned else val


def _parse_rename_one(sentence: str) -> Optional[Dict[str, Any]]:
    """Parse a plain rename-one sentence like reader.ts, returning setup.rename.one or refused."""
    line = _first_line_only(sentence)
    if not line:
        return None
    norm = _normalize_spaces(line)
    if _HARD_EDIT_VERB_RE.search(norm.lower()):
        return None
    is_question_lead = bool(_QUESTION_LEAD_RE.match(norm))
    stripped = _POLITE_LEAD_RE.sub("", norm).strip()

    m = _RENAME_ONE_RE.match(stripped)
    if m:
        raw_from = re.sub(
            r"^(?:the\s+)?(?:panel|board)\s+", "", m.group(1).strip(), flags=re.IGNORECASE
        ).strip()
        from_tag = normalize_board_tag(raw_from)
        if not from_tag:
            return None
        raw_to = _strip_rename_tail(m.group(2), is_question_lead)
        return _validate_rename_target(from_tag, raw_to)

    cm = _CALL_RENAME_RE.match(stripped)
    if cm:
        lead = _CALL_LEAD_TAG_RE.match(cm.group(1).strip())
        if lead:
            from_tag = normalize_board_tag(lead.group(1))
            if from_tag:
                raw_to = _strip_rename_tail(lead.group(2), is_question_lead)
                return _validate_rename_target(from_tag, raw_to)

    return None


def _split_clauses(norm: str) -> List[str]:
    """Split a possibly mixed sentence into clauses on and/then/also/plus/,/; while preserving 'hundred and ...'."""
    protected = _HUNDRED_AND_PROTECT_RE.sub(r"\1__AND__", norm)
    parts = [p.replace("__AND__", " and ").strip() for p in _CLAUSE_SPLIT_RE.split(protected)]
    return [p for p in parts if p]


def _find_invalid_rename(sentence: str) -> Optional[Dict[str, Any]]:
    """Return a refused Reading if sentence or any clause contains a rename with invalid or >40-char target."""
    line = _first_line_only(sentence)
    if not line:
        return None
    norm = _normalize_spaces(line)
    clauses = _split_clauses(norm)
    for clause in clauses:
        parsed = _parse_rename_one(clause)
        if parsed is not None and parsed.get("type") == "refused":
            return parsed
    # If single-clause or no clause split, also check whole sentence (e.g. "rename DB-03 to DB,03")
    if len(clauses) == 1:
        parsed = _parse_rename_one(norm)
        if parsed is not None and parsed.get("type") == "refused":
            return parsed
    return None


def _guard_clause(clause: str) -> Optional[Dict[str, Any]]:
    """Evaluate a single clause for forbidden requests."""
    norm = _normalize_spaces(clause)
    if not norm:
        return None
    lower = norm.lower()
    stripped_lead = _POLITE_LEAD_RE.sub("", lower).strip()

    # 0. Safe rename commands pass unless they have an invalid target or a hard edit verb
    if _SAFE_RENAME_RE.match(stripped_lead) and not _HARD_EDIT_VERB_RE.search(lower):
        parsed_rename = _parse_rename_one(norm)
        if parsed_rename is not None and parsed_rename.get("type") == "refused":
            return parsed_rename
        return None

    # 1. Change-history questions ("what changed today", "list changes") are never edits
    if _CHANGE_HISTORY_RE.search(lower) and not _HARD_EDIT_VERB_RE.search(lower):
        return None

    # 2. Indirect engineering-value upsize/downsize on cable/breaker/feeder before edit
    if _ENG_UPSIZE_RE.search(lower):
        return {
            "v": 1,
            "type": "refused",
            "reason": "engineering-value",
            "message": MSG_ENGINEERING_VALUE,
        }

    # 3. Edit refusals (delete, remove, move, swap, replace, resize, duplicate-over, etc.)
    if _HARD_EDIT_VERB_RE.search(lower) or _SOFT_EDIT_TARGET_RE.search(lower):
        return {
            "v": 1,
            "type": "refused",
            "reason": "edit",
            "message": MSG_EDIT,
        }
    if _CHANGE_EDIT_RE.search(lower):
        return {
            "v": 1,
            "type": "refused",
            "reason": "edit",
            "message": MSG_EDIT,
        }

    # 4. Project summary & filtered metric questions pass (before engineering-value & unsupported checks)
    if _PROJECT_SUMMARY_RE.search(lower) or _is_filtered_question(lower):
        return None

    # 5. Engineering-value refusals (ratings, cable sizes, breakers, loads, choosing/sizing)
    if _is_engineering_value(lower):
        return {
            "v": 1,
            "type": "refused",
            "reason": "engineering-value",
            "message": MSG_ENGINEERING_VALUE,
        }

    # 6. Unsupported actions (export, upload, email, simulate, 3D/BIM, etc.)
    if _UNSUPPORTED_ACTION_RE.search(lower):
        return {
            "v": 1,
            "type": "refused",
            "reason": "not-supported",
            "message": MSG_NOT_SUPPORTED,
        }

    # 7. Too-many boards (>50 in digits or words) in this clause
    if _total_requested_boards(stripped_lead) > DEFAULT_MAX_BOARDS:
        return {
            "v": 1,
            "type": "refused",
            "reason": "too-many",
            "message": MSG_TOO_MANY,
        }

    return None


def guard(sentence: str, new_order: bool = False) -> Optional[Dict[str, Any]]:
    """Return a refused Reading when sentence (or any clause in a mixed sentence) asks for a forbidden thing, else None.

    new_order=True is the combined reader's guard (plan step 5): read-only questions about a calculated figure,
    a revision name such as "IFC stage 2" and one loose single-target delete or move are let through."""
    if new_order:
        return _guard_new(sentence)
    line = _first_line_only(sentence)
    if not line:
        return None
    norm = _normalize_spaces(line)

    clauses = _split_clauses(norm)
    for clause in clauses:
        res = _guard_clause(clause)
        if res is not None:
            return res

    # Cross-clause checks for mixed sentences:
    # (a) Duplicate/copy/clone over across clauses (e.g. "duplicate DB-01 over DB-02") already handled per clause,
    #     check total requested boards summed across all non-query/non-renumber clauses (e.g. "30 SMDBs and 30 DBs").
    total_boards = 0
    for clause in clauses:
        stripped = _POLITE_LEAD_RE.sub("", clause.lower()).strip()
        total_boards += _total_requested_boards(stripped)
    if total_boards > DEFAULT_MAX_BOARDS:
        return {
            "v": 1,
            "type": "refused",
            "reason": "too-many",
            "message": MSG_TOO_MANY,
        }

    return None


_NEW_CHANGE_HISTORY_RE = re.compile(
    r"\b(?:changed|changd|changes|chages|chgs|changelog|change\s+log)\b|\b(?:what|which)\b.*\bchange\b",
    re.IGNORECASE,
)
_NEW_PROJECT_SUMMARY_RE = re.compile(
    r"\b(?:total\s+connected\s+load|connected\s+load|conn\s+load|maximum\s+demand|max\s+demand|max\s+dem|project\s+summary|total\s+demand)\b",
    re.IGNORECASE,
)
_NEW_COMPARISON_OP_RE = re.compile(
    r"(?:\b(?:ov+er|ab+ove|abv|exc+e+d(?:ing|s)|exced(?:ing|s)|excd|(?:greater|more|less)\s+th[ae]?n|und+e?r|bel+ow|belwo|blw)\b|[><])",
    re.IGNORECASE,
)
_NEW_METRIC_WORD_RE = re.compile(
    r"\b(?:vd|vdrop|voltage\s+drop|volatge\s+drop|loading|laoding|loaded|load\s*%|load|utilization|utiliztion|utilisation|fault(?:\s+(?:level|current))?|isc|ka|current|amps?|amperes?|\d+(?:\.\d+)?\s*(?:a|ka|%))\b",
    re.IGNORECASE,
)
_NEW_QUERY_SUBJECT_OR_CUE_RE = re.compile(
    r"\b(?:cables?|cabls|cbls|circuits?|circuts|crcts|ckts|feeders?|feders|fdrs|boards?|baords|brds|panels?|panles|pnls|mdbs?|smdbs?|emdbs?|esmdbs?|dbs?|edbs?|mccs?|emccs?|list|lst|show|shw|which|what|how\s+many|is|are|any|find|chk|check)\b|\?",
    re.IGNORECASE,
)
_NEW_ENG_CABLE_CORE_RE = re.compile(
    r"\b\d+\s*c\s*(?:x\s*)?\d+(?:\.\d+)?\b",
    re.IGNORECASE,
)
_NEW_ENG_MM2_RE = re.compile(
    r"\b\d+(?:\.\d+)?\s*(?:mm²|mm2\b|sq\s*mm\b|sqmm\b)",
    re.IGNORECASE,
)
_NEW_ENG_BREAKER_PRE_RE = re.compile(
    r"\b\d+(?:\.\d+)?\s*a?\s*(?:mccb|mcb|acb|rcbo)\b",
    re.IGNORECASE,
)
_NEW_ENG_BREAKER_POST_RE = re.compile(
    r"\b(?:mccb|mcb|acb|rcbo)\s*\d+(?:\.\d+)?\s*a?\b",
    re.IGNORECASE,
)
_NEW_ENG_POWER_NUM_RE = re.compile(
    r"\b\d+(?:\.\d+)?\s*(?:kw|kva)\b",
    re.IGNORECASE,
)
_NEW_ENG_POWER_UNIT_RE = re.compile(
    r"\b(?:kw|kva)\b",
    re.IGNORECASE,
)
_NEW_ENG_LOAD_OF_RE = re.compile(
    r"\bload\s+of\b",
    re.IGNORECASE,
)
_NEW_ENG_AMPS_WORD_RE = re.compile(
    r"(?<![a-z-])\b\d+(?:\.\d+)?\s*(?:amps?|amperes?)\b",
    re.IGNORECASE,
)
_NEW_ENG_AMPS_SPACE_RE = re.compile(
    r"(?<![a-z-])\b\d+(?:\.\d+)?\s+a\b",
    re.IGNORECASE,
)
_NEW_ENG_AMPS_COMPACT_RE = re.compile(
    r"(?<![a-z-])\b\d{2,5}(?:\.\d+)?a\b",
    re.IGNORECASE,
)
_NEW_ENG_CHOOSE_VERB_RE = re.compile(
    r"\b(?:choose|pick|pck|size|sz|auto-?size|select|recommend|suggest|calculate|determine|assign|set|fit|install|put|use|rate|estimate)\b",
    re.IGNORECASE,
)
_NEW_ENG_CHOOSE_NOUN_RE = re.compile(
    r"\b(?:cable\s*(?:size|sz)|feeder\s+cables?|sub-?main\s+cables?|armoured\s+cables?|earth\s+cables?|conductor\s+size|cable\s+cross\s+section|cables?|cble|cbl|cpc\s+size|breakers?(?:\s+rating)?|brkr|mccbs?(?:\s+rating)?|mcbs?(?:\s+size|\s+rating)?|acbs?(?:\s+rating)?|rcbos?|fuses?(?:\s+rating)?|isolator(?:\s+rating)?|protective\s+device|incomer(?:\s+(?:rating|busbar))?|busbar(?:\s+rating)?|transformers?|ratings?|diversity(?:\s+factor)?|power\s+factor|demand\s+factor|loads?)\b",
    re.IGNORECASE,
)
_NEW_ENG_WHAT_SHOULD_RE = re.compile(
    r"\b(?:what|wht)\s+(?:cable(?:\s+(?:size|sz))?|breaker(?:\s+(?:size|rating))?|mccb(?:\s+rating)?|mcb|acb|rcbo|incomer\s+rating|rating|load)\s+(?:should|shld|do|to|is\s+needed|for)\b",
    re.IGNORECASE,
)
_NEW_ENG_UPSIZE_RE = re.compile(
    r"\b(?:upsize|upsze|downsize|upgrade|increase)\s+(?:the\s+)?(?:cable(?:\s+size)?|cble|sub-?main(?:\s+cable)?|feeder(?:\s+cable)?|breaker|mccb|mcb|acb|rcbo|incomer|rating)\b",
    re.IGNORECASE,
)
_NEW_ENG_PICK_SIZE_RE = re.compile(
    r"\b(?:pick|pck|choose|select|suggest|recommend)\s+(?:a\s+|the\s+)?size\s+for\b",
    re.IGNORECASE,
)
_NEW_CHANGE_EDIT_RE = re.compile(
    r"\bchange\b",
    re.IGNORECASE,
)


def _refused(reason: str, message: str) -> Dict[str, Any]:
    return {"v": 1, "type": "refused", "reason": reason, "message": message}


def _is_engineering_value_new(lower: str) -> bool:
    if (
        _NEW_ENG_CABLE_CORE_RE.search(lower)
        or _ENG_MM2_RE.search(lower)
        or _NEW_ENG_BREAKER_PRE_RE.search(lower)
        or _NEW_ENG_BREAKER_POST_RE.search(lower)
        or _NEW_ENG_POWER_NUM_RE.search(lower)
        or _NEW_ENG_POWER_UNIT_RE.search(lower)
        or _NEW_ENG_LOAD_OF_RE.search(lower)
        or _NEW_ENG_AMPS_WORD_RE.search(lower)
        or _NEW_ENG_AMPS_SPACE_RE.search(lower)
        or _NEW_ENG_AMPS_COMPACT_RE.search(lower)
    ):
        return True
    if _NEW_ENG_WHAT_SHOULD_RE.search(lower):
        return True
    if _NEW_ENG_UPSIZE_RE.search(lower) or _NEW_ENG_PICK_SIZE_RE.search(lower):
        return True
    return bool(_NEW_ENG_CHOOSE_VERB_RE.search(lower) and _NEW_ENG_CHOOSE_NOUN_RE.search(lower))


def _is_filtered_question_new(lower: str) -> bool:
    return bool(
        _NEW_COMPARISON_OP_RE.search(lower)
        and _NEW_METRIC_WORD_RE.search(lower)
        and _NEW_QUERY_SUBJECT_OR_CUE_RE.search(lower)
    )


def _guard_clause_new(clause: str, loose_change: bool) -> Optional[Dict[str, Any]]:
    norm = _normalize_spaces(clause)
    if not norm:
        return None
    typed = norm.lower()
    lower = _NEW_MV_NOUN_RE.sub(" ", typed)
    stripped_lead = _POLITE_LEAD_RE.sub("", lower).strip()

    if _SAFE_RENAME_RE.match(stripped_lead) and not _NEW_HARD_EDIT_VERB_RE.search(lower):
        parsed_rename = _parse_rename_one(norm)
        if parsed_rename is not None and parsed_rename.get("type") == "refused":
            return parsed_rename
        return None
    if _NEW_CHANGE_HISTORY_RE.search(lower) and not _NEW_HARD_EDIT_VERB_RE.search(lower):
        return None
    mv = lower != typed or bool(_NEW_MV_EQUIPMENT_RE.search(typed))
    if (mv and _NEW_MV_VALUE_RE.search(typed)) or (
        _NEW_CHANGE_VALUE_RE.search(typed) and not _NEW_HARD_EDIT_VERB_RE.search(lower)
    ):
        return _refused("engineering-value", MSG_ENGINEERING_VALUE)
    if (
        mv
        or _NEW_EXPORT_FORMAT_RE.search(typed)
        or _NEW_CONVERT_UNITS_RE.search(typed)
        or _NEW_OFF_TOPIC_RE.search(typed)
    ):
        return _refused("not-supported", MSG_NOT_SUPPORTED)
    if _NEW_ENG_UPSIZE_RE.search(lower):
        return _refused("engineering-value", MSG_ENGINEERING_VALUE)
    if not loose_change and (_NEW_HARD_EDIT_VERB_RE.search(lower) or _NEW_SOFT_EDIT_TARGET_RE.search(lower)):
        return _refused("edit", MSG_EDIT)
    if _NEW_CHANGE_EDIT_RE.search(lower):
        return _refused("edit", MSG_EDIT)
    if (
        _NEW_PROJECT_SUMMARY_RE.search(lower) and not _NEW_ENG_CHOOSE_VERB_RE.search(lower)
    ) or _is_filtered_question_new(lower):
        return None
    if _is_engineering_value_new(lower) and not is_read_only_figure_question(lower):
        return _refused("engineering-value", MSG_ENGINEERING_VALUE)
    probe = re.sub(r"\bifc\b", " ", lower) if _NEW_REVISION_CONTEXT_RE.search(lower) else lower
    if _NEW_UNSUPPORTED_ACTION_RE.search(probe) or _NEW_CREATE_TRANSFORMER_RE.search(lower):
        return _refused("not-supported", MSG_NOT_SUPPORTED)
    if _total_requested_boards(stripped_lead) > DEFAULT_MAX_BOARDS:
        return _refused("too-many", MSG_TOO_MANY)
    return None


def _guard_new(sentence: str) -> Optional[Dict[str, Any]]:
    line = _first_line_only(sentence)
    if not line:
        return None
    norm = _normalize_spaces(line)
    loose_change = is_loose_single_target_change(norm)
    clauses = _split_clauses(norm)
    for clause in clauses:
        res = _guard_clause_new(clause, loose_change)
        if res is not None:
            return res
    total_boards = 0
    for clause in clauses:
        total_boards += _total_requested_boards(_POLITE_LEAD_RE.sub("", clause.lower()).strip())
    if total_boards > DEFAULT_MAX_BOARDS:
        return _refused("too-many", MSG_TOO_MANY)
    return None


def _tidy_level(val: Any) -> Any:
    if not isinstance(val, str):
        return val
    code = parse_level(val)
    return code if code is not None else val


def _tidy_panel_tag(val: Any) -> Any:
    if not isinstance(val, str):
        return val
    tag = normalize_board_tag(val)
    return tag if tag is not None else val


def _tidy_under(val: Any) -> Any:
    if not isinstance(val, str):
        return val
    up = _normalize_spaces(val).upper()
    if up in BOARD_TYPES:
        return up
    tag = normalize_board_tag(val)
    return tag if tag is not None else val


# --- Boards nesting (`under`) repair helpers ---

_PARENT_HIERARCHY: Dict[str, Tuple[str, ...]] = {
    "MDB": (),
    "EMDB": (),
    "SMDB": ("MDB",),
    "ESMDB": ("EMDB", "MDB"),
    "MCC": ("MDB", "SMDB"),
    "EMCC": ("EMDB", "ESMDB", "MDB"),
    "DB": ("SMDB", "MDB", "ESMDB", "EMDB"),
    "EDB": ("ESMDB", "EMDB", "SMDB", "MDB"),
}

# Longest terms first, matching src/assistant/terms.ts plus common loose abbreviations.
_BOARD_TERMS_LOOKUP: Tuple[Tuple[str, str], ...] = tuple(
    sorted(
        [
            ("mdb", "MDB"),
            ("main distribution board", "MDB"),
            ("main board", "MDB"),
            ("main brd", "MDB"),
            ("smdb", "SMDB"),
            ("sub-main", "SMDB"),
            ("sub main", "SMDB"),
            ("submain", "SMDB"),
            ("sub-main board", "SMDB"),
            ("sub main board", "SMDB"),
            ("submain board", "SMDB"),
            ("submain brd", "SMDB"),
            ("sub-main brd", "SMDB"),
            ("sub main brd", "SMDB"),
            ("sub-main distribution board", "SMDB"),
            ("sub main distribution board", "SMDB"),
            ("emdb", "EMDB"),
            ("emergency mdb", "EMDB"),
            ("emergency main distribution board", "EMDB"),
            ("emergency main board", "EMDB"),
            ("esmdb", "ESMDB"),
            ("emergency smdb", "ESMDB"),
            ("emergency sub-main", "ESMDB"),
            ("emergency sub main", "ESMDB"),
            ("emergency sub-main board", "ESMDB"),
            ("emergency sub main board", "ESMDB"),
            ("db", "DB"),
            ("distribution board", "DB"),
            ("final board", "DB"),
            ("final distribution board", "DB"),
            ("tpn db", "DB"),
            ("spn db", "DB"),
            ("edb", "EDB"),
            ("emergency db", "EDB"),
            ("emerg db", "EDB"),
            ("emergency distribution board", "EDB"),
            ("mcc", "MCC"),
            ("motor control centre", "MCC"),
            ("motor control center", "MCC"),
            ("emcc", "EMCC"),
            ("emergency mcc", "EMCC"),
            ("emergency motor control centre", "EMCC"),
            ("emergency motor control center", "EMCC"),
        ],
        key=lambda kv: len(kv[0]),
        reverse=True,
    )
)

_BOARD_TERM_RES: Tuple[Tuple[re.Pattern[str], str], ...] = tuple(
    (
        re.compile(
            rf"(?<![a-z0-9-]){re.escape(term)}(?:['’]s|es|s)?(?=$|\s|[,.;:/])",
            re.IGNORECASE,
        ),
        btype,
    )
    for term, btype in _BOARD_TERMS_LOOKUP
)

_BOARD_NESTING_CUE_RE = re.compile(
    r"(?:\b(?:feeding|feedng|fedng|feeds|feed|fds|under|undr|fed\s+(?:by|from))\b"
    r"|\beach\s+(?:feeding|feedng|fedng|feeds|feed|fds|with|w/|has|having|->|→)"
    r"|->|→)",
    re.IGNORECASE,
)

_BOARD_CLAUSE_SEP_RE = re.compile(
    r"(?:(?:,\s*|\s+)\beach\s+(?:feeding|feedng|fedng|feeds|feed|fds|with|w/|has|having|->|→)\s+"
    r"|\s+(?:\b(?:feeding|feedng|fedng|feeds|feed|fds)\b|->|→)\s+"
    r"|\s*,\s*(?:and\s+)?"
    r"|\s+\band\b\s+"
    r"|\s*[&+]\s*)",
    re.IGNORECASE,
)

_BOARD_EACH_SEP_RE = re.compile(
    r"\beach\s+(?:feeding|feedng|fedng|feeds|feed|fds|with|w/|has|having|->|→)",
    re.IGNORECASE,
)

_BOARD_FED_SEP_RE = re.compile(
    r"(?:\b(?:feeding|feedng|fedng|feeds|feed|fds)\b|->|→)",
    re.IGNORECASE,
)

_BOARD_EXPLICIT_UNDER_RE = re.compile(
    r"^(.+?)\s+(?:under|undr|from|fed\s+(?:by|from))\s+(.+)$",
    re.IGNORECASE,
)

_BOARD_LEAD_VERB_RE = re.compile(
    r"^(?:add|ad|create|crt|make|mk|put|need|set\s*up|setup)\s+",
    re.IGNORECASE,
)

_BOARD_PER_FLOOR_RE = re.compile(
    r"(?:\b(?:per\s+floor|per\s+flr|on\s+each\s+floor|each\s+floor)\b|/\s*(?:floor|flr)\b)",
    re.IGNORECASE,
)


def _match_board_type_exact(raw: str) -> Optional[str]:
    cleaned = _normalize_spaces(re.sub(r"[.,;:!?]+$", "", raw.lower()))
    if not cleaned:
        return None
    variants = [cleaned]
    no_apos = re.sub(r"['’]s$", "", cleaned)
    if no_apos != cleaned:
        variants.append(no_apos)
    if cleaned.endswith("s") and len(cleaned) > 2:
        variants.append(cleaned[:-1])
    if cleaned.endswith("es") and len(cleaned) > 3:
        variants.append(cleaned[:-2])
    for cand in variants:
        for term, btype in _BOARD_TERMS_LOOKUP:
            if cand == term:
                return btype
    return None


def _match_board_type_in_clause(raw: str) -> Optional[str]:
    for pat, btype in _BOARD_TERM_RES:
        if pat.search(raw):
            return btype
    return None


def _parse_parent_ref(raw: str) -> Optional[str]:
    cleaned = _normalize_spaces(re.sub(r"[.,;:!?]+$", "", raw))
    cleaned = re.sub(r"^(?:the|each|every)\s+", "", cleaned, flags=re.IGNORECASE).strip()
    if not cleaned:
        return None
    tag = normalize_board_tag(cleaned)
    if tag:
        return tag
    return _match_board_type_exact(cleaned)


def _split_board_clauses(text: str) -> List[Tuple[str, bool, bool]]:
    result: List[Tuple[str, bool, bool]] = []
    last_idx = 0
    fed_by_prev = False
    each_from_prev = False
    for m in _BOARD_CLAUSE_SEP_RE.finditer(text):
        chunk = text[last_idx : m.start()].strip()
        if chunk:
            result.append((chunk, fed_by_prev, each_from_prev))
        sep = m.group(0)
        each_from_prev = bool(_BOARD_EACH_SEP_RE.search(sep))
        fed_by_prev = (not each_from_prev) and bool(_BOARD_FED_SEP_RE.search(sep))
        last_idx = m.end()
    tail = text[last_idx:].strip()
    if tail:
        result.append((tail, fed_by_prev, each_from_prev))
    return result


def _rebuild_boards_under(groups: List[Dict[str, Any]], sentence: str) -> None:
    """Rebuild `under` nesting on multi-group boards commands to match src/assistant/reader.ts."""
    if len(groups) < 2:
        return
    line = _first_line_only(sentence)
    if not line:
        return
    working = _normalize_spaces(line)
    working = _POLITE_LEAD_RE.sub("", working).strip()
    working = _TRAILING_POLITE_RE.sub("", working).strip()
    working = re.sub(r"[.,;:!?]+$", "", working).strip()
    if not _BOARD_NESTING_CUE_RE.search(working):
        return

    working = _BOARD_LEAD_VERB_RE.sub("", working).strip()
    working = _normalize_spaces(_BOARD_PER_FLOOR_RE.sub(" ", working))
    working = re.sub(r"\s+total$", "", working, flags=re.IGNORECASE).strip()

    raw_clauses = _split_board_clauses(working)
    if len(raw_clauses) < 2:
        return

    # Extract (board_type, explicit_under, fed_by_prev, each_from_prev) for clauses naming a board type.
    parsed: List[Tuple[str, Optional[str], bool, bool, Optional[str]]] = []
    for clause_text, fed_by_prev, each_from_prev in raw_clauses:
        explicit_under: Optional[str] = None
        explicit_basis: Optional[str] = None
        body = clause_text
        um = _BOARD_EXPLICIT_UNDER_RE.match(clause_text)
        if um:
            p_ref = _parse_parent_ref(um.group(2))
            if p_ref:
                explicit_under = p_ref
                body = um.group(1).strip()
                if re.match(r"^(?:each|every)\b", um.group(2).strip(), re.IGNORECASE):
                    explicit_basis = "parent"
                elif "-" in p_ref:
                    explicit_basis = "total"
        btype = _match_board_type_in_clause(body)
        if btype is None:
            continue
        parsed.append((btype, explicit_under, fed_by_prev, each_from_prev, explicit_basis))

    if len(parsed) != len(groups):
        return

    group_types = [g.get("type") for g in groups]
    clause_types = [c[0] for c in parsed]
    if clause_types != group_types:
        return

    rebuilt_under: List[Optional[str]] = []
    rebuilt_basis: List[Optional[str]] = []
    prev_type: Optional[str] = None
    for btype, explicit_under, fed_by_prev, each_from_prev, explicit_basis in parsed:
        basis: Optional[str] = None
        if explicit_under is not None:
            under: Optional[str] = explicit_under
            basis = explicit_basis
        elif (fed_by_prev or each_from_prev) and prev_type is not None:
            under = prev_type
            basis = "parent" if each_from_prev else "total"
        else:
            under = None
        rebuilt_under.append(under)
        rebuilt_basis.append(basis)
        prev_type = btype

    present_types: Set[str] = set(clause_types)
    for idx, (grp, btype) in enumerate(zip(groups, clause_types)):
        under = rebuilt_under[idx]
        if under is None:
            possible = [pt for pt in _PARENT_HIERARCHY.get(btype, ()) if pt in present_types]
            if len(possible) == 1:
                under = possible[0]
            elif btype in ("DB", "EDB") and len(possible) > 1:
                # Ambiguous DB/EDB parent without explicit wording: keep existing under as-is.
                continue
        if under is not None:
            grp["under"] = under
            if rebuilt_basis[idx] is not None and grp.get("basis") in ("total", "parent"):
                grp["basis"] = rebuilt_basis[idx]
        else:
            grp.pop("under", None)


# --- Goto (`panel` vs `words`) repair helpers ---

_GOTO_LEAD_VERB_RE = re.compile(
    r"^(?:open|opn|show(?:\s+me)?|shw(?:\s+me)?|go\s+(?:to|2)|goto|gotto|gto|"
    r"take\s+me\s+(?:to|2)|jump\s+(?:to|2)|jmp\s+(?:to|2)|navigate\s+to)\s+",
    re.IGNORECASE,
)

_GOTO_BOARD_TAG_RE = re.compile(
    r"\b("
    r"(?:lv-mdb|lv-emdb|esmdb|emdb|emcc|smdb|mdb|mcc|edb|db)-[a-z0-9]+(?:-[a-z0-9]+)*"
    r"|(?:esmdb|emdb|emcc|smdb|mdb|mcc|edb|db)(?:[\s-]\d{1,4}[a-z]?|\d{1,4}[a-z]?)"
    r"|[a-z]{2,6}-\d{1,4}[a-z]?"
    r")\b",
    re.IGNORECASE,
)

_NON_BOARD_TAG_PREFIXES: Set[str] = {
    "LEVEL",
    "FLOOR",
    "TOWER",
    "BLOCK",
    "WING",
    "BLDG",
    "VILLA",
    "PODIUM",
    "ROOM",
    "ZONE",
    "AREA",
    "PLOT",
    "UNIT",
    "PHASE",
    "STAGE",
    "PART",
    "PAGE",
    "LINE",
    "PLAN",
    "SHEET",
    "PROJ",
    "JOB",
    "NO",
}

# Longest match first: standard VIEW_TERMS from src/assistant/terms.ts plus loose spellings.
_GOTO_VIEW_PHRASES: Tuple[str, ...] = tuple(
    sorted(
        [
            "single line diagram",
            "single-line diagram",
            "single line diagrame",
            "singel line diagram",
            "sngle line diagrame",
            "sngl line diag",
            "one-line schematic",
            "one line schematic",
            "one-line diagram",
            "one line diagram",
            "layout drawing",
            "panel schedule",
            "load schdule",
            "flor plan",
            "layout",
            "schematic",
            "singl line daigram",
            "single line diag",
            "bill of quantities",
            "bill of qty",
            "project settings",
            "projct setings",
            "prjct settngs",
            "proj settngs",
            "load schedules",
            "load schedule",
            "load scheudle",
            "ld sched",
            "single line",
            "single-line",
            "cad drawings",
            "cad drawing",
            "cad drawng",
            "cad drwngs",
            "floor plan",
            "floorplan",
            "flr plan",
            "schedules",
            "schedule",
            "sched",
            "documents",
            "document",
            "documnts",
            "settings",
            "setting",
            "settngs",
            "setings",
            "drawings",
            "drawing",
            "drwngs",
            "reports",
            "report",
            "plans",
            "plan",
            "docs",
            "sld",
            "cad",
            "boq",
        ],
        key=len,
        reverse=True,
    )
)

_GOTO_VIEW_RES: Tuple[Tuple[re.Pattern[str], Tuple[str, ...]], ...] = tuple(
    (
        re.compile(rf"\b{re.escape(phrase)}\b", re.IGNORECASE),
        tuple(w for w in re.split(r"[^a-z0-9]+", phrase.lower()) if w),
    )
    for phrase in _GOTO_VIEW_PHRASES
)

_GOTO_STOP_WORDS: Set[str] = {
    "a",
    "an",
    "the",
    "to",
    "of",
    "for",
    "in",
    "on",
    "at",
    "me",
    "my",
    "please",
    "pls",
    "plz",
    "thanks",
    "thx",
    "page",
    "tab",
    "view",
    "screen",
    "open",
    "opn",
    "show",
    "shw",
    "go",
    "goto",
    "gotto",
    "gto",
    "take",
    "jump",
    "jmp",
    "navigate",
    "pull",
    "up",
    "bring",
    "switch",
    "swich",
    "over",
    "straight",
    "into",
    "let",
    "lets",
    "s",
    "i",
    "d",
    "id",
    "ll",
    "like",
    "want",
    "see",
    "inspect",
    "would",
    "could",
    "can",
    "you",
    "u",
    "need",
    "check",
    "look",
    "at",
}


def _extract_goto_board_tag(text: str) -> Optional[Tuple[str, str]]:
    for m in _GOTO_BOARD_TAG_RE.finditer(text):
        raw = m.group(1)
        tag = normalize_board_tag(raw)
        if not tag:
            continue
        prefix = tag.split("-", 1)[0]
        if prefix in _NON_BOARD_TAG_PREFIXES:
            continue
        return tag, raw
    return None


def _is_valid_goto_panel(raw: Any) -> Optional[str]:
    if not isinstance(raw, str):
        return None
    cleaned = _normalize_spaces(re.sub(r"[.,;:!?]+$", "", raw))
    if not cleaned:
        return None
    found = _extract_goto_board_tag(cleaned)
    if found is None:
        return None
    tag, matched = found
    if matched.strip().lower() != cleaned.lower():
        return None
    return tag


def _split_goto_words(text: str) -> List[str]:
    tokens = [w.strip("-") for w in re.split(r"[^a-z0-9-]+", re.sub(r"['\u2019]s\b", "", text.lower()))]
    return [w for w in tokens if w and w not in _GOTO_STOP_WORDS]


def _tidy_goto(out: Dict[str, Any], sentence: Optional[str], new_order: bool = False) -> None:
    """Decide `panel` vs `words` on a goto reading while leaving `view` untouched."""
    if not sentence:
        if "panel" in out:
            valid_tag = _is_valid_goto_panel(out["panel"])
            if valid_tag is not None:
                out["panel"] = valid_tag
            else:
                bad_panel = out.pop("panel", "")
                extra_words = _split_goto_words(str(bad_panel)) if isinstance(bad_panel, str) else []
                existing = (
                    [str(w).strip().lower() for w in out["words"] if isinstance(w, str) and str(w).strip()]
                    if isinstance(out.get("words"), list)
                    else []
                )
                merged = list(existing)
                for w in extra_words:
                    if w not in merged:
                        merged.append(w)
                out["words"] = merged
        elif isinstance(out.get("words"), list):
            out["words"] = [
                str(w).strip().lower() for w in out["words"] if isinstance(w, str) and str(w).strip()
            ]
        return

    line = _first_line_only(sentence)
    remainder = _normalize_spaces(line)
    remainder = _POLITE_LEAD_RE.sub("", remainder).strip()
    remainder = _TRAILING_POLITE_RE.sub("", remainder).strip()
    remainder = re.sub(r"[.,;:!?]+$", "", remainder).strip()
    remainder = _GOTO_LEAD_VERB_RE.sub("", remainder).strip()

    tag_found = _extract_goto_board_tag(remainder)
    if tag_found is not None:
        tag, matched = tag_found
        remainder_no_tag = _normalize_spaces(
            re.sub(rf"\b{re.escape(matched)}\b", " ", remainder, count=1, flags=re.IGNORECASE)
        )
        # Strip view phrases so only non-view search words remain.
        cleaned_rem = remainder_no_tag
        for pat, _ in _GOTO_VIEW_RES:
            if pat.search(cleaned_rem):
                cleaned_rem = _normalize_spaces(pat.sub(" ", cleaned_rem))
        out["panel"] = tag
        if not new_order:
            out["words"] = _split_goto_words(cleaned_rem)
        return

    # No valid board name in sentence: remove panel and put named place into lowercase words.
    had_panel = "panel" in out
    out.pop("panel", None)

    cleaned_rem = remainder
    removed_view_tokens: Set[str] = set()
    for pat, v_tokens in _GOTO_VIEW_RES:
        if pat.search(cleaned_rem):
            cleaned_rem = _normalize_spaces(pat.sub(" ", cleaned_rem))
            removed_view_tokens.update(v_tokens)
    sentence_words = _split_goto_words(cleaned_rem)

    if had_panel or not isinstance(out.get("words"), list):
        out["words"] = sentence_words
        return

    cur_words = [
        str(w).strip().lower() for w in out["words"] if isinstance(w, str) and str(w).strip()
    ]
    if not cur_words and sentence_words:
        out["words"] = sentence_words
    elif sentence_words and any(" " in w for w in cur_words):
        out["words"] = sentence_words
    elif cur_words and sentence_words and cur_words != sentence_words and any(
        w in removed_view_tokens for w in cur_words
    ):
        out["words"] = sentence_words
    else:
        out["words"] = cur_words


# --- Building repair helpers ---

_BUILDING_WORD_MAP: Dict[str, str] = {
    "building": "Building",
    "bldg": "Building",
    "bld": "Building",
    "tower": "Tower",
    "twr": "Tower",
    "block": "Block",
    "blk": "Block",
    "villa": "Villa",
    "wing": "Wing",
    "podium": "Podium",
}

_BUILDING_WORD_RE = re.compile(
    r"\b(building|bldg|bld|tower|twr|block|blk|villa|wing|podium)\b\.?",
    re.IGNORECASE,
)

_BUILDING_ABBREV_LEAD_RE = re.compile(
    r"^(bldg|bld|twr|blk)\b\.?",
    re.IGNORECASE,
)

_STRICT_LEVEL_CODE_RE = re.compile(
    r"^(?:b[1-3]|lg|gf|rf|urf|ff|sf|tf|l(?:[0-9]|[1-3][0-9]|40)|f(?:[1-9]|[1-3][0-9]|40)|(?:[1-9]|[1-3][0-9]|40)f)$",
    re.IGNORECASE,
)

_BUILDING_CONNECTOR_RE = re.compile(
    r"(?:\s*[:;]\s*|\s*,\s*|\s+(?P<kw>w/)\s*|\s+(?P<kw2>with|has|have|having|levels?|floors?|lvls?|flrs?|from)\b\s*:?\s*)",
    re.IGNORECASE,
)

_TRAILING_BUILDING_FILLER_RE = re.compile(
    r"(?:\s+(?:w/|with|having|has|have|levels?|floors?|lvls?|flrs?|from|containing|including)|[:;,\-]+)\s*$",
    re.IGNORECASE,
)

_TRAILING_POLITE_RE = re.compile(
    r"(?:\s+(?:please|pls|plz|thanks|thank\s+you))+[.,;:!?]*$",
    re.IGNORECASE,
)

_NUM_RANGE_RE = re.compile(
    r"^(?:floors?|levels?|lvls?|flrs?)\s+(\d{1,2})\s*(?:\b(?:to|through|thru)\b|-|–)\s*(\d{1,2})$",
    re.IGNORECASE,
)

_GEN_RANGE_RE = re.compile(
    r"^(.+?)\s*(?:\b(?:to|through|thru)\b|-|–)\s*(.+?)(?:\s+(?:floors?|levels?|lvls?|flrs?))?$",
    re.IGNORECASE,
)


_BUILDING_NAME_TAIL_RE = re.compile(
    r"(?:\s*[\u2014\u2013].*|\s+(?:set\s*up|setup|runs?|spanning|spans?|is|has|have|having|with|flors?|floors?|"
    r"levels?|lvls?|flrs?|created|registered|defined)\b.*)$",
    re.IGNORECASE,
)


def _strip_building_name_fillers(name: str) -> str:
    """Strip trailing connector/filler tokens (w/, with, having, levels, floors, etc.) from a building name."""
    cleaned = _normalize_spaces(name)
    # Cut verbs and dashes after the name, but keep at least one word.
    tail_cut = _BUILDING_NAME_TAIL_RE.sub("", cleaned).strip()
    if tail_cut:
        cleaned = tail_cut
    while cleaned:
        updated = _TRAILING_BUILDING_FILLER_RE.sub("", cleaned).strip()
        if updated == cleaned or not updated:
            break
        cleaned = updated
    return cleaned


def _expand_building_abbrev(name: str) -> str:
    cleaned = _normalize_spaces(name)
    m = _BUILDING_ABBREV_LEAD_RE.match(cleaned)
    if not m:
        return cleaned
    key = m.group(1).rstrip(".").lower()
    replacement = _BUILDING_WORD_MAP.get(key)
    if not replacement:
        return cleaned
    return _normalize_spaces(replacement + cleaned[m.end() :])


def _is_strict_level_token(tok: str) -> bool:
    cleaned = re.sub(r"[.,;:!?]+$", "", tok.lower()).strip()
    if not cleaned or cleaned in ("g", "m"):
        return False
    return parse_level(cleaned) is not None


def _contains_level_code(name: str) -> bool:
    cleaned = _normalize_spaces(name)
    if not cleaned:
        return False
    if parse_level(cleaned) is not None:
        return True
    for tok in re.findall(r"[A-Za-z0-9]+", cleaned):
        if _STRICT_LEVEL_CODE_RE.match(tok):
            return True
    return False


def _split_name_at_first_level(text: str) -> Tuple[str, str]:
    """Split text right before the first level word/code, returning (name_part, level_tail)."""
    tokens = text.split()
    for i in range(len(tokens)):
        # Check 3-word and 2-word level phrases first (e.g. "lower ground floor", "ground floor", "basement 1")
        for span in (3, 2):
            if i + span <= len(tokens):
                phrase = " ".join(tokens[i : i + span])
                if parse_level(phrase) is not None:
                    return " ".join(tokens[:i]).strip(), " ".join(tokens[i:]).strip()
        if _is_strict_level_token(tokens[i]):
            return " ".join(tokens[:i]).strip(), " ".join(tokens[i:]).strip()
    return text.strip(), ""


def _extract_building_parts(sentence: str) -> Tuple[Optional[str], Optional[str]]:
    """Extract (canonical_building_name, raw_levels_text) from a building sentence."""
    line = _first_line_only(sentence)
    if not line:
        return None, None
    norm = _normalize_spaces(line)
    norm = _POLITE_LEAD_RE.sub("", norm).strip()
    norm = _TRAILING_POLITE_RE.sub("", norm).strip()
    norm = re.sub(r"[.,;:!?]+$", "", norm).strip()

    m = _BUILDING_WORD_RE.search(norm)
    if not m:
        # Fallback: extract levels clause even when no standard building keyword is present
        fb = re.search(
            r"(?::|\bw/\s*|\b(?:with|has|have|having|levels?|floors?|lvls?|flrs?)\b)\s*:?\s*(.+)$",
            norm,
            re.IGNORECASE,
        )
        return None, fb.group(1).strip() if fb else None

    kw_key = m.group(1).rstrip(".").lower()
    canonical_kw = _BUILDING_WORD_MAP[kw_key]
    before_kw = norm[: m.start()].strip()
    after_kw = norm[m.end() :].strip()
    # "a building called North Annex": the keyword is not part of the name.
    called = re.match(r"^(?:called|named)\s+", after_kw, re.IGNORECASE)
    if called:
        after_kw = after_kw[called.end() :].strip()
        canonical_kw = ""

    # Inverted phrasing: "set up levels GF, 1F, 2F for bldg North"
    inv = re.search(r"\s+(?:for|in|of)$", before_kw, re.IGNORECASE)
    if inv and not re.search(r"\bw/|\b(?:with|has|have|having)\b|[:;]", after_kw, re.IGNORECASE):
        name_part, _ = _split_name_at_first_level(after_kw)
        name_part = _strip_building_name_fillers(re.sub(r"[.,;:!?]+$", "", name_part).strip())
        parsed_name = f"{canonical_kw} {name_part}".strip() if name_part else None
        levels_before = before_kw[: inv.start()].strip()
        levels_before = re.sub(
            r"^(?:add|ad|create|crt|make|mk|new|set\s*up|setup)\s+", "", levels_before, flags=re.IGNORECASE
        ).strip()
        return parsed_name, levels_before or None

    # Normal phrasing: "<Building> <name> [w/|with|has|having|levels|floors|:|,] <levels>"
    conn = _BUILDING_CONNECTOR_RE.search(after_kw)
    if conn:
        raw_name = after_kw[: conn.start()].strip()
        kw_conn = (conn.group("kw") or conn.group("kw2") or "").lower()
        tail = after_kw[conn.end() :].strip()
        # Preserve "floors"/"levels" if followed by a digit (e.g. "floors 1 to 5", "level 0")
        if kw_conn in ("floor", "floors", "level", "levels", "lvl", "lvls", "flr", "flrs") and re.match(
            r"^\d", tail
        ):
            levels_part = f"{kw_conn} {tail}"
        else:
            levels_part = tail
    else:
        raw_name = after_kw
        levels_part = ""

    name_part, early_levels = _split_name_at_first_level(raw_name)
    name_part = _strip_building_name_fillers(re.sub(r"[.,;:!?]+$", "", name_part).strip())
    if early_levels:
        levels_part = f"{early_levels}, {levels_part}".strip(", ") if levels_part else early_levels

    parsed_name = f"{canonical_kw} {name_part}".strip() if name_part else None
    return parsed_name, levels_part or None


def _expand_level_range(from_code: str, to_code: str) -> Optional[List[str]]:
    f_from = re.match(r"^(\d{1,2})F$", from_code)
    f_to = re.match(r"^(\d{1,2})F$", to_code)
    if f_from and f_to:
        lo = min(int(f_from.group(1)), int(f_to.group(1)))
        hi = max(int(f_from.group(1)), int(f_to.group(1)))
        return [f"{i}F" for i in range(lo, hi + 1)]

    b_from = re.match(r"^B([1-3])$", from_code)
    b_to = re.match(r"^B([1-3])$", to_code)
    if b_from and b_to:
        lo = min(int(b_from.group(1)), int(b_to.group(1)))
        hi = max(int(b_from.group(1)), int(b_to.group(1)))
        return [f"B{i}" for i in range(hi, lo - 1, -1)]

    if from_code == "GF" and f_to:
        return ["GF"] + [f"{i}F" for i in range(1, int(f_to.group(1)) + 1)]
    if b_from and to_code == "GF":
        return [f"B{i}" for i in range(int(b_from.group(1)), 0, -1)] + ["GF"]
    if b_from and f_to:
        return (
            [f"B{i}" for i in range(int(b_from.group(1)), 0, -1)]
            + ["GF"]
            + [f"{i}F" for i in range(1, int(f_to.group(1)) + 1)]
        )
    if from_code == "LG" and to_code == "GF":
        return ["LG", "GF"]
    if from_code == "LG" and f_to:
        return ["LG", "GF"] + [f"{i}F" for i in range(1, int(f_to.group(1)) + 1)]
    if from_code == "M" and f_to:
        return ["M"] + [f"{i}F" for i in range(1, int(f_to.group(1)) + 1)]
    return None


def _expand_building_level_part(part: str) -> Optional[List[str]]:
    cleaned = re.sub(r"^(?:from|including)\s+", "", _normalize_spaces(part), flags=re.IGNORECASE)
    cleaned = re.sub(r"[.,;:!?]+$", "", cleaned).strip()
    if not cleaned:
        return None

    single = parse_level(cleaned)
    if single and single in VALID_LEVEL_CODES:
        return [single]

    nm = _NUM_RANGE_RE.match(cleaned)
    if nm:
        a, b = int(nm.group(1)), int(nm.group(2))
        if 1 <= a <= 40 and 1 <= b <= 40:
            lo, hi = min(a, b), max(a, b)
            return [f"{i}F" for i in range(lo, hi + 1)]

    rm = _GEN_RANGE_RE.match(cleaned)
    if rm:
        from_code = parse_level(rm.group(1))
        to_code = parse_level(rm.group(2))
        if from_code and to_code:
            expanded = _expand_level_range(from_code, to_code)
            if expanded:
                return expanded

    return None


def _parse_space_separated_levels(part: str) -> Optional[List[str]]:
    """Fallback parser for space-separated level lists like 'B1 GF 1F to 3F RF'."""
    tokens = part.split()
    if len(tokens) < 2:
        return None
    codes: List[str] = []
    i = 0
    while i < len(tokens):
        matched = False
        # Try longest span up to 5 tokens (handles "first to third floor", "floors 1 to 3", etc.)
        for span in range(min(5, len(tokens) - i), 0, -1):
            chunk = " ".join(tokens[i : i + span])
            exp = _expand_building_level_part(chunk)
            if exp:
                codes.extend(exp)
                i += span
                matched = True
                break
        if not matched:
            return None
    return codes if codes else None


def _parse_levels_text(levels_raw: str) -> Optional[List[str]]:
    cleaned = _normalize_spaces(levels_raw)
    cleaned = re.sub(r"[.,;:!?]+$", "", cleaned).strip()
    cleaned = re.sub(r"^(?:with|has|have|having)\s+", "", cleaned, flags=re.IGNORECASE).strip()
    cleaned = re.sub(
        r"^(?:levels?|floors?|lvls?|flrs?)\s*:\s*", "", cleaned, flags=re.IGNORECASE
    ).strip()
    cleaned = re.sub(
        r"^(?:levels?|floors?|lvls?|flrs?)\s+(?!\d)", "", cleaned, flags=re.IGNORECASE
    ).strip()
    cleaned = re.sub(r"\s+(?:floors?|levels?)$", "", cleaned, flags=re.IGNORECASE).strip()
    if not cleaned:
        return None

    parts = [p.strip() for p in re.split(r"\s*(?:,|;|&|\band\b|\+)\s*", cleaned, flags=re.IGNORECASE) if p.strip()]
    if not parts:
        return None

    codes: List[str] = []
    for part in parts:
        expanded = _expand_building_level_part(part)
        if not expanded:
            expanded = _parse_space_separated_levels(part)
        if not expanded:
            return None
        for code in expanded:
            if code in VALID_LEVEL_CODES and code not in codes:
                codes.append(code)

    if not codes:
        return None
    codes.sort(key=level_rank)
    return codes


def tidy(reading: Dict[str, Any], sentence: Optional[str] = None, new_order: bool = False) -> Dict[str, Any]:
    """Return a copy of reading with level codes, tags, rename-one, and building fields repaired.

    new_order=True (combined reader): a go-to reading keeps the model's `words`; the app's reader no longer
    adds filler words (v2.511) and leaves `words` empty when a board is named."""
    if not isinstance(reading, dict):
        return reading
    out = copy.deepcopy(reading)
    r_type = out.get("type")

    if r_type == "refused":
        if sentence:
            invalid_rename = _find_invalid_rename(sentence)
            if invalid_rename is not None:
                return invalid_rename
            if out.get("reason") in ("not-supported", "edit"):
                direct_rename = _parse_rename_one(sentence)
                if direct_rename is not None and direct_rename.get("type") == "setup":
                    return direct_rename
        return out

    # Even if the model returned a cleaned-up name or another type, refuse invalid/over-40 rename in sentence.
    if sentence:
        invalid_rename = _find_invalid_rename(sentence)
        if invalid_rename is not None:
            return invalid_rename

    if r_type == "setup":
        cmd = out.get("command")
        if not isinstance(cmd, dict):
            return out
        kind = cmd.get("kind")

        if kind == "building":
            if isinstance(cmd.get("name"), str):
                expanded_name = _expand_building_abbrev(cmd["name"])
                if not sentence and _contains_level_code(expanded_name):
                    trimmed_name, _ = _split_name_at_first_level(expanded_name)
                    if trimmed_name and not _contains_level_code(trimmed_name):
                        expanded_name = trimmed_name
                expanded_name = _strip_building_name_fillers(expanded_name)
                cmd["name"] = expanded_name

            levels = cmd.get("levels")
            if isinstance(levels, list):
                deduped: List[str] = []
                for item in levels:
                    if not isinstance(item, str):
                        continue
                    norm_lvl = parse_level(item)
                    if norm_lvl is not None and norm_lvl in VALID_LEVEL_CODES and norm_lvl not in deduped:
                        deduped.append(norm_lvl)
                deduped.sort(key=level_rank)
                cmd["levels"] = deduped

            if sentence:
                parsed_name, levels_raw = _extract_building_parts(sentence)
                if parsed_name and not _contains_level_code(parsed_name):
                    cur_name = cmd.get("name")
                    if (
                        not isinstance(cur_name, str)
                        or not cur_name.strip()
                        or _contains_level_code(cur_name)
                        or cur_name.strip().lower() != parsed_name.lower()
                    ):
                        cmd["name"] = parsed_name

                if levels_raw:
                    direct_levels = _parse_levels_text(levels_raw)
                    if direct_levels and direct_levels != cmd.get("levels"):
                        cmd["levels"] = direct_levels

        elif kind == "boards":
            groups = cmd.get("groups")
            if isinstance(groups, list):
                for grp in groups:
                    if not isinstance(grp, dict):
                        continue
                    if grp.get("basis") in ("storey", "storeys", "level", "levels", "floors"):
                        grp["basis"] = "floor"
                    if "under" in grp:
                        grp["under"] = _tidy_under(grp["under"])
                    floors = grp.get("floors")
                    if isinstance(floors, dict):
                        if "from" in floors:
                            floors["from"] = _tidy_level(floors["from"])
                        if "to" in floors:
                            floors["to"] = _tidy_level(floors["to"])
                        if isinstance(floors.get("list"), list):
                            floors["list"] = [_tidy_level(x) for x in floors["list"]]
                if sentence and all(isinstance(g, dict) for g in groups):
                    _rebuild_boards_under(groups, sentence)

        elif kind == "rename":
            mode = cmd.get("mode")
            if mode == "byLevel" and "level" in cmd:
                cmd["level"] = _tidy_level(cmd["level"])
            elif mode == "one":
                if "from" in cmd:
                    cmd["from"] = _tidy_panel_tag(cmd["from"])
                if isinstance(cmd.get("to"), str):
                    to_val = cmd["to"].strip().upper()
                    if len(to_val) > MAX_PANEL_NAME_LEN:
                        return {
                            "v": 1,
                            "type": "refused",
                            "reason": "not-supported",
                            "message": MSG_PANEL_NAME_TOO_LONG,
                        }
                    if not to_val or not _VALID_PANEL_NAME_RE.match(to_val):
                        return {
                            "v": 1,
                            "type": "refused",
                            "reason": "not-supported",
                            "message": MSG_PANEL_NAME_INVALID_CHARS,
                        }
                    cmd["to"] = to_val
                if sentence:
                    direct_rename = _parse_rename_one(sentence)
                    if direct_rename is not None and direct_rename.get("type") == "refused":
                        return direct_rename

    elif r_type == "goto":
        _tidy_goto(out, sentence, new_order)

    elif r_type == "question":
        q = out.get("question")
        if isinstance(q, dict):
            if "level" in q:
                q["level"] = _tidy_level(q["level"])
            if "panel" in q:
                q["panel"] = _tidy_panel_tag(q["panel"])
            if "feeds" in q:
                q["feeds"] = _tidy_panel_tag(q["feeds"])

    return out
