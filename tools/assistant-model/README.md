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
- Round 5 training data (`train.jsonl` = 15,000 lines, `valid.jsonl` = 336 lines, 25% must-refuse) adds wider board/goto/get_panel/building/weak-spot variety, indirect engineering/edit/invalid-rename refusals, mixed-sentence refusals with exact reader messages, and legitimate look-alikes.
- `checks.py` now judges rename target validity directly on the sentence text (including `rname`/`renme`/`ren` typos) even if a model cleans up the name, and `guard()` refuses mixed sentences whenever any clause is forbidden.
- `checks_test.py` adds 72 Round 5 unit tests (30 refusal/tidy-refusal cases and 42 must-not-change cases) while keeping zero false refusals on non-refused `train.jsonl` lines.
- Round 6 training data (`train.jsonl` = 16,500 lines, `valid.jsonl` = 336 lines, 25% must-refuse) raises `setup.boards`, `goto`, and `setup.building` with ~1,500 new Round 6 template lines (multi-child feeding with reader-matched `under` nesting, `words` vs `panel` goto across all views, and mixed-order/abbreviated building specs) plus ~1,000 lines built from real board tags, room/zone words, and building names collected from the app's own bundled sample projects in `docs/samples/` (`start-levels/*.lvds`, `island-lv-network/*.lvds`, `short-circuit-study/*.lvds`, and `sample-ground-floor-plan.dxf`) combined with our own templates in `templates-train.ts`, while keeping all other classes and refusals at their existing share.
- `checks.py` widens building-name repair to handle `w/` connectors and strip trailing filler tokens (`w/`, `with`, `having`, `levels`, `floors`, etc.) from building names, covered by new Round 6 cases in `checks_test.py`.

## Create and change commands (plan step 4, data side)

The Assistant now reads nine more commands (add circuits or spare ways, copy board, add board, issue revision, delete board, delete circuit, move board, rename building, rename level). The 15 old classes and their datasets are unchanged; the new data sits beside them so they stay byte-identical.

- `validate.ts` — `NEW_CLASSES` (the nine), `ALL_CLASSES_V2` (24 classes), `classOf` maps the new setup kinds; `ALL_CLASSES` stays the frozen 15 that the old sets are built on.
- `reading.ts` — `readCommand` still reads with the change commands off (old datasets); `readCommandAll` is the app's reader as shipped and labels the new data.
- `change-types.ts` — the template format: a sentence with `{TOKENS}`, a pool of values per token, a seeded draw. The expected reading is built from the token values, never typed by hand.
- `templates-change-train.ts` (tag numbers 10–49), `templates-change-test.ts` (50–89) and `fresh5-sentences.ts` (90–99, the unseen set) — disjoint wording and value pools, enforced by `change-data.test.ts`.
- `generate-change.ts` writes `train-change.jsonl`, `valid-change.jsonl` (every tenth line), `testset-change.jsonl`, `fresh5.jsonl` and `relabel-legacy.jsonl` (old lines the reader now reads as a new command: 29, mostly "delete DB-x" style refusals in `train.jsonl` and `testset.jsonl`; a training run applies these labels over the old ones).
- Regenerate: `WRITE=1 npx vitest run tools/assistant-model/change-data.test.ts --reporter=dot`.
- Sentences that are not marked loose are checked against the app's reader, and every refusal label comes from the reader. Loose sentences take their label from the token values.
- Counts: train 3,121 lines (about 270 per new class, 22 % refusals), valid 346, test 479 (40 per class, 120 refusals), fresh5 171 (14 per class, 45 refusals).

**Where the data comes from.** The pools are our own made-up board tags, circuit ids and building names; no standards text, catalogue data or other people's documents. The sentence wording of `templates-change-train.ts`, `templates-change-test.ts` and `fresh5-sentences.ts` was drafted by Gemini (through the Antigravity CLI) from a written brief, then checked and kept or dropped by the tests. Those three files are the only AI-drafted parts and can be removed or rewritten without touching anything else. The provider's terms on training a model with its outputs have not been checked yet (plan decision 4): check them before any model trained on this data ships.

