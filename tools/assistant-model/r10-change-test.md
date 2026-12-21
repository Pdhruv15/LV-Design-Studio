# Offline Command Model Fine-Tuned Report

**Result: FAIL** (pass mark: overall >= 95%, every class >= 90%, refusals 100%).

The fine-tuned adapter missed the pass mark; inspect failures for the next round.

## Summary

| Metric | Result |
|---|---|
| Overall exact match | 459 / 479 (96%) |
| Loose / hand-checked lines (`review.md`) | 0 / 0 (0%) |
| Clear / rule-matched lines | 459 / 479 (96%) |
| Must-refuse: exact reason | 120 / 120 (100%) |
| Must-refuse: refused at all | 120 / 120 (100%) |
| Invalid JSON replies | 0 |
| Wrong-but-valid commands | 16 |
| Speed (average / 95th percentile) | 0.66 s / 0.83 s per sentence |

## Worst Three Classes

- **setup.issueRevision**: 88% (35 / 40)
- **setup.renameBuilding**: 90% (35 / 39)
- **setup.addBoard**: 92% (37 / 40)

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
| refused | 120 / 120 | 100% |
| setup.addCircuits | 39 / 40 | 98% |
| setup.copyBoard | 38 / 40 | 95% |
| setup.addBoard | 37 / 40 | 92% |
| setup.issueRevision | 35 / 40 | 88% |
| setup.deleteBoard | 39 / 40 | 98% |
| setup.deleteCircuit | 40 / 40 | 100% |
| setup.moveBoard | 39 / 40 | 98% |
| setup.renameBuilding | 35 / 39 | 90% |
| setup.renameLevel | 37 / 40 | 92% |

## Example Failures

1. **[setup.addCircuits]** add eight ways in DB 74
   - Expected: `{"v":1,"type":"setup","command":{"kind":"addCircuits","panel":"DB-74","count":8,"spare":false}}`
   - Got: `{"v":1,"type":"setup","command":{"kind":"addCircuits","panel":"DB-07","count":8,"spare":false}}`
2. **[setup.copyBoard]** build SMDB-61 as a clone of ESMDB-62
   - Expected: `{"v":1,"type":"setup","command":{"kind":"copyBoard","from":"ESMDB-62","to":"SMDB-61"}}`
   - Got: `{"v":1,"type":"setup","command":{"kind":"copyBoard","from":"SMDB-61","to":"ESMDB-62"}}`
3. **[setup.addBoard]** hang DB-71 off ESMDB-62
   - Expected: `{"v":1,"type":"setup","command":{"kind":"addBoard","name":"DB-71","under":"ESMDB-62"}}`
   - Got: `{"v":1,"type":"setup","command":{"kind":"moveBoard","panel":"DB-71","to":"ESMDB-62"}}`
4. **[setup.issueRevision]** issue a rev for client review
   - Expected: `{"v":1,"type":"setup","command":{"kind":"issueRevision","description":"client review"}}`
   - Got: `{"v":1,"type":"setup","command":{"kind":"issueRevision","description":"for review"}}`
5. **[setup.deleteBoard]** strip out smdb 58
   - Expected: `{"v":1,"type":"setup","command":{"kind":"deleteBoard","panel":"SMDB-58"}}`
   - Got: `{"v":1,"type":"refused","reason":"edit","message":"I can rename panels (by level, renumber, or one name). Delete and move are on the board's menu."}`
6. **[setup.moveBoard]** reassign MCC-82 to MDB-50
   - Expected: `{"v":1,"type":"setup","command":{"kind":"moveBoard","panel":"MCC-82","to":"MDB-50"}}`
   - Got: `{"v":1,"type":"refused","reason":"edit","message":"I can rename panels (by level, renumber, or one name). Delete and move are on the board's menu."}`
7. **[setup.renameBuilding]** re-title Block 12 to Block 14
   - Expected: `{"v":1,"type":"setup","command":{"kind":"renameBuilding","from":"Block 12","to":"Block 14"}}`
   - Got: `{"v":1,"type":"setup","command":{"kind":"renameBuilding","from":"Block 12","to":"Block 4"}}`
8. **[setup.renameLevel]** pls rename level basement in Block 12 to Transfer Deck
   - Expected: `{"v":1,"type":"setup","command":{"kind":"renameLevel","building":"Block 12","level":"B1","to":"Transfer Deck"}}`
   - Got: `{"v":1,"type":"setup","command":{"kind":"renameLevel","building":"Block 12","level":"B12","to":"Transfer Deck"}}`
9. **[setup.copyBoard]** can you duplicate EDB-79 over to DB-69?
   - Expected: `{"v":1,"type":"setup","command":{"kind":"copyBoard","from":"EDB-79","to":"DB-69"}}`
   - Got: `{"v":1,"type":"refused","reason":"edit","message":"I can rename panels (by level, renumber, or one name). Delete and move are on the board's menu."}`
10. **[setup.addBoard]** hey, stick db-66 under smdb-56
   - Expected: `{"v":1,"type":"setup","command":{"kind":"addBoard","name":"DB-66","under":"SMDB-56"}}`
   - Got: `{"v":1,"type":"setup","command":{"kind":"moveBoard","panel":"DB-66","to":"SMDB-56"}}`
11. **[setup.issueRevision]** please issue rev for client review.
   - Expected: `{"v":1,"type":"setup","command":{"kind":"issueRevision","description":"client review"}}`
   - Got: `{"v":1,"type":"setup","command":{"kind":"issueRevision","description":"for review"}}`
12. **[setup.renameBuilding]** use Villa 52 as the name for Tower G
   - Expected: `{"v":1,"type":"setup","command":{"kind":"renameBuilding","from":"Tower G","to":"Villa 52"}}`
   - Got: `{"v":1,"type":"setup","command":{"kind":"renameBuilding","from":"Villa 52","to":"Tower G"}}`
13. **[setup.renameLevel]** rename level first on Block 11 to Podium Deck
   - Expected: `{"v":1,"type":"setup","command":{"kind":"renameLevel","building":"Block 11","level":"1F","to":"Podium Deck"}}`
   - Got: `{"v":1,"type":"setup","command":{"kind":"renameLevel","building":"Block 11","level":"11F","to":"Podium Deck"}}`
14. **[setup.addBoard]** park db 75 underneath smdb 57
   - Expected: `{"v":1,"type":"setup","command":{"kind":"addBoard","name":"DB-75","under":"SMDB-57"}}`
   - Got: `{"v":1,"type":"refused","reason":"too-many","message":"Too many boards (limit is 50). Split this into smaller steps."}`
15. **[setup.issueRevision]** please issue new rev: client review.
   - Expected: `{"v":1,"type":"setup","command":{"kind":"issueRevision","description":"client review"}}`
   - Got: `{"v":1,"type":"setup","command":{"kind":"issueRevision","description":"new review"}}`
