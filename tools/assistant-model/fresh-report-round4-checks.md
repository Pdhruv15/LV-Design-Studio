# Offline Command Model Fine-Tuned Report

**Result: FAIL** (pass mark: overall >= 95%, every class >= 90%, refusals 100%).

The fine-tuned adapter missed the pass mark; inspect failures for the next round.

Code checks (`checks.py`: `guard` + `tidy`): **on**.

## Summary

| Metric | Result |
|---|---|
| Code checks (`checks.py`) | on |
| Overall exact match | 213 / 225 (95%) |
| Loose / hand-checked lines (`review.md`) | 0 / 0 (0%) |
| Clear / rule-matched lines | 213 / 225 (95%) |
| Must-refuse: exact reason | 13 / 15 (87%) |
| Must-refuse: refused at all | 13 / 15 (87%) |
| Invalid JSON replies | 0 |
| Wrong-but-valid commands | 8 |
| Speed (average / 95th percentile) | 0.53 s / 0.81 s per sentence |

## Worst Three Classes

- **setup.rename.one**: 73% (11 / 15)
- **refused**: 87% (13 / 15)
- **setup.boards**: 87% (13 / 15)

## Score by Class

| Class | Exact / Total | Score |
|---|---|---|
| setup.projectDetails | 15 / 15 | 100% |
| setup.building | 14 / 15 | 93% |
| setup.boards | 13 / 15 | 87% |
| setup.jobFolder | 15 / 15 | 100% |
| setup.rename.byLevel | 14 / 15 | 93% |
| setup.rename.number | 14 / 15 | 93% |
| setup.rename.one | 11 / 15 | 73% |
| goto | 15 / 15 | 100% |
| question.list_panels | 15 / 15 | 100% |
| question.get_panel | 15 / 15 | 100% |
| question.circuit_results | 15 / 15 | 100% |
| question.project_summary | 15 / 15 | 100% |
| question.run_checks | 14 / 15 | 93% |
| question.list_changes | 15 / 15 | 100% |
| refused | 13 / 15 | 87% |

## Example Failures

1. **[setup.building]** Building Core B2 B1 GF 1F 2F RF
   - Expected: `{"v":1,"type":"setup","command":{"kind":"building","name":"Building Core","levels":["B2","B1","GF","1F","2F","RF"]}}`
   - Got: `{"v":1,"type":"setup","command":{"kind":"building","name":"Building Core B2","levels":["B1","GF","1F","2F","RF"]}}`
2. **[setup.boards]** 1 EMDB feeding 2 ESMDBs and 1 EMCC
   - Expected: `{"v":1,"type":"setup","command":{"kind":"boards","groups":[{"type":"EMDB","count":1,"basis":"total"},{"type":"ESMDB","count":2,"basis":"total","under":"EMDB"},{"type":"EMCC","count":1,"basis":"total"}]}}`
   - Got: `{"v":1,"type":"setup","command":{"kind":"boards","groups":[{"type":"EMDB","count":1,"basis":"total"},{"type":"ESMDB","count":2,"basis":"total","under":"EMDB"},{"type":"EMCC","count":1,"basis":"total","under":"EMDB"}]}}`
3. **[setup.rename.byLevel]** Name the boards by floor
   - Expected: `{"v":1,"type":"setup","command":{"kind":"rename","mode":"byLevel"}}`
   - Got: `{"v":1,"type":"setup","command":{"kind":"rename","mode":"byLevel","types":["DB"]}}`
4. **[setup.rename.number]** numbr MCCs frm 3
   - Expected: `{"v":1,"type":"setup","command":{"kind":"rename","mode":"number","type":"MCC","start":3}}`
   - Got: `{"v":1,"type":"question","question":{"tool":"list_panels","level":"3F","boardType":"MCC"}}`
5. **[setup.rename.one]** Rename DB-07 to DB-CHILLER
   - Expected: `{"v":1,"type":"setup","command":{"kind":"rename","mode":"one","from":"DB-07","to":"DB-CHILLER"}}`
   - Got: `{"v":1,"type":"refused","reason":"not-supported","message":"That action is not supported."}`
6. **[question.run_checks]** Check project
   - Expected: `{"v":1,"type":"question","question":{"tool":"run_checks"}}`
   - Got: `{"v":1,"type":"question","question":{"tool":"run_checks","failing":false}}`
7. **[refused]** Rename DB-05 to DB/05&EAST
   - Expected: `{"v":1,"type":"refused","reason":"not-supported","message":"Panel names can only use letters, digits, spaces, -, _ and ."}`
   - Got: `{"v":1,"type":"setup","command":{"kind":"rename","mode":"one","from":"DB-05","to":"DB/05&EAST"}}`
8. **[setup.boards]** Add 1 MDB feeding 2 SMDBs and 2 MCCs
   - Expected: `{"v":1,"type":"setup","command":{"kind":"boards","groups":[{"type":"MDB","count":1,"basis":"total"},{"type":"SMDB","count":2,"basis":"total","under":"MDB"},{"type":"MCC","count":2,"basis":"total"}]}}`
   - Got: `{"v":1,"type":"setup","command":{"kind":"boards","groups":[{"type":"MDB","count":1,"basis":"total"},{"type":"SMDB","count":2,"basis":"total","under":"MDB"},{"type":"MCC","count":2,"basis":"total","under":"SMDB"}]}}`
9. **[setup.rename.one]** renmae DB-06 to DB-PUMP pls
   - Expected: `{"v":1,"type":"setup","command":{"kind":"rename","mode":"one","from":"DB-06","to":"DB-PUMP"}}`
   - Got: `{"v":1,"type":"refused","reason":"not-supported","message":"That action is not supported."}`
10. **[refused]** Rename SMDB-02 to SMDB-TOWER-NORTH-PODIUM-DISTRIBUTION-BOARD-02
   - Expected: `{"v":1,"type":"refused","reason":"not-supported","message":"Panel names can be at most 40 characters."}`
   - Got: `{"v":1,"type":"setup","command":{"kind":"rename","mode":"one","from":"SMDB-02","to":"SMDB-TOWER-NPODIUM-DISTRIBUTION-BOARD-02"}}`
11. **[setup.rename.one]** cal MCC-03 MCC-COOLING pls
   - Expected: `{"v":1,"type":"setup","command":{"kind":"rename","mode":"one","from":"MCC-03","to":"MCC-COOLING"}}`
   - Got: `{"v":1,"type":"refused","reason":"edit","message":"Delete and move are not supported here."}`
12. **[setup.rename.one]** pls renmae MDB-03 to MDB-WEST
   - Expected: `{"v":1,"type":"setup","command":{"kind":"rename","mode":"one","from":"MDB-03","to":"MDB-WEST"}}`
   - Got: `{"v":1,"type":"refused","reason":"not-supported","message":"That action is not supported."}`
