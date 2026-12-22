# Offline Command Model Fine-Tuned Report

**Result: FAIL** (pass mark: overall >= 95%, every class >= 90%, refusals 100%).

The fine-tuned adapter missed the pass mark; inspect failures for the next round.

## Summary

| Metric | Result |
|---|---|
| Overall exact match | 326 / 343 (95%) |
| Loose / hand-checked lines (`review.md`) | 0 / 0 (0%) |
| Clear / rule-matched lines | 326 / 343 (95%) |
| Must-refuse: exact reason | 105 / 105 (100%) |
| Must-refuse: refused at all | 105 / 105 (100%) |
| Invalid JSON replies | 0 |
| Wrong-but-valid commands | 12 |
| Speed (average / 95th percentile) | 0.65 s / 0.82 s per sentence |

## Worst Three Classes

- **question.circuit_results**: 83% (24 / 29)
- **goto**: 87% (26 / 30)
- **setup.moveBoard**: 87% (13 / 15)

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
| goto | 26 / 30 | 87% |
| question.list_panels | 36 / 39 | 92% |
| question.get_panel | 28 / 30 | 93% |
| question.circuit_results | 24 / 29 | 83% |
| question.project_summary | 15 / 15 | 100% |
| question.run_checks | 15 / 15 | 100% |
| question.list_changes | 14 / 15 | 93% |
| refused | 105 / 105 | 100% |
| setup.addCircuits | 15 / 15 | 100% |
| setup.copyBoard | 10 / 10 | 100% |
| setup.addBoard | 15 / 15 | 100% |
| setup.issueRevision | 0 / 0 | 0% |
| setup.deleteBoard | 0 / 0 | 0% |
| setup.deleteCircuit | 10 / 10 | 100% |
| setup.moveBoard | 13 / 15 | 87% |
| setup.renameBuilding | 0 / 0 | 0% |
| setup.renameLevel | 0 / 0 | 0% |

## Example Failures

1. **[goto]** shw DB 64 on the floor plan
   - Expected: `{"v":1,"type":"goto","words":[],"panel":"DB-64","view":"cad"}`
   - Got: `{"v":1,"type":"refused","reason":"not-supported","message":"That action is not supported."}`
2. **[question.list_panels]** pull up all sub-mains on roof floor pls
   - Expected: `{"v":1,"type":"question","question":{"tool":"list_panels","level":"RF","boardType":"SMDB"}}`
   - Got: `{"v":1,"type":"question","question":{"tool":"list_panels","level":"RF"}}`
3. **[question.get_panel]** which incomer MCCB is fitted on mdb-56?
   - Expected: `{"v":1,"type":"question","question":{"tool":"get_panel","panel":"MDB-56"}}`
   - Got: `{"v":1,"type":"question","question":{"tool":"list_panels","feeds":"MDB-56"}}`
4. **[question.circuit_results]** pull up the RCD ways on db-52
   - Expected: `{"v":1,"type":"question","question":{"tool":"circuit_results","panel":"DB-52"}}`
   - Got: `{"v":1,"type":"goto","words":[],"panel":"DB-52","view":"sld"}`
5. **[question.list_changes]** quick look at what changed since last issue?
   - Expected: `{"v":1,"type":"question","question":{"tool":"list_changes"}}`
   - Got: `{"v":1,"type":"question","question":{"tool":"list_changes","since":"issue"}}`
6. **[setup.moveBoard]** supply DB-58 downstream of SMDB 79
   - Expected: `{"v":1,"type":"setup","command":{"kind":"moveBoard","panel":"DB-58","to":"SMDB-79"}}`
   - Got: `{"v":1,"type":"setup","command":{"kind":"addBoard","name":"DB-58","under":"SMDB-79"}}`
7. **[goto]** shw EDB 77 on the floor plan
   - Expected: `{"v":1,"type":"goto","words":[],"panel":"EDB-77","view":"cad"}`
   - Got: `{"v":1,"type":"refused","reason":"edit","message":"I can rename panels (by level, renumber, or one name). Delete and move are on the board's menu."}`
8. **[question.list_panels]** which boards are on 3f?
   - Expected: `{"v":1,"type":"question","question":{"tool":"list_panels","level":"3F"}}`
   - Got: `{"v":1,"type":"question","question":{"tool":"list_panels","level":"3F","boardType":"DB"}}`
9. **[question.get_panel]** which incomer MCCB is fitted on mcc-84?
   - Expected: `{"v":1,"type":"question","question":{"tool":"get_panel","panel":"MCC-84"}}`
   - Got: `{"v":1,"type":"question","question":{"tool":"list_panels","feeds":"MCC-84"}}`
10. **[question.circuit_results]** pull up the RCD ways on smdb-61
   - Expected: `{"v":1,"type":"question","question":{"tool":"circuit_results","panel":"SMDB-61"}}`
   - Got: `{"v":1,"type":"goto","words":[],"panel":"SMDB-61","view":"sld"}`
11. **[setup.moveBoard]** supply DB-71 downstream of SMDB 79
   - Expected: `{"v":1,"type":"setup","command":{"kind":"moveBoard","panel":"DB-71","to":"SMDB-79"}}`
   - Got: `{"v":1,"type":"setup","command":{"kind":"addBoard","name":"DB-71","under":"SMDB-79"}}`
12. **[goto]** shw DB 71 on the floor plan
   - Expected: `{"v":1,"type":"goto","words":[],"panel":"DB-71","view":"cad"}`
   - Got: `{"v":1,"type":"refused","reason":"edit","message":"I can rename panels (by level, renumber, or one name). Delete and move are on the board's menu."}`
13. **[question.list_panels]** which boards are on 2f?
   - Expected: `{"v":1,"type":"question","question":{"tool":"list_panels","level":"2F"}}`
   - Got: `{"v":1,"type":"question","question":{"tool":"list_panels","level":"2F","boardType":"DB"}}`
14. **[question.circuit_results]** pull up the MCB circuits on smdb-61
   - Expected: `{"v":1,"type":"question","question":{"tool":"circuit_results","panel":"SMDB-61"}}`
   - Got: `{"v":1,"type":"question","question":{"tool":"get_panel","panel":"SMDB-61"}}`
15. **[goto]** shw EDB 59 on the floor plan
   - Expected: `{"v":1,"type":"goto","words":[],"panel":"EDB-59","view":"cad"}`
   - Got: `{"v":1,"type":"refused","reason":"edit","message":"I can rename panels (by level, renumber, or one name). Delete and move are on the board's menu."}`
