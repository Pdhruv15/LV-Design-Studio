# fresh4: weak-group check (boards, go to, buildings) - 2026-12-17

**Set:** `fresh4.jsonl`, 119 sentences (boards 39, go to 40, buildings 40). Sentences and expected readings were written by Gemini (Antigravity CLI) from a brief and the reading format only. The app's reader was not used to label them. Made-up names. Used for **evaluation only, never for training**. The terms check for AI-written data (plan decision 4) still applies before any use as training data. No sentence appears in the other sets or in train/valid (`fresh4.test.ts`).

**System scored:** round 4 model (6-bit) + rules first + guard + code checks (`sys-r4-fresh4.md`). No training.

| Group | Rules answered | Model answered | Total |
|---|---|---|---|
| Boards | 12 / 12 | 13 / 27 | 25 / 39 (64%) |
| Go to | 10 / 22 | 5 / 18 | 15 / 40 (38%) |
| Buildings | 3 / 3 | 22 / 37 | 25 / 40 (62%) |
| All | 25 / 37 | 40 / 82 | 65 / 119 (55%) |

Comparison: fresh3 gave boards 80%, buildings and go to 100% on the same system. These sentences were written to be harder (typos, filler, odd wording), so lower is expected, but the failures are consistent, not random.

## Correction: model alone, no rules, no checks (`sys-r4-fresh4-model-only.md`)

| Group | Model alone | Rules + checks + model |
|---|---|---|
| Buildings | 33 / 40 (82%) | 25 / 40 (62%) |
| Boards | 23 / 39 (59%) | 25 / 39 (64%) |
| Go to | 19 / 40 (48%) | 15 / 40 (38%) |
| All | 75 / 119 (63%) | 65 / 119 (55%) |

The model alone beats the rules-first system on this set. The first reading below (that the model is at fault for filler words, building names and dropped B4) was wrong. On those sentences the model was right and the surrounding code spoiled its answer:
- **Rules reader (go to):** keeps filler words as place words; 10 sentences the model alone gets right.
- **`checks.py` on buildings:** 9 sentences the model alone gets right come out wrong: the name keeps filler ("set up", "runs", "spanning", "- it") and B4 is cut to B3.
- **`checks.py` on go to:** 3 more sentences where the model's empty `words` is replaced by filler words.
- The system still wins on 12 sentences (9 go to, 2 boards, 1 building), so the fix is to repair those code paths, not to remove them.

Fix order, corrected: (1) rules reader filler words, (2) `checks.py` building name and level range, (3) `checks.py` go-to words. The checks were tuned on the older sets, which have no such wording. The model's own real misses are boards parent/total, podium levels and go-to refusals (see below).

## What to fix first (first reading, see the correction above) (no training needed for 1-3)

1. **Go to: filler words kept as place words (about 22 of 25 misses).** "pull up", "switch", "bring up", "let's", "pls", "can u" and "layout" end up in `words`. When a panel is also given, the app needs every word in the item label, so these can stop the match. The rules reader does it on 12 sentences, the model on about 10. Fix: a filler-word list in the rules reader (`reader.ts`) and in `checks.py`; drop all words when a panel is given. If the app ignored words next to a panel, the go-to score would be 30 / 40 (75%); I did not run the app flow to confirm which holds.
2. **Buildings: name picks up filler (8 of 15 misses).** "Tower Pelican set up", "Wing Sorrel runs", "Block Ochre spanning", "building called Sunburst Atrium", "Villa Thyme - it". Fix in `checks.py`: cut the name at the first verb or filler word after the prefix word and the name words. Code only.
3. **Boards: "each feeding" read as a total, not per parent (about 8 misses on parent vs total, mostly this way round).** Under a parent with "each", "per" or "under each", the count basis must be `parent`. Also: invented `storey` and `level` bases, a made-up floor range for "per floor across the building", a wrong parent in flat lists ("3 ESMDBs and 1 EMDB"), and "two MDBs and eight SMDBs" refused as too many. Fix as code checks on the model output, like the existing nesting check.
4. **Buildings: levels dropped (about 8 misses).** B4 is lost (B3 is the deepest the model writes) and podium levels (P, P1, P2) are dropped. The podium labels are not consistent in this set (`P` vs `P1`), so decide the app's podium code first. B4 is clear. This one needs training data or a range-expansion check.
5. **Go to: plain requests refused (3 misses).** The model answers "Switch to Wing Falcon load schedule" with "not supported". A go-to verb list in the guard or checks would catch it.

## Caveats
- Labels are one model's reading of each sentence. A few are debatable (for example "1st to 9th floor above ground" adds GF; the podium codes). Check those before using the set as a target.
- Only 119 sentences: a group score moves by 2.5 points per sentence.
- Next step if wanted: fixes 1-3 as code, re-score fresh4 and fresh3 together. No training run.

## Update: code checks fixed (checks.py only, round 4 model unchanged)

Scope trim first: the app creates levels B1-B3, LG, GF, M, RF, URF and 1F-nF only (`setup.ts`). Nine fresh4 sentences asked for B4 or podium levels (P, P1, P2); the app cannot make those, so they were removed. fresh4 is now 110 sentences. Podium or a fourth basement would be a feature decision, not a reader fix.

`checks.py` changes: building name cut at filler verbs and dashes ("set up", "runs", "spanning", "called", "- it"); "a building called X" drops the keyword; boards basis `parent` or `total` set from "each" / "under each" / "under <tag>" wording; basis aliases (`storey`, `level`) mapped to `floor`; go-to filler words and more view spellings; split place names.

| Set | Before | After |
|---|---|---|
| fresh4 (110) | 55% (system, on 119) | 74% (81 / 110); model alone 65% |
| main test (950) | 922 | 924 |
| fresh (225) | 220 | 220 |
| fresh2 (225) | 211 | 211 |
| fresh3 (225) | 196 (older build 93.3% by report) | 212 (94%) |

Still open on fresh4, all in the rules reader (`reader.ts`, the rules answer skips `checks.py`): go-to answers keep filler as words when a panel is given (11 sentences). Model weaknesses left: plain go-to sentences refused as "not supported" (3), boards counts and nesting.

## Update 2: rules reader fixed (PR 1049, app code)

Go-to filler words ("pull up", "switch", "pls", "can u", "layout", "panel") are now stop words in `terms.ts`. Round 4 system with the fix (`sys-r4-fresh4.md`):

| Group | Start | After checks fix | After reader fix |
|---|---|---|---|
| Buildings | 62% | 87-97% | 30 / 31 (97%) |
| Boards | 64% | 69% | 27 / 39 (69%) |
| Go to | 38% | 60% | 33 / 40 (82%) |
| All | 55% (of 119) | 74% | 90 / 110 (82%) |

Older sets: main 924 / 950, fresh 220 / 225, fresh2 212 / 225, fresh3 212 / 225; none worse.

Left on fresh4: boards (12 misses: counts, nesting, model refusals of plain sentences), and 7 go-to (typos in view words, plain go-to refused by the model). These are model weaknesses; more code checks help only partly, so training data would be the next lever if wanted.