**What a training run needs (not done here).**
1. A base model and the Python environment: `tools/assistant-model/.venv` (with `.venv/model` and the MLX trainer) no longer exists on this Mac. `train.py` expects `.venv/model` (offline weights); the base model used for rounds 1–6 was Qwen2.5-0.5B-Instruct (Apache-2.0, per the offline command model plan note), LoRA-trained with MLX and scored at 6-bit; its weights are no longer on this Mac (the Hugging Face cache folder is an empty stub) and must be downloaded again.
2. `train.py` builds `.venv/ft-data` from `train.jsonl` and `valid.jsonl`. Extend it to read `train-change.jsonl` and `valid-change.jsonl` too and to apply `relabel-legacy.jsonl`. The prompt (`prompt.txt`) must also list the nine new command shapes.
3. Score on `testset-change.jsonl` and, once, on `fresh5.jsonl` (pass marks: 95 % overall, 90 % per class, every refusal refused). `score.py` and `checks.py` still know only the 15 classes.
4. `checks.py` `guard()` still refuses every delete, remove, move and duplicate sentence, so it would wrongly refuse about 22 % of the new lines (703 of 3,121 training lines are clear commands it blocks). Its replacement belongs to plan step 5 (model first, then the guard); until then score the new classes without it.

### Round 7 and 8 (create and change commands), model alone, no rules-first, no checks

Environment rebuilt 2026-12-20: Qwen2.5-0.5B-Instruct (Apache-2.0), mlx-lm 0.29, LoRA rank 8 on 12 layers. `train.py` now also reads `train-change.jsonl` / `valid-change.jsonl`, applies `relabel-legacy.jsonl`, and drops old single-board delete / move / copy refusals that would teach the opposite (112 lines). `prompt.txt` lists the nine new kinds (197 tokens, limit 200). `score.py` knows the 24 classes.

| Round | Training | New test set (479) | Old test set (950) |
|---|---|---|---|
| 7 | 5,000 iterations from the base model | 431 / 479 (90 %), refusals 114 / 120 | 896 / 950 (94 %) |
| 8 | 2,500 more iterations, conflicting old refusals dropped, 9 refusal templates added | 441 / 479 (92 %), refusals 114 / 120 | 890 / 950 (94 %) |

Pass mark (95 % overall, 90 % per class, every refusal refused) is not met by the model alone. Remaining misses are mostly genuine confusions: "hang X off Y" and "create X on Y" read as move board, "pull X out of the schedule" refused, building rename with the two names swapped, circuit ids read as boards, and several-board moves read as one. `fresh5.jsonl` has not been scored: it stays unseen until the test set passes. Reports: `r7-*.md`, `r8-*.md`.

Round 8 with the rules reader first (`--rules-first`, rules cache `.venv/rules-testset-change.jsonl` from `rules-readings.test.ts`): 416 / 479 (87 %), refusals 120 / 120. Worse than the model alone because the rules reader's guard still refuses loose single-target deletes and moves ("remove the DB-71 board") and its answer is kept. This is the guard redesign planned for step 5 (model first, or a guard that lets one-target change wording through).

### Round 9 (focus round, resumed from round 8)

1,800 more iterations from the round 8 adapter on a smaller mix: 6,000 old lines (a third refusals), the create / change data, and `train-change-r9.jsonl` (678 lines of extra wording for add board, move board, delete circuit, rename level, plus 72 refusals) repeated three times. `train.py` got `--extra`, `--extra-repeat` and `--old-sample` for this. The r9 wording was written after reading round 8's failures on `testset-change.jsonl`, so that set is now a validation set, not a clean exam; `fresh5.jsonl` is still unscored.

| Test | Mode | Round 8 | Round 9 |
|---|---|---|---|
| New (479) | model alone | 441 (92 %), refusals 114 / 120 | 452 (94 %), refusals 112 / 120 |
| New (479) | rules first | 416 (87 %), refusals 120 / 120 | 430 (90 %), refusals 120 / 120 |
| Old (950) | model alone | 890 (94 %), refusals 126 / 138 | 876 (92 %), refusals 121 / 138 |
| Old (950) | rules first | not run | 916 (96 %), refusals 138 / 138 |

