# Project Assistant: reading order and guard rework (plan step 5)

Plan note only. No app code, no UI change, no training or scoring in this PR. This is step 5 of `Project Assistant - model as the one reader, confirmations and undo - 2026-12-16.md`, rewritten with what the measured rounds 11 to 13 showed. Figures are rounded to whole percent or counts.

## 1. What the user decided

- Keep the round 12 adapter as the candidate model (no round 14 for now).
- The built-in (rules) reader reads fixed-form commands first. Only what rules cannot read goes to the model.
- The guard is reworked: it must refuse only what is unsafe.

## 2. Today's order, and where each failure comes from

Today (`readCommand` in `src/assistant/reader.ts`; the same order is mirrored in `tools/assistant-model/score.py --rules-first`):

| # | Stage | What it does |
|---|---|---|
| 1 | Guard (`guardRequest`, `guard.ts`) | Splits the sentence into clauses and refuses: engineering values, edit verbs (delete, move, swap, resize), unsupported actions, more than 50 boards. A fixed change sentence passes. |
| 2 | Fixed change sentences | Delete, move, rename building or level. |
| 3 | Rename, edit refusal, questions, engineering-value refusal | Second set of refusal checks inside the reader. |
| 4 | Setup readers | Job folder, project details, create, building, boards, go-to. |
| 5 | Fallback | `unclear`. In the scoring tool, `unclear` goes on to the model. |

Where the measured failures come from (round 12 adapter; "refused wrongly" = the sentence was a valid request but got a refusal):

| Set (lines) | Model alone: wrong | of which refused wrongly / not refused | Rules first: wrong | of which refused wrongly by guard or rules |
|---|---|---|---|---|
| Old (950) | 98 | 13 / 14 | 32 | 3 |
| Load (220) | 29 | 1 / 0 | 90 | 42 (all "engineering-value") |
| Skills (400, round 11 files) | 63 | 3 / 20 | 135 | 28 |
| Unseen fresh7 (88) | 17 | 0 / 2 | 27 | 5 |

Reading the table:

- On the old test the rules-first order is the best one: 32 wrong of 950, every one of 138 refusals refused. Rules read fixed sentences exactly and do not garble names; the model alone garbles names (project details, boards) and misses 14 refusals.
- On the new sets rules-first is worse than the model alone. In the load test 42 of the 90 failures are the guard refusing a plain question such as "do you have the kVA dmd on DB-3844" as an engineering value: the guard sees "kVA" or "demand" and cannot tell a question about a calculated figure from a request to choose one. The same pattern explains most skills-test over-refusals (loose one-target wording).
- The other rules-first failures are rules returning a wrong reading, or an `unclear` that the model then reads wrongly. Those are not guard failures; a model only fixes some of them.

## 3. Proposed order

Four stages, same checks after the reader:

| # | Stage | Decides |
|---|---|---|
| 1 | Hard guard | Refuses only what is unsafe (section 4). Everything else passes untouched. |
| 2 | Rules reader | Reads fixed-form sentences (exact patterns: create, rename, building, details, job folder, boards, go-to, standard questions, fixed change sentences). |
| 3 | Model (if installed) | Reads only what the rules reader returned as `unclear`. |
| 4 | Same checks on any reading | Tidy (names, levels), policy (`checkCommand`: limits, panel exists), preview, then the two confirmations for changes and the one for creation. |

How "rules cannot read" is decided: the rules reader returns `unclear` (its existing fallback). That is the only trigger. A rules reading that is a refusal from stage 1 never reaches the model. A rules reading that parses but is wrong cannot be detected; that is why the checks in stage 4 and the preview stay.

With no model installed: stages 1, 2, 4 only. An `unclear` shows the existing fallback message ("Try: 1 MDB feeding 3 SMDBs"), unchanged wording.

## 4. Guard rework

What stays in the hard guard (stage 1, always refused, whoever would have read it):

| Refusal | Why it stays |
|---|---|
| Engineering values: choose, size, set or change a rating, cable, breaker, load, diversity | The model never decides values (D4 of the 2026-12-16 note). |
| Several-target change: delete, move or rename of more than one board in one sentence; "all", "every" | Needs the count-back confirmation, not a guess. |
| Unsupported screens or actions (export, upload, simulate, 3D, MV equipment words) | App cannot do them. |
| More than 50 boards | Limit. |
| Invalid names (length, characters) | Cheap, exact. |

What moves out of the guard to the model and policy layers:

