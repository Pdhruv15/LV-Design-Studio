# Project Assistant — technical skills, stage 1: load assessment (2026-12-22)

Order agreed with the user: stage 1 technical skills (load assessment → cable sizing with voltage drop → short-circuit study → protection coordination), stage 2 authority rules read from the selected authority (DEWA first), stage 3 learn-from-mistakes loop. One topic at a time; finish before the next. **This note covers load assessment only.**

## Principle
The model never computes or picks a number. It turns the sentence into a typed request; the app's own engine computes; the answer shows the engine's numbers (same as `get_panel` today). Training labels are the typed request, so "correct numbers" come from the engine at answer time and are used in tests (engine result for the request = expected answer), not typed into the data.

This changes plan D4 only for **asking** about load figures (read-only questions). It still refuses anything that sets or changes a load, demand factor, diversity or rating, and "which size should I use" style requests stay for the cable-sizing topic (next).

## Engine already there (nothing new to calculate)
- Board and feeder demand with diversity: `boardDemandKw`, `boardTotals` (`src/calc/electrical.ts`, `summary.ts`), panel demand factor `mdDemandFactor`, feeder `demandFactor`, `panelDiversityInIb` (`src/calc/panelDemand.ts`).
- Concept-stage assessment from areas × W/m² and diversity: `assess` (`src/calc/loadAssessment.ts`), module 04.
- `get_panel` already prints connected load, maximum demand (kW / kVA) and demand current for one board (`answer.ts:337`).

## Skills to teach (wording → typed request)
| # | Skill | Typed request (new question tool `load_demand`, scope panel / level / type / project) |
|---|---|---|
| L1 | "max demand on SMDB-12", "MD of the main board" | scope panel |
| L2 | "connected load vs demand on 2F", "total MD of the project" | scope level / project |
| L3 | "what diversity is applied on DB-5", "demand factor of MDB-1" | panel, field diversity |
| L4 | "which boards have the highest demand", "boards over 400 kVA demand" | list with filter on demand |
| L5 | "concept MD for the assessment", "what does the load assessment say" | scope assessment (reads the saved assessment) |
| L6 | Refusals: set / change a demand factor, diversity, load, "what diversity should I use", "reduce the load to fit" | engineering-value |
Out of scope here: choosing diversity values, authority tables (stage 2), cable and breaker sizing (next topic).

## Work in order (one job at a time, nothing run in parallel on the Mac)
1. App side (small, no UI layout change): new question tool in `src/assistant/reader.ts` types and validator, answer in `answer.ts` from the engine, tests. Needs the user's OK (below).
2. Data: Gemini drafts templates (same format as round 11, tags 3-digit, new ranges train 1000–2999, test 3000–4999, fresh7 5000–6999); Claude reviews with `git diff --stat` and sampled lines; engine-checked tests.
3. Train one small round from `adapters/round11`: about 1,500 iterations, 8,000 old lines plus new data once; memory and swap logged every minute; the run is stopped by a watchdog if swap goes above 3.5 GB or free memory under 5 % for 3 checks. One job at a time (training, then scoring, never together).
4. Score on the new, old, skills, design and load tests; unseen `fresh7` once at the end. Report in README. Nothing merged, no PR unless asked.

## Decisions needed
1. Approve the new read-only question tool `load_demand` in the reader and answer (app code, no UI layout change).
2. Confirm that asking about load figures is now answered (D4 relaxed for read-only questions; setting values stays refused).
3. The provider-terms question for Gemini-written wording is still open (blocks shipping only).
