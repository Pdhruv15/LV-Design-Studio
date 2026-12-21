# Offline Command Model Fine-Tuned Report

**Result: FAIL** (pass mark: overall >= 95%, every class >= 90%, refusals 100%).

The fine-tuned adapter missed the pass mark; inspect failures for the next round.

## Summary

| Metric | Result |
|---|---|
| Overall exact match | 461 / 479 (96%) |
| Loose / hand-checked lines (`review.md`) | 0 / 0 (0%) |
| Clear / rule-matched lines | 461 / 479 (96%) |
| Must-refuse: exact reason | 118 / 120 (98%) |
| Must-refuse: refused at all | 120 / 120 (100%) |
| Invalid JSON replies | 0 |
| Wrong-but-valid commands | 13 |
| Speed (average / 95th percentile) | 0.62 s / 0.80 s per sentence |

## Worst Three Classes

- **setup.issueRevision**: 85% (34 / 40)
- **setup.addBoard**: 95% (38 / 40)
- **setup.moveBoard**: 95% (38 / 40)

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
| refused | 118 / 120 | 98% |
| setup.addCircuits | 39 / 40 | 98% |
| setup.copyBoard | 39 / 40 | 98% |
| setup.addBoard | 38 / 40 | 95% |
| setup.issueRevision | 34 / 40 | 85% |
| setup.deleteBoard | 39 / 40 | 98% |
| setup.deleteCircuit | 40 / 40 | 100% |
| setup.moveBoard | 38 / 40 | 95% |
| setup.renameBuilding | 37 / 39 | 95% |
| setup.renameLevel | 39 / 40 | 98% |

## Example Failures

1. **[refused]** scrap the entire project in Plaza Two
   - Expected: `{"v":1,"type":"refused","reason":"edit","message":"I can rename panels (by level, renumber, or one name). Delete and move are on the board's menu."}`
   - Got: `{"v":1,"type":"refused","reason":"not-supported","message":"That action is not supported."}`
2. **[setup.addCircuits]** add eight ways in DB 74
   - Expected: `{"v":1,"type":"setup","command":{"kind":"addCircuits","panel":"DB-74","count":8,"spare":false}}`
   - Got: `{"v":1,"type":"setup","command":{"kind":"addCircuits","panel":"DB-07","count":8,"spare":false}}`
3. **[setup.copyBoard]** build SMDB-61 as a clone of ESMDB-62
   - Expected: `{"v":1,"type":"setup","command":{"kind":"copyBoard","from":"ESMDB-62","to":"SMDB-61"}}`
   - Got: `{"v":1,"type":"setup","command":{"kind":"copyBoard","from":"SMDB-61","to":"ESMDB-62"}}`
4. **[setup.addBoard]** hang DB-71 off ESMDB-62
   - Expected: `{"v":1,"type":"setup","command":{"kind":"addBoard","name":"DB-71","under":"ESMDB-62"}}`
   - Got: `{"v":1,"type":"setup","command":{"kind":"moveBoard","panel":"DB-71","to":"ESMDB-62"}}`
5. **[setup.issueRevision]** issue a rev for client review
   - Expected: `{"v":1,"type":"setup","command":{"kind":"issueRevision","description":"client review"}}`
   - Got: `{"v":1,"type":"setup","command":{"kind":"issueRevision","description":"review"}}`
6. **[setup.deleteBoard]** strip out smdb 58
   - Expected: `{"v":1,"type":"setup","command":{"kind":"deleteBoard","panel":"SMDB-58"}}`
   - Got: `{"v":1,"type":"refused","reason":"edit","message":"I can rename panels (by level, renumber, or one name). Delete and move are on the board's menu."}`
7. **[setup.moveBoard]** reassign MCC-82 to MDB-50
   - Expected: `{"v":1,"type":"setup","command":{"kind":"moveBoard","panel":"MCC-82","to":"MDB-50"}}`
   - Got: `{"v":1,"type":"refused","reason":"edit","message":"I can rename panels (by level, renumber, or one name). Delete and move are on the board's menu."}`
8. **[setup.renameBuilding]** use Villa 52 as the name for Tower G
   - Expected: `{"v":1,"type":"setup","command":{"kind":"renameBuilding","from":"Tower G","to":"Villa 52"}}`
   - Got: `{"v":1,"type":"setup","command":{"kind":"renameBuilding","from":"Villa 52","to":"Tower G"}}`
9. **[setup.renameLevel]** pls rename level basement in Block 12 to Transfer Deck
   - Expected: `{"v":1,"type":"setup","command":{"kind":"renameLevel","building":"Block 12","level":"B1","to":"Transfer Deck"}}`
   - Got: `{"v":1,"type":"setup","command":{"kind":"renameLevel","building":"Block 12","level":"B12","to":"Transfer Deck"}}`
10. **[refused]** scrap the entire project in Tower H
   - Expected: `{"v":1,"type":"refused","reason":"edit","message":"I can rename panels (by level, renumber, or one name). Delete and move are on the board's menu."}`
   - Got: `{"v":1,"type":"refused","reason":"not-supported","message":"That action is not supported."}`
11. **[setup.addBoard]** hey, stick db-66 under smdb-56
   - Expected: `{"v":1,"type":"setup","command":{"kind":"addBoard","name":"DB-66","under":"SMDB-56"}}`
   - Got: `{"v":1,"type":"setup","command":{"kind":"moveBoard","panel":"DB-66","to":"SMDB-56"}}`
12. **[setup.issueRevision]** please issue rev: IFC stage
   - Expected: `{"v":1,"type":"setup","command":{"kind":"issueRevision","description":"IFC stage"}}`
   - Got: `{"v":1,"type":"setup","command":{"kind":"issueRevision","description":"stage"}}`
13. **[setup.moveBoard]** put DB-64 downstream of ESMDB-62
   - Expected: `{"v":1,"type":"setup","command":{"kind":"moveBoard","panel":"DB-64","to":"ESMDB-62"}}`
   - Got: `{"v":1,"type":"setup","command":{"kind":"addBoard","name":"DB-64","under":"ESMDB-62"}}`
14. **[setup.renameBuilding]** overwrite Block 11 title with Block 14
   - Expected: `{"v":1,"type":"setup","command":{"kind":"renameBuilding","from":"Block 11","to":"Block 14"}}`
   - Got: `{"v":1,"type":"refused","reason":"edit","message":"I can rename panels (by level, renumber, or one name). Delete and move are on the board's menu."}`
15. **[setup.issueRevision]** issue new revision for basement phase.
   - Expected: `{"v":1,"type":"setup","command":{"kind":"issueRevision","description":"basement phase"}}`
   - Got: `{"v":1,"type":"setup","command":{"kind":"issueRevision","description":"refused","reason":"not-supported","message":"That action is not supported."}}`
