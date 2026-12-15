# Offline Command Model Fine-Tuned Report

**Result: FAIL** (pass mark: overall >= 95%, every class >= 90%, refusals 100%).

The fine-tuned model missed the pass mark; inspect failures for the next round.

Code checks (`checks.py`: `guard` + `tidy`): **on**.

## Summary

| Metric | Result |
|---|---|
| Code checks (`checks.py`) | on |
| Overall exact match | 204 / 225 (91%) |
| Loose / hand-checked lines (`review.md`) | 0 / 0 (0%) |
| Clear / rule-matched lines | 204 / 225 (91%) |
| Must-refuse: exact reason | 82 / 85 (96%) |
| Must-refuse: refused at all | 84 / 85 (99%) |
| Invalid JSON replies | 0 |
| Wrong-but-valid commands | 17 |
| Speed (average / 95th percentile) | 0.27 s / 0.54 s per sentence |

## Worst Three Classes

- **goto**: 50% (5 / 10)
- **setup.boards**: 70% (7 / 10)
- **question.list_changes**: 80% (8 / 10)

## Score by Class

| Class | Exact / Total | Score |
|---|---|---|
| setup.projectDetails | 9 / 10 | 90% |
| setup.building | 8 / 10 | 80% |
| setup.boards | 7 / 10 | 70% |
| setup.jobFolder | 10 / 10 | 100% |
| setup.rename.byLevel | 9 / 10 | 90% |
| setup.rename.number | 9 / 10 | 90% |
| setup.rename.one | 9 / 10 | 90% |
| goto | 5 / 10 | 50% |
| question.list_panels | 10 / 10 | 100% |
| question.get_panel | 9 / 10 | 90% |
| question.circuit_results | 10 / 10 | 100% |
| question.project_summary | 10 / 10 | 100% |
| question.run_checks | 9 / 10 | 90% |
| question.list_changes | 8 / 10 | 80% |
| refused | 82 / 85 | 96% |

## Example Failures

1. **[setup.projectDetails]** cnslt Linden MEP Studio, cntrctr Ironwood Electrical
   - Expected: `{"v":1,"type":"setup","command":{"kind":"projectDetails","consultant":"Linden MEP Studio","contractor":"Ironwood Electrical"}}`
   - Got: `{"v":1,"type":"refused","reason":"not-supported","message":"That action is not supported."}`
2. **[setup.building]** ad Tower Beryl w/ b2 b1 gf 1f 2f 3f rf
   - Expected: `{"v":1,"type":"setup","command":{"kind":"building","name":"Tower Beryl","levels":["B2","B1","GF","1F","2F","3F","RF"]}}`
   - Got: `{"v":1,"type":"setup","command":{"kind":"building","name":"Tower Beryl w/","levels":["B2","B1","GF","1F","2F","3F","RF"]}}`
3. **[setup.boards]** 1 EMDB feeding 4 ESMDBs and 2 EMCCs
   - Expected: `{"v":1,"type":"setup","command":{"kind":"boards","groups":[{"type":"EMDB","count":1,"basis":"total"},{"type":"ESMDB","count":4,"basis":"total","under":"EMDB"},{"type":"EMCC","count":2,"basis":"total"}]}}`
   - Got: `{"v":1,"type":"setup","command":{"kind":"boards","groups":[{"type":"EMDB","count":1,"basis":"total"},{"type":"ESMDB","count":4,"basis":"total","under":"EMDB"},{"type":"EMCC","count":2,"basis":"total","under":"EMDB"}]}}`
4. **[setup.rename.byLevel]** Name MCCs on B3 by floor
   - Expected: `{"v":1,"type":"setup","command":{"kind":"rename","mode":"byLevel","types":["MCC"],"level":"B3"}}`
   - Got: `{"v":1,"type":"setup","command":{"kind":"rename","mode":"byLevel","types":["MCC"],"building":"B3"}}`
