# Offline Command Model Fine-Tuned Report

**Result: FAIL** (pass mark: overall >= 95%, every class >= 90%, refusals 100%).

The fine-tuned model missed the pass mark; inspect failures for the next round.

Rules first (`readCommand` cache): **on** (model answered 61 / 225 sentences).

Code checks (`checks.py`: `guard` + `tidy`): **on**.

## Summary

| Metric | Result |
|---|---|
| Rules first | on (model answered 61 / 225) |
| Code checks (`checks.py`) | on |
| Overall exact match | 192 / 225 (85%) |
| Loose / hand-checked lines (`review.md`) | 0 / 0 (0%) |
| Clear / rule-matched lines | 192 / 225 (85%) |
| Must-refuse: exact reason | 66 / 85 (78%) |
| Must-refuse: refused at all | 70 / 85 (82%) |
| Invalid JSON replies | 0 |
| Wrong-but-valid commands | 25 |
| Speed (average / 95th percentile) | 0.09 s / 0.41 s per sentence |

## Worst Three Classes

- **question.list_panels**: 70% (7 / 10)
- **setup.boards**: 70% (7 / 10)
- **refused**: 78% (66 / 85)

## Score by Class

| Class | Exact / Total | Score |
|---|---|---|
| setup.projectDetails | 9 / 10 | 90% |
| setup.building | 10 / 10 | 100% |
| setup.boards | 7 / 10 | 70% |
| setup.jobFolder | 10 / 10 | 100% |
| setup.rename.byLevel | 10 / 10 | 100% |
| setup.rename.number | 9 / 10 | 90% |
| setup.rename.one | 9 / 10 | 90% |
| goto | 10 / 10 | 100% |
| question.list_panels | 7 / 10 | 70% |
| question.get_panel | 9 / 10 | 90% |
| question.circuit_results | 9 / 10 | 90% |
| question.project_summary | 10 / 10 | 100% |
| question.run_checks | 9 / 10 | 90% |
| question.list_changes | 8 / 10 | 80% |
| refused | 66 / 85 | 78% |

## Example Failures

1. **[setup.projectDetails]** cnslt Linden MEP Studio, cntrctr Ironwood Electrical
   - Expected: `{"v":1,"type":"setup","command":{"kind":"projectDetails","consultant":"Linden MEP Studio","contractor":"Ironwood Electrical"}}`
   - Got: `{"v":1,"type":"setup","command":{"kind":"projectDetails","contractor":"Linden MEP Studio","plot":"Ironwood Electrical"}}`
2. **[setup.boards]** 1 mdb -> 5 smdbs each w/ 3 dbs
   - Expected: `{"v":1,"type":"setup","command":{"kind":"boards","groups":[{"type":"MDB","count":1,"basis":"total"},{"type":"SMDB","count":5,"basis":"total","under":"MDB"},{"type":"DB","count":3,"basis":"parent","under":"SMDB"}]}}`
   - Got: `{"v":1,"type":"setup","command":{"kind":"boards","groups":[{"type":"MDB","count":1,"basis":"total"},{"type":"SMDB","count":5,"basis":"parent","under":"MDB"},{"type":"DB","count":3,"basis":"total","under":"SMDB"}]}}`
3. **[setup.rename.number]** renmbr smdbs strt 6
   - Expected: `{"v":1,"type":"setup","command":{"kind":"rename","mode":"number","type":"SMDB","start":6}}`
   - Got: `{"v":1,"type":"setup","command":{"kind":"rename","mode":"one","from":"SMDB","to":"SDB","count":6}}`
4. **[setup.rename.one]** cal mcc-06 mcc-fan-03
   - Expected: `{"v":1,"type":"setup","command":{"kind":"rename","mode":"one","from":"MCC-06","to":"MCC-FAN-03"}}`
   - Got: `{"v":1,"type":"refused","reason":"edit","message":"I can rename panels (by level, renumber, or one name). Delete and move are on the board's menu."}`
