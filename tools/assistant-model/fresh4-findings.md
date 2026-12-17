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

## What to fix first (no training needed for 1-3)

1. **Go to: filler words kept as place words (about 22 of 25 misses).** "pull up", "switch", "bring up", "let's", "pls", "can u" and "layout" end up in `words`. When a panel is also given, the app needs every word in the item label, so these can stop the match. The rules reader does it on 12 sentences, the model on about 10. Fix: a filler-word list in the rules reader (`reader.ts`) and in `checks.py`; drop all words when a panel is given. If the app ignored words next to a panel, the go-to score would be 30 / 40 (75%); I did not run the app flow to confirm which holds.
2. **Buildings: name picks up filler (8 of 15 misses).** "Tower Pelican set up", "Wing Sorrel runs", "Block Ochre spanning", "building called Sunburst Atrium", "Villa Thyme - it". Fix in `checks.py`: cut the name at the first verb or filler word after the prefix word and the name words. Code only.
3. **Boards: "each feeding" read as a total, not per parent (about 8 misses on parent vs total, mostly this way round).** Under a parent with "each", "per" or "under each", the count basis must be `parent`. Also: invented `storey` and `level` bases, a made-up floor range for "per floor across the building", a wrong parent in flat lists ("3 ESMDBs and 1 EMDB"), and "two MDBs and eight SMDBs" refused as too many. Fix as code checks on the model output, like the existing nesting check.
4. **Buildings: levels dropped (about 8 misses).** B4 is lost (B3 is the deepest the model writes) and podium levels (P, P1, P2) are dropped. The podium labels are not consistent in this set (`P` vs `P1`), so decide the app's podium code first. B4 is clear. This one needs training data or a range-expansion check.
5. **Go to: plain requests refused (3 misses).** The model answers "Switch to Wing Falcon load schedule" with "not supported". A go-to verb list in the guard or checks would catch it.

## Caveats
- Labels are one model's reading of each sentence. A few are debatable (for example "1st to 9th floor above ground" adds GF; the podium codes). Check those before using the set as a target.
- Only 119 sentences: a group score moves by 2.5 points per sentence.
- Next step if wanted: fixes 1-3 as code, re-score fresh4 and fresh3 together. No training run.
