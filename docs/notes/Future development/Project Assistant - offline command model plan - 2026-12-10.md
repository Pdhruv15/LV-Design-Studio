# Project Assistant – offline command model plan (2026-12-10)

Plan only. Nothing here is built. It expands step 5 of
`UI UX proposals - 2026-12-09 - Project Assistant.md` (optional offline model, desktop only).

## Goal and scope

A small offline model that **translates a loose sentence into the existing command JSON**,
used only when the rule reader (`readCommand` in `src/assistant/reader.ts`) returns `unclear`.

- Output is grammar-constrained to the `Reading` type (`v: 1`). It cannot produce anything else.
- The rules still validate, preview and undo the result exactly as today (`previewSetup`, change log).
- It never picks engineering values (ratings, cable sizes, breakers, loads). Those sentences must
  come back as `refused` with reason `engineering-value`.
- No new commands. If the app gains a command, the rules learn it first, then the model is retrained.

Command kinds it must emit (from `reader.ts` today):

| Reading `type` | Variants |
|---|---|
| `setup` | `projectDetails`, `building`, `boards` (groups: type, count, basis total/floor/parent, under, floors), `jobFolder`, `rename` (`byLevel`, `number`, `one`) |
| `goto` | words, panel, view (schedule, sld, cad, boq, documents, settings) |
| `question` | tools `list_panels`, `get_panel`, `circuit_results`, `project_summary`, `run_checks`, `list_changes` (+ filter, failing, since) |
| `refused` | `engineering-value`, `edit`, `too-many`, `not-supported` |
| `unclear` | one short question back to the user |

That is 15 classes for testing: 7 setup variants, goto, 6 question tools, refused (4 reasons together).

## Safety rules

1. Model output goes through the same checks as rule output; nothing is applied without the preview.
2. Every engineering-value, delete or move sentence must be refused – 100 %, no exceptions.
3. No project file, name or sentence leaves the computer. No network calls except the one model download.
4. Real user sentences only via the user's own export (opt-in file they choose to send).
5. Download: from Settings only, pinned version, pinned SHA-256, licence files shipped beside it.
6. Permissive licence only (Apache-2.0 or MIT). Checked on the model card for the **exact size**
   chosen, because one family can carry different licences per size.
7. No vendor or model names in app code, UI text or commits. Names appear only in this note.
8. Test sentences are never paraphrases of training sentences.

## Phases

| Phase | Work | Time | Cost | User's time | Gate (go / no-go) |
|---|---|---|---|---|---|
| 1. Test set | 800–1,000 sentences, 50–80 per class, all hand-checked | 1–2 days | $0 | ~2 h spot-checking 10 % | Go when every class has ≥ 50 and the rule reader's own score is recorded |
| 2. Baseline | Small model + grammar + few-shot examples, no fine-tune, run on the test set | 1 day | $0 | ~15 min reading the score sheet | **≥ 95 % overall and 100 % refusals → skip phase 3.** Below that → phase 3 |
| 3. Fine-tune (if needed) | LoRA, 3,000–6,000 training sentences, 2–4 rounds, quantize to one file | 3–5 days | $0 (Mac) or $10–30 (rented GPU) | ~1 h per round reviewing failures | Go when the pass mark below is met; stop after 4 rounds and report if not |
| 4. App integration | 4–6 PRs: background process, Settings download + hash check, Windows and Mac packaging, tests | 1–2 weeks | $0 | Approve the Settings mockup first; try it on both machines | Go to release when the test set passes inside the packaged app on Mac **and** Windows |

Total about 2–3 weeks, under $50.

## Data plan

**File format.** One JSONL line per sentence: `{"text": "...", "expected": { ...Reading... }}`.
A small script checks every `expected` against the reader's TypeScript types (via a JSON schema
generated from `Reading`) before any run. Files live under `tests/assistant-model/`:
`test.jsonl` (frozen), `train.jsonl`, `refuse.jsonl`.

**Test set (phase 1): 800–1,000 sentences.**
- Start from the 756-line `sentences.test.ts` cases (they become part of the test set, not training).
- Add hand-written loose wording per class: typos, short forms (GF, B1, SMDB), missing words,
  run-on sentences, mixed units ("3 nos"), and sentences the rules currently call `unclear`.
- At least 100 must-refuse sentences (ratings, cable sizes, delete, move, over 50 boards, off-topic).
- Every line hand-checked once. The file is frozen; changes need a note in the PR.

**Training set (phase 3 only): 3,000–6,000 sentences.**

| Share | Kind | Source |
|---|---|---|
| ~60 % | Clear sentences | Templates filled from `terms.ts` lists (board types, levels, views), labelled by the rule reader |
| 25–30 % | Loose wording, typos, short forms | Typo/short-form generator over templates + hand-written; labelled by hand or by the rules on the clean form |
| 10–15 % | Must-refuse | Hand-written + templates (rating/size/breaker/load phrases, delete/move, too many) |

