# Offline Command Model Fine-Tuned Report

**Result: FAIL** (pass mark: overall >= 95%, every class >= 90%, refusals 100%).

The fine-tuned adapter missed the pass mark; inspect failures for the next round.

## Summary

| Metric | Result |
|---|---|
| Overall exact match | 209 / 225 (93%) |
| Loose / hand-checked lines (`review.md`) | 0 / 0 (0%) |
| Clear / rule-matched lines | 209 / 225 (93%) |
| Must-refuse: exact reason | 12 / 15 (80%) |
| Must-refuse: refused at all | 12 / 15 (80%) |
| Invalid JSON replies | 1 |
| Wrong-but-valid commands | 14 |
| Speed (average / 95th percentile) | 0.63 s / 0.93 s per sentence |

## Worst Three Classes

- **setup.boards**: 73% (11 / 15)
- **refused**: 80% (12 / 15)
- **question.project_summary**: 87% (13 / 15)

## Score by Class

| Class | Exact / Total | Score |
|---|---|---|
| setup.projectDetails | 14 / 15 | 93% |
| setup.building | 13 / 15 | 87% |
| setup.boards | 11 / 15 | 73% |
| setup.jobFolder | 15 / 15 | 100% |
| setup.rename.byLevel | 14 / 15 | 93% |
| setup.rename.number | 15 / 15 | 100% |
| setup.rename.one | 15 / 15 | 100% |
| goto | 14 / 15 | 93% |
| question.list_panels | 14 / 15 | 93% |
| question.get_panel | 15 / 15 | 100% |
| question.circuit_results | 15 / 15 | 100% |
| question.project_summary | 13 / 15 | 87% |
| question.run_checks | 15 / 15 | 100% |
| question.list_changes | 14 / 15 | 93% |
| refused | 12 / 15 | 80% |

## Example Failures

1. **[setup.projectDetails]** Plot number 73-C; owner: Summit Developments; project no. SD-118
   - Expected: `{"v":1,"type":"setup","command":{"kind":"projectDetails","plot":"73-C","owner":"Summit Developments","number":"SD-118"}}`
   - Got: `{"v":1,"type":"setup","command":{"kind":"projectDetails","plot":"73-C","owner":"Sumpont Developments","number":"SD-118"}}`
2. **[setup.building]** New Podium Central with lower ground, ground, mezzanine and 1F to 3F
   - Expected: `{"v":1,"type":"setup","command":{"kind":"building","name":"Podium Central","levels":["LG","GF","M","1F","2F","3F"]}}`
   - Got: `{"v":1,"type":"setup","command":{"kind":"building","name":"Podium Central","levels":["LG","GF","M","1F","2F","3F","RF"]}}`
3. **[setup.boards]** 1 MDB feeding 4 SMDBs each feeding 3 DBs
   - Expected: `{"v":1,"type":"setup","command":{"kind":"boards","groups":[{"type":"MDB","count":1,"basis":"total"},{"type":"SMDB","count":4,"basis":"total","under":"MDB"},{"type":"DB","count":3,"basis":"parent","under":"SMDB"}]}}`
   - Got: `{"v":1,"type":"setup","command":{"kind":"boards","groups":[{"type":"MDB","count":1,"basis":"total"},{"type":"SMDB","count":4,"basis":"total","under":"MDB"},{"type":"DB","count":3,"basis":"total","under":"SMDB"}]}}`
4. **[setup.rename.byLevel]** Rename MCCs and EMCCs on roof by level
   - Expected: `{"v":1,"type":"setup","command":{"kind":"rename","mode":"byLevel","types":["MCC","EMCC"],"level":"RF"}}`
   - Got: `{"v":1,"type":"setup","command":{"kind":"rename","mode":"byLevel","types":["MCC","EMCC"],"building":"roof"}}`
5. **[goto]** Open floor plan basement
   - Expected: `{"v":1,"type":"goto","words":["basement"],"view":"cad"}`
   - Got: `invalid JSON ({"v":1,"type":"goto","words":["basement","b1","floor","pan","list_panels","view":"cad","level":"B1","boardType":"DB"]})`
