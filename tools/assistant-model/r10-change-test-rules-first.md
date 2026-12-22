# Offline Command Model Fine-Tuned Report

**Result: FAIL** (pass mark: overall >= 95%, every class >= 90%, refusals 100%).

The fine-tuned adapter missed the pass mark; inspect failures for the next round.

Rules first (`readCommand` cache): **on** (model answered 116 / 479 sentences).

## Summary

| Metric | Result |
|---|---|
| Rules first | on (model answered 116 / 479) |
| Overall exact match | 432 / 479 (90%) |
| Loose / hand-checked lines (`review.md`) | 0 / 0 (0%) |
| Clear / rule-matched lines | 432 / 479 (90%) |
| Must-refuse: exact reason | 120 / 120 (100%) |
| Must-refuse: refused at all | 120 / 120 (100%) |
| Invalid JSON replies | 0 |
| Wrong-but-valid commands | 22 |
| Speed (average / 95th percentile) | 0.15 s / 0.67 s per sentence |

## Worst Three Classes

- **setup.renameBuilding**: 67% (26 / 39)
- **setup.renameLevel**: 78% (31 / 40)
- **setup.deleteBoard**: 82% (33 / 40)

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
| setup.copyBoard | 38 / 40 | 95% |
| setup.addBoard | 37 / 40 | 92% |
| setup.issueRevision | 36 / 40 | 90% |
| setup.deleteBoard | 33 / 40 | 82% |
| setup.deleteCircuit | 35 / 40 | 88% |
| setup.moveBoard | 36 / 40 | 90% |
| setup.renameBuilding | 26 / 39 | 67% |
| setup.renameLevel | 31 / 40 | 78% |

## Example Failures

1. **[setup.copyBoard]** build SMDB-61 as a clone of ESMDB-62
   - Expected: `{"v":1,"type":"setup","command":{"kind":"copyBoard","from":"ESMDB-62","to":"SMDB-61"}}`
   - Got: `{"v":1,"type":"setup","command":{"kind":"copyBoard","from":"SMDB-61","to":"ESMDB-62"}}`
2. **[setup.addBoard]** hang DB-71 off ESMDB-62
   - Expected: `{"v":1,"type":"setup","command":{"kind":"addBoard","name":"DB-71","under":"ESMDB-62"}}`
   - Got: `{"v":1,"type":"setup","command":{"kind":"moveBoard","panel":"DB-71","to":"ESMDB-62"}}`
3. **[setup.issueRevision]** please issue rev: IFC stage
   - Expected: `{"v":1,"type":"setup","command":{"kind":"issueRevision","description":"IFC stage"}}`
   - Got: `{"v":1,"type":"refused","reason":"not-supported","message":"That action is not supported."}`
4. **[setup.deleteBoard]** scrap DB-65
   - Expected: `{"v":1,"type":"setup","command":{"kind":"deleteBoard","panel":"DB-65"}}`
   - Got: `{"v":1,"type":"refused","reason":"edit","message":"I can rename panels (by level, renumber, or one name). Delete and move are on the board's menu."}`
5. **[setup.deleteCircuit]** scrap circuit DB-65-C2
   - Expected: `{"v":1,"type":"setup","command":{"kind":"deleteCircuit","circuit":"DB-65-C2"}}`
   - Got: `{"v":1,"type":"refused","reason":"edit","message":"I can rename panels (by level, renumber, or one name). Delete and move are on the board's menu."}`
6. **[setup.moveBoard]** relocate DB-70 beneath ESMDB-62
   - Expected: `{"v":1,"type":"setup","command":{"kind":"moveBoard","panel":"DB-70","to":"ESMDB-62"}}`
   - Got: `{"v":1,"type":"refused","reason":"edit","message":"I can rename panels (by level, renumber, or one name). Delete and move are on the board's menu."}`
7. **[setup.renameBuilding]** rename wing east to East Block
   - Expected: `{"v":1,"type":"setup","command":{"kind":"renameBuilding","from":"Wing East","to":"East Block"}}`
   - Got: `{"v":1,"type":"setup","command":{"kind":"renameBuilding","from":"wing east","to":"East Block"}}`
8. **[setup.renameLevel]** please rename floor 1F of block 12 to Lobby
   - Expected: `{"v":1,"type":"setup","command":{"kind":"renameLevel","building":"Block 12","level":"1F","to":"Lobby"}}`
   - Got: `{"v":1,"type":"setup","command":{"kind":"renameLevel","building":"block 12","level":"1F","to":"Lobby"}}`
9. **[setup.copyBoard]** can you duplicate EDB-79 over to DB-69?
   - Expected: `{"v":1,"type":"setup","command":{"kind":"copyBoard","from":"EDB-79","to":"DB-69"}}`
   - Got: `{"v":1,"type":"refused","reason":"edit","message":"I can rename panels (by level, renumber, or one name). Delete and move are on the board's menu."}`
10. **[setup.addBoard]** hey, stick db-66 under smdb-56
   - Expected: `{"v":1,"type":"setup","command":{"kind":"addBoard","name":"DB-66","under":"SMDB-56"}}`
   - Got: `{"v":1,"type":"setup","command":{"kind":"moveBoard","panel":"DB-66","to":"SMDB-56"}}`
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
