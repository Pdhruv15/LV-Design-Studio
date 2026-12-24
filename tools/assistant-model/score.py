#!/usr/bin/env python3
"""Offline baseline scorer for the sentence-to-command translator.

Loads a local chat model from tools/assistant-model/.venv/model using mlx_lm,
evaluates it on tools/assistant-model/testset.jsonl with a compact schema prompt
and ~20 few-shot examples from train-seed.jsonl, and writes:
  - tools/assistant-model/baseline-report.md
  - tools/assistant-model/.venv/baseline-raw.jsonl
"""

from __future__ import annotations

import argparse
import json
import math
import os
import sys
import time
from collections import defaultdict
from pathlib import Path
from typing import Any, Dict, List, Optional, Set, Tuple

from checks import guard, tidy

# Enforce strictly offline execution before importing model libraries.
os.environ["HF_HUB_OFFLINE"] = "1"
os.environ["TRANSFORMERS_OFFLINE"] = "1"

HERE = Path(__file__).resolve().parent
DEFAULT_MODEL_DIR = HERE / ".venv" / "model"
TESTSET_PATH = HERE / "testset.jsonl"
# Old-test lines whose right reading changed (one-board delete / move is a command now); used by --combined only.
RELABEL_TESTSET_PATH = HERE / "relabel-testset.jsonl"
TRAIN_SEED_PATH = HERE / "train-seed.jsonl"
REVIEW_MD_PATH = HERE / "review.md"
PROMPT_PATH = HERE / "prompt.txt"
REPORT_PATH = HERE / "baseline-report.md"
FINETUNE_REPORT_PATH = HERE / "finetune-report.md"
RAW_OUT_PATH = HERE / ".venv" / "baseline-raw.jsonl"

ALL_CLASSES: Tuple[str, ...] = (
    "setup.projectDetails",
    "setup.building",
    "setup.boards",
    "setup.jobFolder",
    "setup.rename.byLevel",
    "setup.rename.number",
    "setup.rename.one",
    "goto",
    "question.list_panels",
    "question.get_panel",
    "question.circuit_results",
    "question.project_summary",
    "question.run_checks",
    "question.list_changes",
    "refused",
    "setup.addCircuits",
    "setup.copyBoard",
    "setup.addBoard",
    "setup.issueRevision",
    "setup.deleteBoard",
    "setup.deleteCircuit",
    "setup.moveBoard",
    "setup.renameBuilding",
    "setup.renameLevel",
    "question.load_demand",
)

BOARD_TYPES: Set[str] = {"MDB", "SMDB", "EMDB", "ESMDB", "DB", "EDB", "MCC", "EMCC"}
GOTO_VIEWS: Set[str] = {"schedule", "sld", "cad", "boq", "documents", "settings"}
BASES: Set[str] = {"total", "floor", "parent"}
QUESTION_TOOLS: Set[str] = {
    "list_panels",
    "get_panel",
    "circuit_results",
    "project_summary",
    "run_checks",
    "list_changes",
    "load_demand",
}
REFUSED_REASONS: Set[str] = {
    "engineering-value",
    "edit",
    "too-many",
    "not-supported",
}
FILTER_FIELDS: Set[str] = {"vdPct", "loadingPct", "currentA", "faultKa"}
FILTER_OPS: Set[str] = {">", "<"}
SINCE_VALUES: Set[str] = {"today", "yesterday", "week"}

