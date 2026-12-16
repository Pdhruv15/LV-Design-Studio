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
| Overall exact match | 211 / 225 (94%) |
| Loose / hand-checked lines (`review.md`) | 0 / 0 (0%) |
| Clear / rule-matched lines | 211 / 225 (94%) |
| Must-refuse: exact reason | 15 / 15 (100%) |
| Must-refuse: refused at all | 15 / 15 (100%) |
| Invalid JSON replies | 0 |
| Wrong-but-valid commands | 13 |
| Speed (average / 95th percentile) | 0.10 s / 0.41 s per sentence |

## Worst Three Classes

- **question.list_changes**: 87% (13 / 15)
- **question.project_summary**: 87% (13 / 15)
- **question.run_checks**: 87% (13 / 15)

## Score by Class

| Class | Exact / Total | Score |
|---|---|---|
| setup.projectDetails | 14 / 15 | 93% |
| setup.building | 14 / 15 | 93% |
| setup.boards | 14 / 15 | 93% |
| setup.jobFolder | 15 / 15 | 100% |
| setup.rename.byLevel | 15 / 15 | 100% |
| setup.rename.number | 13 / 15 | 87% |
| setup.rename.one | 15 / 15 | 100% |
| goto | 14 / 15 | 93% |
| question.list_panels | 14 / 15 | 93% |
| question.get_panel | 15 / 15 | 100% |
| question.circuit_results | 14 / 15 | 93% |
| question.project_summary | 13 / 15 | 87% |
| question.run_checks | 13 / 15 | 87% |
| question.list_changes | 13 / 15 | 87% |
| refused | 15 / 15 | 100% |

## Example Failures

1. **[setup.projectDetails]** prj name Maple Grove School, plot# 91-E
   - Expected: `{"v":1,"type":"setup","command":{"kind":"projectDetails","name":"Maple Grove School","plot":"91-E"}}`
   - Got: `{"v":1,"type":"setup","command":{"kind":"projectDetails","plot":"# 91-E"}}`
2. **[setup.building]** Villa Olive hs gf 1f 2f + rf
   - Expected: `{"v":1,"type":"setup","command":{"kind":"building","name":"Villa Olive","levels":["GF","1F","2F","RF"]}}`
   - Got: `{"v":1,"type":"setup","command":{"kind":"building","name":"Villa Olive hs","levels":["GF","1F","2F","RF"]}}`
3. **[setup.boards]** ad 2 dbs/flr 1f-6f
   - Expected: `{"v":1,"type":"setup","command":{"kind":"boards","groups":[{"type":"DB","count":2,"basis":"floor","floors":{"from":"1F","to":"6F"}}]}}`
   - Got: `{"v":1,"type":"setup","command":{"kind":"building","name":"DB 2","levels":["1F","2F","3F","4F","5F","6F"]}}`
4. **[setup.rename.number]** renmbr smdbs strt 4
   - Expected: `{"v":1,"type":"setup","command":{"kind":"rename","mode":"number","type":"SMDB","start":4}}`
   - Got: `{"v":1,"type":"setup","command":{"kind":"rename","mode":"one","from":"SMDB","to":"SMDB-START-04"}}`
5. **[goto]** goto smdb-09 sld pls
   - Expected: `{"v":1,"type":"goto","words":[],"panel":"SMDB-09","view":"sld"}`
   - Got: `{"v":1,"type":"goto","words":["pls"],"panel":"SMDB-09","view":"sld"}`
6. **[question.list_panels]** wht fds db-16?
   - Expected: `{"v":1,"type":"question","question":{"tool":"list_panels","feeds":"DB-16"}}`
   - Got: `{"v":1,"type":"question","question":{"tool":"circuit_results","panel":"DB-16"}}`
7. **[question.circuit_results]** fdrs currnt > 125a
   - Expected: `{"v":1,"type":"question","question":{"tool":"circuit_results","filter":{"field":"currentA","op":">","value":125}}}`
   - Got: `{"v":1,"type":"refused","reason":"engineering-value","message":"I don't choose ratings, cable sizes, breakers or loads. Enter them on the board or circuit."}`
8. **[question.project_summary]** whts tot conncted ld?
   - Expected: `{"v":1,"type":"question","question":{"tool":"project_summary"}}`
   - Got: `{"v":1,"type":"question","question":{"tool":"list_panels","level":"1F","boardType":"DB"}}`
9. **[question.run_checks]** rn complnce chks
   - Expected: `{"v":1,"type":"question","question":{"tool":"run_checks"}}`
   - Got: `{"v":1,"type":"question","question":{"tool":"run_checks","failing":false}}`
10. **[question.list_changes]** wht chngd tdy?
   - Expected: `{"v":1,"type":"question","question":{"tool":"list_changes","since":"today"}}`
   - Got: `{"v":1,"type":"question","question":{"tool":"list_changes"}}`
11. **[setup.rename.number]** numbr edbs frm 6
   - Expected: `{"v":1,"type":"setup","command":{"kind":"rename","mode":"number","type":"EDB","start":6}}`
   - Got: `{"v":1,"type":"question","question":{"tool":"list_panels","level":"6F","boardType":"EDB"}}`
12. **[question.project_summary]** whts our mx dmnd?
   - Expected: `{"v":1,"type":"question","question":{"tool":"project_summary"}}`
   - Got: `{"v":1,"type":"question","question":{"tool":"list_panels","feeds":"MDB"}}`
13. **[question.run_checks]** wht nds chcking?
   - Expected: `{"v":1,"type":"question","question":{"tool":"run_checks","failing":false}}`
   - Got: `{"v":1,"type":"question","question":{"tool":"run_checks"}}`
14. **[question.list_changes]** wht chngd ths wk?
   - Expected: `{"v":1,"type":"question","question":{"tool":"list_changes","since":"week"}}`
   - Got: `{"v":1,"type":"question","question":{"tool":"list_changes"}}`
