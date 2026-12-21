# Offline Command Model Fine-Tuned Report

**Result: FAIL** (pass mark: overall >= 95%, every class >= 90%, refusals 100%).

The fine-tuned adapter missed the pass mark; inspect failures for the next round.

Rules first (`readCommand` cache): **on** (model answered 116 / 479 sentences).

## Summary

| Metric | Result |
|---|---|
| Rules first | on (model answered 116 / 479) |
| Overall exact match | 416 / 479 (87%) |
| Loose / hand-checked lines (`review.md`) | 0 / 0 (0%) |
| Clear / rule-matched lines | 416 / 479 (87%) |
| Must-refuse: exact reason | 120 / 120 (100%) |
| Must-refuse: refused at all | 120 / 120 (100%) |
| Invalid JSON replies | 0 |
| Wrong-but-valid commands | 30 |
| Speed (average / 95th percentile) | 0.18 s / 0.82 s per sentence |

## Worst Three Classes

- **setup.renameBuilding**: 69% (27 / 39)
- **setup.renameLevel**: 72% (29 / 40)
- **setup.deleteBoard**: 75% (30 / 40)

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
| setup.copyBoard | 39 / 40 | 98% |
| setup.addBoard | 36 / 40 | 90% |
| setup.issueRevision | 36 / 40 | 90% |
| setup.deleteBoard | 30 / 40 | 75% |
| setup.deleteCircuit | 30 / 40 | 75% |
| setup.moveBoard | 30 / 40 | 75% |
| setup.renameBuilding | 27 / 39 | 69% |
| setup.renameLevel | 29 / 40 | 72% |

## Example Failures

1. **[setup.addCircuits]** quick one: pop 10 circuits onto EMDB-54
   - Expected: `{"v":1,"type":"setup","command":{"kind":"addCircuits","panel":"EMDB-54","count":10,"spare":false}}`
   - Got: `{"v":1,"type":"setup","command":{"kind":"copyBoard","from":"EMDB-54","to":"EMDB-54"}}`
2. **[setup.copyBoard]** can you duplicate EDB-79 over to DB-69?
   - Expected: `{"v":1,"type":"setup","command":{"kind":"copyBoard","from":"EDB-79","to":"DB-69"}}`
   - Got: `{"v":1,"type":"refused","reason":"edit","message":"I can rename panels (by level, renumber, or one name). Delete and move are on the board's menu."}`
3. **[setup.addBoard]** hang DB-71 off ESMDB-62
   - Expected: `{"v":1,"type":"setup","command":{"kind":"addBoard","name":"DB-71","under":"ESMDB-62"}}`
   - Got: `{"v":1,"type":"setup","command":{"kind":"moveBoard","panel":"DB-71","to":"ESMDB-62"}}`
4. **[setup.issueRevision]** please issue rev: IFC stage
   - Expected: `{"v":1,"type":"setup","command":{"kind":"issueRevision","description":"IFC stage"}}`
   - Got: `{"v":1,"type":"refused","reason":"not-supported","message":"That action is not supported."}`
5. **[setup.deleteBoard]** scrap DB-65
   - Expected: `{"v":1,"type":"setup","command":{"kind":"deleteBoard","panel":"DB-65"}}`
   - Got: `{"v":1,"type":"refused","reason":"edit","message":"I can rename panels (by level, renumber, or one name). Delete and move are on the board's menu."}`
6. **[setup.deleteCircuit]** scrap circuit DB-65-C2
   - Expected: `{"v":1,"type":"setup","command":{"kind":"deleteCircuit","circuit":"DB-65-C2"}}`
   - Got: `{"v":1,"type":"refused","reason":"edit","message":"I can rename panels (by level, renumber, or one name). Delete and move are on the board's menu."}`
7. **[setup.moveBoard]** relocate DB-70 beneath ESMDB-62
   - Expected: `{"v":1,"type":"setup","command":{"kind":"moveBoard","panel":"DB-70","to":"ESMDB-62"}}`
   - Got: `{"v":1,"type":"refused","reason":"edit","message":"I can rename panels (by level, renumber, or one name). Delete and move are on the board's menu."}`
8. **[setup.renameBuilding]** rename wing east to East Block
   - Expected: `{"v":1,"type":"setup","command":{"kind":"renameBuilding","from":"Wing East","to":"East Block"}}`
   - Got: `{"v":1,"type":"setup","command":{"kind":"renameBuilding","from":"wing east","to":"East Block"}}`
9. **[setup.renameLevel]** please rename floor 1F of block 12 to Lobby
   - Expected: `{"v":1,"type":"setup","command":{"kind":"renameLevel","building":"Block 12","level":"1F","to":"Lobby"}}`
   - Got: `{"v":1,"type":"setup","command":{"kind":"renameLevel","building":"block 12","level":"1F","to":"Lobby"}}`
10. **[setup.addBoard]** pls drop in DB 75 fed from SMDB 59
   - Expected: `{"v":1,"type":"setup","command":{"kind":"addBoard","name":"DB-75","under":"SMDB-59"}}`
   - Got: `{"v":1,"type":"refused","reason":"engineering-value","message":"I don't choose ratings, cable sizes, breakers or loads. Enter them on the board or circuit."}`
11. **[setup.issueRevision]** stamp a revision for IFC stage
   - Expected: `{"v":1,"type":"setup","command":{"kind":"issueRevision","description":"IFC stage"}}`
   - Got: `{"v":1,"type":"refused","reason":"not-supported","message":"That action is not supported."}`
12. **[setup.deleteBoard]** drop board MCC-85
   - Expected: `{"v":1,"type":"setup","command":{"kind":"deleteBoard","panel":"MCC-85"}}`
   - Got: `{"v":1,"type":"refused","reason":"edit","message":"I can rename panels (by level, renumber, or one name). Delete and move are on the board's menu."}`
13. **[setup.deleteCircuit]** drop circuit EDB-80-C2
   - Expected: `{"v":1,"type":"setup","command":{"kind":"deleteCircuit","circuit":"EDB-80-C2"}}`
   - Got: `{"v":1,"type":"refused","reason":"edit","message":"I can rename panels (by level, renumber, or one name). Delete and move are on the board's menu."}`
14. **[setup.moveBoard]** shift DB-75 over to ESMDB-63
   - Expected: `{"v":1,"type":"setup","command":{"kind":"moveBoard","panel":"DB-75","to":"ESMDB-63"}}`
   - Got: `{"v":1,"type":"refused","reason":"edit","message":"I can rename panels (by level, renumber, or one name). Delete and move are on the board's menu."}`
15. **[setup.renameBuilding]** please rename tower g to Villa 52
   - Expected: `{"v":1,"type":"setup","command":{"kind":"renameBuilding","from":"Tower G","to":"Villa 52"}}`
   - Got: `{"v":1,"type":"setup","command":{"kind":"renameBuilding","from":"tower g","to":"Villa 52"}}`
