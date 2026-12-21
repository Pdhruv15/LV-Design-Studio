# Offline Command Model Fine-Tuned Report

**Result: FAIL** (pass mark: overall >= 95%, every class >= 90%, refusals 100%).

The fine-tuned adapter missed the pass mark; inspect failures for the next round.

## Summary

| Metric | Result |
|---|---|
| Overall exact match | 452 / 479 (94%) |
| Loose / hand-checked lines (`review.md`) | 0 / 0 (0%) |
| Clear / rule-matched lines | 452 / 479 (94%) |
| Must-refuse: exact reason | 112 / 120 (93%) |
| Must-refuse: refused at all | 113 / 120 (94%) |
| Invalid JSON replies | 0 |
| Wrong-but-valid commands | 16 |
| Speed (average / 95th percentile) | 0.66 s / 0.83 s per sentence |

## Worst Three Classes

- **setup.deleteBoard**: 88% (35 / 40)
- **setup.addBoard**: 92% (37 / 40)
- **setup.copyBoard**: 92% (37 / 40)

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
| refused | 112 / 120 | 93% |
| setup.addCircuits | 38 / 40 | 95% |
| setup.copyBoard | 37 / 40 | 92% |
| setup.addBoard | 37 / 40 | 92% |
| setup.issueRevision | 37 / 40 | 92% |
| setup.deleteBoard | 35 / 40 | 88% |
| setup.deleteCircuit | 40 / 40 | 100% |
| setup.moveBoard | 39 / 40 | 98% |
| setup.renameBuilding | 37 / 39 | 95% |
| setup.renameLevel | 40 / 40 | 100% |

## Example Failures

1. **[refused]** relocate DB-71, EDB-76 below SMDB-57
   - Expected: `{"v":1,"type":"refused","reason":"edit","message":"I can rename panels (by level, renumber, or one name). Delete and move are on the board's menu."}`
   - Got: `{"v":1,"type":"setup","command":{"kind":"moveBoard","panel":"DB-71","to":"SMDB-57"}}`
2. **[setup.addCircuits]** add eight ways in DB 74
   - Expected: `{"v":1,"type":"setup","command":{"kind":"addCircuits","panel":"DB-74","count":8,"spare":false}}`
   - Got: `{"v":1,"type":"setup","command":{"kind":"addCircuits","panel":"DB-07","count":8,"spare":false}}`
3. **[setup.copyBoard]** mirror DB 74 as DB 69
   - Expected: `{"v":1,"type":"setup","command":{"kind":"copyBoard","from":"DB-74","to":"DB-69"}}`
   - Got: `{"v":1,"type":"setup","command":{"kind":"copyBoard","from":"DB-074","to":"DB-69"}}`
4. **[setup.addBoard]** hang DB-71 off ESMDB-62
   - Expected: `{"v":1,"type":"setup","command":{"kind":"addBoard","name":"DB-71","under":"ESMDB-62"}}`
   - Got: `{"v":1,"type":"setup","command":{"kind":"moveBoard","panel":"DB-71","to":"ESMDB-62"}}`
5. **[setup.issueRevision]** issue a rev for client review
   - Expected: `{"v":1,"type":"setup","command":{"kind":"issueRevision","description":"client review"}}`
   - Got: `{"v":1,"type":"setup","command":{"kind":"issueRevision","description":"not-supported"}}`
6. **[setup.deleteBoard]** remove MDB 52.
   - Expected: `{"v":1,"type":"setup","command":{"kind":"deleteBoard","panel":"MDB-52"}}`
   - Got: `{"v":1,"type":"refused","reason":"edit","message":"I can rename panels (by level, renumber, or one name). Delete and move are on the board's menu."}`
7. **[setup.moveBoard]** hang DB 74 under ESMDB 62 instead
   - Expected: `{"v":1,"type":"setup","command":{"kind":"moveBoard","panel":"DB-74","to":"ESMDB-62"}}`
   - Got: `{"v":1,"type":"setup","command":{"kind":"moveBoard","panel":"DB-074","to":"ESMDB-62"}}`
8. **[setup.renameBuilding]** use Villa 52 as the name for Tower G
   - Expected: `{"v":1,"type":"setup","command":{"kind":"renameBuilding","from":"Tower G","to":"Villa 52"}}`
   - Got: `{"v":1,"type":"setup","command":{"kind":"renameBuilding","from":"Villa 52","to":"Tower G"}}`
9. **[refused]** shift DB-67 and EDB-78 onto SMDB-57
   - Expected: `{"v":1,"type":"refused","reason":"edit","message":"I can rename panels (by level, renumber, or one name). Delete and move are on the board's menu."}`
   - Got: `{"v":1,"type":"setup","command":{"kind":"moveBoard","panel":"DB-67","to":"SMDB-57"}}`
10. **[setup.addCircuits]** add 12 new spares in db 74
   - Expected: `{"v":1,"type":"setup","command":{"kind":"addCircuits","panel":"DB-74","count":12,"spare":true}}`
   - Got: `{"v":1,"type":"setup","command":{"kind":"addCircuits","panel":"DB-074","count":12,"spare":true}}`
11. **[setup.copyBoard]** build SMDB-61 as a clone of ESMDB-62
   - Expected: `{"v":1,"type":"setup","command":{"kind":"copyBoard","from":"ESMDB-62","to":"SMDB-61"}}`
   - Got: `{"v":1,"type":"setup","command":{"kind":"copyBoard","from":"SMDB-61","to":"ESMDB-62"}}`
12. **[setup.addBoard]** hey, stick db-66 under smdb-56
   - Expected: `{"v":1,"type":"setup","command":{"kind":"addBoard","name":"DB-66","under":"SMDB-56"}}`
   - Got: `{"v":1,"type":"setup","command":{"kind":"moveBoard","panel":"DB-66","to":"SMDB-56"}}`
13. **[setup.issueRevision]** please issue rev for client review.
   - Expected: `{"v":1,"type":"setup","command":{"kind":"issueRevision","description":"client review"}}`
   - Got: `{"v":1,"type":"setup","command":{"kind":"issueRevision","description":"owner review"}}`
14. **[setup.deleteBoard]** bin DB 64
   - Expected: `{"v":1,"type":"setup","command":{"kind":"deleteBoard","panel":"DB-64"}}`
   - Got: `{"v":1,"type":"refused","reason":"too-many","message":"Too many boards (limit is 50). Split this into smaller steps."}`
15. **[setup.renameBuilding]** overwrite Block 11 title with Block 14
   - Expected: `{"v":1,"type":"setup","command":{"kind":"renameBuilding","from":"Block 11","to":"Block 14"}}`
   - Got: `{"v":1,"type":"refused","reason":"not-supported","message":"That action is not supported."}`