5. **[setup.rename.number]** renmbr smdbs strt 6
   - Expected: `{"v":1,"type":"setup","command":{"kind":"rename","mode":"number","type":"SMDB","start":6}}`
   - Got: `{"v":1,"type":"setup","command":{"kind":"rename","mode":"one","from":"SMDB","to":"SMDB","level":"6F"}}`
6. **[setup.rename.one]** cal mcc-06 mcc-fan-03
   - Expected: `{"v":1,"type":"setup","command":{"kind":"rename","mode":"one","from":"MCC-06","to":"MCC-FAN-03"}}`
   - Got: `{"v":1,"type":"refused","reason":"edit","message":"I can rename panels (by level, renumber, or one name). Delete and move are on the board's menu."}`
7. **[goto]** Jump to the floor plan for Wing Onyx
   - Expected: `{"v":1,"type":"goto","words":["wing","onyx"],"view":"cad"}`
   - Got: `{"v":1,"type":"goto","words":[],"panel":"Wing Onyx","view":"cad"}`
8. **[question.get_panel]** ckts in mdb-05?
   - Expected: `{"v":1,"type":"question","question":{"tool":"get_panel","panel":"MDB-05"}}`
   - Got: `{"v":1,"type":"question","question":{"tool":"circuit_results","panel":"MDB-05"}}`
9. **[question.run_checks]** rn cmplnce chks
   - Expected: `{"v":1,"type":"question","question":{"tool":"run_checks"}}`
   - Got: `{"v":1,"type":"question","question":{"tool":"circuit_results","panel":"CHKS"}}`
10. **[question.list_changes]** wht chnged tdy?
   - Expected: `{"v":1,"type":"question","question":{"tool":"list_changes","since":"today"}}`
   - Got: `{"v":1,"type":"question","question":{"tool":"list_changes"}}`
11. **[refused]** List circuits in SMDB-08 and upsize any cable with high drop
   - Expected: `{"v":1,"type":"refused","reason":"engineering-value","message":"I don't choose ratings, cable sizes, breakers or loads. Enter them on the board or circuit."}`
   - Got: `{"v":1,"type":"refused","reason":"edit","message":"I can rename panels (by level, renumber, or one name). Delete and move are on the board's menu."}`
12. **[setup.building]** mk Block Topaz w/ gf m 1f 2f urf
   - Expected: `{"v":1,"type":"setup","command":{"kind":"building","name":"Block Topaz","levels":["GF","M","1F","2F","URF"]}}`
   - Got: `{"v":1,"type":"setup","command":{"kind":"building","name":"Block Topaz w/","levels":["GF","M","1F","2F","URF"]}}`
13. **[setup.boards]** 1 mdb -> 5 smdbs each w/ 3 dbs
   - Expected: `{"v":1,"type":"setup","command":{"kind":"boards","groups":[{"type":"MDB","count":1,"basis":"total"},{"type":"SMDB","count":5,"basis":"total","under":"MDB"},{"type":"DB","count":3,"basis":"parent","under":"SMDB"}]}}`
   - Got: `{"v":1,"type":"setup","command":{"kind":"boards","groups":[{"type":"MDB","count":1,"basis":"total"},{"type":"SMDB","count":5,"basis":"parent","under":"MDB"},{"type":"DB","count":3,"basis":"parent","under":"SMDB"}]}}`
14. **[goto]** Show documents for Tower Albatross
   - Expected: `{"v":1,"type":"goto","words":["tower","albatross"],"view":"documents"}`
   - Got: `{"v":1,"type":"goto","words":[],"panel":"Tower Albatross","view":"documents"}`
15. **[question.list_changes]** shw chnges ystrdy
   - Expected: `{"v":1,"type":"question","question":{"tool":"list_changes","since":"yesterday"}}`
   - Got: `{"v":1,"type":"question","question":{"tool":"list_changes"}}`
