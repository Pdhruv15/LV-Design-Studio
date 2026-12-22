#!/usr/bin/env python3
"""Offline LoRA fine-tuning script for the sentence-to-command translator.

Converts tools/assistant-model/train.jsonl and valid.jsonl into the chat JSONL
format expected by mlx_lm under tools/assistant-model/.venv/ft-data/, then runs
offline LoRA fine-tuning from tools/assistant-model/.venv/model and writes
adapters to tools/assistant-model/.venv/adapters/round<N>.
"""

from __future__ import annotations

import argparse
import json
import os
import re
import sys
import types
from pathlib import Path
from typing import Any, Dict, List, Optional, Tuple

# Enforce strictly offline execution before importing model libraries.
os.environ["HF_HUB_OFFLINE"] = "1"
os.environ["TRANSFORMERS_OFFLINE"] = "1"

HERE = Path(__file__).resolve().parent
DEFAULT_MODEL_DIR = HERE / ".venv" / "model"
PROMPT_PATH = HERE / "prompt.txt"
TRAIN_IN_PATH = HERE / "train.jsonl"
VALID_IN_PATH = HERE / "valid.jsonl"
# Create and change commands (plan step 4): extra rows, plus old lines whose reading changed (relabel-legacy.jsonl).
TRAIN_CHANGE_PATH = HERE / "train-change.jsonl"
VALID_CHANGE_PATH = HERE / "valid-change.jsonl"
RELABEL_PATH = HERE / "relabel-legacy.jsonl"
FT_DATA_DIR = HERE / ".venv" / "ft-data"
ADAPTERS_ROOT = HERE / ".venv" / "adapters"

MAX_PROMPT_TOKENS = 200
DEFAULT_BATCH_SIZE = 4
DEFAULT_ITERS = 3500
DEFAULT_SAVE_EVERY = 500
DEFAULT_STEPS_PER_EVAL = 500
DEFAULT_VAL_BATCHES = 25
DEFAULT_NUM_LAYERS = 12
DEFAULT_LEARNING_RATE = 1e-4
DEFAULT_SEED = 42


def load_jsonl(path: Path) -> List[Dict[str, Any]]:
    rows: List[Dict[str, Any]] = []
    with path.open("r", encoding="utf-8") as fh:
        for line in fh:
            line = line.strip()
            if not line:
                continue
            rows.append(json.loads(line))
    return rows


def to_chat_record(system_prompt: str, row: Dict[str, Any]) -> Dict[str, Any]:
    target = json.dumps(row["expected"], separators=(",", ":"), ensure_ascii=False)
    return {
        "messages": [
            {"role": "system", "content": system_prompt},
            {"role": "user", "content": row["text"]},
            {"role": "assistant", "content": target},
        ]
    }


_TAG_RE = re.compile(r"\b(?:lv-?mdb|lv-?emdb|esmdb|emdb|emcc|smdb|mdb|mcc|edb|db)[\s-]?[a-z]*\d+[a-z0-9-]*\b", re.I)
_DELETE_RE = re.compile(r"\b(delete|remove|drop|discard|wipe|erase|strip out|take out|bin|scrap|get rid of|del|rm)\b", re.I)
_MOVE_RE = re.compile(r"\b(move|relocate|shift|reparent|re-?parent|re-?feed)\b", re.I)
_COPY_RE = re.compile(r"\b(copy|duplicate|clone|dup)\b", re.I)
_NOT_ONE_RE = re.compile(r"\b(all|every|each|circuit|from (?:block|wing|tower|villa|level)|level|floor|\d+f|l\d+|and|then|re-?run|check)\b", re.I)


def conflicts_with_new_commands(row: Dict[str, Any]) -> bool:
    """An old 'edit' refusal for a single-board delete, move or copy: the Assistant now does these, so the line would teach the opposite."""
    exp = row["expected"]
    if exp.get("type") != "refused" or exp.get("reason") != "edit":
        return False
    text = row["text"]
    tags = {t.lower().replace(" ", "-") for t in _TAG_RE.findall(text)}
    if _NOT_ONE_RE.search(text):
        return False
    if len(tags) == 1 and _DELETE_RE.search(text):
        return True
    if len(tags) == 2 and (_MOVE_RE.search(text) or _COPY_RE.search(text)) and not re.search(r"\b(swap|over|and)\b", text, re.I):
        return True
    return False


def write_chat_jsonl(path: Path, records: List[Dict[str, Any]]) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    with path.open("w", encoding="utf-8") as fh:
        for rec in records:
            fh.write(json.dumps(rec, separators=(",", ":"), ensure_ascii=False) + "\n")


