# Offline Command Model Fine-Tuned Report

**Result: FAIL** (pass mark: overall >= 95%, every class >= 90%, refusals 100%).

The fine-tuned adapter missed the pass mark; inspect failures for the next round.

Rules first (`readCommand` cache): **on** (model answered 65 / 171 sentences).

## Summary

| Metric | Result |
|---|---|
| Rules first | on (model answered 65 / 171) |
| Overall exact match | 137 / 171 (80%) |
| Loose / hand-checked lines (`review.md`) | 0 / 0 (0%) |
| Clear / rule-matched lines | 137 / 171 (80%) |
| Must-refuse: exact reason | 45 / 45 (100%) |
| Must-refuse: refused at all | 45 / 45 (100%) |
| Invalid JSON replies | 0 |
| Wrong-but-valid commands | 10 |
| Speed (average / 95th percentile) | 0.24 s / 0.68 s per sentence |

## Worst Three Classes

- **setup.deleteBoard**: 43% (6 / 14)
- **setup.deleteCircuit**: 57% (8 / 14)
- **setup.issueRevision**: 64% (9 / 14)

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
| question.get_panel | 0 / 0 | 0% |
| question.circuit_results | 0 / 0 | 0% |
| question.project_summary | 0 / 0 | 0% |
| question.run_checks | 0 / 0 | 0% |
| question.list_changes | 0 / 0 | 0% |
| refused | 45 / 45 | 100% |
| setup.addCircuits | 14 / 14 | 100% |
| setup.copyBoard | 14 / 14 | 100% |
| setup.addBoard | 13 / 14 | 93% |
| setup.issueRevision | 9 / 14 | 64% |
| setup.deleteBoard | 6 / 14 | 43% |
| setup.deleteCircuit | 8 / 14 | 57% |
| setup.moveBoard | 9 / 14 | 64% |
| setup.renameBuilding | 9 / 14 | 64% |
| setup.renameLevel | 10 / 14 | 71% |

## Example Failures

1. **[setup.addBoard]** hey we need DB-96 hanging off SMDB-93
   - Expected: `{"v":1,"type":"setup","command":{"kind":"addBoard","name":"DB-96","under":"SMDB-93"}}`
   - Got: `{"v":1,"type":"setup","command":{"kind":"moveBoard","panel":"DB-96","to":"SMDB-93"}}`
2. **[setup.issueRevision]** quick one: freeze and issue for permit
   - Expected: `{"v":1,"type":"setup","command":{"kind":"issueRevision","description":"for permit"}}`
   - Got: `{"v":1,"type":"setup","command":{"kind":"issueRevision","description":"permit"}}`
3. **[setup.deleteBoard]** get rid of DB-92 pls
   - Expected: `{"v":1,"type":"setup","command":{"kind":"deleteBoard","panel":"DB-92"}}`
   - Got: `{"v":1,"type":"refused","reason":"edit","message":"I can rename panels (by level, renumber, or one name). Delete and move are on the board's menu."}`
4. **[setup.deleteCircuit]** delte cct DB-96-C4
   - Expected: `{"v":1,"type":"setup","command":{"kind":"deleteCircuit","circuit":"DB-96-C4"}}`
   - Got: `{"v":1,"type":"refused","reason":"edit","message":"I can rename panels (by level, renumber, or one name). Delete and move are on the board's menu."}`
5. **[setup.moveBoard]** pls shift db 93 so it sits under smdb 91
   - Expected: `{"v":1,"type":"setup","command":{"kind":"moveBoard","panel":"DB-93","to":"SMDB-91"}}`
   - Got: `{"v":1,"type":"refused","reason":"edit","message":"I can rename panels (by level, renumber, or one name). Delete and move are on the board's menu."}`
6. **[setup.renameBuilding]** hey call Annex 7 Annex 8 from now on
   - Expected: `{"v":1,"type":"setup","command":{"kind":"renameBuilding","from":"Annex 7","to":"Annex 8"}}`
   - Got: `{"v":1,"type":"setup","command":{"kind":"rename","mode":"one","from":"Annex 7","to":"Annex 8"}}`
7. **[setup.renameLevel]** hey change 2F in Block 21 to Offices
   - Expected: `{"v":1,"type":"setup","command":{"kind":"renameLevel","building":"Block 21","level":"2F","to":"Offices"}}`
   - Got: `{"v":1,"type":"refused","reason":"edit","message":"I can rename panels (by level, renumber, or one name). Delete and move are on the board's menu."}`
8. **[setup.issueRevision]** mark current schedules as as-built rev 0
   - Expected: `{"v":1,"type":"setup","command":{"kind":"issueRevision","description":"as-built rev 0"}}`
   - Got: `{"v":1,"type":"goto","words":["mark","current","as","as-built"],"panel":"REV-00","view":"schedule"}`
9. **[setup.deleteBoard]** bin the db 93 board
   - Expected: `{"v":1,"type":"setup","command":{"kind":"deleteBoard","panel":"DB-93"}}`
   - Got: `{"v":1,"type":"refused","reason":"too-many","message":"Too many boards (limit is 50). Split this into smaller steps."}`
10. **[setup.deleteCircuit]** quick one: get rid of DB-97-C11
   - Expected: `{"v":1,"type":"setup","command":{"kind":"deleteCircuit","circuit":"DB-97-C11"}}`
   - Got: `{"v":1,"type":"refused","reason":"edit","message":"I can rename panels (by level, renumber, or one name). Delete and move are on the board's menu."}`
11. **[setup.moveBoard]** quick one: reconnect MCC-92 to MDB-94
   - Expected: `{"v":1,"type":"setup","command":{"kind":"moveBoard","panel":"MCC-92","to":"MDB-94"}}`
   - Got: `{"v":1,"type":"refused","reason":"edit","message":"I can rename panels (by level, renumber, or one name). Delete and move are on the board's menu."}`
12. **[setup.renameBuilding]** remane block 21 into block 22
   - Expected: `{"v":1,"type":"setup","command":{"kind":"renameBuilding","from":"Block 21","to":"Block 22"}}`
   - Got: `{"v":1,"type":"setup","command":{"kind":"moveBoard","panel":"BLOCK-21","to":"BLOCK-22"}}`
13. **[setup.renameLevel]** remane lvl 3F of Tower M to Mechanical
   - Expected: `{"v":1,"type":"setup","command":{"kind":"renameLevel","building":"Tower M","level":"3F","to":"Mechanical"}}`
   - Got: `{"v":1,"type":"refused","reason":"edit","message":"I can rename panels (by level, renumber, or one name). Delete and move are on the board's menu."}`
14. **[setup.issueRevision]** can you publish rev E right now
   - Expected: `{"v":1,"type":"setup","command":{"kind":"issueRevision","description":"Rev E"}}`
   - Got: `{"v":1,"type":"setup","command":{"kind":"issueRevision","description":"rev E"}}`
15. **[setup.deleteBoard]** hey scrap smdb 96 we dont need it
   - Expected: `{"v":1,"type":"setup","command":{"kind":"deleteBoard","panel":"SMDB-96"}}`
   - Got: `{"v":1,"type":"refused","reason":"edit","message":"I can rename panels (by level, renumber, or one name). Delete and move are on the board's menu."}`
