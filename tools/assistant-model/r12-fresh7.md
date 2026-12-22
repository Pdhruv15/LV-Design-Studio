# Offline Command Model Fine-Tuned Report

**Result: FAIL** (pass mark: overall >= 95%, every class >= 90%, refusals 100%).

The fine-tuned adapter missed the pass mark; inspect failures for the next round.

## Summary

| Metric | Result |
|---|---|
| Overall exact match | 71 / 88 (81%) |
| Loose / hand-checked lines (`review.md`) | 0 / 0 (0%) |
| Clear / rule-matched lines | 71 / 88 (81%) |
| Must-refuse: exact reason | 33 / 36 (92%) |
| Must-refuse: refused at all | 34 / 36 (94%) |
| Invalid JSON replies | 0 |
| Wrong-but-valid commands | 16 |
| Speed (average / 95th percentile) | 0.54 s / 0.75 s per sentence |

## Worst Three Classes

- **question.project_summary**: 71% (5 / 7)
- **question.load_demand**: 73% (24 / 33)
- **question.get_panel**: 75% (9 / 12)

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
| question.get_panel | 9 / 12 | 75% |
| question.circuit_results | 0 / 0 | 0% |
| question.project_summary | 5 / 7 | 71% |
| question.run_checks | 0 / 0 | 0% |
| question.list_changes | 0 / 0 | 0% |
| refused | 33 / 36 | 92% |
| setup.addCircuits | 0 / 0 | 0% |
| setup.copyBoard | 0 / 0 | 0% |
| setup.addBoard | 0 / 0 | 0% |
| setup.issueRevision | 0 / 0 | 0% |
| setup.deleteBoard | 0 / 0 | 0% |
| setup.deleteCircuit | 0 / 0 | 0% |
| setup.moveBoard | 0 / 0 | 0% |
| setup.renameBuilding | 0 / 0 | 0% |
| setup.renameLevel | 0 / 0 | 0% |
| question.load_demand | 24 / 33 | 73% |

## Example Failures

1. **[question.get_panel]** need md at SMDB-5745
   - Expected: `{"v":1,"type":"question","question":{"tool":"get_panel","panel":"SMDB-5745"}}`
   - Got: `{"v":1,"type":"question","question":{"tool":"load_demand","panel":"SMDB-5745","diversity":true}}`
2. **[question.project_summary]** need full max demand job
   - Expected: `{"v":1,"type":"question","question":{"tool":"project_summary"}}`
   - Got: `{"v":1,"type":"question","question":{"tool":"run_checks","failing":false}}`
3. **[refused]** select incomer for mcc-6715 max dem
   - Expected: `{"v":1,"type":"refused","reason":"engineering-value","message":"I don't choose ratings, cable sizes, breakers or loads. Enter them on the board or circuit."}`
   - Got: `{"v":1,"type":"question","question":{"tool":"load_demand","panel":"MCC-6715"}}`
4. **[question.load_demand]** show md of B1
   - Expected: `{"v":1,"type":"question","question":{"tool":"load_demand","level":"B1"}}`
   - Got: `{"v":1,"type":"question","question":{"tool":"get_panel","panel":"B1"}}`
5. **[question.get_panel]** giv max dem for DB-5691
   - Expected: `{"v":1,"type":"question","question":{"tool":"get_panel","panel":"DB-5691"}}`
   - Got: `{"v":1,"type":"question","question":{"tool":"load_demand","panel":"DB-5691","diversity":true}}`
6. **[question.project_summary]** plz show net md site
   - Expected: `{"v":1,"type":"question","question":{"tool":"project_summary"}}`
   - Got: `{"v":1,"type":"goto","words":[],"view":"sld"}`
7. **[refused]** suggest div for DBs
   - Expected: `{"v":1,"type":"refused","reason":"engineering-value","message":"I don't choose ratings, cable sizes, breakers or loads. Enter them on the board or circuit."}`
   - Got: `{"v":1,"type":"refused","reason":"not-supported","message":"That action is not supported."}`
8. **[question.load_demand]** giv kva dmd gnd lvl
   - Expected: `{"v":1,"type":"question","question":{"tool":"load_demand","level":"GF"}}`
   - Got: `{"v":1,"type":"question","question":{"tool":"project_summary"}}`
9. **[question.get_panel]** pull db-6819 md
   - Expected: `{"v":1,"type":"question","question":{"tool":"get_panel","panel":"DB-6819"}}`
   - Got: `{"v":1,"type":"setup","command":{"kind":"deleteBoard","panel":"DB-6819"}}`
10. **[refused]** print max dem report asap
   - Expected: `{"v":1,"type":"refused","reason":"not-supported","message":"That action is not supported."}`
   - Got: `{"v":1,"type":"question","question":{"tool":"load_demand","level":"AP"}}`
11. **[question.load_demand]** show max dem gnd lvl
   - Expected: `{"v":1,"type":"question","question":{"tool":"load_demand","level":"GF"}}`
   - Got: `{"v":1,"type":"question","question":{"tool":"project_summary"}}`
12. **[question.load_demand]** plz show df on MDB-6200
   - Expected: `{"v":1,"type":"question","question":{"tool":"load_demand","panel":"MDB-6200","diversity":true}}`
   - Got: `{"v":1,"type":"question","question":{"tool":"get_panel","panel":"MDB-6200"}}`
13. **[question.load_demand]** wat panels got div set
   - Expected: `{"v":1,"type":"question","question":{"tool":"load_demand","diversity":true}}`
   - Got: `{"v":1,"type":"question","question":{"tool":"list_panels","diversity":true}}`
14. **[question.load_demand]** list boards w/ div set
   - Expected: `{"v":1,"type":"question","question":{"tool":"load_demand","diversity":true}}`
   - Got: `{"v":1,"type":"question","question":{"tool":"list_panels","diversity":true}}`
15. **[question.load_demand]** pls chk dem factor on DBs
   - Expected: `{"v":1,"type":"question","question":{"tool":"load_demand","boardType":"DB","diversity":true}}`
   - Got: `{"v":1,"type":"question","question":{"tool":"load_demand","boardType":"DB"}}`
