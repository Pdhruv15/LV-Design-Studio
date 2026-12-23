# Offline Command Model Fine-Tuned Report

**Result: FAIL** (pass mark: overall >= 95%, every class >= 90%, refusals 100%).

The fine-tuned adapter missed the pass mark; inspect failures for the next round.

Rules first (`readCommand` cache): **on** (model answered 117 / 479 sentences).

Code checks (`checks.py`: `guard` + `tidy`): **on**.

## Summary

| Metric | Result |
|---|---|
| Rules first | on (model answered 117 / 479) |
| Code checks (`checks.py`) | on |
| Overall exact match | 460 / 479 (96%) |
| Loose / hand-checked lines (`review.md`) | 0 / 0 (0%) |
| Clear / rule-matched lines | 460 / 479 (96%) |
| Must-refuse: exact reason | 120 / 120 (100%) |
| Must-refuse: refused at all | 120 / 120 (100%) |
| Invalid JSON replies | 0 |
| Wrong-but-valid commands | 8 |
| Speed (average / 95th percentile) | 0.18 s / 1.00 s per sentence |

## Worst Three Classes

- **setup.renameBuilding**: 82% (32 / 39)
- **setup.addBoard**: 90% (36 / 40)
- **setup.copyBoard**: 90% (36 / 40)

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
| setup.addCircuits | 40 / 40 | 100% |
| setup.copyBoard | 36 / 40 | 90% |
| setup.addBoard | 36 / 40 | 90% |
| setup.issueRevision | 40 / 40 | 100% |
| setup.deleteBoard | 40 / 40 | 100% |
| setup.deleteCircuit | 40 / 40 | 100% |
| setup.moveBoard | 37 / 40 | 92% |
| setup.renameBuilding | 32 / 39 | 82% |
| setup.renameLevel | 39 / 40 | 98% |
| question.load_demand | 0 / 0 | 0% |

## Example Failures

1. **[setup.copyBoard]** build SMDB-61 as a clone of ESMDB-62
   - Expected: `{"v":1,"type":"setup","command":{"kind":"copyBoard","from":"ESMDB-62","to":"SMDB-61"}}`
   - Got: `{"v":1,"type":"setup","command":{"kind":"copyBoard","from":"SMDB-61","to":"ESMDB-62"}}`
2. **[setup.addBoard]** hang DB-71 off ESMDB-62
   - Expected: `{"v":1,"type":"setup","command":{"kind":"addBoard","name":"DB-71","under":"ESMDB-62"}}`
   - Got: `{"v":1,"type":"setup","command":{"kind":"moveBoard","panel":"DB-71","to":"ESMDB-62"}}`
3. **[setup.moveBoard]** put DB-64 downstream of ESMDB-62
   - Expected: `{"v":1,"type":"setup","command":{"kind":"moveBoard","panel":"DB-64","to":"ESMDB-62"}}`
   - Got: `{"v":1,"type":"setup","command":{"kind":"addBoard","name":"DB-64","under":"ESMDB-62"}}`
4. **[setup.renameBuilding]** call Villa 31 Annex 9 from now on
   - Expected: `{"v":1,"type":"setup","command":{"kind":"renameBuilding","from":"Villa 31","to":"Annex 9"}}`
   - Got: `{"v":1,"type":"setup","command":{"kind":"rename","mode":"one","from":"VILLA-31","to":"ANNEX 9 FROM NOW ON"}}`
5. **[setup.renameLevel]** change Block 11 3F label to Sky Deck
   - Expected: `{"v":1,"type":"setup","command":{"kind":"renameLevel","building":"Block 11","level":"3F","to":"Sky Deck"}}`
   - Got: `{"v":1,"type":"refused","reason":"edit","message":"I can rename panels (by level, renumber, or one name). Delete and move are on the board's menu."}`
6. **[setup.copyBoard]** can you duplicate EDB-79 over to DB-69?
   - Expected: `{"v":1,"type":"setup","command":{"kind":"copyBoard","from":"EDB-79","to":"DB-69"}}`
   - Got: `{"v":1,"type":"refused","reason":"edit","message":"I can rename panels (by level, renumber, or one name). Delete and move are on the board's menu."}`
7. **[setup.addBoard]** pls drop in DB 75 fed from SMDB 59
   - Expected: `{"v":1,"type":"setup","command":{"kind":"addBoard","name":"DB-75","under":"SMDB-59"}}`
   - Got: `{"v":1,"type":"refused","reason":"edit","message":"I can rename panels (by level, renumber, or one name). Delete and move are on the board's menu."}`
8. **[setup.moveBoard]** hook edb 78 up to esmdb 62
   - Expected: `{"v":1,"type":"setup","command":{"kind":"moveBoard","panel":"EDB-78","to":"ESMDB-62"}}`
   - Got: `{"v":1,"type":"setup","command":{"kind":"addBoard","name":"EDB-78","under":"ESMDB-62"}}`
9. **[setup.renameBuilding]** change Plaza Two name to Tower J
   - Expected: `{"v":1,"type":"setup","command":{"kind":"renameBuilding","from":"Plaza Two","to":"Tower J"}}`
   - Got: `{"v":1,"type":"refused","reason":"edit","message":"I can rename panels (by level, renumber, or one name). Delete and move are on the board's menu."}`
10. **[setup.copyBoard]** hey, copy MCC-84 and call the new one EDB-80
   - Expected: `{"v":1,"type":"setup","command":{"kind":"copyBoard","from":"MCC-84","to":"EDB-80"}}`
   - Got: `{"v":1,"type":"refused","reason":"not-supported","message":"Panel names can only use letters, digits, spaces, -, _ and ."}`
11. **[setup.addBoard]** hey, stick db-66 under smdb-56
   - Expected: `{"v":1,"type":"setup","command":{"kind":"addBoard","name":"DB-66","under":"SMDB-56"}}`
   - Got: `{"v":1,"type":"setup","command":{"kind":"moveBoard","panel":"DB-66","to":"SMDB-56"}}`
12. **[setup.moveBoard]** relocat ESMDB-62 under EMDB-55
   - Expected: `{"v":1,"type":"setup","command":{"kind":"moveBoard","panel":"ESMDB-62","to":"EMDB-55"}}`
   - Got: `{"v":1,"type":"refused","reason":"edit","message":"I can rename panels (by level, renumber, or one name). Delete and move are on the board's menu."}`
13. **[setup.renameBuilding]** rename building Plaza Two to Villa 52
   - Expected: `{"v":1,"type":"setup","command":{"kind":"renameBuilding","from":"Plaza Two","to":"Villa 52"}}`
   - Got: `{"v":1,"type":"setup","command":{"kind":"renameBuilding","from":"building Plaza Two","to":"Villa 52"}}`
14. **[setup.copyBoard]** use DB-67 as a template for DB-72
   - Expected: `{"v":1,"type":"setup","command":{"kind":"copyBoard","from":"DB-67","to":"DB-72"}}`
   - Got: `{"v":1,"type":"refused","reason":"not-supported","message":"That action is not supported."}`
15. **[setup.addBoard]** park db 75 underneath smdb 57
   - Expected: `{"v":1,"type":"setup","command":{"kind":"addBoard","name":"DB-75","under":"SMDB-57"}}`
   - Got: `{"v":1,"type":"refused","reason":"edit","message":"I can rename panels (by level, renumber, or one name). Delete and move are on the board's menu."}`
