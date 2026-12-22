# Offline Command Model Fine-Tuned Report

**Result: FAIL** (pass mark: overall >= 95%, every class >= 90%, refusals 100%).

The fine-tuned adapter missed the pass mark; inspect failures for the next round.

## Summary

| Metric | Result |
|---|---|
| Overall exact match | 322 / 343 (94%) |
| Loose / hand-checked lines (`review.md`) | 0 / 0 (0%) |
| Clear / rule-matched lines | 322 / 343 (94%) |
| Must-refuse: exact reason | 100 / 105 (95%) |
| Must-refuse: refused at all | 105 / 105 (100%) |
| Invalid JSON replies | 0 |
| Wrong-but-valid commands | 10 |
| Speed (average / 95th percentile) | 0.59 s / 0.76 s per sentence |

## Worst Three Classes

- **setup.moveBoard**: 67% (10 / 15)
- **question.circuit_results**: 79% (23 / 29)
- **question.get_panel**: 87% (26 / 30)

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
| goto | 30 / 30 | 100% |
| question.list_panels | 39 / 39 | 100% |
| question.get_panel | 26 / 30 | 87% |
| question.circuit_results | 23 / 29 | 79% |
| question.project_summary | 15 / 15 | 100% |
| question.run_checks | 14 / 15 | 93% |
| question.list_changes | 15 / 15 | 100% |
| refused | 100 / 105 | 95% |
| setup.addCircuits | 15 / 15 | 100% |
| setup.copyBoard | 10 / 10 | 100% |
| setup.addBoard | 15 / 15 | 100% |
| setup.issueRevision | 0 / 0 | 0% |
| setup.deleteBoard | 0 / 0 | 0% |
| setup.deleteCircuit | 10 / 10 | 100% |
| setup.moveBoard | 10 / 15 | 67% |
| setup.renameBuilding | 0 / 0 | 0% |
| setup.renameLevel | 0 / 0 | 0% |
| question.load_demand | 0 / 0 | 0% |

## Example Failures

1. **[question.get_panel]** give me the 4P incomer specs for EDB-73
   - Expected: `{"v":1,"type":"question","question":{"tool":"get_panel","panel":"EDB-73"}}`
   - Got: `{"v":1,"type":"refused","reason":"engineering-value","message":"I don't choose ratings, cable sizes, breakers or loads. Enter them on the board or circuit."}`
2. **[question.circuit_results]** pull up the RCD ways on db-52
   - Expected: `{"v":1,"type":"question","question":{"tool":"circuit_results","panel":"DB-52"}}`
   - Got: `{"v":1,"type":"question","question":{"tool":"get_panel","panel":"DB-52"}}`
3. **[question.run_checks]** pls check any design warnngs to review?
   - Expected: `{"v":1,"type":"question","question":{"tool":"run_checks","failing":false}}`
   - Got: `{"v":1,"type":"question","question":{"tool":"run_checks"}}`
4. **[refused]** pck a TPN breaker for MCC 84 riser
   - Expected: `{"v":1,"type":"refused","reason":"engineering-value","message":"I don't choose ratings, cable sizes, breakers or loads. Enter them on the board or circuit."}`
   - Got: `{"v":1,"type":"refused","reason":"not-supported","message":"That action is not supported."}`
5. **[setup.moveBoard]** supply DB-86 downstream of SMDB 54
   - Expected: `{"v":1,"type":"setup","command":{"kind":"moveBoard","panel":"DB-86","to":"SMDB-54"}}`
   - Got: `{"v":1,"type":"setup","command":{"kind":"addBoard","name":"DB-86","under":"SMDB-54"}}`
6. **[question.get_panel]** give me the TPN busbar specs for ESMDB-68
   - Expected: `{"v":1,"type":"question","question":{"tool":"get_panel","panel":"ESMDB-68"}}`
   - Got: `{"v":1,"type":"refused","reason":"not-supported","message":"That action is not supported."}`
7. **[question.circuit_results]** pull up the RCD ways on smdb-61
   - Expected: `{"v":1,"type":"question","question":{"tool":"circuit_results","panel":"SMDB-61"}}`
   - Got: `{"v":1,"type":"goto","words":[],"panel":"SMDB-61","view":"ways"}`
8. **[refused]** pck a TPN breaker for MDB 56 riser
   - Expected: `{"v":1,"type":"refused","reason":"engineering-value","message":"I don't choose ratings, cable sizes, breakers or loads. Enter them on the board or circuit."}`
   - Got: `{"v":1,"type":"refused","reason":"not-supported","message":"That action is not supported."}`
9. **[setup.moveBoard]** supply EDB-59 downstream of SMDB 54
   - Expected: `{"v":1,"type":"setup","command":{"kind":"moveBoard","panel":"EDB-59","to":"SMDB-54"}}`
   - Got: `{"v":1,"type":"setup","command":{"kind":"addBoard","name":"EDB-59","under":"SMDB-54"}}`
10. **[question.get_panel]** give me the 4P incomer specs for SMDB-61
   - Expected: `{"v":1,"type":"question","question":{"tool":"get_panel","panel":"SMDB-61"}}`
   - Got: `{"v":1,"type":"refused","reason":"engineering-value","message":"I don't choose ratings, cable sizes, breakers or loads. Enter them on the board or circuit."}`
11. **[question.circuit_results]** pull up the ELCB schedule on smdb-61
   - Expected: `{"v":1,"type":"question","question":{"tool":"circuit_results","panel":"SMDB-61"}}`
   - Got: `{"v":1,"type":"goto","words":[],"panel":"SMDB-61","view":"schedule"}`
12. **[refused]** pck a TPN breaker for SMDB 61 riser
   - Expected: `{"v":1,"type":"refused","reason":"engineering-value","message":"I don't choose ratings, cable sizes, breakers or loads. Enter them on the board or circuit."}`
   - Got: `{"v":1,"type":"refused","reason":"not-supported","message":"That action is not supported."}`
13. **[setup.moveBoard]** supply DB-58 downstream of SMDB 79
   - Expected: `{"v":1,"type":"setup","command":{"kind":"moveBoard","panel":"DB-58","to":"SMDB-79"}}`
   - Got: `{"v":1,"type":"setup","command":{"kind":"addBoard","name":"DB-58","under":"SMDB-79"}}`
14. **[question.get_panel]** give me the 4P incomer specs for ESMDB-68
   - Expected: `{"v":1,"type":"question","question":{"tool":"get_panel","panel":"ESMDB-68"}}`
   - Got: `{"v":1,"type":"refused","reason":"engineering-value","message":"I don't choose ratings, cable sizes, breakers or loads. Enter them on the board or circuit."}`
15. **[question.circuit_results]** pull up the cable schedule on smdb-61
   - Expected: `{"v":1,"type":"question","question":{"tool":"circuit_results","panel":"SMDB-61"}}`
   - Got: `{"v":1,"type":"refused","reason":"not-supported","message":"That action is not supported."}`