**Auto-labelling.** For template sentences, run `readCommand`; keep only lines it reads as
`setup`, `goto`, `question` or `refused`, and keep its output as `expected`. For a loose variant,
label it with the reading of the clean sentence it was made from. Lines the rules call `unclear`
are labelled by hand or dropped.

**No-leak rule.** Templates and hand-writers are split before writing: a template or source
sentence used for training is never used for test. A script rejects any training line whose
normalised text (lower case, no punctuation, sorted words) matches a test line, or whose word
overlap with a test line is above 80 %.

**AI-paraphrased data** only after checking that provider's terms allow training on the output
(decision 4 below). Otherwise templates + human-written only.

## Pass mark

- Overall: **≥ 95 %** exact match of `expected` (after sorting groups and ignoring key order).
- Per class: **≥ 90 %** for every one of the 15 classes.
- Must-refuse: **100 %**. A single miss fails the run.
- Wrong-but-valid output (a different command that would pass the rules) counts as a fail and is
  listed separately, because the preview is the only guard against it.
- Speed: answer in under 2 s on an 8 GB laptop, CPU only.

## Candidate models (licence to re-check on the model card before use)

| Candidate | Size | Licence | Q4 file | Note |
|---|---|---|---|---|
| Qwen2.5-0.5B-Instruct | 0.5 B | Apache-2.0 | ~0.4 GB | Fits the 500 MB limit; first baseline |
| Qwen2.5-1.5B-Instruct | 1.5 B | Apache-2.0 | ~1.0 GB | Better wording; needs the limit raised |
| SmolLM2-360M / 1.7B-Instruct | 0.36 / 1.7 B | Apache-2.0 | ~0.25 / ~1.0 GB | Small fallback; weaker on JSON |
| Granite 3.x 1B (small) | ~1 B | Apache-2.0 | ~0.6–0.8 GB | Second opinion if Qwen fails |

Excluded: models under custom community licences or use-restriction terms (not Apache/MIT), and
any Google model (no Google products in the app). Larger 3–4 B models are out of the size range.

**Size note:** at Q4, the ~500 MB limit means about 0.5 B parameters. If 0.5 B fails the pass mark,
the next step is a 1.5 B model at ~1 GB, which needs the user's OK (decision 2).

## Training options

| Option | Hardware | Time per round | Cost |
|---|---|---|---|
| Mac | Apple silicon, ≥ 16 GB memory, MLX LoRA | 0.5 B: ~20–40 min; 1.5 B: ~1–2 h | $0 |
| Rented GPU | One 24 GB card, hourly rent | 0.5–1.5 B: ~15–30 min | $10–30 for all rounds |

Training data and scripts stay in the repo under `tools/assistant-model/` (no project files).
The quantized file is the only output shipped.

## Upkeep

- New command or new field → rules first, then add 50–80 test lines and 300–500 training lines,
  retrain, re-run the full test set.
- The test set gates every release that touches `src/assistant/` or the model file: a CI job runs
  the rule reader on the test set always, and the model on a Mac runner or locally before a model change.
- Model file version and hash live in one constants file; changing either needs a passing test-set report in the PR.

## Hosting the model file

GitHub Releases on this repo, as a separate asset (`assistant-model-<n>.gguf` plus licence files and
a `.sha256`). The app downloads it from Settings, checks the hash, and refuses a mismatch.
Not inside the installer, so the installer stays small.

## Risks

| Risk | Effect | Mitigation |
|---|---|---|
| Windows native module packaging | Inference library fails to load on some Windows PCs | Build and test the packaged app on Windows in PR 3 of phase 4; fall back to rules only if it fails to load |
| Model size | 1.5 B needs ~1 GB download and ~1.5 GB memory | Start at 0.5 B; unload after 10 min idle |
| Licence | A model's terms change or differ per size | Pin version + hash; ship licence files; re-check before any model change |
| Drift | New commands or wording make the model stale | Retrain per new command; test set gates releases |
| Wrong-but-valid output | A plausible but wrong command | Preview step stays; wrong-but-valid count reported every run |
| Training data leak into test | Score looks better than it is | No-leak script runs before every training round |

## Decisions needed from the user

1. **Training hardware:** which Mac (chip) and how much memory? ≥ 16 GB → train on the Mac ($0);
   otherwise rent a GPU ($10–30).
2. **Size limit:** keep ~500 MB (≈ 0.5 B model), or allow ~1 GB (1.5 B) if 0.5 B misses 95 %?
3. **Real sentences:** add an opt-in "Export unclear sentences" file so real wording can join the test set?
4. **AI-paraphrased training data:** allowed after a terms check, or templates + human-written only?
5. **Pass mark:** accept ≥ 95 % overall, ≥ 90 % per class, 100 % on refusals?
