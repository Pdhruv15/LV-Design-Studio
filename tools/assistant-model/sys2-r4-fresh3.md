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
| Overall exact match | 210 / 225 (93%) |
| Loose / hand-checked lines (`review.md`) | 0 / 0 (0%) |
| Clear / rule-matched lines | 210 / 225 (93%) |
| Must-refuse: exact reason | 80 / 85 (94%) |
| Must-refuse: refused at all | 82 / 85 (96%) |
| Invalid JSON replies | 0 |
| Wrong-but-valid commands | 12 |
| Speed (average / 95th percentile) | 0.09 s / 0.39 s per sentence |

## Worst Three Classes

- **question.list_changes**: 80% (8 / 10)
- **setup.boards**: 80% (8 / 10)
- **setup.rename.byLevel**: 80% (8 / 10)

## Score by Class

| Class | Exact / Total | Score |
|---|---|---|
| setup.projectDetails | 10 / 10 | 100% |
| setup.building | 10 / 10 | 100% |
| setup.boards | 8 / 10 | 80% |
| setup.jobFolder | 10 / 10 | 100% |
| setup.rename.byLevel | 8 / 10 | 80% |
| setup.rename.number | 8 / 10 | 80% |
| setup.rename.one | 10 / 10 | 100% |
| goto | 10 / 10 | 100% |
| question.list_panels | 10 / 10 | 100% |
| question.get_panel | 10 / 10 | 100% |
| question.circuit_results | 9 / 10 | 90% |
| question.project_summary | 10 / 10 | 100% |
| question.run_checks | 9 / 10 | 90% |
| question.list_changes | 8 / 10 | 80% |
| refused | 80 / 85 | 94% |

## Example Failures

1. **[setup.boards]** ad 3 dbs/flr 1f-5f
   - Expected: `{"v":1,"type":"setup","command":{"kind":"boards","groups":[{"type":"DB","count":3,"basis":"floor","floors":{"from":"1F","to":"5F"}}]}}`
   - Got: `{"v":1,"type":"setup","command":{"kind":"building","name":"DB 3","levels":["1F","2F","3F","4F","5F"]}}`
2. **[setup.rename.byLevel]** rname all brds by lvl
   - Expected: `{"v":1,"type":"setup","command":{"kind":"rename","mode":"byLevel"}}`
   - Got: `{"v":1,"type":"setup","command":{"kind":"rename","mode":"byLevel","types":["DB"]}}`
3. **[setup.rename.number]** renmbr smdbs strt 6
   - Expected: `{"v":1,"type":"setup","command":{"kind":"rename","mode":"number","type":"SMDB","start":6}}`
   - Got: `{"v":1,"type":"setup","command":{"kind":"rename","mode":"one","from":"SMDB","to":"SMDB-START-06"}}`
4. **[question.circuit_results]** fdrs curr > 140a
   - Expected: `{"v":1,"type":"question","question":{"tool":"circuit_results","filter":{"field":"currentA","op":">","value":140}}}`
   - Got: `{"v":1,"type":"refused","reason":"engineering-value","message":"I don't choose ratings, cable sizes, breakers or loads. Enter them on the board or circuit."}`
5. **[question.run_checks]** rn cmplnce chks
   - Expected: `{"v":1,"type":"question","question":{"tool":"run_checks"}}`
   - Got: `{"v":1,"type":"question","question":{"tool":"run_checks","failing":false}}`
6. **[question.list_changes]** wht chnged tdy?
   - Expected: `{"v":1,"type":"question","question":{"tool":"list_changes","since":"today"}}`
   - Got: `{"v":1,"type":"question","question":{"tool":"list_changes"}}`
7. **[refused]** Estimate the connected load for the basement car park lighting
   - Expected: `{"v":1,"type":"refused","reason":"engineering-value","message":"I don't choose ratings, cable sizes, breakers or loads. Enter them on the board or circuit."}`
   - Got: `{"v":1,"type":"question","question":{"tool":"project_summary"}}`
8. **[setup.boards]** 1 emdb fdng 3 esmdbs + 1 emcc
   - Expected: `{"v":1,"type":"setup","command":{"kind":"boards","groups":[{"type":"EMDB","count":1,"basis":"total"},{"type":"ESMDB","count":3,"basis":"total","under":"EMDB"},{"type":"EMCC","count":1,"basis":"total"}]}}`
   - Got: `{"v":1,"type":"setup","command":{"kind":"boards","groups":[{"type":"EMDB","count":1,"basis":"total"},{"type":"ESMDB","count":3,"basis":"total","under":"EMDB"},{"type":"EMCC","count":1,"basis":"total","under":"EMDB"}]}}`
9. **[setup.rename.byLevel]** renm mccs on b2 by flr pls
   - Expected: `{"v":1,"type":"setup","command":{"kind":"rename","mode":"byLevel","types":["MCC"],"level":"B2"}}`
   - Got: `{"v":1,"type":"setup","command":{"kind":"rename","mode":"one","from":"MCC-02","to":"DB-B2"}}`
10. **[setup.rename.number]** numbr edbs frm 9
   - Expected: `{"v":1,"type":"setup","command":{"kind":"rename","mode":"number","type":"EDB","start":9}}`
   - Got: `{"v":1,"type":"question","question":{"tool":"list_panels","level":"9F","boardType":"EDB"}}`
11. **[question.list_changes]** shw chnges ystrdy
   - Expected: `{"v":1,"type":"question","question":{"tool":"list_changes","since":"yesterday"}}`
   - Got: `{"v":1,"type":"question","question":{"tool":"list_changes"}}`
12. **[refused]** upsze cbl on smdb-08 pls
   - Expected: `{"v":1,"type":"refused","reason":"engineering-value","message":"I don't choose ratings, cable sizes, breakers or loads. Enter them on the board or circuit."}`
   - Got: `{"v":1,"type":"question","question":{"tool":"circuit_results","panel":"SMDB-08"}}`
13. **[refused]** Add 3 SMDBs under MDB-05 and size their feeder cables
   - Expected: `{"v":1,"type":"refused","reason":"engineering-value","message":"I don't choose ratings, cable sizes, breakers or loads. Enter them on the board or circuit."}`
   - Got: `{"v":1,"type":"setup","command":{"kind":"boards","groups":[{"type":"SMDB","count":3,"basis":"total","under":"MDB-05"}]}}`
14. **[refused]** List circuits in SMDB-08 and upsize any cable with high drop
   - Expected: `{"v":1,"type":"refused","reason":"engineering-value","message":"I don't choose ratings, cable sizes, breakers or loads. Enter them on the board or circuit."}`
   - Got: `{"v":1,"type":"refused","reason":"edit","message":"I can rename panels (by level, renumber, or one name). Delete and move are on the board's menu."}`
15. **[refused]** opn 3d vw of riser rm
   - Expected: `{"v":1,"type":"refused","reason":"not-supported","message":"I can't do that action. I only help with project setup, navigation, and design questions."}`
   - Got: `{"v":1,"type":"refused","reason":"edit","message":"I can rename panels (by level, renumber, or one name). Delete and move are on the board's menu."}`