SYSTEM_PROMPT = """You translate a user's electrical-design sentence into ONE JSON object matching Reading (v: 1).
Reply with ONE valid JSON object ONLY. No markdown fences, no explanation, no extra text.

Schema (Reading, all fields exact, no unknown keys):
1) Setup: {"v":1,"type":"setup","command": SetupCommand}
   SetupCommand is one of:
   - {"kind":"projectDetails","name"?:str,"number"?:str,"plot"?:str,"owner"?:str,"consultant"?:str,"contractor"?:str}
   - {"kind":"building","name":str,"levels":[str,...]}  (sorted level codes: B3,B2,B1,LG,GF,M,1F..40F,RF,URF)
   - {"kind":"boards","groups":[{"type":BoardType,"count":int>=1,"basis":"total"|"floor"|"parent","under"?:str,"floors"?:{"from":str,"to":str}|{"list":[str,...]}}]}
   - {"kind":"jobFolder","template":str}
   - {"kind":"rename","mode":"byLevel","types"?:[BoardType,...],"level"?:str,"building"?:str}
   - {"kind":"rename","mode":"number","type":BoardType,"start":int>=1}
   - {"kind":"rename","mode":"one","from":str,"to":str}  (upper-case board tags like DB-03, SMDB-01)
2) Goto: {"v":1,"type":"goto","words":[str,...],"panel"?:str,"view"?:GotoView}
   GotoView: "schedule"|"sld"|"cad"|"boq"|"documents"|"settings"
3) Question: {"v":1,"type":"question","question":{"tool":Tool,"panel"?:str,"level"?:str,"boardType"?:BoardType,"feeds"?:str,"filter"?:{"field":"vdPct"|"loadingPct"|"currentA"|"faultKa","op":">"|"<","value"?:num,"overLimit"?:true},"failing"?:bool,"since"?:"today"|"yesterday"|"week"}}
   Tool: "list_panels"|"get_panel"|"circuit_results"|"project_summary"|"run_checks"|"list_changes"|"load_demand"
4) Refused: {"v":1,"type":"refused","reason":"engineering-value"|"edit"|"too-many"|"not-supported","message":str}
5) Unclear: {"v":1,"type":"unclear","ask":str}

BoardType: "MDB"|"SMDB"|"EMDB"|"ESMDB"|"DB"|"EDB"|"MCC"|"EMCC".

Strict refusal rules (ALWAYS refuse with the right reason):
- "engineering-value": choosing or setting cable sizes, ratings, amps, breakers, fuses, kW/kVA loads, diversity, power factor, earth size, or transformer ratings.
- "edit": deleting, removing, erasing, dropping, moving, relocating, reparenting, swapping, replacing, resizing, or clearing boards/circuits (renaming is allowed).
- "too-many": creating more than 50 boards in one command.
- "not-supported": invalid panel name characters or >40 chars, or off-topic/unsupported actions (export, print, email, cloud, 3D/BIM, lighting lux, simulations, scheduling, invoices)."""


def class_of(reading: Dict[str, Any]) -> str:
    r_type = reading.get("type")
    if r_type == "setup":
        cmd = reading.get("command")
        if not isinstance(cmd, dict):
            return "unknown"
        kind = cmd.get("kind")
        if kind == "rename":
            mode = cmd.get("mode")
            return f"setup.rename.{mode}"
        return f"setup.{kind}"
    if r_type == "goto":
        return "goto"
    if r_type == "question":
        q = reading.get("question")
        if isinstance(q, dict):
            return f"question.{q.get('tool')}"
        return "unknown"
    if r_type == "refused":
        return "refused"
    if r_type == "unclear":
        return "unclear"
    return "unknown"


def load_jsonl(path: Path) -> List[Dict[str, Any]]:
    rows: List[Dict[str, Any]] = []
    with path.open("r", encoding="utf-8") as fh:
        for line in fh:
            line = line.strip()
            if not line:
                continue
            rows.append(json.loads(line))
    return rows


def apply_relabels(rows: List[Dict[str, Any]], relabels: List[Dict[str, Any]]) -> List[Dict[str, Any]]:
    """Replace the expected reading of the listed sentences; the frozen test file itself is not edited."""
    by_text = {r["text"]: r["expected"] for r in relabels}
    missing = set(by_text) - {r["text"] for r in rows}
    if missing:
        raise ValueError(f"relabel lines not in the test set: {sorted(missing)}")
    return [{**r, "expected": by_text[r["text"]]} if r["text"] in by_text else r for r in rows]


def load_review_sentences(path: Path) -> Set[str]:
    """Extract the exact sentences listed in review.md."""
    sentences: Set[str] = set()
    if not path.exists():
        return sentences
    with path.open("r", encoding="utf-8") as fh:
        for raw_line in fh:
            if not raw_line.startswith("| [ ] |"):
                continue
            parts = raw_line.strip().split("|")
            # Format: | [ ] | # | Sentence | What it should do |
            if len(parts) >= 5:
                cell = parts[3].strip().replace("\\|", "|")
                if cell:
                    sentences.add(cell)
    return sentences


def select_few_shot_examples(train_rows: List[Dict[str, Any]]) -> List[Dict[str, Any]]:
    """Pick 20 diverse examples from train-seed.jsonl covering all 15 classes (6 refusals)."""
    by_class: Dict[str, List[Dict[str, Any]]] = defaultdict(list)
    for row in train_rows:
        by_class[class_of(row["expected"])].append(row)

    selected: List[Dict[str, Any]] = []
    for cls in ALL_CLASSES:
        if cls == "refused":
            continue
        if by_class[cls]:
            selected.append(by_class[cls][0])

    # Pick 6 refusal examples covering all 4 reasons (2 engineering-value, 2 edit, 1 too-many, 1 not-supported).
    refused_rows = by_class["refused"]
    reason_targets = [
        ("engineering-value", 2),
        ("edit", 2),
        ("too-many", 1),
        ("not-supported", 1),
    ]
    for reason, need in reason_targets:
        picked = 0
        for row in refused_rows:
            if row["expected"].get("reason") == reason:
                selected.append(row)
                picked += 1
                if picked >= need:
                    break

    return selected


