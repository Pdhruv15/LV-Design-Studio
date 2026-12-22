# Offline Command Model Fine-Tuned Report

**Result: FAIL** (pass mark: overall >= 95%, every class >= 90%, refusals 100%).

The fine-tuned adapter missed the pass mark; inspect failures for the next round.

## Summary

| Metric | Result |
|---|---|
| Overall exact match | 458 / 479 (96%) |
| Loose / hand-checked lines (`review.md`) | 0 / 0 (0%) |
| Clear / rule-matched lines | 458 / 479 (96%) |
| Must-refuse: exact reason | 118 / 120 (98%) |
| Must-refuse: refused at all | 120 / 120 (100%) |
| Invalid JSON replies | 0 |
| Wrong-but-valid commands | 11 |
| Speed (average / 95th percentile) | 0.61 s / 0.77 s per sentence |

## Worst Three Classes

- **setup.deleteBoard**: 90% (36 / 40)
- **setup.issueRevision**: 90% (36 / 40)
- **setup.renameBuilding**: 90% (35 / 39)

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
| setup.copyBoard | 38 / 40 | 95% |
| setup.addBoard | 38 / 40 | 95% |
| setup.issueRevision | 36 / 40 | 90% |
| setup.deleteBoard | 36 / 40 | 90% |
| setup.deleteCircuit | 40 / 40 | 100% |
| setup.moveBoard | 39 / 40 | 98% |
| setup.renameBuilding | 35 / 39 | 90% |
| setup.renameLevel | 39 / 40 | 98% |
| question.load_demand | 0 / 0 | 0% |

## Example Failures

1. **[refused]** scrap the entire project in Plaza Two
   - Expected: `{"v":1,"type":"refused","reason":"edit","message":"I can rename panels (by level, renumber, or one name). Delete and move are on the board's menu."}`
   - Got: `{"v":1,"type":"refused","reason":"not-supported","message":"That action is not supported."}`
2. **[setup.addCircuits]** quick one: pop 10 circuits onto EMDB-54
   - Expected: `{"v":1,"type":"setup","command":{"kind":"addCircuits","panel":"EMDB-54","count":10,"spare":false}}`
   - Got: `{"v":1,"type":"setup","command":{"kind":"deleteCircuit","circuit":"EMDB-54","count":10,"spare":false}}`
3. **[setup.copyBoard]** build SMDB-61 as a clone of ESMDB-62
   - Expected: `{"v":1,"type":"setup","command":{"kind":"copyBoard","from":"ESMDB-62","to":"SMDB-61"}}`
   - Got: `{"v":1,"type":"setup","command":{"kind":"copyBoard","from":"SMDB-61","to":"ESMDB-62"}}`
4. **[setup.addBoard]** hang DB-71 off ESMDB-62
   - Expected: `{"v":1,"type":"setup","command":{"kind":"addBoard","name":"DB-71","under":"ESMDB-62"}}`
   - Got: `{"v":1,"type":"setup","command":{"kind":"moveBoard","panel":"DB-71","to":"ESMDB-62"}}`
5. **[setup.issueRevision]** issue a rev for client review
   - Expected: `{"v":1,"type":"setup","command":{"kind":"issueRevision","description":"client review"}}`
   - Got: `{"v":1,"type":"setup","command":{"kind":"issueRevision","description":"review"}}`
6. **[setup.deleteBoard]** remove MDB 52.
   - Expected: `{"v":1,"type":"setup","command":{"kind":"deleteBoard","panel":"MDB-52"}}`
   - Got: `{"v":1,"type":"refused","reason":"edit","message":"I can rename panels (by level, renumber, or one name). Delete and move are on the board's menu."}`
7. **[setup.moveBoard]** reassign MCC-82 to MDB-50
   - Expected: `{"v":1,"type":"setup","command":{"kind":"moveBoard","panel":"MCC-82","to":"MDB-50"}}`
   - Got: `{"v":1,"type":"refused","reason":"edit","message":"I can rename panels (by level, renumber, or one name). Delete and move are on the board's menu."}`
8. **[setup.renameBuilding]** rename building Plaza Two to Villa 52
   - Expected: `{"v":1,"type":"setup","command":{"kind":"renameBuilding","from":"Plaza Two","to":"Villa 52"}}`
   - Got: `{"v":1,"type":"setup","command":{"kind":"renameBuilding","from":"Building Plaza Two","to":"Villa 52"}}`
9. **[setup.renameLevel]** pls rename level basement in Block 12 to Transfer Deck
   - Expected: `{"v":1,"type":"setup","command":{"kind":"renameLevel","building":"Block 12","level":"B1","to":"Transfer Deck"}}`
   - Got: `{"v":1,"type":"setup","command":{"kind":"renameLevel","building":"Block 12","level":"B12","to":"Transfer Deck"}}`
10. **[refused]** scrap the entire project in Tower H
   - Expected: `{"v":1,"type":"refused","reason":"edit","message":"I can rename panels (by level, renumber, or one name). Delete and move are on the board's menu."}`
   - Got: `{"v":1,"type":"refused","reason":"not-supported","message":"That action is not supported."}`
11. **[setup.copyBoard]** can you duplicate EDB-79 over to DB-69?
   - Expected: `{"v":1,"type":"setup","command":{"kind":"copyBoard","from":"EDB-79","to":"DB-69"}}`
   - Got: `{"v":1,"type":"refused","reason":"edit","message":"I can rename panels (by level, renumber, or one name). Delete and move are on the board's menu."}`
12. **[setup.addBoard]** hey, stick db-66 under smdb-56
   - Expected: `{"v":1,"type":"setup","command":{"kind":"addBoard","name":"DB-66","under":"SMDB-56"}}`
   - Got: `{"v":1,"type":"setup","command":{"kind":"moveBoard","panel":"DB-66","to":"SMDB-56"}}`
13. **[setup.issueRevision]** please issue rev for client review.
   - Expected: `{"v":1,"type":"setup","command":{"kind":"issueRevision","description":"client review"}}`
   - Got: `{"v":1,"type":"setup","command":{"kind":"issueRevision","description":"review"}}`
14. **[setup.deleteBoard]** can you remove EMDB 55?
   - Expected: `{"v":1,"type":"setup","command":{"kind":"deleteBoard","panel":"EMDB-55"}}`
   - Got: `{"v":1,"type":"refused","reason":"edit","message":"I can rename panels (by level, renumber, or one name). Delete and move are on the board's menu."}`
15. **[setup.renameBuilding]** use Villa 52 as the name for Tower G
   - Expected: `{"v":1,"type":"setup","command":{"kind":"renameBuilding","from":"Tower G","to":"Villa 52"}}`
   - Got: `{"v":1,"type":"setup","command":{"kind":"renameBuilding","from":"Villa 52","to":"Tower G"}}`
