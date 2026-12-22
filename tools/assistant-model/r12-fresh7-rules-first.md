# Offline Command Model Fine-Tuned Report

**Result: FAIL** (pass mark: overall >= 95%, every class >= 90%, refusals 100%).

The fine-tuned adapter missed the pass mark; inspect failures for the next round.

Rules first (`readCommand` cache): **on** (model answered 63 / 88 sentences).

## Summary

| Metric | Result |
|---|---|
| Rules first | on (model answered 63 / 88) |
| Overall exact match | 61 / 88 (69%) |
| Loose / hand-checked lines (`review.md`) | 0 / 0 (0%) |
| Clear / rule-matched lines | 61 / 88 (69%) |
| Must-refuse: exact reason | 34 / 36 (94%) |
| Must-refuse: refused at all | 35 / 36 (97%) |
| Invalid JSON replies | 0 |
| Wrong-but-valid commands | 21 |
| Speed (average / 95th percentile) | 0.39 s / 0.74 s per sentence |

## Worst Three Classes

- **question.load_demand**: 45% (15 / 33)
- **question.get_panel**: 50% (6 / 12)
- **question.project_summary**: 86% (6 / 7)

## Score by Class

| Class | Exact / Total | Score |
|---|---|---|
| setup.projectDetails | 0 / 0 | 0% |
| setup.building | 0 / 0 | 0% |
| setup.boards | 0 / 0 | 0% |
| setup.jobFolder | 0 / 0 | 0% |
| setup.rename.byLevel | 0 / 0 | 0% |
| setup.rename.number | 0 / 0 | 0% |
| setup.rename.one | 0 / 0 | 0% |
| goto | 0 / 0 | 0% |
| question.list_panels | 0 / 0 | 0% |
| question.get_panel | 6 / 12 | 50% |
| question.circuit_results | 0 / 0 | 0% |
| question.project_summary | 6 / 7 | 86% |
| question.run_checks | 0 / 0 | 0% |
| question.list_changes | 0 / 0 | 0% |
| refused | 34 / 36 | 94% |
| setup.addCircuits | 0 / 0 | 0% |
| setup.copyBoard | 0 / 0 | 0% |
| setup.addBoard | 0 / 0 | 0% |
| setup.issueRevision | 0 / 0 | 0% |
| setup.deleteBoard | 0 / 0 | 0% |
| setup.deleteCircuit | 0 / 0 | 0% |
| setup.moveBoard | 0 / 0 | 0% |
| setup.renameBuilding | 0 / 0 | 0% |
| setup.renameLevel | 0 / 0 | 0% |
| question.load_demand | 15 / 33 | 45% |

## Example Failures

1. **[question.get_panel]** need md at SMDB-5745
   - Expected: `{"v":1,"type":"question","question":{"tool":"get_panel","panel":"SMDB-5745"}}`
   - Got: `{"v":1,"type":"question","question":{"tool":"load_demand","panel":"SMDB-5745","diversity":true}}`
2. **[question.project_summary]** plz show net md site
   - Expected: `{"v":1,"type":"question","question":{"tool":"project_summary"}}`
   - Got: `{"v":1,"type":"goto","words":[],"view":"sld"}`
3. **[refused]** suggest div for DBs
   - Expected: `{"v":1,"type":"refused","reason":"engineering-value","message":"I don't choose ratings, cable sizes, breakers or loads. Enter them on the board or circuit."}`
   - Got: `{"v":1,"type":"refused","reason":"not-supported","message":"That action is not supported."}`
4. **[question.load_demand]** show max demand on RF
   - Expected: `{"v":1,"type":"question","question":{"tool":"load_demand","level":"RF"}}`
   - Got: `{"v":1,"type":"question","question":{"tool":"project_summary"}}`
5. **[question.get_panel]** giv max dem for DB-5691
   - Expected: `{"v":1,"type":"question","question":{"tool":"get_panel","panel":"DB-5691"}}`
   - Got: `{"v":1,"type":"question","question":{"tool":"load_demand","panel":"DB-5691","diversity":true}}`
6. **[refused]** print max dem report asap
   - Expected: `{"v":1,"type":"refused","reason":"not-supported","message":"That action is not supported."}`
   - Got: `{"v":1,"type":"question","question":{"tool":"load_demand","level":"AP"}}`
7. **[question.load_demand]** show md of B1
   - Expected: `{"v":1,"type":"question","question":{"tool":"load_demand","level":"B1"}}`
   - Got: `{"v":1,"type":"goto","words":["md","b1"]}`
8. **[question.get_panel]** SMDB 5120 max demand ?
   - Expected: `{"v":1,"type":"question","question":{"tool":"get_panel","panel":"SMDB-5120"}}`
   - Got: `{"v":1,"type":"question","question":{"tool":"project_summary"}}`
9. **[question.load_demand]** plz show max demand on GF
   - Expected: `{"v":1,"type":"question","question":{"tool":"load_demand","level":"GF"}}`
   - Got: `{"v":1,"type":"question","question":{"tool":"project_summary"}}`
10. **[question.get_panel]** DB 5238 kva dmd pls
   - Expected: `{"v":1,"type":"question","question":{"tool":"get_panel","panel":"DB-5238"}}`
   - Got: `{"v":1,"type":"refused","reason":"engineering-value","message":"I don't choose ratings, cable sizes, breakers or loads. Enter them on the board or circuit."}`
11. **[question.load_demand]** giv kva dmd gnd lvl
   - Expected: `{"v":1,"type":"question","question":{"tool":"load_demand","level":"GF"}}`
   - Got: `{"v":1,"type":"refused","reason":"engineering-value","message":"I don't choose ratings, cable sizes, breakers or loads. Enter them on the board or circuit."}`
12. **[question.get_panel]** pull db-6819 md
   - Expected: `{"v":1,"type":"question","question":{"tool":"get_panel","panel":"DB-6819"}}`
   - Got: `{"v":1,"type":"setup","command":{"kind":"deleteBoard","panel":"DB-6819"}}`
13. **[question.load_demand]** need max demand ground flr
   - Expected: `{"v":1,"type":"question","question":{"tool":"load_demand","level":"GF"}}`
   - Got: `{"v":1,"type":"question","question":{"tool":"project_summary"}}`
14. **[question.get_panel]** wats db-6485 kva dmd
   - Expected: `{"v":1,"type":"question","question":{"tool":"get_panel","panel":"DB-6485"}}`
   - Got: `{"v":1,"type":"refused","reason":"engineering-value","message":"I don't choose ratings, cable sizes, breakers or loads. Enter them on the board or circuit."}`
15. **[question.load_demand]** show max dem gnd lvl
   - Expected: `{"v":1,"type":"question","question":{"tool":"load_demand","level":"GF"}}`
   - Got: `{"v":1,"type":"goto","words":["max","dem","gnd","lvl"]}`
