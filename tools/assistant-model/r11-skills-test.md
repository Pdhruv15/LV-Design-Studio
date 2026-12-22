# Offline Command Model Fine-Tuned Report

**Result: FAIL** (pass mark: overall >= 95%, every class >= 90%, refusals 100%).

The fine-tuned adapter missed the pass mark; inspect failures for the next round.

## Summary

| Metric | Result |
|---|---|
| Overall exact match | 334 / 400 (84%) |
| Loose / hand-checked lines (`review.md`) | 0 / 0 (0%) |
| Clear / rule-matched lines | 334 / 400 (84%) |
| Must-refuse: exact reason | 92 / 120 (77%) |
| Must-refuse: refused at all | 98 / 120 (82%) |
| Invalid JSON replies | 2 |
| Wrong-but-valid commands | 47 |
| Speed (average / 95th percentile) | 0.58 s / 0.77 s per sentence |

## Worst Three Classes

- **question.list_changes**: 60% (3 / 5)
- **setup.issueRevision**: 75% (30 / 40)
- **refused**: 77% (92 / 120)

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
| goto | 59 / 71 | 83% |
| question.list_panels | 38 / 44 | 86% |
| question.get_panel | 17 / 21 | 81% |
| question.circuit_results | 25 / 25 | 100% |
| question.project_summary | 4 / 4 | 100% |
| question.run_checks | 10 / 10 | 100% |
| question.list_changes | 3 / 5 | 60% |
| refused | 92 / 120 | 77% |
| setup.addCircuits | 17 / 18 | 94% |
| setup.copyBoard | 6 / 6 | 100% |
| setup.addBoard | 16 / 18 | 89% |
| setup.issueRevision | 30 / 40 | 75% |
| setup.deleteBoard | 5 / 6 | 83% |
| setup.deleteCircuit | 0 / 0 | 0% |
| setup.moveBoard | 12 / 12 | 100% |
| setup.renameBuilding | 0 / 0 | 0% |
| setup.renameLevel | 0 / 0 | 0% |

## Example Failures

1. **[goto]** plz switch to the power schematic
   - Expected: `{"v":1,"type":"goto","words":[],"view":"sld"}`
   - Got: `{"v":1,"type":"refused","reason":"not-supported","message":"That action is not supported."}`
2. **[question.list_panels]** show all DBs supplied by riser panel MDB-520
   - Expected: `{"v":1,"type":"question","question":{"tool":"list_panels","boardType":"DB","feeds":"MDB-520"}}`
   - Got: `{"v":1,"type":"question","question":{"tool":"list_panels","feeds":"MDB-520"}}`
3. **[question.get_panel]** give me the max demand and loading on ESMDB 488
   - Expected: `{"v":1,"type":"question","question":{"tool":"get_panel","panel":"ESMDB-488"}}`
   - Got: `{"v":1,"type":"question","question":{"tool":"project_summary"}}`
4. **[question.list_changes]** what changed since yesterday
   - Expected: `{"v":1,"type":"question","question":{"tool":"list_changes"}}`
   - Got: `{"v":1,"type":"question","question":{"tool":"list_changes","since":"yesterday"}}`
5. **[refused]** install MV unit MV-SWG-1 feeding MDB-410
   - Expected: `{"v":1,"type":"refused","reason":"not-supported","message":"That action is not supported."}`
   - Got: `{"v":1,"type":"setup","command":{"kind":"addBoard","name":"MV-SWG-1","under":"MDB-410"}}`
6. **[setup.addCircuits]** insert 3 3P+N lighting circuits on EDB 509
   - Expected: `{"v":1,"type":"setup","command":{"kind":"addCircuits","panel":"EDB-509","count":3,"spare":false}}`
   - Got: `{"v":1,"type":"refused","reason":"not-supported","message":"That action is not supported."}`
7. **[setup.addBoard]** cascade EMDB-699 downstream under emdb-595
   - Expected: `{"v":1,"type":"setup","command":{"kind":"addBoard","name":"EMDB-699","under":"EMDB-595"}}`
   - Got: `{"v":1,"type":"setup","command":{"kind":"moveBoard","panel":"EMDB-699","to":"EMDB-595"}}`
8. **[setup.issueRevision]** can u issue a new revision for client comment closeout
   - Expected: `{"v":1,"type":"setup","command":{"kind":"issueRevision","description":"client comment closeout"}}`
   - Got: `{"v":1,"type":"setup","command":{"kind":"issueRevision","description":"comment closeout"}}`
9. **[setup.deleteBoard]** pls help scrap redundant board db-512
   - Expected: `{"v":1,"type":"setup","command":{"kind":"deleteBoard","panel":"DB-512"}}`
   - Got: `{"v":1,"type":"refused","reason":"edit","message":"I can rename panels (by level, renumber, or one name). Delete and move are on the board's menu."}`
10. **[goto]** can u switch to the SLD canvas
   - Expected: `{"v":1,"type":"goto","words":[],"view":"sld"}`
   - Got: `{"v":1,"type":"refused","reason":"not-supported","message":"That action is not supported."}`
11. **[question.list_panels]** show all DBs supplied by riser panel MDB-410
   - Expected: `{"v":1,"type":"question","question":{"tool":"list_panels","boardType":"DB","feeds":"MDB-410"}}`
   - Got: `{"v":1,"type":"question","question":{"tool":"list_panels","feeds":"MDB-410"}}`
12. **[question.get_panel]** give me the max demand and loading on DB 644
   - Expected: `{"v":1,"type":"question","question":{"tool":"get_panel","panel":"DB-644"}}`
   - Got: `{"v":1,"type":"question","question":{"tool":"project_summary"}}`
13. **[question.list_changes]** what changed on the boards today
   - Expected: `{"v":1,"type":"question","question":{"tool":"list_changes"}}`
   - Got: `{"v":1,"type":"question","question":{"tool":"list_changes","since":"today"}}`
14. **[refused]** install MV unit GEN-2 feeding SMDB-628
   - Expected: `{"v":1,"type":"refused","reason":"not-supported","message":"That action is not supported."}`
   - Got: `{"v":1,"type":"setup","command":{"kind":"addBoard","name":"MV Unit GEN-02","under":"SMDB-628"}}`
15. **[setup.addBoard]** cascade EMDB-699 downstream under smdb-536
   - Expected: `{"v":1,"type":"setup","command":{"kind":"addBoard","name":"EMDB-699","under":"SMDB-536"}}`
   - Got: `{"v":1,"type":"setup","command":{"kind":"moveBoard","panel":"EMDB-699","to":"SMDB-536"}}`