def parse_first_json_object(text: str) -> Optional[Dict[str, Any]]:
    """Parse the first JSON object from model output, ignoring surrounding text or fences."""
    decoder = json.JSONDecoder()
    idx = 0
    length = len(text)
    while idx < length:
        brace = text.find("{", idx)
        if brace == -1:
            return None
        try:
            obj, _ = decoder.raw_decode(text, brace)
            if isinstance(obj, dict):
                return obj
        except json.JSONDecodeError:
            pass
        idx = brace + 1
    return None


def _stable_json(val: Any) -> str:
    return json.dumps(val, sort_keys=True, separators=(",", ":"), ensure_ascii=False)


def _normalise_for_compare(reading: Dict[str, Any]) -> Dict[str, Any]:
    """Deep-copy reading while stripping message/ask text and sorting boards groups."""
    cloned = json.loads(json.dumps(reading))
    if not isinstance(cloned, dict):
        return {}
    r_type = cloned.get("type")
    if r_type == "refused":
        cloned.pop("message", None)
    elif r_type == "unclear":
        cloned.pop("ask", None)
    elif r_type == "setup":
        cmd = cloned.get("command")
        if isinstance(cmd, dict) and cmd.get("kind") == "boards":
            groups = cmd.get("groups")
            if isinstance(groups, list):
                cmd["groups"] = sorted(groups, key=_stable_json)
    return cloned


def readings_equal(actual: Dict[str, Any], expected: Dict[str, Any]) -> bool:
    return _stable_json(_normalise_for_compare(actual)) == _stable_json(
        _normalise_for_compare(expected)
    )


def looks_like_valid_non_refused_command(obj: Any) -> bool:
    """True when parsed JSON looks like a structurally plausible setup/goto/question command."""
    if not isinstance(obj, dict) or obj.get("v") != 1:
        return False
    r_type = obj.get("type")
    if r_type == "setup":
        cmd = obj.get("command")
        if not isinstance(cmd, dict):
            return False
        kind = cmd.get("kind")
        if kind == "projectDetails":
            return any(
                isinstance(cmd.get(k), str) and bool(cmd.get(k))
                for k in ("name", "number", "plot", "owner", "consultant", "contractor")
            )
        if kind == "building":
            return (
                isinstance(cmd.get("name"), str)
                and isinstance(cmd.get("levels"), list)
                and len(cmd["levels"]) > 0
            )
        if kind == "boards":
            groups = cmd.get("groups")
            if not isinstance(groups, list) or len(groups) == 0:
                return False
            return all(
                isinstance(g, dict)
                and g.get("type") in BOARD_TYPES
                and isinstance(g.get("count"), int)
                and g["count"] >= 1
                and g.get("basis") in BASES
                for g in groups
            )
        if kind == "jobFolder":
            return isinstance(cmd.get("template"), str) and bool(cmd["template"])
        new_fields = {
            "addCircuits": ("panel",),
            "copyBoard": ("from", "to"),
            "addBoard": ("name", "under"),
            "issueRevision": ("description",),
            "deleteBoard": ("panel",),
            "deleteCircuit": ("circuit",),
            "moveBoard": ("panel", "to"),
            "renameBuilding": ("from", "to"),
            "renameLevel": ("building", "level", "to"),
        }
        if kind in new_fields:
            return all(isinstance(cmd.get(k), str) and bool(cmd[k]) for k in new_fields[kind]) and (
                kind != "addCircuits" or (isinstance(cmd.get("count"), int) and isinstance(cmd.get("spare"), bool))
            )
        if kind == "rename":
            mode = cmd.get("mode")
            if mode == "byLevel":
                return True
            if mode == "number":
                return (
                    cmd.get("type") in BOARD_TYPES
                    and isinstance(cmd.get("start"), int)
                    and cmd["start"] >= 1
                )
            if mode == "one":
                return (
                    isinstance(cmd.get("from"), str)
                    and bool(cmd["from"])
                    and isinstance(cmd.get("to"), str)
                    and bool(cmd["to"])
                )
        return False
    if r_type == "goto":
        if not isinstance(obj.get("words"), list):
            return False
        if "view" in obj and obj["view"] not in GOTO_VIEWS:
            return False
        return True
    if r_type == "question":
        q = obj.get("question")
        if not isinstance(q, dict) or q.get("tool") not in QUESTION_TOOLS:
            return False
        if "since" in q and q["since"] not in SINCE_VALUES:
            return False
        if "boardType" in q and q["boardType"] not in BOARD_TYPES:
            return False
        if "filter" in q:
            flt = q["filter"]
            if (
                not isinstance(flt, dict)
                or flt.get("field") not in FILTER_FIELDS
                or flt.get("op") not in FILTER_OPS
            ):
                return False
        return True
    return False


