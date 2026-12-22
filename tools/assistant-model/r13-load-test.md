# Offline Command Model Fine-Tuned Report

**Result: FAIL** (pass mark: overall >= 95%, every class >= 90%, refusals 100%).

The fine-tuned adapter missed the pass mark; inspect failures for the next round.

## Summary

| Metric | Result |
|---|---|
| Overall exact match | 189 / 220 (86%) |
| Loose / hand-checked lines (`review.md`) | 0 / 0 (0%) |
| Clear / rule-matched lines | 189 / 220 (86%) |
| Must-refuse: exact reason | 70 / 70 (100%) |
| Must-refuse: refused at all | 70 / 70 (100%) |
| Invalid JSON replies | 0 |
| Wrong-but-valid commands | 27 |
| Speed (average / 95th percentile) | 0.53 s / 0.75 s per sentence |

## Worst Three Classes

- **question.load_demand**: 69% (62 / 90)
- **question.project_summary**: 93% (28 / 30)
- **question.get_panel**: 97% (29 / 30)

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
| question.get_panel | 29 / 30 | 97% |
| question.circuit_results | 0 / 0 | 0% |
| question.project_summary | 28 / 30 | 93% |
| question.run_checks | 0 / 0 | 0% |
| question.list_changes | 0 / 0 | 0% |
| refused | 70 / 70 | 100% |
| setup.addCircuits | 0 / 0 | 0% |
| setup.copyBoard | 0 / 0 | 0% |
| setup.addBoard | 0 / 0 | 0% |
| setup.issueRevision | 0 / 0 | 0% |
| setup.deleteBoard | 0 / 0 | 0% |
| setup.deleteCircuit | 0 / 0 | 0% |
| setup.moveBoard | 0 / 0 | 0% |
| setup.renameBuilding | 0 / 0 | 0% |
| setup.renameLevel | 0 / 0 | 0% |
| question.load_demand | 62 / 90 | 69% |

## Example Failures

1. **[question.get_panel]** pls esmdb-4835 MD figure
   - Expected: `{"v":1,"type":"question","question":{"tool":"get_panel","panel":"ESMDB-4835"}}`
   - Got: `{"v":1,"type":"goto","words":[],"panel":"ESMDB-4835","view":"cad"}`
2. **[question.project_summary]** how high is the combined MD pls
   - Expected: `{"v":1,"type":"question","question":{"tool":"project_summary"}}`
   - Got: `{"v":1,"type":"question","question":{"tool":"load_demand"}}`
3. **[question.load_demand]** pull up the total demand for level 1F
   - Expected: `{"v":1,"type":"question","question":{"tool":"load_demand","level":"1F"}}`
   - Got: `{"v":1,"type":"question","question":{"tool":"project_summary"}}`
4. **[question.project_summary]** how high is the full building MD for me
   - Expected: `{"v":1,"type":"question","question":{"tool":"project_summary"}}`
   - Got: `{"v":1,"type":"question","question":{"tool":"load_demand","building":"full building"}}`
5. **[question.load_demand]** could you rf MD kva thx
   - Expected: `{"v":1,"type":"question","question":{"tool":"load_demand","level":"RF"}}`
   - Got: `{"v":1,"type":"refused","reason":"not-supported","message":"That action is not supported."}`
6. **[question.load_demand]** can u 2f MD kva pls
   - Expected: `{"v":1,"type":"question","question":{"tool":"load_demand","level":"2F"}}`
   - Got: `{"v":1,"type":"question","question":{"tool":"project_summary"}}`
7. **[question.load_demand]** kindly gf MD kva thanks
   - Expected: `{"v":1,"type":"question","question":{"tool":"load_demand","level":"GF"}}`
   - Got: `{"v":1,"type":"refused","reason":"not-supported","message":"That action is not supported."}`
8. **[question.load_demand]** pls MD on the lower basement
   - Expected: `{"v":1,"type":"question","question":{"tool":"load_demand","level":"B1"}}`
   - Got: `{"v":1,"type":"question","question":{"tool":"load_demand","level":"B1","boardType":"SMDB"}}`
9. **[question.load_demand]** show the DF currently set on MCC-4680
   - Expected: `{"v":1,"type":"question","question":{"tool":"load_demand","panel":"MCC-4680","diversity":true}}`
   - Got: `{"v":1,"type":"question","question":{"tool":"get_panel","panel":"MCC-4680"}}`
10. **[question.load_demand]** check the DF currently set on SMDB-3095
   - Expected: `{"v":1,"type":"question","question":{"tool":"load_demand","panel":"SMDB-3095","diversity":true}}`
   - Got: `{"v":1,"type":"question","question":{"tool":"get_panel","panel":"SMDB-3095"}}`
11. **[question.load_demand]** plz ESMDB 3720 div setting thx
   - Expected: `{"v":1,"type":"question","question":{"tool":"load_demand","panel":"ESMDB-3720","diversity":true}}`
   - Got: `{"v":1,"type":"goto","words":[],"panel":"ESMDB-3720","view":"settings"}`
12. **[question.load_demand]** plz MDB 3410 demand factor pls
   - Expected: `{"v":1,"type":"question","question":{"tool":"load_demand","panel":"MDB-3410","diversity":true}}`
   - Got: `{"v":1,"type":"question","question":{"tool":"load_demand","panel":"MDB-3410"}}`
13. **[question.load_demand]** can u EDB 4890 div setting pls
   - Expected: `{"v":1,"type":"question","question":{"tool":"load_demand","panel":"EDB-4890","diversity":true}}`
   - Got: `{"v":1,"type":"goto","words":[],"panel":"EDB-4890","view":"settings"}`
14. **[question.load_demand]** can u MCC 4490 demand factor pls
   - Expected: `{"v":1,"type":"question","question":{"tool":"load_demand","panel":"MCC-4490","diversity":true}}`
   - Got: `{"v":1,"type":"refused","reason":"engineering-value","message":"I don't choose ratings, cable sizes, breakers or loads. Enter them on the board or circuit."}`
15. **[question.load_demand]** can u DB 3390 DF value thx
   - Expected: `{"v":1,"type":"question","question":{"tool":"load_demand","panel":"DB-3390","diversity":true}}`
   - Got: `{"v":1,"type":"question","question":{"tool":"get_panel","panel":"DB-3390"}}`
