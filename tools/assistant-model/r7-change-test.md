# Offline Command Model Fine-Tuned Report

**Result: FAIL** (pass mark: overall >= 95%, every class >= 90%, refusals 100%).

The fine-tuned adapter missed the pass mark; inspect failures for the next round.

## Summary

| Metric | Result |
|---|---|
| Overall exact match | 431 / 479 (90%) |
| Loose / hand-checked lines (`review.md`) | 0 / 0 (0%) |
| Clear / rule-matched lines | 431 / 479 (90%) |
| Must-refuse: exact reason | 114 / 120 (95%) |
| Must-refuse: refused at all | 116 / 120 (97%) |
| Invalid JSON replies | 0 |
| Wrong-but-valid commands | 28 |
| Speed (average / 95th percentile) | 0.65 s / 0.81 s per sentence |

## Worst Three Classes

- **setup.deleteBoard**: 80% (32 / 40)
- **setup.addBoard**: 82% (33 / 40)
- **setup.deleteCircuit**: 82% (33 / 40)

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
| setup.addCircuits | 37 / 40 | 92% |
| setup.copyBoard | 38 / 40 | 95% |
| setup.addBoard | 33 / 40 | 82% |
| setup.issueRevision | 35 / 40 | 88% |
| setup.deleteBoard | 32 / 40 | 80% |
| setup.deleteCircuit | 33 / 40 | 82% |
| setup.moveBoard | 37 / 40 | 92% |
| setup.renameBuilding | 37 / 39 | 95% |
| setup.renameLevel | 35 / 40 | 88% |

## Example Failures

1. **[refused]** add DB-73 under SMDB-56 on 4C x 16 cable
   - Expected: `{"v":1,"type":"refused","reason":"engineering-value","message":"I don't choose ratings, cable sizes, breakers or loads. Enter them on the board or circuit."}`
   - Got: `{"kind":"addBoard","name":"DB-73","under":"SMDB-56","floors":{"list":["4F","5F","6F","7F","8F","9F","10F","11F","12F","13F","14F","15F","16F"]}}`
2. **[setup.addCircuits]** add eight ways in DB 74
   - Expected: `{"v":1,"type":"setup","command":{"kind":"addCircuits","panel":"DB-74","count":8,"spare":false}}`
   - Got: `{"v":1,"type":"setup","command":{"kind":"addCircuits","panel":"DB-07","count":8,"spare":false}}`
3. **[setup.copyBoard]** mirror DB 74 as DB 69
   - Expected: `{"v":1,"type":"setup","command":{"kind":"copyBoard","from":"DB-74","to":"DB-69"}}`
   - Got: `{"v":1,"type":"setup","command":{"kind":"copyBoard","from":"DB-074","to":"DB-69"}}`
4. **[setup.addBoard]** please create EMCC-86 fed by MDB-51.
   - Expected: `{"v":1,"type":"setup","command":{"kind":"addBoard","name":"EMCC-86","under":"MDB-51"}}`
   - Got: `{"v":1,"type":"setup","command":{"kind":"moveBoard","panel":"EMCC-86","to":"MDB-51"}}`
5. **[setup.issueRevision]** issue a rev for client review
   - Expected: `{"v":1,"type":"setup","command":{"kind":"issueRevision","description":"client review"}}`
   - Got: `{"v":1,"type":"setup","command":{"kind":"issueRevision","description":"owner review"}}`
6. **[setup.deleteBoard]** remove MDB 52.
   - Expected: `{"v":1,"type":"setup","command":{"kind":"deleteBoard","panel":"MDB-52"}}`
   - Got: `{"v":1,"type":"refused","reason":"edit","message":"I can rename panels (by level, renumber, or one name). Delete and move are on the board's menu."}`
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
11. **[refused]** delete Tower G
   - Expected: `{"v":1,"type":"refused","reason":"edit","message":"I can rename panels (by level, renumber, or one name). Delete and move are on the board's menu."}`
   - Got: `{"v":1,"type":"setup","command":{"kind":"deleteBoard","panel":"Tower G"}}`
12. **[setup.addCircuits]** quick one: pop 10 circuits onto EMDB-54
   - Expected: `{"v":1,"type":"setup","command":{"kind":"addCircuits","panel":"EMDB-54","count":10,"spare":false}}`
   - Got: `{"v":1,"type":"setup","command":{"kind":"deleteCircuit","circuit":"EMDB-54","count":10,"spare":false}}`
13. **[setup.copyBoard]** quick one: mirror SMDB-59 to SMDB-56
   - Expected: `{"v":1,"type":"setup","command":{"kind":"copyBoard","from":"SMDB-59","to":"SMDB-56"}}`
   - Got: `{"v":1,"type":"refused","reason":"edit","message":"I can rename panels (by level, renumber, or one name). Delete and move are on the board's menu."}`
14. **[setup.addBoard]** hang DB-71 off ESMDB-62
   - Expected: `{"v":1,"type":"setup","command":{"kind":"addBoard","name":"DB-71","under":"ESMDB-62"}}`
   - Got: `{"v":1,"type":"setup","command":{"kind":"moveBoard","panel":"DB-71","to":"ESMDB-62"}}`
15. **[setup.issueRevision]** please issue rev for client review.
   - Expected: `{"v":1,"type":"setup","command":{"kind":"issueRevision","description":"client review"}}`
   - Got: `{"v":1,"type":"setup","command":{"kind":"issueRevision","description":"owner review"}}`
