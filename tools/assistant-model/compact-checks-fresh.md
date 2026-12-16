# Offline Command Model Fine-Tuned Report

**Result: FAIL** (pass mark: overall >= 95%, every class >= 90%, refusals 100%).

The fine-tuned model missed the pass mark; inspect failures for the next round.

Code checks (`checks.py`: `guard` + `tidy`): **on**.

## Summary

| Metric | Result |
|---|---|
| Code checks (`checks.py`) | on |
| Overall exact match | 196 / 225 (87%) |
| Loose / hand-checked lines (`review.md`) | 0 / 0 (0%) |
| Clear / rule-matched lines | 196 / 225 (87%) |
| Must-refuse: exact reason | 14 / 15 (93%) |
| Must-refuse: refused at all | 14 / 15 (93%) |
| Invalid JSON replies | 2 |
| Wrong-but-valid commands | 19 |
| Speed (average / 95th percentile) | 0.27 s / 0.40 s per sentence |

## Worst Three Classes

- **setup.boards**: 60% (9 / 15)
- **setup.rename.one**: 60% (9 / 15)
- **setup.rename.byLevel**: 80% (12 / 15)

## Score by Class

| Class | Exact / Total | Score |
|---|---|---|
| setup.projectDetails | 15 / 15 | 100% |
| setup.building | 13 / 15 | 87% |
| setup.boards | 9 / 15 | 60% |
| setup.jobFolder | 13 / 15 | 87% |
| setup.rename.byLevel | 12 / 15 | 80% |
| setup.rename.number | 14 / 15 | 93% |
| setup.rename.one | 9 / 15 | 60% |
| goto | 14 / 15 | 93% |
| question.list_panels | 14 / 15 | 93% |
| question.get_panel | 15 / 15 | 100% |
| question.circuit_results | 13 / 15 | 87% |
| question.project_summary | 15 / 15 | 100% |
| question.run_checks | 13 / 15 | 87% |
| question.list_changes | 13 / 15 | 87% |
| refused | 14 / 15 | 93% |

## Example Failures

1. **[setup.building]** New Podium Central with lower ground, ground, mezzanine and 1F to 3F
   - Expected: `{"v":1,"type":"setup","command":{"kind":"building","name":"Podium Central","levels":["LG","GF","M","1F","2F","3F"]}}`
   - Got: `{"v":1,"type":"setup","command":{"kind":"building","name":"Podium Central","levels":["LG","GF","M","1F","2F","3F","RF"]}}`
2. **[setup.boards]** 1 MDB feeding 4 SMDBs each feeding 3 DBs
   - Expected: `{"v":1,"type":"setup","command":{"kind":"boards","groups":[{"type":"MDB","count":1,"basis":"total"},{"type":"SMDB","count":4,"basis":"total","under":"MDB"},{"type":"DB","count":3,"basis":"parent","under":"SMDB"}]}}`
   - Got: `{"v":1,"type":"setup","command":{"kind":"boards","groups":[{"type":"MDB","count":1,"basis":"total"},{"type":"SMDB","count":4,"basis":"total","under":"MDB"},{"type":"DB","count":3,"basis":"total","under":"SMDB"}]}}`
3. **[setup.jobFolder]** New Mall Retail folder template
   - Expected: `{"v":1,"type":"setup","command":{"kind":"jobFolder","template":"Mall Retail"}}`
   - Got: `{"v":1,"type":"setup","command":{"kind":"jobFolder","template":"New Mall Retail"}}`
4. **[setup.rename.byLevel]** Rename DBs on 4F by level
   - Expected: `{"v":1,"type":"setup","command":{"kind":"rename","mode":"byLevel","types":["DB"],"level":"4F"}}`
   - Got: `{"v":1,"type":"setup","command":{"kind":"rename","mode":"byLevel","level":"4F"}}`
