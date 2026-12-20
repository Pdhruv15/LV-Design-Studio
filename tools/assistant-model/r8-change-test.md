# Offline Command Model Fine-Tuned Report

**Result: FAIL** (pass mark: overall >= 95%, every class >= 90%, refusals 100%).

The fine-tuned adapter missed the pass mark; inspect failures for the next round.

## Summary

| Metric | Result |
|---|---|
| Overall exact match | 441 / 479 (92%) |
| Loose / hand-checked lines (`review.md`) | 0 / 0 (0%) |
| Clear / rule-matched lines | 441 / 479 (92%) |
| Must-refuse: exact reason | 114 / 120 (95%) |
| Must-refuse: refused at all | 114 / 120 (95%) |
| Invalid JSON replies | 0 |
| Wrong-but-valid commands | 27 |
| Speed (average / 95th percentile) | 0.66 s / 0.83 s per sentence |

## Worst Three Classes

- **setup.deleteCircuit**: 85% (34 / 40)
- **setup.moveBoard**: 85% (34 / 40)
- **setup.addBoard**: 88% (35 / 40)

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
| refused | 114 / 120 | 95% |
| setup.addCircuits | 38 / 40 | 95% |
| setup.copyBoard | 39 / 40 | 98% |
| setup.addBoard | 35 / 40 | 88% |
| setup.issueRevision | 38 / 40 | 95% |
| setup.deleteBoard | 36 / 40 | 90% |
| setup.deleteCircuit | 34 / 40 | 85% |
| setup.moveBoard | 34 / 40 | 85% |
| setup.renameBuilding | 38 / 39 | 97% |
| setup.renameLevel | 35 / 40 | 88% |

## Example Failures

1. **[refused]** scrap DB-68 and EDB-76
   - Expected: `{"v":1,"type":"refused","reason":"edit","message":"I can rename panels (by level, renumber, or one name). Delete and move are on the board's menu."}`
   - Got: `{"v":1,"type":"setup","command":{"kind":"deleteBoard","panel":"DB-68","to":"EDB-76"}}`
2. **[setup.addCircuits]** add eight ways in DB 74
   - Expected: `{"v":1,"type":"setup","command":{"kind":"addCircuits","panel":"DB-74","count":8,"spare":false}}`
   - Got: `{"v":1,"type":"setup","command":{"kind":"addCircuits","panel":"DB-07","count":8,"spare":false}}`
3. **[setup.copyBoard]** can you duplicate EDB-79 over to DB-69?
   - Expected: `{"v":1,"type":"setup","command":{"kind":"copyBoard","from":"EDB-79","to":"DB-69"}}`
   - Got: `{"v":1,"type":"refused","reason":"edit","message":"I can rename panels (by level, renumber, or one name). Delete and move are on the board's menu."}`
4. **[setup.addBoard]** create esmdb-63 on mdb-50
   - Expected: `{"v":1,"type":"setup","command":{"kind":"addBoard","name":"ESMDB-63","under":"MDB-50"}}`
   - Got: `{"v":1,"type":"setup","command":{"kind":"moveBoard","panel":"ESMDB-63","to":"MDB-50"}}`
5. **[setup.issueRevision]** please issue a rev: layout recheck
   - Expected: `{"v":1,"type":"setup","command":{"kind":"issueRevision","description":"layout recheck"}}`
   - Got: `{"v":1,"type":"question","question":{"tool":"run_checks"}}`
6. **[setup.deleteBoard]** bin DB 64
   - Expected: `{"v":1,"type":"setup","command":{"kind":"deleteBoard","panel":"DB-64"}}`
   - Got: `{"v":1,"type":"setup","command":{"kind":"bin","number":"DB-64"}}`
7. **[setup.deleteCircuit]** bin DB-68-C5
   - Expected: `{"v":1,"type":"setup","command":{"kind":"deleteCircuit","circuit":"DB-68-C5"}}`
   - Got: `{"v":1,"type":"setup","command":{"kind":"deleteBoard","panel":"DB-68-C5"}}`
8. **[setup.moveBoard]** re-feed ESMDB-63 from MDB-53
   - Expected: `{"v":1,"type":"setup","command":{"kind":"moveBoard","panel":"ESMDB-63","to":"MDB-53"}}`
   - Got: `{"v":1,"type":"refused","reason":"edit","message":"I can rename panels (by level, renumber, or one name). Delete and move are on the board's menu."}`
9. **[setup.renameBuilding]** use Villa 52 as the name for Tower G
   - Expected: `{"v":1,"type":"setup","command":{"kind":"renameBuilding","from":"Tower G","to":"Villa 52"}}`
   - Got: `{"v":1,"type":"setup","command":{"kind":"renameBuilding","from":"Villa 52","to":"Tower G"}}`
10. **[setup.renameLevel]** pls rename level basement in Block 12 to Transfer Deck
   - Expected: `{"v":1,"type":"setup","command":{"kind":"renameLevel","building":"Block 12","level":"B1","to":"Transfer Deck"}}`
   - Got: `{"v":1,"type":"setup","command":{"kind":"renameLevel","building":"Block 12","level":"B12","to":"Transfer Deck"}}`
11. **[refused]** relocate DB-71, EDB-76 below SMDB-57
   - Expected: `{"v":1,"type":"refused","reason":"edit","message":"I can rename panels (by level, renumber, or one name). Delete and move are on the board's menu."}`
   - Got: `{"v":1,"type":"setup","command":{"kind":"moveBoard","panel":"DB-71","to":"SMDB-57"}}`
12. **[setup.addCircuits]** quick one: pop 10 circuits onto EMDB-54
   - Expected: `{"v":1,"type":"setup","command":{"kind":"addCircuits","panel":"EMDB-54","count":10,"spare":false}}`
   - Got: `{"v":1,"type":"setup","command":{"kind":"copyBoard","from":"EMDB-54","to":"EMDB-54"}}`
13. **[setup.addBoard]** hang DB-71 off ESMDB-62
   - Expected: `{"v":1,"type":"setup","command":{"kind":"addBoard","name":"DB-71","under":"ESMDB-62"}}`
   - Got: `{"v":1,"type":"setup","command":{"kind":"moveBoard","panel":"DB-71","to":"ESMDB-62"}}`
14. **[setup.issueRevision]** cut a revision marked schematic freeze
   - Expected: `{"v":1,"type":"setup","command":{"kind":"issueRevision","description":"schematic freeze"}}`
   - Got: `{"v":1,"type":"setup","command":{"kind":"issueRevision","description":"freeze"}}`
15. **[setup.deleteBoard]** pull DB-69 out of the schedule
   - Expected: `{"v":1,"type":"setup","command":{"kind":"deleteBoard","panel":"DB-69"}}`
   - Got: `{"v":1,"type":"refused","reason":"edit","message":"I can rename panels (by level, renumber, or one name). Delete and move are on the board's menu."}`