def measure_token_lengths(
    model_dir: Path,
    system_prompt: str,
    records: List[Dict[str, Any]],
) -> Tuple[int, int]:
    from transformers import AutoTokenizer

    tokenizer = AutoTokenizer.from_pretrained(str(model_dir), local_files_only=True)
    prompt_tokens = len(tokenizer.encode(system_prompt))
    max_seq = 0
    for rec in records:
        ids = tokenizer.apply_chat_template(rec["messages"], tokenize=True)
        if len(ids) > max_seq:
            max_seq = len(ids)
    return prompt_tokens, max_seq


def choose_max_seq_length(max_tokens: int) -> int:
    # Pad up to a multiple of 64 with generous headroom so no line is truncated.
    padded = ((max_tokens + 32 + 63) // 64) * 64
    return max(512, padded)


def prepare_data(
    model_dir: Path,
    extra: Optional[List[Path]] = None,
    extra_repeat: int = 1,
    old_sample: int = 0,
) -> Tuple[int, int, int, int, int]:
    if not PROMPT_PATH.exists():
        raise FileNotFoundError(f"Missing shared prompt file: {PROMPT_PATH}")
    if not TRAIN_IN_PATH.exists():
        raise FileNotFoundError(f"Missing training file: {TRAIN_IN_PATH}")
    if not VALID_IN_PATH.exists():
        raise FileNotFoundError(f"Missing validation file: {VALID_IN_PATH}")

    system_prompt = PROMPT_PATH.read_text(encoding="utf-8").strip()
    train_rows = load_jsonl(TRAIN_IN_PATH)
    valid_rows = load_jsonl(VALID_IN_PATH)
    if TRAIN_CHANGE_PATH.exists():
        relabel = {
            r["text"]: r["expected"]
            for r in (load_jsonl(RELABEL_PATH) if RELABEL_PATH.exists() else [])
            if r["file"] in ("train.jsonl", "valid.jsonl")
        }
        for rows in (train_rows, valid_rows):
            for row in rows:
                if row["text"] in relabel:
                    row["expected"] = relabel[row["text"]]
        n_before = len(train_rows) + len(valid_rows)
        train_rows = [r for r in train_rows if not conflicts_with_new_commands(r)]
        valid_rows = [r for r in valid_rows if not conflicts_with_new_commands(r)]
        print(f"Dropped {n_before - len(train_rows) - len(valid_rows)} old single-board delete/move/copy refusals")
        if old_sample > 0:
            # Focus round: keep only a seeded sample of the old rows, so the extra rows are not drowned.
            # Old refusals are kept in full (they are the rows most at risk of being forgotten).
            import random

            rng = random.Random(DEFAULT_SEED)
            refusals = [r for r in train_rows if r["expected"].get("type") == "refused"]
            others = [r for r in train_rows if r["expected"].get("type") != "refused"]
            train_rows = rng.sample(refusals, min(len(refusals), old_sample // 3)) + rng.sample(
                others, min(len(others), old_sample - old_sample // 3)
            )
            print(f"Focus round: kept {len(train_rows)} old rows")
        train_rows += load_jsonl(TRAIN_CHANGE_PATH)
        valid_rows += load_jsonl(VALID_CHANGE_PATH)
    if extra is not None:
        for extra_path in extra:
            train_rows += load_jsonl(extra_path) * extra_repeat

    train_chat = [to_chat_record(system_prompt, r) for r in train_rows]
    valid_chat = [to_chat_record(system_prompt, r) for r in valid_rows]

    write_chat_jsonl(FT_DATA_DIR / "train.jsonl", train_chat)
    write_chat_jsonl(FT_DATA_DIR / "valid.jsonl", valid_chat)

    prompt_tokens, max_seq_tokens = measure_token_lengths(
        model_dir, system_prompt, train_chat + valid_chat
    )
    if prompt_tokens >= MAX_PROMPT_TOKENS:
        raise ValueError(
            f"prompt.txt is {prompt_tokens} tokens, must be under {MAX_PROMPT_TOKENS}."
        )
    max_seq_length = choose_max_seq_length(max_seq_tokens)
    return len(train_chat), len(valid_chat), prompt_tokens, max_seq_tokens, max_seq_length


def main() -> int:
    parser = argparse.ArgumentParser(
        description="Prepare chat fine-tuning data and run offline LoRA training."
    )
    parser.add_argument(
        "--round",
        type=int,
        default=1,
        help="Training round number; adapters save to .venv/adapters/round<N> (default: 1).",
    )
    parser.add_argument(
        "--iters",
        type=int,
        default=DEFAULT_ITERS,
        help=f"Number of LoRA training iterations (default: {DEFAULT_ITERS}).",
    )
    parser.add_argument(
        "--batch-size",
        type=int,
        default=DEFAULT_BATCH_SIZE,
        help=f"Training minibatch size (default: {DEFAULT_BATCH_SIZE}).",
    )
    parser.add_argument(
        "--num-layers",
        type=int,
        default=DEFAULT_NUM_LAYERS,
        help=f"Number of transformer layers to adapt (default: {DEFAULT_NUM_LAYERS}).",
    )
    parser.add_argument(
        "--learning-rate",
        type=float,
        default=DEFAULT_LEARNING_RATE,
        help=f"Peak learning rate (default: {DEFAULT_LEARNING_RATE}).",
    )
    parser.add_argument(
        "--model",
        type=Path,
        default=DEFAULT_MODEL_DIR,
        help="Path to the local base model directory (default: tools/assistant-model/.venv/model).",
    )
    parser.add_argument(
        "--resume",
        type=Path,
        default=None,
        metavar="ADAPTER_FILE",
        help="Path to an existing adapter .safetensors file to resume LoRA training from.",
    )
    parser.add_argument("--extra", type=Path, nargs="+", default=None, help="Extra training rows (JSONL files), added after the usual data.")
    parser.add_argument("--extra-repeat", type=int, default=1, help="Times the --extra rows are repeated (default: 1).")
    parser.add_argument("--old-sample", type=int, default=0, help="Keep only N old train rows (a third of them refusals); 0 keeps all.")
    parser.add_argument(
        "--prepare-only",
        action="store_true",
        help="Only write .venv/ft-data/{train,valid}.jsonl and exit without training.",
    )
    args = parser.parse_args()

    if args.round < 1:
        print("Error: --round must be >= 1", file=sys.stderr)
        return 1

    model_dir = args.model.resolve()
    if not model_dir.exists() or not model_dir.is_dir():
        print(f"Error: local model folder not found: {model_dir}", file=sys.stderr)
        return 1

    resume_adapter: Optional[str] = None
    if args.resume is not None:
        resume_path = args.resume.resolve()
        if not resume_path.exists() or not resume_path.is_file():
            print(f"Error: resume adapter file not found: {resume_path}", file=sys.stderr)
            return 1
        resume_adapter = str(resume_path)

    train_n, valid_n, prompt_toks, max_toks, max_seq_len = prepare_data(model_dir, args.extra, args.extra_repeat, args.old_sample)
    adapter_dir = ADAPTERS_ROOT / f"round{args.round}"

    print(f"Prepared {train_n} train and {valid_n} valid rows in {FT_DATA_DIR}")
    print(
        f"Prompt tokens: {prompt_toks} (< {MAX_PROMPT_TOKENS}); "
        f"longest sample: {max_toks} tokens; max_seq_length: {max_seq_len}"
    )

    if args.prepare_only:
        return 0

    from mlx_lm import lora as mlx_lora

    warmup = min(100, max(args.iters // 20, 1))
    decay_steps = max(args.iters - warmup, 1)

    cfg: Dict[str, Any] = dict(mlx_lora.CONFIG_DEFAULTS)
    cfg.update(
        {
            "model": str(model_dir),
            "train": True,
            "test": False,
            "fine_tune_type": "lora",
            "optimizer": "adamw",
            "optimizer_config": {
                "adamw": {"weight_decay": 0.01},
            },
            "data": str(FT_DATA_DIR),
            "seed": DEFAULT_SEED,
            "num_layers": args.num_layers,
            "batch_size": args.batch_size,
            "iters": args.iters,
            "val_batches": DEFAULT_VAL_BATCHES,
            "learning_rate": args.learning_rate,
            "lr_schedule": {
                "name": "cosine_decay",
                "warmup": warmup,
                "warmup_init": 1e-6,
                "arguments": [args.learning_rate, decay_steps, 1e-5],
            },
            "steps_per_report": 50,
            "steps_per_eval": DEFAULT_STEPS_PER_EVAL,
            "resume_adapter_file": resume_adapter,
            "adapter_path": str(adapter_dir),
            "save_every": DEFAULT_SAVE_EVERY,
            "test_batches": 0,
            "max_seq_length": max_seq_len,
            "grad_checkpoint": False,
            "grad_accumulation_steps": 1,
            "lora_parameters": {"rank": 8, "dropout": 0.05, "scale": 20.0},
            "mask_prompt": True,
            "report_to": None,
            "project_name": None,
        }
    )

    resume_note = f", resume={resume_adapter}" if resume_adapter else ""
    print(
        f"Starting offline LoRA training: round={args.round}, iters={args.iters}, "
        f"batch_size={args.batch_size}, num_layers={args.num_layers}, "
        f"save_every={DEFAULT_SAVE_EVERY}, adapters={adapter_dir}{resume_note}"
    )
    mlx_lora.run(types.SimpleNamespace(**cfg))
    print(f"Saved adapters to {adapter_dir}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
