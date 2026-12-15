# Assistant Command Model — Test Set & Generator

Offline, deterministic test set, training seed, validator, review sheet, and rule-reader baseline for `src/assistant/reader.ts`.

## Files

- `normalise.ts` — text normalisation (lower case, strip punctuation, sort words) and Jaccard word-overlap helper.
- `validate.ts` — strict runtime `Reading` validator (no unknown keys, all enums/unions checked, type-linked to `src/assistant/reader.ts`) and `classOf(reading, tag)` mapping to the 15 classes.
- `templates-test.ts` — test-only templates, slot pools, `sentences.test.ts` cases, loose-wording variants, and hand-labelled must-refuse sentences.
- `templates-train.ts` — disjoint training-only templates, slot pools, and hand-labelled refusals (never shares templates or slots with `templates-test.ts`).
- `generate.ts` — fixed-seed deterministic generator that builds the JSONL datasets, human review sheet, and rule-reader score sheet.
- `testset.jsonl` — frozen test set (`{"text": "...", "expected": {...Reading}}`), covering all 15 classes with loose wording and must-refuse cases.
- `train-seed.jsonl` — training seed from `templates-train.ts`, verified to have no normalised duplicates and no Jaccard overlap above `0.8` with `testset.jsonl`.
- `review.md` — human review checklist of all test lines whose label did not come directly from `readCommand` on that exact text.
- `rules-score.md` — baseline score of the current rule reader (`readCommand`) on `testset.jsonl`.
- `generate.test.ts` — Vitest entry point for regenerating files when `WRITE=1` is set.
- `assistant-model.test.ts` — Vitest suite verifying schema validity, class counts, shares, no-leak rules, review coverage, and byte-identical determinism.

## Commands

Regenerate `testset.jsonl`, `train-seed.jsonl`, `review.md`, and `rules-score.md`:

```bash
WRITE=1 npx vitest run tools/assistant-model/generate.test.ts --reporter=dot
```

Run all checks:

```bash
npx vitest run tools/assistant-model --reporter=dot
```

Run the offline baseline scorer (writes `baseline-report.md` and `.venv/baseline-raw.jsonl`; use `--limit N` for a quick sample):

```bash
tools/assistant-model/.venv/bin/python tools/assistant-model/score.py
```

Train a local LoRA adapter (saves to `.venv/adapters/round1`; add `--prepare-only` to only build `.venv/ft-data/`):
`tools/assistant-model/.venv/bin/python tools/assistant-model/train.py --round 1`
Score a trained adapter (writes `finetune-report.md` and `.venv/finetune-report-raw.jsonl`):
`tools/assistant-model/.venv/bin/python tools/assistant-model/score.py --adapter tools/assistant-model/.venv/adapters/round1`
- `checks.py` — pure-Python `guard()` (pre-model refusals incl. invalid rename targets) and `tidy()` (post-model level/tag normalisation, rename-one checks/fallback, building name/level repair).
- `checks_test.py` — standard-library tests for `checks.py`, including zero false refusals over `train.jsonl` (`python3 tools/assistant-model/checks_test.py`).
- `rules-readings.test.ts` — generates `.venv/rules-testset.jsonl` and `.venv/rules-fresh.jsonl` (`WRITE=1 npx vitest run tools/assistant-model/rules-readings.test.ts`).
- Pass `--checks` and/or `--rules-first` to `score.py` to run `readCommand` cache first (model only on `unclear`) and apply `guard()`/`tidy()`.