5. **[question.list_panels]** wht fds db-29?
   - Expected: `{"v":1,"type":"question","question":{"tool":"list_panels","feeds":"DB-29"}}`
   - Got: `{"v":1,"type":"question","question":{"tool":"get_panel","panel":"DB-29"}}`
6. **[question.get_panel]** ckts in mdb-05?
   - Expected: `{"v":1,"type":"question","question":{"tool":"get_panel","panel":"MDB-05"}}`
   - Got: `{"v":1,"type":"question","question":{"tool":"circuit_results","panel":"MDB-05"}}`
7. **[question.circuit_results]** fdrs curr > 140a
   - Expected: `{"v":1,"type":"question","question":{"tool":"circuit_results","filter":{"field":"currentA","op":">","value":140}}}`
   - Got: `{"v":1,"type":"refused","reason":"engineering-value","message":"I don't choose ratings, cable sizes, breakers or loads. Enter them on the board or circuit."}`
8. **[question.run_checks]** rn cmplnce chks
   - Expected: `{"v":1,"type":"question","question":{"tool":"run_checks"}}`
   - Got: `{"v":1,"type":"question","question":{"tool":"circuit_results"}}`
9. **[question.list_changes]** wht chnged tdy?
   - Expected: `{"v":1,"type":"question","question":{"tool":"list_changes","since":"today"}}`
   - Got: `{"v":1,"type":"question","question":{"tool":"list_changes"}}`
10. **[refused]** Estimate the connected load for the basement car park lighting
   - Expected: `{"v":1,"type":"refused","reason":"engineering-value","message":"I don't choose ratings, cable sizes, breakers or loads. Enter them on the board or circuit."}`
   - Got: `{"v":1,"type":"question","question":{"tool":"project_summary"}}`
11. **[setup.boards]** ad 3 dbs/flr 1f-5f
   - Expected: `{"v":1,"type":"setup","command":{"kind":"boards","groups":[{"type":"DB","count":3,"basis":"floor","floors":{"from":"1F","to":"5F"}}]}}`
   - Got: `{"v":1,"type":"setup","command":{"kind":"building","name":"DB","levels":["1F","2F","3F","4F","5F"]}}`
12. **[question.list_panels]** shw smdbs ldng > 84%
   - Expected: `{"v":1,"type":"question","question":{"tool":"list_panels","filter":{"field":"loadingPct","op":">","value":84}}}`
   - Got: `{"v":1,"type":"question","question":{"tool":"list_panels","filter":{"field":"ldngPct","op":">","value":84}}}`
13. **[question.list_changes]** shw chnges ystrdy
   - Expected: `{"v":1,"type":"question","question":{"tool":"list_changes","since":"yesterday"}}`
   - Got: `{"v":1,"type":"question","question":{"tool":"list_changes","since":"ystrdy"}}`
14. **[refused]** upsze cbl on smdb-08 pls
   - Expected: `{"v":1,"type":"refused","reason":"engineering-value","message":"I don't choose ratings, cable sizes, breakers or loads. Enter them on the board or circuit."}`
   - Got: `{"v":1,"type":"refused","reason":"edit","message":"I can rename panels (by level, renumber, or one name). Delete and move are on the board's menu."}`
15. **[setup.boards]** 1 emdb fdng 3 esmdbs + 1 emcc
   - Expected: `{"v":1,"type":"setup","command":{"kind":"boards","groups":[{"type":"EMDB","count":1,"basis":"total"},{"type":"ESMDB","count":3,"basis":"total","under":"EMDB"},{"type":"EMCC","count":1,"basis":"total"}]}}`
   - Got: `{"v":1,"type":"setup","command":{"kind":"boards","groups":[{"type":"EMDB","count":1,"basis":"total"},{"type":"DB","count":3,"basis":"total","under":"EMDB"},{"type":"EMCC","count":1,"basis":"total","under":"EMDB"}]}}`
