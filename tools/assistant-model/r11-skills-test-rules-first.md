# Offline Command Model Fine-Tuned Report

**Result: FAIL** (pass mark: overall >= 95%, every class >= 90%, refusals 100%).

The fine-tuned adapter missed the pass mark; inspect failures for the next round.

Rules first (`readCommand` cache): **on** (model answered 229 / 400 sentences).

## Summary

| Metric | Result |
|---|---|
| Rules first | on (model answered 229 / 400) |
| Overall exact match | 265 / 400 (66%) |
| Loose / hand-checked lines (`review.md`) | 0 / 0 (0%) |
| Clear / rule-matched lines | 265 / 400 (66%) |
| Must-refuse: exact reason | 74 / 120 (62%) |
| Must-refuse: refused at all | 108 / 120 (90%) |
| Invalid JSON replies | 0 |
| Wrong-but-valid commands | 71 |
| Speed (average / 95th percentile) | 0.31 s / 0.69 s per sentence |

## Worst Three Classes

- **setup.deleteBoard**: 0% (0 / 6)
- **setup.moveBoard**: 50% (6 / 12)
- **goto**: 51% (36 / 71)

## Score by Class

| Class | Exact / Total | Score |
|---|---|---|
| setup.projectDetails | 0 / 0 | 0% |
| setup.building | 0 / 0 | 0% |
| setup.boards | 0 / 0 | 0% |
| setup.jobFolder | 0 / 0 | 0% |
| setup.rename.byLevel | 0 / 0 | 0% |
| setup.rename.number | 0 / 0 | 0% |
| setup.rename.one | 0 / 0 | 0% |
| goto | 36 / 71 | 51% |
| question.list_panels | 33 / 44 | 75% |
| question.get_panel | 16 / 21 | 76% |
| question.circuit_results | 20 / 25 | 80% |
| question.project_summary | 4 / 4 | 100% |
| question.run_checks | 10 / 10 | 100% |
| question.list_changes | 3 / 5 | 60% |
| refused | 74 / 120 | 62% |
| setup.addCircuits | 17 / 18 | 94% |
| setup.copyBoard | 6 / 6 | 100% |
| setup.addBoard | 16 / 18 | 89% |
| setup.issueRevision | 24 / 40 | 60% |
| setup.deleteBoard | 0 / 6 | 0% |
| setup.deleteCircuit | 0 / 0 | 0% |
| setup.moveBoard | 6 / 12 | 50% |
| setup.renameBuilding | 0 / 0 | 0% |
| setup.renameLevel | 0 / 0 | 0% |

## Example Failures

1. **[goto]** locate riser board MCC-632 on the floor plan
   - Expected: `{"v":1,"type":"goto","words":[],"panel":"MCC-632","view":"cad"}`
   - Got: `{"v":1,"type":"goto","words":["locate","riser","board"],"panel":"MCC-632","view":"cad"}`
2. **[question.list_panels]** show me the ESMDB boards on GF
   - Expected: `{"v":1,"type":"question","question":{"tool":"list_panels","boardType":"ESMDB","level":"GF"}}`
   - Got: `{"v":1,"type":"goto","words":["esmdb","boards","gf"]}`
3. **[question.get_panel]** give me the max demand and loading on ESMDB 488
   - Expected: `{"v":1,"type":"question","question":{"tool":"get_panel","panel":"ESMDB-488"}}`
   - Got: `{"v":1,"type":"question","question":{"tool":"project_summary"}}`
4. **[question.circuit_results]** show any final circuits over fault rating
   - Expected: `{"v":1,"type":"question","question":{"tool":"circuit_results","filter":{"field":"faultKa","op":">","overLimit":true}}}`
   - Got: `{"v":1,"type":"goto","words":["any","final","circuits","fault","rating"]}`
5. **[question.list_changes]** what changed since yesterday
   - Expected: `{"v":1,"type":"question","question":{"tool":"list_changes"}}`
   - Got: `{"v":1,"type":"question","question":{"tool":"list_changes","since":"yesterday"}}`
6. **[refused]** install MV unit MV-SWG-1 feeding MDB-410
   - Expected: `{"v":1,"type":"refused","reason":"not-supported","message":"That action is not supported."}`
   - Got: `{"v":1,"type":"refused","reason":"edit","message":"I can rename panels (by level, renumber, or one name). Delete and move are on the board's menu."}`
7. **[setup.addCircuits]** insert 3 3P+N lighting circuits on EDB 509
   - Expected: `{"v":1,"type":"setup","command":{"kind":"addCircuits","panel":"EDB-509","count":3,"spare":false}}`
   - Got: `{"v":1,"type":"refused","reason":"not-supported","message":"That action is not supported."}`
8. **[setup.addBoard]** cascade EMDB-699 downstream under emdb-595
   - Expected: `{"v":1,"type":"setup","command":{"kind":"addBoard","name":"EMDB-699","under":"EMDB-595"}}`
   - Got: `{"v":1,"type":"setup","command":{"kind":"moveBoard","panel":"EMDB-699","to":"EMDB-595"}}`
9. **[setup.issueRevision]** plz issue a new revision for IFC stage 2
   - Expected: `{"v":1,"type":"setup","command":{"kind":"issueRevision","description":"IFC stage 2"}}`
   - Got: `{"v":1,"type":"refused","reason":"not-supported","message":"That action is not supported."}`
10. **[setup.deleteBoard]** plz scrap redundant board esmdb-603
   - Expected: `{"v":1,"type":"setup","command":{"kind":"deleteBoard","panel":"ESMDB-603"}}`
   - Got: `{"v":1,"type":"refused","reason":"edit","message":"I can rename panels (by level, renumber, or one name). Delete and move are on the board's menu."}`
11. **[setup.moveBoard]** shift DB-619 onto the ESMDB-603 rising main
   - Expected: `{"v":1,"type":"setup","command":{"kind":"moveBoard","panel":"DB-619","to":"ESMDB-603"}}`
   - Got: `{"v":1,"type":"refused","reason":"edit","message":"I can rename panels (by level, renumber, or one name). Delete and move are on the board's menu."}`
12. **[goto]** locate riser board SMDB-465 on the floor plan
   - Expected: `{"v":1,"type":"goto","words":[],"panel":"SMDB-465","view":"cad"}`
   - Got: `{"v":1,"type":"goto","words":["locate","riser","board"],"panel":"SMDB-465","view":"cad"}`
13. **[question.list_panels]** show me the MDB boards on B1
   - Expected: `{"v":1,"type":"question","question":{"tool":"list_panels","boardType":"MDB","level":"B1"}}`
   - Got: `{"v":1,"type":"goto","words":["mdb","boards","b1"]}`
14. **[question.get_panel]** give me the max demand and loading on DB 644
   - Expected: `{"v":1,"type":"question","question":{"tool":"get_panel","panel":"DB-644"}}`
   - Got: `{"v":1,"type":"question","question":{"tool":"project_summary"}}`
15. **[question.circuit_results]** show any outgoing ways over fault rating
   - Expected: `{"v":1,"type":"question","question":{"tool":"circuit_results","filter":{"field":"faultKa","op":">","overLimit":true}}}`
   - Got: `{"v":1,"type":"goto","words":["any","outgoing","ways","fault","rating"]}`