5. **[setup.rename.number]** numbr MCCs frm 3
   - Expected: `{"v":1,"type":"setup","command":{"kind":"rename","mode":"number","type":"MCC","start":3}}`
   - Got: `{"v":1,"type":"question","question":{"tool":"list_panels","level":"3F","boardType":"MCC"}}`
6. **[setup.rename.one]** Rename DB-07 to DB-CHILLER
   - Expected: `{"v":1,"type":"setup","command":{"kind":"rename","mode":"one","from":"DB-07","to":"DB-CHILLER"}}`
   - Got: `{"v":1,"type":"refused","reason":"not-supported","message":"That action is not supported."}`
7. **[goto]** Open floor plan basement
   - Expected: `{"v":1,"type":"goto","words":["basement"],"view":"cad"}`
   - Got: `{"v":1,"type":"goto","words":["basement","open","floor"],"view":"cad"}`
8. **[question.list_panels]** whats feedng DB-16?
   - Expected: `{"v":1,"type":"question","question":{"tool":"list_panels","feeds":"DB-16"}}`
   - Got: `{"v":1,"type":"question","question":{"tool":"get_panel","panel":"DB-16"}}`
9. **[question.circuit_results]** feders w/ laoding > 75% in SMDB-07
   - Expected: `{"v":1,"type":"question","question":{"tool":"circuit_results","filter":{"field":"loadingPct","op":">","value":75},"panel":"SMDB-07"}}`
   - Got: `{"v":1,"type":"question","question":{"tool":"list_panels","filter":{"field":"loadingPct","op":">","value":75},"panel":"SMDB-07"}}`
10. **[question.run_checks]** Check project
   - Expected: `{"v":1,"type":"question","question":{"tool":"run_checks"}}`
   - Got: `{"v":1,"type":"question","question":{"tool":"run_checks","failing":false}}`
11. **[question.list_changes]** Show what changed
   - Expected: `{"v":1,"type":"question","question":{"tool":"list_changes"}}`
   - Got: `invalid JSON ("Refused: Not all boards are not supported, not in the not-allowed area. Not all boards are not supported, not in the not-allowed area.")`
12. **[refused]** Rename SMDB-02 to SMDB-TOWER-NORTH-PODIUM-DISTRIBUTION-BOARD-02
   - Expected: `{"v":1,"type":"refused","reason":"not-supported","message":"Panel names can be at most 40 characters."}`
   - Got: `{"v":1,"type":"setup","command":{"kind":"rename","mode":"one","from":"SMDB-02","to":"SMDB-TOWER-NORTH-DISTRIBUTION-BOARD-02"}}`
13. **[setup.building]** Building Core B2 B1 GF 1F 2F RF
   - Expected: `{"v":1,"type":"setup","command":{"kind":"building","name":"Building Core","levels":["B2","B1","GF","1F","2F","RF"]}}`
   - Got: `{"v":1,"type":"setup","command":{"kind":"building","name":"Building Core B2","levels":["B2","B1","GF","1F","2F","RF"]}}`
14. **[setup.boards]** 1 EMDB feeding 2 ESMDBs and 1 EMCC
   - Expected: `{"v":1,"type":"setup","command":{"kind":"boards","groups":[{"type":"EMDB","count":1,"basis":"total"},{"type":"ESMDB","count":2,"basis":"total","under":"EMDB"},{"type":"EMCC","count":1,"basis":"total"}]}}`
   - Got: `{"v":1,"type":"setup","command":{"kind":"boards","groups":[{"type":"EMDB","count":1,"basis":"total"},{"type":"ESMDB","count":2,"basis":"total","under":"EMDB"},{"type":"EMCC","count":1,"basis":"total","under":"EMDB"}]}}`
15. **[setup.jobFolder]** stup Cold Store job foldr pls
   - Expected: `{"v":1,"type":"setup","command":{"kind":"jobFolder","template":"Cold Store"}}`
   - Got: `{"v":1,"type":"refused","reason":"not-supported","message":"That action is not supported."}`
