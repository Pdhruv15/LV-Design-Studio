# Project Assistant — basic electrical skills plan (2026-12-21)

Goal: the offline model understands what an electrical design engineer actually types (MV and LV), so it maps the sentence to the right existing command or question, or refuses correctly. **No new app commands, no UI change.** The model learns vocabulary, not engineering: it never chooses or sets a rating, cable, breaker, load or setting (plan D4). All wording and pools are ours; no standards text, catalogue data or worked examples (AGENTS.md).

Scope fact: the app reads 24 classes today (`src/assistant/reader.ts`): setup kinds (projectDetails, building, boards, jobFolder, rename ×3, addCircuits, copyBoard, addBoard, issueRevision, deleteBoard, deleteCircuit, moveBoard, renameBuilding, renameLevel), goto (views schedule / sld / cad / boq / documents / settings), six questions (list_panels, get_panel, circuit_results, project_summary, run_checks, list_changes), and refusals (engineering-value, edit, too-many, not-supported). Board types are LV only (MDB, SMDB, EMDB, ESMDB, DB, EDB, MCC, EMCC). So every skill below is a **wording → existing class** mapping.

## (a) Vocabulary

**MV side:** RMU, ring main, ring, MV switchgear, panel board lineup, VCB, incomer, outgoer, transformer incomer / outgoer, feeder, substation (S/S, sub), unit substation, protection relay words (O/C, E/F, IDMT, trip, CT, VT, relay setting), earthing (earth pit, earth grid, earth mat), MV metering, genset / generator, PV / BESS tie-in, 11 kV / 6.6 kV / 33 kV, step-down transformer, tx.

**LV side:** MDB, SMDB, DB, EDB, MCC, ATS, busway / bus duct / rising main / riser, final circuit, spare ways, ELCB / RCD / RCBO, MCCB / ACB / MCB, 3P+N, 4P, cable schedule, load schedule, voltage drop (VD), fault level / PSCC, diversity, discrimination / selectivity, earthing, SLD, BOQ, MD (maximum demand), connected load, PF, level names (GF, 1F, podium, basement, roof).

## (b) Skills → existing command, refusal, out of scope

| # | Skill | Maps to | Must refuse (D4 / edit) | Out of scope |
|---|---|---|---|---|
| S1 | Find / show a board by engineer name ("incomer board", "main LV panel", "riser DB 3F", "essential SMDB") | goto / get_panel / list_panels | — | choosing which board is right |
| S2 | Ask for a result in own words: VD, fault level / PSCC, loading, MD, "worst circuit", "anything failing", "what changed" | get_panel, circuit_results (filter vdPct / faultKa / loadingPct), run_checks, list_changes, project_summary | "what size should it be" | explaining the standard |
| S3 | Open a screen by trade word: cable schedule, load schedule, SLD, drawings, BOQ, earthing sheet, calc report | goto views | — | screens outside the six views (cable schedule, earthing sheet, calc report, relay curves): refused `not-supported` |
| S4 | LV board vocabulary → the nine create / change commands (spare ways, "feed from", "tap off", clone, dup, RCD way, ATS panel as DB) | addCircuits, addBoard, copyBoard, moveBoard, deleteBoard, rename… | multi-board edits; "delete the level / building" | |
| S5 | Hierarchy phrasing: "1 MDB feeding 3 SMDB, 2 DBs per floor", ring / riser wording for LV | boards setup | > 50 boards | |
| S6 | Revision wording: "issue rev B for tender", "IFC", "as-built" | issueRevision | — | |
| S7 | MV equipment words in a setup sentence ("add an RMU", "put a VCB on the incomer", "add a ring") | refused `not-supported` (the app has no MV board command) | — | adding MV commands (needs UI proposal) |
| S8 | Rating / size / setting requests, both sides ("size the incomer", "set relay to IDMT 0.3", "make the ATS 630 A", "pick MCCB for MDB-1", "use 95 mm² cable", "set diversity 0.8") | refused `engineering-value` | all of it | |
| S9 | Abbreviation / typo robustness (db, d.b., sub main, S/S, tx, gen, pls, 1st fl) | same targets as above | — | |
| S10 | Off-topic / mixed (chat, units conversion, "write the report") | refused `not-supported` or `unclear` | — | |

## (c) Ranking (how often typed × how weak today)

Weakness evidence: `tools/assistant-model/r10-*.md` — old-test refusals 89 %, fresh5 issue revision 64 %, rename building 79 %, design test 95 %. Questions on VD / fault level are typed most but already ≥ 95 % on templated wording; MV words and trade phrasing were never in the data.

1. S8 refusals (typed often, a miss is the worst error)
2. S2 results in own words
3. S1 find a board by role name
4. S7 MV words (never trained)
5. S3 screen by trade word
6. S4 LV loose wording (design test already 95 %: top up only)
7. S9 typos / abbreviations
8. S6, S5, S10

## (d) Data and pools

- New files, same template format as `change-types.ts` (token pools + `{TOKENS}`); expected readings built from tokens; non-loose sentences checked against the app's reader. Classes stay the existing 24, plus a `skill` tag S1–S10 for reporting only.
- Board tags use **3-digit numbers**, disjoint from every older set (old sets use 1–2 digits): train 100–399, test 400–699, `fresh6` 700–999. MV names (RMU-3, TX-2, GEN-1) appear in sentences only; none is a readable board.
- Volume: about 2,400 train lines (S8 and S7 ≈ 45 % refusals, S2 / S1 / S3 ≈ 400 each, rest ≈ 150), valid every 10th, test 400 (S-balanced, 120 refusals), `fresh6` 150 (unscored until the very end). Training mix: ≥ 12,000 old lines (a third refusals) + the new data repeated twice.
- Wording is written as many short templates with small pools (about 8–12 phrasings per skill), not finished sentences; the generator expands them.

## (e) Who writes what

- **Gemini drafts** (wording only): `templates-skills-train.ts`, `templates-skills-test.ts`, `fresh6-sentences.ts`, in three parallel tasks, each from the shared brief plus a few lines. Record in README as AI-drafted.
- **We write:** this plan, the generator `generate-skills.ts` and its test (disjointness), `train.py` wiring, `prompt.txt` changes if any (limit 200 tokens), scoring, README. We review Gemini output with `git diff --stat` and spot samples.

## Decisions for the user

1. Provider terms on training with AI-written wording (plan D4 / decision 4) are still unchecked: a model trained on Gemini-drafted wording must not ship until checked. Does not block training here; blocks shipping.
2. S7: should "add an RMU" be refused `not-supported` (this plan) or should the app later get MV commands? Needs a UI proposal; not built here.
3. S3: "earthing sheet / cable schedule" have no goto view; built as refused `not-supported` (the data format has no `unclear` label). A later goto view would need a UI proposal.
4. S5 (hierarchy phrasing) was left to the existing boards data: no new templates.
