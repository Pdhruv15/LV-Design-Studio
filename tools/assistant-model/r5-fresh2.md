# Offline Command Model Fine-Tuned Report

**Result: FAIL** (pass mark: overall >= 95%, every class >= 90%, refusals 100%).

The fine-tuned model missed the pass mark; inspect failures for the next round.

Code checks (`checks.py`: `guard` + `tidy`): **on**.

## Summary

| Metric | Result |
|---|---|
| Code checks (`checks.py`) | on |
| Overall exact match | 202 / 225 (90%) |
| Loose / hand-checked lines (`review.md`) | 0 / 0 (0%) |
| Clear / rule-matched lines | 202 / 225 (90%) |
| Must-refuse: exact reason | 15 / 15 (100%) |
| Must-refuse: refused at all | 15 / 15 (100%) |
| Invalid JSON replies | 0 |
| Wrong-but-valid commands | 22 |
| Speed (average / 95th percentile) | 0.38 s / 0.55 s per sentence |

## Worst Three Classes

- **setup.boards**: 67% (10 / 15)
- **goto**: 73% (11 / 15)
- **setup.building**: 80% (12 / 15)

## Score by Class

| Class | Exact / Total | Score |
|---|---|---|
| setup.projectDetails | 15 / 15 | 100% |
| setup.building | 12 / 15 | 80% |
| setup.boards | 10 / 15 | 67% |
| setup.jobFolder | 14 / 15 | 93% |
| setup.rename.byLevel | 14 / 15 | 93% |
| setup.rename.number | 14 / 15 | 93% |
| setup.rename.one | 13 / 15 | 87% |
| goto | 11 / 15 | 73% |
| question.list_panels | 15 / 15 | 100% |
| question.get_panel | 14 / 15 | 93% |
| question.circuit_results | 15 / 15 | 100% |
| question.project_summary | 13 / 15 | 87% |
| question.run_checks | 13 / 15 | 87% |
| question.list_changes | 14 / 15 | 93% |
| refused | 15 / 15 | 100% |

## Example Failures

1. **[setup.building]** ad Tower Quartz w/ b1 gf 1f 2f 3f rf
   - Expected: `{"v":1,"type":"setup","command":{"kind":"building","name":"Tower Quartz","levels":["B1","GF","1F","2F","3F","RF"]}}`
   - Got: `{"v":1,"type":"setup","command":{"kind":"building","name":"Tower Quartz w/","levels":["B1","GF","1F","2F","3F","RF"]}}`
2. **[setup.boards]** 1 EMDB feeding 3 ESMDBs and 2 EMCCs
   - Expected: `{"v":1,"type":"setup","command":{"kind":"boards","groups":[{"type":"EMDB","count":1,"basis":"total"},{"type":"ESMDB","count":3,"basis":"total","under":"EMDB"},{"type":"EMCC","count":2,"basis":"total"}]}}`
   - Got: `{"v":1,"type":"setup","command":{"kind":"boards","groups":[{"type":"EMDB","count":1,"basis":"total"},{"type":"ESMDB","count":3,"basis":"total","under":"EMDB"},{"type":"EMCC","count":2,"basis":"total","under":"EMDB"}]}}`
3. **[setup.jobFolder]** Set up the job folder using Hospitality Tower template
   - Expected: `{"v":1,"type":"setup","command":{"kind":"jobFolder","template":"Hospitality Tower"}}`
   - Got: `{"v":1,"type":"setup","command":{"kind":"jobFolder","template":"Hospitale Tower"}}`
4. **[setup.rename.byLevel]** renm mccs on b1 by flr
   - Expected: `{"v":1,"type":"setup","command":{"kind":"rename","mode":"byLevel","types":["MCC"],"level":"B1"}}`
   - Got: `{"v":1,"type":"setup","command":{"kind":"rename","mode":"byLevel","types":["MCC"],"building":"B1"}}`
5. **[setup.rename.number]** renmbr smdbs strt 4
   - Expected: `{"v":1,"type":"setup","command":{"kind":"rename","mode":"number","type":"SMDB","start":4}}`
   - Got: `{"v":1,"type":"setup","command":{"kind":"rename","mode":"one","from":"SMDB","to":"SMDB","count":4}}`
6. **[setup.rename.one]** Rename DB-12 to DB-LAUNDRY
   - Expected: `{"v":1,"type":"setup","command":{"kind":"rename","mode":"one","from":"DB-12","to":"DB-LAUNDRY"}}`
   - Got: `{"v":1,"type":"setup","command":{"kind":"rename","mode":"one","from":"DB-12","to":"DB-LUNDRY"}}`
7. **[goto]** Jump to the floor plan for Wing Cobalt
   - Expected: `{"v":1,"type":"goto","words":["wing","cobalt"],"view":"cad"}`
   - Got: `{"v":1,"type":"goto","words":[],"panel":"Wing Cobalt","view":"cad"}`
8. **[question.get_panel]** ckts in mdb-04?
   - Expected: `{"v":1,"type":"question","question":{"tool":"get_panel","panel":"MDB-04"}}`
   - Got: `{"v":1,"type":"question","question":{"tool":"circuit_results","panel":"MDB-04"}}`
9. **[question.project_summary]** whts tot conncted ld?
   - Expected: `{"v":1,"type":"question","question":{"tool":"project_summary"}}`
   - Got: `{"v":1,"type":"question","question":{"tool":"circuit_results","filter":{"field":"currentA","op":">","overLimit":true}}}`
10. **[question.run_checks]** Is anything to check on the boards today?
   - Expected: `{"v":1,"type":"question","question":{"tool":"run_checks","failing":false}}`
   - Got: `{"v":1,"type":"question","question":{"tool":"run_checks","since":"today"}}`
11. **[question.list_changes]** wht chngd tdy?
   - Expected: `{"v":1,"type":"question","question":{"tool":"list_changes","since":"today"}}`
   - Got: `{"v":1,"type":"question","question":{"tool":"list_changes"}}`
12. **[setup.building]** mk Block Garnet w/ b2 b1 gf 1f 2f rf
   - Expected: `{"v":1,"type":"setup","command":{"kind":"building","name":"Block Garnet","levels":["B2","B1","GF","1F","2F","RF"]}}`
   - Got: `{"v":1,"type":"setup","command":{"kind":"building","name":"Block Garnet w/","levels":["B2","B1","GF","1F","2F","RF"]}}`
13. **[setup.boards]** Add 1 MDB feeding 3 SMDBs and 3 MCCs
   - Expected: `{"v":1,"type":"setup","command":{"kind":"boards","groups":[{"type":"MDB","count":1,"basis":"total"},{"type":"SMDB","count":3,"basis":"total","under":"MDB"},{"type":"MCC","count":3,"basis":"total"}]}}`
   - Got: `{"v":1,"type":"setup","command":{"kind":"boards","groups":[{"type":"MDB","count":1,"basis":"total"},{"type":"SMDB","count":3,"basis":"total","under":"MDB"},{"type":"MCC","count":3,"basis":"total","under":"SMDB"}]}}`
14. **[setup.rename.one]** cal mcc-05 mcc-pump-02
   - Expected: `{"v":1,"type":"setup","command":{"kind":"rename","mode":"one","from":"MCC-05","to":"MCC-PUMP-02"}}`
   - Got: `{"v":1,"type":"refused","reason":"edit","message":"I can rename panels (by level, renumber, or one name). Delete and move are on the board's menu."}`
15. **[goto]** Show project settings for this job
   - Expected: `{"v":1,"type":"goto","words":["this","job"],"view":"settings"}`
   - Got: `{"v":1,"type":"goto","words":[],"view":"settings"}`