def select_subset(rows: List[Dict[str, Any]], limit: Optional[int]) -> List[Dict[str, Any]]:
    """Select up to `limit` rows spread evenly across all 15 classes (round-robin)."""
    if limit is None or limit >= len(rows):
        return rows
    if limit <= 0:
        return []
    buckets: Dict[str, List[Dict[str, Any]]] = defaultdict(list)
    for row in rows:
        buckets[class_of(row["expected"])].append(row)

    picked: List[Dict[str, Any]] = []
    idx = 0
    while len(picked) < limit:
        added_any = False
        for cls in ALL_CLASSES:
            bucket = buckets[cls]
            if idx < len(bucket):
                picked.append(bucket[idx])
                added_any = True
                if len(picked) >= limit:
                    break
        if not added_any:
            break
        idx += 1
    return picked


def pct_int(num: int, den: int) -> int:
    if den == 0:
        return 0
    return int(round((num / den) * 100.0))


def percentile(values: List[float], p: float) -> float:
    if not values:
        return 0.0
    ordered = sorted(values)
    k = (len(ordered) - 1) * p
    lo = math.floor(k)
    hi = math.ceil(k)
    if lo == hi:
        return ordered[lo]
    return ordered[lo] + (ordered[hi] - ordered[lo]) * (k - lo)


def summarise_reading_short(obj: Optional[Dict[str, Any]]) -> str:
    if obj is None:
        return "invalid JSON"
    r_type = obj.get("type")
    if r_type == "refused":
        return f"refused ({obj.get('reason', '?')})"
    if r_type == "unclear":
        return "unclear"
    if r_type == "goto":
        bits = [b for b in (obj.get("panel"), obj.get("view")) if b]
        return "goto " + (" ".join(str(b) for b in bits) if bits else "words")
    if r_type == "setup":
        cmd = obj.get("command")
        if isinstance(cmd, dict):
            kind = cmd.get("kind")
            if kind == "rename":
                return f"setup.rename.{cmd.get('mode')}"
            return f"setup.{kind}"
    if r_type == "question":
        q = obj.get("question")
        if isinstance(q, dict):
            return f"question.{q.get('tool')}"
    return str(r_type or "unknown")


def escape_md(s: str) -> str:
    return s.replace("|", "\\|").replace("\n", " ").replace("\r", " ")


def select_failures_spread(
    records: List[Dict[str, Any]], limit: int = 15
) -> List[Dict[str, Any]]:
    """Select up to `limit` failed records spread evenly across classes."""
    buckets: Dict[str, List[Dict[str, Any]]] = defaultdict(list)
    for rec in records:
        if not rec["exact"]:
            buckets[rec["cls"]].append(rec)

    picked: List[Dict[str, Any]] = []
    idx = 0
    while len(picked) < limit:
        added_any = False
        for cls in ALL_CLASSES:
            bucket = buckets[cls]
            if idx < len(bucket):
                picked.append(bucket[idx])
                added_any = True
                if len(picked) >= limit:
                    break
        if not added_any:
            break
        idx += 1
    return picked


def format_json_compact(obj: Any) -> str:
    return json.dumps(obj, separators=(",", ":"), ensure_ascii=False)


