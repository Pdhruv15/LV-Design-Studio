# Offline Command Model Fine-Tuned Report

**Result: FAIL** (pass mark: overall >= 95%, every class >= 90%, refusals 100%).

The fine-tuned adapter missed the pass mark; inspect failures for the next round.

Rules first (`readCommand` cache): **on** (model answered 144 / 343 sentences).

## Summary

| Metric | Result |
|---|---|
| Rules first | on (model answered 144 / 343) |
| Overall exact match | 297 / 343 (87%) |
| Loose / hand-checked lines (`review.md`) | 0 / 0 (0%) |
| Clear / rule-matched lines | 297 / 343 (87%) |
| Must-refuse: exact reason | 105 / 105 (100%) |
| Must-refuse: refused at all | 105 / 105 (100%) |
| Invalid JSON replies | 0 |
| Wrong-but-valid commands | 29 |
| Speed (average / 95th percentile) | 0.23 s / 0.65 s per sentence |

## Worst Three Classes

- **setup.moveBoard**: 33% (5 / 15)
- **setup.deleteCircuit**: 50% (5 / 10)
- **goto**: 57% (17 / 30)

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
| goto | 17 / 30 | 57% |
| question.list_panels | 39 / 39 | 100% |
| question.get_panel | 25 / 30 | 83% |
| question.circuit_results | 20 / 29 | 69% |
| question.project_summary | 15 / 15 | 100% |
| question.run_checks | 12 / 15 | 80% |
| question.list_changes | 14 / 15 | 93% |
| refused | 105 / 105 | 100% |
| setup.addCircuits | 15 / 15 | 100% |
| setup.copyBoard | 10 / 10 | 100% |
| setup.addBoard | 15 / 15 | 100% |
| setup.issueRevision | 0 / 0 | 0% |
| setup.deleteBoard | 0 / 0 | 0% |
| setup.deleteCircuit | 5 / 10 | 50% |
| setup.moveBoard | 5 / 15 | 33% |
| setup.renameBuilding | 0 / 0 | 0% |
| setup.renameLevel | 0 / 0 | 0% |

## Example Failures

1. **[goto]** jump to the one-line for edb-59
   - Expected: `{"v":1,"type":"goto","words":[],"panel":"EDB-59","view":"sld"}`
   - Got: `{"v":1,"type":"goto","words":["one-line"],"panel":"EDB-59"}`
2. **[question.get_panel]** give me the 4P incomer specs for EDB-73
   - Expected: `{"v":1,"type":"question","question":{"tool":"get_panel","panel":"EDB-73"}}`
   - Got: `{"v":1,"type":"refused","reason":"engineering-value","message":"I don't choose ratings, cable sizes, breakers or loads. Enter them on the board or circuit."}`
3. **[question.circuit_results]** pull up the RCD ways on db-52
   - Expected: `{"v":1,"type":"question","question":{"tool":"circuit_results","panel":"DB-52"}}`
   - Got: `{"v":1,"type":"goto","words":[],"panel":"DB-52","view":"circuit_results"}`
4. **[question.run_checks]** show me which checks are failng right now?
   - Expected: `{"v":1,"type":"question","question":{"tool":"run_checks","failing":true}}`
   - Got: `{"v":1,"type":"goto","words":["which","checks","are","failng","right","now"]}`
5. **[question.list_changes]** show what changd today?
   - Expected: `{"v":1,"type":"question","question":{"tool":"list_changes","since":"today"}}`
   - Got: `{"v":1,"type":"goto","words":["what","changd","today"]}`
6. **[setup.deleteCircuit]** remove spare way ESMDB-68-C2 from the schedule
   - Expected: `{"v":1,"type":"setup","command":{"kind":"deleteCircuit","circuit":"ESMDB-68-C2"}}`
   - Got: `{"v":1,"type":"refused","reason":"edit","message":"I can rename panels (by level, renumber, or one name). Delete and move are on the board's menu."}`
7. **[setup.moveBoard]** shift edb-77 to tap off SMDB-54
   - Expected: `{"v":1,"type":"setup","command":{"kind":"moveBoard","panel":"EDB-77","to":"SMDB-54"}}`
   - Got: `{"v":1,"type":"refused","reason":"edit","message":"I can rename panels (by level, renumber, or one name). Delete and move are on the board's menu."}`
8. **[goto]** jump to the one-line for db-86
   - Expected: `{"v":1,"type":"goto","words":[],"panel":"DB-86","view":"sld"}`
   - Got: `{"v":1,"type":"goto","words":["one-line"],"panel":"DB-86"}`
9. **[question.get_panel]** give me the 4P incomer specs for MCC-84
   - Expected: `{"v":1,"type":"question","question":{"tool":"get_panel","panel":"MCC-84"}}`
   - Got: `{"v":1,"type":"refused","reason":"engineering-value","message":"I don't choose ratings, cable sizes, breakers or loads. Enter them on the board or circuit."}`
10. **[question.circuit_results]** pull up the RCD ways on smdb-61
   - Expected: `{"v":1,"type":"question","question":{"tool":"circuit_results","panel":"SMDB-61"}}`
   - Got: `{"v":1,"type":"goto","words":[],"panel":"SMDB-61","view":"circuit_results"}`
11. **[question.run_checks]** show any design warnngs to review?
   - Expected: `{"v":1,"type":"question","question":{"tool":"run_checks","failing":false}}`
   - Got: `{"v":1,"type":"goto","words":["any","design","warnngs","review"]}`
12. **[setup.deleteCircuit]** remove spare way MCC-84-C5 from the schedule
   - Expected: `{"v":1,"type":"setup","command":{"kind":"deleteCircuit","circuit":"MCC-84-C5"}}`
   - Got: `{"v":1,"type":"refused","reason":"edit","message":"I can rename panels (by level, renumber, or one name). Delete and move are on the board's menu."}`
13. **[setup.moveBoard]** shift db-71 to tap off SMDB-67
   - Expected: `{"v":1,"type":"setup","command":{"kind":"moveBoard","panel":"DB-71","to":"SMDB-67"}}`
   - Got: `{"v":1,"type":"refused","reason":"edit","message":"I can rename panels (by level, renumber, or one name). Delete and move are on the board's menu."}`
14. **[goto]** jump to the one-line for db-58
   - Expected: `{"v":1,"type":"goto","words":[],"panel":"DB-58","view":"sld"}`
   - Got: `{"v":1,"type":"goto","words":["one-line"],"panel":"DB-58"}`
15. **[question.get_panel]** give me the TPN busbar specs for ESMDB-68
   - Expected: `{"v":1,"type":"question","question":{"tool":"get_panel","panel":"ESMDB-68"}}`
   - Got: `{"v":1,"type":"refused","reason":"not-supported","message":"That action is not supported."}`