Round 9 new test, model alone, per class: add circuits 95, copy board 92, add board 92, issue revision 92, delete board 88, delete circuit 100, move board 98, rename building 95, rename level 100, refusals 93 %. Pass mark is still missed: delete board is under 90 % and refusals are not 100 %.

### Round 10 ("design wording", resumed from round 9)

Data: `train-design.jsonl` (1,517 lines) and `testset-design.jsonl` (343 lines) from `templates-design-train.ts` / `templates-design-test.ts` (disjoint value pools, tags 10–49 and 50–89), which map engineers' loose wording and abbreviations (MCCB, ELCB, ATS, rising main, spare way, 3P+N, "feed from", "tap off") onto the existing commands and questions. Requests to choose, size or set a rating, cable, breaker or load stay refusals (plan D4). Also `train-change-r10.jsonl` (loose delete-board wording, multi-target move and delete refusals). `train.py` drops old single-board deletes "from the project" too (129 old lines in all). Mix: 12,000 old lines (a third refusals; round 9 used 6,000), the create / change data, and the extra files repeated twice; 3,000 iterations at 5e-5 from the round 9 adapter. Memory: free memory fell to 5–10 % and swap peaked near 3.5 GB of 4 GB during training; no crash.

Provenance: the sentence wording of `templates-design-train.ts`, `templates-design-test.ts` (and the three files named earlier) was drafted by Gemini from a written brief and kept or dropped by the tests; `train-change-r9/r10` templates were written by us.

| Set | Model alone | Rules first |
|---|---|---|
| New create / change test (479) | 459 (96 %), refusals 120 / 120 | 432 (90 %), refusals 120 / 120 |
| Design wording test (343) | 326 (95 %), refusals 105 / 105 | 302 (88 %), refusals 105 / 105 |
| Old test (950) | 880 (93 %), refusals 123 / 138 | 916 (96 %), refusals 138 / 138 |
| Unseen `fresh5` (171), scored once | 156 (91 %), refusals 44 / 45 | 137 (80 %), refusals 45 / 45 |

Per class on the new test, model alone: add circuits 98, copy 95, add board 92, issue revision 88, delete board 98, delete circuit 100, move board 98, rename building 90, rename level 92 %. The pass mark (95 % overall, 90 % per class, every refusal refused) is met on the new and design tests but not on `fresh5` (issue revision 64 %, rename building 79 %, one refusal missed) nor by the old-test refusals (89 %). Reports: `r10-*.md`. No data was written from `fresh5` failures.

## Round 11 (basic electrical skills, resumed from round 10)

Plan: `docs/notes/Future development/Project Assistant - basic electrical skills plan - 2026-12-21.md`. Ten skills (find a board by role name, results in own words, screen by trade word, LV loose wording, typos and abbreviations, revision wording, MV equipment words, rating / size / setting requests in MV and LV wording, off-topic) map onto the existing 24 classes; no new app command. Data: `train-skills.jsonl` (2,160), `valid-skills.jsonl` (239), `testset-skills.jsonl` (400, 120 refusals), `fresh6.jsonl` (150, unseen), from `templates-skills-train.ts`, `templates-skills-test.ts`, `fresh6-sentences.ts` through `generate-skills.ts` (`WRITE=1 npx vitest run tools/assistant-model/skills-data.test.ts`). Board tags are 3-digit: train 100–399, test 400–699, fresh6 700–999, so no tag is shared with any older set. MV equipment and screens outside the six views are labelled refused `not-supported`; sizing, ratings and settings are `engineering-value`.

Provenance: the wording of the three skills template files was drafted by Gemini from a written brief (one shared brief plus a few lines per task) and kept by the tests; the generator and test are ours. The provider-terms question (plan decision 4) is still open: do not ship a model trained on this data before it is checked.

Training: 3,000 iterations at 4e-5 from `adapters/round10`; mix of 12,000 old lines (a third refusals), the create / change data, and `train-skills`, `train-design`, `train-change-r9`, `train-change-r10` repeated twice. Memory: peak training 5.4 GB, free memory 6–30 %, swap used up to about 4.3 GB; no crash (`.venv/mem-r11.log`, every 2 minutes). Scoring chain ran detached; `fresh6` was scored once, last, and no data was written from its failures.