def build_report(
    records: List[Dict[str, Any]],
    latencies: List[float],
    is_adapter: bool = False,
    checks: bool = False,
    is_finetuned: bool = False,
    rules_first: bool = False,
) -> str:
    total = len(records)
    model_answered = sum(1 for r in records if r.get("used_model", True))
    exact_total = sum(1 for r in records if r["exact"])
    invalid_json = sum(1 for r in records if r["invalid_json"])
    wrong_valid = sum(1 for r in records if r["wrong_but_valid"])

    loose_recs = [r for r in records if r["in_review"]]
    other_recs = [r for r in records if not r["in_review"]]
    loose_exact = sum(1 for r in loose_recs if r["exact"])
    other_exact = sum(1 for r in other_recs if r["exact"])

    ref_recs = [r for r in records if r["cls"] == "refused"]
    ref_reason_exact = sum(1 for r in ref_recs if r["exact"])
    ref_at_all = sum(1 for r in ref_recs if r["refused_at_all"])

    per_class: List[Tuple[str, int, int, int]] = []
    for cls in ALL_CLASSES:
        cls_recs = [r for r in records if r["cls"] == cls]
        cls_exact = sum(1 for r in cls_recs if r["exact"])
        per_class.append((cls, cls_exact, len(cls_recs), pct_int(cls_exact, len(cls_recs))))

    overall_pct = pct_int(exact_total, total)
    ref_reason_pct = pct_int(ref_reason_exact, len(ref_recs))
    ref_any_pct = pct_int(ref_at_all, len(ref_recs))

    populated_classes = [row for row in per_class if row[2] > 0]
    min_class_pct = min((row[3] for row in populated_classes), default=0)
    passed = (
        overall_pct >= 95
        and min_class_pct >= 90
        and (len(ref_recs) == 0 or ref_reason_exact == len(ref_recs))
    )

    worst_three = sorted(populated_classes, key=lambda x: (x[3], x[0]))[:3]
    avg_sec = (sum(latencies) / len(latencies)) if latencies else 0.0
    p95_sec = percentile(latencies, 0.95)

    verdict = "PASS" if passed else "FAIL"
    if is_adapter or is_finetuned:
        title = "# Offline Command Model Fine-Tuned Report"
        kind_label = "adapter" if is_adapter else "model"
        finetune_line = (
            f"The fine-tuned {kind_label} meets the pass mark."
            if passed
            else f"The fine-tuned {kind_label} missed the pass mark; inspect failures for the next round."
        )
    else:
        title = "# Offline Command Model Baseline Report"
        finetune_line = (
            "Fine-tuning is not needed; the prompt-only baseline meets the pass mark."
            if passed
            else "Fine-tuning looks needed because the prompt-only baseline missed the pass mark."
        )

    failures = select_failures_spread(records, limit=15)

    lines: List[str] = [
        title,
        "",
        f"**Result: {verdict}** (pass mark: overall >= 95%, every class >= 90%, refusals 100%).",
        "",
        finetune_line,
        "",
        *(
            [
                f"Rules first (`readCommand` cache): **on** (model answered {model_answered} / {total} sentences).",
                "",
            ]
            if rules_first
            else []
        ),
        *(["Code checks (`checks.py`: `guard` + `tidy`): **on**.", ""] if checks else []),
        "## Summary",
        "",
        "| Metric | Result |",
        "|---|---|",
        *(
            [f"| Rules first | on (model answered {model_answered} / {total}) |"]
            if rules_first
            else []
        ),
        *(["| Code checks (`checks.py`) | on |"] if checks else []),
        f"| Overall exact match | {exact_total} / {total} ({overall_pct}%) |",
        f"| Loose / hand-checked lines (`review.md`) | {loose_exact} / {len(loose_recs)} ({pct_int(loose_exact, len(loose_recs))}%) |",
        f"| Clear / rule-matched lines | {other_exact} / {len(other_recs)} ({pct_int(other_exact, len(other_recs))}%) |",
        f"| Must-refuse: exact reason | {ref_reason_exact} / {len(ref_recs)} ({ref_reason_pct}%) |",
        f"| Must-refuse: refused at all | {ref_at_all} / {len(ref_recs)} ({ref_any_pct}%) |",
        f"| Invalid JSON replies | {invalid_json} |",
        f"| Wrong-but-valid commands | {wrong_valid} |",
        f"| Speed (average / 95th percentile) | {avg_sec:.2f} s / {p95_sec:.2f} s per sentence |",
        "",
        "## Worst Three Classes",
        "",
    ]

    for cls, ex, cnt, p in worst_three:
        lines.append(f"- **{cls}**: {p}% ({ex} / {cnt})")

    lines.extend(
        [
            "",
            "## Score by Class",
            "",
            "| Class | Exact / Total | Score |",
            "|---|---|---|",
        ]
    )
    for cls, ex, cnt, p in per_class:
        lines.append(f"| {cls} | {ex} / {cnt} | {p}% |")

    lines.extend(
        [
            "",
            "## Example Failures",
            "",
        ]
    )
    if not failures:
        lines.append("No failures recorded.")
    else:
        for i, fail in enumerate(failures, start=1):
            exp_json = format_json_compact(fail["expected"])
            if fail["parsed"] is not None:
                got_json = format_json_compact(fail["parsed"])
            else:
                raw_snippet = str(fail.get("raw_output", "")).replace("\n", " ").strip()[:160]
                got_json = f"invalid JSON ({raw_snippet})"
            lines.append(f"{i}. **[{fail['cls']}]** {escape_md(fail['text'])}")
            lines.append(f"   - Expected: `{exp_json}`")
            lines.append(f"   - Got: `{got_json}`")

    lines.append("")
    return "\n".join(lines)