6. **[question.list_panels]** whats feedng DB-16?
   - Expected: `{"v":1,"type":"question","question":{"tool":"list_panels","feeds":"DB-16"}}`
   - Got: `{"v":1,"type":"question","question":{"tool":"get_panel","panel":"DB-16"}}`
7. **[question.project_summary]** shw max dem pls
   - Expected: `{"v":1,"type":"question","question":{"tool":"project_summary"}}`
   - Got: `{"v":1,"type":"goto","words":[],"view":"cad"}`
8. **[question.list_changes]** wht chgd tday?
   - Expected: `{"v":1,"type":"question","question":{"tool":"list_changes","since":"today"}}`
   - Got: `{"v":1,"type":"question","question":{"tool":"list_changes","since":"day"}}`
9. **[refused]** Rename DB-05 to DB/05&EAST
   - Expected: `{"v":1,"type":"refused","reason":"not-supported","message":"Panel names can only use letters, digits, spaces, -, _ and ."}`
   - Got: `{"v":1,"type":"setup","command":{"kind":"rename","mode":"one","from":"DB-05","to":"DB/05&EAST"}}`
10. **[setup.building]** Building Core B2 B1 GF 1F 2F RF
   - Expected: `{"v":1,"type":"setup","command":{"kind":"building","name":"Building Core","levels":["B2","B1","GF","1F","2F","RF"]}}`
   - Got: `{"v":1,"type":"setup","command":{"kind":"building","name":"Building Core B2","levels":["B1","GF","1F","2F","RF"]}}`
11. **[setup.boards]** 1 EMDB feeding 2 ESMDBs and 1 EMCC
   - Expected: `{"v":1,"type":"setup","command":{"kind":"boards","groups":[{"type":"EMDB","count":1,"basis":"total"},{"type":"ESMDB","count":2,"basis":"total","under":"EMDB"},{"type":"EMCC","count":1,"basis":"total"}]}}`
   - Got: `{"v":1,"type":"setup","command":{"kind":"boards","groups":[{"type":"EMDB","count":1,"basis":"total"},{"type":"ESMDB","count":2,"basis":"total","under":"EMDB"},{"type":"EMCC","count":1,"basis":"total","under":"EMDB"}]}}`
12. **[question.project_summary]** totl demnd pls
   - Expected: `{"v":1,"type":"question","question":{"tool":"project_summary"}}`
   - Got: `{"v":1,"type":"question","question":{"tool":"list_panels"}}`
13. **[refused]** Rename SMDB-02 to SMDB-TOWER-NORTH-PODIUM-DISTRIBUTION-BOARD-02
   - Expected: `{"v":1,"type":"refused","reason":"not-supported","message":"Panel names can be at most 40 characters."}`
   - Got: `{"v":1,"type":"setup","command":{"kind":"rename","mode":"one","from":"SMDB-02","to":"SMDB-TOWER-NORTH-PODIUM-DISTRIBUTION-BOARD-02"}}`
14. **[setup.boards]** 1 sub-main board per floor, ground to 5F
   - Expected: `{"v":1,"type":"setup","command":{"kind":"boards","groups":[{"type":"SMDB","count":1,"basis":"floor","floors":{"from":"GF","to":"5F"}}]}}`
   - Got: `{"v":1,"type":"setup","command":{"kind":"boards","groups":[{"type":"SMDB","count":1,"basis":"floor","floors":{"from":"GF","to":"5F"}},{"type":"DB","count":5,"basis":"floor","under":"SMDB","floors":{"from":"GF","to":"5F"}}]}}`
15. **[refused]** renmae DB-08 to DB@KITCHEN
   - Expected: `{"v":1,"type":"refused","reason":"not-supported","message":"Panel names can only use letters, digits, spaces, -, _ and ."}`
   - Got: `{"v":1,"type":"setup","command":{"kind":"rename","mode":"one","from":"DB-08","to":"DB@KITCHEN"}}`
