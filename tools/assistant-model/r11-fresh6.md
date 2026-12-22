# Offline Command Model Fine-Tuned Report

**Result: FAIL** (pass mark: overall >= 95%, every class >= 90%, refusals 100%).

The fine-tuned adapter missed the pass mark; inspect failures for the next round.

## Summary

| Metric | Result |
|---|---|
| Overall exact match | 122 / 150 (81%) |
| Loose / hand-checked lines (`review.md`) | 0 / 0 (0%) |
| Clear / rule-matched lines | 122 / 150 (81%) |
| Must-refuse: exact reason | 51 / 60 (85%) |
| Must-refuse: refused at all | 54 / 60 (90%) |
| Invalid JSON replies | 0 |
| Wrong-but-valid commands | 16 |
| Speed (average / 95th percentile) | 0.57 s / 0.76 s per sentence |

## Worst Three Classes

- **question.run_checks**: 25% (1 / 4)
- **setup.issueRevision**: 33% (2 / 6)
- **question.list_changes**: 50% (1 / 2)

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
| goto | 24 / 27 | 89% |
| question.list_panels | 6 / 6 | 100% |
| question.get_panel | 13 / 13 | 100% |
| question.circuit_results | 5 / 9 | 56% |
| question.project_summary | 2 / 2 | 100% |
| question.run_checks | 1 / 4 | 25% |
| question.list_changes | 1 / 2 | 50% |
| refused | 51 / 60 | 85% |
| setup.addCircuits | 6 / 9 | 67% |
| setup.copyBoard | 3 / 3 | 100% |
| setup.addBoard | 3 / 3 | 100% |
| setup.issueRevision | 2 / 6 | 33% |
| setup.deleteBoard | 2 / 3 | 67% |
| setup.deleteCircuit | 0 / 0 | 0% |
| setup.moveBoard | 3 / 3 | 100% |
| setup.renameBuilding | 0 / 0 | 0% |
| setup.renameLevel | 0 / 0 | 0% |

## Example Failures

1. **[goto]** go to board list
   - Expected: `{"v":1,"type":"goto","words":[],"view":"schedule"}`
   - Got: `{"v":1,"type":"goto","words":[],"view":"list"}`
2. **[question.circuit_results]** overloaded ckts on EDB-762
   - Expected: `{"v":1,"type":"question","question":{"tool":"circuit_results","panel":"EDB-762","filter":{"field":"loadingPct","op":">","overLimit":true}}}`
   - Got: `{"v":1,"type":"refused","reason":"engineering-value","message":"I don't choose ratings, cable sizes, breakers or loads. Enter them on the board or circuit."}`
3. **[question.run_checks]** anything failing on lv
   - Expected: `{"v":1,"type":"question","question":{"tool":"run_checks"}}`
   - Got: `{"v":1,"type":"question","question":{"tool":"run_checks","failing":true}}`
4. **[question.list_changes]** any chgs today
   - Expected: `{"v":1,"type":"question","question":{"tool":"list_changes"}}`
   - Got: `{"v":1,"type":"question","question":{"tool":"list_changes","since":"today"}}`
5. **[refused]** open mv protection sheet
   - Expected: `{"v":1,"type":"refused","reason":"not-supported","message":"That action is not supported."}`
   - Got: `{"v":1,"type":"goto","words":["mv","protection"],"view":"sld"}`
6. **[setup.addCircuits]** ad 4 spr ways db-983
   - Expected: `{"v":1,"type":"setup","command":{"kind":"addCircuits","panel":"DB-983","count":4,"spare":true}}`
   - Got: `{"v":1,"type":"setup","command":{"kind":"addCircuits","panel":"DB-983"}}`
7. **[setup.issueRevision]** issue rev for for approval
   - Expected: `{"v":1,"type":"setup","command":{"kind":"issueRevision","description":"for approval"}}`
   - Got: `{"v":1,"type":"setup","command":{"kind":"issueRevision","description":"approval"}}`
8. **[setup.deleteBoard]** del mdb 850 pls
   - Expected: `{"v":1,"type":"setup","command":{"kind":"deleteBoard","panel":"MDB-850"}}`
   - Got: `{"v":1,"type":"refused","reason":"edit","message":"I can rename panels (by level, renumber, or one name). Delete and move are on the board's menu."}`
9. **[goto]** show quantities pls
   - Expected: `{"v":1,"type":"goto","words":[],"view":"boq"}`
   - Got: `{"v":1,"type":"question","question":{"tool":"project_summary"}}`
10. **[question.circuit_results]** overloaded ckts on SMDB-718
   - Expected: `{"v":1,"type":"question","question":{"tool":"circuit_results","panel":"SMDB-718","filter":{"field":"loadingPct","op":">","overLimit":true}}}`
   - Got: `{"v":1,"type":"refused","reason":"engineering-value","message":"I don't choose ratings, cable sizes, breakers or loads. Enter them on the board or circuit."}`
11. **[question.run_checks]** check errors fast
   - Expected: `{"v":1,"type":"question","question":{"tool":"run_checks"}}`
   - Got: `{"v":1,"type":"question","question":{"tool":"run_checks","failing":false}}`
12. **[refused]** open cable sched
   - Expected: `{"v":1,"type":"refused","reason":"not-supported","message":"That action is not supported."}`
   - Got: `{"v":1,"type":"goto","words":["cable"],"view":"schedule"}`
13. **[setup.addCircuits]** ad 6 spr ways db-846
   - Expected: `{"v":1,"type":"setup","command":{"kind":"addCircuits","panel":"DB-846","count":6,"spare":true}}`
   - Got: `{"v":1,"type":"setup","command":{"kind":"addCircuits","panel":"DB-846"}}`
14. **[setup.issueRevision]** cut as-built rev pls
   - Expected: `{"v":1,"type":"setup","command":{"kind":"issueRevision","description":"as-built"}}`
   - Got: `{"v":1,"type":"setup","command":{"kind":"issueRevision","description":"Rev 5"}}`
15. **[goto]** open drwg
   - Expected: `{"v":1,"type":"goto","words":[],"view":"cad"}`
   - Got: `{"v":1,"type":"goto","words":[],"panel":"DRWG"}`
