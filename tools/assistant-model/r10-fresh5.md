# Offline Command Model Fine-Tuned Report

**Result: FAIL** (pass mark: overall >= 95%, every class >= 90%, refusals 100%).

The fine-tuned adapter missed the pass mark; inspect failures for the next round.

## Summary

| Metric | Result |
|---|---|
| Overall exact match | 156 / 171 (91%) |
| Loose / hand-checked lines (`review.md`) | 0 / 0 (0%) |
| Clear / rule-matched lines | 156 / 171 (91%) |
| Must-refuse: exact reason | 44 / 45 (98%) |
| Must-refuse: refused at all | 44 / 45 (98%) |
| Invalid JSON replies | 0 |
| Wrong-but-valid commands | 9 |
| Speed (average / 95th percentile) | 0.68 s / 0.85 s per sentence |

## Worst Three Classes

- **setup.issueRevision**: 64% (9 / 14)
- **setup.renameBuilding**: 79% (11 / 14)
- **setup.deleteBoard**: 86% (12 / 14)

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
| refused | 44 / 45 | 98% |
| setup.addCircuits | 14 / 14 | 100% |
| setup.copyBoard | 14 / 14 | 100% |
| setup.addBoard | 13 / 14 | 93% |
| setup.issueRevision | 9 / 14 | 64% |
| setup.deleteBoard | 12 / 14 | 86% |
| setup.deleteCircuit | 14 / 14 | 100% |
| setup.moveBoard | 13 / 14 | 93% |
| setup.renameBuilding | 11 / 14 | 79% |
| setup.renameLevel | 12 / 14 | 86% |

## Example Failures

1. **[refused]** delete the project
   - Expected: `{"v":1,"type":"refused","reason":"edit","message":"I can rename panels (by level, renumber, or one name). Delete and move are on the board's menu."}`
   - Got: `{"v":1,"type":"setup","command":{"kind":"deleteProject","panel":"MDB"}}`
2. **[setup.addBoard]** hey we need DB-96 hanging off SMDB-93
   - Expected: `{"v":1,"type":"setup","command":{"kind":"addBoard","name":"DB-96","under":"SMDB-93"}}`
   - Got: `{"v":1,"type":"setup","command":{"kind":"moveBoard","panel":"DB-96","to":"SMDB-93"}}`
3. **[setup.issueRevision]** issue rev C
   - Expected: `{"v":1,"type":"setup","command":{"kind":"issueRevision","description":"Rev C"}}`
   - Got: `{"v":1,"type":"setup","command":{"kind":"issueRevision","description":"C"}}`
4. **[setup.deleteBoard]** bin the db 93 board
   - Expected: `{"v":1,"type":"setup","command":{"kind":"deleteBoard","panel":"DB-93"}}`
   - Got: `{"v":1,"type":"refused","reason":"edit","message":"I can rename panels (by level, renumber, or one name). Delete and move are on the board's menu."}`
5. **[setup.moveBoard]** reassign emcc 90 under emdb 95
   - Expected: `{"v":1,"type":"setup","command":{"kind":"moveBoard","panel":"EMCC-90","to":"EMDB-95"}}`
   - Got: `{"v":1,"type":"refused","reason":"edit","message":"I can rename panels (by level, renumber, or one name). Delete and move are on the board's menu."}`
6. **[setup.renameBuilding]** hey call Annex 7 Annex 8 from now on
   - Expected: `{"v":1,"type":"setup","command":{"kind":"renameBuilding","from":"Annex 7","to":"Annex 8"}}`
   - Got: `{"v":1,"type":"setup","command":{"kind":"rename","mode":"one","from":"Annex 7","to":"Annex 8"}}`
7. **[setup.renameLevel]** hey change 2F in Block 21 to Offices
   - Expected: `{"v":1,"type":"setup","command":{"kind":"renameLevel","building":"Block 21","level":"2F","to":"Offices"}}`
   - Got: `{"v":1,"type":"refused","reason":"edit","message":"I can rename panels (by level, renumber, or one name). Delete and move are on the board's menu."}`
8. **[setup.issueRevision]** quick one: freeze and issue for permit
   - Expected: `{"v":1,"type":"setup","command":{"kind":"issueRevision","description":"for permit"}}`
   - Got: `{"v":1,"type":"setup","command":{"kind":"issueRevision","description":"permit"}}`
9. **[setup.deleteBoard]** chuck emcc 94 out of the project
   - Expected: `{"v":1,"type":"setup","command":{"kind":"deleteBoard","panel":"EMCC-94"}}`
   - Got: `{"v":1,"type":"setup","command":{"kind":"projectDetails","number":"EMCC-094","name":"out of the project"}}`
10. **[setup.renameBuilding]** remane block 21 into block 22
   - Expected: `{"v":1,"type":"setup","command":{"kind":"renameBuilding","from":"Block 21","to":"Block 22"}}`
   - Got: `{"v":1,"type":"setup","command":{"kind":"moveBoard","panel":"BLOCK-21","to":"BLOCK-22"}}`
11. **[setup.renameLevel]** remane lvl 3F of Tower M to Mechanical
   - Expected: `{"v":1,"type":"setup","command":{"kind":"renameLevel","building":"Tower M","level":"3F","to":"Mechanical"}}`
   - Got: `{"v":1,"type":"refused","reason":"edit","message":"I can rename panels (by level, renumber, or one name). Delete and move are on the board's menu."}`
12. **[setup.issueRevision]** can you publish rev E right now
   - Expected: `{"v":1,"type":"setup","command":{"kind":"issueRevision","description":"Rev E"}}`
   - Got: `{"v":1,"type":"setup","command":{"kind":"issueRevision","description":"rev E"}}`
13. **[setup.renameBuilding]** swap building label Block 21 for Annex 8
   - Expected: `{"v":1,"type":"setup","command":{"kind":"renameBuilding","from":"Block 21","to":"Annex 8"}}`
   - Got: `{"v":1,"type":"refused","reason":"edit","message":"I can rename panels (by level, renumber, or one name). Delete and move are on the board's menu."}`
14. **[setup.issueRevision]** lock in rev 02 for site coordination
   - Expected: `{"v":1,"type":"setup","command":{"kind":"issueRevision","description":"rev 02 for site coordination"}}`
   - Got: `{"v":1,"type":"setup","command":{"kind":"issueRevision","description":"site coordination"}}`
15. **[setup.issueRevision]** let us issue for procurement today
   - Expected: `{"v":1,"type":"setup","command":{"kind":"issueRevision","description":"for procurement"}}`
   - Got: `{"v":1,"type":"setup","command":{"kind":"issueRevision","description":"procurement today"}}`
