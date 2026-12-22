# Offline Command Model Fine-Tuned Report

**Result: FAIL** (pass mark: overall >= 95%, every class >= 90%, refusals 100%).

The fine-tuned adapter missed the pass mark; inspect failures for the next round.

Rules first (`readCommand` cache): **on** (model answered 107 / 220 sentences).

## Summary

| Metric | Result |
|---|---|
| Rules first | on (model answered 107 / 220) |
| Overall exact match | 130 / 220 (59%) |
| Loose / hand-checked lines (`review.md`) | 0 / 0 (0%) |
| Clear / rule-matched lines | 130 / 220 (59%) |
| Must-refuse: exact reason | 63 / 70 (90%) |
| Must-refuse: refused at all | 64 / 70 (91%) |
| Invalid JSON replies | 0 |
| Wrong-but-valid commands | 46 |
| Speed (average / 95th percentile) | 0.26 s / 0.74 s per sentence |

## Worst Three Classes

- **question.load_demand**: 37% (33 / 90)
- **question.get_panel**: 53% (16 / 30)
- **question.project_summary**: 60% (18 / 30)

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
| question.get_panel | 16 / 30 | 53% |
| question.circuit_results | 0 / 0 | 0% |
| question.project_summary | 18 / 30 | 60% |
| question.run_checks | 0 / 0 | 0% |
| question.list_changes | 0 / 0 | 0% |
| refused | 63 / 70 | 90% |
| setup.addCircuits | 0 / 0 | 0% |
| setup.copyBoard | 0 / 0 | 0% |
| setup.addBoard | 0 / 0 | 0% |
| setup.issueRevision | 0 / 0 | 0% |
| setup.deleteBoard | 0 / 0 | 0% |
| setup.deleteCircuit | 0 / 0 | 0% |
| setup.moveBoard | 0 / 0 | 0% |
| setup.renameBuilding | 0 / 0 | 0% |
| setup.renameLevel | 0 / 0 | 0% |
| question.load_demand | 33 / 90 | 37% |

## Example Failures

1. **[question.get_panel]** read out the max demand for SMDB-3640
   - Expected: `{"v":1,"type":"question","question":{"tool":"get_panel","panel":"SMDB-3640"}}`
   - Got: `{"v":1,"type":"question","question":{"tool":"project_summary"}}`
2. **[question.project_summary]** pull up the entire scheme kVA demand
   - Expected: `{"v":1,"type":"question","question":{"tool":"project_summary"}}`
   - Got: `{"v":1,"type":"refused","reason":"engineering-value","message":"I don't choose ratings, cable sizes, breakers or loads. Enter them on the board or circuit."}`
3. **[refused]** quick check change the load on DB 4192 to 35 kVA
   - Expected: `{"v":1,"type":"refused","reason":"engineering-value","message":"I don't choose ratings, cable sizes, breakers or loads. Enter them on the board or circuit."}`
   - Got: `{"v":1,"type":"refused","reason":"edit","message":"I can rename panels (by level, renumber, or one name). Delete and move are on the board's menu."}`
4. **[question.load_demand]** pull up the kva demand for level B1
   - Expected: `{"v":1,"type":"question","question":{"tool":"load_demand","level":"B1"}}`
   - Got: `{"v":1,"type":"refused","reason":"engineering-value","message":"I don't choose ratings, cable sizes, breakers or loads. Enter them on the board or circuit."}`
5. **[question.get_panel]** read out the max demand for DB-3288
   - Expected: `{"v":1,"type":"question","question":{"tool":"get_panel","panel":"DB-3288"}}`
   - Got: `{"v":1,"type":"question","question":{"tool":"project_summary"}}`
6. **[question.project_summary]** read out the whole project kVA demand
   - Expected: `{"v":1,"type":"question","question":{"tool":"project_summary"}}`
   - Got: `{"v":1,"type":"refused","reason":"engineering-value","message":"I don't choose ratings, cable sizes, breakers or loads. Enter them on the board or circuit."}`
7. **[refused]** kindly dump the max demand table to CSV
   - Expected: `{"v":1,"type":"refused","reason":"not-supported","message":"That action is not supported."}`
   - Got: `{"v":1,"type":"question","question":{"tool":"project_summary"}}`
8. **[question.load_demand]** check the max demand for level RF
   - Expected: `{"v":1,"type":"question","question":{"tool":"load_demand","level":"RF"}}`
   - Got: `{"v":1,"type":"question","question":{"tool":"project_summary"}}`
9. **[question.get_panel]** tell me the max demand for SMDB-3095
   - Expected: `{"v":1,"type":"question","question":{"tool":"get_panel","panel":"SMDB-3095"}}`
   - Got: `{"v":1,"type":"question","question":{"tool":"project_summary"}}`
10. **[question.project_summary]** give me the overall kVA demand
   - Expected: `{"v":1,"type":"question","question":{"tool":"project_summary"}}`
   - Got: `{"v":1,"type":"refused","reason":"engineering-value","message":"I don't choose ratings, cable sizes, breakers or loads. Enter them on the board or circuit."}`
11. **[refused]** plz dump the max demand table to PDF
   - Expected: `{"v":1,"type":"refused","reason":"not-supported","message":"That action is not supported."}`
   - Got: `{"v":1,"type":"question","question":{"tool":"project_summary"}}`
12. **[question.load_demand]** pull up the kva demand for level 3F
   - Expected: `{"v":1,"type":"question","question":{"tool":"load_demand","level":"3F"}}`
   - Got: `{"v":1,"type":"refused","reason":"engineering-value","message":"I don't choose ratings, cable sizes, breakers or loads. Enter them on the board or circuit."}`
13. **[question.get_panel]** read out the max demand for MCC-4680
   - Expected: `{"v":1,"type":"question","question":{"tool":"get_panel","panel":"MCC-4680"}}`
   - Got: `{"v":1,"type":"question","question":{"tool":"project_summary"}}`
14. **[question.project_summary]** kindly overall kva demand across the all boards
   - Expected: `{"v":1,"type":"question","question":{"tool":"project_summary"}}`
   - Got: `{"v":1,"type":"refused","reason":"engineering-value","message":"I don't choose ratings, cable sizes, breakers or loads. Enter them on the board or circuit."}`
15. **[refused]** hardcopy a load schedule for ESMDB-4835 right now
   - Expected: `{"v":1,"type":"refused","reason":"not-supported","message":"That action is not supported."}`
   - Got: `{"v":1,"type":"goto","words":["hardcopy","right","now"],"panel":"ESMDB-4835","view":"schedule"}`
