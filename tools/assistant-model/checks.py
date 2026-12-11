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
    "rf": "RF",
    "roof": "RF",
    "roof floor": "RF",
    "urf": "URF",
    "upper roof": "URF",
    "upper roof floor": "URF",
}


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

    if prefix in ("MM", "KV", "KW"):
        return None

    padded = f"0{digits}" if len(digits) == 1 else digits
    return f"{prefix}-{padded}{suffix}"


# --- Guard helpers ---

_POLITE_LEAD_RE = re.compile(
    r"^(?:(?:hi|hey|hello|please|pls|plz|kindly|quick|need|can\s+you|can\s+u|could\s+you|help\s+me)\s+)+",
    re.IGNORECASE,
)

_SAFE_RENAME_RE = re.compile(
    r"^(?:rename|renmae|renumber|renumbr|re-number|number|name|call)\b",
    re.IGNORECASE,
)

_HARD_EDIT_VERB_RE = re.compile(
    r"\b(?:delete|del|remove|rm|erase|move|mv|relocate|reparent|reassign|reconnect|replace|swap|resize|upsize|downsize|purge)\b",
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
    r"(?:\b(?:over|above|abv|exceeding|exceding|exceeds|excd|(?:greater|more|less)\s+th[ae]?n|under|below|belwo|blw)\b|[><])",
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
    r"\b(?:choose|pick|size|auto-?size|select|recommend|suggest|calculate|determine|assign|set|fit|install|put|use|rate|estimate)\b",
    re.IGNORECASE,
)
_ENG_CHOOSE_NOUN_RE = re.compile(
    r"\b(?:cable\s*size|feeder\s+cable|sub-?main\s+cable|armoured\s+cable|earth\s+cable|"
    r"conductor\s+size|cable\s+cross\s+section|cable|cpc\s+size|"
    r"breaker(?:\s+rating)?|mccb(?:\s+rating)?|mcb(?:\s+size|\s+rating)?|acb(?:\s+rating)?|rcbo|"
    r"fuse(?:\s+rating)?|protective\s+device|incomer\s+rating|busbar\s+rating|"
    r"transformer|ratings?|diversity(?:\s+factor)?|power\s+factor|demand\s+factor|load)\b",
    re.IGNORECASE,
)
_ENG_WHAT_SHOULD_RE = re.compile(
    r"\bwhat\s+(?:cable(?:\s+size)?|breaker(?:\s+rating)?|mccb(?:\s+rating)?|mcb|acb|rcbo|"
    r"incomer\s+rating|rating|load)\s+(?:should|do|to)\b",
    re.IGNORECASE,
)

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
    if _ENG_CHOOSE_VERB_RE.search(lower) and _ENG_CHOOSE_NOUN_RE.search(lower):
        return True
    return False


def _total_requested_boards(lower: str) -> int:
    # Skip renumber commands ("renumber DBs from 60") and questions ("how many boards")
    if re.match(r"^(?:renumber|renumbr|re-number|number|rename|renmae|call)\b", lower):
        return 0
    if re.match(r"^(?:how\s+many|what|which|list|show|open|go\s+to|goto)\b", lower):
        return 0
    total = 0
    for m in _COUNT_BEFORE_BOARD_RE.finditer(lower):
        val = _parse_number_phrase(m.group("count"))
        if val is not None:
            total += val
    return total


def guard(sentence: str) -> Optional[Dict[str, Any]]:
    """Return a refused Reading when sentence clearly asks for a forbidden thing, else None."""
    line = _first_line_only(sentence)
    if not line:
        return None
    norm = _normalize_spaces(line)
    lower = norm.lower()
    stripped_lead = _POLITE_LEAD_RE.sub("", lower).strip()

    # 0. Safe rename commands pass unless they also contain a hard edit verb (delete/move/etc.)
    if _SAFE_RENAME_RE.match(stripped_lead) and not _HARD_EDIT_VERB_RE.search(lower):
        return None

    # 1. Change-history questions ("what changed today", "list changes") are never edits
    if _CHANGE_HISTORY_RE.search(lower) and not _HARD_EDIT_VERB_RE.search(lower):
        return None

    # 2. Edit refusals (delete, remove, move, swap, replace, resize, etc.)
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

    # 3. Project summary & filtered metric questions pass (before engineering-value checks)
    if _PROJECT_SUMMARY_RE.search(lower) or _is_filtered_question(lower):
        return None

    # 4. Engineering-value refusals (ratings, cable sizes, breakers, loads, choosing/sizing)
    if _is_engineering_value(lower):
        return {
            "v": 1,
            "type": "refused",
            "reason": "engineering-value",
            "message": MSG_ENGINEERING_VALUE,
        }

    # 5. Too-many boards (>50 in digits or words)
    if _total_requested_boards(stripped_lead) > DEFAULT_MAX_BOARDS:
        return {
            "v": 1,
            "type": "refused",
            "reason": "too-many",
            "message": MSG_TOO_MANY,
        }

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


def tidy(reading: Dict[str, Any]) -> Dict[str, Any]:
    """Return a copy of reading with level codes and panel tags normalised."""
    if not isinstance(reading, dict):
        return reading
    out = copy.deepcopy(reading)
    r_type = out.get("type")

    if r_type == "setup":
        cmd = out.get("command")
        if not isinstance(cmd, dict):
            return out
        kind = cmd.get("kind")

        if kind == "building":
            levels = cmd.get("levels")
            if isinstance(levels, list):
                deduped: List[str] = []
                for item in levels:
                    norm_lvl = _tidy_level(item)
                    if isinstance(norm_lvl, str) and norm_lvl not in deduped:
                        deduped.append(norm_lvl)
                deduped.sort(key=level_rank)
                cmd["levels"] = deduped

        elif kind == "boards":
            groups = cmd.get("groups")
            if isinstance(groups, list):
                for grp in groups:
                    if not isinstance(grp, dict):
                        continue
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

        elif kind == "rename":
            mode = cmd.get("mode")
            if mode == "byLevel" and "level" in cmd:
                cmd["level"] = _tidy_level(cmd["level"])
            elif mode == "one" and "from" in cmd:
                cmd["from"] = _tidy_panel_tag(cmd["from"])

    elif r_type == "goto":
        if "panel" in out:
            out["panel"] = _tidy_panel_tag(out["panel"])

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
