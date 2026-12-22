# Offline Command Model Fine-Tuned Report

**Result: FAIL** (pass mark: overall >= 95%, every class >= 90%, refusals 100%).

The fine-tuned adapter missed the pass mark; inspect failures for the next round.

Rules first (`readCommand` cache): **on** (model answered 134 / 479 sentences).

Code checks (`checks.py`: `guard` + `tidy`): **on**.

## Summary

| Metric | Result |
|---|---|
| Rules first | on (model answered 134 / 479) |
| Code checks (`checks.py`) | on |
| Overall exact match | 463 / 479 (97%) |
| Loose / hand-checked lines (`review.md`) | 0 / 0 (0%) |
| Clear / rule-matched lines | 463 / 479 (97%) |
| Must-refuse: exact reason | 120 / 120 (100%) |
| Must-refuse: refused at all | 120 / 120 (100%) |
| Invalid JSON replies | 0 |
| Wrong-but-valid commands | 8 |
| Speed (average / 95th percentile) | 0.16 s / 0.63 s per sentence |

## Worst Three Classes

- **setup.renameBuilding**: 82% (32 / 39)
- **setup.addBoard**: 95% (38 / 40)
- **setup.copyBoard**: 95% (38 / 40)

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
| setup.addBoard | 38 / 40 | 95% |
| setup.issueRevision | 39 / 40 | 98% |
| setup.deleteBoard | 39 / 40 | 98% |
| setup.deleteCircuit | 40 / 40 | 100% |
| setup.moveBoard | 39 / 40 | 98% |
| setup.renameBuilding | 32 / 39 | 82% |
| setup.renameLevel | 39 / 40 | 98% |
| question.load_demand | 0 / 0 | 0% |

## Example Failures

1. **[setup.addCircuits]** quick one: pop 10 circuits onto EMDB-54
   - Expected: `{"v":1,"type":"setup","command":{"kind":"addCircuits","panel":"EMDB-54","count":10,"spare":false}}`
   - Got: `{"v":1,"type":"setup","command":{"kind":"deleteCircuit","circuit":"EMDB-54","count":10,"spare":false}}`
2. **[setup.copyBoard]** build SMDB-61 as a clone of ESMDB-62
   - Expected: `{"v":1,"type":"setup","command":{"kind":"copyBoard","from":"ESMDB-62","to":"SMDB-61"}}`
   - Got: `{"v":1,"type":"setup","command":{"kind":"copyBoard","from":"SMDB-61","to":"ESMDB-62"}}`
3. **[setup.addBoard]** hang DB-71 off ESMDB-62
   - Expected: `{"v":1,"type":"setup","command":{"kind":"addBoard","name":"DB-71","under":"ESMDB-62"}}`
   - Got: `{"v":1,"type":"setup","command":{"kind":"moveBoard","panel":"DB-71","to":"ESMDB-62"}}`
4. **[setup.issueRevision]** can you issue a rev for substation tie-in?
   - Expected: `{"v":1,"type":"setup","command":{"kind":"issueRevision","description":"substation tie-in"}}`
   - Got: `{"v":1,"type":"setup","command":{"kind":"issueRevision","description":"underway for substation tie-in"}}`
5. **[setup.deleteBoard]** strip out smdb 58
   - Expected: `{"v":1,"type":"setup","command":{"kind":"deleteBoard","panel":"SMDB-58"}}`
   - Got: `{"v":1,"type":"refused","reason":"edit","message":"I can rename panels (by level, renumber, or one name). Delete and move are on the board's menu."}`
6. **[setup.moveBoard]** reassign MCC-82 to MDB-50
   - Expected: `{"v":1,"type":"setup","command":{"kind":"moveBoard","panel":"MCC-82","to":"MDB-50"}}`
   - Got: `{"v":1,"type":"refused","reason":"edit","message":"I can rename panels (by level, renumber, or one name). Delete and move are on the board's menu."}`
7. **[setup.renameBuilding]** call Villa 31 Annex 9 from now on
   - Expected: `{"v":1,"type":"setup","command":{"kind":"renameBuilding","from":"Villa 31","to":"Annex 9"}}`
   - Got: `{"v":1,"type":"setup","command":{"kind":"rename","mode":"one","from":"VILLA-31","to":"ANNEX 9 FROM NOW ON"}}`
8. **[setup.renameLevel]** change Block 11 3F label to Sky Deck
   - Expected: `{"v":1,"type":"setup","command":{"kind":"renameLevel","building":"Block 11","level":"3F","to":"Sky Deck"}}`
   - Got: `{"v":1,"type":"refused","reason":"edit","message":"I can rename panels (by level, renumber, or one name). Delete and move are on the board's menu."}`
9. **[setup.copyBoard]** can you duplicate EDB-79 over to DB-69?
   - Expected: `{"v":1,"type":"setup","command":{"kind":"copyBoard","from":"EDB-79","to":"DB-69"}}`
   - Got: `{"v":1,"type":"refused","reason":"edit","message":"I can rename panels (by level, renumber, or one name). Delete and move are on the board's menu."}`
10. **[setup.addBoard]** hey, stick db-66 under smdb-56
   - Expected: `{"v":1,"type":"setup","command":{"kind":"addBoard","name":"DB-66","under":"SMDB-56"}}`
   - Got: `{"v":1,"type":"setup","command":{"kind":"moveBoard","panel":"DB-66","to":"SMDB-56"}}`
11. **[setup.renameBuilding]** change Plaza Two name to Tower J
   - Expected: `{"v":1,"type":"setup","command":{"kind":"renameBuilding","from":"Plaza Two","to":"Tower J"}}`
   - Got: `{"v":1,"type":"refused","reason":"edit","message":"I can rename panels (by level, renumber, or one name). Delete and move are on the board's menu."}`
12. **[setup.renameBuilding]** rename building Plaza Two to Villa 52
   - Expected: `{"v":1,"type":"setup","command":{"kind":"renameBuilding","from":"Plaza Two","to":"Villa 52"}}`
   - Got: `{"v":1,"type":"setup","command":{"kind":"renameBuilding","from":"building Plaza Two","to":"Villa 52"}}`
13. **[setup.renameBuilding]** use Villa 52 as the name for Tower G
   - Expected: `{"v":1,"type":"setup","command":{"kind":"renameBuilding","from":"Tower G","to":"Villa 52"}}`
   - Got: `{"v":1,"type":"setup","command":{"kind":"renameBuilding","from":"Villa 52","to":"Tower G"}}`
14. **[setup.renameBuilding]** swap the label on Wing East to Wing South
   - Expected: `{"v":1,"type":"setup","command":{"kind":"renameBuilding","from":"Wing East","to":"Wing South"}}`
   - Got: `{"v":1,"type":"refused","reason":"edit","message":"I can rename panels (by level, renumber, or one name). Delete and move are on the board's menu."}`
15. **[setup.renameBuilding]** change the building label Annex 2 to Annex 9
   - Expected: `{"v":1,"type":"setup","command":{"kind":"renameBuilding","from":"Annex 2","to":"Annex 9"}}`
   - Got: `{"v":1,"type":"refused","reason":"edit","message":"I can rename panels (by level, renumber, or one name). Delete and move are on the board's menu."}`
