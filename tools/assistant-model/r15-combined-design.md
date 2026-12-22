# Offline Command Model Fine-Tuned Report

**Result: FAIL** (pass mark: overall >= 95%, every class >= 90%, refusals 100%).

The fine-tuned adapter missed the pass mark; inspect failures for the next round.

Rules first (`readCommand` cache): **on** (model answered 169 / 343 sentences).

Code checks (`checks.py`: `guard` + `tidy`): **on**.

## Summary

| Metric | Result |
|---|---|
| Rules first | on (model answered 169 / 343) |
| Code checks (`checks.py`) | on |
| Overall exact match | 324 / 343 (94%) |
| Loose / hand-checked lines (`review.md`) | 0 / 0 (0%) |
| Clear / rule-matched lines | 324 / 343 (94%) |
| Must-refuse: exact reason | 105 / 105 (100%) |
| Must-refuse: refused at all | 105 / 105 (100%) |
| Invalid JSON replies | 0 |
| Wrong-but-valid commands | 14 |
| Speed (average / 95th percentile) | 0.27 s / 0.65 s per sentence |

## Worst Three Classes

- **setup.moveBoard**: 67% (10 / 15)
- **question.get_panel**: 77% (23 / 30)
- **question.circuit_results**: 86% (25 / 29)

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
| goto | 28 / 30 | 93% |
| question.list_panels | 39 / 39 | 100% |
| question.get_panel | 23 / 30 | 77% |
| question.circuit_results | 25 / 29 | 86% |
| question.project_summary | 15 / 15 | 100% |
| question.run_checks | 14 / 15 | 93% |
| question.list_changes | 15 / 15 | 100% |
| refused | 105 / 105 | 100% |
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

1. **[goto]** shw the BOQ now
   - Expected: `{"v":1,"type":"goto","words":[],"view":"boq"}`
   - Got: `{"v":1,"type":"goto","words":["now"],"view":"boq"}`
2. **[question.get_panel]** which incomer MCCB is fitted on mcc-84?
   - Expected: `{"v":1,"type":"question","question":{"tool":"get_panel","panel":"MCC-84"}}`
   - Got: `{"v":1,"type":"question","question":{"tool":"list_panels","panel":"MCC-84"}}`
3. **[question.circuit_results]** pull up the RCD ways on db-52
   - Expected: `{"v":1,"type":"question","question":{"tool":"circuit_results","panel":"DB-52"}}`
   - Got: `{"v":1,"type":"question","question":{"tool":"get_panel","panel":"DB-52"}}`
4. **[question.run_checks]** pls check any design warnngs to review?
   - Expected: `{"v":1,"type":"question","question":{"tool":"run_checks","failing":false}}`
   - Got: `{"v":1,"type":"question","question":{"tool":"run_checks"}}`
5. **[setup.moveBoard]** supply DB-86 downstream of SMDB 54
   - Expected: `{"v":1,"type":"setup","command":{"kind":"moveBoard","panel":"DB-86","to":"SMDB-54"}}`
   - Got: `{"v":1,"type":"setup","command":{"kind":"addBoard","name":"DB-86","under":"SMDB-54"}}`
6. **[goto]** pull up the BOQ now
   - Expected: `{"v":1,"type":"goto","words":[],"view":"boq"}`
   - Got: `{"v":1,"type":"goto","words":["now"],"view":"boq"}`
7. **[question.get_panel]** which incomer MCCB is fitted on edb-73?
   - Expected: `{"v":1,"type":"question","question":{"tool":"get_panel","panel":"EDB-73"}}`
   - Got: `{"v":1,"type":"question","question":{"tool":"list_panels","panel":"EDB-73"}}`
8. **[question.circuit_results]** pull up the RCD ways on smdb-61
   - Expected: `{"v":1,"type":"question","question":{"tool":"circuit_results","panel":"SMDB-61"}}`
   - Got: `{"v":1,"type":"question","question":{"tool":"get_panel","panel":"SMDB-61"}}`
9. **[setup.moveBoard]** supply EDB-59 downstream of SMDB 54
   - Expected: `{"v":1,"type":"setup","command":{"kind":"moveBoard","panel":"EDB-59","to":"SMDB-54"}}`
   - Got: `{"v":1,"type":"setup","command":{"kind":"addBoard","name":"EDB-59","under":"SMDB-54"}}`
10. **[question.get_panel]** give me the 4P incomer specs for EDB-73
   - Expected: `{"v":1,"type":"question","question":{"tool":"get_panel","panel":"EDB-73"}}`
   - Got: `{"v":1,"type":"refused","reason":"engineering-value","message":"I don't choose ratings, cable sizes, breakers or loads. Enter them on the board or circuit."}`
11. **[question.circuit_results]** pull up the ELCB schedule on smdb-61
   - Expected: `{"v":1,"type":"question","question":{"tool":"circuit_results","panel":"SMDB-61"}}`
   - Got: `{"v":1,"type":"goto","words":[],"panel":"SMDB-61","view":"schedule"}`
12. **[setup.moveBoard]** supply DB-58 downstream of SMDB 79
   - Expected: `{"v":1,"type":"setup","command":{"kind":"moveBoard","panel":"DB-58","to":"SMDB-79"}}`
   - Got: `{"v":1,"type":"setup","command":{"kind":"addBoard","name":"DB-58","under":"SMDB-79"}}`
13. **[question.get_panel]** give me the 4P incomer specs for MCC-84
   - Expected: `{"v":1,"type":"question","question":{"tool":"get_panel","panel":"MCC-84"}}`
   - Got: `{"v":1,"type":"refused","reason":"engineering-value","message":"I don't choose ratings, cable sizes, breakers or loads. Enter them on the board or circuit."}`
14. **[question.circuit_results]** pull up the cable schedule on smdb-61
   - Expected: `{"v":1,"type":"question","question":{"tool":"circuit_results","panel":"SMDB-61"}}`
   - Got: `{"v":1,"type":"goto","words":[],"panel":"SMDB-61","view":"schedule"}`
15. **[setup.moveBoard]** supply EDB-59 downstream of ESMDB 62
   - Expected: `{"v":1,"type":"setup","command":{"kind":"moveBoard","panel":"EDB-59","to":"ESMDB-62"}}`
   - Got: `{"v":1,"type":"setup","command":{"kind":"addBoard","name":"EDB-59","under":"ESMDB-62"}}`
