# Offline Command Model Fine-Tuned Report

**Result: FAIL** (pass mark: overall >= 95%, every class >= 90%, refusals 100%).

The fine-tuned model missed the pass mark; inspect failures for the next round.

Rules first (`readCommand` cache): **on** (model answered 66 / 225 sentences).

Code checks (`checks.py`: `guard` + `tidy`): **on**.

## Summary

| Metric | Result |
|---|---|
| Rules first | on (model answered 66 / 225) |
| Code checks (`checks.py`) | on |
| Overall exact match | 208 / 225 (92%) |
| Loose / hand-checked lines (`review.md`) | 0 / 0 (0%) |
| Clear / rule-matched lines | 208 / 225 (92%) |
| Must-refuse: exact reason | 15 / 15 (100%) |
| Must-refuse: refused at all | 15 / 15 (100%) |
| Invalid JSON replies | 0 |
| Wrong-but-valid commands | 15 |
| Speed (average / 95th percentile) | 0.10 s / 0.41 s per sentence |

## Worst Three Classes

- **question.project_summary**: 80% (12 / 15)
- **question.list_panels**: 87% (13 / 15)
- **setup.boards**: 87% (13 / 15)

## Score by Class

| Class | Exact / Total | Score |
|---|---|---|
| setup.projectDetails | 14 / 15 | 93% |
| setup.building | 14 / 15 | 93% |
| setup.boards | 13 / 15 | 87% |
| setup.jobFolder | 15 / 15 | 100% |
| setup.rename.byLevel | 14 / 15 | 93% |
| setup.rename.number | 14 / 15 | 93% |
| setup.rename.one | 14 / 15 | 93% |
| goto | 14 / 15 | 93% |
| question.list_panels | 13 / 15 | 87% |
| question.get_panel | 14 / 15 | 93% |
| question.circuit_results | 14 / 15 | 93% |
| question.project_summary | 12 / 15 | 80% |
| question.run_checks | 14 / 15 | 93% |
| question.list_changes | 14 / 15 | 93% |
| refused | 15 / 15 | 100% |

## Example Failures

1. **[setup.projectDetails]** prj name Maple Grove School, plot# 91-E
   - Expected: `{"v":1,"type":"setup","command":{"kind":"projectDetails","name":"Maple Grove School","plot":"91-E"}}`
   - Got: `{"v":1,"type":"setup","command":{"kind":"projectDetails","plot":"# 91-E"}}`
2. **[setup.building]** Villa Olive hs gf 1f 2f + rf
   - Expected: `{"v":1,"type":"setup","command":{"kind":"building","name":"Villa Olive","levels":["GF","1F","2F","RF"]}}`
   - Got: `{"v":1,"type":"setup","command":{"kind":"building","name":"Villa Olive hs","levels":["GF","1F","2F","RF"]}}`
3. **[setup.boards]** 1 mdb -> 4 smdbs each w/ 2 dbs
   - Expected: `{"v":1,"type":"setup","command":{"kind":"boards","groups":[{"type":"MDB","count":1,"basis":"total"},{"type":"SMDB","count":4,"basis":"total","under":"MDB"},{"type":"DB","count":2,"basis":"parent","under":"SMDB"}]}}`
   - Got: `{"v":1,"type":"setup","command":{"kind":"boards","groups":[{"type":"MDB","count":1,"basis":"total"},{"type":"SMDB","count":4,"basis":"parent","under":"MDB"},{"type":"DB","count":2,"basis":"total","under":"SMDB"}]}}`
4. **[setup.rename.byLevel]** rname emrgncy brds by lvl
   - Expected: `{"v":1,"type":"setup","command":{"kind":"rename","mode":"byLevel","types":["EMDB","ESMDB","EDB"]}}`
   - Got: `{"v":1,"type":"setup","command":{"kind":"rename","mode":"byLevel"}}`
5. **[setup.rename.number]** renmbr smdbs strt 4
   - Expected: `{"v":1,"type":"setup","command":{"kind":"rename","mode":"number","type":"SMDB","start":4}}`
   - Got: `{"v":1,"type":"setup","command":{"kind":"rename","mode":"one","from":"SMDB","to":"SDB","count":4}}`
6. **[setup.rename.one]** cal mcc-05 mcc-pump-02
   - Expected: `{"v":1,"type":"setup","command":{"kind":"rename","mode":"one","from":"MCC-05","to":"MCC-PUMP-02"}}`
   - Got: `{"v":1,"type":"refused","reason":"not-supported","message":"Panel names can only use letters, digits, spaces, -, _ and ."}`
7. **[goto]** goto smdb-09 sld pls
   - Expected: `{"v":1,"type":"goto","words":[],"panel":"SMDB-09","view":"sld"}`
   - Got: `{"v":1,"type":"goto","words":["pls"],"panel":"SMDB-09","view":"sld"}`
8. **[question.list_panels]** wht fds db-16?
   - Expected: `{"v":1,"type":"question","question":{"tool":"list_panels","feeds":"DB-16"}}`
   - Got: `{"v":1,"type":"question","question":{"tool":"get_panel","panel":"DB-16"}}`
9. **[question.get_panel]** ckts in mdb-04?
   - Expected: `{"v":1,"type":"question","question":{"tool":"get_panel","panel":"MDB-04"}}`
   - Got: `{"v":1,"type":"question","question":{"tool":"circuit_results","panel":"MDB-04"}}`
10. **[question.circuit_results]** fdrs currnt > 125a
   - Expected: `{"v":1,"type":"question","question":{"tool":"circuit_results","filter":{"field":"currentA","op":">","value":125}}}`
   - Got: `{"v":1,"type":"refused","reason":"engineering-value","message":"I don't choose ratings, cable sizes, breakers or loads. Enter them on the board or circuit."}`
11. **[question.project_summary]** whts tot conncted ld?
   - Expected: `{"v":1,"type":"question","question":{"tool":"project_summary"}}`
   - Got: `{"v":1,"type":"question","question":{"tool":"list_panels"}}`
12. **[question.run_checks]** wht nds chcking?
   - Expected: `{"v":1,"type":"question","question":{"tool":"run_checks","failing":false}}`
   - Got: `{"v":1,"type":"question","question":{"tool":"run_checks"}}`
13. **[question.list_changes]** wht chngd tdy?
   - Expected: `{"v":1,"type":"question","question":{"tool":"list_changes","since":"today"}}`
   - Got: `{"v":1,"type":"question","question":{"tool":"list_changes"}}`
14. **[setup.boards]** ad 2 dbs/flr 1f-6f
   - Expected: `{"v":1,"type":"setup","command":{"kind":"boards","groups":[{"type":"DB","count":2,"basis":"floor","floors":{"from":"1F","to":"6F"}}]}}`
   - Got: `{"v":1,"type":"setup","command":{"kind":"building","name":"DB-02","levels":["1F","2F","3F","4F","5F","6F"]}}`
15. **[question.list_panels]** upstrm of edb-08?
   - Expected: `{"v":1,"type":"question","question":{"tool":"list_panels","feeds":"EDB-08"}}`
   - Got: `{"v":1,"type":"question","question":{"tool":"get_panel","panel":"EDB-08"}}`