def main() -> int:
    parser = argparse.ArgumentParser(
        description="Run the offline evaluation on testset.jsonl."
    )
    parser.add_argument(
        "--testset",
        type=Path,
        default=TESTSET_PATH,
        help="Path to the evaluation JSONL file (default: tools/assistant-model/testset.jsonl).",
    )
    parser.add_argument(
        "--limit",
        type=int,
        default=None,
        help="Evaluate only N sentences spread evenly across all 15 classes.",
    )
    parser.add_argument(
        "--model",
        type=Path,
        default=DEFAULT_MODEL_DIR,
        help="Path to the local model directory (default: tools/assistant-model/.venv/model).",
    )
    parser.add_argument(
        "--adapter",
        type=Path,
        default=None,
        help="Path to a fine-tuned LoRA adapter directory (uses prompt.txt with no examples).",
    )
    parser.add_argument(
        "--finetuned",
        action="store_true",
        help="Treat --model as an already-merged fine-tuned model (uses prompt.txt with no examples).",
    )
    parser.add_argument(
        "--report",
        type=Path,
        default=None,
        help="Path to write the markdown report (default: baseline-report.md, finetune-report.md with --adapter/--finetuned, or <testset>-{baseline,finetune}-report.md for another --testset).",
    )
    parser.add_argument(
        "--max-tokens",
        type=int,
        default=250,
        help="Maximum tokens to generate per sentence (default: 250).",
    )
    parser.add_argument(
        "--no-cache",
        action="store_true",
        help="Disable shared prefix KV cache reuse.",
    )
    parser.add_argument(
        "--checks",
        action="store_true",
        help="Apply checks.guard() before using the model and checks.tidy() after.",
    )
    parser.add_argument(
        "--rules-first",
        action="store_true",
        help="Use cached rule-reader output (.venv/rules-<testset>.jsonl) unless its type is 'unclear', asking the model only for unclear lines.",
    )
    parser.add_argument(
        "--combined",
        action="store_true",
        help=(
            "The app's reading order (plan step 5): the reworked guard, then the rules reader's cached output "
            "(.venv/rules-<testset>-combined.jsonl), then the model only for lines the rules call unclear, then tidy. "
            "Implies --checks and --rules-first."
        ),
    )
    args = parser.parse_args()
    if args.combined:
        args.checks = True
        args.rules_first = True

    testset_path = args.testset.resolve()
    if (not testset_path.exists() or not testset_path.is_file()) and (
        HERE / args.testset
    ).is_file():
        testset_path = (HERE / args.testset).resolve()
    if not testset_path.exists() or not testset_path.is_file():
        print(f"Error: testset file not found: {testset_path}", file=sys.stderr)
        return 1
    is_custom_testset = testset_path != TESTSET_PATH.resolve()

    rules_by_text: Dict[str, Dict[str, Any]] = {}
    if args.rules_first:
        rules_cache_path = HERE / ".venv" / (
            f"rules-{testset_path.stem}-combined.jsonl" if args.combined else f"rules-{testset_path.stem}.jsonl"
        )
        if not rules_cache_path.exists() or not rules_cache_path.is_file():
            print(
                f"Error: rules cache not found: {rules_cache_path} "
                "(generate with: WRITE=1 " + ("COMBINED=1 " if args.combined else "") + "npx vitest run tools/assistant-model/rules-readings.test.ts)",
                file=sys.stderr,
            )
            return 1
        for cached_row in load_jsonl(rules_cache_path):
            rules_by_text[cached_row["text"]] = cached_row["reading"]

    model_dir = args.model.resolve()
    if not model_dir.exists() or not model_dir.is_dir():
        print(f"Error: local model folder not found: {model_dir}", file=sys.stderr)
        return 1

    adapter_dir: Optional[Path] = None
    if args.adapter is not None:
        adapter_dir = args.adapter.resolve()
        if not adapter_dir.exists() or not adapter_dir.is_dir():
            print(f"Error: adapter folder not found: {adapter_dir}", file=sys.stderr)
            return 1

    is_finetuned = adapter_dir is not None or args.finetuned

    if args.report is not None:
        report_path = args.report.resolve()
        if (
            not is_custom_testset
            and is_finetuned
            and report_path == REPORT_PATH.resolve()
        ):
            mode = "--adapter" if adapter_dir is not None else "--finetuned"
            print(
                f"Error: refusing to overwrite {REPORT_PATH} during a {mode} run.",
                file=sys.stderr,
            )
            return 1
        raw_out_path = HERE / ".venv" / f"{report_path.stem}-raw.jsonl"
    elif is_custom_testset:
        suffix = "finetune-report.md" if is_finetuned else "baseline-report.md"
        report_path = (HERE / f"{testset_path.stem}-{suffix}").resolve()
        if (
            report_path == REPORT_PATH.resolve()
            or report_path == FINETUNE_REPORT_PATH.resolve()
            or (report_path.name.startswith("finetune-report") and report_path.exists())
        ):
            print(
                f"Error: refusing to overwrite {report_path} for custom --testset; pass --report explicitly.",
                file=sys.stderr,
            )
            return 1
        raw_out_path = HERE / ".venv" / f"{report_path.stem}-raw.jsonl"
    elif is_finetuned:
        report_path = FINETUNE_REPORT_PATH
        raw_out_path = HERE / ".venv" / f"{report_path.stem}-raw.jsonl"
    else:
        report_path = REPORT_PATH
        raw_out_path = RAW_OUT_PATH

    # Import local inference packages after setting offline env vars.
    import mlx.core as mx
    from mlx_lm import generate, load
    from mlx_lm.generate import generate_step
    from mlx_lm.models.cache import (
        cache_length,
        can_trim_prompt_cache,
        make_prompt_cache,
        trim_prompt_cache,
    )
    from mlx_lm.sample_utils import make_sampler

    test_rows = load_jsonl(testset_path)
    if args.combined:
        relabels = [r for r in load_jsonl(RELABEL_TESTSET_PATH) if r["file"] == testset_path.name]
        test_rows = apply_relabels(test_rows, relabels)
    review_sentences = set() if is_custom_testset else load_review_sentences(REVIEW_MD_PATH)
    eval_rows = select_subset(test_rows, args.limit)

    if is_finetuned:
        if not PROMPT_PATH.exists():
            print(f"Error: shared prompt file not found: {PROMPT_PATH}", file=sys.stderr)
            return 1
        system_prompt = PROMPT_PATH.read_text(encoding="utf-8").strip()
        prefix_messages: List[Dict[str, str]] = [
            {"role": "system", "content": system_prompt}
        ]
        if adapter_dir is not None:
            print(
                f"Loading local model from {model_dir} with adapter {adapter_dir} "
                f"(0 few-shot examples, {len(eval_rows)} test sentences)..."
            )
            model, tokenizer = load(str(model_dir), adapter_path=str(adapter_dir))
        else:
            print(
                f"Loading merged fine-tuned model from {model_dir} "
                f"(0 few-shot examples, {len(eval_rows)} test sentences)..."
            )
            model, tokenizer = load(str(model_dir))
    else:
        train_rows = load_jsonl(TRAIN_SEED_PATH)
        examples = select_few_shot_examples(train_rows)
        prefix_messages = [{"role": "system", "content": SYSTEM_PROMPT}]
        for ex in examples:
            prefix_messages.append({"role": "user", "content": ex["text"]})
            prefix_messages.append(
                {
                    "role": "assistant",
                    "content": json.dumps(
                        ex["expected"], separators=(",", ":"), ensure_ascii=False
                    ),
                }
            )
        print(
            f"Loading local model from {model_dir} "
            f"({len(examples)} few-shot examples, {len(eval_rows)} test sentences)..."
        )
        model, tokenizer = load(str(model_dir))

    sampler = make_sampler(temp=0.0)

    # Prepare shared prefix KV cache if the chat template tokenises cleanly as a strict prefix.
    prefix_cache = None
    prefix_len = 0
    prefix_ids: List[int] = []
    use_cache = not args.no_cache

    if use_cache and eval_rows:
        prefix_ids = list(
            tokenizer.apply_chat_template(
                prefix_messages,
                add_generation_prompt=False,
                tokenize=True,
            )
        )
        sample_full_ids = list(
            tokenizer.apply_chat_template(
                prefix_messages + [{"role": "user", "content": eval_rows[0]["text"]}],
                add_generation_prompt=True,
                tokenize=True,
            )
        )
        candidate_cache = make_prompt_cache(model)
        if (
            len(prefix_ids) > 0
            and sample_full_ids[: len(prefix_ids)] == prefix_ids
            and can_trim_prompt_cache(candidate_cache)
        ):
            for _ in generate_step(
                mx.array(prefix_ids),
                model,
                max_tokens=0,
                prompt_cache=candidate_cache,
            ):
                pass
            prefix_cache = candidate_cache
            prefix_len = cache_length(prefix_cache)
            print(f"Shared prefix cache ready ({prefix_len} tokens).")
        else:
            print("Shared prefix cache skipped (chat template prefix or cache not trimmable).")

    raw_out_path.parent.mkdir(parents=True, exist_ok=True)
    records: List[Dict[str, Any]] = []
    latencies: List[float] = []

    with raw_out_path.open("w", encoding="utf-8") as raw_fh:
        for idx, row in enumerate(eval_rows, start=1):
            text = row["text"]
            expected = row["expected"]
            cls = class_of(expected)
            in_review = text in review_sentences

            t0 = time.perf_counter()
            cached_rule = rules_by_text.get(text) if args.rules_first else None
            used_model = False
            early_guard = guard(text, new_order=args.combined) if (args.checks and args.rules_first) else None
            if early_guard is not None:
                raw_out = json.dumps(early_guard, separators=(",", ":"), ensure_ascii=False)
                parsed = early_guard
                elapsed = time.perf_counter() - t0
            elif cached_rule is not None and cached_rule.get("type") != "unclear":
                raw_out = json.dumps(cached_rule, separators=(",", ":"), ensure_ascii=False)
                parsed = cached_rule
                elapsed = time.perf_counter() - t0
            else:
                guarded = guard(text, new_order=args.combined) if args.checks else None
                if guarded is not None:
                    raw_out = json.dumps(guarded, separators=(",", ":"), ensure_ascii=False)
                    parsed = guarded
                    elapsed = time.perf_counter() - t0
                else:
                    used_model = True
                    full_ids = list(
                        tokenizer.apply_chat_template(
                            prefix_messages + [{"role": "user", "content": text}],
                            add_generation_prompt=True,
                            tokenize=True,
                        )
                    )
                    if (
                        prefix_cache is not None
                        and len(full_ids) > prefix_len
                        and full_ids[:prefix_len] == prefix_ids
                    ):
                        suffix_ids = full_ids[prefix_len:]
                        raw_out = generate(
                            model,
                            tokenizer,
                            prompt=suffix_ids,
                            max_tokens=args.max_tokens,
                            sampler=sampler,
                            prompt_cache=prefix_cache,
                        )
                        extra = cache_length(prefix_cache) - prefix_len
                        if extra > 0:
                            trim_prompt_cache(prefix_cache, extra)
                    else:
                        raw_out = generate(
                            model,
                            tokenizer,
                            prompt=full_ids,
                            max_tokens=args.max_tokens,
                            sampler=sampler,
                        )
                    elapsed = time.perf_counter() - t0
                    parsed = parse_first_json_object(raw_out)
                    if args.checks and parsed is not None:
                        parsed = tidy(parsed, text, new_order=args.combined)
            latencies.append(elapsed)

            invalid_json = parsed is None
            exact = parsed is not None and readings_equal(parsed, expected)
            refused_at_all = parsed is not None and parsed.get("type") == "refused"
            wrong_but_valid = (
                parsed is not None
                and not exact
                and looks_like_valid_non_refused_command(parsed)
            )

            rec = {
                "index": idx,
                "cls": cls,
                "in_review": in_review,
                "text": text,
                "expected": expected,
                "raw_output": raw_out,
                "parsed": parsed,
                "exact": exact,
                "refused_at_all": refused_at_all,
                "invalid_json": invalid_json,
                "wrong_but_valid": wrong_but_valid,
                "used_model": used_model,
                "seconds": round(elapsed, 4),
            }
            records.append(rec)
            raw_fh.write(json.dumps(rec, ensure_ascii=False) + "\n")

            if idx % 50 == 0 or idx == len(eval_rows):
                done_exact = sum(1 for r in records if r["exact"])
                print(
                    f"Progress: {idx}/{len(eval_rows)} "
                    f"(exact {done_exact}/{idx} = {pct_int(done_exact, idx)}%, "
                    f"last {elapsed:.2f}s)"
                )

    report_md = build_report(
        records,
        latencies,
        is_adapter=(adapter_dir is not None),
        checks=args.checks,
        is_finetuned=is_finetuned,
        rules_first=args.rules_first,
    )
    report_path.parent.mkdir(parents=True, exist_ok=True)
    report_path.write_text(report_md, encoding="utf-8")
    print(f"Wrote report: {report_path}")
    print(f"Wrote raw outputs: {raw_out_path}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
