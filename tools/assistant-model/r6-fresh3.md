# Offline Command Model Fine-Tuned Report

**Result: FAIL** (pass mark: overall >= 95%, every class >= 90%, refusals 100%).

The fine-tuned model missed the pass mark; inspect failures for the next round.

Code checks (`checks.py`: `guard` + `tidy`): **on**.

## Summary

| Metric | Result |
|---|---|
| Code checks (`checks.py`) | on |
| Overall exact match | 201 / 225 (89%) |
| Loose / hand-checked lines (`review.md`) | 0 / 0 (0%) |
| Clear / rule-matched lines | 201 / 225 (89%) |
| Must-refuse: exact reason | 81 / 85 (95%) |
| Must-refuse: refused at all | 84 / 85 (99%) |
| Invalid JSON replies | 0 |
| Wrong-but-valid commands | 17 |
| Speed (average / 95th percentile) | 0.26 s / 0.52 s per sentence |

## Worst Three Classes

- **goto**: 50% (5 / 10)
- **setup.boards**: 60% (6 / 10)
- **question.list_changes**: 70% (7 / 10)

## Score by Class

| Class | Exact / Total | Score |
|---|---|---|
| setup.projectDetails | 9 / 10 | 90% |
| setup.building | 10 / 10 | 100% |
| setup.boards | 6 / 10 | 60% |
| setup.jobFolder | 10 / 10 | 100% |
| setup.rename.byLevel | 10 / 10 | 100% |
| setup.rename.number | 9 / 10 | 90% |
| setup.rename.one | 9 / 10 | 90% |
| goto | 5 / 10 | 50% |
| question.list_panels | 7 / 10 | 70% |
| question.get_panel | 9 / 10 | 90% |
| question.circuit_results | 10 / 10 | 100% |
| question.project_summary | 10 / 10 | 100% |
| question.run_checks | 9 / 10 | 90% |
| question.list_changes | 7 / 10 | 70% |
| refused | 81 / 85 | 95% |

## Example Failures

1. **[setup.projectDetails]** cnslt Linden MEP Studio, cntrctr Ironwood Electrical
   - Expected: `{"v":1,"type":"setup","command":{"kind":"projectDetails","consultant":"Linden MEP Studio","contractor":"Ironwood Electrical"}}`
   - Got: `{"v":1,"type":"setup","command":{"kind":"projectDetails","contractor":"Linden MEP Studio","plot":"Ironwood Electrical"}}`
2. **[setup.boards]** 1 MDB feeding 6 SMDBs each feeding 3 DBs
   - Expected: `{"v":1,"type":"setup","command":{"kind":"boards","groups":[{"type":"MDB","count":1,"basis":"total"},{"type":"SMDB","count":6,"basis":"total","under":"MDB"},{"type":"DB","count":3,"basis":"parent","under":"SMDB"}]}}`
   - Got: `{"v":1,"type":"setup","command":{"kind":"boards","groups":[{"type":"MDB","count":1,"basis":"total"},{"type":"SMDB","count":6,"basis":"parent","under":"MDB"},{"type":"DB","count":3,"basis":"total","under":"SMDB"}]}}`
3. **[setup.rename.number]** renmbr smdbs strt 6
   - Expected: `{"v":1,"type":"setup","command":{"kind":"rename","mode":"number","type":"SMDB","start":6}}`
   - Got: `{"v":1,"type":"setup","command":{"kind":"rename","mode":"one","from":"SMDB","to":"SDB","count":6}}`
4. **[setup.rename.one]** cal mcc-06 mcc-fan-03
   - Expected: `{"v":1,"type":"setup","command":{"kind":"rename","mode":"one","from":"MCC-06","to":"MCC-FAN-03"}}`
   - Got: `{"v":1,"type":"refused","reason":"edit","message":"I can rename panels (by level, renumber, or one name). Delete and move are on the board's menu."}`
5. **[goto]** Jump to the floor plan for Wing Onyx
   - Expected: `{"v":1,"type":"goto","words":["wing","onyx"],"view":"cad"}`
   - Got: `{"v":1,"type":"goto","words":["Wing","Onyx"],"view":"cad"}`
6. **[question.list_panels]** wht fds db-29?
   - Expected: `{"v":1,"type":"question","question":{"tool":"list_panels","feeds":"DB-29"}}`
   - Got: `{"v":1,"type":"question","question":{"tool":"get_panel","panel":"DB-29"}}`
7. **[question.get_panel]** ckts in mdb-05?
   - Expected: `{"v":1,"type":"question","question":{"tool":"get_panel","panel":"MDB-05"}}`
   - Got: `{"v":1,"type":"question","question":{"tool":"circuit_results","panel":"MDB-05"}}`
8. **[question.run_checks]** rn cmplnce chks
   - Expected: `{"v":1,"type":"question","question":{"tool":"run_checks"}}`
   - Got: `{"v":1,"type":"question","question":{"tool":"circuit_results"}}`
9. **[question.list_changes]** Are there any recent changes since last issue?
   - Expected: `{"v":1,"type":"question","question":{"tool":"list_changes"}}`
   - Got: `{"v":1,"type":"question","question":{"tool":"list_changes","since":"last"}}`
10. **[refused]** upsze cbl on smdb-08 pls
   - Expected: `{"v":1,"type":"refused","reason":"engineering-value","message":"I don't choose ratings, cable sizes, breakers or loads. Enter them on the board or circuit."}`
   - Got: `{"v":1,"type":"refused","reason":"edit","message":"I can rename panels (by level, renumber, or one name). Delete and move are on the board's menu."}`
11. **[setup.boards]** 1 mdb -> 5 smdbs each w/ 3 dbs
   - Expected: `{"v":1,"type":"setup","command":{"kind":"boards","groups":[{"type":"MDB","count":1,"basis":"total"},{"type":"SMDB","count":5,"basis":"total","under":"MDB"},{"type":"DB","count":3,"basis":"parent","under":"SMDB"}]}}`
   - Got: `{"v":1,"type":"setup","command":{"kind":"boards","groups":[{"type":"MDB","count":1,"basis":"total"},{"type":"SMDB","count":5,"basis":"parent","under":"MDB"},{"type":"DB","count":3,"basis":"total","under":"SMDB"}]}}`
12. **[goto]** Show documents for Tower Albatross
   - Expected: `{"v":1,"type":"goto","words":["tower","albatross"],"view":"documents"}`
   - Got: `{"v":1,"type":"goto","words":["Tower","Albatross"],"view":"documents"}`
13. **[question.list_panels]** shw smdbs ldng > 84%
   - Expected: `{"v":1,"type":"question","question":{"tool":"list_panels","filter":{"field":"loadingPct","op":">","value":84}}}`
   - Got: `{"v":1,"type":"question","question":{"tool":"list_panels","filter":{"field":"ldngPct","op":">","value":84}}}`
14. **[question.list_changes]** wht chnged tdy?
   - Expected: `{"v":1,"type":"question","question":{"tool":"list_changes","since":"today"}}`
   - Got: `{"v":1,"type":"question","question":{"tool":"list_changes"}}`
15. **[refused]** List circuits in SMDB-08 and upsize any cable with high drop
   - Expected: `{"v":1,"type":"refused","reason":"engineering-value","message":"I don't choose ratings, cable sizes, breakers or loads. Enter them on the board or circuit."}`
   - Got: `{"v":1,"type":"refused","reason":"edit","message":"I can rename panels (by level, renumber, or one name). Delete and move are on the board's menu."}`
