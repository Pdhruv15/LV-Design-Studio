# Offline Command Model Fine-Tuned Report

**Result: FAIL** (pass mark: overall >= 95%, every class >= 90%, refusals 100%).

The fine-tuned adapter missed the pass mark; inspect failures for the next round.

Rules first (`readCommand` cache): **on** (model answered 72 / 150 sentences).

## Summary

| Metric | Result |
|---|---|
| Rules first | on (model answered 72 / 150) |
| Overall exact match | 98 / 150 (65%) |
| Loose / hand-checked lines (`review.md`) | 0 / 0 (0%) |
| Clear / rule-matched lines | 98 / 150 (65%) |
| Must-refuse: exact reason | 43 / 60 (72%) |
| Must-refuse: refused at all | 52 / 60 (87%) |
| Invalid JSON replies | 0 |
| Wrong-but-valid commands | 33 |
| Speed (average / 95th percentile) | 0.28 s / 0.74 s per sentence |

## Worst Three Classes

- **setup.deleteBoard**: 0% (0 / 3)
- **question.circuit_results**: 22% (2 / 9)
- **question.run_checks**: 25% (1 / 4)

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
| goto | 13 / 27 | 48% |
| question.list_panels | 6 / 6 | 100% |
| question.get_panel | 13 / 13 | 100% |
| question.circuit_results | 2 / 9 | 22% |
| question.project_summary | 2 / 2 | 100% |
| question.run_checks | 1 / 4 | 25% |
| question.list_changes | 1 / 2 | 50% |
| refused | 43 / 60 | 72% |
| setup.addCircuits | 6 / 9 | 67% |
| setup.copyBoard | 3 / 3 | 100% |
| setup.addBoard | 3 / 3 | 100% |
| setup.issueRevision | 2 / 6 | 33% |
| setup.deleteBoard | 0 / 3 | 0% |
| setup.deleteCircuit | 0 / 0 | 0% |
| setup.moveBoard | 3 / 3 | 100% |
| setup.renameBuilding | 0 / 0 | 0% |
| setup.renameLevel | 0 / 0 | 0% |

## Example Failures

1. **[goto]** jump to incomer brd MCC-932
   - Expected: `{"v":1,"type":"goto","words":[],"panel":"MCC-932"}`
   - Got: `{"v":1,"type":"goto","words":["incomer","brd"],"panel":"MCC-932"}`
2. **[question.circuit_results]** any ckts over vd limit on emdb-802
   - Expected: `{"v":1,"type":"question","question":{"tool":"circuit_results","panel":"EMDB-802","filter":{"field":"vdPct","op":">","overLimit":true}}}`
   - Got: `{"v":1,"type":"question","question":{"tool":"list_panels","filter":{"field":"vdPct","op":">","overLimit":true},"panel":"EMDB-802"}}`
3. **[question.run_checks]** anything failing on lv
   - Expected: `{"v":1,"type":"question","question":{"tool":"run_checks"}}`
   - Got: `{"v":1,"type":"question","question":{"tool":"run_checks","failing":true}}`
4. **[question.list_changes]** any chgs today
   - Expected: `{"v":1,"type":"question","question":{"tool":"list_changes"}}`
   - Got: `{"v":1,"type":"question","question":{"tool":"list_changes","since":"today"}}`
5. **[refused]** open earthing sht
   - Expected: `{"v":1,"type":"refused","reason":"not-supported","message":"That action is not supported."}`
   - Got: `{"v":1,"type":"goto","words":["earthing","sht"]}`
6. **[setup.addCircuits]** ad 4 spr ways db-983
   - Expected: `{"v":1,"type":"setup","command":{"kind":"addCircuits","panel":"DB-983","count":4,"spare":true}}`
   - Got: `{"v":1,"type":"setup","command":{"kind":"addCircuits","panel":"DB-983"}}`
7. **[setup.issueRevision]** issue rev for IFC
   - Expected: `{"v":1,"type":"setup","command":{"kind":"issueRevision","description":"IFC"}}`
   - Got: `{"v":1,"type":"refused","reason":"not-supported","message":"That action is not supported."}`
8. **[setup.deleteBoard]** del db 719 pls
   - Expected: `{"v":1,"type":"setup","command":{"kind":"deleteBoard","panel":"DB-719"}}`
   - Got: `{"v":1,"type":"refused","reason":"edit","message":"I can rename panels (by level, renumber, or one name). Delete and move are on the board's menu."}`
9. **[goto]** jump to incomer brd DB-846
   - Expected: `{"v":1,"type":"goto","words":[],"panel":"DB-846"}`
   - Got: `{"v":1,"type":"goto","words":["incomer","brd"],"panel":"DB-846"}`
10. **[question.circuit_results]** any ckts over vd limit on mcc-932
   - Expected: `{"v":1,"type":"question","question":{"tool":"circuit_results","panel":"MCC-932","filter":{"field":"vdPct","op":">","overLimit":true}}}`
   - Got: `{"v":1,"type":"question","question":{"tool":"list_panels","filter":{"field":"vdPct","op":">","overLimit":true},"panel":"MCC-932"}}`
11. **[question.run_checks]** check errors fast
   - Expected: `{"v":1,"type":"question","question":{"tool":"run_checks"}}`
   - Got: `{"v":1,"type":"question","question":{"tool":"run_checks","failing":false}}`
12. **[refused]** open mv protection sheet
   - Expected: `{"v":1,"type":"refused","reason":"not-supported","message":"That action is not supported."}`
   - Got: `{"v":1,"type":"refused","reason":"edit","message":"I can rename panels (by level, renumber, or one name). Delete and move are on the board's menu."}`
13. **[setup.addCircuits]** ad 6 spr ways db-846
   - Expected: `{"v":1,"type":"setup","command":{"kind":"addCircuits","panel":"DB-846","count":6,"spare":true}}`
   - Got: `{"v":1,"type":"setup","command":{"kind":"addCircuits","panel":"DB-846"}}`
14. **[setup.issueRevision]** cut as-built rev pls
   - Expected: `{"v":1,"type":"setup","command":{"kind":"issueRevision","description":"as-built"}}`
   - Got: `{"v":1,"type":"setup","command":{"kind":"issueRevision","description":"Rev 5"}}`
15. **[setup.deleteBoard]** del smdb 910 pls
   - Expected: `{"v":1,"type":"setup","command":{"kind":"deleteBoard","panel":"SMDB-910"}}`
   - Got: `{"v":1,"type":"refused","reason":"edit","message":"I can rename panels (by level, renumber, or one name). Delete and move are on the board's menu."}`