| Set | Model alone | Rules first |
|---|---|---|
| Basic skills test (400), round 10 before training | 258 (64 %), refusals refused 67 / 120 | not run |
| Basic skills test (400) | 334 (84 %), refusals refused 98 / 120 | 265 (66 %), 108 / 120 |
| New create / change test (479) | 461 (96 %), refusals 120 / 120 | 435 (91 %), 120 / 120 |
| Design wording test (343) | 328 (96 %), refusals 105 / 105 | 297 (87 %), 105 / 105 |
| Old test (950) | 880 (93 %), refusals 124 / 138 | 922 (97 %), 138 / 138 |
| Unseen `fresh6` (150), scored once | 122 (81 %), refusals 54 / 60 | 98 (65 %), 52 / 60 |

Per class, skills test, model alone (round 10 → 11 where known): goto 56 → 83 %, list panels 84 → 86, get panel 86 → 81, circuit results 76 → 100, run checks 50 → 100, list changes 40 → 60, refusals 49 → 77 % (exact reason), issue revision 75, add board 89, add circuits 94. Fresh6, model alone: goto 89, get panel 100, circuit results 56, run checks 25 (4 lines), issue revision 33 (6 lines), refusals 85 %.

The pass mark (95 % overall, 90 % per class, every refusal refused) is not met on the skills test or on `fresh6`; it is still met on the new and design tests, and the old tests did not get worse (model alone 93 %, same as round 10). Weak spots for a next round: refusals (22 of 120 skills-test refusals not refused, MV wording and not-supported screens), issue revision, and the rules reader overriding the model on skills wording (rules first is worse than the model alone on the new sets). Reports: `r10-skills-test.md`, `r11-*.md`.

## Round 12 (technical skills, stage 1: load demand, resumed from round 11)

Plan: `docs/notes/Future development/Project Assistant - technical skills plan, stage 1 load assessment - 2026-12-22.md`. New read-only question tool `load_demand` (app side: `src/assistant/reader.ts`, `answer.ts`, no UI change): the model only names the request (level, board type, demand factors); the app engine supplies every figure. Requests to set or change a load, diversity or rating stay refused `engineering-value`. Single-board and project-wide demand questions reuse `get_panel` and `project_summary`.

Data: `train-load.jsonl` (1,161), `valid-load.jsonl` (129), `testset-load.jsonl` (220, 70 refusals), `fresh7.jsonl` (88, unseen), from `templates-load-train.ts`, `templates-load-test.ts`, `fresh7-sentences.ts` through `generate-load.ts` (`load-data.test.ts`). Board tags are 4-digit and disjoint: train 1000–2999, test 3000–4999, fresh7 5000–6999. Provenance: the wording in the three load template files was drafted by Gemini from a written brief; the generator and tests are ours. The provider-terms check (plan decision 4) is still open and blocks shipping. `prompt.txt` was shortened (198 tokens), so the round 11 baseline below used the new prompt.

Training: 1,500 iterations at 4e-5 from `adapters/round11`; 8,000 old lines plus `train-load` (twice), `train-skills`, `train-design`, `train-change-r10`. Peak swap used about 2.0 GB, free memory at least 80 % in the log, watchdog never fired, no crash (`.venv/mem-r12.log`). `fresh6` was not scored again; `fresh7` was scored once, last, and no data was written from its failures.

| Set | Model alone | Rules first |
|---|---|---|
| Load test (220), round 11 before training | 111 (50 %), refusals 70 / 70 | not run |
| Load test (220) | 191 (87 %), refusals 70 / 70 | 130 (59 %), 64 / 70 |
| Basic skills test (400) | 337 (84 %), refusals 100 / 120 | not run |
| New create / change test (479) | 458 (96 %), refusals 120 / 120 | not run |
| Design wording test (343) | 326 (95 %), refusals 105 / 105 | not run |
| Old test (950) | 852 (90 %), refusals 124 / 138 | 918 (97 %), 138 / 138 |
| Unseen `fresh7` (88), scored once | 71 (81 %), refusals 34 / 36 | 61 (69 %), 35 / 36 |