| Today's guard refusal | Moves to | Reason |
|---|---|---|
| Quantity words (kVA, kW, demand, MD, load) in a question about a board or the project | Rules reader plus `load_demand`/`get_panel` question tools; guard refuses only a request to choose or set (verb: choose, size, set, change, increase, make it) | 42 of 90 load failures. A read-only question about a calculated figure is safe. |
| Edit verb with one target in loose wording ("shift EDB-11 under EMDB-11", "drop DB-11") | Rules fixed change sentences, else the model reads it as a one-target change, then policy and the two confirmations | Delete and move are already behind two confirmations; the guard refusing them is why the old test needed it, but only several-target change is unsafe. |
| Soft edit-target pattern on single boards | Same | Same. |

100 % of must-refuse sentences stay refused (proof, in this order):

1. The rewritten guard is first built as a pure function with a test that runs every must-refuse line of the five test sets through it plus the rules reader (old 138, create/change 120, design 105, load 70, skills 120: 553 lines). Pass mark: all 553 end as `refused` with the right reason. The old test result today with rules first (138 of 138) is the floor.
2. Any refusal that the guard no longer makes must be made by the rules reader, the policy check or an explicit model-output check; the test names which layer. A refusal made by no layer fails the test.
3. The fresh sets (fresh6, fresh7) stay unseen: they are scored once, at the end (section 5), never used to tune the guard.

The test uses `readCommand` as the combined function, with a stub that stands for "model returns the expected reading" only for lines the rules reader calls `unclear`; the model-dependent figures come from the scoring tool, not Vitest.

## 5. Acceptance numbers and test plan

Pass mark, measured on the combined reader (guard, rules, model with the round 12 adapter, then checks):

| Test set | Lines | Mark |
|---|---|---|
| Old | 950 | 95 % overall, every class 90 %, 138 of 138 refusals refused |
| Create / change | 479 | same, 120 of 120 |
| Design wording | 343 | same, 105 of 105 |
| Load | 220 | same, 70 of 70 |
| Skills | 400 | same, 120 of 120 |
| Unseen fresh6 + fresh7 | 238 | scored once, at the end only; reported, no data written from failures |

Test plan:

- Vitest: `guard.test.ts` and `reader` tests change only where a loose one-target or read-only question line moves from refused to read; `rules-readings.test.ts` rewrites its cached rules outputs (`WRITE=1`). No label flips without `WRITE=1` review: every changed expected label is listed in the PR.
- The five generator tests (`load-data`, `skills-data`, change, design, old) must still pass unchanged; the sets themselves do not change.
- `tools/assistant-model/checks.py` and `checks_test.py` are the Python mirror of the guard; the same rework is made there and `checks_test.py` extended with the 553 must-refuse lines.
- Scoring: one job at a time on the Mac, memory watchdog on, the new combined mode of `score.py` replaces `--rules-first`.
- Before scoring the unseen sets, all five sets must meet the mark. If one misses, no unseen scoring.

## 6. Steps (small PRs, version bump only when an app file changes)

| Step | Change | App file? |
|---|---|---|
| 5a | Tools: Python guard rework in `checks.py`, `checks_test.py` with the 553 must-refuse lines, combined mode in `score.py` | No (tools) |
| 5b | Score the five test sets with the combined reader, round 12 adapter; report only | No |
| 5c | App: new guard in `guard.ts`, rules reader gets read-only quantity questions; Vitest updated; version bump | Yes |
| 5d | App: reading order with the model (stage 3) and the fallback message when no model is installed; version bump | Yes |
| 5e | Unseen sets scored once; README result | No |

Packaging and installing the model file (download, size, storage, Settings entry) is not part of this step. It is a later step and needs its own mockup (it changes Settings), which waits for approval.

## 7. Risks

- The rules reader can parse a loose sentence into a wrong but valid command; the preview and the confirmations catch it, the test sets do not measure it directly.
- Loosening the guard might let a refusal slip through; the 553-line test is the guard against that, plus the policy and confirmation layers.
- The model alone misses 14 old refusals (round 12) and 20 skills refusals; the combined reader depends on the guard and policy to refuse them before or after the model. Section 4's test must prove it per line.
- Rules cover fixed forms only; sets with loose wording depend on the model quality (86 to 96 % alone). Pass mark may still miss on the skills set (84 %).

## 8. Decisions for the user

| # | Decision | Recommendation |
|---|---|---|
| D1 | Order guard, rules, model, checks as in section 3 | Yes |
| D2 | A read-only question about a calculated figure (kVA, kW, demand) is always allowed; only choose/set/change verbs are engineering-value refusals | Yes |
| D3 | One-target delete or move in loose wording is read (rules or model) and goes through the two confirmations, instead of a plain refusal | Yes; several-target stays a refusal |
| D4 | Model install and download belong to a later step with its own mockup | Yes, keep out of step 5 |
| D5 | Unseen sets scored once at the end, only if all five sets meet the mark | Yes |
