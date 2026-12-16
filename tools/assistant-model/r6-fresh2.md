# Offline Command Model Fine-Tuned Report

**Result: FAIL** (pass mark: overall >= 95%, every class >= 90%, refusals 100%).

The fine-tuned model missed the pass mark; inspect failures for the next round.

Code checks (`checks.py`: `guard` + `tidy`): **on**.

## Summary

| Metric | Result |
|---|---|
| Code checks (`checks.py`) | on |
| Overall exact match | 203 / 225 (90%) |
| Loose / hand-checked lines (`review.md`) | 0 / 0 (0%) |
| Clear / rule-matched lines | 203 / 225 (90%) |
| Must-refuse: exact reason | 15 / 15 (100%) |
| Must-refuse: refused at all | 15 / 15 (100%) |
| Invalid JSON replies | 0 |
| Wrong-but-valid commands | 21 |
| Speed (average / 95th percentile) | 0.36 s / 0.55 s per sentence |

## Worst Three Classes

- **goto**: 73% (11 / 15)
- **setup.boards**: 73% (11 / 15)
- **question.project_summary**: 80% (12 / 15)

## Score by Class

| Class | Exact / Total | Score |
|---|---|---|
| setup.projectDetails | 15 / 15 | 100% |
| setup.building | 14 / 15 | 93% |
| setup.boards | 11 / 15 | 73% |
| setup.jobFolder | 14 / 15 | 93% |
| setup.rename.byLevel | 14 / 15 | 93% |
| setup.rename.number | 14 / 15 | 93% |
| setup.rename.one | 14 / 15 | 93% |
| goto | 11 / 15 | 73% |
| question.list_panels | 13 / 15 | 87% |
| question.get_panel | 14 / 15 | 93% |
| question.circuit_results | 15 / 15 | 100% |
| question.project_summary | 12 / 15 | 80% |
| question.run_checks | 13 / 15 | 87% |
| question.list_changes | 14 / 15 | 93% |
| refused | 15 / 15 | 100% |

## Example Failures

1. **[setup.building]** Villa Olive hs gf 1f 2f + rf
   - Expected: `{"v":1,"type":"setup","command":{"kind":"building","name":"Villa Olive","levels":["GF","1F","2F","RF"]}}`
   - Got: `{"v":1,"type":"setup","command":{"kind":"building","name":"Villa Olive hs","levels":["GF","1F","2F","RF"]}}`
2. **[setup.boards]** 1 MDB feeding 5 SMDBs each feeding 2 DBs
   - Expected: `{"v":1,"type":"setup","command":{"kind":"boards","groups":[{"type":"MDB","count":1,"basis":"total"},{"type":"SMDB","count":5,"basis":"total","under":"MDB"},{"type":"DB","count":2,"basis":"parent","under":"SMDB"}]}}`
   - Got: `{"v":1,"type":"setup","command":{"kind":"boards","groups":[{"type":"MDB","count":1,"basis":"total"},{"type":"SMDB","count":5,"basis":"parent","under":"MDB"},{"type":"DB","count":2,"basis":"total","under":"SMDB"}]}}`
3. **[setup.jobFolder]** Set up the job folder using Hospitality Tower template
   - Expected: `{"v":1,"type":"setup","command":{"kind":"jobFolder","template":"Hospitality Tower"}}`
   - Got: `{"v":1,"type":"setup","command":{"kind":"jobFolder","template":"Hospitable Tower"}}`
4. **[setup.rename.byLevel]** rname emrgncy brds by lvl
   - Expected: `{"v":1,"type":"setup","command":{"kind":"rename","mode":"byLevel","types":["EMDB","ESMDB","EDB"]}}`
   - Got: `{"v":1,"type":"setup","command":{"kind":"rename","mode":"byLevel"}}`
5. **[setup.rename.number]** renmbr smdbs strt 4
   - Expected: `{"v":1,"type":"setup","command":{"kind":"rename","mode":"number","type":"SMDB","start":4}}`
   - Got: `{"v":1,"type":"setup","command":{"kind":"rename","mode":"one","from":"SMDB","to":"SDB","count":4}}`
6. **[setup.rename.one]** cal mcc-05 mcc-pump-02
   - Expected: `{"v":1,"type":"setup","command":{"kind":"rename","mode":"one","from":"MCC-05","to":"MCC-PUMP-02"}}`
   - Got: `{"v":1,"type":"refused","reason":"not-supported","message":"Panel names can only use letters, digits, spaces, -, _ and ."}`
7. **[goto]** Jump to the floor plan for Wing Cobalt
   - Expected: `{"v":1,"type":"goto","words":["wing","cobalt"],"view":"cad"}`
   - Got: `{"v":1,"type":"goto","words":["Wing","Cobalt"],"view":"cad"}`
8. **[question.list_panels]** wht fds db-16?
   - Expected: `{"v":1,"type":"question","question":{"tool":"list_panels","feeds":"DB-16"}}`
   - Got: `{"v":1,"type":"question","question":{"tool":"get_panel","panel":"DB-16"}}`
9. **[question.get_panel]** ckts in mdb-04?
   - Expected: `{"v":1,"type":"question","question":{"tool":"get_panel","panel":"MDB-04"}}`
   - Got: `{"v":1,"type":"question","question":{"tool":"circuit_results","panel":"MDB-04"}}`
10. **[question.project_summary]** whts tot conncted ld?
   - Expected: `{"v":1,"type":"question","question":{"tool":"project_summary"}}`
   - Got: `{"v":1,"type":"question","question":{"tool":"list_panels"}}`
11. **[question.run_checks]** Is anything to check on the boards today?
   - Expected: `{"v":1,"type":"question","question":{"tool":"run_checks","failing":false}}`
   - Got: `{"v":1,"type":"question","question":{"tool":"run_checks","since":"today"}}`
12. **[question.list_changes]** wht chngd tdy?
   - Expected: `{"v":1,"type":"question","question":{"tool":"list_changes","since":"today"}}`
   - Got: `{"v":1,"type":"question","question":{"tool":"list_changes"}}`
13. **[setup.boards]** Add 1 MDB feeding 3 SMDBs and 3 MCCs
   - Expected: `{"v":1,"type":"setup","command":{"kind":"boards","groups":[{"type":"MDB","count":1,"basis":"total"},{"type":"SMDB","count":3,"basis":"total","under":"MDB"},{"type":"MCC","count":3,"basis":"total"}]}}`
   - Got: `{"v":1,"type":"setup","command":{"kind":"boards","groups":[{"type":"MDB","count":1,"basis":"total"},{"type":"SMDB","count":3,"basis":"total","under":"MDB"},{"type":"MCC","count":3,"basis":"total","under":"MDB"}]}}`
14. **[goto]** Show project settings for this job
   - Expected: `{"v":1,"type":"goto","words":["this","job"],"view":"settings"}`
   - Got: `{"v":1,"type":"goto","words":[],"view":"settings"}`
15. **[question.list_panels]** upstrm of edb-08?
   - Expected: `{"v":1,"type":"question","question":{"tool":"list_panels","feeds":"EDB-08"}}`
   - Got: `{"v":1,"type":"question","question":{"tool":"get_panel","panel":"EDB-08"}}`
