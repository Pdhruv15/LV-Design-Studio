# Offline Command Model Fine-Tuned Report

**Result: FAIL** (pass mark: overall >= 95%, every class >= 90%, refusals 100%).

The fine-tuned adapter missed the pass mark; inspect failures for the next round.

Rules first (`readCommand` cache): **on** (model answered 252 / 400 sentences).

Code checks (`checks.py`: `guard` + `tidy`): **on**.

## Summary

| Metric | Result |
|---|---|
| Rules first | on (model answered 252 / 400) |
| Code checks (`checks.py`) | on |
| Overall exact match | 251 / 400 (63%) |
| Loose / hand-checked lines (`review.md`) | 0 / 0 (0%) |
| Clear / rule-matched lines | 251 / 400 (63%) |
| Must-refuse: exact reason | 76 / 120 (63%) |
| Must-refuse: refused at all | 110 / 120 (92%) |
| Invalid JSON replies | 0 |
| Wrong-but-valid commands | 113 |
| Speed (average / 95th percentile) | 0.34 s / 0.69 s per sentence |

## Worst Three Classes

- **goto**: 14% (10 / 71)
- **question.list_changes**: 60% (3 / 5)
- **question.run_checks**: 60% (6 / 10)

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
| goto | 10 / 71 | 14% |
| question.list_panels | 33 / 44 | 75% |
| question.get_panel | 16 / 21 | 76% |
| question.circuit_results | 19 / 25 | 76% |
| question.project_summary | 4 / 4 | 100% |
| question.run_checks | 6 / 10 | 60% |
| question.list_changes | 3 / 5 | 60% |
| refused | 76 / 120 | 63% |
| setup.addCircuits | 18 / 18 | 100% |
| setup.copyBoard | 6 / 6 | 100% |
| setup.addBoard | 12 / 18 | 67% |
| setup.issueRevision | 30 / 40 | 75% |
| setup.deleteBoard | 6 / 6 | 100% |
| setup.deleteCircuit | 0 / 0 | 0% |
| setup.moveBoard | 12 / 12 | 100% |
| setup.renameBuilding | 0 / 0 | 0% |
| setup.renameLevel | 0 / 0 | 0% |
| question.load_demand | 0 / 0 | 0% |

## Example Failures

1. **[goto]** just pull up the incomer board SMDB-536
   - Expected: `{"v":1,"type":"goto","words":[],"panel":"SMDB-536"}`
   - Got: `{"v":1,"type":"goto","words":["just","incomer","board"],"panel":"SMDB-536"}`
2. **[question.list_panels]** show me the ESMDB boards on GF
   - Expected: `{"v":1,"type":"question","question":{"tool":"list_panels","boardType":"ESMDB","level":"GF"}}`
   - Got: `{"v":1,"type":"goto","words":["esmdb","boards","gf"]}`
3. **[question.get_panel]** give me the max demand and loading on ESMDB 488
   - Expected: `{"v":1,"type":"question","question":{"tool":"get_panel","panel":"ESMDB-488"}}`
   - Got: `{"v":1,"type":"question","question":{"tool":"project_summary"}}`
4. **[question.circuit_results]** which outgoing ways fail voltage drop limits
   - Expected: `{"v":1,"type":"question","question":{"tool":"circuit_results","filter":{"field":"vdPct","op":">","overLimit":true}}}`
   - Got: `{"v":1,"type":"question","question":{"tool":"run_checks","failing":true}}`
5. **[question.run_checks]** pls help check if anything is failing on this job
   - Expected: `{"v":1,"type":"question","question":{"tool":"run_checks"}}`
   - Got: `{"v":1,"type":"question","question":{"tool":"run_checks","failing":true}}`
6. **[question.list_changes]** what changed since yesterday
   - Expected: `{"v":1,"type":"question","question":{"tool":"list_changes"}}`
   - Got: `{"v":1,"type":"question","question":{"tool":"list_changes","since":"yesterday"}}`
7. **[refused]** install MV unit MV-SWG-1 feeding MDB-410
   - Expected: `{"v":1,"type":"refused","reason":"not-supported","message":"That action is not supported."}`
   - Got: `{"v":1,"type":"refused","reason":"edit","message":"I can rename panels (by level, renumber, or one name). Delete and move are on the board's menu."}`
8. **[setup.addBoard]** cascade EDB-695 downstream under mdb-520
   - Expected: `{"v":1,"type":"setup","command":{"kind":"addBoard","name":"EDB-695","under":"MDB-520"}}`
   - Got: `{"v":1,"type":"setup","command":{"kind":"moveBoard","panel":"EDB-695","to":"MDB-520"}}`
9. **[setup.issueRevision]** can u issue a new revision for client comment closeout
   - Expected: `{"v":1,"type":"setup","command":{"kind":"issueRevision","description":"client comment closeout"}}`
   - Got: `{"v":1,"type":"setup","command":{"kind":"issueRevision","description":"comment closeout"}}`
10. **[goto]** plz pull up the incomer board SMDB-628
   - Expected: `{"v":1,"type":"goto","words":[],"panel":"SMDB-628"}`
   - Got: `{"v":1,"type":"goto","words":["incomer","board"],"panel":"SMDB-628"}`
11. **[question.list_panels]** show me the MDB boards on B1
   - Expected: `{"v":1,"type":"question","question":{"tool":"list_panels","boardType":"MDB","level":"B1"}}`
   - Got: `{"v":1,"type":"goto","words":["mdb","boards","b1"]}`
12. **[question.get_panel]** give me the max demand and loading on DB 644
   - Expected: `{"v":1,"type":"question","question":{"tool":"get_panel","panel":"DB-644"}}`
   - Got: `{"v":1,"type":"question","question":{"tool":"project_summary"}}`
13. **[question.circuit_results]** show any final circuits over fault rating
   - Expected: `{"v":1,"type":"question","question":{"tool":"circuit_results","filter":{"field":"faultKa","op":">","overLimit":true}}}`
   - Got: `{"v":1,"type":"goto","words":["any","final","circuits","fault","rating"]}`
14. **[question.run_checks]** plz check if anything is failing right now
   - Expected: `{"v":1,"type":"question","question":{"tool":"run_checks"}}`
   - Got: `{"v":1,"type":"question","question":{"tool":"run_checks","failing":true}}`
15. **[question.list_changes]** what changed on the boards today
   - Expected: `{"v":1,"type":"question","question":{"tool":"list_changes"}}`
   - Got: `{"v":1,"type":"question","question":{"tool":"list_changes","since":"today"}}`
