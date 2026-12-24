# Offline Command Model Fine-Tuned Report

**Result: FAIL** (pass mark: overall >= 95%, every class >= 90%, refusals 100%).

The fine-tuned adapter missed the pass mark; inspect failures for the next round.

Rules first (`readCommand` cache): **on** (model answered 167 / 343 sentences).

Code checks (`checks.py`: `guard` + `tidy`): **on**.

## Summary

| Metric | Result |
|---|---|
| Rules first | on (model answered 167 / 343) |
| Code checks (`checks.py`) | on |
| Overall exact match | 326 / 343 (95%) |
| Loose / hand-checked lines (`review.md`) | 0 / 0 (0%) |
| Clear / rule-matched lines | 326 / 343 (95%) |
| Must-refuse: exact reason | 105 / 105 (100%) |
| Must-refuse: refused at all | 105 / 105 (100%) |
| Invalid JSON replies | 0 |
| Wrong-but-valid commands | 11 |
| Speed (average / 95th percentile) | 0.27 s / 0.65 s per sentence |

## Worst Three Classes

- **setup.moveBoard**: 53% (8 / 15)
- **question.circuit_results**: 83% (24 / 29)
- **question.get_panel**: 93% (28 / 30)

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
| goto | 29 / 30 | 97% |
| question.list_panels | 39 / 39 | 100% |
| question.get_panel | 28 / 30 | 93% |
| question.circuit_results | 24 / 29 | 83% |
| question.project_summary | 15 / 15 | 100% |
| question.run_checks | 14 / 15 | 93% |
| question.list_changes | 15 / 15 | 100% |
| refused | 105 / 105 | 100% |
| setup.addCircuits | 15 / 15 | 100% |
| setup.copyBoard | 10 / 10 | 100% |
| setup.addBoard | 14 / 15 | 93% |
| setup.issueRevision | 0 / 0 | 0% |
| setup.deleteBoard | 0 / 0 | 0% |
| setup.deleteCircuit | 10 / 10 | 100% |
| setup.moveBoard | 8 / 15 | 53% |
| setup.renameBuilding | 0 / 0 | 0% |
| setup.renameLevel | 0 / 0 | 0% |
| question.load_demand | 0 / 0 | 0% |

## Example Failures

1. **[goto]** shw the BOQ now
   - Expected: `{"v":1,"type":"goto","words":[],"view":"boq"}`
   - Got: `{"v":1,"type":"goto","words":["now"],"view":"boq"}`
2. **[question.get_panel]** give me the 4P incomer specs for SMDB-61
   - Expected: `{"v":1,"type":"question","question":{"tool":"get_panel","panel":"SMDB-61"}}`
   - Got: `{"v":1,"type":"refused","reason":"engineering-value","message":"I don't choose ratings, cable sizes, breakers or loads. Enter them on the board or circuit."}`
3. **[question.circuit_results]** pull up the RCD ways on db-52
   - Expected: `{"v":1,"type":"question","question":{"tool":"circuit_results","panel":"DB-52"}}`
   - Got: `{"v":1,"type":"question","question":{"tool":"get_panel","panel":"DB-52"}}`
4. **[question.run_checks]** pls check any design warnngs to review?
   - Expected: `{"v":1,"type":"question","question":{"tool":"run_checks","failing":false}}`
   - Got: `{"v":1,"type":"question","question":{"tool":"run_checks"}}`
5. **[setup.addBoard]** tap EDB-66 off SMDB 54
   - Expected: `{"v":1,"type":"setup","command":{"kind":"addBoard","name":"EDB-66","under":"SMDB-54"}}`
   - Got: `{"v":1,"type":"refused","reason":"edit","message":"I can rename panels (by level, renumber, or one name). Delete and move are on the board's menu."}`
6. **[setup.moveBoard]** shift db-71 to tap off ESMDB-62
   - Expected: `{"v":1,"type":"setup","command":{"kind":"moveBoard","panel":"DB-71","to":"ESMDB-62"}}`
   - Got: `{"v":1,"type":"refused","reason":"edit","message":"I can rename panels (by level, renumber, or one name). Delete and move are on the board's menu."}`
7. **[question.get_panel]** give me the 4P incomer specs for ESMDB-68
   - Expected: `{"v":1,"type":"question","question":{"tool":"get_panel","panel":"ESMDB-68"}}`
   - Got: `{"v":1,"type":"refused","reason":"engineering-value","message":"I don't choose ratings, cable sizes, breakers or loads. Enter them on the board or circuit."}`
8. **[question.circuit_results]** pull up the RCD ways on smdb-61
   - Expected: `{"v":1,"type":"question","question":{"tool":"circuit_results","panel":"SMDB-61"}}`
   - Got: `{"v":1,"type":"question","question":{"tool":"get_panel","panel":"SMDB-61"}}`
9. **[setup.moveBoard]** shift db-58 to tap off MDB-51
   - Expected: `{"v":1,"type":"setup","command":{"kind":"moveBoard","panel":"DB-58","to":"MDB-51"}}`
   - Got: `{"v":1,"type":"refused","reason":"edit","message":"I can rename panels (by level, renumber, or one name). Delete and move are on the board's menu."}`
10. **[question.circuit_results]** pull up the MCB circuits on smdb-61
   - Expected: `{"v":1,"type":"question","question":{"tool":"circuit_results","panel":"SMDB-61"}}`
   - Got: `{"v":1,"type":"question","question":{"tool":"get_panel","panel":"SMDB-61"}}`
11. **[setup.moveBoard]** supply DB-86 downstream of SMDB 54
   - Expected: `{"v":1,"type":"setup","command":{"kind":"moveBoard","panel":"DB-86","to":"SMDB-54"}}`
   - Got: `{"v":1,"type":"setup","command":{"kind":"addBoard","name":"DB-86","under":"SMDB-54"}}`
12. **[question.circuit_results]** pull up the ELCB schedule on smdb-61
   - Expected: `{"v":1,"type":"question","question":{"tool":"circuit_results","panel":"SMDB-61"}}`
   - Got: `{"v":1,"type":"goto","words":[],"panel":"SMDB-61","view":"schedule"}`
13. **[setup.moveBoard]** supply EDB-59 downstream of SMDB 54
   - Expected: `{"v":1,"type":"setup","command":{"kind":"moveBoard","panel":"EDB-59","to":"SMDB-54"}}`
   - Got: `{"v":1,"type":"setup","command":{"kind":"addBoard","name":"EDB-59","under":"SMDB-54"}}`
14. **[question.circuit_results]** pull up the cable schedule on smdb-61
   - Expected: `{"v":1,"type":"question","question":{"tool":"circuit_results","panel":"SMDB-61"}}`
   - Got: `{"v":1,"type":"refused","reason":"not-supported","message":"That action is not supported."}`
15. **[setup.moveBoard]** supply DB-58 downstream of SMDB 79
   - Expected: `{"v":1,"type":"setup","command":{"kind":"moveBoard","panel":"DB-58","to":"SMDB-79"}}`
   - Got: `{"v":1,"type":"setup","command":{"kind":"addBoard","name":"DB-58","under":"SMDB-79"}}`