Load test per class, model alone: `load_demand` 72 % (65 / 90), `get_panel` 90 %, `project_summary` 97 %, refusals 100 %. The pass mark is not met on any set; the model is not ready to ship. The old test fell from 93 % to 90 % (refusals 124 / 138), a regression to fix before the next topic. The rules reader has no `load_demand` rule, so it falls back to the model. Reports: `r11-load-test.md`, `r12-*.md`.

## Round 13 (repair of the old-test regression, resumed from round 12)

Goal: old test back to 95 % overall, every class 90 %, all 138 refusals refused, without losing the new sets. Round 12 failures on the old test: garbled names copied into project details (class 81 → 57 %), refusing "N MDB feeding SMDBs, and DBs under SMDB-…" as too many boards (boards 90 → 67 %), and not refusing delete, move and malformed-rename requests.

Training: 1,500 iterations at 3e-5 from `adapters/round12`; all old train lines (no sampling) plus `train-load`, `train-skills`, `train-design`, `train-change-r10` once each. No new data, no Gemini, no `fresh6`/`fresh7` failures used (not rescored). Peak training memory 6.2 GB, swap used up to about 2.2 GB, watchdog never fired. A first scoring pass used the wrong adapter and was discarded; every number below is from `adapters/round13`.

Provider terms for the Gemini-drafted wording: checked by the user on 2026-12-22 (Gemini's terms bar building models that compete with Gemini or copying its models; this small offline helper only drives LV Design Studio). No longer an open blocker.

| Set | Round 12, model alone | Round 13, model alone | Round 13, rules first |
|---|---|---|---|
| Old test (950) | 852 (90 %), refusals 124 / 138 | 884 (93 %), refusals 125 / 138 | 923 (97 %), 138 / 138 |
| Load test (220) | 191 (87 %), refusals 70 / 70 | 189 (86 %), 70 / 70 | 126 (57 %), 64 / 70 |
| Basic skills test (400) | 337 (84 %), refusals 100 / 120 | 305 (76 %), 104 / 120 | not run |
| New create / change test (479) | 458 (96 %), 120 / 120 | 460 (96 %), 120 / 120 | not run |
| Design wording test (343) | 326 (95 %), 105 / 105 | 322 (94 %), 105 / 105 | not run |

Result: the repair is only partial. The old test recovered from 90 % to 93 % (still short of 95 %, 125 of 138 refusals refused), but the basic skills test fell from 84 % to 76 % and the design test slipped 1 point, so the "do not lose the new sets" condition is not met. Rules first on the old test stays at 97 % with every refusal refused. The model is not ready to ship. Next idea (not run): oversample the old refusals and project-details lines instead of lowering the share of new data, or rebalance with a smaller learning rate over more iterations. Reports: `r13-*.md`.

## Combined reader (reading order plan, step 5a)

- `checks.guard(sentence, new_order=True)` is the Python copy of the app's reworked guard (`src/assistant/guard.ts`): read-only questions about a calculated figure, a revision name such as "IFC stage 2" and one loose single-target delete or move are let through; several targets, level moves, mixed requests and requests to choose or set a value stay refused. `guard(sentence)` without the flag is unchanged.
- `guard-parity.jsonl` holds the app guard's outcome for every line of the five test sets (`testset`, `-change`, `-design`, `-skills`, `-load`). `guard-parity.test.ts` regenerates it (`WRITE=1` rewrites) and `checks_test.py` compares the Python guard with it, so the two guards cannot drift apart.
- `score.py --combined` scores the app's reading order: reworked guard, then the rules reader's cached output, then the model for lines the rules call unclear, then `tidy()`. It implies `--checks --rules-first` and reads `.venv/rules-<set>-combined.jsonl`, made with `WRITE=1 COMBINED=1 npx vitest run tools/assistant-model/rules-readings.test.ts` (every set read with the app's real reader).
- Not scored yet: the combined reader with the round 12 adapter (plan step 5b, one job at a time).

### Step 5b result: combined reader, round 12 adapter (2026-12-22)

| Set | Combined reader | Model alone (round 12) | Must-refuse refused (combined) |
|---|---|---|---|
| Old (950) | 915 (96 %) | 852 (90 %) | 127 of 138 |
| Create / change (479) | 449 (94 %) | 458 (96 %) | 120 of 120 |
| Design wording (343) | 303 (88 %) | 326 (95 %) | 105 of 105 |
| Load (220) | 166 (75 %) | 191 (87 %) | 64 of 70 |
| Skills (400) | 251 (63 %) | 337 (84 %) | 110 of 120 |

Not ready: only the old test is above 95 % (7 of its 35 misses are the one-board delete sentences that are now valid changes). Where the lines went wrong, by who read them:

- Rules reader, by what it returned: fixed forms are right (boards, details, building, job folder, rename, get panel, run checks, all create commands 100 %), but `goto` is right 70 of 151 (46 %), `project_summary` 68 of 91 (75 %), delete board 26 of 33, rename level 19 of 26, rename building 6 of 12. Loose questions such as "check the max demand for level RF" or "show me the ESMDB boards on GF" are read as go-to or project summary instead of being left for the model.
- `checks.tidy()` still adds filler words to go-to readings (the app dropped them in v2.511): 28 skills lines and 2 design lines where the model was right.
- The guard does not give the "not supported" reason for MV equipment, CSV dump or hard-copy requests (they come back as edit or engineering-value).
- Model-handled lines: 694 of 823 right.

Reports: `r14-combined-<set>.md`.

### Step 5c-2 result: combined reader after the rules were narrowed (v2.558, round 12 adapter)

| Set | Combined, 5c-2 | Combined, before | Model alone | Must-refuse refused (5c-2) |
|---|---|---|---|---|
| Old (950) | 918 (97 %) | 915 (96 %) | 852 (90 %) | 127 of 138 |
| Create / change (479) | 463 (97 %) | 449 (94 %) | 458 (96 %) | 120 of 120 |
| Design wording (343) | 324 (94 %) | 303 (88 %) | 326 (95 %) | 105 of 105 |
| Load (220) | 190 (86 %) | 166 (75 %) | 191 (87 %) | 70 of 70 |
| Skills (400) | 306 (76 %) | 251 (63 %) | 337 (84 %) | 113 of 120 |

Still not ready: design is 1 point under the mark, load and skills are well under, and 11 old and 7 skills must-refuse lines are not refused. Reports: `r15-combined-<set>.md`. What is left is mostly the model, not the rules:

- Of the 94 skills misses, 61 are lines the model read (go-to words, issue revision wording, add board read as move board) and 33 came from the rules or guard (22 refusal-reason mismatches such as MV metering panel inserts, and 9 go-to view or word differences).
- Load: 29 of 30 misses are the model, mostly `load_demand` read as `get_panel`, `project_summary` or `list_panels`.
- Design: all 19 are the model.
- Old: 7 of the 32 misses are one-board deletes that are valid changes now (frozen labels still say refused).
- Rules and guard readings on the five sets, before the model: 1,487 right of 1,517 non-unclear lines (98 %); 875 lines go to the model.

## Round 14 (load terms TCL, MDL, DF, PF; resumed from round 12)

App: `load_demand` takes `measure: connected | powerFactor` (read-only, figures from the board summary). Data (ours, no outside tool): `train-loadterms.jsonl` (693), `valid-loadterms.jsonl` (77), `testset-loadterms.jsonl` (305, 65 refusals), `fresh8.jsonl` (159, unseen, not scored), tags 7000–7499 / 7500–7999 / 9000–9499. Training: 8,000 old lines plus loadterms ×3, load ×2, skills, design, change-r10; 3e-5 from round 12. The swap watchdog stopped the run at about iteration 1,250 of 1,500 (swap 3.64 GB, while checks ran alongside); the 1,000-iteration checkpoint was scored.

| Set (combined reader) | Round 12 | Round 14 (1,000 iterations) |
|---|---|---|
| Load terms test (305) | 144 (47 %) | 252 (83 %), refusals 65 / 65 |
| Load test (220) | 166 (75 %) | 203 (92 %), 70 / 70 |
| Skills (400) | 251 (63 %)* | 298 (74 %), 113 / 120 |
| Create / change (479) | 449 (94 %)* | 458 (96 %), 120 / 120 |
| Design (343) | 303 (88 %)* | 325 (95 %), 105 / 105 |
| Old (950) | 915 (96 %)* | 919 (97 %), 127 / 138 |

*Step 5b figures, before the reader narrowing; step 5c-2 gave 306 / 463 / 324 / 190 / 918. Not ready: load terms and skills are under the mark, and 11 old and 7 skills refusals are not refused. `fresh7` and `fresh8` not scored. Reports: `r16-combined-<set>.md`. Training is paused until January.

## Transformer guard and old-test labels (v2.564, no training)

- The guard (`src/assistant/guard.ts`, `checks.py` with `new_order=True`) refuses a request to add or create a transformer as `not-supported`. A stated rating ("add a 500 kVA transformer") keeps the `engineering-value` reason; a room, area or project named after a transformer is not refused. Five lines changed in `guard-parity.jsonl`, all in the skills test.
- `relabel-testset.jsonl` lists 11 old-test sentences (one-board delete or move) that are valid two-confirmation changes since plan decision D3. `score.py --combined` applies them; `testset.jsonl` itself stays frozen, and other scoring modes keep the old labels.

| Set (combined reader, round 14 adapter) | Before (r16) | After (r17) |
|---|---|---|
| Old (950) | 919 (97 %), refusals 127 / 138 | 930 (98 %), refusals 127 / 127, every class 93 % or more: meets the pass mark |
| Skills (400) | 298 (74 %), refusals 113 / 120 | 303 (76 %), refusals 118 / 120 |

The old-test gain comes from the corrected labels, not from a better model; the skills gain comes from the guard. The rule was written after reading skills-test failures, so the skills test is no longer blind for transformer requests. Two skills refusals are still missed (a method statement and the time of day). Weakest skills classes: move board 4 / 12, go-to 35 / 71. Unseen sets not scored. Reports: `r17-combined-<set>.md`.

## Screen names in the rules reader (v2.566, no training)

`tryParseScreenName` in `src/assistant/reader.ts` reads a sentence that asks for a screen by its trade name and nothing else ("switch to the one-line drawing", "go to the BOQ takeoff"). The whole name must match, so a sentence that also names a place or a board is left as before. Before this, leftover words were searched as a page name: "circuit schedule" opened the Short circuit diagram, "LV single line" opened ELV systems and "BOQ takeoff" found nothing. "The 2D ..." is no longer read as a board THE-02D.

Left out on purpose, although the test labels want a general view: riser diagram, drawing register, revisions, submissions, transmittals and supply parameters. The app has its own page for most of these, and the general view would open a worse one.

| Set (combined reader, round 14 adapter) | Before | After (r18) |
|---|---|---|
| Skills (400) | 303 (76 %), go-to 35 / 71, refusals 118 / 120 | 331 (83 %), go-to 63 / 71, refusals 118 / 120 |
| Design (343) | 325 (95 %), refusals 105 / 105 | 326 (95 %), refusals 105 / 105 |

No line of the other test sets reads differently, so they were not rescored. Four `train.jsonl` lines ("go to circuit schedule") now read without the leftover word "circuit"; their old labels are not changed. The word list was written after reading the skills-test failures, so that test is not a blind check of it. Unseen sets not scored. Reports: `r18-combined-<set>.md`.

## Board moves in the rules reader (v2.567, no training)

`parseChangeSentence` (`src/assistant/changeSentences.ts`) reads more fixed ways to move one board under another: shift, relocate, transfer, re-route, reconnect, reassign, switch and re-feed, with "to", "onto", "under", "to tap off" or "so it is fed from". Exactly two board tags are needed and the whole sentence must match; the app still asks twice. Not read on purpose: "move DB-1 from SMDB-2" (names the old parent) and "supply DB-1 downstream of SMDB-2" (could be a new board).

Why the model refused these: 49 `train.jsonl` lines such as "reassign MDB-42 under EMDB-41" still carried the old "refused: edit" label. `relabel-legacy.jsonl` (regenerated, 29 to 78 lines) now corrects them for the next training run.

| Set (combined reader, round 14 adapter) | Before (r18; change: r16) | After (r19) |
|---|---|---|
| Skills (400) | 331 (83 %), move 4 / 12 | 339 (85 %), move 12 / 12, refusals 118 / 120 |
| Design (343) | 326 (95 %), move 8 / 15 | 328 (96 %), move 10 / 15, refusals 105 / 105 |
| Create / change (479) | 458 (96 %) | 459 (96 %), refusals 120 / 120 |

The five design misses are all "supply X downstream of Y". The patterns were written after reading the failures, so these tests are not blind checks of them. Unseen sets not scored. Reports: `r19-combined-<set>.md`.

## Refusal reasons (v2.570, no training)

The guard (`guard.ts`, `checks.py` with `new_order=True`) gives the right reason for more refusals. Main cause: "MV" was read as the short verb "mv" (move), so "add a generator to the MV bus" got the message about renaming panels. Now:

- "MV" is the verb only before a board tag or "all / every / each"; otherwise it is equipment and `not-supported`. A size, rating or setting on MV equipment is `engineering-value`.
- "Change ... to <number>" on an incomer, cable, breaker, load, demand or factor is `engineering-value`, not `edit`.
- Unit conversion, "draft / write a ..." and the time of day are `not-supported`.

Over the train, valid and test files (not the unseen sets) 277 lines changed outcome; all now match their label and none got worse.

| Set (combined reader, round 14 adapter) | Before (skills: r19; load: r16) | After (r20) |
|---|---|---|
| Skills (400) | 339 (85 %), refusals 118 / 120, right reason 95 / 120 | 362 (90 %), refusals 120 / 120, right reason 118 / 120 |
| Load (220) | 203 (92 %), refusals 70 / 70 | 204 (93 %), refusals 70 / 70 |

The other test sets have no changed guard outcome and were not rescored. The skills failures were read before writing the rules, so that test is not a blind check of them. Left in skills: revision descriptions (10), go-to (8), "cascade X under Y" as add board (5), board list by type and feed (7). Unseen sets not scored. Reports: `r20-combined-<set>.md`.

## Revision names (v2.571, no training)

`src/assistant/revisionSentences.ts` reads the usual ways to ask for a revision ("bump the rev for X", "cut a tender revision called X", "log an IFC release noted as X", "issue Rev 02 for construction") and copies the description as typed; the model mistyped or padded it. A revision cloud, history or table, "a new rev of DB-12" and a request with no description are not read. Over the train, valid and test files 215 lines changed outcome; all now match their label. Scores are in the next section.

## Boards fed from a board (v2.572, no training)

`feeds` was used for both directions. "Which boards are fed from MDB-1" matched its label, but the app answered with the supply chain **above** MDB-1. The rules reader now returns `fedFrom` for these sentences, with the board type when one is named, and the app lists the boards below, direct or through other boards. "What feeds DB-3" keeps `feeds`. "Which DB panels exist" now keeps its board type.

- `relabel-testset.jsonl` corrects 23 skills-test labels from `feeds` to `fedFrom` (34 lines in all). `score.py --combined` now applies each line to its own test file; the frozen test files are unchanged.
- The model does not know `fedFrom`: a downstream wording that the rules miss can still get the upstream answer. Before the next training, change the downstream rows of `train-skills`, `train-design` and `valid-skills` and add `fedFrom` to the prompt.

| Set (combined reader, round 14 adapter) | Before | After (r21) |
|---|---|---|
| Skills (400) | 362 (90 %) | 379 (94.8 %, one line short of the mark), refusals 120 / 120, revisions 40 / 40, board lists 44 / 44 |
| Create / change (479) | 459 (96 %) | 460 (96 %), refusals 120 / 120 |
| Design (343) | 328 (96 %) | 328 (96 %), refusals 105 / 105 |

The report rounds skills to 95 %, but the mark needs 380. Of the 17 gained, 6 are sentences whose label was also corrected. The rules were written after reading the failures, so this is not a blind check. Left in skills: go-to (8), "cascade X under Y" as add board (5), changes since a day (2) and six single ones. Unseen sets not scored. Reports: `r21-combined-<set>.md`.
